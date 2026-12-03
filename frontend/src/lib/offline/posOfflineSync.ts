'use client';

import { useState, useEffect, useCallback, useRef, useSyncExternalStore } from 'react';
import {
  getPendingSales,
  removePendingSale,
  updatePendingSale,
  OfflineSaleRecord,
  getPendingCustomers,
  removePendingCustomer,
  updatePendingCustomer,
} from './posOfflineDb';
import { POSCheckoutInput } from '@/store/services/posApi';
import { Customer } from '@/types';

export interface SyncResult {
  syncedCount: number;
  failedCount: number;
}

interface SyncErrorLike {
  status?: number;
  message?: string;
  data?: { message?: string };
}

function getErrorInfo(err: unknown): { status?: number; message: string } {
  if (typeof err === 'object' && err !== null) {
    const e = err as SyncErrorLike;
    return {
      status: e.status,
      message: e.data?.message || e.message || '',
    };
  }
  return { message: '' };
}

function subscribeOnlineStatus(callback: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener('online', callback);
  window.addEventListener('offline', callback);
  return () => {
    window.removeEventListener('online', callback);
    window.removeEventListener('offline', callback);
  };
}

function getClientOnlineSnapshot(): boolean {
  return typeof navigator !== 'undefined' ? navigator.onLine : true;
}

function getServerOnlineSnapshot(): boolean {
  return true;
}

/**
 * Shared reactive connectivity hook using React 19 useSyncExternalStore.
 * Avoids synchronous setState-in-effect warnings and keeps POSClient & modals consistent.
 */
export function useOnlineStatus(): boolean {
  return useSyncExternalStore(
    subscribeOnlineStatus,
    getClientOnlineSnapshot,
    getServerOnlineSnapshot
  );
}

const subscribeNoop = () => () => {};

/**
 * Hydration-safe client mount check without setState-in-effect.
 */
export function useIsHydrated(): boolean {
  return useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false
  );
}

export function usePOSOfflineSync(
  completeCheckoutBackend: (payload: POSCheckoutInput) => Promise<unknown>,
  onSyncCompleted?: (result: SyncResult) => void,
  createCustomerBackend?: (customerData: Partial<Customer>) => Promise<{ _id?: string; id?: string }>
) {
  const isOnline = useOnlineStatus();
  const [pendingSales, setPendingSales] = useState<OfflineSaleRecord[]>([]);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const isSyncingRef = useRef<boolean>(false);

  const refreshPendingCount = useCallback(async () => {
    try {
      const sales = await getPendingSales();
      setPendingSales(sales);
    } catch {
      // ignore
    }
  }, []);

  const triggerSync = useCallback(async (): Promise<SyncResult> => {
    if (isSyncingRef.current) return { syncedCount: 0, failedCount: 0 };
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return { syncedCount: 0, failedCount: 0 };
    }

    isSyncingRef.current = true;
    setIsSyncing(true);

    let synced = 0;
    let failed = 0;

    try {
      // 1. Sync pending offline customers first so sales reference valid MongoDB IDs
      const pendingCustomers = await getPendingCustomers();
      const customerIdMap = new Map<string, string>(); // tempId -> realId

      if (pendingCustomers.length > 0 && createCustomerBackend) {
        for (const pendingCust of pendingCustomers) {
          try {
            await updatePendingCustomer({ ...pendingCust, status: 'SYNCING' });
            const created = await createCustomerBackend(pendingCust.customerData);
            const realId = created?._id || created?.id;
            if (realId) {
              customerIdMap.set(pendingCust.tempId, String(realId));
            }
            await removePendingCustomer(pendingCust.tempId);
          } catch (custErr: unknown) {
            const { status, message } = getErrorInfo(custErr);
            if (message.includes('already exists') || status === 409) {
              await removePendingCustomer(pendingCust.tempId);
            } else {
              await updatePendingCustomer({
                ...pendingCust,
                status: 'FAILED',
                errorMessage: message,
              });
            }
          }
        }
      }

      // 2. Sync pending sales
      const sales = await getPendingSales();
      if (sales.length === 0) {
        return { syncedCount: 0, failedCount: 0 };
      }

      for (const sale of sales) {
        try {
          await updatePendingSale({ ...sale, status: 'SYNCING' });

          let resolvedCustomerId = sale.checkoutPayload.customerId;
          if (resolvedCustomerId && customerIdMap.has(resolvedCustomerId)) {
            resolvedCustomerId = customerIdMap.get(resolvedCustomerId);
          }

          await completeCheckoutBackend({
            ...sale.checkoutPayload,
            customerId: resolvedCustomerId,
            idempotencyKey: sale.idempotencyKey,
          });

          await removePendingSale(sale.id);
          synced++;
        } catch (err: unknown) {
          const { status, message } = getErrorInfo(err);
          if (
            message.includes('Idempotent replay') ||
            message.includes('already exists') ||
            status === 409
          ) {
            await removePendingSale(sale.id);
            synced++;
          } else {
            await updatePendingSale({
              ...sale,
              status: 'FAILED',
              retryCount: (sale.retryCount || 0) + 1,
              errorMessage: message,
            });
            failed++;
          }
        }
      }

      await refreshPendingCount();

      const result: SyncResult = { syncedCount: synced, failedCount: failed };
      if (onSyncCompleted && synced > 0) {
        onSyncCompleted(result);
      }
      return result;
    } finally {
      setIsSyncing(false);
      isSyncingRef.current = false;
    }
  }, [completeCheckoutBackend, createCustomerBackend, onSyncCompleted, refreshPendingCount]);

  useEffect(() => {
    let active = true;
    let onlineSyncTimer: ReturnType<typeof setTimeout> | null = null;
    let mountSyncTimer: ReturnType<typeof setTimeout> | null = null;

    const handleOnline = () => {
      onlineSyncTimer = setTimeout(() => {
        if (active) void triggerSync();
      }, 1000);
    };

    window.addEventListener('online', handleOnline);

    // Defer initial pending count read out of the synchronous effect body
    Promise.resolve()
      .then(() => getPendingSales())
      .then((sales) => {
        if (active) setPendingSales(sales);
      })
      .catch(() => {
        // ignore
      });

    if (typeof navigator !== 'undefined' && navigator.onLine) {
      mountSyncTimer = setTimeout(() => {
        if (active) void triggerSync();
      }, 1500);
    }

    return () => {
      active = false;
      window.removeEventListener('online', handleOnline);
      if (onlineSyncTimer) clearTimeout(onlineSyncTimer);
      if (mountSyncTimer) clearTimeout(mountSyncTimer);
    };
  }, [triggerSync]);

  return {
    isOnline,
    pendingSales,
    pendingCount: pendingSales.length,
    isSyncing,
    refreshPendingCount,
    triggerSync,
  };
}

'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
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

export interface SyncResult {
  syncedCount: number;
  failedCount: number;
}

export function usePOSOfflineSync(
  completeCheckoutBackend: (payload: POSCheckoutInput) => Promise<any>,
  onSyncCompleted?: (result: SyncResult) => void,
  createCustomerBackend?: (customerData: any) => Promise<any>
) {
  const [isOnline, setIsOnline] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      return navigator.onLine;
    }
    return true;
  });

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
    if (!navigator.onLine) return { syncedCount: 0, failedCount: 0 };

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
          } catch (custErr: any) {
            const msg = custErr?.data?.message || custErr?.message || '';
            // If already exists on server, remove gracefully
            if (msg.includes('already exists') || custErr?.status === 409) {
              await removePendingCustomer(pendingCust.tempId);
            } else {
              await updatePendingCustomer({
                ...pendingCust,
                status: 'FAILED',
                errorMessage: msg,
              });
            }
          }
        }
      }

      // 2. Sync pending sales
      const sales = await getPendingSales();
      if (sales.length === 0) {
        setIsSyncing(false);
        isSyncingRef.current = false;
        return { syncedCount: 0, failedCount: 0 };
      }

      for (const sale of sales) {
        try {
          await updatePendingSale({ ...sale, status: 'SYNCING' });

          // If sale used a temporary customer ID that was just created online, update it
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
        } catch (err: any) {
          const errMsg = err?.data?.message || err?.message || '';
          // If server already processed it, remove it cleanly
          if (
            errMsg.includes('Idempotent replay') ||
            errMsg.includes('already exists') ||
            err?.status === 409
          ) {
            await removePendingSale(sale.id);
            synced++;
          } else {
            await updatePendingSale({
              ...sale,
              status: 'FAILED',
              retryCount: (sale.retryCount || 0) + 1,
              errorMessage: errMsg,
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
  }, [completeCheckoutBackend, onSyncCompleted, refreshPendingCount]);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      // Automatically attempt syncing any queued offline sales when connection returns
      setTimeout(() => {
        triggerSync();
      }, 1000);
    };

    const handleOffline = () => {
      setIsOnline(false);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    // Initial load of pending sales
    refreshPendingCount();

    // If online on mount, attempt sync of any residual sales
    if (navigator.onLine) {
      setTimeout(() => {
        triggerSync();
      }, 1500);
    }

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [triggerSync, refreshPendingCount]);

  return {
    isOnline,
    pendingSales,
    pendingCount: pendingSales.length,
    isSyncing,
    refreshPendingCount,
    triggerSync,
  };
}


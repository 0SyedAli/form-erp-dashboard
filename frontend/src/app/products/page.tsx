'use client';

import React, { useState, Suspense, useMemo, useCallback } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useAppSelector, useAppDispatch, RootState } from '@/store';
import { hasPermission } from '@/lib/permissions';
import {
  useGetProductsQuery,
  useGetVariantsQuery,
} from '@/store/services/apiSlice';
import {
  useGetSkusQuery as useGetBackendSkusQuery,
  useGetBranchesQuery as useGetBackendBranchesQuery,
} from '@/store/services/catalogueApi';
import {
  setProductsBranchId,
  setProductsPendingToast,
} from '@/store/slices/productsUiSlice';
import Toast, { ToastMessage } from '@/components/common/Toast';
import ProductsTab from '@/components/products/ProductsTab';
import {
  Plus,
  Settings,
  ShieldAlert,
  FileSpreadsheet,
} from 'lucide-react';

// Lazy-load ExcelImportModal so the ~1MB xlsx dependency is only downloaded when opened
const ExcelImportModal = dynamic(
  () => import('@/components/products/ExcelImportModal'),
  { ssr: false }
);

function ProductsPageContent() {
  const dispatch = useAppDispatch();
  const currentUser = useAppSelector((state: RootState) => state.auth.currentUser);
  const selectedBranchId = useAppSelector((state: RootState) => state.productsUi.selectedBranchId);
  const pendingToast = useAppSelector((state: RootState) => state.productsUi.pendingToast);

  const isSuperAdmin = currentUser?.role === 'SUPER_ADMIN';
  const assignedBranchId = currentUser?.assignedBranchId;
  const isBackendMode = process.env.NEXT_PUBLIC_DATA_MODE === 'backend';

  const { data: branches = [] } = useGetBackendBranchesQuery(undefined, {
    skip: !isSuperAdmin || !isBackendMode,
  });

  const duraBranch = useMemo(() => {
    return branches.find(
      (b) =>
        b.name?.toLowerCase().includes('dura') ||
        b.code?.toLowerCase().includes('312') ||
        (b as { shopNumber?: string }).shopNumber?.toLowerCase().includes('312')
    );
  }, [branches]);

  const defaultBranchId = useMemo(() => {
    if (!isSuperAdmin && assignedBranchId) return assignedBranchId;
    if (duraBranch) return duraBranch.id;
    if (branches.length > 0) return branches[0].id;
    return '';
  }, [isSuperAdmin, assignedBranchId, duraBranch, branches]);

  const resolvedBranchId = !isSuperAdmin
    ? (assignedBranchId || '')
    : (selectedBranchId || defaultBranchId);

  const effectiveBranchId = resolvedBranchId || undefined;

  // Access control
  const canManageCatalogue = hasPermission(currentUser, 'catalogue:manage');
  const canManagePricing = hasPermission(currentUser, 'pricing:manage');
  const canViewCatalogue = hasPermission(currentUser, 'catalogue:view') || canManageCatalogue;

  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);

  // Deduplicated with ProductsTab (executes only 1 cached network call)
  const { data: demoProducts = [] } = useGetProductsQuery(undefined, { skip: isBackendMode });
  const { data: demoVariants = [] } = useGetVariantsQuery(undefined, { skip: isBackendMode });
  const { data: backendSkusResponse } = useGetBackendSkusQuery(
    { all: true, ...(effectiveBranchId ? { branchId: effectiveBranchId } : {}) },
    { skip: !isBackendMode || (isSuperAdmin && !effectiveBranchId) }
  );

  const rawBackendSkus = useMemo(() => {
    if (Array.isArray(backendSkusResponse?.data)) return backendSkusResponse.data;
    const withItems = backendSkusResponse as { items?: unknown[] } | undefined;
    if (Array.isArray(withItems?.items)) return withItems.items;
    if (Array.isArray(backendSkusResponse)) return backendSkusResponse as unknown[];
    return [];
  }, [backendSkusResponse]);

  const totalVariants = isBackendMode
    ? (backendSkusResponse?.pagination?.total ?? rawBackendSkus.length)
    : demoVariants.length;

  const activeVariantsCount = useMemo(() => {
    if (isBackendMode) {
      if (backendSkusResponse?.counts?.active !== undefined) {
        return backendSkusResponse.counts.active;
      }
      return rawBackendSkus.filter((v) => {
        const status = (v as { status?: string }).status;
        return status === 'active' || status === 'ACTIVE';
      }).length;
    }
    return demoVariants.filter((v) => v.status === 'active' || v.status === 'ACTIVE').length;
  }, [isBackendMode, backendSkusResponse, rawBackendSkus, demoVariants]);

  const totalProducts = useMemo(() => {
    if (!isBackendMode) return demoProducts.length;
    const productIds = new Set<string>();
    for (const item of rawBackendSkus) {
      const pId = (item as { productId?: string }).productId;
      if (pId) productIds.add(pId);
    }
    return productIds.size;
  }, [isBackendMode, demoProducts.length, rawBackendSkus]);

  const showToast = useCallback((message: string, type: 'success' | 'info' | 'error' = 'success') => {
    if (pendingToast) dispatch(setProductsPendingToast(null));
    setToast({
      id: Date.now().toString(),
      type,
      title: type === 'success' ? 'Operation Completed' : type === 'error' ? 'Notice' : 'Information',
      message,
    });
  }, [dispatch, pendingToast]);

  const handleCloseToast = useCallback(() => {
    setToast(null);
    if (pendingToast) {
      dispatch(setProductsPendingToast(null));
    }
  }, [dispatch, pendingToast]);

  const activeToast = toast || pendingToast;

  if (currentUser && !canViewCatalogue) {
    return (
      <div className="p-12 text-center text-gray-600 bg-white rounded-2xl border border-gray-200 mt-6 max-w-lg mx-auto shadow-xs">
        <ShieldAlert className="w-12 h-12 text-amber-500 mx-auto mb-3" />
        <h2 className="text-lg font-semibold text-gray-900">Catalogue Access Restricted</h2>
        <p className="text-sm text-gray-500 mt-1">
          Your current role (<span className="font-semibold text-gray-800">{currentUser.role}</span>) does not have permission to view the product catalogue.
        </p>
      </div>
    );
  }

  return (
    <>
      {/* Header with Stats & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 tracking-tight font-sans">
            Product Catalogue &amp; Pricing
          </h1>
          <p className="text-xs sm:text-sm text-gray-500 mt-0.5 font-normal">
            Browse mattress products, specifications, retail/wholesale rates and stock levels
          </p>
        </div>

        {/* Live Counters and Navigation */}
        <div className="flex items-center flex-wrap gap-3">
          <div className="bg-white px-3.5 py-2 rounded-xl border border-gray-200/80 shadow-2xs">
            <span className="text-[11px] text-gray-400 block font-normal">Active SKUs</span>
            <span className="text-base font-bold text-gray-900 font-mono">
              {activeVariantsCount} <span className="text-xs font-normal text-gray-400">/ {totalVariants}</span>
            </span>
          </div>

          <div className="bg-white px-3.5 py-2 rounded-xl border border-gray-200/80 shadow-2xs">
            <span className="text-[11px] text-gray-400 block font-normal">Total Products</span>
            <span className="text-base font-bold text-brand-blue font-mono">{totalProducts}</span>
          </div>

          <Link
            href="/settings/products"
            className="flex items-center gap-1.5 px-3 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
            title="Configure Brands, Categories, Sizes and Thicknesses"
          >
            <Settings className="w-4 h-4 text-gray-600" />
            <span className="hidden md:inline">Master Data</span>
          </Link>

          {canManageCatalogue && (
            <>
              <button
                type="button"
                onClick={() => setIsImportModalOpen(true)}
                className="flex items-center gap-1.5 px-3.5 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200/80 rounded-xl text-xs font-bold transition-colors cursor-pointer"
                title="Import Catalogue from Excel"
              >
                <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                <span>Import Excel</span>
              </button>

              <Link
                href="/products/new"
                className="flex items-center gap-2 px-4 py-2 bg-brand-blue hover:bg-blue-700 text-white rounded-xl text-xs font-bold shadow-xs transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Add Product</span>
              </Link>
            </>
          )}
        </div>
      </div>

      {/* Permission Warning for Read-Only Staff */}
      {!canManageCatalogue && (
        <div className="mb-6 p-3.5 bg-amber-50 border border-amber-200 rounded-xl flex items-center gap-3 text-xs text-amber-800">
          <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" />
          <div>
            <strong>Read-Only Mode:</strong> Your current role (
            <span className="font-semibold text-gray-900">{currentUser?.role || 'Staff'}</span>) has
            view access to catalogue items and prices. Modifications are restricted to Super Admin or
            authorized catalogue managers.
          </div>
        </div>
      )}

      {/* Main Products List Table */}
      <ProductsTab
        canManage={canManageCatalogue}
        canManagePricing={canManagePricing}
        onToast={showToast}
        currentUserEmail={currentUser?.email}
        selectedBranchId={resolvedBranchId}
        onSelectBranch={(id) => dispatch(setProductsBranchId(id))}
        onOpenImport={() => setIsImportModalOpen(true)}
      />

      {/* Lazy-Loaded Excel Import Modal */}
      {isImportModalOpen && (
        <ExcelImportModal
          isOpen={isImportModalOpen}
          onClose={() => setIsImportModalOpen(false)}
          onSuccess={(msg, destinationBranchId) => {
            showToast(msg, 'success');
            if (destinationBranchId) {
              dispatch(setProductsBranchId(destinationBranchId));
            }
          }}
          initialBranchId={resolvedBranchId}
          branches={branches}
        />
      )}

      {/* Toast Notification Container */}
      <Toast toast={activeToast} onClose={handleCloseToast} />
    </>
  );
}

export default function ProductsPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-gray-500 font-sans">Loading Products...</div>}>
      <ProductsPageContent />
    </Suspense>
  );
}

'use client';

import React, { useState, useMemo, useEffect, useCallback, memo } from 'react';
import Link from 'next/link';
import { Pagination } from '@/components/common/Pagination';
import { ProductVariant } from '@/types';
import { useAppSelector, useAppDispatch, RootState } from '@/store';
import {
  useGetVariantsQuery,
  useGetBrandsQuery as useGetDemoBrandsQuery,
  useGetCategoriesQuery as useGetDemoCategoriesQuery,
  useToggleVariantStatusMutation,
} from '@/store/services/apiSlice';
import {
  useGetSkusQuery as useGetBackendSkusQuery,
  useGetBrandsQuery as useGetBackendBrandsQuery,
  useGetCategoriesQuery as useGetBackendCategoriesQuery,
  useGetProductLinesQuery as useGetBackendProductLinesQuery,
  useGetBranchesQuery as useGetBackendBranchesQuery,
  useToggleSkuStatusMutation,
} from '@/store/services/catalogueApi';
import {
  setProductsBranchId,
  setProductsSearchQuery,
  setProductsBrandFilter,
  setProductsCategoryFilter,
  setProductsProductLineFilter,
  setProductsStatusFilter,
  setProductsStockFilter,
  setProductsPage,
  setProductsPageSize,
  resetProductsFilters,
  ProductsStatusFilter,
  ProductsStockFilter,
} from '@/store/slices/productsUiSlice';
import { rankSearchResults } from '@/utils/searchRanker';
import {
  Search,
  Edit2,
  Power,
  RotateCcw,
  Package,
  Building2,
  Boxes,
  Loader2,
} from 'lucide-react';

interface ProductsTabProps {
  canManage: boolean;
  canManagePricing: boolean;
  onToast: (message: string, type?: 'success' | 'info' | 'error') => void;
  currentUserEmail?: string;
  selectedBranchId?: string;
  onSelectBranch?: (id: string) => void;
  onOpenImport?: () => void;
}

interface RawSkuRecord {
  id?: string;
  _id?: string;
  productId?: string | { _id?: string; id?: string; branchId?: string; posDisplayName?: string };
  branchId?: string;
  product?: { branchId?: string; productLineId?: string };
  sku: string;
  productName?: string;
  posDisplayName?: string;
  brandId?: string;
  brand?: { _id?: string; id?: string; name?: string };
  brandName?: string;
  categoryId?: string;
  category?: { _id?: string; id?: string; name?: string };
  categoryName?: string;
  productLineId?: string | { _id?: string; id?: string; name?: string };
  productLine?: { name?: string };
  productLineName?: string;
  sizeId?: string;
  size?: { _id?: string; id?: string; displayLabel?: string; length?: number; width?: number };
  sizeLabel?: string;
  thicknessId?: string;
  thickness?: { _id?: string; id?: string; displayLabel?: string; value?: number };
  thicknessLabel?: string;
  listPrice?: number;
  purchasePrice?: number;
  retailPrice?: number;
  wholesalePrice?: number;
  distributorPrice?: number;
  stock?: number;
  onHand?: number;
  status?: string;
}

interface ProductTableRowProps {
  item: ProductVariant;
  rowIndex: number;
  canManage: boolean;
  effectiveBranchId?: string;
  onToggleStatus: (item: ProductVariant) => void;
}

const ProductTableRow = memo(function ProductTableRow({
  item,
  rowIndex,
  canManage,
  effectiveBranchId,
  onToggleStatus,
}: ProductTableRowProps) {
  const onHandStock = item.stock ?? 0;
  const isActive = item.status === 'active' || item.status === 'ACTIVE';
  const editHref = effectiveBranchId
    ? `/products/new?edit=${encodeURIComponent(item.sku)}&branchId=${encodeURIComponent(effectiveBranchId)}`
    : `/products/new?edit=${encodeURIComponent(item.sku)}`;

  return (
    <tr className="hover:bg-slate-50/50 transition-colors">
      <td className="py-3.5 px-3 text-center text-gray-400 font-mono">
        {rowIndex}
      </td>

      <td className="py-3.5 px-4">
        <div className="flex items-center gap-3">
          <div>
            <div className="font-bold text-gray-900 text-xs text-nowrap">
              {item.productName || `${item.brandName || 'Brand'} - ${item.categoryName || 'Mattress'}`}
            </div>
          </div>
        </div>
      </td>

      <td className="py-3.5 px-4">
        <div className="text-xs font-semibold text-gray-800">
          {item.sizeLabel || '78 × 78'}
        </div>
        <div className="text-[11px] text-gray-500">
          Thickness: {item.thicknessLabel || '5 inch'}
        </div>
      </td>

      <td className="py-3.5 px-3">
        <div className="flex flex-col gap-1 items-start">
          <span className="px-2 py-0.5 rounded-md bg-blue-50 text-brand-blue text-[10px] font-bold border border-blue-100">
            {item.brandName || 'Brand'}
          </span>
          <span className="px-2 py-0.5 rounded-md bg-purple-50 text-purple-700 text-[10px] font-semibold border border-purple-100">
            {item.categoryName || 'Category'}
          </span>
        </div>
      </td>

      <td className="py-3.5 px-3 text-right font-mono font-bold text-gray-900">
        Rs {item.retailPrice.toLocaleString()}
      </td>

      <td className="py-3.5 px-3 text-right font-mono text-gray-700 font-semibold">
        Rs {item.wholesalePrice.toLocaleString()}
      </td>

      <td className="py-3.5 px-3 text-center">
        <span
          className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-mono font-bold ${
            onHandStock <= 0
              ? 'bg-rose-100 text-rose-800 border border-rose-200'
              : onHandStock <= 5
                ? 'bg-amber-100 text-amber-800 border border-amber-200'
                : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
          }`}
        >
          {onHandStock}
        </span>
      </td>

      <td className="py-3.5 px-3 text-center">
        <span
          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
            isActive
              ? 'bg-emerald-100 text-emerald-800'
              : 'bg-gray-100 text-gray-600'
          }`}
        >
          {isActive ? 'Active' : 'Inactive'}
        </span>
      </td>

      <td className="py-3.5 px-4 text-right">
        <div className="flex items-center justify-end gap-1.5 text-gray-500">
          {canManage && (
            <>
              <Link
                href={editHref}
                className="p-1.5 hover:text-brand-blue hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"
                title="Edit Product using simplified flow"
                aria-label={`Edit ${item.productName || item.sku}`}
              >
                <Edit2 className="w-3.5 h-3.5" />
              </Link>
              <button
                type="button"
                onClick={() => onToggleStatus(item)}
                className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                  isActive
                    ? 'hover:text-amber-600 hover:bg-amber-50'
                    : 'hover:text-emerald-600 hover:bg-emerald-50'
                }`}
                title={isActive ? 'Deactivate Product' : 'Activate Product'}
                aria-label={isActive ? `Deactivate ${item.sku}` : `Activate ${item.sku}`}
              >
                <Power className="w-3.5 h-3.5" />
              </button>
            </>
          )}
        </div>
      </td>
    </tr>
  );
});

export default function ProductsTab({
  canManage,
  onToast,
  selectedBranchId: propBranchId,
  onSelectBranch,
  onOpenImport,
}: ProductsTabProps) {
  const dispatch = useAppDispatch();
  const currentUser = useAppSelector((state: RootState) => state.auth.currentUser);
  const {
    selectedBranchId: storedBranchId,
    searchQuery,
    brandFilter,
    categoryFilter,
    productLineFilter,
    statusFilter,
    stockFilter,
    page,
    pageSize,
  } = useAppSelector((state: RootState) => state.productsUi);

  const isSuperAdmin = currentUser?.role === 'SUPER_ADMIN';
  const assignedBranchId = currentUser?.assignedBranchId;
  const isBackendMode = process.env.NEXT_PUBLIC_DATA_MODE === 'backend';

  const { data: branches = [] } = useGetBackendBranchesQuery(undefined, {
    skip: !isSuperAdmin || !isBackendMode,
  });

  const defaultBranchId = useMemo(() => {
    if (!isSuperAdmin && assignedBranchId) return assignedBranchId;
    if (branches.length === 0) return '';
    const dura = branches.find(
      (b) =>
        b.name?.toLowerCase().includes('dura') ||
        b.code?.toLowerCase().includes('312') ||
        (b as { shopNumber?: string }).shopNumber?.toLowerCase().includes('312')
    );
    return dura ? dura.id : branches[0].id;
  }, [isSuperAdmin, assignedBranchId, branches]);

  const branchFilter = !isSuperAdmin
    ? (assignedBranchId || '')
    : (propBranchId || storedBranchId || defaultBranchId);

  const effectiveBranchId = !isSuperAdmin ? assignedBranchId : (branchFilter || undefined);

  // Debounce search text cleanly (instant clear when empty)
  const [debouncedSearch, setDebouncedSearch] = useState(searchQuery);
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery);
    }, 200);
    return () => clearTimeout(timer);
  }, [searchQuery]);
  const activeSearch = searchQuery.trim() === '' ? '' : debouncedSearch;

  const { data: demoVariants = [], isLoading: isDemoLoading } = useGetVariantsQuery(undefined, {
    skip: isBackendMode,
  });

  // Deduplicated with products/page.tsx — shares exact cache entry & triggers 1 network request
  const {
    data: backendSkusResponse,
    isLoading: isBackendLoading,
    isFetching: isBackendFetching,
  } = useGetBackendSkusQuery(
    {
      all: true,
      ...(effectiveBranchId ? { branchId: effectiveBranchId } : {}),
    },
    {
      skip: !isBackendMode || (isSuperAdmin && !effectiveBranchId),
    }
  );

  const { data: backendBrands = [] } = useGetBackendBrandsQuery(undefined, { skip: !isBackendMode });
  const { data: demoBrands = [] } = useGetDemoBrandsQuery(undefined, { skip: isBackendMode });
  const { data: backendCategories = [] } = useGetBackendCategoriesQuery(undefined, { skip: !isBackendMode });
  const { data: demoCategories = [] } = useGetDemoCategoriesQuery(undefined, { skip: isBackendMode });
  const { data: backendProductLines = [] } = useGetBackendProductLinesQuery(undefined, { skip: !isBackendMode });
  const [toggleStatus] = useToggleVariantStatusMutation();
  const [toggleBackendSkuStatus] = useToggleSkuStatusMutation();

  const selectedBranchObj = useMemo(() => {
    if (!branchFilter || branchFilter === 'all') return null;
    return branches.find((b) => b.id === branchFilter || (b as { _id?: string })._id === branchFilter) || null;
  }, [branches, branchFilter]);

  const isLoading = isBackendMode ? isBackendLoading : isDemoLoading;

  const brands = useMemo(() => {
    return backendBrands.length > 0 ? backendBrands : demoBrands;
  }, [backendBrands, demoBrands]);

  const categories = useMemo(() => {
    return backendCategories.length > 0 ? backendCategories : demoCategories;
  }, [backendCategories, demoCategories]);

  const rawBackendSkus = useMemo<RawSkuRecord[]>(() => {
    if (Array.isArray(backendSkusResponse?.data)) return backendSkusResponse.data as RawSkuRecord[];
    if (Array.isArray(backendSkusResponse)) return backendSkusResponse as unknown as RawSkuRecord[];
    const withItems = backendSkusResponse as { items?: RawSkuRecord[] } | undefined;
    if (Array.isArray(withItems?.items)) return withItems.items;
    return [];
  }, [backendSkusResponse]);

  const allVariants: ProductVariant[] = useMemo(() => {
    if (rawBackendSkus.length > 0) {
      return rawBackendSkus.map((v) => {
        const prodObj = typeof v.productId === 'object' && v.productId !== null ? v.productId : null;
        const prodLineObj = typeof v.productLineId === 'object' && v.productLineId !== null ? v.productLineId : null;
        return {
          id: v.id || v._id || '',
          productId: String(prodObj ? (prodObj._id || prodObj.id || '') : (v.productId || v._id || '')),
          branchId: v.branchId || v.product?.branchId || prodObj?.branchId || '',
          sku: v.sku,
          productName: v.productName || `${v.brand?.name || ''} - ${v.category?.name || ''}`,
          posDisplayName: v.posDisplayName || prodObj?.posDisplayName || '',
          brandId: v.brandId || v.brand?._id || v.brand?.id || '',
          brandName: v.brandName || v.brand?.name || '',
          categoryId: v.categoryId || v.category?._id || v.category?.id || '',
          categoryName: v.categoryName || v.category?.name || '',
          productLineId: String(prodLineObj ? (prodLineObj._id || prodLineObj.id || '') : (v.productLineId || v.product?.productLineId || '')),
          productLineName: v.productLineName || v.productLine?.name || prodLineObj?.name || '',
          sizeId: v.sizeId || v.size?._id || v.size?.id || '',
          sizeLabel: v.sizeLabel || v.size?.displayLabel || (v.size ? `${v.size.length} × ${v.size.width}` : ''),
          thicknessId: v.thicknessId || v.thickness?._id || v.thickness?.id || '',
          thicknessLabel: v.thicknessLabel || v.thickness?.displayLabel || (v.thickness ? `${v.thickness.value} inch` : ''),
          listPrice: v.listPrice || 0,
          purchasePrice: v.purchasePrice || 0,
          retailPrice: v.retailPrice || 0,
          wholesalePrice: v.wholesalePrice || 0,
          distributorPrice: v.distributorPrice || 0,
          stock: v.stock !== undefined ? v.stock : v.onHand !== undefined ? v.onHand : 0,
          status: (v.status || 'ACTIVE') as ProductVariant['status'],
          createdAt: '',
          updatedAt: '',
        };
      });
    }
    if (!backendSkusResponse && demoVariants.length > 0) {
      return demoVariants;
    }
    return [];
  }, [rawBackendSkus, demoVariants, backendSkusResponse]);

  // Debounced multi-filter & relevance search
  const filteredVariants = useMemo(() => {
    let list = allVariants;

    if (brandFilter !== 'all') {
      list = list.filter((v) => String(v.brandId) === String(brandFilter));
    }
    if (categoryFilter !== 'all') {
      list = list.filter((v) => String(v.categoryId) === String(categoryFilter));
    }
    if (productLineFilter !== 'all') {
      list = list.filter((v) => String(v.productLineId) === String(productLineFilter));
    }
    if (statusFilter === 'active') {
      list = list.filter((v) => v.status === 'active' || v.status === 'ACTIVE');
    } else if (statusFilter === 'inactive') {
      list = list.filter((v) => v.status === 'inactive' || v.status === 'INACTIVE');
    }
    if (stockFilter === 'in_stock') {
      list = list.filter((v) => (v.stock ?? 0) > 0);
    } else if (stockFilter === 'out_of_stock') {
      list = list.filter((v) => (v.stock ?? 0) <= 0);
    }

    if (activeSearch.trim()) {
      list = rankSearchResults(list, activeSearch);
    }

    return list;
  }, [allVariants, brandFilter, categoryFilter, productLineFilter, statusFilter, stockFilter, activeSearch]);

  const totalItems = filteredVariants.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(page, totalPages);

  const branchStockMetrics = useMemo(() => {
    let inStock = 0;
    let outOfStock = 0;
    let lowStock = 0;
    let totalUnits = 0;

    allVariants.forEach((v) => {
      const units = v.stock ?? 0;
      totalUnits += units;
      if (units > 5) inStock++;
      else if (units > 0) lowStock++;
      else outOfStock++;
    });

    return { inStock, outOfStock, lowStock, totalUnits };
  }, [allVariants]);

  const variants = useMemo(() => {
    const startIndex = (safePage - 1) * pageSize;
    return filteredVariants.slice(startIndex, startIndex + pageSize);
  }, [filteredVariants, safePage, pageSize]);

  const productLines = useMemo(() => {
    const list = Array.isArray(backendProductLines)
      ? backendProductLines
      : ((backendProductLines as unknown as { data?: Array<Record<string, unknown>> })?.data || []);
    return list.map((pl) => {
      const rec = pl as { id?: string; _id?: string; name?: string; brandId?: string | { _id?: string }; categoryId?: string | { _id?: string } };
      return {
        id: String(rec.id || rec._id || ''),
        name: rec.name || '',
        brandId: String(typeof rec.brandId === 'object' && rec.brandId !== null ? rec.brandId._id : rec.brandId || ''),
        categoryId: String(typeof rec.categoryId === 'object' && rec.categoryId !== null ? rec.categoryId._id : rec.categoryId || ''),
      };
    });
  }, [backendProductLines]);

  const availableBrands = useMemo(() => {
    if (!branchFilter || branchFilter === 'all') return brands;
    const branchBrandIds = new Set(allVariants.map((v) => v.brandId).filter(Boolean));
    if (branchBrandIds.size === 0) return [];
    return brands.filter((b) => branchBrandIds.has(b.id || (b as { _id?: string })._id || ''));
  }, [brands, branchFilter, allVariants]);

  const availableCategories = useMemo(() => {
    let list = (categories as Array<{ id?: string; _id?: string; name: string; brandId?: string; brand?: { _id?: string } }>) || [];
    if (branchFilter && branchFilter !== 'all') {
      const branchCatIds = new Set(allVariants.map((v) => v.categoryId).filter(Boolean));
      if (branchCatIds.size > 0) {
        list = list.filter((c) => branchCatIds.has(c.id || c._id || ''));
      } else {
        return [];
      }
    }
    if (brandFilter !== 'all') {
      list = list.filter((c) => (c.brandId || c.brand?._id) === brandFilter);
    }
    return list;
  }, [categories, branchFilter, brandFilter, allVariants]);

  const availableProductLines = useMemo(() => {
    return productLines.filter((pl) => {
      const matchesBrand = brandFilter === 'all' || pl.brandId === brandFilter;
      const matchesCategory = categoryFilter === 'all' || pl.categoryId === categoryFilter;
      return matchesBrand && matchesCategory;
    });
  }, [productLines, brandFilter, categoryFilter]);

  const handleToggleStatus = useCallback(async (item: ProductVariant) => {
    const isCurrentlyActive = item.status === 'active' || item.status === 'ACTIVE';
    const nextStatus: 'ACTIVE' | 'INACTIVE' = isCurrentlyActive ? 'INACTIVE' : 'ACTIVE';
    const skuId = item.id || (item as { _id?: string })._id || item.sku;
    try {
      await toggleBackendSkuStatus({ id: skuId, status: nextStatus }).unwrap();
      if (!isBackendMode) {
        try {
          await toggleStatus({ id: item.id, status: nextStatus });
        } catch {
          // Ignore demo cache error
        }
      }
      onToast(`Product ${item.sku} is now ${nextStatus.toLowerCase()}.`, 'success');
    } catch {
      if (!isBackendMode) {
        try {
          await toggleStatus({ id: item.id, status: nextStatus }).unwrap();
          onToast(`Product ${item.sku} is now ${nextStatus.toLowerCase()}.`, 'success');
          return;
        } catch {
          // Fall through
        }
      }
      onToast('Could not update status.', 'error');
    }
  }, [toggleBackendSkuStatus, toggleStatus, isBackendMode, onToast]);

  const hasActiveFilters = Boolean(
    searchQuery ||
      brandFilter !== 'all' ||
      categoryFilter !== 'all' ||
      productLineFilter !== 'all' ||
      statusFilter !== 'all' ||
      stockFilter !== 'all'
  );

  return (
    <div className="space-y-4 font-sans">
      {/* Top Filter and Actions Bar */}
      <search className="block bg-white rounded-2xl border border-gray-200/80 p-4 shadow-2xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap flex-col gap-3 flex-1">
            <div className="relative flex-1 w-full">
              <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                aria-label="Search products"
                placeholder="Search product name, SKU, brand, category, or size..."
                value={searchQuery}
                onChange={(e) => dispatch(setProductsSearchQuery(e.target.value))}
                className="w-full pl-9 pr-9 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-medium text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-1 focus:ring-brand-blue focus:bg-white"
              />
              {isBackendFetching && variants.length === 0 && (
                <div className="absolute right-3 top-1/2 -translate-y-1/2">
                  <RotateCcw className="w-3.5 h-3.5 text-brand-blue animate-spin" />
                </div>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-3 flex-1">
              <select
                aria-label="Filter by brand"
                value={brandFilter}
                onChange={(e) => dispatch(setProductsBrandFilter(e.target.value))}
                className="px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-semibold text-gray-700 focus:outline-none cursor-pointer"
              >
                <option value="all">All Brands</option>
                {availableBrands.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by category"
                value={categoryFilter}
                onChange={(e) => dispatch(setProductsCategoryFilter(e.target.value))}
                className="px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-semibold text-gray-700 focus:outline-none cursor-pointer"
              >
                <option value="all">All Categories</option>
                {availableCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by product line"
                value={productLineFilter}
                onChange={(e) => dispatch(setProductsProductLineFilter(e.target.value))}
                className="px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-semibold text-gray-700 focus:outline-none cursor-pointer"
              >
                <option value="all">All Product Lines</option>
                {availableProductLines.map((pl) => (
                  <option key={pl.id} value={pl.id}>
                    {pl.name}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by status"
                value={statusFilter}
                onChange={(e) => dispatch(setProductsStatusFilter(e.target.value as ProductsStatusFilter))}
                className="px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-semibold text-gray-700 focus:outline-none cursor-pointer"
              >
                <option value="all">All Status</option>
                <option value="active">Active Only</option>
                <option value="inactive">Inactive Only</option>
              </select>

              <select
                aria-label="Filter by stock status"
                value={stockFilter}
                onChange={(e) => dispatch(setProductsStockFilter(e.target.value as ProductsStockFilter))}
                className="px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-semibold text-gray-700 focus:outline-none cursor-pointer"
              >
                <option value="all">All Stock</option>
                <option value="in_stock">In Stock</option>
                <option value="out_of_stock">Out of Stock</option>
              </select>

              {isSuperAdmin && branches.length > 0 && (
                <select
                  aria-label="Filter by branch"
                  value={branchFilter}
                  onChange={(e) => {
                    const val = e.target.value;
                    dispatch(setProductsBranchId(val));
                    onSelectBranch?.(val);
                  }}
                  className="px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-semibold text-gray-700 focus:outline-none cursor-pointer"
                >
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.code})
                    </option>
                  ))}
                </select>
              )}

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={() => dispatch(resetProductsFilters())}
                  className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-gray-600 hover:text-gray-900 hover:bg-gray-100 rounded-xl transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </search>

      {/* Branch-Specific Stock Summary Banner for Super Admin */}
      {selectedBranchObj && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 bg-gradient-to-r from-blue-50/90 via-indigo-50/40 to-white border border-blue-200/90 rounded-2xl text-xs text-blue-900 shadow-2xs mb-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-blue-100 text-brand-blue flex items-center justify-center font-bold shadow-2xs shrink-0">
              <Building2 className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-bold text-gray-900 text-sm">{selectedBranchObj.name}</span>
                <span className="px-2 py-0.5 rounded-full bg-blue-100 text-brand-blue font-mono text-[10px] font-bold">
                  {selectedBranchObj.code || (selectedBranchObj as { shopNumber?: string }).shopNumber}
                </span>
                {isBackendFetching && (
                  <span className="flex items-center gap-1 text-[11px] text-brand-blue font-medium animate-pulse">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    Syncing...
                  </span>
                )}
              </div>
              <p className="text-[11px] text-gray-500 mt-0.5">
                Showing live on-hand inventory levels for this branch location. Prices &amp; specs apply enterprise-wide.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap font-medium">
            <div className="flex items-center gap-1.5 px-3 py-1.5 bg-white rounded-xl border border-blue-100 shadow-2xs">
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              <span className="text-gray-500 text-[11px]">In Stock:</span>
              <strong className="text-emerald-700 font-bold">{branchStockMetrics.inStock}</strong>
            </div>
            <div className="flex items-center gap-1.5 px-3 py-1.5 bg-white rounded-xl border border-blue-100 shadow-2xs">
              <span className="w-2 h-2 rounded-full bg-rose-500" />
              <span className="text-gray-500 text-[11px]">Out of Stock:</span>
              <strong className="text-rose-700 font-bold">{branchStockMetrics.outOfStock}</strong>
            </div>
            <div className="flex items-center gap-1.5 px-3 py-1.5 bg-white rounded-xl border border-blue-100 shadow-2xs">
              <Boxes className="w-3.5 h-3.5 text-brand-blue" />
              <span className="text-gray-500 text-[11px]">Branch Units:</span>
              <strong className="text-brand-blue font-bold font-mono">{branchStockMetrics.totalUnits.toLocaleString()} pcs</strong>
            </div>
          </div>
        </div>
      )}

      {/* Simplified Products Table */}
      <div className="bg-white rounded-2xl border border-gray-200/80 shadow-2xs overflow-hidden">
        <div
          tabIndex={0}
          role="region"
          aria-label="Products catalogue table"
          className="overflow-x-auto focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue"
        >
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-gray-50/70 border-b border-gray-100 text-[11px] font-bold text-gray-600">
                <th scope="col" className="py-3.5 px-3 text-center w-12">S#</th>
                <th scope="col" className="py-3.5 px-4">Product Details</th>
                <th scope="col" className="py-3.5 px-4">Specification</th>
                <th scope="col" className="py-3.5 px-3">Brand &amp; Category</th>
                <th scope="col" className="py-3.5 px-3 text-right">Retail Price</th>
                <th scope="col" className="py-3.5 px-3 text-right">Wholesale</th>
                <th scope="col" className="py-3.5 px-3 text-center">
                  {selectedBranchObj ? (
                    <span className="inline-flex items-center justify-center gap-1 text-brand-blue">
                      <span>Stock</span>
                      <span className="font-mono text-[9px] px-1 py-0.2 rounded bg-blue-100 text-brand-blue font-bold">
                        {selectedBranchObj.code || 'BRANCH'}
                      </span>
                    </span>
                  ) : (
                    'Total Stock'
                  )}
                </th>
                <th scope="col" className="py-3.5 px-3 text-center">Status</th>
                <th scope="col" className="py-3.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 text-gray-700">
              {isLoading && variants.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-gray-400">
                    <div className="flex items-center justify-center gap-2">
                      <RotateCcw className="w-4 h-4 animate-spin text-brand-blue" />
                      <span>Loading products catalogue...</span>
                    </div>
                  </td>
                </tr>
              ) : variants.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-14 text-center">
                    <div className="max-w-md mx-auto flex flex-col items-center">
                      <div className="w-12 h-12 rounded-2xl bg-blue-50 border border-blue-100 flex items-center justify-center text-brand-blue mb-3 shadow-2xs">
                        <Package className="w-6 h-6 text-brand-blue" />
                      </div>
                      <p className="text-gray-900 font-bold text-sm">
                        {selectedBranchObj && allVariants.length === 0
                          ? `No products registered for ${selectedBranchObj.name}`
                          : selectedBranchObj && stockFilter === 'in_stock'
                            ? `No items currently in stock at ${selectedBranchObj.name}`
                            : 'No products found'}
                      </p>
                      <p className="text-xs text-gray-500 mt-1 max-w-sm">
                        {allVariants.length === 0 && selectedBranchObj ? (
                          `Each branch operates with its own isolated catalogue and inventory. Import an Excel spreadsheet to populate products and initial stock for this branch.`
                        ) : selectedBranchObj && stockFilter === 'in_stock' ? (
                          <button
                            type="button"
                            onClick={() => dispatch(setProductsStockFilter('all'))}
                            className="text-brand-blue font-semibold hover:underline cursor-pointer"
                          >
                            Show all {allVariants.length} catalogue items for this branch
                          </button>
                        ) : searchQuery || brandFilter !== 'all' || categoryFilter !== 'all' || stockFilter !== 'all' ? (
                          'Try adjusting or resetting your search and filter criteria'
                        ) : (
                          'Click "+ Add Product" to add your first product'
                        )}
                      </p>
                      {allVariants.length === 0 && selectedBranchObj && onOpenImport && (
                        <button
                          type="button"
                          onClick={onOpenImport}
                          className="mt-4 inline-flex items-center gap-2 px-4 py-2.5 bg-brand-blue text-white rounded-xl text-xs font-bold hover:bg-blue-700 transition shadow-xs cursor-pointer active:scale-95"
                        >
                          <Building2 className="w-4 h-4" />
                          Import Excel Sheet for {selectedBranchObj.name}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                variants.map((item, idx) => (
                  <ProductTableRow
                    key={item.id}
                    item={item}
                    rowIndex={(safePage - 1) * pageSize + idx + 1}
                    canManage={canManage}
                    effectiveBranchId={effectiveBranchId}
                    onToggleStatus={handleToggleStatus}
                  />
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Controls */}
        <Pagination
          currentPage={safePage}
          totalItems={totalItems}
          pageSize={pageSize}
          onPageChange={(newPage) => dispatch(setProductsPage(newPage))}
          onPageSizeChange={(newSize) => dispatch(setProductsPageSize(newSize))}
          pageSizeOptions={[10, 25, 50, 100]}
          itemName="products"
        />

        {totalItems <= 10 && (
          <div className="p-3.5 border-t border-gray-100 flex items-center justify-between text-xs text-gray-500 bg-gray-50/50">
            <span>
              Showing <strong className="text-gray-800">{variants.length}</strong> of{' '}
              <strong className="text-gray-800">{totalItems}</strong> products
            </span>
            <span className="text-[11px] text-gray-400">
              Click &quot;Edit&quot; to modify specifications or prices
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

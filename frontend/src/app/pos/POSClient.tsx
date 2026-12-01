'use client';

import React, { useState, useEffect, useMemo, useCallback, useRef, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { ShoppingCart } from 'lucide-react';
import { useAppSelector, useAppDispatch } from '@/store';
import {
  erpApi,
  useGetBranchesQuery as useGetDemoBranchesQuery,
  useGetBrandsQuery,
  useGetCategoriesQuery,
  useGetSizesQuery,
  useGetThicknessesQuery,
  useGetCatalogueProductsQuery,
  useGetProductVariantsQuery,
  useGetInventoryBalancesQuery,
  useGetPOSSettingsQuery,
  useUpdatePOSSettingsMutation,
  useGetHeldSalesQuery,
  useHoldSaleMutation,
  useDeleteHeldSaleMutation,
  useCompletePOSCheckoutMutation,
} from '@/store/services/apiSlice';
import {
  posApi,
  POS_API_BASE_URL,
  useGetPOSBootstrapQuery,
  useGetPOSOutOfStockQuery,
  useGetBranchesQuery as useGetBackendBranchesQuery,
  useGetHeldSalesQuery as useGetBackendHeldSalesQuery,
  useHoldSaleMutation as useHoldSaleBackendMutation,
  useDeleteHeldSaleMutation as useDeleteHeldSaleBackendMutation,
  useCompleteCheckoutMutation as useCompleteBackendCheckoutMutation,
  useCreateCustomerMutation as useCreateCustomerBackendMutation,
  useGetCustomersQuery as useGetBackendCustomersQuery,
  useGetInvoiceByIdQuery as useGetBackendInvoiceByIdQuery,
  POSCheckoutInput,
} from '@/store/services/posApi';
import { catalogueApi } from '@/store/services/catalogueApi';
import { inventoryApi } from '@/store/services/inventoryApi';
import {
  saveMasterSnapshot,
  getMasterSnapshot,
  queueOfflineSale,
  POSMasterSnapshot,
} from '@/lib/offline/posOfflineDb';
import { usePOSOfflineSync, SyncResult } from '@/lib/offline/posOfflineSync';
import { hasPermission } from '@/lib/permissions';
import {
  CatalogueProduct,
  POSCartItem,
  PaymentMethod,
  HeldSale,
  Invoice,
  SaleType,
  PaymentArrangement,
  Customer,
  Branch,
  Brand,
  Category,
  MattressSize,
  MattressThickness,
  ProductVariant,
  InventoryBalance,
} from '@/types';
import { STORAGE_KEYS } from '@/lib/demo-db/schema';
import { demoStorage } from '@/lib/demo-db/storage';
import POSHeader from '@/components/pos/POSHeader';
import SaleTypeSelector from '@/components/pos/SaleTypeSelector';
import RepriceConfirmModal from '@/components/pos/RepriceConfirmModal';
import POSCustomerModal from '@/components/pos/POSCustomerModal';
import BrandSelector from '@/components/pos/BrandSelector';
import { isPillowCategory } from '@/lib/pos/pillowCategory';
import CategorySidebar from '@/components/pos/CategorySidebar';
import ProductGrid from '@/components/pos/ProductGrid';
import ProductConfigModal from '@/components/pos/ProductConfigModal';
import POSProductSearchModal from '@/components/pos/POSProductSearchModal';
import POSCart from '@/components/pos/POSCart';
import POSFooter from '@/components/pos/POSFooter';
import InvoiceReceiptModal from '@/components/pos/InvoiceReceiptModal';
import HeldSalesModal from '@/components/pos/HeldSalesModal';
import POSSettingsModal from '@/components/pos/POSSettingsModal';
import NewSaleConfirmModal from '@/components/pos/NewSaleConfirmModal';
import PaymentCheckoutModal, { CheckoutSubmitData } from '@/components/pos/PaymentCheckoutModal';
import Sidebar from '@/components/layout/Sidebar';
import PendingOfflineSalesModal from '@/components/pos/PendingOfflineSalesModal';
import { printThermalReceipt } from '@/utils/thermalPrinter';
import Toast, { ToastMessage } from '@/components/common/Toast';
import { buildInvoiceTimestamp } from '@/lib/pos/invoiceDate';

function computeDefaultDueDate(days: number = 30): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function POSContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const editInvoiceId = searchParams?.get('editInvoiceId');
  const [editingInvoice, setEditingInvoice] = useState<{ id: string; invoiceNumber: string } | null>(null);

  const dispatch = useAppDispatch();
  const currentUser = useAppSelector((state) => state.auth.currentUser);
  const isSuperAdmin = currentUser?.role === 'SUPER_ADMIN';

  // In production or with active API, default to backend mode unless explicitly overridden to 'demo'
  const isBackendMode = process.env.NEXT_PUBLIC_DATA_MODE !== 'demo';

  const [isMounted, setIsMounted] = useState(false);
  useEffect(() => {
    setIsMounted(true);
  }, []);

  // Optimistic tracking for smooth instant stock updates after checkout

  // Selected fulfilling branch for cross-branch stock viewing & selling
  const [selectedStockBranchId, setSelectedStockBranchId] = useState<string | null>(null);

  // Main ERP Navigation Drawer Sidebar state in POS
  const [isNavSidebarOpen, setIsNavSidebarOpen] = useState<boolean>(false);

  // Quick Product Search & Add Modal (Image 1 & 2 Sanitary Style)
  const [isSearchModalOpen, setIsSearchModalOpen] = useState<boolean>(false);

  // Pending Offline Sales Details Modal
  const [isOfflineSalesModalOpen, setIsOfflineSalesModalOpen] = useState<boolean>(false);

  // Global keyboard shortcut '/' to open Quick Search Modal
  useEffect(() => {
    const handleGlobalKey = (e: KeyboardEvent) => {
      if (e.key === '/' && !['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement)?.tagName)) {
        e.preventDefault();
        setIsSearchModalOpen(true);
      }
    };
    window.addEventListener('keydown', handleGlobalKey);
    return () => window.removeEventListener('keydown', handleGlobalKey);
  }, []);

  // Offline Resilience & Synchronization
  const [offlineSnapshot, setOfflineSnapshot] = useState<POSMasterSnapshot | null>(null);

  // Single Consolidated POS Bootstrap Query (Replaces 8 separate parallel queries)
  // Cache-first Stale-While-Revalidate: Loads instantly from cache on route change with background refresh
  const { data: bootstrapData } = useGetPOSBootstrapQuery(undefined, {
    skip: !isBackendMode,
  });

  // Direct backend branches query skipped in backend mode because pos/bootstrap already returns all branches
  const { data: backendBranches = [] } = useGetBackendBranchesQuery(undefined, { skip: true });

  // Demo Queries strictly skipped when in backend mode (eliminating extra network waterfall)
  const { data: demoBranches = [] } = useGetDemoBranchesQuery(undefined, { skip: isBackendMode });
  const { data: demoBrands = [] } = useGetBrandsQuery(undefined, { skip: isBackendMode });
  const { data: demoCategories = [] } = useGetCategoriesQuery(undefined, { skip: isBackendMode });
  const { data: demoSizes = [] } = useGetSizesQuery(undefined, { skip: isBackendMode });
  const { data: demoThicknesses = [] } = useGetThicknessesQuery(undefined, { skip: isBackendMode });
  const { data: demoProducts = [], refetch: refetchDemoProducts } = useGetCatalogueProductsQuery(undefined, { skip: isBackendMode });
  const { data: demoVariants = [], refetch: refetchDemoVariants } = useGetProductVariantsQuery(undefined, { skip: isBackendMode });
  const { data: demoInventoryBalances = [], refetch: refetchDemoInventory } = useGetInventoryBalancesQuery(undefined, { skip: isBackendMode });
  const { data: posSettings } = useGetPOSSettingsQuery(undefined, { skip: isBackendMode });
  const { data: demoHeldSales = [] } = useGetHeldSalesQuery(undefined, { skip: isBackendMode });

  // Unified Branches (Guaranteed non-empty with multiple safety fallback layers)
  const branches: Branch[] = useMemo(() => {
    const bootstrapList = bootstrapData?.branches || [];
    const backendBranchesList = backendBranches || [];
    const demoList = demoBranches || [];
    const offlineList = offlineSnapshot?.branches || (offlineSnapshot?.activeBranch ? [offlineSnapshot.activeBranch] : []);

    const rawList = bootstrapData?.branches
      ? bootstrapList
      : backendBranchesList.length > 0
        ? backendBranchesList
        : offlineList.length > 0
          ? offlineList
          : demoList;

    let list = rawList.map((b: any) => ({
      ...b,
      id: String(b.id || b._id || ''),
    })) as Branch[];

    // Resilient fallback: ensure list is never empty in POS
    if (list.length === 0) {
      const userBranch = (currentUser as any)?.branch;
      list = [{
        id: String(currentUser?.assignedBranchId || currentUser?.branchId || userBranch?.id || '6af61ab1d8d8f3cefda444c0'),
        name: userBranch?.name || 'Molty Store Korangi 2-1/2',
        code: userBranch?.code || 'SHOP-SHOP212',
        shopNumber: userBranch?.shopNumber || 'Shop#2 1/2',
        type: (userBranch?.type as any) || 'RETAIL_STORE',
        city: userBranch?.city || 'Karachi',
        address: userBranch?.address || 'Commercial Market',
        phone: userBranch?.phone || '03312625786',
        isActive: true,
      } as Branch];
    }

    return list;
  }, [bootstrapData?.branches, backendBranches, demoBranches, offlineSnapshot, currentUser]);

  // Active Terminal Branch (Always returns a valid branch)
  const activeBranch = useMemo(() => {
    const userBranchId = currentUser?.assignedBranchId || currentUser?.branchId;
    if (userBranchId && !isSuperAdmin) {
      const found = branches.find(
        (b) =>
          String(b.id) === String(userBranchId) ||
          String((b as any)._id) === String(userBranchId) ||
          String(b.code).toLowerCase() === String(userBranchId).toLowerCase()
      );
      if (found) return found;
    }

    if (isSuperAdmin && (posSettings?.selectedBranchId || posSettings?.branchId)) {
      const targetId = posSettings?.selectedBranchId || posSettings?.branchId;
      const found = branches.find((b) => b.id === targetId || (b as any)._id === targetId);
      if (found) return found;
    }

    // If Super Admin switched fulfilling branch in the header switcher, use it if activeBranch not specifically locked
    if (isSuperAdmin && selectedStockBranchId) {
      const found = branches.find((b) => b.id === selectedStockBranchId || (b as any)._id === selectedStockBranchId);
      if (found) return found;
    }

    if (userBranchId) {
      const found = branches.find(
        (b) =>
          String(b.id) === String(userBranchId) ||
          String((b as any)._id) === String(userBranchId) ||
          String(b.code).toLowerCase() === String(userBranchId).toLowerCase()
      );
      if (found) return found;
    }

    return branches[0] || null;
  }, [branches, currentUser, posSettings, isSuperAdmin, selectedStockBranchId]);

  // Effective stock branch (switched in header or own terminal branch)
  const effectiveStockBranchId = selectedStockBranchId || activeBranch?.id;

  const [stockFilter, setStockFilter] = useState<'ALL' | 'IN_STOCK' | 'OUT_OF_STOCK'>('IN_STOCK');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState<string>('');

  // Debounce search query to keep typing responsive at 60 FPS
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearchQuery(searchQuery);
    }, 150);
    return () => clearTimeout(handler);
  }, [searchQuery]);

  // Progressive Staged Out-of-Stock Query:
  // Immediately uses cached data on remount so returning from other pages has 0 delay and zero reload!
  const shouldSkipOutOfStock = !isBackendMode;
  const { data: outOfStockData } = useGetPOSOutOfStockQuery(
    effectiveStockBranchId ? { branchId: effectiveStockBranchId } : undefined,
    { skip: shouldSkipOutOfStock }
  );

  // Eager Background Customers Warmup (Loads right alongside bootstrap and stays in 24h cache)
  const { data: backendWarmedCustomers = [] } = useGetBackendCustomersQuery(
    effectiveStockBranchId ? { branchId: effectiveStockBranchId } : undefined,
    { skip: !isBackendMode }
  );

  const { data: backendHeldSales = [] } = useGetBackendHeldSalesQuery(undefined, { skip: !isBackendMode });

  // Mutations
  const [updateSettings] = useUpdatePOSSettingsMutation();
  const [holdSaleMutation] = useHoldSaleMutation();
  const [deleteHeldSaleMutation] = useDeleteHeldSaleMutation();
  const [completeCheckoutMutation, { isLoading: isDemoCheckingOut }] =
    useCompletePOSCheckoutMutation();

  const [holdSaleBackendMutation] = useHoldSaleBackendMutation();
  const [deleteHeldSaleBackendMutation] = useDeleteHeldSaleBackendMutation();
  const [completeCheckoutBackendMutation, { isLoading: isBackendCheckingOut }] =
    useCompleteBackendCheckoutMutation();
  const [createCustomerBackendMutation] = useCreateCustomerBackendMutation();

  const { data: backendEditingInvoice } = useGetBackendInvoiceByIdQuery(
    editInvoiceId || '',
    { skip: !isBackendMode || !editInvoiceId }
  );

  const [isLocalCheckingOut, setIsLocalCheckingOut] = useState<boolean>(false);
  const isCheckingOut = isLocalCheckingOut || (isBackendMode ? isBackendCheckingOut : isDemoCheckingOut);
  const isCheckoutLockRef = useRef<boolean>(false);

  // Sync manager hook
  const {
    isOnline,
    pendingCount,
    pendingSales,
    isSyncing,
    triggerSync,
    refreshPendingCount,
  } = usePOSOfflineSync(
    useCallback(
      async (payload) => {
        return await completeCheckoutBackendMutation(payload).unwrap();
      },
      [completeCheckoutBackendMutation]
    ),
    useCallback(
      (result: SyncResult) => {
        dispatch(inventoryApi.util.invalidateTags(['StockBalance', 'InventorySummary', 'StockMovement']));
        dispatch(catalogueApi.util.invalidateTags(['Variant', 'Product']));
        dispatch(posApi.util.invalidateTags(['POSCatalogue', 'Customer', 'CustomerLedger']));
      },
      [dispatch]
    ),
    useCallback(
      async (customerData: any) => {
        return await createCustomerBackendMutation(customerData).unwrap();
      },
      [createCustomerBackendMutation]
    )
  );

  useEffect(() => {
    if (!isBackendMode || !isOnline) return;

    const refreshCatalogue = () => {
      if (document.visibilityState === 'visible') {
        dispatch(posApi.util.invalidateTags(['POSCatalogue']));
      }
    };
    const changes = typeof EventSource === 'undefined' ? null : new EventSource(`${POS_API_BASE_URL}/pos/changes`, { withCredentials: true });
    if (changes) {
      changes.onopen = refreshCatalogue;
      changes.onmessage = refreshCatalogue;
    } else {
      refreshCatalogue();
    }
    document.addEventListener('visibilitychange', refreshCatalogue);
    const fallback = window.setInterval(refreshCatalogue, 30000);
    return () => {
      changes?.close();
      window.clearInterval(fallback);
      document.removeEventListener('visibilitychange', refreshCatalogue);
    };
  }, [dispatch, isBackendMode, isOnline]);

  // Load offline snapshot on mount
  useEffect(() => {
    getMasterSnapshot().then((snap) => {
      if (snap) setOfflineSnapshot(snap);
    });
  }, []);

  // Permission guard: If branch has POS permission disabled, redirect to unauthorized
  useEffect(() => {
    if (currentUser && currentUser.role !== 'SUPER_ADMIN' && !hasPermission(currentUser, 'pos:view')) {
      router.push('/unauthorized');
    }
  }, [currentUser, router]);

  // Unified Data (Online Primary with Offline Snapshot Fallback)
  const brands: Brand[] = useMemo(() => {
    const list = bootstrapData?.brands ?? offlineSnapshot?.brands ?? demoBrands;

    return list.map((b: any) => ({
      ...b,
      id: String(b.id || b._id || ''),
    })) as Brand[];
  }, [bootstrapData?.brands, demoBrands, offlineSnapshot]);

  const categories: Category[] = useMemo(() => {
    const list = bootstrapData?.categories ?? offlineSnapshot?.categories ?? demoCategories;

    return list.map((c: any) => ({
      ...c,
      id: String(c.id || c._id || ''),
      brandId: String(c.brandId?._id || c.brandId || c.brand?._id || c.brand?.id || ''),
      status: c.status || 'ACTIVE',
    })) as Category[];
  }, [bootstrapData?.categories, demoCategories, offlineSnapshot]);

  const sizes: MattressSize[] = useMemo(() => {
    const list = bootstrapData?.sizes ?? offlineSnapshot?.sizes ?? demoSizes;

    return list.map((s: any) => ({
      ...s,
      id: String(s.id || s._id || ''),
      status: s.status || 'ACTIVE',
    })) as MattressSize[];
  }, [bootstrapData?.sizes, demoSizes, offlineSnapshot]);

  const thicknesses: MattressThickness[] = useMemo(() => {
    const list = bootstrapData?.thicknesses ?? offlineSnapshot?.thicknesses ?? demoThicknesses;

    return list.map((t: any) => ({
      ...t,
      id: String(t.id || t._id || ''),
      value: Number(t.value || 0),
      status: t.status || 'ACTIVE',
    })) as MattressThickness[];
  }, [bootstrapData?.thicknesses, demoThicknesses, offlineSnapshot]);

  // Bootstrap / Warmed / Offline Customers
  const masterCustomers: Customer[] = useMemo(() => {
    let list: any[] = [];
    if (Array.isArray(backendWarmedCustomers) && backendWarmedCustomers.length > 0) {
      list = backendWarmedCustomers;
    } else if (Array.isArray(bootstrapData?.customers) && bootstrapData.customers.length > 0) {
      list = bootstrapData.customers;
    } else if (Array.isArray(offlineSnapshot?.customers)) {
      list = offlineSnapshot.customers;
    }

    return (list || []).map((c: any) => ({
      ...c,
      id: String(c.id || c._id || ''),
      _id: String(c.id || c._id || ''),
    })) as Customer[];
  }, [backendWarmedCustomers, bootstrapData?.customers, offlineSnapshot?.customers]);

  // Fast O(1) Master Metadata Maps to completely eliminate repetitive .find() across thousands of variants
  const { categoryMap, brandMap, sizeMap, thicknessMap } = useMemo(() => {
    const cMap = new Map<string, Category>();
    categories.forEach((c) => cMap.set(String(c.id), c));
    const bMap = new Map<string, Brand>();
    brands.forEach((b) => bMap.set(String(b.id), b));
    const sMap = new Map<string, MattressSize>();
    sizes.forEach((s) => sMap.set(String(s.id), s));
    const tMap = new Map<string, MattressThickness>();
    thicknesses.forEach((t) => tMap.set(String(t.id), t));
    return { categoryMap: cMap, brandMap: bMap, sizeMap: sMap, thicknessMap: tMap };
  }, [categories, brands, sizes, thicknesses]);

  const { productLineMap, productLineMapByCompound } = useMemo(() => {
    const idMap = new Map<string, any>();
    const compoundMap = new Map<string, any>();
    (bootstrapData?.productLines || []).forEach((pl: any) => {
      const id = String(pl.id || pl._id || '');
      if (id) idMap.set(id, pl);

      const brandId = String(pl.brandId?._id || pl.brandId?.id || pl.brandId || '');
      const categoryId = String(pl.categoryId?._id || pl.categoryId?.id || pl.categoryId || '');
      const name = String(pl.name || '').trim().toLowerCase();
      if (brandId && categoryId && name) {
        compoundMap.set(`${brandId}_${categoryId}_${name}`, pl);
      }
    });
    return { productLineMap: idMap, productLineMapByCompound: compoundMap };
  }, [bootstrapData?.productLines]);

  const hasBootstrapData = !!bootstrapData;
  const products: CatalogueProduct[] = useMemo(() => {
    const backendInStock = bootstrapData?.products || [];
    const backendOutOfStock = outOfStockData?.products || [];
    const offlineList = offlineSnapshot?.products || [];
    const demoList = demoProducts || [];

    let list: any[] = [];
    if (hasBootstrapData || outOfStockData) {
      const seen = new Set<string>();
      const merged: any[] = [];
      for (const p of [...backendInStock, ...backendOutOfStock]) {
        const id = String(p.id || p._id || '');
        if (id && !seen.has(id)) {
          seen.add(id);
          merged.push(p);
        }
      }
      list = merged;
    } else if (offlineList.length > 0) {
      list = offlineList;
    } else {
      list = demoList;
    }

    return list.map((p: any) => {
      const plId = String(p.productLineId?._id || p.productLineId || p.productLine?._id || p.productLine?.id || '');
      const brandId = String(p.brandId?._id || p.brandId || p.brand?._id || p.brand?.id || '');
      const categoryId = String(p.categoryId?._id || p.categoryId || p.category?._id || p.category?.id || '');
      const prodName = String(p.name || '').trim().toLowerCase();
      const compoundKey = `${brandId}_${categoryId}_${prodName}`;

      const plObj = (p.productLineId && typeof p.productLineId === 'object' ? p.productLineId : null)
        || productLineMap.get(plId)
        || productLineMapByCompound.get(compoundKey);
      const lineImg = plObj?.imageUrl || (p.productLine && typeof p.productLine === 'object' && p.productLine.imageUrl) || '';

      const catObj = categoryMap.get(categoryId);
      const brandObj = brandMap.get(brandId);

      return {
        ...p,
        id: String(p.id || p._id || ''),
        brandId,
        categoryId,
        category: catObj || p.category,
        brand: brandObj || p.brand,
        productLineId: plId || plObj?.id || plObj?._id,
        productLine: plObj || p.productLine,
        productLineName: p.productLineName || plObj?.name || p.productLine?.name || '',
        imageUrl: p.imageUrl || lineImg || '/assets/mattress/foam1.png',
        code: p.code || `${brandObj?.code || p.brand?.code || 'MF'}-${catObj?.code || p.category?.code || 'CAT'}`.toUpperCase(),
        name: p.name || 'Unnamed Product',
        posDisplayName: p.posDisplayName || plObj?.posDisplayName || '',
        status: p.status || 'ACTIVE',
      };
    }) as CatalogueProduct[];
  }, [hasBootstrapData, bootstrapData?.products, outOfStockData, demoProducts, offlineSnapshot, productLineMap, productLineMapByCompound, categoryMap, brandMap]);

  const variants: ProductVariant[] = useMemo(() => {
    const backendInStock = bootstrapData?.variants || [];
    const backendOutOfStock = outOfStockData?.variants || [];
    const offlineList = offlineSnapshot?.variants || [];
    const demoList = demoVariants || [];

    let list: any[] = [];
    if (hasBootstrapData || outOfStockData) {
      const seen = new Set<string>();
      const merged: any[] = [];
      for (const v of [...backendInStock, ...backendOutOfStock]) {
        const id = String(v.id || v._id || '');
        if (id && !seen.has(id)) {
          seen.add(id);
          merged.push(v);
        }
      }
      list = merged;
    } else if (offlineList.length > 0) {
      list = offlineList;
    } else {
      list = demoList;
    }

    return list.map((v: any) => {
      const pId = String(v.productId?._id || v.productId || v.product?._id || v.product?.id || '');
      const bId = String(v.brandId?._id || v.brandId || v.brand?._id || v.brand?.id || '');
      const cId = String(v.categoryId?._id || v.categoryId || v.category?._id || v.category?.id || '');
      const sId = String(v.sizeId?._id || v.sizeId || v.size?._id || v.size?.id || '');
      const tId = String(v.thicknessId?._id || v.thicknessId || v.thickness?._id || v.thickness?.id || '');
      const retPrice = v.retailPrice || v.walkInPrice || 0;
      return {
        ...v,
        id: String(v.id || v._id || ''),
        sku: v.sku || '',
        posDisplayName: v.posDisplayName || '',
        productId: pId,
        brandId: bId,
        categoryId: cId,
        sizeId: sId,
        thicknessId: tId,
        retailPrice: retPrice,
        walkInPrice: v.walkInPrice || retPrice,
        wholesalePrice: v.wholesalePrice || 0,
        distributorPrice: v.distributorPrice || 0,
        stock: v.stock ?? v.onHand ?? 0,
        status: v.status || 'ACTIVE',
      };
    }) as ProductVariant[];
  }, [hasBootstrapData, bootstrapData?.variants, outOfStockData, demoVariants, offlineSnapshot]);

  const isRetailAllowed = activeBranch?.settings?.allowRetailSales ?? true;

  const rawStock = useMemo(() => {
    return bootstrapData?.inventoryBalances ?? offlineSnapshot?.inventoryBalances ?? demoInventoryBalances;
  }, [bootstrapData?.inventoryBalances, offlineSnapshot, demoInventoryBalances]);

  const inventoryBalances: InventoryBalance[] = useMemo(() => {
    const list = Array.isArray(rawStock) ? rawStock : [];
    return list.map((b: any) => {
      const rawAvail = b.available !== undefined && b.available !== null ? Number(b.available) : Number(b.onHand || 0);
      const av = Math.max(0, rawAvail);
      return {
        id: String(b.id || b._id || ''),
        sku: b.sku || '',
        branchId: String(b.branchId?._id || b.branchId?.id || b.branchId || ''),
        stockLocationId: String(b.stockLocationId?._id || b.stockLocationId || 'LOC-FLOOR'),
        productId: String(b.variant?.productId?._id || b.variant?.productId || b.productId || ''),
        variantId: String(b.variantId?._id || b.variantId || b.variant?._id || b.variant?.id || b.sku || ''),
        productName: b.variant?.productId?.name || b.productName || '',
        brandName: b.variant?.productId?.brandId?.name || b.brandName || '',
        categoryName: b.variant?.productId?.categoryId?.name || b.categoryName || '',
        sizeLabel: b.variant?.sizeId?.displayLabel || b.sizeLabel || '',
        thicknessInches: Number(b.variant?.thicknessId?.value || b.thicknessInches || 0),
        onHand: Math.max(0, Number(b.onHand || 0)),
        reserved: Number(b.reserved || 0),
        available: av,
        reorderLevel: Number(b.reorderLevel || 5),
        stockStatus: (av > 0 ? 'IN_STOCK' : 'OUT_OF_STOCK') as any,
        updatedAt: b.updatedAt || new Date().toISOString(),
      };
    });
  }, [rawStock]);

  const rawHeld = isBackendMode
    ? (Array.isArray(backendHeldSales) ? backendHeldSales : (backendHeldSales as any)?.data || [])
    : demoHeldSales;
  const heldSales: HeldSale[] = (Array.isArray(rawHeld) ? rawHeld : []) as HeldSale[];

  const pendingQuantities = useMemo(() => {
    const quantities = new Map<string, number>();
    for (const { checkoutPayload } of pendingSales) {
      const branchId = checkoutPayload.sourceBranchId || checkoutPayload.branchId;
      if (branchId !== effectiveStockBranchId) continue;
      for (const { sku, quantity } of checkoutPayload.items) {
        quantities.set(sku, (quantities.get(sku) || 0) + quantity);
      }
    }
    return quantities;
  }, [pendingSales, effectiveStockBranchId]);

  // Filtered inventory balances for effective stock branch
  const branchBalances = useMemo(() => {
    if (!effectiveStockBranchId) return inventoryBalances;
    return inventoryBalances.filter((b) => b.branchId === effectiveStockBranchId).map((balance) => {
      const pending = pendingQuantities.get(balance.sku) || 0;
      if (!pending) return balance;
      return {
        ...balance,
        onHand: Math.max(0, balance.onHand - pending),
        available: Math.max(0, (balance.available ?? balance.onHand) - pending),
      };
    });
  }, [inventoryBalances, effectiveStockBranchId, pendingQuantities]);

  // Fast O(1) balance maps to eliminate O(N*M) lookup lag
  const { balanceByVariantId, balanceBySku } = useMemo(() => {
    const byVariant = new Map<string, InventoryBalance>();
    const bySku = new Map<string, InventoryBalance>();
    for (let i = 0; i < branchBalances.length; i++) {
      const b = branchBalances[i];
      if (b.variantId) byVariant.set(b.variantId, b);
      if (b.sku) bySku.set(b.sku, b);
    }
    return { balanceByVariantId: byVariant, balanceBySku: bySku };
  }, [branchBalances]);

  // Fast O(N) Variant Stock Map
  const variantStockMap = useMemo(() => {
    const map: Record<string, number> = {};
    for (let i = 0; i < variants.length; i++) {
      const v = variants[i];
      const balance = balanceByVariantId.get(v.id) || balanceBySku.get(v.sku);
      let baseStock = 0;
      if (balance) {
        baseStock = balance.available !== undefined && balance.available !== null ? balance.available : (balance.onHand || 0);
      } else if (!isBackendMode || !effectiveStockBranchId) {
        baseStock = Math.max(0, (v.stock ?? 0) - (pendingQuantities.get(v.sku) || 0));
      }
      map[v.id] = baseStock;
    }
    return map;
  }, [variants, balanceByVariantId, balanceBySku, pendingQuantities, isBackendMode, effectiveStockBranchId]);

  // Fast O(V) group variants by product ID
  const variantsByProductId = useMemo(() => {
    const map = new Map<string, ProductVariant[]>();
    for (let i = 0; i < variants.length; i++) {
      const v = variants[i];
      if (v.status !== 'ACTIVE' && v.status) continue;
      const pId = String(v.productId);
      const list = map.get(pId);
      if (list) {
        list.push(v);
      } else {
        map.set(pId, [v]);
      }
    }
    return map;
  }, [variants]);

  // Fast O(1) variant lookup maps
  const { variantById, variantBySku } = useMemo(() => {
    const byId = new Map<string, ProductVariant>();
    const bySku = new Map<string, ProductVariant>();
    for (let i = 0; i < variants.length; i++) {
      const v = variants[i];
      byId.set(v.id, v);
      if (v.sku) bySku.set(v.sku, v);
    }
    return { variantById: byId, variantBySku: bySku };
  }, [variants]);

  // Products associated with the effective stock branch
  const branchProductIds = useMemo(() => {
    const pIdSet = new Set<string>();

    // 1. Products that have a recorded StockBalance in this branch
    for (let i = 0; i < branchBalances.length; i++) {
      const b = branchBalances[i];
      if (b.productId) pIdSet.add(String(b.productId));
      if (b.variantId) {
        const v = variantById.get(b.variantId) || variantBySku.get(b.sku);
        if (v && v.productId) pIdSet.add(String(v.productId));
      }
    }

    // 2. All active catalogue products (master products or branch-owned products)
    for (let i = 0; i < products.length; i++) {
      const p = products[i];
      if (!(p as any).branchId || !effectiveStockBranchId || String((p as any).branchId) === String(effectiveStockBranchId)) {
        pIdSet.add(String(p.id));
      }
    }

    // Fallback: If no products matched, show all products
    if (pIdSet.size === 0) {
      products.forEach((p) => pIdSet.add(String(p.id)));
    }

    return pIdSet;
  }, [branchBalances, variants, products, effectiveStockBranchId]);

  // Fast O(P) Brand Stock Map (sum of variant stock for each brand within this branch)
  const brandStockMap = useMemo(() => {
    const map: Record<string, number> = {};
    for (let i = 0; i < products.length; i++) {
      const p = products[i];
      if ((p.status && p.status !== 'ACTIVE') || !p.brandId) continue;
      if (!branchProductIds.has(String(p.id))) continue;
      const pVariants = variantsByProductId.get(String(p.id));
      if (!pVariants) continue;
      let pStock = 0;
      for (let j = 0; j < pVariants.length; j++) {
        pStock += variantStockMap[pVariants[j].id] || 0;
      }
      map[p.brandId] = (map[p.brandId] || 0) + pStock;
    }
    return map;
  }, [products, branchProductIds, variantsByProductId, variantStockMap]);

  // Brand products count helper (scoped to this branch)
  const brandProductCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    if (Array.isArray(products)) {
      products.forEach((p) => {
        if ((!p.status || p.status === 'ACTIVE') && p.brandId && branchProductIds.has(String(p.id))) {
          const bId = String(p.brandId);
          counts[bId] = (counts[bId] || 0) + 1;
        }
      });
    }
    return counts;
  }, [products, branchProductIds]);

  // Auto-save snapshot to IndexedDB when live data is loaded online
  useEffect(() => {
    if (brands.length > 0 && products.length > 0 && isOnline) {
      saveMasterSnapshot({
        brands,
        categories,
        sizes,
        thicknesses,
        products,
        variants,
        inventoryBalances,
        customers: masterCustomers,
        activeBranch,
        branches,
        lastUpdated: new Date().toISOString(),
      });
    }
  }, [brands, categories, sizes, thicknesses, products, variants, inventoryBalances, masterCustomers, activeBranch, branches, isOnline]);

  // Selected Brand and Category States
  const [chosenBrandId, setChosenBrandId] = useState<string | null>(null);

  // Branch-scoped Brands: Only brands that have products or stock in this branch (or assigned to this branch)
  const branchBrands = useMemo(() => {
    const filtered = brands.filter((b) => {
      if ((b as any).branchId && String((b as any).branchId) === String(effectiveStockBranchId)) {
        return true;
      }
      const hasProducts = (brandProductCounts[b.id] || 0) > 0;
      const hasStock = (brandStockMap[b.id] || 0) > 0;
      return hasProducts || hasStock;
    });
    return filtered.length > 0 ? filtered : brands;
  }, [brands, brandProductCounts, brandStockMap, effectiveStockBranchId]);

  const selectedBrandId = useMemo(() => {
    const availableBrands = branchBrands.length > 0 ? branchBrands : brands;

    // 1. If chosen brand has available stock (> 0) in this branch, keep it
    if (
      chosenBrandId &&
      availableBrands.some((b) => String(b.id) === String(chosenBrandId)) &&
      (brandStockMap[chosenBrandId] || 0) > 0
    ) {
      return chosenBrandId;
    }

    // 2. High priority: First brand that has available stock (> 0) in this branch
    const brandInStock = availableBrands.find((b) => (brandStockMap[b.id] || 0) > 0);
    if (brandInStock) return brandInStock.id;

    // 3. If chosen brand has products even if out of stock, retain it
    if (
      chosenBrandId &&
      availableBrands.some((b) => String(b.id) === String(chosenBrandId)) &&
      (brandProductCounts[chosenBrandId] || 0) > 0
    ) {
      return chosenBrandId;
    }

    // 4. Second priority: First brand that has active products in this branch
    const brandWithProducts = availableBrands.find((b) => (brandProductCounts[b.id] || 0) > 0);
    if (brandWithProducts) return brandWithProducts.id;

    // 5. Fallback: First brand
    return availableBrands[0]?.id || '';
  }, [chosenBrandId, branchBrands, brands, brandStockMap, brandProductCounts]);

  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('ALL');

  // Flow 07 Unified POS Multi-Tier & Credit States
  const [saleType, setSaleType] = useState<SaleType>('WALK_IN');
  const [pendingSaleType, setPendingSaleType] = useState<SaleType | null>(null);
  const [isRepriceModalOpen, setIsRepriceModalOpen] = useState(false);

  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [isCustomerModalOpen, setIsCustomerModalOpen] = useState(false);

  const [paymentArrangement, setPaymentArrangement] = useState<PaymentArrangement>('FULL');
  const [dueDate, setDueDate] = useState<string>(() => computeDefaultDueDate(30));
  const [invoiceDate, setInvoiceDate] = useState<string | null>(null);
  const [creditOverride, setCreditOverride] = useState(false);

  // Cart State (Persisted in localStorage)
  const [cartItems, setCartItems] = useState<POSCartItem[]>(() => {
    return demoStorage.getItem<POSCartItem[]>(STORAGE_KEYS.POS_CART, []);
  });

  useEffect(() => {
    if (isMounted) demoStorage.setItem(STORAGE_KEYS.POS_CART, cartItems);
  }, [cartItems, isMounted]);

  // Pre-load existing invoice items and configuration when editing an invoice
  useEffect(() => {
    if (backendEditingInvoice && editInvoiceId) {
      setEditingInvoice({
        id: String(backendEditingInvoice.id || (backendEditingInvoice as any)._id),
        invoiceNumber: backendEditingInvoice.invoiceNumber,
      });

      if (backendEditingInvoice.items && backendEditingInvoice.items.length > 0) {
        const loadedItems: POSCartItem[] = backendEditingInvoice.items.map((it: any) => ({
          variantId: String(it.variantId || it.sku),
          productId: String(it.productId || it.variantId || it.sku),
          productName: it.productName,
          sku: it.sku,
          brandName: it.brandName || 'Molty',
          categoryName: it.categoryName || 'Foam',
          quantity: it.quantity || 1,
          unitPrice: it.unitPrice || 0,
          discount: it.discount || 0,
          lineTotal: it.lineTotal || (it.unitPrice || 0) * (it.quantity || 1),
          sizeLabel: it.sizeLabel || '',
          thicknessLabel: it.thicknessLabel || '',
          availableStock: 999,
          retailPrice: it.unitPrice,
          wholesalePrice: it.unitPrice,
          distributorPrice: it.unitPrice,
        }));
        setCartItems(loadedItems);
      }

      if (backendEditingInvoice.saleType) {
        setSaleType(backendEditingInvoice.saleType as any);
      }

      const invDiscount = (backendEditingInvoice as any).discount ?? (backendEditingInvoice as any).discountAmount ?? 0;
      if (invDiscount > 0) {
        setDiscountAmount(invDiscount);
      }

      if (backendEditingInvoice.customerId) {
        const custObj: any = typeof backendEditingInvoice.customerId === 'object'
          ? backendEditingInvoice.customerId
          : null;
        if (custObj) {
          setSelectedCustomer({
            id: String(custObj._id || custObj.id || backendEditingInvoice.customerId),
            name: custObj.name || backendEditingInvoice.customerName,
            phone: custObj.phone || backendEditingInvoice.customerPhone,
            customerType: custObj.customerType || backendEditingInvoice.customerType,
            outstandingBalance: custObj.outstandingBalance || 0,
            creditLimit: custObj.creditLimit || 0,
            creditEnabled: custObj.creditEnabled || true,
          } as any);
        } else if (backendEditingInvoice.customerName) {
          setSelectedCustomer({
            id: String(backendEditingInvoice.customerId),
            name: backendEditingInvoice.customerName,
            phone: backendEditingInvoice.customerPhone || '',
            customerType: backendEditingInvoice.customerType || 'WALK_IN',
            outstandingBalance: 0,
            creditLimit: 50000,
            creditEnabled: true,
          } as any);
        }
      }
    }
  }, [backendEditingInvoice, editInvoiceId]);

  const [discountAmount, setDiscountAmount] = useState<number>(0);
  const [enteredAmountReceived, setEnteredAmountReceived] = useState<number | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('CASH');

  // Modal States
  const [configModalProduct, setConfigModalProduct] = useState<CatalogueProduct | null>(null);
  const [completedInvoice, setCompletedInvoice] = useState<Invoice | null>(null);
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [isReceiptModalOpen, setIsReceiptModalOpen] = useState(false);
  const [isHeldSalesModalOpen, setIsHeldSalesModalOpen] = useState(false);
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);
  const [isNewSaleConfirmOpen, setIsNewSaleConfirmOpen] = useState(false);
  const [isTabletCartOpen, setIsTabletCartOpen] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  // Active brand object
  const currentBrand = useMemo(() => {
    return branchBrands.find((b) => b.id === selectedBrandId) || branchBrands[0] || brands[0] || null;
  }, [branchBrands, brands, selectedBrandId]);

  // Fast O(P) Category Stock Map (sum of variant stock for each category within active brand for this branch)
  const categoryStockMap = useMemo(() => {
    const map: Record<string, number> = {};
    for (let i = 0; i < products.length; i++) {
      const p = products[i];
      if (p.status !== 'ACTIVE' || !p.categoryId || p.brandId !== selectedBrandId) continue;
      if (!branchProductIds.has(String(p.id))) continue;
      const pVariants = variantsByProductId.get(String(p.id));
      if (!pVariants) continue;
      let pStock = 0;
      for (let j = 0; j < pVariants.length; j++) {
        pStock += variantStockMap[pVariants[j].id] || 0;
      }
      map[p.categoryId] = (map[p.categoryId] || 0) + pStock;
    }
    return map;
  }, [products, branchProductIds, variantsByProductId, variantStockMap, selectedBrandId]);

  // Category products count helper (scoped to this branch)
  const categoryProductCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    if (Array.isArray(products)) {
      products.forEach((p) => {
        if (
          String(p.brandId) === String(selectedBrandId) &&
          (p.status === 'ACTIVE' || !p.status) &&
          p.categoryId &&
          branchProductIds.has(String(p.id))
        ) {
          const cId = String(p.categoryId);
          counts[cId] = (counts[cId] || 0) + 1;
        }
      });
    }
    return counts;
  }, [products, selectedBrandId, branchProductIds]);

  // Filter categories strictly by selected brand
  const branchCategories = useMemo(() => {
    const targetBrandId = selectedBrandId || currentBrand?.id || brands[0]?.id;
    return categories.filter((c) => {
      const isBrandMatch = !targetBrandId || String(c.brandId) === String(targetBrandId);
      const isActive = c.status === 'ACTIVE' || !c.status;
      return isBrandMatch && isActive;
    });
  }, [categories, selectedBrandId, currentBrand?.id, brands]);

  // Brand products count segmented by stock status for sidebar count
  const brandProductsInStockCount = useMemo(() => {
    return products.filter((p) => {
      if (p.brandId !== selectedBrandId || p.status !== 'ACTIVE' || !branchProductIds.has(String(p.id))) return false;
      const pVars = variantsByProductId.get(String(p.id)) || [];
      return pVars.some((v) => (variantStockMap[v.id] || 0) > 0);
    }).length;
  }, [products, selectedBrandId, branchProductIds, variantsByProductId, variantStockMap]);

  const brandProductsOutOfStockCount = useMemo(() => {
    return products.filter((p) => {
      if (p.brandId !== selectedBrandId || p.status !== 'ACTIVE' || !branchProductIds.has(String(p.id))) return false;
      const pVars = variantsByProductId.get(String(p.id)) || [];
      return !pVars.some((v) => (variantStockMap[v.id] || 0) > 0);
    }).length;
  }, [products, selectedBrandId, branchProductIds, variantsByProductId, variantStockMap]);

  const brandProductsTotalCount = useMemo(() => {
    return products.filter((p) => p.brandId === selectedBrandId && p.status === 'ACTIVE' && branchProductIds.has(String(p.id))).length;
  }, [products, selectedBrandId, branchProductIds]);

  // Auto-reset category selection to ALL when switching brands, branches, or stockFilter if category becomes disabled
  useEffect(() => {
    if (selectedCategoryId !== 'ALL') {
      const exists = branchCategories.some((c) => c.id === selectedCategoryId);
      const stock = categoryStockMap[selectedCategoryId] ?? 0;
      const isCategoryDisabled =
        (stockFilter === 'IN_STOCK' && stock <= 0) ||
        (stockFilter === 'OUT_OF_STOCK' && stock > 0);

      if (!exists || isCategoryDisabled) {
        setSelectedCategoryId('ALL');
      }
    }
  }, [selectedBrandId, branchCategories, selectedCategoryId, stockFilter, categoryStockMap]);

  // High-performance Offline Search Index (Precomputed O(1) in-memory lookup)
  const productSearchStrings = useMemo(() => {
    const map = new Map<string, string>();
    for (let i = 0; i < products.length; i++) {
      const p = products[i];
      const pId = String(p.id);
      const cat = categoryMap.get(String(p.categoryId));
      const br = brandMap.get(String(p.brandId));
      const plName = p.productLineName || '';

      const pVars = variantsByProductId.get(pId) || [];
      const varParts: string[] = [];
      for (let j = 0; j < pVars.length; j++) {
        const v = pVars[j];
        const vPos = (v as any).posDisplayName || '';
        const vSku = v.sku || '';
        const sz = sizeMap.get(String(v.sizeId));
        const th = thicknessMap.get(String(v.thicknessId));
        const szLabel = sz?.displayLabel || (v as any).sizeLabel || '';
        const thLabel = th ? `${th.value} ${th.displayLabel || ''}` : '';
        varParts.push(`${vPos} ${vSku} ${szLabel} ${thLabel}`);
      }

      const combined = [
        p.name || '',
        (p as any).posDisplayName || '',
        p.code || '',
        p.description || '',
        cat?.name || '',
        br?.name || '',
        plName,
        varParts.join(' '),
      ].join(' ').toLowerCase();

      // Normalize dimension spacing: "72 x 42" -> "72x42" and "72 * 42" -> "72x42"
      const normalized = combined.replace(/(\d+)\s*[xX*×]\s*(\d+)/g, '$1x$2');
      map.set(pId, `${combined} ${normalized}`);
    }
    return map;
  }, [products, categoryMap, brandMap, variantsByProductId, sizeMap, thicknessMap]);

  // Filter products strictly by Branch ownership, Brand, Category, and Debounced Offline Search
  const filteredProducts = useMemo(() => {
    if (!Array.isArray(products)) return [];
    const query = debouncedSearchQuery.toLowerCase().trim();
    const normalizedQuery = query.replace(/(\d+)\s*[xX*×]\s*(\d+)/g, '$1x$2');
    const tokens = normalizedQuery.split(/\s+/).filter(Boolean);

    const matched = products.filter((p) => {
      if (p.status !== 'ACTIVE') return false;
      // Strict branch isolation: Only show products belonging to or stocked in this branch!
      if (!branchProductIds.has(String(p.id))) return false;
      if (p.brandId !== selectedBrandId) return false;
      if (selectedCategoryId !== 'ALL' && p.categoryId !== selectedCategoryId) return false;

      if (tokens.length > 0) {
        const doc = productSearchStrings.get(String(p.id)) || '';
        const matchesAll = tokens.every((token) => doc.includes(token));
        if (!matchesAll) return false;
      }
      return true;
    });

    if (tokens.length === 0) return matched;

    // High-Performance Priority Relevance Sorting: posDisplayName (1st), productLineName (2nd)
    return matched.sort((a, b) => {
      const aPos = (a.posDisplayName || '').toLowerCase();
      const bPos = (b.posDisplayName || '').toLowerCase();
      const aPl = (a.productLineName || '').toLowerCase();
      const bPl = (b.productLineName || '').toLowerCase();

      let aScore = 0;
      let bScore = 0;

      if (aPos) {
        if (aPos === normalizedQuery) aScore += 3000;
        else if (aPos.startsWith(normalizedQuery)) aScore += 2000;
        else if (aPos.includes(normalizedQuery)) aScore += 1500;

        for (let t = 0; t < tokens.length; t++) {
          if (aPos.startsWith(tokens[t])) aScore += 400;
          else if (aPos.includes(tokens[t])) aScore += 250;
        }
      }
      if (bPos) {
        if (bPos === normalizedQuery) bScore += 3000;
        else if (bPos.startsWith(normalizedQuery)) bScore += 2000;
        else if (bPos.includes(normalizedQuery)) bScore += 1500;

        for (let t = 0; t < tokens.length; t++) {
          if (bPos.startsWith(tokens[t])) bScore += 400;
          else if (bPos.includes(tokens[t])) bScore += 250;
        }
      }

      if (aPl) {
        if (aPl === normalizedQuery) aScore += 1800;
        else if (aPl.startsWith(normalizedQuery)) aScore += 1200;
        else if (aPl.includes(normalizedQuery)) aScore += 900;

        for (let t = 0; t < tokens.length; t++) {
          if (aPl.startsWith(tokens[t])) aScore += 250;
          else if (aPl.includes(tokens[t])) aScore += 150;
        }
      }
      if (bPl) {
        if (bPl === normalizedQuery) bScore += 1800;
        else if (bPl.startsWith(normalizedQuery)) bScore += 1200;
        else if (bPl.includes(normalizedQuery)) bScore += 900;

        for (let t = 0; t < tokens.length; t++) {
          if (bPl.startsWith(tokens[t])) bScore += 250;
          else if (bPl.includes(tokens[t])) bScore += 150;
        }
      }

      return bScore - aScore;
    });
  }, [products, branchProductIds, selectedBrandId, selectedCategoryId, debouncedSearchQuery, productSearchStrings]);

  // Cart Calculations
  const subtotal = useMemo(() => {
    return cartItems.reduce((sum, item) => sum + item.lineTotal, 0);
  }, [cartItems]);

  const grandTotal = useMemo(() => {
    return Math.max(0, subtotal - discountAmount);
  }, [subtotal, discountAmount]);

  // Derived effective amount received
  const amountReceived = enteredAmountReceived !== null ? enteredAmountReceived : grandTotal;

  // Sale Type Switch & Repricing Handlers
  const handleRequestSaleTypeChange = (newType: SaleType) => {
    if (newType === saleType) return;
    if (cartItems.length === 0) {
      setSaleType(newType);
      return;
    }
    setPendingSaleType(newType);
    setIsRepriceModalOpen(true);
  };

  const handleConfirmReprice = () => {
    if (!pendingSaleType) return;
    const targetTier = pendingSaleType;

    // Recalculate each item in cart based on targetTier
    setCartItems((prev) =>
      prev.map((item) => {
        const variant = variantById.get(item.variantId);
        let newPrice = 0;
        if (targetTier === 'WHOLESALE') {
          newPrice = variant?.wholesalePrice ?? item.wholesalePrice ?? 0;
        } else if (targetTier === 'DISTRIBUTOR') {
          newPrice =
            variant?.distributorPrice ??
            item.distributorPrice ??
            variant?.wholesalePrice ??
            0;
        } else {
          newPrice =
            variant?.walkInPrice ??
            variant?.retailPrice ??
            item.walkInPrice ??
            0;
        }

        return {
          ...item,
          saleType: targetTier,
          unitPrice: newPrice,
          lineTotal: newPrice * item.quantity,
        };
      })
    );

    setSaleType(targetTier);
    setIsRepriceModalOpen(false);
    setPendingSaleType(null);
  };

  const handleSelectCustomer = (customer: Customer | null) => {
    setSelectedCustomer(customer);
    const days = customer?.defaultDueDays && customer.defaultDueDays > 0 ? customer.defaultDueDays : 30;
    setDueDate(computeDefaultDueDate(days));
  };

  // Cart Handlers
  const handleAddToCart = (item: POSCartItem) => {
    setCartItems((prev) => {
      const existingIdx = prev.findIndex((i) => i.variantId === item.variantId);
      if (existingIdx >= 0) {
        // Merge identical SKU into single line item
        const updated = [...prev];
        const existing = updated[existingIdx];
        const newQty = existing.quantity + item.quantity;
        updated[existingIdx] = {
          ...existing,
          categoryName: item.categoryName,
          quantity: newQty,
          lineTotal: existing.unitPrice * newQty,
        };
        return updated;
      }
      return [...prev, item];
    });
  };

  const handleUpdateQuantity = (variantId: string, quantity: number) => {
    if (quantity <= 0) {
      handleRemoveItem(variantId);
      return;
    }
    setCartItems((prev) =>
      prev.map((item) => {
        if (item.variantId === variantId) {
          const clampedQty = Math.min(item.availableStock, quantity);
          return {
            ...item,
            quantity: clampedQty,
            lineTotal: item.unitPrice * clampedQty,
          };
        }
        return item;
      })
    );
  };

  const handleUpdateItemPrice = (variantId: string, newPrice: number) => {
    setCartItems((prev) =>
      prev.map((item) => {
        if (item.variantId === variantId) {
          const validPrice = Math.max(0, newPrice);
          return {
            ...item,
            unitPrice: validPrice,
            lineTotal: validPrice * item.quantity,
          };
        }
        return item;
      })
    );
  };

  const handleRemoveItem = (variantId: string) => {
    setCartItems((prev) => prev.filter((item) => item.variantId !== variantId));
  };

  const handleClearCart = useCallback(() => {
    setCartItems([]);
    setDiscountAmount(0);
    setEnteredAmountReceived(null);
    setCreditOverride(false);
  }, []);

  // Reset entire sale state (Cart + Assigned Customer + Sale Type + Payments + Date)
  const handleResetSale = useCallback(() => {
    handleClearCart();
    setSelectedCustomer(null);
    setSaleType('WALK_IN');
    setPaymentArrangement('FULL');
    setDueDate(computeDefaultDueDate(30));
    setInvoiceDate(null);
  }, [handleClearCart]);

  // Complete Sale (F5) Handler - Validates and Opens Payment Popup Modal
  const handleCompleteSale = () => {
    if (!activeBranch) {
      alert('Error: Please select an active branch.');
      return;
    }
    if (!isRetailAllowed) {
      alert(`Retail sales are disabled for branch "${activeBranch.name}".`);
      return;
    }
    if (cartItems.length === 0) {
      alert('Cart is empty. Add products before completing sale.');
      return;
    }

    // Missing price check
    if (cartItems.some((i) => i.unitPrice <= 0)) {
      alert(`One or more items do not have a valid price for the ${saleType} tier.`);
      return;
    }

    // If wholesale or distributor without customer, prompt to select customer
    if ((saleType === 'WHOLESALE' || saleType === 'DISTRIBUTOR') && !selectedCustomer) {
      setIsCustomerModalOpen(true);
      return;
    }

    setIsPaymentModalOpen(true);
  };

  const handleConfirmCheckout = async (submitData: CheckoutSubmitData) => {
    // 1. Prevent duplicate submissions / simultaneous button clicks (Requirement 5)
    if (isCheckoutLockRef.current) return;
    isCheckoutLockRef.current = true;
    setIsLocalCheckingOut(true);

    const finalDiscount = discountAmount + (submitData.discountConcession || 0);
    const finalGrandTotal = Math.max(0, subtotal - finalDiscount);
    const effectivePaid =
      submitData.paymentArrangement === 'FULL'
        ? finalGrandTotal
        : submitData.paymentArrangement === 'CREDIT'
          ? 0
          : Math.min(finalGrandTotal, submitData.amountReceived);

    const outstanding = Math.max(0, finalGrandTotal - effectivePaid);
    const changeAmount =
      submitData.paymentArrangement === 'FULL'
        ? Math.max(0, submitData.amountReceived - finalGrandTotal)
        : 0;

    // 2. Generate exactly ONE unique transaction ID and idempotency key per sale (Requirement 5)
    const timestamp = Date.now();
    const randomSuffix = Math.random().toString(36).slice(2, 7).toUpperCase();
    const branchPrefix = activeBranch?.code || 'POS';
    const transactionId = `TXN-${branchPrefix}-${timestamp}-${randomSuffix}`;
    const idempotencyKey = transactionId;
    const localInvoiceNumber = `${branchPrefix}-${timestamp.toString().slice(-6)}`;

    const isCrossBranch = Boolean(
      effectiveStockBranchId && effectiveStockBranchId !== activeBranch?.id
    );
    const sourceBranchObj = isCrossBranch
      ? branches.find((b) => b.id === effectiveStockBranchId)
      : null;

    const customerDisplayName = selectedCustomer
      ? selectedCustomer.name
      : submitData.walkInName?.trim() || 'Walk-in Customer';
    const customerDisplayPhone = selectedCustomer
      ? selectedCustomer.phone
      : submitData.walkInPhone?.trim() || '';

    const effectiveTimestamp = buildInvoiceTimestamp(invoiceDate);
    const effectiveIso = effectiveTimestamp.toISOString();

    const checkoutPayload: POSCheckoutInput = {
      branchId: activeBranch?.id || (activeBranch as any)?._id || 'MAIN',
      sourceBranchId: isCrossBranch ? effectiveStockBranchId : undefined,
      customerId: selectedCustomer?.id || (selectedCustomer as any)?._id,
      customerName: customerDisplayName,
      customerPhone: customerDisplayPhone || undefined,
      customerType: selectedCustomer?.customerType || (saleType === 'WALK_IN' ? 'WALK_IN' : saleType),
      saleType,
      paymentArrangement: submitData.paymentArrangement,
      paymentMethod: submitData.paymentMethod as any,
      discountAmount: finalDiscount,
      amountReceived: effectivePaid,
      cashReceived: effectivePaid,
      dueDate: outstanding > 0 ? submitData.dueDate || dueDate : undefined,
      invoiceDate: invoiceDate || !navigator.onLine ? effectiveIso : undefined,
      creditOverride: true,
      creditApprovedBy: currentUser?.name || 'Cashier',
      overrideReason: 'Approved at terminal',
      items: cartItems.map((item) => ({
        sku: item.sku,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
      })),
      notes: `${saleType} Sale - ${submitData.paymentArrangement} Arrangement${isCrossBranch ? ` - Stock from ${sourceBranchObj?.name}` : ''}`,
      idempotencyKey,
      editingInvoiceId: editingInvoice?.id || undefined,
    };

    const localInvoice: Invoice = {
      id: transactionId,
      invoiceNumber: localInvoiceNumber,
      branchId: String(activeBranch?.id || 'MAIN'),
      branchName: activeBranch?.name || 'Main Branch',
      sourceBranchId: isCrossBranch ? effectiveStockBranchId : undefined,
      sourceBranchName: sourceBranchObj?.name,
      isInterBranch: isCrossBranch,
      customerType: (selectedCustomer?.customerType || (saleType === 'WALK_IN' ? 'WALK_IN' : saleType)) as any,
      customerName: customerDisplayName,
      customerPhone: customerDisplayPhone,
      grossAmount: subtotal,
      subtotal,
      discountAmount: finalDiscount,
      returnAmount: 0,
      taxAmount: 0,
      netAmount: finalGrandTotal,
      grandTotal: finalGrandTotal,
      amountPaid: effectivePaid,
      amountReceived: effectivePaid,
      amountDue: outstanding,
      changeAmount,
      paymentStatus: outstanding <= 0 ? 'PAID' : effectivePaid > 0 ? 'PARTIAL' : 'UNPAID',
      paymentMethod: submitData.paymentMethod as any,
      status: 'COMPLETED' as any,
      date: effectiveIso,
      createdAt: effectiveIso,
      salesPerson: currentUser?.name || 'Cashier',
      items: cartItems.map((it) => ({
        productId: it.productId,
        productName: it.productName,
        sku: it.sku,
        quantity: it.quantity,
        unitPrice: it.unitPrice,
        discount: (it as any).discount || 0,
        total: it.unitPrice * it.quantity,
        lineTotal: it.unitPrice * it.quantity,
        sizeLabel: isPillowCategory(it.categoryName) ? '' : it.sizeLabel || '',
        thicknessLabel: isPillowCategory(it.categoryName) ? '' : it.thicknessLabel || '',
      })),
    };

    // 3. Local-First Save: Save locally before sending anything to backend (Requirement 1 & 8)
    try {
      await queueOfflineSale({
        id: transactionId,
        idempotencyKey,
        checkoutPayload,
        invoice: localInvoice,
        status: 'PENDING',
        retryCount: 0,
        createdAt: new Date().toISOString(),
      });
    } catch (saveError: any) {
      // Requirement 8: If local save fails, do not complete or print. Display error and preserve cart.
      console.error('Critical: Local sale save failed:', saveError);
      isCheckoutLockRef.current = false;
      setIsLocalCheckingOut(false);
      alert(`Local Save Failed: ${saveError?.message || 'Storage error'}. Sale has not been completed. Cart preserved.`);
      return;
    }

    // 4. Instant Sale Completion (Zero waiting for network!)

    // Close payment modal, set completed invoice, open receipt modal (only if not direct print), and clear cart
    setIsPaymentModalOpen(false);
    setCompletedInvoice(localInvoice);
    if (!submitData.andPrint) {
      setIsReceiptModalOpen(true);
    } else {
      setToast({
        id: Date.now().toString(),
        type: 'success',
        title: 'Sale Completed & Printing',
        message: `Invoice #${localInvoice.invoiceNumber} (Rs. ${(localInvoice.netAmount || 0).toLocaleString()}) processed successfully. Receipt sent to printer.`,
        duration: 3500,
      });
    }
    handleResetSale();
    setEditingInvoice(null);
    if (editInvoiceId) {
      router.replace('/pos');
    }
    await refreshPendingCount();

    // Release checkout lock
    isCheckoutLockRef.current = false;
    setIsLocalCheckingOut(false);

    // 5. Printing handling (Requirement 3, 4, 7)
    // If "Complete Sale & Print" was clicked (or auto-print enabled), trigger printing immediately
    if (submitData.andPrint || posSettings?.autoPrintReceipt) {
      setTimeout(() => {
        try {
          printThermalReceipt(localInvoice, activeBranch, currentUser?.name || 'Cashier');
        } catch (printErr) {
          console.warn('Printer invoke error (sale remains saved locally):', printErr);
        }
      }, 50);
    }

    // 6. Silent Background Sync (Requirement 2 & 3: Silently sync with backend)
    // Non-blocking fire-and-forget sync using existing background synchronization queue
    if (isBackendMode && navigator.onLine) {
      triggerSync().catch((syncErr) => {
        console.warn('Background sync queued for retry:', syncErr);
      });
    }
  };

  // Hold Sale (F3) Handler
  const handleHoldSale = async () => {
    if (cartItems.length === 0) {
      setIsHeldSalesModalOpen(true);
      return;
    }
    if (!activeBranch) return;

    try {
      if (isBackendMode) {
        await holdSaleBackendMutation({
          branchId: activeBranch.id || (activeBranch as any)._id,
          customerId: selectedCustomer?.id || (selectedCustomer as any)?._id,
          customerName: selectedCustomer ? selectedCustomer.name : 'Walk-in Customer',
          customerPhone: selectedCustomer?.phone,
          saleType,
          paymentArrangement,
          items: cartItems.map((item) => ({
            variantId: item.variantId,
            sku: item.sku,
            productId: item.productId,
            productName: item.productName,
            sizeLabel: item.sizeLabel,
            thicknessLabel: item.thicknessLabel,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            lineTotal: item.lineTotal,
          })),
          subtotal,
          discountAmount,
          taxAmount: 0,
          grandTotal,
          notes: `${saleType} held sale`,
        }).unwrap();

        handleResetSale();
        alert('Sale has been put on hold successfully. You can resume it anytime (F3).');
        return;
      }

      await holdSaleMutation({
        branchId: activeBranch.id,
        branchName: activeBranch.name,
        cashierId: currentUser?.id || 'USR-ADMIN-01',
        cashierName: currentUser?.name || 'Admin',
        customerName: selectedCustomer ? selectedCustomer.name : 'Walk-in Customer',
        subtotal,
        grandTotal,
        totalAmount: grandTotal,
        discountAmount,
        taxAmount: 0,
        items: cartItems,
      }).unwrap();

      handleResetSale();
      alert('Sale has been put on hold successfully. You can resume it anytime (F3).');
    } catch (err: any) {
      const errorMsg =
        err?.data?.message ||
        err?.error ||
        (err as Error).message ||
        'Failed to hold sale';
      alert(`Failed to hold sale: ${errorMsg}`);
    }
  };

  // Resume Held Sale Handler
  const handleResumeSale = (heldSale: HeldSale) => {
    const restoredItems = (heldSale.items || []).map((it: any, idx: number) => ({
      ...it,
      variantId: it.variantId || it.sku || it.productId || `item-${Date.now()}-${idx}`,
      availableStock: it.availableStock ?? 9999,
    }));
    setCartItems(restoredItems);
    setDiscountAmount(heldSale.discountAmount || 0);
    const saleId = (heldSale as any)._id || heldSale.id;
    if (isBackendMode) {
      deleteHeldSaleBackendMutation(saleId);
    } else {
      deleteHeldSaleMutation(heldSale.id);
    }
    setIsHeldSalesModalOpen(false);
  };

  // New Sale (F2) Handler
  const handleNewSale = () => {
    if (cartItems.length > 0) {
      setIsNewSaleConfirmOpen(true);
    } else {
      handleResetSale();
    }
  };

  const handlersRef = useRef({
    handleNewSale,
    handleHoldSale,
    handleCompleteSale,
    completedInvoice,
    cartItems,
    isCheckingOut,
    router,
    configModalProduct,
    isReceiptModalOpen,
    isHeldSalesModalOpen,
    isSettingsModalOpen,
    isNewSaleConfirmOpen,
    isCustomerModalOpen,
    isRepriceModalOpen,
  });

  useEffect(() => {
    handlersRef.current = {
      handleNewSale,
      handleHoldSale,
      handleCompleteSale,
      completedInvoice,
      cartItems,
      isCheckingOut,
      router,
      configModalProduct,
      isReceiptModalOpen,
      isHeldSalesModalOpen,
      isSettingsModalOpen,
      isNewSaleConfirmOpen,
      isCustomerModalOpen,
      isRepriceModalOpen,
    };
  });

  // Global Keyboard Shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const handlers = handlersRef.current;
      const target = e.target as HTMLElement;
      if (
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT') &&
        e.key !== 'Escape' &&
        e.key !== 'F2' &&
        e.key !== 'F3' &&
        e.key !== 'F4' &&
        e.key !== 'F5' &&
        e.key !== 'F6'
      ) {
        return;
      }

      // Ctrl+K / Cmd+K: Focus search
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        const searchInput = document.getElementById('pos-search-input');
        searchInput?.focus();
        return;
      }

      // Escape: Close any open modal
      if (e.key === 'Escape') {
        if (handlers.configModalProduct) setConfigModalProduct(null);
        if (handlers.isReceiptModalOpen) setIsReceiptModalOpen(false);
        if (handlers.isHeldSalesModalOpen) setIsHeldSalesModalOpen(false);
        if (handlers.isSettingsModalOpen) setIsSettingsModalOpen(false);
        if (handlers.isNewSaleConfirmOpen) setIsNewSaleConfirmOpen(false);
        if (handlers.isCustomerModalOpen) setIsCustomerModalOpen(false);
        if (handlers.isRepriceModalOpen) setIsRepriceModalOpen(false);
        return;
      }

      // F2: New Sale
      if (e.key === 'F2') {
        e.preventDefault();
        handlers.handleNewSale();
        return;
      }

      // F3: Hold Sale / View Held
      if (e.key === 'F3') {
        e.preventDefault();
        handlers.handleHoldSale();
        return;
      }

      // F4: Sales History
      if (e.key === 'F4') {
        e.preventDefault();
        handlers.router.push('/pos/history');
        return;
      }

      // F5: Complete Sale
      if (e.key === 'F5') {
        e.preventDefault();
        if (handlers.cartItems.length > 0 && !handlers.isCheckingOut) {
          handlers.handleCompleteSale();
        }
        return;
      }

      // F6: Print Invoice
      if (e.key === 'F6') {
        e.preventDefault();
        if (handlers.completedInvoice) {
          printThermalReceipt(handlers.completedInvoice, activeBranch, currentUser?.name || 'Cashier');
        }
        return;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const [isRefreshing, setIsRefreshing] = useState(false);

  const handleHardRefresh = async () => {
    if (!isOnline || isCheckingOut || isSyncing || isRefreshing) return;
    setIsRefreshing(true);
    try {
      if (isBackendMode) {
        const response = await fetch(`${POS_API_BASE_URL}/pos/bootstrap?refresh=1`, {
          credentials: 'include',
          cache: 'no-store',
          signal: AbortSignal.timeout(15000),
        });
        if (!response.ok) throw new Error('POS bootstrap refresh failed');
      }
      if (isCheckoutLockRef.current || handlersRef.current.isCheckingOut) {
        setIsRefreshing(false);
        return;
      }
      if (!demoStorage.setItem(STORAGE_KEYS.POS_CART, handlersRef.current.cartItems)) {
        throw new Error('Could not save cart');
      }
      window.location.reload();
    } catch {
      setIsRefreshing(false);
      setToast({
        id: Date.now().toString(),
        type: 'error',
        title: 'Refresh failed',
        message: 'Could not load the latest POS data. Try again.',
        duration: 3500,
      });
    }
  };

  // 2. Block accidental refresh (F5, Ctrl+R, reload dialog) while offline
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        e.preventDefault();
        e.returnValue = 'Offline Mode Active. Data is safe in memory.';
        return e.returnValue;
      }
    };

    const handlePreventReloadKeys = (e: KeyboardEvent) => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        if (
          (e.ctrlKey && (e.key === 'r' || e.key === 'R')) ||
          (e.metaKey && (e.key === 'r' || e.key === 'R')) ||
          (e.key === 'F5' && cartItems.length === 0)
        ) {
          e.preventDefault();
          e.stopPropagation();
        }
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    window.addEventListener('keydown', handlePreventReloadKeys, { capture: true });

    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.removeEventListener('keydown', handlePreventReloadKeys, { capture: true });
    };
  }, [cartItems.length]);

  const handleStockBranchChange = useCallback((branchId: string) => {
    setSelectedStockBranchId(branchId);
    setChosenBrandId(null);
    setSelectedCategoryId('ALL');
  }, []);

  if (!isMounted) {
    return (
      <div className="h-screen w-screen bg-slate-900 flex items-center justify-center font-sans text-white text-sm select-none">
        <div className="flex flex-col items-center gap-3">
          <div className="w-9 h-9 border-3 border-emerald-500 border-t-transparent rounded-full animate-spin" />
          <p className="text-slate-300 text-xs font-semibold tracking-wide">Loading Unified POS Terminal...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-screen w-full bg-[#f4f6fa] overflow-hidden font-sans select-none">
      {/* 1. Top Header */}
      <POSHeader
        onOpenNavSidebar={() => setIsNavSidebarOpen(true)}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onOpenSearchModal={() => setIsSearchModalOpen(true)}
        activeBranch={activeBranch}
        branches={branches}
        selectedStockBranchId={effectiveStockBranchId}
        onStockBranchChange={handleStockBranchChange}
        heldCount={heldSales.length}
        onNewSaleClick={handleNewSale}
        onHoldSaleClick={() => {
          if (cartItems.length > 0) {
            handleHoldSale();
          } else {
            setIsHeldSalesModalOpen(true);
          }
        }}
        onOpenSettings={() => setIsSettingsModalOpen(true)}
        isSuperAdmin={isSuperAdmin}
        onBranchChange={(newBranchId) => {
          updateSettings({ selectedBranchId: newBranchId, branchId: newBranchId });
        }}
        saleType={saleType}
        onChangeSaleType={handleRequestSaleTypeChange}
        isOnline={isOnline}
        pendingOfflineCount={pendingCount}
        isSyncing={isSyncing}
        onSyncClick={triggerSync}
        onOpenOfflineSalesModal={() => setIsOfflineSalesModalOpen(true)}
        onRefreshClick={handleHardRefresh}
        isRefreshing={isRefreshing}
        refreshDisabled={!isOnline || isCheckingOut || isSyncing}
      />

      {/* Editing Invoice Mode Banner */}
      {editingInvoice && (
        <div className="mx-3.5 mt-2 px-3.5 py-2 bg-amber-600 text-white rounded-xl text-xs flex items-center justify-between shadow-xs animate-in fade-in">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-white animate-pulse" />
            <span>
              <strong>Editing Invoice #{editingInvoice.invoiceNumber}:</strong> Making changes and completing checkout will update this invoice, restore previous stock, and re-calculate dues.
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              handleResetSale();
              setEditingInvoice(null);
              router.replace('/pos');
            }}
            className="px-2.5 py-1 bg-white/20 hover:bg-white/30 text-white font-bold rounded-lg text-xs transition-colors cursor-pointer"
          >
            Cancel Edit & Start Fresh
          </button>
        </div>
      )}

      {/* Cross-Branch Stock Alert Banner */}
      {effectiveStockBranchId && effectiveStockBranchId !== activeBranch?.id && (
        <div className="mx-3.5 mt-2 px-3 py-1.5 bg-amber-50 border border-amber-300 rounded-xl text-amber-900 text-xs flex items-center justify-between shadow-2xs animate-in fade-in">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
            <span>
              <strong>Cross-Branch Stock Mode:</strong> Showing and fulfilling inventory from{' '}
              <strong>{branches.find((b) => b.id === effectiveStockBranchId)?.name || 'Supplying Branch'}</strong>.
              Sale receipt will be recorded at terminal <strong>{activeBranch?.name}</strong>.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setSelectedStockBranchId(null)}
            className="text-[11px] font-bold text-amber-900 hover:text-amber-950 underline px-2 py-0.5 rounded hover:bg-amber-100 transition-colors cursor-pointer"
          >
            Reset to My Terminal Stock
          </button>
        </div>
      )}

      {/* 3. Main Workspace Area: Left Area (Brands + Categories + Products) and Right Cart (Full Height aligned with Brands top) */}
      <div className="flex-1 flex overflow-hidden px-3.5 pb-3 pt-2.5 gap-3.5 min-h-0 relative">
        {/* Left Column: Brand Selector at top + [Category Sidebar | Products Grid] below */}
        <div className="flex-1 flex flex-col min-w-0 gap-3 overflow-hidden h-full">
          {/* Horizontal Brand Carousel */}
          <BrandSelector
            brands={branchBrands}
            selectedBrandId={selectedBrandId}
            onSelectBrand={(id) => {
              setChosenBrandId(id);
              setSelectedCategoryId('ALL');
            }}
            brandProductCounts={brandProductCounts}
            brandStockMap={brandStockMap}
          />

          {/* Categories Sidebar + Products Grid Row */}
          <div className="flex-1 flex overflow-hidden gap-3.5 min-h-0">
            {/* Left: Category Sidebar Card */}
            <CategorySidebar
              categories={branchCategories}
              selectedCategoryId={selectedCategoryId}
              onSelectCategory={setSelectedCategoryId}
              categoryProductCounts={categoryProductCounts}
              categoryStockMap={categoryStockMap}
              stockFilter={stockFilter}
              totalAllCount={
                stockFilter === 'IN_STOCK'
                  ? brandProductsInStockCount
                  : stockFilter === 'OUT_OF_STOCK'
                    ? brandProductsOutOfStockCount
                    : brandProductsTotalCount
              }
            />

            {/* Center: Products Grid Card */}
            <ProductGrid
              brandName={currentBrand?.name || 'Products'}
              products={filteredProducts}
              variantsByProductId={variantsByProductId}
              variantStockMap={variantStockMap}
              onSelectProduct={(product) => setConfigModalProduct(product)}
              selectedProductId={configModalProduct?.id}
              saleType={saleType}
              sizes={sizes}
              thicknesses={thicknesses}
              stockFilter={stockFilter}
              onStockFilterChange={setStockFilter}
            />
          </div>
        </div>

        {/* Right: Cart Card (Aligned with the top of BrandSelector! Full Height!) */}
        <div
          className={`fixed inset-y-0 right-0 z-40 lg:static lg:z-auto transition-transform duration-200 ${isTabletCartOpen ? 'translate-x-0' : 'translate-x-full lg:translate-x-0'
            } flex shrink-0 shadow-2xl lg:shadow-none bg-slate-900/30 lg:bg-transparent h-full`}
        >
          <POSCart
            items={cartItems}
            onUpdateQuantity={handleUpdateQuantity}
            onUpdateUnitPrice={handleUpdateItemPrice}
            onRemoveItem={handleRemoveItem}
            onClearCart={handleClearCart}
            discountAmount={discountAmount}
            onDiscountChange={setDiscountAmount}
            amountReceived={amountReceived}
            onAmountReceivedChange={setEnteredAmountReceived}
            paymentMethod={paymentMethod}
            onPaymentMethodChange={setPaymentMethod}
            onCompleteSale={handleCompleteSale}
            onHoldSale={handleHoldSale}
            onPrintInvoice={() => {
              if (completedInvoice) {
                printThermalReceipt(completedInvoice, activeBranch, currentUser?.name || 'Cashier');
              }
            }}
            isProcessing={isCheckingOut}
            isRetailAllowed={isRetailAllowed}
            saleType={saleType}
            selectedCustomer={selectedCustomer}
            onOpenCustomerModal={() => setIsCustomerModalOpen(true)}
            onClearCustomer={() => setSelectedCustomer(null)}
            paymentArrangement={paymentArrangement}
            onPaymentArrangementChange={setPaymentArrangement}
            dueDate={dueDate}
            onDueDateChange={setDueDate}
            creditOverride={creditOverride}
            onCreditOverrideChange={setCreditOverride}
            invoiceDate={invoiceDate}
            onInvoiceDateChange={setInvoiceDate}
          />
        </div>

        {/* Floating Cart Button for Tablet/Mobile View (< lg screens) */}
        <button
          type="button"
          onClick={() => setIsTabletCartOpen(!isTabletCartOpen)}
          className="lg:hidden fixed bottom-14 right-4 z-50 bg-emerald-600 hover:bg-emerald-700 text-white rounded-full p-3.5 shadow-xl flex items-center justify-center cursor-pointer active:scale-95 transition-transform"
          aria-label="Toggle Cart"
        >
          <ShoppingCart className="w-6 h-6" />
          {cartItems.length > 0 && (
            <span className="absolute -top-1 -right-1 bg-rose-500 text-white text-xs font-bold rounded-full w-5 h-5 flex items-center justify-center shadow-xs">
              {cartItems.reduce((s, it) => s + it.quantity, 0)}
            </span>
          )}
        </button>
      </div>

      {/* 4. Bottom Footer */}
      <POSFooter
        cashierName={currentUser?.name || 'Admin'}
        shiftName={posSettings?.shiftName || 'Morning'}
        version="1.0.0"
        isOnline={isOnline}
        pendingOfflineCount={pendingCount}
      />

      {/* 5. Product Configuration Popup Modal */}
      <ProductConfigModal
        isOpen={!!configModalProduct}
        onClose={() => setConfigModalProduct(null)}
        product={configModalProduct}
        brandName={currentBrand?.name || ''}
        categoryName={
          categoryMap.get(String(configModalProduct?.categoryId))?.name || configModalProduct?.category?.name || 'Foam'
        }
        variants={configModalProduct ? variantsByProductId.get(String(configModalProduct.id)) || [] : []}
        sizes={sizes}
        thicknesses={thicknesses}
        inventoryBalances={branchBalances}
        onAddToCart={handleAddToCart}
        existingCartQuantity={
          configModalProduct
            ? cartItems
              .filter((item) => item.productId === configModalProduct.id)
              .reduce((s, it) => s + it.quantity, 0)
            : 0
        }
        saleType={saleType}
        variantStockMap={variantStockMap}
        searchQuery={searchQuery}
      />

      {/* Quick Product Search Modal (Image 1 & 2 Sanitary Style) */}
      <POSProductSearchModal
        isOpen={isSearchModalOpen}
        onClose={() => setIsSearchModalOpen(false)}
        products={products}
        variantsByProductId={variantsByProductId}
        categories={categories}
        brands={brands}
        sizes={sizes}
        thicknesses={thicknesses}
        variantStockMap={variantStockMap}
        onAddToCart={handleAddToCart}
        onSelectProduct={(product) => {
          setIsSearchModalOpen(false);
          setConfigModalProduct(product);
        }}
        saleType={saleType}
      />

      {/* 6. Flow 07 Reprice Confirmation Modal */}
      <RepriceConfirmModal
        isOpen={isRepriceModalOpen}
        onClose={() => {
          setIsRepriceModalOpen(false);
          setPendingSaleType(null);
        }}
        onConfirm={handleConfirmReprice}
        currentSaleType={saleType}
        targetSaleType={pendingSaleType || 'WALK_IN'}
        itemCount={cartItems.length}
      />

      {/* 7. Flow 07 Customer Selection & Creation Modal */}
      <POSCustomerModal
        isOpen={isCustomerModalOpen}
        onClose={() => setIsCustomerModalOpen(false)}
        selectedCustomerId={selectedCustomer?.id}
        onSelectCustomer={handleSelectCustomer}
        branchId={activeBranch?.id}
        initialCustomers={masterCustomers}
        recommendedType={
          saleType === 'WHOLESALE'
            ? 'WHOLESALE'
            : saleType === 'DISTRIBUTOR'
              ? 'DISTRIBUTOR'
              : 'WALK_IN'
        }
      />

      {/* 8. Flow Checkout Payment Popup Modal */}
      <PaymentCheckoutModal
        isOpen={isPaymentModalOpen}
        onClose={() => setIsPaymentModalOpen(false)}
        subtotal={subtotal}
        discountAmount={discountAmount}
        totalAmount={grandTotal}
        saleType={saleType}
        selectedCustomer={selectedCustomer}
        onOpenCustomerModal={() => {
          setIsPaymentModalOpen(false);
          setIsCustomerModalOpen(true);
        }}
        onClearCustomer={() => setSelectedCustomer(null)}
        onConfirmSale={handleConfirmCheckout}
        isProcessing={isCheckingOut}
      />

      {/* 9. Sale Success & Printable Receipt Modal */}
      <InvoiceReceiptModal
        isOpen={isReceiptModalOpen}
        onClose={() => setIsReceiptModalOpen(false)}
        invoice={completedInvoice}
        branch={activeBranch}
        cashierName={currentUser?.name || 'Admin'}
        onStartNewSale={() => {
          setIsReceiptModalOpen(false);
          handleResetSale();
        }}
      />

      {/* 9. Held Sales Management Modal */}
      <HeldSalesModal
        isOpen={isHeldSalesModalOpen}
        onClose={() => setIsHeldSalesModalOpen(false)}
        heldSales={heldSales}
        onResumeSale={handleResumeSale}
        onDeleteHeldSale={(id) => deleteHeldSaleMutation(id)}
      />

      {/* 9b. Pending Offline Sales Inspection Modal */}
      <PendingOfflineSalesModal
        isOpen={isOfflineSalesModalOpen}
        onClose={() => setIsOfflineSalesModalOpen(false)}
        pendingSales={pendingSales}
        isSyncing={isSyncing}
        onSyncNow={async () => {
          await triggerSync();
          setIsOfflineSalesModalOpen(false);
        }}
      />

      {/* 10. POS Settings Modal */}
      <POSSettingsModal
        isOpen={isSettingsModalOpen}
        onClose={() => setIsSettingsModalOpen(false)}
        settings={
          posSettings || {
            selectedBranchId: activeBranch?.id || '',
            branchId: activeBranch?.id || '',
            cashierName: currentUser?.name || 'Cashier',
            shiftName: 'Morning',
            receiptFormat: 'THERMAL_80MM' as const,
            autoPrint: true,
            showThumbnails: true,
            taxRatePercent: 0,
          }
        }
        branches={branches}
        isSuperAdmin={isSuperAdmin}
        onSave={(updated) => {
          if (posSettings) {
            updateSettings(updated);
          }
          if (updated.selectedBranchId) {
            setSelectedStockBranchId(updated.selectedBranchId);
          }
        }}
      />

      {/* 11. New Sale Confirmation Modal */}
      <NewSaleConfirmModal
        isOpen={isNewSaleConfirmOpen}
        onClose={() => setIsNewSaleConfirmOpen(false)}
        onHoldAndStartNew={async () => {
          setIsNewSaleConfirmOpen(false);
          await handleHoldSale();
        }}
        onDiscardAndStartNew={() => {
          setIsNewSaleConfirmOpen(false);
          handleResetSale();
        }}
      />

      {/* 12. Main ERP Navigation Drawer Sidebar */}
      <Sidebar
        isMobileOpen={isNavSidebarOpen}
        onMobileClose={() => setIsNavSidebarOpen(false)}
      />

      {/* 13. Transient Notifications / Toasts */}
      <Toast toast={toast} onClose={() => setToast(null)} />
    </div>
  );
}

export default POSContent;

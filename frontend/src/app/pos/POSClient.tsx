'use client';

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import dynamic from 'next/dynamic';
import { useRouter, useSearchParams } from 'next/navigation';
import { ShoppingCart } from 'lucide-react';
import { useAppSelector, useAppDispatch } from '@/store';
import {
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
  POSRawRecord,
  CustomerData,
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
  saveOfflineCustomersSnapshot,
  saveOfflineBranchesSnapshot,
  getMasterSnapshot,
  getPendingCustomers,
  queueOfflineSale,
  POSMasterSnapshot,
} from '@/lib/offline/posOfflineDb';
import {
  usePOSOfflineSync,
  useOnlineStatus,
  useIsHydrated,
} from '@/lib/offline/posOfflineSync';
import {
  resolvePOSBranches,
  resolveActiveBranch,
  mergeCustomersWithPending,
  buildProductLineMaps,
  normalizeBrandsList,
  normalizeCategoriesList,
  normalizeSizesList,
  normalizeThicknessesList,
  normalizeInventoryBalancesList,
  mergeCatalogueProducts,
  mergeProductVariants,
  shouldPersistMasterSnapshot,
  computePendingQuantities,
  computeBranchBalances,
  computeBranchProductIds,
} from '@/lib/pos/posHydration';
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
import BrandSelector from '@/components/pos/BrandSelector';
import { isPillowCategory } from '@/lib/pos/pillowCategory';
import CategorySidebar from '@/components/pos/CategorySidebar';
import ProductGrid from '@/components/pos/ProductGrid';
import POSCart from '@/components/pos/POSCart';
import POSFooter from '@/components/pos/POSFooter';
import POSLoadingSkeleton from '@/components/pos/POSLoadingSkeleton';
import type { CheckoutSubmitData } from '@/components/pos/PaymentCheckoutModal';
import { printThermalReceipt } from '@/utils/thermalPrinter';
import Toast, { ToastMessage } from '@/components/common/Toast';
import { buildInvoiceTimestamp } from '@/lib/pos/invoiceDate';
import {
  buildDimensionTokens,
  parseSearchQuery,
  prepareSearchDocument,
  scoreSearchDocument,
  PreparedSearchDocument,
} from '@/utils/searchRanker';

const RepriceConfirmModal = dynamic(() => import('@/components/pos/RepriceConfirmModal'), { ssr: false });
const POSCustomerModal = dynamic(() => import('@/components/pos/POSCustomerModal'), { ssr: false });
const ProductConfigModal = dynamic(() => import('@/components/pos/ProductConfigModal'), { ssr: false });
const POSProductSearchModal = dynamic(() => import('@/components/pos/POSProductSearchModal'), { ssr: false });
const PaymentCheckoutModal = dynamic(() => import('@/components/pos/PaymentCheckoutModal'), { ssr: false });
const InvoiceReceiptModal = dynamic(() => import('@/components/pos/InvoiceReceiptModal'), { ssr: false });
const HeldSalesModal = dynamic(() => import('@/components/pos/HeldSalesModal'), { ssr: false });
const POSSettingsModal = dynamic(() => import('@/components/pos/POSSettingsModal'), { ssr: false });
const NewSaleConfirmModal = dynamic(() => import('@/components/pos/NewSaleConfirmModal'), { ssr: false });
const PendingOfflineSalesModal = dynamic(() => import('@/components/pos/PendingOfflineSalesModal'), { ssr: false });
const Sidebar = dynamic(() => import('@/components/layout/Sidebar'), { ssr: false });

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
  const isMounted = useIsHydrated();
  const isNetworkOnline = useOnlineStatus();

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
  const [offlineSnapshotLoaded, setOfflineSnapshotLoaded] = useState<boolean>(false);
  const [pendingOfflineCustomers, setPendingOfflineCustomers] = useState<Customer[]>([]);

  // Single Consolidated POS Bootstrap Query — skipped immediately when offline
  const { data: bootstrapData, isSuccess: isBootstrapSuccess } = useGetPOSBootstrapQuery(undefined, {
    skip: !isBackendMode || !isNetworkOnline,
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

  // Unified Branches (Prefers live bootstrap -> cached branches -> saved offline snapshot -> user branch)
  const branches: Branch[] = useMemo(
    () =>
      resolvePOSBranches({
        bootstrapBranches: bootstrapData?.branches,
        backendBranches: backendBranches as POSRawRecord[],
        demoBranches: demoBranches as unknown as POSRawRecord[],
        offlineSnapshot,
        currentUser,
      }),
    [bootstrapData?.branches, backendBranches, demoBranches, offlineSnapshot, currentUser]
  );

  // Active Terminal Branch (Preserves offlineSnapshot.activeBranch cleanly during offline reboot)
  const activeBranch = useMemo(
    () =>
      resolveActiveBranch({
        branches,
        currentUser,
        posSettings,
        isSuperAdmin,
        selectedStockBranchId,
        offlineActiveBranch: offlineSnapshot?.activeBranch,
      }),
    [branches, currentUser, posSettings, isSuperAdmin, selectedStockBranchId, offlineSnapshot?.activeBranch]
  );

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

  // Progressive Staged Out-of-Stock Query — skipped cleanly when offline
  const shouldSkipOutOfStock = !isBackendMode || !isNetworkOnline;
  const { data: outOfStockData } = useGetPOSOutOfStockQuery(
    effectiveStockBranchId ? { branchId: effectiveStockBranchId } : undefined,
    { skip: shouldSkipOutOfStock }
  );

  // Eager Background Customers Warmup — skipped cleanly when offline
  const { data: backendWarmedCustomers = [], isSuccess: isCustomersSuccess } =
    useGetBackendCustomersQuery(
      effectiveStockBranchId ? { branchId: effectiveStockBranchId } : undefined,
      { skip: !isBackendMode || !isNetworkOnline }
    );

  const { data: backendHeldSales = [] } = useGetBackendHeldSalesQuery(undefined, {
    skip: !isBackendMode || !isNetworkOnline,
  });

  // Mutations
  const [updateSettings] = useUpdatePOSSettingsMutation();
  const [holdSaleMutation] = useHoldSaleMutation();
  const [deleteHeldSaleMutation] = useDeleteHeldSaleMutation();
  const [, { isLoading: isDemoCheckingOut }] = useCompletePOSCheckoutMutation();

  const [holdSaleBackendMutation] = useHoldSaleBackendMutation();
  const [deleteHeldSaleBackendMutation] = useDeleteHeldSaleBackendMutation();
  const [completeCheckoutBackendMutation, { isLoading: isBackendCheckingOut }] =
    useCompleteBackendCheckoutMutation();
  const [createCustomerBackendMutation] = useCreateCustomerBackendMutation();

  const { data: backendEditingInvoice } = useGetBackendInvoiceByIdQuery(
    editInvoiceId || '',
    { skip: !isBackendMode || !isNetworkOnline || !editInvoiceId }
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
      () => {
        dispatch(inventoryApi.util.invalidateTags(['StockBalance', 'InventorySummary', 'StockMovement']));
        dispatch(catalogueApi.util.invalidateTags(['Variant', 'Product']));
        dispatch(posApi.util.invalidateTags(['POSCatalogue', 'Customer', 'CustomerLedger']));
      },
      [dispatch]
    ),
    useCallback(
      async (customerData: Partial<Customer>) => {
        return await createCustomerBackendMutation(
          customerData as Partial<CustomerData>
        ).unwrap();
      },
      [createCustomerBackendMutation]
    )
  );

  useEffect(() => {
    if (!isBackendMode || !isOnline) return;

    let lastVisibilityInvalidate = 0;
    const refreshCatalogue = () => {
      if (document.visibilityState === 'visible') {
        dispatch(posApi.util.invalidateTags(['POSCatalogue']));
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      // Only revalidate if tab was away at least 2 minutes
      if (now - lastVisibilityInvalidate > 120000) {
        lastVisibilityInvalidate = now;
        refreshCatalogue();
      }
    };

    const changes =
      typeof EventSource === 'undefined'
        ? null
        : new EventSource(`${POS_API_BASE_URL}/pos/changes`, { withCredentials: true });
    if (changes) {
      changes.onmessage = refreshCatalogue;
    }
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      changes?.close();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [dispatch, isBackendMode, isOnline]);

  // Load offline snapshot & pending offline customers immediately on mount, and warm SW shell when online
  useEffect(() => {
    let active = true;
    Promise.all([getMasterSnapshot(), getPendingCustomers()])
      .then(([snap, pendingCusts]) => {
        if (!active) return;
        if (snap) setOfflineSnapshot(snap);
        if (Array.isArray(pendingCusts) && pendingCusts.length > 0) {
          setPendingOfflineCustomers(pendingCusts.map((p) => p.customerData as Customer));
        }
        setOfflineSnapshotLoaded(true);
      })
      .catch(() => {
        if (active) setOfflineSnapshotLoaded(true);
      });

    if (
      typeof navigator !== 'undefined' &&
      navigator.onLine &&
      'serviceWorker' in navigator &&
      navigator.serviceWorker.controller
    ) {
      navigator.serviceWorker.controller.postMessage({ type: 'CACHE_POS_SHELL' });
    }

    return () => {
      active = false;
    };
  }, []);

  // Permission guard: If branch has POS permission disabled, redirect to unauthorized
  useEffect(() => {
    if (currentUser && currentUser.role !== 'SUPER_ADMIN' && !hasPermission(currentUser, 'pos:view')) {
      router.push('/unauthorized');
    }
  }, [currentUser, router]);

  // Unified Data (Online Primary with Offline Snapshot Fallback)
  const brands: Brand[] = useMemo(() => {
    const list =
      bootstrapData?.brands ??
      offlineSnapshot?.brands ??
      (demoBrands as unknown as POSRawRecord[]);
    return normalizeBrandsList(list as POSRawRecord[]);
  }, [bootstrapData?.brands, demoBrands, offlineSnapshot?.brands]);

  const categories: Category[] = useMemo(() => {
    const list =
      bootstrapData?.categories ??
      offlineSnapshot?.categories ??
      (demoCategories as unknown as POSRawRecord[]);
    return normalizeCategoriesList(list as POSRawRecord[]);
  }, [bootstrapData?.categories, demoCategories, offlineSnapshot?.categories]);

  const sizes: MattressSize[] = useMemo(() => {
    const list =
      bootstrapData?.sizes ??
      offlineSnapshot?.sizes ??
      (demoSizes as unknown as POSRawRecord[]);
    return normalizeSizesList(list as POSRawRecord[]);
  }, [bootstrapData?.sizes, demoSizes, offlineSnapshot?.sizes]);

  const thicknesses: MattressThickness[] = useMemo(() => {
    const list =
      bootstrapData?.thicknesses ??
      offlineSnapshot?.thicknesses ??
      (demoThicknesses as unknown as POSRawRecord[]);
    return normalizeThicknessesList(list as POSRawRecord[]);
  }, [bootstrapData?.thicknesses, demoThicknesses, offlineSnapshot?.thicknesses]);

  // Bootstrap / Warmed / Offline + Pending Offline Customers
  const masterCustomers: Customer[] = useMemo(
    () =>
      mergeCustomersWithPending({
        isBackendMode,
        backendCustomers: backendWarmedCustomers as unknown as POSRawRecord[],
        bootstrapCustomers: bootstrapData?.customers,
        offlineCustomers: offlineSnapshot?.customers,
        pendingCustomers: pendingOfflineCustomers,
      }),
    [
      isBackendMode,
      backendWarmedCustomers,
      bootstrapData?.customers,
      offlineSnapshot?.customers,
      pendingOfflineCustomers,
    ]
  );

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

  const rawProductLines = useMemo(
    () => bootstrapData?.productLines ?? offlineSnapshot?.productLines ?? [],
    [bootstrapData?.productLines, offlineSnapshot?.productLines]
  );

  const { productLineMap, productLineMapByCompound } = useMemo(
    () => buildProductLineMaps(rawProductLines as POSRawRecord[]),
    [rawProductLines]
  );

  const hasBootstrapData = Boolean(bootstrapData);
  const products: CatalogueProduct[] = useMemo(
    () =>
      mergeCatalogueProducts({
        hasBootstrapData,
        bootstrapProducts: bootstrapData?.products,
        outOfStockProducts: outOfStockData?.products,
        offlineProducts: offlineSnapshot?.products,
        demoProducts,
        categoryMap,
        brandMap,
        productLineMap,
        productLineMapByCompound,
      }),
    [
      hasBootstrapData,
      bootstrapData?.products,
      outOfStockData?.products,
      offlineSnapshot?.products,
      demoProducts,
      categoryMap,
      brandMap,
      productLineMap,
      productLineMapByCompound,
    ]
  );

  const variants: ProductVariant[] = useMemo(
    () =>
      mergeProductVariants({
        hasBootstrapData,
        bootstrapVariants: bootstrapData?.variants,
        outOfStockVariants: outOfStockData?.variants,
        offlineVariants: offlineSnapshot?.variants,
        demoVariants,
      }),
    [
      hasBootstrapData,
      bootstrapData?.variants,
      outOfStockData?.variants,
      offlineSnapshot?.variants,
      demoVariants,
    ]
  );

  const isRetailAllowed = activeBranch?.settings?.allowRetailSales ?? true;

  const rawStock = useMemo(() => {
    return (
      bootstrapData?.inventoryBalances ??
      offlineSnapshot?.inventoryBalances ??
      demoInventoryBalances
    );
  }, [bootstrapData?.inventoryBalances, offlineSnapshot?.inventoryBalances, demoInventoryBalances]);

  const inventoryBalances: InventoryBalance[] = useMemo(
    () => normalizeInventoryBalancesList(Array.isArray(rawStock) ? (rawStock as POSRawRecord[]) : []),
    [rawStock]
  );

  const rawHeld = isBackendMode
    ? Array.isArray(backendHeldSales)
      ? backendHeldSales
      : ((backendHeldSales as { data?: HeldSale[] })?.data || [])
    : demoHeldSales;
  const heldSales: HeldSale[] = (Array.isArray(rawHeld) ? rawHeld : []) as HeldSale[];

  const pendingQuantities = useMemo(
    () => computePendingQuantities(pendingSales, effectiveStockBranchId),
    [pendingSales, effectiveStockBranchId]
  );

  // Filtered inventory balances for effective stock branch
  const branchBalances = useMemo(
    () =>
      computeBranchBalances({
        inventoryBalances,
        effectiveStockBranchId,
        pendingQuantities,
      }),
    [inventoryBalances, effectiveStockBranchId, pendingQuantities]
  );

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
  const branchProductIds = useMemo(
    () =>
      computeBranchProductIds({
        branchBalances,
        variantById,
        variantBySku,
        products,
        effectiveStockBranchId,
      }),
    [branchBalances, variantById, variantBySku, products, effectiveStockBranchId]
  );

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

  // Guarded auto-save snapshot to IndexedDB: ONLY persists authoritative online bootstrap data,
  // never overwrites IndexedDB customers with [] before customers resolve or during flaky offline boots.
  useEffect(() => {
    if (
      !shouldPersistMasterSnapshot({
        isBackendMode,
        isOnline,
        hasBootstrapData,
        brandsCount: brands.length,
        productsCount: products.length,
      })
    ) {
      return;
    }

    void saveMasterSnapshot(
      {
        brands,
        categories,
        sizes,
        thicknesses,
        productLines: rawProductLines as unknown as import('@/types').ProductLine[],
        products,
        variants,
        inventoryBalances,
        customers: masterCustomers,
        activeBranch,
        branches,
        lastUpdated: new Date().toISOString(),
      },
      {
        authoritativeCustomers: !isBackendMode || isCustomersSuccess || (isBootstrapSuccess && Boolean(bootstrapData?.customers?.length)),
        authoritativeBranches: !isBackendMode || (isBootstrapSuccess && branches.length > 0),
      }
    );
  }, [
    isBackendMode,
    isOnline,
    hasBootstrapData,
    isBootstrapSuccess,
    isCustomersSuccess,
    bootstrapData?.customers,
    brands,
    categories,
    sizes,
    thicknesses,
    rawProductLines,
    products,
    variants,
    inventoryBalances,
    masterCustomers,
    activeBranch,
    branches,
  ]);

  // Persist lightweight customers partition separately when customer warmup completes online
  useEffect(() => {
    if (isBackendMode && isOnline && isCustomersSuccess && masterCustomers.length > 0) {
      void saveOfflineCustomersSnapshot(masterCustomers);
    }
  }, [isBackendMode, isOnline, isCustomersSuccess, masterCustomers]);

  // Persist active branch selection cleanly so next offline boot opens on the exact branch
  useEffect(() => {
    if (offlineSnapshotLoaded && activeBranch && branches.length > 0) {
      void saveOfflineBranchesSnapshot(branches, activeBranch);
    }
  }, [offlineSnapshotLoaded, activeBranch, branches]);

  // Selected Brand and Category States
  const [chosenBrandId, setChosenBrandId] = useState<string | null>(null);

  // Branch-scoped Brands: Only brands that have products or stock in this branch (or assigned to this branch)
  const branchBrands = useMemo(() => {
    const filtered = brands.filter((b) => {
      const bAny = b as Brand & { branchId?: string };
      if (bAny.branchId && String(bAny.branchId) === String(effectiveStockBranchId)) {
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

  const [discountAmount, setDiscountAmount] = useState<number>(0);
  const [enteredAmountReceived, setEnteredAmountReceived] = useState<number | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('CASH');

  // Pre-load existing invoice items and configuration when editing an invoice (once per invoiceId)
  const loadedEditInvoiceIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (!backendEditingInvoice || !editInvoiceId) return;
    if (loadedEditInvoiceIdRef.current === editInvoiceId) return;
    loadedEditInvoiceIdRef.current = editInvoiceId;

    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      const invRecord = backendEditingInvoice as unknown as Record<string, unknown>;
      setEditingInvoice({
        id: String(backendEditingInvoice.id || invRecord._id || ''),
        invoiceNumber: backendEditingInvoice.invoiceNumber,
      });

      if (backendEditingInvoice.items && backendEditingInvoice.items.length > 0) {
        const loadedItems: POSCartItem[] = backendEditingInvoice.items.map((rawIt) => {
          const it = rawIt as unknown as Record<string, unknown>;
          const qty = Number(it.quantity || 1);
          const price = Number(it.unitPrice || 0);
          return {
            variantId: String(it.variantId || it.sku || ''),
            productId: String(it.productId || it.variantId || it.sku || ''),
            productName: String(it.productName || ''),
            sku: String(it.sku || ''),
            brandName: String(it.brandName || 'Molty'),
            categoryName: String(it.categoryName || 'Foam'),
            quantity: qty,
            unitPrice: price,
            discount: Number(it.discount || 0),
            lineTotal: Number(it.lineTotal || price * qty),
            sizeLabel: String(it.sizeLabel || ''),
            thicknessLabel: String(it.thicknessLabel || ''),
            availableStock: 999,
            retailPrice: price,
            wholesalePrice: price,
            distributorPrice: price,
          };
        });
        setCartItems(loadedItems);
      }

      if (backendEditingInvoice.saleType) {
        setSaleType(backendEditingInvoice.saleType as SaleType);
      }

      const invDiscount = Number(invRecord.discount ?? invRecord.discountAmount ?? 0);
      if (invDiscount > 0) {
        setDiscountAmount(invDiscount);
      }

      if (backendEditingInvoice.customerId) {
        const custObj =
          typeof backendEditingInvoice.customerId === 'object'
            ? (backendEditingInvoice.customerId as unknown as Record<string, unknown>)
            : null;
        if (custObj) {
          const outBal = Number(custObj.outstandingBalance || 0);
          const credLim = Number(custObj.creditLimit || 0);
          setSelectedCustomer({
            id: String(custObj._id || custObj.id || backendEditingInvoice.customerId),
            code: String(custObj.code || ''),
            name: String(custObj.name || backendEditingInvoice.customerName || ''),
            phone: String(custObj.phone || backendEditingInvoice.customerPhone || ''),
            customerType: (custObj.customerType || backendEditingInvoice.customerType || 'WALK_IN') as Customer['customerType'],
            currentOutstanding: outBal,
            creditLimit: credLim,
            availableCredit: Math.max(0, credLim - outBal),
            creditEnabled: Boolean(custObj.creditEnabled ?? true),
            creditTerms: String(custObj.creditTerms || '30 Days Net Credit'),
            defaultDueDays: Number(custObj.defaultDueDays || 30),
            status: 'ACTIVE',
            createdAt: '',
            updatedAt: '',
          });
        } else if (backendEditingInvoice.customerName) {
          setSelectedCustomer({
            id: String(backendEditingInvoice.customerId),
            code: '',
            name: backendEditingInvoice.customerName,
            phone: backendEditingInvoice.customerPhone || '',
            customerType: (backendEditingInvoice.customerType || 'WALK_IN') as Customer['customerType'],
            currentOutstanding: 0,
            creditLimit: 50000,
            availableCredit: 50000,
            creditEnabled: true,
            creditTerms: '30 Days Net Credit',
            defaultDueDays: 30,
            status: 'ACTIVE',
            createdAt: '',
            updatedAt: '',
          });
        }
      }
    });

    return () => {
      active = false;
    };
  }, [backendEditingInvoice, editInvoiceId]);

  // Modal States
  const [configModalProduct, setConfigModalProduct] = useState<CatalogueProduct | null>(null);
  const [configSearchHint, setConfigSearchHint] = useState<string>('');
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

  // Derive effective category synchronously so switching brands/branches/stockFilter never triggers cascading effects
  const effectiveCategoryId = useMemo(() => {
    if (selectedCategoryId === 'ALL') return 'ALL';
    const exists = branchCategories.some((c) => c.id === selectedCategoryId);
    const stock = categoryStockMap[selectedCategoryId] ?? 0;
    const isCategoryDisabled =
      (stockFilter === 'IN_STOCK' && stock <= 0) ||
      (stockFilter === 'OUT_OF_STOCK' && stock > 0);
    return exists && !isCategoryDisabled ? selectedCategoryId : 'ALL';
  }, [branchCategories, selectedCategoryId, stockFilter, categoryStockMap]);

  // High-performance Offline Search Index (Precomputed O(P + V) once per catalogue update)
  const productSearchDocs = useMemo(() => {
    const map = new Map<string, PreparedSearchDocument>();
    for (let i = 0; i < products.length; i++) {
      const p = products[i];
      const pId = String(p.id);
      const cat = categoryMap.get(String(p.categoryId));
      const br = brandMap.get(String(p.brandId));
      const plName = p.productLineName || '';

      const pVars = variantsByProductId.get(pId) || [];
      const variantPosNames: string[] = [];
      const variantSkus: string[] = [];
      const variantDimensions: string[] = [];

      for (let j = 0; j < pVars.length; j++) {
        const v = pVars[j] as ProductVariant & { posDisplayName?: string; sizeLabel?: string; thicknessLabel?: string };
        if (v.posDisplayName) variantPosNames.push(v.posDisplayName);
        if (v.sku) variantSkus.push(v.sku);

        const sz = sizeMap.get(String(v.sizeId));
        const th = thicknessMap.get(String(v.thicknessId));
        const szLabel = sz?.displayLabel || v.sizeLabel || '';
        const thLabel = th ? `${th.value} ${th.displayLabel || ''}` : v.thicknessLabel || '';

        const dimTokens = buildDimensionTokens(
          szLabel,
          thLabel,
          sz?.length,
          sz?.width,
          th?.value
        );
        for (let k = 0; k < dimTokens.length; k++) {
          variantDimensions.push(dimTokens[k]);
        }
      }

      map.set(
        pId,
        prepareSearchDocument({
          posDisplayName: p.posDisplayName || '',
          productLineName: plName,
          productName: p.name || '',
          sku: variantSkus.join(' '),
          brandName: br?.name || '',
          categoryName: cat?.name || '',
          dimensions: variantDimensions,
          extraTexts: [p.code || '', ...variantPosNames],
        })
      );
    }
    return map;
  }, [products, categoryMap, brandMap, variantsByProductId, sizeMap, thicknessMap]);

  // Filter products strictly by Branch ownership; when searching, scan across ALL brands & categories
  const hasActiveSearch = debouncedSearchQuery.trim().length > 0;

  const filteredProducts = useMemo(() => {
    if (!Array.isArray(products)) return [];
    const parsedQuery = parseSearchQuery(debouncedSearchQuery);
    const isSearching = parsedQuery.tokens.length > 0;

    if (!isSearching) {
      return products.filter((p) => {
        if (p.status !== 'ACTIVE') return false;
        if (!branchProductIds.has(String(p.id))) return false;
        if (p.brandId !== selectedBrandId) return false;
        if (effectiveCategoryId !== 'ALL' && p.categoryId !== effectiveCategoryId) return false;
        return true;
      });
    }

    const scored: Array<{ product: CatalogueProduct; score: number }> = [];
    for (let i = 0; i < products.length; i++) {
      const p = products[i];
      if (p.status !== 'ACTIVE') continue;
      if (!branchProductIds.has(String(p.id))) continue;

      const doc = productSearchDocs.get(String(p.id));
      if (!doc) continue;

      const score = scoreSearchDocument(doc, parsedQuery);
      if (score === null) continue;

      // Slight tie-breaker boost for currently selected brand/category without hiding other brands
      const contextBonus =
        (p.brandId === selectedBrandId ? 25 : 0) +
        (effectiveCategoryId !== 'ALL' && p.categoryId === effectiveCategoryId ? 15 : 0);

      scored.push({ product: p, score: score + contextBonus });
    }

    scored.sort((a, b) => b.score - a.score);
    return scored.map((entry) => entry.product);
  }, [
    products,
    branchProductIds,
    selectedBrandId,
    effectiveCategoryId,
    debouncedSearchQuery,
    productSearchDocs,
  ]);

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
      setToast({
        id: Date.now().toString(),
        type: 'error',
        title: 'Branch Required',
        message: 'Please select an active branch before completing a sale.',
        duration: 3500,
      });
      return;
    }
    if (!isRetailAllowed) {
      setToast({
        id: Date.now().toString(),
        type: 'error',
        title: 'Retail Sales Disabled',
        message: `Retail sales are disabled for branch "${activeBranch.name}".`,
        duration: 3500,
      });
      return;
    }
    if (cartItems.length === 0) {
      setToast({
        id: Date.now().toString(),
        type: 'info',
        title: 'Empty Cart',
        message: 'Add products to the cart before completing a sale.',
        duration: 3000,
      });
      return;
    }

    // Missing price check
    if (cartItems.some((i) => i.unitPrice <= 0)) {
      setToast({
        id: Date.now().toString(),
        type: 'error',
        title: 'Invalid Price',
        message: `One or more items do not have a valid price for the ${saleType} tier.`,
        duration: 3500,
      });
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
      branchId: activeBranch?.id || (activeBranch as (Branch & { _id?: string }) | null)?._id || 'MAIN',
      sourceBranchId: isCrossBranch ? effectiveStockBranchId : undefined,
      customerId: selectedCustomer?.id || (selectedCustomer as (Customer & { _id?: string }) | null)?._id,
      customerName: customerDisplayName,
      customerPhone: customerDisplayPhone || undefined,
      customerType: selectedCustomer?.customerType || (saleType === 'WALK_IN' ? 'WALK_IN' : saleType),
      saleType,
      paymentArrangement: submitData.paymentArrangement,
      paymentMethod: submitData.paymentMethod,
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
      customerType: (selectedCustomer?.customerType || (saleType === 'WALK_IN' ? 'WALK_IN' : saleType)) as Customer['customerType'],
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
      paymentMethod: submitData.paymentMethod,
      status: 'COMPLETED',
      date: effectiveIso,
      createdAt: effectiveIso,
      salesPerson: currentUser?.name || 'Cashier',
      items: cartItems.map((it) => ({
        productId: it.productId,
        productName: it.productName,
        sku: it.sku,
        quantity: it.quantity,
        unitPrice: it.unitPrice,
        discount: (it as POSCartItem & { discount?: number }).discount || 0,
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
    } catch (saveError: unknown) {
      // Requirement 8: If local save fails, do not complete or print. Display error and preserve cart.
      console.error('Critical: Local sale save failed:', saveError);
      isCheckoutLockRef.current = false;
      setIsLocalCheckingOut(false);
      const errMsg = saveError instanceof Error ? saveError.message : 'Storage error';
      setToast({
        id: Date.now().toString(),
        type: 'error',
        title: 'Local Save Failed',
        message: `${errMsg}. Sale has not been completed; your cart is preserved.`,
        duration: 5000,
      });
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
          branchId: activeBranch.id || (activeBranch as Branch & { _id?: string })._id,
          customerId: selectedCustomer?.id || (selectedCustomer as (Customer & { _id?: string }) | null)?._id,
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
        setToast({
          id: Date.now().toString(),
          type: 'success',
          title: 'Sale Placed on Hold',
          message: 'You can resume this sale anytime using F3.',
          duration: 3000,
        });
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
      setToast({
        id: Date.now().toString(),
        type: 'success',
        title: 'Sale Placed on Hold',
        message: 'You can resume this sale anytime using F3.',
        duration: 3000,
      });
    } catch (err: unknown) {
      const e = err as { data?: { message?: string }; error?: string; message?: string };
      const errorMsg = e?.data?.message || e?.error || e?.message || 'Failed to hold sale';
      setToast({
        id: Date.now().toString(),
        type: 'error',
        title: 'Failed to Hold Sale',
        message: errorMsg,
        duration: 4000,
      });
    }
  };

  // Resume Held Sale Handler
  const handleResumeSale = (heldSale: HeldSale) => {
    const restoredItems = (heldSale.items || []).map((it, idx: number) => ({
      ...it,
      variantId: it.variantId || it.sku || it.productId || `item-${Date.now()}-${idx}`,
      availableStock: it.availableStock ?? 9999,
    }));
    setCartItems(restoredItems);
    setDiscountAmount(heldSale.discountAmount || 0);
    const saleId = (heldSale as HeldSale & { _id?: string })._id || heldSale.id;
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
    activeBranch,
    cashierName: currentUser?.name || 'Cashier',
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
      activeBranch,
      cashierName: currentUser?.name || 'Cashier',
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
          printThermalReceipt(handlers.completedInvoice, handlers.activeBranch, handlers.cashierName);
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
        dispatch(
          posApi.util.invalidateTags(['POSCatalogue', 'Customer', 'HeldSale', 'POSAvailability'])
        );
        if (
          typeof navigator !== 'undefined' &&
          'serviceWorker' in navigator &&
          navigator.serviceWorker.controller
        ) {
          navigator.serviceWorker.controller.postMessage({ type: 'CACHE_POS_SHELL' });
        }
      } else {
        await Promise.all([refetchDemoProducts(), refetchDemoVariants(), refetchDemoInventory()]);
      }
      setToast({
        id: Date.now().toString(),
        type: 'success',
        title: 'Catalogue Synced',
        message: 'POS products, stock balances, and customers are up to date.',
        duration: 2500,
      });
    } catch {
      setToast({
        id: Date.now().toString(),
        type: 'error',
        title: 'Refresh failed',
        message: 'Could not load the latest POS data. Try again.',
        duration: 3500,
      });
    } finally {
      setIsRefreshing(false);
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

  if (!isMounted || (isBackendMode && !hasBootstrapData && !offlineSnapshotLoaded)) {
    return <POSLoadingSkeleton />;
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
              selectedCategoryId={effectiveCategoryId}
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
              brandName={hasActiveSearch ? 'All Brands Search' : (currentBrand?.name || 'Products')}
              products={filteredProducts}
              variantsByProductId={variantsByProductId}
              variantStockMap={variantStockMap}
              onSelectProduct={(product) => {
                setConfigSearchHint('');
                setConfigModalProduct(product);
              }}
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

      {/* 5. Product Configuration Popup Modal (Lazy-loaded & conditionally mounted) */}
      {configModalProduct && (
        <ProductConfigModal
          key={configModalProduct.id}
          isOpen
          onClose={() => {
            setConfigModalProduct(null);
            setConfigSearchHint('');
          }}
          product={configModalProduct}
          brandName={
            brandMap.get(String(configModalProduct.brandId))?.name ||
            currentBrand?.name ||
            ''
          }
          categoryName={
            categoryMap.get(String(configModalProduct.categoryId))?.name ||
            configModalProduct.category?.name ||
            'Foam'
          }
          variants={variantsByProductId.get(String(configModalProduct.id)) || []}
          sizes={sizes}
          thicknesses={thicknesses}
          inventoryBalances={branchBalances}
          onAddToCart={handleAddToCart}
          existingCartQuantity={cartItems
            .filter((item) => item.productId === configModalProduct.id)
            .reduce((s, it) => s + it.quantity, 0)}
          saleType={saleType}
          variantStockMap={variantStockMap}
          searchQuery={configSearchHint || searchQuery}
        />
      )}

      {/* Quick Product Search Modal */}
      {isSearchModalOpen && (
        <POSProductSearchModal
          isOpen
          onClose={() => setIsSearchModalOpen(false)}
          products={products}
          variantsByProductId={variantsByProductId}
          categories={categories}
          brands={brands}
          sizes={sizes}
          thicknesses={thicknesses}
          variantStockMap={variantStockMap}
          onAddToCart={handleAddToCart}
          onSelectProduct={(product, matchedQuery) => {
            setIsSearchModalOpen(false);
            setConfigSearchHint(matchedQuery || '');
            setConfigModalProduct(product);
          }}
          saleType={saleType}
        />
      )}

      {/* 6. Flow 07 Reprice Confirmation Modal */}
      {isRepriceModalOpen && (
        <RepriceConfirmModal
          isOpen
          onClose={() => {
            setIsRepriceModalOpen(false);
            setPendingSaleType(null);
          }}
          onConfirm={handleConfirmReprice}
          currentSaleType={saleType}
          targetSaleType={pendingSaleType || 'WALK_IN'}
          itemCount={cartItems.length}
        />
      )}

      {/* 7. Flow 07 Customer Selection & Creation Modal */}
      {isCustomerModalOpen && (
        <POSCustomerModal
          isOpen
          onClose={() => setIsCustomerModalOpen(false)}
          selectedCustomerId={selectedCustomer?.id}
          onSelectCustomer={handleSelectCustomer}
          branchId={effectiveStockBranchId}
          initialCustomers={masterCustomers}
          recommendedType={
            saleType === 'WHOLESALE'
              ? 'WHOLESALE'
              : saleType === 'DISTRIBUTOR'
                ? 'DISTRIBUTOR'
                : 'WALK_IN'
          }
        />
      )}

      {/* 8. Flow Checkout Payment Popup Modal */}
      {isPaymentModalOpen && (
        <PaymentCheckoutModal
          key={`pay-${grandTotal}-${selectedCustomer?.id || 'walkin'}`}
          isOpen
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
      )}

      {/* 9. Sale Success & Printable Receipt Modal */}
      {isReceiptModalOpen && (
        <InvoiceReceiptModal
          isOpen
          onClose={() => setIsReceiptModalOpen(false)}
          invoice={completedInvoice}
          branch={activeBranch}
          cashierName={currentUser?.name || 'Admin'}
          onStartNewSale={() => {
            setIsReceiptModalOpen(false);
            handleResetSale();
          }}
        />
      )}

      {/* 9. Held Sales Management Modal */}
      {isHeldSalesModalOpen && (
        <HeldSalesModal
          isOpen
          onClose={() => setIsHeldSalesModalOpen(false)}
          heldSales={heldSales}
          onResumeSale={handleResumeSale}
          onDeleteHeldSale={(id) => deleteHeldSaleMutation(id)}
        />
      )}

      {/* 9b. Pending Offline Sales Inspection Modal */}
      {isOfflineSalesModalOpen && (
        <PendingOfflineSalesModal
          isOpen
          onClose={() => setIsOfflineSalesModalOpen(false)}
          pendingSales={pendingSales}
          isSyncing={isSyncing}
          onSyncNow={async () => {
            await triggerSync();
            setIsOfflineSalesModalOpen(false);
          }}
        />
      )}

      {/* 10. POS Settings Modal */}
      {isSettingsModalOpen && (
        <POSSettingsModal
          isOpen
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
      )}

      {/* 11. New Sale Confirmation Modal */}
      {isNewSaleConfirmOpen && (
        <NewSaleConfirmModal
          isOpen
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
      )}

      {/* 12. Main ERP Navigation Drawer Sidebar */}
      {isNavSidebarOpen && (
        <Sidebar
          isMobileOpen={isNavSidebarOpen}
          onMobileClose={() => setIsNavSidebarOpen(false)}
        />
      )}

      {/* 13. Transient Notifications / Toasts */}
      <Toast toast={toast} onClose={() => setToast(null)} />
    </div>
  );
}

export default POSContent;

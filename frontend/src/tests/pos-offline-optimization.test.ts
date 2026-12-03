import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  saveMasterSnapshot,
  getMasterSnapshot,
  saveOfflineCustomersSnapshot,
  saveOfflineBranchesSnapshot,
  queueOfflineCustomer,
  queueOfflineSale,
  getPendingCustomers,
  getPendingSales,
  applyOfflineStockDeductions,
  closeOfflineDBConnection,
  POSMasterSnapshot,
} from '@/lib/offline/posOfflineDb';
import {
  resolvePOSBranches,
  resolveActiveBranch,
  mergeCustomersWithPending,
  buildProductLineMaps,
  mergeCatalogueProducts,
  shouldPersistMasterSnapshot,
  computePendingQuantities,
  computeBranchBalances,
} from '@/lib/pos/posHydration';
import { setAuthCookies, clearAuthCookies } from '@/utils/authCookies';
import type {
  Branch,
  Brand,
  CatalogueProduct,
  Category,
  Customer,
  InventoryBalance,
  MattressSize,
  MattressThickness,
  ProductLine,
  ProductVariant,
  User,
} from '@/types';

/**
 * Lightweight in-memory IndexedDB mock supporting named stores, keyPath/out-of-line keys,
 * concurrent readonly/readwrite requests in Promise.all, and close/versionchange lifecycle.
 */
function createMemoryIndexedDB() {
  const storesData = new Map<string, Map<string, unknown>>([
    ['master_data', new Map()],
    ['pending_sales', new Map()],
    ['pending_customers', new Map()],
  ]);
  const keyPaths = new Map<string, string | undefined>([
    ['master_data', undefined],
    ['pending_sales', 'id'],
    ['pending_customers', 'tempId'],
  ]);

  const makeRequest = <T>(executor: () => T) => {
    const req: {
      result?: T;
      error?: unknown;
      onsuccess?: ((ev?: unknown) => void) | null;
      onerror?: ((ev?: unknown) => void) | null;
    } = {};
    queueMicrotask(() => {
      try {
        req.result = executor();
        req.onsuccess?.({});
      } catch (err) {
        req.error = err;
        req.onerror?.({});
      }
    });
    return req;
  };

  const makeTransaction = (storeNames: string | string[]) => {
    const tx: {
      oncomplete?: (() => void) | null;
      onerror?: ((ev?: unknown) => void) | null;
      onabort?: ((ev?: unknown) => void) | null;
      error?: unknown;
      objectStore: (name: string) => unknown;
    } = {
      objectStore: (name: string) => {
        if (!storesData.has(name)) {
          storesData.set(name, new Map());
        }
        const map = storesData.get(name)!;
        const kp = keyPaths.get(name);
        return {
          get: (key: string) => makeRequest(() => structuredClone(map.get(String(key)))),
          getAll: () => makeRequest(() => Array.from(map.values()).map((v) => structuredClone(v))),
          put: (value: unknown, explicitKey?: string) =>
            makeRequest(() => {
              const rec = value as Record<string, unknown>;
              const k = kp ? String(rec[kp]) : String(explicitKey);
              map.set(k, structuredClone(value));
              return k;
            }),
          delete: (key: string) =>
            makeRequest(() => {
              map.delete(String(key));
              return undefined;
            }),
        };
      },
    };

    void storeNames;
    setTimeout(() => {
      tx.oncomplete?.();
    }, 5);

    return tx;
  };

  return {
    storesData,
    indexedDB: {
      open: () => {
        const req: {
          result?: unknown;
          error?: unknown;
          onupgradeneeded?: ((ev: { target: { result: unknown } }) => void) | null;
          onsuccess?: ((ev?: unknown) => void) | null;
          onerror?: ((ev?: unknown) => void) | null;
          onblocked?: ((ev?: unknown) => void) | null;
        } = {};

        const db = {
          objectStoreNames: {
            contains: (name: string) => storesData.has(name),
          },
          createObjectStore: (name: string, opts?: { keyPath?: string }) => {
            if (!storesData.has(name)) storesData.set(name, new Map());
            keyPaths.set(name, opts?.keyPath);
          },
          transaction: (names: string | string[]) => makeTransaction(names),
          close: vi.fn(),
          onversionchange: null as (() => void) | null,
          onclose: null as (() => void) | null,
        };

        queueMicrotask(() => {
          req.result = db;
          req.onupgradeneeded?.({ target: { result: db } });
          req.onsuccess?.({});
        });
        return req;
      },
    },
  };
}

describe('POS Offline Persistence (Laptop Reboot) & Optimization Tests', () => {
  const sampleBranchA: Branch = {
    id: 'branch-1',
    name: 'Branch One',
    code: 'BR-01',
    type: 'RETAIL_STORE',
    city: 'Karachi',
    address: 'Plot 1',
    phone: '03000000001',
    isActive: true,
  };

  const sampleBranchB: Branch = {
    id: 'branch-2',
    name: 'Branch Two',
    code: 'BR-02',
    type: 'RETAIL_STORE',
    city: 'Lahore',
    address: 'Plot 2',
    phone: '03000000002',
    isActive: true,
  };

  const sampleBrands: Brand[] = [
    { id: 'brand-molty', name: 'MoltyFoam', code: 'MOLTY', status: 'ACTIVE' } as Brand,
  ];
  const sampleCategories: Category[] = [
    {
      id: 'cat-ortho',
      brandId: 'brand-molty',
      name: 'Orthopedic',
      code: 'ORTHO',
      status: 'ACTIVE',
    } as Category,
  ];
  const sampleProductLines: ProductLine[] = [
    {
      id: 'pl-1',
      brandId: 'brand-molty',
      categoryId: 'cat-ortho',
      name: 'Molty Ortho Line',
      code: 'PL-ORTHO',
      imageUrl: '/assets/mattress/ortho.png',
      status: 'ACTIVE',
    } as ProductLine,
  ];
  const sampleSizes: MattressSize[] = [
    { id: 'sz-78x60', length: 78, width: 60, displayLabel: '78x60 (Queen)', status: 'ACTIVE' } as MattressSize,
  ];
  const sampleThicknesses: MattressThickness[] = [
    { id: 'th-6', value: 6, displayLabel: '6"', status: 'ACTIVE' } as MattressThickness,
  ];
  const sampleProducts: CatalogueProduct[] = [
    {
      id: 'prod-1',
      brandId: 'brand-molty',
      categoryId: 'cat-ortho',
      productLineId: 'pl-1',
      name: 'Molty Ortho Care',
      code: 'MOLTY-ORTHO-CARE',
      status: 'ACTIVE',
    } as CatalogueProduct,
  ];
  const sampleVariants: ProductVariant[] = [
    {
      id: 'var-1',
      productId: 'prod-1',
      sizeId: 'sz-78x60',
      thicknessId: 'th-6',
      sku: 'SKU-ORTHO-1',
      retailPrice: 45000,
      walkInPrice: 45000,
      wholesalePrice: 40000,
      distributorPrice: 38000,
      status: 'ACTIVE',
    } as ProductVariant,
  ];
  const sampleBalances: InventoryBalance[] = [
    {
      id: 'bal-1',
      sku: 'SKU-ORTHO-1',
      branchId: 'branch-2',
      stockLocationId: 'LOC-FLOOR',
      productId: 'prod-1',
      variantId: 'var-1',
      onHand: 12,
      reserved: 0,
      available: 12,
      reorderLevel: 2,
      stockStatus: 'IN_STOCK',
      updatedAt: '2026-12-01T00:00:00.000Z',
    } as InventoryBalance,
  ];
  const sampleCustomers: Customer[] = [
    {
      id: 'cust-1',
      name: 'Karim Traders',
      phone: '03001234567',
      customerType: 'WHOLESALE',
      creditEnabled: true,
      creditLimit: 500000,
      currentOutstanding: 10000,
      availableCredit: 490000,
      creditTerms: '30 Days',
      defaultDueDays: 30,
      status: 'ACTIVE',
    } as Customer,
  ];

  beforeEach(async () => {
    await closeOfflineDBConnection();
    const mem = createMemoryIndexedDB();
    vi.stubGlobal('window', {
      indexedDB: mem.indexedDB,
      localStorage: {
        getItem: vi.fn(() => null),
        setItem: vi.fn(),
        removeItem: vi.fn(),
        clear: vi.fn(),
      },
    });
  });

  afterEach(async () => {
    await closeOfflineDBConnection();
    vi.unstubAllGlobals();
  });

  it('persists products, productLines, customers, branches, activeBranch, and balances across simulated laptop reboot offline', async () => {
    const initialSnapshot: POSMasterSnapshot = {
      brands: sampleBrands,
      categories: sampleCategories,
      sizes: sampleSizes,
      thicknesses: sampleThicknesses,
      productLines: sampleProductLines,
      products: sampleProducts,
      variants: sampleVariants,
      inventoryBalances: sampleBalances,
      customers: sampleCustomers,
      branches: [sampleBranchA, sampleBranchB],
      activeBranch: sampleBranchB,
      lastUpdated: '2026-12-02T10:00:00.000Z',
    };

    await saveMasterSnapshot(initialSnapshot, {
      authoritativeCustomers: true,
      authoritativeBranches: true,
    });

    // Simulate laptop shutdown / closing browser tab completely
    await closeOfflineDBConnection();

    // Simulate next-day cold reopen offline
    const restored = await getMasterSnapshot();
    expect(restored).not.toBeNull();
    expect(restored?.products).toHaveLength(1);
    expect(restored?.products[0].id).toBe('prod-1');
    expect(restored?.productLines).toHaveLength(1);
    expect(restored?.productLines?.[0].name).toBe('Molty Ortho Line');
    expect(restored?.customers).toHaveLength(1);
    expect(restored?.customers?.[0].name).toBe('Karim Traders');
    expect(restored?.branches).toHaveLength(2);
    expect(restored?.activeBranch?.id).toBe('branch-2');
    expect(restored?.inventoryBalances[0].available).toBe(12);
  });

  it('never clobbers previously saved customers, productLines, or branches with empty pre-settled arrays', async () => {
    await saveMasterSnapshot(
      {
        brands: sampleBrands,
        categories: sampleCategories,
        sizes: sampleSizes,
        thicknesses: sampleThicknesses,
        productLines: sampleProductLines,
        products: sampleProducts,
        variants: sampleVariants,
        inventoryBalances: sampleBalances,
        customers: sampleCustomers,
        branches: [sampleBranchA, sampleBranchB],
        activeBranch: sampleBranchB,
        lastUpdated: '2026-12-02T10:00:00.000Z',
      },
      { authoritativeCustomers: true, authoritativeBranches: true }
    );

    // Simulate early race where bootstrap arrived before customers query finished (customers: [], productLines: [])
    await saveMasterSnapshot({
      brands: sampleBrands,
      categories: sampleCategories,
      sizes: sampleSizes,
      thicknesses: sampleThicknesses,
      productLines: [],
      products: sampleProducts,
      variants: sampleVariants,
      inventoryBalances: [],
      customers: [],
      branches: [],
      activeBranch: sampleBranchB,
      lastUpdated: '2026-12-02T10:05:00.000Z',
    });

    const restored = await getMasterSnapshot();
    expect(restored?.customers).toHaveLength(1);
    expect(restored?.customers?.[0].id).toBe('cust-1');
    expect(restored?.productLines).toHaveLength(1);
    expect(restored?.branches).toHaveLength(2);
    expect(restored?.inventoryBalances).toHaveLength(1);
  });

  it('updates customers and activeBranch via modular partition writers without losing catalogue', async () => {
    await saveMasterSnapshot(
      {
        brands: sampleBrands,
        categories: sampleCategories,
        sizes: sampleSizes,
        thicknesses: sampleThicknesses,
        productLines: sampleProductLines,
        products: sampleProducts,
        variants: sampleVariants,
        inventoryBalances: sampleBalances,
        customers: sampleCustomers,
        branches: [sampleBranchA, sampleBranchB],
        activeBranch: sampleBranchA,
        lastUpdated: '2026-12-02T10:00:00.000Z',
      },
      { authoritativeCustomers: true, authoritativeBranches: true }
    );

    const newOfflineCustomer: Customer = {
      ...sampleCustomers[0],
      id: 'TEMP_CUST_999',
      name: 'Offline Walkin Wholesale',
      phone: '03219998877',
    };

    await queueOfflineCustomer({
      id: newOfflineCustomer.id,
      tempId: newOfflineCustomer.id,
      customerData: newOfflineCustomer,
      status: 'PENDING',
      createdAt: new Date().toISOString(),
    });
    await saveOfflineCustomersSnapshot([newOfflineCustomer, ...sampleCustomers]);
    await saveOfflineBranchesSnapshot([sampleBranchA, sampleBranchB], sampleBranchB);

    await closeOfflineDBConnection();
    const restored = await getMasterSnapshot();
    const pendingCusts = await getPendingCustomers();

    expect(restored?.products).toHaveLength(1);
    expect(restored?.customers).toHaveLength(2);
    expect(restored?.activeBranch?.id).toBe('branch-2');
    expect(pendingCusts).toHaveLength(1);
    expect(pendingCusts[0].tempId).toBe('TEMP_CUST_999');
  });

  it('guards snapshot writes against overwriting IndexedDB from offline fallback state', () => {
    expect(
      shouldPersistMasterSnapshot({
        isBackendMode: true,
        isOnline: false,
        hasBootstrapData: true,
        brandsCount: 2,
        productsCount: 10,
      })
    ).toBe(false);

    // Connected to router/captive portal (isOnline true) but backend bootstrap never arrived:
    expect(
      shouldPersistMasterSnapshot({
        isBackendMode: true,
        isOnline: true,
        hasBootstrapData: false,
        brandsCount: 2,
        productsCount: 10,
      })
    ).toBe(false);

    expect(
      shouldPersistMasterSnapshot({
        isBackendMode: true,
        isOnline: true,
        hasBootstrapData: true,
        brandsCount: 2,
        productsCount: 10,
      })
    ).toBe(true);
  });

  it('reconstructs activeBranch, productLines, products, and merged customers cleanly from offline snapshot', async () => {
    const snap: POSMasterSnapshot = {
      brands: sampleBrands,
      categories: sampleCategories,
      sizes: sampleSizes,
      thicknesses: sampleThicknesses,
      productLines: sampleProductLines,
      products: sampleProducts,
      variants: sampleVariants,
      inventoryBalances: sampleBalances,
      customers: sampleCustomers,
      branches: [sampleBranchA, sampleBranchB],
      activeBranch: sampleBranchB,
      lastUpdated: '2026-12-02T10:00:00.000Z',
    };

    const superAdmin: User = {
      id: 'u-1',
      name: 'Super Admin',
      email: 'admin@test.com',
      role: 'SUPER_ADMIN',
      roleName: 'Super Admin',
      isActive: true,
    } as User;

    const branches = resolvePOSBranches({ offlineSnapshot: snap, currentUser: superAdmin });
    expect(branches).toHaveLength(2);

    const activeBranch = resolveActiveBranch({
      branches,
      currentUser: superAdmin,
      isSuperAdmin: true,
      selectedStockBranchId: null,
      offlineActiveBranch: snap.activeBranch,
    });
    expect(activeBranch?.id).toBe('branch-2');

    const brandMap = new Map(sampleBrands.map((b) => [b.id, b]));
    const categoryMap = new Map(sampleCategories.map((c) => [c.id, c]));
    const { productLineMap, productLineMapByCompound } = buildProductLineMaps(
      snap.productLines || []
    );

    const hydratedProducts = mergeCatalogueProducts({
      hasBootstrapData: false,
      offlineProducts: snap.products,
      categoryMap,
      brandMap,
      productLineMap,
      productLineMapByCompound,
    });

    expect(hydratedProducts).toHaveLength(1);
    expect(hydratedProducts[0].productLineName).toBe('Molty Ortho Line');
    expect(hydratedProducts[0].imageUrl).toBe('/assets/mattress/ortho.png');

    const pendingCust: Customer = {
      ...sampleCustomers[0],
      id: 'TEMP_CUST_1',
      name: 'Pending Offline Customer',
    };
    const mergedCustomers = mergeCustomersWithPending({
      isBackendMode: true,
      offlineCustomers: snap.customers,
      pendingCustomers: [pendingCust],
    });

    expect(mergedCustomers.map((c) => c.id)).toEqual(['TEMP_CUST_1', 'cust-1']);
  });

  it('deducts queued offline sale quantities and persists offline stock deductions', async () => {
    await saveMasterSnapshot({
      brands: sampleBrands,
      categories: sampleCategories,
      sizes: sampleSizes,
      thicknesses: sampleThicknesses,
      productLines: sampleProductLines,
      products: sampleProducts,
      variants: sampleVariants,
      inventoryBalances: sampleBalances,
      customers: sampleCustomers,
      branches: [sampleBranchB],
      activeBranch: sampleBranchB,
      lastUpdated: '2026-12-02T10:00:00.000Z',
    });

    await queueOfflineSale({
      id: 'offline-sale-1',
      idempotencyKey: 'idem-1',
      status: 'PENDING',
      retryCount: 0,
      createdAt: new Date().toISOString(),
      checkoutPayload: {
        branchId: 'branch-2',
        saleType: 'WALK_IN',
        paymentArrangement: 'FULL',
        paymentMethod: 'CASH',
        items: [{ sku: 'SKU-ORTHO-1', quantity: 3, unitPrice: 45000 }],
      },
      invoice: {
        id: 'offline-sale-1',
        invoiceNumber: 'OFF-001',
      } as never,
    });

    const pending = await getPendingSales();
    const pendingQtyMap = computePendingQuantities(pending, 'branch-2');
    const liveAdjustedBalances = computeBranchBalances({
      inventoryBalances: sampleBalances,
      effectiveStockBranchId: 'branch-2',
      pendingQuantities: pendingQtyMap,
    });
    expect(liveAdjustedBalances[0].available).toBe(9);

    await applyOfflineStockDeductions([{ variantId: 'var-1', quantity: 2 }], 'branch-2');
    const updatedSnap = await getMasterSnapshot();
    expect(updatedSnap?.inventoryBalances[0].available).toBe(10);
  });

  it('extends auth cookie persistence to 30 days while still clearing immediately on logout', () => {
    const writes: string[] = [];
    vi.stubGlobal('document', {
      cookie: '',
    });
    Object.defineProperty(globalThis.document, 'cookie', {
      get: () => '',
      set: (v: string) => {
        writes.push(v);
      },
      configurable: true,
    });
    vi.stubGlobal('window', { location: { pathname: '/pos', hostname: 'localhost' } });

    setAuthCookies('tok-offline', 'BRANCH_MANAGER');
    expect(writes.every((w) => w.includes('max-age=2592000'))).toBe(true);

    clearAuthCookies();
    expect(writes.some((w) => w.includes('max-age=0'))).toBe(true);
  });

  it('verifies sw.js blocks redirect-to-login poisoning and excludes _rsc requests from page cache', () => {
    const swPath = path.resolve(process.cwd(), 'public/sw.js');
    const swSource = fs.readFileSync(swPath, 'utf8');

    expect(swSource).toContain("redirect: 'manual'");
    expect(swSource).toContain('!networkResponse.redirected');
    expect(swSource).toContain("!finalPath.startsWith('/login')");
    expect(swSource).toContain("url.searchParams.has('_rsc')");
    expect(swSource).toContain('CACHE_POS_SHELL');
  });
});

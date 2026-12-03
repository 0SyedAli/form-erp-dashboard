import {
  Brand,
  Category,
  MattressSize,
  MattressThickness,
  ProductLine,
  CatalogueProduct,
  ProductVariant,
  InventoryBalance,
  Customer,
  Branch,
  Invoice,
} from '@/types';
import { POSCheckoutInput } from '@/store/services/posApi';

export interface POSMasterSnapshot {
  brands: Brand[];
  categories: Category[];
  sizes: MattressSize[];
  thicknesses: MattressThickness[];
  productLines?: ProductLine[];
  products: CatalogueProduct[];
  variants: ProductVariant[];
  inventoryBalances: InventoryBalance[];
  customers?: Customer[];
  activeBranch?: Branch | null;
  branches?: Branch[];
  lastUpdated: string;
}

export interface SaveMasterSnapshotOptions {
  /** Only overwrite stored customers if explicitly authoritative (e.g., settled online fetch) */
  authoritativeCustomers?: boolean;
  /** Only overwrite stored branches if explicitly authoritative */
  authoritativeBranches?: boolean;
}

export interface OfflineSaleRecord {
  id: string;
  idempotencyKey: string;
  checkoutPayload: POSCheckoutInput;
  invoice: Invoice;
  status: 'PENDING' | 'SYNCING' | 'SYNCED' | 'FAILED';
  retryCount: number;
  createdAt: string;
  errorMessage?: string;
}

export interface OfflineCustomerRecord {
  id: string;
  tempId: string;
  customerData: Partial<Customer>;
  status: 'PENDING' | 'SYNCING' | 'SYNCED' | 'FAILED';
  createdAt: string;
  errorMessage?: string;
}

const DB_NAME = 'foam_shop_pos_offline_db';
const DB_VERSION = 2;
const STORE_MASTER = 'master_data';
const STORE_SALES = 'pending_sales';
const STORE_CUSTOMERS = 'pending_customers';

const KEY_LEGACY_SNAPSHOT = 'snapshot';
const KEY_CATALOGUE = 'catalogue';
const KEY_INVENTORY = 'inventoryBalances';
const KEY_CUSTOMERS = 'customers';
const KEY_BRANCHES = 'branches';
const KEY_ACTIVE_BRANCH = 'activeBranch';
const KEY_META = 'meta';

interface POSCataloguePartition {
  brands: Brand[];
  categories: Category[];
  sizes: MattressSize[];
  thicknesses: MattressThickness[];
  productLines: ProductLine[];
  products: CatalogueProduct[];
  variants: ProductVariant[];
}

interface POSMetaPartition {
  lastUpdated: string;
}

let cachedDbPromise: Promise<IDBDatabase> | null = null;

function isIndexedDBAvailable(): boolean {
  return typeof window !== 'undefined' && 'indexedDB' in window;
}

/**
 * Resets and closes the cached IndexedDB connection cleanly.
 * Important for Logout/Clear Site Data and database version changes.
 */
export async function closeOfflineDBConnection(): Promise<void> {
  const existing = cachedDbPromise;
  cachedDbPromise = null;
  if (!existing) return;
  try {
    const db = await existing;
    db.close();
  } catch {
    // ignore errors from an already-failed open attempt
  }
}

function openDB(): Promise<IDBDatabase> {
  if (!isIndexedDBAvailable()) {
    return Promise.reject(new Error('IndexedDB is not supported in this browser.'));
  }

  if (cachedDbPromise) {
    return cachedDbPromise;
  }

  cachedDbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const request = window.indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = (event.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains(STORE_MASTER)) {
        db.createObjectStore(STORE_MASTER);
      }
      if (!db.objectStoreNames.contains(STORE_SALES)) {
        db.createObjectStore(STORE_SALES, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_CUSTOMERS)) {
        db.createObjectStore(STORE_CUSTOMERS, { keyPath: 'tempId' });
      }
    };

    request.onsuccess = () => {
      const db = request.result;
      // Release lock immediately if another tab upgrades or clearAllSiteData() deletes DB
      db.onversionchange = () => {
        db.close();
        cachedDbPromise = null;
      };
      db.onclose = () => {
        cachedDbPromise = null;
      };
      resolve(db);
    };

    request.onerror = () => {
      cachedDbPromise = null;
      reject(request.error);
    };

    request.onblocked = () => {
      cachedDbPromise = null;
    };
  });

  return cachedDbPromise;
}

function requestToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
  });
}

function getLocalStorageJson<T>(key: string): T | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function setLocalStorageJson(key: string, value: unknown): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}

// ---------------------------------------------------------------------------
// Master Data Snapshot Operations (Modular + Non-Clobbering)
// ---------------------------------------------------------------------------

export async function saveMasterSnapshot(
  snapshot: POSMasterSnapshot,
  options: SaveMasterSnapshotOptions = {}
): Promise<void> {
  try {
    const db = await openDB();
    const tx = db.transaction(STORE_MASTER, 'readwrite');
    const store = tx.objectStore(STORE_MASTER);

    // Preserve existing customers/branches/productLines if the caller doesn't have authoritative data yet
    const [existingLegacy, existingCat, existingCust, existingBranches, existingInv] = await Promise.all([
      requestToPromise(store.get(KEY_LEGACY_SNAPSHOT)) as Promise<POSMasterSnapshot | undefined>,
      requestToPromise(store.get(KEY_CATALOGUE)) as Promise<POSCataloguePartition | undefined>,
      requestToPromise(store.get(KEY_CUSTOMERS)) as Promise<Customer[] | undefined>,
      requestToPromise(store.get(KEY_BRANCHES)) as Promise<Branch[] | undefined>,
      requestToPromise(store.get(KEY_INVENTORY)) as Promise<InventoryBalance[] | undefined>,
    ]);

    const prevCustomers = existingCust ?? existingLegacy?.customers ?? [];
    const prevBranches = existingBranches ?? existingLegacy?.branches ?? [];
    const prevProductLines = existingCat?.productLines ?? existingLegacy?.productLines ?? [];
    const prevBalances = existingInv ?? existingLegacy?.inventoryBalances ?? [];

    const nextProductLines =
      snapshot.productLines && snapshot.productLines.length > 0 ? snapshot.productLines : prevProductLines;

    const cataloguePartition: POSCataloguePartition = {
      brands: snapshot.brands,
      categories: snapshot.categories,
      sizes: snapshot.sizes,
      thicknesses: snapshot.thicknesses,
      productLines: nextProductLines,
      products: snapshot.products,
      variants: snapshot.variants,
    };

    const nextBalances =
      snapshot.inventoryBalances && snapshot.inventoryBalances.length > 0
        ? snapshot.inventoryBalances
        : prevBalances;

    const nextCustomers =
      options.authoritativeCustomers || (snapshot.customers && snapshot.customers.length > 0)
        ? (snapshot.customers ?? [])
        : prevCustomers;

    const nextBranches =
      options.authoritativeBranches || (snapshot.branches && snapshot.branches.length > 0)
        ? (snapshot.branches ?? [])
        : prevBranches;

    store.put(cataloguePartition, KEY_CATALOGUE);
    store.put(nextBalances, KEY_INVENTORY);
    store.put(nextCustomers, KEY_CUSTOMERS);
    store.put(nextBranches, KEY_BRANCHES);
    if (snapshot.activeBranch !== undefined) {
      store.put(snapshot.activeBranch, KEY_ACTIVE_BRANCH);
    }
    store.put({ lastUpdated: snapshot.lastUpdated } satisfies POSMetaPartition, KEY_META);

    await transactionDone(tx);
  } catch {
    // Fallback to localStorage if IndexedDB fails
    const existing = getLocalStorageJson<POSMasterSnapshot>('pos_master_snapshot');
    const merged: POSMasterSnapshot = {
      ...snapshot,
      productLines:
        snapshot.productLines && snapshot.productLines.length > 0
          ? snapshot.productLines
          : existing?.productLines ?? [],
      inventoryBalances:
        snapshot.inventoryBalances.length > 0
          ? snapshot.inventoryBalances
          : existing?.inventoryBalances ?? [],
      customers:
        options.authoritativeCustomers || (snapshot.customers && snapshot.customers.length > 0)
          ? snapshot.customers ?? []
          : existing?.customers ?? [],
      branches:
        options.authoritativeBranches || (snapshot.branches && snapshot.branches.length > 0)
          ? snapshot.branches ?? []
          : existing?.branches ?? [],
      activeBranch: snapshot.activeBranch ?? existing?.activeBranch ?? null,
    };
    setLocalStorageJson('pos_master_snapshot', merged);
  }
}

export async function saveOfflineCustomersSnapshot(customers: Customer[]): Promise<void> {
  try {
    const db = await openDB();
    const tx = db.transaction(STORE_MASTER, 'readwrite');
    tx.objectStore(STORE_MASTER).put(customers, KEY_CUSTOMERS);
    await transactionDone(tx);
  } catch {
    const existing = getLocalStorageJson<POSMasterSnapshot>('pos_master_snapshot');
    if (existing) {
      setLocalStorageJson('pos_master_snapshot', { ...existing, customers });
    }
  }
}

export async function saveOfflineBranchesSnapshot(
  branches: Branch[],
  activeBranch?: Branch | null
): Promise<void> {
  try {
    const db = await openDB();
    const tx = db.transaction(STORE_MASTER, 'readwrite');
    const store = tx.objectStore(STORE_MASTER);
    store.put(branches, KEY_BRANCHES);
    if (activeBranch !== undefined) {
      store.put(activeBranch, KEY_ACTIVE_BRANCH);
    }
    await transactionDone(tx);
  } catch {
    const existing = getLocalStorageJson<POSMasterSnapshot>('pos_master_snapshot');
    if (existing) {
      setLocalStorageJson('pos_master_snapshot', {
        ...existing,
        branches,
        activeBranch: activeBranch !== undefined ? activeBranch : existing.activeBranch,
      });
    }
  }
}

/**
 * Decrements saved inventory balances immediately after an offline sale
 * so a laptop shutdown + offline reopen reflects updated stock counts.
 */
export async function applyOfflineStockDeductions(
  items: ReadonlyArray<{ variantId: string; quantity: number }>,
  branchId: string
): Promise<void> {
  if (!items.length || !branchId) return;
  try {
    const db = await openDB();
    const tx = db.transaction(STORE_MASTER, 'readwrite');
    const store = tx.objectStore(STORE_MASTER);
    const balances =
      ((await requestToPromise(store.get(KEY_INVENTORY))) as InventoryBalance[] | undefined) ||
      ((await requestToPromise(store.get(KEY_LEGACY_SNAPSHOT))) as POSMasterSnapshot | undefined)
        ?.inventoryBalances;

    if (!balances || balances.length === 0) return;

    const deductionByVariant = new Map<string, number>();
    for (const item of items) {
      deductionByVariant.set(
        item.variantId,
        (deductionByVariant.get(item.variantId) || 0) + item.quantity
      );
    }

    const updated = balances.map((balance) => {
      if (String(balance.branchId) !== String(branchId)) return balance;
      const qtyToDeduct = deductionByVariant.get(String(balance.variantId));
      if (!qtyToDeduct) return balance;
      const nextAvailable = Math.max(0, (balance.available ?? 0) - qtyToDeduct);
      const nextOnHand = Math.max(0, (balance.onHand ?? nextAvailable) - qtyToDeduct);
      return {
        ...balance,
        available: nextAvailable,
        onHand: nextOnHand,
      };
    });

    store.put(updated, KEY_INVENTORY);
    await transactionDone(tx);
  } catch {
    const existing = getLocalStorageJson<POSMasterSnapshot>('pos_master_snapshot');
    if (!existing?.inventoryBalances?.length) return;
    const deductionByVariant = new Map<string, number>();
    for (const item of items) {
      deductionByVariant.set(
        item.variantId,
        (deductionByVariant.get(item.variantId) || 0) + item.quantity
      );
    }
    const updated = existing.inventoryBalances.map((balance) => {
      if (String(balance.branchId) !== String(branchId)) return balance;
      const qtyToDeduct = deductionByVariant.get(String(balance.variantId));
      if (!qtyToDeduct) return balance;
      return {
        ...balance,
        available: Math.max(0, (balance.available ?? 0) - qtyToDeduct),
        onHand: Math.max(0, (balance.onHand ?? 0) - qtyToDeduct),
      };
    });
    setLocalStorageJson('pos_master_snapshot', { ...existing, inventoryBalances: updated });
  }
}

export async function getMasterSnapshot(): Promise<POSMasterSnapshot | null> {
  try {
    const db = await openDB();
    const tx = db.transaction(STORE_MASTER, 'readonly');
    const store = tx.objectStore(STORE_MASTER);

    const [catalogue, inventoryBalances, customers, branches, activeBranch, meta, legacy] =
      await Promise.all([
        requestToPromise(store.get(KEY_CATALOGUE)) as Promise<POSCataloguePartition | undefined>,
        requestToPromise(store.get(KEY_INVENTORY)) as Promise<InventoryBalance[] | undefined>,
        requestToPromise(store.get(KEY_CUSTOMERS)) as Promise<Customer[] | undefined>,
        requestToPromise(store.get(KEY_BRANCHES)) as Promise<Branch[] | undefined>,
        requestToPromise(store.get(KEY_ACTIVE_BRANCH)) as Promise<Branch | null | undefined>,
        requestToPromise(store.get(KEY_META)) as Promise<POSMetaPartition | undefined>,
        requestToPromise(store.get(KEY_LEGACY_SNAPSHOT)) as Promise<POSMasterSnapshot | undefined>,
      ]);

    if (catalogue) {
      return {
        brands: catalogue.brands || [],
        categories: catalogue.categories || [],
        sizes: catalogue.sizes || [],
        thicknesses: catalogue.thicknesses || [],
        productLines: catalogue.productLines || legacy?.productLines || [],
        products: catalogue.products || [],
        variants: catalogue.variants || [],
        inventoryBalances: inventoryBalances || legacy?.inventoryBalances || [],
        customers: customers || legacy?.customers || [],
        branches: branches || legacy?.branches || [],
        activeBranch: activeBranch !== undefined ? activeBranch : legacy?.activeBranch ?? null,
        lastUpdated: meta?.lastUpdated || legacy?.lastUpdated || new Date().toISOString(),
      };
    }

    if (legacy) {
      return legacy;
    }

    // Also recover if customers or branches were cached independently or fallback exists
    return getLocalStorageJson<POSMasterSnapshot>('pos_master_snapshot');
  } catch {
    return getLocalStorageJson<POSMasterSnapshot>('pos_master_snapshot');
  }
}

// ---------------------------------------------------------------------------
// Offline Sales Queue Operations
// ---------------------------------------------------------------------------

export async function queueOfflineSale(record: OfflineSaleRecord): Promise<void> {
  try {
    const db = await openDB();
    const tx = db.transaction(STORE_SALES, 'readwrite');
    tx.objectStore(STORE_SALES).put(record);
    await transactionDone(tx);
  } catch {
    try {
      const list = getLocalStorageJson<OfflineSaleRecord[]>('pos_offline_sales') || [];
      const idx = list.findIndex((s) => s.id === record.id);
      if (idx >= 0) {
        list[idx] = record;
      } else {
        list.push(record);
      }
      localStorage.setItem('pos_offline_sales', JSON.stringify(list));
    } catch (storageErr: unknown) {
      const msg =
        storageErr instanceof Error
          ? storageErr.message
          : 'Storage quota exceeded or unavailable';
      throw new Error(`Local storage save failed: ${msg}`);
    }
  }
}

export async function getPendingSales(): Promise<OfflineSaleRecord[]> {
  try {
    const db = await openDB();
    const tx = db.transaction(STORE_SALES, 'readonly');
    const result = (await requestToPromise(tx.objectStore(STORE_SALES).getAll())) as
      | OfflineSaleRecord[]
      | undefined;
    return result || [];
  } catch {
    return getLocalStorageJson<OfflineSaleRecord[]>('pos_offline_sales') || [];
  }
}

export async function removePendingSale(id: string): Promise<void> {
  try {
    const db = await openDB();
    const tx = db.transaction(STORE_SALES, 'readwrite');
    tx.objectStore(STORE_SALES).delete(id);
    await transactionDone(tx);
  } catch {
    const list = getLocalStorageJson<OfflineSaleRecord[]>('pos_offline_sales') || [];
    setLocalStorageJson(
      'pos_offline_sales',
      list.filter((s) => s.id !== id)
    );
  }
}

export async function updatePendingSale(record: OfflineSaleRecord): Promise<void> {
  try {
    const db = await openDB();
    const tx = db.transaction(STORE_SALES, 'readwrite');
    tx.objectStore(STORE_SALES).put(record);
    await transactionDone(tx);
  } catch {
    const list = getLocalStorageJson<OfflineSaleRecord[]>('pos_offline_sales') || [];
    const idx = list.findIndex((s) => s.id === record.id);
    if (idx >= 0) {
      list[idx] = record;
    } else {
      list.push(record);
    }
    setLocalStorageJson('pos_offline_sales', list);
  }
}

// ---------------------------------------------------------------------------
// Offline Customers Queue Operations
// ---------------------------------------------------------------------------

export async function queueOfflineCustomer(record: OfflineCustomerRecord): Promise<void> {
  try {
    const db = await openDB();
    const tx = db.transaction(STORE_CUSTOMERS, 'readwrite');
    tx.objectStore(STORE_CUSTOMERS).put(record);
    await transactionDone(tx);
  } catch {
    const list = getLocalStorageJson<OfflineCustomerRecord[]>('pos_offline_customers') || [];
    const idx = list.findIndex((c) => c.tempId === record.tempId);
    if (idx >= 0) {
      list[idx] = record;
    } else {
      list.push(record);
    }
    setLocalStorageJson('pos_offline_customers', list);
  }
}

export async function getPendingCustomers(): Promise<OfflineCustomerRecord[]> {
  try {
    const db = await openDB();
    const tx = db.transaction(STORE_CUSTOMERS, 'readonly');
    const result = (await requestToPromise(tx.objectStore(STORE_CUSTOMERS).getAll())) as
      | OfflineCustomerRecord[]
      | undefined;
    return result || [];
  } catch {
    return getLocalStorageJson<OfflineCustomerRecord[]>('pos_offline_customers') || [];
  }
}

export async function removePendingCustomer(tempId: string): Promise<void> {
  try {
    const db = await openDB();
    const tx = db.transaction(STORE_CUSTOMERS, 'readwrite');
    tx.objectStore(STORE_CUSTOMERS).delete(tempId);
    await transactionDone(tx);
  } catch {
    const list = getLocalStorageJson<OfflineCustomerRecord[]>('pos_offline_customers') || [];
    setLocalStorageJson(
      'pos_offline_customers',
      list.filter((c) => c.tempId !== tempId)
    );
  }
}

export async function updatePendingCustomer(record: OfflineCustomerRecord): Promise<void> {
  try {
    const db = await openDB();
    const tx = db.transaction(STORE_CUSTOMERS, 'readwrite');
    tx.objectStore(STORE_CUSTOMERS).put(record);
    await transactionDone(tx);
  } catch {
    const list = getLocalStorageJson<OfflineCustomerRecord[]>('pos_offline_customers') || [];
    const idx = list.findIndex((c) => c.tempId === record.tempId);
    if (idx >= 0) {
      list[idx] = record;
    } else {
      list.push(record);
    }
    setLocalStorageJson('pos_offline_customers', list);
  }
}

import {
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
import { OfflineSaleRecord, POSMasterSnapshot } from '@/lib/offline/posOfflineDb';

export type RawRecord = Record<string, unknown>;

const DEFAULT_FALLBACK_BRANCH: Branch = {
  id: '6af61ab1d8d8f3cefda444c0',
  name: 'Molty Store Korangi 2-1/2',
  code: 'SHOP-SHOP212',
  shopNumber: 'Shop#2 1/2',
  type: 'RETAIL_STORE',
  city: 'Karachi',
  address: 'Commercial Market',
  phone: '03312625786',
  isActive: true,
};

function getRefId(val: unknown): string {
  if (!val) return '';
  if (typeof val === 'string' || typeof val === 'number') return String(val);
  if (typeof val === 'object') {
    const obj = val as RawRecord;
    return String(obj._id || obj.id || '');
  }
  return '';
}

export function resolvePOSBranches(params: {
  bootstrapBranches?: RawRecord[];
  backendBranches?: RawRecord[];
  demoBranches?: RawRecord[];
  offlineSnapshot?: POSMasterSnapshot | null;
  currentUser?: User | null;
}): Branch[] {
  const {
    bootstrapBranches = [],
    backendBranches = [],
    demoBranches = [],
    offlineSnapshot,
    currentUser,
  } = params;

  const offlineList: RawRecord[] =
    offlineSnapshot?.branches && offlineSnapshot.branches.length > 0
      ? (offlineSnapshot.branches as unknown as RawRecord[])
      : offlineSnapshot?.activeBranch
        ? ([offlineSnapshot.activeBranch] as unknown as RawRecord[])
        : [];

  const rawList =
    bootstrapBranches.length > 0
      ? bootstrapBranches
      : backendBranches.length > 0
        ? backendBranches
        : offlineList.length > 0
          ? offlineList
          : demoBranches;

  const normalized = (rawList || []).map((b) => ({
    ...b,
    id: String(b.id || b._id || ''),
  })) as unknown as Branch[];

  if (normalized.length > 0) {
    return normalized;
  }

  const userBranch = (currentUser as (User & { branch?: Partial<Branch> }) | null)?.branch;
  const userBranchId = currentUser?.assignedBranchId || currentUser?.branchId || userBranch?.id;
  if (userBranchId || userBranch) {
    return [
      {
        ...DEFAULT_FALLBACK_BRANCH,
        id: String(userBranchId || DEFAULT_FALLBACK_BRANCH.id),
        name: userBranch?.name || DEFAULT_FALLBACK_BRANCH.name,
        code: userBranch?.code || DEFAULT_FALLBACK_BRANCH.code,
        shopNumber: userBranch?.shopNumber || DEFAULT_FALLBACK_BRANCH.shopNumber,
        type: (userBranch?.type as Branch['type']) || DEFAULT_FALLBACK_BRANCH.type,
        city: userBranch?.city || DEFAULT_FALLBACK_BRANCH.city,
        address: userBranch?.address || DEFAULT_FALLBACK_BRANCH.address,
        phone: userBranch?.phone || DEFAULT_FALLBACK_BRANCH.phone,
      },
    ];
  }

  return [DEFAULT_FALLBACK_BRANCH];
}

export function resolveActiveBranch(params: {
  branches: Branch[];
  currentUser?: User | null;
  posSettings?: { selectedBranchId?: string; branchId?: string } | null;
  isSuperAdmin: boolean;
  selectedStockBranchId: string | null;
  offlineActiveBranch?: Branch | null;
}): Branch | null {
  const {
    branches,
    currentUser,
    posSettings,
    isSuperAdmin,
    selectedStockBranchId,
    offlineActiveBranch,
  } = params;

  const findBranch = (targetId?: string | null): Branch | undefined => {
    if (!targetId) return undefined;
    const normalizedTarget = String(targetId).toLowerCase();
    return branches.find((b) => {
      const bAny = b as Branch & { _id?: string };
      return (
        String(b.id) === String(targetId) ||
        String(bAny._id || '') === String(targetId) ||
        String(b.code || '').toLowerCase() === normalizedTarget
      );
    });
  };

  const userBranchId = currentUser?.assignedBranchId || currentUser?.branchId;
  if (userBranchId && !isSuperAdmin) {
    const found = findBranch(userBranchId);
    if (found) return found;
  }

  if (isSuperAdmin && (posSettings?.selectedBranchId || posSettings?.branchId)) {
    const found = findBranch(posSettings.selectedBranchId || posSettings.branchId);
    if (found) return found;
  }

  if (isSuperAdmin && selectedStockBranchId) {
    const found = findBranch(selectedStockBranchId);
    if (found) return found;
  }

  if (offlineActiveBranch?.id) {
    const found = findBranch(offlineActiveBranch.id);
    if (found) return found;
  }

  if (userBranchId) {
    const found = findBranch(userBranchId);
    if (found) return found;
  }

  return branches[0] || offlineActiveBranch || null;
}

export function normalizeCustomersList(list: RawRecord[]): Customer[] {
  return (list || []).map((c) => {
    const id = String(c.id || c._id || '');
    return {
      ...c,
      id,
      _id: id,
      currentOutstanding: Number(c.currentOutstanding ?? c.outstandingBalance ?? 0),
      creditLimit: Number(c.creditLimit || 0),
    } as unknown as Customer;
  });
}

export function mergeCustomersWithPending(params: {
  isBackendMode: boolean;
  backendCustomers?: RawRecord[];
  bootstrapCustomers?: RawRecord[];
  offlineCustomers?: Customer[];
  pendingCustomers?: Customer[];
  demoCustomers?: Customer[];
}): Customer[] {
  const {
    isBackendMode,
    backendCustomers = [],
    bootstrapCustomers = [],
    offlineCustomers = [],
    pendingCustomers = [],
    demoCustomers = [],
  } = params;

  let baseList: RawRecord[] = [];
  if (isBackendMode) {
    if (Array.isArray(backendCustomers) && backendCustomers.length > 0) {
      baseList = backendCustomers;
    } else if (Array.isArray(bootstrapCustomers) && bootstrapCustomers.length > 0) {
      baseList = bootstrapCustomers;
    } else if (Array.isArray(offlineCustomers) && offlineCustomers.length > 0) {
      baseList = offlineCustomers as unknown as RawRecord[];
    }
  } else {
    baseList = (
      demoCustomers.length > 0 ? demoCustomers : offlineCustomers
    ) as unknown as RawRecord[];
  }

  const deduped = new Map<string, RawRecord>();
  for (const pc of pendingCustomers) {
    const raw = pc as unknown as RawRecord;
    const id = String(raw.id || raw._id || '');
    if (id) deduped.set(id, raw);
  }
  for (const bc of baseList) {
    const id = String(bc.id || bc._id || '');
    if (id && !deduped.has(id)) {
      deduped.set(id, bc);
    }
  }

  return normalizeCustomersList(Array.from(deduped.values()));
}

export function buildProductLineMaps(productLines: ProductLine[] | RawRecord[]) {
  const productLineMap = new Map<string, ProductLine>();
  const productLineMapByCompound = new Map<string, ProductLine>();

  for (const raw of productLines || []) {
    const pl = raw as unknown as RawRecord;
    const id = String(pl.id || pl._id || '');
    const normalized = { ...pl, id } as unknown as ProductLine;
    if (id) productLineMap.set(id, normalized);

    const brandId = getRefId(pl.brandId);
    const categoryId = getRefId(pl.categoryId);
    const name = String(pl.name || '').trim().toLowerCase();
    if (brandId && categoryId && name) {
      productLineMapByCompound.set(`${brandId}_${categoryId}_${name}`, normalized);
    }
  }

  return { productLineMap, productLineMapByCompound };
}

export function normalizeBrandsList(list: RawRecord[]): Brand[] {
  return (list || []).map((b) => ({
    ...b,
    id: String(b.id || b._id || ''),
    status: (b.status as Brand['status']) || 'ACTIVE',
  })) as unknown as Brand[];
}

export function normalizeCategoriesList(list: RawRecord[]): Category[] {
  return (list || []).map((c) => ({
    ...c,
    id: String(c.id || c._id || ''),
    brandId: getRefId(c.brandId) || getRefId(c.brand),
    status: (c.status as Category['status']) || 'ACTIVE',
  })) as unknown as Category[];
}

export function normalizeSizesList(list: RawRecord[]): MattressSize[] {
  return (list || []).map((s) => ({
    ...s,
    id: String(s.id || s._id || ''),
    status: (s.status as MattressSize['status']) || 'ACTIVE',
  })) as unknown as MattressSize[];
}

export function normalizeThicknessesList(list: RawRecord[]): MattressThickness[] {
  return (list || []).map((t) => ({
    ...t,
    id: String(t.id || t._id || ''),
    value: Number(t.value || 0),
    status: (t.status as MattressThickness['status']) || 'ACTIVE',
  })) as unknown as MattressThickness[];
}

export function normalizeInventoryBalancesList(list: RawRecord[]): InventoryBalance[] {
  return (list || []).map((b) => {
    const variantObj =
      b.variant && typeof b.variant === 'object' ? (b.variant as RawRecord) : undefined;
    const variantProd =
      variantObj?.productId && typeof variantObj.productId === 'object'
        ? (variantObj.productId as RawRecord)
        : undefined;
    const variantSize =
      variantObj?.sizeId && typeof variantObj.sizeId === 'object'
        ? (variantObj.sizeId as RawRecord)
        : undefined;
    const variantThick =
      variantObj?.thicknessId && typeof variantObj.thicknessId === 'object'
        ? (variantObj.thicknessId as RawRecord)
        : undefined;

    const rawAvail =
      b.available !== undefined && b.available !== null
        ? Number(b.available)
        : Number(b.onHand || 0);
    const av = Math.max(0, rawAvail);

    return {
      id: String(b.id || b._id || ''),
      sku: String(b.sku || ''),
      branchId: getRefId(b.branchId),
      stockLocationId: getRefId(b.stockLocationId) || 'LOC-FLOOR',
      productId: getRefId(variantObj?.productId) || String(b.productId || ''),
      variantId: getRefId(b.variantId) || getRefId(b.variant) || String(b.sku || ''),
      productName: String(variantProd?.name || b.productName || ''),
      brandName: String(
        (variantProd?.brandId as RawRecord | undefined)?.name || b.brandName || ''
      ),
      categoryName: String(
        (variantProd?.categoryId as RawRecord | undefined)?.name || b.categoryName || ''
      ),
      sizeLabel: String(variantSize?.displayLabel || b.sizeLabel || ''),
      thicknessInches: Number(variantThick?.value || b.thicknessInches || 0),
      onHand: Math.max(0, Number(b.onHand || 0)),
      reserved: Number(b.reserved || 0),
      available: av,
      reorderLevel: Number(b.reorderLevel || 5),
      stockStatus: av > 0 ? 'IN_STOCK' : 'OUT_OF_STOCK',
      updatedAt: String(b.updatedAt || ''),
    } as InventoryBalance;
  });
}

export function mergeCatalogueProducts(params: {
  hasBootstrapData: boolean;
  bootstrapProducts?: RawRecord[];
  outOfStockProducts?: RawRecord[];
  offlineProducts?: CatalogueProduct[];
  demoProducts?: CatalogueProduct[];
  categoryMap: ReadonlyMap<string, Category>;
  brandMap: ReadonlyMap<string, Brand>;
  productLineMap: ReadonlyMap<string, ProductLine>;
  productLineMapByCompound: ReadonlyMap<string, ProductLine>;
}): CatalogueProduct[] {
  const {
    hasBootstrapData,
    bootstrapProducts = [],
    outOfStockProducts = [],
    offlineProducts = [],
    demoProducts = [],
    categoryMap,
    brandMap,
    productLineMap,
    productLineMapByCompound,
  } = params;

  let list: RawRecord[] = [];
  if (hasBootstrapData) {
    const seen = new Set<string>();
    const merged: RawRecord[] = [];
    for (const p of [...bootstrapProducts, ...outOfStockProducts]) {
      const id = String(p.id || p._id || '');
      if (id && !seen.has(id)) {
        seen.add(id);
        merged.push(p);
      }
    }
    list = merged;
  } else if (offlineProducts.length > 0) {
    list = offlineProducts as unknown as RawRecord[];
  } else {
    list = demoProducts as unknown as RawRecord[];
  }

  return list.map((p) => {
    const plId = getRefId(p.productLineId) || getRefId(p.productLine);
    const brandId = getRefId(p.brandId) || getRefId(p.brand);
    const categoryId = getRefId(p.categoryId) || getRefId(p.category);
    const prodName = String(p.name || '').trim().toLowerCase();
    const compoundKey = `${brandId}_${categoryId}_${prodName}`;

    const plObj =
      (p.productLineId && typeof p.productLineId === 'object'
        ? (p.productLineId as unknown as ProductLine)
        : null) ||
      productLineMap.get(plId) ||
      productLineMapByCompound.get(compoundKey);

    const pLineAny =
      p.productLine && typeof p.productLine === 'object'
        ? (p.productLine as RawRecord)
        : undefined;
    const lineImg = String(
      (plObj as (ProductLine & { imageUrl?: string }) | undefined)?.imageUrl ||
        pLineAny?.imageUrl ||
        ''
    );

    const catObj = categoryMap.get(categoryId);
    const brandObj = brandMap.get(brandId);

    return {
      ...p,
      id: String(p.id || p._id || ''),
      brandId,
      categoryId,
      category: catObj || p.category,
      brand: brandObj || p.brand,
      productLineId:
        plId ||
        String(
          (plObj as (ProductLine & { _id?: string }) | undefined)?.id ||
            (plObj as (ProductLine & { _id?: string }) | undefined)?._id ||
            ''
        ),
      productLine: plObj || p.productLine,
      productLineName: String(
        p.productLineName || plObj?.name || pLineAny?.name || ''
      ),
      imageUrl: String(p.imageUrl || lineImg || '/assets/mattress/foam1.png'),
      code: String(
        p.code ||
          `${brandObj?.code || 'MF'}-${catObj?.code || 'CAT'}`.toUpperCase()
      ),
      name: String(p.name || 'Unnamed Product'),
      posDisplayName: String(
        p.posDisplayName ||
          (plObj as (ProductLine & { posDisplayName?: string }) | undefined)?.posDisplayName ||
          ''
      ),
      status: String(p.status || 'ACTIVE'),
    } as unknown as CatalogueProduct;
  });
}

export function mergeProductVariants(params: {
  hasBootstrapData: boolean;
  bootstrapVariants?: RawRecord[];
  outOfStockVariants?: RawRecord[];
  offlineVariants?: ProductVariant[];
  demoVariants?: ProductVariant[];
}): ProductVariant[] {
  const {
    hasBootstrapData,
    bootstrapVariants = [],
    outOfStockVariants = [],
    offlineVariants = [],
    demoVariants = [],
  } = params;

  let list: RawRecord[] = [];
  if (hasBootstrapData) {
    const seen = new Set<string>();
    const merged: RawRecord[] = [];
    for (const v of [...bootstrapVariants, ...outOfStockVariants]) {
      const id = String(v.id || v._id || '');
      if (id && !seen.has(id)) {
        seen.add(id);
        merged.push(v);
      }
    }
    list = merged;
  } else if (offlineVariants.length > 0) {
    list = offlineVariants as unknown as RawRecord[];
  } else {
    list = demoVariants as unknown as RawRecord[];
  }

  return list.map((v) => {
    const retPrice = Number(v.retailPrice || v.walkInPrice || 0);
    return {
      ...v,
      id: String(v.id || v._id || ''),
      sku: String(v.sku || ''),
      posDisplayName: String(v.posDisplayName || ''),
      productId: getRefId(v.productId) || getRefId(v.product),
      brandId: getRefId(v.brandId) || getRefId(v.brand),
      categoryId: getRefId(v.categoryId) || getRefId(v.category),
      sizeId: getRefId(v.sizeId) || getRefId(v.size),
      thicknessId: getRefId(v.thicknessId) || getRefId(v.thickness),
      retailPrice: retPrice,
      walkInPrice: Number(v.walkInPrice || retPrice),
      wholesalePrice: Number(v.wholesalePrice || 0),
      distributorPrice: Number(v.distributorPrice || 0),
      stock: Number(v.stock ?? v.onHand ?? 0),
      status: String(v.status || 'ACTIVE'),
    } as unknown as ProductVariant;
  });
}

export function shouldPersistMasterSnapshot(params: {
  isBackendMode: boolean;
  isOnline: boolean;
  hasBootstrapData: boolean;
  brandsCount: number;
  productsCount: number;
}): boolean {
  const { isBackendMode, isOnline, hasBootstrapData, brandsCount, productsCount } = params;
  if (!isOnline || brandsCount <= 0 || productsCount <= 0) return false;
  if (isBackendMode && !hasBootstrapData) return false;
  return true;
}

export function computePendingQuantities(
  pendingSales: ReadonlyArray<OfflineSaleRecord>,
  effectiveStockBranchId?: string
): Map<string, number> {
  const quantities = new Map<string, number>();
  for (const { checkoutPayload } of pendingSales) {
    const branchId = checkoutPayload.sourceBranchId || checkoutPayload.branchId;
    if (effectiveStockBranchId && branchId !== effectiveStockBranchId) continue;
    for (const { sku, quantity } of checkoutPayload.items) {
      quantities.set(sku, (quantities.get(sku) || 0) + quantity);
    }
  }
  return quantities;
}

export function computeBranchBalances(params: {
  inventoryBalances: InventoryBalance[];
  effectiveStockBranchId?: string;
  pendingQuantities: ReadonlyMap<string, number>;
}): InventoryBalance[] {
  const { inventoryBalances, effectiveStockBranchId, pendingQuantities } = params;
  const scoped = effectiveStockBranchId
    ? inventoryBalances.filter((b) => String(b.branchId) === String(effectiveStockBranchId))
    : inventoryBalances;

  if (pendingQuantities.size === 0) return scoped;

  return scoped.map((balance) => {
    const pending = pendingQuantities.get(balance.sku) || 0;
    if (!pending) return balance;
    return {
      ...balance,
      onHand: Math.max(0, balance.onHand - pending),
      available: Math.max(0, (balance.available ?? balance.onHand) - pending),
    };
  });
}

export function computeBranchProductIds(params: {
  branchBalances: InventoryBalance[];
  variantById: ReadonlyMap<string, ProductVariant>;
  variantBySku: ReadonlyMap<string, ProductVariant>;
  products: CatalogueProduct[];
  effectiveStockBranchId?: string;
}): Set<string> {
  const { branchBalances, variantById, variantBySku, products, effectiveStockBranchId } = params;
  const pIdSet = new Set<string>();

  for (let i = 0; i < branchBalances.length; i++) {
    const b = branchBalances[i];
    if (b.productId) pIdSet.add(String(b.productId));
    const v =
      (b.variantId ? variantById.get(String(b.variantId)) : undefined) ||
      (b.sku ? variantBySku.get(String(b.sku)) : undefined);
    if (v?.productId) pIdSet.add(String(v.productId));
  }

  for (let i = 0; i < products.length; i++) {
    const p = products[i] as CatalogueProduct & { branchId?: string };
    if (!p.branchId || !effectiveStockBranchId || String(p.branchId) === String(effectiveStockBranchId)) {
      pIdSet.add(String(p.id));
    }
  }

  if (pIdSet.size === 0) {
    for (const p of products) {
      pIdSet.add(String(p.id));
    }
  }

  return pIdSet;
}

export interface ProductPricingState {
  listPrice: number;
  purchasePct: number;
  purchasePrice: number;
  retailPct: number;
  retailPrice: number;
  wholesalePct: number;
  wholesalePrice: number;
  distributorPct: number;
  distributorPrice: number;
}

export const DEFAULT_PRODUCT_PRICING: ProductPricingState = {
  listPrice: 18000,
  purchasePct: 15,
  purchasePrice: 15300,
  retailPct: 20,
  retailPrice: 18360,
  wholesalePct: 10,
  wholesalePrice: 16200,
  distributorPct: 15,
  distributorPrice: 15300,
};

export function extractEntityId(val: unknown): string {
  if (!val) return '';
  if (typeof val === 'object') {
    const obj = val as { _id?: unknown; id?: unknown };
    if (obj._id) return String(obj._id);
    if (obj.id) return String(obj.id);
    return '';
  }
  return String(val);
}

export function recalcFromListPrice(prev: ProductPricingState, value: number): ProductPricingState {
  const lp = Math.max(0, Number.isFinite(value) ? value : 0);
  const purchasePrice = Math.round(lp * (1 - prev.purchasePct / 100));
  const retailPrice = Math.round(purchasePrice * (1 + prev.retailPct / 100));
  const wholesalePrice = Math.round(lp * (1 - prev.wholesalePct / 100));
  const distributorPrice = Math.round(lp * (1 - prev.distributorPct / 100));
  return {
    ...prev,
    listPrice: lp,
    purchasePrice,
    retailPrice,
    wholesalePrice,
    distributorPrice,
  };
}

export function recalcFromPurchasePct(prev: ProductPricingState, pct: number): ProductPricingState {
  const safePct = Number.isFinite(pct) ? pct : 0;
  const purchasePrice = Math.round(prev.listPrice * (1 - safePct / 100));
  const retailPrice = Math.round(purchasePrice * (1 + prev.retailPct / 100));
  return {
    ...prev,
    purchasePct: safePct,
    purchasePrice,
    retailPrice,
  };
}

export function recalcFromPurchasePrice(prev: ProductPricingState, val: number): ProductPricingState {
  const pp = Math.max(0, Number.isFinite(val) ? val : 0);
  const purchasePct = prev.listPrice > 0 ? Math.round(((prev.listPrice - pp) / prev.listPrice) * 100) : prev.purchasePct;
  const retailPrice = Math.round(pp * (1 + prev.retailPct / 100));
  return {
    ...prev,
    purchasePrice: pp,
    purchasePct,
    retailPrice,
  };
}

export function recalcFromRetailPct(prev: ProductPricingState, pct: number): ProductPricingState {
  const safePct = Number.isFinite(pct) ? pct : 0;
  return {
    ...prev,
    retailPct: safePct,
    retailPrice: Math.round(prev.purchasePrice * (1 + safePct / 100)),
  };
}

export function recalcFromRetailPrice(prev: ProductPricingState, val: number): ProductPricingState {
  const rp = Math.max(0, Number.isFinite(val) ? val : 0);
  const retailPct = prev.purchasePrice > 0 ? Math.round(((rp - prev.purchasePrice) / prev.purchasePrice) * 100) : prev.retailPct;
  return {
    ...prev,
    retailPrice: rp,
    retailPct,
  };
}

export function recalcFromWholesalePct(prev: ProductPricingState, pct: number): ProductPricingState {
  const safePct = Number.isFinite(pct) ? pct : 0;
  return {
    ...prev,
    wholesalePct: safePct,
    wholesalePrice: Math.round(prev.listPrice * (1 - safePct / 100)),
  };
}

export function recalcFromWholesalePrice(prev: ProductPricingState, val: number): ProductPricingState {
  const wp = Math.max(0, Number.isFinite(val) ? val : 0);
  const wholesalePct = prev.listPrice > 0 ? Math.round(((prev.listPrice - wp) / prev.listPrice) * 100) : prev.wholesalePct;
  return {
    ...prev,
    wholesalePrice: wp,
    wholesalePct,
  };
}

export function recalcFromDistributorPct(prev: ProductPricingState, pct: number): ProductPricingState {
  const safePct = Number.isFinite(pct) ? pct : 0;
  return {
    ...prev,
    distributorPct: safePct,
    distributorPrice: Math.round(prev.listPrice * (1 - safePct / 100)),
  };
}

export function recalcFromDistributorPrice(prev: ProductPricingState, val: number): ProductPricingState {
  const dp = Math.max(0, Number.isFinite(val) ? val : 0);
  const distributorPct = prev.listPrice > 0 ? Math.round(((prev.listPrice - dp) / prev.listPrice) * 100) : prev.distributorPct;
  return {
    ...prev,
    distributorPrice: dp,
    distributorPct,
  };
}

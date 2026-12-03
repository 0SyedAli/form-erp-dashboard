import { describe, it, expect } from 'vitest';
import productsUiReducer, {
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
  setProductsPendingToast,
} from '@/store/slices/productsUiSlice';
import {
  DEFAULT_PRODUCT_PRICING,
  extractEntityId,
  recalcFromListPrice,
  recalcFromPurchasePct,
  recalcFromPurchasePrice,
  recalcFromRetailPct,
  recalcFromRetailPrice,
  recalcFromWholesalePct,
  recalcFromWholesalePrice,
  recalcFromDistributorPct,
  recalcFromDistributorPrice,
} from '@/utils/productPricing';
import { rankSearchResults } from '@/utils/searchRanker';
import { catalogueApi } from '@/store/services/catalogueApi';

describe('Products Optimization — UI State Persistence, Pricing, Search & Cache', () => {
  describe('productsUiSlice', () => {
    it('preserves selected branch and resets dependent filters cleanly', () => {
      let state = productsUiReducer(undefined, { type: '@@INIT' });
      state = productsUiReducer(state, setProductsBranchId('branch-dura'));
      state = productsUiReducer(state, setProductsBrandFilter('brand-1'));
      state = productsUiReducer(state, setProductsCategoryFilter('cat-1'));
      state = productsUiReducer(state, setProductsProductLineFilter('pl-1'));
      state = productsUiReducer(state, setProductsPage(4));
      expect(state.page).toBe(4);

      // Search resets page to 1 without clearing branch
      state = productsUiReducer(state, setProductsSearchQuery('ortho'));
      expect(state.selectedBranchId).toBe('branch-dura');
      expect(state.searchQuery).toBe('ortho');
      expect(state.page).toBe(1);

      // Brand change clears category & product line
      state = productsUiReducer(state, setProductsPage(3));
      state = productsUiReducer(state, setProductsBrandFilter('brand-2'));
      expect(state.categoryFilter).toBe('all');
      expect(state.productLineFilter).toBe('all');
      expect(state.page).toBe(1);

      // Reset clears filters but keeps selectedBranchId and pageSize
      state = productsUiReducer(state, setProductsPageSize(25));
      state = productsUiReducer(state, setProductsStatusFilter('active'));
      state = productsUiReducer(state, setProductsStockFilter('in_stock'));
      state = productsUiReducer(state, resetProductsFilters());
      expect(state.selectedBranchId).toBe('branch-dura');
      expect(state.pageSize).toBe(25);
      expect(state.searchQuery).toBe('');
      expect(state.statusFilter).toBe('all');
      expect(state.stockFilter).toBe('all');
      expect(state.page).toBe(1);
    });

    it('stores and clears pendingToast across redirects', () => {
      let state = productsUiReducer(undefined, { type: '@@INIT' });
      state = productsUiReducer(
        state,
        setProductsPendingToast({
          id: 't1',
          type: 'success',
          title: 'Saved',
          message: 'SKU saved',
        })
      );
      expect(state.pendingToast?.title).toBe('Saved');
      state = productsUiReducer(state, setProductsPendingToast(null));
      expect(state.pendingToast).toBeNull();
    });
  });

  describe('productPricing helpers', () => {
    it('recalculates all dependent tiers when listPrice changes and clamps negative values', () => {
      const updated = recalcFromListPrice(DEFAULT_PRODUCT_PRICING, 20000);
      expect(updated.listPrice).toBe(20000);
      expect(updated.purchasePrice).toBe(17000); // 15% off
      expect(updated.retailPrice).toBe(20400); // 20% markup on 17000
      expect(updated.wholesalePrice).toBe(18000); // 10% off 20000
      expect(updated.distributorPrice).toBe(17000); // 15% off 20000

      const clamped = recalcFromListPrice(DEFAULT_PRODUCT_PRICING, -500);
      expect(clamped.listPrice).toBe(0);
      expect(clamped.purchasePrice).toBe(0);
    });

    it('supports bidirectional purchase, retail, wholesale, and distributor calculations', () => {
      const afterPurPct = recalcFromPurchasePct(DEFAULT_PRODUCT_PRICING, 20);
      expect(afterPurPct.purchasePrice).toBe(14400);
      expect(afterPurPct.retailPrice).toBe(17280);

      const afterPurPrice = recalcFromPurchasePrice(DEFAULT_PRODUCT_PRICING, 16200);
      expect(afterPurPrice.purchasePct).toBe(10);
      expect(afterPurPrice.retailPrice).toBe(19440);

      const afterRetPct = recalcFromRetailPct(DEFAULT_PRODUCT_PRICING, 25);
      expect(afterRetPct.retailPrice).toBe(19125);

      const afterRetPrice = recalcFromRetailPrice(DEFAULT_PRODUCT_PRICING, 18360);
      expect(afterRetPrice.retailPct).toBe(20);

      const afterWhPct = recalcFromWholesalePct(DEFAULT_PRODUCT_PRICING, 15);
      expect(afterWhPct.wholesalePrice).toBe(15300);

      const afterWhPrice = recalcFromWholesalePrice(DEFAULT_PRODUCT_PRICING, 14400);
      expect(afterWhPrice.wholesalePct).toBe(20);

      const afterDistPct = recalcFromDistributorPct(DEFAULT_PRODUCT_PRICING, 20);
      expect(afterDistPct.distributorPrice).toBe(14400);

      const afterDistPrice = recalcFromDistributorPrice(DEFAULT_PRODUCT_PRICING, 13500);
      expect(afterDistPrice.distributorPct).toBe(25);
    });

    it('extractEntityId handles strings and populated objects safely', () => {
      expect(extractEntityId('abc123')).toBe('abc123');
      expect(extractEntityId({ _id: 'mongo-1' })).toBe('mongo-1');
      expect(extractEntityId({ id: 'id-2' })).toBe('id-2');
      expect(extractEntityId(null)).toBe('');
      expect(extractEntityId(undefined)).toBe('');
    });
  });

  describe('rankSearchResults', () => {
    it('ranks exact SKU and posDisplayName ahead of general matches and normalizes dimensions', () => {
      const items = [
        { id: '1', sku: 'MF-STD-7872-5', posDisplayName: 'Molty Standard 78x72', productLineName: 'Standard' },
        { id: '2', sku: 'MF-ORT-7842-6', posDisplayName: 'Molty Ortho 78x42', productLineName: 'Ortho' },
      ];
      const byDim = rankSearchResults(items, '78 x 42');
      expect(byDim.map((i) => i.id)).toEqual(['2']);

      const bySku = rankSearchResults(items, 'MF-STD-7872-5');
      expect(bySku[0].id).toBe('1');
    });
  });

  describe('catalogueApi endpoints', () => {
    it('exposes expected catalogue endpoints without breaking signatures', () => {
      expect(catalogueApi.endpoints.getSkus).toBeDefined();
      expect(catalogueApi.endpoints.getSkuById).toBeDefined();
      expect(catalogueApi.endpoints.createProductWithVariant).toBeDefined();
      expect(catalogueApi.endpoints.updateSku).toBeDefined();
      expect(catalogueApi.endpoints.toggleSkuStatus).toBeDefined();
    });
  });
});

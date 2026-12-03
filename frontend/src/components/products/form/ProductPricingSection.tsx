'use client';

import React, { memo, useId } from 'react';
import { Package } from 'lucide-react';
import { ProductPricingState } from '@/utils/productPricing';

interface ProductPricingSectionProps {
  pricing: ProductPricingState;
  initialStock: number | '';
  minStockQty: number | '';
  onListPriceChange: (val: number) => void;
  onPurchasePctChange: (val: number) => void;
  onPurchasePriceChange: (val: number) => void;
  onRetailPctChange: (val: number) => void;
  onRetailPriceChange: (val: number) => void;
  onWholesalePctChange: (val: number) => void;
  onWholesalePriceChange: (val: number) => void;
  onDistributorPctChange: (val: number) => void;
  onDistributorPriceChange: (val: number) => void;
  onInitialStockChange: (val: number | '') => void;
  onMinStockQtyChange: (val: number | '') => void;
}

const ProductPricingSection = memo(function ProductPricingSection({
  pricing,
  initialStock,
  minStockQty,
  onListPriceChange,
  onPurchasePctChange,
  onPurchasePriceChange,
  onRetailPctChange,
  onRetailPriceChange,
  onWholesalePctChange,
  onWholesalePriceChange,
  onDistributorPctChange,
  onDistributorPriceChange,
  onInitialStockChange,
  onMinStockQtyChange,
}: ProductPricingSectionProps) {
  const baseId = useId();

  return (
    <div className="pt-4 border-t border-gray-100 space-y-4">
      <h3 className="text-sm font-bold text-gray-900 tracking-tight">
        Pricing
      </h3>

      {/* Row 1: List Price, Purchase % OR Purchase Price */}
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
        <div className="sm:col-span-4">
          <label htmlFor={`${baseId}-list-price`} className="block text-xs font-semibold text-gray-700 mb-1">
            List Price <span className="text-red-500">*</span>
          </label>
          <div className="relative flex rounded-xl border border-gray-200 overflow-hidden focus-within:ring-2 focus-within:ring-blue-500/20 focus-within:border-brand-blue">
            <span className="px-3 py-2 bg-gray-50 text-gray-500 text-xs font-semibold border-r border-gray-200 flex items-center">
              Rs
            </span>
            <input
              id={`${baseId}-list-price`}
              name="listPrice"
              type="number"
              min="0"
              inputMode="numeric"
              required
              value={pricing.listPrice}
              onChange={(e) => onListPriceChange(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm font-semibold text-gray-800 focus:outline-none"
            />
          </div>
        </div>

        <div className="sm:col-span-3">
          <label htmlFor={`${baseId}-purchase-pct`} className="block text-xs font-semibold text-gray-700 mb-1">
            Purchase %
          </label>
          <div className="relative flex rounded-xl border border-gray-200 overflow-hidden focus-within:ring-2 focus-within:ring-blue-500/20 focus-within:border-brand-blue">
            <input
              id={`${baseId}-purchase-pct`}
              name="purchasePercent"
              type="number"
              min="0"
              max="100"
              inputMode="numeric"
              value={pricing.purchasePct}
              onChange={(e) => onPurchasePctChange(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm font-semibold text-gray-800 focus:outline-none"
            />
            <span className="px-3 py-2 bg-gray-50 text-gray-500 text-xs font-semibold border-l border-gray-200 flex items-center">
              %
            </span>
          </div>
        </div>

        <div className="sm:col-span-1 flex items-center justify-center pb-2 text-[11px] font-bold text-gray-400">
          <span className="px-1.5 py-0.5 bg-gray-100 rounded text-gray-500">OR</span>
        </div>

        <div className="sm:col-span-4">
          <label htmlFor={`${baseId}-purchase-price`} className="block text-xs font-semibold text-gray-700 mb-1">
            Purchase Price
          </label>
          <div className="relative flex rounded-xl border border-gray-200 overflow-hidden focus-within:ring-2 focus-within:ring-blue-500/20 focus-within:border-brand-blue">
            <span className="px-3 py-2 bg-gray-50 text-gray-500 text-xs font-semibold border-r border-gray-200 flex items-center">
              Rs
            </span>
            <input
              id={`${baseId}-purchase-price`}
              name="purchasePrice"
              type="number"
              min="0"
              inputMode="numeric"
              value={pricing.purchasePrice}
              onChange={(e) => onPurchasePriceChange(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm font-semibold text-gray-800 focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Row 2: Retail, Wholesale, Distributor */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {/* Retail Group */}
        <div className="grid grid-cols-2 gap-2 sm:col-span-2 pt-2 border-t border-gray-100">
          <div>
            <label htmlFor={`${baseId}-retail-pct`} className="block text-xs font-semibold text-gray-700 mb-1">
              Retail %
            </label>
            <div className="relative flex rounded-xl border border-gray-200 overflow-hidden focus-within:ring-2 focus-within:ring-blue-500/20 focus-within:border-brand-blue">
              <input
                id={`${baseId}-retail-pct`}
                name="retailPercent"
                type="number"
                min="0"
                inputMode="numeric"
                value={pricing.retailPct}
                onChange={(e) => onRetailPctChange(Number(e.target.value))}
                className="w-full px-2.5 py-2 text-sm font-semibold text-gray-800 focus:outline-none"
              />
              <span className="px-2.5 py-2 bg-gray-50 text-gray-500 text-xs font-semibold border-l border-gray-200 flex items-center">
                %
              </span>
            </div>
          </div>
          <div>
            <label htmlFor={`${baseId}-retail-price`} className="block text-xs font-semibold text-gray-700 mb-1">
              Retail Price
            </label>
            <div className="relative flex rounded-xl border border-gray-200 overflow-hidden focus-within:ring-2 focus-within:ring-blue-500/20 focus-within:border-brand-blue">
              <span className="px-2 py-2 bg-gray-50 text-gray-500 text-xs font-semibold border-r border-gray-200 flex items-center">
                Rs
              </span>
              <input
                id={`${baseId}-retail-price`}
                name="retailPrice"
                type="number"
                min="0"
                inputMode="numeric"
                required
                value={pricing.retailPrice}
                onChange={(e) => onRetailPriceChange(Number(e.target.value))}
                className="w-full px-2.5 py-2 text-sm font-semibold text-gray-800 focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Wholesale Group */}
        <div className="grid grid-cols-2 gap-2 sm:col-span-2 pt-2 border-t border-gray-100">
          <div>
            <label htmlFor={`${baseId}-wholesale-pct`} className="block text-xs font-semibold text-gray-700 mb-1">
              Wholesale %
            </label>
            <div className="relative flex rounded-xl border border-gray-200 overflow-hidden focus-within:ring-2 focus-within:ring-blue-500/20 focus-within:border-brand-blue">
              <input
                id={`${baseId}-wholesale-pct`}
                name="wholesalePercent"
                type="number"
                min="0"
                inputMode="numeric"
                value={pricing.wholesalePct}
                onChange={(e) => onWholesalePctChange(Number(e.target.value))}
                className="w-full px-2.5 py-2 text-sm font-semibold text-gray-800 focus:outline-none"
              />
              <span className="px-2.5 py-2 bg-gray-50 text-gray-500 text-xs font-semibold border-l border-gray-200 flex items-center">
                %
              </span>
            </div>
          </div>
          <div>
            <label htmlFor={`${baseId}-wholesale-price`} className="block text-xs font-semibold text-gray-700 mb-1">
              Wholesale Price
            </label>
            <div className="relative flex rounded-xl border border-gray-200 overflow-hidden focus-within:ring-2 focus-within:ring-blue-500/20 focus-within:border-brand-blue">
              <span className="px-2 py-2 bg-gray-50 text-gray-500 text-xs font-semibold border-r border-gray-200 flex items-center">
                Rs
              </span>
              <input
                id={`${baseId}-wholesale-price`}
                name="wholesalePrice"
                type="number"
                min="0"
                inputMode="numeric"
                value={pricing.wholesalePrice}
                onChange={(e) => onWholesalePriceChange(Number(e.target.value))}
                className="w-full px-2.5 py-2 text-sm font-semibold text-gray-800 focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Distributor Group */}
        <div className="grid grid-cols-2 gap-2 sm:col-span-2 pt-2 border-t border-gray-100">
          <div>
            <label htmlFor={`${baseId}-distributor-pct`} className="block text-xs font-semibold text-gray-700 mb-1">
              Distributor % (Discount)
            </label>
            <div className="relative flex rounded-xl border border-gray-200 overflow-hidden focus-within:ring-2 focus-within:ring-blue-500/20 focus-within:border-brand-blue">
              <input
                id={`${baseId}-distributor-pct`}
                name="distributorPercent"
                type="number"
                min="0"
                inputMode="numeric"
                value={pricing.distributorPct}
                onChange={(e) => onDistributorPctChange(Number(e.target.value))}
                className="w-full px-2.5 py-2 text-sm font-semibold text-gray-800 focus:outline-none"
              />
              <span className="px-2.5 py-2 bg-gray-50 text-gray-500 text-xs font-semibold border-l border-gray-200 flex items-center">
                %
              </span>
            </div>
          </div>
          <div>
            <label htmlFor={`${baseId}-distributor-price`} className="block text-xs font-semibold text-gray-700 mb-1">
              Distributor Price
            </label>
            <div className="relative flex rounded-xl border border-gray-200 overflow-hidden focus-within:ring-2 focus-within:ring-blue-500/20 focus-within:border-brand-blue">
              <span className="px-2 py-2 bg-gray-50 text-gray-500 text-xs font-semibold border-r border-gray-200 flex items-center">
                Rs
              </span>
              <input
                id={`${baseId}-distributor-price`}
                name="distributorPrice"
                type="number"
                min="0"
                inputMode="numeric"
                value={pricing.distributorPrice}
                onChange={(e) => onDistributorPriceChange(Number(e.target.value))}
                className="w-full px-2.5 py-2 text-sm font-semibold text-gray-800 focus:outline-none"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Stock Initialization & Reorder Thresholds */}
      <div className="pt-4 border-t border-gray-100">
        <h4 className="text-xs font-bold uppercase tracking-wider text-gray-700 mb-3 flex items-center gap-1.5">
          <Package className="w-3.5 h-3.5 text-brand-blue" />
          <span>Initial Stock &amp; Reorder Alerts</span>
        </h4>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-gray-50/70 p-4 rounded-xl border border-gray-100">
          <div>
            <label htmlFor={`${baseId}-initial-stock`} className="block text-xs font-semibold text-gray-700 mb-1">
              Initial Opening Stock (Units)
            </label>
            <input
              id={`${baseId}-initial-stock`}
              name="initialStock"
              type="number"
              min="0"
              inputMode="numeric"
              value={initialStock}
              onChange={(e) => {
                const raw = e.target.value;
                onInitialStockChange(raw === '' ? '' : Math.max(0, parseInt(raw, 10) || 0));
              }}
              onBlur={() => {
                if (initialStock === '') onInitialStockChange(0);
              }}
              className="w-full px-3 py-2 bg-white rounded-lg border border-gray-200 text-sm font-semibold text-gray-800 focus:ring-2 focus:ring-blue-500/20 focus:border-brand-blue focus:outline-none"
            />
            <p className="text-[11px] text-gray-500 mt-1">Leave 0 if no initial floor inventory exists.</p>
          </div>
          <div>
            <label htmlFor={`${baseId}-min-stock`} className="block text-xs font-semibold text-gray-700 mb-1">
              Minimum Stock (Reorder Threshold)
            </label>
            <input
              id={`${baseId}-min-stock`}
              name="minimumStock"
              type="number"
              min="0"
              inputMode="numeric"
              value={minStockQty}
              onChange={(e) => {
                const raw = e.target.value;
                onMinStockQtyChange(raw === '' ? '' : Math.max(0, parseInt(raw, 10) || 0));
              }}
              onBlur={() => {
                if (minStockQty === '') onMinStockQtyChange(0);
              }}
              className="w-full px-3 py-2 bg-white rounded-lg border border-gray-200 text-sm font-semibold text-gray-800 focus:ring-2 focus:ring-blue-500/20 focus:border-brand-blue focus:outline-none"
            />
            <p className="text-[11px] text-gray-500 mt-1">Triggers low stock warnings when stock &le; threshold.</p>
          </div>
        </div>
      </div>
    </div>
  );
});

export default ProductPricingSection;

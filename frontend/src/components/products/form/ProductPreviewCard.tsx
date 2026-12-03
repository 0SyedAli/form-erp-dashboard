'use client';

import React, { memo } from 'react';
import {
  Package,
  Maximize2,
  Sliders,
  DollarSign,
  Info,
  Tag,
  Eye,
} from 'lucide-react';
import { ProductPricingState } from '@/utils/productPricing';

interface ProductPreviewCardProps {
  autoProductName: string;
  imageUrl?: string;
  brandName?: string;
  categoryName?: string;
  sizeLabel: string;
  brandRequiresThickness: boolean;
  thicknessLabel: string;
  pricing: ProductPricingState;
  initialStock: number | '';
  minStockQty: number | '';
}

const ProductPreviewCard = memo(function ProductPreviewCard({
  autoProductName,
  imageUrl,
  brandName,
  categoryName,
  sizeLabel,
  brandRequiresThickness,
  thicknessLabel,
  pricing,
  initialStock,
  minStockQty,
}: ProductPreviewCardProps) {
  return (
    <div className="lg:col-span-5 sticky top-6">
      <div className="bg-white rounded-2xl border border-gray-200/80 p-5 shadow-2xs space-y-5">
        {/* Header */}
        <div className="flex items-center gap-2 pb-3 border-b border-gray-100">
          <Eye className="w-4 h-4 text-brand-blue" />
          <h3 className="text-sm font-bold text-gray-900 tracking-tight">
            Product Preview
          </h3>
        </div>

        {/* Product Line Image / Vector Card */}
        <div className="bg-blue-50/60 border border-blue-100/70 rounded-2xl p-6 flex items-center justify-center min-h-[140px] overflow-hidden">
          {imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={imageUrl}
              alt={autoProductName}
              className="max-h-32 max-w-full object-contain rounded-xl"
              onError={(e) => {
                e.currentTarget.src = '/assets/mattress/foam1.png';
              }}
            />
          ) : (
            <div className="flex flex-col items-center justify-center gap-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/assets/mattress/foam1.png"
                alt="Default Mattress"
                className="max-h-24 max-w-full object-contain"
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                }}
              />
              <span className="text-[10px] text-slate-400 font-medium">Default Display Image</span>
            </div>
          )}
        </div>

        {/* Product Title and Type Pill */}
        <div>
          <h4 className="text-base font-bold text-gray-900 tracking-tight leading-snug">
            {autoProductName}
          </h4>
          <div className="mt-1.5">
            <span className="inline-block px-2.5 py-0.5 bg-blue-50 border border-blue-100 text-brand-blue rounded-full text-xs font-semibold">
              Mattress
            </span>
          </div>
        </div>

        {/* Specification Breakdown */}
        <div className="space-y-2.5 text-xs border-t border-gray-100 pt-3">
          <div className="flex items-center justify-between text-gray-600">
            <span className="flex items-center gap-2">
              <Package className="w-3.5 h-3.5 text-gray-400" />
              <span>Brand</span>
            </span>
            <span className="font-bold text-gray-800">
              {brandName || '—'}
            </span>
          </div>

          <div className="flex items-center justify-between text-gray-600">
            <span className="flex items-center gap-2">
              <Tag className="w-3.5 h-3.5 text-gray-400" />
              <span>Category</span>
            </span>
            <span className="font-bold text-gray-800">
              {categoryName || '—'}
            </span>
          </div>

          <div className="flex items-center justify-between text-gray-600">
            <span className="flex items-center gap-2">
              <Maximize2 className="w-3.5 h-3.5 text-gray-400" />
              <span>Size</span>
            </span>
            <span className="font-bold text-gray-800">
              {sizeLabel}
            </span>
          </div>

          {brandRequiresThickness && (
            <div className="flex items-center justify-between text-gray-600">
              <span className="flex items-center gap-2">
                <Sliders className="w-3.5 h-3.5 text-gray-400" />
                <span>Thickness</span>
              </span>
              <span className="font-bold text-gray-800">
                {thicknessLabel}
              </span>
            </div>
          )}
        </div>

        {/* Pricing Breakdown */}
        <div className="space-y-2.5 text-xs border-t border-gray-100 pt-3">
          <div className="flex items-center gap-1.5 font-bold text-gray-900 mb-2">
            <DollarSign className="w-3.5 h-3.5 text-brand-blue" />
            <span>Pricing</span>
          </div>

          <div className="flex items-center justify-between text-gray-600">
            <span>List Price</span>
            <span className="font-bold text-gray-900 font-mono">
              Rs {pricing.listPrice.toLocaleString()}
            </span>
          </div>

          <div className="flex items-center justify-between text-gray-600">
            <span>Purchase Price</span>
            <span className="font-bold text-gray-800 font-mono">
              Rs {pricing.purchasePrice.toLocaleString()} <span className="font-normal text-gray-500">({pricing.purchasePct}%)</span>
            </span>
          </div>

          <div className="flex items-center justify-between text-gray-600">
            <span>Retail Price</span>
            <span className="font-bold text-gray-800 font-mono">
              Rs {pricing.retailPrice.toLocaleString()} <span className="font-normal text-gray-500">({pricing.retailPct}%)</span>
            </span>
          </div>

          <div className="flex items-center justify-between text-gray-600">
            <span>Wholesale Price</span>
            <span className="font-bold text-gray-800 font-mono">
              Rs {pricing.wholesalePrice.toLocaleString()} <span className="font-normal text-gray-500">({pricing.wholesalePct}%)</span>
            </span>
          </div>

          <div className="flex items-center justify-between text-gray-600">
            <span>Distributor Price</span>
            <span className="font-bold text-gray-800 font-mono">
              Rs {pricing.distributorPrice.toLocaleString()} <span className="font-normal text-gray-500">({pricing.distributorPct}%)</span>
            </span>
          </div>

          <div className="flex items-center justify-between text-gray-600 pt-2 border-t border-gray-100">
            <span>Initial Stock / Min Threshold</span>
            <span className="font-bold text-gray-800 font-mono">
              {Number(initialStock) || 0} units <span className="font-normal text-gray-500">(Min: {Number(minStockQty) || 0})</span>
            </span>
          </div>
        </div>

        {/* Stock Info Note */}
        <div className="mt-4 p-3 bg-gray-50 border border-gray-100 rounded-xl flex items-center gap-2 text-xs text-gray-500 font-medium">
          <Info className="w-3.5 h-3.5 text-brand-blue shrink-0" />
          <span>Floor inventory is automatically synchronized with Opening Stock.</span>
        </div>
      </div>
    </div>
  );
});

export default ProductPreviewCard;

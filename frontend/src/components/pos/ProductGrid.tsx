'use client';

import { isPillowCategory } from '@/lib/pos/pillowCategory';
import React, { useState, useMemo, memo } from 'react';
import Image from 'next/image';
import {
  CatalogueProduct,
  ProductVariant,
  SaleType,
  MattressSize,
  MattressThickness,
} from '@/types';
import { Package, AlertCircle } from 'lucide-react';

interface ProductGridProps {
  brandName: string;
  products: CatalogueProduct[];
  variantsByProductId: ReadonlyMap<string, ProductVariant[]>;
  variantStockMap: Record<string, number>;
  onSelectProduct: (product: CatalogueProduct) => void;
  selectedProductId?: string;
  saleType?: SaleType;
  selectedSizeId?: string;
  selectedThicknessId?: string;
  sizes?: MattressSize[];
  thicknesses?: MattressThickness[];
  stockFilter?: 'ALL' | 'IN_STOCK' | 'OUT_OF_STOCK';
  onStockFilterChange?: (filter: 'ALL' | 'IN_STOCK' | 'OUT_OF_STOCK') => void;
}

const ProductGrid = memo(function ProductGrid({
  brandName,
  products,
  variantsByProductId,
  variantStockMap,
  onSelectProduct,
  selectedProductId,
  saleType = 'WALK_IN',
  selectedSizeId = 'ALL',
  selectedThicknessId = 'ALL',
  stockFilter: stockFilterProp,
  onStockFilterChange: onStockFilterChangeProp,
}: ProductGridProps) {
  // 1. Stock Filter state: controlled by parent if provided, otherwise internal
  const [internalStockFilter, setInternalStockFilter] = useState<'ALL' | 'IN_STOCK' | 'OUT_OF_STOCK'>('IN_STOCK');
  const stockFilter = stockFilterProp !== undefined ? stockFilterProp : internalStockFilter;
  const setStockFilter = onStockFilterChangeProp || setInternalStockFilter;

  // 2. Precompute metrics map for all products in-memory in a single high-performance O(P) pass!
  const productMetricsMap = useMemo(() => {
    const map = new Map<string, { startingPrice: number; inStock: boolean; totalAvailable: number }>();

    const getVariantPrice = (v: ProductVariant) => {
      if (saleType === 'WHOLESALE') return v.wholesalePrice || 0;
      if (saleType === 'DISTRIBUTOR') return v.distributorPrice || v.wholesalePrice || 0;
      return v.walkInPrice || v.retailPrice || 0;
    };

    for (let i = 0; i < products.length; i++) {
      const p = products[i];
      const productVariants = variantsByProductId.get(p.id) || [];
      if (productVariants.length === 0) {
        map.set(p.id, { startingPrice: 0, inStock: false, totalAvailable: 0 });
        continue;
      }

      let targetVariants = productVariants;
      if (selectedSizeId && selectedSizeId !== 'ALL') {
        const filtered = targetVariants.filter((v) => v.sizeId === selectedSizeId);
        if (filtered.length > 0) targetVariants = filtered;
      }
      if (selectedThicknessId && selectedThicknessId !== 'ALL') {
        const filtered = targetVariants.filter((v) => v.thicknessId === selectedThicknessId);
        if (filtered.length > 0) targetVariants = filtered;
      }

      // Starting price: lowest non-zero price
      let minPrice = Infinity;
      for (let j = 0; j < targetVariants.length; j++) {
        const price = getVariantPrice(targetVariants[j]);
        if (price > 0 && price < minPrice) {
          minPrice = price;
        }
      }
      const startingPrice = minPrice === Infinity ? (targetVariants[0] ? getVariantPrice(targetVariants[0]) : 0) : minPrice;

      // Total available stock using instant O(1) balance maps
      let totalAvailable = 0;
      for (let j = 0; j < productVariants.length; j++) {
        const v = productVariants[j];
        totalAvailable += variantStockMap[v.id] || 0;
      }

      map.set(p.id, {
        startingPrice,
        inStock: totalAvailable > 0,
        totalAvailable,
      });
    }

    return map;
  }, [products, variantsByProductId, variantStockMap, saleType, selectedSizeId, selectedThicknessId]);

  // 3. Tab counts (All, In Stock, Out of Stock)
  const counts = useMemo(() => {
    let inStock = 0;
    let outOfStock = 0;
    for (const p of products) {
      const m = productMetricsMap.get(p.id);
      if (m?.inStock) inStock++;
      else outOfStock++;
    }
    return {
      all: products.length,
      inStock,
      outOfStock,
    };
  }, [products, productMetricsMap]);

  // 4. In-memory filtered products list based on active tab
  const filteredProducts = useMemo(() => {
    if (stockFilter === 'ALL') return products;
    if (stockFilter === 'IN_STOCK') {
      return products.filter((p) => productMetricsMap.get(p.id)?.inStock);
    }
    return products.filter((p) => !productMetricsMap.get(p.id)?.inStock);
  }, [products, stockFilter, productMetricsMap]);

  return (
    <div className="flex-1 bg-white rounded-2xl border border-slate-200/90 shadow-2xs flex flex-col p-4 overflow-hidden select-none">
      {/* Header with Title on Left, and Tabs + Count on Right */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-slate-100 shrink-0 mb-3.5 gap-2.5 flex-wrap">
        <h2 className="text-base sm:text-lg font-bold text-slate-900 font-sans tracking-tight">
          {brandName} Products
        </h2>

        <div className="flex items-center gap-3">
          {/* Stock Filter Segmented Control Tabs */}
          <div className="inline-flex items-center p-1 bg-slate-100/90 rounded-xl border border-slate-200/80 shadow-2xs select-none">
            {/* In Stock Tab (Default) */}
            <button
              type="button"
              onClick={() => setStockFilter('IN_STOCK')}
              className={`relative px-3 py-1.5 rounded-lg text-xs font-bold transition-all duration-200 flex items-center gap-1.5 cursor-pointer ${stockFilter === 'IN_STOCK'
                ? 'bg-white text-emerald-800 shadow-xs ring-1 ring-emerald-500/20'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/50'
                }`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              <span>In Stock</span>
              <span
                className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono transition-colors ${stockFilter === 'IN_STOCK'
                  ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                  : 'bg-slate-200 text-slate-600'
                  }`}
              >
                {counts.inStock}
              </span>
            </button>

            {/* Out of Stock Tab */}
            <button
              type="button"
              onClick={() => setStockFilter('OUT_OF_STOCK')}
              className={`relative px-3 py-1.5 rounded-lg text-xs font-bold transition-all duration-200 flex items-center gap-1.5 cursor-pointer ${stockFilter === 'OUT_OF_STOCK'
                ? 'bg-white text-rose-800 shadow-xs ring-1 ring-rose-500/20'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/50'
                }`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
              <span>Out of Stock</span>
              <span
                className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono transition-colors ${stockFilter === 'OUT_OF_STOCK'
                  ? 'bg-rose-100 text-rose-800 border border-rose-200'
                  : 'bg-slate-200 text-slate-600'
                  }`}
              >
                {counts.outOfStock}
              </span>
            </button>

            {/* All Products Tab */}
            <button
              type="button"
              onClick={() => setStockFilter('ALL')}
              className={`relative px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all duration-200 flex items-center gap-1.5 cursor-pointer ${stockFilter === 'ALL'
                ? 'bg-white text-slate-900 shadow-xs ring-1 ring-slate-300'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/50'
                }`}
            >
              <span>All</span>
              <span
                className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono transition-colors ${stockFilter === 'ALL'
                  ? 'bg-slate-800 text-white'
                  : 'bg-slate-200 text-slate-600'
                  }`}
              >
                {counts.all}
              </span>
            </button>
          </div>

          <span className="text-xs text-slate-400 font-medium font-sans shrink-0 hidden sm:inline-block">
            {filteredProducts.length} Products
          </span>
        </div>
      </div>

      {/* Product Cards Grid */}
      {products.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center p-12 text-center text-slate-400 bg-slate-50/50 rounded-2xl border border-dashed border-slate-200">
          <Package className="w-12 h-12 text-slate-300 mb-3" />
          <p className="text-base font-semibold text-slate-600">No products found in this branch</p>
          <p className="text-xs text-slate-400 mt-1 max-w-sm">
            This branch does not have stock or catalogue products assigned yet. Use the <strong>Stock Branch</strong> switcher in the header to view or sell products from sister branches.
          </p>
        </div>
      ) : filteredProducts.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center p-12 text-center text-slate-400 bg-slate-50/50 rounded-2xl border border-dashed border-slate-200 animate-in fade-in duration-200">
          <Package className="w-10 h-10 text-slate-300 mb-2" />
          <p className="text-sm font-bold text-slate-700 font-sans">
            {stockFilter === 'IN_STOCK'
              ? 'No In-Stock Products Available'
              : 'No Out-of-Stock Products Found'}
          </p>
          <p className="text-xs text-slate-400 mt-1 max-w-sm">
            {stockFilter === 'IN_STOCK'
              ? `All ${counts.all} items in this catalogue are currently out of stock at this branch.`
              : 'All products currently have inventory on hand.'}
          </p>
          {counts.all > 0 && (
            <button
              type="button"
              onClick={() => setStockFilter('ALL')}
              className="mt-3 px-3.5 py-1.5 bg-white border border-slate-300 hover:border-slate-400 text-slate-700 text-xs font-bold rounded-xl shadow-2xs transition-all cursor-pointer"
            >
              Show All Products ({counts.all})
            </button>
          )}
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto pr-1 scrollbar-thin">
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 animate-in fade-in duration-200">
            {filteredProducts.map((product, idx) => {
              const { startingPrice, inStock, totalAvailable } = productMetricsMap.get(product.id) || { startingPrice: 0, inStock: false, totalAvailable: 0 };
              const isSelected = selectedProductId === product.id;
              return (
                <div
                  key={product.id}
                  onClick={() => onSelectProduct(product)}
                  style={
                    idx >= 8
                      ? { contentVisibility: 'auto', containIntrinsicSize: 'auto 230px' }
                      : undefined
                  }
                  className={`group bg-white rounded-2xl border-2 p-3.5 flex flex-col justify-between transition-all duration-150 cursor-pointer ${isSelected
                    ? 'border-[#1a73e8] shadow-sm ring-2 ring-blue-500/20'
                    : 'border-slate-200 hover:border-slate-300 hover:shadow-md'
                    }`}
                >
                  {/* Mattress Visual Container */}
                  <div className="w-full h-26 bg-slate-50/70 rounded-xl overflow-hidden relative mb-3 flex items-center justify-center border border-slate-100">
                    <Image
                      src={product.imageUrl || '/assets/mattress/foam1.png'}
                      alt={product.name}
                      fill
                      sizes="(max-width: 768px) 100vw, 300px"
                      className="object-contain p-2 transition-transform duration-200 group-hover:scale-105"
                      unoptimized
                    />

                    {/* In Stock Badge */}
                    <div className="absolute top-2 right-2">
                      {inStock ? (
                        <span className="bg-emerald-600/90 text-white text-[10px] font-bold px-2 py-0.5 rounded-full shadow-2xs">
                          In Stock ({totalAvailable})
                        </span>
                      ) : (
                        <span className="bg-rose-500/90 text-white text-[10px] font-bold px-2 py-0.5 rounded-full shadow-2xs">
                          Out of Stock
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Info */}
                  <div className="flex-1 flex flex-col justify-between">
                    <div>
                      {/* <div className="flex items-center gap-1.5 mb-1">
                        <span className="text-[10px] font-bold text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded border border-blue-100 uppercase tracking-wider">
                          Line: {product.productLineName || (product as any).productLine?.name || product.name}
                        </span>
                      </div> */}
                      {(() => {
                        const prodExtra = product as CatalogueProduct & { categoryName?: string };
                        const rawCat =
                          product?.category?.name ||
                          prodExtra?.categoryName ||
                          (typeof product?.category === 'string' ? product.category : '') ||
                          'Mattress';
                        const displayCat = rawCat && rawCat.trim() ? rawCat.trim() : 'Mattress';
                        return (
                          <p className="font-bold text-sm text-slate-500 leading-snug line-clamp-1 font-sans" style={{ fontSize: '14px' }}>
                            [ {displayCat} ]
                          </p>
                        );
                      })()}
                      <h3 className="font-bold text-sm text-slate-900  font-sans" style={{ fontSize: '17px' }}>
                        {isPillowCategory(product.category?.name)
                          ? product.name
                          : product.productLineName ||
                          (product as CatalogueProduct & { productLine?: { name?: string } }).productLine?.name ||
                          product.name}
                      </h3>

                    </div>

                    <div className="pt-3">
                      {/* Price Display matching reference mockup */}
                      <div className="flex items-baseline gap-1">
                        {startingPrice > 0 ? (
                          <div className="flex items-baseline gap-1 font-sans">
                            <span className="text-xs font-semibold text-slate-500">Rs.</span>
                            <span className="text-sm font-bold text-slate-900 tracking-tight">
                              {startingPrice.toLocaleString()}
                            </span>
                          </div>
                        ) : (
                          <span className="text-xs font-medium text-amber-600 flex items-center gap-1">
                            <AlertCircle className="w-3 h-3" /> Price unavailable
                          </span>
                        )}
                      </div>

                      {/* Select Action Button matching reference mockup */}
                      {/* <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectProduct(product);
                        }}
                        disabled={!inStock}
                        className={`w-full py-2 px-3 rounded-xl text-xs font-bold transition-all duration-150 flex items-center justify-center cursor-pointer ${!inStock
                            ? 'bg-slate-100 text-slate-400 cursor-not-allowed border border-slate-200'
                            : isSelected
                              ? 'bg-[#1a73e8] text-white hover:bg-blue-700 shadow-xs'
                              : 'bg-slate-100 hover:bg-slate-200 text-slate-700 hover:text-slate-900'
                          }`}
                      >
                        {inStock ? 'Select' : 'Unavailable'}
                      </button> */}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
});

export default ProductGrid;

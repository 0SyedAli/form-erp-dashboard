'use client';

import React, { memo } from 'react';
import { Brand } from '@/types';

interface BrandSelectorProps {
  brands: Brand[];
  selectedBrandId: string;
  onSelectBrand: (brandId: string) => void;
  brandProductCounts?: Record<string, number>;
  brandStockMap?: Record<string, number>;
}

const BrandSelector = memo(function BrandSelector({
  brands,
  selectedBrandId,
  onSelectBrand,
  brandProductCounts = {},
  brandStockMap = {},
}: BrandSelectorProps) {
  // Only show active created brands (no dummy data)
  const activeBrands = React.useMemo(() => {
    return brands.filter((b) => (b.status || 'ACTIVE').toUpperCase() === 'ACTIVE');
  }, [brands]);

  if (activeBrands.length === 0) {
    return null;
  }

  return (
    <div className="w-full bg-transparent select-none shrink-0">
      <div className="flex items-center gap-3 overflow-x-auto pb-0.5 scrollbar-thin scroll-smooth">
        {activeBrands.map((brand) => {
          const isSelected = selectedBrandId === brand.id;
          const count = brandProductCounts[brand.id] ?? 0;
          const stock = brandStockMap[brand.id] ?? 0;
          const hasStock = stock > 0;
          const canSelect = hasStock || count > 0;

          return (
            <button
              key={brand.id}
              onClick={() => {
                if (canSelect) {
                  onSelectBrand(brand.id);
                }
              }}
              disabled={!canSelect}
              className={`group flex-1 min-w-[145px] max-w-[145px] h-[74px] px-3.5 py-1.5 rounded-2xl border-2 flex flex-col items-center justify-center transition-all duration-150 ${!hasStock
                ? 'border-slate-200 bg-slate-50/70 opacity-60 hover:opacity-90 cursor-pointer'
                : isSelected
                  ? 'border-[#1a73e8] bg-white shadow-sm ring-2 ring-blue-500/20 cursor-pointer'
                  : 'border-slate-200/90 hover:border-slate-300 bg-white hover:bg-slate-50/80 shadow-2xs cursor-pointer'
                }`}
            >
              {/* Brand Logo / Artwork preview */}
              {/* <div className="h-7 flex items-center justify-center mb-0.5">
                {renderBrandVisual(brand)}
              </div> */}

              {/* Brand Name & Info */}
              <div className="w-full text-center">
                <p
                  className={`text-md font-black truncate leading-tight uppercase ${!hasStock ? 'text-slate-400' : isSelected ? 'text-[#1a73e8]' : 'text-slate-900'
                    }`}
                >
                  {brand.name}
                </p>
                <p className="text-[12px] leading-tight truncate">
                  {!hasStock ? (
                    <span className="text-red-500 font-bold">Out of stock</span>
                  ) : (
                    <span className="text-emerald-700 font-black">In Stock</span>
                  )}
                </p>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
});

export default BrandSelector;

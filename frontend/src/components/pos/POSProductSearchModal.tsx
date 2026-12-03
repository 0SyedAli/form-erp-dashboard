'use client';

import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import {
  CatalogueProduct,
  ProductVariant,
  Category,
  Brand,
  MattressSize,
  MattressThickness,
  POSCartItem,
  SaleType,
} from '@/types';
import {
  Search,
  X,
  Package,
  ShoppingCart,
  Minus,
  Plus,
  Check,
  Layers,
  ArrowRight,
  CornerDownLeft,
} from 'lucide-react';
import { isPillowCategory } from '@/lib/pos/pillowCategory';
import {
  buildDimensionTokens,
  extractQueryDimensions,
  parseSearchQuery,
  prepareSearchDocument,
  scoreSearchDocument,
} from '@/utils/searchRanker';

interface POSProductSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  products: CatalogueProduct[];
  variantsByProductId: ReadonlyMap<string, ProductVariant[]>;
  categories: Category[];
  brands: Brand[];
  sizes: MattressSize[];
  thicknesses: MattressThickness[];
  variantStockMap: Record<string, number>;
  onAddToCart?: (item: POSCartItem) => void;
  onSelectProduct?: (product: CatalogueProduct, searchQuery?: string) => void;
  saleType?: SaleType;
}

export default function POSProductSearchModal({
  isOpen,
  onClose,
  products,
  variantsByProductId,
  categories,
  brands,
  sizes,
  thicknesses,
  variantStockMap,
  onAddToCart,
  onSelectProduct,
  saleType = 'WALK_IN',
}: POSProductSearchModalProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('ALL');
  const [highlightedIndex, setHighlightedIndex] = useState<number>(0);
  const [configuringProduct, setConfiguringProduct] = useState<CatalogueProduct | null>(null);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const listContainerRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<(HTMLDivElement | null)[]>([]);

  // Focus search input when modal opens
  useEffect(() => {
    if (isOpen && !configuringProduct) {
      const timer = setTimeout(() => {
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      }, 50);
      return () => clearTimeout(timer);
    }
  }, [isOpen, configuringProduct]);

  // Lookup maps and deduplicated unique categories list
  const uniqueCategories = useMemo(() => {
    const seenNames = new Set<string>();
    const seenIds = new Set<string>();
    const list: Category[] = [];

    for (const cat of categories) {
      const id = String(cat.id || (cat as any)._id || '');
      const name = String(cat.name || '').trim();
      const normalizedName = name.toLowerCase();

      if (!id || !name) continue;
      if (seenIds.has(id) || seenNames.has(normalizedName)) continue;

      seenIds.add(id);
      seenNames.add(normalizedName);
      list.push(cat);
    }

    return list;
  }, [categories]);

  // Lookup map of categories (mapping both ID and name to category object)
  const categoryMap = useMemo(() => {
    const map = new Map<string, Category>();
    categories.forEach((c) => {
      const id = String(c.id || (c as any)._id || '');
      if (id) map.set(id, c);
    });
    return map;
  }, [categories]);

  const brandMap = useMemo(() => {
    const map = new Map<string, Brand>();
    brands.forEach((b) => map.set(String(b.id), b));
    return map;
  }, [brands]);

  const sizeMap = useMemo(() => {
    const map = new Map<string, MattressSize>();
    sizes.forEach((s) => map.set(String(s.id), s));
    return map;
  }, [sizes]);

  const thicknessMap = useMemo(() => {
    const map = new Map<string, MattressThickness>();
    thicknesses.forEach((t) => map.set(String(t.id), t));
    return map;
  }, [thicknesses]);

  // Precompute product summary data (price, stock, category & brand names)
  const productDataList = useMemo(() => {
    return products.map((product) => {
      const pId = String(product.id);
      const productVariants = variantsByProductId.get(pId) || [];

      // Calculate total available stock across variants
      let totalStock = 0;
      let minRetailPrice = Infinity;

      productVariants.forEach((v) => {
        const stock = variantStockMap[v.id] ?? (v as any).onHand ?? v.stock ?? 0;
        totalStock += Math.max(0, stock);

        const retailPrice = v.walkInPrice || v.retailPrice || 0;
        if (retailPrice > 0 && retailPrice < minRetailPrice) {
          minRetailPrice = retailPrice;
        }
      });

      if (minRetailPrice === Infinity) {
        minRetailPrice = 0;
      }

      const category = categoryMap.get(String(product.categoryId)) || product.category;
      const brand = brandMap.get(String(product.brandId)) || (product as any).brand;

      const categoryName = category?.name || 'Mattress';
      const brandName = brand?.name || 'MoltyFoam';

      // Index product + all variant posDisplayNames, SKUs, and 3D/2D dimensions cleanly
      const variantPosNames: string[] = [];
      const variantSkus: string[] = [];
      const variantDimensions: string[] = [];

      productVariants.forEach((rawV) => {
        const v = rawV as ProductVariant & {
          posDisplayName?: string;
          sizeLabel?: string;
          thicknessLabel?: string;
        };
        if (v.posDisplayName) variantPosNames.push(v.posDisplayName);
        if (v.sku) variantSkus.push(v.sku);

        const s = sizeMap.get(String(v.sizeId));
        const t = thicknessMap.get(String(v.thicknessId));
        const dims = buildDimensionTokens(
          s?.displayLabel || v.sizeLabel,
          t?.displayLabel || v.thicknessLabel,
          s?.length,
          s?.width,
          t?.value
        );
        dims.forEach((d) => variantDimensions.push(d));
      });

      const searchDoc = prepareSearchDocument({
        posDisplayName: product.posDisplayName || '',
        productLineName: product.productLineName || '',
        productName: product.name || '',
        sku: variantSkus.join(' '),
        brandName,
        categoryName,
        dimensions: variantDimensions,
        extraTexts: [product.code || '', ...variantPosNames],
      });

      return {
        product,
        categoryName,
        brandName,
        totalStock,
        minRetailPrice,
        variantsCount: productVariants.length,
        searchDoc,
      };
    });
  }, [products, variantsByProductId, variantStockMap, categoryMap, brandMap, sizeMap, thicknessMap]);

  // Filter & rank products based on smart search query and category pill
  const filteredProducts = useMemo(() => {
    let list = productDataList;

    if (selectedCategoryId !== 'ALL') {
      const targetCat = uniqueCategories.find((c) => String(c.id) === selectedCategoryId);
      const targetName = targetCat ? targetCat.name.trim().toLowerCase() : '';

      list = list.filter((item) => {
        const itemCatId = String(item.product.categoryId || '');
        if (itemCatId === selectedCategoryId) return true;
        if (targetName && item.categoryName.trim().toLowerCase() === targetName) return true;
        return false;
      });
    }

    const parsed = parseSearchQuery(searchQuery);
    if (parsed.tokens.length === 0) {
      return list;
    }

    const scored: Array<{ item: (typeof productDataList)[number]; score: number }> = [];
    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      const score = scoreSearchDocument(item.searchDoc, parsed);
      if (score !== null) {
        scored.push({ item, score });
      }
    }
    scored.sort((a, b) => b.score - a.score);
    return scored.map((s) => s.item);
  }, [productDataList, selectedCategoryId, searchQuery, uniqueCategories]);

  // Scroll active item into view
  const scrollActiveItemIntoView = useCallback((index: number) => {
    const el = itemRefs.current[index];
    if (el && listContainerRef.current) {
      el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }, []);

  // Keyboard navigation for Search Modal (Arrow Up/Down, Enter, Escape)
  useEffect(() => {
    if (!isOpen || configuringProduct) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setHighlightedIndex((prev) => {
          const next = prev < filteredProducts.length - 1 ? prev + 1 : 0;
          scrollActiveItemIntoView(next);
          return next;
        });
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setHighlightedIndex((prev) => {
          const next = prev > 0 ? prev - 1 : Math.max(0, filteredProducts.length - 1);
          scrollActiveItemIntoView(next);
          return next;
        });
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const selected = filteredProducts[highlightedIndex];
        if (selected) {
          if (onSelectProduct) {
            onSelectProduct(selected.product, searchQuery);
          } else {
            setConfiguringProduct(selected.product);
          }
        }
      } else if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, configuringProduct, filteredProducts, highlightedIndex, searchQuery, onClose, onSelectProduct, scrollActiveItemIntoView]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-900/60 backdrop-blur-xs select-none animate-in fade-in duration-150">
      {/* Main Search Modal (Matching Image 1) */}
      <div className="bg-white rounded-3xl shadow-2xl border border-slate-200/90 w-full max-w-2xl overflow-hidden flex flex-col max-h-[90vh] animate-in zoom-in-95 duration-150 relative">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-600">
              <Search className="w-4 h-4" />
            </div>
            <h2 className="text-lg font-bold text-slate-900 font-sans tracking-tight">
              Search Products
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-800 flex items-center justify-center transition-colors cursor-pointer"
            aria-label="Close dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search Input Box (Auto-focused) */}
        <div className="p-4 pb-2 shrink-0">
          <div className="relative flex items-center">
            <Search className="w-4 h-4 text-blue-500 absolute left-4 pointer-events-none" />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search products by name, size, brand, category..."
              className="w-full pl-11 pr-10 py-3 bg-white text-sm font-medium text-slate-900 placeholder:text-slate-400 border-2 border-blue-400/80 rounded-2xl focus:outline-hidden focus:border-blue-600 focus:ring-3 focus:ring-blue-500/15 transition-all shadow-xs"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-3.5 p-1 rounded-full text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Category Pills Filter Bar */}
        <div className="px-4 py-2 border-b border-slate-100 shrink-0">
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5">
            <button
              type="button"
              onClick={() => setSelectedCategoryId('ALL')}
              className={`px-4 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${selectedCategoryId === 'ALL'
                  ? 'bg-[#1877F2] text-white shadow-xs'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                }`}
            >
              All
            </button>
            {uniqueCategories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategoryId(String(cat.id))}
                className={`px-4 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${selectedCategoryId === String(cat.id)
                    ? 'bg-[#1877F2] text-white shadow-xs'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                  }`}
              >
                {cat.name}
              </button>
            ))}
          </div>
        </div>

        {/* Products List (Image 1 style with Keyboard Arrow Navigation) */}
        <div
          ref={listContainerRef}
          className="flex-1 overflow-y-auto p-4 space-y-2.5 min-h-[300px]"
        >
          {filteredProducts.length === 0 ? (
            <div className="py-16 text-center text-slate-400">
              <Package className="w-10 h-10 mx-auto mb-2 text-slate-300 stroke-[1.5]" />
              <p className="text-sm font-semibold text-slate-600">No matching products found</p>
              <p className="text-xs text-slate-400 mt-0.5">
                Try searching with another keyword or size (e.g. 78x72, Molty, Pillow)
              </p>
            </div>
          ) : (
            filteredProducts.map((item, idx) => {
              const isSelected = idx === highlightedIndex;
              const hasStock = item.totalStock > 0;

              return (
                <div
                  key={item.product.id}
                  ref={(el) => {
                    itemRefs.current[idx] = el;
                  }}
                  onClick={() => {
                    setHighlightedIndex(idx);
                    if (onSelectProduct) {
                      onSelectProduct(item.product);
                    } else {
                      setConfiguringProduct(item.product);
                    }
                  }}
                  className={`p-3.5 rounded-2xl transition-all cursor-pointer flex items-center justify-between gap-3 border ${isSelected
                      ? 'border-2 border-blue-500 bg-blue-50/40 shadow-xs ring-1 ring-blue-500/20'
                      : 'border-slate-200/90 bg-white hover:border-slate-300 hover:bg-slate-50/80'
                    }`}
                >
                  {/* Left: Product Icon & Meta */}
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-11 h-11 rounded-xl bg-slate-100 border border-slate-200/80 flex items-center justify-center text-slate-500 shrink-0">
                      <Package className="w-5 h-5 text-slate-600 stroke-[1.8]" />
                    </div>
                    <div className="min-w-0">
                      <h4 className="text-sm sm:text-base font-bold text-slate-900 truncate tracking-tight">
                        {item.product.name}
                      </h4>
                      <p className="text-xs text-slate-500 truncate mt-0.5 font-medium">
                        {item.categoryName} | {item.brandName}
                      </p>
                      <div className="flex items-center gap-2 mt-1">
                        <span
                          className={`text-xs font-bold ${hasStock ? 'text-emerald-600' : 'text-rose-600'
                            }`}
                        >
                          Stock: {item.totalStock}
                        </span>
                        {item.variantsCount > 1 && (
                          <span className="text-[11px] font-medium text-slate-400 bg-slate-100 px-1.5 py-0.2 rounded">
                            {item.variantsCount} Sizes
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Right: Retail Price & Add Button */}
                  <div className="flex items-center gap-4 shrink-0">
                    <div className="text-right">
                      <span className="text-xs text-slate-400 font-medium block">Retail:</span>
                      <span className="text-sm sm:text-base font-bold text-slate-900 font-sans">
                        Rs. {item.minRetailPrice > 0 ? item.minRetailPrice.toLocaleString() : '—'}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (onSelectProduct) {
                          onSelectProduct(item.product, searchQuery);
                        } else {
                          setConfiguringProduct(item.product);
                        }
                      }}
                      className="px-4 py-2 bg-[#1877F2] hover:bg-blue-700 active:scale-95 text-white text-xs sm:text-sm font-bold rounded-xl shadow-xs transition-all flex items-center gap-1.5 cursor-pointer"
                    >
                      <ShoppingCart className="w-3.5 h-3.5" />
                      <span>Add</span>
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer Navigation Tip */}
        <div className="px-5 py-2.5 bg-slate-50 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500 shrink-0">
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-1 font-medium">
              <kbd className="px-1.5 py-0.5 bg-white border border-slate-200 rounded text-[10px] font-bold shadow-2xs">
                ↑
              </kbd>
              <kbd className="px-1.5 py-0.5 bg-white border border-slate-200 rounded text-[10px] font-bold shadow-2xs">
                ↓
              </kbd>
              <span>to navigate</span>
            </span>
            <span className="hidden sm:flex items-center gap-1 font-medium">
              <kbd className="px-1.5 py-0.5 bg-white border border-slate-200 rounded text-[10px] font-bold shadow-2xs">
                ↵ Enter
              </kbd>
              <span>to select</span>
            </span>
          </div>
          <span className="font-semibold text-slate-600">
            {filteredProducts.length} Products
          </span>
        </div>

        {/* Nested Modal 2: Quantity, Size & Thickness Selection (Image 2 style) */}
        {configuringProduct && (
          <NestedItemConfigModal
            product={configuringProduct}
            variants={variantsByProductId.get(String(configuringProduct.id)) || []}
            categoryName={
              categoryMap.get(String(configuringProduct.categoryId))?.name ||
              configuringProduct.category?.name ||
              'Mattress'
            }
            brandName={
              brandMap.get(String(configuringProduct.brandId))?.name ||
              (configuringProduct as any).brand?.name ||
              'MoltyFoam'
            }
            sizes={sizes}
            thicknesses={thicknesses}
            variantStockMap={variantStockMap}
            saleType={saleType}
            searchQuery={searchQuery}
            onClose={() => setConfiguringProduct(null)}
            onConfirm={(cartItem) => {
              if (onAddToCart) {
                onAddToCart(cartItem);
              }
              setConfiguringProduct(null);
              onClose();
            }}
          />
        )}
      </div>
    </div>
  );
}

// =========================================================================
// Nested Configuration Modal matching Image 2 ("Enter Quantity")
// =========================================================================
interface NestedItemConfigModalProps {
  product: CatalogueProduct;
  variants: ProductVariant[];
  categoryName: string;
  brandName: string;
  sizes: MattressSize[];
  thicknesses: MattressThickness[];
  variantStockMap: Record<string, number>;
  saleType: SaleType;
  searchQuery?: string;
  onClose: () => void;
  onConfirm: (cartItem: POSCartItem) => void;
}

function NestedItemConfigModal({
  product,
  variants,
  categoryName,
  brandName,
  sizes,
  thicknesses,
  variantStockMap,
  saleType,
  searchQuery = '',
  onClose,
  onConfirm,
}: NestedItemConfigModalProps) {
  const isPillow = isPillowCategory(categoryName);
  const qtyInputRef = useRef<HTMLInputElement>(null);

  // Active variants for this product
  const activeVariants = useMemo(() => {
    return variants.filter((v) => v.status === 'ACTIVE' || !v.status);
  }, [variants]);

  // Unique sizes available for this product
  const availableSizes = useMemo(() => {
    if (isPillow) return [];
    const sizeMap = new Map<string, MattressSize>();
    activeVariants.forEach((v) => {
      const s = sizes.find((sz) => String(sz.id) === String(v.sizeId) || String((sz as any)._id) === String(v.sizeId));
      if (s) {
        sizeMap.set(String(s.id), s);
      }
    });
    return Array.from(sizeMap.values()).sort((a, b) => b.length * b.width - a.length * a.width);
  }, [activeVariants, sizes, isPillow]);

  // Selected Size State (Auto-select matching 3D/2D dimension from searchQuery when present)
  const queryDims = useMemo(() => extractQueryDimensions(searchQuery), [searchQuery]);
  const [selectedSizeId, setSelectedSizeId] = useState<string>(() => {
    if (queryDims.dim2d) {
      const matched = availableSizes.find(
        (s) =>
          `${s.length}x${s.width}` === queryDims.dim2d ||
          (s.displayLabel || '').toLowerCase().replace(/\s+/g, '').includes(queryDims.dim2d!)
      );
      if (matched) return String(matched.id);
    }
    return availableSizes[0]?.id || '';
  });

  // Available thicknesses for selected size
  const availableThicknesses = useMemo(() => {
    if (isPillow) return [];
    const thickMap = new Map<string, MattressThickness>();
    const matchingVariants = selectedSizeId
      ? activeVariants.filter((v) => String(v.sizeId) === selectedSizeId)
      : activeVariants;

    matchingVariants.forEach((v) => {
      const t = thicknesses.find((th) => String(th.id) === String(v.thicknessId) || String((th as any)._id) === String(v.thicknessId));
      if (t) {
        thickMap.set(String(t.id), t);
      }
    });
    return Array.from(thickMap.values()).sort((a, b) => a.value - b.value);
  }, [activeVariants, selectedSizeId, thicknesses, isPillow]);

  // Selected Thickness State (derived fallback avoids cascading set-state-in-effect)
  const [selectedThicknessId, setSelectedThicknessId] = useState<string>(() => {
    if (queryDims.thickness !== null) {
      const matched = availableThicknesses.find((t) => Number(t.value) === queryDims.thickness);
      if (matched) return String(matched.id);
    }
    return availableThicknesses[0]?.id || '';
  });

  const effectiveThicknessId = useMemo(() => {
    if (availableThicknesses.some((t) => String(t.id) === selectedThicknessId)) {
      return selectedThicknessId;
    }
    if (queryDims.thickness !== null) {
      const matched = availableThicknesses.find((t) => Number(t.value) === queryDims.thickness);
      if (matched) return String(matched.id);
    }
    return availableThicknesses[0]?.id ? String(availableThicknesses[0].id) : '';
  }, [availableThicknesses, selectedThicknessId, queryDims.thickness]);

  // Selected active variant
  const selectedVariant = useMemo(() => {
    if (isPillow) {
      return activeVariants[0] || null;
    }
    return (
      activeVariants.find(
        (v) =>
          String(v.sizeId) === selectedSizeId &&
          String(v.thicknessId) === effectiveThicknessId
      ) ||
      activeVariants[0] ||
      null
    );
  }, [activeVariants, selectedSizeId, effectiveThicknessId, isPillow]);

  // Quantity State
  const [quantity, setQuantity] = useState<number>(1);

  // Focus quantity input on open
  useEffect(() => {
    setTimeout(() => {
      qtyInputRef.current?.focus();
      qtyInputRef.current?.select();
    }, 60);
  }, []);

  // Compute live price & stock for selected variant
  const unitPrice = useMemo(() => {
    if (!selectedVariant) return 0;
    if (saleType === 'WHOLESALE') return selectedVariant.wholesalePrice || selectedVariant.retailPrice || 0;
    if (saleType === 'DISTRIBUTOR') return selectedVariant.distributorPrice || selectedVariant.wholesalePrice || 0;
    return selectedVariant.walkInPrice || selectedVariant.retailPrice || 0;
  }, [selectedVariant, saleType]);

  const availableStock = useMemo(() => {
    if (!selectedVariant) return 0;
    return variantStockMap[selectedVariant.id] ?? (selectedVariant as any).onHand ?? selectedVariant.stock ?? 0;
  }, [selectedVariant, variantStockMap]);

  // Add to cart handler
  const handleConfirmAddToCart = () => {
    if (!selectedVariant) return;

    const currentSize = sizes.find((s) => String(s.id) === String(selectedVariant.sizeId));
    const currentThick = thicknesses.find((t) => String(t.id) === String(selectedVariant.thicknessId));

    const sizeLabel = currentSize?.displayLabel || `${currentSize?.length || 0} × ${currentSize?.width || 0}`;
    const thicknessLabel = currentThick?.displayLabel || (currentThick?.value ? `${currentThick.value}"` : '');

    const validQty = Math.max(1, quantity);

    const cartItem: POSCartItem = {
      productId: String(product.id),
      productName: product.name,
      posDisplayName: product.posDisplayName || product.name,
      brandName,
      categoryName,
      variantId: String(selectedVariant.id),
      sku: selectedVariant.sku,
      sizeLabel,
      thicknessInches: currentThick?.value,
      thicknessLabel,
      unitPrice,
      quantity: validQty,
      lineTotal: unitPrice * validQty,
      availableStock,
      imageUrl: product.imageUrl,
    };

    onConfirm(cartItem);
  };

  // Keyboard shortcut listener for Enter and Escape inside nested modal
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        handleConfirmAddToCart();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  });

  return (
    <div className="absolute inset-0 z-50 flex items-center justify-center p-4 bg-slate-200/60 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="bg-white rounded-3xl shadow-2xl border border-slate-200/90 w-full max-w-md overflow-hidden animate-in zoom-in-95 duration-150">
        {/* Header matching Image 2 */}
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-600 font-mono text-xs font-bold">
              123
            </div>
            <div>
              <h3 className="font-bold text-base text-slate-900 font-sans tracking-tight">
                Enter Quantity
              </h3>
              <p className="text-[11px] text-slate-400 font-medium">
                Enter quantity and press Enter ↵
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-800 flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Product Details Card (Image 2 style) */}
        <div className="p-5 space-y-4">
          <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200/80">
            <h4 className="font-bold text-slate-900 text-base">
              {product.name}
            </h4>
            <div className="flex flex-wrap items-center gap-3 mt-1.5 text-xs font-semibold">
              <span className={availableStock > 0 ? 'text-emerald-700' : 'text-rose-700'}>
                Stock: {availableStock}
              </span>
              <span className="text-slate-400">•</span>
              <span className="text-slate-800">
                Retail: <strong className="text-slate-900">Rs. {unitPrice.toLocaleString()}</strong>
              </span>
            </div>
          </div>

          {/* Size Pills Selector (if not pillow) */}
          {!isPillow && availableSizes.length > 0 && (
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                Select Size:
              </label>
              <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto pr-1">
                {availableSizes.map((sz) => {
                  const isSelected = String(sz.id) === selectedSizeId;
                  return (
                    <button
                      key={sz.id}
                      type="button"
                      onClick={() => setSelectedSizeId(String(sz.id))}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${isSelected
                          ? 'bg-[#1877F2] text-white shadow-xs scale-102'
                          : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                        }`}
                    >
                      {sz.displayLabel || `${sz.length} × ${sz.width}`}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Thickness Pills Selector (if not pillow) */}
          {!isPillow && availableThicknesses.length > 0 && (
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                Select Thickness:
              </label>
              <div className="flex flex-wrap gap-2">
                {availableThicknesses.map((th) => {
                  const isSelected = String(th.id) === effectiveThicknessId;
                  return (
                    <button
                      key={th.id}
                      type="button"
                      onClick={() => setSelectedThicknessId(String(th.id))}
                      className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${isSelected
                          ? 'bg-[#1877F2] text-white shadow-xs scale-102'
                          : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                        }`}
                    >
                      {th.displayLabel || `${th.value}"`}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Quantity Input matching Image 2 */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-2">
              Quantity (Tadaad):
            </label>
            <div className="flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => setQuantity((prev) => Math.max(1, prev - 1))}
                className="w-12 h-12 rounded-2xl bg-slate-100 hover:bg-slate-200 active:scale-95 text-slate-700 flex items-center justify-center font-bold text-lg transition-transform cursor-pointer shadow-2xs"
              >
                <Minus className="w-5 h-5" />
              </button>

              <input
                ref={qtyInputRef}
                type="number"
                min={1}
                value={quantity}
                onChange={(e) => {
                  const val = parseInt(e.target.value, 10);
                  setQuantity(isNaN(val) ? 1 : Math.max(1, val));
                }}
                className="w-28 text-center py-2.5 text-2xl font-black text-blue-700 bg-slate-50 border-2 border-blue-400 rounded-2xl focus:outline-hidden focus:border-blue-600 focus:bg-white transition-all shadow-inner"
              />

              <button
                type="button"
                onClick={() => setQuantity((prev) => prev + 1)}
                className="w-12 h-12 rounded-2xl bg-slate-100 hover:bg-slate-200 active:scale-95 text-slate-700 flex items-center justify-center font-bold text-lg transition-transform cursor-pointer shadow-2xs"
              >
                <Plus className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Total Preview */}
          <div className="pt-2 text-center">
            <span className="text-xs text-slate-400 font-medium">Line Total: </span>
            <span className="text-base font-bold text-slate-900">
              Rs. {(unitPrice * Math.max(1, quantity)).toLocaleString()}
            </span>
          </div>

          {/* Bottom Action Buttons matching Image 2 */}
          <div className="flex items-center gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-3 bg-white hover:bg-slate-50 active:scale-98 text-slate-700 border border-slate-300 rounded-2xl text-xs sm:text-sm font-semibold transition-all cursor-pointer shadow-2xs"
            >
              Cancel (Esc)
            </button>
            <button
              type="button"
              onClick={handleConfirmAddToCart}
              className="flex-1 py-3 bg-[#1e3a8a] hover:bg-[#172554] active:scale-98 text-white rounded-2xl text-xs sm:text-sm font-bold transition-all cursor-pointer shadow-md flex items-center justify-center gap-1.5"
            >
              <span>Add to Cart</span>
              <CornerDownLeft className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

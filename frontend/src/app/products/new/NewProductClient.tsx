'use client';

import React, { useState, useMemo, useRef, useCallback } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  useGetBrandsQuery as useGetDemoBrandsQuery,
  useGetCategoriesQuery as useGetDemoCategoriesQuery,
  useGetSizesQuery as useGetDemoSizesQuery,
  useGetThicknessQuery as useGetDemoThicknessQuery,
} from '@/store/services/apiSlice';
import {
  useGetBrandsQuery as useGetBackendBrandsQuery,
  useGetCategoriesQuery as useGetBackendCategoriesQuery,
  useGetProductLinesQuery as useGetBackendProductLinesQuery,
  useGetSizesQuery as useGetBackendSizesQuery,
  useGetThicknessesQuery as useGetBackendThicknessesQuery,
  useGetBranchesQuery,
  useCreateProductWithVariantMutation,
  useGetSkuByIdQuery,
  useUpdateSkuMutation,
  Brand,
  Category,
  Size,
  Thickness,
  Branch,
  ProductVariant,
} from '@/store/services/catalogueApi';
import { useAppSelector, useAppDispatch } from '@/store';
import { setProductsPendingToast } from '@/store/slices/productsUiSlice';
import {
  productsRepository,
  variantsRepository,
  priceListsRepository,
} from '@/lib/demo-db';
import Toast, { ToastMessage } from '@/components/common/Toast';
import ProductFormSkeleton from '@/components/products/form/ProductFormSkeleton';
import ProductPricingSection from '@/components/products/form/ProductPricingSection';
import ProductPreviewCard from '@/components/products/form/ProductPreviewCard';
import {
  DEFAULT_PRODUCT_PRICING,
  ProductPricingState,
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
import {
  Package,
  Info,
  ArrowLeft,
  Save,
  Tag,
  CircleDot,
  Circle,
  AlertCircle,
} from 'lucide-react';

const getSizeLabel = (s?: { displayLabel?: string; name?: string; length?: number; width?: number; id?: string } | null): string => {
  if (!s) return '—';
  if (s.displayLabel) return s.displayLabel;
  if (s.name) return s.name;
  if (s.length && s.width) return `${s.length} × ${s.width}`;
  return s.id || '—';
};

const getThicknessLabel = (t?: { displayLabel?: string; value?: number; id?: string } | null): string => {
  if (!t) return '—';
  if (t.displayLabel) return t.displayLabel;
  if (t.value) return `${t.value} Inches`;
  return t.id || '—';
};

interface ProductLineOption {
  id: string;
  brandId: string;
  categoryId: string;
  name: string;
  code: string;
  imageUrl?: string;
}

interface EditingSkuData {
  id: string;
  sku: string;
  branchId?: string;
  productId?: string;
  product?: {
    id?: string;
    _id?: string;
    brandId?: unknown;
    brand?: unknown;
    categoryId?: unknown;
    category?: unknown;
    productLineId?: unknown;
    productLine?: unknown;
  };
  sizeId?: unknown;
  size?: unknown;
  thicknessId?: unknown;
  thickness?: unknown;
  listPrice?: number;
  purchasePrice?: number;
  purchaseDiscountPercent?: number;
  retailPrice?: number;
  retailMarkupPercent?: number;
  wholesalePrice?: number;
  wholesaleDiscountPercent?: number;
  distributorPrice?: number;
  distributorDiscountPercent?: number;
  stock?: number;
  minimumStock?: number;
}

interface ProductFormBodyProps {
  isEditMode: boolean;
  isBackendMode: boolean;
  editSku: string;
  editBranchId?: string;
  editingVariant: EditingSkuData | null;
  brands: Array<Brand | { id: string; name: string; code: string; hasThickness?: boolean }>;
  categories: Array<Category | { id: string; brandId: string; name: string; code: string }>;
  productLines: ProductLineOption[];
  sizes: Array<Size | { id: string; displayLabel?: string; name?: string; length?: number; width?: number }>;
  thicknesses: Array<Thickness | { id: string; displayLabel?: string; value?: number }>;
  branches: Branch[];
  defaultBranchId: string;
  isSuperAdmin: boolean;
  hasAssignedBranch: boolean;
}

function getInitialPricingFromVariant(v: EditingSkuData | null): ProductPricingState {
  if (!v) return DEFAULT_PRODUCT_PRICING;
  return {
    listPrice: v.listPrice ?? DEFAULT_PRODUCT_PRICING.listPrice,
    purchasePct: v.purchaseDiscountPercent ?? DEFAULT_PRODUCT_PRICING.purchasePct,
    purchasePrice: v.purchasePrice ?? DEFAULT_PRODUCT_PRICING.purchasePrice,
    retailPct: v.retailMarkupPercent ?? DEFAULT_PRODUCT_PRICING.retailPct,
    retailPrice: v.retailPrice ?? DEFAULT_PRODUCT_PRICING.retailPrice,
    wholesalePct: v.wholesaleDiscountPercent ?? DEFAULT_PRODUCT_PRICING.wholesalePct,
    wholesalePrice: v.wholesalePrice ?? DEFAULT_PRODUCT_PRICING.wholesalePrice,
    distributorPct: v.distributorDiscountPercent ?? DEFAULT_PRODUCT_PRICING.distributorPct,
    distributorPrice: v.distributorPrice ?? DEFAULT_PRODUCT_PRICING.distributorPrice,
  };
}

function ProductFormBody({
  isEditMode,
  isBackendMode,
  editSku,
  editBranchId,
  editingVariant,
  brands,
  categories,
  productLines,
  sizes,
  thicknesses,
  branches,
  defaultBranchId,
  isSuperAdmin,
  hasAssignedBranch,
}: ProductFormBodyProps) {
  const router = useRouter();
  const dispatch = useAppDispatch();

  const [createProductWithVariant] = useCreateProductWithVariantMutation();
  const [updateSku] = useUpdateSkuMutation();

  const editingProduct = useMemo(() => {
    if (!editingVariant) return null;
    if (editingVariant.product) return editingVariant.product;
    if (!isBackendMode && editingVariant.productId) {
      return productsRepository.getById(editingVariant.productId) || null;
    }
    return null;
  }, [editingVariant, isBackendMode]);

  const editingBrandIdStr = extractEntityId(
    editingProduct?.brandId || (editingProduct as { brand?: unknown } | null)?.brand
  );
  const editingCategoryIdStr = extractEntityId(
    editingProduct?.categoryId || (editingProduct as { category?: unknown } | null)?.category
  );
  const editingProductLineIdStr = extractEntityId(
    editingProduct?.productLineId || (editingProduct as { productLine?: unknown } | null)?.productLine
  );
  const editingSizeIdStr = extractEntityId(editingVariant?.sizeId || editingVariant?.size);
  const editingThicknessIdStr = extractEntityId(editingVariant?.thicknessId || editingVariant?.thickness);

  const [selectedBranchOverride, setSelectedBranchOverride] = useState<string>('');
  const [selectedBrandIdOverride, setSelectedBrandIdOverride] = useState<string>(() => editingBrandIdStr);
  const [selectedCategoryIdOverride, setSelectedCategoryIdOverride] = useState<string>(() => editingCategoryIdStr);
  const [selectedProductLineIdOverride, setSelectedProductLineIdOverride] = useState<string>(() => editingProductLineIdStr);
  const [selectedSizeIdOverride, setSelectedSizeIdOverride] = useState<string>(() => editingSizeIdStr);
  const [selectedThicknessIdOverride, setSelectedThicknessIdOverride] = useState<string>(() => editingThicknessIdStr);

  const selectedBranchId = selectedBranchOverride || defaultBranchId;

  const [pricing, setPricing] = useState<ProductPricingState>(() =>
    getInitialPricingFromVariant(editingVariant)
  );
  const [initialStock, setInitialStock] = useState<number | ''>(() =>
    editingVariant?.stock !== undefined ? editingVariant.stock : 0
  );
  const [minStockQty, setMinStockQty] = useState<number | ''>(() =>
    editingVariant?.minimumStock !== undefined ? editingVariant.minimumStock : 5
  );

  // Derived Brand
  const selectedBrandId = useMemo(() => {
    if (selectedBrandIdOverride) return selectedBrandIdOverride;
    if (editingBrandIdStr) return editingBrandIdStr;
    if (brands.length === 0) return '';
    const molty = brands.find((b) => b.name.toLowerCase().includes('molty')) || brands[0];
    return molty?.id || '';
  }, [brands, selectedBrandIdOverride, editingBrandIdStr]);

  // Categories filtered by selected brand
  const filteredCategories = useMemo(() => {
    if (!selectedBrandId) return [];
    return categories.filter((c) => String(c.brandId) === String(selectedBrandId));
  }, [categories, selectedBrandId]);

  // Derived Category
  const selectedCategoryId = useMemo(() => {
    if (
      selectedCategoryIdOverride &&
      filteredCategories.some((c) => String(c.id) === String(selectedCategoryIdOverride))
    ) {
      return selectedCategoryIdOverride;
    }
    if (
      editingCategoryIdStr &&
      !selectedBrandIdOverride &&
      filteredCategories.some((c) => String(c.id) === editingCategoryIdStr)
    ) {
      return editingCategoryIdStr;
    }
    return filteredCategories.length > 0 ? filteredCategories[0].id : '';
  }, [filteredCategories, selectedCategoryIdOverride, editingCategoryIdStr, selectedBrandIdOverride]);

  // Product Lines filtered by selected brand & category
  const filteredProductLines = useMemo(() => {
    if (!selectedBrandId || !selectedCategoryId) return [];
    return productLines.filter(
      (pl) => String(pl.brandId) === String(selectedBrandId) && String(pl.categoryId) === String(selectedCategoryId)
    );
  }, [productLines, selectedBrandId, selectedCategoryId]);

  // Derived Product Line
  const selectedProductLineId = useMemo(() => {
    if (
      selectedProductLineIdOverride &&
      filteredProductLines.some((pl) => String(pl.id) === String(selectedProductLineIdOverride))
    ) {
      return selectedProductLineIdOverride;
    }
    if (
      editingProductLineIdStr &&
      !selectedBrandIdOverride &&
      !selectedCategoryIdOverride &&
      filteredProductLines.some((pl) => String(pl.id) === editingProductLineIdStr)
    ) {
      return editingProductLineIdStr;
    }
    return filteredProductLines.length > 0 ? filteredProductLines[0].id : '';
  }, [
    filteredProductLines,
    selectedProductLineIdOverride,
    editingProductLineIdStr,
    selectedBrandIdOverride,
    selectedCategoryIdOverride,
  ]);

  // Derived Size
  const selectedSizeId = useMemo(() => {
    if (selectedSizeIdOverride) return selectedSizeIdOverride;
    if (editingSizeIdStr) return editingSizeIdStr;
    if (sizes.length === 0) return '';
    const defaultSize = sizes.find((s) => ((s as { displayLabel?: string; name?: string }).displayLabel || (s as { name?: string }).name || '').includes('78')) || sizes[0];
    return defaultSize?.id || '';
  }, [sizes, selectedSizeIdOverride, editingSizeIdStr]);

  const selectedBrand = useMemo(
    () => brands.find((b) => String(b.id) === String(selectedBrandId)),
    [brands, selectedBrandId]
  );
  const brandRequiresThickness = (selectedBrand as { hasThickness?: boolean } | undefined)?.hasThickness !== false;

  // Derived Thickness
  const selectedThicknessId = useMemo(() => {
    if (!brandRequiresThickness) {
      // Preserve legacy thickness if editing an existing variant without changing brand
      if (isEditMode && !selectedBrandIdOverride && editingThicknessIdStr) {
        return editingThicknessIdStr;
      }
      return '';
    }
    if (selectedThicknessIdOverride) return selectedThicknessIdOverride;
    if (editingThicknessIdStr) return editingThicknessIdStr;
    if (thicknesses.length === 0) return '';
    const defaultThick =
      thicknesses.find((t) => t.value === 5 || (t.displayLabel && t.displayLabel.includes('5'))) ||
      thicknesses[0];
    return defaultThick?.id || '';
  }, [
    brandRequiresThickness,
    isEditMode,
    selectedBrandIdOverride,
    thicknesses,
    selectedThicknessIdOverride,
    editingThicknessIdStr,
  ]);

  const selectedCategory = useMemo(
    () => categories.find((c) => String(c.id) === String(selectedCategoryId)),
    [categories, selectedCategoryId]
  );
  const selectedProductLine = useMemo(
    () => productLines.find((pl) => String(pl.id) === String(selectedProductLineId)),
    [productLines, selectedProductLineId]
  );
  const selectedSize = useMemo(
    () => sizes.find((s) => String(s.id) === String(selectedSizeId)),
    [sizes, selectedSizeId]
  );
  const selectedThickness = useMemo(
    () => thicknesses.find((t) => String(t.id) === String(selectedThicknessId)),
    [thicknesses, selectedThicknessId]
  );

  const autoProductName = useMemo(() => {
    if (selectedProductLine) return selectedProductLine.name;
    const brandName = selectedBrand?.name || 'Brand';
    const catName = selectedCategory?.name || 'Category';
    return `${brandName} - ${catName}`;
  }, [selectedProductLine, selectedBrand, selectedCategory]);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastCounter = useRef(0);

  const showToast = useCallback((type: 'success' | 'error' | 'info', title: string, message?: string) => {
    toastCounter.current += 1;
    setToast({
      id: `toast-${toastCounter.current}`,
      type,
      title,
      message,
    });
  }, []);

  // Memoized Bidirectional Pricing Handlers
  const handleListPriceChange = useCallback((v: number) => setPricing((p) => recalcFromListPrice(p, v)), []);
  const handlePurchasePctChange = useCallback((v: number) => setPricing((p) => recalcFromPurchasePct(p, v)), []);
  const handlePurchasePriceChange = useCallback((v: number) => setPricing((p) => recalcFromPurchasePrice(p, v)), []);
  const handleRetailPctChange = useCallback((v: number) => setPricing((p) => recalcFromRetailPct(p, v)), []);
  const handleRetailPriceChange = useCallback((v: number) => setPricing((p) => recalcFromRetailPrice(p, v)), []);
  const handleWholesalePctChange = useCallback((v: number) => setPricing((p) => recalcFromWholesalePct(p, v)), []);
  const handleWholesalePriceChange = useCallback((v: number) => setPricing((p) => recalcFromWholesalePrice(p, v)), []);
  const handleDistributorPctChange = useCallback((v: number) => setPricing((p) => recalcFromDistributorPct(p, v)), []);
  const handleDistributorPriceChange = useCallback((v: number) => setPricing((p) => recalcFromDistributorPrice(p, v)), []);

  const handleBrandChange = (newBrandId: string) => {
    setSelectedBrandIdOverride(newBrandId);
    setSelectedCategoryIdOverride('');
    setSelectedProductLineIdOverride('');
    const nextBrand = brands.find((b) => String(b.id) === String(newBrandId));
    if ((nextBrand as { hasThickness?: boolean } | undefined)?.hasThickness === false) {
      setSelectedThicknessIdOverride('');
    }
  };

  const handleCategoryChange = (newCategoryId: string) => {
    setSelectedCategoryIdOverride(newCategoryId);
    setSelectedProductLineIdOverride('');
  };

  const redirectToProductsWithToast = (title: string, message: string) => {
    dispatch(
      setProductsPendingToast({
        id: `prod-toast-${Date.now()}`,
        type: 'success',
        title,
        message,
      })
    );
    router.push('/products');
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();

    const safeStock = Number(initialStock) || 0;
    const safeMinStock = Number(minStockQty) || 0;

    // 1. EDIT MODE WORKFLOW
    if (isEditMode) {
      setIsSubmitting(true);
      try {
        let isBackendSaved = false;
        try {
          const skuIdToUpdate = editingVariant?.id || editSku;
          const backendRes = await updateSku({
            id: skuIdToUpdate,
            brandId: selectedBrandId,
            categoryId: selectedCategoryId,
            productLineId: selectedProductLineId || undefined,
            sizeId: selectedSizeId,
            thicknessId: brandRequiresThickness ? (selectedThicknessId || undefined) : undefined,
            branchId: editBranchId || editingVariant?.branchId || undefined,
            listPrice: pricing.listPrice,
            purchasePercent: pricing.purchasePct,
            purchasePrice: pricing.purchasePrice,
            retailPercent: pricing.retailPct,
            retailPrice: pricing.retailPrice,
            wholesalePercent: pricing.wholesalePct,
            wholesalePrice: pricing.wholesalePrice,
            distributorPercent: pricing.distributorPct,
            distributorPrice: pricing.distributorPrice,
            stock: safeStock,
            minimumStock: safeMinStock,
            reason: 'Product catalogue edit',
          }).unwrap();

          if (backendRes?.success) {
            isBackendSaved = true;
          }
        } catch (backendErr: unknown) {
          const errObj = backendErr as {
            status?: number | string;
            data?: { error?: { message?: string }; message?: string };
          };
          if (errObj?.status && errObj.status !== 'FETCH_ERROR') {
            const errDetail =
              errObj.data?.error?.message ||
              errObj.data?.message ||
              'Server rejected product update';
            showToast('error', 'Backend Update Error', errDetail);
            setIsSubmitting(false);
            return;
          }
        }

        if (isBackendSaved) {
          redirectToProductsWithToast(
            'Product Updated Successfully',
            'Product details, specifications, prices, and stock have been updated.'
          );
          return;
        }

        // Offline / demo fallback
        if (!isBackendMode && editingVariant) {
          try {
            variantsRepository.update(editingVariant.id, {
              retailPrice: pricing.retailPrice,
              wholesalePrice: pricing.wholesalePrice,
              sizeId: selectedSizeId,
              thicknessId: selectedThicknessId,
            } as Partial<ProductVariant>);
            if (editingVariant.productId) {
              productsRepository.update(editingVariant.productId, {
                brandId: selectedBrandId,
                categoryId: selectedCategoryId,
                name: autoProductName,
              });
            }
          } catch {
            // Ignore demo-db sync failure
          }
        }

        redirectToProductsWithToast(
          'Product Updated Successfully',
          'Product details, specifications, prices, and stock have been updated.'
        );
      } catch (err: unknown) {
        const error = err as Error;
        showToast('error', 'Update Failed', error.message || 'Could not update product.');
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    // 2. CREATE NEW PRODUCT WORKFLOW
    if (!selectedBranchId) {
      showToast('error', 'Branch Required', 'Please select a destination branch. Every product must belong to a branch.');
      return;
    }
    if (!selectedBrandId || !selectedCategoryId || !selectedSizeId || (brandRequiresThickness && !selectedThicknessId)) {
      showToast(
        'error',
        'Missing Information',
        brandRequiresThickness
          ? 'Please select brand, category, size and thickness.'
          : 'Please select brand, category and size.'
      );
      return;
    }
    if (!pricing.listPrice || pricing.listPrice <= 0) {
      showToast('error', 'Invalid Price', 'List Price must be greater than zero.');
      return;
    }
    if (!pricing.retailPrice || pricing.retailPrice <= 0) {
      showToast('error', 'Invalid Price', 'Retail Price must be greater than zero.');
      return;
    }

    setIsSubmitting(true);
    try {
      let createdVariantSku = '';
      let isBackendSaved = false;

      try {
        const backendRes = await createProductWithVariant({
          brandId: selectedBrandId,
          categoryId: selectedCategoryId,
          productLineId: selectedProductLineId || undefined,
          sizeId: selectedSizeId,
          thicknessId: brandRequiresThickness ? selectedThicknessId : undefined,
          destinationBranchId: selectedBranchId || undefined,
          targetBranchId: selectedBranchId || undefined,
          listPrice: pricing.listPrice,
          purchasePercent: pricing.purchasePct,
          purchasePrice: pricing.purchasePrice,
          retailPercent: pricing.retailPct,
          retailPrice: pricing.retailPrice,
          wholesalePercent: pricing.wholesalePct,
          wholesalePrice: pricing.wholesalePrice,
          distributorPercent: pricing.distributorPct,
          distributorPrice: pricing.distributorPrice,
          stock: safeStock,
          minimumStock: safeMinStock,
        }).unwrap();

        if (backendRes?.success && backendRes.data?.variant) {
          isBackendSaved = true;
          createdVariantSku = backendRes.data.variant.sku;
        }
      } catch (backendErr: unknown) {
        const errObj = backendErr as {
          status?: number | string;
          data?: { error?: { message?: string }; message?: string };
        };
        if (errObj?.status && errObj.status !== 'FETCH_ERROR') {
          const errDetail =
            errObj.data?.error?.message ||
            errObj.data?.message ||
            'Server rejected product creation';
          showToast('error', 'Backend Validation Error', errDetail);
          setIsSubmitting(false);
          return;
        }
      }

      if (isBackendSaved) {
        redirectToProductsWithToast(
          'Product Saved Successfully',
          `${autoProductName} (${createdVariantSku}) saved to catalogue with ${safeStock} opening stock.`
        );
        return;
      }

      // Demo-mode persistence fallback
      let product = productsRepository.getAll().find(
        (p) => p.brandId === selectedBrandId && p.categoryId === selectedCategoryId
      );

      if (!product) {
        const brandCode = selectedBrand?.code || 'MF';
        const catCode = selectedCategory?.name.substring(0, 2).toUpperCase() || 'UL';
        product = productsRepository.create({
          name: autoProductName,
          code: `${brandCode}-${catCode}`,
          brandId: selectedBrandId,
          categoryId: selectedCategoryId,
          description: `${autoProductName} high density foam mattress`,
          status: 'active',
        });
      }

      const brandCode = (selectedBrand?.code || 'MF').toUpperCase();
      const catPart = (selectedCategory?.name || 'UL').replace(/[^A-Za-z0-9]/g, '').substring(0, 2).toUpperCase();
      const sizeWithDims = selectedSize as { length?: number; width?: number; displayLabel?: string; name?: string } | undefined;
      const sizeClean = sizeWithDims
        ? (sizeWithDims.length && sizeWithDims.width
          ? `${sizeWithDims.length}X${sizeWithDims.width}`
          : (sizeWithDims.displayLabel || sizeWithDims.name || '78x78').split('(')[0].replace(/[^0-9xX]/g, '').toUpperCase())
        : '78X78';
      const thickClean = brandRequiresThickness
        ? (selectedThickness?.value?.toString() || selectedThickness?.displayLabel || '5').replace(/[^0-9]/g, '')
        : '';
      const baseSku = createdVariantSku || (thickClean ? `${brandCode}-${catPart}-${sizeClean}-${thickClean}` : `${brandCode}-${catPart}-${sizeClean}`);

      let existingVariant = variantsRepository.getBySku(baseSku);
      if (!existingVariant) {
        const found = variantsRepository.getAll().find(
          (v) => v.productId === product!.id && v.sizeId === selectedSizeId && v.thicknessId === selectedThicknessId
        );
        if (found) existingVariant = found;
      }

      let variantId = existingVariant?.id;

      if (existingVariant) {
        variantsRepository.update(existingVariant.id, {
          retailPrice: pricing.retailPrice,
          wholesalePrice: pricing.wholesalePrice,
        });
      } else {
        const createdVariant = variantsRepository.create({
          productId: product.id,
          sizeId: selectedSizeId,
          thicknessId: selectedThicknessId,
          sku: baseSku,
          retailPrice: pricing.retailPrice,
          wholesalePrice: pricing.wholesalePrice,
          status: 'ACTIVE',
        });
        variantId = createdVariant.id;
      }

      if (variantId) {
        priceListsRepository.setPrice('WALK_IN', variantId, pricing.retailPrice);
        priceListsRepository.setPrice('WHOLESALE', variantId, pricing.wholesalePrice);
        priceListsRepository.setPrice('DISTRIBUTOR', variantId, pricing.distributorPrice);
      }

      redirectToProductsWithToast(
        'Product Saved Successfully',
        `${autoProductName} (${baseSku}) saved to catalogue with ${safeStock} opening stock.`
      );
    } catch (err: unknown) {
      showToast(
        'error',
        editingVariant ? 'Error Updating Product' : 'Error Saving Product',
        (err as Error)?.message || 'Could not save product.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
      {/* Top Breadcrumb & Title */}
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          <Link
            href="/products"
            className="p-2 bg-white hover:bg-gray-100 border border-gray-200 rounded-xl text-gray-600 transition-colors cursor-pointer"
            title="Back to Products"
            aria-label="Back to Products"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <h1 className="text-2xl font-bold text-gray-900 tracking-tight font-sans">
              {editingVariant ? 'Edit Product' : 'Add New Product'}
            </h1>
            <p className="text-xs text-gray-500 font-sans">
              {editingVariant
                ? `Modify specifications, pricing and stock for SKU ${editingVariant.sku}`
                : 'Create a new mattress product and variant with pricing and initial stock'}
            </p>
          </div>
        </div>
      </div>

      {/* Two Column Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start font-sans">
        {/* Left Column: Product Details Form */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-gray-200/80 p-6 shadow-2xs space-y-6">
          <div className="flex items-center gap-2.5 pb-3 border-b border-gray-100">
            <span className="p-1.5 bg-blue-50 text-brand-blue rounded-lg">
              <Package className="w-5 h-5" />
            </span>
            <h2 id="product-form-heading" className="text-base font-bold text-gray-900 tracking-tight">
              Product Details
            </h2>
          </div>

          <form onSubmit={handleSaveProduct} aria-labelledby="product-form-heading" className="space-y-6">
            {isEditMode && (
              <div className="p-3.5 bg-blue-50/90 border border-blue-200 rounded-xl flex items-center justify-between text-xs text-blue-900 font-medium">
                <div className="flex items-center gap-2">
                  <Tag className="w-4 h-4 text-brand-blue shrink-0" />
                  <span>Editing Product SKU: <strong className="font-mono">{editingVariant?.sku || editSku}</strong></span>
                </div>
                <span className="px-2.5 py-0.5 bg-blue-100 text-brand-blue rounded-full font-bold text-[10px] uppercase">
                  Edit Mode
                </span>
              </div>
            )}

            {/* Target Branch Assignment */}
            {branches && branches.length > 0 && !isEditMode && (
              <div className="space-y-2 pb-1 border-b border-gray-100">
                <div className="flex items-center gap-2">
                  <label htmlFor="product-destination-branch" className="text-sm font-bold text-gray-900">
                    Destination Branch
                  </label>
                  <span className="text-xs text-gray-400 font-normal">
                    (Branch catalogue and initial opening stock location)
                  </span>
                </div>
                <div>
                  <select
                    id="product-destination-branch"
                    name="destinationBranchId"
                    value={selectedBranchId}
                    onChange={(e) => setSelectedBranchOverride(e.target.value)}
                    disabled={!isSuperAdmin && hasAssignedBranch}
                    required
                    className="w-full px-3.5 py-2.5 bg-blue-50/50 border border-blue-200 rounded-xl text-sm font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-brand-blue cursor-pointer disabled:bg-gray-100 disabled:cursor-not-allowed"
                  >
                    <option value="">-- Select Destination Branch (Required) * --</option>
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name} ({b.code || b.shopNumber})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {/* Step 1: Brand */}
            <div className="space-y-2">
              <div className="flex items-center gap-2.5">
                <span className="text-sm font-bold text-gray-900">Brand</span>
              </div>
              <div>
                <label htmlFor="product-brand" className="block text-xs font-semibold text-gray-600 mb-1.5">
                  Select Brand <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <select
                    id="product-brand"
                    name="brandId"
                    required
                    value={selectedBrandId}
                    onChange={(e) => handleBrandChange(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-white border border-gray-200 rounded-xl text-sm font-semibold text-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-brand-blue cursor-pointer appearance-none pr-10"
                  >
                    {brands.map((brand) => (
                      <option key={brand.id} value={brand.id}>
                        {brand.name}
                      </option>
                    ))}
                  </select>
                  <div className="absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none text-gray-400">
                    ▼
                  </div>
                </div>
              </div>
            </div>

            {/* Step 2: Category */}
            <div className="space-y-2">
              <div className="flex items-baseline gap-2">
                <span className="text-sm font-bold text-gray-900">Category</span>
                <span className="text-xs text-gray-400 font-normal">
                  (Based on selected brand)
                </span>
              </div>
              <div>
                <label htmlFor="product-category" className="block text-xs font-semibold text-gray-600 mb-1.5">
                  Select Category <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <select
                    id="product-category"
                    name="categoryId"
                    required
                    value={selectedCategoryId}
                    onChange={(e) => handleCategoryChange(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-white border border-gray-200 rounded-xl text-sm font-semibold text-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-brand-blue cursor-pointer appearance-none pr-10"
                  >
                    {filteredCategories.length > 0 ? (
                      filteredCategories.map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.name}
                        </option>
                      ))
                    ) : (
                      <option value="">No categories for this brand</option>
                    )}
                  </select>
                  <div className="absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none text-gray-400">
                    ▼
                  </div>
                </div>
              </div>
            </div>

            {/* Step 2.5: Product Line */}
            <div className="space-y-2">
              <div className="flex items-baseline gap-2">
                <span className="text-sm font-bold text-gray-900">Product Line</span>
                <span className="text-xs text-gray-400 font-normal">
                  (Sub-category / Model e.g. Crest, Bravo, Molty)
                </span>
              </div>
              <div>
                <label htmlFor="product-line" className="block text-xs font-semibold text-gray-600 mb-1.5">
                  Select Product Line <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <select
                    id="product-line"
                    name="productLineId"
                    value={selectedProductLineId}
                    onChange={(e) => setSelectedProductLineIdOverride(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-white border border-gray-200 rounded-xl text-sm font-semibold text-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-brand-blue cursor-pointer appearance-none pr-10"
                  >
                    {filteredProductLines.length > 0 ? (
                      filteredProductLines.map((pl) => (
                        <option key={pl.id} value={pl.id}>
                          {pl.name} ({pl.code})
                        </option>
                      ))
                    ) : (
                      <option value="">No product lines configured for this category</option>
                    )}
                  </select>
                  <div className="absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none text-gray-400">
                    ▼
                  </div>
                </div>
                {filteredProductLines.length === 0 && (
                  <p className="text-[11px] text-amber-600 mt-1">
                    Tip: Configure product lines in{' '}
                    <Link href="/settings/products" className="underline font-semibold">
                      Product Settings
                    </Link>{' '}
                    first.
                  </p>
                )}
              </div>
            </div>

            {/* Step 3: Size */}
            <fieldset className="space-y-2">
              <legend className="flex items-baseline gap-2 text-sm font-bold text-gray-900">
                <span>Size</span>
                <span className="text-xs text-gray-400 font-normal">
                  (Based on selected category)
                </span>
              </legend>
              <div>
                <span className="block text-xs font-semibold text-gray-600 mb-2">
                  Select Size <span className="text-red-500">*</span>
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {sizes.map((s) => {
                    const isSelected = selectedSizeId === s.id;
                    return (
                      <button
                        type="button"
                        key={s.id}
                        aria-pressed={isSelected}
                        onClick={() => setSelectedSizeIdOverride(s.id)}
                        className={`flex items-center gap-2.5 px-4 py-3 rounded-xl border text-sm font-semibold cursor-pointer transition-all text-left ${
                          isSelected
                            ? 'bg-blue-50/70 border-brand-blue text-blue-900 ring-1 ring-blue-500/30'
                            : 'bg-white border-gray-200 text-gray-700 hover:border-gray-300'
                        }`}
                      >
                        {isSelected ? (
                          <CircleDot className="w-4 h-4 text-brand-blue shrink-0" />
                        ) : (
                          <Circle className="w-4 h-4 text-gray-300 shrink-0" />
                        )}
                        <span>{getSizeLabel(s)}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </fieldset>

            {/* Step 4: Thickness */}
            {brandRequiresThickness ? (
              <fieldset className="space-y-2">
                <legend className="flex items-baseline gap-2 text-sm font-bold text-gray-900">
                  <span>Thickness</span>
                  <span className="text-xs text-gray-400 font-normal">
                    (Based on selected size)
                  </span>
                </legend>
                <div>
                  <span className="block text-xs font-semibold text-gray-600 mb-2">
                    Select Thickness <span className="text-red-500">*</span>
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {thicknesses.map((t) => {
                      const isSelected = selectedThicknessId === t.id;
                      return (
                        <button
                          type="button"
                          key={t.id}
                          aria-pressed={isSelected}
                          onClick={() => setSelectedThicknessIdOverride(t.id)}
                          className={`flex items-center gap-2.5 px-4 py-3 rounded-xl border text-sm font-semibold cursor-pointer transition-all text-left ${
                            isSelected
                              ? 'bg-blue-50/70 border-brand-blue text-blue-900 ring-1 ring-blue-500/30'
                              : 'bg-white border-gray-200 text-gray-700 hover:border-gray-300'
                          }`}
                        >
                          {isSelected ? (
                            <CircleDot className="w-4 h-4 text-brand-blue shrink-0" />
                          ) : (
                            <Circle className="w-4 h-4 text-gray-300 shrink-0" />
                          )}
                          <span>{getThicknessLabel(t)}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </fieldset>
            ) : (
              <div className="p-3.5 bg-slate-50 border border-dashed border-slate-200 rounded-xl flex items-center justify-between text-xs text-slate-500">
                <span className="font-semibold text-slate-700">Thickness Specification</span>
                <span className="bg-slate-200/80 text-slate-700 px-2.5 py-0.5 rounded-full font-medium text-[11px]">
                  Not applicable for Brand &quot;{selectedBrand?.name || 'Selected Brand'}&quot;
                </span>
              </div>
            )}

            {/* Auto Product Name */}
            <div className="space-y-3">
              <div className="p-3 bg-blue-50/80 border border-blue-200/80 rounded-xl flex items-center gap-2.5 text-xs text-blue-900 font-medium">
                <Info className="w-4 h-4 text-brand-blue shrink-0" />
                <span>Product Name will be set automatically based on Brand and Category.</span>
              </div>

              <div>
                <label htmlFor="auto-product-name" className="block text-xs font-semibold text-gray-600 mb-1.5">
                  Product Name
                </label>
                <input
                  id="auto-product-name"
                  type="text"
                  readOnly
                  value={autoProductName}
                  className="w-full px-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm font-bold text-gray-700 select-none cursor-not-allowed"
                />
              </div>
            </div>

            {/* Modular Memoized Pricing & Initial Stock Section */}
            <ProductPricingSection
              pricing={pricing}
              initialStock={initialStock}
              minStockQty={minStockQty}
              onListPriceChange={handleListPriceChange}
              onPurchasePctChange={handlePurchasePctChange}
              onPurchasePriceChange={handlePurchasePriceChange}
              onRetailPctChange={handleRetailPctChange}
              onRetailPriceChange={handleRetailPriceChange}
              onWholesalePctChange={handleWholesalePctChange}
              onWholesalePriceChange={handleWholesalePriceChange}
              onDistributorPctChange={handleDistributorPctChange}
              onDistributorPriceChange={handleDistributorPriceChange}
              onInitialStockChange={setInitialStock}
              onMinStockQtyChange={setMinStockQty}
            />

            {/* Action Buttons */}
            <div className="pt-4 border-t border-gray-100 flex items-center justify-between gap-3">
              <Link
                href="/products"
                className="px-5 py-2.5 border border-gray-200 hover:bg-gray-100 text-gray-700 rounded-xl text-sm font-semibold transition-colors cursor-pointer"
              >
                Cancel
              </Link>

              <button
                type="submit"
                disabled={isSubmitting}
                className="flex items-center gap-2 px-6 py-2.5 bg-brand-blue hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl text-sm font-bold shadow-xs transition-colors cursor-pointer"
              >
                {isSubmitting ? (
                  <>
                    <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>{editingVariant ? 'Updating Product...' : 'Saving Product...'}</span>
                  </>
                ) : (
                  <>
                    <Save className="w-4 h-4" />
                    <span>{editingVariant ? 'Update Product' : 'Save Product'}</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </div>

        {/* Right Column: Sticky Live Preview */}
        <ProductPreviewCard
          autoProductName={autoProductName}
          imageUrl={selectedProductLine?.imageUrl}
          brandName={selectedBrand?.name}
          categoryName={selectedCategory?.name}
          sizeLabel={getSizeLabel(selectedSize)}
          brandRequiresThickness={brandRequiresThickness}
          thicknessLabel={getThicknessLabel(selectedThickness)}
          pricing={pricing}
          initialStock={initialStock}
          minStockQty={minStockQty}
        />
      </div>

      <Toast toast={toast} onClose={() => setToast(null)} />
    </>
  );
}

export default function NewProductClient() {
  const searchParams = useSearchParams();
  const editSku = searchParams?.get('edit') || '';
  const editBranchIdParam = searchParams?.get('branchId') || '';

  const currentUser = useAppSelector((state) => state.auth.currentUser);
  const persistedBranchId = useAppSelector((state) => state.productsUi.selectedBranchId);
  const isSuperAdmin = currentUser?.role === 'SUPER_ADMIN';
  const isBackendMode = process.env.NEXT_PUBLIC_DATA_MODE === 'backend';
  const isEditMode = Boolean(editSku);
  const effectiveEditBranchId = editBranchIdParam || (!isSuperAdmin ? currentUser?.assignedBranchId : persistedBranchId) || undefined;

  // Backend master data queries (skipped in demo mode)
  const { data: backendBrands = [] } = useGetBackendBrandsQuery(undefined, { skip: !isBackendMode });
  const { data: backendCategories = [] } = useGetBackendCategoriesQuery(undefined, { skip: !isBackendMode });
  const { data: backendProductLines = [] } = useGetBackendProductLinesQuery(undefined, { skip: !isBackendMode });
  const { data: backendSizes = [] } = useGetBackendSizesQuery(undefined, { skip: !isBackendMode });
  const { data: backendThicknesses = [] } = useGetBackendThicknessesQuery(undefined, { skip: !isBackendMode });
  const { data: branches = [] } = useGetBranchesQuery(undefined, {
    skip: isEditMode || !isSuperAdmin || !isBackendMode,
  });

  // Demo master data queries (strictly skipped in backend mode!)
  const { data: demoBrands = [] } = useGetDemoBrandsQuery(undefined, { skip: isBackendMode });
  const { data: demoCategories = [] } = useGetDemoCategoriesQuery(undefined, { skip: isBackendMode });
  const { data: demoSizes = [] } = useGetDemoSizesQuery(undefined, { skip: isBackendMode });
  const { data: demoThicknesses = [] } = useGetDemoThicknessQuery(undefined, { skip: isBackendMode });

  const brands = useMemo(
    () => (isBackendMode ? backendBrands : demoBrands),
    [isBackendMode, backendBrands, demoBrands]
  );
  const categories = useMemo(
    () => (isBackendMode ? backendCategories : demoCategories),
    [isBackendMode, backendCategories, demoCategories]
  );
  const sizes = useMemo(
    () => (isBackendMode ? backendSizes : demoSizes),
    [isBackendMode, backendSizes, demoSizes]
  );
  const thicknesses = useMemo(
    () => (isBackendMode ? backendThicknesses : demoThicknesses),
    [isBackendMode, backendThicknesses, demoThicknesses]
  );

  const productLines: ProductLineOption[] = useMemo(() => {
    const raw = Array.isArray(backendProductLines)
      ? backendProductLines
      : ((backendProductLines as unknown as { data?: unknown[] })?.data || []);
    return raw.map((item) => {
      const pl = item as {
        id?: string;
        _id?: string;
        brandId?: string | { _id?: string };
        categoryId?: string | { _id?: string };
        name?: string;
        code?: string;
        imageUrl?: string;
      };
      return {
        id: String(pl.id || pl._id || ''),
        brandId: String(typeof pl.brandId === 'object' && pl.brandId !== null ? pl.brandId._id : pl.brandId || ''),
        categoryId: String(typeof pl.categoryId === 'object' && pl.categoryId !== null ? pl.categoryId._id : pl.categoryId || ''),
        name: pl.name || '',
        code: pl.code || '',
        imageUrl: pl.imageUrl || '',
      };
    });
  }, [backendProductLines]);

  const {
    data: skuResponse,
    isLoading: isLoadingSku,
    isError: isSkuError,
  } = useGetSkuByIdQuery(
    effectiveEditBranchId ? { id: editSku, branchId: effectiveEditBranchId } : editSku,
    { skip: !editSku || !isBackendMode }
  );
  const backendSku = skuResponse?.data;

  const editingVariant: EditingSkuData | null = useMemo(() => {
    if (!editSku) return null;
    if (isBackendMode) {
      return (backendSku as EditingSkuData | undefined) || null;
    }
    return (variantsRepository.getBySku(editSku) as EditingSkuData | null) || null;
  }, [editSku, isBackendMode, backendSku]);

  const defaultBranchId = useMemo(() => {
    if (!isSuperAdmin) {
      return currentUser?.assignedBranchId || (currentUser as { branchId?: string })?.branchId || '';
    }
    if (persistedBranchId) return persistedBranchId;
    if (branches.length > 0) {
      const dura = branches.find(
        (b) => b.name?.toLowerCase().includes('dura') || b.code?.toLowerCase().includes('312')
      );
      return dura ? dura.id : branches[0].id;
    }
    return '';
  }, [isSuperAdmin, currentUser, persistedBranchId, branches]);

  // Show clean skeleton while Edit mode SKU loads (prevents flashing default values!)
  if (isEditMode && isBackendMode && isLoadingSku && !editingVariant) {
    return <ProductFormSkeleton />;
  }

  if (isEditMode && isBackendMode && isSkuError && !editingVariant) {
    return (
      <div className="max-w-lg mx-auto mt-10 bg-white rounded-2xl border border-rose-200 p-8 text-center shadow-2xs font-sans">
        <AlertCircle className="w-10 h-10 text-rose-500 mx-auto mb-3" />
        <h2 className="text-lg font-bold text-gray-900">Product SKU Not Found</h2>
        <p className="text-xs text-gray-500 mt-1">
          Could not load product details for <span className="font-mono font-semibold">{editSku}</span>.
        </p>
        <Link
          href="/products"
          className="mt-5 inline-flex items-center gap-2 px-4 py-2 bg-brand-blue text-white rounded-xl text-xs font-bold hover:bg-blue-700 transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Products</span>
        </Link>
      </div>
    );
  }

  const formKey = isEditMode
    ? `edit-${editingVariant?.id || editSku}`
    : 'create-product';

  return (
    <ProductFormBody
      key={formKey}
      isEditMode={isEditMode}
      isBackendMode={isBackendMode}
      editSku={editSku}
      editBranchId={effectiveEditBranchId}
      editingVariant={editingVariant}
      brands={brands}
      categories={categories}
      productLines={productLines}
      sizes={sizes}
      thicknesses={thicknesses}
      branches={branches}
      defaultBranchId={defaultBranchId}
      isSuperAdmin={isSuperAdmin}
      hasAssignedBranch={Boolean(currentUser?.assignedBranchId || (currentUser as { branchId?: string })?.branchId)}
    />
  );
}

import { createApi, fetchBaseQuery } from '@reduxjs/toolkit/query/react';
import { Branch } from '@/types';
export type { Branch };

export interface Brand {
  _id?: string;
  id: string;
  name: string;
  code: string;
  hasThickness?: boolean;
  status: 'ACTIVE' | 'INACTIVE';
  description?: string;
  createdAt?: string;
}

export interface Category {
  _id?: string;
  id: string;
  brandId: string;
  name: string;
  code: string;
  status: 'ACTIVE' | 'INACTIVE';
  description?: string;
  createdAt?: string;
}

export interface ProductLine {
  _id?: string;
  id: string;
  brandId: string;
  categoryId: string;
  brand?: Brand;
  category?: Category;
  name: string;
  code: string;
  status: 'ACTIVE' | 'INACTIVE';
  description?: string;
  createdAt?: string;
}

export interface Size {
  _id?: string;
  id: string;
  name?: string;
  displayLabel: string;
  length: number;
  width: number;
  unit: string;
  status: 'ACTIVE' | 'INACTIVE';
}

export interface Thickness {
  _id?: string;
  id: string;
  value: number;
  unit: string;
  displayLabel: string;
  status: 'ACTIVE' | 'INACTIVE';
}

export interface ProductVariant {
  _id?: string;
  id: string;
  productId: string;
  sku: string;
  posDisplayName?: string;
  notes?: string;
  sizeId: string;
  thicknessId: string;
  size?: Size;
  thickness?: Thickness;
  product?: Product;
  listPrice: number;
  purchasePrice: number;
  retailPrice: number;
  wholesalePrice: number;
  distributorPrice?: number;
  purchaseDiscountPercent?: number;
  retailMarkupPercent?: number;
  wholesaleDiscountPercent?: number;
  distributorDiscountPercent?: number;
  status: 'ACTIVE' | 'INACTIVE';
  initialStockCommitted?: boolean;
}

export interface Product {
  _id?: string;
  id: string;
  name: string;
  posDisplayName?: string;
  code: string;
  brandId: string;
  categoryId: string;
  productLineId?: string;
  productLine?: ProductLine;
  imageUrl?: string;
  brand?: Brand;
  category?: Category;
  description?: string;
  variantsCount?: number;
  variants?: ProductVariant[];
  status: 'ACTIVE' | 'INACTIVE';
}

export interface PaginationMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface PaginatedResponse<T> {
  success: boolean;
  data: T[];
  pagination: PaginationMeta;
  counts?: {
    total: number;
    active: number;
    inactive: number;
  };
}

export interface ApiResponse<T> {
  success: boolean;
  data: T;
  message?: string;
}

export interface CreateProductRequest {
  brandId: string;
  categoryId: string;
  productLineId?: string;
  sizeId: string;
  thicknessId?: string;
  listPrice: number;
  purchasePercent?: number;
  purchasePrice?: number;
  retailPercent?: number;
  retailPrice?: number;
  wholesalePercent?: number;
  wholesalePrice?: number;
  distributorPercent?: number;
  distributorPrice?: number;
  initialStock?: number;
  minimumStock?: number;
  stock?: number;
  targetBranchId?: string;
  destinationBranchId?: string;
  imageUrl?: string;
}

export interface UpdatePricesRequest {
  id: string;
  brandId?: string;
  categoryId?: string;
  productLineId?: string;
  sizeId?: string;
  thicknessId?: string;
  branchId?: string;
  listPrice: number;
  purchasePercent?: number;
  purchasePrice?: number;
  retailPercent?: number;
  retailPrice?: number;
  wholesalePercent?: number;
  wholesalePrice?: number;
  distributorPercent?: number;
  distributorPrice?: number;
  stock?: number;
  minimumStock?: number;
  status?: 'ACTIVE' | 'INACTIVE';
  reason?: string;
  imageUrl?: string;
}

export type UpdateSkuRequest = UpdatePricesRequest;
export type GetSkuByIdArg = string | { id: string; branchId?: string };

function normalizeSkuRecord(v: any): ProductVariant & Record<string, any> {
  const pId = String(v.productId?._id || v.productId || v.product?._id || v.product?.id || '');
  const bId = String(v.brandId?._id || v.brandId || v.brand?._id || v.brand?.id || v.product?.brandId || '');
  const cId = String(v.categoryId?._id || v.categoryId || v.category?._id || v.category?.id || v.product?.categoryId || '');
  const plId = String(v.productLineId?._id || v.productLineId || v.productLine?._id || v.productLine?.id || v.product?.productLineId || '');
  const sId = String(v.sizeId?._id || v.sizeId || v.size?._id || v.size?.id || '');
  const tId = String(v.thicknessId?._id || v.thicknessId || v.thickness?._id || v.thickness?.id || '');
  const retPrice = v.retailPrice || v.walkInPrice || 0;
  return {
    ...v,
    id: v.id || v._id || '',
    productId: pId,
    brandId: bId,
    categoryId: cId,
    productLineId: plId,
    sizeId: sId,
    thicknessId: tId,
    retailPrice: retPrice,
    walkInPrice: v.walkInPrice || retPrice,
    stock: v.stock !== undefined ? v.stock : v.onHand !== undefined ? v.onHand : 0,
    onHand: v.onHand !== undefined ? v.onHand : v.stock !== undefined ? v.stock : 0,
  };
}

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5001/api/v1';

export const catalogueApi = createApi({
  reducerPath: 'catalogueApi',
  baseQuery: fetchBaseQuery({
    baseUrl: API_BASE_URL,
    credentials: 'include',
  }),
  tagTypes: ['Branch', 'Brand', 'Category', 'ProductLine', 'Size', 'Thickness', 'Product', 'Variant', 'PriceHistory'],
  endpoints: (builder) => ({
    getBranches: builder.query<Branch[], void>({
      query: () => '/branches',
      keepUnusedDataFor: 86400,
      transformResponse: (response: ApiResponse<Branch[]>) =>
        (response.data || []).map((b) => ({
          ...b,
          id: b.id || b._id || '',
        })),
      providesTags: ['Branch'],
    }),

    createBranch: builder.mutation<
      Branch,
      {
        name: string;
        code: string;
        shopNumber: string;
        type?: string;
        city?: string;
        address: string;
        phone: string;
        loginId: string;
        password?: string;
        email?: string;
        managerId?: string;
        targetMonthlySales?: number;
        imageUrl?: string;
        settings?: Record<string, boolean>;
      }
    >({
      query: (body) => ({
        url: '/admin/branches',
        method: 'POST',
        body,
      }),
      transformResponse: (response: ApiResponse<Branch>) => response.data,
      invalidatesTags: ['Branch'],
    }),

    resetBranchPassword: builder.mutation<
      { success: boolean; message: string },
      { id: string; password?: string; newPassword?: string }
    >({
      query: ({ id, password, newPassword }) => ({
        url: `/admin/branches/${id}/reset-password`,
        method: 'POST',
        body: { newPassword: newPassword || password, password: newPassword || password },
      }),
      invalidatesTags: ['Branch'],
    }),

    updateBranch: builder.mutation<
      Branch,
      { id: string; input: any }
    >({
      query: ({ id, input }) => ({
        url: `/admin/branches/${id}`,
        method: 'PATCH',
        body: input,
      }),
      transformResponse: (response: ApiResponse<Branch>) => response.data,
      invalidatesTags: ['Branch'],
    }),

    toggleBranchStatus: builder.mutation<
      Branch,
      { id: string; isActive: boolean }
    >({
      query: ({ id, isActive }) => ({
        url: `/admin/branches/${id}`,
        method: 'PATCH',
        body: { isActive },
      }),
      transformResponse: (response: ApiResponse<Branch>) => response.data,
      invalidatesTags: ['Branch'],
    }),

    updateBranchPermissions: builder.mutation<
      any,
      { id: string; permissions: Record<string, boolean> }
    >({
      query: ({ id, permissions }) => ({
        url: `/admin/branches/${id}/permissions`,
        method: 'PATCH',
        body: { permissions },
      }),
      invalidatesTags: ['Branch'],
    }),

    updateBranchSettings: builder.mutation<
      any,
      { id: string; settings: Record<string, boolean> }
    >({
      query: ({ id, settings }) => ({
        url: `/admin/branches/${id}`,
        method: 'PATCH',
        body: { settings },
      }),
      invalidatesTags: ['Branch'],
    }),

    getBrands: builder.query<Brand[], void>({
      query: () => '/brands',
      keepUnusedDataFor: 86400,
      transformResponse: (response: ApiResponse<Brand[]>) =>
        (response.data || []).map((b) => ({
          ...b,
          id: b.id || b._id || '',
        })),
      providesTags: ['Brand'],
    }),

    createBrand: builder.mutation<
      Brand,
      { name: string; code: string; description?: string; logoUrl?: string; logo?: string; status?: string; hasThickness?: boolean }
    >({
      query: (body) => ({
        url: '/brands',
        method: 'POST',
        body: {
          name: body.name,
          code: body.code,
          description: body.description,
          logoUrl: body.logoUrl || body.logo,
          hasThickness: body.hasThickness !== undefined ? body.hasThickness : true,
          ...(body.status && { status: body.status }),
        },
      }),
      invalidatesTags: ['Brand'],
    }),

    updateBrand: builder.mutation<
      Brand,
      { id: string; name?: string; code?: string; description?: string; logoUrl?: string; logo?: string; status?: string; hasThickness?: boolean }
    >({
      query: ({ id, ...body }) => ({
        url: `/brands/${id}`,
        method: 'PATCH',
        body: {
          ...(body.name && { name: body.name }),
          ...(body.code && { code: body.code }),
          ...(body.description !== undefined && { description: body.description }),
          ...(body.logoUrl !== undefined || body.logo !== undefined ? { logoUrl: body.logoUrl || body.logo } : {}),
          ...(body.hasThickness !== undefined && { hasThickness: body.hasThickness }),
          ...(body.status && { status: body.status }),
        },
      }),
      invalidatesTags: ['Brand'],
    }),

    toggleBrandStatus: builder.mutation<Brand, { id: string; status: 'ACTIVE' | 'INACTIVE' }>({
      query: ({ id, status }) => ({
        url: `/brands/${id}/status`,
        method: 'PATCH',
        body: { status },
      }),
      invalidatesTags: ['Brand', 'Category', 'Product', 'Variant'],
    }),

    deleteBrand: builder.mutation<ApiResponse<{ deleted: boolean; message: string }>, string>({
      query: (id) => ({
        url: `/brands/${id}`,
        method: 'DELETE',
      }),
      invalidatesTags: ['Brand', 'Category', 'Product', 'Variant'],
    }),

    getCategories: builder.query<Category[], { brandId?: string } | void>({
      query: (params) => {
        const queryParams = new URLSearchParams();
        if (params && params.brandId) queryParams.append('brandId', params.brandId);
        const queryStr = queryParams.toString();
        return `/categories${queryStr ? `?${queryStr}` : ''}`;
      },
      keepUnusedDataFor: 3600,
      transformResponse: (response: ApiResponse<Category[]>) =>
        (response.data || []).map((c: any) => ({
          ...c,
          id: c.id || c._id || '',
          brandId: typeof c.brandId === 'object' && c.brandId !== null
            ? (c.brandId._id || c.brandId.id || '').toString()
            : (c.brandId || '').toString(),
        })),
      providesTags: ['Category'],
    }),

    createCategory: builder.mutation<
      Category,
      { brandId: string; name: string; code: string; description?: string; status?: string }
    >({
      query: (body) => ({
        url: '/categories',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['Category'],
    }),

    updateCategory: builder.mutation<
      Category,
      { id: string; brandId?: string; name?: string; code?: string; description?: string; status?: string }
    >({
      query: ({ id, ...body }) => ({
        url: `/categories/${id}`,
        method: 'PATCH',
        body,
      }),
      invalidatesTags: ['Category', 'Product', 'Variant'],
    }),

    toggleCategoryStatus: builder.mutation<Category, { id: string; status: 'ACTIVE' | 'INACTIVE' }>({
      query: ({ id, status }) => ({
        url: `/categories/${id}/status`,
        method: 'PATCH',
        body: { status },
      }),
      invalidatesTags: ['Category', 'Product', 'Variant'],
    }),

    deleteCategory: builder.mutation<ApiResponse<{ deleted: boolean; message: string }>, string>({
      query: (id) => ({
        url: `/categories/${id}`,
        method: 'DELETE',
      }),
      invalidatesTags: ['Category', 'Product', 'Variant'],
    }),

    getProductLines: builder.query<ProductLine[], { brandId?: string; categoryId?: string } | void>({
      query: (params) => {
        const queryParams = new URLSearchParams();
        if (params && params.brandId) queryParams.append('brandId', params.brandId);
        if (params && params.categoryId) queryParams.append('categoryId', params.categoryId);
        const queryStr = queryParams.toString();
        return `/product-lines${queryStr ? `?${queryStr}` : ''}`;
      },
      keepUnusedDataFor: 3600,
      transformResponse: (response: ApiResponse<ProductLine[]>) =>
        (response.data || []).map((pl: any) => ({
          ...pl,
          id: pl.id || pl._id || '',
          brandId: typeof pl.brandId === 'object' && pl.brandId !== null
            ? (pl.brandId._id || pl.brandId.id || '').toString()
            : (pl.brandId || '').toString(),
          categoryId: typeof pl.categoryId === 'object' && pl.categoryId !== null
            ? (pl.categoryId._id || pl.categoryId.id || '').toString()
            : (pl.categoryId || '').toString(),
          brandName: typeof pl.brandId === 'object' && pl.brandId !== null ? pl.brandId.name : pl.brandName,
          categoryName: typeof pl.categoryId === 'object' && pl.categoryId !== null ? pl.categoryId.name : pl.categoryName,
        })),
      providesTags: ['ProductLine'],
    }),

    createProductLine: builder.mutation<
      ProductLine,
      { brandId: string; categoryId: string; name: string; code: string; description?: string; imageUrl?: string; status?: string }
    >({
      query: (body) => ({
        url: '/product-lines',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['ProductLine'],
    }),

    updateProductLine: builder.mutation<
      ProductLine,
      { id: string; brandId?: string; categoryId?: string; name?: string; code?: string; description?: string; imageUrl?: string; status?: string }
    >({
      query: ({ id, ...body }) => ({
        url: `/product-lines/${id}`,
        method: 'PATCH',
        body,
      }),
      invalidatesTags: ['ProductLine', 'Product', 'Variant'],
    }),

    toggleProductLineStatus: builder.mutation<ProductLine, { id: string; status: 'ACTIVE' | 'INACTIVE' }>({
      query: ({ id, status }) => ({
        url: `/product-lines/${id}/status`,
        method: 'PATCH',
        body: { status },
      }),
      invalidatesTags: ['ProductLine', 'Product', 'Variant'],
    }),

    deleteProductLine: builder.mutation<ApiResponse<{ deleted: boolean; message: string }>, string>({
      query: (id) => ({
        url: `/product-lines/${id}`,
        method: 'DELETE',
      }),
      invalidatesTags: ['ProductLine', 'Product', 'Variant'],
    }),

    getSizes: builder.query<Size[], void>({
      query: () => '/sizes',
      keepUnusedDataFor: 3600,
      transformResponse: (response: ApiResponse<Size[]>) =>
        (response.data || []).map((s) => ({
          ...s,
          id: s.id || s._id || '',
        })),
      providesTags: ['Size'],
    }),

    createSize: builder.mutation<
      Size,
      { length: number; width: number; unit?: string; displayLabel?: string; status?: string }
    >({
      query: (body) => ({
        url: '/sizes',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['Size'],
    }),

    updateSize: builder.mutation<
      Size,
      { id: string; length?: number; width?: number; unit?: string; displayLabel?: string; status?: string }
    >({
      query: ({ id, ...body }) => ({
        url: `/sizes/${id}`,
        method: 'PATCH',
        body,
      }),
      invalidatesTags: ['Size', 'Variant'],
    }),

    toggleSizeStatus: builder.mutation<Size, { id: string; status: 'ACTIVE' | 'INACTIVE' }>({
      query: ({ id, status }) => ({
        url: `/sizes/${id}/status`,
        method: 'PATCH',
        body: { status },
      }),
      invalidatesTags: ['Size', 'Variant'],
    }),

    deleteSize: builder.mutation<ApiResponse<{ deleted: boolean; message: string }>, string>({
      query: (id) => ({
        url: `/sizes/${id}`,
        method: 'DELETE',
      }),
      invalidatesTags: ['Size', 'Variant'],
    }),

    getThicknesses: builder.query<Thickness[], void>({
      query: () => '/thicknesses',
      keepUnusedDataFor: 3600,
      transformResponse: (response: ApiResponse<Thickness[]>) =>
        (response.data || []).map((t) => ({
          ...t,
          id: t.id || t._id || '',
        })),
      providesTags: ['Thickness'],
    }),

    createThickness: builder.mutation<
      Thickness,
      { value: number; unit?: string; displayLabel?: string; status?: string }
    >({
      query: (body) => ({
        url: '/thicknesses',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['Thickness'],
    }),

    updateThickness: builder.mutation<
      Thickness,
      { id: string; value?: number; unit?: string; displayLabel?: string; status?: string }
    >({
      query: ({ id, ...body }) => ({
        url: `/thicknesses/${id}`,
        method: 'PATCH',
        body,
      }),
      invalidatesTags: ['Thickness', 'Variant'],
    }),

    toggleThicknessStatus: builder.mutation<Thickness, { id: string; status: 'ACTIVE' | 'INACTIVE' }>({
      query: ({ id, status }) => ({
        url: `/thicknesses/${id}/status`,
        method: 'PATCH',
        body: { status },
      }),
      invalidatesTags: ['Thickness', 'Variant'],
    }),

    deleteThickness: builder.mutation<ApiResponse<{ deleted: boolean; message: string }>, string>({
      query: (id) => ({
        url: `/thicknesses/${id}`,
        method: 'DELETE',
      }),
      invalidatesTags: ['Thickness', 'Variant'],
    }),

    getProducts: builder.query<
      PaginatedResponse<Product>,
      { brandId?: string; categoryId?: string; productLineId?: string; search?: string; branchId?: string; page?: number; limit?: number } | void
    >({
      query: (params) => {
        const queryParams = new URLSearchParams();
        if (params?.brandId) queryParams.append('brandId', params.brandId);
        if (params?.categoryId) queryParams.append('categoryId', params.categoryId);
        if (params?.productLineId) queryParams.append('productLineId', params.productLineId);
        if (params?.search) queryParams.append('search', params.search);
        if (params?.branchId) queryParams.append('branchId', params.branchId);
        if (params?.page) queryParams.append('page', params.page.toString());
        queryParams.append('limit', (params?.limit || 10).toString());
        const queryStr = queryParams.toString();
        return `/products${queryStr ? `?${queryStr}` : ''}`;
      },
      keepUnusedDataFor: 3600,
      transformResponse: (response: any) => {
        const rawList = Array.isArray(response?.data)
          ? response.data
          : Array.isArray(response?.data?.items)
          ? response.data.items
          : Array.isArray(response?.items)
          ? response.items
          : [];
        const pagination = response?.data?.pagination || response?.pagination || {
          total: rawList.length,
          page: 1,
          limit: rawList.length || 20,
          totalPages: 1,
        };
        return {
          success: true,
          data: rawList.map((p: any) => {
            const bId = String(p.brandId?._id || p.brandId || p.brand?._id || p.brand?.id || '');
            const cId = String(p.categoryId?._id || p.categoryId || p.category?._id || p.category?.id || '');
            const bCode = p.brand?.code || 'MF';
            const cCode = p.category?.code || 'CAT';
            return {
              ...p,
              id: p.id || p._id || '',
              brandId: bId,
              categoryId: cId,
              code: p.code || `${bCode}-${cCode}`.toUpperCase(),
            };
          }),
          pagination,
        };
      },
      providesTags: [{ type: 'Product', id: 'LIST' }],
    }),

    createProductWithVariant: builder.mutation<
      ApiResponse<{ product: Product; variant: ProductVariant; initialStockCommitted?: boolean }>,
      CreateProductRequest
    >({
      query: (body) => ({
        url: '/products',
        method: 'POST',
        body,
      }),
      async onQueryStarted(arg, { dispatch, getState, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          const createdVariant = (data as any)?.data?.variant;
          const createdProduct = (data as any)?.data?.product;
          if (!createdVariant) return;

          const normalized = normalizeSkuRecord({
            ...createdVariant,
            productId: createdVariant.productId || createdProduct?.id,
            productName: createdVariant.productName || createdProduct?.name,
            branchId: createdVariant.branchId || createdProduct?.branchId || arg.destinationBranchId || arg.targetBranchId || '',
            brandId: createdVariant.brandId || createdProduct?.brandId || arg.brandId,
            categoryId: createdVariant.categoryId || createdProduct?.categoryId || arg.categoryId,
            productLineId: createdVariant.productLineId || createdProduct?.productLineId || arg.productLineId || '',
            brand: createdProduct?.brand,
            category: createdProduct?.category,
            productLine: createdProduct?.productLine,
            status: createdVariant.status || 'ACTIVE',
          });

          const targetBranchId = normalized.branchId;
          const cachedArgs = catalogueApi.util.selectCachedArgsForQuery(getState() as any, 'getSkus');

          for (const queryArg of cachedArgs) {
            const argBranch = queryArg && typeof queryArg === 'object' ? queryArg.branchId : undefined;
            if (argBranch && targetBranchId && String(argBranch) !== String(targetBranchId)) {
              continue;
            }
            dispatch(
              catalogueApi.util.updateQueryData('getSkus', queryArg, (draft) => {
                if (!draft?.data) return;
                const exists = draft.data.some((item) => item.id === normalized.id || item.sku === normalized.sku);
                if (!exists) {
                  draft.data.unshift(normalized);
                  if (draft.pagination) {
                    draft.pagination.total = (draft.pagination.total || 0) + 1;
                  }
                  if (draft.counts) {
                    draft.counts.total = (draft.counts.total || 0) + 1;
                    if (normalized.status === 'ACTIVE') {
                      draft.counts.active = (draft.counts.active || 0) + 1;
                    } else {
                      draft.counts.inactive = (draft.counts.inactive || 0) + 1;
                    }
                  }
                }
              })
            );
          }
        } catch {}
      },
      invalidatesTags: [{ type: 'Product', id: 'LIST' }],
    }),

    getSkus: builder.query<
      PaginatedResponse<ProductVariant>,
      {
        productId?: string;
        search?: string;
        status?: string;
        stockStatus?: string;
        branchId?: string;
        brandId?: string;
        categoryId?: string;
        productLineId?: string;
        page?: number;
        limit?: number;
        all?: boolean;
      } | void
    >({
      query: (params) => {
        const queryParams = new URLSearchParams();
        if (params?.productId) queryParams.append('productId', params.productId);
        if (params?.search) queryParams.append('search', params.search);
        if (params?.status) queryParams.append('status', params.status);
        if (params?.stockStatus) queryParams.append('stockStatus', params.stockStatus);
        if (params?.branchId) queryParams.append('branchId', params.branchId);
        if (params?.brandId) queryParams.append('brandId', params.brandId);
        if (params?.categoryId) queryParams.append('categoryId', params.categoryId);
        if (params?.productLineId) queryParams.append('productLineId', params.productLineId);
        if (params?.page) queryParams.append('page', params.page.toString());
        if (params?.limit) queryParams.append('limit', params.limit.toString());
        if (params?.all) queryParams.append('all', 'true');
        const queryStr = queryParams.toString();
        return `/skus${queryStr ? `?${queryStr}` : ''}`;
      },
      keepUnusedDataFor: 3600,
      transformResponse: (response: any) => {
        const rawList = Array.isArray(response?.data)
          ? response.data
          : Array.isArray(response?.data?.items)
          ? response.data.items
          : Array.isArray(response?.items)
          ? response.items
          : [];
        const pagination = response?.data?.pagination || response?.pagination || {
          total: rawList.length,
          page: 1,
          limit: rawList.length || 100,
          totalPages: 1,
        };
        const counts = response?.data?.counts || response?.counts || {
          total: pagination.total,
          active: pagination.total,
          inactive: 0,
        };
        return {
          success: true,
          data: rawList.map(normalizeSkuRecord),
          pagination,
          counts,
        };
      },
      providesTags: (_result, _error, arg) => {
        const branchId = arg && typeof arg === 'object' ? arg.branchId : undefined;
        return [
          { type: 'Variant', id: branchId ? `BRANCH_${branchId}` : 'LIST' },
        ];
      },
    }),

    updateSkuPrices: builder.mutation<
      ApiResponse<ProductVariant & { variant?: ProductVariant; priceHistory?: unknown }>,
      UpdatePricesRequest
    >({
      query: ({ id, ...body }) => ({
        url: `/skus/${id}/prices`,
        method: 'PATCH',
        body,
      }),
      async onQueryStarted(arg, { dispatch, getState, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          const updatedRaw = (data as any)?.data?.variant || (data as any)?.data;
          if (!updatedRaw) return;
          const normalized = normalizeSkuRecord(updatedRaw);
          const cachedArgs = catalogueApi.util.selectCachedArgsForQuery(getState() as any, 'getSkus');
          for (const queryArg of cachedArgs) {
            dispatch(
              catalogueApi.util.updateQueryData('getSkus', queryArg, (draft) => {
                const idx = draft.data?.findIndex(
                  (item) => item.id === normalized.id || item.sku === normalized.sku || item.sku === arg.id || item.id === arg.id
                );
                if (idx !== undefined && idx >= 0) {
                  draft.data[idx] = { ...draft.data[idx], ...normalized };
                }
              })
            );
          }
        } catch {}
      },
      invalidatesTags: (_res, _err, arg) => [
        { type: 'Variant', id: `DETAIL_${arg.id}` },
        { type: 'PriceHistory', id: 'LIST' },
      ],
    }),

    updateSku: builder.mutation<
      ApiResponse<ProductVariant & { variant?: ProductVariant; priceHistory?: unknown }>,
      UpdateSkuRequest
    >({
      query: ({ id, ...body }) => ({
        url: `/skus/${id}`,
        method: 'PATCH',
        body,
      }),
      async onQueryStarted(arg, { dispatch, getState, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          const updatedRaw = (data as any)?.data?.variant || (data as any)?.data;
          if (!updatedRaw) return;
          const normalized = normalizeSkuRecord(updatedRaw);
          const cachedArgs = catalogueApi.util.selectCachedArgsForQuery(getState() as any, 'getSkus');
          for (const queryArg of cachedArgs) {
            dispatch(
              catalogueApi.util.updateQueryData('getSkus', queryArg, (draft) => {
                const idx = draft.data?.findIndex(
                  (item) => item.id === normalized.id || item.sku === arg.id || item.id === arg.id
                );
                if (idx !== undefined && idx >= 0) {
                  draft.data[idx] = { ...draft.data[idx], ...normalized };
                }
              })
            );
          }
        } catch {}
      },
      invalidatesTags: (_res, _err, arg) => [
        { type: 'Variant', id: `DETAIL_${arg.id}` },
        { type: 'PriceHistory', id: 'LIST' },
      ],
    }),

    toggleSkuStatus: builder.mutation<
      ApiResponse<ProductVariant>,
      { id: string; status: 'ACTIVE' | 'INACTIVE' }
    >({
      query: ({ id, status }) => ({
        url: `/skus/${id}/status`,
        method: 'PATCH',
        body: { status },
      }),
      async onQueryStarted(arg, { dispatch, getState, queryFulfilled }) {
        const patches: Array<{ undo: () => void }> = [];
        const cachedArgs = catalogueApi.util.selectCachedArgsForQuery(getState() as any, 'getSkus');
        for (const queryArg of cachedArgs) {
          patches.push(
            dispatch(
              catalogueApi.util.updateQueryData('getSkus', queryArg, (draft) => {
                const target = draft.data?.find((item) => item.id === arg.id || item.sku === arg.id);
                if (!target) return;
                const prevStatus = target.status;
                target.status = arg.status;
                if (draft.counts && prevStatus !== arg.status) {
                  if (arg.status === 'ACTIVE') {
                    draft.counts.active = (draft.counts.active || 0) + 1;
                    draft.counts.inactive = Math.max(0, (draft.counts.inactive || 0) - 1);
                  } else {
                    draft.counts.active = Math.max(0, (draft.counts.active || 0) - 1);
                    draft.counts.inactive = (draft.counts.inactive || 0) + 1;
                  }
                }
              })
            )
          );
        }
        try {
          await queryFulfilled;
        } catch {
          patches.forEach((p) => p.undo());
        }
      },
      invalidatesTags: (_res, _err, arg) => [
        { type: 'Variant', id: `DETAIL_${arg.id}` },
      ],
    }),

    getSkuById: builder.query<
      ApiResponse<ProductVariant & { stock?: number; minimumStock?: number; branchId?: string }>,
      GetSkuByIdArg
    >({
      query: (arg) => {
        if (typeof arg === 'string') return `/skus/${arg}`;
        const qs = arg.branchId ? `?branchId=${encodeURIComponent(arg.branchId)}` : '';
        return `/skus/${arg.id}${qs}`;
      },
      keepUnusedDataFor: 300,
      providesTags: (_res, _err, arg) => {
        const id = typeof arg === 'string' ? arg : arg.id;
        return [{ type: 'Variant', id: `DETAIL_${id}` }];
      },
    }),

    getSkuPriceHistory: builder.query<ApiResponse<unknown[]>, string>({
      query: (skuId) => `/skus/${skuId}/prices`,
      providesTags: ['PriceHistory'],
    }),

    importCatalogueExcel: builder.mutation<
      ApiResponse<{
        totalRows: number;
        successCount: number;
        duplicateCount: number;
        updatedCount?: number;
        duplicates: Array<{
          itemNo: string;
          posDisplayName: string;
          brand: string;
          category: string;
          productLine: string;
          size: string;
          height: number;
          reason: string;
        }>;
        created: Array<any>;
        updated?: Array<any>;
      }>,
      { rows: any[]; branchId?: string; updateDuplicates?: boolean }
    >({
      query: (body) => ({
        url: '/products/import-excel',
        method: 'POST',
        body,
      }),
      async onQueryStarted(_arg, { dispatch, queryFulfilled }) {
        try {
          await queryFulfilled;
          dispatch({ type: 'inventoryApi/invalidateTags', payload: ['StockBalance', 'InventorySummary', 'StockMovement'] });
          dispatch({ type: 'api/invalidateTags', payload: ['InventoryBalances', 'Products', 'KPIs'] });
        } catch {}
      },
      invalidatesTags: ['Product', 'Variant', 'Brand', 'Category', 'ProductLine'],
    }),
  }),
});

export const {
  useGetBranchesQuery,
  useCreateBranchMutation,
  useUpdateBranchMutation,
  useToggleBranchStatusMutation,
  useResetBranchPasswordMutation,
  useUpdateBranchPermissionsMutation,
  useUpdateBranchSettingsMutation,
  useGetBrandsQuery,
  useCreateBrandMutation,
  useUpdateBrandMutation,
  useToggleBrandStatusMutation,
  useDeleteBrandMutation,
  useGetCategoriesQuery,
  useCreateCategoryMutation,
  useUpdateCategoryMutation,
  useToggleCategoryStatusMutation,
  useDeleteCategoryMutation,
  useGetProductLinesQuery,
  useCreateProductLineMutation,
  useUpdateProductLineMutation,
  useToggleProductLineStatusMutation,
  useDeleteProductLineMutation,
  useGetSizesQuery,
  useCreateSizeMutation,
  useUpdateSizeMutation,
  useToggleSizeStatusMutation,
  useDeleteSizeMutation,
  useGetThicknessesQuery,
  useCreateThicknessMutation,
  useUpdateThicknessMutation,
  useToggleThicknessStatusMutation,
  useDeleteThicknessMutation,
  useGetProductsQuery,
  useCreateProductWithVariantMutation,
  useGetSkusQuery,
  useGetSkuByIdQuery,
  useUpdateSkuPricesMutation,
  useUpdateSkuMutation,
  useToggleSkuStatusMutation,
  useGetSkuPriceHistoryQuery,
  useImportCatalogueExcelMutation,
} = catalogueApi;


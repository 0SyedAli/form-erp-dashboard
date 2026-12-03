import { createSlice, PayloadAction } from '@reduxjs/toolkit';

export type ProductsStatusFilter = 'all' | 'active' | 'inactive';
export type ProductsStockFilter = 'all' | 'in_stock' | 'out_of_stock';

export interface ProductsPendingToast {
  id: string;
  type: 'success' | 'info' | 'error';
  title: string;
  message?: string;
}

interface ProductsUiState {
  selectedBranchId: string;
  searchQuery: string;
  brandFilter: string;
  categoryFilter: string;
  productLineFilter: string;
  statusFilter: ProductsStatusFilter;
  stockFilter: ProductsStockFilter;
  page: number;
  pageSize: number;
  pendingToast: ProductsPendingToast | null;
}

const initialState: ProductsUiState = {
  selectedBranchId: '',
  searchQuery: '',
  brandFilter: 'all',
  categoryFilter: 'all',
  productLineFilter: 'all',
  statusFilter: 'all',
  stockFilter: 'all',
  page: 1,
  pageSize: 10,
  pendingToast: null,
};

export const productsUiSlice = createSlice({
  name: 'productsUi',
  initialState,
  reducers: {
    setProductsBranchId: (state, action: PayloadAction<string>) => {
      if (state.selectedBranchId !== action.payload) {
        state.selectedBranchId = action.payload;
        state.brandFilter = 'all';
        state.categoryFilter = 'all';
        state.productLineFilter = 'all';
        state.page = 1;
      }
    },
    setProductsSearchQuery: (state, action: PayloadAction<string>) => {
      state.searchQuery = action.payload;
      state.page = 1;
    },
    setProductsBrandFilter: (state, action: PayloadAction<string>) => {
      state.brandFilter = action.payload;
      state.categoryFilter = 'all';
      state.productLineFilter = 'all';
      state.page = 1;
    },
    setProductsCategoryFilter: (state, action: PayloadAction<string>) => {
      state.categoryFilter = action.payload;
      state.productLineFilter = 'all';
      state.page = 1;
    },
    setProductsProductLineFilter: (state, action: PayloadAction<string>) => {
      state.productLineFilter = action.payload;
      state.page = 1;
    },
    setProductsStatusFilter: (state, action: PayloadAction<ProductsStatusFilter>) => {
      state.statusFilter = action.payload;
      state.page = 1;
    },
    setProductsStockFilter: (state, action: PayloadAction<ProductsStockFilter>) => {
      state.stockFilter = action.payload;
      state.page = 1;
    },
    setProductsPage: (state, action: PayloadAction<number>) => {
      state.page = Math.max(1, action.payload);
    },
    setProductsPageSize: (state, action: PayloadAction<number>) => {
      state.pageSize = action.payload;
      state.page = 1;
    },
    resetProductsFilters: (state) => {
      state.searchQuery = '';
      state.brandFilter = 'all';
      state.categoryFilter = 'all';
      state.productLineFilter = 'all';
      state.statusFilter = 'all';
      state.stockFilter = 'all';
      state.page = 1;
    },
    setProductsPendingToast: (state, action: PayloadAction<ProductsPendingToast | null>) => {
      state.pendingToast = action.payload;
    },
  },
});

export const {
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
} = productsUiSlice.actions;

export default productsUiSlice.reducer;

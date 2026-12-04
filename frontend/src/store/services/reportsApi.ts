import { createApi, fetchBaseQuery } from '@reduxjs/toolkit/query/react';

export type DatePreset =
  | 'today'
  | 'yesterday'
  | 'last7days'
  | 'thisMonth'
  | 'lastMonth'
  | 'custom'
  | 'all';

export interface ReportQueryParams {
  preset?: DatePreset;
  startDate?: string;
  endDate?: string;
  branchId?: string;
  supplierId?: string;
  search?: string;
  status?: string;
  costStatus?: string;
  movementType?: string;
  sortBy?: 'sold' | 'activity';
  sku?: string;
  limit?: number;
  page?: number;
}

export interface ReportPaginationMeta {
  page: number;
  limit: number;
  totalCount: number;
  totalPages: number;
}

export interface InventorySummaryReportData {
  totalOnHand: number;
  totalReserved: number;
  totalAvailable: number;
  salableUnits?: number;
  quarantinedUnits?: number;
  totalSkusCount?: number;
  outOfStockCount?: number;
  lowStockCount?: number;
  notConfiguredCount?: number;
  estimatedRetailValue?: number;
  inTransitTransfersCount?: number;
  inTransitUnits?: number;
  byBranch: Array<{
    branchId: string;
    branchName: string;
    branchCode?: string;
    shopNumber?: string;
    onHand: number;
    reserved: number;
    available: number;
    skuCount?: number;
    outOfStockCount?: number;
    lowStockCount?: number;
    estimatedRetailValue?: number;
  }>;
}

export interface InventoryValuationItem {
  id: string;
  sku: string;
  productName: string;
  brandName: string;
  sizeLabel: string;
  thicknessLabel: string;
  branchId: string;
  branchName: string;
  branchCode: string;
  locationName: string;
  locationType: string;
  onHand: number;
  reserved: number;
  available: number;
  unitCost: number;
  totalValue: number;
  retailPrice: number;
  totalRetailValue: number;
  hasCost: boolean;
}

export interface InventoryValuationData {
  metricName: string;
  totalUnits: number;
  totalValuation: number;
  totalRetailValue?: number;
  salableUnits: number;
  salableValuation: number;
  quarantinedUnits: number;
  quarantinedValuation: number;
  valuedUnits?: number;
  unvaluedUnits?: number;
  valuedRecordsCount?: number;
  uniqueSkusCount: number;
  missingCostSkusCount: number;
  costBasisMethod: string;
  valuationStatus: string;
  byBranch?: Array<{
    branchId: string;
    branchName: string;
    branchCode: string;
    shopNumber: string;
    units: number;
    skuCount: number;
    valuation: number;
    retailValue: number;
    missingCostCount: number;
  }>;
  items?: InventoryValuationItem[];
  pagination?: ReportPaginationMeta;
}

export interface InventoryLowStockItem {
  id: string;
  sku: string;
  branchId: string;
  branchName: string;
  branchCode: string;
  locationName: string;
  locationType: string;
  productName: string;
  brandName: string;
  sizeLabel: string;
  thicknessLabel: string;
  onHand: number;
  reserved: number;
  available: number;
  reorderLevel: number;
  hasReorderLevel: boolean;
  deficit: number;
  status: 'OUT_OF_STOCK' | 'LOW_STOCK' | 'NOT_CONFIGURED';
  isOutOfStock: boolean;
}

export interface InventoryLowStockData {
  lowStockCount: number;
  totalAlerts?: number;
  summary?: {
    totalAlerts: number;
    outOfStockCount: number;
    lowStockCount: number;
    notConfiguredCount: number;
    totalDeficitUnits: number;
  };
  pagination?: ReportPaginationMeta;
  items: InventoryLowStockItem[];
}

export interface InventoryTurnoverSku {
  sku: string;
  productName: string;
  brandName: string;
  sizeLabel: string;
  thicknessLabel: string;
  movementCount: number;
  unitsIn: number;
  unitsOut: number;
  salesUnits: number;
  transferUnits: number;
  totalQuantityMoved: number;
  netChange: number;
  lastMovedAt: string;
}

export interface InventoryMovementsReportData {
  period?: {
    preset: DatePreset;
    label: string;
    start?: string;
    end?: string;
  };
  pagination: ReportPaginationMeta;
  turnoverPagination?: ReportPaginationMeta;
  summary?: {
    uniqueSkusMoved: number;
    totalTransactions: number;
    totalUnitsIn: number;
    totalUnitsOut: number;
    totalSalesUnits: number;
    totalQuantityMoved: number;
  };
  topMovingSkus?: InventoryTurnoverSku[];
  movements: Array<{
    id: string;
    movementNumber: string;
    sku: string;
    movementType: string;
    quantityDifference: number;
    previousBalance: number;
    newBalance: number;
    referenceType?: string;
    referenceId?: string;
    reason?: string;
    performedBy: string;
    timestamp: string;
    branchName?: string;
    locationName?: string;
  }>;
}

export interface AdminDashboardData {
  period: {
    preset: DatePreset;
    label: string;
    start?: string;
    end?: string;
  };
  sales: {
    grossSales: number;
    discountAmount: number;
    returnAmount: number;
    netSales: number;
    invoiceCount: number;
    averageInvoiceValue: number;
    walkInSales: number;
    wholesaleSales: number;
    distributorSales: number;
  };
  collections: {
    totalConfirmedCollections: number;
    collectionsThisMonth: number;
    totalCustomerReceivables: number;
    overdueCustomerReceivables: number;
    overdueInvoicesCount: number;
    customersWithOutstandingCount: number;
  };
  inventory: {
    totalStockUnits: number;
    reservedStock: number;
    availableStock: number;
    lowStockSkuCount: number;
    outOfStockSkuCount: number;
    activeInTransitTransfers: number;
    inTransitUnits: number;
    inventoryValuation: number;
    valuationStatus: string;
  };
  purchases: {
    purchaseOrdersCount: number;
    purchaseOrdersValue: number;
    postedBillsCount: number;
    postedBillsAmount: number;
    supplierPaymentsCount: number;
    supplierPaymentsAmount: number;
    outstandingSupplierPayables: number;
    unallocatedAdvances: number;
    overdueSupplierPayables: number;
    overdueBillsCount: number;
  };
  branches: Array<{
    branchId: string;
    code: string;
    name: string;
    shopNumber: string;
    type: string;
    grossSales: number;
    netSales: number;
    invoiceCount: number;
    collections: number;
    outstandingReceivables: number;
    stockUnits: number;
    lowStockCount: number;
    purchaseValue: number;
    supplierPayables: number;
  }>;
  salesTrends: Array<{
    date: string;
    netSales: number;
    grossSales?: number;
    retail?: number;
    wholesale?: number;
    invoicesCount: number;
  }>;
  topProducts: Array<{
    sku: string;
    productName: string;
    sizeLabel: string;
    thicknessLabel: string;
    unitsSold: number;
    revenue: number;
  }>;
}

export interface BranchDashboardData {
  branch: {
    id: string;
    code: string;
    name: string;
    shopNumber: string;
  };
  period: {
    preset: DatePreset;
    label: string;
    start?: string;
    end?: string;
  };
  today: {
    sales: number;
    invoicesCount: number;
    collections: number;
    creditSales: number;
  };
  periodMetrics: {
    netSales: number;
    invoicesCount: number;
    collections: number;
    creditSales: number;
  };
  salesBreakdown?: {
    walkIn: number;
    wholesale: number;
    distributor: number;
  };
  salesTrends?: Array<{
    date: string;
    sales: number;
  }>;
  topProducts?: Array<{
    name: string;
    sold: number;
  }>;
  inventory: {
    onHand: number;
    reserved: number;
    available: number;
    lowStockAlertsCount: number;
    lowStockItems: Array<{
      sku: string;
      productName?: string;
      onHand: number;
      reserved: number;
      available: number;
      isOutOfStock: boolean;
    }>;
  };
  recentInvoices: Array<{
    invoiceNumber: string;
    customerName: string;
    netAmount: number;
    amountPaid: number;
    amountDue: number;
    saleType: string;
    paymentStatus: string;
    date: string;
  }>;
}

export interface ReconciliationAuditData {
  generatedAt: string;
  summary: {
    totalChecks: number;
    passedChecks: number;
    warningsCount: number;
    criticalCount: number;
    overallStatus: 'RECONCILED' | 'ATTENTION_REQUIRED' | 'CRITICAL_DISCREPANCY';
  };
  checks: Array<{
    category: string;
    recordReference: string;
    expectedValue: number;
    actualValue: number;
    difference: number;
    severity: 'OK' | 'WARNING' | 'CRITICAL';
    message: string;
  }>;
}

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5001/api/v1';

export const reportsApi = createApi({
  reducerPath: 'reportsApi',
  baseQuery: fetchBaseQuery({
    baseUrl: API_BASE_URL,
    credentials: 'include',
  }),
  tagTypes: ['Dashboard', 'Reports', 'Reconciliation'],
  endpoints: (builder) => ({
    // 1. Dashboards
    getAdminDashboard: builder.query<AdminDashboardData, ReportQueryParams | void>({
      query: (params) => ({
        url: '/reports/dashboard/admin',
        params: params || {},
      }),
      transformResponse: (res: any) => res.data,
      providesTags: ['Dashboard'],
    }),

    getBranchDashboard: builder.query<BranchDashboardData, { branchId?: string; preset?: DatePreset; startDate?: string; endDate?: string } | void>({
      query: (params) => ({
        url: '/reports/dashboard/branch',
        params: params || {},
      }),
      transformResponse: (res: any) => res.data,
      providesTags: ['Dashboard'],
    }),

    // 2. Sales Reports
    getSalesSummary: builder.query<any, ReportQueryParams | void>({
      query: (params) => ({
        url: '/reports/sales/summary',
        params: params || {},
      }),
      transformResponse: (res: any) => res.data,
      providesTags: ['Reports'],
    }),

    getSalesTrends: builder.query<any, ReportQueryParams | void>({
      query: (params) => ({
        url: '/reports/sales/trends',
        params: params || {},
      }),
      transformResponse: (res: any) => res.data,
      providesTags: ['Reports'],
    }),

    getSalesByBranch: builder.query<any, ReportQueryParams | void>({
      query: (params) => ({
        url: '/reports/sales/by-branch',
        params: params || {},
      }),
      transformResponse: (res: any) => res.data,
      providesTags: ['Reports'],
    }),

    getSalesByTier: builder.query<any, ReportQueryParams | void>({
      query: (params) => ({
        url: '/reports/sales/by-tier',
        params: params || {},
      }),
      transformResponse: (res: any) => res.data,
      providesTags: ['Reports'],
    }),

    getSalesByProduct: builder.query<any, ReportQueryParams | void>({
      query: (params) => ({
        url: '/reports/sales/by-product',
        params: params || {},
      }),
      transformResponse: (res: any) => res.data,
      providesTags: ['Reports'],
    }),

    // 3. Receivables & Aging
    getReceivablesSummary: builder.query<any, ReportQueryParams | void>({
      query: (params) => ({
        url: '/reports/receivables/summary',
        params: params || {},
      }),
      transformResponse: (res: any) => res.data,
      providesTags: ['Reports'],
    }),

    getReceivablesAging: builder.query<any, ReportQueryParams | void>({
      query: (params) => ({
        url: '/reports/receivables/aging',
        params: params || {},
      }),
      transformResponse: (res: any) => res.data,
      providesTags: ['Reports'],
    }),

    getCollectionsSummary: builder.query<any, ReportQueryParams | void>({
      query: (params) => ({
        url: '/reports/collections/summary',
        params: params || {},
      }),
      transformResponse: (res: any) => res.data,
      providesTags: ['Reports'],
    }),

    // 4. Inventory Reports
    getInventorySummary: builder.query<InventorySummaryReportData, ReportQueryParams | void>({
      query: (params) => ({
        url: '/reports/inventory/summary',
        params: params || {},
      }),
      transformResponse: (res: { data: InventorySummaryReportData }) => res.data,
      keepUnusedDataFor: 120,
      providesTags: ['Reports'],
    }),

    getInventoryLowStock: builder.query<InventoryLowStockData, ReportQueryParams | void>({
      query: (params) => ({
        url: '/reports/inventory/low-stock',
        params: params || {},
      }),
      transformResponse: (res: { data: InventoryLowStockData }) => res.data,
      keepUnusedDataFor: 120,
      providesTags: ['Reports'],
    }),

    getInventoryValuation: builder.query<InventoryValuationData, ReportQueryParams | void>({
      query: (params) => ({
        url: '/reports/inventory/valuation',
        params: params || {},
      }),
      transformResponse: (res: { data: InventoryValuationData }) => res.data,
      keepUnusedDataFor: 120,
      providesTags: ['Reports'],
    }),

    getInventoryMovements: builder.query<InventoryMovementsReportData, ReportQueryParams | void>({
      query: (params) => ({
        url: '/reports/inventory/movements',
        params: params || {},
      }),
      transformResponse: (res: { data: InventoryMovementsReportData }) => res.data,
      keepUnusedDataFor: 120,
      providesTags: ['Reports'],
    }),

    // 5. Purchasing & Payables
    getPurchasingSummary: builder.query<any, ReportQueryParams | void>({
      query: (params) => ({
        url: '/reports/purchases/summary',
        params: params || {},
      }),
      transformResponse: (res: any) => res.data,
      providesTags: ['Reports'],
    }),

    getPurchasingBySupplier: builder.query<any, ReportQueryParams | void>({
      query: (params) => ({
        url: '/reports/purchases/by-supplier',
        params: params || {},
      }),
      transformResponse: (res: any) => res.data,
      providesTags: ['Reports'],
    }),

    getPurchasingByBranch: builder.query<any, ReportQueryParams | void>({
      query: (params) => ({
        url: '/reports/purchases/by-branch',
        params: params || {},
      }),
      transformResponse: (res: any) => res.data,
      providesTags: ['Reports'],
    }),

    getPayablesSummary: builder.query<any, ReportQueryParams | void>({
      query: (params) => ({
        url: '/reports/payables/summary',
        params: params || {},
      }),
      transformResponse: (res: any) => res.data,
      providesTags: ['Reports'],
    }),

    getPayablesAging: builder.query<any, ReportQueryParams | void>({
      query: (params) => ({
        url: '/reports/payables/aging',
        params: params || {},
      }),
      transformResponse: (res: any) => res.data,
      providesTags: ['Reports'],
    }),

    // 6. Reconciliation Audit
    getReconciliationAudit: builder.query<ReconciliationAuditData, void>({
      query: () => '/reports/reconciliation',
      transformResponse: (res: any) => res.data,
      providesTags: ['Reconciliation'],
    }),
  }),
});

export const {
  useGetAdminDashboardQuery,
  useGetBranchDashboardQuery,
  useGetSalesSummaryQuery,
  useGetSalesTrendsQuery,
  useGetSalesByBranchQuery,
  useGetSalesByTierQuery,
  useGetSalesByProductQuery,
  useGetReceivablesSummaryQuery,
  useGetReceivablesAgingQuery,
  useGetCollectionsSummaryQuery,
  useGetInventorySummaryQuery,
  useGetInventoryLowStockQuery,
  useGetInventoryValuationQuery,
  useGetInventoryMovementsQuery,
  useGetPurchasingSummaryQuery,
  useGetPurchasingBySupplierQuery,
  useGetPurchasingByBranchQuery,
  useGetPayablesSummaryQuery,
  useGetPayablesAgingQuery,
  useGetReconciliationAuditQuery,
} = reportsApi;


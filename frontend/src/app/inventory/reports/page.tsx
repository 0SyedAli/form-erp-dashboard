'use client';

import React, { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import AppLayout from '@/components/layout/AppLayout';
import { Pagination } from '@/components/common/Pagination';
import { useAppSelector, RootState } from '@/store';
import { useGetBranchesQuery } from '@/store/services/catalogueApi';
import {
  DatePreset,
  useGetInventoryLowStockQuery,
  useGetInventoryMovementsQuery,
  useGetInventorySummaryQuery,
  useGetInventoryValuationQuery,
} from '@/store/services/reportsApi';
import {
  AlertTriangle,
  ArrowDownUp,
  Boxes,
  Building2,
  DollarSign,
  Download,
  History,
  Layers,
  Printer,
  RefreshCw,
  Search,
  ShieldAlert,
  TrendingUp,
} from 'lucide-react';

type ReportTab = 'valuation' | 'overview' | 'lowstock' | 'movement';
type LowStockFilter = 'ALL' | 'OUT_OF_STOCK' | 'LOW_STOCK' | 'NOT_CONFIGURED';
type CostStatusFilter = 'all' | 'valued' | 'unvalued';

function formatCsvCell(value: string | number | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value);
  return `"${str.replace(/"/g, '""')}"`;
}

function downloadCsv(filename: string, headers: string[], rows: Array<Array<string | number | null | undefined>>) {
  const csvContent = [
    headers.map(formatCsvCell).join(','),
    ...rows.map((row) => row.map(formatCsvCell).join(',')),
  ].join('\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function getApiErrorMessage(err: unknown): string | null {
  if (!err || typeof err !== 'object') return null;
  const e = err as { status?: number; data?: { message?: string } };
  if (e.status === 403) {
    return e.data?.message || 'Your account does not have permission to view inventory reports.';
  }
  return e.data?.message || 'Unable to load report data from server.';
}

const emptySubscribe = () => () => {};

export default function InventoryReportsPage() {
  const currentUser = useAppSelector((state: RootState) => state.auth.currentUser);
  const isSuperAdmin = currentUser?.role === 'SUPER_ADMIN';
  const userBranchId = currentUser?.assignedBranchId || currentUser?.branchId || '';

  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  // Only Super Admin fetches all branches for switching; branch users stay locked to session branch
  const { data: allBranches = [] } = useGetBranchesQuery(undefined, {
    skip: !mounted || !isSuperAdmin,
  });

  const [selectedBranchId, setSelectedBranchId] = useState<string>('all');

  const activeBranchParam = isSuperAdmin
    ? selectedBranchId === 'all'
      ? undefined
      : selectedBranchId
    : userBranchId || undefined;

  const [requestedTab, setRequestedTab] = useState<ReportTab>('valuation');
  const activeReportTab: ReportTab =
    !isSuperAdmin && requestedTab === 'valuation' ? 'overview' : requestedTab;

  // Shared filter state with 300ms search debounce (prevents API spam while typing)
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [costStatusFilter, setCostStatusFilter] = useState<CostStatusFilter>('all');
  const [lowStockFilter, setLowStockFilter] = useState<LowStockFilter>('ALL');
  const [movementPreset, setMovementPreset] = useState<DatePreset>('thisMonth');
  const [movementSortBy, setMovementSortBy] = useState<'sold' | 'activity'>('sold');
  const [movementViewMode, setMovementViewMode] = useState<'turnover' | 'ledger'>('turnover');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === debouncedSearch) return;
    const timer = setTimeout(() => {
      setDebouncedSearch(trimmed);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput, debouncedSearch]);

  const selectTab = (tab: ReportTab) => {
    setRequestedTab(tab);
    setPage(1);
  };

  const handleBranchChange = (branchId: string) => {
    setSelectedBranchId(branchId);
    setPage(1);
  };

  const branchReady = mounted && (isSuperAdmin || Boolean(activeBranchParam));

  // 1. Lightweight stock health summary (shared top context)
  const {
    data: summaryData,
    isLoading: isSummaryLoading,
    isFetching: isSummaryFetching,
    error: summaryError,
    refetch: refetchSummary,
  } = useGetInventorySummaryQuery(
    { branchId: activeBranchParam },
    { skip: !branchReady }
  );

  // 2. Super Admin Valuation Report (lazy: only runs when Valuation tab is active)
  const {
    data: valuationData,
    isLoading: isValuationLoading,
    isFetching: isValuationFetching,
    error: valuationError,
    refetch: refetchValuation,
  } = useGetInventoryValuationQuery(
    {
      branchId: activeBranchParam,
      search: debouncedSearch || undefined,
      costStatus: costStatusFilter !== 'all' ? costStatusFilter : undefined,
      page,
      limit: pageSize,
    },
    { skip: !branchReady || !isSuperAdmin || activeReportTab !== 'valuation' }
  );

  // 3. Low Stock & Reorder Risk Report (lazy: only runs when Low Stock tab is active)
  const {
    data: lowStockData,
    isLoading: isLowStockLoading,
    isFetching: isLowStockFetching,
    error: lowStockError,
    refetch: refetchLowStock,
  } = useGetInventoryLowStockQuery(
    {
      branchId: activeBranchParam,
      status: lowStockFilter,
      search: debouncedSearch || undefined,
      page,
      limit: pageSize,
    },
    { skip: !branchReady || activeReportTab !== 'lowstock' }
  );

  // 4. Turnover & Movements Report (lazy: only runs when Movement tab is active)
  const {
    data: movementsData,
    isLoading: isMovementsLoading,
    isFetching: isMovementsFetching,
    error: movementsError,
    refetch: refetchMovements,
  } = useGetInventoryMovementsQuery(
    {
      branchId: activeBranchParam,
      preset: movementPreset,
      sortBy: movementSortBy,
      search: debouncedSearch || undefined,
      page,
      limit: pageSize,
    },
    { skip: !branchReady || activeReportTab !== 'movement' }
  );

  const selectedBranchLabel = useMemo(() => {
    if (!isSuperAdmin) {
      const branchMeta = summaryData?.byBranch?.[0];
      if (branchMeta?.branchName) {
        return `${branchMeta.branchName}${branchMeta.branchCode ? ` (${branchMeta.branchCode})` : ''}`;
      }
      return currentUser?.name || 'Assigned Branch';
    }
    if (selectedBranchId === 'all') return 'All Branches (Consolidated)';
    const matched = allBranches.find((b) => b.id === selectedBranchId);
    return matched ? `${matched.name}${matched.code ? ` (${matched.code})` : ''}` : 'Selected Branch';
  }, [isSuperAdmin, selectedBranchId, allBranches, summaryData?.byBranch, currentUser?.name]);

  const activeError =
    getApiErrorMessage(summaryError) ||
    (activeReportTab === 'valuation' ? getApiErrorMessage(valuationError) : null) ||
    (activeReportTab === 'lowstock' ? getApiErrorMessage(lowStockError) : null) ||
    (activeReportTab === 'movement' ? getApiErrorMessage(movementsError) : null);

  const isAnyFetching =
    isSummaryFetching ||
    (activeReportTab === 'valuation' && isValuationFetching) ||
    (activeReportTab === 'lowstock' && isLowStockFetching) ||
    (activeReportTab === 'movement' && isMovementsFetching);

  const handleManualRefresh = () => {
    refetchSummary();
    if (activeReportTab === 'valuation' && isSuperAdmin) refetchValuation();
    if (activeReportTab === 'lowstock') refetchLowStock();
    if (activeReportTab === 'movement') refetchMovements();
  };

  const handleExportCsv = () => {
    const dateStamp = new Date().toISOString().slice(0, 10);

    if (activeReportTab === 'valuation' && valuationData?.items) {
      downloadCsv(
        `inventory-valuation-${dateStamp}.csv`,
        ['SKU', 'Product', 'Brand', 'Size', 'Thickness', 'Branch', 'Location', 'On Hand', 'Unit Cost (PKR)', 'Total Cost Value (PKR)', 'Retail Value (PKR)'],
        valuationData.items.map((item) => [
          item.sku,
          item.productName,
          item.brandName,
          item.sizeLabel,
          item.thicknessLabel,
          item.branchName,
          item.locationName,
          item.onHand,
          item.unitCost,
          item.totalValue,
          item.totalRetailValue,
        ])
      );
      return;
    }

    if (activeReportTab === 'overview' && summaryData?.byBranch) {
      downloadCsv(
        `branch-stock-health-${dateStamp}.csv`,
        ['Branch', 'Code', 'SKUs', 'On Hand', 'Reserved', 'Available', 'Low Stock', 'Out of Stock', 'Retail Value (PKR)'],
        summaryData.byBranch.map((b) => [
          b.branchName,
          b.branchCode || '',
          b.skuCount ?? 0,
          b.onHand,
          b.reserved,
          b.available,
          b.lowStockCount ?? 0,
          b.outOfStockCount ?? 0,
          b.estimatedRetailValue ?? 0,
        ])
      );
      return;
    }

    if (activeReportTab === 'lowstock' && lowStockData?.items) {
      downloadCsv(
        `inventory-low-stock-${dateStamp}.csv`,
        ['SKU', 'Product', 'Brand', 'Size', 'Branch', 'Location', 'On Hand', 'Reserved', 'Available', 'Reorder Level', 'Deficit', 'Status'],
        lowStockData.items.map((item) => [
          item.sku,
          item.productName,
          item.brandName,
          item.sizeLabel,
          item.branchName,
          item.locationName,
          item.onHand,
          item.reserved,
          item.available,
          item.hasReorderLevel ? item.reorderLevel : 'Not Set',
          item.deficit,
          item.status,
        ])
      );
      return;
    }

    if (activeReportTab === 'movement' && movementsData) {
      if (movementViewMode === 'turnover' && movementsData.topMovingSkus) {
        downloadCsv(
          `inventory-turnover-${dateStamp}.csv`,
          ['SKU', 'Product', 'Brand', 'Size', 'Entries', 'Added (+)', 'Removed (-)', 'Sold', 'Transfers', 'Net Change'],
          movementsData.topMovingSkus.map((item) => [
            item.sku,
            item.productName,
            item.brandName,
            item.sizeLabel,
            item.movementCount,
            item.unitsIn,
            item.unitsOut,
            item.salesUnits,
            item.transferUnits,
            item.netChange,
          ])
        );
      } else if (movementsData.movements) {
        downloadCsv(
          `inventory-movements-${dateStamp}.csv`,
          ['Movement #', 'Date', 'SKU', 'Branch', 'Location', 'Type', 'Qty Diff', 'Prev Balance', 'New Balance', 'Reference', 'Reason'],
          movementsData.movements.map((m) => [
            m.movementNumber,
            m.timestamp,
            m.sku,
            m.branchName || '',
            m.locationName || '',
            m.movementType,
            m.quantityDifference,
            m.previousBalance,
            m.newBalance,
            m.referenceId || '',
            m.reason || '',
          ])
        );
      }
    }
  };

  return (
    <AppLayout title="Inventory Reports" subtitle="Live Stock Valuation, Replenishment Risk & Movement Turnover">
      <div className="space-y-5">
        {/* Header Bar */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white p-5 rounded-xl border border-gray-200/80 shadow-xs print:border-0 print:shadow-none print:p-0">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-xl sm:text-2xl font-bold text-gray-900 tracking-tight">
                Inventory Intelligence Reports
              </h1>
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                  isSuperAdmin
                    ? 'bg-purple-50 text-purple-700 border border-purple-200'
                    : 'bg-blue-50 text-brand-blue border border-blue-200'
                }`}
              >
                <Building2 className="w-3.5 h-3.5" />
                {selectedBranchLabel}
              </span>
            </div>
            <p className="text-sm text-gray-500 mt-1">
              {isSuperAdmin
                ? 'Enterprise-wide cost valuation, multi-branch stock health, reorder alerts, and SKU velocity.'
                : 'Real-time branch stock health, stockout alerts, and SKU movement velocity.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 print:hidden">
            {isSuperAdmin && (
              <select
                aria-label="Filter report by branch"
                value={selectedBranchId}
                onChange={(e) => handleBranchChange(e.target.value)}
                className="px-3 py-2 text-sm bg-gray-50 border border-gray-200 rounded-lg text-gray-900 font-medium focus:outline-hidden focus:border-brand-blue"
              >
                <option value="all">All Branches (Consolidated)</option>
                {allBranches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} {b.code ? `(${b.code})` : ''}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={handleManualRefresh}
              disabled={isAnyFetching}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-white hover:bg-gray-50 disabled:opacity-60 text-gray-700 border border-gray-200 text-sm font-semibold rounded-lg shadow-2xs transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 text-gray-500 ${isAnyFetching ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>

            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-white hover:bg-gray-50 text-gray-700 border border-gray-200 text-sm font-semibold rounded-lg shadow-2xs transition-colors cursor-pointer"
            >
              <Download className="w-4 h-4 text-gray-500" />
              <span>Export CSV</span>
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-brand-blue hover:bg-blue-700 text-white text-sm font-semibold rounded-lg shadow-2xs transition-colors cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>Print</span>
            </button>
          </div>
        </div>

        {/* Permission / Server Error Banner */}
        {activeError && (
          <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 flex items-start gap-3">
            <ShieldAlert className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-bold text-rose-900">Report Access / Load Notice</p>
              <p className="text-xs text-rose-700 mt-0.5">{activeError}</p>
            </div>
          </div>
        )}

        {/* Top Shared Stock Summary Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
          <div className="bg-white p-4 rounded-xl border border-gray-200/80 shadow-xs">
            <span className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider block">
              On Hand Units
            </span>
            <span className="text-xl font-bold text-gray-900 mt-1 block">
              {isSummaryLoading ? '...' : (summaryData?.totalOnHand ?? 0).toLocaleString()}
            </span>
            <span className="text-[11px] text-gray-500 mt-0.5 block">
              {summaryData?.totalSkusCount ?? 0} active SKUs
            </span>
          </div>

          <div className="bg-white p-4 rounded-xl border border-gray-200/80 shadow-xs">
            <span className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider block">
              Available for Sale
            </span>
            <span className="text-xl font-bold text-emerald-700 mt-1 block">
              {isSummaryLoading ? '...' : (summaryData?.totalAvailable ?? 0).toLocaleString()}
            </span>
            <span className="text-[11px] text-gray-500 mt-0.5 block">
              Reserved: {(summaryData?.totalReserved ?? 0).toLocaleString()} units
            </span>
          </div>

          <div className="bg-white p-4 rounded-xl border border-gray-200/80 shadow-xs">
            <span className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider block">
              Out of Stock SKUs
            </span>
            <span className="text-xl font-bold text-rose-600 mt-1 block">
              {isSummaryLoading ? '...' : (summaryData?.outOfStockCount ?? 0).toLocaleString()}
            </span>
            <span className="text-[11px] text-gray-500 mt-0.5 block">
              Low stock: {(summaryData?.lowStockCount ?? 0).toLocaleString()} SKUs
            </span>
          </div>

          <div className="bg-white p-4 rounded-xl border border-gray-200/80 shadow-xs">
            <span className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider block">
              In-Transit Stock
            </span>
            <span className="text-xl font-bold text-indigo-700 mt-1 block">
              {isSummaryLoading ? '...' : (summaryData?.inTransitUnits ?? 0).toLocaleString()} units
            </span>
            <span className="text-[11px] text-gray-500 mt-0.5 block">
              {summaryData?.inTransitTransfersCount ?? 0} active transfers
            </span>
          </div>

          <div className="bg-white p-4 rounded-xl border border-gray-200/80 shadow-xs col-span-2 lg:col-span-1">
            <span className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider block">
              Estimated Retail Value
            </span>
            <span className="text-xl font-bold text-brand-blue mt-1 block">
              PKR {isSummaryLoading ? '...' : Math.round(summaryData?.estimatedRetailValue ?? 0).toLocaleString()}
            </span>
            <span className="text-[11px] text-gray-500 mt-0.5 block">
              Damaged/Quarantined: {(summaryData?.quarantinedUnits ?? 0).toLocaleString()} units
            </span>
          </div>
        </div>

        {/* Tabs & Shared Toolbar */}
        <div className="bg-white rounded-xl border border-gray-200/80 shadow-xs overflow-hidden">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 px-4 pt-3 border-b border-gray-200 print:hidden">
            <div className="flex overflow-x-auto scrollbar-none gap-1">
              {isSuperAdmin ? (
                <button
                  type="button"
                  onClick={() => selectTab('valuation')}
                  className={`flex items-center gap-2 pb-3 px-4 font-semibold text-sm border-b-2 whitespace-nowrap transition-all cursor-pointer ${
                    activeReportTab === 'valuation'
                      ? 'border-brand-blue text-brand-blue'
                      : 'border-transparent text-gray-500 hover:text-gray-800'
                  }`}
                >
                  <DollarSign className="w-4 h-4" />
                  <span>Asset Valuation (Cost)</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => selectTab('overview')}
                  className={`flex items-center gap-2 pb-3 px-4 font-semibold text-sm border-b-2 whitespace-nowrap transition-all cursor-pointer ${
                    activeReportTab === 'overview'
                      ? 'border-brand-blue text-brand-blue'
                      : 'border-transparent text-gray-500 hover:text-gray-800'
                  }`}
                >
                  <Boxes className="w-4 h-4" />
                  <span>Branch Stock Health</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => selectTab('lowstock')}
                className={`flex items-center gap-2 pb-3 px-4 font-semibold text-sm border-b-2 whitespace-nowrap transition-all cursor-pointer ${
                  activeReportTab === 'lowstock'
                    ? 'border-amber-600 text-amber-600'
                    : 'border-transparent text-gray-500 hover:text-gray-800'
                }`}
              >
                <AlertTriangle className="w-4 h-4" />
                <span>Stockout Risk &amp; Reorder</span>
              </button>

              <button
                type="button"
                onClick={() => selectTab('movement')}
                className={`flex items-center gap-2 pb-3 px-4 font-semibold text-sm border-b-2 whitespace-nowrap transition-all cursor-pointer ${
                  activeReportTab === 'movement'
                    ? 'border-purple-600 text-purple-600'
                    : 'border-transparent text-gray-500 hover:text-gray-800'
                }`}
              >
                <History className="w-4 h-4" />
                <span>Stock Activity &amp; Sales</span>
              </button>
            </div>

            {/* Active Tab Search & Filter Controls */}
            {activeReportTab !== 'overview' && (
              <div className="flex flex-wrap items-center gap-2 pb-3">
                <div className="relative">
                  <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="Search SKU, product, brand..."
                    className="pl-9 pr-3 py-1.5 text-sm bg-gray-50 border border-gray-200 rounded-lg text-gray-900 w-56 focus:outline-hidden focus:border-brand-blue"
                  />
                </div>

                {activeReportTab === 'valuation' && isSuperAdmin && (
                  <select
                    aria-label="Filter by cost basis"
                    value={costStatusFilter}
                    onChange={(e) => {
                      setCostStatusFilter(e.target.value as CostStatusFilter);
                      setPage(1);
                    }}
                    className="px-2.5 py-1.5 text-sm bg-gray-50 border border-gray-200 rounded-lg text-gray-700"
                  >
                    <option value="all">All Cost Basis</option>
                    <option value="valued">Cost Verified Only</option>
                    <option value="unvalued">Missing Unit Cost Only</option>
                  </select>
                )}

                {activeReportTab === 'lowstock' && (
                  <select
                    aria-label="Filter stock alert status"
                    value={lowStockFilter}
                    onChange={(e) => {
                      setLowStockFilter(e.target.value as LowStockFilter);
                      setPage(1);
                    }}
                    className="px-2.5 py-1.5 text-sm bg-gray-50 border border-gray-200 rounded-lg text-gray-700"
                  >
                    <option value="ALL">All Alerts</option>
                    <option value="OUT_OF_STOCK">Out of Stock</option>
                    <option value="LOW_STOCK">Low Stock</option>
                    <option value="NOT_CONFIGURED">Reorder Level Not Set</option>
                  </select>
                )}

                {activeReportTab === 'movement' && (
                  <>
                    <select
                      aria-label="Movement date range"
                      value={movementPreset}
                      onChange={(e) => {
                        setMovementPreset(e.target.value as DatePreset);
                        setPage(1);
                      }}
                      className="px-2.5 py-1.5 text-sm bg-gray-50 border border-gray-200 rounded-lg text-gray-700"
                    >
                      <option value="today">Today</option>
                      <option value="last7days">Last 7 Days</option>
                      <option value="thisMonth">This Month</option>
                      <option value="lastMonth">Last Month</option>
                      <option value="all">All Time</option>
                    </select>

                    {movementViewMode === 'turnover' && (
                      <select
                        aria-label="Sort product summary"
                        value={movementSortBy}
                        onChange={(e) => {
                          setMovementSortBy(e.target.value as 'sold' | 'activity');
                          setPage(1);
                        }}
                        className="px-2.5 py-1.5 text-sm bg-gray-50 border border-gray-200 rounded-lg text-gray-700"
                      >
                        <option value="sold">Sort: Most Sold</option>
                        <option value="activity">Sort: Most Stock Activity</option>
                      </select>
                    )}

                    <div className="inline-flex rounded-lg border border-gray-200 bg-gray-50 p-0.5 text-xs font-semibold">
                      <button
                        type="button"
                        onClick={() => {
                          setMovementViewMode('turnover');
                          setPage(1);
                        }}
                        className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                          movementViewMode === 'turnover'
                            ? 'bg-white text-purple-700 shadow-2xs'
                            : 'text-gray-600 hover:text-gray-900'
                        }`}
                      >
                        Product Summary
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMovementViewMode('ledger');
                          setPage(1);
                        }}
                        className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                          movementViewMode === 'ledger'
                            ? 'bg-white text-purple-700 shadow-2xs'
                            : 'text-gray-600 hover:text-gray-900'
                        }`}
                      >
                        History Log
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>

          {/* ==========================================================
              TAB 1A (SUPER ADMIN): ASSET VALUATION & COST HEALTH
             ========================================================== */}
          {activeReportTab === 'valuation' && isSuperAdmin && (
            <div className="p-5 space-y-5">
              {/* Cost Valuation Summary Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-slate-50 p-4 rounded-xl border border-slate-200/80">
                  <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider block">
                    Total Asset Valuation (Cost)
                  </span>
                  <span className="text-2xl font-bold text-slate-900 mt-1.5 block">
                    PKR {isValuationLoading ? '...' : Math.round(valuationData?.totalValuation ?? 0).toLocaleString()}
                  </span>
                  <p className="text-xs text-slate-500 mt-1">
                    {(valuationData?.uniqueSkusCount ?? 0).toLocaleString()} unique SKUs •{' '}
                    {(valuationData?.totalUnits ?? 0).toLocaleString()} units
                  </p>
                </div>

                <div className="bg-emerald-50/60 p-4 rounded-xl border border-emerald-200/70">
                  <span className="text-xs font-semibold text-emerald-700 uppercase tracking-wider block">
                    Salable Stock Value
                  </span>
                  <span className="text-2xl font-bold text-emerald-800 mt-1.5 block">
                    PKR {isValuationLoading ? '...' : Math.round(valuationData?.salableValuation ?? 0).toLocaleString()}
                  </span>
                  <p className="text-xs text-emerald-700 mt-1">
                    {(valuationData?.salableUnits ?? 0).toLocaleString()} salable units
                  </p>
                </div>

                <div className="bg-rose-50/50 p-4 rounded-xl border border-rose-200/70">
                  <span className="text-xs font-semibold text-rose-700 uppercase tracking-wider block">
                    Damaged / Quarantine Value
                  </span>
                  <span className="text-2xl font-bold text-rose-800 mt-1.5 block">
                    PKR {isValuationLoading ? '...' : Math.round(valuationData?.quarantinedValuation ?? 0).toLocaleString()}
                  </span>
                  <p className="text-xs text-rose-700 mt-1">
                    {(valuationData?.quarantinedUnits ?? 0).toLocaleString()} quarantined units
                  </p>
                </div>

                <div className="bg-amber-50/60 p-4 rounded-xl border border-amber-200/70">
                  <span className="text-xs font-semibold text-amber-800 uppercase tracking-wider block">
                    Unvalued Stock (Missing Cost)
                  </span>
                  <span className="text-2xl font-bold text-amber-700 mt-1.5 block">
                    {isValuationLoading ? '...' : (valuationData?.unvaluedUnits ?? 0).toLocaleString()} units
                  </span>
                  <p className="text-xs text-amber-800 mt-1">
                    {(valuationData?.missingCostSkusCount ?? 0).toLocaleString()} stock rows missing purchasePrice
                  </p>
                </div>
              </div>

              {/* Consolidated Branch Breakdown (when viewing All Branches) */}
              {selectedBranchId === 'all' && valuationData?.byBranch && valuationData.byBranch.length > 0 && (
                <div className="border border-gray-200 rounded-xl overflow-hidden">
                  <div className="px-4 py-3 bg-gray-50 border-b border-gray-200 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Layers className="w-4 h-4 text-brand-blue" />
                      <h3 className="font-bold text-gray-900 text-sm">Branch-Wise Valuation Breakdown</h3>
                    </div>
                    <span className="text-xs text-gray-500">Click a branch row to drill down</span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-gray-50/60 text-xs font-semibold text-gray-600 uppercase border-b border-gray-200">
                        <tr>
                          <th className="py-2.5 px-4">Branch</th>
                          <th className="py-2.5 px-3 text-center">Unique SKUs</th>
                          <th className="py-2.5 px-3 text-center">Total Units</th>
                          <th className="py-2.5 px-3 text-right">Asset Cost Value</th>
                          <th className="py-2.5 px-4 text-right">Potential Retail Value</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {valuationData.byBranch.map((b) => (
                          <tr
                            key={b.branchId}
                            onClick={() => handleBranchChange(b.branchId)}
                            className="hover:bg-blue-50/40 cursor-pointer transition-colors"
                          >
                            <td className="py-2.5 px-4 font-semibold text-gray-900 text-xs">
                              {b.branchName}{' '}
                              {b.branchCode && <span className="text-gray-400 font-normal">({b.branchCode})</span>}
                            </td>
                            <td className="py-2.5 px-3 text-center text-xs font-medium text-gray-700">{b.skuCount}</td>
                            <td className="py-2.5 px-3 text-center text-xs font-bold text-gray-900">
                              {b.units.toLocaleString()}
                            </td>
                            <td className="py-2.5 px-3 text-right text-xs font-bold text-emerald-700">
                              PKR {Math.round(b.valuation).toLocaleString()}
                            </td>
                            <td className="py-2.5 px-4 text-right text-xs font-semibold text-gray-700">
                              PKR {Math.round(b.retailValue).toLocaleString()}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* SKU Valuation Table */}
              <div className="border border-gray-200 rounded-xl overflow-hidden">
                <div className="px-4 py-3 bg-gray-50 border-b border-gray-200 flex items-center justify-between">
                  <h3 className="font-bold text-gray-900 text-sm">SKU-Wise Asset Valuation Schedule</h3>
                  <span className="text-xs text-gray-500">
                    {(valuationData?.pagination?.totalCount ?? 0).toLocaleString()} stock rows matched
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-gray-50/50 text-xs font-semibold text-gray-600 uppercase border-b border-gray-200">
                      <tr>
                        <th className="py-2.5 px-4">SKU</th>
                        <th className="py-2.5 px-4">Product &amp; Spec</th>
                        <th className="py-2.5 px-4">Branch / Location</th>
                        <th className="py-2.5 px-3 text-center">On Hand</th>
                        <th className="py-2.5 px-3 text-right">Unit Cost</th>
                        <th className="py-2.5 px-3 text-right">Total Cost Value</th>
                        <th className="py-2.5 px-4 text-right">Retail Value</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {isValuationLoading ? (
                        <tr>
                          <td colSpan={7} className="py-10 text-center text-gray-500 text-sm">
                            Loading valuation schedule...
                          </td>
                        </tr>
                      ) : !valuationData?.items || valuationData.items.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-10 text-center text-gray-500 text-sm">
                            No stock items match your current filter.
                          </td>
                        </tr>
                      ) : (
                        valuationData.items.map((item) => (
                          <tr key={item.id} className="hover:bg-gray-50/70">
                            <td className="py-2.5 px-4 font-mono font-bold text-gray-900 text-xs">{item.sku}</td>
                            <td className="py-2.5 px-4">
                              <p className="font-semibold text-gray-800 text-xs">{item.productName}</p>
                              <p className="text-[11px] text-gray-500">
                                {item.brandName} • {item.sizeLabel}
                                {item.thicknessLabel ? ` (${item.thicknessLabel})` : ''}
                              </p>
                            </td>
                            <td className="py-2.5 px-4 text-xs text-gray-700">
                              <span className="font-medium text-gray-900 block">{item.branchName}</span>
                              <span className="text-[11px] text-gray-500">{item.locationName}</span>
                            </td>
                            <td className="py-2.5 px-3 text-center font-bold text-gray-900">{item.onHand}</td>
                            <td className="py-2.5 px-3 text-right text-xs font-medium text-gray-700">
                              {item.hasCost ? (
                                `PKR ${item.unitCost.toLocaleString()}`
                              ) : (
                                <span className="text-amber-600 italic">Missing Cost</span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-right text-xs font-bold text-gray-900">
                              {item.hasCost ? `PKR ${Math.round(item.totalValue).toLocaleString()}` : '-'}
                            </td>
                            <td className="py-2.5 px-4 text-right text-xs font-semibold text-slate-600">
                              PKR {Math.round(item.totalRetailValue).toLocaleString()}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>

                <Pagination
                  currentPage={page}
                  totalItems={valuationData?.pagination?.totalCount ?? 0}
                  pageSize={pageSize}
                  onPageChange={setPage}
                  onPageSizeChange={(size) => {
                    setPageSize(size);
                    setPage(1);
                  }}
                  itemName="valuation records"
                />
              </div>
            </div>
          )}

          {/* ==========================================================
              TAB 1B (BRANCH USER): BRANCH STOCK HEALTH OVERVIEW
             ========================================================== */}
          {activeReportTab === 'overview' && !isSuperAdmin && (
            <div className="p-5 space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="bg-slate-50 p-4 rounded-xl border border-slate-200/80">
                  <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider block">
                    Salable Floor &amp; Warehouse Stock
                  </span>
                  <span className="text-2xl font-bold text-slate-900 mt-1.5 block">
                    {(summaryData?.salableUnits ?? 0).toLocaleString()} units
                  </span>
                  <p className="text-xs text-slate-500 mt-1">Excludes damaged / quarantined items</p>
                </div>

                <div className="bg-amber-50/60 p-4 rounded-xl border border-amber-200/70">
                  <span className="text-xs font-semibold text-amber-800 uppercase tracking-wider block">
                    Attention Required
                  </span>
                  <span className="text-2xl font-bold text-amber-700 mt-1.5 block">
                    {((summaryData?.outOfStockCount ?? 0) + (summaryData?.lowStockCount ?? 0)).toLocaleString()} SKUs
                  </span>
                  <p className="text-xs text-amber-800 mt-1">
                    {summaryData?.outOfStockCount ?? 0} out of stock • {summaryData?.lowStockCount ?? 0} low stock
                  </p>
                </div>

                <div className="bg-blue-50/60 p-4 rounded-xl border border-blue-200/70">
                  <span className="text-xs font-semibold text-brand-blue uppercase tracking-wider block">
                    Branch Retail Stock Value
                  </span>
                  <span className="text-2xl font-bold text-brand-blue mt-1.5 block">
                    PKR {Math.round(summaryData?.estimatedRetailValue ?? 0).toLocaleString()}
                  </span>
                  <p className="text-xs text-blue-700 mt-1">Valued at standard retail selling prices</p>
                </div>
              </div>

              <div className="bg-gray-50 border border-gray-200 rounded-xl p-4 text-xs text-gray-600 flex items-center justify-between">
                  <span>
                  Purchase cost asset valuation is restricted to Super Admin. Use the{' '}
                  <strong>Stockout Risk &amp; Reorder</strong> and <strong>Stock Activity &amp; Sales</strong> tabs above
                  to monitor replenishment needs and best-selling items for your branch.
                </span>
              </div>
            </div>
          )}

          {/* ==========================================================
              TAB 2: STOCKOUT RISK & REPLENISHMENT ANALYSIS
             ========================================================== */}
          {activeReportTab === 'lowstock' && (
            <div className="p-5 space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3.5">
                <div className="bg-rose-50/60 p-4 rounded-xl border border-rose-200/80">
                  <span className="text-xs font-semibold text-rose-700 uppercase block">Out of Stock</span>
                  <span className="text-2xl font-bold text-rose-800 mt-1 block">
                    {isLowStockLoading ? '...' : (lowStockData?.summary?.outOfStockCount ?? 0).toLocaleString()}
                  </span>
                </div>
                <div className="bg-amber-50/60 p-4 rounded-xl border border-amber-200/80">
                  <span className="text-xs font-semibold text-amber-700 uppercase block">Low Stock</span>
                  <span className="text-2xl font-bold text-amber-800 mt-1 block">
                    {isLowStockLoading ? '...' : (lowStockData?.summary?.lowStockCount ?? 0).toLocaleString()}
                  </span>
                </div>
                <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                  <span className="text-xs font-semibold text-slate-600 uppercase block">Reorder Not Set</span>
                  <span className="text-2xl font-bold text-slate-800 mt-1 block">
                    {isLowStockLoading ? '...' : (lowStockData?.summary?.notConfiguredCount ?? 0).toLocaleString()}
                  </span>
                </div>
                <div className="bg-blue-50/60 p-4 rounded-xl border border-blue-200/80">
                  <span className="text-xs font-semibold text-brand-blue uppercase block">Total Deficit Units</span>
                  <span className="text-2xl font-bold text-brand-blue mt-1 block">
                    +{isLowStockLoading ? '...' : (lowStockData?.summary?.totalDeficitUnits ?? 0).toLocaleString()}
                  </span>
                </div>
              </div>

              <div className="border border-gray-200 rounded-xl overflow-hidden">
                <div className="p-4 bg-amber-50/40 border-b border-amber-200/80 flex items-center justify-between">
                  <div>
                    <h3 className="font-bold text-amber-950 text-sm">Replenishment Priority Schedule</h3>
                    <p className="text-xs text-amber-800/80 mt-0.5">
                      Sorted by lowest available quantity first for urgent purchase or branch transfer.
                    </p>
                  </div>
                  <span className="text-xs font-bold text-amber-800 bg-amber-100 px-3 py-1 rounded-full">
                    {(lowStockData?.pagination?.totalCount ?? 0).toLocaleString()} items
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-gray-50 text-xs font-semibold text-gray-600 uppercase border-b border-gray-200">
                      <tr>
                        <th className="py-3 px-4">SKU</th>
                        <th className="py-3 px-4">Product &amp; Spec</th>
                        <th className="py-3 px-4">Branch / Location</th>
                        <th className="py-3 px-3 text-center">On Hand</th>
                        <th className="py-3 px-3 text-center">Available</th>
                        <th className="py-3 px-3 text-center">Reorder Lvl</th>
                        <th className="py-3 px-3 text-center">Deficit</th>
                        <th className="py-3 px-4">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {isLowStockLoading ? (
                        <tr>
                          <td colSpan={8} className="py-12 text-center text-gray-500">
                            Loading replenishment alerts...
                          </td>
                        </tr>
                      ) : !lowStockData?.items || lowStockData.items.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="py-12 text-center text-gray-500">
                            No SKUs match this alert filter.
                          </td>
                        </tr>
                      ) : (
                        lowStockData.items.map((item) => (
                          <tr key={item.id} className="hover:bg-amber-50/20">
                            <td className="py-3 px-4 font-mono font-bold text-gray-900 text-xs">{item.sku}</td>
                            <td className="py-3 px-4">
                              <p className="font-semibold text-gray-900 text-xs">{item.productName}</p>
                              <p className="text-[11px] text-gray-500">
                                {item.brandName} • {item.sizeLabel}
                                {item.thicknessLabel ? ` (${item.thicknessLabel})` : ''}
                              </p>
                            </td>
                            <td className="py-3 px-4 text-xs text-gray-700">
                              <span className="font-medium text-gray-900 block">{item.branchName}</span>
                              {item.locationName && (
                                <span className="text-[11px] text-gray-500">{item.locationName}</span>
                              )}
                            </td>
                            <td className="py-3 px-3 text-center font-medium text-gray-700">{item.onHand}</td>
                            <td className="py-3 px-3 text-center font-bold text-red-600">{item.available}</td>
                            <td className="py-3 px-3 text-center font-semibold text-gray-700">
                              {item.hasReorderLevel ? item.reorderLevel : <span className="text-gray-400">Unset</span>}
                            </td>
                            <td className="py-3 px-3 text-center font-bold text-amber-700">
                              {item.deficit > 0 ? `+${item.deficit}` : '-'}
                            </td>
                            <td className="py-3 px-4">
                              <span
                                className={`inline-block px-2.5 py-0.5 text-xs font-bold rounded-full ${
                                  item.status === 'OUT_OF_STOCK'
                                    ? 'bg-red-100 text-red-800'
                                    : item.status === 'LOW_STOCK'
                                    ? 'bg-amber-100 text-amber-800'
                                    : 'bg-slate-100 text-slate-700'
                                }`}
                              >
                                {item.status.replace(/_/g, ' ')}
                              </span>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>

                <Pagination
                  currentPage={page}
                  totalItems={lowStockData?.pagination?.totalCount ?? 0}
                  pageSize={pageSize}
                  onPageChange={setPage}
                  onPageSizeChange={(size) => {
                    setPageSize(size);
                    setPage(1);
                  }}
                  itemName="stock alerts"
                />
              </div>
            </div>
          )}

          {/* ==========================================================
              TAB 3: STOCK ACTIVITY & SALES SUMMARY
             ========================================================== */}
          {activeReportTab === 'movement' && (
            <div className="p-5 space-y-5">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
                <div className="bg-purple-50/60 p-4 rounded-xl border border-purple-200/80">
                  <span className="text-xs font-semibold text-purple-700 uppercase block">Stock Updates</span>
                  <span className="text-2xl font-bold text-purple-900 mt-1 block">
                    {isMovementsLoading ? '...' : (movementsData?.summary?.totalTransactions ?? 0).toLocaleString()}
                  </span>
                  <span className="text-[11px] text-purple-700 mt-0.5 block">
                    {(movementsData?.summary?.uniqueSkusMoved ?? 0).toLocaleString()} items changed
                  </span>
                </div>
                <div className="bg-emerald-50/60 p-4 rounded-xl border border-emerald-200/80">
                  <span className="text-xs font-semibold text-emerald-700 uppercase block">Stock Added (+)</span>
                  <span className="text-2xl font-bold text-emerald-800 mt-1 block">
                    +{isMovementsLoading ? '...' : (movementsData?.summary?.totalUnitsIn ?? 0).toLocaleString()}
                  </span>
                  <span className="text-[11px] text-emerald-700 mt-0.5 block">Received, returned, or added</span>
                </div>
                <div className="bg-rose-50/60 p-4 rounded-xl border border-rose-200/80">
                  <span className="text-xs font-semibold text-rose-700 uppercase block">Stock Removed (-)</span>
                  <span className="text-2xl font-bold text-rose-800 mt-1 block">
                    -{isMovementsLoading ? '...' : (movementsData?.summary?.totalUnitsOut ?? 0).toLocaleString()}
                  </span>
                  <span className="text-[11px] text-rose-700 mt-0.5 block">Sold, transferred, or deducted</span>
                </div>
                <div className="bg-blue-50/60 p-4 rounded-xl border border-blue-200/80">
                  <span className="text-xs font-semibold text-brand-blue uppercase block">Total Units Sold</span>
                  <span className="text-2xl font-bold text-brand-blue mt-1 block">
                    {isMovementsLoading ? '...' : (movementsData?.summary?.totalSalesUnits ?? 0).toLocaleString()}
                  </span>
                  <span className="text-[11px] text-blue-700 mt-0.5 block">Sold via POS &amp; invoices</span>
                </div>
              </div>

              {movementViewMode === 'turnover' ? (
                <div className="border border-gray-200 rounded-xl overflow-hidden">
                  <div className="p-4 bg-gray-50 border-b border-gray-200 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <TrendingUp className="w-4 h-4 text-purple-600" />
                      <div>
                        <h3 className="font-bold text-gray-900 text-sm">
                          {movementSortBy === 'sold'
                            ? 'Top Selling Products & Stock Changes'
                            : 'Most Active Products by Stock Changes'}
                        </h3>
                        <p className="text-xs text-gray-500">
                          Period: {movementsData?.period?.label || movementPreset} • Net Change = Added − Removed
                        </p>
                      </div>
                    </div>
                    <span className="text-xs text-gray-500">
                      {(movementsData?.turnoverPagination?.totalCount ?? 0).toLocaleString()} items
                    </span>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-gray-50/60 text-xs font-semibold text-gray-600 uppercase border-b border-gray-200">
                        <tr>
                          <th className="py-2.5 px-4">Rank &amp; SKU</th>
                          <th className="py-2.5 px-4">Product &amp; Spec</th>
                          <th className="py-2.5 px-3 text-center">Entries</th>
                          <th className="py-2.5 px-3 text-center">Added (+)</th>
                          <th className="py-2.5 px-3 text-center">Removed (-)</th>
                          <th className="py-2.5 px-3 text-center">Sold</th>
                          <th className="py-2.5 px-3 text-center">Transfers</th>
                          <th className="py-2.5 px-4 text-right">Net Change</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {isMovementsLoading ? (
                          <tr>
                            <td colSpan={8} className="py-12 text-center text-gray-500">
                              Loading product stock activity...
                            </td>
                          </tr>
                        ) : !movementsData?.topMovingSkus || movementsData.topMovingSkus.length === 0 ? (
                          <tr>
                            <td colSpan={8} className="py-12 text-center text-gray-500">
                              No stock changes recorded in this period.
                            </td>
                          </tr>
                        ) : (
                          movementsData.topMovingSkus.map((item, idx) => (
                            <tr key={item.sku} className="hover:bg-gray-50/70">
                              <td className="py-2.5 px-4">
                                <div className="flex items-center gap-2.5">
                                  <span className="w-6 h-6 rounded-full bg-purple-100 text-purple-700 font-bold text-xs flex items-center justify-center shrink-0">
                                    #{(page - 1) * pageSize + idx + 1}
                                  </span>
                                  <span className="font-mono font-bold text-gray-900 text-xs">{item.sku}</span>
                                </div>
                              </td>
                              <td className="py-2.5 px-4">
                                <p className="font-semibold text-gray-800 text-xs">{item.productName}</p>
                                <p className="text-[11px] text-gray-500">
                                  {item.brandName} • {item.sizeLabel}
                                  {item.thicknessLabel ? ` (${item.thicknessLabel})` : ''}
                                </p>
                              </td>
                              <td className="py-2.5 px-3 text-center text-xs font-semibold text-gray-700">
                                {item.movementCount}
                              </td>
                              <td className="py-2.5 px-3 text-center text-xs font-bold text-emerald-700">
                                +{item.unitsIn}
                              </td>
                              <td className="py-2.5 px-3 text-center text-xs font-bold text-rose-700">
                                -{item.unitsOut}
                              </td>
                              <td className="py-2.5 px-3 text-center text-xs font-semibold text-brand-blue">
                                {item.salesUnits}
                              </td>
                              <td className="py-2.5 px-3 text-center text-xs font-medium text-indigo-700">
                                {item.transferUnits}
                              </td>
                              <td
                                className={`py-2.5 px-4 text-right text-xs font-bold ${
                                  item.netChange > 0
                                    ? 'text-emerald-700'
                                    : item.netChange < 0
                                    ? 'text-rose-700'
                                    : 'text-gray-700'
                                }`}
                              >
                                {item.netChange > 0 ? `+${item.netChange}` : item.netChange} units
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>

                  <Pagination
                    currentPage={page}
                    totalItems={movementsData?.turnoverPagination?.totalCount ?? 0}
                    pageSize={pageSize}
                    onPageChange={setPage}
                    onPageSizeChange={(size) => {
                      setPageSize(size);
                      setPage(1);
                    }}
                    itemName="items"
                  />
                </div>
              ) : (
                <div className="border border-gray-200 rounded-xl overflow-hidden">
                  <div className="p-4 bg-gray-50 border-b border-gray-200 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <ArrowDownUp className="w-4 h-4 text-purple-600" />
                      <h3 className="font-bold text-gray-900 text-sm">Detailed Stock History Log</h3>
                    </div>
                    <span className="text-xs text-gray-500">
                      {(movementsData?.pagination?.totalCount ?? 0).toLocaleString()} entries
                    </span>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-gray-50/60 text-xs font-semibold text-gray-600 uppercase border-b border-gray-200">
                        <tr>
                          <th className="py-2.5 px-4">Ref # / Date</th>
                          <th className="py-2.5 px-4">SKU</th>
                          <th className="py-2.5 px-4">Branch / Location</th>
                          <th className="py-2.5 px-3">Type</th>
                          <th className="py-2.5 px-3 text-center">Qty Change</th>
                          <th className="py-2.5 px-4 text-right">Balance (Before → After)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {isMovementsLoading ? (
                          <tr>
                            <td colSpan={6} className="py-12 text-center text-gray-500">
                              Loading stock movement ledger...
                            </td>
                          </tr>
                        ) : !movementsData?.movements || movementsData.movements.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="py-12 text-center text-gray-500">
                              No movement entries found in this range.
                            </td>
                          </tr>
                        ) : (
                          movementsData.movements.map((m) => (
                            <tr key={m.id} className="hover:bg-gray-50/70">
                              <td className="py-2.5 px-4 text-xs">
                                <span className="font-mono font-bold text-gray-900 block">{m.movementNumber}</span>
                                <span className="text-[11px] text-gray-500">
                                  {new Date(m.timestamp).toLocaleString()}
                                </span>
                              </td>
                              <td className="py-2.5 px-4 font-mono font-bold text-xs text-gray-900">{m.sku}</td>
                              <td className="py-2.5 px-4 text-xs text-gray-700">
                                <span className="font-medium text-gray-900 block">{m.branchName}</span>
                                {m.locationName && (
                                  <span className="text-[11px] text-gray-500">{m.locationName}</span>
                                )}
                              </td>
                              <td className="py-2.5 px-3 text-xs font-semibold text-gray-700">
                                {m.movementType.replace(/_/g, ' ')}
                              </td>
                              <td
                                className={`py-2.5 px-3 text-center text-xs font-bold ${
                                  m.quantityDifference >= 0 ? 'text-emerald-700' : 'text-rose-700'
                                }`}
                              >
                                {m.quantityDifference >= 0 ? `+${m.quantityDifference}` : m.quantityDifference}
                              </td>
                              <td className="py-2.5 px-4 text-right text-xs font-medium text-gray-700">
                                {m.previousBalance} → <strong className="text-gray-900">{m.newBalance}</strong>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>

                  <Pagination
                    currentPage={page}
                    totalItems={movementsData?.pagination?.totalCount ?? 0}
                    pageSize={pageSize}
                    onPageChange={setPage}
                    onPageSizeChange={(size) => {
                      setPageSize(size);
                      setPage(1);
                    }}
                    itemName="movements"
                  />
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </AppLayout>
  );
}

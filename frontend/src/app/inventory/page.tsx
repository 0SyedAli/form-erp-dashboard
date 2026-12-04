'use client';

import React, { useMemo, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import AppLayout from '@/components/layout/AppLayout';
import { useAppSelector, RootState } from '@/store';
import { useGetBranchesQuery } from '@/store/services/catalogueApi';
import { useGetInventoryDashboardQuery } from '@/store/services/inventoryApi';
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowLeftRight,
  BarChart3,
  Boxes,
  Building2,
  ChevronRight,
  Clock,
  DollarSign,
  MapPin,
  RefreshCw,
  ShieldAlert,
  TrendingUp,
  XCircle,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

const BRAND_COLORS = ['#1877F2', '#0E1726', '#D32F2F', '#10B981', '#F59E0B', '#8B5CF6'];
const emptySubscribe = () => () => {};

function formatMovementLabel(type: string): { label: string; style: string } {
  switch (type) {
    case 'PURCHASE_RECEIPT':
      return { label: 'Stock Received', style: 'bg-emerald-50 text-emerald-700 border border-emerald-200' };
    case 'OPENING_BALANCE':
      return { label: 'Opening Stock', style: 'bg-blue-50 text-blue-700 border border-blue-200' };
    case 'SALE_DEDUCTION':
      return { label: 'POS Sale', style: 'bg-indigo-50 text-indigo-700 border border-indigo-200' };
    case 'INTER_BRANCH_SALE':
      return { label: 'Inter-Branch Sale', style: 'bg-violet-50 text-violet-700 border border-violet-200' };
    case 'TRANSFER_IN':
      return { label: 'Transfer In', style: 'bg-purple-50 text-purple-700 border border-purple-200' };
    case 'TRANSFER_OUT':
      return { label: 'Transfer Out', style: 'bg-purple-50 text-purple-700 border border-purple-200' };
    case 'RETURN_RESTOCK':
      return { label: 'Customer Return', style: 'bg-cyan-50 text-cyan-700 border border-cyan-200' };
    case 'PURCHASE_RETURN':
      return { label: 'Supplier Return', style: 'bg-rose-50 text-rose-700 border border-rose-200' };
    case 'PHYSICAL_COUNT':
    case 'ADMINISTRATIVE_ADJUSTMENT':
    case 'MANUAL_ADJUSTMENT':
      return { label: 'Stock Adjustment', style: 'bg-amber-50 text-amber-800 border border-amber-200' };
    default:
      return { label: type.replace(/_/g, ' '), style: 'bg-gray-100 text-gray-800 border border-gray-200' };
  }
}

function getApiErrorMessage(err: unknown): string | null {
  if (!err || typeof err !== 'object') return null;
  const e = err as { status?: number; data?: { message?: string } };
  if (e.status === 403) {
    return e.data?.message || 'Your branch account does not have permission to view inventory.';
  }
  return e.data?.message || 'Failed to load inventory overview from server.';
}

export default function InventoryOverviewPage() {
  const currentUser = useAppSelector((state: RootState) => state.auth.currentUser);
  const isSuperAdmin = currentUser?.role === 'SUPER_ADMIN';
  const userBranchId = currentUser?.assignedBranchId || currentUser?.branchId || '';

  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  // Only Super Admin fetches all branches for switching
  const { data: allBranches = [] } = useGetBranchesQuery(undefined, {
    skip: !mounted || !isSuperAdmin,
  });

  const [selectedBranchId, setSelectedBranchId] = useState<string>('all');

  const activeBranchParam = isSuperAdmin
    ? selectedBranchId === 'all'
      ? undefined
      : selectedBranchId
    : userBranchId || undefined;

  const canQuery = mounted && (isSuperAdmin || Boolean(activeBranchParam));

  const {
    data: dashboard,
    isLoading,
    isFetching,
    error,
    refetch,
  } = useGetInventoryDashboardQuery(
    activeBranchParam ? { branchId: activeBranchParam } : undefined,
    { skip: !canQuery }
  );

  const selectedBranchLabel = useMemo(() => {
    if (!isSuperAdmin) {
      if (dashboard?.branchInfo?.name) {
        return `${dashboard.branchInfo.name}${dashboard.branchInfo.code ? ` (${dashboard.branchInfo.code})` : ''}`;
      }
      return currentUser?.name || 'Assigned Branch';
    }
    if (selectedBranchId === 'all') return 'All Branches (Consolidated)';
    const matched = allBranches.find((b) => b.id === selectedBranchId);
    return matched ? `${matched.name}${matched.code ? ` (${matched.code})` : ''}` : 'Selected Branch';
  }, [isSuperAdmin, selectedBranchId, allBranches, dashboard?.branchInfo, currentUser?.name]);

  const perms = currentUser?.permissions;
  const canReceiveStock = isSuperAdmin || Boolean(perms?.manageStock);
  const canTransferStock = isSuperAdmin || Boolean(perms?.stockTransfers);
  const canViewReports = isSuperAdmin || Boolean(perms?.reports || perms?.viewStock);

  const errorMessage = getApiErrorMessage(error);

  return (
    <AppLayout title="Inventory Overview" subtitle="Live Multi-Branch Stock Health, Alerts & Activity">
      <div className="space-y-6">
        {/* Top Header & Role-Aware Controls */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white p-5 rounded-xl border border-gray-200/80 shadow-xs">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-xl sm:text-2xl font-bold text-gray-900 tracking-tight">
                Stock Intelligence Dashboard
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
                ? 'Real-time stock levels, transfers, alerts, and asset value across branches.'
                : 'Real-time stock levels, floor/warehouse locations, alerts, and recent activity for your branch.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {isSuperAdmin && (
              <div className="flex items-center gap-2 bg-gray-50 border border-gray-200 rounded-lg px-3 py-1.5">
                <Building2 className="w-4 h-4 text-gray-500 shrink-0" />
                <label
                  htmlFor="inventory-branch-select"
                  className="text-xs font-semibold text-gray-500 uppercase tracking-wider"
                >
                  Branch:
                </label>
                <select
                  id="inventory-branch-select"
                  aria-label="Filter inventory by branch"
                  value={selectedBranchId}
                  onChange={(e) => setSelectedBranchId(e.target.value)}
                  className="bg-transparent text-sm font-semibold text-gray-900 focus:outline-hidden cursor-pointer"
                >
                  <option value="all">All Branches (Consolidated)</option>
                  {allBranches.map((br) => (
                    <option key={br.id} value={br.id}>
                      {br.name} {br.code ? `(${br.code})` : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <button
              type="button"
              onClick={() => refetch()}
              disabled={isFetching}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-white hover:bg-gray-50 disabled:opacity-60 text-gray-700 border border-gray-200 text-sm font-semibold rounded-lg shadow-2xs transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 text-gray-500 ${isFetching ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>

            {canReceiveStock && (
              <Link
                href="/inventory/receiving"
                className="inline-flex items-center gap-2 px-3.5 py-2 bg-brand-blue hover:bg-brand-blue-hover text-white text-sm font-medium rounded-lg shadow-2xs transition-colors"
              >
                <ArrowDownToLine className="w-4 h-4" />
                <span>Receive Stock</span>
              </Link>
            )}

            {canTransferStock && (
              <Link
                href="/inventory/transfers"
                className="inline-flex items-center gap-2 px-3.5 py-2 bg-white hover:bg-gray-50 text-gray-700 border border-gray-200 text-sm font-medium rounded-lg shadow-2xs transition-colors"
              >
                <ArrowLeftRight className="w-4 h-4 text-gray-500" />
                <span>Transfer</span>
              </Link>
            )}

            {canViewReports && (
              <Link
                href="/inventory/reports"
                className="inline-flex items-center gap-2 px-3.5 py-2 bg-white hover:bg-gray-50 text-gray-700 border border-gray-200 text-sm font-medium rounded-lg shadow-2xs transition-colors"
              >
                <BarChart3 className="w-4 h-4 text-gray-500" />
                <span>Reports</span>
              </Link>
            )}
          </div>
        </div>

        {/* Permission / Error Banner */}
        {errorMessage && (
          <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 flex items-start gap-3">
            <ShieldAlert className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-bold text-rose-900">Inventory Dashboard Notice</p>
              <p className="text-xs text-rose-700 mt-0.5">{errorMessage}</p>
            </div>
          </div>
        )}

        {/* 8 Primary KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* 1. Total Stock Units */}
          <div className="bg-white p-5 rounded-xl border border-gray-200/80 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider">
                Total On Hand
              </span>
              <div className="p-2 bg-blue-50 text-brand-blue rounded-lg">
                <Boxes className="w-5 h-5" />
              </div>
            </div>
            <div className="mt-3">
              <span className="text-2xl sm:text-3xl font-bold text-gray-900">
                {isLoading ? '...' : (dashboard?.totalStockUnits ?? 0).toLocaleString()}
              </span>
              <p className="text-xs text-gray-500 mt-1">
                Available to sell: {(dashboard?.availableUnits ?? 0).toLocaleString()} • Reserved:{' '}
                {(dashboard?.reservedUnits ?? 0).toLocaleString()}
              </p>
            </div>
          </div>

          {/* 2. Stock Locations */}
          <div className="bg-white p-5 rounded-xl border border-gray-200/80 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider">
                Stock Locations
              </span>
              <div className="p-2 bg-slate-100 text-slate-700 rounded-lg">
                <MapPin className="w-5 h-5" />
              </div>
            </div>
            <div className="mt-3">
              <span className="text-2xl sm:text-3xl font-bold text-gray-900">
                {isLoading ? '...' : (dashboard?.totalLocations ?? 0).toLocaleString()}
              </span>
              <p className="text-xs text-gray-500 mt-1">Active sales floors, warehouses &amp; bays</p>
            </div>
          </div>

          {/* 3. Low Stock SKUs */}
          <div className="bg-white p-5 rounded-xl border border-amber-200 bg-amber-50/20 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-amber-800 uppercase tracking-wider">
                Low Stock Alerts
              </span>
              <div className="p-2 bg-amber-100 text-amber-700 rounded-lg">
                <AlertTriangle className="w-5 h-5" />
              </div>
            </div>
            <div className="mt-3">
              <span className="text-2xl sm:text-3xl font-bold text-amber-700">
                {isLoading ? '...' : (dashboard?.lowStockSKUs ?? 0).toLocaleString()}
              </span>
              <p className="text-xs text-amber-800/80 mt-1">Items at or below reorder level</p>
            </div>
          </div>

          {/* 4. Out of Stock SKUs */}
          <div className="bg-white p-5 rounded-xl border border-red-200 bg-red-50/20 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-red-800 uppercase tracking-wider">
                Out of Stock
              </span>
              <div className="p-2 bg-red-100 text-red-700 rounded-lg">
                <XCircle className="w-5 h-5" />
              </div>
            </div>
            <div className="mt-3">
              <span className="text-2xl sm:text-3xl font-bold text-red-700">
                {isLoading ? '...' : (dashboard?.outOfStockSKUs ?? 0).toLocaleString()}
              </span>
              <p className="text-xs text-red-800/80 mt-1">Zero available units remaining</p>
            </div>
          </div>

          {/* 5. Pending & In-Transit Transfers */}
          <div className="bg-white p-5 rounded-xl border border-gray-200/80 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider">
                Transfers Queue
              </span>
              <div className="p-2 bg-purple-50 text-purple-700 rounded-lg">
                <ArrowLeftRight className="w-5 h-5" />
              </div>
            </div>
            <div className="mt-3">
              <span className="text-2xl sm:text-3xl font-bold text-gray-900">
                {isLoading ? '...' : (dashboard?.pendingTransfers ?? 0).toLocaleString()}
              </span>
              <p className="text-xs text-gray-500 mt-1">
                Pending approval • {(dashboard?.inTransitUnits ?? 0).toLocaleString()} units in transit
              </p>
            </div>
          </div>

          {/* 6. Received This Month */}
          <div className="bg-white p-5 rounded-xl border border-gray-200/80 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider">
                Added This Month
              </span>
              <div className="p-2 bg-emerald-50 text-emerald-700 rounded-lg">
                <TrendingUp className="w-5 h-5" />
              </div>
            </div>
            <div className="mt-3">
              <span className="text-2xl sm:text-3xl font-bold text-gray-900">
                {isLoading ? '...' : (dashboard?.stockReceivedThisMonth ?? 0).toLocaleString()}
              </span>
              <p className="text-xs text-gray-500 mt-1">
                Units received across {(dashboard?.stockReceivedEntriesThisMonth ?? 0).toLocaleString()} entries
              </p>
            </div>
          </div>

          {/* 7. Damaged Stock Units */}
          <div className="bg-white p-5 rounded-xl border border-gray-200/80 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider">
                Damaged / Quarantine
              </span>
              <div className="p-2 bg-rose-50 text-rose-700 rounded-lg">
                <ShieldAlert className="w-5 h-5" />
              </div>
            </div>
            <div className="mt-3">
              <span className="text-2xl sm:text-3xl font-bold text-rose-700">
                {isLoading ? '...' : (dashboard?.damagedStockUnits ?? 0).toLocaleString()}
              </span>
              <p className="text-xs text-gray-500 mt-1">Separated from sellable stock</p>
            </div>
          </div>

          {/* 8. Role-Scoped Value Card: Cost Value (Super Admin) vs Retail Value (Branch) */}
          <div className="bg-white p-5 rounded-xl border border-gray-200/80 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider">
                {isSuperAdmin ? 'Stock Cost Value' : 'Retail Stock Value'}
              </span>
              <div className="p-2 bg-emerald-50 text-emerald-700 rounded-lg">
                <DollarSign className="w-5 h-5" />
              </div>
            </div>
            <div className="mt-3">
              {isSuperAdmin ? (
                <>
                  <span className="text-2xl sm:text-3xl font-bold text-gray-900">
                    PKR {isLoading ? '...' : Math.round(dashboard?.valuation?.totalValue ?? 0).toLocaleString()}
                  </span>
                  <p className="text-xs text-gray-500 mt-1">
                    Retail est: PKR {Math.round(dashboard?.estimatedRetailValue ?? 0).toLocaleString()}
                    {dashboard?.valuation?.hasUnvaluedItems && (
                      <span className="text-amber-600 block">
                        ({dashboard.valuation.unvaluedUnitsCount} units missing purchase cost)
                      </span>
                    )}
                  </p>
                </>
              ) : (
                <>
                  <span className="text-2xl sm:text-3xl font-bold text-brand-blue">
                    PKR {isLoading ? '...' : Math.round(dashboard?.estimatedRetailValue ?? 0).toLocaleString()}
                  </span>
                  <p className="text-xs text-gray-500 mt-1">Estimated selling value at retail rates</p>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Charts Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Branch / Location Distribution Bar Chart */}
          <div className="lg:col-span-2 bg-white p-5 rounded-xl border border-gray-200/80 shadow-xs">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-base font-bold text-gray-900">
                  {dashboard?.distributionGranularity === 'LOCATION'
                    ? 'Stock by Storage Location'
                    : 'Stock Distribution by Branch'}
                </h3>
                <p className="text-xs text-gray-500">
                  {dashboard?.distributionGranularity === 'LOCATION'
                    ? 'On hand vs available units inside selected branch'
                    : 'On hand vs available units per branch'}
                </p>
              </div>
              <Link
                href="/inventory/stock"
                className="text-xs font-semibold text-brand-blue hover:underline flex items-center gap-1"
              >
                <span>View All Stock</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            <div className="h-64 w-full">
              {dashboard?.branchDistribution && dashboard.branchDistribution.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={dashboard.branchDistribution}
                    margin={{ top: 10, right: 10, left: 0, bottom: 25 }}
                  >
                    <XAxis
                      dataKey="branchName"
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      angle={-12}
                      textAnchor="end"
                      interval={0}
                    />
                    <YAxis tick={{ fontSize: 12, fill: '#64748B' }} />
                    <Tooltip
                      formatter={(val, name) => [`${val} units`, String(name)]}
                      labelFormatter={(label) => `${label}`}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '10px' }} />
                    <Bar dataKey="totalUnits" fill="#1877F2" name="On Hand" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="availableUnits" fill="#10B981" name="Available" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full flex items-center justify-center text-gray-400 text-sm">
                  {isLoading ? 'Loading stock chart...' : 'No stock distribution data available'}
                </div>
              )}
            </div>
          </div>

          {/* Brand Breakdown Donut Chart */}
          <div className="bg-white p-5 rounded-xl border border-gray-200/80 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between mb-2">
              <div>
                <h3 className="text-base font-bold text-gray-900">Stock by Brand</h3>
                <p className="text-xs text-gray-500">Current units share across brands</p>
              </div>
            </div>

            <div className="h-52 w-full flex items-center justify-center">
              {dashboard?.brandDistribution && dashboard.brandDistribution.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={dashboard.brandDistribution}
                      dataKey="totalUnits"
                      nameKey="brandName"
                      cx="50%"
                      cy="50%"
                      innerRadius={45}
                      outerRadius={75}
                      paddingAngle={3}
                    >
                      {dashboard.brandDistribution.map((entry, index) => (
                        <Cell key={entry.brandName} fill={BRAND_COLORS[index % BRAND_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(val, name) => [`${val} units`, String(name)]} />
                  </PieChart>
                </ResponsiveContainer>
              ) : (
                <div className="text-gray-400 text-sm">
                  {isLoading ? 'Loading brands...' : 'No stocked brands found'}
                </div>
              )}
            </div>

            {/* Brand Legend list */}
            <div className="mt-2 space-y-1.5 border-t border-gray-100 pt-3">
              {dashboard?.brandDistribution?.map((item, index) => (
                <div key={item.brandName} className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <span
                      className="w-2.5 h-2.5 rounded-full"
                      style={{ backgroundColor: BRAND_COLORS[index % BRAND_COLORS.length] }}
                    />
                    <span className="font-medium text-gray-700">{item.brandName}</span>
                  </div>
                  <span className="font-semibold text-gray-900">
                    {item.totalUnits.toLocaleString()} units ({item.percentage}%)
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Actionable Bottom Feeds */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Low Stock Replenishment Alerts */}
          <div className="bg-white p-5 rounded-xl border border-gray-200/80 shadow-xs">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-5 h-5 text-amber-500" />
                <h3 className="text-base font-bold text-gray-900">Urgent Stock Alerts</h3>
              </div>
              <Link
                href={canViewReports ? '/inventory/reports' : '/inventory/stock'}
                className="text-xs font-semibold text-brand-blue hover:underline"
              >
                View All Alerts
              </Link>
            </div>

            {isLoading ? (
              <div className="py-8 text-center text-sm text-gray-500">Loading stock alerts...</div>
            ) : !dashboard?.lowStockItems || dashboard.lowStockItems.length === 0 ? (
              <div className="py-8 text-center text-sm text-gray-500">
                All items are above their reorder levels.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-gray-50 text-xs font-semibold text-gray-500 uppercase border-y border-gray-200/60">
                    <tr>
                      <th className="py-2.5 px-3">Product</th>
                      <th className="py-2.5 px-3 text-center">Available</th>
                      <th className="py-2.5 px-3 text-center">Min Level</th>
                      <th className="py-2.5 px-3 text-right">Next Step</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {dashboard.lowStockItems.map((item) => (
                      <tr key={item.id} className="hover:bg-gray-50/60">
                        <td className="py-2.5 px-3">
                          <p className="font-mono font-bold text-gray-900 text-xs">{item.sku}</p>
                          <p className="text-[11px] text-gray-500 truncate max-w-[200px]">
                            {item.productName} ({item.sizeLabel})
                            {isSuperAdmin && selectedBranchId === 'all' ? ` • ${item.branchName}` : ''}
                          </p>
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <span
                            className={`inline-block px-2 py-0.5 text-xs font-bold rounded-md ${
                              item.available <= 0
                                ? 'bg-red-50 text-red-700'
                                : 'bg-amber-50 text-amber-800'
                            }`}
                          >
                            {item.available}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-center font-medium text-gray-600">
                          {item.reorderLevel}
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          {canTransferStock ? (
                            <Link
                              href={`/inventory/transfers?sku=${encodeURIComponent(item.sku)}`}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-brand-blue hover:text-brand-blue-hover"
                            >
                              <span>Request Transfer</span>
                              <ChevronRight className="w-3.5 h-3.5" />
                            </Link>
                          ) : (
                            <span className="text-xs font-semibold text-amber-700">
                              {item.status === 'OUT_OF_STOCK' ? 'Out of Stock' : 'Low Stock'}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Recent Stock Movements Feed */}
          <div className="bg-white p-5 rounded-xl border border-gray-200/80 shadow-xs">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Clock className="w-5 h-5 text-gray-500" />
                <h3 className="text-base font-bold text-gray-900">Recent Stock Activity</h3>
              </div>
              <Link
                href="/inventory/movements"
                className="text-xs font-semibold text-brand-blue hover:underline"
              >
                Full History
              </Link>
            </div>

            <div className="divide-y divide-gray-100">
              {isLoading ? (
                <div className="py-8 text-center text-sm text-gray-500">Loading recent activity...</div>
              ) : dashboard?.recentMovements && dashboard.recentMovements.length > 0 ? (
                dashboard.recentMovements.map((mov) => {
                  const badge = formatMovementLabel(mov.movementType);
                  const isPositive = mov.quantityDifference >= 0;

                  return (
                    <div key={mov.id} className="py-3 flex items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${badge.style}`}>
                            {badge.label}
                          </span>
                          <span className="text-xs font-mono font-bold text-gray-900">{mov.sku}</span>
                        </div>
                        <p className="text-xs text-gray-500 mt-1">
                          {mov.branchName} • Ref:{' '}
                          <span className="font-mono text-gray-700">{mov.referenceId}</span> • By{' '}
                          {mov.performedBy}
                        </p>
                      </div>

                      <div className="text-right shrink-0">
                        <span
                          className={`text-sm font-bold ${
                            isPositive ? 'text-emerald-600' : 'text-rose-600'
                          }`}
                        >
                          {isPositive ? `+${mov.quantityDifference}` : mov.quantityDifference} units
                        </span>
                        <p className="text-[11px] text-gray-400 mt-0.5">
                          {new Date(mov.timestamp).toLocaleDateString('en-PK', {
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </p>
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="py-8 text-center text-sm text-gray-500">
                  No stock activity recorded yet.
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </AppLayout>
  );
}

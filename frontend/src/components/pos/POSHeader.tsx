'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  Menu,
  Search,
  Keyboard,
  FileText,
  Clock,
  Settings,
  WifiOff,
  RefreshCw,
} from 'lucide-react';
import { Branch, SaleType } from '@/types';

interface POSHeaderProps {
  onOpenNavSidebar?: () => void;
  searchQuery: string;
  onSearchChange: (query: string) => void;
  onOpenSearchModal?: () => void;
  activeBranch?: Branch | null;
  heldCount: number;
  onNewSaleClick: () => void;
  onHoldSaleClick: () => void;
  onOpenSettings: () => void;
  onBranchChange?: (branchId: string) => void;
  branches?: Branch[];
  selectedStockBranchId?: string;
  onStockBranchChange?: (branchId: string) => void;
  isSuperAdmin?: boolean;
  saleType?: SaleType;
  onChangeSaleType?: (newType: SaleType) => void;
  isOnline?: boolean;
  pendingOfflineCount?: number;
  isSyncing?: boolean;
  onSyncClick?: () => void;
  onOpenOfflineSalesModal?: () => void;
  onRefreshClick: () => void;
  isRefreshing: boolean;
  refreshDisabled: boolean;
}

export default function POSHeader({
  onOpenNavSidebar,
  searchQuery,
  onSearchChange,
  onOpenSearchModal,
  activeBranch,
  heldCount,
  onNewSaleClick,
  onHoldSaleClick,
  onOpenSettings,
  branches = [],
  selectedStockBranchId,
  onStockBranchChange,
  isSuperAdmin = false,
  saleType = 'WALK_IN',
  onChangeSaleType,
  isOnline = true,
  pendingOfflineCount = 0,
  isSyncing = false,
  onSyncClick,
  onOpenOfflineSalesModal,
  onRefreshClick,
  isRefreshing,
  refreshDisabled,
}: POSHeaderProps) {
  const [isMounted, setIsMounted] = useState(false);

  useEffect(() => {
    setIsMounted(true);
  }, []);

  const displayOnline = isMounted ? isOnline : true;
  const targetDashboardHref = isSuperAdmin ? '/admin/dashboard' : '/branch/dashboard';

  return (
    <header className="bg-white border-b border-slate-200/90 px-4 py-2 flex items-center justify-between gap-4 select-none shrink-0 shadow-xs">
      {/* Left: Branding & Navigation Drawer Button */}
      <div className="flex items-center gap-3 shrink-0">
        <button
          type="button"
          onClick={onOpenNavSidebar}
          className="w-11 h-11 rounded-xl bg-[#0f9d58] flex items-center justify-center text-white shadow-xs hover:bg-[#0b8043] transition-all cursor-pointer shrink-0 active:scale-95 group"
          title="Open Navigation Menu"
          aria-label="Open Navigation Sidebar"
        >
          <Menu className="w-5 h-5 text-white transition-transform group-hover:scale-110" />
        </button>
        <div className="cursor-pointer select-none" onClick={onOpenNavSidebar}>
          <h1 className="text-base sm:text-lg font-bold text-slate-900 leading-tight tracking-tight font-sans hover:text-[#0f9d58] transition-colors">
            Foam Shop POS
          </h1>
          <p className="text-[11px] text-slate-500 font-medium font-sans">
            Quality Sleep Starts Here
          </p>
        </div>
      </div>

      {/* Center: Search Input (Opens Quick Search Modal) */}
      <div className="flex-1 max-w-xl mx-2">
        <div
          onClick={onOpenSearchModal}
          className="relative cursor-pointer group"
        >
          <Search className="w-4 h-4 text-slate-400 group-hover:text-blue-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none transition-colors" />
          <input
            id="pos-search-input"
            type="text"
            readOnly={!!onOpenSearchModal}
            onClick={onOpenSearchModal}
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search products by name, size, brand, category... (Click or press /)"
            className="w-full pl-10 pr-12 py-2 bg-slate-50/70 hover:bg-white text-xs sm:text-sm text-slate-800 placeholder-slate-400 border border-slate-200 hover:border-blue-400 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all font-sans cursor-pointer shadow-2xs"
          />
          <div className="hidden sm:flex items-center gap-1 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none">
            <kbd className="px-1.5 py-0.5 bg-white border border-slate-200 text-slate-400 rounded text-[10px] font-bold shadow-2xs">
              /
            </kbd>
          </div>
        </div>
      </div>

      {/* Right: Quick Action Buttons matching reference screenshot */}
      <div className="flex items-center gap-2 sm:gap-3 shrink-0">
        {/* Offline / Online Status Badge (Clickable to view offline sales) */}
        {!displayOnline ? (
          <button
            type="button"
            onClick={onOpenOfflineSalesModal}
            className="flex items-center gap-1.5 px-2.5 py-1 bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 rounded-xl text-xs font-semibold select-none shadow-2xs transition-all cursor-pointer active:scale-95"
            title="Click to view pending offline sales"
            suppressHydrationWarning
          >
            <WifiOff className="w-3.5 h-3.5 text-amber-600 animate-pulse" />
            <span>Offline Mode</span>
            {pendingOfflineCount > 0 && (
              <span className="bg-amber-600 text-white text-[10px] px-1.5 py-0.2 rounded-full font-bold">
                {pendingOfflineCount}
              </span>
            )}
          </button>
        ) : pendingOfflineCount > 0 ? (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onOpenOfflineSalesModal}
              className="flex items-center gap-1 px-2.5 py-1 bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 rounded-xl text-xs font-semibold cursor-pointer transition-all shadow-2xs"
              title="Click to view offline sales details"
            >
              <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
              <span>{pendingOfflineCount} Offline</span>
            </button>
            <button
              type="button"
              onClick={onSyncClick}
              disabled={isSyncing}
              className="flex items-center gap-1.5 px-2.5 py-1 bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-700 rounded-xl text-xs font-semibold cursor-pointer transition-colors shadow-2xs"
              title="Click to sync offline sales to server"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-blue-600 ${isSyncing ? 'animate-spin' : ''}`} />
              <span>{isSyncing ? 'Syncing...' : 'Sync'}</span>
            </button>
          </div>
        ) : (
          <div className="hidden lg:flex items-center gap-1.5 px-2 py-0.5 bg-emerald-50 border border-emerald-100 text-emerald-700 rounded-lg text-[11px] font-medium select-none" suppressHydrationWarning>
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <span>Online</span>
          </div>
        )}

        <button
          type="button"
          onClick={onRefreshClick}
          disabled={refreshDisabled || isRefreshing}
          aria-label="Refresh POS"
          title="Reload POS and fetch the latest stock"
          className="flex flex-col items-center justify-center px-2 py-1 text-slate-600 hover:bg-slate-50 rounded-xl disabled:opacity-50 cursor-pointer disabled:cursor-default"
        >
          <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} />
          <span className="text-xs font-medium mt-0.5">Refresh</span>
        </button>

        {/* F2: New Sale */}
        <button
          onClick={onNewSaleClick}
          className="flex flex-col items-center justify-center px-3 py-1 text-slate-600 hover:text-slate-900 hover:bg-slate-50 rounded-xl transition-colors cursor-pointer"
          title="New Sale (F2)"
        >
          <div className="flex items-center gap-1">
            <Keyboard className="w-4 h-4 text-slate-500" />
            <span className="text-[10px] font-bold text-slate-400">F2</span>
          </div>
          <span className="text-xs font-medium mt-0.5">New Sale</span>
        </button>

        {/* F3: Hold Sale */}
        <button
          onClick={onHoldSaleClick}
          className="relative flex flex-col items-center justify-center px-3 py-1 text-slate-600 hover:text-slate-900 hover:bg-slate-50 rounded-xl transition-colors cursor-pointer"
          title="Hold Sale (F3)"
        >
          <div className="flex items-center gap-1">
            <FileText className="w-4 h-4 text-slate-500" />
            <span className="text-[10px] font-bold text-slate-400">F3</span>
          </div>
          <span className="text-xs font-medium mt-0.5">Hold Sale</span>
          {heldCount > 0 && (
            <span className="absolute -top-1 -right-1 bg-amber-500 text-white text-[10px] font-bold rounded-full w-4 h-4 flex items-center justify-center shadow-xs">
              {heldCount}
            </span>
          )}
        </button>

        {/* F4: Sales History */}
        <Link
          href="/pos/history"
          className="flex flex-col items-center justify-center px-3 py-1 text-slate-600 hover:text-slate-900 hover:bg-slate-50 rounded-xl transition-colors cursor-pointer"
          title="Sales History (F4)"
        >
          <div className="flex items-center gap-1">
            <Clock className="w-4 h-4 text-slate-500" />
            <span className="text-[10px] font-bold text-slate-400">F4</span>
          </div>
          <span className="text-xs font-medium mt-0.5">Sales History</span>
        </Link>

        {/* Settings */}
        <button
          onClick={onOpenSettings}
          className="flex flex-col items-center justify-center px-3 py-1 text-slate-600 hover:text-slate-900 hover:bg-slate-50 rounded-xl transition-colors cursor-pointer"
          title="Workstation Settings"
        >
          <Settings className="w-4 h-4 text-slate-500" />
          <span className="text-xs font-medium mt-0.5">Settings</span>
        </button>

        {/* Multi-Branch Stock Switcher (Fulfill from this branch or another branch) */}
        {branches && branches.length > 0 && (
          <div className="ml-1 pl-2 border-l border-slate-200 flex items-center gap-1.5">
            <div className="flex flex-col text-left">
              <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">
                {selectedStockBranchId && selectedStockBranchId !== activeBranch?.id ? '⚡ Cross-Stock' : 'Terminal Branch'}
              </span>
              {branches.length > 1 && onStockBranchChange ? (
                <select
                  value={selectedStockBranchId || activeBranch?.id || ''}
                  onChange={(e) => onStockBranchChange(e.target.value)}
                  className={`text-xs font-bold rounded-lg px-2 py-1 cursor-pointer focus:ring-1 focus:ring-blue-500 focus:outline-hidden transition-colors ${
                    selectedStockBranchId && selectedStockBranchId !== activeBranch?.id
                      ? 'bg-amber-100 text-amber-900 border border-amber-300 font-extrabold ring-1 ring-amber-400'
                      : 'bg-slate-50 text-slate-700 border border-slate-200'
                  }`}
                  title="Switch branch to sell/view its inventory"
                >
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} {b.id === activeBranch?.id ? '(Terminal)' : ''}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="text-xs font-bold text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1">
                  {activeBranch?.name || branches[0]?.name || 'Terminal'}
                </span>
              )}
            </div>
          </div>
        )}

        {/* Subtle Tier Dropdown Selector (Walk-in / Wholesale / Distributor) */}
        {onChangeSaleType && (
          <div className="ml-1 pl-2 border-l border-slate-200">
            <div className="flex flex-col text-left">
              <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">
                Pricing Tier
              </span>
              <select
                value={saleType}
                onChange={(e) => onChangeSaleType(e.target.value as SaleType)}
                className="text-xs font-bold bg-slate-50 text-slate-700 border border-slate-200 rounded-lg px-2 py-1 cursor-pointer focus:ring-1 focus:ring-blue-500 focus:outline-hidden"
              >
                <option value="WALK_IN">Walk-in</option>
                <option value="WHOLESALE">Wholesale</option>
              </select>
            </div>
          </div>
        )}
      </div>
    </header>
  );
}

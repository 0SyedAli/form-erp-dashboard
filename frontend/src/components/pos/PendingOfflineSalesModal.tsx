'use client';

import React from 'react';
import { OfflineSaleRecord } from '@/lib/offline/posOfflineDb';
import {
  X,
  WifiOff,
  RefreshCw,
  ShoppingBag,
  Clock,
  User,
  Package,
  Layers,
  Calendar,
} from 'lucide-react';

interface PendingOfflineSalesModalProps {
  isOpen: boolean;
  onClose: () => void;
  pendingSales: OfflineSaleRecord[];
  isSyncing: boolean;
  onSyncNow: () => void;
}

export default function PendingOfflineSalesModal({
  isOpen,
  onClose,
  pendingSales,
  isSyncing,
  onSyncNow,
}: PendingOfflineSalesModalProps) {
  if (!isOpen) return null;

  // Calculate total amount across all pending offline sales
  const totalOfflineAmount = pendingSales.reduce((sum, sale) => {
    const invAmt = Number((sale.invoice as any)?.totalAmount || (sale.invoice as any)?.grandTotal || 0);
    const payloadAmt = Number((sale.checkoutPayload as any)?.totalAmount || (sale.checkoutPayload as any)?.grandTotal || 0);
    const calculatedAmt = (sale.checkoutPayload?.items || []).reduce((iSum: number, it: any) => iSum + (it.quantity || 1) * (it.unitPrice || 0), 0);
    return sum + (invAmt || payloadAmt || calculatedAmt || 0);
  }, 0);

  const totalItemsSold = pendingSales.reduce((count, sale) => {
    return count + (sale.checkoutPayload?.items?.reduce((iSum: number, i: any) => iSum + (i.quantity || 1), 0) || 0);
  }, 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-900/60 backdrop-blur-xs select-none animate-in fade-in duration-150">
      <div className="bg-white rounded-3xl shadow-2xl border border-slate-200/90 w-full max-w-2xl overflow-hidden flex flex-col max-h-[88vh] animate-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0 bg-slate-50/70">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200/80 flex items-center justify-center text-amber-700 shrink-0">
              <WifiOff className="w-4 h-4 stroke-[2.2]" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-slate-900 font-sans tracking-tight">
                  Pending Offline Sales
                </h3>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-200/80">
                  {pendingSales.length} {pendingSales.length === 1 ? 'Sale' : 'Sales'}
                </span>
              </div>
              <p className="text-xs text-slate-500 font-medium mt-0.5">
                Saved locally during offline mode. Automatically syncs when internet connects.
              </p>
            </div>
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

        {/* Quick Stats Summary Banner */}
        <div className="p-4 bg-gradient-to-r from-amber-500/10 via-amber-50 to-emerald-50 border-b border-slate-100 grid grid-cols-3 gap-3 text-center shrink-0">
          <div className="bg-white/80 backdrop-blur-xs p-2.5 rounded-2xl border border-slate-200/60 shadow-2xs">
            <span className="text-[10px] font-bold text-slate-400 block uppercase tracking-wider">Total Sales</span>
            <span className="text-base font-black text-slate-900 font-sans">{pendingSales.length}</span>
          </div>
          <div className="bg-white/80 backdrop-blur-xs p-2.5 rounded-2xl border border-slate-200/60 shadow-2xs">
            <span className="text-[10px] font-bold text-slate-400 block uppercase tracking-wider">Items Sold</span>
            <span className="text-base font-black text-slate-900 font-sans">{totalItemsSold}</span>
          </div>
          <div className="bg-white/80 backdrop-blur-xs p-2.5 rounded-2xl border border-slate-200/60 shadow-2xs">
            <span className="text-[10px] font-bold text-emerald-600 block uppercase tracking-wider">Pending Amount</span>
            <span className="text-base font-black text-emerald-700 font-sans">
              Rs. {totalOfflineAmount.toLocaleString()}
            </span>
          </div>
        </div>

        {/* Sales List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3 divide-y divide-slate-100">
          {pendingSales.length === 0 ? (
            <div className="py-16 text-center text-slate-400">
              <ShoppingBag className="w-10 h-10 mx-auto mb-2 text-slate-300 stroke-[1.5]" />
              <p className="text-sm font-semibold text-slate-600">No pending offline sales</p>
              <p className="text-xs text-slate-400 mt-0.5">
                All previous sales are fully synchronized with the cloud.
              </p>
            </div>
          ) : (
            pendingSales.map((sale, index) => {
              const invoice = sale.invoice;
              const items = sale.checkoutPayload?.items || [];
              const customerName = sale.checkoutPayload?.customerName || (invoice as any)?.customerName || 'Walk-in Customer';
              const saleType = sale.checkoutPayload?.saleType || 'WALK_IN';
              const saleAmount = Number((invoice as any)?.totalAmount || (invoice as any)?.grandTotal || (sale.checkoutPayload as any)?.totalAmount || items.reduce((s: number, it: any) => s + (it.quantity || 1) * (it.unitPrice || 0), 0));
              const dateStr = sale.createdAt ? new Date(sale.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Just now';

              return (
                <div
                  key={sale.id || index}
                  className="pt-3 first:pt-0 bg-white hover:bg-slate-50/50 p-3 rounded-2xl border border-slate-200/80 transition-colors shadow-2xs"
                >
                  {/* Sale Row Header */}
                  <div className="flex items-center justify-between gap-3 mb-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono font-bold text-slate-700 bg-slate-100 px-2 py-0.5 rounded-lg border border-slate-200">
                        {invoice?.invoiceNumber || `OFFLINE-${index + 1}`}
                      </span>
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        saleType === 'WHOLESALE'
                          ? 'bg-amber-100 text-amber-800'
                          : saleType === 'DISTRIBUTOR'
                            ? 'bg-purple-100 text-purple-800'
                            : 'bg-blue-100 text-blue-800'
                      }`}>
                        {saleType}
                      </span>
                    </div>

                    <div className="flex items-center gap-3">
                      <span className="text-xs text-slate-400 flex items-center gap-1 font-medium">
                        <Clock className="w-3 h-3" />
                        {dateStr}
                      </span>
                      <span className="text-sm font-black text-slate-900 font-sans">
                        Rs. {saleAmount.toLocaleString()}
                      </span>
                    </div>
                  </div>

                  {/* Customer Meta */}
                  <div className="flex items-center gap-1.5 text-xs text-slate-600 mb-2 font-medium">
                    <User className="w-3.5 h-3.5 text-slate-400" />
                    <span>Customer: <strong className="text-slate-800">{customerName}</strong></span>
                  </div>

                  {/* Items List Inside Sale */}
                  <div className="bg-slate-50/80 rounded-xl p-2.5 border border-slate-100 space-y-1.5">
                    {items.map((item: any, itemIdx: number) => {
                      const itemQty = Number(item.quantity || 1);
                      const itemPrice = Number(item.unitPrice || 0);
                      const itemTotal = Number(item.lineTotal || itemQty * itemPrice);

                      return (
                        <div key={itemIdx} className="flex items-center justify-between text-xs text-slate-700 gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <Package className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span className="font-semibold truncate">{item.productName || item.sku}</span>
                            {(item.sizeLabel || item.thicknessLabel) && (
                              <span className="text-[11px] text-slate-400 font-normal truncate">
                                ({[item.sizeLabel, item.thicknessLabel].filter(Boolean).join(' • ')})
                              </span>
                            )}
                          </div>
                          <div className="text-right shrink-0 font-medium">
                            <span className="text-slate-500 font-sans">{itemQty} x Rs. {itemPrice.toLocaleString()} = </span>
                            <span className="font-bold text-slate-900 font-sans">Rs. {itemTotal.toLocaleString()}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer with Sync Now Action */}
        <div className="p-4 bg-slate-50 border-t border-slate-100 flex items-center justify-between gap-3 shrink-0">
          <div className="text-xs text-slate-500 font-medium">
            {pendingSales.length > 0
              ? 'When internet is back, sales automatically upload to the central database.'
              : 'All sales are up to date.'}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-bold text-slate-600 hover:text-slate-800 bg-white border border-slate-200 rounded-xl transition-colors cursor-pointer shadow-2xs"
            >
              Close
            </button>
            {pendingSales.length > 0 && (
              <button
                type="button"
                onClick={onSyncNow}
                disabled={isSyncing}
                className="px-4 py-2 text-xs font-bold bg-[#0f9d58] hover:bg-[#0b8043] text-white rounded-xl shadow-xs transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                <span>{isSyncing ? 'Syncing...' : 'Sync to Cloud Now'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

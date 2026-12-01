'use client';

import { isPillowCategory } from '@/lib/pos/pillowCategory';
import { getLocalTodayYmd, formatCompactDateBadge } from '@/lib/pos/invoiceDate';

import React, { useState, useRef, useEffect } from 'react';
import Image from 'next/image';
import {
  POSCartItem,
  PaymentMethod,
  PaymentArrangement,
  Customer,
  SaleType,
} from '@/types';
import {
  ShoppingCart,
  Trash2,
  Minus,
  Plus,
  PauseCircle,
  Printer,
  Banknote,
  User,
  AlertCircle,
  X,
  Clock,
} from 'lucide-react';

interface POSCartProps {
  items: POSCartItem[];
  onUpdateQuantity: (variantId: string, quantity: number) => void;
  onUpdateUnitPrice?: (variantId: string, newPrice: number) => void;
  onRemoveItem: (variantId: string) => void;
  onClearCart: () => void;
  discountAmount: number;
  onDiscountChange: (amount: number) => void;
  amountReceived?: number;
  onAmountReceivedChange?: (amount: number) => void;
  paymentMethod: PaymentMethod;
  onPaymentMethodChange: (method: PaymentMethod) => void;
  onCompleteSale: () => void;
  onHoldSale: () => void;
  onPrintInvoice: () => void;
  isProcessing?: boolean;
  isRetailAllowed?: boolean;

  // Flow 07 additions
  saleType: SaleType;
  selectedCustomer: Customer | null;
  onOpenCustomerModal: () => void;
  onClearCustomer?: () => void;
  paymentArrangement: PaymentArrangement;
  onPaymentArrangementChange: (arr: PaymentArrangement) => void;
  dueDate: string;
  onDueDateChange: (date: string) => void;
  creditOverride: boolean;
  onCreditOverrideChange: (override: boolean) => void;
  canApproveCredit?: boolean;
  invoiceDate?: string | null;
  onInvoiceDateChange?: (date: string | null) => void;
}

export default function POSCart({
  items,
  onUpdateQuantity,
  onUpdateUnitPrice,
  onRemoveItem,
  onClearCart,
  discountAmount,
  onDiscountChange,
  amountReceived,
  onAmountReceivedChange,
  paymentMethod,
  onPaymentMethodChange,
  onCompleteSale,
  onHoldSale,
  onPrintInvoice,
  isProcessing = false,
  isRetailAllowed = true,
  saleType,
  selectedCustomer,
  onOpenCustomerModal,
  onClearCustomer,
  paymentArrangement,
  onPaymentArrangementChange,
  dueDate,
  onDueDateChange,
  creditOverride,
  onCreditOverrideChange,
  canApproveCredit = true,
  invoiceDate = null,
  onInvoiceDateChange,
}: POSCartProps) {
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [discountMode, setDiscountMode] = useState<'RS' | 'PERCENT'>('RS');
  const [percentValue, setPercentValue] = useState<number>(0);
  const [isDatePopoverOpen, setIsDatePopoverOpen] = useState(false);
  const datePopoverRef = useRef<HTMLDivElement>(null);

  const todayYmd = getLocalTodayYmd();

  useEffect(() => {
    if (!isDatePopoverOpen) return;
    const handleOutsideClick = (e: MouseEvent) => {
      if (datePopoverRef.current && !datePopoverRef.current.contains(e.target as Node)) {
        setIsDatePopoverOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsDatePopoverOpen(false);
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [isDatePopoverOpen]);

  // Calculations
  const totalItemCount = items.reduce((sum, item) => sum + item.quantity, 0);
  const subtotal = items.reduce((sum, item) => sum + item.lineTotal, 0);
  const totalAmount = Math.max(0, subtotal - discountAmount);

  const canCheckout =
    items.length > 0 &&
    isRetailAllowed &&
    !isProcessing;

  const handleClearClick = () => {
    if (showClearConfirm) {
      onClearCart();
      setShowClearConfirm(false);
    } else {
      setShowClearConfirm(true);
      setTimeout(() => setShowClearConfirm(false), 3000);
    }
  };

  return (
    <div className="w-[360px] xl:w-[390px] bg-white rounded-2xl border border-slate-200/90 shadow-2xs flex flex-col shrink-0 overflow-y-auto h-full select-none scrollbar-thin">
      {/* 1. Header matching reference mockup: Cart (X Items) | [Clock] Clear All */}
      <div className="px-4 py-3.5 border-b border-slate-100 flex items-center justify-between bg-white shrink-0 relative">
        <div className="flex items-center gap-2">
          <ShoppingCart className="w-5 h-5 text-slate-800" />
          <h2 className="text-base font-bold text-slate-900 font-sans">
            Cart{' '}
            <span className="text-slate-500 font-normal text-sm">
              ({totalItemCount} {totalItemCount === 1 ? 'Item' : 'Items'})
            </span>
          </h2>
        </div>

        <div className="flex items-center gap-1.5">
          {onInvoiceDateChange && (
            <div className="relative" ref={datePopoverRef}>
              <button
                type="button"
                onClick={() => setIsDatePopoverOpen((prev) => !prev)}
                title={
                  invoiceDate
                    ? `Backdated Invoice Date: ${invoiceDate} (Click to change)`
                    : 'Set previous invoice date'
                }
                aria-label="Set invoice date"
                className={`h-7 px-1.5 rounded-lg flex items-center gap-1 transition-all cursor-pointer border ${
                  invoiceDate
                    ? 'bg-amber-50 text-amber-700 border-amber-300 shadow-2xs font-bold'
                    : 'text-slate-400 border-transparent hover:text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Clock className="w-3.5 h-3.5 shrink-0" />
                {invoiceDate && (
                  <span className="text-[10px] font-bold leading-none">
                    {formatCompactDateBadge(invoiceDate)}
                  </span>
                )}
              </button>

              {isDatePopoverOpen && (
                <div className="absolute right-0 top-full mt-1.5 w-64 bg-white rounded-xl border border-slate-200 shadow-xl p-3 z-50 animate-in fade-in zoom-in-95 duration-150">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-amber-600" />
                      Invoice Date
                    </span>
                    <button
                      type="button"
                      onClick={() => setIsDatePopoverOpen(false)}
                      className="text-slate-400 hover:text-slate-600 p-0.5 rounded cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <input
                    type="date"
                    max={todayYmd}
                    value={invoiceDate || todayYmd}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (!val || val >= todayYmd) {
                        onInvoiceDateChange(null);
                      } else {
                        onInvoiceDateChange(val);
                      }
                    }}
                    className="w-full px-2.5 py-1.5 text-xs font-semibold text-slate-800 bg-slate-50 border border-slate-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-blue-500 focus:bg-white cursor-pointer"
                  />

                  <p className="text-[10px] text-slate-500 mt-2 leading-snug">
                    Select a previous date to backdate this invoice. Live creation time will be preserved automatically.
                  </p>

                  <div className="flex items-center justify-between gap-2 mt-2.5 pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => {
                        onInvoiceDateChange(null);
                        setIsDatePopoverOpen(false);
                      }}
                      disabled={!invoiceDate}
                      className="text-[11px] font-semibold text-slate-600 hover:text-slate-900 disabled:opacity-40 cursor-pointer"
                    >
                      Reset to Today
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsDatePopoverOpen(false)}
                      className="px-2.5 py-1 bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold rounded-md cursor-pointer"
                    >
                      Done
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {items.length > 0 && (
            <button
              type="button"
              onClick={handleClearClick}
              className="text-xs font-semibold flex items-center gap-1 transition-colors px-2 py-1 rounded-lg cursor-pointer text-red-600 hover:text-red-700 hover:bg-red-50"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{showClearConfirm ? 'Confirm Clear?' : 'Clear All'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Customer Bar: Accessible in ALL Modes (Walk-in, Wholesale, Distributor) */}
      <div
        className={`px-3.5 py-2 border-b text-xs shrink-0 flex items-center justify-between transition-colors ${selectedCustomer
          ? 'bg-emerald-50/70 border-emerald-100'
          : 'bg-slate-50/80 border-slate-100'
          }`}
      >
        <div className="flex items-center gap-1.5 truncate min-w-0 pr-2">
          <User
            className={`w-3.5 h-3.5 shrink-0 ${selectedCustomer ? 'text-emerald-700' : 'text-slate-400'
              }`}
          />
          {selectedCustomer ? (
            <div className="flex items-center gap-1.5 truncate min-w-0">
              <span className="font-bold capitalize truncate text-slate-900 font-sans ">
                {selectedCustomer.name}
              </span>
              {/* <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-white text-slate-700 border border-slate-200 shrink-0">
                {selectedCustomer.customerType || 'CUSTOMER'}
              </span> */}
              {typeof selectedCustomer.currentOutstanding === 'number' && selectedCustomer.currentOutstanding > 0 && (
                <span className="text-[12px] font-black text-rose-600 shrink-0 ml-1 pl-2 border-l border-slate-200">
                  Balance: Rs. {selectedCustomer.currentOutstanding.toLocaleString()}
                </span>
              )}
            </div>
          ) : (
            <span className="text-slate-600 font-medium truncate">
              {saleType === 'WALK_IN' ? 'Walk-in Customer' : 'Select Customer Account'}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onOpenCustomerModal}
            className={`font-bold text-[11px] px-2 py-0.5 rounded-md transition-colors cursor-pointer ${selectedCustomer
              ? 'text-emerald-700 hover:text-emerald-800 hover:bg-emerald-100/60'
              : 'bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100'
              }`}
          >
            {selectedCustomer ? 'Change' : '+ Assign'}
          </button>
          {selectedCustomer && onClearCustomer && (
            <button
              type="button"
              onClick={onClearCustomer}
              className="text-slate-400 hover:text-rose-600 p-0.5 rounded transition-colors cursor-pointer"
              title="Revert to Walk-in customer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* 2. Cart Items List matching reference mockup */}
      <div className="flex-1 min-h-[300px] overflow-y-auto p-3.5 space-y-3 scrollbar-thin">
        {items.length === 0 ? (
          <div className="h-full min-h-[300px] flex flex-col items-center justify-center text-center p-6 text-slate-400">
            <div className="w-16 h-16 rounded-full bg-slate-100 flex items-center justify-center text-slate-300 mb-3">
              <ShoppingCart className="w-8 h-8" />
            </div>
            <p className="text-sm font-bold text-slate-700 font-sans">Your Cart is Empty</p>
            <p className="text-xs text-slate-400 mt-1 max-w-[220px]">
              Select mattresses and configurations from the catalogue to add them to this sale.
            </p>
          </div>
        ) : (
          items.map((item, index) => (
            <div
              key={`${item.variantId || item.sku || 'item'}-${index}`}
              className="bg-white rounded-xl border border-slate-200/90 p-3 transition-all shadow-2xs hover:border-slate-300 flex flex-col gap-2"
            >
              {/* Item Top Row */}
              <div className="flex items-start gap-3">
                <div className="w-12 h-12 bg-slate-50 rounded-lg overflow-hidden shrink-0 border border-slate-100 flex items-center justify-center p-1">
                  <Image
                    src={item.imageUrl || '/assets/mattress/foam1.png'}
                    alt={item.productName}
                    width={48}
                    height={48}
                    className="w-full h-full object-contain"
                    unoptimized
                  />
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-1">
                    <h4 className="font-bold text-sm text-slate-900 truncate font-sans">
                      {isPillowCategory(item.categoryName) ? item.productName : item.posDisplayName || item.productName}
                    </h4>
                    <button
                      type="button"
                      onClick={() => onRemoveItem(item.variantId)}
                      className="text-slate-400 hover:text-red-600 transition-colors p-0.5 rounded cursor-pointer"
                      title="Remove item"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {!isPillowCategory(item.categoryName) && (item.sizeLabel || item.thicknessInches) && <p className="text-xs text-slate-500 font-sans mt-0.5">
                    {item.sizeLabel} • {item.thicknessInches}&quot; Thickness
                  </p>}

                  <div className="flex items-center gap-1.5 mt-1">
                    <span className="text-[11px] font-bold text-slate-500 font-sans">Rs.</span>
                    {onUpdateUnitPrice ? (
                      <input
                        type="number"
                        min={0}
                        value={item.unitPrice === 0 ? '' : item.unitPrice}
                        placeholder="0"
                        onChange={(e) => {
                          const val = e.target.value === '' ? 0 : Math.max(0, parseInt(e.target.value, 10) || 0);
                          onUpdateUnitPrice(item.variantId, val);
                        }}
                        onBlur={() => {
                          if (!item.unitPrice) {
                            onUpdateUnitPrice(item.variantId, item.originalPrice || 0);
                          }
                        }}
                        className="w-20 px-1.5 py-0.5 text-xs font-black text-slate-900 border border-slate-200 hover:border-slate-300 focus:border-blue-500 rounded bg-slate-50/70 focus:bg-white focus:outline-hidden font-sans"
                        title="Click to edit unit price"
                      />
                    ) : (
                      <span className="text-xs font-bold text-slate-800 font-sans">
                        {item.unitPrice.toLocaleString()}
                      </span>
                    )}
                    {item.originalPrice && item.originalPrice !== item.unitPrice && (
                      <span className="text-[10px] text-slate-400 line-through font-sans">
                        Rs. {item.originalPrice.toLocaleString()}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Item Bottom Row: Stepper and Line Total */}
              <div className="flex items-center justify-between pt-1 border-t border-slate-100">
                <div className="flex items-center border border-slate-300 rounded-lg bg-white overflow-hidden shadow-2xs">
                  <button
                    type="button"
                    onClick={() => onUpdateQuantity(item.variantId, item.quantity - 1)}
                    className="w-7 h-6 flex items-center justify-center text-slate-600 hover:bg-slate-100 cursor-pointer"
                  >
                    <Minus className="w-3 h-3" />
                  </button>
                  <span className="w-7 text-center font-bold text-xs text-slate-800">
                    {item.quantity}
                  </span>
                  <button
                    type="button"
                    onClick={() => onUpdateQuantity(item.variantId, item.quantity + 1)}
                    disabled={item.quantity >= item.availableStock}
                    className="w-7 h-6 flex items-center justify-center text-slate-600 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                  </button>
                </div>

                <span className="text-sm font-black text-slate-900 font-sans">
                  Rs. {item.lineTotal.toLocaleString()}
                </span>
              </div>
            </div>
          ))
        )}
      </div>

      {/* 3. Calculations & Checkout Footer matching reference mockup */}
      <div className="p-4 bg-slate-50/80 border-t border-slate-200 space-y-3 shrink-0">
        {/* Subtotal */}
        <div className="flex items-center justify-between text-xs text-slate-700">
          <span className="font-semibold text-slate-600">Subtotal</span>
          <span className="font-bold text-slate-900">Rs. {subtotal.toLocaleString()}</span>
        </div>

        {/* Discount (Rs. vs % Switch) */}
        <div className="flex items-center justify-between text-xs text-slate-700">
          <div className="flex items-center gap-1.5">
            <span className="font-semibold text-slate-600">Discount</span>
            <div className="inline-flex rounded-md p-0.5 bg-slate-200 text-[10px] font-bold">
              <button
                type="button"
                onClick={() => {
                  setDiscountMode('RS');
                }}
                className={`px-1.5 py-0.5 rounded transition-all cursor-pointer ${discountMode === 'RS'
                  ? 'bg-white text-emerald-700 shadow-2xs font-extrabold'
                  : 'text-slate-600 hover:text-slate-900'
                  }`}
              >
                Rs.
              </button>
              <button
                type="button"
                onClick={() => {
                  setDiscountMode('PERCENT');
                  const p = subtotal > 0 ? Math.min(100, Math.round((discountAmount / subtotal) * 100)) : 0;
                  setPercentValue(p);
                }}
                className={`px-1.5 py-0.5 rounded transition-all cursor-pointer ${discountMode === 'PERCENT'
                  ? 'bg-white text-emerald-700 shadow-2xs font-extrabold'
                  : 'text-slate-600 hover:text-slate-900'
                  }`}
              >
                %
              </button>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {discountMode === 'PERCENT' ? (
              <div className="relative">
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={percentValue === 0 ? '' : percentValue}
                  onChange={(e) => {
                    const raw = e.target.value;
                    if (raw === '') {
                      setPercentValue(0);
                      onDiscountChange(0);
                      return;
                    }
                    const p = Math.min(100, Math.max(0, parseInt(raw, 10) || 0));
                    setPercentValue(p);
                    onDiscountChange(Math.round((subtotal * p) / 100));
                  }}
                  placeholder="0"
                  className="w-20 px-2 py-0.5 text-right text-xs font-bold border border-slate-300 rounded-lg bg-white focus:outline-hidden focus:ring-1 focus:ring-emerald-500 pr-5"
                />
                <span className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[10px] font-bold text-slate-400 pointer-events-none">
                  %
                </span>
              </div>
            ) : (
              <input
                type="number"
                min={0}
                max={subtotal}
                value={discountAmount === 0 ? '' : discountAmount}
                onChange={(e) => {
                  const raw = e.target.value;
                  if (raw === '') {
                    onDiscountChange(0);
                    return;
                  }
                  onDiscountChange(Math.max(0, parseInt(raw, 10) || 0));
                }}
                placeholder="0"
                className="w-24 px-2 py-0.5 text-right text-xs font-bold border border-slate-300 rounded-lg bg-white focus:outline-hidden focus:ring-1 focus:ring-emerald-500"
              />
            )}
          </div>
        </div>

        {discountMode === 'PERCENT' && percentValue > 0 && (
          <div className="flex justify-end text-[11px] text-emerald-700 font-semibold -mt-1.5">
            ({percentValue}% = Rs. {discountAmount.toLocaleString()} off)
          </div>
        )}

        {/* Total Amount Banner matching reference screenshot */}
        <div className="bg-[#e6f4ea] border border-[#ceead6] rounded-xl px-4 py-3 flex items-center justify-between shadow-2xs">
          <span className="text-sm font-bold text-[#137333] font-sans">Total Amount</span>
          <span className="text-xl font-black text-[#137333] font-sans tracking-tight">
            Rs. {totalAmount.toLocaleString()}
          </span>
        </div>

        {/* Complete Sale Button (F5) matching reference mockup */}
        <button
          type="button"
          id="pos-complete-sale-btn"
          onClick={onCompleteSale}
          disabled={!canCheckout}
          className="w-full py-3.5 bg-[#0f9d58] hover:bg-[#0b8043] active:scale-[0.99] text-white font-bold text-sm rounded-xl shadow-xs hover:shadow-md transition-all flex items-center justify-center gap-2 disabled:bg-slate-300 disabled:cursor-not-allowed cursor-pointer"
        >
          {/* Cash Banknote Icon */}
          <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <rect x="2" y="6" width="20" height="12" rx="2" />
            <circle cx="12" cy="12" r="2" />
            <path d="M6 12h.01M18 12h.01" />
          </svg>
          <span>Complete Sale (F5)</span>
        </button>

        {/* Secondary Buttons: Hold Sale (F3) & Print Invoice (F6) */}
        {/* <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={onHoldSale}
            disabled={items.length === 0 || isProcessing}
            className="flex-1 py-2 bg-white hover:bg-slate-100 active:scale-[0.99] border border-slate-200 text-slate-700 font-bold text-xs rounded-xl transition-all flex items-center justify-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shadow-2xs"
          >
            <PauseCircle className="w-3.5 h-3.5 text-slate-600" />
            <span>Hold Sale (F3)</span>
          </button>

          <button
            type="button"
            onClick={onPrintInvoice}
            disabled={items.length === 0 || isProcessing}
            className="flex-1 py-2 bg-white hover:bg-slate-100 active:scale-[0.99] border border-slate-200 text-slate-700 font-bold text-xs rounded-xl transition-all flex items-center justify-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shadow-2xs"
          >
            <Printer className="w-3.5 h-3.5 text-slate-600" />
            <span>Print Invoice (F6)</span>
          </button>
        </div> */}
      </div>
    </div>
  );
}

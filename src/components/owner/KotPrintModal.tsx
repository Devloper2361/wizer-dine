'use client';

import React, { useEffect } from 'react';
import { Printer, X } from 'lucide-react';
import {
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
  formatINR,
  formatOrderDate,
  formatOrderTime,
  formatOrderType,
} from '@/src/lib/billing';
import { formatScheduledSlotLabel } from '@/src/lib/pickupSlots';
import type { Order, Restaurant } from '@/src/types';

interface KotPrintModalProps {
  order: Order | null;
  restaurant: Restaurant;
  onClose: () => void;
}

export function KotPrintModal({ order, restaurant, onClose }: KotPrintModalProps) {
  useEffect(() => {
    if (!order) return;
    const handleAfterPrint = () => {
      document.body.classList.remove('printing-kot');
    };
    window.addEventListener('afterprint', handleAfterPrint);
    return () => {
      window.removeEventListener('afterprint', handleAfterPrint);
      document.body.classList.remove('printing-kot');
    };
  }, [order]);

  if (!order) return null;

  const handlePrint = () => {
    document.body.classList.remove('printing-qr-posters');
    document.body.classList.add('printing-kot');
    window.setTimeout(() => {
      window.print();
      window.setTimeout(() => {
        document.body.classList.remove('printing-kot');
      }, 400);
    }, 60);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="kot-modal-title"
      data-testid="kot-print-modal"
    >
      <div className="bg-slate-100 rounded-2xl border border-slate-200 w-full max-w-md max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Modal Header (hidden when printing) */}
        <div className="print-hide px-5 py-3.5 bg-white border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
          <div>
            <h2 id="kot-modal-title" className="text-sm font-bold text-slate-900">
              Kitchen Order Ticket (80mm)
            </h2>
            <p className="text-[11px] text-slate-500">
              Thermal printer preview for {order.id}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close KOT preview"
            className="p-2 rounded-lg text-slate-400 hover:text-slate-800 hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Printable 80mm Thermal Receipt Surface */}
        <div className="flex-1 overflow-y-auto p-5 flex justify-center">
          <div
            className="kot-print-target w-full max-w-[80mm] bg-white border border-dashed border-slate-300 shadow-sm p-4 font-mono text-slate-950 text-[12px] leading-snug"
            data-testid="kot-thermal-receipt"
          >
            <div className="text-center border-b border-dashed border-slate-400 pb-2.5">
              <div className="text-[10px] tracking-widest uppercase text-slate-600">
                *** KITCHEN ORDER TICKET ***
              </div>
              <div className="text-sm font-bold mt-1 uppercase">{restaurant.name}</div>
              <div className="text-[11px] text-slate-700 mt-0.5">
                {formatOrderDate(order.createdAt)} · {formatOrderTime(order.createdAt)}
              </div>
            </div>

            <div className="py-2.5 border-b border-dashed border-slate-400 space-y-1">
              <div className="flex justify-between font-bold text-[13px]">
                <span>ORDER: {order.id}</span>
                <span>
                  {formatOrderType(order.orderType).toUpperCase()}
                </span>
              </div>
              {order.orderType === 'dine_in' && order.tableNumber && (
                <div className="text-[13px] font-bold bg-slate-900 text-white px-2 py-0.5 inline-block mt-1">
                  TABLE {order.tableNumber}
                </div>
              )}
              {order.orderType === 'pickup' && order.isScheduled && order.scheduledFor && (
                <div className="text-[11px] font-bold border border-slate-900 bg-slate-100 text-slate-950 px-2 py-0.5 mt-1">
                  PRE-ORDER • {formatScheduledSlotLabel(order.scheduledFor).toUpperCase()}
                </div>
              )}
              {order.orderType === 'pickup' && order.pickupCode && (
                <div className="text-[12px] font-bold bg-slate-900 text-white px-2 py-0.5 inline-block mt-1 tabular-nums">
                  PICKUP CODE: {order.pickupCode}
                </div>
              )}
              <div className="text-[11px] text-slate-800 pt-0.5">
                Guest: {order.customerName}
              </div>
              <div className="text-[11px] text-slate-700">
                Phone: {order.customerPhone}
              </div>
              {order.orderType === 'delivery' &&
                (order.deliveryAddress ||
                  order.deliveryLandmark ||
                  order.deliveryPincode ||
                  order.deliveryInstructions) && (
                  <div className="text-[11px] text-slate-700 space-y-0.5">
                    {order.deliveryAddress && <div>Addr: {order.deliveryAddress}</div>}
                    {order.deliveryLandmark && <div>Landmark: {order.deliveryLandmark}</div>}
                    {order.deliveryPincode && (
                      <div className="tabular-nums">PIN: {order.deliveryPincode}</div>
                    )}
                    {order.deliveryInstructions && (
                      <div className="px-1.5 py-0.5 border border-slate-900 font-bold text-slate-950">
                        DELIVERY NOTE: {order.deliveryInstructions}
                      </div>
                    )}
                  </div>
                )}
            </div>

            {/* Items */}
            <div className="py-2.5 border-b border-dashed border-slate-400">
              <div className="flex justify-between text-[10px] font-bold uppercase text-slate-600 pb-1 border-b border-dotted border-slate-300">
                <span>QTY / ITEM</span>
                <span>AMT</span>
              </div>
              <div className="space-y-2 pt-2">
                {order.items.map((item, idx) => (
                  <div key={`${item.menuItemId}-${idx}`} className="space-y-0.5">
                    <div className="flex justify-between gap-2">
                      <div className="flex-1 min-w-0">
                        <span className="font-bold">{item.qty}× </span>
                        <span className="font-semibold">{item.name}</span>
                        {item.selectedVariant && (
                          <span className="font-semibold"> [{item.selectedVariant.name}]</span>
                        )}
                        <span className="text-[10px] text-slate-600 ml-1">
                          [{item.isVeg === false ? 'NV' : 'V'}]
                        </span>
                      </div>
                      <span className="tabular-nums shrink-0">
                        {formatINR(item.price * item.qty)}
                      </span>
                    </div>
                    {item.selectedAddons && item.selectedAddons.length > 0 && (
                      <div className="text-[10px] text-slate-700 pl-4">
                        + {item.selectedAddons.map((a) => a.name).join(', ')}
                      </div>
                    )}
                    {item.cookingNote && item.cookingNote.trim() && (
                      <div className="text-[10px] font-bold bg-slate-100 border border-slate-300 px-1.5 py-0.5 ml-4">
                        NOTE: {item.cookingNote.trim().toUpperCase()}
                      </div>
                    )}
                  </div>
                ))}
              </div>
              <div className="text-[11px] font-bold mt-2 pt-1.5 border-t border-dotted border-slate-300">
                TOTAL QTY: {order.items.reduce((sum, i) => sum + i.qty, 0)}
              </div>
            </div>

            {/* Bill Totals */}
            <div className="py-2 border-b border-dashed border-slate-400 space-y-0.5 text-[11px] tabular-nums">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span>{formatINR(order.subtotal)}</span>
              </div>
              {order.discountAmount && order.discountAmount > 0 ? (
                <div className="flex justify-between font-semibold">
                  <span>Coupon{order.couponCode ? ` (${order.couponCode})` : ''}</span>
                  <span>-{formatINR(order.discountAmount)}</span>
                </div>
              ) : null}
              <div className="flex justify-between">
                <span>Packaging</span>
                <span>{formatINR(order.packagingFee)}</span>
              </div>
              <div className="flex justify-between">
                <span>Delivery</span>
                <span>{formatINR(order.deliveryFee)}</span>
              </div>
              <div className="flex justify-between">
                <span>GST</span>
                <span>{formatINR(order.gstAmount)}</span>
              </div>
              {order.loyaltyRedeemed && order.loyaltyRedeemed > 0 ? (
                <div className="flex justify-between font-semibold">
                  <span>Loyalty Redeemed</span>
                  <span>-{formatINR(order.loyaltyRedeemed)}</span>
                </div>
              ) : null}
              <div className="flex justify-between font-bold text-[13px] pt-1">
                <span>GRAND TOTAL</span>
                <span>{formatINR(order.grandTotal)}</span>
              </div>
            </div>

            {/* Payment Status Footer */}
            <div className="pt-2.5 text-center space-y-0.5 text-[11px]">
              <div className="font-bold uppercase">
                {PAYMENT_METHOD_LABELS[order.paymentMethod]}
              </div>
              <div className="font-semibold uppercase">
                STATUS: {PAYMENT_STATUS_LABELS[order.paymentStatus]}
              </div>
              {order.upiRef && (
                <div className="text-[10px]">UPI REF: {order.upiRef}</div>
              )}
              <div className="text-[10px] text-slate-500 pt-2">
                Powered by ThaliDesk
              </div>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="print-hide px-5 py-3.5 bg-white border-t border-slate-200 flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-3.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Close
          </button>
          <button
            type="button"
            onClick={handlePrint}
            data-testid="kot-trigger-print"
            className="h-9 px-4 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 inline-flex items-center gap-1.5"
          >
            <Printer className="w-3.5 h-3.5" />
            Print KOT
          </button>
        </div>
      </div>
    </div>
  );
}

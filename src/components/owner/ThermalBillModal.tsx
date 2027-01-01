'use client';

import React, { useEffect, useState } from 'react';
import { Printer, X, ReceiptText, Scissors, ExternalLink, Check } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import {
  DEFAULT_RECEIPT_FOOTER_NOTE,
  PAYMENT_METHOD_LABELS,
  buildUpiPaymentUri,
  computeGstSplit,
  formatINR,
  formatOrderDate,
  formatOrderTime,
  formatOrderType,
  isSafeImageUrl,
  isValidUpiId,
  normalizeReceiptPaperSize,
} from '@/src/lib/billing';
import { formatScheduledSlotLabel } from '@/src/lib/pickupSlots';
import {
  SPLIT_PAYMENT_METHOD_LABELS,
  formatSplitSummaryBadge,
} from '@/src/lib/paymentSplits';
import { WhatsAppEBillButton } from '@/src/components/owner/WhatsAppEBillButton';
import type { Order, ReceiptPaperSize, Restaurant } from '@/src/types';

interface ThermalBillModalProps {
  order: Order | null;
  restaurant: Restaurant;
  initialMode?: 'bill' | 'both';
  highlightWhatsApp?: boolean;
  onMarkEBillSent?: (orderId: string, customerPhone?: string) => void;
  onClose: () => void;
}

function ThermalKotSlip({
  order,
  restaurant,
  paperSize,
}: {
  order: Order;
  restaurant: Restaurant;
  paperSize: ReceiptPaperSize;
}) {
  const isNarrow = paperSize === '58mm';
  const totalQty = order.items.reduce((sum, item) => sum + item.qty, 0);

  return (
    <div
      className={`bg-white font-mono text-black leading-snug ${
        isNarrow
          ? 'thermal-width-58mm w-[58mm] max-w-[58mm] text-[10px] p-2.5'
          : 'thermal-width-80mm w-[80mm] max-w-[80mm] text-[11.5px] p-3.5'
      }`}
      data-testid="thermal-kot-slip"
    >
      <div className="text-center border-b border-dashed border-black pb-2">
        <div className="text-[9px] font-bold tracking-widest uppercase">
          *** KITCHEN ORDER TICKET ***
        </div>
        <div className={`font-bold uppercase mt-0.5 ${isNarrow ? 'text-xs' : 'text-sm'}`}>
          {restaurant.name}
        </div>
        <div className="text-[10px] mt-0.5 tabular-nums">
          {formatOrderDate(order.createdAt)} · {formatOrderTime(order.createdAt)}
        </div>
      </div>

      <div className="py-2 border-b border-dashed border-black space-y-0.5">
        <div className="flex items-center justify-between font-bold">
          <span>#{order.id}</span>
          <span>{formatOrderType(order.orderType).toUpperCase()}</span>
        </div>
        {order.orderType === 'dine_in' && order.tableNumber && (
          <div className="inline-block bg-black text-white font-bold px-1.5 py-0.5 text-[11px] mt-0.5">
            TABLE {order.tableNumber}
          </div>
        )}
        {order.orderType === 'pickup' && order.isScheduled && order.scheduledFor && (
          <div className="border border-black font-bold px-1.5 py-0.5 text-[10px] mt-0.5">
            PRE-ORDER • {formatScheduledSlotLabel(order.scheduledFor).toUpperCase()}
          </div>
        )}
        {order.orderType === 'pickup' && order.pickupCode && (
          <div className="inline-block bg-black text-white font-bold px-1.5 py-0.5 text-[10.5px] mt-0.5 tabular-nums">
            PICKUP CODE: {order.pickupCode}
          </div>
        )}
        <div className="pt-0.5">Guest: {order.customerName}</div>
        {order.customerPhone && <div className="tabular-nums">Ph: {order.customerPhone}</div>}
        {order.orderType === 'delivery' &&
          (order.deliveryAddress ||
            order.deliveryLandmark ||
            order.deliveryPincode ||
            order.deliveryInstructions) && (
            <div className="pt-0.5 text-[9.5px] leading-tight space-y-0.5">
              {order.deliveryAddress && <div>Addr: {order.deliveryAddress}</div>}
              {order.deliveryLandmark && <div>Landmark: {order.deliveryLandmark}</div>}
              {order.deliveryPincode && <div className="tabular-nums">PIN: {order.deliveryPincode}</div>}
              {order.deliveryInstructions && (
                <div className="px-1 py-0.5 border border-black font-bold">
                  DELIVERY NOTE: {order.deliveryInstructions}
                </div>
              )}
            </div>
          )}
      </div>

      <div className="py-2 border-b border-dashed border-black space-y-1.5">
        <div className="flex justify-between font-bold uppercase text-[9.5px] border-b border-dotted border-black pb-1">
          <span>QTY / ITEM</span>
          <span>TYPE</span>
        </div>
        {order.items.map((item, idx) => (
          <div key={`${item.menuItemId}-kot-${idx}`} className="space-y-0.5">
            <div className="flex justify-between gap-2 items-start">
              <div className="flex-1 min-w-0 font-bold">
                {item.qty}× {item.name}
                {item.selectedVariant ? ` [${item.selectedVariant.name}]` : ''}
              </div>
              <span className="shrink-0 text-[9.5px] font-bold">
                [{item.isVeg === false ? 'NV' : 'V'}]
              </span>
            </div>
            {item.selectedAddons && item.selectedAddons.length > 0 && (
              <div className="pl-3 text-[9.5px]">
                + {item.selectedAddons.map((a) => a.name).join(', ')}
              </div>
            )}
            {item.cookingNote && item.cookingNote.trim() && (
              <div className="ml-3 px-1 py-0.5 border border-black font-bold text-[9.5px]">
                NOTE: {item.cookingNote.trim().toUpperCase()}
              </div>
            )}
          </div>
        ))}
        <div className="pt-1 border-t border-dotted border-black font-bold tabular-nums">
          TOTAL QTY: {totalQty}
        </div>
      </div>

      <div className="pt-1.5 text-center text-[9.5px] font-semibold uppercase">
        {order.paymentStatus === 'paid' ? 'PAID' : 'PAYMENT PENDING'} ·{' '}
        {order.paymentMethod === 'upi_qr'
          ? 'UPI'
          : order.paymentMethod === 'card'
            ? 'CARD'
            : 'CASH'}
      </div>
    </div>
  );
}

function ThermalBillSlip({
  order,
  restaurant,
  paperSize,
}: {
  order: Order;
  restaurant: Restaurant;
  paperSize: ReceiptPaperSize;
}) {
  const isNarrow = paperSize === '58mm';
  const gstPercent = Number.isFinite(restaurant.gstPercent) ? restaurant.gstPercent : 5;
  const gstSplit = computeGstSplit(order.gstAmount, gstPercent);
  const isPaid = order.paymentStatus === 'paid';
  const hasDynamicUpi = !isPaid && isValidUpiId(restaurant.upiId);
  const hasStaticQr = !isPaid && !hasDynamicUpi && isSafeImageUrl(restaurant.upiQrImageUrl);
  const upiUri = hasDynamicUpi
    ? buildUpiPaymentUri({
        upiId: restaurant.upiId,
        restaurantName: restaurant.name,
        amount: order.grandTotal,
        orderId: order.id,
      })
    : '';
  const footerNote =
    (restaurant.receiptFooterNote ?? '').trim() || DEFAULT_RECEIPT_FOOTER_NOTE;

  return (
    <div
      className={`bg-white font-mono text-black leading-snug ${
        isNarrow
          ? 'thermal-width-58mm w-[58mm] max-w-[58mm] text-[9.5px] p-2.5'
          : 'thermal-width-80mm w-[80mm] max-w-[80mm] text-[11px] p-3.5'
      }`}
      data-testid="thermal-bill-slip"
      data-paper-size={paperSize}
    >
      {/* Header */}
      <div className="text-center border-b border-dashed border-black pb-2 space-y-0.5">
        <div className={`font-bold uppercase tracking-tight ${isNarrow ? 'text-xs' : 'text-sm'}`}>
          {restaurant.name}
        </div>
        {restaurant.address && (
          <div className="text-[9.5px] leading-tight">{restaurant.address}</div>
        )}
        {restaurant.phone && (
          <div className="text-[9.5px] tabular-nums">Ph: {restaurant.phone}</div>
        )}
        {restaurant.fssaiNumber && (
          <div className="text-[9.5px] tabular-nums font-semibold">
            FSSAI Lic. No.: {restaurant.fssaiNumber}
          </div>
        )}
        {restaurant.gstin && (
          <div className="text-[9.5px] font-bold tracking-wide">
            GSTIN: {restaurant.gstin}
          </div>
        )}
        <div className="pt-1">
          <span className="inline-block border border-black px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-wider">
            TAX INVOICE
          </span>
        </div>
      </div>

      {/* Meta */}
      <div className="py-2 border-b border-dashed border-black space-y-0.5 text-[10px]">
        <div className="flex justify-between gap-2 font-bold">
          <span>INV: {order.id}</span>
          <span>{formatOrderType(order.orderType).toUpperCase()}</span>
        </div>
        <div className="flex justify-between gap-2 tabular-nums">
          <span>{formatOrderDate(order.createdAt)}</span>
          <span>{formatOrderTime(order.createdAt)}</span>
        </div>
        {order.orderType === 'dine_in' && order.tableNumber && (
          <div className="font-bold">Table: {order.tableNumber}</div>
        )}
        {order.orderType === 'pickup' && order.isScheduled && order.scheduledFor && (
          <div className="font-bold border border-black px-1 py-0.5 text-[9.5px]">
            PRE-ORDER • {formatScheduledSlotLabel(order.scheduledFor).toUpperCase()}
          </div>
        )}
        {order.orderType === 'pickup' && order.pickupCode && (
          <div className="font-bold tabular-nums">PICKUP CODE: {order.pickupCode}</div>
        )}
        <div>Customer: {order.customerName || 'Walk-in Guest'}</div>
        {order.customerPhone && (
          <div className="tabular-nums">Phone: {order.customerPhone}</div>
        )}
        {order.orderType === 'delivery' &&
          (order.deliveryAddress ||
            order.deliveryLandmark ||
            order.deliveryPincode ||
            order.deliveryInstructions) && (
            <div className="text-[9.5px] leading-tight space-y-0.5">
              {order.deliveryAddress && <div>Addr: {order.deliveryAddress}</div>}
              {order.deliveryLandmark && <div>Landmark: {order.deliveryLandmark}</div>}
              {order.deliveryPincode && (
                <div className="tabular-nums">PIN: {order.deliveryPincode}</div>
              )}
              {order.deliveryInstructions && (
                <div className="font-semibold">Note: {order.deliveryInstructions}</div>
              )}
            </div>
          )}
      </div>

      {/* Itemized Table */}
      <div className="py-2 border-b border-dashed border-black">
        <div className="grid grid-cols-12 gap-1 font-bold uppercase border-b border-dotted border-black pb-1 text-[9px]">
          <span className="col-span-5">ITEM</span>
          <span className="col-span-2 text-right">QTY</span>
          <span className="col-span-2 text-right">RATE</span>
          <span className="col-span-3 text-right">AMT</span>
        </div>
        <div className="divide-y divide-dotted divide-black/30">
          {order.items.map((item, idx) => (
            <div key={`${item.menuItemId}-bill-${idx}`} className="py-1.5">
              <div className="grid grid-cols-12 gap-1 items-start">
                <div className="col-span-5 min-w-0 font-semibold break-words">
                  {item.name}
                  {item.selectedVariant ? ` (${item.selectedVariant.name})` : ''}
                </div>
                <div className="col-span-2 text-right tabular-nums">{item.qty}</div>
                <div className="col-span-2 text-right tabular-nums">
                  {formatINR(item.price)}
                </div>
                <div className="col-span-3 text-right font-semibold tabular-nums">
                  {formatINR(item.price * item.qty)}
                </div>
              </div>
              {item.selectedAddons && item.selectedAddons.length > 0 && (
                <div className="text-[9px] pl-2 mt-0.5 leading-tight">
                  + {item.selectedAddons.map((a) => a.name).join(', ')}
                </div>
              )}
              {item.cookingNote && item.cookingNote.trim() && (
                <div className="text-[9px] pl-2 mt-0.5 italic leading-tight">
                  Note: {item.cookingNote.trim()}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Tax & Totals */}
      <div className="py-2 border-b border-dashed border-black space-y-0.5 tabular-nums text-[10px]">
        <div className="flex justify-between">
          <span>Subtotal</span>
          <span>{formatINR(order.subtotal)}</span>
        </div>
        {order.discountAmount && order.discountAmount > 0 ? (
          <div className="flex justify-between font-semibold">
            <span>
              {order.appliedDiscountLabel ||
                `Discount${order.couponCode ? ` (${order.couponCode})` : ''}`}
            </span>
            <span>-{formatINR(order.discountAmount)}</span>
          </div>
        ) : null}
        {order.loyaltyRedeemed && order.loyaltyRedeemed > 0 ? (
          <div className="flex justify-between font-semibold">
            <span>Loyalty Redeemed</span>
            <span>-{formatINR(order.loyaltyRedeemed)}</span>
          </div>
        ) : null}
        <div className="flex justify-between">
          <span>Packaging Fee</span>
          <span>{formatINR(order.packagingFee)}</span>
        </div>
        {order.deliveryFee > 0 && (
          <div className="flex justify-between">
            <span>Delivery Fee</span>
            <span>{formatINR(order.deliveryFee)}</span>
          </div>
        )}
        <div className="flex justify-between pt-0.5 border-t border-dotted border-black/40">
          <span>CGST @ {gstSplit.cgstPercent}%</span>
          <span>{formatINR(gstSplit.cgstAmount)}</span>
        </div>
        <div className="flex justify-between">
          <span>SGST @ {gstSplit.sgstPercent}%</span>
          <span>{formatINR(gstSplit.sgstAmount)}</span>
        </div>
        <div
          className={`flex justify-between font-bold border-t border-black pt-1 mt-1 ${
            isNarrow ? 'text-xs' : 'text-[13px]'
          }`}
        >
          <span>GRAND TOTAL</span>
          <span>{formatINR(order.grandTotal)}</span>
        </div>
      </div>

      {/* Payment Status & Unpaid UPI QR */}
      <div className="pt-2.5 text-center space-y-1.5">
        <div
          data-testid="thermal-bill-payment-status"
          className={`inline-block px-2.5 py-0.5 font-bold uppercase tracking-wider text-[10px] border border-black ${
            isPaid ? 'bg-black text-white' : 'bg-white text-black'
          }`}
        >
          {isPaid ? 'PAID' : 'PAYMENT PENDING'}
        </div>
        <div className="text-[9.5px] font-semibold">
          {PAYMENT_METHOD_LABELS[order.paymentMethod]}
          {order.upiRef ? ` · Ref: ${order.upiRef}` : ''}
        </div>
        {order.paymentSplits && order.paymentSplits.length > 0 && (
          <div
            data-testid="thermal-bill-splits"
            className="mt-1 pt-1 border-t border-dotted border-black/50 text-left text-[9px] space-y-0.5"
          >
            <div className="font-bold uppercase text-center">
              {formatSplitSummaryBadge(order.paymentSplits)}
            </div>
            {order.paymentSplits.map((split) => (
              <div key={split.id} className="flex justify-between gap-2 tabular-nums">
                <span className="truncate">
                  {split.label} ({SPLIT_PAYMENT_METHOD_LABELS[split.paymentMethod]})
                </span>
                <span className="font-semibold shrink-0">
                  {formatINR(split.amount)} [{split.status.toUpperCase()}]
                </span>
              </div>
            ))}
          </div>
        )}

        {!isPaid && (
          <div
            className="pt-1.5 flex flex-col items-center space-y-1"
            data-testid="thermal-bill-unpaid-qr"
          >
            {hasDynamicUpi ? (
              <>
                <div className="p-1.5 border border-black bg-white inline-block">
                  <QRCodeSVG
                    value={upiUri}
                    size={isNarrow ? 96 : 114}
                    level="M"
                    fgColor="#000000"
                    bgColor="#FFFFFF"
                    includeMargin={false}
                  />
                </div>
                <div className="text-[10px] font-bold tabular-nums">
                  Scan to Pay {formatINR(order.grandTotal)}
                </div>
                <div className="text-[9px] break-all">{restaurant.upiId}</div>
              </>
            ) : hasStaticQr ? (
              <>
                <img
                  src={restaurant.upiQrImageUrl}
                  alt="UPI payment QR code"
                  referrerPolicy="no-referrer"
                  className={`${
                    isNarrow ? 'w-28 h-28' : 'w-32 h-32'
                  } object-contain border border-black bg-white p-1 grayscale contrast-150`}
                />
                <div className="text-[10px] font-bold tabular-nums">
                  Scan to Pay {formatINR(order.grandTotal)}
                </div>
              </>
            ) : (
              <div className="text-[9.5px] font-semibold border border-dashed border-black px-2 py-1">
                Please pay at counter
              </div>
            )}
          </div>
        )}

        <div className="pt-2 border-t border-dashed border-black text-[9.5px] leading-snug">
          <div>{footerNote}</div>
          <div className="text-[8.5px] mt-1">Printed via ThaliDesk</div>
        </div>
      </div>
    </div>
  );
}

export function ThermalBillModal({
  order,
  restaurant,
  initialMode = 'bill',
  highlightWhatsApp = false,
  onMarkEBillSent,
  onClose,
}: ThermalBillModalProps) {
  if (!order) return null;
  return (
    <ThermalBillModalInner
      key={`${restaurant.id}-${order.id}-${initialMode}-${restaurant.receiptPaperSize || '80mm'}`}
      order={order}
      restaurant={restaurant}
      initialMode={initialMode}
      highlightWhatsApp={highlightWhatsApp}
      onMarkEBillSent={onMarkEBillSent}
      onClose={onClose}
    />
  );
}

function ThermalBillModalInner({
  order,
  restaurant,
  initialMode = 'bill',
  highlightWhatsApp = false,
  onMarkEBillSent,
  onClose,
}: Omit<ThermalBillModalProps, 'order'> & { order: Order }) {
  const [paperSize, setPaperSize] = useState<ReceiptPaperSize>(() =>
    normalizeReceiptPaperSize(restaurant.receiptPaperSize)
  );
  const [printMode, setPrintMode] = useState<'bill' | 'both'>(initialMode);

  useEffect(() => {
    const cleanup = () => {
      document.body.classList.remove('printing-bill', 'printing-both', 'printing-kot');
    };
    window.addEventListener('afterprint', cleanup);
    return () => {
      window.removeEventListener('afterprint', cleanup);
      cleanup();
    };
  }, []);

  const triggerPrint = (mode: 'bill' | 'both') => {
    setPrintMode(mode);
    document.body.classList.remove('printing-qr-posters', 'printing-kot', 'printing-bill', 'printing-both');
    document.body.classList.add(mode === 'both' ? 'printing-both' : 'printing-bill');
    window.setTimeout(() => {
      window.print();
      window.setTimeout(() => {
        document.body.classList.remove('printing-bill', 'printing-both');
      }, 450);
    }, 80);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/65 backdrop-blur-[3px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="thermal-bill-modal-title"
      data-testid="thermal-bill-modal"
    >
      <div className="bg-zinc-100 rounded-2xl border border-zinc-200/90 w-full max-w-xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Fixed Header */}
        <div className="print-hide shrink-0 bg-white border-b border-zinc-200/80 px-5 py-3.5 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2
              id="thermal-bill-modal-title"
              className="text-sm font-bold text-zinc-900 flex items-center gap-1.5 flex-wrap"
            >
              <ReceiptText className="w-4 h-4 text-zinc-700 shrink-0" />
              <span>GST Tax Invoice · {order.id}</span>
              {order.ebillSentAt ? (
                <span className="px-2 py-0.5 rounded-md border border-emerald-200 bg-emerald-50 text-emerald-700 text-[10px] font-semibold inline-flex items-center gap-1">
                  <Check className="w-3 h-3" />
                  e-Bill Sent
                </span>
              ) : null}
            </h2>
            <p className="text-[11px] text-zinc-500 mt-0.5 flex items-center gap-1.5 flex-wrap">
              <span>Thermal preview ({paperSize})</span>
              <span aria-hidden="true">·</span>
              <a
                href={`/bill/${encodeURIComponent(order.publicBillToken || order.id)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-zinc-700 hover:text-zinc-900 underline underline-offset-2"
              >
                Open Public e-Bill
                <ExternalLink className="w-3 h-3" />
              </a>
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Live 80mm / 58mm Toggle */}
            <div
              className="grid grid-cols-2 p-0.5 rounded-lg border border-zinc-200 bg-zinc-50"
              role="group"
              aria-label="Thermal paper size"
            >
              {(['80mm', '58mm'] as const).map((size) => (
                <button
                  key={size}
                  type="button"
                  data-testid={`bill-paper-${size}`}
                  aria-pressed={paperSize === size}
                  onClick={() => setPaperSize(size)}
                  className={`h-7 px-2.5 rounded-md text-[11px] font-bold transition-colors ${
                    paperSize === size
                      ? 'bg-zinc-900 text-white shadow-xs'
                      : 'text-zinc-600 hover:text-zinc-900'
                  }`}
                >
                  {size}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close bill preview"
              className="w-8 h-8 rounded-lg text-zinc-400 hover:text-zinc-900 hover:bg-zinc-100 inline-flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto max-h-[72vh] p-4 flex flex-col items-center">
          <div className="thermal-print-target flex flex-col items-center">
            {printMode === 'both' && (
              <>
                <div className="bg-white border border-dashed border-zinc-300 shadow-sm thermal-page-break">
                  <ThermalKotSlip
                    order={order}
                    restaurant={restaurant}
                    paperSize={paperSize}
                  />
                </div>
                <div className="print-hide my-3 flex items-center gap-2 text-[10px] font-mono uppercase tracking-widest text-zinc-500">
                  <Scissors className="w-3 h-3" />
                  Cut / Page Break
                </div>
              </>
            )}

            <div className="bg-white border border-dashed border-zinc-300 shadow-sm">
              <ThermalBillSlip
                order={order}
                restaurant={restaurant}
                paperSize={paperSize}
              />
            </div>
          </div>
        </div>

        {/* Sticky Footer */}
        <div className="print-hide shrink-0 border-t border-zinc-200/80 bg-zinc-50/90 px-5 py-3.5 space-y-2.5">
          {highlightWhatsApp && (
            <div
              className="rounded-xl border border-emerald-200 bg-emerald-50/90 px-3 py-2 flex flex-wrap items-center justify-between gap-2"
              data-testid="modal-highlight-send-ebill"
            >
              <span className="text-[11px] font-semibold text-emerald-900">
                Order saved! Tap below to send the paperless e-Bill on WhatsApp.
              </span>
              <WhatsAppEBillButton
                order={order}
                restaurant={restaurant}
                label="Send WhatsApp e-Bill"
                onMarkEBillSent={onMarkEBillSent}
                testId={`modal-send-ebill-${order.id}`}
              />
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-3.5 rounded-xl border border-zinc-200/80 bg-white text-xs font-semibold text-zinc-700 hover:bg-zinc-100 transition-colors"
            >
              Close
            </button>

            <div className="flex items-center gap-2 flex-wrap justify-end">
              {!highlightWhatsApp && (
                <WhatsAppEBillButton
                  order={order}
                  restaurant={restaurant}
                  label="Send WhatsApp e-Bill"
                  onMarkEBillSent={onMarkEBillSent}
                  testId={`modal-send-ebill-${order.id}`}
                />
              )}
              <button
                type="button"
                onClick={() => triggerPrint('both')}
                data-testid="bill-trigger-print-both"
                className="h-9 px-3.5 rounded-xl border border-zinc-300 bg-white text-xs font-semibold text-zinc-900 hover:bg-zinc-100 inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <Printer className="w-3.5 h-3.5" />
                Print Both
              </button>
              <button
                type="button"
                onClick={() => triggerPrint('bill')}
                data-testid="bill-trigger-print"
                className="h-9 px-4 rounded-xl bg-zinc-900 text-white text-xs font-semibold hover:bg-zinc-800 inline-flex items-center gap-1.5 whitespace-nowrap shadow-xs transition-colors"
              >
                <Printer className="w-3.5 h-3.5" />
                Print Bill
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

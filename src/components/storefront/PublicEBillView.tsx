'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Gift,
  MapPin,
  Phone,
  ReceiptText,
  Smartphone,
  Star,
  AlertCircle,
} from 'lucide-react';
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
  getContrastTextColor,
  hexToRgba,
  isSafeImageUrl,
  isValidUpiId,
  roundCurrency,
} from '@/src/lib/billing';
import { formatCustomizationSummary, isSafeExternalUrl } from '@/src/lib/growth';
import { dataService, type PublicInvoicePayload } from '@/src/services/dataService';
import { FoodTypeBadge, RestaurantMonogram } from '@/src/components/shared/FoodIndicators';

interface PublicEBillViewProps {
  orderId: string;
}

export function PublicEBillView({ orderId }: PublicEBillViewProps) {
  const [invoice, setInvoice] = useState<PublicInvoicePayload | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    dataService
      .fetchPublicInvoice(orderId)
      .then((result) => {
        if (!active) return;
        setInvoice(result);
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setInvoice(null);
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [orderId]);

  useEffect(() => {
    const cleanup = () => {
      document.body.classList.remove('printing-ebill');
    };
    window.addEventListener('afterprint', cleanup);
    return () => {
      window.removeEventListener('afterprint', cleanup);
      cleanup();
    };
  }, []);

  const handleDownloadPdf = () => {
    document.body.classList.remove(
      'printing-kot',
      'printing-bill',
      'printing-both',
      'printing-qr-posters'
    );
    document.body.classList.add('printing-ebill');
    window.setTimeout(() => {
      window.print();
      window.setTimeout(() => {
        document.body.classList.remove('printing-ebill');
      }, 450);
    }, 80);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F7F5F0] px-4 py-8 flex items-start justify-center">
        <div
          className="w-full max-w-lg bg-white border border-stone-200/80 rounded-3xl p-6 shadow-sm space-y-5 animate-pulse"
          data-testid="ebill-loading"
        >
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-stone-200" />
            <div className="flex-1 space-y-2">
              <div className="h-4 w-2/3 rounded bg-stone-200" />
              <div className="h-3 w-1/2 rounded bg-stone-100" />
            </div>
          </div>
          <div className="h-px bg-stone-100" />
          <div className="space-y-3">
            <div className="h-4 w-full rounded bg-stone-100" />
            <div className="h-4 w-5/6 rounded bg-stone-100" />
            <div className="h-4 w-4/6 rounded bg-stone-100" />
          </div>
          <div className="h-12 w-full rounded-xl bg-stone-100" />
        </div>
      </div>
    );
  }

  if (!invoice) {
    return (
      <div className="min-h-screen bg-[#F7F5F0] px-4 py-12 flex items-center justify-center">
        <div
          className="w-full max-w-md bg-white border border-stone-200/80 rounded-3xl p-8 text-center shadow-[0_8px_32px_rgba(0,0,0,0.06)] space-y-4"
          data-testid="ebill-not-found"
        >
          <div className="w-12 h-12 mx-auto rounded-2xl bg-amber-50 border border-amber-200/80 flex items-center justify-center text-amber-600">
            <AlertCircle className="w-6 h-6" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-xl font-bold text-zinc-900">Invoice not found</h1>
            <p className="text-xs text-zinc-600 leading-relaxed">
              We could not locate digital bill{' '}
              <span className="font-mono font-semibold text-zinc-900">{orderId}</span>. In
              Demo Mode, e-Bills are stored locally in the browser where the order was
              created.
            </p>
          </div>
          <Link
            href="/"
            className="inline-flex items-center justify-center h-10 px-5 rounded-xl bg-zinc-900 text-white text-xs font-semibold hover:bg-zinc-800 transition-colors"
          >
            Back to ThaliDesk
          </Link>
        </div>
      </div>
    );
  }

  const { order, restaurant } = invoice;
  const accent = restaurant.primaryColor || '#C2410C';
  const accentText = getContrastTextColor(accent);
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
  const safeGoogleReviewUrl = isSafeExternalUrl(restaurant.googleReviewUrl)
    ? restaurant.googleReviewUrl!.trim()
    : '';
  const footerNote =
    (restaurant.receiptFooterNote ?? '').trim() || DEFAULT_RECEIPT_FOOTER_NOTE;

  return (
    <div className="min-h-screen bg-[#F7F5F0] px-4 py-6 sm:py-10 flex flex-col items-center">
      {/* Subtle Top Utility Strip (hidden on print) */}
      <div className="print-hide w-full max-w-lg flex items-center justify-between gap-2 mb-4 px-1">
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-600">
          <ReceiptText className="w-3.5 h-3.5" style={{ color: accent }} />
          <span>Paperless GST e-Bill</span>
        </div>
        <span className="text-[11px] font-mono font-semibold text-zinc-500">
          {order.id}
        </span>
      </div>

      {/* Main Branded Digital Invoice Card */}
      <article
        className="ebill-print-target w-full max-w-lg bg-white border border-stone-200/90 rounded-3xl shadow-[0_14px_42px_rgba(24,24,27,0.08)] overflow-hidden"
        data-testid="public-ebill-card"
      >
        {/* Dynamic Brand Accent Top Strip */}
        <div className="h-1.5 w-full" style={{ backgroundColor: accent }} />

        {/* Brand Header */}
        <header
          className="px-6 pt-5 pb-5 border-b border-stone-200/80"
          style={{
            background: `linear-gradient(180deg, ${hexToRgba(accent, 0.06)} 0%, #FFFFFF 100%)`,
          }}
        >
          {/* Eyebrow + Payment Status Row */}
          <div className="flex items-center justify-between gap-2 mb-3.5">
            <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-zinc-500">
              Tax Invoice
            </p>
            <span
              data-testid="ebill-payment-pill"
              className={`shrink-0 px-2.5 py-1 rounded-full border text-[10px] sm:text-[11px] font-bold tracking-wide inline-flex items-center gap-1.5 uppercase ${
                isPaid
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-amber-300 bg-amber-50 text-amber-900'
              }`}
            >
              {isPaid ? (
                <CheckCircle2 className="w-3.5 h-3.5" />
              ) : (
                <Clock className="w-3.5 h-3.5" />
              )}
              {isPaid ? 'PAID' : 'PAYMENT PENDING'}
            </span>
          </div>

          <div className="flex items-center gap-3.5 min-w-0">
            <div className="rounded-2xl overflow-hidden bg-white p-0.5 border border-stone-200/80 shadow-xs shrink-0">
              <RestaurantMonogram
                name={restaurant.name}
                logoUrl={restaurant.logoUrl}
                primaryColor={accent}
                size="md"
              />
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-zinc-900 leading-tight break-words">
              {restaurant.name}
            </h1>
          </div>

          <div className="mt-4 space-y-1 text-xs text-zinc-600">
            {restaurant.address && (
              <p className="flex items-start gap-1.5 leading-snug">
                <MapPin className="w-3.5 h-3.5 text-zinc-400 mt-0.5 shrink-0" />
                <span>{restaurant.address}</span>
              </p>
            )}
            {restaurant.phone && (
              <p className="flex items-center gap-1.5 tabular-nums">
                <Phone className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                <span>{restaurant.phone}</span>
              </p>
            )}
          </div>

          {(restaurant.gstin || restaurant.fssaiNumber) && (
            <div className="mt-3.5 flex flex-wrap items-center gap-2 text-[11px] font-mono">
              {restaurant.gstin && (
                <span className="px-2.5 py-1 rounded-lg bg-stone-100 border border-stone-200/80 text-zinc-800 font-semibold">
                  GSTIN: {restaurant.gstin}
                </span>
              )}
              {restaurant.fssaiNumber && (
                <span className="px-2.5 py-1 rounded-lg bg-stone-100 border border-stone-200/80 text-zinc-700">
                  FSSAI: {restaurant.fssaiNumber}
                </span>
              )}
            </div>
          )}
        </header>

        {/* Invoice Metadata */}
        <section className="px-6 py-4 bg-stone-50/70 border-b border-stone-200/70 grid grid-cols-2 gap-y-3 gap-x-4 text-xs">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
              Invoice #
            </p>
            <p className="font-mono font-bold text-zinc-900 mt-0.5">{order.id}</p>
          </div>
          <div className="text-right">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
              Date & Time
            </p>
            <p className="font-medium text-zinc-800 mt-0.5 tabular-nums">
              {formatOrderDate(order.createdAt)} · {formatOrderTime(order.createdAt)}
            </p>
          </div>
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
              Order Type
            </p>
            <p className="font-semibold text-zinc-800 mt-0.5">
              {formatOrderType(order.orderType)}
              {order.orderType === 'dine_in' && order.tableNumber
                ? ` · Table ${order.tableNumber}`
                : ''}
            </p>
          </div>
          <div className="text-right">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
              Billed To
            </p>
            <p className="font-semibold text-zinc-800 mt-0.5 truncate">
              {order.customerName || 'Walk-in Guest'}
            </p>
            {order.customerPhone && (
              <p
                className="font-mono text-[11px] text-zinc-500 mt-0.5 tabular-nums"
                data-testid="ebill-masked-phone"
              >
                {order.customerPhone}
              </p>
            )}
          </div>
        </section>

        {/* Itemized Dishes */}
        <section className="px-6 py-5 border-b border-stone-200/80">
          <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-zinc-400 pb-2.5 border-b border-stone-100">
            <span>Itemized Dishes</span>
            <span>Amount</span>
          </div>

          <div className="divide-y divide-stone-100">
            {order.items.map((item, idx) => {
              const lineTotal = roundCurrency(item.price * item.qty);
              const custom = formatCustomizationSummary(item);
              return (
                <div
                  key={`${order.id}-${item.menuItemId}-${idx}`}
                  className="py-3 flex items-start justify-between gap-3"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div className="mt-1 shrink-0">
                      <FoodTypeBadge isVeg={item.isVeg ?? true} size="sm" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-zinc-900 leading-snug">
                        {item.name}
                        {item.selectedVariant?.name ? (
                          <span className="font-normal text-zinc-500">
                            {' '}
                            ({item.selectedVariant.name})
                          </span>
                        ) : null}
                      </p>
                      <p className="text-[11px] text-zinc-500 mt-0.5 tabular-nums">
                        {item.qty} × {formatINR(item.price)}
                      </p>
                      {custom && (
                        <p className="text-[11px] text-zinc-500 mt-0.5 leading-snug">
                          {custom}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="text-sm font-bold text-zinc-900 tabular-nums shrink-0">
                    {formatINR(lineTotal)}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Tax & Totals Breakdown */}
        <section className="px-6 py-5 space-y-2 text-xs text-zinc-600 tabular-nums border-b border-stone-200/80">
          <div className="flex justify-between">
            <span>Item Subtotal</span>
            <span className="font-semibold text-zinc-900">
              {formatINR(order.subtotal)}
            </span>
          </div>
          {(order.discountAmount ?? 0) > 0 && (
            <div className="flex justify-between text-emerald-700 font-medium">
              <span>
                Coupon Discount{order.couponCode ? ` (${order.couponCode})` : ''}
              </span>
              <span>− {formatINR(order.discountAmount ?? 0)}</span>
            </div>
          )}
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
          <div className="pt-2 border-t border-dashed border-stone-200 space-y-1.5">
            <div className="flex justify-between">
              <span>CGST @ {gstSplit.cgstPercent}%</span>
              <span>{formatINR(gstSplit.cgstAmount)}</span>
            </div>
            <div className="flex justify-between">
              <span>SGST @ {gstSplit.sgstPercent}%</span>
              <span>{formatINR(gstSplit.sgstAmount)}</span>
            </div>
          </div>
          {(order.loyaltyRedeemed ?? 0) > 0 && (
            <div className="flex justify-between text-emerald-700 font-medium">
              <span>Loyalty Points Redeemed</span>
              <span>− {formatINR(order.loyaltyRedeemed ?? 0)}</span>
            </div>
          )}

          <div className="pt-3 mt-2 border-t border-stone-200 flex items-baseline justify-between gap-2">
            <span className="text-sm font-bold text-zinc-900">Grand Total</span>
            <span
              className="text-2xl font-extrabold text-zinc-900 tabular-nums"
              data-testid="ebill-grand-total"
            >
              {formatINR(order.grandTotal)}
            </span>
          </div>

          <div className="pt-1 flex items-center justify-between text-[11px] text-zinc-500">
            <span>Payment Mode: {PAYMENT_METHOD_LABELS[order.paymentMethod]}</span>
            {order.upiRef && (
              <span className="font-mono font-semibold text-zinc-700">
                Ref: {order.upiRef}
              </span>
            )}
          </div>

          {restaurant.loyaltyEnabled !== false && (order.loyaltyEarned ?? 0) > 0 && (
            <div className="mt-3 rounded-xl border border-amber-200/80 bg-amber-50/70 px-3 py-2 flex items-center gap-2 text-xs text-amber-900">
              <Gift className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                You earned{' '}
                <strong className="tabular-nums">
                  {formatINR(order.loyaltyEarned ?? 0)}
                </strong>{' '}
                loyalty points on this bill!
              </span>
            </div>
          )}
        </section>

        {/* Unpaid UPI QR + Pay Button */}
        {!isPaid && (hasDynamicUpi || hasStaticQr) && (
          <section
            className="px-6 py-5 border-b border-stone-200/80 flex flex-col items-center text-center space-y-3"
            style={{ backgroundColor: hexToRgba(accent, 0.03) }}
          >
            <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-700">
              Complete Payment via UPI (0% Fee)
            </p>
            <div className="bg-white p-3 rounded-2xl border border-stone-200 shadow-xs">
              {hasDynamicUpi ? (
                <QRCodeSVG value={upiUri} size={148} level="M" includeMargin={false} />
              ) : (
                <img
                  src={restaurant.upiQrImageUrl}
                  alt={`UPI QR for ${restaurant.name}`}
                  className="w-36 h-36 object-contain"
                />
              )}
            </div>
            {restaurant.upiId && (
              <p className="text-[11px] font-mono text-zinc-600">{restaurant.upiId}</p>
            )}
            {hasDynamicUpi && (
              <a
                href={upiUri}
                data-testid="ebill-pay-upi-link"
                className="print-hide w-full h-11 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-2 shadow-sm hover:opacity-95 transition-opacity"
                style={{ backgroundColor: accent, color: accentText }}
              >
                <Smartphone className="w-4 h-4" />
                Pay {formatINR(order.grandTotal)} via UPI App
              </a>
            )}
          </section>
        )}

        {/* Action Buttons (hidden on print) */}
        <div className="print-hide px-6 py-5 flex flex-col sm:flex-row gap-2.5">
          <button
            type="button"
            onClick={handleDownloadPdf}
            data-testid="ebill-download-pdf"
            className="w-full sm:flex-1 shrink-0 h-11 px-4 rounded-xl bg-zinc-900 text-white text-xs font-bold hover:bg-zinc-800 inline-flex items-center justify-center gap-2 transition-colors shadow-xs"
          >
            <Download className="w-4 h-4" />
            Download / Save PDF
          </button>

          {safeGoogleReviewUrl && (
            <a
              href={safeGoogleReviewUrl}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="ebill-google-review"
              className="w-full sm:flex-1 shrink-0 h-11 px-4 rounded-xl border border-amber-300 bg-amber-50 text-amber-950 text-xs font-bold hover:bg-amber-100 inline-flex items-center justify-center gap-2 transition-colors"
            >
              <Star className="w-4 h-4 fill-amber-400 text-amber-500" />
              Rate Us on Google
              <ExternalLink className="w-3.5 h-3.5 opacity-70" />
            </a>
          )}
        </div>

        {/* Brand Footer */}
        <footer className="px-6 py-4 bg-stone-50/70 border-t border-stone-200/70 text-center space-y-1">
          <p className="text-xs font-medium text-zinc-700">{footerNote}</p>
          <p className="text-[10px] text-zinc-400">
            Paperless GST Invoice powered by ThaliDesk
          </p>
        </footer>
      </article>
    </div>
  );
}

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
  Bike,
  CreditCard,
  SplitSquareHorizontal,
  X,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import {
  DEFAULT_RECEIPT_FOOTER_NOTE,
  ORDER_STATUS_LABELS,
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
import { formatScheduledSlotLabel } from '@/src/lib/pickupSlots';
import { formatCustomizationSummary, isSafeExternalUrl } from '@/src/lib/growth';
import type { PublicTrackingPayload } from '@/src/lib/orderTracking';
import {
  SPLIT_PAYMENT_METHOD_LABELS,
  computeEqualSplits,
  computeItemizedSplits,
  normalizeMaxBillSplits,
} from '@/src/lib/paymentSplits';
import type { OrderSplitSummary, PublicOrderSplit } from '@/src/types';
import LiveRiderMap from '@/src/components/LiveRiderMap';
import { FeedbackShieldCard } from '@/src/components/storefront/FeedbackShieldCard';
import { dataService, type PublicInvoicePayload } from '@/src/services/dataService';
import { FoodTypeBadge, RestaurantMonogram } from '@/src/components/shared/FoodIndicators';

interface PublicEBillViewProps {
  orderId: string;
}

export function PublicEBillView({ orderId }: PublicEBillViewProps) {
  const [invoice, setInvoice] = useState<PublicInvoicePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [tracking, setTracking] = useState<PublicTrackingPayload | null>(null);
  const [trackingDisabled, setTrackingDisabled] = useState(false);
  const [splitSummary, setSplitSummary] = useState<OrderSplitSummary | null>(null);
  const [splitsDisabled, setSplitsDisabled] = useState(false);
  const [splitTab, setSplitTab] = useState<'equal' | 'by_item'>('equal');
  const [equalCount, setEqualCount] = useState(2);
  const [itemGuestCount, setItemGuestCount] = useState(2);
  const [itemAssignments, setItemAssignments] = useState<Record<number, number>>({});
  const [splitBusy, setSplitBusy] = useState(false);
  const [splitError, setSplitError] = useState('');
  const [payingShare, setPayingShare] = useState<PublicOrderSplit | null>(null);
  const [payShareMethod, setPayShareMethod] = useState<'upi_qr' | 'card'>('upi_qr');
  const [payShareRef, setPayShareRef] = useState('');
  const [payShareBusy, setPayShareBusy] = useState(false);
  const [feedbackShieldFeatureEnabled, setFeedbackShieldFeatureEnabled] = useState<boolean>(false);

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

  const invoiceOrderId = invoice?.order.id ?? '';
  const invoiceBillToken = invoice?.order.publicBillToken ?? '';
  const invoiceStatus = invoice?.order.status ?? '';

  useEffect(() => {
    if (!invoiceOrderId || !invoiceBillToken) return;
    if (invoiceStatus === 'delivered' || invoiceStatus === 'cancelled') {
      // One-shot fetch for completed orders to preserve historical status if enabled
      let cancelled = false;
      const t = window.setTimeout(() => {
        void dataService.fetchOrderTracking(invoiceOrderId, invoiceBillToken).then((res) => {
          if (cancelled) return;
          if (res.ok) {
            setTrackingDisabled(false);
            setTracking(res.tracking);
          } else if (res.code === 'FEATURE_DISABLED') {
            setTrackingDisabled(true);
            setTracking(null);
          }
        });
      }, 0);
      return () => {
        cancelled = true;
        window.clearTimeout(t);
      };
    }

    let cancelled = false;
    const loadTracking = async () => {
      const res = await dataService.fetchOrderTracking(invoiceOrderId, invoiceBillToken);
      if (cancelled) return;
      if (res.ok) {
        setTrackingDisabled(false);
        setTracking(res.tracking);
      } else if (res.code === 'FEATURE_DISABLED') {
        setTrackingDisabled(true);
        setTracking(null);
      }
    };

    const initialTimer = window.setTimeout(() => {
      void loadTracking();
    }, 0);
    const interval = window.setInterval(() => {
      void loadTracking();
    }, 5_000);
    return () => {
      cancelled = true;
      window.clearTimeout(initialTimer);
      window.clearInterval(interval);
    };
  }, [invoiceOrderId, invoiceBillToken, invoiceStatus]);

  useEffect(() => {
    if (!invoiceOrderId || !invoiceBillToken) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void dataService
        .fetchOrderSplits(invoiceOrderId, invoiceBillToken)
        .then((res) => {
          if (cancelled) return;
          if (res.ok) {
            setSplitsDisabled(false);
            setSplitSummary(res.summary);
          } else if (res.code === 'FEATURE_DISABLED') {
            setSplitsDisabled(true);
            setSplitSummary(null);
          }
        });
    }, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [invoiceOrderId, invoiceBillToken]);

  const invoiceRestaurantId = invoice?.restaurant.id ?? '';
  useEffect(() => {
    if (!invoiceRestaurantId) return;
    let cancelled = false;
    fetch(`/api/tenants/${encodeURIComponent(invoiceRestaurantId)}/features`, {
      cache: 'no-store',
    })
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          json: {
            resolved?: Array<{ key?: string; effective?: boolean }>;
            features?: Record<string, { effective?: boolean }>;
          } | null
        ) => {
          if (cancelled || !json) return;
          const fromList = Array.isArray(json.resolved)
            ? json.resolved.find((f) => f.key === 'feedback_shield')?.effective
            : undefined;
          const fromMap = json.features?.feedback_shield?.effective;
          setFeedbackShieldFeatureEnabled(Boolean(fromList ?? fromMap ?? false));
        }
      )
      .catch(() => {
        if (!cancelled) setFeedbackShieldFeatureEnabled(false);
      });
    return () => {
      cancelled = true;
    };
  }, [invoiceRestaurantId]);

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

      {/* Live Order Tracking Strip & Map (hidden on print) */}
      {tracking && !trackingDisabled && (
        <div
          className="print-hide w-full max-w-lg mb-4 space-y-3"
          data-testid="ebill-live-tracking"
        >
          <div className="rounded-2xl border border-stone-200/90 bg-white px-4 py-3 shadow-xs flex items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-2 font-semibold text-zinc-900">
              <Bike className="w-4 h-4" style={{ color: accent }} />
              {ORDER_STATUS_LABELS[tracking.status]}
            </span>
            <span className="font-mono text-[11px] font-semibold text-zinc-600 tabular-nums">
              {tracking.status === 'delivered'
                ? 'Delivered'
                : tracking.etaMinutes !== null
                  ? `ETA ~${tracking.etaMinutes} min`
                  : formatOrderType(tracking.orderType)}
            </span>
          </div>
          {tracking.orderType === 'delivery' && tracking.rider && (
            <LiveRiderMap tracking={tracking} accentColor={accent} compact />
          )}
        </div>
      )}

      {trackingDisabled && (
        <div
          className="print-hide w-full max-w-lg mb-4 rounded-2xl border border-stone-200/80 bg-white px-4 py-3 flex items-center gap-2.5 text-xs text-zinc-600 shadow-xs"
          data-testid="ebill-tracking-disabled-banner"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>
            Order confirmed ({ORDER_STATUS_LABELS[order.status]}). Live GPS map tracking is not enabled for this restaurant.
          </span>
        </div>
      )}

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
            {order.orderType === 'pickup' && order.isScheduled && order.scheduledFor && (
              <p className="text-[11px] font-semibold text-indigo-700 mt-0.5">
                PRE-ORDER · {formatScheduledSlotLabel(order.scheduledFor)}
              </p>
            )}
            {order.orderType === 'pickup' && order.pickupCode && (
              <p
                data-testid="ebill-pickup-code"
                className="font-mono text-[11px] font-bold text-sky-800 mt-0.5 tabular-nums"
              >
                Code: {order.pickupCode}
              </p>
            )}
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
            <div
              data-testid="ebill-coupon-discount"
              className="flex justify-between text-emerald-700 font-medium"
            >
              <span>
                {order.appliedDiscountLabel ||
                  `Coupon Discount${order.couponCode ? ` (${order.couponCode})` : ''}`}
              </span>
              <span>− {formatINR(order.discountAmount ?? 0)}</span>
            </div>
          )}
          {(order.referralDiscount ?? 0) > 0 && (
            <div
              data-testid="ebill-referral-discount"
              className="flex justify-between text-emerald-700 font-medium"
            >
              <span>
                Referral Discount
                {order.referralCodeUsed ? ` (${order.referralCodeUsed})` : ''}
              </span>
              <span>− {formatINR(order.referralDiscount ?? 0)}</span>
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
            <div
              data-testid="ebill-loyalty-redeemed"
              className="flex justify-between text-emerald-700 font-medium"
            >
              <span>Wallet Cashback Redeemed</span>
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

          {(order.loyaltyEarned ?? 0) > 0 && (
            <div
              data-testid="ebill-loyalty-earned"
              className="mt-3 rounded-xl border border-amber-200/80 bg-amber-50/70 px-3 py-2 flex items-center gap-2 text-xs text-amber-900"
            >
              <Gift className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                You earned{' '}
                <strong className="tabular-nums">
                  {formatINR(order.loyaltyEarned ?? 0)}
                </strong>{' '}
                cashback credit on this bill!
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

        {/* Split This Bill & Pay My Share (hidden on print) */}
        {(() => {
          const historicalSplits = invoice.order.paymentSplits ?? [];
          const hasSavedSplits =
            (splitSummary && splitSummary.splits.length > 0) ||
            historicalSplits.length > 0;
          const allowSplitUi =
            !splitsDisabled &&
            restaurant.allowBillSplit !== false &&
            order.status !== 'cancelled';
          const maxSplits = normalizeMaxBillSplits(restaurant.maxBillSplits, 8);
          const effectiveShares = splitSummary?.splits ?? [];
          const hasAnyPaidShare = effectiveShares.some((s) => s.status === 'paid');
          const paidPercent =
            splitSummary && splitSummary.grandTotal > 0
              ? Math.min(
                  100,
                  Math.round((splitSummary.totalPaid / splitSummary.grandTotal) * 100)
                )
              : 0;

          if (!allowSplitUi && !hasSavedSplits) return null;

          const handleCreateEqualSplit = async () => {
            setSplitError('');
            setSplitBusy(true);
            try {
              const res = await fetch(
                `/api/orders/${encodeURIComponent(order.id)}/splits`,
                {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    restaurantId: order.restaurantId,
                    token: order.publicBillToken,
                    splitMode: 'equal',
                    splitCount: equalCount,
                    actor: 'guest',
                  }),
                }
              );
              const body = (await res.json().catch(() => null)) as {
                summary?: OrderSplitSummary;
                error?: string;
              } | null;
              if (!res.ok || !body?.summary) {
                setSplitError(body?.error || 'Could not split bill.');
                return;
              }
              setSplitSummary(body.summary);
            } catch {
              setSplitError('Unable to reach split service.');
            } finally {
              setSplitBusy(false);
            }
          };

          const handleCreateItemSplit = async () => {
            setSplitError('');
            const assignments: Array<{ label: string; itemIndices: number[] }> = [];
            for (let g = 0; g < itemGuestCount; g += 1) {
              const indices = order.items
                .map((_, idx) => idx)
                .filter((idx) => (itemAssignments[idx] ?? 0) === g);
              if (indices.length > 0) {
                assignments.push({ label: `Guest ${g + 1}`, itemIndices: indices });
              }
            }
            if (assignments.length < 2) {
              setSplitError('Assign items to at least 2 guests to split by items.');
              return;
            }
            try {
              computeItemizedSplits(order, assignments);
            } catch (err) {
              setSplitError(err instanceof Error ? err.message : 'Invalid assignment.');
              return;
            }
            setSplitBusy(true);
            try {
              const res = await fetch(
                `/api/orders/${encodeURIComponent(order.id)}/splits`,
                {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    restaurantId: order.restaurantId,
                    token: order.publicBillToken,
                    splitMode: 'by_item',
                    guestAssignments: assignments,
                    actor: 'guest',
                  }),
                }
              );
              const body = (await res.json().catch(() => null)) as {
                summary?: OrderSplitSummary;
                error?: string;
              } | null;
              if (!res.ok || !body?.summary) {
                setSplitError(body?.error || 'Could not split bill by items.');
                return;
              }
              setSplitSummary(body.summary);
            } catch {
              setSplitError('Unable to reach split service.');
            } finally {
              setSplitBusy(false);
            }
          };

          const handleConfirmPayShare = async () => {
            if (!payingShare) return;
            setSplitError('');
            setPayShareBusy(true);
            try {
              const res = await fetch(
                `/api/orders/${encodeURIComponent(order.id)}/splits/${encodeURIComponent(payingShare.id)}/pay`,
                {
                  method: 'PATCH',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    restaurantId: order.restaurantId,
                    token: order.publicBillToken,
                    paymentMethod: payShareMethod,
                    transactionRef: payShareRef.trim(),
                    actor: 'guest',
                  }),
                }
              );
              const body = (await res.json().catch(() => null)) as {
                summary?: OrderSplitSummary;
                orderSettled?: boolean;
                error?: string;
              } | null;
              if (!res.ok || !body?.summary) {
                setSplitError(body?.error || 'Unable to settle share.');
                return;
              }
              setSplitSummary(body.summary);
              setPayingShare(null);
              setPayShareRef('');
              if (body.orderSettled) {
                setInvoice((prev) =>
                  prev
                    ? {
                        ...prev,
                        order: { ...prev.order, paymentStatus: 'paid' },
                      }
                    : prev
                );
              }
            } catch {
              setSplitError('Network error while settling share.');
            } finally {
              setPayShareBusy(false);
            }
          };

          let equalPreview: Array<{ label: string; amount: number }> = [];
          try {
            if (order.grandTotal > 0 && equalCount >= 2) {
              equalPreview = computeEqualSplits(order.grandTotal, equalCount);
            }
          } catch {
            equalPreview = [];
          }

          return (
            <section
              data-testid="ebill-split-section"
              className="print-hide px-6 py-5 border-b border-stone-200/80 space-y-4 bg-stone-50/50"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-xs font-bold text-zinc-900 inline-flex items-center gap-1.5">
                    <SplitSquareHorizontal className="w-4 h-4" style={{ color: accent }} />
                    {effectiveShares.length > 0 ? 'Bill Split Progress' : 'Split This Bill'}
                  </h2>
                  <p className="text-[11px] text-zinc-500 mt-0.5">
                    {splitsDisabled
                      ? 'Showing saved split record (bill splitting is currently disabled).'
                      : 'Split equally or by items — exact to the last paisa.'}
                  </p>
                </div>
                {splitSummary && splitSummary.totalCount > 0 && (
                  <span className="text-[11px] font-mono font-bold text-zinc-800 tabular-nums">
                    {splitSummary.paidCount}/{splitSummary.totalCount} Paid
                  </span>
                )}
              </div>

              {splitSummary && splitSummary.totalCount > 0 && (
                <div className="space-y-3">
                  <div className="space-y-1">
                    <div className="h-2 rounded-full bg-stone-200 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                        style={{ width: `${paidPercent}%` }}
                      />
                    </div>
                    <div className="flex justify-between text-[11px] font-mono text-zinc-600 tabular-nums">
                      <span>{formatINR(splitSummary.totalPaid)} of {formatINR(splitSummary.grandTotal)} paid</span>
                      <span className="font-semibold text-zinc-900">
                        {splitSummary.remainingAmount === 0
                          ? 'Fully settled'
                          : `${formatINR(splitSummary.remainingAmount)} left`}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-2">
                    {splitSummary.splits.map((share) => (
                      <div
                        key={share.id}
                        data-testid={`ebill-share-${share.id}`}
                        className="rounded-xl border border-stone-200/90 bg-white px-3.5 py-2.5 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-zinc-900 truncate">
                              {share.label}
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                                share.status === 'paid'
                                  ? 'bg-emerald-50 border border-emerald-200 text-emerald-700'
                                  : 'bg-amber-50 border border-amber-200 text-amber-800'
                              }`}
                            >
                              {share.status}
                            </span>
                          </div>
                          <p className="text-[10px] text-zinc-500 mt-0.5">
                            {SPLIT_PAYMENT_METHOD_LABELS[share.paymentMethod]}
                            {share.assignedItems.length > 0
                              ? ` · ${share.assignedItems.map((i) => `${i.quantity}× ${i.name}`).join(', ')}`
                              : ''}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-xs font-mono font-bold text-zinc-900 tabular-nums">
                            {formatINR(share.amount)}
                          </span>
                          {allowSplitUi && share.status !== 'paid' && (
                            <button
                              type="button"
                              data-testid={`pay-share-btn-${share.id}`}
                              onClick={() => {
                                setPayingShare(share);
                                setPayShareMethod('upi_qr');
                                setPayShareRef('');
                              }}
                              className="h-7 px-2.5 rounded-lg text-[11px] font-bold text-white transition-opacity hover:opacity-90"
                              style={{ backgroundColor: accent }}
                            >
                              Pay My Share
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Read-only historical splits when payments_split is OFF */}
              {splitsDisabled && !splitSummary && historicalSplits.length > 0 && (
                <div className="space-y-2">
                  {historicalSplits.map((share) => (
                    <div
                      key={share.id}
                      className="rounded-xl border border-stone-200 bg-white px-3.5 py-2 flex items-center justify-between text-xs"
                    >
                      <span className="font-semibold text-zinc-800">
                        {share.label} ({SPLIT_PAYMENT_METHOD_LABELS[share.paymentMethod]})
                      </span>
                      <span className="font-mono font-bold text-zinc-900 tabular-nums">
                        {formatINR(share.amount)} · {share.status.toUpperCase()}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {/* Inline Pay My Share Drawer */}
              {allowSplitUi && payingShare && (
                <div
                  data-testid="pay-my-share-modal"
                  className="rounded-2xl border border-zinc-900/15 bg-white p-4 shadow-md space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-xs font-bold text-zinc-900">
                        Pay {payingShare.label}&apos;s Share
                      </p>
                      <p className="text-sm font-mono font-extrabold text-zinc-900 tabular-nums">
                        {formatINR(payingShare.amount)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPayingShare(null)}
                      aria-label="Close share payment"
                      className="w-7 h-7 rounded-full border border-stone-200 inline-flex items-center justify-center text-zinc-500 hover:text-zinc-900"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setPayShareMethod('upi_qr')}
                      className={`h-8 rounded-lg border text-xs font-semibold inline-flex items-center justify-center gap-1.5 ${
                        payShareMethod === 'upi_qr'
                          ? 'border-zinc-900 bg-zinc-900 text-white'
                          : 'border-stone-200 bg-white text-zinc-700'
                      }`}
                    >
                      <Smartphone className="w-3.5 h-3.5" />
                      UPI QR
                    </button>
                    <button
                      type="button"
                      onClick={() => setPayShareMethod('card')}
                      className={`h-8 rounded-lg border text-xs font-semibold inline-flex items-center justify-center gap-1.5 ${
                        payShareMethod === 'card'
                          ? 'border-zinc-900 bg-zinc-900 text-white'
                          : 'border-stone-200 bg-white text-zinc-700'
                      }`}
                    >
                      <CreditCard className="w-3.5 h-3.5" />
                      Card (Demo)
                    </button>
                  </div>

                  {payShareMethod === 'upi_qr' && isValidUpiId(restaurant.upiId) && (
                    <div className="flex flex-col items-center gap-1.5 py-2">
                      <div className="p-2 rounded-xl border border-stone-200 bg-white">
                        <QRCodeSVG
                          value={buildUpiPaymentUri({
                            upiId: restaurant.upiId,
                            restaurantName: restaurant.name,
                            amount: payingShare.amount,
                            orderId: `${order.id}-${payingShare.label.replace(/\s+/g, '')}`,
                          })}
                          size={112}
                          level="M"
                          includeMargin={false}
                        />
                      </div>
                      <span className="text-[10px] font-mono text-zinc-500">
                        {restaurant.upiId}
                      </span>
                    </div>
                  )}

                  <input
                    type="text"
                    value={payShareRef}
                    onChange={(e) => setPayShareRef(e.target.value)}
                    placeholder={
                      payShareMethod === 'upi_qr'
                        ? 'UPI UTR / Reference (optional)'
                        : 'Card txn ref (optional)'
                    }
                    className="w-full h-8 px-2.5 rounded-lg border border-stone-200 text-xs font-mono text-zinc-900"
                  />

                  <button
                    type="button"
                    disabled={payShareBusy}
                    data-testid="confirm-pay-share-btn"
                    onClick={() => void handleConfirmPayShare()}
                    className="w-full h-9 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors disabled:opacity-50"
                  >
                    {payShareBusy
                      ? 'Confirming...'
                      : `Confirm ${formatINR(payingShare.amount)} Paid`}
                  </button>
                </div>
              )}

              {/* Split Builder (hidden once any share is paid or feature disabled) */}
              {allowSplitUi && !isPaid && !hasAnyPaidShare && (
                <div className="rounded-xl border border-stone-200/90 bg-white p-3.5 space-y-3">
                  <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-stone-100">
                    <button
                      type="button"
                      onClick={() => setSplitTab('equal')}
                      className={`h-7 rounded-md text-[11px] font-bold transition-colors ${
                        splitTab === 'equal'
                          ? 'bg-white text-zinc-900 shadow-xs'
                          : 'text-zinc-500'
                      }`}
                    >
                      Split Equally
                    </button>
                    <button
                      type="button"
                      onClick={() => setSplitTab('by_item')}
                      className={`h-7 rounded-md text-[11px] font-bold transition-colors ${
                        splitTab === 'by_item'
                          ? 'bg-white text-zinc-900 shadow-xs'
                          : 'text-zinc-500'
                      }`}
                    >
                      Split by Items
                    </button>
                  </div>

                  {splitTab === 'equal' ? (
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-zinc-700">Guests</span>
                        <select
                          value={equalCount}
                          onChange={(e) => setEqualCount(Number(e.target.value))}
                          data-testid="split-equal-count"
                          className="h-8 px-2 rounded-lg border border-stone-200 text-xs font-mono font-semibold text-zinc-900"
                        >
                          {Array.from({ length: Math.max(1, maxSplits - 1) }, (_, i) => i + 2).map(
                            (count) => (
                              <option key={count} value={count}>
                                {count} ways
                              </option>
                            )
                          )}
                        </select>
                      </div>
                      {equalPreview.length > 0 && (
                        <p className="text-[11px] font-mono text-zinc-600 tabular-nums">
                          {equalPreview.map((s) => formatINR(s.amount)).join(' · ')}
                        </p>
                      )}
                      <button
                        type="button"
                        disabled={splitBusy}
                        data-testid="create-equal-split-btn"
                        onClick={() => void handleCreateEqualSplit()}
                        className="w-full h-9 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-bold transition-colors disabled:opacity-50"
                      >
                        {splitBusy ? 'Splitting...' : `Split Equally ${equalCount} Ways`}
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-zinc-700">Guests</span>
                        <select
                          value={itemGuestCount}
                          onChange={(e) => setItemGuestCount(Number(e.target.value))}
                          className="h-8 px-2 rounded-lg border border-stone-200 text-xs font-mono text-zinc-900"
                        >
                          {Array.from({ length: Math.max(1, maxSplits - 1) }, (_, i) => i + 2).map(
                            (count) => (
                              <option key={count} value={count}>
                                {count} guests
                              </option>
                            )
                          )}
                        </select>
                      </div>
                      <div className="space-y-1.5 max-h-40 overflow-y-auto">
                        {order.items.map((item, idx) => (
                          <div
                            key={`${item.menuItemId}-${idx}`}
                            className="flex items-center justify-between gap-2 text-[11px]"
                          >
                            <span className="truncate text-zinc-800">
                              {item.qty}× {item.name}
                            </span>
                            <select
                              value={itemAssignments[idx] ?? 0}
                              onChange={(e) =>
                                setItemAssignments((prev) => ({
                                  ...prev,
                                  [idx]: Number(e.target.value),
                                }))
                              }
                              className="h-7 px-2 rounded border border-stone-200 text-[11px] font-medium text-zinc-800 shrink-0"
                            >
                              {Array.from({ length: itemGuestCount }, (_, g) => (
                                <option key={g} value={g}>
                                  Guest {g + 1}
                                </option>
                              ))}
                            </select>
                          </div>
                        ))}
                      </div>
                      <button
                        type="button"
                        disabled={splitBusy}
                        onClick={() => void handleCreateItemSplit()}
                        className="w-full h-9 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-bold transition-colors disabled:opacity-50"
                      >
                        {splitBusy ? 'Computing...' : 'Apply Itemized Split'}
                      </button>
                    </div>
                  )}

                  {splitError && (
                    <p className="text-[11px] font-semibold text-rose-600">{splitError}</p>
                  )}
                </div>
              )}
            </section>
          );
        })()}

        {/* Private Feedback Shield & Google Review Booster (hidden on print) */}
        {feedbackShieldFeatureEnabled &&
          restaurant.feedbackShieldEnabled !== false && (
            <div className="print-hide px-6 pb-4">
              <FeedbackShieldCard
                restaurant={restaurant}
                orderId={order.id}
                orderToken={order.publicBillToken}
                defaultCustomerName={order.customerName}
                defaultCustomerPhone=""
                initialRating={order.customerRating || 0}
                feedbackShieldEnabled={feedbackShieldFeatureEnabled}
              />
            </div>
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

          {(!feedbackShieldFeatureEnabled ||
            restaurant.feedbackShieldEnabled === false) &&
            safeGoogleReviewUrl && (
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

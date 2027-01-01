'use client';

import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  ChefHat,
  BellRing,
  PackageCheck,
  XCircle,
  MessageCircle,
  ArrowRight,
  AlertCircle,
  Banknote,
  QrCode,
  Gift,
  Bike,
} from 'lucide-react';
import {
  ORDER_STATUS_LABELS,
  ORDER_STATUS_SEQUENCE,
  PAYMENT_METHOD_LABELS,
  buildWhatsAppOrderUrl,
  formatINR,
  formatOrderDate,
  formatOrderTime,
  formatOrderType,
  getContrastTextColor,
  getTrackerPaymentLabel,
} from '@/src/lib/billing';
import { formatScheduledSlotLabel } from '@/src/lib/pickupSlots';
import { formatCustomizationSummary } from '@/src/lib/growth';
import type { PublicTrackingPayload } from '@/src/lib/orderTracking';
import LiveRiderMap from '@/src/components/LiveRiderMap';
import { FoodTypeBadge } from '@/src/components/shared/FoodIndicators';
import { FeedbackShieldCard } from '@/src/components/storefront/FeedbackShieldCard';
import { dataService } from '@/src/services/dataService';
import type { Order, OrderStatus, Restaurant } from '@/src/types';

export const TRACKER_POLL_INTERVAL_MS = 5_000;

interface OrderTrackerViewProps {
  order: Order;
  restaurant: Restaurant;
  orderLiveTrackingEnabled?: boolean;
  feedbackShieldEnabled?: boolean;
  onBackToMenu: () => void;
  onViewInOwnerPanel?: () => void;
  onSubmitOrderRating?: (params: {
    orderId: string;
    customerName: string;
    customerPhone: string;
    rating: number;
    comment: string;
  }) => Promise<void> | void;
}

const STEP_META: Record<
  Exclude<OrderStatus, 'cancelled'>,
  {
    label: string;
    caption: string;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  pending: {
    label: 'Pending',
    caption: 'Order sent to restaurant',
    icon: Clock,
  },
  accepted: {
    label: 'Accepted',
    caption: 'Confirmed by kitchen',
    icon: CheckCircle2,
  },
  preparing: {
    label: 'Preparing',
    caption: 'Chef is cooking your meal',
    icon: ChefHat,
  },
  ready: {
    label: 'Ready',
    caption: 'Fresh & ready for handover',
    icon: BellRing,
  },
  out_for_delivery: {
    label: 'Out for Delivery',
    caption: 'Rider is on the way to you',
    icon: Bike,
  },
  delivered: {
    label: 'Delivered',
    caption: 'Enjoy your meal!',
    icon: PackageCheck,
  },
};

export function OrderTrackerView({
  order: initialOrder,
  restaurant,
  orderLiveTrackingEnabled = true,
  feedbackShieldEnabled = true,
  onBackToMenu,
  onViewInOwnerPanel,
}: OrderTrackerViewProps) {
  const [polledState, setPolledState] = useState<{
    id: string;
    status: OrderStatus;
    paymentStatus: Order['paymentStatus'];
    customerRating?: number;
  } | null>(null);
  const [liveTracking, setLiveTracking] = useState<PublicTrackingPayload | null>(null);
  const [trackingDisabledByServer, setTrackingDisabledByServer] = useState(false);

  const order: Order =
    polledState && polledState.id === initialOrder.id
      ? {
          ...initialOrder,
          status: polledState.status,
          paymentStatus: polledState.paymentStatus,
          customerRating: polledState.customerRating ?? initialOrder.customerRating,
        }
      : initialOrder;

  const orderId = initialOrder.id;
  const orderLookupKey = initialOrder.publicBillToken || initialOrder.id;
  const currentStatus = order.status;

  useEffect(() => {
    if (currentStatus === 'delivered' || currentStatus === 'cancelled') {
      return;
    }

    let cancelled = false;
    const pollStatus = async () => {
      try {
        const payload = await dataService.fetchPublicInvoice(orderLookupKey);
        if (!cancelled && payload?.order) {
          setPolledState({
            id: orderId,
            status: payload.order.status,
            paymentStatus: payload.order.paymentStatus,
            customerRating: payload.order.customerRating,
          });
        }
      } catch {
        // Keep displaying the last known order state if a transient network error occurs
      }

      if (orderLiveTrackingEnabled && initialOrder.publicBillToken) {
        const res = await dataService.fetchOrderTracking(
          orderId,
          initialOrder.publicBillToken
        );
        if (cancelled) return;
        if (res.ok) {
          setTrackingDisabledByServer(false);
          setLiveTracking(res.tracking);
          setPolledState((prev) => ({
            id: orderId,
            status: res.tracking.status,
            paymentStatus: prev?.paymentStatus ?? initialOrder.paymentStatus,
            customerRating: prev?.customerRating ?? initialOrder.customerRating,
          }));
        } else if (res.code === 'FEATURE_DISABLED') {
          setTrackingDisabledByServer(true);
          setLiveTracking(null);
        }
      }
    };

    const initialTimer = window.setTimeout(() => {
      void pollStatus();
    }, 0);
    const timer = window.setInterval(() => {
      void pollStatus();
    }, TRACKER_POLL_INTERVAL_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(initialTimer);
      window.clearInterval(timer);
    };
  }, [
    orderId,
    orderLookupKey,
    currentStatus,
    orderLiveTrackingEnabled,
    initialOrder.publicBillToken,
    initialOrder.paymentStatus,
    initialOrder.customerRating,
  ]);

  const accent = restaurant.primaryColor;
  const accentFg = getContrastTextColor(accent);
  const isCancelled = order.status === 'cancelled';
  const currentStepIndex =
    order.status === 'cancelled'
      ? -1
      : ORDER_STATUS_SEQUENCE.indexOf(order.status);

  const paymentLabel = getTrackerPaymentLabel(order.paymentMethod, order.paymentStatus);
  const isPendingUpi =
    order.paymentMethod === 'upi_qr' && order.paymentStatus === 'pending_verification';
  const isPaid = order.paymentStatus === 'paid';

  const whatsappUrl = buildWhatsAppOrderUrl({
    restaurantPhone: restaurant.phone,
    orderId: order.id,
    restaurantName: restaurant.name,
    customerName: order.customerName,
    orderType: order.orderType,
    tableNumber: order.tableNumber,
    deliveryAddress: order.deliveryAddress,
    pickupCode: order.pickupCode,
    isScheduled: order.isScheduled,
    scheduledFor: order.scheduledFor,
    items: order.items,
    grandTotal: order.grandTotal,
    couponCode: order.couponCode,
    discountAmount: order.discountAmount,
    loyaltyRedeemed: order.loyaltyRedeemed,
    paymentMethod: order.paymentMethod,
    upiRef: order.upiRef,
  });

  return (
    <div
      data-testid="live-order-tracker"
      className="flex-1 flex flex-col min-h-0"
    >
      <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
      {/* Order Hero Summary */}
      <div className="text-center space-y-1.5">
        <div
          className="w-12 h-12 rounded-full flex items-center justify-center mx-auto mb-2.5"
          style={{
            backgroundColor: isCancelled ? '#FEF2F2' : `${accent}18`,
            color: isCancelled ? '#B91C1C' : accent,
          }}
        >
          {isCancelled ? (
            <XCircle className="w-6 h-6" />
          ) : (
            <CheckCircle2 className="w-6 h-6" />
          )}
        </div>
        <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          {restaurant.name}
        </p>
        <h3 className="text-xl font-bold text-slate-900">
          Order {order.id}
        </h3>
        <p className="text-xs text-slate-500">
          {formatOrderType(order.orderType)}
          {order.orderType === 'dine_in' && order.tableNumber
            ? ` · Table ${order.tableNumber}`
            : ''}{' '}
          · {formatOrderDate(order.createdAt)} {formatOrderTime(order.createdAt)}
        </p>
      </div>

      {/* Prominent Pickup Code / Pre-Order Slot Card */}
      {order.orderType === 'pickup' && (order.pickupCode || (order.isScheduled && order.scheduledFor)) && (
        <div
          data-testid="tracker-pickup-card"
          className="rounded-2xl border border-sky-200 bg-sky-50/90 px-4 py-3 text-center space-y-1.5"
        >
          {order.isScheduled && order.scheduledFor && (
            <div className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-indigo-100 text-indigo-800 text-[10px] font-bold uppercase tracking-wider">
              <Clock className="w-3 h-3" />
              PRE-ORDER · {formatScheduledSlotLabel(order.scheduledFor)}
            </div>
          )}
          {order.pickupCode && (
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-sky-700">
                Pickup Verification Code
              </p>
              <p className="text-2xl font-mono font-extrabold tracking-widest text-sky-950 mt-0.5 tabular-nums">
                {order.pickupCode}
              </p>
              <p className="text-[11px] text-sky-800/80">
                Show this code at the counter to collect your order.
              </p>
            </div>
          )}
        </div>
      )}

      {/* Prominent Payment Status Badge */}
      <div
        data-testid="tracker-payment-badge"
        className={`rounded-xl border px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs ${
          isPaid
            ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
            : isPendingUpi
              ? 'border-amber-300 bg-amber-50 text-amber-900'
              : 'border-slate-200 bg-slate-50 text-slate-800'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          {isPaid ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
          ) : isPendingUpi ? (
            <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
          ) : order.paymentMethod === 'upi_qr' ? (
            <QrCode className="w-4 h-4 text-slate-600 shrink-0" />
          ) : (
            <Banknote className="w-4 h-4 text-slate-600 shrink-0" />
          )}
          <div className="min-w-0">
            <div className="font-semibold">{paymentLabel}</div>
            {order.upiRef && (
              <div className="text-[11px] font-mono opacity-80">
                UPI Ref: {order.upiRef}
              </div>
            )}
          </div>
        </div>
        <span className="text-[11px] font-medium opacity-80 shrink-0">
          {PAYMENT_METHOD_LABELS[order.paymentMethod]}
        </span>
      </div>

      {/* Live Rider GPS Map (delivery orders when order_live_tracking is ON) */}
      {order.orderType === 'delivery' &&
        orderLiveTrackingEnabled &&
        !trackingDisabledByServer &&
        liveTracking &&
        liveTracking.rider && (
          <div data-testid="tracker-live-rider-map">
            <LiveRiderMap tracking={liveTracking} accentColor={accent} compact />
          </div>
        )}

      {/* Live Status Stepper (or clean static confirmation card when OFF) */}
      {!orderLiveTrackingEnabled || trackingDisabledByServer ? (
        <div
          data-testid="tracker-static-confirmation"
          className="rounded-xl border border-slate-200 bg-white p-4 flex items-start gap-3"
        >
          <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <p className="text-xs font-semibold text-slate-900">
              Order Confirmed · {ORDER_STATUS_LABELS[order.status]}
            </p>
            <p className="text-[11px] text-slate-500">
              Your order {order.id} is received and being handled by {restaurant.name}. Live GPS map tracking is not enabled for this restaurant.
            </p>
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-900">
              Live Order Status
            </span>
            <span
              data-testid="tracker-status-pill"
              className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${
                isCancelled
                  ? 'border-red-200 bg-red-50 text-red-700'
                  : order.status === 'delivered'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border-slate-200 bg-slate-50 text-slate-800'
              }`}
            >
              {ORDER_STATUS_LABELS[order.status]}
            </span>
          </div>

          {isCancelled ? (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">
              This order was cancelled by the restaurant. Reach out via WhatsApp below if you
              have any questions.
            </div>
          ) : (
            <ol className="space-y-0" aria-label="Order progress">
              {ORDER_STATUS_SEQUENCE.filter(
                (step) => step !== 'out_for_delivery' || order.orderType === 'delivery'
              ).map((step, idx, visibleSteps) => {
                const meta = STEP_META[step];
                const Icon = meta.icon;
                const stepSeqIdx = ORDER_STATUS_SEQUENCE.indexOf(step);
                const isCompleted = stepSeqIdx < currentStepIndex;
                const isCurrent = stepSeqIdx === currentStepIndex;
                const isLast = idx === visibleSteps.length - 1;
                const matchingEvent = (
                  liveTracking?.trackingEvents ?? order.trackingEvents ?? []
                ).find((ev) => ev.status === step);

                return (
                  <li
                    key={step}
                    data-testid={`tracker-step-${step}`}
                    data-state={isCurrent ? 'current' : isCompleted ? 'done' : 'upcoming'}
                    className="flex gap-3"
                  >
                    <div className="flex flex-col items-center">
                      <span
                        className={`w-7 h-7 rounded-full flex items-center justify-center border shrink-0 transition-colors ${
                          isCurrent
                            ? 'border-transparent text-white shadow-sm'
                            : isCompleted
                              ? 'bg-emerald-600 border-emerald-600 text-white'
                              : 'bg-white border-slate-200 text-slate-400'
                        }`}
                        style={
                          isCurrent
                            ? { backgroundColor: accent, color: accentFg }
                            : undefined
                        }
                      >
                        <Icon className="w-3.5 h-3.5" />
                      </span>
                      {!isLast && (
                        <span
                          className={`w-0.5 flex-1 min-h-[20px] my-0.5 ${
                            isCompleted ? 'bg-emerald-500' : 'bg-slate-200'
                          }`}
                          aria-hidden="true"
                        />
                      )}
                    </div>
                    <div className={`pt-0.5 ${isLast ? 'pb-0' : 'pb-3'}`}>
                      <div className="flex items-center gap-2">
                        <span
                          className={`text-xs font-semibold ${
                            isCurrent || isCompleted ? 'text-slate-900' : 'text-slate-400'
                          }`}
                        >
                          {meta.label}
                        </span>
                        {matchingEvent?.timestamp && (
                          <span className="text-[10px] font-mono text-slate-400 tabular-nums">
                            {formatOrderTime(matchingEvent.timestamp)}
                          </span>
                        )}
                      </div>
                      <div
                        className={`text-[11px] ${
                          isCurrent ? 'text-slate-600' : 'text-slate-400'
                        }`}
                      >
                        {matchingEvent?.note || meta.caption}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      )}

      {/* Smart Private Feedback Shield & Google Review Booster (Delivered Orders Only) */}
      {order.status === 'delivered' &&
        feedbackShieldEnabled &&
        restaurant.feedbackShieldEnabled !== false && (
          <FeedbackShieldCard
            restaurant={restaurant}
            orderId={order.id}
            orderToken={order.publicBillToken}
            defaultCustomerName={order.customerName}
            defaultCustomerPhone={order.customerPhone}
            initialRating={order.customerRating || 0}
            feedbackShieldEnabled={feedbackShieldEnabled}
            onSubmitted={(res) => {
              setPolledState((prev) => ({
                id: order.id,
                status: prev?.status ?? order.status,
                paymentStatus: prev?.paymentStatus ?? order.paymentStatus,
                customerRating: res.rating,
              }));
            }}
          />
        )}

      {/* Itemized Bill in ₹ */}
      <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2.5 text-xs">
        <div className="font-semibold text-slate-900">Itemized Bill</div>
        <div className="space-y-2">
          {order.items.map((item, idx) => {
            const custom = formatCustomizationSummary(item);
            return (
              <div
                key={`${item.menuItemId}-${idx}`}
                className="flex items-start justify-between gap-2"
              >
                <div className="flex items-start gap-2 min-w-0">
                  <div className="mt-1">
                    <FoodTypeBadge isVeg={item.isVeg ?? true} size="sm" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-slate-800 font-medium block truncate">
                      {item.qty}× {item.name}
                    </span>
                    {custom && (
                      <span className="text-[11px] text-slate-500 block leading-snug">
                        {custom}
                      </span>
                    )}
                  </div>
                </div>
                <span className="font-mono tabular-nums text-slate-900 shrink-0">
                  {formatINR(item.price * item.qty)}
                </span>
              </div>
            );
          })}
        </div>

        <div className="pt-2 border-t border-dashed border-slate-300 space-y-1 text-[11px] text-slate-600 tabular-nums">
          <div className="flex justify-between">
            <span>Subtotal</span>
            <span className="font-mono">{formatINR(order.subtotal)}</span>
          </div>
          {order.discountAmount && order.discountAmount > 0 ? (
            <div className="flex justify-between text-emerald-700 font-medium">
              <span>Coupon Discount{order.couponCode ? ` (${order.couponCode})` : ''}</span>
              <span className="font-mono">-{formatINR(order.discountAmount)}</span>
            </div>
          ) : null}
          <div className="flex justify-between">
            <span>Packaging Fee</span>
            <span className="font-mono">{formatINR(order.packagingFee)}</span>
          </div>
          <div className="flex justify-between">
            <span>Delivery Fee</span>
            <span className="font-mono">{formatINR(order.deliveryFee)}</span>
          </div>
          <div className="flex justify-between">
            <span>GST</span>
            <span className="font-mono">{formatINR(order.gstAmount)}</span>
          </div>
          {order.loyaltyRedeemed && order.loyaltyRedeemed > 0 ? (
            <div className="flex justify-between text-emerald-700 font-medium">
              <span>Loyalty Redeemed</span>
              <span className="font-mono">-{formatINR(order.loyaltyRedeemed)}</span>
            </div>
          ) : null}
        </div>

        <div className="pt-2 border-t border-slate-200 flex justify-between text-sm font-bold text-slate-900">
          <span>Grand Total</span>
          <span className="font-mono tabular-nums">{formatINR(order.grandTotal)}</span>
        </div>

        {order.loyaltyEarned && order.loyaltyEarned > 0 ? (
          <div className="pt-1 flex items-center gap-1.5 text-[11px] font-medium text-emerald-700">
            <Gift className="w-3.5 h-3.5 shrink-0" />
            <span>You earned {formatINR(order.loyaltyEarned)} in loyalty credit on this order!</span>
          </div>
        ) : null}
      </div>

      </div>

      {/* Sticky Action Footer: WhatsApp + Owner Panel + Back to Menu */}
      <div className="shrink-0 border-t border-slate-200 bg-white px-5 py-3.5 space-y-2">
        <a
          href={whatsappUrl}
          target="_blank"
          rel="noopener noreferrer"
          data-testid="send-order-whatsapp-link"
          className="w-full h-10 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
        >
          <MessageCircle className="w-4 h-4" />
          Send Order on WhatsApp
        </a>

        <div className={`grid gap-2 ${onViewInOwnerPanel ? 'grid-cols-2' : 'grid-cols-1'}`}>
          {onViewInOwnerPanel && (
            <button
              type="button"
              onClick={onViewInOwnerPanel}
              className="h-9 px-3 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-opacity hover:opacity-95 whitespace-nowrap"
              style={{ backgroundColor: accent, color: accentFg }}
            >
              Update in Owner
              <ArrowRight className="w-3.5 h-3.5 shrink-0" />
            </button>
          )}

          <button
            type="button"
            onClick={onBackToMenu}
            className="h-9 px-3 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            Back to Menu
          </button>
        </div>
      </div>
    </div>
  );
}

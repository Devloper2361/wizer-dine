'use client';

import React, { useMemo, useState } from 'react';
import {
  ClipboardList,
  ArrowRight,
  Ban,
  CheckCircle2,
  AlertCircle,
  QrCode,
  Banknote,
  Bell,
  BellOff,
  Printer,
  ReceiptText,
  MessageCircle,
  Star,
  Check,
} from 'lucide-react';
import {
  ORDER_NEXT_ACTION,
  ORDER_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
  buildWhatsAppCustomerUpdateUrl,
  formatINR,
  formatOrderDate,
  formatOrderTime,
  formatOrderType,
} from '@/src/lib/billing';
import { formatCustomizationSummary } from '@/src/lib/growth';
import { playOrderNotificationChime } from '@/src/lib/supabase';
import { FoodTypeBadge } from '@/src/components/shared/FoodIndicators';
import { KotPrintModal } from '@/src/components/owner/KotPrintModal';
import { ThermalBillModal } from '@/src/components/owner/ThermalBillModal';
import { WhatsAppEBillButton } from '@/src/components/owner/WhatsAppEBillButton';
import type { Order, OrderStatus, PaymentStatus, Restaurant } from '@/src/types';

interface LiveOrdersProps {
  restaurant: Restaurant;
  orders: Order[];
  cloudMode?: boolean;
  soundEnabled?: boolean;
  onToggleSound?: () => void;
  onUpdateOrderStatus: (orderId: string, status: OrderStatus) => void;
  onUpdateOrderPaymentStatus: (orderId: string, paymentStatus: PaymentStatus) => void;
  onMarkEBillSent?: (orderId: string, customerPhone?: string) => void;
}

const STATUS_BADGE_CLASSES: Record<OrderStatus, string> = {
  pending: 'border-amber-200/80 bg-amber-50 text-amber-800',
  accepted: 'border-sky-200/80 bg-sky-50 text-sky-800',
  preparing: 'border-orange-200/80 bg-orange-50 text-orange-800',
  ready: 'border-emerald-200/80 bg-emerald-50 text-emerald-800',
  delivered: 'border-zinc-200/80 bg-zinc-100 text-zinc-700',
  cancelled: 'border-rose-200/80 bg-rose-50 text-rose-700',
};

const PAYMENT_BADGE_CLASSES: Record<PaymentStatus, string> = {
  pending_verification: 'border-amber-300/80 bg-amber-50 text-amber-900',
  paid: 'border-emerald-200/80 bg-emerald-50 text-emerald-800',
  unpaid: 'border-zinc-200/80 bg-zinc-100 text-zinc-600',
};

type FilterKey = 'all' | 'verify_payment' | 'pending' | 'active' | 'completed';

export function LiveOrders({
  restaurant,
  orders,
  cloudMode = false,
  soundEnabled = true,
  onToggleSound,
  onUpdateOrderStatus,
  onUpdateOrderPaymentStatus,
  onMarkEBillSent,
}: LiveOrdersProps) {
  const [filter, setFilter] = useState<FilterKey>('all');
  const [kotOrder, setKotOrder] = useState<Order | null>(null);
  const [billOrder, setBillOrder] = useState<Order | null>(null);

  const counts = useMemo(() => {
    const verifyPayment = orders.filter(
      (o) => o.paymentStatus === 'pending_verification' && o.status !== 'cancelled'
    ).length;
    const pending = orders.filter((o) => o.status === 'pending').length;
    const active = orders.filter((o) =>
      ['accepted', 'preparing', 'ready'].includes(o.status)
    ).length;
    const completed = orders.filter((o) =>
      ['delivered', 'cancelled'].includes(o.status)
    ).length;
    return { all: orders.length, verifyPayment, pending, active, completed };
  }, [orders]);

  const filteredOrders = useMemo(() => {
    const sorted = [...orders].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
    switch (filter) {
      case 'verify_payment':
        return sorted.filter(
          (o) => o.paymentStatus === 'pending_verification' && o.status !== 'cancelled'
        );
      case 'pending':
        return sorted.filter((o) => o.status === 'pending');
      case 'active':
        return sorted.filter((o) =>
          ['accepted', 'preparing', 'ready'].includes(o.status)
        );
      case 'completed':
        return sorted.filter((o) =>
          ['delivered', 'cancelled'].includes(o.status)
        );
      default:
        return sorted;
    }
  }, [orders, filter]);

  const handleToggleSoundClick = () => {
    if (!onToggleSound) return;
    if (!soundEnabled) {
      // Unlock browser Web Audio and give immediate chime feedback when enabling alerts
      playOrderNotificationChime();
    }
    onToggleSound();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center justify-between sm:justify-start gap-3">
          <div>
            <h2 className="text-base font-bold text-zinc-900">
              Live Orders · {restaurant.name}
            </h2>
            <p className="text-xs text-zinc-500 mt-0.5">
              Strictly scoped to tenant <code className="font-mono text-zinc-700">{restaurant.id}</code>
              {cloudMode ? ' · Realtime updates active' : ''}
            </p>
          </div>
          {onToggleSound && (
            <button
              type="button"
              onClick={handleToggleSoundClick}
              aria-pressed={soundEnabled}
              data-testid="sound-alerts-toggle"
              className={`h-9 px-3.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-all duration-200 ${
                soundEnabled
                  ? 'border-emerald-200/80 bg-emerald-50 text-emerald-800 hover:bg-emerald-100/80'
                  : 'border-zinc-200/80 bg-white text-zinc-600 hover:bg-zinc-50'
              }`}
            >
              {soundEnabled ? (
                <Bell className="w-3.5 h-3.5" />
              ) : (
                <BellOff className="w-3.5 h-3.5" />
              )}
              Sound Alerts: {soundEnabled ? 'ON' : 'OFF'}
            </button>
          )}
        </div>

        <div
          className="flex items-center gap-1 p-1 bg-zinc-100/90 border border-zinc-200/60 rounded-xl self-start lg:self-auto overflow-x-auto max-w-full no-scrollbar"
          role="group"
          aria-label="Filter orders by status"
        >
          {(
            [
              { id: 'all', label: `All (${counts.all})` },
              { id: 'verify_payment', label: `Verify Payment (${counts.verifyPayment})` },
              { id: 'pending', label: `New (${counts.pending})` },
              { id: 'active', label: `In Kitchen (${counts.active})` },
              { id: 'completed', label: `Done (${counts.completed})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-all duration-150 tabular-nums ${
                filter === tab.id
                  ? 'bg-white text-zinc-900 font-semibold shadow-[0_1px_4px_rgba(0,0,0,0.06)]'
                  : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {filteredOrders.length === 0 ? (
        <div className="bg-white border border-zinc-200/70 shadow-[0_2px_12px_rgba(0,0,0,0.04)] rounded-2xl py-16 px-6 text-center">
          <div className="w-12 h-12 rounded-2xl bg-zinc-100 flex items-center justify-center mx-auto mb-3">
            <ClipboardList className="w-5 h-5 text-zinc-400" />
          </div>
          <p className="text-sm font-semibold text-zinc-900">
            {orders.length === 0 ? 'No orders yet' : 'No orders in this filter'}
          </p>
          <p className="text-xs text-zinc-500 mt-1 max-w-sm mx-auto leading-relaxed">
            {orders.length === 0
              ? `Place a test order from the ${restaurant.name} Customer Storefront to see it appear here immediately.`
              : 'Switch back to All to view every order for this restaurant.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {filteredOrders.map((order) => {
            const nextAction = ORDER_NEXT_ACTION[order.status];
            const canCancel = !['delivered', 'cancelled'].includes(order.status);
            const needsPaymentConfirm =
              order.paymentStatus !== 'paid' && order.status !== 'cancelled';
            const isHighlighted =
              order.status !== 'cancelled' &&
              (order.status === 'pending' ||
                order.paymentStatus === 'pending_verification');

            const whatsappCustomerUrl = buildWhatsAppCustomerUpdateUrl({
              customerPhone: order.customerPhone,
              customerName: order.customerName,
              orderId: order.id,
              restaurantName: restaurant.name,
              status: order.status,
              tableNumber: order.tableNumber,
            });

            return (
              <article
                key={order.id}
                data-testid={`order-card-${order.id}`}
                className={`bg-white border border-zinc-200/70 rounded-2xl shadow-[0_2px_12px_rgba(0,0,0,0.04)] hover:shadow-[0_6px_22px_rgba(0,0,0,0.06)] transition-all duration-200 flex flex-col overflow-hidden ${
                  isHighlighted ? 'border-l-4 border-l-amber-400' : ''
                }`}
              >
                {/* Header */}
                <div className="px-5 py-4 border-b border-zinc-100 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-sm font-bold text-zinc-900">
                        {order.id}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold ${
                          STATUS_BADGE_CLASSES[order.status]
                        }`}
                      >
                        {ORDER_STATUS_LABELS[order.status]}
                      </span>
                      <span
                        data-testid={`payment-badge-${order.id}`}
                        className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold inline-flex items-center gap-1 ${
                          PAYMENT_BADGE_CLASSES[order.paymentStatus]
                        }`}
                      >
                        {order.paymentStatus === 'pending_verification' ? (
                          <AlertCircle className="w-3 h-3" />
                        ) : order.paymentStatus === 'paid' ? (
                          <CheckCircle2 className="w-3 h-3" />
                        ) : null}
                        {PAYMENT_STATUS_LABELS[order.paymentStatus]}
                      </span>
                      {order.customerRating ? (
                        <span className="px-2 py-0.5 rounded-md border border-amber-200/80 bg-amber-50 text-amber-800 text-[11px] font-semibold inline-flex items-center gap-0.5 tabular-nums">
                          <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                          {order.customerRating}/5
                        </span>
                      ) : null}
                      {order.ebillSentAt ? (
                        <span
                          data-testid={`ebill-sent-badge-${order.id}`}
                          className="px-2 py-0.5 rounded-md border border-emerald-200/80 bg-emerald-50 text-emerald-700 text-[11px] font-semibold inline-flex items-center gap-1"
                        >
                          <Check className="w-3 h-3" />
                          e-Bill Sent
                        </span>
                      ) : null}
                    </div>
                    <div className="text-[11px] text-zinc-500 mt-1 flex items-center gap-1.5 flex-wrap">
                      <span className="font-medium text-zinc-700">
                        {formatOrderType(order.orderType)}
                      </span>
                      {order.orderType === 'dine_in' && order.tableNumber && (
                        <>
                          <span aria-hidden="true" className="text-zinc-300">·</span>
                          <span className="font-semibold text-zinc-800">
                            Table {order.tableNumber}
                          </span>
                        </>
                      )}
                      <span aria-hidden="true" className="text-zinc-300">·</span>
                      <span className="tabular-nums">
                        {formatOrderDate(order.createdAt)} {formatOrderTime(order.createdAt)}
                      </span>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-base font-bold text-zinc-900 tabular-nums">
                      {formatINR(order.grandTotal)}
                    </div>
                    <div className="text-[11px] text-zinc-500 tabular-nums">
                      {order.items.reduce((s, i) => s + i.qty, 0)} items
                    </div>
                  </div>
                </div>

                {/* Payment Verification Strip */}
                <div
                  className={`px-5 py-3 border-b border-zinc-100 flex flex-wrap items-center justify-between gap-2 text-xs ${
                    order.paymentStatus === 'pending_verification' &&
                    order.status !== 'cancelled'
                      ? 'bg-amber-50/75'
                      : 'bg-zinc-50/60'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0 flex-wrap">
                    {order.paymentMethod === 'upi_qr' ? (
                      <QrCode className="w-3.5 h-3.5 text-zinc-700 shrink-0" />
                    ) : (
                      <Banknote className="w-3.5 h-3.5 text-zinc-700 shrink-0" />
                    )}
                    <span className="font-semibold text-zinc-800">
                      {PAYMENT_METHOD_LABELS[order.paymentMethod]}
                    </span>
                    {order.upiRef && (
                      <>
                        <span aria-hidden="true" className="text-zinc-300">
                          ·
                        </span>
                        <span className="px-2 py-0.5 rounded bg-white border border-amber-200/80 font-mono text-[11px] font-semibold text-zinc-900">
                          Ref: {order.upiRef}
                        </span>
                      </>
                    )}
                  </div>

                  {needsPaymentConfirm && (
                    <button
                      type="button"
                      onClick={() => onUpdateOrderPaymentStatus(order.id, 'paid')}
                      data-testid={`confirm-payment-${order.id}`}
                      className="h-9 px-3 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 inline-flex items-center gap-1.5 whitespace-nowrap transition-colors shadow-xs"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Confirm Payment Received
                    </button>
                  )}
                </div>

                {/* Customer Info + KOT, Bill & WhatsApp Quick Actions */}
                <div className="px-5 py-3 border-b border-zinc-100 flex flex-col gap-2.5 text-xs">
                  <div className="min-w-0">
                    <div className="font-semibold text-zinc-900">
                      {order.customerName}{' '}
                      {order.customerPhone ? (
                        <span className="text-zinc-500 font-normal font-mono tabular-nums">
                          · {order.customerPhone}
                        </span>
                      ) : null}
                    </div>
                    {order.orderType === 'delivery' && order.deliveryAddress && (
                      <p className="text-zinc-500 mt-0.5 line-clamp-1">
                        {order.deliveryAddress}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => setKotOrder(order)}
                      data-testid={`print-kot-${order.id}`}
                      aria-label={`Print KOT for order ${order.id}`}
                      className="h-9 px-2.5 rounded-xl border border-zinc-200/80 bg-white text-xs font-medium text-zinc-700 hover:bg-zinc-50 inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      Print KOT
                    </button>
                    <button
                      type="button"
                      onClick={() => setBillOrder(order)}
                      data-testid={`print-bill-${order.id}`}
                      aria-label={`Print bill for order ${order.id}`}
                      className="h-9 px-2.5 rounded-xl border border-zinc-900/15 bg-zinc-900 text-xs font-semibold text-white hover:bg-zinc-800 inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                    >
                      <ReceiptText className="w-3.5 h-3.5" />
                      Print Bill
                    </button>
                    <WhatsAppEBillButton
                      order={order}
                      restaurant={restaurant}
                      label="Send e-Bill"
                      onMarkEBillSent={onMarkEBillSent}
                      testId={`send-ebill-${order.id}`}
                      className="px-2.5"
                    />
                    <a
                      href={whatsappCustomerUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-testid={`whatsapp-customer-${order.id}`}
                      aria-label={`Message ${order.customerName} on WhatsApp`}
                      className="h-9 px-2.5 rounded-xl border border-emerald-200/80 bg-emerald-50 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      Status
                    </a>
                  </div>
                </div>

                {/* Items */}
                <div className="px-5 py-4 space-y-2.5 flex-1">
                  {order.items.map((item, idx) => {
                    const custom = formatCustomizationSummary(item);
                    return (
                      <div
                        key={`${order.id}-${item.menuItemId}-${idx}`}
                        className="flex items-start justify-between gap-2 text-xs"
                      >
                        <div className="flex items-start gap-2 min-w-0">
                          <div className="mt-1">
                            <FoodTypeBadge isVeg={item.isVeg ?? true} size="sm" />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-baseline gap-1.5 min-w-0">
                              <span className="font-semibold text-zinc-500 tabular-nums shrink-0">
                                {item.qty}×
                              </span>
                              <span className="text-zinc-800 font-medium truncate">
                                {item.name}
                              </span>
                            </div>
                            {custom && (
                              <p className="text-[11px] text-zinc-500 leading-snug mt-0.5">
                                {custom}
                              </p>
                            )}
                          </div>
                        </div>
                        <span className="font-medium text-zinc-700 tabular-nums shrink-0">
                          {formatINR(item.price * item.qty)}
                        </span>
                      </div>
                    );
                  })}
                  <div className="pt-2.5 mt-2.5 border-t border-dashed border-zinc-200 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-zinc-500 tabular-nums">
                    <span>Sub {formatINR(order.subtotal)}</span>
                    {order.discountAmount && order.discountAmount > 0 ? (
                      <>
                        <span className="text-zinc-300">·</span>
                        <span className="text-emerald-700 font-medium">
                          {order.couponCode ? `${order.couponCode} ` : 'Disc '}-{formatINR(order.discountAmount)}
                        </span>
                      </>
                    ) : null}
                    <span className="text-zinc-300">·</span>
                    <span>Pkg {formatINR(order.packagingFee)}</span>
                    <span className="text-zinc-300">·</span>
                    <span>Del {formatINR(order.deliveryFee)}</span>
                    <span className="text-zinc-300">·</span>
                    <span>GST {formatINR(order.gstAmount)}</span>
                    {order.loyaltyRedeemed && order.loyaltyRedeemed > 0 ? (
                      <>
                        <span className="text-zinc-300">·</span>
                        <span className="text-emerald-700 font-medium">
                          Loyalty -{formatINR(order.loyaltyRedeemed)}
                        </span>
                      </>
                    ) : null}
                  </div>
                </div>

                {/* Tablet-friendly Status Actions */}
                <div className="px-5 py-3.5 border-t border-zinc-100 flex items-center justify-between gap-2 bg-zinc-50/40">
                  {canCancel ? (
                    <button
                      type="button"
                      onClick={() => onUpdateOrderStatus(order.id, 'cancelled')}
                      className="h-9 px-3 rounded-xl border border-zinc-200/80 bg-white text-xs font-medium text-zinc-600 hover:text-rose-700 hover:border-rose-200 hover:bg-rose-50 inline-flex items-center gap-1.5 transition-colors"
                    >
                      <Ban className="w-3.5 h-3.5" />
                      Cancel
                    </button>
                  ) : (
                    <span className="text-xs font-medium text-zinc-400">Order closed</span>
                  )}

                  {nextAction ? (
                    <button
                      type="button"
                      onClick={() => onUpdateOrderStatus(order.id, nextAction.next)}
                      data-testid={`advance-status-${order.id}`}
                      className="h-9 px-4 rounded-xl bg-zinc-900 text-white text-xs font-semibold hover:bg-zinc-800 inline-flex items-center gap-1.5 whitespace-nowrap shadow-xs transition-all duration-150"
                    >
                      {nextAction.label}
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  ) : (
                    <span className="text-xs font-semibold text-zinc-500">
                      {ORDER_STATUS_LABELS[order.status]}
                    </span>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* 80mm Thermal KOT Print Preview Modal */}
      <KotPrintModal
        order={kotOrder}
        restaurant={restaurant}
        onClose={() => setKotOrder(null)}
      />

      {/* 80mm/58mm Thermal Customer GST Bill Print Preview Modal */}
      <ThermalBillModal
        order={
          billOrder ? orders.find((o) => o.id === billOrder.id) ?? billOrder : null
        }
        restaurant={restaurant}
        onMarkEBillSent={onMarkEBillSent}
        onClose={() => setBillOrder(null)}
      />
    </div>
  );
}

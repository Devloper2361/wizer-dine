'use client';

import React, { useMemo, useState } from 'react';
import {
  Users,
  Search,
  Download,
  MessageCircle,
  Star,
  Gift,
  ShoppingBag,
  IndianRupee,
  MessageSquareWarning,
  Heart,
} from 'lucide-react';
import { formatINR, formatOrderDate, formatOrderTime } from '@/src/lib/billing';
import { buildCustomersCsv } from '@/src/lib/csv';
import { countFavoritesByPhoneForRestaurant } from '@/src/lib/customerQuickReorder';
import {
  buildCustomerCrmList,
  buildWhatsAppOfferUrl,
  formatCouponLabel,
} from '@/src/lib/growth';
import type {
  Coupon,
  CustomerFavorite,
  CustomerFeedback,
  Order,
  Restaurant,
} from '@/src/types';

interface CrmTabProps {
  restaurant: Restaurant;
  orders: Order[];
  coupons: Coupon[];
  feedback: CustomerFeedback[];
  customerQuickReorderEnabled?: boolean;
  customerFavorites?: CustomerFavorite[];
}

export function CrmTab({
  restaurant,
  orders,
  coupons,
  feedback,
  customerQuickReorderEnabled = true,
  customerFavorites = [],
}: CrmTabProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const activeCoupons = useMemo(
    () => coupons.filter((c) => c.isActive),
    [coupons]
  );
  const [selectedCouponId, setSelectedCouponId] = useState<string>(
    activeCoupons[0]?.id || ''
  );

  const loyaltyPct =
    restaurant.loyaltyEnabled === false ? 0 : restaurant.loyaltyPercent ?? 5;

  const customers = useMemo(
    () => buildCustomerCrmList(orders, restaurant.id, loyaltyPct),
    [orders, restaurant.id, loyaltyPct]
  );

  const favoriteCountsByPhone = useMemo(
    () =>
      customerQuickReorderEnabled
        ? countFavoritesByPhoneForRestaurant(customerFavorites, restaurant.id)
        : {},
    [customerFavorites, restaurant.id, customerQuickReorderEnabled]
  );

  const filteredCustomers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.lastOrderItems.some((item) => item.name.toLowerCase().includes(q))
    );
  }, [customers, searchQuery]);

  const totals = useMemo(() => {
    const totalRevenue = customers.reduce((s, c) => s + c.totalSpent, 0);
    const totalLoyaltyBalance = customers.reduce((s, c) => s + c.loyaltyBalance, 0);
    const repeatCustomers = customers.filter((c) => c.totalOrders >= 2).length;
    return {
      totalCustomers: customers.length,
      repeatCustomers,
      totalRevenue,
      totalLoyaltyBalance,
    };
  }, [customers]);

  const selectedCoupon = useMemo(
    () => activeCoupons.find((c) => c.id === selectedCouponId) || activeCoupons[0] || null,
    [activeCoupons, selectedCouponId]
  );

  const sortedFeedback = useMemo(
    () =>
      [...feedback].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      ),
    [feedback]
  );

  const handleExportCsv = () => {
    const csv = buildCustomersCsv(filteredCustomers, restaurant.name);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${restaurant.slug}-customers.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const storefrontUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/r/${restaurant.slug}`
      : undefined;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-zinc-900">
            Customers (CRM) · {restaurant.name}
          </h2>
          <p className="text-xs text-zinc-500 mt-0.5">
            Track repeat diners, loyalty wallet balances ({loyaltyPct}% earn rate), and private
            feedback scoped to <code className="font-mono text-zinc-700">{restaurant.id}</code>.
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          disabled={filteredCustomers.length === 0}
          data-testid="export-customers-csv-button"
          className="h-10 px-4 rounded-xl border border-zinc-200/80 bg-white text-zinc-800 text-xs font-semibold hover:bg-zinc-50 disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center justify-center gap-1.5 whitespace-nowrap self-start sm:self-auto transition-colors"
        >
          <Download className="w-3.5 h-3.5" />
          Export CSV
        </button>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-zinc-200/70 rounded-2xl p-5 shadow-[0_2px_12px_rgba(0,0,0,0.04)]">
          <div className="flex items-center gap-2 text-xs font-medium text-zinc-500">
            <Users className="w-3.5 h-3.5" />
            Total Customers
          </div>
          <div className="text-2xl font-bold text-zinc-900 tabular-nums mt-2">
            {totals.totalCustomers}
          </div>
        </div>
        <div className="bg-white border border-zinc-200/70 rounded-2xl p-5 shadow-[0_2px_12px_rgba(0,0,0,0.04)]">
          <div className="flex items-center gap-2 text-xs font-medium text-zinc-500">
            <ShoppingBag className="w-3.5 h-3.5" />
            Repeat Diners
          </div>
          <div className="text-2xl font-bold text-zinc-900 tabular-nums mt-2">
            {totals.repeatCustomers}
          </div>
        </div>
        <div className="bg-white border border-zinc-200/70 rounded-2xl p-5 shadow-[0_2px_12px_rgba(0,0,0,0.04)]">
          <div className="flex items-center gap-2 text-xs font-medium text-zinc-500">
            <IndianRupee className="w-3.5 h-3.5" />
            Customer LTV
          </div>
          <div className="text-2xl font-bold text-zinc-900 tabular-nums mt-2">
            {formatINR(totals.totalRevenue)}
          </div>
        </div>
        <div className="bg-white border border-zinc-200/70 rounded-2xl p-5 shadow-[0_2px_12px_rgba(0,0,0,0.04)]">
          <div className="flex items-center gap-2 text-xs font-medium text-zinc-500">
            <Gift className="w-3.5 h-3.5" />
            Active Loyalty Float
          </div>
          <div className="text-2xl font-bold text-zinc-900 tabular-nums mt-2">
            {formatINR(totals.totalLoyaltyBalance)}
          </div>
        </div>
      </div>

      {/* Customer Directory Table */}
      <section className="bg-white border border-zinc-200/70 rounded-2xl shadow-[0_2px_12px_rgba(0,0,0,0.04)] overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative w-full sm:max-w-xs">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search name, phone, or dish..."
              aria-label="Search customers"
              className="w-full h-9 pl-10 pr-3 rounded-xl border border-zinc-200/80 bg-zinc-50/70 text-xs text-zinc-900 placeholder:text-zinc-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-zinc-900/10"
            />
          </div>

          {activeCoupons.length > 0 && (
            <div className="flex items-center gap-2 text-xs">
              <label htmlFor="crm-offer-coupon" className="text-zinc-500 whitespace-nowrap">
                WhatsApp Offer:
              </label>
              <select
                id="crm-offer-coupon"
                value={selectedCoupon?.id || ''}
                onChange={(e) => setSelectedCouponId(e.target.value)}
                className="h-9 px-3 rounded-xl border border-zinc-200/80 bg-white text-xs font-mono text-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900/10"
              >
                {activeCoupons.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} ({formatCouponLabel(c)})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {filteredCustomers.length === 0 ? (
          <div className="py-14 px-6 text-center">
            <Users className="w-8 h-8 text-zinc-300 mx-auto mb-2.5" />
            <p className="text-sm font-semibold text-zinc-900">
              {customers.length === 0 ? 'No customers yet' : 'No matching customers'}
            </p>
            <p className="text-xs text-zinc-500 mt-1 max-w-sm mx-auto">
              {customers.length === 0
                ? 'Customer profiles and loyalty balances are created automatically as orders come in.'
                : 'Try searching by a different name or phone number.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-zinc-100 bg-zinc-50/60 text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
                  <th className="px-5 py-3">Customer</th>
                  <th className="px-4 py-3 text-right">Orders</th>
                  <th className="px-4 py-3 text-right">Total Spent</th>
                  <th className="px-4 py-3 text-right">Loyalty Balance</th>
                  <th className="px-4 py-3">Last Order</th>
                  <th className="px-5 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 text-xs">
                {filteredCustomers.map((customer) => {
                  const offerUrl = buildWhatsAppOfferUrl({
                    customerPhone: customer.phone,
                    customerName: customer.name,
                    restaurantName: restaurant.name,
                    coupon: selectedCoupon,
                    storefrontUrl,
                  });
                  return (
                    <tr
                      key={customer.phoneKey}
                      data-testid={`crm-customer-${customer.phoneKey}`}
                      className="hover:bg-zinc-50/70 transition-colors"
                    >
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-semibold text-zinc-900">{customer.name}</span>
                          {customerQuickReorderEnabled &&
                            (favoriteCountsByPhone[customer.phoneKey] ?? 0) > 0 && (
                              <span
                                data-testid={`crm-fav-count-${customer.phoneKey}`}
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-rose-50 border border-rose-200/80 text-rose-700 text-[10px] font-semibold tabular-nums"
                                title="Saved favourite dishes"
                              >
                                <Heart className="w-2.5 h-2.5 fill-rose-500 text-rose-500" />
                                {favoriteCountsByPhone[customer.phoneKey]} saved
                              </span>
                            )}
                        </div>
                        <div className="font-mono text-[11px] text-zinc-500 tabular-nums mt-0.5">
                          {customer.phone}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-right font-semibold text-zinc-900 tabular-nums">
                        {customer.totalOrders}
                      </td>
                      <td className="px-4 py-3.5 text-right font-bold text-zinc-900 tabular-nums">
                        {formatINR(customer.totalSpent)}
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200/80 text-emerald-800 font-semibold tabular-nums">
                          {formatINR(customer.loyaltyBalance)}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 max-w-[240px]">
                        <div className="text-zinc-800 font-medium tabular-nums">
                          {formatOrderDate(customer.lastOrderDate)}{' '}
                          <span className="text-zinc-400">·</span>{' '}
                          <span className="font-mono text-[11px] text-zinc-500">
                            {customer.lastOrderId}
                          </span>
                        </div>
                        <div className="text-[11px] text-zinc-500 truncate mt-0.5">
                          {customer.lastOrderItems
                            .map((i) => `${i.qty}× ${i.name}`)
                            .join(', ')}
                        </div>
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <a
                          href={offerUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          data-testid={`crm-whatsapp-${customer.phoneKey}`}
                          className="h-8 px-3 rounded-lg border border-emerald-200/80 bg-emerald-50 text-emerald-800 font-semibold inline-flex items-center gap-1.5 hover:bg-emerald-100 whitespace-nowrap transition-colors"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          Send Offer on WhatsApp
                        </a>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Private Customer Feedback (1–3 Star Ratings) */}
      <section className="bg-white border border-zinc-200/70 rounded-2xl shadow-[0_2px_12px_rgba(0,0,0,0.04)] overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-100 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <MessageSquareWarning className="w-4 h-4 text-amber-600" />
            <h3 className="text-sm font-bold text-zinc-900">
              Private Customer Feedback (1–3 Stars)
            </h3>
          </div>
          <span className="text-xs font-semibold text-zinc-500 tabular-nums">
            {sortedFeedback.length} {sortedFeedback.length === 1 ? 'note' : 'notes'}
          </span>
        </div>

        {sortedFeedback.length === 0 ? (
          <div className="py-10 px-6 text-center text-xs text-zinc-500">
            No private low-rating feedback received yet. Happy diners (4–5 stars) are directed to
            your Google Review page.
          </div>
        ) : (
          <div className="divide-y divide-zinc-100">
            {sortedFeedback.map((entry) => (
              <div
                key={entry.id}
                data-testid={`feedback-row-${entry.orderId}`}
                className="px-5 py-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-bold text-zinc-900">{entry.customerName}</span>
                    <span className="font-mono text-[11px] text-zinc-500">
                      {entry.orderId}
                    </span>
                    <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200/80 text-amber-800 text-[11px] font-semibold tabular-nums">
                      <Star className="w-3 h-3 fill-amber-500 text-amber-500" />
                      {entry.rating}/5
                    </span>
                  </div>
                  <p className="text-xs text-zinc-700 leading-relaxed">
                    {entry.comment || 'No written comment provided.'}
                  </p>
                  <div className="text-[11px] text-zinc-400 tabular-nums">
                    {formatOrderDate(entry.createdAt)} {formatOrderTime(entry.createdAt)} ·{' '}
                    <span className="font-mono">{entry.customerPhone}</span>
                  </div>
                </div>

                <a
                  href={buildWhatsAppOfferUrl({
                    customerPhone: entry.customerPhone,
                    customerName: entry.customerName,
                    restaurantName: restaurant.name,
                    coupon: selectedCoupon,
                    storefrontUrl,
                  })}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="h-8 px-3 rounded-lg border border-zinc-200/80 bg-white text-xs font-semibold text-zinc-700 hover:bg-zinc-50 inline-flex items-center gap-1.5 whitespace-nowrap self-start shrink-0 transition-colors"
                >
                  <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
                  Follow Up
                </a>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

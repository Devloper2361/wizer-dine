'use client';

import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import {
  IndianRupee,
  ShoppingBag,
  QrCode,
  Banknote,
  Download,
  Trophy,
  BarChart3,
  TrendingUp,
  PieChart as PieChartIcon,
} from 'lucide-react';
import {
  computeSalesAnalytics,
  type AnalyticsDateRange,
} from '@/src/lib/analytics';
import { buildOrdersCsv } from '@/src/lib/csv';
import { formatINR } from '@/src/lib/billing';
import { FoodTypeBadge } from '@/src/components/shared/FoodIndicators';
import type { Order, Restaurant } from '@/src/types';

interface AnalyticsTabProps {
  restaurant: Restaurant;
  orders: Order[];
}

const DATE_RANGES: { id: AnalyticsDateRange; label: string }[] = [
  { id: 'today', label: 'Today' },
  { id: '7d', label: 'Last 7 Days' },
  { id: 'all', label: 'All Time' },
];

function formatCompactINR(value: number): string {
  if (value >= 1000) {
    const k = value / 1000;
    return `₹${Number.isInteger(k) ? k : k.toFixed(1)}k`;
  }
  return `₹${Math.round(value)}`;
}

export function AnalyticsTab({ restaurant, orders }: AnalyticsTabProps) {
  const [range, setRange] = useState<AnalyticsDateRange>('today');

  const summary = useMemo(
    () => computeSalesAnalytics(orders, range),
    [orders, range]
  );

  const upiTotal = summary.upiVerifiedTotal + summary.upiPendingTotal;
  const upiVerifiedPct =
    upiTotal > 0 ? Math.round((summary.upiVerifiedTotal / upiTotal) * 100) : 0;

  const activePaymentSlices = useMemo(
    () => summary.paymentSplit.filter((s) => s.value > 0),
    [summary.paymentSplit]
  );

  const gradientId = useMemo(
    () => `revGrad-${restaurant.id.replace(/[^a-zA-Z0-9]/g, '') || 'store'}`,
    [restaurant.id]
  );

  const maxDishRevenue =
    summary.topSellingDishes[0]?.revenue && summary.topSellingDishes[0].revenue > 0
      ? summary.topSellingDishes[0].revenue
      : 1;

  const handleExportCsv = () => {
    const csv = buildOrdersCsv(summary.filteredOrders, restaurant.name);
    const dateStamp = new Date().toISOString().slice(0, 10);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${restaurant.slug || 'store'}-orders-${range}-${dateStamp}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6" data-testid="analytics-tab-panel">
      {/* Header & Controls */}
      <div className="bg-white border border-zinc-200/80 shadow-sm rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-base font-bold text-zinc-900 truncate">
            Daily Sales &amp; Payment Reconciliation
          </h2>
          <p className="text-xs text-zinc-500 mt-0.5">
            Strictly scoped to <code className="font-mono text-zinc-700">{restaurant.id}</code> · Cancelled orders excluded from revenue totals
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <div
            role="group"
            aria-label="Analytics date range"
            className="inline-flex items-center p-1 rounded-xl bg-zinc-100/90 border border-zinc-200/60"
          >
            {DATE_RANGES.map((opt) => {
              const active = range === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setRange(opt.id)}
                  data-testid={`analytics-range-${opt.id}`}
                  aria-pressed={active}
                  className={`h-8 px-3 rounded-lg text-xs font-semibold transition-all duration-150 whitespace-nowrap ${
                    active
                      ? 'bg-white text-zinc-900 shadow-sm'
                      : 'text-zinc-600 hover:text-zinc-900'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={summary.filteredOrders.length === 0}
            data-testid="export-orders-csv-button"
            className="h-10 px-4 rounded-xl bg-[#0F1115] text-white text-xs font-semibold hover:bg-zinc-800 disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center gap-1.5 whitespace-nowrap shadow-sm transition-all duration-200"
          >
            <Download className="w-3.5 h-3.5" />
            Export Orders CSV
          </button>
        </div>
      </div>

      {/* 4 KPI Cards in ₹ */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 sm:gap-5">
        {/* 1. Total Revenue */}
        <div
          data-testid="kpi-total-revenue"
          className="bg-white border border-zinc-200/80 shadow-sm hover:shadow-md transition-all duration-200 rounded-2xl p-6 flex flex-col justify-between gap-4"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-zinc-500">
              Total Revenue
            </span>
            <span className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200/70 text-emerald-700 flex items-center justify-center shrink-0">
              <IndianRupee className="w-4 h-4" />
            </span>
          </div>
          <div>
            <div className="text-2xl font-bold tracking-tight tabular-nums text-zinc-900">
              {formatINR(summary.totalRevenue)}
            </div>
            <p className="text-[11px] text-zinc-500 mt-1.5 tabular-nums">
              Includes {formatINR(summary.gstCollectedTotal)} GST collected
            </p>
          </div>
        </div>

        {/* 2. Total Orders & AOV */}
        <div
          data-testid="kpi-orders-aov"
          className="bg-white border border-zinc-200/80 shadow-sm hover:shadow-md transition-all duration-200 rounded-2xl p-6 flex flex-col justify-between gap-4"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-zinc-500">
              Total Orders &amp; AOV
            </span>
            <span className="w-9 h-9 rounded-xl bg-zinc-100 border border-zinc-200/70 text-zinc-700 flex items-center justify-center shrink-0">
              <ShoppingBag className="w-4 h-4" />
            </span>
          </div>
          <div>
            <div className="text-2xl font-bold tracking-tight tabular-nums text-zinc-900">
              {summary.totalOrders}
              <span className="text-sm font-medium text-zinc-500 ml-2">
                orders
              </span>
            </div>
            <p className="text-[11px] text-zinc-500 mt-1.5 tabular-nums">
              Avg order value:{' '}
              <strong className="font-semibold text-zinc-800">
                {formatINR(summary.avgOrderValue)}
              </strong>
              {summary.cancelledCount > 0 && (
                <span className="text-rose-600 ml-1.5">
                  · {summary.cancelledCount} cancelled
                </span>
              )}
            </p>
          </div>
        </div>

        {/* 3. UPI Verified vs Pending Verification */}
        <div
          data-testid="kpi-upi-reconciliation"
          className="bg-white border border-zinc-200/80 shadow-sm hover:shadow-md transition-all duration-200 rounded-2xl p-6 flex flex-col justify-between gap-4"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-zinc-500">
              UPI Verified vs Pending
            </span>
            <span className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200/70 text-amber-700 flex items-center justify-center shrink-0">
              <QrCode className="w-4 h-4" />
            </span>
          </div>
          <div className="space-y-2.5">
            <div className="flex items-baseline justify-between gap-2 tabular-nums">
              <div>
                <div className="text-[11px] text-emerald-700 font-medium">
                  Verified ({summary.upiVerifiedCount})
                </div>
                <div className="text-lg font-bold text-emerald-800">
                  {formatINR(summary.upiVerifiedTotal)}
                </div>
              </div>
              <div className="text-right">
                <div className="text-[11px] text-amber-700 font-medium">
                  Pending ({summary.upiPendingCount})
                </div>
                <div className="text-lg font-bold text-amber-800">
                  {formatINR(summary.upiPendingTotal)}
                </div>
              </div>
            </div>
            <div
              className="h-1.5 w-full rounded-full bg-amber-100 overflow-hidden"
              aria-hidden="true"
            >
              <div
                className="h-full bg-emerald-500 rounded-full transition-all duration-300"
                style={{ width: `${upiTotal > 0 ? upiVerifiedPct : 0}%` }}
              />
            </div>
          </div>
        </div>

        {/* 4. Counter / Cash Total */}
        <div
          data-testid="kpi-counter-cash"
          className="bg-white border border-zinc-200/80 shadow-sm hover:shadow-md transition-all duration-200 rounded-2xl p-6 flex flex-col justify-between gap-4"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-zinc-500">
              Counter / Cash Total
            </span>
            <span className="w-9 h-9 rounded-xl bg-zinc-100 border border-zinc-200/70 text-zinc-700 flex items-center justify-center shrink-0">
              <Banknote className="w-4 h-4" />
            </span>
          </div>
          <div>
            <div className="text-2xl font-bold tracking-tight tabular-nums text-zinc-900">
              {formatINR(summary.counterCashTotal)}
            </div>
            <p className="text-[11px] text-zinc-500 mt-1.5 tabular-nums">
              Paid {formatINR(summary.counterCashPaidTotal)} · Unpaid{' '}
              {formatINR(summary.counterCashUnpaidTotal)}
            </p>
          </div>
        </div>
      </div>

      {/* Visual Analytics Charts: Revenue Trend Area + Payment Split Donut */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Revenue Trend Area Chart */}
        <section
          data-testid="revenue-trend-chart-card"
          className="lg:col-span-7 bg-white border border-zinc-200/80 shadow-sm rounded-2xl p-5 sm:p-6 flex flex-col"
        >
          <div className="flex items-center justify-between gap-3 mb-5">
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                className="w-8 h-8 rounded-xl border border-zinc-200/80 bg-zinc-50 flex items-center justify-center shrink-0"
              >
                <TrendingUp
                  className="w-4 h-4"
                  style={{ color: restaurant.primaryColor }}
                />
              </span>
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-zinc-900 truncate">
                  Revenue Trend
                </h3>
                <p className="text-[11px] text-zinc-500 truncate">
                  {range === 'today'
                    ? 'Gross sales by time slot today'
                    : range === '7d'
                      ? 'Daily gross sales over the last 7 days'
                      : 'Chronological daily sales history'}
                </p>
              </div>
            </div>
            <span className="text-xs font-bold tabular-nums text-zinc-900 shrink-0">
              {formatINR(summary.totalRevenue)}
            </span>
          </div>

          {summary.totalOrders === 0 || summary.revenueTrend.length === 0 ? (
            <div className="h-[250px] flex flex-col items-center justify-center text-center rounded-xl bg-zinc-50/70 border border-dashed border-zinc-200 px-6">
              <TrendingUp className="w-6 h-6 text-zinc-300 mb-2" />
              <p className="text-xs font-semibold text-zinc-700">
                No revenue curve for this range
              </p>
              <p className="text-[11px] text-zinc-500 mt-0.5 max-w-xs">
                Switch to &ldquo;All Time&rdquo; or accept an order to see live revenue momentum.
              </p>
            </div>
          ) : (
            <div className="h-[260px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={summary.revenueTrend}
                  margin={{ top: 10, right: 12, left: -8, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                      <stop
                        offset="5%"
                        stopColor={restaurant.primaryColor}
                        stopOpacity={0.28}
                      />
                      <stop
                        offset="95%"
                        stopColor={restaurant.primaryColor}
                        stopOpacity={0.02}
                      />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    stroke="#E4E4E7"
                    strokeDasharray="3 3"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="label"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: '#71717A', fontSize: 11, fontWeight: 500 }}
                    dy={8}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={formatCompactINR}
                    tick={{ fill: '#71717A', fontSize: 11 }}
                    width={52}
                  />
                  <Tooltip
                    content={({ active, payload, label }) => {
                      if (!active || !payload || payload.length === 0) return null;
                      const pt = payload[0].payload as {
                        revenue: number;
                        orders: number;
                      };
                      return (
                        <div className="rounded-xl bg-[#0F1115] text-white px-3.5 py-2.5 shadow-xl border border-white/10 text-xs">
                          <div className="text-zinc-400 font-medium mb-1">
                            {label}
                          </div>
                          <div className="font-bold text-sm tabular-nums">
                            {formatINR(pt.revenue)}
                          </div>
                          <div className="text-[11px] text-zinc-300 tabular-nums mt-0.5">
                            {pt.orders} {pt.orders === 1 ? 'order' : 'orders'}
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="revenue"
                    stroke={restaurant.primaryColor}
                    strokeWidth={2.5}
                    fillOpacity={1}
                    fill={`url(#${gradientId})`}
                    isAnimationActive={false}
                    activeDot={{
                      r: 5,
                      fill: restaurant.primaryColor,
                      stroke: '#FFFFFF',
                      strokeWidth: 2,
                    }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        {/* Payment Split Donut Chart */}
        <section
          data-testid="payment-split-chart-card"
          className="lg:col-span-5 bg-white border border-zinc-200/80 shadow-sm rounded-2xl p-5 sm:p-6 flex flex-col"
        >
          <div className="flex items-center gap-2.5 mb-4">
            <span className="w-8 h-8 rounded-xl border border-zinc-200/80 bg-zinc-50 flex items-center justify-center shrink-0">
              <PieChartIcon className="w-4 h-4 text-zinc-700" />
            </span>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-zinc-900 truncate">
                Payment Split
              </h3>
              <p className="text-[11px] text-zinc-500 truncate">
                UPI Verified vs. Pending vs. Counter Cash
              </p>
            </div>
          </div>

          {summary.totalOrders === 0 || activePaymentSlices.length === 0 ? (
            <div className="h-[250px] flex flex-col items-center justify-center text-center rounded-xl bg-zinc-50/70 border border-dashed border-zinc-200 px-6">
              <PieChartIcon className="w-6 h-6 text-zinc-300 mb-2" />
              <p className="text-xs font-semibold text-zinc-700">
                No payment mix yet
              </p>
              <p className="text-[11px] text-zinc-500 mt-0.5 max-w-xs">
                UPI and counter cash settlements will break down automatically as orders come in.
              </p>
            </div>
          ) : (
            <div className="flex-1 flex flex-col justify-between gap-4">
              <div className="relative h-[190px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={activePaymentSlices}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={58}
                      outerRadius={82}
                      paddingAngle={activePaymentSlices.length > 1 ? 3 : 0}
                      cornerRadius={5}
                      stroke="none"
                      isAnimationActive={false}
                    >
                      {activePaymentSlices.map((slice) => (
                        <Cell key={slice.name} fill={slice.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      content={({ active, payload }) => {
                        if (!active || !payload || payload.length === 0) return null;
                        const slice = payload[0].payload as {
                          name: string;
                          value: number;
                          count: number;
                          color: string;
                        };
                        return (
                          <div className="rounded-xl bg-[#0F1115] text-white px-3 py-2 shadow-xl border border-white/10 text-xs">
                            <div className="flex items-center gap-1.5 font-medium text-zinc-300">
                              <span
                                className="w-2 h-2 rounded-full shrink-0"
                                style={{ backgroundColor: slice.color }}
                              />
                              {slice.name}
                            </div>
                            <div className="font-bold text-sm tabular-nums mt-0.5">
                              {formatINR(slice.value)}
                            </div>
                            <div className="text-[11px] text-zinc-400 tabular-nums">
                              {slice.count} {slice.count === 1 ? 'order' : 'orders'}
                            </div>
                          </div>
                        );
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>

                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span className="text-[10px] font-medium uppercase tracking-wider text-zinc-400">
                    Total
                  </span>
                  <span className="text-base font-bold text-zinc-900 tabular-nums mt-0.5">
                    {formatINR(summary.totalRevenue)}
                  </span>
                </div>
              </div>

              <div className="space-y-2 pt-3 border-t border-zinc-100">
                {summary.paymentSplit.map((slice) => {
                  const pct =
                    summary.totalRevenue > 0
                      ? Math.round((slice.value / summary.totalRevenue) * 100)
                      : 0;
                  return (
                    <div
                      key={slice.name}
                      className="flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: slice.color }}
                        />
                        <span className="font-medium text-zinc-700 truncate">
                          {slice.name}
                        </span>
                        <span className="text-[11px] text-zinc-400 tabular-nums">
                          ({slice.count})
                        </span>
                      </div>
                      <div className="flex items-center gap-2.5 tabular-nums shrink-0">
                        <span className="text-[11px] text-zinc-400 w-8 text-right">
                          {pct}%
                        </span>
                        <span className="font-bold text-zinc-900 w-20 text-right">
                          {formatINR(slice.value)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Top Selling Dishes Leaderboard */}
      <div className="bg-white border border-zinc-200/80 shadow-sm rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-zinc-100 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-xl bg-amber-50 border border-amber-200/70 flex items-center justify-center shrink-0">
              <Trophy className="w-4 h-4 text-amber-600" />
            </span>
            <h3 className="text-sm font-bold text-zinc-900">
              Top Selling Dishes
            </h3>
          </div>
          <span className="text-xs font-medium text-zinc-500 tabular-nums">
            {summary.topSellingDishes.length}{' '}
            {summary.topSellingDishes.length === 1 ? 'dish' : 'dishes'} sold
          </span>
        </div>

        {summary.topSellingDishes.length === 0 ? (
          <div className="py-16 px-6 text-center">
            <div className="w-12 h-12 rounded-2xl bg-zinc-100 flex items-center justify-center mx-auto mb-3">
              <BarChart3 className="w-5 h-5 text-zinc-400" />
            </div>
            <p className="text-sm font-semibold text-zinc-900">
              No sales data in this period
            </p>
            <p className="text-xs text-zinc-500 mt-1 max-w-sm mx-auto leading-relaxed">
              Switch to &ldquo;All Time&rdquo; or place an order on the{' '}
              {restaurant.name} storefront to see live revenue and dish rankings.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table
              className="w-full text-left text-xs border-collapse"
              data-testid="top-selling-dishes-table"
            >
              <thead className="bg-zinc-50/70 border-b border-zinc-100 text-zinc-500 font-semibold">
                <tr>
                  <th className="px-6 py-3 w-16">Rank</th>
                  <th className="px-6 py-3">Dish</th>
                  <th className="px-6 py-3 text-right w-28">Units Sold</th>
                  <th className="px-6 py-3 w-48 hidden sm:table-cell">Share</th>
                  <th className="px-6 py-3 text-right w-32">Revenue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {summary.topSellingDishes.map((dish, idx) => {
                  const pct = Math.max(
                    6,
                    Math.round((dish.revenue / maxDishRevenue) * 100)
                  );
                  return (
                    <tr key={dish.key} className="hover:bg-zinc-50/60 transition-colors">
                      <td className="px-6 py-4 font-mono font-bold text-zinc-400 tabular-nums">
                        #{idx + 1}
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <FoodTypeBadge isVeg={dish.isVeg} size="sm" />
                          <span className="font-semibold text-zinc-900 truncate">
                            {dish.name}
                          </span>
                        </div>
                      </td>
                      <td className="px-6 py-4 text-right font-semibold tabular-nums text-zinc-700">
                        {dish.unitsSold}
                      </td>
                      <td className="px-6 py-4 hidden sm:table-cell">
                        <div className="h-2 w-full rounded-full bg-zinc-100 overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all duration-300"
                            style={{
                              width: `${pct}%`,
                              backgroundColor: restaurant.primaryColor,
                            }}
                          />
                        </div>
                      </td>
                      <td className="px-6 py-4 text-right font-bold tabular-nums text-zinc-900">
                        {formatINR(dish.revenue)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

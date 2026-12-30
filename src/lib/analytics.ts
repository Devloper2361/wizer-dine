import { roundCurrency } from './billing';
import type { Order } from '../types';

export type AnalyticsDateRange = 'today' | '7d' | 'all';

export interface TopSellingDish {
  key: string;
  name: string;
  isVeg: boolean;
  unitsSold: number;
  revenue: number;
}

export interface RevenueTrendPoint {
  label: string;
  revenue: number;
  orders: number;
}

export interface PaymentSplitSlice {
  name: string;
  value: number;
  count: number;
  color: string;
}

export interface SalesAnalyticsSummary {
  range: AnalyticsDateRange;
  filteredOrders: Order[];
  totalRevenue: number;
  totalOrders: number;
  cancelledCount: number;
  allOrdersCount: number;
  avgOrderValue: number;
  gstCollectedTotal: number;
  upiVerifiedTotal: number;
  upiVerifiedCount: number;
  upiPendingTotal: number;
  upiPendingCount: number;
  counterCashTotal: number;
  counterCashPaidTotal: number;
  counterCashUnpaidTotal: number;
  counterCashCount: number;
  topSellingDishes: TopSellingDish[];
  revenueTrend: RevenueTrendPoint[];
  paymentSplit: PaymentSplitSlice[];
}

function formatShortDay(date: Date): string {
  return date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
  });
}

function getLocalDayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function buildRevenueTrend(
  activeOrders: Order[],
  range: AnalyticsDateRange,
  now: Date
): RevenueTrendPoint[] {
  if (range === 'today') {
    const slotLabels = ['9 AM', '12 PM', '3 PM', '6 PM', '9 PM', 'Late'];
    const buckets: RevenueTrendPoint[] = slotLabels.map((label) => ({
      label,
      revenue: 0,
      orders: 0,
    }));

    for (const order of activeOrders) {
      const d = new Date(order.createdAt);
      if (Number.isNaN(d.getTime())) continue;
      const hour = d.getHours();
      let idx = 0;
      if (hour < 12) idx = 0;
      else if (hour < 15) idx = 1;
      else if (hour < 18) idx = 2;
      else if (hour < 21) idx = 3;
      else if (hour < 23) idx = 4;
      else idx = 5;

      buckets[idx].revenue = roundCurrency(buckets[idx].revenue + order.grandTotal);
      buckets[idx].orders += 1;
    }

    return buckets;
  }

  if (range === '7d') {
    const dayMap = new Map<string, RevenueTrendPoint>();
    const orderedKeys: string[] = [];

    for (let i = 6; i >= 0; i -= 1) {
      const dayDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      const key = getLocalDayKey(dayDate);
      orderedKeys.push(key);
      dayMap.set(key, {
        label: formatShortDay(dayDate),
        revenue: 0,
        orders: 0,
      });
    }

    for (const order of activeOrders) {
      const d = new Date(order.createdAt);
      if (Number.isNaN(d.getTime())) continue;
      const bucket = dayMap.get(getLocalDayKey(d));
      if (!bucket) continue;
      bucket.revenue = roundCurrency(bucket.revenue + order.grandTotal);
      bucket.orders += 1;
    }

    return orderedKeys.map((k) => dayMap.get(k)!);
  }

  // 'all' range: group active orders chronologically by local calendar day
  const byDay = new Map<string, RevenueTrendPoint>();
  for (const order of activeOrders) {
    const d = new Date(order.createdAt);
    if (Number.isNaN(d.getTime())) continue;
    const key = getLocalDayKey(d);
    const existing = byDay.get(key);
    if (existing) {
      existing.revenue = roundCurrency(existing.revenue + order.grandTotal);
      existing.orders += 1;
    } else {
      byDay.set(key, {
        label: formatShortDay(d),
        revenue: roundCurrency(order.grandTotal),
        orders: 1,
      });
    }
  }

  return Array.from(byDay.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, point]) => point);
}

export function filterOrdersByDateRange(
  orders: Order[],
  range: AnalyticsDateRange,
  now: Date = new Date()
): Order[] {
  if (range === 'all') return orders;

  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    0,
    0,
    0,
    0
  ).getTime();

  const threshold =
    range === 'today'
      ? startOfToday
      : startOfToday - 6 * 24 * 60 * 60 * 1000;

  return orders.filter((order) => {
    const ts = new Date(order.createdAt).getTime();
    if (Number.isNaN(ts)) return false;
    return ts >= threshold;
  });
}

export function computeSalesAnalytics(
  orders: Order[],
  range: AnalyticsDateRange,
  now: Date = new Date()
): SalesAnalyticsSummary {
  const filteredOrders = filterOrdersByDateRange(orders, range, now);
  const activeOrders = filteredOrders.filter((o) => o.status !== 'cancelled');
  const cancelledCount = filteredOrders.length - activeOrders.length;

  let totalRevenue = 0;
  let gstCollectedTotal = 0;
  let upiVerifiedTotal = 0;
  let upiVerifiedCount = 0;
  let upiPendingTotal = 0;
  let upiPendingCount = 0;
  let counterCashTotal = 0;
  let counterCashPaidTotal = 0;
  let counterCashUnpaidTotal = 0;
  let counterCashCount = 0;

  const dishMap = new Map<string, TopSellingDish>();

  for (const order of activeOrders) {
    totalRevenue += order.grandTotal;
    gstCollectedTotal += order.gstAmount;

    if (order.paymentMethod === 'upi_qr') {
      if (order.paymentStatus === 'paid') {
        upiVerifiedTotal += order.grandTotal;
        upiVerifiedCount += 1;
      } else {
        upiPendingTotal += order.grandTotal;
        upiPendingCount += 1;
      }
    } else {
      counterCashTotal += order.grandTotal;
      counterCashCount += 1;
      if (order.paymentStatus === 'paid') {
        counterCashPaidTotal += order.grandTotal;
      } else {
        counterCashUnpaidTotal += order.grandTotal;
      }
    }

    for (const item of order.items) {
      const key = item.menuItemId || item.name.trim().toLowerCase();
      const existing = dishMap.get(key);
      const lineRevenue = item.price * item.qty;
      if (existing) {
        existing.unitsSold += item.qty;
        existing.revenue = roundCurrency(existing.revenue + lineRevenue);
      } else {
        dishMap.set(key, {
          key,
          name: item.name,
          isVeg: item.isVeg ?? true,
          unitsSold: item.qty,
          revenue: roundCurrency(lineRevenue),
        });
      }
    }
  }

  const roundedRevenue = roundCurrency(totalRevenue);
  const roundedUpiVerified = roundCurrency(upiVerifiedTotal);
  const roundedUpiPending = roundCurrency(upiPendingTotal);
  const roundedCounterCash = roundCurrency(counterCashTotal);
  const totalOrders = activeOrders.length;
  const avgOrderValue =
    totalOrders > 0 ? roundCurrency(roundedRevenue / totalOrders) : 0;

  const topSellingDishes = Array.from(dishMap.values()).sort((a, b) => {
    if (b.revenue !== a.revenue) return b.revenue - a.revenue;
    return b.unitsSold - a.unitsSold;
  });

  const revenueTrend = buildRevenueTrend(activeOrders, range, now);
  const paymentSplit: PaymentSplitSlice[] = [
    {
      name: 'UPI Verified',
      value: roundedUpiVerified,
      count: upiVerifiedCount,
      color: '#10B981',
    },
    {
      name: 'UPI Pending',
      value: roundedUpiPending,
      count: upiPendingCount,
      color: '#F59E0B',
    },
    {
      name: 'Counter Cash',
      value: roundedCounterCash,
      count: counterCashCount,
      color: '#475569',
    },
  ];

  return {
    range,
    filteredOrders,
    totalRevenue: roundedRevenue,
    totalOrders,
    cancelledCount,
    allOrdersCount: filteredOrders.length,
    avgOrderValue,
    gstCollectedTotal: roundCurrency(gstCollectedTotal),
    upiVerifiedTotal: roundedUpiVerified,
    upiVerifiedCount,
    upiPendingTotal: roundedUpiPending,
    upiPendingCount,
    counterCashTotal: roundedCounterCash,
    counterCashPaidTotal: roundCurrency(counterCashPaidTotal),
    counterCashUnpaidTotal: roundCurrency(counterCashUnpaidTotal),
    counterCashCount,
    topSellingDishes,
    revenueTrend,
    paymentSplit,
  };
}

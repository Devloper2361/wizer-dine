import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { computeSalesAnalytics, filterOrdersByDateRange } from './analytics';
import type { Order } from '../types';

const makeOrder = (overrides: Partial<Order> & { id: string; createdAt: string }): Order => ({
  restaurantId: 'rest_test',
  customerName: 'Guest',
  customerPhone: '+91 98000 00000',
  orderType: 'delivery',
  items: [],
  subtotal: 0,
  deliveryFee: 0,
  packagingFee: 0,
  gstAmount: 0,
  grandTotal: 0,
  status: 'delivered',
  paymentMethod: 'upi_qr',
  paymentStatus: 'paid',
  ...overrides,
});

describe('Sales analytics & payment reconciliation', () => {
  const now = new Date('2026-12-28T15:00:00');
  const orders: Order[] = [
    makeOrder({
      id: 'ORD-1',
      createdAt: '2026-12-28T11:00:00', // today
      grandTotal: 525,
      gstAmount: 25,
      paymentMethod: 'upi_qr',
      paymentStatus: 'paid',
      items: [
        { menuItemId: 'm1', name: 'Biryani', price: 250, qty: 2, isVeg: false },
      ],
    }),
    makeOrder({
      id: 'ORD-2',
      createdAt: '2026-12-28T12:30:00', // today
      grandTotal: 315,
      gstAmount: 15,
      paymentMethod: 'upi_qr',
      paymentStatus: 'pending_verification',
      status: 'pending',
      items: [
        { menuItemId: 'm2', name: 'Paneer Curry', price: 300, qty: 1, isVeg: true },
      ],
    }),
    makeOrder({
      id: 'ORD-3',
      createdAt: '2026-12-28T13:00:00', // today cancelled — excluded from totals
      grandTotal: 999,
      gstAmount: 47.5,
      paymentMethod: 'upi_qr',
      paymentStatus: 'paid',
      status: 'cancelled',
      items: [
        { menuItemId: 'm1', name: 'Biryani', price: 250, qty: 3, isVeg: false },
      ],
    }),
    makeOrder({
      id: 'ORD-4',
      createdAt: '2026-12-25T19:00:00', // within 7 days
      grandTotal: 420,
      gstAmount: 20,
      paymentMethod: 'counter_cash',
      paymentStatus: 'paid',
      items: [
        { menuItemId: 'm1', name: 'Biryani', price: 250, qty: 1, isVeg: false },
        { menuItemId: 'm3', name: 'Naan', price: 75, qty: 2, isVeg: true },
      ],
    }),
    makeOrder({
      id: 'ORD-5',
      createdAt: '2026-12-01T19:00:00', // older than 7 days
      grandTotal: 210,
      gstAmount: 10,
      paymentMethod: 'counter_cash',
      paymentStatus: 'unpaid',
      status: 'accepted',
      items: [
        { menuItemId: 'm2', name: 'Paneer Curry', price: 200, qty: 1, isVeg: true },
      ],
    }),
  ];

  it('filters orders accurately by Today, Last 7 Days, and All Time', () => {
    assert.equal(filterOrdersByDateRange(orders, 'today', now).length, 3);
    assert.equal(filterOrdersByDateRange(orders, '7d', now).length, 4);
    assert.equal(filterOrdersByDateRange(orders, 'all', now).length, 5);
  });

  it('computes revenue, AOV, UPI reconciliation, cash totals, and excludes cancelled orders', () => {
    const today = computeSalesAnalytics(orders, 'today', now);
    assert.equal(today.totalOrders, 2);
    assert.equal(today.cancelledCount, 1);
    assert.equal(today.totalRevenue, 840);
    assert.equal(today.avgOrderValue, 420);
    assert.equal(today.gstCollectedTotal, 40);
    assert.equal(today.upiVerifiedTotal, 525);
    assert.equal(today.upiPendingTotal, 315);
    assert.equal(today.counterCashTotal, 0);

    const all = computeSalesAnalytics(orders, 'all', now);
    assert.equal(all.totalOrders, 4);
    assert.equal(all.totalRevenue, 1470);
    assert.equal(all.avgOrderValue, 367.5);
    assert.equal(all.counterCashTotal, 630);
    assert.equal(all.counterCashPaidTotal, 420);
    assert.equal(all.counterCashUnpaidTotal, 210);
    assert.equal(all.topSellingDishes[0].name, 'Biryani');
    assert.equal(all.topSellingDishes[0].unitsSold, 3);
    assert.equal(all.topSellingDishes[0].revenue, 750);
  });

  it('builds chronological revenue trend buckets and payment split slices', () => {
    const today = computeSalesAnalytics(orders, 'today', now);
    assert.equal(today.revenueTrend.length, 6);
    assert.equal(
      today.revenueTrend.reduce((sum, pt) => sum + pt.revenue, 0),
      today.totalRevenue
    );
    assert.equal(
      today.revenueTrend.reduce((sum, pt) => sum + pt.orders, 0),
      today.totalOrders
    );

    const last7 = computeSalesAnalytics(orders, '7d', now);
    assert.equal(last7.revenueTrend.length, 7);
    assert.equal(
      last7.revenueTrend.reduce((sum, pt) => sum + pt.revenue, 0),
      last7.totalRevenue
    );

    const all = computeSalesAnalytics(orders, 'all', now);
    assert.equal(all.revenueTrend.length, 3);
    assert.equal(
      all.revenueTrend.reduce((sum, pt) => sum + pt.revenue, 0),
      all.totalRevenue
    );

    assert.equal(all.paymentSplit.length, 3);
    assert.equal(
      all.paymentSplit.reduce((sum, slice) => sum + slice.value, 0),
      all.totalRevenue
    );
    assert.equal(
      all.paymentSplit.reduce((sum, slice) => sum + slice.count, 0),
      all.totalOrders
    );
  });

  it('handles empty orders cleanly without NaN', () => {
    const summary = computeSalesAnalytics([], 'today', now);
    assert.equal(summary.totalRevenue, 0);
    assert.equal(summary.avgOrderValue, 0);
    assert.deepEqual(summary.topSellingDishes, []);
    assert.equal(summary.revenueTrend.length, 6);
    assert.equal(
      summary.paymentSplit.reduce((sum, slice) => sum + slice.value, 0),
      0
    );
    const allEmpty = computeSalesAnalytics([], 'all', now);
    assert.deepEqual(allEmpty.revenueTrend, []);
  });
});

import { beforeEach, describe, expect, test } from 'bun:test';
import { NextRequest } from 'next/server';
import {
  resetLocalTenantFeatures,
  updateLocalTenantFeatures,
} from '@/src/lib/featureGuard';
import {
  ANALYTICS_EXPORT_FLAG_KEY,
  ANALYTICS_PNL_FLAG_KEY,
  computePnlStatement,
  computeProratedRecurringExpensePaise,
  escapeCsvCell,
  fromPaise,
  getLocalExpenses,
  resetLocalExpensesState,
  serializePnlCsv,
} from '@/src/lib/pnlAnalyticsEngine';
import {
  getStaffShiftCookieName,
  resetLocalStaffState,
  signStaffShiftToken,
} from '@/src/lib/staffRbac';
import { GET as getPnl } from '@/app/api/owner/tenants/[restaurantId]/analytics/pnl/route';
import { GET as getExportCsv } from '@/app/api/owner/tenants/[restaurantId]/analytics/export/route';
import {
  GET as getExpenses,
  POST as postExpense,
} from '@/app/api/owner/tenants/[restaurantId]/expenses/route';
import {
  DELETE as deleteExpense,
  PATCH as patchExpense,
} from '@/app/api/owner/tenants/[restaurantId]/expenses/[expenseId]/route';
import type {
  InventoryItem,
  InventoryTransaction,
  MenuItem,
  MenuItemRecipe,
  Order,
  RestaurantExpense,
} from '@/src/types';

const SR = 'rest_spice_route';
const BC = 'rest_brew_crumb';
const CHEF_SR_ID = '11111111-1111-4111-8111-111111110004';
const CASHIER_SR_ID = '11111111-1111-4111-8111-111111110003';
const WAITER_SR_ID = '11111111-1111-4111-8111-111111110005';

function makeReq(
  url: string,
  method: string,
  body?: unknown,
  extraHeaders?: Record<string, string>
): NextRequest {
  return new NextRequest(url, {
    method,
    headers: {
      origin: 'http://localhost:3000',
      host: 'localhost:3000',
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      ...(extraHeaders ?? {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

function makeShiftCookie(staffId: string, restaurantId = SR): string {
  const token = signStaffShiftToken({
    restaurantId,
    staffId,
    role:
      staffId === CHEF_SR_ID
        ? 'chef'
        : staffId === CASHIER_SR_ID
          ? 'cashier'
          : 'waiter',
    displayName: 'Shift User',
  });
  return `${getStaffShiftCookieName(restaurantId)}=${token}`;
}

describe('Analytics, Expense Tracking & Profit & Loss (P&L) Dashboard', () => {
  beforeEach(() => {
    resetLocalTenantFeatures();
    resetLocalExpensesState();
    resetLocalStaffState();
  });

  test('1. deterministic P&L waterfall math excludes cancelled orders & GST, prorates recurring monthly expenses, and splits tenders without double-counting', () => {
    const orders: Order[] = [
      {
        id: 'ORD-1001',
        restaurantId: SR,
        customerName: 'Aarav',
        customerPhone: '9876543210',
        orderType: 'delivery',
        items: [{ menuItemId: 'dish_bom', name: 'Paneer Tikka', price: 300, qty: 2, isVeg: true }],
        subtotal: 600,
        discountAmount: 60,
        loyaltyRedeemed: 40,
        referralDiscount: 20,
        serviceChargeAmount: 10,
        deliveryFee: 30,
        packagingFee: 20,
        gstAmount: 27,
        grandTotal: 567,
        status: 'delivered',
        paymentMethod: 'upi_qr',
        paymentStatus: 'paid',
        paymentSplits: [
          {
            id: 'sp_1',
            orderId: 'ORD-1001',
            restaurantId: SR,
            splitMode: 'mixed_tender',
            label: 'UPI leg',
            paymentMethod: 'upi_qr',
            amount: 300,
            assignedItems: [],
            status: 'paid',
            transactionRef: 'UTR1',
            paidAt: '2026-04-10T06:00:00.000Z',
            createdAt: '2026-04-10T06:00:00.000Z',
          },
          {
            id: 'sp_2',
            orderId: 'ORD-1001',
            restaurantId: SR,
            splitMode: 'mixed_tender',
            label: 'Cash leg',
            paymentMethod: 'cash',
            amount: 267,
            assignedItems: [],
            status: 'paid',
            transactionRef: '',
            paidAt: '2026-04-10T06:00:00.000Z',
            createdAt: '2026-04-10T06:00:00.000Z',
          },
        ],
        createdAt: '2026-04-10T06:00:00.000Z',
      },
      {
        id: 'ORD-CANCELLED',
        restaurantId: SR,
        customerName: 'Riya',
        customerPhone: '9876543211',
        orderType: 'pickup',
        items: [{ menuItemId: 'dish_bom', name: 'Paneer Tikka', price: 300, qty: 5, isVeg: true }],
        subtotal: 1500,
        deliveryFee: 0,
        packagingFee: 20,
        gstAmount: 76,
        grandTotal: 1596,
        status: 'cancelled',
        paymentMethod: 'counter_cash',
        paymentStatus: 'unpaid',
        createdAt: '2026-04-11T06:00:00.000Z',
      },
    ];

    const inventoryById = new Map<string, Pick<InventoryItem, 'id' | 'unitCost'>>([
      ['ing_paneer', { id: 'ing_paneer', unitCost: 0.4 }],
    ]);
    const recipes: MenuItemRecipe[] = [
      {
        id: 'rec_1',
        restaurantId: SR,
        menuItemId: 'dish_bom',
        inventoryItemId: 'ing_paneer',
        quantityPerServing: 200,
        wasteFactorPercent: 0,
        updatedAt: '2026-04-01T00:00:00.000Z',
      },
    ];
    const invTxs: InventoryTransaction[] = [
      {
        id: 'tx_waste',
        restaurantId: SR,
        inventoryItemId: 'ing_paneer',
        orderId: null,
        txType: 'wastage',
        quantityDelta: -50,
        stockAfter: 1000,
        unitCostSnapshot: 0.4,
        note: 'Spoilage',
        actorName: 'Chef',
        createdAt: '2026-04-12T06:00:00.000Z',
      },
    ];
    const expenses: RestaurantExpense[] = [
      {
        id: 'exp_rent',
        restaurantId: SR,
        title: 'Kitchen Rent',
        category: 'rent',
        amount: 30000,
        expenseDate: '2026-04-01',
        paymentMethod: 'bank_transfer',
        isRecurringMonthly: true,
        vendorName: 'Landlord',
        note: '',
        createdBy: 'Owner',
        createdAt: '2026-04-01T00:00:00.000Z',
        updatedAt: '2026-04-01T00:00:00.000Z',
      },
      {
        id: 'exp_lpg',
        restaurantId: SR,
        title: 'LPG Refill',
        category: 'utilities',
        amount: 200,
        expenseDate: '2026-04-10',
        paymentMethod: 'cash',
        isRecurringMonthly: false,
        vendorName: 'Indane',
        note: '',
        createdBy: 'Owner',
        createdAt: '2026-04-10T00:00:00.000Z',
        updatedAt: '2026-04-10T00:00:00.000Z',
      },
      {
        id: 'exp_outside_range',
        restaurantId: SR,
        title: 'March Flyer Print',
        category: 'marketing',
        amount: 5000,
        expenseDate: '2026-03-15',
        paymentMethod: 'upi',
        isRecurringMonthly: false,
        vendorName: 'PrintHouse',
        note: '',
        createdBy: 'Owner',
        createdAt: '2026-03-15T00:00:00.000Z',
        updatedAt: '2026-03-15T00:00:00.000Z',
      },
    ];

    expect(fromPaise(computeProratedRecurringExpensePaise(30000, '2026-04-05', '2026-04-14'))).toBe(10000);
    expect(fromPaise(computeProratedRecurringExpensePaise(31000, '2026-04-01', '2026-05-05'))).toBe(36000);

    const report = computePnlStatement({
      orders,
      expenses,
      menuItems: [],
      recipes,
      inventoryById,
      inventoryTransactions: invTxs,
      range: { from: '2026-04-05', to: '2026-04-14', days: 10 },
      inventoryFeatureEnabled: true,
    });

    const s = report.statement;
    expect(s.completedOrdersCount).toBe(1);
    expect(s.cancelledCount).toBe(1);
    expect(s.cancelledValue).toBe(1596);
    expect(s.grossItemSales).toBe(600);
    expect(s.couponAndAutoDiscounts).toBe(60);
    expect(s.loyaltyRedeemed).toBe(40);
    expect(s.referralDiscounts).toBe(20);
    expect(s.netFoodRevenue).toBe(480);
    expect(s.operatingRevenue).toBe(540);
    expect(s.gstCollected).toBe(27);
    expect(s.totalCustomerBilled).toBe(567);
    expect(s.bomCogs).toBe(160);
    expect(s.estimatedCogs).toBe(0);
    expect(s.wastageCost).toBe(20);
    expect(s.grossProfit).toBe(360);
    expect(s.operatingExpenses).toBe(10200);
    expect(s.netProfit).toBe(-9840);

    const upi = report.byPaymentMode.find((p) => p.mode === 'upi_qr')!;
    const cash = report.byPaymentMode.find((p) => p.mode === 'cash_cod')!;
    expect(upi.amount).toBe(300);
    expect(cash.amount).toBe(267);
    expect(upi.amount + cash.amount).toBe(567);
  });

  test('2. menu engineering matrix mixes exact BOM cost with 32% estimated fallback and assigns quadrants', () => {
    const orders: Order[] = [
      {
        id: 'ORD-M1',
        restaurantId: SR,
        customerName: 'Guest',
        customerPhone: '9000000000',
        orderType: 'dine_in',
        items: [
          { menuItemId: 'd_star', name: 'Signature Biryani', price: 400, qty: 10, isVeg: false },
          { menuItemId: 'd_plow', name: 'Masala Chai', price: 50, qty: 12, isVeg: true },
          { menuItemId: 'd_puzzle', name: 'Royal Platter', price: 1000, qty: 2, isVeg: false },
          { menuItemId: 'd_dog', name: 'Plain Papad', price: 40, qty: 2, isVeg: true },
        ],
        subtotal: 6680,
        deliveryFee: 0,
        packagingFee: 0,
        gstAmount: 334,
        grandTotal: 7014,
        status: 'delivered',
        paymentMethod: 'upi_qr',
        paymentStatus: 'paid',
        createdAt: '2026-04-10T10:00:00.000Z',
      },
    ];
    const menuItems: MenuItem[] = [];
    const inventoryById = new Map<string, Pick<InventoryItem, 'id' | 'unitCost'>>([
      ['ing_rice', { id: 'ing_rice', unitCost: 1 }],
    ]);
    const recipes: MenuItemRecipe[] = [
      {
        id: 'r_star',
        restaurantId: SR,
        menuItemId: 'd_star',
        inventoryItemId: 'ing_rice',
        quantityPerServing: 100,
        wasteFactorPercent: 0,
        updatedAt: '2026-04-01T00:00:00.000Z',
      },
    ];

    const report = computePnlStatement({
      orders,
      expenses: [],
      menuItems,
      recipes,
      inventoryById,
      inventoryTransactions: [],
      range: { from: '2026-04-01', to: '2026-04-30', days: 30 },
      inventoryFeatureEnabled: true,
    });

    expect(report.statement.estimatedCogsIncluded).toBe(true);
    expect(report.statement.unmappedDishCount).toBe(3);

    const byId = new Map(report.menuMatrix.map((m) => [m.menuItemId, m]));
    expect(byId.get('d_star')?.costSource).toBe('bom');
    expect(byId.get('d_star')?.unitPlateCost).toBe(100);
    expect(byId.get('d_star')?.quadrant).toBe('star');
    expect(byId.get('d_plow')?.costSource).toBe('estimated');
    expect(byId.get('d_plow')?.unitPlateCost).toBe(16);
    expect(byId.get('d_plow')?.quadrant).toBe('plowhorse');
    expect(byId.get('d_puzzle')?.quadrant).toBe('puzzle');
    expect(byId.get('d_dog')?.quadrant).toBe('dog');
  });

  test('3. CSV export neutralizes spreadsheet formula injection and prepends UTF-8 BOM', () => {
    expect(escapeCsvCell('=CMD|"/C calc"!A0')).toBe('"\'=CMD|""/C calc""!A0"');
    expect(escapeCsvCell('+1+2')).toBe("'+1+2");
    expect(escapeCsvCell('-SUM(A1:A2)')).toBe("'-SUM(A1:A2)");
    expect(escapeCsvCell('@HYPERLINK("http://evil")')).toBe('"\'@HYPERLINK(""http://evil"")"');

    const report = computePnlStatement({
      orders: [],
      expenses: [],
      menuItems: [],
      recipes: [],
      inventoryById: new Map(),
      inventoryTransactions: [],
      range: { from: '2026-04-01', to: '2026-04-07', days: 7 },
    });

    const csv = serializePnlCsv({
      restaurantName: '=EVIL()',
      range: { from: '2026-04-01', to: '2026-04-07' },
      statement: report.statement,
      expenses: [
        {
          id: 'exp_inj',
          restaurantId: SR,
          title: '+1000 Hack',
          category: 'misc',
          amount: 100,
          expenseDate: '2026-04-02',
          paymentMethod: 'cash',
          isRecurringMonthly: false,
          vendorName: '@EvilVendor',
          note: '-dangerous note',
          createdBy: 'Owner',
          createdAt: '2026-04-02T00:00:00.000Z',
          updatedAt: '2026-04-02T00:00:00.000Z',
        },
      ],
    });

    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain("'=EVIL()");
    expect(csv).toContain("'+1000 Hack");
    expect(csv).toContain("'@EvilVendor");
    expect(csv).toContain("'-dangerous note");
  });

  test('4. security, tenant isolation, RBAC & soft-disable preserve saved expenses across OFF -> ON toggle', async () => {
    const beforeCount = getLocalExpenses(SR).length;
    expect(beforeCount).toBeGreaterThan(0);

    const createRes = await postExpense(
      makeReq(`http://localhost:3000/api/owner/tenants/${SR}/expenses`, 'POST', {
        title: 'Tandoor Clay Repair',
        category: 'maintenance',
        amount: 3450,
        expenseDate: '2026-04-12',
        paymentMethod: 'upi',
        isRecurringMonthly: false,
        vendorName: 'Jaipur Clay Works',
        note: 'Inner lining repair',
      }),
      { params: Promise.resolve({ restaurantId: SR }) }
    );
    expect(createRes.status).toBe(201);
    const created = ((await createRes.json()) as { expense: RestaurantExpense }).expense;
    expect(created.restaurantId).toBe(SR);

    const crossPatch = await patchExpense(
      makeReq(`http://localhost:3000/api/owner/tenants/${BC}/expenses/${created.id}`, 'PATCH', {
        amount: 99999,
      }),
      { params: Promise.resolve({ restaurantId: BC, expenseId: created.id }) }
    );
    expect(crossPatch.status).toBe(403);
    expect(((await crossPatch.json()) as { code: string }).code).toBe('TENANT_SCOPE_VIOLATION');

    const crossDelete = await deleteExpense(
      makeReq(`http://localhost:3000/api/owner/tenants/${BC}/expenses/${created.id}`, 'DELETE'),
      { params: Promise.resolve({ restaurantId: BC, expenseId: created.id }) }
    );
    expect(crossDelete.status).toBe(403);
    expect(((await crossDelete.json()) as { code: string }).code).toBe('TENANT_SCOPE_VIOLATION');

    for (const staffId of [CASHIER_SR_ID, CHEF_SR_ID, WAITER_SR_ID]) {
      const cookie = makeShiftCookie(staffId, SR);
      const rPnl = await getPnl(
        makeReq(`http://localhost:3000/api/owner/tenants/${SR}/analytics/pnl?range=30d`, 'GET', undefined, { cookie }),
        { params: Promise.resolve({ restaurantId: SR }) }
      );
      expect(rPnl.status).toBe(403);
      expect(((await rPnl.json()) as { code: string }).code).toBe('INSUFFICIENT_STAFF_PERMISSION');

      const rExp = await postExpense(
        makeReq(
          `http://localhost:3000/api/owner/tenants/${SR}/expenses`,
          'POST',
          { title: 'Unauthorized', category: 'misc', amount: 50, expenseDate: '2026-04-12' },
          { cookie }
        ),
        { params: Promise.resolve({ restaurantId: SR }) }
      );
      expect(rExp.status).toBe(403);
      expect(((await rExp.json()) as { code: string }).code).toBe('INSUFFICIENT_STAFF_PERMISSION');
    }

    updateLocalTenantFeatures(SR, 'growth', { [ANALYTICS_PNL_FLAG_KEY]: false });
    const rOffPnl = await getPnl(
      makeReq(`http://localhost:3000/api/owner/tenants/${SR}/analytics/pnl`, 'GET'),
      { params: Promise.resolve({ restaurantId: SR }) }
    );
    expect(rOffPnl.status).toBe(403);
    expect(((await rOffPnl.json()) as { code: string }).code).toBe('FEATURE_DISABLED');

    const rOffExp = await getExpenses(
      makeReq(`http://localhost:3000/api/owner/tenants/${SR}/expenses`, 'GET'),
      { params: Promise.resolve({ restaurantId: SR }) }
    );
    expect(rOffExp.status).toBe(403);
    expect(((await rOffExp.json()) as { code: string }).code).toBe('FEATURE_DISABLED');

    updateLocalTenantFeatures(SR, 'growth', { [ANALYTICS_PNL_FLAG_KEY]: true });
    const rOnExp = await getExpenses(
      makeReq(`http://localhost:3000/api/owner/tenants/${SR}/expenses`, 'GET'),
      { params: Promise.resolve({ restaurantId: SR }) }
    );
    expect(rOnExp.status).toBe(200);
    const list = ((await rOnExp.json()) as { expenses: RestaurantExpense[] }).expenses;
    expect(list.some((e) => e.id === created.id && e.amount === 3450)).toBe(true);
    expect(list.length).toBe(beforeCount + 1);
  });

  test('5. child flag inv_gst_csv_export returns FEATURE_DEPENDENCY_DISABLED when parent is OFF and FEATURE_DISABLED when directly disabled', async () => {
    updateLocalTenantFeatures(SR, 'growth', {
      [ANALYTICS_PNL_FLAG_KEY]: false,
      [ANALYTICS_EXPORT_FLAG_KEY]: true,
    });
    const rParentOff = await getExportCsv(
      makeReq(`http://localhost:3000/api/owner/tenants/${SR}/analytics/export?range=30d`, 'GET'),
      { params: Promise.resolve({ restaurantId: SR }) }
    );
    expect(rParentOff.status).toBe(403);
    expect(((await rParentOff.json()) as { code: string }).code).toBe('FEATURE_DEPENDENCY_DISABLED');

    updateLocalTenantFeatures(SR, 'growth', {
      [ANALYTICS_PNL_FLAG_KEY]: true,
      [ANALYTICS_EXPORT_FLAG_KEY]: false,
    });
    const rChildOff = await getExportCsv(
      makeReq(`http://localhost:3000/api/owner/tenants/${SR}/analytics/export?range=30d`, 'GET'),
      { params: Promise.resolve({ restaurantId: SR }) }
    );
    expect(rChildOff.status).toBe(403);
    expect(((await rChildOff.json()) as { code: string }).code).toBe('FEATURE_DISABLED');

    updateLocalTenantFeatures(SR, 'growth', {
      [ANALYTICS_PNL_FLAG_KEY]: true,
      [ANALYTICS_EXPORT_FLAG_KEY]: true,
    });
    const rOk = await getExportCsv(
      makeReq(`http://localhost:3000/api/owner/tenants/${SR}/analytics/export?range=30d`, 'GET'),
      { params: Promise.resolve({ restaurantId: SR }) }
    );
    expect(rOk.status).toBe(200);
    expect(rOk.headers.get('content-type')).toContain('text/csv');
    expect(rOk.headers.get('x-content-type-options')).toBe('nosniff');
    expect(rOk.headers.get('cache-control')).toBe('no-store');
    expect(rOk.headers.get('content-disposition')).toContain('thalidesk-pnl-spice-route-');
    const csvText = await rOk.text();
    expect(csvText.startsWith('\uFEFF')).toBe(true);
    expect(csvText).toContain('ThaliDesk P&L Statement');
  });
});

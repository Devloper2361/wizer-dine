import {
  computeLineCostPaise,
  computeRecipeCostPaise,
  toMilli,
} from '@/src/lib/inventoryShared';
import type {
  ExpenseCategory,
  ExpensePaymentMethod,
  InventoryItem,
  InventoryTransaction,
  MenuEngineeringQuadrant,
  MenuItem,
  MenuItemRecipe,
  Order,
  PnlDateRangeKey,
  RestaurantExpense,
} from '@/src/types';

export const ANALYTICS_PNL_FLAG_KEY = 'inv_analytics_dashboard' as const;
export const ANALYTICS_EXPORT_FLAG_KEY = 'inv_gst_csv_export' as const;

export const EXPENSE_CATEGORIES: readonly ExpenseCategory[] = [
  'rent',
  'salaries',
  'utilities',
  'ingredients_direct',
  'packaging',
  'marketing',
  'maintenance',
  'software',
  'delivery_payout',
  'misc',
] as const;

export const EXPENSE_CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  rent: 'Rent & Lease',
  salaries: 'Staff Salaries',
  utilities: 'Electricity & Gas',
  ingredients_direct: 'Direct Ingredients',
  packaging: 'Packaging & Supplies',
  marketing: 'Marketing & Ads',
  maintenance: 'Maintenance & AMC',
  software: 'Software & SaaS',
  delivery_payout: 'Delivery Payouts',
  misc: 'Miscellaneous',
};

export const EXPENSE_PAYMENT_METHODS: readonly ExpensePaymentMethod[] = [
  'bank_transfer',
  'upi',
  'card',
  'cash',
] as const;

export const EXPENSE_PAYMENT_LABELS: Record<ExpensePaymentMethod, string> = {
  bank_transfer: 'Bank Transfer',
  upi: 'UPI',
  card: 'Card',
  cash: 'Cash',
};

export type PnlChannelFilter = 'all' | 'delivery' | 'pickup' | 'dine_in' | 'counter_pos';

export const DEFAULT_BENCHMARK_FOOD_COST_PCT = 32;
export const DEFAULT_AGGREGATOR_COMMISSION_PCT = 28;
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_RANGE_DAYS = 366;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function toPaise(rupees: number): number {
  if (!Number.isFinite(rupees)) return 0;
  return Math.round(rupees * 100);
}

export function fromPaise(paise: number): number {
  if (!Number.isFinite(paise)) return 0;
  return Math.round(paise) / 100;
}

export function pctOf(numeratorPaise: number, denominatorPaise: number): number {
  if (denominatorPaise <= 0) return 0;
  return Math.round((numeratorPaise / denominatorPaise) * 10000) / 100;
}

export function deltaPercent(current: number, previous: number): number | null {
  if (!Number.isFinite(current) || !Number.isFinite(previous)) return null;
  if (previous === 0) return current === 0 ? 0 : null;
  return Math.round(((current - previous) / Math.abs(previous)) * 1000) / 10;
}

export function toIstDateString(input: string | number | Date): string {
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) {
    return new Date(Date.now() + IST_OFFSET_MS).toISOString().slice(0, 10);
  }
  return new Date(d.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

export function getIstHour(input: string | number | Date): number {
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) return 0;
  return new Date(d.getTime() + IST_OFFSET_MS).getUTCHours();
}

export function parseIsoDateUtcMs(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  return Date.UTC(y, (m || 1) - 1, d || 1);
}

export function addDaysIso(dateStr: string, deltaDays: number): string {
  const ms = parseIsoDateUtcMs(dateStr) + deltaDays * DAY_MS;
  return new Date(ms).toISOString().slice(0, 10);
}

export function daysInMonth(year: number, monthZeroBased: number): number {
  return new Date(Date.UTC(year, monthZeroBased + 1, 0)).getUTCDate();
}

export function diffDaysInclusive(from: string, to: string): number {
  const diff = Math.round((parseIsoDateUtcMs(to) - parseIsoDateUtcMs(from)) / DAY_MS);
  return Math.max(1, diff + 1);
}

export interface ResolvedDateRange {
  range: PnlDateRangeKey;
  from: string;
  to: string;
  days: number;
  previousFrom: string;
  previousTo: string;
}

export function resolveAnalyticsDateRange(
  range: PnlDateRangeKey | string,
  customFrom?: string | null,
  customTo?: string | null,
  now: Date = new Date()
):
  | { ok: true; value: ResolvedDateRange }
  | { ok: false; error: string; code: string } {
  const today = toIstDateString(now);
  const safeRange: PnlDateRangeKey =
    range === 'today' ||
    range === '7d' ||
    range === '30d' ||
    range === '90d' ||
    range === 'this_month' ||
    range === 'custom'
      ? range
      : '30d';

  let from = today;
  let to = today;

  if (safeRange === 'today') {
    from = today;
    to = today;
  } else if (safeRange === '7d') {
    from = addDaysIso(today, -6);
    to = today;
  } else if (safeRange === '30d') {
    from = addDaysIso(today, -29);
    to = today;
  } else if (safeRange === '90d') {
    from = addDaysIso(today, -89);
    to = today;
  } else if (safeRange === 'this_month') {
    from = `${today.slice(0, 7)}-01`;
    to = today;
  } else {
    const f = (customFrom ?? '').trim();
    const t = (customTo ?? '').trim();
    if (!ISO_DATE_RE.test(f) || !ISO_DATE_RE.test(t)) {
      return {
        ok: false,
        error: 'Custom range requires valid YYYY-MM-DD from and to dates.',
        code: 'INVALID_DATE_RANGE',
      };
    }
    if (f > t) {
      return {
        ok: false,
        error: 'Start date must be on or before end date.',
        code: 'INVALID_DATE_RANGE',
      };
    }
    const span = diffDaysInclusive(f, t);
    if (span > MAX_RANGE_DAYS) {
      return {
        ok: false,
        error: `Date range cannot exceed ${MAX_RANGE_DAYS} days.`,
        code: 'DATE_RANGE_TOO_LARGE',
      };
    }
    from = f;
    to = t;
  }

  const days = diffDaysInclusive(from, to);
  const previousTo = addDaysIso(from, -1);
  const previousFrom = addDaysIso(previousTo, -(days - 1));

  return {
    ok: true,
    value: {
      range: safeRange,
      from,
      to,
      days,
      previousFrom,
      previousTo,
    },
  };
}

export function computeProratedRecurringExpensePaise(
  monthlyAmountRupees: number,
  from: string,
  to: string
): number {
  const monthlyPaise = Math.max(0, toPaise(monthlyAmountRupees));
  if (monthlyPaise === 0 || from > to) return 0;

  let totalPaise = 0;
  let cursor = from;
  while (cursor <= to) {
    const y = Number(cursor.slice(0, 4));
    const m = Number(cursor.slice(5, 7)) - 1;
    const dim = daysInMonth(y, m);
    const monthEnd = `${cursor.slice(0, 7)}-${String(dim).padStart(2, '0')}`;
    const sliceEnd = to < monthEnd ? to : monthEnd;
    const overlapDays = diffDaysInclusive(cursor, sliceEnd);
    totalPaise += Math.round((monthlyPaise * overlapDays) / dim);
    cursor = addDaysIso(sliceEnd, 1);
  }
  return totalPaise;
}

export function classifyOrderChannel(order: Order): Exclude<PnlChannelFilter, 'all'> {
  if (order.id.startsWith('POS-')) return 'counter_pos';
  if (order.orderType === 'delivery') return 'delivery';
  if (order.orderType === 'dine_in') return 'dine_in';
  return 'pickup';
}

export interface PnlExpenseCategoryRow {
  category: ExpenseCategory;
  label: string;
  amount: number;
  shareOfRevenuePercent: number;
  count: number;
}

export interface PnlChannelRow {
  channel: Exclude<PnlChannelFilter, 'all'>;
  label: string;
  orders: number;
  revenue: number;
  sharePercent: number;
  aov: number;
}

export interface PnlPaymentRow {
  mode: 'upi_qr' | 'card' | 'cash_cod' | 'mixed_split';
  label: string;
  amount: number;
  count: number;
  sharePercent: number;
}

export interface PnlDailyPoint {
  date: string;
  label: string;
  operatingRevenue: number;
  cogs: number;
  expenses: number;
  netProfit: number;
  orders: number;
}

export interface PnlHourlyPoint {
  hour: number;
  label: string;
  orders: number;
  revenue: number;
}

export interface MenuMatrixRow {
  menuItemId: string;
  name: string;
  isVeg: boolean;
  unitsSold: number;
  netRevenue: number;
  unitPlateCost: number;
  totalCost: number;
  contributionMargin: number;
  marginPercent: number;
  costSource: 'bom' | 'estimated';
  quadrant: MenuEngineeringQuadrant;
}

export interface PnlStatementMetrics {
  grossItemSales: number;
  couponAndAutoDiscounts: number;
  loyaltyRedeemed: number;
  referralDiscounts: number;
  allDiscounts: number;
  netFoodRevenue: number;
  serviceChargeCollected: number;
  deliveryFeesCollected: number;
  packagingFeesCollected: number;
  operatingRevenue: number;
  gstCollected: number;
  totalCustomerBilled: number;
  bomCogs: number;
  estimatedCogs: number;
  totalCogs: number;
  wastageCost: number;
  grossProfit: number;
  grossMarginPercent: number;
  operatingExpenses: number;
  expensesByCategory: PnlExpenseCategoryRow[];
  netProfit: number;
  netMarginPercent: number;
  expenseRatioPercent: number;
  breakEvenOrdersEstimate: number | null;
  averageOrderValue: number;
  completedOrdersCount: number;
  cancelledCount: number;
  cancelledValue: number;
  bomMappedRevenuePct: number;
  estimatedCogsIncluded: boolean;
  unmappedDishCount: number;
}

export interface ComputedPnlReport {
  statement: PnlStatementMetrics;
  byChannel: PnlChannelRow[];
  byPaymentMode: PnlPaymentRow[];
  dailySeries: PnlDailyPoint[];
  hourlyDemand: PnlHourlyPoint[];
  menuMatrix: MenuMatrixRow[];
  estimatedCommissionSaved: {
    commissionRatePercent: number;
    assumedAggregatorFee: number;
    disclaimer: string;
  };
  expensesCount: number;
}

export function computePnlStatement(params: {
  orders: ReadonlyArray<Order>;
  expenses: ReadonlyArray<RestaurantExpense>;
  menuItems: ReadonlyArray<MenuItem>;
  recipes: ReadonlyArray<MenuItemRecipe>;
  inventoryById: ReadonlyMap<string, Pick<InventoryItem, 'id' | 'unitCost'>>;
  inventoryTransactions: ReadonlyArray<InventoryTransaction>;
  range: Pick<ResolvedDateRange, 'from' | 'to' | 'days'>;
  channelFilter?: PnlChannelFilter;
  inventoryFeatureEnabled?: boolean;
  commissionRatePercent?: number;
}): ComputedPnlReport {
  const channelFilter = params.channelFilter ?? 'all';
  const commissionRate = Math.max(
    0,
    Math.min(
      50,
      Number.isFinite(params.commissionRatePercent)
        ? Number(params.commissionRatePercent)
        : DEFAULT_AGGREGATOR_COMMISSION_PCT
    )
  );
  const { from, to } = params.range;

  const recipesByDish = new Map<string, MenuItemRecipe[]>();
  for (const r of params.recipes) {
    const arr = recipesByDish.get(r.menuItemId);
    if (arr) arr.push(r);
    else recipesByDish.set(r.menuItemId, [r]);
  }

  const menuById = new Map<string, MenuItem>();
  for (const m of params.menuItems) menuById.set(m.id, m);

  const inRangeOrders = params.orders.filter((order) => {
    const d = toIstDateString(order.createdAt);
    if (d < from || d > to) return false;
    if (channelFilter !== 'all' && classifyOrderChannel(order) !== channelFilter) return false;
    return true;
  });

  const activeOrders = inRangeOrders.filter((o) => o.status !== 'cancelled');
  const cancelledOrders = inRangeOrders.filter((o) => o.status === 'cancelled');

  let grossItemSalesPaise = 0;
  let couponDiscountPaise = 0;
  let loyaltyRedeemedPaise = 0;
  let referralDiscountPaise = 0;
  let serviceChargePaise = 0;
  let deliveryFeePaise = 0;
  let packagingFeePaise = 0;
  let gstPaise = 0;
  let bomCogsPaise = 0;
  let estimatedCogsPaise = 0;
  let bomMappedGrossPaise = 0;
  const unmappedDishIds = new Set<string>();

  const channelAcc: Record<
    Exclude<PnlChannelFilter, 'all'>,
    { orders: number; revenuePaise: number }
  > = {
    delivery: { orders: 0, revenuePaise: 0 },
    pickup: { orders: 0, revenuePaise: 0 },
    dine_in: { orders: 0, revenuePaise: 0 },
    counter_pos: { orders: 0, revenuePaise: 0 },
  };

  const paymentAcc: Record<
    'upi_qr' | 'card' | 'cash_cod' | 'mixed_split',
    { amountPaise: number; count: number }
  > = {
    upi_qr: { amountPaise: 0, count: 0 },
    card: { amountPaise: 0, count: 0 },
    cash_cod: { amountPaise: 0, count: 0 },
    mixed_split: { amountPaise: 0, count: 0 },
  };

  const dailyAcc = new Map<
    string,
    { opRevPaise: number; cogsPaise: number; expPaise: number; orders: number }
  >();
  let cursor = from;
  while (cursor <= to) {
    dailyAcc.set(cursor, { opRevPaise: 0, cogsPaise: 0, expPaise: 0, orders: 0 });
    cursor = addDaysIso(cursor, 1);
  }

  const hourlyAcc = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    orders: 0,
    revenuePaise: 0,
  }));

  const dishAcc = new Map<
    string,
    {
      menuItemId: string;
      name: string;
      isVeg: boolean;
      unitsSold: number;
      grossPaise: number;
      costPaise: number;
      unitPlateCostPaise: number;
      costSource: 'bom' | 'estimated';
    }
  >();

  for (const order of activeOrders) {
    const dayKey = toIstDateString(order.createdAt);
    const hour = getIstHour(order.createdAt);
    const orderSubPaise = Math.max(0, toPaise(order.subtotal));
    const orderCouponPaise = Math.max(0, toPaise(order.discountAmount ?? 0));
    const orderLoyaltyPaise = Math.max(0, toPaise(order.loyaltyRedeemed ?? 0));
    const orderReferralPaise = Math.max(0, toPaise(order.referralDiscount ?? 0));
    const orderDiscountsPaise = orderCouponPaise + orderLoyaltyPaise + orderReferralPaise;
    const orderNetFoodPaise = Math.max(0, orderSubPaise - orderDiscountsPaise);
    const orderServicePaise = Math.max(0, toPaise(order.serviceChargeAmount ?? 0));
    const orderDeliveryPaise = Math.max(0, toPaise(order.deliveryFee ?? 0));
    const orderPackagingPaise = Math.max(0, toPaise(order.packagingFee ?? 0));
    const orderOpRevPaise =
      orderNetFoodPaise + orderServicePaise + orderDeliveryPaise + orderPackagingPaise;
    const orderGstPaise = Math.max(0, toPaise(order.gstAmount ?? 0));

    grossItemSalesPaise += orderSubPaise;
    couponDiscountPaise += orderCouponPaise;
    loyaltyRedeemedPaise += orderLoyaltyPaise;
    referralDiscountPaise += orderReferralPaise;
    serviceChargePaise += orderServicePaise;
    deliveryFeePaise += orderDeliveryPaise;
    packagingFeePaise += orderPackagingPaise;
    gstPaise += orderGstPaise;

    const ch = classifyOrderChannel(order);
    channelAcc[ch].orders += 1;
    channelAcc[ch].revenuePaise += orderOpRevPaise;

    if (Array.isArray(order.paymentSplits) && order.paymentSplits.length > 0) {
      let splitSumPaise = 0;
      for (const leg of order.paymentSplits) {
        if (leg.status === 'failed') continue;
        const legPaise = Math.max(0, toPaise(leg.amount));
        splitSumPaise += legPaise;
        if (leg.paymentMethod === 'upi_qr') {
          paymentAcc.upi_qr.amountPaise += legPaise;
          paymentAcc.upi_qr.count += 1;
        } else if (leg.paymentMethod === 'card') {
          paymentAcc.card.amountPaise += legPaise;
          paymentAcc.card.count += 1;
        } else {
          paymentAcc.cash_cod.amountPaise += legPaise;
          paymentAcc.cash_cod.count += 1;
        }
      }
      if (splitSumPaise === 0) {
        paymentAcc.mixed_split.amountPaise += Math.max(0, toPaise(order.grandTotal));
        paymentAcc.mixed_split.count += 1;
      }
    } else if (order.paymentMethod === 'upi_qr') {
      paymentAcc.upi_qr.amountPaise += Math.max(0, toPaise(order.grandTotal));
      paymentAcc.upi_qr.count += 1;
    } else if (order.paymentMethod === 'card') {
      paymentAcc.card.amountPaise += Math.max(0, toPaise(order.grandTotal));
      paymentAcc.card.count += 1;
    } else {
      paymentAcc.cash_cod.amountPaise += Math.max(0, toPaise(order.grandTotal));
      paymentAcc.cash_cod.count += 1;
    }

    let orderCogsPaise = 0;
    for (const item of order.items) {
      const qty = Math.max(0, Math.floor(Number(item.qty) || 0));
      if (qty <= 0) continue;
      const lineGrossPaise = Math.max(0, toPaise(item.price)) * qty;
      const dishRecipes = recipesByDish.get(item.menuItemId) ?? [];
      const canUseBom = dishRecipes.length > 0 && params.inventoryFeatureEnabled !== false;

      let unitCostPaise = 0;
      let costSource: 'bom' | 'estimated' = 'estimated';
      if (canUseBom) {
        unitCostPaise = computeRecipeCostPaise(dishRecipes, params.inventoryById);
        costSource = 'bom';
        bomCogsPaise += unitCostPaise * qty;
        bomMappedGrossPaise += lineGrossPaise;
      } else {
        unitCostPaise = Math.round(
          (Math.max(0, toPaise(item.price)) * DEFAULT_BENCHMARK_FOOD_COST_PCT) / 100
        );
        estimatedCogsPaise += unitCostPaise * qty;
        unmappedDishIds.add(item.menuItemId);
      }
      orderCogsPaise += unitCostPaise * qty;

      const existing = dishAcc.get(item.menuItemId);
      const menuMeta = menuById.get(item.menuItemId);
      if (existing) {
        existing.unitsSold += qty;
        existing.grossPaise += lineGrossPaise;
        existing.costPaise += unitCostPaise * qty;
      } else {
        dishAcc.set(item.menuItemId, {
          menuItemId: item.menuItemId,
          name: item.name || menuMeta?.name || 'Dish',
          isVeg: Boolean(item.isVeg ?? menuMeta?.isVeg ?? true),
          unitsSold: qty,
          grossPaise: lineGrossPaise,
          costPaise: unitCostPaise * qty,
          unitPlateCostPaise: unitCostPaise,
          costSource,
        });
      }
    }

    const dBucket = dailyAcc.get(dayKey);
    if (dBucket) {
      dBucket.opRevPaise += orderOpRevPaise;
      dBucket.cogsPaise += orderCogsPaise;
      dBucket.orders += 1;
    }
    if (hourlyAcc[hour]) {
      hourlyAcc[hour].orders += 1;
      hourlyAcc[hour].revenuePaise += orderOpRevPaise;
    }
  }

  let wastageCostPaise = 0;
  for (const tx of params.inventoryTransactions) {
    if (tx.txType !== 'wastage') continue;
    const d = toIstDateString(tx.createdAt);
    if (d < from || d > to) continue;
    const absMilli = Math.abs(toMilli(tx.quantityDelta));
    wastageCostPaise += computeLineCostPaise(absMilli, tx.unitCostSnapshot);
  }

  let totalExpensesPaise = 0;
  let expensesCount = 0;
  const catAcc = new Map<ExpenseCategory, { paise: number; count: number }>();

  for (const exp of params.expenses) {
    let appliedPaise = 0;
    if (exp.isRecurringMonthly) {
      appliedPaise = computeProratedRecurringExpensePaise(exp.amount, from, to);
    } else if (exp.expenseDate >= from && exp.expenseDate <= to) {
      appliedPaise = Math.max(0, toPaise(exp.amount));
    }
    if (appliedPaise <= 0) continue;

    totalExpensesPaise += appliedPaise;
    expensesCount += 1;
    const prev = catAcc.get(exp.category);
    if (prev) {
      prev.paise += appliedPaise;
      prev.count += 1;
    } else {
      catAcc.set(exp.category, { paise: appliedPaise, count: 1 });
    }

    if (!exp.isRecurringMonthly) {
      const db = dailyAcc.get(exp.expenseDate);
      if (db) db.expPaise += appliedPaise;
    } else {
      const perDayPaise = Math.round(appliedPaise / params.range.days);
      for (const db of dailyAcc.values()) {
        db.expPaise += perDayPaise;
      }
    }
  }

  const allDiscountsPaise =
    couponDiscountPaise + loyaltyRedeemedPaise + referralDiscountPaise;
  const netFoodRevenuePaise = Math.max(0, grossItemSalesPaise - allDiscountsPaise);
  const operatingRevenuePaise =
    netFoodRevenuePaise + serviceChargePaise + deliveryFeePaise + packagingFeePaise;
  const totalCustomerBilledPaise = operatingRevenuePaise + gstPaise;
  const totalCogsPaise = bomCogsPaise + estimatedCogsPaise;
  const grossProfitPaise = operatingRevenuePaise - totalCogsPaise - wastageCostPaise;
  const netProfitPaise = grossProfitPaise - totalExpensesPaise;

  const cancelledValuePaise = cancelledOrders.reduce(
    (sum, o) => sum + Math.max(0, toPaise(o.grandTotal)),
    0
  );

  const avgOrderValuePaise =
    activeOrders.length > 0 ? Math.round(operatingRevenuePaise / activeOrders.length) : 0;
  const avgContributionPerOrderPaise =
    activeOrders.length > 0 ? Math.round(grossProfitPaise / activeOrders.length) : 0;
  const breakEvenOrdersEstimate =
    avgContributionPerOrderPaise > 0 && totalExpensesPaise > 0
      ? Math.ceil(totalExpensesPaise / avgContributionPerOrderPaise)
      : null;

  const expensesByCategory: PnlExpenseCategoryRow[] = [...catAcc.entries()]
    .map(([category, { paise, count }]) => ({
      category,
      label: EXPENSE_CATEGORY_LABELS[category],
      amount: fromPaise(paise),
      shareOfRevenuePercent: pctOf(paise, operatingRevenuePaise),
      count,
    }))
    .sort((a, b) => b.amount - a.amount);

  const byChannel: PnlChannelRow[] = (
    [
      { channel: 'delivery', label: 'Delivery' },
      { channel: 'pickup', label: 'Takeaway / Pickup' },
      { channel: 'dine_in', label: 'QR Dine-In' },
      { channel: 'counter_pos', label: 'Counter POS' },
    ] as const
  ).map((c) => {
    const entry = channelAcc[c.channel];
    return {
      channel: c.channel,
      label: c.label,
      orders: entry.orders,
      revenue: fromPaise(entry.revenuePaise),
      sharePercent: pctOf(entry.revenuePaise, operatingRevenuePaise),
      aov: entry.orders > 0 ? fromPaise(Math.round(entry.revenuePaise / entry.orders)) : 0,
    };
  });

  const paymentTotalPaise =
    paymentAcc.upi_qr.amountPaise +
    paymentAcc.card.amountPaise +
    paymentAcc.cash_cod.amountPaise +
    paymentAcc.mixed_split.amountPaise;

  const byPaymentMode: PnlPaymentRow[] = (
    [
      { mode: 'upi_qr', label: 'UPI QR' },
      { mode: 'card', label: 'Card' },
      { mode: 'cash_cod', label: 'Cash / COD' },
      { mode: 'mixed_split', label: 'Split / Mixed' },
    ] as const
  ).map((pm) => {
    const entry = paymentAcc[pm.mode];
    return {
      mode: pm.mode,
      label: pm.label,
      amount: fromPaise(entry.amountPaise),
      count: entry.count,
      sharePercent: pctOf(entry.amountPaise, paymentTotalPaise),
    };
  });

  const dailySeries: PnlDailyPoint[] = [...dailyAcc.entries()].map(([date, val]) => ({
    date,
    label: new Date(parseIsoDateUtcMs(date)).toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    }),
    operatingRevenue: fromPaise(val.opRevPaise),
    cogs: fromPaise(val.cogsPaise),
    expenses: fromPaise(val.expPaise),
    netProfit: fromPaise(val.opRevPaise - val.cogsPaise - val.expPaise),
    orders: val.orders,
  }));

  const hourlyDemand: PnlHourlyPoint[] = hourlyAcc.map((h) => ({
    hour: h.hour,
    label: `${String(h.hour).padStart(2, '0')}:00`,
    orders: h.orders,
    revenue: fromPaise(h.revenuePaise),
  }));

  const rawDishes = [...dishAcc.values()];
  const sortedUnits = rawDishes.map((d) => d.unitsSold).sort((a, b) => a - b);
  const sortedMargins = rawDishes
    .map((d) => d.grossPaise - d.costPaise)
    .sort((a, b) => a - b);
  const medianUnits =
    sortedUnits.length > 0 ? sortedUnits[Math.floor(sortedUnits.length / 2)] : 0;
  const medianMarginPaise =
    sortedMargins.length > 0 ? sortedMargins[Math.floor(sortedMargins.length / 2)] : 0;

  const menuMatrix: MenuMatrixRow[] = rawDishes
    .map((d) => {
      const marginPaise = d.grossPaise - d.costPaise;
      const highVol = d.unitsSold >= medianUnits;
      const highMargin = marginPaise >= medianMarginPaise;
      let quadrant: MenuEngineeringQuadrant = 'dog';
      if (highVol && highMargin) quadrant = 'star';
      else if (highVol && !highMargin) quadrant = 'plowhorse';
      else if (!highVol && highMargin) quadrant = 'puzzle';
      return {
        menuItemId: d.menuItemId,
        name: d.name,
        isVeg: d.isVeg,
        unitsSold: d.unitsSold,
        netRevenue: fromPaise(d.grossPaise),
        unitPlateCost: fromPaise(d.unitPlateCostPaise),
        totalCost: fromPaise(d.costPaise),
        contributionMargin: fromPaise(marginPaise),
        marginPercent: pctOf(marginPaise, d.grossPaise),
        costSource: d.costSource,
        quadrant,
      };
    })
    .sort((a, b) => b.contributionMargin - a.contributionMargin);

  const assumedFeePaise = Math.round((operatingRevenuePaise * commissionRate) / 100);

  return {
    statement: {
      grossItemSales: fromPaise(grossItemSalesPaise),
      couponAndAutoDiscounts: fromPaise(couponDiscountPaise),
      loyaltyRedeemed: fromPaise(loyaltyRedeemedPaise),
      referralDiscounts: fromPaise(referralDiscountPaise),
      allDiscounts: fromPaise(allDiscountsPaise),
      netFoodRevenue: fromPaise(netFoodRevenuePaise),
      serviceChargeCollected: fromPaise(serviceChargePaise),
      deliveryFeesCollected: fromPaise(deliveryFeePaise),
      packagingFeesCollected: fromPaise(packagingFeePaise),
      operatingRevenue: fromPaise(operatingRevenuePaise),
      gstCollected: fromPaise(gstPaise),
      totalCustomerBilled: fromPaise(totalCustomerBilledPaise),
      bomCogs: fromPaise(bomCogsPaise),
      estimatedCogs: fromPaise(estimatedCogsPaise),
      totalCogs: fromPaise(totalCogsPaise),
      wastageCost: fromPaise(wastageCostPaise),
      grossProfit: fromPaise(grossProfitPaise),
      grossMarginPercent: pctOf(grossProfitPaise, operatingRevenuePaise),
      operatingExpenses: fromPaise(totalExpensesPaise),
      expensesByCategory,
      netProfit: fromPaise(netProfitPaise),
      netMarginPercent: pctOf(netProfitPaise, operatingRevenuePaise),
      expenseRatioPercent: pctOf(totalExpensesPaise, operatingRevenuePaise),
      breakEvenOrdersEstimate,
      averageOrderValue: fromPaise(avgOrderValuePaise),
      completedOrdersCount: activeOrders.length,
      cancelledCount: cancelledOrders.length,
      cancelledValue: fromPaise(cancelledValuePaise),
      bomMappedRevenuePct: pctOf(bomMappedGrossPaise, grossItemSalesPaise),
      estimatedCogsIncluded: unmappedDishIds.size > 0,
      unmappedDishCount: unmappedDishIds.size,
    },
    byChannel,
    byPaymentMode,
    dailySeries,
    hourlyDemand,
    menuMatrix,
    estimatedCommissionSaved: {
      commissionRatePercent: commissionRate,
      assumedAggregatorFee: fromPaise(assumedFeePaise),
      disclaimer: `Illustrative estimate assuming ${commissionRate}% typical third-party aggregator commission.`,
    },
    expensesCount,
  };
}

export function cleanExpenseText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export function isValidExpenseCategory(value: unknown): value is ExpenseCategory {
  return (
    typeof value === 'string' &&
    (EXPENSE_CATEGORIES as readonly string[]).includes(value)
  );
}

export function isValidExpensePaymentMethod(value: unknown): value is ExpensePaymentMethod {
  return (
    typeof value === 'string' &&
    (EXPENSE_PAYMENT_METHODS as readonly string[]).includes(value)
  );
}

export interface ValidatedExpenseInput {
  title: string;
  category: ExpenseCategory;
  amount: number;
  expenseDate: string;
  paymentMethod: ExpensePaymentMethod;
  isRecurringMonthly: boolean;
  vendorName: string;
  note: string;
}

export function validateExpenseInput(
  raw: unknown,
  options: { partial?: boolean } = {}
):
  | { ok: true; value: Partial<ValidatedExpenseInput> }
  | { ok: false; error: string; code: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Invalid JSON payload.', code: 'INVALID_PAYLOAD' };
  }
  const body = raw as Record<string, unknown>;
  const out: Partial<ValidatedExpenseInput> = {};

  if (!options.partial || body.title !== undefined) {
    const title = cleanExpenseText(body.title, 100);
    if (title.length < 2) {
      return {
        ok: false,
        error: 'Expense title must be at least 2 characters.',
        code: 'INVALID_TITLE',
      };
    }
    out.title = title;
  }

  if (!options.partial || body.category !== undefined) {
    const cat = body.category ?? 'misc';
    if (!isValidExpenseCategory(cat)) {
      return { ok: false, error: 'Invalid expense category.', code: 'INVALID_CATEGORY' };
    }
    out.category = cat;
  }

  if (!options.partial || body.amount !== undefined) {
    const amt = Number(body.amount);
    if (!Number.isFinite(amt) || amt <= 0 || amt > 10_000_000) {
      return {
        ok: false,
        error: 'Amount must be greater than ₹0 and at most ₹1,00,00,000.',
        code: 'INVALID_AMOUNT',
      };
    }
    out.amount = fromPaise(toPaise(amt));
  }

  if (!options.partial || body.expenseDate !== undefined) {
    const d = typeof body.expenseDate === 'string' ? body.expenseDate.trim() : '';
    if (!ISO_DATE_RE.test(d)) {
      return {
        ok: false,
        error: 'Expense date must be YYYY-MM-DD.',
        code: 'INVALID_EXPENSE_DATE',
      };
    }
    out.expenseDate = d;
  }

  if (body.paymentMethod !== undefined) {
    if (!isValidExpensePaymentMethod(body.paymentMethod)) {
      return { ok: false, error: 'Invalid payment method.', code: 'INVALID_PAYMENT_METHOD' };
    }
    out.paymentMethod = body.paymentMethod;
  } else if (!options.partial) {
    out.paymentMethod = 'bank_transfer';
  }

  if (body.isRecurringMonthly !== undefined) {
    out.isRecurringMonthly = Boolean(body.isRecurringMonthly);
  } else if (!options.partial) {
    out.isRecurringMonthly = false;
  }

  if (body.vendorName !== undefined) {
    out.vendorName = cleanExpenseText(body.vendorName, 100);
  } else if (!options.partial) {
    out.vendorName = '';
  }

  if (body.note !== undefined) {
    out.note = cleanExpenseText(body.note, 260);
  } else if (!options.partial) {
    out.note = '';
  }

  return { ok: true, value: out };
}

export function escapeCsvCell(raw: unknown): string {
  let s = raw === null || raw === undefined ? '' : String(raw);
  if (/^[=+\-@\t\r]/.test(s)) {
    s = `'${s}`;
  }
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function serializePnlCsv(params: {
  restaurantName: string;
  range: Pick<ResolvedDateRange, 'from' | 'to'>;
  statement: PnlStatementMetrics;
  expenses: ReadonlyArray<RestaurantExpense>;
}): string {
  const { restaurantName, range, statement, expenses } = params;
  const rows: unknown[][] = [
    ['ThaliDesk P&L Statement', restaurantName],
    ['Period (IST)', `${range.from} to ${range.to}`],
    [],
    ['Section', 'Line Item', 'Amount (INR)'],
    ['Revenue', 'Gross Item Sales', statement.grossItemSales.toFixed(2)],
    ['Deductions', 'Coupon & Auto Discounts', (-statement.couponAndAutoDiscounts).toFixed(2)],
    ['Deductions', 'Loyalty Redeemed', (-statement.loyaltyRedeemed).toFixed(2)],
    ['Deductions', 'Referral Discounts', (-statement.referralDiscounts).toFixed(2)],
    ['Revenue', 'Net Food Revenue', statement.netFoodRevenue.toFixed(2)],
    ['Fees', 'Service Charge Collected', statement.serviceChargeCollected.toFixed(2)],
    ['Fees', 'Delivery Fees Collected', statement.deliveryFeesCollected.toFixed(2)],
    ['Fees', 'Packaging Fees Collected', statement.packagingFeesCollected.toFixed(2)],
    ['Revenue', 'Operating Revenue (ex-GST)', statement.operatingRevenue.toFixed(2)],
    ['COGS', 'Recipe BOM COGS', (-statement.bomCogs).toFixed(2)],
    ['COGS', 'Estimated Unmapped COGS (32% benchmark)', (-statement.estimatedCogs).toFixed(2)],
    ['COGS', 'Kitchen Wastage Cost', (-statement.wastageCost).toFixed(2)],
    ['Profit', 'Gross Profit', statement.grossProfit.toFixed(2)],
    ['Profit', 'Gross Margin %', `${statement.grossMarginPercent.toFixed(2)}%`],
    ['Expenses', 'Total Operating Expenses', (-statement.operatingExpenses).toFixed(2)],
    ['Bottom Line', 'Net Profit / Loss', statement.netProfit.toFixed(2)],
    ['Bottom Line', 'Net Margin %', `${statement.netMarginPercent.toFixed(2)}%`],
    ['Tax Liability', 'GST Collected (Pass-Through)', statement.gstCollected.toFixed(2)],
    ['Total', 'Total Customer Billed', statement.totalCustomerBilled.toFixed(2)],
    ['Leakage', `Cancelled Orders (${statement.cancelledCount})`, statement.cancelledValue.toFixed(2)],
    [],
    ['Operating Expense Register'],
    ['Date', 'Title', 'Category', 'Vendor', 'Payment Method', 'Recurring Monthly', 'Amount (INR)', 'Note'],
  ];

  for (const exp of expenses) {
    rows.push([
      exp.expenseDate,
      exp.title,
      EXPENSE_CATEGORY_LABELS[exp.category],
      exp.vendorName,
      EXPENSE_PAYMENT_LABELS[exp.paymentMethod],
      exp.isRecurringMonthly ? 'Yes' : 'No',
      exp.amount.toFixed(2),
      exp.note,
    ]);
  }

  return '\uFEFF' + rows.map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
}

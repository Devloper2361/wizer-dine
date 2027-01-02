import { NextRequest, NextResponse } from 'next/server';
import { isTenantFeatureEnabled } from '@/src/lib/featureGuard';
import { INVENTORY_FLAG_KEY } from '@/src/lib/inventoryEngine';
import {
  authorizeAnalyticsRequest,
  buildLocalPnlResponsePayload,
  computePnlStatement,
  createCloudAuthedSupabase,
  DEFAULT_AGGREGATOR_COMMISSION_PCT,
  deltaPercent,
  resolveAnalyticsDateRange,
  type PnlChannelFilter,
} from '@/src/lib/pnlAnalyticsEngine';
import {
  mapInventoryItemFromRow,
  mapInventoryTransactionFromRow,
  mapMenuItemFromRow,
  mapMenuItemRecipeFromRow,
  mapOrderFromRow,
  mapRestaurantExpenseFromRow,
  type InventoryItemRow,
  type InventoryTransactionRow,
  type MenuItemRecipeRow,
  type MenuItemRow,
  type OrderRow,
  type RestaurantExpenseRow,
} from '@/src/lib/supabaseMappers';
import type {
  AssignedSplitItem,
  OrderPaymentSplit,
  SplitMode,
  SplitPaymentMethod,
  SplitPaymentStatus,
} from '@/src/types';

export const dynamic = 'force-dynamic';

function parseChannelFilter(raw: string | null): PnlChannelFilter {
  if (
    raw === 'delivery' ||
    raw === 'pickup' ||
    raw === 'dine_in' ||
    raw === 'counter_pos'
  ) {
    return raw;
  }
  return 'all';
}

function parseCommissionRate(raw: string | null): number {
  if (raw === null || raw.trim() === '') return DEFAULT_AGGREGATOR_COMMISSION_PCT;
  const n = Number(raw);
  if (!Number.isFinite(n)) return DEFAULT_AGGREGATOR_COMMISSION_PCT;
  return Math.max(0, Math.min(50, Math.round(n * 100) / 100));
}

interface RawOrderSplitRow {
  id: string;
  order_id: string;
  restaurant_id: string;
  split_mode: string;
  label: string;
  payment_method: string;
  amount: number | string;
  assigned_items?: unknown;
  status: string;
  transaction_ref?: string | null;
  paid_at?: string | null;
  created_at: string;
}

function mapSplitRow(row: RawOrderSplitRow): OrderPaymentSplit {
  const mode: SplitMode =
    row.split_mode === 'equal' || row.split_mode === 'by_item' || row.split_mode === 'mixed_tender'
      ? row.split_mode
      : 'mixed_tender';
  const method: SplitPaymentMethod =
    row.payment_method === 'upi_qr' ||
    row.payment_method === 'card' ||
    row.payment_method === 'cash' ||
    row.payment_method === 'cod'
      ? row.payment_method
      : 'cash';
  const status: SplitPaymentStatus =
    row.status === 'paid' || row.status === 'failed' || row.status === 'pending'
      ? row.status
      : 'pending';
  return {
    id: row.id,
    orderId: row.order_id,
    restaurantId: row.restaurant_id,
    splitMode: mode,
    label: row.label,
    paymentMethod: method,
    amount: Math.max(0, Number(row.amount ?? 0) || 0),
    assignedItems: Array.isArray(row.assigned_items)
      ? (row.assigned_items as AssignedSplitItem[])
      : [],
    status,
    transactionRef: typeof row.transaction_ref === 'string' ? row.transaction_ref : '',
    paidAt: row.paid_at ?? null,
    createdAt: row.created_at,
  };
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ restaurantId: string }> }
) {
  const { restaurantId } = await context.params;
  const auth = await authorizeAnalyticsRequest(req, restaurantId, 'analytics:view');
  if (!auth.ok) return auth.response;

  const rangeParam = req.nextUrl.searchParams.get('range') ?? '30d';
  const customFrom = req.nextUrl.searchParams.get('from');
  const customTo = req.nextUrl.searchParams.get('to');
  const channelFilter = parseChannelFilter(req.nextUrl.searchParams.get('channel'));
  const commissionRatePercent = parseCommissionRate(
    req.nextUrl.searchParams.get('commissionRate')
  );

  const resolved = resolveAnalyticsDateRange(rangeParam, customFrom, customTo);
  if (!resolved.ok) {
    return NextResponse.json(
      { error: resolved.error, code: resolved.code },
      { status: 400 }
    );
  }

  if (auth.mode === 'local') {
    const payload = await buildLocalPnlResponsePayload({
      restaurantId,
      range: resolved.value,
      channelFilter,
      commissionRatePercent,
    });
    return NextResponse.json({ mode: 'local', ...payload });
  }

  const supabase = createCloudAuthedSupabase(req);
  if (!supabase) {
    return NextResponse.json(
      { error: 'Database unavailable.', code: 'DB_ERROR' },
      { status: 500 }
    );
  }

  const earliestDateIso = `${resolved.value.previousFrom}T00:00:00.000Z`;
  const queryStart = new Date(Date.parse(earliestDateIso) - 24 * 60 * 60 * 1000).toISOString();
  const queryEnd = new Date(
    Date.parse(`${resolved.value.to}T23:59:59.999Z`) + 24 * 60 * 60 * 1000
  ).toISOString();

  const [
    restRes,
    ordersRes,
    splitsRes,
    menuRes,
    expensesRes,
    invItemsRes,
    recipesRes,
    invTxsRes,
    invEnabled,
  ] = await Promise.all([
    supabase
      .from('restaurants')
      .select('id, name, slug')
      .eq('id', restaurantId)
      .maybeSingle(),
    supabase
      .from('orders')
      .select('*')
      .eq('restaurant_id', restaurantId)
      .gte('created_at', queryStart)
      .lte('created_at', queryEnd),
    supabase
      .from('order_payment_splits')
      .select('*')
      .eq('restaurant_id', restaurantId)
      .gte('created_at', queryStart)
      .lte('created_at', queryEnd),
    supabase
      .from('menu_items')
      .select('*')
      .eq('restaurant_id', restaurantId),
    supabase
      .from('restaurant_expenses')
      .select('*')
      .eq('restaurant_id', restaurantId)
      .order('expense_date', { ascending: false }),
    supabase
      .from('inventory_items')
      .select('*')
      .eq('restaurant_id', restaurantId),
    supabase
      .from('menu_item_recipes')
      .select('*')
      .eq('restaurant_id', restaurantId),
    supabase
      .from('inventory_transactions')
      .select('*')
      .eq('restaurant_id', restaurantId)
      .eq('tx_type', 'wastage')
      .gte('created_at', queryStart)
      .lte('created_at', queryEnd),
    isTenantFeatureEnabled(restaurantId, INVENTORY_FLAG_KEY),
  ]);

  if (ordersRes.error || expensesRes.error) {
    return NextResponse.json(
      { error: 'Failed to load analytics data.', code: 'ANALYTICS_FETCH_FAILED' },
      { status: 500 }
    );
  }

  const splitsByOrder = new Map<string, OrderPaymentSplit[]>();
  if (!splitsRes.error && Array.isArray(splitsRes.data)) {
    for (const raw of splitsRes.data as RawOrderSplitRow[]) {
      const split = mapSplitRow(raw);
      const list = splitsByOrder.get(split.orderId) ?? [];
      list.push(split);
      splitsByOrder.set(split.orderId, list);
    }
  }

  const orders = ((ordersRes.data ?? []) as OrderRow[]).map((row) => {
    const mapped = mapOrderFromRow(row);
    const splits = splitsByOrder.get(mapped.id);
    if (splits && splits.length > 0) mapped.paymentSplits = splits;
    return mapped;
  });

  const menuItems = ((menuRes.data ?? []) as MenuItemRow[]).map(mapMenuItemFromRow);
  const expenses = ((expensesRes.data ?? []) as RestaurantExpenseRow[]).map(
    mapRestaurantExpenseFromRow
  );
  const invItems = ((invItemsRes.data ?? []) as InventoryItemRow[]).map(mapInventoryItemFromRow);
  const inventoryById = new Map(invItems.map((i) => [i.id, i]));
  const recipes = ((recipesRes.data ?? []) as MenuItemRecipeRow[]).map(mapMenuItemRecipeFromRow);
  const invTxs = ((invTxsRes.data ?? []) as InventoryTransactionRow[]).map(
    mapInventoryTransactionFromRow
  );

  const current = computePnlStatement({
    orders,
    expenses,
    menuItems,
    recipes,
    inventoryById,
    inventoryTransactions: invTxs,
    range: resolved.value,
    channelFilter,
    inventoryFeatureEnabled: invEnabled,
    commissionRatePercent,
  });

  const previous = computePnlStatement({
    orders,
    expenses,
    menuItems,
    recipes,
    inventoryById,
    inventoryTransactions: invTxs,
    range: {
      from: resolved.value.previousFrom,
      to: resolved.value.previousTo,
      days: resolved.value.days,
    },
    channelFilter,
    inventoryFeatureEnabled: invEnabled,
    commissionRatePercent,
  });

  return NextResponse.json({
    mode: 'supabase',
    range: resolved.value,
    previousPeriod: previous.statement,
    deltas: {
      operatingRevenuePct: deltaPercent(
        current.statement.operatingRevenue,
        previous.statement.operatingRevenue
      ),
      grossProfitPct: deltaPercent(
        current.statement.grossProfit,
        previous.statement.grossProfit
      ),
      operatingExpensesPct: deltaPercent(
        current.statement.operatingExpenses,
        previous.statement.operatingExpenses
      ),
      netProfitPct: deltaPercent(
        current.statement.netProfit,
        previous.statement.netProfit
      ),
      ordersPct: deltaPercent(
        current.statement.completedOrdersCount,
        previous.statement.completedOrdersCount
      ),
    },
    ...current,
    expenses,
    restaurantSlug: (restRes.data as { slug?: string } | null)?.slug || restaurantId,
    restaurantName: (restRes.data as { name?: string } | null)?.name || restaurantId,
  });
}

import { NextRequest, NextResponse } from 'next/server';
import { isTenantFeatureEnabled } from '@/src/lib/featureGuard';
import { INVENTORY_FLAG_KEY } from '@/src/lib/inventoryEngine';
import {
  authorizeAnalyticsRequest,
  buildLocalPnlResponsePayload,
  computePnlStatement,
  createCloudAuthedSupabase,
  DEFAULT_AGGREGATOR_COMMISSION_PCT,
  resolveAnalyticsDateRange,
  serializePnlCsv,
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

function sanitizeFilenameSlug(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return cleaned || 'restaurant';
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ restaurantId: string }> }
) {
  const { restaurantId } = await context.params;
  const auth = await authorizeAnalyticsRequest(req, restaurantId, 'analytics:view', {
    requireExportFlag: true,
  });
  if (!auth.ok) return auth.response;

  const rangeParam = req.nextUrl.searchParams.get('range') ?? '30d';
  const customFrom = req.nextUrl.searchParams.get('from');
  const customTo = req.nextUrl.searchParams.get('to');
  const channelFilter = parseChannelFilter(req.nextUrl.searchParams.get('channel'));

  const resolved = resolveAnalyticsDateRange(rangeParam, customFrom, customTo);
  if (!resolved.ok) {
    return NextResponse.json(
      { error: resolved.error, code: resolved.code },
      { status: 400 }
    );
  }

  let restaurantName = restaurantId;
  let restaurantSlug = restaurantId;
  let csv = '';

  if (auth.mode === 'local') {
    const payload = await buildLocalPnlResponsePayload({
      restaurantId,
      range: resolved.value,
      channelFilter,
      commissionRatePercent: DEFAULT_AGGREGATOR_COMMISSION_PCT,
    });
    restaurantName = payload.restaurantName;
    restaurantSlug = payload.restaurantSlug;
    const periodExpenses = payload.expenses.filter(
      (e) =>
        e.isRecurringMonthly ||
        (e.expenseDate >= resolved.value.from && e.expenseDate <= resolved.value.to)
    );
    csv = serializePnlCsv({
      restaurantName,
      range: resolved.value,
      statement: payload.statement,
      expenses: periodExpenses,
    });
  } else {
    const supabase = createCloudAuthedSupabase(req);
    if (!supabase) {
      return NextResponse.json(
        { error: 'Database unavailable.', code: 'DB_ERROR' },
        { status: 500 }
      );
    }

    const queryStart = new Date(
      Date.parse(`${resolved.value.from}T00:00:00.000Z`) - 24 * 60 * 60 * 1000
    ).toISOString();
    const queryEnd = new Date(
      Date.parse(`${resolved.value.to}T23:59:59.999Z`) + 24 * 60 * 60 * 1000
    ).toISOString();

    const [
      restRes,
      ordersRes,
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
      supabase.from('menu_items').select('*').eq('restaurant_id', restaurantId),
      supabase
        .from('restaurant_expenses')
        .select('*')
        .eq('restaurant_id', restaurantId)
        .order('expense_date', { ascending: false }),
      supabase.from('inventory_items').select('*').eq('restaurant_id', restaurantId),
      supabase.from('menu_item_recipes').select('*').eq('restaurant_id', restaurantId),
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
        { error: 'Failed to export analytics CSV.', code: 'EXPORT_FAILED' },
        { status: 500 }
      );
    }

    restaurantName = (restRes.data as { name?: string } | null)?.name || restaurantId;
    restaurantSlug = (restRes.data as { slug?: string } | null)?.slug || restaurantId;

    const orders = ((ordersRes.data ?? []) as OrderRow[]).map(mapOrderFromRow);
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

    const report = computePnlStatement({
      orders,
      expenses,
      menuItems,
      recipes,
      inventoryById,
      inventoryTransactions: invTxs,
      range: resolved.value,
      channelFilter,
      inventoryFeatureEnabled: invEnabled,
      commissionRatePercent: DEFAULT_AGGREGATOR_COMMISSION_PCT,
    });

    const periodExpenses = expenses.filter(
      (e) =>
        e.isRecurringMonthly ||
        (e.expenseDate >= resolved.value.from && e.expenseDate <= resolved.value.to)
    );

    csv = serializePnlCsv({
      restaurantName,
      range: resolved.value,
      statement: report.statement,
      expenses: periodExpenses,
    });
  }

  const filename = `thalidesk-pnl-${sanitizeFilenameSlug(restaurantSlug)}-${resolved.value.from}-to-${resolved.value.to}.csv`;

  return new NextResponse(csv, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

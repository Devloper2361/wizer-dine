import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
  authorizeInventoryRequest,
  buildLocalInventoryDashboardPayload,
  createCloudAuthedSupabase,
  createLocalInventoryItem,
  type ValidatedInventoryItemInput,
} from '@/src/lib/inventoryEngine';
import {
  computeInventorySummary,
  enrichInventoryItems,
  validateInventoryItemInput,
} from '@/src/lib/inventoryShared';
import {
  mapInventoryItemFromRow,
  mapInventoryItemToInsertRow,
  mapInventoryTransactionFromRow,
  mapMenuItemRecipeFromRow,
  type InventoryItemRow,
  type InventoryTransactionRow,
  type MenuItemRecipeRow,
} from '@/src/lib/supabaseMappers';
import type { InventoryStockStatus } from '@/src/types';

export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ restaurantId: string }> }
) {
  const { restaurantId } = await context.params;
  const auth = await authorizeInventoryRequest(req, restaurantId, 'inventory:view');
  if (!auth.ok) return auth.response;

  const search = req.nextUrl.searchParams.get('search') ?? '';
  const category = req.nextUrl.searchParams.get('category') ?? '';
  const status = req.nextUrl.searchParams.get('status') ?? '';

  if (auth.mode === 'local') {
    const payload = buildLocalInventoryDashboardPayload(restaurantId, {
      search,
      category,
      status,
    });
    return NextResponse.json({ mode: 'local', ...payload });
  }

  const supabase = createCloudAuthedSupabase(req);
  if (!supabase) {
    return NextResponse.json({ error: 'Database unavailable.', code: 'DB_ERROR' }, { status: 500 });
  }

  const [itemsRes, recipesRes, txsRes] = await Promise.all([
    supabase
      .from('inventory_items')
      .select('*')
      .eq('restaurant_id', restaurantId)
      .order('name', { ascending: true }),
    supabase
      .from('menu_item_recipes')
      .select('*')
      .eq('restaurant_id', restaurantId),
    supabase
      .from('inventory_transactions')
      .select('*')
      .eq('restaurant_id', restaurantId)
      .eq('tx_type', 'wastage')
      .gte('created_at', new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString()),
  ]);

  if (itemsRes.error) {
    return NextResponse.json(
      { error: 'Failed to load inventory items.', code: 'INVENTORY_FETCH_FAILED' },
      { status: 500 }
    );
  }

  const rawItems = ((itemsRes.data ?? []) as InventoryItemRow[]).map(mapInventoryItemFromRow);
  const recipes = ((recipesRes.data ?? []) as MenuItemRecipeRow[]).map(mapMenuItemRecipeFromRow);
  const txs = ((txsRes.data ?? []) as InventoryTransactionRow[]).map(mapInventoryTransactionFromRow);

  const summary = computeInventorySummary(rawItems, txs);
  const enrichedAll = enrichInventoryItems(rawItems, recipes);
  const lowStockItems = enrichedAll.filter(
    (i) => i.isActive && (i.stockStatus === 'low_stock' || i.stockStatus === 'out_of_stock')
  );

  const q = search.trim().toLowerCase();
  const cat = category.trim().toLowerCase();
  const st = status.trim().toLowerCase() as InventoryStockStatus | 'all' | '';

  const items = enrichedAll.filter((item) => {
    if (cat && cat !== 'all' && item.category !== cat) return false;
    if (st && st !== 'all' && item.stockStatus !== st) return false;
    if (q) {
      const hay = `${item.name} ${item.sku} ${item.supplierName} ${item.category}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return NextResponse.json({
    mode: 'supabase',
    summary,
    items,
    lowStockItems,
    auto86MenuItemIds: [],
  });
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ restaurantId: string }> }
) {
  const { restaurantId } = await context.params;
  const auth = await authorizeInventoryRequest(req, restaurantId, 'inventory:manage');
  if (!auth.ok) return auth.response;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.', code: 'INVALID_JSON' }, { status: 400 });
  }

  const validation = validateInventoryItemInput(body, { partial: false });
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error, code: validation.code }, { status: 400 });
  }

  const input = validation.value as ValidatedInventoryItemInput;

  if (auth.mode === 'local') {
    const item = createLocalInventoryItem(restaurantId, input, auth.actorName);
    return NextResponse.json({ mode: 'local', item }, { status: 201 });
  }

  const supabase = createCloudAuthedSupabase(req);
  if (!supabase) {
    return NextResponse.json({ error: 'Database unavailable.', code: 'DB_ERROR' }, { status: 500 });
  }

  const now = new Date().toISOString();
  const newItem = {
    id: `inv_${randomUUID().replace(/-/g, '').slice(0, 12)}`,
    restaurantId,
    name: input.name,
    sku: input.sku,
    category: input.category,
    unit: input.unit,
    currentStock: input.currentStock,
    parLevel: input.parLevel,
    unitCost: input.unitCost,
    supplierName: input.supplierName,
    auto86MenuItems: input.auto86MenuItems,
    isActive: input.isActive !== false,
    createdAt: now,
    updatedAt: now,
  };

  const { data, error } = await supabase
    .from('inventory_items')
    .insert(mapInventoryItemToInsertRow(newItem))
    .select('*')
    .single();

  if (error || !data) {
    return NextResponse.json(
      { error: 'Failed to create inventory item.', code: 'INVENTORY_CREATE_FAILED' },
      { status: 500 }
    );
  }

  if (newItem.currentStock > 0) {
    await supabase.from('inventory_transactions').insert({
      id: `itx_${randomUUID().replace(/-/g, '').slice(0, 12)}`,
      restaurant_id: restaurantId,
      inventory_item_id: newItem.id,
      order_id: null,
      tx_type: 'manual_adjustment',
      quantity_delta: newItem.currentStock,
      stock_after: newItem.currentStock,
      unit_cost_snapshot: newItem.unitCost,
      note: 'Opening stock',
      actor_name: auth.actorName,
      created_at: now,
    });
  }

  return NextResponse.json(
    { mode: 'supabase', item: mapInventoryItemFromRow(data as InventoryItemRow) },
    { status: 201 }
  );
}

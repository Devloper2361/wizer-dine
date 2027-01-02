import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { isTenantFeatureEnabled } from '@/src/lib/featureGuard';
import {
  adjustLocalInventoryStock,
  authorizeInventoryRequest,
  createCloudAuthedSupabase,
} from '@/src/lib/inventoryEngine';
import {
  findAuto86MenuItemIds,
  fromMilli,
  toMilli,
  validateStockAdjustmentInput,
} from '@/src/lib/inventoryShared';
import {
  mapInventoryItemFromRow,
  mapInventoryTransactionFromRow,
  mapMenuItemRecipeFromRow,
  type InventoryItemRow,
  type InventoryTransactionRow,
  type MenuItemRecipeRow,
} from '@/src/lib/supabaseMappers';

export const dynamic = 'force-dynamic';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ restaurantId: string; ingredientId: string }> }
) {
  const { restaurantId, ingredientId } = await context.params;
  const auth = await authorizeInventoryRequest(req, restaurantId, 'inventory:manage');
  if (!auth.ok) return auth.response;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.', code: 'INVALID_JSON' }, { status: 400 });
  }

  const validation = validateStockAdjustmentInput(body);
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error, code: validation.code }, { status: 400 });
  }

  const menuDynamicEnabled = await isTenantFeatureEnabled(restaurantId, 'menu_dynamic');

  if (auth.mode === 'local') {
    const result = adjustLocalInventoryStock({
      restaurantId,
      ingredientId,
      txType: validation.txType,
      quantityDelta: validation.quantityDelta,
      unitCost: validation.unitCost,
      note: validation.note,
      actorName: auth.actorName,
      menuDynamicEnabled,
    });
    if (!result.ok) {
      return NextResponse.json(
        { error: result.error, code: result.code },
        { status: result.code === 'TENANT_SCOPE_VIOLATION' ? 403 : 404 }
      );
    }
    return NextResponse.json({
      mode: 'local',
      item: result.item,
      transaction: result.transaction,
      clamped: result.clamped,
      auto86MenuItemIds: result.auto86MenuItemIds,
    });
  }

  const supabase = createCloudAuthedSupabase(req);
  if (!supabase) {
    return NextResponse.json({ error: 'Database unavailable.', code: 'DB_ERROR' }, { status: 500 });
  }

  const { data: existingRow } = await supabase
    .from('inventory_items')
    .select('*')
    .eq('id', ingredientId)
    .maybeSingle();

  if (!existingRow) {
    return NextResponse.json({ error: 'Ingredient not found.', code: 'NOT_FOUND' }, { status: 404 });
  }
  const existing = mapInventoryItemFromRow(existingRow as InventoryItemRow);
  if (existing.restaurantId !== restaurantId) {
    return NextResponse.json(
      { error: 'Ingredient belongs to another restaurant.', code: 'TENANT_SCOPE_VIOLATION' },
      { status: 403 }
    );
  }

  const rawAfterMilli = toMilli(existing.currentStock) + toMilli(validation.quantityDelta);
  const clamped = rawAfterMilli < 0;
  const nextStock = fromMilli(Math.max(0, rawAfterMilli));
  const effectiveDelta = fromMilli(toMilli(nextStock) - toMilli(existing.currentStock));
  const nextUnitCost =
    validation.unitCost !== undefined && validation.unitCost >= 0
      ? validation.unitCost
      : existing.unitCost;
  const now = new Date().toISOString();

  const { data: updatedRow, error: updErr } = await supabase
    .from('inventory_items')
    .update({
      current_stock: nextStock,
      unit_cost: nextUnitCost,
      updated_at: now,
    })
    .eq('id', ingredientId)
    .eq('restaurant_id', restaurantId)
    .select('*')
    .single();

  if (updErr || !updatedRow) {
    return NextResponse.json(
      { error: 'Failed to update stock level.', code: 'ADJUST_FAILED' },
      { status: 500 }
    );
  }

  const note = clamped
    ? [validation.note || 'Stock adjusted', `Clamped at 0 (requested delta ${validation.quantityDelta})`]
        .join(' — ')
        .slice(0, 240)
    : validation.note;

  const { data: txRow } = await supabase
    .from('inventory_transactions')
    .insert({
      id: `itx_${randomUUID().replace(/-/g, '').slice(0, 12)}`,
      restaurant_id: restaurantId,
      inventory_item_id: ingredientId,
      order_id: null,
      tx_type: validation.txType,
      quantity_delta: effectiveDelta,
      stock_after: nextStock,
      unit_cost_snapshot: nextUnitCost,
      note,
      actor_name: auth.actorName,
      created_at: now,
    })
    .select('*')
    .single();

  let auto86MenuItemIds: string[] = [];
  if (menuDynamicEnabled) {
    const [{ data: allIngRows }, { data: recipeRows }, { data: menuRows }] = await Promise.all([
      supabase.from('inventory_items').select('*').eq('restaurant_id', restaurantId),
      supabase.from('menu_item_recipes').select('*').eq('restaurant_id', restaurantId),
      supabase.from('menu_items').select('id, restaurant_id, in_stock').eq('restaurant_id', restaurantId),
    ]);
    const allIngs = ((allIngRows ?? []) as InventoryItemRow[]).map(mapInventoryItemFromRow);
    const byId = new Map(allIngs.map((i) => [i.id, i]));
    const recipes = ((recipeRows ?? []) as MenuItemRecipeRow[]).map(mapMenuItemRecipeFromRow);
    const simpleMenu = (menuRows ?? []).map((m) => ({
      id: String((m as Record<string, unknown>).id),
      restaurantId: String((m as Record<string, unknown>).restaurant_id),
      inStock: Boolean((m as Record<string, unknown>).in_stock),
    }));
    auto86MenuItemIds = findAuto86MenuItemIds(simpleMenu, recipes, byId);
    if (auto86MenuItemIds.length > 0) {
      await supabase
        .from('menu_items')
        .update({ in_stock: false })
        .eq('restaurant_id', restaurantId)
        .in('id', auto86MenuItemIds);
    }
  }

  return NextResponse.json({
    mode: 'supabase',
    item: mapInventoryItemFromRow(updatedRow as InventoryItemRow),
    transaction: txRow ? mapInventoryTransactionFromRow(txRow as InventoryTransactionRow) : null,
    clamped,
    auto86MenuItemIds,
  });
}

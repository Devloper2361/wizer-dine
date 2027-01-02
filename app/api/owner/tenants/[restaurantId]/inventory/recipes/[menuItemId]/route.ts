import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
  authorizeInventoryRequest,
  createCloudAuthedSupabase,
  replaceLocalDishRecipe,
} from '@/src/lib/inventoryEngine';
import {
  buildRecipeDishSummaries,
  validateRecipeLinesInput,
} from '@/src/lib/inventoryShared';
import {
  mapInventoryItemFromRow,
  mapMenuItemFromRow,
  mapMenuItemRecipeFromRow,
  type InventoryItemRow,
  type MenuItemRecipeRow,
  type MenuItemRow,
} from '@/src/lib/supabaseMappers';

export const dynamic = 'force-dynamic';

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ restaurantId: string; menuItemId: string }> }
) {
  const { restaurantId, menuItemId } = await context.params;
  const auth = await authorizeInventoryRequest(req, restaurantId, 'inventory:manage');
  if (!auth.ok) return auth.response;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.', code: 'INVALID_JSON' }, { status: 400 });
  }

  const rawLines =
    body && typeof body === 'object' && 'lines' in body
      ? (body as { lines: unknown }).lines
      : [];
  const validation = validateRecipeLinesInput(rawLines);
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error, code: validation.code }, { status: 400 });
  }

  if (auth.mode === 'local') {
    const result = replaceLocalDishRecipe(restaurantId, menuItemId, validation.lines);
    if (!result.ok) {
      return NextResponse.json(
        { error: result.error, code: result.code },
        { status: result.code === 'TENANT_SCOPE_VIOLATION' ? 403 : 404 }
      );
    }
    return NextResponse.json({ mode: 'local', dish: result.dish });
  }

  const supabase = createCloudAuthedSupabase(req);
  if (!supabase) {
    return NextResponse.json({ error: 'Database unavailable.', code: 'DB_ERROR' }, { status: 500 });
  }

  const { data: menuRow } = await supabase
    .from('menu_items')
    .select('*')
    .eq('id', menuItemId)
    .maybeSingle();

  if (!menuRow) {
    return NextResponse.json({ error: 'Menu item not found.', code: 'NOT_FOUND' }, { status: 404 });
  }
  const menuItem = mapMenuItemFromRow(menuRow as MenuItemRow);
  if (menuItem.restaurantId !== restaurantId) {
    return NextResponse.json(
      { error: 'Menu item belongs to another restaurant.', code: 'TENANT_SCOPE_VIOLATION' },
      { status: 403 }
    );
  }

  if (validation.lines.length > 0) {
    const requestedIds = validation.lines.map((l) => l.inventoryItemId);
    const { data: ingRows } = await supabase
      .from('inventory_items')
      .select('id, restaurant_id')
      .in('id', requestedIds);
    const foundRows = (ingRows ?? []) as Array<{ id: string; restaurant_id: string }>;
    for (const reqId of requestedIds) {
      const match = foundRows.find((r) => r.id === reqId);
      if (!match) {
        return NextResponse.json(
          { error: `Ingredient ${reqId} not found.`, code: 'NOT_FOUND' },
          { status: 404 }
        );
      }
      if (match.restaurant_id !== restaurantId) {
        return NextResponse.json(
          { error: 'Ingredient belongs to another restaurant.', code: 'TENANT_SCOPE_VIOLATION' },
          { status: 403 }
        );
      }
    }
  }

  const { error: delErr } = await supabase
    .from('menu_item_recipes')
    .delete()
    .eq('restaurant_id', restaurantId)
    .eq('menu_item_id', menuItemId);

  if (delErr) {
    return NextResponse.json(
      { error: 'Failed to update recipe BOM.', code: 'RECIPE_UPDATE_FAILED' },
      { status: 500 }
    );
  }

  const now = new Date().toISOString();
  if (validation.lines.length > 0) {
    const inserts = validation.lines.map((line) => ({
      id: `rcp_${randomUUID().replace(/-/g, '').slice(0, 12)}`,
      restaurant_id: restaurantId,
      menu_item_id: menuItemId,
      inventory_item_id: line.inventoryItemId,
      quantity_per_serving: line.quantityPerServing,
      waste_factor_percent: line.wasteFactorPercent,
      updated_at: now,
    }));
    const { error: insErr } = await supabase.from('menu_item_recipes').insert(inserts);
    if (insErr) {
      return NextResponse.json(
        { error: 'Failed to save new recipe lines.', code: 'RECIPE_INSERT_FAILED' },
        { status: 500 }
      );
    }
  }

  const [{ data: updatedRecipes }, { data: allIngs }] = await Promise.all([
    supabase
      .from('menu_item_recipes')
      .select('*')
      .eq('restaurant_id', restaurantId)
      .eq('menu_item_id', menuItemId),
    supabase.from('inventory_items').select('*').eq('restaurant_id', restaurantId),
  ]);

  const dish = buildRecipeDishSummaries(
    [menuItem],
    ((updatedRecipes ?? []) as MenuItemRecipeRow[]).map(mapMenuItemRecipeFromRow),
    ((allIngs ?? []) as InventoryItemRow[]).map(mapInventoryItemFromRow)
  )[0];

  return NextResponse.json({ mode: 'supabase', dish });
}

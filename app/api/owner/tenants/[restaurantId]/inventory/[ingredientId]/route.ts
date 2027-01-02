import { NextRequest, NextResponse } from 'next/server';
import {
  authorizeInventoryRequest,
  createCloudAuthedSupabase,
  deleteOrDeactivateLocalInventoryItem,
  updateLocalInventoryItem,
} from '@/src/lib/inventoryEngine';
import { validateInventoryItemInput } from '@/src/lib/inventoryShared';
import {
  mapInventoryItemFromRow,
  mapInventoryItemPatchToRow,
  type InventoryItemRow,
} from '@/src/lib/supabaseMappers';

export const dynamic = 'force-dynamic';

export async function PATCH(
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

  const validation = validateInventoryItemInput(body, { partial: true });
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error, code: validation.code }, { status: 400 });
  }

  if (auth.mode === 'local') {
    const result = updateLocalInventoryItem(restaurantId, ingredientId, validation.value);
    if (!result.ok) {
      return NextResponse.json(
        { error: result.error, code: result.code },
        { status: result.code === 'TENANT_SCOPE_VIOLATION' ? 403 : 404 }
      );
    }
    return NextResponse.json({ mode: 'local', item: result.item });
  }

  const supabase = createCloudAuthedSupabase(req);
  if (!supabase) {
    return NextResponse.json({ error: 'Database unavailable.', code: 'DB_ERROR' }, { status: 500 });
  }

  const { data: existing } = await supabase
    .from('inventory_items')
    .select('id, restaurant_id')
    .eq('id', ingredientId)
    .maybeSingle();

  if (!existing) {
    return NextResponse.json({ error: 'Ingredient not found.', code: 'NOT_FOUND' }, { status: 404 });
  }
  if ((existing as { restaurant_id: string }).restaurant_id !== restaurantId) {
    return NextResponse.json(
      { error: 'Ingredient belongs to another restaurant.', code: 'TENANT_SCOPE_VIOLATION' },
      { status: 403 }
    );
  }

  const patchRow = mapInventoryItemPatchToRow({
    ...validation.value,
    currentStock: undefined, // Stock quantities mutate via /adjust for ledger integrity
  });

  const { data, error } = await supabase
    .from('inventory_items')
    .update(patchRow)
    .eq('id', ingredientId)
    .eq('restaurant_id', restaurantId)
    .select('*')
    .single();

  if (error || !data) {
    return NextResponse.json(
      { error: 'Failed to update ingredient.', code: 'INVENTORY_UPDATE_FAILED' },
      { status: 500 }
    );
  }

  return NextResponse.json({
    mode: 'supabase',
    item: mapInventoryItemFromRow(data as InventoryItemRow),
  });
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ restaurantId: string; ingredientId: string }> }
) {
  const { restaurantId, ingredientId } = await context.params;
  const auth = await authorizeInventoryRequest(req, restaurantId, 'inventory:manage');
  if (!auth.ok) return auth.response;

  if (auth.mode === 'local') {
    const result = deleteOrDeactivateLocalInventoryItem(restaurantId, ingredientId);
    if (!result.ok) {
      return NextResponse.json(
        { error: result.error, code: result.code },
        { status: result.code === 'TENANT_SCOPE_VIOLATION' ? 403 : 404 }
      );
    }
    return NextResponse.json({
      mode: 'local',
      action: result.action,
      ...(result.item ? { item: result.item } : {}),
    });
  }

  const supabase = createCloudAuthedSupabase(req);
  if (!supabase) {
    return NextResponse.json({ error: 'Database unavailable.', code: 'DB_ERROR' }, { status: 500 });
  }

  const { data: existing } = await supabase
    .from('inventory_items')
    .select('id, restaurant_id')
    .eq('id', ingredientId)
    .maybeSingle();

  if (!existing) {
    return NextResponse.json({ error: 'Ingredient not found.', code: 'NOT_FOUND' }, { status: 404 });
  }
  if ((existing as { restaurant_id: string }).restaurant_id !== restaurantId) {
    return NextResponse.json(
      { error: 'Ingredient belongs to another restaurant.', code: 'TENANT_SCOPE_VIOLATION' },
      { status: 403 }
    );
  }

  const [{ data: recipeRef }, { data: txRef }] = await Promise.all([
    supabase
      .from('menu_item_recipes')
      .select('id')
      .eq('restaurant_id', restaurantId)
      .eq('inventory_item_id', ingredientId)
      .limit(1),
    supabase
      .from('inventory_transactions')
      .select('id')
      .eq('restaurant_id', restaurantId)
      .eq('inventory_item_id', ingredientId)
      .limit(1),
  ]);

  if ((recipeRef && recipeRef.length > 0) || (txRef && txRef.length > 0)) {
    const { data, error } = await supabase
      .from('inventory_items')
      .update({ is_active: false, updated_at: new Date().toISOString() })
      .eq('id', ingredientId)
      .eq('restaurant_id', restaurantId)
      .select('*')
      .single();
    if (error || !data) {
      return NextResponse.json(
        { error: 'Failed to deactivate ingredient.', code: 'INVENTORY_DELETE_FAILED' },
        { status: 500 }
      );
    }
    return NextResponse.json({
      mode: 'supabase',
      action: 'deactivated',
      item: mapInventoryItemFromRow(data as InventoryItemRow),
    });
  }

  const { error } = await supabase
    .from('inventory_items')
    .delete()
    .eq('id', ingredientId)
    .eq('restaurant_id', restaurantId);

  if (error) {
    return NextResponse.json(
      { error: 'Failed to delete ingredient.', code: 'INVENTORY_DELETE_FAILED' },
      { status: 500 }
    );
  }

  return NextResponse.json({ mode: 'supabase', action: 'deleted' });
}

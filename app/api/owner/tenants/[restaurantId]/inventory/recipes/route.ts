import { NextRequest, NextResponse } from 'next/server';
import {
  authorizeInventoryRequest,
  buildLocalRecipeSummaries,
  createCloudAuthedSupabase,
} from '@/src/lib/inventoryEngine';
import { buildRecipeDishSummaries } from '@/src/lib/inventoryShared';
import {
  mapInventoryItemFromRow,
  mapMenuItemFromRow,
  mapMenuItemRecipeFromRow,
  type InventoryItemRow,
  type MenuItemRecipeRow,
  type MenuItemRow,
} from '@/src/lib/supabaseMappers';

export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ restaurantId: string }> }
) {
  const { restaurantId } = await context.params;
  const auth = await authorizeInventoryRequest(req, restaurantId, 'inventory:view');
  if (!auth.ok) return auth.response;

  if (auth.mode === 'local') {
    const dishes = buildLocalRecipeSummaries(restaurantId);
    return NextResponse.json({ mode: 'local', dishes });
  }

  const supabase = createCloudAuthedSupabase(req);
  if (!supabase) {
    return NextResponse.json({ error: 'Database unavailable.', code: 'DB_ERROR' }, { status: 500 });
  }

  const [menuRes, recipesRes, ingRes] = await Promise.all([
    supabase
      .from('menu_items')
      .select('*')
      .eq('restaurant_id', restaurantId)
      .order('name', { ascending: true }),
    supabase
      .from('menu_item_recipes')
      .select('*')
      .eq('restaurant_id', restaurantId),
    supabase
      .from('inventory_items')
      .select('*')
      .eq('restaurant_id', restaurantId),
  ]);

  if (menuRes.error || recipesRes.error || ingRes.error) {
    return NextResponse.json(
      { error: 'Failed to load recipe costing data.', code: 'RECIPES_FETCH_FAILED' },
      { status: 500 }
    );
  }

  const menuItems = ((menuRes.data ?? []) as MenuItemRow[]).map(mapMenuItemFromRow);
  const recipes = ((recipesRes.data ?? []) as MenuItemRecipeRow[]).map(mapMenuItemRecipeFromRow);
  const inventoryItems = ((ingRes.data ?? []) as InventoryItemRow[]).map(mapInventoryItemFromRow);
  const dishes = buildRecipeDishSummaries(menuItems, recipes, inventoryItems);

  return NextResponse.json({ mode: 'supabase', dishes });
}

import { NextRequest, NextResponse } from 'next/server';
import {
  authorizeInventoryRequest,
  buildLocalLedgerEntries,
  createCloudAuthedSupabase,
} from '@/src/lib/inventoryEngine';
import { INVENTORY_TX_TYPES } from '@/src/lib/inventoryShared';
import {
  mapInventoryItemFromRow,
  mapInventoryTransactionFromRow,
  type InventoryItemRow,
  type InventoryTransactionRow,
} from '@/src/lib/supabaseMappers';
import type { InventoryTxType } from '@/src/types';

export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ restaurantId: string }> }
) {
  const { restaurantId } = await context.params;
  const auth = await authorizeInventoryRequest(req, restaurantId, 'inventory:view');
  if (!auth.ok) return auth.response;

  const ingredientId = req.nextUrl.searchParams.get('ingredientId')?.trim() || undefined;
  const rawTxType = req.nextUrl.searchParams.get('txType')?.trim() || '';
  const txType = (
    rawTxType &&
    rawTxType !== 'all' &&
    (INVENTORY_TX_TYPES as readonly string[]).includes(rawTxType)
      ? rawTxType
      : ''
  ) as InventoryTxType | '';
  const limitParam = Number(req.nextUrl.searchParams.get('limit') ?? 50);
  const limit = Math.max(1, Math.min(200, Number.isFinite(limitParam) ? Math.floor(limitParam) : 50));

  if (auth.mode === 'local') {
    const entries = buildLocalLedgerEntries(restaurantId, {
      ingredientId,
      txType,
      limit,
    });
    return NextResponse.json({ mode: 'local', entries });
  }

  const supabase = createCloudAuthedSupabase(req);
  if (!supabase) {
    return NextResponse.json({ error: 'Database unavailable.', code: 'DB_ERROR' }, { status: 500 });
  }

  let query = supabase
    .from('inventory_transactions')
    .select('*')
    .eq('restaurant_id', restaurantId)
    .order('created_at', { ascending: false })
    .limit(limit);

  if (ingredientId) query = query.eq('inventory_item_id', ingredientId);
  if (txType) query = query.eq('tx_type', txType);

  const [txRes, ingRes] = await Promise.all([
    query,
    supabase.from('inventory_items').select('*').eq('restaurant_id', restaurantId),
  ]);

  if (txRes.error) {
    return NextResponse.json(
      { error: 'Failed to load stock ledger.', code: 'LEDGER_FETCH_FAILED' },
      { status: 500 }
    );
  }

  const items = ((ingRes.data ?? []) as InventoryItemRow[]).map(mapInventoryItemFromRow);
  const byId = new Map(items.map((i) => [i.id, i]));
  const entries = ((txRes.data ?? []) as InventoryTransactionRow[])
    .map(mapInventoryTransactionFromRow)
    .map((tx) => {
      const ing = byId.get(tx.inventoryItemId);
      return {
        ...tx,
        ingredientName: ing?.name ?? 'Archived Ingredient',
        ingredientUnit: ing?.unit ?? 'pcs',
        ingredientSku: ing?.sku ?? '',
      };
    });

  return NextResponse.json({ mode: 'supabase', entries });
}

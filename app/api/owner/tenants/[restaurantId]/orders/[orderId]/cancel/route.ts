import { NextRequest, NextResponse } from 'next/server';
import { isValidTenantId, readServerSupabaseConfig } from '@/src/lib/featureGuard';
import {
  createCloudAuthedSupabase,
  restoreCloudOrderInventoryOnCancel,
  restoreLocalOrderInventoryOnCancel,
} from '@/src/lib/inventoryEngine';
import {
  assertStaffShiftPermission,
  resolveCloudOrLocalStaffActor,
} from '@/src/lib/staffRbac';

export const dynamic = 'force-dynamic';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ restaurantId: string; orderId: string }> }
) {
  const { restaurantId, orderId } = await context.params;
  if (!isValidTenantId(restaurantId) || !orderId || orderId.length > 80) {
    return NextResponse.json({ error: 'Invalid identifiers.', code: 'INVALID_PARAMS' }, { status: 400 });
  }

  const actor = await resolveCloudOrLocalStaffActor(req, restaurantId);
  if (!actor.ok) return actor.response;

  const shiftCheck = await assertStaffShiftPermission(req, restaurantId, 'orders:manage', {
    resource: 'orders',
  });
  if (!shiftCheck.allowed) return shiftCheck.response;

  const supabaseConfig = readServerSupabaseConfig();
  if (!supabaseConfig) {
    const restore = await restoreLocalOrderInventoryOnCancel({
      restaurantId,
      orderId,
      actorName: actor.actorName,
    });
    return NextResponse.json({
      mode: 'local',
      orderId,
      status: 'cancelled',
      inventoryRestore: restore,
    });
  }

  const supabase = createCloudAuthedSupabase(req);
  if (!supabase) {
    return NextResponse.json({ error: 'Database unavailable.', code: 'DB_ERROR' }, { status: 500 });
  }

  const { data: orderRow } = await supabase
    .from('orders')
    .select('id, restaurant_id, status')
    .eq('id', orderId)
    .maybeSingle();

  if (!orderRow) {
    return NextResponse.json({ error: 'Order not found.', code: 'NOT_FOUND' }, { status: 404 });
  }
  if ((orderRow as { restaurant_id: string }).restaurant_id !== restaurantId) {
    return NextResponse.json(
      { error: 'Order belongs to another restaurant.', code: 'TENANT_SCOPE_VIOLATION' },
      { status: 403 }
    );
  }

  const { error: updErr } = await supabase
    .from('orders')
    .update({ status: 'cancelled' })
    .eq('id', orderId)
    .eq('restaurant_id', restaurantId);

  if (updErr) {
    return NextResponse.json(
      { error: 'Failed to cancel order.', code: 'ORDER_CANCEL_FAILED' },
      { status: 500 }
    );
  }

  let inventoryRestore: { skipped: boolean; restoredCount: number } = {
    skipped: true,
    restoredCount: 0,
  };
  try {
    inventoryRestore = await restoreCloudOrderInventoryOnCancel({
      supabase,
      restaurantId,
      orderId,
      actorName: actor.actorName,
    });
  } catch {
    // Non-blocking: order stays cancelled even if optional inventory restore fails
  }

  return NextResponse.json({
    mode: 'supabase',
    orderId,
    status: 'cancelled',
    inventoryRestore,
  });
}

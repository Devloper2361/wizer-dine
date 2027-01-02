import { NextRequest, NextResponse } from 'next/server';
import {
  authorizeReservationsRequest,
  createReservationsAuthedSupabase,
  getReservationSettings,
  updateLocalReservationSettings,
  validateReservationSettingsPatch,
} from '@/src/lib/reservationsEngine';
import { mapRestaurantFromRow, mapRestaurantPatchToRow, type RestaurantRow } from '@/src/lib/supabaseMappers';

export const dynamic = 'force-dynamic';

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ restaurantId: string }> }
) {
  const { restaurantId } = await context.params;
  const auth = await authorizeReservationsRequest(req, restaurantId, 'settings:edit');
  if (!auth.ok) return auth.response;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.', code: 'INVALID_JSON' }, { status: 400 });
  }

  const validated = validateReservationSettingsPatch(body);
  if (!validated.ok) {
    return NextResponse.json({ error: validated.error, code: validated.code }, { status: 400 });
  }

  if (auth.mode === 'local') {
    const updated = updateLocalReservationSettings(restaurantId, validated.value);
    if (!updated) {
      return NextResponse.json({ error: 'Restaurant not found.', code: 'RESTAURANT_NOT_FOUND' }, { status: 404 });
    }
    return NextResponse.json({ mode: 'local', settings: updated }, { status: 200 });
  }

  const supabase = createReservationsAuthedSupabase(req)!;
  const dbPatch = mapRestaurantPatchToRow(validated.value);
  const { data, error } = await supabase
    .from('restaurants')
    .update(dbPatch)
    .eq('id', restaurantId)
    .select('*')
    .single();
  if (error || !data) {
    return NextResponse.json({ error: error?.message || 'Could not update reservation settings.', code: 'UPDATE_FAILED' }, { status: 500 });
  }
  return NextResponse.json(
    { mode: 'supabase', settings: getReservationSettings(mapRestaurantFromRow(data as RestaurantRow)) },
    { status: 200 }
  );
}

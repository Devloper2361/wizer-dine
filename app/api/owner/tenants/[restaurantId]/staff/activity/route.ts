import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import {
  assertTenantFeatureEnabled,
  isValidTenantId,
  readServerSupabaseConfig,
} from '@/src/lib/featureGuard';
import { sanitizeText } from '@/src/lib/security';
import {
  assertStaffShiftPermission,
  getLocalStaffActivity,
  resolveCloudOrLocalStaffActor,
  STAFF_RBAC_FLAG_KEY,
} from '@/src/lib/staffRbac';
import {
  mapStaffActivityLogFromRow,
  type StaffActivityLogRow,
} from '@/src/lib/supabaseMappers';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ restaurantId: string }> }
) {
  const { restaurantId: rawId } = await context.params;
  const restaurantId = sanitizeText(rawId, 80);
  if (!restaurantId || !isValidTenantId(restaurantId)) {
    return NextResponse.json(
      { error: 'Invalid restaurantId.', code: 'INVALID_RESTAURANT_ID' },
      { status: 400 }
    );
  }

  const featureGate = await assertTenantFeatureEnabled(restaurantId, STAFF_RBAC_FLAG_KEY);
  if (!featureGate.allowed) {
    return featureGate.response;
  }

  const actor = await resolveCloudOrLocalStaffActor(req, restaurantId);
  if (!actor.ok) return actor.response;

  const permCheck = await assertStaffShiftPermission(req, restaurantId, 'staff:manage', {
    resource: 'staff:activity',
  });
  if (!permCheck.allowed) return permCheck.response;

  const searchParams = req.nextUrl?.searchParams ?? new URL(req.url).searchParams;
  const rawLimit = Number(searchParams.get('limit') ?? 50);
  const limit = Number.isFinite(rawLimit)
    ? Math.max(1, Math.min(200, Math.floor(rawLimit)))
    : 50;

  const supabaseConfig = readServerSupabaseConfig();
  if (!supabaseConfig) {
    return NextResponse.json(
      { mode: 'local', restaurantId, logs: getLocalStaffActivity(restaurantId, limit) },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const authHeader = req.headers.get('authorization') || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const supabase = createClient(supabaseConfig.url, supabaseConfig.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });

  const { data, error } = await supabase
    .from('staff_activity_logs')
    .select('*')
    .eq('restaurant_id', restaurantId)
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) {
    return NextResponse.json(
      { error: error.message || 'Could not load staff activity.', code: 'ACTIVITY_LOAD_FAILED' },
      { status: 400 }
    );
  }

  const logs = ((data ?? []) as StaffActivityLogRow[]).map(mapStaffActivityLogFromRow);
  return NextResponse.json(
    { mode: 'supabase', restaurantId, logs },
    { status: 200, headers: { 'Cache-Control': 'no-store' } }
  );
}

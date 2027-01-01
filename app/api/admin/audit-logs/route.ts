import { NextRequest, NextResponse } from 'next/server';
import {
  isValidTenantId,
  readServerSupabaseConfig,
  verifySuperAdminRequest,
} from '@/src/lib/featureGuard';
import { listLocalAuditLogs } from '@/src/lib/impersonation';
import {
  mapSuperAdminAuditLogFromRow,
  type SuperAdminAuditLogRow,
} from '@/src/lib/supabaseMappers';

export async function GET(req: NextRequest) {
  const restaurantIdParam = req.nextUrl.searchParams.get('restaurantId')?.trim() || '';
  if (restaurantIdParam && !isValidTenantId(restaurantIdParam)) {
    return NextResponse.json(
      { error: 'Invalid restaurantId filter.', code: 'INVALID_RESTAURANT_ID' },
      { status: 400 }
    );
  }

  const supabaseConfig = readServerSupabaseConfig();

  if (supabaseConfig) {
    const auth = await verifySuperAdminRequest(req.headers);
    if (!auth.authorized) {
      return auth.response;
    }

    let query = auth.supabase
      .from('superadmin_audit_logs')
      .select('id, restaurant_id, actor_id, action, reason, metadata, created_at')
      .order('created_at', { ascending: false })
      .limit(200);

    if (restaurantIdParam) {
      query = query.eq('restaurant_id', restaurantIdParam);
    }

    const { data, error } = await query;
    if (error) {
      return NextResponse.json(
        {
          error: error.message || 'Failed to fetch audit logs.',
          code: 'AUDIT_LOG_FETCH_FAILED',
        },
        { status: 500 }
      );
    }

    const logs = ((data ?? []) as SuperAdminAuditLogRow[]).map(
      mapSuperAdminAuditLogFromRow
    );
    return NextResponse.json(
      { logs, mode: 'supabase' },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const logs = listLocalAuditLogs(restaurantIdParam || undefined);
  return NextResponse.json(
    { logs, mode: 'local' },
    { status: 200, headers: { 'Cache-Control': 'no-store' } }
  );
}

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import {
  isTenantFeatureEnabled,
  isValidTenantId,
  readServerSupabaseConfig,
} from '@/src/lib/featureGuard';
import { sanitizeText } from '@/src/lib/security';
import {
  appendLocalStaffActivity,
  buildClearStaffShiftCookieHeader,
  isSameOriginRequest,
  readStaffShiftCookie,
  STAFF_RBAC_FLAG_KEY,
} from '@/src/lib/staffRbac';
import { mapStaffActivityLogToInsertRow } from '@/src/lib/supabaseMappers';

export async function POST(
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

  if (!isSameOriginRequest(req.headers)) {
    return NextResponse.json(
      { error: 'Cross-origin mutation blocked.', code: 'CSRF_BLOCKED' },
      { status: 403 }
    );
  }

  const parsedCookie = readStaffShiftCookie(req.headers, restaurantId);
  const enabled = await isTenantFeatureEnabled(restaurantId, STAFF_RBAC_FLAG_KEY);
  const supabaseConfig = readServerSupabaseConfig();

  if (enabled && parsedCookie.payload && parsedCookie.payload.restaurantId === restaurantId) {
    if (!supabaseConfig) {
      appendLocalStaffActivity({
        restaurantId,
        staffId: parsedCookie.payload.staffId,
        staffName: parsedCookie.payload.displayName,
        staffRole: parsedCookie.payload.role,
        action: 'pin_logout',
        resource: 'pin-logout',
        details: {},
      });
    } else {
      const authHeader = req.headers.get('authorization') || '';
      const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      if (bearer) {
        const supabase = createClient(supabaseConfig.url, supabaseConfig.anonKey, {
          auth: { persistSession: false, autoRefreshToken: false },
          global: { headers: { Authorization: `Bearer ${bearer}` } },
        });
        await supabase.from('staff_activity_logs').insert(
          mapStaffActivityLogToInsertRow({
            restaurantId,
            staffId: parsedCookie.payload.staffId,
            staffName: parsedCookie.payload.displayName,
            staffRole: parsedCookie.payload.role,
            action: 'pin_logout',
            resource: 'pin-logout',
            details: {},
          })
        );
      }
    }
  }

  return NextResponse.json(
    { ok: true, mode: supabaseConfig ? 'supabase' : 'local' },
    {
      status: 200,
      headers: {
        'Set-Cookie': buildClearStaffShiftCookieHeader(restaurantId),
        'Cache-Control': 'no-store',
      },
    }
  );
}

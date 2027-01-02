import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import {
  assertTenantFeatureEnabled,
  isValidTenantId,
  readServerSupabaseConfig,
} from '@/src/lib/featureGuard';
import {
  sanitizeManagerNote,
  updateLocalFeedbackResolution,
} from '@/src/lib/feedbackShield';
import {
  mapCustomerFeedbackFromRow,
  type CustomerFeedbackRow,
} from '@/src/lib/supabaseMappers';
import { sanitizeText } from '@/src/lib/security';
import { assertStaffShiftPermission } from '@/src/lib/staffRbac';
import type { FeedbackResolutionStatus } from '@/src/types';

const ALLOWED_STATUSES = new Set<FeedbackResolutionStatus>([
  'open',
  'acknowledged',
  'resolved',
]);

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ restaurantId: string; feedbackId: string }> }
) {
  const { restaurantId: rawRestaurantId, feedbackId: rawFeedbackId } = await context.params;
  const restaurantId = sanitizeText(rawRestaurantId, 80);
  const feedbackId = sanitizeText(rawFeedbackId, 100);
  if (!restaurantId || !isValidTenantId(restaurantId) || !feedbackId) {
    return NextResponse.json(
      { error: 'Invalid restaurantId or feedbackId.', code: 'INVALID_PARAMS' },
      { status: 400 }
    );
  }

  const featureGate = await assertTenantFeatureEnabled(restaurantId, 'feedback_shield');
  if (!featureGate.allowed) {
    return featureGate.response;
  }

  const shiftGuard = await assertStaffShiftPermission(req, restaurantId, 'feedback:manage', {
    resource: `feedback:${feedbackId}`,
  });
  if (!shiftGuard.allowed) return shiftGuard.response;

  let body: Record<string, unknown>;
  try {
    const parsed = await req.json();
    if (!parsed || typeof parsed !== 'object') throw new Error('Invalid JSON');
    body = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON request body.', code: 'INVALID_JSON' },
      { status: 400 }
    );
  }

  const resolutionStatusRaw = body.resolutionStatus;
  let resolutionStatus: FeedbackResolutionStatus | undefined;
  if (resolutionStatusRaw !== undefined) {
    if (
      typeof resolutionStatusRaw !== 'string' ||
      !ALLOWED_STATUSES.has(resolutionStatusRaw as FeedbackResolutionStatus)
    ) {
      return NextResponse.json(
        {
          error: 'resolutionStatus must be open, acknowledged, or resolved.',
          code: 'INVALID_STATUS',
        },
        { status: 400 }
      );
    }
    resolutionStatus = resolutionStatusRaw as FeedbackResolutionStatus;
  }

  const managerNote =
    body.managerNote !== undefined ? sanitizeManagerNote(body.managerNote) : undefined;

  const supabaseConfig = readServerSupabaseConfig();
  if (!supabaseConfig) {
    const updated = updateLocalFeedbackResolution(restaurantId, feedbackId, {
      resolutionStatus,
      managerNote,
      resolvedBy: 'Owner',
    });
    if (!updated.ok) {
      return NextResponse.json(
        {
          error:
            updated.code === 'TENANT_SCOPE_VIOLATION'
              ? 'This feedback entry belongs to a different restaurant.'
              : 'Feedback entry not found.',
          code: updated.code,
        },
        { status: updated.code === 'TENANT_SCOPE_VIOLATION' ? 403 : 404 }
      );
    }
    return NextResponse.json(
      { mode: 'local', feedback: updated.feedback },
      { status: 200 }
    );
  }

  const authHeader = req.headers.get('authorization') || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    return NextResponse.json(
      { error: 'Authentication required.', code: 'UNAUTHORIZED' },
      { status: 401 }
    );
  }

  const supabase = createClient(supabaseConfig.url, supabaseConfig.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });

  const { data: userData, error: userErr } = await supabase.auth.getUser(token);
  if (userErr || !userData?.user) {
    return NextResponse.json(
      { error: 'Invalid or expired session.', code: 'UNAUTHORIZED' },
      { status: 401 }
    );
  }

  const { data: staffRows, error: staffErr } = await supabase
    .from('restaurant_staff')
    .select('restaurant_id, role')
    .eq('user_id', userData.user.id);

  if (staffErr || !staffRows) {
    return NextResponse.json(
      { error: 'Could not verify staff permissions.', code: 'FORBIDDEN' },
      { status: 403 }
    );
  }

  const isAuthorized = staffRows.some(
    (s) => s.role === 'super_admin' || s.restaurant_id === restaurantId
  );
  if (!isAuthorized) {
    return NextResponse.json(
      { error: 'Forbidden for this restaurant.', code: 'FORBIDDEN' },
      { status: 403 }
    );
  }

  const { data: existingRow } = await supabase
    .from('customer_feedback')
    .select('id, restaurant_id')
    .eq('id', feedbackId)
    .maybeSingle();

  if (!existingRow) {
    return NextResponse.json(
      { error: 'Feedback entry not found.', code: 'NOT_FOUND' },
      { status: 404 }
    );
  }
  if ((existingRow as { restaurant_id: string }).restaurant_id !== restaurantId) {
    return NextResponse.json(
      {
        error: 'This feedback entry belongs to a different restaurant.',
        code: 'TENANT_SCOPE_VIOLATION',
      },
      { status: 403 }
    );
  }

  const now = new Date().toISOString();
  const patch: Record<string, unknown> = { updated_at: now };
  if (resolutionStatus !== undefined) {
    patch.resolution_status = resolutionStatus;
    patch.resolved_at = resolutionStatus === 'resolved' ? now : null;
    patch.resolved_by = resolutionStatus === 'resolved' ? userData.user.id : null;
  }
  if (managerNote !== undefined) {
    patch.manager_note = managerNote;
  }

  const { data: updatedRow, error: updateErr } = await supabase
    .from('customer_feedback')
    .update(patch)
    .eq('id', feedbackId)
    .eq('restaurant_id', restaurantId)
    .select('*')
    .single();

  if (updateErr || !updatedRow) {
    return NextResponse.json(
      { error: updateErr?.message || 'Could not update feedback.', code: 'UPDATE_FAILED' },
      { status: 400 }
    );
  }

  return NextResponse.json(
    {
      mode: 'supabase',
      feedback: mapCustomerFeedbackFromRow(updatedRow as CustomerFeedbackRow),
    },
    { status: 200 }
  );
}

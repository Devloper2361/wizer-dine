import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { createSeedData } from '@/src/data/seed';
import {
  assertTenantFeatureEnabled,
  isValidTenantId,
  readServerSupabaseConfig,
} from '@/src/lib/featureGuard';
import {
  updateLocalFeedbackSettings,
  validateGoogleReviewUrl,
} from '@/src/lib/feedbackShield';
import { mapRestaurantPatchToRow } from '@/src/lib/supabaseMappers';
import { sanitizeText } from '@/src/lib/security';
import { assertStaffShiftPermission } from '@/src/lib/staffRbac';
import type { FeedbackPositiveThreshold, FeedbackShieldSettings } from '@/src/types';

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ restaurantId: string }> }
) {
  const { restaurantId: rawRestaurantId } = await context.params;
  const restaurantId = sanitizeText(rawRestaurantId, 80);
  if (!restaurantId || !isValidTenantId(restaurantId)) {
    return NextResponse.json(
      { error: 'Invalid restaurantId.', code: 'INVALID_RESTAURANT_ID' },
      { status: 400 }
    );
  }

  const featureGate = await assertTenantFeatureEnabled(restaurantId, 'feedback_shield');
  if (!featureGate.allowed) {
    return featureGate.response;
  }

  const shiftGuard = await assertStaffShiftPermission(req, restaurantId, 'settings:edit', {
    resource: 'feedback:settings',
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

  const patch: Partial<FeedbackShieldSettings> = {};

  if (body.googleReviewUrl !== undefined) {
    const urlCheck = validateGoogleReviewUrl(body.googleReviewUrl);
    if (!urlCheck.valid) {
      return NextResponse.json(
        { error: urlCheck.error, code: urlCheck.code },
        { status: 400 }
      );
    }
    patch.googleReviewUrl = urlCheck.url;
  }

  if (body.feedbackPositiveThreshold !== undefined) {
    const threshold = Number(body.feedbackPositiveThreshold);
    if (threshold !== 4 && threshold !== 5) {
      return NextResponse.json(
        {
          error: 'feedbackPositiveThreshold must be 4 or 5.',
          code: 'INVALID_THRESHOLD',
        },
        { status: 400 }
      );
    }
    patch.feedbackPositiveThreshold = threshold as FeedbackPositiveThreshold;
  }

  if (body.feedbackShieldEnabled !== undefined) {
    if (typeof body.feedbackShieldEnabled !== 'boolean') {
      return NextResponse.json(
        {
          error: 'feedbackShieldEnabled must be a boolean.',
          code: 'INVALID_FLAG',
        },
        { status: 400 }
      );
    }
    patch.feedbackShieldEnabled = body.feedbackShieldEnabled;
  }

  const supabaseConfig = readServerSupabaseConfig();
  if (!supabaseConfig) {
    const seed = createSeedData();
    if (!seed.restaurants.some((r) => r.id === restaurantId)) {
      return NextResponse.json(
        { error: 'Restaurant not found.', code: 'RESTAURANT_NOT_FOUND' },
        { status: 404 }
      );
    }
    const updated = updateLocalFeedbackSettings(restaurantId, patch);
    return NextResponse.json(
      { mode: 'local', restaurantId, settings: updated },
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

  const patchRow = mapRestaurantPatchToRow(patch);
  const { error: updateErr } = await supabase
    .from('restaurants')
    .update(patchRow)
    .eq('id', restaurantId);

  if (updateErr) {
    return NextResponse.json(
      { error: updateErr.message, code: 'UPDATE_FAILED' },
      { status: 400 }
    );
  }

  return NextResponse.json(
    { mode: 'supabase', restaurantId, settings: patch },
    { status: 200 }
  );
}

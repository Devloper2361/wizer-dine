import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import {
  deleteLocalCoupon,
  getLocalCouponById,
  getLocalCoupons,
  updateLocalCoupon,
  validateCouponPayload,
} from '@/src/lib/couponsEngine';
import {
  assertTenantFeatureEnabled,
  isValidTenantId,
  readServerSupabaseConfig,
} from '@/src/lib/featureGuard';
import { sanitizeText } from '@/src/lib/security';
import {
  mapCouponFromRow,
  mapCouponPatchToRow,
  type CouponRow,
} from '@/src/lib/supabaseMappers';

async function verifyCloudStaff(
  req: NextRequest,
  restaurantId: string,
  supabaseConfig: { url: string; anonKey: string }
) {
  const authHeader = req.headers.get('authorization') || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    return {
      ok: false as const,
      response: NextResponse.json(
        { error: 'Authentication required.', code: 'UNAUTHORIZED' },
        { status: 401 }
      ),
    };
  }

  const supabase = createClient(supabaseConfig.url, supabaseConfig.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });

  const { data: userData, error: userErr } = await supabase.auth.getUser(token);
  if (userErr || !userData?.user) {
    return {
      ok: false as const,
      response: NextResponse.json(
        { error: 'Invalid or expired session.', code: 'UNAUTHORIZED' },
        { status: 401 }
      ),
    };
  }

  const { data: staffRows, error: staffErr } = await supabase
    .from('restaurant_staff')
    .select('restaurant_id, role')
    .eq('user_id', userData.user.id);

  if (
    staffErr ||
    !staffRows ||
    !staffRows.some((s) => s.role === 'super_admin' || s.restaurant_id === restaurantId)
  ) {
    return {
      ok: false as const,
      response: NextResponse.json(
        { error: 'You do not have permission to modify coupons for this restaurant.', code: 'FORBIDDEN' },
        { status: 403 }
      ),
    };
  }

  return { ok: true as const, supabase };
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ restaurantId: string; couponId: string }> }
) {
  const { restaurantId: rawRestaurantId, couponId: rawCouponId } = await context.params;
  const restaurantId = sanitizeText(rawRestaurantId, 80);
  const couponId = sanitizeText(rawCouponId, 80);
  if (!restaurantId || !isValidTenantId(restaurantId) || !couponId) {
    return NextResponse.json(
      { error: 'Invalid restaurantId or couponId.', code: 'INVALID_PARAMS' },
      { status: 400 }
    );
  }

  const featureGate = await assertTenantFeatureEnabled(
    restaurantId,
    'coupons_auto_discounts'
  );
  if (!featureGate.allowed) {
    return featureGate.response;
  }

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON request body.', code: 'INVALID_JSON' },
      { status: 400 }
    );
  }

  const body = (rawBody && typeof rawBody === 'object' ? rawBody : {}) as Record<string, unknown>;
  const supabaseConfig = readServerSupabaseConfig();

  if (!supabaseConfig) {
    const existing = getLocalCouponById(couponId);
    if (!existing) {
      return NextResponse.json(
        { error: 'Coupon not found.', code: 'COUPON_NOT_FOUND' },
        { status: 404 }
      );
    }
    if (existing.restaurantId !== restaurantId) {
      return NextResponse.json(
        {
          error: 'Coupon does not belong to this restaurant.',
          code: 'TENANT_SCOPE_VIOLATION',
        },
        { status: 403 }
      );
    }
    const existingCodes = getLocalCoupons(restaurantId).map((c) => c.code);
    const parsed = validateCouponPayload(body, {
      isCreate: false,
      existingCodes,
      currentCode: existing.code,
    });
    if (!parsed.ok) {
      return NextResponse.json(
        { error: parsed.error, code: parsed.code },
        { status: 400 }
      );
    }
    const updated = updateLocalCoupon(restaurantId, couponId, parsed.data);
    return NextResponse.json({ mode: 'local', coupon: updated }, { status: 200 });
  }

  const auth = await verifyCloudStaff(req, restaurantId, supabaseConfig);
  if (!auth.ok) return auth.response;

  const { data: targetRow } = await auth.supabase
    .from('coupons')
    .select('*')
    .eq('id', couponId)
    .maybeSingle();

  if (!targetRow) {
    return NextResponse.json(
      { error: 'Coupon not found.', code: 'COUPON_NOT_FOUND' },
      { status: 404 }
    );
  }
  const existing = mapCouponFromRow(targetRow as CouponRow);
  if (existing.restaurantId !== restaurantId) {
    return NextResponse.json(
      {
        error: 'Coupon does not belong to this restaurant.',
        code: 'TENANT_SCOPE_VIOLATION',
      },
      { status: 403 }
    );
  }

  const { data: siblingRows } = await auth.supabase
    .from('coupons')
    .select('code')
    .eq('restaurant_id', restaurantId);
  const existingCodes = (siblingRows ?? []).map((r) => String(r.code ?? ''));
  const parsed = validateCouponPayload(body, {
    isCreate: false,
    existingCodes,
    currentCode: existing.code,
  });
  if (!parsed.ok) {
    return NextResponse.json(
      { error: parsed.error, code: parsed.code },
      { status: 400 }
    );
  }

  const patchRow = mapCouponPatchToRow(parsed.data);
  const { data: updatedRow, error } = await auth.supabase
    .from('coupons')
    .update(patchRow)
    .eq('id', couponId)
    .eq('restaurant_id', restaurantId)
    .select('*')
    .single();

  if (error || !updatedRow) {
    return NextResponse.json(
      { error: error?.message || 'Could not update coupon.', code: 'UPDATE_FAILED' },
      { status: 400 }
    );
  }

  return NextResponse.json(
    { mode: 'supabase', coupon: mapCouponFromRow(updatedRow as CouponRow) },
    { status: 200 }
  );
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ restaurantId: string; couponId: string }> }
) {
  const { restaurantId: rawRestaurantId, couponId: rawCouponId } = await context.params;
  const restaurantId = sanitizeText(rawRestaurantId, 80);
  const couponId = sanitizeText(rawCouponId, 80);
  if (!restaurantId || !isValidTenantId(restaurantId) || !couponId) {
    return NextResponse.json(
      { error: 'Invalid restaurantId or couponId.', code: 'INVALID_PARAMS' },
      { status: 400 }
    );
  }

  const featureGate = await assertTenantFeatureEnabled(
    restaurantId,
    'coupons_auto_discounts'
  );
  if (!featureGate.allowed) {
    return featureGate.response;
  }

  const supabaseConfig = readServerSupabaseConfig();
  if (!supabaseConfig) {
    const existing = getLocalCouponById(couponId);
    if (!existing) {
      return NextResponse.json(
        { error: 'Coupon not found.', code: 'COUPON_NOT_FOUND' },
        { status: 404 }
      );
    }
    if (existing.restaurantId !== restaurantId) {
      return NextResponse.json(
        {
          error: 'Coupon does not belong to this restaurant.',
          code: 'TENANT_SCOPE_VIOLATION',
        },
        { status: 403 }
      );
    }
    deleteLocalCoupon(restaurantId, couponId);
    return NextResponse.json({ mode: 'local', deleted: true, couponId }, { status: 200 });
  }

  const auth = await verifyCloudStaff(req, restaurantId, supabaseConfig);
  if (!auth.ok) return auth.response;

  const { data: targetRow } = await auth.supabase
    .from('coupons')
    .select('id, restaurant_id')
    .eq('id', couponId)
    .maybeSingle();

  if (!targetRow) {
    return NextResponse.json(
      { error: 'Coupon not found.', code: 'COUPON_NOT_FOUND' },
      { status: 404 }
    );
  }
  if (String(targetRow.restaurant_id) !== restaurantId) {
    return NextResponse.json(
      {
        error: 'Coupon does not belong to this restaurant.',
        code: 'TENANT_SCOPE_VIOLATION',
      },
      { status: 403 }
    );
  }

  const { error } = await auth.supabase
    .from('coupons')
    .delete()
    .eq('id', couponId)
    .eq('restaurant_id', restaurantId);

  if (error) {
    return NextResponse.json(
      { error: error.message || 'Could not delete coupon.', code: 'DELETE_FAILED' },
      { status: 400 }
    );
  }

  return NextResponse.json({ mode: 'supabase', deleted: true, couponId }, { status: 200 });
}

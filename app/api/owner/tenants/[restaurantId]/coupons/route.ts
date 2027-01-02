import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { createSeedData } from '@/src/data/seed';
import {
  createLocalCoupon,
  getLocalCoupons,
  validateCouponPayload,
} from '@/src/lib/couponsEngine';
import {
  assertTenantFeatureEnabled,
  isValidTenantId,
  readServerSupabaseConfig,
} from '@/src/lib/featureGuard';
import { sanitizeText } from '@/src/lib/security';
import { assertStaffShiftPermission } from '@/src/lib/staffRbac';
import {
  mapCouponFromRow,
  mapCouponToInsertRow,
  type CouponRow,
} from '@/src/lib/supabaseMappers';
import type { Coupon } from '@/src/types';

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
        { error: 'You do not have permission to manage coupons for this restaurant.', code: 'FORBIDDEN' },
        { status: 403 }
      ),
    };
  }

  return { ok: true as const, supabase };
}

export async function GET(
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

  const featureGate = await assertTenantFeatureEnabled(
    restaurantId,
    'coupons_auto_discounts'
  );
  if (!featureGate.allowed) {
    return featureGate.response;
  }

  const shiftGuard = await assertStaffShiftPermission(req, restaurantId, 'coupons:manage', {
    resource: 'coupons:list',
  });
  if (!shiftGuard.allowed) return shiftGuard.response;

  const supabaseConfig = readServerSupabaseConfig();
  if (!supabaseConfig) {
    const seed = createSeedData();
    if (!seed.restaurants.some((r) => r.id === restaurantId)) {
      return NextResponse.json(
        { error: 'Restaurant not found.', code: 'RESTAURANT_NOT_FOUND' },
        { status: 404 }
      );
    }
    return NextResponse.json(
      { mode: 'local', coupons: getLocalCoupons(restaurantId) },
      { status: 200 }
    );
  }

  const auth = await verifyCloudStaff(req, restaurantId, supabaseConfig);
  if (!auth.ok) return auth.response;

  const { data, error } = await auth.supabase
    .from('coupons')
    .select('*')
    .eq('restaurant_id', restaurantId)
    .order('created_at', { ascending: false });

  if (error) {
    return NextResponse.json(
      { error: error.message || 'Could not load coupons.', code: 'COUPONS_LOAD_FAILED' },
      { status: 400 }
    );
  }

  return NextResponse.json(
    {
      mode: 'supabase',
      coupons: ((data ?? []) as CouponRow[]).map(mapCouponFromRow),
    },
    { status: 200 }
  );
}

export async function POST(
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

  const featureGate = await assertTenantFeatureEnabled(
    restaurantId,
    'coupons_auto_discounts'
  );
  if (!featureGate.allowed) {
    return featureGate.response;
  }

  const shiftGuard = await assertStaffShiftPermission(req, restaurantId, 'coupons:manage', {
    resource: 'coupons:create',
  });
  if (!shiftGuard.allowed) return shiftGuard.response;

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
    const seed = createSeedData();
    if (!seed.restaurants.some((r) => r.id === restaurantId)) {
      return NextResponse.json(
        { error: 'Restaurant not found.', code: 'RESTAURANT_NOT_FOUND' },
        { status: 404 }
      );
    }
    const existingCodes = getLocalCoupons(restaurantId).map((c) => c.code);
    const parsed = validateCouponPayload(body, { isCreate: true, existingCodes });
    if (!parsed.ok) {
      return NextResponse.json(
        { error: parsed.error, code: parsed.code },
        { status: 400 }
      );
    }
    const created = createLocalCoupon(restaurantId, {
      code: parsed.data.code!,
      title: parsed.data.title ?? '',
      description: parsed.data.description ?? '',
      discountType: parsed.data.discountType!,
      value: parsed.data.value!,
      maxDiscount: parsed.data.maxDiscount ?? 0,
      minOrderAmount: parsed.data.minOrderAmount ?? 0,
      isAutoApply: Boolean(parsed.data.isAutoApply ?? false),
      isHappyHour: Boolean(parsed.data.isHappyHour ?? false),
      happyHourStart: parsed.data.happyHourStart ?? '',
      happyHourEnd: parsed.data.happyHourEnd ?? '',
      activeDays: parsed.data.activeDays ?? [0, 1, 2, 3, 4, 5, 6],
      applicableOrderTypes: parsed.data.applicableOrderTypes ?? [],
      usageLimit: parsed.data.usageLimit ?? 0,
      usageCount: 0,
      startsAt: parsed.data.startsAt ?? null,
      expiresAt: parsed.data.expiresAt ?? null,
      priority: parsed.data.priority ?? 0,
      isActive: parsed.data.isActive !== false,
    });
    return NextResponse.json({ mode: 'local', coupon: created }, { status: 201 });
  }

  const auth = await verifyCloudStaff(req, restaurantId, supabaseConfig);
  if (!auth.ok) return auth.response;

  const { data: existingRows } = await auth.supabase
    .from('coupons')
    .select('code')
    .eq('restaurant_id', restaurantId);
  const existingCodes = (existingRows ?? []).map((r) => String(r.code ?? ''));
  const parsed = validateCouponPayload(body, { isCreate: true, existingCodes });
  if (!parsed.ok) {
    return NextResponse.json(
      { error: parsed.error, code: parsed.code },
      { status: 400 }
    );
  }

  const newCoupon: Coupon = {
    id: `cpn_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    restaurantId,
    code: parsed.data.code!,
    title: parsed.data.title ?? '',
    description: parsed.data.description ?? '',
    discountType: parsed.data.discountType!,
    value: parsed.data.value!,
    maxDiscount: parsed.data.maxDiscount ?? 0,
    minOrderAmount: parsed.data.minOrderAmount ?? 0,
    isAutoApply: Boolean(parsed.data.isAutoApply ?? false),
    isHappyHour: Boolean(parsed.data.isHappyHour ?? false),
    happyHourStart: parsed.data.happyHourStart ?? '',
    happyHourEnd: parsed.data.happyHourEnd ?? '',
    activeDays: parsed.data.activeDays ?? [0, 1, 2, 3, 4, 5, 6],
    applicableOrderTypes: parsed.data.applicableOrderTypes ?? [],
    usageLimit: parsed.data.usageLimit ?? 0,
    usageCount: 0,
    startsAt: parsed.data.startsAt ?? null,
    expiresAt: parsed.data.expiresAt ?? null,
    priority: parsed.data.priority ?? 0,
    isActive: parsed.data.isActive !== false,
    createdAt: new Date().toISOString(),
  };

  const { data: inserted, error } = await auth.supabase
    .from('coupons')
    .insert(mapCouponToInsertRow(newCoupon))
    .select('*')
    .single();

  if (error || !inserted) {
    return NextResponse.json(
      { error: error?.message || 'Could not create coupon.', code: 'CREATE_FAILED' },
      { status: 400 }
    );
  }

  return NextResponse.json(
    { mode: 'supabase', coupon: mapCouponFromRow(inserted as CouponRow) },
    { status: 201 }
  );
}

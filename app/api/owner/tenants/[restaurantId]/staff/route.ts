import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { createSeedData } from '@/src/data/seed';
import {
  assertTenantFeatureEnabled,
  isValidTenantId,
  readServerSupabaseConfig,
} from '@/src/lib/featureGuard';
import { sanitizeText } from '@/src/lib/security';
import {
  appendLocalStaffActivity,
  assertStaffShiftPermission,
  canActorManageTargetRole,
  createLocalStaffMember,
  getLocalStaffMembers,
  hashStaffPin,
  isSameOriginRequest,
  isValidStaffPin,
  isValidStaffRole,
  resolveCloudOrLocalStaffActor,
  sanitizePermissionOverrides,
  sanitizeStaffMember,
  STAFF_OWNER_PROTECTED_PERMISSIONS,
  STAFF_RBAC_FLAG_KEY,
  summarizeStaffRoster,
} from '@/src/lib/staffRbac';
import {
  mapStaffActivityLogToInsertRow,
  mapStaffMemberFromRow,
  mapStaffMemberToInsertRow,
  type StaffMemberRow,
} from '@/src/lib/supabaseMappers';
import type { StaffMember, StaffRole } from '@/src/types';

function normalizePhone(raw: unknown): string {
  return typeof raw === 'string' ? raw.replace(/[^\d+]/g, '').slice(0, 16) : '';
}

function normalizeEmail(raw: unknown): string {
  return typeof raw === 'string' ? sanitizeText(raw, 120).toLowerCase() : '';
}

function hasDisallowedOverrideEscalation(
  actorRole: string,
  targetRole: StaffRole,
  overrides: Record<string, boolean | undefined>
): boolean {
  if (actorRole === 'super_admin' || actorRole === 'owner') {
    return false;
  }
  const isFrontline =
    targetRole === 'cashier' || targetRole === 'chef' || targetRole === 'waiter';
  if (!isFrontline) return false;
  return STAFF_OWNER_PROTECTED_PERMISSIONS.some((perm) => overrides[perm] === true);
}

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
    resource: 'staff:list',
  });
  if (!permCheck.allowed) return permCheck.response;

  const supabaseConfig = readServerSupabaseConfig();
  if (!supabaseConfig) {
    const seed = createSeedData();
    if (!seed.restaurants.some((r) => r.id === restaurantId)) {
      return NextResponse.json(
        { error: 'Restaurant not found.', code: 'RESTAURANT_NOT_FOUND' },
        { status: 404 }
      );
    }
    const staff = getLocalStaffMembers(restaurantId).map((m) => sanitizeStaffMember(m));
    return NextResponse.json(
      { mode: 'local', restaurantId, staff, summary: summarizeStaffRoster(staff) },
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
    .from('restaurant_staff')
    .select('*')
    .eq('restaurant_id', restaurantId)
    .order('created_at', { ascending: true });

  if (error) {
    return NextResponse.json(
      { error: error.message || 'Could not load staff directory.', code: 'STAFF_LOAD_FAILED' },
      { status: 400 }
    );
  }

  const staff = ((data ?? []) as StaffMemberRow[])
    .filter((row) => isValidStaffRole(row.role))
    .map((row) => sanitizeStaffMember(mapStaffMemberFromRow(row)));

  return NextResponse.json(
    { mode: 'supabase', restaurantId, staff, summary: summarizeStaffRoster(staff) },
    { status: 200, headers: { 'Cache-Control': 'no-store' } }
  );
}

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

  const featureGate = await assertTenantFeatureEnabled(restaurantId, STAFF_RBAC_FLAG_KEY);
  if (!featureGate.allowed) {
    return featureGate.response;
  }

  if (!isSameOriginRequest(req.headers)) {
    return NextResponse.json(
      { error: 'Cross-origin mutation blocked.', code: 'CSRF_BLOCKED' },
      { status: 403 }
    );
  }

  const actor = await resolveCloudOrLocalStaffActor(req, restaurantId);
  if (!actor.ok) return actor.response;

  const permCheck = await assertStaffShiftPermission(req, restaurantId, 'staff:manage', {
    resource: 'staff:create',
  });
  if (!permCheck.allowed) return permCheck.response;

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
  const displayName = sanitizeText(body.displayName, 80);
  const phone = normalizePhone(body.phone);
  const email = normalizeEmail(body.email);
  const role = body.role;
  const pin = typeof body.pin === 'string' ? body.pin.trim() : '';
  const permissionOverrides = sanitizePermissionOverrides(body.permissionOverrides);
  const isActive = body.isActive !== false;

  if (!displayName || displayName.length < 2) {
    return NextResponse.json(
      { error: 'Display name must be at least 2 characters.', code: 'INVALID_DISPLAY_NAME' },
      { status: 400 }
    );
  }

  if (!isValidStaffRole(role)) {
    return NextResponse.json(
      { error: 'Invalid staff role.', code: 'INVALID_ROLE' },
      { status: 400 }
    );
  }

  if (!canActorManageTargetRole(actor.actorRole, role)) {
    return NextResponse.json(
      {
        error: 'You do not have permission to assign this role.',
        code: 'PRIVILEGE_ESCALATION_BLOCKED',
      },
      { status: 403 }
    );
  }

  if (hasDisallowedOverrideEscalation(actor.actorRole, role, permissionOverrides)) {
    return NextResponse.json(
      {
        error: 'Only owners can grant admin permissions to frontline roles.',
        code: 'PRIVILEGE_ESCALATION_BLOCKED',
      },
      { status: 403 }
    );
  }

  if (!isValidStaffPin(pin)) {
    return NextResponse.json(
      { error: 'Staff PIN must be 4 to 6 numeric digits.', code: 'INVALID_PIN_FORMAT' },
      { status: 400 }
    );
  }

  const nowIso = new Date().toISOString();
  const pinHash = hashStaffPin(pin);
  const supabaseConfig = readServerSupabaseConfig();

  if (!supabaseConfig) {
    const seed = createSeedData();
    if (!seed.restaurants.some((r) => r.id === restaurantId)) {
      return NextResponse.json(
        { error: 'Restaurant not found.', code: 'RESTAURANT_NOT_FOUND' },
        { status: 404 }
      );
    }

    const existing = getLocalStaffMembers(restaurantId);
    const duplicate = existing.some(
      (m) =>
        (phone && m.phone && m.phone.replace(/[^\d+]/g, '') === phone) ||
        (email && m.email && m.email.toLowerCase() === email)
    );
    if (duplicate) {
      return NextResponse.json(
        { error: 'A staff member with that phone or email already exists.', code: 'DUPLICATE_STAFF' },
        { status: 409 }
      );
    }

    const createdMember: StaffMember = {
      id: randomUUID(),
      userId: null,
      restaurantId,
      displayName,
      phone,
      email,
      role,
      pinHash,
      isActive,
      permissionOverrides,
      failedPinAttempts: 0,
      pinLockedUntil: null,
      lastLoginAt: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const saved = createLocalStaffMember(createdMember);
    appendLocalStaffActivity({
      restaurantId,
      staffId: actor.actorStaffId ?? saved.id,
      staffName: actor.actorName,
      staffRole: actor.actorRole,
      action: 'staff_created',
      resource: saved.id,
      details: { targetName: saved.displayName, targetRole: saved.role },
    });

    return NextResponse.json(
      { mode: 'local', member: sanitizeStaffMember(saved) },
      { status: 201 }
    );
  }

  const authHeader = req.headers.get('authorization') || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const supabase = createClient(supabaseConfig.url, supabaseConfig.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });

  const { data: existingRows } = await supabase
    .from('restaurant_staff')
    .select('id, phone, email')
    .eq('restaurant_id', restaurantId);

  const duplicate = (existingRows ?? []).some(
    (m) =>
      (phone && m.phone && String(m.phone).replace(/[^\d+]/g, '') === phone) ||
      (email && m.email && String(m.email).toLowerCase() === email)
  );
  if (duplicate) {
    return NextResponse.json(
      { error: 'A staff member with that phone or email already exists.', code: 'DUPLICATE_STAFF' },
      { status: 409 }
    );
  }

  const newMember: StaffMember = {
    id: randomUUID(),
    userId: null,
    restaurantId,
    displayName,
    phone,
    email,
    role,
    pinHash,
    isActive,
    permissionOverrides,
    failedPinAttempts: 0,
    pinLockedUntil: null,
    lastLoginAt: null,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const { data: inserted, error } = await supabase
    .from('restaurant_staff')
    .insert(mapStaffMemberToInsertRow(newMember))
    .select('*')
    .single();

  if (error || !inserted) {
    return NextResponse.json(
      { error: error?.message || 'Could not create staff member.', code: 'STAFF_CREATE_FAILED' },
      { status: 400 }
    );
  }

  await supabase.from('staff_activity_logs').insert(
    mapStaffActivityLogToInsertRow({
      restaurantId,
      staffId: actor.actorStaffId ?? null,
      staffName: actor.actorName,
      staffRole: actor.actorRole,
      action: 'staff_created',
      resource: inserted.id,
      details: { targetName: displayName, targetRole: role },
    })
  );

  return NextResponse.json(
    { mode: 'supabase', member: sanitizeStaffMember(mapStaffMemberFromRow(inserted as StaffMemberRow)) },
    { status: 201 }
  );
}

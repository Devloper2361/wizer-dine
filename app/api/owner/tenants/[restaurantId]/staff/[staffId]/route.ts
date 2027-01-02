import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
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
  deleteLocalStaffMember,
  getLocalStaffMemberById,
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
  updateLocalStaffMember,
} from '@/src/lib/staffRbac';
import {
  mapStaffActivityLogToInsertRow,
  mapStaffMemberFromRow,
  mapStaffMemberPatchToRow,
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

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ restaurantId: string; staffId: string }> }
) {
  const { restaurantId: rawRestId, staffId: rawStaffId } = await context.params;
  const restaurantId = sanitizeText(rawRestId, 80);
  const staffId = sanitizeText(rawStaffId, 80);
  if (!restaurantId || !isValidTenantId(restaurantId) || !staffId) {
    return NextResponse.json(
      { error: 'Invalid restaurantId or staffId.', code: 'INVALID_PARAMS' },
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
    resource: `staff:update:${staffId}`,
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
  const supabaseConfig = readServerSupabaseConfig();
  const nowIso = new Date().toISOString();

  if (!supabaseConfig) {
    const existing = getLocalStaffMemberById(restaurantId, staffId);
    if (!existing) {
      return NextResponse.json(
        { error: 'Staff member not found.', code: 'STAFF_NOT_FOUND' },
        { status: 404 }
      );
    }

    if (!canActorManageTargetRole(actor.actorRole, existing.role)) {
      return NextResponse.json(
        { error: 'You cannot modify this staff role.', code: 'PRIVILEGE_ESCALATION_BLOCKED' },
        { status: 403 }
      );
    }

    const patch: Partial<Omit<StaffMember, 'id' | 'restaurantId' | 'createdAt'>> = {
      updatedAt: nowIso,
    };

    if (body.displayName !== undefined) {
      const displayName = sanitizeText(body.displayName, 80);
      if (displayName.length < 2) {
        return NextResponse.json(
          { error: 'Display name must be at least 2 characters.', code: 'INVALID_DISPLAY_NAME' },
          { status: 400 }
        );
      }
      patch.displayName = displayName;
    }

    const allMembers = getLocalStaffMembers(restaurantId);
    if (body.phone !== undefined) {
      const phone = normalizePhone(body.phone);
      if (
        phone &&
        allMembers.some((m) => m.id !== staffId && m.phone.replace(/[^\d+]/g, '') === phone)
      ) {
        return NextResponse.json(
          { error: 'Another staff member already uses this phone number.', code: 'DUPLICATE_STAFF' },
          { status: 409 }
        );
      }
      patch.phone = phone;
    }

    if (body.email !== undefined) {
      const email = normalizeEmail(body.email);
      if (
        email &&
        allMembers.some((m) => m.id !== staffId && m.email.toLowerCase() === email)
      ) {
        return NextResponse.json(
          { error: 'Another staff member already uses this email.', code: 'DUPLICATE_STAFF' },
          { status: 409 }
        );
      }
      patch.email = email;
    }

    let roleChanged = false;
    const nextRole: StaffRole =
      body.role !== undefined && isValidStaffRole(body.role) ? body.role : existing.role;
    if (body.role !== undefined) {
      if (!isValidStaffRole(body.role)) {
        return NextResponse.json(
          { error: 'Invalid staff role.', code: 'INVALID_ROLE' },
          { status: 400 }
        );
      }
      if (!canActorManageTargetRole(actor.actorRole, body.role)) {
        return NextResponse.json(
          { error: 'You cannot promote staff to this role.', code: 'PRIVILEGE_ESCALATION_BLOCKED' },
          { status: 403 }
        );
      }
      roleChanged = body.role !== existing.role;
      patch.role = body.role;
    }

    let overridesChanged = false;
    if (body.permissionOverrides !== undefined) {
      const cleanOverrides = sanitizePermissionOverrides(body.permissionOverrides);
      if (hasDisallowedOverrideEscalation(actor.actorRole, nextRole, cleanOverrides)) {
        return NextResponse.json(
          {
            error: 'Only owners can grant admin permissions to frontline roles.',
            code: 'PRIVILEGE_ESCALATION_BLOCKED',
          },
          { status: 403 }
        );
      }
      patch.permissionOverrides = cleanOverrides;
      overridesChanged = true;
    }

    let deactivated = false;
    const nextIsActive = body.isActive !== undefined ? Boolean(body.isActive) : existing.isActive;
    if (body.isActive !== undefined) {
      patch.isActive = nextIsActive;
      deactivated = existing.isActive && !nextIsActive;
    }

    if (
      existing.role === 'owner' &&
      existing.isActive &&
      (nextRole !== 'owner' || !nextIsActive)
    ) {
      const activeOwners = allMembers.filter((m) => m.role === 'owner' && m.isActive).length;
      if (activeOwners <= 1) {
        return NextResponse.json(
          {
            error: 'Cannot remove or deactivate the last active Owner.',
            code: 'LAST_OWNER_PROTECTED',
          },
          { status: 409 }
        );
      }
    }

    let pinReset = false;
    if (body.pin !== undefined && body.pin !== '') {
      const rawPin = typeof body.pin === 'string' ? body.pin.trim() : '';
      if (!isValidStaffPin(rawPin)) {
        return NextResponse.json(
          { error: 'Staff PIN must be 4 to 6 numeric digits.', code: 'INVALID_PIN_FORMAT' },
          { status: 400 }
        );
      }
      patch.pinHash = hashStaffPin(rawPin);
      patch.failedPinAttempts = 0;
      patch.pinLockedUntil = null;
      pinReset = true;
    } else if (body.unlockPin === true) {
      patch.failedPinAttempts = 0;
      patch.pinLockedUntil = null;
    }

    const updated = updateLocalStaffMember(restaurantId, staffId, patch);
    if (!updated) {
      return NextResponse.json(
        { error: 'Staff member not found.', code: 'STAFF_NOT_FOUND' },
        { status: 404 }
      );
    }

    if (pinReset) {
      appendLocalStaffActivity({
        restaurantId,
        staffId: actor.actorStaffId ?? null,
        staffName: actor.actorName,
        staffRole: actor.actorRole,
        action: 'pin_reset',
        resource: updated.id,
        details: { targetName: updated.displayName },
      });
    }
    if (roleChanged || overridesChanged) {
      appendLocalStaffActivity({
        restaurantId,
        staffId: actor.actorStaffId ?? null,
        staffName: actor.actorName,
        staffRole: actor.actorRole,
        action: 'role_updated',
        resource: updated.id,
        details: {
          targetName: updated.displayName,
          role: updated.role,
          overridesChanged,
        },
      });
    }
    if (deactivated) {
      appendLocalStaffActivity({
        restaurantId,
        staffId: actor.actorStaffId ?? null,
        staffName: actor.actorName,
        staffRole: actor.actorRole,
        action: 'staff_deactivated',
        resource: updated.id,
        details: { targetName: updated.displayName },
      });
    }

    return NextResponse.json(
      { mode: 'local', member: sanitizeStaffMember(updated) },
      { status: 200 }
    );
  }

  const authHeader = req.headers.get('authorization') || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const supabase = createClient(supabaseConfig.url, supabaseConfig.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });

  const { data: existingRow, error: fetchErr } = await supabase
    .from('restaurant_staff')
    .select('*')
    .eq('id', staffId)
    .eq('restaurant_id', restaurantId)
    .maybeSingle();

  if (fetchErr || !existingRow) {
    return NextResponse.json(
      { error: 'Staff member not found.', code: 'STAFF_NOT_FOUND' },
      { status: 404 }
    );
  }

  const existing = mapStaffMemberFromRow(existingRow as StaffMemberRow);
  if (!canActorManageTargetRole(actor.actorRole, existing.role)) {
    return NextResponse.json(
      { error: 'You cannot modify this staff role.', code: 'PRIVILEGE_ESCALATION_BLOCKED' },
      { status: 403 }
    );
  }

  const { data: tenantRows } = await supabase
    .from('restaurant_staff')
    .select('id, role, is_active, phone, email')
    .eq('restaurant_id', restaurantId);
  const siblings = tenantRows ?? [];

  const patch: Partial<Omit<StaffMember, 'id' | 'restaurantId' | 'createdAt'>> = {
    updatedAt: nowIso,
  };

  if (body.displayName !== undefined) {
    const displayName = sanitizeText(body.displayName, 80);
    if (displayName.length < 2) {
      return NextResponse.json(
        { error: 'Display name must be at least 2 characters.', code: 'INVALID_DISPLAY_NAME' },
        { status: 400 }
      );
    }
    patch.displayName = displayName;
  }

  if (body.phone !== undefined) {
    const phone = normalizePhone(body.phone);
    if (
      phone &&
      siblings.some((m) => m.id !== staffId && m.phone && String(m.phone).replace(/[^\d+]/g, '') === phone)
    ) {
      return NextResponse.json(
        { error: 'Another staff member already uses this phone number.', code: 'DUPLICATE_STAFF' },
        { status: 409 }
      );
    }
    patch.phone = phone;
  }

  if (body.email !== undefined) {
    const email = normalizeEmail(body.email);
    if (
      email &&
      siblings.some((m) => m.id !== staffId && m.email && String(m.email).toLowerCase() === email)
    ) {
      return NextResponse.json(
        { error: 'Another staff member already uses this email.', code: 'DUPLICATE_STAFF' },
        { status: 409 }
      );
    }
    patch.email = email;
  }

  let roleChanged = false;
  const nextRole: StaffRole =
    body.role !== undefined && isValidStaffRole(body.role) ? body.role : existing.role;
  if (body.role !== undefined) {
    if (!isValidStaffRole(body.role)) {
      return NextResponse.json(
        { error: 'Invalid staff role.', code: 'INVALID_ROLE' },
        { status: 400 }
      );
    }
    if (!canActorManageTargetRole(actor.actorRole, body.role)) {
      return NextResponse.json(
        { error: 'You cannot promote staff to this role.', code: 'PRIVILEGE_ESCALATION_BLOCKED' },
        { status: 403 }
      );
    }
    roleChanged = body.role !== existing.role;
    patch.role = body.role;
  }

  let overridesChanged = false;
  if (body.permissionOverrides !== undefined) {
    const cleanOverrides = sanitizePermissionOverrides(body.permissionOverrides);
    if (hasDisallowedOverrideEscalation(actor.actorRole, nextRole, cleanOverrides)) {
      return NextResponse.json(
        {
          error: 'Only owners can grant admin permissions to frontline roles.',
          code: 'PRIVILEGE_ESCALATION_BLOCKED',
        },
        { status: 403 }
      );
    }
    patch.permissionOverrides = cleanOverrides;
    overridesChanged = true;
  }

  let deactivated = false;
  const nextIsActive = body.isActive !== undefined ? Boolean(body.isActive) : existing.isActive;
  if (body.isActive !== undefined) {
    patch.isActive = nextIsActive;
    deactivated = existing.isActive && !nextIsActive;
  }

  if (
    existing.role === 'owner' &&
    existing.isActive &&
    (nextRole !== 'owner' || !nextIsActive)
  ) {
    const activeOwners = siblings.filter((m) => m.role === 'owner' && m.is_active !== false).length;
    if (activeOwners <= 1) {
      return NextResponse.json(
        {
          error: 'Cannot remove or deactivate the last active Owner.',
          code: 'LAST_OWNER_PROTECTED',
        },
        { status: 409 }
      );
    }
  }

  let pinReset = false;
  if (body.pin !== undefined && body.pin !== '') {
    const rawPin = typeof body.pin === 'string' ? body.pin.trim() : '';
    if (!isValidStaffPin(rawPin)) {
      return NextResponse.json(
        { error: 'Staff PIN must be 4 to 6 numeric digits.', code: 'INVALID_PIN_FORMAT' },
        { status: 400 }
      );
    }
    patch.pinHash = hashStaffPin(rawPin);
    patch.failedPinAttempts = 0;
    patch.pinLockedUntil = null;
    pinReset = true;
  } else if (body.unlockPin === true) {
    patch.failedPinAttempts = 0;
    patch.pinLockedUntil = null;
  }

  const { data: updatedRow, error: updateErr } = await supabase
    .from('restaurant_staff')
    .update(mapStaffMemberPatchToRow(patch))
    .eq('id', staffId)
    .eq('restaurant_id', restaurantId)
    .select('*')
    .single();

  if (updateErr || !updatedRow) {
    return NextResponse.json(
      { error: updateErr?.message || 'Could not update staff member.', code: 'STAFF_UPDATE_FAILED' },
      { status: 400 }
    );
  }

  const updated = mapStaffMemberFromRow(updatedRow as StaffMemberRow);
  const logsToInsert = [];
  if (pinReset) {
    logsToInsert.push(
      mapStaffActivityLogToInsertRow({
        restaurantId,
        staffId: actor.actorStaffId ?? null,
        staffName: actor.actorName,
        staffRole: actor.actorRole,
        action: 'pin_reset',
        resource: updated.id,
        details: { targetName: updated.displayName },
      })
    );
  }
  if (roleChanged || overridesChanged) {
    logsToInsert.push(
      mapStaffActivityLogToInsertRow({
        restaurantId,
        staffId: actor.actorStaffId ?? null,
        staffName: actor.actorName,
        staffRole: actor.actorRole,
        action: 'role_updated',
        resource: updated.id,
        details: { targetName: updated.displayName, role: updated.role, overridesChanged },
      })
    );
  }
  if (deactivated) {
    logsToInsert.push(
      mapStaffActivityLogToInsertRow({
        restaurantId,
        staffId: actor.actorStaffId ?? null,
        staffName: actor.actorName,
        staffRole: actor.actorRole,
        action: 'staff_deactivated',
        resource: updated.id,
        details: { targetName: updated.displayName },
      })
    );
  }
  if (logsToInsert.length > 0) {
    await supabase.from('staff_activity_logs').insert(logsToInsert);
  }

  return NextResponse.json(
    { mode: 'supabase', member: sanitizeStaffMember(updated) },
    { status: 200 }
  );
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ restaurantId: string; staffId: string }> }
) {
  const { restaurantId: rawRestId, staffId: rawStaffId } = await context.params;
  const restaurantId = sanitizeText(rawRestId, 80);
  const staffId = sanitizeText(rawStaffId, 80);
  if (!restaurantId || !isValidTenantId(restaurantId) || !staffId) {
    return NextResponse.json(
      { error: 'Invalid restaurantId or staffId.', code: 'INVALID_PARAMS' },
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
    resource: `staff:delete:${staffId}`,
  });
  if (!permCheck.allowed) return permCheck.response;

  const supabaseConfig = readServerSupabaseConfig();
  if (!supabaseConfig) {
    const existing = getLocalStaffMemberById(restaurantId, staffId);
    if (!existing) {
      return NextResponse.json(
        { error: 'Staff member not found.', code: 'STAFF_NOT_FOUND' },
        { status: 404 }
      );
    }
    if (!canActorManageTargetRole(actor.actorRole, existing.role)) {
      return NextResponse.json(
        { error: 'You cannot delete this staff role.', code: 'PRIVILEGE_ESCALATION_BLOCKED' },
        { status: 403 }
      );
    }
    if (existing.role === 'owner' && existing.isActive) {
      const activeOwners = getLocalStaffMembers(restaurantId).filter(
        (m) => m.role === 'owner' && m.isActive
      ).length;
      if (activeOwners <= 1) {
        return NextResponse.json(
          {
            error: 'Cannot remove the last active Owner.',
            code: 'LAST_OWNER_PROTECTED',
          },
          { status: 409 }
        );
      }
    }

    deleteLocalStaffMember(restaurantId, staffId);
    appendLocalStaffActivity({
      restaurantId,
      staffId: actor.actorStaffId ?? null,
      staffName: actor.actorName,
      staffRole: actor.actorRole,
      action: 'staff_deactivated',
      resource: staffId,
      details: { targetName: existing.displayName, deleted: true },
    });

    return NextResponse.json(
      { mode: 'local', deleted: true, id: staffId },
      { status: 200 }
    );
  }

  const authHeader = req.headers.get('authorization') || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const supabase = createClient(supabaseConfig.url, supabaseConfig.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });

  const { data: existingRow } = await supabase
    .from('restaurant_staff')
    .select('*')
    .eq('id', staffId)
    .eq('restaurant_id', restaurantId)
    .maybeSingle();

  if (!existingRow) {
    return NextResponse.json(
      { error: 'Staff member not found.', code: 'STAFF_NOT_FOUND' },
      { status: 404 }
    );
  }

  const existing = mapStaffMemberFromRow(existingRow as StaffMemberRow);
  if (!canActorManageTargetRole(actor.actorRole, existing.role)) {
    return NextResponse.json(
      { error: 'You cannot delete this staff role.', code: 'PRIVILEGE_ESCALATION_BLOCKED' },
      { status: 403 }
    );
  }

  if (existing.role === 'owner' && existing.isActive) {
    const { data: ownerRows } = await supabase
      .from('restaurant_staff')
      .select('id')
      .eq('restaurant_id', restaurantId)
      .eq('role', 'owner')
      .eq('is_active', true);
    if ((ownerRows ?? []).length <= 1) {
      return NextResponse.json(
        {
          error: 'Cannot remove the last active Owner.',
          code: 'LAST_OWNER_PROTECTED',
        },
        { status: 409 }
      );
    }
  }

  const { error: deleteErr } = await supabase
    .from('restaurant_staff')
    .delete()
    .eq('id', staffId)
    .eq('restaurant_id', restaurantId);

  if (deleteErr) {
    return NextResponse.json(
      { error: deleteErr.message || 'Could not delete staff member.', code: 'STAFF_DELETE_FAILED' },
      { status: 400 }
    );
  }

  await supabase.from('staff_activity_logs').insert(
    mapStaffActivityLogToInsertRow({
      restaurantId,
      staffId: actor.actorStaffId ?? null,
      staffName: actor.actorName,
      staffRole: actor.actorRole,
      action: 'staff_deactivated',
      resource: staffId,
      details: { targetName: existing.displayName, deleted: true },
    })
  );

  return NextResponse.json(
    { mode: 'supabase', deleted: true, id: staffId },
    { status: 200 }
  );
}

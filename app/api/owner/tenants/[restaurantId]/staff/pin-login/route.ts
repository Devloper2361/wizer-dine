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
  buildPublicShiftResponsePayload,
  buildStaffShiftCookieHeader,
  getLocalStaffMemberById,
  getLocalStaffMembers,
  isSameOriginRequest,
  isStaffPinLocked,
  isValidStaffPin,
  PIN_LOCKOUT_DURATION_MS,
  PIN_MAX_FAILED_ATTEMPTS,
  signStaffShiftToken,
  STAFF_RBAC_FLAG_KEY,
  updateLocalStaffMember,
  verifyStaffPin,
} from '@/src/lib/staffRbac';
import {
  mapStaffActivityLogToInsertRow,
  mapStaffMemberFromRow,
  type StaffMemberRow,
} from '@/src/lib/supabaseMappers';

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
  const staffId = typeof body.staffId === 'string' ? sanitizeText(body.staffId, 80) : '';
  const pin = typeof body.pin === 'string' ? body.pin.trim() : '';

  if (!isValidStaffPin(pin)) {
    return NextResponse.json(
      { error: 'PIN must be 4 to 6 numeric digits.', code: 'INVALID_PIN_FORMAT' },
      { status: 400 }
    );
  }

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const supabaseConfig = readServerSupabaseConfig();

  if (!supabaseConfig) {
    if (staffId) {
      const member = getLocalStaffMemberById(restaurantId, staffId);
      if (!member) {
        return NextResponse.json(
          { error: 'Staff member not found.', code: 'STAFF_NOT_FOUND' },
          { status: 404 }
        );
      }
      if (!member.isActive) {
        return NextResponse.json(
          { error: 'This staff account is deactivated.', code: 'STAFF_INACTIVE' },
          { status: 403 }
        );
      }
      const lockState = isStaffPinLocked(member, nowMs);
      if (lockState.locked) {
        return NextResponse.json(
          {
            error: `PIN temporarily locked due to too many failed attempts. Try again in ${lockState.retryAfterSeconds}s.`,
            code: 'PIN_LOCKED_OUT',
            retryAfterSeconds: lockState.retryAfterSeconds,
          },
          {
            status: 429,
            headers: { 'Retry-After': String(lockState.retryAfterSeconds) },
          }
        );
      }

      if (!verifyStaffPin(pin, member.pinHash)) {
        const nextAttempts = (Number(member.failedPinAttempts) || 0) + 1;
        const shouldLock = nextAttempts >= PIN_MAX_FAILED_ATTEMPTS;
        const lockedUntil = shouldLock
          ? new Date(nowMs + PIN_LOCKOUT_DURATION_MS).toISOString()
          : null;
        updateLocalStaffMember(restaurantId, member.id, {
          failedPinAttempts: nextAttempts,
          pinLockedUntil: lockedUntil,
        });
        appendLocalStaffActivity({
          restaurantId,
          staffId: member.id,
          staffName: member.displayName,
          staffRole: member.role,
          action: 'pin_login_failed',
          resource: 'pin-login',
          details: { attempts: nextAttempts, locked: shouldLock },
        });
        if (shouldLock) {
          const retryAfterSeconds = Math.ceil(PIN_LOCKOUT_DURATION_MS / 1000);
          return NextResponse.json(
            {
              error: `Too many incorrect PIN attempts. Account locked for ${retryAfterSeconds}s.`,
              code: 'PIN_LOCKED_OUT',
              retryAfterSeconds,
            },
            {
              status: 429,
              headers: { 'Retry-After': String(retryAfterSeconds) },
            }
          );
        }
        return NextResponse.json(
          {
            error: 'Incorrect PIN. Please try again.',
            code: 'INVALID_PIN',
            attemptsRemaining: Math.max(0, PIN_MAX_FAILED_ATTEMPTS - nextAttempts),
          },
          { status: 401 }
        );
      }

      const updated = updateLocalStaffMember(restaurantId, member.id, {
        failedPinAttempts: 0,
        pinLockedUntil: null,
        lastLoginAt: nowIso,
      })!;

      appendLocalStaffActivity({
        restaurantId,
        staffId: updated.id,
        staffName: updated.displayName,
        staffRole: updated.role,
        action: 'pin_login',
        resource: 'pin-login',
        details: { method: 'staff_selected' },
      });

      const token = signStaffShiftToken({
        staffId: updated.id,
        restaurantId: updated.restaurantId,
        role: updated.role,
        displayName: updated.displayName,
      });

      return NextResponse.json(
        { mode: 'local', shift: buildPublicShiftResponsePayload(updated) },
        {
          status: 200,
          headers: {
            'Set-Cookie': buildStaffShiftCookieHeader(restaurantId, token),
            'Cache-Control': 'no-store',
          },
        }
      );
    }

    const activeMembers = getLocalStaffMembers(restaurantId).filter((m) => m.isActive);
    let lockedMatchRetrySec = 0;
    for (const candidate of activeMembers) {
      if (!verifyStaffPin(pin, candidate.pinHash)) continue;
      const lockState = isStaffPinLocked(candidate, nowMs);
      if (lockState.locked) {
        lockedMatchRetrySec = Math.max(lockedMatchRetrySec, lockState.retryAfterSeconds);
        continue;
      }
      const updated = updateLocalStaffMember(restaurantId, candidate.id, {
        failedPinAttempts: 0,
        pinLockedUntil: null,
        lastLoginAt: nowIso,
      })!;
      appendLocalStaffActivity({
        restaurantId,
        staffId: updated.id,
        staffName: updated.displayName,
        staffRole: updated.role,
        action: 'pin_login',
        resource: 'pin-login',
        details: { method: 'pin_only' },
      });
      const token = signStaffShiftToken({
        staffId: updated.id,
        restaurantId: updated.restaurantId,
        role: updated.role,
        displayName: updated.displayName,
      });
      return NextResponse.json(
        { mode: 'local', shift: buildPublicShiftResponsePayload(updated) },
        {
          status: 200,
          headers: {
            'Set-Cookie': buildStaffShiftCookieHeader(restaurantId, token),
            'Cache-Control': 'no-store',
          },
        }
      );
    }

    if (lockedMatchRetrySec > 0) {
      return NextResponse.json(
        {
          error: `PIN temporarily locked. Try again in ${lockedMatchRetrySec}s.`,
          code: 'PIN_LOCKED_OUT',
          retryAfterSeconds: lockedMatchRetrySec,
        },
        {
          status: 429,
          headers: { 'Retry-After': String(lockedMatchRetrySec) },
        }
      );
    }

    appendLocalStaffActivity({
      restaurantId,
      staffId: null,
      staffName: 'Unknown Staff',
      staffRole: 'unknown',
      action: 'pin_login_failed',
      resource: 'pin-login',
      details: { method: 'pin_only' },
    });

    return NextResponse.json(
      { error: 'Invalid PIN for this restaurant.', code: 'INVALID_PIN' },
      { status: 401 }
    );
  }

  const authHeader = req.headers.get('authorization') || '';
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!bearer) {
    return NextResponse.json(
      { error: 'Owner session required before PIN switching.', code: 'UNAUTHORIZED' },
      { status: 401 }
    );
  }

  const supabase = createClient(supabaseConfig.url, supabaseConfig.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${bearer}` } },
  });

  const { data: userData, error: userErr } = await supabase.auth.getUser(bearer);
  if (userErr || !userData?.user?.id) {
    return NextResponse.json(
      { error: 'Invalid or expired session.', code: 'UNAUTHORIZED' },
      { status: 401 }
    );
  }

  const { data: memberRows, error: listErr } = await supabase
    .from('restaurant_staff')
    .select('*')
    .eq('restaurant_id', restaurantId);

  if (listErr || !memberRows || memberRows.length === 0) {
    return NextResponse.json(
      { error: 'No accessible staff found for this restaurant.', code: 'FORBIDDEN' },
      { status: 403 }
    );
  }

  const candidates = (memberRows as StaffMemberRow[]).map(mapStaffMemberFromRow);

  if (staffId) {
    const member = candidates.find((m) => m.id === staffId);
    if (!member) {
      return NextResponse.json(
        { error: 'Staff member not found.', code: 'STAFF_NOT_FOUND' },
        { status: 404 }
      );
    }
    if (!member.isActive) {
      return NextResponse.json(
        { error: 'This staff account is deactivated.', code: 'STAFF_INACTIVE' },
        { status: 403 }
      );
    }
    const lockState = isStaffPinLocked(member, nowMs);
    if (lockState.locked) {
      return NextResponse.json(
        {
          error: `PIN temporarily locked due to too many failed attempts. Try again in ${lockState.retryAfterSeconds}s.`,
          code: 'PIN_LOCKED_OUT',
          retryAfterSeconds: lockState.retryAfterSeconds,
        },
        {
          status: 429,
          headers: { 'Retry-After': String(lockState.retryAfterSeconds) },
        }
      );
    }
    if (!verifyStaffPin(pin, member.pinHash)) {
      const nextAttempts = (Number(member.failedPinAttempts) || 0) + 1;
      const shouldLock = nextAttempts >= PIN_MAX_FAILED_ATTEMPTS;
      const lockedUntil = shouldLock
        ? new Date(nowMs + PIN_LOCKOUT_DURATION_MS).toISOString()
        : null;
      await supabase
        .from('restaurant_staff')
        .update({
          failed_pin_attempts: nextAttempts,
          pin_locked_until: lockedUntil,
          updated_at: nowIso,
        })
        .eq('id', member.id)
        .eq('restaurant_id', restaurantId);
      await supabase.from('staff_activity_logs').insert(
        mapStaffActivityLogToInsertRow({
          restaurantId,
          staffId: member.id,
          staffName: member.displayName,
          staffRole: member.role,
          action: 'pin_login_failed',
          resource: 'pin-login',
          details: { attempts: nextAttempts, locked: shouldLock },
        })
      );
      if (shouldLock) {
        const retryAfterSeconds = Math.ceil(PIN_LOCKOUT_DURATION_MS / 1000);
        return NextResponse.json(
          {
            error: `Too many incorrect PIN attempts. Account locked for ${retryAfterSeconds}s.`,
            code: 'PIN_LOCKED_OUT',
            retryAfterSeconds,
          },
          {
            status: 429,
            headers: { 'Retry-After': String(retryAfterSeconds) },
          }
        );
      }
      return NextResponse.json(
        {
          error: 'Incorrect PIN. Please try again.',
          code: 'INVALID_PIN',
          attemptsRemaining: Math.max(0, PIN_MAX_FAILED_ATTEMPTS - nextAttempts),
        },
        { status: 401 }
      );
    }

    await supabase
      .from('restaurant_staff')
      .update({
        failed_pin_attempts: 0,
        pin_locked_until: null,
        last_login_at: nowIso,
        updated_at: nowIso,
      })
      .eq('id', member.id)
      .eq('restaurant_id', restaurantId);

    await supabase.from('staff_activity_logs').insert(
      mapStaffActivityLogToInsertRow({
        restaurantId,
        staffId: member.id,
        staffName: member.displayName,
        staffRole: member.role,
        action: 'pin_login',
        resource: 'pin-login',
        details: { method: 'staff_selected' },
      })
    );

    const token = signStaffShiftToken({
      staffId: member.id,
      restaurantId: member.restaurantId,
      role: member.role,
      displayName: member.displayName,
    });

    return NextResponse.json(
      { mode: 'supabase', shift: buildPublicShiftResponsePayload(member) },
      {
        status: 200,
        headers: {
          'Set-Cookie': buildStaffShiftCookieHeader(restaurantId, token),
          'Cache-Control': 'no-store',
        },
      }
    );
  }

  let lockedMatchRetrySec = 0;
  for (const candidate of candidates.filter((m) => m.isActive)) {
    if (!verifyStaffPin(pin, candidate.pinHash)) continue;
    const lockState = isStaffPinLocked(candidate, nowMs);
    if (lockState.locked) {
      lockedMatchRetrySec = Math.max(lockedMatchRetrySec, lockState.retryAfterSeconds);
      continue;
    }
    await supabase
      .from('restaurant_staff')
      .update({
        failed_pin_attempts: 0,
        pin_locked_until: null,
        last_login_at: nowIso,
        updated_at: nowIso,
      })
      .eq('id', candidate.id)
      .eq('restaurant_id', restaurantId);
    await supabase.from('staff_activity_logs').insert(
      mapStaffActivityLogToInsertRow({
        restaurantId,
        staffId: candidate.id,
        staffName: candidate.displayName,
        staffRole: candidate.role,
        action: 'pin_login',
        resource: 'pin-login',
        details: { method: 'pin_only' },
      })
    );
    const token = signStaffShiftToken({
      staffId: candidate.id,
      restaurantId: candidate.restaurantId,
      role: candidate.role,
      displayName: candidate.displayName,
    });
    return NextResponse.json(
      { mode: 'supabase', shift: buildPublicShiftResponsePayload(candidate) },
      {
        status: 200,
        headers: {
          'Set-Cookie': buildStaffShiftCookieHeader(restaurantId, token),
          'Cache-Control': 'no-store',
        },
      }
    );
  }

  if (lockedMatchRetrySec > 0) {
    return NextResponse.json(
      {
        error: `PIN temporarily locked. Try again in ${lockedMatchRetrySec}s.`,
        code: 'PIN_LOCKED_OUT',
        retryAfterSeconds: lockedMatchRetrySec,
      },
      {
        status: 429,
        headers: { 'Retry-After': String(lockedMatchRetrySec) },
      }
    );
  }

  await supabase.from('staff_activity_logs').insert(
    mapStaffActivityLogToInsertRow({
      restaurantId,
      staffId: null,
      staffName: 'Unknown Staff',
      staffRole: 'unknown',
      action: 'pin_login_failed',
      resource: 'pin-login',
      details: { method: 'pin_only' },
    })
  );

  return NextResponse.json(
    { error: 'Invalid PIN for this restaurant.', code: 'INVALID_PIN' },
    { status: 401 }
  );
}

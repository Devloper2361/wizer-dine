import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { createSeedData } from '@/src/data/seed';
import {
  isTenantFeatureEnabled,
  isValidTenantId,
  readServerSupabaseConfig,
} from '@/src/lib/featureGuard';
import { sanitizeText } from '@/src/lib/security';
import {
  canActorManageTargetRole,
  DEFAULT_ROLE_PERMISSIONS,
  DEMO_STAFF_PIN_HASHES,
  formatStaffRelativeTime,
  getFirstAllowedOwnerTab,
  hasStaffPermission,
  isStaffPinLocked,
  isValidStaffPermission,
  isValidStaffPin,
  isValidStaffRole,
  LOCAL_DEMO_PIN_HINTS,
  OWNER_TAB_REQUIRED_PERMISSION,
  PIN_LOCKOUT_DURATION_MS,
  PIN_MAX_FAILED_ATTEMPTS,
  resolveEffectivePermissions,
  sanitizePermissionOverrides,
  sanitizeStaffMember,
  STAFF_OWNER_PROTECTED_PERMISSIONS,
  STAFF_PERMISSION_LABELS,
  STAFF_PERMISSIONS,
  STAFF_RBAC_FLAG_KEY,
  STAFF_ROLE_META,
  STAFF_ROLES,
  STAFF_SHIFT_TTL_SECONDS,
  summarizeStaffRoster,
} from '@/src/lib/staffRbacShared';
import type {
  StaffActivityAction,
  StaffActivityLog,
  StaffMember,
  StaffPermission,
  StaffPermissionOverrides,
  StaffRole,
  StaffShiftInfo,
} from '@/src/types';

export {
  canActorManageTargetRole,
  DEFAULT_ROLE_PERMISSIONS,
  DEMO_STAFF_PIN_HASHES,
  formatStaffRelativeTime,
  getFirstAllowedOwnerTab,
  hasStaffPermission,
  isStaffPinLocked,
  isValidStaffPermission,
  isValidStaffPin,
  isValidStaffRole,
  LOCAL_DEMO_PIN_HINTS,
  OWNER_TAB_REQUIRED_PERMISSION,
  PIN_LOCKOUT_DURATION_MS,
  PIN_MAX_FAILED_ATTEMPTS,
  resolveEffectivePermissions,
  sanitizePermissionOverrides,
  sanitizeStaffMember,
  STAFF_OWNER_PROTECTED_PERMISSIONS,
  STAFF_PERMISSION_LABELS,
  STAFF_PERMISSIONS,
  STAFF_RBAC_FLAG_KEY,
  STAFF_ROLE_META,
  STAFF_ROLES,
  STAFF_SHIFT_TTL_SECONDS,
  summarizeStaffRoster,
};

const EPHEMERAL_SECRET_KEY = '__thalideskStaffShiftSecret';

function getStaffSessionSecret(): string {
  const envSecret = process.env.STAFF_SESSION_SECRET?.trim();
  if (envSecret && envSecret.length >= 16) {
    return envSecret;
  }
  const host = globalThis as unknown as Record<string, string | undefined>;
  if (!host[EPHEMERAL_SECRET_KEY]) {
    host[EPHEMERAL_SECRET_KEY] = randomBytes(32).toString('hex');
  }
  return host[EPHEMERAL_SECRET_KEY]!;
}

export function hashStaffPin(pin: string, saltHex?: string): string {
  if (!isValidStaffPin(pin)) {
    throw new Error('Staff PIN must be 4 to 6 numeric digits.');
  }
  const salt = saltHex && /^[a-f0-9]{16,64}$/i.test(saltHex)
    ? saltHex.toLowerCase()
    : randomBytes(16).toString('hex');
  const derived = scryptSync(pin, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyStaffPin(pin: string, storedHash: string): boolean {
  if (!isValidStaffPin(pin) || typeof storedHash !== 'string') {
    return false;
  }
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') {
    return false;
  }
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex || !/^[a-f0-9]+$/i.test(expectedHex)) {
    return false;
  }
  try {
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    const derivedBuf = scryptSync(pin, salt, expectedBuf.length);
    if (derivedBuf.length !== expectedBuf.length) {
      return false;
    }
    return timingSafeEqual(derivedBuf, expectedBuf);
  } catch {
    return false;
  }
}

export interface StaffShiftTokenPayload {
  staffId: string;
  restaurantId: string;
  role: StaffRole;
  displayName: string;
  exp: number;
}

function toBase64Url(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function fromBase64Url(input: string): string {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64').toString('utf8');
}

function computeTokenSignature(encodedPayload: string): string {
  const sig = createHmac('sha256', getStaffSessionSecret())
    .update(encodedPayload)
    .digest();
  return toBase64Url(sig);
}

export function signStaffShiftToken(
  payload: Omit<StaffShiftTokenPayload, 'exp'> & { exp?: number }
): string {
  const exp =
    typeof payload.exp === 'number' && Number.isFinite(payload.exp)
      ? Math.floor(payload.exp)
      : Math.floor(Date.now() / 1000) + STAFF_SHIFT_TTL_SECONDS;
  const fullPayload: StaffShiftTokenPayload = {
    staffId: sanitizeText(payload.staffId, 80),
    restaurantId: sanitizeText(payload.restaurantId, 80),
    role: payload.role,
    displayName: sanitizeText(payload.displayName, 80),
    exp,
  };
  const encoded = toBase64Url(JSON.stringify(fullPayload));
  const sig = computeTokenSignature(encoded);
  return `${encoded}.${sig}`;
}

export function verifyStaffShiftToken(
  token: string | null | undefined,
  nowSec: number = Math.floor(Date.now() / 1000)
): StaffShiftTokenPayload | null {
  if (!token || typeof token !== 'string') return null;
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0 || dotIdx !== token.lastIndexOf('.')) return null;
  const encoded = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  if (!encoded || !sig) return null;
  const expectedSig = computeTokenSignature(encoded);
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!timingSafeEqual(sigBuf, expectedBuf)) return null;
  try {
    const parsed = JSON.parse(fromBase64Url(encoded)) as Partial<StaffShiftTokenPayload>;
    if (
      !parsed ||
      typeof parsed.staffId !== 'string' ||
      !parsed.staffId ||
      typeof parsed.restaurantId !== 'string' ||
      !isValidTenantId(parsed.restaurantId) ||
      !isValidStaffRole(parsed.role) ||
      typeof parsed.displayName !== 'string' ||
      typeof parsed.exp !== 'number' ||
      !Number.isFinite(parsed.exp)
    ) {
      return null;
    }
    if (parsed.exp <= nowSec) return null;
    return {
      staffId: parsed.staffId,
      restaurantId: parsed.restaurantId,
      role: parsed.role,
      displayName: parsed.displayName,
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

export const STAFF_SHIFT_COOKIE_PREFIX = 'thalidesk_staff_shift_';

export function getStaffShiftCookieName(restaurantId: string): string {
  return `${STAFF_SHIFT_COOKIE_PREFIX}${restaurantId.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
}

export function parseCookiesHeader(cookieHeader: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const rawVal = part.slice(eqIdx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(rawVal);
    } catch {
      out[key] = rawVal;
    }
  }
  return out;
}

export interface ParsedShiftCookieResult {
  present: boolean;
  token: string | null;
  payload: StaffShiftTokenPayload | null;
  isCrossTenant: boolean;
}

export function readStaffShiftCookie(
  headers: Headers,
  restaurantId: string
): ParsedShiftCookieResult {
  const cookies = parseCookiesHeader(headers.get('cookie'));
  const expectedName = getStaffShiftCookieName(restaurantId);
  const directToken = cookies[expectedName];
  if (directToken) {
    const payload = verifyStaffShiftToken(directToken);
    return {
      present: true,
      token: directToken,
      payload,
      isCrossTenant: Boolean(payload && payload.restaurantId !== restaurantId),
    };
  }
  for (const [name, value] of Object.entries(cookies)) {
    if (!name.startsWith(STAFF_SHIFT_COOKIE_PREFIX) || !value) continue;
    const payload = verifyStaffShiftToken(value);
    if (payload && payload.restaurantId !== restaurantId) {
      return { present: true, token: value, payload, isCrossTenant: true };
    }
  }
  return { present: false, token: null, payload: null, isCrossTenant: false };
}

export function buildStaffShiftCookieHeader(
  restaurantId: string,
  token: string
): string {
  const name = getStaffShiftCookieName(restaurantId);
  const parts = [
    `${name}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${STAFF_SHIFT_TTL_SECONDS}`,
  ];
  if (process.env.NODE_ENV === 'production') {
    parts.push('Secure');
  }
  return parts.join('; ');
}

export function buildClearStaffShiftCookieHeader(restaurantId: string): string {
  const name = getStaffShiftCookieName(restaurantId);
  const parts = [`${name}=`, 'Path=/', 'HttpOnly', 'SameSite=Lax', 'Max-Age=0'];
  if (process.env.NODE_ENV === 'production') {
    parts.push('Secure');
  }
  return parts.join('; ');
}

export function isSameOriginRequest(headers: Headers): boolean {
  const origin = headers.get('origin');
  if (!origin) return true;
  if (headers.get('x-requested-with')) return true;
  const rawHost =
    (headers.get('x-forwarded-host') || headers.get('host') || '')
      .split(',')[0]
      ?.trim()
      .toLowerCase() ?? '';
  if (!rawHost) return true;
  try {
    const parsed = new URL(origin);
    return parsed.host.toLowerCase() === rawHost;
  } catch {
    return false;
  }
}

const LOCAL_STAFF_STORE_KEY = '__thalideskLocalStaffMembers';
const LOCAL_STAFF_LOGS_KEY = '__thalideskLocalStaffLogs';

function getLocalStaffMap(): Map<string, StaffMember[]> {
  const host = globalThis as unknown as Record<string, Map<string, StaffMember[]> | undefined>;
  if (!host[LOCAL_STAFF_STORE_KEY]) {
    host[LOCAL_STAFF_STORE_KEY] = new Map<string, StaffMember[]>();
  }
  return host[LOCAL_STAFF_STORE_KEY]!;
}

function getLocalLogsMap(): Map<string, StaffActivityLog[]> {
  const host = globalThis as unknown as Record<string, Map<string, StaffActivityLog[]> | undefined>;
  if (!host[LOCAL_STAFF_LOGS_KEY]) {
    host[LOCAL_STAFF_LOGS_KEY] = new Map<string, StaffActivityLog[]>();
  }
  return host[LOCAL_STAFF_LOGS_KEY]!;
}

function ensureLocalStaffSeeded(restaurantId: string): StaffMember[] {
  const map = getLocalStaffMap();
  const existing = map.get(restaurantId);
  if (existing) return existing;
  const seed = createSeedData();
  const seeded = (seed.staffMembers ?? [])
    .filter((m) => m.restaurantId === restaurantId)
    .map((m) => ({ ...m, permissionOverrides: { ...m.permissionOverrides } }));
  map.set(restaurantId, seeded);
  return seeded;
}

function ensureLocalLogsSeeded(restaurantId: string): StaffActivityLog[] {
  const map = getLocalLogsMap();
  const existing = map.get(restaurantId);
  if (existing) return existing;
  const seed = createSeedData();
  const seeded = (seed.staffActivityLogs ?? [])
    .filter((l) => l.restaurantId === restaurantId)
    .map((l) => ({ ...l, details: { ...l.details } }))
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  map.set(restaurantId, seeded);
  return seeded;
}

export function getLocalStaffMembers(restaurantId: string): StaffMember[] {
  return ensureLocalStaffSeeded(restaurantId).map((m) => ({
    ...m,
    permissionOverrides: { ...m.permissionOverrides },
  }));
}

export function getLocalStaffMemberById(
  restaurantId: string,
  staffId: string
): StaffMember | undefined {
  const found = ensureLocalStaffSeeded(restaurantId).find((m) => m.id === staffId);
  if (!found) return undefined;
  return { ...found, permissionOverrides: { ...found.permissionOverrides } };
}

export function createLocalStaffMember(member: StaffMember): StaffMember {
  const list = ensureLocalStaffSeeded(member.restaurantId);
  const copy: StaffMember = { ...member, permissionOverrides: { ...member.permissionOverrides } };
  list.push(copy);
  return { ...copy, permissionOverrides: { ...copy.permissionOverrides } };
}

export function updateLocalStaffMember(
  restaurantId: string,
  staffId: string,
  patch: Partial<Omit<StaffMember, 'id' | 'restaurantId' | 'createdAt'>>
): StaffMember | null {
  const list = ensureLocalStaffSeeded(restaurantId);
  const idx = list.findIndex((m) => m.id === staffId);
  if (idx === -1) return null;
  const current = list[idx];
  const updated: StaffMember = {
    ...current,
    ...patch,
    permissionOverrides:
      patch.permissionOverrides !== undefined
        ? sanitizePermissionOverrides(patch.permissionOverrides)
        : { ...current.permissionOverrides },
    updatedAt: patch.updatedAt ?? new Date().toISOString(),
  };
  list[idx] = updated;
  return { ...updated, permissionOverrides: { ...updated.permissionOverrides } };
}

export function deleteLocalStaffMember(
  restaurantId: string,
  staffId: string
): StaffMember | null {
  const list = ensureLocalStaffSeeded(restaurantId);
  const idx = list.findIndex((m) => m.id === staffId);
  if (idx === -1) return null;
  const [removed] = list.splice(idx, 1);
  return removed;
}

export function appendLocalStaffActivity(params: {
  restaurantId: string;
  staffId?: string | null;
  staffName: string;
  staffRole: string;
  action: StaffActivityAction | string;
  resource?: string;
  details?: Record<string, unknown>;
}): StaffActivityLog {
  const logs = ensureLocalLogsSeeded(params.restaurantId);
  const entry: StaffActivityLog = {
    id: `sal_${randomBytes(8).toString('hex')}`,
    restaurantId: params.restaurantId,
    staffId: params.staffId ?? null,
    staffName: sanitizeText(params.staffName, 80),
    staffRole: sanitizeText(params.staffRole, 32),
    action: sanitizeText(params.action, 48),
    resource: sanitizeText(params.resource ?? '', 80),
    details: params.details ?? {},
    createdAt: new Date().toISOString(),
  };
  logs.unshift(entry);
  if (logs.length > 200) logs.length = 200;
  return entry;
}

export function getLocalStaffActivity(
  restaurantId: string,
  limit: number = 50
): StaffActivityLog[] {
  const safeLimit = Math.max(1, Math.min(200, Math.floor(limit) || 50));
  return ensureLocalLogsSeeded(restaurantId)
    .slice(0, safeLimit)
    .map((l) => ({ ...l, details: { ...l.details } }));
}

export function resetLocalStaffState(restaurantId?: string): void {
  const staffMap = getLocalStaffMap();
  const logsMap = getLocalLogsMap();
  if (!restaurantId) {
    staffMap.clear();
    logsMap.clear();
    return;
  }
  staffMap.delete(restaurantId);
  logsMap.delete(restaurantId);
}

export type StaffShiftPermissionResult =
  | {
      allowed: true;
      mode: 'flag_off' | 'owner_session' | 'shift_cookie';
      shift?: StaffShiftInfo;
    }
  | {
      allowed: false;
      response: NextResponse;
    };

export async function assertStaffShiftPermission(
  req: Request,
  restaurantId: string,
  permission: StaffPermission,
  options?: { resource?: string }
): Promise<StaffShiftPermissionResult> {
  const enabled = await isTenantFeatureEnabled(restaurantId, STAFF_RBAC_FLAG_KEY);
  if (!enabled) return { allowed: true, mode: 'flag_off' };

  const parsedCookie = readStaffShiftCookie(req.headers, restaurantId);
  if (!parsedCookie.present) return { allowed: true, mode: 'owner_session' };

  if (parsedCookie.isCrossTenant) {
    return {
      allowed: false,
      response: NextResponse.json(
        { error: 'Cross-tenant staff shift cookie denied.', code: 'TENANT_SCOPE_VIOLATION' },
        { status: 403 }
      ),
    };
  }

  if (!parsedCookie.payload) {
    return {
      allowed: false,
      response: NextResponse.json(
        { error: 'Invalid or expired staff shift session. Please unlock with your PIN.', code: 'STAFF_SESSION_INVALID' },
        { status: 401 }
      ),
    };
  }

  const method = req.method?.toUpperCase() || 'GET';
  if (
    (method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE') &&
    !isSameOriginRequest(req.headers)
  ) {
    return {
      allowed: false,
      response: NextResponse.json(
        { error: 'Cross-origin mutation blocked.', code: 'CSRF_BLOCKED' },
        { status: 403 }
      ),
    };
  }

  const payload = parsedCookie.payload;
  const supabaseConfig = readServerSupabaseConfig();
  let staffRecord: {
    id: string;
    restaurantId: string;
    displayName: string;
    role: StaffRole;
    isActive: boolean;
    permissionOverrides: StaffPermissionOverrides;
  } | null = null;

  if (!supabaseConfig) {
    const local = getLocalStaffMemberById(restaurantId, payload.staffId);
    if (local) {
      staffRecord = {
        id: local.id,
        restaurantId: local.restaurantId,
        displayName: local.displayName,
        role: local.role,
        isActive: local.isActive,
        permissionOverrides: local.permissionOverrides,
      };
    }
  } else {
    const authHeader = req.headers.get('authorization') || '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const supabase = createClient(supabaseConfig.url, supabaseConfig.anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      ...(bearer ? { global: { headers: { Authorization: `Bearer ${bearer}` } } } : {}),
    });
    const { data, error } = await supabase
      .from('restaurant_staff')
      .select('id, restaurant_id, display_name, role, is_active, permission_overrides')
      .eq('id', payload.staffId)
      .eq('restaurant_id', restaurantId)
      .maybeSingle();

    if (!error && data && isValidStaffRole(data.role)) {
      staffRecord = {
        id: data.id,
        restaurantId: data.restaurant_id,
        displayName: data.display_name || payload.displayName,
        role: data.role,
        isActive: Boolean(data.is_active),
        permissionOverrides: sanitizePermissionOverrides(data.permission_overrides),
      };
    }
  }

  if (!staffRecord || !staffRecord.isActive) {
    return {
      allowed: false,
      response: NextResponse.json(
        { error: 'This staff shift has been deactivated. Please sign in again.', code: 'STAFF_SESSION_REVOKED' },
        { status: 401 }
      ),
    };
  }

  const effectivePermissions = resolveEffectivePermissions(
    staffRecord.role,
    staffRecord.permissionOverrides
  );
  if (!effectivePermissions.includes(permission)) {
    if (!supabaseConfig) {
      appendLocalStaffActivity({
        restaurantId,
        staffId: staffRecord.id,
        staffName: staffRecord.displayName,
        staffRole: staffRecord.role,
        action: 'permission_denied',
        resource: options?.resource ?? permission,
        details: { requiredPermission: permission, method },
      });
    }
    return {
      allowed: false,
      response: NextResponse.json(
        {
          error: `Your current role (${STAFF_ROLE_META[staffRecord.role].label}) does not have permission for this action.`,
          code: 'INSUFFICIENT_STAFF_PERMISSION',
          requiredPermission: permission,
          role: staffRecord.role,
        },
        { status: 403 }
      ),
    };
  }

  return {
    allowed: true,
    mode: 'shift_cookie',
    shift: {
      staffId: staffRecord.id,
      restaurantId: staffRecord.restaurantId,
      displayName: staffRecord.displayName,
      role: staffRecord.role,
      permissions: effectivePermissions,
      exp: payload.exp,
    },
  };
}

export async function resolveCloudOrLocalStaffActor(
  req: Request,
  restaurantId: string
): Promise<
  | {
      ok: true;
      mode: 'local' | 'supabase';
      actorRole: 'super_admin' | StaffRole;
      actorUserId?: string;
      actorStaffId?: string | null;
      actorName: string;
    }
  | { ok: false; response: NextResponse }
> {
  const supabaseConfig = readServerSupabaseConfig();
  const parsedCookie = readStaffShiftCookie(req.headers, restaurantId);
  if (parsedCookie.isCrossTenant) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Cross-tenant staff shift cookie denied.', code: 'TENANT_SCOPE_VIOLATION' },
        { status: 403 }
      ),
    };
  }

  if (!supabaseConfig) {
    if (parsedCookie.present && parsedCookie.payload) {
      const localMember = getLocalStaffMemberById(restaurantId, parsedCookie.payload.staffId);
      if (!localMember || !localMember.isActive) {
        return {
          ok: false,
          response: NextResponse.json(
            { error: 'Staff session revoked.', code: 'STAFF_SESSION_REVOKED' },
            { status: 401 }
          ),
        };
      }
      return {
        ok: true,
        mode: 'local',
        actorRole: localMember.role,
        actorStaffId: localMember.id,
        actorName: localMember.displayName,
      };
    }
    return {
      ok: true,
      mode: 'local',
      actorRole: 'owner',
      actorStaffId: null,
      actorName: 'Owner',
    };
  }

  const authHeader = req.headers.get('authorization') || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    return {
      ok: false,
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
  if (userErr || !userData?.user?.id) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Invalid or expired session.', code: 'UNAUTHORIZED' },
        { status: 401 }
      ),
    };
  }

  const { data: rows, error: staffErr } = await supabase
    .from('restaurant_staff')
    .select('id, restaurant_id, display_name, role, is_active')
    .eq('user_id', userData.user.id);

  if (staffErr || !rows || rows.length === 0) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'You do not have access to this restaurant.', code: 'TENANT_SCOPE_VIOLATION' },
        { status: 403 }
      ),
    };
  }

  const superAdmin = rows.find((r) => r.role === 'super_admin' && r.is_active !== false);
  const matching = rows.find(
    (r) => r.restaurant_id === restaurantId && r.is_active !== false
  );

  if (!superAdmin && !matching) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Cross-tenant access denied.', code: 'TENANT_SCOPE_VIOLATION' },
        { status: 403 }
      ),
    };
  }

  if (parsedCookie.present && parsedCookie.payload) {
    const { data: shiftRow } = await supabase
      .from('restaurant_staff')
      .select('id, display_name, role, is_active')
      .eq('id', parsedCookie.payload.staffId)
      .eq('restaurant_id', restaurantId)
      .maybeSingle();

    if (!shiftRow || !shiftRow.is_active || !isValidStaffRole(shiftRow.role)) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: 'Staff session revoked.', code: 'STAFF_SESSION_REVOKED' },
          { status: 401 }
        ),
      };
    }

    return {
      ok: true,
      mode: 'supabase',
      actorRole: shiftRow.role,
      actorUserId: userData.user.id,
      actorStaffId: shiftRow.id,
      actorName: shiftRow.display_name || parsedCookie.payload.displayName,
    };
  }

  if (superAdmin) {
    return {
      ok: true,
      mode: 'supabase',
      actorRole: 'super_admin',
      actorUserId: userData.user.id,
      actorStaffId: superAdmin.id,
      actorName: superAdmin.display_name || 'Super Admin',
    };
  }

  const role = isValidStaffRole(matching!.role) ? matching!.role : 'waiter';
  return {
    ok: true,
    mode: 'supabase',
    actorRole: role,
    actorUserId: userData.user.id,
    actorStaffId: matching!.id,
    actorName: matching!.display_name || STAFF_ROLE_META[role].label,
  };
}

export function buildPublicShiftResponsePayload(member: {
  id: string;
  restaurantId: string;
  displayName: string;
  role: StaffRole;
  permissionOverrides: StaffPermissionOverrides;
}): StaffShiftInfo {
  return {
    staffId: member.id,
    restaurantId: member.restaurantId,
    displayName: member.displayName,
    role: member.role,
    permissions: resolveEffectivePermissions(member.role, member.permissionOverrides),
  };
}

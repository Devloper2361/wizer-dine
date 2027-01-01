import { NextResponse } from 'next/server';
import { createSeedData } from '@/src/data/seed';
import { sanitizeText } from '@/src/lib/security';
import type {
  BillingStatus,
  ImpersonationSession,
  SuperAdminAuditAction,
  SuperAdminAuditLog,
} from '@/src/types';

export const IMPERSONATION_COOKIE_NAME = 'thalidesk_impersonation';
export const IMPERSONATION_TTL_MS = 30 * 60 * 1000; // 30 minutes
export const BILLING_SUSPENDED_MESSAGE =
  'Ordering is temporarily unavailable for this restaurant.';
export const BILLING_SUSPENDED_CODE = 'TENANT_BILLING_SUSPENDED';

const ALLOWED_BILLING_STATUSES: ReadonlySet<BillingStatus> = new Set([
  'active',
  'past_due',
  'suspended',
]);

export interface LocalBillingRecord {
  billingStatus: BillingStatus;
  suspendedReason: string;
  suspendedAt: string | null;
  suspendedBy: string;
}

interface LocalSuperAdminState {
  auditLogs: SuperAdminAuditLog[];
  billingByTenant: Map<string, LocalBillingRecord>;
  activeSession: ImpersonationSession | null;
}

const LOCAL_SUPERADMIN_STORE_KEY = '__thalideskSuperAdminState';

function getLocalSuperAdminStore(): LocalSuperAdminState {
  const host = globalThis as unknown as Record<string, LocalSuperAdminState | undefined>;
  if (!host[LOCAL_SUPERADMIN_STORE_KEY]) {
    host[LOCAL_SUPERADMIN_STORE_KEY] = {
      auditLogs: [],
      billingByTenant: new Map<string, LocalBillingRecord>(),
      activeSession: null,
    };
  }
  return host[LOCAL_SUPERADMIN_STORE_KEY]!;
}

export function isValidBillingStatus(value: unknown): value is BillingStatus {
  return (
    typeof value === 'string' &&
    ALLOWED_BILLING_STATUSES.has(value.trim() as BillingStatus)
  );
}

export function normalizeBillingStatus(
  value: unknown,
  fallback: BillingStatus = 'active'
): BillingStatus {
  if (typeof value === 'string') {
    const trimmed = value.trim() as BillingStatus;
    if (ALLOWED_BILLING_STATUSES.has(trimmed)) {
      return trimmed;
    }
  }
  return fallback;
}

export function checkBillingAllowsPublicWrites(
  billingStatus: unknown
): { allowed: true } | { allowed: false; response: NextResponse } {
  if (normalizeBillingStatus(billingStatus, 'active') === 'suspended') {
    return {
      allowed: false,
      response: createBillingSuspendedResponse(),
    };
  }
  return { allowed: true };
}

export function createBillingSuspendedResponse(): NextResponse {
  return NextResponse.json(
    {
      error: BILLING_SUSPENDED_MESSAGE,
      code: BILLING_SUSPENDED_CODE,
    },
    { status: 403, headers: { 'Cache-Control': 'no-store' } }
  );
}

export function getLocalBillingState(tenantId: string): LocalBillingRecord {
  const store = getLocalSuperAdminStore();
  const existing = store.billingByTenant.get(tenantId);
  if (existing) {
    return { ...existing };
  }
  const seed = createSeedData();
  const rest = seed.restaurants.find((r) => r.id === tenantId);
  return {
    billingStatus: normalizeBillingStatus(rest?.billingStatus, 'active'),
    suspendedReason: rest?.suspendedReason ?? '',
    suspendedAt: rest?.suspendedAt ?? null,
    suspendedBy: rest?.suspendedBy ?? '',
  };
}

export function setLocalBillingState(
  tenantId: string,
  next: {
    billingStatus: BillingStatus;
    suspendedReason?: string;
    suspendedAt?: string | null;
    suspendedBy?: string;
  }
): LocalBillingRecord {
  const cleanStatus = normalizeBillingStatus(next.billingStatus, 'active');
  const record: LocalBillingRecord = {
    billingStatus: cleanStatus,
    suspendedReason:
      cleanStatus === 'suspended'
        ? sanitizeText(next.suspendedReason ?? '', 400)
        : cleanStatus === 'past_due'
          ? sanitizeText(next.suspendedReason ?? '', 400)
          : '',
    suspendedAt:
      cleanStatus === 'suspended'
        ? next.suspendedAt ?? new Date().toISOString()
        : null,
    suspendedBy:
      cleanStatus === 'suspended'
        ? sanitizeText(next.suspendedBy ?? 'local_super_admin', 120)
        : '',
  };
  getLocalSuperAdminStore().billingByTenant.set(tenantId, record);
  return { ...record };
}

function generateAuditLogId(): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `audit_${Date.now().toString(36)}_${rand}`;
}

export function appendLocalAuditLog(entry: {
  restaurantId: string;
  actorId: string;
  action: SuperAdminAuditAction;
  reason?: string;
  metadata?: Record<string, unknown>;
  createdAt?: string;
}): SuperAdminAuditLog {
  const log: SuperAdminAuditLog = {
    id: generateAuditLogId(),
    restaurantId: sanitizeText(entry.restaurantId, 80),
    actorId: sanitizeText(entry.actorId || 'local_super_admin', 120),
    action: entry.action,
    reason: sanitizeText(entry.reason ?? '', 400),
    metadata: entry.metadata ?? {},
    createdAt: entry.createdAt ?? new Date().toISOString(),
  };
  const store = getLocalSuperAdminStore();
  store.auditLogs.unshift(log);
  if (store.auditLogs.length > 500) {
    store.auditLogs.length = 500;
  }
  return { ...log };
}

export function listLocalAuditLogs(restaurantId?: string): SuperAdminAuditLog[] {
  const store = getLocalSuperAdminStore();
  const cleanFilter = restaurantId ? sanitizeText(restaurantId, 80) : '';
  const items = cleanFilter
    ? store.auditLogs.filter((l) => l.restaurantId === cleanFilter)
    : store.auditLogs;
  return items.map((l) => ({ ...l }));
}

export function isImpersonationExpired(
  session: ImpersonationSession | null | undefined,
  nowMs: number = Date.now()
): boolean {
  if (!session || !session.expiresAt) return true;
  const expiresMs = Date.parse(session.expiresAt);
  if (!Number.isFinite(expiresMs)) return true;
  return expiresMs <= nowMs;
}

export function startLocalImpersonation(params: {
  tenantId: string;
  restaurantName: string;
  slug: string;
  actorId?: string;
  nowMs?: number;
  ttlMs?: number;
}): { session: ImpersonationSession; auditLog: SuperAdminAuditLog } {
  const nowMs = params.nowMs ?? Date.now();
  const ttlMs = params.ttlMs ?? IMPERSONATION_TTL_MS;
  const actorId = sanitizeText(params.actorId || 'local_super_admin', 120);
  const session: ImpersonationSession = {
    tenantId: sanitizeText(params.tenantId, 80),
    restaurantName: sanitizeText(params.restaurantName, 160),
    slug: sanitizeText(params.slug, 100),
    startedAt: new Date(nowMs).toISOString(),
    expiresAt: new Date(nowMs + ttlMs).toISOString(),
    actorId,
  };
  const store = getLocalSuperAdminStore();
  store.activeSession = session;
  const auditLog = appendLocalAuditLog({
    restaurantId: session.tenantId,
    actorId,
    action: 'impersonate_start',
    reason: `Started impersonation session for ${session.restaurantName} (${session.slug})`,
    metadata: {
      slug: session.slug,
      expiresAt: session.expiresAt,
      ttlMinutes: Math.round(ttlMs / 60000),
    },
    createdAt: session.startedAt,
  });
  return { session: { ...session }, auditLog };
}

export function endLocalImpersonation(params: {
  tenantId?: string;
  actorId?: string;
  reason?: string;
  nowMs?: number;
}): { ended: boolean; auditLog: SuperAdminAuditLog | null } {
  const store = getLocalSuperAdminStore();
  const active = store.activeSession;
  const targetId = sanitizeText(
    params.tenantId || active?.tenantId || '',
    80
  );
  store.activeSession = null;

  if (!targetId) {
    return { ended: false, auditLog: null };
  }

  const actorId = sanitizeText(
    params.actorId || active?.actorId || 'local_super_admin',
    120
  );
  const auditLog = appendLocalAuditLog({
    restaurantId: targetId,
    actorId,
    action: 'impersonate_end',
    reason: sanitizeText(
      params.reason || 'Ended impersonation session',
      400
    ),
    metadata: {
      slug: active?.slug ?? '',
      hadActiveSession: Boolean(active),
    },
    createdAt: new Date(params.nowMs ?? Date.now()).toISOString(),
  });
  return { ended: true, auditLog };
}

export function getActiveImpersonationSession(
  fallbackFromCookie?: ImpersonationSession | null,
  nowMs: number = Date.now()
): ImpersonationSession | null {
  const store = getLocalSuperAdminStore();
  if (store.activeSession) {
    if (isImpersonationExpired(store.activeSession, nowMs)) {
      store.activeSession = null;
      return null;
    }
    return { ...store.activeSession };
  }

  if (fallbackFromCookie) {
    if (isImpersonationExpired(fallbackFromCookie, nowMs)) {
      return null;
    }
    return { ...fallbackFromCookie };
  }

  return null;
}

export function resetLocalSuperAdminState(): void {
  const store = getLocalSuperAdminStore();
  store.auditLogs = [];
  store.billingByTenant.clear();
  store.activeSession = null;
}

function toBase64Url(input: string): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(input, 'utf8').toString('base64url');
  }
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(encoded: string): string | null {
  try {
    if (typeof Buffer !== 'undefined') {
      return Buffer.from(encoded, 'base64url').toString('utf8');
    }
    const padded = encoded
      .replace(/-/g, '+')
      .replace(/_/g, '/')
      .padEnd(Math.ceil(encoded.length / 4) * 4, '=');
    const binary = atob(padded);
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  } catch {
    return null;
  }
}

export function serializeImpersonationCookie(session: ImpersonationSession): string {
  return toBase64Url(JSON.stringify(session));
}

export function parseImpersonationCookie(
  rawValue: string | undefined | null,
  nowMs: number = Date.now()
): ImpersonationSession | null {
  if (!rawValue || rawValue.length > 2048) return null;
  const decoded = fromBase64Url(rawValue);
  if (!decoded) return null;
  try {
    const parsed = JSON.parse(decoded) as Partial<ImpersonationSession>;
    if (
      !parsed ||
      typeof parsed.tenantId !== 'string' ||
      typeof parsed.restaurantName !== 'string' ||
      typeof parsed.slug !== 'string' ||
      typeof parsed.startedAt !== 'string' ||
      typeof parsed.expiresAt !== 'string' ||
      typeof parsed.actorId !== 'string'
    ) {
      return null;
    }
    const session: ImpersonationSession = {
      tenantId: sanitizeText(parsed.tenantId, 80),
      restaurantName: sanitizeText(parsed.restaurantName, 160),
      slug: sanitizeText(parsed.slug, 100),
      startedAt: parsed.startedAt,
      expiresAt: parsed.expiresAt,
      actorId: sanitizeText(parsed.actorId, 120),
    };
    if (!session.tenantId || isImpersonationExpired(session, nowMs)) {
      return null;
    }
    return session;
  } catch {
    return null;
  }
}

export function auditActionForBillingStatus(
  status: BillingStatus
): SuperAdminAuditAction {
  if (status === 'suspended') return 'billing_suspend';
  if (status === 'past_due') return 'billing_past_due';
  return 'billing_reactivate';
}

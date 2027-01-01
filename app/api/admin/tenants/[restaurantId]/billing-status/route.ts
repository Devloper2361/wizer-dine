import { NextRequest, NextResponse } from 'next/server';
import { createSeedData } from '@/src/data/seed';
import {
  assertTenantFeatureEnabled,
  isValidTenantId,
  readServerSupabaseConfig,
  verifySuperAdminRequest,
} from '@/src/lib/featureGuard';
import {
  appendLocalAuditLog,
  auditActionForBillingStatus,
  isValidBillingStatus,
  setLocalBillingState,
} from '@/src/lib/impersonation';
import { sanitizeText } from '@/src/lib/security';

const MAX_BODY_BYTES = 8 * 1024;

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ restaurantId: string }> }
) {
  const { restaurantId } = await context.params;
  const cleanId = (restaurantId || '').trim();

  if (!isValidTenantId(cleanId)) {
    return NextResponse.json(
      { error: 'Invalid restaurant ID.', code: 'INVALID_RESTAURANT_ID' },
      { status: 400 }
    );
  }

  const supabaseConfig = readServerSupabaseConfig();
  let actorId = 'local_super_admin';
  let auth: Awaited<ReturnType<typeof verifySuperAdminRequest>> | null = null;

  if (supabaseConfig) {
    auth = await verifySuperAdminRequest(req.headers);
    if (!auth.authorized) {
      return auth.response;
    }
    actorId = auth.userId;
  }

  const flagCheck = await assertTenantFeatureEnabled(cleanId, 'superadmin_controls');
  if (!flagCheck.allowed) {
    return flagCheck.response;
  }

  let body: Record<string, unknown>;
  try {
    const raw = await req.text();
    if (Buffer.byteLength(raw, 'utf8') > MAX_BODY_BYTES) {
      return NextResponse.json(
        { error: 'Payload exceeds maximum allowed size.', code: 'PAYLOAD_TOO_LARGE' },
        { status: 413 }
      );
    }
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return NextResponse.json(
        { error: 'Invalid JSON payload.', code: 'INVALID_PAYLOAD' },
        { status: 400 }
      );
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON request body.', code: 'INVALID_JSON' },
      { status: 400 }
    );
  }

  if (!isValidBillingStatus(body.billingStatus)) {
    return NextResponse.json(
      {
        error: 'Invalid billingStatus. Allowed: active, past_due, suspended.',
        code: 'INVALID_BILLING_STATUS',
      },
      { status: 400 }
    );
  }

  const billingStatus = body.billingStatus;
  const reason = sanitizeText(typeof body.reason === 'string' ? body.reason : '', 400);

  if (billingStatus === 'suspended' && !reason) {
    return NextResponse.json(
      {
        error: 'A non-empty suspension reason is required.',
        code: 'SUSPEND_REASON_REQUIRED',
      },
      { status: 400 }
    );
  }

  const nowIso = new Date().toISOString();
  const action = auditActionForBillingStatus(billingStatus);

  if (supabaseConfig && auth && auth.authorized) {
    const { data: existingRest, error: restErr } = await auth.supabase
      .from('restaurants')
      .select('id, billing_status')
      .eq('id', cleanId)
      .maybeSingle();

    if (restErr || !existingRest) {
      return NextResponse.json(
        { error: 'Restaurant not found.', code: 'RESTAURANT_NOT_FOUND' },
        { status: 404 }
      );
    }

    const patch = {
      billing_status: billingStatus,
      suspended_reason: billingStatus === 'active' ? '' : reason,
      suspended_at: billingStatus === 'suspended' ? nowIso : null,
      suspended_by: billingStatus === 'suspended' ? actorId : '',
    };

    const { error: updateErr } = await auth.supabase
      .from('restaurants')
      .update(patch)
      .eq('id', cleanId);

    if (updateErr) {
      return NextResponse.json(
        {
          error: updateErr.message || 'Failed to update billing status.',
          code: 'UPDATE_BILLING_FAILED',
        },
        { status: 400 }
      );
    }

    const auditReason =
      reason ||
      (billingStatus === 'active'
        ? 'Restaurant billing reactivated'
        : billingStatus === 'past_due'
          ? 'Marked payment past due (grace period)'
          : 'Suspended by Super Admin');

    await auth.supabase.from('superadmin_audit_logs').insert({
      restaurant_id: cleanId,
      actor_id: actorId,
      action,
      reason: auditReason,
      metadata: {
        previousStatus: (existingRest as { billing_status?: string }).billing_status ?? 'active',
        nextStatus: billingStatus,
      },
    });

    const localRecord = setLocalBillingState(cleanId, {
      billingStatus,
      suspendedReason: billingStatus === 'active' ? '' : reason,
      suspendedAt: billingStatus === 'suspended' ? nowIso : null,
      suspendedBy: billingStatus === 'suspended' ? actorId : '',
    });

    const auditLog = appendLocalAuditLog({
      restaurantId: cleanId,
      actorId,
      action,
      reason: auditReason,
      metadata: { nextStatus: billingStatus },
      createdAt: nowIso,
    });

    return NextResponse.json(
      {
        tenantId: cleanId,
        restaurantId: cleanId,
        ...localRecord,
        auditLog,
        mode: 'supabase',
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  // Local Prototype Mode
  const seed = createSeedData();
  const existsInSeed = seed.restaurants.some((r) => r.id === cleanId);
  if (!existsInSeed && !cleanId.startsWith('rest_')) {
    return NextResponse.json(
      { error: 'Restaurant not found.', code: 'RESTAURANT_NOT_FOUND' },
      { status: 404 }
    );
  }

  const record = setLocalBillingState(cleanId, {
    billingStatus,
    suspendedReason: billingStatus === 'active' ? '' : reason,
    suspendedAt: billingStatus === 'suspended' ? nowIso : null,
    suspendedBy: billingStatus === 'suspended' ? actorId : '',
  });

  const auditReason =
    reason ||
    (billingStatus === 'active'
      ? 'Restaurant billing reactivated'
      : billingStatus === 'past_due'
        ? 'Marked payment past due (grace period)'
        : 'Suspended by Super Admin');

  const auditLog = appendLocalAuditLog({
    restaurantId: cleanId,
    actorId,
    action,
    reason: auditReason,
    metadata: { nextStatus: billingStatus },
    createdAt: nowIso,
  });

  return NextResponse.json(
    {
      tenantId: cleanId,
      restaurantId: cleanId,
      ...record,
      auditLog,
      mode: 'local',
    },
    { status: 200, headers: { 'Cache-Control': 'no-store' } }
  );
}

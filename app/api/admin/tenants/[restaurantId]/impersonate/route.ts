import { NextRequest, NextResponse } from 'next/server';
import { createSeedData } from '@/src/data/seed';
import {
  assertTenantFeatureEnabled,
  isValidTenantId,
  readServerSupabaseConfig,
  verifySuperAdminRequest,
} from '@/src/lib/featureGuard';
import {
  endLocalImpersonation,
  IMPERSONATION_COOKIE_NAME,
  IMPERSONATION_TTL_MS,
  serializeImpersonationCookie,
  startLocalImpersonation,
} from '@/src/lib/impersonation';
import { sanitizeText } from '@/src/lib/security';

export async function POST(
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

  let restaurantName = '';
  let slug = '';

  if (supabaseConfig && auth && auth.authorized) {
    const { data: rest, error } = await auth.supabase
      .from('restaurants')
      .select('id, name, slug')
      .eq('id', cleanId)
      .maybeSingle();

    if (error || !rest) {
      return NextResponse.json(
        { error: 'Restaurant not found.', code: 'RESTAURANT_NOT_FOUND' },
        { status: 404 }
      );
    }
    restaurantName = String((rest as { name: string }).name);
    slug = String((rest as { slug: string }).slug);
  } else {
    const seed = createSeedData();
    const rest = seed.restaurants.find((r) => r.id === cleanId);
    let bodyName = '';
    let bodySlug = '';
    try {
      const body = (await req.json()) as { restaurantName?: string; slug?: string };
      bodyName = sanitizeText(body?.restaurantName ?? '', 160);
      bodySlug = sanitizeText(body?.slug ?? '', 100);
    } catch {
      // Optional body in local mode
    }
    if (!rest && !cleanId.startsWith('rest_')) {
      return NextResponse.json(
        { error: 'Restaurant not found.', code: 'RESTAURANT_NOT_FOUND' },
        { status: 404 }
      );
    }
    restaurantName = rest?.name ?? (bodyName || cleanId);
    slug = rest?.slug ?? (bodySlug || cleanId);
  }

  const { session, auditLog } = startLocalImpersonation({
    tenantId: cleanId,
    restaurantName,
    slug,
    actorId,
  });

  if (supabaseConfig && auth && auth.authorized) {
    await auth.supabase.from('superadmin_audit_logs').insert({
      restaurant_id: cleanId,
      actor_id: actorId,
      action: 'impersonate_start',
      reason: auditLog.reason,
      metadata: auditLog.metadata ?? {},
    });
  }

  const res = NextResponse.json(
    { session, auditLog },
    { status: 200, headers: { 'Cache-Control': 'no-store' } }
  );
  res.cookies.set(IMPERSONATION_COOKIE_NAME, serializeImpersonationCookie(session), {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: Math.floor(IMPERSONATION_TTL_MS / 1000),
    secure: process.env.NODE_ENV === 'production',
  });
  return res;
}

export async function DELETE(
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

  const { ended, auditLog } = endLocalImpersonation({
    tenantId: cleanId,
    actorId,
  });

  if (supabaseConfig && auth && auth.authorized && auditLog) {
    await auth.supabase.from('superadmin_audit_logs').insert({
      restaurant_id: cleanId,
      actor_id: actorId,
      action: 'impersonate_end',
      reason: auditLog.reason,
      metadata: auditLog.metadata ?? {},
    });
  }

  const res = NextResponse.json(
    { ended, auditLog },
    { status: 200, headers: { 'Cache-Control': 'no-store' } }
  );
  res.cookies.set(IMPERSONATION_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
    secure: process.env.NODE_ENV === 'production',
  });
  return res;
}

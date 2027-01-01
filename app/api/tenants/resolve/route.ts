import { NextRequest, NextResponse } from 'next/server';
import { resolvePublicTenantByHost } from '@/src/lib/tenantContext';

export const dynamic = 'force-dynamic';

/**
 * GET /api/tenants/resolve?host=spice-route.thalidesk.in
 *
 * Strictly validates the supplied hostname and returns ONLY public non-sensitive
 * storefront routing fields (tenantId, slug, name, isActive).
 */
export async function GET(req: NextRequest): Promise<NextResponse> {
  const hostParam = req.nextUrl.searchParams.get('host');
  if (!hostParam || !hostParam.trim()) {
    return NextResponse.json(
      { error: 'Missing required "host" query parameter.' },
      { status: 400 }
    );
  }

  const result = await resolvePublicTenantByHost(hostParam);

  if (result.status === 'invalid') {
    return NextResponse.json(
      { error: result.reason || 'Invalid host parameter.' },
      { status: 400 }
    );
  }

  if (result.status === 'platform' || result.status === 'not_found') {
    return NextResponse.json(
      { error: 'No active storefront found for that hostname.' },
      { status: 404 }
    );
  }

  return NextResponse.json(
    {
      tenantId: result.tenant.tenantId,
      slug: result.tenant.slug,
      name: result.tenant.name,
      isActive: result.tenant.isActive,
    },
    { status: 200 }
  );
}

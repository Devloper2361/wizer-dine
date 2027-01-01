import { NextRequest, NextResponse } from 'next/server';
import {
  isValidTenantId,
  loadTenantFeatureSnapshot,
} from '@/src/lib/featureGuard';

export async function GET(
  _req: NextRequest,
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

  try {
    const snapshot = await loadTenantFeatureSnapshot(cleanId);
    if (!snapshot) {
      return NextResponse.json(
        { error: 'Restaurant not found.', code: 'RESTAURANT_NOT_FOUND' },
        { status: 404 }
      );
    }

    const cacheHeader =
      snapshot.mode === 'supabase'
        ? 'public, s-maxage=30, stale-while-revalidate=120'
        : 'no-store';

    return NextResponse.json(
      {
        tenantId: snapshot.tenantId,
        restaurantId: snapshot.restaurantId,
        planTier: snapshot.planTier,
        overrides: snapshot.overrides,
        resolved: snapshot.resolved,
        mode: snapshot.mode,
      },
      {
        status: 200,
        headers: {
          'Cache-Control': cacheHeader,
        },
      }
    );
  } catch {
    return NextResponse.json(
      { error: 'Unable to load tenant feature flags.', code: 'SERVER_ERROR' },
      { status: 500 }
    );
  }
}

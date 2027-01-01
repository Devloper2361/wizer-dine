import { NextRequest, NextResponse } from 'next/server';
import { createSeedData } from '@/src/data/seed';
import {
  evaluateCascadeFeaturePatch,
  getLocalTenantFeatureState,
  isValidTenantId,
  loadTenantFeatureSnapshot,
  readServerSupabaseConfig,
  updateLocalTenantFeatures,
  validateFeaturePatchBody,
  verifySuperAdminRequest,
} from '@/src/lib/featureGuard';
import {
  normalizePlanTier,
  overridesArrayToMap,
  resolveAllFeatures,
} from '@/src/lib/featureFlags';
import {
  mapTenantFeatureOverrideFromRow,
  type TenantFeatureOverrideRow,
} from '@/src/lib/supabaseMappers';

const MAX_PATCH_BYTES = 20 * 1024;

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

  // In Live Cloud Mode, strictly enforce server-side Super Admin authorization (401/403)
  let auth: Awaited<ReturnType<typeof verifySuperAdminRequest>> | null = null;
  if (supabaseConfig) {
    auth = await verifySuperAdminRequest(req.headers);
    if (!auth.authorized) {
      return auth.response;
    }
  }

  let rawBody: unknown;
  try {
    const text = await req.text();
    if (Buffer.byteLength(text, 'utf8') > MAX_PATCH_BYTES) {
      return NextResponse.json(
        { error: 'Payload exceeds maximum allowed size.', code: 'PAYLOAD_TOO_LARGE' },
        { status: 413 }
      );
    }
    rawBody = JSON.parse(text);
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON request body.', code: 'INVALID_JSON' },
      { status: 400 }
    );
  }

  const parsed = validateFeaturePatchBody(rawBody);
  if (!parsed.ok) {
    return NextResponse.json(
      { error: parsed.error, code: parsed.code },
      { status: 400 }
    );
  }

  // Local Prototype Mode: no Supabase JWT required, still enforces validation & dependencies
  if (!supabaseConfig || !auth || !auth.authorized) {
    const seed = createSeedData();
    const existsInSeed = seed.restaurants.some((r) => r.id === cleanId);
    const localState = getLocalTenantFeatureState(cleanId);
    if (!existsInSeed && !cleanId.startsWith('rest_')) {
      return NextResponse.json(
        { error: 'Restaurant not found.', code: 'RESTAURANT_NOT_FOUND' },
        { status: 404 }
      );
    }

    const evaluation = evaluateCascadeFeaturePatch({
      currentPlanTier: localState.planTier,
      currentOverrides: localState.overrides,
      patch: parsed.value,
    });
    if (!evaluation.ok) {
      return NextResponse.json(evaluation.body, { status: evaluation.status });
    }

    const updated = updateLocalTenantFeatures(
      cleanId,
      evaluation.nextPlanTier,
      evaluation.finalOverridesPatch
    );

    return NextResponse.json(
      {
        tenantId: cleanId,
        restaurantId: cleanId,
        planTier: updated.planTier,
        overrides: updated.overrides,
        resolved: resolveAllFeatures(updated.planTier, updated.overrides),
        autoEnabledParents: evaluation.autoEnabledParents,
        softDisabledChildren: evaluation.softDisabledChildren,
        mode: 'local',
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const { supabase, userId } = auth;

  try {
    const [{ data: existingRest, error: restCheckErr }, { data: existingOverrideRows }] =
      await Promise.all([
        supabase
          .from('restaurants')
          .select('id, plan_tier')
          .eq('id', cleanId)
          .maybeSingle(),
        supabase
          .from('tenant_feature_overrides')
          .select('id, restaurant_id, feature_key, is_enabled, updated_by, updated_at')
          .eq('restaurant_id', cleanId),
      ]);

    if (restCheckErr || !existingRest) {
      return NextResponse.json(
        { error: 'Restaurant not found.', code: 'RESTAURANT_NOT_FOUND' },
        { status: 404 }
      );
    }

    const currentPlanTier = normalizePlanTier(
      (existingRest as { plan_tier?: string | null }).plan_tier,
      'growth'
    );
    const currentOverrides = overridesArrayToMap(
      ((existingOverrideRows ?? []) as TenantFeatureOverrideRow[]).map(
        mapTenantFeatureOverrideFromRow
      ),
      cleanId
    );

    // Module #3 dependency enforcement: reject missing parents with 409 unless cascadeEnableParents === true
    const evaluation = evaluateCascadeFeaturePatch({
      currentPlanTier,
      currentOverrides,
      patch: parsed.value,
    });
    if (!evaluation.ok) {
      return NextResponse.json(evaluation.body, { status: evaluation.status });
    }

    const { nextPlanTier, finalOverridesPatch, autoEnabledParents, softDisabledChildren } =
      evaluation;

    if (parsed.value.planTier !== undefined) {
      const { error: planErr } = await supabase
        .from('restaurants')
        .update({ plan_tier: nextPlanTier })
        .eq('id', cleanId);
      if (planErr) {
        return NextResponse.json(
          {
            error: planErr.message || 'Failed to update restaurant plan tier.',
            code: 'UPDATE_PLAN_FAILED',
          },
          { status: 400 }
        );
      }
    }

    if (Object.keys(finalOverridesPatch).length > 0) {
      const toUpsert: Array<{
        restaurant_id: string;
        feature_key: string;
        is_enabled: boolean;
        updated_by: string;
        updated_at: string;
      }> = [];
      const toDelete: string[] = [];
      const nowIso = new Date().toISOString();

      for (const [featureKey, value] of Object.entries(finalOverridesPatch)) {
        if (value === null) {
          toDelete.push(featureKey);
        } else if (typeof value === 'boolean') {
          toUpsert.push({
            restaurant_id: cleanId,
            feature_key: featureKey,
            is_enabled: value,
            updated_by: userId,
            updated_at: nowIso,
          });
        }
      }

      if (toUpsert.length > 0) {
        const { error: upsertErr } = await supabase
          .from('tenant_feature_overrides')
          .upsert(toUpsert, { onConflict: 'restaurant_id,feature_key' });
        if (upsertErr) {
          return NextResponse.json(
            {
              error: upsertErr.message || 'Failed to save feature overrides.',
              code: 'UPSERT_OVERRIDE_FAILED',
            },
            { status: 400 }
          );
        }
      }

      // Note: only explicit `null` (Inherit Plan) deletes that single override row.
      // Turning a parent OFF never deletes child overrides or restaurant data.
      if (toDelete.length > 0) {
        const { error: deleteErr } = await supabase
          .from('tenant_feature_overrides')
          .delete()
          .eq('restaurant_id', cleanId)
          .in('feature_key', toDelete);
        if (deleteErr) {
          return NextResponse.json(
            {
              error: deleteErr.message || 'Failed to reset feature overrides.',
              code: 'DELETE_OVERRIDE_FAILED',
            },
            { status: 400 }
          );
        }
      }
    }

    const refreshed = await loadTenantFeatureSnapshot(cleanId);
    if (refreshed) {
      return NextResponse.json(
        {
          tenantId: refreshed.tenantId,
          restaurantId: refreshed.restaurantId,
          planTier: refreshed.planTier,
          overrides: refreshed.overrides,
          resolved: refreshed.resolved,
          autoEnabledParents,
          softDisabledChildren,
        },
        { status: 200, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const { data: rows } = await supabase
      .from('tenant_feature_overrides')
      .select('id, restaurant_id, feature_key, is_enabled, updated_by, updated_at')
      .eq('restaurant_id', cleanId);
    const overrideMap = overridesArrayToMap(
      ((rows ?? []) as TenantFeatureOverrideRow[]).map(mapTenantFeatureOverrideFromRow),
      cleanId
    );

    return NextResponse.json(
      {
        tenantId: cleanId,
        restaurantId: cleanId,
        planTier: nextPlanTier,
        overrides: overrideMap,
        resolved: resolveAllFeatures(nextPlanTier, overrideMap),
        autoEnabledParents,
        softDisabledChildren,
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch {
    return NextResponse.json(
      { error: 'Unexpected error while updating feature flags.', code: 'SERVER_ERROR' },
      { status: 500 }
    );
  }
}

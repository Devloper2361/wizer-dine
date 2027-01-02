import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import {
  FEATURE_REGISTRY,
  applyFeatureOverridesPatch,
  countEnabledFeatures,
  getDependentDescendants,
  getRequiredAncestors,
  overridesArrayToMap,
  resolveAllFeatures,
  resolveEffectiveFeature,
  validateDependencyGraph,
} from './featureFlags';
import {
  FEATURE_DEPENDENCY_DISABLED_MESSAGE,
  FEATURE_DISABLED_MESSAGE,
  assertTenantFeatureEnabled,
  evaluateCascadeFeaturePatch,
  isTenantFeatureEnabled,
  resetLocalTenantFeatures,
  validateFeaturePatchBody,
  verifySuperAdminRequest,
} from './featureGuard';
import { isSupabaseConfigured } from './supabase';
import { PATCH as adminFeaturesPatch } from '../../app/api/admin/tenants/[restaurantId]/features/route';
import { GET as tenantFeaturesGet } from '../../app/api/tenants/[restaurantId]/features/route';
import { GET as healthGet } from '../../app/api/health/route';
import { createSeedData } from '../data/seed';
import { dataService } from '../services/dataService';

describe('Module #2 & #3: FEATURE_REGISTRY, DAG & transitive resolver', () => {
  it('contains all 69 unique canonical feature keys including Module #2, #3, #6, #12, #13, #14, #16, #17, and Reservations keys', () => {
    assert.equal(FEATURE_REGISTRY.length, 69);
    const keys = new Set(FEATURE_REGISTRY.map((f) => f.key));
    assert.equal(keys.size, 69);

    const requiredKeys = [
      'core_feature_flags',
      'core_flag_dependencies',
      'core_multi_tenant',
      'superadmin_presets',
      'superadmin_controls',
      'channel_delivery',
      'delivery_rider_app',
      'channel_takeaway',
      'channel_qr_dinein',
      'table_reservations',
      'menu_dynamic',
      'order_live_tracking',
      'payments_split',
      'customer_quick_reorder',
      'seo_menu_engine',
      'pos_cloud_billing',
      'pos_kds_screen',
      'pos_floor_map',
      'pos_waiter_app',
      'pos_offline_mode',
      'pos_shift_cash',
      'pos_token_display',
      'accounting_export',
      'inventory_basic',
      'inventory_recipes',
      'inventory_po',
      'crm_customer_db',
      'loyalty_wallet',
      'marketing_automation',
      'feedback_shield',
      'ai_upsell_engine',
      'ai_menu_studio',
      'ai_dynamic_pricing',
    ];
    for (const key of requiredKeys) {
      assert.equal(
        keys.has(key as typeof FEATURE_REGISTRY[number]['key']),
        true,
        `Missing ${key}`
      );
    }
  });

  it('validateDependencyGraph() passes with zero cycles and zero dangling keys', () => {
    const graphCheck = validateDependencyGraph();
    assert.equal(graphCheck.valid, true, graphCheck.errors.join('; '));
    assert.deepEqual(graphCheck.errors, []);

    const waiterAncestors = getRequiredAncestors('pos_waiter_app');
    assert.ok(waiterAncestors.includes('pos_cloud_billing'));
    assert.ok(waiterAncestors.includes('pos_floor_map'));

    const posDescendants = getDependentDescendants('pos_cloud_billing');
    for (const child of [
      'pos_kds_screen',
      'pos_floor_map',
      'pos_waiter_app',
      'pos_offline_mode',
      'pos_shift_cash',
      'pos_token_display',
      'accounting_export',
    ] as const) {
      assert.ok(posDescendants.includes(child), `Missing descendant ${child}`);
    }
  });

  it('enables all currently built ThaliDesk features on growth plan by default', () => {
    const resolved = resolveAllFeatures('growth', {});
    const builtKeys = [
      'core_feature_flags',
      'core_flag_dependencies',
      'core_multi_tenant',
      'channel_delivery',
      'channel_takeaway',
      'channel_qr_dinein',
      'channel_dinein_pin',
      'menu_dynamic',
      'menu_variants_addons',
      'checkout_upi_qr',
      'checkout_pay_at_counter',
      'storefront_live_tracker',
      'pos_cloud_billing',
      'pos_thermal_kot',
      'pos_thermal_bill',
      'pos_paper_size_58mm',
      'pos_whatsapp_ebill',
      'pos_public_digital_bill',
      'pos_upi_reconciliation',
      'pos_kitchen_sound_alerts',
      'inv_stock_toggles',
      'inv_bulk_csv_import',
      'inv_table_qr_manager',
      'inv_analytics_dashboard',
      'inv_gst_csv_export',
      'inventory_basic',
      'accounting_export',
      'loyalty_wallet',
      'crm_customer_db',
      'crm_winback_campaigns',
      'promo_coupons',
      'promo_google_review_gate',
      'promo_private_feedback',
      'ai_upsell_engine',
    ] as const;

    for (const key of builtKeys) {
      assert.equal(resolved[key].effective, true, `${key} should be ON for growth plan`);
    }
    assert.ok(countEnabledFeatures(resolved) >= builtKeys.length);
  });

  it('enforces exact resolution precedence including dependency blocking', () => {
    // Direct override OFF overrides plan ON
    const loyaltyOff = resolveEffectiveFeature('loyalty_wallet', 'growth', {
      loyalty_wallet: false,
    });
    assert.equal(loyaltyOff.effective, false);
    assert.equal(loyaltyOff.source, 'override_off');

    // Child override ON on starter is blocked when parent crm_customer_db is OFF
    const loyaltyBlocked = resolveEffectiveFeature('loyalty_wallet', 'starter', {
      loyalty_wallet: true,
    });
    assert.equal(loyaltyBlocked.effective, false);
    assert.equal(loyaltyBlocked.source, 'dependency_blocked');
    assert.deepEqual(loyaltyBlocked.blockedBy, ['crm_customer_db']);
    assert.equal(loyaltyBlocked.storedOverride, true);
    assert.equal(loyaltyBlocked.rawEffective, true);

    // Enabling parent crm_customer_db unblocks loyalty_wallet immediately
    const loyaltyUnblocked = resolveEffectiveFeature('loyalty_wallet', 'starter', {
      crm_customer_db: true,
      loyalty_wallet: true,
    });
    assert.equal(loyaltyUnblocked.effective, true);
    assert.equal(loyaltyUnblocked.source, 'override_on');
    assert.deepEqual(loyaltyUnblocked.blockedBy, []);

    // Standalone feature override ON overrides starter plan default
    const forecastOn = resolveEffectiveFeature('ai_demand_forecasting', 'starter', {
      ai_demand_forecasting: true,
    });
    assert.equal(forecastOn.effective, true);
    assert.equal(forecastOn.source, 'override_on');

    // override: null or undefined inherits plan default
    const loyaltyInheritGrowth = resolveEffectiveFeature('loyalty_wallet', 'growth', {
      loyalty_wallet: null,
    });
    assert.equal(loyaltyInheritGrowth.effective, true);
    assert.equal(loyaltyInheritGrowth.source, 'plan');

    // unknown key defaults strictly to false
    const unknown = resolveEffectiveFeature('non_existent_flag', 'enterprise', {
      non_existent_flag: true,
    });
    assert.equal(unknown.effective, false);
    assert.equal(unknown.source, 'plan');
  });

  it('locks core_feature_flags, core_flag_dependencies, and core_multi_tenant to always ON', () => {
    for (const coreKey of [
      'core_feature_flags',
      'core_flag_dependencies',
      'core_multi_tenant',
    ] as const) {
      const state = resolveEffectiveFeature(coreKey, 'starter', { [coreKey]: false });
      assert.equal(state.effective, true);
      assert.equal(state.source, 'core');

      const lockedPatch = validateFeaturePatchBody({
        overrides: { [coreKey]: false },
      });
      assert.equal(lockedPatch.ok, false);
      if (!lockedPatch.ok) {
        assert.equal(lockedPatch.code, 'CORE_FEATURE_LOCKED');
      }
    }
  });

  it('blocks child and grandchild transitively when pos_cloud_billing is OFF, even with override: true', () => {
    const overrides = {
      pos_cloud_billing: false,
      pos_floor_map: true,
      pos_waiter_app: true,
    };

    const floor = resolveEffectiveFeature('pos_floor_map', 'pro', overrides);
    assert.equal(floor.effective, false);
    assert.equal(floor.source, 'dependency_blocked');
    assert.deepEqual(floor.blockedBy, ['pos_cloud_billing']);
    assert.equal(floor.storedOverride, true);

    const waiter = resolveEffectiveFeature('pos_waiter_app', 'pro', overrides);
    assert.equal(waiter.effective, false);
    assert.equal(waiter.source, 'dependency_blocked');
    assert.deepEqual(waiter.blockedBy, ['pos_cloud_billing']);
    assert.equal(waiter.storedOverride, true);

    // If BOTH pos_cloud_billing and pos_floor_map are OFF, both appear in blockedBy
    const bothOff = resolveEffectiveFeature('pos_waiter_app', 'growth', {
      pos_cloud_billing: false,
      pos_waiter_app: true,
    });
    assert.equal(bothOff.effective, false);
    assert.equal(bothOff.source, 'dependency_blocked');
    assert.ok(bothOff.blockedBy?.includes('pos_cloud_billing'));
    assert.ok(bothOff.blockedBy?.includes('pos_floor_map'));
  });
});

describe('Module #2 & #3: Server guard, cascade PATCH 409 & auth enforcement', () => {
  it('returns 403 FEATURE_DISABLED for directly disabled features and 403 FEATURE_DEPENDENCY_DISABLED with blockedBy for blocked children', async () => {
    // Directly disabled
    const directCheck = await assertTenantFeatureEnabled(
      'rest_spice_route',
      'loyalty_wallet',
      { snapshot: { planTier: 'growth', overrides: { loyalty_wallet: false } } }
    );
    assert.equal(directCheck.allowed, false);
    if (!directCheck.allowed) {
      assert.equal(directCheck.response.status, 403);
      assert.deepEqual(await directCheck.response.json(), {
        error: FEATURE_DISABLED_MESSAGE,
        code: 'FEATURE_DISABLED',
        featureKey: 'loyalty_wallet',
      });
    }

    // Blocked by disabled parent (transitive grandchild)
    const allowed = await isTenantFeatureEnabled('rest_spice_route', 'pos_waiter_app', {
      snapshot: {
        planTier: 'pro',
        overrides: { pos_cloud_billing: false, pos_waiter_app: true },
      },
    });
    assert.equal(allowed, false);

    const depCheck = await assertTenantFeatureEnabled(
      'rest_spice_route',
      'pos_waiter_app',
      {
        snapshot: {
          planTier: 'pro',
          overrides: { pos_cloud_billing: false, pos_waiter_app: true },
        },
      }
    );
    assert.equal(depCheck.allowed, false);
    if (!depCheck.allowed) {
      assert.equal(depCheck.response.status, 403);
      assert.deepEqual(await depCheck.response.json(), {
        error: FEATURE_DEPENDENCY_DISABLED_MESSAGE,
        code: 'FEATURE_DEPENDENCY_DISABLED',
        featureKey: 'pos_waiter_app',
        blockedBy: ['pos_cloud_billing'],
      });
    }
  });

  it('returns 409 MISSING_PARENT_DEPENDENCIES without cascadeEnableParents and auto-enables parents when true', () => {
    // Starter plan: both pos_cloud_billing and pos_floor_map are OFF by default
    const blocked = evaluateCascadeFeaturePatch({
      currentPlanTier: 'starter',
      currentOverrides: {},
      patch: {
        overrides: { pos_waiter_app: true },
        cascadeEnableParents: false,
      },
    });
    assert.equal(blocked.ok, false);
    if (!blocked.ok) {
      assert.equal(blocked.status, 409);
      assert.equal(blocked.body.code, 'MISSING_PARENT_DEPENDENCIES');
      assert.equal(blocked.body.featureKey, 'pos_waiter_app');
      assert.ok(blocked.body.missingParents.includes('pos_cloud_billing'));
      assert.ok(blocked.body.missingParents.includes('pos_floor_map'));
    }

    // Same request with cascadeEnableParents: true enables both parents atomically
    const cascaded = evaluateCascadeFeaturePatch({
      currentPlanTier: 'starter',
      currentOverrides: {},
      patch: {
        overrides: { pos_waiter_app: true },
        cascadeEnableParents: true,
      },
    });
    assert.equal(cascaded.ok, true);
    if (cascaded.ok) {
      assert.ok(cascaded.autoEnabledParents.includes('pos_cloud_billing'));
      assert.ok(cascaded.autoEnabledParents.includes('pos_floor_map'));
      assert.equal(cascaded.finalOverridesPatch.pos_cloud_billing, true);
      assert.equal(cascaded.finalOverridesPatch.pos_floor_map, true);
      assert.equal(cascaded.finalOverridesPatch.pos_waiter_app, true);
    }

    // Turning parent OFF reports softDisabledChildren without deleting child overrides
    const parentOff = evaluateCascadeFeaturePatch({
      currentPlanTier: 'pro',
      currentOverrides: { pos_waiter_app: true },
      patch: {
        overrides: { pos_cloud_billing: false },
      },
    });
    assert.equal(parentOff.ok, true);
    if (parentOff.ok) {
      assert.ok(parentOff.softDisabledChildren.includes('pos_floor_map'));
      assert.ok(parentOff.softDisabledChildren.includes('pos_waiter_app'));
      assert.equal(parentOff.finalOverridesPatch.pos_waiter_app, undefined);
    }
  });

  it('rejects unauthenticated and non-super-admin PATCH attempts with 401/403', async () => {
    const unauth = await verifySuperAdminRequest(new Headers());
    assert.equal(unauth.authorized, false);
    if (!unauth.authorized) assert.equal(unauth.response.status, 401);

    const invalid = await verifySuperAdminRequest(
      new Headers({ Authorization: 'Bearer bad-token' }),
      { getUserByToken: async () => null, isSuperAdminUser: async () => false }
    );
    assert.equal(invalid.authorized, false);
    if (!invalid.authorized) assert.equal(invalid.response.status, 401);

    const ownerDenied = await verifySuperAdminRequest(
      new Headers({ Authorization: 'Bearer owner-jwt' }),
      { getUserByToken: async () => ({ id: 'owner-1' }), isSuperAdminUser: async () => false }
    );
    assert.equal(ownerDenied.authorized, false);
    if (!ownerDenied.authorized) assert.equal(ownerDenied.response.status, 403);

    const adminOk = await verifySuperAdminRequest(
      new Headers({ Authorization: 'Bearer admin-jwt' }),
      { getUserByToken: async () => ({ id: 'admin-1' }), isSuperAdminUser: async () => true }
    );
    assert.equal(adminOk.authorized, true);

    const origFlag = process.env.NEXT_PUBLIC_USE_SUPABASE;
    const origUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const origKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    try {
      // Even with URL + anon key set, cloud mode stays OFF unless NEXT_PUBLIC_USE_SUPABASE === 'true'
      delete process.env.NEXT_PUBLIC_USE_SUPABASE;
      process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key-placeholder-at-least-20-chars';
      assert.equal(isSupabaseConfigured(), false);
      const demoHealth = await (await healthGet()).json();
      assert.deepEqual(demoHealth, { status: 'ok', mode: 'demo' });

      // In Local Prototype Mode, PATCH works immediately while still enforcing 409 dependencies
      resetLocalTenantFeatures('rest_spice_route');
      const localMissingParentReq = new NextRequest(
        'http://localhost:3000/api/admin/tenants/rest_spice_route/features',
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            planTier: 'starter',
            overrides: { pos_waiter_app: true },
          }),
        }
      );
      const localBlockedRes = await adminFeaturesPatch(localMissingParentReq, {
        params: Promise.resolve({ restaurantId: 'rest_spice_route' }),
      });
      assert.equal(localBlockedRes.status, 409);

      const localOkReq = new NextRequest(
        'http://localhost:3000/api/admin/tenants/rest_spice_route/features',
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            planTier: 'pro',
            overrides: { pos_waiter_app: true },
          }),
        }
      );
      const localOkRes = await adminFeaturesPatch(localOkReq, {
        params: Promise.resolve({ restaurantId: 'rest_spice_route' }),
      });
      assert.equal(localOkRes.status, 200);
      const localOkJson = (await localOkRes.json()) as { mode?: string; planTier?: string };
      assert.equal(localOkJson.mode, 'local');
      assert.equal(localOkJson.planTier, 'pro');

      const getRes = await tenantFeaturesGet(
        new NextRequest('http://localhost:3000/api/tenants/rest_spice_route/features'),
        { params: Promise.resolve({ restaurantId: 'rest_spice_route' }) }
      );
      assert.equal(getRes.status, 200);
      const getJson = (await getRes.json()) as { planTier?: string; overrides?: Record<string, boolean> };
      assert.equal(getJson.planTier, 'pro');
      assert.equal(getJson.overrides?.pos_waiter_app, true);
      resetLocalTenantFeatures('rest_spice_route');

      // In explicit Cloud Mode (NEXT_PUBLIC_USE_SUPABASE === 'true'), unauthenticated PATCH returns 401
      process.env.NEXT_PUBLIC_USE_SUPABASE = 'true';
      assert.equal(isSupabaseConfigured(), true);
      const cloudHealth = await (await healthGet()).json();
      assert.deepEqual(cloudHealth, { status: 'ok', mode: 'cloud' });

      const cloudReq = new NextRequest(
        'http://localhost:3000/api/admin/tenants/rest_spice_route/features',
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ overrides: { pos_waiter_app: true } }),
        }
      );
      const cloudRes = await adminFeaturesPatch(cloudReq, {
        params: Promise.resolve({ restaurantId: 'rest_spice_route' }),
      });
      assert.equal(cloudRes.status, 401);
    } finally {
      if (origFlag === undefined) delete process.env.NEXT_PUBLIC_USE_SUPABASE;
      else process.env.NEXT_PUBLIC_USE_SUPABASE = origFlag;
      if (origUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
      else process.env.NEXT_PUBLIC_SUPABASE_URL = origUrl;
      if (origKey === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
      else process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = origKey;
      resetLocalTenantFeatures('rest_spice_route');
    }
  });

  it('validates planTier, cascadeEnableParents, and overrides payload safely', () => {
    assert.equal(
      validateFeaturePatchBody({ planTier: 'enterprise', cascadeEnableParents: true }).ok,
      true
    );
    assert.equal(validateFeaturePatchBody({ cascadeEnableParents: 'yes' }).ok, false);
    assert.equal(validateFeaturePatchBody({ planTier: 'ultimate' }).ok, false);
    assert.equal(validateFeaturePatchBody({ overrides: { unknown_key: true } }).ok, false);
    assert.equal(validateFeaturePatchBody({ overrides: { loyalty_wallet: 'yes' } }).ok, false);
    assert.equal(validateFeaturePatchBody({}).ok, false);
  });
});

describe('Module #3: Soft-disable round-trip preservation & tenant isolation', () => {
  it('restores pos_waiter_app cleanly when pos_cloud_billing is turned OFF then back ON without deleting overrides or tenant data', () => {
    const initial = createSeedData();
    const initialOrdersJson = JSON.stringify(initial.orders);
    const initialMenuJson = JSON.stringify(initial.menuItems);
    const initialCatsJson = JSON.stringify(initial.categories);
    const initialCouponsJson = JSON.stringify(initial.coupons);
    const initialTablesJson = JSON.stringify(initial.tables);
    const initialFeedbackJson = JSON.stringify(initial.customerFeedback);

    // Step 1: Set Spice Route to Pro with explicit pos_waiter_app override ON
    const step1 = dataService.updateTenantFeaturesLocal(initial, 'rest_spice_route', {
      planTier: 'pro',
      overrides: { pos_waiter_app: true },
    });
    assert.equal(
      resolveEffectiveFeature(
        'pos_waiter_app',
        'pro',
        overridesArrayToMap(step1.tenantFeatureOverrides, 'rest_spice_route')
      ).effective,
      true
    );

    // Step 2: Turn parent pos_cloud_billing OFF
    const step2 = dataService.updateTenantFeaturesLocal(step1, 'rest_spice_route', {
      overrides: { pos_cloud_billing: false },
    });
    const mapAfterOff = overridesArrayToMap(step2.tenantFeatureOverrides, 'rest_spice_route');
    // Saved child override row is PRESERVED untouched
    assert.equal(mapAfterOff.pos_waiter_app, true);
    const waiterBlocked = resolveEffectiveFeature('pos_waiter_app', 'pro', mapAfterOff);
    assert.equal(waiterBlocked.effective, false);
    assert.equal(waiterBlocked.source, 'dependency_blocked');
    assert.deepEqual(waiterBlocked.blockedBy, ['pos_cloud_billing']);

    // Zero business data deleted or mutated
    assert.equal(JSON.stringify(step2.orders), initialOrdersJson);
    assert.equal(JSON.stringify(step2.menuItems), initialMenuJson);
    assert.equal(JSON.stringify(step2.categories), initialCatsJson);
    assert.equal(JSON.stringify(step2.coupons), initialCouponsJson);
    assert.equal(JSON.stringify(step2.tables), initialTablesJson);
    assert.equal(JSON.stringify(step2.customerFeedback), initialFeedbackJson);

    // Other tenant stays untouched
    assert.deepEqual(
      overridesArrayToMap(step2.tenantFeatureOverrides, 'rest_brew_crumb'),
      {}
    );

    // Step 3: Turn parent pos_cloud_billing back ON -> pos_waiter_app restores automatically!
    const step3 = dataService.updateTenantFeaturesLocal(step2, 'rest_spice_route', {
      overrides: { pos_cloud_billing: true },
    });
    const mapAfterOn = overridesArrayToMap(step3.tenantFeatureOverrides, 'rest_spice_route');
    const waiterRestored = resolveEffectiveFeature('pos_waiter_app', 'pro', mapAfterOn);
    assert.equal(waiterRestored.effective, true);
    assert.equal(waiterRestored.source, 'override_on');
    assert.deepEqual(waiterRestored.blockedBy, []);

    // Explicit null reset removes only that single override row
    const afterReset = applyFeatureOverridesPatch(
      step3.tenantFeatureOverrides ?? [],
      'rest_spice_route',
      { pos_waiter_app: null }
    );
    const resetMap = overridesArrayToMap(afterReset, 'rest_spice_route');
    assert.equal('pos_waiter_app' in resetMap, false);
    assert.equal(resetMap.pos_cloud_billing, true);
  });
});

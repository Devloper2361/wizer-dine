import type {
  FeatureModule,
  PlanTier,
  ResolvedFeature,
  TenantFeatureOverride,
} from '@/src/types';

export const PLAN_TIERS: readonly PlanTier[] = [
  'starter',
  'growth',
  'pro',
  'enterprise',
] as const;

export const PLAN_TIER_META: Record<
  PlanTier,
  { label: string; priceLabel: string; description: string }
> = {
  starter: {
    label: 'Starter',
    priceLabel: '₹999/mo',
    description: 'Essential direct ordering storefront, UPI QR, and basic menu.',
  },
  growth: {
    label: 'Growth',
    priceLabel: '₹1,999/mo',
    description: 'Full ThaliDesk stack: thermal billing, WhatsApp e-Bill, CRM & analytics.',
  },
  pro: {
    label: 'Pro',
    priceLabel: '₹3,999/mo',
    description: 'Adds KDS, floor map, waiter app, recipes & AI studio tools.',
  },
  enterprise: {
    label: 'Enterprise',
    priceLabel: 'Custom',
    description: 'Every module unlocked with forecasting, presets, POs & dynamic pricing.',
  },
};

export const FEATURE_MODULES: readonly {
  id: 'all' | FeatureModule;
  label: string;
}[] = [
  { id: 'all', label: 'All' },
  { id: 'core', label: 'Core' },
  { id: 'storefront', label: 'Storefront' },
  { id: 'pos_kitchen', label: 'POS & Kitchen' },
  { id: 'inventory_admin', label: 'Inventory & Admin' },
  { id: 'marketing', label: 'Marketing' },
  { id: 'ai', label: 'AI' },
] as const;

export type FeatureKey =
  // Core (9)
  | 'core_feature_flags'
  | 'core_flag_dependencies'
  | 'core_multi_tenant'
  | 'core_custom_branding'
  | 'core_operating_hours'
  | 'core_tax_compliance'
  | 'core_role_access'
  | 'core_audit_logging'
  | 'superadmin_presets'
  | 'superadmin_controls'
  // Storefront (11)
  | 'channel_delivery'
  | 'delivery_rider_app'
  | 'channel_takeaway'
  | 'channel_qr_dinein'
  | 'channel_dinein_pin'
  | 'table_reservations'
  | 'menu_dynamic'
  | 'menu_variants_addons'
  | 'seo_menu_engine'
  | 'checkout_upi_qr'
  | 'checkout_pay_at_counter'
  | 'payments_split'
  | 'storefront_live_tracker'
  | 'order_live_tracking'
  | 'customer_quick_reorder'
  // POS & Kitchen (16)
  | 'pos_cloud_billing'
  | 'pos_thermal_kot'
  | 'pos_thermal_bill'
  | 'pos_paper_size_58mm'
  | 'pos_whatsapp_ebill'
  | 'pos_public_digital_bill'
  | 'pos_upi_reconciliation'
  | 'pos_kitchen_sound_alerts'
  | 'pos_kds_display'
  | 'pos_kds_screen'
  | 'pos_floor_map'
  | 'pos_waiter_app'
  | 'pos_offline_mode'
  | 'pos_shift_cash'
  | 'pos_token_display'
  | 'accounting_export'
  // Inventory & Admin (11)
  | 'inv_stock_toggles'
  | 'inv_bulk_csv_import'
  | 'inv_table_qr_manager'
  | 'inv_analytics_dashboard'
  | 'inv_gst_csv_export'
  | 'inventory_basic'
  | 'inventory_recipes'
  | 'inventory_po'
  | 'inv_recipe_costing'
  | 'inv_raw_material_stock'
  | 'inv_purchase_orders'
  // Marketing (8)
  | 'loyalty_wallet'
  | 'crm_customer_db'
  | 'crm_winback_campaigns'
  | 'marketing_automation'
  | 'promo_coupons'
  | 'coupons_auto_discounts'
  | 'promo_google_review_gate'
  | 'promo_private_feedback'
  | 'feedback_shield'
  | 'promo_whatsapp_broadcast'
  // AI (7)
  | 'ai_upsell_engine'
  | 'ai_menu_descriptions'
  | 'ai_menu_studio'
  | 'ai_dynamic_pricing'
  | 'ai_demand_forecasting'
  | 'ai_review_reply_drafts'
  | 'ai_smart_combos';

export interface FeatureDefinition {
  key: FeatureKey;
  module: FeatureModule;
  label: string;
  description: string;
  /** @deprecated Prefer dependsOn for single- or multi-parent dependency chains. */
  parentKey?: FeatureKey;
  /** Required parent features that must resolve effective === true for this feature to run. */
  dependsOn?: FeatureKey[];
  isCoreAlwaysOn?: boolean;
  defaultPlans: Record<PlanTier, boolean>;
}

const ALL_ON: Record<PlanTier, boolean> = {
  starter: true,
  growth: true,
  pro: true,
  enterprise: true,
};

const GROWTH_UP: Record<PlanTier, boolean> = {
  starter: false,
  growth: true,
  pro: true,
  enterprise: true,
};

const PRO_UP: Record<PlanTier, boolean> = {
  starter: false,
  growth: false,
  pro: true,
  enterprise: true,
};

const ENTERPRISE_ONLY: Record<PlanTier, boolean> = {
  starter: false,
  growth: false,
  pro: false,
  enterprise: true,
};

/**
 * Master Registry of all 63 canonical ThaliDesk feature flags across Modules 0–6,
 * including Module #3 parent-child dependency chains (`dependsOn`).
 * Every currently built ThaliDesk feature defaults to TRUE on `growth` (and higher)
 * so existing restaurants retain 100% of their current experience out of the box.
 */
export const FEATURE_REGISTRY: readonly FeatureDefinition[] = [
  // ── CORE (9) ───────────────────────────────────────────────────────────────
  {
    key: 'core_feature_flags',
    module: 'core',
    label: 'Feature Flags Engine',
    description: 'Plan defaults and Super Admin per-tenant override system. Always locked ON.',
    isCoreAlwaysOn: true,
    defaultPlans: ALL_ON,
  },
  {
    key: 'core_flag_dependencies',
    module: 'core',
    label: 'Flag Dependency Engine',
    description: 'Transitive parent-child dependency enforcement and soft-disable preservation. Always locked ON.',
    parentKey: 'core_feature_flags',
    dependsOn: ['core_feature_flags'],
    isCoreAlwaysOn: true,
    defaultPlans: ALL_ON,
  },
  {
    key: 'core_multi_tenant',
    module: 'core',
    label: 'Multi-Tenant Isolation',
    description: 'Strict restaurant_id scoping, unified tenant context, and subdomain/custom domain routing. Always locked ON.',
    isCoreAlwaysOn: true,
    defaultPlans: ALL_ON,
  },
  {
    key: 'core_custom_branding',
    module: 'core',
    label: 'White-Label Branding',
    description: 'Custom logo, banner image, tagline, and primary brand accent color.',
    defaultPlans: ALL_ON,
  },
  {
    key: 'core_operating_hours',
    module: 'core',
    label: 'Operating Hours & Override',
    description: 'Automated open/closed schedule with manual kitchen override switch.',
    defaultPlans: ALL_ON,
  },
  {
    key: 'core_tax_compliance',
    module: 'core',
    label: 'GSTIN, FSSAI & Tax Split',
    description: 'Store GSTIN, 14-digit FSSAI number, and automatic CGST/SGST tax split.',
    defaultPlans: ALL_ON,
  },
  {
    key: 'core_role_access',
    module: 'core',
    label: 'Role-Based Access Control',
    description: 'Scoped Owner and Super Admin permissions backed by restaurant_staff.',
    defaultPlans: ALL_ON,
  },
  {
    key: 'core_audit_logging',
    module: 'core',
    label: 'Activity Audit Trail',
    description: 'Immutable log of billing changes, flag overrides, and staff actions.',
    defaultPlans: PRO_UP,
  },
  {
    key: 'superadmin_presets',
    module: 'core',
    label: 'Super Admin Plan Presets',
    description: 'One-click feature flag templates for rapid multi-outlet onboarding.',
    parentKey: 'core_feature_flags',
    dependsOn: ['core_feature_flags'],
    defaultPlans: ENTERPRISE_ONLY,
  },
  {
    key: 'superadmin_controls',
    module: 'core',
    label: 'Super Admin Controls & Kill-Switch',
    description: 'Audited View As Tenant impersonation mode and billing suspension kill-switch.',
    parentKey: 'core_feature_flags',
    dependsOn: ['core_feature_flags'],
    defaultPlans: ALL_ON,
  },

  // ── STOREFRONT (11) ────────────────────────────────────────────────────────
  {
    key: 'channel_delivery',
    module: 'storefront',
    label: 'Home Delivery Channel',
    description: 'Allow direct doorstep delivery orders with delivery fee & minimum order rules.',
    defaultPlans: ALL_ON,
  },
  {
    key: 'delivery_rider_app',
    module: 'storefront',
    label: 'Delivery Rider App',
    description: 'Assign in-house riders, dispatch pings, and live doorstep handoff status.',
    parentKey: 'channel_delivery',
    dependsOn: ['channel_delivery'],
    defaultPlans: PRO_UP,
  },
  {
    key: 'channel_takeaway',
    module: 'storefront',
    label: 'Takeaway / Pickup Channel',
    description: 'Zero-delivery-fee self-pickup ordering directly from the storefront.',
    defaultPlans: ALL_ON,
  },
  {
    key: 'channel_qr_dinein',
    module: 'storefront',
    label: 'Tamper-Proof QR Dine-In',
    description: 'Token-verified table QR ordering that locks dine-in orders to the scanned table.',
    defaultPlans: ALL_ON,
  },
  {
    key: 'channel_dinein_pin',
    module: 'storefront',
    label: 'Daily Dine-In Security PIN',
    description: 'Optional rotatable 4-digit PIN required for dine-in table checkout.',
    parentKey: 'channel_qr_dinein',
    dependsOn: ['channel_qr_dinein'],
    defaultPlans: GROWTH_UP,
  },
  {
    key: 'table_reservations',
    module: 'storefront',
    label: 'Table Reservations & Waitlist',
    description: 'Overlap-safe online table bookings, walk-in waitlist quotes, and live floor seating map.',
    parentKey: 'channel_qr_dinein',
    dependsOn: ['channel_qr_dinein'],
    defaultPlans: GROWTH_UP,
  },
  {
    key: 'menu_dynamic',
    module: 'storefront',
    label: 'Dynamic Digital Menu',
    description: 'Category-filtered Indian Veg/Non-Veg mobile storefront menu.',
    defaultPlans: ALL_ON,
  },
  {
    key: 'menu_variants_addons',
    module: 'storefront',
    label: 'Dish Variants & Add-Ons',
    description: 'Portion sizing, customization checkboxes, and cooking notes per dish.',
    parentKey: 'menu_dynamic',
    dependsOn: ['menu_dynamic'],
    defaultPlans: GROWTH_UP,
  },
  {
    key: 'seo_menu_engine',
    module: 'storefront',
    label: 'SEO Menu Indexing Engine',
    description: 'Structured Restaurant & Menu JSON-LD schemas for local Google search.',
    parentKey: 'menu_dynamic',
    dependsOn: ['menu_dynamic'],
    defaultPlans: PRO_UP,
  },
  {
    key: 'checkout_upi_qr',
    module: 'storefront',
    label: 'Zero-Fee UPI QR Checkout',
    description: 'Dynamic NPCI UPI QR code with exact ₹ total and UTR verification flow.',
    defaultPlans: ALL_ON,
  },
  {
    key: 'checkout_pay_at_counter',
    module: 'storefront',
    label: 'Pay at Counter / Cash',
    description: 'Let guests pay cash or card at the counter after placing an order.',
    defaultPlans: ALL_ON,
  },
  {
    key: 'payments_split',
    module: 'storefront',
    label: 'Multi-Mode Payments & Bill Splitting',
    description: 'Card/Netbanking gateway checkout, COD/Cash, mixed-tender POS, and equal or itemized table bill-splitting.',
    defaultPlans: GROWTH_UP,
  },
  {
    key: 'storefront_live_tracker',
    module: 'storefront',
    label: 'Live Order Status Tracker',
    description: 'Customer-facing Pending → Preparing → Ready → Delivered progress tracker.',
    defaultPlans: ALL_ON,
  },
  {
    key: 'order_live_tracking',
    module: 'storefront',
    label: 'Live Order Tracking & Rider GPS Map',
    description: 'Real-time order timeline, rider assignment, live ETA, and vector GPS delivery route map.',
    defaultPlans: GROWTH_UP,
  },
  {
    key: 'customer_quick_reorder',
    module: 'storefront',
    label: 'One-Tap Reorder, Address Book & Favourites',
    description: 'Recent order 1-tap reordering with live price reconciliation, multi-address book, and favourite dishes.',
    defaultPlans: GROWTH_UP,
  },

  // ── POS & KITCHEN (16) ─────────────────────────────────────────────────────
  {
    key: 'pos_cloud_billing',
    module: 'pos_kitchen',
    label: 'Counter Cloud POS',
    description: 'Fast walk-in billing terminal inside the Owner Panel for cashier orders.',
    defaultPlans: GROWTH_UP,
  },
  {
    key: 'pos_thermal_kot',
    module: 'pos_kitchen',
    label: 'Thermal KOT Slip Printing',
    description: '1-click black-and-white Kitchen Order Ticket slips with Veg/Non-Veg markers.',
    defaultPlans: GROWTH_UP,
  },
  {
    key: 'pos_thermal_bill',
    module: 'pos_kitchen',
    label: 'Thermal GST Tax Invoice',
    description: '80mm itemized GST customer bill slip with embedded UPI QR when unpaid.',
    defaultPlans: GROWTH_UP,
  },
  {
    key: 'pos_paper_size_58mm',
    module: 'pos_kitchen',
    label: '58mm Compact Slip Mode',
    description: 'Support narrow 58mm Bluetooth/USB thermal receipt printers.',
    parentKey: 'pos_thermal_bill',
    dependsOn: ['pos_thermal_bill'],
    defaultPlans: GROWTH_UP,
  },
  {
    key: 'pos_whatsapp_ebill',
    module: 'pos_kitchen',
    label: 'WhatsApp e-Bill Sender',
    description: '1-click WhatsApp share for formatted digital receipts from POS & Live Orders.',
    defaultPlans: GROWTH_UP,
  },
  {
    key: 'pos_public_digital_bill',
    module: 'pos_kitchen',
    label: 'Public Digital e-Bill (/bill)',
    description: 'Token-protected, mobile-first PDF invoice page with masked customer phone.',
    defaultPlans: GROWTH_UP,
  },
  {
    key: 'pos_upi_reconciliation',
    module: 'pos_kitchen',
    label: 'UPI Payment Reconciliation',
    description: 'Verify or reject customer-submitted UPI references before marking orders paid.',
    defaultPlans: GROWTH_UP,
  },
  {
    key: 'pos_kitchen_sound_alerts',
    module: 'pos_kitchen',
    label: 'Kitchen Audio Chime Alerts',
    description: 'Built-in notification bell sound when new online or table orders arrive.',
    defaultPlans: GROWTH_UP,
  },
  {
    key: 'pos_kds_display',
    module: 'pos_kitchen',
    label: 'Kitchen Display System (KDS)',
    description: 'Live bump-screen workflow for multi-station kitchen prep queues.',
    parentKey: 'pos_cloud_billing',
    dependsOn: ['pos_cloud_billing'],
    defaultPlans: GROWTH_UP,
  },
  {
    key: 'pos_kds_screen',
    module: 'pos_kitchen',
    label: 'Dedicated Kitchen Screen',
    description: 'Wall-mounted KDS queue board synced live with Counter Cloud POS tickets.',
    parentKey: 'pos_cloud_billing',
    dependsOn: ['pos_cloud_billing'],
    defaultPlans: PRO_UP,
  },
  {
    key: 'pos_floor_map',
    module: 'pos_kitchen',
    label: 'Dining Floor & Table Map',
    description: 'Visual table occupancy grid, active KOT status, and split-bill assignment.',
    parentKey: 'pos_cloud_billing',
    dependsOn: ['pos_cloud_billing'],
    defaultPlans: PRO_UP,
  },
  {
    key: 'pos_waiter_app',
    module: 'pos_kitchen',
    label: 'Captain / Waiter Ordering App',
    description: 'Handheld tableside captain app requiring both Cloud POS and Floor Map.',
    parentKey: 'pos_floor_map',
    dependsOn: ['pos_cloud_billing', 'pos_floor_map'],
    defaultPlans: PRO_UP,
  },
  {
    key: 'pos_offline_mode',
    module: 'pos_kitchen',
    label: 'Offline POS Queue Mode',
    description: 'Keep punching bills during internet drops with automatic cloud sync.',
    parentKey: 'pos_cloud_billing',
    dependsOn: ['pos_cloud_billing'],
    defaultPlans: PRO_UP,
  },
  {
    key: 'pos_shift_cash',
    module: 'pos_kitchen',
    label: 'Shift Cash Drawer & Z-Report',
    description: 'Opening float, cash-in/out logs, and end-of-day variance reconciliation.',
    parentKey: 'pos_cloud_billing',
    dependsOn: ['pos_cloud_billing'],
    defaultPlans: PRO_UP,
  },
  {
    key: 'pos_token_display',
    module: 'pos_kitchen',
    label: 'QSR Pickup Token Display',
    description: 'Customer-facing Preparing / Ready token board for counter pickup queues.',
    parentKey: 'pos_cloud_billing',
    dependsOn: ['pos_cloud_billing'],
    defaultPlans: PRO_UP,
  },
  {
    key: 'accounting_export',
    module: 'pos_kitchen',
    label: 'Tally / Accounting Export',
    description: 'Export day-end POS bills and GST ledgers for Tally & Zoho Books.',
    parentKey: 'pos_cloud_billing',
    dependsOn: ['pos_cloud_billing'],
    defaultPlans: GROWTH_UP,
  },

  // ── INVENTORY & ADMIN (11) ─────────────────────────────────────────────────
  {
    key: 'inv_stock_toggles',
    module: 'inventory_admin',
    label: 'Instant Stock Toggles',
    description: 'Mark individual dishes In Stock or Sold Out in real time.',
    defaultPlans: ALL_ON,
  },
  {
    key: 'inv_bulk_csv_import',
    module: 'inventory_admin',
    label: 'Bulk CSV Menu Importer',
    description: 'Validate and import dozens of menu items from CSV in under a minute.',
    defaultPlans: GROWTH_UP,
  },
  {
    key: 'inv_table_qr_manager',
    module: 'inventory_admin',
    label: 'Table QR Poster Manager',
    description: 'Generate printable QR stands and rotate leaked table tokens instantly.',
    defaultPlans: ALL_ON,
  },
  {
    key: 'inv_analytics_dashboard',
    module: 'inventory_admin',
    label: 'Sales & Revenue Analytics',
    description: 'Today / 7D / All-Time KPIs, AOV, payment split, and top-selling dishes.',
    defaultPlans: GROWTH_UP,
  },
  {
    key: 'inv_gst_csv_export',
    module: 'inventory_admin',
    label: 'CA-Ready GST CSV Export',
    description: 'Export formula-safe sales and GST summary spreadsheets for accounting.',
    parentKey: 'inv_analytics_dashboard',
    dependsOn: ['inv_analytics_dashboard'],
    defaultPlans: GROWTH_UP,
  },
  {
    key: 'inventory_basic',
    module: 'inventory_admin',
    label: 'Basic Inventory Ledger',
    description: 'Core pantry item tracking, opening balances, and unit conversion ledger.',
    defaultPlans: GROWTH_UP,
  },
  {
    key: 'inventory_recipes',
    module: 'inventory_admin',
    label: 'Recipe BOM & Deduction',
    description: 'Map dish ingredients to auto-deduct pantry stock as orders complete.',
    parentKey: 'inventory_basic',
    dependsOn: ['inventory_basic'],
    defaultPlans: GROWTH_UP,
  },
  {
    key: 'inventory_po',
    module: 'inventory_admin',
    label: 'Purchase Orders & GRN',
    description: 'Generate supplier purchase orders and log inward goods receipts.',
    parentKey: 'inventory_basic',
    dependsOn: ['inventory_basic'],
    defaultPlans: ENTERPRISE_ONLY,
  },
  {
    key: 'inv_recipe_costing',
    module: 'inventory_admin',
    label: 'Recipe & Margin Costing',
    description: 'Track food cost percentage and gross profit margin per dish.',
    parentKey: 'inventory_basic',
    dependsOn: ['inventory_basic'],
    defaultPlans: PRO_UP,
  },
  {
    key: 'inv_raw_material_stock',
    module: 'inventory_admin',
    label: 'Raw Material Inventory',
    description: 'Track ingredient stock levels, wastage logs, and low-stock alerts.',
    parentKey: 'inventory_basic',
    dependsOn: ['inventory_basic'],
    defaultPlans: PRO_UP,
  },
  {
    key: 'inv_purchase_orders',
    module: 'inventory_admin',
    label: 'Vendor Purchase Orders',
    description: 'Create supplier POs, GRNs, and automated stock restocking entries.',
    parentKey: 'inventory_basic',
    dependsOn: ['inventory_basic'],
    defaultPlans: ENTERPRISE_ONLY,
  },

  // ── MARKETING (8) ──────────────────────────────────────────────────────────
  {
    key: 'crm_customer_db',
    module: 'marketing',
    label: 'Customer CRM Directory',
    description: 'Tenant-scoped diner profiles with order history, spend, and wallet balance.',
    defaultPlans: GROWTH_UP,
  },
  {
    key: 'loyalty_wallet',
    module: 'marketing',
    label: 'Loyalty Cashback Wallet',
    description: 'Award % cashback on orders and let repeat diners redeem balance at checkout.',
    parentKey: 'crm_customer_db',
    dependsOn: ['crm_customer_db'],
    defaultPlans: GROWTH_UP,
  },
  {
    key: 'crm_winback_campaigns',
    module: 'marketing',
    label: 'Dormant Diner Win-Back',
    description: 'Identify guests inactive for 14+ days and reach out with WhatsApp offers.',
    parentKey: 'crm_customer_db',
    dependsOn: ['crm_customer_db'],
    defaultPlans: GROWTH_UP,
  },
  {
    key: 'marketing_automation',
    module: 'marketing',
    label: 'Marketing Automation Flows',
    description: 'Automated birthday rewards, win-back nudges, and repeat-order triggers.',
    parentKey: 'crm_customer_db',
    dependsOn: ['crm_customer_db'],
    defaultPlans: PRO_UP,
  },
  {
    key: 'promo_coupons',
    module: 'marketing',
    label: 'Discount Coupons Engine',
    description: 'Create percentage and flat-₹ promo codes with minimum order rules.',
    defaultPlans: GROWTH_UP,
  },
  {
    key: 'coupons_auto_discounts',
    module: 'marketing',
    label: 'Smart Coupons, Happy Hour & Auto-Discounts',
    description:
      'Scheduled IST happy hour windows, min-cart auto-discounts, max discount caps, and usage limits.',
    defaultPlans: GROWTH_UP,
  },
  {
    key: 'promo_google_review_gate',
    module: 'marketing',
    label: 'Google Review Booster',
    description: 'Route happy 4–5 star diners straight to your Google Maps review page.',
    defaultPlans: GROWTH_UP,
  },
  {
    key: 'promo_private_feedback',
    module: 'marketing',
    label: 'Private Feedback Capture',
    description: 'Collect 1–3 star operational feedback privately inside the Owner Panel.',
    defaultPlans: GROWTH_UP,
  },
  {
    key: 'feedback_shield',
    module: 'marketing',
    label: 'Private Feedback Shield & Review Booster',
    description:
      'Smart 1–3★ private manager inbox with resolution workflow, WhatsApp recovery, and 4–5★ Google Review redirect.',
    defaultPlans: GROWTH_UP,
  },
  {
    key: 'promo_whatsapp_broadcast',
    module: 'marketing',
    label: 'WhatsApp Broadcast Campaigns',
    description: 'Schedule segmented WhatsApp festival and weekend promo blasts.',
    parentKey: 'crm_customer_db',
    dependsOn: ['crm_customer_db'],
    defaultPlans: PRO_UP,
  },

  // ── AI (7) ─────────────────────────────────────────────────────────────────
  {
    key: 'ai_upsell_engine',
    module: 'ai',
    label: 'Smart Cart Upsell Engine',
    description: 'Recommend high-margin drinks, sides, and desserts inside the checkout drawer.',
    parentKey: 'menu_dynamic',
    dependsOn: ['menu_dynamic'],
    defaultPlans: GROWTH_UP,
  },
  {
    key: 'ai_menu_descriptions',
    module: 'ai',
    label: 'AI Dish Copywriter',
    description: 'Draft appetizing menu descriptions tailored to Indian regional cuisines.',
    parentKey: 'menu_dynamic',
    dependsOn: ['menu_dynamic'],
    defaultPlans: PRO_UP,
  },
  {
    key: 'ai_menu_studio',
    module: 'ai',
    label: 'AI Menu Optimization Studio',
    description: 'Analyze menu performance, descriptions, and item positioning automatically.',
    parentKey: 'menu_dynamic',
    dependsOn: ['menu_dynamic'],
    defaultPlans: PRO_UP,
  },
  {
    key: 'ai_dynamic_pricing',
    module: 'ai',
    label: 'AI Dynamic Pricing Rules',
    description: 'Suggest peak-hour and slow-slot menu pricing adjustments automatically.',
    parentKey: 'menu_dynamic',
    dependsOn: ['menu_dynamic'],
    defaultPlans: ENTERPRISE_ONLY,
  },
  {
    key: 'ai_demand_forecasting',
    module: 'ai',
    label: 'AI Prep & Demand Forecast',
    description: 'Predict weekend and festival order surges to minimize kitchen wastage.',
    defaultPlans: ENTERPRISE_ONLY,
  },
  {
    key: 'ai_review_reply_drafts',
    module: 'ai',
    label: 'AI Review Reply Assistant',
    description: 'Generate warm, on-brand responses for Google and private diner reviews.',
    defaultPlans: PRO_UP,
  },
  {
    key: 'ai_smart_combos',
    module: 'ai',
    label: 'AI Meal Combo Builder',
    description: 'Auto-bundle frequently co-ordered dishes into profitable thalis and combos.',
    defaultPlans: ENTERPRISE_ONLY,
  },
] as const;

export const FEATURE_REGISTRY_MAP: ReadonlyMap<FeatureKey, FeatureDefinition> =
  new Map(FEATURE_REGISTRY.map((entry) => [entry.key, entry]));

export function isValidPlanTier(value: unknown): value is PlanTier {
  return (
    typeof value === 'string' &&
    (PLAN_TIERS as readonly string[]).includes(value.trim().toLowerCase())
  );
}

export function normalizePlanTier(
  value: unknown,
  fallback: PlanTier = 'growth'
): PlanTier {
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if ((PLAN_TIERS as readonly string[]).includes(normalized)) {
      return normalized as PlanTier;
    }
  }
  return fallback;
}

export function isValidFeatureKey(value: unknown): value is FeatureKey {
  return (
    typeof value === 'string' &&
    FEATURE_REGISTRY_MAP.has(value.trim() as FeatureKey)
  );
}

export function getFeatureDefinition(
  featureKey: string
): FeatureDefinition | undefined {
  return FEATURE_REGISTRY_MAP.get(featureKey as FeatureKey);
}

/**
 * Returns the direct required parent keys for a feature, normalizing `dependsOn`
 * and legacy single `parentKey` safely with deduplication.
 */
export function getDirectParents(featureKey: string): FeatureKey[] {
  const def = FEATURE_REGISTRY_MAP.get(featureKey as FeatureKey);
  if (!def) return [];
  const raw = def.dependsOn && def.dependsOn.length > 0
    ? def.dependsOn
    : def.parentKey
      ? [def.parentKey]
      : [];
  return Array.from(new Set(raw));
}

/**
 * Returns the ordered unique list of all direct and transitive required ancestors
 * (topological parent-first order, cycle-safe).
 */
export function getRequiredAncestors(featureKey: string): FeatureKey[] {
  const visited = new Set<FeatureKey>();
  const ordered: FeatureKey[] = [];

  const visit = (key: FeatureKey, stack: Set<FeatureKey>) => {
    const parents = getDirectParents(key);
    for (const parent of parents) {
      if (parent === key || stack.has(parent) || visited.has(parent)) continue;
      if (!FEATURE_REGISTRY_MAP.has(parent)) continue;
      stack.add(parent);
      visit(parent, stack);
      stack.delete(parent);
      visited.add(parent);
      ordered.push(parent);
    }
  };

  if (FEATURE_REGISTRY_MAP.has(featureKey as FeatureKey)) {
    visit(featureKey as FeatureKey, new Set([featureKey as FeatureKey]));
  }
  return ordered;
}

/**
 * Returns all direct and transitive child features that depend on `featureKey`.
 */
export function getDependentDescendants(featureKey: string): FeatureKey[] {
  const childrenByParent = new Map<FeatureKey, FeatureKey[]>();
  for (const def of FEATURE_REGISTRY) {
    const parents = getDirectParents(def.key);
    for (const parent of parents) {
      const list = childrenByParent.get(parent) ?? [];
      list.push(def.key);
      childrenByParent.set(parent, list);
    }
  }

  const visited = new Set<FeatureKey>();
  const result: FeatureKey[] = [];
  const queue: FeatureKey[] = [...(childrenByParent.get(featureKey as FeatureKey) ?? [])];

  while (queue.length > 0) {
    const curr = queue.shift()!;
    if (visited.has(curr) || curr === featureKey) continue;
    visited.add(curr);
    result.push(curr);
    const next = childrenByParent.get(curr);
    if (next) queue.push(...next);
  }
  return result;
}

/**
 * Validates that every referenced dependency key exists in FEATURE_REGISTRY
 * and the dependency graph is strictly acyclic (DAG).
 */
export function validateDependencyGraph(): {
  valid: boolean;
  errors: string[];
} {
  const errors: string[] = [];

  for (const def of FEATURE_REGISTRY) {
    const parents = getDirectParents(def.key);
    for (const parent of parents) {
      if (parent === def.key) {
        errors.push(`Feature "${def.key}" cannot depend on itself.`);
      } else if (!FEATURE_REGISTRY_MAP.has(parent)) {
        errors.push(`Feature "${def.key}" references unknown parent "${parent}".`);
      }
    }
  }

  const state = new Map<FeatureKey, 'visiting' | 'visited'>();
  const dfs = (key: FeatureKey, path: FeatureKey[]) => {
    const currState = state.get(key);
    if (currState === 'visiting') {
      const cycleStart = path.indexOf(key);
      const cycle = [...path.slice(cycleStart), key].join(' -> ');
      errors.push(`Circular dependency detected: ${cycle}`);
      return;
    }
    if (currState === 'visited') return;

    state.set(key, 'visiting');
    for (const parent of getDirectParents(key)) {
      if (FEATURE_REGISTRY_MAP.has(parent)) {
        dfs(parent, [...path, parent]);
      }
    }
    state.set(key, 'visited');
  };

  for (const def of FEATURE_REGISTRY) {
    if (!state.has(def.key)) {
      dfs(def.key, [def.key]);
    }
  }

  return { valid: errors.length === 0, errors };
}

function resolveRawFeature(
  featureKey: string,
  planTier: PlanTier | string | null | undefined,
  overrides: Record<string, boolean | null | undefined>
): {
  rawEffective: boolean;
  rawSource: 'core' | 'override_on' | 'override_off' | 'plan';
  storedOverride: boolean | null;
} {
  const definition = FEATURE_REGISTRY_MAP.get(featureKey as FeatureKey);
  if (!definition) {
    return { rawEffective: false, rawSource: 'plan', storedOverride: null };
  }
  if (definition.isCoreAlwaysOn) {
    return { rawEffective: true, rawSource: 'core', storedOverride: null };
  }

  const normalizedPlan = normalizePlanTier(planTier, 'growth');
  const rawOverride = Object.prototype.hasOwnProperty.call(overrides, featureKey)
    ? overrides[featureKey]
    : undefined;

  if (typeof rawOverride === 'boolean') {
    return {
      rawEffective: rawOverride,
      rawSource: rawOverride ? 'override_on' : 'override_off',
      storedOverride: rawOverride,
    };
  }

  return {
    rawEffective: Boolean(definition.defaultPlans[normalizedPlan] ?? false),
    rawSource: 'plan',
    storedOverride: null,
  };
}

/**
 * Pure, deterministic transitive feature resolution.
 * Precedence:
 *   1. Unknown feature key -> { effective: false, source: 'plan', blockedBy: [] }
 *   2. isCoreAlwaysOn -> { effective: true, source: 'core', blockedBy: [] }
 *   3. Evaluate raw setting (explicit boolean override ?? plan default ?? false).
 *   4. Walk all direct and transitive ancestors in `dependsOn`.
 *      If ANY required ancestor resolves `effective === false`, the child resolves to:
 *      { effective: false, source: 'dependency_blocked', blockedBy, rawEffective, storedOverride }.
 *      Its stored override is preserved untouched so re-enabling the parent restores it automatically.
 */
export function resolveEffectiveFeature(
  featureKey: string,
  planTier: PlanTier | string | null | undefined,
  overrides: Record<string, boolean | null | undefined> = {}
): ResolvedFeature {
  const definition = FEATURE_REGISTRY_MAP.get(featureKey as FeatureKey);
  if (!definition) {
    return {
      effective: false,
      source: 'plan',
      rawEffective: false,
      storedOverride: null,
      dependsOn: [],
      blockedBy: [],
    };
  }

  const dependsOn = getDirectParents(definition.key);
  const { rawEffective, rawSource, storedOverride } = resolveRawFeature(
    definition.key,
    planTier,
    overrides
  );

  if (definition.isCoreAlwaysOn) {
    return {
      effective: true,
      source: 'core',
      rawEffective: true,
      storedOverride: null,
      dependsOn,
      blockedBy: [],
    };
  }

  const ancestors = getRequiredAncestors(definition.key);
  const blockedBy: FeatureKey[] = [];
  for (const ancestor of ancestors) {
    const ancestorRaw = resolveRawFeature(ancestor, planTier, overrides);
    if (!ancestorRaw.rawEffective) {
      blockedBy.push(ancestor);
    }
  }

  if (blockedBy.length > 0) {
    return {
      effective: false,
      source: 'dependency_blocked',
      rawEffective,
      storedOverride,
      dependsOn,
      blockedBy,
    };
  }

  return {
    effective: rawEffective,
    source: rawSource,
    rawEffective,
    storedOverride,
    dependsOn,
    blockedBy: [],
  };
}

export function resolveAllFeatures(
  planTier: PlanTier | string | null | undefined,
  overrides: Record<string, boolean | null | undefined> = {}
): Record<FeatureKey, ResolvedFeature> {
  const resolved = {} as Record<FeatureKey, ResolvedFeature>;
  for (const definition of FEATURE_REGISTRY) {
    resolved[definition.key] = resolveEffectiveFeature(
      definition.key,
      planTier,
      overrides
    );
  }
  return resolved;
}

export function overridesArrayToMap(
  rows: readonly TenantFeatureOverride[] | undefined,
  tenantId: string
): Record<string, boolean> {
  const map: Record<string, boolean> = {};
  if (!rows || !tenantId) return map;
  for (const row of rows) {
    const rowTenantId = row.restaurantId || row.tenantId;
    if (rowTenantId === tenantId && isValidFeatureKey(row.featureKey)) {
      map[row.featureKey] = Boolean(row.isEnabled);
    }
  }
  return map;
}

export function countEnabledFeatures(
  resolved: Record<FeatureKey, ResolvedFeature>
): number {
  let count = 0;
  for (const key of Object.keys(resolved) as FeatureKey[]) {
    if (resolved[key]?.effective) count += 1;
  }
  return count;
}

/**
 * Computes which required parent ancestors would still be disabled when applying
 * a proposed override patch against the current planTier + overrides map.
 */
export function findMissingParentDependencies(
  planTier: PlanTier | string | null | undefined,
  currentOverrides: Record<string, boolean | null | undefined>,
  proposedOverrides: Record<string, boolean | null | undefined>
): { featureKey: FeatureKey; missingParents: FeatureKey[] } | null {
  const merged: Record<string, boolean | null | undefined> = { ...currentOverrides };
  for (const [k, v] of Object.entries(proposedOverrides)) {
    if (v === null) {
      delete merged[k];
    } else if (typeof v === 'boolean') {
      merged[k] = v;
    }
  }

  for (const [key, value] of Object.entries(proposedOverrides)) {
    if (value !== true || !isValidFeatureKey(key)) continue;
    const def = getFeatureDefinition(key);
    if (!def || def.isCoreAlwaysOn) continue;
    const ancestors = getRequiredAncestors(key);
    const missingParents: FeatureKey[] = [];
    for (const ancestor of ancestors) {
      if (!resolveRawFeature(ancestor, planTier, merged).rawEffective) {
        missingParents.push(ancestor);
      }
    }
    if (missingParents.length > 0) {
      return { featureKey: key, missingParents };
    }
  }
  return null;
}

/**
 * Returns unique dependent child keys that become soft-disabled when one or more
 * parent keys are turned OFF in `proposedOverrides`.
 */
export function findSoftDisabledChildren(
  planTier: PlanTier | string | null | undefined,
  currentOverrides: Record<string, boolean | null | undefined>,
  proposedOverrides: Record<string, boolean | null | undefined>
): FeatureKey[] {
  const before = resolveAllFeatures(planTier, currentOverrides);
  const merged: Record<string, boolean | null | undefined> = { ...currentOverrides };
  for (const [k, v] of Object.entries(proposedOverrides)) {
    if (v === null) {
      delete merged[k];
    } else if (typeof v === 'boolean') {
      merged[k] = v;
    }
  }
  const after = resolveAllFeatures(planTier, merged);

  const softDisabled = new Set<FeatureKey>();
  for (const [key, value] of Object.entries(proposedOverrides)) {
    if (value === true || !isValidFeatureKey(key)) continue;
    for (const child of getDependentDescendants(key)) {
      if (before[child]?.effective && !after[child]?.effective) {
        softDisabled.add(child);
      }
    }
  }
  return Array.from(softDisabled);
}

/**
 * Pure helper applying a partial override patch (`boolean` upserts, `null` deletes override).
 * Always preserves existing rows for other tenants, never modifies core always-on flags,
 * and NEVER deletes child overrides when a parent is turned OFF (soft-disable preservation).
 */
export function applyFeatureOverridesPatch(
  existing: readonly TenantFeatureOverride[],
  restaurantId: string,
  patch: Record<string, boolean | null | undefined>,
  updatedBy: string | null = null
): TenantFeatureOverride[] {
  const nowIso = new Date().toISOString();
  const nextByKey = new Map<string, TenantFeatureOverride>();
  const others: TenantFeatureOverride[] = [];

  for (const row of existing) {
    const rowTenantId = row.restaurantId || row.tenantId;
    if (rowTenantId === restaurantId) {
      nextByKey.set(row.featureKey, row);
    } else {
      others.push(row);
    }
  }

  for (const [featureKey, value] of Object.entries(patch)) {
    const def = getFeatureDefinition(featureKey);
    if (!def || def.isCoreAlwaysOn) continue;

    if (value === null) {
      nextByKey.delete(featureKey);
    } else if (typeof value === 'boolean') {
      const prev = nextByKey.get(featureKey);
      nextByKey.set(featureKey, {
        id: prev?.id ?? `tfo_${restaurantId}_${featureKey}`,
        restaurantId,
        tenantId: restaurantId,
        featureKey,
        isEnabled: value,
        updatedBy,
        updatedAt: nowIso,
      });
    }
  }

  return [...others, ...Array.from(nextByKey.values())];
}

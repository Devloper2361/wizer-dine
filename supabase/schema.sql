-- =============================================================================
-- ThaliDesk — Multi-Tenant Restaurant Ordering Platform (Supabase Schema)
-- =============================================================================
-- Run this entire script inside Supabase Dashboard -> SQL Editor -> New Query.
-- Includes: tables, indexes, strict RLS policies, Realtime, and Storage bucket.

create extension if not exists "pgcrypto";

-- -----------------------------------------------------------------------------
-- 1. TABLES
-- -----------------------------------------------------------------------------

create table if not exists public.restaurants (
  id text primary key default ('rest_' || replace(gen_random_uuid()::text, '-', '')),
  slug text unique not null,
  subdomain text,
  custom_domain text,
  name text not null,
  tagline text not null default '',
  logo_url text not null default '',
  banner_url text not null default '',
  primary_color text not null default '#C2410C',
  phone text not null default '',
  address text not null default '',
  latitude numeric(9, 6) not null default 26.846700,
  longitude numeric(9, 6) not null default 80.946200,
  is_open boolean not null default true,
  is_active boolean not null default true,
  delivery_fee numeric(10, 2) not null default 40 check (delivery_fee >= 0),
  packaging_fee numeric(10, 2) not null default 20 check (packaging_fee >= 0),
  gst_percent numeric(5, 2) not null default 5 check (gst_percent >= 0 and gst_percent <= 28),
  min_order_amount numeric(10, 2) not null default 199 check (min_order_amount >= 0),
  free_delivery_above numeric(18, 2) not null default 0 check (free_delivery_above >= 0),
  estimated_delivery_mins integer not null default 35 check (estimated_delivery_mins >= 5 and estimated_delivery_mins <= 180),
  serviceable_pincodes text[] not null default '{}',
  estimated_pickup_mins integer not null default 20 check (estimated_pickup_mins >= 5 and estimated_pickup_mins <= 120),
  allow_scheduled_preorders boolean not null default true,
  preorder_slot_interval_mins integer not null default 30 check (preorder_slot_interval_mins in (15, 30, 60)),
  preorder_max_days_ahead integer not null default 2 check (preorder_max_days_ahead >= 0 and preorder_max_days_ahead <= 7),
  pickup_instructions text not null default '',
  upi_id text not null default '',
  upi_qr_image_url text not null default '',
  payment_modes jsonb not null default '{"upi_qr": true, "pay_at_counter": true}'::jsonb,
  loyalty_percent numeric(5, 2) not null default 5 check (loyalty_percent >= 0 and loyalty_percent <= 50),
  loyalty_enabled boolean not null default true,
  google_review_url text not null default '',
  opening_time text not null default '11:00',
  closing_time text not null default '23:00',
  override_hours boolean not null default false,
  gstin text not null default '',
  fssai_number text not null default '',
  receipt_paper_size text not null default '80mm' check (receipt_paper_size in ('80mm', '58mm')),
  receipt_footer_note text not null default 'Thank you for dining with us! Visit again.',
  require_dine_in_pin boolean not null default false,
  dine_in_pin text not null default '4829',
  dine_in_pay_at_table boolean not null default true,
  dine_in_pay_at_counter boolean not null default true,
  dine_in_service_charge_percent numeric(5, 2) not null default 0 check (dine_in_service_charge_percent >= 0 and dine_in_service_charge_percent <= 15),
  billing_status text not null default 'active' check (billing_status in ('active', 'past_due', 'suspended')),
  suspended_reason text not null default '',
  suspended_at timestamptz,
  suspended_by text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.restaurant_tables (
  id text primary key default ('tbl_' || replace(gen_random_uuid()::text, '-', '')),
  restaurant_id text not null references public.restaurants (id) on delete cascade,
  table_number text not null,
  qr_token text not null unique check (length(qr_token) >= 12),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (restaurant_id, table_number)
);

create table if not exists public.restaurant_staff (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  restaurant_id text references public.restaurants (id) on delete cascade,
  role text not null check (role in ('super_admin', 'owner')),
  created_at timestamptz not null default now(),
  constraint staff_scope_check check (
    (role = 'super_admin' and restaurant_id is null)
    or (role = 'owner' and restaurant_id is not null)
  ),
  unique (user_id, restaurant_id)
);

create table if not exists public.categories (
  id text primary key default ('cat_' || replace(gen_random_uuid()::text, '-', '')),
  restaurant_id text not null references public.restaurants (id) on delete cascade,
  name text not null,
  sort_order integer not null default 1,
  created_at timestamptz not null default now()
);

create table if not exists public.menu_items (
  id text primary key default ('item_' || replace(gen_random_uuid()::text, '-', '')),
  restaurant_id text not null references public.restaurants (id) on delete cascade,
  category_id text not null references public.categories (id) on delete cascade,
  name text not null,
  description text not null default '',
  price numeric(10, 2) not null check (price >= 0),
  image_url text not null default '',
  is_veg boolean not null default true,
  in_stock boolean not null default true,
  variants jsonb not null default '[]'::jsonb,
  addons jsonb not null default '[]'::jsonb,
  dietary_tags text[] not null default '{}'::text[],
  allergens text[] not null default '{}'::text[],
  spice_level text not null default 'none' check (spice_level in ('none', 'mild', 'medium', 'spicy')),
  is_combo boolean not null default false,
  combo_items jsonb not null default '[]'::jsonb,
  compare_at_price numeric(18, 2) not null default 0 check (compare_at_price >= 0),
  created_at timestamptz not null default now()
);

create table if not exists public.orders (
  id text primary key default ('ORD-' || floor(1000 + random() * 8999)::int::text),
  restaurant_id text not null references public.restaurants (id) on delete cascade,
  customer_name text not null,
  customer_phone text not null,
  delivery_address text,
  delivery_landmark text not null default '',
  delivery_pincode text not null default '',
  delivery_instructions text not null default '',
  order_type text not null check (order_type in ('delivery', 'pickup', 'dine_in')),
  table_number text,
  is_scheduled boolean not null default false,
  scheduled_for timestamptz,
  pickup_code text not null default '',
  items jsonb not null default '[]'::jsonb,
  subtotal numeric(10, 2) not null default 0 check (subtotal >= 0),
  delivery_fee numeric(10, 2) not null default 0 check (delivery_fee >= 0),
  packaging_fee numeric(10, 2) not null default 0 check (packaging_fee >= 0),
  service_charge_amount numeric(10, 2) not null default 0 check (service_charge_amount >= 0),
  gst_amount numeric(10, 2) not null default 0 check (gst_amount >= 0),
  grand_total numeric(10, 2) not null default 0 check (grand_total >= 0),
  coupon_code text,
  discount_amount numeric(10, 2) not null default 0 check (discount_amount >= 0),
  loyalty_redeemed numeric(10, 2) not null default 0 check (loyalty_redeemed >= 0),
  loyalty_earned numeric(10, 2) not null default 0 check (loyalty_earned >= 0),
  customer_rating integer check (customer_rating is null or (customer_rating >= 1 and customer_rating <= 5)),
  status text not null default 'pending' check (
    status in ('pending', 'accepted', 'preparing', 'ready', 'out_for_delivery', 'delivered', 'cancelled')
  ),
  payment_method text not null default 'counter_cash' check (
    payment_method in ('upi_qr', 'counter_cash')
  ),
  payment_status text not null default 'unpaid' check (
    payment_status in ('unpaid', 'pending_verification', 'paid')
  ),
  upi_ref text,
  ebill_sent_at timestamptz,
  public_bill_token text unique not null default replace(gen_random_uuid()::text, '-', ''),
  rider_name text not null default '',
  rider_phone text not null default '',
  rider_lat numeric(9, 6),
  rider_lng numeric(9, 6),
  rider_heading numeric(5, 2) not null default 0,
  rider_location_updated_at timestamptz,
  delivery_lat numeric(9, 6),
  delivery_lng numeric(9, 6),
  eta_minutes integer,
  tracking_events jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.coupons (
  id text primary key default ('cpn_' || replace(gen_random_uuid()::text, '-', '')),
  restaurant_id text not null references public.restaurants (id) on delete cascade,
  code text not null,
  discount_type text not null check (discount_type in ('percent', 'flat')),
  value numeric(10, 2) not null check (value > 0),
  min_order_amount numeric(10, 2) not null default 0 check (min_order_amount >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (restaurant_id, code)
);

create table if not exists public.customer_feedback (
  id text primary key default ('fb_' || replace(gen_random_uuid()::text, '-', '')),
  restaurant_id text not null references public.restaurants (id) on delete cascade,
  order_id text not null,
  customer_name text not null,
  customer_phone text not null,
  rating integer not null check (rating >= 1 and rating <= 5),
  comment text not null default '',
  created_at timestamptz not null default now()
);

-- Safe additive migrations for existing deployments
alter table public.restaurants add column if not exists loyalty_percent numeric(5, 2) not null default 5;
alter table public.restaurants add column if not exists loyalty_enabled boolean not null default true;
alter table public.restaurants add column if not exists google_review_url text not null default '';
alter table public.restaurants add column if not exists opening_time text not null default '11:00';
alter table public.restaurants add column if not exists closing_time text not null default '23:00';
alter table public.restaurants add column if not exists override_hours boolean not null default false;
alter table public.restaurants add column if not exists gstin text not null default '';
alter table public.restaurants add column if not exists fssai_number text not null default '';
alter table public.restaurants add column if not exists receipt_paper_size text not null default '80mm';
alter table public.restaurants add column if not exists receipt_footer_note text not null default 'Thank you for dining with us! Visit again.';
alter table public.restaurants add column if not exists require_dine_in_pin boolean not null default false;
alter table public.restaurants add column if not exists dine_in_pin text not null default '4829';
alter table public.restaurants add column if not exists plan_tier text not null default 'growth';
alter table public.restaurants add column if not exists subdomain text;
alter table public.restaurants add column if not exists custom_domain text;
alter table public.restaurants add column if not exists billing_status text not null default 'active';
alter table public.restaurants add column if not exists suspended_reason text not null default '';
alter table public.restaurants add column if not exists suspended_at timestamptz;
alter table public.restaurants add column if not exists suspended_by text not null default '';
alter table public.restaurants add column if not exists free_delivery_above numeric(18, 2) not null default 0;
alter table public.restaurants add column if not exists estimated_delivery_mins integer not null default 35;
alter table public.restaurants add column if not exists serviceable_pincodes text[] not null default '{}';
alter table public.restaurants add column if not exists estimated_pickup_mins integer not null default 20;
alter table public.restaurants add column if not exists allow_scheduled_preorders boolean not null default true;
alter table public.restaurants add column if not exists preorder_slot_interval_mins integer not null default 30;
alter table public.restaurants add column if not exists preorder_max_days_ahead integer not null default 2;
alter table public.restaurants add column if not exists pickup_instructions text not null default '';
alter table public.restaurants add column if not exists dine_in_pay_at_table boolean not null default true;
alter table public.restaurants add column if not exists dine_in_pay_at_counter boolean not null default true;
alter table public.restaurants add column if not exists dine_in_service_charge_percent numeric(5, 2) not null default 0;
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'restaurants_free_delivery_above_check'
      and conrelid = 'public.restaurants'::regclass
  ) then
    alter table public.restaurants
      add constraint restaurants_free_delivery_above_check
      check (free_delivery_above >= 0);
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'restaurants_estimated_delivery_mins_check'
      and conrelid = 'public.restaurants'::regclass
  ) then
    alter table public.restaurants
      add constraint restaurants_estimated_delivery_mins_check
      check (estimated_delivery_mins >= 5 and estimated_delivery_mins <= 180);
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'restaurants_estimated_pickup_mins_check'
      and conrelid = 'public.restaurants'::regclass
  ) then
    alter table public.restaurants
      add constraint restaurants_estimated_pickup_mins_check
      check (estimated_pickup_mins >= 5 and estimated_pickup_mins <= 120);
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'restaurants_preorder_slot_interval_check'
      and conrelid = 'public.restaurants'::regclass
  ) then
    alter table public.restaurants
      add constraint restaurants_preorder_slot_interval_check
      check (preorder_slot_interval_mins in (15, 30, 60));
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'restaurants_preorder_max_days_ahead_check'
      and conrelid = 'public.restaurants'::regclass
  ) then
    alter table public.restaurants
      add constraint restaurants_preorder_max_days_ahead_check
      check (preorder_max_days_ahead >= 0 and preorder_max_days_ahead <= 7);
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'restaurants_dine_in_service_charge_percent_check'
      and conrelid = 'public.restaurants'::regclass
  ) then
    alter table public.restaurants
      add constraint restaurants_dine_in_service_charge_percent_check
      check (dine_in_service_charge_percent >= 0 and dine_in_service_charge_percent <= 15);
  end if;
end $$;
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'restaurants_billing_status_check'
      and conrelid = 'public.restaurants'::regclass
  ) then
    alter table public.restaurants
      add constraint restaurants_billing_status_check
      check (billing_status in ('active', 'past_due', 'suspended'));
  end if;
end $$;
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'restaurants_plan_tier_check'
      and conrelid = 'public.restaurants'::regclass
  ) then
    alter table public.restaurants
      add constraint restaurants_plan_tier_check
      check (plan_tier in ('starter', 'growth', 'pro', 'enterprise'));
  end if;
end $$;
alter table public.menu_items add column if not exists variants jsonb not null default '[]'::jsonb;
alter table public.menu_items add column if not exists addons jsonb not null default '[]'::jsonb;
alter table public.orders add column if not exists coupon_code text;
alter table public.orders add column if not exists discount_amount numeric(10, 2) not null default 0;
alter table public.orders add column if not exists loyalty_redeemed numeric(10, 2) not null default 0;
alter table public.orders add column if not exists loyalty_earned numeric(10, 2) not null default 0;
alter table public.orders add column if not exists customer_rating integer;
alter table public.orders add column if not exists ebill_sent_at timestamptz;
alter table public.orders add column if not exists public_bill_token text;
alter table public.orders add column if not exists delivery_landmark text not null default '';
alter table public.orders add column if not exists delivery_pincode text not null default '';
alter table public.orders add column if not exists delivery_instructions text not null default '';
alter table public.orders add column if not exists is_scheduled boolean not null default false;
alter table public.orders add column if not exists scheduled_for timestamptz;
alter table public.orders add column if not exists pickup_code text not null default '';
alter table public.orders add column if not exists service_charge_amount numeric(10, 2) not null default 0;
update public.orders
  set public_bill_token = replace(gen_random_uuid()::text, '-', '')
  where public_bill_token is null or length(trim(public_bill_token)) = 0;
alter table public.orders alter column public_bill_token set default replace(gen_random_uuid()::text, '-', '');
alter table public.orders alter column public_bill_token set not null;

-- High-concurrency B-Tree & unique indexes for multi-tenant scale
create unique index if not exists idx_restaurants_slug_unique on public.restaurants (slug);
create unique index if not exists idx_restaurants_subdomain_lower_unique
  on public.restaurants (lower(subdomain))
  where subdomain is not null and length(trim(subdomain)) > 0;
create unique index if not exists idx_restaurants_custom_domain_lower_unique
  on public.restaurants (lower(custom_domain))
  where custom_domain is not null and length(trim(custom_domain)) > 0;
create index if not exists idx_restaurant_tables_restaurant_id on public.restaurant_tables (restaurant_id);
create unique index if not exists idx_restaurant_tables_qr_token_unique on public.restaurant_tables (qr_token);
create index if not exists idx_staff_user_id on public.restaurant_staff (user_id);
create index if not exists idx_staff_restaurant_id on public.restaurant_staff (restaurant_id);
create index if not exists idx_categories_restaurant_sort on public.categories (restaurant_id, sort_order);
create index if not exists idx_menu_items_rest_cat_stock on public.menu_items (restaurant_id, category_id, in_stock);
create index if not exists idx_orders_restaurant_created on public.orders (restaurant_id, created_at desc);
create unique index if not exists idx_orders_public_bill_token on public.orders (public_bill_token);
create index if not exists idx_coupons_restaurant_code on public.coupons (restaurant_id, code);
create index if not exists idx_feedback_restaurant_created on public.customer_feedback (restaurant_id, created_at desc);

-- -----------------------------------------------------------------------------
-- 2. ROLE HELPER FUNCTIONS (Security Definer avoids recursive RLS checks)
-- -----------------------------------------------------------------------------

create or replace function public.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.restaurant_staff
    where user_id = auth.uid()
      and role = 'super_admin'
  );
$$;

create or replace function public.is_restaurant_owner(target_restaurant_id text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.restaurant_staff
    where user_id = auth.uid()
      and role = 'owner'
      and restaurant_id = target_restaurant_id
  );
$$;

create or replace function public.is_active_restaurant(target_restaurant_id text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.restaurants
    where id = target_restaurant_id
      and is_active = true
  );
$$;

-- Exact single-order public digital invoice & tracker lookup (zero anonymous orders listing).
-- Matches strictly on non-enumerable public_bill_token (never sequential IDs), omits delivery_address,
-- and masks customer_phone to last 4 digits (e.g. ******4321).
create or replace function public.get_public_order_receipt(p_order_id text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  found_order public.orders%rowtype;
  found_restaurant public.restaurants%rowtype;
  v_digits text;
  v_visible text;
  v_masked_phone text := '';
begin
  if p_order_id is null or length(trim(p_order_id)) < 16 then
    return null;
  end if;

  select *
    into found_order
    from public.orders
    where public_bill_token = trim(p_order_id)
    limit 1;

  if not found then
    return null;
  end if;

  select *
    into found_restaurant
    from public.restaurants
    where id = found_order.restaurant_id
      and is_active = true
    limit 1;

  if not found then
    return null;
  end if;

  v_digits := regexp_replace(coalesce(found_order.customer_phone, ''), '[^0-9]', '', 'g');
  if length(v_digits) >= 4 then
    v_visible := case when length(v_digits) >= 10 then right(v_digits, 10) else v_digits end;
    v_masked_phone := repeat('*', greatest(0, length(v_visible) - 4)) || right(v_visible, 4);
  end if;

  return jsonb_build_object(
    'order', jsonb_build_object(
      'id', found_order.id,
      'restaurant_id', found_order.restaurant_id,
      'customer_name', found_order.customer_name,
      'customer_phone', v_masked_phone,
      'delivery_address', null,
      'order_type', found_order.order_type,
      'table_number', found_order.table_number,
      'is_scheduled', found_order.is_scheduled,
      'scheduled_for', found_order.scheduled_for,
      'pickup_code', found_order.pickup_code,
      'items', found_order.items,
      'subtotal', found_order.subtotal,
      'delivery_fee', found_order.delivery_fee,
      'packaging_fee', found_order.packaging_fee,
      'service_charge_amount', coalesce(found_order.service_charge_amount, 0),
      'gst_amount', found_order.gst_amount,
      'grand_total', found_order.grand_total,
      'coupon_code', found_order.coupon_code,
      'discount_amount', found_order.discount_amount,
      'loyalty_redeemed', found_order.loyalty_redeemed,
      'loyalty_earned', found_order.loyalty_earned,
      'customer_rating', found_order.customer_rating,
      'status', found_order.status,
      'payment_method', found_order.payment_method,
      'payment_status', found_order.payment_status,
      'upi_ref', found_order.upi_ref,
      'ebill_sent_at', found_order.ebill_sent_at,
      'public_bill_token', found_order.public_bill_token,
      'created_at', found_order.created_at
    ),
    'restaurant', jsonb_build_object(
      'id', found_restaurant.id,
      'slug', found_restaurant.slug,
      'name', found_restaurant.name,
      'tagline', found_restaurant.tagline,
      'logo_url', found_restaurant.logo_url,
      'banner_url', found_restaurant.banner_url,
      'primary_color', found_restaurant.primary_color,
      'phone', found_restaurant.phone,
      'address', found_restaurant.address,
      'is_open', found_restaurant.is_open,
      'is_active', found_restaurant.is_active,
      'delivery_fee', found_restaurant.delivery_fee,
      'packaging_fee', found_restaurant.packaging_fee,
      'gst_percent', found_restaurant.gst_percent,
      'min_order_amount', found_restaurant.min_order_amount,
      'free_delivery_above', found_restaurant.free_delivery_above,
      'estimated_delivery_mins', found_restaurant.estimated_delivery_mins,
      'serviceable_pincodes', found_restaurant.serviceable_pincodes,
      'estimated_pickup_mins', found_restaurant.estimated_pickup_mins,
      'allow_scheduled_preorders', found_restaurant.allow_scheduled_preorders,
      'preorder_slot_interval_mins', found_restaurant.preorder_slot_interval_mins,
      'preorder_max_days_ahead', found_restaurant.preorder_max_days_ahead,
      'pickup_instructions', found_restaurant.pickup_instructions,
      'upi_id', found_restaurant.upi_id,
      'upi_qr_image_url', found_restaurant.upi_qr_image_url,
      'payment_modes', found_restaurant.payment_modes,
      'loyalty_percent', found_restaurant.loyalty_percent,
      'loyalty_enabled', found_restaurant.loyalty_enabled,
      'google_review_url', found_restaurant.google_review_url,
      'opening_time', found_restaurant.opening_time,
      'closing_time', found_restaurant.closing_time,
      'override_hours', found_restaurant.override_hours,
      'gstin', found_restaurant.gstin,
      'fssai_number', found_restaurant.fssai_number,
      'receipt_paper_size', found_restaurant.receipt_paper_size,
      'receipt_footer_note', found_restaurant.receipt_footer_note,
      'dine_in_pay_at_table', coalesce(found_restaurant.dine_in_pay_at_table, true),
      'dine_in_pay_at_counter', coalesce(found_restaurant.dine_in_pay_at_counter, true),
      'dine_in_service_charge_percent', coalesce(found_restaurant.dine_in_service_charge_percent, 0),
      'created_at', found_restaurant.created_at
    )
  );
end;
$$;

-- Backwards-compatible alias delegating to get_public_order_receipt
create or replace function public.get_public_invoice(target_order_id text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select public.get_public_order_receipt(target_order_id);
$$;

grant execute on function public.get_public_order_receipt(text) to anon, authenticated;
grant execute on function public.get_public_invoice(text) to anon, authenticated;

-- Exact single-table QR token verification (never exposes other tables' tokens or dine_in_pin)
create or replace function public.resolve_public_table_qr(
  p_restaurant_id text,
  p_qr_token text
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  found_table public.restaurant_tables%rowtype;
  found_rest public.restaurants%rowtype;
begin
  if p_restaurant_id is null or p_qr_token is null or length(trim(p_qr_token)) < 12 then
    return null;
  end if;

  select * into found_rest
    from public.restaurants
    where id = trim(p_restaurant_id)
      and is_active = true
    limit 1;

  if not found then
    return null;
  end if;

  if exists (
    select 1
    from public.tenant_feature_overrides
    where restaurant_id = found_rest.id
      and feature_key = 'channel_qr_dinein'
      and is_enabled = false
  ) then
    return null;
  end if;

  select * into found_table
    from public.restaurant_tables
    where restaurant_id = found_rest.id
      and qr_token = trim(p_qr_token)
      and is_active = true
    limit 1;

  if not found then
    return null;
  end if;

  return jsonb_build_object(
    'id', found_table.id,
    'restaurant_id', found_table.restaurant_id,
    'table_number', found_table.table_number,
    'is_active', found_table.is_active,
    'require_dine_in_pin', coalesce(found_rest.require_dine_in_pin, false)
  );
end;
$$;

grant execute on function public.resolve_public_table_qr(text, text) to anon, authenticated;

-- Authoritative server-side public order placement RPC.
-- Recomputes all dish prices, variants, add-ons, coupons, packaging/delivery fees, GST,
-- loyalty credits, and grand total strictly from database records, forces pending/unpaid status,
-- and resolves dine-in tableNumber strictly from restaurant_tables via qr_token + optional Dine-in PIN.
create or replace function public.place_public_order(
  p_restaurant_id text,
  p_customer_name text,
  p_customer_phone text,
  p_order_type text,
  p_payment_method text,
  p_items jsonb,
  p_order_id text default null,
  p_delivery_address text default null,
  p_table_number text default null,
  p_payment_status text default null,
  p_upi_ref text default null,
  p_coupon_code text default null,
  p_loyalty_redeemed numeric default 0,
  p_submitted_grand_total numeric default null,
  p_table_token text default null,
  p_dine_in_pin text default null,
  p_delivery_landmark text default null,
  p_delivery_pincode text default null,
  p_delivery_instructions text default null,
  p_is_scheduled boolean default false,
  p_scheduled_for timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rest public.restaurants%rowtype;
  v_table public.restaurant_tables%rowtype;
  v_item_input jsonb;
  v_menu public.menu_items%rowtype;
  v_qty integer;
  v_variant_name text;
  v_variant_obj jsonb;
  v_addon_name text;
  v_addon_obj jsonb;
  v_selected_addons jsonb := '[]'::jsonb;
  v_addons_total numeric(10, 2) := 0;
  v_unit_price numeric(10, 2);
  v_submitted_price numeric(10, 2);
  v_cooking_note text;
  v_verified_items jsonb := '[]'::jsonb;
  v_subtotal numeric(10, 2) := 0;
  v_coupon public.coupons%rowtype;
  v_discount numeric(10, 2) := 0;
  v_applied_coupon text := null;
  v_discounted_subtotal numeric(10, 2);
  v_packaging_fee numeric(10, 2);
  v_delivery_fee numeric(10, 2);
  v_service_charge_percent numeric(5, 2) := 0;
  v_service_charge_amount numeric(10, 2) := 0;
  v_taxable_base numeric(10, 2);
  v_gst_amount numeric(10, 2);
  v_pre_loyalty numeric(10, 2);
  v_available_loyalty numeric(10, 2) := 0;
  v_loyalty_redeemed numeric(10, 2) := 0;
  v_loyalty_earned numeric(10, 2) := 0;
  v_grand_total numeric(10, 2);
  v_clean_name text;
  v_clean_phone text;
  v_clean_address text;
  v_clean_landmark text := '';
  v_clean_pincode text := '';
  v_clean_instructions text := '';
  v_clean_table text;
  v_clean_ref text;
  v_clean_order_id text;
  v_public_bill_token text;
  v_initial_payment_status text;
  v_now_min integer;
  v_open_min integer;
  v_close_min integer;
  v_within_hours boolean := true;
  v_is_scheduled boolean := false;
  v_scheduled_for timestamptz := null;
  v_pickup_code text := '';
  v_menu_dynamic_enabled boolean := true;
  v_inserted public.orders%rowtype;
begin
  -- Block client attempts to force paid status on public checkout
  if p_payment_status is not null and lower(trim(p_payment_status)) = 'paid' then
    raise exception 'Public orders cannot be marked as paid from checkout.';
  end if;

  select * into v_rest
    from public.restaurants
    where id = trim(coalesce(p_restaurant_id, ''))
    limit 1;

  if not found or v_rest.is_active is distinct from true then
    raise exception 'Restaurant not found or temporarily unavailable.';
  end if;

  if p_order_type not in ('delivery', 'pickup', 'dine_in') then
    raise exception 'Invalid order type.';
  end if;

  if p_order_type = 'dine_in' then
    if exists (
      select 1
      from public.tenant_feature_overrides
      where restaurant_id = v_rest.id
        and feature_key = 'channel_qr_dinein'
        and is_enabled = false
    ) then
      raise exception 'FEATURE_DISABLED: QR Code Dine-In ordering is currently disabled for this restaurant.';
    end if;
  end if;

  if p_order_type = 'pickup' then
    v_pickup_code := 'PK-' || floor(1000 + random() * 9000)::int::text;
    if coalesce(p_is_scheduled, false) = true then
      if coalesce(v_rest.allow_scheduled_preorders, true) = false then
        raise exception 'PREORDERS_DISABLED: Scheduled pre-orders are currently disabled for this restaurant.';
      end if;
      if p_scheduled_for is null or p_scheduled_for < (now() + make_interval(mins => greatest(5, coalesce(v_rest.estimated_pickup_mins, 20)))) then
        raise exception 'INVALID_SCHEDULE_SLOT: Please choose a valid future pickup time slot.';
      end if;
      v_is_scheduled := true;
      v_scheduled_for := p_scheduled_for;
    end if;
  end if;

  if v_rest.is_open is distinct from true and not v_is_scheduled then
    raise exception 'Restaurant is currently closed.';
  end if;

  -- Enforce kitchen hours unless owner enabled override_hours or order is a valid scheduled pre-order
  if not v_is_scheduled
     and coalesce(v_rest.override_hours, false) = false
     and v_rest.opening_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
     and v_rest.closing_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
    v_now_min := extract(hour from (now() at time zone 'Asia/Kolkata'))::int * 60
               + extract(minute from (now() at time zone 'Asia/Kolkata'))::int;
    v_open_min := split_part(v_rest.opening_time, ':', 1)::int * 60
                + split_part(v_rest.opening_time, ':', 2)::int;
    v_close_min := split_part(v_rest.closing_time, ':', 1)::int * 60
                 + split_part(v_rest.closing_time, ':', 2)::int;
    if v_open_min < v_close_min then
      v_within_hours := (v_now_min >= v_open_min and v_now_min < v_close_min);
    elsif v_open_min > v_close_min then
      v_within_hours := (v_now_min >= v_open_min or v_now_min < v_close_min);
    end if;
    if not v_within_hours then
      raise exception 'Kitchen is currently closed.';
    end if;
  end if;

  if p_payment_method not in ('upi_qr', 'counter_cash') then
    raise exception 'Invalid payment method.';
  end if;

  if p_payment_method = 'upi_qr' and coalesce((v_rest.payment_modes ->> 'upi_qr')::boolean, true) = false then
    raise exception 'UPI QR payment is currently disabled for this restaurant.';
  end if;
  if p_payment_method = 'counter_cash' and coalesce((v_rest.payment_modes ->> 'pay_at_counter')::boolean, true) = false then
    raise exception 'Pay at Counter / Cash is currently disabled for this restaurant.';
  end if;
  if p_order_type = 'dine_in' then
    if p_payment_method = 'upi_qr' and coalesce(v_rest.dine_in_pay_at_table, true) = false then
      raise exception 'PAYMENT_MODE_DISABLED: Pay-at-Table UPI QR is currently disabled for dine-in orders.';
    end if;
    if p_payment_method = 'counter_cash' and coalesce(v_rest.dine_in_pay_at_counter, true) = false then
      raise exception 'PAYMENT_MODE_DISABLED: Pay at Counter is currently disabled for dine-in orders.';
    end if;
  end if;

  v_clean_name := left(trim(regexp_replace(coalesce(p_customer_name, ''), '[[:cntrl:]]+', ' ', 'g')), 80);
  if length(v_clean_name) < 2 then
    raise exception 'Please enter a valid customer name.';
  end if;

  v_clean_phone := regexp_replace(coalesce(p_customer_phone, ''), '[^0-9]', '', 'g');
  if length(v_clean_phone) = 12 and left(v_clean_phone, 2) = '91' then
    v_clean_phone := substring(v_clean_phone from 3);
  elsif length(v_clean_phone) = 11 and left(v_clean_phone, 1) = '0' then
    v_clean_phone := substring(v_clean_phone from 2);
  end if;
  if v_clean_phone !~ '^[6-9][0-9]{9}$' then
    raise exception 'Please enter a valid 10-digit Indian mobile number.';
  end if;

  -- Serialize concurrent checkouts per (restaurant, customer phone) in this transaction
  -- to eliminate parallel double-spend race conditions on loyalty point redemption.
  perform pg_advisory_xact_lock(hashtext(v_rest.id || ':' || v_clean_phone));

  v_clean_address := case
    when p_order_type = 'delivery' then nullif(left(trim(regexp_replace(coalesce(p_delivery_address, ''), '[[:cntrl:]]+', ' ', 'g')), 300), '')
    else null
  end;
  if p_order_type = 'delivery' and (v_clean_address is null or length(v_clean_address) < 5) then
    raise exception 'Please enter a valid delivery address.';
  end if;

  if p_order_type = 'delivery' then
    v_clean_landmark := left(trim(regexp_replace(coalesce(p_delivery_landmark, ''), '[[:cntrl:]]+', ' ', 'g')), 120);
    v_clean_instructions := left(trim(regexp_replace(coalesce(p_delivery_instructions, ''), '[[:cntrl:]]+', ' ', 'g')), 200);
    v_clean_pincode := regexp_replace(coalesce(p_delivery_pincode, ''), '[^0-9]', '', 'g');
    if length(v_clean_pincode) > 0 and v_clean_pincode !~ '^[0-9]{6}$' then
      raise exception 'Please enter a valid 6-digit Indian PIN code.';
    end if;
    if coalesce(array_length(v_rest.serviceable_pincodes, 1), 0) > 0 then
      if v_clean_pincode !~ '^[0-9]{6}$' then
        raise exception 'Please enter a valid 6-digit Indian PIN code to check delivery serviceability.';
      end if;
      if not (v_clean_pincode = any(v_rest.serviceable_pincodes)) then
        raise exception 'Sorry, this restaurant does not deliver to PIN code % yet.', v_clean_pincode;
      end if;
    end if;
  end if;

  v_clean_table := null;
  if p_order_type = 'dine_in' then
    if p_table_token is null or length(trim(p_table_token)) < 12 then
      raise exception 'Invalid or expired table QR. Please scan the QR code on your table.';
    end if;

    select * into v_table
      from public.restaurant_tables
      where restaurant_id = v_rest.id
        and qr_token = trim(p_table_token)
        and is_active = true
      limit 1;

    if not found then
      raise exception 'Invalid or expired table QR. Please scan the QR code on your table.';
    end if;

    -- Strictly ignore any client-supplied p_table_number
    v_clean_table := v_table.table_number;

    if coalesce(v_rest.require_dine_in_pin, false) = true then
      if coalesce(p_dine_in_pin, '') !~ '^[0-9]{4}$'
         or coalesce(v_rest.dine_in_pin, '') !~ '^[0-9]{4}$'
         or trim(p_dine_in_pin) <> trim(v_rest.dine_in_pin) then
        raise exception 'Invalid 4-digit Table PIN. Please ask your server for today''s Dine-In PIN.';
      end if;
    end if;
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Cart cannot be empty.';
  end if;
  if jsonb_array_length(p_items) > 50 then
    raise exception 'Too many items in a single order.';
  end if;

  for v_item_input in select * from jsonb_array_elements(p_items) loop
    v_qty := floor(coalesce((v_item_input ->> 'qty')::numeric, 0))::int;
    if v_qty < 1 or v_qty > 25 or (v_item_input ->> 'qty')::numeric <> v_qty then
      raise exception 'Invalid item quantity (must be between 1 and 25).';
    end if;

    select * into v_menu
      from public.menu_items
      where id = trim(coalesce(v_item_input ->> 'menuItemId', ''))
        and restaurant_id = v_rest.id
      limit 1;

    if not found then
      raise exception 'One or more items do not belong to this restaurant menu.';
    end if;

    select coalesce(is_enabled, true) into v_menu_dynamic_enabled
      from public.tenant_feature_overrides
      where restaurant_id = v_rest.id
        and feature_key = 'menu_dynamic'
      limit 1;
    if v_menu_dynamic_enabled is null then
      v_menu_dynamic_enabled := true;
    end if;

    if v_menu_dynamic_enabled = true and v_menu.in_stock is distinct from true then
      raise exception 'ITEM_OUT_OF_STOCK: Item ''%'' is currently out of stock.', v_menu.name;
    end if;

    if v_menu_dynamic_enabled = false and coalesce(v_menu.is_combo, false) = true then
      raise exception 'FEATURE_DISABLED: Combo bundles are currently disabled for this restaurant.';
    end if;

    v_unit_price := round(v_menu.price::numeric, 2);
    v_variant_obj := null;
    v_variant_name := nullif(left(trim(coalesce(v_item_input ->> 'selectedVariantName', '')), 80), '');

    if v_variant_name is not null then
      if v_menu_dynamic_enabled = false then
        raise exception 'FEATURE_DISABLED: Dynamic menu options are currently disabled for this restaurant.';
      end if;
      select elem into v_variant_obj
        from jsonb_array_elements(coalesce(v_menu.variants, '[]'::jsonb)) elem
        where lower(trim(coalesce(elem ->> 'name', ''))) = lower(v_variant_name)
        limit 1;
      if v_variant_obj is null then
        raise exception 'Invalid portion option for %.', v_menu.name;
      end if;
      v_unit_price := round((v_variant_obj ->> 'price')::numeric, 2);
      v_variant_obj := jsonb_build_object(
        'name', v_variant_obj ->> 'name',
        'price', v_unit_price
      );
    end if;

    v_selected_addons := '[]'::jsonb;
    v_addons_total := 0;
    if jsonb_typeof(coalesce(v_item_input -> 'selectedAddonNames', '[]'::jsonb)) = 'array' then
      for v_addon_name in
        select distinct trim(value)
          from jsonb_array_elements_text(coalesce(v_item_input -> 'selectedAddonNames', '[]'::jsonb)) value
          where length(trim(value)) > 0
      loop
        if v_menu_dynamic_enabled = false then
          raise exception 'FEATURE_DISABLED: Dynamic menu options are currently disabled for this restaurant.';
        end if;
        select elem into v_addon_obj
          from jsonb_array_elements(coalesce(v_menu.addons, '[]'::jsonb)) elem
          where lower(trim(coalesce(elem ->> 'name', ''))) = lower(v_addon_name)
          limit 1;
        if v_addon_obj is null then
          raise exception 'Invalid add-on for %.', v_menu.name;
        end if;
        v_addons_total := v_addons_total + round((v_addon_obj ->> 'price')::numeric, 2);
        v_selected_addons := v_selected_addons || jsonb_build_array(
          jsonb_build_object(
            'name', v_addon_obj ->> 'name',
            'price', round((v_addon_obj ->> 'price')::numeric, 2)
          )
        );
      end loop;
    end if;

    v_unit_price := greatest(0, round(v_unit_price + v_addons_total, 2));

    if v_item_input ? 'submittedPrice' and v_item_input ->> 'submittedPrice' is not null then
      v_submitted_price := round((v_item_input ->> 'submittedPrice')::numeric, 2);
      if abs(v_submitted_price - v_unit_price) > 0.05 then
        raise exception 'Price mismatch detected for %.', v_menu.name;
      end if;
    end if;

    v_cooking_note := nullif(left(trim(regexp_replace(coalesce(v_item_input ->> 'cookingNote', ''), '[[:cntrl:]]+', ' ', 'g')), 180), '');

    v_verified_items := v_verified_items || jsonb_build_array(
      jsonb_strip_nulls(jsonb_build_object(
        'menuItemId', v_menu.id,
        'name', left(v_menu.name, 120),
        'price', v_unit_price,
        'qty', v_qty,
        'isVeg', v_menu.is_veg,
        'selectedVariant', v_variant_obj,
        'selectedAddons', case when jsonb_array_length(v_selected_addons) > 0 then v_selected_addons else null end,
        'cookingNote', v_cooking_note
      ))
    );

    v_subtotal := round(v_subtotal + (v_unit_price * v_qty), 2);
  end loop;

  -- Tenant-scoped active coupon validation with row-level lock (prevents concurrent race conditions)
  if p_coupon_code is not null and length(trim(p_coupon_code)) > 0 then
    select * into v_coupon
      from public.coupons
      where restaurant_id = v_rest.id
        and is_active = true
        and upper(code) = upper(regexp_replace(trim(p_coupon_code), '[^A-Za-z0-9_-]', '', 'g'))
      limit 1
      for update;
    if found and v_subtotal >= v_coupon.min_order_amount then
      if v_coupon.discount_type = 'percent' then
        v_discount := least(v_subtotal, round((v_subtotal * least(100, greatest(0, v_coupon.value))) / 100.0, 2));
      else
        v_discount := least(v_subtotal, round(greatest(0, v_coupon.value), 2));
      end if;
      if v_discount > 0 then
        v_applied_coupon := v_coupon.code;
      end if;
    end if;
  end if;

  if p_order_type = 'delivery' and coalesce(v_rest.min_order_amount, 0) > 0 and v_subtotal < v_rest.min_order_amount then
    raise exception 'Minimum order value for delivery is ₹%.', v_rest.min_order_amount;
  end if;

  v_discounted_subtotal := greatest(0, round(v_subtotal - v_discount, 2));
  -- Dine-in orders NEVER incur packaging or delivery charges.
  v_packaging_fee := case
    when p_order_type = 'dine_in' then 0
    else greatest(0, round(v_rest.packaging_fee, 2))
  end;
  v_delivery_fee := case
    when p_order_type <> 'delivery' then 0
    when coalesce(v_rest.free_delivery_above, 0) > 0 and v_discounted_subtotal >= v_rest.free_delivery_above then 0
    else greatest(0, round(v_rest.delivery_fee, 2))
  end;
  if p_order_type = 'dine_in' then
    v_service_charge_percent := least(15, greatest(0, coalesce(v_rest.dine_in_service_charge_percent, 0)));
    v_service_charge_amount := case
      when v_service_charge_percent > 0 then round((v_discounted_subtotal * v_service_charge_percent) / 100.0, 2)
      else 0
    end;
  else
    v_service_charge_percent := 0;
    v_service_charge_amount := 0;
  end if;
  v_taxable_base := round(v_discounted_subtotal + v_packaging_fee + v_delivery_fee + v_service_charge_amount, 2);
  v_gst_amount := round((v_taxable_base * greatest(0, v_rest.gst_percent)) / 100.0, 2);
  v_pre_loyalty := round(v_taxable_base + v_gst_amount, 2);

  -- Compute server-authoritative loyalty balance for this phone + restaurant
  if coalesce(v_rest.loyalty_enabled, true) = true and coalesce(p_loyalty_redeemed, 0) > 0 then
    select greatest(0, round(coalesce(sum(loyalty_earned - loyalty_redeemed), 0), 2))
      into v_available_loyalty
      from public.orders
      where restaurant_id = v_rest.id
        and status <> 'cancelled'
        and right(regexp_replace(customer_phone, '[^0-9]', '', 'g'), 10) = v_clean_phone;

    v_loyalty_redeemed := least(v_pre_loyalty, v_available_loyalty, round(greatest(0, p_loyalty_redeemed), 2));
  end if;

  v_grand_total := greatest(0, round(v_pre_loyalty - v_loyalty_redeemed, 2));

  if p_submitted_grand_total is not null and abs(round(p_submitted_grand_total, 2) - v_grand_total) > 0.50 then
    raise exception 'Order total does not match current menu pricing.';
  end if;

  if coalesce(v_rest.loyalty_enabled, true) = true and v_rest.loyalty_percent > 0 then
    v_loyalty_earned := round((v_discounted_subtotal * least(50, greatest(0, v_rest.loyalty_percent))) / 100.0, 2);
  end if;

  v_clean_ref := case
    when p_payment_method = 'upi_qr' then nullif(left(trim(regexp_replace(coalesce(p_upi_ref, ''), '[^a-zA-Z0-9._/\- ]', '', 'g')), 40), '')
    else null
  end;

  v_clean_order_id := nullif(left(regexp_replace(coalesce(p_order_id, ''), '[^a-zA-Z0-9_-]', '', 'g'), 40), '');
  if v_clean_order_id is null then
    v_clean_order_id := 'ORD-' || floor(10000 + random() * 89999)::int::text;
  end if;

  v_initial_payment_status := case
    when p_payment_method = 'upi_qr' then 'pending_verification'
    else 'unpaid'
  end;

  v_public_bill_token := replace(gen_random_uuid()::text, '-', '');

  insert into public.orders (
    id,
    restaurant_id,
    customer_name,
    customer_phone,
    delivery_address,
    delivery_landmark,
    delivery_pincode,
    delivery_instructions,
    order_type,
    table_number,
    is_scheduled,
    scheduled_for,
    pickup_code,
    items,
    subtotal,
    delivery_fee,
    packaging_fee,
    service_charge_amount,
    gst_amount,
    grand_total,
    coupon_code,
    discount_amount,
    loyalty_redeemed,
    loyalty_earned,
    status,
    payment_method,
    payment_status,
    upi_ref,
    public_bill_token
  ) values (
    v_clean_order_id,
    v_rest.id,
    v_clean_name,
    v_clean_phone,
    v_clean_address,
    v_clean_landmark,
    v_clean_pincode,
    v_clean_instructions,
    p_order_type,
    v_clean_table,
    v_is_scheduled,
    v_scheduled_for,
    v_pickup_code,
    v_verified_items,
    v_subtotal,
    v_delivery_fee,
    v_packaging_fee,
    v_service_charge_amount,
    v_gst_amount,
    v_grand_total,
    v_applied_coupon,
    v_discount,
    v_loyalty_redeemed,
    v_loyalty_earned,
    'pending',
    p_payment_method,
    v_initial_payment_status,
    v_clean_ref,
    v_public_bill_token
  )
  returning * into v_inserted;

  return to_jsonb(v_inserted);
end;
$$;

grant execute on function public.place_public_order(
  text, text, text, text, text, jsonb, text, text, text, text, text, text, numeric, numeric, text, text, text, text, text, boolean, timestamptz
) to anon, authenticated;

-- -----------------------------------------------------------------------------
-- 3. ROW-LEVEL SECURITY (STRICT MULTI-TENANT ISOLATION)
-- -----------------------------------------------------------------------------

alter table public.restaurants enable row level security;
alter table public.restaurant_tables enable row level security;
alter table public.restaurant_staff enable row level security;
alter table public.categories enable row level security;
alter table public.menu_items enable row level security;
alter table public.orders enable row level security;
alter table public.coupons enable row level security;
alter table public.customer_feedback enable row level security;

-- restaurant_tables (private to owners & super admins; anon verifies single token via resolve_public_table_qr RPC)
drop policy if exists "Owners and admins manage restaurant tables" on public.restaurant_tables;
create policy "Owners and admins manage restaurant tables"
  on public.restaurant_tables for all
  to authenticated
  using (public.is_restaurant_owner(restaurant_id) or public.is_super_admin())
  with check (public.is_restaurant_owner(restaurant_id) or public.is_super_admin());

-- restaurants
drop policy if exists "Public can view active restaurants" on public.restaurants;
create policy "Public can view active restaurants"
  on public.restaurants for select
  to anon, authenticated
  using (is_active = true);

drop policy if exists "Owners can view assigned restaurant" on public.restaurants;
create policy "Owners can view assigned restaurant"
  on public.restaurants for select
  to authenticated
  using (public.is_restaurant_owner(id) or public.is_super_admin());

drop policy if exists "Owners can update assigned restaurant" on public.restaurants;
create policy "Owners can update assigned restaurant"
  on public.restaurants for update
  to authenticated
  using (public.is_restaurant_owner(id) or public.is_super_admin())
  with check (public.is_restaurant_owner(id) or public.is_super_admin());

drop policy if exists "Super admins manage all restaurants" on public.restaurants;
create policy "Super admins manage all restaurants"
  on public.restaurants for all
  to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());

-- restaurant_staff
drop policy if exists "Users can view own staff assignments" on public.restaurant_staff;
create policy "Users can view own staff assignments"
  on public.restaurant_staff for select
  to authenticated
  using (user_id = auth.uid() or public.is_super_admin());

drop policy if exists "Super admins manage staff assignments" on public.restaurant_staff;
create policy "Super admins manage staff assignments"
  on public.restaurant_staff for all
  to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());

-- categories
drop policy if exists "Public can view categories of active restaurants" on public.categories;
create policy "Public can view categories of active restaurants"
  on public.categories for select
  to anon, authenticated
  using (
    public.is_active_restaurant(restaurant_id)
    or public.is_restaurant_owner(restaurant_id)
    or public.is_super_admin()
  );

drop policy if exists "Owners and admins manage categories" on public.categories;
create policy "Owners and admins manage categories"
  on public.categories for all
  to authenticated
  using (public.is_restaurant_owner(restaurant_id) or public.is_super_admin())
  with check (public.is_restaurant_owner(restaurant_id) or public.is_super_admin());

-- menu_items
drop policy if exists "Public can view menu items of active restaurants" on public.menu_items;
create policy "Public can view menu items of active restaurants"
  on public.menu_items for select
  to anon, authenticated
  using (
    public.is_active_restaurant(restaurant_id)
    or public.is_restaurant_owner(restaurant_id)
    or public.is_super_admin()
  );

drop policy if exists "Owners and admins manage menu items" on public.menu_items;
create policy "Owners and admins manage menu items"
  on public.menu_items for all
  to authenticated
  using (public.is_restaurant_owner(restaurant_id) or public.is_super_admin())
  with check (public.is_restaurant_owner(restaurant_id) or public.is_super_admin());

-- orders
-- Direct anonymous INSERT is intentionally removed: public checkout must go through
-- SECURITY DEFINER RPC place_public_order(...) so prices, GST, discounts, and payment_status
-- cannot be tampered with by clients.
drop policy if exists "Customers can place orders for active restaurants" on public.orders;

drop policy if exists "Owners and admins can insert scoped orders" on public.orders;
create policy "Owners and admins can insert scoped orders"
  on public.orders for insert
  to authenticated
  with check (public.is_restaurant_owner(restaurant_id) or public.is_super_admin());

drop policy if exists "Owners and admins can view scoped orders" on public.orders;
create policy "Owners and admins can view scoped orders"
  on public.orders for select
  to authenticated
  using (public.is_restaurant_owner(restaurant_id) or public.is_super_admin());

drop policy if exists "Owners and admins can update scoped orders" on public.orders;
create policy "Owners and admins can update scoped orders"
  on public.orders for update
  to authenticated
  using (public.is_restaurant_owner(restaurant_id) or public.is_super_admin())
  with check (public.is_restaurant_owner(restaurant_id) or public.is_super_admin());

drop policy if exists "Owners and admins can delete scoped orders" on public.orders;
create policy "Owners and admins can delete scoped orders"
  on public.orders for delete
  to authenticated
  using (public.is_restaurant_owner(restaurant_id) or public.is_super_admin());

-- coupons
drop policy if exists "Public can view active coupons of active restaurants" on public.coupons;
create policy "Public can view active coupons of active restaurants"
  on public.coupons for select
  to anon, authenticated
  using (
    (is_active = true and public.is_active_restaurant(restaurant_id))
    or public.is_restaurant_owner(restaurant_id)
    or public.is_super_admin()
  );

drop policy if exists "Owners and admins manage coupons" on public.coupons;
create policy "Owners and admins manage coupons"
  on public.coupons for all
  to authenticated
  using (public.is_restaurant_owner(restaurant_id) or public.is_super_admin())
  with check (public.is_restaurant_owner(restaurant_id) or public.is_super_admin());

-- customer_feedback
drop policy if exists "Customers can submit feedback for active restaurants" on public.customer_feedback;
create policy "Customers can submit feedback for active restaurants"
  on public.customer_feedback for insert
  to anon, authenticated
  with check (
    public.is_active_restaurant(restaurant_id)
    and rating >= 1
    and rating <= 5
    and length(customer_name) <= 80
    and length(comment) <= 600
  );

drop policy if exists "Owners and admins can view scoped feedback" on public.customer_feedback;
create policy "Owners and admins can view scoped feedback"
  on public.customer_feedback for select
  to authenticated
  using (public.is_restaurant_owner(restaurant_id) or public.is_super_admin());

drop policy if exists "Owners and admins can delete scoped feedback" on public.customer_feedback;
create policy "Owners and admins can delete scoped feedback"
  on public.customer_feedback for delete
  to authenticated
  using (public.is_restaurant_owner(restaurant_id) or public.is_super_admin());

-- -----------------------------------------------------------------------------
-- 4. SUPABASE STORAGE BUCKET (restaurant-assets)
-- -----------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'restaurant-assets',
  'restaurant-assets',
  true,
  3145728, -- 3 MB max per image
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Public can view restaurant assets" on storage.objects;
create policy "Public can view restaurant assets"
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'restaurant-assets');

drop policy if exists "Authenticated staff can upload restaurant assets" on storage.objects;
create policy "Authenticated staff can upload restaurant assets"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'restaurant-assets'
    and name not like '%..%'
    and name not like '/%'
    and coalesce(array_length(storage.foldername(name), 1), 0) >= 2
    and lower(name) ~ '\.(jpg|jpeg|png|webp)$'
    and (public.is_super_admin() or public.is_restaurant_owner((storage.foldername(name))[1]))
  );

drop policy if exists "Authenticated staff can update restaurant assets" on storage.objects;
create policy "Authenticated staff can update restaurant assets"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'restaurant-assets'
    and name not like '%..%'
    and name not like '/%'
    and coalesce(array_length(storage.foldername(name), 1), 0) >= 2
    and (public.is_super_admin() or public.is_restaurant_owner((storage.foldername(name))[1]))
  )
  with check (
    bucket_id = 'restaurant-assets'
    and name not like '%..%'
    and name not like '/%'
    and coalesce(array_length(storage.foldername(name), 1), 0) >= 2
    and lower(name) ~ '\.(jpg|jpeg|png|webp)$'
    and (public.is_super_admin() or public.is_restaurant_owner((storage.foldername(name))[1]))
  );

drop policy if exists "Authenticated staff can delete restaurant assets" on storage.objects;
create policy "Authenticated staff can delete restaurant assets"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'restaurant-assets'
    and name not like '%..%'
    and name not like '/%'
    and coalesce(array_length(storage.foldername(name), 1), 0) >= 2
    and (public.is_super_admin() or public.is_restaurant_owner((storage.foldername(name))[1]))
  );

-- -----------------------------------------------------------------------------
-- 5. SUPABASE REALTIME FOR LIVE ORDERS
-- -----------------------------------------------------------------------------

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'orders'
  ) then
    alter publication supabase_realtime add table public.orders;
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 6. BOOTSTRAP YOUR FIRST SUPER ADMIN (RUN AFTER CREATING USER IN AUTH)
-- -----------------------------------------------------------------------------
-- Replace YOUR_AUTH_USER_UUID with the UUID from Authentication -> Users:
--
-- insert into public.restaurant_staff (user_id, restaurant_id, role)
-- values ('YOUR_AUTH_USER_UUID', null, 'super_admin');
--
-- To assign a restaurant owner (after creating their restaurant & auth user):
--
-- insert into public.restaurant_staff (user_id, restaurant_id, role)
-- values ('OWNER_AUTH_USER_UUID', 'rest_spice_route', 'owner');

-- -----------------------------------------------------------------------------
-- 7. MODULE #2: PLAN DEFAULTS & PER-TENANT FEATURE OVERRIDES (core_feature_flags)
-- -----------------------------------------------------------------------------

create table if not exists public.tenant_feature_overrides (
  id uuid primary key default gen_random_uuid(),
  restaurant_id text not null references public.restaurants (id) on delete cascade,
  feature_key text not null,
  is_enabled boolean not null,
  updated_by uuid,
  updated_at timestamptz not null default now(),
  unique (restaurant_id, feature_key)
);

create index if not exists idx_tenant_feature_overrides_restaurant_id
  on public.tenant_feature_overrides (restaurant_id);

alter table public.tenant_feature_overrides enable row level security;

drop policy if exists "Public can view tenant feature overrides" on public.tenant_feature_overrides;
create policy "Public can view tenant feature overrides"
  on public.tenant_feature_overrides for select
  to anon, authenticated
  using (true);

drop policy if exists "Super admins can insert tenant feature overrides" on public.tenant_feature_overrides;
create policy "Super admins can insert tenant feature overrides"
  on public.tenant_feature_overrides for insert
  to authenticated
  with check (public.is_super_admin());

drop policy if exists "Super admins can update tenant feature overrides" on public.tenant_feature_overrides;
create policy "Super admins can update tenant feature overrides"
  on public.tenant_feature_overrides for update
  to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());

drop policy if exists "Super admins can delete tenant feature overrides" on public.tenant_feature_overrides;
create policy "Super admins can delete tenant feature overrides"
  on public.tenant_feature_overrides for delete
  to authenticated
  using (public.is_super_admin());

-- Explicit least-privilege Supabase Data API grants
grant select on table public.tenant_feature_overrides to anon;
grant select, insert, update, delete on table public.tenant_feature_overrides to authenticated;

-- -----------------------------------------------------------------------------
-- 8. MODULE #6: SUPER ADMIN CONTROLS & IMMUTABLE AUDIT LOGS (superadmin_controls)
-- -----------------------------------------------------------------------------

create table if not exists public.superadmin_audit_logs (
  id uuid primary key default gen_random_uuid(),
  restaurant_id text not null references public.restaurants (id) on delete cascade,
  actor_id text not null,
  action text not null check (action in (
    'impersonate_start',
    'impersonate_end',
    'billing_suspend',
    'billing_past_due',
    'billing_reactivate'
  )),
  reason text not null default '',
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_superadmin_audit_logs_restaurant_created
  on public.superadmin_audit_logs (restaurant_id, created_at desc);

alter table public.superadmin_audit_logs enable row level security;

drop policy if exists "Super admins can view audit logs" on public.superadmin_audit_logs;
create policy "Super admins can view audit logs"
  on public.superadmin_audit_logs for select
  to authenticated
  using (public.is_super_admin());

drop policy if exists "Super admins can insert audit logs" on public.superadmin_audit_logs;
create policy "Super admins can insert audit logs"
  on public.superadmin_audit_logs for insert
  to authenticated
  with check (public.is_super_admin());

-- Deliberately NO update or delete policies: audit logs are append-only/immutable.
grant select, insert on table public.superadmin_audit_logs to authenticated;

-- ─────────────────────────────────────────────────────────────────────
-- Module #10: Smart Dynamic Menu (menu_dynamic) idempotent migration
-- ─────────────────────────────────────────────────────────────────────
alter table public.menu_items
  add column if not exists dietary_tags text[] not null default '{}'::text[];
alter table public.menu_items
  add column if not exists allergens text[] not null default '{}'::text[];
alter table public.menu_items
  add column if not exists spice_level text not null default 'none';
alter table public.menu_items
  add column if not exists is_combo boolean not null default false;
alter table public.menu_items
  add column if not exists combo_items jsonb not null default '[]'::jsonb;
alter table public.menu_items
  add column if not exists compare_at_price numeric(18, 2) not null default 0;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'menu_items_spice_level_check'
  ) then
    alter table public.menu_items
      add constraint menu_items_spice_level_check
      check (spice_level in ('none', 'mild', 'medium', 'spicy'));
  end if;
  if not exists (
    select 1 from pg_constraint where conname = 'menu_items_compare_at_price_check'
  ) then
    alter table public.menu_items
      add constraint menu_items_compare_at_price_check
      check (compare_at_price >= 0);
  end if;
end $$;

-- ─────────────────────────────────────────────────────────────────────
-- Module #12: Live Order Tracking & Rider GPS Map (order_live_tracking)
-- ─────────────────────────────────────────────────────────────────────
alter table public.restaurants
  add column if not exists latitude numeric(9, 6) not null default 26.846700;
alter table public.restaurants
  add column if not exists longitude numeric(9, 6) not null default 80.946200;

alter table public.orders
  add column if not exists rider_name text not null default '';
alter table public.orders
  add column if not exists rider_phone text not null default '';
alter table public.orders
  add column if not exists rider_lat numeric(9, 6);
alter table public.orders
  add column if not exists rider_lng numeric(9, 6);
alter table public.orders
  add column if not exists rider_heading numeric(5, 2) not null default 0;
alter table public.orders
  add column if not exists rider_location_updated_at timestamptz;
alter table public.orders
  add column if not exists delivery_lat numeric(9, 6);
alter table public.orders
  add column if not exists delivery_lng numeric(9, 6);
alter table public.orders
  add column if not exists eta_minutes integer;
alter table public.orders
  add column if not exists tracking_events jsonb not null default '[]'::jsonb;

do $$
declare
  v_constraint_name text;
begin
  select c.conname
    into v_constraint_name
    from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any(c.conkey)
   where c.conrelid = 'public.orders'::regclass
     and c.contype = 'c'
     and a.attname = 'status'
   limit 1;

  if v_constraint_name is not null then
    execute format('alter table public.orders drop constraint %I', v_constraint_name);
  end if;

  alter table public.orders
    add constraint orders_status_check
    check (status in ('pending', 'accepted', 'preparing', 'ready', 'out_for_delivery', 'delivered', 'cancelled'));
end $$;

create or replace function public.get_public_order_tracking(
  p_order_id text,
  p_token text
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  found_order public.orders%rowtype;
  found_restaurant public.restaurants%rowtype;
  v_digits text;
  v_visible text;
  v_masked_rider_phone text := '';
  v_override boolean;
  v_plan_tier text;
  v_feature_enabled boolean;
begin
  if p_order_id is null or length(trim(p_order_id)) = 0
     or p_token is null or length(trim(p_token)) < 16 then
    return null;
  end if;

  select *
    into found_order
    from public.orders
   where id = trim(p_order_id)
     and public_bill_token = trim(p_token)
   limit 1;

  if not found then
    return null;
  end if;

  select *
    into found_restaurant
    from public.restaurants
   where id = found_order.restaurant_id
     and is_active = true
   limit 1;

  if not found then
    return null;
  end if;

  select tfo.is_enabled
    into v_override
    from public.tenant_feature_overrides tfo
   where tfo.restaurant_id = found_restaurant.id
     and tfo.feature_key = 'order_live_tracking'
   limit 1;

  v_plan_tier := lower(coalesce(found_restaurant.plan_tier, 'growth'));
  v_feature_enabled := coalesce(v_override, v_plan_tier in ('growth', 'pro', 'enterprise'));

  if not v_feature_enabled then
    raise exception 'FEATURE_DISABLED:order_live_tracking';
  end if;

  v_digits := regexp_replace(coalesce(found_order.rider_phone, ''), '[^0-9]', '', 'g');
  if length(v_digits) >= 4 then
    v_visible := case when length(v_digits) >= 10 then right(v_digits, 10) else v_digits end;
    v_masked_rider_phone := repeat('*', greatest(0, length(v_visible) - 4)) || right(v_visible, 4);
  end if;

  return jsonb_build_object(
    'order_id', found_order.id,
    'restaurant_id', found_order.restaurant_id,
    'order_type', found_order.order_type,
    'status', found_order.status,
    'eta_minutes', found_order.eta_minutes,
    'delivery_address', found_order.delivery_address,
    'delivery_lat', found_order.delivery_lat,
    'delivery_lng', found_order.delivery_lng,
    'rider_name', found_order.rider_name,
    'rider_phone_masked', v_masked_rider_phone,
    'rider_lat', found_order.rider_lat,
    'rider_lng', found_order.rider_lng,
    'rider_heading', found_order.rider_heading,
    'rider_location_updated_at', found_order.rider_location_updated_at,
    'tracking_events', coalesce(found_order.tracking_events, '[]'::jsonb),
    'created_at', found_order.created_at,
    'restaurant_name', found_restaurant.name,
    'restaurant_lat', coalesce(found_restaurant.latitude, 26.846700),
    'restaurant_lng', coalesce(found_restaurant.longitude, 80.946200)
  );
end;
$$;

revoke all on function public.get_public_order_tracking(text, text) from public;
grant execute on function public.get_public_order_tracking(text, text) to anon, authenticated;

-- -----------------------------------------------------------------------------
-- MODULE #13: MULTI-MODE PAYMENTS (UPI / CARDS / COD) & TABLE BILL-SPLITTING
-- -----------------------------------------------------------------------------

alter table public.restaurants
  add column if not exists allow_bill_split boolean not null default true,
  add column if not exists max_bill_splits integer not null default 8 check (max_bill_splits >= 2 and max_bill_splits <= 12),
  add column if not exists payment_gateway_provider text not null default 'demo_card'
    check (payment_gateway_provider in ('none', 'demo_card', 'razorpay', 'cashfree'));

do $$
begin
  if exists (
    select 1
    from pg_constraint
    where conname = 'orders_payment_method_check'
      and conrelid = 'public.orders'::regclass
  ) then
    alter table public.orders drop constraint orders_payment_method_check;
  end if;
  alter table public.orders
    add constraint orders_payment_method_check
    check (payment_method in ('upi_qr', 'counter_cash', 'card'));
end $$;

create table if not exists public.order_payment_splits (
  id text primary key default ('split_' || replace(gen_random_uuid()::text, '-', '')),
  order_id text not null references public.orders(id) on delete cascade,
  restaurant_id text not null references public.restaurants(id) on delete cascade,
  split_mode text not null check (split_mode in ('equal', 'by_item', 'mixed_tender')),
  label text not null,
  payment_method text not null check (payment_method in ('upi_qr', 'card', 'cash', 'cod')),
  amount numeric(18, 2) not null check (amount > 0),
  assigned_items jsonb not null default '[]'::jsonb,
  status text not null default 'pending' check (status in ('pending', 'paid', 'failed')),
  transaction_ref text not null default '',
  paid_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_order_payment_splits_order_id
  on public.order_payment_splits(order_id);

create index if not exists idx_order_payment_splits_restaurant_created
  on public.order_payment_splits(restaurant_id, created_at desc);

alter table public.order_payment_splits enable row level security;

revoke all on table public.order_payment_splits from anon, public;
grant select, insert, update, delete on table public.order_payment_splits to authenticated;

drop policy if exists "Staff and super admin manage scoped order splits" on public.order_payment_splits;
create policy "Staff and super admin manage scoped order splits"
  on public.order_payment_splits for all
  to authenticated
  using (public.is_restaurant_owner(restaurant_id) or public.is_super_admin())
  with check (public.is_restaurant_owner(restaurant_id) or public.is_super_admin());

create or replace function public.get_public_order_splits(
  p_order_id text,
  p_token text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  found_order public.orders%rowtype;
  v_splits jsonb;
  v_total_paid numeric(18, 2);
begin
  if p_order_id is null or p_token is null or length(trim(p_token)) < 16 then
    return null;
  end if;

  select * into found_order
  from public.orders
  where id = trim(p_order_id)
    and public_bill_token = trim(p_token)
  limit 1;

  if not found then
    return null;
  end if;

  select
    coalesce(
      jsonb_agg(
        jsonb_build_object(
          'id', s.id,
          'orderId', s.order_id,
          'restaurantId', s.restaurant_id,
          'splitMode', s.split_mode,
          'label', s.label,
          'paymentMethod', s.payment_method,
          'amount', s.amount,
          'assignedItems', coalesce(s.assigned_items, '[]'::jsonb),
          'status', s.status,
          'transactionRef', s.transaction_ref,
          'paidAt', s.paid_at,
          'createdAt', s.created_at
        ) order by s.created_at asc, s.id asc
      ),
      '[]'::jsonb
    ),
    coalesce(sum(case when s.status = 'paid' then s.amount else 0 end), 0)
  into v_splits, v_total_paid
  from public.order_payment_splits s
  where s.order_id = found_order.id;

  return jsonb_build_object(
    'order_id', found_order.id,
    'restaurant_id', found_order.restaurant_id,
    'grand_total', found_order.grand_total,
    'order_status', found_order.status,
    'payment_status', found_order.payment_status,
    'total_paid', v_total_paid,
    'remaining_amount', greatest(0, found_order.grand_total - v_total_paid),
    'splits', v_splits
  );
end;
$$;

revoke all on function public.get_public_order_splits(text, text) from public;
grant execute on function public.get_public_order_splits(text, text) to anon, authenticated;

create or replace function public.pay_public_order_split(
  p_order_id text,
  p_split_id text,
  p_token text,
  p_payment_method text,
  p_transaction_ref text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  found_order public.orders%rowtype;
  found_split public.order_payment_splits%rowtype;
  v_pending_count integer;
  v_clean_ref text;
begin
  if p_order_id is null or p_split_id is null or p_token is null or length(trim(p_token)) < 16 then
    raise exception 'INVALID_TOKEN: Valid public bill token is required.';
  end if;

  if p_payment_method not in ('upi_qr', 'card') then
    raise exception 'PAYMENT_MODE_FORBIDDEN: Guest share settlement supports UPI QR or Card only.';
  end if;

  select * into found_order
  from public.orders
  where id = trim(p_order_id)
    and public_bill_token = trim(p_token)
  limit 1;

  if not found then
    raise exception 'ORDER_NOT_FOUND: Order not found.';
  end if;

  select * into found_split
  from public.order_payment_splits
  where id = trim(p_split_id)
    and order_id = found_order.id
    and restaurant_id = found_order.restaurant_id
  limit 1;

  if not found then
    raise exception 'SPLIT_NOT_FOUND: Split share not found.';
  end if;

  v_clean_ref := left(regexp_replace(coalesce(p_transaction_ref, ''), '[^a-zA-Z0-9._:/-]', '', 'g'), 64);

  update public.order_payment_splits
  set
    status = 'paid',
    payment_method = p_payment_method,
    transaction_ref = case when length(v_clean_ref) > 0 then v_clean_ref else transaction_ref end,
    paid_at = coalesce(paid_at, now())
  where id = found_split.id;

  select count(*) into v_pending_count
  from public.order_payment_splits
  where order_id = found_order.id
    and status <> 'paid';

  if v_pending_count = 0 then
    update public.orders
    set payment_status = 'paid'
    where id = found_order.id;
  end if;

  return public.get_public_order_splits(found_order.id, trim(p_token));
end;
$$;

revoke all on function public.pay_public_order_split(text, text, text, text, text) from public;
grant execute on function public.pay_public_order_split(text, text, text, text, text) to anon, authenticated;


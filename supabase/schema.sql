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

-- ---------------------------------------------------------------------------
-- Module #14: One-Tap Reordering, Multi-Address Book & Favourite Dishes
-- ---------------------------------------------------------------------------

create table if not exists public.customer_saved_addresses (
  id text primary key default ('addr_' || replace(gen_random_uuid()::text, '-', '')),
  restaurant_id text not null references public.restaurants(id) on delete cascade,
  customer_phone text not null,
  label text not null default 'Home' check (label in ('Home', 'Work', 'Other')),
  address_line text not null,
  landmark text not null default '',
  pincode text not null default '',
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_customer_saved_addresses_tenant_phone
  on public.customer_saved_addresses(restaurant_id, customer_phone);

create table if not exists public.customer_favorites (
  id text primary key default ('fav_' || replace(gen_random_uuid()::text, '-', '')),
  restaurant_id text not null references public.restaurants(id) on delete cascade,
  customer_phone text not null,
  menu_item_id text not null references public.menu_items(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (restaurant_id, customer_phone, menu_item_id)
);

create index if not exists idx_customer_favorites_tenant_phone
  on public.customer_favorites(restaurant_id, customer_phone);

alter table public.customer_saved_addresses enable row level security;
alter table public.customer_favorites enable row level security;

-- Closed to raw anon table reads/writes; storefront goes through rate-limited API routes / SECURITY DEFINER RPCs.
revoke all on table public.customer_saved_addresses from anon, public;
grant select, insert, update, delete on table public.customer_saved_addresses to authenticated;

revoke all on table public.customer_favorites from anon, public;
grant select, insert, update, delete on table public.customer_favorites to authenticated;

drop policy if exists "Staff and super admin read scoped customer addresses" on public.customer_saved_addresses;
create policy "Staff and super admin read scoped customer addresses"
  on public.customer_saved_addresses for select
  to authenticated
  using (public.is_super_admin() or public.is_staff_for_restaurant(restaurant_id));

drop policy if exists "Staff and super admin read scoped customer favorites" on public.customer_favorites;
create policy "Staff and super admin read scoped customer favorites"
  on public.customer_favorites for select
  to authenticated
  using (public.is_super_admin() or public.is_staff_for_restaurant(restaurant_id));

create or replace function public.get_customer_quick_profile(
  p_restaurant_id text,
  p_customer_phone text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_addresses jsonb;
  v_favorites jsonb;
  v_orders jsonb;
begin
  if p_restaurant_id is null or p_customer_phone !~ '^[6-9][0-9]{9}$' then
    raise exception 'INVALID_INPUT: Valid restaurant_id and 10-digit Indian phone required.';
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', a.id,
        'restaurantId', a.restaurant_id,
        'customerPhone', a.customer_phone,
        'label', a.label,
        'addressLine', a.address_line,
        'landmark', a.landmark,
        'pincode', a.pincode,
        'isDefault', a.is_default,
        'createdAt', a.created_at,
        'updatedAt', a.updated_at
      )
      order by a.is_default desc, a.updated_at desc
    ),
    '[]'::jsonb
  )
  into v_addresses
  from public.customer_saved_addresses a
  where a.restaurant_id = p_restaurant_id
    and a.customer_phone = p_customer_phone;

  select coalesce(jsonb_agg(f.menu_item_id order by f.created_at desc), '[]'::jsonb)
  into v_favorites
  from public.customer_favorites f
  where f.restaurant_id = p_restaurant_id
    and f.customer_phone = p_customer_phone;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', o.id,
        'createdAt', o.created_at,
        'orderType', o.order_type,
        'status', o.status,
        'grandTotal', o.grand_total,
        'items', o.items
      )
      order by o.created_at desc
    ),
    '[]'::jsonb
  )
  into v_orders
  from (
    select id, created_at, order_type, status, grand_total, items
    from public.orders
    where restaurant_id = p_restaurant_id
      and regexp_replace(customer_phone, '\D', '', 'g') like '%' || p_customer_phone
      and status <> 'cancelled'
    order by created_at desc
    limit 3
  ) o;

  return jsonb_build_object(
    'recentOrders', v_orders,
    'savedAddresses', v_addresses,
    'favoriteItemIds', v_favorites
  );
end;
$$;

revoke all on function public.get_customer_quick_profile(text, text) from public;
grant execute on function public.get_customer_quick_profile(text, text) to anon, authenticated;

create or replace function public.upsert_customer_saved_address(
  p_restaurant_id text,
  p_customer_phone text,
  p_address_id text,
  p_label text,
  p_address_line text,
  p_landmark text,
  p_pincode text,
  p_is_default boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
  v_target_id text;
  v_existing public.customer_saved_addresses%rowtype;
  v_make_default boolean;
  v_result jsonb;
begin
  if p_restaurant_id is null or p_customer_phone !~ '^[6-9][0-9]{9}$' then
    raise exception 'INVALID_PHONE: Valid 10-digit Indian mobile required.';
  end if;
  if p_label not in ('Home', 'Work', 'Other') then
    raise exception 'INVALID_ADDRESS_LABEL: Label must be Home, Work, or Other.';
  end if;
  if p_address_line is null or length(trim(p_address_line)) < 5 or length(trim(p_address_line)) > 240 then
    raise exception 'INVALID_ADDRESS_LINE: Address must be 5-240 characters.';
  end if;
  if coalesce(p_pincode, '') <> '' and p_pincode !~ '^[0-9]{6}$' then
    raise exception 'INVALID_PINCODE: PIN code must be 6 digits.';
  end if;

  if p_address_id is not null and length(trim(p_address_id)) > 0 then
    select * into v_existing from public.customer_saved_addresses where id = trim(p_address_id);
    if not found then
      raise exception 'ADDRESS_NOT_FOUND: Saved address not found.';
    end if;
    if v_existing.restaurant_id <> p_restaurant_id then
      raise exception 'TENANT_SCOPE_VIOLATION: Cross-tenant address access denied.';
    end if;
    if v_existing.customer_phone <> p_customer_phone then
      raise exception 'ADDRESS_NOT_FOUND: Saved address not found for this phone.';
    end if;

    v_make_default := coalesce(p_is_default, v_existing.is_default);
    if v_make_default then
      update public.customer_saved_addresses
      set is_default = false
      where restaurant_id = p_restaurant_id and customer_phone = p_customer_phone;
    end if;

    update public.customer_saved_addresses
    set
      label = p_label,
      address_line = trim(p_address_line),
      landmark = left(coalesce(trim(p_landmark), ''), 120),
      pincode = coalesce(p_pincode, ''),
      is_default = v_make_default,
      updated_at = now()
    where id = v_existing.id
    returning id into v_target_id;
  else
    select count(*) into v_count
    from public.customer_saved_addresses
    where restaurant_id = p_restaurant_id and customer_phone = p_customer_phone;

    if v_count >= 5 then
      raise exception 'MAX_ADDRESSES_REACHED: Maximum 5 saved addresses per restaurant.';
    end if;

    v_make_default := (v_count = 0) or coalesce(p_is_default, false);
    if v_make_default then
      update public.customer_saved_addresses
      set is_default = false
      where restaurant_id = p_restaurant_id and customer_phone = p_customer_phone;
    end if;

    insert into public.customer_saved_addresses (
      restaurant_id, customer_phone, label, address_line, landmark, pincode, is_default
    ) values (
      p_restaurant_id, p_customer_phone, p_label, trim(p_address_line),
      left(coalesce(trim(p_landmark), ''), 120), coalesce(p_pincode, ''), v_make_default
    )
    returning id into v_target_id;
  end if;

  if not exists (
    select 1 from public.customer_saved_addresses
    where restaurant_id = p_restaurant_id and customer_phone = p_customer_phone and is_default = true
  ) then
    update public.customer_saved_addresses
    set is_default = true
    where id = (
      select id from public.customer_saved_addresses
      where restaurant_id = p_restaurant_id and customer_phone = p_customer_phone
      order by updated_at desc limit 1
    );
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', a.id, 'restaurantId', a.restaurant_id, 'customerPhone', a.customer_phone,
        'label', a.label, 'addressLine', a.address_line, 'landmark', a.landmark,
        'pincode', a.pincode, 'isDefault', a.is_default,
        'createdAt', a.created_at, 'updatedAt', a.updated_at
      )
      order by a.is_default desc, a.updated_at desc
    ),
    '[]'::jsonb
  ) into v_result
  from public.customer_saved_addresses a
  where a.restaurant_id = p_restaurant_id and a.customer_phone = p_customer_phone;

  return jsonb_build_object('savedAddressId', v_target_id, 'savedAddresses', v_result);
end;
$$;

revoke all on function public.upsert_customer_saved_address(text, text, text, text, text, text, text, boolean) from public;
grant execute on function public.upsert_customer_saved_address(text, text, text, text, text, text, text, boolean) to anon, authenticated;

create or replace function public.delete_customer_saved_address(
  p_restaurant_id text,
  p_customer_phone text,
  p_address_id text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_existing public.customer_saved_addresses%rowtype;
  v_result jsonb;
begin
  select * into v_existing from public.customer_saved_addresses where id = trim(p_address_id);
  if not found then
    raise exception 'ADDRESS_NOT_FOUND: Saved address not found.';
  end if;
  if v_existing.restaurant_id <> p_restaurant_id then
    raise exception 'TENANT_SCOPE_VIOLATION: Cross-tenant address deletion denied.';
  end if;
  if v_existing.customer_phone <> p_customer_phone then
    raise exception 'ADDRESS_NOT_FOUND: Saved address not found for this phone.';
  end if;

  delete from public.customer_saved_addresses where id = v_existing.id;

  if not exists (
    select 1 from public.customer_saved_addresses
    where restaurant_id = p_restaurant_id and customer_phone = p_customer_phone and is_default = true
  ) then
    update public.customer_saved_addresses
    set is_default = true
    where id = (
      select id from public.customer_saved_addresses
      where restaurant_id = p_restaurant_id and customer_phone = p_customer_phone
      order by updated_at desc limit 1
    );
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', a.id, 'restaurantId', a.restaurant_id, 'customerPhone', a.customer_phone,
        'label', a.label, 'addressLine', a.address_line, 'landmark', a.landmark,
        'pincode', a.pincode, 'isDefault', a.is_default,
        'createdAt', a.created_at, 'updatedAt', a.updated_at
      )
      order by a.is_default desc, a.updated_at desc
    ),
    '[]'::jsonb
  ) into v_result
  from public.customer_saved_addresses a
  where a.restaurant_id = p_restaurant_id and a.customer_phone = p_customer_phone;

  return jsonb_build_object('savedAddresses', v_result);
end;
$$;

revoke all on function public.delete_customer_saved_address(text, text, text) from public;
grant execute on function public.delete_customer_saved_address(text, text, text) to anon, authenticated;

create or replace function public.toggle_customer_favorite(
  p_restaurant_id text,
  p_customer_phone text,
  p_menu_item_id text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_item_restaurant_id text;
  v_favorited boolean;
  v_favorites jsonb;
begin
  if p_restaurant_id is null or p_customer_phone !~ '^[6-9][0-9]{9}$' then
    raise exception 'INVALID_INPUT: Valid restaurant and 10-digit Indian phone required.';
  end if;

  select restaurant_id into v_item_restaurant_id
  from public.menu_items where id = p_menu_item_id;

  if not found then
    raise exception 'MENU_ITEM_NOT_FOUND: Menu item not found.';
  end if;
  if v_item_restaurant_id <> p_restaurant_id then
    raise exception 'TENANT_SCOPE_VIOLATION: Menu item belongs to another restaurant.';
  end if;

  if exists (
    select 1 from public.customer_favorites
    where restaurant_id = p_restaurant_id
      and customer_phone = p_customer_phone
      and menu_item_id = p_menu_item_id
  ) then
    delete from public.customer_favorites
    where restaurant_id = p_restaurant_id
      and customer_phone = p_customer_phone
      and menu_item_id = p_menu_item_id;
    v_favorited := false;
  else
    insert into public.customer_favorites (restaurant_id, customer_phone, menu_item_id)
    values (p_restaurant_id, p_customer_phone, p_menu_item_id);
    v_favorited := true;
  end if;

  select coalesce(jsonb_agg(f.menu_item_id order by f.created_at desc), '[]'::jsonb)
  into v_favorites
  from public.customer_favorites f
  where f.restaurant_id = p_restaurant_id and f.customer_phone = p_customer_phone;

  return jsonb_build_object('favorited', v_favorited, 'favoriteItemIds', v_favorites);
end;
$$;

revoke all on function public.toggle_customer_favorite(text, text, text) from public;
grant execute on function public.toggle_customer_favorite(text, text, text) to anon, authenticated;

-- =============================================================================
-- MODULE #15: Loyalty Wallet, Cashback Points & Referral Credits (loyalty_wallet)
-- =============================================================================

alter table public.restaurants
  add column if not exists loyalty_max_redemption_percent numeric(5, 2) not null default 30
    check (loyalty_max_redemption_percent >= 5 and loyalty_max_redemption_percent <= 100),
  add column if not exists referral_enabled boolean not null default true,
  add column if not exists referral_referrer_credit numeric(18, 2) not null default 50
    check (referral_referrer_credit >= 0 and referral_referrer_credit <= 1000),
  add column if not exists referral_referee_credit numeric(18, 2) not null default 50
    check (referral_referee_credit >= 0 and referral_referee_credit <= 1000),
  add column if not exists referral_min_order numeric(18, 2) not null default 249
    check (referral_min_order >= 0);

alter table public.orders
  add column if not exists referral_code_used text not null default '',
  add column if not exists referral_discount numeric(18, 2) not null default 0
    check (referral_discount >= 0);

create table if not exists public.loyalty_transactions (
  id text primary key default ('ltx_' || replace(gen_random_uuid()::text, '-', '')),
  restaurant_id text not null references public.restaurants(id) on delete cascade,
  customer_phone text not null,
  order_id text references public.orders(id) on delete set null,
  tx_type text not null check (tx_type in (
    'cashback_earn',
    'wallet_redeem',
    'referral_referrer_bonus',
    'referral_referee_credit',
    'manual_adjustment'
  )),
  amount numeric(18, 2) not null,
  balance_after numeric(18, 2) not null check (balance_after >= 0),
  note text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_loyalty_tx_restaurant_phone_created
  on public.loyalty_transactions(restaurant_id, customer_phone, created_at desc);

create table if not exists public.customer_referrals (
  id text primary key default ('ref_' || replace(gen_random_uuid()::text, '-', '')),
  restaurant_id text not null references public.restaurants(id) on delete cascade,
  referral_code text not null,
  referrer_phone text not null,
  referee_phone text not null,
  order_id text references public.orders(id) on delete set null,
  referrer_credit numeric(18, 2) not null default 0 check (referrer_credit >= 0),
  referee_credit numeric(18, 2) not null default 0 check (referee_credit >= 0),
  created_at timestamptz not null default now(),
  unique (restaurant_id, referee_phone)
);

create index if not exists idx_customer_referrals_restaurant_referrer
  on public.customer_referrals(restaurant_id, referrer_phone);

alter table public.loyalty_transactions enable row level security;
alter table public.customer_referrals enable row level security;

revoke all on table public.loyalty_transactions from anon, public;
revoke all on table public.customer_referrals from anon, public;

grant select, insert on table public.loyalty_transactions to authenticated;
grant select, insert on table public.customer_referrals to authenticated;

drop policy if exists "Staff and super admin read loyalty transactions" on public.loyalty_transactions;
create policy "Staff and super admin read loyalty transactions"
  on public.loyalty_transactions for select
  to authenticated
  using (public.is_restaurant_owner(restaurant_id) or public.is_super_admin());

drop policy if exists "Staff and super admin insert loyalty transactions" on public.loyalty_transactions;
create policy "Staff and super admin insert loyalty transactions"
  on public.loyalty_transactions for insert
  to authenticated
  with check (public.is_restaurant_owner(restaurant_id) or public.is_super_admin());

drop policy if exists "Staff and super admin read customer referrals" on public.customer_referrals;
create policy "Staff and super admin read customer referrals"
  on public.customer_referrals for select
  to authenticated
  using (public.is_restaurant_owner(restaurant_id) or public.is_super_admin());

drop policy if exists "Staff and super admin insert customer referrals" on public.customer_referrals;
create policy "Staff and super admin insert customer referrals"
  on public.customer_referrals for insert
  to authenticated
  with check (public.is_restaurant_owner(restaurant_id) or public.is_super_admin());

-- Helper: deterministic tenant-scoped referral code matching src/lib/loyaltyWallet.ts
create or replace function public.compute_referral_code(
  p_slug text,
  p_phone text
)
returns text
language sql
immutable
as $$
  select coalesce(nullif(left(upper(regexp_replace(coalesce(p_slug, ''), '[^A-Za-z0-9]', '', 'g')), 5), ''), 'THALI')
    || '-'
    || lpad(right(regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g'), 4), 4, '0');
$$;

-- Public RPC: fetch wallet summary, referral stats & last 10 ledger entries
create or replace function public.get_customer_loyalty_summary(
  p_restaurant_id text,
  p_customer_phone text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rest public.restaurants%rowtype;
  v_phone text;
  v_balance numeric(18, 2);
  v_total_referrals integer;
  v_total_referral_earned numeric(18, 2);
  v_txs jsonb;
begin
  v_phone := right(regexp_replace(coalesce(p_customer_phone, ''), '[^0-9]', '', 'g'), 10);
  if length(v_phone) <> 10 then
    raise exception 'INVALID_PHONE: Valid 10-digit Indian mobile number required.';
  end if;

  select * into v_rest from public.restaurants where id = p_restaurant_id and is_active = true limit 1;
  if not found then
    raise exception 'RESTAURANT_NOT_FOUND: Restaurant not found.';
  end if;

  select greatest(0, round(coalesce(sum(amount), 0), 2))
    into v_balance
    from public.loyalty_transactions
    where restaurant_id = p_restaurant_id and customer_phone = v_phone;

  select count(*)::integer, coalesce(round(sum(referrer_credit), 2), 0)
    into v_total_referrals, v_total_referral_earned
    from public.customer_referrals
    where restaurant_id = p_restaurant_id and referrer_phone = v_phone;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', t.id,
        'restaurantId', t.restaurant_id,
        'customerPhone', t.customer_phone,
        'orderId', t.order_id,
        'txType', t.tx_type,
        'amount', t.amount,
        'balanceAfter', t.balance_after,
        'note', t.note,
        'createdAt', t.created_at
      )
    ),
    '[]'::jsonb
  )
  into v_txs
  from (
    select *
    from public.loyalty_transactions
    where restaurant_id = p_restaurant_id and customer_phone = v_phone
    order by created_at desc
    limit 10
  ) t;

  return jsonb_build_object(
    'phone', v_phone,
    'balance', coalesce(v_balance, 0),
    'referralCode', public.compute_referral_code(v_rest.slug, v_phone),
    'totalReferrals', coalesce(v_total_referrals, 0),
    'totalReferralEarned', coalesce(v_total_referral_earned, 0),
    'loyaltyEnabled', coalesce(v_rest.loyalty_enabled, true),
    'loyaltyPercent', coalesce(v_rest.loyalty_percent, 5),
    'maxRedemptionPercent', coalesce(v_rest.loyalty_max_redemption_percent, 30),
    'referralEnabled', coalesce(v_rest.referral_enabled, true),
    'referralReferrerCredit', coalesce(v_rest.referral_referrer_credit, 50),
    'referralRefereeCredit', coalesce(v_rest.referral_referee_credit, 50),
    'referralMinOrder', coalesce(v_rest.referral_min_order, 249),
    'recentTransactions', v_txs
  );
end;
$$;

revoke all on function public.get_customer_loyalty_summary(text, text) from public;
grant execute on function public.get_customer_loyalty_summary(text, text) to anon, authenticated;

-- Public RPC: validate referral code strictly within a single restaurant
create or replace function public.validate_public_referral_code(
  p_restaurant_id text,
  p_referee_phone text,
  p_referral_code text,
  p_subtotal numeric
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rest public.restaurants%rowtype;
  v_referee text;
  v_code text;
  v_referrer text;
  v_prior_orders integer;
  v_existing_ref boolean;
begin
  v_referee := right(regexp_replace(coalesce(p_referee_phone, ''), '[^0-9]', '', 'g'), 10);
  v_code := upper(regexp_replace(trim(coalesce(p_referral_code, '')), '[^A-Za-z0-9-]', '', 'g'));

  select * into v_rest from public.restaurants where id = p_restaurant_id and is_active = true limit 1;
  if not found then
    return jsonb_build_object('valid', false, 'code', 'INVALID_REFERRAL_CODE', 'error', 'Restaurant not found.');
  end if;

  if coalesce(v_rest.referral_enabled, true) = false then
    return jsonb_build_object('valid', false, 'code', 'REFERRALS_DISABLED', 'error', 'Referral rewards are currently paused.');
  end if;

  if length(v_referee) <> 10 or length(v_code) < 5 then
    return jsonb_build_object('valid', false, 'code', 'INVALID_REFERRAL_CODE', 'error', 'Enter a valid mobile number and referral code.');
  end if;

  -- Locate referrer strictly inside this restaurant
  select r.referrer_phone into v_referrer
  from public.customer_referrals r
  where r.restaurant_id = p_restaurant_id and upper(r.referral_code) = v_code
  limit 1;

  if v_referrer is null then
    select o.customer_phone into v_referrer
    from public.orders o
    where o.restaurant_id = p_restaurant_id
      and public.compute_referral_code(v_rest.slug, o.customer_phone) = v_code
    limit 1;
  end if;

  if v_referrer is null then
    select t.customer_phone into v_referrer
    from public.loyalty_transactions t
    where t.restaurant_id = p_restaurant_id
      and public.compute_referral_code(v_rest.slug, t.customer_phone) = v_code
    limit 1;
  end if;

  if v_referrer is null then
    return jsonb_build_object('valid', false, 'code', 'INVALID_REFERRAL_CODE', 'error', 'Referral code not found for this restaurant.');
  end if;

  v_referrer := right(regexp_replace(v_referrer, '[^0-9]', '', 'g'), 10);
  if v_referrer = v_referee then
    return jsonb_build_object('valid', false, 'code', 'SELF_REFERRAL_NOT_ALLOWED', 'error', 'You cannot use your own referral code.');
  end if;

  select count(*)::integer into v_prior_orders
  from public.orders
  where restaurant_id = p_restaurant_id
    and status <> 'cancelled'
    and right(regexp_replace(customer_phone, '[^0-9]', '', 'g'), 10) = v_referee;

  select exists(
    select 1 from public.customer_referrals
    where restaurant_id = p_restaurant_id and referee_phone = v_referee
  ) into v_existing_ref;

  if v_prior_orders > 0 or v_existing_ref then
    return jsonb_build_object('valid', false, 'code', 'REFERRAL_FIRST_ORDER_ONLY', 'error', 'Referral codes apply only to your first order at this restaurant.');
  end if;

  if coalesce(p_subtotal, 0) < coalesce(v_rest.referral_min_order, 249) then
    return jsonb_build_object(
      'valid', false,
      'code', 'REFERRAL_MIN_ORDER_NOT_MET',
      'error', 'Minimum order of ₹' || round(coalesce(v_rest.referral_min_order, 249), 0)::text || ' required to apply this referral code.'
    );
  end if;

  return jsonb_build_object(
    'valid', true,
    'referralCode', v_code,
    'referrerPhone', v_referrer,
    'refereeDiscount', least(greatest(0, coalesce(p_subtotal, 0)), coalesce(v_rest.referral_referee_credit, 50)),
    'referrerCredit', coalesce(v_rest.referral_referrer_credit, 50)
  );
end;
$$;

revoke all on function public.validate_public_referral_code(text, text, text, numeric) from public;
grant execute on function public.validate_public_referral_code(text, text, text, numeric) to anon, authenticated;

-- Atomic server-side ledger recording called immediately after place_public_order when loyalty_wallet is ON
create or replace function public.apply_order_loyalty_and_referral(
  p_order_id text,
  p_restaurant_id text,
  p_customer_phone text,
  p_wallet_redeemed numeric default 0,
  p_cashback_earned numeric default 0,
  p_referral_code text default '',
  p_referrer_phone text default '',
  p_referee_discount numeric default 0,
  p_referrer_credit numeric default 0
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_phone text;
  v_referrer text;
  v_balance numeric(18, 2);
  v_redeem numeric(18, 2);
  v_earn numeric(18, 2);
  v_ref_bonus numeric(18, 2);
  v_ref_disc numeric(18, 2);
  v_ref_bal numeric(18, 2);
  v_code text;
begin
  v_phone := right(regexp_replace(coalesce(p_customer_phone, ''), '[^0-9]', '', 'g'), 10);
  v_referrer := right(regexp_replace(coalesce(p_referrer_phone, ''), '[^0-9]', '', 'g'), 10);
  v_code := upper(regexp_replace(trim(coalesce(p_referral_code, '')), '[^A-Za-z0-9-]', '', 'g'));

  if not exists (select 1 from public.orders where id = p_order_id and restaurant_id = p_restaurant_id) then
    raise exception 'ORDER_NOT_FOUND: Order not found for restaurant.';
  end if;

  select greatest(0, round(coalesce(sum(amount), 0), 2))
    into v_balance
    from public.loyalty_transactions
    where restaurant_id = p_restaurant_id and customer_phone = v_phone;

  v_redeem := least(coalesce(v_balance, 0), greatest(0, round(coalesce(p_wallet_redeemed, 0), 2)));
  if v_redeem > 0 then
    v_balance := round(v_balance - v_redeem, 2);
    insert into public.loyalty_transactions (restaurant_id, customer_phone, order_id, tx_type, amount, balance_after, note)
    values (p_restaurant_id, v_phone, p_order_id, 'wallet_redeem', -v_redeem, v_balance, 'Redeemed on order ' || p_order_id);
  end if;

  v_earn := greatest(0, round(coalesce(p_cashback_earned, 0), 2));
  if v_earn > 0 then
    v_balance := round(v_balance + v_earn, 2);
    insert into public.loyalty_transactions (restaurant_id, customer_phone, order_id, tx_type, amount, balance_after, note)
    values (p_restaurant_id, v_phone, p_order_id, 'cashback_earn', v_earn, v_balance, 'Cashback earned on order ' || p_order_id);
  end if;

  v_ref_bonus := greatest(0, round(coalesce(p_referrer_credit, 0), 2));
  v_ref_disc := greatest(0, round(coalesce(p_referee_discount, 0), 2));
  if length(v_code) >= 5 and length(v_referrer) = 10 and v_referrer <> v_phone then
    insert into public.customer_referrals (
      restaurant_id, referral_code, referrer_phone, referee_phone, order_id, referrer_credit, referee_credit
    ) values (
      p_restaurant_id, v_code, v_referrer, v_phone, p_order_id, v_ref_bonus, v_ref_disc
    )
    on conflict (restaurant_id, referee_phone) do nothing;

    if found then
      update public.orders
      set referral_code_used = v_code,
          referral_discount = v_ref_disc
      where id = p_order_id and restaurant_id = p_restaurant_id;

      if v_ref_bonus > 0 then
        select greatest(0, round(coalesce(sum(amount), 0), 2))
          into v_ref_bal
          from public.loyalty_transactions
          where restaurant_id = p_restaurant_id and customer_phone = v_referrer;

        insert into public.loyalty_transactions (restaurant_id, customer_phone, order_id, tx_type, amount, balance_after, note)
        values (p_restaurant_id, v_referrer, p_order_id, 'referral_referrer_bonus', v_ref_bonus, round(coalesce(v_ref_bal, 0) + v_ref_bonus, 2), 'Referral bonus (' || v_code || ')');
      end if;

      if v_ref_disc > 0 then
        insert into public.loyalty_transactions (restaurant_id, customer_phone, order_id, tx_type, amount, balance_after, note)
        values (p_restaurant_id, v_phone, p_order_id, 'referral_referee_credit', 0, v_balance, 'Instant ₹' || round(v_ref_disc, 0)::text || ' referral discount (' || v_code || ')');
      end if;
    end if;
  end if;

  return jsonb_build_object('balanceAfter', v_balance, 'walletRedeemed', v_redeem, 'cashbackEarned', v_earn);
end;
$$;

revoke all on function public.apply_order_loyalty_and_referral(text, text, text, numeric, numeric, text, text, numeric, numeric) from public;
grant execute on function public.apply_order_loyalty_and_referral(text, text, text, numeric, numeric, text, text, numeric, numeric) to anon, authenticated;





-- ============================================================================
-- MODULE #16: Smart Coupons, Scheduled Happy Hour & Min-Cart Auto-Discounts
-- ============================================================================

alter table public.coupons
  add column if not exists title text not null default '',
  add column if not exists description text not null default '',
  add column if not exists max_discount numeric(10, 2) not null default 0 check (max_discount >= 0),
  add column if not exists is_auto_apply boolean not null default false,
  add column if not exists is_happy_hour boolean not null default false,
  add column if not exists happy_hour_start text not null default '',
  add column if not exists happy_hour_end text not null default '',
  add column if not exists active_days integer[] not null default array[0,1,2,3,4,5,6],
  add column if not exists applicable_order_types text[] not null default array[]::text[],
  add column if not exists usage_limit integer not null default 0 check (usage_limit >= 0),
  add column if not exists usage_count integer not null default 0 check (usage_count >= 0),
  add column if not exists starts_at timestamptz,
  add column if not exists expires_at timestamptz,
  add column if not exists priority integer not null default 0;

alter table public.orders
  add column if not exists applied_coupon_id text,
  add column if not exists auto_discount_applied boolean not null default false,
  add column if not exists applied_discount_label text not null default '';

create index if not exists idx_coupons_restaurant_active
  on public.coupons (restaurant_id, is_active, is_auto_apply, is_happy_hour);

-- Ensure least-privilege access on public.coupons
alter table public.coupons enable row level security;

drop policy if exists "Public can read active coupons" on public.coupons;
create policy "Public can read active coupons"
  on public.coupons
  for select
  to anon, authenticated
  using (is_active = true);

drop policy if exists "Staff can manage own restaurant coupons" on public.coupons;
create policy "Staff can manage own restaurant coupons"
  on public.coupons
  for all
  to authenticated
  using (
    exists (
      select 1 from public.restaurant_staff s
      where s.user_id = auth.uid()
        and (s.role = 'super_admin' or s.restaurant_id = coupons.restaurant_id)
    )
  )
  with check (
    exists (
      select 1 from public.restaurant_staff s
      where s.user_id = auth.uid()
        and (s.role = 'super_admin' or s.restaurant_id = coupons.restaurant_id)
    )
  );

-- Atomic usage counter increment respecting usage_limit and restaurant scope
create or replace function public.increment_coupon_usage_safe(
  p_restaurant_id text,
  p_coupon_id text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_updated public.coupons%rowtype;
begin
  update public.coupons
  set usage_count = usage_count + 1
  where id = p_coupon_id
    and restaurant_id = p_restaurant_id
    and is_active = true
    and (usage_limit = 0 or usage_count < usage_limit)
  returning * into v_updated;

  if not found then
    return jsonb_build_object(
      'ok', false,
      'code', 'COUPON_USAGE_LIMIT_REACHED'
    );
  end if;

  return jsonb_build_object(
    'ok', true,
    'couponId', v_updated.id,
    'usageCount', v_updated.usage_count,
    'usageLimit', v_updated.usage_limit
  );
end;
$$;

revoke all on function public.increment_coupon_usage_safe(text, text) from public;
grant execute on function public.increment_coupon_usage_safe(text, text) to anon, authenticated;

-- -----------------------------------------------------------------------------
-- MODULE #17: Private Feedback Shield & Google Review Redirect (`feedback_shield`)
-- -----------------------------------------------------------------------------

alter table public.restaurants
  add column if not exists google_review_url text not null default '';
alter table public.restaurants
  add column if not exists feedback_positive_threshold integer not null default 4;
alter table public.restaurants
  add column if not exists feedback_shield_enabled boolean not null default true;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'restaurants_feedback_threshold_check'
      and conrelid = 'public.restaurants'::regclass
  ) then
    alter table public.restaurants
      add constraint restaurants_feedback_threshold_check
      check (feedback_positive_threshold in (4, 5));
  end if;
end $$;

alter table public.customer_feedback
  add column if not exists tags text[] not null default '{}';
alter table public.customer_feedback
  add column if not exists routing_action text not null default 'private_manager';
alter table public.customer_feedback
  add column if not exists resolution_status text not null default 'open';
alter table public.customer_feedback
  add column if not exists manager_note text not null default '';
alter table public.customer_feedback
  add column if not exists google_click_tracked boolean not null default false;
alter table public.customer_feedback
  add column if not exists resolved_at timestamptz;
alter table public.customer_feedback
  add column if not exists resolved_by text;
alter table public.customer_feedback
  add column if not exists updated_at timestamptz not null default now();

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'customer_feedback_routing_action_check'
      and conrelid = 'public.customer_feedback'::regclass
  ) then
    alter table public.customer_feedback
      add constraint customer_feedback_routing_action_check
      check (routing_action in ('private_manager', 'google_review'));
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'customer_feedback_resolution_status_check'
      and conrelid = 'public.customer_feedback'::regclass
  ) then
    alter table public.customer_feedback
      add constraint customer_feedback_resolution_status_check
      check (resolution_status in ('open', 'acknowledged', 'resolved'));
  end if;
end $$;

create index if not exists idx_customer_feedback_restaurant_created
  on public.customer_feedback (restaurant_id, created_at desc);

create index if not exists idx_customer_feedback_restaurant_status_rating
  on public.customer_feedback (restaurant_id, resolution_status, rating);

-- Tighten RLS policies on public.customer_feedback (close direct anon SELECT/UPDATE/DELETE)
alter table public.customer_feedback enable row level security;

drop policy if exists "Owners and admins can view scoped feedback" on public.customer_feedback;
create policy "Owners and admins can view scoped feedback"
  on public.customer_feedback for select
  to authenticated
  using (
    public.is_super_admin()
    or exists (
      select 1 from public.restaurant_staff rs
      where rs.user_id = auth.uid()
        and rs.restaurant_id = customer_feedback.restaurant_id
    )
  );

drop policy if exists "Owners and admins can update scoped feedback" on public.customer_feedback;
create policy "Owners and admins can update scoped feedback"
  on public.customer_feedback for update
  to authenticated
  using (
    public.is_super_admin()
    or exists (
      select 1 from public.restaurant_staff rs
      where rs.user_id = auth.uid()
        and rs.restaurant_id = customer_feedback.restaurant_id
    )
  )
  with check (
    public.is_super_admin()
    or exists (
      select 1 from public.restaurant_staff rs
      where rs.user_id = auth.uid()
        and rs.restaurant_id = customer_feedback.restaurant_id
    )
  );

drop policy if exists "Owners and admins can delete scoped feedback" on public.customer_feedback;
create policy "Owners and admins can delete scoped feedback"
  on public.customer_feedback for delete
  to authenticated
  using (
    public.is_super_admin()
    or exists (
      select 1 from public.restaurant_staff rs
      where rs.user_id = auth.uid()
        and rs.restaurant_id = customer_feedback.restaurant_id
    )
  );

-- Public RPC to submit feedback safely with server-derived routing_action
create or replace function public.submit_public_feedback(
  p_id text,
  p_restaurant_id text,
  p_order_id text,
  p_customer_name text,
  p_customer_phone text,
  p_rating integer,
  p_comment text,
  p_tags text[] default '{}'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rest record;
  v_threshold integer;
  v_rating integer;
  v_routing text;
  v_status text;
  v_now timestamptz := now();
begin
  select id, is_active, billing_status, google_review_url, feedback_positive_threshold
  into v_rest
  from public.restaurants
  where id = p_restaurant_id;

  if not found or not v_rest.is_active then
    return jsonb_build_object('ok', false, 'code', 'RESTAURANT_NOT_FOUND');
  end if;

  if v_rest.billing_status = 'suspended' then
    return jsonb_build_object('ok', false, 'code', 'TENANT_BILLING_SUSPENDED');
  end if;

  v_threshold := case when v_rest.feedback_positive_threshold = 5 then 5 else 4 end;
  v_rating := greatest(1, least(5, p_rating));
  v_routing := case when v_rating >= v_threshold then 'google_review' else 'private_manager' end;
  v_status := case when v_routing = 'google_review' then 'resolved' else 'open' end;

  insert into public.customer_feedback (
    id, restaurant_id, order_id, customer_name, customer_phone,
    rating, comment, tags, routing_action, resolution_status,
    manager_note, google_click_tracked, resolved_at, updated_at, created_at
  ) values (
    p_id, p_restaurant_id, coalesce(p_order_id, ''),
    left(coalesce(p_customer_name, 'Guest'), 80),
    left(coalesce(p_customer_phone, ''), 20),
    v_rating,
    left(coalesce(p_comment, ''), 500),
    coalesce(p_tags, '{}'),
    v_routing,
    v_status,
    '',
    false,
    case when v_routing = 'google_review' then v_now else null end,
    v_now,
    v_now
  );

  return jsonb_build_object(
    'ok', true,
    'feedbackId', p_id,
    'rating', v_rating,
    'routingAction', v_routing,
    'googleReviewUrl', case when v_routing = 'google_review' then nullif(v_rest.google_review_url, '') else null end
  );
end;
$$;

revoke all on function public.submit_public_feedback(text, text, text, text, text, integer, text, text[]) from public;
grant execute on function public.submit_public_feedback(text, text, text, text, text, integer, text, text[]) to anon, authenticated;

-- Public RPC to record a verified Google Review redirect click
create or replace function public.track_public_feedback_google_click(
  p_feedback_id text,
  p_restaurant_id text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_updated_id text;
begin
  update public.customer_feedback
  set google_click_tracked = true,
      updated_at = now()
  where id = p_feedback_id
    and restaurant_id = p_restaurant_id
    and routing_action = 'google_review'
  returning id into v_updated_id;

  if v_updated_id is null then
    return jsonb_build_object('ok', false, 'code', 'FEEDBACK_NOT_ELIGIBLE');
  end if;

  return jsonb_build_object('ok', true, 'tracked', true);
end;
$$;

revoke all on function public.track_public_feedback_google_click(text, text) from public;
grant execute on function public.track_public_feedback_google_click(text, text) to anon, authenticated;

-- ============================================================================
-- Module #18: Owned Customer CRM, RFM Profiles & Win-Back Campaigns
-- ============================================================================

create table if not exists public.customer_crm_profiles (
  id text primary key default ('crm_' || replace(gen_random_uuid()::text, '-', '')),
  restaurant_id text not null references public.restaurants(id) on delete cascade,
  customer_phone text not null,
  display_name text,
  tags text[] not null default '{}',
  notes text not null default '',
  whatsapp_opt_in boolean not null default false,
  whatsapp_opt_in_at timestamptz,
  whatsapp_opt_out_at timestamptz,
  preferred_order_type text check (preferred_order_type in ('delivery', 'pickup', 'dine_in')),
  last_campaign_sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint customer_crm_profiles_phone_chk check (customer_phone ~ '^[6-9][0-9]{9}$'),
  constraint customer_crm_profiles_notes_len_chk check (char_length(notes) <= 1000),
  constraint customer_crm_profiles_restaurant_phone_uq unique (restaurant_id, customer_phone)
);

create index if not exists idx_customer_crm_profiles_restaurant
  on public.customer_crm_profiles (restaurant_id, updated_at desc);

create index if not exists idx_customer_crm_profiles_opt_in
  on public.customer_crm_profiles (restaurant_id, whatsapp_opt_in);

create table if not exists public.crm_winback_campaigns (
  id text primary key default ('camp_' || replace(gen_random_uuid()::text, '-', '')),
  restaurant_id text not null references public.restaurants(id) on delete cascade,
  name text not null,
  target_segment text not null check (target_segment in ('vip', 'regular', 'new', 'at_risk', 'churned', 'all')),
  channel text not null default 'whatsapp' check (channel in ('whatsapp', 'sms')),
  coupon_code text,
  message_template text not null,
  recipient_count integer not null default 0 check (recipient_count >= 0),
  excluded_opt_out_count integer not null default 0 check (excluded_opt_out_count >= 0),
  created_by text not null default 'owner',
  created_at timestamptz not null default now(),
  constraint crm_winback_campaigns_name_len_chk check (char_length(name) between 1 and 120),
  constraint crm_winback_campaigns_template_len_chk check (char_length(message_template) between 1 and 1000)
);

create index if not exists idx_crm_winback_campaigns_restaurant
  on public.crm_winback_campaigns (restaurant_id, created_at desc);

alter table public.customer_crm_profiles enable row level security;
alter table public.crm_winback_campaigns enable row level security;

drop policy if exists "crm_profiles_staff_all" on public.customer_crm_profiles;
create policy "crm_profiles_staff_all"
  on public.customer_crm_profiles
  for all
  to authenticated
  using (
    exists (
      select 1
      from public.restaurant_staff rs
      where rs.user_id = auth.uid()
        and rs.restaurant_id = customer_crm_profiles.restaurant_id
    )
    or coalesce((auth.jwt() -> 'app_metadata' ->> 'role'), '') = 'super_admin'
  )
  with check (
    exists (
      select 1
      from public.restaurant_staff rs
      where rs.user_id = auth.uid()
        and rs.restaurant_id = customer_crm_profiles.restaurant_id
    )
    or coalesce((auth.jwt() -> 'app_metadata' ->> 'role'), '') = 'super_admin'
  );

drop policy if exists "crm_winback_campaigns_staff_all" on public.crm_winback_campaigns;
create policy "crm_winback_campaigns_staff_all"
  on public.crm_winback_campaigns
  for all
  to authenticated
  using (
    exists (
      select 1
      from public.restaurant_staff rs
      where rs.user_id = auth.uid()
        and rs.restaurant_id = crm_winback_campaigns.restaurant_id
    )
    or coalesce((auth.jwt() -> 'app_metadata' ->> 'role'), '') = 'super_admin'
  )
  with check (
    exists (
      select 1
      from public.restaurant_staff rs
      where rs.user_id = auth.uid()
        and rs.restaurant_id = crm_winback_campaigns.restaurant_id
    )
    or coalesce((auth.jwt() -> 'app_metadata' ->> 'role'), '') = 'super_admin'
  );

revoke all on table public.customer_crm_profiles from public, anon;
revoke all on table public.crm_winback_campaigns from public, anon;
grant select, insert, update, delete on table public.customer_crm_profiles to authenticated;
grant select, insert, update, delete on table public.crm_winback_campaigns to authenticated;

-- ============================================================================
-- Module: Kitchen Display System (KDS), Live Prep Timers & Station Routing
-- Feature flag: pos_kds_display (depends on pos_cloud_billing)
-- ============================================================================

alter table public.restaurants
  add column if not exists kds_stations text[] not null default array['Hot Kitchen', 'Tandoor & Grill', 'Beverages & Bar', 'Packing']::text[],
  add column if not exists kds_warn_minutes integer not null default 10,
  add column if not exists kds_overdue_minutes integer not null default 20;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'restaurants_kds_warn_minutes_check'
  ) then
    alter table public.restaurants
      add constraint restaurants_kds_warn_minutes_check
      check (kds_warn_minutes between 1 and 60);
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'restaurants_kds_overdue_minutes_check'
  ) then
    alter table public.restaurants
      add constraint restaurants_kds_overdue_minutes_check
      check (kds_overdue_minutes between 2 and 120);
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'restaurants_kds_thresholds_order_check'
  ) then
    alter table public.restaurants
      add constraint restaurants_kds_thresholds_order_check
      check (kds_warn_minutes < kds_overdue_minutes);
  end if;
end $$;

alter table public.menu_items
  add column if not exists prep_station text not null default 'Hot Kitchen',
  add column if not exists estimated_prep_minutes integer not null default 12;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'menu_items_estimated_prep_minutes_check'
  ) then
    alter table public.menu_items
      add constraint menu_items_estimated_prep_minutes_check
      check (estimated_prep_minutes between 1 and 120);
  end if;
end $$;

alter table public.orders
  add column if not exists kds_station_status jsonb not null default '{}'::jsonb,
  add column if not exists kds_priority text not null default 'normal',
  add column if not exists kitchen_started_at timestamptz,
  add column if not exists kitchen_ready_at timestamptz,
  add column if not exists kds_bumped_at timestamptz;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'orders_kds_priority_check'
  ) then
    alter table public.orders
      add constraint orders_kds_priority_check
      check (kds_priority in ('normal', 'rush'));
  end if;
end $$;

create index if not exists idx_orders_kds_active
  on public.orders (restaurant_id, status, kds_bumped_at, created_at asc);

-- ============================================================================
-- Module: Staff RBAC, Multi-Role Access & Shared-Tablet PIN Switching
-- Feature flag: core_role_access
-- ============================================================================

alter table public.restaurant_staff
  alter column user_id drop not null;

alter table public.restaurant_staff
  add column if not exists display_name text not null default '',
  add column if not exists phone text not null default '',
  add column if not exists email text not null default '',
  add column if not exists pin_hash text not null default '',
  add column if not exists is_active boolean not null default true,
  add column if not exists permission_overrides jsonb not null default '{}'::jsonb,
  add column if not exists failed_pin_attempts integer not null default 0,
  add column if not exists pin_locked_until timestamptz,
  add column if not exists last_login_at timestamptz,
  add column if not exists updated_at timestamptz not null default now();

do $$
declare
  rec record;
begin
  for rec in
    select c.conname
    from pg_constraint c
    join pg_class t on t.oid = c.conrelid
    join pg_namespace n on n.oid = t.relnamespace
    where n.nspname = 'public'
      and t.relname = 'restaurant_staff'
      and c.contype = 'c'
      and (
        pg_get_constraintdef(c.oid) ilike '%role%in%'
        or c.conname = 'staff_scope_check'
        or c.conname = 'restaurant_staff_role_check'
      )
  loop
    execute format('alter table public.restaurant_staff drop constraint if exists %I', rec.conname);
  end loop;

  alter table public.restaurant_staff
    add constraint restaurant_staff_role_check
    check (role in ('super_admin', 'owner', 'manager', 'cashier', 'chef', 'waiter'));

  alter table public.restaurant_staff
    add constraint staff_scope_check
    check (
      (role = 'super_admin' and restaurant_id is null)
      or (role in ('owner', 'manager', 'cashier', 'chef', 'waiter') and restaurant_id is not null)
    );

  if not exists (
    select 1 from pg_constraint where conname = 'restaurant_staff_failed_pin_attempts_check'
  ) then
    alter table public.restaurant_staff
      add constraint restaurant_staff_failed_pin_attempts_check
      check (failed_pin_attempts >= 0);
  end if;
end $$;

create index if not exists idx_restaurant_staff_tenant_active_role
  on public.restaurant_staff (restaurant_id, is_active, role);

create table if not exists public.staff_activity_logs (
  id text primary key default ('sal_' || replace(gen_random_uuid()::text, '-', '')),
  restaurant_id text not null references public.restaurants (id) on delete cascade,
  staff_id uuid references public.restaurant_staff (id) on delete set null,
  staff_name text not null default '',
  staff_role text not null default '',
  action text not null,
  resource text not null default '',
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_staff_activity_logs_restaurant_created
  on public.staff_activity_logs (restaurant_id, created_at desc);

create or replace function public.is_tenant_owner_or_manager(target_restaurant_id text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.restaurant_staff s
    where s.user_id = auth.uid()
      and s.restaurant_id = target_restaurant_id
      and s.is_active = true
      and s.role in ('owner', 'manager')
  );
$$;

alter table public.restaurant_staff enable row level security;
alter table public.staff_activity_logs enable row level security;

revoke all on table public.restaurant_staff from public, anon;
revoke all on table public.staff_activity_logs from public, anon;

grant select, insert, update, delete on table public.restaurant_staff to authenticated;
grant select, insert on table public.staff_activity_logs to authenticated;

drop policy if exists "Tenant owners and managers view staff" on public.restaurant_staff;
create policy "Tenant owners and managers view staff"
  on public.restaurant_staff for select
  to authenticated
  using (
    public.is_super_admin()
    or user_id = auth.uid()
    or public.is_tenant_owner_or_manager(restaurant_id)
  );

drop policy if exists "Tenant owners manage all tenant staff" on public.restaurant_staff;
create policy "Tenant owners manage all tenant staff"
  on public.restaurant_staff for all
  to authenticated
  using (
    public.is_super_admin()
    or (
      restaurant_id is not null
      and role <> 'super_admin'
      and public.is_restaurant_owner(restaurant_id)
    )
  )
  with check (
    public.is_super_admin()
    or (
      restaurant_id is not null
      and role in ('owner', 'manager', 'cashier', 'chef', 'waiter')
      and public.is_restaurant_owner(restaurant_id)
    )
  );

drop policy if exists "Tenant managers manage frontline staff only" on public.restaurant_staff;
create policy "Tenant managers manage frontline staff only"
  on public.restaurant_staff for all
  to authenticated
  using (
    restaurant_id is not null
    and role in ('cashier', 'chef', 'waiter')
    and public.is_tenant_owner_or_manager(restaurant_id)
  )
  with check (
    restaurant_id is not null
    and role in ('cashier', 'chef', 'waiter')
    and public.is_tenant_owner_or_manager(restaurant_id)
  );

drop policy if exists "staff_activity_logs_select_privileged" on public.staff_activity_logs;
create policy "staff_activity_logs_select_privileged"
  on public.staff_activity_logs for select
  to authenticated
  using (
    public.is_super_admin()
    or public.is_tenant_owner_or_manager(restaurant_id)
  );

drop policy if exists "staff_activity_logs_insert_tenant_staff" on public.staff_activity_logs;
create policy "staff_activity_logs_insert_tenant_staff"
  on public.staff_activity_logs for insert
  to authenticated
  with check (
    public.is_super_admin()
    or exists (
      select 1
      from public.restaurant_staff s
      where s.user_id = auth.uid()
        and s.restaurant_id = staff_activity_logs.restaurant_id
        and s.is_active = true
    )
  );

-- ============================================================================
-- Module: Inventory Management, Recipe Costing (BOM) & Auto Stock Deduction
-- Feature flag: inventory_recipes (parent: inventory_basic)
-- ============================================================================

create table if not exists public.inventory_items (
  id text primary key,
  restaurant_id text not null references public.restaurants (id) on delete cascade,
  name text not null,
  sku text not null default '',
  category text not null check (category in ('produce', 'dairy', 'spices', 'protein', 'bakery', 'beverage', 'packaging', 'other')),
  unit text not null check (unit in ('g', 'kg', 'ml', 'l', 'pcs')),
  current_stock numeric(14, 3) not null default 0 check (current_stock >= 0),
  par_level numeric(14, 3) not null default 0 check (par_level >= 0),
  unit_cost numeric(12, 4) not null default 0 check (unit_cost >= 0),
  supplier_name text not null default '',
  auto_86_menu_items boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.menu_item_recipes (
  id text primary key,
  restaurant_id text not null references public.restaurants (id) on delete cascade,
  menu_item_id text not null references public.menu_items (id) on delete cascade,
  inventory_item_id text not null references public.inventory_items (id) on delete restrict,
  quantity_per_serving numeric(14, 3) not null check (quantity_per_serving > 0),
  waste_factor_percent numeric(5, 2) not null default 0 check (waste_factor_percent >= 0 and waste_factor_percent <= 50),
  updated_at timestamptz not null default now(),
  unique (restaurant_id, menu_item_id, inventory_item_id)
);

create table if not exists public.inventory_transactions (
  id text primary key,
  restaurant_id text not null references public.restaurants (id) on delete cascade,
  inventory_item_id text not null references public.inventory_items (id) on delete restrict,
  order_id text references public.orders (id) on delete set null,
  tx_type text not null check (tx_type in ('purchase_restock', 'order_deduction', 'order_cancel_restore', 'wastage', 'manual_adjustment')),
  quantity_delta numeric(14, 3) not null,
  stock_after numeric(14, 3) not null check (stock_after >= 0),
  unit_cost_snapshot numeric(12, 4) not null default 0 check (unit_cost_snapshot >= 0),
  note text not null default '',
  actor_name text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_inventory_items_tenant_active_cat
  on public.inventory_items (restaurant_id, is_active, category);

create index if not exists idx_menu_item_recipes_tenant_dish
  on public.menu_item_recipes (restaurant_id, menu_item_id);

create index if not exists idx_inventory_transactions_tenant_ing_created
  on public.inventory_transactions (restaurant_id, inventory_item_id, created_at desc);

create index if not exists idx_inventory_transactions_order_txtype
  on public.inventory_transactions (order_id, tx_type);

alter table public.inventory_items enable row level security;
alter table public.menu_item_recipes enable row level security;
alter table public.inventory_transactions enable row level security;

revoke all on table public.inventory_items from public, anon;
revoke all on table public.menu_item_recipes from public, anon;
revoke all on table public.inventory_transactions from public, anon;

grant select, insert, update, delete on table public.inventory_items to authenticated;
grant select, insert, update, delete on table public.menu_item_recipes to authenticated;
grant select, insert on table public.inventory_transactions to authenticated;

drop policy if exists "inventory_items_select_tenant_staff" on public.inventory_items;
create policy "inventory_items_select_tenant_staff"
  on public.inventory_items for select
  to authenticated
  using (
    public.is_super_admin()
    or exists (
      select 1
      from public.restaurant_staff s
      where s.user_id = auth.uid()
        and s.restaurant_id = inventory_items.restaurant_id
        and s.is_active = true
        and s.role in ('owner', 'manager', 'chef')
    )
  );

drop policy if exists "inventory_items_manage_owner_manager" on public.inventory_items;
create policy "inventory_items_manage_owner_manager"
  on public.inventory_items for all
  to authenticated
  using (
    public.is_super_admin()
    or public.is_tenant_owner_or_manager(restaurant_id)
  )
  with check (
    public.is_super_admin()
    or public.is_tenant_owner_or_manager(restaurant_id)
  );

drop policy if exists "menu_item_recipes_select_tenant_staff" on public.menu_item_recipes;
create policy "menu_item_recipes_select_tenant_staff"
  on public.menu_item_recipes for select
  to authenticated
  using (
    public.is_super_admin()
    or exists (
      select 1
      from public.restaurant_staff s
      where s.user_id = auth.uid()
        and s.restaurant_id = menu_item_recipes.restaurant_id
        and s.is_active = true
        and s.role in ('owner', 'manager', 'chef')
    )
  );

drop policy if exists "menu_item_recipes_manage_owner_manager" on public.menu_item_recipes;
create policy "menu_item_recipes_manage_owner_manager"
  on public.menu_item_recipes for all
  to authenticated
  using (
    public.is_super_admin()
    or public.is_tenant_owner_or_manager(restaurant_id)
  )
  with check (
    public.is_super_admin()
    or public.is_tenant_owner_or_manager(restaurant_id)
  );

drop policy if exists "inventory_transactions_select_tenant_staff" on public.inventory_transactions;
create policy "inventory_transactions_select_tenant_staff"
  on public.inventory_transactions for select
  to authenticated
  using (
    public.is_super_admin()
    or exists (
      select 1
      from public.restaurant_staff s
      where s.user_id = auth.uid()
        and s.restaurant_id = inventory_transactions.restaurant_id
        and s.is_active = true
        and s.role in ('owner', 'manager', 'chef')
    )
  );

drop policy if exists "inventory_transactions_insert_owner_manager" on public.inventory_transactions;
create policy "inventory_transactions_insert_owner_manager"
  on public.inventory_transactions for insert
  to authenticated
  with check (
    public.is_super_admin()
    or public.is_tenant_owner_or_manager(restaurant_id)
  );

-- ============================================================================
-- Module: Analytics, Expense Tracking & Profit & Loss (P&L) Dashboard
-- ============================================================================

create table if not exists public.restaurant_expenses (
  id text primary key default ('exp_' || replace(gen_random_uuid()::text, '-', '')),
  restaurant_id text not null references public.restaurants(id) on delete cascade,
  title text not null,
  category text not null check (
    category in (
      'rent',
      'salaries',
      'utilities',
      'ingredients_direct',
      'packaging',
      'marketing',
      'maintenance',
      'software',
      'delivery_payout',
      'misc'
    )
  ),
  amount numeric(14, 2) not null check (amount > 0),
  expense_date date not null default current_date,
  payment_method text not null default 'bank_transfer' check (
    payment_method in ('cash', 'upi', 'card', 'bank_transfer')
  ),
  is_recurring_monthly boolean not null default false,
  vendor_name text not null default '',
  note text not null default '',
  created_by text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_restaurant_expenses_tenant_date
  on public.restaurant_expenses (restaurant_id, expense_date desc);

create index if not exists idx_restaurant_expenses_tenant_category
  on public.restaurant_expenses (restaurant_id, category);

alter table public.restaurant_expenses enable row level security;

revoke all on table public.restaurant_expenses from public, anon;
grant select, insert, update, delete on table public.restaurant_expenses to authenticated;

drop policy if exists "restaurant_expenses_manage_owner_manager" on public.restaurant_expenses;
create policy "restaurant_expenses_manage_owner_manager"
  on public.restaurant_expenses for all
  to authenticated
  using (
    public.is_super_admin()
    or public.is_tenant_owner_or_manager(restaurant_id)
  )
  with check (
    public.is_super_admin()
    or public.is_tenant_owner_or_manager(restaurant_id)
  );

-- ============================================================================
-- Module: Table Reservations, Walk-In Waitlist & Live Floor Map
-- ============================================================================

alter table public.restaurants
  add column if not exists reservations_enabled boolean not null default true,
  add column if not exists reservation_slot_minutes integer not null default 30,
  add column if not exists reservation_avg_turn_minutes integer not null default 75,
  add column if not exists reservation_open_time text not null default '11:30',
  add column if not exists reservation_close_time text not null default '22:30',
  add column if not exists reservation_max_party_size integer not null default 12,
  add column if not exists reservation_advance_days integer not null default 14,
  add column if not exists reservation_auto_confirm boolean not null default true;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'chk_restaurants_reservation_slot_minutes'
  ) then
    alter table public.restaurants
      add constraint chk_restaurants_reservation_slot_minutes
      check (reservation_slot_minutes in (15, 30, 45, 60));
  end if;
  if not exists (
    select 1 from pg_constraint where conname = 'chk_restaurants_reservation_avg_turn'
  ) then
    alter table public.restaurants
      add constraint chk_restaurants_reservation_avg_turn
      check (reservation_avg_turn_minutes between 30 and 240);
  end if;
  if not exists (
    select 1 from pg_constraint where conname = 'chk_restaurants_reservation_max_party'
  ) then
    alter table public.restaurants
      add constraint chk_restaurants_reservation_max_party
      check (reservation_max_party_size between 2 and 40);
  end if;
  if not exists (
    select 1 from pg_constraint where conname = 'chk_restaurants_reservation_advance_days'
  ) then
    alter table public.restaurants
      add constraint chk_restaurants_reservation_advance_days
      check (reservation_advance_days between 1 and 90);
  end if;
end $$;

alter table public.restaurant_tables
  add column if not exists section text not null default 'Main Hall',
  add column if not exists capacity integer not null default 4,
  add column if not exists shape text not null default 'square',
  add column if not exists floor_x integer not null default 0,
  add column if not exists floor_y integer not null default 0,
  add column if not exists floor_status text not null default 'available',
  add column if not exists current_party_name text not null default '',
  add column if not exists seated_at timestamptz;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'chk_restaurant_tables_capacity'
  ) then
    alter table public.restaurant_tables
      add constraint chk_restaurant_tables_capacity
      check (capacity between 1 and 24);
  end if;
  if not exists (
    select 1 from pg_constraint where conname = 'chk_restaurant_tables_shape'
  ) then
    alter table public.restaurant_tables
      add constraint chk_restaurant_tables_shape
      check (shape in ('square', 'round', 'rect'));
  end if;
  if not exists (
    select 1 from pg_constraint where conname = 'chk_restaurant_tables_floor_status'
  ) then
    alter table public.restaurant_tables
      add constraint chk_restaurant_tables_floor_status
      check (floor_status in ('available', 'occupied', 'reserved', 'cleaning', 'blocked'));
  end if;
end $$;

create table if not exists public.table_reservations (
  id text primary key default ('res_' || replace(gen_random_uuid()::text, '-', '')),
  restaurant_id text not null references public.restaurants(id) on delete cascade,
  table_id text references public.restaurant_tables(id) on delete set null,
  booking_code text not null,
  customer_name text not null,
  customer_phone text not null,
  party_size integer not null check (party_size between 1 and 40),
  reservation_date date not null,
  slot_time text not null,
  duration_minutes integer not null default 75 check (duration_minutes between 30 and 240),
  seating_preference text not null default '',
  occasion text not null default '' check (
    occasion in ('', 'birthday', 'anniversary', 'business', 'family')
  ),
  special_request text not null default '',
  status text not null default 'confirmed' check (
    status in ('pending', 'confirmed', 'seated', 'completed', 'cancelled', 'no_show')
  ),
  source text not null default 'online' check (
    source in ('online', 'walk_in', 'phone')
  ),
  lookup_token_hash text not null default '',
  assigned_by text not null default '',
  seated_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_table_reservations_tenant_date_slot
  on public.table_reservations (restaurant_id, reservation_date, slot_time);

create index if not exists idx_table_reservations_tenant_booking_code
  on public.table_reservations (restaurant_id, booking_code);

create table if not exists public.walkin_waitlist (
  id text primary key default ('wl_' || replace(gen_random_uuid()::text, '-', '')),
  restaurant_id text not null references public.restaurants(id) on delete cascade,
  customer_name text not null,
  customer_phone text not null,
  party_size integer not null check (party_size between 1 and 40),
  seating_preference text not null default '',
  quoted_wait_minutes integer not null default 15 check (quoted_wait_minutes between 0 and 240),
  position_number integer not null default 1 check (position_number >= 1),
  status text not null default 'waiting' check (
    status in ('waiting', 'notified', 'seated', 'cancelled', 'no_show')
  ),
  assigned_table_id text references public.restaurant_tables(id) on delete set null,
  note text not null default '',
  notified_at timestamptz,
  seated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_walkin_waitlist_tenant_status
  on public.walkin_waitlist (restaurant_id, status, position_number);

alter table public.table_reservations enable row level security;
alter table public.walkin_waitlist enable row level security;

revoke all on table public.table_reservations from public, anon;
revoke all on table public.walkin_waitlist from public, anon;
grant select, insert, update, delete on table public.table_reservations to authenticated;
grant select, insert, update, delete on table public.walkin_waitlist to authenticated;

drop policy if exists "table_reservations_select_staff" on public.table_reservations;
create policy "table_reservations_select_staff"
  on public.table_reservations for select
  to authenticated
  using (
    public.is_super_admin()
    or exists (
      select 1 from public.staff_members sm
      where sm.restaurant_id = table_reservations.restaurant_id
        and sm.user_id = auth.uid()
        and sm.is_active = true
        and sm.role in ('owner', 'manager', 'waiter', 'cashier')
    )
    or public.is_tenant_owner_or_manager(restaurant_id)
  );

drop policy if exists "table_reservations_write_staff" on public.table_reservations;
create policy "table_reservations_write_staff"
  on public.table_reservations for all
  to authenticated
  using (
    public.is_super_admin()
    or exists (
      select 1 from public.staff_members sm
      where sm.restaurant_id = table_reservations.restaurant_id
        and sm.user_id = auth.uid()
        and sm.is_active = true
        and sm.role in ('owner', 'manager', 'waiter')
    )
    or public.is_tenant_owner_or_manager(restaurant_id)
  )
  with check (
    public.is_super_admin()
    or exists (
      select 1 from public.staff_members sm
      where sm.restaurant_id = table_reservations.restaurant_id
        and sm.user_id = auth.uid()
        and sm.is_active = true
        and sm.role in ('owner', 'manager', 'waiter')
    )
    or public.is_tenant_owner_or_manager(restaurant_id)
  );

drop policy if exists "walkin_waitlist_select_staff" on public.walkin_waitlist;
create policy "walkin_waitlist_select_staff"
  on public.walkin_waitlist for select
  to authenticated
  using (
    public.is_super_admin()
    or exists (
      select 1 from public.staff_members sm
      where sm.restaurant_id = walkin_waitlist.restaurant_id
        and sm.user_id = auth.uid()
        and sm.is_active = true
        and sm.role in ('owner', 'manager', 'waiter', 'cashier')
    )
    or public.is_tenant_owner_or_manager(restaurant_id)
  );

drop policy if exists "walkin_waitlist_write_staff" on public.walkin_waitlist;
create policy "walkin_waitlist_write_staff"
  on public.walkin_waitlist for all
  to authenticated
  using (
    public.is_super_admin()
    or exists (
      select 1 from public.staff_members sm
      where sm.restaurant_id = walkin_waitlist.restaurant_id
        and sm.user_id = auth.uid()
        and sm.is_active = true
        and sm.role in ('owner', 'manager', 'waiter')
    )
    or public.is_tenant_owner_or_manager(restaurant_id)
  )
  with check (
    public.is_super_admin()
    or exists (
      select 1 from public.staff_members sm
      where sm.restaurant_id = walkin_waitlist.restaurant_id
        and sm.user_id = auth.uid()
        and sm.is_active = true
        and sm.role in ('owner', 'manager', 'waiter')
    )
    or public.is_tenant_owner_or_manager(restaurant_id)
  );



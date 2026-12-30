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
  name text not null,
  tagline text not null default '',
  logo_url text not null default '',
  banner_url text not null default '',
  primary_color text not null default '#C2410C',
  phone text not null default '',
  address text not null default '',
  is_open boolean not null default true,
  is_active boolean not null default true,
  delivery_fee numeric(10, 2) not null default 40 check (delivery_fee >= 0),
  packaging_fee numeric(10, 2) not null default 20 check (packaging_fee >= 0),
  gst_percent numeric(5, 2) not null default 5 check (gst_percent >= 0 and gst_percent <= 28),
  min_order_amount numeric(10, 2) not null default 199 check (min_order_amount >= 0),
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
  created_at timestamptz not null default now()
);

create table if not exists public.orders (
  id text primary key default ('ORD-' || floor(1000 + random() * 8999)::int::text),
  restaurant_id text not null references public.restaurants (id) on delete cascade,
  customer_name text not null,
  customer_phone text not null,
  delivery_address text,
  order_type text not null check (order_type in ('delivery', 'pickup', 'dine_in')),
  table_number text,
  items jsonb not null default '[]'::jsonb,
  subtotal numeric(10, 2) not null default 0 check (subtotal >= 0),
  delivery_fee numeric(10, 2) not null default 0 check (delivery_fee >= 0),
  packaging_fee numeric(10, 2) not null default 0 check (packaging_fee >= 0),
  gst_amount numeric(10, 2) not null default 0 check (gst_amount >= 0),
  grand_total numeric(10, 2) not null default 0 check (grand_total >= 0),
  coupon_code text,
  discount_amount numeric(10, 2) not null default 0 check (discount_amount >= 0),
  loyalty_redeemed numeric(10, 2) not null default 0 check (loyalty_redeemed >= 0),
  loyalty_earned numeric(10, 2) not null default 0 check (loyalty_earned >= 0),
  customer_rating integer check (customer_rating is null or (customer_rating >= 1 and customer_rating <= 5)),
  status text not null default 'pending' check (
    status in ('pending', 'accepted', 'preparing', 'ready', 'delivered', 'cancelled')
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
alter table public.menu_items add column if not exists variants jsonb not null default '[]'::jsonb;
alter table public.menu_items add column if not exists addons jsonb not null default '[]'::jsonb;
alter table public.orders add column if not exists coupon_code text;
alter table public.orders add column if not exists discount_amount numeric(10, 2) not null default 0;
alter table public.orders add column if not exists loyalty_redeemed numeric(10, 2) not null default 0;
alter table public.orders add column if not exists loyalty_earned numeric(10, 2) not null default 0;
alter table public.orders add column if not exists customer_rating integer;
alter table public.orders add column if not exists ebill_sent_at timestamptz;
alter table public.orders add column if not exists public_bill_token text;
update public.orders
  set public_bill_token = replace(gen_random_uuid()::text, '-', '')
  where public_bill_token is null or length(trim(public_bill_token)) = 0;
alter table public.orders alter column public_bill_token set default replace(gen_random_uuid()::text, '-', '');
alter table public.orders alter column public_bill_token set not null;

-- High-concurrency B-Tree & unique indexes for multi-tenant scale
create unique index if not exists idx_restaurants_slug_unique on public.restaurants (slug);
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
      'items', found_order.items,
      'subtotal', found_order.subtotal,
      'delivery_fee', found_order.delivery_fee,
      'packaging_fee', found_order.packaging_fee,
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
  p_dine_in_pin text default null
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
  v_clean_table text;
  v_clean_ref text;
  v_clean_order_id text;
  v_public_bill_token text;
  v_initial_payment_status text;
  v_now_min integer;
  v_open_min integer;
  v_close_min integer;
  v_within_hours boolean := true;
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

  if v_rest.is_open is distinct from true then
    raise exception 'Restaurant is currently closed.';
  end if;

  -- Enforce kitchen hours unless owner enabled override_hours
  if coalesce(v_rest.override_hours, false) = false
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

  if p_order_type not in ('delivery', 'pickup', 'dine_in') then
    raise exception 'Invalid order type.';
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

    if v_menu.in_stock is distinct from true then
      raise exception '% is currently out of stock.', v_menu.name;
    end if;

    v_unit_price := round(v_menu.price::numeric, 2);
    v_variant_obj := null;
    v_variant_name := nullif(left(trim(coalesce(v_item_input ->> 'selectedVariantName', '')), 80), '');

    if v_variant_name is not null then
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

  v_discounted_subtotal := greatest(0, round(v_subtotal - v_discount, 2));
  v_packaging_fee := greatest(0, round(v_rest.packaging_fee, 2));
  v_delivery_fee := case when p_order_type = 'delivery' then greatest(0, round(v_rest.delivery_fee, 2)) else 0 end;
  v_taxable_base := round(v_discounted_subtotal + v_packaging_fee + v_delivery_fee, 2);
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
    order_type,
    table_number,
    items,
    subtotal,
    delivery_fee,
    packaging_fee,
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
    p_order_type,
    v_clean_table,
    v_verified_items,
    v_subtotal,
    v_delivery_fee,
    v_packaging_fee,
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
  text, text, text, text, text, jsonb, text, text, text, text, text, text, numeric, numeric, text, text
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

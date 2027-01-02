-- =============================================================================
-- ThaliDesk — 3-Tenant Live Showcase Demo Seed (IDEMPOTENT)
-- =============================================================================
-- Tenants: Spice Route Kitchen (/r/spice-route), Brew & Crumb Café (/r/brew-and-crumb),
--          Nizam's Royal Biryani (/r/nizams-biryani)
-- Safety:  Does NOT modify auth.users, auth.identities, restaurant_staff, or RLS.
--          Run safely multiple times in Supabase Dashboard -> SQL Editor.
-- Remove:  Use supabase/cleanup_demo_restaurants.sql before onboarding live clients.
-- =============================================================================

BEGIN;

-- 1. RESTAURANTS (3 Distinct Multi-Tenant Brands)
INSERT INTO public.restaurants (
  id, slug, subdomain, name, tagline, logo_url, banner_url, primary_color, phone, address,
  is_open, is_active, delivery_fee, packaging_fee, gst_percent, min_order_amount,
  free_delivery_above, estimated_delivery_mins, serviceable_pincodes,
  estimated_pickup_mins, allow_scheduled_preorders, preorder_slot_interval_mins, preorder_max_days_ahead, pickup_instructions,
  upi_id, upi_qr_image_url, payment_modes, loyalty_percent, loyalty_enabled,
  google_review_url, opening_time, closing_time, override_hours,
  gstin, fssai_number, receipt_paper_size, receipt_footer_note,
  require_dine_in_pin, dine_in_pin, dine_in_pay_at_table, dine_in_pay_at_counter, dine_in_service_charge_percent, created_at
) VALUES (
  'rest_spice_route', 'spice-route', 'spice-route', 'Spice Route Kitchen', 'Royal North Indian curries, charcoal tandoor & slow-cooked dal', 'https://images.unsplash.com/photo-1514933651103-005eec06c04b?auto=format&fit=crop&w=400&q=80', 'https://images.unsplash.com/photo-1552566626-52f8b828add9?auto=format&fit=crop&w=1400&q=80', '#C2410C', '+91 98765 00001', '748, 12th Main Road, Indiranagar, Bengaluru 560038',
  true, true, 40.00, 25.00, 5.00, 199.00,
  499.00, 35, '{}'::text[],
  20, true, 30, 2, 'Collect from the Express Takeaway counter beside the main reception.',
  'demo.spiceroute@upi', '', '{"upi_qr":true,"pay_at_counter":true}'::jsonb, 5.00, true,
  'https://g.page/r/spice-route-kitchen-demo/review', '11:00', '23:30', true,
  '29DEMO0001A1Z5', '11220000000101', '80mm', 'DEMO INVOICE · Thank you for dining at Spice Route Kitchen! Visit again.',
  false, '4829', true, true, 0.00, now() - interval '45 days'
)
ON CONFLICT (id) DO UPDATE SET
  slug = EXCLUDED.slug,
  subdomain = EXCLUDED.subdomain,
  name = EXCLUDED.name,
  tagline = EXCLUDED.tagline,
  logo_url = EXCLUDED.logo_url,
  banner_url = EXCLUDED.banner_url,
  primary_color = EXCLUDED.primary_color,
  phone = EXCLUDED.phone,
  address = EXCLUDED.address,
  is_open = EXCLUDED.is_open,
  is_active = EXCLUDED.is_active,
  delivery_fee = EXCLUDED.delivery_fee,
  packaging_fee = EXCLUDED.packaging_fee,
  gst_percent = EXCLUDED.gst_percent,
  min_order_amount = EXCLUDED.min_order_amount,
  free_delivery_above = EXCLUDED.free_delivery_above,
  estimated_delivery_mins = EXCLUDED.estimated_delivery_mins,
  serviceable_pincodes = EXCLUDED.serviceable_pincodes,
  estimated_pickup_mins = EXCLUDED.estimated_pickup_mins,
  allow_scheduled_preorders = EXCLUDED.allow_scheduled_preorders,
  preorder_slot_interval_mins = EXCLUDED.preorder_slot_interval_mins,
  preorder_max_days_ahead = EXCLUDED.preorder_max_days_ahead,
  pickup_instructions = EXCLUDED.pickup_instructions,
  upi_id = EXCLUDED.upi_id,
  upi_qr_image_url = EXCLUDED.upi_qr_image_url,
  payment_modes = EXCLUDED.payment_modes,
  loyalty_percent = EXCLUDED.loyalty_percent,
  loyalty_enabled = EXCLUDED.loyalty_enabled,
  google_review_url = EXCLUDED.google_review_url,
  opening_time = EXCLUDED.opening_time,
  closing_time = EXCLUDED.closing_time,
  override_hours = EXCLUDED.override_hours,
  gstin = EXCLUDED.gstin,
  fssai_number = EXCLUDED.fssai_number,
  receipt_paper_size = EXCLUDED.receipt_paper_size,
  receipt_footer_note = EXCLUDED.receipt_footer_note,
  require_dine_in_pin = EXCLUDED.require_dine_in_pin,
  dine_in_pin = EXCLUDED.dine_in_pin,
  dine_in_pay_at_table = EXCLUDED.dine_in_pay_at_table,
  dine_in_pay_at_counter = EXCLUDED.dine_in_pay_at_counter,
  dine_in_service_charge_percent = EXCLUDED.dine_in_service_charge_percent;
INSERT INTO public.restaurants (
  id, slug, subdomain, name, tagline, logo_url, banner_url, primary_color, phone, address,
  is_open, is_active, delivery_fee, packaging_fee, gst_percent, min_order_amount,
  free_delivery_above, estimated_delivery_mins, serviceable_pincodes,
  estimated_pickup_mins, allow_scheduled_preorders, preorder_slot_interval_mins, preorder_max_days_ahead, pickup_instructions,
  upi_id, upi_qr_image_url, payment_modes, loyalty_percent, loyalty_enabled,
  google_review_url, opening_time, closing_time, override_hours,
  gstin, fssai_number, receipt_paper_size, receipt_footer_note,
  require_dine_in_pin, dine_in_pin, dine_in_pay_at_table, dine_in_pay_at_counter, dine_in_service_charge_percent, created_at
) VALUES (
  'rest_brew_crumb', 'brew-and-crumb', 'brew-and-crumb', 'Brew & Crumb Café', 'Specialty Chikmagalur coffee, artisanal sandwiches & French bakes', 'https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?auto=format&fit=crop&w=400&q=80', 'https://images.unsplash.com/photo-1554118811-1e0d58224f24?auto=format&fit=crop&w=1400&q=80', '#92400E', '+91 98765 00002', '14, Chapel Road, Bandra West, Mumbai 400050',
  true, true, 35.00, 20.00, 5.00, 150.00,
  399.00, 30, '{}'::text[],
  15, true, 15, 1, 'Show your PK-XXXX code at the Espresso Bar pickup ledge.',
  'demo.brewandcrumb@upi', '', '{"upi_qr":true,"pay_at_counter":true}'::jsonb, 5.00, true,
  'https://g.page/r/brew-and-crumb-demo/review', '08:30', '22:30', true,
  '27DEMO0002B1Z2', '11520000000202', '80mm', 'DEMO INVOICE · Freshly roasted daily. Sip slow & visit again!',
  false, '7315', true, true, 0.00, now() - interval '35 days'
)
ON CONFLICT (id) DO UPDATE SET
  slug = EXCLUDED.slug,
  subdomain = EXCLUDED.subdomain,
  name = EXCLUDED.name,
  tagline = EXCLUDED.tagline,
  logo_url = EXCLUDED.logo_url,
  banner_url = EXCLUDED.banner_url,
  primary_color = EXCLUDED.primary_color,
  phone = EXCLUDED.phone,
  address = EXCLUDED.address,
  is_open = EXCLUDED.is_open,
  is_active = EXCLUDED.is_active,
  delivery_fee = EXCLUDED.delivery_fee,
  packaging_fee = EXCLUDED.packaging_fee,
  gst_percent = EXCLUDED.gst_percent,
  min_order_amount = EXCLUDED.min_order_amount,
  free_delivery_above = EXCLUDED.free_delivery_above,
  estimated_delivery_mins = EXCLUDED.estimated_delivery_mins,
  serviceable_pincodes = EXCLUDED.serviceable_pincodes,
  estimated_pickup_mins = EXCLUDED.estimated_pickup_mins,
  allow_scheduled_preorders = EXCLUDED.allow_scheduled_preorders,
  preorder_slot_interval_mins = EXCLUDED.preorder_slot_interval_mins,
  preorder_max_days_ahead = EXCLUDED.preorder_max_days_ahead,
  pickup_instructions = EXCLUDED.pickup_instructions,
  upi_id = EXCLUDED.upi_id,
  upi_qr_image_url = EXCLUDED.upi_qr_image_url,
  payment_modes = EXCLUDED.payment_modes,
  loyalty_percent = EXCLUDED.loyalty_percent,
  loyalty_enabled = EXCLUDED.loyalty_enabled,
  google_review_url = EXCLUDED.google_review_url,
  opening_time = EXCLUDED.opening_time,
  closing_time = EXCLUDED.closing_time,
  override_hours = EXCLUDED.override_hours,
  gstin = EXCLUDED.gstin,
  fssai_number = EXCLUDED.fssai_number,
  receipt_paper_size = EXCLUDED.receipt_paper_size,
  receipt_footer_note = EXCLUDED.receipt_footer_note,
  require_dine_in_pin = EXCLUDED.require_dine_in_pin,
  dine_in_pin = EXCLUDED.dine_in_pin,
  dine_in_pay_at_table = EXCLUDED.dine_in_pay_at_table,
  dine_in_pay_at_counter = EXCLUDED.dine_in_pay_at_counter,
  dine_in_service_charge_percent = EXCLUDED.dine_in_service_charge_percent;
INSERT INTO public.restaurants (
  id, slug, subdomain, name, tagline, logo_url, banner_url, primary_color, phone, address,
  is_open, is_active, delivery_fee, packaging_fee, gst_percent, min_order_amount,
  free_delivery_above, estimated_delivery_mins, serviceable_pincodes,
  estimated_pickup_mins, allow_scheduled_preorders, preorder_slot_interval_mins, preorder_max_days_ahead, pickup_instructions,
  upi_id, upi_qr_image_url, payment_modes, loyalty_percent, loyalty_enabled,
  google_review_url, opening_time, closing_time, override_hours,
  gstin, fssai_number, receipt_paper_size, receipt_footer_note,
  require_dine_in_pin, dine_in_pin, dine_in_pay_at_table, dine_in_pay_at_counter, dine_in_service_charge_percent, created_at
) VALUES (
  'rest_nizams_biryani', 'nizams-biryani', 'nizams-biryani', 'Nizam''s Royal Biryani', 'Kachchi dum biryani sealed in copper handis & charcoal kebabs', 'https://images.unsplash.com/photo-1555396273-367ea4eb4db5?auto=format&fit=crop&w=400&q=80', 'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=1400&q=80', '#065F46', '+91 98765 00003', 'Plot 21, Road No. 12, Banjara Hills, Hyderabad 500034',
  true, true, 40.00, 30.00, 5.00, 249.00,
  599.00, 40, '{}'::text[],
  25, true, 30, 3, 'Sealed handis are ready at the Valet Pickup Window.',
  'demo.nizamsbiryani@upi', '', '{"upi_qr":true,"pay_at_counter":true}'::jsonb, 5.00, true,
  'https://g.page/r/nizams-royal-biryani-demo/review', '12:00', '23:59', true,
  '36DEMO0003C1Z9', '13620000000303', '80mm', 'DEMO INVOICE · Royal Hyderabadi flavours crafted fresh per handi.',
  false, '5942', true, true, 0.00, now() - interval '30 days'
)
ON CONFLICT (id) DO UPDATE SET
  slug = EXCLUDED.slug,
  subdomain = EXCLUDED.subdomain,
  name = EXCLUDED.name,
  tagline = EXCLUDED.tagline,
  logo_url = EXCLUDED.logo_url,
  banner_url = EXCLUDED.banner_url,
  primary_color = EXCLUDED.primary_color,
  phone = EXCLUDED.phone,
  address = EXCLUDED.address,
  is_open = EXCLUDED.is_open,
  is_active = EXCLUDED.is_active,
  delivery_fee = EXCLUDED.delivery_fee,
  packaging_fee = EXCLUDED.packaging_fee,
  gst_percent = EXCLUDED.gst_percent,
  min_order_amount = EXCLUDED.min_order_amount,
  free_delivery_above = EXCLUDED.free_delivery_above,
  estimated_delivery_mins = EXCLUDED.estimated_delivery_mins,
  serviceable_pincodes = EXCLUDED.serviceable_pincodes,
  estimated_pickup_mins = EXCLUDED.estimated_pickup_mins,
  allow_scheduled_preorders = EXCLUDED.allow_scheduled_preorders,
  preorder_slot_interval_mins = EXCLUDED.preorder_slot_interval_mins,
  preorder_max_days_ahead = EXCLUDED.preorder_max_days_ahead,
  pickup_instructions = EXCLUDED.pickup_instructions,
  upi_id = EXCLUDED.upi_id,
  upi_qr_image_url = EXCLUDED.upi_qr_image_url,
  payment_modes = EXCLUDED.payment_modes,
  loyalty_percent = EXCLUDED.loyalty_percent,
  loyalty_enabled = EXCLUDED.loyalty_enabled,
  google_review_url = EXCLUDED.google_review_url,
  opening_time = EXCLUDED.opening_time,
  closing_time = EXCLUDED.closing_time,
  override_hours = EXCLUDED.override_hours,
  gstin = EXCLUDED.gstin,
  fssai_number = EXCLUDED.fssai_number,
  receipt_paper_size = EXCLUDED.receipt_paper_size,
  receipt_footer_note = EXCLUDED.receipt_footer_note,
  require_dine_in_pin = EXCLUDED.require_dine_in_pin,
  dine_in_pin = EXCLUDED.dine_in_pin,
  dine_in_pay_at_table = EXCLUDED.dine_in_pay_at_table,
  dine_in_pay_at_counter = EXCLUDED.dine_in_pay_at_counter,
  dine_in_service_charge_percent = EXCLUDED.dine_in_service_charge_percent;

-- 2. CATEGORIES (16 across 3 restaurants)
INSERT INTO public.categories (id, restaurant_id, name, sort_order, created_at)
VALUES ('cat_sr_starters', 'rest_spice_route', 'Starters & Tandoor', 1, now() - interval '30 days')
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  name = EXCLUDED.name,
  sort_order = EXCLUDED.sort_order;
INSERT INTO public.categories (id, restaurant_id, name, sort_order, created_at)
VALUES ('cat_sr_curries', 'rest_spice_route', 'Signature Curries', 2, now() - interval '30 days')
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  name = EXCLUDED.name,
  sort_order = EXCLUDED.sort_order;
INSERT INTO public.categories (id, restaurant_id, name, sort_order, created_at)
VALUES ('cat_sr_dal_rice', 'rest_spice_route', 'Dal & Rice', 3, now() - interval '30 days')
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  name = EXCLUDED.name,
  sort_order = EXCLUDED.sort_order;
INSERT INTO public.categories (id, restaurant_id, name, sort_order, created_at)
VALUES ('cat_sr_breads', 'rest_spice_route', 'Indian Breads', 4, now() - interval '30 days')
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  name = EXCLUDED.name,
  sort_order = EXCLUDED.sort_order;
INSERT INTO public.categories (id, restaurant_id, name, sort_order, created_at)
VALUES ('cat_sr_beverages', 'rest_spice_route', 'Beverages', 5, now() - interval '30 days')
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  name = EXCLUDED.name,
  sort_order = EXCLUDED.sort_order;
INSERT INTO public.categories (id, restaurant_id, name, sort_order, created_at)
VALUES ('cat_sr_desserts', 'rest_spice_route', 'Desserts', 6, now() - interval '30 days')
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  name = EXCLUDED.name,
  sort_order = EXCLUDED.sort_order;
INSERT INTO public.categories (id, restaurant_id, name, sort_order, created_at)
VALUES ('cat_bc_hot_coffee', 'rest_brew_crumb', 'Hot Coffee', 1, now() - interval '30 days')
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  name = EXCLUDED.name,
  sort_order = EXCLUDED.sort_order;
INSERT INTO public.categories (id, restaurant_id, name, sort_order, created_at)
VALUES ('cat_bc_cold_coffee', 'rest_brew_crumb', 'Cold Brew & Shakes', 2, now() - interval '30 days')
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  name = EXCLUDED.name,
  sort_order = EXCLUDED.sort_order;
INSERT INTO public.categories (id, restaurant_id, name, sort_order, created_at)
VALUES ('cat_bc_sandwiches', 'rest_brew_crumb', 'Sandwiches & Burgers', 3, now() - interval '30 days')
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  name = EXCLUDED.name,
  sort_order = EXCLUDED.sort_order;
INSERT INTO public.categories (id, restaurant_id, name, sort_order, created_at)
VALUES ('cat_bc_pasta', 'rest_brew_crumb', 'Pasta & Small Plates', 4, now() - interval '30 days')
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  name = EXCLUDED.name,
  sort_order = EXCLUDED.sort_order;
INSERT INTO public.categories (id, restaurant_id, name, sort_order, created_at)
VALUES ('cat_bc_bakery', 'rest_brew_crumb', 'Bakery & Desserts', 5, now() - interval '30 days')
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  name = EXCLUDED.name,
  sort_order = EXCLUDED.sort_order;
INSERT INTO public.categories (id, restaurant_id, name, sort_order, created_at)
VALUES ('cat_nb_dum', 'rest_nizams_biryani', 'Dum Biryanis', 1, now() - interval '30 days')
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  name = EXCLUDED.name,
  sort_order = EXCLUDED.sort_order;
INSERT INTO public.categories (id, restaurant_id, name, sort_order, created_at)
VALUES ('cat_nb_handi', 'rest_nizams_biryani', 'Handi & Family Packs', 2, now() - interval '30 days')
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  name = EXCLUDED.name,
  sort_order = EXCLUDED.sort_order;
INSERT INTO public.categories (id, restaurant_id, name, sort_order, created_at)
VALUES ('cat_nb_kebabs', 'rest_nizams_biryani', 'Kebabs & Starters', 3, now() - interval '30 days')
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  name = EXCLUDED.name,
  sort_order = EXCLUDED.sort_order;
INSERT INTO public.categories (id, restaurant_id, name, sort_order, created_at)
VALUES ('cat_nb_sides', 'rest_nizams_biryani', 'Sides & Raita', 4, now() - interval '30 days')
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  name = EXCLUDED.name,
  sort_order = EXCLUDED.sort_order;
INSERT INTO public.categories (id, restaurant_id, name, sort_order, created_at)
VALUES ('cat_nb_sweets', 'rest_nizams_biryani', 'Drinks & Shahi Desserts', 5, now() - interval '30 days')
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  name = EXCLUDED.name,
  sort_order = EXCLUDED.sort_order;

-- 3. MENU ITEMS (48 dishes with variants, paid add-ons & distinct verified photos)
INSERT INTO public.menu_items (
  id, restaurant_id, category_id, name, description, price, image_url,
  is_veg, in_stock, variants, addons, created_at
) VALUES (
  'item_sr_paneer_tikka', 'rest_spice_route', 'cat_sr_starters', 'Paneer Tikka', 'Bestseller · Malai cottage cheese marinated in hung curd and ajwain, charred over live charcoal. Jain / less spicy on request.', 265.00, 'https://images.unsplash.com/photo-1567188040759-fb8a883dc6d8?auto=format&fit=crop&w=800&q=80',
  true, true, '[{"name":"Half (4 pcs)","price":169},{"name":"Full (8 pcs)","price":265}]'::jsonb, '[{"name":"Mint Chutney","price":25},{"name":"Extra Butter","price":30},{"name":"Extra Cheese","price":45}]'::jsonb, now() - interval '25 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  category_id = EXCLUDED.category_id,
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  price = EXCLUDED.price,
  image_url = EXCLUDED.image_url,
  is_veg = EXCLUDED.is_veg,
  in_stock = EXCLUDED.in_stock,
  variants = EXCLUDED.variants,
  addons = EXCLUDED.addons;
INSERT INTO public.menu_items (
  id, restaurant_id, category_id, name, description, price, image_url,
  is_veg, in_stock, variants, addons, created_at
) VALUES (
  'item_sr_malai_chaap', 'rest_spice_route', 'cat_sr_starters', 'Tandoori Malai Chaap', 'Silky soya chaap skewers glazed with cashew cream, green cardamom, and roasted white pepper.', 245.00, 'https://images.pexels.com/photos/2233729/pexels-photo-2233729.jpeg?auto=compress&cs=tinysrgb&w=800',
  true, true, '[{"name":"Half (4 pcs)","price":155},{"name":"Full (8 pcs)","price":245}]'::jsonb, '[{"name":"Butter Garlic Dip","price":35},{"name":"Mint Chutney","price":25}]'::jsonb, now() - interval '25 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  category_id = EXCLUDED.category_id,
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  price = EXCLUDED.price,
  image_url = EXCLUDED.image_url,
  is_veg = EXCLUDED.is_veg,
  in_stock = EXCLUDED.in_stock,
  variants = EXCLUDED.variants,
  addons = EXCLUDED.addons;
INSERT INTO public.menu_items (
  id, restaurant_id, category_id, name, description, price, image_url,
  is_veg, in_stock, variants, addons, created_at
) VALUES (
  'item_sr_chicken_tikka', 'rest_spice_route', 'cat_sr_starters', 'Chicken Tikka', 'Bestseller · Smoky boneless chicken thighs basted in Kashmiri chilli, mustard oil, and roasted cumin.', 315.00, 'https://images.unsplash.com/photo-1599487488170-d11ec9c172f0?auto=format&fit=crop&w=800&q=80',
  false, true, '[{"name":"Half (4 pcs)","price":199},{"name":"Full (8 pcs)","price":315}]'::jsonb, '[{"name":"Mint Chutney","price":25},{"name":"Butter Garlic Dip","price":35}]'::jsonb, now() - interval '25 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  category_id = EXCLUDED.category_id,
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  price = EXCLUDED.price,
  image_url = EXCLUDED.image_url,
  is_veg = EXCLUDED.is_veg,
  in_stock = EXCLUDED.in_stock,
  variants = EXCLUDED.variants,
  addons = EXCLUDED.addons;
INSERT INTO public.menu_items (
  id, restaurant_id, category_id, name, description, price, image_url,
  is_veg, in_stock, variants, addons, created_at
) VALUES (
  'item_sr_paneer_bm', 'rest_spice_route', 'cat_sr_curries', 'Paneer Butter Masala', 'Bestseller · Velvety heirloom tomato-cashew makhani gravy finished with kasuri methi and white butter. Jain option available.', 295.00, 'https://images.unsplash.com/photo-1631452180519-c014fe946bc7?auto=format&fit=crop&w=800&q=80',
  true, true, '[{"name":"Half (250ml)","price":189},{"name":"Full (500ml)","price":295}]'::jsonb, '[{"name":"Extra Butter","price":30},{"name":"Extra Cheese","price":45}]'::jsonb, now() - interval '25 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  category_id = EXCLUDED.category_id,
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  price = EXCLUDED.price,
  image_url = EXCLUDED.image_url,
  is_veg = EXCLUDED.is_veg,
  in_stock = EXCLUDED.in_stock,
  variants = EXCLUDED.variants,
  addons = EXCLUDED.addons;
INSERT INTO public.menu_items (
  id, restaurant_id, category_id, name, description, price, image_url,
  is_veg, in_stock, variants, addons, created_at
) VALUES (
  'item_sr_butter_chicken', 'rest_spice_route', 'cat_sr_curries', 'Butter Chicken', 'Bestseller · Old Delhi style tandoor-roasted chicken folded into rich slow-reduced tomato cream gravy.', 365.00, 'https://images.unsplash.com/photo-1603894584373-5ac82b2ae398?auto=format&fit=crop&w=800&q=80',
  false, true, '[{"name":"Half (2 pcs)","price":235},{"name":"Full (4 pcs)","price":365}]'::jsonb, '[{"name":"Extra Butter","price":30},{"name":"Mint Chutney","price":25}]'::jsonb, now() - interval '25 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  category_id = EXCLUDED.category_id,
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  price = EXCLUDED.price,
  image_url = EXCLUDED.image_url,
  is_veg = EXCLUDED.is_veg,
  in_stock = EXCLUDED.in_stock,
  variants = EXCLUDED.variants,
  addons = EXCLUDED.addons;
INSERT INTO public.menu_items (
  id, restaurant_id, category_id, name, description, price, image_url,
  is_veg, in_stock, variants, addons, created_at
) VALUES (
  'item_sr_kadhai_paneer', 'rest_spice_route', 'cat_sr_curries', 'Kadhai Paneer', 'Wok-tossed cottage cheese with bell peppers, crushed coriander seeds, and freshly pounded kadhai masala.', 285.00, 'https://images.pexels.com/photos/2474661/pexels-photo-2474661.jpeg?auto=compress&cs=tinysrgb&w=800',
  true, true, '[{"name":"Half (250ml)","price":179},{"name":"Full (500ml)","price":285}]'::jsonb, '[{"name":"Extra Butter","price":30},{"name":"Extra Cheese","price":45}]'::jsonb, now() - interval '25 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  category_id = EXCLUDED.category_id,
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  price = EXCLUDED.price,
  image_url = EXCLUDED.image_url,
  is_veg = EXCLUDED.is_veg,
  in_stock = EXCLUDED.in_stock,
  variants = EXCLUDED.variants,
  addons = EXCLUDED.addons;
INSERT INTO public.menu_items (
  id, restaurant_id, category_id, name, description, price, image_url,
  is_veg, in_stock, variants, addons, created_at
) VALUES (
  'item_sr_dal_makhani', 'rest_spice_route', 'cat_sr_dal_rice', 'Dal Makhani (24-Hr Slow Cooked)', 'Bestseller · Whole black urad lentils simmered overnight on embers with hand-churned butter and cream. Jain friendly.', 255.00, 'https://images.unsplash.com/photo-1585937421612-70a008356fbe?auto=format&fit=crop&w=800&q=80',
  true, true, '[{"name":"Half (250ml)","price":165},{"name":"Full (500ml)","price":255}]'::jsonb, '[{"name":"Extra Butter","price":30}]'::jsonb, now() - interval '25 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  category_id = EXCLUDED.category_id,
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  price = EXCLUDED.price,
  image_url = EXCLUDED.image_url,
  is_veg = EXCLUDED.is_veg,
  in_stock = EXCLUDED.in_stock,
  variants = EXCLUDED.variants,
  addons = EXCLUDED.addons;
INSERT INTO public.menu_items (
  id, restaurant_id, category_id, name, description, price, image_url,
  is_veg, in_stock, variants, addons, created_at
) VALUES (
  'item_sr_jeera_rice', 'rest_spice_route', 'cat_sr_dal_rice', 'Jeera Rice', 'Long-grain aged basmati steamed with ghee-tempered cumin seeds and fresh coriander leaves.', 165.00, 'https://images.unsplash.com/photo-1603133872878-684f208fb84b?auto=format&fit=crop&w=800&q=80',
  true, true, '[{"name":"Regular","price":165},{"name":"Large","price":245}]'::jsonb, '[{"name":"Extra Butter","price":25}]'::jsonb, now() - interval '25 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  category_id = EXCLUDED.category_id,
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  price = EXCLUDED.price,
  image_url = EXCLUDED.image_url,
  is_veg = EXCLUDED.is_veg,
  in_stock = EXCLUDED.in_stock,
  variants = EXCLUDED.variants,
  addons = EXCLUDED.addons;
INSERT INTO public.menu_items (
  id, restaurant_id, category_id, name, description, price, image_url,
  is_veg, in_stock, variants, addons, created_at
) VALUES (
  'item_sr_butter_naan', 'rest_spice_route', 'cat_sr_breads', 'Butter Naan', 'Hand-stretched tandoor flatbread brushed generously with melted salted Amul butter.', 55.00, 'https://images.unsplash.com/photo-1565557623262-b51c2513a641?auto=format&fit=crop&w=800&q=80',
  true, true, '[]'::jsonb, '[{"name":"Extra Butter","price":20},{"name":"Butter Garlic Dip","price":30}]'::jsonb, now() - interval '25 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  category_id = EXCLUDED.category_id,
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  price = EXCLUDED.price,
  image_url = EXCLUDED.image_url,
  is_veg = EXCLUDED.is_veg,
  in_stock = EXCLUDED.in_stock,
  variants = EXCLUDED.variants,
  addons = EXCLUDED.addons;
INSERT INTO public.menu_items (
  id, restaurant_id, category_id, name, description, price, image_url,
  is_veg, in_stock, variants, addons, created_at
) VALUES (
  'item_sr_garlic_naan', 'rest_spice_route', 'cat_sr_breads', 'Garlic Butter Naan', 'Bestseller · Crisp blistered naan topped with roasted golden garlic flakes, coriander, and herb butter.', 69.00, 'https://images.pexels.com/photos/7625056/pexels-photo-7625056.jpeg?auto=compress&cs=tinysrgb&w=800',
  true, true, '[]'::jsonb, '[{"name":"Extra Cheese","price":35},{"name":"Butter Garlic Dip","price":30}]'::jsonb, now() - interval '25 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  category_id = EXCLUDED.category_id,
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  price = EXCLUDED.price,
  image_url = EXCLUDED.image_url,
  is_veg = EXCLUDED.is_veg,
  in_stock = EXCLUDED.in_stock,
  variants = EXCLUDED.variants,
  addons = EXCLUDED.addons;
INSERT INTO public.menu_items (
  id, restaurant_id, category_id, name, description, price, image_url,
  is_veg, in_stock, variants, addons, created_at
) VALUES (
  'item_sr_tandoori_roti', 'rest_spice_route', 'cat_sr_breads', 'Tandoori Roti', 'Whole-wheat chakki atta roti baked crisp on the clay tandoor walls. Option for plain or butter.', 35.00, 'https://images.unsplash.com/photo-1567337710282-00832b415979?auto=format&fit=crop&w=800&q=80',
  true, true, '[{"name":"Plain","price":35},{"name":"Butter","price":45}]'::jsonb, '[]'::jsonb, now() - interval '25 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  category_id = EXCLUDED.category_id,
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  price = EXCLUDED.price,
  image_url = EXCLUDED.image_url,
  is_veg = EXCLUDED.is_veg,
  in_stock = EXCLUDED.in_stock,
  variants = EXCLUDED.variants,
  addons = EXCLUDED.addons;
INSERT INTO public.menu_items (
  id, restaurant_id, category_id, name, description, price, image_url,
  is_veg, in_stock, variants, addons, created_at
) VALUES (
  'item_sr_laccha_paratha', 'rest_spice_route', 'cat_sr_breads', 'Laccha Paratha', 'Multi-layered flaky whole-wheat paratha brushed with pure desi ghee and flaky sea salt.', 65.00, 'https://images.pexels.com/photos/1117862/pexels-photo-1117862.jpeg?auto=compress&cs=tinysrgb&w=800',
  true, true, '[]'::jsonb, '[{"name":"Extra Butter","price":20}]'::jsonb, now() - interval '25 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  category_id = EXCLUDED.category_id,
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  price = EXCLUDED.price,
  image_url = EXCLUDED.image_url,
  is_veg = EXCLUDED.is_veg,
  in_stock = EXCLUDED.in_stock,
  variants = EXCLUDED.variants,
  addons = EXCLUDED.addons;
INSERT INTO public.menu_items (
  id, restaurant_id, category_id, name, description, price, image_url,
  is_veg, in_stock, variants, addons, created_at
) VALUES (
  'item_sr_mango_lassi', 'rest_spice_route', 'cat_sr_beverages', 'Kesar Mango Lassi', 'Bestseller · Thick chilled dahi churned with Alphonso mango pulp, saffron strands, and crushed pistachios.', 129.00, 'https://images.unsplash.com/photo-1623065422902-30a2d299bbe4?auto=format&fit=crop&w=800&q=80',
  true, true, '[{"name":"Regular (300ml)","price":129},{"name":"Large (450ml)","price":179}]'::jsonb, '[]'::jsonb, now() - interval '25 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  category_id = EXCLUDED.category_id,
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  price = EXCLUDED.price,
  image_url = EXCLUDED.image_url,
  is_veg = EXCLUDED.is_veg,
  in_stock = EXCLUDED.in_stock,
  variants = EXCLUDED.variants,
  addons = EXCLUDED.addons;
INSERT INTO public.menu_items (
  id, restaurant_id, category_id, name, description, price, image_url,
  is_veg, in_stock, variants, addons, created_at
) VALUES (
  'item_sr_masala_chaas', 'rest_spice_route', 'cat_sr_beverages', 'Masala Chaas', 'Refreshing spiced buttermilk tempered with roasted jeera, black salt, mint, and green chilli.', 79.00, 'https://images.pexels.com/photos/5946968/pexels-photo-5946968.jpeg?auto=compress&cs=tinysrgb&w=800',
  true, true, '[{"name":"Regular (300ml)","price":79},{"name":"Large (450ml)","price":119}]'::jsonb, '[]'::jsonb, now() - interval '25 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  category_id = EXCLUDED.category_id,
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  price = EXCLUDED.price,
  image_url = EXCLUDED.image_url,
  is_veg = EXCLUDED.is_veg,
  in_stock = EXCLUDED.in_stock,
  variants = EXCLUDED.variants,
  addons = EXCLUDED.addons;
INSERT INTO public.menu_items (
  id, restaurant_id, category_id, name, description, price, image_url,
  is_veg, in_stock, variants, addons, created_at
) VALUES (
  'item_sr_gulab_jamun', 'rest_spice_route', 'cat_sr_desserts', 'Warm Gulab Jamun', 'Soft khoya dumplings steeped in warm cardamom-rose sugar syrup, garnished with toasted almonds.', 119.00, 'https://images.pexels.com/photos/8887054/pexels-photo-8887054.jpeg?auto=compress&cs=tinysrgb&w=800',
  true, true, '[{"name":"2 Pieces","price":119},{"name":"4 Pieces","price":219}]'::jsonb, '[]'::jsonb, now() - interval '25 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  category_id = EXCLUDED.category_id,
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  price = EXCLUDED.price,
  image_url = EXCLUDED.image_url,
  is_veg = EXCLUDED.is_veg,
  in_stock = EXCLUDED.in_stock,
  variants = EXCLUDED.variants,
  addons = EXCLUDED.addons;
INSERT INTO public.menu_items (
  id, restaurant_id, category_id, name, description, price, image_url,
  is_veg, in_stock, variants, addons, created_at
) VALUES (
  'item_sr_rasmalai', 'rest_spice_route', 'cat_sr_desserts', 'Rasmalai', 'Feather-light chenna discs soaked in chilled saffron-cardamom rabri topped with slivered pistachios.', 139.00, 'https://images.unsplash.com/photo-1488477181946-6428a0291777?auto=format&fit=crop&w=800&q=80',
  true, true, '[{"name":"2 Pieces","price":139},{"name":"4 Pieces","price":249}]'::jsonb, '[]'::jsonb, now() - interval '25 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  category_id = EXCLUDED.category_id,
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  price = EXCLUDED.price,
  image_url = EXCLUDED.image_url,
  is_veg = EXCLUDED.is_veg,
  in_stock = EXCLUDED.in_stock,
  variants = EXCLUDED.variants,
  addons = EXCLUDED.addons;
INSERT INTO public.menu_items (
  id, restaurant_id, category_id, name, description, price, image_url,
  is_veg, in_stock, variants, addons, created_at
) VALUES (
  'item_bc_cappuccino', 'rest_brew_crumb', 'cat_bc_hot_coffee', 'Classic Cappuccino', 'Bestseller · Double-shot medium-roast Chikmagalur espresso crowned with velvety micro-foam.', 175.00, 'https://images.unsplash.com/photo-1572442388796-11668a67e53d?auto=format&fit=crop&w=800&q=80',
  true, true, '[{"name":"Regular (240ml)","price":175},{"name":"Large (350ml)","price":225}]'::jsonb, '[{"name":"Oat Milk","price":45},{"name":"Extra Espresso Shot","price":50}]'::jsonb, now() - interval '25 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  category_id = EXCLUDED.category_id,
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  price = EXCLUDED.price,
  image_url = EXCLUDED.image_url,
  is_veg = EXCLUDED.is_veg,
  in_stock = EXCLUDED.in_stock,
  variants = EXCLUDED.variants,
  addons = EXCLUDED.addons;
INSERT INTO public.menu_items (
  id, restaurant_id, category_id, name, description, price, image_url,
  is_veg, in_stock, variants, addons, created_at
) VALUES (
  'item_bc_hazelnut_latte', 'rest_brew_crumb', 'cat_bc_hot_coffee', 'Hazelnut Latte', 'Smooth steamed milk poured over house espresso and toasted Piedmont hazelnut syrup.', 215.00, 'https://images.unsplash.com/photo-1485808191679-5f86510681a2?auto=format&fit=crop&w=800&q=80',
  true, true, '[{"name":"Regular (240ml)","price":215},{"name":"Large (350ml)","price":265}]'::jsonb, '[{"name":"Oat Milk","price":45},{"name":"Extra Espresso Shot","price":50},{"name":"Whipped Cream","price":35}]'::jsonb, now() - interval '25 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  category_id = EXCLUDED.category_id,
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  price = EXCLUDED.price,
  image_url = EXCLUDED.image_url,
  is_veg = EXCLUDED.is_veg,
  in_stock = EXCLUDED.in_stock,
  variants = EXCLUDED.variants,
  addons = EXCLUDED.addons;
INSERT INTO public.menu_items (
  id, restaurant_id, category_id, name, description, price, image_url,
  is_veg, in_stock, variants, addons, created_at
) VALUES (
  'item_bc_espresso_tonic', 'rest_brew_crumb', 'cat_bc_hot_coffee', 'Espresso Tonic', 'Chilled botanical tonic water layered with bright estate espresso and a twist of orange peel.', 225.00, 'https://images.unsplash.com/photo-1461023058943-07fcbe16d735?auto=format&fit=crop&w=800&q=80',
  true, true, '[{"name":"Regular (300ml)","price":225},{"name":"Large (450ml)","price":275}]'::jsonb, '[{"name":"Extra Espresso Shot","price":50}]'::jsonb, now() - interval '25 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  category_id = EXCLUDED.category_id,
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  price = EXCLUDED.price,
  image_url = EXCLUDED.image_url,
  is_veg = EXCLUDED.is_veg,
  in_stock = EXCLUDED.in_stock,
  variants = EXCLUDED.variants,
  addons = EXCLUDED.addons;
INSERT INTO public.menu_items (
  id, restaurant_id, category_id, name, description, price, image_url,
  is_veg, in_stock, variants, addons, created_at
) VALUES (
  'item_bc_iced_americano', 'rest_brew_crumb', 'cat_bc_cold_coffee', 'Iced Americano', 'Crisp double-shot espresso poured over crystal ice and filtered chilled water for zero bitterness.', 165.00, 'https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?auto=format&fit=crop&w=800&q=80',
  true, true, '[{"name":"Regular (300ml)","price":165},{"name":"Large (450ml)","price":205}]'::jsonb, '[{"name":"Extra Espresso Shot","price":50}]'::jsonb, now() - interval '25 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  category_id = EXCLUDED.category_id,
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  price = EXCLUDED.price,
  image_url = EXCLUDED.image_url,
  is_veg = EXCLUDED.is_veg,
  in_stock = EXCLUDED.in_stock,
  variants = EXCLUDED.variants,
  addons = EXCLUDED.addons;
INSERT INTO public.menu_items (
  id, restaurant_id, category_id, name, description, price, image_url,
  is_veg, in_stock, variants, addons, created_at
) VALUES (
  'item_bc_cold_coffee', 'rest_brew_crumb', 'cat_bc_cold_coffee', 'Thick Cold Coffee', 'Bestseller · Cafe-style blended iced coffee spun with fresh cream, jaggery sweetness, and roasted cocoa.', 210.00, 'https://images.unsplash.com/photo-1517701550927-30cf4ba1dba5?auto=format&fit=crop&w=800&q=80',
  true, true, '[{"name":"Regular (300ml)","price":210},{"name":"Large (450ml)","price":265}]'::jsonb, '[{"name":"Whipped Cream","price":35},{"name":"Vanilla Ice Cream Scoop","price":55},{"name":"Extra Espresso Shot","price":50}]'::jsonb, now() - interval '25 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  category_id = EXCLUDED.category_id,
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  price = EXCLUDED.price,
  image_url = EXCLUDED.image_url,
  is_veg = EXCLUDED.is_veg,
  in_stock = EXCLUDED.in_stock,
  variants = EXCLUDED.variants,
  addons = EXCLUDED.addons;
INSERT INTO public.menu_items (
  id, restaurant_id, category_id, name, description, price, image_url,
  is_veg, in_stock, variants, addons, created_at
) VALUES (
  'item_bc_choco_shake', 'rest_brew_crumb', 'cat_bc_cold_coffee', 'Belgian Chocolate Shake', 'Indulgent dark chocolate couverture blended thick with chilled milk, fudge drizzle, and cookie crumble.', 245.00, 'https://images.unsplash.com/photo-1577805947697-89e18249d767?auto=format&fit=crop&w=800&q=80',
  true, true, '[{"name":"Regular (300ml)","price":245},{"name":"Large (450ml)","price":299}]'::jsonb, '[{"name":"Whipped Cream","price":35},{"name":"Vanilla Ice Cream Scoop","price":55}]'::jsonb, now() - interval '25 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  category_id = EXCLUDED.category_id,
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  price = EXCLUDED.price,
  image_url = EXCLUDED.image_url,
  is_veg = EXCLUDED.is_veg,
  in_stock = EXCLUDED.in_stock,
  variants = EXCLUDED.variants,
  addons = EXCLUDED.addons;
INSERT INTO public.menu_items (
  id, restaurant_id, category_id, name, description, price, image_url,
  is_veg, in_stock, variants, addons, created_at
) VALUES (
  'item_bc_bombay_sandwich', 'rest_brew_crumb', 'cat_bc_sandwiches', 'Bombay Masala Grilled Sandwich', 'Bestseller · Spiced potato mash, beetroot, cucumber, Amul cheese, and fiery coriander chutney grilled crisp.', 195.00, 'https://images.unsplash.com/photo-1528735602780-2552fd46c7af?auto=format&fit=crop&w=800&q=80',
  true, true, '[{"name":"Regular (2 Slices)","price":195},{"name":"Jumbo Club (3 Slices)","price":255}]'::jsonb, '[{"name":"Extra Cheese","price":40}]'::jsonb, now() - interval '25 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  category_id = EXCLUDED.category_id,
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  price = EXCLUDED.price,
  image_url = EXCLUDED.image_url,
  is_veg = EXCLUDED.is_veg,
  in_stock = EXCLUDED.in_stock,
  variants = EXCLUDED.variants,
  addons = EXCLUDED.addons;
INSERT INTO public.menu_items (
  id, restaurant_id, category_id, name, description, price, image_url,
  is_veg, in_stock, variants, addons, created_at
) VALUES (
  'item_bc_paneer_burger', 'rest_brew_crumb', 'cat_bc_sandwiches', 'Crispy Paneer Burger', 'Crunchy spiced paneer fillet, pickled jalapeños, charred onions, and smoky chipotle mayo in toasted brioche.', 235.00, 'https://images.unsplash.com/photo-1571091718767-18b5b1457add?auto=format&fit=crop&w=800&q=80',
  true, true, '[]'::jsonb, '[{"name":"Extra Cheese","price":40}]'::jsonb, now() - interval '25 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  category_id = EXCLUDED.category_id,
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  price = EXCLUDED.price,
  image_url = EXCLUDED.image_url,
  is_veg = EXCLUDED.is_veg,
  in_stock = EXCLUDED.in_stock,
  variants = EXCLUDED.variants,
  addons = EXCLUDED.addons;
INSERT INTO public.menu_items (
  id, restaurant_id, category_id, name, description, price, image_url,
  is_veg, in_stock, variants, addons, created_at
) VALUES (
  'item_bc_alfredo', 'rest_brew_crumb', 'cat_bc_pasta', 'Alfredo White Sauce Pasta', 'Bestseller · Al dente pasta tossed in silky roasted-garlic parmesan cream sauce with broccoli and sweet corn.', 295.00, 'https://images.unsplash.com/photo-1612874742237-6526221588e3?auto=format&fit=crop&w=800&q=80',
  true, true, '[{"name":"Regular","price":295},{"name":"Large","price":375}]'::jsonb, '[{"name":"Extra Cheese","price":45}]'::jsonb, now() - interval '25 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  category_id = EXCLUDED.category_id,
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  price = EXCLUDED.price,
  image_url = EXCLUDED.image_url,
  is_veg = EXCLUDED.is_veg,
  in_stock = EXCLUDED.in_stock,
  variants = EXCLUDED.variants,
  addons = EXCLUDED.addons;
INSERT INTO public.menu_items (
  id, restaurant_id, category_id, name, description, price, image_url,
  is_veg, in_stock, variants, addons, created_at
) VALUES (
  'item_bc_arrabbiata', 'rest_brew_crumb', 'cat_bc_pasta', 'Arrabbiata Penne', 'Slow-simmered San Marzano tomato sauce spiked with red chilli flakes, fresh basil, and olives.', 275.00, 'https://images.unsplash.com/photo-1621996346565-e3dbc646d9a9?auto=format&fit=crop&w=800&q=80',
  true, true, '[{"name":"Regular","price":275},{"name":"Large","price":355}]'::jsonb, '[{"name":"Extra Cheese","price":45}]'::jsonb, now() - interval '25 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  category_id = EXCLUDED.category_id,
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  price = EXCLUDED.price,
  image_url = EXCLUDED.image_url,
  is_veg = EXCLUDED.is_veg,
  in_stock = EXCLUDED.in_stock,
  variants = EXCLUDED.variants,
  addons = EXCLUDED.addons;
INSERT INTO public.menu_items (
  id, restaurant_id, category_id, name, description, price, image_url,
  is_veg, in_stock, variants, addons, created_at
) VALUES (
  'item_bc_garlic_bread', 'rest_brew_crumb', 'cat_bc_pasta', 'Cheesy Garlic Bread', 'Stone-baked sourdough slices smothered in roasted garlic herb butter and melted mozzarella.', 165.00, 'https://images.unsplash.com/photo-1619535860434-ba1d8fa12536?auto=format&fit=crop&w=800&q=80',
  true, true, '[{"name":"4 Pieces","price":165},{"name":"6 Pieces","price":225}]'::jsonb, '[{"name":"Extra Cheese","price":40}]'::jsonb, now() - interval '25 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  category_id = EXCLUDED.category_id,
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  price = EXCLUDED.price,
  image_url = EXCLUDED.image_url,
  is_veg = EXCLUDED.is_veg,
  in_stock = EXCLUDED.in_stock,
  variants = EXCLUDED.variants,
  addons = EXCLUDED.addons;
INSERT INTO public.menu_items (
  id, restaurant_id, category_id, name, description, price, image_url,
  is_veg, in_stock, variants, addons, created_at
) VALUES (
  'item_bc_peri_fries', 'rest_brew_crumb', 'cat_bc_pasta', 'Peri Peri Fries', 'Double-fried golden skin-on fries dusted generously with tangy African bird-eye peri peri spice.', 145.00, 'https://images.unsplash.com/photo-1576107232684-1279f390859f?auto=format&fit=crop&w=800&q=80',
  true, true, '[{"name":"Regular","price":145},{"name":"Large","price":195}]'::jsonb, '[{"name":"Extra Cheese","price":35}]'::jsonb, now() - interval '25 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  category_id = EXCLUDED.category_id,
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  price = EXCLUDED.price,
  image_url = EXCLUDED.image_url,
  is_veg = EXCLUDED.is_veg,
  in_stock = EXCLUDED.in_stock,
  variants = EXCLUDED.variants,
  addons = EXCLUDED.addons;
INSERT INTO public.menu_items (
  id, restaurant_id, category_id, name, description, price, image_url,
  is_veg, in_stock, variants, addons, created_at
) VALUES (
  'item_bc_croissant', 'rest_brew_crumb', 'cat_bc_bakery', 'Butter Croissant', '72-hour laminated French butter pastry baked golden with crisp honeycomb layers every morning.', 155.00, 'https://images.unsplash.com/photo-1555507036-ab1f4038808a?auto=format&fit=crop&w=800&q=80',
  true, true, '[]'::jsonb, '[{"name":"Whipped Cream","price":30}]'::jsonb, now() - interval '25 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  category_id = EXCLUDED.category_id,
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  price = EXCLUDED.price,
  image_url = EXCLUDED.image_url,
  is_veg = EXCLUDED.is_veg,
  in_stock = EXCLUDED.in_stock,
  variants = EXCLUDED.variants,
  addons = EXCLUDED.addons;
INSERT INTO public.menu_items (
  id, restaurant_id, category_id, name, description, price, image_url,
  is_veg, in_stock, variants, addons, created_at
) VALUES (
  'item_bc_brownie', 'rest_brew_crumb', 'cat_bc_bakery', 'Dark Chocolate Brownie', 'Fudgy 70% dark chocolate walnut brownie served warm with glossy ganache drizzle.', 175.00, 'https://images.unsplash.com/photo-1606313564200-e75d5e30476c?auto=format&fit=crop&w=800&q=80',
  true, true, '[]'::jsonb, '[{"name":"Vanilla Ice Cream Scoop","price":55},{"name":"Whipped Cream","price":35}]'::jsonb, now() - interval '25 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  category_id = EXCLUDED.category_id,
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  price = EXCLUDED.price,
  image_url = EXCLUDED.image_url,
  is_veg = EXCLUDED.is_veg,
  in_stock = EXCLUDED.in_stock,
  variants = EXCLUDED.variants,
  addons = EXCLUDED.addons;
INSERT INTO public.menu_items (
  id, restaurant_id, category_id, name, description, price, image_url,
  is_veg, in_stock, variants, addons, created_at
) VALUES (
  'item_bc_biscoff_cheesecake', 'rest_brew_crumb', 'cat_bc_bakery', 'Biscoff Cheesecake', 'Bestseller · Velvety cream cheese slab over caramelized Lotus Biscoff biscuit crust topped with berry glaze.', 265.00, 'https://images.unsplash.com/photo-1533134242443-d4fd215305ad?auto=format&fit=crop&w=800&q=80',
  true, true, '[]'::jsonb, '[{"name":"Vanilla Ice Cream Scoop","price":55}]'::jsonb, now() - interval '25 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  category_id = EXCLUDED.category_id,
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  price = EXCLUDED.price,
  image_url = EXCLUDED.image_url,
  is_veg = EXCLUDED.is_veg,
  in_stock = EXCLUDED.in_stock,
  variants = EXCLUDED.variants,
  addons = EXCLUDED.addons;
INSERT INTO public.menu_items (
  id, restaurant_id, category_id, name, description, price, image_url,
  is_veg, in_stock, variants, addons, created_at
) VALUES (
  'item_nb_chicken_dum', 'rest_nizams_biryani', 'cat_nb_dum', 'Hyderabadi Chicken Dum Biryani', 'Bestseller · Authentic kachchi dum basmati layered with saffron, birista, fresh mint, and tender marinated chicken.', 329.00, 'https://images.unsplash.com/photo-1589302168068-964664d93dc0?auto=format&fit=crop&w=800&q=80',
  false, true, '[{"name":"Single","price":229},{"name":"Regular","price":329},{"name":"Jumbo","price":479}]'::jsonb, '[{"name":"Extra Salan","price":35},{"name":"Extra Raita","price":30},{"name":"Double Masala","price":40},{"name":"Boiled Egg","price":25}]'::jsonb, now() - interval '25 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  category_id = EXCLUDED.category_id,
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  price = EXCLUDED.price,
  image_url = EXCLUDED.image_url,
  is_veg = EXCLUDED.is_veg,
  in_stock = EXCLUDED.in_stock,
  variants = EXCLUDED.variants,
  addons = EXCLUDED.addons;
INSERT INTO public.menu_items (
  id, restaurant_id, category_id, name, description, price, image_url,
  is_veg, in_stock, variants, addons, created_at
) VALUES (
  'item_nb_mutton_dum', 'rest_nizams_biryani', 'cat_nb_dum', 'Nizami Mutton Dum Biryani', 'Bestseller · Bone-in goat marinated overnight in hung curd and Deccan potli spices, slow-sealed in dough.', 429.00, 'https://images.pexels.com/photos/9609863/pexels-photo-9609863.jpeg?auto=compress&cs=tinysrgb&w=800',
  false, true, '[{"name":"Single","price":299},{"name":"Regular","price":429},{"name":"Jumbo","price":619}]'::jsonb, '[{"name":"Extra Salan","price":35},{"name":"Extra Raita","price":30},{"name":"Double Masala","price":45},{"name":"Fried Onions","price":25}]'::jsonb, now() - interval '25 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  category_id = EXCLUDED.category_id,
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  price = EXCLUDED.price,
  image_url = EXCLUDED.image_url,
  is_veg = EXCLUDED.is_veg,
  in_stock = EXCLUDED.in_stock,
  variants = EXCLUDED.variants,
  addons = EXCLUDED.addons;
INSERT INTO public.menu_items (
  id, restaurant_id, category_id, name, description, price, image_url,
  is_veg, in_stock, variants, addons, created_at
) VALUES (
  'item_nb_subz_dum', 'rest_nizams_biryani', 'cat_nb_dum', 'Subz Zafrani Dum Biryani', 'Seasonal garden vegetables and paneer layered with saffron milk, mint, and whole aromatic spices.', 269.00, 'https://images.unsplash.com/photo-1642821373181-696a54913e93?auto=format&fit=crop&w=800&q=80',
  true, true, '[{"name":"Single","price":189},{"name":"Regular","price":269},{"name":"Jumbo","price":399}]'::jsonb, '[{"name":"Extra Salan","price":35},{"name":"Extra Raita","price":30},{"name":"Fried Onions","price":25}]'::jsonb, now() - interval '25 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  category_id = EXCLUDED.category_id,
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  price = EXCLUDED.price,
  image_url = EXCLUDED.image_url,
  is_veg = EXCLUDED.is_veg,
  in_stock = EXCLUDED.in_stock,
  variants = EXCLUDED.variants,
  addons = EXCLUDED.addons;
INSERT INTO public.menu_items (
  id, restaurant_id, category_id, name, description, price, image_url,
  is_veg, in_stock, variants, addons, created_at
) VALUES (
  'item_nb_egg_dum', 'rest_nizams_biryani', 'cat_nb_dum', 'Egg Dum Biryani', 'Spiced roasted farm eggs nestled in fragrant saffron-mint dum rice served with mirchi ka salan.', 239.00, 'https://images.pexels.com/photos/9609853/pexels-photo-9609853.jpeg?auto=compress&cs=tinysrgb&w=800',
  false, true, '[{"name":"Single (1 Egg)","price":179},{"name":"Regular (2 Eggs)","price":239},{"name":"Jumbo (3 Eggs)","price":339}]'::jsonb, '[{"name":"Boiled Egg","price":25},{"name":"Extra Salan","price":35},{"name":"Double Masala","price":35}]'::jsonb, now() - interval '25 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  category_id = EXCLUDED.category_id,
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  price = EXCLUDED.price,
  image_url = EXCLUDED.image_url,
  is_veg = EXCLUDED.is_veg,
  in_stock = EXCLUDED.in_stock,
  variants = EXCLUDED.variants,
  addons = EXCLUDED.addons;
INSERT INTO public.menu_items (
  id, restaurant_id, category_id, name, description, price, image_url,
  is_veg, in_stock, variants, addons, created_at
) VALUES (
  'item_nb_fry_piece', 'rest_nizams_biryani', 'cat_nb_dum', 'Chicken Fry Piece Biryani', 'Crispy Andhra-spiced fried chicken tossed over steaming aromatic ghee-roasted dum biryani rice.', 349.00, 'https://images.pexels.com/photos/9609840/pexels-photo-9609840.jpeg?auto=compress&cs=tinysrgb&w=800',
  false, true, '[{"name":"Single","price":249},{"name":"Regular","price":349},{"name":"Jumbo","price":499}]'::jsonb, '[{"name":"Extra Salan","price":35},{"name":"Extra Raita","price":30},{"name":"Double Masala","price":40}]'::jsonb, now() - interval '25 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  category_id = EXCLUDED.category_id,
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  price = EXCLUDED.price,
  image_url = EXCLUDED.image_url,
  is_veg = EXCLUDED.is_veg,
  in_stock = EXCLUDED.in_stock,
  variants = EXCLUDED.variants,
  addons = EXCLUDED.addons;
INSERT INTO public.menu_items (
  id, restaurant_id, category_id, name, description, price, image_url,
  is_veg, in_stock, variants, addons, created_at
) VALUES (
  'item_nb_paneer_biryani', 'rest_nizams_biryani', 'cat_nb_dum', 'Paneer Tikka Biryani', 'Chargrilled smoky paneer tikka folded through layered saffron biryani rice with crispy birista.', 299.00, 'https://images.pexels.com/photos/9609859/pexels-photo-9609859.jpeg?auto=compress&cs=tinysrgb&w=800',
  true, true, '[{"name":"Single","price":215},{"name":"Regular","price":299},{"name":"Jumbo","price":439}]'::jsonb, '[{"name":"Extra Salan","price":35},{"name":"Extra Raita","price":30},{"name":"Fried Onions","price":25}]'::jsonb, now() - interval '25 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  category_id = EXCLUDED.category_id,
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  price = EXCLUDED.price,
  image_url = EXCLUDED.image_url,
  is_veg = EXCLUDED.is_veg,
  in_stock = EXCLUDED.in_stock,
  variants = EXCLUDED.variants,
  addons = EXCLUDED.addons;
INSERT INTO public.menu_items (
  id, restaurant_id, category_id, name, description, price, image_url,
  is_veg, in_stock, variants, addons, created_at
) VALUES (
  'item_nb_chicken_handi', 'rest_nizams_biryani', 'cat_nb_handi', 'Chicken Family Handi (Serves 4)', 'Bestseller · Signature clay matka packed with Hyderabadi Chicken Dum Biryani, 4 boiled eggs, salan, and raita.', 899.00, 'https://images.pexels.com/photos/7394819/pexels-photo-7394819.jpeg?auto=compress&cs=tinysrgb&w=800',
  false, true, '[{"name":"Family Handi (Serves 4)","price":899},{"name":"Party Handi (Serves 6)","price":1299}]'::jsonb, '[{"name":"Extra Salan","price":50},{"name":"Extra Raita","price":45},{"name":"Fried Onions","price":35}]'::jsonb, now() - interval '25 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  category_id = EXCLUDED.category_id,
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  price = EXCLUDED.price,
  image_url = EXCLUDED.image_url,
  is_veg = EXCLUDED.is_veg,
  in_stock = EXCLUDED.in_stock,
  variants = EXCLUDED.variants,
  addons = EXCLUDED.addons;
INSERT INTO public.menu_items (
  id, restaurant_id, category_id, name, description, price, image_url,
  is_veg, in_stock, variants, addons, created_at
) VALUES (
  'item_nb_veg_handi', 'rest_nizams_biryani', 'cat_nb_handi', 'Veg Royal Handi (Serves 4)', 'Grand festive handi of saffron vegetable and paneer dum biryani served with cooling burhani raita.', 749.00, 'https://images.pexels.com/photos/5410401/pexels-photo-5410401.jpeg?auto=compress&cs=tinysrgb&w=800',
  true, true, '[{"name":"Family Handi (Serves 4)","price":749},{"name":"Party Handi (Serves 6)","price":1099}]'::jsonb, '[{"name":"Extra Salan","price":50},{"name":"Extra Raita","price":45},{"name":"Fried Onions","price":35}]'::jsonb, now() - interval '25 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  category_id = EXCLUDED.category_id,
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  price = EXCLUDED.price,
  image_url = EXCLUDED.image_url,
  is_veg = EXCLUDED.is_veg,
  in_stock = EXCLUDED.in_stock,
  variants = EXCLUDED.variants,
  addons = EXCLUDED.addons;
INSERT INTO public.menu_items (
  id, restaurant_id, category_id, name, description, price, image_url,
  is_veg, in_stock, variants, addons, created_at
) VALUES (
  'item_nb_chicken_65', 'rest_nizams_biryani', 'cat_nb_kebabs', 'Chicken 65', 'Bestseller · Fiery South Indian crisp chicken bites tempered with curry leaves, green chillies, and yogurt glaze.', 259.00, 'https://images.unsplash.com/photo-1626074353765-517a681e40be?auto=format&fit=crop&w=800&q=80',
  false, true, '[{"name":"Half","price":169},{"name":"Full","price":259}]'::jsonb, '[{"name":"Extra Raita","price":30}]'::jsonb, now() - interval '25 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  category_id = EXCLUDED.category_id,
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  price = EXCLUDED.price,
  image_url = EXCLUDED.image_url,
  is_veg = EXCLUDED.is_veg,
  in_stock = EXCLUDED.in_stock,
  variants = EXCLUDED.variants,
  addons = EXCLUDED.addons;
INSERT INTO public.menu_items (
  id, restaurant_id, category_id, name, description, price, image_url,
  is_veg, in_stock, variants, addons, created_at
) VALUES (
  'item_nb_galouti', 'rest_nizams_biryani', 'cat_nb_kebabs', 'Mutton Galouti Kebab', 'Melt-in-mouth smoked minced mutton medallions infused with clove, nutmeg, and saffron ghee.', 349.00, 'https://images.unsplash.com/photo-1698555756393-f04971cc2483?auto=format&fit=crop&w=800&q=80',
  false, true, '[{"name":"Half (4 pcs)","price":219},{"name":"Full (8 pcs)","price":349}]'::jsonb, '[{"name":"Extra Raita","price":30}]'::jsonb, now() - interval '25 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  category_id = EXCLUDED.category_id,
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  price = EXCLUDED.price,
  image_url = EXCLUDED.image_url,
  is_veg = EXCLUDED.is_veg,
  in_stock = EXCLUDED.in_stock,
  variants = EXCLUDED.variants,
  addons = EXCLUDED.addons;
INSERT INTO public.menu_items (
  id, restaurant_id, category_id, name, description, price, image_url,
  is_veg, in_stock, variants, addons, created_at
) VALUES (
  'item_nb_paneer_65', 'rest_nizams_biryani', 'cat_nb_kebabs', 'Paneer 65', 'Crisp fried paneer fingers tossed with red chillies, garlic, and fragrant curry-leaf tempering.', 229.00, 'https://images.unsplash.com/photo-1562967914-608f82629710?auto=format&fit=crop&w=800&q=80',
  true, true, '[{"name":"Half","price":149},{"name":"Full","price":229}]'::jsonb, '[{"name":"Extra Raita","price":30}]'::jsonb, now() - interval '25 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  category_id = EXCLUDED.category_id,
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  price = EXCLUDED.price,
  image_url = EXCLUDED.image_url,
  is_veg = EXCLUDED.is_veg,
  in_stock = EXCLUDED.in_stock,
  variants = EXCLUDED.variants,
  addons = EXCLUDED.addons;
INSERT INTO public.menu_items (
  id, restaurant_id, category_id, name, description, price, image_url,
  is_veg, in_stock, variants, addons, created_at
) VALUES (
  'item_nb_salan', 'rest_nizams_biryani', 'cat_nb_sides', 'Mirchi ka Salan', 'Traditional nutty Hyderabadi green chilli curry made with roasted peanuts, sesame, and tamarind.', 99.00, 'https://images.unsplash.com/photo-1596797038530-2c107229654b?auto=format&fit=crop&w=800&q=80',
  true, true, '[]'::jsonb, '[]'::jsonb, now() - interval '25 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  category_id = EXCLUDED.category_id,
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  price = EXCLUDED.price,
  image_url = EXCLUDED.image_url,
  is_veg = EXCLUDED.is_veg,
  in_stock = EXCLUDED.in_stock,
  variants = EXCLUDED.variants,
  addons = EXCLUDED.addons;
INSERT INTO public.menu_items (
  id, restaurant_id, category_id, name, description, price, image_url,
  is_veg, in_stock, variants, addons, created_at
) VALUES (
  'item_nb_raita', 'rest_nizams_biryani', 'cat_nb_sides', 'Burhani Garlic Raita', 'Cooling whisked curd enriched with crisp fried garlic, cucumber, fresh mint, and roasted cumin.', 79.00, 'https://images.unsplash.com/photo-1540420773420-3366772f4999?auto=format&fit=crop&w=800&q=80',
  true, true, '[]'::jsonb, '[{"name":"Fried Onions","price":20}]'::jsonb, now() - interval '25 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  category_id = EXCLUDED.category_id,
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  price = EXCLUDED.price,
  image_url = EXCLUDED.image_url,
  is_veg = EXCLUDED.is_veg,
  in_stock = EXCLUDED.in_stock,
  variants = EXCLUDED.variants,
  addons = EXCLUDED.addons;
INSERT INTO public.menu_items (
  id, restaurant_id, category_id, name, description, price, image_url,
  is_veg, in_stock, variants, addons, created_at
) VALUES (
  'item_nb_masala_eggs', 'rest_nizams_biryani', 'cat_nb_sides', 'Double Masala Boiled Eggs', 'Two halved farm eggs seared with black pepper, red chilli, turmeric, and aromatic garam masala.', 69.00, 'https://images.unsplash.com/photo-1482049016688-2d3e1b311543?auto=format&fit=crop&w=800&q=80',
  false, true, '[{"name":"2 Eggs","price":69},{"name":"4 Eggs","price":129}]'::jsonb, '[]'::jsonb, now() - interval '25 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  category_id = EXCLUDED.category_id,
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  price = EXCLUDED.price,
  image_url = EXCLUDED.image_url,
  is_veg = EXCLUDED.is_veg,
  in_stock = EXCLUDED.in_stock,
  variants = EXCLUDED.variants,
  addons = EXCLUDED.addons;
INSERT INTO public.menu_items (
  id, restaurant_id, category_id, name, description, price, image_url,
  is_veg, in_stock, variants, addons, created_at
) VALUES (
  'item_nb_rose_lassi', 'rest_nizams_biryani', 'cat_nb_sweets', 'Sweet Rose Lassi', 'Chilled royal yogurt churned with fragrant Damask rose syrup, gulkand, and cardamom.', 119.00, 'https://images.unsplash.com/photo-1579954115545-a95591f28bfc?auto=format&fit=crop&w=800&q=80',
  true, true, '[{"name":"Regular (300ml)","price":119},{"name":"Large (450ml)","price":169}]'::jsonb, '[]'::jsonb, now() - interval '25 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  category_id = EXCLUDED.category_id,
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  price = EXCLUDED.price,
  image_url = EXCLUDED.image_url,
  is_veg = EXCLUDED.is_veg,
  in_stock = EXCLUDED.in_stock,
  variants = EXCLUDED.variants,
  addons = EXCLUDED.addons;
INSERT INTO public.menu_items (
  id, restaurant_id, category_id, name, description, price, image_url,
  is_veg, in_stock, variants, addons, created_at
) VALUES (
  'item_nb_shahi_tukda', 'rest_nizams_biryani', 'cat_nb_sweets', 'Shahi Tukda', 'Crisp ghee-toasted royal bread layered in thickened saffron rabri and garnished with edible silver and pistachios.', 149.00, 'https://images.unsplash.com/photo-1571877227200-a0d98ea607e9?auto=format&fit=crop&w=800&q=80',
  true, true, '[]'::jsonb, '[]'::jsonb, now() - interval '25 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  category_id = EXCLUDED.category_id,
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  price = EXCLUDED.price,
  image_url = EXCLUDED.image_url,
  is_veg = EXCLUDED.is_veg,
  in_stock = EXCLUDED.in_stock,
  variants = EXCLUDED.variants,
  addons = EXCLUDED.addons;
INSERT INTO public.menu_items (
  id, restaurant_id, category_id, name, description, price, image_url,
  is_veg, in_stock, variants, addons, created_at
) VALUES (
  'item_nb_double_meetha', 'rest_nizams_biryani', 'cat_nb_sweets', 'Double ka Meetha', 'Classic Hyderabadi bread pudding steeped in cardamom-saffron milk syrup with caramelized cashews and raisins.', 139.00, 'https://images.unsplash.com/photo-1517244683847-7456b63c5969?auto=format&fit=crop&w=800&q=80',
  true, true, '[]'::jsonb, '[]'::jsonb, now() - interval '25 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  category_id = EXCLUDED.category_id,
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  price = EXCLUDED.price,
  image_url = EXCLUDED.image_url,
  is_veg = EXCLUDED.is_veg,
  in_stock = EXCLUDED.in_stock,
  variants = EXCLUDED.variants,
  addons = EXCLUDED.addons;

-- 4. COUPONS (2 manual codes + 1 min-cart auto-discount + 1 happy hour per restaurant)
INSERT INTO public.coupons (
  id, restaurant_id, code, title, description, discount_type, value, max_discount, min_order_amount,
  is_auto_apply, is_happy_hour, happy_hour_start, happy_hour_end, active_days, applicable_order_types,
  usage_limit, usage_count, priority, is_active, created_at
) VALUES
  ('cpn_sr_direct10', 'rest_spice_route', 'DIRECT10', 'Direct Order 10% Off', 'Save 10% on direct orders above ₹199 (max ₹120).', 'percent', 10.00, 120.00, 199.00, false, false, '', '', ARRAY[0,1,2,3,4,5,6], ARRAY[]::text[], 0, 14, 10, true, now() - interval '20 days'),
  ('cpn_sr_thali50', 'rest_spice_route', 'THALI50', 'Flat ₹50 Off Thali Combos', 'Instant ₹50 savings on orders ₹299 and above.', 'flat', 50.00, 0.00, 299.00, false, false, '', '', ARRAY[0,1,2,3,4,5,6], ARRAY[]::text[], 100, 22, 15, true, now() - interval '15 days'),
  ('cpn_sr_auto599', 'rest_spice_route', 'FEAST75', 'Family Feast Auto-Save', 'Auto-applied flat ₹75 off on carts ₹599 or more.', 'flat', 75.00, 0.00, 599.00, true, false, '', '', ARRAY[0,1,2,3,4,5,6], ARRAY['delivery','pickup']::text[], 0, 9, 25, true, now() - interval '10 days'),
  ('cpn_sr_hh_dinner', 'rest_spice_route', 'EARLYBIRD20', 'Early Dinner Happy Hour', '20% off up to ₹150 every evening 5:00–7:30 PM IST.', 'percent', 20.00, 150.00, 249.00, true, true, '17:00', '19:30', ARRAY[0,1,2,3,4,5,6], ARRAY[]::text[], 200, 18, 30, true, now() - interval '8 days'),
  ('cpn_bc_brew15', 'rest_brew_crumb', 'BREW15', 'Fresh Brew 15% Off', '15% off coffee & bakery orders above ₹199 (max ₹100).', 'percent', 15.00, 100.00, 199.00, false, false, '', '', ARRAY[0,1,2,3,4,5,6], ARRAY[]::text[], 0, 11, 10, true, now() - interval '18 days'),
  ('cpn_bc_combo100', 'rest_brew_crumb', 'COMBO100', 'Cafe Combo ₹100 Off', 'Save ₹100 flat on brunch & combo spreads ₹499+.', 'flat', 100.00, 0.00, 499.00, false, false, '', '', ARRAY[0,1,2,3,4,5,6], ARRAY[]::text[], 75, 16, 15, true, now() - interval '12 days'),
  ('cpn_bc_auto499', 'rest_brew_crumb', 'CAFETREAT60', 'Bakery Box Auto-Discount', 'Automatically get ₹60 off carts ₹499 and above.', 'flat', 60.00, 0.00, 499.00, true, false, '', '', ARRAY[0,1,2,3,4,5,6], ARRAY[]::text[], 0, 7, 20, true, now() - interval '7 days'),
  ('cpn_bc_hh_coffee', 'rest_brew_crumb', 'BREW25HH', 'Afternoon Coffee Happy Hour', '25% off up to ₹125 between 3:00–6:00 PM IST.', 'percent', 25.00, 125.00, 199.00, true, true, '15:00', '18:00', ARRAY[1,2,3,4,5,6], ARRAY[]::text[], 150, 12, 30, true, now() - interval '5 days'),
  ('cpn_nb_biryani20', 'rest_nizams_biryani', 'BIRYANI20', 'Royal Biryani 20% Off', 'Enjoy 20% off up to ₹160 on orders ₹399+.', 'percent', 20.00, 160.00, 399.00, false, false, '', '', ARRAY[0,1,2,3,4,5,6], ARRAY[]::text[], 0, 19, 10, true, now() - interval '16 days'),
  ('cpn_nb_handi100', 'rest_nizams_biryani', 'HANDI100', 'Family Handi ₹100 Off', 'Flat ₹100 off on dum biryani handi orders ₹699+.', 'flat', 100.00, 0.00, 699.00, false, false, '', '', ARRAY[0,1,2,3,4,5,6], ARRAY[]::text[], 120, 24, 15, true, now() - interval '10 days'),
  ('cpn_nb_auto699', 'rest_nizams_biryani', 'DAWAT100', 'Dawat Auto-Save ₹100', 'Auto-applied flat ₹100 off on family carts ₹699+.', 'flat', 100.00, 0.00, 699.00, true, false, '', '', ARRAY[0,1,2,3,4,5,6], ARRAY['delivery','pickup']::text[], 0, 15, 25, true, now() - interval '9 days'),
  ('cpn_nb_hh_lunch', 'rest_nizams_biryani', 'LUNCHFEAST15', 'Midday Dum Happy Hour', '15% off up to ₹140 during lunch 12:00–3:00 PM IST.', 'percent', 15.00, 140.00, 299.00, true, true, '12:00', '15:00', ARRAY[0,1,2,3,4,5,6], ARRAY[]::text[], 250, 27, 30, true, now() - interval '6 days')
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  code = EXCLUDED.code,
  title = EXCLUDED.title,
  description = EXCLUDED.description,
  discount_type = EXCLUDED.discount_type,
  value = EXCLUDED.value,
  max_discount = EXCLUDED.max_discount,
  min_order_amount = EXCLUDED.min_order_amount,
  is_auto_apply = EXCLUDED.is_auto_apply,
  is_happy_hour = EXCLUDED.is_happy_hour,
  happy_hour_start = EXCLUDED.happy_hour_start,
  happy_hour_end = EXCLUDED.happy_hour_end,
  active_days = EXCLUDED.active_days,
  applicable_order_types = EXCLUDED.applicable_order_types,
  usage_limit = EXCLUDED.usage_limit,
  priority = EXCLUDED.priority,
  is_active = EXCLUDED.is_active;

-- 5. RESTAURANT TABLES (Tables 1-6 per restaurant with unique 16-char QR tokens)
INSERT INTO public.restaurant_tables (
  id, restaurant_id, table_number, qr_token, is_active, created_at
) VALUES (
  'tbl_sr_1', 'rest_spice_route', '1', 'srT1x7Kp4mNv9qWz', true, now() - interval '40 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  table_number = EXCLUDED.table_number,
  qr_token = EXCLUDED.qr_token,
  is_active = EXCLUDED.is_active;
INSERT INTO public.restaurant_tables (
  id, restaurant_id, table_number, qr_token, is_active, created_at
) VALUES (
  'tbl_sr_2', 'rest_spice_route', '2', 'srT2b8Lr6pYw3cVn', true, now() - interval '40 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  table_number = EXCLUDED.table_number,
  qr_token = EXCLUDED.qr_token,
  is_active = EXCLUDED.is_active;
INSERT INTO public.restaurant_tables (
  id, restaurant_id, table_number, qr_token, is_active, created_at
) VALUES (
  'tbl_sr_3', 'rest_spice_route', '3', 'srT3d4Ms8nZx5fHj', true, now() - interval '40 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  table_number = EXCLUDED.table_number,
  qr_token = EXCLUDED.qr_token,
  is_active = EXCLUDED.is_active;
INSERT INTO public.restaurant_tables (
  id, restaurant_id, table_number, qr_token, is_active, created_at
) VALUES (
  'tbl_sr_4', 'rest_spice_route', '4', 'srT4g6Nt2qCv7kPm', true, now() - interval '40 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  table_number = EXCLUDED.table_number,
  qr_token = EXCLUDED.qr_token,
  is_active = EXCLUDED.is_active;
INSERT INTO public.restaurant_tables (
  id, restaurant_id, table_number, qr_token, is_active, created_at
) VALUES (
  'tbl_sr_5', 'rest_spice_route', '5', 'srT5k9mQp2xR7vLn', true, now() - interval '40 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  table_number = EXCLUDED.table_number,
  qr_token = EXCLUDED.qr_token,
  is_active = EXCLUDED.is_active;
INSERT INTO public.restaurant_tables (
  id, restaurant_id, table_number, qr_token, is_active, created_at
) VALUES (
  'tbl_sr_6', 'rest_spice_route', '6', 'srT6h3Pw5rBt8yDq', true, now() - interval '40 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  table_number = EXCLUDED.table_number,
  qr_token = EXCLUDED.qr_token,
  is_active = EXCLUDED.is_active;
INSERT INTO public.restaurant_tables (
  id, restaurant_id, table_number, qr_token, is_active, created_at
) VALUES (
  'tbl_bc_1', 'rest_brew_crumb', '1', 'bcT1f5Qx9wJm2nKs', true, now() - interval '32 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  table_number = EXCLUDED.table_number,
  qr_token = EXCLUDED.qr_token,
  is_active = EXCLUDED.is_active;
INSERT INTO public.restaurant_tables (
  id, restaurant_id, table_number, qr_token, is_active, created_at
) VALUES (
  'tbl_bc_2', 'rest_brew_crumb', '2', 'bcT2r7Tz3cVn6pLy', true, now() - interval '32 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  table_number = EXCLUDED.table_number,
  qr_token = EXCLUDED.qr_token,
  is_active = EXCLUDED.is_active;
INSERT INTO public.restaurant_tables (
  id, restaurant_id, table_number, qr_token, is_active, created_at
) VALUES (
  'tbl_bc_3', 'rest_brew_crumb', '3', 'bcT3m8Wp4kHb9vRx', true, now() - interval '32 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  table_number = EXCLUDED.table_number,
  qr_token = EXCLUDED.qr_token,
  is_active = EXCLUDED.is_active;
INSERT INTO public.restaurant_tables (
  id, restaurant_id, table_number, qr_token, is_active, created_at
) VALUES (
  'tbl_bc_4', 'rest_brew_crumb', '4', 'bcT4n2Ys6dFq8gTz', true, now() - interval '32 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  table_number = EXCLUDED.table_number,
  qr_token = EXCLUDED.qr_token,
  is_active = EXCLUDED.is_active;
INSERT INTO public.restaurant_tables (
  id, restaurant_id, table_number, qr_token, is_active, created_at
) VALUES (
  'tbl_bc_5', 'rest_brew_crumb', '5', 'bcT5q4Bv8jMc3wDn', true, now() - interval '32 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  table_number = EXCLUDED.table_number,
  qr_token = EXCLUDED.qr_token,
  is_active = EXCLUDED.is_active;
INSERT INTO public.restaurant_tables (
  id, restaurant_id, table_number, qr_token, is_active, created_at
) VALUES (
  'tbl_bc_6', 'rest_brew_crumb', '6', 'bcT6w9Cd5xGp7hKj', true, now() - interval '32 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  table_number = EXCLUDED.table_number,
  qr_token = EXCLUDED.qr_token,
  is_active = EXCLUDED.is_active;
INSERT INTO public.restaurant_tables (
  id, restaurant_id, table_number, qr_token, is_active, created_at
) VALUES (
  'tbl_nb_1', 'rest_nizams_biryani', '1', 'nbQ8x2Lm5vRp9kTz', true, now() - interval '28 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  table_number = EXCLUDED.table_number,
  qr_token = EXCLUDED.qr_token,
  is_active = EXCLUDED.is_active;
INSERT INTO public.restaurant_tables (
  id, restaurant_id, table_number, qr_token, is_active, created_at
) VALUES (
  'tbl_nb_2', 'rest_nizams_biryani', '2', 'nbK4w7Vn3qHs6jYx', true, now() - interval '28 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  table_number = EXCLUDED.table_number,
  qr_token = EXCLUDED.qr_token,
  is_active = EXCLUDED.is_active;
INSERT INTO public.restaurant_tables (
  id, restaurant_id, table_number, qr_token, is_active, created_at
) VALUES (
  'tbl_nb_3', 'rest_nizams_biryani', '3', 'nbM9c3Pz8dGf2rWn', true, now() - interval '28 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  table_number = EXCLUDED.table_number,
  qr_token = EXCLUDED.qr_token,
  is_active = EXCLUDED.is_active;
INSERT INTO public.restaurant_tables (
  id, restaurant_id, table_number, qr_token, is_active, created_at
) VALUES (
  'tbl_nb_4', 'rest_nizams_biryani', '4', 'nbR6t5Kb2xJp7nVq', true, now() - interval '28 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  table_number = EXCLUDED.table_number,
  qr_token = EXCLUDED.qr_token,
  is_active = EXCLUDED.is_active;
INSERT INTO public.restaurant_tables (
  id, restaurant_id, table_number, qr_token, is_active, created_at
) VALUES (
  'tbl_nb_5', 'rest_nizams_biryani', '5', 'nbD2y8Nc4mWt9sLh', true, now() - interval '28 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  table_number = EXCLUDED.table_number,
  qr_token = EXCLUDED.qr_token,
  is_active = EXCLUDED.is_active;
INSERT INTO public.restaurant_tables (
  id, restaurant_id, table_number, qr_token, is_active, created_at
) VALUES (
  'tbl_nb_6', 'rest_nizams_biryani', '6', 'nbF7p4Xq6bKr3vJm', true, now() - interval '28 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  table_number = EXCLUDED.table_number,
  qr_token = EXCLUDED.qr_token,
  is_active = EXCLUDED.is_active;

-- 6. ORDERS (33 orders: 11 per tenant spanning last 7 days + 16-22 day CRM win-back rows)
INSERT INTO public.orders (
  id, restaurant_id, customer_name, customer_phone, delivery_address, order_type, table_number,
  items, subtotal, delivery_fee, packaging_fee, gst_amount, grand_total,
  coupon_code, discount_amount, loyalty_redeemed, loyalty_earned, customer_rating,
  status, payment_method, payment_status, upi_ref, ebill_sent_at, public_bill_token, created_at
) VALUES (
  'ORD-1101', 'rest_spice_route', 'Aarav Kulkarni', '9876500001', 'Flat 402, Palm Grove, Indiranagar', 'delivery', null,
  '[{"menuItemId":"item_sr_paneer_bm","name":"Paneer Butter Masala","price":325,"qty":1,"isVeg":true,"selectedVariant":{"name":"Full (500ml)","price":295},"selectedAddons":[{"name":"Extra Butter","price":30}],"cookingNote":"Less spicy"},{"menuItemId":"item_sr_garlic_naan","name":"Garlic Butter Naan","price":69,"qty":2,"isVeg":true},{"menuItemId":"item_sr_mango_lassi","name":"Kesar Mango Lassi","price":129,"qty":1,"isVeg":true}]'::jsonb, 592.00, 40.00, 25.00, 29.89, 627.69,
  'DIRECT10', 59.20, 0.00, 26.64, null,
  'pending', 'upi_qr', 'pending_verification', '482910', null, 'a9f3c2e1b84d7a05e6f12c9b8d4a3017', now() - interval '12 minutes'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  customer_name = EXCLUDED.customer_name,
  customer_phone = EXCLUDED.customer_phone,
  delivery_address = EXCLUDED.delivery_address,
  order_type = EXCLUDED.order_type,
  table_number = EXCLUDED.table_number,
  items = EXCLUDED.items,
  subtotal = EXCLUDED.subtotal,
  delivery_fee = EXCLUDED.delivery_fee,
  packaging_fee = EXCLUDED.packaging_fee,
  gst_amount = EXCLUDED.gst_amount,
  grand_total = EXCLUDED.grand_total,
  coupon_code = EXCLUDED.coupon_code,
  discount_amount = EXCLUDED.discount_amount,
  loyalty_redeemed = EXCLUDED.loyalty_redeemed,
  loyalty_earned = EXCLUDED.loyalty_earned,
  customer_rating = EXCLUDED.customer_rating,
  status = EXCLUDED.status,
  payment_method = EXCLUDED.payment_method,
  payment_status = EXCLUDED.payment_status,
  upi_ref = EXCLUDED.upi_ref,
  ebill_sent_at = EXCLUDED.ebill_sent_at,
  public_bill_token = EXCLUDED.public_bill_token,
  created_at = EXCLUDED.created_at;
INSERT INTO public.orders (
  id, restaurant_id, customer_name, customer_phone, delivery_address, order_type, table_number,
  items, subtotal, delivery_fee, packaging_fee, gst_amount, grand_total,
  coupon_code, discount_amount, loyalty_redeemed, loyalty_earned, customer_rating,
  status, payment_method, payment_status, upi_ref, ebill_sent_at, public_bill_token, created_at
) VALUES (
  'ORD-1102', 'rest_spice_route', 'Priya Nair', '9876500002', null, 'dine_in', '4',
  '[{"menuItemId":"item_sr_butter_chicken","name":"Butter Chicken","price":365,"qty":1,"isVeg":false,"selectedVariant":{"name":"Full (4 pcs)","price":365}},{"menuItemId":"item_sr_butter_naan","name":"Butter Naan","price":55,"qty":3,"isVeg":true},{"menuItemId":"item_sr_masala_chaas","name":"Masala Chaas","price":79,"qty":2,"isVeg":true}]'::jsonb, 688.00, 0.00, 25.00, 35.65, 748.65,
  null, 0.00, 0.00, 34.40, null,
  'preparing', 'counter_cash', 'paid', null, now() - interval '30 minutes', '4b7e91d0c3a58f221e9d7b6c5a0f8342', now() - interval '35 minutes'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  customer_name = EXCLUDED.customer_name,
  customer_phone = EXCLUDED.customer_phone,
  delivery_address = EXCLUDED.delivery_address,
  order_type = EXCLUDED.order_type,
  table_number = EXCLUDED.table_number,
  items = EXCLUDED.items,
  subtotal = EXCLUDED.subtotal,
  delivery_fee = EXCLUDED.delivery_fee,
  packaging_fee = EXCLUDED.packaging_fee,
  gst_amount = EXCLUDED.gst_amount,
  grand_total = EXCLUDED.grand_total,
  coupon_code = EXCLUDED.coupon_code,
  discount_amount = EXCLUDED.discount_amount,
  loyalty_redeemed = EXCLUDED.loyalty_redeemed,
  loyalty_earned = EXCLUDED.loyalty_earned,
  customer_rating = EXCLUDED.customer_rating,
  status = EXCLUDED.status,
  payment_method = EXCLUDED.payment_method,
  payment_status = EXCLUDED.payment_status,
  upi_ref = EXCLUDED.upi_ref,
  ebill_sent_at = EXCLUDED.ebill_sent_at,
  public_bill_token = EXCLUDED.public_bill_token,
  created_at = EXCLUDED.created_at;
INSERT INTO public.orders (
  id, restaurant_id, customer_name, customer_phone, delivery_address, order_type, table_number,
  items, subtotal, delivery_fee, packaging_fee, gst_amount, grand_total,
  coupon_code, discount_amount, loyalty_redeemed, loyalty_earned, customer_rating,
  status, payment_method, payment_status, upi_ref, ebill_sent_at, public_bill_token, created_at
) VALUES (
  'ORD-1103', 'rest_spice_route', 'Rohan Deshmukh', '9876500003', null, 'pickup', null,
  '[{"menuItemId":"item_sr_paneer_tikka","name":"Paneer Tikka","price":290,"qty":1,"isVeg":true,"selectedVariant":{"name":"Full (8 pcs)","price":265},"selectedAddons":[{"name":"Mint Chutney","price":25}],"cookingNote":"Jain / no onion-garlic"},{"menuItemId":"item_sr_dal_makhani","name":"Dal Makhani (24-Hr Slow Cooked)","price":255,"qty":1,"isVeg":true,"selectedVariant":{"name":"Full (500ml)","price":255}},{"menuItemId":"item_sr_laccha_paratha","name":"Laccha Paratha","price":65,"qty":2,"isVeg":true}]'::jsonb, 675.00, 0.00, 25.00, 35.00, 735.00,
  null, 0.00, 0.00, 33.75, null,
  'ready', 'upi_qr', 'paid', '771204', now() - interval '75 minutes', '1f9a6e3c8d2b40759c1e6a4f8b3d2051', now() - interval '80 minutes'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  customer_name = EXCLUDED.customer_name,
  customer_phone = EXCLUDED.customer_phone,
  delivery_address = EXCLUDED.delivery_address,
  order_type = EXCLUDED.order_type,
  table_number = EXCLUDED.table_number,
  items = EXCLUDED.items,
  subtotal = EXCLUDED.subtotal,
  delivery_fee = EXCLUDED.delivery_fee,
  packaging_fee = EXCLUDED.packaging_fee,
  gst_amount = EXCLUDED.gst_amount,
  grand_total = EXCLUDED.grand_total,
  coupon_code = EXCLUDED.coupon_code,
  discount_amount = EXCLUDED.discount_amount,
  loyalty_redeemed = EXCLUDED.loyalty_redeemed,
  loyalty_earned = EXCLUDED.loyalty_earned,
  customer_rating = EXCLUDED.customer_rating,
  status = EXCLUDED.status,
  payment_method = EXCLUDED.payment_method,
  payment_status = EXCLUDED.payment_status,
  upi_ref = EXCLUDED.upi_ref,
  ebill_sent_at = EXCLUDED.ebill_sent_at,
  public_bill_token = EXCLUDED.public_bill_token,
  created_at = EXCLUDED.created_at;
INSERT INTO public.orders (
  id, restaurant_id, customer_name, customer_phone, delivery_address, order_type, table_number,
  items, subtotal, delivery_fee, packaging_fee, gst_amount, grand_total,
  coupon_code, discount_amount, loyalty_redeemed, loyalty_earned, customer_rating,
  status, payment_method, payment_status, upi_ref, ebill_sent_at, public_bill_token, created_at
) VALUES (
  'ORD-1104', 'rest_spice_route', 'Sneha Reddy', '9876500004', '22 Defence Colony, HAL 2nd Stage', 'delivery', null,
  '[{"menuItemId":"item_sr_chicken_tikka","name":"Chicken Tikka","price":315,"qty":1,"isVeg":false,"selectedVariant":{"name":"Full (8 pcs)","price":315}},{"menuItemId":"item_sr_kadhai_paneer","name":"Kadhai Paneer","price":179,"qty":1,"isVeg":true,"selectedVariant":{"name":"Half (250ml)","price":179}},{"menuItemId":"item_sr_garlic_naan","name":"Garlic Butter Naan","price":69,"qty":2,"isVeg":true}]'::jsonb, 632.00, 40.00, 25.00, 32.35, 679.35,
  'THALI50', 50.00, 0.00, 29.10, 5,
  'delivered', 'upi_qr', 'paid', '554019', now() - interval '1555 minutes', '8c3d7b2a5f1e9406b8d2c7a4e1f39062', now() - interval '1560 minutes'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  customer_name = EXCLUDED.customer_name,
  customer_phone = EXCLUDED.customer_phone,
  delivery_address = EXCLUDED.delivery_address,
  order_type = EXCLUDED.order_type,
  table_number = EXCLUDED.table_number,
  items = EXCLUDED.items,
  subtotal = EXCLUDED.subtotal,
  delivery_fee = EXCLUDED.delivery_fee,
  packaging_fee = EXCLUDED.packaging_fee,
  gst_amount = EXCLUDED.gst_amount,
  grand_total = EXCLUDED.grand_total,
  coupon_code = EXCLUDED.coupon_code,
  discount_amount = EXCLUDED.discount_amount,
  loyalty_redeemed = EXCLUDED.loyalty_redeemed,
  loyalty_earned = EXCLUDED.loyalty_earned,
  customer_rating = EXCLUDED.customer_rating,
  status = EXCLUDED.status,
  payment_method = EXCLUDED.payment_method,
  payment_status = EXCLUDED.payment_status,
  upi_ref = EXCLUDED.upi_ref,
  ebill_sent_at = EXCLUDED.ebill_sent_at,
  public_bill_token = EXCLUDED.public_bill_token,
  created_at = EXCLUDED.created_at;
INSERT INTO public.orders (
  id, restaurant_id, customer_name, customer_phone, delivery_address, order_type, table_number,
  items, subtotal, delivery_fee, packaging_fee, gst_amount, grand_total,
  coupon_code, discount_amount, loyalty_redeemed, loyalty_earned, customer_rating,
  status, payment_method, payment_status, upi_ref, ebill_sent_at, public_bill_token, created_at
) VALUES (
  'ORD-1105', 'rest_spice_route', 'Vikram Menon', '9876500005', null, 'dine_in', '2',
  '[{"menuItemId":"item_sr_dal_makhani","name":"Dal Makhani (24-Hr Slow Cooked)","price":255,"qty":1,"isVeg":true,"selectedVariant":{"name":"Full (500ml)","price":255}},{"menuItemId":"item_sr_jeera_rice","name":"Jeera Rice","price":245,"qty":1,"isVeg":true,"selectedVariant":{"name":"Large","price":245}},{"menuItemId":"item_sr_gulab_jamun","name":"Warm Gulab Jamun","price":119,"qty":1,"isVeg":true,"selectedVariant":{"name":"2 Pieces","price":119}}]'::jsonb, 619.00, 0.00, 25.00, 32.20, 676.20,
  null, 0.00, 0.00, 30.95, 3,
  'delivered', 'upi_qr', 'paid', '991843', now() - interval '3115 minutes', '3e5f8a1c7d4b2960e2a7c5d8f1b46309', now() - interval '3120 minutes'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  customer_name = EXCLUDED.customer_name,
  customer_phone = EXCLUDED.customer_phone,
  delivery_address = EXCLUDED.delivery_address,
  order_type = EXCLUDED.order_type,
  table_number = EXCLUDED.table_number,
  items = EXCLUDED.items,
  subtotal = EXCLUDED.subtotal,
  delivery_fee = EXCLUDED.delivery_fee,
  packaging_fee = EXCLUDED.packaging_fee,
  gst_amount = EXCLUDED.gst_amount,
  grand_total = EXCLUDED.grand_total,
  coupon_code = EXCLUDED.coupon_code,
  discount_amount = EXCLUDED.discount_amount,
  loyalty_redeemed = EXCLUDED.loyalty_redeemed,
  loyalty_earned = EXCLUDED.loyalty_earned,
  customer_rating = EXCLUDED.customer_rating,
  status = EXCLUDED.status,
  payment_method = EXCLUDED.payment_method,
  payment_status = EXCLUDED.payment_status,
  upi_ref = EXCLUDED.upi_ref,
  ebill_sent_at = EXCLUDED.ebill_sent_at,
  public_bill_token = EXCLUDED.public_bill_token,
  created_at = EXCLUDED.created_at;
INSERT INTO public.orders (
  id, restaurant_id, customer_name, customer_phone, delivery_address, order_type, table_number,
  items, subtotal, delivery_fee, packaging_fee, gst_amount, grand_total,
  coupon_code, discount_amount, loyalty_redeemed, loyalty_earned, customer_rating,
  status, payment_method, payment_status, upi_ref, ebill_sent_at, public_bill_token, created_at
) VALUES (
  'ORD-1106', 'rest_spice_route', 'Ananya Sharma', '9876500006', '18 CMH Road, Indiranagar', 'delivery', null,
  '[{"menuItemId":"item_sr_malai_chaap","name":"Tandoori Malai Chaap","price":245,"qty":1,"isVeg":true,"selectedVariant":{"name":"Full (8 pcs)","price":245}},{"menuItemId":"item_sr_paneer_bm","name":"Paneer Butter Masala","price":295,"qty":1,"isVeg":true,"selectedVariant":{"name":"Full (500ml)","price":295}},{"menuItemId":"item_sr_tandoori_roti","name":"Tandoori Roti","price":45,"qty":4,"isVeg":true,"selectedVariant":{"name":"Butter","price":45}}]'::jsonb, 720.00, 40.00, 25.00, 39.25, 824.25,
  null, 0.00, 0.00, 36.00, 5,
  'delivered', 'counter_cash', 'paid', null, now() - interval '4375 minutes', '6a1b9c4e2d8f3057c4b8e1a6f9d25074', now() - interval '4380 minutes'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  customer_name = EXCLUDED.customer_name,
  customer_phone = EXCLUDED.customer_phone,
  delivery_address = EXCLUDED.delivery_address,
  order_type = EXCLUDED.order_type,
  table_number = EXCLUDED.table_number,
  items = EXCLUDED.items,
  subtotal = EXCLUDED.subtotal,
  delivery_fee = EXCLUDED.delivery_fee,
  packaging_fee = EXCLUDED.packaging_fee,
  gst_amount = EXCLUDED.gst_amount,
  grand_total = EXCLUDED.grand_total,
  coupon_code = EXCLUDED.coupon_code,
  discount_amount = EXCLUDED.discount_amount,
  loyalty_redeemed = EXCLUDED.loyalty_redeemed,
  loyalty_earned = EXCLUDED.loyalty_earned,
  customer_rating = EXCLUDED.customer_rating,
  status = EXCLUDED.status,
  payment_method = EXCLUDED.payment_method,
  payment_status = EXCLUDED.payment_status,
  upi_ref = EXCLUDED.upi_ref,
  ebill_sent_at = EXCLUDED.ebill_sent_at,
  public_bill_token = EXCLUDED.public_bill_token,
  created_at = EXCLUDED.created_at;
INSERT INTO public.orders (
  id, restaurant_id, customer_name, customer_phone, delivery_address, order_type, table_number,
  items, subtotal, delivery_fee, packaging_fee, gst_amount, grand_total,
  coupon_code, discount_amount, loyalty_redeemed, loyalty_earned, customer_rating,
  status, payment_method, payment_status, upi_ref, ebill_sent_at, public_bill_token, created_at
) VALUES (
  'ORD-1107', 'rest_spice_route', 'Karthik Iyer', '9876500007', null, 'pickup', null,
  '[{"menuItemId":"item_sr_butter_chicken","name":"Butter Chicken","price":365,"qty":1,"isVeg":false,"selectedVariant":{"name":"Full (4 pcs)","price":365}},{"menuItemId":"item_sr_garlic_naan","name":"Garlic Butter Naan","price":69,"qty":3,"isVeg":true},{"menuItemId":"item_sr_rasmalai","name":"Rasmalai","price":139,"qty":1,"isVeg":true,"selectedVariant":{"name":"2 Pieces","price":139}}]'::jsonb, 711.00, 0.00, 25.00, 33.24, 698.14,
  'DIRECT10', 71.10, 0.00, 32.00, 5,
  'delivered', 'upi_qr', 'paid', '220987', null, '9d4e2f7a1b6c8305a7e2d9f4c1b68035', now() - interval '5940 minutes'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  customer_name = EXCLUDED.customer_name,
  customer_phone = EXCLUDED.customer_phone,
  delivery_address = EXCLUDED.delivery_address,
  order_type = EXCLUDED.order_type,
  table_number = EXCLUDED.table_number,
  items = EXCLUDED.items,
  subtotal = EXCLUDED.subtotal,
  delivery_fee = EXCLUDED.delivery_fee,
  packaging_fee = EXCLUDED.packaging_fee,
  gst_amount = EXCLUDED.gst_amount,
  grand_total = EXCLUDED.grand_total,
  coupon_code = EXCLUDED.coupon_code,
  discount_amount = EXCLUDED.discount_amount,
  loyalty_redeemed = EXCLUDED.loyalty_redeemed,
  loyalty_earned = EXCLUDED.loyalty_earned,
  customer_rating = EXCLUDED.customer_rating,
  status = EXCLUDED.status,
  payment_method = EXCLUDED.payment_method,
  payment_status = EXCLUDED.payment_status,
  upi_ref = EXCLUDED.upi_ref,
  ebill_sent_at = EXCLUDED.ebill_sent_at,
  public_bill_token = EXCLUDED.public_bill_token,
  created_at = EXCLUDED.created_at;
INSERT INTO public.orders (
  id, restaurant_id, customer_name, customer_phone, delivery_address, order_type, table_number,
  items, subtotal, delivery_fee, packaging_fee, gst_amount, grand_total,
  coupon_code, discount_amount, loyalty_redeemed, loyalty_earned, customer_rating,
  status, payment_method, payment_status, upi_ref, ebill_sent_at, public_bill_token, created_at
) VALUES (
  'ORD-1108', 'rest_spice_route', 'Meera Kapoor', '9876500008', null, 'dine_in', '6',
  '[{"menuItemId":"item_sr_paneer_tikka","name":"Paneer Tikka","price":265,"qty":1,"isVeg":true,"selectedVariant":{"name":"Full (8 pcs)","price":265}},{"menuItemId":"item_sr_butter_naan","name":"Butter Naan","price":55,"qty":2,"isVeg":true},{"menuItemId":"item_sr_mango_lassi","name":"Kesar Mango Lassi","price":129,"qty":2,"isVeg":true}]'::jsonb, 633.00, 0.00, 25.00, 32.90, 690.90,
  null, 0.00, 0.00, 31.65, 4,
  'delivered', 'upi_qr', 'paid', '618302', null, '2b7c5d8e4a9f1063e5c8b2d7a4f91046', now() - interval '7320 minutes'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  customer_name = EXCLUDED.customer_name,
  customer_phone = EXCLUDED.customer_phone,
  delivery_address = EXCLUDED.delivery_address,
  order_type = EXCLUDED.order_type,
  table_number = EXCLUDED.table_number,
  items = EXCLUDED.items,
  subtotal = EXCLUDED.subtotal,
  delivery_fee = EXCLUDED.delivery_fee,
  packaging_fee = EXCLUDED.packaging_fee,
  gst_amount = EXCLUDED.gst_amount,
  grand_total = EXCLUDED.grand_total,
  coupon_code = EXCLUDED.coupon_code,
  discount_amount = EXCLUDED.discount_amount,
  loyalty_redeemed = EXCLUDED.loyalty_redeemed,
  loyalty_earned = EXCLUDED.loyalty_earned,
  customer_rating = EXCLUDED.customer_rating,
  status = EXCLUDED.status,
  payment_method = EXCLUDED.payment_method,
  payment_status = EXCLUDED.payment_status,
  upi_ref = EXCLUDED.upi_ref,
  ebill_sent_at = EXCLUDED.ebill_sent_at,
  public_bill_token = EXCLUDED.public_bill_token,
  created_at = EXCLUDED.created_at;
INSERT INTO public.orders (
  id, restaurant_id, customer_name, customer_phone, delivery_address, order_type, table_number,
  items, subtotal, delivery_fee, packaging_fee, gst_amount, grand_total,
  coupon_code, discount_amount, loyalty_redeemed, loyalty_earned, customer_rating,
  status, payment_method, payment_status, upi_ref, ebill_sent_at, public_bill_token, created_at
) VALUES (
  'ORD-1109', 'rest_spice_route', 'Siddharth Rao', '9876500009', '91 Domlur Layout, Bengaluru', 'delivery', null,
  '[{"menuItemId":"item_sr_kadhai_paneer","name":"Kadhai Paneer","price":285,"qty":1,"isVeg":true,"selectedVariant":{"name":"Full (500ml)","price":285}},{"menuItemId":"item_sr_dal_makhani","name":"Dal Makhani (24-Hr Slow Cooked)","price":165,"qty":1,"isVeg":true,"selectedVariant":{"name":"Half (250ml)","price":165}},{"menuItemId":"item_sr_laccha_paratha","name":"Laccha Paratha","price":65,"qty":3,"isVeg":true}]'::jsonb, 645.00, 40.00, 25.00, 35.50, 745.50,
  null, 0.00, 0.00, 32.25, 5,
  'delivered', 'counter_cash', 'paid', null, null, '5c8d1e4f7a2b9036d8e1c5f7b2a94087', now() - interval '8940 minutes'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  customer_name = EXCLUDED.customer_name,
  customer_phone = EXCLUDED.customer_phone,
  delivery_address = EXCLUDED.delivery_address,
  order_type = EXCLUDED.order_type,
  table_number = EXCLUDED.table_number,
  items = EXCLUDED.items,
  subtotal = EXCLUDED.subtotal,
  delivery_fee = EXCLUDED.delivery_fee,
  packaging_fee = EXCLUDED.packaging_fee,
  gst_amount = EXCLUDED.gst_amount,
  grand_total = EXCLUDED.grand_total,
  coupon_code = EXCLUDED.coupon_code,
  discount_amount = EXCLUDED.discount_amount,
  loyalty_redeemed = EXCLUDED.loyalty_redeemed,
  loyalty_earned = EXCLUDED.loyalty_earned,
  customer_rating = EXCLUDED.customer_rating,
  status = EXCLUDED.status,
  payment_method = EXCLUDED.payment_method,
  payment_status = EXCLUDED.payment_status,
  upi_ref = EXCLUDED.upi_ref,
  ebill_sent_at = EXCLUDED.ebill_sent_at,
  public_bill_token = EXCLUDED.public_bill_token,
  created_at = EXCLUDED.created_at;
INSERT INTO public.orders (
  id, restaurant_id, customer_name, customer_phone, delivery_address, order_type, table_number,
  items, subtotal, delivery_fee, packaging_fee, gst_amount, grand_total,
  coupon_code, discount_amount, loyalty_redeemed, loyalty_earned, customer_rating,
  status, payment_method, payment_status, upi_ref, ebill_sent_at, public_bill_token, created_at
) VALUES (
  'ORD-1091', 'rest_spice_route', 'Kavita Joshi', '9876500010', '305 Brigade Orchards, Bengaluru', 'delivery', null,
  '[{"menuItemId":"item_sr_butter_chicken","name":"Butter Chicken","price":365,"qty":2,"isVeg":false,"selectedVariant":{"name":"Full (4 pcs)","price":365}},{"menuItemId":"item_sr_garlic_naan","name":"Garlic Butter Naan","price":69,"qty":4,"isVeg":true},{"menuItemId":"item_sr_gulab_jamun","name":"Warm Gulab Jamun","price":219,"qty":1,"isVeg":true,"selectedVariant":{"name":"4 Pieces","price":219}}]'::jsonb, 1225.00, 40.00, 25.00, 64.50, 1354.50,
  null, 0.00, 0.00, 61.25, 5,
  'delivered', 'upi_qr', 'paid', '330198', null, '7e2f5a8c1d4b6903f5a2e7c1d4b89012', now() - interval '26040 minutes'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  customer_name = EXCLUDED.customer_name,
  customer_phone = EXCLUDED.customer_phone,
  delivery_address = EXCLUDED.delivery_address,
  order_type = EXCLUDED.order_type,
  table_number = EXCLUDED.table_number,
  items = EXCLUDED.items,
  subtotal = EXCLUDED.subtotal,
  delivery_fee = EXCLUDED.delivery_fee,
  packaging_fee = EXCLUDED.packaging_fee,
  gst_amount = EXCLUDED.gst_amount,
  grand_total = EXCLUDED.grand_total,
  coupon_code = EXCLUDED.coupon_code,
  discount_amount = EXCLUDED.discount_amount,
  loyalty_redeemed = EXCLUDED.loyalty_redeemed,
  loyalty_earned = EXCLUDED.loyalty_earned,
  customer_rating = EXCLUDED.customer_rating,
  status = EXCLUDED.status,
  payment_method = EXCLUDED.payment_method,
  payment_status = EXCLUDED.payment_status,
  upi_ref = EXCLUDED.upi_ref,
  ebill_sent_at = EXCLUDED.ebill_sent_at,
  public_bill_token = EXCLUDED.public_bill_token,
  created_at = EXCLUDED.created_at;
INSERT INTO public.orders (
  id, restaurant_id, customer_name, customer_phone, delivery_address, order_type, table_number,
  items, subtotal, delivery_fee, packaging_fee, gst_amount, grand_total,
  coupon_code, discount_amount, loyalty_redeemed, loyalty_earned, customer_rating,
  status, payment_method, payment_status, upi_ref, ebill_sent_at, public_bill_token, created_at
) VALUES (
  'ORD-1088', 'rest_spice_route', 'Deepak Verma', '9876500011', null, 'pickup', null,
  '[{"menuItemId":"item_sr_paneer_bm","name":"Paneer Butter Masala","price":295,"qty":1,"isVeg":true,"selectedVariant":{"name":"Full (500ml)","price":295}},{"menuItemId":"item_sr_jeera_rice","name":"Jeera Rice","price":165,"qty":1,"isVeg":true,"selectedVariant":{"name":"Regular","price":165}},{"menuItemId":"item_sr_masala_chaas","name":"Masala Chaas","price":79,"qty":2,"isVeg":true}]'::jsonb, 618.00, 0.00, 25.00, 32.15, 675.15,
  null, 0.00, 0.00, 30.90, 4,
  'delivered', 'upi_qr', 'paid', '198432', null, '4d9a2c6e8f1b5073a2c9d4e8f1b65023', now() - interval '30480 minutes'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  customer_name = EXCLUDED.customer_name,
  customer_phone = EXCLUDED.customer_phone,
  delivery_address = EXCLUDED.delivery_address,
  order_type = EXCLUDED.order_type,
  table_number = EXCLUDED.table_number,
  items = EXCLUDED.items,
  subtotal = EXCLUDED.subtotal,
  delivery_fee = EXCLUDED.delivery_fee,
  packaging_fee = EXCLUDED.packaging_fee,
  gst_amount = EXCLUDED.gst_amount,
  grand_total = EXCLUDED.grand_total,
  coupon_code = EXCLUDED.coupon_code,
  discount_amount = EXCLUDED.discount_amount,
  loyalty_redeemed = EXCLUDED.loyalty_redeemed,
  loyalty_earned = EXCLUDED.loyalty_earned,
  customer_rating = EXCLUDED.customer_rating,
  status = EXCLUDED.status,
  payment_method = EXCLUDED.payment_method,
  payment_status = EXCLUDED.payment_status,
  upi_ref = EXCLUDED.upi_ref,
  ebill_sent_at = EXCLUDED.ebill_sent_at,
  public_bill_token = EXCLUDED.public_bill_token,
  created_at = EXCLUDED.created_at;
INSERT INTO public.orders (
  id, restaurant_id, customer_name, customer_phone, delivery_address, order_type, table_number,
  items, subtotal, delivery_fee, packaging_fee, gst_amount, grand_total,
  coupon_code, discount_amount, loyalty_redeemed, loyalty_earned, customer_rating,
  status, payment_method, payment_status, upi_ref, ebill_sent_at, public_bill_token, created_at
) VALUES (
  'ORD-2101', 'rest_brew_crumb', 'Nisha Mehta', '9876500012', null, 'dine_in', '3',
  '[{"menuItemId":"item_bc_cappuccino","name":"Classic Cappuccino","price":220,"qty":2,"isVeg":true,"selectedVariant":{"name":"Regular (240ml)","price":175},"selectedAddons":[{"name":"Oat Milk","price":45}]},{"menuItemId":"item_bc_biscoff_cheesecake","name":"Biscoff Cheesecake","price":265,"qty":1,"isVeg":true}]'::jsonb, 705.00, 0.00, 20.00, 30.96, 650.21,
  'BREW15', 105.75, 0.00, 29.96, null,
  'pending', 'upi_qr', 'pending_verification', '910421', null, '7c2d8f4a6b1e9053d4a7c8b2f6e15098', now() - interval '10 minutes'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  customer_name = EXCLUDED.customer_name,
  customer_phone = EXCLUDED.customer_phone,
  delivery_address = EXCLUDED.delivery_address,
  order_type = EXCLUDED.order_type,
  table_number = EXCLUDED.table_number,
  items = EXCLUDED.items,
  subtotal = EXCLUDED.subtotal,
  delivery_fee = EXCLUDED.delivery_fee,
  packaging_fee = EXCLUDED.packaging_fee,
  gst_amount = EXCLUDED.gst_amount,
  grand_total = EXCLUDED.grand_total,
  coupon_code = EXCLUDED.coupon_code,
  discount_amount = EXCLUDED.discount_amount,
  loyalty_redeemed = EXCLUDED.loyalty_redeemed,
  loyalty_earned = EXCLUDED.loyalty_earned,
  customer_rating = EXCLUDED.customer_rating,
  status = EXCLUDED.status,
  payment_method = EXCLUDED.payment_method,
  payment_status = EXCLUDED.payment_status,
  upi_ref = EXCLUDED.upi_ref,
  ebill_sent_at = EXCLUDED.ebill_sent_at,
  public_bill_token = EXCLUDED.public_bill_token,
  created_at = EXCLUDED.created_at;
INSERT INTO public.orders (
  id, restaurant_id, customer_name, customer_phone, delivery_address, order_type, table_number,
  items, subtotal, delivery_fee, packaging_fee, gst_amount, grand_total,
  coupon_code, discount_amount, loyalty_redeemed, loyalty_earned, customer_rating,
  status, payment_method, payment_status, upi_ref, ebill_sent_at, public_bill_token, created_at
) VALUES (
  'ORD-2102', 'rest_brew_crumb', 'Arjun Malhotra', '9876500013', null, 'pickup', null,
  '[{"menuItemId":"item_bc_cold_coffee","name":"Thick Cold Coffee","price":300,"qty":2,"isVeg":true,"selectedVariant":{"name":"Large (450ml)","price":265},"selectedAddons":[{"name":"Whipped Cream","price":35}]},{"menuItemId":"item_bc_bombay_sandwich","name":"Bombay Masala Grilled Sandwich","price":255,"qty":1,"isVeg":true,"selectedVariant":{"name":"Jumbo Club (3 Slices)","price":255}}]'::jsonb, 855.00, 0.00, 20.00, 43.75, 918.75,
  null, 0.00, 0.00, 42.75, null,
  'preparing', 'upi_qr', 'paid', '662145', now() - interval '23 minutes', '2e8a5c9f1d4b7603a5c8e2d9f1b46730', now() - interval '28 minutes'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  customer_name = EXCLUDED.customer_name,
  customer_phone = EXCLUDED.customer_phone,
  delivery_address = EXCLUDED.delivery_address,
  order_type = EXCLUDED.order_type,
  table_number = EXCLUDED.table_number,
  items = EXCLUDED.items,
  subtotal = EXCLUDED.subtotal,
  delivery_fee = EXCLUDED.delivery_fee,
  packaging_fee = EXCLUDED.packaging_fee,
  gst_amount = EXCLUDED.gst_amount,
  grand_total = EXCLUDED.grand_total,
  coupon_code = EXCLUDED.coupon_code,
  discount_amount = EXCLUDED.discount_amount,
  loyalty_redeemed = EXCLUDED.loyalty_redeemed,
  loyalty_earned = EXCLUDED.loyalty_earned,
  customer_rating = EXCLUDED.customer_rating,
  status = EXCLUDED.status,
  payment_method = EXCLUDED.payment_method,
  payment_status = EXCLUDED.payment_status,
  upi_ref = EXCLUDED.upi_ref,
  ebill_sent_at = EXCLUDED.ebill_sent_at,
  public_bill_token = EXCLUDED.public_bill_token,
  created_at = EXCLUDED.created_at;
INSERT INTO public.orders (
  id, restaurant_id, customer_name, customer_phone, delivery_address, order_type, table_number,
  items, subtotal, delivery_fee, packaging_fee, gst_amount, grand_total,
  coupon_code, discount_amount, loyalty_redeemed, loyalty_earned, customer_rating,
  status, payment_method, payment_status, upi_ref, ebill_sent_at, public_bill_token, created_at
) VALUES (
  'ORD-2103', 'rest_brew_crumb', 'Riya Chatterjee', '9876500014', null, 'dine_in', '1',
  '[{"menuItemId":"item_bc_alfredo","name":"Alfredo White Sauce Pasta","price":340,"qty":1,"isVeg":true,"selectedVariant":{"name":"Regular","price":295},"selectedAddons":[{"name":"Extra Cheese","price":45}]},{"menuItemId":"item_bc_garlic_bread","name":"Cheesy Garlic Bread","price":165,"qty":1,"isVeg":true,"selectedVariant":{"name":"4 Pieces","price":165}},{"menuItemId":"item_bc_espresso_tonic","name":"Espresso Tonic","price":225,"qty":1,"isVeg":true}]'::jsonb, 730.00, 0.00, 20.00, 37.50, 787.50,
  null, 0.00, 0.00, 36.50, null,
  'ready', 'counter_cash', 'paid', null, now() - interval '60 minutes', '9a4b7c2d5e8f1036b7c4a9d2e5f81024', now() - interval '65 minutes'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  customer_name = EXCLUDED.customer_name,
  customer_phone = EXCLUDED.customer_phone,
  delivery_address = EXCLUDED.delivery_address,
  order_type = EXCLUDED.order_type,
  table_number = EXCLUDED.table_number,
  items = EXCLUDED.items,
  subtotal = EXCLUDED.subtotal,
  delivery_fee = EXCLUDED.delivery_fee,
  packaging_fee = EXCLUDED.packaging_fee,
  gst_amount = EXCLUDED.gst_amount,
  grand_total = EXCLUDED.grand_total,
  coupon_code = EXCLUDED.coupon_code,
  discount_amount = EXCLUDED.discount_amount,
  loyalty_redeemed = EXCLUDED.loyalty_redeemed,
  loyalty_earned = EXCLUDED.loyalty_earned,
  customer_rating = EXCLUDED.customer_rating,
  status = EXCLUDED.status,
  payment_method = EXCLUDED.payment_method,
  payment_status = EXCLUDED.payment_status,
  upi_ref = EXCLUDED.upi_ref,
  ebill_sent_at = EXCLUDED.ebill_sent_at,
  public_bill_token = EXCLUDED.public_bill_token,
  created_at = EXCLUDED.created_at;
INSERT INTO public.orders (
  id, restaurant_id, customer_name, customer_phone, delivery_address, order_type, table_number,
  items, subtotal, delivery_fee, packaging_fee, gst_amount, grand_total,
  coupon_code, discount_amount, loyalty_redeemed, loyalty_earned, customer_rating,
  status, payment_method, payment_status, upi_ref, ebill_sent_at, public_bill_token, created_at
) VALUES (
  'ORD-2104', 'rest_brew_crumb', 'Kabir Bhatia', '9876500015', '802 Sea Breeze, Pali Hill, Bandra', 'delivery', null,
  '[{"menuItemId":"item_bc_paneer_burger","name":"Crispy Paneer Burger","price":275,"qty":2,"isVeg":true,"selectedAddons":[{"name":"Extra Cheese","price":40}]},{"menuItemId":"item_bc_peri_fries","name":"Peri Peri Fries","price":195,"qty":1,"isVeg":true,"selectedVariant":{"name":"Large","price":195}},{"menuItemId":"item_bc_choco_shake","name":"Belgian Chocolate Shake","price":245,"qty":1,"isVeg":true,"selectedVariant":{"name":"Regular (300ml)","price":245}}]'::jsonb, 990.00, 35.00, 20.00, 47.25, 992.25,
  'COMBO100', 100.00, 0.00, 44.50, 5,
  'delivered', 'upi_qr', 'paid', '449012', now() - interval '1615 minutes', '3d6e9f1a4b7c2085e9f6d3a1b4c72089', now() - interval '1620 minutes'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  customer_name = EXCLUDED.customer_name,
  customer_phone = EXCLUDED.customer_phone,
  delivery_address = EXCLUDED.delivery_address,
  order_type = EXCLUDED.order_type,
  table_number = EXCLUDED.table_number,
  items = EXCLUDED.items,
  subtotal = EXCLUDED.subtotal,
  delivery_fee = EXCLUDED.delivery_fee,
  packaging_fee = EXCLUDED.packaging_fee,
  gst_amount = EXCLUDED.gst_amount,
  grand_total = EXCLUDED.grand_total,
  coupon_code = EXCLUDED.coupon_code,
  discount_amount = EXCLUDED.discount_amount,
  loyalty_redeemed = EXCLUDED.loyalty_redeemed,
  loyalty_earned = EXCLUDED.loyalty_earned,
  customer_rating = EXCLUDED.customer_rating,
  status = EXCLUDED.status,
  payment_method = EXCLUDED.payment_method,
  payment_status = EXCLUDED.payment_status,
  upi_ref = EXCLUDED.upi_ref,
  ebill_sent_at = EXCLUDED.ebill_sent_at,
  public_bill_token = EXCLUDED.public_bill_token,
  created_at = EXCLUDED.created_at;
INSERT INTO public.orders (
  id, restaurant_id, customer_name, customer_phone, delivery_address, order_type, table_number,
  items, subtotal, delivery_fee, packaging_fee, gst_amount, grand_total,
  coupon_code, discount_amount, loyalty_redeemed, loyalty_earned, customer_rating,
  status, payment_method, payment_status, upi_ref, ebill_sent_at, public_bill_token, created_at
) VALUES (
  'ORD-2105', 'rest_brew_crumb', 'Tanvi Deshpande', '9876500016', null, 'dine_in', '5',
  '[{"menuItemId":"item_bc_hazelnut_latte","name":"Hazelnut Latte","price":265,"qty":2,"isVeg":true,"selectedVariant":{"name":"Large (350ml)","price":265}},{"menuItemId":"item_bc_croissant","name":"Butter Croissant","price":155,"qty":2,"isVeg":true}]'::jsonb, 840.00, 0.00, 20.00, 43.00, 903.00,
  null, 0.00, 0.00, 42.00, 5,
  'delivered', 'upi_qr', 'paid', '382914', null, '6b9c2d5e8f1a4073c2d9b6e5f8a14076', now() - interval '2940 minutes'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  customer_name = EXCLUDED.customer_name,
  customer_phone = EXCLUDED.customer_phone,
  delivery_address = EXCLUDED.delivery_address,
  order_type = EXCLUDED.order_type,
  table_number = EXCLUDED.table_number,
  items = EXCLUDED.items,
  subtotal = EXCLUDED.subtotal,
  delivery_fee = EXCLUDED.delivery_fee,
  packaging_fee = EXCLUDED.packaging_fee,
  gst_amount = EXCLUDED.gst_amount,
  grand_total = EXCLUDED.grand_total,
  coupon_code = EXCLUDED.coupon_code,
  discount_amount = EXCLUDED.discount_amount,
  loyalty_redeemed = EXCLUDED.loyalty_redeemed,
  loyalty_earned = EXCLUDED.loyalty_earned,
  customer_rating = EXCLUDED.customer_rating,
  status = EXCLUDED.status,
  payment_method = EXCLUDED.payment_method,
  payment_status = EXCLUDED.payment_status,
  upi_ref = EXCLUDED.upi_ref,
  ebill_sent_at = EXCLUDED.ebill_sent_at,
  public_bill_token = EXCLUDED.public_bill_token,
  created_at = EXCLUDED.created_at;
INSERT INTO public.orders (
  id, restaurant_id, customer_name, customer_phone, delivery_address, order_type, table_number,
  items, subtotal, delivery_fee, packaging_fee, gst_amount, grand_total,
  coupon_code, discount_amount, loyalty_redeemed, loyalty_earned, customer_rating,
  status, payment_method, payment_status, upi_ref, ebill_sent_at, public_bill_token, created_at
) VALUES (
  'ORD-2106', 'rest_brew_crumb', 'Aditya Joshi', '9876500017', null, 'pickup', null,
  '[{"menuItemId":"item_bc_arrabbiata","name":"Arrabbiata Penne","price":355,"qty":1,"isVeg":true,"selectedVariant":{"name":"Large","price":355}},{"menuItemId":"item_bc_iced_americano","name":"Iced Americano","price":165,"qty":2,"isVeg":true,"selectedVariant":{"name":"Regular (300ml)","price":165}}]'::jsonb, 685.00, 0.00, 20.00, 35.25, 740.25,
  null, 0.00, 0.00, 34.25, 3,
  'delivered', 'counter_cash', 'paid', null, null, '1a4b7c9d2e5f8306b7c1a4d9e2f58301', now() - interval '4620 minutes'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  customer_name = EXCLUDED.customer_name,
  customer_phone = EXCLUDED.customer_phone,
  delivery_address = EXCLUDED.delivery_address,
  order_type = EXCLUDED.order_type,
  table_number = EXCLUDED.table_number,
  items = EXCLUDED.items,
  subtotal = EXCLUDED.subtotal,
  delivery_fee = EXCLUDED.delivery_fee,
  packaging_fee = EXCLUDED.packaging_fee,
  gst_amount = EXCLUDED.gst_amount,
  grand_total = EXCLUDED.grand_total,
  coupon_code = EXCLUDED.coupon_code,
  discount_amount = EXCLUDED.discount_amount,
  loyalty_redeemed = EXCLUDED.loyalty_redeemed,
  loyalty_earned = EXCLUDED.loyalty_earned,
  customer_rating = EXCLUDED.customer_rating,
  status = EXCLUDED.status,
  payment_method = EXCLUDED.payment_method,
  payment_status = EXCLUDED.payment_status,
  upi_ref = EXCLUDED.upi_ref,
  ebill_sent_at = EXCLUDED.ebill_sent_at,
  public_bill_token = EXCLUDED.public_bill_token,
  created_at = EXCLUDED.created_at;
INSERT INTO public.orders (
  id, restaurant_id, customer_name, customer_phone, delivery_address, order_type, table_number,
  items, subtotal, delivery_fee, packaging_fee, gst_amount, grand_total,
  coupon_code, discount_amount, loyalty_redeemed, loyalty_earned, customer_rating,
  status, payment_method, payment_status, upi_ref, ebill_sent_at, public_bill_token, created_at
) VALUES (
  'ORD-2107', 'rest_brew_crumb', 'Pooja Sethi', '9876500018', '19 Carter Road, Bandra West', 'delivery', null,
  '[{"menuItemId":"item_bc_brownie","name":"Dark Chocolate Brownie","price":230,"qty":2,"isVeg":true,"selectedAddons":[{"name":"Vanilla Ice Cream Scoop","price":55}]},{"menuItemId":"item_bc_cappuccino","name":"Classic Cappuccino","price":225,"qty":1,"isVeg":true,"selectedVariant":{"name":"Large (350ml)","price":225}}]'::jsonb, 685.00, 35.00, 20.00, 31.86, 669.11,
  'BREW15', 102.75, 0.00, 29.11, 5,
  'delivered', 'upi_qr', 'paid', '774301', null, '8e1f4a7b2c5d9603f4a8e1b2c5d96034', now() - interval '5880 minutes'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  customer_name = EXCLUDED.customer_name,
  customer_phone = EXCLUDED.customer_phone,
  delivery_address = EXCLUDED.delivery_address,
  order_type = EXCLUDED.order_type,
  table_number = EXCLUDED.table_number,
  items = EXCLUDED.items,
  subtotal = EXCLUDED.subtotal,
  delivery_fee = EXCLUDED.delivery_fee,
  packaging_fee = EXCLUDED.packaging_fee,
  gst_amount = EXCLUDED.gst_amount,
  grand_total = EXCLUDED.grand_total,
  coupon_code = EXCLUDED.coupon_code,
  discount_amount = EXCLUDED.discount_amount,
  loyalty_redeemed = EXCLUDED.loyalty_redeemed,
  loyalty_earned = EXCLUDED.loyalty_earned,
  customer_rating = EXCLUDED.customer_rating,
  status = EXCLUDED.status,
  payment_method = EXCLUDED.payment_method,
  payment_status = EXCLUDED.payment_status,
  upi_ref = EXCLUDED.upi_ref,
  ebill_sent_at = EXCLUDED.ebill_sent_at,
  public_bill_token = EXCLUDED.public_bill_token,
  created_at = EXCLUDED.created_at;
INSERT INTO public.orders (
  id, restaurant_id, customer_name, customer_phone, delivery_address, order_type, table_number,
  items, subtotal, delivery_fee, packaging_fee, gst_amount, grand_total,
  coupon_code, discount_amount, loyalty_redeemed, loyalty_earned, customer_rating,
  status, payment_method, payment_status, upi_ref, ebill_sent_at, public_bill_token, created_at
) VALUES (
  'ORD-2108', 'rest_brew_crumb', 'Manav Shah', '9876500019', null, 'dine_in', '2',
  '[{"menuItemId":"item_bc_bombay_sandwich","name":"Bombay Masala Grilled Sandwich","price":195,"qty":2,"isVeg":true,"selectedVariant":{"name":"Regular (2 Slices)","price":195}},{"menuItemId":"item_bc_cold_coffee","name":"Thick Cold Coffee","price":210,"qty":2,"isVeg":true,"selectedVariant":{"name":"Regular (300ml)","price":210}}]'::jsonb, 810.00, 0.00, 20.00, 41.50, 871.50,
  null, 0.00, 0.00, 40.50, 4,
  'delivered', 'upi_qr', 'paid', '520918', null, '5f8a1b4c7d2e9306a1b5f8c7d2e93067', now() - interval '7440 minutes'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  customer_name = EXCLUDED.customer_name,
  customer_phone = EXCLUDED.customer_phone,
  delivery_address = EXCLUDED.delivery_address,
  order_type = EXCLUDED.order_type,
  table_number = EXCLUDED.table_number,
  items = EXCLUDED.items,
  subtotal = EXCLUDED.subtotal,
  delivery_fee = EXCLUDED.delivery_fee,
  packaging_fee = EXCLUDED.packaging_fee,
  gst_amount = EXCLUDED.gst_amount,
  grand_total = EXCLUDED.grand_total,
  coupon_code = EXCLUDED.coupon_code,
  discount_amount = EXCLUDED.discount_amount,
  loyalty_redeemed = EXCLUDED.loyalty_redeemed,
  loyalty_earned = EXCLUDED.loyalty_earned,
  customer_rating = EXCLUDED.customer_rating,
  status = EXCLUDED.status,
  payment_method = EXCLUDED.payment_method,
  payment_status = EXCLUDED.payment_status,
  upi_ref = EXCLUDED.upi_ref,
  ebill_sent_at = EXCLUDED.ebill_sent_at,
  public_bill_token = EXCLUDED.public_bill_token,
  created_at = EXCLUDED.created_at;
INSERT INTO public.orders (
  id, restaurant_id, customer_name, customer_phone, delivery_address, order_type, table_number,
  items, subtotal, delivery_fee, packaging_fee, gst_amount, grand_total,
  coupon_code, discount_amount, loyalty_redeemed, loyalty_earned, customer_rating,
  status, payment_method, payment_status, upi_ref, ebill_sent_at, public_bill_token, created_at
) VALUES (
  'ORD-2109', 'rest_brew_crumb', 'Ishita Sen', '9876500020', '42 Hill Road, Bandra West', 'delivery', null,
  '[{"menuItemId":"item_bc_alfredo","name":"Alfredo White Sauce Pasta","price":375,"qty":1,"isVeg":true,"selectedVariant":{"name":"Large","price":375}},{"menuItemId":"item_bc_biscoff_cheesecake","name":"Biscoff Cheesecake","price":265,"qty":1,"isVeg":true},{"menuItemId":"item_bc_iced_americano","name":"Iced Americano","price":165,"qty":1,"isVeg":true}]'::jsonb, 805.00, 35.00, 20.00, 43.00, 903.00,
  null, 0.00, 0.00, 40.25, 5,
  'delivered', 'counter_cash', 'paid', null, null, '4c7d1e5f8a2b6903d1e4c7f8a2b69038', now() - interval '8760 minutes'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  customer_name = EXCLUDED.customer_name,
  customer_phone = EXCLUDED.customer_phone,
  delivery_address = EXCLUDED.delivery_address,
  order_type = EXCLUDED.order_type,
  table_number = EXCLUDED.table_number,
  items = EXCLUDED.items,
  subtotal = EXCLUDED.subtotal,
  delivery_fee = EXCLUDED.delivery_fee,
  packaging_fee = EXCLUDED.packaging_fee,
  gst_amount = EXCLUDED.gst_amount,
  grand_total = EXCLUDED.grand_total,
  coupon_code = EXCLUDED.coupon_code,
  discount_amount = EXCLUDED.discount_amount,
  loyalty_redeemed = EXCLUDED.loyalty_redeemed,
  loyalty_earned = EXCLUDED.loyalty_earned,
  customer_rating = EXCLUDED.customer_rating,
  status = EXCLUDED.status,
  payment_method = EXCLUDED.payment_method,
  payment_status = EXCLUDED.payment_status,
  upi_ref = EXCLUDED.upi_ref,
  ebill_sent_at = EXCLUDED.ebill_sent_at,
  public_bill_token = EXCLUDED.public_bill_token,
  created_at = EXCLUDED.created_at;
INSERT INTO public.orders (
  id, restaurant_id, customer_name, customer_phone, delivery_address, order_type, table_number,
  items, subtotal, delivery_fee, packaging_fee, gst_amount, grand_total,
  coupon_code, discount_amount, loyalty_redeemed, loyalty_earned, customer_rating,
  status, payment_method, payment_status, upi_ref, ebill_sent_at, public_bill_token, created_at
) VALUES (
  'ORD-2085', 'rest_brew_crumb', 'Zoya Khan', '9876500001', null, 'pickup', null,
  '[{"menuItemId":"item_bc_hazelnut_latte","name":"Hazelnut Latte","price":215,"qty":2,"isVeg":true,"selectedVariant":{"name":"Regular (240ml)","price":215}},{"menuItemId":"item_bc_croissant","name":"Butter Croissant","price":155,"qty":2,"isVeg":true},{"menuItemId":"item_bc_brownie","name":"Dark Chocolate Brownie","price":175,"qty":1,"isVeg":true}]'::jsonb, 915.00, 0.00, 20.00, 46.75, 981.75,
  null, 0.00, 0.00, 45.75, 5,
  'delivered', 'upi_qr', 'paid', '291844', null, '2d5e8f1a4b7c9306e8f2d5a4b7c93061', now() - interval '24540 minutes'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  customer_name = EXCLUDED.customer_name,
  customer_phone = EXCLUDED.customer_phone,
  delivery_address = EXCLUDED.delivery_address,
  order_type = EXCLUDED.order_type,
  table_number = EXCLUDED.table_number,
  items = EXCLUDED.items,
  subtotal = EXCLUDED.subtotal,
  delivery_fee = EXCLUDED.delivery_fee,
  packaging_fee = EXCLUDED.packaging_fee,
  gst_amount = EXCLUDED.gst_amount,
  grand_total = EXCLUDED.grand_total,
  coupon_code = EXCLUDED.coupon_code,
  discount_amount = EXCLUDED.discount_amount,
  loyalty_redeemed = EXCLUDED.loyalty_redeemed,
  loyalty_earned = EXCLUDED.loyalty_earned,
  customer_rating = EXCLUDED.customer_rating,
  status = EXCLUDED.status,
  payment_method = EXCLUDED.payment_method,
  payment_status = EXCLUDED.payment_status,
  upi_ref = EXCLUDED.upi_ref,
  ebill_sent_at = EXCLUDED.ebill_sent_at,
  public_bill_token = EXCLUDED.public_bill_token,
  created_at = EXCLUDED.created_at;
INSERT INTO public.orders (
  id, restaurant_id, customer_name, customer_phone, delivery_address, order_type, table_number,
  items, subtotal, delivery_fee, packaging_fee, gst_amount, grand_total,
  coupon_code, discount_amount, loyalty_redeemed, loyalty_earned, customer_rating,
  status, payment_method, payment_status, upi_ref, ebill_sent_at, public_bill_token, created_at
) VALUES (
  'ORD-2081', 'rest_brew_crumb', 'Devansh Parekh', '9876500003', '11 Turner Road, Bandra West', 'delivery', null,
  '[{"menuItemId":"item_bc_choco_shake","name":"Belgian Chocolate Shake","price":299,"qty":2,"isVeg":true,"selectedVariant":{"name":"Large (450ml)","price":299}},{"menuItemId":"item_bc_garlic_bread","name":"Cheesy Garlic Bread","price":225,"qty":1,"isVeg":true,"selectedVariant":{"name":"6 Pieces","price":225}}]'::jsonb, 823.00, 35.00, 20.00, 43.90, 921.90,
  null, 0.00, 0.00, 41.15, 5,
  'delivered', 'upi_qr', 'paid', '817263', null, '9b2c5d8e1f4a7306c5d9b2e1f4a73062', now() - interval '31860 minutes'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  customer_name = EXCLUDED.customer_name,
  customer_phone = EXCLUDED.customer_phone,
  delivery_address = EXCLUDED.delivery_address,
  order_type = EXCLUDED.order_type,
  table_number = EXCLUDED.table_number,
  items = EXCLUDED.items,
  subtotal = EXCLUDED.subtotal,
  delivery_fee = EXCLUDED.delivery_fee,
  packaging_fee = EXCLUDED.packaging_fee,
  gst_amount = EXCLUDED.gst_amount,
  grand_total = EXCLUDED.grand_total,
  coupon_code = EXCLUDED.coupon_code,
  discount_amount = EXCLUDED.discount_amount,
  loyalty_redeemed = EXCLUDED.loyalty_redeemed,
  loyalty_earned = EXCLUDED.loyalty_earned,
  customer_rating = EXCLUDED.customer_rating,
  status = EXCLUDED.status,
  payment_method = EXCLUDED.payment_method,
  payment_status = EXCLUDED.payment_status,
  upi_ref = EXCLUDED.upi_ref,
  ebill_sent_at = EXCLUDED.ebill_sent_at,
  public_bill_token = EXCLUDED.public_bill_token,
  created_at = EXCLUDED.created_at;
INSERT INTO public.orders (
  id, restaurant_id, customer_name, customer_phone, delivery_address, order_type, table_number,
  items, subtotal, delivery_fee, packaging_fee, gst_amount, grand_total,
  coupon_code, discount_amount, loyalty_redeemed, loyalty_earned, customer_rating,
  status, payment_method, payment_status, upi_ref, ebill_sent_at, public_bill_token, created_at
) VALUES (
  'ORD-3101', 'rest_nizams_biryani', 'Farhan Siddiqui', '9876500002', 'Plot 88, Road No. 7, Banjara Hills', 'delivery', null,
  '[{"menuItemId":"item_nb_chicken_dum","name":"Hyderabadi Chicken Dum Biryani","price":389,"qty":2,"isVeg":false,"selectedVariant":{"name":"Regular","price":329},"selectedAddons":[{"name":"Extra Salan","price":35},{"name":"Boiled Egg","price":25}],"cookingNote":"Double masala, medium spicy"},{"menuItemId":"item_nb_rose_lassi","name":"Sweet Rose Lassi","price":119,"qty":2,"isVeg":true}]'::jsonb, 1016.00, 40.00, 30.00, 44.14, 926.94,
  'BIRYANI20', 203.20, 0.00, 40.64, null,
  'pending', 'upi_qr', 'pending_verification', '734902', null, 'd5f1a8c3e7b24906c8a2f5d1e9b47362', now() - interval '15 minutes'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  customer_name = EXCLUDED.customer_name,
  customer_phone = EXCLUDED.customer_phone,
  delivery_address = EXCLUDED.delivery_address,
  order_type = EXCLUDED.order_type,
  table_number = EXCLUDED.table_number,
  items = EXCLUDED.items,
  subtotal = EXCLUDED.subtotal,
  delivery_fee = EXCLUDED.delivery_fee,
  packaging_fee = EXCLUDED.packaging_fee,
  gst_amount = EXCLUDED.gst_amount,
  grand_total = EXCLUDED.grand_total,
  coupon_code = EXCLUDED.coupon_code,
  discount_amount = EXCLUDED.discount_amount,
  loyalty_redeemed = EXCLUDED.loyalty_redeemed,
  loyalty_earned = EXCLUDED.loyalty_earned,
  customer_rating = EXCLUDED.customer_rating,
  status = EXCLUDED.status,
  payment_method = EXCLUDED.payment_method,
  payment_status = EXCLUDED.payment_status,
  upi_ref = EXCLUDED.upi_ref,
  ebill_sent_at = EXCLUDED.ebill_sent_at,
  public_bill_token = EXCLUDED.public_bill_token,
  created_at = EXCLUDED.created_at;
INSERT INTO public.orders (
  id, restaurant_id, customer_name, customer_phone, delivery_address, order_type, table_number,
  items, subtotal, delivery_fee, packaging_fee, gst_amount, grand_total,
  coupon_code, discount_amount, loyalty_redeemed, loyalty_earned, customer_rating,
  status, payment_method, payment_status, upi_ref, ebill_sent_at, public_bill_token, created_at
) VALUES (
  'ORD-3102', 'rest_nizams_biryani', 'Srinivas Rao', '9876500004', null, 'dine_in', '2',
  '[{"menuItemId":"item_nb_mutton_dum","name":"Nizami Mutton Dum Biryani","price":649,"qty":1,"isVeg":false,"selectedVariant":{"name":"Jumbo","price":619},"selectedAddons":[{"name":"Extra Raita","price":30}]},{"menuItemId":"item_nb_chicken_65","name":"Chicken 65","price":259,"qty":1,"isVeg":false,"selectedVariant":{"name":"Full","price":259}},{"menuItemId":"item_nb_double_meetha","name":"Double ka Meetha","price":139,"qty":2,"isVeg":true}]'::jsonb, 1186.00, 0.00, 30.00, 60.80, 1276.80,
  null, 0.00, 0.00, 59.30, null,
  'preparing', 'counter_cash', 'paid', null, now() - interval '35 minutes', 'c3e6f9a2b5d81407f9a3c6b2d5e81408', now() - interval '40 minutes'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  customer_name = EXCLUDED.customer_name,
  customer_phone = EXCLUDED.customer_phone,
  delivery_address = EXCLUDED.delivery_address,
  order_type = EXCLUDED.order_type,
  table_number = EXCLUDED.table_number,
  items = EXCLUDED.items,
  subtotal = EXCLUDED.subtotal,
  delivery_fee = EXCLUDED.delivery_fee,
  packaging_fee = EXCLUDED.packaging_fee,
  gst_amount = EXCLUDED.gst_amount,
  grand_total = EXCLUDED.grand_total,
  coupon_code = EXCLUDED.coupon_code,
  discount_amount = EXCLUDED.discount_amount,
  loyalty_redeemed = EXCLUDED.loyalty_redeemed,
  loyalty_earned = EXCLUDED.loyalty_earned,
  customer_rating = EXCLUDED.customer_rating,
  status = EXCLUDED.status,
  payment_method = EXCLUDED.payment_method,
  payment_status = EXCLUDED.payment_status,
  upi_ref = EXCLUDED.upi_ref,
  ebill_sent_at = EXCLUDED.ebill_sent_at,
  public_bill_token = EXCLUDED.public_bill_token,
  created_at = EXCLUDED.created_at;
INSERT INTO public.orders (
  id, restaurant_id, customer_name, customer_phone, delivery_address, order_type, table_number,
  items, subtotal, delivery_fee, packaging_fee, gst_amount, grand_total,
  coupon_code, discount_amount, loyalty_redeemed, loyalty_earned, customer_rating,
  status, payment_method, payment_status, upi_ref, ebill_sent_at, public_bill_token, created_at
) VALUES (
  'ORD-3103', 'rest_nizams_biryani', 'Aisha Begum', '9876500005', null, 'pickup', null,
  '[{"menuItemId":"item_nb_chicken_handi","name":"Chicken Family Handi (Serves 4)","price":994,"qty":1,"isVeg":false,"selectedVariant":{"name":"Family Handi (Serves 4)","price":899},"selectedAddons":[{"name":"Extra Salan","price":50},{"name":"Extra Raita","price":45}]},{"menuItemId":"item_nb_galouti","name":"Mutton Galouti Kebab","price":349,"qty":1,"isVeg":false,"selectedVariant":{"name":"Full (8 pcs)","price":349}}]'::jsonb, 1343.00, 0.00, 30.00, 63.65, 1336.65,
  'HANDI100', 100.00, 0.00, 62.15, null,
  'ready', 'upi_qr', 'paid', '441820', now() - interval '90 minutes', 'e7a1b4c8d2f59306a1b7e4c8d2f59307', now() - interval '95 minutes'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  customer_name = EXCLUDED.customer_name,
  customer_phone = EXCLUDED.customer_phone,
  delivery_address = EXCLUDED.delivery_address,
  order_type = EXCLUDED.order_type,
  table_number = EXCLUDED.table_number,
  items = EXCLUDED.items,
  subtotal = EXCLUDED.subtotal,
  delivery_fee = EXCLUDED.delivery_fee,
  packaging_fee = EXCLUDED.packaging_fee,
  gst_amount = EXCLUDED.gst_amount,
  grand_total = EXCLUDED.grand_total,
  coupon_code = EXCLUDED.coupon_code,
  discount_amount = EXCLUDED.discount_amount,
  loyalty_redeemed = EXCLUDED.loyalty_redeemed,
  loyalty_earned = EXCLUDED.loyalty_earned,
  customer_rating = EXCLUDED.customer_rating,
  status = EXCLUDED.status,
  payment_method = EXCLUDED.payment_method,
  payment_status = EXCLUDED.payment_status,
  upi_ref = EXCLUDED.upi_ref,
  ebill_sent_at = EXCLUDED.ebill_sent_at,
  public_bill_token = EXCLUDED.public_bill_token,
  created_at = EXCLUDED.created_at;
INSERT INTO public.orders (
  id, restaurant_id, customer_name, customer_phone, delivery_address, order_type, table_number,
  items, subtotal, delivery_fee, packaging_fee, gst_amount, grand_total,
  coupon_code, discount_amount, loyalty_redeemed, loyalty_earned, customer_rating,
  status, payment_method, payment_status, upi_ref, ebill_sent_at, public_bill_token, created_at
) VALUES (
  'ORD-3104', 'rest_nizams_biryani', 'Prashanth Reddy', '9876500006', '404 Jubilee Residency, Road 36', 'delivery', null,
  '[{"menuItemId":"item_nb_fry_piece","name":"Chicken Fry Piece Biryani","price":349,"qty":2,"isVeg":false,"selectedVariant":{"name":"Regular","price":349}},{"menuItemId":"item_nb_salan","name":"Mirchi ka Salan","price":99,"qty":1,"isVeg":true},{"menuItemId":"item_nb_shahi_tukda","name":"Shahi Tukda","price":149,"qty":1,"isVeg":true}]'::jsonb, 946.00, 40.00, 30.00, 50.80, 1066.80,
  null, 0.00, 0.00, 47.30, 5,
  'delivered', 'upi_qr', 'paid', '609283', now() - interval '1495 minutes', 'f2b5c8d1e4a76903b5c2f8d1e4a76904', now() - interval '1500 minutes'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  customer_name = EXCLUDED.customer_name,
  customer_phone = EXCLUDED.customer_phone,
  delivery_address = EXCLUDED.delivery_address,
  order_type = EXCLUDED.order_type,
  table_number = EXCLUDED.table_number,
  items = EXCLUDED.items,
  subtotal = EXCLUDED.subtotal,
  delivery_fee = EXCLUDED.delivery_fee,
  packaging_fee = EXCLUDED.packaging_fee,
  gst_amount = EXCLUDED.gst_amount,
  grand_total = EXCLUDED.grand_total,
  coupon_code = EXCLUDED.coupon_code,
  discount_amount = EXCLUDED.discount_amount,
  loyalty_redeemed = EXCLUDED.loyalty_redeemed,
  loyalty_earned = EXCLUDED.loyalty_earned,
  customer_rating = EXCLUDED.customer_rating,
  status = EXCLUDED.status,
  payment_method = EXCLUDED.payment_method,
  payment_status = EXCLUDED.payment_status,
  upi_ref = EXCLUDED.upi_ref,
  ebill_sent_at = EXCLUDED.ebill_sent_at,
  public_bill_token = EXCLUDED.public_bill_token,
  created_at = EXCLUDED.created_at;
INSERT INTO public.orders (
  id, restaurant_id, customer_name, customer_phone, delivery_address, order_type, table_number,
  items, subtotal, delivery_fee, packaging_fee, gst_amount, grand_total,
  coupon_code, discount_amount, loyalty_redeemed, loyalty_earned, customer_rating,
  status, payment_method, payment_status, upi_ref, ebill_sent_at, public_bill_token, created_at
) VALUES (
  'ORD-3105', 'rest_nizams_biryani', 'Harsha Vardhan', '9876500007', null, 'dine_in', '5',
  '[{"menuItemId":"item_nb_subz_dum","name":"Subz Zafrani Dum Biryani","price":269,"qty":2,"isVeg":true,"selectedVariant":{"name":"Regular","price":269}},{"menuItemId":"item_nb_paneer_65","name":"Paneer 65","price":229,"qty":1,"isVeg":true,"selectedVariant":{"name":"Full","price":229}},{"menuItemId":"item_nb_raita","name":"Burhani Garlic Raita","price":79,"qty":2,"isVeg":true}]'::jsonb, 925.00, 0.00, 30.00, 47.75, 1002.75,
  null, 0.00, 0.00, 46.25, 5,
  'delivered', 'counter_cash', 'paid', null, null, 'a8c1d4e7f2b59603c1d8a4e7f2b59605', now() - interval '3060 minutes'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  customer_name = EXCLUDED.customer_name,
  customer_phone = EXCLUDED.customer_phone,
  delivery_address = EXCLUDED.delivery_address,
  order_type = EXCLUDED.order_type,
  table_number = EXCLUDED.table_number,
  items = EXCLUDED.items,
  subtotal = EXCLUDED.subtotal,
  delivery_fee = EXCLUDED.delivery_fee,
  packaging_fee = EXCLUDED.packaging_fee,
  gst_amount = EXCLUDED.gst_amount,
  grand_total = EXCLUDED.grand_total,
  coupon_code = EXCLUDED.coupon_code,
  discount_amount = EXCLUDED.discount_amount,
  loyalty_redeemed = EXCLUDED.loyalty_redeemed,
  loyalty_earned = EXCLUDED.loyalty_earned,
  customer_rating = EXCLUDED.customer_rating,
  status = EXCLUDED.status,
  payment_method = EXCLUDED.payment_method,
  payment_status = EXCLUDED.payment_status,
  upi_ref = EXCLUDED.upi_ref,
  ebill_sent_at = EXCLUDED.ebill_sent_at,
  public_bill_token = EXCLUDED.public_bill_token,
  created_at = EXCLUDED.created_at;
INSERT INTO public.orders (
  id, restaurant_id, customer_name, customer_phone, delivery_address, order_type, table_number,
  items, subtotal, delivery_fee, packaging_fee, gst_amount, grand_total,
  coupon_code, discount_amount, loyalty_redeemed, loyalty_earned, customer_rating,
  status, payment_method, payment_status, upi_ref, ebill_sent_at, public_bill_token, created_at
) VALUES (
  'ORD-3106', 'rest_nizams_biryani', 'Nadia Mirza', '9876500008', '12 Somajiguda Enclave, Hyderabad', 'delivery', null,
  '[{"menuItemId":"item_nb_veg_handi","name":"Veg Royal Handi (Serves 4)","price":749,"qty":1,"isVeg":true,"selectedVariant":{"name":"Family Handi (Serves 4)","price":749}},{"menuItemId":"item_nb_rose_lassi","name":"Sweet Rose Lassi","price":119,"qty":2,"isVeg":true}]'::jsonb, 987.00, 40.00, 30.00, 47.85, 1004.85,
  'HANDI100', 100.00, 0.00, 44.35, 2,
  'delivered', 'upi_qr', 'paid', '883214', null, 'b4d7e1f5a8c23906d7e4b1f5a8c23907', now() - interval '4440 minutes'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  customer_name = EXCLUDED.customer_name,
  customer_phone = EXCLUDED.customer_phone,
  delivery_address = EXCLUDED.delivery_address,
  order_type = EXCLUDED.order_type,
  table_number = EXCLUDED.table_number,
  items = EXCLUDED.items,
  subtotal = EXCLUDED.subtotal,
  delivery_fee = EXCLUDED.delivery_fee,
  packaging_fee = EXCLUDED.packaging_fee,
  gst_amount = EXCLUDED.gst_amount,
  grand_total = EXCLUDED.grand_total,
  coupon_code = EXCLUDED.coupon_code,
  discount_amount = EXCLUDED.discount_amount,
  loyalty_redeemed = EXCLUDED.loyalty_redeemed,
  loyalty_earned = EXCLUDED.loyalty_earned,
  customer_rating = EXCLUDED.customer_rating,
  status = EXCLUDED.status,
  payment_method = EXCLUDED.payment_method,
  payment_status = EXCLUDED.payment_status,
  upi_ref = EXCLUDED.upi_ref,
  ebill_sent_at = EXCLUDED.ebill_sent_at,
  public_bill_token = EXCLUDED.public_bill_token,
  created_at = EXCLUDED.created_at;
INSERT INTO public.orders (
  id, restaurant_id, customer_name, customer_phone, delivery_address, order_type, table_number,
  items, subtotal, delivery_fee, packaging_fee, gst_amount, grand_total,
  coupon_code, discount_amount, loyalty_redeemed, loyalty_earned, customer_rating,
  status, payment_method, payment_status, upi_ref, ebill_sent_at, public_bill_token, created_at
) VALUES (
  'ORD-3107', 'rest_nizams_biryani', 'Naveen Kumar', '9876500009', null, 'pickup', null,
  '[{"menuItemId":"item_nb_egg_dum","name":"Egg Dum Biryani","price":239,"qty":2,"isVeg":false,"selectedVariant":{"name":"Regular (2 Eggs)","price":239}},{"menuItemId":"item_nb_masala_eggs","name":"Double Masala Boiled Eggs","price":129,"qty":1,"isVeg":false,"selectedVariant":{"name":"4 Eggs","price":129}}]'::jsonb, 607.00, 0.00, 30.00, 31.85, 668.85,
  null, 0.00, 0.00, 30.35, 5,
  'delivered', 'upi_qr', 'paid', '154920', null, '6e9f2a5b8c1d4703f2a6e9b5c8d14708', now() - interval '5820 minutes'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  customer_name = EXCLUDED.customer_name,
  customer_phone = EXCLUDED.customer_phone,
  delivery_address = EXCLUDED.delivery_address,
  order_type = EXCLUDED.order_type,
  table_number = EXCLUDED.table_number,
  items = EXCLUDED.items,
  subtotal = EXCLUDED.subtotal,
  delivery_fee = EXCLUDED.delivery_fee,
  packaging_fee = EXCLUDED.packaging_fee,
  gst_amount = EXCLUDED.gst_amount,
  grand_total = EXCLUDED.grand_total,
  coupon_code = EXCLUDED.coupon_code,
  discount_amount = EXCLUDED.discount_amount,
  loyalty_redeemed = EXCLUDED.loyalty_redeemed,
  loyalty_earned = EXCLUDED.loyalty_earned,
  customer_rating = EXCLUDED.customer_rating,
  status = EXCLUDED.status,
  payment_method = EXCLUDED.payment_method,
  payment_status = EXCLUDED.payment_status,
  upi_ref = EXCLUDED.upi_ref,
  ebill_sent_at = EXCLUDED.ebill_sent_at,
  public_bill_token = EXCLUDED.public_bill_token,
  created_at = EXCLUDED.created_at;
INSERT INTO public.orders (
  id, restaurant_id, customer_name, customer_phone, delivery_address, order_type, table_number,
  items, subtotal, delivery_fee, packaging_fee, gst_amount, grand_total,
  coupon_code, discount_amount, loyalty_redeemed, loyalty_earned, customer_rating,
  status, payment_method, payment_status, upi_ref, ebill_sent_at, public_bill_token, created_at
) VALUES (
  'ORD-3108', 'rest_nizams_biryani', 'Sameer Ali', '9876500011', null, 'dine_in', '4',
  '[{"menuItemId":"item_nb_mutton_dum","name":"Nizami Mutton Dum Biryani","price":474,"qty":2,"isVeg":false,"selectedVariant":{"name":"Regular","price":429},"selectedAddons":[{"name":"Double Masala","price":45}]},{"menuItemId":"item_nb_double_meetha","name":"Double ka Meetha","price":139,"qty":2,"isVeg":true}]'::jsonb, 1226.00, 0.00, 30.00, 62.80, 1318.80,
  null, 0.00, 0.00, 61.30, 5,
  'delivered', 'counter_cash', 'paid', null, null, '8a2b5c9d3e6f1407b5c8a2d9e3f61409', now() - interval '7380 minutes'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  customer_name = EXCLUDED.customer_name,
  customer_phone = EXCLUDED.customer_phone,
  delivery_address = EXCLUDED.delivery_address,
  order_type = EXCLUDED.order_type,
  table_number = EXCLUDED.table_number,
  items = EXCLUDED.items,
  subtotal = EXCLUDED.subtotal,
  delivery_fee = EXCLUDED.delivery_fee,
  packaging_fee = EXCLUDED.packaging_fee,
  gst_amount = EXCLUDED.gst_amount,
  grand_total = EXCLUDED.grand_total,
  coupon_code = EXCLUDED.coupon_code,
  discount_amount = EXCLUDED.discount_amount,
  loyalty_redeemed = EXCLUDED.loyalty_redeemed,
  loyalty_earned = EXCLUDED.loyalty_earned,
  customer_rating = EXCLUDED.customer_rating,
  status = EXCLUDED.status,
  payment_method = EXCLUDED.payment_method,
  payment_status = EXCLUDED.payment_status,
  upi_ref = EXCLUDED.upi_ref,
  ebill_sent_at = EXCLUDED.ebill_sent_at,
  public_bill_token = EXCLUDED.public_bill_token,
  created_at = EXCLUDED.created_at;
INSERT INTO public.orders (
  id, restaurant_id, customer_name, customer_phone, delivery_address, order_type, table_number,
  items, subtotal, delivery_fee, packaging_fee, gst_amount, grand_total,
  coupon_code, discount_amount, loyalty_redeemed, loyalty_earned, customer_rating,
  status, payment_method, payment_status, upi_ref, ebill_sent_at, public_bill_token, created_at
) VALUES (
  'ORD-3109', 'rest_nizams_biryani', 'Swathi Goud', '9876500012', '71 Srinagar Colony, Hyderabad', 'delivery', null,
  '[{"menuItemId":"item_nb_paneer_biryani","name":"Paneer Tikka Biryani","price":299,"qty":2,"isVeg":true,"selectedVariant":{"name":"Regular","price":299}},{"menuItemId":"item_nb_raita","name":"Burhani Garlic Raita","price":79,"qty":1,"isVeg":true},{"menuItemId":"item_nb_shahi_tukda","name":"Shahi Tukda","price":149,"qty":1,"isVeg":true}]'::jsonb, 826.00, 40.00, 30.00, 36.54, 767.34,
  'BIRYANI20', 165.20, 0.00, 33.04, 4,
  'delivered', 'upi_qr', 'paid', '391048', null, '1c4d7e2f5a8b9603d7e1c4f2a5b89610', now() - interval '8880 minutes'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  customer_name = EXCLUDED.customer_name,
  customer_phone = EXCLUDED.customer_phone,
  delivery_address = EXCLUDED.delivery_address,
  order_type = EXCLUDED.order_type,
  table_number = EXCLUDED.table_number,
  items = EXCLUDED.items,
  subtotal = EXCLUDED.subtotal,
  delivery_fee = EXCLUDED.delivery_fee,
  packaging_fee = EXCLUDED.packaging_fee,
  gst_amount = EXCLUDED.gst_amount,
  grand_total = EXCLUDED.grand_total,
  coupon_code = EXCLUDED.coupon_code,
  discount_amount = EXCLUDED.discount_amount,
  loyalty_redeemed = EXCLUDED.loyalty_redeemed,
  loyalty_earned = EXCLUDED.loyalty_earned,
  customer_rating = EXCLUDED.customer_rating,
  status = EXCLUDED.status,
  payment_method = EXCLUDED.payment_method,
  payment_status = EXCLUDED.payment_status,
  upi_ref = EXCLUDED.upi_ref,
  ebill_sent_at = EXCLUDED.ebill_sent_at,
  public_bill_token = EXCLUDED.public_bill_token,
  created_at = EXCLUDED.created_at;
INSERT INTO public.orders (
  id, restaurant_id, customer_name, customer_phone, delivery_address, order_type, table_number,
  items, subtotal, delivery_fee, packaging_fee, gst_amount, grand_total,
  coupon_code, discount_amount, loyalty_redeemed, loyalty_earned, customer_rating,
  status, payment_method, payment_status, upi_ref, ebill_sent_at, public_bill_token, created_at
) VALUES (
  'ORD-3089', 'rest_nizams_biryani', 'Imran Qureshi', '9876500014', '28 Masab Tank, Hyderabad', 'delivery', null,
  '[{"menuItemId":"item_nb_chicken_dum","name":"Hyderabadi Chicken Dum Biryani","price":479,"qty":2,"isVeg":false,"selectedVariant":{"name":"Jumbo","price":479}},{"menuItemId":"item_nb_chicken_65","name":"Chicken 65","price":259,"qty":1,"isVeg":false,"selectedVariant":{"name":"Full","price":259}},{"menuItemId":"item_nb_rose_lassi","name":"Sweet Rose Lassi","price":119,"qty":2,"isVeg":true}]'::jsonb, 1455.00, 40.00, 30.00, 76.25, 1601.25,
  null, 0.00, 0.00, 72.75, 5,
  'delivered', 'upi_qr', 'paid', '558290', null, '3f6a9b2c5d8e1704a9b3f6c2d5e81711', now() - interval '23340 minutes'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  customer_name = EXCLUDED.customer_name,
  customer_phone = EXCLUDED.customer_phone,
  delivery_address = EXCLUDED.delivery_address,
  order_type = EXCLUDED.order_type,
  table_number = EXCLUDED.table_number,
  items = EXCLUDED.items,
  subtotal = EXCLUDED.subtotal,
  delivery_fee = EXCLUDED.delivery_fee,
  packaging_fee = EXCLUDED.packaging_fee,
  gst_amount = EXCLUDED.gst_amount,
  grand_total = EXCLUDED.grand_total,
  coupon_code = EXCLUDED.coupon_code,
  discount_amount = EXCLUDED.discount_amount,
  loyalty_redeemed = EXCLUDED.loyalty_redeemed,
  loyalty_earned = EXCLUDED.loyalty_earned,
  customer_rating = EXCLUDED.customer_rating,
  status = EXCLUDED.status,
  payment_method = EXCLUDED.payment_method,
  payment_status = EXCLUDED.payment_status,
  upi_ref = EXCLUDED.upi_ref,
  ebill_sent_at = EXCLUDED.ebill_sent_at,
  public_bill_token = EXCLUDED.public_bill_token,
  created_at = EXCLUDED.created_at;
INSERT INTO public.orders (
  id, restaurant_id, customer_name, customer_phone, delivery_address, order_type, table_number,
  items, subtotal, delivery_fee, packaging_fee, gst_amount, grand_total,
  coupon_code, discount_amount, loyalty_redeemed, loyalty_earned, customer_rating,
  status, payment_method, payment_status, upi_ref, ebill_sent_at, public_bill_token, created_at
) VALUES (
  'ORD-3082', 'rest_nizams_biryani', 'Lakshmi Narayana', '9876500016', null, 'pickup', null,
  '[{"menuItemId":"item_nb_chicken_handi","name":"Chicken Family Handi (Serves 4)","price":899,"qty":1,"isVeg":false,"selectedVariant":{"name":"Family Handi (Serves 4)","price":899}},{"menuItemId":"item_nb_salan","name":"Mirchi ka Salan","price":99,"qty":2,"isVeg":true}]'::jsonb, 1097.00, 0.00, 30.00, 56.35, 1183.35,
  null, 0.00, 0.00, 54.85, 5,
  'delivered', 'counter_cash', 'paid', null, null, '5b8c1d4e7f2a9306c1d5b8e4f7a29312', now() - interval '28920 minutes'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  customer_name = EXCLUDED.customer_name,
  customer_phone = EXCLUDED.customer_phone,
  delivery_address = EXCLUDED.delivery_address,
  order_type = EXCLUDED.order_type,
  table_number = EXCLUDED.table_number,
  items = EXCLUDED.items,
  subtotal = EXCLUDED.subtotal,
  delivery_fee = EXCLUDED.delivery_fee,
  packaging_fee = EXCLUDED.packaging_fee,
  gst_amount = EXCLUDED.gst_amount,
  grand_total = EXCLUDED.grand_total,
  coupon_code = EXCLUDED.coupon_code,
  discount_amount = EXCLUDED.discount_amount,
  loyalty_redeemed = EXCLUDED.loyalty_redeemed,
  loyalty_earned = EXCLUDED.loyalty_earned,
  customer_rating = EXCLUDED.customer_rating,
  status = EXCLUDED.status,
  payment_method = EXCLUDED.payment_method,
  payment_status = EXCLUDED.payment_status,
  upi_ref = EXCLUDED.upi_ref,
  ebill_sent_at = EXCLUDED.ebill_sent_at,
  public_bill_token = EXCLUDED.public_bill_token,
  created_at = EXCLUDED.created_at;

-- 7. CUSTOMER FEEDBACK (12 rows: 4 per restaurant mixing 5-star praise & private 2-3 star notes)
INSERT INTO public.customer_feedback (
  id, restaurant_id, order_id, customer_name, customer_phone, rating, comment, created_at
) VALUES (
  'fb_sr_1', 'rest_spice_route', 'ORD-1104', 'Sneha Reddy', '9876500004', 5, 'Butter chicken and garlic naan arrived piping hot in 25 minutes. Way better than ordering on apps!', now() - interval '1 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  order_id = EXCLUDED.order_id,
  customer_name = EXCLUDED.customer_name,
  customer_phone = EXCLUDED.customer_phone,
  rating = EXCLUDED.rating,
  comment = EXCLUDED.comment,
  created_at = EXCLUDED.created_at;
INSERT INTO public.customer_feedback (
  id, restaurant_id, order_id, customer_name, customer_phone, rating, comment, created_at
) VALUES (
  'fb_sr_2', 'rest_spice_route', 'ORD-1105', 'Vikram Menon', '9876500005', 3, 'Dal Makhani was super creamy, though gulab jamun syrup leaked slightly in the delivery bag.', now() - interval '2 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  order_id = EXCLUDED.order_id,
  customer_name = EXCLUDED.customer_name,
  customer_phone = EXCLUDED.customer_phone,
  rating = EXCLUDED.rating,
  comment = EXCLUDED.comment,
  created_at = EXCLUDED.created_at;
INSERT INTO public.customer_feedback (
  id, restaurant_id, order_id, customer_name, customer_phone, rating, comment, created_at
) VALUES (
  'fb_sr_3', 'rest_spice_route', 'ORD-1106', 'Ananya Sharma', '9876500006', 5, 'Loved the Malai Chaap and easy UPI payment right on the table QR.', now() - interval '3 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  order_id = EXCLUDED.order_id,
  customer_name = EXCLUDED.customer_name,
  customer_phone = EXCLUDED.customer_phone,
  rating = EXCLUDED.rating,
  comment = EXCLUDED.comment,
  created_at = EXCLUDED.created_at;
INSERT INTO public.customer_feedback (
  id, restaurant_id, order_id, customer_name, customer_phone, rating, comment, created_at
) VALUES (
  'fb_sr_4', 'rest_spice_route', 'ORD-1107', 'Karthik Iyer', '9876500007', 5, 'Instant WhatsApp e-Bill with GSTIN saved us time for our office dinner reimbursement.', now() - interval '4 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  order_id = EXCLUDED.order_id,
  customer_name = EXCLUDED.customer_name,
  customer_phone = EXCLUDED.customer_phone,
  rating = EXCLUDED.rating,
  comment = EXCLUDED.comment,
  created_at = EXCLUDED.created_at;
INSERT INTO public.customer_feedback (
  id, restaurant_id, order_id, customer_name, customer_phone, rating, comment, created_at
) VALUES (
  'fb_bc_1', 'rest_brew_crumb', 'ORD-2104', 'Kabir Bhatia', '9876500015', 5, 'Crispy Paneer Burger and Peri Peri Fries were still crunchy on delivery. Huge fan!', now() - interval '1 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  order_id = EXCLUDED.order_id,
  customer_name = EXCLUDED.customer_name,
  customer_phone = EXCLUDED.customer_phone,
  rating = EXCLUDED.rating,
  comment = EXCLUDED.comment,
  created_at = EXCLUDED.created_at;
INSERT INTO public.customer_feedback (
  id, restaurant_id, order_id, customer_name, customer_phone, rating, comment, created_at
) VALUES (
  'fb_bc_2', 'rest_brew_crumb', 'ORD-2105', 'Tanvi Deshpande', '9876500016', 5, 'Best Hazelnut Latte in Bandra. Ordering straight from the table QR was effortless.', now() - interval '2 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  order_id = EXCLUDED.order_id,
  customer_name = EXCLUDED.customer_name,
  customer_phone = EXCLUDED.customer_phone,
  rating = EXCLUDED.rating,
  comment = EXCLUDED.comment,
  created_at = EXCLUDED.created_at;
INSERT INTO public.customer_feedback (
  id, restaurant_id, order_id, customer_name, customer_phone, rating, comment, created_at
) VALUES (
  'fb_bc_3', 'rest_brew_crumb', 'ORD-2106', 'Aditya Joshi', '9876500017', 3, 'Great Arrabbiata flavour, please pack extra chilli flakes and tissues for pickup orders.', now() - interval '3 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  order_id = EXCLUDED.order_id,
  customer_name = EXCLUDED.customer_name,
  customer_phone = EXCLUDED.customer_phone,
  rating = EXCLUDED.rating,
  comment = EXCLUDED.comment,
  created_at = EXCLUDED.created_at;
INSERT INTO public.customer_feedback (
  id, restaurant_id, order_id, customer_name, customer_phone, rating, comment, created_at
) VALUES (
  'fb_bc_4', 'rest_brew_crumb', 'ORD-2107', 'Pooja Sethi', '9876500018', 5, 'Warm brownie with vanilla scoop + BREW15 coupon made our Friday evening!', now() - interval '4 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  order_id = EXCLUDED.order_id,
  customer_name = EXCLUDED.customer_name,
  customer_phone = EXCLUDED.customer_phone,
  rating = EXCLUDED.rating,
  comment = EXCLUDED.comment,
  created_at = EXCLUDED.created_at;
INSERT INTO public.customer_feedback (
  id, restaurant_id, order_id, customer_name, customer_phone, rating, comment, created_at
) VALUES (
  'fb_nb_1', 'rest_nizams_biryani', 'ORD-3104', 'Prashanth Reddy', '9876500006', 5, 'Authentic kachchi dum aroma! Chicken Fry Piece Biryani reminded me of Old City weddings.', now() - interval '1 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  order_id = EXCLUDED.order_id,
  customer_name = EXCLUDED.customer_name,
  customer_phone = EXCLUDED.customer_phone,
  rating = EXCLUDED.rating,
  comment = EXCLUDED.comment,
  created_at = EXCLUDED.created_at;
INSERT INTO public.customer_feedback (
  id, restaurant_id, order_id, customer_name, customer_phone, rating, comment, created_at
) VALUES (
  'fb_nb_2', 'rest_nizams_biryani', 'ORD-3105', 'Harsha Vardhan', '9876500007', 5, 'Ordered Subz Zafrani Biryani and Paneer 65 for our team lunch—super fast table service.', now() - interval '2 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  order_id = EXCLUDED.order_id,
  customer_name = EXCLUDED.customer_name,
  customer_phone = EXCLUDED.customer_phone,
  rating = EXCLUDED.rating,
  comment = EXCLUDED.comment,
  created_at = EXCLUDED.created_at;
INSERT INTO public.customer_feedback (
  id, restaurant_id, order_id, customer_name, customer_phone, rating, comment, created_at
) VALUES (
  'fb_nb_3', 'rest_nizams_biryani', 'ORD-3106', 'Nadia Mirza', '9876500008', 2, 'The handi biryani tasted wonderful, but extra raita cup was missing from our family pack.', now() - interval '3 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  order_id = EXCLUDED.order_id,
  customer_name = EXCLUDED.customer_name,
  customer_phone = EXCLUDED.customer_phone,
  rating = EXCLUDED.rating,
  comment = EXCLUDED.comment,
  created_at = EXCLUDED.created_at;
INSERT INTO public.customer_feedback (
  id, restaurant_id, order_id, customer_name, customer_phone, rating, comment, created_at
) VALUES (
  'fb_nb_4', 'rest_nizams_biryani', 'ORD-3107', 'Naveen Kumar', '9876500009', 5, 'Zero commission ordering with instant UPI receipt and Shahi Tukda to finish—10/10!', now() - interval '4 days'
)
ON CONFLICT (id) DO UPDATE SET
  restaurant_id = EXCLUDED.restaurant_id,
  order_id = EXCLUDED.order_id,
  customer_name = EXCLUDED.customer_name,
  customer_phone = EXCLUDED.customer_phone,
  rating = EXCLUDED.rating,
  comment = EXCLUDED.comment,
  created_at = EXCLUDED.created_at;

-- ─────────────────────────────────────────────────────────────────────
-- Module #10: Smart Dynamic Menu metadata (dietary_tags, allergens, spice_level) + 6 Combos
-- ─────────────────────────────────────────────────────────────────────
UPDATE public.menu_items SET dietary_tags = ARRAY['veg','jain','gluten_free']::text[], allergens = ARRAY['dairy']::text[], spice_level = 'medium' WHERE id = 'item_sr_paneer_tikka';
UPDATE public.menu_items SET dietary_tags = ARRAY['veg']::text[], allergens = ARRAY['dairy','nuts','soy']::text[], spice_level = 'mild' WHERE id = 'item_sr_malai_chaap';
UPDATE public.menu_items SET dietary_tags = ARRAY['non_veg','gluten_free']::text[], allergens = ARRAY['dairy']::text[], spice_level = 'medium' WHERE id = 'item_sr_chicken_tikka';
UPDATE public.menu_items SET dietary_tags = ARRAY['veg','jain','gluten_free']::text[], allergens = ARRAY['dairy','nuts']::text[], spice_level = 'mild' WHERE id = 'item_sr_paneer_bm';
UPDATE public.menu_items SET dietary_tags = ARRAY['non_veg','gluten_free']::text[], allergens = ARRAY['dairy','nuts']::text[], spice_level = 'mild' WHERE id = 'item_sr_butter_chicken';
UPDATE public.menu_items SET dietary_tags = ARRAY['veg','gluten_free']::text[], allergens = ARRAY['dairy']::text[], spice_level = 'spicy' WHERE id = 'item_sr_kadhai_paneer';
UPDATE public.menu_items SET dietary_tags = ARRAY['veg','jain','gluten_free']::text[], allergens = ARRAY['dairy']::text[], spice_level = 'mild' WHERE id = 'item_sr_dal_makhani';
UPDATE public.menu_items SET dietary_tags = ARRAY['veg','jain','gluten_free']::text[], allergens = ARRAY['dairy']::text[], spice_level = 'none' WHERE id = 'item_sr_jeera_rice';
UPDATE public.menu_items SET dietary_tags = ARRAY['veg']::text[], allergens = ARRAY['gluten','dairy']::text[], spice_level = 'none' WHERE id = 'item_sr_butter_naan';
UPDATE public.menu_items SET dietary_tags = ARRAY['veg']::text[], allergens = ARRAY['gluten','dairy']::text[], spice_level = 'none' WHERE id = 'item_sr_garlic_naan';
UPDATE public.menu_items SET dietary_tags = ARRAY['veg','vegan','jain']::text[], allergens = ARRAY['gluten']::text[], spice_level = 'none' WHERE id = 'item_sr_tandoori_roti';
UPDATE public.menu_items SET dietary_tags = ARRAY['veg','jain']::text[], allergens = ARRAY['gluten','dairy']::text[], spice_level = 'none' WHERE id = 'item_sr_laccha_paratha';
UPDATE public.menu_items SET dietary_tags = ARRAY['veg','jain','gluten_free']::text[], allergens = ARRAY['dairy','nuts']::text[], spice_level = 'none' WHERE id = 'item_sr_mango_lassi';
UPDATE public.menu_items SET dietary_tags = ARRAY['veg','jain','gluten_free']::text[], allergens = ARRAY['dairy']::text[], spice_level = 'mild' WHERE id = 'item_sr_masala_chaas';
UPDATE public.menu_items SET dietary_tags = ARRAY['veg','jain']::text[], allergens = ARRAY['dairy','gluten','nuts']::text[], spice_level = 'none' WHERE id = 'item_sr_gulab_jamun';
UPDATE public.menu_items SET dietary_tags = ARRAY['veg','jain','gluten_free']::text[], allergens = ARRAY['dairy','nuts']::text[], spice_level = 'none' WHERE id = 'item_sr_rasmalai';

UPDATE public.menu_items SET dietary_tags = ARRAY['veg','gluten_free']::text[], allergens = ARRAY['dairy']::text[], spice_level = 'none' WHERE id = 'item_bc_cappuccino';
UPDATE public.menu_items SET dietary_tags = ARRAY['veg','gluten_free']::text[], allergens = ARRAY['dairy','nuts']::text[], spice_level = 'none' WHERE id = 'item_bc_hazelnut_latte';
UPDATE public.menu_items SET dietary_tags = ARRAY['veg','vegan','gluten_free']::text[], allergens = ARRAY[]::text[], spice_level = 'none' WHERE id = 'item_bc_espresso_tonic';
UPDATE public.menu_items SET dietary_tags = ARRAY['veg','vegan','jain','gluten_free']::text[], allergens = ARRAY[]::text[], spice_level = 'none' WHERE id = 'item_bc_iced_americano';
UPDATE public.menu_items SET dietary_tags = ARRAY['veg','gluten_free']::text[], allergens = ARRAY['dairy']::text[], spice_level = 'none' WHERE id = 'item_bc_cold_coffee';
UPDATE public.menu_items SET dietary_tags = ARRAY['veg']::text[], allergens = ARRAY['dairy','gluten','soy']::text[], spice_level = 'none' WHERE id = 'item_bc_choco_shake';
UPDATE public.menu_items SET dietary_tags = ARRAY['veg']::text[], allergens = ARRAY['gluten','dairy']::text[], spice_level = 'medium' WHERE id = 'item_bc_bombay_sandwich';
UPDATE public.menu_items SET dietary_tags = ARRAY['veg']::text[], allergens = ARRAY['gluten','dairy','sesame']::text[], spice_level = 'medium' WHERE id = 'item_bc_paneer_burger';
UPDATE public.menu_items SET dietary_tags = ARRAY['veg']::text[], allergens = ARRAY['gluten','dairy']::text[], spice_level = 'mild' WHERE id = 'item_bc_alfredo';
UPDATE public.menu_items SET dietary_tags = ARRAY['veg','vegan']::text[], allergens = ARRAY['gluten']::text[], spice_level = 'spicy' WHERE id = 'item_bc_arrabbiata';
UPDATE public.menu_items SET dietary_tags = ARRAY['veg']::text[], allergens = ARRAY['gluten','dairy']::text[], spice_level = 'mild' WHERE id = 'item_bc_garlic_bread';
UPDATE public.menu_items SET dietary_tags = ARRAY['veg','vegan','gluten_free']::text[], allergens = ARRAY[]::text[], spice_level = 'spicy' WHERE id = 'item_bc_peri_fries';
UPDATE public.menu_items SET dietary_tags = ARRAY['veg']::text[], allergens = ARRAY['gluten','dairy']::text[], spice_level = 'none' WHERE id = 'item_bc_croissant';
UPDATE public.menu_items SET dietary_tags = ARRAY['veg']::text[], allergens = ARRAY['gluten','dairy','nuts']::text[], spice_level = 'none' WHERE id = 'item_bc_brownie';
UPDATE public.menu_items SET dietary_tags = ARRAY['veg']::text[], allergens = ARRAY['gluten','dairy','soy']::text[], spice_level = 'none' WHERE id = 'item_bc_biscoff_cheesecake';

UPDATE public.menu_items SET dietary_tags = ARRAY['non_veg','gluten_free']::text[], allergens = ARRAY['dairy']::text[], spice_level = 'medium' WHERE id = 'item_nb_chicken_dum';
UPDATE public.menu_items SET dietary_tags = ARRAY['non_veg','gluten_free']::text[], allergens = ARRAY['dairy']::text[], spice_level = 'medium' WHERE id = 'item_nb_mutton_dum';
UPDATE public.menu_items SET dietary_tags = ARRAY['veg','gluten_free']::text[], allergens = ARRAY['dairy']::text[], spice_level = 'medium' WHERE id = 'item_nb_subz_dum';
UPDATE public.menu_items SET dietary_tags = ARRAY['egg','gluten_free']::text[], allergens = ARRAY['egg','dairy']::text[], spice_level = 'medium' WHERE id = 'item_nb_egg_dum';
UPDATE public.menu_items SET dietary_tags = ARRAY['non_veg','gluten_free']::text[], allergens = ARRAY['dairy']::text[], spice_level = 'spicy' WHERE id = 'item_nb_fry_piece';
UPDATE public.menu_items SET dietary_tags = ARRAY['veg','gluten_free']::text[], allergens = ARRAY['dairy']::text[], spice_level = 'medium' WHERE id = 'item_nb_paneer_biryani';
UPDATE public.menu_items SET dietary_tags = ARRAY['non_veg','gluten_free']::text[], allergens = ARRAY['dairy']::text[], spice_level = 'medium' WHERE id = 'item_nb_chicken_handi';
UPDATE public.menu_items SET dietary_tags = ARRAY['veg','gluten_free']::text[], allergens = ARRAY['dairy']::text[], spice_level = 'medium' WHERE id = 'item_nb_veg_handi';
UPDATE public.menu_items SET dietary_tags = ARRAY['non_veg']::text[], allergens = ARRAY['egg','dairy','gluten']::text[], spice_level = 'spicy' WHERE id = 'item_nb_chicken_65';
UPDATE public.menu_items SET dietary_tags = ARRAY['non_veg']::text[], allergens = ARRAY['nuts','dairy','gluten']::text[], spice_level = 'medium' WHERE id = 'item_nb_galouti';
UPDATE public.menu_items SET dietary_tags = ARRAY['veg']::text[], allergens = ARRAY['dairy','gluten']::text[], spice_level = 'spicy' WHERE id = 'item_nb_paneer_65';
UPDATE public.menu_items SET dietary_tags = ARRAY['veg','vegan','gluten_free']::text[], allergens = ARRAY['nuts','sesame']::text[], spice_level = 'medium' WHERE id = 'item_nb_salan';
UPDATE public.menu_items SET dietary_tags = ARRAY['veg','jain','gluten_free']::text[], allergens = ARRAY['dairy']::text[], spice_level = 'none' WHERE id = 'item_nb_raita';
UPDATE public.menu_items SET dietary_tags = ARRAY['egg','gluten_free']::text[], allergens = ARRAY['egg']::text[], spice_level = 'medium' WHERE id = 'item_nb_masala_eggs';
UPDATE public.menu_items SET dietary_tags = ARRAY['veg','jain','gluten_free']::text[], allergens = ARRAY['dairy','nuts']::text[], spice_level = 'none' WHERE id = 'item_nb_rose_lassi';
UPDATE public.menu_items SET dietary_tags = ARRAY['veg']::text[], allergens = ARRAY['dairy','gluten','nuts']::text[], spice_level = 'none' WHERE id = 'item_nb_shahi_tukda';
UPDATE public.menu_items SET dietary_tags = ARRAY['veg']::text[], allergens = ARRAY['dairy','gluten','nuts']::text[], spice_level = 'none' WHERE id = 'item_nb_double_meetha';

INSERT INTO public.menu_items (
  id, restaurant_id, category_id, name, description, price, compare_at_price, image_url,
  is_veg, in_stock, is_combo, dietary_tags, allergens, spice_level, combo_items, variants, addons, created_at
) VALUES
(
  'item_sr_combo_paneer_thali', 'rest_spice_route', 'cat_sr_curries',
  'Royal Paneer Thali Combo',
  'Complete vegetarian feast pairing Paneer Butter Masala with Garlic Naan and chilled Kesar Mango Lassi.',
  399.00, 493.00, 'https://images.unsplash.com/photo-1631452180519-c014fe946bc7?auto=format&fit=crop&w=800&q=80',
  true, true, true, ARRAY['veg']::text[], ARRAY['dairy','gluten','nuts']::text[], 'mild',
  '[{"menuItemId":"item_sr_paneer_bm","name":"Paneer Butter Masala","quantity":1},{"menuItemId":"item_sr_garlic_naan","name":"Garlic Butter Naan","quantity":1},{"menuItemId":"item_sr_mango_lassi","name":"Kesar Mango Lassi","quantity":1}]'::jsonb,
  '[]'::jsonb, '[]'::jsonb, now() - interval '20 days'
),
(
  'item_sr_combo_tandoori_duo', 'rest_spice_route', 'cat_sr_starters',
  'Tandoori Dinner For Two',
  'Smoky Chicken Tikka paired with creamy Butter Chicken and 2 Tandoori Rotis — ideal for sharing.',
  599.00, 750.00, 'https://images.unsplash.com/photo-1603894584373-5ac82b2ae398?auto=format&fit=crop&w=800&q=80',
  false, true, true, ARRAY['non_veg']::text[], ARRAY['dairy','gluten','nuts']::text[], 'medium',
  '[{"menuItemId":"item_sr_chicken_tikka","name":"Chicken Tikka","quantity":1},{"menuItemId":"item_sr_butter_chicken","name":"Butter Chicken","quantity":1},{"menuItemId":"item_sr_tandoori_roti","name":"Tandoori Roti","quantity":2}]'::jsonb,
  '[]'::jsonb, '[]'::jsonb, now() - interval '20 days'
),
(
  'item_bc_combo_morning', 'rest_brew_crumb', 'cat_bc_hot_coffee',
  'Morning Brew & Bake Combo',
  'Double-shot Classic Cappuccino with a warm flaky French Butter Croissant at café-bundle savings.',
  299.00, 360.00, 'https://images.unsplash.com/photo-1572442388796-11668a67e53d?auto=format&fit=crop&w=800&q=80',
  true, true, true, ARRAY['veg']::text[], ARRAY['dairy','gluten']::text[], 'none',
  '[{"menuItemId":"item_bc_cappuccino","name":"Classic Cappuccino","quantity":1},{"menuItemId":"item_bc_croissant","name":"Butter Croissant","quantity":1}]'::jsonb,
  '[]'::jsonb, '[]'::jsonb, now() - interval '20 days'
),
(
  'item_bc_combo_pasta_duo', 'rest_brew_crumb', 'cat_bc_pasta',
  'Italian Cafe Lunch Combo',
  'Fiery Penne Arrabbiata paired with crispy Peri-Peri Fries and a chilled Iced Americano.',
  449.00, 545.00, 'https://images.unsplash.com/photo-1621996346565-e3dbc646d9a9?auto=format&fit=crop&w=800&q=80',
  true, true, true, ARRAY['veg','vegan']::text[], ARRAY['gluten']::text[], 'spicy',
  '[{"menuItemId":"item_bc_arrabbiata","name":"Penne Arrabbiata","quantity":1},{"menuItemId":"item_bc_peri_fries","name":"Peri-Peri Fries","quantity":1},{"menuItemId":"item_bc_iced_americano","name":"Iced Americano","quantity":1}]'::jsonb,
  '[]'::jsonb, '[]'::jsonb, now() - interval '20 days'
),
(
  'item_nb_combo_meal_box', 'rest_nizams_biryani', 'cat_nb_dum',
  'Nizam Solo Biryani Box',
  'Single-serve Hyderabadi Chicken Dum Biryani with Mirchi Ka Salan, Burhani Raita, and Rose Lassi.',
  399.00, 495.00, 'https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?auto=format&fit=crop&w=800&q=80',
  false, true, true, ARRAY['non_veg','gluten_free']::text[], ARRAY['dairy','nuts','sesame']::text[], 'medium',
  '[{"menuItemId":"item_nb_chicken_dum","name":"Chicken Dum Biryani","quantity":1},{"menuItemId":"item_nb_salan","name":"Mirchi Ka Salan","quantity":1},{"menuItemId":"item_nb_raita","name":"Burhani Raita","quantity":1},{"menuItemId":"item_nb_rose_lassi","name":"Rose Lassi","quantity":1}]'::jsonb,
  '[]'::jsonb, '[]'::jsonb, now() - interval '20 days'
),
(
  'item_nb_combo_family_handi', 'rest_nizams_biryani', 'cat_nb_handi',
  'Royal Family Handi Feast',
  'Sealed Chicken Handi Biryani served with crispy Chicken 65 and warm Shahi Tukda for the table.',
  999.00, 1215.00, 'https://images.unsplash.com/photo-1633945274405-b6c8069047b0?auto=format&fit=crop&w=800&q=80',
  false, true, true, ARRAY['non_veg']::text[], ARRAY['dairy','gluten','nuts','egg']::text[], 'spicy',
  '[{"menuItemId":"item_nb_chicken_handi","name":"Chicken Handi Biryani","quantity":1},{"menuItemId":"item_nb_chicken_65","name":"Chicken 65","quantity":1},{"menuItemId":"item_nb_shahi_tukda","name":"Shahi Tukda","quantity":2}]'::jsonb,
  '[]'::jsonb, '[]'::jsonb, now() - interval '20 days'
)
ON CONFLICT (id) DO UPDATE SET
  price = EXCLUDED.price,
  compare_at_price = EXCLUDED.compare_at_price,
  is_combo = EXCLUDED.is_combo,
  dietary_tags = EXCLUDED.dietary_tags,
  allergens = EXCLUDED.allergens,
  spice_level = EXCLUDED.spice_level,
  combo_items = EXCLUDED.combo_items;

-- ─────────────────────────────────────────────────────────────────────
-- Module #12: Live Order Tracking & Rider GPS Map Demo Seed Data
-- ─────────────────────────────────────────────────────────────────────
UPDATE public.restaurants SET latitude = 12.971891, longitude = 77.641154 WHERE id = 'rest_spice_route';
UPDATE public.restaurants SET latitude = 19.054420, longitude = 72.828640 WHERE id = 'rest_brew_crumb';
UPDATE public.restaurants SET latitude = 17.412627, longitude = 78.448236 WHERE id = 'rest_nizams_biryani';

INSERT INTO public.orders (
  id, restaurant_id, customer_name, customer_phone, delivery_address, delivery_landmark, delivery_pincode,
  order_type, items, subtotal, delivery_fee, packaging_fee, gst_amount, grand_total,
  status, payment_method, payment_status, upi_ref, public_bill_token,
  rider_name, rider_phone, rider_lat, rider_lng, rider_heading, rider_location_updated_at,
  delivery_lat, delivery_lng, eta_minutes, tracking_events, created_at
) VALUES
(
  'ORD-1199', 'rest_spice_route', 'Ananya Rao', '9876501199',
  '18, 4th Cross, Domlur Layout, Bengaluru 560071', 'Near Domlur Flyover Park', '560071',
  'delivery',
  '[{"menuItemId":"item_sr_paneer_tikka","name":"Paneer Tikka","price":265,"qty":1,"isVeg":true},{"menuItemId":"item_sr_garlic_naan","name":"Garlic Butter Naan","price":69,"qty":2,"isVeg":true}]'::jsonb,
  403.00, 40.00, 25.00, 23.40, 491.40,
  'out_for_delivery', 'upi_qr', 'paid', '774102', 'a1b2c3d4e5f60718293a4b5c6d7e8f91',
  'Rohan Verma', '9820112233', 12.965277, 77.639895, 190.75, now() - interval '1 minute',
  12.959172, 77.638732, 4,
  '[{"status":"pending","label":"Pending","timestamp":"2026-12-31T06:00:00Z"},{"status":"out_for_delivery","label":"Out for Delivery","timestamp":"2026-12-31T06:20:00Z","note":"Assigned to Rohan Verma"}]'::jsonb,
  now() - interval '28 minutes'
),
(
  'ORD-2199', 'rest_brew_crumb', 'Meher Kapoor', '9876502199',
  '204 Sea Breeze, Pali Hill, Bandra West, Mumbai 400050', 'Opposite Pali Naka', '400050',
  'delivery',
  '[{"menuItemId":"item_bc_paneer_burger","name":"Crispy Paneer Burger","price":235,"qty":1,"isVeg":true},{"menuItemId":"item_bc_iced_latte","name":"Iced Caramel Latte","price":215,"qty":1,"isVeg":true}]'::jsonb,
  450.00, 0.00, 20.00, 23.50, 493.50,
  'out_for_delivery', 'upi_qr', 'paid', '883219', 'b2c3d4e5f60718293a4b5c6d7e8f9202',
  'Imran Shaikh', '9820445566', 19.059885, 72.826823, 342.50, now() - interval '1 minute',
  19.066840, 72.824510, 3,
  '[{"status":"pending","label":"Pending","timestamp":"2026-12-31T06:05:00Z"},{"status":"out_for_delivery","label":"Out for Delivery","timestamp":"2026-12-31T06:22:00Z","note":"Assigned to Imran Shaikh"}]'::jsonb,
  now() - interval '22 minutes'
),
(
  'ORD-3199', 'rest_nizams_biryani', 'Siddharth Nair', '9876503199',
  '12B Crest Villas, Road 36, Jubilee Hills, Hyderabad 500033', 'Near Jubilee Checkpost', '500033',
  'delivery',
  '[{"menuItemId":"item_nb_chicken_dum","name":"Chicken Dum Biryani","price":349,"qty":2,"isVeg":false},{"menuItemId":"item_nb_salan","name":"Mirchi ka Salan","price":99,"qty":1,"isVeg":true}]'::jsonb,
  797.00, 0.00, 30.00, 41.35, 868.35,
  'out_for_delivery', 'upi_qr', 'paid', '991408', 'c3d4e5f60718293a4b5c6d7e8f930303',
  'Vikram Reddy', '9849077889', 17.424197, 78.423566, 296.20, now() - interval '1 minute',
  17.431910, 78.407120, 5,
  '[{"status":"pending","label":"Pending","timestamp":"2026-12-31T05:55:00Z"},{"status":"out_for_delivery","label":"Out for Delivery","timestamp":"2026-12-31T06:18:00Z","note":"Assigned to Vikram Reddy"}]'::jsonb,
  now() - interval '34 minutes'
)
ON CONFLICT (id) DO UPDATE SET
  rider_name = EXCLUDED.rider_name,
  rider_phone = EXCLUDED.rider_phone,
  rider_lat = EXCLUDED.rider_lat,
  rider_lng = EXCLUDED.rider_lng,
  rider_heading = EXCLUDED.rider_heading,
  rider_location_updated_at = EXCLUDED.rider_location_updated_at,
  delivery_lat = EXCLUDED.delivery_lat,
  delivery_lng = EXCLUDED.delivery_lng,
  eta_minutes = EXCLUDED.eta_minutes,
  tracking_events = EXCLUDED.tracking_events;

-- Module #13: Multi-Mode Payments & Table Bill-Splitting demo seeds
UPDATE public.restaurants
SET
  payment_modes = '{"upi_qr": true, "pay_at_counter": true, "card": true, "cod": true}'::jsonb,
  allow_bill_split = true,
  max_bill_splits = 8,
  payment_gateway_provider = 'demo_card'
WHERE id IN ('rest_spice_route', 'rest_brew_crumb', 'rest_nizams_biryani');

INSERT INTO public.orders (
  id, restaurant_id, customer_name, customer_phone, order_type, table_number, pickup_code,
  items, subtotal, delivery_fee, packaging_fee, gst_amount, grand_total,
  status, payment_method, payment_status, public_bill_token, created_at
) VALUES
(
  'ORD-1205', 'rest_spice_route', 'Table T4 Group', '9876501205', 'dine_in', 'T4', '',
  '[{"menuItemId":"item_sr_paneer","name":"Paneer Butter Masala","price":320,"qty":2,"isVeg":true},{"menuItemId":"item_sr_butter_chicken","name":"Butter Chicken","price":380,"qty":1,"isVeg":false},{"menuItemId":"item_sr_naan","name":"Butter Naan","price":60,"qty":3,"isVeg":true}]'::jsonb,
  1200.00, 0.00, 0.00, 60.00, 1260.00,
  'ready', 'upi_qr', 'pending_verification', 'd4e5f60718293a4b5c6d7e8f94040404', now() - interval '42 minutes'
),
(
  'ORD-2205', 'rest_brew_crumb', 'Neha Kulkarni', '9820102205', 'pickup', null, 'PK-2205',
  '[{"menuItemId":"item_bc_spanish_latte","name":"Spanish Iced Latte","price":240,"qty":2,"isVeg":true},{"menuItemId":"item_bc_avo_toast","name":"Sourdough Avocado Toast","price":300,"qty":1,"isVeg":true}]'::jsonb,
  780.00, 0.00, 20.00, 40.00, 840.00,
  'delivered', 'counter_cash', 'paid', 'e5f60718293a4b5c6d7e8f9505050505', now() - interval '58 minutes'
)
ON CONFLICT (id) DO UPDATE SET
  payment_status = EXCLUDED.payment_status,
  grand_total = EXCLUDED.grand_total;

INSERT INTO public.order_payment_splits (
  id, order_id, restaurant_id, split_mode, label, payment_method, amount,
  assigned_items, status, transaction_ref, paid_at, created_at
) VALUES
  ('split_1205_1', 'ORD-1205', 'rest_spice_route', 'equal', 'Guest 1', 'upi_qr', 420.00, '[]'::jsonb, 'paid', 'UTR120501', now() - interval '12 minutes', now() - interval '40 minutes'),
  ('split_1205_2', 'ORD-1205', 'rest_spice_route', 'equal', 'Guest 2', 'card', 420.00, '[]'::jsonb, 'paid', 'CARD120502', now() - interval '8 minutes', now() - interval '40 minutes'),
  ('split_1205_3', 'ORD-1205', 'rest_spice_route', 'equal', 'Guest 3', 'upi_qr', 420.00, '[]'::jsonb, 'pending', '', null, now() - interval '40 minutes'),
  ('split_2205_1', 'ORD-2205', 'rest_brew_crumb', 'mixed_tender', 'Cash Tender', 'cash', 500.00, '[]'::jsonb, 'paid', 'CASH-POS-2205', now() - interval '55 minutes', now() - interval '58 minutes'),
  ('split_2205_2', 'ORD-2205', 'rest_brew_crumb', 'mixed_tender', 'UPI Share', 'upi_qr', 340.00, '[]'::jsonb, 'paid', 'UPI220599', now() - interval '54 minutes', now() - interval '58 minutes')
ON CONFLICT (id) DO UPDATE SET
  status = EXCLUDED.status,
  amount = EXCLUDED.amount,
  transaction_ref = EXCLUDED.transaction_ref,
  paid_at = EXCLUDED.paid_at;

INSERT INTO public.customer_saved_addresses (
  id, restaurant_id, customer_phone, label, address_line, landmark, pincode, is_default
) VALUES
  ('addr_sr_home_1', 'rest_spice_route', '9876500001', 'Home', '42, Palm Grove Residency, 100 Feet Road, Indiranagar, Bengaluru', 'Near CMH Metro Gate 2', '560038', true),
  ('addr_sr_work_1', 'rest_spice_route', '9876500001', 'Work', 'WeWork Galaxy, 43 Residency Road, Shanthala Nagar, Bengaluru', 'Opposite Bishop Cotton Boys School', '560025', false),
  ('addr_bc_home_1', 'rest_brew_crumb', '9876500001', 'Home', '12B Seafront Apartments, Carter Road, Bandra West, Mumbai', 'Near Jogger Park Entrance', '400050', true),
  ('addr_bc_work_1', 'rest_brew_crumb', '9876500001', 'Work', 'Tower 4, One BKC, G Block, Bandra Kurla Complex, Mumbai', 'Beside Trident Hotel', '400051', false),
  ('addr_nb_home_1', 'rest_nizams_biryani', '9876500001', 'Home', 'Plot 88, Road No. 10, Banjara Hills, Hyderabad', 'Behind GVK One Mall', '500034', true),
  ('addr_nb_work_1', 'rest_nizams_biryani', '9876500001', 'Work', 'Cyber Towers Phase 2, HITEC City, Madhapur, Hyderabad', 'Near Shilparamam Craft Village', '500081', false)
ON CONFLICT (id) DO UPDATE SET
  address_line = EXCLUDED.address_line,
  landmark = EXCLUDED.landmark,
  pincode = EXCLUDED.pincode,
  is_default = EXCLUDED.is_default;

INSERT INTO public.customer_favorites (
  id, restaurant_id, customer_phone, menu_item_id
) VALUES
  ('fav_sr_1', 'rest_spice_route', '9876500001', 'item_sr_paneer_tikka'),
  ('fav_sr_2', 'rest_spice_route', '9876500001', 'item_sr_paneer_bm'),
  ('fav_sr_3', 'rest_spice_route', '9876500001', 'item_sr_garlic_naan'),
  ('fav_sr_4', 'rest_spice_route', '9876500001', 'item_sr_mango_lassi'),
  ('fav_bc_1', 'rest_brew_crumb', '9876500001', 'item_bc_cappuccino'),
  ('fav_bc_2', 'rest_brew_crumb', '9876500001', 'item_bc_croissant'),
  ('fav_bc_3', 'rest_brew_crumb', '9876500001', 'item_bc_cold_coffee'),
  ('fav_bc_4', 'rest_brew_crumb', '9876500001', 'item_bc_biscoff_cheesecake'),
  ('fav_nb_1', 'rest_nizams_biryani', '9876500001', 'item_nb_chicken_dum'),
  ('fav_nb_2', 'rest_nizams_biryani', '9876500001', 'item_nb_salan'),
  ('fav_nb_3', 'rest_nizams_biryani', '9876500001', 'item_nb_shahi_tukda')
ON CONFLICT (restaurant_id, customer_phone, menu_item_id) DO NOTHING;

INSERT INTO public.loyalty_transactions (
  id, restaurant_id, customer_phone, order_id, tx_type, amount, balance_after, note, created_at
) VALUES
  ('ltx_sr_1', 'rest_spice_route', '9876500001', null, 'cashback_earn', 42.50, 42.50, '5% cashback on ORD-1292', now() - interval '12 days'),
  ('ltx_sr_2', 'rest_spice_route', '9876500001', null, 'cashback_earn', 53.00, 95.50, '5% cashback on ORD-1291', now() - interval '6 days'),
  ('ltx_sr_3', 'rest_spice_route', '9876500001', null, 'referral_referrer_bonus', 50.00, 145.50, 'Referral bonus (SPICE-0001)', now() - interval '3 days'),
  ('ltx_bc_1', 'rest_brew_crumb', '9876500001', null, 'cashback_earn', 34.00, 34.00, '5% cashback on ORD-2292', now() - interval '11 days'),
  ('ltx_bc_2', 'rest_brew_crumb', '9876500001', null, 'cashback_earn', 34.00, 68.00, '5% cashback on ORD-2291', now() - interval '5 days'),
  ('ltx_bc_3', 'rest_brew_crumb', '9876500001', null, 'referral_referrer_bonus', 50.00, 118.00, 'Referral bonus (BREWC-0001)', now() - interval '2 days'),
  ('ltx_nb_1', 'rest_nizams_biryani', '9876500001', null, 'cashback_earn', 38.00, 38.00, '5% cashback on ORD-3292', now() - interval '9 days'),
  ('ltx_nb_2', 'rest_nizams_biryani', '9876500001', null, 'cashback_earn', 44.00, 82.00, '5% cashback on ORD-3291', now() - interval '4 days'),
  ('ltx_nb_3', 'rest_nizams_biryani', '9876500001', null, 'referral_referrer_bonus', 50.00, 132.00, 'Referral bonus (NIZAM-0001)', now() - interval '1 day')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.customer_referrals (
  id, restaurant_id, referral_code, referrer_phone, referee_phone, order_id, referrer_credit, referee_credit, created_at
) VALUES
  ('ref_sr_1', 'rest_spice_route', 'SPICE-0001', '9876500001', '9876509101', null, 50.00, 50.00, now() - interval '3 days'),
  ('ref_bc_1', 'rest_brew_crumb', 'BREWC-0001', '9876500001', '9876509201', null, 50.00, 50.00, now() - interval '2 days'),
  ('ref_nb_1', 'rest_nizams_biryani', 'NIZAM-0001', '9876500001', '9876509301', null, 50.00, 50.00, now() - interval '1 day')
ON CONFLICT (restaurant_id, referee_phone) DO NOTHING;

-- Module #17: Private Feedback Shield settings & enriched feedback seed metadata
UPDATE public.restaurants
SET feedback_positive_threshold = 4,
    feedback_shield_enabled = true
WHERE id IN ('rest_spice_route', 'rest_brew_crumb', 'rest_nizams_biryani');

UPDATE public.customer_feedback SET tags = ARRAY['Delicious Food', 'Hot & Fresh', 'Fast Delivery'], routing_action = 'google_review', resolution_status = 'resolved', google_click_tracked = true WHERE id = 'fb_sr_1';
UPDATE public.customer_feedback SET tags = ARRAY['Packaging Issue'], routing_action = 'private_manager', resolution_status = 'open', manager_note = '', google_click_tracked = false WHERE id = 'fb_sr_2';
UPDATE public.customer_feedback SET tags = ARRAY['Delicious Food', 'Easy Ordering'], routing_action = 'google_review', resolution_status = 'resolved', google_click_tracked = false WHERE id = 'fb_sr_3';
UPDATE public.customer_feedback SET tags = ARRAY['Easy Ordering', 'Good Value'], routing_action = 'google_review', resolution_status = 'resolved', google_click_tracked = true WHERE id = 'fb_sr_4';
UPDATE public.customer_feedback SET tags = ARRAY['Delicious Food', 'Great Packaging'], routing_action = 'google_review', resolution_status = 'resolved', google_click_tracked = true WHERE id = 'fb_bc_1';
UPDATE public.customer_feedback SET tags = ARRAY['Delicious Food', 'Easy Ordering'], routing_action = 'google_review', resolution_status = 'resolved', google_click_tracked = false WHERE id = 'fb_bc_2';
UPDATE public.customer_feedback SET tags = ARRAY['Packaging Issue', 'Missing Item'], routing_action = 'private_manager', resolution_status = 'acknowledged', manager_note = 'Noted with pickup counter team to double-check condiment sachets.', google_click_tracked = false WHERE id = 'fb_bc_3';
UPDATE public.customer_feedback SET tags = ARRAY['Delicious Food', 'Good Value'], routing_action = 'google_review', resolution_status = 'resolved', google_click_tracked = true WHERE id = 'fb_bc_4';
UPDATE public.customer_feedback SET tags = ARRAY['Delicious Food', 'Hot & Fresh'], routing_action = 'google_review', resolution_status = 'resolved', google_click_tracked = true WHERE id = 'fb_nb_1';
UPDATE public.customer_feedback SET tags = ARRAY['Friendly Staff', 'Fast Delivery'], routing_action = 'google_review', resolution_status = 'resolved', google_click_tracked = false WHERE id = 'fb_nb_2';
UPDATE public.customer_feedback SET tags = ARRAY['Missing Item'], routing_action = 'private_manager', resolution_status = 'resolved', manager_note = 'Sent apology on WhatsApp and issued ₹75 complimentary credit.', google_click_tracked = false WHERE id = 'fb_nb_3';
UPDATE public.customer_feedback SET tags = ARRAY['Easy Ordering', 'Delicious Food'], routing_action = 'google_review', resolution_status = 'resolved', google_click_tracked = true WHERE id = 'fb_nb_4';

-- Module #18: Owned Customer CRM profiles & Win-Back campaign logs
INSERT INTO public.customer_crm_profiles (
  id, restaurant_id, customer_phone, display_name, tags, notes,
  whatsapp_opt_in, whatsapp_opt_in_at, whatsapp_opt_out_at,
  preferred_order_type, last_campaign_sent_at, created_at, updated_at
) VALUES
  ('crm_sr_1', 'rest_spice_route', '9876500001', 'Ananya Sharma', ARRAY['VIP Diner', 'Spice Lover'], 'Prefers extra mint chutney with starters.', true, now() - interval '14 days', null, 'delivery', now() - interval '5 days', now() - interval '25 days', now() - interval '2 days'),
  ('crm_sr_2', 'rest_spice_route', '9876501102', 'Vikram Menon', ARRAY['Weekend Regular'], 'Usually orders dinner around 8 PM.', true, now() - interval '20 days', null, 'pickup', null, now() - interval '22 days', now() - interval '18 days'),
  ('crm_sr_3', 'rest_spice_route', '9876501103', 'Priya Nair', ARRAY['First Order'], 'Discovered via Instagram reel.', true, now() - interval '3 days', null, 'delivery', null, now() - interval '3 days', now() - interval '3 days'),
  ('crm_sr_4', 'rest_spice_route', '9876501104', 'Karthik Iyer', ARRAY['Veg Only'], 'Likes mild spice level.', true, now() - interval '45 days', null, 'delivery', now() - interval '7 days', now() - interval '45 days', now() - interval '7 days'),
  ('crm_sr_5', 'rest_spice_route', '9876501105', 'Meera Krishnan', ARRAY['Win-Back Candidate'], 'Asked for corporate lunch invoice once.', true, now() - interval '80 days', null, 'delivery', now() - interval '14 days', now() - interval '80 days', now() - interval '14 days'),
  ('crm_sr_6', 'rest_spice_route', '9876501106', 'Rohan Verma', ARRAY['Opted Out'], 'Do not send promotional WhatsApp messages.', false, null, now() - interval '10 days', 'pickup', null, now() - interval '35 days', now() - interval '10 days'),
  ('crm_bc_1', 'rest_brew_crumb', '9876500001', 'Ananya Sharma', ARRAY['Coffee Club', 'VIP'], 'Oat milk cappuccino regular.', true, now() - interval '12 days', null, 'pickup', now() - interval '6 days', now() - interval '24 days', now() - interval '2 days'),
  ('crm_bc_2', 'rest_brew_crumb', '9876502102', 'Siddharth Rao', ARRAY['Morning Regular'], 'Orders croissant combo before 10 AM.', true, now() - interval '20 days', null, 'pickup', null, now() - interval '21 days', now() - interval '18 days'),
  ('crm_bc_3', 'rest_brew_crumb', '9876502103', 'Kavya Deshmukh', ARRAY['New Guest'], 'Tried Biscoff cheesecake on first visit.', true, now() - interval '4 days', null, 'dine_in', null, now() - interval '4 days', now() - interval '4 days'),
  ('crm_bc_4', 'rest_brew_crumb', '9876502104', 'Arjun Kulkarni', ARRAY['Cold Coffee Fan'], 'Last ordered over a month ago.', true, now() - interval '42 days', null, 'delivery', now() - interval '8 days', now() - interval '42 days', now() - interval '8 days'),
  ('crm_bc_5', 'rest_brew_crumb', '9876502105', 'Neha Joshi', ARRAY['Dormant'], 'Previously ordered weekend brunch boxes.', false, null, now() - interval '20 days', 'delivery', null, now() - interval '82 days', now() - interval '20 days'),
  ('crm_nb_1', 'rest_nizams_biryani', '9876500001', 'Ananya Sharma', ARRAY['Biryani Royal', 'VIP'], 'Always requests extra mirchi ka salan.', true, now() - interval '15 days', null, 'delivery', now() - interval '4 days', now() - interval '26 days', now() - interval '2 days'),
  ('crm_nb_2', 'rest_nizams_biryani', '9876503102', 'Farhan Siddiqui', ARRAY['Family Pack'], 'Orders weekend handis for 4.', true, now() - interval '21 days', null, 'delivery', null, now() - interval '21 days', now() - interval '19 days'),
  ('crm_nb_3', 'rest_nizams_biryani', '9876503103', 'Sana Mirza', ARRAY['New Diner'], 'First order via QR table menu.', true, now() - interval '5 days', null, 'dine_in', null, now() - interval '5 days', now() - interval '5 days'),
  ('crm_nb_4', 'rest_nizams_biryani', '9876503104', 'Rajesh Reddy', ARRAY['Spicy Fan'], 'Likes double masala dum biryani.', true, now() - interval '46 days', null, 'pickup', now() - interval '9 days', now() - interval '46 days', now() - interval '9 days'),
  ('crm_nb_5', 'rest_nizams_biryani', '9876503105', 'Deepika Naidu', ARRAY['Win-Back Candidate'], 'No orders in 80+ days.', true, now() - interval '85 days', null, 'delivery', null, now() - interval '85 days', now() - interval '85 days')
ON CONFLICT (restaurant_id, customer_phone) DO NOTHING;

INSERT INTO public.crm_winback_campaigns (
  id, restaurant_id, name, target_segment, channel, coupon_code,
  message_template, recipient_count, excluded_opt_out_count, created_by, created_at
) VALUES
  ('camp_sr_1', 'rest_spice_route', 'We Miss You Comeback', 'at_risk', 'whatsapp', 'SPICE15', 'Hi {name}, it has been a while since your last Spice Route meal! Use code {coupon} for a treat on your next direct order.', 1, 1, 'owner', now() - interval '7 days'),
  ('camp_bc_1', 'rest_brew_crumb', 'Fresh Roast Return Offer', 'at_risk', 'whatsapp', null, 'Hi {name}, fresh single-origin espresso is pouring at Brew & Crumb Café. Drop by for a warm cappuccino!', 1, 1, 'owner', now() - interval '8 days'),
  ('camp_nb_1', 'rest_nizams_biryani', 'Weekend Dum Biryani Recall', 'at_risk', 'whatsapp', null, 'Hi {name}, craving authentic Hyderabadi dum biryani at Nizam''s Royal Biryani? Order direct for hot delivery.', 1, 0, 'owner', now() - interval '9 days')
ON CONFLICT (id) DO NOTHING;

-- ============================================================================
-- Module: Kitchen Display System (KDS) Seed Metadata
-- ============================================================================

UPDATE public.restaurants
SET kds_stations = ARRAY['Hot Kitchen', 'Tandoor & Grill', 'Beverages & Bar', 'Packing']::text[],
    kds_warn_minutes = 10,
    kds_overdue_minutes = 20
WHERE id = 'rest_spice_route';

UPDATE public.restaurants
SET kds_stations = ARRAY['Espresso Bar', 'Bakery & Desserts', 'Cold Kitchen', 'Packing']::text[],
    kds_warn_minutes = 8,
    kds_overdue_minutes = 16
WHERE id = 'rest_brew_crumb';

UPDATE public.restaurants
SET kds_stations = ARRAY['Dum Handi', 'Grill & Starters', 'Beverages & Sweets', 'Packing']::text[],
    kds_warn_minutes = 10,
    kds_overdue_minutes = 20
WHERE id = 'rest_nizams_biryani';

UPDATE public.orders
SET created_at = now() - interval '4 minutes',
    kds_priority = 'normal'
WHERE id = 'ORD-1101';

UPDATE public.orders
SET created_at = now() - interval '13 minutes',
    kitchen_started_at = coalesce(kitchen_started_at, now() - interval '11 minutes'),
    kds_priority = 'normal'
WHERE id = 'ORD-1102';

UPDATE public.orders
SET created_at = now() - interval '3 minutes',
    kds_priority = 'normal'
WHERE id = 'ORD-2101';

UPDATE public.orders
SET created_at = now() - interval '12 minutes',
    kitchen_started_at = coalesce(kitchen_started_at, now() - interval '10 minutes'),
    kds_priority = 'normal'
WHERE id = 'ORD-2102';

UPDATE public.orders
SET created_at = now() - interval '5 minutes',
    kds_priority = 'normal'
WHERE id = 'ORD-3101';

UPDATE public.orders
SET created_at = now() - interval '14 minutes',
    kitchen_started_at = coalesce(kitchen_started_at, now() - interval '12 minutes'),
    kds_priority = 'normal'
WHERE id = 'ORD-3102';

-- ============================================================================
-- Module: Staff RBAC, Multi-Role Access & Shared-Tablet PIN Switching
-- Demo PINs stored exclusively as salted scrypt hashes (never plaintext)
-- ============================================================================

INSERT INTO public.restaurant_staff (
  id, user_id, restaurant_id, display_name, phone, email, role, pin_hash, is_active, permission_overrides, last_login_at
) VALUES
  ('11111111-1111-4111-8111-111111110001', NULL, 'rest_spice_route', 'Vikram Rao', '9845011101', 'vikram@spiceroute.in', 'owner', 'scrypt:a1b2c3d4e5f60718293a4b5c6d7e8f90:72c9581c4f1aef996e1560d58ffdab116cfb58f0dc9b07814f9bc9da872864b08602f67a30dbbc52aa29ca910a75b0f1595cf32263f88b08a43afcb317cb4afc', true, '{}'::jsonb, now() - interval '20 minutes'),
  ('11111111-1111-4111-8111-111111110002', NULL, 'rest_spice_route', 'Meera Deshmukh', '9845011102', 'meera@spiceroute.in', 'manager', 'scrypt:b2c3d4e5f60718293a4b5c6d7e8f90a1:f28e9b99e28cbdc65df30a163e785bf439a461508aea138f3edcd20f560ee9e86599edf3fa7acbc595cd6a8bbda9251685406a85cbde62771760588625f6a840', true, '{}'::jsonb, now() - interval '45 minutes'),
  ('11111111-1111-4111-8111-111111110003', NULL, 'rest_spice_route', 'Rohan Shetty', '9845011103', 'rohan@spiceroute.in', 'cashier', 'scrypt:c3d4e5f60718293a4b5c6d7e8f90a1b2:919d76acc03faee143ba0c1a387776a44a6fdfd77c2af331e4d7a2b6a217637bd916bf85745eefc99bb6875768be818390e271eda5af2a3489071d08388c77e3', true, '{}'::jsonb, now() - interval '15 minutes'),
  ('11111111-1111-4111-8111-111111110004', NULL, 'rest_spice_route', 'Chef Ravi Kumar', '9845011104', 'ravi@spiceroute.in', 'chef', 'scrypt:d4e5f60718293a4b5c6d7e8f90a1b2c3:46d7a2461516805d87a0d9f7c50e8d53cf66c1b6b64a8fd9f5709b5f9009bfdc4f70bea899660d15633570dc74f554da2a702ca4b2f1f2e05a8993d4c53ea9ed', true, '{}'::jsonb, now() - interval '10 minutes'),
  ('11111111-1111-4111-8111-111111110005', NULL, 'rest_spice_route', 'Deepak Nair', '9845011105', 'deepak@spiceroute.in', 'waiter', 'scrypt:e5f60718293a4b5c6d7e8f90a1b2c3d4:f35f7b009d990ee5f5655ca36585c4d6288b70efd12fb54de6c4429e1406d5a845fac47e77b08adaa9d064e4c0c4ce42f7e8159981880230a425441a80588dc8', true, '{}'::jsonb, now() - interval '35 minutes'),
  ('22222222-2222-4222-8222-222222220001', NULL, 'rest_brew_crumb', 'Ananya Kapoor', '9820012201', 'ananya@brewandcrumb.in', 'owner', 'scrypt:a1b2c3d4e5f60718293a4b5c6d7e8f90:72c9581c4f1aef996e1560d58ffdab116cfb58f0dc9b07814f9bc9da872864b08602f67a30dbbc52aa29ca910a75b0f1595cf32263f88b08a43afcb317cb4afc', true, '{}'::jsonb, now() - interval '30 minutes'),
  ('22222222-2222-4222-8222-222222220002', NULL, 'rest_brew_crumb', 'Kabir Malhotra', '9820012202', 'kabir@brewandcrumb.in', 'manager', 'scrypt:b2c3d4e5f60718293a4b5c6d7e8f90a1:f28e9b99e28cbdc65df30a163e785bf439a461508aea138f3edcd20f560ee9e86599edf3fa7acbc595cd6a8bbda9251685406a85cbde62771760588625f6a840', true, '{}'::jsonb, now() - interval '1 hour'),
  ('22222222-2222-4222-8222-222222220003', NULL, 'rest_brew_crumb', 'Neha Joshi', '9820012203', 'neha@brewandcrumb.in', 'cashier', 'scrypt:c3d4e5f60718293a4b5c6d7e8f90a1b2:919d76acc03faee143ba0c1a387776a44a6fdfd77c2af331e4d7a2b6a217637bd916bf85745eefc99bb6875768be818390e271eda5af2a3489071d08388c77e3', true, '{}'::jsonb, now() - interval '25 minutes'),
  ('22222222-2222-4222-8222-222222220004', NULL, 'rest_brew_crumb', 'Arjun Verma', '9820012204', 'arjun@brewandcrumb.in', 'chef', 'scrypt:d4e5f60718293a4b5c6d7e8f90a1b2c3:46d7a2461516805d87a0d9f7c50e8d53cf66c1b6b64a8fd9f5709b5f9009bfdc4f70bea899660d15633570dc74f554da2a702ca4b2f1f2e05a8993d4c53ea9ed', true, '{}'::jsonb, now() - interval '18 minutes'),
  ('33333333-3333-4333-8333-333333330001', NULL, 'rest_nizams_biryani', 'Farhan Siddiqui', '9849013301', 'farhan@nizamsbiryani.in', 'owner', 'scrypt:a1b2c3d4e5f60718293a4b5c6d7e8f90:72c9581c4f1aef996e1560d58ffdab116cfb58f0dc9b07814f9bc9da872864b08602f67a30dbbc52aa29ca910a75b0f1595cf32263f88b08a43afcb317cb4afc', true, '{}'::jsonb, now() - interval '40 minutes'),
  ('33333333-3333-4333-8333-333333330002', NULL, 'rest_nizams_biryani', 'Zoya Mirza', '9849013302', 'zoya@nizamsbiryani.in', 'manager', 'scrypt:b2c3d4e5f60718293a4b5c6d7e8f90a1:f28e9b99e28cbdc65df30a163e785bf439a461508aea138f3edcd20f560ee9e86599edf3fa7acbc595cd6a8bbda9251685406a85cbde62771760588625f6a840', true, '{}'::jsonb, now() - interval '2 hours'),
  ('33333333-3333-4333-8333-333333330003', NULL, 'rest_nizams_biryani', 'Imran Qureshi', '9849013303', 'imran@nizamsbiryani.in', 'cashier', 'scrypt:c3d4e5f60718293a4b5c6d7e8f90a1b2:919d76acc03faee143ba0c1a387776a44a6fdfd77c2af331e4d7a2b6a217637bd916bf85745eefc99bb6875768be818390e271eda5af2a3489071d08388c77e3', true, '{}'::jsonb, now() - interval '50 minutes'),
  ('33333333-3333-4333-8333-333333330004', NULL, 'rest_nizams_biryani', 'Chef Salim Khan', '9849013304', 'salim@nizamsbiryani.in', 'chef', 'scrypt:d4e5f60718293a4b5c6d7e8f90a1b2c3:46d7a2461516805d87a0d9f7c50e8d53cf66c1b6b64a8fd9f5709b5f9009bfdc4f70bea899660d15633570dc74f554da2a702ca4b2f1f2e05a8993d4c53ea9ed', true, '{}'::jsonb, now() - interval '12 minutes')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.staff_activity_logs (
  id, restaurant_id, staff_id, staff_name, staff_role, action, resource, details, created_at
) VALUES
  ('sal_sr_1', 'rest_spice_route', '11111111-1111-4111-8111-111111110001', 'Vikram Rao', 'owner', 'staff_created', 'staff', '{"targetName":"Deepak Nair","role":"waiter"}'::jsonb, now() - interval '3 days'),
  ('sal_sr_2', 'rest_spice_route', '11111111-1111-4111-8111-111111110002', 'Meera Deshmukh', 'manager', 'pin_login', 'shift_pad', '{"device":"Front Tablet"}'::jsonb, now() - interval '2 hours'),
  ('sal_sr_3', 'rest_spice_route', '11111111-1111-4111-8111-111111110004', 'Chef Ravi Kumar', 'chef', 'pin_login', 'kds', '{"station":"Tandoor & Grill"}'::jsonb, now() - interval '45 minutes'),
  ('sal_sr_4', 'rest_spice_route', '11111111-1111-4111-8111-111111110003', 'Rohan Shetty', 'cashier', 'pin_login', 'pos', '{"counter":"Main Counter"}'::jsonb, now() - interval '15 minutes'),
  ('sal_sr_5', 'rest_spice_route', '11111111-1111-4111-8111-111111110004', 'Chef Ravi Kumar', 'chef', 'permission_denied', 'coupons:manage', '{"reason":"Restricted to kitchen operations"}'::jsonb, now() - interval '10 minutes'),
  ('sal_bc_1', 'rest_brew_crumb', '22222222-2222-4222-8222-222222220001', 'Ananya Kapoor', 'owner', 'staff_created', 'staff', '{"targetName":"Neha Joshi","role":"cashier"}'::jsonb, now() - interval '2 days'),
  ('sal_bc_2', 'rest_brew_crumb', '22222222-2222-4222-8222-222222220002', 'Kabir Malhotra', 'manager', 'pin_login', 'shift_pad', '{"device":"Barista iPad"}'::jsonb, now() - interval '90 minutes'),
  ('sal_bc_3', 'rest_brew_crumb', '22222222-2222-4222-8222-222222220003', 'Neha Joshi', 'cashier', 'pin_login', 'pos', '{"counter":"Espresso Bar"}'::jsonb, now() - interval '25 minutes'),
  ('sal_bc_4', 'rest_brew_crumb', '22222222-2222-4222-8222-222222220004', 'Arjun Verma', 'chef', 'pin_login', 'kds', '{"station":"Bakery & Desserts"}'::jsonb, now() - interval '18 minutes'),
  ('sal_nb_1', 'rest_nizams_biryani', '33333333-3333-4333-8333-333333330001', 'Farhan Siddiqui', 'owner', 'staff_created', 'staff', '{"targetName":"Chef Salim Khan","role":"chef"}'::jsonb, now() - interval '4 days'),
  ('sal_nb_2', 'rest_nizams_biryani', '33333333-3333-4333-8333-333333330002', 'Zoya Mirza', 'manager', 'role_updated', 'staff', '{"targetName":"Imran Qureshi","role":"cashier"}'::jsonb, now() - interval '1 day'),
  ('sal_nb_3', 'rest_nizams_biryani', '33333333-3333-4333-8333-333333330003', 'Imran Qureshi', 'cashier', 'pin_login', 'pos', '{"counter":"Dispatch Desk"}'::jsonb, now() - interval '50 minutes'),
  ('sal_nb_4', 'rest_nizams_biryani', '33333333-3333-4333-8333-333333330004', 'Chef Salim Khan', 'chef', 'pin_login', 'kds', '{"station":"Dum Handi"}'::jsonb, now() - interval '12 minutes')
ON CONFLICT (id) DO NOTHING;

-- ============================================================================
-- Module: Inventory Management, Recipe Costing (BOM) & Auto Stock Deduction
-- ============================================================================

INSERT INTO public.inventory_items (
  id, restaurant_id, name, sku, category, unit, current_stock, par_level, unit_cost, supplier_name, auto_86_menu_items, is_active
) VALUES
  -- Spice Route Kitchen (9 SKUs: 2 low_stock, 1 out_of_stock)
  ('inv_sr_paneer', 'rest_spice_route', 'Malai Paneer', 'SR-DRY-001', 'dairy', 'kg', 4.500, 3.000, 380.0000, 'Nandini Dairy Co.', true, true),
  ('inv_sr_chicken', 'rest_spice_route', 'Boneless Chicken Thigh', 'SR-PRT-001', 'protein', 'kg', 2.100, 4.000, 340.0000, 'FreshMeat Bengaluru', true, true),
  ('inv_sr_butter', 'rest_spice_route', 'Cultured White Butter', 'SR-DRY-002', 'dairy', 'kg', 2.800, 1.500, 520.0000, 'Amul Institutional', false, true),
  ('inv_sr_cream', 'rest_spice_route', 'Fresh Cooking Cream', 'SR-DRY-003', 'dairy', 'l', 3.500, 2.000, 240.0000, 'Amul Institutional', false, true),
  ('inv_sr_tomato', 'rest_spice_route', 'Roma Tomatoes', 'SR-PRD-001', 'produce', 'kg', 12.000, 6.000, 48.0000, 'KR Market Greens', false, true),
  ('inv_sr_basmati', 'rest_spice_route', 'Aged Basmati Rice', 'SR-OTH-001', 'other', 'kg', 18.000, 8.000, 118.0000, 'India Gate Wholesale', false, true),
  ('inv_sr_dal', 'rest_spice_route', 'Whole Black Urad Dal', 'SR-OTH-002', 'other', 'kg', 5.400, 3.000, 145.0000, 'Deccan Pulses', false, true),
  ('inv_sr_masala', 'rest_spice_route', 'House Garam Masala', 'SR-SPC-001', 'spices', 'g', 320.000, 500.000, 1.2000, 'Byadgi Spice House', false, true),
  ('inv_sr_box', 'rest_spice_route', 'Kraft Delivery Container', 'SR-PKG-001', 'packaging', 'pcs', 0.000, 80.000, 9.5000, 'EcoPack India', false, true),
  -- Brew & Crumb Café (8 SKUs: 2 low_stock, 1 out_of_stock)
  ('inv_bc_beans', 'rest_brew_crumb', 'Arabica Espresso Beans', 'BC-BEV-001', 'beverage', 'g', 1400.000, 1000.000, 1.8500, 'Chikmagalur Roasters', true, true),
  ('inv_bc_milk', 'rest_brew_crumb', 'Barista Full Cream Milk', 'BC-DRY-001', 'dairy', 'l', 3.200, 6.000, 68.0000, 'Akshayakalpa Farms', true, true),
  ('inv_bc_syrup', 'rest_brew_crumb', 'Hazelnut Syrup', 'BC-BEV-002', 'beverage', 'ml', 1200.000, 750.000, 0.9500, 'Monin India', false, true),
  ('inv_bc_tonic', 'rest_brew_crumb', 'Artisanal Tonic Water', 'BC-BEV-003', 'beverage', 'ml', 0.000, 1500.000, 0.3800, 'Svami Distributors', true, true),
  ('inv_bc_choco', 'rest_brew_crumb', 'Belgian Cocoa Sauce', 'BC-BKR-001', 'bakery', 'g', 950.000, 600.000, 0.9200, 'Callebaut Partner', false, true),
  ('inv_bc_bread', 'rest_brew_crumb', 'Sourdough Sandwich Loaf', 'BC-BKR-002', 'bakery', 'pcs', 18.000, 10.000, 14.0000, 'Subko Bakehouse Supply', true, true),
  ('inv_bc_patty', 'rest_brew_crumb', 'Crispy Paneer Patty', 'BC-PRT-001', 'protein', 'pcs', 6.000, 12.000, 46.0000, 'Brew Prep Kitchen', true, true),
  ('inv_bc_cup', 'rest_brew_crumb', 'Double-Wall Coffee Cup', 'BC-PKG-001', 'packaging', 'pcs', 210.000, 100.000, 6.5000, 'EcoPack India', false, true),
  -- Nizam's Royal Biryani (8 SKUs: 2 low_stock, 1 out_of_stock)
  ('inv_nb_basmati', 'rest_nizams_biryani', 'Extra-Long Dum Basmati', 'NB-OTH-001', 'other', 'kg', 24.000, 10.000, 132.0000, 'Charminar Grains', true, true),
  ('inv_nb_chicken', 'rest_nizams_biryani', 'Biryani Cut Chicken', 'NB-PRT-001', 'protein', 'kg', 9.500, 6.000, 260.0000, 'Deccan Poultry', true, true),
  ('inv_nb_mutton', 'rest_nizams_biryani', 'Tender Goat Shoulder', 'NB-PRT-002', 'protein', 'kg', 1.800, 4.000, 780.0000, 'Begum Bazar Meats', true, true),
  ('inv_nb_paneer', 'rest_nizams_biryani', 'Diced Malai Paneer', 'NB-DRY-001', 'dairy', 'kg', 3.400, 2.000, 375.0000, 'Heritage Dairy', true, true),
  ('inv_nb_ghee', 'rest_nizams_biryani', 'Pure Cow Ghee', 'NB-DRY-002', 'dairy', 'kg', 2.200, 1.500, 690.0000, 'Heritage Dairy', false, true),
  ('inv_nb_saffron', 'rest_nizams_biryani', 'Kashmiri Saffron Strands', 'NB-SPC-001', 'spices', 'g', 0.000, 10.000, 240.0000, 'Pampore Imports', false, true),
  ('inv_nb_eggs', 'rest_nizams_biryani', 'Farm Fresh Eggs', 'NB-PRT-003', 'protein', 'pcs', 28.000, 40.000, 7.5000, 'Secunderabad Farms', false, true),
  ('inv_nb_handi', 'rest_nizams_biryani', 'Clay Dum Handi (Large)', 'NB-PKG-001', 'packaging', 'pcs', 42.000, 25.000, 28.0000, 'Hyderabad Potteries', false, true)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.menu_item_recipes (
  id, restaurant_id, menu_item_id, inventory_item_id, quantity_per_serving, waste_factor_percent
) VALUES
  -- Spice Route Kitchen
  ('rcp_sr_1', 'rest_spice_route', 'item_sr_paneer_tikka', 'inv_sr_paneer', 0.160, 5.00),
  ('rcp_sr_2', 'rest_spice_route', 'item_sr_paneer_tikka', 'inv_sr_cream', 0.030, 0.00),
  ('rcp_sr_3', 'rest_spice_route', 'item_sr_paneer_tikka', 'inv_sr_masala', 8.000, 2.00),
  ('rcp_sr_4', 'rest_spice_route', 'item_sr_butter_chicken', 'inv_sr_chicken', 0.200, 5.00),
  ('rcp_sr_5', 'rest_spice_route', 'item_sr_butter_chicken', 'inv_sr_butter', 0.045, 0.00),
  ('rcp_sr_6', 'rest_spice_route', 'item_sr_butter_chicken', 'inv_sr_cream', 0.040, 0.00),
  ('rcp_sr_7', 'rest_spice_route', 'item_sr_butter_chicken', 'inv_sr_tomato', 0.180, 8.00),
  ('rcp_sr_8', 'rest_spice_route', 'item_sr_paneer_bm', 'inv_sr_paneer', 0.150, 4.00),
  ('rcp_sr_9', 'rest_spice_route', 'item_sr_paneer_bm', 'inv_sr_butter', 0.040, 0.00),
  ('rcp_sr_10', 'rest_spice_route', 'item_sr_paneer_bm', 'inv_sr_tomato', 0.160, 6.00),
  ('rcp_sr_11', 'rest_spice_route', 'item_sr_dal_makhani', 'inv_sr_dal', 0.120, 3.00),
  ('rcp_sr_12', 'rest_spice_route', 'item_sr_dal_makhani', 'inv_sr_butter', 0.035, 0.00),
  ('rcp_sr_13', 'rest_spice_route', 'item_sr_dal_makhani', 'inv_sr_cream', 0.030, 0.00),
  ('rcp_sr_14', 'rest_spice_route', 'item_sr_jeera_rice', 'inv_sr_basmati', 0.140, 2.00),
  ('rcp_sr_15', 'rest_spice_route', 'item_sr_jeera_rice', 'inv_sr_butter', 0.015, 0.00),
  -- Brew & Crumb Café
  ('rcp_bc_1', 'rest_brew_crumb', 'item_bc_cappuccino', 'inv_bc_beans', 18.000, 5.00),
  ('rcp_bc_2', 'rest_brew_crumb', 'item_bc_cappuccino', 'inv_bc_milk', 0.180, 4.00),
  ('rcp_bc_3', 'rest_brew_crumb', 'item_bc_cappuccino', 'inv_bc_cup', 1.000, 0.00),
  ('rcp_bc_4', 'rest_brew_crumb', 'item_bc_hazelnut_latte', 'inv_bc_beans', 18.000, 5.00),
  ('rcp_bc_5', 'rest_brew_crumb', 'item_bc_hazelnut_latte', 'inv_bc_milk', 0.220, 4.00),
  ('rcp_bc_6', 'rest_brew_crumb', 'item_bc_hazelnut_latte', 'inv_bc_syrup', 25.000, 2.00),
  ('rcp_bc_7', 'rest_brew_crumb', 'item_bc_espresso_tonic', 'inv_bc_beans', 18.000, 5.00),
  ('rcp_bc_8', 'rest_brew_crumb', 'item_bc_espresso_tonic', 'inv_bc_tonic', 180.000, 0.00),
  ('rcp_bc_9', 'rest_brew_crumb', 'item_bc_choco_shake', 'inv_bc_milk', 0.240, 3.00),
  ('rcp_bc_10', 'rest_brew_crumb', 'item_bc_choco_shake', 'inv_bc_choco', 45.000, 3.00),
  ('rcp_bc_11', 'rest_brew_crumb', 'item_bc_bombay_sandwich', 'inv_bc_bread', 2.000, 0.00),
  ('rcp_bc_12', 'rest_brew_crumb', 'item_bc_paneer_burger', 'inv_bc_patty', 1.000, 0.00),
  -- Nizam's Royal Biryani
  ('rcp_nb_1', 'rest_nizams_biryani', 'item_nb_chicken_dum', 'inv_nb_basmati', 0.160, 4.00),
  ('rcp_nb_2', 'rest_nizams_biryani', 'item_nb_chicken_dum', 'inv_nb_chicken', 0.220, 6.00),
  ('rcp_nb_3', 'rest_nizams_biryani', 'item_nb_chicken_dum', 'inv_nb_ghee', 0.025, 0.00),
  ('rcp_nb_4', 'rest_nizams_biryani', 'item_nb_mutton_dum', 'inv_nb_basmati', 0.160, 4.00),
  ('rcp_nb_5', 'rest_nizams_biryani', 'item_nb_mutton_dum', 'inv_nb_mutton', 0.200, 6.00),
  ('rcp_nb_6', 'rest_nizams_biryani', 'item_nb_mutton_dum', 'inv_nb_ghee', 0.030, 0.00),
  ('rcp_nb_7', 'rest_nizams_biryani', 'item_nb_paneer_biryani', 'inv_nb_basmati', 0.150, 3.00),
  ('rcp_nb_8', 'rest_nizams_biryani', 'item_nb_paneer_biryani', 'inv_nb_paneer', 0.150, 4.00),
  ('rcp_nb_9', 'rest_nizams_biryani', 'item_nb_egg_dum', 'inv_nb_basmati', 0.150, 3.00),
  ('rcp_nb_10', 'rest_nizams_biryani', 'item_nb_egg_dum', 'inv_nb_eggs', 2.000, 0.00),
  ('rcp_nb_11', 'rest_nizams_biryani', 'item_nb_chicken_handi', 'inv_nb_basmati', 0.450, 4.00),
  ('rcp_nb_12', 'rest_nizams_biryani', 'item_nb_chicken_handi', 'inv_nb_chicken', 0.650, 5.00),
  ('rcp_nb_13', 'rest_nizams_biryani', 'item_nb_chicken_handi', 'inv_nb_handi', 1.000, 0.00)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.inventory_transactions (
  id, restaurant_id, inventory_item_id, order_id, tx_type, quantity_delta, stock_after, unit_cost_snapshot, note, actor_name, created_at
) VALUES
  ('itx_sr_1', 'rest_spice_route', 'inv_sr_paneer', NULL, 'purchase_restock', 6.000, 6.000, 380.0000, 'Morning dairy delivery', 'Meera Deshmukh', now() - interval '3 days'),
  ('itx_sr_2', 'rest_spice_route', 'inv_sr_chicken', NULL, 'purchase_restock', 5.000, 5.000, 340.0000, 'Weekly butcher invoice #412', 'Meera Deshmukh', now() - interval '2 days'),
  ('itx_sr_3', 'rest_spice_route', 'inv_sr_tomato', NULL, 'wastage', -1.200, 12.000, 48.0000, 'Bruised produce discarded during prep', 'Chef Ravi Kumar', now() - interval '1 day'),
  ('itx_sr_4', 'rest_spice_route', 'inv_sr_paneer', 'ORD-1101', 'order_deduction', -0.336, 4.500, 380.0000, 'Auto-deduction for demo order', 'System', now() - interval '6 hours'),
  ('itx_sr_5', 'rest_spice_route', 'inv_sr_box', NULL, 'manual_adjustment', -80.000, 0.000, 9.5000, 'Stocktake reconciliation', 'Vikram Rao', now() - interval '2 hours'),
  ('itx_bc_1', 'rest_brew_crumb', 'inv_bc_beans', NULL, 'purchase_restock', 2000.000, 2000.000, 1.8500, 'Fresh roast batch #19', 'Kabir Malhotra', now() - interval '4 days'),
  ('itx_bc_2', 'rest_brew_crumb', 'inv_bc_milk', NULL, 'purchase_restock', 12.000, 12.000, 68.0000, 'Farm milk crate', 'Kabir Malhotra', now() - interval '2 days'),
  ('itx_bc_3', 'rest_brew_crumb', 'inv_bc_beans', NULL, 'wastage', -85.000, 1400.000, 1.8500, 'Morning grinder dial-in waste', 'Arjun Verma', now() - interval '1 day'),
  ('itx_bc_4', 'rest_brew_crumb', 'inv_bc_milk', 'ORD-2101', 'order_deduction', -0.374, 3.200, 68.0000, 'Auto-deduction for demo order', 'System', now() - interval '5 hours'),
  ('itx_bc_5', 'rest_brew_crumb', 'inv_bc_tonic', NULL, 'manual_adjustment', -500.000, 0.000, 0.3800, 'Damaged crate written off', 'Ananya Kapoor', now() - interval '3 hours'),
  ('itx_nb_1', 'rest_nizams_biryani', 'inv_nb_basmati', NULL, 'purchase_restock', 30.000, 30.000, 132.0000, 'Monthly rice sack delivery', 'Zoya Mirza', now() - interval '5 days'),
  ('itx_nb_2', 'rest_nizams_biryani', 'inv_nb_mutton', NULL, 'purchase_restock', 5.000, 5.000, 780.0000, 'Morning butcher delivery', 'Zoya Mirza', now() - interval '2 days'),
  ('itx_nb_3', 'rest_nizams_biryani', 'inv_nb_eggs', NULL, 'wastage', -4.000, 28.000, 7.5000, 'Cracked during boiling', 'Chef Salim Khan', now() - interval '1 day'),
  ('itx_nb_4', 'rest_nizams_biryani', 'inv_nb_chicken', 'ORD-3101', 'order_deduction', -0.466, 9.500, 260.0000, 'Auto-deduction for demo order', 'System', now() - interval '4 hours'),
  ('itx_nb_5', 'rest_nizams_biryani', 'inv_nb_saffron', NULL, 'manual_adjustment', -5.000, 0.000, 240.0000, 'Used in weekend catering batch', 'Farhan Siddiqui', now() - interval '2 hours')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.restaurant_expenses (
  id, restaurant_id, title, category, amount, expense_date, payment_method, is_recurring_monthly, vendor_name, note, created_by
) VALUES
  -- Spice Route Kitchen
  ('exp_sr_1', 'rest_spice_route', 'Outlet Rent — Indiranagar', 'rent', 85000.00, date_trunc('month', current_date)::date, 'bank_transfer', true, 'Prestige Commercial Estates', 'Monthly lease', 'Meera Deshmukh'),
  ('exp_sr_2', 'rest_spice_route', 'Kitchen & Floor Staff Payroll', 'salaries', 142000.00, date_trunc('month', current_date)::date, 'bank_transfer', true, 'Internal Payroll', '6 full-time staff', 'Meera Deshmukh'),
  ('exp_sr_3', 'rest_spice_route', 'ThaliDesk Growth SaaS Plan', 'software', 1999.00, date_trunc('month', current_date)::date, 'upi', true, 'ThaliDesk', 'Monthly subscription', 'Meera Deshmukh'),
  ('exp_sr_4', 'rest_spice_route', 'BESCOM Electricity Bill', 'utilities', 18450.00, current_date - 4, 'upi', false, 'BESCOM', 'Kitchen load meter', 'Meera Deshmukh'),
  ('exp_sr_5', 'rest_spice_route', 'Commercial LPG Refills (4x 19kg)', 'utilities', 7600.00, current_date - 2, 'cash', false, 'Indane Gas Agency', 'Tandoor & range burners', 'Vikram Rao'),
  ('exp_sr_6', 'rest_spice_route', 'Eco Kraft Meal Boxes Batch', 'packaging', 6200.00, current_date - 6, 'upi', false, 'GreenPack India', '650 leak-proof containers', 'Vikram Rao'),
  ('exp_sr_7', 'rest_spice_route', 'Instagram Local Reels Boost', 'marketing', 4500.00, current_date - 3, 'card', false, 'Meta Ads', 'Weekend dinner promo', 'Meera Deshmukh'),
  -- Brew & Crumb Cafe
  ('exp_bc_1', 'rest_brew_crumb', 'Cafe Rent — Bandra West', 'rent', 95000.00, date_trunc('month', current_date)::date, 'bank_transfer', true, 'Seaface Properties', 'Corner retail unit', 'Kabir Malhotra'),
  ('exp_bc_2', 'rest_brew_crumb', 'Barista & Bakery Payroll', 'salaries', 118000.00, date_trunc('month', current_date)::date, 'bank_transfer', true, 'Internal Payroll', '5 full-time staff', 'Kabir Malhotra'),
  ('exp_bc_3', 'rest_brew_crumb', 'ThaliDesk Pro SaaS Plan', 'software', 3499.00, date_trunc('month', current_date)::date, 'card', true, 'ThaliDesk', 'Monthly subscription', 'Kabir Malhotra'),
  ('exp_bc_4', 'rest_brew_crumb', 'Specialty Roaster Bean Drop', 'ingredients_direct', 14800.00, current_date - 5, 'bank_transfer', false, 'Blue Tokai Roasters', '8kg espresso blend', 'Kabir Malhotra'),
  ('exp_bc_5', 'rest_brew_crumb', 'Espresso Machine Descaling AMC', 'maintenance', 3200.00, current_date - 3, 'upi', false, 'LaMarzocco Service', 'Group head gasket service', 'Ananya Kapoor'),
  ('exp_bc_6', 'rest_brew_crumb', 'Printed Double-Wall Cups (1000)', 'packaging', 5400.00, current_date - 7, 'upi', false, 'CupCraft Mumbai', '8oz & 12oz lids', 'Ananya Kapoor'),
  ('exp_bc_7', 'rest_brew_crumb', 'Adani Electricity Bill', 'utilities', 14200.00, current_date - 1, 'upi', false, 'Adani Electricity', 'Monthly AC & chillers', 'Kabir Malhotra'),
  -- Nizam's Royal Biryani
  ('exp_nb_1', 'rest_nizams_biryani', 'Central Kitchen Rent — Jubilee Hills', 'rent', 72000.00, date_trunc('month', current_date)::date, 'bank_transfer', true, 'Deccan Realty', 'Cloud kitchen lease', 'Zoya Mirza'),
  ('exp_nb_2', 'rest_nizams_biryani', 'Cooks & Riders Payroll', 'salaries', 128000.00, date_trunc('month', current_date)::date, 'bank_transfer', true, 'Internal Payroll', '7 full-time staff', 'Zoya Mirza'),
  ('exp_nb_3', 'rest_nizams_biryani', 'ThaliDesk Growth SaaS Plan', 'software', 1999.00, date_trunc('month', current_date)::date, 'upi', true, 'ThaliDesk', 'Monthly subscription', 'Zoya Mirza'),
  ('exp_nb_4', 'rest_nizams_biryani', 'Earthen Handi Pot Shipment', 'packaging', 9600.00, current_date - 5, 'cash', false, 'Charminar Terracotta', '400 clay dum handis', 'Farhan Siddiqui'),
  ('exp_nb_5', 'rest_nizams_biryani', 'Local Rider Fuel Payouts', 'delivery_payout', 6800.00, current_date - 2, 'upi', false, 'In-House Fleet', 'Weekly direct delivery stipend', 'Farhan Siddiqui'),
  ('exp_nb_6', 'rest_nizams_biryani', 'Commercial LPG Cylinders', 'utilities', 9500.00, current_date - 4, 'cash', false, 'HP Gas Agency', '5x 19kg cylinders', 'Zoya Mirza'),
  ('exp_nb_7', 'rest_nizams_biryani', 'Google Search Local Ads', 'marketing', 3800.00, current_date - 1, 'card', false, 'Google Ads', 'Biryani near me campaign', 'Zoya Mirza')
ON CONFLICT (id) DO NOTHING;

-- ============================================================================
-- Table Reservations, Walk-In Waitlist & Live Floor Map Demo Seed
-- ============================================================================
UPDATE public.restaurant_tables SET section = 'Main Hall', capacity = 2, shape = 'square', floor_x = 0, floor_y = 0, floor_status = 'available', current_party_name = '', seated_at = NULL WHERE id = 'tbl_sr_1';
UPDATE public.restaurant_tables SET section = 'Main Hall', capacity = 4, shape = 'rect', floor_x = 1, floor_y = 0, floor_status = 'occupied', current_party_name = 'Aarav Kulkarni', seated_at = now() - interval '38 minutes' WHERE id = 'tbl_sr_2';
UPDATE public.restaurant_tables SET section = 'Main Hall', capacity = 4, shape = 'round', floor_x = 2, floor_y = 0, floor_status = 'reserved', current_party_name = 'Priya Menon', seated_at = NULL WHERE id = 'tbl_sr_3';
UPDATE public.restaurant_tables SET section = 'Rooftop', capacity = 6, shape = 'rect', floor_x = 0, floor_y = 1, floor_status = 'available', current_party_name = '', seated_at = NULL WHERE id = 'tbl_sr_4';
UPDATE public.restaurant_tables SET section = 'Rooftop', capacity = 2, shape = 'round', floor_x = 1, floor_y = 1, floor_status = 'cleaning', current_party_name = '', seated_at = NULL WHERE id = 'tbl_sr_5';
UPDATE public.restaurant_tables SET section = 'AC Lounge', capacity = 8, shape = 'rect', floor_x = 2, floor_y = 1, floor_status = 'available', current_party_name = '', seated_at = NULL WHERE id = 'tbl_sr_6';

UPDATE public.restaurant_tables SET section = 'Indoor Bar', capacity = 2, shape = 'round', floor_x = 0, floor_y = 0, floor_status = 'occupied', current_party_name = 'Siddharth Rao', seated_at = now() - interval '25 minutes' WHERE id = 'tbl_bc_1';
UPDATE public.restaurant_tables SET section = 'Indoor Bar', capacity = 2, shape = 'square', floor_x = 1, floor_y = 0, floor_status = 'available', current_party_name = '', seated_at = NULL WHERE id = 'tbl_bc_2';
UPDATE public.restaurant_tables SET section = 'Patio', capacity = 4, shape = 'round', floor_x = 2, floor_y = 0, floor_status = 'reserved', current_party_name = 'Nandini Desai', seated_at = NULL WHERE id = 'tbl_bc_3';
UPDATE public.restaurant_tables SET section = 'Patio', capacity = 4, shape = 'rect', floor_x = 0, floor_y = 1, floor_status = 'available', current_party_name = '', seated_at = NULL WHERE id = 'tbl_bc_4';
UPDATE public.restaurant_tables SET section = 'Mezzanine', capacity = 6, shape = 'rect', floor_x = 1, floor_y = 1, floor_status = 'cleaning', current_party_name = '', seated_at = NULL WHERE id = 'tbl_bc_5';
UPDATE public.restaurant_tables SET section = 'Mezzanine', capacity = 8, shape = 'rect', floor_x = 2, floor_y = 1, floor_status = 'available', current_party_name = '', seated_at = NULL WHERE id = 'tbl_bc_6';

UPDATE public.restaurant_tables SET section = 'Main Hall', capacity = 4, shape = 'square', floor_x = 0, floor_y = 0, floor_status = 'occupied', current_party_name = 'Harshvardhan Reddy', seated_at = now() - interval '42 minutes' WHERE id = 'tbl_nb_1';
UPDATE public.restaurant_tables SET section = 'Main Hall', capacity = 4, shape = 'square', floor_x = 1, floor_y = 0, floor_status = 'available', current_party_name = '', seated_at = NULL WHERE id = 'tbl_nb_2';
UPDATE public.restaurant_tables SET section = 'Family Room', capacity = 6, shape = 'rect', floor_x = 2, floor_y = 0, floor_status = 'reserved', current_party_name = 'Mirza Family', seated_at = NULL WHERE id = 'tbl_nb_3';
UPDATE public.restaurant_tables SET section = 'Family Room', capacity = 8, shape = 'rect', floor_x = 0, floor_y = 1, floor_status = 'available', current_party_name = '', seated_at = NULL WHERE id = 'tbl_nb_4';
UPDATE public.restaurant_tables SET section = 'Courtyard', capacity = 2, shape = 'round', floor_x = 1, floor_y = 1, floor_status = 'available', current_party_name = '', seated_at = NULL WHERE id = 'tbl_nb_5';
UPDATE public.restaurant_tables SET section = 'Courtyard', capacity = 4, shape = 'round', floor_x = 2, floor_y = 1, floor_status = 'blocked', current_party_name = '', seated_at = NULL WHERE id = 'tbl_nb_6';

INSERT INTO public.table_reservations (
  id, restaurant_id, table_id, booking_code, customer_name, customer_phone, party_size,
  reservation_date, slot_time, duration_minutes, seating_preference, occasion, special_request,
  status, source, lookup_token_hash, assigned_by, seated_at
) VALUES
  ('res_sr_1', 'rest_spice_route', 'tbl_sr_2', 'TR-SR1A', 'Aarav Kulkarni', '9845091001', 4, current_date, '19:00', 75, 'Main Hall', 'family', 'Corner booth near AC', 'seated', 'online', '', 'Deepak Nair', now() - interval '38 minutes'),
  ('res_sr_2', 'rest_spice_route', 'tbl_sr_3', 'TR-SR2B', 'Priya Menon', '9845091002', 4, current_date, '20:30', 75, 'Main Hall', 'birthday', 'Chocolate cake candle request', 'confirmed', 'online', '', 'Meera Deshmukh', NULL),
  ('res_sr_3', 'rest_spice_route', 'tbl_sr_4', 'TR-SR3C', 'Raghav Bhat', '9845091003', 6, current_date, '21:00', 90, 'Rooftop', 'business', 'Quiet table for client dinner', 'confirmed', 'phone', '', 'Vikram Rao', NULL),
  ('res_sr_4', 'rest_spice_route', 'tbl_sr_1', 'TR-SR4D', 'Kavya Iyer', '9845091004', 2, current_date, '19:30', 60, 'Main Hall', 'anniversary', 'Window seating if possible', 'pending', 'online', '', '', NULL),
  ('res_sr_5', 'rest_spice_route', 'tbl_sr_6', 'TR-SR5E', 'Nikhil Sharma', '9845091005', 7, current_date + 1, '20:00', 90, 'AC Lounge', 'family', 'High chair for toddler', 'confirmed', 'online', '', 'Meera Deshmukh', NULL),
  ('res_sr_6', 'rest_spice_route', 'tbl_sr_4', 'TR-SR6F', 'Tanvi Deshpande', '9845091006', 5, current_date - 1, '20:00', 75, 'Rooftop', '', '', 'completed', 'online', '', 'Deepak Nair', now() - interval '1 day'),
  ('res_bc_1', 'rest_brew_crumb', 'tbl_bc_1', 'TR-BC1A', 'Siddharth Rao', '9820092001', 2, current_date, '18:30', 60, 'Indoor Bar', 'business', 'Power outlet seat', 'seated', 'walk_in', '', 'Kabir Malhotra', now() - interval '25 minutes'),
  ('res_bc_2', 'rest_brew_crumb', 'tbl_bc_3', 'TR-BC2B', 'Nandini Desai', '9820092002', 4, current_date, '19:30', 75, 'Patio', 'birthday', 'Outdoor fairy light table', 'confirmed', 'online', '', 'Ananya Kapoor', NULL),
  ('res_bc_3', 'rest_brew_crumb', 'tbl_bc_4', 'TR-BC3C', 'Rhea Kapoor', '9820092003', 3, current_date, '20:30', 75, 'Patio', '', 'Oat milk latte pre-note', 'pending', 'online', '', '', NULL),
  ('res_bc_4', 'rest_brew_crumb', 'tbl_bc_6', 'TR-BC4D', 'Devansh Shah', '9820092004', 6, current_date + 1, '12:30', 75, 'Mezzanine', 'business', 'Team brunch meeting', 'confirmed', 'phone', '', 'Kabir Malhotra', NULL),
  ('res_bc_5', 'rest_brew_crumb', 'tbl_bc_5', 'TR-BC5E', 'Isha Nair', '9820092005', 5, current_date - 1, '17:30', 75, 'Mezzanine', 'family', '', 'completed', 'online', '', 'Kabir Malhotra', now() - interval '1 day'),
  ('res_nb_1', 'rest_nizams_biryani', 'tbl_nb_1', 'TR-NB1A', 'Harshvardhan Reddy', '9849093001', 4, current_date, '19:00', 75, 'Main Hall', 'family', 'Extra mirchi ka salan', 'seated', 'online', '', 'Zoya Mirza', now() - interval '42 minutes'),
  ('res_nb_2', 'rest_nizams_biryani', 'tbl_nb_3', 'TR-NB2B', 'Mirza Family', '9849093002', 6, current_date, '20:30', 90, 'Family Room', 'anniversary', 'Traditional dum handi service', 'confirmed', 'phone', '', 'Farhan Siddiqui', NULL),
  ('res_nb_3', 'rest_nizams_biryani', 'tbl_nb_4', 'TR-NB3C', 'Sandeep Varma', '9849093003', 8, current_date, '21:15', 90, 'Family Room', 'business', 'Group dinner platter', 'pending', 'online', '', '', NULL),
  ('res_nb_4', 'rest_nizams_biryani', 'tbl_nb_2', 'TR-NB4D', 'Anjali Rao', '9849093004', 3, current_date + 1, '13:00', 75, 'Main Hall', '', '', 'confirmed', 'online', '', 'Zoya Mirza', NULL),
  ('res_nb_5', 'rest_nizams_biryani', 'tbl_nb_5', 'TR-NB5E', 'Sameer Ali', '9849093005', 2, current_date - 1, '20:00', 60, 'Courtyard', '', '', 'completed', 'online', '', 'Zoya Mirza', now() - interval '1 day')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.walkin_waitlist (
  id, restaurant_id, customer_name, customer_phone, party_size, seating_preference,
  quoted_wait_minutes, position_number, status, note, notified_at
) VALUES
  ('wl_sr_1', 'rest_spice_route', 'Shreya Joshi', '9845094001', 2, 'Main Hall', 10, 1, 'notified', 'Prefers quiet corner', now() - interval '3 minutes'),
  ('wl_sr_2', 'rest_spice_route', 'Karthik Hegde', '9845094002', 4, 'Rooftop', 20, 2, 'waiting', 'Happy to take AC Lounge if faster', NULL),
  ('wl_sr_3', 'rest_spice_route', 'Pooja Verma', '9845094003', 5, 'AC Lounge', 30, 3, 'waiting', 'Senior citizen in party', NULL),
  ('wl_bc_1', 'rest_brew_crumb', 'Aditi Kulkarni', '9820095001', 2, 'Patio', 15, 1, 'notified', 'Near plants please', now() - interval '2 minutes'),
  ('wl_bc_2', 'rest_brew_crumb', 'Rohan Mehta', '9820095002', 3, 'Indoor Bar', 20, 2, 'waiting', 'Quick coffee & sandwich', NULL),
  ('wl_bc_3', 'rest_brew_crumb', 'Maya Thomas', '9820095003', 4, 'Mezzanine', 25, 3, 'waiting', 'Birthday pastry ordered', NULL),
  ('wl_nb_1', 'rest_nizams_biryani', 'Vivek Naidu', '9849096001', 4, 'Main Hall', 15, 1, 'notified', 'Ready for handi table', now() - interval '4 minutes'),
  ('wl_nb_2', 'rest_nizams_biryani', 'Farah Khan', '9849096002', 6, 'Family Room', 25, 2, 'waiting', 'Need baby chair', NULL),
  ('wl_nb_3', 'rest_nizams_biryani', 'Pranav Rao', '9849096003', 2, 'Courtyard', 10, 3, 'waiting', 'Outdoor preferred', NULL)
ON CONFLICT (id) DO NOTHING;

COMMIT;




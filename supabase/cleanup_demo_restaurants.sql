-- =============================================================================
-- ThaliDesk — Cleanup Demo Showcase Tenants ONLY
-- =============================================================================
-- Safely deletes ONLY the 3 showcase demo restaurants and their dependent rows.
-- Leaves all real paying client restaurants, auth.users, and super_admin staff untouched.
-- =============================================================================

BEGIN;

DELETE FROM public.customer_feedback
WHERE restaurant_id IN ('rest_spice_route', 'rest_brew_crumb', 'rest_nizams_biryani');

DELETE FROM public.orders
WHERE restaurant_id IN ('rest_spice_route', 'rest_brew_crumb', 'rest_nizams_biryani');

DELETE FROM public.coupons
WHERE restaurant_id IN ('rest_spice_route', 'rest_brew_crumb', 'rest_nizams_biryani');

DELETE FROM public.restaurant_tables
WHERE restaurant_id IN ('rest_spice_route', 'rest_brew_crumb', 'rest_nizams_biryani');

DELETE FROM public.menu_items
WHERE restaurant_id IN ('rest_spice_route', 'rest_brew_crumb', 'rest_nizams_biryani');

DELETE FROM public.categories
WHERE restaurant_id IN ('rest_spice_route', 'rest_brew_crumb', 'rest_nizams_biryani');

-- Also remove any demo-scoped owner assignments (never touches super_admin rows where restaurant_id IS NULL)
DELETE FROM public.restaurant_staff
WHERE role = 'owner'
  AND restaurant_id IN ('rest_spice_route', 'rest_brew_crumb', 'rest_nizams_biryani');

DELETE FROM public.restaurants
WHERE id IN ('rest_spice_route', 'rest_brew_crumb', 'rest_nizams_biryani');

COMMIT;

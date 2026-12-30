import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { createSeedData } from '@/src/data/seed';
import { sanitizeSlug } from '@/src/lib/billing';
import { sanitizeText } from '@/src/lib/security';
import {
  mapCategoryFromRow,
  mapCouponFromRow,
  mapMenuItemFromRow,
  mapRestaurantFromRow,
  type CategoryRow,
  type CouponRow,
  type MenuItemRow,
  type RestaurantRow,
} from '@/src/lib/supabaseMappers';
import type { Restaurant } from '@/src/types';

const PUBLIC_CACHE_HEADER = 'public, s-maxage=60, stale-while-revalidate=300';

function readServerSupabaseConfig(): { url: string; anonKey: string } | null {
  const url = (
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL ||
    ''
  ).trim();
  const anonKey = (
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    ''
  ).trim();
  if (!url || !anonKey || anonKey.length < 20) return null;
  try {
    new URL(url);
    return { url, anonKey };
  } catch {
    return null;
  }
}

function toPublicRestaurant(r: Restaurant) {
  // Strip private operational secrets such as dineInPin from public menu responses.
  const { dineInPin: _omitPin, ...safeRestaurant } = r;
  return safeRestaurant;
}

export async function GET(req: NextRequest) {
  const rawSlug = req.nextUrl.searchParams.get('slug') || '';
  const slug = sanitizeSlug(sanitizeText(rawSlug, 80));

  if (!slug) {
    return NextResponse.json(
      { error: 'Missing or invalid restaurant slug.', code: 'MISSING_SLUG' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const supabaseConfig = readServerSupabaseConfig();
  if (!supabaseConfig) {
    const seed = createSeedData();
    const restaurant = seed.restaurants.find((r) => r.slug === slug && r.isActive);
    if (!restaurant) {
      return NextResponse.json(
        { error: 'Restaurant not found.', code: 'NOT_FOUND' },
        { status: 404, headers: { 'Cache-Control': PUBLIC_CACHE_HEADER } }
      );
    }
    const categories = seed.categories
      .filter((c) => c.restaurantId === restaurant.id)
      .sort((a, b) => a.sortOrder - b.sortOrder);
    const menuItems = seed.menuItems.filter((m) => m.restaurantId === restaurant.id);
    const coupons = (seed.coupons ?? []).filter(
      (c) => c.restaurantId === restaurant.id && c.isActive
    );

    return NextResponse.json(
      {
        mode: 'demo',
        restaurant: toPublicRestaurant(restaurant),
        categories,
        menuItems,
        coupons,
      },
      {
        status: 200,
        headers: {
          'Cache-Control': PUBLIC_CACHE_HEADER,
        },
      }
    );
  }

  const supabase = createClient(supabaseConfig.url, supabaseConfig.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: restRow, error: restError } = await supabase
    .from('restaurants')
    .select('*')
    .eq('slug', slug)
    .eq('is_active', true)
    .maybeSingle();

  if (restError || !restRow) {
    return NextResponse.json(
      { error: 'Restaurant not found.', code: 'NOT_FOUND' },
      { status: 404, headers: { 'Cache-Control': PUBLIC_CACHE_HEADER } }
    );
  }

  const restaurant = mapRestaurantFromRow(restRow as RestaurantRow);
  const [catRes, menuRes, couponRes] = await Promise.all([
    supabase
      .from('categories')
      .select('*')
      .eq('restaurant_id', restaurant.id)
      .order('sort_order', { ascending: true }),
    supabase.from('menu_items').select('*').eq('restaurant_id', restaurant.id),
    supabase
      .from('coupons')
      .select('*')
      .eq('restaurant_id', restaurant.id)
      .eq('is_active', true),
  ]);

  return NextResponse.json(
    {
      mode: 'cloud',
      restaurant: toPublicRestaurant(restaurant),
      categories: ((catRes.data ?? []) as CategoryRow[]).map(mapCategoryFromRow),
      menuItems: ((menuRes.data ?? []) as MenuItemRow[]).map(mapMenuItemFromRow),
      coupons: ((couponRes.data ?? []) as CouponRow[]).map(mapCouponFromRow),
    },
    {
      status: 200,
      headers: {
        'Cache-Control': PUBLIC_CACHE_HEADER,
      },
    }
  );
}

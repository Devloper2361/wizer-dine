import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import {
  resolveActiveTableByToken,
  sanitizeTableToken,
  sanitizeText,
} from '@/src/lib/security';
import { readServerSupabaseConfig } from '@/src/lib/supabase';
import { assertTenantFeatureEnabled } from '@/src/lib/featureGuard';
import { createSeedData } from '@/src/data/seed';

export async function GET(req: NextRequest) {
  const restaurantId = sanitizeText(req.nextUrl.searchParams.get('restaurantId'), 80);
  const qrToken = sanitizeTableToken(req.nextUrl.searchParams.get('t'));

  if (!restaurantId) {
    return NextResponse.json(
      { valid: false, error: 'Missing restaurantId.' },
      { status: 400 }
    );
  }

  // Strictly enforce channel_qr_dinein FIRST — never leak table numbers, labels, or tokens when OFF.
  const featureGate = await assertTenantFeatureEnabled(restaurantId, 'channel_qr_dinein');
  if (!featureGate.allowed) {
    return featureGate.response;
  }

  if (!qrToken || qrToken.length < 12) {
    return NextResponse.json(
      { valid: false, error: 'Invalid or expired table QR. Please scan the QR code on your table.' },
      { status: 400 }
    );
  }

  const supabaseConfig = readServerSupabaseConfig();
  if (!supabaseConfig) {
    const seed = createSeedData();
    const restaurant = seed.restaurants.find((r) => r.id === restaurantId && r.isActive);
    const table = resolveActiveTableByToken({
      tables: seed.tables,
      restaurantId,
      tableToken: qrToken,
    });
    if (!restaurant || !table) {
      return NextResponse.json(
        {
          mode: 'local',
          valid: null,
          error: 'Invalid or expired table QR. Please scan the QR code on your table.',
        },
        { status: 200 }
      );
    }
    return NextResponse.json(
      {
        mode: 'local',
        valid: true,
        table: {
          id: table.id,
          restaurantId: table.restaurantId,
          tableNumber: table.tableNumber,
          isActive: Boolean(table.isActive),
          requireDineInPin: Boolean(restaurant.requireDineInPin),
        },
      },
      { status: 200 }
    );
  }

  const supabase = createClient(supabaseConfig.url, supabaseConfig.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data, error } = await supabase.rpc('resolve_public_table_qr', {
    p_restaurant_id: restaurantId,
    p_qr_token: qrToken,
  });

  if (error || !data) {
    return NextResponse.json(
      { valid: false, error: 'Invalid or expired table QR. Please scan the QR code on your table.' },
      { status: 404 }
    );
  }

  const row = data as {
    id: string;
    restaurant_id: string;
    table_number: string;
    is_active: boolean;
    require_dine_in_pin?: boolean;
  };

  return NextResponse.json(
    {
      mode: 'supabase',
      valid: true,
      table: {
        id: row.id,
        restaurantId: row.restaurant_id,
        tableNumber: row.table_number,
        isActive: Boolean(row.is_active),
        requireDineInPin: Boolean(row.require_dine_in_pin),
      },
    },
    { status: 200 }
  );
}

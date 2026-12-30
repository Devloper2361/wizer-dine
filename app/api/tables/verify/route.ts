import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { sanitizeTableToken, sanitizeText } from '@/src/lib/security';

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

export async function GET(req: NextRequest) {
  const restaurantId = sanitizeText(req.nextUrl.searchParams.get('restaurantId'), 80);
  const qrToken = sanitizeTableToken(req.nextUrl.searchParams.get('t'));

  if (!restaurantId || !qrToken || qrToken.length < 12) {
    return NextResponse.json(
      { valid: false, error: 'Invalid or expired table QR. Please scan the QR code on your table.' },
      { status: 400 }
    );
  }

  const supabaseConfig = readServerSupabaseConfig();
  if (!supabaseConfig) {
    return NextResponse.json({ mode: 'local', valid: null }, { status: 200 });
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

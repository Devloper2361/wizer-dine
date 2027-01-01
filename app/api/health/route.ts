import { NextResponse } from 'next/server';
import { readServerSupabaseConfig } from '@/src/lib/supabase';

export async function GET() {
  const mode = readServerSupabaseConfig() ? 'cloud' : 'demo';
  return NextResponse.json(
    {
      status: 'ok',
      mode,
    },
    {
      status: 200,
      headers: {
        'Cache-Control': 'no-store',
      },
    }
  );
}

import { NextResponse } from 'next/server';

function isCloudConfigured(): boolean {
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
  if (!url || !anonKey || anonKey.length < 20) return false;
  try {
    new URL(url);
    return true;
  } catch {
    return false;
  }
}

export async function GET() {
  const mode = isCloudConfigured() ? 'cloud' : 'demo';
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

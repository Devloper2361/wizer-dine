import { NextRequest, NextResponse } from 'next/server';
import {
  getActiveImpersonationSession,
  IMPERSONATION_COOKIE_NAME,
  parseImpersonationCookie,
} from '@/src/lib/impersonation';

export async function GET(req: NextRequest) {
  const rawCookie = req.cookies.get(IMPERSONATION_COOKIE_NAME)?.value;
  const parsedCookie = parseImpersonationCookie(rawCookie);
  const session = getActiveImpersonationSession(parsedCookie);

  const res = NextResponse.json(
    { session },
    { status: 200, headers: { 'Cache-Control': 'no-store' } }
  );

  if (rawCookie && !session) {
    res.cookies.set(IMPERSONATION_COOKIE_NAME, '', {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 0,
      secure: process.env.NODE_ENV === 'production',
    });
  }

  return res;
}

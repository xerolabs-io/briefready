import { NextResponse } from 'next/server';
import { DEMO_COOKIE_NAME } from '@/lib/demo-cookie';
import {
  enforceSameOrigin,
  toSecurityErrorResponse,
} from '@/lib/security/request-guard';

export async function POST(request: Request) {
  try {
    enforceSameOrigin(request);

    const response = NextResponse.json({ ok: true });
    response.cookies.set(DEMO_COOKIE_NAME, '', {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 0,
    });
    return response;
  } catch (error) {
    return toSecurityErrorResponse(error);
  }
}

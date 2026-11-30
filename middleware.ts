import { NextRequest, NextResponse } from 'next/server';
import { createRemoteJWKSet, jwtVerify } from 'jose';

export const config = { matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'] };

export async function middleware(req: NextRequest) {
  if (process.env.NODE_ENV === 'development') {
    const devEmail = process.env.DEV_USER_EMAIL ?? 'dev@example.com';
    const res = NextResponse.next();
    res.headers.set('x-user-email', devEmail);
    return res;
  }

  // time-log の受け取り（POST だけ）も agent token 認証。GET は下の JWT 検証を通す
  if (req.method === 'POST' && req.nextUrl.pathname === '/api/timelog') {
    return NextResponse.next();
  }
  // Digest の PC 側（synapse_sync.py）も agent token 認証。各ハンドラで X-Agent-Token を確かめる
  if (req.nextUrl.pathname === '/api/digest/agent' || req.nextUrl.pathname.startsWith('/api/digest/agent/')) {
    return NextResponse.next();
  }

  // CF Access adds the JWT as a header for navigation requests, but for
  // AJAX/fetch requests it may only set the CF_Authorization cookie instead.
  const token = req.headers.get('cf-access-jwt-assertion')
    || req.cookies.get('CF_Authorization')?.value;
  if (!token) {
    return new NextResponse('Unauthorized', { status: 403 });
  }

  const teamDomain = process.env.TEAM_DOMAIN!;
  const audience = process.env.ACCESS_AUD!;

  try {
    const jwks = createRemoteJWKSet(new URL(`${teamDomain}/cdn-cgi/access/certs`));
    const { payload } = await jwtVerify(token, jwks, { audience: audience });
    const email = payload.email as string | undefined;
    if (!email) return new NextResponse('Unauthorized', { status: 403 });

    const res = NextResponse.next();
    res.headers.set('x-user-email', email);
    return res;
  } catch {
    return new NextResponse('Unauthorized', { status: 403 });
  }
}

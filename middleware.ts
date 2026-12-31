import { NextRequest, NextResponse } from 'next/server';
import { createRemoteJWKSet, errors, jwtVerify, type JWTVerifyGetKey } from 'jose';

export const config = { matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'] };

// 鍵の一覧はリクエストごとに取り直さず、isolate 内で使い回す（古くなれば jose が取り直す）
let jwks: JWTVerifyGetKey | undefined;

// 鍵を取れなかった失敗。トークンが悪い時（合う鍵が無い・知らない方式）とは分ける
class KeysUnavailable extends Error {}
const getKey: JWTVerifyGetKey = async (header, token) => {
  jwks ??= createRemoteJWKSet(new URL(`${process.env.TEAM_DOMAIN}/cdn-cgi/access/certs`));
  try {
    return await jwks(header, token);
  } catch (e) {
    if (e instanceof errors.JWKSNoMatchingKey || e instanceof errors.JWKSMultipleMatchingKeys || e instanceof errors.JOSENotSupported) throw e;
    throw new KeysUnavailable();
  }
};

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

  const audience = process.env.ACCESS_AUD!;

  try {
    const { payload } = await jwtVerify(token, getKey, { audience: audience });
    const email = payload.email as string | undefined;
    if (!email) return new NextResponse('Unauthorized', { status: 403 });

    const res = NextResponse.next();
    res.headers.set('x-user-email', email);
    return res;
  } catch (e) {
    // 確かめられない時も通さない。ログイン切れ（403）ではなく、やり直せる失敗として返す
    if (e instanceof KeysUnavailable) {
      return new NextResponse('Service Unavailable', { status: 503, headers: { 'Retry-After': '5', 'Cache-Control': 'no-store' } });
    }
    return new NextResponse('Unauthorized', { status: 403 });
  }
}

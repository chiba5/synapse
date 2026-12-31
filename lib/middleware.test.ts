import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { exportJWK, generateKeyPair, SignJWT, type JWK } from 'jose';

// middleware.ts の守り。vitest の include が lib/** なのでここに置く
const TEAM = 'https://team.example.test';
const AUD = 'aud-synapse';
type Key = Awaited<ReturnType<typeof generateKeyPair>>['privateKey'];
let good: Key, stranger: Key, jwk: JWK;

beforeAll(async () => {
  const a = await generateKeyPair('RS256');
  good = a.privateKey;
  jwk = { ...(await exportJWK(a.publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' };
  stranger = (await generateKeyPair('RS256')).privateKey;
});

const sign = (o: { key?: Key; aud?: string; exp?: string; kid?: string; email?: string | null } = {}) =>
  new SignJWT(o.email === null ? {} : { email: o.email ?? 'me@example.test' })
    .setProtectedHeader({ alg: 'RS256', kid: o.kid ?? 'k1' })
    .setAudience(o.aud ?? AUD).setIssuedAt().setExpirationTime(o.exp ?? '5m')
    .sign(o.key ?? good);

const keysOk = async () => Response.json({ keys: [jwk] });
const certs = vi.fn<() => Promise<Response>>(keysOk);
let run: (token?: string, path?: string, headers?: Record<string, string>) => Promise<Response>;

beforeEach(async () => {
  vi.resetModules(); // 鍵の控えをテストごとに空にする
  vi.stubEnv('NODE_ENV', 'production');
  vi.stubEnv('TEAM_DOMAIN', TEAM);
  vi.stubEnv('ACCESS_AUD', AUD);
  certs.mockReset().mockImplementation(keysOk);
  vi.stubGlobal('fetch', certs);
  const { middleware } = await import('../middleware');
  run = (token, path = '/digest', headers = {}) =>
    middleware(new NextRequest(`https://app.example.test${path}`, { headers: token ? { 'cf-access-jwt-assertion': token, ...headers } : headers }));
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

const passed = (r: Response) => r.headers.get('x-middleware-next') === '1';
async function expectDenied(p: Promise<Response>, status: number) {
  const r = await p;
  expect(passed(r)).toBe(false);
  expect(r.headers.get('x-user-email')).toBeNull();
  expect(r.status).toBe(status);
  return r;
}

describe('middleware：通す・通さない', () => {
  it('正しいトークンは通す（Cookie でも）', async () => {
    const t = await sign();
    const r = await run(t);
    expect(passed(r)).toBe(true);
    expect(r.headers.get('x-user-email')).toBe('me@example.test');
    expect(passed(await run(undefined, '/digest', { cookie: `CF_Authorization=${t}` }))).toBe(true);
  });
  it('トークン無しは 403', async () => {
    await expectDenied(run(), 403);
    await expectDenied(run(undefined, '/api/timelog'), 403);
    await expectDenied(run(undefined, '/api/digest/agentx'), 403);
  });
  it('壊れたトークンは 403', async () => {
    await expectDenied(run('garbage'), 403);
    await expectDenied(run('a.b.c'), 403);
    const [h, p] = (await sign()).split('.');
    await expectDenied(run(`${h}.${p}.AAAA`), 403);
  });
  it('署名なし（alg: none）・共通鍵（HS256）のトークンは 403', async () => {
    const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString('base64url');
    const body = b64({ email: 'me@example.test', aud: AUD, exp: Math.floor(Date.now() / 1000) + 300 });
    await expectDenied(run(`${b64({ alg: 'none' })}.${body}.`), 403);
    const hs = await new SignJWT({ email: 'me@example.test' }).setProtectedHeader({ alg: 'HS256', kid: 'k1' })
      .setAudience(AUD).setExpirationTime('5m').sign(new TextEncoder().encode('x'.repeat(32)));
    await expectDenied(run(hs), 403);
  });
  it('別の鍵で署名したトークン・知らない kid は 403', async () => {
    await expectDenied(run(await sign({ key: stranger })), 403);
    await expectDenied(run(await sign({ key: stranger, kid: 'k2' })), 403);
  });
  it('期限切れは 403', async () => { await expectDenied(run(await sign({ exp: '-5m' })), 403); });
  it('別の宛先は 403', async () => { await expectDenied(run(await sign({ aud: 'aud-other' })), 403); });
  it('メールの無いトークンは 403', async () => { await expectDenied(run(await sign({ email: null })), 403); });
  it('TEAM_DOMAIN が無ければ 403', async () => {
    vi.stubEnv('TEAM_DOMAIN', '');
    await expectDenied(run(await sign()), 403);
  });
});

describe('middleware：鍵を取れない時は通さず、やり直せる失敗（503）と返す', () => {
  const failures: [string, () => Promise<Response>][] = [
    ['つながらない', async () => { throw new TypeError('fetch failed'); }],
    ['時間切れ', async () => { throw new DOMException('timeout', 'TimeoutError'); }],
    ['500 が返る', async () => new Response('oops', { status: 500 })],
    ['JSON でない', async () => new Response('<html>')],
    ['鍵の一覧の形でない', async () => Response.json({ nope: 1 })],
  ];
  it.each(failures)('%s', async (_name, fail) => {
    certs.mockImplementation(fail);
    const r = await expectDenied(run(await sign()), 503);
    expect(r.headers.get('retry-after')).toBeTruthy();
    expect(r.headers.get('cache-control')).toBe('no-store');
    // 鍵を取れない間も、だめなトークンは通らない
    for (const o of [{ exp: '-5m' }, { aud: 'aud-other' }, { key: stranger }]) {
      expect(passed(await run(await sign(o)))).toBe(false);
    }
    await expectDenied(run(), 403);
    await expectDenied(run('garbage'), 403);
  });
  it('取り直せたら次のリクエストは通る', async () => {
    certs.mockImplementationOnce(failures[0][1]);
    const t = await sign();
    await expectDenied(run(t), 503);
    expect(passed(await run(t))).toBe(true);
  });
});

describe('middleware：鍵の控え', () => {
  it('続けて来たリクエストで鍵を取り直さず、控えがある間も確かめは毎回する', async () => {
    const t = await sign();
    for (let i = 0; i < 3; i++) expect(passed(await run(t))).toBe(true);
    expect(certs).toHaveBeenCalledTimes(1);
    await expectDenied(run(await sign({ exp: '-5m' })), 403);
    await expectDenied(run(await sign({ aud: 'aud-other' })), 403);
    await expectDenied(run(await sign({ key: stranger })), 403);
  });
});

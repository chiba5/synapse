import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// 器の JS はビルドを通さない 1 つの即時関数なので、要る関数だけを本物のファイルから切り出して動かす
const src = readFileSync(fileURLToPath(new URL('../public/digest-app/app.js', import.meta.url)), 'utf8');
function cut(from: string, to: string) {
  const a = src.indexOf(from), b = src.indexOf(to, a);
  if (a < 0 || b < 0) throw new Error(`app.js に見つからない: ${from} … ${to}`);
  return src.slice(a, b);
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe('見た印（60% 以上が 1.5 秒）', () => {
  function setup(n = 2) {
    const mark = vi.fn();
    let fire: (es: unknown[]) => void = () => {};
    const node = (): Record<string, unknown> => ({ appendChild() {}, querySelector: () => null, classList: { add() {}, remove() {} } });
    const secs = Array.from({ length: n }, (_, i) => ({ ...node(), _it: { i } }));
    const deps: Record<string, unknown> = {
      el: node, svg: () => '', esc: String, $$: () => [], S: {}, TRACKERS: [],
      paintActs() {}, rememberLocal() {}, swipeable() {}, pullToRefresh() {},
      dress: (it: { i: number }) => secs[it.i],
      Tracker: function (this: Record<string, unknown>) { this.mark = mark; this.send = () => {}; },
      IntersectionObserver: class { constructor(cb: typeof fire) { fire = cb; } observe() {} disconnect() {} },
    };
    const code = cut('function Feed(host, opts)', 'Feed.prototype.setIdx') + 'Feed.prototype.setIdx = function () {};\n' +
      cut('Feed.prototype.destroy', '// 横に払う') + '\nreturn Feed;';
    const Feed = new Function(...Object.keys(deps), code)(...Object.values(deps));
    const feed = new Feed(node(), { items: secs.map((s) => s._it) });
    const see = (i: number, ratio: number) => fire([{ target: secs[i], isIntersecting: ratio > 0, intersectionRatio: ratio }]);
    return { mark, see, feed };
  }

  it('1.5 秒たたずに送ったスライドは見た事にしない', () => {
    const { mark, see } = setup();
    see(0, 0.6); see(0, 1); // 入ってきて、全部見えた
    vi.advanceTimersByTime(400);
    see(0, 0.95); see(0, 0.5); see(0, 0); // 送り始めて、離れた
    vi.advanceTimersByTime(5000);
    expect(mark).not.toHaveBeenCalled();
  });
  it('1.5 秒見たスライドは見た事にする（全部見えた時から数え直さない）', () => {
    const { mark, see } = setup();
    see(0, 0.6);
    vi.advanceTimersByTime(300); see(0, 1);
    vi.advanceTimersByTime(1199); expect(mark).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1); expect(mark).toHaveBeenCalledTimes(1);
    expect(mark).toHaveBeenCalledWith({ i: 0 }, 1);
  });
  it('さっと送った後に戻って 1.5 秒見れば、見た事にする', () => {
    const { mark, see } = setup();
    see(0, 1); vi.advanceTimersByTime(300); see(0, 0); see(1, 1);
    vi.advanceTimersByTime(300); see(1, 0); see(0, 1);
    vi.advanceTimersByTime(1500);
    expect(mark.mock.calls.map((c) => c[0].i)).toEqual([0]);
  });
  it('1.5 秒たたずに画面を閉じたら見た事にしない', () => {
    const { mark, see, feed } = setup();
    see(0, 1); vi.advanceTimersByTime(300); feed.destroy();
    vi.advanceTimersByTime(5000);
    expect(mark).not.toHaveBeenCalled();
  });
});

describe('getJSON', () => {
  type Init = { signal?: AbortSignal };
  type Out = { v?: unknown; e?: Error & { auth?: boolean; status?: number } };
  function call(fetch: unknown, onLine = true): Out {
    const getJSON = new Function('fetch', 'navigator', cut('function AuthErr()', 'function postJSON') + '\nreturn getJSON;')(fetch, { onLine });
    const o: Out = {};
    getJSON('/api/x').then((v: unknown) => { o.v = v; }, (e: Out['e']) => { o.e = e; });
    return o;
  }
  const untilAbort = (s?: AbortSignal) => new Promise<never>((_, no) => { s?.addEventListener('abort', () => no(s.reason)); });

  it('返事が来なければ、時間切れの失敗にする（ログイン切れとは言わない）', async () => {
    const o = call((_u: string, i: Init) => untilAbort(i.signal));
    await vi.advanceTimersByTimeAsync(15_000);
    expect(o.e).toBeUndefined(); // service worker が控えに切り替える 10 秒より長く待つ
    await vi.advanceTimersByTimeAsync(15_000);
    expect(o.e).toBeInstanceOf(Error);
    expect(o.e?.auth).toBeUndefined();
    expect(o.e?.message).toContain('返事がありません');
  });
  it('返事が途中で止まっても、時間切れの失敗にする', async () => {
    const o = call(async (_u: string, i: Init) => ({
      ok: true, status: 200, headers: new Headers({ 'content-type': 'application/json' }), json: () => untilAbort(i.signal),
    }));
    await vi.advanceTimersByTimeAsync(30_000);
    expect(o.e?.message).toContain('返事がありません');
  });
  it('返事が来れば中身を返し、待ちを残さない', async () => {
    const o = call(async () => Response.json({ a: 1 }));
    await vi.advanceTimersByTimeAsync(0);
    expect(o.v).toEqual({ a: 1 });
    expect(vi.getTimerCount()).toBe(0);
  });
  it('403 とつながらない時はログイン切れ、圏外と 503 は違う', async () => {
    const refused = async () => { throw new TypeError('Failed to fetch'); };
    const auth = call(async () => new Response('Unauthorized', { status: 403 }));
    const cors = call(refused);
    const off = call(refused, false);
    const busy = call(async () => new Response('x', { status: 503 }));
    await vi.advanceTimersByTimeAsync(0);
    expect(auth.e?.auth).toBe(true);
    expect(cors.e?.auth).toBe(true);
    expect(off.e).toBeInstanceOf(TypeError);
    expect(busy.e?.auth).toBeUndefined();
    expect(busy.e?.status).toBe(503);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('読み込みと、古い中身・失敗の知らせ', () => {
  const DAYS = ['2026-12-25', '2026-12-24', '2026-12-23', '2026-12-22'];
  type Page = { day: string; own: string; made: string; html: string; fallback?: boolean };
  const inbox = (made = '2026-12-25T12:00', more: Partial<Page> = {}): Page => ({ day: 'inbox', own: '2026-12-25', made, html: 'x', ...more });
  // answer(パス) が getJSON の返事になる
  function setup(answer: (path: string) => unknown, { cur = 'home', onLine = true } = {}) {
    vi.setSystemTime(new Date('2026-12-25T12:10:00+09:00'));
    const asked: string[] = [], toasts: string[] = [], lines: Record<string, string> = {};
    const render = { home: vi.fn(), days: vi.fn(), saved: vi.fn(), tried: vi.fn() };
    const deps: Record<string, unknown> = {
      getJSON: async (u: string) => { const p = u.replace('/api/digest/', ''); asked.push(p); return answer(p); },
      API: { page: (d: string) => '/api/digest/page/' + d, days: '/api/digest/days', saved: '/api/digest/saved', trial: '/api/digest/trial' },
      DAY_RE: /^\d{4}-\d{2}-\d{2}$/, parse: (p: Page) => p, cachePut() {}, paintActs() {}, refreshSavedBadge() {}, buzz() {},
      md: (d: string) => +d.slice(5, 7) + '/' + +d.slice(8, 10), toast: (s: string) => toasts.push(s), RENDER: render, cur, reader: null, document: {},
      views: { home: 'home', days: {}, saved: {}, tried: {} }, setNote: (v: string, s: string) => { lines[v] = s; }, navigator: { onLine },
    };
    const code = "var DAYS = [], PAGES = {}, STATE = { saved: {}, trial: {} }, homeKey = '';\n" + cut('function loadPage', 'function boot()') +
      "\nreturn { loadPage, loadDays, refreshAll, daysNote: typeof daysNote === 'function' ? daysNote : null };";
    return { ...new Function(...Object.keys(deps), code)(...Object.values(deps)), asked, toasts, lines, render };
  }
  const ok = (p: string) => (p === 'days' ? { days: DAYS } : p === 'page/inbox' ? inbox() : p.startsWith('page/') ? { ...inbox(), day: p.slice(5) } : {});
  const never = () => new Promise(() => {});
  const down = () => { throw new Error('HTTP 503'); };
  const settle = () => vi.advanceTimersByTimeAsync(0);

  it('引っ張って更新は今日の分まで待ち、残りの日は裏で 2 本ずつ読む', async () => {
    const t = setup((p) => (/^page\/2026-12-2[234]$/.test(p) ? never() : ok(p)));
    t.refreshAll(); await settle();
    expect(t.toasts).toEqual(['新しくしました']);
    expect(t.asked.filter((p) => p.startsWith('page/2026'))).toEqual(['page/2026-12-25', 'page/2026-12-24', 'page/2026-12-23']);
  });
  it('今日の分が来るまでは「新しくしました」と言わない', async () => {
    const t = setup((p) => (p === 'page/2026-12-25' ? never() : ok(p)));
    t.refreshAll(); await settle();
    expect(t.toasts).toEqual([]);
  });
  it('残りの日も最後まで読む', async () => {
    const t = setup(ok);
    t.refreshAll(); await settle();
    expect(t.asked.filter((p) => p.startsWith('page/2026')).sort()).toEqual(DAYS.map((d) => 'page/' + d).sort());
  });
  it('続けて引っ張ったら、前の回の残りはもう読まない', async () => {
    const go: (() => void)[] = [];
    const t = setup((p) => (/^page\/2026-12-2[234]$/.test(p) ? new Promise((r) => { go.push(() => r(ok(p))); }) : ok(p)));
    t.refreshAll(); await settle();
    t.refreshAll(); await settle();
    go.splice(0, 2).forEach((f) => f()); await settle();
    expect(t.asked.filter((p) => p === 'page/2026-12-22')).toHaveLength(0);
    while (go.length) { go.shift()!(); await settle(); }
    expect(t.asked.filter((p) => p === 'page/2026-12-22')).toHaveLength(1);
  });

  it('保存の印か日の一覧だけ読めなかった時は「新しくしました」と言わない', async () => {
    for (const bad of ['saved', 'days', 'page/2026-12-25']) {
      const t = setup((p) => (p === bad ? down() : ok(p)));
      t.refreshAll(); await settle();
      expect(t.toasts).toEqual(['一部を読み込めませんでした']);
    }
  });
  it('入口を読めなければ、いつの中身かを 1 行で出し、読めたら消す', async () => {
    let bad = false;
    const t = setup((p) => (bad && p === 'page/inbox' ? down() : ok(p)));
    await t.loadPage('inbox'); expect(t.lines.home).toBe('');
    bad = true; await t.loadPage('inbox').catch(() => {});
    expect(t.lines.home).toBe('新しい中身を読めていません（12/25 12:00 の分）');
    bad = false; await t.loadPage('inbox'); expect(t.lines.home).toBe('');
  });
  it('圏外や古すぎる入口は、返事が 200 でも端末の控えとみなす', async () => {
    const off = setup(ok, { onLine: false });
    off.refreshAll(); await settle();
    expect(off.lines.home).toContain('12/25 12:00 の分');
    expect(off.toasts).toEqual(['新しい中身を読めませんでした']);
    const old = setup((p) => (p === 'page/inbox' ? inbox('2026-12-25T07:30') : ok(p)));
    await old.loadPage('inbox');
    expect(old.lines.home).toContain('12/25 7:30 の分');
  });
  it('ログイン切れと、溜まった分の代わりにブリーフが出ている時は、そう言う', async () => {
    let auth = false;
    const t = setup((p) => { if (auth) throw { auth: true }; return p === 'page/inbox' ? inbox('', { day: '2026-12-24', own: '2026-12-24', fallback: true }) : ok(p); });
    await t.loadPage('inbox');
    expect(t.lines.home).toBe('まだ見ていない分が届いていないので，12/24 のブリーフです');
    auth = true; await t.loadPage('inbox').catch(() => {});
    expect(t.lines.home).toBe('ログインが切れています（12/24 の分）');
  });
  it('日の一覧に失敗したら画面を描き直し、30 秒たてば開いた時に読み直す', async () => {
    let bad = true;
    const t = setup((p) => (bad && p === 'days' ? down() : ok(p)), { cur: 'days' });
    t.render.days.mockImplementation(() => { t.loadDays(); }); // 本物の RENDER.days も描くたびに呼ぶ
    t.loadDays(); await settle();
    expect(t.render.days).toHaveBeenCalledTimes(1);
    expect(t.asked).toEqual(['days']); // 失敗 → 描き直し → 取り直し、と回り続けない
    expect(t.daysNote()).not.toBe('');
    bad = false; vi.advanceTimersByTime(31_000); t.loadDays(); await settle();
    expect(t.asked.length).toBeGreaterThan(1);
    expect(t.daysNote()).toBe('');
  });
});

describe('時間の記録への道', () => {
  it('アプリの設定に、アプリの中で開くリンクがある', () => {
    const settings = cut('RENDER.settings = function', 'function set(k, val)');
    expect(settings).toMatch(/<a href="\/timelog">時間の記録/);
    const m = JSON.parse(readFileSync(fileURLToPath(new URL('../public/manifest.json', import.meta.url)), 'utf8'));
    expect('/timelog'.startsWith(m.scope ?? m.start_url.replace(/[^/]*$/, ''))).toBe(true);
  });
});

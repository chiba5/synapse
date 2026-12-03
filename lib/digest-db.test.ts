import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Supabase の代わり：表ごとの行を持ち、使っている絞り込みだけを本物と同じ向きで効かせる
type Row = Record<string, unknown>;
const tables: Record<string, Row[]> = {};

function query(table: string) {
  let out = [...(tables[table] ?? [])];
  let deleting = false;
  const keep = (pred: (r: Row) => boolean) => {
    out = out.filter(pred);
    return q;
  };
  const q = {
    select: () => q,
    upsert: (row: Row) => {
      tables[table] = [...(tables[table] ?? []).filter((r) => r.day !== row.day), row];
      return Promise.resolve({ error: null });
    },
    delete: () => {
      deleting = true;
      return q;
    },
    order: (col: string, opts: { ascending: boolean }) => {
      out.sort((a, b) => {
        const x = String(a[col]);
        const y = String(b[col]);
        return (x < y ? -1 : x > y ? 1 : 0) * (opts.ascending ? 1 : -1);
      });
      return q;
    },
    limit: (n: number) => {
      out = out.slice(0, n);
      return q;
    },
    is: (col: string, v: unknown) => keep((r) => (r[col] ?? null) === v),
    not: (col: string, _op: string, v: unknown) => keep((r) => (r[col] ?? null) !== v),
    lt: (col: string, v: string) => keep((r) => String(r[col]) < v),
    then: (resolve: (r: { data: Row[]; error: null }) => unknown) => {
      if (deleting) tables[table] = (tables[table] ?? []).filter((r) => !out.includes(r));
      return resolve({ data: out, error: null });
    },
  };
  return q;
}

vi.mock('./supabase', () => ({
  getServiceClient: () => ({ from: (t: string) => query(t) }),
}));
vi.mock('@cloudflare/next-on-pages', () => ({
  getRequestContext: () => {
    throw new Error('no request context in tests');
  },
}));

const { currentState, saveDigest } = await import('./digest-db');
const { INBOX_DAY, KEEP_DAYS, cutoffDay } = await import('./digest');

function daysFrom(first: string, n: number): string[] {
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(`${first}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + i);
    return d.toISOString().slice(0, 10);
  });
}

beforeEach(() => {
  for (const k of Object.keys(tables)) delete tables[k];
});
afterEach(() => {
  vi.useRealTimers();
});

describe('currentState', () => {
  it('keeps the marks of every kept day even when the inbox row exists', async () => {
    // 上げた後に残るのは「今日から 7 日」＋入口（番兵の日）の 8 行
    const days = daysFrom(cutoffDay('2026-12-03'), KEEP_DAYS);
    tables.digest_days = [
      ...days.map((day) => ({ day, saved: { [`${day}/1`]: { cat: '2' } }, trial: {} })),
      { day: INBOX_DAY, saved: {}, trial: {} },
    ];
    tables.digest_events = [];
    const st = await currentState();
    expect(Object.keys(st.saved).sort()).toEqual(days.map((d) => `${d}/1`));
  });
});

describe('saveDigest', () => {
  it('saving the inbox prunes days and media older than 7 days from today (JST), and keeps the inbox', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-02T16:00:00Z')); // JST 12/03 01:00
    tables.digest_days = daysFrom('2026-11-25', 9).map((day) => ({ day, html: 'x', saved: {}, trial: {} }));
    const old = new Date(Date.now() - 31 * 864e5).toISOString();
    tables.digest_events = [
      { id: 1, created_at: old, pulled_at: old }, // 取り込み済みで 30 日超 → 消す
      { id: 2, created_at: old, pulled_at: null }, // 未取り込み → 古くても残す
    ];
    const media = ['digest/2026-11-26/m/a.mp4', 'digest/2026-11-27/m/b.mp4', 'chat/x.png'];
    const deleted: string[] = [];
    const bucket = {
      put: async () => undefined,
      list: async () => ({ objects: media.map((key) => ({ key })), truncated: false }),
      delete: async (keys: string[]) => {
        deleted.push(...keys);
      },
    };

    const r = await saveDigest({ day: INBOX_DAY, html: '<p>inbox</p>', saved: {}, trial: {} }, bucket);

    expect(r).toEqual({ cutoff: '2026-11-27', removed: 1 });
    expect(tables.digest_days.map((d) => d.day).sort()).toEqual([...daysFrom('2026-11-27', 7), INBOX_DAY]);
    expect(tables.digest_events.map((e) => e.id)).toEqual([2]);
    expect(deleted).toEqual(['digest/2026-11-26/m/a.mp4']);
  });
});

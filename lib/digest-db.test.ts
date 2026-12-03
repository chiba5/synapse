import { describe, it, expect, vi, beforeEach } from 'vitest';

// Supabase の代わり：表ごとの行を持ち、order/limit/is だけを本物と同じ向きで効かせる
type Row = Record<string, unknown>;
const tables: Record<string, Row[]> = {};

function query(rows: Row[]) {
  let out = [...rows];
  const q = {
    select: () => q,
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
    is: (col: string, v: unknown) => {
      out = out.filter((r) => (r[col] ?? null) === v);
      return q;
    },
    then: (resolve: (r: { data: Row[]; error: null }) => unknown) => resolve({ data: out, error: null }),
  };
  return q;
}

vi.mock('./supabase', () => ({
  getServiceClient: () => ({ from: (t: string) => query(tables[t] ?? []) }),
}));
vi.mock('@cloudflare/next-on-pages', () => ({
  getRequestContext: () => {
    throw new Error('no request context in tests');
  },
}));

const { currentState } = await import('./digest-db');
const { INBOX_DAY, KEEP_DAYS, cutoffDay } = await import('./digest');

beforeEach(() => {
  for (const k of Object.keys(tables)) delete tables[k];
});

describe('currentState', () => {
  it('keeps the marks of every kept day even when the inbox row exists', () => {
    // 上げた後に残るのは「今日から 7 日」＋入口（番兵の日）の 8 行
    const today = '2026-12-03';
    const oldest = cutoffDay(today);
    const days = Array.from({ length: KEEP_DAYS }, (_, i) => {
      const d = new Date(`${oldest}T00:00:00Z`);
      d.setUTCDate(d.getUTCDate() + i);
      return d.toISOString().slice(0, 10);
    });
    tables.digest_days = [
      ...days.map((day) => ({ day, saved: { [`${day}/1`]: { cat: '2' } }, trial: {} })),
      { day: INBOX_DAY, saved: {}, trial: {} },
    ];
    tables.digest_events = [];
    return currentState().then((st) => {
      expect(Object.keys(st.saved).sort()).toEqual(days.map((d) => `${d}/1`));
    });
  });
});

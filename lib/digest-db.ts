import { getRequestContext } from '@cloudflare/next-on-pages';
import { getServiceClient } from './supabase';
import { INBOX_DAY, KEEP_DAYS, mergeState, retentionCutoff, staleMediaKeys, todayJst, type DigestEvent, type DigestPayload } from './digest';

// R2 の binding（wrangler.toml の FILES_BUCKET）。型は使う分だけ書く
type R2Obj = { key: string };
export type Bucket = {
  put(key: string, body: ReadableStream | ArrayBuffer | null, opts?: { httpMetadata?: { contentType?: string } }): Promise<unknown>;
  list(opts: { prefix: string; cursor?: string; limit?: number }): Promise<{ objects: R2Obj[]; truncated: boolean; cursor?: string }>;
  delete(keys: string[]): Promise<void>;
};

export function getBucket(): Bucket | null {
  try {
    return ((getRequestContext().env as Record<string, unknown>).FILES_BUCKET as Bucket) ?? null;
  } catch {
    return null;
  }
}

export async function listMediaKeys(bucket: Bucket): Promise<string[]> {
  const keys: string[] = [];
  let cursor: string | undefined;
  do {
    const r = await bucket.list({ prefix: 'digest/', cursor, limit: 1000 });
    keys.push(...r.objects.map((o) => o.key));
    cursor = r.truncated ? r.cursor : undefined;
  } while (cursor);
  return keys;
}

export async function latestDigestDay(): Promise<string | null> {
  const { data, error } = await getServiceClient().from('digest_days').select('day').lt('day', INBOX_DAY).order('day', { ascending: false }).limit(1);
  if (error) throw error;
  return (data?.[0]?.day as string | undefined) ?? null;
}

export async function getDigestHtml(day: string): Promise<string | null> {
  const { data, error } = await getServiceClient().from('digest_days').select('html').eq('day', day).maybeSingle();
  if (error) throw error;
  return (data?.html as string | undefined) ?? null;
}

/** 1 日分を置き、7 日より前の HTML と動画、取り込み済みで 30 日たった記録を消す。 */
export async function saveDigest(p: DigestPayload, bucket: Bucket | null) {
  const db = getServiceClient();
  const { error } = await db.from('digest_days').upsert(p, { onConflict: 'day' });
  if (error) throw error;
  const cutoff = retentionCutoff(p.day, todayJst());
  await db.from('digest_days').delete().lt('day', cutoff);
  await db.from('digest_events').delete().not('pulled_at', 'is', null).lt('created_at', new Date(Date.now() - 30 * 864e5).toISOString());
  let removed = 0;
  if (bucket) {
    const stale = staleMediaKeys(await listMediaKeys(bucket), cutoff);
    for (let i = 0; i < stale.length; i += 1000) await bucket.delete(stale.slice(i, i + 1000));
    removed = stale.length;
  }
  return { cutoff, removed };
}

export async function addEvent(e: DigestEvent) {
  const { error } = await getServiceClient().from('digest_events').insert({ kind: e.kind, body: e.body });
  if (error) throw error;
}

export async function pendingEvents(limit = 500) {
  const { data, error } = await getServiceClient()
    .from('digest_events')
    .select('id, kind, body, created_at')
    .is('pulled_at', null)
    .order('id', { ascending: true })
    .limit(limit);
  if (error) throw error;
  return (data ?? []) as { id: number; kind: DigestEvent['kind']; body: Record<string, unknown>; created_at: string }[];
}

export async function markPulled(ids: number[]) {
  if (!ids.length) return;
  const { error } = await getServiceClient().from('digest_events').update({ pulled_at: new Date().toISOString() }).in('id', ids);
  if (error) throw error;
}

export async function currentState() {
  // 残る日（KEEP_DAYS）＋入口（番兵の日）。入口は一番新しい扱いで先頭に来るので、7 行だと一番古い日の写しが落ちる
  const { data, error } = await getServiceClient()
    .from('digest_days')
    .select('saved, trial')
    .order('day', { ascending: false })
    .limit(KEEP_DAYS + 1);
  if (error) throw error;
  return mergeState(data ?? [], await pendingEvents(2000));
}

/** 残っている日の一覧（新しい順。入口の番兵の日は除く）。 */
export async function listDigestDays(): Promise<string[]> {
  const { data, error } = await getServiceClient().from('digest_days').select('day').lt('day', INBOX_DAY).order('day', { ascending: false }).limit(14);
  if (error) throw error;
  return (data ?? []).map((r) => r.day as string);
}

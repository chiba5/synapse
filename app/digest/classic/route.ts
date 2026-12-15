import { INBOX_DAY, inboxIsFresh, toJaPunct, withPwaHead } from '@/lib/digest';
import { getDigestHtml, latestDigestDay } from '@/lib/digest-db';
import { isTimelogViewer } from '@/lib/timelog-auth';

export const runtime = 'edge';

// /digest/classic → 作り直す前の入口（PC が作った HTML をそのまま返す。2026-12-05 までの /digest）。
// 入口が無いか古ければ、いちばん新しい日のブリーフへ。本人以外には 404
export async function GET(req: Request) {
  if (!(await isTimelogViewer())) return new Response('Not found', { status: 404 });
  const [inbox, day] = await Promise.all([getDigestHtml(INBOX_DAY), latestDigestDay()]);
  if (inbox && inboxIsFresh(inbox, day)) {
    return new Response(withPwaHead(toJaPunct(inbox)), { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
  }
  if (!day) return new Response('まだブリーフが届いていません', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  return new Response(null, { status: 302, headers: { Location: new URL(`/digest/${day}`, req.url).toString(), 'Cache-Control': 'no-store' } });
}

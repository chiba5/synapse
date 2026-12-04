import { INBOX_DAY, inboxIsFresh, withPwaHead } from '@/lib/digest';
import { getDigestHtml, latestDigestDay } from '@/lib/digest-db';
import { isTimelogViewer } from '@/lib/timelog-auth';

export const runtime = 'edge';

// /digest → 溜まった分の入口（まだ見ていないスライドを大事な順に 1 本。PC が 30 分ごとに作り直す）。
// 入口が無いか古い（作り直しが 3 時間止まっている・新しい日のブリーフの方が後に届いた）なら、いちばん新しい日のブリーフへ。
// 日ごとのページは /digest/<日> のまま。本人以外には 404
export async function GET(req: Request) {
  if (!(await isTimelogViewer())) return new Response('Not found', { status: 404 });
  const [inbox, day] = await Promise.all([getDigestHtml(INBOX_DAY), latestDigestDay()]);
  if (inbox && inboxIsFresh(inbox, day)) {
    return new Response(withPwaHead(inbox), { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
  }
  if (!day) return new Response('まだブリーフが届いていません', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  return new Response(null, { status: 302, headers: { Location: new URL(`/digest/${day}`, req.url).toString(), 'Cache-Control': 'no-store' } });
}

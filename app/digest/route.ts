import { latestDigestDay } from '@/lib/digest-db';
import { isTimelogViewer } from '@/lib/timelog-auth';

export const runtime = 'edge';

// /digest → いちばん新しい日のブリーフへ。本人以外には 404
export async function GET(req: Request) {
  if (!(await isTimelogViewer())) return new Response('Not found', { status: 404 });
  const day = await latestDigestDay();
  if (!day) return new Response('まだブリーフが届いていません', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  return new Response(null, { status: 302, headers: { Location: new URL(`/digest/${day}`, req.url).toString(), 'Cache-Control': 'no-store' } });
}

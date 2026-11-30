import { DAY_RE } from '@/lib/digest';
import { getDigestHtml } from '@/lib/digest-db';
import { isTimelogViewer } from '@/lib/timelog-auth';

export const runtime = 'edge';

// PC で作ったブリーフの HTML をそのまま返す（Synapse の枠やナビは付けない）。本人以外には 404
export async function GET(_req: Request, { params }: { params: Promise<{ day: string }> }) {
  const { day } = await params;
  if (!DAY_RE.test(day) || !(await isTimelogViewer())) return new Response('Not found', { status: 404 });
  const html = await getDigestHtml(day);
  if (!html) return new Response('Not found', { status: 404 });
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
}

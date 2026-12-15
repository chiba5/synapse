import { isValidDay } from '@/lib/timelog';
import { getDigestHtml } from '@/lib/digest-db';
import { toJaPunct, withPwaHead } from '@/lib/digest';
import { isTimelogViewer } from '@/lib/timelog-auth';

export const runtime = 'edge';

// PC で作ったブリーフの HTML をそのまま返す（Synapse の枠やナビは付けない）。本人以外には 404
export async function GET(_req: Request, { params }: { params: Promise<{ day: string }> }) {
  const { day } = await params;
  // 実在しない日（2026-02-30）は DB の date に入らず 500 になるので先に 404
  if (!isValidDay(day) || !(await isTimelogViewer())) return new Response('Not found', { status: 404 });
  const html = await getDigestHtml(day);
  if (!html) return new Response('Not found', { status: 404 });
  return new Response(withPwaHead(toJaPunct(html)), { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
}

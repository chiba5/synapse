import { digestShell } from '@/lib/digest';
import { isTimelogViewer } from '@/lib/timelog-auth';

export const runtime = 'edge';

// /digest → アプリの器（下のタブ・見た目の切り替え・動き。2026-12-05）。中身は器の JS が /api/digest/page/* から取る。
// 前の画面は /digest/classic。本人以外には 404
export async function GET() {
  if (!(await isTimelogViewer())) return new Response('Not found', { status: 404 });
  return new Response(digestShell(), { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
}

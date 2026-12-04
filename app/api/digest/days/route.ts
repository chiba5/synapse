import { listDigestDays } from '@/lib/digest-db';
import { isTimelogViewer } from '@/lib/timelog-auth';

export const runtime = 'edge';

// アプリの器の「日ごと」タブが読む、残っている日の一覧（新しい順）。本人以外には 404
export async function GET() {
  if (!(await isTimelogViewer())) return Response.json({ error: 'Not found' }, { status: 404 });
  try {
    return Response.json({ days: await listDigestDays() }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 500 });
  }
}

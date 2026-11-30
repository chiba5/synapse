import { parseEvent } from '@/lib/digest';
import { addEvent, currentState } from '@/lib/digest-db';
import { isTimelogViewer } from '@/lib/timelog-auth';

export const runtime = 'edge';

// ブリーフのページのボタンの受け口。x_server の /api/saved・/api/trial・/api/save・/api/brief_seen と同じ形
// （PC が上げる時に HTML の '/api/…' を '/api/digest/…' に書き換えている）。本人以外には 404
const notFound = () => Response.json({ error: 'Not found' }, { status: 404 });

export async function GET(_req: Request, { params }: { params: Promise<{ action: string }> }) {
  const { action } = await params;
  if (!(await isTimelogViewer()) || (action !== 'saved' && action !== 'trial')) return notFound();
  try {
    const st = await currentState();
    return Response.json(action === 'saved' ? st.saved : st.trial);
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 500 });
  }
}

export async function POST(req: Request, { params }: { params: Promise<{ action: string }> }) {
  const { action } = await params;
  if (!(await isTimelogViewer())) return notFound();
  const parsed = parseEvent(action, await req.json().catch(() => null));
  if (!parsed.ok) return Response.json({ ok: false, error: parsed.error }, { status: 400 });
  try {
    await addEvent(parsed.value);
    return Response.json({ ok: true });
  } catch (e) {
    return Response.json({ ok: false, error: (e as Error).message }, { status: 500 });
  }
}

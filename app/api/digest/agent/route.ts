import { checkServiceToken } from '@/lib/service-auth';
import { parseDigestPayload } from '@/lib/digest';
import { getBucket, markPulled, pendingEvents, saveDigest } from '@/lib/digest-db';

export const runtime = 'edge';

// PC の synapse_sync.py だけが使う（X-Agent-Token）。middleware は素通しにしてある
const unauthorized = () => Response.json({ error: 'Unauthorized' }, { status: 401 });
const fail = (e: unknown) => Response.json({ error: (e as Error).message }, { status: 500 });

// まだ取り込んでいないボタンの記録
export async function GET(req: Request) {
  if (!checkServiceToken(req)) return unauthorized();
  try {
    return Response.json({ events: await pendingEvents() });
  } catch (e) {
    return fail(e);
  }
}

// 1 日分のブリーフを置く（day で上書き）
export async function POST(req: Request) {
  if (!checkServiceToken(req)) return unauthorized();
  const parsed = parseDigestPayload(await req.json().catch(() => null));
  if (!parsed.ok) return Response.json({ error: parsed.error }, { status: 400 });
  try {
    const r = await saveDigest(parsed.value, getBucket());
    return Response.json({ day: parsed.value.day, ...r });
  } catch (e) {
    return fail(e);
  }
}

// 取り込んだ記録に印を付ける {ids: number[]}
export async function PATCH(req: Request) {
  if (!checkServiceToken(req)) return unauthorized();
  const body = (await req.json().catch(() => null)) as { ids?: unknown } | null;
  const ids = Array.isArray(body?.ids) ? body.ids.filter((i): i is number => Number.isInteger(i)).slice(0, 2000) : [];
  try {
    await markPulled(ids);
    return Response.json({ marked: ids.length });
  } catch (e) {
    return fail(e);
  }
}

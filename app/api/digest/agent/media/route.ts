import { checkServiceToken } from '@/lib/service-auth';
import { MEDIA_KEY_RE } from '@/lib/digest';
import { getBucket, listMediaKeys } from '@/lib/digest-db';

export const runtime = 'edge';

// ブリーフの動画・画像を R2（FILES_BUCKET）に置く。PC の synapse_sync.py だけが使う
const unauthorized = () => Response.json({ error: 'Unauthorized' }, { status: 401 });

// 置いてあるキーの一覧（上げ直さないため）
export async function GET(req: Request) {
  if (!checkServiceToken(req)) return unauthorized();
  const bucket = getBucket();
  if (!bucket) return Response.json({ error: 'R2 not configured' }, { status: 503 });
  return Response.json({ keys: await listMediaKeys(bucket) });
}

// PUT ?key=digest/<日>/m/<名前>（本文がファイル）
export async function PUT(req: Request) {
  if (!checkServiceToken(req)) return unauthorized();
  const bucket = getBucket();
  if (!bucket) return Response.json({ error: 'R2 not configured' }, { status: 503 });
  const key = new URL(req.url).searchParams.get('key') ?? '';
  if (!MEDIA_KEY_RE.test(key)) return Response.json({ error: 'bad key' }, { status: 400 });
  const type = key.endsWith('.mp4') ? 'video/mp4' : key.endsWith('.png') ? 'image/png' : key.endsWith('.webp') ? 'image/webp' : 'image/jpeg';
  await bucket.put(key, await req.arrayBuffer(), { httpMetadata: { contentType: type } });
  return Response.json({ key });
}

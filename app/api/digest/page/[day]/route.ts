import { INBOX_DAY, inboxIsFresh, toJaPunct } from '@/lib/digest';
import { getDigestHtml, latestDigestDay } from '@/lib/digest-db';
import { isValidDay } from '@/lib/timelog';
import { isTimelogViewer } from '@/lib/timelog-auth';

export const runtime = 'edge';

// アプリの器（/digest）が読む中身。PC が作った HTML を、句読点を「，．」にそろえて JSON に包んで返す（描き直すのは器の側）。
// inbox：入口が使えればそれ、古ければいちばん新しい日（fallback: true）。本人以外には 404
const json = (v: unknown, status = 200) => Response.json(v, { status, headers: { 'Cache-Control': 'no-store' } });

export async function GET(_req: Request, { params }: { params: Promise<{ day: string }> }) {
  const { day } = await params;
  if (day !== 'inbox' && !isValidDay(day)) return json({ error: 'Not found' }, 404);
  if (!(await isTimelogViewer())) return json({ error: 'Not found' }, 404);
  try {
    if (day === 'inbox') {
      const [inbox, latest] = await Promise.all([getDigestHtml(INBOX_DAY), latestDigestDay()]);
      if (inbox && inboxIsFresh(inbox, latest)) return json({ day: 'inbox', html: toJaPunct(inbox), fallback: false });
      if (!latest) return json({ error: 'まだブリーフが届いていません' }, 404);
      const html = await getDigestHtml(latest);
      return html ? json({ day: latest, html: toJaPunct(html), fallback: true }) : json({ error: 'Not found' }, 404);
    }
    const html = await getDigestHtml(day);
    return html ? json({ day, html: toJaPunct(html), fallback: false }) : json({ error: 'Not found' }, 404);
  } catch (e) {
    return json({ error: (e as Error).message }, 500);
  }
}

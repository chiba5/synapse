import { describe, it, expect } from 'vitest';
import { parseDigestPayload, parseEvent, mergeState, cutoffDay, staleMediaKeys, MEDIA_KEY_RE, INBOX_DAY, retentionCutoff, todayJst, inboxIsFresh, withPwaHead, digestShell, SHELL_BG, toJaPunct, jaPunct } from './digest';

describe('digestShell', () => {
  const h = digestShell('v9');
  it('器の JS と CSS を版つきで読み、PWA のマニフェストを Cookie 付きで取る', () => {
    expect(h).toContain('/digest-app/app.js?v=v9');
    expect(h).toContain('/digest-app/app.css?v=v9');
    expect(h).toContain('rel="manifest" href="/manifest.json" crossorigin="use-credentials"');
  });
  it('描く前に配色を当てる（白く光らない）', () => {
    expect(h.indexOf('dg-settings')).toBeLessThan(h.indexOf('app.css'));
    for (const c of Object.values(SHELL_BG)) expect(h).toContain(c);
  });
});

describe('inboxIsFresh', () => {
  const page = '<body data-made="2026-12-04T07:30" data-for="2026-12-04">';
  const at = (s: string) => Date.parse(s + '+09:00');
  it('作って 3 時間以内で、それより新しい日のブリーフが無ければ入口を出す', () => {
    expect(inboxIsFresh(page, '2026-12-04', at('2026-12-04T09:00:00'))).toBe(true);
  });
  it('作り直しが止まって 3 時間を過ぎたら最新の日へ回す', () => {
    expect(inboxIsFresh(page, '2026-12-04', at('2026-12-04T10:31:00'))).toBe(false);
  });
  it('入口より新しい日のブリーフが届いていたら最新の日へ回す', () => {
    expect(inboxIsFresh(page, '2026-12-05', at('2026-12-04T09:00:00'))).toBe(false);
  });
  it('作成時刻の無い古い形の入口は使わない', () => {
    expect(inboxIsFresh('<body data-day="">', '2026-12-04')).toBe(false);
  });
});

describe('parseDigestPayload', () => {
  it('keeps only valid marks', () => {
    const r = parseDigestPayload({
      day: '2026-11-30',
      html: '<html></html>',
      saved: { '2026-11-30/12': { cat: '3' }, bad: { cat: '9' }, 'x y': { cat: '1' } },
      trial: { '2026-11-30/12': 'inbox', '2026-11-29/3': 'weird' },
    });
    expect(r.ok && r.value.saved).toEqual({ '2026-11-30/12': { cat: '3' } });
    expect(r.ok && r.value.trial).toEqual({ '2026-11-30/12': 'inbox' });
  });
  it('maps the inbox to the sentinel day', () => {
    const r = parseDigestPayload({ day: 'inbox', html: '<html></html>' });
    expect(r.ok && r.value.day).toBe(INBOX_DAY);
    expect(parseDigestPayload({ day: 'other', html: 'x' }).ok).toBe(false);
  });
  it('rejects a bad day or missing html', () => {
    expect(parseDigestPayload({ day: '11/30', html: 'x' }).ok).toBe(false);
    expect(parseDigestPayload({ day: '2026-11-30', html: '' }).ok).toBe(false);
    expect(parseDigestPayload({ day: '2026-02-30', html: 'x' }).ok).toBe(false);
  });
});

describe('parseEvent', () => {
  it('accepts the three button kinds', () => {
    expect(parseEvent('save', { key: '2026-11-30/1', cat: null }).ok).toBe(true);
    expect(parseEvent('save', { key: '2026-11-30/1', cat: '0' }).ok).toBe(true);
    expect(parseEvent('trial', { key: '2026-11-30/1', on: true }).ok).toBe(true);
    const s = parseEvent('brief_seen', { day: '2026-11-30', ids: ['#s1', 3, ''], max: 4, of: 20 });
    expect(s.ok && s.value.body).toEqual({ day: '2026-11-30', ids: ['#s1'], max: 4, of: 20 });
  });
  it('rejects bad input', () => {
    expect(parseEvent('save', { key: '2026-11-30/1', cat: '7' }).ok).toBe(false);
    expect(parseEvent('trial', { key: '2026-11-30/1', on: 'yes' }).ok).toBe(false);
    expect(parseEvent('talk', { key: 'a' }).ok).toBe(false);
  });
});

describe('mergeState', () => {
  it('newer snapshot wins and pending presses are layered on top', () => {
    const st = mergeState(
      [
        { saved: { a: { cat: '3' } }, trial: { t: 'done' } },
        { saved: { a: { cat: '1' }, b: { cat: '2' } }, trial: {} },
      ],
      [
        { kind: 'save', body: { key: 'b', cat: null } },
        { kind: 'save', body: { key: 'c', cat: '0' } },
        { kind: 'trial', body: { key: 'u', on: true } },
        { kind: 'trial', body: { key: 't', on: false } },
      ],
    );
    expect(st.saved).toEqual({ a: { cat: '3' }, c: { cat: '0' } });
    expect(st.trial).toEqual({ t: 'done', u: 'inbox' });
  });
});

describe('media retention', () => {
  it('counts from today when the inbox is saved', () => {
    expect(retentionCutoff(INBOX_DAY, '2026-12-03')).toBe('2026-11-27');
    expect(retentionCutoff('2026-12-01', '2026-12-03')).toBe('2026-11-25');
    expect(todayJst(Date.UTC(2026, 11, 2, 16, 0))).toBe('2026-12-03');
  });
  it('keeps the last 7 days', () => {
    expect(cutoffDay('2026-12-01')).toBe('2026-11-25');
    expect(
      staleMediaKeys(['digest/2026-11-24/m/a.mp4', 'digest/2026-11-25/m/b.mp4', 'other/x'], '2026-11-25'),
    ).toEqual(['digest/2026-11-24/m/a.mp4']);
  });
  it('accepts only digest media keys', () => {
    expect(MEDIA_KEY_RE.test('digest/2026-11-30/m/166-v0.mp4')).toBe(true);
    expect(MEDIA_KEY_RE.test('digest/2026-11-30/m/../x')).toBe(false);
    expect(MEDIA_KEY_RE.test('chat/x.png')).toBe(false);
  });
});

describe('withPwaHead', () => {
  it('head の直後にマニフェストを Cookie 付きで差し込む', () => {
    const out = withPwaHead('<html><head><title>x</title></head><body></body></html>');
    expect(out).toContain('<head><link rel="manifest" href="/manifest.json" crossorigin="use-credentials">');
    expect(out).toContain('<title>x</title>');
  });
  it('属性付きの head にも入り、既にあれば二重にしない', () => {
    const once = withPwaHead('<head lang="ja"></head>');
    expect(once.startsWith('<head lang="ja"><link rel="manifest"')).toBe(true);
    expect(withPwaHead(once)).toBe(once);
  });
  it('head が無ければ先頭に付ける', () => {
    expect(withPwaHead('<p>a</p>').endsWith('<p>a</p>')).toBe(true);
  });
});

describe('toJaPunct', () => {
  it('本文の、。を，．にする', () => {
    expect(toJaPunct('<p>朝、届いた。</p>')).toBe('<p>朝，届いた．</p>');
    expect(jaPunct('はい、そう。')).toBe('はい，そう．');
  });
  it('属性・コメント・script・style・code・pre は変えない', () => {
    const keep = '<img alt="絵、です。"><!-- 注、記。 --><script>var s="a、b。";if(1<2){}</script><style>p::after{content:"。"}</style><code>x、y。</code><pre><b>q、</b>r。</pre>';
    expect(toJaPunct(keep)).toBe(keep);
    expect(toJaPunct('<pre>a、</pre>外、')).toBe('<pre>a、</pre>外，');
  });
  it('文中の URL と英文は変えない', () => {
    expect(jaPunct('見る、https://example.com/a?q=1,2.3。です。')).toBe('見る，https://example.com/a?q=1,2.3．です．');
    expect(jaPunct('https://x.dev/%E3%80%81、ok')).toBe('https://x.dev/%E3%80%81，ok');
    expect(toJaPunct('<p>Hello, world. 3.14</p>')).toBe('<p>Hello, world. 3.14</p>');
  });
  it('閉じていない < や script も壊さない', () => {
    expect(toJaPunct('a < b、c')).toBe('a < b，c');
    expect(toJaPunct('<script>x、')).toBe('<script>x、');
  });
});

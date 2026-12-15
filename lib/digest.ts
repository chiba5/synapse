// Digest（retool の朝のブリーフ）を Synapse で見るための純粋関数（2026-11-30）
// 送り手は ~/work/retool/digest/synapse_sync.py。HTML は PC で作ったものをそのまま置き、
// ボタンの記録は digest_events に貯めて PC が取り込む（PC の x_server へ同じ形で送り直す）

import { isValidDay } from './timelog';

export const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const KEY_RE = /^[\w\-\/]{1,80}$/;
const CATS = new Set(['0', '1', '2', '3', '4']);
export const MEDIA_KEY_RE = /^digest\/\d{4}-\d{2}-\d{2}\/m\/[\w.\-]{1,80}$/;
export const KEEP_DAYS = 7;
// 溜まった分の入口（2026-12-03）：PC の night/inbox.py が「まだ見ていないスライドを大事な順に 1 本」を作り、
// day: 'inbox' で上げる。表を増やさず digest_days の番兵の日に置く（7 日で消す網にも、最新の日の判定にも掛からない）
export const INBOX = 'inbox';
export const INBOX_DAY = '9999-12-31';
const MAX_HTML = 2_000_000;

export type Saved = Record<string, { cat: string }>;
export type Trial = Record<string, string>;
export type DigestPayload = { day: string; html: string; saved: Saved; trial: Trial };
export type EventKind = 'save' | 'trial' | 'brief_seen';
export type DigestEvent = { kind: EventKind; body: Record<string, unknown> };

type Result<T> = { ok: true; value: T } | { ok: false; error: string };

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

function cleanSaved(v: unknown): Saved {
  const out: Saved = {};
  if (!isObj(v)) return out;
  for (const [k, x] of Object.entries(v)) {
    if (KEY_RE.test(k) && isObj(x) && typeof x.cat === 'string' && CATS.has(x.cat)) out[k] = { cat: x.cat };
  }
  return out;
}

function cleanTrial(v: unknown): Trial {
  const out: Trial = {};
  if (!isObj(v)) return out;
  for (const [k, x] of Object.entries(v)) {
    if (KEY_RE.test(k) && (x === 'inbox' || x === 'done')) out[k] = x;
  }
  return out;
}

export function parseDigestPayload(v: unknown): Result<DigestPayload> {
  if (!isObj(v)) return { ok: false, error: 'body must be an object' };
  const day = v.day === INBOX ? INBOX_DAY : v.day;
  // 形だけでなく実在する日か（2026-02-30 は DB の date に入らず 500 になる）
  if (!isValidDay(day)) return { ok: false, error: 'day must be YYYY-MM-DD or inbox' };
  if (typeof v.html !== 'string' || !v.html) return { ok: false, error: 'html is required' };
  if (v.html.length > MAX_HTML) return { ok: false, error: 'html too large' };
  return { ok: true, value: { day, html: v.html, saved: cleanSaved(v.saved), trial: cleanTrial(v.trial) } };
}

/** ページのボタンから来た 1 件を、x_server の受け口と同じ形に揃える。 */
export function parseEvent(kind: string, v: unknown): Result<DigestEvent> {
  if (!isObj(v)) return { ok: false, error: 'body must be an object' };
  if (kind === 'save') {
    if (typeof v.key !== 'string' || !KEY_RE.test(v.key)) return { ok: false, error: 'bad key' };
    if (v.cat !== null && !(typeof v.cat === 'string' && CATS.has(v.cat))) return { ok: false, error: 'bad cat' };
    return { ok: true, value: { kind, body: { key: v.key, cat: v.cat } } };
  }
  if (kind === 'trial') {
    if (typeof v.key !== 'string' || !KEY_RE.test(v.key)) return { ok: false, error: 'bad key' };
    if (typeof v.on !== 'boolean') return { ok: false, error: 'bad on' };
    return { ok: true, value: { kind, body: { key: v.key, on: v.on } } };
  }
  if (kind === 'brief_seen') {
    if (typeof v.day !== 'string' || !DAY_RE.test(v.day) || !Array.isArray(v.ids)) return { ok: false, error: 'bad seen' };
    const ids = v.ids.filter((i): i is string => typeof i === 'string' && i.length > 0 && i.length <= 60).slice(0, 200);
    const int = (x: unknown) => (Number.isInteger(x) ? (x as number) : 0);
    return { ok: true, value: { kind, body: { day: v.day, ids, max: int(v.max), of: int(v.of) } } };
  }
  return { ok: false, error: 'unknown kind' };
}

/**
 * ページに出す今の印。PC が上げた写し（新しい日が勝つ）に、PC がまだ取り込んでいない押下を順に重ねる。
 * 取り込み済みの押下は、その後に上げた写しに入っている。
 */
export function mergeState(
  snapshotsNewestFirst: { saved: unknown; trial: unknown }[],
  pending: DigestEvent[],
): { saved: Saved; trial: Trial } {
  const saved: Saved = {};
  const trial: Trial = {};
  for (const s of [...snapshotsNewestFirst].reverse()) {
    Object.assign(saved, cleanSaved(s.saved));
    Object.assign(trial, cleanTrial(s.trial));
  }
  for (const e of pending) {
    const key = e.body.key as string;
    if (e.kind === 'save') {
      if (e.body.cat === null) delete saved[key];
      else saved[key] = { cat: e.body.cat as string };
    } else if (e.kind === 'trial') {
      if (trial[key] === 'done') continue; // 試し終えた物は x_server でも戻さない
      if (e.body.on) trial[key] = 'inbox';
      else delete trial[key];
    }
  }
  return { saved, trial };
}

/** 残す最古の日（これより前の日の動画と HTML を消す）。 */
export function cutoffDay(today: string, keep = KEEP_DAYS): string {
  const d = new Date(today + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() - (keep - 1));
  return d.toISOString().slice(0, 10);
}

/** 消す網の境目。入口（番兵の日）を上げた時は、その日ではなく今日から数える。 */
export function retentionCutoff(day: string, today: string, keep = KEEP_DAYS): string {
  return cutoffDay(day === INBOX_DAY ? today : day, keep);
}

/**
 * 入口（inbox）がまだ使えるか。PC は 30 分ごとに作り直すので、作成時刻（data-made・JST）が maxHours より古いか、
 * 入口が作られた日（data-for）より新しい日のブリーフが届いていれば、古い入口を出し続けずに最新の日へ回す。
 */
export function inboxIsFresh(html: string, latestDay: string | null, now = Date.now(), maxHours = 3): boolean {
  const made = /data-made="(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})"/.exec(html);
  if (!made) return false;
  const t = Date.parse(made[1] + ':00+09:00');
  if (!Number.isFinite(t) || now - t > maxHours * 3600e3) return false;
  const forDay = /data-for="(\d{4}-\d{2}-\d{2})"/.exec(html)?.[1] ?? made[1].slice(0, 10);
  return !latestDay || latestDay <= forDay;
}

/** 日本時間の今日。 */
export function todayJst(now = Date.now()): string {
  return new Date(now + 9 * 3600e3).toISOString().slice(0, 10);
}

/** R2 のキーのうち、cutoff より前の日の物。 */
export function staleMediaKeys(keys: string[], cutoff: string): string[] {
  return keys.filter((k) => {
    const m = /^digest\/(\d{4}-\d{2}-\d{2})\//.exec(k);
    return !!m && m[1] < cutoff;
  });
}

// ブリーフは PC が作った HTML をそのまま返すので、ホーム画面のアプリとして入れられるよう head に PWA の指定を差し込む。
// Cloudflare Access の裏なので、マニフェストは Cookie 付き（use-credentials）で取らせる
const PWA_HEAD =
  '<link rel="manifest" href="/manifest.json" crossorigin="use-credentials">' +
  '<meta name="theme-color" content="#18181b">' +
  '<link rel="apple-touch-icon" href="/apple-touch-icon.png">';

export function withPwaHead(html: string): string {
  if (html.includes('rel="manifest"')) return html;
  const m = /<head[^>]*>/i.exec(html);
  if (m) return html.slice(0, m.index + m[0].length) + PWA_HEAD + html.slice(m.index + m[0].length);
  return PWA_HEAD + html;
}

// ---------------------------------------------------------------- 句読点（2026-12-15）
// 本人「、。が，．になってない」。届いたブリーフの文は作る側（retool）を変えず、ここで画面に出す前に「，．」へそろえる。
// 変えるのは要素の外の文字だけ：タグと属性・コメント・script / style の中身・code / pre / kbd / samp / textarea の中・文中の URL はそのまま
const PUNCT_RAW = new Set(['script', 'style']);
const PUNCT_KEEP = new Set(['code', 'pre', 'kbd', 'samp', 'textarea']);
const URL_IN_TEXT = /(https?:\/\/[A-Za-z0-9\-._~:/?#[\]@!$&()*+,;=%]+)/;

export function jaPunct(text: string): string {
  return text
    .split(URL_IN_TEXT)
    .map((s, i) => (i % 2 ? s : s.replace(/、/g, '，').replace(/。/g, '．')))
    .join('');
}

export function toJaPunct(html: string): string {
  const tok = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][\w-]*)\b[^>]*>|[^<]+|</g;
  let out = '';
  let keep = 0;
  let m: RegExpExecArray | null;
  while ((m = tok.exec(html))) {
    const [all, close, name] = m;
    if (!name) {
      out += all.startsWith('<!--') || all === '<' || keep ? all : jaPunct(all);
      continue;
    }
    const tag = name.toLowerCase();
    out += all;
    if (!close && PUNCT_RAW.has(tag)) {
      // 中身に < が出る（a<b など）ので、閉じタグまでそのまま写す
      const end = html.toLowerCase().indexOf(`</${tag}`, tok.lastIndex);
      const stop = end < 0 ? html.length : end;
      out += html.slice(tok.lastIndex, stop);
      tok.lastIndex = stop;
    } else if (PUNCT_KEEP.has(tag) && !all.endsWith('/>')) {
      keep = Math.max(0, keep + (close ? -1 : 1));
    }
  }
  return out;
}

// ---------------------------------------------------------------- アプリの器（2026-12-05）
// /digest は PC が作った HTML をそのまま返すのをやめ、下のタブ・見た目の切り替え・動きを持つ器を返す。
// 中身は器の JS（public/digest-app/app.js）が /api/digest/page/<inbox|日> から取り、スライドを描き直す。
// 前の画面は /digest/classic と /digest/<日> に残す。SHELL_VERSION は app.js・app.css を変えたら上げる（キャッシュよけ）
export const SHELL_VERSION = '2026121501';

// 描く前に、選んである配色を html に付ける（白く光らないように）。色の値は app.css の [data-color] と揃える
export const SHELL_BG: Record<string, string> = {
  night: '#0b0c10', paper: '#f5f2ea', ocean: '#061019', sakura: '#fbf3f5', forest: '#0c1310',
};
const SHELL_BOOT =
  "(function(){var s={};try{s=JSON.parse(localStorage.getItem('dg-settings')||'{}')||{}}catch(e){}" +
  "var c=s.color||'auto';if(c==='auto')c=matchMedia('(prefers-color-scheme: light)').matches?'paper':'night';" +
  "var d=document.documentElement;d.dataset.color=c;d.dataset.type=s.type||'clean';d.dataset.motion=s.motion||'full';" +
  `d.dataset.size=s.size||'m';var bg=(${JSON.stringify(SHELL_BG)})[c]||'#0b0c10';` +
  "d.style.background=bg;var m=document.querySelector('meta[name=theme-color]');if(m)m.content=bg})();";

export function digestShell(version = SHELL_VERSION): string {
  return (
    '<!doctype html><html lang="ja"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">' +
    '<meta name="theme-color" content="#0b0c10"><meta name="color-scheme" content="dark light">' +
    '<title>Synapse</title>' +
    '<link rel="manifest" href="/manifest.json" crossorigin="use-credentials">' +
    '<link rel="apple-touch-icon" href="/apple-touch-icon.png">' +
    '<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>' +
    '<link rel="preconnect" href="https://pub-4b39ab3392a84f82b2c02c7319ffecd0.r2.dev" crossorigin>' +
    `<script>${SHELL_BOOT}</script>` +
    `<link rel="stylesheet" href="/digest-app/app.css?v=${version}">` +
    '</head><body><div id="app"><div class="splash" aria-hidden="true"><div class="splash-mark"><i></i><i></i><i></i></div></div></div>' +
    `<script src="/digest-app/app.js?v=${version}" defer></script></body></html>`
  );
}

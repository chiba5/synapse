/* eslint-disable @typescript-eslint/no-this-alias, @typescript-eslint/no-unused-vars -- ビルドを通さない素の ES5（var self = this・catch (e) を使う） */
/* Synapse Digest の器（2026-12-05）
   - 下のタブ：ホーム（まだ見ていない分）／試した物／日ごと／保存／設定
   - 中身は /api/digest/page/<inbox|YYYY-MM-DD> の HTML（retool の briefing.py・inbox.py が作る）を DOMParser で読み、section を描き直す
   - 見た印・保存・興味なし・試すは、retool の briefing.JS と同じ形で /api/digest/* に送る（brief_seen は day・ids・max・of）
   - 入口で見たスライドは localStorage 'inbox-seen' に 3 時間覚え、次に開いた時は外す（inbox.py の SEEN_JS と同じ）
   - 起動はキャッシュ（Cache Storage）の中身をすぐ出し、新しい中身は裏で取る */
(function () {
  'use strict';

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var root = document.documentElement;
  var VERSION = (document.currentScript && /v=([\w.]+)/.exec(document.currentScript.src) || [])[1] || 'dev';
  var API = {
    page: function (d) { return '/api/digest/page/' + d; },
    days: '/api/digest/days', saved: '/api/digest/saved', trial: '/api/digest/trial',
    save: '/api/digest/save', seen: '/api/digest/brief_seen'
  };
  var DAY_RE = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
  var WEEK = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
  var WEEK_JA = ['日', '月', '火', '水', '木', '金', '土'];

  // ---------------------------------------------------------------- 設定
  var DEF = { type: 'clean', color: 'auto', motion: 'full', size: 'm', home: 'swipe', haptic: true, swipe: true, autoNext: true };
  var S = (function () { var v = {}; try { v = JSON.parse(localStorage.getItem('dg-settings') || '{}') || {}; } catch (e) {} return Object.assign({}, DEF, v); })();
  var BG = { night: '#0b0c10', paper: '#f5f2ea', ocean: '#061019', sakura: '#fbf3f5', forest: '#0c1310' };
  var GF = 'https://fonts.googleapis.com/css2?display=swap&';
  var TYPES = [
    { id: 'clean', name: 'すっきり', fonts: 'family=M+PLUS+2:wght@500;700;800&family=Noto+Sans+JP:wght@400;500;600;700&family=Outfit:wght@500;600;700;800',
      fh: '"M PLUS 2"', fb: '"Noto Sans JP"', fn: '"Outfit"', hw: 800 },
    { id: 'soft', name: 'やわらか', fonts: 'family=Zen+Maru+Gothic:wght@500;700;900&family=Zen+Kaku+Gothic+New:wght@400;500;700&family=Nunito:wght@600;700;800',
      fh: '"Zen Maru Gothic"', fb: '"Zen Kaku Gothic New"', fn: '"Nunito"', hw: 900 },
    { id: 'editorial', name: '雑誌', fonts: 'family=Shippori+Mincho+B1:wght@600;800&family=Noto+Sans+JP:wght@400;500;600;700&family=Fraunces:opsz,wght@9..144,600;9..144,800',
      fh: '"Shippori Mincho B1"', fb: '"Noto Sans JP"', fn: '"Fraunces"', hw: 800 },
    { id: 'tech', name: '理工', fonts: 'family=IBM+Plex+Sans+JP:wght@400;500;600;700&family=JetBrains+Mono:wght@500;700;800',
      fh: '"IBM Plex Sans JP"', fb: '"IBM Plex Sans JP"', fn: '"JetBrains Mono"', hw: 700 },
    { id: 'ud', name: '読みやすさ', fonts: 'family=BIZ+UDPGothic:wght@400;700&family=Inter:wght@500;600;700;800',
      fh: '"BIZ UDPGothic"', fb: '"BIZ UDPGothic"', fn: '"Inter"', hw: 700 },
    { id: 'pop', name: 'ポップ', fonts: 'family=Dela+Gothic+One&family=M+PLUS+Rounded+1c:wght@400;500;700;800&family=Space+Grotesk:wght@500;600;700',
      fh: '"Dela Gothic One"', fb: '"M PLUS Rounded 1c"', fn: '"Space Grotesk"', hw: 400 }
  ];
  var COLORS = [
    { id: 'auto', name: '端末に合わせる', sw: ['#0b0c10', '#f5f2ea', '#9d8cff'] },
    { id: 'night', name: '夜', sw: ['#0b0c10', '#9d8cff', '#3fe0b5'] },
    { id: 'paper', name: '紙', sw: ['#f5f2ea', '#d9480f', '#0c7c6e'] },
    { id: 'ocean', name: '深い海', sw: ['#061019', '#4cc9f0', '#ffd166'] },
    { id: 'sakura', name: '桜', sw: ['#fbf3f5', '#e64980', '#7048e8'] },
    { id: 'forest', name: '森', sw: ['#0c1310', '#c6f36b', '#ffb86b'] }
  ];

  function saveSettings() { try { localStorage.setItem('dg-settings', JSON.stringify(S)); } catch (e) {} }
  function loadFont(id) {
    var t = TYPES.filter(function (x) { return x.id === id; })[0];
    if (!t || document.getElementById('font-' + id)) return;
    var l = document.createElement('link'); l.rel = 'stylesheet'; l.id = 'font-' + id; l.href = GF + t.fonts;
    document.head.appendChild(l);
  }
  function reduced() { return window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches; }
  function applySettings() {
    var c = S.color === 'auto' ? (matchMedia('(prefers-color-scheme: light)').matches ? 'paper' : 'night') : S.color;
    root.dataset.color = c; root.dataset.type = S.type; root.dataset.motion = S.motion; root.dataset.size = S.size;
    root.style.background = BG[c] || BG.night;
    var m = $('meta[name=theme-color]'); if (m) m.content = BG[c] || BG.night;
    root.classList.toggle('motion', S.motion !== 'off' && !reduced());
    loadFont(S.type);
  }
  if (window.matchMedia) matchMedia('(prefers-color-scheme: light)').addEventListener('change', function () { if (S.color === 'auto') applySettings(); });
  applySettings();

  // ---------------------------------------------------------------- 小道具
  var ICON = {
    home: '<path d="M3.5 10.2 12 3.5l8.5 6.7V19a1.5 1.5 0 0 1-1.5 1.5h-4.2v-5.8H9.2v5.8H5A1.5 1.5 0 0 1 3.5 19z"/>',
    tried: '<path d="M9 3.5h6M10 3.5v5.8L4.7 18.2a2 2 0 0 0 1.7 3h11.2a2 2 0 0 0 1.7-3L14 9.3V3.5"/><path d="M7.3 15h9.4"/>',
    days: '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/><circle cx="8.5" cy="14.5" r="1" fill="currentColor"/>',
    saved: '<path d="M6.5 3.5h11a1 1 0 0 1 1 1v16l-6.5-4.2-6.5 4.2v-16a1 1 0 0 1 1-1z"/>',
    settings: '<path d="M4 7h9M18 7h2M4 17h3M12 17h8"/><circle cx="15.5" cy="7" r="2.3"/><circle cx="9.5" cy="17" r="2.3"/>',
    x: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
    back: '<path d="M14.5 5.5 8 12l6.5 6.5"/>',
    refresh: '<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M19.5 4.5v4.5H15"/>',
    sound: '<path d="M4 9.5v5h3.5l5 4v-13l-5 4z"/><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11"/>',
    spark: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M18.5 15.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z"/>',
    image: '<rect x="3.5" y="4.5" width="17" height="15" rx="3"/><circle cx="9" cy="10" r="1.8"/><path d="M20.5 16l-5-5-8 8.5"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    mail: '<rect x="3.5" y="5.5" width="17" height="13" rx="2.5"/><path d="M4 7l8 6 8-6"/>',
    ask: '<circle cx="12" cy="12" r="8.5"/><path d="M9.6 9.5a2.5 2.5 0 1 1 3.4 2.3c-.6.3-1 .8-1 1.5v.4M12 16.8v.2"/>',
    chart: '<path d="M4 20V10M10 20V4M16 20v-7M21 20H3"/>',
    paper: '<path d="M7 3.5h7l4 4V20a.5.5 0 0 1-.5.5h-10.5a.5.5 0 0 1-.5-.5V4a.5.5 0 0 1 .5-.5z"/><path d="M14 3.5V8h4M9 12h6M9 15.5h6"/>'
  };
  function svg(n) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICON[n] || '') + '</svg>'; }
  function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function txt(n) { return n ? (n.textContent || '').replace(/\s+/g, ' ').trim() : ''; }
  function md(day) { return DAY_RE.test(day || '') ? (+day.slice(5, 7)) + '/' + (+day.slice(8, 10)) : ''; }
  function buzz(ms) { if (S.haptic && navigator.vibrate) { try { navigator.vibrate(ms || 8); } catch (e) {} } }
  function motionOn() { return root.classList.contains('motion'); }

  var toastT = null;
  function toast(msg, undo) {
    var t = $('.toast') || document.body.appendChild(el('div', 'toast'));
    t.innerHTML = '<span>' + esc(msg) + '</span>' + (undo ? '<button type="button">取り消す</button>' : '');
    if (undo) t.querySelector('button').onclick = function () { t.classList.remove('on'); undo(); };
    requestAnimationFrame(function () { t.classList.add('on'); });
    clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove('on'); }, undo ? 3600 : 2200);
  }
  function burst(x, y) {
    if (!motionOn()) return;
    var cs = getComputedStyle(root), cols = [cs.getPropertyValue('--acc'), cs.getPropertyValue('--acc2')];
    for (var i = 0; i < 12; i++) {
      var b = el('i', 'burst'), a = (Math.PI * 2 * i) / 12 + Math.random() * .4, r = 34 + Math.random() * 30;
      b.style.left = (x - 4) + 'px'; b.style.top = (y - 4) + 'px'; b.style.background = cols[i % 2];
      b.style.setProperty('--dx', Math.cos(a) * r + 'px'); b.style.setProperty('--dy', Math.sin(a) * r + 'px');
      document.body.appendChild(b); setTimeout(b.remove.bind(b), 800);
    }
  }
  // 押した所から広がる波（Material の手触り）
  document.addEventListener('pointerdown', function (e) {
    var t = e.target.closest && e.target.closest('.btn,.acts button,.card,.day,.opt,.links>a,.links>button,.seg button');
    if (!t || !motionOn()) return;
    var r = t.getBoundingClientRect(), d = Math.max(r.width, r.height) * 2.2, w = el('span', 'ripple');
    w.style.width = w.style.height = d + 'px'; w.style.left = (e.clientX - r.left - d / 2) + 'px'; w.style.top = (e.clientY - r.top - d / 2) + 'px';
    if (getComputedStyle(t).position === 'static') t.style.position = 'relative';
    t.appendChild(w); setTimeout(function () { w.remove(); }, 700);
  }, { passive: true });

  // ---------------------------------------------------------------- データ（Cache Storage にすぐ出す控え）
  var CK = 'dg-v1';
  function cacheGet(k) {
    if (!window.caches) return Promise.resolve(null);
    return caches.open(CK).then(function (c) { return c.match('/__dg/' + k); }).then(function (r) { return r ? r.json() : null; }).catch(function () { return null; });
  }
  function cachePut(k, v) {
    if (!window.caches) return;
    caches.open(CK).then(function (c) { return c.put('/__dg/' + k, new Response(JSON.stringify(v), { headers: { 'Content-Type': 'application/json' } })); }).catch(function () {});
  }
  function AuthErr() { this.auth = true; }
  var WAIT_MS = 20000; // 返事を待つ上限（本文を読み終わるまで）。service worker が 10 秒で控えに切り替えるので、それより長く
  function getJSON(u) {
    var ac = new AbortController(), late = false;
    var t = setTimeout(function () { late = true; ac.abort(); }, WAIT_MS);
    return fetch(u, { credentials: 'same-origin', cache: 'no-store', signal: ac.signal }).then(function (r) {
      var ct = r.headers.get('content-type') || '';
      if (r.status === 403 || (r.ok && ct.indexOf('json') < 0)) throw new AuthErr();
      if (!r.ok) return r.json().catch(function () { return {}; }).then(function (b) { var e = new Error(b.error || ('HTTP ' + r.status)); e.status = r.status; throw e; });
      return r.json();
    }, function (e) { if (navigator.onLine === false) throw e; throw new AuthErr(); })
      .then(function (v) { clearTimeout(t); return v; }, function (e) { clearTimeout(t); throw late ? new Error('返事がありません．つながりを確かめてください') : e; });
  }
  function postJSON(u, b) { return fetch(u, { method: 'POST', credentials: 'same-origin', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }); }

  // ---------------------------------------------------------------- ページを読む
  var PAGES = {};     // 'inbox' | 日 → {day, html, fallback, doc, items}
  function parse(p) {
    var doc = new DOMParser().parseFromString(p.html, 'text/html');
    var b = doc.body || doc.createElement('body');
    var own = p.day === 'inbox' ? (b.dataset.day || '') : (b.dataset.day || p.day);
    var secs = $$('section', b);
    var items = secs.map(function (s, i) { return model(s, i, own, p.day); });
    return { day: p.day, fallback: !!p.fallback, html: p.html, own: own, n: +b.dataset.n || items.length, made: b.dataset.made || '', items: items };
  }
  function model(s, i, own, src) {
    var kind = s.dataset.kind || (s.classList.contains('cover') ? 'cover' : s.classList.contains('end') ? 'end' : s.classList.contains('tslide') ? 'tried' : 'ti');
    var h = s.querySelector('h1,h2'), kick = s.querySelector('.kick span'), v = s.querySelector('.media video'), im = s.querySelector('.media img,.strip img');
    var acts = s.querySelector('.acts'), go = s.querySelector('a.go');
    var pts = $$('.pts li', s).slice(0, 3).map(txt);
    return {
      i: i, el: s, kind: kind, tried: s.classList.contains('tslide'), day: s.dataset.day || own, src: src,
      sid: s.dataset.sid || s.id, id: s.id, head: txt(h), label: txt(kick), pts: pts,
      poster: v ? (v.getAttribute('poster') || '') : (im ? im.getAttribute('src') : ''), video: v ? v.getAttribute('src') : '',
      key: acts ? acts.dataset.k : '', link: go ? go.getAttribute('href') : ''
    };
  }
  function research(p) { return p.items.filter(function (x) { return !x.tried; }); }
  function triedOf(p) { return p.items.filter(function (x) { return x.tried; }); }

  // 入口で 3 時間以内に見たスライドは外す（inbox.py の SEEN_JS と同じ鍵・同じ期限）
  var LSK = 'inbox-seen';
  function localSeen() { var m = {}, now = Date.now(); try { m = JSON.parse(localStorage.getItem(LSK) || '{}') || {}; } catch (e) {} for (var k in m) if (now - m[k] > 108e5) delete m[k]; return m; }
  function rememberLocal(it) { if (!it.el.dataset.day) return; var m = localSeen(); m[it.el.dataset.day + '#' + it.el.dataset.sid] = Date.now(); try { localStorage.setItem(LSK, JSON.stringify(m)); } catch (e) {} }
  function freshInbox(items) { var m = localSeen(); return items.filter(function (x) { return !(x.el.dataset.day && m[x.el.dataset.day + '#' + x.el.dataset.sid]); }); }

  // ---------------------------------------------------------------- 見た印（briefing.JS と同じ形）
  function Tracker(own, nres) { this.own = own; this.nres = nres; this.seen = {}; this.maxI = 0; this.t = null; }
  Tracker.prototype.mark = function (it, idx) {
    if (!it.tried && idx > this.maxI) this.maxI = idx;
    var d = it.el.dataset.day || this.own; if (!DAY_RE.test(d || '')) return;
    var o = this.seen[d] = this.seen[d] || {};
    (it.el.dataset.c || '').split(',').forEach(function (c) { if (c) o[c] = 1; });
    o['#' + (it.el.dataset.sid || it.el.id)] = 1;
    clearTimeout(this.t); this.t = setTimeout(this.send.bind(this), 800);
  };
  Tracker.prototype.send = function () {
    var self = this;
    Object.keys(this.seen).forEach(function (d) {
      var ids = Object.keys(self.seen[d]); if (!ids.length) return; var own = d === self.own;
      try { postJSON(API.seen, { day: d, ids: ids, max: own ? self.maxI : 0, of: own ? self.nres : 0 }).catch(function () {}); } catch (e) {}
    });
  };
  var TRACKERS = [];
  function flushAll() { TRACKERS.forEach(function (t) { t.send(); }); }
  window.addEventListener('pagehide', flushAll);
  document.addEventListener('visibilitychange', function () { if (document.hidden) flushAll(); });

  // ---------------------------------------------------------------- 保存・興味なし・試す
  var STATE = { saved: {}, trial: {} };
  function paintActs(scope) {
    $$('.acts', scope).forEach(function (a) {
      var k = a.dataset.k, cat = (STATE.saved[k] || {}).cat || '';
      var s = a.querySelector('[data-a=save]'), n = a.querySelector('[data-a=nope]'), t = a.querySelector('[data-a=try]');
      if (s) s.classList.toggle('on', !!cat && cat !== '0');
      if (n) n.classList.toggle('on', cat === '0');
      if (t) t.classList.toggle('on', !!STATE.trial[k]);
    });
    $$('.card[data-k]').forEach(function (c) { var cat = (STATE.saved[c.dataset.k] || {}).cat || ''; c.classList.toggle('gone', cat === '0'); var mk = c.querySelector('.mk'); if (mk) mk.hidden = !(cat && cat !== '0'); });
  }
  function setSave(k, cat, quiet) {
    var prev = STATE.saved[k] ? STATE.saved[k].cat : null;
    if (cat) STATE.saved[k] = { cat: cat }; else delete STATE.saved[k];
    paintActs(document); refreshSavedBadge();
    return postJSON(API.save, { key: k, cat: cat }).then(function (r) { if (!r.ok) throw 0; }).catch(function () {
      if (prev) STATE.saved[k] = { cat: prev }; else delete STATE.saved[k]; paintActs(document); if (!quiet) toast('送れませんでした．つながりを確かめてください');
    });
  }
  function setTrial(k, on) {
    var prev = STATE.trial[k];
    if (on) STATE.trial[k] = 'inbox'; else delete STATE.trial[k];
    paintActs(document);
    return postJSON(API.trial, { key: k, on: on }).then(function (r) { if (!r.ok) throw 0; }).catch(function () {
      if (prev) STATE.trial[k] = prev; else delete STATE.trial[k]; paintActs(document); toast('送れませんでした');
    });
  }
  function act(a, w, ev) {
    var k = a.dataset.k; if (!k) return;
    var b = a.querySelector('[data-a=' + w + ']');
    if (w === 'try') {
      var on = !STATE.trial[k]; buzz(10); setTrial(k, on);
      if (b && on) { b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); }
      toast(on ? '試す物に入れました' : '試す物から外しました', function () { setTrial(k, !on); });
      return;
    }
    var want = w === 'save' ? '3' : '0', cur = (STATE.saved[k] || {}).cat || '', cat = cur === want ? null : want;
    setSave(k, cat);
    if (cat === '3') {
      buzz([6, 40, 14]);
      if (b) { b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); var r = b.getBoundingClientRect(); burst(ev && ev.clientX || r.left + r.width / 2, ev && ev.clientY || r.top + r.height / 2); }
      toast('保存しました', function () { setSave(k, cur || null); });
    } else if (cat === '0') {
      buzz(14); toast('興味なしにしました', function () { setSave(k, cur || null); });
      var sec = a.closest('.feed>section');
      if (sec && S.autoNext) setTimeout(function () { var f = sec.parentNode, nx = sec.nextElementSibling; if (nx && f) f.scrollTo({ top: nx.offsetTop, behavior: motionOn() ? 'smooth' : 'auto' }); }, 380);
    } else { buzz(6); toast(w === 'save' ? '保存を外しました' : '興味なしを外しました'); }
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('.acts button'); if (!b) return;
    e.preventDefault(); act(b.closest('.acts'), b.dataset.a, e);
  });

  // ---------------------------------------------------------------- スライドを描く
  function dress(it) {
    var s = it.el.cloneNode(true);
    s.removeAttribute('id');
    var t = s.querySelector('.txt');
    if (t) Array.prototype.forEach.call(t.children, function (c, i) { c.classList.add('rv'); c.style.setProperty('--i', i); });
    $$('.pts li', s).forEach(function (li, i) { li.classList.add('rv'); li.style.setProperty('--i', 2 + i); });
    $$('.snd', s).forEach(function (b) { b.innerHTML = svg('sound') + '<span>音を出す</span>'; });
    $$('.acts button', s).forEach(function (b) {
      var ic = { save: 'saved', nope: 'x', try: 'tried' }[b.dataset.a]; if (ic) b.innerHTML = svg(ic) + '<span>' + esc(txt(b)) + '</span>';
    });
    $$('a[target=_blank]', s).forEach(function (a) { a.rel = 'noopener'; });
    $$('.media img,.strip img', s).forEach(function (im) { if (im.complete) im.classList.add('ready'); im.addEventListener('load', function () { im.classList.add('ready'); }); im.addEventListener('error', function () { im.classList.add('ready'); }); });
    $$('video', s).forEach(function (v) {
      v.muted = true; v.setAttribute('muted', ''); v.playsInline = true; v.preload = 'metadata';
      var ok = function () { v.classList.add('ready'); };
      v.addEventListener('loadeddata', ok); v.addEventListener('error', ok); setTimeout(ok, 2500);
      var b = v.parentNode.querySelector('.snd');
      var loud = function () { if (v.muted) { v.muted = false; v.controls = true; if (b) b.classList.add('off'); buzz(6); var p = v.play(); if (p && p.catch) p.catch(function () {}); } };
      if (v.closest('.wall')) return; // 表紙の壁は、押すとその 1 枚へ飛ぶ（Feed）
      v.addEventListener('click', loud); if (b) b.addEventListener('click', loud);
    });
    if (it.key && S.swipe) { s.appendChild(el('div', 'swipe-hint l', svg('saved'))); s.appendChild(el('div', 'swipe-hint r', svg('x'))); }
    s._it = it;
    return s;
  }

  // 縦に 1 枚ずつ送る画面。opts: {items, own, nres, start, inbox, title, onIndex}
  function Feed(host, opts) {
    var self = this;
    this.opts = opts; this.items = opts.items; this.idx = 0;
    var f = this.el = el('div', 'feed');
    var bar = this.bar = el('div', 'topbar', (opts.back ? '<button class="back" type="button" aria-label="戻る">' + svg('back') + '</button>' : '') +
      (opts.title ? '<span class="ttl">' + esc(opts.title) + '</span>' : '') + '<div class="bar"><i></i></div><span class="count"></span>');
    if (opts.back) bar.querySelector('.back').onclick = opts.back;
    host.appendChild(bar); host.appendChild(f);
    var tracker = this.tracker = new Tracker(opts.own || '', opts.nres || 0); TRACKERS.push(tracker);
    var secs = this.secs = this.items.map(dress);
    secs.forEach(function (s) { f.appendChild(s); });
    paintActs(f);
    var timers = this.timers = new Map(); // スライド → 1.5 秒の待ち（1 枚に 1 本だけ）
    this.io = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        var s = e.target, it = s._it, vs = $$('video', s); // 表紙の壁は 12 本を同時に流す
        if (e.isIntersecting && e.intersectionRatio >= 0.6) {
          s.classList.add('in');
          var i = secs.indexOf(s); self.setIdx(i);
          vs.forEach(function (v) { var p = v.play(); if (p && p.catch) p.catch(function () {}); });
          if (opts.inbox) rememberLocal(it);
          if (!timers.has(s)) timers.set(s, setTimeout(function () { tracker.mark(it, it.i + 1); }, 1500));
        } else {
          vs.forEach(function (v) { if (!v.paused) v.pause(); });
          clearTimeout(timers.get(s)); timers.delete(s);
          if (!e.isIntersecting) s.classList.remove('in');
        }
      });
    }, { root: f, threshold: [0, 0.6, 1] });
    secs.forEach(function (s) { self.io.observe(s); });
    this.setIdx(0);
    if (opts.start) requestAnimationFrame(function () { f.scrollTop = secs[opts.start] ? secs[opts.start].offsetTop : 0; });
    // 表紙の壁のタイル：data-go="<日>#<sid>"（日ごとのページは sid だけ）の 1 枚へ
    if (f.addEventListener) f.addEventListener('click', function (e) {
      var t = e.target.closest && e.target.closest('.tile'); if (!t) return;
      var g = t.dataset.go || '', k = g.indexOf('#'), d = k < 0 ? '' : g.slice(0, k), sid = g.slice(k + 1);
      var to = secs.filter(function (s) { return s._it.sid === sid && (!d || s._it.day === d); })[0];
      if (to) { buzz(5); f.scrollTo({ top: to.offsetTop, behavior: 'auto' }); }
    });
    if (S.swipe) swipeable(f);
    pullToRefresh(f, host, opts.refresh);
  }
  Feed.prototype.setIdx = function (i) {
    this.idx = i;
    var n = this.secs.length, w = n ? ((i + 1) / n) * 100 : 0;
    this.bar.querySelector('.bar i').style.width = w + '%';
    this.bar.querySelector('.count').textContent = n ? (i + 1) + ' / ' + n : '';
    if (this.opts.onIndex) this.opts.onIndex(i, n);
  };
  Feed.prototype.go = function (d) { var s = this.secs[Math.max(0, Math.min(this.secs.length - 1, this.idx + d))]; if (s) this.el.scrollTo({ top: s.offsetTop, behavior: motionOn() ? 'smooth' : 'auto' }); };
  Feed.prototype.destroy = function () { this.io.disconnect(); this.timers.forEach(function (t) { clearTimeout(t); }); this.tracker.send(); var i = TRACKERS.indexOf(this.tracker); if (i >= 0) TRACKERS.splice(i, 1); $$('video', this.el).forEach(function (v) { v.pause(); v.removeAttribute('src'); v.load(); }); };

  // 横に払う：右＝保存、左＝興味なし
  function swipeable(f) {
    var st = null;
    f.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse') return;
      var s = e.target.closest('.feed>section'); if (!s || !s._it || !s._it.key || e.target.closest('video,a,button')) return;
      st = { s: s, x: e.clientX, y: e.clientY, dx: 0, on: false };
    }, { passive: true });
    f.addEventListener('pointermove', function (e) {
      if (!st) return;
      var dx = e.clientX - st.x, dy = e.clientY - st.y;
      if (!st.on) { if (Math.abs(dy) > 14) { st = null; return; } if (Math.abs(dx) > 16 && Math.abs(dx) > Math.abs(dy) * 1.6) st.on = true; else return; }
      st.dx = dx; var k = Math.min(1, Math.abs(dx) / 110);
      $$(':scope>.media,:scope>.txt,:scope>.fig', st.s).forEach(function (c) { c.style.transition = 'none'; c.style.transform = 'translateX(' + dx * .55 + 'px) rotate(' + dx * .02 + 'deg)'; });
      var hl = st.s.querySelector('.swipe-hint.l'), hr = st.s.querySelector('.swipe-hint.r');
      if (hl) { hl.style.opacity = dx > 0 ? k : 0; hl.style.transform = 'scale(' + (.6 + .4 * (dx > 0 ? k : 0)) + ')'; }
      if (hr) { hr.style.opacity = dx < 0 ? k : 0; hr.style.transform = 'scale(' + (.6 + .4 * (dx < 0 ? k : 0)) + ')'; }
      if (k >= 1 && !st.buzzed) { st.buzzed = true; buzz(8); } else if (k < 1) st.buzzed = false;
    }, { passive: true });
    var end = function () {
      if (!st) return; var s = st.s, dx = st.dx, on = st.on; st = null;
      $$(':scope>.media,:scope>.txt,:scope>.fig', s).forEach(function (c) { c.style.transition = 'transform calc(.45s * var(--k) + .01s) var(--spring)'; c.style.transform = ''; });
      $$('.swipe-hint', s).forEach(function (h) { h.style.opacity = 0; h.style.transform = ''; });
      if (!on || Math.abs(dx) < 110) return;
      var a = s.querySelector('.acts'); if (!a) return;
      var k = a.dataset.k, cat = (STATE.saved[k] || {}).cat || '';
      if (dx > 0 && cat !== '3') act(a, 'save', null);
      if (dx < 0 && cat !== '0') act(a, 'nope', null);
    };
    f.addEventListener('pointerup', end); f.addEventListener('pointercancel', end);
  }

  // 引っ張って更新（いちばん上で下へ引く）
  function pullToRefresh(sc, host, fn) {
    if (!fn) return;
    var p = el('div', 'ptr', svg('refresh')); host.appendChild(p);
    var y0 = null, d = 0, busy = false;
    sc.addEventListener('touchstart', function (e) { if (sc.scrollTop <= 0 && !busy) { y0 = e.touches[0].clientY; d = 0; } }, { passive: true });
    sc.addEventListener('touchmove', function (e) {
      if (y0 == null) return; d = e.touches[0].clientY - y0;
      if (d <= 0 || sc.scrollTop > 0) { p.style.opacity = 0; p.style.transform = ''; return; }
      var m = Math.min(90, d * .45);
      p.style.transition = 'none'; p.style.opacity = Math.min(1, m / 60); p.style.transform = 'translateY(' + m + 'px) rotate(' + m * 4 + 'deg)';
      if (m >= 70 && !p._b) { p._b = 1; buzz(8); } else if (m < 70) p._b = 0;
    }, { passive: true });
    sc.addEventListener('touchend', function () {
      if (y0 == null) return; y0 = null;
      var go = d * .45 >= 70;
      p.style.transition = 'transform calc(.4s * var(--k) + .01s) var(--spring), opacity .25s';
      if (!go) { p.style.opacity = 0; p.style.transform = ''; return; }
      busy = true; p.classList.add('spin'); p.style.transform = 'translateY(56px)';
      Promise.resolve(fn()).catch(function () {}).then(function () { busy = false; p.classList.remove('spin'); p.style.opacity = 0; p.style.transform = ''; });
    });
  }

  // ---------------------------------------------------------------- 一覧のカード
  function card(it, i, big) {
    var c = el('button', 'card' + (big ? ' big' : ''));
    c.type = 'button'; c.style.setProperty('--i', i);
    if (it.key) c.dataset.k = it.key;
    var ic = { mail: 'mail', ask: 'ask', papers: 'paper', flow: 'chart', split: 'chart', shelf: 'tried', tried: 'tried', cover: 'spark', end: 'check' }[it.kind] || 'image';
    var th = it.poster ? '<div class="th" style="background-image:url(&quot;' + esc(it.poster) + '&quot;)"></div>'
      : it.video ? '<div class="th"><video src="' + esc(it.video) + '#t=0.8" muted playsinline preload="metadata"></video></div>'
        : '<div class="th ph">' + svg(ic) + '</div>';
    var when = it.day && it.day !== (PAGES.inbox && PAGES.inbox.own) ? md(it.day) : '';
    c.innerHTML = th + '<div class="bd"><div class="lb"><span class="dot"></span>' + esc(it.label || '') + (when && it.label.indexOf(when) < 0 ? ' · ' + when : '') + '</div>' +
      '<div class="tt">' + esc(it.head || '（見出しなし）') + '</div>' + (it.pts[0] ? '<div class="sm">' + esc(it.pts[0]) + '</div>' : '') + '</div>' +
      '<span class="mk" hidden>' + svg('saved') + '</span>';
    return c;
  }
  function cardList(host, items, onOpen, big) {
    var l = el('div', 'list');
    items.forEach(function (it, i) { var c = card(it, i, big); c.onclick = function () { buzz(5); onOpen(i); }; l.appendChild(c); });
    host.appendChild(l); paintActs(l);
    return l;
  }

  // ---------------------------------------------------------------- 画面の骨組み
  var TABS = [
    { id: 'home', name: 'ホーム', ic: 'home' }, { id: 'tried', name: '試した物', ic: 'tried' }, { id: 'days', name: '日ごと', ic: 'days' },
    { id: 'saved', name: '保存', ic: 'saved' }, { id: 'settings', name: '設定', ic: 'settings' }
  ];
  var app = $('#app'), views = {}, cur = null, homeFeed = null, reader = null;
  var tabbar = el('nav', 'tabbar');
  TABS.forEach(function (t) {
    var b = el('button', 'tab', '<span class="ic">' + svg(t.ic) + (t.id === 'home' || t.id === 'saved' ? '<span class="badge"></span>' : '') + '</span><b>' + t.name + '</b>');
    b.type = 'button'; b.dataset.tab = t.id; b.onclick = function () { tapTab(t.id); };
    tabbar.appendChild(b);
    var v = views[t.id] = el('div', 'view'); v.hidden = true; v.dataset.v = t.id; app.appendChild(v);
  });
  app.appendChild(tabbar);

  function tapTab(id) {
    buzz(6);
    if (reader) { closeReader(true); }
    if (id === cur) { // もう一度押したら先頭へ
      if (id === 'home' && homeFeed) homeFeed.el.scrollTo({ top: 0, behavior: motionOn() ? 'smooth' : 'auto' });
      var sc = $('.scroll', views[id]); if (sc) sc.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (cur === 'home' && id !== 'home') history.pushState({ tab: id }, '', '#' + id); else history.replaceState({ tab: id }, '', id === 'home' ? location.pathname : '#' + id);
    show(id);
  }
  function show(id) {
    if (!views[id]) id = 'home';
    var prev = cur; cur = id;
    $$('.tab', tabbar).forEach(function (b) { b.classList.toggle('on', b.dataset.tab === id); });
    Object.keys(views).forEach(function (k) { views[k].hidden = k !== id; });
    var v = views[id];
    if (prev && motionOn()) { v.classList.remove('enter'); void v.offsetWidth; v.classList.add('enter'); }
    if (homeFeed) { var vid = $('.feed>section.in video', views.home); if (vid) { if (id === 'home') { var p = vid.play(); if (p && p.catch) p.catch(function () {}); } else vid.pause(); } }
    if (RENDER[id]) RENDER[id](v);
  }
  window.addEventListener('popstate', function (e) {
    if (reader) { closeReader(); return; }
    show((e.state && e.state.tab) || 'home');
  });

  // ---------------------------------------------------------------- 読む画面（日ごと・保存・一覧から開く）
  function openReader(o) {
    if (reader) closeReader(true);
    var scr = el('div', 'screen' + (motionOn() ? ' in' : ''));
    document.body.appendChild(scr);
    var f = new Feed(scr, { items: o.items, own: o.own, nres: o.nres, start: o.start || 0, inbox: o.inbox, title: o.title, back: function () { history.back(); } });
    reader = { el: scr, feed: f };
    history.pushState({ tab: cur, reader: 1 }, '', location.hash || '#' + cur);
    var hv = $('.feed>section.in video', views.home); if (hv) hv.pause();
  }
  function closeReader(now) {
    if (!reader) return; var r = reader; reader = null;
    r.feed.destroy();
    if (now || !motionOn()) { r.el.remove(); return; }
    r.el.classList.remove('in'); r.el.classList.add('out');
    setTimeout(function () { r.el.remove(); }, 420);
  }

  // ---------------------------------------------------------------- 各タブ
  var RENDER = {};
  function skeleton(v, n, tall) { v.innerHTML = ''; var s = el('div', 'scroll'), l = el('div', 'list'); for (var i = 0; i < (n || 4); i++) l.appendChild(el('div', 'sk' + (tall && i === 0 ? ' tall' : ''))); s.appendChild(l); v.appendChild(s); }
  function errorBox(v, e, retry) {
    v.innerHTML = ''; var s = el('div', 'scroll'), b = el('div', 'empty');
    var auth = e && e.auth;
    b.innerHTML = svg(auth ? 'refresh' : 'ask') + '<b>' + (auth ? 'ログインが切れたようです' : '読み込めませんでした') + '</b><span>' +
      (auth ? '開き直すと，Cloudflare のログインに進みます．' : esc((e && e.message) || 'つながりを確かめてください')) + '</span>';
    var btn = el('button', 'btn', svg('refresh') + '<span>' + (auth ? '開き直す' : 'もう一度') + '</span>'); btn.type = 'button';
    btn.onclick = function () { if (auth) location.reload(); else retry(); };
    b.appendChild(btn); s.appendChild(b); v.appendChild(s);
  }

  // 見出しの下に 1 行だけ知らせを出す（s が空なら消す）
  function setNote(v, s) {
    var box = $('.topbar', v) || $('.head', v) || $('.empty', v); if (!box) return;
    var n = $('.stat', box);
    if (!s) { if (n) n.remove(); return; }
    (n || box.appendChild(el('p', 'stat'))).textContent = s;
  }

  // ホーム
  var homeKey = '';
  RENDER.home = function (v) {
    var p = PAGES.inbox;
    if (!p) { if (!v.firstChild) skeleton(v, 3, true); return; }
    var key = p.html.length + ':' + p.made + ':' + S.home + ':' + S.swipe;
    if (homeKey === key && v.firstChild) return;
    homeKey = key;
    if (homeFeed) { homeFeed.destroy(); homeFeed = null; }
    v.innerHTML = '';
    var items = research(p); if (p.day === 'inbox') items = freshInbox(items);
    var title = p.day === 'inbox' ? 'まだ見ていない分' : md(p.own) + ' のブリーフ';
    setBadge('home', items.filter(function (x) { return x.kind !== 'cover' && x.kind !== 'end'; }).length);
    if (!items.length) { v.innerHTML = '<div class="scroll"><div class="empty">' + svg('check') + '<b>全部見ました</b><span>新しい物は毎朝 6 時に届きます</span></div></div>'; setNote(v, homeNote()); return; }
    if (S.home === 'swipe') {
      homeFeed = new Feed(v, { items: items, own: p.own, nres: p.n, inbox: p.day === 'inbox', title: title, refresh: refreshAll });
    } else {
      var sc = el('div', 'scroll'); v.appendChild(sc);
      // 見なかった日のまとめ（retool catchup.py）は表紙の題と要約を見出しに出す。ふだんの表紙は見出しが兼ねる
      var cv = items.filter(function (x) { return x.kind === 'cover'; })[0], sum = '', h1 = cv && $('h1', cv.el);
      if (h1 && /日分のまとめ/.test(txt(h1))) {
        title = txt(h1);
        sum = '<ol>' + $$('.pts li', cv.el).map(function (li) { return '<li>' + esc(txt(li)) + '</li>'; }).join('') + '</ol>' +
          $$('.hint', cv.el).slice(0, 1).map(function (p) { return '<p>' + esc(txt(p)) + '</p>'; }).join('');
      }
      items = items.filter(function (x) { return x.kind !== 'cover' && x.kind !== 'end'; });
      sc.appendChild(el('div', 'head', '<h1>' + esc(title) + '</h1><p>' + items.length + ' 枚・上から大事な順</p>'));
      if (sum) sc.appendChild(el('div', 'sum', sum));
      cardList(sc, items, function (i) { openReader({ items: items, own: p.own, nres: p.n, start: i, inbox: p.day === 'inbox', title: title }); }, S.home === 'big');
      pullToRefresh(sc, v, refreshAll);
    }
    setNote(v, homeNote());
  };

  // 試した物（入口の試した物。無ければいちばん新しい日の物）
  RENDER.tried = function (v) {
    var p = PAGES.inbox, items = p ? triedOf(p) : [];
    if (!items.length && DAYS.length && PAGES[DAYS[0]]) items = triedOf(PAGES[DAYS[0]]);
    var key = 't:' + items.length + ':' + (p && p.made) + ':' + S.type;
    if (v._k === key && v.firstChild) return; v._k = key;
    v.innerHTML = '';
    if (!p) { skeleton(v, 4); return; }
    var sc = el('div', 'scroll'); v.appendChild(sc);
    sc.appendChild(el('div', 'head', '<h1>試した物</h1><p>夜のうちに手元で動かした結果</p>'));
    if (!items.length) { sc.appendChild(el('div', 'empty', svg('tried') + '<b>まだありません</b><span>夜に試した物がここに並びます</span>')); return; }
    cardList(sc, items, function (i) { openReader({ items: items, own: p.own, nres: p.n, start: i, inbox: p.day === 'inbox', title: '試した物' }); });
    pullToRefresh(sc, v, refreshAll);
  };

  // 日ごと
  var DAYS = [];
  RENDER.days = function (v) {
    loadDays();
    var note = daysNote();
    var key = 'd:' + DAYS.join(',') + ':' + DAYS.filter(function (d) { return PAGES[d]; }).length + ':' + DAYS.filter(function (d) { return PAGE_ERR[d]; }).length + ':' + DAYS_OK + ':' + note;
    if (v._k === key && v.firstChild) return; v._k = key;
    if (!DAYS.length && DAYS_ERR) { errorBox(v, DAYS_ERR, function () { DAYS_ERR = null; loadDays(true); RENDER.days(v); }); return; }
    v.innerHTML = '';
    var sc = el('div', 'scroll'); v.appendChild(sc);
    sc.appendChild(el('div', 'head', '<h1>日ごと</h1><p>その朝に届いた分だけ．ホームには，ここからまだ見ていない物が集まります</p>'));
    setNote(v, note);
    if (!DAYS.length && DAYS_OK) { sc.appendChild(el('div', 'empty', svg('days') + '<b>まだありません</b><span>毎朝のブリーフがここに並びます</span>')); return; }
    if (!DAYS.length) { var l0 = el('div', 'list'); for (var j = 0; j < 4; j++) l0.appendChild(el('div', 'sk tall')); sc.appendChild(l0); return; }
    var l = el('div', 'list'), today = todayJst();
    DAYS.forEach(function (d, i) {
      var p = PAGES[d], b = el('button', 'day' + (d === today ? ' today' : '')); b.type = 'button'; b.style.setProperty('--i', i);
      var dt = new Date(d + 'T12:00:00Z'), ago = daysAgo(d, today), rel = ago <= 0 ? '今日' : ago === 1 ? '昨日' : ago + ' 日前';
      var cover = p ? p.items.filter(function (x) { return x.kind === 'cover'; })[0] : null;
      var lines = cover ? $$('.pts li,.tile b', cover.el).slice(0, 3).map(txt) : [];
      var pics = p ? p.items.filter(function (x) { return x.poster; }).slice(0, 3).map(function (x) { return '<i style="background-image:url(&quot;' + esc(x.poster) + '&quot;)"></i>'; }).join('') : '';
      b.innerHTML = '<div class="dt"><b>' + md(d) + '</b><span>' + WEEK[dt.getUTCDay()] + ' · ' + WEEK_JA[dt.getUTCDay()] + '曜</span><em>' + rel + '</em></div>' +
        (lines.length ? '<ol>' + lines.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ol>' : (p ? '' : '<ol><li>' + (PAGE_ERR[d] ? '読み込めませんでした．押すと読み直します' : '読み込み中…') + '</li></ol>')) +
        (pics ? '<div class="pics">' + pics + '</div>' : '');
      b.onclick = function () { buzz(5); openDay(d); };
      l.appendChild(b);
    });
    sc.appendChild(l);
    pullToRefresh(sc, v, function () { DAYS_AT = 0; return loadDays(true); });
  };
  function daysAgo(d, today) { return Math.round((Date.parse(today) - Date.parse(d)) / 864e5); }
  function todayJst() { return new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10); }
  function openDay(d) {
    var go = function (p) { openReader({ items: p.items, own: p.own, nres: p.n, title: md(d) + ' のブリーフ' }); };
    if (PAGES[d]) return go(PAGES[d]);
    toast('読み込み中…');
    loadPage(d).then(function (p) { rerender('days'); go(p); }, function (e) { toast(e && e.auth ? 'ログインが切れたようです．開き直してください' : '読み込めませんでした'); });
  }

  // 保存した物（入口と日ごとのページから、保存した鍵のスライドを集める）
  RENDER.saved = function (v) {
    loadDays();
    var seen = {}, items = [];
    ['inbox'].concat(DAYS).forEach(function (d) {
      var p = PAGES[d]; if (!p) return;
      p.items.forEach(function (it) { var c = (STATE.saved[it.key] || {}).cat; if (it.key && c && c !== '0' && !seen[it.key]) { seen[it.key] = 1; items.push(it); } });
    });
    var note = daysNote();
    var key = 's:' + items.map(function (x) { return x.key; }).join(',') + ':' + Object.keys(PAGES).length + ':' + note;
    if (v._k === key && v.firstChild) return; v._k = key;
    v.innerHTML = '';
    var sc = el('div', 'scroll'); v.appendChild(sc);
    var n = Object.keys(STATE.saved).filter(function (k) { return STATE.saved[k].cat !== '0'; }).length;
    sc.appendChild(el('div', 'head', '<h1>保存</h1><p>' + (items.length ? items.length + ' 件（7 日分のブリーフにある物）' : '保存した物') + (n > items.length ? '・古い物を含め全部で ' + n + ' 件' : '') + '</p>'));
    setNote(v, note);
    if (!items.length) { sc.appendChild(el('div', 'empty', svg('saved') + '<b>' + (note ? '読めた分にはありません' : 'まだありません') + '</b><span>スライドの「保存」を押すか，右へ払うとここに入ります</span>')); return; }
    cardList(sc, items, function (i) { openReader({ items: items, own: '', nres: 0, start: i, title: '保存した物' }); });
  };
  function refreshSavedBadge() { setBadge('saved', Object.keys(STATE.saved).filter(function (k) { return STATE.saved[k].cat !== '0'; }).length || ''); if (cur === 'saved') { views.saved._k = ''; RENDER.saved(views.saved); } }
  function setBadge(tab, n) { var b = $('.tab[data-tab=' + tab + '] .badge', tabbar); if (b) b.textContent = n ? (n > 99 ? '99+' : n) : ''; }

  // 設定
  RENDER.settings = function (v) {
    TYPES.forEach(function (t) { loadFont(t.id); });
    v.innerHTML = '';
    var sc = el('div', 'scroll'); v.appendChild(sc);
    sc.appendChild(el('div', 'head', '<h1>設定</h1><p>見た目と手触りを選ぶ．気に入らない物は後で消します</p>'));
    var w = el('div', 'set'); sc.appendChild(w);
    var sec = function (title, note) { w.appendChild(el('h3', '', esc(title))); if (note) w.appendChild(el('p', 'note', esc(note))); };

    sec('書体', '見出し・本文・数字の組み合わせ');
    var g = el('div', 'opts');
    TYPES.forEach(function (t) {
      var o = el('button', 'opt' + (S.type === t.id ? ' on' : '')); o.type = 'button';
      o.style.setProperty('--ofh', t.fh); o.style.setProperty('--ofb', t.fb); o.style.setProperty('--ofn', t.fn); o.style.setProperty('--ohw', t.hw);
      o.innerHTML = '<div class="s1">朝のブリーフ</div><div class="s2">GPU で流体を一から作る解説</div><div class="s3">12/5 · 7/29</div><div class="nm">' + t.name + '</div>';
      o.onclick = function () { set('type', t.id); };
      g.appendChild(o);
    });
    w.appendChild(g);

    sec('配色');
    g = el('div', 'opts');
    COLORS.forEach(function (c) {
      var o = el('button', 'opt' + (S.color === c.id ? ' on' : '')); o.type = 'button';
      o.innerHTML = '<div class="sw">' + c.sw.map(function (x) { return '<i style="background:' + x + '"></i>'; }).join('') + '</div><div class="nm" style="margin:0;color:var(--ink);font-size:14px">' + c.name + '</div>';
      o.onclick = function () { set('color', c.id); };
      g.appendChild(o);
    });
    w.appendChild(g);

    sec('ホームの形');
    w.appendChild(seg('home', [['swipe', '1 枚ずつ'], ['list', '一覧'], ['big', '大きな絵']]));
    sec('動き', '画面の切り替え・カードの出入り・押した時の手応え');
    w.appendChild(seg('motion', [['full', 'しっかり'], ['calm', '控えめ'], ['off', 'なし']]));
    sec('文字の大きさ');
    w.appendChild(seg('size', [['m', '標準'], ['l', '大きめ'], ['xl', '特大']]));
    sec('操作');
    w.appendChild(toggle('haptic', '押した時に震える', '保存・タブ・引っ張って更新'));
    w.appendChild(toggle('swipe', '横に払って保存・興味なし', 'ホームで右へ払うと保存，左へ払うと興味なし'));
    w.appendChild(toggle('autoNext', '興味なしで次へ送る', '興味なしを押したら次のスライドへ'));

    sec('ほか');
    var ln = el('div', 'links');
    ln.innerHTML = '<a href="/timelog">時間の記録<small>毎日の表と診断</small></a><a href="/digest/classic">前の画面で開く<small>↗</small></a>';
    var rb = el('button', '', '中身を取り直す<small>控えを消して読み直す</small>'); rb.type = 'button';
    rb.onclick = function () { if (window.caches) caches.delete(CK).then(function () { location.reload(); }); else location.reload(); };
    ln.appendChild(rb); w.appendChild(ln);
    w.appendChild(el('p', 'ver', 'Synapse Digest · 器 ' + esc(VERSION)));
  };
  function set(k, val) {
    if (S[k] === val) return;
    S[k] = val; saveSettings(); buzz(8);
    var run = function () { applySettings(); homeKey = ''; Object.keys(views).forEach(function (id) { views[id]._k = ''; }); if (k === 'home' || k === 'swipe') RENDER.home(views.home); RENDER.settings(views.settings); };
    if (document.startViewTransition && motionOn() && (k === 'color' || k === 'type' || k === 'size')) {
      var sc = $('.scroll', views.settings), y = sc ? sc.scrollTop : 0;
      document.startViewTransition(function () { run(); var s2 = $('.scroll', views.settings); if (s2) s2.scrollTop = y; });
    } else { var sc2 = $('.scroll', views.settings), y2 = sc2 ? sc2.scrollTop : 0; run(); var s3 = $('.scroll', views.settings); if (s3) s3.scrollTop = y2; }
  }
  function seg(k, opts) {
    var s = el('div', 'seg'), knob = el('i', 'knob'); s.appendChild(knob);
    opts.forEach(function (o) { var b = el('button', S[k] === o[0] ? 'on' : '', esc(o[1])); b.type = 'button'; b.onclick = function () { set(k, o[0]); }; s.appendChild(b); });
    requestAnimationFrame(function () { var on = $('button.on', s); if (on) { knob.style.left = on.offsetLeft + 'px'; knob.style.width = on.offsetWidth + 'px'; } });
    return s;
  }
  function toggle(k, label, note) {
    var b = el('button', 'tg' + (S[k] ? ' on' : ''), '<span><b>' + esc(label) + '</b><small>' + esc(note) + '</small></span><i></i>'); b.type = 'button';
    b.onclick = function () { set(k, !S[k]); };
    return b;
  }

  // ---------------------------------------------------------------- 読み込み
  function loadPage(d) {
    return getJSON(API.page(d)).then(function (j) {
      var p = parse(j); PAGES[d] = p; delete PAGE_ERR[d]; cachePut('page-' + d, { day: j.day, html: j.html, fallback: j.fallback });
      // 圏外では service worker が控えを 200 で返す。サーバーは 3 時間より古い入口を出さない（lib/digest.ts の inboxIsFresh）ので、それより古い時も控え
      if (d === 'inbox') { INBOX_BAD = navigator.onLine === false || (p.day === 'inbox' && Date.now() - madeAt(p) > 190 * 60e3) ? 'old' : ''; setNote(views.home, homeNote()); }
      return p;
    }).catch(function (e) {
      PAGE_ERR[d] = 1;
      if (d === 'inbox') { INBOX_BAD = e && e.auth ? 'auth' : 'old'; setNote(views.home, homeNote()); }
      throw e;
    });
  }
  var PAGE_ERR = {}, INBOX_BAD = ''; // INBOX_BAD：'auth'＝ログイン切れ、'old'＝新しい中身を読めていない、''＝読めた（まだ読んでいない時も）
  function madeAt(p) { return Date.parse((p.made || '') + ':00+09:00'); } // 時刻が無ければ NaN
  function homeNote() {
    var p = PAGES.inbox; if (!p) return '';
    var at = (isNaN(madeAt(p)) ? md(p.own) : md(p.made.slice(0, 10)) + ' ' + p.made.slice(11).replace(/^0/, '')) + ' の分';
    if (INBOX_BAD) return (INBOX_BAD === 'auth' ? 'ログインが切れています' : '新しい中身を読めていません') + '（' + at + '）';
    return p.fallback ? 'まだ見ていない分が届いていないので，' + md(p.own) + ' のブリーフです' : '';
  }
  var DAYS_AT = 0, DAYS_ERR = null, DAYS_OK = false, daysP = null, daysGen = 0;
  function daysNote() {
    if (DAYS_ERR) return DAYS_ERR.auth ? 'ログインが切れています' : '新しい一覧を読めていません';
    return DAYS.some(function (d) { return PAGE_ERR[d] && !PAGES[d]; }) ? '読み込めなかった日があります' : '';
  }
  // 一覧といちばん新しい日まで読んだら終わり、残りの日は裏で読み続ける。返すのは、そこまで読めたかどうか
  function loadDays(force) {
    if (daysP && !force && Date.now() - DAYS_AT < (DAYS_ERR ? 30e3 : 5 * 60e3)) return daysP;
    DAYS_AT = Date.now();
    var gen = ++daysGen; // 読み直しが始まったら、前の回の残りは読まない
    daysP = getJSON(API.days).then(function (j) {
      if (gen !== daysGen) return true;
      DAYS = (j.days || []).filter(function (d) { return DAY_RE.test(d); }); cachePut('days', DAYS);
      DAYS_ERR = null; DAYS_OK = true;
      rerender('days'); rerender('saved');
      var q = DAYS.slice();
      var one = function (d) { return loadPage(d).then(function () { return true; }, function () { return false; }).then(function (ok) { rerender('days'); rerender('saved'); rerender('tried'); return ok; }); };
      var run = function () { if (gen !== daysGen || !q.length) return; one(q.shift()).then(run); };
      if (!q.length) return true;
      return one(q.shift()).then(function (ok) { run(); run(); return ok; }); // 残りは新しい日から順に、一度に 2 本まで
    }).catch(function (e) {
      if (gen !== daysGen) return false;
      DAYS_ERR = e || {}; DAYS_AT = Date.now();
      rerender('days'); rerender('saved');
      return false;
    });
    return daysP;
  }
  function rerender(id) { if (cur === id && !reader) RENDER[id](views[id]); }
  function loadState() {
    return Promise.all([getJSON(API.saved), getJSON(API.trial)]).then(function (v) {
      STATE.saved = v[0] || {}; STATE.trial = v[1] || {}; cachePut('state', STATE); paintActs(document); refreshSavedBadge(); return true;
    }).catch(function () { return false; });
  }
  function refreshAll() {
    return Promise.all([loadPage('inbox').then(function () { homeKey = ''; rerender('home'); views.tried._k = ''; rerender('tried'); }), loadState(), loadDays(true)])
      .then(function (r) { toast(INBOX_BAD ? '新しい中身を読めませんでした' : r[1] && r[2] ? '新しくしました' : '一部を読み込めませんでした'); }, function (e) { toast(e && e.auth ? 'ログインが切れたようです．開き直してください' : '読み込めませんでした'); });
  }

  function boot() {
    show((history.state && history.state.tab) || (location.hash || '').slice(1) || 'home');
    var splash = $('.splash');
    var hide = function () { var s = splash; if (s) { splash = null; s.classList.add('gone'); setTimeout(function () { s.remove(); }, 500); } };
    Promise.all([cacheGet('page-inbox'), cacheGet('state'), cacheGet('days')]).then(function (c) {
      if (c[1]) STATE = c[1];
      if (c[2]) DAYS = c[2];
      if (c[0]) { PAGES.inbox = parse(c[0]); RENDER[cur](views[cur]); hide(); }
      if (DAYS.length) DAYS.forEach(function (d) { cacheGet('page-' + d).then(function (x) { if (x && !PAGES[d]) { PAGES[d] = parse(x); } }); });
      var had = !!c[0], old = c[0] ? c[0].html : '';
      loadState();
      loadPage('inbox').then(function (p) {
        if (!had) { RENDER[cur](views[cur]); hide(); return; }
        if (p.html === old) return;
        var atTop = !homeFeed || homeFeed.idx === 0;
        if (cur !== 'home' || atTop) { homeKey = ''; rerender('home'); views.tried._k = ''; rerender('tried'); }
        else freshPill();
      }, function (e) {
        hide();
        if (!had) errorBox(views.home, e, function () { skeleton(views.home, 3, true); boot(); });
        else if (e && e.auth) toast('ログインが切れたようです．開き直すと続きます');
      });
      setTimeout(function () { loadDays(); }, 1200);
    });
    setTimeout(hide, 4000);
  }
  function freshPill() {
    var b = $('.fresh', views.home) || views.home.appendChild(el('button', 'fresh', '新しい中身があります ↻'));
    b.type = 'button'; requestAnimationFrame(function () { b.classList.add('on'); });
    b.onclick = function () { b.remove(); homeKey = ''; RENDER.home(views.home); buzz(8); };
  }

  // しばらく離れてから戻ったら中身を取り直し、器が新しくなっていれば知らせる（PWA は閉じずに裏に残るので、開き直しても古いまま見え続ける）
  var hiddenAt = 0;
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) { hiddenAt = Date.now(); return; }
    if (!hiddenAt || Date.now() - hiddenAt < 10 * 60e3) return;
    hiddenAt = 0;
    loadState();
    loadPage('inbox').then(function (p) {
      var atTop = !homeFeed || homeFeed.idx === 0;
      if (atTop || cur !== 'home') { homeKey = ''; rerender('home'); views.tried._k = ''; rerender('tried'); } else freshPill();
    }, function () {});
    fetch(location.pathname, { credentials: 'same-origin', cache: 'no-store' }).then(function (r) { return r.text(); }).then(function (h) {
      var m = /app\.js\?v=([\w.]+)/.exec(h);
      if (m && m[1] !== VERSION) {
        var b = $('.fresh', views.home) || document.body.appendChild(el('button', 'fresh', '新しい版があります ↻'));
        b.textContent = '新しい版があります ↻'; b.type = 'button'; b.style.position = 'fixed';
        requestAnimationFrame(function () { b.classList.add('on'); });
        b.onclick = function () { location.reload(); };
      }
    }).catch(function () {});
  });

  // PC のキーボード
  document.addEventListener('keydown', function (e) {
    if (e.target && /INPUT|TEXTAREA/.test(e.target.tagName)) return;
    var f = reader ? reader.feed : (cur === 'home' ? homeFeed : null); if (!f) return;
    if (['ArrowDown', 'PageDown', ' '].indexOf(e.key) >= 0) { e.preventDefault(); f.go(1); }
    else if (['ArrowUp', 'PageUp'].indexOf(e.key) >= 0) { e.preventDefault(); f.go(-1); }
    else if (e.key === 'Escape' && reader) history.back();
  });

  boot();
})();

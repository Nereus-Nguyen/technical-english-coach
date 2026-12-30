(() => {
'use strict';
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const use = n => (window.claude && window.claude.use) ? window.claude.use(n).catch(() => null) : Promise.resolve(null);
const fold = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');

/* ---------- ngày ---------- */
const dayNum = (d = new Date()) => Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5);
const today = () => dayNum();
const dayKey = n => { const d = new Date(n * 864e5); return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0'); };
const viDate = n => { const d = new Date(n * 864e5); return d.getUTCDate() + '/' + (d.getUTCMonth() + 1) + '/' + d.getUTCFullYear(); };
const nf = n => Number(n).toLocaleString('vi-VN');
const WD = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];

/* ---------- dữ liệu ---------- */
let C = [], L = null, R = null;
const byN = {}, byCh = {};
const DUE = 0, IVL = 1, EASE = 2, REPS = 3, LAPS = 4, FIRST = 5;
const S = { srs: {}, set: { newPer: 15, src: 'route', lv: 1 }, wrong: [], days: {}, les: {}, tests: {}, mis: {}, st: {}, my: [], myDel: [], t: 0 };
const STANDALONE = !window.claude;
const STEPS = [
  ['the', 'Thẻ từ ôn cách quãng', 20, 'the-tu'],
  ['bai', 'Bài học theo lộ trình', 70, null],
];

/* ---------- lưu trữ ---------- */
const LS = 'tec-v1';
let db = null, uid = null;
function loadLocal() { try { return JSON.parse(localStorage.getItem(LS) || 'null'); } catch (e) { return null; } }
function saveLocal() { try { localStorage.setItem(LS, JSON.stringify({ srs: S.srs, set: S.set, wrong: S.wrong, days: S.days, les: S.les, tests: S.tests, mis: S.mis, st: S.st, my: S.my, myDel: S.myDel, t: S.t })); } catch (e) { /* không lưu được trên máy */ } }
function setSync(m) { $('sync').textContent = m; }
const pend = {}, busy = {}, tmr = {};
function queue(doc, fn) { pend[doc] = fn; clearTimeout(tmr[doc]); tmr[doc] = setTimeout(() => flush(doc), 1500); }
async function flush(doc) {
  if (busy[doc] || !pend[doc] || !db) return;
  const fn = pend[doc]; delete pend[doc]; busy[doc] = 1;
  try { await db.doc('data/users/' + uid + '/' + doc).set(fn()); setSync('Đã lưu vào tài khoản. Mở trên máy khác sẽ thấy cùng tiến độ.'); }
  catch (e) { setSync(e && e.code === 'quota_exceeded' ? 'Kho lưu trữ đã đầy, tiến độ mới chỉ lưu trên máy này.' : 'Chưa lưu được lên tài khoản, tạm lưu trên máy này.'); }
  finally { busy[doc] = 0; if (pend[doc]) flush(doc); }
}
function flushAll() { Object.keys(pend).forEach(k => { clearTimeout(tmr[k]); flush(k); }); }
addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushAll(); });
addEventListener('pagehide', flushAll);
function persist(...what) {
  S.t = Date.now(); saveLocal();
  if (!db) return;
  if (what.includes('srs')) queue('srs', () => ({ cards: S.srs, t: S.t }));
  if (what.includes('prefs')) queue('prefs', () => ({ set: S.set, wrong: S.wrong, les: S.les, tests: S.tests, mis: S.mis, st: S.st, t: S.t }));
  if (what.includes('my')) queue('my', () => ({ cards: S.my, del: S.myDel, t: S.t }));
  if (what.includes('day')) { const k = dayKey(today()), rec = S.days[k]; queue('d' + k, () => Object.assign({}, rec, { t: Date.now() })); }
}
const better = (a, b) => !a ? b : !b ? a : (b[REPS] > a[REPS] || (b[REPS] === a[REPS] && b[DUE] > a[DUE])) ? b : a;
function mergeDay(a, b) {
  if (!a) return JSON.parse(JSON.stringify(b)); if (!b) return a;
  const o = { steps: Object.assign({}, a.steps, b.steps), rev: Math.max(a.rev || 0, b.rev || 0), neu: Math.max(a.neu || 0, b.neu || 0) };
  const ta = a.tq || [0, 0], tb = b.tq || [0, 0]; o.tq = ta[1] >= tb[1] ? ta : tb; return o;
}
async function initDb() {
  const [d, u] = await Promise.all([use('db'), use('user')]);
  if (!d || !u) { setSync(STANDALONE ? 'Bản web: tiến độ lưu trong trình duyệt này. Muốn chuyển sang máy khác, dùng nút Tải tiến độ ở trang Tiến độ.' : 'Tiến độ đang lưu trên máy này. Đăng nhập Claude để đồng bộ giữa điện thoại và máy tính.'); return; }
  let id = null; try { id = await u.id(); } catch (e) { id = null; }
  if (!id) { setSync('Tiến độ đang lưu trên máy này.'); return; }
  const warn = setTimeout(() => setSync('Chưa kết nối được kho lưu trữ, tạm lưu trên máy này.'), 10000);
  let snap;
  try { snap = await d.collection('data/users/' + id).get(); }
  catch (e) { clearTimeout(warn); setSync('Chưa đọc được tiến độ trên tài khoản, tạm lưu trên máy này.'); return; }
  clearTimeout(warn);
  db = d; uid = id;
  let push = false;
  for (const s of snap.docs) {
    const v = s.data(); if (!v) continue;
    if (s.id === 'srs' && v.cards) {
      const m = {}; const keys = new Set([...Object.keys(v.cards), ...Object.keys(S.srs)]);
      keys.forEach(k => { m[k] = better(v.cards[k], S.srs[k]); if (m[k] !== v.cards[k]) push = true; });
      S.srs = m;
    } else if (s.id === 'prefs') {
      if ((v.t || 0) >= (S.t || 0)) { if (v.set) S.set = Object.assign({}, S.set, v.set); if (v.wrong) S.wrong = v.wrong.slice(); }
      if (v.les) Object.entries(v.les).forEach(([k, x]) => { const a = S.les[k]; if (!a) { S.les[k] = { s: x.s.slice(), d: x.d || 0 }; return; } const m = { s: a.s.map((y, i) => (y || x.s[i]) ? 1 : 0), d: a.d || x.d || 0 }; if (m.s.join() !== x.s.join() || m.d !== (x.d || 0)) push = true; S.les[k] = m; });
      if (v.tests) Object.entries(v.tests).forEach(([k, x]) => {
        const a = S.tests[k];
        if (x && Array.isArray(x.s)) { if (!a || !Array.isArray(a.s)) { S.tests[k] = { s: x.s.slice() }; return; } const m = a.s.map((y, i) => (y || x.s[i]) ? 1 : 0); if (m.join() !== x.s.join()) push = true; S.tests[k] = { s: m }; return; }
        if (!a || x.best > a.best) S.tests[k] = Object.assign({}, x); else if (a.best > (x.best || 0)) push = true;
      });
      if (v.mis) Object.entries(v.mis).forEach(([k, x]) => { const a = S.mis[k]; if (!a || x[1] > a[1] || (x[1] === a[1] && x[0] > a[0])) S.mis[k] = x.slice(); else if (a[1] > x[1]) push = true; });
      if (v.st) Object.entries(v.st).forEach(([k, x]) => { const a = S.st[k]; if (!a || x[1] > a[1]) S.st[k] = x.slice(); else if (a[1] > x[1]) push = true; });
    } else if (s.id === 'my') {
      mergeMy(v);
    } else if (s.id.startsWith('d')) {
      const k = s.id.slice(1); S.days[k] = mergeDay(S.days[k], v);
    }
  }
  saveLocal();
  setSync('Đã kết nối tài khoản. Tiến độ đồng bộ giữa các máy.');
  if (push && !snap.metadata.fromCache) persist('srs', 'prefs', 'my');
  if (!(D().rev)) buildQueue();
  rerender();
}

/* ---------- giọng đọc ---------- */
let tts = null, dict = null, sample = null;
const sayClean = t => String(t).replace(/\.\.\./g, ' ').replace(/\s\/\s/g, ', ').replace(/[()]/g, ', ').replace(/^[AB]:\s*/, '');
function fallbackSay(lines, rate) {
  const ss = window.speechSynthesis; if (!ss) return Promise.resolve();
  ss.cancel();
  return new Promise(res => {
    lines.forEach((l, i) => { const u = new SpeechSynthesisUtterance(l.text); u.lang = 'en-US'; u.rate = rate || 1; if (l.onstart) u.onstart = l.onstart; if (i === lines.length - 1) { u.onend = res; u.onerror = res; } ss.speak(u); });
  });
}
function say(text, opt = {}) {
  const rate = opt.rate || 1;
  if (tts) return tts.speak(sayClean(text), { language: 'en', rate, voice: opt.voice }).catch(() => {});
  return fallbackSay([{ text: sayClean(text) }], rate);
}
function stopSay() { if (tts) { try { tts.stop(); } catch (e) { /* đã dừng */ } } if (window.speechSynthesis) speechSynthesis.cancel(); }
document.addEventListener('click', e => { const b = e.target.closest('[data-say]'); if (b) say(b.dataset.say, { rate: $('dSlow').checked ? 0.8 : 1 }); });

/* ---------- mic (dictation) ---------- */
let micT = null;
function micAvailable() { return !!dict; }
function startMic(target) {
  if (!dict) return false;
  if (micT) { dict.stop().catch(() => {}); return false; }
  micT = target;
  dict.start().catch(e => { micT = null; target.end(e && e.code); if (e && e.code === 'not_granted') { dict = null; micNote(); } });
  target.timer = setTimeout(() => { if (micT === target) dict.stop().catch(() => {}); }, target.max || 15000);
  return true;
}
/* bản web chạy ngoài Claude: dùng nhận dạng giọng nói của trình duyệt (Chrome, Edge) */
function browserDictation() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition; if (!SR) return null;
  const h = { p: [], f: [], s: [] }; let rec = null;
  const emit = (k, v) => h[k].forEach(fn => { try { fn(v); } catch (e) { /* bỏ qua */ } });
  return {
    onPartial: fn => h.p.push(fn), onFinal: fn => h.f.push(fn), onState: fn => h.s.push(fn),
    start() {
      return new Promise((res, rej) => {
        try {
          rec = new SR(); rec.lang = 'en-US'; rec.interimResults = true; rec.continuous = true;
          rec.onresult = ev => { let part = ''; for (let i = ev.resultIndex; i < ev.results.length; i++) { const r = ev.results[i]; if (r.isFinal) emit('f', { text: r[0].transcript.trim() }); else part += r[0].transcript; } if (part) emit('p', { text: part.trim() }); };
          rec.onerror = ev => { if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') { const e = new Error('not_granted'); e.code = 'not_granted'; rej(e); } };
          rec.onend = () => { rec = null; emit('s', { state: 'idle' }); };
          rec.onstart = () => { emit('s', { state: 'listening' }); res(); };
          rec.start();
        } catch (e) { rej(e); }
      });
    },
    stop() { try { if (rec) rec.stop(); } catch (e) { /* đã dừng */ } return Promise.resolve(); },
  };
}
function micNote() {
  const m = dict ? '' : STANDALONE ? 'Phần Nói cần trình duyệt Chrome hoặc Edge (cho phép dùng micro). Ở đây bạn vẫn nghe và đọc to theo được.' : 'Phần Nói cần Chrome hoặc ứng dụng Claude trên máy tính (cửa sổ chính). Ở đây bạn vẫn nghe và đọc to theo được.';
  $('micNote').textContent = m; $('rMic').classList.toggle('hide', !dict);
}

/* ---------- hỏi Claude ---------- */
async function ask(input, out, st, opt = {}) {
  if (!sample) { st.textContent = 'Phần có Claude chưa dùng được ở đây.'; return null; }
  st.textContent = 'Claude đang trả lời…';
  try {
    const r = await sample(input, { modelTier: 'default', cache: false, onText: ({ text }) => { if (out) out.textContent = text; if (opt.scroll) opt.scroll(); } });
    st.textContent = r.truncated ? 'Câu trả lời bị cắt bớt.' : '';
    if (out) out.textContent = r.text;
    return r.text;
  } catch (e) {
    const c = e && e.code;
    st.textContent = c === 'rate_limited' ? 'Đang hết lượt Claude, thử lại sau ít phút.' : c === 'not_granted' ? 'Bạn đã tắt quyền hỏi Claude cho trang này.' : 'Claude chưa trả lời được, thử lại sau.';
    if (c === 'not_granted') { sample = null; }
    return null;
  }
}

/* ---------- tiến độ ngày ---------- */
function D(k = dayKey(today())) { return S.days[k] || (S.days[k] = { steps: {}, rev: 0, neu: 0, tq: [0, 0] }); }
function markStep(s) { const d = D(); if (!d.steps[s]) { d.steps[s] = 1; persist('day'); } renderHome(); }
function stepsOn(n) { const d = S.days[dayKey(n)]; return d ? Object.keys(d.steps || {}).length : 0; }
function streak() { let n = today(), c = 0; if (!stepsOn(n)) n--; while (stepsOn(n)) { c++; n--; } return c; }

/* ---------- ôn cách quãng ---------- */
let Q = [], cur = null, flipped = false, preview = null;
const learned = () => Object.values(S.srs).filter(e => e[REPS] > 0).length;
const newToday = () => Object.values(S.srs).filter(e => e[FIRST] === today()).length;
function dueList() { const t = today(); return Object.entries(S.srs).filter(([n, e]) => e[DUE] <= t && byN[n]).sort((a, b) => a[1][DUE] - b[1][DUE]).map(([n]) => +n); }
function pickNew(k) {
  const src = S.set.src, order = src === 'route' ? L.route : [+src, ...L.route.filter(c => c !== +src)], out = [];
  for (const ch of order) { for (const c of byCh[ch] || []) { if (out.length >= k) return out; if (!S.srs[c.n]) out.push(c.n); } }
  return out;
}
function buildQueue() {
  const due = dueList(), news = pickNew(Math.max(0, S.set.newPer - newToday())), q = [];
  while (due.length || news.length) { for (let i = 0; i < 3 && due.length; i++) q.push(due.shift()); if (news.length) q.push(news.shift()); }
  Q = q; cur = Q[0] ?? null; flipped = false;
}
function nextIvl(e, g) {
  if (!e || e[REPS] === 0 || e[IVL] === 0) return g === 1 ? 0 : g === 2 ? 1 : g === 3 ? 1 : 3;
  const iv = e[IVL], ea = e[EASE];
  return g === 1 ? 0 : g === 2 ? Math.max(1, Math.round(iv * 1.2)) : g === 3 ? Math.max(iv + 1, Math.round(iv * ea)) : Math.round(iv * ea * 1.3) + 1;
}
const ivlTxt = d => d === 0 ? 'hôm nay' : d === 1 ? '1 ngày' : d < 31 ? d + ' ngày' : Math.round(d / 30) + ' tháng';
function grade(g) {
  if (cur == null) return;
  const t = today(), e = S.srs[cur] ? S.srs[cur].slice() : [t, 0, 2.5, 0, 0, t];
  const isNew = !S.srs[cur];
  const iv = nextIvl(S.srs[cur], g);
  if (g === 1) { if (e[REPS] > 0) { e[LAPS]++; e[EASE] = Math.max(1.3, e[EASE] - 0.2); } }
  else { if (g === 2) e[EASE] = Math.max(1.3, e[EASE] - 0.15); if (g === 4) e[EASE] += 0.15; e[REPS]++; }
  e[IVL] = iv; e[DUE] = t + iv;
  S.srs[cur] = e;
  const d = D(); d.rev = (d.rev || 0) + 1; if (isNew) d.neu = (d.neu || 0) + 1;
  Q.shift();
  if (g === 1) Q.splice(Math.min(3, Q.length), 0, cur);
  cur = Q[0] ?? null; flipped = false;
  if (cur == null) d.steps.the = 1;
  persist('srs', 'day');
  renderCard();
}
function chName(ch) { return (ch >= 16 ? '' : 'Chương ' + ch + '. ') + (L.chapters[ch] || ''); }
function secName(sec) {
  if (sec === 'my') return 'Thẻ của tôi';
  if (byL[sec]) return 'Bài: ' + byL[sec].title;
  const ft = R && /^[ai]\d+$/.test(sec) && findTopic(sec); if (ft) return ft.st.name + ': ' + ft.tp.vi;
  const s = L.sections.find(x => x.sec === sec); return s ? sec + ' ' + s.title : sec;
}
function cardHTML(c, back, mode) {
  const e = S.srs[c.n], tag = mode === 'preview' ? 'Tra cứu' : !e ? 'Thẻ mới' : e[REPS] === 0 && e[FIRST] === 0 ? (c.ch === 18 ? 'Thẻ mới' : c.ch === 19 ? 'Tự động hóa' : c.ch === 20 ? 'Kiến thức IT' : 'Từ bài học') : e[REPS] === 0 || e[IVL] === 0 ? 'Học lại' : 'Ôn tập';
  let h = '<div class="row" style="justify-content:space-between"><span class="pos">' + esc(secName(c.sec)) + '</span><span class="pos">' + tag + (c.ch === 18 ? '' : ' · mục ' + c.n) + '</span></div>'
    + '<div class="term">' + esc(c.term) + '</div><div class="ipa">' + esc(c.ipa) + '</div><div class="pos">' + esc(c.pos) + '</div>'
    + '<div class="row"><button type="button" class="spk" data-say="' + esc(c.term) + '">Nghe</button>'
    + (back ? '' : '<button type="button" class="pri" id="flip">Lật thẻ</button>') + '</div>';
  if (back) {
    h += '<div class="mean">' + esc(c.mean) + '</div>';
    if (c.use) h += '<div>' + esc(c.use) + '</div>';
    if (c.when) h += '<div class="small mut">Dùng khi: ' + esc(c.when) + (c.tone ? ' · ' + esc(c.tone) : '') + '</div>';
    if (c.sit) h += '<div class="small mut">Tình huống: ' + esc(c.sit) + '</div>';
    (c.ex || []).forEach(x => { h += '<div class="ex"><div class="row" style="justify-content:space-between;flex-wrap:nowrap;align-items:flex-start"><div><div class="en">' + (x[0] ? '<span class="pos">' + esc(x[0]) + ': </span>' : '') + esc(x[1]) + '</div><div class="vi">' + esc(x[2]) + '</div></div><button type="button" class="spk" data-say="' + esc(x[1]) + '">Nghe</button></div></div>'; });
    if (c.col) h += '<div class="chips">' + c.col.map(x => '<span>' + esc(x) + '</span>').join('') + '</div>';
    if (c.err) h += '<div class="err">' + c.err.map(esc).join('<br>') + '</div>';
    if (mode === 'preview') h += '<div class="row" style="margin-top:auto"><button type="button" id="backQ">Quay lại phần ôn</button></div>';
    else { const e2 = S.srs[c.n]; h += '<div class="rate">' + [[1, 'Quên', 'q1'], [2, 'Khó', ''], [3, 'Nhớ', ''], [4, 'Dễ', '']].map(([g, t, k]) => '<button type="button" class="' + k + '" data-g="' + g + '">' + t + '<small>' + ivlTxt(nextIvl(e2, g)) + '</small></button>').join('') + '</div>'; }
  }
  return h;
}
function renderCard() {
  if (!L) return;
  $('sDue').textContent = dueList().length; $('sNew').textContent = Math.max(0, S.set.newPer - newToday()); $('sDone').textContent = D().rev || 0;
  const el = $('card');
  if (preview) { el.innerHTML = cardHTML(preview, true, 'preview'); return; }
  if (cur == null) {
    el.innerHTML = '<h3>Xong phần thẻ từ hôm nay</h3><p>Bạn đã ôn hết thẻ đến hạn và học đủ ' + S.set.newPer + ' thẻ mới. Mai quay lại, các thẻ sẽ tự đến hạn ôn.</p><p class="mut small">Muốn học thêm? Tăng "Số thẻ mới mỗi ngày" ở bên cạnh.</p><div class="row" style="margin-top:auto"><a href="#bai"><button type="button" class="pri">Sang phần 2: Bài học theo lộ trình</button></a></div>';
    return;
  }
  el.innerHTML = cardHTML(byN[cur], flipped);
}
$('card').addEventListener('click', e => {
  if (e.target.closest('#flip')) { flipped = true; renderCard(); return; }
  if (e.target.closest('#backQ')) { preview = null; renderCard(); return; }
  const b = e.target.closest('[data-g]'); if (b) grade(+b.dataset.g);
});
addEventListener('keydown', e => {
  if (location.hash !== '#the-tu' || preview || cur == null || /input|textarea|select/i.test(e.target.tagName)) return;
  if (e.key === ' ' && !flipped) { e.preventDefault(); flipped = true; renderCard(); }
  else if (flipped && '1234'.includes(e.key)) grade(+e.key);
});
$('newPer').addEventListener('change', e => { S.set.newPer = +e.target.value; persist('prefs'); buildQueue(); renderCard(); });
$('src').addEventListener('change', e => { S.set.src = e.target.value; persist('prefs'); buildQueue(); renderCard(); });
$('q').addEventListener('input', e => {
  const q = fold(e.target.value.trim());
  if (q.length < 2) { $('res').innerHTML = ''; return; }
  const hits = C.filter(c => fold(c.term).includes(q) || fold(c.mean).includes(q)).slice(0, 30);
  $('res').innerHTML = hits.length ? hits.map(c => '<li data-n="' + c.n + '"><b>' + esc(c.term) + '</b><br><span class="small mut">' + esc(c.mean) + '</span></li>').join('') : '<li class="mut">Không tìm thấy.</li>';
});
$('res').addEventListener('click', e => { const li = e.target.closest('[data-n]'); if (li) { preview = byN[li.dataset.n]; renderCard(); $('card').scrollIntoView({ block: 'start' }); } });

/* ---------- nghe nói ---------- */
let dIdx = 0, dRes = {};
const words = s => String(s).toLowerCase().replace(/[’]/g, "'").replace(/[^a-z0-9' ]+/g, ' ').split(/\s+/).filter(Boolean);
function lcs(a, b) {
  const m = a.length, n = b.length, t = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i--) for (let j = n - 1; j >= 0; j--) t[i][j] = a[i] === b[j] ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1]);
  const hit = new Array(m).fill(false); let i = 0, j = 0;
  while (i < m && j < n) { if (a[i] === b[j]) { hit[i] = true; i++; j++; } else if (t[i + 1][j] >= t[i][j + 1]) i++; else j++; }
  return hit;
}
function renderDlgTabs() { $('dTabs').innerHTML = L.dialogues.map((d, i) => '<button type="button" data-i="' + i + '" aria-pressed="' + (i === dIdx) + '">' + esc(d.title) + '</button>').join(''); }
function saidHTML(en, said) {
  const tw = en.split(/\s+/), tn = tw.map(w => words(w)[0] || ''), hit = lcs(tn, words(said));
  const sc = Math.round(100 * hit.filter(Boolean).length / Math.max(1, tn.filter(Boolean).length));
  return { sc, h: '<b>' + sc + '%</b> · ' + tw.map((w, i) => (hit[i] || !tn[i]) ? esc(w) : '<span class="miss">' + esc(w) + '</span>').join(' ') + '<br><span class="mut">Bạn nói: ' + esc(said || '(không nghe rõ)') + '</span>' };
}
function renderDlg() {
  const d = L.dialogues[dIdx], vi = $('dVi').checked, hide = $('dHide').checked;
  $('dNote').textContent = d.note;
  $('dlg').innerHTML = d.lines.map((l, i) => {
    const me = l.s === 'Y', r = dRes[d.id + i];
    return '<div class="ln' + (me ? ' me' : '') + '" id="ln' + i + '"><span class="who">' + esc(d.roles[l.s]) + '</span><div><div class="en' + (me && hide ? ' blur' : '') + '">' + esc(l.en) + '</div>' + (vi ? '<div class="vi">' + esc(l.vi) + '</div>' : '') + '</div>'
      + '<div class="act"><button type="button" class="spk" data-say="' + esc(l.en) + '">Nghe</button>' + (me && dict ? '<button type="button" class="spk" data-mic="' + i + '">Nói</button>' : '') + (me && hide ? '<button type="button" class="spk" data-show="' + i + '">Xem câu</button>' : '') + '</div>'
      + (r ? '<div class="said">' + saidHTML(l.en, r).h + '</div>' : '') + '</div>';
  }).join('');
  dScore();
}
function dScore() {
  const d = L.dialogues[dIdx], mine = d.lines.map((l, i) => [l, i]).filter(([l]) => l.s === 'Y');
  const done = mine.filter(([l, i]) => dRes[d.id + i] != null), avg = done.length ? Math.round(done.reduce((s, [l, i]) => s + saidHTML(l.en, dRes[d.id + i]).sc, 0) / done.length) : 0;
  $('dScore').textContent = 'Đã nói ' + done.length + '/' + mine.length + ' câu của bạn' + (done.length ? ', khớp trung bình ' + avg + '%' : '') + '.';
  if (done.length === mine.length && avg >= 70) markStep('noi');
}
$('dTabs').addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (b) { stopSay(); dIdx = +b.dataset.i; renderDlgTabs(); renderDlg(); } });
['dVi', 'dHide'].forEach(id => $(id).addEventListener('change', renderDlg));
$('dlg').addEventListener('click', e => {
  const s = e.target.closest('[data-show]'); if (s) { const en = $('ln' + s.dataset.show).querySelector('.en'); en.classList.remove('blur'); return; }
  const b = e.target.closest('[data-mic]'); if (!b) return;
  if (micT) { dict.stop().catch(() => {}); return; }
  const i = +b.dataset.mic, d = L.dialogues[dIdx], key = d.id + i; let fin = '';
  const t = {
    max: 15000,
    final: x => { fin += (fin ? ' ' : '') + x; },
    partial: () => {},
    end: () => { clearTimeout(t.timer); dRes[key] = fin; renderDlg(); },
  };
  if (startMic(t)) { b.textContent = 'Dừng'; b.classList.add('rec'); }
});
$('dPlay').addEventListener('click', () => {
  const d = L.dialogues[dIdx], rate = $('dSlow').checked ? 0.8 : 1;
  const mark = i => { document.querySelectorAll('.ln').forEach(x => x.style.background = ''); const el = $('ln' + i); if (el) el.style.background = 'var(--pn)'; };
  if (tts) {
    const lines = d.lines.map((l, i) => ({ text: sayClean(l.en), voice: l.s === 'Y' ? 'rounded' : 'airy', id: 'l' + i, language: 'en', rate }));
    tts.speak(lines).catch(() => {}).finally(() => mark(-1));
  } else fallbackSay(d.lines.map((l, i) => ({ text: l.en, onstart: () => mark(i) })), rate).then(() => mark(-1));
});
$('dStop').addEventListener('click', stopSay);
$('dDone').addEventListener('click', () => markStep('noi'));

/* ---------- datasheet ---------- */
let sIdx = 0; const sOrd = {}, sAns = {};
function shuffle(n) { const a = [...Array(n).keys()]; for (let i = n - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function renderDs() {
  const d = L.datasheets[sIdx];
  $('sTabs').innerHTML = L.datasheets.map((x, i) => '<button type="button" data-i="' + i + '" aria-pressed="' + (i === sIdx) + '">' + esc(x.title) + '</button>').join('');
  $('sheet').innerHTML = '<header><span class="small">' + esc(d.tag) + ' · datasheet</span><b>' + esc(d.model) + '</b><span class="small">' + esc(d.intro) + '</span></header>'
    + '<div class="scroll"><table>' + d.specs.map(r => '<tr><td>' + esc(r[0]) + '</td><td>' + esc(r[1]) + '</td></tr>').join('') + '</table></div>'
    + '<details class="gl"><summary>Từ vựng trong bảng (xem khi bí)</summary><ul class="ph">' + d.glossary.map(g => '<li><div><b>' + esc(g[0]) + '</b><span>' + esc(g[1]) + '</span></div><button type="button" class="spk" data-say="' + esc(g[0]) + '">Nghe</button></li>').join('') + '</ul></details>';
  $('qz').innerHTML = d.questions.map((q, qi) => {
    const k = d.id + qi, ord = sOrd[k] || (sOrd[k] = shuffle(q.o.length)), a = sAns[k];
    return '<li><p>' + esc(q.q) + '</p><div class="opts">' + ord.map(oi => {
      const cls = a == null ? '' : oi === q.a ? 'ok' : oi === a ? 'no' : '';
      return '<button type="button" data-q="' + qi + '" data-o="' + oi + '" class="' + cls + '"' + (a != null ? ' disabled' : '') + '>' + esc(q.o[oi]) + '</button>';
    }).join('') + '</div>' + (a != null ? '<div class="why">' + (a === q.a ? 'Đúng. ' : 'Chưa đúng. ') + esc(q.x) + '</div>' : '') + '</li>';
  }).join('');
  const ans = d.questions.filter((q, qi) => sAns[d.id + qi] != null), ok = d.questions.filter((q, qi) => sAns[d.id + qi] === q.a).length;
  $('qzScore').textContent = ans.length === d.questions.length ? 'Kết quả: ' + ok + '/' + d.questions.length + ' câu đúng.' : '';
  if (ans.length === d.questions.length) markStep('ds');
}
$('sTabs').addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (b) { sIdx = +b.dataset.i; renderDs(); } });
$('qz').addEventListener('click', e => { const b = e.target.closest('[data-o]'); if (!b) return; const d = L.datasheets[sIdx]; sAns[d.id + b.dataset.q] = +b.dataset.o; renderDs(); });
$('dsGo').addEventListener('click', () => {
  const txt = $('dsIn').value.trim().slice(0, 6000);
  if (txt.length < 40) { $('dsSt').textContent = 'Dán một đoạn datasheet dài hơn một chút.'; return; }
  const p = 'Đây là một đoạn datasheet tiếng Anh do người học dán vào. Người học là Sales Engineer mới ra trường ở Việt Nam, tiếng Anh ' + lvTxt() + ', bán UPS, tủ điện và thiết bị tự động hóa.\n'
    + 'Trả lời bằng tiếng Việt, văn bản thường, không dùng markdown (không dùng dấu *, #, bảng). Theo đúng bố cục:\n'
    + '1. TÓM TẮT: thiết bị gì, dùng làm gì (2–3 câu).\n2. THÔNG SỐ CHÍNH: tối đa 10 dòng, mỗi dòng: tên thông số tiếng Anh – nghĩa tiếng Việt – ý nghĩa khi tư vấn khách.\n'
    + '3. TỪ NÊN HỌC: 8 từ hoặc cụm từ tiếng Anh – nghĩa.\n4. TỰ KIỂM TRA: 3 câu hỏi tiếng Anh đơn giản kèm đáp án.\nNếu đoạn văn không phải datasheet, chỉ nói ngắn gọn như vậy.\n\nĐoạn datasheet:\n---\n' + txt + '\n---';
  ask(p, $('dsOut'), $('dsSt'));
});

/* ---------- email ---------- */
let eIdx = 0;
const draftKey = id => 'tec-mail-' + id;
function renderEmail() {
  const m = L.emails[eIdx];
  $('eTabs').innerHTML = L.emails.map((x, i) => '<button type="button" data-i="' + i + '" aria-pressed="' + (i === eIdx) + '">' + esc(x.title) + '</button>').join('');
  $('eSit').innerHTML = '<b>Tình huống</b><p style="margin:6px 0 0">' + esc(m.situation) + '</p><b style="display:block;margin-top:12px">Email cần có</b><ul>' + m.points.map(p => '<li>' + esc(p) + '</li>').join('') + '</ul>';
  $('ePh').innerHTML = m.phrases.map(p => '<li><div><b>' + esc(p[0]) + '</b><span>' + esc(p[1]) + '</span></div><button type="button" class="spk" data-say="' + esc(p[0]) + '">Nghe</button></li>').join('');
  $('eSub').textContent = 'Subject: ' + m.subject;
  let dr = ''; try { dr = localStorage.getItem(draftKey(m.id)) || ''; } catch (e) { dr = ''; }
  $('eTxt').value = dr; $('eOut').textContent = ''; $('eSt').textContent = '';
  $('eMod').classList.add('hide'); $('eModTxt').textContent = m.model;
}
$('eTabs').addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (b) { eIdx = +b.dataset.i; renderEmail(); } });
$('eTxt').addEventListener('input', e => { try { localStorage.setItem(draftKey(L.emails[eIdx].id), e.target.value); } catch (x) { /* không lưu nháp được */ } });
const wc = s => (s.trim().match(/\S+/g) || []).length;
$('eGo').addEventListener('click', async () => {
  const m = L.emails[eIdx], txt = $('eTxt').value.trim();
  if (wc(txt) < 15) { $('eSt').textContent = 'Viết ít nhất vài câu rồi hãy nhờ chấm.'; return; }
  const p = 'Bạn là giáo viên tiếng Anh thương mại kỹ thuật, chấm email cho một người Việt mới đi làm Sales Engineer (tiếng Anh ' + lvTxt() + ').\n'
    + 'Tình huống: ' + m.situation + '\nEmail cần có các ý:\n- ' + m.points.join('\n- ') + '\nTiêu đề đã cho: ' + m.subject + '\n\nEmail của người học:\n---\n' + txt.slice(0, 4000) + '\n---\n\n'
    + 'Trả lời bằng tiếng Việt, văn bản thường, không dùng markdown (không dùng dấu *, #). Theo đúng bố cục:\n'
    + 'ĐIỂM: x/10\nĐỦ Ý: mỗi ý ở trên một dòng, ghi Có hoặc Thiếu.\nLỖI CẦN SỬA (tối đa 6): mỗi dòng: câu sai → câu đúng (giải thích ngắn).\n'
    + 'BẢN SỬA: email hoàn chỉnh bằng tiếng Anh, giữ ý và giọng của người học, câu ngắn, dễ hiểu.\nMẸO: một lời khuyên quan trọng nhất.';
  const r = await ask(p, $('eOut'), $('eSt'));
  if (r) markStep('mail');
});
$('eModel').addEventListener('click', () => { $('eMod').classList.remove('hide'); if (wc($('eTxt').value) >= 25) markStep('mail'); });
$('eCopy').addEventListener('click', () => { const m = L.emails[eIdx]; navigator.clipboard.writeText('Subject: ' + m.subject + '\n\n' + m.model).then(() => { $('eCopy').textContent = 'Đã chép'; }, () => { $('eCopy').textContent = 'Không chép được'; }); });

/* ---------- đóng vai ---------- */
let rIdx = 0, rp = null, rpCustom = null;
const rpList = () => rpCustom ? [rpCustom, ...L.roleplays] : L.roleplays;
function renderRp() {
  $('rTabs').innerHTML = rpList().map((r, i) => '<button type="button" data-i="' + i + '" aria-pressed="' + (i === rIdx) + '" style="text-align:start">' + esc(r.title) + '</button>').join('');
  $('rBrief').textContent = rpList()[rIdx].brief;
  const box = $('msgs');
  if (!rp || rp.id !== rpList()[rIdx].id) { box.innerHTML = '<div class="msg sys">Bấm Bắt đầu để AI nói câu đầu tiên.</div>'; }
  else box.innerHTML = rp.log.map(m => '<div class="msg ' + m.w + '">' + esc(m.t) + '</div>').join('');
  $('rStart').textContent = rp && rp.id === rpList()[rIdx].id ? 'Bắt đầu lại' : 'Bắt đầu';
  if (!sample) { $('rSt').textContent = 'Phần đóng vai cần quyền hỏi Claude, hiện chưa dùng được ở đây.'; }
}
function bubble(w, t) { const d = document.createElement('div'); d.className = 'msg ' + w; d.textContent = t; $('msgs').appendChild(d); $('msgs').scrollTop = 1e9; return d; }
const RP_LEVEL = { 1: 'Speak simple, clear English (CEFR A2–B1).', 2: 'Speak clear, natural workplace English (CEFR B1).', 3: 'Speak natural professional English (CEFR B1+ to B2), as a real client or manager would, including some pressure and follow-up questions.' };
const rRules = (s, lv) => '[Role-play instructions] ' + s + '\nRules: ' + (RP_LEVEL[lv] || RP_LEVEL[1]) + ' Each turn has 1 to 3 short sentences and at most one question. Stay in character the whole time. The learner is a Vietnamese junior sales engineer: do not correct their mistakes during the role-play, just continue naturally. No markdown, no lists, no emoji. Start now with your first line.';
async function aiTurn() {
  const el = bubble('', '…');
  const r = await ask(rp.msgs, el, $('rSt'), { scroll: () => { $('msgs').scrollTop = 1e9; } });
  if (!r) { el.remove(); return; }
  rp.msgs.push({ role: 'assistant', content: r }); rp.log.push({ w: '', t: r });
  if ($('rSpeak').checked) say(r);
}
$('rTabs').addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (b) { rIdx = +b.dataset.i; renderRp(); } });
$('rStart').addEventListener('click', () => { stopSay(); const r = rpList()[rIdx]; rp = { id: r.id, msgs: [{ role: 'user', content: rRules(r.setup, r.lv) }], log: [] }; $('msgs').innerHTML = ''; $('rStart').textContent = 'Bắt đầu lại'; aiTurn(); });
async function send() {
  const t = $('rIn').value.trim(); if (!t || !rp) { if (!rp) $('rSt').textContent = 'Bấm Bắt đầu trước.'; return; }
  stopSay(); $('rIn').value = ''; bubble('me', t); rp.log.push({ w: 'me', t }); rp.msgs.push({ role: 'user', content: t }); await aiTurn();
}
$('rSend').addEventListener('click', send);
$('rIn').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } });
$('rMic').addEventListener('click', () => {
  const b = $('rMic'), base = $('rIn').value;
  let fin = '';
  const t = {
    max: 40000,
    partial: x => { $('rIn').value = (base + ' ' + fin + ' ' + x).trim(); },
    final: x => { fin = (fin + ' ' + x).trim(); $('rIn').value = (base + ' ' + fin).trim(); },
    end: () => { clearTimeout(t.timer); b.textContent = 'Nói'; b.classList.remove('rec'); $('rIn').value = (base + ' ' + fin).trim(); },
  };
  if (micT) { dict.stop().catch(() => {}); return; }
  if (startMic(t)) { b.textContent = 'Dừng nói'; b.classList.add('rec'); }
});
const transcript = () => rp.log.map(m => (m.w === 'me' ? 'Learner: ' : 'AI: ') + m.t).join('\n');
$('rHint').addEventListener('click', () => {
  if (!rp || !rp.log.length) { $('rSt').textContent = 'Bấm Bắt đầu trước.'; return; }
  const el = bubble('sys', '…');
  ask('Đây là đoạn đóng vai tiếng Anh giữa AI và một Sales Engineer người Việt (tiếng Anh yếu). Tình huống: ' + rpList()[rIdx].brief + '\n\n' + transcript() + '\n\nGợi ý cho người học cách trả lời câu cuối của AI. Trả lời bằng tiếng Việt, không markdown:\nÝ NÊN NÓI: 1–2 dòng.\nCÂU MẪU: 2–3 câu tiếng Anh đơn giản người học có thể nói ngay.', el, $('rSt'));
});
$('rEnd').addEventListener('click', async () => {
  if (!rp || rp.log.filter(m => m.w === 'me').length < 2) { $('rSt').textContent = 'Trả lời ít nhất 2 lượt rồi hãy kết thúc.'; return; }
  stopSay();
  const el = bubble('sys', '…'); el.style.alignSelf = 'stretch'; el.style.textAlign = 'start';
  const r = await ask('Đây là bản ghi một buổi đóng vai tiếng Anh. Người học (Learner) là Sales Engineer người Việt mới ra trường, tiếng Anh ' + lvTxt(rpList()[rIdx].lv) + '. Tình huống: ' + rpList()[rIdx].brief + '\n\n' + transcript()
    + '\n\nHãy nhận xét bằng tiếng Việt, văn bản thường, không markdown, theo bố cục:\nTỔNG QUAN: 2 câu.\nĐIỂM: x/10 (giao tiếp và nội dung chuyên môn).\n3 LỖI CHÍNH: mỗi dòng: câu của bạn → câu nên nói (giải thích ngắn).\n'
    + '5 CÂU NÊN THUỘC cho tình huống này: tiếng Anh – nghĩa.\nVIỆC TIẾP THEO: một gợi ý luyện tập.', el, $('rSt'), { scroll: () => { $('msgs').scrollTop = 1e9; } });
  if (r) rp.log.push({ w: 'sys', t: r });
});

/* ---------- lộ trình và bài học ---------- */
let K = null;
const byL = {};
const LSTEP = [['Từ vựng', 10], ['Ngữ pháp', 10], ['Nghe', 10], ['Đọc', 10], ['Nói', 10], ['Viết', 10], ['Tình huống', 10]];
let curL = null, curS = 0, lQuiz = {};
const lAns = {}, lOrd = {}, lFlag = {};
function lp(id) { return S.les[id] || (S.les[id] = { s: [0, 0, 0, 0, 0, 0, 0], d: 0 }); }
const lDone = id => !!(S.les[id] && S.les[id].d);
const lCount = id => (S.les[id] ? S.les[id].s.filter(Boolean).length : 0);
const LVN = { 1: 'Cơ bản', 2: 'Trung cấp', 3: 'Nâng cao' };
const lvOf = id => (byL[id] && byL[id].lv) || 1;
const curLv = () => (curL && curL.lv) || S.set.lv || 1;
function lvTxt(lv) { lv = lv || curLv(); const x = K && K.levels[lv - 1]; return 'trình độ cấp ' + LVN[lv] + ' của lộ trình' + (x ? ' (mục tiêu ' + x.cefr + ')' : ''); }
const lvLessons = lv => K.path.filter(id => lvOf(id) === lv);
const lvDoneN = lv => lvLessons(lv).filter(lDone).length;
// bài tiếp theo: bắt đầu từ cấp người học chọn, hết thì quay lại các bài còn sót ở cấp thấp hơn
const nextLesson = () => K.path.find(id => lvOf(id) >= (S.set.lv || 1) && !lDone(id)) || K.path.find(id => !lDone(id)) || null;
const testPass = lv => !!(S.tests['b' + lv] && S.tests['b' + lv].best >= 14);
const capS = lv => (S.tests['c' + lv] && S.tests['c' + lv].s) || [0, 0];
const capDone = lv => capS(lv).every(Boolean);
const itDoneN = () => K.itpath.filter(lDone).length;
const lvComplete = lv => (lv === 4 ? itDoneN() === K.itpath.length : lvDoneN(lv) === 21) && testPass(lv) && capDone(lv);
const modOf = l => l.mod === 8 ? K.itmod : K.mods[l.mod - 1];
const modCount = l => K.lessons.filter(x => x.mod === l.mod && x.lv === l.lv).length;
const nextIt = cur => { const p = K.itpath, i = p.indexOf(cur); return p.slice(i + 1).find(id => !lDone(id)) || p.find(id => id !== cur && !lDone(id)) || null; };
function stepDone(i) {
  const p = lp(curL.id); if (p.s[i]) return;
  p.s[i] = 1;
  if (!p.d && p.s.every(Boolean)) { p.d = today(); D().steps.bai = 1; persist('day'); }
  persist('prefs'); renderStepper(); renderNav();
}
function qBlock(key, qs) {
  return '<ol class="qz">' + qs.map((q, qi) => {
    const k = key + qi, ord = lOrd[k] || (lOrd[k] = shuffle(q.o.length)), a = lAns[k];
    return '<li><p>' + esc(q.q) + '</p><div class="opts">' + ord.map(oi => '<button type="button" data-qk="' + k + '" data-o="' + oi + '" class="' + (a == null ? '' : oi === q.a ? 'ok' : oi === a ? 'no' : '') + '"' + (a != null ? ' disabled' : '') + '>' + esc(q.o[oi]) + '</button>').join('') + '</div>'
      + (a != null ? '<div class="why">' + (a === q.a ? 'Đúng. ' : 'Chưa đúng. ') + esc(q.x) + '</div>' : '') + '</li>';
  }).join('') + '</ol>';
}
const qAll = (key, qs) => qs.every((q, qi) => lAns[key + qi] != null);
const qOk = (key, qs) => qs.filter((q, qi) => lAns[key + qi] === q.a).length;
function vocabQuiz(l) {
  if (lQuiz[l.id]) return lQuiz[l.id];
  const pick = shuffle(l.vocab.length).slice(0, 5);
  return (lQuiz[l.id] = pick.map(i => {
    const v = l.vocab[i], others = shuffle(l.vocab.length).filter(j => j !== i).slice(0, 2).map(j => l.vocab[j].t);
    return { q: 'Từ nào có nghĩa: "' + v.m + '"?', o: [v.t, ...others], a: 0, x: v.t + ' ' + v.ipa + ': ' + v.m, vi: i };
  }));
}
const sayBtn = t => '<button type="button" class="spk" data-say="' + esc(t) + '">Nghe</button>';
const micBtn = (id, label) => dict ? '<button type="button" class="spk" data-lmic="' + id + '">' + (label || 'Nói') + '</button>' : '';
const BETTER = { 1: 'tiếng Anh đơn giản, câu ngắn (trình độ B1)', 2: 'tiếng Anh rõ ràng, tự nhiên trong công việc (trình độ B1+)', 3: 'tiếng Anh chuyên nghiệp, trang trọng khi cần (trình độ B2)' };
function fbPrompt(kind, task, points, ans, spoken, lv, rubric) {
  lv = lv || curLv();
  return 'Bạn là giáo viên tiếng Anh kỹ thuật, chấm bài cho một người Việt làm Sales Engineer ngành điện và công nghệ (UPS, tủ điện, tự động hóa, giải pháp IT), tiếng Anh ' + lvTxt(lv) + '. Chấm theo đúng yêu cầu của cấp này, không quá dễ, không quá khắt khe.\n'
    + 'Loại bài: ' + kind + '.\nĐề bài: ' + task + (points && points.length ? '\nCần có các ý: ' + points.join('; ') : '') + '\n'
    + (spoken ? 'Bài này được chuyển từ giọng nói thành chữ, có thể thiếu dấu câu và chữ hoa: đừng trừ điểm phần đó.\n' : '')
    + 'Bài của người học:\n---\n' + ans.slice(0, 3000) + '\n---\n'
    + 'Trả lời bằng tiếng Việt, văn bản thường, không dùng markdown (không dùng dấu *, #). Theo đúng bố cục:\n'
    + (rubric ? 'ĐIỂM THEO TIÊU CHÍ: Hoàn thành nhiệm vụ x/5; Bố cục và mạch lạc x/5; Ngữ pháp và độ chính xác x/5; Thuật ngữ và văn phong chuyên môn x/5; TỔNG x/20 (đạt từ 14/20).\n' : 'ĐIỂM: x/10\n')
    + 'ĐIỂM TỐT: 1–2 ý ngắn.\nCẦN SỬA (tối đa 5): mỗi dòng: câu của bạn → câu đúng (giải thích ngắn).\n'
    + 'BẢN TỐT HƠN: viết lại bằng ' + BETTER[lv] + ', giữ ý của người học.\nGHI NHỚ: một mẫu câu nên học thuộc.';
}
function answerBox(id, placeholder, mic) {
  let v = ''; try { v = localStorage.getItem('tec-les-' + curL.id + '-' + id) || ''; } catch (e) { v = ''; }
  return '<textarea class="ta" id="' + id + '" data-draft="' + id + '" placeholder="' + esc(placeholder) + '" aria-label="Câu trả lời">' + esc(v) + '</textarea>'
    + '<div class="row" style="margin-top:8px">' + (mic ? micBtn(id, 'Nói vào ô') : '') + (sample ? '<button type="button" class="pri" data-fb="' + id + '">Claude nhận xét</button>' : '') + '<button type="button" data-model="' + id + '">Xem bài mẫu</button><span class="small mut" id="' + id + 'St"></span></div>'
    + '<pre class="out" id="' + id + 'Out"></pre>';
}
function stepHTML(l, i) {
  const K1 = l.id + ':';
  if (i === 0) {
    const qz = vocabQuiz(l);
    return '<h3>10 từ của bài</h3><p class="mut small">Nghe từng từ, đọc to theo, rồi làm 5 câu kiểm tra nhanh. Xong bước này, 10 từ sẽ vào thẻ ôn từ ngày mai.</p>'
      + l.vocab.map(v => '<div class="vw"><div><b class="vt">' + esc(v.t) + '</b> <span class="ipa">' + esc(v.ipa) + '</span> <span class="pos">' + esc(v.pos) + '</span><div><b>' + esc(v.m) + '</b></div><div class="small">' + esc(v.en) + '</div><div class="small mut">' + esc(v.vi) + '</div></div><div class="row" style="align-items:flex-start">' + sayBtn(v.t) + '<button type="button" class="spk" data-say="' + esc(v.en) + '">Câu</button></div></div>').join('')
      + '<h4>Kiểm tra nhanh</h4>' + qBlock(K1 + 'v', qz)
      + (qAll(K1 + 'v', qz) ? '<p class="doneb">Đúng ' + qOk(K1 + 'v', qz) + '/5. Đã đưa 10 từ vào thẻ ôn.</p>' : '');
  }
  if (i === 1) {
    const g = l.gram;
    return '<h3>' + esc(g.t) + '</h3><ul class="gp">' + g.p.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul>'
      + '<h4>Ví dụ</h4><ul class="exl">' + g.ex.map(([en, vi]) => '<li><div><div>' + esc(en) + '</div><div class="vi">' + esc(vi) + '</div></div>' + sayBtn(en) + '</li>').join('') + '</ul>'
      + '<div class="tipb">' + esc(g.tip) + '</div><h4>Luyện 5 câu</h4>' + qBlock(K1 + 'g', l.gex)
      + (qAll(K1 + 'g', l.gex) ? '<p class="doneb">Đúng ' + qOk(K1 + 'g', l.gex) + '/5.</p>' : '')
      + '<h4>Sửa câu sai</h4><p class="mut small">Mỗi câu có nhiều nhất một lỗi. Sửa thẳng trong ô rồi bấm Kiểm tra. Nếu thấy câu đã đúng, giữ nguyên và bấm Kiểm tra.</p>'
      + l.fix.map((f, i) => typedItem('f', l.id, i, { pre: f.w, area: true })).join('');
  }
  if (i === 2) {
    const s = l.lis, show = lFlag[K1 + 'script'];
    return '<h3>' + esc(s.t) + '</h3><p class="mut small">Nghe 1–2 lần khi chưa xem lời, trả lời câu hỏi, rồi mới mở lời thoại để kiểm tra.</p>'
      + '<div class="row"><button type="button" class="pri" id="lPlay">Nghe cả bài</button><button type="button" id="lStop">Dừng</button><label class="row small"><input type="checkbox" id="lSlow"' + (lFlag.slow ? ' checked' : '') + '> Đọc chậm</label><button type="button" id="lScript">' + (show ? 'Ẩn lời thoại' : 'Hiện lời thoại') + '</button></div>'
      + (show ? '<div class="dlg">' + s.lines.map((x, j) => '<div class="ln" id="lln' + j + '"><span class="who">' + esc(s.roles[x.s] || x.s) + '</span><div><div class="en">' + esc(x.en) + '</div><div class="vi">' + esc(x.vi) + '</div></div><div class="act">' + sayBtn(x.en) + '</div></div>').join('') + '</div>' : '')
      + '<h4>Nghe và chép lại</h4><p class="mut small">Bấm nghe (có thể nghe nhiều lần), gõ lại đúng câu bạn nghe được. Chú ý số, đơn vị và mã hàng.</p>'
      + s.dic.map(j => typedItem('d', l.id, j, { line: s.lines[j].en })).join('')
      + '<h4>Câu hỏi</h4>' + qBlock(K1 + 'l', s.qs);
  }
  if (i === 3) {
    const r = l.read;
    let body = r.text ? '<div class="rtext">' + esc(r.text) + '</div>'
      : '<div class="scroll"><table class="rtab"><thead><tr>' + r.table[0].map(h => '<th>' + esc(h) + '</th>').join('') + '</tr></thead><tbody>' + r.table.slice(1).map(row => '<tr>' + row.map(c => '<td>' + esc(c) + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>';
    return '<h3>' + esc(r.title || r.t) + '</h3><p class="mut small">Đọc lướt tìm thông tin trước, chỉ mở phần từ vựng khi bí.</p>' + body
      + '<details class="gl" style="margin-top:12px"><summary>Từ vựng trong bài đọc</summary><ul class="ph">' + r.gl.map(g => '<li><div><b>' + esc(g[0]) + '</b><span>' + esc(g[1]) + '</span></div>' + sayBtn(g[0]) + '</li>').join('') + '</ul></details>'
      + '<h4>Câu hỏi</h4>' + qBlock(K1 + 'r', r.qs);
  }
  if (i === 4) {
    const sp = l.speak;
    return '<h3>Nói</h3><h4>1. Nghe rồi nói lại 4 câu mẫu</h4><div class="dlg">' + sp.model.map(([en, vi], j) => {
        const r = dRes[K1 + 'm' + j];
        return '<div class="ln me"><span class="who">Câu ' + (j + 1) + '</span><div><div class="en">' + esc(en) + '</div><div class="vi">' + esc(vi) + '</div></div><div class="act">' + sayBtn(en) + (dict ? '<button type="button" class="spk" data-smic="' + j + '">Nói</button>' : '') + '</div>' + (r != null ? '<div class="said">' + saidHTML(en, r).h + '</div>' : '') + '</div>';
      }).join('') + '</div>'
      + '<h4>2. Nhiệm vụ nói</h4><p>' + esc(sp.task) + '</p><div class="chipb">' + sp.hints.map(h => '<span>' + esc(h) + '</span>').join('') + '</div>'
      + '<p class="small mut">' + (dict ? 'Bấm "Nói vào ô" và nói, chữ sẽ hiện trong ô. Hoặc gõ nếu đang ở nơi không tiện nói.' : 'Gõ câu trả lời vào ô (phần nói cần Chrome hoặc ứng dụng Claude trên máy tính).') + '</p>'
      + answerBox('bSpk', 'Nói hoặc gõ câu trả lời bằng tiếng Anh…', true)
      + '<div class="model hide" id="bSpkMod"><div class="row" style="justify-content:space-between"><b>Bài mẫu</b>' + sayBtn(sp.sample) + '</div><pre>' + esc(sp.sample) + '</pre></div>';
  }
  if (i === 5) {
    const w = l.write;
    return '<h3>Viết</h3><h4 style="margin-top:0">Khởi động: nhớ lại từ của bài</h4><p class="mut small">Gõ từ còn thiếu. Gợi ý là nghĩa tiếng Việt và chữ cái đầu. Không mở lại bước Từ vựng nhé.</p>'
      + l.gap.map((gp, i) => typedItem('t', l.id, i, {})).join('')
      + '<h4>Bài viết</h4><p>' + esc(w.task) + '</p><b>Cần có</b><ul class="gp">' + w.points.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul>'
      + answerBox('bWr', 'Viết bằng tiếng Anh…', false)
      + '<div class="model hide" id="bWrMod"><div class="row" style="justify-content:space-between"><b>Bài mẫu</b><button type="button" class="spk" id="bCopy">Sao chép</button></div><pre>' + esc(w.sample) + '</pre></div>';
  }
  const c = l.case;
  return '<h3>Tình huống: ' + esc(c.t) + '</h3><div class="sit"><p style="margin:0">' + esc(c.sit) + '</p><p style="margin:8px 0 0"><b>Việc của bạn:</b> ' + esc(c.task) + '</p></div>'
    + (c.rp && sample ? '<p class="row" style="margin-top:12px"><button type="button" class="pri" id="bRp">Đóng vai tình huống này với AI</button><span class="small mut">Hoặc tự trả lời vào ô bên dưới.</span></p>' : '<p></p>')
    + answerBox('bCase', 'Câu trả lời của bạn bằng tiếng Anh…', true)
    + '<div class="model hide" id="bCaseMod"><div class="row" style="justify-content:space-between"><b>Gợi ý trả lời</b>' + sayBtn(c.sample) + '</div><pre>' + esc(c.sample) + '</pre></div>';
}
function stepIsDone(l, i) {
  const K1 = l.id + ':';
  if (i === 0) return qAll(K1 + 'v', vocabQuiz(l));
  if (i === 1) return qAll(K1 + 'g', l.gex) && l.fix.every((f, j) => tState['f|' + l.id + '|' + j]);
  if (i === 2) return qAll(K1 + 'l', l.lis.qs) && l.lis.dic.every(j => tState['d|' + l.id + '|' + j]);
  if (i === 3) return qAll(K1 + 'r', l.read.qs);
  return false;
}
function renderStepper() {
  if (!curL) return;
  const p = lp(curL.id);
  $('bSteps').innerHTML = LSTEP.map(([n], i) => '<button type="button" data-st="' + i + '" class="' + (p.s[i] ? 'ok ' : '') + (i === curS ? 'cur' : '') + '">' + (i + 1) + '. ' + n + (p.s[i] ? ' · xong' : '') + '</button>').join('');
}
function renderNav() {
  if (!curL) return;
  const p = lp(curL.id), nid = nextLesson();
  let h = '<span>' + (curS > 0 ? '<button type="button" data-st="' + (curS - 1) + '">← ' + LSTEP[curS - 1][0] + '</button>' : '') + '</span>';
  if (curS < 6) h += '<button type="button" class="pri" data-st="' + (curS + 1) + '">' + LSTEP[curS + 1][0] + ' →</button>';
  else if (p.d && curL.mod === 8) {
    const ni = nextIt(curL.id), itEnd = !ni && !(testPass(4) && capDone(4));
    h += '<span class="row">' + (itEnd ? '<a href="#kiem-tra-4"><button type="button" class="pri">Kiểm tra chuyên ngành IT →</button></a>' : '')
      + (ni ? '<a href="#bai-' + ni + '"><button type="button" class="pri">Bài IT tiếp theo →</button></a>' : '') + '</span>';
  }
  else if (p.d) {
    const lv = curL.lv, lvEnd = lvDoneN(lv) === 21 && !(testPass(lv) && capDone(lv));
    h += '<span class="row">' + (lvEnd ? '<a href="#kiem-tra-' + lv + '"><button type="button"' + (nid ? '' : ' class="pri"') + '>Kiểm tra cấp ' + LVN[lv] + ' →</button></a>' : '')
      + (nid ? '<a href="#bai-' + nid + '"><button type="button" class="pri">Bài tiếp theo →</button></a>' : '') + '</span>';
  }
  else h += '<span class="small mut">Còn ' + p.s.filter(x => !x).length + ' bước chưa xong.</span>';
  $('bNav').innerHTML = h + (p.d ? '<p class="doneb" style="width:100%">Bạn đã hoàn thành bài này. Từ vựng sẽ quay lại trong thẻ ôn.</p>' : '');
}
function renderStepBody() {
  $('bBody').innerHTML = stepHTML(curL, curS);
  if (stepIsDone(curL, curS)) stepDone(curS);
}
function openLesson(id) {
  const l = byL[id]; if (!l) return false;
  if (!curL || curL.id !== id) { curL = l; const p = lp(id); curS = Math.max(0, p.s.indexOf(0)); if (curS < 0) curS = 0; }
  const m = modOf(l);
  $('bKick').textContent = m.en + ' · ' + m.vi + ' · Cấp ' + LVN[l.lv] + ' · Bài ' + l.no + '/' + modCount(l);
  $('bTitle').textContent = l.title; $('bGoal').textContent = 'Mục tiêu: ' + l.goal;
  renderStepper(); renderStepBody(); renderNav();
  return true;
}
function goStep(i) { stopSay(); curS = i; renderStepper(); renderStepBody(); renderNav(); $('bSteps').scrollIntoView({ block: 'start' }); }
$('bSteps').addEventListener('click', e => { const b = e.target.closest('[data-st]'); if (b) goStep(+b.dataset.st); });
$('bNav').addEventListener('click', e => { const b = e.target.closest('[data-st]'); if (b) goStep(+b.dataset.st); });
$('bBody').addEventListener('input', e => { const t = e.target.closest('[data-draft]'); if (t) { try { localStorage.setItem('tec-les-' + curL.id + '-' + t.dataset.draft, t.value); } catch (x) { /* không lưu nháp */ } } });
$('bBody').addEventListener('change', e => { if (e.target.id === 'lSlow') lFlag.slow = e.target.checked; });
$('bBody').addEventListener('click', async e => {
  const l = curL, K1 = l.id + ':';
  const q = e.target.closest('[data-qk]');
  if (q) {
    if (lAns[q.dataset.qk] != null) return;
    lAns[q.dataset.qk] = +q.dataset.o;
    recLessonMcq(l, q.dataset.qk, +q.dataset.o);
    if (curS === 0 && qAll(K1 + 'v', vocabQuiz(l))) {
      const t = today(); let add = false;
      l.vocab.forEach(v => { if (!S.srs[v.n]) { S.srs[v.n] = [t + 1, 0, 2.5, 0, 0, 0]; add = true; } });
      if (add) persist('srs');
    }
    const y = scrollY; renderStepBody(); scrollTo(0, y); return;
  }
  if (e.target.id === 'lPlay') {
    const s = l.lis, rate = lFlag.slow ? 0.8 : 1, voices = {}; let vi = 0;
    const pool = ['airy', 'rounded', 'glassy', 'buttery'];
    s.lines.forEach(x => { if (!voices[x.s]) voices[x.s] = pool[vi++ % pool.length]; });
    if (tts) tts.speak(s.lines.map((x, j) => ({ text: sayClean(x.en), voice: voices[x.s], id: 'q' + j, language: 'en', rate }))).catch(() => {});
    else fallbackSay(s.lines.map(x => ({ text: x.en })), rate);
    return;
  }
  if (e.target.id === 'lStop') { stopSay(); return; }
  if (e.target.id === 'lScript') { lFlag[K1 + 'script'] = !lFlag[K1 + 'script']; const y = scrollY; renderStepBody(); scrollTo(0, y); return; }
  const sm = e.target.closest('[data-smic]');
  if (sm) {
    if (micT) { dict.stop().catch(() => {}); return; }
    const j = +sm.dataset.smic, key = K1 + 'm' + j; let fin = '';
    const t = { max: 15000, partial: () => {}, final: x => { fin += (fin ? ' ' : '') + x; }, end: () => { clearTimeout(t.timer); dRes[key] = fin; const y = scrollY; renderStepBody(); scrollTo(0, y); } };
    if (startMic(t)) { sm.textContent = 'Dừng'; sm.classList.add('rec'); }
    return;
  }
  const lm = e.target.closest('[data-lmic]');
  if (lm) {
    if (micT) { dict.stop().catch(() => {}); return; }
    const box = $(lm.dataset.lmic), base = box.value; let fin = '';
    const t = { max: 60000, partial: x => { box.value = (base + ' ' + fin + ' ' + x).trim(); }, final: x => { fin = (fin + ' ' + x).trim(); box.value = (base + ' ' + fin).trim(); },
      end: () => { clearTimeout(t.timer); lm.textContent = 'Nói vào ô'; lm.classList.remove('rec'); box.value = (base + ' ' + fin).trim(); box.dispatchEvent(new Event('input', { bubbles: true })); lFlag[K1 + 'spoken' + lm.dataset.lmic] = true; } };
    if (startMic(t)) { lm.textContent = 'Dừng nói'; lm.classList.add('rec'); }
    return;
  }
  const fb = e.target.closest('[data-fb]');
  if (fb) {
    const id = fb.dataset.fb, ans = $(id).value.trim();
    if (wc(ans) < 8) { $(id + 'St').textContent = 'Viết hoặc nói ít nhất vài câu rồi hãy nhờ nhận xét.'; return; }
    const kind = id === 'bSpk' ? 'nói (nhiệm vụ nói tự do)' : id === 'bWr' ? 'viết' : 'tình huống thực tế';
    const task = id === 'bSpk' ? l.speak.task : id === 'bWr' ? l.write.task : l.case.sit + ' Việc cần làm: ' + l.case.task;
    const pts = id === 'bWr' ? l.write.points : id === 'bSpk' ? l.speak.hints : [];
    const r = await ask(fbPrompt(kind, task, pts, ans, !!lFlag[K1 + 'spoken' + id]), $(id + 'Out'), $(id + 'St'));
    if (r) stepDone(curS);
    return;
  }
  const md = e.target.closest('[data-model]');
  if (md) {
    const id = md.dataset.model; $(id + 'Mod').classList.remove('hide');
    if (id !== 'bWr' || wc($('bWr').value) >= 20) stepDone(curS);
    else $(id + 'St').textContent = 'Bước Viết được tính xong khi bạn viết từ 20 từ trở lên hoặc có Claude nhận xét.';
    return;
  }
  if (e.target.id === 'bCopy') { navigator.clipboard.writeText(l.write.sample).then(() => { e.target.textContent = 'Đã chép'; }, () => { e.target.textContent = 'Không chép được'; }); return; }
  if (e.target.id === 'bRp') {
    rpCustom = { id: 'case-' + l.id, title: 'Bài học: ' + l.case.t, tag: 'Tình huống', brief: l.case.sit, setup: l.case.rp, lv: l.lv };
    rIdx = 0; rp = null; stepDone(6); location.hash = '#phong-van';
  }
});

function renderPath() {
  const nid = nextLesson(), done = K.path.filter(lDone).length, sel = S.set.lv || 1;
  $('lrLv').innerHTML = '<span class="small mut">Bắt đầu học từ cấp:</span>' + K.levels.map(lv => '<button type="button" data-lv="' + lv.id + '" aria-pressed="' + (lv.id === sel) + '">' + esc(lv.name) + '</button>').join('')
    + '<span class="small mut">Chọn cấp cao hơn nếu cấp dưới bạn đã nắm chắc. Bài còn sót ở cấp dưới vẫn mở bất cứ lúc nào.</span>';
  if (nid) {
    const l = byL[nid], m = modOf(l), c = lCount(nid);
    $('lrNext').innerHTML = '<div><span class="k">' + (c ? 'Đang học' : 'Bài tiếp theo') + ' · ' + done + '/63 bài đã xong</span><h3>' + esc(l.title) + '</h3><div class="mut small">' + esc('Cấp ' + LVN[l.lv] + ' · ' + m.en + ' · ' + m.vi + ' · Bài ' + l.no + '/3') + (c ? ' · ' + c + '/7 bước' : '') + '</div></div><a href="#bai-' + nid + '"><button type="button" class="pri">' + (c ? 'Học tiếp' : 'Bắt đầu bài') + '</button></a>';
  } else $('lrNext').innerHTML = '<div><span class="k">Xong 63/63 bài</span><h3>Bạn đã học hết cả 3 cấp</h3><div class="mut small">Hoàn thành các bài kiểm tra và thực hành cuối cấp còn lại để chốt kết quả.</div></div><a href="#kiem-tra-3"><button type="button" class="pri">Kiểm tra cấp Nâng cao</button></a>';
  $('lrLevels').innerHTML = K.levels.map(lv => {
    const dn = lvDoneN(lv.id), tb = S.tests['b' + lv.id], cs = capS(lv.id).filter(Boolean).length, full = lvComplete(lv.id);
    return '<article class="lvc' + (lv.id === sel ? ' on' : '') + '"><div class="row" style="justify-content:space-between"><span class="k">Cấp ' + lv.id + (full ? ' · hoàn thành' : '') + '</span><span class="cefr">' + esc(lv.cefr) + '</span></div>'
      + '<h3>' + esc(lv.name) + '</h3><p class="small">' + esc(lv.focus) + '</p><b class="small">Sau cấp này bạn làm được:</b><ul>' + lv.can.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul>'
      + '<div class="mprog"><b style="width:' + (100 * dn / 21) + '%"></b></div><p class="small mut" style="margin:6px 0 10px">' + dn + '/21 bài · Kiểm tra: ' + (tb ? tb.best + '/20' + (tb.best >= 14 ? ' (đạt)' : ' (cần 14)') : 'chưa làm') + ' · Thực hành: ' + cs + '/2</p>'
      + '<div class="row"><button type="button" data-golv="' + lv.id + '"' + (lv.id === sel ? ' class="pri"' : '') + '>Học cấp này</button><a href="#kiem-tra-' + lv.id + '"><button type="button">Kiểm tra cuối cấp</button></a></div></article>';
  }).join('');
  $('lrCycle').innerHTML = '<h3>Mỗi bài đi qua 5 giai đoạn</h3><ol class="cyc">' + K.cycle.map(c => '<li><b>' + esc(c.n) + '</b><span>' + esc(c.d) + '</span></li>').join('') + '</ol>'
    + '<p class="small mut">Mỗi mảng có 9 bài chia đều 3 cấp. Chủ đề quay lại ở cấp cao hơn với yêu cầu khó hơn (học xoắn ốc): Cơ bản mô tả, Trung cấp giải thích và so sánh, Nâng cao lập luận và thuyết phục.</p>';
  $('lrGrid').innerHTML = K.mods.map(m => {
    const ls = K.lessons.filter(l => l.mod === m.id).sort((a, b) => a.no - b.no), dn = ls.filter(l => lDone(l.id)).length;
    return '<div class="modr"><div><h3>' + m.id + '. ' + esc(m.en) + '</h3><div class="vi">' + esc(m.vi) + '</div><ul>' + m.desc.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul><div class="mprog"><b style="width:' + (100 * dn / ls.length) + '%"></b></div><div class="small mut" style="margin-top:4px">' + dn + '/' + ls.length + ' bài</div></div>'
      + K.levels.map(lv => '<div><div class="lvh">' + esc(lv.name) + ' · ' + esc(lv.cefr) + '</div><p class="cando">' + esc(m.can[lv.id - 1]) + '</p>'
        + ls.filter(l => l.lv === lv.id).map(l => { const c = lCount(l.id), st = lDone(l.id) ? 'done' : c ? 'doing' : ''; return '<a class="lc ' + st + '" href="#bai-' + l.id + '"><b>Bài ' + l.no + (st === 'done' ? ' · xong' : c ? ' · ' + c + '/7' : '') + '</b>' + esc(l.title) + '</a>'; }).join('') + '</div>').join('') + '</div>';
  }).join('');
  const m8 = K.itmod, itl = K.itpath.map(id => byL[id]), dn8 = itDoneN(), ni = nextIt(), tb4 = S.tests.b4, cs4 = capS(4).filter(Boolean).length;
  const lcard = l => { const c = lCount(l.id), st = lDone(l.id) ? 'done' : c ? 'doing' : ''; return '<a class="lc ' + st + '" href="#bai-' + l.id + '"><b>Bài ' + l.no + (st === 'done' ? ' · xong' : c ? ' · ' + c + '/7' : '') + '</b>' + esc(l.title) + '</a>'; };
  $('lrIt').innerHTML = '<div class="modr"><div><h3>' + esc(m8.en) + '</h3><div class="vi">' + esc(m8.vi) + '</div><ul>' + m8.desc.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul><div class="mprog"><b style="width:' + (100 * dn8 / itl.length) + '%"></b></div><div class="small mut" style="margin-top:4px">' + dn8 + '/' + itl.length + ' bài · Kiểm tra: ' + (tb4 ? tb4.best + '/20' + (tb4.best >= 14 ? ' (đạt)' : '') : 'chưa làm') + ' · Thực hành: ' + cs4 + '/2' + (lvComplete(4) ? ' · hoàn thành' : '') + '</div>'
    + '<div class="row" style="margin-top:10px">' + (ni ? '<a href="#bai-' + ni + '"><button type="button" class="pri">' + (dn8 || lCount(ni) ? 'Học tiếp bài IT' : 'Bắt đầu chuyên ngành IT') + '</button></a>' : '') + '<a href="#kiem-tra-4"><button type="button">Kiểm tra chuyên ngành IT</button></a></div></div>'
    + K.levels.map(lv => '<div><div class="lvh">' + esc(lv.name) + ' · ' + esc(lv.cefr) + '</div><p class="cando">' + esc(m8.can[lv.id - 1]) + '</p>' + itl.filter(l => l.lv === lv.id).map(lcard).join('') + '</div>').join('') + '</div>';
}
$('lrLv').addEventListener('click', e => { const b = e.target.closest('[data-lv]'); if (!b) return; S.set.lv = +b.dataset.lv; persist('prefs'); renderPath(); });
$('lrLevels').addEventListener('click', e => { const b = e.target.closest('[data-golv]'); if (!b) return; S.set.lv = +b.dataset.golv; persist('prefs'); const nid = nextLesson(); location.hash = nid ? '#bai-' + nid : '#kiem-tra-' + S.set.lv; });

/* ---------- kiểm tra và thực hành cuối cấp ---------- */
let kLv = 1;
const kSt = {};
const kS = () => kSt[kLv] || (kSt[kLv] = { ans: {}, ord: null, sub: false });
function renderTest() {
  const isIt = kLv === 4, lv = isIt ? K.itlv : K.levels[kLv - 1], qs = K.tests[kLv], st = kS(), tb = S.tests['b' + kLv];
  if (!st.ord) st.ord = qs.map(q => shuffle(q.o.length));
  $('kKick').textContent = (isIt ? 'Cuối chuyên ngành IT · ' : 'Cuối cấp ' + lv.name + ' · ') + lv.cefr;
  $('h-kt').textContent = isIt ? 'Kiểm tra và thực hành chuyên ngành IT' : 'Kiểm tra và thực hành cấp ' + lv.name;
  $('kIntro').textContent = 'Phần 1 là 20 câu tổng hợp của ' + (isIt ? '12 bài IT' : '21 bài') + ', đạt từ 14/20. Phần 2 là hai bài thực hành sát công việc: một bài viết và một bài nói. Xong cả hai phần là hoàn thành ' + (isIt ? 'chuyên ngành.' : 'cấp.') + (tb ? ' Điểm trắc nghiệm cao nhất của bạn: ' + tb.best + '/20.' : '');
  $('kq').innerHTML = qs.map((q, i) => {
    const a = st.ans[i];
    return '<li><p>' + esc(q.q) + '</p><div class="opts">' + st.ord[i].map(oi => '<button type="button" data-k="' + i + '" data-o="' + oi + '" class="' + (st.sub ? (oi === q.a ? 'ok' : oi === a ? 'no' : '') : (oi === a ? 'sel' : '')) + '"' + (st.sub ? ' disabled' : '') + '>' + esc(q.o[oi]) + '</button>').join('') + '</div>' + (st.sub && a !== q.a ? '<div class="why">' + esc(q.x) + '</div>' : '') + '</li>';
  }).join('');
  $('kGo').disabled = st.sub; $('kSt').textContent = st.sub ? '' : Object.keys(st.ans).length + '/20 câu đã chọn';
  if (!st.sub) $('kRes').innerHTML = '';
  renderCap();
}
$('kq').addEventListener('click', e => { const b = e.target.closest('[data-k]'), st = kS(); if (!b || st.sub) return; st.ans[+b.dataset.k] = +b.dataset.o; const y = scrollY; renderTest(); scrollTo(0, y); });
$('kGo').addEventListener('click', () => {
  const st = kS(), n = Object.keys(st.ans).length;
  if (n < 20 && !$('kGo').dataset.warn) { $('kSt').textContent = 'Còn ' + (20 - n) + ' câu chưa chọn. Bấm Nộp bài lần nữa nếu vẫn muốn nộp.'; $('kGo').dataset.warn = '1'; return; }
  st.sub = true; delete $('kGo').dataset.warn;
  const ok = K.tests[kLv].filter((q, i) => st.ans[i] === q.a).length, prev = S.tests['b' + kLv];
  S.tests['b' + kLv] = { best: Math.max(ok, prev ? prev.best : 0), last: ok, d: today() };
  K.tests[kLv].forEach((q, i) => { if (st.ans[i] != null) rec('k', st.ans[i] === q.a, 'k|' + kLv + '|' + i); });
  renderTest();
  $('kRes').innerHTML = '<div class="' + (ok >= 14 ? 'doneb' : 'note') + '"><b>Kết quả: ' + ok + '/20.</b> ' + (ok >= 14 ? 'Đạt phần trắc nghiệm. Xem lại câu sai bên trên, rồi làm hai bài thực hành ở phần 2.' : 'Chưa đạt (cần 14/20). Đọc giải thích các câu sai, ôn lại bài liên quan rồi làm lại.') + '</div>';
  $('kRes').scrollIntoView({ block: 'center' });
});
$('kRe').addEventListener('click', () => { kSt[kLv] = null; delete $('kGo').dataset.warn; renderTest(); scrollTo(0, 0); });
const CAPMIN = { viết: 60, nói: 40 };
function capKey(i) { return 'cap' + kLv + '_' + i; }
function renderCap() {
  const tasks = K.cap[kLv], s = capS(kLv);
  $('kCap').innerHTML = tasks.map((t, i) => {
    const id = capKey(i); let v = ''; try { v = localStorage.getItem('tec-' + id) || ''; } catch (e) { v = ''; }
    return '<div class="capt"><p class="kicker">Bài ' + (i + 1) + ' · ' + (t.kind === 'nói' ? 'Nói' : 'Viết') + (s[i] ? ' · đã hoàn thành' : '') + '</p><h3>' + esc(t.title) + '</h3><p>' + esc(t.task) + '</p><b>Tiêu chí cần có</b><ul class="gp">' + t.points.map(p => '<li>' + esc(p) + '</li>').join('') + '</ul>'
      + '<p class="small mut">' + (t.kind === 'nói' ? (dict ? 'Bấm "Nói vào ô" và nói liền một mạch như đang trình bày thật, chữ sẽ hiện trong ô. Nói xong hãy nhờ Claude chấm.' : 'Đọc to bài của bạn, rồi gõ lại vào ô.') : 'Viết hoàn chỉnh như gửi thật, đủ tiêu chí bên trên.') + ' Được tính hoàn thành khi có Claude chấm, hoặc khi bạn làm đủ khoảng ' + CAPMIN[t.kind] + ' từ rồi xem bài mẫu.</p>'
      + '<textarea class="ta" id="' + id + '" data-cdraft="' + id + '" aria-label="Bài làm" placeholder="' + (t.kind === 'nói' ? 'Nói hoặc gõ bài trình bày bằng tiếng Anh…' : 'Viết bằng tiếng Anh…') + '">' + esc(v) + '</textarea>'
      + '<div class="row" style="margin-top:8px">' + (t.kind === 'nói' && dict ? '<button type="button" class="spk" data-cmic="' + i + '">Nói vào ô</button>' : '') + (sample ? '<button type="button" class="pri" data-cfb="' + i + '">Claude chấm theo tiêu chí</button>' : '') + '<button type="button" data-cmod="' + i + '">Xem bài mẫu</button><span class="small mut" id="' + id + 'St"></span></div>'
      + '<pre class="out" id="' + id + 'Out"></pre><div class="model hide" id="' + id + 'Mod"><div class="row" style="justify-content:space-between"><b>Bài mẫu</b>' + sayBtn(t.sample) + '</div><pre>' + esc(t.sample) + '</pre></div></div>';
  }).join('') + (lvComplete(kLv) ? '<p class="doneb">Bạn đã hoàn thành ' + (kLv === 4 ? 'chuyên ngành IT: đủ 12 bài' : 'cấp ' + esc(LVN[kLv]) + ': đủ 21 bài') + ', đạt trắc nghiệm và xong hai bài thực hành.</p>' : '');
}
function capDoneMark(i) {
  const s = capS(kLv).slice(); if (s[i]) return; s[i] = 1; S.tests['c' + kLv] = { s }; persist('prefs');
  const st = $(capKey(i) + 'St'); if (st && !st.textContent) st.textContent = 'Đã tính hoàn thành bài này.';
}
const capFlag = {};
$('kCap').addEventListener('input', e => { const t = e.target.closest('[data-cdraft]'); if (t) { try { localStorage.setItem('tec-' + t.dataset.cdraft, t.value); } catch (x) { /* không lưu nháp */ } } });
$('kCap').addEventListener('click', async e => {
  const mic = e.target.closest('[data-cmic]');
  if (mic) {
    if (micT) { dict.stop().catch(() => {}); return; }
    const id = capKey(+mic.dataset.cmic), box = $(id), base = box.value; let fin = '';
    const t = { max: 240000, partial: x => { box.value = (base + ' ' + fin + ' ' + x).trim(); }, final: x => { fin = (fin + ' ' + x).trim(); box.value = (base + ' ' + fin).trim(); },
      end: () => { clearTimeout(t.timer); mic.textContent = 'Nói vào ô'; mic.classList.remove('rec'); box.value = (base + ' ' + fin).trim(); box.dispatchEvent(new Event('input', { bubbles: true })); capFlag[id] = true; } };
    if (startMic(t)) { mic.textContent = 'Dừng nói'; mic.classList.add('rec'); }
    return;
  }
  const fb = e.target.closest('[data-cfb]');
  if (fb) {
    const i = +fb.dataset.cfb, t = K.cap[kLv][i], id = capKey(i), ans = $(id).value.trim();
    if (wc(ans) < 25) { $(id + 'St').textContent = 'Bài còn ngắn quá. Làm đầy đủ rồi hãy nhờ chấm.'; return; }
    const r = await ask(fbPrompt('bài thực hành cuối cấp, phần ' + t.kind + ': ' + t.title, t.task, t.points, ans, !!capFlag[id], kLv === 4 ? 2 : kLv, true), $(id + 'Out'), $(id + 'St'));
    if (r) capDoneMark(i);
    return;
  }
  const md = e.target.closest('[data-cmod]');
  if (md) {
    const i = +md.dataset.cmod, t = K.cap[kLv][i], id = capKey(i);
    $(id + 'Mod').classList.remove('hide');
    if (wc($(id).value) >= CAPMIN[t.kind]) capDoneMark(i);
    else $(id + 'St').textContent = 'Xem bài mẫu để học. Bài được tính hoàn thành khi bạn làm từ khoảng ' + CAPMIN[t.kind] + ' từ trở lên hoặc có Claude chấm.';
  }
});

/* ---------- trang Hôm nay ---------- */
function renderHome() {
  if (!L || !K) return;
  const t = today(), d = S.days[dayKey(t)] || { steps: {} }, dt = new Date(t * 864e5);
  $('today').textContent = WD[dt.getUTCDay()] + ', ' + viDate(t);
  const due = dueList().length, nw = Math.max(0, S.set.newPer - newToday());
  const nid = nextLesson(), nl = nid && byL[nid], lv = nl ? nl.lv : (S.set.lv || 1);
  const sub = { the: due + ' thẻ cần ôn, ' + nw + ' thẻ mới', bai: nl ? 'Cấp ' + LVN[nl.lv] + ' · ' + modOf(nl).en + ' · ' + nl.title + (lCount(nid) ? ' (' + lCount(nid) + '/7 bước)' : '') : 'Đã xong cả 63 bài' };
  const href = { the: 'the-tu', bai: nid ? 'bai-' + nid : 'lo-trinh' };
  const endLv = [1, 2, 3].find(x => lvDoneN(x) === 21 && !lvComplete(x));
  $('plan').innerHTML = STEPS.map(([k, n, m]) => '<li class="' + (d.steps && d.steps[k] ? 'done' : '') + '"><div><div class="nm">' + esc(n) + '</div><div class="small mut">' + m + ' phút · ' + esc(sub[k]) + '</div></div><a href="#' + href[k] + '"><button type="button"' + (d.steps && d.steps[k] ? '' : ' class="pri"') + '>' + (d.steps && d.steps[k] ? 'Làm thêm' : k === 'bai' && nid && lCount(nid) ? 'Học tiếp' : 'Bắt đầu') + '</button></a><div class="bar"><b style="width:' + (m / 70 * 100) + '%"></b></div></li>').join('')
    + (endLv ? '<li><div><div class="nm">Kiểm tra và thực hành cuối cấp ' + esc(LVN[endLv]) + '</div><div class="small mut">Bạn đã học xong 21 bài của cấp này · 20 câu trắc nghiệm, 1 bài viết, 1 bài nói</div></div><a href="#kiem-tra-' + endLv + '"><button type="button" class="pri">Làm ngay</button></a></li>'
      : '')
    + (misDue().length ? '<li><div><div class="nm">Ôn lỗi sai</div><div class="small mut">' + misDue().length + ' câu bạn từng làm sai đến hạn ôn lại · khoảng ' + Math.max(2, Math.ceil(misDue().length / 2)) + ' phút</div></div><a href="#loi-sai"><button type="button" class="pri">Ôn ngay</button></a></li>' : '')
    + (endLv ? '' : '<li><div><div class="nm" style="font-weight:500">Luyện thêm (tùy chọn)</div><div class="small mut">Hội thoại, đọc datasheet, viết email' + (sample ? ', đóng vai với AI' : '') + ' · khi còn thời gian hoặc cuối tuần</div></div><a href="#nghe-noi"><button type="button">Mở</button></a></li>');
  $('figs').innerHTML = [[streak(), 'ngày học liên tục'], [due + nw, 'thẻ cần học hôm nay'], [K.path.filter(lDone).length + '/63', 'bài đã xong (3 cấp)'], [lvDoneN(lv) + '/21', 'bài cấp ' + LVN[lv] + ' đang học']].map(([b, s]) => '<div class="fig"><b>' + b + '</b><span>' + esc(s) + '</span></div>').join('');
}

/* ---------- trang Tiến độ ---------- */
function renderProg() {
  if (!L || !K) return;
  const t = today(), vals = Object.values(S.srs), mature = vals.filter(e => e[IVL] >= 21).length;
  $('pFigs').innerHTML = [[streak(), 'ngày học liên tục'], [K.path.filter(lDone).length + '/63', 'bài đã xong'], [learned(), 'thẻ đã học'], [mature, 'thẻ thuộc chắc']].map(([b, s]) => '<div class="fig"><b>' + b + '</b><span>' + esc(s) + '</span></div>').join('');
  let days = '';
  for (let n = t - 27; n <= t; n++) { const c = stepsOn(n); days += '<i title="' + viDate(n) + ': ' + c + ' phần" style="background:' + (c ? 'color-mix(in srgb,var(--red) ' + Math.min(100, 25 + c * 25) + '%,var(--pn))' : 'var(--pn)') + (c >= 3 ? ';color:#fff' : '') + '">' + new Date(n * 864e5).getUTCDate() + '</i>'; }
  $('pDays').innerHTML = days;
  // nhịp học thực tế: số bài xong trong 28 ngày gần nhất, tối thiểu giả định 4 bài/tuần
  const recent = Object.values(S.les).filter(x => x.d && x.d > t - 28).length, perWeek = Math.max(4, Math.round(recent / 4));
  const left = C.length - learned(), finish = t + Math.ceil(left / Math.max(1, S.set.newPer));
  $('pMs').innerHTML = K.levels.map(lv => {
    const rem = 21 - lvDoneN(lv.id), full = lvComplete(lv.id);
    const st = full ? 'đã hoàn thành' : rem ? 'còn ' + rem + ' bài · khoảng ' + Math.ceil(rem / perWeek) + ' tuần' : 'còn kiểm tra và thực hành';
    return ['Hoàn thành cấp ' + lv.name + ' (' + lv.cefr + ')', st];
  }).concat([['Học hết ' + nf(C.length) + ' thẻ từ', left ? 'khoảng ' + viDate(finish) + ' nếu học ' + S.set.newPer + ' thẻ mới/ngày' : 'đã xong']])
    .map(([a, b]) => '<li><span>' + esc(a) + '</span><b>' + esc(b) + '</b></li>').join('')
    + '<li class="small mut">Ước tính theo nhịp ' + perWeek + ' bài/tuần' + (recent ? ' (4 tuần qua bạn học ' + recent + ' bài)' : '') + '.</li>';
  $('pLes').innerHTML = [...K.mods, K.itmod].map(m => { const ls = K.lessons.filter(l => l.mod === m.id), dn = ls.filter(l => lDone(l.id)).length; return '<div class="chb"><span>' + m.id + '. ' + esc(m.en) + '</span><span class="t"><b style="width:' + (100 * dn / ls.length) + '%"></b></span><span class="mut">' + dn + '/' + ls.length + ' bài</span></div>'; }).join('')
    + '<ul class="ms">' + K.levels.map(lv => { const tb = S.tests['b' + lv.id]; return '<li><span>' + esc(lv.name) + ': ' + lvDoneN(lv.id) + '/21 bài · trắc nghiệm ' + (tb ? tb.best + '/20' : 'chưa làm') + ' · thực hành ' + capS(lv.id).filter(Boolean).length + '/2</span><b>' + (lvComplete(lv.id) ? 'Hoàn thành' : '') + '</b></li>'; }).join('') + '<li><span>Chuyên ngành IT: ' + itDoneN() + '/12 bài · trắc nghiệm ' + (S.tests.b4 ? S.tests.b4.best + '/20' : 'chưa làm') + ' · thực hành ' + capS(4).filter(Boolean).length + '/2</span><b>' + (lvComplete(4) ? 'Hoàn thành' : '') + '</b></li></ul>';
  $('pSk').innerHTML = Object.keys(SKILL).filter(k => S.st[k] && S.st[k][1]).map(k => { const [o, n] = S.st[k], p = Math.round(100 * o / n); return '<div class="chb"><span>' + esc(SKILL[k]) + ' <span class="mut">(' + n + ' câu)</span></span><span class="t"><b style="width:' + p + '%' + (p < 60 ? ';background:var(--warn)' : '') + '"></b></span><span class="mut" title="' + o + '/' + n + ' câu đúng">' + p + '% đúng</span></div>'; }).join('') || '<p class="small mut">Chưa có dữ liệu. Làm bài học, bài kiểm tra hay câu hỏi tự động hóa, app sẽ tính tỷ lệ đúng theo từng kỹ năng.</p>';
  const mN = Object.keys(S.mis).length, mD = misDue().length;
  $('pMis').innerHTML = mN ? 'Sổ lỗi sai đang có <b>' + mN + '</b> câu, <b>' + mD + '</b> câu đến hạn hôm nay. ' + (mD ? '<a href="#loi-sai">Ôn ngay</a>' : '') : 'Sổ lỗi sai đang trống.';
  $('pCh').innerHTML = [...L.route, 17, 18, 19, 20].filter(ch => (byCh[ch] || []).length).map(ch => {
    const cs = byCh[ch] || [], ln = cs.filter(c => S.srs[c.n] && S.srs[c.n][REPS] > 0).length, mt = cs.filter(c => S.srs[c.n] && S.srs[c.n][IVL] >= 21).length;
    return '<div class="chb"><span>' + esc(chName(ch)) + '</span><span class="t" style="position:relative"><b style="width:' + (100 * ln / cs.length) + '%"></b><b class="m" style="position:absolute;top:0;left:0;width:' + (100 * mt / cs.length) + '%"></b></span><span class="mut">' + ln + '/' + cs.length + '</span></div>';
  }).join('');
}

/* ---------- sao lưu tiến độ (bản web) ---------- */
$('pExp').addEventListener('click', () => {
  const data = JSON.stringify({ app: 'technical-english-coach', v: 2, srs: S.srs, set: S.set, wrong: S.wrong, days: S.days, les: S.les, tests: S.tests, mis: S.mis, st: S.st, my: S.my, myDel: S.myDel, t: S.t });
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type: 'application/json' })); a.download = 'tien-do-technical-english-' + dayKey(today()) + '.json';
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  $('pBakSt').textContent = 'Đã tải tệp tiến độ. Trên máy khác, mở app và bấm Nhập tiến độ.';
});
$('pImp').addEventListener('change', async e => {
  const f = e.target.files && e.target.files[0]; if (!f) return;
  try {
    const v = JSON.parse(await f.text());
    if (!v || v.app !== 'technical-english-coach') throw new Error('bad');
    Object.entries(v.srs || {}).forEach(([k, x]) => { S.srs[k] = better(S.srs[k], x); });
    Object.entries(v.les || {}).forEach(([k, x]) => { const a = S.les[k]; S.les[k] = !a ? { s: x.s.slice(), d: x.d || 0 } : { s: a.s.map((y, i) => (y || x.s[i]) ? 1 : 0), d: a.d || x.d || 0 }; });
    Object.entries(v.tests || {}).forEach(([k, x]) => { const a = S.tests[k]; if (Array.isArray(x.s)) S.tests[k] = { s: (a && a.s ? a.s : [0, 0]).map((y, i) => (y || x.s[i]) ? 1 : 0) }; else if (!a || x.best > a.best) S.tests[k] = Object.assign({}, x); });
    Object.entries(v.days || {}).forEach(([k, x]) => { S.days[k] = mergeDay(S.days[k], x); });
    if (v.set) S.set = Object.assign({}, S.set, v.set);
    Object.entries(v.mis || {}).forEach(([k, x]) => { const a = S.mis[k]; if (!a || x[1] > a[1]) S.mis[k] = x.slice(); });
    Object.entries(v.st || {}).forEach(([k, x]) => { const a = S.st[k]; if (!a || x[1] > a[1]) S.st[k] = x.slice(); });
    mergeMy({ cards: v.my || [], del: v.myDel || [] });
    persist('srs', 'prefs', 'my'); buildQueue(); rerender(); renderProg();
    $('pBakSt').textContent = 'Đã nhập và gộp tiến độ từ tệp.';
  } catch (x) { $('pBakSt').textContent = 'Tệp không đúng định dạng tiến độ của app này.'; }
  e.target.value = '';
});

/* ---------- thống kê kỹ năng và sổ lỗi sai ---------- */
const SKILL = { v: 'Từ vựng', t: 'Gõ từ còn thiếu', g: 'Ngữ pháp', f: 'Sửa câu sai', l: 'Nghe hiểu', d: 'Nghe chép', r: 'Đọc hiểu', k: 'Kiểm tra cuối cấp', a: 'Tự động hóa', i: 'Kiến thức IT' };
const MIV = [1, 3, 7, 21];
function rec(kind, ok, key) {
  const a = S.st[kind] || [0, 0]; S.st[kind] = [a[0] + (ok ? 1 : 0), a[1] + 1];
  if (!ok && key) { const x = S.mis[key]; S.mis[key] = [today() + 1, 0, x ? x[2] : today()]; }
  persist('prefs');
}
function recLessonMcq(l, qk, o) {
  const rest = qk.slice(l.id.length + 1), kind = rest[0], qi = +rest.slice(1);
  const q = kind === 'v' ? vocabQuiz(l)[qi] : kind === 'g' ? l.gex[qi] : kind === 'l' ? l.lis.qs[qi] : kind === 'r' ? l.read.qs[qi] : null;
  if (!q) return;
  rec(kind, o === q.a, kind === 'v' ? 'v|' + l.id + '|' + q.vi : kind + '|' + l.id + '|' + qi);
}

/* ---------- chấm tự động: gõ từ, nghe chép, sửa câu ---------- */
const tState = {};
const NUMW = { zero: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', ten: '10', eleven: '11', twelve: '12', thirteen: '13', fourteen: '14', fifteen: '15', sixteen: '16', seventeen: '17', eighteen: '18', nineteen: '19', twenty: '20', thirty: '30', forty: '40', fifty: '50', sixty: '60', seventy: '70', eighty: '80', ninety: '90', hundred: '100', percent: '%' };
function toks(t) {
  return String(t || '').toLowerCase().replace(/[’‘`]/g, "'").replace(/(\d),(\d{3})/g, '$1$2').replace(/(\d)\s*%/g, '$1 %')
    .replace(/[^a-z0-9%°'.]+/g, ' ').replace(/\.(?!\d)/g, ' ').split(/\s+/).filter(Boolean).map(w => NUMW[w] || w);
}
function lcs(a, b) {
  const n = a.length, m = b.length, dp = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const ma = new Array(n).fill(false), mb = new Array(m).fill(false); let i = 0, j = 0;
  while (i < n && j < m) { if (a[i] === b[j]) { ma[i] = mb[j] = true; i++; j++; } else if (dp[i + 1][j] >= dp[i][j + 1]) i++; else j++; }
  return { k: dp[0][0], ma, mb };
}
function tMeta(sk) {
  const base = sk.startsWith('R:') ? sk.slice(2) : sk, [ty, lid, i] = base.split('|'), l = byL[lid];
  if (!l) return null;
  if (ty === 'f') { const f = l.fix[+i]; return f && { ty, base, l, i: +i, target: f.c[0], all: f.c, x: f.x, pre: f.w }; }
  if (ty === 'd') { const ln = l.lis.lines[+i]; return ln && { ty, base, l, i: +i, target: ln.en, all: [ln.en], x: ln.vi }; }
  if (ty === 't') { const g = l.gap[+i]; return g && { ty, base, l, i: +i, target: g.a, all: [g.a], x: g.vi, g }; }
  return null;
}
function gradeTyped(m, val) {
  const u = toks(val);
  if (m.ty === 'd') { const tg = toks(m.target), r = lcs(u, tg), sc = tg.length ? r.k / Math.max(tg.length, u.length) : 0; return { ok: sc >= 0.9, sc, miss: tg.filter((w, j) => !r.mb[j]), extra: u.filter((w, j) => !r.ma[j]) }; }
  const ok = m.all.some(c => toks(c).join(' ') === u.join(' '));
  if (ok) return { ok };
  const tg = toks(m.target), r = lcs(u, tg);
  return { ok, miss: tg.filter((w, j) => !r.mb[j]), extra: u.filter((w, j) => !r.ma[j]) };
}
function typedItem(type, lid, i, opt) {
  const sk = (opt.rev ? 'R:' : '') + type + '|' + lid + '|' + i, m = tMeta(sk); if (!m) return '';
  const st = tState[sk], val = st ? st.v : (opt.pre || '');
  let head = '';
  if (type === 't') head = '<p class="tq1">' + esc(m.g.s).replace('_____', '<b class="blank">_____</b>') + '</p><p class="small mut" style="margin:0 0 6px">Nghĩa: ' + esc(m.g.m) + ' · Gợi ý: <code>' + esc(m.g.h) + '</code></p>';
  if (type === 'd') head = '<div class="row" style="margin-bottom:6px"><button type="button" class="spk" data-tsay="' + esc(sk) + '">Nghe câu</button><button type="button" class="spk" data-tsay="' + esc(sk) + '" data-slow="1">Nghe chậm</button></div>';
  const id = 'ti-' + sk;
  const box = type === 't' ? '<input type="text" class="tin" id="' + esc(id) + '" data-tin="' + esc(sk) + '" value="' + esc(val) + '" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Từ còn thiếu">'
    : '<textarea class="ta tta" id="' + esc(id) + '" data-tin="' + esc(sk) + '" rows="2" spellcheck="false" aria-label="' + (type === 'd' ? 'Câu bạn nghe được' : 'Câu đã sửa') + '">' + esc(val) + '</textarea>';
  return '<div class="titem' + (st ? (st.ok ? ' ok' : ' no') : '') + '">' + head + '<div class="tline">' + box + '<button type="button" data-tchk="' + esc(sk) + '"' + (st ? '' : ' class="pri"') + '>' + (st ? 'Kiểm tra lại' : 'Kiểm tra') + '</button></div>' + (st ? tResult(m, st) : '') + '</div>';
}
function tResult(m, st) {
  let h = '<div class="why">';
  if (m.ty === 'd') {
    h += (st.ok ? 'Tốt lắm. ' : 'Chưa đủ. ') + 'Bạn chép đúng khoảng ' + Math.round(st.sc * 100) + '%.<br><b>Câu gốc:</b> ' + esc(m.target);
    if (st.miss && st.miss.length) h += '<br><b>Còn thiếu hoặc nghe nhầm:</b> ' + st.miss.map(w => '<mark>' + esc(w) + '</mark>').join(' ');
    if (st.extra && st.extra.length) h += '<br><b>Thừa:</b> ' + st.extra.map(esc).join(' ');
    return h + '<br><span class="mut">' + esc(m.x) + '</span></div>';
  }
  h += st.ok ? 'Đúng. ' : 'Chưa đúng. Đáp án: <b>' + esc(m.target) + '</b>' + (/[.!?]$/.test(m.target) ? ' ' : '. ');
  if (!st.ok && st.miss && st.miss.length) h += '<br>Phần cần sửa: ' + st.miss.map(w => '<mark>' + esc(w) + '</mark>').join(' ') + (st.extra && st.extra.length ? ' (bạn viết: ' + st.extra.map(esc).join(' ') + ')' : '') + '<br>';
  return h + esc(m.x) + '</div>';
}
function checkTyped(sk) {
  const m = tMeta(sk), el = $('ti-' + sk); if (!m || !el) return;
  const val = el.value, first = !tState[sk], r = gradeTyped(m, val);
  tState[sk] = Object.assign({ v: val }, r);
  if (sk.startsWith('R:')) { if (!mAnswered) { mAnswered = true; misGrade(m.base, r.ok); } renderMis(); return; }
  if (first) rec(m.ty, r.ok, m.base);
  const y = scrollY; renderStepBody(); scrollTo(0, y);
}
document.addEventListener('click', e => {
  const c = e.target.closest('[data-tchk]'); if (c) { checkTyped(c.dataset.tchk); return; }
  const p = e.target.closest('[data-tsay]'); if (p) { const m = tMeta(p.dataset.tsay); if (m) say(m.target, { rate: p.dataset.slow ? 0.75 : 1 }); }
});
document.addEventListener('keydown', e => { const t = e.target.closest && e.target.closest('input[data-tin]'); if (t && e.key === 'Enter') { e.preventDefault(); checkTyped(t.dataset.tin); } });

/* ---------- ôn lỗi sai ---------- */
let mQ = [], mCur = null, mAnswered = false, mPick = null, mOpt = null, mItem = null;
function curItem() { if (!mItem || mItem.k !== mCur) mItem = Object.assign({ k: mCur }, misQ(mCur)); return mItem; }
function misQ(k) {
  const [ty, a, b] = k.split('|');
  if (ty === 'k') { const q = K.tests[a] && K.tests[a][+b]; return q && { ty, q, src: 'Kiểm tra cuối cấp ' + LVN[+a] }; }
  if (ty === 'a' || ty === 'i') { const st = TSET[ty === 'a' ? 'td' : 'it'], tp = R && st.list()[+a], q = tp && tp.quiz[+b]; return q && { ty, q, src: st.name + ': ' + tp.vi }; }
  const l = byL[a]; if (!l) return null;
  const src = 'Bài: ' + l.title;
  if (ty === 'v') { const v = l.vocab[+b]; if (!v) return null; const others = shuffle(l.vocab.length).filter(j => j !== +b).slice(0, 2).map(j => l.vocab[j].t); return { ty, src: src + ' · Từ vựng', q: { q: 'Từ nào có nghĩa: "' + v.m + '"?', o: [v.t, ...others], a: 0, x: v.t + ' ' + v.ipa + ': ' + v.m + '. ' + v.en } }; }
  if (ty === 'g') return l.gex[+b] && { ty, src: src + ' · Ngữ pháp', q: l.gex[+b] };
  if (ty === 'l') return l.lis.qs[+b] && { ty, src: src + ' · Nghe', q: l.lis.qs[+b], l };
  if (ty === 'r') return l.read.qs[+b] && { ty, src: src + ' · Đọc', q: l.read.qs[+b], l };
  if ('fdt'.includes(ty)) return tMeta(k) && { ty, src: src + ' · ' + (ty === 'f' ? 'Sửa câu sai' : ty === 'd' ? 'Nghe chép' : 'Gõ từ'), typed: true, lid: a, i: +b };
  return null;
}
function misDue() { const t = today(); return Object.entries(S.mis).filter(([k, x]) => x[0] <= t && misQ(k)).sort((a, b) => a[1][0] - b[1][0]).map(([k]) => k); }
function misGrade(k, ok) {
  const x = S.mis[k]; if (!x) return;
  if (ok) { const s = x[1] + 1; if (s >= MIV.length) { delete S.mis[k]; const m = S.st.mm || [0, 0]; S.st.mm = [m[0] + 1, m[1] + 1]; } else S.mis[k] = [today() + MIV[s], s, x[2]]; }
  else S.mis[k] = [today() + 1, 0, x[2]];
  persist('prefs');
}
function misNext() { mQ.shift(); mCur = mQ[0] || null; mAnswered = false; mPick = null; mOpt = null; Object.keys(tState).forEach(k => { if (k.startsWith('R:')) delete tState[k]; }); }
function renderMis() {
  if (!K) return;
  if (!mQ.length || !mQ.includes(mCur)) { mQ = misDue(); mCur = mQ[0] || null; mAnswered = false; mPick = null; mOpt = null; }
  const total = Object.keys(S.mis).length, mm = (S.st.mm || [0])[0];
  $('mStat').innerHTML = [[mQ.length, 'câu đến hạn hôm nay'], [total, 'câu trong sổ'], [mm, 'câu đã thuộc, rời sổ']].map(([b, s]) => '<div class="fig"><b>' + b + '</b><span>' + esc(s) + '</span></div>').join('');
  if (!mCur) { $('mBox').innerHTML = '<h3>Không còn lỗi nào đến hạn</h3><p>' + (total ? 'Các câu còn lại sẽ quay lại đúng lịch. Mỗi câu làm đúng 4 lần liên tiếp (sau 1, 3, 7, 21 ngày) sẽ rời sổ.' : 'Sổ đang trống. Mỗi khi bạn làm sai trong bài học, bài kiểm tra hay phần tự động hóa, câu đó sẽ vào đây để ôn lại.') + '</p><div class="row"><a href="#bai"><button type="button" class="pri">Học bài tiếp theo</button></a></div>'; return; }
  const it = curItem(), x = S.mis[mCur];
  let h = '<div class="row" style="justify-content:space-between"><span class="pos">' + esc(it.src) + '</span><span class="pos">Lần ôn ' + (x[1] + 1) + '/4 · còn ' + mQ.length + ' câu</span></div>';
  if (it.typed) {
    h += '<h3 style="margin:8px 0">' + (it.ty === 'f' ? 'Sửa câu sai' : it.ty === 'd' ? 'Nghe và chép lại' : 'Gõ từ còn thiếu') + '</h3>' + typedItem(it.ty, it.lid, it.i, { rev: true, pre: it.ty === 'f' ? tMeta(mCur).pre : '' });
  } else {
    const q = it.q; if (!mOpt) mOpt = shuffle(q.o.length);
    h += '<p class="mq">' + esc(q.q) + '</p>';
    if (it.ty === 'l') h += '<div class="row" style="margin-bottom:8px"><button type="button" class="spk" id="mPlay">Nghe lại hội thoại</button><a href="#bai-' + it.l.id + '" class="small">Mở bài học</a></div>';
    if (it.ty === 'r') { const r = it.l.read; h += '<details class="gl" style="margin-bottom:8px"><summary>Xem lại bài đọc</summary>' + (r.text ? '<div class="rtext">' + esc(r.text) + '</div>' : '<div class="scroll"><table class="rtab">' + r.table.map((row, ri) => '<tr>' + row.map(c => (ri ? '<td>' : '<th>') + esc(c) + (ri ? '</td>' : '</th>')).join('') + '</tr>').join('') + '</table></div>') + '</details>'; }
    h += '<div class="opts">' + mOpt.map(oi => '<button type="button" data-mo="' + oi + '" class="' + (mPick == null ? '' : oi === q.a ? 'ok' : oi === mPick ? 'no' : '') + '"' + (mPick != null ? ' disabled' : '') + '>' + esc(q.o[oi]) + '</button>').join('') + '</div>';
    if (mPick != null) h += '<div class="why">' + (mPick === q.a ? 'Đúng. ' : 'Chưa đúng. ') + esc(q.x) + '</div>';
  }
  if (mAnswered) h += '<div class="row" style="margin-top:12px"><button type="button" class="pri" id="mNext">' + (mQ.length > 1 ? 'Câu tiếp theo' : 'Xong') + '</button><span class="small mut">' + (S.mis[mCur] ? 'Câu này sẽ quay lại sau ' + (S.mis[mCur][0] - today()) + ' ngày.' : 'Câu này đã rời sổ.') + '</span></div>';
  $('mBox').innerHTML = h;
}
$('mBox').addEventListener('click', e => {
  const o = e.target.closest('[data-mo]');
  if (o && mPick == null) { const it = curItem(); mPick = +o.dataset.mo; mAnswered = true; misGrade(mCur, mPick === it.q.a); renderMis(); return; }
  if (e.target.id === 'mNext') { misNext(); renderMis(); $('mBox').scrollIntoView({ block: 'nearest' }); return; }
  if (e.target.id === 'mPlay') { const it = curItem(), s = it.l.lis; if (tts) tts.speak(s.lines.map(x => ({ text: sayClean(x.en), language: 'en' }))).catch(() => {}); else fallbackSay(s.lines.map(x => ({ text: x.en })), 1); }
});

/* ---------- thẻ của tôi ---------- */
function addMyCard(c) { if (!L || byN[c.n]) return; C.push(c); byN[c.n] = c; (byCh[18] = byCh[18] || []).push(c); }
function removeMyCard(n) { if (!byN[n]) return; delete byN[n]; C = C.filter(c => c.n !== n); byCh[18] = (byCh[18] || []).filter(c => c.n !== n); delete S.srs[n]; }
function mergeMy(v) {
  const del = new Set([...(S.myDel || []), ...((v && v.del) || [])]);
  S.myDel = [...del];
  const have = new Set(S.my.map(c => c.n));
  ((v && v.cards) || []).forEach(c => { if (!have.has(c.n) && !del.has(c.n)) { S.my.push(c); addMyCard(c); } });
  S.my = S.my.filter(c => !del.has(c.n)); del.forEach(removeMyCard);
}
let myExtra = {};
function renderMy() {
  $('myN').textContent = S.my.length;
  $('myUl').innerHTML = S.my.length ? S.my.slice().reverse().map(c => '<li data-n="' + c.n + '"><b>' + esc(c.term) + '</b> <button type="button" class="spk" data-mydel="' + c.n + '" aria-label="Xóa thẻ ' + esc(c.term) + '">Xóa</button><br><span class="small mut">' + esc(c.mean) + '</span></li>').join('') : '<li class="mut">Chưa có thẻ nào.</li>';
  $('myAi').classList.toggle('hide', !sample);
}
function newMyCard(term, mean, ex, extra) {
  const n = Math.max(Math.floor(Date.now() / 1000), ...S.my.map(x => x.n + 1), ...S.myDel.map(x => x + 1));
  const c = { n, term, ipa: extra.ipa || '', pos: extra.pos || '', mean, use: '', tone: '', ex: ex ? [['Ví dụ', ex, extra.exvi || '']] : [], ch: 18, sec: 'my', t: Date.now() };
  S.my.push(c); addMyCard(c); S.srs[n] = [today(), 0, 2.5, 0, 0, 0];
  persist('srs', 'my'); buildQueue(); renderCard(); renderMy();
  return c;
}
$('myAdd').addEventListener('click', () => {
  const t = $('myT').value.trim(), m = $('myM').value.trim(), ex = $('myE').value.trim();
  if (!t || !m) { $('mySt').textContent = 'Cần ít nhất từ tiếng Anh và nghĩa tiếng Việt.'; return; }
  if (C.some(c => c.ch === 18 && fold(c.term) === fold(t))) { $('mySt').textContent = 'Thẻ này đã có trong "Thẻ của tôi".'; return; }
  newMyCard(t, m, ex, myExtra); myExtra = {};
  $('myT').value = $('myM').value = $('myE').value = '';
  $('mySt').textContent = 'Đã thêm "' + t + '". Thẻ sẽ xuất hiện trong phần ôn hôm nay.';
});
$('myAi').addEventListener('click', async () => {
  const t = $('myT').value.trim(); if (!t) { $('mySt').textContent = 'Gõ từ tiếng Anh trước đã.'; return; }
  const prompt = 'Bạn là từ điển Anh – Việt cho kỹ sư kinh doanh ngành điện, UPS, tủ điện, tự động hóa và IT. Với từ hoặc cụm từ "' + t.slice(0, 120) + '", trả về đúng một đối tượng JSON, không giải thích thêm, dạng: {"mean":"nghĩa tiếng Việt ngắn gọn theo ngữ cảnh kỹ thuật","ipa":"phiên âm IPA kiểu Mỹ","pos":"từ loại bằng tiếng Việt","ex":"một câu ví dụ tiếng Anh ngắn trong công việc kinh doanh kỹ thuật","exvi":"bản dịch tiếng Việt của câu ví dụ"}';
  const r = await ask(prompt, null, $('mySt'));
  if (!r) return;
  try {
    const j = JSON.parse(r.slice(r.indexOf('{'), r.lastIndexOf('}') + 1));
    if (j.mean && !$('myM').value.trim()) $('myM').value = j.mean;
    if (j.ex && !$('myE').value.trim()) $('myE').value = j.ex;
    myExtra = { ipa: j.ipa || '', pos: j.pos || '', exvi: j.exvi || '' };
    $('mySt').textContent = 'Claude đã điền gợi ý. Kiểm tra lại rồi bấm Thêm thẻ.';
  } catch (x) { $('mySt').textContent = 'Claude trả lời không đúng dạng, bạn điền tay giúp nhé.'; }
});
$('myUl').addEventListener('click', e => {
  const d = e.target.closest('[data-mydel]');
  if (d) { const n = +d.dataset.mydel; S.my = S.my.filter(c => c.n !== n); S.myDel.push(n); removeMyCard(n); if (cur === n) { buildQueue(); } persist('srs', 'my'); renderMy(); renderCard(); return; }
  const li = e.target.closest('[data-n]'); if (li) { preview = byN[li.dataset.n]; renderCard(); $('card').scrollIntoView({ block: 'start' }); }
});

/* ---------- sổ tay: mẫu câu, email mẫu, kiến thức tự động hóa ---------- */
let soMode = 'ph', soTopic = null;
const tdAns = {};
const TSET = {
  td: { list: () => R.auto, rk: 'a', hash: 'tu-dong-hoa', name: 'Tự động hóa', title: 'Kiến thức tự động hóa', intro: '12 chuyên đề cho kỹ sư kinh doanh: hiểu thiết bị, nói chuyện được với khách và tư vấn đúng. Mỗi chuyên đề có thuật ngữ, cách nói với khách, câu khách hay hỏi, lưu ý khi tư vấn và 4 câu kiểm tra.' },
  it: { list: () => R.it || [], rk: 'i', hash: 'kien-thuc-it', name: 'IT', title: 'Kiến thức IT', intro: '12 chuyên đề cho người bán giải pháp công nghệ: mạng, đường truyền, máy chủ, đám mây, trung tâm dữ liệu, bảo mật, sao lưu, phần mềm, IoT, AI và triển khai dự án. Cùng cấu trúc với phần tự động hóa.' }
};
const topicSet = id => TSET[String(id)[0] === 'i' ? 'it' : 'td'];
function findTopic(id) { const st = topicSet(id), arr = st.list(), i = arr.findIndex(x => x.id === id); return i < 0 ? null : { st, i, tp: arr[i] }; }
const hl = t => esc(t).replace(/\[([^\]]+)\]/g, '<mark class="ph">[$1]</mark>');
function copyTxt(text, btn) { navigator.clipboard.writeText(text).then(() => { btn.textContent = 'Đã chép'; }, () => { btn.textContent = 'Không chép được'; }); }
function renderSoTay() {
  if (!R) return;
  const q = fold($('soQ').value.trim());
  $('soQ').parentElement.classList.toggle('hide', !!TSET[soMode]);
  if (soMode === 'ph') {
    $('h-st').textContent = 'Mẫu câu theo tình huống';
    $('soIntro').textContent = 'Khoảng ' + Math.round(R.phrases.reduce((n, g) => n + g.items.length, 0) / 10) * 10 + ' câu hay dùng khi đi làm, tra theo tình huống. Bấm Nghe để luyện phát âm, Chép để dán vào email hay tin nhắn, + Thẻ để đưa câu vào phần ôn.';
    $('soBody').innerHTML = R.phrases.map(g => {
      const items = g.items.filter(([en, vi]) => !q || fold(en + ' ' + vi + ' ' + g.t).includes(q));
      if (!items.length) return '';
      return '<h3 class="phh">' + esc(g.t) + '</h3><ul class="phl">' + items.map(([en, vi]) => '<li><div><div class="en">' + hl(en) + '</div><div class="vi">' + esc(vi) + '</div></div><div class="act"><button type="button" class="spk" data-say="' + esc(en.replace(/\[[^\]]*\]/g, '')) + '">Nghe</button><button type="button" class="spk" data-copy="' + esc(en) + '">Chép</button><button type="button" class="spk" data-addph="' + esc(en) + '" data-vi="' + esc(vi) + '">+ Thẻ</button></div></li>').join('') + '</ul>';
    }).join('') || '<p class="mut">Không tìm thấy câu phù hợp.</p>';
  } else if (soMode === 'em') {
    $('h-st').textContent = 'Email mẫu';
    $('soIntro').textContent = R.emails.length + ' email hay gặp trong công việc kinh doanh kỹ thuật, có cả nhóm cho IT Sales. Phần trong ngoặc vuông là chỗ bạn điền thông tin của mình.';
    $('soBody').innerHTML = R.emails.filter(m => !q || fold(m.t + ' ' + m.when + ' ' + m.subj + ' ' + m.body).includes(q)).map(m => '<details class="emd"><summary><b>' + esc(m.t) + '</b><span class="small mut"> · ' + esc(m.when) + '</span></summary><p class="small"><b>Subject:</b> ' + hl(m.subj) + '</p><pre class="emb">' + hl(m.body) + '</pre><div class="row"><button type="button" class="spk" data-copy="' + esc('Subject: ' + m.subj + '\n\n' + m.body) + '">Chép email</button><button type="button" class="spk" data-say="' + esc(m.body.replace(/\[[^\]]*\]/g, '')) + '">Nghe</button></div></details>').join('') || '<p class="mut">Không tìm thấy email phù hợp.</p>';
  } else if (!soTopic) {
    const st = TSET[soMode];
    $('h-st').textContent = st.title;
    $('soIntro').textContent = st.intro;
    $('soBody').innerHTML = '<div class="tdg">' + st.list().map((tp, i) => { const sc = tdScore(tp); return '<a class="tdc" href="#td-' + tp.id + '"><span class="k">Chuyên đề ' + (i + 1) + (sc ? ' · ' + sc : '') + '</span><b>' + esc(tp.vi) + '</b><span class="small mut">' + esc(tp.en) + '</span></a>'; }).join('') + '</div>';
  } else renderTopic();
}
function tdScore(tp) { const n = tp.quiz.filter((q, qi) => tdAns[tp.id + '_' + qi] != null).length; return n === tp.quiz.length ? 'đúng ' + tp.quiz.filter((q, qi) => tdAns[tp.id + '_' + qi] === q.a).length + '/' + n : ''; }
function renderTopic() {
  const ft = findTopic(soTopic); if (!ft) { soTopic = null; renderSoTay(); return; }
  const tp = ft.tp;
  $('h-st').textContent = tp.vi; $('soIntro').textContent = tp.en;
  const sched = tp.terms.filter(t => S.srs[t.n]).length;
  let h = '<p><a href="#' + ft.st.hash + '" class="small">← Tất cả chuyên đề ' + esc(ft.st.name) + '</a></p>' + tp.intro.map(p => '<p>' + esc(p) + '</p>').join('')
    + '<h3>Thành phần chính</h3><ul class="gp">' + tp.parts.map(([en, vi]) => '<li><b>' + esc(en) + '</b>: ' + esc(vi) + '</li>').join('') + '</ul>'
    + '<h3>Thuật ngữ</h3>' + tp.terms.map(v => '<div class="vw"><div><b class="vt">' + esc(v.t) + '</b> <span class="ipa">' + esc(v.ipa) + '</span> <span class="pos">' + esc(v.pos) + '</span><div><b>' + esc(v.m) + '</b></div><div class="small">' + esc(v.en) + '</div><div class="small mut">' + esc(v.vi) + '</div></div><div class="row" style="align-items:flex-start">' + sayBtn(v.t) + '<button type="button" class="spk" data-say="' + esc(v.en) + '">Câu</button></div></div>').join('')
    + '<p class="row" style="margin-top:12px"><button type="button" class="' + (sched === tp.terms.length ? '' : 'pri') + '" id="tdCards">' + (sched === tp.terms.length ? 'Đã có trong thẻ ôn' : 'Đưa ' + tp.terms.length + ' thuật ngữ vào thẻ ôn') + '</button></p>'
    + '<h3>Cách nói với khách</h3><ul class="exl">' + tp.say.map(([en, vi]) => '<li><div><div>' + esc(en) + '</div><div class="vi">' + esc(vi) + '</div></div>' + sayBtn(en) + '</li>').join('') + '</ul>'
    + '<h3>Khách hay hỏi</h3>' + tp.faq.map(([q, a, vi]) => '<div class="faq"><p><b>' + esc(q) + '</b> ' + sayBtn(q) + '</p><p>' + esc(a) + ' ' + sayBtn(a) + '</p><p class="small mut">' + esc(vi) + '</p></div>').join('')
    + '<h3>Lưu ý khi tư vấn</h3><ul class="gp">' + tp.tips.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul>'
    + '<h3>Kiểm tra nhanh</h3><ol class="qz">' + tp.quiz.map((q, qi) => { const k = tp.id + '_' + qi, ord = lOrd['td' + k] || (lOrd['td' + k] = shuffle(q.o.length)), a = tdAns[k]; return '<li><p>' + esc(q.q) + '</p><div class="opts">' + ord.map(oi => '<button type="button" data-tdq="' + k + '" data-o="' + oi + '" class="' + (a == null ? '' : oi === q.a ? 'ok' : oi === a ? 'no' : '') + '"' + (a != null ? ' disabled' : '') + '>' + esc(q.o[oi]) + '</button>').join('') + '</div>' + (a != null ? '<div class="why">' + (a === q.a ? 'Đúng. ' : 'Chưa đúng. ') + esc(q.x) + '</div>' : '') + '</li>'; }).join('') + '</ol>'
    + (tp.rel.length ? '<h3>Bài học liên quan</h3><ul class="gp">' + tp.rel.filter(id => byL[id]).map(id => '<li><a href="#bai-' + id + '">' + esc((byL[id].mod === 8 ? 'Chuyên ngành IT · ' : '') + 'Cấp ' + LVN[byL[id].lv] + ' · ' + byL[id].title) + '</a></li>').join('') + '</ul>' : '');
  $('soBody').innerHTML = h;
}
$('soQ').addEventListener('input', () => renderSoTay());
$('soBody').addEventListener('click', e => {
  const cp = e.target.closest('[data-copy]'); if (cp) { copyTxt(cp.dataset.copy, cp); return; }
  const ap = e.target.closest('[data-addph]');
  if (ap) { const t = ap.dataset.addph; if (C.some(c => c.ch === 18 && fold(c.term) === fold(t))) { ap.textContent = 'Đã có'; return; } newMyCard(t, ap.dataset.vi, '', {}); ap.textContent = 'Đã thêm'; return; }
  const tq = e.target.closest('[data-tdq]');
  if (tq) { const k = tq.dataset.tdq; if (tdAns[k] != null) return; const [id, qs] = k.split('_'), qi = +qs, ft = findTopic(id), q = ft.tp.quiz[qi]; tdAns[k] = +tq.dataset.o; rec(ft.st.rk, tdAns[k] === q.a, ft.st.rk + '|' + ft.i + '|' + qi); const y = scrollY; renderTopic(); scrollTo(0, y); return; }
  if (e.target.id === 'tdCards') {
    const tp = findTopic(soTopic).tp, t = today(); let add = false;
    tp.terms.forEach(v => { if (!S.srs[v.n]) { S.srs[v.n] = [t, 0, 2.5, 0, 0, 0]; add = true; } });
    if (add) { persist('srs'); buildQueue(); }
    const y = scrollY; renderTopic(); scrollTo(0, y);
  }
});

/* ---------- định tuyến ---------- */
const VIEWS = ['home', 'lo-trinh', 'bai', 'kiem-tra', 'the-tu', 'loi-sai', 'so-tay', 'nghe-noi', 'datasheet', 'email', 'phong-van', 'tien-do'];
const ONTAP = ['the-tu', 'loi-sai'], SOTAY = { 'so-tay': 'ph', 'email-mau': 'em', 'tu-dong-hoa': 'td', 'kien-thuc-it': 'it' };
const PRACT = ['nghe-noi', 'datasheet', 'email', 'phong-van'];
function route() {
  if (!L || !K) return;
  let h = location.hash.slice(1), v = h;
  if (h === 'bai') { const nid = nextLesson(); location.replace('#' + (nid ? 'bai-' + nid : 'lo-trinh')); return; }
  if (h === 'kiem-tra') { location.replace('#kiem-tra-' + (S.set.lv || 1)); return; }
  if (h.startsWith('bai-')) { v = openLesson(h.slice(4)) ? 'bai' : 'lo-trinh'; }
  const km = /^kiem-tra-([1234])$/.exec(h); if (km) { v = 'kiem-tra'; if (kLv !== +km[1]) { kLv = +km[1]; delete $('kGo').dataset.warn; } }
  let sub = h;
  if (SOTAY[h]) { v = 'so-tay'; soMode = SOTAY[h]; soTopic = null; }
  if (h.startsWith('td-')) { v = 'so-tay'; soTopic = h.slice(3); soMode = soTopic[0] === 'i' ? 'it' : 'td'; sub = TSET[soMode].hash; }
  if (!VIEWS.includes(v)) v = 'home';
  VIEWS.forEach(x => $('v-' + x).classList.toggle('hide', x !== v));
  const grp = PRACT.includes(v) ? 'nghe-noi' : ONTAP.includes(v) ? 'the-tu' : (v === 'bai' || v === 'kiem-tra') ? 'lo-trinh' : v;
  document.querySelectorAll('nav a').forEach(a => { if (a.getAttribute('href') === '#' + grp) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  $('subnav').classList.toggle('hide', !PRACT.includes(v)); $('subnavO').classList.toggle('hide', !ONTAP.includes(v)); $('subnavS').classList.toggle('hide', v !== 'so-tay');
  document.querySelectorAll('.subnav a').forEach(a => { if (a.getAttribute('href') === '#' + (v === 'so-tay' ? sub : v)) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  if (v === 'home') renderHome(); if (v === 'the-tu') { renderCard(); renderMy(); } if (v === 'loi-sai') { if (!mAnswered) mQ = []; renderMis(); } if (v === 'so-tay') renderSoTay(); if (v === 'tien-do') renderProg(); if (v === 'lo-trinh') renderPath(); if (v === 'kiem-tra') renderTest(); if (v === 'phong-van') renderRp();
  const a = document.querySelector('nav a[aria-current]'); if (a) a.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
addEventListener('hashchange', () => { route(); scrollTo(0, 0); });
function rerender() {
  $('newPer').value = String(S.set.newPer); $('src').value = S.set.src;
  if (cur == null || !Q.length) buildQueue(); else if (!S.srs[cur] && Q.length) { /* giữ thẻ đang xem */ }
  route();
}

/* ---------- màn hình sáng / tối ---------- */
const ICON = {
  dark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>',
  light: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
};
const mqDark = window.matchMedia ? matchMedia('(prefers-color-scheme: dark)') : null;
const themeNow = () => document.documentElement.getAttribute('data-theme') || (mqDark && mqDark.matches ? 'dark' : 'light');
function paintThemeBtn() {
  const t = themeNow(), b = $('thBtn');
  b.innerHTML = t === 'dark' ? ICON.light : ICON.dark;
  b.setAttribute('aria-label', t === 'dark' ? 'Chuyển sang màn hình sáng' : 'Chuyển sang màn hình tối');
  b.title = b.getAttribute('aria-label');
}
$('thBtn').addEventListener('click', () => {
  const next = themeNow() === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  try { localStorage.setItem('tec-theme', next); } catch (e) { /* không lưu được */ }
  paintThemeBtn();
});
if (mqDark && mqDark.addEventListener) mqDark.addEventListener('change', paintThemeBtn);
paintThemeBtn();

/* ---------- đồng hồ buổi học ---------- */
let tLeft = 90 * 60, tRun = null;
const fmt = s => String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
$('tmBtn').addEventListener('click', () => {
  if (tRun) { clearInterval(tRun); tRun = null; $('tmBtn').textContent = 'Tiếp tục'; return; }
  if (tLeft <= 0) tLeft = 90 * 60;
  tRun = setInterval(() => { tLeft--; $('tm').textContent = fmt(Math.max(0, tLeft)); if (tLeft <= 0) { clearInterval(tRun); tRun = null; $('tm').textContent = 'Hết 90 phút'; $('tmBtn').textContent = 'Bắt đầu lại'; } }, 1000);
  $('tmBtn').textContent = 'Tạm dừng';
});

/* ---------- khởi động ---------- */
async function getJSON(url, label) {
  const emb = document.getElementById('d-' + url.replace('.json', ''));   // bản một tệp: dữ liệu nằm sẵn trong trang
  if (emb) return JSON.parse(emb.textContent);
  const r = await fetch(url + (window.APP_VER ? '?v=' + window.APP_VER : '')); if (!r.ok) throw new Error(url);
  if (!r.body || !r.body.getReader) return r.json();
  const rd = r.body.getReader(), parts = []; let got = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; $('loading').textContent = label + ' ' + Math.round(got / 1024) + ' KB'; }
  const all = new Uint8Array(got); let o = 0; parts.forEach(p => { all.set(p, o); o += p.length; });
  return JSON.parse(new TextDecoder().decode(all));
}
async function boot(hd) {
  const local = loadLocal();
  if (local) { Object.assign(S, { srs: local.srs || {}, wrong: local.wrong || [], days: local.days || {}, les: local.les || {}, tests: local.tests || {}, mis: local.mis || {}, st: local.st || {}, my: local.my || [], myDel: local.myDel || [], t: local.t || 0 }); S.set = Object.assign({}, S.set, local.set || {}); }
  try {
    [C, L, K, R] = await Promise.all([getJSON('cards.json', 'Đang tải bộ thẻ…'), getJSON('lessons.json', 'Đang tải bài học…'), getJSON('course.json', 'Đang tải lộ trình…'), getJSON('ref.json', 'Đang tải sổ tay…')]);
  } catch (e) { $('loading').textContent = 'Không tải được dữ liệu bài học. Tải lại trang thử nhé.'; return; }
  C.forEach(c => { byN[c.n] = c; (byCh[c.ch] = byCh[c.ch] || []).push(c); });
  S.my.forEach(addMyCard);
  K.lessons.forEach(l => { byL[l.id] = l; });
  Object.values(byCh).forEach(a => a.sort((x, y) => x.n - y.n));
  $('src').innerHTML = '<option value="route">Theo lộ trình (khuyên dùng)</option>' + [...L.route, 19, 20].map(ch => '<option value="' + ch + '">' + esc(chName(ch)) + '</option>').join('');
  $('loading').remove();
  renderDlgTabs(); renderDlg(); renderDs(); renderEmail(); renderRp();
  rerender();
  const [t, d, s] = await Promise.all([use('tts'), use('dictation'), use('sample')]);
  tts = t; dict = d || (STANDALONE ? browserDictation() : null); sample = s;
  if (tts && tts.onLine) tts.onLine(({ id }) => { document.querySelectorAll('.ln').forEach(x => x.style.background = ''); const sid = String(id || ''), el = sid && $((sid[0] === 'q' ? 'lln' : 'ln') + sid.slice(1)); if (el) el.style.background = 'var(--pn)'; });
  if (dict) {
    dict.onPartial(({ text }) => { if (micT) micT.partial(text); });
    dict.onFinal(({ text }) => { if (micT) micT.final(text); });
    dict.onState(({ state }) => { if (state === 'idle' && micT) { const x = micT; micT = null; x.end(); } });
  }
  if (hd.rIn) $('rIn').value = hd.rIn;
  if (hd.dsIn) $('dsIn').value = hd.dsIn;
  if (hd.rpCustom) rpCustom = hd.rpCustom;
  if (hd.rp && hd.rp.msgs) { rp = hd.rp; rIdx = hd.rIdx || 0; }
  const hot = window.claude && window.claude.hot;
  if (hot && hot.snapshot) hot.snapshot(() => ({ rIn: $('rIn').value, dsIn: $('dsIn').value, rp, rIdx, rpCustom }));
  micNote(); renderDlg(); renderRp(); if (curL && location.hash.startsWith('#bai-')) renderStepBody(); if (location.hash.startsWith('#kiem-tra-')) renderCap();
  if (!sample) { ['dsAi', 'eGo', 'homeRp'].forEach(id => $(id).classList.add('hide')); document.querySelectorAll('a[href="#phong-van"]').forEach(a => a.classList.add('hide')); }
  renderHome();
  $('pBak').classList.toggle('hide', !STANDALONE);
  initDb();
}
const H = window.claude && window.claude.hot;
if (H && H.ready) H.ready(d => boot(d || {})); else boot((H && H.data) || {});
})();

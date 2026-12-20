/* IELTS Listening — static trainer for GitHub Pages. No build step, no dependencies. */
'use strict';

const app = document.getElementById('app');
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

/* ---------- storage ---------- */
const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* quota / private mode */ } },
  del(k) { try { localStorage.removeItem(k); } catch { /* ignore */ } },
};
const ansKey = id => 'ielts:ans:' + id;

/* ---------- helpers ---------- */
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const inline = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
const fmt = sec => { sec = Math.max(0, Math.floor(sec || 0)); const m = Math.floor(sec / 60), s = sec % 60; return `${m}:${String(s).padStart(2, '0')}`; };
const optEntries = o => Array.isArray(o) ? o.map((t, i) => [String.fromCharCode(65 + i), t]) : Object.entries(o || {});
const plural = (n, a, b, c) => { const m = n % 10, h = n % 100; return m === 1 && h !== 11 ? a : (m >= 2 && m <= 4 && (h < 12 || h > 14) ? b : c); };

const ICON = {
  play: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M8 5.6v12.8a1 1 0 0 0 1.53.85l10.2-6.4a1 1 0 0 0 0-1.7L9.53 4.75A1 1 0 0 0 8 5.6z" fill="currentColor"/></svg>',
  pause: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><rect x="6" y="5" width="4.2" height="14" rx="1.3" fill="currentColor"/><rect x="13.8" y="5" width="4.2" height="14" rx="1.3" fill="currentColor"/></svg>',
  back: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M15 5l-7 7 7 7" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  moon: '<svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linejoin="round"/></svg>',
  sun: '<svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true"><circle cx="12" cy="12" r="4" stroke="currentColor" stroke-width="1.8" fill="none"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  file: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18V6l11-2v12" stroke="currentColor" stroke-width="2" fill="none" stroke-linejoin="round"/><circle cx="6.5" cy="18" r="2.5" stroke="currentColor" stroke-width="2" fill="none"/><circle cx="17.5" cy="16" r="2.5" stroke="currentColor" stroke-width="2" fill="none"/></svg>',
};

/* ---------- theme ---------- */
const themeIcon = () => document.documentElement.dataset.theme === 'dark' ? ICON.sun : ICON.moon;
function toggleTheme() {
  const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = t;
  LS.set('ielts:theme', t);
  $$('[data-action="theme"]').forEach(b => { b.innerHTML = themeIcon(); });
}
document.addEventListener('click', e => { if (e.target.closest('[data-action="theme"]')) toggleTheme(); });

/* ---------- toast & modal ---------- */
function toast(msg, ms = 3200) {
  let el = $('.toast');
  if (!el) { el = document.createElement('div'); el.className = 'toast'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('show'), ms);
}

function modal({ title, body, actions }) {
  return new Promise(resolve => {
    const wrap = document.createElement('div');
    wrap.className = 'modal-back';
    wrap.innerHTML = `<div class="modal" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <h2>${esc(title)}</h2><div class="modal-body">${body}</div>
      <div class="modal-actions">${actions.map((a, i) => `<button class="btn ${a.cls || ''}" data-i="${i}">${esc(a.label)}</button>`).join('')}</div>
    </div>`;
    const finish = v => { document.removeEventListener('keydown', onEsc, true); wrap.remove(); resolve(v); };
    const pick = a => finish(typeof a.value === 'function' ? a.value(wrap) : a.value);
    const cancel = actions.find(a => a.cancel);
    const onEsc = e => { if (e.key === 'Escape' && cancel) { e.stopPropagation(); pick(cancel); } };
    document.addEventListener('keydown', onEsc, true);
    wrap.addEventListener('click', e => {
      const b = e.target.closest('[data-i]');
      if (b) pick(actions[+b.dataset.i]);
      else if (e.target === wrap && cancel) pick(cancel);
    });
    document.body.appendChild(wrap);
    ($('.btn.primary', wrap) || $('.btn', wrap)).focus();
  });
}

/* ---------- answer checking ---------- */
const NUMW = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];

function norm(s) {
  return String(s ?? '')
    .normalize('NFKC').toLowerCase()
    .replace(/[‘’`´]/g, "'")
    .replace(/[‐‑‒–—_-]/g, ' ')          // part-time == part time
    .replace(/[£$€]/g, '')               // currency is usually printed in the question
    .replace(/(\d):(\d)/g, '$1.$2')      // 9:30 == 9.30
    .replace(/[^\p{L}\p{N}\s'.&%]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\.+$/, '')
    .trim();
}

function expandOptional(s) {           // "(the) library" -> ["the library", "library"]
  const m = s.match(/\(([^()]*)\)/);
  if (!m) return [s];
  const before = s.slice(0, m.index), after = s.slice(m.index + m[0].length);
  return [...expandOptional(before + m[1] + after), ...expandOptional(before + ' ' + after)];
}

function variants(key) {
  if (key == null || key === '') return [];
  const alts = Array.isArray(key) ? key : String(key).split('/');
  const out = [];
  const add = v => { if (v && !out.includes(v)) out.push(v); };
  for (const a of alts) for (const v of expandOptional(String(a))) {
    const n = norm(v);
    add(n);
    if (/^\d+$/.test(n) && +n <= 20) add(NUMW[+n]);
    const wi = NUMW.indexOf(n);
    if (wi >= 0) add(String(wi));
  }
  return out;
}

function bandFor(score, total) {
  const s = total === 40 ? score : Math.round(score * 40 / (total || 40));
  const table = [[39, 9], [37, 8.5], [35, 8], [32, 7.5], [30, 7], [26, 6.5], [23, 6], [18, 5.5], [16, 5], [13, 4.5], [10, 4], [8, 3.5], [6, 3], [4, 2.5], [3, 2], [2, 1.5], [1, 1]];
  let band = 0;
  for (const [min, b] of table) if (s >= min) { band = b; break; }
  return { band, approx: total !== 40 };
}

/* ---------- data ---------- */
let INDEX = null;
async function fetchJSON(url) {
  const r = await fetch(url, { cache: 'no-cache' });
  if (!r.ok) throw new Error(`${r.status} — ${url}`);
  try { return await r.json(); } catch (e) { throw new Error(`Ошибка JSON в ${url}: ${e.message}`); }
}
async function getIndex() { if (!INDEX) INDEX = await fetchJSON('tests/index.json'); return INDEX; }

function errorBox(e) {
  const local = location.protocol === 'file:';
  return `<div class="error"><h2>Не удалось загрузить</h2><p>${esc(e.message)}</p>
    ${local ? '<p class="muted">Файл открыт прямо с диска, а браузер в таком режиме не загружает JSON. Запустите в папке проекта <code>python3 -m http.server</code> и откройте <code>http://localhost:8000</code>, или откройте сайт на GitHub Pages.</p>'
      : '<p class="muted">Проверьте, что файл теста существует и что JSON без ошибок (запятые, кавычки).</p>'}
    <a href="#/" class="btn">К списку тестов</a></div>`;
}

/* ---------- routing ---------- */
let session = null;

function cleanup() {
  $$('.modal-back').forEach(x => x.remove());
  if (!session) return;
  session.timers.forEach(clearInterval);
  if (session.audio) { session.audio.pause(); session.audio.removeAttribute('src'); session.audio.load(); }
  if (session.objectUrl) URL.revokeObjectURL(session.objectUrl);
  document.removeEventListener('keydown', session.onKey);
  session = null;
}

function route() {
  cleanup();
  window.scrollTo(0, 0);
  const m = location.hash.match(/^#\/test\/(.+)$/);
  if (m) openTest(decodeURIComponent(m[1]));
  else renderLibrary();
}
window.addEventListener('hashchange', route);

/* =====================================================================
   LIBRARY
   ===================================================================== */
async function renderLibrary() {
  document.title = 'IELTS Listening';
  app.innerHTML = `<div class="lib">
    <header class="lib-head">
      <div>
        <div class="kicker">Тренажёр</div>
        <h1>IELTS Listening</h1>
        <p class="muted">Свои тесты, режим экзамена с честным таймером, мгновенная проверка и разбор ошибок.</p>
      </div>
      <button class="icon-btn" data-action="theme" title="Светлая / тёмная тема">${themeIcon()}</button>
    </header>
    <div id="stats"></div>
    <div class="lib-tools"><input type="search" id="search" placeholder="Поиск по названию или тегу" aria-label="Поиск"></div>
    <div class="cards" id="cards"><div class="muted">Загрузка…</div></div>
    <div id="recent"></div>
  </div>`;

  let list;
  try { list = await getIndex(); } catch (e) { app.innerHTML = errorBox(e); return; }
  if (!$('#cards')) return; // navigated away

  const hist = LS.get('ielts:history', []);
  const draw = (q = '') => {
    const f = list.filter(t => !q || (t.title + ' ' + (t.tags || []).join(' ') + ' ' + (t.description || '')).toLowerCase().includes(q));
    $('#cards').innerHTML = f.length ? f.map(t => cardHTML(t, hist)).join('') : '<div class="empty">Ничего не найдено</div>';
  };
  draw();
  $('#search').addEventListener('input', e => draw(e.target.value.trim().toLowerCase()));

  if (hist.length) {
    const last5 = hist.slice(-5);
    const avg = last5.reduce((s, h) => s + bandFor(h.score, h.total).band, 0) / last5.length;
    const best = Math.max(...hist.map(h => bandFor(h.score, h.total).band));
    $('#stats').innerHTML = `<div class="lib-stats">
      <div class="stat"><b>${hist.length}</b><span>${plural(hist.length, 'попытка', 'попытки', 'попыток')}</span></div>
      <div class="stat"><b>${avg.toFixed(1)}</b><span>средний band (5 последних)</span></div>
      <div class="stat"><b>${best.toFixed(1)}</b><span>лучший band</span></div>
    </div>`;
    const recent = hist.slice(-8).reverse();
    $('#recent').innerHTML = `<section class="recent"><h2>Последние попытки</h2><ul>${recent.map(h => `
      <li><a href="#/test/${encodeURIComponent(h.id)}">${esc(h.title)}</a>
      <span class="muted">${new Date(h.date).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })} · ${h.mode === 'exam' ? 'экзамен' : 'тренировка'}</span>
      <b>${h.score}/${h.total}</b><span class="band-pill">${bandFor(h.score, h.total).band.toFixed(1)}</span></li>`).join('')}</ul></section>`;
  }
}

function cardHTML(t, hist) {
  const h = hist.filter(x => x.id === t.id);
  const best = h.reduce((m, x) => (!m || x.score / x.total > m.score / m.total ? x : m), null);
  const saved = Object.values(LS.get(ansKey(t.id), {})).filter(v => v != null && String(v).trim() !== '').length;
  return `<a class="card" href="#/test/${encodeURIComponent(t.id)}">
    <div class="card-top"><h3>${esc(t.title)}</h3>${best ? `<span class="band-pill" title="Лучший результат">${bandFor(best.score, best.total).band.toFixed(1)}</span>` : ''}</div>
    ${t.description ? `<p>${esc(t.description)}</p>` : ''}
    ${t.tags?.length ? `<div class="tags">${t.tags.map(x => `<span class="tag">${esc(x)}</span>`).join('')}</div>` : ''}
    <div class="card-foot">${h.length ? `${h.length} ${plural(h.length, 'попытка', 'попытки', 'попыток')} · лучший ${best.score}/${best.total}` : 'Ещё не проходили'}${saved ? ` · <span class="accent">в процессе: ${saved}</span>` : ''}</div>
  </a>`;
}

/* =====================================================================
   TEST
   ===================================================================== */
function numsOf(g) {
  const tok = s => [...String(s || '').matchAll(/\{\{(\d+)\}\}/g)].map(m => +m[1]);
  switch (g.type) {
    case 'gap': return tok(Array.isArray(g.content) ? g.content.join('\n') : g.content);
    case 'table': return tok((g.rows || []).flat().join(' '));
    case 'mcq': case 'matching': return (g.questions || []).map(q => +q.n);
    case 'multi': return (g.n || []).map(Number);
    case 'sheet': { const a = []; for (let i = g.from; i <= g.to; i++) a.push(i); return a; }
    default: return [];
  }
}

function buildModel(test) {
  if (!Array.isArray(test.parts) || !test.parts.length) {   // answer-sheet-only test
    const count = test.count || 40, per = test.perPart || 10;
    test.parts = [];
    for (let s = 1; s <= count; s += per) {
      test.parts.push({ title: `Part ${test.parts.length + 1}`, groups: [{ type: 'sheet', from: s, to: Math.min(count, s + per - 1) }] });
    }
    test._sheet = true;
  }
  const qs = [], sets = [];
  test.parts.forEach((p, pi) => {
    p.groups = p.groups || [];
    p.groups.forEach(g => {
      g._nums = numsOf(g);
      g._nums.forEach(n => qs.push({ n, part: pi }));
      if (g.type === 'multi') sets.push(g._nums.slice());
    });
  });
  (test.anyOrder || []).forEach(a => sets.push(a.map(Number)));
  qs.sort((a, b) => a.n - b.n);
  return { qs, sets };
}

async function openTest(id) {
  app.innerHTML = '<div class="center muted">Загрузка теста…</div>';
  let test;
  try {
    const idx = await getIndex().catch(() => []);
    const entry = idx.find(x => x.id === id);
    test = await fetchJSON(entry?.file || `tests/${id}.json`);
  } catch (e) { app.innerHTML = errorBox(e); return; }
  if (session || !location.hash.startsWith('#/test/')) return;

  session = {
    id, test, ...buildModel(test),
    answers: LS.get(ansKey(id), {}),
    mode: 'practice', started: false, result: null, part: 0,
    elapsed: 0, remaining: 0, phase: 'idle', examPlayed: false,
    timers: [], audio: null, objectUrl: null, onKey: null,
  };
  renderTestShell();
  startDialog();
}

const filled = n => { const v = session.answers[n]; return v != null && String(v).trim() !== ''; };
const answeredCount = () => session.qs.filter(q => filled(q.n)).length;
const isExamLocked = () => session.mode === 'exam' && !session.result;

function renderTestShell() {
  const S = session, t = S.test;
  document.title = `${t.title} — IELTS Listening`;
  app.innerHTML = `<div class="test">
    <div class="sticky">
      <header class="topbar">
        <a href="#/" class="icon-btn" title="К списку тестов" aria-label="К списку тестов">${ICON.back}</a>
        <div class="tb-title"><div class="kicker">IELTS Listening${t._sheet ? ' · бланк ответов' : ''}</div><h1>${esc(t.title)}</h1></div>
        <div class="timer" id="timer" title="Время">0:00</div>
        <button class="icon-btn" data-action="theme" title="Светлая / тёмная тема">${themeIcon()}</button>
        <button class="btn primary" id="submitBtn">Завершить</button>
      </header>
      ${playerHTML()}
      <nav class="tabs" id="tabs" aria-label="Части теста"></nav>
    </div>
    <main class="paper" id="paper">
      <div id="result"></div>
      ${t.questionsUrl ? `<a class="btn qlink" href="${esc(t.questionsUrl)}" target="_blank" rel="noopener">Открыть вопросы ↗</a>` : ''}
      <div id="parts"></div>
    </main>
    <footer class="qnav" id="qnav" aria-label="Навигация по вопросам"></footer>
  </div>`;
  setupPlayer();
  renderParts();
  renderTabs();
  renderNav();
  bindPaper();
  $('#submitBtn').onclick = () => (S.result ? retry() : confirmSubmit());
  S.onKey = onKey;
  document.addEventListener('keydown', onKey);
}

/* ---------- player ---------- */
function playerHTML() {
  return `<section class="player" id="player">
    <audio id="audio" preload="metadata"></audio>
    <button class="play" id="playBtn" aria-label="Воспроизвести / пауза (пробел)">${ICON.play}</button>
    <div class="p-row">
      <span class="time" id="cur">0:00</span>
      <input type="range" id="seek" class="seek" min="0" max="1000" value="0" step="1" aria-label="Позиция в записи">
      <span class="time" id="dur">0:00</span>
    </div>
    <div class="p-ctrls">
      <button class="chip" id="back5" title="Назад на 5 секунд (←)">−5 с</button>
      <button class="chip" id="fwd5" title="Вперёд на 5 секунд (→)">+5 с</button>
      <select class="chip" id="rate" title="Скорость" aria-label="Скорость">${[0.75, 0.9, 1, 1.1, 1.25, 1.5].map(r => `<option value="${r}" ${r === 1 ? 'selected' : ''}>${r}×</option>`).join('')}</select>
      <label class="chip" title="Открыть аудиофайл с компьютера">${ICON.file}<span>Файл</span><input type="file" id="fileIn" accept="audio/*" hidden></label>
    </div>
    <div class="p-note" id="pnote"></div>
  </section>`;
}

const setNote = s => { const el = $('#pnote'); if (el) el.textContent = s; };
const setPlayIcon = playing => { const b = $('#playBtn'); if (b) b.innerHTML = playing ? ICON.pause : ICON.play; };

function updateSeek() {
  const a = session?.audio, seek = $('#seek');
  if (!a || !seek) return;
  const p = a.duration ? a.currentTime / a.duration * 1000 : 0;
  seek.value = p;
  seek.style.setProperty('--p', p / 10 + '%');
  $('#cur').textContent = fmt(a.currentTime);
}

function setupPlayer() {
  const S = session, a = $('#audio');
  S.audio = a;
  if (S.test.audio) a.src = S.test.audio;
  else setNote('В тесте не указано аудио — откройте файл с компьютера кнопкой «Файл».');

  a.addEventListener('error', () => { if (a.getAttribute('src')) setNote('Не удалось загрузить аудио. Проверьте путь «audio» в JSON или откройте файл вручную.'); });
  a.addEventListener('loadedmetadata', () => { $('#dur').textContent = fmt(a.duration); if (!S.objectUrl) setNote(''); });
  a.addEventListener('timeupdate', updateSeek);
  a.addEventListener('play', () => setPlayIcon(true));
  a.addEventListener('pause', () => setPlayIcon(false));
  a.addEventListener('ended', () => {
    setPlayIcon(false);
    if (session === S && isExamLocked() && S.phase === 'listening') startTransfer();
  });

  $('#playBtn').onclick = togglePlay;
  $('#back5').onclick = () => seekBy(-5);
  $('#fwd5').onclick = () => seekBy(5);
  $('#rate').onchange = e => { a.playbackRate = +e.target.value; };
  const seek = $('#seek');
  seek.addEventListener('input', () => {
    if (isExamLocked()) return updateSeek();
    if (isFinite(a.duration)) a.currentTime = seek.value / 1000 * a.duration;
    updateSeek();
  });
  $('#fileIn').onchange = e => {
    const f = e.target.files[0];
    if (!f) return;
    if (S.objectUrl) URL.revokeObjectURL(S.objectUrl);
    S.objectUrl = URL.createObjectURL(f);
    a.src = S.objectUrl;
    a.playbackRate = +$('#rate').value;
    setNote('Файл: ' + f.name);
    if (isExamLocked() && S.phase !== 'transfer') { S.examPlayed = false; toast('Нажмите ▶ — в режиме экзамена запись прозвучит один раз'); }
  };
}

function togglePlay() {
  const S = session, a = S.audio;
  if (!a.getAttribute('src')) { toast('Сначала откройте аудиофайл'); return; }
  if (!S.started && !S.result) { toast('Нажмите «Начать»'); return; }
  if (isExamLocked()) {
    if (a.paused && !S.examPlayed && S.phase !== 'transfer') {
      S.examPlayed = true;
      if (S.phase !== 'countdown') S.phase = 'listening';
      a.play().catch(() => { S.examPlayed = false; toast('Браузер не дал запустить звук — нажмите ещё раз'); });
    } else if (!a.paused) toast('В режиме экзамена запись нельзя остановить');
    else toast('В режиме экзамена запись звучит только один раз');
    return;
  }
  if (a.paused) a.play().catch(() => toast('Не удалось воспроизвести аудио'));
  else a.pause();
}

function seekBy(d) {
  const a = session.audio;
  if (isExamLocked() || !isFinite(a.duration)) return;
  a.currentTime = Math.min(a.duration, Math.max(0, a.currentTime + d));
}

function playFrom(sec) {
  const S = session;
  if (isExamLocked()) { toast('Недоступно в режиме экзамена'); return; }
  if (!S.audio.getAttribute('src')) { toast('Сначала откройте аудиофайл'); return; }
  S.audio.currentTime = sec;
  S.audio.play().catch(() => { });
}

/* ---------- start / timer ---------- */
async function startDialog() {
  const S = session, n = answeredCount();
  const body = `<p class="muted">${S.qs.length} ${plural(S.qs.length, 'вопрос', 'вопроса', 'вопросов')} · ${S.test.parts.length} ${plural(S.test.parts.length, 'часть', 'части', 'частей')}${S.test.audio ? '' : ' · аудио нужно будет открыть вручную'}</p>
    <div class="modes">
      <label class="mode"><input type="radio" name="mode" value="practice" checked><div><b>Тренировка</b><span>Пауза, перемотка, скорость, повтор частей. Секундомер.</span></div></label>
      <label class="mode"><input type="radio" name="mode" value="exam"><div><b>Экзамен</b><span>Запись звучит один раз, без паузы и перемотки. Потом 2 минуты на проверку и автоматическая сдача.</span></div></label>
    </div>
    ${n ? `<label class="check"><input type="checkbox" id="keep" checked> Продолжить с сохранёнными ответами (${n})</label>` : ''}`;
  const res = await modal({
    title: S.test.title, body,
    actions: [
      { label: 'К списку', value: null, cls: 'ghost' },
      { label: 'Начать', cls: 'primary', value: w => ({ mode: $('input[name=mode]:checked', w).value, keep: $('#keep', w)?.checked ?? true }) },
    ],
  });
  if (session !== S) return;
  if (!res) { location.hash = '#/'; return; }
  if (!res.keep) { S.answers = {}; LS.del(ansKey(S.id)); renderParts(); renderTabs(); renderNav(); }
  begin(res.mode);
}

function begin(mode) {
  const S = session, a = S.audio;
  S.mode = mode;
  S.started = true;
  $('#player').classList.toggle('locked', mode === 'exam');
  $('.test').classList.toggle('exam', mode === 'exam');
  if (mode === 'exam') {
    a.playbackRate = 1; $('#rate').value = '1';
    if (a.getAttribute('src')) {
      a.currentTime = 0;
      S.phase = 'listening'; S.examPlayed = true;
      a.play().catch(() => { S.examPlayed = false; toast('Нажмите ▶, чтобы запустить запись'); });
    } else {
      S.phase = 'countdown'; S.remaining = 32 * 60;   // 30 min + 2 min check
    }
  } else {
    S.phase = 'practice';
  }
  $('#timer').textContent = S.phase === 'countdown' ? fmt(S.remaining) : '0:00';
  S.timers.push(setInterval(tick, 1000));
  const first = $('.part:not([hidden]) input.gap, .part:not([hidden]) select.gap-sel');
  if (first && matchMedia('(pointer: fine)').matches) first.focus({ preventScroll: true });
}

function tick() {
  const S = session;
  if (!S || S.result) return;
  S.elapsed++;
  const el = $('#timer');
  if (S.phase === 'transfer' || S.phase === 'countdown') {
    S.remaining--;
    el.textContent = (S.phase === 'transfer' ? 'Проверка ' : '') + fmt(S.remaining);
    el.classList.toggle('warn', S.remaining <= 120);
    if (S.remaining <= 0) doSubmit(true);
  } else {
    el.textContent = fmt(S.elapsed);
  }
}

function startTransfer() {
  const S = session;
  S.phase = 'transfer';
  S.remaining = 120;
  $('#timer').textContent = 'Проверка ' + fmt(S.remaining);
  $('#timer').classList.add('warn');
  toast('Запись закончилась — 2 минуты на проверку ответов', 5000);
}

/* ---------- rendering questions ---------- */
function keyShow(n) {
  const S = session, K = S.test.answers || {};
  const set = S.sets.find(s => s.includes(n));
  if (set) return set.map(x => (Array.isArray(K[x]) ? K[x][0] : String(K[x] ?? '').split('/')[0]).trim()).join(', ') + (S.test._sheet ? ' (любой порядок)' : '');
  const k = K[n];
  if (k == null || k === '') return 'нет ключа';
  return (Array.isArray(k) ? k : String(k).split('/')).map(x => String(x).trim()).join(' / ');
}

function gapControl(n, g, wide = false) {
  const S = session, R = S.result, v = S.answers[n] ?? '';
  const st = R ? (R.perQ[n] ? 'ok' : 'bad') : '';
  let ctl;
  if (g.options) {
    const opts = optEntries(g.options);
    ctl = `<select class="gap-sel" data-q="${n}" ${R ? 'disabled' : ''} aria-label="Question ${n}"><option value=""></option>${opts.map(([k, txt]) => `<option value="${esc(k)}" ${k === v ? 'selected' : ''}>${esc(k)}${wide ? ' — ' + esc(txt) : ''}</option>`).join('')}</select>`;
  } else {
    ctl = `<input class="gap" data-q="${n}" value="${esc(v)}" ${R ? 'disabled' : ''} autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" aria-label="Question ${n}" style="--w:${Math.max(9, String(v).length + 2)}ch">`;
  }
  return `<span class="gap-wrap ${st}" id="q-${n}"><span class="gap-num">${n}</span>${ctl}${R && !R.perQ[n] ? `<span class="fix" title="Правильный ответ">${esc(keyShow(n))}</span>` : ''}</span>`;
}

const rich = (s, g) => inline(s).replace(/\{\{(\d+)\}\}/g, (_, n) => gapControl(+n, g));

function notesHTML(g) {
  const lines = Array.isArray(g.content) ? g.content : String(g.content || '').split('\n');
  let out = '', inList = false;
  const close = () => { if (inList) { out += '</ul>'; inList = false; } };
  for (const raw of lines) {
    const line = String(raw).trimEnd();
    if (/^\s*[-•]\s+/.test(line)) {
      if (!inList) { out += '<ul>'; inList = true; }
      out += `<li>${rich(line.replace(/^\s*[-•]\s+/, ''), g)}</li>`;
      continue;
    }
    close();
    if (!line.trim()) continue;
    if (line.startsWith('## ')) out += `<h4>${rich(line.slice(3), g)}</h4>`;
    else if (line.startsWith('# ')) out += `<h3>${rich(line.slice(2), g)}</h3>`;
    else out += `<p>${rich(line, g)}</p>`;
  }
  close();
  return `<div class="notes ${g.style === 'flow' ? 'flow' : ''}">${out}</div>`;
}

function tableHTML(g) {
  const rows = g.rows || [], head = g.header !== false;
  return `<div class="table-wrap"><table>${rows.map((r, i) => `<tr>${r.map(c => {
    const tag = head && i === 0 ? 'th' : 'td';
    return `<${tag}>${String(c ?? '').split('\n').map(x => rich(x, g)).join('<br>')}</${tag}>`;
  }).join('')}</tr>`).join('')}</table></div>`;
}

function optBox(o, title) {
  return `<div class="optbox">${title ? `<div class="optbox-title">${inline(title)}</div>` : ''}${optEntries(o).map(([k, t]) => `<div class="ob-item"><b>${esc(k)}</b><span>${inline(t)}</span></div>`).join('')}</div>`;
}

function mcqHTML(g) {
  const S = session, R = S.result;
  return (g.questions || []).map(q => {
    const n = +q.n, v = S.answers[n] ?? '';
    const keys = variants((S.test.answers || {})[n]).map(x => x.toUpperCase());
    return `<div class="q" id="q-${n}">
      <div class="q-stem"><span class="qn">${n}</span><span>${inline(q.text)}</span></div>
      <div class="opts">${optEntries(q.options).map(([k, txt]) => {
        let c = '';
        if (R) { if (keys.includes(k.toUpperCase())) c = k === v ? 'ok' : 'key'; else if (k === v) c = 'bad'; }
        return `<label class="opt ${c}"><input type="radio" name="q-${n}" data-q="${n}" value="${esc(k)}" ${k === v ? 'checked' : ''} ${R ? 'disabled' : ''}><span class="letter">${esc(k)}</span><span class="otext">${inline(txt)}</span></label>`;
      }).join('')}</div></div>`;
  }).join('');
}

function multiHTML(g) {
  const S = session, R = S.result, nums = g._nums, K = S.test.answers || {};
  const sel = nums.map(n => S.answers[n]).filter(Boolean);
  const pool = nums.map(n => (variants(K[n])[0] || '').toUpperCase());
  const okCount = R ? nums.filter(n => R.perQ[n]).length : 0;
  return `<div class="q multi" id="q-${nums[0]}">${nums.slice(1).map(n => `<span id="q-${n}"></span>`).join('')}
    <div class="q-stem"><span class="qn">${nums.join('–')}</span><span>${inline(g.text)}</span></div>
    <div class="pick-hint">${R ? `${okCount} из ${nums.length} верно` : `Выберите ${nums.length}: <b class="pick-count">${sel.length}</b> / ${nums.length}`}</div>
    <div class="opts">${optEntries(g.options).map(([k, txt]) => {
      const chosen = sel.includes(k);
      let c = '';
      if (R) { if (pool.includes(k.toUpperCase())) c = chosen ? 'ok' : 'key'; else if (chosen) c = 'bad'; }
      return `<label class="opt ${c}"><input type="checkbox" data-multi="${nums.join(',')}" value="${esc(k)}" ${chosen ? 'checked' : ''} ${R ? 'disabled' : ''}><span class="letter">${esc(k)}</span><span class="otext">${inline(txt)}</span></label>`;
    }).join('')}</div></div>`;
}

function matchingHTML(g) {
  const S = session, R = S.result;
  return `<div class="match">${(g.questions || []).map(q => {
    const n = +q.n;
    const st = R ? (R.perQ[n] ? 'ok' : 'bad') : '';
    const v = S.answers[n] ?? '';
    return `<div class="match-row ${st}" id="q-${n}"><span class="qn">${n}</span><span class="m-text">${inline(q.text)}</span>
      <span class="m-ctl"><select class="gap-sel" data-q="${n}" ${R ? 'disabled' : ''} aria-label="Question ${n}"><option value=""></option>${optEntries(g.options).map(([k]) => `<option value="${esc(k)}" ${k === v ? 'selected' : ''}>${esc(k)}</option>`).join('')}</select>
      ${R && !R.perQ[n] ? `<span class="fix">${esc(keyShow(n))}</span>` : ''}</span></div>`;
  }).join('')}</div>`;
}

const sheetHTML = g => `<div class="sheet">${g._nums.map(n => gapControl(n, g)).join('')}</div>`;

function groupHTML(g) {
  const nums = g._nums;
  const range = !nums.length ? '' : nums.length > 1 ? `Questions ${Math.min(...nums)}–${Math.max(...nums)}` : `Question ${nums[0]}`;
  const bodies = { gap: notesHTML, table: tableHTML, mcq: mcqHTML, multi: multiHTML, matching: matchingHTML, sheet: sheetHTML };
  const body = bodies[g.type] ? bodies[g.type](g) : `<p class="muted">Неизвестный тип группы: ${esc(g.type)}</p>`;
  const showOpts = g.options && ['gap', 'table', 'matching'].includes(g.type);
  return `<div class="group">
    ${range || g.instructions ? `<div class="group-head">${range ? `<div class="qrange">${range}</div>` : ''}${g.instructions ? `<div class="instr">${inline(g.instructions)}</div>` : ''}</div>` : ''}
    ${g.title ? `<h3 class="g-title">${inline(g.title)}</h3>` : ''}
    ${showOpts ? optBox(g.options, g.optionsTitle) : ''}
    ${body}
  </div>`;
}

const paras = text => String(text).split('\n').filter(x => x.trim())
  .map(x => `<p>${inline(x).replace(/^([A-Z][A-Za-z .']{0,24}):/, '<strong>$1:</strong>')}</p>`).join('');

function renderParts() {
  const S = session, R = S.result;
  const wrap = $('#parts');
  wrap.classList.toggle('review', !!R);
  wrap.innerHTML = S.test.parts.map((p, i) => `
    <section class="part" data-part="${i}" ${i !== S.part ? 'hidden' : ''}>
      <div class="part-head">
        <div><h2>${esc(p.title || `Part ${i + 1}`)}</h2>${p.subtitle ? `<p class="muted">${esc(p.subtitle)}</p>` : ''}</div>
        ${p.audioStart != null ? `<button class="chip" data-from="${+p.audioStart}" title="Перемотать запись к началу этой части">${ICON.play}<span>Слушать с начала части</span></button>` : ''}
      </div>
      ${p.groups.map(groupHTML).join('')}
      ${R && p.transcript ? `<details class="transcript"><summary>Транскрипт</summary>${paras(p.transcript)}</details>` : ''}
    </section>`).join('');
}

function partCounts(i) {
  const S = session, qs = S.qs.filter(q => q.part === i);
  return { qs, done: qs.filter(q => filled(q.n)).length, ok: S.result ? qs.filter(q => S.result.perQ[q.n]).length : 0 };
}
const countLabel = (c, R) => R ? `${c.ok}/${c.qs.length} ✓` : `${c.done}/${c.qs.length}`;

function renderTabs() {
  const S = session;
  $('#tabs').innerHTML = S.test.parts.map((p, i) => {
    const c = partCounts(i);
    return `<button class="tab ${i === S.part ? 'active' : ''}" data-part="${i}"><span>${esc(p.title || `Part ${i + 1}`)}</span><small>${countLabel(c, S.result)}</small></button>`;
  }).join('');
  $('#tabs').onclick = e => { const b = e.target.closest('[data-part]'); if (b) showPart(+b.dataset.part); };
}

function renderNav() {
  const S = session, last = S.test.parts.length - 1;
  const parts = S.test.parts.map((p, i) => {
    const c = partCounts(i);
    if (i !== S.part) return `<button class="nav-collapsed" data-part="${i}">Part ${i + 1} <small>${countLabel(c, S.result)}</small></button>`;
    return `<div class="nav-part"><span class="nav-label">Part ${i + 1}</span>${c.qs.map(q => {
      const cls = S.result ? (S.result.perQ[q.n] ? 'ok' : 'bad') : (filled(q.n) ? 'filled' : '');
      return `<button class="nq ${cls}" data-n="${q.n}" aria-label="Вопрос ${q.n}">${q.n}</button>`;
    }).join('')}</div>`;
  }).join('');
  $('#qnav').innerHTML = `<button class="icon-btn" id="prevPart" ${S.part === 0 ? 'disabled' : ''} title="Предыдущая часть" aria-label="Предыдущая часть">‹</button>
    <div class="nav-scroll">${parts}</div>
    <button class="icon-btn" id="nextPart" ${S.part === last ? 'disabled' : ''} title="Следующая часть" aria-label="Следующая часть">›</button>`;
  $('#qnav').onclick = e => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.id === 'prevPart') showPart(S.part - 1);
    else if (t.id === 'nextPart') showPart(S.part + 1);
    else if (t.dataset.n) goTo(+t.dataset.n);
    else if (t.dataset.part) showPart(+t.dataset.part);
  };
}

function updateProgress() {
  const S = session;
  if (S.result) return;
  $$('#qnav .nq').forEach(b => b.classList.toggle('filled', filled(+b.dataset.n)));
  $$('#qnav .nav-collapsed').forEach(b => { b.querySelector('small').textContent = countLabel(partCounts(+b.dataset.part)); });
  $$('#tabs .tab').forEach(b => { b.querySelector('small').textContent = countLabel(partCounts(+b.dataset.part)); });
}

function showPart(i, scroll = true) {
  const S = session;
  if (i < 0 || i >= S.test.parts.length) return;
  S.part = i;
  $$('.part').forEach(el => { el.hidden = +el.dataset.part !== i; });
  renderTabs();
  renderNav();
  if (scroll) window.scrollTo({ top: 0, behavior: 'smooth' });
}

function goTo(n) {
  const S = session, q = S.qs.find(x => x.n === n);
  if (!q) return;
  if (q.part !== S.part) showPart(q.part, false);
  const el = document.getElementById('q-' + n);
  if (!el) return;
  el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  const target = el.closest('.gap-wrap, .q, .match-row') || el;
  target.classList.remove('flash'); void target.offsetWidth; target.classList.add('flash');
  if (!S.result) {
    const ctl = target.querySelector('input:not([disabled]), select:not([disabled])');
    if (ctl) setTimeout(() => ctl.focus({ preventScroll: true }), 250);
  }
}

/* ---------- input handling ---------- */
function saveAnswers() { if (!session.result) LS.set(ansKey(session.id), session.answers); }
function setAns(n, v) { session.answers[n] = v; saveAnswers(); updateProgress(); }

function bindPaper() {
  const p = $('#paper');
  p.addEventListener('input', e => {
    const t = e.target;
    if (t.matches('input.gap')) {
      setAns(t.dataset.q, t.value);
      t.style.setProperty('--w', Math.max(9, t.value.length + 2) + 'ch');
    }
  });
  p.addEventListener('change', e => {
    const t = e.target;
    if (t.matches('select[data-q]') || (t.type === 'radio' && t.dataset.q)) setAns(t.dataset.q, t.value);
    else if (t.dataset.multi) {
      const nums = t.dataset.multi.split(',').map(Number);
      const box = t.closest('.q');
      let checked = $$('input[type=checkbox]:checked', box);
      if (checked.length > nums.length) {
        t.checked = false;
        checked = checked.filter(x => x !== t);
        toast(`Можно выбрать только ${nums.length}`);
      }
      const letters = checked.map(x => x.value).sort();
      nums.forEach((n, i) => { session.answers[n] = letters[i] || ''; });
      saveAnswers();
      updateProgress();
      const pc = $('.pick-count', box); if (pc) pc.textContent = letters.length;
    }
  });
  p.addEventListener('keydown', e => {
    if (e.key === 'Enter' && e.target.matches('input.gap')) {
      e.preventDefault();
      const all = $$('.part:not([hidden]) input.gap:not([disabled]), .part:not([hidden]) select.gap-sel:not([disabled])');
      const next = all[all.indexOf(e.target) + 1];
      if (next) next.focus();
    }
  });
  p.addEventListener('click', e => { const b = e.target.closest('[data-from]'); if (b) playFrom(+b.dataset.from); });
}

function onKey(e) {
  if (!session || $('.modal-back')) return;
  if (e.target.closest?.('input, select, textarea, button, label, a, [contenteditable]')) return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === ' ') { e.preventDefault(); togglePlay(); }
  else if (e.key === 'ArrowLeft') { e.preventDefault(); seekBy(-5); }
  else if (e.key === 'ArrowRight') { e.preventDefault(); seekBy(5); }
}

/* ---------- scoring ---------- */
function score(S) {
  const K = S.test.answers || {}, perQ = {}, inSet = new Set(S.sets.flat());
  for (const q of S.qs) {
    if (inSet.has(q.n)) continue;
    const user = norm(S.answers[q.n]);
    perQ[q.n] = !!user && variants(K[q.n]).includes(user);
  }
  for (const set of S.sets) {           // "choose TWO" — any order, one mark per correct letter
    const pool = set.map(n => variants(K[n])[0]).filter(Boolean);
    const used = new Set();
    for (const n of set) {
      const v = norm(S.answers[n]);
      const ok = !!v && pool.includes(v) && !used.has(v);
      if (ok) used.add(v);
      perQ[n] = ok;
    }
  }
  const total = S.qs.length;
  return {
    perQ, total,
    score: S.qs.filter(q => perQ[q.n]).length,
    perPart: S.test.parts.map((p, i) => { const qs = S.qs.filter(q => q.part === i); return { ok: qs.filter(q => perQ[q.n]).length, total: qs.length }; }),
  };
}

async function confirmSubmit() {
  const S = session;
  if (!S.started) { toast('Сначала начните тест'); return; }
  const left = S.qs.length - answeredCount();
  const ok = await modal({
    title: 'Завершить и проверить?',
    body: left ? `<p>Без ответа: <b>${left}</b> из ${S.qs.length}.</p><p class="muted">Пустые ответы засчитываются как неверные.</p>` : '<p>Все ответы заполнены.</p>',
    actions: [{ label: 'Вернуться', value: false, cls: 'ghost', cancel: true }, { label: 'Проверить', value: true, cls: 'primary' }],
  });
  if (ok && session === S && !S.result) doSubmit(false);
}

function doSubmit(auto) {
  const S = session;
  if (S.result) return;
  S.result = score(S);
  S.timers.forEach(clearInterval);
  S.timers = [];
  if (S.mode === 'exam') S.audio.pause();
  $('#player').classList.remove('locked');
  $('.test').classList.remove('exam');

  const R = S.result;
  const hist = LS.get('ielts:history', []);
  hist.push({ id: S.id, title: S.test.title, score: R.score, total: R.total, mode: S.mode, time: S.elapsed, date: Date.now() });
  LS.set('ielts:history', hist.slice(-300));
  LS.del(ansKey(S.id));

  $('#submitBtn').textContent = 'Пройти заново';
  const tm = $('#timer'); tm.classList.remove('warn'); tm.textContent = fmt(S.elapsed);
  renderResult();
  renderParts();
  renderTabs();
  renderNav();
  window.scrollTo({ top: 0, behavior: 'smooth' });
  if (auto) toast('Время вышло — ответы проверены', 4500);
}

function renderResult() {
  const S = session, R = S.result, b = bandFor(R.score, R.total);
  const hasTr = S.test.parts.some(p => p.transcript);
  $('#result').innerHTML = `<section class="result" aria-live="polite">
    <div class="r-main">
      <div class="r-stat"><div class="r-big">${R.score}<span> / ${R.total}</span></div><div class="r-label">правильных ответов</div></div>
      <div class="r-stat band"><div class="r-big">${b.approx ? '≈' : ''}${b.band.toFixed(1)}</div><div class="r-label">Band score${b.approx ? ' (пересчёт на 40)' : ''}</div></div>
      <div class="r-stat"><div class="r-big sm">${fmt(S.elapsed)}</div><div class="r-label">${S.mode === 'exam' ? 'режим экзамена' : 'тренировка'}</div></div>
    </div>
    <div class="r-parts">${R.perPart.map((p, i) => `<div><div class="r-part-top"><span>${esc(S.test.parts[i].title || 'Part ' + (i + 1))}</span><b>${p.ok}/${p.total}</b></div><div class="bar"><i style="width:${p.total ? p.ok / p.total * 100 : 0}%"></i></div></div>`).join('')}</div>
    <p class="r-hint">Ниже разбор: <span class="lg ok">верно</span> <span class="lg bad">ошибка</span> <span class="lg key">правильный вариант</span>. Запись теперь можно перематывать${hasTr ? ', а в конце каждой части открыть транскрипт' : ''}.</p>
  </section>`;
}

async function retry() {
  const ok = await modal({
    title: 'Пройти заново?',
    body: '<p>Ответы очистятся. Результат этой попытки останется в истории.</p>',
    actions: [{ label: 'Отмена', value: false, cls: 'ghost', cancel: true }, { label: 'Заново', value: true, cls: 'primary' }],
  });
  if (!ok || !session) return;
  const id = session.id;
  LS.del(ansKey(id));
  cleanup();
  openTest(id);
}

/* ---------- go ---------- */
route();

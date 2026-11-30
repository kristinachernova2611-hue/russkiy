/* Библиотека тренажёров «Сжатое изложение ОГЭ» — общий движок.
   Каждый тренажёр — отдельная страница, которая задаёт window.TRAINER (данные)
   и подключает этот файл. Ответы хранятся только в localStorage браузера ученика.
   Учительских материалов (методичек, полных образцов) здесь нет и быть не должно. */
(function () {
'use strict';
var TR = window.TRAINER;
if (!TR) return;

/* ---------- утилиты ---------- */
function $(s, el) { return (el || document).querySelector(s); }
function $$(s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function strip(h) { var d = document.createElement('div'); d.innerHTML = h; return (d.textContent || '').replace(/\s+/g, ' ').trim(); }
function fmt(s) { s = Math.max(0, Math.round(s)); var h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return (h ? h + ':' + (m < 10 ? '0' : '') : '') + m + ':' + (x < 10 ? '0' : '') + x; }
function pad(n) { return (n < 10 ? '0' : '') + n; }
function dateStr(t) { var d = new Date(t || Date.now()); return pad(d.getDate()) + '.' + pad(d.getMonth() + 1) + '.' + d.getFullYear(); }
function timeStr(t) { var d = new Date(t || Date.now()); return pad(d.getHours()) + ':' + pad(d.getMinutes()); }
function now() { return Date.now(); }
/* Подсчёт слов по правилу ФИПИ: любая последовательность букв без пробела — слово
   («всё-таки» — одно слово); цифры и знаки не считаются; инициалы с фамилией — одно слово. */
function words(t) {
  var toks = String(t || '').replace(/[–—]/g, ' ').split(/\s+/), n = 0;
  for (var i = 0; i < toks.length; i++) {
    var w = toks[i];
    if (!/[A-Za-zА-Яа-яЁё]/.test(w)) continue;
    if (/^([А-ЯЁA-Z]\.){1,3}$/.test(w.replace(/[«»"(),;:!?]/g, ''))) continue; // инициалы
    n++;
  }
  return n;
}
function wordForm(n, a, b, c) { var m = n % 100, k = n % 10; if (m > 10 && m < 20) return c; if (k === 1) return a; if (k > 1 && k < 5) return b; return c; }
function wcLabel(n) { return n + ' ' + wordForm(n, 'слово', 'слова', 'слов'); }

var KEY = 'oge-izl:' + TR.id + ':v1';
function load() { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; } }
var storageOK = true;
function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { if (storageOK) { storageOK = false; toast('Браузер не даёт сохранять прогресс — не закрывай страницу до конца работы'); } } }
function fresh() { return { v: 1, name: '', mode: 'learn', variant: null, started: false, cur: 0, max: 0, ans: {}, done: {}, clock: null, notes: '', listens: {}, finished: false, handwritten: false, warned: {} }; }
var S = load() || fresh();

function toast(t) { var el = $('#toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toast._t); toast._t = setTimeout(function () { el.classList.remove('show'); }, 3200); }
var actx = null;
function beep(f, d) { try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); var o = actx.createOscillator(), g = actx.createGain(); o.frequency.value = f || 880; g.gain.value = 0.07; o.connect(g); g.connect(actx.destination); o.start(); o.stop(actx.currentTime + (d || 0.18)); } catch (e) {} }

/* ---------- этапы ---------- */
var STAGES = [{ type: 'start', id: 'start', title: 'Начало' }].concat(TR.stages).concat([{ type: 'final', id: 'final', title: 'Итог и отправка' }]);
function stageAt(i) { return STAGES[i]; }
function variant() { return TR.variants ? TR.variants[S.variant || TR.defaultVariant] : null; }
function srcInfo() { var v = variant(); return v ? v.source : TR.source; }
function audioInfo() { var v = variant(); return v ? v.audio : TR.audio; }

/* ---------- часы (общее время работы) ----------
   Учебный режим: можно ставить на паузу; время, пока страница закрыта, не считается.
   Экзаменационный режим: паузы нет, время идёт по реальным часам. */
function clockNew() { return { startedAt: now(), elapsed: 0, lastTick: now(), paused: false }; }
function clockGet(c) { if (!c) return 0; if (S.mode === 'exam') return (now() - c.startedAt) / 1000; return c.elapsed + (c.paused ? 0 : (now() - c.lastTick) / 1000); }
function clockCommit(c) { if (!c || S.mode === 'exam') return; c.elapsed = clockGet(c); c.lastTick = now(); }
function clockPause(c, p) { if (!c || S.mode === 'exam') return; clockCommit(c); c.paused = p; }
function clockWake(c) { if (c && S.mode !== 'exam') c.lastTick = now(); }

var LIMIT = (TR.minutes || 40) * 60;
function renderPill() {
  var p = $('#tpill');
  if (!S.started || S.finished) { p.classList.add('hidden'); return; }
  p.classList.remove('hidden');
  var left = LIMIT - clockGet(S.clock);
  var paused = S.mode !== 'exam' && S.clock && S.clock.paused;
  $('#tval').textContent = (left >= 0 ? fmt(left) : '+' + fmt(-left)) + (paused ? ' ⏸' : '');
  p.className = 'tpill' + (left < 0 ? ' over' : (left <= 300 ? ' warn' : ''));
  p.title = S.mode === 'exam' ? 'Экзаменационный режим: таймер без паузы' : 'Учебный режим: таймер можно остановить';
  var b = $('#tbtn');
  if (S.mode === 'exam') { b.classList.add('hidden'); } else { b.classList.remove('hidden'); b.textContent = paused ? '▶' : '❚❚'; b.setAttribute('aria-label', paused ? 'Продолжить таймер' : 'Пауза'); }
  if (!paused) {
    [5, 1].forEach(function (m) {
      if (left <= m * 60 && left > m * 60 - 30 && !S.warned['w' + m]) { S.warned['w' + m] = 1; save(); beep(660, 0.25); toast('Осталось ' + m + ' ' + wordForm(m, 'минута', 'минуты', 'минут') + ' рекомендуемого времени'); }
    });
    if (left <= 0 && !S.warned.w0) { S.warned.w0 = 1; save(); beep(520, 0.4); toast(S.mode === 'exam' ? 'Время вышло. Заверши работу — превышение будет указано в отчёте.' : 'Рекомендуемое время вышло. Можно спокойно закончить.'); }
  }
}
setInterval(function () { renderPill(); tickers.forEach(function (f) { try { f(); } catch (e) {} }); }, 500);
setInterval(function () { if (S.started && !S.finished) { clockCommit(S.clock); save(); } }, 5000);
var tickers = [];

/* ---------- аудио ---------- */
var AU = { el: null, end: null, onEnd: null, onTick: null, playing: false };
function audioEl() {
  var a = audioInfo();
  if (!a || !a.src) return null;
  if (!AU.el) {
    AU.el = new Audio(); AU.el.preload = 'metadata'; AU.el.src = a.src;
    AU.el.addEventListener('timeupdate', audioTick);
    AU.el.addEventListener('ended', function () { audioStop(true); });
    AU.el.addEventListener('error', function () { AU.playing = false; if (AU.onTick) AU.onTick(); toast('Аудио не загрузилось. Проверь интернет и нажми ещё раз.'); });
  }
  return AU.el;
}
function audioTick() {
  var a = AU.el; if (!a) return;
  /* если браузер не смог сразу перемотать к началу фрагмента — не даём звучать «чужому» месту */
  if (AU.playing && AU.start > 0.5 && a.currentTime < AU.start - 0.6) { a.muted = true; try { a.currentTime = AU.start; } catch (e) {} return; }
  if (a.muted) a.muted = false;
  if (AU.playing && AU.end != null && a.currentTime >= AU.end) { audioStop(true); return; }
  if (AU.onTick) AU.onTick();
}
setInterval(function () { if (AU.playing) audioTick(); }, 120);
function audioPlay(start, end, onTick, onEnd) {
  var a = audioEl(); if (!a) return false;
  audioStop(false);
  AU.end = end; AU.start = start || 0; AU.onTick = onTick; AU.onEnd = onEnd; AU.playing = true;
  function go() { try { a.currentTime = start; } catch (e) {} var p = a.play(); if (p && p.catch) p.catch(function () { AU.playing = false; if (AU.onTick) AU.onTick(); toast('Нажми ▶ ещё раз, чтобы включить звук'); }); }
  if (a.readyState >= 1) go(); else { a.addEventListener('loadedmetadata', function h() { a.removeEventListener('loadedmetadata', h); go(); }); a.load(); var p = a.play(); if (p && p.catch) p.catch(function () {}); }
  return true;
}
function audioPause() { if (AU.el) { AU.el.pause(); } AU.playing = false; if (AU.onTick) AU.onTick(); }
function audioStop(finished) {
  var cb = AU.onEnd, wasPlaying = AU.playing;
  if (AU.el) { try { AU.el.pause(); } catch (e) {} }
  AU.playing = false; AU.end = null; AU.onEnd = null;
  if (AU.onTick) AU.onTick();
  AU.onTick = null;
  if (finished && wasPlaying && cb) cb();
}

/* Плеер короткого фрагмента (повтор разрешён; в экзаменационном режиме — ограничение) */
function clipHtml(st) {
  var c = st.clip; if (!c) return '';
  return '<div class="player" id="pl_' + st.id + '"><button type="button" class="pbtn" id="pb_' + st.id + '" aria-label="Слушать фрагмент">▶</button><div class="pinfo"><b>' + esc(c.label || 'Фрагмент аудиозаписи') + '</b><div class="bar"><i id="pbar_' + st.id + '"></i></div><div class="pc"><span id="pcur_' + st.id + '">0:00 / ' + fmt(c.e - c.s) + '</span><span id="pcnt_' + st.id + '"></span></div></div></div>' +
    '<div class="src">Официальная аудиозапись ФИПИ (демоверсия ОГЭ 2017–2018), фрагмент ' + fmt(c.s) + '–' + fmt(c.e) + '.</div>';
}
function clipMax(st) { return S.mode === 'exam' ? (st.clip.maxExam || 2) : 0; }
function wireClip(st) {
  var c = st.clip; if (!c) return;
  var btn = $('#pb_' + st.id); if (!btn) return;
  function cnt() { return (S.listens[st.id] || 0); }
  function paint() {
    var a = AU.el, mine = AU.playing && AU.cur === st.id;
    var t = mine && a ? Math.max(0, a.currentTime - c.s) : 0;
    var bar = $('#pbar_' + st.id); if (!bar) return;
    bar.style.width = Math.min(100, t / (c.e - c.s) * 100) + '%';
    $('#pcur_' + st.id).textContent = fmt(t) + ' / ' + fmt(c.e - c.s);
    var mx = clipMax(st);
    $('#pcnt_' + st.id).textContent = 'прослушано: ' + cnt() + (mx ? ' из ' + mx : '');
    btn.textContent = mine ? '■' : '▶';
    btn.disabled = !mine && mx && cnt() >= mx;
  }
  btn.onclick = function () {
    if (AU.playing && AU.cur === st.id) { audioStop(false); paint(); return; }
    var mx = clipMax(st); if (mx && cnt() >= mx) { toast('В экзаменационном режиме фрагмент можно прослушать ' + mx + ' раза'); return; }
    S.listens[st.id] = cnt() + 1; save();
    AU.cur = st.id;
    audioPlay(c.s, c.e, paint, function () { AU.cur = null; paint(); });
    paint();
  };
  paint();
}

/* ---------- каркас страницы ---------- */
var view, sticky;
function frame() {
  document.title = 'Тренажёр ' + TR.num + ' · ' + TR.title + ' — сжатое изложение ОГЭ';
  document.documentElement.style.setProperty('--acc', 'var(--' + (TR.accent || 'lime') + ')');
  var app = $('#app');
  app.innerHTML = '<header class="top"><div class="logo"><b>' + TR.num + '</b><span><i class="l1">Сжатое изложение ОГЭ<br></i>' + esc(TR.short || TR.title) + '</span></div>' +
    '<div class="row" style="gap:8px;flex-wrap:nowrap"><div class="tpill hidden" id="tpill"><span id="tval">0:00</span><button type="button" id="tbtn">❚❚</button></div>' +
    '<button type="button" class="btn sec small" id="menuBtn" aria-label="Этапы работы">☰</button></div></header>' +
    '<main id="view" aria-live="polite"></main>' +
    '<div class="foot">Тренажёр ' + TR.num + ' из библиотеки «Сжатое изложение ОГЭ». Ответы сохраняются только в этом браузере.</div>';
  view = $('#view');
  $('#tbtn').onclick = function () { if (!S.clock) return; clockPause(S.clock, !S.clock.paused); save(); renderPill(); toast(S.clock.paused ? 'Таймер на паузе' : 'Таймер идёт'); };
  $('#menuBtn').onclick = openMenu;
}
function setSticky(btns) {
  var s = $('#sticky'), i = $('#stickyIn'); i.innerHTML = '';
  if (!btns || !btns.length) { s.classList.add('hidden'); return; }
  s.classList.remove('hidden');
  btns.forEach(function (b) { var e = document.createElement('button'); e.type = 'button'; e.className = 'btn ' + (b.cls || 'main'); e.innerHTML = b.html; e.onclick = b.on; if (b.id) e.id = b.id; if (b.disabled) e.disabled = true; i.appendChild(e); });
}
function stepsBar() {
  var h = '<div class="steps" aria-hidden="true">';
  for (var i = 1; i < STAGES.length; i++) h += '<i class="' + (S.done[STAGES[i].id] ? 'done' : (i === S.cur ? 'on' : '')) + '"></i>';
  return h + '</div>';
}
function stageTitle(i) { var st = stageAt(i); return st.title || ''; }
function openMenu() {
  var h = '<div class="card"><div class="row" style="justify-content:space-between;align-items:center"><h2>Этапы работы</h2><button type="button" class="btn sec small" id="mClose">✕</button></div><ul class="stagelist">';
  for (var i = 0; i < STAGES.length; i++) {
    var st = STAGES[i], can = S.started ? i <= S.max : i === 0;
    h += '<li><button type="button" data-i="' + i + '" class="' + (S.done[st.id] ? 'done' : '') + (i === S.cur ? ' cur' : '') + '"' + (can ? '' : ' disabled') + '><span class="dotn">' + (S.done[st.id] ? '✓' : i) + '</span><span>' + esc(stageTitle(i)) + '</span></button></li>';
  }
  h += '</ul></div><div class="card alt"><h3>Начать заново</h3><p class="small muted">Все ответы этого тренажёра в этом браузере будут удалены.</p><button type="button" class="btn sec" id="mReset">Сбросить прогресс</button></div>';
  var m = document.createElement('div'); m.className = 'reader'; m.id = 'menu'; m.innerHTML = '<div class="in">' + h + '</div>';
  document.body.appendChild(m);
  $('#mClose').onclick = function () { m.remove(); };
  $$('.stagelist button', m).forEach(function (b) { b.onclick = function () { if (b.disabled) return; m.remove(); go(+b.getAttribute('data-i')); }; });
  $('#mReset').onclick = function () {
    if (!confirm('Удалить все ответы этого тренажёра и начать заново?')) return;
    if (!confirm('Точно? Восстановить ответы будет нельзя.')) return;
    audioStop(false); try { localStorage.removeItem(KEY); } catch (e) {} S = fresh(); m.remove(); go(0); toast('Прогресс сброшен');
  };
}

/* ---------- навигация ---------- */
function go(i) {
  if (AU.playing) audioStop(false);
  tickers = [];
  S.cur = Math.max(0, Math.min(STAGES.length - 1, i));
  if (S.cur > S.max) S.max = S.cur;
  save();
  var st = stageAt(S.cur);
  var r = (RENDER[st.type] || RENDER.info)(st);
  view.innerHTML = (S.cur > 0 ? stepsBar() : '') + r.html;
  window.scrollTo(0, 0);
  if (r.wire) r.wire();
  renderPill();
}
function next() { var st = stageAt(S.cur); S.done[st.id] = true; save(); go(S.cur + 1); }
function back() { if (S.cur > 0) go(S.cur - 1); }
function navButtons(mainBtn, opts) {
  opts = opts || {};
  var b = [];
  if (S.cur > 1 && !opts.noBack) b.push({ html: '←', cls: 'sec', on: back });
  b.push(mainBtn);
  setSticky(b);
}
function head(st) {
  return (st.kicker ? '<div class="kicker">' + esc(st.kicker) + '</div>' : '') + '<h1>' + esc(st.title) + '</h1>';
}

/* ---------- рендеры этапов ---------- */
var RENDER = {};

RENDER.start = function () {
  var src = srcInfo();
  var h = '<div class="kicker">Тренажёр ' + TR.num + ' · ' + esc(TR.level) + '</div><h1>' + esc(TR.title) + '</h1>' +
    '<p class="muted">' + TR.goal + '</p>' +
    '<div class="card"><h3>Инструкция</h3>' + TR.intro + '</div>';
  if (TR.variants) {
    h += '<div class="card alt"><h3>Вариант текста</h3><p class="small muted">Выбери вариант, который назвал преподаватель.</p><div class="modes" id="vars">';
    Object.keys(TR.variants).forEach(function (k) { var v = TR.variants[k]; h += '<button type="button" class="mode' + ((S.variant || TR.defaultVariant) === k ? ' sel' : '') + '" data-v="' + k + '"' + (S.started ? ' disabled' : '') + '><b>' + esc(v.label) + '</b><span class="small muted">' + v.desc + '</span></button>'; });
    h += '</div></div>';
  } else if (src) {
    h += '<div class="card alt small"><b>Текст:</b> ' + src.html + '</div>';
  }
  h += '<div class="card"><label class="fld" for="nm">Твоё имя и фамилия</label><input type="text" id="nm" maxlength="60" autocomplete="name" value="' + esc(S.name) + '" placeholder="Например: Анна Петрова">' +
    '<h3 style="margin-top:16px">Режим</h3><div class="modes" style="margin-top:8px" id="modes">' +
    '<button type="button" class="mode' + (S.mode === 'learn' ? ' sel' : '') + '" data-m="learn"' + (S.started ? ' disabled' : '') + '><b>Учебный</b><span class="small muted">Таймер можно остановить и продолжить. Работай в комфортном темпе.</span></button>' +
    '<button type="button" class="mode' + (S.mode === 'exam' ? ' sel' : '') + '" data-m="exam"' + (S.started ? ' disabled' : '') + '><b>Экзаменационный</b><span class="small muted">Таймер без паузы' + (TR.examNote ? ', ' + TR.examNote : '') + '. Предупреждение за 5 и за 1 минуту.</span></button></div>' +
    '<p class="small muted" style="margin-bottom:0">Рекомендуемое время: <b>' + TR.minutes + ' мин</b>.' + (S.started ? ' Режим уже выбран — сменить его можно только через «☰ → Сбросить прогресс».' : '') + '</p></div>';
  if (TR.needsAudio !== false && (audioInfo() || TR.variants)) h += '<div class="note small">🎧 Понадобится звук: надень наушники или включи динамик. Проверь, что интернет работает — аудио загружается со страницы.</div>';
  return { html: h, wire: function () {
    $('#nm').oninput = function () { S.name = this.value.trim(); save(); };
    if (!S.started) {
      $$('#modes .mode').forEach(function (b) { b.onclick = function () { S.mode = b.getAttribute('data-m'); save(); $$('#modes .mode').forEach(function (x) { x.classList.toggle('sel', x === b); }); }; });
      $$('#vars .mode').forEach(function (b) { b.onclick = function () { S.variant = b.getAttribute('data-v'); if (AU.el) { AU.el.pause(); AU.el = null; } save(); $$('#vars .mode').forEach(function (x) { x.classList.toggle('sel', x === b); }); }; });
    }
    setSticky([{ html: S.started ? 'Продолжить работу →' : 'Начать работу →', on: function () {
      S.name = ($('#nm').value || '').trim();
      if (!S.name) { toast('Напиши своё имя — оно попадёт в отчёт для преподавателя'); $('#nm').focus(); return; }
      if (!S.started) { if (TR.variants && !S.variant) S.variant = TR.defaultVariant; S.started = true; S.clock = clockNew(); S.startedAt = now(); beep(880, 0.06); }
      S.done.start = true; save(); go(Math.max(1, S.cur === 0 ? (S.max || 1) : S.cur));
    } }]);
  } };
};

RENDER.info = function (st) {
  var h = head(st) + (st.html || '');
  return { html: h, wire: function () { navButtons({ html: (st.btn || 'Дальше') + ' →', on: next }); } };
};

/* --- выбор ответа --- */
RENDER.choice = function (st) {
  var a = S.ans[st.id], answered = a && a.sel != null;
  var corr = [].concat(st.correct);
  var h = head(st) + '<div class="card">' + (st.task ? '<div>' + st.task + '</div>' : '') + clipHtml(st) + (st.text ? '<div class="frag" style="margin-top:10px">' + st.text + '</div>' : '');
  h += '<div class="opts" id="opts">';
  st.options.forEach(function (o, i) {
    var cls = ''; if (answered) { if (corr.indexOf(i) >= 0) cls = ' right'; else if (a.sel === i) cls = ' wrong'; } else if (a && a.pick === i) cls = ' sel';
    h += '<button type="button" class="opt' + cls + '" data-i="' + i + '"' + (answered ? ' disabled' : '') + '><span class="l">' + 'АБВГДЕ'[i] + '</span><span>' + o + '</span></button>';
  });
  h += '</div>';
  if (answered) {
    h += '<div class="reveal"><h3>' + (corr.indexOf(a.sel) >= 0 ? 'Твой выбор совпал с ориентиром ✓' : 'Ориентир — вариант ' + corr.map(function (i) { return 'АБВГДЕ'[i]; }).join(', ')) + '</h3>' + st.explain + (st.textAfter ? '<div class="sample"><span class="t">Текст фрагмента</span>' + st.textAfter + '</div>' : '') + '</div>';
  }
  h += '</div>';
  return { html: h, wire: function () {
    wireClip(st);
    if (!answered) {
      $$('#opts .opt').forEach(function (b) { b.onclick = function () { var i = +b.getAttribute('data-i'); S.ans[st.id] = { pick: i }; save(); $$('#opts .opt').forEach(function (x) { x.classList.toggle('sel', x === b); }); $('#saveBtn').disabled = false; }; });
      navButtons({ id: 'saveBtn', html: 'Ответить', disabled: !(a && a.pick != null), on: function () {
        var x = S.ans[st.id]; if (!x || x.pick == null) { toast('Сначала выбери вариант'); return; }
        if (st.clip && !(S.listens[st.id] > 0) && !confirm('Ты ещё не прослушал(а) фрагмент. Ответить без прослушивания?')) return;
        x.sel = x.pick; x.at = now(); S.done[st.id] = true; save(); go(S.cur);
      } });
    } else navButtons({ html: 'Дальше →', on: next });
  } };
};

/* --- разметка частей текста --- */
RENDER.mark = function (st) {
  var a = S.ans[st.id] || { on: [] }, sub = !!a.sub;
  var keep = st.mode === 'keep';
  var h = head(st) + '<div class="card">' + (st.task ? '<div>' + st.task + '</div>' : '') + clipHtml(st);
  h += '<div class="units' + (keep ? ' keepmode' : '') + '" id="units" style="margin-top:10px">';
  st.units.forEach(function (u, i) {
    if (u.br) { h += '<br><br>'; return; }
    var r = sub ? ' r-' + (u.r || 'main') : '';
    h += '<span role="button" tabindex="' + (sub ? '-1' : '0') + '" aria-pressed="' + (a.on.indexOf(i) >= 0) + '" class="unit' + (a.on.indexOf(i) >= 0 ? ' on' : '') + r + (sub ? ' dis' : '') + '" data-i="' + i + '">' + u.t + '</span> ';
  });
  h += '</div>';
  h += '<div class="legend">' + (keep ? '<span>Нажми на часть — она подсветится как <b style="color:var(--lime)">главная</b>. Нажми ещё раз — снимешь выделение.</span>' : '<span>Нажми на часть — она будет <b style="color:var(--pink)">зачёркнута</b> как лишняя. Нажми ещё раз — вернёшь.</span>') + '</div>';
  if (sub) {
    h += '<div class="reveal"><h3>Сравни с ориентиром</h3><div class="legend" style="margin:0 0 8px"><span><i style="background:var(--lime)"></i>главное — сохранить</span><span><i style="background:var(--pink)"></i>второстепенное — можно убрать</span><span><i style="background:var(--orange)"></i>по ситуации: можно сократить или сохранить</span></div>' + st.explain + (st.samples ? samplesHtml(st.samples) : '') + '</div>';
  }
  h += '</div>';
  return { html: h, wire: function () {
    wireClip(st);
    if (!sub) {
      $$('#units .unit').forEach(function (b) { b.onclick = function () { var i = +b.getAttribute('data-i'), k = a.on.indexOf(i); if (k >= 0) a.on.splice(k, 1); else a.on.push(i); b.classList.toggle('on'); b.setAttribute('aria-pressed', b.classList.contains('on')); S.ans[st.id] = a; save(); }; b.onkeydown = function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); b.onclick(); } }; });
      navButtons({ html: 'Готово — сравнить', on: function () {
        if (!a.on.length && !confirm('Ты ничего не отметил(а). Сравнить с ориентиром всё равно?')) return;
        a.sub = true; a.at = now(); S.ans[st.id] = a; S.done[st.id] = true; save(); go(S.cur);
      } });
    } else navButtons({ html: 'Дальше →', on: next });
  } };
};

function samplesHtml(list) {
  return list.map(function (s) { return '<div class="sample"><span class="t">' + esc(s.t || 'Возможный вариант') + '</span>' + s.h + '</div>'; }).join('');
}

/* --- письменный ответ (одно или несколько полей) --- */
RENDER.write = function (st) {
  var a = S.ans[st.id] || { v: {} }, saved = !!a.saved;
  var h = head(st) + '<div class="card">' + (st.task ? '<div>' + st.task + '</div>' : '') + clipHtml(st) + (st.text ? '<div class="frag" style="margin-top:10px">' + st.text + '</div>' : '');
  st.fields.forEach(function (f) {
    var val = a.v[f.id] != null ? a.v[f.id] : '';
    h += '<label class="fld" for="f_' + f.id + '">' + f.label + '</label>' + (f.src ? '<div class="frag" style="margin-bottom:8px;font-size:16px">' + f.src + '</div>' : '') +
      '<textarea id="f_' + f.id + '" rows="' + (f.rows || 3) + '" placeholder="' + esc(f.ph || 'Твой ответ') + '">' + esc(val) + '</textarea>' +
      '<div class="wc"><span id="wc_' + f.id + '"></span>' + (f.target ? '<span>' + esc(f.target) + '</span>' : '') + '</div>';
  });
  if (st.prefill && !saved) h += '<button type="button" class="btn sec small" id="prefill" style="margin-top:8px">' + esc(st.prefill.label) + '</button>';
  if (saved) {
    h += '<div class="reveal"><h3>' + (st.revealTitle || 'Сравни со своим ответом') + '</h3>' + (st.explain || '') + (st.samples ? samplesHtml(st.samples) : '') + (st.textAfter ? '<div class="sample"><span class="t">Текст фрагмента</span>' + st.textAfter + '</div>' : '') +
      '<p class="small muted" style="margin-bottom:0">Это ориентиры, а не единственно верные ответы. Можешь доработать свой ответ — преподаватель увидит и первую, и исправленную версию.</p></div>';
  }
  h += '</div>';
  return { html: h, wire: function () {
    wireClip(st);
    st.fields.forEach(function (f) {
      var ta = $('#f_' + f.id);
      function upd() { var n = words(ta.value); $('#wc_' + f.id).innerHTML = '<b>' + wcLabel(n) + '</b>'; }
      ta.oninput = function () { a.v[f.id] = ta.value; S.ans[st.id] = a; save(); upd(); };
      upd();
    });
    if (st.prefill && !saved) $('#prefill').onclick = function () {
      var t = st.prefill.from.map(function (p) { var x = S.ans[p[0]]; return x && x.v ? (x.v[p[1]] || '').trim() : ''; }).filter(Boolean).join('\n');
      if (!t) { toast('Сначала выполни предыдущие задания'); return; }
      var f0 = st.fields[0], ta = $('#f_' + f0.id);
      if (ta.value.trim() && !confirm('Заменить то, что уже написано в поле?')) return;
      ta.value = t; ta.oninput();
    };
    if (!saved) {
      navButtons({ html: st.saveLabel || 'Сохранить ответ', on: function () {
        var empty = st.fields.filter(function (f) { return !(a.v[f.id] || '').trim(); });
        if (empty.length === st.fields.length) { toast('Напиши ответ, прежде чем сохранять'); return; }
        if (empty.length && !confirm('Не все поля заполнены. Сохранить так?')) return;
        if (st.clip && !(S.listens[st.id] > 0) && !confirm('Ты ещё не прослушал(а) фрагмент. Сохранить без прослушивания?')) return;
        a.first = JSON.parse(JSON.stringify(a.v)); a.saved = true; a.at = now(); S.ans[st.id] = a; S.done[st.id] = true; save(); go(S.cur);
      } });
    } else navButtons({ html: 'Дальше →', on: next });
  } };
};

/* --- прослушивание полного текста (тренажёр 7) --- */
RENDER.listen = function (st) {
  var v = variant(), au = v.audio, L = S.listens[st.id] || (S.listens[st.id] = { state: 'new', pos: 0, extra: 0 });
  var exam = S.mode === 'exam', reader = !au;
  var prevDone = st.n === 1 || (S.listens[st.prev] && S.listens[st.prev].state === 'done');
  var h = head(st) + phases(st.phase) + '<div class="card">';
  if (!prevDone) h += '<div class="warnbox">Сначала выполни предыдущий этап.</div>';
  else if (!reader) {
    h += '<p>' + (st.n === 1 ? 'Сейчас прозвучит текст. Сначала диктор читает задание, затем — сам текст. <b>Записывай ключевые слова</b> в черновик или в поле заметок ниже.' : 'Второе прослушивание. Дополняй заметки: проверь, всё ли главное записал(а) в каждой микротеме.') + '</p>' +
      '<div class="player"><button type="button" class="pbtn" id="lbtn" aria-label="Слушать">▶</button><div class="pinfo"><b>Прослушивание ' + st.n + ' из 2</b><div class="bar"><i id="lbar"></i></div><div class="pc"><span id="lcur">0:00</span><span id="lst"></span></div></div></div>' +
      '<div class="src">' + esc(au.credit) + '</div>';
    if (exam) h += '<p class="small muted">Экзаменационный режим: запись нельзя остановить или перемотать, третьего прослушивания нет. Если страница случайно закроется, прослушивание продолжится с места остановки.</p>';
  } else {
    h += '<p>У этого текста нет официальной аудиозаписи ФИПИ, поэтому текст <b>читает вслух взрослый</b> (родитель, старший брат или сестра, преподаватель по видеосвязи).</p>' +
      '<ol class="list small"><li>Передай телефон или ноутбук взрослому и нажми «Открыть экран чтеца».</li><li>Взрослый читает текст спокойно, внятно, примерно 3–4 минуты, и нажимает «Чтение закончено».</li><li>Ты не смотришь на экран, только слушаешь и делаешь заметки.</li></ol>' +
      '<div class="row"><button type="button" class="btn blue" id="rbtn">📖 Открыть экран чтеца (' + st.n + '-е чтение)</button></div>' +
      '<p class="small muted" style="margin-bottom:6px">Если текст читает преподаватель по видеосвязи, экран чтеца не нужен:</p><div class="row"><button type="button" class="btn sec small" id="rvbtn">Читал(а) преподаватель — ' + st.n + '-е чтение закончено</button></div><p class="small muted" id="rst"></p>';
  }
  h += '</div>' + notesHtml();
  return { html: h, wire: function () {
    wireNotes();
    var canNext = function () { return L.state === 'done'; };
    function nb() { navButtons({ id: 'lnext', html: 'Дальше →', disabled: !canNext(), on: function () { if (!canNext()) { toast('Сначала прослушай текст полностью'); return; } next(); } }, { noBack: exam }); }
    if (!prevDone) { nb(); return; }
    if (reader) {
      function paintR() { $('#rst').textContent = L.state === 'done' ? '✓ ' + st.n + '-е чтение отмечено как завершённое' + (L.by === 'teacher' ? ' (читал преподаватель).' : '.') : ''; if (L.state === 'done') { $('#rvbtn').disabled = true; if (exam) $('#rbtn').disabled = true; } }
      $('#rvbtn').onclick = function () { if (L.state === 'done') return; if (!confirm('Подтверди: преподаватель прочитал текст ' + st.n + '-й раз?')) return; L.state = 'done'; L.by = 'teacher'; L.at = now(); save(); paintR(); nb(); };
      $('#rbtn').onclick = function () {
        if (L.state === 'done' && exam) return;
        if (L.state === 'done' && !confirm('Чтение уже было. Открыть текст для дополнительного чтения? Это будет отмечено в отчёте.')) return;
        if (L.state === 'done') L.extra = (L.extra || 0) + 1;
        openReader(v, st.n, function () { L.state = 'done'; L.at = now(); save(); paintR(); nb(); });
      };
      paintR(); nb(); return;
    }
    var btn = $('#lbtn');
    function paint() {
      var a = AU.el, mine = AU.playing && AU.cur === st.id;
      var t = mine && a ? a.currentTime : (L.state === 'done' ? (au.duration || 0) : L.pos);
      var dur = au.duration || (a && a.duration) || 180;
      $('#lbar').style.width = Math.min(100, t / dur * 100) + '%';
      $('#lcur').textContent = fmt(t) + ' / ' + fmt(dur);
      $('#lst').textContent = L.state === 'done' ? '✓ прослушано' + (L.extra ? ' (+' + L.extra + ' доп.)' : '') : (L.state === 'playing' ? (mine ? 'идёт…' : 'прервано на ' + fmt(L.pos)) : '');
      if (mine) { L.pos = a.currentTime; }
      if (exam) { btn.textContent = mine ? '…' : '▶'; btn.disabled = mine || L.state === 'done'; }
      else { btn.textContent = mine ? '❚❚' : '▶'; btn.disabled = false; }
      var n = $('#lnext'); if (n) n.disabled = !canNext();
    }
    function finish() { L.state = 'done'; L.pos = 0; L.at = now(); AU.cur = null; save(); beep(990, 0.12); toast(st.n === 1 ? 'Первое прослушивание закончено' : 'Второе прослушивание закончено'); paint(); }
    btn.onclick = function () {
      if (AU.playing && AU.cur === st.id) { if (!exam) { L.pos = AU.el.currentTime; audioPause(); AU.cur = null; save(); paint(); } return; }
      if (L.state === 'done') {
        if (exam) { toast('В экзаменационном режиме текст звучит только два раза'); return; }
        if (!confirm('Текст уже прослушан. Включить дополнительное прослушивание? На экзамене его не будет, и оно отметится в отчёте.')) return;
        L.extra = (L.extra || 0) + 1; L.state = 'playing'; L.pos = 0;
      }
      if (L.state === 'new') { L.state = 'playing'; L.pos = 0; }
      save(); AU.cur = st.id;
      audioPlay(L.pos || 0, null, paint, finish);
      paint();
    };
    tickers.push(function () { if (AU.playing && AU.cur === st.id) { L.pos = AU.el.currentTime; } });
    paint(); nb();
  } };
};
function phases(k) {
  if (!TR.phases) return '';
  return '<div class="phase">' + TR.phases.map(function (p, i) { return '<span class="' + (i < k ? 'done' : (i === k ? 'on' : '')) + '">' + esc(p) + '</span>'; }).join('') + '</div>';
}
function notesHtml() {
  return '<div class="card alt"><label class="fld" for="notes" style="margin-top:0">Черновик и заметки</label><p class="small muted" style="margin-top:0">Можно писать и в бумажном черновике. Заметки сохраняются и будут видны при написании изложения.</p><textarea id="notes" rows="6" placeholder="Ключевые слова, план, микротемы…">' + esc(S.notes) + '</textarea></div>';
}
function wireNotes() { var n = $('#notes'); if (n) n.oninput = function () { S.notes = n.value; save(); }; }
function openReader(v, n, onDone) {
  var m = document.createElement('div'); m.className = 'reader';
  m.innerHTML = '<div class="in"><div class="kicker">Экран чтеца · ' + n + '-е чтение</div><h2>Для взрослого, который читает текст</h2>' +
    '<div class="note small" style="margin:10px 0">Читайте спокойно и внятно, как диктор: примерно 3–4 минуты, с небольшими паузами между абзацами. Ничего не объясняйте и не повторяйте отдельные места. Ученик в это время только слушает и записывает.</div>' +
    '<div class="text">' + v.readerText + '</div><div class="src">' + esc(v.source.plain) + '</div>' +
    '<div class="row" style="margin-top:18px"><button type="button" class="btn main" id="rdDone">Чтение закончено ✓</button></div>' +
    '<p class="small muted">После нажатия текст скроется' + (S.mode === 'exam' ? ' и больше не откроется на этом этапе' : '') + '.</p></div>';
  document.body.appendChild(m); window.scrollTo(0, 0);
  $('#rdDone').onclick = function () { m.remove(); onDone(); };
}

/* --- пауза с таймером (осмысление текста) --- */
RENDER.pause = function (st) {
  var a = S.ans[st.id] || (S.ans[st.id] = {});
  if (!a.clock) { a.clock = clockNew(); save(); } else clockWake(a.clock);
  var lim = st.minutes * 60, exam = S.mode === 'exam';
  var h = head(st) + phases(st.phase) + '<div class="card alt"><div class="timer" id="ptm">' + fmt(lim) + '</div><div class="tlabel">' + esc(st.timerLabel || '') + '</div><div class="bar"><i id="pbar"></i></div>' +
    (exam ? '' : '<div class="row" style="justify-content:center;margin-top:8px"><button type="button" class="btn sec small" id="ppause">❚❚ Пауза</button></div>') + '</div>' +
    '<div class="card">' + st.html + '</div>' + notesHtml();
  return { html: h, wire: function () {
    wireNotes();
    var warned = false;
    function paint() {
      var el = clockGet(a.clock), left = lim - el, t = $('#ptm'); if (!t) return;
      t.textContent = left >= 0 ? fmt(left) : '0:00';
      t.className = 'timer' + (left <= 0 ? ' over' : (left <= 60 ? ' warn' : ''));
      $('#pbar').style.width = Math.min(100, el / lim * 100) + '%';
      if (left <= 0 && !warned) { warned = true; if (!a.endedToast) { a.endedToast = 1; save(); beep(660, 0.3); toast(st.endToast || 'Время вышло — переходи дальше'); } }
      var pb = $('#ppause'); if (pb) pb.textContent = a.clock.paused ? '▶ Продолжить' : '❚❚ Пауза';
    }
    if (!exam) $('#ppause').onclick = function () { clockPause(a.clock, !a.clock.paused); save(); paint(); };
    tickers.push(function () { paint(); clockCommit(a.clock); });
    paint();
    navButtons({ html: (st.btn || 'Дальше') + ' →', on: function () { clockCommit(a.clock); next(); } }, { noBack: exam });
  } };
};

/* --- итоговое изложение / связный текст --- */
RENDER.essay = function (st) {
  var a = S.ans[st.id] || (S.ans[st.id] = { v: {} });
  a.v = a.v || {};
  var exam = S.mode === 'exam';
  if (st.minutes) { if (!a.clock) { a.clock = clockNew(); save(); } else clockWake(a.clock); }
  var lim = (st.minutes || 0) * 60;
  var h = head(st) + phases(st.phase);
  if (st.minutes) h += '<div class="card alt"><div class="timer" id="etm">' + fmt(lim) + '</div><div class="tlabel">' + esc(st.timerLabel || 'на написание изложения') + '</div><div class="bar"><i id="ebar"></i></div>' + (exam ? '' : '<div class="row" style="justify-content:center;margin-top:8px"><button type="button" class="btn sec small" id="epause">❚❚ Пауза</button></div>') + '</div>';
  h += '<div class="card">' + (st.task || '') +
    (st.handwrite ? '<label class="check" style="border:0;padding:6px 0 0"><input type="checkbox" id="hw"' + (S.handwritten ? ' checked' : '') + '><span><b>Я пишу от руки</b> на листе бумаги. <span class="small muted">Тогда поле ниже можно не заполнять — в конце сфотографируешь страницы.</span></span></label>' : '') +
    '<textarea class="big" id="ess" placeholder="' + esc(st.ph || 'Пиши здесь…') + '"' + (S.handwritten && st.handwrite ? ' disabled' : '') + '>' + esc(a.v.text || '') + '</textarea>' +
    '<div class="wc"><span id="ewc"></span><span>' + (st.minWords ? 'не менее ' + st.minWords + ' слов' : '') + '</span></div>';
  if (st.prefill) h += '<button type="button" class="btn sec small" id="eprefill" style="margin-top:8px">' + esc(st.prefill.label) + '</button>';
  h += '</div>';
  if (st.showNotes) h += '<details class="card alt"' + (S.notes ? ' open' : '') + '><summary>Мои заметки (черновик)</summary><textarea id="notes" rows="6" style="margin-top:8px">' + esc(S.notes) + '</textarea></details>';
  if (st.tips) h += '<details class="card"><summary>Памятка</summary><div class="small" style="margin-top:8px">' + st.tips + '</div></details>';
  return { html: h, wire: function () {
    wireNotes();
    var ta = $('#ess');
    function upd() { var n = words(ta.value); $('#ewc').innerHTML = '<b class="' + (st.minWords ? (n >= st.minWords ? 'ok' : 'low') : '') + '">' + wcLabel(n) + '</b>'; }
    ta.oninput = function () { a.v.text = ta.value; save(); upd(); };
    upd();
    var hw = $('#hw'); if (hw) hw.onchange = function () { S.handwritten = hw.checked; ta.disabled = hw.checked; save(); };
    if (st.prefill) $('#eprefill').onclick = function () {
      var t = st.prefill.from.map(function (p) { var x = S.ans[p[0]]; return x && x.v ? (x.v[p[1]] || '').trim() : ''; }).filter(Boolean).join('\n');
      if (!t) { toast('Сначала выполни задания со сжатием абзацев'); return; }
      if (ta.value.trim() && !confirm('Заменить то, что уже написано?')) return;
      ta.value = t; ta.oninput(); toast('Абзацы собраны. Теперь свяжи их и отредактируй.');
    };
    if (st.minutes) {
      var w5 = false;
      var paint = function () {
        var el = clockGet(a.clock), left = lim - el, t = $('#etm'); if (!t) return;
        t.textContent = left >= 0 ? fmt(left) : '+' + fmt(-left);
        t.className = 'timer' + (left <= 0 ? ' over' : (left <= 300 ? ' warn' : ''));
        $('#ebar').style.width = Math.min(100, el / lim * 100) + '%';
        if (left <= 300 && left > 270 && !a.w5) { a.w5 = 1; save(); beep(660, 0.25); toast('Осталось 5 минут — проверь текст'); }
        if (left <= 60 && left > 30 && !a.w1) { a.w1 = 1; save(); beep(660, 0.25); toast('Осталась 1 минута'); }
        if (left <= 0 && !a.w0) { a.w0 = 1; save(); beep(520, 0.4); toast(exam ? 'Время на изложение вышло. Заверши последнюю фразу и переходи к проверке.' : 'Рекомендуемое время вышло'); }
        var pb = $('#epause'); if (pb) pb.textContent = a.clock.paused ? '▶ Продолжить' : '❚❚ Пауза';
      };
      if (!exam) $('#epause').onclick = function () { clockPause(a.clock, !a.clock.paused); save(); paint(); };
      tickers.push(function () { paint(); clockCommit(a.clock); });
      paint();
    }
    navButtons({ html: (st.btn || 'Дальше') + ' →', on: function () {
      var n = words(ta.value);
      if (!(st.handwrite && S.handwritten)) {
        if (!n) { toast('Поле пустое. Напиши текст или отметь «Я пишу от руки».'); return; }
        if (st.minWords && n < st.minWords && !confirm('В тексте ' + wcLabel(n) + ' — меньше ' + st.minWords + '. На экзамене такое изложение оценивается нулём баллов. Всё равно продолжить?')) return;
      }
      if (a.clock) clockCommit(a.clock);
      a.saved = true; a.at = now(); save(); next();
    } }, { noBack: exam && st.lockBack });
  } };
};

/* --- самопроверка --- */
RENDER.selfcheck = function (st) {
  var a = S.ans[st.id] || (S.ans[st.id] = { c: [] });
  var h = head(st) + '<p class="small muted">' + (st.lead || 'Перечитай свою работу и честно отметь, что получилось. Оценку поставит преподаватель.') + '</p><div class="card">';
  st.items.forEach(function (c, i) { h += '<label class="check"><input type="checkbox" data-c="' + i + '"' + (a.c.indexOf(i) >= 0 ? ' checked' : '') + '><span>' + c + '</span></label>'; });
  h += '</div>';
  return { html: h, wire: function () {
    $$('.check input', view).forEach(function (cb) { cb.onchange = function () { var i = +cb.getAttribute('data-c'), k = a.c.indexOf(i); if (cb.checked && k < 0) a.c.push(i); if (!cb.checked && k >= 0) a.c.splice(k, 1); save(); }; });
    navButtons({ html: 'К отправке →', on: next });
  } };
};

/* ---------- отчёт ---------- */
function stageReport(st, i) {
  var a = S.ans[st.id], L = [];
  var t = 'Этап ' + i + '. ' + st.title;
  if (st.type === 'choice') {
    L.push(t); L.push('Задание: ' + strip(st.task || ''));
    if (a && a.sel != null) { var corr = [].concat(st.correct); L.push('Выбор ученика: ' + 'АБВГДЕ'[a.sel] + ') ' + strip(st.options[a.sel]) + (corr.indexOf(a.sel) >= 0 ? '  [совпало с ориентиром]' : '  [ориентир: ' + corr.map(function (k) { return 'АБВГДЕ'[k]; }).join(', ') + ']')); }
    else L.push('Не выполнено.');
    if (st.clip) L.push('Прослушиваний фрагмента: ' + (S.listens[st.id] || 0));
  } else if (st.type === 'mark') {
    L.push(t); L.push('Задание: ' + strip(st.task || ''));
    if (a && a.sub) {
      var parts = st.units.map(function (u, k) { return u.br ? null : { t: strip(u.t), on: a.on.indexOf(k) >= 0, r: u.r || 'main' }; }).filter(Boolean);
      var sel = parts.filter(function (p) { return p.on; });
      L.push((st.mode === 'keep' ? 'Отмечено как главное: ' : 'Отмечено как лишнее: ') + (sel.length ? sel.map(function (p) { return '«' + p.t + '»'; }).join('; ') : '— ничего'));
      var need = st.mode === 'keep' ? 'main' : 'sec';
      var miss = parts.filter(function (p) { return p.r === need && !p.on; }), extra = parts.filter(function (p) { return p.on && p.r !== need && p.r !== 'opt'; });
      L.push('Сверка с ориентиром: не отмечено из ориентира — ' + miss.length + (miss.length ? ' (' + miss.map(function (p) { return '«' + p.t + '»'; }).join('; ') + ')' : '') + '; отмечено сверх ориентира — ' + extra.length + (extra.length ? ' (' + extra.map(function (p) { return '«' + p.t + '»'; }).join('; ') + ')' : '') + '.');
    } else L.push('Не выполнено.');
    if (st.clip) L.push('Прослушиваний фрагмента: ' + (S.listens[st.id] || 0));
  } else if (st.type === 'write') {
    L.push(t); L.push('Задание: ' + strip(st.task || ''));
    if (a && a.saved) {
      st.fields.forEach(function (f) {
        var v1 = (a.first && a.first[f.id] || '').trim(), v2 = (a.v[f.id] || '').trim();
        L.push('— ' + strip(f.label) + (f.src ? ' [' + strip(f.src) + ']' : ''));
        L.push('  Ответ: ' + (v1 || '(пусто)') + (v1 ? '  (' + wcLabel(words(v1)) + ')' : ''));
        if (v2 !== v1) L.push('  Исправлено после сравнения с ориентиром: ' + (v2 || '(пусто)'));
      });
    } else L.push('Не выполнено.');
    if (st.clip) L.push('Прослушиваний фрагмента: ' + (S.listens[st.id] || 0));
  } else if (st.type === 'essay') {
    L.push(t);
    if (st.handwrite && S.handwritten) L.push('Написано от руки — фотографии страниц ученик отправит отдельно.' + (a && a.v && a.v.text ? '\nТекст в тренажёре:\n' + a.v.text.trim() : ''));
    else if (a && a.v && (a.v.text || '').trim()) { L.push('Количество слов: ' + words(a.v.text)); L.push(''); L.push(a.v.text.trim()); }
    else L.push('Не выполнено.');
    if (a && a.clock) L.push('\nВремя на этом этапе: ' + fmt(clockGet(a.clock)) + (st.minutes ? ' (норматив ' + st.minutes + ' мин)' : ''));
  } else if (st.type === 'listen') {
    var x = S.listens[st.id];
    L.push(t + ': ' + (x && x.state === 'done' ? 'выполнено' + (x.by === 'teacher' ? ' (текст читал преподаватель по видеосвязи)' : '') + (x.extra ? ', дополнительных прослушиваний/чтений: ' + x.extra : '') : 'не выполнено'));
  } else if (st.type === 'selfcheck') {
    L.push(t + ' (отмечено ' + ((a && a.c.length) || 0) + ' из ' + st.items.length + '):');
    st.items.forEach(function (c, k) { L.push('  [' + (a && a.c.indexOf(k) >= 0 ? 'x' : ' ') + '] ' + strip(c)); });
  } else return '';
  return L.join('\n');
}
function mainWordCount() {
  var ess = STAGES.filter(function (s) { return s.type === 'essay'; });
  if (ess.length) { var a = S.ans[ess[ess.length - 1].id]; return a && a.v ? words(a.v.text || '') : 0; }
  var n = 0; STAGES.forEach(function (s) { var a = S.ans[s.id]; if (s.type === 'write' && a && a.v) s.fields.forEach(function (f) { n += words(a.v[f.id] || ''); }); });
  return n;
}
function buildReport() {
  var src = srcInfo(), el = clockGet(S.clock);
  var tasks = STAGES.filter(function (s) { return ['choice', 'mark', 'write', 'essay'].indexOf(s.type) >= 0; });
  var doneN = tasks.filter(function (s) { var a = S.ans[s.id]; return a && (a.saved || a.sub || a.sel != null); }).length;
  var L = [];
  L.push('СЖАТОЕ ИЗЛОЖЕНИЕ ОГЭ · ТРЕНАЖЁР ' + TR.num);
  L.push('Ученик: ' + (S.name || '—'));
  L.push('Тренажёр: № ' + TR.num + ' «' + TR.title + '»');
  if (variant()) L.push('Вариант: ' + variant().label);
  L.push('Исходный текст: ' + (src ? src.plain : '—'));
  L.push('Дата выполнения: ' + dateStr(S.finishedAt || now()) + (S.startedAt ? ' (начато ' + dateStr(S.startedAt) + ' в ' + timeStr(S.startedAt) + ')' : ''));
  L.push('Время выполнения: ' + fmt(el) + ' (рекомендуемое — ' + TR.minutes + ' мин' + (el > LIMIT ? ', превышение ' + fmt(el - LIMIT) : '') + ')');
  L.push('Режим: ' + (S.mode === 'exam' ? 'экзаменационный (без паузы)' : 'учебный'));
  L.push('Количество слов' + (STAGES.some(function (s) { return s.type === 'essay'; }) ? ' в итоговом тексте' : ' во всех письменных ответах') + ': ' + mainWordCount());
  L.push('Выполнено заданий: ' + doneN + ' из ' + tasks.length);
  if (S.handwritten) L.push('Изложение написано от руки — фото страниц отправлены отдельно.');
  L.push('');
  L.push('=====================================');
  var i = 0;
  STAGES.forEach(function (st, k) { if (k === 0 || st.type === 'final') return; var r = stageReport(st, k); if (r) { L.push(''); L.push(r); i++; } });
  if (S.notes && S.notes.trim()) { L.push(''); L.push('Черновик / заметки ученика:'); L.push(S.notes.trim()); }
  L.push(''); L.push('— сформировано тренажёром, проверку выполняет преподаватель —');
  return L.join('\n');
}
function fileName() { var n = (S.name || 'ученик').replace(/[^0-9A-Za-zА-Яа-яЁё ._-]/g, '').trim().replace(/\s+/g, '_'); return 'Изложение_тренажёр' + TR.num + '_' + n + '_' + dateStr().replace(/\./g, '-') + '.txt'; }
function copyText(t, okMsg) {
  function ok() { toast(okMsg || 'Скопировано'); }
  function fb() { try { var a = document.createElement('textarea'); a.value = t; a.setAttribute('readonly', ''); a.style.position = 'fixed'; a.style.opacity = '0'; document.body.appendChild(a); a.select(); a.setSelectionRange(0, t.length); var r = document.execCommand('copy'); a.remove(); if (r) ok(); else toast('Не получилось скопировать — выдели текст отчёта вручную'); } catch (e) { toast('Не получилось скопировать — выдели текст вручную'); } }
  try { if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(t).then(ok, fb); else fb(); } catch (e) { fb(); }
}
function download(t) {
  var blob = new Blob(['﻿' + t], { type: 'text/plain;charset=utf-8' }), url = URL.createObjectURL(blob);
  var a = document.createElement('a'); a.href = url; a.download = fileName(); document.body.appendChild(a); a.click();
  setTimeout(function () { a.remove(); URL.revokeObjectURL(url); }, 1500);
  toast('Файл сохранён в «Загрузки»');
}
function shareFile(t) {
  try { var f = new File(['﻿' + t], fileName(), { type: 'text/plain' }); if (navigator.canShare && navigator.canShare({ files: [f] })) { navigator.share({ files: [f], title: fileName() }).catch(function () {}); return true; } } catch (e) {}
  return false;
}
function canShare() { try { return !!(navigator.canShare && navigator.canShare({ files: [new File(['x'], 'x.txt', { type: 'text/plain' })] })); } catch (e) { return false; } }

RENDER.final = function () {
  if (S.started && !S.finished) clockCommit(S.clock);
  var rep = buildReport(), src = srcInfo();
  var h = '<div class="kicker">Итог</div><h1>' + (S.finished ? 'Работа завершена 🎉' : 'Проверь и отправь работу') + '</h1>' +
    '<div class="card"><div class="uf small" style="color:var(--acc)">Тренажёр ' + TR.num + ' · ' + esc(TR.title) + '</div>' +
    '<p style="margin:8px 0 0"><b>' + esc(S.name || '—') + '</b> · ' + dateStr(S.finishedAt || now()) + '</p>' +
    '<p class="small muted" style="margin:4px 0 0">Время: ' + fmt(clockGet(S.clock)) + ' · Слов: ' + mainWordCount() + ' · Режим: ' + (S.mode === 'exam' ? 'экзаменационный' : 'учебный') + '</p>' +
    '<p class="small muted" style="margin:4px 0 0">Текст: ' + esc(src ? src.plain : '') + '</p></div>';
  if (!S.finished) {
    h += '<div class="card alt"><h3>Как ты выполнял(а) письменную часть?</h3><div class="modes" style="margin-top:8px" id="how">' +
      '<button type="button" class="mode' + (!S.handwritten ? ' sel' : '') + '" data-h="0"><b>Печатал(а) здесь</b><span class="small muted">Отчёт ниже содержит все ответы.</span></button>' +
      '<button type="button" class="mode' + (S.handwritten ? ' sel' : '') + '" data-h="1"><b>Я написал(а) от руки</b><span class="small muted">Сфотографируешь все страницы и отправишь вместе с отчётом.</span></button></div></div>';
  }
  h += '<div class="card"><h3>Отчёт для преподавателя</h3><p class="small muted">Проверь, что всё на месте. Изменить ответы можно, вернувшись к этапам через «☰».</p><div class="report" id="rep">' + esc(rep) + '</div>' +
    '<div class="row" style="margin-top:10px"><button type="button" class="btn sec" id="cpy">📋 Скопировать работу</button><button type="button" class="btn sec" id="dl">⬇ Скачать работу</button>' + (canShare() ? '<button type="button" class="btn sec" id="shr">↗ Поделиться файлом</button>' : '') + '</div></div>';
  if (S.finished) h += sendHelp();
  h += '<div class="card alt small"><b>Важно:</b> тренажёр ничего не отправляет сам. Работу пересылаешь ты — через Telegram, как описано ' + (S.finished ? 'выше' : 'после нажатия «Завершить работу»') + '.</div>';
  return { html: h, wire: function () {
    $('#cpy').onclick = function () { copyText(buildReport(), 'Работа скопирована — вставь её в чат с преподавателем в Telegram'); };
    $('#dl').onclick = function () { download(buildReport()); };
    var sh = $('#shr'); if (sh) sh.onclick = function () { if (!shareFile(buildReport())) download(buildReport()); };
    $$('#how .mode').forEach(function (b) { b.onclick = function () { S.handwritten = b.getAttribute('data-h') === '1'; save(); go(S.cur); }; });
    if (!S.finished) navButtons({ html: 'Завершить работу ✓', on: function () {
      if (!confirm('Завершить работу? После этого таймер остановится. Ответы останутся сохранёнными.')) return;
      clockCommit(S.clock); if (S.clock) { S.clock.paused = true; S.clock.frozen = clockGet(S.clock); }
      S.finished = true; S.finishedAt = now(); S.done.final = true; save(); beep(1200, 0.15); go(S.cur);
    } });
    else setSticky([{ html: '📋 Скопировать работу', on: function () { copyText(buildReport(), 'Работа скопирована — вставь её в чат с преподавателем в Telegram'); } }, { html: '☰', cls: 'sec', on: openMenu }]);
  } };
};
function sendHelp() {
  var h = '<div class="card"><h3>Как отправить работу преподавателю</h3>';
  if (S.handwritten) h += '<div class="okbox small" style="margin:8px 0"><b>Ты писал(а) от руки:</b><ol class="list"><li>Сфотографируй <b>все страницы</b> по порядку, при хорошем свете, без теней; текст должен читаться целиком.</li><li>Подпиши первую страницу: имя, номер тренажёра, дата.</li><li>Отправь фотографии преподавателю в Telegram <b>вместе с отчётом</b> (кнопка «Скопировать работу» или файл).</li></ol></div>';
  h += '<ol class="list small"><li>Нажми <b>«Скопировать работу»</b> — отчёт скопируется целиком.</li><li>Открой Telegram, чат с преподавателем, вставь текст и отправь.</li><li>Или нажми <b>«Скачать работу»</b> и прикрепи файл .txt к сообщению (на телефоне — через «Поделиться файлом», если кнопка есть).</li></ol></div>';
  return h;
}
/* после завершения часы не идут */
var _get = clockGet;
clockGet = function (c) { if (c && c === S.clock && S.finished && c.frozen != null) return c.frozen; return _get(c); };

/* ---------- запуск ---------- */
document.addEventListener('visibilitychange', function () { if (document.hidden) { if (S.clock) clockCommit(S.clock); save(); } });
window.addEventListener('pagehide', function () { if (S.clock) clockCommit(S.clock); save(); });
window.addEventListener('beforeunload', function (e) { if (AU.playing) { e.preventDefault(); e.returnValue = ''; } });
frame();
if (S.clock) clockWake(S.clock);
if (!S.started) S.cur = 0;
go(S.cur || 0);
window.__OGE = { words: words, report: buildReport, state: function () { return S; } };
})();

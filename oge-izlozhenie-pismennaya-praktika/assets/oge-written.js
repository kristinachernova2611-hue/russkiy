/* Письменные практикумы «Сжатое изложение ОГЭ» — общий движок.
   Каждая страница задаёт window.TRAINER: исходный текст ФИПИ (по абзацам и предложениям) и задания.
   Ответы ученика хранятся только в localStorage его браузера.
   В этом файле и на страницах НЕТ правильных ответов, разборов и образцов — они только у преподавателя.
   Подсказки после сохранения ответа — общие приёмы самопроверки, не ответы к тексту. */
(function () {
'use strict';
var TR = window.TRAINER;
if (!TR) return;

/* ---------- утилиты ---------- */
function $(s, el) { return (el || document).querySelector(s); }
function $$(s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function strip(h) { var d = document.createElement('div'); d.innerHTML = String(h == null ? '' : h).replace(/<\/(p|li|div|h4)>|<br\s*\/?>/gi, ' '); return (d.textContent || '').replace(/\s+/g, ' ').trim(); }
function fmt(s) { s = Math.max(0, Math.round(s)); var h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return (h ? h + ':' + (m < 10 ? '0' : '') : '') + m + ':' + (x < 10 ? '0' : '') + x; }
function pad(n) { return (n < 10 ? '0' : '') + n; }
function dateStr(t) { var d = new Date(t || Date.now()); return pad(d.getDate()) + '.' + pad(d.getMonth() + 1) + '.' + d.getFullYear(); }
function timeStr(t) { var d = new Date(t || Date.now()); return pad(d.getHours()) + ':' + pad(d.getMinutes()); }
function now() { return Date.now(); }
function clone(o) { return JSON.parse(JSON.stringify(o)); }
/* Подсчёт слов по правилу ФИПИ: любая последовательность букв без пробела — слово
   («всё-таки» — одно слово); цифры и знаки не считаются; инициалы с фамилией — одно слово. */
function words(t) {
  var toks = String(t || '').replace(/[–—‒]/g, ' ').split(/\s+/), n = 0;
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

var KEY = 'oge-izl-pis:' + TR.id + ':v1';
function load() { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; } }
var storageOK = true;
function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { if (storageOK) { storageOK = false; toast('Браузер не даёт сохранять прогресс — не закрывай страницу до конца работы'); } } }
function fresh() { return { v: 1, name: '', started: false, cur: 0, max: 0, ans: {}, done: {}, clock: null, finished: false, handwritten: false, warned: {}, nonum: false }; }
var S = load() || fresh();

function toast(t) { var el = $('#toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toast._t); toast._t = setTimeout(function () { el.classList.remove('show'); }, 3200); }
var actx = null;
function beep(f, d) { try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); var o = actx.createOscillator(), g = actx.createGain(); o.frequency.value = f || 880; g.gain.value = 0.07; o.connect(g); g.connect(actx.destination); o.start(); o.stop(actx.currentTime + (d || 0.18)); } catch (e) {} }

/* ---------- исходный текст ---------- */
var P = TR.text; // [[предложение, …], …] — абзацы исходного текста без изменений
var SN = []; (function () { var n = 0; P.forEach(function (p, i) { SN[i] = n; n += p.length; }); })();
function paraPlain(k) { return P[k].join(' '); }
var TEXT_WORDS = P.reduce(function (s, p, k) { return s + words(paraPlain(k)); }, 0);
function paraHtml(k) { return P[k].map(function (s, j) { return '<span class="sn">' + (SN[k] + j + 1) + '</span>' + esc(s); }).join(' '); }
function textHtml() {
  return (TR.textTitle ? '<div class="ptitle">' + esc(TR.textTitle) + '</div>' : '') +
    '<div class="text' + (S.nonum ? ' nonum' : '') + '">' + P.map(function (p, k) { return '<p>' + paraHtml(k) + '</p>'; }).join('') + '</div>' +
    '<div class="src">' + TR.source.html + '</div>';
}
function paraBox(k) { return '<div class="frag" style="margin:8px 0"><span class="n">Абзац ' + (k + 1) + ' · ' + wcLabel(words(paraPlain(k))) + '</span><span class="text' + (S.nonum ? ' nonum' : '') + '" style="font-size:inherit">' + paraHtml(k) + '</span></div>'; }
/* части для разметки: предложения или смысловые части (делятся по знакам препинания механически) */
function units(spec) {
  var list = [], paras = spec.para === 'all' || spec.para == null ? P.map(function (_, i) { return i; }) : [].concat(spec.para);
  paras.forEach(function (k, pi) {
    list.push({ br: true, k: k, top: pi === 0 });
    P[k].forEach(function (s, j) {
      var n = SN[k] + j + 1;
      if (spec.split !== 'phrase') { list.push({ key: k + '.' + j, t: s, n: n }); return; }
      var toks = s.split(' '), cur = [], c = 0;
      toks.forEach(function (tk, ti) {
        if (/^[–—‒]$/.test(tk) && cur.length) { list.push({ key: k + '.' + j + '.' + (c++), t: cur.join(' '), n: n }); cur = []; }
        cur.push(tk);
        if (/[,;:]["»)]*$/.test(tk) && ti < toks.length - 1) { list.push({ key: k + '.' + j + '.' + (c++), t: cur.join(' '), n: n }); cur = []; }
      });
      if (cur.length) list.push({ key: k + '.' + j + '.' + (c++), t: cur.join(' '), n: n });
    });
  });
  var seen = {}; list.forEach(function (u) { if (!u.br) { u.first = !seen[u.n]; seen[u.n] = 1; } });
  return list;
}

/* ---------- этапы ---------- */
var STAGES = [{ type: 'start', id: 'start', title: 'Начало' }].concat(TR.stages).concat([{ type: 'final', id: 'final', title: 'Итог и отправка' }]);
function stageAt(i) { return STAGES[i]; }
var TASKS = STAGES.filter(function (s) { return s.type === 'write' || s.type === 'essay' || s.type === 'read'; });
function isDone(st) { var a = S.ans[st.id]; return !!(a && a.saved); }

/* ---------- часы ---------- */
function clockNew() { return { startedAt: now(), elapsed: 0, lastTick: now(), paused: false }; }
function clockGet(c) { if (!c) return 0; if (c.frozen != null && S.finished) return c.frozen; return c.elapsed + (c.paused ? 0 : (now() - c.lastTick) / 1000); }
function clockCommit(c) { if (!c || (S.finished && c.frozen != null)) return; c.elapsed = clockGet(c); c.lastTick = now(); }
function clockPause(c, p) { if (!c) return; clockCommit(c); c.paused = p; }
function clockWake(c) { if (c) c.lastTick = now(); }
var LIMIT = (TR.minutes || 40) * 60;
function renderPill() {
  var p = $('#tpill');
  if (!S.started || S.finished) { p.classList.add('hidden'); return; }
  p.classList.remove('hidden');
  var left = LIMIT - clockGet(S.clock), paused = S.clock && S.clock.paused;
  $('#tval').textContent = (left >= 0 ? fmt(left) : '+' + fmt(-left)) + (paused ? ' ⏸' : '');
  p.className = 'tpill' + (left < 0 ? ' over' : (left <= 300 ? ' warn' : ''));
  $('#tbtn').textContent = paused ? '▶' : '❚❚'; $('#tbtn').setAttribute('aria-label', paused ? 'Продолжить таймер' : 'Пауза');
  if (!paused && left <= 0 && !S.warned.w0) { S.warned.w0 = 1; save(); beep(520, 0.4); toast('Рекомендуемое время вышло. Можно спокойно закончить — время будет указано в отчёте.'); }
}
setInterval(renderPill, 500);
setInterval(function () { if (S.started && !S.finished) { clockCommit(S.clock); save(); } }, 5000);

/* ---------- каркас ---------- */
var view;
function frame() {
  document.title = 'Практикум ' + TR.num + ' · ' + TR.title + ' — письменная практика ОГЭ';
  document.documentElement.style.setProperty('--acc', 'var(--' + (TR.accent || 'lime') + ')');
  $('#app').innerHTML = '<header class="top"><div class="logo"><b>' + TR.num + '</b><span><i class="l1">Письменная практика · изложение ОГЭ<br></i>' + esc(TR.short || TR.title) + '</span></div>' +
    '<div class="hbtns"><div class="tpill hidden" id="tpill"><span id="tval">0:00</span><button type="button" id="tbtn">❚❚</button></div>' +
    '<button type="button" class="btn sec small txtbtn" id="txtBtn" aria-label="Исходный текст">📖<span class="lbl"> Текст</span></button>' +
    '<button type="button" class="btn sec small" id="menuBtn" aria-label="Задания">☰</button></div></header>' +
    '<main id="view" aria-live="polite"></main>' +
    '<div class="foot">Письменный практикум ' + TR.num + ' · «Сжатое изложение ОГЭ». Ответы сохраняются только в этом браузере.</div>';
  view = $('#view');
  $('#tbtn').onclick = function () { if (!S.clock) return; clockPause(S.clock, !S.clock.paused); save(); renderPill(); toast(S.clock.paused ? 'Таймер на паузе' : 'Таймер идёт'); };
  $('#menuBtn').onclick = openMenu;
  $('#txtBtn').onclick = openText;
}
function setSticky(btns) {
  var s = $('#sticky'), i = $('#stickyIn'); i.innerHTML = '';
  if (!btns || !btns.length) { s.classList.add('hidden'); return; }
  s.classList.remove('hidden');
  btns.forEach(function (b) { var e = document.createElement('button'); e.type = 'button'; e.className = 'btn ' + (b.cls || 'main'); e.innerHTML = b.html; e.onclick = b.on; if (b.id) e.id = b.id; if (b.disabled) e.disabled = true; i.appendChild(e); });
}
function progress() {
  var h = '<div class="steps" aria-hidden="true">';
  for (var i = 1; i < STAGES.length; i++) h += '<i class="' + (S.done[STAGES[i].id] ? 'done' : (i === S.cur ? 'on' : '')) + '"></i>';
  var d = TASKS.filter(isDone).length;
  return h + '</div><div class="prog">Задание ' + S.cur + ' из ' + (STAGES.length - 2 + 1) + ' · выполнено <b>' + d + ' из ' + TASKS.length + '</b></div>';
}
function overlay(html, id) {
  var m = document.createElement('div'); m.className = 'reader'; if (id) m.id = id; m.innerHTML = '<div class="in">' + html + '</div>';
  document.body.appendChild(m); return m;
}
function openText() {
  var m = overlay('<div class="row" style="justify-content:space-between;align-items:center"><div class="kicker" style="margin:0">Исходный текст ФИПИ</div><button type="button" class="btn sec small" id="tClose">✕ Закрыть</button></div>' +
    '<label class="check" style="border:0"><input type="checkbox" id="tNum"' + (S.nonum ? '' : ' checked') + '><span class="small">Показывать номера предложений <span class="muted">(в экзаменационном тексте их нет, здесь — для удобства ссылок)</span></span></label>' +
    '<div id="tBody">' + textHtml() + '</div><div class="row" style="margin-top:16px"><button type="button" class="btn main" id="tClose2">Вернуться к заданию</button></div>', 'textov');
  function close() { m.remove(); }
  $('#tClose').onclick = close; $('#tClose2').onclick = close;
  $('#tNum').onchange = function () { S.nonum = !this.checked; save(); $('#tBody').innerHTML = textHtml(); };
  window.scrollTo(0, 0);
}
function openMenu() {
  var h = '<div class="card"><div class="row" style="justify-content:space-between;align-items:center"><h2>Задания</h2><button type="button" class="btn sec small" id="mClose">✕</button></div><ul class="stagelist">';
  for (var i = 0; i < STAGES.length; i++) {
    var st = STAGES[i], can = S.started ? i <= S.max : i === 0;
    h += '<li><button type="button" data-i="' + i + '" class="' + (S.done[st.id] ? 'done' : '') + (i === S.cur ? ' cur' : '') + '"' + (can ? '' : ' disabled') + '><span class="dotn">' + (S.done[st.id] ? '✓' : i) + '</span><span>' + esc(st.title) + '</span></button></li>';
  }
  h += '</ul><p class="small muted" style="margin-bottom:0">К выполненным заданиям можно вернуться и исправить ответы. Первая версия ответа сохраняется — преподаватель увидит обе.</p></div>' +
    '<div class="card alt"><h3>Начать заново</h3><p class="small muted">Все ответы этого практикума в этом браузере будут удалены.</p><button type="button" class="btn sec" id="mReset">Сбросить прогресс</button></div>';
  var m = overlay(h, 'menu');
  $('#mClose').onclick = function () { m.remove(); };
  $$('.stagelist button', m).forEach(function (b) { b.onclick = function () { if (b.disabled) return; m.remove(); go(+b.getAttribute('data-i')); }; });
  $('#mReset').onclick = function () {
    if (!confirm('Удалить все ответы этого практикума и начать заново?')) return;
    if (!confirm('Точно? Восстановить ответы будет нельзя.')) return;
    try { localStorage.removeItem(KEY); } catch (e) {} S = fresh(); m.remove(); go(0); toast('Прогресс сброшен');
  };
}

/* ---------- навигация ---------- */
function go(i) {
  S.cur = Math.max(0, Math.min(STAGES.length - 1, i));
  if (S.cur > S.max) S.max = S.cur;
  save();
  var st = stageAt(S.cur);
  var r = RENDER[st.type](st);
  view.innerHTML = (S.cur > 0 ? progress() : '') + r.html;
  window.scrollTo(0, 0);
  if (r.wire) r.wire();
  renderPill();
}
function next() { S.done[stageAt(S.cur).id] = true; save(); go(S.cur + 1); }
function back() { if (S.cur > 0) go(S.cur - 1); }
function navButtons(mainBtn) { var b = []; if (S.cur > 1) b.push({ html: '←', cls: 'sec', on: back }); b.push(mainBtn); setSticky(b); }
function head(st) { return (st.kicker ? '<div class="kicker">' + esc(st.kicker) + '</div>' : '') + '<h1>' + esc(st.title) + '</h1>'; }

var RENDER = {};

RENDER.start = function () {
  var h = '<div class="kicker">Письменный практикум ' + TR.num + ' · ' + esc(TR.level) + '</div><h1>' + esc(TR.title) + '</h1>' +
    '<p class="muted">' + TR.goal + '</p>' +
    '<div class="card"><h3>Инструкция</h3>' + TR.intro + '</div>' +
    '<div class="card alt small"><b>Текст:</b> ' + TR.source.html + '</div>' +
    '<div class="card"><label class="fld" for="nm">Твоё имя и фамилия</label><input type="text" id="nm" maxlength="60" autocomplete="name" value="' + esc(S.name) + '" placeholder="Например: Анна Петрова">' +
    '<p class="small muted" style="margin-bottom:0">Рекомендуемое время: <b>' + TR.minutes + ' мин</b>. Таймер можно поставить на паузу (кнопка ❚❚ вверху). Аудио не нужно — работаешь с письменным текстом.</p></div>';
  return { html: h, wire: function () {
    $('#nm').oninput = function () { S.name = this.value.trim(); save(); };
    setSticky([{ html: S.started ? 'Продолжить работу →' : 'Начать работу →', on: function () {
      S.name = ($('#nm').value || '').trim();
      if (!S.name) { toast('Напиши своё имя — оно попадёт в отчёт для преподавателя'); $('#nm').focus(); return; }
      if (!S.started) { S.started = true; S.clock = clockNew(); S.startedAt = now(); beep(880, 0.06); }
      S.done.start = true; save(); go(Math.max(1, S.max || 1));
    } }]);
  } };
};

RENDER.info = function (st) {
  return { html: head(st) + (st.html || ''), wire: function () { navButtons({ html: (st.btn || 'Дальше') + ' →', on: next }); } };
};

/* --- чтение текста --- */
RENDER.read = function (st) {
  var a = S.ans[st.id] || { c: [] };
  var h = head(st) + (st.task ? '<div class="card alt">' + st.task + '</div>' : '') + '<div class="card">' +
    '<label class="check" style="border:0;padding:0 0 10px"><input type="checkbox" id="rNum"' + (S.nonum ? '' : ' checked') + '><span class="small">Номера предложений <span class="muted">(для ссылок в ответах; в экзаменационном тексте их нет)</span></span></label>' +
    '<div id="rBody">' + textHtml() + '</div></div><div class="card">';
  (st.checks || []).forEach(function (c, i) { h += '<label class="check"><input type="checkbox" data-c="' + i + '"' + (a.c.indexOf(i) >= 0 ? ' checked' : '') + '><span>' + c + '</span></label>'; });
  h += '</div>';
  return { html: h, wire: function () {
    $('#rNum').onchange = function () { S.nonum = !this.checked; save(); $('#rBody').innerHTML = textHtml(); };
    $$('.check input[data-c]', view).forEach(function (cb) { cb.onchange = function () { var i = +cb.getAttribute('data-c'), k = a.c.indexOf(i); if (cb.checked && k < 0) a.c.push(i); if (!cb.checked && k >= 0) a.c.splice(k, 1); S.ans[st.id] = a; save(); }; });
    navButtons({ html: (st.btn || 'Текст прочитан') + ' →', on: function () {
      if ((st.checks || []).length && a.c.length < st.checks.length && !confirm('Отмечено не всё. Перейти к заданиям всё равно?')) return;
      a.saved = true; a.at = a.at || now(); S.ans[st.id] = a; next();
    } });
  } };
};

/* --- письменное задание: разметка текста (необязательно) + поля ответа --- */
function fieldHtml(st, f, a, saved) {
  var val = a.v[f.id], h = '';
  if (f.h) h += '<h4>' + f.h + '</h4>';
  if (f.para != null) h += paraBox(f.para);
  if (f.type === 'checks') {
    val = val || [];
    h += '<div class="fld" style="margin-top:12px">' + f.label + '</div><div class="chk" id="f_' + f.id + '">' +
      f.options.map(function (o, i) { return '<label><input type="checkbox" data-o="' + esc(o) + '"' + (val.indexOf(o) >= 0 ? ' checked' : '') + '>' + esc(o) + '</label>'; }).join('') + '</div>';
  } else {
    h += '<label class="fld" for="f_' + f.id + '">' + f.label + '</label>' +
      (f.type === 'line' ? '<input type="text" id="f_' + f.id + '" value="' + esc(val || '') + '" placeholder="' + esc(f.ph || 'Твой ответ') + '">'
        : '<textarea id="f_' + f.id + '" rows="' + (f.rows || 3) + '" placeholder="' + esc(f.ph || 'Твой ответ') + '">' + esc(val || '') + '</textarea>') +
      '<div class="wc"><span id="wc_' + f.id + '"></span><span>' + esc(f.target || '') + '</span></div>';
  }
  if (saved && a.first && JSON.stringify(a.first[f.id] || '') !== JSON.stringify(a.v[f.id] || '') && (a.first[f.id] || '').length) h += '<div class="firstv">Первая версия сохранена и будет в отчёте.</div>';
  return h;
}
function markHtml(st, a) {
  var m = st.mark, us = units(m), brush = a.brush || m.tags[0].k;
  var h = '<div class="brushes" id="brushes">' + m.tags.map(function (t) { return '<button type="button" class="brush' + (t.k === brush ? ' sel' : '') + '" data-k="' + t.k + '"><i style="background:var(--' + t.color + ')"></i>' + esc(t.label) + '</button>'; }).join('') + '</div>' +
    '<p class="small muted" style="margin:4px 0 8px">Выбери пометку, затем нажимай на части текста. Повторное нажатие снимает пометку.</p>' +
    '<div class="units" id="units">';
  us.forEach(function (u) {
    if (u.br) { h += '<span class="pnum"' + (u.top ? ' style="margin-top:0"' : '') + '>Абзац ' + (u.k + 1) + '</span>'; return; }
    var tag = a.t[u.key], tc = tag ? tagOf(m, tag) : null;
    h += (u.first && !S.nonum ? '<span class="sn">' + u.n + '</span>' : '') + '<span role="button" tabindex="0" aria-pressed="' + !!tag + '" class="unit' + (tc ? ' t-' + tc.color + (tc.strike ? '' : ' nostrike') : '') + '" data-key="' + u.key + '">' + esc(u.t) + '</span> ';
  });
  return h + '</div><div class="tagsum" id="tagsum"></div>';
}
function tagOf(m, k) { for (var i = 0; i < m.tags.length; i++) if (m.tags[i].k === k) return m.tags[i]; return null; }
function tagLists(st, t) {
  var us = units(st.mark), out = [];
  st.mark.tags.forEach(function (tg) {
    var l = us.filter(function (u) { return !u.br && t[u.key] === tg.k; }).map(function (u) { return '«' + u.t + '» (' + u.n + ')'; });
    out.push({ label: tg.label, list: l });
  });
  return out;
}
RENDER.write = function (st) {
  var a = S.ans[st.id] || { v: {}, t: {} }; a.v = a.v || {}; a.t = a.t || {};
  var saved = !!a.saved;
  var h = head(st) + '<div class="card">' + (st.task ? '<div>' + st.task + '</div>' : '');
  if (st.showPara != null) h += paraBox(st.showPara);
  if (st.mark) h += markHtml(st, a);
  if (st.fields) st.fields.forEach(function (f) { h += '<div class="grp">' + fieldHtml(st, f, a, saved) + '</div>'; });
  if (saved) {
    h += st.hint ? '<div class="reveal"><h3>' + (st.hintTitle || 'Проверь себя') + '</h3>' + st.hint + '<p class="small muted" style="margin-bottom:0">Это не готовый ответ, а вопросы для самопроверки. Можешь доработать свой ответ — первая версия уже сохранена, преподаватель увидит обе.</p></div>'
      : '<div class="okbox small" style="margin-top:12px">Ответ сохранён. Можно доработать — первая версия останется в отчёте.</div>';
  }
  h += '</div>';
  return { html: h, wire: function () {
    if (st.mark) {
      var m = st.mark;
      function sum() {
        var el = $('#tagsum'); if (!el) return;
        el.innerHTML = tagLists(st, a.t).map(function (x) { return '<div><b>' + esc(x.label) + ':</b> ' + (x.list.length ? x.list.length + ' ' + wordForm(x.list.length, 'часть', 'части', 'частей') : '<span class="muted">пока ничего</span>') + '</div>'; }).join('');
      }
      $$('#brushes .brush').forEach(function (b) { b.onclick = function () { a.brush = b.getAttribute('data-k'); S.ans[st.id] = a; save(); $$('#brushes .brush').forEach(function (x) { x.classList.toggle('sel', x === b); }); }; });
      $$('#units .unit').forEach(function (u) {
        u.onclick = function () {
          var k = u.getAttribute('data-key'), br = a.brush || m.tags[0].k;
          if (a.t[k] === br) delete a.t[k]; else a.t[k] = br;
          var tc = a.t[k] ? tagOf(m, a.t[k]) : null;
          u.className = 'unit' + (tc ? ' t-' + tc.color + (tc.strike ? '' : ' nostrike') : '');
          u.setAttribute('aria-pressed', !!tc);
          S.ans[st.id] = a; save(); sum();
        };
        u.onkeydown = function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); u.onclick(); } };
      });
      sum();
    }
    (st.fields || []).forEach(function (f) {
      if (f.type === 'checks') {
        $$('#f_' + f.id + ' input').forEach(function (cb) { cb.onchange = function () { a.v[f.id] = $$('#f_' + f.id + ' input').filter(function (x) { return x.checked; }).map(function (x) { return x.getAttribute('data-o'); }); S.ans[st.id] = a; save(); }; });
        return;
      }
      var ta = $('#f_' + f.id);
      function upd() {
        var n = words(ta.value), s = '<b>' + wcLabel(n) + '</b>';
        if (f.compare != null && n) { var o = words(paraPlain(f.compare)); s += ' · в абзаце ' + (f.compare + 1) + ': ' + o + ' · ' + (n < o ? 'короче на ' + Math.round((1 - n / o) * 100) + '%' : '<span class="low">не короче исходного</span>'); }
        $('#wc_' + f.id).innerHTML = s;
      }
      ta.oninput = function () { a.v[f.id] = ta.value; S.ans[st.id] = a; save(); upd(); };
      upd();
    });
    if (!saved) {
      navButtons({ html: st.saveLabel || 'Сохранить ответ', on: function () {
        var fs = (st.fields || []).filter(function (f) { return !f.optional; });
        var empty = fs.filter(function (f) { var v = a.v[f.id]; return !(v && (v.length && (typeof v !== 'string' || v.trim()))); });
        var marked = st.mark ? Object.keys(a.t).length : 0;
        if (fs.length && empty.length === fs.length && !marked) { toast('Выполни задание, прежде чем сохранять'); return; }
        if (st.mark && !marked && !confirm('Ты ничего не отметил(а) в тексте. Сохранить так?')) return;
        if (empty.length && !confirm('Не все поля заполнены. Сохранить так?')) return;
        a.first = clone(a.v); a.firstT = clone(a.t); a.saved = true; a.at = now(); S.ans[st.id] = a; S.done[st.id] = true; save(); go(S.cur);
      } });
    } else navButtons({ html: 'Дальше →', on: next });
  } };
};

/* --- итоговый сжатый текст --- */
RENDER.essay = function (st) {
  var a = S.ans[st.id] || (S.ans[st.id] = { v: {} }); a.v = a.v || {};
  var h = head(st) + '<div class="card">' + (st.task || '') +
    (st.handwrite ? '<label class="check" style="border:0;padding:6px 0 0"><input type="checkbox" id="hw"' + (S.handwritten ? ' checked' : '') + '><span><b>Я пишу от руки</b> на листе бумаги. <span class="small muted">Тогда поле ниже можно не заполнять — в конце сфотографируешь страницы.</span></span></label>' : '') +
    '<textarea class="big" id="ess" placeholder="' + esc(st.ph || 'Пиши здесь…') + '"' + (S.handwritten && st.handwrite ? ' disabled' : '') + '>' + esc(a.v.text || '') + '</textarea>' +
    '<div class="wc"><span id="ewc"></span><span>' + (st.minWords ? 'не менее ' + st.minWords + ' слов' : '') + '</span></div>';
  if (st.prefill) h += '<button type="button" class="btn sec small" id="eprefill" style="margin-top:8px">' + esc(st.prefill.label) + '</button>';
  h += '</div>';
  if (st.tips) h += '<details class="card"><summary>Памятка</summary><div class="small" style="margin-top:8px">' + st.tips + '</div></details>';
  return { html: h, wire: function () {
    var ta = $('#ess');
    function upd() { var n = words(ta.value); $('#ewc').innerHTML = '<b class="' + (st.minWords ? (n >= st.minWords ? 'ok' : 'low') : '') + '">' + wcLabel(n) + '</b>' + (n ? ' · исходный текст: ' + TEXT_WORDS + ' · ' + (n < TEXT_WORDS ? 'сжатие на ' + Math.round((1 - n / TEXT_WORDS) * 100) + '%' : 'не короче исходного') : ''); }
    ta.oninput = function () { a.v.text = ta.value; save(); upd(); };
    upd();
    var hw = $('#hw'); if (hw) hw.onchange = function () { S.handwritten = hw.checked; ta.disabled = hw.checked; save(); };
    if (st.prefill) $('#eprefill').onclick = function () {
      var t = st.prefill.from.map(function (p) { var x = S.ans[p[0]]; return x && x.v ? (x.v[p[1]] || '').trim() : ''; }).filter(Boolean).join('\n');
      if (!t) { toast('Сначала выполни задания со сжатием абзацев'); return; }
      if (ta.value.trim() && !confirm('Заменить то, что уже написано?')) return;
      ta.value = t; ta.oninput(); toast('Абзацы собраны. Теперь свяжи их и отредактируй.');
    };
    navButtons({ html: (st.btn || 'Дальше') + ' →', on: function () {
      var n = words(ta.value);
      if (!(st.handwrite && S.handwritten)) {
        if (!n && !st.optional) { toast('Поле пустое. Напиши текст' + (st.handwrite ? ' или отметь «Я пишу от руки».' : '.')); return; }
        if (st.minWords && n && n < st.minWords && !confirm('В тексте ' + wcLabel(n) + ' — меньше ' + st.minWords + '. На экзамене такое изложение оценивается нулём баллов. Всё равно продолжить?')) return;
      }
      if (!a.saved) { a.first = a.v.text || ''; }
      a.saved = true; a.at = now(); save(); next();
    } });
  } };
};

/* --- самопроверка по чек-листу --- */
RENDER.selfcheck = function (st) {
  var a = S.ans[st.id] || (S.ans[st.id] = { c: [] });
  var h = head(st) + '<p class="small muted">' + (st.lead || 'Перечитай свою работу и честно отметь, что получилось. Оценку поставит преподаватель.') + '</p><div class="card">';
  st.items.forEach(function (c, i) { h += '<label class="check"><input type="checkbox" data-c="' + i + '"' + (a.c.indexOf(i) >= 0 ? ' checked' : '') + '><span>' + c + '</span></label>'; });
  h += '</div><div class="card alt"><label class="fld" for="scn" style="margin-top:0">Что было трудно? Что хочешь спросить у преподавателя? <span class="muted small">(необязательно)</span></label><textarea id="scn" rows="3">' + esc(a.note || '') + '</textarea></div>';
  return { html: h, wire: function () {
    $$('.check input', view).forEach(function (cb) { cb.onchange = function () { var i = +cb.getAttribute('data-c'), k = a.c.indexOf(i); if (cb.checked && k < 0) a.c.push(i); if (!cb.checked && k >= 0) a.c.splice(k, 1); save(); }; });
    $('#scn').oninput = function () { a.note = this.value; save(); };
    navButtons({ html: 'К отчёту →', on: next });
  } };
};

/* ---------- отчёт ---------- */
function valStr(v) { return Array.isArray(v) ? (v.length ? v.join(', ') : '') : String(v || '').trim(); }
function summary() {
  var L = [];
  STAGES.forEach(function (st) {
    var a = S.ans[st.id];
    (st.fields || []).forEach(function (f) { if (f.sum) L.push(f.sum + ': ' + (a && valStr(a.v[f.id]) ? valStr(a.v[f.id]).replace(/\n+/g, ' / ') : '—')); });
    if (st.type === 'essay' && st.sum) L.push(st.sum + ': ' + (S.handwritten && st.handwrite ? 'написан от руки (фото отдельно)' : (a && a.v && (a.v.text || '').trim() ? 'см. ниже, ' + wcLabel(words(a.v.text)) : '—')));
  });
  return L;
}
function stageReport(st, i) {
  var a = S.ans[st.id], L = [], t = 'Задание ' + i + '. ' + st.title;
  if (st.type === 'read') { L.push(t + ': ' + (a && a.saved ? 'выполнено' : 'не отмечено') + (st.checks ? ' (отмечено ' + ((a && a.c.length) || 0) + ' из ' + st.checks.length + ')' : '')); }
  else if (st.type === 'write') {
    L.push(t); if (st.task) L.push('Задание: ' + strip(st.task));
    if (!a || !a.saved) { L.push('Не выполнено.'); return L.join('\n'); }
    if (st.mark) {
      tagLists(st, a.t).forEach(function (x) { L.push('Пометка «' + x.label + '»: ' + (x.list.length ? x.list.join('; ') : '— ничего')); });
      if (JSON.stringify(a.firstT || {}) !== JSON.stringify(a.t)) { L.push('  (разметка изменена после первого сохранения; первая версия:)'); tagLists(st, a.firstT || {}).forEach(function (x) { L.push('  «' + x.label + '»: ' + (x.list.length ? x.list.join('; ') : '— ничего')); }); }
    }
    (st.fields || []).forEach(function (f) {
      var v1 = valStr(a.first && a.first[f.id]), v2 = valStr(a.v[f.id]);
      L.push('— ' + strip((f.h ? f.h + '. ' : '') + f.label) + (f.para != null ? ' [абзац ' + (f.para + 1) + ']' : ''));
      L.push('  Ответ: ' + (v1 || '(пусто)') + (v1 && f.type !== 'checks' ? '  (' + wcLabel(words(v1)) + (f.compare != null ? ' при ' + words(paraPlain(f.compare)) + ' в абзаце' : '') + ')' : ''));
      if (v2 !== v1) L.push('  Исправлено позже: ' + (v2 || '(пусто)') + (v2 && f.type !== 'checks' ? '  (' + wcLabel(words(v2)) + ')' : ''));
    });
  } else if (st.type === 'essay') {
    L.push(t);
    if (st.handwrite && S.handwritten) L.push('Написано от руки — фотографии страниц ученик отправит отдельно.' + (a && a.v && a.v.text ? '\nТекст в практикуме:\n' + a.v.text.trim() : ''));
    else if (a && a.v && (a.v.text || '').trim()) { L.push('Количество слов: ' + words(a.v.text) + ' (в исходном тексте — ' + TEXT_WORDS + ')'); L.push(''); L.push(a.v.text.trim()); }
    else L.push(st.optional ? 'Не выполнялось (необязательное задание).' : 'Не выполнено.');
  } else if (st.type === 'selfcheck') {
    L.push(t + ' (отмечено ' + ((a && a.c.length) || 0) + ' из ' + st.items.length + '):');
    st.items.forEach(function (c, k) { L.push('  [' + (a && a.c.indexOf(k) >= 0 ? 'x' : ' ') + '] ' + strip(c)); });
    if (a && a.note && a.note.trim()) L.push('Вопрос / комментарий ученика: ' + a.note.trim());
  } else return '';
  return L.join('\n');
}
function mainWordCount() {
  var ess = STAGES.filter(function (s) { return s.type === 'essay'; });
  if (ess.length) { var a = S.ans[ess[ess.length - 1].id]; return a && a.v ? words(a.v.text || '') : 0; }
  return 0;
}
function buildReport() {
  var el = clockGet(S.clock), L = [];
  L.push('СЖАТОЕ ИЗЛОЖЕНИЕ ОГЭ · ПИСЬМЕННЫЙ ПРАКТИКУМ ' + TR.num);
  L.push('Ученик: ' + (S.name || '—'));
  L.push('Практикум: № ' + TR.num + ' «' + TR.title + '»');
  L.push('Навык: ' + strip(TR.skill || ''));
  L.push('Текст: ' + TR.source.plain);
  L.push('Дата выполнения: ' + dateStr(S.finishedAt || now()) + (S.startedAt ? ' (начато ' + dateStr(S.startedAt) + ' в ' + timeStr(S.startedAt) + ')' : ''));
  L.push('Время работы: ' + fmt(el) + ' (рекомендуемое — ' + TR.minutes + ' мин' + (el > LIMIT ? ', превышение ' + fmt(el - LIMIT) : '') + ')');
  L.push('Количество слов в итоговом тексте: ' + mainWordCount() + ' (в исходном тексте — ' + TEXT_WORDS + ')');
  L.push('Выполнено заданий: ' + TASKS.filter(isDone).length + ' из ' + TASKS.length);
  if (S.handwritten) L.push('Итоговый текст написан от руки — фото страниц отправлены отдельно.');
  var sm = summary();
  if (sm.length) { L.push(''); L.push('===== КРАТКО ====='); sm.forEach(function (x) { L.push(x); }); }
  L.push(''); L.push('===== ВСЕ ОТВЕТЫ =====');
  STAGES.forEach(function (st, k) { if (k === 0 || st.type === 'final') return; var r = stageReport(st, k); if (r) { L.push(''); L.push(r); } });
  L.push(''); L.push('— сформировано практикумом, проверку выполняет преподаватель —');
  return L.join('\n');
}
function fileName() { var n = (S.name || 'ученик').replace(/[^0-9A-Za-zА-Яа-яЁё ._-]/g, '').trim().replace(/\s+/g, '_'); return 'Письменный_практикум' + TR.num + '_' + n + '_' + dateStr().replace(/\./g, '-') + '.txt'; }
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
  var rep = buildReport(), hasEssay = STAGES.some(function (s) { return s.handwrite; });
  var h = '<div class="kicker">Итог</div><h1>' + (S.finished ? 'Работа завершена 🎉' : 'Проверь и отправь работу') + '</h1>' +
    '<div class="card"><div class="uf small" style="color:var(--acc)">Письменный практикум ' + TR.num + ' · ' + esc(TR.title) + '</div>' +
    '<p style="margin:8px 0 0"><b>' + esc(S.name || '—') + '</b> · ' + dateStr(S.finishedAt || now()) + '</p>' +
    '<p class="small muted" style="margin:4px 0 0">Время: ' + fmt(clockGet(S.clock)) + ' · Слов в итоговом тексте: ' + mainWordCount() + ' · Выполнено: ' + TASKS.filter(isDone).length + ' из ' + TASKS.length + '</p>' +
    '<p class="small muted" style="margin:4px 0 0">Текст: ' + esc(TR.source.plain) + '</p></div>';
  if (!S.finished && hasEssay) {
    h += '<div class="card alt"><h3>Как ты писал(а) итоговый текст?</h3><div class="modes" style="margin-top:8px" id="how">' +
      '<button type="button" class="mode' + (!S.handwritten ? ' sel' : '') + '" data-h="0"><b>Печатал(а) здесь</b><span class="small muted">Отчёт ниже содержит все ответы.</span></button>' +
      '<button type="button" class="mode' + (S.handwritten ? ' sel' : '') + '" data-h="1"><b>Я написал(а) от руки</b><span class="small muted">Сфотографируешь все страницы и отправишь вместе с отчётом.</span></button></div></div>';
  }
  h += '<div class="card"><h3>Отчёт для преподавателя</h3><p class="small muted">Проверь, что всё на месте. Изменить ответы можно, вернувшись к заданиям через «☰».</p><div class="report" id="rep">' + esc(rep) + '</div>' +
    '<div class="row" style="margin-top:10px"><button type="button" class="btn sec" id="cpy">📋 Скопировать работу</button><button type="button" class="btn sec" id="dl">⬇ Скачать работу</button>' + (canShare() ? '<button type="button" class="btn sec" id="shr">↗ Поделиться файлом</button>' : '') + '</div></div>';
  if (S.finished) h += sendHelp();
  h += '<div class="card alt small"><b>Важно:</b> практикум ничего не отправляет сам. Работу пересылаешь ты — через Telegram, как описано ' + (S.finished ? 'выше' : 'после нажатия «Завершить работу»') + '.</div>';
  return { html: h, wire: function () {
    $('#cpy').onclick = function () { copyText(buildReport(), 'Работа скопирована — вставь её в чат с преподавателем в Telegram'); };
    $('#dl').onclick = function () { download(buildReport()); };
    var sh = $('#shr'); if (sh) sh.onclick = function () { if (!shareFile(buildReport())) download(buildReport()); };
    $$('#how .mode').forEach(function (b) { b.onclick = function () { S.handwritten = b.getAttribute('data-h') === '1'; save(); go(S.cur); }; });
    if (!S.finished) navButtons({ html: 'Завершить работу ✓', on: function () {
      if (!confirm('Завершить работу? После этого таймер остановится. Ответы останутся сохранёнными.')) return;
      clockCommit(S.clock); if (S.clock) { S.clock.frozen = clockGet(S.clock); S.clock.paused = true; }
      S.finished = true; S.finishedAt = now(); S.done.final = true; save(); beep(1200, 0.15); go(S.cur);
    } });
    else setSticky([{ html: '📋 Скопировать работу', on: function () { copyText(buildReport(), 'Работа скопирована — вставь её в чат с преподавателем в Telegram'); } }, { html: '☰', cls: 'sec', on: openMenu }]);
  } };
};
function sendHelp() {
  var h = '<div class="card"><h3>Как отправить работу преподавателю</h3>';
  if (S.handwritten) h += '<div class="okbox small" style="margin:8px 0"><b>Ты писал(а) от руки:</b><ol class="list"><li>Сфотографируй <b>все страницы</b> по порядку, при хорошем свете, без теней; текст должен читаться целиком.</li><li>Подпиши первую страницу: имя, номер практикума, дата.</li><li>Отправь фотографии преподавателю в Telegram <b>вместе с отчётом</b> (кнопка «Скопировать работу» или файл).</li></ol></div>';
  h += '<ol class="list small"><li>Нажми <b>«Скопировать работу»</b> — отчёт скопируется целиком.</li><li>Открой Telegram, чат с преподавателем, вставь текст и отправь.</li><li>Или нажми <b>«Скачать работу»</b> и прикрепи файл .txt к сообщению (на телефоне — через «Поделиться файлом», если кнопка есть).</li></ol></div>';
  return h;
}

/* ---------- запуск ---------- */
document.addEventListener('visibilitychange', function () { if (document.hidden) { if (S.clock) clockCommit(S.clock); save(); } });
window.addEventListener('pagehide', function () { if (S.clock) clockCommit(S.clock); save(); });
frame();
if (S.clock && !S.finished) clockWake(S.clock);
if (!S.started) S.cur = 0;
go(S.cur || 0);
window.__OGE = { words: words, report: buildReport, state: function () { return S; }, units: units };
})();

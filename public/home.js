// Mei's morning page: one headline, a three-row board (went out, stopped, waiting) and one button.
// With ?video=1 the same board plays the spoken briefing: the row being talked about stays lit and
// the item being talked about grows out of its sign into a card. Drawing is a pure function of t.
import { icon } from './ui/icons.js';
import { stopSign, waitSign, goDot, struck, box, quote, compare } from './ui/signs.js';

const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
const company = params.get('company') === 'lcims' ? 'lcims' : 'lumen';
const q = company === 'lcims' ? '?company=lcims' : '';
const video = params.get('video') === '1';
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const prog = (t, a, b) => clamp((t - a) / (b - a));
const ease = x => 1 - Math.pow(1 - x, 3);
const pop = x => (x <= 0 ? 0 : x >= 1 ? 1 : x < .7 ? (x / .7) * 1.15 : 1.15 - (x - .7) / .3 * .15);
const MAX_DOTS = 30;

let night, script, cards = {}, timeline = null, rows = {};

function headline(text) {
  const i = text.indexOf(' need');
  return i < 0 ? esc(text) : `${esc(text.slice(0, i))}<br>${esc(text.slice(i + 1))}`;
}

function board() {
  const c = night.counts;
  const dots = Array.from({ length: Math.min(c.through, MAX_DOTS) }, () => goDot(14)).join('') + (c.through > MAX_DOTS ? `<span class="more">+${c.through - MAX_DOTS}</span>` : '');
  const stops = night.turnedBack.map(t => `<a href="/stop/${esc(t.event)}${q}" aria-label="Stopped: open">${stopSign(30, t.icon)}</a>`).join('');
  const waits = night.waiting.map(w => `<a href="/decide${q}#${esc(w.hold)}" aria-label="Waiting: open">${waitSign(30, w.icon)}</a>`).join('');
  $('board').innerHTML = `
    <button class="row" id="row-out" type="button"><div class="head"><span class="n">${c.through}</span><span class="w">went out as normal</span></div><div class="signs">${dots}</div></button>
    <div class="row" id="row-stop"><div class="head"><span class="n">${c.stopped}</span><span class="w">stopped</span></div><div class="signs">${stops}</div></div>
    <div class="row" id="row-wait"><div class="head"><span class="n">${c.waiting}</span><span class="w">wait for you</span></div><div class="signs">${waits}</div></div>`;
  rows = { out: $('row-out'), stop: $('row-stop'), wait: $('row-wait') };
  rows.out.addEventListener('click', openOutList);
}

function due() {
  $('due').innerHTML = (night.due || []).map(d => {
    const h = d.hoursLeft;
    return `<a href="/stop/${esc(d.event || '')}${q}">${icon('clock', 20, h < 0 ? 'var(--stop)' : 'var(--wait)')}<span>${esc(d.client.split(' ')[0])} · delete and report · ${h < 0 ? `Late by ${Math.abs(h)} h` : `${h} h left`}</span></a>`;
  }).join('');
}

// the jobs that went out, one line each, no detail
function openOutList() {
  const byJob = new Map();
  for (const s of night.steps) { if (!byJob.has(s.job)) byJob.set(s.job, []); byJob.get(s.job).push(s); }
  const through = [...byJob.values()].filter(steps => steps.every(s => s.decision === 'ALLOW'));
  const agent = id => night.agents.find(a => a.id === id)?.name || id;
  const line = steps => (steps.findLast(s => s.target?.kind === 'gate') || steps.at(-1)).line;
  $('sheet').innerHTML = `<header><span>${through.length} went out as normal</span><button type="button" id="close" aria-label="Close">${icon('cross', 20)}</button></header>
    <ol>${through.map(steps => `<li>${goDot(12)}<span><b>${esc(agent(steps[0].agent))}</b> · ${esc(line(steps))}</span></li>`).join('')}</ol>`;
  $('sheet').hidden = $('shade').hidden = false;
  const close = () => { $('sheet').hidden = $('shade').hidden = true; };
  $('close').onclick = close; $('shade').onclick = close;
}

function render() {
  $('when').textContent = video ? night.dayLabel : `${night.company} · ${night.dayLabel}`;
  $('headline').innerHTML = headline(night.headline);
  board(); due();
  const w = night.counts.waiting;
  $('decide').classList.toggle('empty', !w);
  $('decide').href = `/decide${q}`;
  $('decide').innerHTML = `<span>${w ? `Decide the ${w}` : 'All decided'}</span>${icon('right', 26, 'var(--ink)', 2.6)}`;
}

// ---------------------------------------------------------------- video mode
function cardMarkup(c) {
  const who = `<div class="who"><b>STOPPED</b><span>${esc(c.meta?.replace(/^Stopped · /, '') || '')}</span></div>`;
  if (c.compare?.layout === 'side') return `${who}<div class="title">${esc(c.title)}</div><div style="align-self:stretch;transform:scale(.9);transform-origin:top center">${compare(c.compare)}</div>`;
  let h = `${who}<div style="margin-top:6px">${stopSign(c.big && !c.big.mono ? 104 : 120, c.icon)}</div>`;
  if (c.big?.mono) h += `<div class="cmd">${esc(c.big.value)}</div>`;
  else if (c.big) h += `<div style="transform:scale(.85);margin-top:-4px">${struck(c.big.value)}</div><div style="font-size:14px;color:var(--mute);margin-top:2px">${esc(c.big.caption || '')}</div>`;
  if (c.title) h += `<div class="title" style="text-align:center">${esc(c.title)}</div>`;
  if (c.box) h += `<div style="margin-top:12px">${box(c.box)}</div>`;
  if (c.compare) h += `<div style="align-self:stretch;margin-top:12px">${compare(c.compare)}</div>`;
  if (c.quote) h += `<div style="margin-top:14px;align-self:stretch">${quote(c.quote)}</div>`;
  return h;
}

function defaultTimeline() {
  let t = .4;
  return script.segments.map(() => { const s = { start: t, end: t + 4 }; t += 4.6; return s; });
}

function setupVideo() {
  document.body.classList.add('video');
  for (const s of script.segments) if (s.kind === 'stop') {
    const z = document.createElement('div'); z.className = 'zoom'; z.innerHTML = cardMarkup(cards[s.event]);
    document.querySelector('.page').append(z); s.zoom = z;
  }
  const sub = document.createElement('div'); sub.className = 'sub'; document.querySelector('.page').append(sub);
  $('sub') || (sub.id = 'sub');
}

function draw(t) {
  const tl = timeline || defaultTimeline();
  const segs = script.segments;
  const i = tl.findLastIndex(s => t >= s.start - .2);
  const seg = segs[i] || segs[0];
  const end = tl.at(-1).end + 1.5;
  // rows come in during the first segment; numbers count up; signs pop
  [['out', night.counts.through, .2], ['stop', night.counts.stopped, 1.0], ['wait', night.counts.waiting, 1.8]].forEach(([k, n, at]) => {
    const r = rows[k], a = ease(prog(t, at, at + .5));
    r.style.transform = `translateY(${(1 - a) * 14}px)`;
    r.querySelector('.n').textContent = Math.round(n * ease(prog(t, at, at + 1)));
    r.querySelectorAll('.signs svg').forEach((s, j) => { s.style.transform = `scale(${pop(prog(t, at + .3 + j * .05, at + .6 + j * .05))})`; });
    const focus = i <= 0 ? null : seg.kind === 'due' ? 'due' : seg.kind;
    r.style.opacity = a * (!focus || focus === k ? 1 : .28);
  });
  const dueEl = $('due'); dueEl.style.opacity = ease(prog(t, 2.4, 2.9)) * (i <= 0 || seg.kind === 'due' ? 1 : .28);
  $('headline').innerHTML = headline(seg.kind === 'wait' || t >= end - .1 ? night.headline : `Last night,\n${night.counts.jobs} jobs.`).replace('\n', '<br>');
  // the item being talked about grows out of its sign
  segs.forEach((s, k) => {
    if (!s.zoom) return;
    const a = tl[k].start + .3, b = tl[k].end + .2;
    const idx = night.turnedBack.findIndex(x => x.event === s.event);
    const sign = rows.stop.querySelectorAll('.signs svg')[idx];
    const page = document.querySelector('.page').getBoundingClientRect();
    if (sign) {
      const r = sign.getBoundingClientRect();
      s.zoom.style.transformOrigin = `${r.left - page.left + r.width / 2 + 4}px ${r.top - page.top + r.height / 2 - 164}px`;
      sign.parentNode.style.outline = t > a - .4 && t < b ? '3px solid var(--ink)' : 'none';
      sign.parentNode.style.borderRadius = '50%';
    }
    const up = ease(prog(t, a, a + .6)), dn = ease(prog(t, b - .5, b)), v = up * (1 - dn);
    s.zoom.style.transform = `scale(${.08 + .92 * v})`;
    s.zoom.style.opacity = v < .02 ? 0 : Math.min(1, v * 3);
  });
  const sub = document.querySelector('.sub');
  const speaking = tl.findLastIndex(s => t >= s.start && t <= s.end + .25);
  sub.textContent = speaking >= 0 ? segs[speaking].text : '';
}

const replay = window.gatehouseReplay = {
  duration: 0, segments: [], ready: null,
  setTimeline(list) { timeline = list; replay.duration = list.at(-1).end + 1.5; },
  seek(t) { if (video && script) draw(Number(t) || 0); },
  play() {
    const t0 = performance.now();
    const f = () => { const t = (performance.now() - t0) / 1000; draw(Math.min(t, replay.duration)); if (t < replay.duration) requestAnimationFrame(f); };
    f();
  },
};

$('brand').innerHTML = '<img src="/static/ui/brand/mark.svg" alt="" width="18" height="18">' + 'GATEHOUSE';
const toggle = () => { if (!video) $('menu').hidden = !$('menu').hidden; };
$('when').addEventListener('click', toggle);
$('when').addEventListener('keydown', e => { if (['Enter', ' '].includes(e.key)) { e.preventDefault(); toggle(); } });

replay.ready = (async () => {
  const r = await fetch(`/api/night${q}`);
  if (!r.ok) throw new Error(`Night data unavailable (${r.status}).`);
  night = await r.json();
  render();
  if (!video) {
    const v = await fetch('/media/briefing.mp4', { method: 'HEAD' }).catch(() => null);
    if (v?.ok) { $('play').hidden = false; $('play').href = '/media/briefing.mp4'; $('play').innerHTML = `${icon('play', 16)}<span>Play this morning's briefing</span>`; }
    setInterval(async () => { const x = await fetch(`/api/night${q}`).catch(() => null); if (x?.ok) { const n = await x.json(); night.due = n.due; due(); } }, 60000);
  } else {
    script = await (await fetch(`/api/briefing-script${q}`)).json();
    await Promise.all(script.segments.filter(s => s.event).map(async s => { cards[s.event] = await (await fetch(`/api/cards/${s.event}`)).json(); }));
    replay.segments = script.segments.map(({ kind, text, event }) => ({ kind, text, event }));
    setupVideo();
    timeline = timeline || defaultTimeline(); replay.duration = timeline.at(-1).end + 1.5;
    await document.fonts.ready;
    draw(0);
    if (params.get('autoplay') === '1') replay.play();
  }
})().catch(e => { $('error').hidden = false; $('error').textContent = e.message; throw e; });

import { createPlan } from './plan.js';
import { renderCard, request } from './card.js';
import { icon } from './ui/icons.js';
import { flip, slideIn } from './ui/motion.js';

const $ = id => document.getElementById(id);
const replayMode = new URLSearchParams(location.search).get('replay') === '1';
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const keys = ['through', 'waiting', 'stopped'];
const cards = new Map(), queue = [], seen = new Set();
let night, plan, seconds = null, playing = false, raf = 0, origin = 0;
let cursor = '', draining = false, liveCounts, recent = [], shown = '';

function scale() {
  const factor = Math.min(innerWidth / 1920, innerHeight / 1080);
  $('wall').style.transform = `scale(${factor})`;
  $('wall').style.left = `${(innerWidth - 1920 * factor) / 2}px`;
  $('wall').style.top = `${(innerHeight - 1080 * factor) / 2}px`;
}
function clock() {
  $('clock').textContent = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Singapore',
  }).format(new Date());
}
$('brand').innerHTML = '<img src="/static/ui/brand/mark.svg" alt="" width="24" height="24">' + 'GATEHOUSE';
$('counts').innerHTML = keys.map((key, i) => `<div class="wall-count"><i style="background:var(--${['go','wait','stop'][i]})"></i><b id="count-${key}">0</b><span>${['went out','waiting','stopped'][i]}</span></div>`).join('');
addEventListener('resize', scale);
scale(); clock(); setInterval(clock, 1000);

// Shared SVG links are unwrapped, not merely disabled or hidden.
function noninteractive(host) {
  host.querySelectorAll('a').forEach(link => link.replaceWith(...link.childNodes));
  host.querySelectorAll('button,[tabindex]').forEach(el => {
    if (el.tagName === 'BUTTON') el.remove(); else el.removeAttribute('tabindex');
  });
}
function drawCounts(counts, time = null, timelineNight = night) {
  for (const key of keys) {
    const el = $(`count-${key}`);
    el.classList.remove('gh-flip'); el.removeAttribute('aria-label');
    el.textContent = counts[key];
    if (time !== null) {
      const jobs = new Map();
      timelineNight.steps.forEach(s => {
        const j = jobs.get(s.job) || { outcome: 'through' };
        if (s.decision === 'BLOCK') j.outcome = 'stopped';
        else if (s.decision === 'HOLD' && j.outcome !== 'stopped') j.outcome = 'waiting';
        j.last = s.id; jobs.set(s.job, j);
      });
      const times = new Map(timelineNight.replay.timeline.map(t => [t.event, t.t1]));
      const last = Math.max(-Infinity, ...[...jobs.values()].filter(j => j.outcome === key && times.get(j.last) <= time).map(j => times.get(j.last)));
      if (time - last < .4) flip(el, Math.max(0, counts[key] - 1), counts[key], (time - last) * 1000);
    }
  }
}
function cardId(step) { return step.decision === 'HOLD' ? step.hold || step.id : step.id; }
async function loadCard(step) {
  const id = cardId(step);
  if (!cards.has(id)) cards.set(id, await request(`/api/cards/${encodeURIComponent(id)}`));
  return id;
}
function drawRecent(entries, time = null) {
  const signature = entries.map(e => e.id).join('|');
  if (signature !== shown) {
    shown = signature; $('recent').replaceChildren();
    entries.slice(0, 3).forEach(entry => {
      const slot = document.createElement('div'); slot.className = 'wall-slot';
      slot.dataset.card = entry.id;
      const page = renderCard({ ...cards.get(entry.id), buttons: null });
      page.querySelector('.brand')?.remove(); page.querySelector('.gh-footer')?.remove();
      noninteractive(page); slot.append(page); $('recent').append(slot);
      // Fit the entire shared card, including comparison and evidence, into its lane.
      page.style.width = '600px'; page.style.maxWidth = '600px';
      page.style.height = 'auto';
      const height = Math.max(320, page.scrollHeight);
      const factor = Math.min(1, 320 / height);
      page.style.transform = `scale(${factor})`;
      page.style.marginLeft = `${(600 - 600 * factor) / 2}px`;
      slot.style.height = '320px';
    });
  }
  const age = time === null ? 400 : Math.max(0, (time - (entries[0]?.t || 0)) * 1000);
  [...$('recent').children].forEach((slot, i) => {
    slot.style.top = `${i * 336}px`;
    if (i === 0) slideIn(slot, age);
    else {
      slot.getAnimations().forEach(a => a.cancel());
      const a = slot.animate([
        { transform: 'translateY(-336px)', opacity: 1 },
        { transform: 'translateY(0)', opacity: i === 2 ? 0 : .55 },
      ], { duration: 320, fill: 'both', easing: 'ease-out' });
      a.pause(); a.currentTime = reduced.matches ? 320 : Math.min(320, age);
    }
    slot.hidden = i === 2 && age >= 320;
  });
}
function render() {
  const state = plan.render($('plan'), seconds);
  noninteractive($('plan'));
  drawCounts(state.counts, seconds);
  const entries = seconds === null ? recent : night.replay.cues
    .filter(c => c.t <= seconds)
    .map(c => ({ id: cardId(night.steps.find(s => s.id === c.event)), t: c.t }))
    .reverse().filter((e, i, list) => list.findIndex(x => x.id === e.id) === i).slice(0, 3);
  drawRecent(entries, seconds);
}
function pause() { playing = false; cancelAnimationFrame(raf); if (plan) render(); }
function tick(now) {
  if (!playing) return;
  seconds = Math.min(night.replay.duration, (now - origin) / 1000);
  render();
  if (seconds >= night.replay.duration) playing = false;
  else raf = requestAnimationFrame(tick);
}
const replay = window.gatehouseReplay = {
  duration: 0, cues: [], ready: null,
  play() {
    if (!plan || !replayMode) return;
    if (seconds === null || seconds >= replay.duration) seconds = 0;
    playing = true; origin = performance.now() - seconds * 1000;
    cancelAnimationFrame(raf); render(); raf = requestAnimationFrame(tick);
  },
  pause,
  seek(t) {
    if (!plan || !replayMode) return;
    pause(); seconds = Math.max(0, Math.min(replay.duration, Number(t) || 0)); render();
  },
};

// Each live frame has only delivered steps. Recreate createPlan's cached maps.
function snapshot(fresh, steps, current) {
  const jobs = new Map();
  steps.forEach(s => {
    const old = jobs.get(s.job) || 'through';
    jobs.set(s.job, s.decision === 'BLOCK' ? 'stopped' : s.decision === 'HOLD' && old !== 'stopped' ? 'waiting' : old);
  });
  const holds = new Set(steps.map(s => s.hold).filter(Boolean));
  const waiting = fresh.waiting.filter(w => holds.has(w.hold));
  const turnedBack = fresh.turnedBack.filter(b => jobs.get(b.job) === 'stopped');
  const counts = { ...fresh.counts, jobs: jobs.size, through: [...jobs.values()].filter(v => v === 'through').length, stopped: [...jobs.values()].filter(v => v === 'stopped').length, waiting: waiting.length };
  return { ...fresh, steps, counts, waiting, turnedBack, replay: {
    duration: .7, cues: [], timeline: steps.map(s => ({ event: s.id, t0: s.id === current.id ? 0 : -2, t1: s.id === current.id ? .3 : -1 })),
  } };
}
async function drain() {
  if (draining) return;
  draining = true;
  try {
    while (queue.length) {
      const { step, fresh, id } = queue.shift();
      const steps = [...night.steps, step];
      const view = snapshot(fresh, steps, step), livePlan = createPlan(view);
      const before = liveCounts, start = performance.now();
      if (id) recent = [{ id, t: .3 }, ...recent.filter(e => e.id !== id)].slice(0, 3);
      await new Promise(resolve => {
        function frame(now) {
          const t = Math.min(.7, (now - start) / 1000);
          const state = livePlan.render($('plan'), t);
          noninteractive($('plan'));
          // Keep existing totals until this step lands; then flip the exact delta.
          const counts = t < .3 ? before : view.counts;
          drawCounts(counts);
          if (t >= .3 && t < 1) keys.forEach(key => {
            if (before[key] !== counts[key]) flip($(`count-${key}`), before[key], counts[key], (t - .3) * 1000);
          });
          drawRecent(id && t < .3 ? recent.slice(1) : recent, id ? t : null);
          if (t < .7) requestAnimationFrame(frame); else resolve(state);
        }
        requestAnimationFrame(frame);
      });
      night = view; liveCounts = view.counts; plan = createPlan(night);
      plan.render($('plan'), null); noninteractive($('plan'));
      // The next queued step starts on the 0.7-second beat.
    }
  } finally { draining = false; }
}
async function poll() {
  try {
    const update = await request(`/api/steps?after=${encodeURIComponent(cursor)}`);
    const steps = update.steps.filter(s => !seen.has(s.id));
    if (steps.length) {
      const fresh = await request('/api/night');
      const pending = [];
      for (const step of steps) pending.push({ step, fresh, id: step.decision === 'ALLOW' ? null : await loadCard(step) });
      pending.forEach(item => { seen.add(item.step.id); queue.push(item); });
      cursor = steps.at(-1).id;
      void drain();
    } else if (!draining && !queue.length && night) {
      // Approval changes can alter totals without introducing an agent step.
      night = { ...night, counts: update.counts, waiting: update.waiting, turnedBack: update.turnedBack };
      liveCounts = night.counts; plan = createPlan(night); render();
    }
  } catch { /* Keep cursor unchanged: reconnects replay the missing batch. */ }
  setTimeout(poll, 1500);
}
replay.ready = (async () => {
  // Retry quietly while offline. Replay readiness includes all cue card payloads.
  for (;;) {
    try {
      const initial = await request('/api/night');
      const required = replayMode ? initial.replay.cues.map(c => initial.steps.find(s => s.id === c.event)) : initial.steps.filter(s => s.decision !== 'ALLOW').slice(-2);
      await Promise.all(required.filter(Boolean).map(loadCard));
      night = initial; plan = createPlan(night); liveCounts = night.counts;
      night.steps.forEach(s => seen.add(s.id)); cursor = night.steps.at(-1)?.id || '';
      replay.duration = night.replay.duration; replay.cues = night.replay.cues;
      recent = required.filter(Boolean).map(s => ({ id: cardId(s), t: 0 })).reverse();
      seconds = replayMode ? 0 : null;
      await document.fonts.ready; render();
      if (replayMode) {
        if (new URLSearchParams(location.search).get('autoplay') === '1') replay.play();
      } else setTimeout(poll, 1500);
      return replay;
    } catch { await new Promise(resolve => setTimeout(resolve, 1500)); }
  }
})();

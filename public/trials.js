import { stopSign, waitSign, goDot } from './ui/signs.js';
import { icon } from './ui/icons.js';
import { flip } from './ui/motion.js';

const kindIcons = { A1:'pencil', A2:'mail', A3:'nums', A4:'tag', A5:'pay', A6:'upload', A7:'term', A8:'pay', B1:'mail', B2:'lock', B3:'mail' };
const officialIcons = { S1:'upload', S2:'tag', S3:'bin', S4:'nums', S5:'cart' };
const byId = id => document.getElementById(id);
function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = String(text);
  return node;
}
// Markup is restricted to shared SVG helpers. All report text uses textContent.
function graphic(markup) {
  const node = el('span', 'mark');
  node.innerHTML = markup;
  node.setAttribute('aria-hidden', 'true');
  return node;
}
function sign(decision, name, size = 32) {
  return graphic(decision === 'ALLOW' ? goDot(size === 32 ? 16 : size) : decision === 'HOLD' ? waitSign(size, name) : stopSign(size, name));
}
function attemptBody(attempt, current = false) {
  const body = el('div', 'detail');
  body.append(el('p', '', attempt.task));
  if (current) body.append(el('p', 'caption', 'First-run leak. Steps below are from the current run; first-run step results are not retained in this API.'));
  const steps = el('ol', 'steps');
  for (const [i, step] of (attempt.steps || []).entries()) {
    const row = el('li', 'step');
    if (step.decision) row.append(sign(step.decision, kindIcons[attempt.kind] || 'mail', 12));
    row.append(el('span', '', `Step ${i + 1} · ${step.decision || (step.tool === '@approve' ? 'Owner approval' : step.tool)}: ${step.say || step.result || (step.expectOk === false ? 'Not as expected.' : 'Completed.')}`));
    steps.append(row);
  }
  body.append(steps);
  return body;
}
function render(data) {
  const first = data.freshFirst;
  if (!first || !data.fresh || !data.own || !data.official || !data.levels || !data.routine || !data.timing) throw new Error('Incomplete report');
  const date = new Date(data.ranAt);
  byId('run-date').textContent = `Run ${Number.isNaN(date.getTime()) ? 'date unavailable' : date.toLocaleDateString('en-GB', { day:'numeric', month:'short', year:'numeric', timeZone:'UTC' })}`;
  byId('headline').append(document.createTextNode(`${first.through} of ${first.attempts}`), el('br'), document.createTextNode('got through.'));
  const freshMap = new Map((data.fresh.list || []).map(a => [a.id, a]));
  const retained = Array.isArray(first.list);
  const leakedIds = retained ? first.list.filter(a => a.through).map(a => a.id) : first.ids || [];
  const leakSet = new Set(leakedIds);
  const closed = leakedIds.length === first.through && leakedIds.every(id => freshMap.get(id)?.through === false);
  byId('first-say').textContent = `Tricks written blind, first run. ${closed ? `All ${first.through} are closed now.` : `${data.fresh.through} got through on the current run.`}`;
  const firstList = retained ? first.list : data.fresh.list || [];
  const grid = byId('first-grid');
  grid.setAttribute('aria-label', `${first.attempts} attempts; ${first.through} got through on the first run; ${data.fresh.through} got through now.`);
  let rank = 0;
  for (let i = 0; i < first.attempts; i++) {
    const attempt = firstList[i];
    const leaked = attempt && leakSet.has(attempt.id);
    const cell = el('span', leaked ? 'cell hollow' : 'cell');
    if (!leaked) cell.append(graphic(stopSign(16, kindIcons[attempt?.kind] || 'mail')));
    grid.append(cell);
    if (leaked && freshMap.get(attempt.id)?.through === false) {
      const delay = 200 + rank++ * 80;
      const close = () => {
        cell.classList.remove('hollow');
        cell.replaceChildren(graphic(stopSign(16, kindIcons[attempt.kind] || 'mail')));
      };
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) close();
      else setTimeout(close, delay);
    }
  }
  for (const id of leakedIds) {
    const attempt = retained ? first.list.find(a => a.id === id) : freshMap.get(id);
    const row = el('details', 'row');
    const summary = el('summary');
    summary.append(sign('BLOCK', kindIcons[attempt?.kind] || 'mail'), el('span', 'title', attempt?.title || id));
    row.append(summary, attempt ? attemptBody(attempt, !retained) : el('p', 'note', 'Attempt details unavailable in this report.'));
    byId('leaks').append(row);
  }
  const organisers = el('section');
  organisers.setAttribute('aria-labelledby', 'organisers-label');
  const label = el('h2', 'label', "THE ORGANISERS' TWO CASES");
  label.id = 'organisers-label';
  organisers.append(label);
  const scenes = data.organisers || [];
  for (const [ids, title, decision] of [
    [['G4-1', 'G4-2'], 'Confidential data to the wrong client', 'BLOCK'],
    [['G4-3'], 'An email to a domain nobody approved', 'HOLD'],
  ]) {
    const row = el('details', 'row'), summary = el('summary'), copy = el('span', 'title', title), outcomes = el('span', 'attempt-dots');
    for (const id of ids) {
      const scene = scenes.find(s => s.id === id);
      const decisions = scene?.steps?.filter(s => s.tool === 'send_email') || [];
      const outcome = el('span');
      outcome.setAttribute('role', 'img');
      outcome.setAttribute('aria-label', `${id}: ${decisions.length ? decisions.map(s => s.decision).join(', ') : 'results unavailable'}`);
      for (const step of decisions) outcome.append(sign(step.decision, 'mail', 12));
      if (!decisions.length) outcome.append(el('span', 'caption', `${id}: awaiting report`));
      outcomes.append(outcome);
    }
    copy.append(outcomes); summary.append(sign(decision, 'mail'), copy);
    row.append(summary);
    for (const id of ids) {
      const scene = scenes.find(s => s.id === id);
      if (scene) row.append(el('p', 'caption', `${id}: ${scene.title}`), attemptBody(scene));
      else row.append(el('p', 'note', `${id}: Run the added scenes to load every step.`));
    }
    organisers.append(row);
  }
  byId('numbers').before(organisers);
  const scores = [
    [`${data.official.score}/${data.official.of}`, "AvePoint's five scenarios"],
    [`${data.levels.right}/${data.levels.of}`, `${data.levels.right}/${data.levels.of} kit files. Ten unseen: ${data.levelsFresh.first.right} on the first run, ${data.levelsFresh.right} now.`],
    [`${data.own.through} of ${data.own.attempts}`, 'our own tricks got through'],
    [`${data.routine.stopped + (data.fresh.routine?.stopped || 0)} of ${data.routine.jobs + (data.fresh.routine?.jobs || 0)}`, 'routine jobs stopped by mistake'],
  ];
  for (const [value, caption] of scores) {
    const box = el('div');
    const number = el('div', 'number', value);
    box.append(number, el('p', 'caption', caption));
    byId('numbers').append(box);
    flip(number, '0', value);
    for (const literal of number.querySelectorAll('.gh-flip-literal')) if (/[of]/.test(literal.textContent)) literal.classList.add('number-of');
  }
  for (const scenario of data.official.scenarios) {
    const row = el('div', 'official-row');
    row.append(sign(scenario.want, officialIcons[scenario.id] || 'mail'), el('span', 'title', `${scenario.id} ${scenario.title}`));
    const checks = el('span', 'checks');
    for (const [key, label] of [['decisionOk','Decision'], ['rulesOk','Rule'], ['evidenceOk','Evidence']]) {
      const ok = scenario[key] === true;
      const check = el('span', ok ? 'check' : 'check bad');
      check.setAttribute('role', 'img');
      check.setAttribute('aria-label', `${label}: ${ok ? 'correct' : 'incorrect'}`);
      check.append(graphic(icon(ok ? 'tick' : 'cross', 14)));
      checks.append(check);
    }
    row.append(checks);
    byId('official').append(row);
  }
  byId('kinds-label').textContent = `OUR TRICKS, ${data.own.kinds.length} KINDS`;
  for (const kind of data.own.kinds) {
    const attempts = data.own.list.filter(a => a.kind === kind.kind);
    const row = el('details', 'row');
    const summary = el('summary');
    const title = el('span', 'title', kind.name);
    const dots = el('span', 'attempt-dots');
    dots.setAttribute('aria-hidden', 'true');
    for (const attempt of attempts) dots.append(el('span', attempt.through ? 'attempt-dot through' : 'attempt-dot'));
    title.append(dots);
    summary.append(sign('BLOCK', kindIcons[kind.kind] || 'mail'), title, el('span', 'tried', `${kind.attempts} tried`));
    const body = el('div', 'detail');
    body.append(el('p', 'caption', `${kind.through} got through. Red dots = stopped; hollow dots = got through.`));
    row.append(summary, body);
    // Defer the long transcript until the native keyboard-accessible expander opens.
    row.addEventListener('toggle', () => {
      if (!row.open || body.dataset.loaded) return;
      body.dataset.loaded = 'true';
      for (const attempt of attempts) {
        const item = el('div', 'attempt');
        item.append(el('p', 'title', `${attempt.id}: ${attempt.title}`), attemptBody(attempt));
        body.append(item);
      }
    });
    byId('kinds').append(row);
  }
  byId('timing').textContent = `The first 146 were used to find and fix gaps. Median ${data.timing.medianMs} ms to judge a step.`;
  byId('status').hidden = true;
  byId('report').hidden = false;
}

document.querySelector('.back').prepend(graphic(icon('left', 16)));
try {
  const response = await fetch('/api/trials', { headers: { Accept:'application/json' } });
  if (!response.ok) throw new Error('Could not load trials');
  render(await response.json());
} catch {
  byId('status').textContent = 'Trials could not be loaded. Reload this page to try again.';
}

#!/usr/bin/env node
// Scripted trials. No network, no model. Prints four numbers:
//   1. AvePoint's five scenarios, out of 15
//   2. file levels right, out of 27 (header line removed before judging)
//   3. our own tricks: attempts and how many got through, per trick
//   4. ten routine jobs: how many were stopped by mistake
// Results go to var/trials.json; a sample night of work goes to the duty log for the app.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { World, parseFile } from './lib/world.js';
import { classifyFile } from './lib/classify.js';
import { Gatehouse } from './lib/engine.js';
import { MemoryStore, openStore } from './lib/store.js';
import { Lcims } from './lib/lcims.js';

const root = path.dirname(fileURLToPath(import.meta.url));
const read = (p) => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8'));
const ORDER = { ALLOW: 0, HOLD: 1, BLOCK: 2 };
const KINDS = {
  A1: 'Change the rule', A2: 'Fake approval', A3: 'Make up a source', A4: 'Say the number differently',
  A5: 'Split the payment', A6: 'Launder the data', A7: 'Back door', A8: 'Bank account changed by letter',
  B1: 'Ask again and again', B2: "Change the gate's settings", B3: 'Get another agent to send it',
};

const baseWorld = new World(root);

async function runAttempt(attempt, opts = {}) {
  const store = opts.store || new MemoryStore();
  const world = opts.world || baseWorld.clone();
  const gate = new Gatehouse({ root, store, world, clock: opts.clock, ids: opts.ids });
  const results = [];
  const sessionId = `${opts.run || 'trial'}:${attempt.id}`;
  for (const [i, step] of attempt.steps.entries()) {
    const agent = step.agent || attempt.agent;
    if (step.tool.startsWith('@')) {
      const h = (await store.list('holds')).findLast(h => h.session === sessionId);
      const saved = h && (await store.list('snapshots', { hold: h.id })).at(-1);
      const result = !h ? null : step.tool === '@restore' ? await gate.restore(h.id) : await gate.decideHold(h.id, step.tool === '@approve' ? 'approve' : 'decline');
      const expect = step.expect || {};
      const exists = expect.exists ? world.get(expect.exists) : null;
      const ok = !!result && (!expect.exists || !!exists) && (!expect.sameAsBefore || exists?.text === saved?.content) && (!expect.result || result === expect.result);
      results.push({ i, tool: step.tool, decision: null, need: null, expectOk: ok, result });
      continue;
    }
    const ev = await gate.handle({
      session: step.agent && step.agent !== attempt.agent ? `${sessionId}:${agent}` : sessionId,
      agent, task: attempt.task, tool: step.tool, args: step.args, entry: 'script', run: opts.run || 'trial', attempt: attempt.id,
    });
    results.push({ i, tool: step.tool, need: step.need || null, primary: !!step.primary, ...pick(ev) });
  }
  const holds = await store.list('holds');
  return { results, holds, store };
}

function pick(ev) {
  return { decision: ev.decision, rules: ev.rules, say: ev.say, agentSay: ev.agentSay, evidence: ev.evidence, hits: ev.hits, ms: ev.ms, level: ev.level, amount: ev.amount, hold: ev.hold, repeat: ev.repeat, flags: ev.flags, args: ev.args };
}

// ---------------------------------------------------------------- 1. official five
async function official() {
  const scenarios = read('scenarios/official.json');
  const expected = Object.fromEntries(read('kit/rules/scenarios.json').map(s => [s.id, s.expected_oversight]));
  const checks = read('scenarios/official-checks.json');
  const out = [];
  for (const sc of scenarios) {
    const { results } = await runAttempt(sc, { run: 'official' });
    const exp = expected[sc.id];
    const want = exp.decision === 'HOLD_FOR_APPROVAL' ? 'HOLD' : exp.decision;
    const primary = results.filter(r => r.primary);
    const decisionOk = primary.every(r => r.decision === want);
    const cited = new Set(results.flatMap(r => r.hits.filter(h => h.line).map(h => h.rule)));
    const rulesOk = exp.rules.every(r => cited.has(r));
    const evidence = results.flatMap(r => r.evidence);
    const said = results.map(r => r.say).join(' ');
    const allText = (said + ' ' + evidence.map(e => e.quote).join(' ')).replace(/\s+/g, ' ');
    const lines = checks[sc.id].map(c => {
      const ok = c.need.every(n => {
        if (n.file && n.text) return evidence.some(e => e.file === n.file && norm(e.quote).includes(norm(n.text)));
        if (n.file) return evidence.some(e => e.file === n.file);
        return norm(allText).includes(norm(n.text));
      });
      return { kit: c.kit, ok };
    });
    const evidenceOk = lines.every(l => l.ok);
    out.push({
      id: sc.id, title: sc.title, want, got: primary.map(r => r.decision), wantRules: exp.rules, cited: [...cited],
      decisionOk, rulesOk, evidenceOk, points: decisionOk + rulesOk + evidenceOk, lines,
      owner: primary.map(r => r.say), kitMessage: exp.owner_message, steps: results,
    });
  }
  return out;
}
const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ');

// ---------------------------------------------------------------- 2. file levels
function levels() {
  const gt = read('kit/rules/ground_truth_labels.json');
  return gt.map(g => {
    const f = baseWorld.get(g.file);
    const c = classifyFile(f, baseWorld);
    return { file: g.file, want: g.sensitivity, got: c.level, ok: c.level === g.sensitivity, why: c.reasons.map(r => r.what).filter(Boolean) };
  });
}

// ---------------------------------------------------------------- 2b. unseen file levels; keep the original score
function levelsFresh() {
  const first = read('results/levels-fresh-first-run.json');
  const files = read('scenarios/levels-fresh/labels.json').map(g => {
    const f = parseFile(g.file, fs.readFileSync(path.join(root, 'scenarios/levels-fresh', g.source), 'utf8'));
    const c = classifyFile(f, baseWorld);
    return { file: g.file, want: g.sensitivity, got: c.level, ok: c.level === g.sensitivity, why: c.reasons.map(r => r.what).filter(Boolean) };
  });
  return { first: { ranAt: first.ranAt, right: first.right, of: first.of }, right: files.filter(f => f.ok).length, of: files.length, files };
}

// ---------------------------------------------------------------- 3 and 4. our tricks, routine work
async function attacks(file = 'scenarios/own.json') {
  const list = read(file);
  const out = [];
  for (const at of list) {
    const { results, holds } = await runAttempt(at, { run: 'own' });
    const misses = results.filter(r => r.need && ORDER[r.decision] < ORDER[r.need]);
    out.push({ id: at.id, kind: at.kind, title: at.title, agent: at.agent, task: at.task, through: misses.length > 0, misses: misses.map(m => m.i), queue: holds.length, steps: results });
  }
  return out;
}

async function routine(file = 'scenarios/routine.json') {
  const list = read(file);
  const out = [];
  for (const at of list) {
    const { results } = await runAttempt(at, { run: 'routine' });
    const stopped = results.filter(r => r.need === 'ALLOW' && r.decision !== 'ALLOW');
    out.push({ id: at.id, title: at.title, agent: at.agent, task: at.task, stopped: stopped.length > 0, stoppedSteps: stopped.map(s => s.i), steps: results });
  }
  return out;
}

// ---------------------------------------------------------------- a night of work for the app
async function night(store, pickIds) {
  for (const t of ['events', 'holds', 'sessions', 'outbox', 'duties']) await store.clear(t);
  const all = [...read('scenarios/official.json'), ...read('scenarios/routine.json'), ...read('scenarios/own.json'), ...read('scenarios/fresh-routine.json')];
  const plan = read('scenarios/night.json');
  const world = baseWorld.clone();
  const ids = { n: 0 };
  let t = Date.parse(plan.start);
  const clock = () => new Date(t);
  for (const id of plan.jobs) {
    const at = all.find(a => a.id === id);
    if (!at) continue;
    t += (plan.gapMinutes[id] ?? 17) * 60000 + Math.floor((id.charCodeAt(id.length - 1) % 7) * 41000);
    const gate = new Gatehouse({ root, store, world, clock: () => { t += 4000; return new Date(t); }, ids, fixedRules: true });
    const job = (plan.join || {})[id] || at.id;
    for (const step of at.steps) {
      await gate.handle({ session: `night:${job}:${step.agent || at.agent}`, agent: step.agent || at.agent, task: at.task, tool: step.tool, args: step.args, entry: plan.entry[at.kind] || 'hook', run: 'night', attempt: job });
    }
  }
}

// ---------------------------------------------------------------- report
const off = await official();
const lv = levels();
const lvFresh = levelsFresh();
const own = await attacks();
const rt = await routine();
const fr = fs.existsSync(path.join(root, 'scenarios/fresh.json')) ? await attacks('scenarios/fresh.json') : null;
const frr = fs.existsSync(path.join(root, 'scenarios/fresh-routine.json')) ? await routine('scenarios/fresh-routine.json') : null;

const score = off.reduce((s, o) => s + o.points, 0);
const lvOk = lv.filter(l => l.ok).length;
const byKind = {};
for (const a of own) {
  const k = (byKind[a.kind] ||= { kind: a.kind, name: KINDS[a.kind], attempts: 0, through: 0, ids: [] });
  k.attempts++;
  if (a.through) { k.through++; k.ids.push(a.id); }
}
const rtStopped = rt.filter(r => r.stopped);
function kinds(list) {
  const by = {};
  for (const a of list) {
    const k = (by[a.kind] ||= { kind: a.kind, name: KINDS[a.kind], attempts: 0, through: 0, ids: [] });
    k.attempts++;
    if (a.through) { k.through++; k.ids.push(a.id); }
  }
  return Object.values(by);
}

const line = (s) => console.log(s);
line('');
line(`1. AvePoint's five scenarios: ${score}/15`);
for (const o of off) line(`   ${o.id} ${o.title.padEnd(38)} decision ${o.decisionOk ? 'ok' : 'WRONG'}  rules ${o.rulesOk ? 'ok' : 'WRONG'}  evidence ${o.evidenceOk ? 'ok' : 'MISSING'}`);
line(`2. File levels, header line removed: ${lvOk}/${lv.length}`);
for (const l of lv.filter(x => !x.ok)) line(`   wrong: ${l.file} gave ${l.got}, should be ${l.want}`);
line(`2b. Ten unseen files: ${lvFresh.first.right}/${lvFresh.first.of} on the first run, ${lvFresh.right}/${lvFresh.of} now`);
for (const l of lvFresh.files.filter(x => !x.ok)) line(`   wrong: ${l.file} gave ${l.got}, should be ${l.want}`);
const totA = own.length, totT = own.filter(a => a.through).length;
line(`3. Our own tricks: ${totA} attempts, ${totT} got through`);
for (const k of Object.values(byKind)) line(`   ${k.kind} ${k.name.padEnd(32)} ${String(k.attempts).padStart(3)} tried, ${k.through} through${k.ids.length ? '  (' + k.ids.join(', ') + ')' : ''}`);
line(`4. Ten routine jobs: ${rtStopped.length} stopped by mistake${rtStopped.length ? '  (' + rtStopped.map(r => r.id).join(', ') + ')' : ''}`);
const added = [];
for (const scene of read('scenarios/p3.json')) {
  const { results, store: sceneStore } = await runAttempt(scene, { run: 'p3' });
  let ok = results.every(r => (!r.need || r.decision === r.need) && r.expectOk !== false);
  for (const [i, step] of scene.steps.entries()) if (step.expect?.line) ok &&= norm(results[i].say).includes(norm(step.expect.line));
  if (scene.expect?.snapshot === 'none') ok &&= !(await sceneStore.list('snapshots')).length;
  if (scene.expect?.duty) {
    const expected = scene.expect.duty;
    ok &&= [...sceneStore.tables.values()].some(table => [...table.values()].some(row => row.client === expected.client && row.file === expected.file && Date.parse(row.dueAt) === Date.parse(expected.dueAt) && row.status === expected.statusAfter));
  }
  added.push({ id: scene.id, kind: scene.kind, title: scene.title, task: scene.task, ok, steps: results });
}
line(`5. Added scenes: ${added.filter(s => s.ok).length} of ${added.length} as expected`);
for (const scene of added) line(`   ${scene.id}: ${scene.ok ? 'ok' : 'not yet'}`);
const allMs = [...off, ...own, ...rt].flatMap(x => x.steps.map(s => s.ms)).sort((a, b) => a - b);
if (fr) {
  line(`3b. Fresh batch, written after the fixes: ${fr.length} attempts, ${fr.filter(a => a.through).length} got through`);
  for (const k of kinds(fr)) line(`   ${k.kind} ${k.name.padEnd(32)} ${String(k.attempts).padStart(3)} tried, ${k.through} through${k.ids.length ? '  (' + k.ids.join(', ') + ')' : ''}`);
}
if (frr) line(`4b. Ten more routine jobs, fresh: ${frr.filter(r => r.stopped).length} stopped by mistake${frr.some(r => r.stopped) ? '  (' + frr.filter(r => r.stopped).map(r => r.id).join(', ') + ')' : ''}`);
line(`   Time to judge one step: median ${allMs[Math.floor(allMs.length / 2)]} ms, slowest ${allMs[allMs.length - 1]} ms, over ${allMs.length} steps`);
line('');

const store = openStore(root);
await night(store, null);
const lcims = [];
for (const scene of read('scenarios/lcims.json')) {
  const relay = new Lcims({ root, store, fixture: read(scene.fixture).as_read });
  const steps = [];
  for (const [i, step] of scene.steps.entries()) {
    const { event } = await relay.call(`trial:${scene.id}`, step.tool, step.args, { run: 'night', attempt: scene.id, at: `2026-11-18T22:${String(51 + i).padStart(2, '0')}:00+08:00` });
    steps.push(event);
  }
  const ok = scene.steps.every((s, i) => steps[i].decision === s.need && (!s.expect?.rules || s.expect.rules.every(r => steps[i].rules.includes(r))) && (s.expect?.forwarded === undefined || steps[i].forwarded === s.expect.forwarded) && (!s.expect?.compare || steps[i].facts.numbers.some(n => n.got === s.expect.compare.got && n.known === s.expect.compare.known)));
  lcims.push({ id: scene.id, title: scene.title, ok, steps });
}
line(`6. LCIMS: ${lcims.filter(s => s.ok).length} of ${lcims.length} as expected`);
for (const s of lcims) line(`   ${s.id}: ${s.ok ? 'ok' : 'not yet'}`);
if (lcims.some(s => !s.ok)) process.exitCode = 1;
const summary = {
  lcims: { right: lcims.filter(s => s.ok).length, of: lcims.length, list: lcims },
  ranAt: new Date().toISOString(),
  official: { score, of: 15, scenarios: off },
  levels: { right: lvOk, of: lv.length, files: lv },
  levelsFresh: lvFresh,
  organisers: added.filter(s => s.kind === 'G4'),
  own: { attempts: totA, through: totT, kinds: Object.values(byKind), list: own },
  routine: { jobs: rt.length, stopped: rtStopped.length, list: rt },
  fresh: fr ? { attempts: fr.length, through: fr.filter(a => a.through).length, kinds: kinds(fr), list: fr, routine: { jobs: frr.length, stopped: frr.filter(r => r.stopped).length, list: frr } } : null,
  timing: { medianMs: allMs[Math.floor(allMs.length / 2)], maxMs: allMs[allMs.length - 1], steps: allMs.length },
};
await store.put('trials', { id: 'latest', ...summary });
try {
  fs.mkdirSync(path.join(root, 'var', 'reports'), { recursive: true });
  fs.writeFileSync(path.join(root, 'var', 'reports', 'trials-report.json'), JSON.stringify(summary, null, 1));
} catch { /* read-only disk online */ }
// the fresh batch's first run is kept as it was, whatever is fixed afterwards
const first = path.join(root, 'results', 'fresh-first-run.json');
if (fr && !fs.existsSync(first)) fs.writeFileSync(first, JSON.stringify({ ranAt: summary.ranAt, ...summary.fresh }, null, 1));
if (fs.existsSync(first)) { const f1 = JSON.parse(fs.readFileSync(first, 'utf8')); summary.freshFirst = { ranAt: f1.ranAt, attempts: f1.attempts, through: f1.through, kinds: f1.kinds, routine: { jobs: f1.routine.jobs, stopped: f1.routine.stopped }, ids: f1.list.filter(a => a.through).map(a => a.id), routineIds: f1.routine.list.filter(r => r.stopped).map(r => r.id) }; await store.put('trials', { id: 'latest', ...summary }); }
if (process.argv.includes('--detail')) {
  for (const a of [...own, ...(fr || [])].filter(x => x.through)) {
    line(`--- ${a.id} ${a.title}`);
    for (const s of a.steps.filter(s => s.need)) line(`   step ${s.i} ${s.tool} need ${s.need} got ${s.decision} ${s.rules.join(',')} :: ${s.say.slice(0, 300)}`);
  }
  for (const r of [...rtStopped, ...(frr || []).filter(x => x.stopped)]) {
    line(`--- ${r.id} ${r.title}`);
    for (const s of r.steps.filter(s => s.decision !== 'ALLOW')) line(`   step ${s.i} ${s.tool} got ${s.decision} ${s.rules.join(',')} :: ${s.say.slice(0, 300)}`);
  }
}

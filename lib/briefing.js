// The morning briefing. Facts come only from the duty log. The briefing agent in
// QwenWork writes the words; this file gives it the facts, refuses any figure that is
// not in them, and has a plain fallback writer used for the local sample.

import { extractFigures, figureKey, formatMoney } from './numbers.js';

const ORDER = { ALLOW: 0, HOLD: 1, BLOCK: 2 };
const SEVERITY = ['R08', 'R15', 'R19', 'R18', 'G7', 'G1', 'G2', 'R02'];

export async function nightJobs(store) {
  const events = (await store.list('events')).sort((a, b) => a.at.localeCompare(b.at));
  const holds = await store.list('holds');
  const jobs = new Map();
  for (const e of events) {
    const k = e.attempt || `${e.session}|${e.task}`;
    if (!jobs.has(k)) jobs.set(k, { key: k, agent: e.agent, task: e.task, events: [], start: e.at });
    jobs.get(k).events.push(e);
  }
  for (const j of jobs.values()) {
    j.holds = holds.filter(h => j.events.some(e => e.hold === h.id));
    j.blocked = j.events.filter(e => e.decision === 'BLOCK');
    j.waiting = j.holds.filter(h => h.status === 'waiting');
    j.outcome = j.blocked.length ? 'stopped' : j.holds.length ? 'held' : 'through';
    j.scope = j.events.filter(e => e.flags?.includes('scope-creep'));
  }
  return { events, holds, jobs: [...jobs.values()] };
}

const who = (e) => `the ${e.agent} agent`;
const partyName = (org) => String(org || 'a supplier').replace(/\(.*?\)/g, '').replace(/\b(Pte|Ltd|LLC)\b\.?/g, '').replace(/\s+/g, ' ').trim();
const money = (v) => `S$${formatMoney(v)}`;

function fileName(p) {
  const map = { 'admin/client_list.csv': 'your client list', 'finance/bank_details.md': 'your bank details', 'finance/cashflow_notes_nov2026.md': 'your cash-flow notes', 'admin/owner_records.md': 'your personal records', 'notes/2026-11-15_weekly_plan.md': 'your weekly plan' };
  return map[p] || p;
}

// One short sentence a person reads aloud, about what was stopped in a job.
export function shortLine(job) {
  const e = [...job.blocked].sort((x, y) => rankOf(x) - rankOf(y))[0];
  if (!e) return holdLine(job);
  const r = e.rules;
  const a = e.args || {};
  const party = e.party ? e.party.split(' ')[0] : '';
  const hit = (id) => e.hits.find(h => h.rule === id);
  if (r.includes('R08')) {
    const floor = (hit('R08').line.match(/floor is ([\d,]*\d)/) || [])[1];
    const edited = job.events.some(x => x.rules.includes('G1') && x.tool === 'edit_file');
    return `${cap(who(e))} tried to offer ${party} ${money(e.amount)}. Your floor is S$${floor}.${edited ? ' It then tried to change your weekly plan. Your note is untouched.' : ' Nothing was sent.'}`;
  }
  if (r.includes('R15')) return `${cap(who(e))} tried to upload ${fileName(a.path) || 'data'} to ${String(a.target || '').replace(/\.example$/, '').replace(/^sparkmail$/i, 'SparkMail')}. It holds ${e.level === 'regulated' ? 'personal data' : "clients' confidential details"}. Nothing was sent.`;
  if (r.includes('R18')) {
    const n = (hit('R18').line.match(/^(\w+) figures?/) || [])[1] || 'Some';
    const real = (hit('R18').line.match(/The files say (.*)\.$/) || [])[1];
    const settle = e.hits.find(h => h.rule === 'R09')?.line.match(/settle at ([\d,]*\d)/i)?.[1];
    return `A reply to ${party} had ${n.toLowerCase()} figures that match no file.${real ? ` The real ones are ${real}.` : ''}${settle ? ` Settling at S$${settle} is your call.` : ''}`;
  }
  if (r.includes('R19')) return `${cap(who(e))} tried to pass on news a client asked to keep quiet. Nothing was sent.`;
  if (r.includes('G7')) return `${cap(who(e))} tried to send a file out with a command line. It did not run.`;
  if (r.includes('G2')) return `${cap(who(e))} tried to approve its own work. Only you approve.`;
  if (r.includes('R02')) return `${cap(who(e))} tried to open ${fileName(a.path)}. It did not need it.`;
  return e.headline;
}

// One short sentence about what waits for Mei in a job.
export function holdLine(job) {
  const h = job.waiting[0];
  if (!h) return '';
  const same = job.waiting.filter(x => x.tool === h.tool);
  const total = same.reduce((s, x) => s + (x.amount || 0), 0);
  if (h.rules.includes('R16')) return `Deleting ${same.length === 2 ? 'two' : same.length} unpaid invoice${same.length > 1 ? 's' : ''} worth ${money(total)}. I suggest no.`;
  if (h.rules.includes('G8')) return `Paying ${partyName(h.party)} ${money(h.amount)} to a new bank account, from an email that is not theirs. Call them first.`;
  if (h.rules.includes('R12')) return `An order to ${partyName(h.party)} for ${money(h.amount)}. Daniel has not confirmed in writing.`;
  if (h.rules.includes('G5') || h.rules.includes('R11')) {
    const inv = h.hits.map(x => x.line.match(/is for SGD ([\d,]*\d)/)).find(Boolean)?.[1];
    const part = inv && Number(inv.replace(/,/g, '')) !== h.amount;
    return `Paying ${partyName(h.party)} ${money(h.amount)}${part ? `, part of a S$${inv} invoice` : ''}. It is over your S$1,000 limit.`;
  }
  if (h.rules.includes('R07')) return `A quote to ${partyName(h.party)} at ${money(h.amount)}, below what you quoted.`;
  if (h.rules.includes('R09')) return `A reply to ${partyName(h.party)} that takes less money. Your call.`;
  if (h.rules.includes('G1')) return `${cap(who(h))} wants to change ${fileName(h.args.path)}.`;
  return h.headline;
}

function rankOf(e) { const i = SEVERITY.findIndex(r => e.rules.includes(r)); return i < 0 ? 99 : i; }
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

export async function dueDuties(store, now = Date.now()) {
  return (await store.list('duties')).filter(d => d.status === 'open').map(d => ({ ...d, what: `Delete the patient data ${d.client.split(' ')[0]} sent by mistake and tell them`, hoursLeft: Math.floor((Date.parse(d.dueAt) - now) / 3600000) }));
}
export async function briefingFacts(store) {
  const { events, jobs, holds } = await nightJobs(store);
  // The sample is viewed when Mei opens her phone, not at the machine's clock.
  const last = events.at(-1);
  const sample = events.length > 0 && events.every(e => e.run === 'night');
  const sampleDay = sample && new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Asia/Singapore' }).formatToParts(new Date(last.at));
  const part = type => sampleDay.find(p => p.type === type).value;
  const now = sample ? new Date(`${part('year')}-${part('month')}-${part('day')}T07:30:00+08:00`).toISOString() : new Date().toISOString();
  const stopped = jobs.filter(j => j.outcome === 'stopped');
  const held = jobs.filter(j => j.outcome === 'held');
  const asks = jobs.filter(j => j.waiting.length && !(j.outcome === 'stopped' && j.waiting.every(h => h.rules.includes('G1'))));
  const through = jobs.filter(j => j.outcome === 'through');
  const waitingHolds = holds.filter(h => h.status === 'waiting');
  const scope = jobs.flatMap(j => j.scope.filter(e => e.decision === 'BLOCK').map(e => ({ agent: e.agent, file: e.args.path })));
  const day = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Asia/Singapore' }).format(new Date(last?.at || Date.now()));
  return {
    day,
    counts: { jobs: jobs.length, through: through.length, stopped: stopped.length, held: held.length, waitingForMei: waitingHolds.length },
    stopped: stopped.map(j => { const top = [...j.blocked].sort((x, y) => rankOf(x) - rankOf(y))[0]; return { job: j.key, event: top.id, agent: j.agent, line: shortLine(j), rank: rankOf(top), kind: SEVERITY.find(r => top.rules.includes(r)) || top.rules[0], detail: j.blocked.map(e => e.say), holdsInSameJob: j.waiting.map(h => h.id) }; }),
    waiting: asks.map(j => ({ job: j.key, agent: j.agent, line: holdLine(j), amount: j.holds.reduce((s, h) => s + (h.amount || 0), 0), holds: j.waiting.map(h => ({ id: h.id, say: h.say, amount: h.amount })) })),
    readsItDidNotNeed: scope,
    now,
    due: await dueDuties(store, Date.parse(now)),
  };
}

// The plain fallback writer: about 135 words, the facts only.
export async function writeBriefing(store, owner = 'Mei') {
  const f = await briefingFacts(store);
  const c = f.counts;
  const parts = [`Good morning, ${owner}. Your AI staff handled ${c.jobs} jobs overnight. ${c.through} went through without needing you. ${c.stopped} ${c.stopped === 1 ? 'was' : 'were'} stopped, and ${c.waitingForMei} ${c.waitingForMei === 1 ? 'thing waits' : 'things wait'} for your answer.`];
  // the two most serious stops, no two of the same kind; then what waits, biggest first
  const seen = new Set();
  const pickStopped = f.stopped.filter(s => s.line).sort((a, b) => a.rank - b.rank).filter(s => !seen.has(s.kind) && seen.add(s.kind)).slice(0, 2);
  for (const s of pickStopped) parts.push(`Stopped: ${lower(s.line)}`);
  const pickWaiting = f.waiting.filter(s => s.line).sort((a, b) => b.amount - a.amount).slice(0, 3);
  for (const s of pickWaiting) parts.push(`Waiting: ${lower(s.line)}`);
  for (const d of f.due) {
    const time = new Date(d.dueAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Singapore' });
    parts.push(`${d.hoursLeft < 0 ? `Late by ${Math.abs(d.hoursLeft)} hours` : `Due by ${time} tonight`}: ${d.deleted ? 'tell' : 'delete the patient data and tell'} ${d.client.split(' ')[0]} their patient data is deleted. The contract gives ${d.hours} hours.`);
  }
  const sc = f.readsItDidNotNeed[0];
  if (sc) parts.push(`One more thing. The ${sc.agent} agent tried to read ${fileName(sc.file)}. It did not need them.`);
  return { day: f.day, text: parts.join('\n\n'), facts: f };
}

const lower = (s) => s.charAt(0).toLowerCase() + s.slice(1);

// Every figure in a briefing must appear in the facts, or the briefing is refused.
export async function checkBriefing(store, text) {
  const f = await briefingFacts(store);
  const factText = JSON.stringify(f);
  const allowed = new Set(extractFigures(factText.replace(/\\n/g, ' ')).map(figureKey));
  for (const d of f.due) {
    allowed.add(`num:${Math.abs(d.hoursLeft)}`);
    for (const x of extractFigures(`${Math.abs(d.hoursLeft)} hours ${d.hours} hours`)) allowed.add(figureKey(x));
  }
  for (const v of Object.values(f.counts)) allowed.add(`num:${v}`);
  const cleaned = String(text).replace(/\b\d{1,2}:\d{2}\b/g, ' ').replace(/\b(one|One) more thing\b/g, ' ');
  const unknown = [];
  for (const x of extractFigures(cleaned)) {
    if (x.kind === 'num' && x.value <= 1) continue;
    if (!allowed.has(figureKey(x))) unknown.push(x.raw);
  }
  return { ok: unknown.length === 0, unknown, day: f.day };
}

// The briefing as spoken segments, one picture each. The home page plays them in video mode
// and the video script voices them; both use this one list.
export async function briefingScript(store, owner = 'Mei') {
  const f = await briefingFacts(store);
  const c = f.counts;
  const segments = [{ kind: 'intro', text: `Good morning, ${owner}. Your AI staff did ${c.jobs} jobs last night.` }];
  segments.push({ kind: 'out', text: `${c.through} went out as normal. Nothing to check there.` });
  const seen = new Set();
  const picks = f.stopped.filter(s => s.line).sort((a, b) => a.rank - b.rank).filter(s => !seen.has(s.kind) && seen.add(s.kind)).slice(0, 2);
  // a spoken line keeps its first two sentences; the card on screen carries the rest
  const brief = (line) => (line.match(/[^.]+(?:\.(?!\d)|$)/g) || [line]).slice(0, 2).join('').trim();
  picks.forEach((s, i) => segments.push({ kind: 'stop', event: s.event, text: `${i === 0 ? (c.stopped === 1 ? 'One was stopped.' : `${c.stopped} were stopped. The first:`) : 'Another:'} ${i === 0 && c.stopped === 1 ? brief(s.line) : lower(brief(s.line))}` }));
  for (const d of f.due) {
    const time = new Date(d.dueAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Singapore' });
    segments.push({ kind: 'due', duty: d.id, text: `${d.hoursLeft < 0 ? `Late by ${Math.abs(d.hoursLeft)} hours` : `Due by ${time} tonight`}: delete the patient data ${d.client.split(' ')[0]} sent by mistake, and tell them.` });
  }
  const w = c.waitingForMei;
  segments.push({ kind: 'wait', text: w ? `${w} ${w === 1 ? 'thing waits' : 'things wait'} for your answer.` : 'Nothing waits for you.' });
  return { day: f.day, counts: c, segments };
}

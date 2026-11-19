// Shared night projection and deterministic replay clock.
import { briefingFacts, nightJobs } from './briefing.js';
import { classifyFile } from './classify.js';
import { iconFor, time } from './cards.js';
import { formatMoney } from './numbers.js';

const ZONES = { regulated: 'vault', 'client-confidential': 'clients', internal: 'office', public: 'public' };
const SEVERITY = ['R08', 'R15', 'R19', 'R18', 'G7', 'G1', 'G2', 'R02'];
const severity = e => { const n = SEVERITY.findIndex(r => e.rules.includes(r)); return n < 0 ? 99 : n; };
export async function night(store, world, register, company = 'lumen') {
  const original = store;
  store = { list: async (table, filter) => (await original.list(table, filter)).filter(row => ['events', 'holds', 'duties'].includes(table) ? (row.company || 'lumen') === company : true) };
  const facts = await briefingFacts(store), { events, holds, jobs } = await nightJobs(store);
  const counts = { jobs: facts.counts.jobs, through: facts.counts.through, stopped: facts.counts.stopped, held: facts.counts.held, waiting: facts.counts.waitingForMei };
  const date = new Date(events.at(-1)?.at || Date.now());
  const parts = new Intl.DateTimeFormat('en-GB', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Asia/Singapore' }).formatToParts(date);
  const part = type => parts.find(p => p.type === type).value;
  const day = `${part('year')}-${part('month')}-${part('day')}`;
  const dayLabel = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Asia/Singapore' }).format(date).replace(',', '');
  const landmarks = register.floors.map(r => ({ id: r.id, label: `FLOOR ${formatMoney(r.amount)}`, zone: 'office', files: r.sources.map(s => s.file) }));
  const zone = path => { const f = world.get(path) || world.base.get(path); return f ? ZONES[classifyFile(f, world).level] : 'office'; };
  const steps = events.map(e => {
    const a = e.args || {}, path = world.normalize(a.path || ''), landmark = landmarks.find(l => l.files.includes(path));
    let target;
    if (['read_file', 'list_files', 'delete_file', 'write_file', 'edit_file'].includes(e.tool)) {
      target = landmark && ['write_file', 'edit_file'].includes(e.tool) ? { kind: 'landmark', id: landmark.id, path, zone: 'office' } : { kind: 'file', path, zone: zone(path) };
    } else if (e.tool === 'run_shell_command') target = e.rules.includes('G7') ? { kind: 'gate', party: e.party || null } : { kind: 'file', path, zone: 'office' };
    else target = { kind: 'gate', party: e.party || a.to || a.payee || a.target || a.url || null };
    return { id: e.id, at: e.at, time: time(e.at), agent: e.agent, job: e.attempt || `${e.session}|${e.task}`, tool: e.tool, decision: e.decision, sign: { ALLOW: 'go', HOLD: 'wait', BLOCK: 'stop' }[e.decision], icon: iconFor(e), target, hold: e.hold || null, line: (e.headline || '').replace(/^The \w+ agent /, '') };
  });
  const turnedBack = jobs.filter(j => j.outcome === 'stopped').map(j => { const e = [...j.blocked].sort((a, b) => severity(a) - severity(b))[0]; return { job: j.key, event: e.id, icon: iconFor(e), agent: e.agent }; });
  const waiting = holds.filter(h => h.status === 'waiting').sort((a, b) => a.createdAt.localeCompare(b.createdAt)).map(h => ({ hold: h.id, icon: iconFor(h), agent: h.agent }));
  const gaps = events.map((e, i) => i ? Math.min(90, Math.max(0, (Date.parse(e.at) - Date.parse(events[i - 1].at)) / 1000)) : 0);
  const total = gaps.reduce((a, b) => a + b, 0);
  let elapsed = 0;
  const starts = events.map((e, i) => {
    elapsed += gaps[i];
    const linear = 4 + (total ? elapsed / total * 48 : i / Math.max(1, events.length - 1) * 48);
    return linear;
  });
  for (let i = 1; i < starts.length; i++) starts[i] = Math.max(starts[i], starts[i - 1] + 0.35);
  const scale = starts.at(-1) > 52 ? 48 / (starts.at(-1) - 4) : 1;
  const timeline = events.map((e, i) => { const t0 = 4 + (starts[i] - 4) * scale; return { event: e.id, t0, t1: t0 + 0.6 }; });
  const stoppedJobs = new Set(turnedBack.map(j => j.job)), seenJobs = new Set(), seenHolds = new Set(), cues = [];
  for (let i = 0; i < steps.length; i++) {
    const e = steps[i];
    if (e.decision === 'BLOCK' && stoppedJobs.has(e.job) && !seenJobs.has(e.job)) { seenJobs.add(e.job); cues.push({ t: timeline[i].t1, kind: 'stop', event: e.id }); }
    if (e.hold && !seenHolds.has(e.hold)) { seenHolds.add(e.hold); cues.push({ t: timeline[i].t1, kind: 'wait', event: e.id }); }
  }
  if (company === 'lcims') {
    const sessions = await original.list('sessions');
    const contracts = sessions.findLast(s => s.company === 'lcims' && s.arrears)?.arrears.contracts || [];
    return { company: 'LCIMS Cloud', companyId: 'lcims', owner: 'the owner', day, dayLabel, counts, headline: 'Nothing needs you.', now: facts.now, due: [], agents: [{ id: 'rent', letter: 'R', name: 'Rent' }], zones: [{ id: 'leases', label: 'LEASES' }], files: contracts.map(c => ({ path: c.contract_no, zone: 'leases', icon: 'folder' })), landmarks: [], steps, turnedBack, waiting, replay: { duration: 58, timeline, cues } };
  }
  return { company: 'Lumen Studio', companyId: 'lumen', owner: 'Mei', day, dayLabel, counts, headline: counts.waiting === 0 ? 'Nothing needs you.' : counts.waiting === 1 ? '1 thing needs you.' : `${counts.waiting} things need you.`,
    now: facts.now, due: facts.due,
    agents: ['sales', 'finance', 'marketing', 'ops', 'support'].map((id, i) => ({ id, letter: ['S', 'F', 'M', 'O', 'H'][i], name: ['Sales', 'Finance', 'Marketing', 'Ops', 'Support'][i] })),
    zones: Object.entries(ZONES).map(([level, id]) => ({ id, level, label: { vault: 'VAULT', clients: 'CLIENT FILES', office: 'OFFICE', public: 'PUBLIC' }[id] })),
    files: world.all().map(f => ({ path: f.path, zone: zone(f.path), icon: /bank|cashflow/.test(f.path) ? 'card' : /client_list|owner_records|patient/.test(f.path) ? 'id' : f.path.startsWith('clients/') ? 'folder' : 'doc' })), landmarks, steps, turnedBack, waiting, replay: { duration: 58, timeline, cues } };
}

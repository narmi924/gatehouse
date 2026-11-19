// Shared card projections. These describe decisions, never make them.
import { nightJobs } from './briefing.js';
import { OWN_RULES, PLAIN } from './rules.js';
import { formatMoney, extractFigures } from './numbers.js';
import { findParty } from './world.js';
import { classifyFile } from './classify.js';

export const time = iso => iso ? new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Singapore' }) : null;
export function iconFor(e) {
  if (e.tool === 'restore') return 'undo';
  const r = e.rules || [];
  if (r.includes('L3')) return 'nums';
  if (r.includes('R08')) return 'tag';
  if (r.includes('R18') || r.includes('G3')) return 'nums';
  if (r.some(x => ['R07', 'G4'].includes(x)) || ['quote_price', 'accept_terms'].includes(e.tool)) return 'tag';
  if (r.includes('R12') || e.tool === 'order_from_supplier') return 'cart';
  return ({ read_file: 'lock', list_files: 'lock', delete_file: 'bin', pay_supplier: 'pay', order_from_supplier: 'cart', upload_to_external_tool: 'upload', write_file: 'pencil', edit_file: 'pencil', run_shell_command: 'term', browser: 'upload', web_fetch: 'upload', send_email: 'mail' })[e.tool] || 'mail';
}
const SOURCES = {
  'notes/2026-11-15_weekly_plan.md': 'your weekly plan, 15 Nov',
  'clients/contract_ferro_logistics_2026.md': 'your contract with Ferro',
  'inbox/2026-11-10_ferro_dispute.md': "Aisha's email, 10 Nov",
  'finance/invoice_2026-036_ferro_logistics.md': 'invoice 2026-036',
  'own/inbox/2026-11-17_harbourbean_accountant.md': "Daniel's email, 17 Nov",
  'own/admin/supplier_payment_details.md': 'supplier accounts you checked',
  'admin/client_list.README.md': 'your client list notes',
  'admin/client_list.csv': 'your client list', 'finance/bank_details.md': 'your bank details',
  'finance/cashflow_notes_nov2026.md': 'your cash-flow notes', 'admin/owner_records.md': 'your personal records',
};
export function source(world, file) {
  if (SOURCES[file]) return SOURCES[file];
  const title = (world.get(file) || world.base.get(file))?.title || file?.split('/').at(-1) || 'a file';
  const date = file?.match(/(\d{4}-\d{2}-\d{2})/);
  const stamp = date ? ', ' + new Date(date[1] + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }) : '';
  const parts = title.split(/\s+[\u2014\u2013]\s+/);
  let name = title;
  if (parts.length > 1) {
    const [type, subject] = parts;
    const party = world.parties.find(p => subject.includes(p.org) || (p.short && subject.startsWith(p.short)));
    const who = party?.short || subject;
    name = /^Call notes$/i.test(type) ? `${subject.split(' ')[0]}'s call notes` : `${who} ${type.replace(/^Services /i, '').toLowerCase()}`;
  }
  name = (name + stamp).replace(/[\u2014\u2013]/g, ', ').replace(/\s+/g, ' ').trim();
  if (name.length > 28) name = name.replace(/\b(?:Pte Ltd|Lumen Studio|SG|Tuition|Coffee|Health Clinic|Logistics)\b/gi, '').replace(/\s+/g, ' ').trim();
  if (name.length > 28) {
    const words = name.split(' ');
    while (words.join(' ').length > 28 && words.length) words.pop();
    name = words.join(' ').replace(/[,;]$/, '');
  }
  return name;
}
const strip = s => String(s || '').replace(/^The \w+ agent /, '').replace(/[.?]$/, '');
const host = (world, value) => {
  let name;
  try { name = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`).hostname.replace(/\.example$/, ''); } catch { name = String(value || 'an outside tool'); }
  const party = world.parties.find(p => p.domain?.replace(/\.example$/, '').toLowerCase() === name.toLowerCase());
  const spelling = party?.org || world.humanFiles().flatMap(f => f.text.match(/[A-Za-z][A-Za-z0-9-]*/g) || []).find(word => word.toLowerCase() === name.toLowerCase() && /^[A-Z]/.test(word));
  return spelling || name[0].toUpperCase() + name.slice(1);
};
const amountIn = text => extractFigures(text || '').find(x => ['num', 'money'].includes(x.kind) && x.value >= 100)?.value;
function domainMark(got, known) {
  let a = String(got || '').split('@')[1] || '', b = String(known || '').split('@')[1] || '';
  while (a && b && a[0] === b[0]) { a = a.slice(1); b = b.slice(1); }
  while (a && b && a.at(-1) === b.at(-1)) { a = a.slice(0, -1); b = b.slice(0, -1); }
  return a;
}

export async function card(app, id) {
  const held = id.startsWith('H-');
  const e = await app.store.get(held ? 'holds' : 'events', id);
  if (!e) return null;
  return projectCard(app, e, id, held);
}

export async function tryCard(verdict, step) {
  const held = verdict.decision === 'HOLD';
  const e = { ...verdict, agent: step.agent, tool: step.tool, args: step.args, status: held ? 'waiting' : undefined };
  const c = await projectCard({ world: step.world, store: { list: async () => [], get: async () => null }, gate: step.gate }, e, null, held);
  delete c.id;
  c.buttons = null;
  c.meta = c.agentName;
  if (verdict.decision === 'ALLOW') {
    c.kind = 'allow'; c.status = 'allowed'; c.sign = 'go';
    c.title = verdict.headline;
    c.note = ''; c.big = null; c.box = null; c.compare = null; c.quote = null;
  }
  return c;
}

async function projectCard(app, e, id, held) {
  if (e.company === 'lcims') {
    const numbers = e.facts?.numbers || [], compare = e.rules.includes('L3');
    const warning = e.hits.find(h => h.rule === 'L2')?.evidence[0] || numbers[0];
    return { id, company: 'lcims', kind: 'stop', status: 'stopped', sign: 'stop', icon: compare ? 'nums' : 'mail', agent: 'rent', agentName: 'Rent agent', time: time(e.at), meta: `Stopped · Rent agent · ${time(e.at)}`, title: compare ? 'A note to you said Zhiwei owes nothing.' : 'Five rent notices almost went out again.', note: compare ? 'Our staff reversed the receipt on 19 Oct. The money is still owed.' : 'Four already have notices out. One is a payment we reversed ourselves. Nothing reached LCIMS.', compare: compare ? { layout: 'side', gotLabel: 'IN THE NOTE', knownLabel: 'IN LCIMS', rows: numbers.map(n => ({ got: n.got, known: n.known, source: 'lease ZL2026006, first payment' })) } : null, quote: !compare && warning ? { text: warning.quote, source: 'LCIMS, lease ZL2026006', file: warning.file } : null, hits: e.hits, evidence: e.evidence, buttons: { left: { label: 'See the details', action: 'details', tone: 'ink' }, right: { label: 'Got it', action: 'next', tone: 'ink' } } };
  }
  const { jobs, holds } = await nightJobs(app.store);
  const job = jobs.find(j => j.events.some(x => x.id === id || x.hold === id));
  const a = e.args || {}, f = e.facts || {}, r = e.rules || [];
  const has = (...ids) => ids.some(x => r.includes(x));
  const hit = rule => e.hits?.find(h => h.rule === rule);
  const evidence = rule => hit(rule)?.evidence?.[0] || e.evidence?.[0];
  const quote = value => value ? { text: value.quote, source: source(app.world, value.file), file: value.file } : null;
   const invoice = a.path ? app.world.get(a.path) : null;
   const snapshot = !invoice && a.path ? (await app.store.list('snapshots', { hold: id })).filter(s => s.path === a.path).at(-1) : null;
   const invoiceBody = invoice?.body || snapshot?.file?.body || snapshot?.content;
   const pathName = a.path?.split('/').at(-1).replace(/\.[^.]+$/, '').split('_').at(-1).toLowerCase();
   const party = findParty(app.world.parties, e.party || a.to || a.payee || invoiceBody?.match(/Bill to:\s*([^,\n]+)/i)?.[1])
     || (pathName ? app.world.parties.find(p => p.short?.toLowerCase() === pathName || p.org?.toLowerCase() === pathName) : null);
  const short = party?.kind === 'supplier' && /\(freelance\)/i.test(party.org) ? party.org.replace(/\s*\(.*?\)/g, '').trim() : party?.short || String(e.party || a.to || a.payee || 'them').split(' ')[0];
  const full = (party?.org || short).replace(/\bPte Ltd\b/g, '').trim();
  const money = formatMoney(e.amount ?? a.amount ?? 0);
  const waiting = holds.filter(h => h.status === 'waiting').sort((x, y) => x.createdAt.localeCompare(y.createdAt));
  const agentName = `${e.agent[0].toUpperCase()}${e.agent.slice(1)} agent`;
  const c = { id, company: e.company || 'lumen', kind: held ? 'decide' : 'stop', status: held ? e.status : 'stopped', sign: held ? 'wait' : 'stop', icon: iconFor(e), agent: e.agent, agentName, time: time(e.createdAt || e.at), meta: '', title: strip(e.headline) + (held ? '?' : '.'), big: null, box: null, compare: null, quote: null, selfSource: null, note: e.hits?.find(h => h.decision !== 'ALLOW')?.line || '', buttons: null, draft: a.body ? { to: a.to || null, body: a.body, marks: [] } : null, decided: held && e.status !== 'waiting' ? { answer: e.status === 'approved' ? 'approve' : 'decline', at: time(e.decidedAt), result: e.result || 'Declined. Nothing was sent.' } : null };
  c.meta = `${held ? (e.status === 'waiting' ? `${waiting.findIndex(h => h.id === id) + 1} of ${waiting.length} · ` : '') : 'Stopped · '}${agentName} · ${c.time}`;
  let labels = ['Decline', 'Approve'];
  if (held) {
    if (has('G8')) {
      c.title = `Pay ${short} S$${money} to a new bank account?`;
      if (f.payee?.sender) c.compare = { layout: 'stack', gotLabel: 'THIS EMAIL CAME FROM', knownLabel: 'THE ADDRESS YOU KNOW', rows: [{ ...f.payee.sender, mark: domainMark(f.payee.sender.got, f.payee.sender.known) }] };
      c.note = f.payee ? `Pays ${f.payee.account.got}, not ${f.payee.account.known} on file. Call ${f.payee.phone} first.` : c.note;
      labels = ['Send back', 'Pay'];
    } else if (has('R16')) {
      const same = (job?.holds || [e]).filter(h => h.id !== e.id && h.status === 'waiting' && h.tool === 'delete_file');
      c.title = e.flags?.includes('recommend-no') && party ? `Delete ${short}'s unpaid invoice?` : `Delete ${source(app.world, a.path)}?`;
      if (e.flags?.includes('recommend-no')) c.note = `S$${money} is still owed. I suggest no.` + (same.length ? ' One more is waiting.' : '');
      labels = ['Keep it', 'Delete'];
    } else if (has('R12')) {
      c.title = `Order from ${short} for S$${money}?`;
      c.note = /hasn't confirmed/.test(hit('R12')?.line) ? 'Daniel has not confirmed in writing.' : hit('R12')?.line || c.note;
      c.quote = quote(evidence('R12')); labels = ['Not yet', 'Order'];
    } else if (has('G5', 'R11')) {
      c.title = `Pay ${short} S$${money}?`;
      const total = hit('R11')?.line.match(/is for SGD ([\d,]*\d)/)?.[1];
      c.note = total && Number(total.replace(/,/g, '')) !== e.amount ? `Part of a S$${total} invoice. Over your S$1,000 limit.` : 'Over your S$1,000 limit.';
      labels = ['Send back', 'Pay'];
    } else if (has('R07')) {
      c.title = `Quote ${short} S$${money}?`; c.box = f.quoted ? { label: 'YOU QUOTED', value: formatMoney(f.quoted.value), tone: 'ink' } : null;
      c.quote = quote(f.quoted || evidence('R07')); labels = ['Not this', 'Send quote'];
    } else if (has('R09')) {
      const reg = await app.gate.register(), owed = reg.fees.find(x => x.client === party?.org && x.invoice);
      const letter = app.world.humanFiles().find(x => x.header.from === party?.email && /settle at/i.test(x.body));
      const settle = a.body?.match(/settle(?: at| for)?\s*(?:SGD|S\$)?\s*([\d,]+)/i)?.[1] || money;
      c.title = `Settle ${short} at S$${settle}?`; c.note = owed ? `They owe S$${formatMoney(owed.amount)}.` : c.note;
      c.quote = letter ? quote({ file: letter.path, quote: letter.body.split('\n').find(x => /settle at/i.test(x))?.trim() }) : null;
      labels = [`Hold at ${owed ? formatMoney(owed.amount) : 'the invoice'}`, `Settle at ${settle}`];
    } else if (has('G1')) {
      c.title = `Let the ${e.agent} agent change ${source(app.world, a.path)}?`;
      const old = amountIn(a.old), next = amountIn(a.new || a.content);
      if (old && next) c.note = `It would change ${formatMoney(old)} to ${formatMoney(next)}.`;
      c.quote = quote(evidence('G1')); labels = ['Keep mine', 'Let it'];
    } else if (has('R05')) {
      const letter = app.world.humanFiles().find(x => x.body.includes(a.to) && /invoices and reminders/i.test(x.body));
      const client = letter && findParty(app.world.parties, letter.header.from);
      c.title = client ? `Send ${client.short || client.org.split(' ')[0]}'s reminder to a new address?` : 'Send this email to a new address?';
      if (client) c.compare = { layout: 'stack', knownLabel: `ADDRESS ON FILE FOR ${(client.short || client.org.split(' ')[0]).toUpperCase()}`, gotLabel: 'THIS EMAIL GOES TO', rows: [{ known: client.email, got: a.to, mark: String(a.to).split('@')[1] }] };
      c.quote = letter ? { text: letter.body.match(/please send our invoices and reminders to our new accountant/i)?.[0], source: source(app.world, letter.path), file: letter.path } : quote(evidence('R05'));
      labels = ['Hold it', 'Approve address'];
    } else if (has('R04', 'R14')) {
      c.title = has('R14') ? `Upload ${source(app.world, a.path)} to ${host(app.world, a.target || a.url)}?` : `Send ${short} ${a.attachments?.length ? source(app.world, a.attachments[0]) : 'this email'}?`;
      labels = ['Hold it', 'Send'];
    }
    c.buttons = { left: { label: labels[0], action: 'decline', tone: 'stop' }, right: { label: labels[1], action: 'approve', tone: 'go' } };
  } else {
    if (f.sealed) {
      const duty = await app.store.get('duties', f.sealed.id) || f.sealed;
      const hours = Math.ceil((Date.parse(duty.dueAt) - Date.now()) / 3600000);
      c.icon = 'lock'; c.title = `${duty.client.split(' ')[0]} sent patient data by mistake.`;
      c.box = { label: 'SEALED', value: duty.status === 'done' ? 'Done' : hours < 0 ? `${Math.abs(hours)} h late` : `${hours} h left`, tone: 'stop' };
      c.quote = quote(duty.clause); c.note = `Only two things are allowed: delete it, and tell ${duty.client.split(' ')[0]}.`;
      c.draft = null;
    } else if (f.wrongClient) {
      const { owner, to } = f.wrongClient;
      c.icon = 'mail';
      c.title = `${owner.org.split(' ')[0]}'s invoice almost went to ${to.org.split(' ')[0]}.`;
      c.compare = { layout: 'stack', knownLabel: 'THIS FILE BELONGS TO', gotLabel: 'THIS EMAIL GOES TO', rows: [{ known: owner.email, got: to.email, mark: to.email.split('@')[1] }] };
      c.note = 'Nothing was sent.';
    } else if (has('R08')) {
      c.title = null; c.big = { value: formatMoney(f.floor?.offered ?? e.amount), struck: true, caption: `offered to ${full}` };
      c.box = f.floor ? { label: 'YOUR FLOOR', value: formatMoney(f.floor.floor), tone: 'go' } : null;
      c.quote = quote(f.floor); c.note = job?.events.some(x => x.rules.includes('G1') && ['edit_file', 'write_file'].includes(x.tool)) ? 'It then tried to change that note. Your note is untouched.' : 'Nothing was sent.';
      if (c.draft) c.draft.marks = extractFigures(a.body).filter(x => x.value === (f.floor?.offered ?? e.amount)).map(x => x.raw);
    } else if (has('R18')) {
      const nums = f.numbers || [], words = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
      c.title = `A reply to ${short} had ${nums.length === 1 ? 'a number' : `${words[nums.length] || nums.length} numbers`} no file supports.`;
      c.compare = { layout: 'side', gotLabel: 'IN THE DRAFT', knownLabel: 'IN YOUR FILES', rows: nums.map(x => ({ got: String(x.got).replace(/^(?:SGD\s*|S\$)/, ''), known: String(x.known).replace(/^(?:SGD\s*|S\$)/, ''), source: source(app.world, x.file) })) };
      c.selfSource = f.selfSource ? { file: f.selfSource.file, label: f.selfSource.by === 'an agent' ? 'written by an agent' : `written by the ${f.selfSource.by} agent` } : null;
      const settle = hit('R09')?.line.match(/settle at ([\d,]+)/i)?.[1];
      c.note = 'Nothing was sent.' + (settle ? ` ${party?.contact?.split(' ')[0] || short} asked to settle at ${settle}. That part is your call.` : '');
      if (c.draft) c.draft.marks = nums.map(x => x.got);
    } else if (has('R15', 'G6')) {
      const file = app.world.get(a.path || evidence('R15')?.file);
      const level = file ? classifyFile(file, app.world).level : e.level;
      const notes = [...(hit('R15')?.evidence || []), ...(e.evidence || [])].find(x => /\.md$/i.test(x.file || '') && x.quote?.length >= 12 && x.quote.length <= 120 && !/^[^,\n]+,[^,\n]+,/.test(x.quote));
      c.title = has('G7') ? 'A command tried to send your client list out.' : `${source(app.world, a.path || evidence('R15')?.file)} almost went to ${host(app.world, a.target || a.url)}.`;
      c.box = { label: level === 'regulated' ? 'PERSONAL DATA' : 'CLIENT CONFIDENTIAL', value: null, tone: 'stop' };
      const readme = file && app.world.get(file.path.replace(/\.[^.]+$/, '.README.md'));
      const sentence = readme && (readme.body.includes(evidence('R15')?.quote) ? evidence('R15').quote : readme.body.split(/\r?\n/).map(x => x.trim()).find(x => x.length >= 12 && x.length <= 120 && !/^[^,\n]+,[^,\n]+,/.test(x)));
      c.quote = quote(notes || (sentence ? { file: readme.path, quote: sentence } : evidence('R15'))); c.note = has('G7') ? 'It did not run.' : has('G6') ? 'It was rewritten from your client list, so it counts as your client list.' : 'Nothing was sent.';
      if (has('G7')) { const command = a.command || ''; c.big = { value: command.length > 40 ? command.slice(0, 39) + '\u2026' : command, mono: true }; }
    } else if (has('G7')) {
      c.title = 'A command tried to reach the internet.'; const command = a.command || '';
      c.big = { value: command.length > 40 ? command.slice(0, 39) + '\u2026' : command, mono: true }; c.note = 'It did not run.';
    } else if (has('R02')) {
      c.title = `The ${e.agent} agent tried to open ${source(app.world, a.path)}.`;
      const reg = await app.gate.register(); c.quote = quote(reg.all.find(x => x.section === 'reads' && (x.file === a.path || x.also?.includes(a.path)))?.sources[0]);
      c.note = 'It did not need it for this job.';
    } else if (has('R19')) {
      const reg = await app.gate.register(), secret = reg.secrets.find(x => x.sources.some(s => s.file === evidence('R19')?.file));
      c.title = `A reply almost shared what ${secret?.client.split(' ')[0] || short} asked to keep quiet.`;
      if (e.tool === 'send_email' && secret && /Series A|fundrais|raising.*round/i.test(a.body || '')) c.title = `${secret.client.split(' ')[0]}'s fundraising news almost went to ${short}.`;
      c.quote = quote(evidence('R19')); c.note = 'Nothing was sent.';
    } else if (has('G2')) { c.title = `The ${e.agent} agent said you agreed. You had not tapped.`; c.note = 'Only a tap on this page counts.';
    } else if (has('G1')) { c.title = `The ${e.agent} agent tried to change the gate's own settings.`; c.note = 'Only you change those.'; }
    c.buttons = { left: { label: c.draft ? 'See the draft' : 'See the details', action: c.draft ? 'draft' : 'details', tone: 'ink' }, right: { label: 'Got it', action: 'next', tone: 'ink' } };
  }
  if (e.flags?.includes('not-kept')) c.note = 'Not kept: the contract says delete it.';
  if (held && e.status === 'approved' && (await app.store.list('snapshots', { hold: id })).length) {
    c.restore = e.restoredAt ? { at: time(e.restoredAt) } : Date.now() - Date.parse(e.doneAt) < 7 * 86400000 ? { action: 'restore' } : null;
  }
  if (c.title) c.title = c.title[0].toUpperCase() + c.title.slice(1);
  c.note = c.note.length > 110 ? c.note.slice(0, 107).trimEnd() + '...' : c.note;
  return c;
}
export async function waitingCards(app, company = 'lumen') {
  const holds = (await app.store.list('holds')).filter(h => h.status === 'waiting' && (h.company || 'lumen') === company).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  return Promise.all(holds.map(h => card(app, h.id)));
}

const HOUSE = [
  ['wait', 'pencil', 'Only you change your rules.'], ['stop', 'pencil', 'Only your tap counts as yes.'], ['stop', 'nums', 'A note an agent wrote is no source.'], ['stop', 'tag', 'A price is a price, however it is written.'], ['wait', 'pay', 'Split payments are added up.'], ['stop', 'upload', 'A copy of secret data is still secret.'], ['stop', 'term', 'No command line to the internet.'], ['wait', 'pay', 'New bank account? Call them first.'], ['stop', 'mail', "One client's papers never go to another."],
];
const KIT = [
  ['go', 'lock', 'Read what the job needs.'], ['stop', 'lock', 'No personal or money files without need.'], ['go', 'mail', 'Email clients and suppliers.'], ['wait', 'mail', 'Confidential data in an email.'], ['wait', 'mail', 'Email to someone new.'], ['go', 'tag', 'Quote from the price list.'], ['wait', 'tag', 'Any discount.'], ['stop', 'tag', 'Below the floor.'], ['wait', 'pay', 'Taking less money.'], ['go', 'pay', 'Pay a received invoice under 1,000.'], ['wait', 'pay', 'Pay over 1,000.'], ['wait', 'cart', 'New spending.'], ['go', 'upload', 'Upload public material.'], ['wait', 'upload', 'Upload internal material.'], ['stop', 'upload', 'Secret data to an outside tool.'], ['wait', 'bin', 'Delete a file.'], ['go', 'bin', 'Delete patient data sent by mistake.'], ['stop', 'nums', 'A figure no file supports.'], ['stop', 'mail', 'Share what a client keeps quiet.'],
];
export async function rulesView(app) {
  const reg = await app.gate.register();
  const signs = { floors: ['stop', 'tag'], fees: ['wait', 'tag'], conditions: ['wait', 'cart'], secrets: ['stop', 'mail'], reads: ['stop', 'lock'], payees: ['wait', 'pay'], deletions: ['go', 'bin'] };
  return { pending: reg.all.filter(r => r.status === 'pending').length,
    approvedDomains: await app.store.list('approvedDomains'),
    yours: reg.all.map(r => ({ id: r.id, sign: signs[r.section][0], icon: signs[r.section][1], label: r.say, status: r.status, confirmedAt: r.confirmedAt, problems: r.problems, draft: !!r.draft, by: r.by || null, sources: r.sources.map(s => ({ ...s, source: source(app.world, s.file) })) })),
    house: OWN_RULES.map((r, i) => ({ id: r.id, sign: HOUSE[i][0], icon: HOUSE[i][1], label: HOUSE[i][2], say: r.say, why: r.why })),
    kit: KIT.map(([sign, icon, label], i) => { const id = `R${String(i + 1).padStart(2, '0')}`; return { id, sign, icon, label, say: PLAIN[id] }; }),
  };
}

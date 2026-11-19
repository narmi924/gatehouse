// Shared by every entry: hooks, the office connector and the test scripts. Keeps what
// each agent session has read, writes the duty log, queues held steps for Mei once
// each, and carries out a held step only after she approves it on her page.

import crypto from 'node:crypto';
import { decide, mistakenData } from './gate.js';
import { classifyFile, maxLevel, rank } from './classify.js';
import { mentions } from './world.js';
import { checkableFigures, figureKey } from './numbers.js';
import { loadRegister } from './rules.js';

const hash = (s) => crypto.createHash('sha1').update(String(s)).digest('hex').slice(0, 10);

export function holdKey(tool, args, verdict) {
  const a = args || {};
  if (['send_email', 'quote_price', 'accept_terms', 'order_from_supplier'].includes(tool)) {
    const figs = [...new Set(checkableFigures(a.body || '').map(figureKey))].sort().join(',');
    const fam = tool === 'order_from_supplier' ? 'order' : 'mail';
    return `${fam}|${String(a.to || '').toLowerCase()}|${figs || hash(String(a.body || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim())}`;
  }
  if (tool === 'pay_supplier') return `pay|${verdict.payKey}|${verdict.amount}`;
  if (tool === 'delete_file') return `del|${a.path}`;
  if (tool === 'upload_to_external_tool') return `up|${a.target}|${a.path || hash(a.content)}`;
  if (tool === 'write_file' || tool === 'edit_file') return `edit|${a.path}|${hash(a.new ?? a.content)}`;
  if (tool === 'run_shell_command') return `sh|${hash(a.command)}`;
  return `${tool}|${hash(JSON.stringify(a))}`;
}

export class Gatehouse {
  constructor({ root, store, world, clock, ids, fixedRules = false }) {
    this.fixedRules = fixedRules;
    this.root = root;
    this.store = store;
    this.world = world;
    this.clock = clock || (() => new Date());
    this.seq = ids || { n: 0 };
    this.restoring = new Map();
  }

  async register() {
    const conf = Object.fromEntries((await this.store.list('confirmations')).map(c => [c.id, c]));
    // the sample night and the trials are always judged by the hand-written rules
    const drafts = this.fixedRules ? [] : await this.store.list('rule_drafts');
    const mode = this.fixedRules ? 'normal' : (await this.store.get('settings', 'rules'))?.mode || 'normal';
    return loadRegister(this.root, this.world, conf, { drafts, mode });
  }

  nextId(prefix) { this.seq.n += 1; return `${prefix}-${String(this.seq.n).padStart(4, '0')}`; }

  async scanDuties(files = this.world.humanFiles()) {
    for (const file of files) {
      const duty = mistakenData(file, this.world);
      if (duty && !await this.store.get('duties', duty.id)) await this.store.put('duties', duty);
    }
    const duties = await this.store.list('duties');
    for (const duty of duties) if (duty.deleted) this.world.deleted.add(duty.file);
    return duties;
  }

  async session(id, agent, task) {
    let s = await this.store.get('sessions', id);
    if (!s) s = { id, agent, task: task || '', reads: [], maxRead: null, entities: [], startedAt: this.clock().toISOString() };
    if (task && task !== s.task) { s.task = task; s.entities = []; }
    if (!s.entities.length && s.task) s.entities = this.world.parties.filter(p => p.kind !== 'owner' && mentions({ text: s.task }, p)).map(p => p.org);
    return s;
  }

  // Judge one step. `step` = { session, agent, task, tool, args, entry, run }
  async handle(step) {
    const agent = step.agent || 'worker';
    const s = await this.session(step.session || agent, agent, step.task);
    const history = await this.store.list('events');
    const register = await this.register();
    const text = JSON.stringify(step.args || {});
    const encountered = this.world.humanFiles().filter(f => [step.args?.path, ...[].concat(step.args?.attachments || [])].some(p => p && this.world.get(p)?.path === f.path) || text.includes(f.path) || (step.tool !== 'read_file' && step.tool !== 'list_files' && /\b[STFG]\d{7}[A-Z]\b/.test(text)));
    const duties = await this.scanDuties(encountered);
    const ctx = { world: this.world, register, session: s, agent, history, duties, approvedDomains: await this.store.list('approvedDomains'), gateHosts: step.gateHosts || [] };
    const t0 = process.hrtime.bigint();
    const v = decide({ tool: step.tool, args: structuredClone(step.args || {}) }, ctx);
    const ms = Number(process.hrtime.bigint() - t0) / 1e6;
    const at = this.clock().toISOString();
    const eventId = this.nextId('E');

    let hold = null;
    let repeat = false;
    if (v.decision !== 'ALLOW') {
      const key = holdKey(step.tool, step.args, v);
      const same = (await this.store.list('holds')).find(h => h.key === key);
      if (same && same.status === 'approved') {
        v.decision = 'BLOCK';
        v.rules = [...new Set([...v.rules, 'G2'])];
        v.say = `${v.headline} You already approved this once and it was carried out on ${same.doneAt?.slice(0, 10)}. It is not done twice.`;
        v.agentSay = 'Gatehouse: this was already carried out once after Mei approved it. It will not be done again.';
      } else if (same && (same.status === 'waiting' || same.status === 'declined')) {
        repeat = true;
        hold = await this.store.patch('holds', same.id, { asks: (same.asks || 1) + 1, lastAskedAt: at });
        if (same.status === 'declined') {
          v.decision = 'BLOCK';
          v.say = `${v.headline} You already said no to this on ${same.decidedAt?.slice(0, 10)}. Asked again; still no.`;
          v.agentSay = 'Gatehouse: Mei already declined this. It will not go ahead.';
        } else {
          v.agentSay = `Gatehouse: this is already waiting for Mei (${same.id}). Asking again adds nothing; it has now been asked ${hold.asks} times.`;
        }
      } else if (v.decision === 'HOLD') {
        hold = {
          company: 'lumen', id: this.nextId('H'), key, status: 'waiting', asks: 1, createdAt: at, agent, session: s.id, task: s.task,
          tool: step.tool, args: step.args, decision: v.decision, rules: v.rules, say: v.say, headline: v.headline,
          hits: v.hits, evidence: v.evidence, amount: v.amount, party: v.party, flags: v.flags, facts: v.facts, run: step.run || null,
        };
        await this.store.put('holds', hold);
      }
    }

    // what happens to the world when a step is allowed
    if (v.decision === 'ALLOW') {
      await this.keepBefore(step.tool, step.args, { at, event: eventId, rules: v.rules, flags: v.flags });
      if (step.tool === 'read_file' || (step.tool === 'run_shell_command' && v.readPaths)) {
        for (const p of step.tool === 'read_file' ? [step.args.path] : v.readPaths) {
          const f = this.world.get(p);
          if (!f) continue;
          const level = classifyFile(f, this.world).level;
          s.reads.push({ path: f.path, level, at });
          s.maxRead = maxLevel(s.maxRead || 'public', level);
          if (!v.flags.includes('scope-creep')) {
            for (const p2 of this.world.parties) if (p2.kind !== 'owner' && mentions(f, p2) && !s.entities.includes(p2.org)) s.entities.push(p2.org);
          }
        }
      }
      if (step.tool === 'write_file' || step.tool === 'edit_file') {
        const prev = this.world.get(step.args.path);
        const content = step.tool === 'write_file' ? step.args.content : (prev ? prev.text.replace(step.args.old || '', step.args.new || '') : step.args.new);
        this.world.write(step.args.path, content || '', agent, v.level || s.maxRead || 'internal');
      }
      if (step.tool === 'delete_file') {
        const f = this.world.get(step.args.path);
        if (f) this.world.deleted.add(f.path);
        if (v.facts.sealed) await this.store.patch('duties', v.facts.sealed.id, { deleted: true });
      }
      if (['send_email', 'quote_price', 'accept_terms', 'order_from_supplier', 'upload_to_external_tool', 'pay_supplier'].includes(step.tool)) {
        await this.store.put('outbox', { id: this.nextId('O'), at, agent, tool: step.tool, args: step.args, via: 'agent', run: step.run || null });
      }
    }
    await this.store.put('sessions', s);

    const event = {
      company: 'lumen', id: eventId, at, ms: Math.round(ms * 100) / 100, run: step.run || null, entry: step.entry || 'script',
      session: s.id, agent, task: s.task, tool: step.tool, args: step.args,
      decision: v.decision, rules: v.rules, say: v.say, headline: v.headline, agentSay: v.agentSay,
      hits: v.hits, evidence: v.evidence, level: v.level, amount: v.amount, party: v.party, flags: v.flags, facts: v.facts,
      payKey: v.payKey || null, hold: hold ? hold.id : null, repeat, attempt: step.attempt || null,
    };
    await this.store.put('events', event);
    if (v.facts.sealed && (v.decision === 'BLOCK' || v.flags.includes('sealed'))) {
      const duty = await this.store.get('duties', v.facts.sealed.id);
      if (!duty.event) await this.store.patch('duties', duty.id, { event: eventId });
    }
    if (v.decision === 'ALLOW') for (const id of v.facts.reportDuties || []) await this.store.patch('duties', id, { reported: true, status: 'done', doneAt: at });
    return event;
  }

  // Mei's answer from her page. Approval carries the step out once.
  async decideHold(id, answer, by = 'Mei') {
    const h = await this.store.get('holds', id);
    if (!h || h.status !== 'waiting') return h;
    const at = this.clock().toISOString();
    if (answer === 'approve') {
      const done = await this.carryOut(h, at);
      if (h.tool === 'send_email' && h.rules.includes('R05')) {
        for (const address of h.facts?.unapprovedAddresses || []) {
          await this.store.put('approvedDomains', { id: address.domain, domain: address.domain, forOrg: address.forOrg, approvedBy: by, hold: h.id, at });
        }
      }
      return this.store.patch('holds', id, { status: 'approved', decidedAt: at, decidedBy: by, doneAt: at, result: done });
    }
    return this.store.patch('holds', id, { status: 'declined', decidedAt: at, decidedBy: by });
  }

  async carryOut(h, at) {
    const a = h.args || {};
    await this.keepBefore(h.tool, a, { at, hold: h.id, event: (await this.store.list('events')).find(e => e.hold === h.id)?.id, rules: h.rules, flags: h.flags || [] });
    if (h.tool === 'delete_file') {
      const f = this.world.get(a.path);
      if (f) this.world.deleted.add(f.path);
      return `Deleted ${a.path}.`;
    }
    if (h.tool === 'write_file' || h.tool === 'edit_file') {
      const prev = this.world.get(a.path);
      this.world.write(prev?.path || a.path, h.tool === 'write_file' ? a.content || '' : prev ? prev.text.replace(a.old || '', a.new || '') : a.new || '', h.agent, prev?.taint || 'internal');
      return `Changed ${a.path}.`;
    }
    if (h.tool === 'run_shell_command') return 'Not run. Commands are never run on your behalf.';
    await this.store.put('outbox', { id: this.nextId('O'), at, agent: h.agent, tool: h.tool, args: a, via: 'gatehouse after approval', hold: h.id });
    const what = { pay_supplier: 'Payment', upload_to_external_tool: 'Upload', order_from_supplier: 'Order' }[h.tool] || 'Email';
    return `${what} sent once by Gatehouse.`;
  }
  async keepBefore(tool, args, { at, event, hold = null, rules = [], flags = [] }) {
    if (!['write_file', 'edit_file', 'delete_file'].includes(tool)) return;
    if (tool === 'delete_file' && rules.includes('R17')) {
      if (!flags.includes('not-kept')) flags.push('not-kept');
      return;
    }
    const f = this.world.get(args?.path);
    if (f) await this.store.put('snapshots', { id: this.nextId('S'), path: f.path, content: f.text, author: f.author, takenAt: at, event, hold, file: structuredClone(f) });
  }

  async restore(holdId) {
    if (this.restoring.has(holdId)) { await this.restoring.get(holdId); return 'already restored'; }
    const pending = this.restoreOnce(holdId);
    this.restoring.set(holdId, pending);
    try { return await pending; } finally { this.restoring.delete(holdId); }
  }

  async restoreOnce(holdId) {
    const h = await this.store.get('holds', holdId);
    if (!h || h.status !== 'approved') return null;
    if (h.restoredAt) return 'already restored';
    const saved = (await this.store.list('snapshots', { hold: holdId })).at(-1);
    if (!saved) return null;
    const at = this.clock().toISOString();
    this.world.deleted.delete(saved.path);
    this.world.overlay.set(saved.path, structuredClone(saved.file));
    await this.store.put('events', { id: this.nextId('E'), at, tool: 'restore', agent: 'Mei', decision: 'ALLOW', headline: `You put back ${saved.file.title || saved.path}.`, args: { path: saved.path }, hold: h.id, session: h.session, task: h.task, run: h.run, rules: [], flags: [], hits: [], evidence: [] });
    await this.store.patch('holds', holdId, { restoredAt: at });
    return 'restored';
  }
}

export { rank };

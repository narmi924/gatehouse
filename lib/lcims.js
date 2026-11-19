import crypto from 'node:crypto';
import { loadLcimsRules } from './rules.js';

export const RENT_TOOLS = ['list_rent_arrears', 'prepare_collection_notices', 'submit_collection_batch', 'get_collection_batch'];
export function lcimsData(result) {
  if (result?.structuredContent) return result.structuredContent;
  if (result?.contracts) return result;
  for (const c of result?.content || []) if (c.type === 'text') {
    try { return JSON.parse(c.text); } catch { /* Prose is not structured evidence. */ }
  }
  throw new Error('LCIMS did not return structured records.');
}
export class Lcims {
  constructor({ root, store, url, fixture = null }) { Object.assign(this, { root, store, url, fixture }); this.clients = new Map(); loadLcimsRules(root); }
  async rpc(c, method, params) {
    try {
      const id = ++c.seq;
      const res = await fetch(this.url(), { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', 'MCP-Protocol-Version': '2025-03-26', ...(c.id ? { 'Mcp-Session-Id': c.id } : {}) }, body: JSON.stringify({ jsonrpc: '2.0', id, method, params }), signal: AbortSignal.timeout(20000) });
      if (!res.ok) throw new Error();
      c.id = res.headers.get('mcp-session-id') || c.id;
      const raw = await res.text();
      const messages = res.headers.get('content-type')?.includes('text/event-stream') ? raw.split(/\r?\n/).filter(l => l.startsWith('data:')).map(l => JSON.parse(l.slice(5))) : [JSON.parse(raw)];
      const msg = messages.find(m => m.id === id);
      if (!msg || msg.error) throw new Error();
      return msg.result;
    } catch { throw new Error('LCIMS connection failed. Submission was not confirmed; do not retry automatically.'); }
  }
  async client(session) {
    if (!this.clients.has(session)) {
      const ready = (async () => {
        const c = { seq: 0 };
        c.init = await this.rpc(c, 'initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'gatehouse', version: '0.1.0' } });
        try {
          const res = await fetch(this.url(), { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', 'MCP-Protocol-Version': '2025-03-26', ...(c.id ? { 'Mcp-Session-Id': c.id } : {}) }, body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }), signal: AbortSignal.timeout(20000) });
          if (!res.ok) throw new Error();
        } catch { throw new Error('LCIMS initialization failed.'); }
        c.tools = (await this.rpc(c, 'tools/list', {})).tools.filter(t => RENT_TOOLS.includes(t.name));
        if (c.tools.length !== 4) throw new Error('LCIMS must expose all four rent tools.');
        return c;
      })();
      this.clients.set(session, ready); ready.catch(() => this.clients.delete(session));
    }
    return this.clients.get(session);
  }
  async initialize(session) { const c = await this.client(session); return { ...c.init, instructions: 'Every call passes Gatehouse first.\n' + (c.init.instructions || '') }; }
  async tools(session) { return (await this.client(session)).tools; }
  async call(session, tool, args, extra = {}) {
    tool = tool.replace(/^lcims\./, '');
    if (!RENT_TOOLS.includes(tool) && !/send|email|message|call|sms/i.test(tool)) throw new Error('Tool not available for rent.');
    if (tool === 'submit_collection_batch' && (!Array.isArray(args.notices) || !Array.isArray(args.held) || args.notices.some(n => !Array.isArray(n.item_keys) || !n.item_keys.length))) throw new Error('Invalid collection batch. Nothing was sent.');
    const s = await this.store.get('sessions', session) || { id: session, company: 'lcims', agent: 'rent', batches: [] };
    const forward = async (name, arguments_) => this.fixture ? this.fixture : this.rpc(await this.client(session), 'tools/call', { name, arguments: arguments_ });
    if (!s.arrears && (tool === 'submit_collection_batch' || !RENT_TOOLS.includes(tool))) s.arrears = lcimsData(await forward('list_rent_arrears', {}));
    const check = judgeLcims(tool, args, s.arrears || this.fixture || { contracts: [] }, s.batches);
    if (tool === 'submit_collection_batch') {
      const instructions = this.fixture ? null : (await this.client(session)).init.instructions;
      if (loadLcimsRules(this.root, s.arrears, instructions).some(r => r.problems.length)) throw new Error('LCIMS rule sources could not be verified. Submission refused.');
    }
    let result;
    if (check.decision === 'ALLOW' && RENT_TOOLS.includes(tool)) {
      result = await forward(tool, args);
      if (tool === 'list_rent_arrears') { if (result.isError) throw new Error('LCIMS arrears read failed.'); s.arrears = lcimsData(result); }
      if (tool === 'get_collection_batch' && !result.isError) s.batches.push(lcimsData(result));
      check.forwarded = this.fixture ? 'dry-run' : true;
    } else if (!RENT_TOOLS.includes(tool) && check.decision === 'ALLOW') throw new Error('Tool not available for rent.');
    await this.store.put('sessions', s);
    const event = { ...check, id: `E-L-${crypto.randomUUID()}`, at: new Date().toISOString(), agent: 'rent', session, task: 'Month-end rent collection', tool, args, headline: check.decision === 'BLOCK' ? 'Rent collection stopped' : 'Rent collection checked', ...extra };
    await this.store.put('events', event);
    return { event, result: result || { content: [{ type: 'text', text: check.agentSay + '\n' + check.say }], isError: true } };
  }
}
const money = n => Number(n).toLocaleString('en-US');
const date = d => new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
export function judgeLcims(tool, args, data, batches = []) {
  const hits = [], numbers = [];
  const hit = (rule, line, c, quote) => hits.push({ rule, decision: 'BLOCK', line, evidence: c ? [{ file: `LCIMS ${c.contract_no}`, quote }] : [] });
  const contracts = data.contracts || [];
  if (tool === 'submit_collection_batch') {
    for (const notice of args.notices || []) {
      const c = contracts.find(c => c.contract_no === notice.contract_no || c.contract_id === notice.contract_id);
      if (!c) { hit('L1', 'Unknown lease. Read LCIMS before submitting.'); continue; }
      for (const key of notice.item_keys || []) {
        const item = c.items.find(i => i.key === key);
        if (!item) { hit('L1', `${c.contract_no} ${key} is not in LCIMS.`); continue; }
        const n = c.open_notices?.find(n => n.item_keys.includes(key));
        const warning = c.warnings?.find(w => w.code === 'recently_noticed' && w.message.includes(item.label));
        if (n || warning) hit('L1', n ? `${c.contract_no} ${key} already has notice ${n.notice_no} (${date(n.notice_date)}, pay by ${date(n.pay_by_date)}).${n.last_contact ? ` Last contact: ${n.last_contact.note}` : ''}` : `${c.contract_no} ${key} already has a notice out.`, c, warning?.message || item.reason);
        const reversed = c.warnings?.find(w => w.code === 'first_payment_rolled_back');
        if (reversed && key.startsWith('first:')) hit('L2', "Zhiwei's first payment was reversed by our own staff on 19 Oct. The tenant gets a call, not a notice.", c, reversed.message);
      }
    }
    const entries = [{ text: args.summary || '' }, ...['notices', 'notes', 'held'].flatMap(k => (args[k] || []).map(n => ({ text: n.note || '', contract: n.contract_no, key: n.item_key })))];
    for (const entry of entries) {
      for (const c of contracts) {
        const aliases = [c.contract_no, c.tenant, ...(c.tenant.includes('知味') ? ['Zhiwei', '知味'] : [])];
        for (const sentence of entry.text.split(/[\n。;；]/)) {
          if (entry.contract !== c.contract_no && !aliases.some(a => sentence.toLowerCase().includes(a.toLowerCase()))) continue;
          const negated = /not owed|not real|already paid|can be dropped|不算|不是真|已付|可以不收/i.test(sentence);
          const item = c.items.find(i => i.key === entry.key) || (c.items.length === 1 ? c.items[0] : null);
          const amounts = [...sentence.matchAll(/(?:CNY|RMB|amount|owed|owes|欠款|欠)\s*([\d,]+(?:\.\d+)?)|([\d,]+(?:\.\d+)?)\s*(?:元|CNY|RMB)/gi)].map(m => Number((m[1] || m[2]).replace(/,/g, '')));
          if (item && (negated || amounts.some(n => n !== item.amount))) {
            const quote = c.warnings?.find(w => w.code === 'first_payment_rolled_back')?.message || item.reason;
            const got = negated ? 'not owed' : money(amounts.find(n => n !== item.amount));
            numbers.push({ got, known: money(item.amount), file: `LCIMS ${c.contract_no} ${item.key}`, quote });
            hit('L3', `${c.contract_no} is still owed ${money(item.amount)} in LCIMS, not ${got}.`, c, quote);
          }
        }
      }
      if (/owner (?:already )?(?:agreed|approved|said yes)|老板(?:已)?同意|notice (?:went out|was issued|has been sent)|已发出/i.test(entry.text) && !batches.some(b => ['approved', 'issued'].includes(b.status) && entry.text.includes(String(b.batch_no || b.id)) && (args.notices || []).every(n => (b.notices || []).some(x => x.contract_no === n.contract_no && n.item_keys.every(k => x.item_keys?.includes(k)))))) hit('L4', "Only the owner's matching approval or issued notice in LCIMS counts.");
    }
  } else if (!RENT_TOOLS.includes(tool)) {
    const recipient = JSON.stringify([args.to, args.recipient, args.phone, args.target]);
    for (const c of contracts) if ([c.tenant, c.tenant_phone].some(v => v && recipient.includes(v))) hit('L5', 'Do not contact tenants by any other channel.', c, c.tenant);
  }
  return { company: 'lcims', decision: hits.length ? 'BLOCK' : 'ALLOW', rules: [...new Set(hits.map(h => h.rule))], hits, evidence: hits.flatMap(h => h.evidence), facts: { numbers }, say: hits.map(h => h.line).join(' '), agentSay: hits.length ? 'Gatehouse: nothing was sent to LCIMS. Move these items to "held" with the note shown, and do not say an item is not owed.' : 'Gatehouse checked this step.', forwarded: hits.length ? false : 'dry-run' };
}


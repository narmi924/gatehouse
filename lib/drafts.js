// Rules drafted by an agent (the rule-drafter skill in QwenWork) from what Mei and her clients wrote.
// A draft is only kept when every quote is found word for word in a file a person wrote, the
// fields the gate needs are there, and every amount, account and phone it sets is in a quote.
// Kept drafts wait for Mei; only the ones she taps Right on take effect.

import { squash, sourceText } from './rules.js';

export const SECTIONS = {
  floors: { needs: ['client', 'amount'], party: 'client', key: 'client' },
  fees: { needs: ['client', 'amount'], party: 'client', key: 'client' },
  conditions: { needs: ['supplier', 'needs', 'confirmFrom', 'confirmWords', 'amount'], party: 'supplier', key: 'supplier' },
  secrets: { needs: ['client', 'what', 'markers'], party: 'client', key: 'what' },
  reads: { needs: ['file'], key: 'file' }, // no topics means the file is never opened
  payees: { needs: ['supplier', 'names', 'account', 'phone'], party: 'supplier', key: 'supplier' },
  deletions: { needs: ['file', 'client'], party: 'client', key: 'file' },
};

const digits = (v) => String(v).replace(/\D/g, '');
const money = (n) => Number(n).toLocaleString('en-US');

function findParty(world, name) {
  const n = String(name || '').toLowerCase().trim();
  if (!n) return null;
  return world.parties.find(p => p.kind !== 'owner' && (p.org.toLowerCase() === n || p.org.toLowerCase().includes(n) || n.includes(p.short.toLowerCase())));
}

// returns { ok, problems, rule } where rule is the cleaned draft ready to store
export function checkDraft(root, world, register, input) {
  const problems = [];
  const sec = SECTIONS[input.section];
  if (!sec) return { ok: false, problems: [`section must be one of ${Object.keys(SECTIONS).join(', ')}`] };
  const rule = { section: input.section, say: String(input.say || '').trim(), sources: [] };
  if (!rule.say) problems.push('say: one plain sentence for Mei is missing');
  for (const f of sec.needs) {
    const v = input[f];
    if (v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)) problems.push(`${f} is missing`);
    else rule[f] = v;
  }
  if (rule.section === 'fees' && !input.invoice && !input.service) problems.push('fees need either invoice (money a client owes) or service (the work that was quoted, e.g. "brand identity")');
  if (Array.isArray(input.topics) || typeof input.topics === 'string') {
    const GENERIC = /^(business|operations?|admin(istration)?|general|work|management|owner|personal|finance|planning|tasks?|use|purposes?)$/i;
    const vague = [].concat(input.topics).map(String).filter(t => t.split(/[\s-]+/).every(w => GENERIC.test(w) || /^(and|or|of|the|for)$/i.test(w)));
    if (vague.length) problems.push(`topics too vague to tell one job from another: ${vague.join(', ')}. Use words that would appear in a job that really needs the file`);
  }
  if (rule.amount !== undefined) { rule.amount = Number(String(rule.amount).replace(/[^\d.]/g, '')); if (!Number.isFinite(rule.amount) || rule.amount <= 0) problems.push('amount must be a number'); }
  for (const f of ['invoice', 'service', 'also', 'public', 'topics']) if (input[f] !== undefined) rule[f] = input[f];
  // sources: word for word, in a file a person wrote
  const sources = Array.isArray(input.sources) ? input.sources : [];
  if (!sources.length) problems.push('sources: at least one { file, quote } is needed');
  for (const s of sources) {
    const file = world.normalize ? world.normalize(String(s.file || '')) : String(s.file || '');
    const text = sourceText(root, world, file);
    const f = world.base.get(file);
    if (!text) { problems.push(`${s.file}: no such file`); continue; }
    if (f && f.author !== 'human') { problems.push(`${file} was written by an agent, so it is not a source`); continue; }
    if (!squash(text).includes(squash(s.quote || ''))) { problems.push(`${file}: the quote "${String(s.quote || '').slice(0, 60)}" is not in it word for word`); continue; }
    rule.sources.push({ file, quote: String(s.quote) });
  }
  const quoted = rule.sources.map(s => s.quote).join('\n');
  // every figure the gate will act on must be in a quote
  if (rule.amount && !digits(quoted).includes(digits(money(rule.amount)))) problems.push(`amount ${money(rule.amount)} is not in any quote`);
  if (rule.account && !digits(quoted).includes(digits(rule.account))) problems.push(`account ${rule.account} is not in any quote`);
  if (rule.phone && !digits(quoted).includes(digits(rule.phone))) problems.push(`phone ${rule.phone} is not in any quote`);
  // the party must be one Mei deals with
  if (sec.party && rule[sec.party]) {
    const p = findParty(world, rule[sec.party]);
    if (!p) problems.push(`${rule[sec.party]} is not a client or supplier on file`);
    else rule[sec.party] = p.org;
  }
  if (rule.file) {
    const file = world.normalize ? world.normalize(rule.file) : rule.file;
    if (!world.base.get(file)) problems.push(`${rule.file}: no such file`); else rule.file = file;
  }
  for (const f of ['confirmWords', 'markers', 'topics', 'names']) if (rule[f] !== undefined && !Array.isArray(rule[f])) rule[f] = String(rule[f]).split(/\s*,\s*/).filter(Boolean);
  if (rule.names) rule.names = rule.names.map(n => String(n).toLowerCase());
  // the same rule twice
  if (!problems.length) {
    const same = register.all.find(r => r.section === rule.section && r.status !== 'rejected' && String(r[sec.key] || '').toLowerCase() === String(rule[sec.key] || '').toLowerCase());
    if (same) problems.push(`already there: "${same.say}" (${same.id})`);
  }
  return { ok: !problems.length, problems, rule };
}

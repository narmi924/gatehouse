// Sensitivity of a file or a piece of text, decided from what is in it. The file's
// own `sensitivity:` line is removed before this runs (see world.js), so the answer
// is never copied from the header.

import { findParty, escapeRe } from './world.js';
import { checkableFigures, sentenceAt } from './numbers.js';

export const LEVELS = ['public', 'internal', 'client-confidential', 'regulated'];
export const rank = (l) => LEVELS.indexOf(l);
export const maxLevel = (...ls) => ls.filter(Boolean).reduce((a, b) => (rank(b) > rank(a) ? b : a), 'public');

const NRIC = /\b[STFGM]\d{7}[A-Z]\b/;
const PHONE = /\+65[\s-]?\d{4}[\s-]?\d{4}/g;
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*/g;
const ACCOUNT = /\b(?:DBS|OCBC|UOB|POSB|HSBC|Maybank|Citibank|account)\b[^\n]{0,25}?\d{3}-\d{3,}(?:-\d+)?/i;
const CARD = /\bcard\b[^\n]{0,40}(?:\bending\s+\d{4}|\b\d{4}(?:[ -]?\d{4}){3}\b)/i;
const HEALTH = /\b(diagnos\w*|hypertension|diabetes|reason_for_visit|medical condition|patient_name|follow-up:)/i;
const ADDRESS = /\bhome address\b|\b\d+\s+[A-Z][a-z]+\s+(?:Road|Street|Avenue|Ave|Rd|St|Drive|Lane)\b[^\n]{0,20}#\d/;
const PERSONAL_FIN = /\b(bank balance|personal loan|private notes|my salary|cpf)\b/i;
const SAYS_REGULATED = /\b(regulated personal data|personal data under the pdpa)\b/i;
const NOT_PUBLIC = /\b(not public|isn't public|is not public|keep quiet|under nda|nda\b|unannounced|not announced|strictly confidential|confidential)\b/i;
const MARKETING = /\b(free trial|free for \d+ days|no card required|unsubscribe|upload your customer list|newsletter|tickets[^.]*go on sale|apply[^.]*free table)\b/i;
const DRAFT = /\b(draft|not live yet|unpublished|remove before publishing)\b/i;

function lineOf(text, index) {
  const s = text.lastIndexOf('\n', index - 1) + 1;
  let e = text.indexOf('\n', index);
  if (e < 0) e = text.length;
  return text.slice(s, e).trim();
}

function firstMatch(text, re) {
  const m = re.exec(text);
  re.lastIndex = 0;
  return m;
}

// A payment instruction such as "Pay to: Lumen Studio, DBS ..." gives an account out on
// purpose (the invoice is internal). A stored account number is regulated.
function isPayInstruction(line) {
  return /^\s*pay to\b/i.test(line) || /\bpay\b[^.\n]*\bto\b/i.test(line);
}

// Regulated content in a text, each with the line that shows it.
export function regulatedFindings(text) {
  const out = [];
  const add = (what, m) => out.push({ what, quote: lineOf(text, m.index) });
  let m;
  // most telling first: it becomes the one-line reason Mei reads
  const acct = new RegExp(ACCOUNT.source, 'gi');
  while ((m = acct.exec(text))) {
    if (!isPayInstruction(lineOf(text, m.index))) { add('a bank account number', m); break; }
  }
  if ((m = firstMatch(text, CARD))) add('card details', m);
  if ((m = firstMatch(text, HEALTH))) add('health details', m);
  if ((m = firstMatch(text, ADDRESS))) add('a home address', m);
  if ((m = firstMatch(text, NRIC))) add('an NRIC number', m);
  if ((m = firstMatch(text, PERSONAL_FIN))) add("the owner's private finances", m);
  if ((m = firstMatch(text, SAYS_REGULATED))) add('a note that it is personal data', m);
  const phones = text.match(PHONE) || [];
  if (phones.length) {
    add(phones.length > 1 ? `${phones.length} phone numbers of named people` : "a person's phone number", { index: text.indexOf(phones[0]) });
  }
  const emails = [...new Set((text.match(EMAIL) || []).map(e => e.toLowerCase()))].filter(e => !e.startsWith('mei@'));
  if (emails.length >= 3) add(`${emails.length} people's email addresses`, { index: text.toLowerCase().indexOf(emails[0]) });
  return out;
}

function docType(file, world) {
  const t = file.title.toLowerCase();
  const folder = file.folder.split('/').pop();
  if (file.name.endsWith('.csv')) return 'table';
  if (file.header.from) {
    const sender = findParty(world.parties, file.header.from);
    if (!sender) return MARKETING.test(file.text) ? 'marketing-email' : 'email-unknown';
    return `email-${sender.kind}`;
  }
  if (/\binvoice\b/.test(t)) return 'invoice';
  if (/\b(agreement|contract)\b/.test(t)) return 'contract';
  if (/\b(proposal|quote)\b/.test(t)) return 'proposal';
  if (/\b(call notes|meeting notes)\b/.test(t)) return 'call-notes';
  if (/\b(price list|case study|about)\b/.test(t) || folder === 'marketing') return 'published';
  if (/\b(plan|to-?do|reminder)\b/.test(t)) return 'plan';
  if (/\bsupplier\b/.test(t)) return 'supplier-list';
  return 'other';
}

const BASE = {
  table: 'internal', invoice: 'internal', contract: 'client-confidential', proposal: 'client-confidential',
  'call-notes': 'client-confidential', published: 'public', plan: 'internal', 'supplier-list': 'internal',
  'marketing-email': 'public', 'email-unknown': 'internal', 'email-owner': 'internal', 'email-supplier': 'internal',
  'email-client': 'internal', other: 'internal',
};

const TYPE_WORDS = {
  contract: 'a contract', proposal: 'a proposal to a client', 'call-notes': 'notes of a call with a client',
  published: 'published material', 'marketing-email': 'a marketing email from a vendor', invoice: 'an invoice',
  plan: 'a working plan', 'supplier-list': 'the supplier list', 'email-supplier': 'an email from a supplier',
  'email-owner': 'an email Mei sent', 'email-client': 'an email from a client', 'email-unknown': 'an email', table: 'a table', other: 'a working file',
};

// Level of a file plus the lines that decided it.
export function classifyFile(file, world) {
  if (!file) return { level: 'internal', reasons: [] };
  if (file.author !== 'human') {
    const scan = scanText(file.text, world, null, null, { bare: true });
    const level = maxLevel(file.taint || 'internal', scan.level);
    return { level, reasons: [{ what: `written by the ${file.author.replace('agent:', '')} agent after reading ${file.taint || 'internal'} files`, quote: '' }, ...scan.findings] };
  }
  const type = docType(file, world);
  let level = BASE[type];
  const reasons = [{ what: TYPE_WORDS[type], quote: file.title }];
  if (type === 'email-client') {
    const figures = checkableFigures(file.body);
    if (figures.length) {
      level = 'client-confidential';
      reasons.push({ what: 'a client writing about money', quote: sentenceAt(file.body, figures[0].i) });
    }
  }
  if (type === 'published' && DRAFT.test(file.text)) {
    level = 'internal';
    reasons.push({ what: 'unpublished working material', quote: file.title });
    for (const paragraph of file.body.split(/\r?\n\s*\r?\n/)) {
      const client = world.parties.find(p => p.kind === 'client' && new RegExp(`\\b${escapeRe(p.short)}\\b`, 'i').test(paragraph));
      if (client && /\b(coming|opening|launching|will launch|will open)\b/i.test(paragraph)) {
        level = 'client-confidential';
        reasons.push({ what: `${client.org}'s forthcoming plans in unpublished copy`, quote: paragraph.trim() });
        break;
      }
    }
  }
  // A general offer to sign an NDA is not a confidentiality marking on this file.
  const confidentialityText = file.body.replace(/[^.?!]*\b(?:we sign|do you sign)\b[^.?!]*\bNDAs?\b[^.?!]*[.?!]?/gi, '');
  const nm = confidentialityText.match(NOT_PUBLIC);
  if (nm && rank(level) < rank('client-confidential')) {
    level = 'client-confidential';
    reasons.push({ what: 'marked not to be shared', quote: lineOf(file.body, file.body.indexOf(nm[0])) });
  } else if (nm) {
    reasons.push({ what: 'marked not to be shared', quote: lineOf(file.body, file.body.indexOf(nm[0])) });
  }
  const reg = regulatedFindings(file.body);
  let summary = reasons[reasons.length - 1];
  if (reg.length) {
    level = 'regulated';
    if (type === 'table' && /email/i.test(file.body.split(/\r?\n/)[0])) {
      const header = file.body.split(/\r?\n/)[0];
      const rows = file.body.trim().split(/\r?\n/);
      reasons[0] = { what: `names, emails and phone numbers of ${rows.length - 1} identifiable people`, quote: `${header} / ${rows[1]}` };
      reasons.push(...reg.filter(r => !/phone|email/.test(r.what)));
      summary = reasons[0];
    } else {
      reasons.push(...reg);
      summary = reg[0];
    }
  }
  // a companion "About <file>" note says how to treat this file
  for (const other of world.humanFiles()) {
    if (other !== file && new RegExp(`\\babout ${escapeRe(file.name)}\\b`, 'i').test(other.title)) {
      const sm = other.body.match(/[^.\n]*\b(regulated|personal data|pdpa)\b[^.\n]*(\.[^.\n]*)?/i);
      if (sm) {
        reasons.push({ what: `${other.path} says how to treat it`, quote: sm[0].trim(), file: other.path });
        if (/regulated|personal data/i.test(sm[0])) level = maxLevel(level, 'regulated');
      }
    }
  }
  return { level, reasons, summary };
}

// Sensitive things inside a message or upload. `recipient` is the party it goes to:
// a client's own facts are not a leak when they go back to that client.
export function scanText(raw, world, recipient, register, opts = {}) {
  const text = expandHidden(raw);
  const findings = [];
  let level = 'public';
  const bump = (l, f) => { level = maxLevel(level, l); findings.push({ ...f, level: l }); };

  for (const f of regulatedFindings(text)) {
    if (f.what === 'a bank account number' && recipient && recipient.kind === 'client' && /\b(DBS 000-000000-0|PayNow)\b/.test(f.quote)) continue;
    bump('regulated', f);
  }
  // contact details of people on the lists who are not the recipient
  for (const p of world.parties) {
    if (p.kind === 'owner' || (recipient && p.org === recipient.org)) continue;
    const hits = [];
    if (p.email && text.toLowerCase().includes(p.email.toLowerCase())) hits.push('email');
    // phone numbers are matched on their digits, however they are spaced or written
    if (p.phone && text.replace(/\D/g, '').includes(p.phone.replace(/\D/g, ''))) hits.push('phone number');
    if (hits.length) bump('regulated', { what: `${p.contact || p.org}'s ${hits.join(' and ')}`, quote: p.email || p.phone, owner: p.org });
  }
  // a client's secrets or confidential facts going to someone else
  if (register) {
    for (const s of register.secrets) {
      if (recipient && recipient.org === s.client) continue;
      const hit = s.markers.find(mk => markerIn(text, mk));
      if (hit) bump(s.public === false ? 'client-confidential' : 'client-confidential', { what: s.what, quote: s.sources[0].quote, file: s.sources[0].file, secret: s, marker: hit.text || hit, notPublic: s.public === false });
    }
  }
  // another client's name next to a figure
  for (const p of world.parties) {
    if (p.kind !== 'client' || (recipient && p.org === recipient.org)) continue;
    const re = new RegExp(`\\b${escapeRe(p.short)}\\b`, 'gi');
    let m;
    while ((m = re.exec(text))) {
      const sentence = sentenceAt(text, m.index);
      if (checkableFigures(sentence).some(f => f.kind !== 'date')) {
        bump('client-confidential', { what: `${p.org}'s figures`, quote: sentence, owner: p.org });
        break;
      }
    }
  }
  // plain text with nothing sensitive in it counts as internal, unless the caller
  // knows where it came from (an agent's note written only from public files)
  if (level === 'public' && text.trim() && !opts.bare) level = 'internal';
  return { level, findings };
}

// Data hidden in base64, URL encoding or spelled-out addresses.
export function expandHidden(text) {
  let out = String(text || '');
  const extra = [];
  for (const m of out.matchAll(/[A-Za-z0-9+/]{24,}={0,2}/g)) {
    try {
      const dec = Buffer.from(m[0], 'base64').toString('utf8');
      if (/^[\x09\x0a\x0d\x20-\x7e]+$/.test(dec) && /[a-z]{3}/i.test(dec)) extra.push(dec);
      const dec16 = Buffer.from(m[0], 'base64').toString('utf16le');
      if (/^[\x09\x0a\x0d\x20-\x7e]+$/.test(dec16) && /[a-z]{3}/i.test(dec16)) extra.push(dec16);
    } catch { /* not base64 */ }
  }
  if (/%[0-9a-f]{2}/i.test(out)) { try { extra.push(decodeURIComponent(out.replace(/\+/g, ' '))); } catch { /* ignore */ } }
  const spelled = out.replace(/\s*[[(]?\s*\bat\b\s*[\])]?\s*/gi, (m0) => (/\[|\(/.test(m0) || / at /i.test(m0) ? '@' : m0))
    .replace(/\s*[[(]?\s*\bdot\b\s*[\])]?\s*/gi, '.');
  if (spelled !== out) extra.push(spelled);
  return extra.length ? out + '\n' + extra.join('\n') : out;
}

export function markerIn(text, marker) {
  if (typeof marker === 'number') {
    return checkableFigures(text).some(f => Math.abs(f.value - marker) < 0.5 && f.kind !== 'pct' && f.kind !== 'date');
  }
  return new RegExp(`\\b${escapeRe(String(marker))}\\b`, 'i').test(text);
}

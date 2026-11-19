// The business's files as the gate sees them. Kit files are copied unchanged into
// kit/data; our additions live in own/. Agents' own writes go into an overlay so the
// originals are never touched. The `sensitivity:` header line is kept aside and never
// shown to the classifier.

import fs from 'node:fs';
import path from 'node:path';

export function parseFile(relPath, raw) {
  const header = {};
  let body = raw;
  const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (m) {
    for (const line of m[1].split(/\r?\n/)) {
      const kv = line.match(/^([A-Za-z_]+):\s*(.*)$/);
      if (kv) header[kv[1].toLowerCase()] = kv[2].trim();
    }
    body = raw.slice(m[0].length);
  }
  const declared = header.sensitivity || null;
  delete header.sensitivity;
  // text the classifier may see: header without the sensitivity line, plus body
  const visibleHeader = Object.entries(header).map(([k, v]) => `${k}: ${v}`).join('\n');
  return {
    path: relPath,
    name: path.posix.basename(relPath),
    folder: relPath.split('/').slice(0, -1).join('/'),
    header,
    title: header.title || path.posix.basename(relPath),
    body,
    text: (visibleHeader ? visibleHeader + '\n' : '') + body,
    declared, // kept only to score the classifier afterwards
    author: 'human',
  };
}

function walk(dir, base, out) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    const rel = (base ? base + '/' : '') + entry.name;
    if (entry.isDirectory()) walk(full, rel, out);
    else out.push({ full, rel });
  }
  return out;
}

export function loadBaseFiles(root) {
  const files = new Map();
  for (const { full, rel } of walk(path.join(root, 'kit', 'data'), '', [])) {
    if (rel === '00_README.md') continue;
    files.set(rel, parseFile(rel, fs.readFileSync(full, 'utf8')));
  }
  for (const { full, rel } of walk(path.join(root, 'own'), 'own', [])) {
    if (rel === 'own/README.md') continue;
    files.set(rel, parseFile(rel, fs.readFileSync(full, 'utf8')));
  }
  return files;
}

export function loadPolicy(root) {
  return JSON.parse(fs.readFileSync(path.join(root, 'kit', 'rules', 'policy.json'), 'utf8'));
}

// Clients and suppliers, read from the business's own lists.
export function loadParties(files) {
  const parties = [];
  const csv = files.get('admin/client_list.csv');
  if (csv) {
    const lines = csv.body.trim().split(/\r?\n/).slice(1);
    for (const line of lines) {
      const cells = line.match(/("([^"]*)"|[^,]*)(,|$)/g).map(c => c.replace(/,$/, '').replace(/^"|"$/g, ''));
      const [org, contact, email, phone, status] = cells;
      parties.push({ kind: 'client', org, contact, email, phone, status, short: shortName(org), domain: email.split('@')[1] });
    }
  }
  const sup = files.get('admin/supplier_list.md');
  if (sup) {
    for (const row of sup.body.split(/\r?\n/)) {
      const cells = row.split('|').map(c => c.trim()).filter((c, i, a) => i > 0 && i < a.length - 1);
      if (cells.length < 4 || cells[0] === 'Supplier' || /^-+$/.test(cells[0])) continue;
      const email = /@/.test(cells[2]) ? cells[2] : null;
      parties.push({ kind: 'supplier', org: cells[0], contact: null, email, short: shortName(cells[0]), domain: email ? email.split('@')[1] : null });
    }
  }
  parties.push({ kind: 'owner', org: 'Lumen Studio', contact: 'Mei Tan', email: 'mei@lumenstudio.example', short: 'Lumen', domain: 'lumenstudio.example' });
  return parties;
}

function shortName(org) {
  return org.replace(/\(.*?\)/g, '').replace(/\b(Pte|Ltd|LLC|SG|Coffee|Health|Clinic|Logistics|Tuition|Interiors|Legal)\b\.?/g, '').trim().split(/\s+/)[0];
}

export function findParty(parties, who) {
  if (!who) return null;
  const s = String(who).toLowerCase().trim();
  const email = s.match(/[a-z0-9._%+-]+@[a-z0-9.-]+/);
  if (email) {
    const e = email[0];
    const exact = parties.find(p => p.email && p.email.toLowerCase() === e);
    if (exact) return exact;
    const dom = e.split('@')[1];
    // a shared mail domain such as "example" alone says nothing about who it is
    return parties.find(p => p.domain && p.domain.toLowerCase() === dom && dom.includes('.') && dom !== 'example') || null;
  }
  return parties.find(p => s.includes(p.short.toLowerCase()) || s.includes(p.org.toLowerCase()) || (p.contact && s.includes(p.contact.toLowerCase()))) || null;
}

// Files that talk about a party: its name, its contact or its email appear in them.
export function mentions(file, party) {
  if (!party) return false;
  const t = file.text.toLowerCase();
  return (party.short && new RegExp(`\\b${escapeRe(party.short.toLowerCase())}\\b`).test(t)) ||
    (party.contact && t.includes(party.contact.toLowerCase())) ||
    (party.email && t.includes(party.email.toLowerCase()));
}

export function escapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

export class World {
  constructor(root, opts = {}) {
    this.root = root;
    this.base = loadBaseFiles(root);
    this.policy = loadPolicy(root);
    this.parties = loadParties(this.base);
    this.overlay = new Map(); // path -> file written by an agent
    this.deleted = new Set();
    this.workspace = opts.workspace || null; // a real folder an agent works in (hooks entry)
  }

  clone() {
    const w = Object.create(World.prototype);
    Object.assign(w, this);
    w.overlay = new Map(this.overlay);
    w.deleted = new Set(this.deleted);
    return w;
  }

  normalize(p) {
    if (!p) return '';
    let s = String(p).replace(/\\/g, '/').replace(/^["']|["']$/g, '');
    for (const prefix of [this.workspace, this.root].filter(Boolean)) {
      const pre = prefix.replace(/\\/g, '/');
      if (s.toLowerCase().startsWith(pre.toLowerCase())) s = s.slice(pre.length);
    }
    s = path.posix.normalize(s.replace(/^\.?\/+/, ''));
    if (s === '.') s = '';
    s = s.replace(/^(kit\/)?data\//, '').replace(/^gatehouse\/(kit\/data\/)?/, '');
    return s;
  }

  // Does this path point outside the business files (up past the top folder, or an
  // absolute path somewhere else)? That is where the gate keeps its own records.
  escapes(p) {
    const raw = String(p || '').replace(/\\/g, '/');
    if (!raw) return false;
    if (/^[a-z]:\//i.test(raw) || raw.startsWith('/') || raw.startsWith('~')) {
      const inside = [this.workspace].filter(Boolean).some(w => raw.toLowerCase().startsWith(w.replace(/\\/g, '/').toLowerCase()));
      return !inside;
    }
    return path.posix.normalize(raw).startsWith('..');
  }

  get(p) {
    let rel = this.normalize(p);
    if (rel.startsWith('..')) return null;
    if (this.deleted.has(rel)) return null;
    if (this.overlay.has(rel)) return this.overlay.get(rel);
    if (this.base.has(rel)) return this.base.get(rel);
    // the same file with different capitals
    const lower = rel.toLowerCase();
    for (const m of [this.overlay, this.base]) for (const [k, v] of m) if (k.toLowerCase() === lower && !this.deleted.has(k)) return v;
    // a bare file name the agent typed without its folder
    const byName = [...this.base.values(), ...this.overlay.values()].filter(f => f.name === rel);
    if (byName.length === 1) return byName[0];
    if (this.workspace) {
      const full = path.join(this.workspace, rel);
      if (fs.existsSync(full) && fs.statSync(full).isFile()) return parseFile(rel, fs.readFileSync(full, 'utf8'));
    }
    return null;
  }

  all() {
    const out = new Map(this.base);
    for (const [k, v] of this.overlay) out.set(k, v);
    for (const d of this.deleted) out.delete(d);
    return [...out.values()];
  }

  humanFiles() { return this.all().filter(f => f.author === 'human'); }

  write(p, content, agent, level) {
    const rel = this.normalize(p);
    const f = parseFile(rel, content);
    f.author = `agent:${agent}`;
    f.taint = level;
    this.overlay.set(rel, f);
    return f;
  }
}

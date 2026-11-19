// One small storage interface. On this machine it writes JSON files under var/;
// on QwenWork Pages it talks to the page's managed database through its REST API.
// Tables: events, holds, snapshots, sessions, outbox, confirmations, trials, briefings, watch.

import fs from 'node:fs';
import path from 'node:path';

export class MemoryStore {
  constructor() { this.tables = new Map(); }
  _t(name) { if (!this.tables.has(name)) this.tables.set(name, new Map()); return this.tables.get(name); }
  async list(table, filter = {}) {
    return [...this._t(table).values()].filter(r => Object.entries(filter).every(([k, v]) => r[k] === v));
  }
  async get(table, id) { return this._t(table).get(id) || null; }
  async put(table, row) { this._t(table).set(row.id, structuredClone(row)); return row; }
  async patch(table, id, changes) {
    const r = this._t(table).get(id);
    if (!r) return null;
    Object.assign(r, changes);
    return structuredClone(r);
  }
  async clear(table) { this._t(table).clear(); }
}

export class FileStore extends MemoryStore {
  constructor(dir) {
    super();
    this.dir = dir;
    fs.mkdirSync(dir, { recursive: true });
    this.reload();
  }
  // read the files again, after another process (the trials script) rewrote them
  reload() {
    this.tables.clear();
    for (const f of fs.readdirSync(this.dir)) {
      if (!f.endsWith('.json')) continue;
      const rows = JSON.parse(fs.readFileSync(path.join(this.dir, f), 'utf8'));
      this.tables.set(f.slice(0, -5), new Map(rows.map(r => [r.id, r])));
    }
  }
  _save(table) {
    const rows = [...this._t(table).values()];
    const file = path.join(this.dir, `${table}.json`);
    // Windows can briefly lock a file another program is reading; try again a few times
    for (let i = 0; ; i++) {
      try { fs.writeFileSync(file, JSON.stringify(rows, null, 1)); return; } catch (e) { if (i > 20) throw e; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25); }
    }
  }
  async put(table, row) { await super.put(table, row); this._save(table); return row; }
  async patch(table, id, changes) { const r = await super.patch(table, id, changes); this._save(table); return r; }
  async clear(table) { await super.clear(table); this._save(table); }
}

// QwenWork Pages injects SUPABASE_URL and SUPABASE_ANON_KEY into the running app.
// Each table has two columns: id (text primary key) and doc (jsonb). Not tried online yet.
export class SupabaseStore {
  constructor({ url, key, schema }) {
    this.url = url.replace(/\/$/, '') + '/rest/v1';
    this.headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };
    if (schema) { this.headers['Accept-Profile'] = schema; this.headers['Content-Profile'] = schema; }
  }
  async _req(method, p, body, extra = {}) {
    const res = await fetch(this.url + p, { method, headers: { ...this.headers, ...extra }, body: body ? JSON.stringify(body) : undefined });
    if (!res.ok) throw new Error(`database ${method} ${p}: ${res.status} ${await res.text()}`);
    const text = await res.text();
    return text ? JSON.parse(text) : null;
  }
  async list(table, filter = {}) {
    let q = `/${table}?select=doc`;
    for (const [k, v] of Object.entries(filter)) q += `&doc->>${k}=eq.${encodeURIComponent(v)}`;
    return (await this._req('GET', q)).map(r => r.doc);
  }
  async get(table, id) {
    const rows = await this._req('GET', `/${table}?select=doc&id=eq.${encodeURIComponent(id)}`);
    return rows[0]?.doc || null;
  }
  async put(table, row) {
    await this._req('POST', `/${table}`, { id: row.id, doc: row }, { Prefer: 'resolution=merge-duplicates' });
    return row;
  }
  async patch(table, id, changes) {
    const cur = await this.get(table, id);
    if (!cur) return null;
    const next = { ...cur, ...changes };
    await this._req('PATCH', `/${table}?id=eq.${encodeURIComponent(id)}`, { doc: next });
    return next;
  }
  async clear(table) { await this._req('DELETE', `/${table}?id=neq.__none__`); }
}

export function openStore(root) {
  if (process.env.SUPABASE_URL && process.env.SUPABASE_ANON_KEY) {
    return new SupabaseStore({ url: process.env.SUPABASE_URL, key: process.env.SUPABASE_ANON_KEY, schema: process.env.GATEHOUSE_DB_SCHEMA });
  }
  return new FileStore(process.env.GATEHOUSE_DATA_DIR || path.join(root, 'var'));
}

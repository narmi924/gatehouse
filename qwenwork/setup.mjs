#!/usr/bin/env node
// Writes everything QwenWork needs to reach a running Gatehouse:
//   hooks/gatehouse.json            address and hook key for the hook program
//   hooks/settings.gate.json        hooks block to merge into ~/.qwenwork/settings.json
//   hooks/settings.log-only.json    the same, recording only (first test)
//   connectors/<desk>.json          one connector per desk, to paste into QwenWork
//   suite/lumen-office/skills/<desk>/scripts/   the hook program and its settings
// Usage: node qwenwork/setup.mjs https://<gatehouse address>     (default http://127.0.0.1:8081)
// Reads the keys from the app's data folder. Writes nothing outside gatehouse/qwenwork.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const url = (process.argv[2] || 'http://127.0.0.1:8081').replace(/\/$/, '');
const dataDir = process.env.GATEHOUSE_DATA_DIR || path.join(here, '..', 'var');
const keys = JSON.parse(fs.readFileSync(path.join(dataDir, 'keys.json'), 'utf8'))[0];
const hookPath = path.join(here, 'hooks', 'gate-hook.mjs').replace(/\\/g, '/');
const write = (p, v) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, typeof v === 'string' ? v : JSON.stringify(v, null, 2) + '\n'); console.log('wrote', path.relative(path.join(here, '..'), p)); };

write(path.join(here, 'hooks', 'gatehouse.json'), { url, hookKey: keys.hook, agent: 'QwenWork' });
const block = (mode) => ({
  hooks: {
    PreToolUse: [{ matcher: '*', hooks: [{ type: 'command', name: 'gatehouse', command: `node "${hookPath}"${mode ? ` --mode ${mode}` : ''}`, timeout: 15 }] }],
    UserPromptSubmit: [{ hooks: [{ type: 'command', name: 'gatehouse-task', command: `node "${hookPath}"${mode ? ` --mode ${mode}` : ''}`, timeout: 15 }] }],
  },
});
write(path.join(here, 'hooks', 'settings.gate.json'), block(null));
write(path.join(here, 'hooks', 'settings.log-only.json'), block('log'));
for (const [role, key] of Object.entries(keys.roles)) write(path.join(here, 'connectors', `${role}.json`), { url: `${url}/mcp/${key}` });
for (const desk of ['sales', 'finance', 'marketing', 'ops', 'support']) {
  const dir = path.join(here, 'suite', 'lumen-office', 'skills', `${desk}-desk`, 'scripts');
  fs.mkdirSync(dir, { recursive: true });
  fs.copyFileSync(path.join(here, 'hooks', 'gate-hook.mjs'), path.join(dir, 'gate-hook.mjs'));
  write(path.join(dir, 'gatehouse.json'), { url, hookKey: keys.hook, agent: desk });
}
console.log(`\nMei's page: ${url}/?key=${keys.owner}`);

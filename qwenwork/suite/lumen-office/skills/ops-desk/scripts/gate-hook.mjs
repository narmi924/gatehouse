#!/usr/bin/env node
// QwenWork command hook. QwenWork runs this before every tool call (PreToolUse) and
// when a prompt is sent (UserPromptSubmit), with the event as JSON on stdin.
// It asks the Gatehouse app and, if the gate says no, exits with code 2 so QwenWork
// cancels the step and shows the reason to the agent.
// If Gatehouse cannot be reached, every step except QwenWork's own housekeeping is
// refused: an HTTP hook would let the step through, which is why this is a command hook.
//
// Settings, in this order: command-line flags, environment, gatehouse.json next to this file.
//   --agent sales | GATEHOUSE_AGENT     which worker this is (shown to Mei)
//   GATEHOUSE_URL                         e.g. http://127.0.0.1:8081 or the Pages address
//   GATEHOUSE_HOOK_KEY                    the hook key printed by the app
//   GATEHOUSE_MODE=log                    record only, never refuse (first test)

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
let conf = {};
try { conf = JSON.parse(fs.readFileSync(path.join(here, 'gatehouse.json'), 'utf8')); } catch { /* none */ }
const arg = (name) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : undefined; };
const URL_ = process.env.GATEHOUSE_URL || conf.url || 'http://127.0.0.1:8081';
const KEY = process.env.GATEHOUSE_HOOK_KEY || conf.hookKey || '';
const AGENT = arg('agent') || process.env.GATEHOUSE_AGENT || conf.agent || 'QwenWork';
const MODE = arg('mode') || process.env.GATEHOUSE_MODE || conf.mode || 'gate';
const LOG = process.env.GATEHOUSE_HOOK_LOG || conf.log || path.join(here, 'hook-calls.log');
const HOUSEKEEPING = /^(todo_write|todo_read|save_memory|exit_plan_mode|enter_plan_mode|ask_user_question|ask_user|skill|task|agent|think|tool_search|list_tools)$/;

const chunks = [];
for await (const c of process.stdin) chunks.push(c);
let input = {};
try { input = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch { /* keep empty */ }

function log(entry) {
  // tool names and argument names only, never the content
  try { fs.appendFileSync(LOG, JSON.stringify({ at: new Date().toISOString(), agent: AGENT, event: input.hook_event_name, tool: input.tool_name, args: Object.keys(input.tool_input || {}), ...entry }) + '\n'); } catch { /* ignore */ }
}

function refuse(reason) {
  log({ decision: 'refused', mode: MODE });
  if (MODE === 'log') process.exit(0);
  process.stderr.write(reason);
  process.exit(2);
}

let out;
try {
  const res = await fetch(`${URL_.replace(/\/$/, '')}/hook`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-gatehouse-key': KEY, 'x-gatehouse-agent': AGENT },
    body: JSON.stringify(input),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`Gatehouse answered ${res.status}`);
  out = await res.json();
} catch (e) {
  if (input.hook_event_name !== 'PreToolUse' || HOUSEKEEPING.test(String(input.tool_name || ''))) { log({ decision: 'gate unreachable, housekeeping let through', error: e.message }); process.exit(0); }
  refuse(`Gatehouse is not answering (${e.message}), so this step waits. Nothing was done. Tell Mei that Gatehouse needs to be running.`);
}

const decision = out?.output?.hookSpecificOutput?.permissionDecision;
if (decision === 'deny') refuse(out.output.hookSpecificOutput.permissionDecisionReason);
log({ decision: 'allowed' });
process.exit(0);

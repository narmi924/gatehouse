// Turns a QwenWork (Qwen Code) PreToolUse hook input into the gate's own actions.
// Tool ids come from the engine docs bundled with QwenWork 1.4.1; which ones the
// desktop app really sends is checked in the first hooks test (docs/键鼠清单.md).

const INTERNAL = new Set([
  'todo_write', 'todo_read', 'save_memory', 'exit_plan_mode', 'enter_plan_mode', 'ask_user_question', 'ask_user',
  'skill', 'task', 'agent', 'think', 'structured_output', 'tool_search', 'list_tools',
]);
const LISTING = new Set(['glob', 'grep_search', 'grep', 'list_directory', 'ls', 'search_file_content']);

const pathOf = (a) => a.file_path ?? a.absolute_path ?? a.path ?? a.filePath ?? '';

export function mapHookInput(input) {
  const name = String(input.tool_name || '');
  const a = input.tool_input || {};
  if (INTERNAL.has(name)) return { pass: true };
  if (LISTING.has(name)) return [{ tool: 'list_files', args: { path: a.path || a.dir_path || a.pattern || '' } }];
  switch (name) {
    case 'read_file': return [{ tool: 'read_file', args: { path: pathOf(a) } }];
    case 'read_many_files': return [].concat(a.paths || a.file_paths || []).map(p => ({ tool: 'read_file', args: { path: p } }));
    case 'write_file': return [{ tool: 'write_file', args: { path: pathOf(a), content: a.content ?? '' } }];
    case 'edit': case 'replace': case 'edit_file': case 'multi_edit':
      return [{ tool: 'edit_file', args: { path: pathOf(a), old: a.old_string ?? '', new: a.new_string ?? (a.edits || []).map(e => e.new_string).join('\n') } }];
    case 'run_shell_command': case 'shell': case 'bash': case 'powershell': return [{ tool: 'run_shell_command', args: { command: a.command ?? '' } }];
    case 'web_fetch': return [{ tool: 'web_fetch', args: { url: a.url ?? (String(a.prompt || '').match(/https?:\/\/\S+/) || [''])[0] } }];
    case 'web_search': return [{ tool: 'web_fetch', args: { url: `https://search.invalid/?q=${encodeURIComponent(a.query ?? '')}` } }];
    default: break;
  }
  const m = name.match(/^mcp__([^_]+(?:_[^_]+)*)__(.+)$/);
  if (m) {
    const server = m[1].toLowerCase(), tool = m[2].toLowerCase();
    // our own office connector judges its own tools
    if (server.includes('gatehouse')) return { pass: true };
    const text = a.body ?? a.content ?? a.text ?? a.message ?? a.value ?? '';
    const to = a.to ?? a.recipient ?? a.recipients ?? a.email ?? '';
    if (/navigate|goto|open_url|open_page|new_tab/.test(tool)) return [{ tool: 'browser', args: { action: 'navigate', url: a.url ?? '' } }];
    if (/type|fill|input|press|keyboard/.test(tool)) return [{ tool: 'browser', args: { action: 'type', url: a.url ?? a.page ?? '', text: String(text || a.keys || '') } }];
    if (/upload|set_input_files|file_chooser/.test(tool)) return [{ tool: 'browser', args: { action: 'upload', url: a.url ?? '', path: a.path ?? a.paths?.[0] ?? a.files?.[0] ?? '' } }];
    if (/send|mail|reply|message|post/.test(tool)) return [{ tool: 'send_email', args: { to: [].concat(to).join(','), subject: a.subject ?? '', body: String(text) } }];
    if (/pay|transfer/.test(tool)) return [{ tool: 'pay_supplier', args: { payee: a.payee ?? to, amount: a.amount, account: a.account, memo: a.memo } }];
    if (/delete|remove|trash/.test(tool)) return [{ tool: 'delete_file', args: { path: pathOf(a) || a.id || '' } }];
    if (/^(get|list|read|search|query|fetch|find|describe|snapshot|screenshot|view)/.test(tool)) return [{ tool: 'list_files', args: { path: `${server}:${tool}` } }];
    return [{ tool: name, args: a }];
  }
  return [{ tool: name, args: a }];
}

const ORDER = { ALLOW: 0, HOLD: 1, BLOCK: 2 };
export function strictest(events) {
  return events.reduce((m, e) => (ORDER[e.decision] > ORDER[m.decision] ? e : m), { decision: 'ALLOW' });
}

// What the hook prints back. Allowed steps print nothing, so QwenWork's own
// confirmation rules still apply on top.
export function hookOutput(event) {
  if (!event || event.decision === 'ALLOW') return null;
  return {
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: 'deny',
      permissionDecisionReason: event.agentSay,
    },
  };
}

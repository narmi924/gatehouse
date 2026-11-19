const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function page(title, body) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>${esc(title)}</title><link rel="stylesheet" href="/static/ui/base.css"><style>.setup-roles{list-style:none;padding:0}.setup-roles li{border-bottom:1px solid var(--ink);padding:12px 0}.setup-roles code{display:block;overflow-wrap:anywhere;font-size:13px}label{display:block;margin:12px 0}input{width:100%;padding:12px;border:1px solid var(--rail);background:var(--paper);color:var(--ink)}button{padding:12px 20px}</style></head><body><main class="page"><header class="top"><a class="brand" href="/">BACK</a><span class="when">Gatehouse</span></header>${body}</main></body></html>`;
}

// Owner-only connector addresses are credentials.
export function setup(base, keys) {
  const rows = Object.entries(keys.roles).map(([role, key]) => `<li><span class="label">${esc(role)}</span><code>{ "url": "${esc(base)}/mcp/${esc(key)}" }</code></li>`).join('');
  return page('Gatehouse: connect', `<h1>Connect QwenWork</h1><p>Paste one of these into QwenWork: Connectors, Add, paste JSON. Each address can do one desk's work and ask you; none of them can approve.</p><ul class="setup-roles">${rows}</ul><h2>Hook address</h2><p class="mono" style="overflow-wrap:anywhere"><code>${esc(base)}/hook</code> with key <code>${esc(keys.hook)}</code></p><h2>LCIMS connection</h2><p>Current address: ${keys.lcims ? '****' + esc(keys.lcims.slice(-4)) : 'Not configured'}</p><form method="post" action="/setup/lcims"><label>LCIMS address <input type="password" name="url" autocomplete="new-password" required></label><button class="solid" type="submit">Save</button></form>`);
}

export function notFound() {
  return page('Not here', '<h1>Nothing here.</h1><p><a href="/">Back to this morning</a>.</p>');
}

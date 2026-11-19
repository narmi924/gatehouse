export const P = {
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
  undo: '<path d="M4 10a8 8 0 111 8M4 4v6h6"/>',
  mail: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M3.5 7.5 12 13l8.5-5.5"/>',
  pay: '<circle cx="12" cy="12" r="8.5"/><path d="M14.6 9.4c-.5-.9-1.5-1.4-2.6-1.4-1.6 0-2.8.8-2.8 2s1 1.7 2.8 2 2.8.9 2.8 2-1.2 2-2.8 2c-1.2 0-2.2-.5-2.7-1.4M12 6.3v11.4"/>',
  bin: '<path d="M4.5 7h15M9.5 7V4.8h5V7M6.5 7l1 12.2h9L17.5 7M10 10.5v5.5M14 10.5v5.5"/>',
  cart: '<path d="M3 5h2.6l2.3 9.6h9.6L19.6 8H7"/><circle cx="9.5" cy="18.5" r="1.4"/><circle cx="16.5" cy="18.5" r="1.4"/>',
  upload: '<path d="M12 15.5V4.5M7.8 8.6 12 4.4l4.2 4.2M5 15v4.2h14V15"/>',
  pencil: '<path d="M4.5 19.5l.9-4.1L16.2 4.6l3.2 3.2L8.6 18.6zM14 6.8l3.2 3.2"/>',
  lock: '<rect x="5.5" y="10.5" width="13" height="9.5" rx="2"/><path d="M8.5 10.5V8a3.5 3.5 0 017 0v2.5"/>',
  tag: '<path d="M3.8 4h8l8.4 8.4-7.8 7.8L4 11.8z"/><circle cx="8.3" cy="8.3" r="1.3"/>',
  term: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 10l3 2.5L7 15M12.5 15H17"/>',
  nums: '<path d="M5 8.5l2-1.5v10M10.5 9c0-1.2.9-2 2-2s2 .8 2 2c0 2-4 4-4 8h4.2M17.5 7H21l-2 4c1.3 0 2.2 1 2.2 2.6S20.2 17 19 17s-1.8-.5-2.2-1.4"/>',
  list: '<path d="M9 7h10M9 12h10M9 17h10"/><circle cx="5" cy="7" r="1"/><circle cx="5" cy="12" r="1"/><circle cx="5" cy="17" r="1"/>',
  tick: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  cross: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
  card: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M3 10h18"/>',
  id: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="11" r="2"/><path d="M5.8 16c.6-1.6 1.8-2.3 3.2-2.3s2.6.7 3.2 2.3M15 10h3.5M15 13.5h3.5"/>',
  folder: '<path d="M3 7.5V18a1.5 1.5 0 001.5 1.5h15A1.5 1.5 0 0021 18V9.5A1.5 1.5 0 0019.5 8H12l-2-2.5H4.5A1.5 1.5 0 003 7z"/>',
  doc: '<path d="M6.5 3.5h8l3 3V20.5h-11z"/><path d="M9 10h6M9 13.5h6M9 17h4"/>',
  right: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  left: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  gate: '<path d="M6 20.5V7.5M6 10.5h15"/><path d="M10.5 10.5v-3M15 10.5v-3M19.5 10.5v-3"/>',
  play: '<path d="M8 5.5v13l11-6.5z" fill="currentColor" stroke="none"/>',
};
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const num = v => { const n = Number(v); if (!Number.isFinite(n)) throw new RangeError('Invalid SVG number'); return n; };
const path = name => { if (!Object.hasOwn(P, name)) throw new RangeError('Unknown icon'); return P[name]; };
export function icon(name, size = 24, color = 'currentColor', stroke = 2) {
  return `<svg class="gh-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="${num(size)}" height="${num(size)}" fill="none" color="${esc(color)}" stroke="${esc(color)}" stroke-width="${num(stroke)}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path(name)}</svg>`;
}
export function g(name, x, y, scale = 1, color = '#15191C', stroke = 2, opacity = 1) {
  return `<g transform="translate(${num(x)} ${num(y)}) scale(${num(scale)})" fill="none" color="${esc(color)}" stroke="${esc(color)}" stroke-width="${num(stroke)}" stroke-linecap="round" stroke-linejoin="round" opacity="${num(opacity)}">${path(name)}</g>`;
}

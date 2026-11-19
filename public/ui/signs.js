import { g } from './icons.js';

const INK = 'var(--ink, #15191C)', GO = 'var(--go, #0B8F4D)', STOP = 'var(--stop, #D8281C)', WAIT = 'var(--wait, #F4A300)', PAPER = 'var(--paper, #FFFFFF)', MUTE = 'var(--mute, #7C8388)';
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const sizeOf = v => { const n = Number(v); if (!Number.isFinite(n) || n <= 0) throw new RangeError('Invalid sign size'); return n; };
const svg = (cls, size, view, body) => `<svg class="gh-sign ${cls}" xmlns="http://www.w3.org/2000/svg" viewBox="${view}" width="${sizeOf(size)}" height="${sizeOf(size)}" style="vertical-align:middle;flex-shrink:0" aria-hidden="true">${body}</svg>`;
export function stopSign(size = 48, iconName = 'mail') {
  return svg('gh-stop-sign', size, '0 0 48 48', `<circle cx="24" cy="24" r="20" fill="${PAPER}" stroke="${STOP}" stroke-width="5"/>${g(iconName, 13, 13, .92, INK, 2)}<path d="M10.2 10.2 37.8 37.8" stroke="${STOP}" stroke-width="5" stroke-linecap="round"/>`);
}
export function waitSign(size = 48, iconName = 'mail') {
  return svg('gh-wait-sign', size, '0 0 48 48', `<path d="M24 7.5 43 40H5z" fill="${WAIT}" stroke="${WAIT}" stroke-width="7" stroke-linejoin="round"/><path d="M24 7.5 43 40H5z" fill="none" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>${g(iconName, 14.6, 18.6, .78, INK, 2.3)}`);
}
export function goDot(size = 13) {
  return svg('gh-go-dot', size, '0 0 13 13', `<circle cx="6.5" cy="6.5" r="6.5" fill="${GO}"/>`);
}
export function noEntry(size = 22) {
  return svg('gh-no-entry', size, '0 0 22 22', `<circle cx="11" cy="11" r="10" fill="${STOP}" stroke="${PAPER}" stroke-width="2"/><rect x="5.5" y="9.3" width="11" height="3.4" rx="1" fill="${PAPER}"/>`);
}
export function tile(iconName, tone = 'stop', size = 24) {
  if (tone !== 'stop' && tone !== 'wait') throw new RangeError('Invalid tile tone');
  return svg(`gh-tile gh-tile-${tone}`, size, '0 0 24 24', `<rect width="24" height="24" rx="4.8" fill="${tone === 'stop' ? STOP : WAIT}"/>${g(iconName, 3, 3, .75, tone === 'stop' ? PAPER : INK, 2.3)}`);
}
export function token(letter, size = 26) {
  return `<svg class="gh-sign gh-token" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 26 26" width="${sizeOf(size)}" height="${sizeOf(size)}" style="vertical-align:middle;flex-shrink:0" role="img" aria-label="${esc(letter)}"><circle cx="13" cy="13" r="13" fill="${INK}"/><text x="13" y="17.6" text-anchor="middle" font-size="13.5" font-weight="700" fill="${PAPER}">${esc(letter)}</text></svg>`;
}
export function box({ label, value, tone = 'ink' }) {
  if (!['go', 'stop', 'ink'].includes(tone)) throw new RangeError('Invalid box tone');
  const color = { go: GO, stop: STOP, ink: INK }[tone];
  return `<div class="gh-box gh-box-${tone}" style="box-sizing:border-box;display:flex;align-items:center;justify-content:space-between;gap:12px;width:fit-content;max-width:100%;border:2.5px solid ${color};border-radius:12px;padding:10px 18px;color:${INK}"><span class="gh-box-label" style="font-size:10.5px;font-weight:600;line-height:1;letter-spacing:1.4px;text-transform:uppercase;color:${color};overflow-wrap:anywhere">${esc(label)}</span>${value == null ? '' : `<span class="gh-box-value" style="min-width:0;font-size:26px;font-weight:700;line-height:1;font-stretch:86%;overflow-wrap:anywhere">${esc(value)}</span>`}</div>`;
}
export function quote({ text, source }) {
  const long = Array.from(String(text ?? '')).length > 40;
  const body = String(text ?? '').split(/(\d+(?:[,.]\d+)*(?:%)?)/).map((part, i) => i % 2 ? `<strong style="font-weight:${long ? 600 : 700}">${esc(part)}</strong>` : esc(part)).join('');
  return `<blockquote class="gh-quote" style="margin:0;border-left:5px solid ${INK};padding:2px 0 2px 14px;color:${INK};overflow-wrap:anywhere"><div class="gh-quote-text" style="font-size:${long ? 17 : 20}px;font-weight:600;line-height:1.25;${long ? 'display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;overflow:hidden;text-overflow:ellipsis;' : ''}">${body}</div><div class="gh-quote-source" style="margin-top:8px;font-size:13px;font-weight:400;line-height:1.2;color:${MUTE}">${esc(source)}</div></blockquote>`;
}
export function compare(c) {
  const rows = c.rows ?? [];
  const label = (text, color, align = 'left') => `<div class="gh-compare-label" style="min-width:0;font-size:10.5px;font-weight:600;line-height:1.2;letter-spacing:1.4px;text-transform:uppercase;color:${color};text-align:${align};overflow-wrap:anywhere">${esc(text)}</div>`;
  if (c.layout === 'side') {
    const columns = 'grid-template-columns:minmax(0,128fr) minmax(30px,98fr) minmax(0,128fr)';
    const value = (text, color) => `<div class="gh-compare-value" style="box-sizing:border-box;min-width:0;min-height:58px;border:2.6px solid ${color};border-radius:10px;background:${PAPER};display:flex;align-items:center;justify-content:center;padding:2px;font-size:27px;font-weight:700;line-height:1.1;color:${INK};text-align:center;overflow-wrap:anywhere">${esc(text)}</div>`;
    return `<div class="gh-compare gh-compare-side" style="width:100%;color:${INK}"><div class="gh-compare-head" style="display:grid;width:calc(100% - 4px);margin-left:2px;margin-right:2px;${columns};margin-bottom:14px">${label(c.gotLabel, STOP)}<span></span>${label(c.knownLabel, GO, 'right')}</div>${rows.map(row => `<div class="gh-compare-row" style="display:grid;width:calc(100% - 4px);margin-left:2px;margin-right:2px;${columns};grid-template-rows:minmax(58px,auto) auto;min-height:88px;align-content:start;align-items:stretch">${value(row.got, STOP)}<div class="gh-compare-connector" style="min-width:0;position:relative;display:flex;align-items:center;justify-content:center"><svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" viewBox="0 0 98 2" preserveAspectRatio="none" style="position:absolute;width:100%;height:2px;left:0;top:calc(50% - 1px)"><path d="M0 1H98" fill="none" stroke="${INK}" stroke-width="1.6" stroke-dasharray="2 5" stroke-linecap="round"/></svg><span class="gh-compare-ne" aria-hidden="true" style="position:relative;display:flex;align-items:center;justify-content:center;width:30px;height:30px;flex-shrink:0;border-radius:50%;background:${INK};color:${PAPER};font-size:21px;font-weight:700;line-height:1">&#8800;</span></div>${value(row.known, GO)}<div class="gh-compare-source" style="grid-column:3;min-width:0;padding-top:4px;font-size:11.5px;font-weight:400;line-height:1.2;text-align:right;color:${MUTE};overflow-wrap:anywhere">${esc(row.source)}</div></div>`).join('')}</div>`;
  }
  if (c.layout !== 'stack') throw new RangeError('Invalid compare layout');
  const panel = (heading, raw, color, mark = '') => {
    const text = String(raw ?? ''), match = String(mark ?? '');
    // Match raw text first, never an escaped entity or caller-provided HTML.
    const at = match ? text.indexOf(match) : -1;
    const body = at < 0 ? esc(text) : `${esc(text.slice(0, at))}<span class="gh-compare-mark" style="background:${STOP};color:${PAPER};padding:1px 3px;border-radius:3px;box-decoration-break:clone;-webkit-box-decoration-break:clone">${esc(match)}</span>${esc(text.slice(at + match.length))}`;
    return `<div class="gh-compare-panel" style="box-sizing:border-box;min-width:0;border:2.5px solid ${color};border-radius:12px;padding:12px 14px">${label(heading, color)}<div class="gh-compare-address" style="margin-top:8px;font-family:ui-monospace, &quot;Cascadia Mono&quot;, Consolas, monospace;font-size:${text.length > 30 ? 14 : 16.5}px;line-height:1.25;white-space:pre-wrap;overflow-wrap:anywhere">${body}</div></div>`;
  };
  return `<div class="gh-compare gh-compare-stack" style="width:100%;color:${INK}">${rows.map(row => `<div class="gh-compare-pair" style="margin-bottom:12px">${panel(c.knownLabel, row.known, GO)}<div class="gh-compare-ne" aria-hidden="true" style="text-align:center;font-size:26px;font-weight:700;line-height:1.25;color:${STOP}">&#8800;</div>${panel(c.gotLabel, row.got, STOP, row.mark)}</div>`).join('')}</div>`;
}
export function struck(value) {
  return `<div class="gh-struck" style="display:flex;justify-content:center;text-align:center;color:${INK};font-size:86px;font-weight:700;line-height:1;font-stretch:80%"><span class="gh-struck-value" style="position:relative;max-width:100%;overflow-wrap:anywhere">${esc(value)}<span class="gh-struck-line" aria-hidden="true" style="position:absolute;left:-8px;right:-8px;top:46%;height:7px;background:${STOP};border-radius:4px;transform:rotate(-7deg)"></span></span></div>`;
}

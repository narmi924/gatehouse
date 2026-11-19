import { stopSign, waitSign, struck, box, compare, quote, goDot } from './ui/signs.js';
import { icon } from './ui/icons.js';
import { slideIn } from './ui/motion.js';

const style = document.createElement('style');
style.textContent = `
#cards{overflow:hidden;min-height:100svh}.gh-card{height:100svh;min-height:0;display:flex;flex-direction:column;touch-action:pan-y;overflow:visible}.gh-card .top{flex:none}.gh-content>*{flex:none}.gh-content{flex:1;min-height:0;display:flex;flex-direction:column;justify-content:flex-start}.gh-card .signbig{margin-top:22px;flex:none}.gh-card h2{text-align:center;margin:10px 0 0;font-size:34px;line-height:1.02;overflow-wrap:anywhere}.gh-card.side h2{text-align:left;font-size:36px;margin:22px 0 20px}.gh-big{margin-top:10px}.gh-caption{text-align:center;font-size:15px;color:var(--mute);margin-top:6px}.gh-command{font-size:22px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;background:var(--ink);color:var(--paper);border-radius:8px;padding:10px 12px;letter-spacing:-.8px}.gh-box-wrap{display:flex;justify-content:center;margin-top:22px}.gh-card .gh-compare{margin-top:22px}.gh-card.side .gh-compare{margin-top:0}.gh-card .gh-compare-pair:last-child{margin-bottom:0!important}.gh-source{display:flex;flex-wrap:wrap;align-items:center;gap:6px;font-size:13px;color:var(--mute);margin-top:10px}.gh-source-file{border:1.5px solid var(--ink);color:var(--ink);border-radius:4px;padding:3px 5px;overflow-wrap:anywhere;text-decoration:line-through;text-decoration-color:var(--stop);text-decoration-thickness:2px}.gh-source strong{color:var(--stop);font-weight:600}.gh-quote-wrap{margin-top:22px}.gh-card .say{margin:16px 0 0;font-size:17px;line-height:1.32;overflow-wrap:anywhere}.gh-footer{flex:none;padding-top:16px}.gh-card .acts{position:static}.gh-card .acts button:disabled{opacity:.4}.gh-feedback{font-size:13px;line-height:1.2;color:var(--stop);text-align:center;margin-top:6px;min-height:16px;overflow-wrap:anywhere}.gh-feedback.forbidden{color:var(--mute)}.gh-card .dots{position:static;margin-top:12px;flex-wrap:wrap}.gh-decided{color:var(--mute);font-size:15px;line-height:1.3}.gh-toast{position:fixed;top:0;left:50%;transform:translateX(-50%);width:min(100%,390px);padding:12px 16px;background:var(--ink);color:var(--paper);z-index:5;font-size:15px}.gh-empty{display:flex;flex-direction:column;height:100svh}.gh-empty h1{margin-top:36px}.gh-results{padding:0;list-style:none;overflow:auto;flex:1}.gh-results li{display:flex;align-items:flex-start;gap:10px;margin:16px 0;font-size:17px}.gh-results svg{margin-top:4px;flex:none}.gh-home{margin-top:auto;display:flex;align-items:center;justify-content:center;min-height:66px;border-radius:14px;text-decoration:none;font-weight:700;font-size:20px}.gh-error{color:var(--stop);overflow-wrap:anywhere}.gh-sheet-backdrop{position:fixed;inset:0;background:var(--ink);opacity:.28;z-index:10}.gh-sheet{position:fixed;bottom:0;left:50%;transform:translateX(-50%);width:min(100%,390px);height:54svh;background:var(--paper);border-radius:18px 18px 0 0;z-index:11;display:flex;flex-direction:column;padding:12px 16px max(16px,env(safe-area-inset-bottom));touch-action:pan-y}.gh-sheet-head{display:flex;align-items:center;justify-content:space-between;gap:12px;flex:none;min-height:44px;touch-action:none;color:var(--mute)}.gh-sheet-close{background:var(--paper);border:0;width:44px;height:44px;display:grid;place-items:center;color:var(--ink)}.gh-sheet-body{overflow:auto;overscroll-behavior:contain;white-space:pre-wrap;overflow-wrap:anywhere;font-size:17px;line-height:1.4;min-height:0}.gh-sheet mark{background:var(--stop);color:var(--paper);border-radius:3px;padding:0 2px}.gh-sheet-evidence{margin:16px 0}.gh-sheet-evidence strong{display:block;font-weight:700}.gh-sheet-evidence small{display:block;color:var(--mute);font-size:13px;margin-top:6px}
`;
document.head.append(style);

export function element(tag, className = '', text) {
  const el = document.createElement(tag);
  el.className = className;
  if (text != null) el.textContent = String(text);
  return el;
}
// Only shared renderers produce markup; API strings always enter through textContent.
export function graphic(markup) {
  const el = element('div');
  el.innerHTML = markup;
  return el;
}
export async function request(url, options) {
  const response = await fetch(url, { credentials: 'same-origin', ...options });
  const raw = await response.text();
  let data;
  try { data = JSON.parse(raw); } catch { data = { error: raw || response.statusText }; }
  if (!response.ok) throw Object.assign(new Error(data.error || response.statusText), { status: response.status });
  return data;
}

export function renderCard(card) {
  const page = element('article', `page gh-card${card.compare?.layout === 'side' ? ' side' : ''}`);
  page.dataset.card = card.id;
  const top = element('header', 'top');
  const back = element('a', 'brand', 'BACK'); back.href = card.company === 'lcims' ? '/?company=lcims' : '/';
  back.prepend(graphic(icon('left', 18)));
  top.append(back, element('span', 'when', card.meta));
  const content = element('div', 'gh-content');
  if (card.compare?.layout !== 'side') {
    const sign = graphic(card.kind === 'decide' ? waitSign(128, card.icon) : stopSign(190, card.icon));
    sign.className = 'signbig'; content.append(sign);
  }
  if (card.big) {
    const big = card.big.mono ? element('div', 'gh-big gh-command mono', card.big.value) : graphic(struck(card.big.value));
    if (!card.big.mono) big.className = 'gh-big';
    content.append(big);
    if (card.big.caption) content.append(element('div', 'gh-caption', card.big.caption));
  }
  if (card.title) content.append(element('h2', '', card.title));
  if (card.box) { const el = graphic(box(card.box)); el.className = 'gh-box-wrap'; content.append(el); }
  if (card.compare) { const el = graphic(compare(card.compare)); content.append(...el.childNodes); }
  if (card.selfSource) {
    const source = element('div', 'gh-source');
    source.append(element('span', 'gh-source-file', card.selfSource.file.split('/').at(-1)), element('span', '', card.selfSource.label), element('strong', '', 'not a source'));
    content.append(source);
  }
  if (card.quote) { const el = graphic(quote(card.quote)); el.className = 'gh-quote-wrap'; content.append(el); }
  if (card.note) content.append(element('p', 'say', card.note));
  const footer = element('footer', 'gh-footer');
  if (card.decided) {
    footer.append(element('p', 'gh-decided', card.decided.answer === 'approve'
      ? `You approved this at ${card.decided.at}. ${card.decided.result}`
      : `You sent this back at ${card.decided.at}. Nothing was done.`));
  } else if (card.buttons) {
    const acts = element('div', 'acts');
    for (const [side, data] of Object.entries(card.buttons)) {
      const tone = ({ stop: 'no', go: 'yes', ink: side === 'left' ? 'plain' : 'solid' })[data.tone] || 'plain';
      const button = element('button', tone); button.type = 'button'; button.dataset.action = data.action;
      if (card.kind === 'decide') button.append(graphic(icon(data.action === 'approve' ? 'tick' : 'cross', 20)));
      button.append(element('span', '', data.label)); acts.append(button);
    }
    footer.append(acts);
  }
  if (card.restore) {
    if (card.restore.at) footer.append(element('p', 'gh-decided', `Put back at ${card.restore.at}.`));
    else {
      const button = element('button', 'plain gh-restore'); button.type = 'button'; button.dataset.action = 'restore'; button.dataset.hold = card.id;
      button.append(graphic(icon('undo', 20)), element('span', '', 'Put it back')); footer.append(button);
    }
  }
  const feedback = element('div', 'gh-feedback'); feedback.setAttribute('role', 'status');
  footer.append(feedback, element('div', 'dots'));
  page.append(top, content, footer);
  return page;
}

export function mountCard(host, page, index, total, animate = true) {
  host.replaceChildren(page);
  const dots = page.querySelector('.dots');
  for (let i = 0; i < total; i++) {
    const dot = element('i', i === index ? 'on' : ''); dot.setAttribute('aria-hidden', 'true'); dots.append(dot);
  }
  dots.setAttribute('aria-label', `${index + 1} of ${total}`);
  fitCard(page);
  if (animate) slideIn(page);
}

export function fitCard(page) {
  const fit = () => {
    if (!page.isConnected) return;
    const content = page.querySelector('.gh-content'), footer = page.querySelector('.gh-footer');
    const sign = page.querySelector('.signbig svg');
    const note = page.querySelector('.say');
    if (sign) { const size = page.classList.contains('side') ? 0 : sign.classList.contains('gh-wait-sign') ? 128 : 190; sign.style.width = `${size}px`; sign.style.height = `${size}px`; }
    if (note) note.style.marginTop = '16px';
    const overflow = () => Math.max(0, content.scrollHeight - content.clientHeight, content.getBoundingClientRect().bottom - footer.getBoundingClientRect().top);
    if (sign && overflow() > 0) {
      const size = Math.max(96, parseFloat(sign.style.height) - overflow());
      sign.style.width = `${size}px`; sign.style.height = `${size}px`;
    }
    if (note && overflow() > 0) note.style.marginTop = `${Math.max(0, 16 - overflow())}px`;
    // Compact gaps only after the prescribed sign and note reductions.
    if (overflow() > 0) {
      content.querySelectorAll('.gh-quote-wrap,.gh-box-wrap,.gh-compare,.signbig').forEach(el => el.style.marginTop = '10px');
    }
  };
  fit();
  document.fonts?.ready.then(fit);
  const observer = new ResizeObserver(fit); observer.observe(page);
  const removed = new MutationObserver(() => { if (!page.isConnected) { observer.disconnect(); removed.disconnect(); } });
  if (page.parentNode) removed.observe(page.parentNode, { childList: true });
}

export function gestures(host, current, move, locked = () => false) {
  let start = null, dx = 0, wheel = 0, timer;
  const reset = () => { if (current()) current().style.transform = ''; dx = 0; };
  const finish = delta => { reset(); if (!locked() && Math.abs(delta) > host.clientWidth * .25) move(delta < 0 ? 1 : -1); };
  host.addEventListener('pointerdown', e => {
    if (locked() || !e.isPrimary || e.button !== 0 || e.target.closest('button,a')) return;
    current()?.getAnimations().forEach(a => a.cancel());
    start = { x: e.clientX, y: e.clientY, id: e.pointerId }; dx = 0;
    host.setPointerCapture(e.pointerId);
  });
  host.addEventListener('pointermove', e => {
    if (!start || e.pointerId !== start.id) return;
    const x = e.clientX - start.x, y = e.clientY - start.y;
    if (Math.abs(y) > Math.abs(x) && Math.abs(y) > 12) { start = null; reset(); return; }
    dx = x; if (current()) current().style.transform = `translateX(${dx}px)`;
  });
  host.addEventListener('pointerup', e => { if (start && e.pointerId === start.id) { const delta = dx; start = null; finish(delta); } });
  host.addEventListener('pointercancel', () => { start = null; reset(); });
  host.addEventListener('wheel', e => {
    if (locked() || Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
    e.preventDefault(); current()?.getAnimations().forEach(a => a.cancel());
    wheel -= e.deltaX * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? host.clientWidth : 1);
    if (current()) current().style.transform = `translateX(${wheel}px)`;
    clearTimeout(timer); timer = setTimeout(() => { const delta = wheel; wheel = 0; finish(delta); }, 140);
  }, { passive: false });
  window.addEventListener('keydown', e => {
    if (locked() || e.altKey || e.ctrlKey || e.metaKey || e.target.closest('input,textarea,select,[contenteditable]')) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); move(e.key === 'ArrowRight' ? 1 : -1); }
  });
}

export function completion(host, decided) {
  const page = element('section', 'page gh-empty');
  page.append(element('h1', '', decided.length ? 'All decided.' : 'Nothing needs you.'));
  const list = element('ul', 'gh-results');
  for (const card of decided) {
    const row = element('li');
    row.append(graphic(card.decided.answer === 'approve' ? goDot(12) : icon('cross', 18, 'var(--ink)')), element('span', '', card.title));
    list.append(row);
    if (card.restore) list.append(renderCard(card));
  }
  const back = element('a', 'plain gh-home', 'Back to the plan'); back.href = '/';
  page.append(list, back); host.replaceChildren(page);
}


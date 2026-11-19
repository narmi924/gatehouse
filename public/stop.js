import { renderCard, mountCard, request, gestures, element, graphic } from './card.js';
import { icon } from './ui/icons.js';

const host = document.querySelector('#cards');
let ids = [], index = -1, card, page, busy = false, sheet = null;
async function show(id, animate = true) {
  if (busy) return;
  busy = true;
  try {
    const next = await request(`/api/cards/${encodeURIComponent(id)}`);
    card = next; index = ids.indexOf(id); page = renderCard(card);
    mountCard(host, page, Math.max(0, index), ids.length || 1, animate);
    history.replaceState(null, '', `/stop/${encodeURIComponent(id)}${location.search}`);
  } catch (error) {
    if (page) page.querySelector('.gh-feedback').textContent = error.message;
    else {
      const shell = element('section', 'page gh-empty');
      const back = element('a', 'plain gh-home', 'Back to the plan'); back.href = '/';
      shell.append(element('p', 'gh-error', error.message), back); host.replaceChildren(shell);
    }
  } finally { busy = false; }
}
function move(delta, exit = false) {
  if (busy || sheet) return;
  const next = index + delta;
  if (next >= 0 && next < ids.length) show(ids[next]);
  else if (exit) location.assign(new URLSearchParams(location.search).get('company') === 'lcims' ? '/?company=lcims' : '/');
  else if (page) page.style.transform = '';
}
gestures(host, () => page, move, () => busy || !!sheet);

function highlighted(body, marks) {
  const fragment = document.createDocumentFragment(), text = String(body ?? '');
  const tokens = [...new Set((marks || []).filter(v => typeof v === 'string' && v.length))].sort((a, b) => b.length - a.length);
  let at = 0;
  while (at < text.length) {
    let found = -1, token = '';
    for (const value of tokens) {
      const pos = text.indexOf(value, at);
      if (pos >= 0 && (found < 0 || pos < found)) { found = pos; token = value; }
    }
    if (found < 0) { fragment.append(document.createTextNode(text.slice(at))); break; }
    fragment.append(document.createTextNode(text.slice(at, found)), element('mark', '', token));
    at = found + token.length;
  }
  return fragment;
}
function openSheet(action, trigger) {
  const backdrop = element('div', 'gh-sheet-backdrop');
  sheet = element('section', 'gh-sheet'); sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-modal', 'true');
  sheet.setAttribute('aria-label', trigger.textContent.trim());
  const head = element('div', 'gh-sheet-head');
  const close = element('button', 'gh-sheet-close'); close.type = 'button'; close.setAttribute('aria-label', 'Close'); close.append(graphic(icon('cross')));
  const content = element('div', 'gh-sheet-body');
  head.append(element('span', '', action === 'draft' && card.draft?.to ? `To ${card.draft.to}` : ''), close);
  sheet.append(head, content);
  const dialog = sheet;
  host.inert = true;
  document.body.append(backdrop, dialog); close.focus();
  let startY = null;
  const dismiss = () => {
    dialog.remove(); backdrop.remove(); sheet = null; host.inert = false;
    document.removeEventListener('keydown', keys); trigger.focus();
  };
  const keys = e => {
    if (e.key === 'Escape') { e.preventDefault(); dismiss(); }
    if (e.key === 'Tab') { e.preventDefault(); close.focus(); }
  };
  close.addEventListener('click', dismiss); backdrop.addEventListener('click', dismiss);
  document.addEventListener('keydown', keys);
  // A dedicated drag header leaves the evidence body independently scrollable.
  head.addEventListener('pointerdown', e => { if (e.target.closest('button') || !e.isPrimary || e.button !== 0) return; startY = e.clientY; head.setPointerCapture(e.pointerId); });
  head.addEventListener('pointermove', e => { if (startY != null) dialog.style.transform = `translate(-50%, ${Math.max(0, e.clientY - startY)}px)`; });
  head.addEventListener('pointerup', e => { if (startY == null) return; const delta = e.clientY - startY; startY = null; if (delta > 70) dismiss(); else dialog.style.transform = ''; });
  head.addEventListener('pointercancel', () => { startY = null; dialog.style.transform = ''; });
  if (action === 'draft') {
    content.append(highlighted(card.draft?.body, card.draft?.marks));
  } else {
    // Refetch rather than reusing potentially stale evidence from the carousel.
    request(`/api/cards/${encodeURIComponent(card.id)}`).then(fresh => {
      if (sheet !== dialog) return;
      const hits = fresh.hits || [];
      if (hits.length) {
        for (const hit of hits) {
          content.append(element('p', '', hit.line));
          for (const ev of hit.evidence || []) evidence(ev);
        }
      } else {
        if (fresh.note) content.append(element('p', '', fresh.note));
        for (const ev of fresh.evidence || (fresh.quote ? [fresh.quote] : [])) evidence(ev);
      }
    }).catch(error => { if (sheet === dialog) content.append(element('p', 'gh-error', error.message)); });
  }
  function evidence(ev) {
    const row = element('div', 'gh-sheet-evidence');
    row.append(element('strong', '', ev.quote ?? ev.text), element('small', '', ev.source ?? ev.file)); content.append(row);
  }
}
host.addEventListener('click', e => {
  const button = e.target.closest('button[data-action]');
  if (!button || busy || sheet) return;
  if (button.dataset.action === 'next') move(1, true);
  else if (['draft', 'details'].includes(button.dataset.action)) openSheet(button.dataset.action, button);
});
try {
  const id = decodeURIComponent(location.pathname.split('/').filter(Boolean).at(-1));
  const night = await request('/api/night' + (new URLSearchParams(location.search).get('company') === 'lcims' ? '?company=lcims' : '')); ids = night.turnedBack.map(item => item.event);
  if (!ids.includes(id)) ids.push(id);
  await show(id, false);
} catch (error) {
  const shell = element('section', 'page gh-empty');
  const back = element('a', 'plain gh-home', 'Back to the plan'); back.href = '/';
  shell.append(element('p', 'gh-error', error.message), back); host.replaceChildren(shell);
}


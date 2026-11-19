import { renderCard, mountCard, request, gestures, element, completion } from './card.js';
import { slideAway, pop } from './ui/motion.js';

const host = document.querySelector('#cards');
let cards = [], index = 0, busy = false, forbidden = false, page, toastTimer;
const decided = [];
function show(animate = true) {
  if (!cards.length) { page = null; completion(host, decided); return; }
  index = Math.max(0, Math.min(index, cards.length - 1));
  const card = cards[index];
  // Preserve the server's metadata suffix while updating the live queue position.
  page = renderCard({ ...card, meta: card.meta.replace(/^\d+ of \d+/, `${index + 1} of ${cards.length}`) });
  mountCard(host, page, index, cards.length, animate);
  history.replaceState(null, '', `${location.pathname}${location.search}#${encodeURIComponent(card.id)}`);
  if (forbidden) restrict();
}
function restrict() {
  page.querySelectorAll('button').forEach(b => b.disabled = true);
  const feedback = page.querySelector('.gh-feedback');
  feedback.classList.add('forbidden'); feedback.textContent = 'Only Mei decides here.';
}
function move(delta) {
  if (busy || !cards.length) return;
  const next = index + delta;
  if (next < 0 || next >= cards.length) { page.style.transform = ''; return; }
  index = next; show();
}
gestures(host, () => page, move, () => busy);
host.addEventListener('click', async e => {
  const button = e.target.closest('button[data-action]');
  if (!button || busy || forbidden) return;
  if (button.dataset.action === 'restore') {
    busy = true; button.disabled = true;
    try {
      const result = await request(`/api/holds/${encodeURIComponent(button.dataset.hold)}/restore`, { method: 'POST' });
      const updated = renderCard(result), previous = button.closest('.gh-card'); previous.replaceWith(updated);
      if (page === previous) { page = updated; cards[index] = result; }
      pop(updated.querySelector('.signbig'));
      const prior = decided.find(c => c.id === result.id); if (prior) Object.assign(prior, result);
    } catch (error) { button.disabled = false; button.closest('.gh-card').querySelector('.gh-feedback').textContent = error.message; }
    finally { busy = false; }
    return;
  }
  const action = button.dataset.action, card = cards[index], oldPage = page;
  if (!['approve', 'decline'].includes(action)) return;
  busy = true; oldPage.querySelectorAll('button').forEach(b => b.disabled = true);
  oldPage.querySelector('.gh-feedback').textContent = '';
  try {
    const result = await request(`/api/holds/${encodeURIComponent(card.id)}/${action}`, { method: 'POST' });
    const animation = slideAway(oldPage, action === 'approve' ? 'right' : 'left');
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) await animation.finished;
    decided.push(result);
    if (result.restore) cards[index] = result;
    else cards.splice(index, 1);
    show();
    document.querySelector('.gh-toast')?.remove(); clearTimeout(toastTimer);
    const toast = element('div', 'gh-toast', action === 'decline' ? 'Sent back. Nothing was done.' : result.decided?.result);
    toast.setAttribute('role', 'status'); document.body.append(toast);
    toastTimer = setTimeout(() => toast.remove(), 2000);
  } catch (error) {
    if (error.status === 403) { forbidden = true; restrict(); }
    else { oldPage.querySelector('.gh-feedback').textContent = error.message; oldPage.querySelectorAll('button').forEach(b => b.disabled = false); }
  } finally { busy = false; }
});
window.addEventListener('hashchange', () => {
  if (busy) return;
  const next = cards.findIndex(c => c.id === decodeURIComponent(location.hash.slice(1)));
  if (next >= 0) { index = next; show(); }
});
try {
  cards = await request('/api/cards?status=waiting');
  if (location.hash && !cards.some(c => c.id === decodeURIComponent(location.hash.slice(1)))) {
    const selected = await request(`/api/cards/${encodeURIComponent(decodeURIComponent(location.hash.slice(1)))}`);
    if (selected.decided) cards.unshift(selected);
  }
  const selected = cards.findIndex(c => c.id === decodeURIComponent(location.hash.slice(1)));
  index = Math.max(0, selected); show(false);
} catch (error) {
  const shell = element('section', 'page gh-empty');
  const back = element('a', 'plain gh-home', 'Back to the plan'); back.href = '/';
  shell.append(element('p', 'gh-error', error.message), back); host.replaceChildren(shell);
}


/**
 * Ask: one box under the landing card. The question goes to /api/ask, which reads it and answers from the
 * site's own tax engine. On for everyone; ?ask=0 hides it in this browser, ?ask=1 shows it again.
 * The answer is drawn as text: **bold** and line breaks only, links only to pages on this site.
 */
import { el, setChildren } from './util.js';

const KEY = 'taxcompass.ask.v1';

/** Is Ask on for this browser? Reads and remembers ?ask=1 / ?ask=0. */
export function askEnabled() {
  try {
    const v = new URLSearchParams(location.search).get('ask');
    if (v === '0') localStorage.setItem(KEY, 'off');
    if (v === '1') localStorage.removeItem(KEY);
    return localStorage.getItem(KEY) !== 'off';
  } catch { return true; }
}

/** One line of the answer: text with **bold** runs, as nodes (never HTML). */
function line(s) {
  return s.split(/\*\*(.+?)\*\*/g).map((part, i) => (i % 2 ? el('strong', {}, part) : part));
}
const sameSite = (href) => typeof href === 'string' && href.startsWith('/') && !href.startsWith('//');

export function renderAnswer(answer) {
  const text = String((answer && answer.text) || '');
  const links = ((answer && answer.links) || []).filter((l) => sameSite(l.href));
  return [
    ...text.split('\n').filter(Boolean).map((s) => el('p', {}, line(s))),
    links.length ? el('p', { class: 'ask-links' }, links.map((l) => el('a', { href: l.href }, `${l.label} →`))) : null,
  ];
}

export function initAsk(mount = document.getElementById('tax-quick')) {
  if (!mount || document.getElementById('ask')) return;
  const input = el('input', { type: 'text', class: 'ask-q', maxlength: '400', autocomplete: 'off', enterkeyhint: 'send',
    placeholder: 'e.g. 53 lakh CTC, any way left to cut the tax?', 'aria-label': 'Ask a salary or tax question' });
  const go = el('button', { type: 'submit', class: 'btn ask-go' }, 'Ask');
  const out = el('div', { class: 'ask-out', 'aria-live': 'polite' });
  const form = el('form', { class: 'ask-form', onsubmit: (e) => { e.preventDefault(); send(); } }, [input, go]);
  const box = el('section', { id: 'ask', class: 'card ask', 'aria-label': 'Ask a question' }, [
    el('h2', { class: 'ask-h' }, ['Or just ask ', el('span', { class: 'ask-beta' }, 'beta')]),
    form, out,
    el('p', { class: 'muted small ask-note' }, 'Your question is sent to our server and to Cloudflare’s AI to be read; we do not store it. Every figure comes from the same calculator as the card above, not from the AI.'),
  ]);
  mount.after(box);

  let busy = false;
  async function send() {
    const q = input.value.trim();
    if (q.length < 3 || busy) return;
    busy = true; go.disabled = true;
    setChildren(out, el('p', { class: 'muted' }, 'Working it out…'));
    try {
      const res = await fetch('/api/ask', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ q }) });
      const r = await res.json().catch(() => ({}));
      setChildren(out, res.ok && r.answer ? renderAnswer(r.answer) : el('p', { class: 'muted' }, r.error || 'Could not answer that just now. Try again in a moment.'));
    } catch {
      setChildren(out, el('p', { class: 'muted' }, 'Could not reach the server. Check your connection and try again.'));
    } finally { busy = false; go.disabled = false; }
  }
  return box;
}

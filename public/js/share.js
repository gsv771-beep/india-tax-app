/**
 * The Share button: "Share via" Facebook, X, LinkedIn, WhatsApp, and "Copy link". One script for the whole site:
 * calculators (index.html's panel heads), the salary pages and every article put a
 *   <button type="button" class="share-btn" data-share>Share</button>
 * in their markup, and this handles every such button by delegation, so buttons drawn later need nothing more.
 *
 * Privacy: nothing is loaded from the networks. The icons are drawn here (Simple Icons, CC0 1.0) and each one is
 * a plain link to the network's own share page, opened only when it is tapped. What is shared is the page's
 * canonical address, never the figures typed in (a calculator's address can carry them, ?ctc=). Each share is
 * counted (which network, and the article if it is one): a count, nothing about who.
 */
const ICON = {
  facebook: { color: '#0866FF', full: true, d: 'M9.101 23.691v-7.98H6.627v-3.667h2.474v-1.58c0-4.085 1.848-5.978 5.858-5.978.401 0 .955.042 1.468.103a8.68 8.68 0 0 1 1.141.195v3.325a8.623 8.623 0 0 0-.653-.036 26.805 26.805 0 0 0-.733-.009c-.707 0-1.259.096-1.675.309a1.686 1.686 0 0 0-.679.622c-.258.42-.374.995-.374 1.752v1.297h3.919l-.386 2.103-.287 1.564h-3.246v8.245C19.396 23.238 24 18.179 24 12.044c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.628 3.874 10.35 9.101 11.647Z' },
  x: { color: '#000000', d: 'M18.901 1.153h3.68l-8.04 9.19L24 22.846h-7.406l-5.8-7.584-6.638 7.584H.474l8.6-9.83L0 1.154h7.594l5.243 6.932ZM17.61 20.644h2.039L6.486 3.24H4.298Z' },
  linkedin: { color: '#0A66C2', d: 'M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z' },
  whatsapp: { color: '#25D366', d: 'M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z' },
};
const NAME = { facebook: 'Facebook', x: 'X', linkedin: 'LinkedIn', whatsapp: 'WhatsApp' };

/** The address and title to share: the canonical URL with no query or hash, and the page's own title. */
export function shareTarget(doc = document) {
  const canon = doc.querySelector('link[rel="canonical"]')?.getAttribute('href') || doc.location.href;
  const u = new URL(canon, doc.location.href); u.search = ''; u.hash = '';
  const og = doc.querySelector('meta[property="og:title"]')?.getAttribute('content');
  const title = String(og || doc.title || '').replace(/\s*[·|]\s*TaxCompass( India)?\s*$/, '').trim();
  return { url: u.toString(), title };
}

/** Each network's own share page for that address. */
export function shareLinks({ url, title }) {
  const e = encodeURIComponent;
  return {
    facebook: `https://www.facebook.com/sharer/sharer.php?u=${e(url)}`,
    x: `https://twitter.com/intent/tweet?url=${e(url)}&text=${e(title)}`,
    linkedin: `https://www.linkedin.com/sharing/share-offsite/?url=${e(url)}`,
    whatsapp: `https://wa.me/?text=${e(title ? `${title} ${url}` : url)}`,
  };
}

const svg = (k) => {
  const i = ICON[k];
  return i.full
    ? `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#fff"/><path fill="${i.color}" d="${i.d}"/></svg>`
    : `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="12" fill="${i.color}"/><path fill="#fff" transform="translate(5.6 5.6) scale(.533)" d="${i.d}"/></svg>`;
};
const COPY = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="12" fill="#7a8394"/><rect x="9.5" y="6.5" width="8" height="10" rx="1.2" fill="none" stroke="#fff" stroke-width="1.5"/><path d="M7.5 9v8.3c0 .7.5 1.2 1.2 1.2H15" fill="none" stroke="#fff" stroke-width="1.5" stroke-linecap="round"/></svg>';

const CSS = `
.share-btn{display:inline-flex;align-items:center;gap:6px;padding:7px 12px;border:1px solid #d8b99f;border-radius:4px;background:#fcf3eb;color:#1b2a41;font:600 .82rem/1 Inter,system-ui,-apple-system,"Segoe UI",sans-serif;letter-spacing:.02em;cursor:pointer}
.share-btn:hover,.share-btn[aria-expanded="true"]{border-color:#1b2a41;background:#fff}
.share-btn svg{width:15px;height:15px}
.share-pop{position:absolute;z-index:200;display:flex;gap:0;background:#fff;border:1px solid #e3c9b3;border-radius:14px;box-shadow:0 10px 30px rgba(27,42,65,.16);padding:14px 0;font-family:Inter,system-ui,-apple-system,"Segoe UI",sans-serif;color:#1b2a41;max-width:calc(100vw - 24px)}
.share-pop[hidden]{display:none}
.share-pop section{padding:0 18px}
.share-pop section+section{border-left:1px solid #e3c9b3}
.share-pop h3{margin:0 0 12px;font-family:inherit;font-size:.95rem;font-weight:500;line-height:1.2;letter-spacing:0;color:#1b2a41;white-space:nowrap}
.share-pop .row{display:flex;gap:10px}
.share-pop a,.share-pop button{display:block;width:40px;height:40px;padding:0;border:0;border-radius:50%;background:none;cursor:pointer}
.share-pop svg{width:40px;height:40px;display:block}
.share-pop a:focus-visible,.share-pop button:focus-visible{outline:3px solid rgba(122,31,43,.45);outline-offset:2px}
.share-pop .done{display:block;margin-top:6px;font-size:.72rem;color:#5f6672;min-height:1em;white-space:nowrap}
@media (max-width:380px){.share-pop section{padding:0 12px}.share-pop .row{gap:7px}.share-pop a,.share-pop button,.share-pop svg{width:36px;height:36px}}
`;
const SHARE_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/></svg>';

let pop = null, owner = null;

/** Count a share: the way out that was tapped, and on an article that it was shared. Counts only, once per tab each
 * (like every counter on the site), sent as the page goes, so it never delays the share. */
function countShare(net) {
  const slug = (location.pathname.match(/^\/articles\/([a-z0-9-]+)/) || [])[1];
  try { if (localStorage.getItem('taxcompass.nocount.v1')) return; } catch (e) { /* no storage: count */ }   // a browser its owner left out (/stats)
  for (const event of [`share:${net}`, ...(slug ? [`shared:${slug}`] : [])]) {
    try {
      if (sessionStorage.getItem(`tc.counted.${event}`)) continue;
      sessionStorage.setItem(`tc.counted.${event}`, '1');
    } catch (e) { /* no storage: count anyway */ }
    try { fetch('/api/counter', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ event }), keepalive: true }).catch(() => {}); } catch (e) { /* never in the way */ }
  }
}

function build() {
  pop = document.createElement('div');
  pop.className = 'share-pop'; pop.hidden = true; pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', 'Share this page');
  pop.innerHTML = `<section><h3>Share via</h3><div class="row">${Object.keys(ICON).map((k) => `<a data-net="${k}" target="_blank" rel="noopener noreferrer" aria-label="Share on ${NAME[k]}" title="${NAME[k]}">${svg(k)}</a>`).join('')}</div></section>`
    + `<section><h3>Copy link</h3><button type="button" data-copy aria-label="Copy link" title="Copy link">${COPY}</button><span class="done" aria-live="polite"></span></section>`;
  document.body.append(pop);
  pop.querySelector('[data-copy]').addEventListener('click', async () => {
    const { url } = shareTarget(), done = pop.querySelector('.done');
    countShare('copy');
    try { await navigator.clipboard.writeText(url); done.textContent = 'Copied'; } catch (e) {
      // no clipboard access (an old browser, or not https): show the address to copy by hand
      done.textContent = url;
    }
  });
  pop.addEventListener('click', (e) => { const a = e.target.closest('a[data-net]'); if (a) { countShare(a.dataset.net); setTimeout(close, 0); } });
}

function place(btn) {
  const r = btn.getBoundingClientRect(), w = pop.offsetWidth, gap = 8;
  const left = Math.max(12, Math.min(r.left, document.documentElement.clientWidth - w - 12));
  pop.style.left = `${left + window.scrollX}px`;
  pop.style.top = `${r.bottom + gap + window.scrollY}px`;
}

function open(btn) {
  if (!pop) build();
  const links = shareLinks(shareTarget());
  pop.querySelectorAll('a[data-net]').forEach((a) => { a.href = links[a.dataset.net]; });
  pop.querySelector('.done').textContent = '';
  pop.hidden = false; place(btn);
  owner?.setAttribute('aria-expanded', 'false');
  owner = btn; btn.setAttribute('aria-expanded', 'true');
}

function close() {
  if (pop) pop.hidden = true;
  owner?.setAttribute('aria-expanded', 'false'); owner = null;
}

/** Draw the icon into every Share button that has none yet (the markup only says "Share"). */
let styled = false;
function style() {
  if (styled) return; styled = true;
  const s = document.createElement('style'); s.textContent = CSS; document.head.append(s);
}

export function dress(root = document) {
  style();   // the button's own look, before anyone taps it
  root.querySelectorAll('[data-share]:not([data-dressed])').forEach((b) => {
    b.setAttribute('data-dressed', ''); b.setAttribute('aria-haspopup', 'dialog'); b.setAttribute('aria-expanded', 'false');
    b.insertAdjacentHTML('afterbegin', SHARE_ICON);
  });
}

if (typeof document !== 'undefined') {
  document.addEventListener('click', (e) => {
    const btn = e.target.closest?.('[data-share]');
    if (btn) { e.preventDefault(); if (owner === btn && !pop.hidden) close(); else open(btn); return; }
    if (pop && !pop.hidden && !e.target.closest?.('.share-pop')) close();
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && owner) { const b = owner; close(); b.focus(); } });
  window.addEventListener('resize', () => { if (owner) place(owner); });
  window.addEventListener('routechange', () => { close(); dress(); });
  window.addEventListener('taxcompass:navigate', close);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => dress()); else dress();
  // buttons drawn later (the salary pages arrive after the router) get their icon as they appear
  let queued = false;
  new MutationObserver(() => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; dress(); }); }).observe(document.documentElement, { childList: true, subtree: true });
}

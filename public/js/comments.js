/**
 * Comments under an article. A comment is feedback sent from the article (POST /api/feedback with the
 * article's address as its page): it is stored, emailed to the owner with a one-tap link to remove it, and shown
 * at once, unless it carries a link, an email address, a phone number or a PAN, which wait for the owner.
 * GET /api/feedback?page=/articles/<slug>/ returns the ones showing.
 * Names are shown as first name and initial; no email, no identifiers, nothing else is asked or kept.
 * The section is <section id="comments" data-page="/articles/<slug>/"> (articles/lib/page.mjs).
 */
const root = document.getElementById('comments');
if (root) {
  const page = root.dataset.page;
  const make = (tag, attrs = {}, kids = []) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) if (v != null) e.setAttribute(k, v);
    for (const c of [].concat(kids)) if (c != null) e.append(c);
    return e;
  };
  const date = (ts) => { try { return new Date(ts).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }); } catch { return ''; } };

  const list = make('div', { class: 'c-list' });
  const name = make('input', { id: 'c-name', maxlength: '40', autocomplete: 'given-name' });
  const text = make('textarea', { id: 'c-text', rows: '4', maxlength: '2000', required: '' });
  const trap = make('input', { name: 'website', tabindex: '-1', autocomplete: 'off', 'aria-hidden': 'true', class: 'c-trap' });
  const send = make('button', { type: 'submit', class: 'c-send' }, 'Post comment');
  const status = make('p', { class: 'c-status', role: 'status' });
  const form = make('form', { class: 'c-form', novalidate: '' }, [
    make('label', { for: 'c-name' }, ['First name ', make('small', {}, '(optional)')]), name,
    make('label', { for: 'c-text' }, 'Your comment'), text, trap,
    make('p', { class: 'c-rules' }, 'Please don’t post your salary details, PAN, phone number or email. Comments with a link or contact details are read before they appear.'),
    send, status,
  ]);
  root.replaceChildren(make('h2', {}, 'Comments'), list, form);

  // first name and initial, as the server shows names
  const shown = (n) => { const p = String(n || '').trim().split(/\s+/).filter(Boolean); return !p.length ? 'Anonymous' : p.length === 1 ? p[0] : `${p[0]} ${p[p.length - 1][0].toUpperCase()}.`; };
  const item = (c) => make('div', { class: 'c-item' }, [make('p', { class: 'c-meta' }, [make('b', {}, c.name), ` · ${date(c.ts)}`]), make('p', { class: 'c-text' }, c.message)]);
  fetch(`/api/feedback?page=${encodeURIComponent(page)}`).then((r) => (r.ok ? r.json() : null)).catch(() => null).then((d) => {
    const items = d && d.available && Array.isArray(d.items) ? d.items.filter((c) => c.page === page) : [];
    list.replaceChildren(...(items.length
      ? items.map(item)
      : [make('p', { class: 'c-none' }, 'No comments yet.')]));
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const message = text.value.trim();
    if (message.length < 3) { status.textContent = 'Please write a little more.'; text.focus(); return; }
    send.disabled = true; status.textContent = 'Sending…';
    try {
      const res = await fetch('/api/feedback', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: name.value.trim(), message, page, publicOk: true, website: trap.value }) });
      if (!res.ok) throw new Error(String(res.status));
      const d = await res.json().catch(() => ({}));
      text.value = '';
      if (d.posted) {
        list.querySelector('.c-none')?.remove();
        list.append(item({ name: shown(name.value), ts: new Date().toISOString(), message }));
        status.textContent = 'Posted. Thank you.';
      } else status.textContent = d.held ? 'Thank you. Because it has a link or contact details, it will appear once it has been read.' : 'Thank you. It will appear once it has been read.';
    } catch {
      status.textContent = 'Your comment could not be sent just now. Please try again later.';
    } finally { send.disabled = false; }
  });
}

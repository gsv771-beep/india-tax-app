/**
 * Comments under an article. A comment is feedback sent from the article (POST /api/feedback with the
 * article's address as its page): it is emailed to the owner, stored, and shown here only once the owner
 * approves it on /api/feedback-admin. GET /api/feedback?page=/articles/<slug>/ returns the approved ones.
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
    make('p', { class: 'c-rules' }, 'Comments appear once they have been read. Please don’t post your salary details, PAN, phone number or email.'),
    send, status,
  ]);
  root.replaceChildren(make('h2', {}, 'Comments'), list, form);

  fetch(`/api/feedback?page=${encodeURIComponent(page)}`).then((r) => (r.ok ? r.json() : null)).catch(() => null).then((d) => {
    const items = d && d.available && Array.isArray(d.items) ? d.items.filter((c) => c.page === page) : [];
    list.replaceChildren(...(items.length
      ? items.map((c) => make('div', { class: 'c-item' }, [make('p', { class: 'c-meta' }, [make('b', {}, c.name), ` · ${date(c.ts)}`]), make('p', { class: 'c-text' }, c.message)]))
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
      text.value = '';
      status.textContent = 'Thank you. Your comment will appear here once it has been read.';
    } catch {
      status.textContent = 'Your comment could not be sent just now. Please try again later.';
    } finally { send.disabled = false; }
  });
}

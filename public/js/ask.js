/**
 * Ask: the chat the landing page opens on (#ask-hero, drawn in index.html). A question goes to /api/ask,
 * which reads it and answers from the site's own tax engine; the answer is added to the thread.
 * Questions asked before this script arrived (window.__tcAsk.queue) are sent first. The salary the
 * conversation is about goes back with each question, so a follow-up ("what about the old regime?") is about it.
 * The answer is drawn as text: **bold** and line breaks only, links only to pages on this site.
 * The screen switch (chat / calculator) lives in index.html, so it works before any script.
 */
import { el, setChildren } from './util.js';
import { nextContext } from './ask-context.js';

/** One line of the answer: text with **bold** runs, as nodes (never HTML). */
function line(s) {
  return s.split(/\*\*(.+?)\*\*/g).map((part, i) => (i % 2 ? el('strong', {}, part) : part.split(/(?<![*\w])[*_](.+?)[*_](?![*\w])/g).map((p, j) => (j % 2 ? el('em', {}, p) : p))));
}
const sameSite = (href) => typeof href === 'string' && href.startsWith('/') && !href.startsWith('//');
// a source is shown only on an official host (the Supreme Court, Indian Kanoon, the tax department, RBI, IRDAI, CBIC,
// the Union Budget, the US IRS); tests/ask.test.mjs keeps this list and rules.json's in step
const OFFICIAL = ['api.sci.gov.in', 'indiankanoon.org', 'incometaxindia.gov.in', 'rbi.org.in', 'irdai.gov.in', 'cbic.gov.in', 'indiabudget.gov.in', 'irs.gov'];
const official = (href) => { try { const u = new URL(href); return u.protocol === 'https:' && OFFICIAL.some((o) => u.hostname === o || u.hostname.endsWith(`.${o}`)); } catch { return false; } };

/** An answer link opens the calculator screen for this visit (the visitor's own choice is not changed). */
const toCalc = () => document.documentElement.setAttribute('data-mode', 'calc');

export function renderAnswer(answer) {
  const text = String((answer && answer.text) || '');
  const links = ((answer && answer.links) || []).filter((l) => sameSite(l.href) || (l.external && official(l.href)));
  return [
    ...text.split('\n').filter(Boolean).map((s) => el('p', {}, line(s))),
    links.length ? el('div', { class: 'ask-links' }, links.map((l) => sameSite(l.href)
      ? el('a', { href: l.href, class: 'ask-link', onclick: toCalc }, [l.label, el('span', { 'aria-hidden': 'true' }, ' →')])
      : el('a', { href: l.href, class: 'ask-link ask-source', target: '_blank', rel: 'noopener noreferrer' }, [l.label, el('span', { 'aria-hidden': 'true' }, ' ↗')]))) : null,
  ];
}

/**
 * "Not right?" under an answer: nothing is sent until the visitor reads what is kept and presses Send. Then the
 * question, how Ask read it and an optional note go to /api/ask-feedback (kept 90 days, no IP, no profile).
 */
function reportButton(q, reading) {
  const wrap = el('div', { class: 'ask-report' });
  const open = el('button', { type: 'button', class: 'ask-report-open' }, 'Not right?');
  open.addEventListener('click', () => {
    const note = el('input', { type: 'text', class: 'ask-report-note', maxlength: '300', placeholder: 'What did you expect? (optional)', 'aria-label': 'What did you expect? (optional)' });
    const send = el('button', { type: 'button', class: 'ask-report-send' }, 'Send');
    const cancel = el('button', { type: 'button', class: 'ask-report-cancel' }, 'Cancel');
    const panel = el('div', { class: 'ask-report-panel' }, [
      el('p', { class: 'muted small' }, 'Send this question so we can fix the answer? We keep the question and how it was read, for up to 90 days. Not your IP or anything else. Please leave out PAN, Aadhaar and account numbers.'),
      note, el('div', { class: 'ask-report-actions' }, [send, cancel]),
    ]);
    cancel.addEventListener('click', () => setChildren(wrap, [open]));
    send.addEventListener('click', async () => {
      send.disabled = true;
      let msg = 'Thanks: sent. It will be used to fix the answer.';
      try {
        const res = await fetch('/api/ask-feedback', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ q, reading, note: note.value, consent: true }) });
        if (!res.ok) msg = ((await res.json().catch(() => ({}))).error) || 'Could not send it just now.';
      } catch { msg = 'Could not send it just now.'; }
      setChildren(wrap, [el('p', { class: 'muted small ask-report-done' }, msg)]);
    });
    setChildren(wrap, [panel]);
    note.focus({ preventScroll: true });
  });
  wrap.append(open);
  return wrap;
}

// the answer engine and its data, loaded only when a figure in "Your numbers" is changed
let engineP = null;
function engine() {
  if (!engineP) {
    const files = ['tax_rates', 'glossary', 'deductions', 'capital_gains', 'rules', 'loan_policy', 'car_charges', 'idle_money'];
    engineP = Promise.all([import('./ask-engine.js'), import('./ask-inputs.js'), ...files.map((f) => fetch(`/data/${f}.json`).then((r) => r.json()))])
      .then(([engine, inputs, rates, glossary, deductions, capgains, rules, loanPolicy, car, idle]) => ({ engine, inputs, data: { rates, glossary, deductions, capgains, rules, loanPolicy, car, idle } }))
      .catch((e) => { engineP = null; throw e; });
  }
  return engineP;
}

const typing = () => el('div', { class: 'ask-msg ask-bot ask-typing', 'aria-label': 'Working it out' }, [el('span'), el('span'), el('span')]);

export function initAsk() {
  const hero = document.getElementById('ask-hero');
  if (!hero || hero.hasAttribute('data-live')) return;
  const form = hero.querySelector('#ask-form'), input = hero.querySelector('#ask-q'), send = hero.querySelector('.ask-send');
  const thread = hero.querySelector('#ask-thread');
  let busy = false, inputs = null;
  const waiting = [];
  // the salary this conversation is about, from the last answer that had one: figures only, kept in this page
  let context = null;

  async function ask(q) {
    q = String(q || '').trim();
    if (q.length < 3) return;
    if (busy) { waiting.push(q); return; }
    busy = true; send.disabled = true;
    hero.classList.add('has-thread'); hero.classList.remove('is-waiting');
    input.value = '';
    const mine = el('div', { class: 'ask-msg ask-me' }, q);
    const dots = typing();
    thread.append(mine, dots);
    mine.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    let body, answered = null;
    inputs = null;
    try {
      const res = await fetch('/api/ask', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ q, context }) });
      const r = await res.json().catch(() => ({}));
      body = res.ok && r.answer ? renderAnswer(r.answer) : el('p', { class: 'muted' }, r.error || 'Could not answer that just now. Try again in a moment.');
      if (res.ok && r.answer) { answered = r.intent || {}; inputs = r.inputs || null; }
      if (res.ok) remember(r.intent);
    } catch {
      body = el('p', { class: 'muted' }, 'Could not reach the server. Check your connection and try again.');
    }
    const reply = el('div', { class: 'ask-msg ask-bot' });
    const content = el('div', { class: 'ask-body' });
    setChildren(content, body);
    reply.append(content);
    if (answered && inputs) reply.append(numbersCard(inputs, answered, content));
    if (answered) reply.append(reportButton(q, answered));
    dots.replaceWith(reply);
    mine.scrollIntoView({ block: 'start', behavior: 'smooth' });
    busy = false; send.disabled = false;
    if (waiting.length) ask(waiting.shift());
    else if (window.matchMedia('(pointer: fine)').matches) input.focus({ preventScroll: true });
  }

  /** What the next question is about: worked out by nextContext() in ask-engine.js, which the tests cover. */
  function remember(i) { if (i) context = nextContext(context, i); }

  /**
   * "Your numbers": the figures the answer used, each editable. Recalculate works the answer out again in this
   * browser with the same engine (js/ask-engine.js), so nothing is sent and no AI is used; the next question
   * then follows on from the changed figures.
   */
  function numbersCard(spec, reading, content) {
    let current = reading;
    const rows = [], moreRows = [];
    const fieldEl = (f) => {
      const id = `askn-${Math.random().toString(36).slice(2, 8)}`;
      let ctl;
      if (f.kind === 'choice') {
        ctl = el('select', { id, class: 'ask-num-in', dataset: { path: f.path, kind: f.kind } }, f.options.map(([v, label]) => el('option', { value: v, selected: (f.value || '') === v }, label)));
      } else {
        const shown = f.value == null ? '' : f.kind === 'amount' ? Math.round(f.value).toLocaleString('en-IN') : String(f.value);
        ctl = el('input', { id, class: 'ask-num-in', type: 'text', inputmode: f.kind === 'amount' ? 'text' : 'decimal', value: shown, placeholder: f.kind === 'amount' ? 'add' : f.kind === 'pct' ? '%' : 'add', autocomplete: 'off', dataset: { path: f.path, kind: f.kind } });
        ctl.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); recalc(); } });
      }
      const tag = f.from === 'assumed' ? el('span', { class: 'ask-num-tag' }, 'assumed') : null;
      return el('div', { class: 'ask-num' + (f.value == null ? ' is-empty' : '') }, [
        el('label', { for: id }, [f.label, f.hint ? el('small', {}, f.hint) : null]), el('div', { class: 'ask-num-ctl' }, [ctl, tag]),
      ]);
    };
    for (const f of spec.fields) (f.more ? moreRows : rows).push(fieldEl(f));
    const status = el('span', { class: 'ask-num-status muted small', 'aria-live': 'polite' });
    const go = el('button', { type: 'button', class: 'ask-num-go', onclick: () => recalc() }, 'Recalculate');
    const moreBox = moreRows.length ? el('div', { class: 'ask-num-more', hidden: true }, moreRows) : null;
    const moreBtn = moreRows.length ? el('button', { type: 'button', class: 'ask-num-morebtn', onclick: () => { moreBox.hidden = !moreBox.hidden; moreBtn.textContent = moreBox.hidden ? `More (${moreRows.length})` : 'Fewer'; } }, `More (${moreRows.length})`) : null;
    const card = el('div', { class: 'ask-nums' }, [
      el('p', { class: 'ask-nums-head' }, ['Your numbers ', el('span', { class: 'muted small' }, 'change any and recalculate')]),
      rows, moreBox, el('div', { class: 'ask-num-actions' }, [go, moreBtn, status]),
    ]);

    async function recalc() {
      const values = {}; let bad = false;
      for (const ctl of card.querySelectorAll('.ask-num-in')) {
        const { path, kind } = ctl.dataset, raw = ctl.value.trim();
        ctl.classList.remove('is-bad');
        if (kind === 'choice') { values[path] = raw; continue; }
        if (!raw) { values[path] = ''; continue; }
        const lib = await engine();
        const v = kind === 'amount' ? lib.inputs.parseAmount(raw) : parseFloat(raw);
        if (v == null || !Number.isFinite(v) || v < 0) { ctl.classList.add('is-bad'); bad = true; continue; }
        values[path] = v;
      }
      if (bad) { status.textContent = 'Check the marked figure: for example 25 lakh, 80k or 12,50,000.'; return; }
      go.disabled = true; status.textContent = 'Working it out…';
      try {
        const lib = await engine();
        const next = lib.inputs.applyInputs(current, values, lib.data);
        const a = lib.engine.answerFor(next, lib.data);
        setChildren(content, renderAnswer(a));
        current = next; remember(next);
        // the figures as they were read: "40k" shows as 40,000, and a filled field loses its dashed edge
        for (const ctl of card.querySelectorAll('.ask-num-in')) {
          const v = values[ctl.dataset.path];
          if (ctl.dataset.kind === 'amount' && typeof v === 'number') ctl.value = Math.round(v).toLocaleString('en-IN');
          ctl.closest('.ask-num').classList.toggle('is-empty', v === '' || v == null);
          const tag = ctl.parentNode.querySelector('.ask-num-tag'); if (tag && v !== '' && v != null) tag.remove();
        }
        status.textContent = 'Updated.';
      } catch { status.textContent = 'Could not recalculate here; ask it as a question instead.'; }
      go.disabled = false;
    }
    return card;
  }

  form.addEventListener('submit', (e) => { e.preventDefault(); ask(input.value); });
  hero.addEventListener('click', (e) => { const c = e.target.closest('.ask-chip'); if (c) ask(c.textContent); });
  hero.setAttribute('data-live', '');
  const early = (window.__tcAsk && window.__tcAsk.queue) || [];
  window.__tcAsk = { queue: [] };
  for (const q of early) ask(q);
}

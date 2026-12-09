/**
 * Ask: the chat the landing page opens on (#ask-hero, drawn in index.html). A question goes to /api/ask,
 * which reads it and answers from the site's own tax engine; the answer is added to the thread.
 * Questions asked before this script arrived (window.__tcAsk.queue) are sent first. The conversation's fact
 * sheet (every figure given so far, and what is being worked out: js/ask-facts.js) goes with each question and
 * comes back updated, so a follow-up ("with this CTC and above HRA, which regime?") is worked out on all of it.
 * The sheet is kept in this browser (localStorage) so the figures are there next visit; "Start over" clears it.
 * The answer is drawn as text: **bold** and line breaks only, links only to pages on this site.
 * The screen switch (chat / calculator) lives in index.html, so it works before any script.
 */
import { el, setChildren } from './util.js';

// the fact sheet, kept in this browser only: figures, never the questions
const STORE = 'taxcompass.ask.facts', KEEP_DAYS = 30;
function loadFacts() {
  try {
    const v = JSON.parse(localStorage.getItem(STORE) || 'null');
    return v && v.facts && typeof v.facts === 'object' && Date.now() - (v.at || 0) < KEEP_DAYS * 864e5 ? v.facts : {};
  } catch { return {}; }
}
function saveFacts(facts) {
  try { if (facts && Object.keys(facts).length) localStorage.setItem(STORE, JSON.stringify({ facts, at: Date.now() })); else localStorage.removeItem(STORE); } catch { /* private window: kept for this page only */ }
}
// what the "Remembering" line says about each figure
const LAKH = (v) => (v >= 1e7 ? `₹${+(v / 1e7).toFixed(2)} crore` : v >= 1e5 ? `₹${+(v / 1e5).toFixed(2)} lakh` : `₹${Math.round(v).toLocaleString('en-IN')}`);
const SAYS = [
  ['ctc', (v) => `CTC ${LAKH(v)}`], ['basic', (v) => `Basic ${LAKH(v)} a year`], ['hra_received', (v) => `HRA ${LAKH(v)} a year`],
  ['rent_paid', (v) => `rent ${LAKH(v)} a month`], ['city', (v) => v.charAt(0).toUpperCase() + v.slice(1)], ['c80', (v) => `80C ${LAKH(v)}`],
  ['health', (v) => `health insurance ${LAKH(v)}`], ['home_interest', (v) => `home-loan interest ${LAKH(v)}`], ['want_monthly', (v) => `in hand wanted ${LAKH(v)} a month`],
  ['letout_interest', (v) => `let-out interest ${LAKH(v)}`], ['letout_rent', (v) => `rent received ${LAKH(v)} a month`], ['gain', (v) => `gain ${LAKH(v)}`],
  ['taxable', (v) => `taxable income ${LAKH(v)}`], ['receipts', (v) => `receipts ${LAKH(v)}`], ['loan', (v) => `loan ${LAKH(v)}`], ['rate', (v) => `${v}% interest`],
  ['tenure', (v) => `${v} years`], ['price', (v) => `home ${LAKH(v)}`], ['down', (v) => `down payment ${LAKH(v)}`], ['take_home', (v) => `take-home ${LAKH(v)} a month`],
  ['car_price', (v) => `car ${LAKH(v)}`], ['sip', (v) => `SIP ${LAKH(v)} a month`], ['target', (v) => `goal ${LAKH(v)}`], ['corpus', (v) => `savings ${LAKH(v)}`],
  ['spend', (v) => `expenses ${LAKH(v)} a month`], ['idle', (v) => `idle ${LAKH(v)}`],
];
export function factsLine(facts) {
  const f = facts || {};
  return SAYS.filter(([k]) => f[k] != null && f[k] !== '').map(([k, say]) => say(f[k])).slice(0, 6).join(' · ');
}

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

/** A worked comparison (the surcharge answer): a short table, columns of figures, the total in bold. */
function answerTable(t) {
  if (!t || !Array.isArray(t.head) || !Array.isArray(t.rows)) return null;
  const strong = new Set(t.strong || []);
  return el('div', { class: 'ask-table-wrap' }, [
    t.caption ? el('p', { class: 'ask-table-cap muted small' }, t.caption) : null,
    el('table', { class: 'ask-table' }, [
      el('thead', {}, el('tr', {}, t.head.map((h, k) => el(k ? 'th' : 'td', k ? { scope: 'col' } : {}, String(h))))),
      el('tbody', {}, t.rows.map((r, n) => el('tr', { class: strong.has(n) ? 'is-total' : null }, r.map((c, k) => el(k ? 'td' : 'th', k ? {} : { scope: 'row' }, String(c)))))),
    ]),
  ]);
}
// what an answer's buttons do ("Show the old regime too"): set by the chat, which owns the thread
let onAction = null;

export function renderAnswer(answer) {
  const text = String((answer && answer.text) || '');
  const links = ((answer && answer.links) || []).filter((l) => sameSite(l.href) || (l.external && official(l.href)));
  const actions = ((answer && answer.actions) || []).filter((x) => x && x.label && x.reading);
  const was = answer && typeof answer.was === 'string' ? answer.was : null;
  return [
    was ? el('p', { class: 'ask-was' }, was === 'same' ? 'No change from the last answer.' : `Before: ${was}.`) : null,
    ...text.split('\n').filter(Boolean).map((s) => el('p', {}, line(s))),
    answerTable(answer && answer.table),
    ...((answer && answer.notes) || []).map((s) => el('p', { class: 'ask-note' }, line(String(s)))),
    actions.length ? el('div', { class: 'ask-actions' }, actions.map((x) => el('button', { type: 'button', class: 'ask-action', onclick: (e) => { e.currentTarget.disabled = true; if (onAction) onAction(x); } }, x.label))) : null,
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
    engineP = Promise.all([import('./ask-engine.js'), import('./ask-inputs.js'), import('./ask-facts.js'), ...files.map((f) => fetch(`/data/${f}.json`).then((r) => r.json()))])
      .then(([engine, inputs, facts, rates, glossary, deductions, capgains, rules, loanPolicy, car, idle]) => ({ engine, inputs, facts, data: { rates, glossary, deductions, capgains, rules, loanPolicy, car, idle } }))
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
  // the fact sheet: the figures from this browser's last visit, and what this conversation is working out
  // (a new visit starts on a new subject, with the figures kept)
  let facts = loadFacts(), subject = null;
  const memory = el('p', { class: 'ask-memory muted small', hidden: true });
  form.after(memory);
  function remember(f, a) {
    facts = f && typeof f === 'object' ? f : facts; subject = a === undefined ? subject : a;
    saveFacts(facts);
    const said = factsLine(facts);
    memory.hidden = !said;
    setChildren(memory, said ? [el('span', {}, `Remembering: ${said}`), ' ', el('button', { type: 'button', class: 'ask-forget', onclick: forget }, 'Start over')] : []);
  }
  function forget() {
    facts = {}; subject = null; saveFacts(facts);
    setChildren(thread, []); hero.classList.remove('has-thread');
    memory.hidden = true; setChildren(memory, []);
    input.focus({ preventScroll: true });
  }
  remember(facts, null);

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
      const res = await fetch('/api/ask', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ q, facts, ask: subject }) });
      const r = await res.json().catch(() => ({}));
      body = res.ok && r.answer ? renderAnswer(r.answer) : el('p', { class: 'muted' }, r.error || 'Could not answer that just now. Try again in a moment.');
      if (res.ok && r.answer) { answered = r.intent || {}; inputs = r.inputs || null; }
      if (res.ok && r.facts) remember(r.facts, r.ask ?? null);
    } catch {
      body = el('p', { class: 'muted' }, 'Could not reach the server. Check your connection and try again.');
    }
    dots.replaceWith(botReply(body, answered, inputs, q));
    mine.scrollIntoView({ block: 'start', behavior: 'smooth' });
    busy = false; send.disabled = false;
    if (waiting.length) ask(waiting.shift());
    else if (window.matchMedia('(pointer: fine)').matches) input.focus({ preventScroll: true });
  }

  /**
   * "Your numbers": the figures the answer used, each editable. Recalculate works the answer out again in this
   * browser with the same engine (js/ask-engine.js), so nothing is sent and no AI is used; the next question
   * then follows on from the changed figures.
   */
  /** One answer in the thread: the text, "Your numbers" when it worked something out, and "Not right?". */
  function botReply(body, reading, spec, q) {
    // one card at a time: the newest answer's; an older one would only be figures already answered
    if (spec) for (const old of thread.querySelectorAll('.ask-nums')) old.remove();
    const reply = el('div', { class: 'ask-msg ask-bot' });
    reply.append(el('div', { class: 'ask-body' }, [].concat(body)));
    if (reading && spec) reply.append(numbersCard(spec, reading, q));
    if (reading) reply.append(reportButton(q, reading));
    return reply;
  }

  function numbersCard(spec, reading, q) {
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
    // the figures the answer used first; the empty ones (add one to see what it changes) under More
    // (a card with nothing filled yet shows every field: those are what to fill in)
    const anyFilled = spec.fields.some((f) => f.value != null);
    for (const f of spec.fields) (f.more || (anyFilled && f.value == null) ? moreRows : rows).push(fieldEl(f));
    const status = el('span', { class: 'ask-num-status muted small', 'aria-live': 'polite' });
    const go = el('button', { type: 'button', class: 'ask-num-go', onclick: () => recalc() }, 'Recalculate');
    const moreBox = moreRows.length ? el('div', { class: 'ask-num-more', hidden: true }, moreRows) : null;
    const moreBtn = moreRows.length ? el('button', { type: 'button', class: 'ask-num-morebtn', onclick: () => { moreBox.hidden = !moreBox.hidden; moreBtn.textContent = moreBox.hidden ? `More (${moreRows.length})` : 'Fewer'; } }, `More (${moreRows.length})`) : null;
    const card = el('div', { class: 'ask-nums' }, [
      el('p', { class: 'ask-nums-head' }, ['Your numbers ', el('span', { class: 'muted small' }, 'change any and recalculate')]),
      rows, moreBox, el('div', { class: 'ask-num-actions' }, [go, moreBtn, status]),
    ]);

    let working = false;
    async function recalc() {
      if (working) return;   // one at a time: a second press while the engine loads would read half-changed fields
      working = true; go.disabled = true;
      let lib;
      try { lib = await engine(); } catch { status.textContent = 'Could not load the calculator; ask it as a question instead.'; working = false; go.disabled = false; return; }
      // every field read at once, after the engine is ready
      const values = {}; let bad = false;
      for (const ctl of card.querySelectorAll('.ask-num-in')) {
        const { path, kind } = ctl.dataset, raw = ctl.value.trim();
        ctl.classList.remove('is-bad');
        if (kind === 'choice') { values[path] = raw; continue; }
        if (!raw) { values[path] = ''; continue; }
        const v = kind === 'amount' ? lib.inputs.parseAmount(raw) : parseFloat(raw);
        if (v == null || !Number.isFinite(v) || v < 0) { ctl.classList.add('is-bad'); bad = true; continue; }
        values[path] = v;
      }
      if (bad) { status.textContent = 'Check the marked figure: for example 25 lakh, 80k or 12,50,000.'; working = false; go.disabled = false; return; }
      status.textContent = 'Working it out…';
      try {
        const next = lib.inputs.applyInputs(current, values, lib.data);
        // a figure that cannot be right is asked about, with what was probably meant, not worked out
        const wrong = lib.inputs.checkInputs(next);
        if (wrong.length) {
          for (const w of wrong) { const ctl = card.querySelector(`.ask-num-in[data-path="${w.path}"]`); if (ctl) ctl.classList.add('is-bad'); }
          status.textContent = wrong[0].message; working = false; go.disabled = false; return;
        }
        // what changed, said as the visitor's turn; the new answer below it, with its own card to change again
        const changed = spec.fields.filter((f) => String(values[f.path] ?? '') !== String(f.from === 'you' ? f.value ?? '' : ''))
          .map((f) => `${f.label.replace(/\s*\(.*?\)/g, '').replace(/,.*$/, '')}: ${values[f.path] === '' ? 'removed' : f.kind === 'amount' ? '₹' + Math.round(values[f.path]).toLocaleString('en-IN') : f.kind === 'pct' ? values[f.path] + '%' : f.kind === 'choice' ? (f.options.find(([v]) => v === values[f.path]) || [, values[f.path]])[1] : values[f.path]}`);
        const mine = el('div', { class: 'ask-msg ask-me ask-change' }, changed.length ? `Changed: ${changed.join('; ')}` : 'Recalculated');
        const a = lib.engine.answerFor(next, lib.data);
        const before = lib.engine.answerFor(current, lib.data);
        if (a.key && before && before.key) a.was = before.key === a.key ? 'same' : before.key;
        const reply = botReply(renderAnswer(a), next, lib.inputs.inputsFor(next, lib.data), `${q} (${mine.textContent})`);
        thread.append(mine, reply);
        remember(lib.facts.mergeReading(facts, current, next), lib.facts.askOf(next) || subject);
        // this card stays as the answer above it was worked out; the new card is the one to change next
        // back to the figures the answer above used, so the card and its answer match
        for (const ctl of card.querySelectorAll('.ask-num-in')) {
          const f = spec.fields.find((x) => x.path === ctl.dataset.path);
          ctl.value = !f || f.value == null ? '' : f.kind === 'amount' ? Math.round(f.value).toLocaleString('en-IN') : String(f.value);
          ctl.classList.remove('is-bad'); ctl.disabled = true;
        }
        go.remove(); if (moreBtn && moreBox.hidden) moreBtn.remove();
        status.textContent = 'Worked out again below.';
        mine.scrollIntoView({ block: 'start', behavior: 'smooth' });
      } catch { status.textContent = 'Could not recalculate here; ask it as a question instead.'; go.disabled = false; }
      working = false;
    }
    return card;
  }

  // an answer's button (the old regime next to the new): worked out here, as a new turn, like a recalculation
  onAction = async (x) => {
    try {
      const lib = await engine();
      const a = lib.engine.answerFor(x.reading, lib.data);
      remember(lib.facts.mergeReading(facts, null, x.reading), lib.facts.askOf(x.reading) || subject);
      const mine = el('div', { class: 'ask-msg ask-me ask-change' }, x.label);
      thread.append(mine, botReply(renderAnswer(a), x.reading, lib.inputs.inputsFor(x.reading, lib.data), x.label));
      mine.scrollIntoView({ block: 'start', behavior: 'smooth' });
    } catch { ask(x.label); }
  };
  form.addEventListener('submit', (e) => { e.preventDefault(); ask(input.value); });
  hero.addEventListener('click', (e) => { const c = e.target.closest('.ask-chip'); if (c) ask(c.textContent); });
  hero.setAttribute('data-live', '');
  const early = (window.__tcAsk && window.__tcAsk.queue) || [];
  window.__tcAsk = { queue: [] };
  for (const q of early) ask(q);
}

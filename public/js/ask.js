/**
 * Ask: the chat the landing page opens on (#ask-hero, drawn in index.html). A question goes to /api/ask,
 * which reads it and answers from the site's own tax engine; the answer is added to the thread.
 * Questions asked before this script arrived (window.__tcAsk.queue) are sent first. The salary the
 * conversation is about goes back with each question, so a follow-up ("what about the old regime?") is about it.
 * The answer is drawn as text: **bold** and line breaks only, links only to pages on this site.
 * The screen switch (chat / calculator) lives in index.html, so it works before any script.
 */
import { el, setChildren } from './util.js';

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

const typing = () => el('div', { class: 'ask-msg ask-bot ask-typing', 'aria-label': 'Working it out' }, [el('span'), el('span'), el('span')]);

export function initAsk() {
  const hero = document.getElementById('ask-hero');
  if (!hero || hero.hasAttribute('data-live')) return;
  const form = hero.querySelector('#ask-form'), input = hero.querySelector('#ask-q'), send = hero.querySelector('.ask-send');
  const thread = hero.querySelector('#ask-thread');
  let busy = false;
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
    try {
      const res = await fetch('/api/ask', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ q, context }) });
      const r = await res.json().catch(() => ({}));
      body = res.ok && r.answer ? renderAnswer(r.answer) : el('p', { class: 'muted' }, r.error || 'Could not answer that just now. Try again in a moment.');
      if (res.ok && r.answer) answered = r.intent || {};
      const i = r.intent;
      if (res.ok && i && i.intent === 'salary' && i.ctc) context = { ctc: i.ctc, bonus: i.bonus, bonus_on_top: i.bonus_on_top, employer_nps_pct: i.employer_nps_pct, rent_monthly: i.rent_monthly };
      // a general answer ("how to save tax?") asks for a CTC: the topic goes with the next question
      if (res.ok && i && i.intent === 'topic') {
        context = { ...(context || {}), topic: i.topic };
        // a rule's own figures (gratuity: Basic and years) go with the next question, so "and for 10 years?" works
        if (i.rule) { context.rule = i.rule; if (i.rule === 'gratuity') context.gratuity = { ...(i.figures || {}) }; }
        else { delete context.rule; delete context.gratuity; }
      } else if (res.ok && i && i.intent === 'salary' && context) { delete context.topic; delete context.rule; delete context.gratuity; }
      // the last calculation (an EMI, a SIP, a gain, a taxable income...), figures only, so "and at 9%?" changes just that
      if (res.ok && i && ['tool', 'gains', 'taxable', 'business', 'houseprop'].includes(i.intent)) {
        const { follow, via, ...rest } = i;
        context = { ...(context || {}), last: rest };
        delete context.rule; delete context.gratuity;
      } else if (res.ok && i && ['salary', 'topic'].includes(i.intent) && context) delete context.last;
    } catch {
      body = el('p', { class: 'muted' }, 'Could not reach the server. Check your connection and try again.');
    }
    const reply = el('div', { class: 'ask-msg ask-bot' });
    setChildren(reply, body);
    if (answered) reply.append(reportButton(q, answered));
    dots.replaceWith(reply);
    mine.scrollIntoView({ block: 'start', behavior: 'smooth' });
    busy = false; send.disabled = false;
    if (waiting.length) ask(waiting.shift());
    else if (window.matchMedia('(pointer: fine)').matches) input.focus({ preventScroll: true });
  }

  form.addEventListener('submit', (e) => { e.preventDefault(); ask(input.value); });
  hero.addEventListener('click', (e) => { const c = e.target.closest('.ask-chip'); if (c) ask(c.textContent); });
  hero.setAttribute('data-live', '');
  const early = (window.__tcAsk && window.__tcAsk.queue) || [];
  window.__tcAsk = { queue: [] };
  for (const q of early) ask(q);
}

/**
 * Runs a conversation through Ask the way the chat does, rules only: each question is read, then answered against
 * the conversation's fact sheet (js/ask-facts.js), which it updates for the next one. Returns each answer as one
 * string (text, notes and table rows), for checks in tests and tools.
 */
import { readFileSync } from 'node:fs';
import { readQuestion, answerFor } from '../public/js/ask-engine.js';
import { turn } from '../public/js/ask-facts.js';
import { figuresIn } from '../public/js/ask-calc.js';

const L = (f) => JSON.parse(readFileSync(new URL(`../public/data/${f}.json`, import.meta.url), 'utf8'));
export const DATA = { rates: L('tax_rates'), glossary: L('glossary'), deductions: L('deductions'), capgains: L('capital_gains'), rules: L('rules'), loanPolicy: L('loan_policy'), car: L('car_charges'), idle: L('idle_money') };

export const flat = (a) => [a.text, ...(a.notes || []), ...((a.table && a.table.rows) || []).map((r) => r.join(' '))].join('\n');

/** Each question's answer, and (with trace) the fact sheet and what was worked out after it. */
export function converse(questions, data = DATA, trace = null) {
  let state = {};
  return questions.map((q) => {
    const r = readQuestion(q, data.glossary);
    if (r.intent === 'tool' && !r.figures) r.figures = figuresIn(q);
    const t = turn(q, state, r, data);
    state = { facts: t.facts, ask: t.ask };
    if (trace) trace.push({ q, read: r.intent + (r.focus ? '/' + r.focus : '') + (r.tool ? '/' + r.tool : ''), ask: t.ask, facts: t.facts, answered: t.reading.intent });
    return flat(answerFor(t.reading, data));
  });
}

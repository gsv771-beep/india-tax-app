/**
 * Builds public/data/ask-examples.json: the worked examples the AI is shown, picked per question by
 * pickExamples() in js/ask-engine.js (the closest few, not the same fixed set every time).
 *
 * Sources: the hand-written EXAMPLES, the question bank's TRAIN split, and the review set (a regression set,
 * not a measure). Never the bank's test split or the held-out sets (ask-fresh, ask-fresh2): those measure
 * accuracy, and a question the AI has been shown cannot measure it. tests/ask.test.mjs checks both that, and
 * that this file is up to date.
 *
 * Each label is the reading the AI should give, as MODEL_SCHEMA fields. A bank question is admitted only when
 * the rules read it exactly as its expected reading says, so no example teaches a wrong label; kinds the AI
 * is never asked about (a sourced rule, a gain, a refusal...) are left out.
 *
 *   node tools/build-ask-examples.mjs          writes the file
 *   node tools/build-ask-examples.mjs --check  exits 1 if the file is out of date
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { readQuestion, EXAMPLES, modelLabel } from '../public/js/ask-engine.js';
import { BANK, split } from '../tests/ask-bank.mjs';
import { REVIEW } from '../tests/ask-review.mjs';
import { QUESTIONS, mismatches } from '../tests/ask-questions.mjs';

const glossary = JSON.parse(readFileSync(new URL('../public/data/glossary.json', import.meta.url), 'utf8'));
const out = new Map();
for (const [q, a] of EXAMPLES) out.set(q, a);
for (const { q, expect } of [...BANK.filter((x) => split(x.q) === 'train'), ...REVIEW, ...QUESTIONS]) {
  if (out.has(q)) continue;
  const r = readQuestion(q, glossary);
  if (mismatches(r, expect).length) continue;          // the rules misread it: not a safe label
  const label = modelLabel(r);
  if (label) out.set(q, label);
}
const file = new URL('../public/data/ask-examples.json', import.meta.url);
const text = JSON.stringify({ _meta: { purpose: 'Worked examples for the AI that reads Ask questions; built by tools/build-ask-examples.mjs, never by hand.', count: out.size }, examples: [...out].map(([q, a]) => [q, a]) }, null, 0).replace(/\],\[/g, '],\n[') + '\n';
if (process.argv.includes('--check')) {
  let now = ''; try { now = readFileSync(file, 'utf8'); } catch {}
  if (now !== text) { console.error('public/data/ask-examples.json is out of date: run node tools/build-ask-examples.mjs'); process.exit(1); }
  console.log(`ask-examples.json up to date (${out.size} examples)`);
} else { writeFileSync(file, text); console.log(`wrote ${out.size} examples`); }

/**
 * Asks the live site each benchmark question as a fresh conversation and saves what it answered.
 *   NODE_USE_ENV_PROXY=1 node benchmark/run-site.mjs     -> benchmark/site-answers.json
 */
import { writeFileSync } from 'node:fs';
import { QUESTIONS } from './questions.mjs';
const flat = (a) => [a.was ? `(Before: ${a.was})` : null, a.text, ...((a.table && a.table.rows) || []).map((r) => r.join('  ')), ...(a.notes || [])].filter(Boolean).join('\n');
const out = [];
for (const x of QUESTIONS) {
  let r = null;
  for (let t = 0; t < 3 && !r; t++) {
    try { const res = await fetch('https://taxcompass.org/api/ask', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ q: x.q, facts: {}, ask: null }) }); r = await res.json(); if (!r.answer) { console.log(x.id, res.status, r.error); r = null; await new Promise((ok) => setTimeout(ok, 30000)); } } catch (e) { await new Promise((ok) => setTimeout(ok, 5000)); }
  }
  out.push({ id: x.id, answer: r ? flat(r.answer) : '(no answer)', via: r && r.via, ai: r && r.ai });
  process.stdout.write('.');
  await new Promise((ok) => setTimeout(ok, 1500));
}
writeFileSync(new URL('./site-answers.json', import.meta.url), JSON.stringify(out, null, 1));
console.log('\nsaved', out.length);

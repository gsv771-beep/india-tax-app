#!/usr/bin/env node
/**
 * Score Ask on the question bank (tests/ask-bank.mjs): the rules alone, and each Workers AI model as the
 * site uses it (the model's reading, checked by fromModel, the rules where it gives way). Reports accuracy on
 * the 'test' split (never used as examples) and the 'train' split, every miss, and the gaps: questions the
 * site cannot answer yet, grouped by the rule or calculator they need.
 *
 *   node tools/ask-bank-eval.mjs                      the rules only
 *   CF_ACCOUNT_ID=... node tools/ask-bank-eval.mjs @cf/google/gemma-4-26b-a4b-it [...]
 * (in a cloud session the proxy adds the API token; run node with NODE_USE_ENV_PROXY=1)
 * Writes ask-bank-report.txt (git-ignored).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { readQuestion, extractionMessages, modelInput, replyText, fromModel } from '../public/js/ask-engine.js';
import { mismatches } from '../tests/ask-questions.mjs';
import { BANK, split } from '../tests/ask-bank.mjs';

const glossary = JSON.parse(readFileSync(new URL('../public/data/glossary.json', import.meta.url), 'utf8'));
const models = process.argv.slice(2);
const API = 'https://api.cloudflare.com/client/v4';
const headers = { authorization: `Bearer ${process.env.CF_API_TOKEN || 'proxy-adds-it'}`, 'content-type': 'application/json' };
const out = [];
const log = (s = '') => { console.log(s); out.push(s); };
const pct = (a, b) => `${a}/${b} (${b ? Math.round((100 * a) / b) : 0}%)`;

async function reading(model, q) {
  if (!model) return { got: readQuestion(q, glossary) };
  const t = Date.now();
  const res = await fetch(`${API}/accounts/${process.env.CF_ACCOUNT_ID}/ai/run/${model}`, { method: 'POST', headers, body: JSON.stringify(modelInput(model, extractionMessages(q))), signal: AbortSignal.timeout(30000) });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || body.success === false) throw new Error(`${res.status} ${JSON.stringify(body.errors || body).slice(0, 160)}`);
  const m = fromModel(replyText(body), q, glossary);
  const got = m ? (({ via, ...x }) => x)(m) : readQuestion(q, glossary);
  return { got, ms: Date.now() - t, neurons: body.result?.usage?.neurons, byModel: !!(m && !m.via) };
}

for (const model of [null, ...models]) {
  log(`\n=== ${model || 'rules only'}`);
  const res = { train: [0, 0], test: [0, 0] }, misses = [], times = [], neurons = [];
  let errors = 0, byModel = 0;
  for (const item of BANK) {
    const s = split(item.q);
    let r;
    try { r = await reading(model, item.q); } catch (e) { errors++; misses.push(`ERROR ${item.q} -> ${e.message.slice(0, 90)}`); continue; }
    if (r.ms) times.push(r.ms); if (r.neurons) neurons.push(r.neurons); if (r.byModel) byModel++;
    const bad = mismatches(r.got, item.expect);
    res[s][1]++;
    if (!bad.length) res[s][0]++; else misses.push(`[${s}] ${item.q}  -> ${bad.join(',')}  got ${JSON.stringify(r.got)}`);
  }
  log(`test ${pct(...res.test)}   train ${pct(...res.train)}   all ${pct(res.test[0] + res.train[0], res.test[1] + res.train[1])}${errors ? `   errors ${errors}` : ''}${model ? `   read by the model ${byModel}` : ''}`);
  if (times.length) { times.sort((a, b) => a - b); log(`latency median ${times[times.length >> 1]} ms, p90 ${times[Math.floor(times.length * 0.9)]} ms${neurons.length ? `, ${(neurons.reduce((a, b) => a + b, 0) / neurons.length).toFixed(1)} neurons a question` : ''}`); }
  for (const m of misses) log(`  miss ${m}`);
}

// the gaps: what cannot be answered yet, most asked first
const gaps = {};
for (const item of BANK) if (item.gap) (gaps[item.gap] = gaps[item.gap] || []).push(item);
log(`\n=== gaps: ${Object.values(gaps).flat().length} questions the site cannot answer yet, by what they need`);
for (const [g, items] of Object.entries(gaps).sort((a, b) => b[1].length - a[1].length)) log(`  ${String(items.length).padStart(2)}  ${g.padEnd(24)} e.g. ${items[0].q}`);
log(`\nbank: ${BANK.length} questions (${BANK.filter((b) => b.src !== 'variant').length} from Reddit, ${BANK.filter((b) => b.src === 'variant').length} variants), test ${BANK.filter((b) => split(b.q) === 'test').length} / train ${BANK.filter((b) => split(b.q) === 'train').length}`);
writeFileSync(new URL('../ask-bank-report.txt', import.meta.url), out.join('\n') + '\n');

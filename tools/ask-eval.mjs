#!/usr/bin/env node
/**
 * Score the Ask readers: the rules, and each Workers AI model live, on the tuned set (ask-questions.mjs)
 * and the held-out set (ask-unseen.mjs). Reports reading accuracy, what each got wrong, and latency.
 * The score that counts is the reading after fromModel's check, since that is what the site would use.
 *
 *   CF_ACCOUNT_ID=... CF_API_TOKEN=... node tools/ask-eval.mjs [model ...]
 *
 * CF_API_TOKEN: an API token with Account > Workers AI > Read. In a cloud session where the proxy adds the
 * token, leave it unset (and run node with NODE_USE_ENV_PROXY=1). CF_ACCOUNT_ID: found from the token when unset,
 * if the token may list accounts.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { readQuestion, extractionMessages, modelInput, replyText, fromModel } from '../public/js/ask-engine.js';
import { QUESTIONS, mismatches } from '../tests/ask-questions.mjs';
import { UNSEEN } from '../tests/ask-unseen.mjs';
import { UNSEEN2 } from '../tests/ask-unseen2.mjs';

const glossary = JSON.parse(readFileSync(new URL('../public/data/glossary.json', import.meta.url), 'utf8'));
const MODELS = process.argv.slice(2).length ? process.argv.slice(2) : [
  '@cf/openai/gpt-oss-20b', '@cf/zai-org/glm-4.7-flash', '@cf/mistralai/mistral-small-3.1-24b-instruct', '@cf/meta/llama-4-scout-17b-16e-instruct',
  '@cf/meta/llama-3.3-70b-instruct-fp8-fast', '@cf/qwen/qwen3.8-27b', '@cf/google/gemma-4-26b-a4b-it',
];
const API = 'https://api.cloudflare.com/client/v4';
const headers = { authorization: `Bearer ${process.env.CF_API_TOKEN || 'proxy-adds-it'}`, 'content-type': 'application/json' };

async function account() {
  if (process.env.CF_ACCOUNT_ID) return process.env.CF_ACCOUNT_ID;
  const r = await (await fetch(`${API}/accounts`, { headers })).json();
  if (!r.success || !r.result.length) throw new Error(`cannot list accounts: ${JSON.stringify(r.errors)}`);
  return r.result[0].id;
}

async function run(acct, model, q) {
  const t = Date.now();
  const res = await fetch(`${API}/accounts/${acct}/ai/run/${model}`, { method: 'POST', headers, body: JSON.stringify(modelInput(model, extractionMessages(q))), signal: AbortSignal.timeout(30000) });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || body.success === false) throw new Error(`${res.status} ${JSON.stringify(body.errors || body).slice(0, 200)}`);
  const u = body.result && body.result.usage;
  return { text: replyText(body), ms: Date.now() - t, neurons: u && u.neurons };
}

const pct = (a, b) => `${a}/${b} (${Math.round((100 * a) / b)}%)`;
const sets = { tuned: QUESTIONS, unseen: UNSEEN, fresh: UNSEEN2 };
const report = [];
const log = (s) => { console.log(s); report.push(s); };

// the rules
for (const [name, set] of Object.entries(sets)) {
  const miss = set.filter(({ q, expect }) => mismatches(readQuestion(q, glossary), expect).length);
  log(`rules  ${name.padEnd(6)} ${pct(set.length - miss.length, set.length)}`);
  for (const m of miss) log(`         miss: ${m.q}  -> ${mismatches(readQuestion(m.q, glossary), m.expect).join(',')}`);
}

const acct = await account();
for (const model of MODELS) {
  log(`\n${model}`);
  const times = [], neurons = [];
  for (const [name, set] of Object.entries(sets)) {
    let raw = 0, used = 0, fellBack = 0, errors = 0; const misses = [];
    for (const { q, expect } of set) {
      let got = null;
      try {
        const r = await run(acct, model, q); times.push(r.ms); if (r.neurons) neurons.push(r.neurons);
        got = fromModel(r.text, q, glossary);
        if (got && !got.via && !mismatches(got, expect).length) raw++;   // the model alone was right
        if (got && got.via === 'rules') fellBack++;
      } catch (e) { errors++; misses.push(`${q}  -> error ${e.message.slice(0, 80)}`); }
      const final = got ? (({ via, ...x }) => x)(got) : readQuestion(q, glossary);   // what the site would answer from
      const bad = mismatches(final, expect);
      if (!bad.length) used++; else if (got) misses.push(`${q}  -> ${bad.join(',')} ${JSON.stringify(final)}`);
    }
    log(`  ${name.padEnd(6)} model alone ${pct(raw, set.length)}  |  as the site uses it ${pct(used, set.length)}  |  caught and handed to rules ${fellBack}${errors ? `  |  errors ${errors}` : ''}`);
    for (const m of misses) log(`         miss: ${m}`);
  }
  times.sort((a, b) => a - b);
  if (times.length) log(`  latency median ${times[Math.floor(times.length / 2)]} ms, p90 ${times[Math.floor(times.length * 0.9)]} ms${neurons.length ? `  |  ${(neurons.reduce((a, b) => a + b, 0) / neurons.length).toFixed(1)} neurons a question (free: 10,000 a day)` : ''}`);
}
writeFileSync(new URL('../ask-eval-report.txt', import.meta.url), report.join('\n') + '\n');

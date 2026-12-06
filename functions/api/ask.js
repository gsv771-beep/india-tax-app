/**
 * POST /api/ask { q } -> { answer: { text, links }, intent, via, model }
 *
 * The model only reads the question: which kind it is and the figures in it, as JSON. Every number in the
 * answer comes from the site's own tax engine (js/ask-engine.js), so a model can misread a question but
 * cannot invent a tax figure. Its reading is kept only where the figures appear in the question; otherwise,
 * or when Workers AI is unavailable, slow or over the day's cap, the rules reader answers instead.
 *
 * Nothing about the question is stored: one count a day ('asks'), no text, no identifiers.
 * Bindings: AI (Workers AI, optional), DB (D1, optional: the daily cap), ASSETS (the static files).
 * Vars: ASK_MODEL (default below), ASK_DAILY_CAP (model calls a day, default 1000, well inside the free 10,000 neurons; past it the rules answer).
 */
import { json, ensureSchema, bump, istDay } from '../_lib.js';
import { readQuestion, extractionMessages, modelInput, replyText, fromModel, answerFor } from '../../public/js/ask-engine.js';

// chosen on tools/ask-eval.mjs, Dec 2026: as accurate as any on Workers AI, 6 neurons a question (~1,600 a day free)
export const DEFAULT_MODEL = '@cf/google/gemma-4-26b-a4b-it';
const TIMEOUT_MS = 8000;

let cache = null;   // rates and glossary, once per isolate
async function data(env, url) {
  if (cache) return cache;
  const get = async (p) => (await env.ASSETS.fetch(new URL(p, url))).json();
  const [rates, glossary] = await Promise.all([get('/data/tax_rates.json'), get('/data/glossary.json')]);
  cache = { rates, glossary };
  return cache;
}

/** Today's count so far; null when there is no database (then there is no cap to apply). */
async function asksToday(db) {
  try {
    await ensureSchema(db);
    const row = await db.prepare('SELECT value FROM counter_days WHERE day = ? AND name = ?').bind(istDay(), 'asks').first();
    return row ? row.value : 0;
  } catch { return null; }
}

async function runModel(env, model, q) {
  const call = env.AI.run(model, modelInput(model, extractionMessages(q)));
  const timeout = new Promise((_, no) => setTimeout(() => no(new Error('timeout')), TIMEOUT_MS));
  return replyText(await Promise.race([call, timeout]));
}

export async function onRequestPost({ request, env }) {
  let body; try { body = await request.json(); } catch { return json({ error: 'Invalid JSON body.' }, 400); }
  const q = String((body && body.q) || '').replace(/\s+/g, ' ').trim();
  if (q.length < 3) return json({ error: 'Ask a question.' }, 400);
  if (q.length > 400) return json({ error: 'Keep it under 400 characters.' }, 400);
  if (!env.ASSETS) return json({ error: 'Not available.' }, 503);

  const { rates, glossary } = await data(env, request.url);
  const model = env.ASK_MODEL || DEFAULT_MODEL;
  const capVar = env.ASK_DAILY_CAP;
  const cap = capVar != null && capVar !== '' && Number.isFinite(+capVar) ? Math.max(0, Math.round(+capVar)) : 1000;   // 0 turns the model off

  let intent = null, via = 'rules';
  const used = env.DB ? await asksToday(env.DB) : null;
  if (env.AI && cap > 0 && (used == null || used < cap)) {
    try {
      const got = fromModel(await runModel(env, model, q), q, glossary);
      if (got) { via = got.via || 'model'; delete got.via; intent = got; }
    } catch { /* slow or down: the rules answer */ }
    if (env.DB) { try { await bump(env.DB, 'asks'); } catch { /* the count is not worth failing for */ } }
  }
  if (!intent) intent = readQuestion(q, glossary);

  const answer = answerFor(intent, { rates, glossary });
  return json({ answer, intent, via, model: via === 'model' ? model : null });
}

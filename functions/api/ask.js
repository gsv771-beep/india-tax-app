/**
 * POST /api/ask { q, facts?, ask? } -> { answer: { text, links }, intent, inputs, facts, ask, via, model }
 *
 * The model only reads the question: which kind it is and the figures in it, as JSON. Every number in the
 * answer comes from the site's own tax engine (js/ask-engine.js), so a model can misread a question but
 * cannot invent a tax figure. Its reading is kept only where the figures appear in the question; otherwise,
 * or when Workers AI is unavailable, slow or over a cap, the rules reader answers instead.
 *
 * facts, ask: the conversation's fact sheet (js/ask-facts.js): every figure the visitor has given (CTC, rent,
 * city, a loan, a SIP...) and what is being worked out. Kept in the visitor's browser and sent back with each
 * question, so "with this CTC and above HRA, which regime?" is worked out on all of them. Figures only; not
 * stored here. An older page still sends `context` (the salary alone) and is answered the old way.
 *
 * Limits, so one visitor cannot spend the day's AI on their own:
 *   per visitor   60 questions and 40 AI readings in 10 minutes; past the first a 429, past the second the
 *                 rules read the question. Kept in this isolate's memory only, keyed by a hash of the
 *                 connection address, and never written anywhere.
 *   per hour      ASK_HOURLY_CAP AI readings (default 600), so a burst cannot take the whole day's
 *   per day       ASK_DAILY_CAP AI readings (default 3000, above Groq's free daily limit); 0 turns the AI off
 *
 * Nothing about the question is stored: counts only (asks a day, AI readings an hour), no text, no identifiers.
 * Bindings: AI (Workers AI, optional), DB (D1, optional: the caps), ASSETS (the static files).
 *
 * Which AI reads the question, in order, each only if set up and each falling through to the next on any error:
 *   GROQ_API_KEY (secret)  Groq's OpenAI-compatible API; GROQ_MODEL picks the model (default openai/gpt-oss-20b);
 *                          GROQ_BASE_URL overrides the endpoint (e.g. through an AI Gateway with logging off)
 *   AI (binding)           Workers AI, ASK_MODEL (default below)
 *   neither, or both fail  the rules reader
 */
import { json, ensureSchema, bump, istDay } from '../_lib.js';
import { readQuestion, extractionMessages, modelInput, replyText, fromModel, answerFor, followUp, cleanContext, pickExamples } from '../../public/js/ask-engine.js';
import { turn, cleanFacts, cleanAsk, factsToReading } from '../../public/js/ask-facts.js';
import { figuresIn } from '../../public/js/ask-calc.js';
import { FIRM_KINDS } from '../../public/js/ask-kinds.js';
import { inputsFor } from '../../public/js/ask-inputs.js';

// chosen on tools/ask-eval.mjs, Dec 2026: as accurate as any on Workers AI, 6 neurons a question (~1,600 a day free)
export const DEFAULT_MODEL = '@cf/google/gemma-4-26b-a4b-it';
const TIMEOUT_MS = 8000;
// generous while the site is small: Groq's own free limits are the real ceiling, these only stop one visitor
// (or a script) taking all of it
const WINDOW_MS = 10 * 60 * 1000, MAX_ASKS = 60, MAX_AI = 40;

let cache = null;   // the data files the answers are built from, once per isolate
async function data(env, url) {
  if (cache) return cache;
  const get = async (p) => (await env.ASSETS.fetch(new URL(p, url))).json();
  const [rates, glossary, deductions, capgains, rules, loanPolicy, car, idle] = await Promise.all(['tax_rates', 'glossary', 'deductions', 'capital_gains', 'rules', 'loan_policy', 'car_charges', 'idle_money'].map((f) => get(`/data/${f}.json`)));
  // the AI's worked examples; without them it is shown the fixed set in ask-engine.js
  let examples = null; try { examples = await get('/data/ask-examples.json'); } catch { examples = null; }
  cache = { rates, glossary, deductions, capgains, rules, loanPolicy, car, idle, examples };
  return cache;
}

// ---------------------------------------------------------------- per-visitor limits, in memory only
const seen = new Map();   // hash -> { asks: [times], ai: [times] }
export function _resetLimits() { seen.clear(); }
async function visitorKey(request) {
  const ip = request.headers.get('cf-connecting-ip') || request.headers.get('x-real-ip') || '';
  if (!ip) return null;
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`taxcompass-ask:${ip}`)));
  return Array.from(d.slice(0, 12), (b) => b.toString(16).padStart(2, '0')).join('');
}
function visitor(key, now) {
  if (!key) return null;
  if (seen.size > 5000) seen.clear();   // bounded: a flood empties it rather than growing it
  const v = seen.get(key) || { asks: [], ai: [] };
  v.asks = v.asks.filter((t) => now - t < WINDOW_MS);
  v.ai = v.ai.filter((t) => now - t < WINDOW_MS);
  seen.set(key, v);
  return v;
}

// ---------------------------------------------------------------- the day's and the hour's AI readings
const capOf = (v, d) => (v != null && v !== '' && Number.isFinite(+v) ? Math.max(0, Math.round(+v)) : d);
const hourOf = (now) => new Date(now).toISOString().slice(0, 13);   // UTC, e.g. 2026-12-06T18
async function usedSoFar(db, now) {
  try {
    await ensureSchema(db);
    await db.prepare('CREATE TABLE IF NOT EXISTS ask_hours (hour TEXT PRIMARY KEY, value INTEGER NOT NULL DEFAULT 0)').run();
    const day = await db.prepare('SELECT value FROM counter_days WHERE day = ? AND name = ?').bind(istDay(now), 'asks').first();
    const hour = await db.prepare('SELECT value FROM ask_hours WHERE hour = ?').bind(hourOf(now)).first();
    return { day: day ? day.value : 0, hour: hour ? hour.value : 0 };
  } catch { return null; }
}
async function countReading(db, now) {
  await bump(db, 'asks');
  await db.prepare('INSERT INTO ask_hours (hour, value) VALUES (?, 1) ON CONFLICT(hour) DO UPDATE SET value = value + 1').bind(hourOf(now)).run();
  await db.prepare('DELETE FROM ask_hours WHERE hour < ?').bind(hourOf(now - 2 * 86400000)).run();
}

async function runModel(env, model, q, shots) {
  const call = env.AI.run(model, modelInput(model, extractionMessages(q, shots)));
  const timeout = new Promise((_, no) => setTimeout(() => no(new Error('timeout')), TIMEOUT_MS));
  return replyText(await Promise.race([call, timeout]));
}

export const DEFAULT_GROQ_MODEL = 'openai/gpt-oss-20b';
// Groq's free limits are per model: when the first is used up (429), the next one reads the question
export const DEFAULT_GROQ_MODELS = ['openai/gpt-oss-20b', 'openai/gpt-oss-120b'];
// what Groq says is left, from the headers of its last reply for each model (requests a day, tokens a minute)
const quota = new Map();
function noteQuota(model, h) {
  const n = (k) => { const v = h.get(k); return v != null && v !== '' && Number.isFinite(+v) ? +v : null; };
  const q = { requests_limit: n('x-ratelimit-limit-requests'), requests_left: n('x-ratelimit-remaining-requests'), tokens_limit: n('x-ratelimit-limit-tokens'), tokens_left: n('x-ratelimit-remaining-tokens') };
  if (Object.values(q).some((v) => v != null)) quota.set(model, q);
}
/** Groq's OpenAI-compatible chat completions: the same messages, the reply's text. Throws on any failure. */
async function runGroq(env, model, q, shots) {
  const base = String(env.GROQ_BASE_URL || 'https://api.groq.com/openai/v1').replace(/\/+$/, '');
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    const body = { model, messages: extractionMessages(q, shots), temperature: 0, max_tokens: 500 };
    if (/gpt-oss/.test(model)) body.reasoning_effort = 'low';
    const res = await fetch(`${base}/chat/completions`, { method: 'POST', signal: ctl.signal,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${env.GROQ_API_KEY}` }, body: JSON.stringify(body) });
    noteQuota(model, res.headers);
    if (!res.ok) throw new Error(`groq ${res.status}`);
    return replyText(await res.json());
  } finally { clearTimeout(timer); }
}
/** The readers set up for this deployment, in the order they are tried. */
function readers(env) {
  const out = [];
  if (env.GROQ_API_KEY) {
    // GROQ_MODEL may name one model or several, comma-separated, tried in order
    const models = env.GROQ_MODEL ? String(env.GROQ_MODEL).split(',').map((x) => x.trim()).filter(Boolean) : DEFAULT_GROQ_MODELS;
    for (const m of models) out.push({ label: `groq:${m}`, run: (q, shots) => runGroq(env, m, q, shots) });
  }
  if (env.AI) { const m = env.ASK_MODEL || DEFAULT_MODEL; out.push({ label: m, run: (q, shots) => runModel(env, m, q, shots) }); }
  return out;
}

export async function onRequestPost({ request, env }) {
  // Ask was retired in December 2026: the site opens on its calculators instead. Off unless ASK_ENABLED is "1".
  if (!env || env.ASK_ENABLED !== '1') return json({ error: 'Ask has been retired. Every calculation is on the calculators: https://taxcompass.org/' }, 410);
  let body; try { body = await request.json(); } catch { return json({ error: 'Invalid JSON body.' }, 400); }
  const q = String((body && body.q) || '').replace(/\s+/g, ' ').trim();
  if (q.length < 3) return json({ error: 'Ask a question.' }, 400);
  if (q.length > 400) return json({ error: 'Keep it under 400 characters.' }, 400);
  if (!env.ASSETS) return json({ error: 'Not available.' }, 503);

  const now = Date.now();
  const me = visitor(await visitorKey(request), now);
  if (me && me.asks.length >= MAX_ASKS) return json({ error: 'That is a lot of questions in a few minutes. Try again in a little while.' }, 429);
  if (me) me.asks.push(now);

  const d = await data(env, request.url);
  const { glossary } = d;
  // the fact sheet, or (from a page loaded before it) the old salary context
  const b = body && typeof body === 'object' ? body : {};
  const sheet = !('context' in b) || 'facts' in b;
  const state = sheet ? { facts: cleanFacts(b.facts), ask: cleanAsk(b.ask) } : null;
  const context = sheet ? null : cleanContext(b.context);
  const tried = readers(env);
  let model = null;
  const aiNote = [];   // how each AI reader fared, as short codes ("groq:403", "workers-ai:error"); no text, no keys
  const dayCap = capOf(env.ASK_DAILY_CAP, 3000), hourCap = capOf(env.ASK_HOURLY_CAP, 600);

  let intent = null, via = 'rules';
  // where fromModel would keep the rules' reading anyway (a sourced rule, a gain, a taxable income, a refusal, a
  // follow-up on the last calculation), the AI is not asked: it saves the free quota for questions it can help with
  const ruled = readQuestion(q, glossary);
  if (ruled.intent === 'tool' && !ruled.figures) ruled.figures = figuresIn(q);
  const ruledNext = sheet ? turn(q, state, ruled, d).reading : followUp(ruled, q, context);
  const rulesDecide = ruled.topic === 'rule' || FIRM_KINDS.includes(ruled.intent) || !!(ruledNext && ruledNext.follow && ruledNext !== ruled);
  const used = env.DB ? await usedSoFar(env.DB, now) : null;
  const aiAllowed = tried.length && !rulesDecide && dayCap > 0 && hourCap > 0
    && (!me || me.ai.length < MAX_AI)
    && (!used || (used.day < dayCap && used.hour < hourCap));
  if (aiAllowed) {
    if (me) me.ai.push(now);
    // the first reader that answers; a slow or failed one hands over to the next, and then to the rules
    for (const r of tried) {
      try {
        const got = fromModel(await r.run(q, pickExamples(q, d.examples)), q, glossary);
        if (got) { via = got.via || 'model'; delete got.via; intent = got; model = r.label; }
        break;
      } catch (e) { aiNote.push(`${r.label.split(':')[0].startsWith('@cf') ? 'workers-ai' : r.label.split(':')[0]}:${/^groq \d+$/.test(e && e.message) ? e.message.split(' ')[1] : /abort|timeout/i.test(String(e && (e.name + e.message))) ? 'timeout' : 'error'}`); }
    }
    if (env.DB) { try { await countReading(env.DB, now); } catch { /* the count is not worth failing for */ } }
  }
  if (!intent) intent = ruled;
  // mid-conversation, a definition is only a definition when asked as one ("what is…"); the rules decide that
  if ((context || (state && state.ask)) && intent.intent === 'define' && ruled.intent !== 'define') intent = ruled;
  // the AI names the calculator; the figures for it come from the question itself
  if (intent.intent === 'tool' && !intent.figures) intent.figures = figuresIn(q);
  let after = null;
  if (sheet) { after = turn(q, state, intent, d); intent = after.reading; } else intent = followUp(intent, q, context);

  const answer = answerFor(intent, d);
  // the same question with a figure changed: what the answer was before, so the change is the first thing read
  if (after && state.ask && after.ask === state.ask && answer.key && JSON.stringify(state.facts) !== JSON.stringify(after.facts)) {
    const before = factsToReading(state.ask, state.facts);
    const was = before ? answerFor(before, d) : null;
    if (was && was.key) answer.was = was.key === answer.key ? 'same' : was.key;
  }
  const groqLeft = quota.size ? Object.fromEntries([...quota].map(([m, v]) => [m, v])) : undefined;
  return json({ answer, intent, inputs: inputsFor(intent, d), ...(after ? { facts: after.facts, ask: after.ask } : {}), via, model: via === 'model' ? model : null, quota: groqLeft, ai: !tried.length ? ['off'] : rulesDecide ? ['not-needed'] : !aiAllowed ? ['capped'] : aiNote.length ? aiNote : ['ok'] });
}

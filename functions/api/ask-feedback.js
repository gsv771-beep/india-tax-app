/**
 * POST /api/ask-feedback { q, reading, note?, consent: true } -> { ok }
 *
 * The one place an Ask question is kept, and only when the visitor presses "Not right?" under an answer and then
 * "Send": the question, how Ask read it (intent and its fields, no figures beyond the question's own), and an
 * optional note. Nothing else: no IP, no user agent, no profile, no cookie. Kept 90 days, then deleted; the
 * owner reads them on /api/feedback-admin to fix the readings (each fix becomes a test in tests/ask.test.mjs).
 *
 * Before storing, anything that looks like a PAN, an Aadhaar number, a phone number, an email or a bank account
 * number is replaced with [removed]: the chat asks people not to type them, and this catches the ones who do.
 * Limits: 5 reports per visitor in 10 minutes, kept in this isolate's memory only (a hash of the address).
 */
import { json } from '../_lib.js';

const KEEP_DAYS = 90, WINDOW_MS = 10 * 60 * 1000, MAX = 5;
const READING_KEYS = ['intent', 'tool', 'topic', 'rule', 'why', 'what', 'focus', 'term', 'ctc', 'monthly', 'bonus', 'follow'];

/** Personal identifiers out of free text: PAN, Aadhaar, phone, email, long account numbers. */
export function scrub(text) {
  return String(text || '')
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[removed]')
    .replace(/\b[a-z]{5}\d{4}[a-z]\b/gi, '[removed]')
    .replace(/\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g, '[removed]')
    .replace(/(\+91[\s-]?)?\b[6-9]\d{9}\b/g, '[removed]')
    .replace(/\b\d{11,18}\b/g, '[removed]');
}
/** How Ask read the question, as a few known fields; anything else is dropped. */
export function cleanReading(r) {
  if (!r || typeof r !== 'object') return null;
  const out = {};
  for (const k of READING_KEYS) {
    const v = r[k];
    if (typeof v === 'string' && v.length <= 40 && /^[\w ().:-]+$/.test(v)) out[k] = v;
    else if (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1e11) out[k] = v;
    else if (typeof v === 'boolean') out[k] = v;
  }
  return Object.keys(out).length ? out : null;
}

const seen = new Map();
export function _resetFeedbackLimits() { seen.clear(); }

/**
 * Deletes reports older than KEEP_DAYS. Run on each new report and, now that Ask is retired and no new reports
 * come, on each visit (functions/api/counter.js), so the 90-day promise holds. A missing table is not an error.
 */
export async function pruneAskReports(db, now = Date.now()) {
  try { await db.prepare('DELETE FROM ask_feedback WHERE ts < ?').bind(new Date(now - KEEP_DAYS * 86400000).toISOString()).run(); } catch { /* no table: nothing kept */ }
}
async function visitorKey(request) {
  const ip = request.headers.get('cf-connecting-ip') || '';
  if (!ip) return null;
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`taxcompass-askfb:${ip}`)));
  return Array.from(d.slice(0, 12), (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function onRequestPost({ request, env }) {
  // retired with Ask (see functions/api/ask.js): off unless ASK_ENABLED is "1"
  if (!env || env.ASK_ENABLED !== '1') return json({ error: 'Ask has been retired.' }, 410);
  let body; try { body = await request.json(); } catch { return json({ error: 'Invalid JSON body.' }, 400); }
  if (!body || body.consent !== true) return json({ error: 'Nothing is kept without your say-so.' }, 400);
  const q = scrub(String(body.q || '').replace(/\s+/g, ' ').trim()).slice(0, 400);
  if (q.length < 3) return json({ error: 'No question to send.' }, 400);
  const note = scrub(String(body.note || '').replace(/\s+/g, ' ').trim()).slice(0, 300);
  const reading = cleanReading(body.reading);
  if (!env.DB) return json({ error: 'Not available on this deployment.' }, 503);

  const key = await visitorKey(request), now = Date.now();
  if (key) {
    if (seen.size > 5000) seen.clear();
    const t = (seen.get(key) || []).filter((x) => now - x < WINDOW_MS);
    if (t.length >= MAX) return json({ error: 'Thanks, that is plenty for now.' }, 429);
    t.push(now); seen.set(key, t);
  }
  try {
    await env.DB.prepare('CREATE TABLE IF NOT EXISTS ask_feedback (id INTEGER PRIMARY KEY AUTOINCREMENT, ts TEXT NOT NULL, q TEXT NOT NULL, reading TEXT, note TEXT)').run();
    await env.DB.prepare('INSERT INTO ask_feedback (ts, q, reading, note) VALUES (?, ?, ?, ?)').bind(new Date(now).toISOString(), q, reading ? JSON.stringify(reading) : null, note || null).run();
    await pruneAskReports(env.DB, now);
  } catch { return json({ error: 'Could not save it just now.' }, 503); }
  return json({ ok: true });
}

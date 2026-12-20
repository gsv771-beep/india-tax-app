/**
 * Shared helpers for the Pages Functions: JSON responses, D1 schema, Brevo calls.
 * Everything here works without the optional bindings; callers check availability.
 */

export const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/** Create the tables on first use. Cheap to call every time. */
export async function ensureSchema(db) {
  await db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS counters (name TEXT PRIMARY KEY, value INTEGER NOT NULL DEFAULT 0)'),
    db.prepare('CREATE TABLE IF NOT EXISTS counter_days (day TEXT NOT NULL, name TEXT NOT NULL, value INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (day, name))'),
    db.prepare('CREATE TABLE IF NOT EXISTS feedback (id INTEGER PRIMARY KEY AUTOINCREMENT, ts TEXT NOT NULL, name TEXT NOT NULL, email TEXT, rating INTEGER, message TEXT NOT NULL, page TEXT, ua TEXT, public_ok INTEGER NOT NULL DEFAULT 0, approved INTEGER NOT NULL DEFAULT 0)'),
  ]);
  // Databases created before the public wall: add the two columns once. SQLite has no IF NOT EXISTS for columns.
  for (const col of ['public_ok', 'approved']) {
    try { await db.prepare(`ALTER TABLE feedback ADD COLUMN ${col} INTEGER NOT NULL DEFAULT 0`).run(); } catch { /* already there */ }
  }
}

/** First name plus the initial of the last: what the public wall shows. */
export function displayName(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'Anonymous';
  return parts.length === 1 ? parts[0] : `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.`;
}

/** Constant-time-ish token check for the admin endpoint. */
export function adminAuthorised(request, env) {
  const want = String(env.FEEDBACK_ADMIN_TOKEN || '').trim();   // a pasted newline or space in the dashboard must not lock you out
  if (want.length < 16) return false;
  const got = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim();
  if (got.length !== want.length) return false;
  let diff = 0;
  for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ got.charCodeAt(i);
  return diff === 0;
}

/**
 * Why a comment should wait for the owner rather than appear at once: it carries a link, an email address,
 * a phone number, an Aadhaar-like number or a PAN. Returns the reasons (empty when it can go up straight away).
 */
export function commentHold(text) {
  const t = String(text || '');
  const why = [];
  if (/(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|in|net|org|io|co|xyz|info|biz|me|ly|app|site)\b)/i.test(t)) why.push('a link');
  if (/[^\s@]+@[^\s@]+\.[a-z]{2,}/i.test(t)) why.push('an email address');
  if (/(?:\+?91[\s-]?)?\b[6-9](?:[\s-]?\d){9}\b/.test(t)) why.push('a phone number');
  if (/\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/.test(t)) why.push('a 12-digit number');
  if (/\b[a-z]{5}\d{4}[a-z]\b/i.test(t)) why.push('what looks like a PAN');
  return why;
}

/**
 * A signature for a one-tap action from the owner's email (show or hide one feedback row), keyed on
 * FEEDBACK_ADMIN_TOKEN, so the link works without typing the token and cannot be forged or reused for
 * another row. Null when the token is not set.
 */
export async function signAction(env, act, id) {
  const key = String(env.FEEDBACK_ADMIN_TOKEN || '').trim();
  if (key.length < 16 || !globalThis.crypto || !crypto.subtle) return null;
  const enc = new TextEncoder();
  const k = await crypto.subtle.importKey('raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', k, enc.encode(`feedback:${act}:${id}`));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
export async function verifyAction(env, act, id, sig) {
  const want = await signAction(env, act, id);
  const got = String(sig || '');
  if (!want || got.length !== want.length) return false;
  let diff = 0;
  for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ got.charCodeAt(i);
  return diff === 0;
}

/** The calendar day in India (IST, UTC+5:30), as YYYY-MM-DD: the day a count is filed under. */
export function istDay(now = Date.now()) {
  return new Date(now + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
}

/** Add one to a counter: its running total, and that day's count. Numbers only; nothing about the visitor. */
export async function bump(db, name, now = Date.now()) {
  await db.prepare('INSERT INTO counters (name, value) VALUES (?, 1) ON CONFLICT(name) DO UPDATE SET value = value + 1').bind(name).run();
  await db.prepare('INSERT INTO counter_days (day, name, value) VALUES (?, ?, 1) ON CONFLICT(day, name) DO UPDATE SET value = value + 1').bind(istDay(now), name).run();
}

export function brevoConfigured(env) {
  return !!(env.BREVO_API_KEY && env.MAIL_FROM_EMAIL);
}

export async function brevoSend(env, { toEmail, toName, subject, html, attachment, replyTo }) {
  const body = {
    sender: { name: env.MAIL_FROM_NAME || 'TaxCompass India', email: env.MAIL_FROM_EMAIL },
    to: [{ email: toEmail, name: toName || toEmail }],
    subject, htmlContent: html,
  };
  if (attachment) body.attachment = [attachment];
  if (replyTo) body.replyTo = replyTo;
  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST', headers: { 'api-key': env.BREVO_API_KEY, 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(body),
  });
  if (!res.ok) { const t = await res.text().catch(() => ''); throw new Error(`Email provider error ${res.status}${t ? ': ' + t.slice(0, 200) : ''}`); }
}

export async function brevoUpsertContact(env, { name, email, source }) {
  const [first, ...rest] = String(name || '').split(/\s+/);
  const body = { email, attributes: { FIRSTNAME: first || '', LASTNAME: rest.join(' '), SOURCE: source }, updateEnabled: true };
  if (env.BREVO_LIST_ID) body.listIds = [Number(env.BREVO_LIST_ID)];
  const res = await fetch('https://api.brevo.com/v3/contacts', { method: 'POST', headers: { 'api-key': env.BREVO_API_KEY, 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok && res.status !== 204) throw new Error(`Contact save failed (${res.status})`);
}

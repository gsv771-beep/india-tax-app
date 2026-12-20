/**
 * POST /api/feedback  { name?, rating?, message, page, publicOk?, website (honeypot, must be empty) }
 * Anonymous: no email is taken (one sent anyway is ignored), no user agent is kept, and the name is an
 * optional first name for the public wall ("Anonymous" otherwise).
 * Stores the feedback in D1 (binding `DB`) when available and emails it to you via Brevo when configured.
 * Works with either one; returns 503 only if neither is set up.
 * GET  /api/feedback  -> { available, rating: { average, count }, items: [{ name, rating, message, page, ts }] }
 * GET  /api/feedback?page=/articles/<slug>/  -> the same, with only that page's approved items: an article's comments.
 * Comments are feedback sent from an article's comment box: same table, same email, same admin page. A comment
 * appears at once unless it carries a link, an email address, a phone number, a 12-digit number or a PAN; then it
 * waits for the owner. The owner's email has a one-tap link to remove it (or to approve a held one).
 * The items are the ones you approved on /api/feedback-admin; names are first name plus an initial.
 */
import { json, escapeHtml, ensureSchema, brevoConfigured, brevoSend, displayName, commentHold, signAction } from '../_lib.js';

export async function onRequestPost({ request, env }) {
  let body;
  try { body = await request.json(); } catch { return json({ error: 'Invalid JSON body.' }, 400); }
  if (body.website) return json({ ok: true }); // honeypot filled: pretend success, store nothing

  const name = String(body.name || '').trim().slice(0, 40) || 'Anonymous';
  const message = String(body.message || '').trim().slice(0, 2000);
  const rating = Number.isInteger(+body.rating) && +body.rating >= 1 && +body.rating <= 5 ? +body.rating : null;
  const page = String(body.page || '').slice(0, 200);
  const publicOk = body.publicOk === true || body.publicOk === 1 ? 1 : 0;
  if (message.length < 3) return json({ error: 'Please write a little more.' }, 400);

  const hasDb = !!env.DB, hasMail = brevoConfigured(env);
  if (!hasDb && !hasMail) return json({ error: 'Feedback is not configured on this deployment yet.' }, 503);

  // a comment under an article goes up at once, unless it carries something that should be read first
  const isComment = publicOk === 1 && /^\/articles\/[a-z0-9-]+\/$/.test(page);
  const hold = isComment ? commentHold(`${name} ${message}`) : [];
  const approved = isComment && !hold.length ? 1 : 0;

  let stored = false, mailed = false, id = null;
  if (hasDb) {
    try {
      await ensureSchema(env.DB);
      const res = await env.DB.prepare('INSERT INTO feedback (ts, name, email, rating, message, page, ua, public_ok, approved) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(new Date().toISOString(), name, null, rating, message, page, null, publicOk, approved).run();
      id = res && res.meta && res.meta.last_row_id != null ? res.meta.last_row_id : null;
      stored = true;
    } catch { stored = false; }
  }
  if (hasMail) {
    try {
      // a one-tap link for the owner: remove a comment that went up, or approve one that was held
      let action = '';
      if (isComment && stored && id != null) {
        const act = approved ? 'hide' : 'show';
        const sig = await signAction(env, act, id);
        const href = sig ? `${new URL(request.url).origin}/api/feedback-admin?act=${act}&id=${id}&sig=${sig}` : null;
        action = approved
          ? `<p><strong>Posted on the site.</strong>${href ? ` <a href="${href}">Remove this comment</a>` : ''}</p>`
          : `<p><strong>Held: it contains ${escapeHtml(hold.join(', '))}.</strong>${href ? ` <a href="${href}">Approve this comment</a>` : ''}</p>`;
      }
      const html = `<p><strong>${escapeHtml(name)}</strong>${rating ? ` · rated ${rating}/5` : ''}</p>
<p style="white-space:pre-wrap;border-left:3px solid #14532d;padding-left:12px">${escapeHtml(message)}</p>
${action}<p style="color:#777;font-size:12px">Page: ${escapeHtml(page || '-')}<br>${isComment ? 'A comment under an article.' : publicOk ? 'Happy for it to be shown on the site.' : 'Did not agree to it being shown on the site.'}<br>${stored ? 'Stored; every item is on /api/feedback-admin.' : 'Not stored (no database bound).'}</p>`;
      await brevoSend(env, { toEmail: env.MAIL_FROM_EMAIL, toName: env.MAIL_FROM_NAME || 'TaxCompass', subject: page.startsWith('/articles/') ? `TaxCompass comment on ${page} from ${name}${isComment && !approved ? ' (held)' : ''}` : `TaxCompass feedback from ${name}${rating ? ` (${rating}/5)` : ''}`, html });
      mailed = true;
    } catch { mailed = false; }
  }
  if (!stored && !mailed) return json({ error: 'Could not save your feedback right now. Please try again later.' }, 502);
  return json({ ok: true, stored, mailed, posted: stored && approved === 1, held: hold.length > 0 });
}

export async function onRequestGet({ request, env }) {
  if (!env.DB) return json({ available: false });
  // ?page=/articles/<slug>/ : one article's approved comments
  const only = request ? new URL(request.url).searchParams.get('page') : null;
  const page = only && /^\/articles\/[a-z0-9-]+\/$/.test(only) ? only : null;
  try {
    await ensureSchema(env.DB);
    const [{ results: agg }, { results: rows }] = await Promise.all([
      env.DB.prepare('SELECT COUNT(rating) AS count, AVG(rating) AS average FROM feedback WHERE rating IS NOT NULL').all(),
      page ? env.DB.prepare('SELECT name, rating, message, page, ts FROM feedback WHERE approved = 1 AND page = ? ORDER BY ts ASC LIMIT 200').bind(page).all()
        : env.DB.prepare('SELECT name, rating, message, page, ts FROM feedback WHERE approved = 1 ORDER BY ts DESC LIMIT 60').all(),
    ]);
    const a = (agg && agg[0]) || {};
    const body = {
      available: true,
      rating: { count: +a.count || 0, average: a.average ? +(+a.average).toFixed(1) : null },
      items: (rows || []).map((r) => ({ name: displayName(r.name), rating: r.rating, message: r.message, page: r.page, ts: r.ts })),
    };
    return new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': `public, max-age=${page ? 60 : 300}` } });
  } catch { return json({ available: false }); }
}

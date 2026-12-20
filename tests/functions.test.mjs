// Feedback and counter functions, exercised with a tiny in-memory stand-in for D1. No network.
import { onRequestPost as feedbackPost, onRequestGet as feedbackGet } from '../functions/api/feedback.js';
import { onRequestGet as counterGet, onRequestPost as counterPost } from '../functions/api/counter.js';
import { onRequestPost as workbookPost } from '../functions/api/send-workbook.js';
import { onRequestGet as adminGet, onRequestPost as adminPost } from '../functions/api/feedback-admin.js';
import { commentHold, signAction } from '../functions/_lib.js';
import { displayName } from '../functions/_lib.js';

let failures = 0;
const ok = (name, cond, detail = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? ' (' + detail + ')' : ''}`); if (!cond) failures++; };

/** Minimal fake of the D1 API used by the functions: batch/prepare/bind/run/all. */
function fakeDb() {
  const counters = new Map(); const feedback = []; const days = new Map();
  const stmt = (sql) => ({
    _args: [],
    bind(...a) { this._args = a; return this; },
    async run() {
      if (/INSERT INTO counters/.test(sql)) { const [name] = this._args; counters.set(name, (counters.get(name) || 0) + 1); return { success: true }; }
      if (/INSERT INTO counter_days/.test(sql)) { const [day, name] = this._args; const k = `${day}|${name}`; days.set(k, (days.get(k) || 0) + 1); return { success: true }; }
      if (/INSERT INTO feedback/.test(sql)) { const [ts, name, email, rating, message, page, ua, public_ok, approved] = this._args; feedback.push({ id: feedback.length + 1, ts, name, email, rating, message, page, ua, public_ok: public_ok || 0, approved: approved || 0 }); return { success: true, meta: { last_row_id: feedback.length } }; }
      if (/UPDATE feedback SET approved/.test(sql)) { const [approved, id] = this._args; const row = feedback.find((r) => r.id === id); if (row) row.approved = approved; return { success: true }; }
      if (/ALTER TABLE/.test(sql)) throw new Error('duplicate column');   // as SQLite does once the column exists
      return { success: true };
    },
    async first() {
      if (/FROM feedback WHERE id = \?/.test(sql)) { const [id] = this._args; return feedback.find((r) => r.id === id) || null; }
      return null;
    },
    async all() {
      if (/FROM counters/.test(sql)) return { results: [...counters].map(([name, value]) => ({ name, value })) };
      if (/FROM counter_days/.test(sql)) { const [since] = this._args; return { results: [...days].map(([k, value]) => { const [day, name] = k.split('|'); return { day, name, value }; }).filter((r) => r.day >= since).sort((a, b) => a.day.localeCompare(b.day)) }; }
      if (/COUNT\(rating\)/.test(sql)) { const rated = feedback.filter((r) => r.rating != null); return { results: [{ count: rated.length, average: rated.length ? rated.reduce((a, r) => a + r.rating, 0) / rated.length : null }] }; }
      if (/WHERE approved = 1 AND page = \?/.test(sql)) { const [page] = this._args; return { results: feedback.filter((r) => r.approved === 1 && r.page === page) }; }
      if (/WHERE approved = 1/.test(sql)) return { results: feedback.filter((r) => r.approved === 1).slice().reverse() };
      if (/FROM feedback ORDER BY/.test(sql)) return { results: feedback.slice().reverse().map(({ email, ua, ...r }) => r) };   // the real query names its columns
      return { results: [] };
    },
  });
  return { prepare: stmt, async batch() { return []; }, _counters: counters, _feedback: feedback };
}
const post = (fn, body, env = {}) => fn({ request: new Request('http://x/api', { method: 'POST', headers: { 'user-agent': 'test' }, body: JSON.stringify(body) }), env });

// Ask retired: a visit still deletes "Not right?" reports older than 90 days, and a missing table is no error
{
  const sqls = []; const db = fakeDb(); const prep = db.prepare;
  db.prepare = (sql) => { sqls.push(sql); return prep(sql); };
  const r = await (await post(counterPost, { event: 'visit' }, { DB: db })).json();
  ok('visit: counted, and old Ask reports are deleted', r.ok === true && sqls.some((q) => /DELETE FROM ask_feedback WHERE ts < \?/.test(q)));
  const failing = { prepare: (sql) => (/ask_feedback/.test(sql) ? { bind() { return this; }, async run() { throw new Error('no such table'); } } : prep(sql)), batch: db.batch };
  const r2 = await (await post(counterPost, { event: 'visit' }, { DB: failing })).json();
  ok('visit: no ask_feedback table is not an error', r2.ok === true);
  sqls.length = 0;
  await post(counterPost, { event: 'compare' }, { DB: db });
  ok('other events do not run the clean-up', !sqls.some((q) => /ask_feedback/.test(q)));
}

// feedback guards
{
  let r = await post(feedbackPost, { name: 'A', message: 'hello there' }, {});
  ok('feedback: 503 when nothing configured', r.status === 503);
  const env = { DB: fakeDb() };
  r = await post(feedbackPost, { name: '', message: 'hello there' }, env); ok('feedback: anonymous is fine, stored as Anonymous', r.status === 200 && env.DB._feedback.at(-1).name === 'Anonymous');
  env.DB._feedback.length = 0;
  r = await post(feedbackPost, { name: 'A', message: 'hi' }, env); ok('feedback: message too short', r.status === 400);
  r = await post(feedbackPost, { name: 'A', message: 'hello there', email: 'someone@example.com' }, env); ok('feedback: an email sent anyway is not stored', r.status === 200 && env.DB._feedback.at(-1).email === null && env.DB._feedback.at(-1).ua === null);
  env.DB._feedback.length = 0;
  r = await post(feedbackPost, { name: 'A', message: 'hello there', website: 'spam' }, env); ok('feedback: honeypot returns ok without storing', r.status === 200 && env.DB._feedback.length === 0);
  r = await post(feedbackPost, { name: 'Asha', message: 'The HRA field confused me', rating: 4, page: '/tax' }, env);
  const j = await r.json();
  ok('feedback: stored in D1 with no email', r.status === 200 && j.stored === true && j.mailed === false && env.DB._feedback.length === 1 && env.DB._feedback[0].email === null);
  ok('feedback: rating kept', env.DB._feedback[0].rating === 4);
  r = await post(feedbackPost, { name: 'A', message: 'hello there', rating: 9 }, env); ok('feedback: out-of-range rating dropped', (await r.json()).ok && env.DB._feedback[1].rating === null);
  ok('feedback GET without a database -> available:false', (await (await feedbackGet({ env: {} })).json()).available === false);
}
// counter
{
  let r = await counterGet({ env: {} }); ok('counter: unavailable without DB', (await r.json()).available === false);
  const env = { DB: fakeDb() };
  await post(counterPost, { event: 'visit' }, env); await post(counterPost, { event: 'visit' }, env); await post(counterPost, { event: 'compare' }, env);
  r = await post(counterPost, { event: 'bogus' }, env); ok('counter: unknown event rejected', r.status === 400);
  r = await post(counterPost, { event: 'calc:nonsense' }, env); ok('counter: unknown calculator rejected', r.status === 400);
  await post(counterPost, { event: 'calc:emi' }, env); await post(counterPost, { event: 'calc:emi' }, env); await post(counterPost, { event: 'calc:sip' }, env);
  const j = await (await counterGet({ env })).json();
  ok('counter: counts visits and comparisons', j.available && j.counts.visits === 2 && j.counts.comparisons === 1 && j.counts.workbooks === 0, JSON.stringify(j.counts));
  ok('counter: calculations total includes the comparison, per calculator kept', j.counts.calculations === 4 && j.calculators.emi === 2 && j.calculators.sip === 1, JSON.stringify(j.calculators));
  // the landing card's funnel, and the day-by-day view
  for (const e of ['answer', 'answer', 'deeper', 'want', 'example', 'hike', 'pfin']) await post(counterPost, { event: e }, env);
  const f = await (await counterGet({ env })).json();
  ok('counter: funnel events counted', f.counts.answers === 2 && f.counts.deeper === 1 && f.counts.reverse === 1 && f.counts.examples === 1 && f.counts.hikes === 1 && f.counts.pfInCtc === 1, JSON.stringify(f.counts));
  ok('counter: no days unless asked for', !('days' in f));
  const d = await (await counterGet({ env, request: new Request('https://x.org/api/counter?days=7') })).json();
  const { istDay } = await import('../functions/_lib.js');
  const today = d.days && d.days.find((r) => r.day === istDay());
  ok('counter: ?days=7 gives today, filed under the IST date', today && today.visits === 2 && today.answers === 2 && today.calculations === 4, JSON.stringify(d.days));
  ok('counter: IST day rolls over at midnight India time, not UTC', istDay(Date.UTC(2026, 9, 27, 18, 31)) === '2026-10-28' && istDay(Date.UTC(2026, 9, 27, 18, 29)) === '2026-10-27');
}

// send-workbook: the profile source takes a .json file; workbooks still need .xlsx. Brevo is stubbed.
{
  const env = { BREVO_API_KEY: 'k', MAIL_FROM_EMAIL: 'me@x.org' };
  const calls = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => { calls.push({ url, body: JSON.parse(init.body) }); return new Response('{}', { status: 200 }); };
  try {
    const b64 = Buffer.from('{"profile":{}}').toString('base64');
    let r = await post(workbookPost, { name: 'A', email: 'a@b.co', filename: 'taxcompass-profile.json', xlsxBase64: b64, source: 'profile' }, env);
    ok('send-workbook: profile source accepts a .json attachment', r.status === 200, String(r.status));
    const mail = calls.find((c) => /smtp\/email/.test(c.url));
    ok('send-workbook: profile email explains Restore from file and attaches the json', mail && /Restore from file/.test(mail.body.htmlContent) && mail.body.attachment[0].name === 'taxcompass-profile.json');
    r = await post(workbookPost, { name: 'A', email: 'a@b.co', filename: 'x.xlsx', xlsxBase64: b64, source: 'profile' }, env);
    ok('send-workbook: profile source rejects .xlsx', r.status === 400);
    r = await post(workbookPost, { name: 'A', email: 'a@b.co', filename: 'x.json', xlsxBase64: b64, source: 'goal' }, env);
    ok('send-workbook: workbook sources still reject .json', r.status === 400);
  } finally { globalThis.fetch = realFetch; }
}

// public wall and moderation
{
  const env = { DB: fakeDb(), FEEDBACK_ADMIN_TOKEN: 'a-long-enough-secret-token' };
  await post(feedbackPost, { name: 'Priya Sharma', message: 'Loved the EMI tool', rating: 5, page: '/calculators/emi', publicOk: true }, env);
  await post(feedbackPost, { name: 'Rahul', message: 'Chart was clipped', rating: 3, page: '/calculators/retirement' }, env);
  let r = await feedbackGet({ env }); let j = await r.json();
  ok('wall: nothing approved yet, but the rating counts everyone who rated', j.available && j.items.length === 0 && j.rating.count === 2 && j.rating.average === 4);
  ok('wall: public_ok stored from the tick box', env.DB._feedback[0].public_ok === 1 && env.DB._feedback[1].public_ok === 0);
  const get = (headers = {}) => adminGet({ request: new Request('http://x/api/feedback-admin', { headers }), env });
  r = await get(); ok('admin: no token -> the moderation page, not indexed', r.status === 200 && /text\/html/.test(r.headers.get('content-type')) && /noindex/.test(r.headers.get('x-robots-tag')));
  r = await get({ authorization: 'Bearer wrong-token-of-the-same-length' }); ok('admin: wrong token rejected', r.status === 401);
  r = await get({ authorization: 'Bearer a-long-enough-secret-token' }); j = await r.json();
  ok('admin: right token lists every row, newest first, without emails', r.status === 200 && j.items.length === 2 && j.items[0].name === 'Rahul' && !('email' in j.items[0]));
  r = await adminPost({ request: new Request('http://x/api/feedback-admin', { method: 'POST', headers: { authorization: 'Bearer a-long-enough-secret-token' }, body: JSON.stringify({ id: 1, approved: true }) }), env });
  ok('admin: approve', r.status === 200);
  r = await adminPost({ request: new Request('http://x/api/feedback-admin', { method: 'POST', body: JSON.stringify({ id: 2, approved: true }) }), env });
  ok('admin: approving without a token is refused', r.status === 401);
  j = await (await feedbackGet({ env })).json();
  ok('wall: the approved item appears with first name and initial', j.items.length === 1 && j.items[0].name === 'Priya S.' && j.items[0].message === 'Loved the EMI tool' && j.items[0].rating === 5);
  ok('admin: a short or missing token never authorises', (await adminGet({ request: new Request('http://x/api/feedback-admin', { headers: { authorization: 'Bearer short' } }), env: { DB: fakeDb(), FEEDBACK_ADMIN_TOKEN: 'short' } })).status === 401);
  // comments under an article: up at once, unless they carry contact details; the email's one-tap links are signed
  {
    const r1 = await (await post(feedbackPost, { name: 'Kavya Menon', message: 'My HR put gratuity inside the CTC too', page: '/articles/ctc-vs-in-hand/', publicOk: true }, env)).json();
    ok('comments: a clean comment goes up at once', r1.ok && r1.posted === true && r1.held === false && env.DB._feedback.at(-1).approved === 1);
    const r2 = await (await post(feedbackPost, { name: 'Ravi', message: 'Call me on 98765 43210 for a better deal', page: '/articles/ctc-vs-in-hand/', publicOk: true }, env)).json();
    ok('comments: one with a phone number waits for the owner', r2.ok && r2.posted === false && r2.held === true && env.DB._feedback.at(-1).approved === 0);
  }
  ok('comments: links, emails, phones, 12-digit numbers and PANs are held; amounts and sums are not',
    commentHold('see www.example.com').includes('a link') && commentHold('mail me a@b.co').includes('an email address') && commentHold('+91 9876543210').includes('a phone number')
    && commentHold('1234 5678 9012').includes('a 12-digit number') && commentHold('my pan ABCDE1234F').includes('what looks like a PAN')
    && commentHold('₹11,465 a month, ₹2,00,000 a year at 7.8% for 20 years; 2026-27').length === 0);
  const forPage = (q) => feedbackGet({ request: new Request(`http://x/api/feedback?page=${encodeURIComponent(q)}`), env });
  let rp = await forPage('/articles/ctc-vs-in-hand/'); let jp = await rp.json();
  ok('comments: an article gets only its own showing comments, first name and initial', jp.items.length === 1 && jp.items[0].name === 'Kavya M.' && jp.items[0].page === '/articles/ctc-vs-in-hand/' && /max-age=60/.test(rp.headers.get('cache-control')));
  ok('comments: another article has none', (await (await forPage('/articles/flat-cost/')).json()).items.length === 0);
  ok('comments: a page that is not an article gets the whole wall, as before', (await (await forPage('/calculators/emi')).json()).items.length === 2);
  {
    const kavya = env.DB._feedback.find((r) => r.name === 'Kavya Menon').id, ravi = env.DB._feedback.find((r) => r.name === 'Ravi').id;
    const sig = await signAction(env, 'hide', kavya);
    const open = (q) => adminGet({ request: new Request(`http://x/api/feedback-admin?${q}`), env });
    let r = await open(`act=hide&id=${kavya}&sig=${sig}`); let h = await r.text();
    ok('email link: opens a page with one button and changes nothing by itself', r.status === 200 && /Remove this comment\?/.test(h) && /<form method="post"/.test(h) && /noindex/.test(r.headers.get('x-robots-tag')) && env.DB._feedback.find((x) => x.id === kavya).approved === 1);
    ok('email link: a forged or reused signature is refused', (await open(`act=hide&id=${ravi}&sig=${sig}`)).status === 400 && (await open(`act=show&id=${kavya}&sig=${sig}`)).status === 400 && (await open(`act=hide&id=${kavya}&sig=00`)).status === 400);
    const form = (fields) => adminPost({ request: new Request('http://x/api/feedback-admin', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(fields).toString() }), env });
    r = await form({ act: 'hide', id: String(kavya), sig: 'f'.repeat(64) });
    ok('email link: the button with a bad signature does nothing', r.status === 400 && env.DB._feedback.find((x) => x.id === kavya).approved === 1);
    r = await form({ act: 'hide', id: String(kavya), sig }); h = await r.text();
    ok('email link: the button removes the comment', r.status === 200 && /Removed/.test(h) && env.DB._feedback.find((x) => x.id === kavya).approved === 0 && /href="\/articles\/ctc-vs-in-hand\/#comments"/.test(h));
    r = await form({ act: 'show', id: String(ravi), sig: await signAction(env, 'show', ravi) });
    ok('email link: approving a held comment shows it', r.status === 200 && env.DB._feedback.find((x) => x.id === ravi).approved === 1);
    ok('email link: no token on the deployment, no links', (await signAction({ FEEDBACK_ADMIN_TOKEN: 'short' }, 'hide', 1)) === null);
  }
  // the owner's email for a comment: says it went up, and carries the signed one-tap Remove link
  {
    const realFetch = globalThis.fetch; const sent = [];
    globalThis.fetch = async (url, init) => { sent.push(JSON.parse(init.body)); return new Response('{}', { status: 200 }); };
    try {
      const menv = { DB: fakeDb(), FEEDBACK_ADMIN_TOKEN: 'a-long-enough-secret-token', BREVO_API_KEY: 'k', MAIL_FROM_EMAIL: 'me@x.org' };
      await post(feedbackPost, { name: 'Mak', message: 'Interesting read', page: '/articles/tax-regime/', publicOk: true }, menv);
      const sig = await signAction(menv, 'hide', 1);
      const html = (sent[0] && (sent[0].htmlContent || sent[0].html)) || '';
      ok('comment email: says it is posted and links straight to removing it', /Posted on the site/.test(html) && html.includes(`/api/feedback-admin?act=hide&id=1&sig=${sig}">Remove this comment</a>`));
      await post(feedbackPost, { name: 'Ravi', message: 'Call 9876543210', page: '/articles/tax-regime/', publicOk: true }, menv);
      const held = (sent[1] && (sent[1].htmlContent || sent[1].html)) || '';
      ok('comment email: a held one says why, and links to approving it', /Held: it contains a phone number/.test(held) && held.includes(`act=show&id=2&sig=${await signAction(menv, 'show', 2)}`) && /\(held\)/.test(sent[1].subject));
    } finally { globalThis.fetch = realFetch; }
  }
  ok('displayName: single names stay, blanks become Anonymous', displayName('Rahul') === 'Rahul' && displayName('') === 'Anonymous' && displayName('Anita Rao Iyer') === 'Anita I.');
}

console.log(failures === 0 ? '\nAll function tests passed.' : `\n${failures} test(s) FAILED.`);
process.exit(failures === 0 ? 0 : 1);

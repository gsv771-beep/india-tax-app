/**
 * Ask: the numbers an answer was worked out from, as fields the visitor can change ("Your numbers" under the
 * answer). Changing one recomputes the answer in the browser with the same engine, so nothing is sent and no
 * AI is used. A field left empty is one the answer could use: filling it is the follow-up question.
 *
 *   inputsFor(reading, data) -> { fields: [{ path, label, kind, value, from, hint, scale, options, more }] } | null
 *   applyInputs(reading, values) -> a new reading with values (by path) set; '' or null clears one
 *   parseAmount('25 lakh' | '25L' | '2.5 cr' | '80k' | '25,00,000' | '₹2500000') -> 2500000 | null
 *
 * kind: amount (₹), pct, years, months, choice. from: 'you' (in the question or typed here), 'assumed' (a
 * default the answer used, said as such), null (empty). scale: the field shows value / scale (rent a month
 * for a yearly rent). more: shown under "More" so the card stays short. Pure: no DOM, no network.
 */

const get = (o, path) => path.split('.').reduce((x, k) => (x == null ? undefined : x[k]), o);
function set(o, path, v) {
  const keys = path.split('.'); let x = o;
  for (const k of keys.slice(0, -1)) { if (x[k] == null || typeof x[k] !== 'object') x[k] = {}; x = x[k]; }
  if (v == null || v === '') delete x[keys[keys.length - 1]]; else x[keys[keys.length - 1]] = v;
}

const F = (path, label, kind = 'amount', extra = {}) => ({ path, label, kind, ...extra });
// the fields for each reading; defaults are what the answer assumes when a field is empty
function specFor(i, data) {
  const rateDefault = (data && data.loanPolicy && data.loanPolicy.rate && data.loanPolicy.rate.default_pct) || 8;
  if (i.intent === 'salary') return [
    F('ctc', 'CTC a year'),
    F('rent_monthly', 'Rent you pay a month', 'amount', { hint: 'old regime: HRA' }),
    F('c80', '80C besides PF (PPF, ELSS, insurance)', 'amount', { hint: 'old regime, ₹1.5 lakh cap with PF' }),
    F('home_interest', 'Home-loan interest a year, house you live in', 'amount', { hint: 'old regime, up to ₹2 lakh', more: true }),
    F('health', 'Health insurance premium a year', 'amount', { hint: 'old regime: 80D', more: true }),
    F('employer_nps_pct', 'Employer NPS, % of Basic', 'pct', { hint: 'both regimes', more: true }),
  ];
  if (i.intent === 'ctc_for_inhand') return [F('monthly', 'In-hand you want a month')];
  if (i.intent === 'houseprop') return [
    F('salary', 'Salary a year'), F('interest', 'Home-loan interest a year, let-out house'),
    F('rent', 'Rent you get a month', 'amount', { scale: 12 }),
  ];
  if (i.intent === 'gains') return [
    F('gain', 'Gain on shares or equity funds'),
    F('term', 'Held', 'choice', { options: [['long', 'over a year'], ['short', 'a year or less'], ['', 'show both']] }),
    F('salary', 'Salary a year', 'amount', { hint: 'leave empty if none' }),
  ];
  if (i.intent === 'taxable') return [F('income', 'Taxable income a year')];
  if (i.intent === 'business') return [
    F('receipts', 'Receipts or turnover a year'), F('expenses', 'Expenses a year', 'amount', { hint: 'empty: the presumptive scheme' }),
    F('cashPct', 'Received in cash, %', 'pct', { more: true }), F('salary', 'Salary a year, if any', 'amount', { more: true }),
  ];
  if (i.intent === 'topic' && i.rule === 'gratuity') return [
    F('figures.basic', 'Last Basic + DA a month'), F('figures.years', 'Years of service', 'years'), F('figures.months', 'and months', 'months', { more: true }),
  ];
  if (i.intent !== 'tool') return null;
  const t = i.tool;
  if (t === 'emi') return [F('figures.loan', 'Loan'), F('figures.ratePct', 'Interest rate', 'pct', { def: rateDefault }), F('figures.years', 'Years', 'years', { def: 20 })];
  if (t === 'home') return [
    F('figures.price', 'Price of the home'), F('figures.salary.monthly', 'Your take-home a month'),
    F('figures.down', 'Down payment', 'amount', { hint: 'empty: the most a bank lends' }),
    F('figures.rent', 'Rent for a similar home a month', 'amount', { more: true }),
    F('figures.ratePct', 'Interest rate', 'pct', { def: rateDefault, more: true }), F('figures.years', 'Years', 'years', { def: 20, more: true }),
  ];
  if (t === 'car') return [F('figures.price', 'On-road price'), F('figures.salary.monthly', 'Your take-home a month')];
  if (t === 'retirement') return [F('figures.corpus', 'Money saved (corpus)'), F('figures.expenses', 'Spending a month'), F('figures.age', 'Your age', 'years', { more: true })];
  if (t === 'sip') return [F('figures.sip', 'SIP a month'), F('figures.years', 'Years', 'years'), F('figures.ratePct', 'Return a year', 'pct', { def: 12 })];
  if (t === 'goal') return [F('figures.amount', 'Target amount'), F('figures.years', 'Years', 'years'), F('figures.ratePct', 'Return a year', 'pct', { def: 12 })];
  if (t === 'idle-money') return [F('figures.corpus', 'Amount lying idle')];
  return null;
}

export function inputsFor(reading, data) {
  if (!reading || typeof reading !== 'object') return null;
  const spec = specFor(reading, data);
  if (!spec) return null;
  // a SIP said as a bare amount ("₹2,500 SIP") sits in figures.amount
  const r = reading.intent === 'tool' && reading.tool === 'sip' && reading.figures && reading.figures.sip == null && reading.figures.amount != null
    ? { ...reading, figures: { ...reading.figures, sip: reading.figures.amount } } : reading;
  const fields = spec.map((f) => {
    const raw = get(r, f.path);
    const has = raw != null && raw !== '' && !(f.kind !== 'choice' && raw === 0 && f.path !== 'figures.months');
    const value = has ? (f.scale ? Math.round(raw / f.scale) : raw) : (f.def != null ? f.def : f.kind === 'choice' ? '' : null);
    const from = has ? 'you' : f.def != null ? 'assumed' : null;
    const out = { path: f.path, label: f.label, kind: f.kind, value, from };
    for (const k of ['hint', 'scale', 'options', 'more']) if (f[k] != null) out[k] = f[k];
    return out;
  });
  return { fields };
}

/** The reading with the card's values in it; the answer is then worked out again from it. */
export function applyInputs(reading, values, data) {
  const r = JSON.parse(JSON.stringify(reading || {}));
  const spec = specFor(r, data) || [];
  for (const f of spec) {
    if (!(f.path in values)) continue;
    let v = values[f.path];
    if (f.kind === 'choice') v = v || null;
    else if (v != null && v !== '') { v = +v; if (!Number.isFinite(v) || v < 0) v = null; else if (f.scale) v *= f.scale; }
    else v = null;
    set(r, f.path, v);
  }
  if (r.intent === 'tool' && r.figures && !r.figures.salary) r.figures.salary = {};
  if (r.intent === 'tool' && r.tool === 'sip' && r.figures && r.figures.sip != null) delete r.figures.amount;
  delete r.follow;
  return r;
}

/** A rupee amount as people type it: 25 lakh, 25L, 2.5 cr, 80k, 25,00,000, ₹2500000. */
export function parseAmount(text) {
  const m = String(text || '').toLowerCase().replace(/₹|rs\.?|inr/g, '').trim().match(/^(\d+(?:,\d+)*(?:\.\d+)?)\s*(crores?|cr|lakhs?|lacs?|lac|l|lpa|k|thousand)?$/);
  if (!m) return null;
  let v = parseFloat(m[1].replace(/,/g, ''));
  const u = m[2] || '';
  if (/^cr/.test(u)) v *= 1e7; else if (/^(lakh|lac|l|lpa)/.test(u)) v *= 1e5; else if (u === 'k' || u === 'thousand') v *= 1e3;
  return Number.isFinite(v) ? Math.round(v) : null;
}

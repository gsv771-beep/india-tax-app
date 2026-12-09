/**
 * Ask: one fact sheet per conversation, and each question answered against all of it.
 *
 * Before this, each message was read on its own and a set of special rules guessed whether it continued the
 * last answer (keep the CTC for a salary, the loan for an EMI, the rent for HRA...). Every new kind of follow-up
 * needed another rule, and "with this CTC and above HRA, which regime?" lost both. Now:
 *
 *   facts   everything the person has told us, in one object, in fixed units (a year, a month, a %): the CTC,
 *           Basic, rent, city, 80C, a let-out house, a loan, a SIP, a corpus... Kept in the browser, sent with
 *           each question, figures only.
 *   ask     what the conversation is working out now (the regime, HRA, an EMI, a gain...).
 *
 *   turn(question, { facts, ask }, reading, data) -> { reading, facts, ask }
 *     reading: how the question itself was read (the AI's reading, or the rules'). A question that names a
 *     new thing to work out sets the ask; one that only states or changes a figure ("my CTC is 56 lakh",
 *     "and at 9%?", "with 40 lakh down payment") keeps the ask and adds the figure where it belongs.
 *     The answer is then answerFor(factsToReading(ask, facts)): every figure from the engine, as before.
 *
 * Pure: no DOM, no network. Shared by the server (functions/api/ask.js) and the chat (js/ask.js).
 */
import { readQuestion, amountsIn, percentsIn } from './ask-engine.js';

// ---------------------------------------------------------------- the fact sheet: names, units, ranges
const MONEY = [0, 1e11], PCT = [0, 100], YRS = [0, 80];
export const FACTS = {
  // salary
  ctc: MONEY, monthly_said: MONEY, basic: MONEY, hra_received: MONEY, rent_paid: MONEY, c80: MONEY, health: MONEY,
  home_interest: MONEY, nps_pct: PCT, bonus: MONEY, hike_pct: PCT, want_monthly: MONEY,
  // a let-out house
  letout_interest: MONEY, letout_rent: MONEY,
  // gains, taxable income, business
  gain: MONEY, taxable: MONEY, receipts: MONEY, expenses: MONEY, cash_pct: PCT,
  // loans, a home, a car
  loan: MONEY, rate: [0, 40], tenure: YRS, price: MONEY, down: MONEY, take_home: MONEY, prop_rent: MONEY, car_price: MONEY,
  // savings and plans
  sip: MONEY, horizon: YRS, ret: [0, 40], target: MONEY, corpus: MONEY, spend: MONEY, age: [10, 100], idle: MONEY,
  // gratuity
  service_years: YRS, service_months: [0, 11],
};
const WORDS = { city: /^[a-z]{3,12}$/, gain_term: /^(long|short)$/, biz_kind: /^(profession|business)$/, profession: /^(listed|unlisted|unknown)$/, bonus_on_top: /^(true|false)$/ };
export const ASKS = ['inhand', 'tax', 'regime', 'lower', 'surcharge', 'relief', 'hike', 'ctc_for', 'hra', 'letout', 'gains', 'taxable', 'business',
  'emi', 'home', 'car', 'retirement', 'sip', 'goal', 'idle', 'gratuity'];
const SALARY_ASKS = ['inhand', 'tax', 'regime', 'lower', 'surcharge', 'relief', 'hike'];

/** The fact sheet as the browser sends it back: known names only, each number in its range. */
export function cleanFacts(f) {
  const out = {};
  if (!f || typeof f !== 'object') return out;
  for (const [k, [lo, hi]] of Object.entries(FACTS)) { const v = f[k]; if (v != null && v !== '' && Number.isFinite(+v) && +v >= lo && +v <= hi) out[k] = +v; }
  for (const [k, re] of Object.entries(WORDS)) { const v = f[k]; if (v != null && re.test(String(v))) out[k] = k === 'bonus_on_top' ? String(v) === 'true' : String(v); }
  return out;
}
export const cleanAsk = (a) => (ASKS.includes(a) ? a : null);

// ---------------------------------------------------------------- a reading and the fact sheet, both ways
const put = (o, k, v) => { if (v != null && v !== '' && !(typeof v === 'number' && !Number.isFinite(v))) o[k] = v; };

/** What a reading asks to work out, or null for one answered as it is (a definition, a rule, a refusal...). */
export function askOf(r) {
  if (!r) return null;
  if (r.intent === 'salary') return SALARY_ASKS.includes(r.focus) ? r.focus : 'inhand';
  if (r.intent === 'ctc_for_inhand') return 'ctc_for';
  if (r.intent === 'hra') return 'hra';
  if (r.intent === 'houseprop') return 'letout';
  if (['gains', 'taxable', 'business'].includes(r.intent)) return r.intent;
  if (r.intent === 'tool') return { emi: 'emi', home: 'home', car: 'car', retirement: 'retirement', sip: 'sip', goal: 'goal', 'idle-money': 'idle' }[r.tool] || null;
  if (r.intent === 'topic' && r.rule === 'gratuity') return 'gratuity';
  return null;
}

/** The figures a reading holds, as facts. */
export function readingToFacts(r) {
  const f = {};
  if (!r) return f;
  const g = r.figures || {};
  switch (r.intent) {
    case 'salary':
      put(f, 'ctc', r.ctc); if (r.basis === 'monthly') put(f, 'monthly_said', r.said);
      put(f, 'rent_paid', r.rent_monthly); put(f, 'c80', r.c80); put(f, 'health', r.health); put(f, 'home_interest', r.home_interest);
      put(f, 'nps_pct', r.employer_nps_pct); put(f, 'bonus', r.bonus); if (r.bonus) f.bonus_on_top = !!r.bonus_on_top; put(f, 'hike_pct', r.hike_pct);
      put(f, 'basic', r.basic); put(f, 'hra_received', r.hra_received); put(f, 'city', r.city);
      break;
    case 'ctc_for_inhand': put(f, 'want_monthly', r.monthly); break;
    case 'hra': put(f, 'rent_paid', r.rent ? Math.round(r.rent / 12) : null); put(f, 'basic', r.basic); put(f, 'hra_received', r.hra_received); put(f, 'ctc', r.ctc); put(f, 'city', r.city); break;
    case 'houseprop': put(f, 'letout_interest', r.interest); put(f, 'letout_rent', r.rent ? Math.round(r.rent / 12) : null); put(f, 'ctc', r.salary);
      put(f, 'rent_paid', r.rent_monthly); put(f, 'c80', r.c80); put(f, 'health', r.health); put(f, 'home_interest', r.home_interest); put(f, 'city', r.city); break;
    case 'gains': put(f, 'gain', r.gain); put(f, 'gain_term', r.term); put(f, 'ctc', r.salary); break;
    case 'taxable': put(f, 'taxable', r.income); break;
    case 'business': put(f, 'receipts', r.receipts); put(f, 'expenses', r.expenses); put(f, 'cash_pct', r.cashPct); put(f, 'ctc', r.salary); put(f, 'biz_kind', r.kind); put(f, 'profession', r.profession); break;
    case 'topic': if (r.rule === 'gratuity') { put(f, 'basic', g.basic ? g.basic * 12 : null); put(f, 'service_years', g.years); put(f, 'service_months', g.months); } break;
    case 'tool': {
      const t = r.tool;
      // a figure with no word of its own is the one the calculation turns on: the loan of an EMI, the price of a home or car
      if (['emi', 'home'].includes(t)) { put(f, 'loan', g.loan ?? (t === 'emi' ? g.amount : null)); put(f, 'rate', g.ratePct); put(f, 'tenure', g.years); }
      if (t === 'home') { put(f, 'price', g.price ?? g.amount); put(f, 'down', g.down); put(f, 'prop_rent', g.rent); }
      if (t === 'car') { put(f, 'car_price', g.price ?? g.amount); put(f, 'loan', g.loan); }
      if (['emi', 'home', 'car'].includes(t) && g.salary) { put(f, 'take_home', g.salary.monthly); put(f, 'ctc', g.salary.annual); }
      if (t === 'retirement') { put(f, 'corpus', g.corpus ?? g.amount); put(f, 'spend', g.expenses); put(f, 'age', g.age); }
      if (t === 'sip') { put(f, 'sip', g.sip ?? g.amount); put(f, 'horizon', g.years); put(f, 'ret', g.ratePct); }
      if (t === 'goal') { put(f, 'target', g.amount ?? g.price ?? g.corpus); put(f, 'horizon', g.years); put(f, 'ret', g.ratePct); }
      if (t === 'idle-money') put(f, 'idle', g.corpus ?? g.amount);
      break;
    }
    default: break;
  }
  return f;
}

/**
 * The fact sheet after "Your numbers" changed a reading: the new figures in, and a figure the card cleared
 * (in the reading before, not after) out.
 */
export function mergeReading(facts, before, after) {
  const now = readingToFacts(after), out = { ...cleanFacts(facts) };
  for (const k of Object.keys(before ? readingToFacts(before) : {})) if (!(k in now)) delete out[k];
  return cleanFacts({ ...out, ...now });
}

/** The reading answerFor needs to work out `ask` from the whole fact sheet. */
export function factsToReading(ask, F) {
  const f = F || {};
  if (SALARY_ASKS.includes(ask)) {
    const r = { intent: 'salary', focus: ask };
    put(r, 'ctc', f.ctc); put(r, 'rent_monthly', f.rent_paid); put(r, 'c80', f.c80); put(r, 'health', f.health); put(r, 'home_interest', f.home_interest);
    put(r, 'employer_nps_pct', f.nps_pct); put(r, 'bonus', f.bonus); if (f.bonus) r.bonus_on_top = !!f.bonus_on_top; put(r, 'hike_pct', f.hike_pct);
    put(r, 'basic', f.basic); put(r, 'hra_received', f.hra_received); put(r, 'city', f.city);
    put(r, 'letout_interest', f.letout_interest); if (f.letout_interest) put(r, 'letout_rent', f.letout_rent);
    if (f.monthly_said && f.ctc && Math.abs(f.monthly_said * 12 - f.ctc) < 2) { r.basis = 'monthly'; r.said = f.monthly_said; }
    return r;
  }
  const g = {};
  switch (ask) {
    case 'ctc_for': return { intent: 'ctc_for_inhand', monthly: f.want_monthly };
    case 'hra': return { intent: 'hra', rent: f.rent_paid ? f.rent_paid * 12 : null, basic: f.basic || null, hra_received: f.hra_received || null, ctc: f.ctc || null, city: f.city || null };
    case 'letout': {
      const r = { intent: 'houseprop', interest: f.letout_interest, rent: f.letout_rent ? f.letout_rent * 12 : null, salary: f.ctc || null };
      put(r, 'rent_monthly', f.rent_paid); put(r, 'c80', f.c80); put(r, 'health', f.health); put(r, 'home_interest', f.home_interest); put(r, 'city', f.city);
      return r;
    }
    case 'gains': return { intent: 'gains', gain: f.gain, term: f.gain_term || null, salary: f.ctc || null };
    case 'taxable': return { intent: 'taxable', income: f.taxable, regime: null };
    case 'business': return { intent: 'business', receipts: f.receipts, expenses: f.expenses ?? null, salary: f.ctc || null, kind: f.biz_kind || 'profession', profession: f.profession || 'unknown', cashPct: f.cash_pct ?? null };
    case 'gratuity': put(g, 'basic', f.basic ? Math.round(f.basic / 12) : null); put(g, 'years', f.service_years); put(g, 'months', f.service_months); return { intent: 'topic', topic: 'rule', rule: 'gratuity', figures: g };
    default: break;
  }
  const tool = { emi: 'emi', home: 'home', car: 'car', retirement: 'retirement', sip: 'sip', goal: 'goal', idle: 'idle-money' }[ask];
  if (!tool) return null;
  g.salary = {}; put(g.salary, 'monthly', f.take_home); if (!f.take_home && f.ctc && ['home', 'car'].includes(ask)) put(g.salary, 'annual', f.ctc);
  if (ask === 'emi' || ask === 'home') { put(g, 'loan', f.loan); put(g, 'ratePct', f.rate); put(g, 'years', f.tenure); }
  if (ask === 'home') { put(g, 'price', f.price); put(g, 'down', f.down); put(g, 'rent', f.prop_rent); }
  if (ask === 'car') { put(g, 'price', f.car_price); }
  if (ask === 'retirement') { put(g, 'corpus', f.corpus); put(g, 'expenses', f.spend); put(g, 'age', f.age); }
  if (ask === 'sip') { put(g, 'sip', f.sip); put(g, 'years', f.horizon); put(g, 'ratePct', f.ret); }
  if (ask === 'goal') { put(g, 'amount', f.target); put(g, 'years', f.horizon); put(g, 'ratePct', f.ret); }
  if (ask === 'idle') put(g, 'corpus', f.idle);
  return { intent: 'tool', tool, figures: g };
}

// ---------------------------------------------------------------- figures said in a follow-up, by their words
// the figure a bare "60 lakh" changes, for each thing being worked out
const PRIMARY = { inhand: 'ctc', tax: 'ctc', regime: 'ctc', lower: 'ctc', surcharge: 'ctc', relief: 'ctc', hike: 'ctc', ctc_for: 'want_monthly',
  hra: 'ctc', letout: 'letout_interest', gains: 'gain', taxable: 'taxable', business: 'receipts', emi: 'loan', home: 'price', car: 'car_price',
  retirement: 'corpus', sip: 'sip', goal: 'target', idle: 'idle', gratuity: 'basic' };
const LOANS = ['emi', 'home', 'car'];
const CITY = /\b(delhi|mumbai|bombay|kolkata|calcutta|chennai|madras|bengaluru|bangalore|hyderabad|pune|ahmedabad|noida|gurgaon|gurugram)\b/;

/**
 * The figures a follow-up states, each given the fact its own words name ("rent 25k" is the rent, "basic 1 lakh"
 * the Basic, "9%" the rate of the loan being worked out); a figure with no word of its own is the one the
 * calculation turns on. `ask` decides the ones that differ by subject: years, a %, a salary a month.
 */
export function factsSaid(q, ask) {
  const s = String(q || '').toLowerCase(), f = {};
  const amts = amountsIn(q);
  amts.forEach((a, k) => {
    const v = a.value;
    // its own words: those just before it (back to the figure before), else those just after (up to the next)
    const before = s.slice(Math.max(k ? amts[k - 1].end : 0, a.index - 32), a.index);
    const after = s.slice(a.end, Math.min(k + 1 < amts.length ? amts[k + 1].index : s.length, a.end + 32));
    const month = a.monthly || /^\s*(a|per|\/|every)?\s*month|^\s*monthly|^\s*pm\b/.test(after);
    const role = nearestRole(before, after);
    let key = null, val = v;
    switch (role) {
      case 'spend': key = ask === 'business' ? 'expenses' : 'spend'; break;
      case 'down': case 'c80': case 'health': case 'sip': case 'gain': case 'receipts': case 'taxable': case 'target': key = role; break;
      case 'interest': key = ask === 'letout' || /let.?out|rented.?out|tenant/.test(s) ? 'letout_interest' : 'home_interest'; break;
      case 'hra': key = 'hra_received'; if (v < 200000 && !/year|annual/.test(after)) val = v * 12; break;
      case 'basic': key = 'basic'; if (v < 200000 && !/year|annual/.test(after)) val = v * 12; break;
      case 'rent':
        key = ask === 'letout' || /rent (i|we) (get|receive)|rental income|get rent|receive rent|tenant/.test(s) ? 'letout_rent' : ask === 'home' ? 'prop_rent' : 'rent_paid';
        if (!month && v >= 500000) val = Math.round(v / 12);
        break;
      case 'loan': key = 'loan'; break;
      case 'take_home': key = ask === 'ctc_for' ? 'want_monthly' : 'take_home'; if (!month && v >= 1000000 && key === 'take_home') { key = 'ctc'; } break;
      case 'ctc':
        if (LOANS.includes(ask) && month) key = 'take_home';
        else { key = 'ctc'; if (month && !a.lpa) { f.monthly_said = v; val = v * 12; } }
        break;
      case 'corpus': key = ask === 'idle' ? 'idle' : ask === 'retirement' || !ask ? 'corpus' : PRIMARY[ask]; break;
      case 'car': key = 'car_price'; break;
      case 'price': key = ask === 'car' ? 'car_price' : 'price'; break;
      default: break;
    }
    if (!key && ask) {
      key = PRIMARY[ask];
      if (ask === 'retirement' && month) key = 'spend';
      if (ask === 'ctc_for') key = 'want_monthly';
      if (key === 'basic' && v < 200000) val = v * 12;
      if (key === 'ctc' && month && !a.lpa) { f.monthly_said = v; val = v * 12; }
    }
    if (key && f[key] == null) f[key] = val;
  });
  // a % is the loan's rate, the return, a hike, employer NPS or the cash share, by its words or the subject
  for (const p of percentsIn(q)) {
    const n = p.near;
    const key = /hike|increment|raise|appraisal/.test(n) ? 'hike_pct' : /\bnps\b|80ccd/.test(n) ? 'nps_pct' : /cash/.test(n) ? 'cash_pct'
      : /return|growth|cagr/.test(n) || ['sip', 'goal', 'retirement'].includes(ask) ? 'ret' : LOANS.includes(ask) || /interest|rate/.test(n) ? 'rate' : SALARY_ASKS.includes(ask) ? 'hike_pct' : null;
    if (key && f[key] == null) f[key] = p.value;
  }
  // years: a loan's tenure, an investment's horizon, or years of service
  const yrs = s.match(/(\d{1,2}(?:\.\d)?)\s*(?:years?|yrs?|saal|sal)\b(?!\s*(old|ago))/);
  if (yrs) f[ask === 'gratuity' ? 'service_years' : ['sip', 'goal', 'retirement'].includes(ask) ? 'horizon' : 'tenure'] = +yrs[1];
  const mos = s.match(/(\d{1,2})\s*months?\b/); if (mos && ask === 'gratuity') f.service_months = +mos[1];
  const age = s.match(/\b(?:age|aged|i am|i'm)\s*(\d{2})\b|\bat (\d{2})\b/); if (age && ask === 'retirement') f.age = +(age[1] || age[2]);
  const c = (s.match(CITY) || [])[1]; if (c) f.city = { bombay: 'mumbai', calcutta: 'kolkata', madras: 'chennai', bangalore: 'bengaluru', gurgaon: 'gurugram' }[c] || c;
  if (/short.?term|less than (a|one|1) year/.test(s)) f.gain_term = 'short'; else if (/long.?term|more than (a|one|1) year|over (a|one|1) year/.test(s)) f.gain_term = 'long';
  if (/(all|fully|entirely|100%) (digital|upi|online|bank)|no cash/.test(s)) f.cash_pct = 0;
  return f;
}
// the words that name what a figure is; on a tie the one listed first wins ("take home" over "home")
const ROLES = [
  ['down', /down.?payment|own money|\bdown\b/g], ['c80', /\b80\s?c\b|\bppf\b|\belss\b|\blic\b/g], ['health', /health insurance|mediclaim|\b80\s?d\b/g],
  ['interest', /(home|housing).?loan interest|\binterest\b/g], ['hra', /\bhra\b|house rent allowance/g], ['basic', /\bbasic\b/g], ['rent', /\brent(al)?\b|\bkiraya\b/g],
  ['spend', /expenses?|\bspend|kharcha|living cost/g], ['loan', /home.?loan|car.?loan|\bloan\b/g], ['take_home', /take.?home|in.?hand|haath/g],
  ['taxable', /taxable( income)?/g], ['ctc', /\bctc\b|package|\blpa\b|salary|\bearn(ing)?s?\b|income/g], ['sip', /\bsip\b/g],
  ['corpus', /corpus|saved|savings|net worth|\bhave\b/g], ['car', /\bcar\b/g], ['price', /flat|house|home|apartment|property/g],
  ['gain', /gain|profit|ltcg|stcg/g], ['receipts', /receipts|fees|turnover|revenue/g], ['target', /target|goal|\bneed\b/g],
];
// the role whose word sits closest to the figure, before it or after it ("rent 25k", "20 lakh CTC"); a word
// across a comma counts for less
function nearestRole(before, after) {
  let best = null, d0 = Infinity;
  for (const [role, re] of ROLES) {
    for (const m of before.matchAll(re)) {
      const gap = before.slice(m.index + m[0].length), d = gap.length + (/[,.;?!]/.test(gap) ? 15 : 0);
      if (d < d0) { d0 = d; best = role; }
    }
    const m = after.match(new RegExp(re.source));
    if (m) { const gap = after.slice(0, m.index), d = gap.length + (/[,.;?!]/.test(gap) ? 15 : 0); if (d < d0) { d0 = d; best = role; } }
  }
  return best;
}

// ---------------------------------------------------------------- what the question asks
/** The thing to work out that the words themselves ask for, if any (a figure alone asks for nothing). */
export function askedFor(q) {
  const s = String(q || '').toLowerCase();
  if (/old or new|new or old|which (tax )?(regime|scheme)|(regime|scheme) (is )?better|better.{0,20}(regime|scheme)|(old|new) (regime|scheme)\b.{0,30}(better|cheaper|or)|old regime (mein|me|main)|\bin (the )?old regime\b|old regime\?|and old regime|for (the )?old regime|same for (the )?old/.test(s)) return 'regime';
  if (/marginal relief/.test(s)) return 'relief';
  if (/surcharge/.test(s)) return 'surcharge';
  if (/(lower|reduce|save|cut|bacha|minimi[sz]e).{0,20}(tax|it)\b|how (can|do) i (save|reduce|lower)|tax bachane/.test(s)) return 'lower';
  if (/\bhike\b|increment|appraisal|raise/.test(s)) return 'hike';
  if (/how much tax|kitna tax|tax kitna|tax (will|would|do) i|what('s| is) (my|the) tax|tax liabilit|calculate (my )?tax|^\s*(and |so )?(the |my )?(income )?tax\s*\??\s*$/.test(s)) return 'tax';
  if (/how much hra|hra (exemption|benefit|can i|will i|would i)|(claim|get|save on) (my )?hra|hra kitna|kitna hra/.test(s)) return 'hra';
  if (/(how much|what('s| is)|kitna|kitni).{0,25}(in.?hand|take.?home|haath)|(in.?hand|take.?home)\s*\?|in.?hand (salary|pay)\??$|monthly in.?hand/.test(s)) return 'inhand';
  return null;
}
/** A message that states or changes a figure rather than asking something new. */
export function isFollowOn(q) {
  const s = String(q || '').trim().toLowerCase();
  if (/^(and|with|also|plus|what if|what about|how about|if|instead|make it|now|then|but|aur|agar|so)\b/.test(s)) return true;
  if (/\b(this|that|these|above|same|it|iss|is pe|uss)\b/.test(s) && !/\bwhat is (it|this)\b/.test(s)) return true;
  // a statement: no question mark and no question word
  return !/\?/.test(s) && !/\b(how|what|which|why|when|should|can|could|would|will|is it|calculate|tell|show|explain|kitna|kitni|kya|kaise|batao)\b/.test(s);
}
// the facts each thing to work out uses: a follow-up whose figures all fit here continues it
const SAL = ['ctc', 'monthly_said', 'basic', 'hra_received', 'rent_paid', 'c80', 'health', 'home_interest', 'nps_pct', 'bonus', 'bonus_on_top', 'hike_pct', 'city'];
const FIELDS = Object.fromEntries([
  ...SALARY_ASKS.map((a) => [a, SAL]),
  ['ctc_for', ['want_monthly']], ['hra', SAL],
  ['letout', ['letout_interest', 'letout_rent', 'ctc', 'monthly_said']], ['gains', ['gain', 'gain_term', 'ctc', 'monthly_said']], ['taxable', ['taxable']],
  ['business', ['receipts', 'expenses', 'cash_pct', 'ctc', 'monthly_said', 'biz_kind', 'profession']],
  ['emi', ['loan', 'rate', 'tenure', 'take_home', 'ctc', 'monthly_said']], ['home', ['price', 'down', 'loan', 'rate', 'tenure', 'take_home', 'prop_rent', 'ctc', 'monthly_said']],
  ['car', ['car_price', 'loan', 'down', 'take_home', 'ctc', 'monthly_said']], ['retirement', ['corpus', 'spend', 'age', 'horizon', 'ret']],
  ['sip', ['sip', 'horizon', 'ret']], ['goal', ['target', 'horizon', 'ret']], ['idle', ['idle', 'corpus']], ['gratuity', ['basic', 'service_years', 'service_months']],
]);
// facts that are words, not amounts: kept from a question's own words even when its reading placed the figures
const WORD_FACTS = ['city', 'gain_term', 'cash_pct', 'biz_kind', 'profession'];
// a topic answered in general that names what it would work out once a salary is known
const TOPIC_ASK = { save_tax: 'lower', which_regime: 'regime', tax_free: 'tax', slabs: 'tax' };
const ASKS_TERM = /^\s*(what('s| is| are| does)|define|meaning|explain|tell me about)\b/;

/**
 * One turn of the conversation. Returns the reading to answer, the fact sheet after this question, and what
 * the conversation is now working out.
 */
export function turn(question, state, reading, data) {
  const facts = cleanFacts(state && state.facts), prevAsk = cleanAsk(state && state.ask);
  const q = String(question || ''), s = q.toLowerCase();
  const r = reading || readQuestion(q, data && data.glossary);
  const said = askOf(r), words = askedFor(q), follow = isFollowOn(q);
  const amounts = amountsIn(q).length > 0 || percentsIn(q).length > 0 || /\d\s*(years?|yrs?|months?)\b/.test(s);
  // a regime question after a salary is about that salary; after a taxable income or a take-home wanted, it is
  // shown for those (both answers give both regimes)
  const onto = (w) => (w && (SALARY_ASKS.includes(prevAsk) || (facts.ctc && !['taxable', 'ctc_for'].includes(prevAsk))) ? w : prevAsk);
  // the figures fit what is being worked out, and the words ask for nothing new
  const fitsPrev = () => {
    if (!prevAsk || words) return false;
    const k = Object.keys(factsSaid(q, prevAsk));
    return k.length > 0 && k.every((x) => FIELDS[prevAsk].includes(x));
  };

  // 1. what to work out now
  let ask = null;
  if (r.intent === 'define') {
    if (prevAsk && !ASKS_TERM.test(s) && (words || amounts || follow || /^(and|in|for|at|with)\b/.test(s.trim()))) ask = onto(words);
    else if (words && facts.ctc && /regime|surcharge|relief|\bhra\b|house rent/i.test(r.term || '')) ask = words;
  } else if (['refuse', 'scope', 'explain', 'trading'].includes(r.intent)) {
    ask = null;
  } else if (r.intent === 'topic' && r.rule !== 'gratuity') {
    const t = TOPIC_ASK[r.topic];
    if (t && facts.ctc && (words || follow)) ask = t;
    // "how much HRA can I claim" once a salary or Basic is known: worked out on it
    else if (r.topic === 'deduction_in_regime' && (r.deductions || []).some((d) => /hra/i.test(d)) && (facts.ctc || facts.basic)) ask = 'hra';
    // answered in general; what it would work out waits for the salary
    else return { reading: r, facts, ask: t || prevAsk };
  } else if (said) {
    if (said !== prevAsk && !sameDomain(said, prevAsk, r) && (follow || r.intent === 'salary') && fitsPrev()) ask = prevAsk;
    else if (r.intent === 'salary' && SALARY_ASKS.includes(prevAsk) && !words) ask = prevAsk;
    // "how much HRA" said with a salary: HRA, worked out on it; "is old scheme better" with one: the regime
    else if (words && SALARY_ASKS.includes(said) && (words === 'hra' || SALARY_ASKS.includes(words))) ask = words;
    else ask = said;
  } else if (prevAsk) {
    ask = onto(words);
  } else if (words && facts.ctc) {
    // a new visit, the CTC remembered: "how much tax will I pay?" is on it
    ask = words;
  } else if (factsSaid(q, null).ctc) {
    ask = words || 'inhand';
  }
  if (!ask) return { reading: r, facts, ask: prevAsk };

  // 2. the figures this question gives, where they belong: the reading's own when it read the question as this
  // thing (with the facts only its words carry, like a city), else each figure by its own words
  const own = said && (said === ask || sameDomain(said, ask, r));
  const fromWords = factsSaid(q, ask);
  const fromReading = own ? readingToFacts(r) : {};
  // "if rent is 80k and I have a let-out house": with the rent you pay already known and nothing saying this rent
  // is received, it is the rent you pay
  if (r.intent === 'houseprop' && r.rent && facts.rent_paid && !/\b(get|gets|getting|receive|received|earn|earns|rental income|tenant|rent from|fetch|fetches|gives?)\b/.test(s)) {
    delete fromReading.letout_rent; fromReading.rent_paid = Math.round(r.rent / 12);
  }
  // a figure the reading took as one thing ("add 80C of 1.5 lakh" read as a ₹1.5 lakh CTC) that its own words
  // name as another is that other thing
  const moved = new Set();
  for (const [k, v] of Object.entries(fromReading)) {
    // only the reader's fallback, a bare figure taken as the CTC, gives way; where it named a figure, it stands
    const to = k === 'ctc' && fromWords[k] === undefined ? Object.keys(fromWords).find((k2) => k2 !== k && fromWords[k2] === v && !WORD_FACTS.includes(k2)) : null;
    if (to) { delete fromReading[k]; moved.add(to); }
  }
  const wasMoved = (k) => moved.has(k);
  // with the reading's own figures, the words add only the facts that are words, and figures the reading missed
  const placed = (k, v) => k in fromReading || Object.values(fromReading).includes(v);
  const wordsAdd = own ? Object.fromEntries(Object.entries(fromWords).filter(([k, v]) => WORD_FACTS.includes(k) || (k !== 'monthly_said' && !placed(k, v) && wasMoved(k, v)))) : fromWords;
  const next = { ...facts, ...wordsAdd, ...fromReading };
  // a CTC said as an annual figure replaces the monthly one it was worked out from
  if ((fromWords.ctc || fromReading.ctc) && !fromWords.monthly_said && !fromReading.monthly_said && next.monthly_said && Math.abs(next.monthly_said * 12 - next.ctc) > 1) delete next.monthly_said;

  // 3. the figures decide between related answers
  let finalAsk = ask;
  if (['regime', 'tax'].includes(ask) && prevAsk === 'letout' && next.letout_interest) finalAsk = 'letout';
  // 80C, health insurance or a home loan after HRA: the regime with all of them
  if (ask === 'hra' && prevAsk === 'hra' && ['c80', 'health', 'home_interest'].some((k) => fromWords[k] != null)) finalAsk = 'regime';
  const out = factsToReading(finalAsk, next);
  if (finalAsk === 'taxable' && /\bold\b/.test(s)) out.regime = 'old'; else if (finalAsk === 'taxable' && /\bnew\b/.test(s)) out.regime = 'new';
  if (SALARY_ASKS.includes(finalAsk) && /\bold (regime|scheme)\b/.test(s) && finalAsk !== 'regime') out.view = 'old';
  return { reading: { ...out, follow: !!prevAsk && finalAsk === prevAsk }, facts: next, ask: finalAsk };
}
// two readings about the same thing (a salary's in-hand and its tax; a loan's EMI and a home), so the reading's
// figures may be used as they are
function sameDomain(a, b, r) {
  if (!a || !b) return false;
  if (a === b) return true;
  if (SALARY_ASKS.includes(a) && SALARY_ASKS.includes(b)) return true;
  if (r && r.intent === 'salary' && ['hra', 'letout', 'gains'].includes(b)) return false;
  return LOANS.includes(a) && LOANS.includes(b);
}

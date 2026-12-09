/**
 * "Ask": a question in plain words, an answer with exact figures. Pure (no DOM, no network): shared by
 * the /api/ask function, its tests and the model evaluation.
 *
 * The language model only reads the question. It returns what is being asked (the intent) and the
 * figures in it, as JSON. Every number in the answer is then worked out here by the site's own engine
 * (quick-engine.js, tax-levers.js), never by the model, and the words around the numbers are fixed
 * templates. When the model is unavailable, unsure or disagrees with the figures written in the
 * question, a rules-based reader (readQuestion) takes over, so a wrong number cannot reach the answer.
 *
 *   readQuestion(q)                      -> intent from rules alone
 *   extractionMessages(q)                -> the messages sent to the model
 *   fromModel(text, q)                   -> the model's JSON, checked against the question; null if unusable
 *   answerFor(intent, { rates, glossary }) -> { text, links, kind }
 */
import { quickAnswer, ctcForInHand, LIMIT_80C } from './quick-engine.js';
import { regimeTable, counted as countedLine, verdict, quickCity } from './ask-short.js';
import { taxPicture, levers, NO_HELP } from './tax-levers.js';
import { formatIndian } from './tax-engine.js';
import { topicFor, answerTopic, deductionsAsked, ruleFor, TOPIC_IDS } from './ask-topics.js';
import { figuresIn, computeTool, gratuityFigures, gratuityLines } from './ask-calc.js';
import { readKind, answerKind, KINDS, FIRM_KINDS } from './ask-kinds.js';
import { checkInputs } from './ask-inputs.js';

const inr = (n) => '₹' + formatIndian(Math.round(n || 0));
const words = (n) => (n >= 1e7 ? `₹${+(n / 1e7).toFixed(2)} crore` : n >= 1e5 ? `₹${+(n / 1e5).toFixed(2)} lakh` : inr(n));

export const TOOLS = {
  emi: ['/calculators/emi', 'the EMI calculator', 'a loan’s EMI, total interest, and what a prepayment saves'],
  sip: ['/calculators/sip', 'the SIP calculator', 'what a monthly SIP could grow into'],
  home: ['/calculators/home', 'Should I buy this home?', 'stamp duty, registration and builder charges by city, then the loan'],
  car: ['/calculators/car', 'Which car is cheaper to own?', 'petrol, diesel, hybrid or electric over the years you keep it'],
  retirement: ['/calculators/retirement', 'the retirement planner', 'whether your savings last, and what closes the gap'],
  'capital-gains': ['/calculators/capital-gains', 'the capital gains calculator', 'the tax when you sell shares, funds or property'],
  budget: ['/calculators/budget', 'the savings calculator', 'your take-home against your expenses'],
  'idle-money': ['/calculators/idle-money', 'Put your idle money to work', 'what money in a savings account would earn elsewhere, after tax'],
  nps: ['/nps', 'the NPS page', 'how NPS works, and the corpus and pension at 60'],
  offer: ['/calculators/offer', 'Compare offers', 'two job offers side by side'],
  debt: ['/calculators/debt', 'Which loan to clear first', 'cards and loans: the order to clear them'],
  goal: ['/calculators/goal', 'the goal planner', 'the SIP that reaches a goal on time'],
};
const FOCUS = ['inhand', 'tax', 'regime', 'lower', 'surcharge', 'relief', 'hike'];

// ---------------------------------------------------------------- reading figures written in the question

/** Every rupee amount in the text: ₹53L, 53 lakh, 25 LPA, 1.2 cr, 25,00,000, 1.5L a month, 50k. */
export function amountsIn(text) {
  const out = [];
  const re = /(?:₹|rs\.?|inr)?\s*(\d+(?:,\d+)*(?:\.\d+)?)\s*(crores?|cr|lakhs?|lacs?|lpa|lac|l|k|thousand)?(?![\d%])/gi;
  let m;
  while ((m = re.exec(text))) {
    const raw = m[1], unit = (m[2] || '').toLowerCase();
    let v = parseFloat(raw.replace(/,/g, ''));
    if (!Number.isFinite(v)) continue;
    if (/^401$/.test(raw) && unit === 'k') continue;   // a US 401(k) account, not ₹4 lakh
    if (/^cr/.test(unit)) v *= 1e7;
    else if (/^(lakh|lac|lpa|l)/.test(unit)) v *= 1e5;
    else if (unit === 'k' || unit === 'thousand') v *= 1e3;
    else if (!/,/.test(raw) && v < 10000) continue;   // a bare small number is a year, an age or a count, not money
    // after the figure, within a few words: does it say a month?
    const after = text.slice(m.index + m[0].length, m.index + m[0].length + 30).toLowerCase();
    const before = text.slice(Math.max(0, m.index - 28), m.index).toLowerCase();
    const monthly = unit !== 'lpa' && (/^\s*(?:(?:in.?hand|take.?home|net|salary)\s*)?(?:a|per|\/|every)?\s*(?:month|mon\b|pm\b|p\.m\.)|^\s*(?:(?:in.?hand|take.?home)\s*)?monthly/.test(after)
      || /(monthly (?:salary|pay|income|take.?home|in.?hand)|(?:salary|pay|income) per month|per month (?:salary|pay|income))(?: is| of|:)?\s*$/.test(before));
    out.push({ value: Math.round(v), monthly, lpa: unit === 'lpa', index: m.index, end: m.index + m[0].length });
  }
  return out;
}
/** Percentages in the text, with the word before each: 14% NPS, a 10% hike. */
export function percentsIn(text) {
  return [...text.matchAll(/(\d+(?:\.\d+)?)\s*(?:%|percent\b|per cent\b)/gi)].map((m) => ({ value: +m[1], near: text.slice(Math.max(0, m.index - 30), m.index + m[0].length + 20).toLowerCase() }));
}

// ---------------------------------------------------------------- the rules-based reader

const has = (re, s) => re.test(s);
/** The rupee figure written closest to words matching re, within a few words either side, or null. */
function figuresNear(q, re) {
  const low = q.toLowerCase(), m = low.match(re);
  if (!m) return null;
  let best = null, d0 = Infinity;
  const amt = /(?:₹|rs\.?)?\s*(\d+(?:,\d+)*(?:\.\d+)?)\s*(crores?|cr|lakhs?|lacs?|lac|l|k|thousand)?(?![\d%])/g;
  let a;
  while ((a = amt.exec(low))) {
    const unit = a[2] || '';
    let v = parseFloat(a[1].replace(/,/g, ''));
    if (/^cr/.test(unit)) v *= 1e7; else if (/^(lakh|lac|l)/.test(unit)) v *= 1e5; else if (unit === 'k' || unit === 'thousand') v *= 1e3; else if (!/,/.test(a[1]) && v < 1000) continue;
    const d = a.index > m.index ? a.index - (m.index + m[0].length) : m.index - (a.index + a[0].length);
    if (d >= 0 && d < 25 && d < d0) { d0 = d; best = Math.round(v); }
  }
  return best;
}
// the four cities the site counts as metros for HRA, and the four more the FY 2026-27 list would add
const cityIn = (s) => (s.match(/\b(bengaluru|bangalore|hyderabad|pune|ahmedabad|delhi|mumbai|kolkata|chennai)\b/) || [])[1] || null;
export function readQuestion(question, glossary) {
  const q = String(question || '').trim();
  const s = q.toLowerCase();
  const amounts = amountsIn(q), pcts = percentsIn(q);
  const yearly = amounts.filter((a) => !a.monthly && a.value >= 100000);
  const monthly = amounts.filter((a) => a.monthly);
  const out = { intent: 'other' };
  // a question a sourced rule answers (cash limits, gold, gifts, NRI rent, LRS...) is that rule, figures or not
  const rule = ruleFor(s);
  if (rule) return rule === 'gratuity' ? { intent: 'topic', topic: 'rule', rule, figures: gratuityFigures(q) } : { intent: 'topic', topic: 'rule', rule };
  // what the figure is (a gain, a taxable income, business receipts) or a question to refuse or send back
  const kind = readKind(q);
  if (kind) return kind;
  // a let-out house's loss against salary, and an employer-leased car: answered as the deductions they are
  if (has(/let.?out|rented out|rental property/, s) && has(/loss|set.?off|setoff/, s)) return { intent: 'topic', topic: 'deduction_in_regime', deductions: ['home_loan_interest_letout'] };
  if (has(/car lease|leased? car|car.{0,25}\blease/, s)) return { intent: 'topic', topic: 'save_tax' };
  const salaryWords = /salary|ctc|\blpa\b|package|in.?hand|take.?home|\bearn|income|bonus|hike|increment|offer of|paid|credited|regime|surcharge/.test(s);
  // a deduction asked about with its amount ("₹3 lakh in PPF, can I claim it all?") is the deduction, not a salary
  if (!/salary|ctc|\blpa\b|package|in.?hand|take.?home/.test(s) && amountsIn(q).length && deductionsAsked(s).length && has(/claim|deduct|exempt|allowed|eligible|limit|of basic|how much (can|is|will|do)|calculat\w* (my )?(hra|exemption|deduction)/, s) && !has(/\bemi\b|loan of|loan for|car loan|personal loan/, s)) return { intent: 'topic', topic: 'deduction_in_regime', deductions: deductionsAsked(s), city: cityIn(s) };
  const tool = has(/capital gain|ltcg|stcg|sell(ing)? (my )?(shares|stocks|mutual|property|house|flat)/, s) ? 'capital-gains'
    : has(/\bemi\b|loan emi|prepay/, s) ? 'emi'
    : has(/\bsip\b/, s) ? 'sip'
    : has(/\bcar\b|petrol|diesel|electric (car|vehicle|scooter|bike|two.?wheeler)|\bev\b|hybrid/, s) ? 'car'
    : has(/buy (a |an |this )?(home|house|flat)|stamp duty|down payment|buy or rent|rent or buy|rent vs\.? buy|buy vs\.? rent/, s) ? 'home'
    : has(/retire|retirement|pension corpus|generate .{0,30}(monthly|a month|per month)|monthly income (from|of)|live off/, s) ? 'retirement'
    : has(/idle|savings account|sweep|liquid fund|arbitrage/, s) ? 'idle-money'
    : has(/expense|budget|spend/, s) && !has(/\bfunds?\b|expense ratio/, s) ? 'budget'
    : has(/\bnps\b/, s) ? 'nps'
    : has(/two offers|compare offers|job offers/, s) ? 'offer'
    : has(/credit card|which loan|debt/, s) ? 'debt'
    : has(/goal|child'?s? education|wedding|accumulate|build (a )?corpus|to reach|\b(need|want|require|have|save|get)\b.{0,30}\b(in|after|within) \d{1,2}\s*(years?|yrs?)\b/, s) ? 'goal' : null;
  // a tool's question with an amount in it (EMI on 50 lakh) is still the tool's, unless it is about pay
  // employer NPS asked about without figures is the term; a capital-gains word inside a topic question ("is 87A
  // rebate available on STCG?") is that topic
  if (tool === 'nps' && has(/employer|corporate|80ccd\s*\(?2/, s) && !amounts.length && !pcts.length) return { intent: 'define', term: 'Section 80CCD(2)' };
  if (tool && !salaryWords) return tool === 'capital-gains' && topicFor(s) ? { intent: 'topic', topic: topicFor(s) } : { intent: 'tool', tool, figures: figuresIn(q) };

  // A figure next to a flat, a car, a loan, a corpus or savings is that thing, not a salary: the question is for a
  // calculator, unless it asks about pay itself ("70 LPA with a home loan, how much is left after tax?").
  if (amounts.length) {
    const thing = assetOf(s);
    const aboutPay = has(/in.?hand|take.?home|after tax|\blpa\b|\bctc\b|package|how much tax|tax (do|will|would) i|regime|hike|increment|appraisal|left every month/, s);
    const deciding = has(/afford|\bbuy|buying|worth|should (i|we)|can (i|we)|want|wrong|enough|how long|reach|prepay|invest|quit|retire|never run out|live off|safe\b|how (much|big) (a )?(home |housing |car )?loan|loan (can|will|would) i (get|take)|eligib/, s);
    if (thing && (thing === 'capital-gains' || thing === 'gap' || !aboutPay || deciding)) return thing === 'gap' ? { intent: 'other' } : { intent: 'tool', tool: thing, figures: figuresIn(q) };
    // a tax already paid ("paid 1.14 crore in income tax") is not an income
    if (has(/paid .{0,25}(in )?(income )?tax|tax (bill|paid) of/, s) && !has(/\bctc\b|\blpa\b|salary|earn/, s)) return { intent: 'other' };
  }
  // the CTC to ask for, for a take-home
  // asking for the CTC a take-home needs, in English or Hinglish ("kitna CTC hona chahiye", "ctc kitna mangu")
  const askCtc = /ctc.{0,20}(for|to get|needed|would be|is that|will be)|how much ctc|what (would be |would |will be )?(my |the )?ctc|ke liye ctc|ctc (needed|required)|kitn[aie] ctc|ctc kitn[aie]|ctc (hona|chahiye|mang|maang|bole|bolu|lu\b|loon)|(which|what|kya) ctc|ctc kya|ctc should i|ctc do i need/;
  if (!monthly.length && amounts.length && has(/in.?hand|take.?home|haath (me|mein|mai)|hath (me|mein)/, s) && has(askCtc, s) && !has(/\blpa\b|\bctc (is|of)\b/, s)) return { intent: 'ctc_for_inhand', monthly: amounts[0].value };
  if (monthly.length && (has(/(want|need|expect|target|ask for|should i ask|negotiat|to get).{0,40}(in.?hand|take.?home|salary|month)/, s) || has(askCtc, s))) {
    return { intent: 'ctc_for_inhand', monthly: monthly[0].value };
  }
  // a salary question: an annual figure, or a monthly salary
  // a figure with neither salary words nor tax words is not assumed to be a CTC
  const taxWords = has(/\btax|regime|slab|surcharge|relief|rebate|in.?hand|take.?home|\bpf\b|\btds\b|87a/, s);
  const bareFigure = s.replace(/(?:₹|rs\.?|inr)?\s*\d[\d,.]*\s*(crores?|cr|lakhs?|lacs?|lpa|lac|l|k)?\b/g, ' ').replace(/[^a-z\s]/g, ' ').trim().split(/\s+/).filter(Boolean).length <= 3;
  const ctcLike = yearly.length && (salaryWords || taxWords || bareFigure) ? yearly : [];
  const bonusWord = /(bonus|variable|incentive)/;
  if (ctcLike.length || (monthly.length && has(/salary|ctc|in.?hand|take.?home|tax|gross|\bnet\b/, s))) {
    const r = { intent: 'salary' };
    if (has(/\bgross\b/, s)) r.basis = 'gross';
    else if (!ctcLike.length && monthly.length) { r.basis = 'monthly'; r.said = monthly[0].value; }
    // the bonus: an amount said next to the word bonus, when there are two amounts
    if (ctcLike.length >= 2 && has(bonusWord, s)) {
      const sorted = [...ctcLike].sort((a, b) => b.value - a.value);
      r.ctc = sorted[0].value; r.bonus = sorted[1].value;
      // a joining or sign-on bonus is paid once, on top, whatever else is said; "fixed + variable" is the CTC split in two
      const once = has(/joining|sign.?on|one.?time/, s);
      r.bonus_on_top = once || (has(/on top|above|over and above|extra|additional|\+/, s) && !has(/\bfixed\b/, s));
      // "22 LPA fixed + 3 LPA variable": the CTC is the two together, the variable inside it
      if (has(/\bfixed\b/, s) && !once) r.ctc = sorted[0].value + sorted[1].value;
    } else r.ctc = ctcLike.length ? Math.max(...ctcLike.map((a) => a.value)) : monthly[0].value * 12;
    const nps = pcts.find((p) => /nps|80ccd/.test(p.near)); if (nps) r.employer_nps_pct = nps.value;
    const hike = pcts.find((p) => /hike|increment|raise|appraisal|badh/.test(p.near)); if (hike) r.hike_pct = hike.value;
    const rent = has(/rent/, s) ? (monthly.find((x) => x.value < 2000000) || amounts.find((x) => x.value < 500000 && x.value !== r.ctc)) : null; if (rent) r.rent_monthly = rent.value;
    // old-regime deductions said next to their figure: 80C, home-loan interest on the house you live in, 80D
    const near = (re) => { const f = figuresNear(q, re); return f && f !== r.ctc && f !== (rent && rent.value) ? f : null; };
    const c80 = near(/\b80\s?c\b|\bppf\b|\belss\b|\blic\b|life insurance/); if (c80) r.c80 = c80;
    const hl = near(/home.?loan interest|interest on (my |the )?home.?loan|housing loan interest/); if (hl && !has(/let.?out|rented.?out/, s)) r.home_interest = hl;
    const hi = near(/health insurance|mediclaim|\b80\s?d\b/); if (hi) r.health = hi;
    // how to lower it comes first: its answer carries the surcharge and the relief too
    r.focus = has(/lower|reduce|save|saving|\bcut\b|minimi[sz]e|options? left|any options|bring down|avoid|bacha|tareek|kam (kar|ho)/, s) ? 'lower'
      : has(/\brelief\b/, s) ? 'relief'
      : has(/surcharge/, s) ? 'surcharge'
      : r.hike_pct || has(/hike|increment|raise|appraisal/, s) ? 'hike'
      : has(/old or new|new or old|old vs\.? new|new vs\.? old|which regime|regime is better|regime better|better regime|which is better|should i (choose|pick|opt)|\bya\b.{0,10}\b(old|new)\b|\b(old|new)\b.{0,10}\bya\b|or new\?|purana|naya/, s) ? 'regime'
      : has(/left (every|each|a) month|after tax|in.?hand|take.?home|\bnet\b/, s) ? 'inhand'
      : has(/how much tax|what('s| is) (my|the) (income )?tax\b|tax (do|will|would) i|kitna tax|tax kitna|\btax\b.{0,12}(pay|cut|deducted)|(effective|marginal) (tax )?rate|tax liability/, s) ? 'tax'
      : has(/per month|monthly|salary in hand|credited/, s) ? 'inhand'
      : has(/tax/, s) ? 'tax' : 'inhand';
    return r;
  }
  // a general question with no salary in it: how to save tax, which regime, what is tax free, the slabs
  const topic = topicFor(s);
  if (topic) return topic === 'deduction_in_regime' ? { intent: 'topic', topic, deductions: deductionsAsked(s), city: cityIn(s) } : topic === 'rule' ? { intent: 'topic', topic, rule: ruleFor(s) } : { intent: 'topic', topic };
  // a term to explain: only when it is asked as one
  // "80ccd2", "80 ccd 1b": the section as the glossary names it
  const term = findTerm(s.replace(/80\s*ccd\s*\(?(1b|1|2)\)?/g, '80ccd($1)'), glossary);
  if (term && has(/what is|what's|what are|whats|wh?at? is|wats|what does|meaning|\bmean\b|define|explain|tell me about|how does|^\W*\S+(?:\s+\S+){0,2}\W*$/, s)) return { intent: 'define', term };
  if (tool) return { intent: 'tool', tool, figures: figuresIn(q) };
  if (yearly.length && !salaryWords && !taxWords) return { intent: 'clarify', why: 'what', value: yearly[0].value };
  return out;
}

/** The glossary term the question names, by its name or a short form of it (80CCD(2), HRA, surcharge). */
/** The thing a figure in the question belongs to, when it is not a salary: a calculator, or 'gap' for one
 *  the site has no calculator for (insurance cover, an FD's penalty, cash rules). */
export function assetOf(text) {
  const s = text.replace(/take.?home/g, 'takehome');
  if (has(/\b(sell|sold|selling|sale)\b/, s) && has(/\b(land|plot|flat|house|property|apartment|shares?|stocks?|gold|mutual funds?)\b/, s)) return 'capital-gains';
  if (has(/term plan|insurance|\bcover\b|premium/, s)) return 'gap';
  if (has(/\bfd\b|fixed deposit|withdraw|\bcash\b|401k|401\(k\)/, s)) return 'gap';
  if (has(/credit card|personal loan|\bdebts?\b/, s)) return 'debt';
  if (has(/\bcar\b|\bsuv\b|\bbike\b|on.?road/, s)) return 'car';
  if (has(/home loan|housing loan|\bloan\b|\bemi\b|prepay|repo/, s)) return 'emi';
  if (has(/\b(flat|house|apartment|villa|plot|land|property|\d\s?bhk|bhk)\b|buy(ing)? (a |my |our )?home/, s) || has(/\brent\b.{0,40}\bbuy|\bbuy\b.{0,40}\brent\b/, s)) return 'home';
  if (has(/retire|\bfire\b|corpus|never run out|live off|quit|net worth/, s)) return 'retirement';
  if (has(/lying|sitting|parked|savings account|bank accounts?|in (my )?bank\b/, s)) return 'idle-money';
  if (has(/\b(son|daughter|child|kids?)\b|education|studies|reach \d|down payment|goal/, s)) return 'goal';
  if (has(/\bsip\b/, s)) return 'sip';
  return null;
}

// ---------------------------------------------------------------- follow-ups
/** The salary a conversation is about, as the browser sends it back: figures only, each in a sane range. */
export function cleanContext(c) {
  if (!c || typeof c !== 'object') return null;
  const num = (v, lo, hi) => (Number.isFinite(+v) && +v >= lo && +v <= hi ? Math.round(+v) : null);
  const ctc = num(c.ctc, 100000, 500000000);
  const topic = TOPIC_IDS.includes(c.topic) ? c.topic : null;
  // the rule a conversation is on (gratuity), with the figures said for it so far
  const rule = typeof c.rule === 'string' && /^[a-z_]{3,40}$/.test(c.rule) ? c.rule : null;
  const g = c.gratuity && typeof c.gratuity === 'object' ? { basic: num(c.gratuity.basic, 1000, 10000000), years: num(c.gratuity.years, 0, 60), months: num(c.gratuity.months, 0, 11) } : null;
  const ruleBits = rule ? { rule, ...(rule === 'gratuity' && g ? { gratuity: Object.fromEntries(Object.entries(g).filter(([, v]) => v != null)) } : {}) } : {};
  const last = cleanLast(c.last);
  if (ctc == null) return topic || rule || last ? { ...(topic ? { topic } : {}), ...ruleBits, ...(last ? { last } : {}) } : null;
  const out = { ctc, ...ruleBits, ...(last ? { last } : {}) };
  if (topic) out.topic = topic;
  const bonus = num(c.bonus, 1, ctc); if (bonus) { out.bonus = bonus; out.bonus_on_top = c.bonus_on_top === true; }
  const nps = num(c.employer_nps_pct, 1, 30); if (nps) out.employer_nps_pct = nps;
  const rent = num(c.rent_monthly, 1, 2000000); if (rent) out.rent_monthly = rent;
  const c80 = num(c.c80, 1, 1000000); if (c80) out.c80 = c80;
  const hl = num(c.home_interest, 1, 10000000); if (hl) out.home_interest = hl;
  const hi = num(c.health, 1, 1000000); if (hi) out.health = hi;
  return out;
}

// ---------------------------------------------------------------- the last calculation, for "and at 9%?"
const LAST_KINDS = ['tool', 'gains', 'taxable', 'business', 'houseprop', 'hra'];
const FIG_KEYS = ['price', 'loan', 'down', 'rent', 'ratePct', 'years', 'corpus', 'expenses', 'age', 'amount', 'sip'];
/** The last calculation as the browser sends it back: its kind and its figures, each a number in range. */
function cleanLast(l) {
  if (!l || typeof l !== 'object' || !LAST_KINDS.includes(l.intent)) return null;
  const n = (v, hi = 1e11) => (v != null && v !== '' && Number.isFinite(+v) && +v >= 0 && +v <= hi ? +v : null);
  const out = { intent: l.intent };
  if (l.intent === 'tool') {
    if (!TOOLS[l.tool]) return null;
    out.tool = l.tool;
    const f = {}, fs = (l.figures && typeof l.figures === 'object') ? l.figures : {};
    for (const k of FIG_KEYS) if (n(fs[k]) != null) f[k] = n(fs[k]);
    f.salary = {};
    if (fs.salary && typeof fs.salary === 'object') for (const k of ['monthly', 'annual']) if (n(fs.salary[k]) != null) f.salary[k] = n(fs.salary[k]);
    out.figures = f;
  } else {
    for (const k of ['gain', 'salary', 'income', 'receipts', 'expenses', 'cashPct', 'interest', 'rent', 'basic', 'hra_received', 'ctc']) if (n(l[k]) != null) out[k] = n(l[k]);
    if (typeof l.city === 'string' && /^[a-z]{3,12}$/.test(l.city)) out.city = l.city;
    if (['long', 'short'].includes(l.term)) out.term = l.term;
    if (['new', 'old'].includes(l.regime)) out.regime = l.regime;
    if (['profession', 'business'].includes(l.kind)) out.kind = l.kind;
    if (['listed', 'unlisted', 'unknown'].includes(l.profession)) out.profession = l.profession;
  }
  return out;
}
// the figure a bare "60 lakh" changes, for each calculation
const PRIMARY = { emi: 'loan', home: 'price', car: 'price', retirement: 'corpus', 'idle-money': 'corpus', sip: 'sip', goal: 'amount' };

/** Whether a question continues the last calculation: it changes a figure, and does not start something else. */
function continuesLast(reading, q, last) {
  const s = q.toLowerCase(), words = s.split(/\s+/).filter(Boolean).length;
  // "and …", "what if …": said as a change to what came before
  const marked = /^(and|what if|what about|if|but|instead|make it|now|then|with)\b/.test(s.trim());
  const short = words <= 4;
  if (['topic', 'refuse', 'scope', 'explain', 'ctc_for_inhand'].includes(reading.intent)) return false;
  // on HRA, the CTC or the Basic said next ("it's my CTC, 56 lakh") belongs to it
  const CITY = /\b(delhi|mumbai|bombay|kolkata|chennai|bengaluru|bangalore|hyderabad|pune|ahmedabad|noida|gurgaon|gurugram|metro)\b/;
  if (last.intent === 'hra') {
    // a question of its own (in-hand, which regime, a hike) starts over, unless it names the HRA's figures
    const ownQuestion = /in.?hand|take.?home|how much tax|which regime|\bhike\b|increment/.test(s) && !/\bhra\b|\brent\b|\bbasic\b/.test(s);
    if (!ownQuestion && ((amountsIn(q).length && /ctc|package|lpa|salary|basic|rent|hra/.test(s)) || CITY.test(s))) return true;
  }

  if (reading.intent === 'define' && !short) return false;
  // a different calculator named outright starts over; "what if expenses are 1.2 lakh" after a retirement question does not
  if (reading.intent === 'tool' && reading.tool !== last.tool && !(marked && ['budget', 'goal', 'idle-money'].includes(reading.tool))) return false;
  // a salary said as a change to a loan, a flat or a car ("and if salary is 2.5 lakh") is that calculation's
  if (reading.intent === 'salary' && /salary|ctc|\blpa\b|package|in.?hand|take.?home/.test(s) && !(marked && last.intent === 'tool' && ['home', 'car', 'emi'].includes(last.tool))) return false;
  if (['gains', 'taxable', 'business', 'houseprop', 'hra'].includes(reading.intent) && reading.intent !== last.intent) return false;
  // what counts as a change depends on the calculation: the regime only where it is part of it
  const words2 = { hra: /\b(delhi|mumbai|kolkata|chennai|bengaluru|bangalore|hyderabad|pune|ahmedabad|metro)\b/, gains: /short.?term|long.?term/, taxable: /\bold\b|\bnew\b/, houseprop: /\bold\b|\bnew\b/, business: /\bcash\b|digital|upi/, tool: /diesel|petrol/ }[last.intent];
  const changes = amountsIn(q).length || percentsIn(q).length || /\d+\s*(years?|yrs?|months?)\b/.test(s) || (words2 && words2.test(s));
  return !!changes && (words <= 14 || marked || /what if|what about|and if|instead|make it|change|\bat \d/.test(s));
}
/** The last calculation, with what the question changes. */
function continueLast(last, q) {
  const s = q.toLowerCase(), amts = amountsIn(q);
  if (last.intent === 'tool') {
    const f = figuresIn(q), now = {};
    for (const k of FIG_KEYS) if (f[k] != null) now[k] = f[k];
    // a bare figure is the one this calculation turns on ("make it 60 lakh"); for retirement a monthly one is the spending
    if (now.amount != null && Object.keys(now).filter((k) => !['amount', 'ratePct', 'years', 'age'].includes(k)).length === 0 && PRIMARY[last.tool]) {
      const key = last.tool === 'retirement' && amts[0] && amts[0].monthly ? 'expenses' : PRIMARY[last.tool];
      now[key] = now.amount; if (key !== 'amount') delete now.amount;
    }
    if (now.loan != null && last.figures.down != null) delete last.figures.down;
    return { intent: 'tool', tool: last.tool, figures: { ...last.figures, ...now, salary: { ...(last.figures.salary || {}), ...(f.salary || {}) } }, follow: true };
  }
  const r = { ...last, follow: true };
  const term = /short.?term|less than (a|one|1) year/.test(s) ? 'short' : /long.?term|more than (a|one|1) year|over (a|one|1) year/.test(s) ? 'long' : null;
  if (last.intent === 'gains') { if (amts[0]) r.gain = amts[0].value; if (term) r.term = term; }
  if (last.intent === 'taxable') { if (amts[0]) r.income = amts[0].value; if (/\bold\b/.test(s)) r.regime = 'old'; else if (/\bnew\b/.test(s)) r.regime = 'new'; }
  if (last.intent === 'hra') {
    for (const a of amts) {
      const v = a.value;
      if (/\bctc\b|package|lpa|salary|gross/.test(s)) r.ctc = v;
      else if (/\bbasic\b/.test(s)) r.basic = v < 200000 && !/year|annual/.test(s) ? v * 12 : v;
      else if (/\brent\b/.test(s)) r.rent = v < 500000 && !/year|annual/.test(s) ? v * 12 : v;
      else if (/\bhra\b/.test(s)) r.hra_received = v < 200000 && !/year|annual/.test(s) ? v * 12 : v;
    }
    const c = (s.match(/\b(delhi|mumbai|kolkata|chennai|bengaluru|bangalore|hyderabad|pune|ahmedabad|noida|gurgaon|gurugram)\b/) || [])[1]; if (c) r.city = c;
  }
  if (last.intent === 'houseprop') {
    const f = amts[0];
    if (f) { if (/\brent/.test(s)) r.rent = f.value * (f.monthly || /month|pm\b/.test(s) ? 12 : 1); else if (/salary|ctc|lpa|income/.test(s)) r.salary = f.value; else r.interest = f.value; }
  }
  if (last.intent === 'business') {
    for (const a of amts) { if (/expense|cost/.test(s)) r.expenses = a.value; else r.receipts = a.value; }
    const cash = s.match(/(\d{1,3})\s*%\s*(in )?cash/); if (cash) r.cashPct = +cash[1]; else if (/(all|fully|entirely) (digital|upi|online)|no cash/.test(s)) r.cashPct = 0;
  }
  return r;
}

const FOLLOW = /regime|\bold\b|\bnew\b|hike|increment|raise|appraisal|\bnps\b|80ccd|\brent\b|\bhra\b|\btax|in.?hand|take.?home|month|lower|reduce|save|saving|\bcut\b|surcharge|relief|bonus|\bthat\b|\bit\b|what about|what if|and if|\bthen\b|instead/;

/**
 * A question with no salary of its own, asked after one that had ("what about the old regime?", "and with a
 * 20% hike?"), is about that salary. A question with its own figure, a term, or a calculator's topic is not.
 */
export function followUp(reading, question, context) {
  const ctx = cleanContext(context);
  if (!ctx || !reading) return reading;
  // on gratuity, a Basic or a length of service said next ("135000 basic and 8 years") is for it, with what was said before
  if (ctx.rule === 'gratuity' && (['clarify', 'other'].includes(reading.intent) || (reading.intent === 'topic' && reading.rule === 'gratuity'))) {
    const now = gratuityFigures(question), before = ctx.gratuity || {};
    if (now.basic != null || now.years != null || reading.rule === 'gratuity') {
      const figures = { ...before, ...Object.fromEntries(Object.entries(now).filter(([, v]) => v != null)) };
      if (now.years != null && now.months == null) delete figures.months;
      return { intent: 'topic', topic: 'rule', rule: 'gratuity', figures, follow: true };
    }
  }
  if (ctx.last && continuesLast(reading, String(question || ''), ctx.last)) return continueLast(ctx.last, String(question || ''));
  // a let-out house asked about mid-conversation: the salary already given is the one it is set against
  if (reading.intent === 'houseprop' && !reading.salary && ctx.ctc) return { ...reading, salary: ctx.ctc };
  if (KINDS.includes(reading.intent)) return reading;
  // "20 lakh" right after "how to save tax?" is asking for that, priced: the topic sets the focus
  if (reading.intent === 'salary' && reading.ctc) {
    const asked = { save_tax: 'lower', which_regime: 'regime', tax_free: 'tax', slabs: 'tax' }[ctx.topic];
    const plain = !has(/lower|reduce|save|saving|\bcut\b|surcharge|relief|hike|increment|raise|appraisal|regime|in.?hand|take.?home|month|\btax/, String(question || '').toLowerCase());
    return asked && plain ? { ...reading, focus: asked } : reading;
  }
  if (!ctx.ctc) return reading;
  // mid-conversation, saving tax and the regime are answered for that salary; the slabs and the rest are not
  if (reading.intent === 'topic' && !['save_tax', 'which_regime'].includes(reading.topic)) return reading;
  if (['define', 'ctc_for_inhand'].includes(reading.intent)) return reading;
  if (reading.intent === 'tool' && reading.tool !== 'nps') return reading;
  const s = String(question || '').toLowerCase();
  if (!FOLLOW.test(s)) return reading;
  const r = { intent: 'salary', ...ctx, follow: true };
  delete r.topic;
  const pcts = percentsIn(question);
  const nps = pcts.find((p) => /nps|80ccd/.test(p.near)); if (nps && nps.value <= 30) r.employer_nps_pct = nps.value;
  const hike = pcts.find((p) => /hike|increment|raise|appraisal/.test(p.near)); if (hike) r.hike_pct = hike.value;
  const rent = amountsIn(question).find((a) => /rent/.test(s) && a.value < 2000000); if (rent) r.rent_monthly = rent.value;
  r.focus = has(/lower|reduce|save|saving|\bcut\b|minimi[sz]e|options? left|bring down|avoid|\bnps\b|80ccd/, s) ? 'lower'
    : has(/\brelief\b/, s) ? 'relief'
    : has(/surcharge/, s) ? 'surcharge'
    : r.hike_pct || has(/hike|increment|raise|appraisal/, s) ? 'hike'
    : has(/regime|\bold\b|\bnew\b|\brent\b|\bhra\b/, s) ? 'regime'
    : has(/\btax/, s) && !has(/in.?hand|take.?home|month/, s) ? 'tax'
    : 'inhand';
  return r;
}

const termKeys = new WeakMap();
/** Every way a glossary term can be named: its full name, without the bracket, the bracket (an
 *  abbreviation), each half of "A / B", a section number ("87a", "80ccd(2)"), and its last word ("cess").
 *  A key two terms share names neither. */
function keysFor(glossary) {
  if (termKeys.has(glossary)) return termKeys.get(glossary);
  const norm = (x) => x.toLowerCase().replace(/section\s+/g, '').replace(/\s+/g, ' ').trim();
  const owners = new Map();
  for (const t of (glossary && glossary.terms) || []) {
    const full = norm(t.term), short = full.replace(/\s*\(.*?\)\s*/g, ' ').trim();
    const abbr = (t.term.match(/\(([^)]+)\)/) || [])[1];
    const keys = new Set([full, short, abbr && abbr.toLowerCase(), ...full.split(/\s*\/\s*/)]);
    for (const w of short.split(/[\s/]+/)) if (/\d/.test(w) && /[a-z]/.test(w) || /^\d{2,}[a-z]*\(?\d?\)?$/.test(w)) keys.add(w);
    const words = short.split(' ');
    const COMMON = /^(limit|income|deduction|allowance|rate|return|fund|account|tax|loan|interest|relief|value|scheme|regime|salary|period|year|amount|test|benefit|charges?|price|cost|gain|gains)$/;
    if (words.length >= 2 && words[words.length - 1].length >= 4 && !COMMON.test(words[words.length - 1])) keys.add(words[words.length - 1]);
    for (const k of keys) if (k && k.length >= 2) owners.set(k, owners.has(k) && owners.get(k) !== t.term ? null : t.term);
  }
  const keys = [...owners].filter(([, term]) => term).map(([k, term]) => ({ k, term, re: new RegExp(`(^|[^a-z0-9])${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`) }));
  termKeys.set(glossary, keys);
  return keys;
}
export function findTerm(s, glossary) {
  let best = null;
  for (const { k, term, re } of keysFor(glossary)) if (re.test(s) && (!best || k.length > best.k.length)) best = { k, term };
  return best ? best.term : null;
}

// ---------------------------------------------------------------- the model

export const MODEL_SCHEMA = `{"intent":"salary"|"ctc_for_inhand"|"hra"|"define"|"tool"|"topic"|"other",
 "basic":number|null, "hra_received":number|null, "city":string|null,
 "ctc":number|null, "monthly":number|null, "bonus":number|null, "bonus_on_top":boolean,
 "employer_nps_pct":number|null, "rent_monthly":number|null, "hike_pct":number|null,
 "focus":"inhand"|"tax"|"regime"|"lower"|"surcharge"|"relief"|"hike"|null, "term":string|null,
 "topic":"deduction_in_regime"|"save_tax"|"which_regime"|"tax_free"|"slabs"|"capital_gains"|null,
 "tool":"emi"|"sip"|"home"|"car"|"retirement"|"capital-gains"|"budget"|"idle-money"|"nps"|"offer"|"debt"|"goal"|null}`;

// Worked examples for the model, as question and reading. Taken only from the question bank's train split
// (tests/ask-bank.mjs; tests/ask.test.mjs checks it), so its test split and the fresh set stay unseen.
export const EXAMPLES = [
  ["Paying 40k rent in Mumbai with basic 15 lakh and HRA 7.5 lakh a year, how much is exempt?", {"intent": "hra", "rent_monthly": 40000, "basic": 1500000, "hra_received": 750000, "city": "Mumbai"}],
  ["rent 25000 a month and my basic is 60k a month, what HRA benefit do I get?", {"intent": "hra", "rent_monthly": 25000, "basic": 720000}],
  ["Should I buy the 3bhk I rent for 80 lakh with a 60 lakh home loan?", {"intent": "tool", "tool": "home"}],
  ["Can I afford a 15 to 17 lakh car with 1.83 lakh in hand?", {"intent": "tool", "tool": "car"}],
  ["35 with 4.6 crore net worth and 1.5 lakh monthly expenses, can I retire now?", {"intent": "tool", "tool": "retirement"}],
  ["3.5 crore sitting in my IDFC savings account, is that safe?", {"intent": "tool", "tool": "idle-money"}],
  ["Home loan of 22 lakh on a 73k salary, should I prepay or invest?", {"intent": "tool", "tool": "emi"}],
  ["Land bought for 2 crore is now 7 crore after 2 years. How much tax if I sell?", {"intent": "tool", "tool": "capital-gains"}],
  ["53 lakh CTC would I get marginal relief", {"intent": "salary", "ctc": 5300000, "focus": "relief"}],
  ["marginal tax rate at 75 lakh", {"intent": "salary", "ctc": 7500000, "focus": "tax"}],
  ["ctc 18 lakh in hand kitna", {"intent": "salary", "ctc": 1800000, "focus": "inhand"}],
  ["appraisal 8 percent on 22 LPA kitna badhega", {"intent": "salary", "ctc": 2200000, "hike_pct": 8, "focus": "hike"}],
  ["old regime better for 16 lakh with home loan?", {"intent": "salary", "ctc": 1600000, "focus": "regime"}],
  ["ctc needed for 1 lakh in hand", {"intent": "ctc_for_inhand", "monthly": 100000}],
  ["can i claim HRA in new regime", {"intent": "topic", "topic": "deduction_in_regime"}],
  ["Any legal ways to shave tax in the new regime?", {"intent": "topic", "topic": "save_tax"}],
  ["which regime should i pick", {"intent": "topic", "topic": "which_regime"}],
  ["FD of 1 lakh for 5 years at 7.9%, how is the premature closure penalty calculated?", {"intent": "other"}],
  ["Will Bangalore property prices fall after the layoffs?", {"intent": "other"}],
  ["best mutual fund 2026", {"intent": "other"}],
];

// ---------------------------------------------------------------- the examples the AI is shown, per question
const MODEL_INTENTS = ['salary', 'ctc_for_inhand', 'define', 'tool', 'topic', 'other', 'hra'];
// the kinds every example set shows at least once; HRA is shown when the question is like one, not always
const COVER = ['salary', 'ctc_for_inhand', 'define', 'tool', 'topic', 'other'];
const LABEL_KEYS = ['ctc', 'monthly', 'bonus', 'bonus_on_top', 'employer_nps_pct', 'rent_monthly', 'hike_pct', 'focus', 'term', 'tool', 'topic'];
/** A rules reading as the AI should give it (MODEL_SCHEMA fields only), or null for kinds the AI is not asked. */
export function modelLabel(r) {
  if (!r || !MODEL_INTENTS.includes(r.intent) || r.topic === 'rule') return null;
  if (r.intent === 'hra') return Object.fromEntries(Object.entries({ intent: 'hra', rent_monthly: r.rent ? Math.round(r.rent / 12) : null, basic: r.basic, hra_received: r.hra_received, ctc: r.ctc, city: r.city }).filter(([, v]) => v != null));
  const out = { intent: r.intent };
  for (const k of LABEL_KEYS) if (r[k] != null && r[k] !== false) out[k] = r[k];
  return out;
}
const STOP = new Set(['the', 'a', 'an', 'is', 'i', 'my', 'me', 'to', 'of', 'and', 'for', 'in', 'on', 'it', 'what', 'how', 'do', 'does', 'can', 'will', 'should', 'be', 'this', 'that', 'with', 'at', 'or', 'are', 'am', 'if', 'so', 'much', 'hai', 'ka', 'ki', 'ke', 'me', 'mein', 'h']);
/** A question's words for matching: figures become their kind ("<amt>", "<pct>"), small words drop. */
function tokens(q) {
  return String(q).toLowerCase().replace(/80\s*ccd\s*\(?(1b|1|2)\)?/g, '80ccd($1)')
    .replace(/(?:₹|rs\.?)?\s*\d[\d,.]*\s*(?:lpa)\b/g, ' <lpa> ')
    .replace(/(?:₹|rs\.?)?\s*\d[\d,.]*\s*(?:crores?|cr|lakhs?|lacs?|lac|l|k|thousand)\b/g, ' <amt> ')
    .replace(/\d[\d,.]*\s*%/g, ' <pct> ').replace(/\d[\d,.]*/g, ' <n> ')
    .split(/[^a-z0-9<>()]+/).filter((w) => w && !STOP.has(w));
}
const pools = new WeakMap();
/**
 * The k examples most like the question (word overlap, rare words counting more), from the pool in
 * data/ask-examples.json; the fixed EXAMPLES when no pool is given. Pure and deterministic.
 */
export function pickExamples(question, pool, k = 8) {
  const list = pool && Array.isArray(pool.examples) && pool.examples.length ? pool.examples : null;
  if (!list) return EXAMPLES;
  let idx = pools.get(pool);
  if (!idx) {
    const docs = list.map(([q]) => new Set(tokens(q)));
    const df = new Map(); for (const d of docs) for (const w of d) df.set(w, (df.get(w) || 0) + 1);
    idx = { docs, idf: (w) => Math.log((docs.length + 1) / ((df.get(w) || 0) + 0.5)) };
    pools.set(pool, idx);
  }
  const want = new Set(tokens(question));
  const scored = list.map((ex, i) => { let sc = 0; for (const w of want) if (idx.docs[i].has(w)) sc += idx.idf(w); return { ex, sc, i }; });
  scored.sort((a, b) => b.sc - a.sc || a.i - b.i);
  // the closest few that share a word, then the best of each kind of reading not yet shown, so the AI always
  // sees every kind it may answer with, and a question with no look-alike still gets a balanced set
  const picked = scored.filter((x) => x.sc > 0).slice(0, Math.max(1, k - COVER.length + 1));
  for (const kind of COVER) {
    if (picked.length >= k) break;
    if (picked.some((x) => x.ex[1].intent === kind)) continue;
    const best = scored.find((x) => x.ex[1].intent === kind); if (best) picked.push(best);
  }
  for (const x of scored) { if (picked.length >= k) break; if (!picked.includes(x)) picked.push(x); }
  return picked.slice(0, k).map((x) => x.ex);
}

export function extractionMessages(question, examples = EXAMPLES) {
  return [
    { role: 'system', content: `You read questions sent to an Indian salary and income-tax website and return JSON only, no other text. You never answer the question and never calculate tax.
Return exactly this shape:
${MODEL_SCHEMA}
Rules:
- All money in whole rupees. 1 lakh = 100000, 1 crore = 10000000. "25 LPA", "25L", "25 lakh" all mean 2500000 a year.
- intent "salary": the question gives a salary or CTC (yearly, or monthly times 12 into ctc) and asks about in-hand pay, tax, the regime, surcharge, a hike, or how to lower the tax. Put a bonus or variable pay in "bonus", and bonus_on_top true only if it is paid over and above the CTC.
- focus: "inhand" (take-home, monthly salary), "tax" (how much tax), "regime" (old or new), "lower" (how to save or reduce tax, options left), "surcharge" (does a surcharge apply, crossing 50 lakh), "relief" (marginal relief), "hike" (a raise).
- intent "hra": they ask how much HRA is exempt, or what the HRA benefit is, giving the rent they pay (rent_monthly, a month) and their Basic salary (basic, a year: a monthly Basic times 12), and if said the HRA they receive (hra_received, a year), their CTC (ctc) and city.
- intent "ctc_for_inhand": they say the monthly take-home they want and ask what CTC that needs; put it in "monthly".
- intent "topic": a general question with NO salary figure in it: whether one named deduction (HRA, 80C, 80D, home-loan interest, NPS, LTA) is allowed in the new or old regime (deduction_in_regime); how to save or reduce tax, what deductions are allowed in general (save_tax); old or new regime, which is better (which_regime); is income up to some limit tax free, the 87A rebate (tax_free); the tax slabs or rates (slabs); how capital gains are taxed (capital_gains).
- intent "define": they ask what a tax or finance term means; put the term in "term".
- intent "tool": loans/EMI, SIP, buying a home, a car, retirement, capital gains on selling, budgeting, idle money in a savings account, NPS, comparing job offers, clearing debt, saving for a goal.
- Otherwise intent "other". Use null for anything not stated. /no_think` },
    ...examples.flatMap(([q, r]) => [{ role: 'user', content: q }, { role: 'assistant', content: JSON.stringify(r) }]),
    { role: 'user', content: String(question).slice(0, 400) },
  ];
}

/** The request body for a Workers AI model: gpt-oss takes the Responses API shape, the rest take chat messages. */
export function modelInput(model, messages) {
  if (/gpt-oss/.test(model)) {
    const shots = messages.slice(1, -1).reduce((t, m) => t + (m.role === 'user' ? `\nQ: ${m.content}` : `\nA: ${m.content}`), '');
    return { instructions: messages[0].content + (shots ? `\nExamples:${shots}` : ''), input: messages[messages.length - 1].content, reasoning: { effort: 'low' }, temperature: 0, max_output_tokens: 600 };
  }
  const base = { messages, temperature: 0, max_tokens: 300 };
  // models that think before answering: off, the reading needs no reasoning and thinking takes seconds
  return /qwen|glm|gemma|deepseek/.test(model) ? { ...base, chat_template_kwargs: { enable_thinking: false } } : base;
}

/** The text a Workers AI model returned, whatever shape the reply comes in. */
export function replyText(r) {
  if (!r) return '';
  if (typeof r === 'string') return r;
  if (typeof r.response === 'string') return r.response;
  if (r.response && typeof r.response === 'object') return JSON.stringify(r.response);
  const c = r.choices && r.choices[0] && r.choices[0].message;
  if (c && typeof c.content === 'string') return c.content;
  if (Array.isArray(r.output)) for (const o of r.output) for (const p of o.content || []) if (typeof p.text === 'string' && o.type === 'message') return p.text;
  if (r.result) return replyText(r.result);
  return '';
}

const n = (v) => (v == null || v === '' || !Number.isFinite(+v) ? null : +v);
/**
 * The model's reading, kept only where it agrees with the question: a CTC or take-home must be a
 * figure actually written in it (or a monthly figure times 12), so a misread lakh or a made-up number
 * is dropped and the rules' reading is used instead.
 */
export function fromModel(text, question, glossary) {
  const body = String(text || '').replace(/<think>[\s\S]*?<\/think>/g, '');
  const at = body.indexOf('{'), end = body.lastIndexOf('}');
  if (at < 0 || end < at) return null;
  let j; try { j = JSON.parse(body.slice(at, end + 1)); } catch { return null; }
  const intent = ['salary', 'ctc_for_inhand', 'hra', 'define', 'tool', 'topic', 'other'].includes(j.intent) ? j.intent : null;
  if (!intent) return null;
  if (readQuestion(question, glossary).topic === 'rule') return { ...readQuestion(question, glossary), via: 'rules' };
  // a gain, a taxable income, business receipts, HRA or a refusal is the rules' to decide; a question they could
  // only ask back about is the AI's to read
  if (FIRM_KINDS.includes(readQuestion(question, glossary).intent)) return { ...readQuestion(question, glossary), via: 'rules' };
  const amounts = amountsIn(question);
  const rules = () => ({ ...readQuestion(question, glossary), via: 'rules' });
  const ruled = readQuestion(question, glossary);
  // the model found nothing it knows, where the rules found something specific: the rules' reading
  if ((intent === 'other' || (intent === 'tool' && !TOOLS[j.tool])) && ruled.intent !== 'other') return rules();
  // a general topic, unless the question has a salary in it (then the salary answer says more)
  if (intent === 'topic') {
    if (!TOPIC_IDS.includes(j.topic) || j.topic === 'rule' || ruled.intent === 'salary' || ruled.topic === 'rule') return rules();
    if (j.topic === 'deduction_in_regime') { const ded = deductionsAsked(question.toLowerCase()); return ded.length ? { intent, topic: j.topic, deductions: ded } : rules(); }
    return { intent, topic: j.topic };
  }
  const written = (v) => v != null && amounts.some((a) => Math.abs(a.value - v) <= Math.max(1, a.value * 0.005) || Math.abs(a.value * 12 - v) <= Math.max(1, a.value * 0.06));
  const out = { intent };
  if (intent === 'salary') {
    out.ctc = n(j.ctc);
    if (!written(out.ctc)) return { ...readQuestion(question, glossary), via: 'rules' };
    if (n(j.bonus) && written(n(j.bonus))) { out.bonus = n(j.bonus); out.bonus_on_top = !!j.bonus_on_top; }
    for (const k of ['employer_nps_pct', 'hike_pct']) if (n(j[k]) != null && n(j[k]) > 0 && n(j[k]) <= 100 && percentsIn(question).some((p) => p.value === n(j[k]))) out[k] = n(j[k]);
    if (n(j.rent_monthly) && written(n(j.rent_monthly))) out.rent_monthly = n(j.rent_monthly);
    out.focus = FOCUS.includes(j.focus) ? j.focus : 'inhand';
    // "how to lower it" and "a hike" are said in so many words; the rules catch those and the models
    // sometimes answer the plainer question (in-hand, the surcharge) instead
    if (ruled.intent === 'salary' && ['lower', 'hike'].includes(ruled.focus) && ['inhand', 'tax', 'surcharge'].includes(out.focus)) out.focus = ruled.focus;
  } else if (intent === 'hra') {
    // every figure must be in the question: the rent a month, the Basic and the HRA a year (or a month, times 12)
    for (const [k, v] of [['rent_monthly', n(j.rent_monthly)], ['basic', n(j.basic)], ['hra_received', n(j.hra_received)], ['ctc', n(j.ctc)]]) {
      if (v == null) continue;
      if (!written(v)) return rules();
      out[k] = v;
    }
    if (!out.rent_monthly && !out.basic) return rules();
    const r = { intent: 'hra', rent: out.rent_monthly ? out.rent_monthly * 12 : null, basic: out.basic || null, hra_received: out.hra_received || null, ctc: out.ctc || null };
    const c = String(j.city || '').toLowerCase().match(/[a-z]{3,12}/); if (c) r.city = c[0];
    return r;
  } else if (intent === 'ctc_for_inhand') {
    out.monthly = n(j.monthly);
    // ₹10 lakh a month in hand and up is a yearly package misread as a monthly wish
    if (!written(out.monthly) || out.monthly >= 1000000) return rules();
  } else if (intent === 'define') {
    out.term = findTerm(String(j.term || '').toLowerCase(), glossary) || findTerm(question.toLowerCase(), glossary);
    if (!out.term) return ruled.intent !== 'other' ? rules() : { intent: 'other' };
  } else if (intent === 'tool') {
    out.tool = TOOLS[j.tool] ? j.tool : null;
    if (!out.tool) return { intent: 'other' };   // the rules found nothing either (checked above)
  }
  return out;
}

// ---------------------------------------------------------------- the answer, from the engine

const link = (href, label) => ({ href, label });

// ---------------------------------------------------------------- the surcharge and its marginal relief, as a table
/** One CTC's tax in one regime, line by line, from the same quick engine as the answer. */
function taxLine(q, rates, regime, ctc) {
  const a = quickAnswer({ ...q, ctc }, rates), r = a.cmp[regime];
  return { ctc, taxable: r.income.slabIncome, slab: r.tax.slabTaxAfterRebate, sur: r.tax.surcharge || 0, relief: r.tax.surchargeRelief || 0, cess: r.tax.cess, total: r.tax.total, month: a.monthly[regime], rate: r.tax.scRate || 0 };
}
/** The largest CTC in [lo, hi] where ok() holds, to ₹1,000; ok(lo) holds and ok(hi) does not. */
function lastCtc(lo, hi, ok) { while (hi - lo > 1000) { const m = Math.round((lo + hi) / 2); if (ok(m)) lo = m; else hi = m; } return lo; }
/**
 * The CTC asked about next to the CTC where it changes: where marginal relief ends (or the surcharge starts,
 * below it), each worked out line by line in one regime. Returns the table and the two lines it rests on.
 */
export function surchargeTable(q, rates, regime) {
  const me = taxLine(q, rates, regime, q.ctc);
  const bands = rates.surcharge[regime === 'new' ? 'new_regime' : 'old_regime'];
  const past = bands.filter((b) => me.taxable > b.income_above);
  const T = past.length ? past[past.length - 1].income_above : bands[0].income_above;
  const at = (c) => taxLine(q, rates, regime, c);
  // whole thousands, on the right side of each line: the first CTC that pays a surcharge, the last that gets relief
  let start = Math.ceil((lastCtc(Math.round(T * 0.5), T * 3, (c) => at(c).taxable <= T) + 1) / 1000) * 1000;
  while (at(start).taxable <= T) start += 1000;
  const endRaw = at(start).relief > 0 ? lastCtc(start, Math.round(start * 1.4), (c) => at(c).relief > 0) : null;
  const end = endRaw == null ? null : Math.max(start, Math.floor(endRaw / 1000) * 1000);
  let cols;
  if (!me.sur) cols = [['Your CTC', me], ['Surcharge starts', at(start)]];
  else if (me.relief > 0) cols = [['Your CTC', me], ['Relief ends', at(end || start)]];
  else cols = [[end ? 'Relief ends' : 'Surcharge starts', at(end || start)], ['Your CTC', me]];
  const pct = Math.round(100 * (me.rate || (bands.find((b) => b.income_above === T) || {}).rate || 0.1));
  const money = (v) => inr(v), dash = (v) => (v > 0 ? inr(v) : '—');
  const rows = [
    ['CTC', ...cols.map(([, x]) => money(x.ctc))],
    ['Taxable income', ...cols.map(([, x]) => money(x.taxable))],
    ['Tax on the slabs', ...cols.map(([, x]) => money(x.slab))],
    [`Surcharge ${pct}%`, ...cols.map(([, x]) => dash(x.sur))],
    ['Marginal relief', ...cols.map(([, x]) => (x.relief > 0 ? `− ${inr(x.relief)}` : '—'))],
    ['Cess 4%', ...cols.map(([, x]) => money(x.cess))],
    ['Total tax', ...cols.map(([, x]) => money(x.total))],
    ['In hand a month', ...cols.map(([, x]) => money(x.month))],
  ];
  // the lower CTC to the higher one: what the extra CTC brings, and whether take-home falls (inside the relief band it can)
  const [a, b] = cols.map(([, x]) => x).sort((x, y) => x.ctc - y.ctc);
  const dCtc = b.ctc - a.ctc, dTax = b.total - a.total, dHand = Math.round((b.month - a.month) * 12);
  return { me, start: at(start), end: end ? at(end) : null, threshold: T, table: { caption: `${regime === 'new' ? 'New' : 'Old'} regime, FY 2026-27`, head: ['', ...cols.map(([h]) => h)], rows, strong: [6] },
    gap: dCtc > 0 ? (dHand < 0
      ? `**From ${words(a.ctc)} to ${words(b.ctc)} CTC, take-home falls:** ${words(dCtc)} more CTC means ${inr(dTax)} more tax, so ${inr(-dHand)} less in hand a year.`
      : `From ${words(a.ctc)} to ${words(b.ctc)} CTC: ${words(dCtc)} more CTC means ${inr(dTax)} more tax and ${inr(dHand)} more in hand a year (${Math.round((100 * dTax) / dCtc)}% of the extra goes in tax).`) : null };
}

export function answerFor(intent, { rates, glossary, deductions, capgains, rules, loanPolicy, car, idle }) {
  const i = intent || { intent: 'other' };
  // figures that cannot be right together (₹4 lakh rent a month on an ₹18 lakh salary): ask, with what was probably meant
  const wrong = checkInputs(i);
  if (wrong.length) return { kind: 'ask', text: `**One figure looks off.** ${wrong.map((w) => w.message).join(' ')}\nCorrect it in Your numbers below, or ask again.`, links: [] };
  if (KINDS.includes(i.intent)) { const k = answerKind(i, { rates }); if (k) return k; }
  if (i.intent === 'salary') {
    if (!(i.ctc >= 100000)) return { kind: 'ask', text: 'What is your annual CTC? For example: “18 lakh CTC, how much in hand?”', links: [] };
    const q = { ctc: i.ctc, variable: i.bonus || 0, onTop: !!i.bonus_on_top, employerNpsPct: i.employer_nps_pct || 0, rentMonthly: i.rent_monthly || 0,
      other80c: i.c80 || 0, healthSelf: i.health || 0, homeLoanInterest: i.home_interest || 0,
      letOutInterest: i.letout_interest || 0, letOutRent: (i.letout_rent || 0) * 12, ...(i.city ? { city: quickCity(i.city) } : {}) };
    const a = quickAnswer(q, rates);
    if (!a || a.error) return { kind: 'error', text: a && a.error ? a.error : 'I could not work that out. Try the calculator.', links: [link(`/?ctc=${i.ctc}`, 'Open the calculator')] };
    const r = a.better, o = r === 'new' ? 'old' : 'new';
    // what this answer assumes beyond the CTC, said in its first line (a follow-up changes one of these)
    const extras = [
      i.bonus ? `a ${words(i.bonus)} bonus ${i.bonus_on_top ? 'on top' : 'inside it'}` : null,
      i.rent_monthly ? `${inr(i.rent_monthly)} a month rent` : null,
      i.employer_nps_pct ? `corporate NPS at ${i.employer_nps_pct}% of Basic` : null,
      i.c80 ? `${words(i.c80)} of 80C` : null,
      i.home_interest ? `${words(i.home_interest)} home-loan interest` : null,
      i.health ? `${inr(i.health)} health insurance` : null,
    ].filter(Boolean);
    const joined = extras.length > 1 ? `${extras.slice(0, -1).join(', ')} and ${extras[extras.length - 1]}` : extras[0];
    const said = i.basis === 'gross' ? `a ${words(i.ctc)} gross salary` : i.basis === 'monthly' && i.said ? `${words(i.said)} a month (${words(i.ctc)} a year)` : `a ${words(i.ctc)} CTC`;
    const intro = `${i.follow ? 'Still on' : 'On'} ${said}${joined ? ` with ${joined}` : ''}`;
    const shortExtras = [i.rent_monthly ? `${inr(i.rent_monthly)} rent a month` : null, i.bonus ? `a ${words(i.bonus)} bonus ${i.bonus_on_top ? 'on top' : 'inside it'}` : null, i.employer_nps_pct ? `corporate NPS at ${i.employer_nps_pct}% of Basic` : null, i.letout_interest ? 'the let-out house' : null].filter(Boolean).join(' and ');
    // the old regime here counts only what the question gave: PF as 80C, and HRA when a rent was said
    const counted = ['your PF as 80C', i.c80 ? 'your other 80C' : null, i.rent_monthly ? 'HRA on the rent' : null, i.home_interest ? 'the home-loan interest' : null, i.health ? '80D' : null].filter(Boolean);
    const oldCounts = `the old regime counting ${counted.length > 1 ? `${counted.slice(0, -1).join(', ')} and ${counted[counted.length - 1]}` : 'only your PF as 80C'}`;
    const takeHome = `you take home about **${inr(a.monthly[r])} a month** in the ${r} regime${a.bonus.paid > 0 ? ', before the bonus' : ''}`;
    const p = taxPicture(a, rates);
    const f = i.focus || 'inhand';
    const lines = [];
    // the first line answers what was asked; the take-home comes first only when that is the question
    let closing = `${takeHome}.`;
    // corporate NPS named in the question: what it changes, against the same CTC without it
    let npsLine = null;
    if (i.employer_nps_pct) {
      const b = quickAnswer({ ...q, employerNpsPct: 0 }, rates);
      if (b && !b.error) {
        const saved = b.tax[r] - a.tax[r];
        if (saved > 0) npsLine = `Corporate NPS at ${i.employer_nps_pct}% of Basic takes ${inr(saved)} a year off the tax in the ${r} regime; the take-home falls because that money goes into NPS instead.`;
      }
    }
    const pctOf = (x) => `${Math.round(x * 100)}%`;
    let tableOut = null;   // the surcharge answer's line-by-line table, its notes and the old-regime button
    if (f === 'inhand' || f === 'tax' || f === 'regime') {
      // the short form: one line that answers, new and old side by side, and what the old regime counted
      closing = null;
      const lead = `${i.follow ? 'Still on' : 'On'} ${said}${shortExtras ? ` with ${shortExtras}` : ''}`;
      if (f === 'inhand') lines.push(`${lead}: **${inr(a.monthly[r])} a month in hand** in the ${r} regime${a.bonus.paid > 0 ? ', before the bonus' : ''}.`);
      else if (f === 'tax') lines.push(`${lead}: **income tax of ${inr(a.tax[r])} a year** in the ${r} regime${a.same ? '' : ', the cheaper one'}.`);
      else lines.push(a.same ? `${lead}: **both regimes cost the same.**` : `${lead}: **the ${r} regime is cheaper by ${inr(a.saves)} a year.**`);
      const notes = [countedLine(a, i)].filter(Boolean);
      if (f === 'regime' && r === 'new' && a.needed && a.needed > a.claimed.total) notes.push(`The old regime would need ${words(a.needed - a.claimed.total)} more in deductions to win.`);
      if (npsLine) notes.push(npsLine);
      tableOut = { table: regimeTable(a), notes, key: f === 'inhand' ? `${inr(a.monthly[r])} a month in hand` : f === 'tax' ? `tax ${inr(a.tax[r])} a year` : verdict(a) };
    } else if (f === 'hike') {
      const pct = i.hike_pct || 10;
      const h = quickAnswer({ ...q, ctc: Math.round(i.ctc * (1 + pct / 100)) }, rates);
      const gain = h.inHand[h.better] - a.inHand[r];
      lines.push(`A ${pct}% hike on ${words(i.ctc)} (to ${words(Math.round(i.ctc * (1 + pct / 100)))}) adds about **${inr(gain / 12)} a month** in hand, ${inr(gain)} a year: ${(100 * gain / a.inHand[r]).toFixed(1)}% more after tax.`);
      closing = `Today ${takeHome}.`;
    } else if ((f === 'surcharge' || f === 'relief') && i.view === 'old') {
      // the same comparison in the old regime, asked for from the new-regime answer
      const st = surchargeTable(q, rates, 'old');
      const m = st.me;
      lines.push(!m.sur ? `**In the old regime, no surcharge either** on ${words(i.ctc)}: taxable income is ${words(m.taxable)}.`
        : m.relief > 0 ? `**In the old regime, marginal relief applies too: ${inr(m.relief)} off the surcharge.**`
          : `**In the old regime, no relief at ${words(i.ctc)} either:** the full surcharge is ${inr(m.sur)} a year.`);
      lines.push(`It counts ${oldCounts.replace('the old regime counting ', '')}; add rent, 80C or home-loan interest in Your numbers to see what they change.`);
      return { kind: 'salary', text: lines.join('\n'), table: st.table, notes: st.gap ? [st.gap] : [], links: [] };
    } else if (f === 'surcharge' || f === 'relief') {
      const T = words(p.threshold || 5000000), tx = words(p.taxable), end = p.reliefEndsAt && words(p.reliefEndsAt.taxable);
      // the table: this CTC next to the one where it changes, line by line; the old regime on request
      const st = surchargeTable(q, rates, 'new');
      closing = null;   // the table carries the take-home
      tableOut = { table: st.table, notes: st.gap ? [st.gap] : [], actions: [{ label: 'Show the old regime too', reading: { ...i, view: 'old', focus: f } }] };
      if (!(p.surchargeGross > 0)) {
        lines.push(f === 'relief'
          ? `**No, and you do not need it.** ${intro}, taxable income is ${tx}, under ₹50 lakh, so there is no surcharge for marginal relief to reduce.`
          : `**No surcharge.** ${intro}, taxable income is ${tx}, under ₹50 lakh.`);
        if (p.toNext) lines.push(`${inr(p.toNext)} more taxable income and a ${pctOf(rates.surcharge.new_regime[0].rate)} surcharge starts.`);
      } else if (p.relief > 0) {
        lines.push(`**Yes, marginal relief applies.** ${intro}, taxable income is ${tx}, just over ${T}, so the ${pctOf(p.surchargeRate)} surcharge of ${inr(p.surchargeGross)} is cut by **${inr(p.relief)}** to ${inr(p.surcharge)}.`);
        lines.push(`It lasts until taxable income reaches ${end}; until then each extra ₹1 earned costs ₹1.04 in tax, because the relief gives back exactly the extra income and cess is charged on top.`);
      } else {
        lines.push(f === 'relief'
          ? `**No.** ${intro}, taxable income is ${tx}. Marginal relief only covers taxable income from ${T}${end ? ` to ${end}` : ' to a little above it'}, so you pay the full ${pctOf(p.surchargeRate)} surcharge: **${inr(p.surcharge)} a year**.`
          : `**Yes, a ${pctOf(p.surchargeRate)} surcharge applies: ${inr(p.surcharge)} a year.** ${intro}, taxable income is ${tx}, above ${T}.${end ? ` Marginal relief ended at ${end}, so none of it is cut.` : ''}`);
      }
      // the CTC, not only the taxable income, where it changes: what an offer letter shows
      if (st.end && st.me.sur > 0) lines.push(`That is a CTC of about **${words(st.end.ctc)}**${st.me.relief > 0 ? ': up to it, the relief keeps the surcharge from taking more than the extra income' : ''}.`);
      else if (!st.me.sur) lines.push(`The surcharge starts at a CTC of about **${words(st.start.ctc)}**.`);
    } else if (f === 'lower') {
      const L = p.tax > 0 ? Object.fromEntries(levers(q, a, rates, { carMonthly: 30000, reimbMonthly: 3000 }).map((x) => [x.id, x])) : {};
      const opts = [];
      if (L.nps && !L.nps.done && L.nps.saves > 0) opts.push(`**corporate NPS** at ${L.nps.maxPct}% of Basic: **${inr(L.nps.saves)} less tax** a year (${inr(L.nps.extra)} goes to NPS)`);
      if (L.car && L.car.saves > 0 && i.ctc >= 3000000) opts.push(`**a car leased through your employer** at ₹30,000 a month: ${inr(L.car.saves)} less`);
      if (L.reimb && L.reimb.saves > 0) opts.push(`**bills reimbursed** (phone, internet, travel; ₹3,000 a month): ${inr(L.reimb.saves)} less`);
      if (!(p.tax > 0)) lines.push(`${intro}, there is **no tax to lower**: it is nil in the ${r} regime.`);
      else if (opts.length) lines.push(`${intro}, what still lowers the tax, if your employer offers it: ${opts.join('; ')}.`);
      else lines.push(`${intro}, little is left to lower: ${L.nps && L.nps.done ? 'corporate NPS is already at the most that counts' : 'the usual options do not apply here'}.`);
      if (npsLine) lines.push(npsLine);
      if (r === 'new' && p.tax > 0) lines.push(`${NO_HELP.new.slice(0, 5).join(', ')} and the other old deductions do nothing in the new regime.`);
      if (p.tax > 0) lines.push(`Tax now is ${inr(p.tax)} a year${p.surcharge > 0 ? `, including a ${inr(p.surcharge)} surcharge` : ''}; each extra ₹1 lakh costs ${inr(p.next)} (${p.nextPct.toFixed(2)}%).`);
    }
    if (closing) lines.push(closing.charAt(0).toUpperCase() + closing.slice(1));
    // 80C said, but the PF already uses the limit: say so, rather than show a figure that did not move (the short
    // form says it in its counted line)
    if (i.c80 && a.claimed && a.room80c != null && !(tableOut && tableOut.key)) {
      if (a.room80c <= 0) lines.push(`Your PF (${inr(a.claimed.epf)} a year) already fills the ${words(LIMIT_80C)} 80C limit, so the ${words(i.c80)} of 80C lowers no tax.`);
      else if (i.c80 > a.room80c) lines.push(`Only ${inr(a.room80c)} of the 80C counts: your PF already uses ${inr(a.claimed.epf)} of the ${words(LIMIT_80C)} limit.`);
    }
    return { kind: 'salary', text: lines.join('\n'), ...(tableOut || {}), links: [link(`/?ctc=${i.ctc}`, 'See it line by line'), ...(f === 'lower' || f === 'surcharge' || f === 'relief' ? [link(`/?ctc=${i.ctc}`, 'Try “Lower my tax” on the card')] : [])].slice(0, 1) };
  }
  if (i.intent === 'ctc_for_inhand') {
    if (!(i.monthly >= 10000)) return { kind: 'ask', text: 'How much do you want in hand each month? For example: “I want ₹1.5 lakh a month in hand, what CTC should I ask for?”', links: [] };
    const need = ctcForInHand(i.monthly, {}, rates);
    if (!need) return { kind: 'error', text: 'No CTC up to ₹100 crore reaches that take-home.', links: [] };
    const b = need.best, o = b === 'new' ? 'old' : 'new';
    return { kind: 'reverse', text: [`For **${inr(i.monthly)} a month** in hand, ask for a CTC of about **${words(need[b].ctc)}** (${inr(need[b].ctc)}) in the ${b} regime.`, need[o] && need[o].ctc !== need[b].ctc ? `In the ${o} regime you would need ${words(need[o].ctc)}.` : null, 'That assumes Basic at 50% of the CTC, employer PF on top, no bonus.'].filter(Boolean).join('\n'), links: [link(`/?want=${i.monthly}`, 'Adjust it on the card')] };
  }
  if (i.intent === 'topic') {
    const worked = i.rule === 'gratuity' && i.figures ? gratuityLines(i.figures) : null;
    const t = answerTopic(i.topic, { rates, deductions, capgains, rules, rule: i.rule, asked: i.deductions || [], worked });
    // a follow-up on the same rule ("and for 12 years?"): the figure, without the sources the first answer gave
    if (t && i.follow && i.rule) { t.text = t.text.split('\n').filter((l) => !l.startsWith('**Source:**') && !l.startsWith('_')).join('\n') + '\n_Sources as in the first answer above._'; t.links = []; }
    // HRA in one of the four cities the FY 2026-27 metro list would add: what the site counts today
    if (t && i.topic === 'deduction_in_regime' && /bengaluru|bangalore|hyderabad|pune|ahmedabad/.test(i.city || '') && (i.deductions && i.deductions.length ? i.deductions : ['HRA']).includes('HRA')) {
      const name = i.city === 'bangalore' ? 'Bengaluru' : i.city[0].toUpperCase() + i.city.slice(1);
      t.text += `\nFor ${name}, the site counts **40% of Basic** for now: the list that adds Bengaluru, Hyderabad, Pune and Ahmedabad to the 50% metros from FY 2026-27 is switched off until the notified Rules confirm it.`;
    }
    if (t) return t;
  }
  if (i.intent === 'define') {
    const t = ((glossary && glossary.terms) || []).find((x) => x.term === i.term);
    if (t) return { kind: 'define', text: `**${t.term}**: ${t.def}`, links: [] };
  }
  if (i.intent === 'tool' && TOOLS[i.tool]) {
    // with the figures in the question, the number itself; without them, where to work it out
    const c = i.figures ? computeTool(i.tool, i.figures, { rates, loanPolicy, car, idle }) : null;
    if (c) return c;
    const [href, label, what] = TOOLS[i.tool];
    // the calculators "Your numbers" can work out here: ask for the figures there instead of only pointing away
    const fill = ['emi', 'home', 'car', 'retirement', 'sip', 'goal', 'idle-money'].includes(i.tool);
    return { kind: 'tool', text: fill ? `I can work this out here: fill in your numbers below and press Recalculate.\nIt uses ${label}: ${what}.` : `That is a question for ${label}: ${what}.`, links: [link(href, `Open ${label}`)] };
  }
  return { kind: 'other', text: 'I can’t answer that one reliably yet: I only answer what I can work out exactly.\nI can do: your in-hand pay from a CTC, the tax in both regimes and which is cheaper, how to save tax, what still lowers it at your salary, a hike, the CTC to ask for, capital gains rates, and what a tax term means.\nTry: “How to save tax in the new regime?” or “25 LPA, how much in hand?”', links: [link('/calculators', 'Or pick a tool')] };
}

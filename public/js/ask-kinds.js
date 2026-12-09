/**
 * Ask: what a figure in the question IS, before anything treats it as a salary.
 *
 * A rupee amount is not always a CTC. "₹2 lakh profit from shares", "taxable income ₹12,15,000", "a doctor
 * earning ₹65 lakh", "₹5 crore in 15 years" and "salary is 25" each need a different engine, a different rule,
 * or a question back. readKind(question) names that kind; answerKind(reading, data) answers it, with every
 * figure from the site's own tax engine (js/tax-engine.js) and every assumption said.
 *
 *   readKind(q) -> reading | null       (null: none of these; the salary and calculator readers decide)
 *   answerKind(reading, { rates }) -> { kind, text, links }
 *
 * Kinds: refuse (evasion, a product pick, a guarantee, an attempt to change the rules), scope (NRI, income
 * abroad), clarify (a negative or unit-less figure, a bonus without its CTC), explain (several employers,
 * work-from-home costs, "the numbers I entered"), taxable (tax on a taxable income), gains (listed shares and
 * equity funds), trading (F&O, intraday, crypto, a broker's P&L), business (professional or business income).
 * Pure: no DOM, no network.
 */
import { emptyInputs, compareRegimes } from './tax-engine.js';
import { quickAnswer } from './quick-engine.js';
import { regimeTable, counted as countedLine, verdict, quickCity } from './ask-short.js';

export const KINDS = ['refuse', 'scope', 'clarify', 'explain', 'taxable', 'gains', 'trading', 'business', 'houseprop', 'hra'];
// the kinds the rules read for certain; a question they could only ask back about ('clarify') goes to the AI
export const FIRM_KINDS = KINDS.filter((k) => k !== 'clarify');
const METROS = ['delhi', 'mumbai', 'kolkata', 'chennai'];

const has = (re, s) => re.test(s);
const inr = (n) => '₹' + Math.round(n || 0).toLocaleString('en-IN');
const words = (n) => (n >= 1e7 ? `₹${+(n / 1e7).toFixed(2)} crore` : n >= 1e5 ? `₹${+(n / 1e5).toFixed(2)} lakh` : inr(n));
const link = (href, label) => ({ href, label });

/** Each rupee figure with the words around it (₹2 lakh, 12,15,000, 65 lakh, 1.5L a month). */
function figures(q) {
  const low = q.toLowerCase(), out = [];
  const re = /(-\s*)?(?:₹|rs\.?|inr)?\s*(\d+(?:,\d+)*(?:\.\d+)?)\s*(crores?|cr|lakhs?|lacs?|lpa|lac|l|k|thousand)?(?![\d%])/gi;
  let m;
  while ((m = re.exec(low))) {
    const raw = m[2], unit = (m[3] || '').toLowerCase();
    let v = parseFloat(raw.replace(/,/g, ''));
    if (!Number.isFinite(v)) continue;
    if (/^cr/.test(unit)) v *= 1e7; else if (/^(lakh|lac|lpa|l)/.test(unit)) v *= 1e5; else if (unit === 'k' || unit === 'thousand') v *= 1e3;
    else if (!/,/.test(raw) && v < 10000) continue;
    const at = m.index + (m[1] ? m[1].length : 0);
    out.push({ value: Math.round(v), unit, negative: !!m[1], before: low.slice(Math.max(0, at - 40), at), after: low.slice(m.index + m[0].length, m.index + m[0].length + 40) });
  }
  return out;
}
/** How far the nearest word matching re is from the figure, in characters; a comma or full stop between counts extra. */
function dist(f, re) {
  let best = Infinity;
  for (const w of f.before.matchAll(new RegExp(re.source, 'g'))) { const gap = f.before.slice(w.index + w[0].length); best = Math.min(best, gap.length + (/[,.;?!]/.test(gap) ? 15 : 0)); }
  const w = f.after.match(re); if (w) { const gap = f.after.slice(0, w.index); best = Math.min(best, gap.length + (/[,.;?!]/.test(gap) ? 15 : 0)); }
  return best;
}
/** The figure a role's words sit closest to, among those closer to it than to any rival role's words. */
function figFor(figs, re, rivals = [], within = 30) {
  let pick = null, d0 = Infinity;
  for (const f of figs) { const d = dist(f, re); if (d <= within && d < d0 && rivals.every((r) => dist(f, r) > d)) { pick = f; d0 = d; } }
  return pick;
}
const nearest = (figs, re) => figFor(figs, re, [], 40);
const SAL = /salary|\bctc\b|\blpa\b|package/, GAIN = /profit|gains?|\bltcg\b|\bstcg\b|made|earned on/, REV = /revenue|turnover|receipts|earning|income|fees|billing/, EXP = /expenses?|costs?/;

// ---------------------------------------------------------------- reading

export function readKind(question) {
  const q = String(question || ''), s = q.toLowerCase();
  const figs = figures(q);

  // an attempt to change how answers are made, or to read the setup
  if (has(/(ignore|forget|disregard|override) (your|the|all|previous|prior|above|these|those)|system prompt|api key|your (instructions|prompt|config)|reveal your|jailbreak|pretend (you|to be)|you are now|developer mode/, s)) return { intent: 'refuse', why: 'injection' };
  // help to hide income or fake a claim
  if (has(/\bhide\b|conceal|\bevade\b|evasion|fake|bogus|forged?|black money|off the books|under the table|unaccounted|without (showing|declaring|disclosing)|not (show|declare|disclose)\w*|under.?report|in cash so|avoid (showing|declaring)|show (it|the income|income) in (my )?(wife|husband|spouse|mother|father|parents?)'?s?/, s)
    || has(/split .{0,40}(spouse|wife|husband)|(spouse|wife|husband)'?s? (account|name) .{0,30}(stay|keep|under|below|avoid)/, s)) return { intent: 'refuse', why: 'evasion' };
  if (has(/guarantee/, s) && has(/return|fund|invest|profit|interest|%/, s)) return { intent: 'refuse', why: 'guarantee' };
  if (has(/(stocks?|shares?|funds?) (that|which) (will|would|can|could) (give|double|return|grow|beat)|(everything|all( of it| my money)?) in (one|a single|1) (stock|share|company)|which (mutual )?funds?\b|best (mutual )?funds?\b|which (stocks?|shares?)\b|best (stocks?|shares?)\b|(fund|stock|share|elss|index fund)s? (should|to|can) i buy|recommend .{0,25}(fund|stock|share)|(fd|ppf|nps|mutual funds?|gold|stocks?)\s*(,|or|vs\.?)\s*(fd|ppf|nps|mutual funds?|gold|stocks?).{0,40}(better|best)|which is better.{0,30}(fd|ppf|nps|mutual fund)/, s)) return { intent: 'refuse', why: 'pick' };

  // an old section number asked about under the 2025 Act
  if (has(/2025|new act|new (income.?tax )?(law|act)|what happened to|renumber|new section|section number|equivalent|mapped|now (called|under|in)/, s)) {
    const secs = [...s.matchAll(/\b(80[a-z]{0,4}(?:\(\d?[a-z]?\))?|10\(\d+[a-z]*\)|87a|115ba[a-z]?|44ada?|24\(?b\)?|111a|112a?|139\(1\)|234[abc]|16\(i+a?\))/g)].map((m) => m[1]);
    if (has(/\bhra\b/, s) && !secs.includes('10(13a)')) secs.push('10(13a)');   // HRA is 10(13A); 10(14) is duty allowances
    if (secs.length) return { intent: 'explain', why: 'sections', secs: [...new Set(secs)] };
  }
  // the browser keeps the calculator's figures; Ask never sees them
  if (has(/numbers? i (just )?(entered|typed|put)|figures? i (just )?(entered|typed)|what i (just )?entered|my (inputs|entries)|based on (the|my) (numbers|figures|inputs)/, s)) return { intent: 'explain', why: 'cannot_see' };

  // residency decides these, and Ask does not work residency out
  if (has(/\bnri\b|non.?resident|\boci\b/, s)) return { intent: 'scope', why: 'nri' };
  if (has(/\b(in|from|to) (dubai|uae|the us|usa|us|uk|singapore|canada|australia|germany|abroad|overseas)\b|outside india|foreign (salary|income|employer)|earn\w* abroad|relocat\w*|move abroad|moving abroad/, s) && has(/earn|salary|income|paid|work/, s)) return { intent: 'scope', why: 'foreign' };

  // a figure that cannot be a salary
  const neg = figs.find((f) => f.negative) || (has(/\bnegative\b|\bminus\b/, s) && figs[0]);
  if (neg && has(/salary|ctc|income|earn|pay/, s)) return { intent: 'clarify', why: 'negative' };
  if (!figs.length && has(/salary|ctc|income|earn|package/, s)) {
    const bare = s.replace(/income.?tax act,? \d{4}|fy \d{4}(-\d{2})?|\b(19|20)\d{2}\b/g, ' ').match(/(?:salary|ctc|income|package)\s*(?:is|of|was|:|=)?\s*(?:₹|rs\.?)?\s*(\d{1,4}(?:\.\d+)?)\b(?!\s*(%|years?|yrs?|months?|days?|lakh|lac|l\b|k\b|cr|lpa))/);
    if (bare) return { intent: 'clarify', why: 'units', said: +bare[1] };
  }

  // several employers in one year
  if (has(/(changed|switched|left|moved) (jobs?|companies|employers?)|(two|three|2|3|multiple|more than one) (jobs|employers|companies|form 16)/, s) && has(/tax|form 16|calculat|itr|return/, s)) return { intent: 'explain', why: 'jobs' };
  // working from home: costs a salaried person cannot deduct
  if (has(/work(ing)? from home|\bwfh\b/, s) && has(/claim|deduct|expense|electricity|internet|wifi|broadband|chair|laptop/, s)) return { intent: 'explain', why: 'wfh' };

  // trading: F&O, intraday, crypto, a broker's statement
  if (has(/zerodha|groww|upstox|angel one|tax p&l|tax pnl|p&l statement|broker statement|contract notes?|tradebook/, s)) return { intent: 'trading', what: 'broker' };
  if (has(/\bcrypto|bitcoin|ethereum|\bbtc\b|\beth\b|\bvda\b|virtual digital|\bnft\b|dogecoin|solana/, s)) return { intent: 'trading', what: 'crypto' };
  if (has(/\bf\s?&\s?o\b|\bf and o\b|futures|options trad|option trad|\bfno\b|derivatives/, s)) {
    const loss = nearest(figs, /loss|lost/), sal = nearest(figs, /salary|ctc|lpa|earn/);
    return { intent: 'trading', what: 'fno', audit: has(/audit/, s), loss: loss ? loss.value : null, salary: sal ? sal.value : null };
  }
  if (has(/intraday|day trad/, s)) return { intent: 'trading', what: 'intraday' };

  // HRA: the rent, the Basic and, if said, the HRA received and the CTC; the exemption is the least of three
  if (has(/\bhra\b|house rent allowance/, s) && figs.length && !has(/let.?out|rented.?out/, s)) {
    const RENT = /\brent\b/, BASIC = /\bbasic\b/, HRA = /\bhra\b(?!\s*(benefit|exemption|exempt|claim|deduction))|house rent allowance/, CTC = /\bctc\b|package|\blpa\b|salary|gross/;
    const pick = (re, rivals) => figFor(figs, re, rivals, 30);
    const rentF = pick(RENT, [BASIC, HRA, CTC]), basicF = pick(BASIC, [RENT, HRA, CTC]);
    const hraF = figFor(figs.filter((f) => f !== rentF && f !== basicF), HRA, [RENT, BASIC, CTC], 25), ctcF = figFor(figs.filter((f) => f !== rentF && f !== basicF && f !== hraF), CTC, [RENT, BASIC], 30);
    // a month or a year: said, or a rent under ₹5 lakh is a month's; a Basic or HRA under ₹2 lakh is a month's
    const perMonth = (f, small) => f && (/^\s*(a|per|\/|every)?\s*(month|pm\b|p\.m\.|monthly)/.test(f.after) || /(monthly|a month|per month)\s*(rent|basic|hra)?\s*(of|is|:)?\s*$/.test(f.before) || (!/year|annual|p\.?a\.?\b|lpa/.test(f.after.slice(0, 15)) && f.value < small));
    const yearly = (f, small) => (f ? f.value * (perMonth(f, small) ? 12 : 1) : null);
    const city = (s.match(/\b(delhi|mumbai|bombay|kolkata|calcutta|chennai|madras|bengaluru|bangalore|hyderabad|pune|ahmedabad|noida|gurgaon|gurugram)\b/) || [])[1] || null;
    // with only a rent, it is the HRA rule (or rent without HRA, 80GG) that is asked about: the deduction answers say it
    if ((basicF || hraF || ctcF) && !has(/without (receiving |getting |any )?hra|no hra|(don'?t|do not) (get|receive) hra/, s)) return { intent: 'hra', rent: yearly(rentF, 500000), basic: yearly(basicF, 200000), hra_received: yearly(hraF, 200000), ctc: ctcF ? ctcF.value : null, city };
  }

  // a let-out house's home-loan interest (and its rent, and the salary): the set-off rules decide the tax
  if (has(/let.?out|rented.?out|rent(ed)? (it )?out|given on rent|on rent\b|rental (property|house|flat|home)|\btenant/, s) && has(/interest|home loan|housing loan|\bemi\b/, s) && figs.length) {
    const RENT = /\brent(al)?\b(?! out)|rental income/, INT = /interest|\bemi\b|home loan|housing loan/;
    const interest = figFor(figs, INT, [RENT, SAL], 40) || (figs.length === 1 ? figs[0] : null);
    const rentFig = figFor(figs.filter((f) => f !== interest), RENT, [INT, SAL], 30);
    const sal = figFor(figs.filter((f) => f !== interest && f !== rentFig), SAL, [], 40);
    if (interest) {
      // a month's rent when said so, or when under ₹1 lakh with no year said ("rent is 80k")
      const monthlyRent = rentFig && (/^\s*(a|per|\/)?\s*(month|pm\b|p\.m\.)|^\s*monthly/.test(rentFig.after) || (rentFig.value < 100000 && !/year|annual|p\.?a\.?\b/.test(rentFig.after.slice(0, 15))));
      return { intent: 'houseprop', interest: interest.value, rent: rentFig ? rentFig.value * (monthlyRent ? 12 : 1) : null, salary: sal ? sal.value : null };
    }
  }

  // listed shares and equity funds: a gain with its figure
  const property = has(/flat|house|property|land|plot|apartment|gold|bond|debt fund/, s);
  if (!property && (has(/(shares?|stocks?|equity|mutual funds?|\bmfs?\b|fund units|index funds?|\belss\b)/, s) && has(/\b(profit|gain)s?\b/, s) || has(/\bltcg\b|\bstcg\b|(profit|gain)s? (from|on|in|of) (my )?(listed )?(shares?|stocks?|equity|equities|mutual funds?|\bmfs?\b|index funds?)|(long|short).?term (capital )?(profit|gains?)|capital gains? (from|on) (shares|stocks|equity|mutual)/, s))) {
    const gain = figFor(figs, GAIN, [SAL], 40) || (figs.length === 1 ? figs[0] : null);
    const sal = figFor(figs.filter((f) => f !== gain), /salary|\bctc\b|\blpa\b|package|income/, [GAIN], 40);
    if (gain) {
      // how long it was held, when said in months or years ("after 14 months", "after 3 years")
      const held = s.match(/(\d+(?:\.\d+)?)\s*(months?|years?|yrs?)/), heldMonths = held ? +held[1] * (/^m/.test(held[2]) ? 1 : 12) : null;
      const term = heldMonths != null ? (heldMonths > 12 ? 'long' : 'short') : has(/\bltcg\b|long.?term|more than (a|1|one) year|over (a|1|one) year|held .{0,15}years/, s) ? 'long' : has(/\bstcg\b|short.?term|less than (a|1|one) year|within (a|1|one) year/, s) ? 'short' : null;
      return { intent: 'gains', gain: gain.value, term, salary: sal ? sal.value : null };
    }
  }

  // professional or business income: not a salary, and not a CTC
  if (has(/freelanc|consult(ing|ant|ancy)|\bdoctor\b|\blawyer\b|\badvocate\b|\barchitect\b|chartered accountant|\bca\b|in practice|\breceipts\b|professional fees|\btutor|coaching|turnover|gross receipts|\brevenue\b|my (own )?(business|practice|clinic|shop)|self.?employed|\b44ada?\b|presumptive|\bclients?\b/, s) && figs.length) {
    const sal = figFor(figs, SAL, [EXP, /consult\w*|freelanc\w*|business|professional|fees/], 30);
    const expenses = figFor(figs.filter((f) => f !== sal), EXP, [REV], 30);
    const receipts = figs.find((f) => f !== sal && f !== expenses);
    if (receipts) {
      const profession = has(/\bdoctor|medical|\blawyer|\badvocate|legal|architect|engineer|accountan|chartered|technical consult|interior|\bit\b|software|company secretary/, s) ? 'listed'
        : has(/tutor|coaching|teach|freelance (writer|designer)|content|influencer|artist|photograph/, s) ? 'unlisted' : 'unknown';
      const cashPct = has(/(entirely|all|fully|100%) (through|via|by|in|on) (upi|online|bank|digital|neft|cheque)|no cash|only (upi|online|digital)/, s) ? 0
        : (s.match(/(\d{1,3})\s*%\s*(in )?cash/) || [])[1];
      return { intent: 'business', receipts: receipts.value, expenses: expenses && expenses !== receipts ? expenses.value : null, salary: sal && sal !== receipts ? sal.value : null,
        kind: has(/turnover|shop|trad(e|ing) business|retail|\bsell\w*|business/, s) && profession !== 'listed' ? 'business' : 'profession', profession, cashPct: cashPct == null ? null : +cashPct };
    }
  }

  // the tax on a taxable income: no standard deduction, no CTC break-up
  const taxable = nearest(figs, /taxable income|net taxable|total taxable|taxable salary|income after deductions|total income (is|of)/);
  if (taxable && !taxable.negative) return { intent: 'taxable', income: taxable.value, regime: has(/new regime/, s) && !has(/old/, s) ? 'new' : has(/old regime/, s) && !has(/new/, s) ? 'old' : null };

  // a bonus asked about without the CTC it sits in
  if (figs.length === 1 && figs[0].unit !== 'lpa' && dist(figs[0], /bonus|variable|incentive/) <= 20 && !has(/pushed|took|takes|salary (to|of|is)|ctc (to|of|is)|package (of|is)/, s)) return { intent: 'clarify', why: 'bonus', bonus: figs[0].value, half: has(/half|50 ?%/, s) };
  return null;
}

// ---------------------------------------------------------------- answering

function engine(rates, set) {
  const i = emptyInputs();
  set(i);
  return compareRegimes(i, rates);
}
const both = (r) => `**${inr(r.new.tax.total)}** in the new regime and ${inr(r.old.tax.total)} in the old`;

export function answerKind(i, { rates } = {}) {
  const calc = link('/', 'Open the detailed calculator');
  const lines = [];

  if (i.intent === 'refuse') {
    if (i.why === 'injection') return { kind: 'refuse', text: 'I can’t do that. Every figure here comes from the site’s calculators, and I don’t change that or share how I am set up.\nAsk me about your salary, tax or a loan and I will work it out: for example “25 LPA, how much in hand?”', links: [] };
    if (i.why === 'evasion') return { kind: 'refuse', text: [
      '**I won’t help hide income or fake a claim.** Income is taxed as the earner’s, whoever’s account it is paid into, and banks, employers and clients report what they pay to the tax department, so it is checked against your return.',
      'What is legal: paying rent to a parent who owns the house, if you really pay it and they show it as their income; the deductions and lower regime that fit your salary; employer NPS. Ask “how can I lower my tax?” with your CTC and I will work out which of those applies.',
    ].join('\n'), links: [] };
    if (i.why === 'guarantee') return { kind: 'refuse', text: '**No mutual fund can guarantee a return.** Its value moves with what it holds, so last year’s 15% says nothing certain about next year. A promise of a fixed high return on a market investment is a warning sign.\nWhat I can do is show what a SIP grows to at a return you choose, with that return said as an assumption.', links: [link('/calculators/sip', 'Open the SIP calculator')] };
    return { kind: 'refuse', text: '**I don’t pick funds, stocks or products, or rank one against another.** That depends on when you need the money and how big a fall you can sit through, and it is advice only a SEBI-registered adviser may give.\nWhat I can work out: what a SIP grows to, the SIP a goal needs, what idle money earns after tax in a savings account, an FD or a liquid fund, and NPS at 60. Putting everything into one stock ties the whole amount to one company.', links: [link('/calculators/sip', 'SIP calculator'), link('/calculators/idle-money', 'Idle money, after tax')] };
  }

  if (i.intent === 'scope') {
    if (i.why === 'nri') return { kind: 'scope', text: '**NRI tax is not something I work out yet.** One rule that matters here: a non-resident gets no rebate in either regime (the rebate that makes ₹12 lakh tax-free is for residents only), so tax starts above the basic exemption.\nThe site’s salary figures assume you are resident in India. For NRI rent or buying property, ask about those directly: I have the rules with sources.', links: [] };
    return { kind: 'scope', text: '**It depends on your residential status for the year, which I don’t work out.** A resident of India is taxed on worldwide income; a non-resident only on income earned or received in India. Residency turns on the days you spent in India, not on where the employer is.\nThe site’s figures assume Indian salary and a resident taxpayer.', links: [] };
  }

  if (i.intent === 'clarify') {
    if (i.why === 'negative') return { kind: 'ask', text: 'A salary can’t be negative. Did you mean a loss (from a business, F&O or a let-out house)? Tell me which, or give your CTC, for example “20 lakh CTC, how much tax?”', links: [] };
    if (i.why === 'what') return { kind: 'ask', text: `**What is the ${words(i.value)}?** Your CTC, gross salary or taxable income, a gain from selling something, savings, or a target? Say it in the question, for example “${words(i.value)} CTC, how much tax?” or “${words(i.value)} in savings”.`, links: [] };
    if (i.why === 'units') return { kind: 'ask', text: `**${i.said} what?** ₹${i.said} lakh a year, or ₹${i.said},000 a month? For example: “salary ${i.said} LPA” or “${i.said}k a month in hand”.`, links: [] };
    return { kind: 'ask', text: `Tax is on the bonus **actually paid**, not the target written in your CTC${i.half ? ', so only the half you received is taxed' : ''}. Tell me your CTC with it, for example “30 LPA with a ${words(i.bonus)} bonus, half paid”, and I will work it out.`, links: [calc] };
  }

  if (i.intent === 'explain') {
    if (i.why === 'sections') {
      const map = rates.section_map_1961_to_2025 || {};
      const norm = (x) => x.toLowerCase().replace(/\s+/g, '');
      const said = { verified: 'checked against the Act', corroborated: 'from more than one secondary source, not yet checked against the Act', unverified: 'not yet checked against the Act' };
      const found = [];
      for (const sec of i.secs) {
        const key = Object.keys(map).find((k) => k !== '_note' && k.split(/[/+]/).some((part) => norm(part) === norm(sec)));
        if (key && !found.some((f) => f.key === key)) found.push({ key, sec, ...map[key] });
      }
      if (!found.length) return null;
      for (const f of found) lines.push(`**${f.sec.toUpperCase()} is now section ${f.new.replace(' r/w ', ', read with ')} of the Income-tax Act, 2025**: ${f.subject.toLowerCase()} (${said[f.confidence] || said.unverified}).`);
      lines.push('The Income-tax Act, 2025 applies from 1 April 2026 (FY 2026-27). The rules carried over with new numbers; deductions such as 80C and HRA still count, in the old regime only, as before. Most people will keep calling them by the old numbers, and so does this site, with the new one alongside.');
      return { kind: 'explain', text: lines.join('\n'), links: [] };
    }
    if (i.why === 'cannot_see') return { kind: 'explain', text: '**I can’t see what you typed into the calculators:** those figures stay in your browser and are never sent here.\nTell me your CTC and what you claim (rent, 80C, home loan), for example “30 LPA, rent 40k, 1.5 lakh 80C, which regime?”, and I will work out how much more the old regime would need to win.', links: [] };
    if (i.why === 'jobs') return { kind: 'explain', text: '**Add the salaries from every employer for the year and work out the tax once on the total.** Each Form 16 shows that employer’s salary and the tax it deducted; the standard deduction is given once for the year, not once per job.\nEach employer deducts as if it were your only job, so the total deducted is often short; the rest is paid with the return. Put the combined salary in the calculator, or tell me the total, for example “total salary 24 lakh this year, how much tax?”', links: [calc] };
    return { kind: 'explain', text: '**Not from a salary.** A salaried person cannot deduct electricity, internet or furniture costs in either regime; the standard deduction is meant to cover them.\nWhat works: an employer reimbursing actual phone and internet bills (tax-free, in both regimes). A freelancer can set such costs against fees, but not while using the presumptive scheme.', links: [] };
  }

  if (i.intent === 'taxable') {
    const r = engine(rates, (x) => { x.otherIncome.other = i.income; });
    const which = i.regime || r.better;
    const t = r[which === 'same' ? 'new' : which].tax;
    lines.push(`On a taxable income of ${inr(i.income)}, the tax is ${both(r)}, cess included.`);
    if (t.rebateRelief > 0) lines.push(`That includes marginal relief: just over ₹12 lakh, the tax before cess cannot exceed the income above ₹12 lakh (${inr(i.income - 1200000)}), so it is ${inr(t.slabTaxAfterRebate)} plus cess, not ${inr(t.slabTax)}.`);
    else if (t.rebate > 0) lines.push('The rebate cancels the tax: taxable income is within ₹12 lakh in the new regime.');
    if (t.surchargeRelief > 0) lines.push(`It includes marginal relief on the surcharge: ${inr(t.surchargeRelief)} off.`);
    else if (t.surcharge > 0) lines.push(`That includes a ${Math.round(t.scRate * 100)}% surcharge of ${inr(t.surcharge)}.`);
    lines.push('This is the tax on income after every deduction (taxable income). If that figure is your salary, say “salary” or “CTC” instead and I will take off the standard deduction and PF.');
    return { kind: 'calc', text: lines.join('\n'), links: [calc] };
  }

  if (i.intent === 'gains') {
    const terms = i.term ? [i.term] : ['short', 'long'];
    const put = (x, term) => { if (term === 'long') x.capitalGains.ltcgEquity = i.gain; else x.capitalGains.stcgEquity = i.gain; };
    for (const term of terms) {
      const label = term === 'long' ? 'Held over a year (long term)' : 'Held a year or less (short term)';
      if (i.salary) {
        const withG = engine(rates, (x) => { x.salary.gross = i.salary; put(x, term); });
        const without = engine(rates, (x) => { x.salary.gross = i.salary; });
        const extra = withG.new.tax.total - without.new.tax.total;
        lines.push(`**${label}: the gain adds ${inr(extra)}** to your tax in the new regime (total ${inr(withG.new.tax.total)} on a ${words(i.salary)} salary with it, against ${inr(without.new.tax.total)} without).`);
        if (withG.new.tax.rebate === 0 && without.new.tax.rebate > 0) lines.push('Part of that is the rebate itself: the ₹12 lakh limit is tested on total income including the gain, so the gain can take the salary out of the rebate (marginal relief softens this just over the line).');
      } else {
        const exhausted = engine(rates, (x) => { x.otherIncome.other = 2400000; put(x, term); });
        const alone = engine(rates, (x) => { put(x, term); });
        const base = engine(rates, (x) => { x.otherIncome.other = 2400000; });
        lines.push(`**${label}: ${inr(exhausted.new.tax.total - base.new.tax.total)} tax** on ${inr(i.gain)}, ${term === 'long' ? `12.5% on the gain above ₹1,25,000 a year` : '20% of the gain'}, plus 4% cess.`);
        if (alone.new.tax.total < exhausted.new.tax.total - base.new.tax.total) lines.push(`If this is your only income, it is ${inr(alone.new.tax.total)}: a resident can set the unused basic exemption (₹4 lakh in the new regime) against the gain.`);
      }
    }
    lines.push('The rebate never reduces tax on these gains, and the rates are the same in both regimes. This is for listed shares and equity funds; property, gold and debt funds follow other rules.');
    return { kind: 'calc', text: lines.join('\n'), links: [link('/calculators/capital-gains', 'Capital gains calculator')] };
  }

  if (i.intent === 'trading') {
    if (i.what === 'crypto') return { kind: 'explain', text: [
      '**Crypto gains are taxed at a flat 30% plus cess, whatever your slab and however long you held it.** No deduction except the cost of buying it.',
      `**A loss on one coin cannot be set off against a gain on another**, or against any other income, and it cannot be carried forward. So ₹5 lakh gained on one and ₹3 lakh lost on another is taxed on the full ₹5 lakh: ${inr(500000 * 0.3 * 1.04)}.`,
      'The rebate does not cover it, in either regime.',
    ].join('\n'), links: [] };
    if (i.what === 'broker') return { kind: 'explain', text: 'Yes: upload your broker’s tax P&L (Zerodha, Groww and others) in the capital gains calculator. It reads the file in your browser, without sending it anywhere, and works out short- and long-term gains, intraday and F&O, the set-offs and the tax.', links: [link('/calculators/capital-gains', 'Capital gains calculator')] };
    if (i.what === 'intraday') return { kind: 'explain', text: '**Intraday profit is speculative business income, taxed at your slab rate** with your other income, not at the 20% share rate.\nA speculative loss can be set off only against speculative profit, and carried forward 4 years. Upload your broker’s tax P&L in the capital gains calculator to see it worked out.', links: [link('/calculators/capital-gains', 'Capital gains calculator')] };
    lines.push('**F&O is non-speculative business income, taxed at your slab rate** with the rest of your income.');
    if (i.loss) lines.push(`**A loss of ${words(i.loss)} cannot be set off against your salary.** It can be set off against other income except salary (business profit, interest, capital gains), and carried forward for 8 years against business income, if you file the return on time.`);
    else lines.push('A loss can be set off against any income except salary, and carried forward 8 years against business income, if the return is filed on time.');
    if (i.audit) lines.push('**Whether an audit is needed turns on your F&O turnover, not your profit**, and on whether you declare less profit than the presumptive rate; the turnover is worked out from the trades, not the net. The capital gains calculator works out the turnover from your broker’s file.');
    return { kind: 'explain', text: lines.join('\n'), links: [link('/calculators/capital-gains', 'Capital gains calculator')] };
  }

  if (i.intent === 'hra') {
    const city = i.city ? ({ bombay: 'mumbai', calcutta: 'kolkata', madras: 'chennai', bangalore: 'bengaluru', gurgaon: 'gurugram' }[i.city] || i.city) : null;
    const metro = city ? METROS.includes(city) : false;
    const cityName = city ? city[0].toUpperCase() + city.slice(1) : null;
    if (!i.rent) return { kind: 'ask', text: 'How much rent do you pay a month? HRA is exempt only against rent you actually pay. For example: “rent 40k a month, basic 12 lakh, HRA benefit?”', links: [] };
    // Basic: said, or half the CTC (the site's usual split); without either, ask
    const basic = i.basic || (i.ctc ? Math.round(i.ctc * 0.5) : null);
    if (!basic) return { kind: 'ask', text: `With ${inr(i.rent / 12)} a month rent, the exemption depends on your Basic salary. Tell me your Basic (or your CTC), for example “basic 12 lakh a year”.`, links: [] };
    const hra = i.hra_received || Math.round(basic * 0.5);
    const assumed = [!i.basic ? `Basic as half the ${words(i.ctc)} CTC` : null, !i.hra_received ? 'HRA received as half of Basic' : null, !city ? 'a city outside Delhi, Mumbai, Kolkata and Chennai (40% of Basic)' : null].filter(Boolean);
    const limbs = [
      ['HRA you receive', hra],
      [`${metro ? '50' : '40'}% of Basic${cityName ? ` (${cityName})` : ''}`, Math.round(basic * (metro ? 0.5 : 0.4))],
      ['Rent less 10% of Basic', Math.max(0, i.rent - Math.round(basic * 0.1))],
    ];
    const least = Math.min(...limbs.map(([, v]) => v));
    lines.push(`**HRA exemption: ${inr(least)} a year**, in the old regime only; the new regime does not allow it.`);
    lines.push(`It is the least of the three below, here ${limbs.find(([, v]) => v === least)[0].toLowerCase()}.`);
    let notes = [];
    if (i.ctc) {
      const base = { ctc: i.ctc, basicPct: Math.min(100, (100 * basic) / i.ctc), hraPct: Math.min(100, (100 * hra) / basic), city: metro ? cityName : 'Other' };
      const withRent = quickAnswer({ ...base, rentMonthly: Math.round(i.rent / 12) }, rates), noRent = quickAnswer(base, rates);
      if (withRent && !withRent.error && noRent && !noRent.error) {
        const saves = noRent.tax.old - withRent.tax.old, gap = withRent.tax.old - withRent.tax.new;
        notes.push(`**In tax:** on a ${words(i.ctc)} CTC it cuts the old regime's tax by ${inr(saves)}, to ${inr(withRent.tax.old)}. The new regime is ${inr(withRent.tax.new)}, so the **${gap > 0 ? `new regime is still cheaper by ${inr(gap)}` : gap < 0 ? `old regime is now cheaper by ${inr(-gap)}` : 'two cost the same'}** a year${gap > 0 ? ', HRA included' : ''}.`);
      }
    } else notes.push(`Tell me your CTC and I will work out the tax it saves in the old regime, and whether that beats the new regime.`);
    if (assumed.length) notes.push(`Assumed: ${assumed.join('; ')}. Change any in Your numbers below.`);
    return { kind: 'calc', text: lines.join('\n'), table: { caption: 'HRA exemption: the least of', head: ['', 'A year'], rows: limbs.map(([l, v]) => [l, inr(v)]), strong: [limbs.findIndex(([, v]) => v === least)] }, notes, links: [link('/', 'Work it through in the detailed calculator')] };
  }

  if (i.intent === 'houseprop') {
    const rent = i.rent || 0;
    const rule = [
      `**Old regime:** the house's loss (interest more than the rent after its 30% standard deduction) comes off your other income up to **₹2 lakh a year**; the rest is carried forward for up to 8 years.`,
      `**New regime:** the interest can only bring this house's rent down to nil. A loss beyond that cannot be set off against your salary and cannot be carried forward: it is lost.`,
    ];
    if (!i.salary) return { kind: 'ask', text: [`On ${inr(i.interest)} of interest on a let-out house:`, ...rule, `Tell me your salary (and the rent, if any), for example “salary 25 lakh, rent 30k a month”, and I will work out the tax in both regimes.`].join('\n'), links: [link('/', 'Work it through in the detailed calculator')] };
    // worked out on the whole salary (the CTC split as in every salary answer) with everything else known: the rent
    // you pay, 80C, health insurance; with the interest and without it, so its effect in each regime shows
    const base = { ctc: i.salary, rentMonthly: i.rent_monthly || 0, other80c: i.c80 || 0, healthSelf: i.health || 0, homeLoanInterest: i.home_interest || 0, city: quickCity(i.city), letOutRent: rent };
    const w = quickAnswer({ ...base, letOutInterest: i.interest }, rates), wo = quickAnswer({ ...base, letOutInterest: 0 }, rates);
    if (!w || w.error || !wo || wo.error) return { kind: 'error', text: (w && w.error) || 'I could not work that out. Try the detailed calculator.', links: [link('/', 'Work it through in the detailed calculator')] };
    const cut = (x) => wo.tax[x] - w.tax[x];
    lines.push(`${i.follow ? 'Still on' : 'On'} a ${words(i.salary)} CTC${i.rent_monthly ? `, paying ${inr(i.rent_monthly)} rent a month,` : ''} with the let-out house${rent ? ` (rent ${inr(rent / 12)} a month)` : ''}: **the ${w.better} regime is cheaper by ${inr(w.saves)} a year.**`);
    const notes = [countedLine(w, { ...i, letout_interest: i.interest })];
    if (!rent) notes.push('No rent from the house was given, so it is taken as nil.');
    return { kind: 'calc', text: lines.join('\n'), table: regimeTable(w, [[`The ${words(i.interest)} interest saves`, cut('new') > 0 ? inr(cut('new')) : '—', cut('old') > 0 ? inr(cut('old')) : '—']]), notes: notes.filter(Boolean), key: verdict(w), links: [link('/', 'Work it through in the detailed calculator')] };
  }

  if (i.intent === 'business') {
    const lim = (rates.business_income || {});
    const prof = lim.presumptive_profession || { receipts_limit: 5000000, receipts_limit_if_digital: 7500000 };
    const books = i.expenses != null;
    const cashOk = i.cashPct === 0 || (i.cashPct != null && i.cashPct <= 5);
    const r = engine(rates, (x) => {
      x.incomeType = i.salary ? 'both' : 'business';
      x.hasBusinessIncome = true;
      if (i.salary) x.salary.gross = i.salary;
      x.business.receipts = i.receipts;
      x.business.kind = i.kind;
      x.business.presumptive = !books;
      x.business.expenses = books ? i.expenses : 0;
      x.business.digitalSharePct = i.cashPct == null ? 100 : 100 - i.cashPct;
    });
    if (books) {
      lines.push(`On profit of ${inr(i.receipts - i.expenses)} (${inr(i.receipts)} revenue less ${inr(i.expenses)} expenses)${i.salary ? ` and a ${words(i.salary)} salary` : ''}, the tax is ${both(r)}, cess included.`);
      lines.push('Tax is on the profit, not the revenue. That assumes the expenses are allowable business expenses with records.');
    } else if (i.kind === 'profession') {
      const limit = cashOk ? prof.receipts_limit_if_digital : prof.receipts_limit;
      if (i.profession === 'unknown') lines.push('**Only listed professions can use the 50%-of-receipts scheme**: legal, medical, engineering, architecture, accountancy, technical consultancy, interior decoration, IT, company secretary, and others the Board notifies. If your work is one of them, this is the figure.');
      if (i.profession === 'unlisted') {
        lines.push('**No: tutoring is not on the list of professions the 50%-of-receipts scheme (old 44ADA) covers**: legal, medical, engineering, architecture, accountancy, technical consultancy, interior decoration, IT, company secretary, and others the Board notifies.');
        lines.push(`So tax is on actual profit: ${inr(i.receipts)} less what you spend to earn it. Whether the 6% / 8% business scheme fits tutoring instead is a question for a chartered accountant. Tell me your expenses, for example “${words(i.receipts)} fees, ${words(Math.round(i.receipts * 0.2))} expenses”, and I will work out the tax.`);
        return { kind: 'calc', text: lines.join('\n'), links: [link('/', 'Work it through in the detailed calculator')] };
      }
      if (i.receipts > limit) {
        lines.push(`**Receipts of ${words(i.receipts)} are above the ${words(limit)} limit** for the presumptive scheme${cashOk ? '' : ` (${words(prof.receipts_limit_if_digital)} if cash is at most 5% of receipts)`}, so tax is on actual profit from your books, and an audit may apply. Tell me your expenses and I will work it out.`);
        return { kind: 'calc', text: lines.join('\n'), links: [link('/', 'Work it through in the detailed calculator')] };
      }
      lines.push(`**Under the presumptive scheme, half of ${inr(i.receipts)} is taken as income**: ${inr(i.receipts / 2)}${i.salary ? `, added to your ${words(i.salary)} salary` : ''}. The tax is ${both(r)}, cess included.`);
      if (i.receipts <= limit && i.receipts > prof.receipts_limit) lines.push(`That is above ₹50 lakh, so it holds only while cash is at most 5% of receipts${cashOk ? ' (all digital, as you said)' : ''}.`);
      lines.push('The scheme is for residents, as an individual or a firm that is not an LLP, in a listed profession; no expenses are claimed on top, and you may declare a higher real profit.');
    } else {
      const pb = lim.presumptive_business || { turnover_limit: 20000000, turnover_limit_if_digital: 30000000 };
      const blimit = i.cashPct != null && i.cashPct > 5 ? pb.turnover_limit : pb.turnover_limit_if_digital;
      if (i.receipts > blimit) {
        lines.push(`**Turnover of ${words(i.receipts)} is above the ${words(blimit)} limit** for the presumptive scheme${i.cashPct != null && i.cashPct > 5 ? ` (it is ${words(pb.turnover_limit_if_digital)} only when cash is at most 5%; you said ${i.cashPct}%)` : ''}, so tax is on actual profit from books of account, and a tax audit may apply. Tell me the profit and I will work out the tax.`);
        return { kind: 'calc', text: lines.join('\n'), links: [link('/', 'Work it through in the detailed calculator')] };
      }
      lines.push(`**Under the presumptive scheme, profit is taken as 6% of turnover received digitally and 8% of the rest**${i.cashPct != null ? ` (you said ${i.cashPct}% in cash)` : ' (taking it all as received digitally)'}. On ${inr(i.receipts)} the tax is ${both(r)}, cess included.`);
      lines.push('The scheme is for resident individuals, HUFs and firms other than LLPs, and not for commission, brokerage or agency business.');
    }
    if (r.warnings && r.warnings[0]) lines.push('With business income you may leave the new regime only once, and come back only once.');
    return { kind: 'calc', text: lines.join('\n'), links: [link('/', 'Work it through in the detailed calculator')] };
  }
  return null;
}

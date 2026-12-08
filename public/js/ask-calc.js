/**
 * Ask: a calculator question with its figures in it ("is a 2 crore flat worth it on 3.5 lakh a month?") is
 * answered with the number, worked out by the same engines as the calculators, not just a link to one.
 *
 *   figuresIn(text) -> { price, loan, down, salary: { monthly, annual }, rent, ratePct, years, corpus, expenses, age, amount, sip }
 *   computeTool(tool, figures, data) -> { kind, text, links } | null (null: not enough figures; the caller points
 *                                        to the calculator instead)
 *
 * Every assumption the answer rests on (rate, tenure, down payment, returns, inflation) is said in it.
 * Pure: no DOM, no network.
 */
import { quickAnswer } from './quick-engine.js';
import { emiFor, maxLoanByLtv, principalForEmi } from '../engine/loan-eligibility.js';
import { ownership } from '../engine/car.js';
import { compare as idleCompare } from '../engine/idle-money.js';
import { requiredSip } from '../engine/goal.js';

const inr = (n) => '₹' + Math.round(n).toLocaleString('en-IN');
const words = (n) => (n >= 1e7 ? `₹${+(n / 1e7).toFixed(2)} crore` : n >= 1e5 ? `₹${+(n / 1e5).toFixed(2)} lakh` : inr(n));
const pctOf = (a, b) => `${Math.round((100 * a) / b)}%`;
const link = (href, label) => ({ href, label });

// role, the words that name it, and the side they may stand on ("with 2 crore" names a corpus; "2 crore with" does not)
// [role, words, side, penalty]
const ROLES = [
  ['rent', /\brent(?:al)?\b/],
  ['loan', /\bloan\b/],
  ['salary', /salary|in.?hand|take.?home|\bearn\w*|\bctc\b|income|package|paycheck/],
  ['expenses', /expenses?|spend\w*|living costs?/],
  ['expenses', /generat\w*|withdraw\w*/, 'before'],   // "generate ₹1 lakh a month from ₹1 crore"
  ['sip', /\bsip\b|\binvest\w*/],
  ['down', /down.?payment|own contribution|margin money/],
  ['corpus', /corpus|net.?worth|saved|savings|sitting|lying|parked|\bbank\b|\bfd\b/],
  ['corpus', /\bhave\b|\bwith\b|\bgot\b|\bfrom\b/, 'before', 10],   // weak: "with a 60 lakh home loan" is a loan
  ['price', /(?:flat|house|home|apartment|property|villa|plot|land|bhk|\bcar|suv|bike)\b(?!\s*loan)|on.?road|price|\bcosts?\b|\bbuy\w*/],
];

/** Each rupee figure with the words around it, so its role can be told: price, loan, salary, rent, corpus... */
export function figuresIn(text) {
  const s = String(text || ''), low = s.toLowerCase();
  const out = { salary: {} };
  const re = /(?:₹|rs\.?|inr)?\s*(\d+(?:,\d+)*(?:\.\d+)?)\s*(crores?|cr|lakhs?|lacs?|lpa|lpm|lac|l|k|thousand)?(?![\d%])/gi;
  let m;
  while ((m = re.exec(s))) {
    const raw = m[1], unit = (m[2] || '').toLowerCase();
    let v = parseFloat(raw.replace(/,/g, ''));
    if (!Number.isFinite(v)) continue;
    if (/^cr/.test(unit)) v *= 1e7; else if (/^(lakh|lac|lpa|lpm|l)/.test(unit)) v *= 1e5; else if (unit === 'k' || unit === 'thousand') v *= 1e3;
    if (/^401$/.test(raw) && unit === 'k') continue;
    const before = low.slice(Math.max(0, m.index - 32), m.index), after = low.slice(m.index + m[0].length, m.index + m[0].length + 28);
    const monthly = unit === 'lpm' || /^\s*(?:(?:in.?hand|take.?home|net|salary)\s*)?(?:a|per|\/|every)?\s*(?:month|mon\b|pm\b)|^\s*(?:(?:in.?hand|take.?home)\s*)?monthly/.test(after) || /(monthly|per month|a month)\s*(salary|pay|income|take.?home|in.?hand)?\s*(of|is|:)?\s*$/.test(before);
    // a bare small number counts only with a rupee sign, as a monthly amount ("sip 5000 per month") or straight
    // after "SIP" ("SIP 5000 for 10 years": a SIP is a month's figure)
    const sipTight = /\bsip\s*(?:of|amount|is|:|=)?\s*(?:₹|rs\.?|inr)?\s*$/.test(low.slice(0, m.index + m[0].indexOf(raw))) && v >= 500;
    if (!unit && !/,/.test(raw) && v < 10000 && !(/(₹|rs\.?|inr)\s*$/.test(low.slice(0, m.index + m[0].indexOf(raw))) || (monthly && v >= 100) || sipTight)) continue;
    // the role of the figure is the nearest word that names one ("2 crore corpus, 80k monthly expenses"); a
    // word across a comma counts for less, and a figure takes the nearest role not already filled
    const tightRent = /\brent(?:al)?\s*(?:is|of|at|paid|amount|:|=|-)?\s*$/.test(before) || /^\s*(?:a month |per month |pm |monthly )?rent/.test(after);
    const ranked = ROLES.map(([role, word, side, penalty = 0]) => {
      let best = Infinity;
      if (side !== 'after') for (const w of before.matchAll(new RegExp(word.source, 'g'))) { const gap = before.slice(w.index + w[0].length); best = Math.min(best, gap.length + (/[,.;?!]/.test(gap) ? 15 : 0)); }
      if (side !== 'before') { const w = after.match(word); if (w) { const gap = after.slice(0, w.index); best = Math.min(best, gap.length + (/[,.;?!]/.test(gap) ? 15 : 0)); } }
      return { role, best: best + penalty };
    }).filter((r) => r.best < Infinity
      && !(r.role === 'rent' && v > 5e5 && !tightRent)      // a rent is a month's figure, not a price
      && !(r.role === 'sip' && !monthly && !sipTight))
      .sort((a, b) => a.best - b.best);
    if (tightRent && v <= 5e5) ranked.unshift({ role: 'rent', best: 0 });
    if (unit === 'lpa' || unit === 'lpm') ranked.unshift({ role: 'salary', best: 0 });
    const free = ranked.find((r) => (r.role === 'salary' ? out.salary[monthly ? 'monthly' : 'annual'] == null : out[r.role] == null));
    if (free && free.role === 'salary') out.salary[monthly ? 'monthly' : 'annual'] = Math.round(v);
    else if (free) out[free.role] = Math.round(v);
    else if (!ranked.length && out.amount == null) out.amount = Math.round(v);
  }
  const rate = low.match(/(\d{1,2}(?:\.\d{1,2})?)\s*%/); if (rate && +rate[1] > 0 && +rate[1] < 25) out.ratePct = +rate[1];
  const yrs = low.match(/(\d{1,2})\s*(?:years?|yrs?|yr)\b(?!\s*(old|ago))/); if (yrs) out.years = +yrs[1];
  const age = low.match(/\b(\d{2})\s*(?:m|f|yo|y\/o|years? old)\b|\bat (\d{2})\b|\bage (\d{2})\b/); if (age) { const a = +(age[1] || age[2] || age[3]); if (a >= 20 && a <= 80) out.age = a; }
  return out;
}

/** Take-home a month from what was said: a monthly salary as is; a yearly CTC through the salary engine. */
function takeHome(fig, rates) {
  if (fig.salary.monthly) return { monthly: fig.salary.monthly, said: `${words(fig.salary.monthly)} a month` };
  if (fig.salary.annual) {
    const a = quickAnswer({ ctc: fig.salary.annual }, rates);
    if (a && !a.error) return { monthly: a.monthly[a.better], said: `${inr(a.monthly[a.better])} a month take-home on a ${words(fig.salary.annual)} CTC` };
  }
  return null;
}
const yearsLast = (corpus, yearly, r, infl) => { let c = corpus, s = yearly; for (let y = 1; y <= 80; y++) { c = c * (1 + r) - s; s *= 1 + infl; if (c <= 0) return y; } return 80; };

export function computeTool(tool, fig, { rates, loanPolicy, car, idle } = {}) {
  if (!fig) return null;
  const lines = [];
  const pay = rates ? takeHome(fig, rates) : null;

  if ((tool === 'home' || tool === 'emi') && (fig.loan || fig.price)) {
    const ratePct = fig.ratePct || loanPolicy?.rate?.default_pct || 8;
    const years = fig.years && fig.years <= 35 ? fig.years : 20;
    const most = fig.price ? (loanPolicy ? maxLoanByLtv(fig.price, loanPolicy) : fig.price * 0.8) : null;
    // a down payment said: the loan is the rest, but never more than a bank may lend on the price
    const short = fig.down && fig.price && !fig.loan ? fig.price - fig.down - most : 0;
    const loan = fig.loan || (fig.down && fig.price ? Math.min(fig.price - fig.down, most) : most);
    const emi = emiFor(loan, ratePct, years * 12);
    const interest = emi * years * 12 - loan;
    const basis = fig.loan ? `a ${words(loan)} loan` : fig.down && short <= 0 ? `a ${words(loan)} loan (${words(fig.price)} less your ${words(fig.down)})` : `a ${words(loan)} loan (the most a bank may lend on ${words(fig.price)}: ${pctOf(loan, fig.price)}, by RBI's rule)`;
    lines.push(`**EMI about ${inr(emi)} a month** on ${basis} at ${ratePct}% for ${years} years${pay ? `: **${pctOf(emi, pay.monthly)} of ${pay.said}**` : ''}.`);
    lines.push(`Interest over the loan: **${words(interest)}**, on top of the ${words(loan)} borrowed.`);
    if (pay && loanPolicy?.foir?.bands) {
      const band = loanPolicy.foir.bands.find((b) => b.income_upto == null || pay.monthly <= b.income_upto);
      if (band) lines.push(`Banks usually keep all your EMIs under about ${Math.round(band.salaried * 100)}% of take-home${emi / pay.monthly > band.salaried ? ', so this one alone is above what most would lend' : ''}.`);
    }
    if (short > 0) lines.push(`A ${words(fig.down)} down payment is not enough: a bank lends at most ${words(most)} on ${words(fig.price)}, so you need ${words(fig.price - most)} of your own, ${words(short)} more.`);
    if (!fig.loan && fig.price) lines.push(`${fig.down && short <= 0 ? 'On top of the down payment you pay' : `You pay the other ${words(fig.price - loan)} yourself, plus`} stamp duty and registration, which a loan cannot cover.`);
    if (fig.rent && fig.price) {
      const yieldPct = (100 * fig.rent * 12) / fig.price, yr1 = loan * ratePct / 100;
      lines.push(`Against renting at ${inr(fig.rent)} a month (a ${yieldPct.toFixed(1)}% rent yield): the first year's interest alone is about ${inr(yr1 / 12)} a month.`);
    }
    lines.push(`Rate, tenure and loan share are assumptions${fig.ratePct || fig.years ? ' where not given' : ''}; whether prices rise or fall is a forecast, not part of this.`);
    return { kind: 'calc', text: lines.join('\n'), links: [link(tool === 'home' ? '/calculators/home' : '/calculators/emi', tool === 'home' ? 'Work it through: Should I buy this home?' : 'Open the EMI calculator')] };
  }

  // "I take home 1.2 lakh a month, how big a loan can I get?": the loan whose EMI fills the usual FOIR share
  if ((tool === 'home' || tool === 'emi') && pay && loanPolicy?.foir?.bands) {
    const band = loanPolicy.foir.bands.find((b) => b.income_upto == null || pay.monthly <= b.income_upto);
    const ratePct = fig.ratePct || loanPolicy.rate?.default_pct || 8, years = fig.years && fig.years <= 30 ? fig.years : 20;
    if (band) {
      const emi = band.salaried * pay.monthly, loan = principalForEmi(emi, ratePct, years * 12);
      lines.push(`**About ${words(loan)}**: the loan whose EMI (${inr(emi)}) is ${Math.round(band.salaried * 100)}% of ${pay.said}, the share most banks stop at, at ${ratePct}% for ${years} years.`);
      lines.push('Any EMI you already pay comes out of that share first. Banks differ, and a lender sets its own share and rate.');
      lines.push(`On a loan that size the EMI is ${pctOf(emi, pay.monthly)} of take-home: what is left each month is ${inr(pay.monthly - emi)}.`);
      return { kind: 'calc', text: lines.join('\n'), links: [link('/calculators/emi', 'Open the EMI calculator')] };
    }
  }

  if (tool === 'car' && fig.price && car) {
    const loan = fig.loan || fig.price * 0.8, ratePct = fig.ratePct || 9, years = fig.years && fig.years <= 8 ? fig.years : 5;
    const emi = emiFor(loan, ratePct, years * 12);
    const o = ownership({ years: 5, cars: [{ id: 'a', name: 'car', fuel: /diesel/.test(String(fig.fuel)) ? 'diesel' : 'petrol', onRoad: fig.price }] }, car);
    const c = (o.options || o)[0];
    const running = c ? (c.total - fig.price) / 60 : 0;
    const all = emi + running;
    lines.push(`**About ${inr(all)} a month all in**: EMI ${inr(emi)} plus about ${inr(running)} to run it${pay ? `: **${pctOf(all, pay.monthly)} of ${pay.said}**` : ''}.`);
    lines.push(`That assumes a loan of ${words(loan)} (80% of ${words(fig.price)} on-road) at ${ratePct}% for ${years} years, and petrol at ${car.defaults?.km_per_month || 1000} km a month with insurance and service; interest over the loan is ${inr(emi * years * 12 - loan)}.`);
    return { kind: 'calc', text: lines.join('\n'), links: [link('/calculators/car', 'Compare cars and fuels')] };
  }

  if (tool === 'retirement' && (fig.corpus || fig.amount)) {
    const corpus = fig.corpus || fig.amount;
    const monthly = fig.expenses || null;
    if (!monthly) return { kind: 'ask', text: `With ${words(corpus)}, how long it lasts depends on what you spend. Tell me your monthly expenses, for example “${words(corpus)}, 1 lakh a month expenses, can I retire?”`, links: [link('/calculators/retirement', 'Open the retirement planner')] };
    const yearly = monthly * 12;
    const runs = [[0.08, 0.06], [0.09, 0.06], [0.07, 0.06]].map(([r, i]) => ({ r, n: yearsLast(corpus, yearly, r, i) }));
    const main = runs[0].n;
    lines.push(`**About ${main >= 80 ? '80+' : main} years**${fig.age ? ` (to age ${fig.age + main})` : ''}: ${words(corpus)} at 8% a year, spending ${inr(monthly)} a month rising 6% a year with inflation.`);
    lines.push(`At 9% it lasts ${runs[1].n >= 80 ? '80+' : runs[1].n} years; at 7%, ${runs[2].n}. The first year takes ${((100 * yearly) / corpus).toFixed(1)}% of the money.`);
    lines.push('Not in this: a market fall in the first years (it does far more damage than a straight line shows), big one-off costs like a child\'s education, and medical bills.');
    return { kind: 'calc', text: lines.join('\n'), links: [link('/calculators/retirement', 'Open the retirement planner')] };
  }

  if (tool === 'idle-money' && (fig.corpus || fig.amount) && idle) {
    const amount = fig.corpus || fig.amount, slab = 30;
    const r = idleCompare({ amount, years: 1, slabPct: slab }, idle);
    const o = Object.fromEntries((r.options || []).map((x) => [x.id, x]));
    if (!o.savings) return null;
    const pick = ['savings', 'sweep', 'liquid', 'arbitrage'].filter((k) => o[k]).map((k) => `${o[k].label} **${inr(o[k].earned)}**`);
    lines.push(`**On ${words(amount)} for a year, after tax at the 30% slab:** ${pick.join(', ')}.`);
    lines.push(`At the rates the idle-money calculator assumes (savings ${o.savings.ratePct}%). Rates differ by bank and fund and change; tax slab assumed 30%.`);
    return { kind: 'calc', text: lines.join('\n'), links: [link('/calculators/idle-money', 'Put your money to work')] };
  }

  if (tool === 'sip' && (fig.sip || fig.amount) && fig.years) {
    const p = fig.sip || fig.amount, n = fig.years * 12, i = (fig.ratePct || 12) / 1200;
    const fv = p * ((Math.pow(1 + i, n) - 1) / i) * (1 + i);
    lines.push(`**About ${words(fv)}** from ${inr(p)} a month for ${fig.years} years at ${fig.ratePct || 12}% a year: you put in ${words(p * n)}, the rest is growth. That counts each instalment at the start of its month.`);
    lines.push('The return is an assumption, not a promise; equity returns swing a lot from year to year, and gains are taxed when you sell.');
    return { kind: 'calc', text: lines.join('\n'), links: [link('/calculators/sip', 'Open the SIP calculator')] };
  }

  if (tool === 'goal' && (fig.amount || fig.price || fig.corpus) && fig.years) {
    const target = fig.amount || fig.price || fig.corpus, rate = fig.ratePct || 12;
    const sip = requiredSip(target, rate, fig.years);
    lines.push(`**About ${inr(sip)} a month** for ${fig.years} years reaches ${words(target)} at ${rate}% a year.`);
    lines.push('Raise the target for inflation if it is a price years away; the return is an assumption.');
    return { kind: 'calc', text: lines.join('\n'), links: [link('/calculators/goal', 'Plan a goal')] };
  }
  return null;
}

// ---------------------------------------------------------------- gratuity
// Payment of Gratuity Act, 1972 s.4(2): 15 days' wages (monthly wages ÷ 26 × 15) for each completed year, a part
// year over six months counting as one; s.4(3) caps it at the notified ₹20 lakh. Income-tax Act, 2025 s.19(1)
// Table item 5: tax-free up to that amount. The sources are in rules.json (gratuity).
export const GRATUITY_CAP = 2000000;

/** { basic (a month), annualGiven, years, months } from "gratuity for 5 years 7 months on basic of 1.2 lakh". */
export function gratuityFigures(text) {
  const low = String(text || '').toLowerCase().replace(/(\d),(?=\d)/g, '$1');
  const out = {};
  const amt = /(?:₹|rs\.?|inr)?\s*(\d+(?:\.\d+)?)\s*(crores?|cr|lakhs?|lacs?|lac|l|k|thousand)?\b(?!\s*(?:years?|yrs?|months?|days?|%))/g;
  let m, best = null;
  while ((m = amt.exec(low))) {
    const unit = (m[2] || '');
    let v = parseFloat(m[1]);
    if (/^cr/.test(unit)) v *= 1e7; else if (/^(lakh|lac|l$)/.test(unit) || unit === 'l') v *= 1e5; else if (unit === 'k' || unit === 'thousand') v *= 1e3;
    if (v < 1000) continue;
    const near = low.slice(Math.max(0, m.index - 30), m.index + m[0].length + 30);
    const score = /basic|wage|last drawn|salary|\bda\b|\bpay\b/.test(near) ? 2 : 1;
    if (!best || score > best.score) best = { v, near, score };
  }
  if (best) {
    out.annualGiven = /per annum|p\.?a\.?\b|annual|a year|yearly|\blpa\b|per year/.test(best.near) && !/month/.test(best.near);
    out.basic = Math.round(out.annualGiven ? best.v / 12 : best.v);
  }
  const y = low.match(/(\d{1,2}(?:\.\d+)?)\s*(?:years?|yrs?|yr)\b/), mo = low.match(/(\d{1,2})\s*months?\b/);
  if (y) { const yy = parseFloat(y[1]); out.years = Math.floor(yy); out.months = Math.round((yy - Math.floor(yy)) * 12); }
  if (mo) out.months = +mo[1] + (out.months || 0) * 0;
  if (out.years == null && mo) out.years = 0;
  return out;
}

/** The answer's opening lines for the figures, or null when the Basic or the years are missing. */
export function gratuityLines(fig) {
  if (!fig) return null;
  if (fig.years != null && !fig.basic && fig.years >= 5) {
    const counted = fig.years + ((fig.months || 0) > 6 ? 1 : 0), x = (15 * counted) / 26;
    return [`**For ${counted} years of service, gratuity is your last monthly Basic + DA × ${x.toFixed(2)}** (÷ 26 × 15 × ${counted}). On ₹1,00,000 a month that is ${inr(100000 * x)}.`,
      `Tell me your last monthly Basic + DA, for example “Basic 1.2 lakh”, and I will work out the exact figure and the tax on it. It is tax-free up to ₹20 lakh, in both regimes, if your employer is covered by the Payment of Gratuity Act.`];
  }
  if (fig.basic && fig.years == null) {
    return [`**On ${inr(fig.basic)} Basic + DA a month, each year of service adds ${inr((fig.basic / 26) * 15)} of gratuity**, once you have 5 years.`,
      'Tell me your years of service, for example “8 years”, and I will work out the figure.'];
  }
  if (!fig.basic || fig.years == null) return null;
  const months = fig.months || 0;
  const counted = fig.years + (months > 6 ? 1 : 0);
  const perYear = (fig.basic / 26) * 15;
  const served = `${fig.years} year${fig.years === 1 ? '' : 's'}${months ? ` ${months} month${months === 1 ? '' : 's'}` : ''}`;
  const lines = [];
  if (fig.years < 5) {
    lines.push(`**No gratuity yet: it is due only after 5 years of continuous service**, and ${served} is short of that. The exceptions: death or disablement, where the 5 years are not needed, and fixed-term employment under the Code on Social Security, 2020, paid pro rata.`);
    lines.push(`At 5 years on the same Basic it would be **${inr(perYear * 5)}** (${inr(fig.basic)} ÷ 26 × 15 × 5).`);
    return lines;
  }
  const full = perYear * counted, paid = Math.min(full, GRATUITY_CAP);
  const how = `${inr(fig.basic)} ÷ 26 × 15 = ${inr(perYear)} for each year, × ${counted} year${counted === 1 ? '' : 's'}${months > 6 ? ` (${served}: the part year over six months counts as a full year)` : months ? ` (${served}: a part year of six months or less does not count)` : ''}`;
  if (full > GRATUITY_CAP) {
    lines.push(`**Gratuity: ₹20 lakh, the Act's cap.** The formula gives ${inr(full)}: ${how}.`);
    lines.push('An employer may pay more under your contract; anything above ₹20 lakh is taxed as salary.');
  } else lines.push(`**Gratuity: ${inr(paid)}.** ${how}.`);
  lines.push(`**${full > GRATUITY_CAP ? 'The ₹20 lakh is' : 'All of it is'} tax-free**, in both regimes, if your employer is covered by the Payment of Gratuity Act: the exemption is the Act's formula amount, capped at ₹20 lakh.`);
  lines.push(`This takes ${inr(fig.basic)}${fig.annualGiven ? ` (${inr(fig.basic * 12)} a year ÷ 12)` : ''} as your last monthly Basic + DA: gratuity is worked on those two only, not HRA, special allowance or the CTC. If your employer is not covered by the Act, the tax-free part is the least of the gratuity, ₹20 lakh over your working life, and half a month's average salary for each completed year, so it can be lower.`);
  return lines;
}

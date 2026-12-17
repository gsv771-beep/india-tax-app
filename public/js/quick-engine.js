/**
 * The one-number answer: a CTC in, the monthly in-hand pay and old-vs-new regime out, plus how far the
 * old regime is from winning and what the deductions a person actually has do to that.
 *
 *   quickAnswer({ ctc, basicPct, city, rentMonthly, homeLoanInterest, other80c, healthSelf, nps1b, variable, payoutPct, letOutRent, letOutInterest }, rates)
 *     letOutRent, letOutInterest: a let-out house's rent and home-loan interest, a year each
 *     variable: the target bonus inside the CTC (from the payslip or tax form); payoutPct: what is actually
 *     paid, % of it; employerNpsPct: corporate NPS through payroll, % of Basic, carved out of the CTC
 *     (80CCD(2), deductible in both regimes); pfInCtc: the offer letter counts employer PF (12% of Basic) (the default since
 *     December 2026, as most Indian offer letters do; pass false for PF paid on top)
 *     inside the CTC, gratuityInCtc: and gratuity (4.81% of Basic), each on its own, so less of it is paid as salary; onTop: the bonus is paid over and above the CTC rather than inside it. The monthly figures leave the bonus out, because it is paid once; the yearly ones include it.
 *   ladder(rates)  -> the same answer at common CTCs, for the table shown before anything is typed
 *
 * The salary split is the in-hand calculator's own (salary.js), with its defaults (Basic 50% of CTC, HRA
 * 50% of Basic, employer PF and gratuity on top of the CTC rather than inside it, ₹2,400 professional tax), so following a link
 * from here to that calculator shows the same figure. Pure; no DOM.
 */
import { salaryBreakdown, fittingBasicPct } from '../engine/salary-split.js';
import { compareRegimes, mergeInputs } from './tax-engine.js';
import { breakEven } from './tax-insights.js';

export const QUICK_DEFAULTS = { basicPct: 50, hraPct: 50, professionalTax: 2400, city: 'Other' };
export const LADDER_CTCS = [600000, 800000, 1000000, 1200000, 1500000, 1800000, 2000000, 2500000, 3000000, 4000000, 5000000];
export const LIMIT_80C = 150000;

const num = (v) => (Number.isFinite(+v) && +v > 0 ? +v : 0);

/**
 * Old-regime deductions as the tax engine actually allowed them, caps applied (80C with PF inside the
 * ₹1.5 lakh, 80D, 80CCD(1B), home-loan interest set off up to ₹2 lakh, the HRA exemption worked out).
 */
function claimed(oldIncome, pay) {
  const via = (id) => (oldIncome.via.find((v) => v.id === id) || {}).amount || 0;
  const hra = Math.max(0, (oldIncome.hraWorking && oldIncome.hraWorking.exempt) || 0);
  const c = { epf: pay.employeePf, s80c: via('80c'), homeLoan: Math.max(0, oldIncome.hpLossSetOff || 0), health: via('80d'), nps: via('80ccd1b'), hra };
  return { ...c, total: c.s80c + c.homeLoan + c.health + c.nps + c.hra };
}

export function quickAnswer(q, rates) {
  const ctc = num(q.ctc);
  if (!ctc) return null;
  const store = {
    ctc, basicPct: num(q.basicPct) || QUICK_DEFAULTS.basicPct, hraPct: q.hraPct != null ? +q.hraPct : QUICK_DEFAULTS.hraPct,
    conveyance: 0, variable: num(q.variable), variablePayoutPct: q.payoutPct == null ? 100 : q.payoutPct, variableMonthly: 'yearly', variableInCtc: q.onTop ? 'top' : 'ctc', includeEmployerPf: q.pfInCtc !== false, includeGratuity: !!q.gratuityInCtc, employerNpsPct: Math.min(30, num(q.employerNpsPct)),
    professionalTax: q.professionalTax != null ? num(q.professionalTax) : QUICK_DEFAULTS.professionalTax,
    city: q.city || QUICK_DEFAULTS.city, rentPaid: 12 * num(q.rentMonthly),
    other80c: num(q.other80c), nps1b: num(q.nps1b), healthSelf: num(q.healthSelf), homeLoanInterest: num(q.homeLoanInterest), letOutRent: num(q.letOutRent), letOutInterest: num(q.letOutInterest), ageBand: q.ageBand || 'below_60', regime: 'best',
  };
  let pay = salaryBreakdown(store, rates);
  // Basic was not given and the usual split (Basic half the CTC) leaves no room once variable pay and employer PF
  // are inside the CTC: the largest Basic that fits, with the special allowance at nil
  if (pay.error && !num(q.basicPct)) {
    const fit = fittingBasicPct(store, rates, QUICK_DEFAULTS.basicPct);
    if (fit != null) { store.basicPct = fit; pay = salaryBreakdown(store, rates); }
  }
  if (pay.error) return { error: pay.error };
  const inputs = mergeInputs(pay.inputs);
  const cmp = compareRegimes(inputs, rates);
  const be = breakEven(inputs, rates);
  const tax = { new: cmp.new.tax.total, old: cmp.old.tax.total };
  const better = tax.old < tax.new ? 'old' : 'new';          // a tie goes to the new regime: nothing to prove to the employer
  const inHand = (r) => pay.grossSalary - pay.employeePf - pay.professionalTax - tax[r];
  // the bonus reaches the bank once, carrying its share of the year's tax; the month is the rest
  const paid = pay.variablePaid || 0;
  const bonusNet = (r) => (paid > 0 && pay.grossSalary > 0 ? paid - tax[r] * paid / pay.grossSalary : 0);
  const month = (r) => (inHand(r) - bonusNet(r)) / 12;
  const c = claimed(cmp.old.income, pay);
  const deductionsNow = c.total;
  return {
    ctc, store, pay, cmp, be, tax, better,
    same: tax.old === tax.new,
    saves: Math.abs(tax.old - tax.new),
    inHand: { new: inHand('new'), old: inHand('old'), best: inHand(better) },
    monthly: { new: month('new'), old: month('old'), best: month(better) },
    bonus: { target: pay.variable || 0, paid, payoutPct: pay.payoutPct ?? 100, net: { new: bonusNet('new'), old: bonusNet('old'), best: bonusNet(better) } },
    claimed: c,
    // old-regime deductions, in total, at which the two regimes cost the same
    needed: be.kind === 'need' ? deductionsNow + be.extra : be.kind === 'cushion' ? deductionsNow - be.cushion : null,
    room80c: Math.max(0, LIMIT_80C - Math.min(LIMIT_80C, c.epf)),
  };
}

/** The answer at common CTCs with nothing but the default split: what the page shows before a number is typed. */
export function ladder(rates, ctcs = LADDER_CTCS) {
  return ctcs.map((ctc) => {
    const a = quickAnswer({ ctc }, rates);
    return { ctc, monthly: a.monthly.best, newTax: a.tax.new, oldTax: a.tax.old, better: a.better, saves: a.saves, oldNeeds: a.be.kind === 'need' ? a.needed : null };
  });
}

/**
 * The reverse question: the CTC to ask for so that `wantMonthly` reaches the bank each month.
 *   ctcForInHand(wantMonthly, q, rates) -> { new: { ctc, a }, old: { ctc, a }, best: 'new'|'old' } | null
 * q carries everything else the forward answer takes (bonus, deductions, Basic %, city...). For each
 * regime it finds the smallest CTC, in whole ₹1,000s, whose monthly take-home (before any once-a-year
 * bonus) is at least the target, by bisection on the forward answer itself, so the CTC it names
 * always ties back exactly. Take-home rises with CTC except across the old regime's 87A rebate edge,
 * where the search still lands on a CTC that meets the target.
 */
export function ctcForInHand(wantMonthly, q, rates) {
  const want = num(wantMonthly);
  if (!want) return null;
  const at = (ctc) => quickAnswer({ ...q, ctc }, rates);
  const solve = (r) => {
    const ok = (ctc) => { const a = at(ctc); return a && !a.error && a.monthly[r] >= want - 0.5; };
    // the CTC is at least a year of the take-home (plus a bonus carved out of it)
    let lo = Math.max(100, Math.floor((12 * want + (q.onTop ? 0 : num(q.variable))) / 1000)), hi = lo;
    while (!ok(hi * 1000)) { lo = hi; hi *= 2; if (hi > 1e6) return null; }   // ₹100 crore: no answer
    while (hi - lo > 1) { const mid = Math.floor((lo + hi) / 2); if (ok(mid * 1000)) hi = mid; else lo = mid; }
    return { ctc: hi * 1000, a: at(hi * 1000) };
  };
  const n = solve('new'), o = solve('old');
  if (!n && !o) return null;
  return { new: n, old: o, best: !o || (n && n.ctc <= o.ctc) ? 'new' : 'old' };
}

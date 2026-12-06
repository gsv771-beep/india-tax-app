/**
 * For someone already paying a lot of tax: what the next rupee costs, what the surcharge and its marginal
 * relief are doing, and which of the few things that still lower the tax would lower theirs, by how much.
 * Built on the landing card's answer (quick-engine.js); pure, no DOM.
 *
 *   taxPicture(a, rates) -> { regime, gross, taxable, tax, effectivePct, next, nextPct, surcharge, surchargeRate,
 *                             relief, reliefEndsAt, threshold, toNext, nextThreshold }
 *   levers(q, a, rates, { carMonthly, carLarge, reimbMonthly }) -> [{ id, saves, ... }]
 *   NO_HELP: what does nothing in the regime the person is taxed under
 *
 * Every saving is the tax engine run twice, once as things are and once with the change; nothing here is
 * a rule of thumb. It says what each change would do, not which to make.
 */
import { compareRegimes, mergeInputs } from './tax-engine.js';

// Income-tax Rules, 2026 (from FY 2026-27): an employer-owned or leased car used for both official and
// personal journeys, the employer paying for its running, is a perquisite of ₹5,000 a month (engine up
// to 1.6 litres) or ₹7,000 (above), plus ₹3,000 if a driver is provided. ₹1,800 and ₹2,400 until FY 2025-26.
export const CAR_PERQUISITE = { small: 5000, large: 7000, driver: 3000, fy: 'FY2026-27' };
export const RETIREMENT_CAP = 750000;   // employer PF, NPS and superannuation together; above it is taxed

const STEP = 100000;   // "the next ₹1 lakh"

/** The inputs the card's answer was taxed on, as a fresh copy, with the employer PF counted in the ₹7.5 lakh cap
 *  whether the offer letter puts it inside the CTC or on top (it is paid either way). */
function baseInputs(a) {
  const inp = structuredClone(mergeInputs(a.pay.inputs));
  inp.employer.totalRetirementContribution = 0.12 * a.pay.basic + a.pay.employerNps;
  return inp;
}
const taxOn = (inp, rates, regime) => compareRegimes(inp, rates)[regime].tax.total;
const withGross = (inp, d) => { const x = structuredClone(inp); x.salary.gross = Math.max(0, x.salary.gross + d); return x; };

export function taxPicture(a, rates) {
  const regime = a.better;
  const inp = baseInputs(a);
  const r = compareRegimes(inp, rates)[regime];
  const tax = r.tax.total;
  const gross = a.pay.grossSalary + a.pay.employerNps;
  const taxable = r.income.slabIncome;
  const next = taxOn(withGross(inp, STEP), rates, regime) - tax;
  const table = regime === 'new' ? rates.surcharge.new_regime : rates.surcharge.old_regime;
  const above = table.filter((t) => taxable > t.income_above);
  const threshold = above.length ? above[above.length - 1].income_above : 0;
  const upcoming = table.find((t) => taxable <= t.income_above) || null;
  const relief = r.tax.surchargeRelief || 0;
  // where the relief runs out: the extra salary at which it falls to nothing, found by halving
  let reliefEndsAt = null;
  if (relief > 0) {
    let lo = 0, hi = 2000000;
    while (hi - lo > 2) { const mid = (lo + hi) / 2; const t = compareRegimes(withGross(inp, mid), rates)[regime]; if ((t.tax.surchargeRelief || 0) > 0) lo = mid; else hi = mid; }
    reliefEndsAt = { taxable: Math.round((taxable + hi) / 1000) * 1000, gross: Math.round((gross + hi) / 1000) * 1000 };
  } else if ((r.tax.surcharge || 0) > 0 && threshold > 0) {
    // already past it: the band runs from the threshold to where relief falls to nothing, found by halving
    // between just above the threshold (relief there) and here (none)
    let lo = -(taxable - threshold) + 1000, hi = 0;
    const at = (d) => compareRegimes(withGross(inp, d), rates)[regime].tax.surchargeRelief || 0;
    if (lo < 0 && at(lo) > 0) {
      while (hi - lo > 2) { const mid = (lo + hi) / 2; if (at(mid) > 0) lo = mid; else hi = mid; }
      reliefEndsAt = { taxable: Math.round((taxable + hi) / 1000) * 1000, gross: Math.round((gross + hi) / 1000) * 1000, passed: true };
    }
  }
  return {
    regime, gross, taxable, tax,
    effectivePct: gross > 0 ? (100 * tax) / gross : 0,
    next, nextPct: (100 * next) / STEP,
    surcharge: Math.max(0, (r.tax.surcharge || 0) - relief), surchargeGross: r.tax.surcharge || 0, surchargeRate: r.tax.scRate || 0, relief, reliefEndsAt, threshold,
    // close to a surcharge line from below: how much more taxable income before it applies
    nextThreshold: upcoming ? upcoming.income_above : null,
    toNext: upcoming && upcoming.income_above - taxable <= 300000 ? upcoming.income_above - taxable : null,
  };
}

/**
 * What still lowers the tax, each priced:
 *   nps    corporate NPS raised to the most that is deductible (14% of Basic in the new regime, 10% in the
 *          old), out of the same CTC: the salary paid falls, the tax falls more slowly, the rest goes to NPS
 *   car    a car leased through the employer out of the CTC: the lease comes off taxable salary and only the
 *          perquisite value goes back on
 *   reimb  bills for official phone, internet or travel paid back rather than paid as salary
 */
export function levers(q, a, rates, { carMonthly = 30000, carLarge = false, reimbMonthly = 3000 } = {}) {
  const regime = a.better;
  const inp = baseInputs(a);
  const base = taxOn(inp, rates, regime);
  const out = [];
  const basic = a.pay.basic;

  // corporate NPS: CTC-neutral, so the salary paid falls by the extra and the deduction rises by it
  const maxPct = regime === 'new' ? 14 : 10;
  const nowPct = Math.min(30, +q.employerNpsPct || 0);
  if (basic > 0) {
    const extra = Math.max(0, basic * (maxPct - nowPct) / 100);
    const x = structuredClone(inp);
    x.employer.npsContribution += extra;
    x.employer.totalRetirementContribution += extra;
    const saves = extra > 0 ? base - taxOn(x, rates, regime) : 0;
    const total = 0.12 * basic + basic * Math.max(nowPct, maxPct) / 100;
    out.push({
      id: 'nps', maxPct, nowPct, extra, saves, cashLess: extra - saves, done: nowPct >= maxPct,
      overCap: Math.max(0, total - RETIREMENT_CAP), capTotal: total,
    });
  }

  // a leased car: the lease leaves taxable salary, the perquisite value comes back on
  {
    const lease = Math.max(0, +carMonthly || 0) * 12;
    const perq = (carLarge ? CAR_PERQUISITE.large : CAR_PERQUISITE.small) * 12;
    const saves = lease > perq ? base - taxOn(withGross(inp, -(lease - perq)), rates, regime) : 0;
    out.push({ id: 'car', lease, perq, saves, carLarge: !!carLarge });
  }

  // reimbursements against bills: not salary at all
  {
    const amt = Math.max(0, +reimbMonthly || 0) * 12;
    out.push({ id: 'reimb', amount: amt, saves: amt > 0 ? base - taxOn(withGross(inp, -amt), rates, regime) : 0 });
  }
  return out;
}

/** What does nothing for tax in each regime: the question asked most, answered once. */
export const NO_HELP = {
  new: ['80C (PPF, ELSS, life insurance, home-loan principal)', 'health insurance (80D)', 'your own NPS (80CCD(1B))', 'VPF', 'HRA', 'interest on a home loan for the house you live in', 'leave travel (LTA)'],
  old: [],
};

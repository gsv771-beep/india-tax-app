/**
 * Prepay the home loan, or invest the same money? Two borrowers with the same loan and the same money each month:
 * the EMI, plus `extraYearly` at the end of every year, for the loan's full term.
 *   prepayer   puts the extra into the loan; once it is closed, invests everything the loan no longer takes
 *   investor   keeps paying the EMI and invests the extra every year
 * At the end of the term neither owes anything, so the comparison is simply what each has built, after tax.
 *
 *   prepayOrInvest({ principal, ratePct, years, extraYearly, returnPct, kind: 'equity' | 'fd', tax })
 *   tax: { fdRate (slab rate on FD interest, e.g. 0.3), cess (0.04), ltcgRate (0.125), ltcgExemption (125000) }
 *
 * FD interest is taxed every year at the slab rate plus cess. Equity is taxed once, when sold at the end: long-term
 * gains above the yearly exemption at the long-term rate plus cess (selling a little each year to use the exemption
 * every year would save a little more). Pure; no DOM.
 */
import { simulateLoan } from './loan.js';

function grow(contribs, months, returnPct, kind, tax) {
  const yearly = kind === 'fd' ? (returnPct / 100) * (1 - tax.fdRate * (1 + tax.cess)) : returnPct / 100;
  const r = Math.pow(1 + yearly, 1 / 12) - 1;
  let value = 0, put = 0;
  for (let m = 1; m <= months; m++) { value *= 1 + r; const c = contribs[m] || 0; value += c; put += c; }
  const taxDue = kind === 'equity' ? Math.max(0, value - put - tax.ltcgExemption) * tax.ltcgRate * (1 + tax.cess) : 0;
  return { value: value - taxDue, put, tax: taxDue };
}

export function prepayOrInvest({ principal, ratePct, years, extraYearly, returnPct, kind = 'equity', tax }) {
  const months = Math.round(years * 12);
  const base = simulateLoan({ principal, annualRatePct: ratePct, tenureMonths: months });
  const pre = simulateLoan({ principal, annualRatePct: ratePct, tenureMonths: months, annualPrepay: extraYearly });
  const emi = base.emi;
  // the investor: the extra at every year end
  const investorIn = {};
  for (let y = 1; y <= years; y++) investorIn[12 * y] = extraYearly;
  // the prepayer: the same outflow each month; whatever the loan no longer takes is invested
  const prepayerIn = {};
  const r = ratePct / 1200;
  let bal = principal;
  for (let m = 1; m <= months; m++) {
    let left = emi + (m % 12 === 0 ? extraYearly : 0);
    if (bal > 0.5) {
      const interest = bal * r, pay = Math.min(emi, bal + interest);
      bal -= pay - interest; left -= pay;
      if (m % 12 === 0 && bal > 0.5) { const p = Math.min(extraYearly, bal); bal -= p; left -= p; }
    }
    if (left > 0.5) prepayerIn[m] = left;
  }
  const at = (pct) => ({ investor: grow(investorIn, months, pct, kind, tax), prepayer: grow(prepayerIn, months, pct, kind, tax) });
  const now = at(returnPct);
  // the return at which the two end level: above it investing wins, below it prepaying does
  let lo = 0, hi = 30;
  for (let i = 0; i < 50; i++) { const mid = (lo + hi) / 2; const x = at(mid); if (x.investor.value > x.prepayer.value) hi = mid; else lo = mid; }
  return {
    emi, years,
    loan: { months: base.months, prepaidMonths: pre.months, interest: base.totalInterest, prepaidInterest: pre.totalInterest, interestSaved: base.totalInterest - pre.totalInterest },
    investor: now.investor, prepayer: now.prepayer,
    ahead: now.investor.value > now.prepayer.value ? 'invest' : 'prepay',
    by: Math.abs(now.investor.value - now.prepayer.value),
    breakEvenPct: (lo + hi) / 2,
  };
}

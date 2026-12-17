// For high earners: the next rupee's tax, the surcharge and its marginal relief, and what still lowers
// the tax. Run: node tests/tax-levers.test.mjs. Figures worked out by hand from the FY 2026-27 new-regime
// slabs, the 10% surcharge above ₹50 lakh, its marginal relief, and 4% cess.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { quickAnswer } from '../public/js/quick-engine.js';
import { taxPicture, levers, CAR_PERQUISITE } from '../public/js/tax-levers.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const rates = JSON.parse(readFileSync(path.join(here, '../public/data/tax_rates.json'), 'utf8'));
let failures = 0;
const ok = (name, cond, detail = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? ' (' + detail + ')' : ''}`); if (!c(cond)) failures++; };
const c = (x) => !!x;
const near = (name, a, e, tol = 1) => ok(name, Math.abs(a - e) <= tol, `got ${Math.round(a)}, expected ${Math.round(e)}`);

// new-regime slab tax: nothing to ₹4L, then 5/10/15/20/25% per ₹4L, 30% above ₹24L
const slab = (t) => [[400000, 0], [800000, 0.05], [1200000, 0.1], [1600000, 0.15], [2000000, 0.2], [2400000, 0.25], [Infinity, 0.3]]
  .reduce((s, [to, r], i, a) => { const from = i ? a[i - 1][0] : 0; return s + Math.max(0, Math.min(t, to) - from) * r; }, 0);

// ---- the Reddit case: ₹53 lakh of salary, after the employer's NPS, taxed in the new regime ----
// (these cases are a salary paid in full, so employer PF is set as on top of it: pfInCtc false)
// Basic 0 and no employer contributions, so the gross is exactly the salary
{
  const a = quickAnswer({ ctc: 5300000, basicPct: 10, professionalTax: 0, pfInCtc: false }, rates);
  const p = taxPicture(a, rates);
  ok('new regime', p.regime === 'new');
  near('taxable: ₹53 lakh less the ₹75,000 standard deduction', p.taxable, 5225000);
  const s = slab(5225000);
  near('slab tax ₹11,47,500', s, 1147500);
  near('tax with 10% surcharge and 4% cess: ₹13,12,740 (the post says ~₹13.13 lakh)', p.tax, s * 1.1 * 1.04);
  near('surcharge ₹1,14,750, no relief left at this income', p.surcharge, 114750);
  ok('... no marginal relief here', p.relief === 0);
  near('... it ended at ₹51.61 lakh of taxable income (found even when passed)', p.reliefEndsAt && p.reliefEndsAt.passed && p.reliefEndsAt.taxable, 5161000, 1000);
  near('the next ₹1 lakh costs ₹34,320: 30% × 1.10 × 1.04', p.next, 34320);
  near('... 34.32%', p.nextPct * 100, 3432);
  near('effective: 24.77% of the salary', p.effectivePct * 100, 2477, 1);
}

// ---- inside the marginal relief: taxable ₹51 lakh ----
{
  const a = quickAnswer({ ctc: 5175000, basicPct: 10, professionalTax: 0, pfInCtc: false }, rates);
  const p = taxPicture(a, rates);
  near('taxable ₹51 lakh', p.taxable, 5100000);
  // the tax and surcharge may exceed the tax at ₹50 lakh by no more than the ₹1 lakh above it
  near('relief caps the tax at the ₹50 lakh tax plus the ₹1 lakh above it, with cess', p.tax, (slab(5000000) + 100000) * 1.04);
  ok('relief is being given', p.relief > 0);
  // relief ends where 1.1 × slab(t) = slab(50L) + (t − 50L): 1,188,000 + 0.33x = 1,080,000 + x → x = ₹1,61,194
  near('it runs out at ₹51.61 lakh taxable', p.reliefEndsAt.taxable, 5161000, 1000);
}
{
  // ₹50.25 lakh taxable: the next ₹1 lakh stays inside the relief, so all of it goes in tax, and 4% cess on top
  const p = taxPicture(quickAnswer({ ctc: 5100000, basicPct: 10, professionalTax: 0, pfInCtc: false }, rates), rates);
  near('inside the relief the next ₹1 lakh costs ₹1,04,000: every rupee, plus cess', p.next, 104000, 1);
}

// ---- just below the line ----
{
  const p = taxPicture(quickAnswer({ ctc: 4900000, basicPct: 10, professionalTax: 0, pfInCtc: false }, rates), rates);
  ok('₹48.25 lakh taxable: no surcharge, and ₹1.75 lakh to go before it starts', p.surcharge === 0 && Math.abs(p.toNext - 175000) < 1 && p.nextThreshold === 5000000, String(p.toNext));
  ok('far below: nothing said about the line', taxPicture(quickAnswer({ ctc: 2500000 }, rates), rates).toNext === null);
}

// ---- what still lowers it ----
{
  const q = { ctc: 6000000, basicPct: 50, professionalTax: 0, pfInCtc: false };
  const a = quickAnswer(q, rates);
  const L = Object.fromEntries(levers(q, a, rates, { carMonthly: 40000, reimbMonthly: 4000 }).map((l) => [l.id, l]));
  // corporate NPS at 14% of ₹30 lakh Basic: ₹4.2 lakh off taxable income, at 34.32% (above every line here)
  near('corporate NPS to 14%: ₹4,20,000 a year into NPS', L.nps.extra, 420000);
  // the ₹7.5 lakh cap: employer PF ₹3.6 lakh + NPS ₹4.2 lakh = ₹7.8 lakh, and the ₹30,000 above it is taxed back
  near('... employer PF ₹3.6 lakh and NPS ₹4.2 lakh go ₹30,000 over the ₹7.5 lakh cap', L.nps.overCap, 30000);
  near('... so it cuts the tax by ₹1,33,848 (₹3.9 lakh at 34.32%), not ₹1,44,144', L.nps.saves, 390000 * 0.3432, 10);
  near('... and the cash in hand falls by ₹2,86,152', L.nps.cashLess, 420000 - 390000 * 0.3432, 10);
  // leased car: ₹4.8 lakh a year off salary, ₹60,000 perquisite back on
  near('car lease ₹40,000 a month: ₹4.2 lakh less taxable, tax down ₹1,44,144', L.car.saves, (480000 - 60000) * 0.3432, 10);
  ok('... the perquisite is ₹5,000 a month for a car up to 1.6 litres', L.car.perq === CAR_PERQUISITE.small * 12 && CAR_PERQUISITE.small === 5000);
  near('reimbursements ₹4,000 a month: ₹48,000 off, ₹16,474 less tax', L.reimb.saves, 48000 * 0.3432, 10);
  const done = levers({ ...q, employerNpsPct: 14 }, quickAnswer({ ...q, employerNpsPct: 14 }, rates), rates);
  ok('NPS already at 14%: nothing more from it', done[0].done && done[0].saves === 0);
  const small = levers(q, a, rates, { carMonthly: 4000 })[1];
  ok('a lease below the perquisite value saves nothing', small.saves === 0);
}

console.log(failures ? `\n${failures} failure(s)` : '\nAll tax-lever tests passed');
process.exit(failures ? 1 : 0);

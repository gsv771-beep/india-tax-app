// The quick answer: CTC in, in-hand and regime out. Run: node tests/quick.test.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { quickAnswer, ladder, LADDER_CTCS, ctcForInHand } from '../public/js/quick-engine.js';
import { salaryBreakdown } from '../public/js/salary.js';
import { compareRegimes } from '../public/js/tax-engine.js';
import { salaryMonthly } from '../public/js/budget-sync.js';
import { emptyProfile, fromSalaryStore, toSalaryStore, toTaxInputs } from '../public/engine/profile.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const rates = JSON.parse(readFileSync(path.join(here, '../public/data/tax_rates.json'), 'utf8'));
let failures = 0;
const ok = (name, cond, detail = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? ' (' + detail + ')' : ''}`); if (!cond) failures++; };
const near = (name, a, e, tol = 1) => ok(name, Math.abs(a - e) <= tol, `got ${Math.round(a)}, expected ${Math.round(e)}`);

ok('no CTC -> no answer', quickAnswer({ ctc: 0 }, rates) === null);

// agrees with the in-hand salary calculator at its own defaults, so the link from one to the other shows the same figure
{
  const a = quickAnswer({ ctc: 1800000 }, rates);
  const s = salaryBreakdown({ ctc: 1800000, basicPct: 50, hraPct: 50, conveyance: 0, variable: 0, variableInCtc: 'ctc', variableMonthly: 'yearly', includeEmployerPf: true, includeGratuity: false, employerNpsPct: 0, professionalTax: 2400, city: 'Other', rentPaid: 0, other80c: 0, nps1b: 0, healthSelf: 0, ageBand: 'below_60', regime: 'best' }, rates);
  near('18L: monthly in-hand equals the salary calculator', a.monthly.best, s.monthly);
  near('18L: new-regime tax equals the salary calculator', a.tax.new, s.cmp.new.tax.total);
  ok('18L with nothing but PF: the new regime wins', a.better === 'new' && a.saves > 0, `saves ${a.saves}`);
  near('18L: PF alone is what counts in the old regime', a.claimed.total, a.pay.employeePf);
  near('18L: 80C room is 1.5 lakh less PF', a.room80c, 150000 - a.pay.employeePf);
  ok('18L: a finish line exists above what is claimed', a.needed > a.claimed.total, `needed ${a.needed}`);
}

// the finish line is where the regimes cross: at it the old regime ties or wins, a little short of it new wins
{
  const base = quickAnswer({ ctc: 1800000 }, rates);
  const full = { homeLoanInterest: 200000, other80c: base.room80c, healthSelf: 25000, nps1b: 50000, city: 'Mumbai' };
  const capped = quickAnswer({ ctc: 1800000, ...full }, rates);
  near('every capped deduction but rent counts 4.25 lakh at 18L', capped.claimed.total, 425000);
  near('health cover above the 80D cap counts only the cap', quickAnswer({ ctc: 1800000, healthSelf: 200000 }, rates).claimed.health, 25000);
  // the rest has to come from the HRA exemption: rent minus 10% of Basic, in a metro
  const hraNeeded = base.needed - capped.claimed.total;
  const rentMonthly = Math.ceil((hraNeeded + 0.1 * base.pay.basic) / 12);
  const at = quickAnswer({ ctc: 1800000, ...full, rentMonthly }, rates);
  ok('deductions at the finish line: the old regime ties or wins', at.tax.old <= at.tax.new, `old ${at.tax.old} new ${at.tax.new}, claimed ${Math.round(at.claimed.total)} of ${Math.round(base.needed)}`);
  near('the finish line does not move as deductions are added', at.needed, base.needed, 2);
  const under = quickAnswer({ ctc: 1800000, ...full, rentMonthly: rentMonthly - 2000 }, rates);
  ok('24,000 a year short of it: the new regime still wins', under.better === 'new', `old ${under.tax.old} new ${under.tax.new}`);
}

// rent in a metro, a home loan and every deduction: the old regime wins at 18L (80C filled to ₹1.5 lakh over the ₹1,08,000 PF)
{
  const a = quickAnswer({ ctc: 1800000, rentMonthly: 30000, city: 'Mumbai', homeLoanInterest: 200000, other80c: 42000, healthSelf: 25000, nps1b: 50000 }, rates);
  ok('rent + home loan + full 80C, 80D and NPS: old regime wins', a.better === 'old', `old ${a.tax.old} new ${a.tax.new}`);
  ok('HRA exemption is counted for rent in a metro', a.claimed.hra > 0, `hra ${a.claimed.hra}`);
  ok('home-loan interest is capped at 2 lakh', quickAnswer({ ctc: 1800000, homeLoanInterest: 500000 }, rates).claimed.homeLoan === 200000);
  ok('rent alone does not flip 18L', quickAnswer({ ctc: 1800000, rentMonthly: 25000, city: 'Mumbai' }, rates).better === 'new');
}

// low incomes: no tax in either regime, and the answer says so rather than inventing a saving
{
  const a = quickAnswer({ ctc: 500000 }, rates);
  ok('5L: no tax either way', a.tax.new === 0 && a.tax.old === 0 && a.same);
  ok('6L: no tax in the new regime', quickAnswer({ ctc: 600000 }, rates).tax.new === 0);
  const b = quickAnswer({ ctc: 1200000 }, rates);
  ok('12L: no tax in the new regime after the rebate', b.tax.new === 0 && b.tax.old > 0 && b.better === 'new');
}

// a Basic share that breaks the split is reported, not computed
ok('Basic of 80% with PF and gratuity: components exceed CTC is reported', !!quickAnswer({ ctc: 1000000, basicPct: 80, hraPct: 50 }, rates).error);

// saved to the profile, the same figures give the same answer on the tax page and the salary page
{
  const q = { ctc: 1800000, rentMonthly: 25000, city: 'Mumbai', homeLoanInterest: 200000, other80c: 63600, healthSelf: 25000, nps1b: 50000 };
  const a = quickAnswer(q, rates);
  const p = fromSalaryStore(emptyProfile(), { ...a.store, regime: a.better }, a.pay);
  p.tax.homeLoanInterest = q.homeLoanInterest;
  const onTaxPage = compareRegimes(toTaxInputs(p), rates);
  near('tax page, old regime: same tax as the quick answer', onTaxPage.old.tax.total, a.tax.old);
  near('tax page, new regime: same tax as the quick answer', onTaxPage.new.tax.total, a.tax.new);
  const onSalaryPage = salaryBreakdown(toSalaryStore(p), rates);
  ok('salary page picks the same regime', onSalaryPage.regime === a.better, onSalaryPage.regime);
  near('salary page: same monthly in-hand', onSalaryPage.monthly, a.monthly.best);
  ok('professional tax defaults to 2,400 in a new profile', emptyProfile().tax.professionalTax === 2400);
  near('the budget takes the same monthly in-hand from the saved profile', salaryMonthly(p, rates), a.monthly.best);
  ok('no salary, no budget income', salaryMonthly(emptyProfile(), rates) === 0);
}

// the table shown before anything is typed
{
  const rows = ladder(rates);
  ok('ladder has one row per common CTC', rows.length === LADDER_CTCS.length);
  ok('ladder in-hand rises with CTC', rows.every((r, i) => i === 0 || r.monthly > rows[i - 1].monthly));
  ok('ladder: the new regime is never dearer with nothing but PF', rows.every((r) => r.newTax <= r.oldTax));
  const r18 = rows.find((r) => r.ctc === 1800000);
  near('ladder row for 18L matches the answer for 18L', r18.monthly, quickAnswer({ ctc: 1800000 }, rates).monthly.best);
  near('ladder "old wins only above" is the same finish line as the meter', r18.oldNeeds, quickAnswer({ ctc: 1800000 }, rates).needed);
}

// ---- a bonus inside the CTC: the month leaves it out, the year keeps it ----
{
  const plain = quickAnswer({ ctc: 8000000 }, rates), withBonus = quickAnswer({ ctc: 8000000, variable: 1500000 }, rates);
  ok('a bonus at target does not change the tax', plain.tax.new === withBonus.tax.new && plain.tax.old === withBonus.tax.old);
  ok('a bonus at target does not change the take-home for the year', Math.abs(plain.inHand.best - withBonus.inHand.best) < 1);
  ok('the monthly figure leaves the once-a-year bonus out', withBonus.monthly.best < plain.monthly.best);
  ok('month x 12 + bonus after tax = the year', Math.abs(12 * withBonus.monthly.best + withBonus.bonus.net.best - withBonus.inHand.best) < 1);
  const hi = quickAnswer({ ctc: 8000000, variable: 1500000, payoutPct: 120 }, rates);
  ok('a 120% payout raises the year and the tax, not the month much', hi.inHand.best > withBonus.inHand.best && hi.tax.new > withBonus.tax.new && hi.bonus.paid === 1800000);
}

// ---- corporate NPS through payroll (80CCD(2)): out of the CTC, deductible in both regimes, capped ----
{
  const plain = quickAnswer({ ctc: 2500000 }, rates), nps = quickAnswer({ ctc: 2500000, employerNpsPct: 10 }, rates);
  near('25L with 10% employer NPS: ₹1,25,000 goes to NPS', nps.pay.employerNps, 125000);
  near('... new-regime tax falls to ₹2,47,000 (taxable ₹21.5 lakh: ₹25 lakh less ₹1.5 lakh employer PF, less the ₹75,000 standard deduction)', nps.tax.new, 247000);
  near('... and ₹1,52,133 a month reaches the bank', nps.monthly.new, 1825600 / 12);
  ok('... the old-regime tax falls too', nps.tax.old < plain.tax.old);
  ok('... CTC = NPS + employer PF + your PF + professional tax + tax + in hand', Math.abs(2500000 - nps.pay.employerNps - nps.pay.employerPf - nps.pay.employeePf - nps.pay.professionalTax - nps.tax.new - nps.inHand.new) < 1);
  const over = quickAnswer({ ctc: 2500000, employerNpsPct: 20 }, rates), cap14 = quickAnswer({ ctc: 2500000, employerNpsPct: 14 }, rates);
  ok('above 14% of Basic the new regime gives no more relief: the tax stays the same', over.tax.new === cap14.tax.new, `${over.tax.new} vs ${cap14.tax.new}`);
  near('... while the extra 6% of Basic still leaves the monthly pay', cap14.monthly.new - over.monthly.new, 0.06 * 1250000 / 12);
}

// ---- the reverse question: the CTC to ask for, for a take-home you want ----
{
  for (const want of [50000, 100000, 168983, 200000, 350000]) {
    const r = ctcForInHand(want, {}, rates);
    const [n, below] = [r.new, quickAnswer({ ctc: r.new.ctc - 1000 }, rates)];
    ok(`₹${want} a month: the named CTC reaches it, ₹1,000 less does not (new regime)`, n.a.monthly.new >= want - 0.5 && below.monthly.new < want, `ctc ${n.ctc} gives ${Math.round(n.a.monthly.new)}, ${n.ctc - 1000} gives ${Math.round(below.monthly.new)}`);
    ok(`₹${want} a month: the old regime needs at least as much CTC with no deductions`, r.old.ctc >= r.new.ctc && r.best === 'new');
  }
  ok('round trip: ₹1,59,842 a month asks for ₹25 lakh', ctcForInHand(159842, {}, rates).new.ctc === 2500000);
  const withBonus = ctcForInHand(150000, { variable: 300000 }, rates), plain = ctcForInHand(150000, {}, rates);
  ok('a bonus inside the CTC raises the CTC to ask for, by about the bonus', withBonus.new.ctc > plain.new.ctc + 250000 && withBonus.new.a.monthly.new >= 149999.5);
  const deductions = { rentMonthly: 40000, city: 'Mumbai', other80c: 150000, homeLoanInterest: 200000, healthSelf: 25000, nps1b: 50000 };
  const d = ctcForInHand(150000, deductions, rates);
  ok('with big deductions the old regime can need the lower CTC', d.old.ctc < ctcForInHand(150000, {}, rates).old.ctc);
  ok('nothing wanted, no answer', ctcForInHand(0, {}, rates) === null);
}

// ---- employer PF and gratuity: PF inside the CTC by default (most offer letters), gratuity only when ticked ----
{
  const d = quickAnswer({ ctc: 2500000 }, rates);
  near('default: employer PF is inside the CTC, 12% of the ₹12.5 lakh Basic', d.pay.employerPf, 150000);
  near('... so ₹23,50,000 is paid as salary', d.pay.grossSalary, 2350000);
  ok('... gratuity is not taken off unless it is ticked', d.pay.gratuity === 0);
  // the benchmark's independent key (benchmark/key.mjs): 25 LPA, employer PF inside, ₹2,400 professional tax
  near('25 LPA: new-regime tax ₹2,79,500', d.tax.new, 279500);
  near('25 LPA: ₹1,59,842 a month in hand', d.monthly.new, 1918100 / 12);
  const top = quickAnswer({ ctc: 2500000, pfInCtc: false }, rates);
  ok('PF on top when unticked: nothing taken off for it', top.pay.employerPf === 0);
  near('... so all ₹25 lakh is paid as salary', top.pay.grossSalary, 2500000);
  near('... ₹1,68,983 a month in hand, as before December 2026', top.monthly.new, 168983, 1);
  const gratOnly = quickAnswer({ ctc: 2500000, pfInCtc: false, gratuityInCtc: true }, rates);
  near('gratuity alone inside the CTC: 4.81% of Basic', gratOnly.pay.gratuity, 60125);
  ok('... with employer PF on top', gratOnly.pay.employerPf === 0);
  near('... so ₹24,39,875 is paid as salary', gratOnly.pay.grossSalary, 2439875);
  const both = quickAnswer({ ctc: 2500000, gratuityInCtc: true }, rates);
  near('both inside: ₹22,89,875 is paid as salary', both.pay.grossSalary, 2289875);
  ok('... each one in the CTC leaves less in hand', both.monthly.best < d.monthly.best && d.monthly.best < top.monthly.best && gratOnly.monthly.best < top.monthly.best);
  ok('... CTC = employer PF + gratuity + your PF + professional tax + tax + in hand', Math.abs(2500000 - both.pay.employerPf - both.pay.gratuity - both.pay.employeePf - both.pay.professionalTax - both.tax.new - both.inHand.new) < 1);
  ok('... and the CTC to ask for rises with each', ctcForInHand(150000, { gratuityInCtc: true }, rates).new.ctc > ctcForInHand(150000, {}, rates).new.ctc && ctcForInHand(150000, {}, rates).new.ctc > ctcForInHand(150000, { pfInCtc: false }, rates).new.ctc);
}

// ---- a large variable part inside the CTC: the largest Basic that fits, never an error, never a jump ----
{
  let prev = Infinity, smooth = true, all = true;
  for (let v = 10; v <= 40; v++) {
    const a = quickAnswer({ ctc: 2500000, variable: 25000 * v }, rates);
    if (!a || a.error) { all = false; break; }
    if (a.monthly.new > prev + 0.5) smooth = false;
    prev = a.monthly.new;
  }
  ok('10% to 40% variable inside the CTC: every one works', all);
  ok('... and the monthly pay falls steadily as the variable part grows', smooth);
  ok('a Basic you typed that does not fit still says so', !!quickAnswer({ ctc: 2500000, variable: 625000, basicPct: 60 }, rates).error);
}

console.log(failures ? `\n${failures} failure(s)` : '\nAll quick-answer tests passed');
process.exit(failures ? 1 : 0);

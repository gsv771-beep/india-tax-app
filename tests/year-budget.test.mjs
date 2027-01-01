// The year's budget: twelve months, a pot for the bills that do not come every month, and the salary
// behind it. Run: node tests/year-budget.test.mjs. Expected figures are worked out by hand.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { planYear, planMonths, billMonths, moneyDates, defaultBills, salaryYear } from '../public/engine/year-budget.js';
import { salaryBreakdown } from '../public/engine/salary-split.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const rates = JSON.parse(readFileSync(path.join(here, '../public/data/tax_rates.json'), 'utf8'));
let failures = 0;
const ok = (name, cond, detail = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? ' (' + detail + ')' : ''}`); if (!cond) failures++; };
const eq = (name, a, e) => ok(name, a === e, `got ${a}, expected ${e}`);

// ---- the twelve months ----
{
  const cal = planMonths('calendar', 2027), fy = planMonths('fy', 2027);
  ok('a calendar year runs Jan to Dec 2027', cal[0].month === 1 && cal[0].year === 2027 && cal[11].month === 12 && cal[11].year === 2027);
  ok('a financial year runs Apr 2027 to Mar 2028', fy[0].month === 4 && fy[0].year === 2027 && fy[8].month === 12 && fy[9].month === 1 && fy[9].year === 2028 && fy[11].month === 3);
  eq('a bill twice a year from April falls in April and October', billMonths({ month: 4, repeat: 'twice' }).join(), '4,10');
  eq('a quarterly bill from November wraps round', billMonths({ month: 11, repeat: 'quarterly' }).join(), '11,2,5,8');
  eq('a yearly bill falls once', billMonths({ month: 7 }).join(), '7');
}

// ---- bills spread evenly: the pot takes a twelfth a month ----
{
  const r = planYear({ span: 'calendar', year: 2027, takeHome: 100000, spend: 50000, invest: 20000, bills: [{ name: 'Fees', amount: 60000, month: 6, repeat: 'twice' }] });
  // ₹1,20,000 a year due in June and December: (60,000 / 6) and (1,20,000 / 12) both give ₹10,000
  eq('bills a year', r.billsYear, 120000);
  eq('set aside ₹10,000 a month', r.setAside, 10000);
  eq('the pot is empty at the end of the year', r.endPot, 0);
  ok('and never goes below nothing', r.months.every((m) => m.pot >= 0));
  eq('free each month: 1,00,000 - 50,000 - 20,000 - 10,000', r.months[0].free, 20000);
  eq('free over the year', r.totals.free, 240000);
  eq('without the pot, June is the month that breaks', r.tightest.month, 6);
  eq('... by ₹30,000', r.tightest.freeNoPot, -30000);
  eq('a twelfth is enough here, so nothing is short', r.shortIfSteady, 0);
}

// ---- bills that come early need more than a twelfth ----
{
  const r = planYear({ span: 'calendar', year: 2027, takeHome: 100000, spend: 40000, bills: [{ name: 'Health insurance', amount: 36000, month: 2 }, { name: 'Diwali', amount: 24000, month: 10 }] });
  // ₹60,000 a year; a twelfth is ₹5,000, but ₹36,000 is due in February: 36,000 / 2 = ₹18,000 a month
  eq('the steady twelfth', r.steady, 5000);
  eq('set aside ₹18,000 a month', r.setAside, 18000);
  eq('the twelfth would leave the pot ₹26,000 short', r.shortIfSteady, 26000);
  eq('... in February', r.shortMonth.month, 2);
  eq('₹1,56,000 is left in the pot at the end (12 x 18,000 - 60,000)', r.endPot, 156000);
  const buffer = planYear({ span: 'calendar', year: 2027, takeHome: 100000, spend: 40000, potStart: 26000, bills: [{ name: 'Health insurance', amount: 36000, month: 2 }, { name: 'Diwali', amount: 24000, month: 10 }] });
  // with ₹26,000 already there: max((36,000-26,000)/2, (60,000-26,000)/10, (60,000-26,000)/12) = 5,000
  eq('with ₹26,000 already kept aside, ₹5,000 a month is enough', buffer.setAside, 5000);
  ok('... and the pot still never goes below nothing', buffer.months.every((m) => m.pot >= 0));
}

// ---- a set-aside is rounded up to ₹100 ----
eq('₹10,001 a year of bills in December needs ₹900 a month', planYear({ takeHome: 50000, bills: [{ amount: 10001, month: 12 }] }).setAside, 900);
eq('no bills, nothing set aside', planYear({ takeHome: 50000, spend: 10000 }).setAside, 0);

// ---- the hike and the bonus land in their months ----
{
  const r = planYear({ span: 'calendar', year: 2027, takeHome: 100000, takeHomeAfter: 108000, hikeMonth: 4, bonusNet: 150000, bonusMonth: 3 });
  eq('January pays the old take-home', r.months[0].income, 100000);
  eq('March adds the bonus', r.months[2].income, 250000);
  eq('April pays the new one', r.months[3].income, 108000);
  ok('the hike is marked in April', r.months[3].hike && !r.months[2].hike);
  eq('the year: 3 x 1,00,000 + 9 x 1,08,000 + 1,50,000', r.totals.income, 300000 + 972000 + 150000);
  const fy = planYear({ span: 'fy', year: 2027, takeHome: 100000, takeHomeAfter: 108000, hikeMonth: 4 });
  ok('in a financial year a hike from April covers all twelve months', fy.months.every((m) => m.income === 108000));
  const flat = planYear({ span: 'calendar', year: 2027, takeHome: 100000, hikeMonth: 7 });
  ok('with no hike nothing changes, whatever the month', flat.months.every((m) => m.income === 100000) && !flat.hikeMonth);
}

// ---- a year that does not add up says so ----
{
  const r = planYear({ takeHome: 50000, spend: 45000, invest: 10000, bills: [{ amount: 24000, month: 12 }] });
  ok('free over the year is negative', r.totals.free < 0, String(r.totals.free));
  ok('every month is short', r.shortMonths.length === 12);
}

// ---- the salary behind it ----
{
  const store = { ctc: 1800000, basicPct: 40, hraPct: 50, includeEmployerPf: true, includeGratuity: true, professionalTax: 2400, city: 'Other', regime: 'new' };
  const s = salaryYear(store, rates);
  const b = salaryBreakdown(store, rates);
  ok('with no variable pay, the monthly take-home is the in-hand calculator’s', Math.abs(s.monthly - Math.round(b.monthly)) <= 1, `${s.monthly} vs ${Math.round(b.monthly)}`);
  const withBonus = salaryYear(store, rates, { bonus: 100000 });
  // at ₹18 lakh CTC the new regime's top slab reached is 20%: ₹1 lakh more is taxed ₹20,000 plus 4% cess
  ok('a ₹1 lakh bonus at ₹18 lakh bears the 20% slab plus cess', Math.abs(withBonus.bonusTax - 20800) <= 1, String(withBonus.bonusTax));
  eq('... so ₹79,200 lands', withBonus.bonusNet, 79200);
  const hiked = salaryYear(store, rates, { hikePct: 10 });
  const b2 = salaryBreakdown({ ...store, ctc: 1980000 }, rates);
  ok('after a 10% hike, the take-home is the in-hand calculator’s at ₹19.8 lakh', Math.abs(hiked.monthlyAfter - Math.round(b2.monthly)) <= 1);
  ok('... and rises less than 10%, because the extra pay is taxed at the top slab', hiked.monthlyAfter < s.monthly * 1.1);
  eq('no salary, no answer', salaryYear({ ctc: 0 }, rates), null);
  // variable pay already in the salary is kept out of the month and taxed as the bonus
  const v = salaryYear({ ...store, variable: 200000, variableInCtc: 'ctc' }, rates, { bonus: 200000 });
  ok('saved variable pay is reported so it can stand in for the bonus', v.variablePaid === 200000);
  const fixedOnly = salaryBreakdown({ ...store, variable: 200000, variableInCtc: 'ctc' }, rates);
  ok('month plus bonus is the whole year’s in-hand', Math.abs(v.monthly * 12 + v.bonusNet - fixedOnly.annual) <= 12, `${v.monthly * 12 + v.bonusNet} vs ${Math.round(fixedOnly.annual)}`);
}

// ---- dates and defaults ----
{
  ok('31 July names the return for 2026-27 in 2027', moneyDates(7, 2027).some((d) => /2026-27/.test(d.text)));
  ok('1 April starts 2027-28', moneyDates(4, 2027).some((d) => /2027-28/.test(d.text)));
  ok('31 March closes 2027-28 in a plan that runs into 2028', moneyDates(3, 2028).some((d) => d.day === '31' && /2027-28/.test(d.text)));
  ok('15 December is advance tax for the tax year it falls in', moneyDates(12, 2027).some((d) => /2027-28/.test(d.text)));
  ok('the default bills come empty, so nothing is counted until typed', defaultBills().length >= 6 && defaultBills().every((b) => b.amount === ''));
  eq('empty default bills add nothing', planYear({ takeHome: 50000, bills: defaultBills() }).billsYear, 0);
}

console.log(failures ? `\n${failures} failure(s)` : '\nAll year-budget tests passed');
if (failures) process.exit(1);

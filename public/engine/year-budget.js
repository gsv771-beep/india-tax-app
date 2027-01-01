/**
 * The year's budget, month by month. Pure (no DOM); used by js/year-budget.js and tests/year-budget.test.mjs.
 *
 * A monthly budget balances in an ordinary month and breaks in the month the health-insurance premium,
 * the school fees and Diwali land. This plans twelve months at once: the take-home each month (with a
 * hike from a chosen month and a bonus in another), the regular spending and investing, and the bills
 * that do not come every month. Those bills are paid from a pot filled by the same amount every month.
 *
 * The amount is the smallest steady one that never lets the pot run dry, given what is already in it:
 *   setAside = max over k of (bills due in the first k months - pot at the start) / k
 * which is the year's bills / 12 when they are spread out, and more when they come early (a premium in
 * February cannot be paid from two months of saving).
 *
 *   planYear(st) -> { months: [...12], totals, bills, steady, setAside, shortIfSteady, shortMonth, endPot,
 *                     tightest, shortMonths, savingsRate }
 */

import { salaryBreakdown } from './salary-split.js';
import { compareRegimes } from '../js/tax-engine.js';

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const MON = MONTHS.map((m) => m.slice(0, 3));
export const REPEATS = { once: 'Once a year', twice: 'Twice, six months apart', quarterly: 'Every quarter' };

const num = (v) => (Number.isFinite(+v) ? Math.max(0, +v) : 0);
const clampMonth = (m, d) => (Number.isInteger(+m) && +m >= 1 && +m <= 12 ? +m : d);
const up100 = (x) => (x > 0 ? Math.ceil(x / 100 - 1e-9) * 100 : 0);

/** The twelve months of the plan: a calendar year from January, or a financial year from April. */
export function planMonths(span, year) {
  const y = +year || new Date().getFullYear();
  const startMonth = span === 'fy' ? 4 : 1;
  return Array.from({ length: 12 }, (_, i) => {
    const m = ((startMonth - 1 + i) % 12) + 1;
    return { month: m, year: y + (startMonth - 1 + i >= 12 ? 1 : 0) };
  });
}

/** The calendar months a bill falls in. */
export function billMonths(bill) {
  const m = clampMonth(bill.month, 1);
  const step = bill.repeat === 'quarterly' ? 3 : bill.repeat === 'twice' ? 6 : 12;
  const out = [];
  for (let k = 0; k < 12; k += step) out.push(((m - 1 + k) % 12) + 1);
  return out;
}

/**
 * st: { span: 'calendar' | 'fy', year, takeHome, takeHomeAfter, hikeMonth, bonusNet, bonusMonth,
 *       spend, invest, potStart, bills: [{ name, amount, month, repeat }] }
 * takeHome is what lands a month before the hike, takeHomeAfter from the hike month on (the same when
 * there is no hike). Every amount is in rupees; a bill's amount is what is paid each time it falls due.
 */
export function planYear(st) {
  const seq = planMonths(st.span, st.year);
  const takeHome = num(st.takeHome);
  const after = st.takeHomeAfter === '' || st.takeHomeAfter == null ? takeHome : num(st.takeHomeAfter);
  const hikeMonth = clampMonth(st.hikeMonth, 4);
  const hikeAt = after !== takeHome ? seq.findIndex((s) => s.month === hikeMonth) : -1;
  const bonusNet = num(st.bonusNet), bonusMonth = clampMonth(st.bonusMonth, 3);
  const spend = num(st.spend), invest = num(st.invest), potStart = num(st.potStart);
  const bills = (st.bills || []).filter((b) => num(b.amount) > 0).map((b) => ({ name: String(b.name || '').trim() || 'A bill', amount: Math.round(num(b.amount)), months: billMonths(b) }));

  // what falls due in each month of the plan, in order
  const dueIn = seq.map((s) => bills.filter((b) => b.months.includes(s.month)).map((b) => ({ name: b.name, amount: b.amount })));
  const billTotals = dueIn.map((d) => d.reduce((a, b) => a + b.amount, 0));
  const billsYear = billTotals.reduce((a, b) => a + b, 0);

  // the smallest steady amount that keeps the pot at or above nothing, month after month
  let cum = 0, need = 0;
  billTotals.forEach((t, i) => { cum += t; need = Math.max(need, (cum - potStart) / (i + 1)); });
  const setAside = billsYear > 0 ? up100(need) : 0;
  // what the plain "a twelfth a month" would leave you short, and when
  const steady = billsYear / 12;
  let pot = potStart, worst = 0, shortMonth = null;
  billTotals.forEach((t, i) => { pot += steady - t; if (pot < worst - 0.5) { worst = pot; shortMonth = i; } });

  pot = potStart;
  const months = seq.map((s, i) => {
    const income = Math.round((hikeAt >= 0 && i >= hikeAt ? after : takeHome) + (s.month === bonusMonth ? bonusNet : 0));
    pot += setAside - billTotals[i];
    return {
      ...s, label: `${MON[s.month - 1]} ${s.year}`, income, spend, invest,
      bonus: s.month === bonusMonth && bonusNet > 0 ? Math.round(bonusNet) : 0,
      hike: hikeAt === i,
      bills: dueIn[i], billTotal: billTotals[i], setAside, pot: Math.round(pot),
      free: income - spend - invest - setAside,              // with the pot: what is genuinely yours that month
      freeNoPot: income - spend - invest - billTotals[i],    // without it: the month as the bank account sees it
    };
  });
  const sum = (k) => months.reduce((a, m) => a + m[k], 0);
  const totals = { income: sum('income'), spend: sum('spend'), invest: sum('invest'), bills: billsYear, setAside: setAside * 12, free: sum('free') };
  const tightest = months.reduce((w, m) => (m.freeNoPot < w.freeNoPot ? m : w), months[0]);
  const saved = totals.invest + Math.max(0, totals.free) + Math.max(0, potStart + setAside * 12 - billsYear);
  return {
    months, totals, bills, billsYear, potStart,
    steady: Math.round(steady), setAside,
    shortIfSteady: Math.round(-worst), shortMonth: shortMonth == null ? null : months[shortMonth],
    endPot: Math.round(potStart + setAside * 12 - billsYear),
    tightest,
    shortMonths: months.filter((m) => m.free < 0),
    savingsRate: totals.income > 0 ? saved / totals.income : 0,
    hikeMonth: hikeAt >= 0 ? months[hikeAt] : null,
  };
}

/**
 * The dates in a month that cost money or need a decision, for a salaried person. Tax years run April
 * to March and are named like 2026-27. Advance-tax dates matter only to someone who owes more than
 * ₹10,000 beyond the TDS taken from pay (rent, interest, gains, freelance work).
 */
export function moneyDates(month, year) {
  const ty = (start) => `${start}-${String((start + 1) % 100).padStart(2, '0')}`;
  const cur = month >= 4 ? ty(year) : ty(year - 1);   // the tax year this month belongs to
  const next = ty(year), prev = ty(year - 1);
  const D = {
    1: [{ day: '', text: `Proof of rent, 80C and other investments to your employer, usually asked for this month or next, for ${prev}`, kind: 'tax' }],
    2: [{ day: '1', text: `Union Budget: tax slabs for ${next} can change from 1 April`, kind: 'info' }],
    3: [
      { day: '15', text: `Last advance-tax instalment for ${prev}, if you owe over ₹10,000 beyond TDS`, kind: 'maybe' },
      { day: '31', text: `Last day for old-regime tax-saving investments for ${prev}; PPF and SSY need their minimum deposit by now`, kind: 'tax' },
    ],
    4: [{ day: '1', text: `Tax year ${next} begins: tell your employer your regime (the new regime applies unless you choose the old)`, kind: 'tax' }],
    6: [
      { day: '15', text: `Form 16 for ${prev} from your employer; first advance-tax instalment (15%) for ${cur} if you owe it`, kind: 'maybe' },
    ],
    7: [{ day: '31', text: `Income tax return for ${prev} due, for most salaried people`, kind: 'tax' }],
    9: [{ day: '15', text: `Advance tax, 45% of ${cur}, if you owe it`, kind: 'maybe' }],
    12: [{ day: '15', text: `Advance tax, 75% of ${cur}, if you owe it`, kind: 'maybe' }],
  };
  return D[month] || [];
}

/** The bills most households forget when they budget one month at a time, with the month they usually land. */
export function defaultBills() {
  return [
    { name: 'Health insurance premium', month: 4, repeat: 'once', hint: '25,000' },
    { name: 'Term life insurance premium', month: 4, repeat: 'once', hint: '15,000' },
    { name: 'Car or bike insurance', month: 8, repeat: 'once', hint: '12,000' },
    { name: 'School fees', month: 4, repeat: 'twice', hint: '60,000' },
    { name: 'Diwali and festivals', month: 10, repeat: 'once', hint: '40,000' },
    { name: 'Holiday', month: 5, repeat: 'once', hint: '80,000' },
    { name: 'Weddings and gifts', month: 12, repeat: 'once', hint: '30,000' },
    { name: 'Property tax and society charges', month: 5, repeat: 'once', hint: '10,000' },
    { name: 'Phone, laptop and repairs', month: 9, repeat: 'once', hint: '30,000' },
  ].map((b) => ({ ...b, amount: '' }));
}

/**
 * The take-home a saved salary gives before and after a hike, and what a bonus leaves after tax.
 * The bonus bears the tax it adds on top of the salary (the marginal tax), not an average share, so
 * "what lands" is honest: at ₹18 lakh a bonus of ₹1 lakh is taxed at the 20% slab plus cess. Variable
 * pay already in the salary is kept apart the same way, and the regime is the one the salary uses.
 * Every tax is worked out on the current year's slabs; the next year's are not known until the Budget.
 *   salaryYear(store, rates, { hikePct, bonus, bonusAfterHike }) -> { monthly, monthlyAfter, bonusNet, bonusTax, regime } | null
 */
export function salaryYear(store, rates, { hikePct = 0, bonus = 0, bonusAfterHike = false } = {}) {
  if (!store || !(+store.ctc > 0) || !rates) return null;
  const at = (ctc) => {
    const r = salaryBreakdown({ ...store, ctc }, rates);
    if (r.error) return null;
    const taxOn = (gross) => {
      const inp = { ...r.inputs, salary: { ...r.inputs.salary, gross } };
      return compareRegimes(inp, rates)[r.regime].tax.total;
    };
    const baseGross = r.inputs.salary.gross - r.variablePaid;
    const baseTax = taxOn(baseGross);
    const monthly = (r.grossSalary - r.variablePaid - r.employeePf - r.professionalTax - baseTax) / 12;
    return { r, taxOn, baseGross, baseTax, monthly };
  };
  const now = at(+store.ctc);
  if (!now) return null;
  const hiked = +hikePct > 0 ? at(Math.round(+store.ctc * (1 + +hikePct / 100))) : now;
  const base = (bonusAfterHike && hiked) || now;
  const b = Math.max(0, +bonus || 0);
  const bonusTax = b > 0 ? base.taxOn(base.baseGross + b) - base.baseTax : 0;
  return {
    monthly: Math.round(now.monthly), monthlyAfter: Math.round((hiked || now).monthly),
    bonusNet: Math.round(b - bonusTax), bonusTax: Math.round(bonusTax), regime: now.r.regime,
    variablePaid: Math.round(now.r.variablePaid), ctc: +store.ctc,
  };
}

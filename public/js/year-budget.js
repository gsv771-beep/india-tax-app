/**
 * The year's budget: twelve months planned at once, so the bills that do not come every month (the
 * insurance premiums, school fees, Diwali, the holiday) stop wrecking the months they land in. The
 * take-home comes from the saved salary (with a hike from a chosen month and a bonus taxed at the
 * slab it reaches), the regular spending and investing from the savings calculator, and the answer is
 * one figure: what to put aside every month so the pot never runs dry, with the month-by-month picture
 * and the tax dates of the year. Engine: engine/year-budget.js.
 */
import { inr, inrShort, el, setChildren, debounce, beginPrompt, rupees, readRupees, groupAsTyped, isBlankAfterReset, clearBlankAfterReset } from './util.js';
import { planYear, planMonths, moneyDates, defaultBills, salaryYear, MONTHS, MON, REPEATS } from '../engine/year-budget.js';
import { resultLayout } from './result-layout.js';
import { getProfile } from './profile-store.js';
import { isEmptyProfile, toSalaryStore } from '../engine/profile.js';
import { BUDGET_KEY } from './budget-sync.js';
import { summarise } from './budget.js';
import { columnChart, lineChart } from './charts.js';
import { calcExportCard } from './calc-export-card.js';
import { setHandoff } from './handoff.js';

const STORE = 'taxcompass.year-budget.v1';
const C = { spend: 'var(--chart-grey)', invest: 'var(--chart-green)', bills: 'var(--chart-gold)', pot: 'var(--car-b)' };

/** The year the plan is for: the current one, or the next from November, when people plan ahead. */
function planYearNow() {
  const d = new Date();
  return d.getMonth() >= 10 ? d.getFullYear() + 1 : d.getFullYear();
}

/** The regular spending and investing the savings calculator holds, if it has been used. */
function fromBudget() {
  try {
    const b = JSON.parse(localStorage.getItem(BUDGET_KEY) || 'null');
    if (!b) return null;
    const s = summarise(b);
    return s.totalExpenses > 0 || s.totalInvestments > 0 ? { spend: Math.round(s.totalExpenses), invest: Math.round(s.totalInvestments) } : null;
  } catch { return null; }
}

export function renderYearBudget(appData) {
  const blank = isBlankAfterReset('year-budget');
  let saved = {}; try { saved = JSON.parse(localStorage.getItem(STORE) || '{}'); } catch {}
  const st = { span: 'calendar', takeHome: '', spend: '', invest: '', hikePct: '', hikeMonth: 4, bonus: '', bonusMonth: 3, potStart: '', bills: defaultBills(), ...saved };
  if (!Array.isArray(st.bills)) st.bills = defaultBills();
  const year = planYearNow();
  const profile = (() => { try { const p = getProfile(); return !blank && !isEmptyProfile(p) && p.income.ctc > 0 ? p : null; } catch { return null; } })();
  const store = profile ? toSalaryStore(profile) : null;
  const budget = blank ? null : fromBudget();
  let last = null;

  const save = () => { clearBlankAfterReset('year-budget'); try { localStorage.setItem(STORE, JSON.stringify(st)); } catch {} };
  const rerender = debounce(() => paint(), 80);
  const changed = () => { save(); rerender(); };

  // ---- a rupee box; an empty one falls back to a figure the site already knows, shown greyed ----
  const money = (key, label, hint, fallback) => {
    const input = el('input', { type: 'text', inputmode: 'numeric', autocomplete: 'off', 'data-echo': 'own', value: rupees(st[key]), placeholder: fallback ? rupees(fallback) : '0' });
    groupAsTyped(input);
    input.addEventListener('input', () => { st[key] = readRupees(input.value) || ''; changed(); });
    return el('label', { class: 'yb-money' }, [el('span', { class: 'lbl' }, label), hint ? el('small', {}, hint) : null, el('span', { class: 'idle-amount-box' }, [el('span', { 'aria-hidden': 'true' }, '₹'), input])]);
  };
  const monthSelect = (value, onChange, label) => {
    const s = el('select', { 'aria-label': label }, MONTHS.map((m, i) => el('option', { value: i + 1, selected: i + 1 === +value }, m)));
    s.addEventListener('change', () => onChange(+s.value));
    return s;
  };

  // ---- what span ----
  const spans = [['calendar', `Jan to Dec ${year}`], ['fy', `Apr ${year} to Mar ${year + 1}`]];
  const spanBtns = spans.map(([k, t]) => el('button', { type: 'button', 'aria-pressed': String(st.span === k) }, t));
  spanBtns.forEach((b, i) => b.addEventListener('click', () => { st.span = spans[i][0]; spanBtns.forEach((x, j) => x.setAttribute('aria-pressed', String(i === j))); changed(); }));

  const sal0 = store ? salaryYear(store, appData.rates) : null;
  const incomeHint = sal0 ? `from your saved ${inrShort(sal0.ctc)} salary, ${sal0.regime} regime; type to change` : 'what lands in the bank each month';
  const spendHint = budget ? 'from your savings calculator; type to change' : 'rent, groceries, bills, EMIs, fuel: an ordinary month';
  const investHint = budget ? 'from your savings calculator' : 'SIPs, RDs, PPF: what goes out to investing each month';

  // ---- the bills that do not come every month ----
  const billsBox = el('div', { class: 'yb-bills' });
  function drawBills() {
    setChildren(billsBox, st.bills.map((b, i) => {
      const name = el('input', { type: 'text', value: b.name || '', placeholder: 'What it is', 'aria-label': 'What the bill is for' });
      name.addEventListener('input', () => { b.name = name.value; changed(); });
      const amt = el('input', { type: 'text', inputmode: 'numeric', autocomplete: 'off', 'data-echo': 'own', value: rupees(b.amount), placeholder: b.hint || '0', 'aria-label': `${b.name || 'Bill'}: amount each time, in rupees` });
      groupAsTyped(amt);
      amt.addEventListener('input', () => { b.amount = readRupees(amt.value) || ''; changed(); });
      const rep = el('select', { 'aria-label': 'How often' }, Object.entries(REPEATS).map(([k, t]) => el('option', { value: k, selected: (b.repeat || 'once') === k }, t)));
      rep.addEventListener('change', () => { b.repeat = rep.value; changed(); });
      const del = el('button', { type: 'button', class: 'yb-del', 'aria-label': `Remove ${b.name || 'this bill'}`, title: 'Remove' }, '×');
      del.addEventListener('click', () => { st.bills.splice(i, 1); drawBills(); changed(); });
      return el('div', { class: 'yb-bill' }, [
        name,
        el('span', { class: 'idle-amount-box yb-bill-amt' }, [el('span', { 'aria-hidden': 'true' }, '₹'), amt]),
        monthSelect(b.month, (m) => { b.month = m; changed(); }, `${b.name || 'Bill'}: month it is due`),
        rep, del,
      ]);
    }));
  }
  drawBills();
  const addBill = el('button', { type: 'button', class: 'btn secondary yb-add' }, '+ Add a bill');
  addBill.addEventListener('click', () => { st.bills.push({ name: '', amount: '', month: 1, repeat: 'once' }); drawBills(); save(); billsBox.querySelector('.yb-bill:last-child input')?.focus(); });

  // ---- the year's changes: hike and bonus ----
  const hike = el('input', { type: 'number', min: 0, max: 100, step: 0.5, value: st.hikePct, placeholder: '0', 'aria-label': 'Salary hike, % of CTC' });
  hike.addEventListener('input', () => { st.hikePct = hike.value === '' ? '' : +hike.value; changed(); });

  const inputs = el('div', { class: 'card inputs car-form yb-form' }, [
    el('div', { class: 'car-row' }, el('span', {}, 'Plan the twelve months')),
    el('div', { class: 'car-seg yb-seg', role: 'group', 'aria-label': 'Which twelve months' }, spanBtns),
    el('div', { class: 'yb-three' }, [
      money('takeHome', 'Take-home a month', incomeHint, sal0 ? sal0.monthly : null),
      money('spend', 'Regular spending a month', spendHint, budget ? budget.spend : null),
      money('invest', 'Investing a month', investHint, budget ? budget.invest : null),
    ]),
    el('h3', { class: 'yb-h' }, 'Bills that do not come every month'),
    el('p', { class: 'muted small' }, 'These are what break a monthly budget. Fill in the ones you pay, each at what it costs each time; leave the rest empty.'),
    billsBox, addBill,
    el('h3', { class: 'yb-h' }, 'What changes during the year'),
    el('div', { class: 'yb-two' }, [
      el('label', {}, [el('span', { class: 'lbl' }, 'Salary hike, % of CTC'), el('small', {}, sal0 ? 'the new take-home is worked out with its tax' : 'take-home is raised by the same %'), hike]),
      el('label', {}, [el('span', { class: 'lbl' }, 'Hike from'), monthSelect(st.hikeMonth, (m) => { st.hikeMonth = m; changed(); }, 'Month the hike starts')]),
      money('bonus', sal0 ? 'Bonus, before tax' : 'Bonus, what lands after tax', sal0 && sal0.variablePaid ? `your saved variable pay is ${inr(sal0.variablePaid)}` : sal0 ? 'taxed at the slab it reaches' : null, sal0 && sal0.variablePaid ? sal0.variablePaid : null),
      el('label', {}, [el('span', { class: 'lbl' }, 'Paid in'), monthSelect(st.bonusMonth, (m) => { st.bonusMonth = m; changed(); }, 'Month the bonus is paid')]),
      money('potStart', 'Already kept aside for these bills', 'money set apart before the year starts', null),
    ]),
  ]);

  const out = el('div');
  function paint() {
    const seq = planMonths(st.span, year);
    const hikeIdx = seq.findIndex((s) => s.month === +st.hikeMonth);
    const bonusIdx = seq.findIndex((s) => s.month === +st.bonusMonth);
    const bonusGross = st.bonus === '' && sal0 && sal0.variablePaid ? sal0.variablePaid : +st.bonus || 0;
    const typedIncome = st.takeHome !== '' && +st.takeHome > 0;
    const sal = !typedIncome && store ? salaryYear(store, appData.rates, { hikePct: +st.hikePct || 0, bonus: bonusGross, bonusAfterHike: +st.hikePct > 0 && bonusIdx >= hikeIdx }) : null;
    const takeHome = typedIncome ? +st.takeHome : sal ? sal.monthly : 0;
    const takeHomeAfter = sal ? sal.monthlyAfter : Math.round(takeHome * (1 + (+st.hikePct || 0) / 100));
    const bonusNet = sal ? sal.bonusNet : bonusGross;
    const spend = st.spend !== '' ? +st.spend : budget ? budget.spend : 0;
    const invest = st.invest !== '' ? +st.invest : budget ? budget.invest : 0;
    if (!(takeHome > 0)) { last = null; setChildren(out, [beginPrompt('Type your take-home a month, or save your salary on the in-hand calculator and it fills itself.')]); return; }

    const r = planYear({ span: st.span, year, takeHome, takeHomeAfter, hikeMonth: st.hikeMonth, bonusNet, bonusMonth: st.bonusMonth, spend, invest, potStart: +st.potStart || 0, bills: st.bills });
    last = { st, r, year, spend, invest, takeHome, takeHomeAfter, bonusGross, bonusNet, bonusTax: sal ? sal.bonusTax : null };
    const first = r.months[0], lastM = r.months[11];
    const span = `${first.label} to ${lastM.label}`;

    // ---- the answer ----
    let lead;
    if (r.billsYear > 0) {
      const early = r.setAside > r.steady + 50;
      lead = `${inr(r.billsYear)} of bills this year do not come every month. Put ${inr(r.setAside)} aside every month from ${MONTHS[first.month - 1]} and every one of them is paid from the pot, with no month left short.` +
        (early && r.shortMonth ? ` A twelfth of the total, ${inr(r.steady)}, is not enough: the bills come early and the pot would be ${inr(r.shortIfSteady)} short in ${MONTHS[r.shortMonth.month - 1]}. Put ${inr(r.shortIfSteady)} in the pot now (from savings or last year's bonus) and the twelfth does the job.` : '') +
        (r.endPot > 0 ? ` ${inr(r.endPot)} is left in it at the end of the year, a start on next year's.` : '');
    } else lead = 'Add the bills that do not come every month (insurance premiums, fees, festivals, the holiday) and this works out what to put aside for them.';
    const verdict = r.totals.free >= 0
      ? `Over the year ${inr(r.totals.income)} comes in and ${inr(r.totals.invest)} goes to investing; after spending and the bills, ${inr(r.totals.free)} is left free. You keep ${Math.round(r.savingsRate * 100)}% of what you take home.`
      : `The year does not add up: spending, investing and the bills come to ${inr(-r.totals.free)} more than you take home. Something has to give, and the monthly spending is where most of it sits.`;
    const shortLine = r.shortMonths.length && r.totals.free >= 0
      ? `Even with the pot, ${r.shortMonths.map((m) => MON[m.month - 1]).join(', ')} ${r.shortMonths.length > 1 ? 'are' : 'is'} short, before the hike or the bonus arrive: carry some of the free money from the other months.`
      : null;
    const tight = r.billsYear > 0 && r.tightest.freeNoPot < 0
      ? `Without the pot, ${MONTHS[r.tightest.month - 1]} is the month that breaks: ${inr(r.tightest.billTotal)} of bills land on top of the usual ${inr(spend + invest)}, and the account goes ${inr(-r.tightest.freeNoPot)} into the red.`
      : null;

    const cards = el('div', { class: 'car-results yb-cards' }, [
      ['Take-home over the year', inr(r.totals.income), r.hikeMonth ? `${inr(takeHome)} a month, ${inr(takeHomeAfter)} from ${MON[r.hikeMonth.month - 1]}` : `${inr(takeHome)} a month${bonusNet ? ' plus the bonus' : ''}`],
      ['Regular spending', inr(r.totals.spend), `${inr(spend)} a month`],
      ['Bills that come now and then', inr(r.billsYear), r.setAside ? `${inr(r.setAside)} a month into the pot` : 'none entered'],
      ['Invested', inr(r.totals.invest), `${inr(invest)} a month`],
    ].map(([k, v, s]) => el('div', { class: 'car-result' }, [el('div', { class: 'k' }, k), el('div', { class: 'v' }, v), el('div', { class: 's' }, s)])));

    // ---- twelve months on one screen ----
    const grid = el('div', { class: 'yb-grid' }, r.months.map((m) => {
      const dates = moneyDates(m.month, m.year);
      return el('div', { class: 'yb-month' + (m.free < 0 ? ' short' : '') + (m.billTotal > r.setAside * 2 ? ' heavy' : '') }, [
        el('div', { class: 'yb-month-head' }, [el('b', {}, m.label), el('span', { class: 'yb-free', title: 'Free after spending, investing and the pot' }, inr(m.free))]),
        m.hike ? el('div', { class: 'yb-tag up' }, `Hike: ${inr(m.income)} a month from now`) : null,
        m.bonus ? el('div', { class: 'yb-tag up' }, `Bonus ${inr(m.bonus)} after tax`) : null,
        m.bills.length ? el('ul', { class: 'yb-due' }, m.bills.map((b) => el('li', {}, [el('span', {}, b.name), el('span', {}, inr(b.amount))]))) : el('div', { class: 'yb-none muted small' }, 'No big bills'),
        r.billsYear ? el('div', { class: 'yb-pot muted small' }, `Pot after: ${inr(m.pot)}`) : null,
        dates.length ? el('ul', { class: 'yb-dates' }, dates.map((d) => el('li', { class: d.kind }, [d.day ? el('b', {}, `${d.day} ${MON[m.month - 1]}: `) : null, d.text]))) : null,
      ]);
    }));

    const charts = el('div', { class: 'yb-charts' }, [
      el('div', {}, [
        el('div', { class: 'viz-title' }, 'Where each month’s money goes, without the pot'),
        columnChart({ categories: r.months.map((m) => MON[m.month - 1]), series: [{ name: 'Regular spending', color: C.spend, values: r.months.map((m) => m.spend) }, { name: 'Investing', color: C.invest, values: r.months.map((m) => m.invest) }, { name: 'Big bills', color: C.bills, values: r.months.map((m) => m.billTotal) }], height: 220 }),
      ]),
      r.billsYear ? el('div', {}, [
        el('div', { class: 'viz-title' }, `The pot, filled ${inr(r.setAside)} a month`),
        lineChart({ series: [{ name: 'In the pot at month end', color: C.pot, area: true, points: r.months.map((m, i) => [i + 1, m.pot]) }], height: 200, xFormat: (x) => MON[r.months[Math.max(0, Math.min(11, Math.round(x) - 1))].month - 1], xTipFormat: (x) => r.months[Math.max(0, Math.min(11, Math.round(x) - 1))].label, ariaLabel: 'Money in the pot at the end of each month' }),
      ]) : null,
    ]);

    const table = el('div', { class: 'table-wrap' }, el('table', { class: 'yb-table' }, [
      el('thead', {}, el('tr', {}, ['Month', 'In', 'Spending', 'Investing', 'Into the pot', 'Bills paid', 'Pot', 'Free'].map((h) => el('th', {}, h)))),
      el('tbody', {}, [
        ...r.months.map((m) => el('tr', {}, [m.label, inr(m.income), inr(m.spend), inr(m.invest), inr(m.setAside), inr(m.billTotal), inr(m.pot), inr(m.free)].map((c, i) => el(i ? 'td' : 'th', { class: i ? 'num' : null }, c)))),
        el('tr', { class: 'total' }, ['Year', inr(r.totals.income), inr(r.totals.spend), inr(r.totals.invest), inr(r.totals.setAside), inr(r.billsYear), inr(r.endPot), inr(r.totals.free)].map((c, i) => el(i ? 'td' : 'th', { class: i ? 'num' : null }, c))),
      ]),
    ]));

    const hikeBit = +st.hikePct > 0 && store ? `, and again at ${inrShort(Math.round(store.ctc * (1 + st.hikePct / 100)))} after a ${st.hikePct}% hike` : '';
    const bonusBit = sal && bonusGross ? ` The bonus of ${inr(bonusGross)} is taxed ${inr(sal.bonusTax)}: what it adds to your tax at the slab it reaches, not an average share.` : '';
    const salaryWhy = sal
      ? `Take-home is worked out from your saved salary, ${sal.regime} regime${hikeBit}.${bonusBit} The tax is on this year’s slabs; the Budget on 1 February can change next year’s.`
      : +st.hikePct > 0 ? 'Without a saved salary, the take-home after the hike is raised by the same %. In practice it rises a little less, because the extra pay is taxed at your top slab.' : 'Save your salary on the in-hand calculator and the take-home, a hike and a bonus are worked out with their tax.';
    const fyNote = st.span === 'calendar'
      ? `January to December crosses two tax years: January to March belongs to ${year - 1}-${String(year % 100).padStart(2, '0')}, April onward to ${year}-${String((year + 1) % 100).padStart(2, '0')}. Most hikes start in April, so the hike month defaults there.`
      : `April to March is one tax year, ${year}-${String((year + 1) % 100).padStart(2, '0')}, the one your Form 16 and your return will cover.`;

    setChildren(out, resultLayout({
      key: 'year-budget',
      answer: [
        r.billsYear ? el('div', { class: 'idle-hero' }, [el('div', { class: 'quick-k' }, 'Put this aside every month for the big bills'), el('div', { class: 'quick-v' }, inr(r.setAside))]) : null,
        el('p', { class: 'explain' }, lead),
        el('p', { class: 'explain' }, verdict),
        tight ? el('p', { class: 'notice warn' }, tight) : null,
        shortLine ? el('p', { class: 'notice warn' }, shortLine) : null,
        cards,
        el('h3', { class: 'car-out-title' }, `${span}, month by month`),
        el('p', { class: 'muted small car-out-sub' }, 'The figure on each month is what is free after spending, investing and the pot. The dates are the ones in the tax year that cost money or need a decision.'),
        grid,
      ],
      why: [
        el('p', {}, `A bill that comes once a year is still a monthly cost; it just arrives all at once. Keeping ${inr(r.setAside || 0)} a month in a separate pot (a second savings account or a sweep-in deposit) turns ${inr(r.billsYear)} of lumps into a steady line, and the months stop looking different.`),
        r.billsYear ? el('p', {}, `The amount is the smallest steady one that keeps the pot from going below nothing in any month, given ${+st.potStart > 0 ? `the ${inr(+st.potStart)} already in it` : 'an empty pot at the start'}. When the big bills come early in the year it is more than a twelfth of them; when they come late, it is exactly a twelfth.`) : null,
        el('p', {}, salaryWhy),
        el('p', { class: 'muted small' }, fyNote),
        charts,
      ],
      next: [
        { label: 'Split the regular spending by category', note: 'Rent, food, bills and EMIs, and what is left to save', href: '/calculators/budget', primary: true },
        r.totals.free > 12000 ? { label: `Invest the ${inrShort(r.totals.free)} left free`, note: `About ${inr(Math.round(r.totals.free / 12 / 500) * 500)} a month as a SIP`, href: '/calculators/sip', onclick: () => setHandoff('sip', { monthly: Math.round(r.totals.free / 12 / 500) * 500 }, 'year-budget') } : null,
        { label: 'Keep the pot where it earns more', note: 'A sweep-in deposit or liquid fund against a savings account, after tax', href: '/calculators/idle-money' },
        { label: 'Check your tax regime before April', note: 'Old or new, on your deductions', href: '/calculators/salary#detail' },
      ].filter(Boolean),
      details: [
        table,
        el('ul', { class: 'muted small' }, [
          'The pot is filled at the start of each month and the month’s bills are paid from it. Regular spending and investing are taken as the same every month.',
          'A bill that repeats twice falls six months after the month chosen; every quarter, three months apart.',
          'Advance tax applies only if you owe more than ₹10,000 of tax beyond what is taken from your pay (rent, interest, gains, freelance work). Salary alone rarely needs it.',
          'Figures for information only, not financial advice.',
        ].map((t) => el('li', {}, t))),
      ],
      detailsLabel: 'Show the month-by-month table',
    }));
  }
  paint();
  const exportCard = calcExportCard('yearBudget', () => last);
  return el('div', { class: 'calc calc-wide yb-calc' }, [inputs, el('div', {}, [out, exportCard])]);
}

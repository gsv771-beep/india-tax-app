/**
 * One workbook builder for every calculator. A calculator describes its export as a spec:
 *
 *   { title, subtitle, sheets: [ { name, columns: [{ header, width, fmt }], rows: [[...]],
 *                                  sections?: [{ label, rows: [[...]] }], note?: string } ],
 *     inputs: [[label, value, fmt?]], notes: [string] }
 *
 * and gets back a styled .xlsx as base64 (Inputs and Notes sheets are added automatically).
 * Works in the browser and in Node (pass ExcelJS in for tests).
 */
import { loadExcelJS, X, headerRow, dataRow, sheetTitle, toBase64, safeFileName } from './xlsx-style.js';

const COL = (n) => String.fromCharCode(64 + Math.max(1, Math.min(26, n)));

export const calcFileName = (prefix) => (who) => safeFileName(`taxcompass-${prefix}`, who);

export async function buildCalcWorkbookBase64(spec, who = '', ExcelJSLib = null) {
  const ExcelJS = ExcelJSLib || (await loadExcelJS());
  const wb = new ExcelJS.Workbook();
  wb.creator = 'TaxCompass India';
  const today = new Date().toISOString().slice(0, 10);
  const stamp = `Prepared ${who ? 'for ' + who + ' ' : ''}on ${today}. Amounts in rupees unless stated.`;

  for (const sh of spec.sheets) {
    const ws = wb.addWorksheet(sh.name.slice(0, 31), { views: [{ showGridLines: false }] });
    const cols = sh.columns;
    ws.columns = cols.map((c) => ({ width: c.width || 18 }));
    sheetTitle(ws, spec.title, sh.subtitle || spec.subtitle || stamp, COL(cols.length));
    let r = 4;
    if (sh.headline) {
      ws.mergeCells(`A${r}:${COL(cols.length)}${r}`);
      const c = ws.getCell(`A${r}`); c.value = sh.headline; c.font = { bold: true, size: 12, color: { argb: X.white } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: X.green } }; c.alignment = { vertical: 'middle', indent: 1, wrapText: true }; ws.getRow(r).height = 24;
      r += 2;
    }
    headerRow(ws, r++, cols.map((c) => c.header));
    const fmts = cols.map((c) => c.fmt || null);
    const emit = (rows) => rows.forEach((row, i) => {
      const values = Array.isArray(row) ? row : row.values;   // arrays have a .values() method, so test the shape
      const opts = Array.isArray(row) ? {} : row.opts || {};
      dataRow(ws, r++, values.map((v) => (v === undefined || v === null ? '' : v)), fmts, { zebra: !opts.bold && i % 2 === 1, ...opts });
    });
    if (sh.sections) {
      for (const sec of sh.sections) {
        dataRow(ws, r++, [sec.label, ...cols.slice(1).map(() => '')], [], { bold: true, fillArgb: X.greenSoft, color: X.green });
        emit(sec.rows);
      }
    } else emit(sh.rows || []);
    if (sh.note) { r++; ws.mergeCells(`A${r}:${COL(cols.length)}${r}`); const c = ws.getCell(`A${r}`); c.value = sh.note; c.font = { italic: true, size: 9, color: { argb: X.muted } }; c.alignment = { wrapText: true, vertical: 'top' }; ws.getRow(r).height = Math.min(90, 15 * Math.ceil(sh.note.length / 110)); }
  }

  if (spec.inputs && spec.inputs.length) {
    const ws = wb.addWorksheet('Inputs', { views: [{ showGridLines: false }] });
    ws.columns = [{ width: 46 }, { width: 24 }];
    sheetTitle(ws, spec.title, 'Every figure you entered, so it can be checked.', 'B');
    let r = 4;
    headerRow(ws, r++, ['Field', 'Value']);
    spec.inputs.forEach(([label, value, fmt], i) => dataRow(ws, r++, [label, value], [null, fmt || (typeof value === 'number' && Math.abs(value) >= 1000 ? X.inr : null)], { zebra: i % 2 === 1 }));
  }

  const notes = [...(spec.notes || []), 'Built by TaxCompass India (taxcompass.org). Nothing you enter leaves your browser except this workbook, sent once to the address you gave.', 'This is an illustration for information only and is not tax, legal, financial or investment advice. Please consult your chartered accountant, bank or a SEBI-registered adviser before acting.'];
  const wn = wb.addWorksheet('Notes', { views: [{ showGridLines: false }] });
  wn.columns = [{ width: 110 }];
  sheetTitle(wn, spec.title, 'Assumptions and sources behind the numbers.', 'A');
  let r = 4;
  for (const n of notes) { const c = wn.getCell(`A${r}`); c.value = n; c.alignment = { wrapText: true, vertical: 'top' }; wn.getRow(r).height = Math.max(18, 15 * Math.ceil(n.length / 100)); r++; }

  return toBase64(await wb.xlsx.writeBuffer());
}

// ---------------------------------------------------------------------------------------------
// Per-calculator specs. Each takes the plain numbers the calculator just computed and returns a spec.
const bold = (values) => ({ values, opts: { bold: true } });
const fmtINR = (n) => Math.round(n).toLocaleString('en-IN');

export const SPECS = {
  salary(x) {
    const { st, r } = x;
    return {
      title: 'TaxCompass India: in-hand salary',
      sheets: [{
        name: 'Salary', headline: `About ₹${fmtINR(r.monthly)} a month in hand under the ${r.regime} regime`,
        columns: [{ header: 'Component', width: 52 }, { header: 'Per year', fmt: X.inr }, { header: 'Per month', fmt: X.inr }],
        sections: [
          { label: 'Cost to company', rows: [['Basic + DA', r.basic, r.basic / 12], ['HRA', r.hra, r.hra / 12], r.conveyance ? ['Conveyance allowance', r.conveyance, r.conveyance / 12] : null, r.variable ? ['Variable pay', r.variable, r.variable / 12] : null, ['Special allowance (the balance)', r.special, r.special / 12], r.employerNps ? ['Employer NPS (80CCD(2))', r.employerNps, r.employerNps / 12] : null, r.employerPf ? ['Employer PF', r.employerPf, r.employerPf / 12] : null, r.gratuity ? ['Gratuity provision', r.gratuity, r.gratuity / 12] : null, bold(['Cost to company', r.ctc, r.ctc / 12])].filter(Boolean) },
          { label: 'From gross salary to in-hand', rows: [bold(['Gross salary paid to you', r.grossSalary, r.grossSalary / 12]), ['Less: your PF (12% of basic)', -r.employeePf, -r.employeePf / 12], r.professionalTax ? ['Less: professional tax', -r.professionalTax, -r.professionalTax / 12] : null, [`Less: income tax, ${r.regime} regime`, -r.tax, -r.tax / 12], bold(['In hand', r.annual, r.monthly])].filter(Boolean) },
          { label: 'The other regime', rows: [['In hand under the old regime', r.inHandOld, r.inHandOld / 12], ['In hand under the new regime', r.inHandNew, r.inHandNew / 12]] },
        ],
      }],
      inputs: [['Annual CTC', r.ctc], ['Basic as % of CTC', +st.basicPct, '0.00'], ['HRA as % of basic', +st.hraPct, '0.00'], ['Employer PF in CTC', st.includeEmployerPf !== false ? 'Yes' : 'No'], ['Gratuity in CTC', st.includeGratuity !== false ? 'Yes' : 'No'], ['Employer NPS as % of basic', +st.employerNpsPct || 0, '0.00'], ['City', st.city], ['Annual rent paid', +st.rentPaid || 0], ['Professional tax per year', +st.professionalTax || 0], ['Other 80C', +st.other80c || 0], ['Own NPS 80CCD(1B)', +st.nps1b || 0], ['Health insurance', +st.healthSelf || 0], ['Age band', st.ageBand], ['Regime', st.regime]],
      notes: ['Income tax is computed by the TaxCompass engine for FY 2026-27 with the standard deduction, your own EPF in 80C (old regime), HRA exemption from the rent you entered (old regime) and employer NPS under 80CCD(2) in both regimes.', 'Bonuses, variable pay, meal cards and other perquisites are not modelled; add them to CTC if paid in cash.'],
    };
  },

  emi(x) {
    const { p, r, y, base, scen, mode, stepPct, stepAmt, lump, lumpMonth, annual, annualStart, preEmi, cm, price, down } = x;
    const show = scen || base;
    const summary = [['Loan amount', p], ['Interest rate (% p.a.)', r], ['Tenure (years)', y], bold(['Monthly EMI', base.emi]), ['Total interest without changes', base.totalInterest], ['Total payment without changes', base.totalPaid]];
    if (scen) summary.push(['Interest with your changes', scen.totalInterest], bold(['Interest saved', base.totalInterest - scen.totalInterest]), ['Loan closes in (months)', scen.months], ['Months saved', base.months - scen.months], mode === 'reduce_emi' ? ['EMI after prepayments', scen.finalEmi] : null, stepPct || stepAmt ? ['EMI in the final year', scen.maxEmi] : null);
    if (price > 0) summary.unshift(['Property price', price], ['Down payment', down]);
    if (preEmi > 0) summary.push([`Pre-EMI interest over ${cm} months of construction`, preEmi]);
    return {
      title: 'TaxCompass India: EMI and prepayment plan',
      sheets: [
        { name: 'Summary', headline: `EMI ₹${fmtINR(base.emi)} a month on ₹${fmtINR(p)} at ${r}% for ${y} years`, columns: [{ header: 'Item', width: 48 }, { header: 'Value', width: 20, fmt: '#,##0.00' }], rows: summary.filter(Boolean), note: 'Rupee figures are amounts; the rate is % a year; tenure and months are counts.' },
        { name: 'Schedule', columns: [{ header: 'Year', width: 8, fmt: '0' }, { header: 'EMI', fmt: X.inr }, { header: 'Principal repaid', fmt: X.inr }, { header: 'Interest paid', fmt: X.inr }, { header: 'Prepaid', fmt: X.inr }, { header: 'Balance at year end', fmt: X.inr }], rows: show.years.map((yr) => [yr.year, yr.emi, yr.principal, yr.interest, yr.prepaid, yr.balance]), note: scen ? 'Schedule with your step-up and prepayments applied.' : 'Plain schedule with no step-up or prepayment.' },
      ],
      inputs: [['Loan amount', p], ['Interest rate (% p.a.)', r, '0.00'], ['Tenure (years)', y, '0'], ['Step-up per year (%)', stepPct, '0.00'], ['Step-up per year (rupees)', stepAmt], ['Lump sum prepayment', lump], ['Lump sum paid in month', lumpMonth, '0'], ['Extra payment every year', annual], ['Extra payment from year', annualStart, '0'], ['After each prepayment keep', mode === 'reduce_emi' ? 'the same tenure, lower EMI' : 'the same EMI, shorter tenure'], price > 0 ? ['Property price', price] : null, price > 0 ? ['Down payment', down] : null, cm > 0 ? ['Construction months', cm, '0'] : null].filter(Boolean),
      notes: ['Monthly rests: EMI = P x r x (1+r)^n / ((1+r)^n - 1) with r the annual rate / 12. A step-up always shortens the tenure. Prepayments reduce the tenure or the EMI as chosen.', 'Pre-EMI interest assumes the loan is released evenly over the construction months; the home-buying tool models the exact stage plan.', 'Tax: for a self-occupied home, interest up to 2,00,000 a year is deductible in the old regime only.'],
    };
  },

  sip(x) {
    const { a, r, y, sp, sa, lumps, main, flat, sipOnly, series } = x;
    return {
      title: 'TaxCompass India: SIP projection',
      sheets: [
        { name: 'Summary', headline: `About ₹${fmtINR(main.fv)} after ${y} years at ${r}% a year`, columns: [{ header: 'Item', width: 44 }, { header: 'Value', width: 20, fmt: X.inr }], rows: [['Monthly SIP', a], ['Lump sums added', lumps.reduce((s, l) => s + l.amount, 0)], bold(['Amount invested', main.invested]), bold(['Projected value', main.fv]), ['Wealth gained', main.gain], sp || sa ? ['Value with a flat SIP (no step-up)', flat.fv] : null, lumps.length && a > 0 ? ['Value from the SIP alone', sipOnly.fv] : null].filter(Boolean) },
        { name: 'Year by year', columns: [{ header: 'Year', width: 8, fmt: '0' }, { header: 'Invested so far', fmt: X.inr }, { header: 'Value', fmt: X.inr }, { header: 'Gain', fmt: X.inr }], rows: series.map((s) => [s.year, s.invested, s.fv, s.fv - s.invested]) },
        lumps.length ? { name: 'Lump sums', columns: [{ header: 'Amount', fmt: X.inr }, { header: 'At end of year', width: 16, fmt: '0' }], rows: lumps.map((l) => [l.amount, l.atYear]) } : null,
      ].filter(Boolean),
      inputs: [['Monthly SIP', a], ['Expected return (% p.a.)', r, '0.00'], ['Years', y, '0'], ['Step-up per year (%)', sp, '0.00'], ['Step-up per year (rupees)', sa]],
      notes: ['Instalments at the start of each month (annuity-due); everything compounds monthly at the annual rate / 12; lump sums earn from the end of the year they are added. Returns are illustrative, not guaranteed.'],
    };
  },

  goal(x) {
    const { st, r, rates, perChild, typeLabel } = x;
    const fixed = r.type === 'fixed';
    const sheets = [{ name: 'Goal', headline: `₹${fmtINR(r.sip)} a month for ${r.years} years reaches ₹${fmtINR(r.costThen)}`, columns: [{ header: 'Item', width: 44 }, { header: 'Value', width: 20, fmt: X.inr }],
      rows: [fixed ? ['Amount needed then', r.costThen] : ['Cost today', r.costToday], fixed ? null : [`Cost in ${r.years} years at ${r.inflationPct}% a year`, r.costThen], bold(['Monthly SIP needed', r.sip]), bold(['Or invest today, once', r.lump]), ['SIP if equity repeats its worst 5-year stretch', r.sipIfBad], ['Total put in via SIP', r.invested]].filter(Boolean) },
      { name: 'Where it goes', columns: [{ header: 'Where', width: 40 }, { header: 'A month', fmt: X.inr }, { header: 'Why', width: 90 }], rows: r.where.lines.map((l) => [l.label, l.amount, l.why]), note: r.where.rule }];
    if (perChild) sheets.push({ name: 'Each child', columns: [{ header: 'Child', width: 14 }, { header: 'Years to go', fmt: '0' }, { header: 'Cost then', fmt: X.inr }, { header: 'SIP a month', fmt: X.inr }], rows: perChild.map((c) => [`Age ${c.age}`, c.plan.years, c.plan.costThen, c.plan.sip]) });
    return {
      title: 'TaxCompass India: goal plan',
      sheets,
      inputs: [['Goal', typeLabel], [fixed ? 'Amount needed then' : 'Cost today', r.costToday], ['Years', r.years, '0'], ['Inflation (% p.a.)', r.inflationPct, '0.00'], ['Equity share (%)', r.equityPct, '0'], ['Blended return (% p.a.)', r.returnPct, '0.00'], ['Bad-stretch return (% p.a.)', r.badReturnPct, '0.00'], ['Equity return assumed (%)', rates.equity, '0.00'], ['Safe return assumed (%)', rates.safe, '0.00']],
      notes: [`Equity: ${rates.sources.equity}. Safe: ${rates.sources.safe}.`, 'SIP needed = target x i / (((1+i)^n - 1) x (1+i)), i = blended annual return / 12, n = months. The one-time amount discounts the target at the blended return. Equity is capped at 0% under 3 years, 30% under 5 and 50% under 7, because money needed soon cannot wait out a bad market.'],
    };
  },

  insurance(x) {
    const { life, health, policy } = x;
    const sheets = [
      { name: 'Cover needed', headline: life.need > 0 ? `Life cover of \u20b9${fmtINR(life.need)}, about \u20b9${fmtINR(life.premium)} a year` : 'No further life cover needed on these figures', columns: [{ header: 'Item', width: 56 }, { header: 'Amount', width: 20, fmt: X.inr }],
        rows: [...life.parts.map((p) => [p.label, p.sign * p.amount]), bold(['Life cover to buy', life.need]), ['Term premium a year, about', life.premium], ['Premium range', life.premiumRange[0]], ['to', life.premiumRange[1]]] },
      { name: 'Health', headline: `\u20b9${fmtINR(health.base)} base plus \u20b9${fmtINR(health.topUp)} super top-up`, columns: [{ header: 'Item', width: 56 }, { header: 'Amount', width: 20, fmt: X.inr }],
        rows: [['Base policy', health.base], ['Super top-up', health.topUp], bold(['Total cover', health.total]), ['Base premium a year', health.basePremium], ['Top-up premium a year', health.topUpPremium], bold(['Premium a year', health.premium])], note: health.rules.join(' ') },
    ];
    if (policy) sheets.push({ name: 'Your policy', headline: `Best on these figures: ${policy.options.find((o) => o.id === policy.best).label}`, columns: [{ header: 'Option', width: 30 }, { header: 'Worth at maturity', fmt: X.inr }, { header: 'What it means', width: 90 }],
      rows: policy.options.map((o) => [o.label, o.atMaturity, o.why]), note: [policy.taxNote, ...policy.rules].filter(Boolean).join(' ') });
    return {
      title: 'TaxCompass India: cover and policies',
      sheets,
      inputs: [['Income a year', +x.st.annualIncome || 0], ['Age', +x.st.age || 0, '0'], ['Household spending a month', +x.st.monthlySpendOfFamily || 0], ['Cover until age', +x.st.retireAt, '0'], ['Loans outstanding', +x.st.loans || 0], ['Goals still to fund', +x.st.goalsTotal || 0], ['Savings', +x.st.savings || 0], ['Cover already held', +x.st.existingCover || 0], ['Smoker', x.st.smoker ? 'Yes' : 'No'], ['Adults', +x.st.adults, '0'], ['Children', +x.st.children, '0'], ['Metro', x.st.metro ? 'Yes' : 'No']],
      notes: ['Premiums are indicative ranges for a healthy person buying online, not quotes. Life cover is the present value of the household spending to be replaced, plus loans and goals, less savings and existing cover.', 'Money already paid into a policy is sunk: the three options are valued at the policy maturity date on the premiums still to be paid.'],
    };
  },

  debt(x) {
    const { debts, cmp, chosen, pv, total } = x;
    return {
      title: 'TaxCompass India: debt plan',
      sheets: [
        { name: 'Your debts', headline: chosen.impossible ? 'The minimums do not cover the interest' : `\u20b9${fmtINR(total)} cleared in ${chosen.years} years, \u20b9${fmtINR(chosen.totalInterest)} of interest`, columns: [{ header: 'Debt', width: 26 }, { header: 'Outstanding', fmt: X.inr }, { header: 'Rate (%)', fmt: '0.00' }, { header: 'Really costs (% a year)', fmt: '0.00' }, { header: 'Minimum a month', fmt: X.inr }, { header: 'Cleared in month', fmt: '0' }],
          rows: debts.map((d) => [d.name, d.balance, d.ratePct, (Math.pow(1 + d.ratePct / 1200, 12) - 1) * 100, d.minPayment, (chosen.freedAt.find((f) => f.name === d.name) || {}).month || '']) },
        { name: 'Two orders', columns: [{ header: 'Order', width: 30 }, { header: 'Months', fmt: '0' }, { header: 'Interest', fmt: X.inr }, { header: 'First target', width: 26 }],
          rows: [['Highest rate first', cmp.avalanche.months, cmp.avalanche.totalInterest, cmp.firstAvalanche || ''], ['Smallest balance first', cmp.snowball.months, cmp.snowball.totalInterest, cmp.firstSnowball || '']], note: `Highest-rate-first saves \u20b9${fmtINR(Math.max(0, cmp.saving))} of interest.` },
        { name: 'Month by month', columns: [{ header: 'Month', fmt: '0' }, { header: 'Outstanding', fmt: X.inr }, { header: 'Interest so far', fmt: X.inr }], rows: chosen.schedule.map((r) => [r.month, r.outstanding, r.interestSoFar]) },
      ],
      inputs: [['Spare a month', +x.st.extra || 0], ['Order', x.st.method], ['Investing would earn (%)', +x.st.investReturnPct, '0.00'], ['Slab', `${Math.round(+x.st.slabRate * 100)}%`]],
      notes: [pv.why, 'Interest is charged monthly on the outstanding balance. Minimum payments are paid first, then everything spare goes to one debt until it clears, and its payment rolls into the next.'],
    };
  },

  capgains(x) {
    const { st, r, relief } = x;
    const rel = relief && relief.items && relief.items.length ? relief : null;
    const rows = r.lines.map((l) => (l.subtotal ? bold([l.label, l.amount]) : [l.label, l.amount]));
    if (r.gain > 0) {
      if (r.exemptionUsed) rows.push(['Taxable gain', r.taxableGain]);
      if (rel) { for (const it of rel.items) rows.push([`Less: exempt under Section ${it.section} (${it.short})`, -it.exempt]); rows.push(bold(['Taxable gain after reliefs', rel.taxable])); }
      rows.push([`Tax at ${r.rateLabel}`, rel ? rel.tax : r.tax], ['Health and education cess (4%)', rel ? rel.cess : r.cess], bold([rel ? 'Tax on this sale after reliefs' : 'Tax on this sale', rel ? rel.total : r.total]));
      if (rel) rows.push(['Tax without the reliefs', r.total]);
    }
    const sheets = [{ name: 'Computation', headline: r.gain <= 0 ? `${r.longTerm ? 'Long-term' : 'Short-term'} capital loss of ₹${fmtINR(-r.gain)}: no tax due` : rel ? `${r.classification} gain of ₹${fmtINR(r.gain)}, tax ₹${fmtINR(rel.total)} after reliefs (₹${fmtINR(r.total)} without)` : `${r.classification} gain of ₹${fmtINR(r.gain)}, tax ₹${fmtINR(r.total)} at ${r.rateLabel}`, columns: [{ header: 'Line', width: 60 }, { header: 'Amount', width: 20, fmt: X.inr }], rows }];
    if (r.options) sheets.push({ name: 'Two options', columns: [{ header: 'Item', width: 30 }, { header: r.options.plain.label, width: 26, fmt: X.inr }, { header: r.options.indexed.label, width: 26, fmt: X.inr }], rows: [['Gain', r.options.plain.gain, r.options.indexed.gain], bold(['Tax before cess', r.options.plain.tax, r.options.indexed.tax]), [`Applied: ${r.options[r.options.chosen].label}`, '', '']], note: `Indexation: cost x CII of FY ${r.options.indexed.ciiSell.fy} (${r.options.indexed.ciiSell.value}) / CII of FY ${r.options.indexed.ciiBuy.fy} (${r.options.indexed.ciiBuy.value}).` });
    return {
      title: 'TaxCompass India: capital gains',
      sheets,
      inputs: [['Asset', st.asset], ['Bought on', st.buyDate], ['Sold on', st.sellDate], ['Cost of acquisition', +st.cost || 0], ['Sale value', +st.sale || 0], ['Expenses on transfer', +st.expenses || 0], st.fmv2018 ? ['FMV on 31 Jan 2018', +st.fmv2018] : null, st.fmv2001 ? ['FMV on 1 Apr 2001', +st.fmv2001] : null, st.impAmount ? ['Cost of improvement', +st.impAmount] : null, ['Slab rate', +st.slabRate, '0%'], ['Other equity LTCG this year', +st.otherEquityLtcgThisYear || 0]].filter(Boolean),
      notes: [`Holding period ${r.months} months against a ${r.holdingRule} threshold. Section ${r.section1961} of the 1961 Act, ${r.section2025} of the 2025 Act.`, ...r.notes],
    };
  },

  retirement(x) {
    const { st, r } = x;
    const ok = r.gap <= 0;
    return {
      title: 'TaxCompass India: retirement',
      sheets: [
        { name: 'Summary', headline: ok ? `The money lasts past ${r.planUntil}` : `The money runs out around age ${r.shortfallAt}; ${'₹' + fmtINR(r.gapSip)} more a month closes the gap`, columns: [{ header: 'Item', width: 44 }, { header: 'Value', width: 20, fmt: X.inr }], rows: [[`Saved by ${r.retireAt}`, r.corpusAtRetirement], [`Needed at ${r.retireAt}`, r.corpusNeeded], ['Gap', r.gap], bold(['Extra to save a month', r.gapSip]), ['Spending in the first year of retirement', r.firstYearSpend], [`Left over at ${r.planUntil}`, r.surplusAtEnd]] },
        { name: 'Year by year', columns: [{ header: 'Age', width: 8, fmt: '0' }, { header: 'Phase', width: 12 }, { header: 'Added', fmt: X.inr }, { header: 'Spent', fmt: X.inr }, { header: 'Savings at year end', fmt: X.inr }], rows: r.years.map((y) => [y.age, y.phase, y.added || 0, y.spent || 0, y.corpus]) },
        x.build ? { name: 'How to build it', columns: [{ header: 'Where', width: 40 }, { header: 'A month', fmt: X.inr }, { header: 'Why', width: 90 }], rows: x.build.map((b) => [b.label, b.amount, b.why]) } : null,
        x.draw ? { name: 'At retirement', columns: [{ header: 'Bucket', width: 30 }, { header: 'Amount', fmt: X.inr }, { header: 'Held in', width: 60 }, { header: 'Why', width: 70 }], rows: x.draw.buckets.map((b) => [b.label, b.amount, b.where, b.why]), note: x.draw.rules.join(' ') } : null,
      ].filter(Boolean),
      inputs: [['Age', +st.age, '0'], ['Retire at', +st.retireAt, '0'], ['Spending a month today', +st.monthlyExpenses], ['Saved so far', +st.saved || 0], ['Investing a month', +st.monthlyInvesting || 0], ['Inflation (%)', +st.inflationPct, '0.0'], ['Spending after retirement (% of today)', +st.expensesAfterPct, '0'], ['Growth before retirement (%)', +st.growBeforePct, '0.0'], ['Growth after (%)', +st.growAfterPct, '0.0'], ['Plan until age', +st.planUntil, '0'], ['Savings step-up (%)', +st.stepUpPct, '0']],
      notes: ['One growth rate for everything saved, prices rising steadily, no one-off costs, tax at withdrawal not modelled. A fair idea, not a plan; revisit yearly.'],
    };
  },

  yearBudget(x) {
    const { st, r, spend, invest, takeHome, takeHomeAfter, bonusGross, bonusNet, bonusTax } = x;
    const first = r.months[0].label, lastM = r.months[11].label;
    return {
      title: 'TaxCompass India: the year’s budget',
      sheets: [
        { name: 'Month by month', headline: r.billsYear > 0 ? `Put ₹${fmtINR(r.setAside)} aside every month for ₹${fmtINR(r.billsYear)} of bills, ${first} to ${lastM}` : `${first} to ${lastM}`,
          columns: [{ header: 'Month', width: 12 }, { header: 'Take-home', fmt: X.inr }, { header: 'Spending', fmt: X.inr }, { header: 'Investing', fmt: X.inr }, { header: 'Into the pot', fmt: X.inr }, { header: 'Bills paid', fmt: X.inr }, { header: 'Pot at month end', fmt: X.inr }, { header: 'Free', fmt: X.inr }, { header: 'Bills due', width: 60 }],
          rows: [...r.months.map((m) => [m.label, m.income, m.spend, m.invest, m.setAside, m.billTotal, m.pot, m.free, m.bills.map((b) => `${b.name} ₹${fmtINR(b.amount)}`).join('; ')]), bold(['Year', r.totals.income, r.totals.spend, r.totals.invest, r.totals.setAside, r.billsYear, r.endPot, r.totals.free, ''])],
          note: 'The pot is filled at the start of each month and the month’s bills are paid from it; Free is what is left after spending, investing and the pot.' },
        { name: 'Bills', columns: [{ header: 'Bill', width: 40 }, { header: 'Each time', fmt: X.inr }, { header: 'Months', width: 30 }, { header: 'A year', fmt: X.inr }],
          rows: r.bills.map((b) => [b.name, b.amount, b.months.map((m) => ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m - 1]).join(', '), b.amount * b.months.length]) },
      ],
      inputs: [['Twelve months', st.span === 'fy' ? 'April to March' : 'January to December'], ['Take-home a month', takeHome], ['Take-home after the hike', takeHomeAfter], ['Hike (%)', +st.hikePct || 0, '0.0'], ['Hike from month', +st.hikeMonth, '0'], ['Bonus before tax', bonusGross], bonusTax != null ? ['Tax on the bonus', bonusTax] : null, ['Bonus after tax', bonusNet], ['Bonus month', +st.bonusMonth, '0'], ['Regular spending a month', spend], ['Investing a month', invest], ['Already kept aside', +st.potStart || 0]].filter(Boolean),
      notes: ['Set-aside = the smallest steady monthly amount that keeps the pot from going below zero in any month: max over k of (bills due in the first k months - pot at the start) / k, rounded up to ₹100.', 'A bonus is taxed at what it adds to the tax on the salary alone (the marginal tax), on the current year’s slabs. Advance tax applies only if more than ₹10,000 of tax is owed beyond TDS.'],
    };
  },

  home(x) {
    const { st, c, loan, downPayment, plan, emi, tenureMonths, cashNeeded } = x;
    const sheets = [
      { name: 'Cost', headline: `₹${fmtINR(c.total)} to actually own a ₹${fmtINR(c.price)} home in ${c.city}`, columns: [{ header: 'Item', width: 64 }, { header: 'Amount', width: 20, fmt: X.inr }, { header: '% of price', width: 12, fmt: X.pct }], rows: [...c.lines.map((l) => (l.kind === 'price' ? bold([l.label, l.amount, '']) : [l.label, l.amount, c.price ? l.amount / c.price : 0])), bold(['All-in cost', c.total, c.price ? c.total / c.price : 0]), ['Of which not on the sticker', c.hiddenTotal, c.hiddenPct], loan > 0 ? ['Your money in total (all-in cost less loan)', cashNeeded, ''] : null].filter(Boolean), note: [...c.warnings, ...c.notes].join(' ') },
    ];
    if (plan) {
      sheets.push({ name: 'Funding', headline: `Loan ₹${fmtINR(loan)}, EMI ₹${fmtINR(emi)} at ${(+st.ratePct).toFixed(2)}% for ${Math.round(tenureMonths / 12)} years`, columns: [{ header: 'Item', width: 52 }, { header: 'Value', width: 22, fmt: X.inr }], rows: [['Price', c.price], ['Down payment', downPayment], bold(['Loan', loan]), ['Loan as a share of price', `${(100 * loan / (c.price || 1)).toFixed(0)}%`], bold(['Monthly EMI', emi]), ['Cash at booking', plan.cashAtBooking], ['Pre-EMI interest before possession', plan.preEmiTotal], ['GST paid with the stages', plan.gstTotal], ['Paid by you by possession', plan.youByPossession], ['EMI starts in month', plan.emiStartMonth]] });
      sheets.push({ name: 'Payment plan', headline: plan.constructionMonths > 0 ? `Pre-EMI interest ₹${fmtINR(plan.preEmiTotal)} over ${plan.constructionMonths} months; EMI from month ${plan.emiStartMonth}` : 'One payment on registration; EMI from the following month', columns: [{ header: 'Month', width: 8, fmt: '0' }, { header: 'Stage', width: 32 }, { header: 'Builder demands', fmt: X.inr }, { header: 'From you', fmt: X.inr }, { header: 'Bank releases', fmt: X.inr }, { header: 'Loan released so far', fmt: X.inr }, { header: 'Pre-EMI until next stage', fmt: X.inr }], rows: plan.rows.map((row) => [row.month, `${row.label} (${+row.pct.toFixed(1)}%)`, row.due + row.gst, row.fromYou, row.fromBank, row.cumulativeLoan, row.preEmiUntilNext || 0]), note: plan.warnings.join(' ') });
    }
    return {
      title: 'TaxCompass India: buying a home',
      sheets,
      inputs: [['City', st.city], ['Agreed price', +st.price], ['What you are buying', st.status], ['Registered in the name of', st.buyer], ['Affordable housing (GST 1%)', st.affordable ? 'Yes' : 'No'], ['Brokerage (%)', +st.brokerageRate || 0, '0.00'], ['Interiors', +st.interiors || 0], ['Legal and valuation', +st.legalAndValuation || 0], plan ? ['Loan wanted', loan] : null, plan ? ['Down payment', downPayment] : null, plan ? ['Interest rate (%)', +st.ratePct, '0.00'] : null, plan ? ['Tenure (years)', Math.round(tenureMonths / 12), '0'] : null, plan ? ['Loan processing fee (%)', +st.processingFeeRate || 0, '0.00'] : null].filter(Boolean),
      notes: ['Stamp duty, registration and GST rates are from data/property_charges.json with a source, date and confidence per city; rates marked corroborated or unverified should be confirmed with the sub-registrar or lender.', 'The loan is the amount you said you would borrow; whether a lender sanctions it depends on their own policy. RBI caps a home loan at 90% of the price up to 30 lakh, 80% up to 75 lakh and 75% above; charges are never financed.', 'Your own money is used before any loan is released. Pre-EMI interest is charged monthly on the released amount at the loan rate; interest paid before possession is deductible in five equal yearly instalments from the year of possession, within the 2,00,000 self-occupied cap, old regime only.', 'If the price is 50 lakh or more, deduct 1% TDS from what you pay the seller (Form 26QB).'],
    };
  },
};


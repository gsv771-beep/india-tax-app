/**
 * Loan maths, pure and with no imports: the EMI, a month-by-month simulator with step-up EMIs and prepayments, and
 * the year-by-year schedule. The EMI calculator (js/calculators.js, which re-exports these) and the articles use the
 * same functions. Formulas follow data/formulas.json.
 */
export function emi(P, annualRatePct, years) {
  const r = annualRatePct / 12 / 100;
  const n = Math.round(years * 12);
  if (n <= 0 || P <= 0) return { emi: 0, total: 0, interest: 0, n: 0, r };
  const e = r === 0 ? P / n : (P * r * Math.pow(1 + r, n)) / (Math.pow(1 + r, n) - 1);
  return { emi: e, total: e * n, interest: e * n - P, n, r };
}

function emiFor(balance, r, months) {
  if (months <= 0) return balance;
  return r === 0 ? balance / months : (balance * r * Math.pow(1 + r, months)) / (Math.pow(1 + r, months) - 1);
}

/**
 * Month-by-month loan simulator.
 * opts: { principal, annualRatePct, tenureMonths,
 *         stepUpPct      EMI rises by this % once a year (or)
 *         stepUpAmount   EMI rises by this many rupees once a year,
 *         lumpsum: {amount, atMonth}, annualPrepay (paid at the end of every year, from year startYear),
 *         annualPrepayStartYear, mode: 'reduce_tenure' | 'reduce_emi' }
 * Step-up always shortens tenure; `mode` only governs how prepayments are applied.
 */
export function simulateLoan(opts) {
  const { principal: P, annualRatePct, tenureMonths: N } = opts;
  const r = annualRatePct / 12 / 100;
  const stepUpPct = (opts.stepUpPct || 0) / 100;
  const stepUpAmount = opts.stepUpAmount || 0;
  const lump = opts.lumpsum || { amount: 0, atMonth: 0 };
  const annual = opts.annualPrepay || 0;
  const startYear = opts.annualPrepayStartYear || 1;
  const mode = opts.mode || 'reduce_tenure';
  const baseEmi = emiFor(P, r, N);

  let bal = P, cur = baseEmi, m = 0, totalInterest = 0, totalPaid = 0, totalPrepaid = 0, maxEmi = baseEmi;
  const years = [];
  let yr = { year: 1, principal: 0, interest: 0, prepaid: 0, emi: cur };
  const cap = N + 600;
  let insufficient = false;

  while (bal > 0.5 && m < cap) {
    m++;
    if (m > 1 && (m - 1) % 12 === 0) {
      if (stepUpPct > 0) cur *= 1 + stepUpPct;
      else if (stepUpAmount > 0) cur += stepUpAmount;
      yr.emi = cur;
    }
    const interest = bal * r;
    const pay = Math.min(cur, bal + interest);
    const principalPart = pay - interest;
    if (principalPart <= 0) { insufficient = true; break; }
    bal -= principalPart;
    totalInterest += interest; totalPaid += pay;
    yr.interest += interest; yr.principal += principalPart;
    maxEmi = Math.max(maxEmi, cur);

    let prepaid = 0;
    if (lump.amount > 0 && m === lump.atMonth) prepaid += Math.min(lump.amount, bal);
    if (annual > 0 && m % 12 === 0 && m / 12 >= startYear) prepaid += Math.min(annual, bal - prepaid);
    if (prepaid > 0) {
      bal -= prepaid; totalPaid += prepaid; totalPrepaid += prepaid; yr.prepaid += prepaid;
      if (mode === 'reduce_emi' && bal > 0.5 && N - m > 0) cur = emiFor(bal, r, N - m);
    }
    if (m % 12 === 0 || bal <= 0.5) {
      yr.balance = Math.max(0, bal);
      years.push(yr);
      yr = { year: years.length + 1, principal: 0, interest: 0, prepaid: 0, emi: cur };
    }
  }
  return { emi: baseEmi, finalEmi: cur, maxEmi, months: m, totalInterest, totalPaid, totalPrepaid, years, insufficient };
}

export function amortisationByYear(P, annualRatePct, years) {
  return simulateLoan({ principal: P, annualRatePct, tenureMonths: Math.round(years * 12) }).years;
}

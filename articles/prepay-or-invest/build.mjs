/**
 * "Prepay the home loan or invest?": two borrowers, the same ₹80 lakh loan and the same ₹2 lakh
 * a year; one prepays, one invests. Figures from the site's own loan engine (public/engine/loan.js, the EMI
 * calculator's) and public/engine/prepay-or-invest.js, which the "Run the numbers" box also runs, on the site's
 * capital gains data. If the engine and the copy disagree, the build stops. The page is articles/lib/page.mjs.
 *   node articles/prepay-or-invest/build.mjs   ->   public/articles/prepay-or-invest/index.html
 */
import { readFileSync } from 'node:fs';
import { simulateLoan } from '../../public/engine/loan.js';
import { prepayOrInvest } from '../../public/engine/prepay-or-invest.js';
import { inr, lakh, ledger, footnotes, page, write } from '../lib/page.mjs';

const read = (p) => JSON.parse(readFileSync(new URL(`../../public/data/${p}`, import.meta.url), 'utf8'));
const cg = read('capital_gains.json'), ded = read('deductions.json');
const TAX = { fdRate: 0.3, cess: cg.cess, ltcgRate: cg.assets.equity.ltcg_rate, ltcgExemption: cg.assets.equity.ltcg_exemption };
const hlCap = (Array.isArray(ded.deductions) ? ded.deductions : Object.values(ded.deductions)).find((d) => d.id === 'home_loan_interest_sop').limit_old;

// ---------------------------------------------------------------- the story's numbers, from the engine
// the story: an ₹80 lakh loan at 7.8% for 20 years (home-loan rates in late 2026 run about 7.6% to 7.8%), ₹2 lakh a year spare
const PRINCIPAL = 8000000, RATE = 7.8, EXTRA = 200000;
const LOAN = { principal: PRINCIPAL, annualRatePct: RATE, tenureMonths: 240 };
const plain = simulateLoan(LOAN), prepay = simulateLoan({ ...LOAN, annualPrepay: EXTRA });
const step = simulateLoan({ ...LOAN, stepUpPct: 5 }), both = simulateLoan({ ...LOAN, stepUpPct: 5, annualPrepay: EXTRA });
const run = (returnPct, kind) => prepayOrInvest({ principal: PRINCIPAL, ratePct: RATE, years: 20, extraYearly: EXTRA, returnPct, kind, tax: TAX });
const fd = run(7, 'fd'), eq10 = run(10, 'equity'), eq12 = run(12, 'equity');
const be = eq12.breakEvenPct;
const fdAfterTax = 7 * (1 - TAX.fdRate * (1 + TAX.cess));
// the old regime: the first ₹2 lakh of interest a year on a home you live in is deductible; while the year's interest is
// above that, a prepaid rupee cuts interest that was never deductible, so it still saves the full loan rate
const yearsAboveCap = plain.years.filter((y) => y.interest > hlCap).length;
const yrs = (m) => `${+(m / 12).toFixed(1)} years`;

const expect = { emi: 65923, interest: 7821000, prepaidMonths: 156, saved: 3004000, stepMonths: 149, bothMonths: 120, fdBy: 1771000, eq10By: 989000, eq12By: 2946000, be: 8.7, aboveCap: 16 };
const got = { emi: Math.round(plain.emi), interest: Math.round(plain.totalInterest / 1000) * 1000, prepaidMonths: prepay.months, saved: Math.round((plain.totalInterest - prepay.totalInterest) / 1000) * 1000, stepMonths: step.months, bothMonths: both.months, fdBy: Math.round(fd.by / 1000) * 1000, eq10By: Math.round(eq10.by / 1000) * 1000, eq12By: Math.round(eq12.by / 1000) * 1000, be: +be.toFixed(1), aboveCap: yearsAboveCap };
for (const k of Object.keys(expect)) if (got[k] !== expect[k]) throw new Error(`${k}: engine ${got[k]}, copy ${expect[k]}`);
if (fd.ahead !== 'prepay' || eq10.ahead !== 'invest' || eq12.ahead !== 'invest') throw new Error('the verdicts changed');

const { notes } = footnotes();
const l2 = (n) => `₹${(n / 1e5).toFixed(1)} lakh`;
const n1 = (n) => (n / 1e5).toFixed(1);   // in a table headed ₹ lakh
const ctcRow = (label, r) => `<tr><td>${label}</td><td>${yrs(r.months)}</td><td>${l2(r.totalInterest)}</td></tr>`;

const body = `
  <p class="lead">Rohan and Neha took the same home loan in the same month: ${lakh(PRINCIPAL)} at ${RATE}% for 20 years, an EMI of ${inr(plain.emi)}. Each gets about ${lakh(EXTRA)} spare every March, from the bonus. Rohan puts his into the loan. Neha puts hers into an equity fund.</p>
  <div class="talk">
    <p><b>Rohan</b>“Every rupee I prepay earns ${RATE}%, guaranteed. And I’m out of debt years sooner.”</p>
    <p><b>Neha</b>“The market does better than ${RATE}% over twenty years. Why lock it in a loan?”</p>
  </div>
  <p>Both are right about something. Here is who comes out ahead, and when.</p>

  <h2>What prepaying does</h2>
  <table class="cities"><thead><tr><th scope="col">On the ${lakh(PRINCIPAL)} loan</th><th scope="col">Closes in</th><th scope="col">Total interest</th></tr></thead><tbody>
  ${ctcRow('Nothing extra', plain)}${ctcRow(`${lakh(EXTRA)} a year (Rohan)`, prepay).replace('<tr>', '<tr class="hi">')}${ctcRow('EMI raised 5% a year', step)}${ctcRow('Both', both)}
  </tbody></table>
  <p>Rohan’s ${lakh(EXTRA)} a year closes the loan ${yrs(plain.months - prepay.months)} early and saves ${l2(plain.totalInterest - prepay.totalInterest)} of interest. Raising the EMI 5% a year as well would close it in ${yrs(both.months)}.</p>

  <h2>What investing does</h2>
  <p>To compare fairly, both spend exactly the same for 20 years. Neha pays the EMI and invests ${lakh(EXTRA)} every year. Rohan’s loan is gone after ${yrs(prepay.months)}; from then on he has no EMI, so he puts the ${inr(plain.emi)} a month and his ${lakh(EXTRA)} a year into the same investment as Neha. At 20 years neither owes anything. What has each built, after tax?</p>
  <table class="cities"><thead><tr><th scope="col">Grows at</th><th scope="col">Rohan</th><th scope="col">Neha</th><th scope="col">Ahead</th></tr></thead><tbody>
    <tr><td>FD, 7%</td><td>${n1(fd.prepayer.value)}</td><td>${n1(fd.investor.value)}</td><td>Rohan +${n1(fd.by)}</td></tr>
    <tr><td>Equity, 10%</td><td>${n1(eq10.prepayer.value)}</td><td>${n1(eq10.investor.value)}</td><td>Neha +${n1(eq10.by)}</td></tr>
    <tr class="hi"><td>Equity, 12%</td><td>${n1(eq12.prepayer.value)}</td><td>${n1(eq12.investor.value)}</td><td>Neha +${n1(eq12.by)}</td></tr>
  </tbody></table>
  <p class="note">₹ lakh after 20 years, after tax. Rohan prepaid; Neha invested. FD interest taxed every year at 30% plus cess (7% becomes ${fdAfterTax.toFixed(2)}%). Equity taxed once, when sold at year 20: ${Math.round(TAX.ltcgRate * 1000) / 10}% on gains above ${lakh(TAX.ltcgExemption)}, plus cess.</p>
  <div class="figure"><div class="big">${be.toFixed(1)}%</div><span class="cap">a year, every year for 20 years: the return Neha needs just to tie with Rohan</span></div>
  <p>An FD can’t get there: after tax it earns less than the loan costs, so prepaying wins by ${l2(fd.by)}. Equity can, but only above ${be.toFixed(1)}%, and nobody can promise that for twenty years. At 12% Neha is ${l2(eq12.by)} ahead; at 10% only ${l2(eq10.by)}.</p>

  <section class="box" aria-label="Run the numbers">
    <div class="box-head"><b>Run the numbers</b><span>Our EMI calculator</span></div>
    <div class="box-body">
      <div class="fields">
        <label>Loan still to pay (₹)<input id="r-loan" inputmode="numeric" value="80,00,000"></label>
        <label>Interest rate (% a year)<input id="r-rate" inputmode="decimal" value="${RATE}"></label>
        <label>Years left<input id="r-years" inputmode="numeric" value="20"></label>
        <label>Extra you could pay a year (₹)<input id="r-extra" inputmode="numeric" value="2,00,000"></label>
        <label>Or invest it in<select id="r-kind"><option value="equity">An equity fund</option><option value="fd">A fixed deposit</option></select></label>
        <label>At a return of (% a year) <small>an assumption, not a promise</small><input id="r-ret" inputmode="decimal" value="12"></label>
      </div>
      <div id="r-out" aria-live="polite"></div>
    </div>
  </section>

  <h2>What the numbers leave out</h2>
  <p><b>Certainty.</b> Rohan’s ${RATE}% is guaranteed. Neha’s return isn’t: a bad few years near the end can wipe out the lead, and she still owes the EMI through them.</p>
  <p><b>The ${yrs(plain.months - prepay.months)}.</b> From year ${Math.floor(prepay.months / 12) + 1} Rohan has no EMI at all. If a job goes, that matters more than any table.</p>
  <p><b>The tax regime.</b> In the new regime, interest on a home you live in earns no deduction, so prepaying saves the full ${RATE}%. In the old regime, the first ${lakh(hlCap)} of interest a year is deductible, but on this loan the interest stays above that for the first ${yearsAboveCap} years, so an early prepayment still saves interest that was never deductible.</p>
  <p><b>What Rohan does after.</b> His lead depends on investing the EMI once the loan is gone. If he spends it instead, he has had ${yrs(plain.months - prepay.months)} of a much lighter month, but Neha ends with more.</p>
  <p><b>An emergency fund comes first.</b> Money prepaid into a loan does not come back out.</p>

  <p class="share-end">Know someone deciding what to do with a bonus? <button type="button" class="share-btn" data-share>Share</button></p>`;

const sources = `Loan and investments worked out month by month by the TaxCompass EMI calculator’s engine. Both borrowers pay the EMI of ${inr(plain.emi)} for up to 20 years plus ${lakh(EXTRA)} at the end of every year; the prepayer’s ${lakh(EXTRA)} goes into the loan (the EMI stays the same and the term shortens) and, once the loan is closed, everything the loan no longer takes is invested. Home-loan rates in late 2026 run about 7.6% to 7.8%; at 7.6% the tie falls by about 0.2 points. Returns are assumptions, not forecasts; past returns are not a promise. FD interest is taxed every year at the 30% slab plus 4% cess. Equity is taxed once, at sale after 20 years: long-term gains above ₹1.25 lakh at 12.5% plus cess (section 198 of the Income-tax Act, 2025; formerly 112A); selling a little each year to use the ₹1.25 lakh exemption every year would raise the equity figures slightly. Home-loan interest on a home you live in: deductible up to ₹2 lakh a year in the old regime only (section 24(b) of the 1961 Act); nothing in the new regime. TaxCompass does not recommend any fund or investment and is not a SEBI-registered investment adviser.`;

const SLUG = 'prepay-or-invest';
write(SLUG, page({
  slug: SLUG, published: '2026-12-18', section: 'loans',
  title: `Prepay the home loan or invest? It comes down to ${be.toFixed(1)}%`,
  description: `A ${lakh(PRINCIPAL)} home loan at ${RATE}% and ${lakh(EXTRA)} a year to spare. Prepaying closes it ${yrs(plain.months - prepay.months)} early and saves ${l2(plain.totalInterest - prepay.totalInterest)}; investing comes out ahead only if returns beat ${be.toFixed(1)}% a year for 20 years. Both worked out after tax.`,
  kicker: 'The honest math · Loans',
  headline: `Prepay the home loan or invest? It comes down to ${be.toFixed(1)}%`,
  deck: `Two borrowers, the same ${lakh(PRINCIPAL)} loan, the same ${lakh(EXTRA)} a year. One prepays, one invests. After 20 years and after tax, investing wins only if the market beats ${be.toFixed(1)}% a year, every year.`,
  byline: '<span><b>TaxCompass desk</b> · Figures from our EMI calculator</span><span>FY 2026-27 tax</span>',
  body,
  madeUp: 'Rohan and Neha are made up; every figure is real arithmetic from the TaxCompass EMI calculator. Not advice: your loan, your tax bracket and how much risk you can carry decide it.',
  notes,
  sources,
  more: [{ href: '/articles/tax-regime/', title: 'Without rent, the old tax regime can’t win' }, { href: '/articles/flat-cost/', title: 'The ₹1 crore flat that needs ₹40.38 lakh on day one' }],
  script: `import { prepayOrInvest } from '/engine/prepay-or-invest.js';
let TAX;
try { const cg = await fetch('/data/capital_gains.json').then((r) => r.json()); TAX = { fdRate: 0.3, cess: cg.cess, ltcgRate: cg.assets.equity.ltcg_rate, ltcgExemption: cg.assets.equity.ltcg_exemption }; }
catch { $('r-out').innerHTML = '<p class="warn">The calculator could not load. <a href="/calculators/emi">Open the EMI calculator</a>.</p>'; }
const l2 = (n) => '₹' + (n / 1e5).toFixed(1) + ' lakh';
const yrs = (m) => (+(m / 12).toFixed(1)) + ' years';
function paint() {
  if (!TAX) return;
  const principal = amount($('r-loan').value), rate = parseFloat($('r-rate').value), years = Math.round(parseFloat($('r-years').value)), extra = amount($('r-extra').value), ret = parseFloat($('r-ret').value);
  if (!(principal >= 10000 && rate > 0 && rate < 30 && years >= 1 && years <= 40 && extra > 0 && ret >= 0 && ret < 40)) { $('r-out').innerHTML = '<p class="warn">Fill in the loan, the rate, the years left, the extra a year and a return.</p>'; return; }
  const r = prepayOrInvest({ principal, ratePct: rate, years, extraYearly: extra, returnPct: ret, kind: $('r-kind').value, tax: TAX });
  $('r-out').innerHTML = '<table class="ledger"><tbody>'
    + '<tr><th scope="row"><span>Prepaying closes the loan in</span></th><td>' + yrs(r.loan.prepaidMonths) + ' (not ' + yrs(r.loan.months) + ')</td></tr>'
    + '<tr><th scope="row"><span>Interest it saves</span></th><td>' + l2(r.loan.interestSaved) + '</td></tr>'
    + '<tr><th scope="row"><span>After ' + years + ' years, if you prepay</span></th><td>' + l2(r.prepayer.value) + '</td></tr>'
    + '<tr><th scope="row"><span>After ' + years + ' years, if you invest</span></th><td>' + l2(r.investor.value) + '</td></tr>'
    + '</tbody></table>'
    + '<p class="verdict">' + (r.ahead === 'prepay' ? 'Prepaying' : 'Investing') + ' comes out ahead by ' + l2(r.by) + '.</p>'
    + '<p class="warn">They tie at a return of ' + r.breakEvenPct.toFixed(1) + '% a year. Both after tax; the return is your assumption. <a href="/calculators/emi">The EMI calculator</a> adds step-up EMIs and one-off prepayments.</p>';
}
document.querySelectorAll('.box input, .box select').forEach((e) => e.addEventListener('input', () => { used(); paint(); }));
paint();`,
}));
console.log('article written:', JSON.stringify(got));

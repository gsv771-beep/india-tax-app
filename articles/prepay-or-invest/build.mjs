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
const totalOut = plain.emi * plain.months + EXTRA * 20;                       // what each of them spends over the 20 years
const rohanYearBelowCap = prepay.years.findIndex((y) => y.interest < hlCap) + 1;  // on his own, prepaid loan
const oldRegimeCost = RATE * (1 - 0.3 * (1 + TAX.cess));                       // what a prepaid rupee saves once interest is under the cap, 30% slab
const fdTie = fd.breakEvenPct, fdTieNoTax = prepayOrInvest({ principal: PRINCIPAL, ratePct: RATE, years: 20, extraYearly: EXTRA, returnPct: 7, kind: 'fd', tax: { ...TAX, fdRate: 0 } }).breakEvenPct;
const eqTaxPct = +(TAX.ltcgRate * (1 + TAX.cess) * 100).toFixed(1), fdTaxPct = +(30 * (1 + TAX.cess)).toFixed(1);
// the scoreboard shows ₹ lakh to one decimal; the lead is worked out from the figures shown, so the table adds up
const r1 = (n) => +(n / 1e5).toFixed(1);
const lead = (x) => (r1(x.investor.value) - r1(x.prepayer.value)).toFixed(1).replace(/^-/, '');
const crore = (n) => `₹${(n / 1e7).toFixed(2)} crore`;

const expect = { emi: 65923, interest: 7821000, prepaidMonths: 156, saved: 3004000, stepMonths: 149, bothMonths: 120, fdBy: 1771000, eq10By: 989000, eq12By: 2946000, be: 8.7, aboveCap: 16 };
const got = { emi: Math.round(plain.emi), interest: Math.round(plain.totalInterest / 1000) * 1000, prepaidMonths: prepay.months, saved: Math.round((plain.totalInterest - prepay.totalInterest) / 1000) * 1000, stepMonths: step.months, bothMonths: both.months, fdBy: Math.round(fd.by / 1000) * 1000, eq10By: Math.round(eq10.by / 1000) * 1000, eq12By: Math.round(eq12.by / 1000) * 1000, be: +be.toFixed(1), aboveCap: yearsAboveCap };
for (const k of Object.keys(expect)) if (got[k] !== expect[k]) throw new Error(`${k}: engine ${got[k]}, copy ${expect[k]}`);
if (fd.ahead !== 'prepay' || eq10.ahead !== 'invest' || eq12.ahead !== 'invest') throw new Error('the verdicts changed');

const { notes } = footnotes();
const l2 = (n) => `₹${(n / 1e5).toFixed(1)} lakh`;
const n1 = (n) => (n / 1e5).toFixed(1);   // in a table headed ₹ lakh
const ctcRow = (label, r) => `<tr><td>${label}</td><td>${yrs(r.months)}</td><td>${l2(r.totalInterest)}</td></tr>`;

const body = `
  <p class="lead">Rohan and Neha took the same home loan in the same month: ${lakh(PRINCIPAL)} at ${RATE}% for 20 years, an EMI of ${inr(plain.emi)}. Each has ${lakh(EXTRA)} spare once a year. Rohan puts his into the loan. Neha puts hers into an equity fund.</p>
  <div class="talk">
    <p><b>Rohan</b>“Every rupee I prepay saves ${RATE}%, guaranteed. And I’m out of debt years sooner.”</p>
    <p><b>Neha</b>“The market does better than ${RATE}% over twenty years. Why lock it in a loan?”</p>
  </div>
  <p>Here is the catch in Neha’s plan. Prepaying saves ${RATE}% with no tax on it. Equity gains are taxed when you sell, at ${eqTaxPct}% (12.5% plus 4% cess). So the fund has to average about ${be.toFixed(1)}% a year before tax just to match Rohan. The whole question is whether the market beats ${be.toFixed(1)}% on average, over 20 years.</p>

  <h2>Same money, two plans</h2>
  <p>Both spend exactly the same: the EMI every month and ${lakh(EXTRA)} once a year, ${crore(totalOut)} each over 20 years. Only where the money goes differs.</p>
  <table class="plan"><thead><tr><th scope="col"></th><th scope="col">Years 1 to ${Math.ceil(prepay.months / 12)}</th><th scope="col">Years ${Math.ceil(prepay.months / 12) + 1} to 20</th></tr></thead><tbody>
    <tr><th scope="row">Rohan</th><td>EMI, plus ${lakh(EXTRA)} a year into the loan</td><td>No loan: the ${inr(plain.emi)} a month and ${lakh(EXTRA)} a year go into the fund</td></tr>
    <tr><th scope="row">Neha</th><td>EMI, plus ${lakh(EXTRA)} a year into the fund</td><td>EMI, plus ${lakh(EXTRA)} a year into the fund</td></tr>
  </tbody></table>
  <p class="note">Over 20 years Rohan invests ${lakh(eq12.prepayer.put)}, all of it after year ${Math.ceil(prepay.months / 12)}; Neha invests ${lakh(eq12.investor.put)}, spread over all 20.</p>

  <h2>What prepaying does to the loan</h2>
  <table class="cities"><thead><tr><th scope="col">${lakh(PRINCIPAL)} at ${RATE}%</th><th scope="col">Closes in</th><th scope="col">Total interest</th></tr></thead><tbody>
  ${ctcRow('Nothing extra', plain)}${ctcRow(`Rohan, ${lakh(EXTRA)} a year`, prepay).replace('<tr>', '<tr class="hi">')}
  </tbody></table>
  <p>Rohan’s loan closes ${yrs(plain.months - prepay.months)} early, and he pays ${l2(plain.totalInterest - prepay.totalInterest)} less interest.</p>

  <h2>The 20-year scoreboard</h2>
  <table class="cities"><thead><tr><th scope="col">The fund grows at</th><th scope="col">Rohan (₹ lakh)</th><th scope="col">Neha (₹ lakh)</th><th scope="col">Ahead (₹ lakh)</th></tr></thead><tbody>
    <tr><td>FD, 7%</td><td>${n1(fd.prepayer.value)}</td><td>${n1(fd.investor.value)}</td><td>Rohan ${lead(fd)}</td></tr>
    <tr><td>Equity, 10%</td><td>${n1(eq10.prepayer.value)}</td><td>${n1(eq10.investor.value)}</td><td>Neha ${lead(eq10)}</td></tr>
    <tr class="hi"><td>Equity, 12%</td><td>${n1(eq12.prepayer.value)}</td><td>${n1(eq12.investor.value)}</td><td>Neha ${lead(eq12)}</td></tr>
  </tbody></table>
  <p class="note">What each has after 20 years, after tax; neither owes anything then. FD interest is taxed every year at ${fdTaxPct}% (the 30% slab plus 4% cess), so 7% earns ${fdAfterTax.toFixed(2)}%. Equity is taxed once, at sale in year 20, at ${eqTaxPct}% on gains above ${lakh(TAX.ltcgExemption)}. Today’s tax rules are assumed for all 20 years.</p>
  <div class="figure"><div class="big">${be.toFixed(1)}%</div><span class="cap">the average yearly return, compounded over 20 years, that equity needs just to tie with Rohan</span></div>
  <p>An FD can’t get there: in the 30% bracket it would need ${fdTie.toFixed(1)}% before tax to tie, and even with no tax at all, ${fdTieNoTax.toFixed(1)}%. Equity can, if it averages more than ${be.toFixed(1)}%: at 12% Neha is ₹${lead(eq12)} lakh ahead, at 10% only ₹${lead(eq10)} lakh.</p>

  <section class="box" aria-label="Run the numbers">
    <div class="box-head"><b>Run it with your own loan</b><span>Our EMI calculator</span></div>
    <div class="box-body">
      <div class="fields">
        <label>Loan still to pay (₹)<input id="r-loan" inputmode="numeric" value="80,00,000"></label>
        <label>Interest rate (% a year)<input id="r-rate" inputmode="decimal" value="${RATE}"></label>
        <label>Years left<input id="r-years" inputmode="numeric" value="20"></label>
        <label>Extra you could pay once a year (₹)<input id="r-extra" inputmode="numeric" value="2,00,000"></label>
        <label>Or invest it in<select id="r-kind"><option value="equity">An equity fund</option><option value="fd">A fixed deposit</option></select></label>
        <label>Average return (% a year) <small>an assumption, not a promise</small><input id="r-ret" inputmode="decimal" value="12"></label>
        <label id="r-slab-wrap" hidden>Your tax slab <small>FD interest is taxed at it every year</small><select id="r-slab"><option value="0">No tax</option><option value="0.05">5%</option><option value="0.1">10%</option><option value="0.2">20%</option><option value="0.3" selected>30%</option></select></label>
      </div>
      <div id="r-out" aria-live="polite"></div>
    </div>
  </section>

  <h2>What the numbers leave out</h2>
  <p><b>Certainty.</b> Rohan’s ${RATE}% is guaranteed. Neha’s ${be.toFixed(1)}% is an average: some years will be far below it, and a bad few years near the end can wipe out her lead while she still owes the EMI.</p>
  <p><b>The ${yrs(plain.months - prepay.months)}.</b> From year ${Math.ceil(prepay.months / 12) + 1} Rohan has no EMI at all. If a job goes, that matters more than any table.</p>
  <p><b>What Rohan does after.</b> His lead depends on investing the EMI once the loan is gone. If he spends it instead, he has had ${yrs(plain.months - prepay.months)} of a much lighter month, but Neha ends with more.</p>
  <p><b>The tax regime.</b> In the new regime, interest on a home you live in earns no deduction, so prepaying saves the full ${RATE}%. In the old regime, the first ${lakh(hlCap)} of interest a year is deductible. Rohan’s interest stays above that until year ${rohanYearBelowCap} (without prepaying it would for ${yearsAboveCap} years); after that, in the 30% bracket, each prepaid rupee saves about ${oldRegimeCost.toFixed(1)}%, not ${RATE}%.</p>
  <p><b>An emergency fund comes first.</b> Money prepaid into a loan does not come back out.</p>

  <div class="aside"><h3>Want to close it even faster?</h3><ul>
    <li>Raising the EMI 5% every year, with no prepayment, closes the same loan in ${yrs(step.months)}.</li>
    <li>Doing both, the 5% rise and ${lakh(EXTRA)} a year, closes it in ${yrs(both.months)}, with ${l2(both.totalInterest)} of interest in all.</li>
  </ul></div>

  <p class="share-end">Know someone deciding what to do with a bonus? <button type="button" class="share-btn" data-share>Share</button></p>`;

const sources = [
  `Worked out month by month by the TaxCompass EMI calculator’s engine. Both pay the EMI of ${inr(plain.emi)} for up to 20 years plus ${lakh(EXTRA)} once a year, at the end of each loan year: ${crore(totalOut)} each. Rohan’s ${lakh(EXTRA)} goes into the loan (the EMI stays the same and the term shortens); once the loan is closed, everything it no longer takes is invested.`,
  'Home-loan rates in late 2026 run about 7.6% to 7.8%; at 7.6% the break-even falls by about 0.2 points.',
  'Returns are assumptions, not forecasts; past returns are not a promise.',
  `FD interest: taxed every year at the 30% slab plus 4% cess, ${fdTaxPct}% in all. Equity: taxed once, at sale after 20 years, on long-term gains above ₹1.25 lakh at 12.5% plus cess, ${eqTaxPct}% in all (section 198 of the Income-tax Act, 2025; formerly 112A). Selling a little each year to use the ₹1.25 lakh exemption every year would raise the equity figures slightly. Today’s rates are assumed for all 20 years.`,
  'Home-loan interest on a home you live in: deductible up to ₹2 lakh a year in the old regime only, and nothing in the new regime (section 24(b) of the Income-tax Act, 1961; its number in the 2025 Act is not confirmed here).',
  'TaxCompass does not recommend any fund or investment and is not a SEBI-registered investment adviser.',
];

const SLUG = 'prepay-or-invest';
write(SLUG, page({
  slug: SLUG, published: '2026-12-18', section: 'loans',
  title: `Prepay the home loan or invest? It comes down to ${be.toFixed(1)}%`,
  description: `A ${lakh(PRINCIPAL)} home loan at ${RATE}% and ${lakh(EXTRA)} a year to spare. Prepaying closes it ${yrs(plain.months - prepay.months)} early and saves ${l2(plain.totalInterest - prepay.totalInterest)}; investing comes out ahead only if returns beat ${be.toFixed(1)}% a year for 20 years. Both worked out after tax.`,
  kicker: 'The honest math · Loans',
  headline: `Prepay the home loan or invest? It comes down to ${be.toFixed(1)}%`,
  deck: `Two borrowers, the same ${lakh(PRINCIPAL)} loan, the same ${lakh(EXTRA)} a year. One prepays, one invests. After 20 years and after tax, investing comes out ahead only if the market averages more than ${be.toFixed(1)}% a year.`,
  byline: '<span><b>TaxCompass desk</b> · Figures from our EMI calculator</span><span>FY 2026-27 tax</span>',
  body,
  madeUp: 'Rohan and Neha are made up; every figure is real arithmetic from the TaxCompass EMI calculator. Not advice: your loan, your tax bracket and how much risk you can carry decide it.',
  notes,
  sources,
  more: [{ href: '/articles/tax-regime/', title: 'Without rent, the old tax regime can’t win' }, { href: '/articles/flat-cost/', title: 'The ₹1 crore flat that needs ₹40.38 lakh of your own cash' }],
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
  const kind = $('r-kind').value;
  $('r-slab-wrap').hidden = kind !== 'fd';
  const r = prepayOrInvest({ principal, ratePct: rate, years, extraYearly: extra, returnPct: ret, kind, tax: { ...TAX, fdRate: kind === 'fd' ? +$('r-slab').value : TAX.fdRate } });
  $('r-out').innerHTML = '<table class="ledger"><tbody>'
    + '<tr><th scope="row"><span>Prepaying closes the loan in</span></th><td>' + yrs(r.loan.prepaidMonths) + ' (not ' + yrs(r.loan.months) + ')</td></tr>'
    + '<tr><th scope="row"><span>Interest it saves</span></th><td>' + l2(r.loan.interestSaved) + '</td></tr>'
    + '<tr><th scope="row"><span>After ' + years + ' years, if you prepay</span></th><td>' + l2(r.prepayer.value) + '</td></tr>'
    + '<tr><th scope="row"><span>After ' + years + ' years, if you invest</span></th><td>' + l2(r.investor.value) + '</td></tr>'
    + '</tbody></table>'
    // the lead from the two figures shown, so the box adds up as it reads
    + '<p class="verdict">' + (r.ahead === 'prepay' ? 'Prepaying' : 'Investing') + ' comes out ahead by ₹' + Math.abs(+(r.investor.value / 1e5).toFixed(1) - +(r.prepayer.value / 1e5).toFixed(1)).toFixed(1) + ' lakh.</p>'
    + '<p class="warn">They tie at an average return of ' + r.breakEvenPct.toFixed(1) + '% a year. Both after tax; the return is your assumption. <a href="/calculators/emi">The EMI calculator</a> adds step-up EMIs and one-off prepayments.</p>';
}
document.querySelectorAll('.box input, .box select').forEach((e) => e.addEventListener('input', () => { used(); paint(); }));
paint();`,
}));
console.log('article written:', JSON.stringify(got));

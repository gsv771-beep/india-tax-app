/**
 * "The labour code took ₹6,547 a month off Neha's salary": the labour codes (in force since 21 November
 * 2025) make Basic + DA at least half of pay, so employers raise Basic, and PF and gratuity grow with it.
 * Neha, on ₹15 lakh, sees her Basic go from 30% to 50% of the CTC. Figures from the job-offer engine
 * (public/engine/offer.js, itself the in-hand calculator's salary split and tax engine), which the
 * "Before and after" box also runs. If the engine and the copy disagree, the build stops.
 * Rules from the Labour Ministry's FAQ compilation (as on 25 October 2026) and the Code on Wages, s.2(y).
 *   node articles/labour-codes/build.mjs   ->   public/articles/labour-codes/index.html
 */
import { readFileSync } from 'node:fs';
import { offerYear } from '../../public/engine/offer.js';
import { inr, lakh, footnotes, page, write } from '../lib/page.mjs';

const rates = JSON.parse(readFileSync(new URL('../../public/data/tax_rates.json', import.meta.url), 'utf8'));

// ---------------------------------------------------------------- the story's numbers, from the engine
// Neha: ₹15 lakh, all fixed, employer PF and gratuity inside the CTC, PF on the full Basic, new regime, no rent.
const CTC = 1500000, BEFORE = 30, AFTER = 50, YEARS = 8;
const at = (ctc, basicPct) => offerYear({ ctc, basicPct, gratuityInCtc: true }, rates);
const b = at(CTC, BEFORE), n = at(CTC, AFTER);
for (const y of [b, n]) if (y.error) throw new Error(y.error);
if (b.regime !== 'new' || n.regime !== 'new') throw new Error('the regimes changed');
// the rule: Basic was under half her pay before, and is over it after
if (!(b.basic < b.grossSalary / 2 && n.basic >= n.grossSalary / 2)) throw new Error('the 50% rule no longer splits the story');
const cut = Math.round(b.monthly) - Math.round(n.monthly);
const gratuityAt = (basicYear, years) => Math.min(2000000, (basicYear / 12) / 26 * 15 * years);   // 15 days' wages a year, ₹20 lakh cap
const gOld = gratuityAt(b.basic, YEARS), gNew = gratuityAt(n.basic, YEARS);
const others = [800000, 1500000, 3000000].map((ctc) => { const x = at(ctc, BEFORE), y = at(ctc, AFTER); return { ctc, before: x.monthly, after: y.monthly, pf: y.pf - x.pf }; });

const expect = { bMonth: 106855, nMonth: 100308, cut: 6547, bPf: 108000, nPf: 180000, bTax: 85700, nTax: 77830, bGrat: 21645, nGrat: 36075, gOld: 173077, gNew: 288462, pay: 118696 };
const got = { bMonth: Math.round(b.monthly), nMonth: Math.round(n.monthly), cut, bPf: Math.round(b.pf), nPf: Math.round(n.pf), bTax: Math.round(b.tax), nTax: Math.round(n.tax), bGrat: Math.round(b.gratuity), nGrat: Math.round(n.gratuity), gOld: Math.round(gOld), gNew: Math.round(gNew), pay: Math.round(b.grossSalary / 12) };
for (const key of Object.keys(expect)) if (got[key] !== expect[key]) throw new Error(`${key}: engine ${got[key]}, copy ${expect[key]}`);

const { notes, mark } = footnotes();
const r = (x) => inr(x);
const row = (label, x, y, cls = '') => `<tr${cls ? ` class="${cls}"` : ''}><td>${label}</td><td>${x}</td><td>${y}</td></tr>`;
const faq = (no) => `Labour Ministry, Compilation of FAQs on the four Labour Codes and Central Rules (as on 25 October 2026), FAQ ${no}.`;
const fRule = mark(`${faq('1, 6, 9 and 67')} The Code on Wages, 2019, s.2(y), lists what is left out of wages (HRA, conveyance, the employer’s PF, bonus, overtime, commission and a few more) and adds back whatever of those passes half of all pay. The Ministry reads it as Basic + DA having to be at least half.`);
const fTest = mark(`${faq('24')}: the 50% test is applied month by month, not on the year.`);
const fPf = mark('PF here is 12% of the full Basic, from Neha and from her employer, as many employers pay it. If yours pays only on the capped wage, see “When your pay does not drop” below.');
const fTax = mark('In the new regime the employer’s PF is not taxed in your hands (up to ₹7.5 lakh a year of employer PF, NPS and superannuation together). Gratuity is tax-free up to ₹20 lakh.');
const fGrat = mark(`${faq('70, 106 and 107')}: gratuity uses the new definition of wages for anyone leaving from 21 November 2025, and employers must provide for past service on the new, higher base. ${faq('129')}: the ₹20 lakh cap stays.`);
const fFte = mark(`${faq('75 and 76')}: a fixed-term employee is eligible for gratuity after one year of service under the contract.`);
const fCeil = mark(`${faq('121')}: the provident fund wage ceiling was revised to ₹25,000 by a notification dated 17 September 2026. ${faq('111 and 112')}: what must be paid is limited to the ceiling; an employer may contribute on more.`);
const fNot = mark(`${faq('2, 4, 14 to 16, 20 and 22')}: annual performance incentives and variable pay, ESOPs, reimbursements against bills, and the employer’s NPS contribution are not wages.`);

const body = `
  <p class="lead">Neha’s CTC is ${lakh(CTC)}, the same as last year. Her old salary breakup put Basic at ${BEFORE}% of it. Then HR sent a new one: Basic at ${AFTER}%. Same CTC, same job. Her salary credit fell by <b>${r(cut)} a month</b>.</p>
  <p>Nobody cut her pay. The four labour codes, in force since 21 November 2025, changed what counts as “wages”, and everything that is worked out on wages moved with it: PF, gratuity, bonus.</p>

  <h2>The 50% rule</h2>
  <p>Basic pay and dearness allowance now have to be at least half of what you are paid.${fRule} If HRA, special allowance and the other allowances come to more than half, the excess is added back to wages anyway. The test is run every month.${fTest}</p>
  <p>Neha’s Basic was ${r(b.basic / 12)} a month out of about ${r(b.grossSalary / 12)} of pay, roughly a third. So her employer did the simple thing and raised Basic to half the CTC.</p>

  <h2>Where her ${lakh(CTC)} goes now</h2>
  <table class="cities labels"><thead><tr><th scope="col"></th><th scope="col">Basic ${BEFORE}%</th><th scope="col">Basic ${AFTER}%</th></tr></thead><tbody>
    ${row('In hand a month', r(b.monthly), r(n.monthly), 'hi')}
    ${row(`PF in a year, hers and the employer’s${fPf}`, r(b.pf), r(n.pf))}
    ${row(`Income tax in a year${fTax}`, r(b.tax), r(n.tax))}
    ${row('Gratuity set aside in a year', r(b.gratuity), r(n.gratuity))}
  </tbody></table>
  <p class="note">New tax regime, cheaper in both cases. Employer PF and gratuity are counted inside her CTC, so a bigger Basic moves money from her salary into both.</p>

  <h2>Poorer this month, richer overall</h2>
  <p><b>To spend, she is down ${r(cut * 12)} a year.</b> That is the ${r(cut)} a month.</p>
  <p><b>Into PF, she is up ${r(n.pf - b.pf)} a year.</b> It is still her money, earning the EPF rate, only locked away. Her gratuity provision rises by ${r(n.gratuity - b.gratuity)} a year, and her income tax falls by ${r(b.tax - n.tax)}, because less of her CTC is paid as taxable salary.</p>
  <p>Count only what lands in the bank and the code cost her. Count what is hers and she is ahead.</p>

  <h2>The same move at other salaries</h2>
  <table class="cities"><thead><tr><th scope="col">CTC</th><th scope="col">In hand, before</th><th scope="col">After</th><th scope="col">More PF a year</th></tr></thead><tbody>
    ${others.map((o) => `<tr${o.ctc === CTC ? ' class="hi"' : ''}><td>${lakh(o.ctc)}</td><td>${r(o.before)}</td><td>${r(o.after)}</td><td>${r(o.pf)}</td></tr>`).join('')}
  </tbody></table>
  <p class="note">Basic from ${BEFORE}% to ${AFTER}% of the CTC, everything else as for Neha.</p>

  <h2>The bigger number is on the way out</h2>
  <p>Gratuity is 15 days’ wages for every year of service: last monthly Basic ÷ 26 × 15 × years. If Neha leaves after ${YEARS} years on her old Basic, that is ${r(gOld)}. On the new Basic it is <b>${r(gNew)}</b>, ${r(gNew - gOld)} more.</p>
  <p>The new wage counts for <b>all</b> her years, not only the ones since November 2025.${fGrat} And if you are on a fixed-term contract, you no longer wait five years: one year is enough.${fFte}</p>

  <div class="figure"><div class="big">${r(gNew - gOld)}</div><span class="cap">more gratuity for Neha after ${YEARS} years, from the same CTC</span></div>

  <h2>When your pay does not drop</h2>
  <p><b>Your Basic was already half your pay.</b> Nothing has to change. TaxCompass’s salary pages already assume Basic at half the CTC.</p>
  <p><b>Your employer pays PF only on the capped wage.</b> Then PF is 12% of a fixed wage whatever your Basic, so a bigger Basic does not add to it. Gratuity still grows, and if it sits inside your CTC, that part still comes out of your salary.</p>
  <p><b>But the cap itself went up.</b> The PF wage ceiling moved from ₹15,000 to ₹25,000 a month with a notification of 17 September 2026.${fCeil} On the cap, your own PF goes from ₹1,800 to ₹3,000 a month, and the employer’s share rises the same.</p>
  <p><b>What is not wages</b>: your annual bonus and variable pay, ESOPs, phone, internet and fuel bills paid back against receipts, and your employer’s NPS contribution.${fNot}</p>

  <h2>Three questions for HR</h2>
  <p>Is my Basic + DA at least half my monthly pay? Is my PF on my full Basic or on the ₹25,000 cap? Has my gratuity been worked out on the new wage, for all my years?</p>

  <section class="box" aria-label="Before and after the labour code">
    <div class="box-head"><b>Before and after the labour code</b><span>Our job-offer calculator</span></div>
    <div class="box-body">
      <div class="fields">
        <label>CTC (₹ a year)<input id="r-ctc" inputmode="numeric" value="15,00,000"></label>
        <label>Basic today, % of the CTC <small>on the salary breakup</small><input id="r-before" inputmode="decimal" value="${BEFORE}"></label>
        <label>Basic after the change, % of the CTC <small id="r-least"></small><input id="r-after" inputmode="decimal" value="${AFTER}"></label>
        <label>Gratuity counted inside the CTC?<select id="r-grat"><option value="yes" selected>Yes, the letter includes it</option><option value="no">No, or not mentioned</option></select></label>
        <label>Years you expect to stay<input id="r-years" inputmode="numeric" value="${YEARS}"></label>
      </div>
      <div id="r-out" aria-live="polite"></div>
    </div>
  </section>

  <p class="share-end">Did your salary breakup change too? <button type="button" class="share-btn" data-share>Share</button></p>`;

const sources = [
  'Rules: the Code on Wages, 2019, s.2(y), and the Labour Ministry’s Compilation of FAQs on the four Labour Codes and Central Rules, as on 25 October 2026 (labour.gov.in). The FAQ numbers are in the notes.',
  'Figures: the TaxCompass job-offer calculator’s engine, which uses the in-hand salary calculator’s salary split and tax engine. FY 2026-27, new tax regime (cheaper in every case here), age under 60, no rent or other deductions, ₹2,400 professional tax.',
  `Neha: CTC ${lakh(CTC)}, no variable pay, HRA half of Basic, the rest special allowance; employer PF (12% of the full Basic) and gratuity (4.81% of Basic) inside the CTC. Gratuity on leaving uses her Basic as the last wage and no DA.`,
  'Structures differ from employer to employer. Your new salary breakup, and how your employer pays PF, decide your numbers.',
];

const SLUG = 'labour-codes';
const title = `The labour code took ${r(cut)} a month off Neha’s salary. She is better off for it`;
write(SLUG, page({
  slug: SLUG, published: '2026-12-22', section: 'salary',
  title,
  description: `New labour codes and in-hand salary: Basic must now be half your pay. On a ${lakh(CTC)} CTC that cuts in-hand by ${r(cut)} a month, adds ${r(n.pf - b.pf)} a year to PF and ${r(gNew - gOld)} to gratuity after ${YEARS} years. Worked out, FY 2026-27.`,
  kicker: 'The honest math · Salary',
  headline: title,
  deck: `The 50% wage rule moved her Basic from ${BEFORE}% to ${AFTER}% of the same CTC. Less in the bank every month, ${r(n.pf - b.pf)} a year more in PF, and ${r(gNew - gOld)} more gratuity if she stays ${YEARS} years.`,
  byline: '<span><b>TaxCompass desk</b> · Figures from our job-offer calculator</span><span>FY 2026-27 tax</span>',
  body,
  madeUp: 'Neha is made up; every figure is real arithmetic from the TaxCompass job-offer calculator, and every rule is from the Code on Wages and the Labour Ministry’s FAQ. Not advice: your own salary breakup decides your numbers.',
  notes,
  sources,
  more: [{ href: '/articles/ctc-vs-in-hand/', title: 'Higher CTC, lower in-hand: why Arjun gets ₹11,465 less a month than Kabir' }, { href: '/articles/tax-regime/', title: 'Without rent, the old tax regime can’t win' }],
  script: `import { offerYear } from '/engine/offer.js';
let rates;
try { rates = await fetch('/data/tax_rates.json').then((r) => r.json()); }
catch { $('r-out').innerHTML = '<p class="warn">The calculator could not load. <a href="/calculators/offer">Open the job-offer calculator</a>.</p>'; }
const pct = (id) => { const v = String($(id).value).trim(); return v === '' ? 0 : parseFloat(v); };
const grat = (basicYear, years) => Math.min(2000000, basicYear / 12 / 26 * 15 * years);
function paint() {
  if (!rates) return;
  const ctc = amount($('r-ctc').value), before = pct('r-before'), after = pct('r-after'), years = Math.round(pct('r-years')), inCtc = $('r-grat').value === 'yes';
  // the least Basic (as % of the CTC) that is half of pay, once employer PF (and gratuity, if inside) come out of the CTC
  const least = 50 / (1 + 0.5 * (0.12 + (inCtc ? 0.0481 : 0)));
  $('r-least').textContent = 'the least the 50% rule allows here is about ' + least.toFixed(1) + '%';
  if (!(ctc >= 100000 && ctc <= 100000000 && before > 0 && before <= 100 && after > 0 && after <= 100 && years >= 0 && years <= 45)) { $('r-out').innerHTML = '<p class="warn">Fill in the CTC, both Basic figures (as % of the CTC) and the years you expect to stay.</p>'; return; }
  const x = offerYear({ ctc, basicPct: before, gratuityInCtc: inCtc }, rates), y = offerYear({ ctc, basicPct: after, gratuityInCtc: inCtc }, rates);
  if (x.error || y.error) { $('r-out').innerHTML = '<p class="warn">' + (x.error || y.error) + '</p>'; return; }
  const ok = x.basic >= x.grossSalary / 2;
  const tr = (k, a, b) => '<tr><th scope="row"><span>' + k + '</span></th><td style="padding-left:14px">' + a + '</td><td style="padding-left:14px">' + b + '</td></tr>';
  $('r-out').innerHTML = '<table class="ledger"><thead><tr><th></th><th scope="col" style="text-align:right">Today</th><th scope="col" style="text-align:right">After</th></tr></thead><tbody>'
    + tr('In hand a month', inr(x.monthly), inr(y.monthly))
    + tr('PF in a year, yours and the employer’s', inr(x.pf), inr(y.pf))
    + tr('Income tax in a year', inr(x.tax), inr(y.tax))
    + (years >= 1 ? tr('Gratuity on leaving after ' + years + (years === 1 ? ' year' : ' years'), inr(grat(x.basic, years)), inr(grat(y.basic, years))) : '')
    + '</tbody></table>'
    + '<p class="verdict">' + (ok ? 'Your Basic is already at least half your pay, so the rule should not force a change.' : 'In hand ' + (y.monthly <= x.monthly ? inr(x.monthly - y.monthly) + ' less' : inr(y.monthly - x.monthly) + ' more') + ' a month; ' + inr(y.pf - x.pf) + ' a year more into PF.') + '</p>'
    + '<p class="warn">PF on the full Basic, new or old regime (whichever is cheaper), no rent or deductions. Gratuity needs five years, or one on a fixed-term contract' + (years >= 1 && years < 5 ? ', so a permanent employee leaving before five years gets none' : '') + '.</p>';
}
document.querySelectorAll('.box input, .box select').forEach((e) => e.addEventListener('input', () => { used(); paint(); }));
paint();`,
}));
console.log('article written:', JSON.stringify(got));

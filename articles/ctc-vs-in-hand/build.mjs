/**
 * "Higher CTC, lower in-hand": two friends, Arjun on ₹22 lakh and Kabir on ₹20 lakh, and why the smaller
 * CTC pays more every month. Figures from the job-offer calculator's engine (public/engine/offer.js, itself
 * the in-hand calculator's salary split and tax engine), which the "Split your own CTC" box also runs. If
 * the engine and the copy disagree, the build stops. The page is articles/lib/page.mjs.
 *   node articles/ctc-vs-in-hand/build.mjs   ->   public/articles/ctc-vs-in-hand/index.html
 */
import { readFileSync } from 'node:fs';
import { offerYear } from '../../public/engine/offer.js';
import { inr, lakh, footnotes, page, write } from '../lib/page.mjs';

const rates = JSON.parse(readFileSync(new URL('../../public/data/tax_rates.json', import.meta.url), 'utf8'));

// ---------------------------------------------------------------- the story's numbers, from the engine
// Arjun: ₹22 lakh, 10% of it a target bonus that paid 60% this year, Basic half the CTC, gratuity counted inside the CTC.
// Kabir: ₹20 lakh, all fixed, Basic 40% of the CTC, gratuity on top. Both: employer PF inside the CTC, new regime, no rent.
const ARJUN = { ctc: 2200000, variablePct: 10, payoutPct: 60, gratuityInCtc: true, basicPct: 50 };
const KABIR = { ctc: 2000000, basicPct: 40 };
const a = offerYear(ARJUN, rates), k = offerYear(KABIR, rates), aFull = offerYear({ ...ARJUN, payoutPct: 100 }, rates);
if (a.error || k.error || aFull.error) throw new Error(a.error || k.error || aFull.error);
const paper = (y, o) => y.variableShortfall + (o.gratuityInCtc ? y.gratuity : 0);   // in the CTC, never paid this year
const kGratuityOnTop = k.gratuity;                                                 // Kabir's, set aside over and above his CTC
const gap = Math.round(k.monthly) - Math.round(a.monthly);
const yours = (y) => y.cash + y.pf;                                                // in the bank, plus PF: money that is his
// every rupee of each CTC is accounted for: in the bank, PF, tax, or never paid
for (const [y, o] of [[a, ARJUN], [k, KABIR]]) {
  const sum = y.cash + y.pf + y.tax + y.professionalTax + paper(y, o);
  if (Math.abs(sum - o.ctc) > 1) throw new Error(`the split of ${o.ctc} adds up to ${sum}`);
}

const expect = { aMonth: 124633, kMonth: 136098, gap: 11465, aCash: 1615460, kCash: 1633170, aPf: 264000, kPf: 192000, aPaper: 140910, yoursLead: 54290, fullLead: 51980, kGrat: 38480 };
const got = { aMonth: Math.round(a.monthly), kMonth: Math.round(k.monthly), gap, aCash: Math.round(a.cash), kCash: Math.round(k.cash), aPf: Math.round(a.pf), kPf: Math.round(k.pf), aPaper: Math.round(paper(a, ARJUN)), yoursLead: Math.round(yours(a) - yours(k)), fullLead: Math.round(aFull.cash - k.cash), kGrat: Math.round(kGratuityOnTop) };
for (const key of Object.keys(expect)) if (got[key] !== expect[key]) throw new Error(`${key}: engine ${got[key]}, copy ${expect[key]}`);
if (a.regime !== 'new' || k.regime !== 'new') throw new Error('the regimes changed');

const { notes, mark } = footnotes();
const r = (n) => inr(n);
const row = (label, x, y, cls = '') => `<tr${cls ? ` class="${cls}"` : ''}><td>${label}</td><td>${x}</td><td>${y}</td></tr>`;
const dash = '<span class="no">nil</span>';
const pfCap = mark('PF here is 12% of the full Basic, from you and from the employer. Some employers pay it only on a capped wage instead; then both friends’ PF is the same, and the Basic gap stops mattering.');
const fiveYears = mark('Gratuity is generally paid only once you have five years of continuous service with the employer. It works out to 15 days’ Basic for each year of service, which is why employers set aside 4.81% of Basic a year (15 ÷ 26 ÷ 12).');

const body = `
  <p class="lead">Arjun and Kabir went to college together and switched jobs the same month. Arjun’s offer letter says ${lakh(ARJUN.ctc)} a year. Kabir’s says ${lakh(KABIR.ctc)}. Then the first salary came in.</p>
  <div class="talk">
    <p><b>Arjun</b>“${lakh(ARJUN.ctc)} CTC. Dinner’s on me.”</p>
    <p><b>Kabir</b>“Sure. What hit your account this month?”</p>
    <p><b>Arjun</b>“${r(a.monthly)}.”</p>
    <p><b>Kabir</b>“Mine was ${r(k.monthly)}.”</p>
  </div>
  <p>Same city, same new tax regime, no rent or deductions. Arjun’s CTC is ${lakh(ARJUN.ctc - KABIR.ctc)} higher, and he gets <b>${r(gap)} less every month</b>. Nobody has cheated him. His CTC is simply built differently.</p>

  <h2>Where each CTC goes, in a year</h2>
  <table class="cities labels"><thead><tr><th scope="col"></th><th scope="col">Arjun</th><th scope="col">Kabir</th></tr></thead><tbody>
    ${row('CTC on the offer letter', r(ARJUN.ctc), r(KABIR.ctc))}
    ${row('Paid into the bank, after tax', r(a.cash), r(k.cash), 'hi')}
    ${row(`PF: his 12% and the employer’s${pfCap}`, r(a.pf), r(k.pf))}
    ${row('Income tax and professional tax', r(a.tax + a.professionalTax), r(k.tax + k.professionalTax))}
    ${row('Bonus target that was not paid', r(a.variableShortfall), dash)}
    ${row(`Gratuity counted inside the CTC${fiveYears}`, r(a.gratuity), dash)}
  </tbody></table>
  <p class="note">Each column adds up to the CTC. Arjun’s bank figure includes his bonus, paid once a year; his monthly salary does not. Kabir’s employer also sets aside ${r(kGratuityOnTop)} of gratuity a year, but on top of his CTC.</p>

  <h2>Three lines in the offer letter</h2>
  <p><b>Variable pay.</b> ${lakh(a.target)} of Arjun’s CTC is a target bonus. In a weak year it paid 60%: ${lakh(a.expected)}. The other ${r(a.variableShortfall)} was in his CTC and never reached him. Even the part that was paid comes once a year, so it is not in his monthly salary.</p>
  <p><b>Basic.</b> Arjun’s Basic is half his CTC; Kabir’s is 40%. PF is 12% of Basic, from both sides, so ${r(a.pf)} of Arjun’s year goes into PF against Kabir’s ${r(k.pf)}. The employer’s half is carved out of the CTC, and his own half comes off the payslip.</p>
  <p><b>Gratuity.</b> Arjun’s employer counts ${r(a.gratuity)} of gratuity inside his CTC. He gets it only if he stays five years. If he leaves in year three, it was never his.</p>

  <div class="figure"><div class="big">${lakh(Math.round(paper(a, ARJUN) / 1000) * 1000)}</div><span class="cap">of Arjun’s CTC this year that he will never see if he leaves before five years</span></div>

  <h2>So who is richer?</h2>
  <p><b>To spend, Kabir.</b> ${r(gap)} more every month, and ${r(k.cash - a.cash)} more over the year even after Arjun’s bonus lands.</p>
  <p><b>Counting PF, Arjun.</b> PF is still his money, only locked away. Bank plus PF, Arjun is ahead by ${r(yours(a) - yours(k))} a year.</p>
  <p><b>In a good year, Arjun.</b> If his bonus pays in full, he ends the year ${r(aFull.cash - k.cash)} ahead in the bank, though his monthly salary is still lower.</p>
  <p>Neither CTC tells you any of this. Before you compare yours with a friend’s, or one offer with another, ask three things: how much is variable, and what did it really pay last year? What share of the CTC is Basic? And is gratuity inside the CTC?</p>

  <section class="box" aria-label="Split your own CTC">
    <div class="box-head"><b>Split your own CTC</b><span>Our job-offer calculator</span></div>
    <div class="box-body">
      <div class="fields">
        <label>CTC on the offer letter (₹ a year)<input id="r-ctc" inputmode="numeric" value="22,00,000"></label>
        <label>Basic, % of the CTC <small>on the salary breakup</small><input id="r-basic" inputmode="decimal" value="50"></label>
        <label>Variable pay, % of the CTC<input id="r-var" inputmode="decimal" value="10"></label>
        <label>Bonus you expect to be paid, % of the target<input id="r-pay" inputmode="decimal" value="60"></label>
        <label>Gratuity counted inside the CTC?<select id="r-grat"><option value="yes" selected>Yes, the letter includes it</option><option value="no">No, or not mentioned</option></select></label>
      </div>
      <div id="r-out" aria-live="polite"></div>
    </div>
  </section>

  <p class="share-end">Comparing CTCs with a friend? <button type="button" class="share-btn" data-share>Share</button></p>`;

const sources = [
  'Worked out by the TaxCompass job-offer calculator’s engine, which uses the in-hand salary calculator’s salary split and tax engine. FY 2026-27, new tax regime (cheaper for both here), age under 60, no rent or other deductions, ₹2,400 professional tax.',
  `Arjun: CTC ${lakh(ARJUN.ctc)}, 10% variable paid at 60%, Basic 50% of the CTC, employer PF and gratuity inside the CTC. Kabir: CTC ${lakh(KABIR.ctc)}, no variable pay, Basic 40% of the CTC, employer PF inside the CTC and gratuity on top. HRA is half of Basic for both; the rest is special allowance.`,
  'The monthly salary leaves out the yearly bonus; the tax is shared between the salary and the bonus in proportion to each.',
  'Structures differ from employer to employer, and so do these numbers. Your salary breakup, and last year’s actual bonus payout, decide yours.',
];

const SLUG = 'ctc-vs-in-hand';
const title = `Higher CTC, lower in-hand: why Arjun gets ${r(gap)} less a month than Kabir`;
write(SLUG, page({
  slug: SLUG, published: '2026-12-20', section: 'salary',
  title,
  description: `CTC vs in-hand salary: Arjun’s CTC is ${lakh(ARJUN.ctc - KABIR.ctc)} higher than Kabir’s, yet he takes home ${r(gap)} less a month. Variable pay, Basic and gratuity explain it, and decide who is really richer. Worked out after tax, FY 2026-27.`,
  kicker: 'The honest math · Salary',
  headline: title,
  deck: `Arjun’s CTC is ${lakh(ARJUN.ctc - KABIR.ctc)} higher. Kabir’s bank account gets ${r(gap)} more every month. Three lines in the offer letter explain it, and decide who is actually richer.`,
  byline: '<span><b>TaxCompass desk</b> · Figures from our job-offer calculator</span><span>FY 2026-27 tax</span>',
  body,
  madeUp: 'Arjun and Kabir are made up; every figure is real arithmetic from the TaxCompass job-offer calculator. Not advice: your own salary breakup decides your numbers.',
  notes,
  sources,
  more: [{ href: '/articles/tax-regime/', title: 'Without rent, the old tax regime can’t win' }, { href: '/articles/prepay-or-invest/', title: 'Prepay the home loan or invest? It comes down to 8.7%' }],
  script: `import { offerYear } from '/engine/offer.js';
let rates;
try { rates = await fetch('/data/tax_rates.json').then((r) => r.json()); }
catch { $('r-out').innerHTML = '<p class="warn">The calculator could not load. <a href="/calculators/offer">Open the job-offer calculator</a>.</p>'; }
const pct = (id) => { const v = String($(id).value).trim(); return v === '' ? 0 : parseFloat(v); };
function paint() {
  if (!rates) return;
  const ctc = amount($('r-ctc').value), basic = pct('r-basic'), vari = pct('r-var'), pay = pct('r-pay'), grat = $('r-grat').value === 'yes';
  if (!(ctc >= 100000 && ctc <= 100000000 && basic > 0 && basic <= 100 && vari >= 0 && vari <= 60 && pay >= 0 && pay <= 200)) { $('r-out').innerHTML = '<p class="warn">Fill in the CTC, Basic (as % of the CTC), variable pay (0 to 60%) and the payout you expect.</p>'; return; }
  const y = offerYear({ ctc, basicPct: basic, variablePct: vari, payoutPct: pay, gratuityInCtc: grat }, rates);
  if (y.error) { $('r-out').innerHTML = '<p class="warn">' + y.error + '</p>'; return; }
  const never = y.variableShortfall + (grat ? y.gratuity : 0);
  $('r-out').innerHTML = '<table class="ledger"><tbody>'
    + '<tr><th scope="row"><span>In hand a month</span></th><td>' + inr(y.monthly) + '</td></tr>'
    + '<tr><th scope="row"><span>Paid to you in the year, after tax' + (y.expected > 0 ? ', bonus included' : '') + '</span></th><td>' + inr(y.cash) + '</td></tr>'
    + '<tr><th scope="row"><span>PF, yours and the employer’s</span></th><td>' + inr(y.pf) + '</td></tr>'
    + '<tr><th scope="row"><span>Income tax and professional tax</span></th><td>' + inr(y.tax + y.professionalTax) + '</td></tr>'
    + (never > 0 ? '<tr><th scope="row"><span>' + (y.variableShortfall > 0 && grat ? 'Unpaid bonus, and gratuity you get only after five years' : y.variableShortfall > 0 ? 'Bonus target not paid' : 'Gratuity you get only after five years') + '</span></th><td>' + inr(never) + '</td></tr>' : '')
    + '</tbody></table>'
    + '<p class="verdict">₹' + Math.round(100 * y.cash / ctc) + ' of every ₹100 of your CTC reaches your bank this year; ₹' + Math.round(100 * y.pf / ctc) + ' goes into PF.</p>'
    + '<p class="warn">New or old regime, whichever is cheaper, with no rent or deductions. Comparing two offers? <a href="/calculators/offer">The job-offer calculator</a> puts them side by side, with joining bonuses, stock and a second year.</p>';
}
document.querySelectorAll('.box input, .box select').forEach((e) => e.addEventListener('input', () => { used(); paint(); }));
paint();`,
}));
console.log('article written:', JSON.stringify(got));

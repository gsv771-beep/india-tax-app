/**
 * "Without rent, the old tax regime can’t win": every salary from ₹10 lakh to ₹50 lakh through both regimes with
 * the site's own engine (public/js/quick-engine.js, the salary calculator's), and a "Run the numbers" box that runs
 * the same engine on the same rates. Every figure in the text is computed here; if the engine and the copy
 * disagree, the build stops. The page around it is articles/lib/page.mjs.
 *   node articles/tax-regime/build.mjs   ->   public/articles/tax-regime/index.html
 *
 * HRA: 50% of Basic in eight cities from FY 2026-27 (the Income-tax Rules, 2026 added Bengaluru, Hyderabad, Pune
 * and Ahmedabad to the four), 40% elsewhere; the engine's DEFAULT_FLAGS.hraEightCityMetro. Meera rents in Gurugram,
 * which stays at 40%.
 */
import { readFileSync } from 'node:fs';
import { quickAnswer } from '../../public/js/quick-engine.js';
import { inr, lakh, ledger, footnotes, page, write } from '../lib/page.mjs';

const rates = JSON.parse(readFileSync(new URL('../../public/data/tax_rates.json', import.meta.url), 'utf8'));
const std = rates.standard_deductions.salary;
// no professional tax anywhere in the story (Meera's payslip, in Gurugram, shows none; it is at most ₹2,500 a year and
// only some states charge it); the box has a field for it
const qa = (q) => quickAnswer({ professionalTax: 0, ...q }, rates);

// ---------------------------------------------------------------- the story's numbers, from the engine
// Meera: ₹18 lakh CTC, renting in Gurugram at ₹30,000 a month, health insurance ₹25,000, nothing else beyond her PF
const MEERA = { ctc: 1800000, city: 'Other', rentMonthly: 30000, healthSelf: 25000 };
const meera = qa(MEERA);
const meeraMax = qa({ ...MEERA, other80c: 150000, nps1b: 50000 });              // 80C filled, ₹50,000 into NPS
const mumbai = qa({ ...MEERA, city: 'Mumbai', rentMonthly: 45000, other80c: 150000, nps1b: 50000 });
// the same in Bengaluru: 50% this year; at last year's 40% (the 'Other' column) the answer was the other way
const blr = qa({ ...MEERA, city: 'Bengaluru', rentMonthly: 45000, other80c: 150000, nps1b: 50000 });
const blrBefore = qa({ ...MEERA, city: 'Other', rentMonthly: 45000, other80c: 150000, nps1b: 50000 });
const extraLocked = (meeraMax.claimed.s80c - meera.claimed.s80c) + meeraMax.claimed.nps;

// the break-even, salary by salary, with nothing beyond PF
const CTCS = [1000000, 1200000, 1500000, 1800000, 2000000, 2500000, 3000000, 4000000, 5000000];
const ladder = CTCS.map((ctc) => { const a = qa({ ctc }); return { ctc, newTax: a.tax.new, oldTax: a.tax.old, needed: a.needed }; });
// no rent, every usual deduction to its limit: 80C ₹1.5 lakh, health insurance ₹25,000, NPS ₹50,000, home-loan interest ₹2 lakh
const ALL = { other80c: 150000, healthSelf: 25000, nps1b: 50000, homeLoanInterest: 200000 };
const noRent = CTCS.map((ctc) => { const a = qa({ ctc, ...ALL }); return { ctc, better: a.better, saves: a.saves, claimed: a.claimed.total, needed: a.needed, same: a.same }; });
const usualMax = noRent[0].claimed;                       // ₹4.25 lakh
const withParents = usualMax + 50000;                      // senior parents' health insurance on top
const smallestNeed = Math.min(...ladder.filter((r) => r.ctc >= 1200000).map((r) => r.needed));
// the rent at which the old regime starts to win: 80C full, health ₹25,000, NPS ₹50,000, no home loan
const rentToWin = (ctc, city) => {
  const old = (r) => { const a = qa({ ctc, city, rentMonthly: r, other80c: 150000, healthSelf: 25000, nps1b: 50000 }); return a.tax.old < a.tax.new; };
  if (!old(500000)) return null;
  let lo = 0, hi = 500000;
  while (hi - lo > 100) { const m = (lo + hi) / 2; if (old(m)) hi = m; else lo = m; }
  return Math.ceil(hi / 1000) * 1000;
};
const rentRows = CTCS.filter((c) => c >= 1200000).map((ctc) => ({ ctc, metro: rentToWin(ctc, 'Mumbai'), other: rentToWin(ctc, 'Other') }));
const stdGap = Math.round((std.new_regime - std.old_regime) * 0.3 * 1.04);   // what the wrong ₹75,000 hides at the 30% slab, with cess

// the copy below quotes these; a change in the rates or the engine stops the build until the text is re-read
const expect = { meeraNew: 128340, meeraOld: 191570, meeraClaimed: 403000, meeraNeeded: 605638, meeraMaxOld: 162860, mumbaiOld: 110140, blrOld: 110140, blrBeforeOld: 134780, usualMax: 425000, smallestNeed: 521226, rent18Metro: 40000, rent15Other: 31000 };
const got = { meeraNew: meera.tax.new, meeraOld: meera.tax.old, meeraClaimed: meera.claimed.total, meeraNeeded: Math.round(meera.needed), meeraMaxOld: meeraMax.tax.old, mumbaiOld: mumbai.tax.old, blrOld: blr.tax.old, blrBeforeOld: blrBefore.tax.old, usualMax, smallestNeed: Math.round(smallestNeed), rent18Metro: rentRows.find((r) => r.ctc === 1800000).metro, rent15Other: rentRows.find((r) => r.ctc === 1500000).other };
for (const k of Object.keys(expect)) if (Math.round(got[k]) !== expect[k]) throw new Error(`${k}: engine ${got[k]}, copy ${expect[k]}`);
if (noRent.some((r) => r.ctc >= 1200000 && r.better !== 'new')) throw new Error('the headline no longer holds: the old regime wins somewhere without rent');
if (meera.better !== 'new' || meeraMax.better !== 'new' || mumbai.better !== 'old' || blr.better !== 'old' || blrBefore.better !== 'new') throw new Error('the story’s verdicts changed');

const { notes, mark } = footnotes();
const lakhs = (n) => `₹${(n / 1e5).toFixed(2).replace(/\.?0+$/, '')} lakh`;
const ctcLabel = (c) => `₹${c / 1e5} lakh`;

const body = `
  <p class="lead">Every January the email arrives: submit your investment proofs. Meera, 29, an analyst in Gurugram on ₹18 lakh, starts hunting for 80C receipts. A colleague is sure: “You pay rent. HRA alone makes the old regime worth it.”</p>
  <p>It doesn’t.</p>

  <h2>Meera’s deductions</h2>
  <p>Her ₹18 lakh CTC pays a Basic of ${inr(meera.pay.basic)} and HRA of ${inr(meera.pay.hra)}; ${inr(meera.pay.employerPf)} of it is her employer’s PF. Her payslip shows no professional tax. She pays ₹30,000 a month in rent and has a ₹25,000 health policy. In the old regime, this is what she can take off her income:</p>
  ${ledger([['Her PF, counted in 80C', meera.claimed.s80c], ['HRA exemption, on ₹30,000 rent', meera.claimed.hra], ['Health insurance (80D)', meera.claimed.health]],
    `<tfoot><tr><th scope="row">What she can claim</th><td>${inr(meera.claimed.total)}</td></tr><tr class="sub"><th scope="row">What the old regime needs, just to tie</th><td>${inr(meera.needed)}</td></tr><tr class="cash"><th scope="row">The new regime saves her</th><td>${inr(meera.saves)}</td></tr></tfoot>`)}
  <div class="figure"><div class="big">${lakhs(meera.needed)}</div><span class="cap">of deductions before the old regime even ties, on an ₹18 lakh salary</span></div>
  <p>Even if she fills 80C and puts ₹50,000 into NPS, locking away ${inr(extraLocked)} more, the new regime still saves her ${inr(meeraMax.saves)}.</p>

  <section class="box" aria-label="Run the numbers">
    <div class="box-head"><b>Run the numbers</b><span>Our salary calculator</span></div>
    <div class="box-body">
      <div class="fields">
        <label>Your CTC (₹ a year)<input id="r-ctc" inputmode="numeric" value="18,00,000"></label>
        <label>City you rent in<select id="r-city"><option value="Mumbai">Mumbai</option><option value="Delhi">Delhi</option><option value="Kolkata">Kolkata</option><option value="Chennai">Chennai</option><option value="Bengaluru">Bengaluru</option><option value="Hyderabad">Hyderabad</option><option value="Pune">Pune</option><option value="Ahmedabad">Ahmedabad</option><option value="Other" selected>Anywhere else (Gurugram, Noida…)</option></select></label>
        <label>Rent (₹ a month) <small>0 if you don’t pay rent</small><input id="r-rent" inputmode="numeric" value="30,000"></label>
        <label>80C beyond your PF (₹ a year) <small>PPF, ELSS, life cover, children’s fees</small><input id="r-80c" inputmode="numeric" placeholder="0"></label>
        <label>Health insurance (₹ a year) <small>your family’s; up to ₹25,000 counts</small><input id="r-health" inputmode="numeric" value="25,000"></label>
        <label>Your own NPS (₹ a year) <small>80CCD(1B), up to ₹50,000</small><input id="r-nps" inputmode="numeric" placeholder="0"></label>
        <label>Professional tax (₹ a year) <small>as on your payslip; at most ₹2,500</small><input id="r-pt" inputmode="numeric" placeholder="0"></label>
        <label>Home-loan interest (₹ a year) <small>a home you live in, up to ₹2 lakh</small><input id="r-hl" inputmode="numeric" placeholder="0"></label>
      </div>
      <div id="r-out" aria-live="polite"></div>
    </div>
  </section>

  <h2>Only rent can close the gap</h2>
  <p>Without rent, the most a salaried person can usually claim is ${lakhs(usualMax)}: 80C, health insurance, NPS and ₹2 lakh of home-loan interest (${lakhs(withParents)} with senior parents’ insurance). From ₹12 lakh up, the old regime needs at least ${lakhs(smallestNeed)}. So without rent, the new regime wins at every salary from ₹12 lakh up.</p>
  <p>Rent is different: the HRA exemption grows with it, up to 50% of Basic in eight cities and 40% elsewhere. Here is the rent at which the old regime starts to win:</p>
  <table class="cities"><thead><tr><th scope="col">CTC</th><th scope="col">Deductions to tie</th><th scope="col">Rent, eight cities</th><th scope="col">Rent, elsewhere</th></tr></thead><tbody>
  ${rentRows.map((r) => `<tr${r.ctc === 1800000 ? ' class="hi"' : ''}><td>${ctcLabel(r.ctc)}</td><td>${lakhs(ladder.find((l) => l.ctc === r.ctc).needed)}</td>${[r.metro, r.other].map((v) => (v ? `<td>${inr(v)}</td>` : '<td class="no">never</td>')).join('')}</tr>`).join('')}
  </tbody></table>
  <p class="note">Rent a month, with 80C full, ₹25,000 health insurance and ₹50,000 in NPS. The eight cities: Mumbai, Delhi, Kolkata, Chennai, Bengaluru, Hyderabad, Pune, Ahmedabad; Gurugram and Noida are “elsewhere”. Why the numbers move oddly: up to ₹12 lakh of taxable income the new regime’s tax is nil, so ₹12 lakh needs more deductions than ₹15 lakh; above ₹24 lakh both regimes charge 30% on the next rupee, so the amount needed stops growing. “Never”: at ₹12 lakh, rent and these deductions together stay below what is needed; at ₹18–25 lakh elsewhere, the 40% cap on HRA runs out first, and at ₹30 lakh a bigger Basic lifts that cap again. Education-loan interest, donations and disability deductions (80E, 80G, 80U, 80DD) can change all of this.</p>

  <h2>New this year: Bengaluru</h2>
  <p>From April 2026, Bengaluru, Hyderabad, Pune and Ahmedabad get the 50% that Mumbai and Delhi always had. Meera on the same salary, paying ₹45,000 rent in Bengaluru with 80C and NPS full: the old regime now wins by ${inr(blr.saves)}. Under last year’s rule, the new regime won by ${inr(blrBefore.saves)}.</p>

  <div class="aside"><h3>Two things the guides get wrong</h3><ul>
    <li>The old regime’s standard deduction is ${inr(std.old_regime)}, not ${inr(std.new_regime)}. Using ${inr(std.new_regime)} for both flatters it by up to ${inr(stdGap)} a year.</li>
    <li>HRA is 50% of Basic in eight cities now, not four.</li>
  </ul></div>

  <p>Run the box with your own numbers. Whatever you told your employer, the choice that counts is the one in your return: with no business income you can pick either regime each year, if you file by 31 July 2027 for this year’s income.</p>

  <p class="share-end">Know someone collecting 80C receipts this month? <button type="button" class="share-btn" data-share>Share</button></p>`;

const sources = `Assumptions, as in our salary calculator: Basic is 50% of the CTC and HRA is 50% of Basic; employer PF (12% of Basic) is inside the CTC, gratuity is not; no professional tax (it is at most ₹2,500 a year and only some states charge it; the box has a field for it); age under 60; no income other than salary; 4% health and education cess included. Rates for FY 2026-27 (tax year 2026-27): the Income-tax Act, 2025 came into force on 1 April 2026 and renumbered the sections without changing slabs, rebate or standard deduction; we give the familiar 1961 numbers (80C, 80D, 24(b)) and, where confirmed, the 2025 ones. Standard deduction ${inr(std.new_regime)} (new) and ${inr(std.old_regime)} (old), section 19(1) of the 2025 Act, formerly 16(ia). The new regime’s rebate cancels the tax up to ₹12 lakh of taxable income (section 156, formerly 87A). HRA exemption: the least of the HRA received, rent paid minus 10% of Basic, and 50% of Basic in Mumbai, Delhi, Kolkata, Chennai, Bengaluru, Hyderabad, Pune and Ahmedabad (the last four from FY 2026-27, under rule 279 of the Income-tax Rules, 2026, Notification 22/2026, G.S.R. 198(E), 20 March 2026) or 40% elsewhere. Regime choice: section 202 of the 2025 Act (formerly 115BAC); without business income it is made in the return each year, by the due date. Deduction limits: 80C ₹1.5 lakh; 80D ₹25,000 for a family under 60 and ₹50,000 more for parents over 60; 80CCD(1B) ₹50,000; home-loan interest on a home you live in ₹2 lakh. Primary sources: the Income-tax Act, 2025 as amended by the Finance Act 2026 (incometaxindia.gov.in) and the Budget 2026 documents (indiabudget.gov.in).`;

const SLUG = 'tax-regime';
write(SLUG, page({
  slug: SLUG, published: '2026-12-17', section: 'salary',
  title: 'Without rent, the old tax regime can’t win',
  description: `On an ₹18 lakh salary the old tax regime needs ${lakhs(meera.needed)} of deductions just to tie with the new one. Without rent, the usual deductions top out at ${lakhs(usualMax)}. The break-even at every salary from ₹10 lakh to ₹50 lakh, and the rent that tips it, for FY 2026-27.`,
  kicker: 'The honest math · Tax',
  headline: 'Without rent, the old tax regime can’t win',
  deck: 'We ran every salary from ₹12 lakh to ₹50 lakh through both regimes, with every usual deduction claimed. Only the rent you pay can still tip it.',
  byline: '<span><b>TaxCompass desk</b> · Figures from our salary calculator</span><span>FY 2026-27 rates</span>',
  body,
  madeUp: 'Meera is made up; every figure is real arithmetic from the TaxCompass salary calculator. Not advice: your own salary structure, rent and deductions decide it, so run your numbers or ask a chartered accountant before you choose.',
  notes,
  sources,
  more: [{ href: '/articles/prepay-or-invest/', title: 'Prepay the home loan or invest? It comes down to 8.7%' }, { href: '/articles/flat-cost/', title: 'The ₹1 crore flat that needs ₹40.38 lakh of your own cash' }],
  script: `import { quickAnswer } from '/js/quick-engine.js';
let RATES;
try { RATES = await fetch('/data/tax_rates.json').then((r) => r.json()); }
catch { $('r-out').innerHTML = '<p class="warn">The calculator could not load. <a href="/calculators/salary#detail">Open it on its own page</a>.</p>'; }
const lakhs = (n) => '₹' + (n / 1e5).toFixed(2).replace(/\\.?0+$/, '') + ' lakh';
function paint() {
  if (!RATES) return;
  const ctc = amount($('r-ctc').value);
  if (!(ctc >= 100000)) { $('r-out').innerHTML = '<p class="warn">Type your CTC, for example 18,00,000 or 18 lakh.</p>'; return; }
  const v = (id) => { const n = amount($(id).value); return n > 0 ? n : 0; };
  const a = quickAnswer({ ctc, city: $('r-city').value, rentMonthly: v('r-rent'), other80c: v('r-80c'), healthSelf: v('r-health'), nps1b: v('r-nps'), homeLoanInterest: v('r-hl'), professionalTax: Math.min(2500, v('r-pt')) }, RATES);
  if (!a || a.error) { $('r-out').innerHTML = '<p class="warn">' + ((a && a.error) || 'That CTC could not be split into a salary.') + '</p>'; return; }
  const c = a.claimed;
  const rows = [['Your PF and other 80C', c.s80c], ['HRA exemption', c.hra], ['Health insurance', c.health], ['Your own NPS', c.nps], ['Home-loan interest', c.homeLoan]].filter((r) => r[1] > 0);
  $('r-out').innerHTML = '<table class="ledger"><tbody>' + rows.map((r) => '<tr><th scope="row"><span>' + r[0] + '</span></th><td>' + inr(r[1]) + '</td></tr>').join('') + '</tbody><tfoot>'
    + '<tr><th scope="row">Your old-regime deductions</th><td>' + inr(c.total) + '</td></tr>'
    + (a.needed != null ? '<tr class="sub"><th scope="row">Needed to tie</th><td>' + inr(a.needed) + '</td></tr>' : '')
    + '<tr><th scope="row">Income tax, new regime</th><td>' + inr(a.tax.new) + '</td></tr>'
    + '<tr class="sub"><th scope="row">Income tax, old regime</th><td>' + inr(a.tax.old) + '</td></tr></tfoot></table>'
    + '<p class="verdict">' + (a.same ? 'Both regimes cost the same.' : 'The ' + a.better + ' regime saves you ' + inr(a.saves) + ' a year.') + '</p>'
    + (a.better === 'new' && a.needed != null && !a.same ? '<p class="warn">The old regime needs ' + inr(Math.max(0, a.needed - c.total)) + ' more in deductions to tie.</p>' : '')
    + '<p class="warn"><a href="/calculators/salary#detail">The full calculation</a> adds your own Basic, bonus, a let-out home and every other deduction.</p>';
}
document.querySelectorAll('.box input, .box select').forEach((e) => e.addEventListener('input', () => { used(); paint(); }));
paint();`,
}));
console.log('article written:', JSON.stringify({ meera: { new: meera.tax.new, old: meera.tax.old, needed: Math.round(meera.needed) }, usualMax, smallestNeed: Math.round(smallestNeed), rentRows, notes: notes.length }));

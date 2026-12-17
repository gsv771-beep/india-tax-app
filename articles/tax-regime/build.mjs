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

// ---------------------------------------------------------------- the story's numbers, from the engine
// Meera: ₹18 lakh CTC, renting in Gurugram at ₹30,000 a month, health insurance ₹25,000, nothing else beyond her PF
const MEERA = { ctc: 1800000, city: 'Other', rentMonthly: 30000, healthSelf: 25000 };
const meera = quickAnswer(MEERA, rates);
const meeraMax = quickAnswer({ ...MEERA, other80c: 150000, nps1b: 50000 }, rates);              // 80C filled, ₹50,000 into NPS
const mumbai = quickAnswer({ ...MEERA, city: 'Mumbai', rentMonthly: 45000, other80c: 150000, nps1b: 50000 }, rates);
// the same in Bengaluru: 50% this year; at last year's 40% (the 'Other' column) the answer was the other way
const blr = quickAnswer({ ...MEERA, city: 'Bengaluru', rentMonthly: 45000, other80c: 150000, nps1b: 50000 }, rates);
const blrBefore = quickAnswer({ ...MEERA, city: 'Other', rentMonthly: 45000, other80c: 150000, nps1b: 50000 }, rates);
const extraLocked = (meeraMax.claimed.s80c - meera.claimed.s80c) + meeraMax.claimed.nps;

// the break-even, salary by salary, with nothing beyond PF
const CTCS = [1000000, 1200000, 1500000, 1800000, 2000000, 2500000, 3000000, 4000000, 5000000];
const ladder = CTCS.map((ctc) => { const a = quickAnswer({ ctc }, rates); return { ctc, newTax: a.tax.new, oldTax: a.tax.old, needed: a.needed }; });
// no rent, every usual deduction to its limit: 80C ₹1.5 lakh, health insurance ₹25,000, NPS ₹50,000, home-loan interest ₹2 lakh
const ALL = { other80c: 150000, healthSelf: 25000, nps1b: 50000, homeLoanInterest: 200000 };
const noRent = CTCS.map((ctc) => { const a = quickAnswer({ ctc, ...ALL }, rates); return { ctc, better: a.better, saves: a.saves, claimed: a.claimed.total, needed: a.needed, same: a.same }; });
const usualMax = noRent[0].claimed;                       // ₹4.25 lakh
const withParents = usualMax + 50000;                      // senior parents' health insurance on top
const smallestNeed = Math.min(...ladder.filter((r) => r.ctc >= 1200000).map((r) => r.needed));
// the rent at which the old regime starts to win: 80C full, health ₹25,000, NPS ₹50,000, no home loan
const rentToWin = (ctc, city) => {
  const old = (r) => { const a = quickAnswer({ ctc, city, rentMonthly: r, other80c: 150000, healthSelf: 25000, nps1b: 50000 }, rates); return a.tax.old < a.tax.new; };
  if (!old(500000)) return null;
  let lo = 0, hi = 500000;
  while (hi - lo > 100) { const m = (lo + hi) / 2; if (old(m)) hi = m; else lo = m; }
  return Math.ceil(hi / 1000) * 1000;
};
const rentRows = CTCS.filter((c) => c >= 1200000).map((ctc) => ({ ctc, metro: rentToWin(ctc, 'Mumbai'), other: rentToWin(ctc, 'Other') }));
const stdGap = Math.round((std.new_regime - std.old_regime) * 0.3 * 1.04);   // what the wrong ₹75,000 hides at the 30% slab, with cess

// the copy below quotes these; a change in the rates or the engine stops the build until the text is re-read
const expect = { meeraNew: 128340, meeraOld: 190820, meeraClaimed: 403000, meeraNeeded: 603238, meeraMaxOld: 162120, mumbaiOld: 109640, blrOld: 109640, blrBeforeOld: 134040, usualMax: 425000, smallestNeed: 518826, rent18Metro: 40000, rent15Other: 31000 };
const got = { meeraNew: meera.tax.new, meeraOld: meera.tax.old, meeraClaimed: meera.claimed.total, meeraNeeded: Math.round(meera.needed), meeraMaxOld: meeraMax.tax.old, mumbaiOld: mumbai.tax.old, blrOld: blr.tax.old, blrBeforeOld: blrBefore.tax.old, usualMax, smallestNeed: Math.round(smallestNeed), rent18Metro: rentRows.find((r) => r.ctc === 1800000).metro, rent15Other: rentRows.find((r) => r.ctc === 1500000).other };
for (const k of Object.keys(expect)) if (Math.round(got[k]) !== expect[k]) throw new Error(`${k}: engine ${got[k]}, copy ${expect[k]}`);
if (noRent.some((r) => r.ctc >= 1200000 && r.better !== 'new')) throw new Error('the headline no longer holds: the old regime wins somewhere without rent');
if (meera.better !== 'new' || meeraMax.better !== 'new' || mumbai.better !== 'old' || blr.better !== 'old' || blrBefore.better !== 'new') throw new Error('the story’s verdicts changed');

const { notes, mark } = footnotes();
const lakhs = (n) => `₹${(n / 1e5).toFixed(2).replace(/\.?0+$/, '')} lakh`;
const ctcLabel = (c) => `₹${c / 1e5} lakh`;

const body = `
  <p class="lead">Every January the email arrives: submit your investment proofs by the 31st. Meera, 29, an analyst in Gurugram on a CTC of ₹18 lakh, starts the usual hunt for 80C receipts. A colleague is certain the old regime is the smart one: “You pay rent. HRA alone makes it worth it.”</p>
  <div class="talk">
    <p><b>Meera</b>“So I switch to the old regime and claim my rent?”</p>
    <p><b>Colleague</b>“Rent, PF, insurance. It all adds up.”</p>
  </div>
  <p>It adds up. It doesn’t add up to enough.</p>

  <h2>Meera’s deductions</h2>
  <p>She pays ₹30,000 a month in rent, has a ₹25,000 health policy, and her PF already counts towards 80C. In the old regime that is what she can take off her income:</p>
  ${ledger([['Her PF, counted in 80C', meera.claimed.s80c], ['HRA exemption, on ₹30,000 rent', meera.claimed.hra], ['Health insurance (80D)', meera.claimed.health]],
    `<tfoot><tr><th scope="row">What she can claim</th><td>${inr(meera.claimed.total)}</td></tr><tr class="sub"><th scope="row">What the old regime needs, just to tie</th><td>${inr(meera.needed)}</td></tr></tfoot>`)}
  <p>She is ${inr(meera.needed - meera.claimed.total)} short. The bill, a year:</p>
  ${ledger([['Income tax, new regime', meera.tax.new], ['Income tax, old regime', meera.tax.old]],
    `<tfoot><tr class="cash"><th scope="row">The new regime saves her</th><td>${inr(meera.saves)}</td></tr></tfoot>`)}
  <div class="figure"><div class="big">${lakhs(meera.needed)}</div><span class="cap">of deductions before the old regime even ties, on an ₹18 lakh salary</span></div>
  <p>Suppose she does everything the receipts-hunt is for: tops 80C up to the full ₹1.5 lakh and puts ₹50,000 into NPS. That is ${inr(extraLocked)} more locked away for the year, and the old regime still loses: ${inr(meeraMax.tax.old)} against ${inr(meeraMax.tax.new)}. The new regime still saves her ${inr(meeraMax.saves)}.</p>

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
        <label>Home-loan interest (₹ a year) <small>a home you live in, up to ₹2 lakh</small><input id="r-hl" inputmode="numeric" placeholder="0"></label>
      </div>
      <div id="r-out" aria-live="polite"></div>
    </div>
  </section>

  <h2>The break-even, salary by salary</h2>
  <p>The same sum at every salary: the old-regime deductions, in total, at which the two regimes cost exactly the same. Your PF counts towards it.</p>
  <table class="cities"><thead><tr><th scope="col">CTC</th><th scope="col">Tax, new regime</th><th scope="col">Tax, old, PF only</th><th scope="col">Deductions to tie</th></tr></thead><tbody>
  ${ladder.map((r) => `<tr${r.ctc === 1800000 ? ' class="hi"' : ''}><td>${ctcLabel(r.ctc)}</td><td>${inr(r.newTax)}</td><td>${inr(r.oldTax)}</td><td>${lakhs(r.needed)}</td></tr>`).join('')}
  </tbody></table>
  <p class="note">Up to a taxable income of ₹12 lakh the new regime’s rebate wipes the tax out, which is why ₹10 and ₹12 lakh need so much. Above ₹30 lakh the gap stops growing: both regimes are at 30% on the next rupee.</p>

  <h2>Why only rent can do it</h2>
  <p>Add up every deduction most salaried people can get without paying rent: ₹1.5 lakh in 80C, ₹25,000 of health insurance, ₹50,000 in NPS and the full ₹2 lakh of interest on a home loan. It comes to ${lakhs(usualMax)}. With ₹50,000 more for senior parents’ health insurance, ${lakhs(withParents)}. The smallest break-even from ₹12 lakh up is ${lakhs(smallestNeed)}.</p>
  <p>So with no rent, even claiming all of that, the new regime wins at every salary from ₹12 lakh up:</p>
  <table class="cities"><thead><tr><th scope="col">CTC</th><th scope="col">Claimed, no rent</th><th scope="col">Needed to tie</th><th scope="col">New regime saves</th></tr></thead><tbody>
  ${noRent.filter((r) => r.ctc >= 1200000).map((r) => `<tr><td>${ctcLabel(r.ctc)}</td><td>${lakhs(r.claimed)}</td><td>${lakhs(r.needed)}</td><td>${inr(r.saves)}</td></tr>`).join('')}
  </tbody></table>
  <p class="note">Two deductions have no cap and can change this: interest on an education loan (80E) and donations (80G). If you have a large one, run your own numbers.</p>
  <p>The HRA exemption is different. It grows with your rent and your salary, and it is the only claim that can reach the break-even on its own. In eight cities it can reach 50% of Basic; everywhere else it stops at 40%.</p>

  <h2>The rent that tips it</h2>
  <p>With 80C full, ₹25,000 of health insurance and ₹50,000 in NPS, this is the monthly rent above which the old regime starts to win. The eight cities are Mumbai, Delhi, Kolkata and Chennai and, new this year, Bengaluru, Hyderabad, Pune and Ahmedabad.</p>
  <table class="cities"><thead><tr><th scope="col">CTC</th><th scope="col">The eight cities</th><th scope="col">Anywhere else</th></tr></thead><tbody>
  ${rentRows.map((r) => `<tr${r.ctc === 1800000 ? ' class="hi"' : ''}><td>${ctcLabel(r.ctc)}</td>${[r.metro, r.other].map((v) => (v ? `<td>${inr(v)}</td>` : '<td class="no">never</td>')).join('')}</tr>`).join('')}
  </tbody></table>
  <p class="note">“Never”: at ₹12 lakh the new regime’s tax is already nil, so nothing beats it; at ₹18 to ₹25 lakh outside the eight cities, the 40% cap on the HRA exemption runs out before the break-even. Gurugram and Noida count as “anywhere else”; only Delhi itself is in the first column.</p>
  <p>Move Meera to Mumbai on the same salary, paying ₹45,000 rent, with 80C full and ₹50,000 in NPS, and the answer flips: the old regime costs ${inr(mumbai.tax.old)}, the new ${inr(mumbai.tax.new)}. The old regime saves her ${inr(mumbai.saves)}.</p>
  <p><b>New this year: the same is now true in Bengaluru.</b> The Income-tax Rules, 2026 moved Bengaluru, Hyderabad, Pune and Ahmedabad up to 50% from April 2026. At last year’s 40%, the same Bengaluru flat gave an old-regime tax of ${inr(blrBefore.tax.old)}, and the new regime won by ${inr(blrBefore.saves)}. Now the old regime wins by ${inr(blr.saves)}: a swing of ${inr(blrBefore.saves + blr.saves)} from one rule.</p>

  <div class="aside"><h3>Four things the guides get wrong</h3><ul>
    <li>HRA is 50% of Basic in eight cities from FY 2026-27, not four. Many guides still put Bengaluru, Hyderabad, Pune and Ahmedabad at 40%.</li>
    <li>The standard deduction is ${inr(std.new_regime)} in the new regime but ${inr(std.old_regime)} in the old. Many comparisons use ${inr(std.new_regime)} for both, which flatters the old regime by up to ${inr(stdGap)} a year.</li>
    <li>Your PF is already inside 80C. On ₹18 lakh it fills ${inr(meera.claimed.epf)} of the ₹1.5 lakh before you buy anything.</li>
    <li>Your employer’s NPS contribution counts in both regimes (up to 14% of Basic in the new, 10% at a private employer in the old), so it moves both, and the new regime more.</li>
  </ul></div>

  <h2>What to do in January</h2>
  <p>Run the box with your own numbers. If it says new, the proofs your employer asks for don’t change your tax this year. If it says old, they are what your employer needs to deduct less tax each month.</p>
  <p>Whatever you told your employer, the choice that counts is the one in your return. With no business income you can pick either regime every year when you file, as long as you file by the original due date: 31 July 2027 for income earned in 2026-27.</p>

  <p class="share-end">Know someone collecting 80C receipts this month? <button type="button" class="share-btn" data-share>Share</button></p>`;

const sources = `Assumptions, as in our salary calculator: Basic is 50% of the CTC and HRA is 50% of Basic; employer PF (12% of Basic) and gratuity are inside the CTC; professional tax ₹2,400 a year; age under 60; no income other than salary; 4% health and education cess included. Rates for FY 2026-27 (tax year 2026-27): the Income-tax Act, 2025 came into force on 1 April 2026 and renumbered the sections without changing slabs, rebate or standard deduction; we use the familiar 1961 numbers (80C, 80D, 24(b)). Standard deduction ${inr(std.new_regime)} (new) and ${inr(std.old_regime)} (old), section 19(1) of the 2025 Act, formerly 16(ia). The new regime’s rebate cancels the tax up to ₹12 lakh of taxable income (section 156, formerly 87A). HRA exemption: the least of the HRA received, rent paid minus 10% of Basic, and 50% of Basic in Mumbai, Delhi, Kolkata, Chennai, Bengaluru, Hyderabad, Pune and Ahmedabad (the last four from FY 2026-27, under the Income-tax Rules, 2026, Notification 22/2026, G.S.R. 198(E), 20 March 2026) or 40% elsewhere. Regime choice: section 202 of the 2025 Act (formerly 115BAC); without business income it is made in the return each year, by the due date. Deduction limits: 80C ₹1.5 lakh; 80D ₹25,000 for a family under 60 and ₹50,000 more for parents over 60; 80CCD(1B) ₹50,000; home-loan interest on a home you live in ₹2 lakh. Primary sources: the Income-tax Act, 2025 as amended by the Finance Act 2026 (incometaxindia.gov.in) and the Budget 2026 documents (indiabudget.gov.in).`;

const SLUG = 'tax-regime';
write(SLUG, page({
  slug: SLUG, published: '2026-12-17', section: 'salary',
  title: 'Without rent, the old tax regime can’t win',
  description: `On an ₹18 lakh salary the old tax regime needs ${lakhs(meera.needed)} of deductions just to tie with the new one. Without rent, the usual deductions top out at ${lakhs(usualMax)}. The break-even at every salary from ₹10 lakh to ₹50 lakh, and the rent that tips it, for FY 2026-27.`,
  kicker: 'The honest math · Tax',
  headline: 'Without rent, the old tax regime can’t win',
  deck: 'January is when salaried India hunts for 80C receipts. We ran every salary from ₹10 lakh to ₹50 lakh through both regimes, with every usual deduction claimed to the limit. Only the rent you pay can still tip it.',
  byline: '<span><b>TaxCompass desk</b> · Figures from our salary calculator</span><span>FY 2026-27 rates</span>',
  body,
  madeUp: 'Meera is made up; every figure is real arithmetic from the TaxCompass salary calculator. Not advice: your own salary structure, rent and deductions decide it, so run your numbers or ask a chartered accountant before you choose.',
  notes,
  sources,
  more: [{ href: '/articles/flat-cost/', title: 'The ₹1 crore flat that needs ₹40.38 lakh on day one' }],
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
  const a = quickAnswer({ ctc, city: $('r-city').value, rentMonthly: v('r-rent'), other80c: v('r-80c'), healthSelf: v('r-health'), nps1b: v('r-nps'), homeLoanInterest: v('r-hl') }, RATES);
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

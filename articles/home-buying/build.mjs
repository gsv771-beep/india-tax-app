/**
 * "The ₹1 crore flat that needs ₹40.38 lakh of your own cash": the cost of a Pune flat, line by line, with a "Run the
 * numbers" box that runs the site's own home-buying engine (public/engine/property.js) and loan rules
 * (loan-eligibility.js) on the site's own data. Every figure in the text is computed here with the same engine;
 * if the engine and the copy disagree, the build stops. The page around it is articles/lib/page.mjs.
 *   node articles/home-buying/build.mjs   ->   public/articles/flat-cost/index.html
 */
import { readFileSync } from 'node:fs';
import { propertyCost, PROPERTY_CITIES } from '../../public/engine/property.js';
import { maxLoanByLtv } from '../../public/engine/loan-eligibility.js';
import { inr, lakh, ledger, footnotes, page, write } from '../lib/page.mjs';

const read = (p) => readFileSync(new URL(`../../public/${p}`, import.meta.url), 'utf8');
const data = JSON.parse(read('data/property_charges.json')), policy = JSON.parse(read('data/loan_policy.json'));

// ---------------------------------------------------------------- the story's numbers, from the engine
const price = 1e7, loan = maxLoanByLtv(price, policy);
// the builder's extras at the calculator's own default estimate (2.5% of the price), as the site's home tool does
const BUILDER = data.customary.builder_charges_estimate.default_rate;
const run = (o) => propertyCost({ city: 'Pune', price, status: 'under_construction', buyer: 'man', loanAmount: loan, builderPct: BUILDER, ...o }, data);
const pune = run({}), ready = run({ status: 'ready' }), woman = run({ buyer: 'woman' });
const cash = pune.total - loan, planned = price * 0.2;
// Chennai is left out until Tamil Nadu's rates are confirmed at the official source (property_charges.json: under review)
const LEFT_OUT = PROPERTY_CITIES.filter((c) => data.cities[c].stamp_duty.confidence === 'under review');
const SHOWN = PROPERTY_CITIES.filter((c) => !LEFT_OUT.includes(c));
const cities = SHOWN.map((c) => { const r = run({ city: c }); return { c, extra: r.hiddenTotal, cash: r.total - loan, warn: r.warnings }; }).sort((a, b) => a.extra - b.extra);
const line = (id) => pune.lines.find((l) => l.id === id);
// which cities charge women less stamp duty, from the data rather than typed in
const sd = (c) => data.cities[c].stamp_duty;
const womenLess = SHOWN.filter((c) => sd(c).by_buyer && sd(c).by_buyer.woman < sd(c).by_buyer.man);
const womenSame = SHOWN.filter((c) => !womenLess.includes(c));
const list = (a) => (a.length > 1 ? `${a.slice(0, -1).join(', ')} and ${a.at(-1)}` : a[0]);
const builderPct = Math.round(1000 * BUILDER) / 10;
const expect = { total: 11537500, extra: 1537500, loan: 7500000, cash: 4037500, readyLess: 500000, womanLess: 100000 };
const got = { total: pune.total, extra: pune.hiddenTotal, loan, cash, readyLess: pune.total - ready.total, womanLess: pune.total - woman.total };
for (const k of Object.keys(expect)) if (Math.round(got[k]) !== expect[k]) throw new Error(`${k}: engine ${got[k]}, copy ${expect[k]}`);

// one marker, †, for any figure not yet confirmed at an official source; one plain note lists them, from the data
const IND = '<sup><a href="#notes" class="note-ref" aria-label="Indicative: see Sources and notes">†</a></sup>';
const billRows = pune.lines.filter((l) => l.id !== 'price').map((l) => [l.label.replace(/ \(.*\)$/, ''), l.amount, l.confidence && l.confidence !== 'verified' ? IND : '']);
const cityRows = cities.map((x) => [x.c, x.extra, x.cash, x.warn.length ? IND : '']);
const sdIndicative = SHOWN.filter((c) => data.cities[c].stamp_duty.confidence !== 'verified');
const modtIndicative = SHOWN.filter((c) => (data.cities[c].mortgage_deed_stamp || {}).confidence && data.cities[c].mortgage_deed_stamp.confidence !== 'verified');
const notes = [];


const SLUG = 'flat-cost';
write(SLUG, page({
  slug: SLUG, published: '2026-12-17', section: 'homes',
  title: `The ₹1 crore flat that needs ${lakh(cash)} of your own cash`,
  description: `A ₹1 crore under-construction flat in Pune costs ${inr(pune.total)} once stamp duty, GST, the builder’s extras and loan charges are added, and needs ${lakh(cash)} of the buyer’s own cash on day one. Worked out line by line, for seven cities.`,
  kicker: 'The honest math · Homes',
  headline: `The ₹1 crore flat that needs ${lakh(cash)} of your own cash`,
  deck: 'Ankit and Priya planned for a 20% down payment on a flat in Pune. The bill that arrived was twice that. Here is every line of it.',
  byline: '<span><b>TaxCompass desk</b> · Figures from our home-buying calculator</span><span>Rates as of September 2026; Pune checked December 2026</span>',
  body: `
  <p class="lead">The flat was ₹1 crore, under construction, in Pune. Ankit, 31, had done the sum everyone does: the bank lends 80%, so they needed 20%. Twenty lakh, saved over six years, sitting in a fixed deposit.</p>
  <div class="talk">
    <p><b>Ankit</b>“We have the twenty lakh. The rest is the loan. We’re fine.”</p>
    <p><b>Priya</b>“The builder’s sheet says GST. And there’s stamp duty. Does the bank pay those?”</p>
    <p><b>Ankit</b>“It’s a home loan. It covers the home.”</p>
  </div>
  <p>It doesn’t. A home loan covers part of the agreed price and nothing else. Stamp duty, GST, registration, the builder’s extras and the bank’s own fees are paid in cash, by you, before the keys.</p>

  <h2>The bill</h2>
  ${ledger(billRows, `<tfoot><tr><th scope="row">On top of the ₹1 crore price</th><td>${inr(pune.hiddenTotal)}</td></tr><tr class="sub"><th scope="row">What the flat really costs</th><td>${inr(pune.total)}</td></tr></tfoot>`)}
  <p>That is ${(pune.hiddenPct * 100).toFixed(1)}% on top of the price. The two big lines are the state’s stamp duty, ${inr(line('stamp_duty').amount)}, and GST at 5%, ${inr(line('gst').amount)}, which is charged only because the flat is still being built.</p>

  <h2>Then the bank’s limit</h2>
  <p>The second surprise is the loan itself. The RBI lets a bank lend 80% of the price only while the loan stays within ₹75 lakh; above that, the cap is 75%. On a ₹1 crore flat, 80% would be ₹80 lakh, past the ₹75 lakh line, so the 75% cap applies: the most any bank can lend is ${lakh(loan)}.</p>
  <table class="ledger"><tbody>
    <tr><th scope="row"><span>What the flat really costs</span></th><td>${inr(pune.total)}</td></tr>
    <tr><th scope="row"><span>The most the bank can lend</span></th><td>− ${inr(loan)}</td></tr>
  </tbody><tfoot><tr class="cash"><th scope="row">Your own cash</th><td>${inr(cash)}</td></tr></tfoot></table>
  <div class="figure"><div class="big">${lakh(cash)}</div><span class="cap">of their own cash, not the ${lakh(planned)} they had planned for</span></div>
  <p>For a flat still being built, it isn’t one cheque. Stamp duty and registration usually go when the agreement is registered; the rest is paid in instalments as construction goes on, with GST on each. But all of it comes from their pocket before the keys.</p>

  <section class="box" aria-label="Run the numbers">
    <div class="box-head"><b>Run the numbers</b><span>Our home-buying calculator</span></div>
    <div class="box-body">
      <div class="fields">
        <label>City<select id="r-city">${PROPERTY_CITIES.map((c) => `<option${c === 'Pune' ? ' selected' : ''}>${c}</option>`).join('')}</select></label>
        <label>Price of the flat (₹)<input id="r-price" inputmode="numeric" value="1,00,00,000"></label>
        <label>Stage<select id="r-status"><option value="under_construction">Under construction</option><option value="ready">Ready to move in</option><option value="resale">Resale</option></select></label>
        <label>Bought in the name of<select id="r-buyer"><option value="man">A man</option><option value="woman">A woman</option><option value="joint">Jointly</option></select></label>
        <label>Builder’s extras (% of price) <small>until you have the cost sheet</small><input id="r-builder" inputmode="decimal" value="${builderPct}"></label>
        <label>Loan you will take (₹) <small>empty: the most the bank can lend</small><input id="r-loan" inputmode="numeric" placeholder="the most allowed"></label>
      </div>
      <div id="r-out" aria-live="polite"></div>
    </div>
  </section>

  <h2>It depends where you buy</h2>
  <p>The same ₹1 crore under-construction flat, the same ${lakh(loan)} loan, in ${SHOWN.length} cities. Stamp duty is a state matter, and it moves the bill by more than ${lakh(cities.at(-1).extra - cities[0].extra)}.</p>
  <table class="cities"><thead><tr><th scope="col">City</th><th scope="col">On top of the price</th><th scope="col">Your own cash</th></tr></thead><tbody>
  ${cityRows.map(([c, e, k, m]) => `<tr${c === 'Pune' ? ' class="is-pune"' : ''}><td>${c}${m}</td><td>${inr(e)}</td><td>${inr(k)}</td></tr>`).join('')}
  </tbody></table>
  <p class="note">A man buying in his own name; registration, loan charges and the builder’s extras (estimated at ${builderPct}%) included. Delhi’s figure includes a ₹100 pasting fee on registration. † Indicative: see the notes.${LEFT_OUT.length ? ` ${list(LEFT_OUT)} is left out for now: Tamil Nadu changed its registration fee and how new flats are registered in 2023, and our figures for it are being re-checked.` : ''}</p>

  <h2>Two things that change the bill</h2>
  <p><b>A ready flat carries no GST.</b> Bought ready to move in, the same Pune flat costs ${inr(pune.total - ready.total)} less: ${inr(ready.total)} instead of ${inr(pune.total)}. Under construction, if you rent meanwhile, you may pay rent and EMI together until possession.</p>
  <p><b>Some states charge women less stamp duty.</b> In Pune, a flat in a woman’s sole name pays one point less: ${inr(pune.total - woman.total)} on this one, if it is in Priya’s name alone; buying jointly with Ankit loses it. ${list(womenLess.filter((c) => c !== 'Pune'))} have similar concessions; ${list(womenSame)} do not.</p>
  <div class="aside"><h3>Not on this bill</h3><ul>
    <li>The builder’s extras above are an estimate (${builderPct}% of the price, the middle of the usual 2–3%): parking, club membership, a maintenance deposit. The builder’s cost sheet has the real figures, and some of them carry 18% GST.</li>
    <li>Interiors, if the flat comes bare.</li>
    <li>1% TDS: above ₹50 lakh you deduct 1% from each payment to the builder and deposit it with the government yourself. It comes out of the price, not on top, but it is paperwork with every instalment.</li>
  </ul></div>

  <h2>The number to save for</h2>
  <p>Ankit and Priya’s plan was off by ${lakh(cash - planned)}, and they are not careless people: the 20% figure is what everyone repeats. The figure to save for is the price, plus stamp duty, GST and fees, minus what the bank will actually lend. For their flat, that is ${inr(cash)}.</p>

  <p class="share-end">Know someone saving for a flat? <button type="button" class="share-btn" data-share>Share</button></p>
`,
  madeUp: 'Ankit and Priya are made up; every figure is real arithmetic from the TaxCompass home-buying calculator. Not advice: check the figures with your sub-registrar and lender before you sign.',
  notes,
  sources: [
    `† Indicative figures, not yet confirmed at the official source: ${[sdIndicative.length ? `stamp duty in ${list(sdIndicative)}` : '', modtIndicative.length ? `stamp duty on the mortgage deed in ${list(modtIndicative)}` : ''].filter(Boolean).join('; ')}. Two or more secondary sources agree on each; your lender and sub-registrar will quote the exact figure.`,
    'Bengaluru: inside BBMP limits a 10% cess and a 2% surcharge are charged on the duty itself, so 5% becomes 5.6%; one lender page describes a smaller add-on, and the larger figure is used here.',
    'Pune’s stamp duty (5% + 1% metro cess + 1% local body tax, 1 point less for a woman buying alone) and registration (1%, capped at ₹30,000) were checked at the Maharashtra Department of Registration and Stamps (igrmaharashtra.gov.in) in December 2026; the other cities’ rates are as of September 2026, and states change them by notification. Stamp duty is charged on the higher of the agreed price and the government’s guideline value. The loan cap is the RBI’s loan-to-value limit: Master Circular – Housing Finance, RBI/2024-25/11, 2 April 2024 (90% up to ₹30 lakh, 80% up to ₹75 lakh, 75% above); stamp duty and registration cannot be counted in the price the bank lends against.',
  ],
  more: [{ href: '/articles/prepay-or-invest/', title: 'Prepay the home loan or invest? It comes down to 8.7%' }, { href: '/articles/tax-regime/', title: 'Without rent, the old tax regime can’t win' }],
  script: `import { propertyCost } from '/engine/property.js';
import { maxLoanByLtv } from '/engine/loan-eligibility.js';
let DATA, POLICY;
try { [DATA, POLICY] = await Promise.all(['/data/property_charges.json', '/data/loan_policy.json'].map((u) => fetch(u).then((r) => r.json()))); }
catch { $('r-out').innerHTML = '<p class="warn">The calculator could not load. <a href="/calculators/home">Open it on its own page</a>.</p>'; }
function paint() {
  if (!DATA) return;
  const price = amount($('r-price').value), city = $('r-city').value;
  if (!(price >= 100000)) { $('r-out').innerHTML = '<p class="warn">Type the price, for example 1,00,00,000 or 1 cr.</p>'; return; }
  const most = maxLoanByLtv(price, POLICY), typed = amount($('r-loan').value);
  const loan = $('r-loan').value.trim() && typed >= 0 ? Math.min(typed, most) : most;
  const bp = parseFloat($('r-builder').value);
  const r = propertyCost({ city, price, status: $('r-status').value, buyer: $('r-buyer').value, loanAmount: loan, builderPct: bp >= 0 ? bp / 100 : 0 }, DATA);
  const rows = r.lines.filter((l) => l.id !== 'price').map((l) => '<tr><th scope="row"><span>' + l.label.replace(/ \\(.*\\)$/, '') + '</span></th><td>' + inr(l.amount) + '</td></tr>').join('');
  $('r-out').innerHTML = '<table class="ledger"><tbody><tr><th scope="row"><span>Price</span></th><td>' + inr(price) + '</td></tr>' + rows + '</tbody><tfoot>'
    + '<tr><th scope="row">The flat really costs</th><td>' + inr(r.total) + '</td></tr>'
    + '<tr class="sub"><th scope="row">The bank lends' + (typed > most ? ' (capped by the RBI limit)' : '') + '</th><td>− ' + inr(loan) + '</td></tr>'
    + '<tr class="cash"><th scope="row">Your own cash</th><td>' + inr(r.total - loan) + '</td></tr></tfoot></table>'
    + (r.warnings.length ? '<p class="warn">' + r.warnings.join(' ') + '</p>' : '')
    + '<p class="warn"><a href="/calculators/home">The full home-buying calculator</a> adds brokerage, interiors and your own cost sheet.</p>';
}
document.querySelectorAll('.box input, .box select').forEach((e) => e.addEventListener('input', () => { used(); paint(); }));
paint();
`,
}));
console.log('article written:', JSON.stringify({ total: pune.total, extra: pune.hiddenTotal, loan, cash, cities: cities.map((x) => `${x.c} ${x.extra}`), notes: notes.length }));

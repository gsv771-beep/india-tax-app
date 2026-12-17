/**
 * Prototype: the newspaper look, on one article ("The ₹1 crore flat"), with a "Run the numbers" box that runs
 * the site's own home-buying engine (public/engine/property.js) and loan rules (loan-eligibility.js) on the
 * site's own data. Every figure in the text is computed here with the same engine; if the engine and the copy
 * disagree, the build stops.
 *   node articles/home-buying/build.mjs   ->   articles/home-buying/preview.html (a draft; not served)
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { propertyCost, PROPERTY_CITIES } from '../../public/engine/property.js';
import { maxLoanByLtv } from '../../public/engine/loan-eligibility.js';

const read = (p) => readFileSync(new URL(`../../public/${p}`, import.meta.url), 'utf8');
const data = JSON.parse(read('data/property_charges.json')), policy = JSON.parse(read('data/loan_policy.json'));
const inr = (n) => '₹' + Math.round(n).toLocaleString('en-IN');
const lakh = (n) => `₹${(n / 1e5).toFixed(n % 1e5 ? (n % 1e4 ? 2 : 1) : 0)} lakh`;

// ---------------------------------------------------------------- the story's numbers, from the engine
const price = 1e7, loan = maxLoanByLtv(price, policy);
// the builder's extras at the calculator's own default estimate (2.5% of the price), as the site's home tool does
const BUILDER = data.customary.builder_charges_estimate.default_rate;
const run = (o) => propertyCost({ city: 'Pune', price, status: 'under_construction', buyer: 'man', loanAmount: loan, builderPct: BUILDER, ...o }, data);
const pune = run({}), ready = run({ status: 'ready' }), woman = run({ buyer: 'woman' });
const cash = pune.total - loan, planned = price * 0.2;
const cities = PROPERTY_CITIES.map((c) => { const r = run({ city: c }); return { c, extra: r.hiddenTotal, cash: r.total - loan, warn: r.warnings }; }).sort((a, b) => a.extra - b.extra);
const line = (id) => pune.lines.find((l) => l.id === id);
// which cities charge women less stamp duty, from the data rather than typed in
const sd = (c) => data.cities[c].stamp_duty;
const womenLess = PROPERTY_CITIES.filter((c) => sd(c).by_buyer && sd(c).by_buyer.woman < sd(c).by_buyer.man);
const womenSame = PROPERTY_CITIES.filter((c) => !womenLess.includes(c));
const list = (a) => (a.length > 1 ? `${a.slice(0, -1).join(', ')} and ${a.at(-1)}` : a[0]);
const builderPct = Math.round(1000 * BUILDER) / 10;
const expect = { total: 11537500, extra: 1537500, loan: 7500000, cash: 4037500, readyLess: 500000, womanLess: 100000 };
const got = { total: pune.total, extra: pune.hiddenTotal, loan, cash, readyLess: pune.total - ready.total, womanLess: pune.total - woman.total };
for (const k of Object.keys(expect)) if (Math.round(got[k]) !== expect[k]) throw new Error(`${k}: engine ${got[k]}, copy ${expect[k]}`);

// footnotes for figures the data does not mark as verified
const notes = [];
// a marker is a link: the notes are folded away at the end, and a tap on one opens them at that note
const mark = (text) => { let k = notes.indexOf(text); if (k < 0) { notes.push(text); k = notes.length - 1; } return `<sup><a href="#note-${k + 1}" class="note-ref" aria-label="Note ${k + 1}">${k + 1}</a></sup>`; };
const SAYS = { corroborated: 'two or more secondary sources agree; not yet checked at the official source', unverified: 'not verified; your lender or registrar will quote the exact figure' };
const billRows = pune.lines.filter((l) => l.id !== 'price').map((l) => [l.label.replace(/ \(.*\)$/, ''), l.amount, l.confidence && l.confidence !== 'verified' ? mark(`${l.label.replace(/ \(.*\)$/, '')}: ${SAYS[l.confidence] || l.confidence}.`) : '']);
const cityRows = cities.map((x) => [x.c, x.extra, x.cash, x.warn.length ? x.warn.map((w) => mark(w)).join('') : '']);

const ledger = (rows, foot) => `<table class="ledger"><tbody>${rows.map(([k, v, m]) => `<tr><th scope="row"><span>${k}${m || ''}</span></th><td>${inr(v)}</td></tr>`).join('')}</tbody>${foot || ''}</table>`;

// the page loads the site's own engine modules and data files: the box runs the code that produced every figure above
const SLUG = 'flat-cost', URL_ = `https://taxcompass.org/articles/${SLUG}/`, PUBLISHED = '2026-12-17';   // with the slash: the address Cloudflare serves the page at, so Google is told the address it lands on
const dateline = new Date(PUBLISHED + 'T00:00:00Z').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).replace(/^(\w+) /, '$1, ');
const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>The ₹1 crore flat that needs ${lakh(cash)} on day one · TaxCompass</title>
<meta name="description" content="A ₹1 crore under-construction flat in Pune costs ${inr(pune.total)} once stamp duty, GST, the builder’s extras and loan charges are added, and needs ${lakh(cash)} in cash on day one. Worked out line by line, for seven cities.">
<link rel="canonical" href="${URL_}">
<meta property="og:type" content="article"><meta property="og:site_name" content="TaxCompass India"><meta property="og:url" content="${URL_}">
<meta property="og:title" content="The ₹1 crore flat that needs ${lakh(cash)} on day one"><meta property="og:description" content="A ₹1 crore under-construction flat in Pune costs ${inr(pune.total)} once stamp duty, GST, the builder’s extras and loan charges are added, and needs ${lakh(cash)} in cash on day one. Worked out line by line, for seven cities.">
<meta name="twitter:card" content="summary"><meta name="theme-color" content="#f6f1e6"><meta property="article:published_time" content="${PUBLISHED}">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="preload" href="/fonts/source-serif-4-latin-wght-normal-v5.woff2" as="font" type="font/woff2" crossorigin>
<script>
  // off taxcompass.org (previews, local copies) the page is never indexed
  if (!/^(www\\.)?taxcompass\\.org$/.test(location.hostname)) { var m = document.createElement('meta'); m.name = 'robots'; m.content = 'noindex, nofollow'; document.head.appendChild(m); }
</script>
<style>
/* self-hosted fonts, so no visitor's address goes to a font service: Source Serif 4 (OFL, /fonts/OFL-source-serif-4.txt)
   for the text, Inter for figures and labels; ₹ comes from Inter in both */
@font-face{font-family:"Source Serif 4";font-style:normal;font-weight:200 900;font-display:swap;src:url(/fonts/source-serif-4-latin-wght-normal-v5.woff2) format("woff2")}
@font-face{font-family:"Source Serif 4";font-style:italic;font-weight:200 900;font-display:swap;src:url(/fonts/source-serif-4-latin-wght-italic-v5.woff2) format("woff2")}
@font-face{font-family:"Source Serif 4";font-style:normal;font-weight:100 900;font-display:swap;src:url(/fonts/inter-rupee-v20.woff2) format("woff2");unicode-range:U+20B9}
@font-face{font-family:"Source Serif 4";font-style:italic;font-weight:100 900;font-display:swap;src:url(/fonts/inter-rupee-v20.woff2) format("woff2");unicode-range:U+20B9}
@font-face{font-family:Inter;font-style:normal;font-weight:100 900;font-display:swap;src:url(/fonts/inter-latin-v20.woff2) format("woff2");unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD}
@font-face{font-family:Inter;font-style:normal;font-weight:100 900;font-display:swap;src:url(/fonts/inter-rupee-v20.woff2) format("woff2");unicode-range:U+20B9}
:root{--paper:#f6f1e6;--sheet:#fbf8f1;--ink:#1b2a41;--ink-2:#3b4658;--muted:#5f6672;--rule:#cdc4b1;--rule-2:#1b2a41;--ox:#7a1f2b;--ox-soft:#f1e4e1;--field:#ffffff;color-scheme:light}
/* always ivory paper: the newspaper look has no dark edition */
*{box-sizing:border-box}
body{margin:0;background:var(--paper);color:var(--ink);font-family:"Source Serif 4",Georgia,"Noto Serif",serif;font-size:18px;line-height:1.62;-webkit-text-size-adjust:100%}
.num,.ledger,.box,.mast-top,.kicker,.byline,.edition,nav,footer{font-family:Inter,system-ui,-apple-system,"Segoe UI",sans-serif}
.wrap{max-width:980px;margin:0 auto;padding:0 16px}
/* masthead */
.mast{text-align:center;padding:18px 0 0}
.mast-top{display:flex;justify-content:space-between;gap:12px;font-size:.72rem;letter-spacing:.08em;text-transform:uppercase;color:var(--muted);border-bottom:1px solid var(--rule);padding-bottom:8px}
.mast-name{display:block;color:var(--ink);text-decoration:none;font-weight:700;font-size:clamp(2.6rem,9vw,4.6rem);line-height:1;letter-spacing:-.02em;margin:14px 0 6px}
.mast-name span{color:var(--ox)}
.mast-tag{font-style:italic;color:var(--ink-2);font-size:1rem;margin:0 0 12px}
nav{border-top:3px double var(--rule-2);border-bottom:1px solid var(--rule-2);display:flex;justify-content:center;flex-wrap:wrap;gap:4px 22px;padding:9px 0;font-size:.78rem;font-weight:600;letter-spacing:.06em;text-transform:uppercase}
nav a{color:var(--ink);text-decoration:none}nav a[aria-current]{color:var(--ox)}
/* article */
article{max-width:680px;margin:0 auto;padding:30px 0 40px}
.kicker{color:var(--ox);font-size:.74rem;font-weight:700;letter-spacing:.12em;text-transform:uppercase;margin:0 0 10px}
h1{font-size:clamp(2rem,6.2vw,3rem);line-height:1.08;letter-spacing:-.015em;margin:0 0 14px;text-wrap:balance;font-weight:700}
.deck{font-size:1.2rem;line-height:1.45;color:var(--ink-2);font-style:italic;margin:0 0 16px;text-wrap:pretty}
.byline{display:flex;flex-wrap:wrap;justify-content:space-between;gap:4px 16px;font-size:.78rem;color:var(--muted);border-top:1px solid var(--rule);border-bottom:1px solid var(--rule);padding:8px 0;margin-bottom:26px}
.byline .share-btn{margin-left:auto;padding:5px 10px;font-size:.76rem}
.share-end{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;font-style:italic;color:var(--ink-2)}
.share-end .share-btn{font-style:normal}
.byline b{color:var(--ink);font-weight:600;letter-spacing:.04em;text-transform:uppercase}
p{margin:0 0 1.05em}
.lead::first-letter{float:left;font-size:3.6em;line-height:.85;font-weight:700;padding:6px 8px 0 0;color:var(--ox)}
h2{font-size:1.45rem;line-height:1.2;margin:2.1em 0 .5em;padding-top:.6em;border-top:1px solid var(--rule);text-wrap:balance}
/* the conversation */
.talk{margin:22px 0 26px;border-left:3px solid var(--ox);padding:2px 0 2px 16px}
.talk p{margin:0 0 .7em}
.talk b{font-family:Inter,system-ui,sans-serif;font-size:.72rem;letter-spacing:.1em;text-transform:uppercase;color:var(--ox);display:block;margin-bottom:1px}
.figure{margin:24px 0;padding:18px 0;border-top:3px double var(--rule-2);border-bottom:1px solid var(--rule-2);text-align:center}
.figure .big{font-family:Inter,system-ui,sans-serif;font-weight:700;font-size:clamp(2.2rem,8vw,3.2rem);font-variant-numeric:tabular-nums;color:var(--ox);line-height:1.05;letter-spacing:-.02em}
.figure .cap{display:block;margin-top:6px;font-size:.98rem;color:var(--ink-2)}
/* ledger tables: figures in clean tabular type, labels led by dots */
.ledger{width:100%;border-collapse:collapse;font-size:.95rem;font-variant-numeric:tabular-nums;margin:10px 0 18px}
.ledger caption{caption-side:top;text-align:left;font-size:.72rem;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:var(--muted);padding-bottom:6px}
.ledger th{font-weight:400;text-align:left;padding:7px 0;color:var(--ink-2)}
.ledger th span{display:flex;align-items:baseline;gap:6px}
.ledger th span::after{content:"";flex:1;border-bottom:1px dotted var(--rule);transform:translateY(-3px)}
.ledger td{width:1%;text-align:right;padding:7px 0 7px 8px;white-space:nowrap;font-weight:500}   /* the amount column only as wide as its widest figure, so the dots run up to it */
.ledger tfoot th,.ledger tfoot td{border-top:2px solid var(--rule-2);font-weight:700;color:var(--ink);padding-top:9px}
.ledger tfoot tr.cash th,.ledger tfoot tr.cash td{border-top:3px double var(--rule-2);color:var(--ox);font-size:1.05rem}
.ledger tfoot tr.sub th,.ledger tfoot tr.sub td{border-top:0;font-weight:500;color:var(--ink-2)}
.ledger sup,.cities sup{color:var(--ox);font-size:.65em;margin-left:1px}
.cities{width:100%;border-collapse:collapse;font-family:Inter,system-ui,sans-serif;font-size:.92rem;font-variant-numeric:tabular-nums;margin:10px 0 6px}
.cities th,.cities td{padding:8px 0;border-bottom:1px solid var(--rule);text-align:right}
.cities th:first-child,.cities td:first-child{text-align:left}
.cities thead th{font-size:.7rem;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--muted);border-bottom:2px solid var(--rule-2)}
.cities tr.is-pune td{color:var(--ox);font-weight:700}
.note{font-family:Inter,system-ui,sans-serif;font-size:.8rem;color:var(--muted);margin:0 0 1em}
/* the boxed calculation: the real engine, modern inputs */
.box{margin:34px -6px;border:2px solid var(--rule-2);background:var(--sheet)}
.box-head{background:var(--ink);color:var(--paper);display:flex;justify-content:space-between;align-items:baseline;gap:10px;padding:8px 14px}
.box-head b{font-size:.8rem;letter-spacing:.14em;text-transform:uppercase}
.box-head span{font-size:.74rem;opacity:.85}
.box-body{padding:14px}
.fields{display:grid;grid-template-columns:1fr 1fr;gap:12px}
@media (max-width:520px){.fields{grid-template-columns:1fr}}
.fields label{display:flex;flex-direction:column;gap:5px;font-size:.8rem;font-weight:600;color:var(--ink-2)}
.fields input,.fields select{font:inherit;font-size:1rem;font-weight:500;color:var(--ink);background:var(--field);border:1px solid var(--rule);border-radius:8px;padding:11px 12px;min-height:46px;width:100%}
.fields input:focus,.fields select:focus{outline:2px solid var(--ox);outline-offset:1px;border-color:var(--ox)}
.fields small{font-weight:400;color:var(--muted)}
.box .ledger{margin:16px 0 4px}
.box .warn{font-size:.78rem;color:var(--muted);margin:8px 0 0}
.aside{margin:26px 0;padding:14px 16px;background:var(--ox-soft);border-left:3px solid var(--ox)}
.aside h3{font-family:Inter,system-ui,sans-serif;font-size:.78rem;letter-spacing:.1em;text-transform:uppercase;margin:0 0 8px;color:var(--ox)}
.aside ul{margin:0;padding-left:1.1em}.aside li{margin:.25em 0}
.made-up{font-family:Inter,system-ui,sans-serif;font-size:.82rem;color:var(--muted);margin-top:30px;padding-top:12px;border-top:3px double var(--rule-2)}
.endnote{font-family:Inter,system-ui,sans-serif;font-size:.8rem;color:var(--muted)}
.endnote summary{cursor:pointer;font-weight:600;color:var(--ink-2);padding:6px 0}
.endnote[open] summary{margin-bottom:4px}
.note-ref{color:var(--ox);text-decoration:none}
.endnote ol{padding-left:1.2em;margin:.4em 0 .8em}
footer{border-top:1px solid var(--rule);text-align:center;font-size:.74rem;color:var(--muted);padding:16px 0 28px}
a{color:var(--ox)}
@media (max-width:520px){body{font-size:17px}.mast-top span:last-child{display:none}.box{margin:30px 0}}
</style></head><body>
<div class="wrap">
<header class="mast">
  <div class="mast-top"><span>${dateline}</span><span>Money, worked out</span><span>Free · No sign-up</span></div>
  <a class="mast-name" href="/" aria-label="TaxCompass home">Tax<span>Compass</span></a>
  <p class="mast-tag">Know the number. Make the decision.</p>
  <nav aria-label="Calculators"><a href="/?ctc">Salary</a><a href="/calculators/capital-gains">Tax on gains</a><a href="/calculators/home" aria-current="page">Homes</a><a href="/calculators/emi">Loans</a><a href="/calculators/sip">Investing</a><a href="/calculators/retirement">Retirement</a></nav>
</header>

<article>
  <p class="kicker">The honest math · Homes</p>
  <h1>The ₹1 crore flat that needs ${lakh(cash)} on day one</h1>
  <p class="deck">Ankit and Priya planned for a 20% down payment on a flat in Pune. The bill that arrived was twice that. Here is every line of it.</p>
  <div class="byline"><span><b>TaxCompass desk</b> · Figures from our home-buying calculator</span><span>Rates as of September 2026</span><button type="button" class="share-btn" data-share>Share</button></div>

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
  <p>The second surprise is the loan itself. The RBI caps a home loan at 80% of the price only up to ₹75 lakh of loan; above that, the cap is 75%. On a ₹1 crore flat, the most any bank can lend is ${lakh(loan)}.</p>
  <table class="ledger"><tbody>
    <tr><th scope="row"><span>What the flat really costs</span></th><td>${inr(pune.total)}</td></tr>
    <tr><th scope="row"><span>The most the bank can lend</span></th><td>− ${inr(loan)}</td></tr>
  </tbody><tfoot><tr class="cash"><th scope="row">Cash needed on day one</th><td>${inr(cash)}</td></tr></tfoot></table>
  <div class="figure"><div class="big">${lakh(cash)}</div><span class="cap">in cash, not the ${lakh(planned)} they had planned for</span></div>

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
  <p>The same ₹1 crore under-construction flat, the same ${lakh(loan)} loan, in seven cities. Stamp duty is a state matter, and it moves the bill by more than ${lakh(cities.at(-1).extra - cities[0].extra)}.</p>
  <table class="cities"><thead><tr><th scope="col">City</th><th scope="col">On top of the price</th><th scope="col">Cash on day one</th></tr></thead><tbody>
  ${cityRows.map(([c, e, k, m]) => `<tr${c === 'Pune' ? ' class="is-pune"' : ''}><td>${c}${m}</td><td>${inr(e)}</td><td>${inr(k)}</td></tr>`).join('')}
  </tbody></table>
  <p class="note">A man buying in his own name; registration, loan charges and the builder’s extras (estimated at ${builderPct}%) included.</p>

  <h2>Two things that change the bill</h2>
  <p><b>A ready flat carries no GST.</b> Bought ready to move in, the same Pune flat costs ${inr(pune.total - ready.total)} less: ${inr(ready.total)} instead of ${inr(pune.total)}. Under construction, if you rent meanwhile, you may pay rent and EMI together until possession.</p>
  <p><b>Some states charge women less stamp duty.</b> In Pune, a flat in a woman’s sole name pays one point less: ${inr(pune.total - woman.total)} on this one. ${list(womenLess.filter((c) => c !== 'Pune'))} have similar concessions; ${list(womenSame)} do not.</p>
  <div class="aside"><h3>Not on this bill</h3><ul>
    <li>The builder’s extras above are an estimate (${builderPct}% of the price, the middle of the usual 2–3%): parking, club membership, a maintenance deposit. The builder’s cost sheet has the real figures, and some of them carry 18% GST.</li>
    <li>Interiors, if the flat comes bare.</li>
    <li>1% TDS: above ₹50 lakh you deduct it from what you pay the seller and deposit it yourself. It comes out of the price, not on top, but it is a form to file on the day.</li>
  </ul></div>

  <h2>The number to save for</h2>
  <p>Ankit and Priya’s plan was off by ${lakh(cash - planned)}, and they are not careless people: the 20% figure is what everyone repeats. The figure to save for is the price, plus stamp duty, GST and fees, minus what the bank will actually lend. For their flat, that is ${inr(cash)}.</p>

  <p class="share-end">Know someone saving for a flat? <button type="button" class="share-btn" data-share>Share</button></p>

  <p class="made-up">Ankit and Priya are made up; every figure is real arithmetic from the TaxCompass home-buying calculator. Not advice: check the figures with your sub-registrar and lender before you sign.</p>

  <details class="endnote" id="notes">
    <summary>Sources and notes</summary>
    <ol>${notes.map((n, i) => `<li id="note-${i + 1}">${n}</li>`).join('')}</ol>
    <p>Pune’s stamp duty (5% + 1% metro cess + 1% local body tax, 1 point less for a woman buying alone) and registration (1%, capped at ₹30,000) were checked at the Maharashtra Department of Registration and Stamps (igrmaharashtra.gov.in) in December 2026; the other cities’ rates are as of September 2026, and states change them by notification. Stamp duty is charged on the higher of the agreed price and the government’s guideline value. The loan cap is the RBI’s loan-to-value limit: Master Circular – Housing Finance, RBI/2024-25/11, 2 April 2024 (90% up to ₹30 lakh, 80% up to ₹75 lakh, 75% above); stamp duty and registration cannot be counted in the price the bank lends against.</p>
  </details>
</article>
</div>
<footer><a href="/">TaxCompass</a> · Know the number. Make the decision. · <a href="/about">About &amp; sources</a> · <a href="/about#privacy">Privacy policy</a></footer>
<script type="module" src="/js/share.js"></script>
<script type="module">
import { propertyCost } from '/engine/property.js';
import { maxLoanByLtv } from '/engine/loan-eligibility.js';
const $ = (id) => document.getElementById(id);
const inr = (n) => '₹' + Math.round(n).toLocaleString('en-IN');
const amount = (s) => { const t = String(s || '').toLowerCase().replace(/[₹,\\s]/g, ''); const m = t.match(/^(\\d+(?:\\.\\d+)?)(cr|crore|l|lakh|lac|k)?$/); if (!m) return NaN; const v = +m[1]; return m[2] ? v * ({ cr: 1e7, crore: 1e7, l: 1e5, lakh: 1e5, lac: 1e5, k: 1e3 })[m[2]] : v; };
// a count of reads and of uses of the box, once per tab: no cookies, no identifiers, nothing typed
const count = (event) => { try { const k = 'tc.count.' + event; if (sessionStorage.getItem(k)) return; sessionStorage.setItem(k, '1'); } catch { return; } fetch('/api/counter', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ event }), keepalive: true }).catch(() => {}); };
count('read:${SLUG}');
document.addEventListener('click', (e) => { const a = e.target.closest('a.note-ref'); if (a) document.getElementById('notes').open = true; });
if (/^#note-\d+$/.test(location.hash)) document.getElementById('notes').open = true;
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
    + '<tr class="cash"><th scope="row">Cash needed on day one</th><td>' + inr(r.total - loan) + '</td></tr></tfoot></table>'
    + (r.warnings.length ? '<p class="warn">' + r.warnings.join(' ') + '</p>' : '')
    + '<p class="warn"><a href="/calculators/home">The full home-buying calculator</a> adds brokerage, interiors and your own cost sheet.</p>';
}
document.querySelectorAll('.box input, .box select').forEach((e) => e.addEventListener('input', () => { count('run:${SLUG}'); paint(); }));
paint();
</script></body></html>`;
mkdirSync(new URL(`../../public/articles/${SLUG}/`, import.meta.url), { recursive: true });
writeFileSync(new URL(`../../public/articles/${SLUG}/index.html`, import.meta.url), html);
console.log('article written:', JSON.stringify({ total: pune.total, extra: pune.hiddenTotal, loan, cash, cities: cities.map((x) => `${x.c} ${x.extra}`), notes: notes.length }));

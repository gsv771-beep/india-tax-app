/**
 * The newspaper page every article is built on: the masthead, the fonts (served from this site), the styles,
 * the Share button, the folded "Sources and notes", the read and Run-the-numbers counts, and the footer. An
 * article's build supplies its story and its box; this supplies the rest, so every article looks and behaves
 * the same, now and later.
 *
 *   import { inr, lakh, ledger, footnotes, page, write } from '../lib/page.mjs';
 *   write(slug, page({ ... }))   ->   public/articles/<slug>/index.html  (or $ARTICLES_OUT/<slug>/index.html)
 *
 * Every article lives at /articles/<slug>/ (with the slash: the address Cloudflare serves), is counted by
 * read:<slug> and run:<slug> (add the slug to ARTICLES in functions/api/counter.js), and is listed in
 * public/sitemap.xml. tests/articles.test.mjs checks all of that for every article it finds.
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const inr = (n) => (n < 0 ? '−' : '') + '₹' + Math.round(Math.abs(n)).toLocaleString('en-IN');
export const lakh = (n) => `₹${(n / 1e5).toFixed(n % 1e5 ? (n % 1e4 ? 2 : 1) : 0)} lakh`;
export const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** A ledger: labels led by dots to right-aligned figures. rows: [label, amount, marker?]; foot: <tfoot> html. */
export const ledger = (rows, foot = '') => `<table class="ledger"><tbody>${rows.map(([k, v, m]) => `<tr><th scope="row"><span>${k}${m || ''}</span></th><td>${typeof v === 'number' ? inr(v) : v}</td></tr>`).join('')}</tbody>${foot}</table>`;

/** Footnotes: mark(text) returns a linked superscript; the same text gets the same number. */
export function footnotes() {
  const notes = [];
  const mark = (text) => { let k = notes.indexOf(text); if (k < 0) { notes.push(text); k = notes.length - 1; } return `<sup><a href="#note-${k + 1}" class="note-ref" aria-label="Note ${k + 1}">${k + 1}</a></sup>`; };
  return { notes, mark };
}

const NAV = [['salary', '/calculators/salary', 'Salary'], ['tax', '/calculators/capital-gains', 'Tax on gains'], ['homes', '/calculators/home', 'Homes'], ['loans', '/calculators/emi', 'Loans'], ['investing', '/calculators/sip', 'Investing'], ['retirement', '/calculators/retirement', 'Retirement']];

const CSS = `
/* self-hosted fonts, so no visitor's address goes to a font service: Source Serif 4 (OFL, /fonts/OFL-source-serif-4.txt)
   for the text, Inter for figures and labels; ₹ comes from Inter in both */
@font-face{font-family:"Source Serif 4";font-style:normal;font-weight:200 900;font-display:swap;src:url(/fonts/source-serif-4-latin-wght-normal-v5.woff2) format("woff2")}
@font-face{font-family:"Source Serif 4";font-style:italic;font-weight:200 900;font-display:swap;src:url(/fonts/source-serif-4-latin-wght-italic-v5.woff2) format("woff2")}
@font-face{font-family:"Source Serif 4";font-style:normal;font-weight:100 900;font-display:swap;src:url(/fonts/inter-rupee-v20.woff2) format("woff2");unicode-range:U+20B9}
@font-face{font-family:"Source Serif 4";font-style:italic;font-weight:100 900;font-display:swap;src:url(/fonts/inter-rupee-v20.woff2) format("woff2");unicode-range:U+20B9}
@font-face{font-family:Inter;font-style:normal;font-weight:100 900;font-display:swap;src:url(/fonts/inter-latin-v20.woff2) format("woff2");unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD}
@font-face{font-family:Inter;font-style:normal;font-weight:100 900;font-display:swap;src:url(/fonts/inter-rupee-v20.woff2) format("woff2");unicode-range:U+20B9}
:root{--paper:#f8e8da;--sheet:#fcf3eb;--ink:#1b2a41;--ink-2:#3b4658;--muted:#5f6672;--rule:#d8b99f;--rule-2:#1b2a41;--ox:#7a1f2b;--ox-soft:#f4dcd6;--field:#ffffff;color-scheme:light}
/* salmon paper, as India's business papers: no dark edition */
*{box-sizing:border-box}
[hidden]{display:none!important}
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
.cities th+th,.cities td+td{padding-left:10px}
.cities th:first-child,.cities td:first-child{text-align:left;white-space:nowrap}
.cities thead th{font-size:.7rem;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--muted);border-bottom:2px solid var(--rule-2);vertical-align:bottom}
.cities tr.is-pune td,.cities tr.hi td{color:var(--ox);font-weight:700}
.cities .no{color:var(--muted);font-style:italic}
/* a table whose row labels are sentences: they wrap rather than push the page wider than a phone */
.cities.labels td:first-child{white-space:normal;padding-right:8px}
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
.box .verdict{font-family:"Source Serif 4",Georgia,serif;font-size:1.1rem;font-weight:700;margin:14px 0 0;color:var(--ox)}
.aside{margin:26px 0;padding:14px 16px;background:var(--ox-soft);border-left:3px solid var(--ox)}
.aside h3{font-family:Inter,system-ui,sans-serif;font-size:.78rem;letter-spacing:.1em;text-transform:uppercase;margin:0 0 8px;color:var(--ox)}
.aside ul{margin:0;padding-left:1.1em}.aside li{margin:.25em 0}
.made-up{font-family:Inter,system-ui,sans-serif;font-size:.82rem;color:var(--muted);margin-top:30px;padding-top:12px;border-top:3px double var(--rule-2)}
.endnote{font-family:Inter,system-ui,sans-serif;font-size:.8rem;color:var(--muted)}
.endnote summary{cursor:pointer;font-weight:600;color:var(--ink-2);padding:6px 0}
.endnote[open] summary{margin-bottom:4px}
.note-ref{color:var(--ox);text-decoration:none}
/* comments: shown once the owner approves them; the form posts to the feedback endpoint */
.comments{margin:34px 0 0;border-top:3px double var(--rule-2);padding-top:14px}
.comments h2{margin-top:0}
.c-item{border-bottom:1px solid var(--rule);padding:10px 0}
.c-meta{font-family:Inter,system-ui,sans-serif;font-size:.78rem;color:var(--muted);margin:0 0 4px}.c-meta b{color:var(--ink)}
.c-text{margin:0;white-space:pre-wrap;overflow-wrap:anywhere}
.c-none{font-style:italic;color:var(--muted);margin:6px 0}
.c-form{display:grid;gap:6px;margin-top:14px;font-family:Inter,system-ui,sans-serif;font-size:.86rem}
.c-form input,.c-form textarea{font:inherit;font-size:1rem;color:var(--ink);background:var(--field);border:1px solid var(--rule);border-radius:8px;padding:10px 12px;width:100%}
.c-form input:focus,.c-form textarea:focus{outline:2px solid var(--ox);outline-offset:1px;border-color:var(--ox)}
.c-form small{color:var(--muted);font-weight:400}
.c-rules,.c-status{font-size:.78rem;color:var(--muted);margin:2px 0}
.c-send{justify-self:start;font:inherit;font-weight:700;color:#fff;background:var(--ox);border:0;border-radius:8px;padding:10px 18px;min-height:44px;cursor:pointer}
.c-send:disabled{opacity:.6}
.c-trap{position:absolute;left:-9999px;width:1px;height:1px;opacity:0}
.endnote ol,.endnote ul{padding-left:1.2em;margin:.4em 0 .8em}
.endnote li{margin:.2em 0}
.plan{width:100%;border-collapse:collapse;font-family:Inter,system-ui,sans-serif;font-size:.88rem;margin:10px 0 6px}
.plan th,.plan td{padding:8px 6px;border-bottom:1px solid var(--rule);text-align:left;vertical-align:top}
.plan thead th{font-size:.7rem;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--muted);border-bottom:2px solid var(--rule-2)}
.plan th[scope=row]{font-weight:700;white-space:nowrap;padding-left:0}
.more{margin:30px 0 0;padding-top:12px;border-top:1px solid var(--rule);font-family:Inter,system-ui,sans-serif;font-size:.86rem}
.more b{display:block;font-size:.72rem;letter-spacing:.1em;text-transform:uppercase;color:var(--muted);margin-bottom:4px}
.more a{font-family:"Source Serif 4",Georgia,serif;font-size:1.05rem;font-weight:600;color:var(--ink);text-decoration:none}
.more a:hover{color:var(--ox)}
footer{border-top:1px solid var(--rule);text-align:center;font-size:.74rem;color:var(--muted);padding:16px 0 28px}
a{color:var(--ox)}
@media (max-width:520px){body{font-size:17px}.mast-top span:last-child{display:none}.box{margin:30px 0}.cities{font-size:.84rem}}
`;

// the first lines of every article's own script: the counts, the folded notes, and a forgiving amount parser
const PRELUDE = (slug) => `const $ = (id) => document.getElementById(id);
const inr = (n) => (n < 0 ? '−' : '') + '₹' + Math.round(Math.abs(n)).toLocaleString('en-IN');
const amount = (s) => { const t = String(s || '').toLowerCase().replace(/[₹,\\s]/g, ''); if (!t) return 0; const m = t.match(/^(\\d+(?:\\.\\d+)?)(cr|crore|l|lakh|lac|k)?$/); if (!m) return NaN; const v = +m[1]; return m[2] ? v * ({ cr: 1e7, crore: 1e7, l: 1e5, lakh: 1e5, lac: 1e5, k: 1e3 })[m[2]] : v; };
// a count of reads and of uses of the box, once per tab: no cookies, no identifiers, nothing typed
// (not at all in a browser its owner left out: localStorage taxcompass.nocount.v1, set from /stats or ?nocount)
const count = (event) => { try { if (localStorage.getItem('taxcompass.nocount.v1')) return; const k = 'tc.count.' + event; if (sessionStorage.getItem(k)) return; sessionStorage.setItem(k, '1'); } catch { return; } fetch('/api/counter', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ event }), keepalive: true }).catch(() => {}); };
count('read:${slug}');
const used = () => count('run:${slug}');
document.addEventListener('click', (e) => { const a = e.target.closest('a.note-ref'); if (a) document.getElementById('notes').open = true; });
if (/^#note-\\d+$/.test(location.hash)) document.getElementById('notes').open = true;
`;

/**
 * The whole page. a: { slug, published (YYYY-MM-DD), title, description, section (a NAV key), kicker, headline,
 * deck, byline (html), body (html: the story, its box and the share line), madeUp (text), notes (array of html),
 * sources (html: one closing paragraph of the notes, or an array of html items shown as a list), more ([{ href, title }]: other articles), script (the box's
 * module code, after PRELUDE; it may import from /js/ and /engine/) }
 */
export function page(a) {
  const url = `https://taxcompass.org/articles/${a.slug}/`;
  const dateline = new Date(a.published + 'T00:00:00Z').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).replace(/^(\w+) /, '$1, ');
  const nav = NAV.map(([k, href, label]) => `<a href="${href}"${k === a.section ? ' aria-current="page"' : ''}>${label}</a>`).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(a.title)} · TaxCompass</title>
<meta name="description" content="${esc(a.description)}">
<link rel="canonical" href="${url}">
<meta property="og:type" content="article"><meta property="og:site_name" content="TaxCompass India"><meta property="og:url" content="${url}">
<meta property="og:title" content="${esc(a.title)}"><meta property="og:description" content="${esc(a.description)}">
<meta name="twitter:card" content="summary"><meta name="theme-color" content="#f8e8da"><meta property="article:published_time" content="${a.published}">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="preload" href="/fonts/source-serif-4-latin-wght-normal-v5.woff2" as="font" type="font/woff2" crossorigin>
<script>
  // off taxcompass.org (previews, local copies) the page is never indexed
  if (!/^(www\\.)?taxcompass\\.org$/.test(location.hostname)) { var m = document.createElement('meta'); m.name = 'robots'; m.content = 'noindex, nofollow'; document.head.appendChild(m); }
</script>
<style>${CSS}</style></head><body>
<div class="wrap">
<header class="mast">
  <div class="mast-top"><span>Published ${dateline}</span><span>Money, worked out</span><span>Free · No sign-up</span></div>
  <a class="mast-name" href="/" aria-label="TaxCompass home">Tax<span>Compass</span></a>
  <p class="mast-tag">Know the number. Make the decision.</p>
  <nav aria-label="Calculators">${nav}</nav>
</header>

<article>
  <p class="kicker">${a.kicker}</p>
  <h1>${a.headline}</h1>
  <p class="deck">${a.deck}</p>
  <div class="byline">${a.byline}<button type="button" class="share-btn" data-share>Share</button></div>
${a.body}

  <p class="made-up">${a.madeUp}</p>

  <details class="endnote" id="notes">
    <summary>Sources and notes</summary>
    ${a.notes.length ? `<ol>${a.notes.map((n, i) => `<li id="note-${i + 1}">${n}</li>`).join('')}</ol>` : ''}
    ${Array.isArray(a.sources) ? `<ul>${a.sources.map((x) => `<li>${x}</li>`).join('')}</ul>` : `<p>${a.sources}</p>`}
  </details>
${a.more && a.more.length ? `  <p class="more"><b>Also in The honest math</b>${a.more.map((m) => `<a href="${m.href}">${m.title}</a>`).join('<br>')}</p>\n` : ''}
  <section id="comments" class="comments" data-page="/articles/${a.slug}/" aria-label="Comments"></section>
</article>
</div>
<footer><a href="/">TaxCompass</a> · Know the number. Make the decision. · <a href="/about">About &amp; sources</a> · <a href="/about#privacy">Privacy policy</a></footer>
<script type="module" src="/js/share.js"></script>
<script type="module" src="/js/comments.js"></script>
<script type="module">
${PRELUDE(a.slug)}${a.script}
</script></body></html>`;
}

/** Write the page where it is served (or under $ARTICLES_OUT, for the test that rebuilds every article). */
export function write(slug, html) {
  const root = process.env.ARTICLES_OUT || path.join(path.dirname(fileURLToPath(import.meta.url)), '../../public/articles');
  mkdirSync(path.join(root, slug), { recursive: true });
  writeFileSync(path.join(root, slug, 'index.html'), html);
}

// Articles: each page's figures still match the engine on today's data, the page loads the real engine (no
// copy), uses no third-party fonts, and the edge leaves its own <head> alone. Run: node tests/articles.test.mjs
import { readFileSync } from 'node:fs';
import { propertyCost } from '../public/engine/property.js';
import { maxLoanByLtv } from '../public/engine/loan-eligibility.js';
import { onRequest } from '../functions/_middleware.js';
import { onRequestPost as counterPost } from '../functions/api/counter.js';
import { isAppLink } from '../public/js/routes.js';

let failures = 0;
const ok = (name, cond, detail = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? ' (' + detail + ')' : ''}`); if (!cond) failures++; };
const pub = (p) => readFileSync(new URL(`../public/${p}`, import.meta.url), 'utf8');
const inr = (n) => '₹' + Math.round(n).toLocaleString('en-IN');

// ---- /articles/flat-cost: "The ₹1 crore flat that needs ₹40.38 lakh on day one" ----
{
  const html = pub('articles/flat-cost/index.html');
  const data = JSON.parse(pub('data/property_charges.json')), policy = JSON.parse(pub('data/loan_policy.json'));
  const loan = maxLoanByLtv(1e7, policy);
  const r = propertyCost({ city: 'Pune', price: 1e7, status: 'under_construction', buyer: 'man', loanAmount: loan, builderPct: data.customary.builder_charges_estimate.default_rate }, data);
  // if a rate in the data changes, these fail: rebuild the article (node articles/home-buying/build.mjs) and re-read it
  ok('flat-cost: the cash on day one in the page is the engine’s, on today’s data', html.includes(`Cash needed on day one</th><td>${inr(r.total - loan)}`), inr(r.total - loan));
  ok('flat-cost: the total cost in the page is the engine’s', html.includes(inr(r.total)), inr(r.total));
  ok('flat-cost: the bank’s limit is the RBI band (75% above ₹75 lakh)', loan === 7500000);
  ok('flat-cost: the box loads the site’s own engine, not a copy', html.includes("from '/engine/property.js'") && html.includes("from '/engine/loan-eligibility.js'") && !/function propertyCost/.test(html));
  ok('flat-cost: no third-party fonts or scripts', !/fonts\.googleapis|fonts\.gstatic|<script[^>]+src="https?:/.test(html));
  ok('flat-cost: its own canonical address', html.includes('<link rel="canonical" href="https://taxcompass.org/articles/flat-cost">'));
  ok('flat-cost: made-up characters are said to be made up', /Ankit and Priya are made up/.test(html));
  ok('flat-cost: listed in the sitemap', pub('sitemap.xml').includes('https://taxcompass.org/articles/flat-cost'));
}

// ---- a link to an article loads the article: the app draws only its own pages in place ----
ok('a link to an article is left to the browser', !isAppLink('/articles/flat-cost') && isAppLink('/calculators/emi') && isAppLink('/') && !isAppLink('//other.site/x') && !isAppLink('https://other.site/'));
ok('the app’s click handler asks isAppLink', /if \(!isAppLink\(href\)\) return;/.test(readFileSync(new URL('../public/js/app.js', import.meta.url), 'utf8')));

// ---- the edge does not rewrite an article's head ----
{
  const page = new Response('<html><head><title>Article</title></head></html>', { headers: { 'content-type': 'text/html' } });
  const res = await onRequest({ request: new Request('https://taxcompass.org/articles/flat-cost'), next: async () => page, env: {} });
  ok('middleware: an article is served as it is', res === page);
}

// ---- reads and uses are counted, only for known articles ----
{
  const seen = [];
  const db = { prepare: (sql) => ({ bind(...a) { this.a = a; return this; }, async run() { if (/INSERT INTO counters/.test(sql)) seen.push(this.a[0]); return {}; }, async all() { return { results: [] }; } }), async batch() { return []; } };
  const post = (event) => counterPost({ request: new Request('http://x/api/counter', { method: 'POST', body: JSON.stringify({ event }) }), env: { DB: db } }).then((r) => r.status);
  ok('counter: read:flat-cost and run:flat-cost are counted', (await post('read:flat-cost')) === 200 && (await post('run:flat-cost')) === 200 && seen.includes('read:flat-cost') && seen.includes('run:flat-cost'), JSON.stringify(seen));
  ok('counter: an unknown article is refused', (await post('read:anything')) === 400);
}

console.log(failures ? `\n${failures} FAILED` : '\nAll article tests passed');
process.exit(failures ? 1 : 0);

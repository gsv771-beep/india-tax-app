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
  ok('flat-cost: the buyer’s own cash in the page is the engine’s, on today’s data', html.includes(`Your own cash</th><td>${inr(r.total - loan)}`), inr(r.total - loan));
  ok('flat-cost: the total cost in the page is the engine’s', html.includes(inr(r.total)), inr(r.total));
  ok('flat-cost: the bank’s limit is the RBI band (75% above ₹75 lakh)', loan === 7500000);
  ok('flat-cost: the box loads the site’s own engine, not a copy', html.includes("from '/engine/property.js'") && html.includes("from '/engine/loan-eligibility.js'") && !/function propertyCost/.test(html));
  ok('flat-cost: no third-party fonts or scripts', !/fonts\.googleapis|fonts\.gstatic|<script[^>]+src="https?:/.test(html));
  ok('flat-cost: its own canonical address', html.includes('<link rel="canonical" href="https://taxcompass.org/articles/flat-cost/">'));
  ok('flat-cost: made-up characters are said to be made up, outside the folded notes', /<p class="made-up">Ankit and Priya are made up/.test(html));
  ok('flat-cost: the notes are folded away, and every marker (†) leads to them', /<details class="endnote" id="notes">/.test(html) && !/<details class="endnote" id="notes" open/.test(html) && /href="#notes" class="note-ref"[^>]*>†</.test(html) && /<li>† Indicative figures/.test(html));
  ok('flat-cost: no raw confidence labels or doubled full stops in the notes', !/secondary sources agree; not yet checked|is corroborated:|is unverified;|\.\./.test(html.slice(html.indexOf('<details class="endnote"'))));
  ok('flat-cost: a city under review is left out of the comparison, and the page says why', !/<td>Chennai/.test(html) && /Chennai is left out for now/.test(html));
  ok('flat-cost: no note repeats itself', ![...html.matchAll(/<li id="note-\d+">([^<]*)/g)].some((m) => { const s = m[1].split('. ').filter(Boolean); return new Set(s).size < s.length || /^(.{20,}).*\1/.test(m[1]); }));
  ok('flat-cost: listed in the sitemap', pub('sitemap.xml').includes('<loc>https://taxcompass.org/articles/flat-cost/</loc>'));
}

// ---- every article, this one and every one after it: the Share button, and an address that ends in a slash ----
{
  const { readdirSync, existsSync } = await import('node:fs');
  const dir = new URL('../public/articles/', import.meta.url);
  const slugs = readdirSync(dir).filter((d) => existsSync(new URL(`${d}/index.html`, dir)));
  const home = pub('index.html');
  for (const slug of slugs) {
    const html = pub(`articles/${slug}/index.html`);
    ok(`${slug}: has a Share button and loads the share script`, /data-share/.test(html) && html.includes('<script type="module" src="/js/share.js"></script>'));
    ok(`${slug}: canonical and og:url are the slash address Cloudflare serves`, html.includes(`<link rel="canonical" href="https://taxcompass.org/articles/${slug}/">`) && html.includes(`<meta property="og:url" content="https://taxcompass.org/articles/${slug}/">`));
    ok(`${slug}: links to it use the slash address`, !home.includes(`href="/articles/${slug}"`) && !pub('sitemap.xml').includes(`<loc>https://taxcompass.org/articles/${slug}</loc>`));
    ok(`${slug}: in the sitemap, and its reads and uses are counted`, pub('sitemap.xml').includes(`<loc>https://taxcompass.org/articles/${slug}/</loc>`) && new RegExp(`ARTICLES = \\[[^\\]]*'${slug}'`).test(readFileSync(new URL('../functions/api/counter.js', import.meta.url), 'utf8')) && html.includes(`count('read:${slug}')`));
    ok(`${slug}: the notes open from a link straight to one`, html.includes(String.raw`if (/^#note-\d+$/.test(location.hash))`));
    ok(`${slug}: has a comment box for its own address`, html.includes(`<section id="comments" class="comments" data-page="/articles/${slug}/"`) && html.includes('<script type="module" src="/js/comments.js"></script>'));
  }
  // every article is built by articles/<dir>/build.mjs on the shared page (articles/lib/page.mjs): rebuilt now, it is
  // exactly what is committed, so no page is ever left behind its engine, its rates or its template
  const { execFileSync } = await import('node:child_process');
  const { mkdtempSync } = await import('node:fs'), { tmpdir } = await import('node:os'), path = await import('node:path');
  const out = mkdtempSync(path.join(tmpdir(), 'articles-'));
  const builds = readdirSync(new URL('../articles/', import.meta.url)).filter((d) => existsSync(new URL(`../articles/${d}/build.mjs`, import.meta.url)));
  for (const b of builds) execFileSync(process.execPath, [new URL(`../articles/${b}/build.mjs`, import.meta.url).pathname], { env: { ...process.env, ARTICLES_OUT: out }, stdio: 'pipe' });
  const rebuilt = readdirSync(out);
  ok('every served article has a build, and every build an article', rebuilt.sort().join() === slugs.sort().join(), `${rebuilt} / ${slugs}`);
  for (const slug of rebuilt) ok(`${slug}: the committed page is what its build makes today`, readFileSync(path.join(out, slug, 'index.html'), 'utf8') === pub(`articles/${slug}/index.html`));
}

// ---- every link to an article carries that article's current title (the front page, the stats page, the other articles) ----
{
  const { readdirSync } = await import('node:fs');
  const slugs = readdirSync(new URL('../public/articles/', import.meta.url));
  const title = Object.fromEntries(slugs.map((s) => [s, (pub(`articles/${s}/index.html`).match(/<meta property="og:title" content="([^"]+)"/) || [])[1].replace(/&amp;/g, '&')]));
  const pages = { 'index.html': pub('index.html'), 'stats/index.html': pub('stats/index.html'), ...Object.fromEntries(slugs.map((s) => [`articles/${s}`, pub(`articles/${s}/index.html`)])) };
  const stale = [];
  for (const [where, html] of Object.entries(pages)) for (const m of html.matchAll(/href="\/articles\/([a-z0-9-]+)\/"[^>]*>([^<]+)</g)) {
    const [, slug, text] = m;
    if (/^Read the story/.test(text) || text.trim().split(' ').length < 4) continue;   // "Read the story →", short names on the stats page
    if (title[slug] && text.trim() !== title[slug]) stale.push(`${where} → ${slug}: "${text.trim()}"`);
  }
  const statsFull = [...pages['stats/index.html'].matchAll(/'([a-z0-9-]+)': \['[^']*', '([^']+)'\]/g)].filter(([, s, t]) => title[s] && t !== title[s]).map(([, s, t]) => `stats → ${s}: "${t}"`);
  ok('every link to an article shows its current title', stale.length + statsFull.length === 0, [...stale, ...statsFull].join('; '));
}

// ---- prepay or invest: the engine behind the third article and its box ----
{
  const { prepayOrInvest } = await import('../public/engine/prepay-or-invest.js');
  const tax = { fdRate: 0.3, cess: 0.04, ltcgRate: 0.125, ltcgExemption: 125000 };
  const run = (returnPct, kind) => prepayOrInvest({ principal: 5000000, ratePct: 8.5, years: 20, extraYearly: 100000, returnPct, kind, tax });
  const fd = run(7, 'fd'), eq = run(12, 'equity');
  // both spend the same: the EMI for the whole term plus the extra every year; what the prepayer's loan no longer takes is invested
  const outflow = eq.emi * 240 + 100000 * 20;
  const prepayerLoan = outflow - eq.prepayer.put;
  ok('prepay or invest: both spend exactly the same over the term', Math.abs((eq.emi * 240 + eq.investor.put) - outflow) < 1 && prepayerLoan > 0 && prepayerLoan < outflow);
  ok('prepay or invest: an FD after tax loses to prepaying an 8.5% loan; 12% equity wins', fd.ahead === 'prepay' && eq.ahead === 'invest' && Math.round(eq.loan.prepaidMonths) === 168);
  ok('prepay or invest: the tie is a little above the loan rate (tax on the gains)', eq.breakEvenPct > 8.5 && eq.breakEvenPct < 10, eq.breakEvenPct.toFixed(2));
  ok('prepay or invest: at the tie return the two end level', Math.abs(run(eq.breakEvenPct, 'equity').by) < 500);
  ok('prepay or invest: the article runs this engine in its box', pub('articles/prepay-or-invest/index.html').includes("from '/engine/prepay-or-invest.js'"));
  ok('ctc vs in-hand: the article runs the job-offer engine in its box', pub('articles/ctc-vs-in-hand/index.html').includes("from '/engine/offer.js'"));
  ok('labour codes: the article runs the job-offer engine in its box', pub('articles/labour-codes/index.html').includes("from '/engine/offer.js'"));
}

// ---- /articles/foreign-assets: the scheme's dates, rate and charges, as the Finance Act 2026 and the CBDT's FAQs give them ----
{
  const html = pub('articles/foreign-assets/index.html');
  ok('foreign assets: FAST-DS closes on 31 December 2026 and the box stops offering it after', html.includes("fastOpen = today <= '2026-12-31'") && html.includes('31 Dec 2026, final'));
  ok('foreign assets: revised returns for AY 2026-27 run to 31 March 2027, with the 234-I fee after 31 December', html.includes("revise = today <= '2027-03-31'") && html.includes('Free to 31 Dec 2026; ₹5,000 fee to 31 Mar 2027'));
  ok('foreign assets: the CBDT’s rate, Category B fee and limits are the ones in the box', html.includes('const RATE = 94.6543, FEE_B = 100000, CAP_A = 10000000, CAP_B = 50000000, PENALTY = 1000000, SHIELD = 2000000'));
  ok('foreign assets: Category A is 60%, against 120% under the Black Money Act', html.includes('₹11,35,852') && html.includes('₹22,71,704'));
}

// ---- /stats: the counter page ----
{
  const html = pub('stats/index.html');
  const counter = readFileSync(new URL('../functions/api/counter.js', import.meta.url), 'utf8');
  const slugs = (counter.match(/ARTICLES = \[([^\]]*)\]/)[1].match(/'([^']+)'/g) || []).map((x) => x.slice(1, -1));
  ok('stats: names every article the counter counts', slugs.length > 0 && slugs.every((s) => html.includes(`'${s}':`)), slugs.join(' '));
  ok('stats: kept out of search, and left alone by the edge and the app', html.includes('<meta name="robots" content="noindex, nofollow">') && pub('robots.txt').includes('Disallow: /stats') && !isAppLink('/stats'));
  const page = new Response('<html><head><title>x</title></head></html>', { headers: { 'content-type': 'text/html' } });
  ok('stats: the edge serves it as it is', (await onRequest({ request: new Request('https://taxcompass.org/stats/'), next: async () => page, env: {} })) === page);
  ok('stats: the content test is the agreed one (2,000 reads and 10% box use by 14 January 2027)', /TEST = \{ start: '2026-12-17', end: '2027-01-14', reads: 2000, boxRate: 0\.10 \}/.test(html));
  const art = pub('articles/tax-regime/index.html'), share = readFileSync(new URL('../public/js/share.js', import.meta.url), 'utf8');
  ok('stats: a browser left out is not counted by articles or the Share box', art.includes("localStorage.getItem('taxcompass.nocount.v1')") && share.includes("localStorage.getItem('taxcompass.nocount.v1')") && html.includes("const NOCOUNT = 'taxcompass.nocount.v1'"));
}

// ---- every inline script on the served pages parses: one stray bracket stops a whole page (the stats page did) ----
{
  const { execFileSync: run } = await import('node:child_process');
  const { mkdtempSync: tmp, writeFileSync: put, readdirSync } = await import('node:fs');
  const path = await import('node:path'); const { tmpdir } = await import('node:os');
  const dir = tmp(path.join(tmpdir(), 'scripts-'));
  const files = ['index.html', 'stats/index.html', ...readdirSync(new URL('../public/articles/', import.meta.url)).map((s) => `articles/${s}/index.html`)];
  const broken = [];
  for (const f of files) [...pub(f).matchAll(/<script(?: type="module")?>([\s\S]*?)<\/script>/g)].forEach((m, i) => {
    const file = path.join(dir, `${f.replace(/\W+/g, '-')}-${i}.mjs`);
    put(file, m[1]);
    try { run(process.execPath, ['--check', file], { stdio: 'pipe' }); } catch (e) { broken.push(`${f} script ${i}: ${String(e.stderr).split('\n').find((l) => /Error/.test(l))}`); }
  });
  ok('every inline script on the front page, the stats page and the articles parses', broken.length === 0, broken.join('; '));
}

// ---- /articles/tax-regime: the figures the home page quotes are the article's own ----
{
  const html = pub('articles/tax-regime/index.html'), home = pub('index.html');
  const deck = home.slice(home.indexOf('<article class="front-lead">'), home.indexOf('</article>', home.indexOf('<article class="front-lead">')));
  const quoted = [...deck.matchAll(/₹[\d.,]+ lakh/g)].map((m) => m[0]);
  ok('tax-regime: the home page leads with it, and every figure it quotes is in the article', deck.includes('/articles/tax-regime/') && quoted.length >= 2 && quoted.every((q) => html.includes(q)), quoted.join(' '));
  ok('tax-regime: made-up characters are said to be made up', /<p class="made-up">Meera is made up/.test(html));
}

// ---- the Share box: the networks' own share pages for the canonical address, never the figures typed in ----
{
  const { shareLinks, shareTarget } = await import('../public/js/share.js');
  const u = 'https://taxcompass.org/articles/flat-cost/', L = shareLinks({ url: u, title: 'The flat' });
  ok('share: each network gets the address', Object.values(L).every((l) => l.includes(encodeURIComponent(u))) && Object.keys(L).join() === 'facebook,x,linkedin,whatsapp');
  const doc = { location: { href: 'https://taxcompass.org/calculators/salary?ctc=1800000#payslip' }, title: 'In-hand salary · TaxCompass India',
    querySelector: (q) => (q.includes('canonical') ? { getAttribute: () => 'https://taxcompass.org/calculators/salary?ctc=1800000' } : null) };
  const t = shareTarget(doc);
  ok('share: a calculator shares its address without the figures', t.url === 'https://taxcompass.org/calculators/salary' && t.title === 'In-hand salary', JSON.stringify(t));
  const index = pub('index.html'), app = readFileSync(new URL('../public/js/app.js', import.meta.url), 'utf8'), sp = readFileSync(new URL('../public/engine/salary-page.js', import.meta.url), 'utf8');
  ok('share: every calculator heading and both salary pages have the button, and the app loads the script', (index.match(/class="share-btn" data-share/g) || []).length === 3 && (sp.match(/data-share/g) || []).length === 2 && app.includes("import('./share.js')"));
  ok('share: the button is styled as soon as the script runs, not on the first tap', /export function dress\(root = document\) \{\n  style\(\);/.test(readFileSync(new URL('../public/js/share.js', import.meta.url), 'utf8')));
  ok('share: nothing is loaded from the networks', !/<script[^>]+src="https?:/.test(readFileSync(new URL('../public/js/share.js', import.meta.url), 'utf8')));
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
  ok('counter: shares are counted by network and by article', (await post('share:whatsapp')) === 200 && (await post('share:copy')) === 200 && (await post('shared:flat-cost')) === 200 && ['share:whatsapp', 'share:copy', 'shared:flat-cost'].every((n) => seen.includes(n)), JSON.stringify(seen));
  ok('counter: an unknown network or article is refused', (await post('share:myspace')) === 400 && (await post('shared:nope')) === 400);
}

console.log(failures ? `\n${failures} FAILED` : '\nAll article tests passed');
process.exit(failures ? 1 : 0);

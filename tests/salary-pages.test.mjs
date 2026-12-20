// The salary pages: /salary and /salary/<n>-lakh, rendered at the edge and in the app. Run: node tests/salary-pages.test.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { SALARY_CTCS, salarySlug, ctcFromSlug, ctcWords, lpaShort, lpaName, metaFor, parsePath, PAGES, HOME } from '../public/js/routes.js';
import { salaryPageModel, salaryPageHtml, salaryIndexHtml, salaryJsonLd, READ_NEXT } from '../public/engine/salary-page.js';
import { quickAnswer } from '../public/js/quick-engine.js';
import { formatIndian } from '../public/js/tax-engine.js';
import { salarySsr } from '../functions/_middleware.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const rates = JSON.parse(readFileSync(path.join(here, '../public/data/tax_rates.json'), 'utf8'));
let failures = 0;
const ok = (name, cond, detail = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? ' (' + detail + ')' : ''}`); if (!cond) failures++; };

// ---- addresses ----
ok('51 salary pages, ₹3 lakh to ₹2 crore, in order and without repeats', SALARY_CTCS.length === 51 && SALARY_CTCS[0] === 300000 && SALARY_CTCS.at(-1) === 20000000 && SALARY_CTCS.every((c, i) => i === 0 || c > SALARY_CTCS[i - 1]));
ok('the half-lakh and in-between salaries have pages', [350000, 950000, 3600000, 4200000, 5500000].every((c) => SALARY_CTCS.includes(c)) && salarySlug(350000) === '3.5-lakh' && ctcFromSlug('9.5-lakh') === 950000);
ok('salaries are named the way people search: 18 LPA, 3.5 LPA, ₹1.5 crore (150 LPA)', lpaShort(1800000) === '18 LPA' && lpaShort(350000) === '3.5 LPA' && lpaName(1800000) === '18 LPA (₹18 lakh CTC)' && lpaName(15000000) === '₹1.5 crore (150 LPA)');
ok('every CTC round-trips through its slug', SALARY_CTCS.every((c) => ctcFromSlug(salarySlug(c)) === c));
ok('slugs read like searches', salarySlug(1800000) === '18-lakh' && salarySlug(10000000) === '1-crore' && salarySlug(15000000) === '1.5-crore');
ok('a figure that is not a page is not minted', ctcFromSlug('23.5-lakh') === null && ctcFromSlug('18') === null && ctcFromSlug('abc') === null);
ok('names: ₹18 lakh, ₹1.5 crore', ctcWords(1800000) === '₹18 lakh' && ctcWords(15000000) === '₹1.5 crore');
{
  const m = metaFor('/salary/18-lakh');
  ok('/salary/18-lakh has its own title and canonical', m.tab === 'salary' && m.ctc === 1800000 && m.url === 'https://taxcompass.org/salary/18-lakh' && /^18 LPA in hand salary/.test(m.title) && /FY 2026-27/.test(m.title), m.title);
  ok('the salary calculator, the index and the front page name the tax year', /FY 2026-27/.test(PAGES.tax.title) && /old vs new regime/i.test(PAGES.tax.title) && /Excel/.test(PAGES.tax.title) && /FY 2026-27/.test(metaFor('/salary').title) && /LPA/.test(metaFor('/salary').title) && /FY 2026-27/.test(HOME.title));
  ok('an unknown salary canonicalises to the index', metaFor('/salary/23.5-lakh').url === 'https://taxcompass.org/salary' && !metaFor('/salary/23.5-lakh').ctc);
  ok('/salary is the index', metaFor('/salary').tab === 'salary' && parsePath('/salary/18-lakh').sub === '18-lakh');
}
{
  const sitemap = readFileSync(path.join(here, '../public/sitemap.xml'), 'utf8');
  ok('the sitemap lists the index and every salary page', sitemap.includes('<loc>https://taxcompass.org/salary</loc>') && SALARY_CTCS.every((c) => sitemap.includes(`<loc>https://taxcompass.org/salary/${salarySlug(c)}</loc>`)) && (sitemap.match(/\/salary\//g) || []).length === SALARY_CTCS.length);
  ok('the sitemap lists the salary and regime calculator', sitemap.includes('<loc>https://taxcompass.org/calculators/salary</loc>'));
  const index = readFileSync(path.join(here, '../public/index.html'), 'utf8');
  ok('index.html carries the front page title the edge would set', index.includes(`<title>${HOME.title}</title>`) && index.includes(`<meta property="og:title" content="${HOME.title}">`));
}

// ---- every page renders, with the quick answer's numbers ----
const bad = [];
for (const ctc of SALARY_CTCS) {
  const m = salaryPageModel(ctc, rates);
  const html = salaryPageHtml(m);
  const a = quickAnswer({ ctc }, rates);
  if (/NaN|undefined|null|Infinity/.test(html)) bad.push(`${ctc}: bad value in HTML`);
  if (!html.includes('id="salary-quick"')) bad.push(`${ctc}: no slot for the card`);
  if (Math.round(m.a.monthly.best) !== Math.round(a.monthly.best)) bad.push(`${ctc}: in-hand differs from the quick answer`);
  if ((html.match(/<h1>/g) || []).length !== 1) bad.push(`${ctc}: one h1`);
  if (!new RegExp(`<h1>${lpaShort(ctc).replace(/[.₹()]/g, '\\$&')}`).test(html)) bad.push(`${ctc}: h1 leads with the LPA name`);
  if (!m.title.includes(lpaShort(ctc)) || !m.title.includes(`₹${formatIndian(Math.round(a.monthly.best))} a month`)) bad.push(`${ctc}: title carries LPA and the in-hand`);
  if (!READ_NEXT.every((x) => html.includes(`href="${x.href}"`))) bad.push(`${ctc}: links the articles`);
  // the page's words agree with its table: employer PF is carved out of the CTC, gratuity is not
  if (Math.abs(m.a.pay.grossSalary + m.a.pay.employerPf + m.a.pay.gratuity - ctc) > 1 || /on top of the CTC/.test(html)) bad.push(`${ctc}: PF and gratuity as described`);
  const b = m.breakup;
  const gross = b.find((r) => r[0] === 'Gross pay')[1], inHand = b.find((r) => r[0] === 'In hand')[1];
  const deductions = b.filter((r) => r[1] < 0).reduce((s, r) => s + r[1], 0);
  if (Math.abs(gross + deductions - inHand) > 1) bad.push(`${ctc}: breakup does not add up`);
  const parts = b.filter((r) => ['Basic', 'HRA', 'Special allowance'].includes(r[0])).reduce((s, r) => s + r[1], 0);
  if (Math.abs(parts - gross) > 1) bad.push(`${ctc}: Basic + HRA + special is not the gross`);
  const ld = salaryJsonLd(m);
  if (ld['@type'] !== 'FAQPage' || ld.mainEntity.length < 3 || ld.mainEntity.some((q) => !q.name || !q.acceptedAnswer.text)) bad.push(`${ctc}: FAQ data`);
}
ok('all 51 pages render with sound, consistent figures', bad.length === 0, bad.slice(0, 3).join('; '));
{
  const m = salaryPageModel(1800000, rates);
  ok('18L: the answer leads with the monthly in-hand', /₹1,21,105 a month/.test(m.answer) && /new regime saves ₹1,54,520/.test(m.answer), m.answer);
  ok('18L: neighbours are linked', m.nearby.includes(1700000) && m.nearby.includes(1900000) && !m.nearby.includes(1800000));
  const t = salaryPageModel(1200000, rates);
  ok('12L: explains the rebate with the Act 2025 section', t.faq.some((f) => /section 156 of the Income-tax Act 2025, formerly 87A/.test(f.a) && /₹75,000 standard deduction/.test(f.a)));
  ok('3L: says there is no tax either way', /no income tax at ₹3 lakh in either regime/.test(salaryPageModel(300000, rates).answer));
  const idx = salaryIndexHtml(rates);
  ok('the index links every page', SALARY_CTCS.every((c) => idx.includes(`href="/salary/${salarySlug(c)}"`)) && !/NaN|undefined/.test(idx));
}

// ---- the edge render, against a stand-in for the Pages asset binding ----
{
  const env = { ASSETS: { fetch: async (u) => ({ ok: String(u).endsWith('/data/tax_rates.json'), json: async () => rates }) } };
  const url = new URL('https://taxcompass.org/salary/18-lakh');
  const page = await salarySsr(metaFor('/salary/18-lakh'), env, url);
  ok('edge: a salary page renders with its description and FAQ data', page && page.html.includes('<h1>18 LPA (₹18 lakh CTC): ₹1,21,105 in hand a month</h1>') && page.title === '18 LPA in hand salary: ₹1,21,105 a month, old vs new regime (FY 2026-27) · TaxCompass India' && /₹1,21,105 a month/.test(page.desc) && page.jsonLd['@type'] === 'FAQPage');
  const index = await salarySsr(metaFor('/salary'), env, url);
  ok('edge: the index renders, without FAQ data', index && index.html.includes('In hand salary for every CTC') && index.jsonLd === null && READ_NEXT.every((x) => index.html.includes(`href="${x.href}"`)));
  // the stories the salary pages link to are shown under their current titles
  const stale = READ_NEXT.filter((x) => { const f = path.join(here, '../public', x.href, 'index.html'); const t = (readFileSync(f, 'utf8').match(/<meta property="og:title" content="([^"]+)"/) || [])[1]; return !t || t.replace(/&amp;/g, '&').replace(/&#39;|&rsquo;/g, '’') !== x.title; });
  ok('the salary pages link each story under its current title', stale.length === 0, stale.map((x) => x.href).join(', '));
  ok('edge: other pages are left alone', (await salarySsr(metaFor('/tax'), env, url)) === null);
  ok('edge: no asset binding, no render (the page still works in the browser)', (await salarySsr(metaFor('/salary/18-lakh'), {}, url)) === null);
}

console.log(failures ? `\n${failures} failure(s)` : '\nAll salary page tests passed');
process.exit(failures ? 1 : 0);

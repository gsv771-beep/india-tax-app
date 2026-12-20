// Route table shared by the client router and the edge middleware. Run: node tests/routes.test.mjs
import { readFileSync } from 'node:fs';
import { metaFor, parsePath, PAGES, CALCS, REMOVED } from '../public/js/routes.js';

let failures = 0;
const ok = (name, cond, detail = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? ' (' + detail + ')' : ''}`); if (!cond) failures++; };

ok('root is the front page, with its own title', metaFor('/').tab === 'tax' && metaFor('/').sub === null && /^TaxCompass India: in-hand salary, old vs new regime FY 2026-27/.test(metaFor('/').title) && metaFor('/').url === 'https://taxcompass.org/');
ok('the salary calculator has its own address and the salary title', metaFor('/calculators/salary').tab === 'tax' && metaFor('/calculators/salary').sub === 'salary' && /in-hand salary/i.test(metaFor('/calculators/salary').title) && /regime/i.test(metaFor('/calculators/salary').title) && metaFor('/calculators/salary').url === 'https://taxcompass.org/calculators/salary');
ok('index.html is the landing page too', metaFor('/index.html').tab === 'tax');
ok('/tax, the salary calculator’s old address, resolves to it', metaFor('/tax').url === 'https://taxcompass.org/calculators/salary' && /regime/.test(metaFor('/tax').title));
ok('home-buying tool gets its own title', /True cost of buying/.test(metaFor('/calculators/home').title));
ok('home-buying description mentions the cities', /Mumbai/.test(metaFor('/calculators/home').desc));
ok('unknown calculator falls back to EMI', metaFor('/calculators/nonsense').url === 'https://taxcompass.org/calculators/emi');
ok('removed lumpsum route resolves to SIP', metaFor('/calculators/lumpsum').url === 'https://taxcompass.org/calculators/sip');
ok('/calculators/salary is no longer redirected', !readFileSync(new URL('../public/_redirects', import.meta.url), 'utf8').includes('/calculators/salary / 301'));
{
  const redirects = readFileSync(new URL('../public/_redirects', import.meta.url), 'utf8');
  ok('every removed page has an edge redirect to the same page', Object.entries(REMOVED).every(([from, to]) => redirects.includes(`${from} ${to.split('#')[0]} 301`)));
}
ok('removed advance-tax route resolves to the landing page', metaFor('/calculators/advance-tax').url === 'https://taxcompass.org/');
ok('retired insurance tool resolves to the money-tools index', metaFor('/calculators/insurance').url === 'https://taxcompass.org/calculators');
ok('schemes alias resolves to NPS', metaFor('/schemes').tab === 'nps');
ok('trailing slash ignored', metaFor('/nps/').url === 'https://taxcompass.org/nps');
ok('every title carries the site name', Object.keys(PAGES).filter((t) => t !== 'tax').every((t) => /· TaxCompass India$/.test(metaFor('/' + t).title)) && /TaxCompass India/.test(metaFor('/').title) && Object.keys(CALCS).filter((c) => !REMOVED['/calculators/' + c]).every((c) => /· TaxCompass India$/.test(metaFor('/calculators/' + c).title)));
ok('the retired compare-investments tool resolves to the money-tools index', metaFor('/calculators/compare').url === 'https://taxcompass.org/calculators');
ok('parsePath splits tab and sub', JSON.stringify(parsePath('/calculators/sip')) === JSON.stringify({ tab: 'calculators', sub: 'sip' }));

// the page shell: two elements with one id means getElementById silently picks the first (a results
// fold once toggled the tax form's step 3 instead of itself)
{
  const { readFileSync } = await import('node:fs');
  const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  const dups = [...new Set(ids.filter((x, i) => ids.indexOf(x) !== i))];
  ok('index.html has no duplicate ids', dups.length === 0, dups.join(', '));
  // always the one paper (salmon): no dark edition, no theme switch, and a choice saved by the old switch is cleared
  const css = readFileSync(new URL('../public/css/style.css', import.meta.url), 'utf8');
  const head = html.slice(0, html.indexOf('</head>'));
  ok('the page is always on paper, never dark', /setAttribute\('data-theme', 'light'\)/.test(head) && /removeItem\('taxcompass\.theme'\)/.test(head) && !css.includes('data-theme="dark"') && !/prefers-color-scheme/.test(css));
  ok('the theme switch is gone', !html.includes('id="theme-switch"'));
  // "The numbers" on the front page: every figure is the data files' own, so the panel can never drift from the calculators
  {
    const data = (f) => JSON.parse(readFileSync(new URL(`../public/data/${f}`, import.meta.url), 'utf8'));
    const tr = data('tax_rates.json'), cg = data('capital_gains.json'), lp = data('loan_policy.json'), dd = data('deductions.json');
    const cell = (k) => (html.match(new RegExp(`data-n="${k}">([^<]*)<`)) || [])[1] || '';
    const L = (n) => `₹${n / 1e5} lakh`, R = (n) => '₹' + n.toLocaleString('en-IN'), P = (x) => `${+(x * 100).toFixed(1)}%`;
    const eq = cg.assets.equity, nb = tr.slabs.new_regime.bands, sd = tr.standard_deductions.salary;
    const hra = JSON.stringify(dd).match(/"metro_list_from_fy2026_27":\[([^\]]*)\]/)[1].split(',').length;
    const top = nb[nb.length - 1], ltv = lp.ltv.bands.find((b) => b.loan_upto == null), prev = lp.ltv.bands.at(-2).loan_upto;
    const want = {
      rebate: `up to ${L(tr.rebate.new_regime.total_income_threshold)}`,
      std: `${R(sd.new_regime)} · old ${R(sd.old_regime)}`,
      top: `above ${L(top.from - 1)}`,
      hra: `${hra} cities`,
      eq: `${P(eq.ltcg_rate)} long · ${P(eq.stcg_rate)} short`,
      eqfree: `${L(eq.ltcg_exemption)} a year`,
      cii: String(cg.cii['2026-27']),
      ltv: `${P(ltv.max_ltv)} of price`,
    };
    const off = Object.entries(want).filter(([k, v]) => cell(k) !== v).map(([k, v]) => `${k}: page "${cell(k)}", data "${v}"`);
    ok('the front page’s numbers are the data files’ own', off.length === 0 && top.rate === 0.3 && prev === 7500000, off.join('; '));
  }
  // the front page's five boxes reach every calculator: none is left without a way in from the home page
  const hubs = html.slice(html.indexOf('<div class="hubs">'), html.indexOf('</div>', html.indexOf('<div class="hubs">')));
  const links = new Set([...hubs.matchAll(/href="([^"#]+)/g)].map((m) => m[1]));
  const want = [...Object.keys(CALCS).map((k) => `/calculators/${k}`), '/nps'];
  ok('the front page has five boxes', (hubs.match(/class="hub[ "]/g) || []).length === 5);
  ok('every calculator is in one of them', want.every((u) => links.has(u)), want.filter((u) => !links.has(u)).join(' '));
  // every page section must close where it opened: a stray closing tag once spilled the tax page's
  // working, email card and disclaimer onto every other page
  const stack = [], bad = [];
  for (const m of html.matchAll(/<(\/?)(div|section|details|main)\b[^>]*>/g)) {
    if (!m[1]) stack.push(m[2]); else if (stack.pop() !== m[2]) bad.push(`${m[0]} at offset ${m.index}`);
  }
  ok('index.html opens and closes every div, section and details in order', bad.length === 0 && stack.length === 0, bad.slice(0, 2).join('; ') || stack.join(','));
  for (const id of ['tax', 'calculators', 'nps', 'about']) {
    const open = html.indexOf(`<section id="${id}"`);
    const next = html.indexOf('<section id="', open + 1);
    const chunk = html.slice(open, next < 0 ? html.indexOf('</main>') : next);
    ok(`the ${id} page ends before the next page begins`, /<\/section>\s*(<!--[^>]*-->\s*)*$/.test(chunk.trimEnd()));
  }
}

console.log(failures === 0 ? '\nAll route tests passed.' : `\n${failures} route test(s) FAILED.`);
process.exit(failures === 0 ? 0 : 1);

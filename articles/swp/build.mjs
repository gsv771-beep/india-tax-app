/**
 * Article draft: "Ramesh's ₹60,000 pension" (SWP). Every figure is computed here with the site's own retirement
 * engine (public/engine/retirement.js); the same engine is inlined into the page for "Try your numbers".
 *   node articles/swp/build.mjs   ->   articles/swp/preview.html (a draft; not served by the site)
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { retirement, drawPlan } from '../../public/engine/retirement.js';

const L = 1e5;
const base = { age: 60, retireAt: 60, planUntil: 100, saved: 100 * L, expensesAfterPct: 100, inflationPct: 6, growAfterPct: 12, monthlyExpenses: 60000 };
const run = (o) => retirement({ ...base, ...o });
const lasts = (r) => (r.lastsUntil === r.planUntil && r.surplusAtEnd > 0 ? null : r.lastsUntil);   // null: beyond 100
const crashAt = (k) => Array.from({ length: 40 }, (_, i) => (i === k ? -25 : 12));

// the numbers the article states
const ad = run({ inflationPct: 0 }), real = run({});
const noCrash = run({ growAfterSeq: [12] }), crash60 = run({ growAfterSeq: crashAt(0) }), crash74 = run({ growAfterSeq: crashAt(14) });
const rows = [30000, 40000, 50000, 60000, 75000].map((m) => ({ m, age: lasts(run({ monthlyExpenses: m })), pct: (m * 12) / (100 * L) * 100 }));
// taking ₹75,000 while spending ₹60,000, the extra in an FD at 7% taxed at 30% (4.9%); when the fund runs out, the FD pays
function overdraw() {
  let fund = 100 * L, fd = 0, take = 75000 * 12, need = 60000 * 12;
  for (let age = 60; age < 100; age++) {
    if (fund > 0) { const t = Math.min(fund, take); fund = (fund - t) * 1.12; fd += t - need; } else fd -= need;
    if (fd > 0) fd *= 1.049;
    if (fund <= 0 && fd <= 0) return age + 1;
    take *= 1.06; need *= 1.06;
  }
  return null;
}
const over = overdraw();
const plan = drawPlan({ corpus: 100 * L, firstYearSpend: 720000, retireAt: 60, planUntil: 85 }, { scss: 8.2 });
const facts = { ad: lasts(ad), real: lasts(real), noCrash: lasts(noCrash), crash60: lasts(crash60), crash74: lasts(crash74), over, rows, buckets: plan.buckets.map((b) => Math.round(b.amount / L)) };
// the checks the copy relies on: if the engine changes, the build stops rather than publish a wrong number
const expect = { ad: null, real: 85, noCrash: 85, crash60: 74, crash74: 81, over: 81 };
for (const [k, v] of Object.entries(expect)) if (facts[k] !== v) throw new Error(`${k}: engine says ${facts[k]}, the copy says ${v}`);

const lakh = (v) => `₹${(v / L).toFixed(v % L ? 1 : 0)} lakh`;
const path = (r, until = 86) => r.years.filter((y) => y.age <= until).map((y) => [y.age, Math.max(0, y.corpus) / L]);
const lines = [
  { id: 'none', name: 'No bad year', color: 'var(--s1)', pts: [[60, 100], ...path(noCrash)], end: facts.noCrash },
  { id: 'late', name: 'Bad year at 74', color: 'var(--s2)', pts: [[60, 100], ...path(crash74)], end: facts.crash74 },
  { id: 'early', name: 'Bad year at 60', color: 'var(--s3)', pts: [[60, 100], ...path(crash60)], end: facts.crash60 },
];

// ---------------------------------------------------------------- the comic: two characters, four panels
const ramesh = `<g class="who"><circle cx="0" cy="0" r="30" class="skin"/><path d="M-30,-6 Q-28,-34 0,-34 Q28,-34 30,-6 Q22,-22 0,-22 Q-22,-22 -30,-6Z" class="hair-grey"/><circle cx="-11" cy="2" r="8" class="lens"/><circle cx="11" cy="2" r="8" class="lens"/><line x1="-3" y1="2" x2="3" y2="2" class="frame"/><circle cx="-11" cy="2" r="2.2" class="eye"/><circle cx="11" cy="2" r="2.2" class="eye"/><path d="M-10,15 Q0,10 10,15 Q0,13 -10,15Z" class="moustache"/><path d="M-7,20 Q0,25 7,20" class="mouth"/><path d="M-34,70 Q-34,36 0,34 Q34,36 34,70Z" class="kurta"/><line x1="0" y1="36" x2="0" y2="52" class="placket"/></g>`;
const meera = `<g class="who"><path d="M-30,6 Q-34,-36 0,-36 Q34,-36 30,6 L30,30 Q24,10 24,-6 Q12,-18 -8,-20 Q-24,-12 -24,6 L-24,30Z" class="hair-black"/><circle cx="0" cy="0" r="27" class="skin"/><path d="M-27,-4 Q-24,-30 0,-30 Q22,-30 27,-6 Q10,-22 -12,-16 Q-20,-12 -27,-4Z" class="hair-black"/><circle cx="-10" cy="3" r="2.4" class="eye"/><circle cx="10" cy="3" r="2.4" class="eye"/><path d="M-7,16 Q0,21 7,16" class="mouth"/><path d="M-32,70 Q-32,36 0,34 Q32,36 32,70Z" class="top"/></g>`;
const panels = [
  ['ramesh', 'Retired last month, beta! This SWP ad says put my ₹1 crore in and take ₹60,000 every month. A pension for life!'],
  ['meera', 'For life, Papa? ₹60,000 is enough today. In ten years groceries and medicines will cost almost double.'],
  ['ramesh', 'Then I’ll take ₹75,000 now and keep the extra ₹15,000 in an FD. Safe and sorted.'],
  ['meera', 'Let’s run your numbers first. The ad shows the good years. Nobody shows what one bad year does.'],
];
const comic = panels.map(([who, said], i) => `<figure class="panel"><svg viewBox="-60 -50 120 125" class="face" aria-hidden="true">${who === 'ramesh' ? ramesh : meera}</svg><figcaption><b>${who === 'ramesh' ? 'Ramesh, 60' : 'Meera, his daughter'}</b><span>${said}</span></figcaption><span class="num">${i + 1}</span></figure>`).join('');

// ---------------------------------------------------------------- charts (inline SVG, drawn from the engine's figures)
function lineChart() {
  const W = 640, H = 300, P = { l: 52, r: 120, t: 16, b: 36 };
  const x = (a) => P.l + ((a - 60) / 26) * (W - P.l - P.r), y = (v) => H - P.b - (v / 160) * (H - P.t - P.b);
  const grid = [0, 40, 80, 120, 160].map((v) => `<line x1="${P.l}" x2="${W - P.r}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="${P.l - 8}" y="${y(v) + 4}" class="tick" text-anchor="end">${v ? `₹${v}L` : '0'}</text>`).join('');
  const xt = [60, 65, 70, 75, 80, 85].map((a) => `<text x="${x(a)}" y="${H - 12}" class="tick" text-anchor="middle">${a}</text>`).join('');
  const series = lines.map((s) => {
    const pts = s.pts.filter(([a]) => a <= 86);
    const d = pts.map(([a, v], k) => `${k ? 'L' : 'M'}${x(a).toFixed(1)},${y(v).toFixed(1)}`).join('');
    const endPt = pts.find(([, v]) => v <= 0) || pts[pts.length - 1];
    return `<path d="${d}" class="ln" style="stroke:${s.color}"/><circle cx="${x(endPt[0])}" cy="${y(0)}" r="5" class="endpt" style="fill:${s.color}"/>`;
  }).join('');
  // direct labels at the right edge, spaced apart
  const labels = lines.map((s, k) => `<g transform="translate(${W - P.r + 12},${y(0) - 64 + k * 26})"><rect width="10" height="10" rx="2" style="fill:${s.color}" y="-9"/><text x="16" class="lab">${s.name}: runs out at ${s.end}</text></g>`).join('');
  const data = JSON.stringify(lines.map((s) => ({ name: s.name, pts: s.pts.filter(([a]) => a <= 86).map(([a, v]) => [a, Math.round(v * 10) / 10]) })));
  return `<div class="chart" data-series='${data}'><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Money left by age: no bad year lasts to ${facts.noCrash}, a bad year at 74 to ${facts.crash74}, a bad year at 60 to ${facts.crash60}">${grid}${xt}<text x="${P.l}" y="${H - 1}" class="axis">Ramesh’s age</text>${series}${labels}<line class="cross" y1="${P.t}" y2="${H - P.b}" x1="0" x2="0"/><rect class="hit" x="${P.l}" y="${P.t}" width="${W - P.l - P.r}" height="${H - P.t - P.b}" data-x0="${P.l}" data-w="${W - P.l - P.r}" data-W="${W}"/></svg><div class="tip" hidden></div></div>`;
}
function barChart() {
  const max = 100, rowsHtml = facts.rows.map((r) => {
    const age = r.age ?? max, w = ((age - 60) / (max - 60)) * 100;
    return `<div class="bar-row" title="₹${r.m.toLocaleString('en-IN')} a month (${r.pct.toFixed(1)}% a year): ${r.age ? `runs out at ${r.age}` : 'lasts beyond 100'}"><span class="bar-k">₹${r.m.toLocaleString('en-IN')}<small>${r.pct.toFixed(1)}% a year</small></span><span class="bar-track"><span class="bar${r.m === 60000 ? ' is-him' : ''}" style="width:${w}%"></span></span><span class="bar-v">${r.age ? `till ${r.age}` : '100+'}</span></div>`;
  }).join('');
  return `<div class="bars" role="img" aria-label="Monthly withdrawal against the age the money lasts">${rowsHtml}<p class="cap">How long ₹1 crore lasts, taking this much a month (rising with prices), from age 60</p></div>`;
}

const engineSrc = readFileSync(new URL('../../public/engine/retirement.js', import.meta.url), 'utf8').replace(/^export /gm, '');
const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Ramesh’s ₹60,000 pension</title>
<meta name="description" content="An SWP ad promised Ramesh ₹60,000 a month for life. We ran his numbers: rising prices, one bad year, and how much he can really take.">
<style>
:root{--bg:#f4f6f3;--surface:#fff;--ink:#16211b;--muted:#5c6763;--line:#e3e8e0;--accent:#14532d;--accent-soft:#e3f1e8;--s1:#257de0;--s2:#f2a600;--s3:#ec4647;--skin:#e7b48f;--kurta:#3d6fb6;--top:#a23b5d;color-scheme:light}
@media (prefers-color-scheme:dark){:root:where(:not([data-theme=light])){--bg:#0f1512;--surface:#171f1a;--ink:#e8eee9;--muted:#9aa59f;--line:#2a3530;--accent:#55b97e;--accent-soft:#163b26;--s1:#338ced;--s2:#d28e05;--s3:#eb6263;--skin:#d9a37d;color-scheme:dark}}
:root[data-theme=dark]{--bg:#0f1512;--surface:#171f1a;--ink:#e8eee9;--muted:#9aa59f;--line:#2a3530;--accent:#55b97e;--accent-soft:#163b26;--s1:#338ced;--s2:#d28e05;--s3:#eb6263;--skin:#d9a37d;color-scheme:dark}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:17px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{max-width:720px;margin:0 auto;padding:24px 16px 64px}
.eyebrow{color:var(--accent);font-weight:700;font-size:.8rem;letter-spacing:.06em;text-transform:uppercase;margin:0}
h1{font-size:clamp(1.7rem,5vw,2.4rem);line-height:1.15;margin:.3rem 0 .6rem;text-wrap:balance}h2{font-size:1.3rem;line-height:1.25;margin:2.4rem 0 .5rem;text-wrap:balance}
.lede{color:var(--muted);margin:0 0 1.4rem}
.comic{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:0 0 1.6rem}@media (max-width:560px){.comic{grid-template-columns:1fr}}
.panel{position:relative;margin:0;background:var(--surface);border:2px solid var(--ink);border-radius:14px;padding:12px;display:flex;gap:10px;align-items:flex-start}
.face{width:74px;flex:none}.panel figcaption{display:flex;flex-direction:column;gap:4px;font-size:.95rem;line-height:1.4}.panel figcaption b{font-size:.75rem;color:var(--muted);text-transform:uppercase;letter-spacing:.04em}
.panel figcaption span{background:var(--accent-soft);border-radius:12px 12px 12px 2px;padding:8px 10px}.num{position:absolute;top:6px;right:10px;font-size:.7rem;color:var(--muted)}
.skin{fill:var(--skin)}.hair-grey{fill:#b9bcbf}.hair-black{fill:#1f1a17}.lens{fill:none;stroke:#2b2b2b;stroke-width:2}.frame{stroke:#2b2b2b;stroke-width:2}.eye{fill:#2b2b2b}.moustache{fill:#8d8f91;stroke:#8d8f91;stroke-width:2}.mouth{fill:none;stroke:#7a3e2a;stroke-width:2;stroke-linecap:round}.kurta{fill:var(--kurta)}.top{fill:var(--top)}.placket{stroke:#ffffff99;stroke-width:2}
.note{background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:10px 14px;font-size:.92rem;color:var(--muted)}
.tiles{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:12px 0}.tile{background:var(--surface);border:1px solid var(--line);border-radius:14px;padding:14px}
.tile .k{font-size:.85rem;color:var(--muted);line-height:1.35;margin:0}.tile .v{font-size:1.6rem;font-weight:800;margin:.2rem 0 0;line-height:1.1}.tile.bad .v{color:var(--s3)}
.say{display:flex;gap:10px;align-items:flex-start;margin:14px 0}.say svg{width:40px;flex:none}.say p{margin:0;background:var(--surface);border:1px solid var(--line);border-radius:12px 12px 12px 2px;padding:8px 12px;font-size:.95rem}
.chart{position:relative;background:var(--surface);border:1px solid var(--line);border-radius:14px;padding:8px;margin:12px 0}.chart svg{width:100%;height:auto;display:block}
.grid{stroke:var(--line)}.tick,.axis,.lab{fill:var(--muted);font-size:12px}.lab{fill:var(--ink);font-size:12px}.ln{fill:none;stroke-width:2.5;stroke-linejoin:round}.endpt{stroke:var(--surface);stroke-width:2}
.cross{stroke:var(--muted);stroke-dasharray:3 3;opacity:0}.hit{fill:transparent;cursor:crosshair}
.tip{position:absolute;top:8px;background:var(--ink);color:var(--bg);font-size:.8rem;line-height:1.4;padding:6px 9px;border-radius:8px;pointer-events:none;white-space:nowrap}
.bars{background:var(--surface);border:1px solid var(--line);border-radius:14px;padding:12px 14px;margin:12px 0}.bar-row{display:grid;grid-template-columns:96px 1fr 56px;gap:10px;align-items:center;padding:5px 0}
.bar-k{font-weight:700;font-size:.92rem;line-height:1.1}.bar-k small{display:block;font-weight:400;color:var(--muted);font-size:.72rem}.bar-track{height:14px;background:var(--line);border-radius:4px;overflow:hidden}
.bar{display:block;height:100%;background:var(--s1);border-radius:0 4px 4px 0}.bar.is-him{background:var(--s3)}.bar-v{font-size:.85rem;text-align:right;font-variant-numeric:tabular-nums}.cap{margin:8px 0 0;font-size:.8rem;color:var(--muted)}
.buckets{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:12px 0}@media (max-width:560px){.buckets{grid-template-columns:1fr}}.bucket{background:var(--surface);border:1px solid var(--line);border-top:4px solid var(--accent);border-radius:12px;padding:12px}
.bucket b{display:block;font-size:1.3rem}.bucket span{font-size:.85rem;color:var(--muted);line-height:1.35;display:block}
.premium{background:var(--accent-soft);border-radius:14px;padding:14px 16px;margin:20px 0}.premium p{margin:.3rem 0}
.try{background:var(--surface);border:1px solid var(--line);border-radius:14px;padding:14px;margin:12px 0}.try .grid2{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.try label{display:flex;flex-direction:column;font-size:.82rem;color:var(--muted);gap:4px}.try input{font:inherit;font-size:1rem;padding:8px 10px;border:1px solid var(--line);border-radius:10px;background:var(--bg);color:var(--ink);width:100%}
.try .check{flex-direction:row;align-items:center;gap:8px;grid-column:1/-1;font-size:.9rem;color:var(--ink)}.try .check input{width:auto}
.out{margin:12px 0 0;font-size:1.15rem}.out b{font-size:1.5rem}
footer{margin-top:2.4rem;font-size:.82rem;color:var(--muted);border-top:1px solid var(--line);padding-top:12px}a{color:var(--accent)}
</style></head><body><main>
<p class="eyebrow">The honest math · Retirement</p>
<h1>Ramesh’s ₹60,000 “pension”: what the SWP ad didn’t show him</h1>
<p class="lede">A Systematic Withdrawal Plan (SWP) lets you put a lump sum in a mutual fund and take out a fixed amount every month. The ads make it look like a pension for life. Here’s what happens when we run real numbers.</p>
<section class="comic" aria-label="Comic: Ramesh and Meera talk about SWP">${comic}</section>
<p class="note">Ramesh and Meera are made-up. Their numbers are worked out on the TaxCompass retirement calculator, assuming the fund earns <b>12% a year</b>, the figure most SWP ads use.</p>

<h2>1. The ad’s pension forgets that prices go up</h2>
<div class="tiles"><div class="tile"><p class="k">₹60,000 every month, the same forever (the ad)</p><p class="v">Lasts beyond 100</p></div><div class="tile bad"><p class="k">₹60,000 that rises with prices, 6% a year (real life)</p><p class="v">Runs out at ${facts.real}</p></div></div>
<div class="say"><svg viewBox="-40 -40 80 80" aria-hidden="true">${meera}</svg><p>“Papa, the ad keeps your ₹60,000 fixed. By 72 you’ll need about ₹1.2 lakh a month for the same life.”</p></div>

<h2>2. One bad year, at the wrong time</h2>
<p>Same fund, 12% every year, except <b>one year where the market falls 25%</b>. The only thing that changes is <i>when</i> that bad year comes.</p>
${lineChart()}
<div class="say"><svg viewBox="-40 -40 80 80" aria-hidden="true">${ramesh}</svg><p>“So if the fall comes right when I retire, I lose eleven years of money?”</p></div>
<div class="say"><svg viewBox="-40 -40 80 80" aria-hidden="true">${meera}</svg><p>“Yes. In a bad year you’re selling units cheap to pay your bills, and those units never come back. Nobody can tell you which year the bad one will be.”</p></div>

<h2>3. Taking more “just in case”</h2>
<div class="tiles"><div class="tile"><p class="k">Take the ₹60,000 he needs</p><p class="v">Lasts till ${facts.real}</p></div><div class="tile bad"><p class="k">Take ₹75,000, put the extra ₹15,000 in an FD</p><p class="v">Lasts till ${facts.over}</p></div></div>
<p>The extra ₹15,000 moves from a fund earning about 12% to an FD earning about 7% (less after tax). The money runs out <b>${facts.real - facts.over} years sooner</b>.</p>

<h2>4. So how much can he take?</h2>
${barChart()}
<div class="say"><svg viewBox="-40 -40 80 80" aria-hidden="true">${meera}</svg><p>“Rule of thumb in our planner: take under about 4% of the money a year and it usually lasts; above 5% it usually doesn’t. ₹60,000 a month is 7.2% of ₹1 crore.”</p></div>

<h2>What Meera worked out with him</h2>
<p>Instead of putting the whole ₹1 crore in one fund and selling a little every month, split it by <b>when the money will be needed</b>:</p>
<div class="buckets"><div class="bucket"><b>${lakh(plan.buckets[0].amount)}</b><span>The next 2 years. Savings account, sweep-in FD or liquid fund. What he lives on.</span></div><div class="bucket"><b>${lakh(plan.buckets[1].amount)}</b><span>Years 3 to 10. Safer income options; tops up the first bucket every year.</span></div><div class="bucket"><b>${lakh(plan.buckets[2].amount)}</b><span>10 years and beyond. Stays in equity to grow, sold only in good years.</span></div></div>
<p>In a bad year, Ramesh lives off the first bucket and <b>sells nothing</b> in the market.</p>
<div class="premium"><p><b>The peace-of-mind premium</b></p><p>The safer buckets earn less than equity. That’s the price. What it buys: Ramesh never has to sell his fund in a crash year to pay for groceries. Whether that’s worth it is his call, and yours.</p></div>

<h2>Try it with your numbers</h2>
<div class="try"><div class="grid2">
<label>Money you have (₹ lakh)<input id="t-saved" type="number" inputmode="decimal" value="100" min="1"></label>
<label>You need a month (₹)<input id="t-need" type="number" inputmode="numeric" value="60000" min="1000" step="1000"></label>
<label>Your age<input id="t-age" type="number" inputmode="numeric" value="60" min="30" max="90"></label>
<label>Prices rise a year (%)<input id="t-infl" type="number" inputmode="decimal" value="6" step="0.5"></label>
<label>The fund earns a year (%)<input id="t-ret" type="number" inputmode="decimal" value="12" step="0.5"></label>
<label class="check"><input id="t-bad" type="checkbox"> A bad year (−25%) right at the start</label>
</div><p class="out" id="t-out" aria-live="polite"></p></div>
<p><a href="https://taxcompass.org/calculators/retirement">Open the full retirement planner →</a></p>

<footer>Made-up characters; real arithmetic. Assumptions: the fund earns the same return every year (12% unless you change it), apart from the one bad year where shown; spending rises with prices; each year’s money is taken at the start of the year; the FD earns 7% and is taxed at 30%. Not advice: it shows what the numbers do, not what you should buy. Every figure comes from the TaxCompass retirement calculator.</footer>
</main>
<script>
${engineSrc}
(function () {
  const $ = (id) => document.getElementById(id);
  function paint() {
    const saved = +$('t-saved').value * 1e5, need = +$('t-need').value, age = Math.round(+$('t-age').value), infl = +$('t-infl').value, ret = +$('t-ret').value;
    if (!(saved > 0 && need > 0 && age > 0)) { $('t-out').textContent = 'Fill in all the numbers.'; return; }
    const r = retirement({ age, retireAt: age, planUntil: 100, saved, monthlyExpenses: need, expensesAfterPct: 100, inflationPct: infl, growAfterPct: ret, growAfterSeq: $('t-bad').checked ? [-25, ...Array(39).fill(ret)] : null });
    const beyond = r.lastsUntil === 100 && r.surplusAtEnd > 0;
    const rate = (need * 12 / saved * 100).toFixed(1);
    $('t-out').innerHTML = (beyond ? 'Your money lasts <b>beyond 100</b>.' : 'Your money runs out at <b>' + r.lastsUntil + '</b>.') + '<br><small>You are taking ' + rate + '% of it in the first year.</small>';
  }
  document.querySelectorAll('.try input').forEach((i) => i.addEventListener('input', paint)); paint();
  // the line chart: a crosshair and the money left on each line at that age
  document.querySelectorAll('.chart').forEach((c) => {
    const data = JSON.parse(c.dataset.series), svg = c.querySelector('svg'), hit = c.querySelector('.hit'), cross = c.querySelector('.cross'), tip = c.querySelector('.tip');
    const x0 = +hit.dataset.x0, w = +hit.dataset.w, W = +hit.dataset.W;
    function show(e) {
      const box = svg.getBoundingClientRect(), sx = (e.clientX - box.left) * (W / box.width);
      const age = Math.max(60, Math.min(86, Math.round(60 + ((sx - x0) / w) * 26))), px = x0 + ((age - 60) / 26) * w;
      cross.setAttribute('x1', px); cross.setAttribute('x2', px); cross.style.opacity = 1;
      tip.hidden = false; tip.innerHTML = '<b>Age ' + age + '</b><br>' + data.map((s) => { const p = s.pts.find((q) => q[0] === age); return s.name + ': ' + (p ? (p[1] > 0 ? '₹' + p[1].toFixed(0) + ' lakh' : 'nothing left') : '–'); }).join('<br>');
      const left = (px / W) * box.width; tip.style.left = Math.min(left + 12, box.width - tip.offsetWidth - 8) + 'px';
    }
    hit.addEventListener('pointermove', show); hit.addEventListener('pointerdown', show);
    hit.addEventListener('pointerleave', () => { tip.hidden = true; cross.style.opacity = 0; });
  });
})();
</script></body></html>`;
writeFileSync(new URL('./preview.html', import.meta.url), html);
console.log('preview written', JSON.stringify({ ...facts, rows: facts.rows.map((r) => `${r.m}:${r.age ?? '100+'}`) }));

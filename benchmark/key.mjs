/**
 * The benchmark's answer key, worked out here from the rules as written, with its own small calculator.
 * It does NOT use the site's engine (public/js), so the site is scored against the law, not against itself.
 *
 * FY 2026-27 (tax year 2026-27, Income-tax Act 2025): rates, slabs, surcharge, cess, rebate and standard
 * deduction are unchanged from FY 2025-26 (Finance Act 2026; see public/data/tax_rates.json headline_finding).
 */
const L = 1e5;
const round = (x) => Math.round(x);

// ---------------------------------------------------------------- slabs
const NEW = [[4 * L, 0], [8 * L, 0.05], [12 * L, 0.10], [16 * L, 0.15], [20 * L, 0.20], [24 * L, 0.25], [Infinity, 0.30]];
const OLD = [[2.5 * L, 0], [5 * L, 0.05], [10 * L, 0.20], [Infinity, 0.30]];
function slab(x, bands) {
  let t = 0, lo = 0;
  for (const [hi, r] of bands) { if (x > lo) t += (Math.min(x, hi) - lo) * r; lo = hi; }
  return t;
}
const SUR_NEW = [[2e7, 0.25], [1e7, 0.15], [5e6, 0.10]];
const SUR_OLD = [[5e7, 0.37], [2e7, 0.25], [1e7, 0.15], [5e6, 0.10]];

/**
 * Tax on `normal` (slab-rate income) plus special-rate income ({ amount, rate } at a flat rate, e.g. STCG 20%),
 * with the rebate on slab tax only (s.156(3)), surcharge with marginal relief, and 4% cess.
 */
export function tax(normal, regime = 'new', special = []) {
  const bands = regime === 'new' ? NEW : OLD;
  const total = normal + special.reduce((s, x) => s + x.amount, 0);
  let slabTax = slab(normal, bands);
  // rebate: new regime up to ₹60,000 when total income is at most ₹12 lakh, with marginal relief just above;
  // old regime ₹12,500 up to ₹5 lakh, a hard cliff
  if (regime === 'new') {
    if (total <= 12 * L) slabTax = Math.max(0, slabTax - 60000);
    else if (!special.length) slabTax = Math.min(slabTax, total - 12 * L);   // marginal relief just above ₹12 lakh
  } else if (total <= 5 * L) slabTax = Math.max(0, slabTax - 12500);
  const specialTax = special.reduce((s, x) => s + x.amount * x.rate, 0);
  const base = slabTax + specialTax;
  // surcharge, and marginal relief: tax + surcharge may exceed the tax at the threshold by no more than the income above it
  const sur = regime === 'new' ? SUR_NEW : SUR_OLD;
  const band = sur.find(([t]) => total > t);
  let withSur = base;
  if (band) {
    const [t, r] = band;
    withSur = base * (1 + r);
    const below = sur.find(([tt]) => t > tt);
    const atT = tax0(t, regime, bands, special, total) * (1 + (below ? below[1] : 0));
    withSur = Math.min(withSur, atT + (total - t));
  }
  return round(withSur * 1.04);
}
// tax before cess at exactly income t (slab part scaled down, special part as is), for marginal relief
function tax0(t, regime, bands, special, total) {
  const sp = special.reduce((s, x) => s + x.amount, 0);
  return slab(t - sp, bands) + special.reduce((s, x) => s + x.amount * x.rate, 0);
}

// ---------------------------------------------------------------- money maths
export const emi = (p, ratePct, years) => { const r = ratePct / 1200, n = years * 12, f = (1 + r) ** n; return round((p * r * f) / (f - 1)); };
// SIP paid at the start of each month, monthly rate = annual / 12
export const sipFv = (m, ratePct, years) => { const i = ratePct / 1200, n = years * 12; return round(m * (((1 + i) ** n - 1) / i) * (1 + i)); };
export const sipNeed = (target, ratePct, years) => { const i = ratePct / 1200, n = years * 12; return round(target / ((((1 + i) ** n - 1) / i) * (1 + i))); };
export const gratuity = (basicMonthly, years) => round((basicMonthly * 15 * years) / 26);
// marginal relief on the 10% surcharge, new regime: where 1.1 × tax(x) = tax(50L) + (x − 50L)
export function reliefEnds() { let x = 50 * L; while (slab(x, NEW) * 1.1 > slab(50 * L, NEW) + (x - 50 * L)) x += 1; return x; }

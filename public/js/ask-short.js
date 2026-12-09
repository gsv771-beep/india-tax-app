/**
 * Ask: the short form of a salary answer. One line that answers, a two-column table (new and old regime: the
 * tax and the take-home), and one line saying what the old regime counted. Shared by the salary answers
 * (ask-engine.js) and the let-out house (ask-kinds.js), so both read the same way. Pure; no DOM.
 */
const inr = (n) => '₹' + Math.round(n || 0).toLocaleString('en-IN');
const words = (n) => (n >= 1e7 ? `₹${+(n / 1e7).toFixed(2)} crore` : n >= 1e5 ? `₹${+(n / 1e5).toFixed(2)} lakh` : inr(n));

/** A city as the tax engine names it ("Delhi"), or 'Other' (40% of Basic for HRA). */
export const quickCity = (c) => (c ? c[0].toUpperCase() + c.slice(1) : 'Other');

/** New and old side by side, the cheaper one ticked; extra rows (label, new, old) after the tax. */
export function regimeTable(a, extra = []) {
  const r = a.better, tick = (x) => (a.same ? '' : r === x ? ' ✓' : '');
  return {
    head: ['', `New${tick('new')}`, `Old${tick('old')}`],
    rows: [['Tax a year', inr(a.tax.new), inr(a.tax.old)], ...extra, [`In hand a month${a.bonus && a.bonus.paid > 0 ? ', before the bonus' : ''}`, inr(a.monthly.new), inr(a.monthly.old)]],
    strong: [],
  };
}

/** What a quickAnswer's old regime counted, as one line, with why a figure said did not count in full. */
export function counted(a, i = {}) {
  const c = a.claimed || {}, inc = (a.cmp && a.cmp.old && a.cmp.old.income) || {};
  const parts = [];
  if (c.hra > 0) parts.push(`HRA ${words(c.hra)}`);
  else if (i.rent_monthly) parts.push('no HRA (the rent is under 10% of Basic)');
  if (c.s80c > 0) {
    const room = a.room80c ?? 0;
    parts.push(!i.c80 ? `80C ${words(c.s80c)} from your PF`
      : room <= 0 ? `80C ${words(c.s80c)} (PF fills it; your ${words(i.c80)} adds nothing)`
        : i.c80 > room ? `80C ${words(c.s80c)} (only ${inr(room)} of your ${words(i.c80)} fits beside PF)`
          : `80C ${words(c.s80c)} (PF and your ${words(i.c80)})`);
  }
  if (c.health > 0) parts.push(`80D ${inr(c.health)}${i.health > c.health ? ' (the limit)' : ''}`);
  if (i.letout_interest) {
    const off = inc.hpLossSetOff || 0, fwd = inc.hpLossCarried || 0;
    if (off > 0) parts.push(`house loss ${words(off)}${fwd > 0 ? ` (${words(fwd)} more carried forward)` : ''}`);
  } else if (c.homeLoan > 0) parts.push(`home-loan interest ${words(c.homeLoan)}`);
  if (c.nps > 0) parts.push(`NPS ${inr(c.nps)}`);
  let s = parts.length ? `Old regime counts: ${parts.join(' · ')}.` : '';
  if (i.letout_interest) {
    const lost = ((a.cmp && a.cmp.new && a.cmp.new.income) || {}).hpLossExtinguished || 0;
    s += lost > 0 ? ` New regime: ${words(lost)} of the house's loss is lost.` : '';
  }
  return s.trim();
}

/** The answer in a few words, to say what changed when a figure is changed. */
export const verdict = (a) => (a.same ? 'both regimes cost the same' : `${a.better} regime cheaper by ${inr(a.saves)} a year`);

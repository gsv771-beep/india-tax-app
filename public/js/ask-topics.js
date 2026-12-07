/**
 * Ask: general questions that come with no salary in them ("how to save tax in the new regime?", "which
 * regime is better?", "is income up to 12 lakh tax free?", "what are the tax slabs?"). Each answer is built
 * from the site's own data files and engine, so it changes when they do; nothing here is a typed-in figure
 * except the car perquisite values, which come from tax-levers.js. Pure: no DOM, no network.
 *
 *   topicFor(lowercased question) -> topic id or null
 *   answerTopic(id, { rates, deductions, capgains }) -> { kind, text, links }
 */
import { quickAnswer, ladder } from './quick-engine.js';
import { CAR_PERQUISITE } from './tax-levers.js';

export const TOPIC_IDS = ['rule', 'deduction_in_regime', 'save_tax', 'which_regime', 'tax_free', 'slabs', 'capital_gains'];

const has = (re, s) => re.test(s);
const inr = (n) => '₹' + Math.round(n).toLocaleString('en-IN');
const lakh = (n) => {
  if (n >= 10000000) return `₹${+(n / 10000000).toFixed(2)} crore`;
  return `₹${+(n / 100000).toFixed(2)} lakh`;
};
const pct = (r) => `${+(r * 100).toFixed(2)}%`;
const link = (href, label) => ({ href, label });

// questions answered from rules.json (a sourced rule), by the rule's id
const RULE_WORDS = [
  [/\bgratuity\b|\bgratuty\b|\bgraduity\b/, 'gratuity'],
  [/\btenants?\b.{0,60}\b(owner|ownership|own it|claim)|adverse possession|(own|owner).{0,40}\b(staying|living|occupying)\b.{0,30}\b(years?|long)/, 'adverse_possession_tenant'],
  [/(\bus\b|u\.s\.|america|american|united states|us stocks?|us shares?).{0,60}\b(estate|inherit\w*|die|dies|death|heirs?)\b|(estate|inheritance) tax.{0,40}(\bus\b|u\.s\.|america|united states|us stocks?)|\b706.?na\b|us estate tax/, 'us_estate_tax'],
  [/\b(nri|non.?resident|oci)\b.{0,60}\b(rent|tenant|landlord)\b|\b(rent|tenant|landlord)\b.{0,60}\b(nri|non.?resident|abroad|outside india)\b/, 'nri_rent'],
  [/\b(nri|oci|non.?resident)s?\b.{0,60}\b(buy|purchase|acquire|own|sell|selling|invest in)\b.{0,50}\b(property|flat|house|land|plot|apartment|home)\b|\b(buy|buying|purchase)\b.{0,40}\b(property|flat|house|land|plot|apartment)\b.{0,20}\bfrom (an |a )?(nri|non.?resident)/, 'nri_property'],
  [/\blrs\b|liberali[sz]ed remittance|send(ing)? money abroad|remit(tance)?s?.{0,30}(abroad|overseas|foreign|outside india)|\btcs\b.{0,40}(remit|abroad|foreign|overseas|lrs|education|medical)|invest(ing)? in (us|foreign|international|overseas) (stocks|shares|markets?|funds?)|250,?000 ?(usd|dollars)/, 'lrs'],
  [/\b(gold|jewell?e?ry|jewelry)\b.{0,60}\b(keep|hold|limit|how much|legal|allowed|kg|kilo|grams?|gms|proof|seize|raid|sell|selling|home)\b|\b(how much|limit).{0,30}\b(gold|jewell?e?ry)\b/, 'gold_at_home'],
  [/\bcash\b.{0,50}\b(limits?|withdraw|withdrawal|deposit|accept|receive|pay|payment|buy|transaction|how much|allowed|maximum|max)\b|\bwithdraw\w*\b.{0,40}\bcash\b|\bcash\b.{0,20}\b(at|in) (home|hand)\b/, 'cash_limits'],
  [/due date|last date|deadline|advance tax|when (to|should i|do i|must i) (file|pay)|itr.{0,20}(date|deadline|when)|file.{0,20}(itr|return).{0,20}by when/, 'due_dates'],
  [/^(?!.*\bgift (city|nifty|ifsc)\b).*(\bgifts?\b|\bgifted\b|gift deed|inherit\w*|\bunder (a|the|my|his|her) will\b|\b(father|mother|parent)'?s? will\b|\b(make|write|making|writing) a will\b|inheritance tax|estate tax)/, 'gifts_inheritance'],
];
export function ruleFor(s) { for (const [re, id] of RULE_WORDS) if (re.test(s)) return id; return null; }

/** Which general topic a question is, if any. Only called when the question has no salary figure in it. */
export function topicFor(s) {
  if (ruleFor(s)) return 'rule';
  // a named deduction, asked about in tax words (not "explain standard deduction", not "loan rejected, is that allowed?")
  if (deductionsAsked(s).length && has(/regime|\bclaim|\b(tax|deduction)\b.{0,25}(allowed|available)|(allowed|available).{0,25}\b(tax|regime)|save tax|saves? tax|exempt|kitna|\bkitni\b/, s)) return 'deduction_in_regime';
  if (has(/tax.{0,12}bacha|(save|saving|reduce|lower|cut|shave|minimi[sz]e|bachat|bacha|less|avoid|optimi[sz]e)\w*\b.{0,40}\btax|tax.{0,15}(saving|planning|deductions?|exemptions?)|deductions?.{0,30}(allowed|available|claim)|what (can|should) i (invest|claim)/, s)) return 'save_tax';
  if (has(/\b(old|new)\b.{0,25}\b(or|vs\.?|versus)\b.{0,25}\b(old|new)\b|which (tax )?regime|regime.{0,15}(better|choose|pick|select|opt)|better.{0,15}regime|switch.{0,20}regime/, s)) return 'which_regime';
  if (has(/tax.?free|zero tax|no tax|nil tax|not pay (any )?tax|\b87a\b|rebate/, s)) return 'tax_free';
  if (has(/capital gains?|\bltcg\b|\bstcg\b|(tax|taxed)\b.{0,20}\b(gold|property|land|flat|shares|stocks|mutual funds?)\b/, s) && !has(/\b(sell|sold|selling)\b/, s)) return 'capital_gains';
  if (has(/\bslabs?\b|tax rates?\b|rates? of (income )?tax|income tax rates?/, s)) return 'slabs';
  return null;
}

// a deduction named in the question, as deductions.json's id; the standard deduction is in tax_rates.json
const DEDUCTION_WORDS = [
  [/\bhra\b|house rent allowance/, 'HRA'],
  [/\b80c\b|\bppf\b|\belss\b|\blic\b|life insurance|tuition|school fees|home.?loan principal/, '80C'],
  [/\b80d\b|health insurance|mediclaim|medical insurance/, '80D'],
  [/80ccd\s*\(?1b|own nps|my nps|personal nps|additional nps/, '80CCD1B'],
  [/80ccd\s*\(?2|employer('?s)? nps|corporate nps/, '80CCD2'],
  [/let.?out|rented out/, 'home_loan_interest_letout'],
  [/home.?loan|housing loan/, 'home_loan_interest_sop'],
  [/\blta\b|leave travel/, 'LTA'],
  [/education loan|\b80e\b/, '80E'],
  [/donation|\b80g\b/, '80G'],
  [/savings (account )?interest|\b80tta\b/, '80TTA'],
  [/standard deduction/, 'std'],
];
export function deductionsAsked(s) {
  const ids = [];
  for (const [re, id] of DEDUCTION_WORDS) if (re.test(s) && !ids.includes(id) && !(id === 'home_loan_interest_sop' && ids.includes('home_loan_interest_letout'))) ids.push(id);
  return ids.slice(0, 2);
}
// how each deduction is named to a person, and its old-regime limit said plainly
const PLAIN = {
  HRA: 'HRA', '80C': '80C (PPF, ELSS, EPF, life insurance, home-loan principal, school fees)', '80D': '80D (health insurance)',
  '80CCD1B': 'Your own NPS, 80CCD(1B)', '80CCD2': 'Corporate NPS, 80CCD(2)', home_loan_interest_sop: 'Home-loan interest on the house you live in',
  LTA: 'LTA', '80E': 'Education-loan interest (80E)', '80G': 'Donations (80G)', '80TTA': 'Savings-account interest (80TTA)',
};
function oldLimit(d) {
  if (d.id === 'HRA') return 'exempt up to the least of the HRA you get, 50% of Basic (40% outside the metros), and rent minus 10% of Basic';
  if (Array.isArray(d.limit_old_matrix) && d.limit_old_matrix.length) {
    const ls = d.limit_old_matrix.map((m) => m.limit).filter(Number.isFinite);
    return `up to ${inr(ls[0])} for yourself and family, up to ${inr(Math.max(...ls))} with parents and seniors`;
  }
  if (d.id === 'LTA') return 'actual fares for two journeys in a block of four years';
  return limitText(d.limit_old);
}
function limitText(v) {
  if (typeof v === 'number') return v > 0 ? `up to ${inr(v)}` : null;
  return v ? String(v).replace(/\.$/, '') : null;
}

function npsExample(rates, ctc = 2000000) {
  const a = quickAnswer({ ctc, employerNpsPct: 14 }, rates), b = quickAnswer({ ctc, employerNpsPct: 0 }, rates);
  return a && b && !a.error && !b.error ? { ctc, saved: b.tax.new - a.tax.new } : null;
}

export function answerTopic(id, { rates, deductions, capgains, rules, rule, asked = [], worked = null } = {}) {
  const std = rates.standard_deductions.salary, reb = rates.rebate;
  const calc = link('/?ctc=', 'Open the calculator');
  const lines = [];

  if (id === 'rule') {
    const r = (rules?.rules || []).find((x) => x.id === rule);
    if (!r) return null;
    const hosts = rules._meta?.official_hosts || [];
    const official = (u) => { try { const h = new URL(u).hostname; return u.startsWith('https://') && hosts.some((o) => h === o || h.endsWith(`.${o}`)); } catch { return false; } };
    const src = (r.sources || []).filter((x) => official(x.url));
    // a rule worked out for the figures in the question (gratuity on a Basic) leads with the figure instead
    for (const l of worked || r.answer) lines.push(l);
    const d = (iso) => iso.split('-').reverse().join('.');
    const item = (t) => t.replace(/Table:? Sl\. ?No\. ?/g, 'Table item ');
    // the Act's sections on one line; a judgment, an order, a regulator's page or a bill each on its own
    const acts = src.filter((x) => x.kind === 'statute');
    const short = (t) => t.replace(/ \(Act \d+ of \d+\)/, '').replace(/, as enacted$/, '');
    const titles = [...new Set(acts.map((x) => x.title))];
    if (titles.length) lines.push(`**Source:** ${titles.map((t) => `${short(t)}: ${[...new Set(acts.filter((x) => x.title === t).map((x) => item(x.citation)))].join(', ')}`).join('; ')}.`);
    for (const x of src.filter((y) => y.kind !== 'statute')) {
      lines.push(x.kind === 'judgment' || x.kind === 'tribunal order'
        ? `**Source:** ${x.court}, *${x.title}*, ${x.citation} (${d(x.date)}), para ${x.paras}. It ${x.binding}.`
        : `**Source:** ${x.court}, *${x.title}*${x.kind === 'regulator FAQ' ? ` (updated ${d(x.date)})` : ''}${x.paras && x.paras !== 'page text' ? `, ${item(x.paras)}` : ''}.`);
    }
    // when each source was last read at the official site, so a reader can tell how fresh the rule is
    const read = [...new Set(src.map((x) => x.read_at_source_on).filter(Boolean))].sort();
    if (read.length) lines.push(`_Sources read at the official site on ${read.length === 1 ? d(read[0]) : `${d(read[0])} to ${d(read[read.length - 1])}`}. ${rules._meta?.disclaimer || 'General information, not legal advice.'}_`);
    else lines.push(`_${rules._meta?.disclaimer || 'General information, not legal advice.'}_`);
    const label = (x) => x.kind === 'judgment' ? `Read the judgment (${x.citation})` : x.kind === 'tribunal order' ? 'Read the tribunal order'
      : x.kind === 'statute' ? (titles.length > 1 ? short(x.title) : 'The Act, section by section') : x.kind === 'bill' ? 'The Finance Bill 2026' : x.court === 'US Internal Revenue Service' ? 'The IRS page' : `${x.court.replace('Reserve Bank of India', 'RBI')} FAQ`;
    const seen = new Set(), links = [];
    for (const x of src) if (!seen.has(x.url)) { seen.add(x.url); links.push({ href: x.url, label: label(x), external: true }); }
    return { kind: 'rule', topic: id, rule: r.id, text: lines.join('\n'), links: links.slice(0, 4) };
  }

  if (id === 'deduction_in_regime') {
    const byId = Object.fromEntries((deductions?.deductions || []).map((x) => [x.id, x]));
    for (const k of asked.length ? asked : ['HRA']) {
      if (k === 'std') { lines.push(`**${inr(std.new_regime)} in the new regime, ${inr(std.old_regime)} in the old.** The standard deduction on salary counts in both, with no proof needed.`); continue; }
      const d = byId[k];
      if (!d) continue;
      const lim = oldLimit(d), name = PLAIN[k] || d.name;
      if (k === 'home_loan_interest_letout') {
        lines.push(`**Yes, but it rarely helps a salary in the new regime.** Interest on a let-out house's loan is deductible in both regimes, with no cap, but in the new regime it can only bring that house's rental income down to nil: the loss cannot be set off against your salary, and it cannot be carried forward. In the old regime up to ₹2,00,000 of the loss comes off your other income each year.`);
      } else if (d.new_regime) {
        lines.push(`**Yes, in both regimes.** ${name}: ${limitText(d.limit_new) || lim || 'allowed'}.`);
      } else {
        lines.push(`**No, not in the new regime.** ${name} counts only in the old regime${lim ? `: ${lim}` : ''}.`);
      }
    }
    lines.push('In the new regime only a few things still lower the tax: corporate NPS, the standard deduction, bills reimbursed, an employer-leased car. Ask “how to save tax in the new regime?” for those, or tell me your CTC and what you claim to compare the two regimes.');
    return { kind: 'topic', topic: id, text: lines.join('\n'), links: [calc] };
  }

  if (id === 'save_tax') {
    const nps = npsExample(rates);
    const d = Object.fromEntries((deductions?.deductions || []).map((x) => [x.id, x]));
    lines.push('**In the new regime only a few things lower the tax, but they are worth knowing:**');
    lines.push(`• **Corporate NPS (80CCD(2))**: your employer pays up to 14% of Basic into NPS out of your CTC.${nps ? ` On a ${lakh(nps.ctc)} CTC that is **${inr(nps.saved)} less tax a year**.` : ''} Ask HR to restructure.`);
    lines.push(`• **Standard deduction of ${inr(std.new_regime)}**: automatic for salary.`);
    lines.push('• **Bills reimbursed instead of paid as salary**: official phone and internet, travel on duty, uniform (only what you actually spend).');
    lines.push(`• **A car leased through your employer** out of your CTC: the lease leaves your taxable salary and only a fixed ${inr(CAR_PERQUISITE.small)} a month (${inr(CAR_PERQUISITE.large)} for a bigger engine) is added back.`);
    lines.push(`• **No tax at all up to ${lakh(reb.new_regime.total_income_threshold)} of taxable income** (${lakh(reb.new_regime.total_income_threshold + std.new_regime)} of salary).`);
    const none = ['80C (PPF, ELSS, life insurance, home-loan principal)', '80D health insurance', 'your own NPS (80CCD(1B))', 'HRA', 'LTA', 'home-loan interest on the house you live in'];
    lines.push(`**What does nothing in the new regime:** ${none.join(', ')}.`);
    const c80 = d['80C']?.limit_old, c1b = d['80CCD1B']?.limit_old, hl = d.home_loan_interest_sop?.limit_old;
    if (c80 && c1b && hl) lines.push(`Those count only in the **old regime**: 80C up to ${inr(c80)}, own NPS ${inr(c1b)} more, home-loan interest up to ${inr(hl)}, 80D health insurance, HRA and LTA. The old regime is worth it only if they add up to a lot (see "which regime is better?").`);
    lines.push('Tell me your CTC (for example "my CTC is 20 lakh") and I will price each of these for you.');
    return { kind: 'topic', topic: id, text: lines.join('\n'), links: [calc] };
  }

  if (id === 'which_regime') {
    const rows = ladder(rates, [1000000, 1500000, 2000000, 3000000]);
    lines.push('**The new regime is the default, and for most salaried people it now costs less.** The old regime wins only if your deductions (HRA, 80C, 80D, home-loan interest, your own NPS) are larger than:');
    for (const r of rows) if (r.oldNeeds) lines.push(`• ${lakh(r.ctc)} CTC: more than **${lakh(r.oldNeeds)}** of deductions`);
    lines.push('Worked out for FY 2026-27 with Basic at 50% of CTC; above about ₹30 lakh the line stays near the last figure.');
    const sw = rates.regime_switching?.rules?.no_business_income;
    if (sw) lines.push(`With no business income you can choose again **every year** when you file the return; the deadline to choose the old regime is the return's due date (31 July for most salaried people).`);
    lines.push('Tell me your CTC, and your rent or home loan if you have one, and I will compare the two for you.');
    return { kind: 'topic', topic: id, text: lines.join('\n'), links: [calc] };
  }

  if (id === 'tax_free') {
    const t = reb.new_regime.total_income_threshold;
    lines.push(`**Yes, in the new regime: no tax if your taxable income is up to ${lakh(t)}.** The 87A rebate (up to ${inr(reb.new_regime.max_rebate)}) cancels it.`);
    lines.push(`For a salary that means up to **${lakh(t + std.new_regime)}**, after the ${inr(std.new_regime)} standard deduction.`);
    if (reb.marginal_relief_new_regime) lines.push(`Just above ${lakh(t)}, marginal relief applies: the tax cannot be more than the income above ${lakh(t)}.`);
    lines.push('Two catches: it is for residents only, and it does not cover tax at special rates, such as on share gains (20% short term, 12.5% long term).');
    lines.push(`In the old regime the rebate stops at ${lakh(reb.old_regime.total_income_threshold)} of taxable income.`);
    lines.push('Tell me your CTC and I will show your exact tax.');
    return { kind: 'topic', topic: id, text: lines.join('\n'), links: [calc] };
  }

  if (id === 'slabs') {
    const band = (b) => `${b.to == null ? `above ${lakh(b.from - 1)}` : b.from <= 1 ? `up to ${lakh(b.to)}` : `${lakh(b.from - 1)} to ${lakh(b.to)}`}: **${b.rate ? pct(b.rate) : 'nil'}**`;
    lines.push('**New regime (FY 2026-27), same for every age:**');
    lines.push(rates.slabs.new_regime.bands.map(band).join(' · '));
    lines.push('**Old regime, below 60:**');
    lines.push(rates.slabs.old_regime.below_60.map(band).join(' · '));
    const sc = rates.surcharge.new_regime.map((s) => `${pct(s.rate)} above ${lakh(s.income_above)}`).join(', ');
    lines.push(`Then a ${pct(rates.cess.rate)} cess on the tax, and a surcharge on high incomes (new regime: ${sc}).`);
    lines.push(`Salary also gets a standard deduction of ${inr(std.new_regime)} (new) or ${inr(std.old_regime)} (old), and in the new regime there is no tax up to ${lakh(reb.new_regime.total_income_threshold)} of taxable income.`);
    return { kind: 'topic', topic: id, text: lines.join('\n'), links: [calc] };
  }

  if (id === 'capital_gains') {
    const a = capgains?.assets || {};
    const yrs = (m) => (m % 12 ? `${m} months` : `${m / 12} year${m === 12 ? '' : 's'}`);
    if (a.equity) lines.push(`• **Shares and equity funds**: long term after ${yrs(a.equity.long_term_after_months)}. Short term ${pct(a.equity.stcg_rate)}; long term ${pct(a.equity.ltcg_rate)} on gains above ${inr(a.equity.ltcg_exemption)} a year.`);
    if (a.property) lines.push(`• **Land or building**: long term after ${yrs(a.property.long_term_after_months)}, ${pct(a.property.ltcg_rate)} without indexation (for one bought before 23 July 2024 you may instead pay 20% with indexation). Short term: at your slab rate.`);
    if (a.other) lines.push(`• **Gold and other assets**: long term after ${yrs(a.other.long_term_after_months)}, ${pct(a.other.ltcg_rate)}; short term at your slab rate.`);
    lines.unshift('**Capital gains tax (FY 2026-27):**');
    lines.push(`Cess of ${pct(rates.cess.rate)} on top. Tell me what you sold, when you bought it and for how much, or use the calculator.`);
    return { kind: 'topic', topic: id, text: lines.join('\n'), links: [link('/calculators/capital-gains', 'Capital gains calculator')] };
  }
  return null;
}

/**
 * Ask: what the conversation carries to the next question, after each answer (or a recalculation in "Your
 * numbers"). Figures only, kept in the page, sent back with the next question and cleaned by the server
 * (cleanContext in ask-engine.js). Pure, and small enough to load with the chat.
 *
 *   salary answer      the salary and what was said with it (bonus, rent, NPS, 80C, home-loan interest, 80D)
 *   topic answer       the topic, and a rule with its own figures (gratuity: Basic and years)
 *   a calculation      the last one (EMI, SIP, gain, taxable income, business, let-out house), for "and at 9%?"
 */
const LAST = ['tool', 'gains', 'taxable', 'business', 'houseprop', 'hra'];

export function nextContext(prev, i) {
  if (!i || typeof i !== 'object') return prev || null;
  let c = prev ? { ...prev } : null;
  if (i.intent === 'salary' && i.ctc) {
    c = { ctc: i.ctc, bonus: i.bonus, bonus_on_top: i.bonus_on_top, employer_nps_pct: i.employer_nps_pct, rent_monthly: i.rent_monthly, c80: i.c80, home_interest: i.home_interest, health: i.health };
    for (const k of Object.keys(c)) if (c[k] == null) delete c[k];
  }
  if (i.intent === 'topic') {
    c = { ...(c || {}), topic: i.topic };
    if (i.rule) { c.rule = i.rule; if (i.rule === 'gratuity') c.gratuity = { ...(i.figures || {}) }; } else { delete c.rule; delete c.gratuity; }
    delete c.last;
  }
  if (LAST.includes(i.intent)) {
    const { follow, via, ...rest } = i;
    c = { ...(c || {}), last: rest };
    delete c.rule; delete c.gratuity;
  }
  return c;
}

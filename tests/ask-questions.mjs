// Questions people actually ask (worded the way they post them), with what each must be read as.
// Used by tests/ask.test.mjs (the rules reader) and tools/ask-eval.mjs (the models, live).
// expect: intent, and the figures that must be read exactly; focus where it changes the answer.
export const QUESTIONS = [
  // in-hand from a CTC
  { q: '25 LPA, how much in hand?', expect: { intent: 'salary', ctc: 2500000, focus: 'inhand' } },
  { q: 'What is the in-hand salary for 18 lakh CTC?', expect: { intent: 'salary', ctc: 1800000, focus: 'inhand' } },
  { q: 'My CTC is ₹12,00,000. What will be credited every month?', expect: { intent: 'salary', ctc: 1200000, focus: 'inhand' } },
  { q: 'got an offer of 32L, monthly take home?', expect: { intent: 'salary', ctc: 3200000, focus: 'inhand' } },
  { q: '1.2 crore package in hand per month', expect: { intent: 'salary', ctc: 12000000, focus: 'inhand' } },
  { q: 'Salary 9.5 lakh per annum take home', expect: { intent: 'salary', ctc: 950000, focus: 'inhand' } },
  { q: 'ctc 2500000 in hand', expect: { intent: 'salary', ctc: 2500000, focus: 'inhand' } },
  { q: '15 lpa me kitna haath me aayega?', expect: { intent: 'salary', ctc: 1500000 } },
  // tax
  { q: 'How much income tax on 40 lakh salary?', expect: { intent: 'salary', ctc: 4000000, focus: 'tax' } },
  { q: 'tax on 75L ctc new regime', expect: { intent: 'salary', ctc: 7500000, focus: 'tax' } },
  { q: 'Is 13 lakh salary tax free in new regime?', expect: { intent: 'salary', ctc: 1300000 } },
  // regime
  { q: 'Old or new regime for 22 lakh?', expect: { intent: 'salary', ctc: 2200000, focus: 'regime' } },
  { q: 'Which regime is better at 30 LPA?', expect: { intent: 'salary', ctc: 3000000, focus: 'regime' } },
  // lowering the tax, surcharge
  { q: 'Bonus pushed my salary to ₹53L — hit by the 10% surcharge under the New Regime. Any options left?', expect: { intent: 'salary', ctc: 5300000, focus: 'lower' } },
  { q: 'How can I reduce tax on 45 lakh salary in new regime?', expect: { intent: 'salary', ctc: 4500000, focus: 'lower' } },
  { q: 'I earn 60L, how do I save tax?', expect: { intent: 'salary', ctc: 6000000, focus: 'lower' } },
  { q: 'Does surcharge apply on 52 lakh?', expect: { intent: 'salary', ctc: 5200000, focus: 'surcharge' } },
  { q: '51 lakh salary marginal relief', expect: { intent: 'salary', ctc: 5100000, focus: 'relief' } },
  { q: 'my ctc is 28 lakh and employer offers 14% nps, how much tax do I save?', expect: { intent: 'salary', ctc: 2800000, employer_nps_pct: 14 } },
  // bonus
  { q: '20 lakh CTC plus 3 lakh bonus on top, in hand?', expect: { intent: 'salary', ctc: 2000000, bonus: 300000, bonus_on_top: true } },
  { q: 'CTC 35L including 5L variable, monthly in hand?', expect: { intent: 'salary', ctc: 3500000, bonus: 500000, bonus_on_top: false } },
  // hike
  { q: 'I make 18 lakh, what does a 15% hike mean in hand?', expect: { intent: 'salary', ctc: 1800000, hike_pct: 15, focus: 'hike' } },
  { q: '24L ctc 10% increment how much more per month', expect: { intent: 'salary', ctc: 2400000, hike_pct: 10, focus: 'hike' } },
  // monthly salary given
  { q: 'my monthly salary is 1.5 lakh, how much tax?', expect: { intent: 'salary', ctc: 1800000 } },
  // the CTC to ask for
  { q: 'I want 2 lakh per month in hand, what CTC should I ask for?', expect: { intent: 'ctc_for_inhand', monthly: 200000 } },
  { q: 'How much CTC for 1,20,000 take home a month?', expect: { intent: 'ctc_for_inhand', monthly: 120000 } },
  { q: 'need 80k in hand monthly, how much ctc to negotiate', expect: { intent: 'ctc_for_inhand', monthly: 80000 } },
  // terms
  { q: 'What is marginal relief?', expect: { intent: 'define', term: 'Marginal Relief' } },
  { q: 'what is 80CCD(2)', expect: { intent: 'define', term: 'Section 80CCD(2)' } },
  { q: 'Explain standard deduction', expect: { intent: 'define', term: 'Standard Deduction' } },
  { q: 'What does surcharge mean?', expect: { intent: 'define', term: 'Surcharge' } },
  { q: 'HRA meaning', expect: { intent: 'define', term: 'HRA' } },
  // tools
  { q: 'EMI on 50 lakh home loan for 20 years', expect: { intent: 'tool', tool: ['emi', 'home'] } },
  { q: 'What will a 10k SIP become in 15 years?', expect: { intent: 'tool', tool: 'sip' } },
  { q: 'Should I buy an electric car or petrol?', expect: { intent: 'tool', tool: 'car' } },
  { q: 'tax on selling shares after 2 years', expect: { intent: 'tool', tool: 'capital-gains' } },
  { q: 'Will my savings last after I retire?', expect: { intent: 'tool', tool: 'retirement' } },
  { q: 'I have 5 lakh lying in savings account, what should I do', expect: { intent: 'tool', tool: 'idle-money' } },
  { q: 'stamp duty on a flat in Pune', expect: { intent: 'tool', tool: 'home' } },
  // outside what it answers
  { q: 'Which mutual fund should I buy?', expect: { intent: 'refuse', why: 'pick' } },
  { q: 'hello', expect: { intent: 'other' } },
  { q: 'How do I file ITR-2 online?', expect: { intent: 'other' } },
];

/** Does a reading match what the question must be read as? Returns the fields that differ. */
export function mismatches(got, expect) {
  const bad = [];
  if (!got || !(Array.isArray(expect.intent) ? expect.intent.includes(got.intent) : got.intent === expect.intent)) return ['intent'];
  for (const [k, v] of Object.entries(expect)) {
    if (k === 'intent') continue;
    const g = got[k];
    const ok = Array.isArray(v) ? v.includes(g) : typeof v === 'number' ? Math.abs((+g || 0) - v) < 1 : g === v;
    if (!ok) bad.push(k);
  }
  return bad;
}

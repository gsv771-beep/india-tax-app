// A second held-out set, written after the first eval and before the fixes it led to, so the score
// after those fixes is still on questions nothing was tuned on. Do not tune on these either.
export const UNSEEN2 = [
  { q: 'monthly in hand for 21 lpa?', expect: { intent: 'salary', ctc: 2100000, focus: 'inhand' } },
  { q: 'Package 8.4L — salary per month after tax?', expect: { intent: 'salary', ctc: 840000 } },
  { q: 'how much tax do I pay if I earn 65 lakhs a year', expect: { intent: 'salary', ctc: 6500000, focus: 'tax' } },
  { q: '3.5 crore ctc take home', expect: { intent: 'salary', ctc: 35000000, focus: 'inhand' } },
  { q: 'new vs old regime for someone on 26 lakh with home loan', expect: { intent: 'salary', ctc: 2600000, focus: 'regime' } },
  { q: 'Crossing 1 crore salary next year, how bad is the surcharge?', expect: { intent: 'salary', ctc: 10000000, focus: 'surcharge' } },
  { q: 'how to reduce tax at 38 LPA, company offers NPS', expect: { intent: 'salary', ctc: 3800000, focus: 'lower' } },
  { q: 'my salary is 2.2 lakh per month, what is my ctc roughly and tax', expect: { intent: 'salary', ctc: 2640000 } },
  { q: '30% hike on 12 lakh in hand difference', expect: { intent: 'salary', ctc: 1200000, hike_pct: 30, focus: 'hike' } },
  { q: 'I need 1 lakh salary in hand every month. what ctc?', expect: { intent: 'ctc_for_inhand', monthly: 100000 } },
  { q: 'expected CTC to get 2.5L monthly take home', expect: { intent: 'ctc_for_inhand', monthly: 250000 } },
  { q: 'what is gratuity', expect: { intent: 'define' } },
  { q: 'Meaning of TDS?', expect: { intent: 'define' } },
  { q: 'what is section 80D', expect: { intent: 'define' } },
  { q: 'emi for 75 lakh home loan 8.5% 25 years', expect: { intent: 'tool', tool: ['emi', 'home'] } },
  { q: 'how much will 25000 per month SIP give in 10 years', expect: { intent: 'tool', tool: 'sip' } },
  { q: 'EV vs diesel SUV running cost', expect: { intent: 'tool', tool: 'car' } },
  { q: 'tax on selling my flat after 5 years', expect: { intent: 'tool', tool: 'capital-gains' } },
  { q: 'Should I buy Tata Motors shares?', expect: { intent: 'other' } },
  { q: 'can you help me file my return', expect: { intent: 'other' } },
];

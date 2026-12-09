/**
 * Conversations: questions asked one after another, the way people use Ask. Written before the fact-sheet
 * rebuild (Dec 2026), with each turn's check decided before anything was run, so the baseline is honest.
 *
 * Each turn: [question, checks]. checks.has: every pattern must appear in the answer (text, notes and table
 * together); checks.not: none may. The checks are on the answer, not on how it was reached, so the same set
 * scores the old reader and the new one alike.
 *
 * Baseline, rules only, before the rebuild (7 Dec 2026): 58/81 turns right, 15/32 conversations right all the way
 * through. Run: node tools/ask-convos-eval.mjs
 */
export const BASELINE = { date: '2026-12-08', turns: '58/81', conversations: '15/32' };
export const CONVOS = [
  // ---------------------------------------------------------------- salary, HRA and the regime
  ['HRA then the regime, on the same figures (the reported failure)', [
    ['Paying 70k rent with CTC of 65 lakh how much is HRA', { has: [/HRA exemption: ₹5,15,000/] }],
    ['With this CTC and above HRA is old scheme better or new scheme', { has: [/₹65 lakh/, /(new|old) regime is (still |now )?cheaper/], not: [/₹10 lakh CTC: more than/] }],
  ]],
  ['salary, then rent, then 80C', [
    ['25 LPA, how much in hand?', { has: [/₹1,68,983/] }],
    ['I pay 30k rent, does old regime help?', { has: [/₹25 lakh/, /rent/i, /regime/] }],
    ['and with 1.5 lakh in PPF?', { has: [/₹25 lakh/, /80C|PPF/] }],
  ]],
  ['CTC said alone, then questions about it', [
    ['My CTC is 40 lakh', { has: [/₹40 lakh/] }],
    ['how much tax will I pay', { has: [/₹40 lakh/, /tax/i] }],
    ['what if I get a 15% hike', { has: [/15% hike/] }],
  ]],
  ['regime, then a home loan, then rent', [
    ['18 lakh CTC, which regime?', { has: [/₹18 lakh/] }],
    ['I also have home loan interest of 2 lakh', { has: [/₹18 lakh/, /home-loan interest/] }],
    ['and I pay rent of 20k a month', { has: [/₹18 lakh/, /rent/i] }],
  ]],
  ['HRA built up over three turns', [
    ['My basic is 50k a month and rent 20k, how much HRA can I claim?', { has: [/HRA exemption/] }],
    ['I live in Delhi', { has: [/50% of Basic|Delhi/] }],
    ['my CTC is 14 lakh', { has: [/₹14 lakh/, /regime/] }],
  ]],
  ['a regime answer, then another CTC, then the old regime', [
    ['Old or new regime at 18 lakh?', { has: [/₹18 lakh/] }],
    ['Show me for 25 lakh', { has: [/₹25 lakh/] }],
    ['what is the tax in the old regime', { has: [/₹25 lakh/, /old/] }],
  ]],
  ['marginal relief, then a nearby CTC, then the old regime', [
    ['Will I get marginal relief at 53 lakh CTC?', { has: [/\bNo\b/] }],
    ['what about 51 lakh', { has: [/marginal relief applies/] }],
    ['and in the old regime?', { has: [/old regime/i, /₹51 lakh/] }],
  ]],
  ['how to save tax, then the CTC', [
    ['How to save tax in new regime?', { has: [/NPS/] }],
    ['my CTC is 30 lakh', { has: [/₹30 lakh/, /NPS|lower/i] }],
  ]],
  ['take-home wanted, then another figure', [
    ['I want 2 lakh in hand per month, what CTC?', { has: [/CTC of about/] }],
    ['what about 2.5 lakh', { has: [/₹2,50,000 a month/, /CTC of about/] }],
  ]],
  ['salary a month, then the tax', [
    ['I earn 1.5 lakh per month', { has: [/₹18 lakh|₹1\.5 lakh a month/] }],
    ['How much tax?', { has: [/₹1,50,800/] }],
  ]],
  ['surcharge, then lowering it', [
    ['CTC 60 lakh', { has: [/₹60 lakh/] }],
    ['is there surcharge?', { has: [/surcharge/i, /₹60 lakh/] }],
    ['how to reduce it', { has: [/₹60 lakh/, /NPS|lower/i] }],
  ]],
  ['HRA in Mumbai, then the CTC, then 80C', [
    ['rent 50k in Mumbai, basic 1 lakh per month, HRA?', { has: [/HRA exemption/] }],
    ['CTC is 30 lakh', { has: [/₹30 lakh/, /(old|new) regime/] }],
    ['add 80C of 1.5 lakh', { has: [/80C/, /regime/] }],
  ]],
  ['CTC for a take-home, then the old regime', [
    ['How much CTC for 1 lakh in hand?', { has: [/CTC of about/] }],
    ['in old regime?', { has: [/old regime/i] }],
  ]],
  // ---------------------------------------------------------------- loans and homes
  ['EMI changed one figure at a time, then affordability', [
    ['EMI on 50 lakh home loan for 20 years', { has: [/₹41,822/] }],
    ['and at 9%?', { has: [/₹44,986/] }],
    ['what if tenure is 25 years', { has: [/25 years/, /9%/] }],
    ['can I afford it on 1.5 lakh salary per month', { has: [/% of ₹1\.5 lakh/] }],
  ]],
  ['a flat, then the take-home, then a down payment', [
    ['Should I buy a 1.2 crore flat?', { has: [/EMI|fill in/i] }],
    ['my take home is 2 lakh a month', { has: [/EMI about/, /% of ₹2 lakh/] }],
    ['with 40 lakh down payment', { has: [/₹80 lakh loan|₹40 lakh/] }],
  ]],
  ['a car, then a cheaper one', [
    ['Car of 15 lakh on 80k salary per month?', { has: [/a month all in/] }],
    ['what if I take a 10 lakh car', { has: [/₹10 lakh/] }],
  ]],
  ['a let-out house, then its rent, then the regime', [
    ['I pay 6 lakh home loan interest on a let-out flat and my salary is 30 lakh, tax?', { has: [/interest saves/] }],
    ['rent I get is 25k a month', { has: [/₹65,520|wiping out/] }],
    ['so which regime should I choose?', { has: [/(old|new) regime/, /₹30 lakh/], not: [/₹10 lakh CTC: more than/] }],
  ]],
  // ---------------------------------------------------------------- investments
  ['SIP, then the return, then the years', [
    ['SIP of 10k for 15 years', { has: [/₹10,000 a month for 15 years/] }],
    ['at 10% return?', { has: [/10%/, /15 years/] }],
    ['and for 20 years', { has: [/20 years/, /10%/] }],
  ]],
  ['retirement, then spending, then a bigger corpus', [
    ['Can I retire with 3 crore at 45?', { has: [/expenses|spend/i] }],
    ['my expenses are 1.2 lakh a month', { has: [/years/, /₹1,20,000/] }],
    ['what if I have 4 crore', { has: [/₹4 crore/, /₹1,20,000/] }],
  ]],
  ['a goal, then more time', [
    ['I need 50 lakh for my child education in 12 years', { has: [/for 12 years/] }],
    ['what if 15 years', { has: [/15 years/, /₹50 lakh/] }],
  ]],
  ['idle money, then a smaller sum', [
    ['2 crore lying in savings account', { has: [/Savings account/] }],
    ['what about 50 lakh', { has: [/₹50 lakh/, /Savings account/] }],
  ]],
  // ---------------------------------------------------------------- gains, income, gratuity
  ['a gain, then the salary, then short term', [
    ['I made 3 lakh LTCG on shares', { has: [/tax/i] }],
    ['my salary is 12 lakh', { has: [/₹12 lakh/, /gain/i] }],
    ['what if it was short term', { has: [/short term/] }],
  ]],
  ['a doctor, then smaller receipts', [
    ['Doctor with 60 lakh receipts, all digital', { has: [/half of ₹60,00,000/] }],
    ['what if 40 lakh', { has: [/₹40,00,000/] }],
  ]],
  ['a taxable income, then the old regime', [
    ['Taxable income 13 lakh, tax?', { has: [/taxable income of ₹13,00,000/] }],
    ['and old regime?', { has: [/old/, /₹13,00,000/] }],
  ]],
  ['gratuity, built up', [
    ['gratuity for 8 years', { has: [/× 4\.62/] }],
    ['basic 1 lakh', { has: [/₹4,61,538/] }],
    ['and 12 years', { has: [/12 years/] }],
  ]],
  // ---------------------------------------------------------------- Hinglish
  ['Hinglish salary, then the old regime, then rent', [
    ['bhai 20 lakh ka package hai', { has: [/₹20 lakh/] }],
    ['old regime mein kitna tax lagega', { has: [/₹20 lakh/, /old/] }],
    ['aur agar rent 25k hai toh', { has: [/₹20 lakh/, /rent/i] }],
  ]],
  ['salary, then "kitna tax"', [
    ['salary 15 lpa', { has: [/₹15 lakh/] }],
    ['kitna tax lagega', { has: [/₹15 lakh/, /tax/i] }],
  ]],
  // ---------------------------------------------------------------- moving on: nothing carried that should not be
  ['an EMI, then a salary question', [
    ['EMI on 30 lakh for 15 years', { has: [/EMI/] }],
    ['25 LPA in hand?', { has: [/₹25 lakh CTC/], not: [/EMI about/] }],
  ]],
  ['HRA, then a definition', [
    ['HRA with rent 40k and basic 12 lakh', { has: [/HRA exemption/] }],
    ['what is 80C', { has: [/80C/], not: [/HRA exemption/] }],
  ]],
  ['a regime, then crypto', [
    ['30 LPA which regime', { has: [/₹30 lakh/] }],
    ['How is crypto taxed?', { has: [/30%/], not: [/₹30 lakh CTC/] }],
  ]],
  ['a SIP, then a take-home', [
    ['SIP 5000 for 10 years', { has: [/₹5,000/] }],
    ['my CTC is 18 lakh, take home?', { has: [/₹18 lakh CTC/], not: [/SIP/] }],
  ]],
  ['a let-out house, then a definition', [
    ['Let-out house interest 3 lakh, salary 20 lakh', { has: [/interest saves/] }],
    ['What is marginal relief?', { has: [/[Mm]arginal [Rr]elief/], not: [/house's loss/] }],
  ]],
];

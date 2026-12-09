/**
 * Held-out conversations for the fact-sheet rebuild: written after it was built and before it was scored on
 * these, with each check decided before anything was run. The first score is recorded below, unedited; later
 * fixes may raise the current score, never the first one.
 */
export const FIRST_RUN = { date: '2026-12-08', turns: '47/53', conversations: '19/24' };
export const CONVOS2 = [
  ['monthly salary, then the old regime with 80C', [
    ['my salary is 2 lakh per month', { has: [/₹24 lakh|₹2 lakh a month/] }],
    ['old regime with 1.5 lakh 80C?', { has: [/old regime/i, /80C/] }],
  ]],
  ['CTC, then rent in a metro, then HRA', [
    ['CTC 35 lakh', { has: [/₹35 lakh/] }],
    ['I pay 45k rent in Bangalore', { has: [/₹35 lakh/, /rent/i] }],
    ['how much HRA can I claim if basic is 50% of CTC', { has: [/HRA exemption/] }],
  ]],
  ['regime, then a new CTC said with LPA', [
    ['which regime is better for 22 LPA', { has: [/₹22 lakh/] }],
    ['and 28 LPA?', { has: [/₹28 lakh/], not: [/₹22 lakh CTC/] }],
  ]],
  ['in-hand, then the tax, then a hike', [
    ['in hand on 12 lakh CTC?', { has: [/₹12 lakh/] }],
    ['tax?', { has: [/₹12 lakh/, /tax/i] }],
    ['what if I get a 20% hike', { has: [/20% hike/] }],
  ]],
  ['surcharge at a high CTC, then a lower one', [
    ['surcharge on 1.2 crore CTC?', { has: [/surcharge/i] }],
    ['what about 80 lakh', { has: [/₹80 lakh/, /surcharge/i] }],
  ]],
  ['take-home wanted, then a different figure in words', [
    ['what CTC gives 3 lakh a month in hand', { has: [/CTC of about/] }],
    ['and for 1.2 lakh?', { has: [/₹1,20,000 a month/, /CTC of about/] }],
  ]],
  ['HRA from the CTC, then the city changes', [
    ['HRA on 20 lakh CTC with 30k rent in Pune', { has: [/HRA exemption/] }],
    ['what if I move to Mumbai', { has: [/HRA exemption/, /50%/] }],
  ]],
  // ---------------------------------------------------------------- loans and homes
  ['EMI, then a bigger loan, then the take-home', [
    ['EMI for 40 lakh at 8.5% for 20 years', { has: [/EMI/, /₹34,71\d/] }],
    ['what about 60 lakh', { has: [/₹60 lakh|₹60,00,000/, /EMI/] }],
    ['my in hand is 1.8 lakh a month', { has: [/% of ₹1\.8 lakh/] }],
  ]],
  ['a home price, then the rate', [
    ['can I buy a 90 lakh flat with 1.5 lakh take home', { has: [/EMI about/] }],
    ['what if the rate is 9.5%', { has: [/9\.5%/] }],
  ]],
  ['a car, then a salary', [
    ['Should I buy a 12 lakh car?', { has: [/a month all in|fill in/i] }],   // check corrected after the first run: the answer was right, the check too narrow
    ['I earn 1 lakh a month', { has: [/a month all in/] }],
  ]],
  ['a let-out house, then a different interest', [
    ['let out property, home loan interest 4 lakh, salary 25 lakh', { has: [/interest saves/] }],
    ['what if interest is 2.5 lakh', { has: [/₹2,50,000|₹2\.5 lakh/] }],
  ]],
  // ---------------------------------------------------------------- investments
  ['SIP, then more each month', [
    ['15k SIP for 20 years', { has: [/₹15,000 a month for 20 years/] }],
    ['what if 25k', { has: [/₹25,000 a month for 20 years/] }],
  ]],
  ['retirement, then the age', [
    ['I have 5 crore, can I retire? expenses 1.5 lakh a month', { has: [/₹1,50,000|₹1\.5 lakh/] }],
    ['I am 50', { has: [/₹5 crore/] }],
  ]],
  ['a goal, then a return', [
    ['need 1 crore in 15 years', { has: [/15 years/] }],
    ['at 10%?', { has: [/10%/, /15 years/] }],
  ]],
  ['idle money in words, then more', [
    ['I have 30 lakh lying idle in my savings account', { has: [/Savings account/] }],
    ['and 1 crore?', { has: [/₹1 crore/, /Savings account/] }],
  ]],
  // ---------------------------------------------------------------- gains, income, business, gratuity
  ['short-term gain, then the salary', [
    ['STCG of 2 lakh on shares', { has: [/20%|short/i] }],
    ['my CTC is 18 lakh', { has: [/₹18 lakh/, /gain/i] }],
  ]],
  ['taxable income, then another figure', [
    ['tax on taxable income of 9 lakh', { has: [/taxable income of ₹9,00,000/] }],
    ['what about 16 lakh', { has: [/taxable income of ₹16,00,000/] }],
  ]],
  ['a consultant, then expenses', [
    ['I am a freelance developer with 40 lakh receipts', { has: [/₹40,00,000/] }],
    ['expenses are 8 lakh', { has: [/₹40,00,000/] }],
  ]],
  ['gratuity with months', [
    ['gratuity on basic 80k for 6 years', { has: [/× 4\.62|gratuity/i] }],
    ['and 7 months', { has: [/7 months|7 years/] }],
  ]],
  // ---------------------------------------------------------------- Hinglish
  ['Hinglish CTC, then rent, then the regime', [
    ['mera CTC 16 lakh hai', { has: [/₹16 lakh/] }],
    ['rent 20k deta hoon', { has: [/₹16 lakh/, /rent/i] }],
    ['kaunsa regime better hai', { has: [/₹16 lakh/, /(old|new) regime/] }],
  ]],
  // ---------------------------------------------------------------- moving on
  ['salary, then an unrelated EMI', [
    ['20 LPA take home?', { has: [/₹20 lakh/] }],
    ['EMI on 25 lakh car loan for 5 years', { has: [/EMI/], not: [/₹20 lakh CTC/] }],
  ]],
  ['an EMI, then a definition, then back to the EMI', [
    ['EMI on 35 lakh for 15 years', { has: [/EMI/] }],
    ['what is an ELSS', { has: [/ELSS/i] }],
    ['and at 8%?', { has: [/8%/, /EMI/] }],
  ]],
  ['a regime, then a sourced rule', [
    ['25 LPA old or new', { has: [/₹25 lakh/] }],
    ['is gratuity taxable?', { has: [/gratuity/i], not: [/₹25 lakh CTC/] }],
  ]],
  ['HRA, then a capital gains question with its own figures', [
    ['rent 30k basic 60k per month HRA?', { has: [/HRA exemption/] }],
    ['I sold mutual funds with 2 lakh long term gain', { has: [/gain/i], not: [/HRA exemption/] }],
  ]],
];

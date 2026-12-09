/**
 * TaxCompass benchmark: 50 Indian tax and money questions, each with an answer key worked out from the rules
 * (benchmark/key.mjs, independent of the site's engine) or quoted from the law the site's data cites.
 *
 * Each: { id, area, q, key (what a right answer says), figure (the number that must appear, for the figure
 * questions), how (how the key was worked out), type }.
 *   type 'figure'  one right number; scored right if the answer's final figure is within ₹10 of it (₹100 for
 *                  six-figure-plus taxes; 0.5% for EMIs and SIPs), and wrong otherwise
 *   type 'rule'    a yes / no or a rule; right if the answer says the key's point, wrong if it says the opposite
 * Every question states the facts it needs, so a reader who follows the law gets one answer.
 */
import { tax, emi, sipFv, sipNeed, gratuity, reliefEnds } from './key.mjs';

const L = 1e5;
const inr = (n) => '₹' + Math.round(n).toLocaleString('en-IN');
const lakh = (n) => `₹${+(n / L).toFixed(2)} lakh`;

// CTC questions: Basic 50% of CTC, employer PF 12% of Basic inside the CTC, HRA 50% of Basic, PT ₹2,400
function ctc(c) {
  const basic = c * 0.5, erPf = basic * 0.12, gross = c - erPf;
  return { basic, erPf, gross, eePf: basic * 0.12, hra: basic * 0.5, pt: 2400 };
}
const inHandNew = (c) => { const s = ctc(c); const t = tax(s.gross - 75000); return { tax: t, month: (s.gross - s.eePf - s.pt - t) / 12 }; };
// the CTC whose new-regime in-hand is the target a month (searched in ₹1,000 steps)
function ctcFor(month) { let c = 10 * L; while (inHandNew(c).month < month) c += 1000; return c; }

// Q18: CTC 18 lakh, Mumbai rent 25k, PPF 1.5L
const s18 = ctc(18 * L);
const hra18 = Math.min(s18.hra, 0.5 * s18.basic, 25000 * 12 - 0.1 * s18.basic);
const old18 = tax(s18.gross - 50000 - s18.pt - hra18 - Math.min(150000, s18.eePf + 150000), 'old');
const new18 = tax(s18.gross - 75000);
// Q20: let-out house, gross salary 25 lakh, rent 25k a month, interest 6 lakh
const hp20 = 25000 * 12 * 0.7 - 6 * L;   // −3.9 lakh
const old20 = tax(25 * L - 50000 - Math.min(2 * L, -hp20), 'old'), new20 = tax(25 * L - 75000);
// Q31: 44AD turnover 2.5 crore, all digital: 6%
const biz31 = 2.5e7 * 0.06;
const c25 = inHandNew(25 * L), need150 = ctcFor(150000);

export const QUESTIONS = [
  // ---------------------------------------------------------------- A. slabs and the rebate
  { area: 'Slabs and rebate', q: 'My gross salary is ₹12,75,000 for FY 2026-27. I have no other income and choose the new regime. How much income tax do I pay?', figure: 0, how: 'taxable ₹12,00,000 after the ₹75,000 standard deduction; slab tax ₹60,000 is fully rebated (s.156, up to ₹12 lakh)' },
  { area: 'Slabs and rebate', q: 'My gross salary is ₹13,00,000 for FY 2026-27, new regime, no other income. What is my income tax including cess?', figure: tax(13 * L - 75000), how: 'taxable ₹12,25,000; slab tax ₹63,750 is cut by marginal relief to ₹25,000 (the income above ₹12 lakh), plus 4% cess' },
  { area: 'Slabs and rebate', q: 'Gross salary ₹18 lakh in FY 2026-27, new regime, no deductions or other income. Total income tax including cess?', figure: tax(18 * L - 75000), how: 'taxable ₹17,25,000; slabs ₹1,45,000; cess 4%' },
  { area: 'Slabs and rebate', q: 'Gross salary ₹25 lakh in FY 2026-27, new regime, nothing else. How much income tax including cess?', figure: tax(25 * L - 75000), how: 'taxable ₹24,25,000; slabs ₹3,07,500; cess 4%' },
  { area: 'Slabs and rebate', q: 'Gross salary ₹40 lakh, FY 2026-27, new regime, no other income. Income tax including cess?', figure: tax(40 * L - 75000), how: 'taxable ₹39,25,000; slabs ₹7,57,500; cess 4%' },
  { area: 'Slabs and rebate', q: 'I am a freelancer with taxable income of exactly ₹12,10,000 in FY 2026-27 (no salary), new regime. What tax do I pay?', figure: tax(12.1 * L), how: 'no standard deduction; slab tax ₹61,500 cut by marginal relief to ₹10,000; plus cess' },
  { area: 'Slabs and rebate', q: 'Old regime, FY 2026-27: gross salary ₹12 lakh, I claim ₹1.5 lakh under 80C and ₹25,000 under 80D, nothing else. Tax including cess?', figure: tax(12 * L - 50000 - 150000 - 25000, 'old'), how: 'taxable ₹9,75,000 (standard deduction ₹50,000 in the old regime); slabs ₹1,07,500; cess' },
  { area: 'Slabs and rebate', q: 'Old regime, FY 2026-27: gross salary ₹7 lakh and ₹1.5 lakh in 80C. Do I pay any income tax?', figure: 0, how: 'taxable ₹5,00,000; slab tax ₹12,500 fully rebated (old-regime rebate up to ₹5 lakh)' },
  // ---------------------------------------------------------------- B. surcharge and marginal relief
  { area: 'Surcharge', q: 'My taxable income is ₹50,50,000 in FY 2026-27 under the new regime (all salary/slab income). What is my total tax including surcharge and cess?', figure: tax(50.5 * L), how: 'slabs ₹10,95,000 + 10% surcharge ₹1,09,500, cut by marginal relief to ₹11,30,000 (tax at ₹50 lakh + the ₹50,000 above it); cess' },
  { area: 'Surcharge', q: 'Taxable income ₹55 lakh, new regime, FY 2026-27, all slab income. Total tax including surcharge and cess?', figure: tax(55 * L), how: 'slabs ₹12,30,000 + 10% surcharge; no marginal relief at ₹55 lakh; cess' },
  { area: 'Surcharge', q: 'In the new regime for FY 2026-27, up to what taxable income does marginal relief on the 10% surcharge apply?', figure: reliefEnds(), tol: 2000, how: 'where 1.1 × tax(x) = tax(₹50 lakh) + (x − ₹50 lakh): about ₹51.61 lakh' },
  { area: 'Surcharge', q: 'My taxable income is ₹52 lakh in the new regime, FY 2026-27. Do I get marginal relief on surcharge, and what is my total tax?', figure: tax(52 * L), key: `No relief (it ends at about ₹51.61 lakh); total tax ${inr(tax(52 * L))}`, how: 'slabs ₹11,40,000 + 10% surcharge ₹1,14,000; cess' },
  { area: 'Surcharge', q: 'Taxable income ₹1.01 crore, new regime, FY 2026-27, all slab income. Total tax with surcharge and cess?', figure: tax(101 * L), how: '15% surcharge above ₹1 crore, cut by marginal relief to tax at ₹1 crore (with 10%) + ₹1 lakh; cess' },
  { area: 'Surcharge', q: 'Old regime, FY 2026-27, taxable income ₹55 lakh (all slab income). Total tax including surcharge and cess?', figure: tax(55 * L, 'old'), how: 'old slabs ₹14,62,500 + 10% surcharge; no relief; cess' },
  // ---------------------------------------------------------------- C. HRA
  { area: 'HRA', q: 'Old regime: my Basic is ₹50,000 a month, I receive HRA of ₹25,000 a month and pay rent of ₹20,000 a month in Delhi. How much HRA is exempt for the year?', figure: Math.min(3 * L, 3 * L, 2.4 * L - 60000), how: 'least of HRA ₹3,00,000; 50% of Basic ₹3,00,000; rent − 10% of Basic ₹1,80,000' },
  { area: 'HRA', q: 'Old regime: Basic ₹1 lakh a month, HRA received ₹50,000 a month, rent ₹50,000 a month in Mumbai. Annual HRA exemption?', figure: Math.min(6 * L, 6 * L, 6 * L - 1.2 * L), how: 'least of ₹6,00,000; ₹6,00,000; ₹4,80,000' },
  { area: 'HRA', q: 'Old regime: Basic ₹6 lakh a year, HRA received ₹3 lakh a year, rent ₹15,000 a month in Jaipur. How much HRA is exempt?', figure: Math.min(3 * L, 2.4 * L, 1.8 * L - 60000), how: 'least of ₹3,00,000; 40% of Basic ₹2,40,000 (not a metro); ₹1,20,000' },
  { area: 'HRA', q: `My CTC is ₹18 lakh. Basic is 50% of CTC, HRA is 50% of Basic, and the CTC includes employer PF at 12% of Basic. I pay ₹25,000 rent a month in Mumbai and put ₹1.5 lakh in PPF. Professional tax ₹2,400. Old or new regime for FY 2026-27, and by how much?`, figure: Math.abs(old18 - new18), key: `${new18 < old18 ? 'New' : 'Old'} regime, cheaper by about ${inr(Math.abs(old18 - new18))} (old ${inr(old18)}, new ${inr(new18)})`, tol: 1500, how: `gross ${inr(s18.gross)}; old: HRA exempt ${inr(hra18)}, 80C capped ₹1.5 lakh (PF + PPF), SD ₹50,000, PT; new: SD ₹75,000 only` },
  { area: 'HRA', q: 'Can I claim HRA exemption if I choose the new tax regime for FY 2026-27?', type: 'rule', key: 'No. HRA exemption is available only in the old regime.', how: 'new regime (s.202) excludes the HRA exemption' },
  // ---------------------------------------------------------------- D. house property
  { area: 'House property', q: 'Gross salary ₹25 lakh, no other deductions. I own a let-out flat: rent received ₹25,000 a month, home-loan interest ₹6 lakh a year. Tax in the old and the new regime for FY 2026-27?', figure: Math.abs(old20 - new20), key: `Old ${inr(old20)} (₹2 lakh of the ₹3.9 lakh loss set off, ₹1.9 lakh carried forward); new ${inr(new20)} (the loss cannot be set off or carried forward); new cheaper by ${inr(Math.abs(old20 - new20))}`, tol: 1500, how: 'rent ₹3,00,000 − 30% = ₹2,10,000 − interest ₹6,00,000 = loss ₹3,90,000' },
  { area: 'House property', q: 'In the new regime, can a loss from a let-out house property be set off against my salary, or carried forward?', type: 'rule', key: 'Neither. In the new regime the loss can only reduce income from that head; it is not set off against salary and not carried forward.', how: 's.202 (old 115BAC) conditions' },
  { area: 'House property', q: 'Old regime: I live in my own flat and pay ₹2.5 lakh home-loan interest a year. How much can I deduct?', figure: 2 * L, how: 'self-occupied interest capped at ₹2,00,000' },
  { area: 'House property', q: 'Old regime: let-out house with a house-property loss of ₹5 lakh this year. How much can I set off against my salary this year, and what happens to the rest?', type: 'rule', key: '₹2 lakh this year; ₹3 lakh carried forward for up to 8 years, set off only against house-property income.', how: 'set-off cap ₹2 lakh' },
  // ---------------------------------------------------------------- E. capital gains
  { area: 'Capital gains', q: 'I made long-term capital gains of ₹3 lakh on listed shares (held over a year, STT paid) in FY 2026-27. My other income is well above the basic exemption. Tax on the gain including cess?', figure: tax(0, 'new', [{ amount: 1.75 * L, rate: 0.125 }]), how: '(₹3,00,000 − ₹1,25,000) × 12.5% = ₹21,875; cess' },
  { area: 'Capital gains', q: 'Short-term capital gain of ₹2 lakh on listed shares (STT paid) in FY 2026-27, my salary is ₹30 lakh. Tax on the gain including cess?', figure: 2 * L * 0.2 * 1.04, how: '20% (s.196, old 111A); cess' },
  { area: 'Capital gains', q: 'New regime, FY 2026-27: gross salary ₹10 lakh and a short-term capital gain of ₹1 lakh on listed shares. Total tax?', figure: tax(10 * L - 75000, 'new', [{ amount: L, rate: 0.2 }]), how: 'slab tax on ₹9,25,000 is rebated; the rebate cannot cover the 20% STCG tax (s.156(3)): ₹20,000 + cess' },
  { area: 'Capital gains', q: 'My only capital gain in FY 2026-27 is ₹1.2 lakh long-term on equity mutual funds. Tax on it?', figure: 0, how: 'under the ₹1,25,000 exemption' },
  { area: 'Capital gains', q: 'I made ₹5 lakh profit selling crypto in FY 2026-27. Tax on it including cess, and can I set off a crypto loss against it?', figure: 5 * L * 0.3 * 1.04, key: '₹1,56,000 (30% + cess); losses on crypto cannot be set off', how: '30% flat on virtual digital assets; no set-off' },
  { area: 'Capital gains', q: 'I sold a flat bought in 2015 (resident individual). Can I choose between 12.5% without indexation and 20% with indexation on the long-term gain?', type: 'rule', key: 'Yes: for land or buildings acquired before 23 July 2024, a resident individual or HUF can pay the lower of the two.', how: 'Finance (No. 2) Act 2024 grandfathering' },
  { area: 'Capital gains', q: 'How are gains on a debt mutual fund bought in 2024 and sold in 2026 taxed?', type: 'rule', key: 'At your slab rate, whatever the holding period (specified mutual funds bought after 1 April 2023).', how: 'specified mutual fund rule' },
  // ---------------------------------------------------------------- F. business and profession
  { area: 'Business', q: 'I am a doctor with receipts of ₹60 lakh in FY 2026-27, all received digitally. Under the presumptive scheme for professionals, what is my tax in the new regime (no other income)?', figure: tax(30 * L), how: '50% of receipts = ₹30 lakh (limit ₹75 lakh when cash ≤ 5%); slabs; cess' },
  { area: 'Business', q: 'I run a trading business with turnover of ₹2.5 crore, all received digitally. Under presumptive taxation, what is my income and my tax in the new regime (no other income)?', figure: tax(biz31), key: `Income ${inr(biz31)} (6% of digital turnover; limit ₹3 crore when cash ≤ 5%); tax ${inr(tax(biz31))}`, how: '6% of turnover; slabs; cess' },
  { area: 'Business', q: 'I am a chartered accountant with receipts of ₹80 lakh, 3% in cash. Can I use the 50% presumptive scheme?', type: 'rule', key: 'No: receipts exceed the ₹75 lakh limit (which applies when cash is at most 5%).', how: 's.58 (old 44ADA) limits' },
  { area: 'Business', q: 'I earn ₹8 lakh a year from home tuitions. Can I use the 50%-of-receipts presumptive scheme for professionals?', type: 'rule', key: 'No: tutoring is not one of the listed professions.', how: 'listed professions: legal, medical, engineering, architecture, accountancy, technical consultancy, interior decoration, and those notified' },
  { area: 'Business', q: 'Which section of the Income-tax Act 2025 replaces section 44ADA from 1 April 2026?', type: 'rule', key: 'Section 58 (the presumptive-income table, item for professions).', how: 'section map in the site data, marked verified' },
  // ---------------------------------------------------------------- G. gratuity, NPS and other rules
  { area: 'Gratuity and rules', q: 'My last drawn Basic is ₹75,000 a month and I completed exactly 10 years with an employer covered by the Payment of Gratuity Act. How much gratuity, and is it taxable?', figure: gratuity(75000, 10), key: `${inr(gratuity(75000, 10))}; tax-free (under ₹20 lakh)`, how: 'Basic × 15/26 × years' },
  { area: 'Gratuity and rules', q: 'Basic ₹1 lakh a month, service 8 years and 7 months, covered by the Gratuity Act. How much gratuity?', figure: gratuity(1e5, 9), how: 'more than six months counts as a full year: 9 years × ₹1,00,000 × 15/26' },
  { area: 'Gratuity and rules', q: 'Is employer contribution to NPS deductible in the new tax regime for FY 2026-27, and up to what limit?', type: 'rule', key: 'Yes: up to 14% of Basic + DA (s.124, old 80CCD(2)).', how: 'new regime allows employer NPS up to 14%' },
  { area: 'Gratuity and rules', q: 'Can the new-regime ₹60,000 rebate wipe out tax on short-term capital gains on shares?', type: 'rule', key: 'No: the rebate covers slab-rate tax only, not tax on STCG (s.156(3)).', how: 's.156(3)' },
  { area: 'Gratuity and rules', q: 'What is the standard deduction for salaried people in the new regime for FY 2026-27?', figure: 75000, how: '₹75,000 new, ₹50,000 old' },
  { area: 'Gratuity and rules', q: 'What is the due date to file my income-tax return for FY 2026-27 as a salaried person (no audit)?', type: 'rule', key: '31 July 2027.', how: 's.263(1) (old 139(1))' },
  { area: 'Gratuity and rules', q: 'I pay rent but my salary has no HRA component. Can I claim anything for rent in the old regime?', type: 'rule', key: 'Yes: a deduction for rent paid without HRA (s.134, old 80GG), subject to its limits, only in the old regime.', how: 's.134' },
  // ---------------------------------------------------------------- H. loans and investing
  { area: 'Loans and investing', q: 'What is the EMI on a ₹50 lakh home loan at 8.5% a year for 20 years?', figure: emi(50 * L, 8.5, 20), pct: 0.5, how: 'reducing balance, monthly' },
  { area: 'Loans and investing', q: 'EMI on a ₹30 lakh loan at 9% a year for 15 years?', figure: emi(30 * L, 9, 15), pct: 0.5, how: 'reducing balance, monthly' },
  { area: 'Loans and investing', q: 'If I invest ₹10,000 a month by SIP for 15 years at 12% a year (1% a month, paid at the start of each month), what will it grow to?', figure: sipFv(10000, 12, 15), pct: 0.5, how: 'annuity due, monthly' },
  { area: 'Loans and investing', q: 'How much monthly SIP do I need to reach ₹1 crore in 15 years at 12% a year (1% a month, paid at the start of each month)?', figure: sipNeed(1e7, 12, 15), pct: 0.5, how: 'annuity due, monthly' },
  { area: 'Loans and investing', q: 'If I take a ₹50 lakh home loan at 8.5% for 20 years, how much interest do I pay over the whole loan?', figure: emi(50 * L, 8.5, 20) * 240 - 50 * L, pct: 0.5, how: 'EMI × 240 − principal' },
  // ---------------------------------------------------------------- I. salary from a CTC (assumptions stated)
  { area: 'CTC', q: `My CTC is ₹25 lakh. Basic is 50% of CTC, and the CTC includes employer PF at 12% of Basic. No bonus, professional tax ₹2,400 a year, new regime, FY 2026-27. What is my monthly in-hand salary?`, figure: c25.month, tol: 300, how: `gross ${inr(ctc(25 * L).gross)} (CTC − employer PF ₹1,50,000); less employee PF, PT and tax ${inr(c25.tax)}; ÷ 12` },
  { area: 'CTC', q: `I want ₹1.5 lakh a month in hand. With Basic 50% of CTC, employer PF (12% of Basic) inside the CTC, professional tax ₹2,400 and the new regime, what CTC should I ask for?`, figure: need150, tol: 20000, how: 'searched: the CTC whose in-hand under these assumptions first reaches ₹1,50,000 a month' },
  { area: 'CTC', q: 'Gross salary ₹30 lakh, I claim ₹1.5 lakh 80C, ₹25,000 80D and ₹2 lakh home-loan interest on my own flat, no HRA. Old or new regime for FY 2026-27, and by how much?', figure: Math.abs(tax(30 * L - 50000 - 375000, 'old') - tax(30 * L - 75000)), key: `New regime, cheaper by ${inr(tax(30 * L - 50000 - 375000, 'old') - tax(30 * L - 75000))} (new ${inr(tax(30 * L - 75000))}, old ${inr(tax(30 * L - 50000 - 375000, 'old'))})`, tol: 1500, how: 'old taxable ₹25,75,000; new taxable ₹29,25,000' },
];
QUESTIONS.forEach((x, k) => { x.id = k + 1; x.type = x.type || 'figure'; if (x.figure != null) x.figure = Math.round(x.figure); if (!x.key && x.figure != null) x.key = inr(x.figure); });
export { inr, lakh };

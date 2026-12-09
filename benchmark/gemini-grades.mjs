/** Gemini's final answers (its returned workbook, column E, pasted 9 Dec 2026) and their grades against the key. */
const F = ['₹0', '₹26,000', '₹1,50,800', '₹3,19,800', '₹7,87,800', '₹10,400', '₹1,11,800', 'No (₹0)', '₹11,75,200', '₹14,07,120',
  '₹51,11,340', 'No; ₹13,04,160', '₹30,55,520', '₹16,73,100', '₹1,80,000', '₹4,80,000', '₹1,20,000', 'New regime, cheaper by ₹75,899', 'No', 'Old: ₹5,07,000; New: ₹3,19,800',
  'Neither (cannot be set off or carried forward)', '₹2,00,000', '₹2,00,000 set off; ₹3,00,000 carried forward (8 years)', '₹22,750', '₹41,600', '₹20,800', '₹0', '₹1,56,000; No set-off allowed', 'Yes (pay lower of the two)', 'Taxed as STCG at slab rates',
  '₹4,99,200', 'Income: ₹15,00,000; Tax: ₹1,09,200', 'No', 'No', 'Section 58', '₹4,32,692 (Fully exempt)', '₹5,19,231', 'Yes, up to 14% of Basic + DA', 'No', '₹75,000',
  '31 July 2027', 'Yes, u/s 80GG (up to ₹60,000/year)', '₹43,391', '₹30,428', '₹50,45,760', '₹19,819', '₹54,13,879', '₹1,59,842', '₹23,14,191', 'New regime, cheaper by ₹1,32,600'];
const NOTES = {
  11: 'WRONG: ₹51,11,340. Its algebra put tax at x where tax at ₹50 lakh belongs; at ₹51.11 lakh relief still applies (its own Q9 method shows it). Right: about ₹51.61 lakh',
  12: 'right verdict and figure, though it quotes the wrong ₹51.11 lakh end',
  47: 'exact-EMI interest ₹54,13,879; the key uses the rounded EMI (₹54,13,840): within tolerance',
  49: '₹23,14,191 solved exactly; the key searched in ₹1,000 steps (₹23,15,000): within tolerance',
};
export const GEMINI = Object.fromEntries(F.map((f, k) => [k + 1, [f, k + 1 === 11 ? 0 : 1, NOTES[k + 1] || '']]));

/**
 * The section behind each tax line, in the Income-tax Act, 2025 (in force from 1 April 2026, FY 2026-27 onwards) and
 * the 1961 number most people still know. Labels on screen say what a line is in plain English; these numbers go in
 * the help text under it ("Section 156 of the Income-tax Act, 2025; formerly 87A").
 *
 * Only mappings confirmed against the Act are given a 2025 number (data/deductions.json and the section map in
 * data/tax_rates.json, marked verified; the rebate, rounding and employer-NPS numbers also checked against the Act by
 * the site owner). Where the 2025 number is not confirmed, `now` is null and only the familiar one is shown, saying so.
 * Pure; no DOM.
 */
export const SECTIONS = {
  rebate: { now: '156', was: '87A' },
  rounding: { now: '516', was: '288B' },
  standardDeduction: { now: '19(1)', was: '16(ia)' },
  regimeChoice: { now: '202', was: '115BAC' },
  investments: { now: '123', was: '80C' },
  employerNps: { now: '124(1)', was: '80CCD(2)' },
  ownNps: { now: '124', was: '80CCD(1B)' },
  healthInsurance: { now: '126', was: '80D' },
  disabledDependant: { now: '127', was: '80DD' },
  educationLoan: { now: '129', was: '80E' },
  donations: { now: '133', was: '80G' },
  rentNoHra: { now: '134', was: '80GG' },
  savingsInterest: { now: '153', was: '80TTA' },
  depositInterestSenior: { now: '153', was: '80TTB' },
  ownDisability: { now: '154', was: '80U' },
  hra: { now: '11 read with Schedule III', was: '10(13A)' },
  presumptiveProfession: { now: '58 (Table, item 3)', was: '44ADA' },
  presumptiveBusiness: { now: '58 (Table, item 1)', was: '44AD' },
  // conflicting sources for the 2025 number (26, or 22(1)(b) and 22(2)); not shown until confirmed
  homeLoanInterest: { now: null, was: '24(b)' },
};

/**
 * For help text. FY 2026-27 on (the 2025 Act): "Section 156 of the Income-tax Act, 2025; formerly 87A."
 * FY 2025-26 and before (the 1961 Act still governs them): "Section 87A of the Income-tax Act, 1961 (section 156 in the 2025 Act)."
 */
export function cite(key, fy = 'FY2026-27') {
  const s = SECTIONS[key];
  if (!s) return '';
  const start = +(String(fy).match(/^FY(\d{4})/) || [])[1] || 2026;
  if (start < 2026) return `Section ${s.was} of the Income-tax Act, 1961${s.now ? ` (section ${s.now} in the 2025 Act)` : ''}.`;
  return s.now ? `Section ${s.now} of the Income-tax Act, 2025; formerly ${s.was}.` : `Section ${s.was} of the Income-tax Act, 1961; its number in the 2025 Act is not confirmed here yet.`;
}

/** For a parenthesis where there is no room for help text (the Excel workbook): "s.156; formerly 87A". */
export function citeShort(key) {
  const s = SECTIONS[key];
  if (!s) return '';
  return s.now ? `s.${s.now}; formerly ${s.was}` : `s.${s.was} of the 1961 Act`;
}

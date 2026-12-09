/** ChatGPT's final answers (its returned workbook, column E, 9 Dec 2026) and their grades against the key. */
import { readFileSync } from 'node:fs';
const F = JSON.parse(readFileSync(new URL('./chatgpt-final.json', import.meta.url), 'utf8'));
const NOTES = {
  11: 'right: about ₹51,61,194',
  18: 'right verdict; ₹75,580 vs ₹75,899, within tolerance: a ₹1,000 slip in its old-regime taxable income (₹12,78,600 for ₹12,79,600) and tax rounded to ₹10',
  49: '≈ ₹23.15 lakh: right',
};
export const CHATGPT = Object.fromEntries(Object.entries(F).map(([k, f]) => [+k, [String(f), 1, NOTES[k] || '']]));

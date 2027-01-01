/**
 * The site's routes and their titles and descriptions. Shared by the client router (app.js) and the
 * edge middleware (functions/_middleware.js) that rewrites <title> and the Open Graph tags per path,
 * so links to /calculators/home unfurl as the home-buying tool, not as the tax page.
 * Pure data, no DOM.
 */
export const SITE = 'TaxCompass India';
export const ORIGIN = 'https://taxcompass.org';

export const PAGES = {
  // the salary calculator, /calculators/salary: the salary question, then the payslip and the full tax calculation.
  // It shares the #tax panel with the front page, /, which has its own title (HOME).
  tax: { title: 'Income tax calculator FY 2026-27: old vs new regime and in-hand salary, free Excel', desc: 'Type your CTC and see your monthly in-hand salary and whether the old or new tax regime saves you more, for FY 2026-27 (Tax Year 2026-27). Add your rent, home loan, 80C and NPS to see if the old regime can still win, and download the comparison as a free Excel workbook, no sign-up. The figures you enter stay in your browser.' },
  calculators: { title: 'More tools: buying a home, choosing a car, retirement', desc: 'Three bigger decisions worked through: what a home really costs with duty, charges and the loan; which car is cheaper to own; and whether your savings will last through retirement.' },
  nps: { title: 'NPS explained, with a corpus and pension projector', desc: 'How the National Pension System works, what your contributions could grow into, the lump sum and pension at 60, and its tax treatment in the old and new regimes.' },
  salary: { title: 'In hand salary for every CTC, 3 LPA to ₹2 crore (FY 2026-27)', desc: 'What every common CTC pays in hand each month, the income tax in the old and new regimes, and the deductions at which the old regime wins. Pick your salary for the full breakup.' },
  about: { title: 'About, sources and methodology', desc: 'How TaxCompass India computes its numbers, where the data comes from, how fresh it is, and what stays private.' },
};

/** The front page, /: the lead story and the calculators. */
export const HOME = { title: 'TaxCompass India: in-hand salary, old vs new regime FY 2026-27, loans and investing', desc: 'Free calculators for Indian salaries, income tax, loans, SIPs and retirement, and the honest math behind big money decisions. Figures worked out step by step; what you type stays in your browser.' };

export const CALCS = {
  salary: { title: 'In-hand salary calculator from CTC', desc: 'Split a CTC into basic, HRA, allowances, PF and gratuity, then take off PF, professional tax and income tax under the lower regime to get the monthly take-home.' , lead: 'What reaches your bank each month, line by line.' },
  budget: { title: 'Savings calculator: expenses, SIPs and what is left', desc: 'Monthly take-home, expenses by category, SIPs and deposits, and what is left, with an Excel workbook to download.' , lead: 'Your take-home, your expenses, and what is left to save.' },
  'year-budget': { title: 'Yearly budget planner: the whole year, month by month', desc: 'Plan twelve months at once: your take-home with the April hike and the bonus after tax, your regular spending and investing, and the bills that do not come every month (insurance premiums, school fees, Diwali, the holiday). One answer: what to put aside every month so no month is left short, with the tax dates of the year.', lead: 'The whole year on one page, and what to put aside so no month breaks.' },
  emi: { title: 'EMI calculator with step-up and prepayment', desc: 'EMI, total interest and a year-by-year schedule, with step-up EMIs, lump-sum and yearly prepayments, and the loan worked out from price and down payment.' , lead: 'Your EMI, the total interest, and what a prepayment saves.' },
  sip: { title: 'SIP calculator with step-up and lump sums', desc: 'What a monthly SIP grows into, with yearly step-ups and lump sums added today or at the end of any year, against what fund categories have historically delivered.' , lead: 'What a monthly investment grows into.' },
  home: { title: 'True cost of buying a home, and how to fund it', desc: 'Stamp duty, registration, GST and builder charges in Mumbai, Delhi, Bengaluru, Hyderabad, Chennai, Kolkata and Pune, then the loan, down payment, EMI and the stage-by-stage payment plan with pre-EMI interest.' , lead: 'The real price of a home, after stamp duty, GST and charges.' },
  'idle-money': { title: 'Put your idle money to work', desc: 'Money lying in a savings account earns about 2.5% a year before tax. See what the same money would be worth, after tax at your slab, in a sweep-in FD, a liquid fund or an arbitrage fund, with how quickly each pays back and how safe it is.', lead: 'What the money sitting in your savings account could earn elsewhere, after tax.' },
  car: { title: 'Which car is cheaper to own?', desc: 'Compare the true cost of petrol, diesel, hybrid and electric cars in India: type the on-road price, how far you drive and how much of it is in the city, and see what each costs to run, the total over the years you keep it, and when a dearer car breaks even. Delhi, Mumbai, Pune, Bengaluru, Chennai, Hyderabad, Ahmedabad.', lead: 'Compare the true cost of petrol, diesel, hybrid and electric cars in India.' },
  'capital-gains': { title: 'Capital gains tax calculator', desc: 'Tax on selling listed equity, equity and debt funds, property and other assets, with the ₹1.25 lakh exemption, grandfathering and the 12.5% or 20%-with-indexation choice for property.' , lead: 'The tax when you sell shares, funds or property.' },
  retirement: { title: 'Retirement planner: will the money last?', desc: 'Your age, when you want to retire, what you spend, what you have saved and what you add each month: will the money last, and how much more a month closes the gap. Plain assumptions you can change.' , lead: 'Will your savings last, and what closes the gap.' },
  offer: { title: 'Job offer comparison: which pays more in hand?', desc: 'Two offers or your current job against an offer, side by side: what each puts in the bank every month and in the first two years, after PF and income tax, with variable pay at what you expect it to pay, joining or retention bonuses, relocation and stock taxed as they are, and PF and gratuity set aside.' , lead: 'Two offers side by side: which puts more in your bank.' },
  debt: { title: 'Which loan to clear first, and what it really costs', desc: 'Credit cards and loans in one place: the order that clears them fastest, the real annual cost of each, the months and interest it saves, and whether the next spare rupee should prepay a loan or be invested.' , lead: 'Which loan to clear first, and what each really costs.' },
  goal: { title: 'Goal planner', desc: 'A child’s education or wedding, a house, a car: what it costs today, what it will cost when it arrives, and the SIP that gets there at the equity share you choose.' , lead: 'The monthly SIP that gets you to a goal on time.' },
};

/**
 * The salary pages: one per common CTC, at /salary/<n>-lakh or /salary/<n>-crore. The list is the
 * sitemap; any other figure falls back to the index rather than minting endless near-duplicates.
 */
export const SALARY_CTCS = [
  ...Array.from({ length: 28 }, (_, i) => (i + 3) * 100000),                        // ₹3 lakh to ₹30 lakh, every lakh
  350000, 450000, 550000, 650000, 750000, 850000, 950000,                           // the half-lakh offers people search for
  3200000, 3500000, 3600000, 4000000, 4200000, 4500000, 5000000, 5500000, 6000000, 7000000, 7500000, 8000000, 9000000,
  10000000, 15000000, 20000000,
].sort((a, b) => a - b);
export function salarySlug(ctc) {
  return ctc >= 10000000 ? `${+(ctc / 10000000).toFixed(2)}-crore` : `${+(ctc / 100000).toFixed(2)}-lakh`;
}
export function ctcFromSlug(slug) {
  const m = /^(\d+(?:\.\d+)?)-(lakh|crore)$/.exec(String(slug || ''));
  if (!m) return null;
  const ctc = Math.round(+m[1] * (m[2] === 'crore' ? 10000000 : 100000));
  return SALARY_CTCS.includes(ctc) ? ctc : null;
}
/**
 * "18 LPA", "₹1.5 crore": how people type a salary into a search box, so the salary pages' titles,
 * headings and links use it. lpaName adds the other form ("18 LPA (₹18 lakh CTC)").
 */
export function lpaShort(ctc) {
  return ctc >= 10000000 ? ctcWords(ctc) : `${+(ctc / 100000).toFixed(2)} LPA`;
}
export function lpaName(ctc) {
  return ctc >= 10000000 ? `${ctcWords(ctc)} (${+(ctc / 100000).toFixed(2)} LPA)` : `${lpaShort(ctc)} (${ctcWords(ctc)} CTC)`;
}
/** "₹18 lakh", "₹1.5 crore": how the salary pages name a CTC in their sentences. */
export function ctcWords(ctc) {
  return ctc >= 10000000 ? `₹${+(ctc / 10000000).toFixed(2)} crore` : `₹${+(ctc / 100000).toFixed(2)} lakh`;
}

export const ALIASES = { schemes: 'nps', decide: 'calculators', decisions: 'calculators' };
/** Removed pages and where they went; public/_redirects carries the same map for the edge. */
/** /tax was the salary calculator's old address: the edge sends it to /calculators/salary. Old /?ctc= and /#payslip links are moved there in the browser (index.html, app.js). */
export const REMOVED = { '/calculators/lumpsum': '/calculators/sip', '/calculators/advance-tax': '/', '/calculators/insurance': '/calculators', '/calculators/compare': '/calculators', '/tax': '/calculators/salary', '/glossary': '/about' };

/** Pages of their own, outside the app: a link to one loads it in full instead of being drawn in this page. */
export const OWN_PAGES = ['/articles/', '/stats'];
export function isAppLink(href) {
  return typeof href === 'string' && href.startsWith('/') && !href.startsWith('//') && !OWN_PAGES.some((p) => href.startsWith(p));
}

export function parsePath(pathname) {
  const parts = String(pathname || '/').replace(/\/+$/, '').split('/').filter(Boolean);
  const first = ALIASES[parts[0]] || parts[0];
  if (first === 'calculators' && parts[1] === 'salary') return { tab: 'tax', sub: 'salary' };   // the salary calculator shares the front page's panel
  const tab = !parts.length || first === 'index.html' ? 'tax' : PAGES[first] ? first : 'tax';
  return { tab, sub: tab === 'tax' ? null : parts[1] || null };
}

/** Title, description and canonical URL for a path. */
export function metaFor(pathname) {
  const clean = String(pathname || '/').replace(/\/+$/, '') || '/';
  const target = (REMOVED[clean] || (clean === '/index.html' ? '/' : clean)).split('#')[0];
  const { tab, sub } = parsePath(target);
  if (tab === 'salary') {
    const ctc = ctcFromSlug(sub);
    if (ctc) {
      const w = ctcWords(ctc);
      return { title: `${lpaShort(ctc)} in hand salary per month, old vs new regime (FY 2026-27) · ${SITE}`, desc: `What a ${w} (${lpaShort(ctc)}) CTC pays in hand each month, the income tax in each regime, and the deductions at which the old regime wins, with the full salary breakup.`, url: `${ORIGIN}/salary/${salarySlug(ctc)}`, tab, sub, ctc };
    }
  }
  if (tab === 'tax') return sub === 'salary' ? { title: `${PAGES.tax.title} · ${SITE}`, desc: PAGES.tax.desc, url: `${ORIGIN}/calculators/salary`, tab, sub } : { title: HOME.title, desc: HOME.desc, url: `${ORIGIN}/`, tab, sub };
  const page = tab === 'calculators' && CALCS[sub] ? CALCS[sub] : PAGES[tab];
  const path = tab === 'calculators' ? (CALCS[sub] ? `/calculators/${sub}` : sub ? '/calculators/emi' : '/calculators') : `/${tab}`;
  return { title: `${page.title} · ${SITE}`, desc: page.desc, url: ORIGIN + path, tab, sub };
}

/**
 * The shared financial profile: schema, defaults, migrations and adapters.
 *
 * Pure functions only - no DOM, no storage. Storage and the "Your profile" panel live in
 * public/js (Phase 1). Every tool reads from and writes to one profile object persisted under
 * PROFILE_KEY; the test fixtures in public/fixtures/profiles/ are plain profiles in this shape.
 *
 * Schema v2 (all amounts annual rupees unless stated):
 *   person:      age (years, 0 = unknown), creditScore (0 = unknown), employment ('salaried' | 'self_employed' | 'both')
 *   business:    receipts (per year), kind ('profession' | 'business'), presumptive, digitalSharePct, expenses, tds
 *   income:      ctc, basic, hra, otherAllowances, employerNps, employerPf, gratuity (provision inside CTC),
 *                esop (annual perquisite value). ctc = the sum of the rest.
 *   tax:         fy, regime ('old' | 'new'), s80cUsed, s80dUsed, nps1bUsed, otherDeductions, ageBand,
 *                professionalTax (a year), homeLoanInterest (self-occupied, a year: used when no home loan is listed)
 *   location:    city, metro (bool), rentPaid, housing ('rent' | 'own')
 *   loans:       [{ type, outstanding, rate (% p.a.), remainingMonths, emi (monthly), propertyUse }]
 *   investments: corpus by bucket: equity, debt, epf, ppf, nps, fd, gold
 *   cashflow:    monthlySurplus (monthly income less expenses: what is free to invest or prepay), emergencyFund
 *   household:   dependents, childrenAges []
 *   horizon:     goals [{ name, years, target (rupees needed, optional) }]
 */

const num = (v) => (Number.isFinite(+v) ? +v : 0);

export const PROFILE_KEY = 'taxcompass.profile.v1';
export const SCHEMA_VERSION = 5;

export const LOAN_TYPES = ['home', 'car', 'personal', 'education', 'other'];
export const PROPERTY_USE = ['self_occupied', 'let_out', 'none'];
export const INVESTMENT_BUCKETS = ['equity', 'debt', 'epf', 'ppf', 'nps', 'fd', 'gold'];

export function emptyProfile() {
  return {
    schemaVersion: SCHEMA_VERSION,
    person: { age: 0, creditScore: 0, employment: 'salaried' },
    income: { ctc: 0, basic: 0, hra: 0, conveyance: 0, variablePay: 0, otherAllowances: 0, employerNps: 0, employerPf: 0, gratuity: 0, esop: 0 },
    business: { receipts: 0, kind: 'profession', presumptive: true, digitalSharePct: 100, expenses: 0, tds: 0 },
    tax: { fy: 'FY2026-27', regime: 'new', s80cUsed: 0, s80dUsed: 0, nps1bUsed: 0, otherDeductions: 0, ageBand: 'below_60', professionalTax: 2400, homeLoanInterest: 0, bonusPayoutPct: 100, bonusOnTop: false },
    location: { city: 'Other', metro: false, rentPaid: 0, housing: 'rent' },
    loans: [],
    investments: { equity: 0, debt: 0, epf: 0, ppf: 0, nps: 0, fd: 0, gold: 0 },
    cashflow: { monthlySurplus: 0, emergencyFund: 0 },
    household: { dependents: 0, childrenAges: [] },
    horizon: { goals: [] },
    // money that leaves or joins the take-home each month without touching the tax: EMIs, other deductions, extra income
    inhand: { homeLoanEmi: 0, personalLoanEmi: 0, carLoanEmi: 0, otherDeductions: 0, otherDeductionsNote: '', additions: 0, additionsNote: '' },
  };
}

/**
 * Bring any saved or imported object up to the current schema. Unknown keys are dropped,
 * missing keys take defaults, so a profile saved by an older version never breaks a newer app.
 * Add a step per version bump: MIGRATIONS[n] takes a v(n) profile and returns v(n+1).
 */
const MIGRATIONS = {
  // v1 -> v2: the home-buying tool needs age, credit score and employment type. Older profiles get the defaults.
  1: (p) => ({ ...p, schemaVersion: 2, person: { age: 0, creditScore: 0, employment: 'salaried', ...(p.person || {}) } }),
  // v2 -> v3: business or profession income (the salary/business/both toggle). Older profiles get an empty block.
  2: (p) => ({ ...p, schemaVersion: 3, business: { receipts: 0, kind: 'profession', presumptive: true, digitalSharePct: 100, expenses: 0, tds: 0, ...(p.business || {}) } }),
  // v3 -> v4: conveyance allowance and variable pay are their own components; both were inside otherAllowances before.
  3: (p) => ({ ...p, schemaVersion: 4, income: { conveyance: 0, variablePay: 0, ...(p.income || {}) } }),
  // v4 -> v5: a CTC is the salary, with employer PF and gratuity paid on top of it. Up to v4 every salary
  // was saved with them carved out of the CTC, so the same CTC now means that much more salary: the
  // CTC stays as typed, the PF and gratuity become part of the special allowance, and the profile's
  // gross salary equals its CTC again. Anyone whose offer letter does count them inside ticks it anew.
  4: (p) => {
    const i = { ...(p.income || {}) };
    const n = (v) => (Number.isFinite(+v) ? +v : 0);
    const moved = n(i.employerPf) + n(i.gratuity);
    if (moved > 0) { i.otherAllowances = n(i.otherAllowances) + moved; i.employerPf = 0; i.gratuity = 0; }
    return { ...p, schemaVersion: 5, income: i };
  },
};

export function migrateProfile(raw) {
  let p = raw && typeof raw === 'object' ? { ...raw } : {};
  let v = Number(p.schemaVersion) || 1;
  while (v < SCHEMA_VERSION && MIGRATIONS[v]) { p = MIGRATIONS[v](p); v = Number(p.schemaVersion); }
  return normaliseProfile(p);
}

/** Deep-merge onto defaults, coerce numbers, drop unknown keys. */
export function normaliseProfile(p) {
  const base = emptyProfile();
  const num = (v, d = 0) => (Number.isFinite(+v) ? +v : d);
  const pick = (target, src) => {
    const out = { ...target };
    for (const k of Object.keys(target)) {
      if (src && src[k] !== undefined) out[k] = typeof target[k] === 'number' ? num(src[k], target[k]) : typeof target[k] === 'boolean' ? !!src[k] : src[k];
    }
    return out;
  };
  const out = {
    schemaVersion: SCHEMA_VERSION,
    person: pick(base.person, p.person),
    income: pick(base.income, p.income),
    business: pick(base.business, p.business),
    tax: pick(base.tax, p.tax),
    location: pick(base.location, p.location),
    loans: Array.isArray(p.loans) ? p.loans.map(normaliseLoan) : [],
    investments: pick(base.investments, p.investments),
    cashflow: pick(base.cashflow, p.cashflow),
    household: { dependents: num(p.household?.dependents), childrenAges: Array.isArray(p.household?.childrenAges) ? p.household.childrenAges.map((a) => num(a)) : [] },
    horizon: { goals: Array.isArray(p.horizon?.goals) ? p.horizon.goals.map((g) => ({ name: String(g?.name || 'Goal'), years: num(g?.years), target: num(g?.target) })) : [] },
    inhand: pick(base.inhand, p.inhand),
  };
  for (const k of ['otherDeductionsNote', 'additionsNote']) out.inhand[k] = String(out.inhand[k] || '').slice(0, 60);
  for (const k of ['homeLoanEmi', 'personalLoanEmi', 'carLoanEmi', 'otherDeductions', 'additions']) out.inhand[k] = Math.max(0, out.inhand[k]);
  if (out.tax.regime !== 'old' && out.tax.regime !== 'new') out.tax.regime = 'new';
  if (!['salaried', 'self_employed', 'both'].includes(out.person.employment)) out.person.employment = 'salaried';
  if (out.business.kind !== 'business') out.business.kind = 'profession';
  out.business.digitalSharePct = Math.max(0, Math.min(100, out.business.digitalSharePct));
  out.person.age = Math.max(0, Math.min(100, Math.round(out.person.age)));
  out.person.creditScore = out.person.creditScore ? Math.max(300, Math.min(900, Math.round(out.person.creditScore))) : 0;
  if (out.location.housing !== 'own' && out.location.housing !== 'rent') out.location.housing = 'rent';
  return out;
}

function normaliseLoan(l) {
  const num = (v) => (Number.isFinite(+v) ? +v : 0);
  const loan = {
    type: LOAN_TYPES.includes(l?.type) ? l.type : 'other',
    outstanding: num(l?.outstanding), rate: num(l?.rate), remainingMonths: Math.max(0, Math.round(num(l?.remainingMonths))),
    emi: num(l?.emi), propertyUse: PROPERTY_USE.includes(l?.propertyUse) ? l.propertyUse : 'none',
  };
  if (!loan.emi && loan.outstanding > 0 && loan.remainingMonths > 0) loan.emi = emiFor(loan.outstanding, loan.rate, loan.remainingMonths);
  return loan;
}

export function emiFor(P, annualRatePct, months) {
  const r = annualRatePct / 1200;
  if (months <= 0 || P <= 0) return 0;
  return r === 0 ? P / months : (P * r * Math.pow(1 + r, months)) / (Math.pow(1 + r, months) - 1);
}

/** Interest that falls in the next 12 months of a loan at its current EMI. */
export function nextYearInterest(loan) {
  const r = loan.rate / 1200;
  let bal = loan.outstanding, total = 0;
  for (let m = 0; m < Math.min(12, loan.remainingMonths) && bal > 0; m++) {
    const i = bal * r;
    total += i;
    bal -= Math.max(0, loan.emi - i);
  }
  return total;
}

/**
 * The CTC as the offer letter states it. The components always add up to everything the employer pays
 * (ctcOf); a bonus paid on top of the CTC is part of that sum but not of the headline.
 */
export function ctcHeadline(p) {
  return ctcOf(p.income) - (p.tax && p.tax.bonusOnTop ? num(p.income.variablePay) : 0);
}

/** The share of the target bonus actually paid this year, % (100 unless the person said otherwise). */
export function payoutOf(p) {
  const v = p.tax && p.tax.bonusPayoutPct;
  return v == null || !Number.isFinite(+v) ? 100 : Math.min(300, Math.max(0, +v));
}

/** Gross salary as the tax engine sees it: everything paid or taxed as salary, employer PF and gratuity excluded. */
export function grossSalaryOf(p) {
  const i = p.income;
  return i.basic + i.hra + num(i.conveyance) + num(i.variablePay) + i.otherAllowances + i.employerNps + i.esop;
}

/** What the employer spends in total: the sum every income component must add up to. */
export function ctcOf(income) {
  const i = income;
  return i.basic + i.hra + num(i.conveyance) + num(i.variablePay) + i.otherAllowances + i.employerNps + i.employerPf + i.gratuity + i.esop;
}

// the cities where HRA is exempt up to 50% of Basic from FY 2026-27 (Income-tax Rules, 2026); elsewhere 40%
export const METRO_CITIES = ['Delhi', 'Mumbai', 'Kolkata', 'Chennai', 'Bengaluru', 'Hyderabad', 'Pune', 'Ahmedabad'];
export const CITIES = ['Other', ...METRO_CITIES];

/** Nothing entered yet: no pay, no loans, no corpus, no surplus. */
export function isEmptyProfile(p) {
  return ctcOf(p.income) === 0 && !(p.business && p.business.receipts > 0) && p.loans.length === 0 && INVESTMENT_BUCKETS.every((b) => !p.investments[b]) && !p.cashflow.monthlySurplus && !p.cashflow.emergencyFund;
}

/** One line for the collapsed panel: "₹45,00,000 CTC · old regime · Mumbai · 1 loan · ₹60,000/month free". */
export function profileSummary(p, fmt = (n) => String(Math.round(n))) {
  if (isEmptyProfile(p)) return 'Nothing saved yet. Fill in any tool, or open the panel, and every tool will use the same figures.';
  const parts = [];
  if (p.income.ctc) parts.push(`${fmt(p.income.ctc)} CTC`);
  if (p.business && p.business.receipts > 0) parts.push(`${fmt(p.business.receipts)} ${p.business.kind === 'business' ? 'turnover' : 'receipts'}`);
  parts.push(`${p.tax.regime} regime`);
  if (p.location.city !== 'Other') parts.push(p.location.city);
  if (p.loans.length) parts.push(`${p.loans.length} loan${p.loans.length > 1 ? 's' : ''}`);
  const corpus = INVESTMENT_BUCKETS.reduce((s, b) => s + p.investments[b], 0);
  if (corpus) parts.push(`${fmt(corpus)} invested`);
  if (p.cashflow.monthlySurplus) parts.push(`${fmt(p.cashflow.monthlySurplus)}/month free`);
  return parts.join(' · ');
}

/**
 * Import guard: accepts only an object that looks like a profile (a known section present, a
 * schema version we can migrate). Returns the migrated profile or throws with a plain message.
 */
export function parseProfileJSON(text) {
  let raw;
  try { raw = JSON.parse(text); } catch { throw new Error('That file is not valid JSON.'); }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('That file does not contain a profile.');
  const known = ['person', 'income', 'tax', 'location', 'loans', 'investments', 'cashflow', 'household', 'horizon'];
  if (!known.some((k) => k in raw)) throw new Error('That file does not look like a TaxCompass profile (no income, tax, loans or other section).');
  const v = Number(raw.schemaVersion) || 1;
  if (v > SCHEMA_VERSION) throw new Error(`This profile was saved by a newer version of TaxCompass (schema ${v}); this app understands up to ${SCHEMA_VERSION}.`);
  return migrateProfile(raw);
}

/** The tax form's toggle value for a profile: 'salary' | 'business' | 'both'. */
export function incomeTypeOf(p) {
  const e = p.person.employment;
  return e === 'both' ? 'both' : e === 'self_employed' ? 'business' : 'salary';
}

/** Shape used by the old-vs-new comparison page (tax-engine.js `emptyInputs`). */
export function toTaxInputs(p) {
  const home = p.loans.filter((l) => l.type === 'home');
  const listed = home.filter((l) => l.propertyUse === 'self_occupied').reduce((s, l) => s + nextYearInterest(l), 0);
  // a listed loan's own figures win; otherwise the interest someone typed without the loan's details
  const sop = listed > 0 ? listed : num(p.tax.homeLoanInterest);
  const letOut = home.filter((l) => l.propertyUse === 'let_out').reduce((s, l) => s + nextYearInterest(l), 0);
  return {
    fy: p.tax.fy, resident: true, ageBand: p.tax.ageBand, hasBusinessIncome: false,
    incomeType: incomeTypeOf(p),
    business: { income: 0, receipts: p.business.receipts, kind: p.business.kind, presumptive: p.business.presumptive, digitalSharePct: p.business.digitalSharePct, expenses: p.business.expenses, tdsDeducted: p.business.tds },
    // the form's gross is the headline: a bonus paid on top goes in separately, marked as such
    salary: { gross: Math.round(grossSalaryOf(p) - (p.tax.bonusOnTop ? num(p.income.variablePay) : 0)), basicDa: p.income.basic, hraReceived: p.income.hra, conveyance: num(p.income.conveyance), variablePay: num(p.income.variablePay), variableOnTop: !!p.tax.bonusOnTop, variablePayoutPct: payoutOf(p), rentPaid: p.location.housing === 'rent' ? p.location.rentPaid : 0, city: p.location.city, ltaExempt: 0, professionalTax: num(p.tax.professionalTax) },
    employer: { npsContribution: p.income.employerNps, isGovernment: false, totalRetirementContribution: p.income.employerPf + p.income.employerNps },
    perquisites: { other: 0 },
    houseProperty: { selfOccupiedInterest: Math.round(sop), letOut: { rent: 0, municipalTax: 0, interest: Math.round(letOut) } },
    deductions: { includeEpf: true, epfEmployee: Math.round(0.12 * p.income.basic), s80c: p.tax.s80cUsed, nps1b: p.tax.nps1bUsed, healthSelf: p.tax.s80dUsed },
  };
}

/** Shape used by the in-hand salary calculator (salary.js). */
export function toSalaryStore(p) {
  const i = p.income;
  const ctc = ctcHeadline(p);
  return {
    ctc, basicPct: ctc ? +(100 * i.basic / ctc).toFixed(4) : 50, hraPct: i.basic ? +(100 * i.hra / i.basic).toFixed(4) : 50,
    conveyance: num(i.conveyance), variable: num(i.variablePay), variableInCtc: p.tax.bonusOnTop ? 'top' : 'ctc', variablePayoutPct: payoutOf(p),
    includeEmployerPf: i.employerPf > 0, includeGratuity: i.gratuity > 0, employerNpsPct: i.basic ? +(100 * i.employerNps / i.basic).toFixed(4) : 0,
    city: p.location.city, rentPaid: p.location.housing === 'rent' ? p.location.rentPaid : 0,
    other80c: p.tax.s80cUsed, nps1b: p.tax.nps1bUsed, healthSelf: p.tax.s80dUsed, ageBand: p.tax.ageBand, regime: p.tax.regime,
    professionalTax: num(p.tax.professionalTax), homeLoanInterest: toTaxInputs(p).houseProperty.selfOccupiedInterest,
  };
}

/**
 * Write-back from the old-vs-new comparison form. Only the fields the profile owns are taken;
 * gross salary is balanced into otherAllowances so the components still add up to the CTC.
 * The regime is not touched: the comparison page shows both, it does not declare one.
 */
export function fromTaxInputs(p, t) {
  const num = (v) => (Number.isFinite(+v) ? +v : 0);
  const out = migrateProfile(p);
  const i = out.income;
  i.basic = num(t.salary?.basicDa);
  i.hra = num(t.salary?.hraReceived);
  i.conveyance = num(t.salary?.conveyance);
  i.variablePay = num(t.salary?.variablePay);
  i.employerNps = num(t.employer?.npsContribution);
  // the profile always stores the whole package, so a bonus paid on top of the gross adds to it rather than coming out of the special allowance
  const onTop = !!t.salary?.variableOnTop;
  i.otherAllowances = Math.max(0, num(t.salary?.gross) - i.basic - i.hra - i.conveyance - (onTop ? 0 : i.variablePay) - i.employerNps - i.esop);
  i.employerPf = Math.max(0, num(t.employer?.totalRetirementContribution) - i.employerNps);
  // no salary on the form means no package: gratuity is a share of Basic and must not outlive it
  if (!(num(t.salary?.gross) > 0)) for (const k of Object.keys(i)) i[k] = 0;
  if (t.salary && 'variableOnTop' in t.salary) out.tax.bonusOnTop = onTop && i.variablePay > 0;
  i.ctc = ctcHeadline(out);
  out.tax.fy = t.fy || out.tax.fy;
  out.tax.ageBand = t.ageBand || out.tax.ageBand;
  out.tax.s80cUsed = num(t.deductions?.s80c);
  out.tax.nps1bUsed = num(t.deductions?.nps1b);
  out.tax.s80dUsed = num(t.deductions?.healthSelf); // parents' cover stays with the tax form
  out.tax.professionalTax = num(t.salary?.professionalTax);
  if (t.salary?.variablePayoutPct != null && t.salary.variablePayoutPct !== '') out.tax.bonusPayoutPct = Math.min(300, Math.max(0, num(t.salary.variablePayoutPct)));
  // home-loan interest typed on the form is kept only when no self-occupied loan is listed (a listed loan's schedule wins)
  if (!out.loans.some((l) => l.type === 'home' && l.propertyUse === 'self_occupied')) out.tax.homeLoanInterest = num(t.houseProperty?.selfOccupiedInterest);
  if (t.incomeType === 'salary' || t.incomeType === 'business' || t.incomeType === 'both') out.person.employment = t.incomeType === 'salary' ? 'salaried' : t.incomeType === 'business' ? 'self_employed' : 'both';
  if (t.business) { const b = t.business; out.business = { receipts: num(b.receipts), kind: b.kind === 'business' ? 'business' : 'profession', presumptive: b.presumptive !== false, digitalSharePct: Math.max(0, Math.min(100, num(b.digitalSharePct) || (b.digitalSharePct === undefined ? 100 : 0))), expenses: num(b.expenses), tds: num(b.tdsDeducted) }; }
  if (t.salary?.city) { out.location.city = t.salary.city; out.location.metro = METRO_CITIES.includes(t.salary.city); }
  const rent = num(t.salary?.rentPaid);
  out.location.rentPaid = rent;
  if (rent > 0) out.location.housing = 'rent';
  return out;
}

/**
 * Start over on pay: the salary split, the deductions the tax and salary pages own, rent and the regime
 * go back to empty; professional tax and the city (settings, not amounts), loans, savings and goals stay.
 */
export function clearSalary(p) {
  const out = migrateProfile(p);
  for (const k of Object.keys(out.income)) out.income[k] = 0;
  Object.assign(out.tax, { regime: 'new', s80cUsed: 0, s80dUsed: 0, nps1bUsed: 0, otherDeductions: 0, homeLoanInterest: 0, bonusPayoutPct: 100, bonusOnTop: false });
  out.location.rentPaid = 0;
  out.inhand = emptyProfile().inhand;
  return out;
}

/** Write-back from the in-hand salary calculator: its settings plus the breakdown it computed. */
export function fromSalaryStore(p, st, r) {
  const num = (v) => (Number.isFinite(+v) ? +v : 0);
  const out = migrateProfile(p);
  out.income = {
    ctc: num(r.ctc), basic: num(r.basic), hra: num(r.hra), conveyance: num(r.conveyance), variablePay: num(r.variable), otherAllowances: num(r.special),
    employerNps: num(r.employerNps), employerPf: num(r.employerPf), gratuity: num(r.gratuity), esop: out.income.esop,
  };
  out.income.otherAllowances = Math.max(0, out.income.otherAllowances - out.income.esop);
  out.tax.bonusOnTop = (st.variableInCtc === 'top' || st.variableInCtc === false) && out.income.variablePay > 0;
  out.income.ctc = ctcHeadline(out);
  if (st.regime === 'old' || st.regime === 'new') out.tax.regime = st.regime;
  out.tax.ageBand = st.ageBand || out.tax.ageBand;
  out.tax.s80cUsed = num(st.other80c);
  out.tax.nps1bUsed = num(st.nps1b);
  out.tax.s80dUsed = num(st.healthSelf);
  if (st.professionalTax != null) out.tax.professionalTax = num(st.professionalTax);
  if (st.variablePayoutPct != null && st.variablePayoutPct !== '') out.tax.bonusPayoutPct = Math.min(300, Math.max(0, num(st.variablePayoutPct)));
  if (st.city) { out.location.city = st.city; out.location.metro = METRO_CITIES.includes(st.city); }
  out.location.rentPaid = num(st.rentPaid);
  if (out.location.rentPaid > 0) out.location.housing = 'rent';
  return out;
}

/** Write-back from the EMI calculator: the first loan (created if there is none). */
export function fromLoanInputs(p, { principal, ratePct, years }) {
  const out = migrateProfile(p);
  const loan = out.loans[0] || { type: 'home', outstanding: 0, rate: 0, remainingMonths: 0, emi: 0, propertyUse: out.location.housing === 'own' ? 'self_occupied' : 'none' };
  loan.outstanding = Math.max(0, +principal || 0);
  loan.rate = Math.max(0, +ratePct || 0);
  loan.remainingMonths = Math.max(0, Math.round((+years || 0) * 12));
  loan.emi = emiFor(loan.outstanding, loan.rate, loan.remainingMonths);
  out.loans[0] = loan;
  return out;
}

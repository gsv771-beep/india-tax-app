/**
 * "Karthik forgot his US shares in his tax return": foreign assets left out of Schedule FA, and what fixing it
 * costs before and after 31 December 2026. Three cases: shares bought from taxed salary (FAST-DS Category B,
 * a ₹1 lakh fee against ₹10 lakh penalties), untaxed money abroad (Category A, 60% against 120%), and a
 * returning NRI who only needs a revised return. Rules from the Finance Act 2026 (FAST-DS, the revised-return
 * change, the Black Money Act amendment) and the CBDT's FAST-DS FAQs and Supplementary FAQs. No engine: the
 * arithmetic is the scheme's own, checked below; if the copy and the sums disagree, the build stops.
 *   node articles/foreign-assets/build.mjs   ->   public/articles/foreign-assets/index.html
 */
import { inr, lakh, footnotes, page, write } from '../lib/page.mjs';

// ---------------------------------------------------------------- the scheme's numbers
const RATE = 94.6543;                 // ₹ per US dollar, the RBI reference rate of 30 March 2026 the CBDT adopts (Supplementary FAQ 55)
const FEE_B = 100000;                 // Category B: one fee for every asset and every year (s.133 Table Sl. 2; Supplementary FAQ 82, 83)
const CAP_A = 1e7, CAP_B = 5e7;       // ₹1 crore and ₹5 crore
const PENALTY = 1000000;              // Black Money Act s.42 / s.43
const SHIELD = 2000000;               // ₹20 lakh: no s.42/43 penalty from 1 Oct 2024, no prosecution (Finance Act 2026)
const usd = (d) => Math.round(d * RATE);

// Karthik: RSUs from his employer's US parent, taxed as salary at every vest, never in Schedule FA
const K_USD = 60000, K_YEARS_SHUT = 2;                     // AY 2024-25 and 2025-26 can no longer be revised
const kValue = usd(K_USD), kExposure = K_YEARS_SHUT * PENALTY;
// Ananya: freelance fees paid into a US account, never offered to tax; the account's value is every deposit ever made
const A_USD = 20000;
const aValue = usd(A_USD), aTax = Math.round(aValue * 0.3), aFast = 2 * aTax, aBma = aTax + 3 * aTax;
// Meera: back from the US in FY 2025-26, her US account opened while she was a non-resident
const M_USD = 30000, mValue = usd(M_USD);
// Priya: US stocks bought through an Indian app since 2022 with salary sent under the LRS; dividends never reported
const P_USD = 8000, P_DIV_USD = 300;                       // portfolio on 31 March 2026; dividends in the years she can no longer revise
const pValue = usd(P_USD), pDiv = usd(P_DIV_USD), pDivA = 2 * Math.round(pDiv * 0.3), pFast = FEE_B + pDivA;

const expect = { kValue: 5679258, kExposure: 2000000, aValue: 1893086, aTax: 567926, aFast: 1135852, aBma: 2271704, mValue: 2839629, pValue: 757234, pDiv: 28396, pDivA: 17038, pFast: 117038 };
const got = { kValue, kExposure, aValue, aTax, aFast, aBma, mValue, pValue, pDiv, pDivA, pFast };
for (const key of Object.keys(expect)) if (got[key] !== expect[key]) throw new Error(`${key}: sums ${got[key]}, copy ${expect[key]}`);
if (!(kValue > SHIELD && kValue <= CAP_B && aValue <= CAP_A && mValue > SHIELD && pValue <= SHIELD)) throw new Error('a case no longer sits where the story puts it');

const { notes, mark } = footnotes();
const r = (x) => inr(x);
const FA = 'CBDT, FAQs on the Foreign Assets of Small Taxpayers Disclosure Scheme, 2026';
const SFA = 'CBDT, Supplementary FAQs on FAST-DS, 2026';
const fWindow = mark(`${FA}, Q2, Q3 and Q10: the scheme came into force on 16 August 2026 and “no declaration can be filed after” 31 December 2026. It is Chapter IV (sections 130 to 144) of the Finance Act, 2026, with the FAST-DS Rules, 2026 (CBDT Notification 114/2026 of 14 August 2026).`);
const fRevised = mark('Finance Act, 2026: section 139(5) of the Income-tax Act, 1961 now allows a revised return until the end of the assessment year (31 March 2027 for AY 2026-27), and the new section 234-I charges ₹1,000 (total income up to ₹5 lakh) or ₹5,000 for a revision made after 31 December. The belated return under section 139(4) still closes on 31 December 2026.');
const fWho = mark('Schedule FA is filled in by a resident who is ordinarily resident (ROR). A non-resident or a “resident but not ordinarily resident” leaves it blank. It is in ITR-2 and ITR-3; ITR-1 and ITR-4 cannot be used by anyone with an asset abroad.');
const fCal = mark('For AY 2026-27 Schedule FA asks for assets held at any time in the calendar year 1 January to 31 December 2025, not the financial year. It asks for the peak and closing values and the income from each.');
const fBma = mark('Black Money (Undisclosed Foreign Income and Assets) and Imposition of Tax Act, 2015: s.43 (return filed, asset left out) and s.42 (no return filed though an asset abroad was held) carry a penalty of ₹10 lakh. The CBDT’s Supplementary FAQ 66 describes it as “₹10,00,000 for each asset”. Wilful omission can be prosecuted under ss.49 and 50.');
const fShield = mark(`Since 1 October 2024 (Finance (No. 2) Act, 2024) the ₹10 lakh penalty does not apply where the assets abroad, other than immovable property, come to ₹20 lakh or less; the Finance Act, 2026 added immunity from prosecution with retrospective effect from the same date. ${SFA}, Q67, says such an account funded from disclosed money needs no FAST-DS declaration.`);
const fCatB = mark(`${FA}, Q12, Q16 and Q19; ${SFA}, Q82 and Q83: Category B covers assets bought from income already taxed in India, or bought while a non-resident, that were not shown in Schedule FA. One fee of ₹1 lakh covers every such asset and every year, if their value comes to ₹5 crore or less.`);
const fValue = mark(`${FA}, Q4, Q24 and Q35; ${SFA}, Q55: values are taken on 31 March 2026, listed shares at the average of that day’s high and low (or cost, if higher), converted at ₹94.6543 to the dollar, the RBI rate of 30 March 2026.`);
const fCatA = mark(`${FA}, Q15, Q17 and Q18: Category A covers foreign income never offered to tax and assets bought with it, up to ₹1 crore in all. The charge is 30% tax plus an equal amount, 60% in all. ${SFA}, Q66: assessed under the Black Money Act instead, the same money attracts 30% tax and a 90% penalty, 120% in all.`);
const fDeposits = mark(`${FA}, Q29 and Q30: a foreign bank account is valued as the sum of every deposit since it was opened (re-deposits of money withdrawn from the same account are left out), not its balance.`);
const fNoFtc = mark(`${SFA}, Q87: foreign tax credit (DTAA relief) cannot be set against the FAST-DS amount; it is allowed only in the income tax return of the year.`);
const fMeera = mark(`${SFA}, Q68, works through exactly this case (account funded while non-resident, first resident year FY 2025-26, interest not reported) and says a revised return for AY 2026-27 filed by 31 March 2027, showing the interest and the account in Schedule FA, “will be treated as sufficient compliance” under the Black Money Act.`);
const fPay = mark(`${FA}, Q40 to Q46: after Form 1 the department sends the amount in Form 2 within a month; it is paid within two months, or two more with 1% simple interest a month, then reported in Form 3, and Form 4 certifies it. ${SFA}, Q84 to Q86: one consolidated Form 1; it can be filed again until Form 2 is issued, not after.`);
const fNot = mark(`${FA}, Q50: the scheme does not cover proceeds of crime under money-laundering proceedings, or any year whose Black Money Act assessment is already complete. ${SFA}, Q88: a search or survey alone does not shut it.`);
const fApp = mark('Shares bought through an Indian app are held for you, as beneficial owner, by a US broker that acts as custodian (DriveWealth and Alpaca are the common ones), so they are assets located outside India. Units of an Indian mutual fund or fund of funds that invests in US shares are Indian assets and do not go in Schedule FA.');
const fDiv = mark('India–US tax treaty, Article 10: the US withholds 25% on dividends paid to an Indian resident individual who has filed a W-8BEN. India taxes the full dividend at your slab and allows credit for the US tax (s.90, Income-tax Act, 1961), claimed on Form 67, filed with the return.');
const fGain = mark('Shares not listed in India are long-term after 24 months and taxed at 12.5% without indexation (s.112, for transfers from 23 July 2024); held for less, the gain is taxed at your slab. The US does not tax an Indian resident’s gains on US shares.');
const fShieldOld = mark('The ₹20 lakh limit came in from 1 October 2024. Before that, the only exception to the ₹10 lakh penalty was bank accounts with an aggregate balance of up to ₹5 lakh, so a brokerage account was never covered. Whether the new limit protects a return for an earlier year when the penalty order is passed now is not settled.');
const fNext = mark('From tax year 2026-27 returns are filed under section 263 of the Income-tax Act, 2025: ITR-1 and ITR-2 by 31 July (Budget speech 2026, para 109), a belated return within nine months of the end of the tax year, and a revised return within twelve months, with a fee after nine (Finance Act, 2026, amending s.263(5) and s.428). The forms for tax year 2026-27, which will fix the period Schedule FA covers, had not been notified when this was written.');
const fFatca = mark('The US exchanges account information with India under the FATCA agreement of 2015; most other countries do so under the OECD’s Common Reporting Standard.');
const fAeoi = mark('Finance Bill 2026, Memorandum explaining the provisions: “information received under the Automatic Exchange of Information framework indicates non-disclosure of foreign financial assets by a significant number of PAN holders.”');

const body = `
  <p class="lead">Karthik works in Bengaluru for the Indian arm of an American software company. Since 2023 part of his pay has come as shares of the US parent, held for him in a US brokerage account. Every vest shows up in his Form 16 and he pays tax on it as salary. What he never did was list the shares in his income tax return, on the page called Schedule FA. He had never heard of it.</p>
  <p>On 31 March 2026 his shares were worth $${K_USD.toLocaleString('en-IN')}, about <b>${lakh(Math.round(kValue / 1000) * 1000)}</b>. The money was taxed. Leaving them out can still draw a ₹10 lakh penalty for each return, and two of his returns can no longer be corrected.</p>
  <p>Until 31 December 2026 he can settle all of it for <b>${r(FEE_B)}</b>.${fWindow}</p>

  <h2>What 31 December actually is</h2>
  <p>Three different deadlines get blurred into one. Only two of them end on 31 December.</p>
  <table class="cities labels"><thead><tr><th scope="col">If you</th><th scope="col">Do this</th><th scope="col">By</th></tr></thead><tbody>
    <tr class="hi"><td>Left a foreign asset out of earlier years’ returns</td><td>FAST-DS declaration (Form 1)</td><td>31 Dec 2026, final</td></tr>
    <tr><td>Never filed your return for FY 2025-26</td><td>Belated return, with late fee</td><td>31 Dec 2026</td></tr>
    <tr><td>Filed for FY 2025-26 but left the asset out</td><td>Revised return</td><td>Free to 31 Dec 2026; ${r(5000)} fee to 31 Mar 2027</td></tr>
  </tbody></table>
  <p class="note">FY 2025-26 is assessment year 2026-27, the return most people filed in July 2026.</p>
  <p>The revised return used to close on 31 December too. The Finance Act, 2026 pushed it to 31 March, with a fee of ₹1,000 if your income is up to ₹5 lakh and ₹5,000 above that for revising after 31 December.${fRevised} So for the latest year, 31 December is the last <i>free</i> day. For every year before it, 31 December is the last day of the cheap way out.</p>

  <h2>Who has to fill in Schedule FA</h2>
  <p>Every resident who held anything abroad at any time in the year: shares and RSUs from an overseas employer, a bank account from student days, a US brokerage account bought through the remittance scheme, foreign life insurance, a flat in Dubai, a loan to a friend abroad, even signing authority over an account. There is no minimum. A ₹2,000 balance still goes in.${fWho}</p>
  <p>Two things catch people. It runs on the <b>calendar year</b>: the return for FY 2025-26 asks for what you held between January and December 2025.${fCal} And it is not about income. Karthik’s shares paid no dividend, he sold nothing, and the schedule still wanted them.</p>
  <p>The department is not guessing. Banks and brokers abroad report Indian residents’ accounts every year under the automatic exchange of information, and the government says that data shows “a significant number of PAN holders” leaving assets out.${fAeoi}</p>

  <h2>Karthik: taxed money, one fee</h2>
  <p>Left out of a return, a foreign asset costs <b>₹10 lakh</b> under the Black Money Act, whether or not any tax was dodged.${fBma} Karthik’s shares were first his in 2023, so they belonged in the returns for AY 2024-25, 2025-26 and 2026-27. The last can still be revised. The first two cannot.</p>
  <p>The ₹20 lakh relief does not save him. Since October 2024 there is no penalty, and no prosecution, if everything you hold abroad other than property comes to ₹20 lakh or less.${fShield} His shares are worth well over that.</p>
  <p>FAST-DS has a category for exactly him: assets bought from income already taxed in India, or bought while a non-resident, and never shown in Schedule FA. The charge is one fee of ${r(FEE_B)}, for every such asset and every year together, as long as they are worth ₹5 crore or less on 31 March 2026.${fCatB}</p>
  <table class="cities labels"><thead><tr><th scope="col">Karthik’s shares, $${K_USD.toLocaleString('en-IN')}</th><th scope="col">Cost</th></tr></thead><tbody>
    <tr><td>Value for the scheme on 31 March 2026${fValue}</td><td>${r(kValue)}</td></tr>
    <tr><td>Penalty if the department finds the two closed years first</td><td>up to ${r(kExposure)}</td></tr>
    <tr class="hi"><td>FAST-DS, Category B, all years</td><td>${r(FEE_B)}</td></tr>
  </tbody></table>
  <p>The declaration buys immunity from further tax, penalty and prosecution under the Black Money Act for everything declared, up to FY 2025-26. He can also revise his AY 2026-27 return now, free, so the schedule is right going forward; it costs him nothing extra.</p>

  <div class="figure"><div class="big">${r(kExposure - FEE_B)}</div><span class="cap">what Karthik avoids risking by paying ${r(FEE_B)} before 31 December</span></div>

  <h2>Ananya: money that was never taxed</h2>
  <p>Ananya freelanced for an American client from 2022 to 2024, while living in Pune. The client paid into a US bank account; she never showed the fees in India. Deposits over the years came to $${A_USD.toLocaleString('en-IN')}.</p>
  <p>That is undisclosed foreign income, FAST-DS Category A, open up to ₹1 crore. It costs 30% tax and the same again in place of penalty: 60%. Assessed under the Black Money Act instead, it is 30% tax and a 90% penalty: 120%.${fCatA}</p>
  <table class="cities labels"><thead><tr><th scope="col">Ananya’s account</th><th scope="col">Amount</th></tr></thead><tbody>
    <tr><td>Value: every deposit since it was opened, not today’s balance${fDeposits}</td><td>${r(aValue)}</td></tr>
    <tr><td>Tax at 30%</td><td>${r(aTax)}</td></tr>
    <tr class="hi"><td>FAST-DS, Category A (60%)</td><td>${r(aFast)}</td></tr>
    <tr><td>If assessed under the Black Money Act (120%)</td><td>${r(aBma)}</td></tr>
  </tbody></table>
  <p>The trap is the valuation. A bank account counts every deposit ever made, so an account she drained to $3,000 is still valued at $${A_USD.toLocaleString('en-IN')}. And any US tax already withheld cannot be set off against the 60%.${fNoFtc} It is expensive. It is half the alternative, and it ends the matter.</p>

  <h2>Meera: only the latest year</h2>
  <p>Meera came back from the US and became a resident in FY 2025-26. Her US account, about ${lakh(Math.round(mValue / 1000) * 1000)}, was filled from salary earned while she was a non-resident, so the money itself is not taxable here. Her July 2026 return left out the account and its interest.</p>
  <p>She does not need FAST-DS. Her only resident year is FY 2025-26, and that return can still be revised: free until 31 December, ${r(5000)} until 31 March 2027. The CBDT’s own FAQ works through her case and says a revised return showing the interest and the account is enough.${fMeera}</p>

  <h2>Priya: US stocks on an app</h2>
  <p>Priya, in Hyderabad, has bought US shares and ETFs through an Indian investing app since 2022, sending money from her salary under the Liberalised Remittance Scheme. The app is Indian. The shares are not: a US broker holds them for her, so they belong in Schedule FA, even a fractional share.${fApp} On 31 March 2026 they were worth $${P_USD.toLocaleString('en-IN')}, about ${lakh(Math.round(pValue / 1000) * 1000)}. She has never put them in a return, or the small dividends they pay.</p>
  <p>The shares are the easy part. The money she invested was taxed salary, and the total is under ₹20 lakh with no property, so from October 2024 there is no ₹10 lakh penalty and no prosecution for leaving them out. The income is the harder part, because the ₹20 lakh relief covers the missing schedule, not untaxed income. The US kept 25% of each dividend, but India taxes the whole dividend at her slab and gives credit for the US tax.${fDiv} Every dividend she left out is foreign income that was never offered to tax.</p>
  <table class="cities labels"><thead><tr><th scope="col">Priya’s choices</th><th scope="col">Cost</th></tr></thead><tbody>
    <tr class="hi"><td>Revise the FY 2025-26 return: Schedule FA, the dividends, Form 67 for the US tax</td><td>Free to 31 Dec, then ${r(5000)}, plus the small extra tax</td></tr>
    <tr><td>Also settle the closed years: FAST-DS Category B for the shares, Category A on $${P_DIV_USD} of old dividends (${r(pDiv)} at 60%)</td><td>${r(FEE_B)} + ${r(pDivA)} = ${r(pFast)}</td></tr>
  </tbody></table>
  <p>The revision is the must. The ${r(pFast)} is the price of certainty for 2022 to 2024. Before October 2024 the penalty spared only bank accounts up to ₹5 lakh, never a brokerage account, and nobody yet knows whether the new ₹20 lakh limit reaches back.${fShieldOld} One Form 1 can carry both categories. On a portfolio this size the risk is small and the certainty expensive. Decide this week; after 31 December the option is gone.</p>
  <p><b>If you first bought after 31 March 2026</b>, there is nothing to do by 31 December. (Bought in January to March 2026? Any dividend in those months is FY 2025-26 income and belongs in this year’s return.) The shares and any dividends go in the return for tax year 2026-27, under the new Income-tax Act, due by 31 July 2027 for most salaried people. A missed asset or dividend can be fixed by a revised return until 31 March 2028, free until 31 December 2027.${fNext} When you sell, a gain on shares held more than 24 months is taxed at 12.5%; sooner, at your slab.${fGain} And assume the department knows: US brokers’ accounts reach India every year.${fFatca}</p>

  <h2>Doing it</h2>
  <p><b>FAST-DS</b>: Form 1 on the e-filing portal, one form for everything, with proof of how each asset was bought and a valuation report where one is needed. The department replies with the amount (Form 2); you pay within two months, or within four with 1% interest a month, and report the payment (Form 3).${fPay} Filing by 31 December is what matters; the money can follow.</p>
  <p><b>Revised return</b>: file the return again for AY 2026-27 with Schedule FA filled in, any foreign income added, and Form 67 for foreign tax credit if tax was withheld abroad.</p>
  <p><b>Who cannot use the scheme</b>: anyone above the ₹1 crore or ₹5 crore limits, money tied to money-laundering proceedings, and years where a Black Money Act assessment is already finished.${fNot} Above the limits, talk to a chartered accountant this week, not in January.</p>

  <section class="box" aria-label="Which fix is yours">
    <div class="box-head"><b>Which fix is yours</b><span>The scheme’s own arithmetic</span></div>
    <div class="box-body">
      <div class="fields">
        <label>Where did the money come from?<select id="f-src"><option value="taxed" selected>Taxed in India, or earned while a non-resident</option><option value="untaxed">Never taxed in India</option></select></label>
        <label>Value on 31 March 2026 (₹) <small>for a bank account, every deposit ever made</small><input id="f-val" inputmode="numeric" value="${(Math.round(kValue / 1000) * 1000).toLocaleString('en-IN')}"></label>
        <label>Which returns left it out?<select id="f-years"><option value="earlier" selected>Earlier years too</option><option value="latest">Only FY 2025-26</option></select></label>
        <label>Did you file for FY 2025-26?<select id="f-filed"><option value="yes" selected>Yes</option><option value="no">No</option></select></label>
        <label>Any property abroad among it?<select id="f-prop"><option value="no" selected>No</option><option value="yes">Yes</option></select></label>
        <label>Your total income (₹ a year)<input id="f-inc" inputmode="numeric" value="25,00,000"></label>
      </div>
      <div id="f-out" aria-live="polite"></div>
    </div>
  </section>

  <p class="share-end">Know someone with RSUs or an old account abroad? <button type="button" class="share-btn" data-share>Share</button></p>`;

const sources = [
  'Law: the Finance Act, 2026 (Chapter IV, the Foreign Assets of Small Taxpayers Disclosure Scheme, 2026; the amended section 139(5) and new section 234-I of the Income-tax Act, 1961; the amendment of sections 49 and 50 of the Black Money Act), the Budget speech of 1 February 2026 (paras 111, 112 and 120), and the FAST-DS Rules, 2026 (CBDT Notification 114/2026).',
  'CBDT, FAQs on FAST-DS (Q1 to Q50) and Supplementary FAQs (Q51 to Q93), incometaxindia.gov.in. Question numbers are in the notes.',
  `Figures: dollars converted at ₹${RATE}, the rate the CBDT fixes for the scheme. Karthik’s shares $${K_USD.toLocaleString('en-IN')}, two closed years at ₹10 lakh each. Ananya’s deposits $${A_USD.toLocaleString('en-IN')}, all from income never taxed in India. Meera’s account $${M_USD.toLocaleString('en-IN')}, funded while she was a non-resident. Priya’s portfolio $${P_USD.toLocaleString('en-IN')}, bought with taxed salary, with $${P_DIV_USD} of dividends in years that can no longer be revised.`,
  'The penalty is a maximum the officer can levy, not an automatic bill, and courts have differed on how it counts across years. Your own facts decide your route; the scheme’s forms ask for proof of how each asset was bought.',
];

const SLUG = 'foreign-assets';
const title = `Karthik forgot his US shares in his tax return. Fixing it by 31 December costs ${r(FEE_B)}`;
write(SLUG, page({
  slug: SLUG, published: '2026-12-24', section: 'tax',
  title,
  description: `Foreign assets left out of Schedule FA: FAST-DS closes on 31 December 2026. ${r(FEE_B)} settles taxed RSUs and accounts worth up to ₹5 crore, against ₹10 lakh penalties; untaxed money pays 60% instead of 120%. Revised returns for AY 2026-27 now run to 31 March 2027.`,
  kicker: 'The honest math · Tax',
  headline: title,
  deck: `Leaving a foreign asset out of the return is a ₹10 lakh penalty, even when every rupee was taxed. A one-time scheme settles it for a flat fee or 60% of untaxed money. It shuts on 31 December, and nothing in the law extends it.`,
  byline: '<span><b>TaxCompass desk</b> · From the Finance Act 2026 and the CBDT’s FAQs</span><span>AY 2026-27</span>',
  body,
  madeUp: 'Karthik, Ananya, Meera and Priya are made up; every rule is from the Finance Act, 2026 and the CBDT’s FAST-DS FAQs, and every figure is the scheme’s own arithmetic. Not advice: with more than a few lakh abroad or money that was never taxed, have a chartered accountant read your facts before you file.',
  notes,
  sources,
  more: [{ href: '/articles/labour-codes/', title: 'The labour code took ₹6,547 a month off Neha’s salary. She is better off for it' }, { href: '/articles/tax-regime/', title: 'Without rent, the old tax regime can’t win' }],
  script: `const RATE = ${RATE}, FEE_B = ${FEE_B}, CAP_A = ${CAP_A}, CAP_B = ${CAP_B}, PENALTY = ${PENALTY}, SHIELD = ${SHIELD};
// today in India, as YYYY-MM-DD, so the deadlines turn over at Indian midnight
const today = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
const fastOpen = today <= '2026-12-31', freeRevise = today <= '2026-12-31', revise = today <= '2027-03-31';
function paint() {
  const src = $('f-src').value, val = amount($('f-val').value), years = $('f-years').value, filed = $('f-filed').value === 'yes', prop = $('f-prop').value === 'yes', inc = amount($('f-inc').value);
  if (!(val > 0 && val < 1e12) || !(inc >= 0)) { $('f-out').innerHTML = '<p class="warn">Fill in the value on 31 March 2026 and your income.</p>'; return; }
  const fee234 = inc > 500000 ? 5000 : 1000;
  const shielded = !prop && val <= SHIELD;
  const out = [];
  let verdict;
  if (years === 'latest') {
    if (filed) {
      verdict = revise ? 'Revise your FY 2025-26 return: ' + (freeRevise ? 'free until 31 December 2026, then ' + inr(fee234) + ' until 31 March 2027.' : inr(fee234) + ' fee, until 31 March 2027.') : 'The revised return for FY 2025-26 has closed. Talk to a chartered accountant about an updated return.';
    } else {
      verdict = freeRevise ? 'File a belated return for FY 2025-26 by 31 December 2026, with Schedule FA filled in; the late fee is ' + inr(fee234) + '.' : 'The belated return for FY 2025-26 has closed. Talk to a chartered accountant about an updated return.';
    }
    if (src === 'untaxed') out.push('Add the foreign income to the return and pay the tax on it at your slab, with interest.');
    if (shielded) out.push('Under ₹20 lakh with no property: no ₹10 lakh penalty and no prosecution, but the schedule is still required, and untaxed income is still taxed.');
  } else if (!fastOpen) {
    verdict = 'FAST-DS closed on 31 December 2026. Talk to a chartered accountant.';
  } else if (src === 'taxed') {
    if (val <= CAP_B) {
      verdict = 'FAST-DS Category B: ' + inr(FEE_B) + ', one fee for every asset and every year. File Form 1 by 31 December 2026.';
      out.push(shielded ? 'Under ₹20 lakh with no property: no penalty from 1 October 2024. Before that only bank accounts up to ₹5 lakh were spared, and whether the new limit reaches back is not settled.' : 'Without it, each return that left the asset out can draw a penalty of up to ' + inr(PENALTY) + '.');
    } else verdict = 'Above ₹5 crore, so FAST-DS is not open to you. Talk to a chartered accountant this week.';
  } else {
    if (val <= CAP_A) {
      const tax = Math.round(val * 0.3);
      verdict = 'FAST-DS Category A: ' + inr(2 * tax) + ' (30% tax plus the same again). File Form 1 by 31 December 2026.';
      out.push('Assessed under the Black Money Act, the same money would cost about ' + inr(4 * tax) + ' (30% tax and a 90% penalty). Foreign tax already withheld cannot be set off.');
    } else verdict = 'Above ₹1 crore, so FAST-DS is not open to you. Talk to a chartered accountant this week.';
  }
  if (years === 'earlier' && filed && revise && fastOpen) out.push('You can also revise your FY 2025-26 return so the schedule is right going forward' + (freeRevise ? ', free until 31 December.' : '.'));
  $('f-out').innerHTML = '<p class="verdict">' + verdict + '</p>' + out.map((s) => '<p class="warn">' + s + '</p>').join('')
    + '<p class="warn">Value in dollars? Multiply by ' + RATE + ', the rate the CBDT fixed for the scheme.</p>';
}
document.querySelectorAll('.box input, .box select').forEach((e) => e.addEventListener('input', () => { used(); paint(); }));
paint();`,
}));
console.log('article written:', JSON.stringify(got));

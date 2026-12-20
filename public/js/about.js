import { feedbackWallCard } from './feedback-wall.js';
import { el, setChildren, loadJSON } from './util.js';


export function initAbout({ rates, schemes, capgains }) {
  const wallSlot = el('div');
  feedbackWallCard().then((card) => { if (card) { wallSlot.replaceChildren(card); if (location.hash === '#what-people-say') card.scrollIntoView({ block: 'start' }); } });
  const body = document.getElementById('about-body');
  const fundStamp = el('span', {}, 'loading…');
  loadJSON('/data/mf_returns.json').then((d) => { fundStamp.textContent = `${d._meta.fund_count} open-ended funds, NAV as of ${d._meta.nav_as_of}, source ${d._meta.source}`; }).catch(() => { fundStamp.textContent = 'not available in this build'; });

  const sources = Object.entries(rates.primary_sources || {}).map(([k, url]) => el('li', {}, [el('a', { href: url, target: '_blank', rel: 'noopener' }, k.replace(/_/g, ' ')), ' ']));

  setChildren(body, [
    section('What this is', [
      el('p', {}, 'TaxCompass India is a free, independent tool for salaried and self-employed people in India. It compares the old and new income tax regimes line by line, helps plan loans, investments, home buying and capital gains, and explains the National Pension System in plain language. It is built and maintained by an individual, not a company, bank or fund house, and it earns nothing from anything you do here.'),
      el('p', {}, 'It is not tax, legal or investment advice, and it is not a substitute for a chartered accountant. Its job is to make the conversation with your CA or adviser shorter and better informed.'),
    ]),
    section('How the numbers are computed', [
      el('p', {}, 'Every rate, slab, threshold and cap lives in structured data files that the calculators read; nothing is estimated from prose. The tax engine follows the statutory order of operations: income head by head, the house property loss rules, brought-forward losses, Chapter VI-A deductions against slab income only, special-rate income kept separate, the rebate against slab-rate tax only, marginal relief, surcharge with the 15% cap on capital gains and dividends, and cess last.'),
      el('ul', {}, [
        'Marginal relief on the new-regime rebate is applied to slab-rate tax only; tax on capital gains is never rebated.',
        'For residents, unused basic exemption is set against short-term equity gains first, then long-term equity gains, then other long-term gains.',
        'The 15% surcharge cap on dividend income is approximated in proportion to the dividend share of slab income; this only matters above ₹2 crore.',
        'Employer contributions above ₹7.5 lakh are treated as a perquisite; the accretion on the excess is not modelled.',
        'Final tax payable is rounded to the nearest ₹10 (section 516 of the Income-tax Act, 2025; formerly 288B).',
        'HRA exemption: up to 50% of Basic in eight cities from FY 2026-27 (rule 279 of the Income-tax Rules, 2026): Bengaluru, Hyderabad, Pune and Ahmedabad joined Delhi, Mumbai, Kolkata and Chennai. FY 2025-26 uses the four. Everywhere else, 40%.',
        'One item still ships switched off pending confirmation: marginal relief on the old-regime rebate.',
      ].map((t) => el('li', {}, t))),
      el('p', {}, 'The engine is covered by regression tests that lock in the ten reference cases published with the data, plus break-even, calculator, capital gains and workbook tests. No build is deployed unless all of them pass.'),
    ]),
    section('Data and how fresh it is', [
      el('dl', { class: 'kv' }, [
        el('dt', {}, 'Tax rates and deductions'), el('dd', {}, `Compiled ${rates._meta.compiled_on} for FY 2025-26 (Income-tax Act 1961) and FY 2026-27 (Income-tax Act 2025), as amended by Finance Act 2026. Identical figures for both years; section numbers differ.`),
        el('dt', {}, 'NPS rules and returns'), el('dd', {}, `Compiled ${schemes._meta.compiled_on} from PFRDA circulars and published fund returns; exit and withdrawal rules reflect the 2025 liberalisation.`),
        el('dt', {}, 'Cost Inflation Index'), el('dd', {}, `Through FY ${Object.keys(capgains.cii).sort().pop()}. ${capgains._meta.cii_note}`),
        el('dt', {}, 'Mutual fund returns'), el('dd', {}, [fundStamp, '. Rebuilt monthly. Historical returns are shown to sanity-check assumptions, never as recommendations.']),
      ]),
    ]),
    section('Sources', [
      el('p', {}, 'Primary sources used for the tax data, as listed in the compilation notes:'),
      el('ul', { class: 'sources' }, sources),
      el('p', {}, 'Other sources: PFRDA for NPS; AMFI for mutual fund NAV history; CBDT notifications for the Cost Inflation Index. Where the compiled data marks an item as corroborated rather than verified, the app says so in the relevant place.'),
    ]),
    section('Privacy policy', [
      el('ul', {}, [
        'We collect nothing about you. There are no accounts, no sign-up, and no form that asks for your name, email or phone number.',
        'Calculator entries stay in your own browser, in its local storage, and are never sent anywhere. Excel workbooks and the profile file are made in your browser and saved straight to your device.',
        'Ask, the chat that used to open the site, was retired in December 2026; nothing you type anywhere on the site is now sent to an AI service. Figures Ask had kept in your browser are deleted the next time you open the site. Reports sent with its “Not right?” button before then are kept for up to 90 days from when they were sent and then deleted, as promised then.',
        'The "Your profile" panel at the top of every page is that same local storage, shown in one place so every tool can start from the same figures. Download it as a small file to move it to another browser and restore it there, or wipe it with one click. TaxCompass keeps no copy.',
        'If you choose to send feedback, it is anonymous: we keep your message, the rating and the page you were on, and a first name only if you type one. Feedback appears under "What people say" only if you ticked the box allowing it. A comment under an article is kept the same way (your comment, the article, and a first name if you type one) and is shown under that article straight away, as first name and initial; one with a link or contact details waits until we have read it, and we can remove any comment. A simple counter records aggregate usage (visits, calculations, downloads, and which Share button was tapped); it stores numbers, not people. The Share buttons are plain links: nothing from Facebook, X, LinkedIn or WhatsApp loads until you tap one.',
        'The site uses no advertising or tracking cookies. If aggregate visitor statistics are enabled, they come from Cloudflare Web Analytics, which does not use cookies or identify individuals.',
      ].map((t) => el('li', {}, t))),
    ]),
    section('Feedback and corrections', [
      el('p', {}, 'Found a mistake, a rule that changed, or something confusing? Use Send feedback at the bottom of any page. Corrections to rates or limits are especially welcome, with a link to the notification or circular if you have one.'),
    ]),
    wallSlot,
  ]);
  requestAnimationFrame(toSection);
}

function section(title, children) {
  // each section can be linked to: /about#privacy-policy, /about#what-this-is
  const id = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return el('div', { class: 'card about-section', id }, [el('h2', { style: 'margin-top:0' }, title), ...children]);
}
/** /about#privacy (the chat's "Privacy policy" link): the privacy section, once the page is drawn. */
function toSection() {
  const want = { '#privacy': 'privacy-policy' }[location.hash] || location.hash.slice(1);
  const target = want && document.getElementById(want);
  if (target && target.classList.contains('about-section')) target.scrollIntoView({ block: 'start' });
}
// a later visit by an in-app link: navigate() scrolls to the top first, so this runs just after it
window.addEventListener('taxcompass:navigate', (e) => { if (/^\/about#/.test((e.detail && e.detail.path) || '')) setTimeout(toSection, 60); });

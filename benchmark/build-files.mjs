// Writes the files to hand out: the questions to paste, the key, the site's answers, and the scoring sheet.
import { writeFileSync, readFileSync } from 'node:fs';
import { QUESTIONS } from './questions.mjs';
import { SITE_GRADES } from './site-grades.mjs';
import { GEMINI } from './gemini-grades.mjs';
import { CHATGPT } from './chatgpt-grades.mjs';
const site = JSON.parse(readFileSync(new URL('./site-answers.json', import.meta.url), 'utf8'));
const w = (f, s) => writeFileSync(new URL(f, import.meta.url), s);
w('01-questions-to-paste.md', `# TaxCompass benchmark: 50 questions

How to run them in ChatGPT and Gemini, so the comparison is fair:
- Start a **new chat** in each, with no custom instructions or memory about TaxCompass.
- Paste **one question at a time** (TaxCompass got each one on its own), or batches of 10 with: "Answer each question separately. Give the final figure clearly."
- Copy each final answer into the scoring sheet (04-scoring-sheet.csv), or paste all the answers back to me and I will grade them against the key.

${QUESTIONS.map((x) => `${x.id}. ${x.q}`).join('\n\n')}
`);
w('02-answer-key.md', `# Answer key

Worked out from the rules with a separate calculator (benchmark/key.mjs), not with the site's engine. FY 2026-27: slabs, rebate, surcharge, cess and standard deduction unchanged from FY 2025-26.

Scoring: a **figure** question is right if its final figure matches (within ₹10, or within the tolerance noted). A **rule** question is right if it states the key's point and does not contradict it.

${QUESTIONS.map((x) => `**${x.id}. ${x.area}** (${x.type})\n${x.q}\n- **Key:** ${x.key}\n- How: ${x.how}`).join('\n\n')}
`);
w('03-taxcompass-answers.md', `# TaxCompass answers (live site, 9 December 2026)

Each question asked as a new conversation. Score: **${Object.values(SITE_GRADES).filter(([g]) => g).length}/50**.

${QUESTIONS.map((x) => { const a = site.find((y) => y.id === x.id), [g, note] = SITE_GRADES[x.id]; return `**${x.id}. ${g ? '✅' : '❌'}** ${x.q}\n- Key: ${x.key}\n- TaxCompass: ${a.answer.replace(/\n+/g, ' / ')}${note ? `\n- Grading note: ${note}` : ''}`; }).join('\n\n')}
`);
const csv = (v) => `"${String(v).replace(/"/g, '""')}"`;
w('04-scoring-sheet.csv', ['id,area,type,question,key,taxcompass (1 right / 0 wrong),taxcompass note,chatgpt answer,chatgpt (1/0),gemini answer,gemini (1/0)',
  ...QUESTIONS.map((x) => [x.id, x.area, x.type, x.q, x.key, SITE_GRADES[x.id][0], SITE_GRADES[x.id][1], CHATGPT[x.id][0], CHATGPT[x.id][1], GEMINI[x.id][0], GEMINI[x.id][1]].map(csv).join(','))].join('\n') + '\n');
console.log('written');

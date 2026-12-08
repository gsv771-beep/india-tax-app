/**
 * Scores Ask on whole conversations (tests/ask-convos.mjs and, when present, ask-convos2.mjs), turn by turn,
 * the way the chat runs them: each answer's memory goes with the next question. Rules only (no AI), so the score
 * is the floor the site gives when the AI is out of quota.
 *
 *   node tools/ask-convos-eval.mjs            the score and every failing turn
 *   node tools/ask-convos-eval.mjs --quiet    the score only
 */
import { readFileSync, existsSync } from 'node:fs';
import { converse } from './ask-converse.mjs';

const sets = [['conversations', '../tests/ask-convos.mjs', 'CONVOS'], ['held-out conversations', '../tests/ask-convos2.mjs', 'CONVOS2']];
const quiet = process.argv.includes('--quiet');
for (const [name, file, key] of sets) {
  if (!existsSync(new URL(file, import.meta.url))) continue;
  const convos = (await import(file))[key];
  let turns = 0, good = 0, whole = 0;
  const fails = [];
  for (const [title, steps] of convos) {
    const answers = converse(steps.map(([q]) => q));
    let all = true;
    steps.forEach(([q, c], k) => {
      turns++;
      const t = answers[k];
      const miss = (c.has || []).filter((re) => !re.test(t)).map((re) => `missing ${re}`).concat((c.not || []).filter((re) => re.test(t)).map((re) => `has ${re}`));
      if (miss.length) { all = false; fails.push(`  [${title}] turn ${k + 1}: "${q}"\n      ${miss.join('; ')}\n      got: ${t.replace(/\s+/g, ' ').slice(0, 220)}`); } else good++;
    });
    if (all) whole++;
  }
  console.log(`${name}: ${good}/${turns} turns right, ${whole}/${convos.length} conversations right all the way through`);
  if (!quiet) console.log(fails.join('\n'));
}

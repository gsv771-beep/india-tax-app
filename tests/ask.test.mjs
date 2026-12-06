// The Ask feature: the rules reader on the question set, the answers' figures against the tax engine,
// the guard on the model's reading, and /api/ask with a stand-in model and database. No network.
import { readFileSync } from 'node:fs';
import { readQuestion, answerFor, fromModel, replyText, amountsIn, modelInput, extractionMessages, followUp, cleanContext } from '../public/js/ask-engine.js';
import { QUESTIONS, mismatches } from './ask-questions.mjs';
import { onRequestPost as askPost, _resetLimits } from '../functions/api/ask.js';
import { istDay } from '../functions/_lib.js';

let failures = 0;
const ok = (name, cond, detail = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? ' (' + detail + ')' : ''}`); if (!cond) failures++; };
const rates = JSON.parse(readFileSync(new URL('../public/data/tax_rates.json', import.meta.url), 'utf8'));
const glossary = JSON.parse(readFileSync(new URL('../public/data/glossary.json', import.meta.url), 'utf8'));
const ask = (q, i = readQuestion(q, glossary)) => answerFor(i, { rates, glossary });

// amounts
{
  const v = (s) => amountsIn(s).map((a) => a.value);
  ok('amounts: lakh, LPA, cr, k, commas', JSON.stringify([v('25 LPA'), v('1.2 crore'), v('80k'), v('₹12,00,000'), v('53L')]) === JSON.stringify([[2500000], [12000000], [80000], [1200000], [5300000]]));
  ok('amounts: a bare small number is not money', v('a 15% hike over 2 years').length === 0);
}

// the rules reader on every question in the set
for (const { q, expect } of QUESTIONS) {
  const bad = mismatches(readQuestion(q, glossary), expect);
  ok(`rules: ${q}`, !bad.length, bad.join(','));
}

// answers: figures straight from the engine
{
  const a = ask('Bonus pushed my salary to ₹53L — hit by the 10% surcharge under the New Regime. Any options left?');
  ok('53L: tax ₹13,12,740', a.text.includes('₹13,12,740'), a.text.slice(0, 200));
  ok('53L: marginal 34.32%', a.text.includes('34.32%'));
  ok('53L: surcharge ₹1,14,750', a.text.includes('₹1,14,750'));
  ok('53L: lists the corporate NPS lever', /corporate NPS/.test(a.text));
  ok('53L: says what does nothing in the new regime', /80C/.test(a.text) && /do nothing/.test(a.text));
  ok('53L: links to the card', a.links.some((l) => l.href === '/?ctc=5300000'));
}
{
  const a = ask('51 lakh salary marginal relief');
  ok('51L: gross surcharge, relief and what is paid, once each', a.text.includes('₹1,08,750') && a.text.includes('₹91,250') && a.text.includes('₹17,500 is paid'), a.text);
  ok('51L: no "includes a ₹17,500 surcharge" double count', !/includes a ₹17,500/.test(a.text));
}
{
  const a = ask('I want 2 lakh per month in hand, what CTC should I ask for?');
  ok('want 2L a month: CTC in both regimes, link to /?want=', /new regime/.test(a.text) && a.links.some((l) => l.href.startsWith('/?want=200000')), a.text);
}
ok('define: glossary text', ask('What is marginal relief?').text.length > 40);
ok('tool: links to the tool', ask('EMI on 50 lakh home loan for 20 years').links.length === 1);
{
  const a = ask('Which mutual fund should I buy?');
  ok('other: no fund named, says what it does answer', !/\b(fund|scheme)s? (to|you should) buy\b/i.test(a.text) && /salary|CTC|tax/i.test(a.text), a.text);
}

// the model's reading is checked against the question
{
  const q = 'got an offer of 32L, monthly take home?';
  const good = fromModel('{"intent":"salary","ctc":3200000,"focus":"inhand"}', q, glossary);
  ok('model: a correct reading is kept', good && good.intent === 'salary' && good.ctc === 3200000 && !good.via);
  const wrong = fromModel('{"intent":"salary","ctc":320000,"focus":"inhand"}', q, glossary);
  ok('model: a misread lakh falls back to the rules', wrong && wrong.via === 'rules' && wrong.ctc === 3200000, JSON.stringify(wrong));
  const made = fromModel('{"intent":"salary","ctc":4500000}', q, glossary);
  ok('model: an invented CTC falls back to the rules', made.via === 'rules' && made.ctc === 3200000);
  const pct = fromModel('{"intent":"salary","ctc":3200000,"hike_pct":20}', q, glossary);
  ok('model: an invented hike % is dropped', pct.hike_pct == null);
  const monthly = fromModel('{"intent":"salary","ctc":1800000,"focus":"tax"}', 'my monthly salary is 1.5 lakh, how much tax?', glossary);
  ok('model: a monthly salary times 12 is accepted', monthly.ctc === 1800000 && !monthly.via);
  ok('model: thinking is stripped, prose around the JSON ignored', fromModel('<think>hmm {"x":1}</think>Sure: {"intent":"tool","tool":"sip"} done', 'sip of 10k', glossary).tool === 'sip');
  ok('model: an unknown tool is "other"', fromModel('{"intent":"tool","tool":"crypto"}', 'bitcoin', glossary).intent === 'other');
  ok('model: says "other" where the rules see a tool, the rules win', fromModel('{"intent":"other"}', 'stamp duty on a flat in Pune', glossary).tool === 'home');
  ok('model: a yearly package read as ₹1.2 crore a month in hand goes to the rules', fromModel('{"intent":"ctc_for_inhand","monthly":12000000}', '1.2 crore package in hand per month', glossary).intent === 'salary');
  ok('model: "any options left" keeps the lower-the-tax answer', fromModel('{"intent":"salary","ctc":5300000,"focus":"surcharge"}', 'Bonus pushed my salary to ₹53L, hit by the surcharge. Any options left?', glossary).focus === 'lower');
  ok('model: "87A" names the rebate', fromModel('{"intent":"define","term":"87A"}', 'rebate under 87A?', glossary).term === 'Rebate under Section 87A / 156');
  ok('model: not JSON is null', fromModel('I cannot help', 'x', glossary) === null);
}

// reply shapes
ok('reply: {response: string}', replyText({ response: 'a' }) === 'a');
ok('reply: {response: object}', replyText({ response: { intent: 'other' } }) === '{"intent":"other"}');
ok('reply: chat completion', replyText({ choices: [{ message: { content: 'b' } }] }) === 'b');
ok('reply: responses API', replyText({ output: [{ type: 'reasoning', content: [{ text: 'no' }] }, { type: 'message', content: [{ text: 'c' }] }] }) === 'c');
ok('reply: REST envelope', replyText({ result: { response: 'd' } }) === 'd');

ok('input: chat models get messages', Array.isArray(modelInput('@cf/qwen/qwen3-30b-a3b-fp8', extractionMessages('hi')).messages));
ok('input: gpt-oss gets instructions and input', typeof modelInput('@cf/openai/gpt-oss-20b', extractionMessages('hi')).input === 'string');

// /api/ask
{
  const files = { '/data/tax_rates.json': rates, '/data/glossary.json': glossary };
  const ASSETS = { fetch: async (u) => new Response(JSON.stringify(files[new URL(u).pathname])) };
  const days = new Map();
  const DB = {
    prepare: (sql) => ({ _a: [], bind(...a) { this._a = a; return this; },
      async run() {
        if (/INSERT INTO counter_days/.test(sql)) { const k = `${this._a[0]}|${this._a[1]}`; days.set(k, (days.get(k) || 0) + 1); }
        if (/INSERT INTO ask_hours/.test(sql)) { const k = `hour|${this._a[0]}`; days.set(k, (days.get(k) || 0) + 1); }
        return {};
      },
      async first() { const k = /ask_hours/.test(sql) ? `hour|${this._a[0]}` : `${this._a[0]}|${this._a[1]}`; const v = days.get(k); return v == null ? null : { value: v }; } }),
    async batch() { return []; },
  };
  let calls = 0;
  const AI = (reply) => ({ run: async (model, input) => { calls++; if (!(input.messages || input.input) || input.temperature !== 0) throw new Error('bad input'); return typeof reply === 'function' ? reply() : reply; } });
  const post = (q, env, { context, ip } = {}) => askPost({ request: new Request('https://taxcompass.org/api/ask', { method: 'POST', headers: ip ? { 'cf-connecting-ip': ip } : {}, body: JSON.stringify({ q, context }) }), env });

  let r = await post('x', { ASSETS });
  ok('api: too short is 400', r.status === 400);
  r = await post('a'.repeat(401), { ASSETS });
  ok('api: too long is 400', r.status === 400);

  r = await (await post('25 LPA, how much in hand?', { ASSETS })).json();
  ok('api: no AI binding, the rules answer', r.via === 'rules' && r.intent.ctc === 2500000 && /in hand|take home/.test(r.answer.text), JSON.stringify(r).slice(0, 160));

  r = await (await post('25 LPA, how much in hand?', { ASSETS, DB, AI: AI({ response: '{"intent":"salary","ctc":2500000,"focus":"inhand"}' }) })).json();
  ok('api: the model reads, the engine answers', r.via === 'model' && r.model && r.intent.ctc === 2500000);
  ok('api: one count, no text stored', days.get(`${istDay()}|asks`) === 1 && ![...days.keys()].some((k) => /LPA/.test(k)));

  r = await (await post('25 LPA, how much in hand?', { ASSETS, AI: AI({ response: '{"intent":"salary","ctc":250000}' }) })).json();
  ok('api: a misread figure is caught', r.via === 'rules' && r.intent.ctc === 2500000);

  r = await (await post('25 LPA, how much in hand?', { ASSETS, AI: AI(() => { throw new Error('down'); }) })).json();
  ok('api: the model down, the rules answer', r.via === 'rules' && r.answer.text.length > 20);

  calls = 0;
  r = await (await post('25 LPA, how much in hand?', { ASSETS, DB, ASK_DAILY_CAP: '1', AI: AI({ response: '{"intent":"salary","ctc":2500000}' }) })).json();
  ok('api: past the daily cap the model is not called', calls === 0 && r.via === 'rules');
  calls = 0;
  r = await (await post('25 LPA, how much in hand?', { ASSETS, ASK_DAILY_CAP: '0', AI: AI({ response: '{"intent":"salary","ctc":2500000}' }) })).json();
  ok('api: a cap of 0 turns the model off, the rules still answer', calls === 0 && r.via === 'rules' && r.answer.text.length > 20);
}

// follow-ups: a question with no salary of its own, after one that had
{
  const ctx = { ctc: 2500000 };
  const f = (q, c = ctx) => followUp(readQuestion(q, glossary), q, c);
  let r = f('what about the old regime?');
  ok('follow-up: "what about the old regime?" is about the ₹25L, regime', r.intent === 'salary' && r.ctc === 2500000 && r.focus === 'regime');
  r = f('and with a 20% hike?');
  ok('follow-up: a hike', r.ctc === 2500000 && r.hike_pct === 20 && r.focus === 'hike');
  r = f('what if employer gives 14% NPS?');
  ok('follow-up: corporate NPS', r.employer_nps_pct === 14 && r.focus === 'lower');
  r = f('and if I pay 30k rent?');
  ok('follow-up: rent', r.rent_monthly === 30000 && r.focus === 'regime');
  ok('follow-up: "how much tax is that?"', f('how much tax is that?').focus === 'tax');
  ok('follow-up: a new figure starts a new topic', f('what about 30 lakh?').ctc === 3000000 && !f('what about 30 lakh?').follow);
  ok('follow-up: a definition stays a definition', f('what is HRA?').intent === 'define');
  ok('follow-up: a calculator question stays one', f('EMI on 50 lakh home loan').intent === 'tool');
  ok('follow-up: "hello" stays other', f('hello').intent === 'other');
  ok('follow-up: no context, no change', f('what about the old regime?', null).intent === 'other');
  ok('context: a figure out of range is dropped', cleanContext({ ctc: 1e13 }) === null && cleanContext({ ctc: 'abc' }) === null && cleanContext({ ctc: 2500000, employer_nps_pct: 90 }).employer_nps_pct === undefined);
  const a = answerFor(f('what if employer gives 14% NPS?'), { rates, glossary });
  ok('follow-up answer: says it is the same salary and what NPS saves', /^Still on a ₹25 lakh CTC with corporate NPS at 14% of Basic/.test(a.text) && /takes ₹[\d,]+ a year off the tax/.test(a.text), a.text.slice(0, 160));
  ok('follow-up answer: rent named', /with ₹30,000 a month rent/.test(answerFor(f('and if I pay 30k rent?'), { rates, glossary }).text));
}

// /api/ask: context and limits
{
  const files = { '/data/tax_rates.json': rates, '/data/glossary.json': glossary };
  const ASSETS = { fetch: async (u) => new Response(JSON.stringify(files[new URL(u).pathname])) };
  const send = (q, env, o = {}) => askPost({ request: new Request('https://taxcompass.org/api/ask', { method: 'POST', headers: o.ip ? { 'cf-connecting-ip': o.ip } : {}, body: JSON.stringify({ q, context: o.context }) }), env });
  _resetLimits();
  let r = await (await send('what about the old regime?', { ASSETS }, { context: { ctc: 2500000 } })).json();
  ok('api: the context answers a follow-up', r.intent.intent === 'salary' && r.intent.ctc === 2500000 && /^Still on a ₹25 lakh CTC/.test(r.answer.text));
  r = await (await send('what about the old regime?', { ASSETS }, { context: { ctc: 'DROP TABLE' } })).json();
  ok('api: a bad context is ignored', r.intent.intent === 'other');
  // the AI reads "old regime" as a term to define; mid-conversation the rules overrule that
  r = await (await send('what about the old regime?', { ASSETS, AI: { run: async () => ({ response: '{"intent":"define","term":"old regime"}' }) } }, { context: { ctc: 2500000 } })).json();
  ok('api: mid-conversation, the AI cannot turn a follow-up into a definition', r.intent.intent === 'salary' && r.intent.ctc === 2500000);

  _resetLimits();
  let n429 = 0, okCount = 0;
  for (let k = 0; k < 42; k++) { const res = await send('25 LPA, how much in hand?', { ASSETS }, { ip: '203.0.113.7' }); if (res.status === 429) n429++; else okCount++; }
  ok('limit: 40 questions in 10 minutes from one visitor, then 429', okCount === 40 && n429 === 2, `${okCount} ok, ${n429} refused`);
  ok('limit: another visitor is not affected', (await send('25 LPA, how much in hand?', { ASSETS }, { ip: '198.51.100.9' })).status === 200);

  _resetLimits();
  let aiCalls = 0;
  const AIc = { run: async () => { aiCalls++; return { response: '{"intent":"salary","ctc":2500000,"focus":"inhand"}' }; } };
  const vias = [];
  for (let k = 0; k < 17; k++) vias.push((await (await send('25 LPA, how much in hand?', { ASSETS, AI: AIc }, { ip: '203.0.113.8' })).json()).via);
  ok('limit: 15 AI readings per visitor in 10 minutes, then the rules (still answered)', aiCalls === 15 && vias.filter((v) => v === 'model').length === 15 && vias.slice(15).every((v) => v === 'rules'), `${aiCalls} AI calls`);

  _resetLimits();
  const hours = new Map();
  const DBh = { prepare: (sql) => ({ _a: [], bind(...a) { this._a = a; return this; },
    async run() { if (/INSERT INTO ask_hours/.test(sql)) hours.set(this._a[0], (hours.get(this._a[0]) || 0) + 1); return {}; },
    async first() { return /ask_hours/.test(sql) ? (hours.has(this._a[0]) ? { value: hours.get(this._a[0]) } : null) : null; } }), async batch() { return []; } };
  aiCalls = 0;
  for (let k = 0; k < 5; k++) await send('25 LPA, how much in hand?', { ASSETS, AI: AIc, DB: DBh, ASK_HOURLY_CAP: '3' }, { ip: `192.0.2.${k}` });
  ok('limit: the hour\'s AI cap holds across visitors', aiCalls === 3, `${aiCalls} AI calls`);
  _resetLimits();
}

console.log(failures ? `\n${failures} FAILED` : '\nall passed');
process.exit(failures ? 1 : 0);

/**
 * The echo and the slider under a number field must follow the field however its value changes. A calculator
 * that sets a field in code (the home tool's down payment = price - loan) fires no input event; before
 * onValueSet the field showed the new figure while its echo and slider kept the old one.
 */
import { onValueSet } from '../public/js/amount-input.js';

let failures = 0;
const ok = (name, cond, detail = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? ' (' + detail + ')' : ''}`); if (!cond) failures++; };

// a stand-in for an <input>: value lives on the prototype, as it does in a browser
class FakeInput { constructor() { this._v = ''; } get value() { return this._v; } set value(v) { this._v = String(v); } }

{
  const input = new FakeInput();
  const seen = [];
  onValueSet(input, () => seen.push(input.value));
  input.value = 800000;
  ok('a value set in code is seen', JSON.stringify(seen) === '["800000"]', JSON.stringify(seen));
  input.value = 800000;
  ok('setting the same value again does not repaint', seen.length === 1);
  input.value = '5000000';
  ok('the field still reads its value', input.value === '5000000' && seen.at(-1) === '5000000');
  const second = [];
  onValueSet(input, () => second.push(input.value));
  input.value = 18400000;
  ok('the echo and the slider are both told (two watchers on one field)', seen.at(-1) === '18400000' && JSON.stringify(second) === '["18400000"]');
  const other = new FakeInput();
  other.value = 1;
  ok('another field is not affected', seen.length === 3 && other.value === '1');
}

console.log(failures ? `\n${failures} FAILED` : '\nAll amount-input tests passed.');
process.exit(failures ? 1 : 0);

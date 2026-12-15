/**
 * Synthetic malformed AB1 inputs — must not throw; return ok=false or warnings.
 *
 * Run: node src/apps/sequence-alignment/__tests__/ab1.malformed.test.mjs
 */

import { parseAb1, writeMinimalAb1 } from '../import/ab1.js';

let passed = 0;
let failed = 0;

function assert(name, condition, detail = '') {
  if (condition) {
    passed++;
    console.log(`  ✓ ${name}`);
  } else {
    failed++;
    console.error(`  ✗ ${name}${detail ? `  — ${detail}` : ''}`);
  }
}

console.log('\nSequence alignment — malformed AB1 parser\n');

assert('empty buffer no throw', (() => {
  const r = parseAb1(new Uint8Array(0));
  return r.ok === false;
})());

assert('truncated header', (() => {
  const r = parseAb1(new Uint8Array(20));
  return r.ok === false && r.sequence === '';
})());

assert('bad magic', (() => {
  const r = parseAb1(new TextEncoder().encode('XXXX........'));
  return r.ok === false && Boolean(r.error || r.warnings?.length);
})());

assert('truncated valid file', (() => {
  const buf = writeMinimalAb1({ sequence: 'ACGT' });
  const bytes = new Uint8Array(buf);
  const truncated = bytes.subarray(0, Math.floor(bytes.length / 2));
  const r = parseAb1(truncated);
  return r.ok === false;
})());

assert('random garbage', (() => {
  const garbage = new Uint8Array(128);
  for (let i = 0; i < garbage.length; i++) garbage[i] = (i * 17) % 256;
  const r = parseAb1(garbage);
  return r.ok === false;
})());

const good = parseAb1(writeMinimalAb1({ sequence: 'ACGT', qualities: [10, 12, 14, 16] }));
assert('minimal ok', good.ok === true);
assert('minimal sequence', good.sequence === 'ACGT');
assert('minimal qualities length', good.qualities?.length === 4);

console.log(`\n${passed} passed, ${failed} failed\n`);
process.exit(failed ? 1 : 0);
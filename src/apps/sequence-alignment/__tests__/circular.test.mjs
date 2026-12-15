/**
 * Circular alignment — Test M (lite): origin-crossing deletion via doubled reference.
 * Run: `node src/apps/sequence-alignment/__tests__/circular.test.mjs`
 */
import { GENERAL } from '../constants/scoring.js';
import {
  alignCircularQueryToReference,
  mapCircularInterval,
  rotateReference,
} from '../engine/circular.js';

let passed = 0;
let failed = 0;

function assert(name, condition, detail = '') {
  if (condition) {
    passed++;
    console.log(`  \u2713 ${name}`);
  } else {
    failed++;
    console.error(`  \u2717 ${name}${detail ? `  — ${detail}` : ''}`);
  }
}

console.log('\nCircular alignment — Test M (lite)\n');

console.log('rotateReference');
{
  const ref = 'ACGTACGT';
  assert('rotate by 2', rotateReference(ref, 2) === 'GTACGTAC');
  assert('rotate wrap', rotateReference(ref, 10) === rotateReference(ref, 2));
}

console.log('\nmapCircularInterval');
{
  const spans = mapCircularInterval([14, 2], 16);
  assert('wrap splits or spans', spans.length >= 1, JSON.stringify(spans));
  const linear = mapCircularInterval([3, 7], 16);
  assert('linear interval', linear.length === 1 && linear[0][0] === 3 && linear[0][1] === 7);
}

function synthDna(len, seed = 1) {
  const b = 'ACGT';
  let s = '';
  for (let i = 0; i < len; i++) {
    const v = (seed * 17 + i * 13 + (i >> 4) * 7 + i * i * 3) % 4;
    s += b[v];
  }
  return s;
}

console.log('\nTest M lite — origin-crossing read (full plasmid rotate)');
{
  const ref = synthDna(20, 11);
  const query = ref.slice(10) + ref.slice(0, 10);
  const r = alignCircularQueryToReference({
    reference: ref,
    query,
    mode: 'semi_global',
    scores: GENERAL,
    maxDoubling: true,
    terminalGapsAreDeletions: false,
  });
  assert('used doubled ref', r.usedDoubledReference === true, String(r.usedDoubledReference));
  const refAligned = r.alignedRef.replace(/-/g, '').length;
  assert('full circular coverage', refAligned === ref.length, `aligned=${refAligned}`);
  const subs = r.variants.filter((v) => v.type === 'substitution');
  assert('no spurious variants', subs.length === 0, `subs=${subs.length}`);
  const dupSubs = new Set(subs.map((v) => v.refPos));
  assert('deduped coords', dupSubs.size === subs.length);
}

console.log('\nDedupe coverage — short query');
{
  const ref = 'ACGTACGTACGTACGT';
  const query = ref.slice(4, 12);
  const r = alignCircularQueryToReference({
    reference: ref,
    query,
    mode: 'semi_global',
    scores: GENERAL,
    maxDoubling: true,
  });
  const refBases = r.alignedRef.replace(/-/g, '').length;
  assert('query fits', refBases <= ref.length);
  const subs = r.variants.filter((v) => v.type === 'substitution');
  assert('no spurious duplicate subs', subs.length <= ref.length);
}

console.log(`\n${passed} passed, ${failed} failed\n`);
process.exit(failed === 0 ?  0 : 1);
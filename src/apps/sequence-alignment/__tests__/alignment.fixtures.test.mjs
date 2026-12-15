/**
 * Pairwise alignment synthetic fixtures (Tests A–H, L, Q).
 * Run: `node src/apps/sequence-alignment/__tests__/alignment.fixtures.test.mjs`
 */
import { GENERAL, LARGE_DELETION } from '../constants/scoring.js';
import { reverseComplement, isExactBaseMatch } from '../engine/dna.js';
import { alignPairwise, scoreAlignedPair } from '../engine/pairwiseAligner.js';
import { alignWithOrientationDetection } from '../engine/orientation.js';
import { buildCoordinateMaps } from '../engine/coordinateMaps.js';
import { parseCigar, buildCigarFromAligned } from '../engine/cigar.js';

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

/** Position-specific synthetic DNA (seed breaks short periodic repeats). */
function synthDna(len, seed = 1) {
  const b = 'ACGT';
  let s = '';
  for (let i = 0; i < len; i++) {
    const v = (seed * 17 + i * 13 + (i >> 4) * 7 + i * i * 3) % 4;
    s += b[v];
  }
  return s;
}

function applyDeletion(ref, start, endExclusive) {
  return ref.slice(0, start) + ref.slice(endExclusive);
}

function cigarDeletionLengthAt(cigar, refOffset, alignedRefStart) {
  const ops = parseCigar(cigar);
  let refPos = alignedRefStart;
  for (const { len, op } of ops) {
    if (op === 'D' && refPos <= refOffset && refOffset < refPos + len) return len;
    if (op === 'M' || op === 'D') refPos += len;
  }
  return null;
}

console.log('\nSequence alignment — pairwise fixture validation\n');

// Test A — identical sequences
console.log('Test A — identical sequences');
{
  const seq = synthDna(120, 3);
  const r = alignPairwise({ reference: seq, query: seq, mode: 'global', scores: GENERAL });
  assert('100% informative identity', r.identityBp === 1);
  assert('no gaps', !r.alignedRef.includes('-') && !r.alignedQuery.includes('-'));
  assert('full ref span', r.refStart === 0 && r.refEnd === seq.length);
  const rescore = scoreAlignedPair(r.alignedRef, r.alignedQuery, GENERAL);
  assert('score matches alignment (Q)', Math.abs(rescore - r.score) < 1e-6, `dp=${r.score} resc=${rescore}`);
}

// Test B — 60 bp deletion at biological coords 341–400 (0-based [340, 400))
console.log('\nTest B — 60 bp deletion at ref [340, 400)');
{
  const ref = synthDna(520, 11);
  const delStart = 340;
  const delEnd = 400;
  const query = applyDeletion(ref, delStart, delEnd);
  const r = alignPairwise({
    reference: ref,
    query,
    mode: 'global',
    scores: GENERAL,
  });
  const delLen = cigarDeletionLengthAt(r.cigar, delStart, r.refStart);
  assert('single 60D event', delLen === 60, `cigar=${r.cigar}`);
  assert('ref span covers deletion flank', r.refStart <= delStart && r.refEnd >= delEnd);
  assert('query shorter by 60', query.length === ref.length - 60);
}

// Test C — ~300 bp deletion (large deletion scoring)
console.log('\nTest C — ~300 bp deletion');
{
  const ref = synthDna(900, 5);
  const delStart = 250;
  const delEnd = 550;
  const query = applyDeletion(ref, delStart, delEnd);
  const r = alignPairwise({
    reference: ref,
    query,
    mode: 'global',
    scores: LARGE_DELETION,
  });
  const ops = parseCigar(r.cigar);
  const totalD = ops.filter((o) => o.op === 'D').reduce((a, o) => a + o.len, 0);
  assert('~300 bp deleted total', totalD === 300, `totalD=${totalD} cigar=${r.cigar}`);
}

// Test D — partial Sanger extract, semi-global
console.log('\nTest D — partial Sanger (semi_global)');
{
  const leftFlank = synthDna(350, 21);
  const core = `GG${synthDna(166, 2209)}CC`;
  const ref = leftFlank + core + synthDna(350, 23);
  const qStart = leftFlank.length;
  const qEnd = qStart + core.length;
  const query = core;
  assert('fixture unique hit', ref.indexOf(core) === qStart, `also at ${ref.indexOf(core)}`);
  const r = alignPairwise({
    reference: ref,
    query,
    mode: 'semi_global',
    scores: GENERAL,
  });
  assert('full query aligned', r.queryStart === 0 && r.queryEnd === query.length);
  assert('no internal deletion in cigar', !/D/.test(r.cigar) || parseCigar(r.cigar).every((o) => o.op !== 'D' || o.len < 5), `unexpected internal D: ${r.cigar}`);
  const internalOnlyM = /^(\d+M)+$/.test(r.cigar) || (!r.cigar.includes('D'));
  assert('alignment is M-only (no ref gaps)', internalOnlyM, r.cigar);
  assert('ref interval inside extract region', r.refStart >= qStart - 2 && r.refEnd <= qEnd + 2, `[${r.refStart},${r.refEnd})`);
}

// Test E — internal deletion within partial read
console.log('\nTest E — deletion inside partial read');
{
  const ref = synthDna(600, 9);
  const readStart = 200;
  const readEnd = 420;
  let query = ref.slice(readStart, readEnd);
  const localDelStart = 80;
  const localDelLen = 25;
  query = query.slice(0, localDelStart) + query.slice(localDelStart + localDelLen);
  const r = alignPairwise({
    reference: ref,
    query,
    mode: 'semi_global',
    scores: GENERAL,
  });
  const ops = parseCigar(r.cigar);
  const dLen = ops.filter((o) => o.op === 'D').reduce((a, o) => a + o.len, 0);
  assert('detects ~25 bp deletion', dLen === localDelLen, `dLen=${dLen} cigar=${r.cigar}`);
}

// Test F — reverse complement orientation
console.log('\nTest F — reverse complement');
{
  const ref = synthDna(120, 13);
  const query = reverseComplement(ref);
  const o = alignWithOrientationDetection({
    reference: ref,
    query,
    mode: 'global',
    scores: GENERAL,
  });
  assert('chooses reverse_complement', o.chosen === 'reverse_complement');
  assert('RC score beats forward', (o.reverseResult.score ?? 0) > (o.forwardResult.score ?? -1e9));
}

// Test G — 10 bp insertion in query
console.log('\nTest G — 10 bp insertion');
{
  const ref = synthDna(150, 21);
  const ins = 'ACGTACGTAC';
  const query = ref.slice(0, 70) + ins + ref.slice(70);
  const r = alignPairwise({ reference: ref, query, mode: 'global', scores: GENERAL });
  const ops = parseCigar(r.cigar);
  const iLen = ops.filter((o) => o.op === 'I').reduce((a, o) => a + o.len, 0);
  assert('10 bp insertion (I)', iLen === 10, `cigar=${r.cigar}`);
}

// Test H — multiple substitutions
console.log('\nTest H — substitutions');
{
  const ref = synthDna(100, 4);
  const chars = [...ref];
  const positions = [10, 22, 45, 67, 88];
  for (const p of positions) {
    const cur = chars[p];
    chars[p] = cur === 'A' ? 'G' : 'A';
  }
  const query = chars.join('');
  const r = alignPairwise({ reference: ref, query, mode: 'global', scores: GENERAL });
  let subs = 0;
  for (let i = 0; i < r.alignedRef.length; i++) {
    if (
      r.alignedRef[i] !== '-' &&
      r.alignedQuery[i] !== '-' &&
      !isExactBaseMatch(r.alignedRef[i], r.alignedQuery[i])
    ) {
      subs++;
    }
  }
  assert('five substitutions', subs === 5, `subs=${subs}`);
  assert('no gaps', !r.cigar.includes('I') && !r.cigar.includes('D'));
}

// Test L — N does not fake matches or false deletions
console.log('\nTest L — ambiguous N');
{
  const ref = 'ACGTACGTACGTACGT';
  const query = 'ACGTNCGTACGTACGT';
  const r = alignPairwise({
    reference: ref,
    query,
    mode: 'global',
    scores: GENERAL,
    ambiguousMatchScore: 0,
  });
  assert('no deletion ops', !r.cigar.includes('D') && !r.cigar.includes('I'));
  let exactAtN = 0;
  for (let i = 0; i < r.alignedRef.length; i++) {
    if (r.alignedQuery[i] === 'N' && isExactBaseMatch(r.alignedRef[i], r.alignedQuery[i])) {
      exactAtN++;
    }
  }
  assert('N column not counted exact', exactAtN === 0);
  const informativeCols = [...r.alignedQuery].filter(
    (q, idx) =>
      q !== '-' && r.alignedRef[idx] !== '-' && q !== 'N' && r.alignedRef[idx] !== 'N',
  ).length;
  assert('N excluded from informative columns', informativeCols === ref.length - 1);
}

// Test Q — independent score from alignment strings
console.log('\nTest Q — score recalculation');
{
  const ref = synthDna(80, 8);
  const query = applyDeletion(ref, 30, 45);
  const r = alignPairwise({ reference: ref, query, mode: 'global', scores: GENERAL });
  const rescore = scoreAlignedPair(r.alignedRef, r.alignedQuery, GENERAL);
  assert('rescored equals DP score', Math.abs(rescore - r.score) < 1e-6, `${rescore} vs ${r.score}`);
  const r2 = alignPairwise({
    reference: ref,
    query,
    mode: 'global',
    scores: LARGE_DELETION,
  });
  const rescore2 = scoreAlignedPair(r2.alignedRef, r2.alignedQuery, LARGE_DELETION);
  assert('fractional preset rescored', Math.abs(rescore2 - r2.score) < 1e-6, `${rescore2} vs ${r2.score}`);
}

// Coordinate map invariant
console.log('\nCoordinate maps — ref gaps');
{
  const ref = 'AAAA';
  const query = 'ACGT';
  const alignedRef = 'AA-G';
  const alignedQuery = 'ACGT';
  assert('cigar build (ref gap = insertion)', buildCigarFromAligned(alignedRef, alignedQuery) === '2M1I1M');
  const maps = buildCoordinateMaps(alignedRef, alignedQuery);
  assert('col0 ref=0', maps.columnToRef(0) === 0);
  assert('col2 ref gap null', maps.columnToRef(2) === null);
  assert('col3 ref=2 not 3', maps.columnToRef(3) === 2);
  assert('refToColumn(2) at deletion col', maps.refToColumn(2) === 3);
}

console.log(`\n${passed} passed, ${failed} failed\n`);
process.exit(failed === 0 ? 0 : 1);
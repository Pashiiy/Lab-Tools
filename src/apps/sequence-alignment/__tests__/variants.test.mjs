/**
 * Variant detection / normalization / reconstruction fixtures (Tests B, D, E, G, I, J, K, O).
 * Run: node src/apps/sequence-alignment/__tests__/variants.test.mjs
 */
import { GENERAL } from '../constants/scoring.js';
import { alignPairwise } from '../engine/pairwiseAligner.js';
import { buildCoordinateMaps } from '../engine/coordinateMaps.js';
import { detectVariantsFromAlignment } from '../variant/detect.js';
import { groupComplexDeletions } from '../variant/complex.js';
import { normalizeIndel } from '../variant/normalize.js';
import {
  reconstructObservedSequence,
  verifyAgainstAlignedQuery,
} from '../variant/reconstruct.js';
import { parseAlignedFasta } from '../import/alignedFasta.js';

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

console.log('\nSequence alignment — variant fixtures\n');

// Test B — 60 bp deletion [340, 400)
console.log('Test B — deletion coords 341–400 (0-based [340,400))');
{
  const ref = synthDna(520, 11);
  const query = applyDeletion(ref, 340, 400);
  const aln = alignPairwise({ reference: ref, query, mode: 'global', scores: GENERAL });
  const { deletions, variants } = detectVariantsFromAlignment({
    alignedRef: aln.alignedRef,
    alignedQuery: aln.alignedQuery,
    refStart: aln.refStart,
  });
  assert('one raw deletion', deletions.length === 1, `n=${deletions.length}`);
  assert('interval [340,400)', deletions[0].rawRefInterval[0] === 340 && deletions[0].rawRefInterval[1] === 400);
  assert('length 60', deletions[0].size === 60);
  const recon = reconstructObservedSequence(ref, variants);
  assert('reconstruct OK', recon === query);
  const ver = verifyAgainstAlignedQuery({
    reference: ref,
    variants,
    alignedRef: aln.alignedRef,
    alignedQuery: aln.alignedQuery,
    refStart: aln.refStart,
  });
  assert('verify invariant', ver.ok);
}

// Test D — partial Sanger: terminal ref gaps are uncovered, not deletions
console.log('\nTest D — partial read terminal uncovered');
{
  const leftFlank = synthDna(350, 21);
  const core = `GG${synthDna(166, 2209)}CC`;
  const ref = leftFlank + core + synthDna(350, 23);
  const query = core;
  const aln = alignPairwise({ reference: ref, query, mode: 'semi_global', scores: GENERAL });
  const { deletions, variants } = detectVariantsFromAlignment({
    alignedRef: aln.alignedRef,
    alignedQuery: aln.alignedQuery,
    refStart: aln.refStart,
    referenceLength: ref.length,
  });
  assert('no biological deletions', deletions.length === 0, `dels=${deletions.length}`);
  const uncovered = variants.filter((v) => v.type === 'uncovered_ref');
  assert('terminal uncovered_ref present', uncovered.length > 0, `n=${uncovered.length}`);
}

// Test E — internal deletion in partial read
console.log('\nTest E — internal deletion in partial');
{
  const leftFlank = synthDna(200, 31);
  const core = `GG${synthDna(166, 2209)}CC`;
  const ref = leftFlank + core + synthDna(200, 32);
  const readStart = leftFlank.length;
  const readEnd = readStart + core.length;
  let query = core;
  const localDelStart = 80;
  const localDelLen = 25;
  query = query.slice(0, localDelStart) + query.slice(localDelStart + localDelLen);
  const aln = alignPairwise({ reference: ref, query, mode: 'semi_global', scores: GENERAL });
  const { deletions } = detectVariantsFromAlignment({
    alignedRef: aln.alignedRef,
    alignedQuery: aln.alignedQuery,
    refStart: aln.refStart,
    referenceLength: ref.length,
  });
  assert('internal ~25 bp deletion', deletions.length === 1 && deletions[0].size === localDelLen);
  const expectedAbs = readStart + localDelStart;
  assert(
    'absolute coords on ref',
    Math.abs(deletions[0].rawRefInterval[0] - expectedAbs) <= 2 &&
      deletions[0].rawRefInterval[1] - deletions[0].rawRefInterval[0] === localDelLen,
    `[${deletions[0].rawRefInterval}] vs ${expectedAbs}`,
  );
}

// Test G — insertion interbase coordinates
console.log('\nTest G — insertion interbase');
{
  const ref = synthDna(150, 21);
  const ins = 'ACGTACGTAC';
  const query = ref.slice(0, 70) + ins + ref.slice(70);
  const aln = alignPairwise({ reference: ref, query, mode: 'global', scores: GENERAL });
  const { insertions } = detectVariantsFromAlignment({
    alignedRef: aln.alignedRef,
    alignedQuery: aln.alignedQuery,
    refStart: aln.refStart,
  });
  assert('one insertion', insertions.length === 1);
  assert(
    'interbase at 69–70',
    insertions[0].interbasePos === 70 || insertions[0].interbasePos === 69,
    `got ${insertions[0].interbasePos}`,
  );
  assert('size 10', insertions[0].size === 10);
}

// Test I — complex: two deletions with 3 retained bases between
console.log('\nTest I — complex deletion grouping');
{
  const ref = synthDna(200, 42);
  const query = ref.slice(0, 50) + ref.slice(55, 58) + ref.slice(63);
  const alignedRef =
    ref.slice(0, 50) +
    ref.slice(50, 55) +
    ref.slice(55, 58) +
    ref.slice(58, 63) +
    ref.slice(63);
  const alignedQuery =
    ref.slice(0, 50) +
    '-'.repeat(5) +
    ref.slice(55, 58) +
    '-'.repeat(5) +
    ref.slice(63);
  const { deletions } = detectVariantsFromAlignment({
    alignedRef,
    alignedQuery,
    refStart: 0,
  });
  assert('two raw deletion runs', deletions.length === 2, `n=${deletions.length}`);
  const retained = deletions[1].rawRefInterval[0] - deletions[0].rawRefInterval[1];
  assert('3 retained bases between', retained === 3, `retained=${retained}`);
  const groups = groupComplexDeletions(deletions, { maxRetainedBasesBetween: 3 });
  assert('one grouped region', groups.length === 1);
  assert('gapCount 2', groups[0].gapCount === 2);
  assert('totalDeleted 10', groups[0].totalDeletedBases === 10);
  assert('retainedInternal 3', groups[0].retainedInternalBases === 3);
  assert('raw runs preserved', groups[0].gapRuns.length === 2);
}

// Test J — AAGAA motif equivalent placements
console.log('\nTest J — AAGAA repeat ambiguity');
{
  const motif = 'AAGAA';
  const ref = motif.repeat(6);
  const deleted = motif;
  const start = motif.length * 2;
  const end = start + deleted.length;
  const query = ref.slice(0, start) + ref.slice(end);
  const norm = normalizeIndel({
    reference: ref,
    refInterval: [start, end],
    deletedSequence: deleted,
  });
  assert('multiple equivalent placements', norm.equivalentPlacements.length >= 2);
  const alts = new Set(
    norm.equivalentPlacements.map((p) =>
      reconstructObservedSequence(ref, [
        { type: 'deletion', rawRefInterval: p.refInterval, deletedSequence: deleted, size: deleted.length },
      ]),
    ),
  );
  assert('same alternate sequence', alts.size === 1);
  assert(
    'deterministic normalized interval',
    norm.normalizedInterval[0] === norm.equivalentPlacements[0].refInterval[0],
  );
}

// Test K — homopolymer indel ambiguity
console.log('\nTest K — homopolymer indel');
{
  const ref = 'T' + 'A'.repeat(12) + 'T';
  const start = 4;
  const end = 9;
  const query = ref.slice(0, start) + ref.slice(end);
  const norm = normalizeIndel({
    reference: ref,
    refInterval: [start, end],
    deletedSequence: ref.slice(start, end),
  });
  assert('homopolymer placements >1', norm.equivalentPlacements.length >= 2);
  const observed = query;
  for (const p of norm.equivalentPlacements) {
    const recon =
      ref.slice(0, p.refInterval[0]) + ref.slice(p.refInterval[1]);
    assert(`placement ${p.refInterval} reconstructs`, recon === observed);
  }
}

// Test O — aligned FASTA insertions vs ref coords via coordinateMaps
console.log('\nTest O — aligned FASTA ref coordinates');
{
  const refUngapped = synthDna(80, 3);
  const ins = 'GGG';
  const queryUngapped = refUngapped.slice(0, 30) + ins + refUngapped.slice(30);
  const alignedRef =
    refUngapped.slice(0, 30) + '-'.repeat(ins.length) + refUngapped.slice(30);
  const alignedQuery = queryUngapped;
  const text = `>ref\n${alignedRef}\n>query\n${alignedQuery}\n`;
  const parsed = parseAlignedFasta(text);
  assert('parsed 2 rows', parsed.sequences.length === 2);
  const maps = buildCoordinateMaps(
    parsed.sequences[0].sequence,
    parsed.sequences[1].sequence,
    0,
    0,
  );
  const { insertions } = detectVariantsFromAlignment({
    alignedRef: parsed.sequences[0].sequence,
    alignedQuery: parsed.sequences[1].sequence,
    refStart: 0,
  });
  assert('insertion interbase 30', insertions[0].interbasePos === 30);
  const insCol = alignedRef.indexOf('-'.repeat(ins.length));
  assert(
    'insertion column ref anchor 29',
    maps.columnToRef(insCol - 1) === 29,
    `col=${insCol}`,
  );
}

// Reconstruction failure flagged
console.log('\nReconstruction invariant failure');
{
  const ref = 'ACGTACGT';
  const query = 'ACGTTCGT';
  const aln = alignPairwise({ reference: ref, query, mode: 'global', scores: GENERAL });
  const { variants } = detectVariantsFromAlignment({
    alignedRef: aln.alignedRef,
    alignedQuery: aln.alignedQuery,
  });
  const bad = verifyAgainstAlignedQuery({
    reference: ref,
    variants: variants.filter((v) => v.type !== 'substitution'),
    alignedRef: aln.alignedRef,
    alignedQuery: aln.alignedQuery,
  });
  assert('failure flagged', bad.ok === false);
}

console.log(`\n${passed} passed, ${failed} failed\n`);
process.exit(failed === 0 ? 0 : 1);
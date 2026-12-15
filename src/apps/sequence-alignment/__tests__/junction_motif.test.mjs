/**
 * Junction, motif, repeat, and stats modules.
 * Run: node src/apps/sequence-alignment/__tests__/junction_motif.test.mjs
 */
import { analyzeMicrohomology } from '../junction/microhomology.js';
import { searchTemplatedInsertionSources } from '../junction/templatedInsertion.js';
import { searchExactMotif } from '../motif/search.js';
import { countKmersNearBreakpoints } from '../motif/discovery.js';
import {
  computeDescriptiveEnrichment,
  empiricalPermutationP,
  benjaminiHochberg,
  matchedPermutationEnrichment,
  mulberry32,
} from '../motif/enrichment.js';
import { holm } from '../stats/fdr.js';
import {
  findInvertedRepeats,
  classifyStructurePresence,
} from '../repeat/detect.js';
import { perBaseDeletionFrequency } from '../stats/deletionFrequency.js';
import { fisherExact2x2 } from '../stats/fisher.js';
import { buildPhredQualitySeries } from '../viz/phredQualityPlot.js';
import { buildDeletionSizeHistogram, buildDeletionStartEndScatter } from '../viz/deletionSizeSeries.js';
import { buildRearrangementClassBars } from '../viz/rearrangementClassBars.js';
import { buildMicrohomologyHist } from '../viz/microhomologyHist.js';
import { buildPerBaseDeletionFrequencySeries } from '../viz/deletionFrequencySeries.js';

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

console.log('\nSequence alignment — junction / motif / repeat / stats\n');

// Microhomology on designed deletion with 5 bp ACGGT overlap
console.log('Microhomology');
{
  const ref = 'TTTTAACGGT' + 'MMMMMM' + 'ACGGTCCCC';
  const del = [10, 16];
  const mh = analyzeMicrohomology({ reference: ref, deletionInterval: del });
  assert('MH length 5', mh.length === 5, `len=${mh.length}`);
  assert('MH sequence ACGGT', mh.microhomologySequence === 'ACGGT', mh.microhomologySequence);
  assert('status exact', mh.status === 'exact', mh.status);
}

// Inverted repeat TTCTT-ATA-AAGAA
console.log('\nInverted repeat');
{
  const seq = 'GGGTTCTTATAAAGAAAAA';
  const hits = findInvertedRepeats(seq, {
    minArmLength: 5,
    maxArmLength: 5,
    minSpacer: 3,
    maxSpacer: 3,
    maxMismatches: 0,
  });
  const hit = hits.find((h) => h.leftArm === 'TTCTT' && h.rightArm === 'AAGAA');
  assert('detect TTCTT–ATA–AAGAA', !!hit, `n=${hits.length}`);
  assert('5 bp stem', hit?.stemLength === 5);
  assert('3 nt spacer', hit?.spacer === 3);
}

// AAGAA motif positions
console.log('\nMotif search AAGAA');
{
  const seq = 'CTAAGAAGAATAA';
  const hits = searchExactMotif(seq, 'AAGAA', { bothStrands: false });
  const starts = hits.map((h) => h.start).sort((a, b) => a - b);
  assert('two AAGAA hits on + strand', starts.length === 2, JSON.stringify(starts));
  assert('positions 2 and 5', starts[0] === 2 && starts[1] === 5, JSON.stringify(starts));
}

// Palindrome double-count avoidance (GAATTC)
console.log('\nPalindrome both strands');
{
  const seq = 'AAA' + 'GAATTC' + 'TTT';
  const both = searchExactMotif(seq, 'GAATTC', { bothStrands: true });
  const plusOnly = searchExactMotif(seq, 'GAATTC', { bothStrands: false });
  assert('single strand one hit', plusOnly.length === 1);
  assert('both strands still one hit (palindrome)', both.length === 1, `n=${both.length}`);
}

// Descriptive enrichment + BH + empirical p + fixed seed permutation
console.log('\nEnrichment & FDR');
{
  const ref = 'AAGAA' + 'A'.repeat(35) + 'AAGAA' + 'A'.repeat(40);
  const bgWindows = [[0, 40], [45, 85]];
  const desc = computeDescriptiveEnrichment({
    motif: 'AAGAA',
    observedCount: 3,
    eligibleJunctions: 10,
    reference: ref,
    window: 10,
    backgroundWindows: bgWindows,
  });
  assert('descriptive label', desc.label === 'descriptive');
  assert('enrichment ratio > 1', desc.enrichmentRatio > 1, String(desc.enrichmentRatio));

  const pEmp = empiricalPermutationP(5, [1, 2, 3, 4, 5, 6]);
  assert('empirical p formula', Math.abs(pEmp - 3 / 7) < 1e-12, String(pEmp));

  const adj = benjaminiHochberg([0.01, 0.04, 0.03]);
  assert('BH returns 3', adj.length === 3);
  assert('BH monotone', adj[0] <= adj[1] && adj[1] <= adj[2]);

  const holmAdj = holm([0.01, 0.05, 0.02]);
  assert('Holm returns 3', holmAdj.length === 3);

  const perm1 = matchedPermutationEnrichment({
    reference: ref,
    deletions: [{ start: 20, end: 30 }, { start: 50, end: 55 }],
    motif: 'AAGAA',
    window: 15,
    observedCount: 2,
    nPerm: 200,
    seed: 42,
  });
  const perm2 = matchedPermutationEnrichment({
    reference: ref,
    deletions: [{ start: 20, end: 30 }, { start: 50, end: 55 }],
    motif: 'AAGAA',
    window: 15,
    observedCount: 2,
    nPerm: 200,
    seed: 42,
  });
  assert('permutation reproducible', perm1.pValue === perm2.pValue);
  assert('seed exposed in result', perm1.seed === 42);

  const r1 = mulberry32(99)();
  const r2 = mulberry32(99)();
  assert('mulberry32 reproducible', r1 === r2);
}

// Per-base deletion frequency
console.log('\nDeletion frequency');
{
  const len = 5;
  const samples10 = Array.from({ length: 10 }, (_, i) => ({
    evaluableMask: Array(len).fill(true),
    deletedMask: Array(len).fill(i < 3),
  }));
  const f10 = perBaseDeletionFrequency({ samples: samples10, refLength: len });
  assert('10 colonies 3 deleted → 0.3', f10.frequency.every((x) => x === 0.3));

  const samples5 = Array.from({ length: 5 }, (_, i) => ({
    evaluableMask: Array(len).fill(true),
    deletedMask: Array(len).fill(i < 3),
  }));
  const f5 = perBaseDeletionFrequency({ samples: samples5, refLength: len });
  assert('5 eval 3 del → 0.6', f5.frequency.every((x) => x === 0.6));

  const partial = [
    { evaluableMask: [true, false, true, false, true], deletedMask: [true, false, true, false, false] },
  ];
  const fp = perBaseDeletionFrequency({ samples: partial, refLength: len });
  assert('E=0 → null', fp.frequency[1] === null && fp.frequency[3] === null);
  assert('evaluable freq computed', fp.frequency[0] === 1 && fp.frequency[2] === 1);
}

// Figure viz builders
console.log('\nFigure viz builders');
{
  const phred = buildPhredQualitySeries({
    id: 's1',
    qualities: [10, 20, 30],
    trimInterval: { start: 1, end: 3 },
  });
  assert('phred points', phred.points.length === 3 && phred.points[1].inTrim);

  const ref = 'TTTTAACGGT' + 'MMMMMM' + 'ACGGTCCCC';
  const variants = [
    {
      type: 'deletion',
      sampleId: 'a',
      rawRefInterval: [10, 16],
      size: 6,
      deletedSequence: 'MMMMMM',
    },
  ];
  const scatter = buildDeletionStartEndScatter(variants);
  assert('scatter start/end', scatter[0].start1 === 11 && scatter[0].end1 === 16);
  const hist = buildDeletionSizeHistogram(variants, { binWidth: 10 });
  assert('size hist count', hist[0].count === 1);

  const mh = buildMicrohomologyHist({ reference: ref, variants });
  assert('MH hist has 5bp bin', mh.bins.some((b) => b.length === 5));

  const classes = buildRearrangementClassBars({ reference: ref, variants });
  assert('rearrangement classes', classes.total === 1 && classes.bars.length >= 1);

  const freq = buildPerBaseDeletionFrequencySeries({
    referenceLength: 4,
    alignments: [
      {
        sampleId: 'a',
        alignedRef: 'ACGT',
        alignedQuery: 'A-GT',
        refStart: 0,
      },
    ],
  });
  assert('del freq position 2', freq.points[1].frequency === 1);
}

// Structure presence
console.log('\nStructure presence');
{
  const ref = 'NNNTTCTTATAAAGAAZZZ';
  const ir = findInvertedRepeats(ref, { minArmLength: 5, maxArmLength: 5, minSpacer: 3, maxSpacer: 3 })[0];
  const present = classifyStructurePresence({
    reference: ref,
    rearrangedSeq: ref,
    structure: ir,
  });
  assert('present_in_reference when unchanged', present === 'present_in_reference', present);

  const created = classifyStructurePresence({
    reference: 'AAAAAAAAAAAAAAAAAAAA',
    rearrangedSeq: ref,
    structure: ir,
  });
  assert('created when only in rearranged', created === 'created', created);
}

// Fisher smoke
console.log('\nFisher exact');
{
  const res = fisherExact2x2({ a: 1, b: 1, c: 3, d: 3 });
  assert('fisher p in [0,1]', res.pValue >= 0 && res.pValue <= 1);
}

// k-mer discovery smoke
console.log('\nK-mer discovery');
{
  const out = countKmersNearBreakpoints({
    reference: 'ACGTACGTACGT',
    breakpoints: [{ pos: 4, side: 'start' }],
    kMin: 2,
    kMax: 4,
    window: 3,
  });
  assert('kmer map non-empty', out.kmerCounts.size > 0);
}

// Templated insertion smoke
console.log('\nTemplated insertion');
{
  const hits = searchTemplatedInsertionSources({
    insertedSeq: 'ATCGATCGATCG',
    references: [{ id: 'r1', sequence: 'AAAAATCGATCGATCGTTTT' }],
    minLength: 8,
  });
  assert('possible hit', hits.length >= 1 && hits[0].label === 'possible_templated_insertion');
}

console.log(`\n${passed} passed, ${failed} failed\n`);
process.exit(failed > 0 ? 1 : 0);
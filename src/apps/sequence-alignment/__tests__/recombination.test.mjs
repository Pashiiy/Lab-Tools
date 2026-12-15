/**
 * Parental-origin / recombination synthetic fixtures (no real unpublished DNA).
 * Run: node src/apps/sequence-alignment/__tests__/recombination.test.mjs
 */
import { buildInformativeMarkers, excludeMarker } from '../recombination/markers.js';
import { inferParentalOrigin } from '../recombination/originInference.js';
import { findConversionCompatibleTracts } from '../recombination/conversionTracts.js';
import { findReciprocalCompatiblePairs } from '../recombination/reciprocalProducts.js';
import { classifyOriginPattern } from '../recombination/classifyPattern.js';
import { buildOriginPaintTrack } from '../recombination/paintTracks.js';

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

function mutateAt(seq, index, base) {
  return seq.slice(0, index) + base + seq.slice(index + 1);
}

function obsForMarkers(markers, chooser) {
  return markers.map((m) => ({
    markerId: m.id,
    observedBase: chooser(m),
    quality: null,
    mappingAmbiguous: false,
  }));
}

console.log('\nSequence alignment — recombination / parental origin\n');

// 1 — Identical parents
console.log('Fixture 1 — identical parents');
{
  const seq = synthDna(80, 3);
  const { markers, identicalFraction } = buildInformativeMarkers({ parentA: seq, parentB: seq });
  assert('zero markers', markers.length === 0);
  assert('high identical fraction', identicalFraction === 1);
  const origin = inferParentalOrigin({ markers, observations: [] });
  assert('insufficient classification', origin.classification === 'insufficient');
  assert('no fabricated switches', origin.switchCount === 0 && origin.transitions.length === 0);
}

// 2 — Single switch A left + B right
console.log('\nFixture 2 — single switch');
{
  const parentA = synthDna(100, 5);
  let parentB = parentA;
  const snpPositions = [12, 24, 36, 48, 60, 72];
  for (const p of snpPositions) {
    const alt = 'ACGT'.replace(parentA[p], '').slice(0, 1) || 'G';
    parentB = mutateAt(parentB, p, alt === parentA[p] ? 'T' : alt);
  }
  const { markers, parentAlignment } = buildInformativeMarkers({ parentA, parentB });
  assert('has substitution markers', markers.length >= 4, `n=${markers.length}`);
  const splitIdx = 3;
  const observations = markers.map((m, i) => ({
    markerId: m.id,
    observedBase: i <= splitIdx ? m.alleleA : m.alleleB,
    quality: null,
    mappingAmbiguous: false,
  }));
  const origin = inferParentalOrigin({ markers, observations, switchPenalty: 4 });
  assert('single_switch', origin.classification === 'single_switch', origin.classification);
  assert('one transition', origin.transitions.length === 1);
  const tr = origin.transitions[0];
  assert('uncertainty interval ordered', tr.uncertainty.minSharedCol <= tr.uncertainty.maxSharedCol);
  assert('no precise breakpoint field', origin.breakpoint === undefined && tr.breakpoint === undefined);
  const sharedLen = parentAlignment.alignedRef.length;
  const track = buildOriginPaintTrack({ markers, originResult: origin, sharedLength: sharedLen });
  assert('paint track non-empty', track.length > 0);
}

// 3 — Conversion A-B-A
console.log('\nFixture 3 — conversion A-B-A');
{
  const parentA = synthDna(90, 7);
  let parentB = parentA;
  const positions = [10, 20, 30, 40, 50, 60, 70, 80];
  for (const p of positions) {
    const cur = parentB[p];
    const alt = { A: 'C', C: 'G', G: 'T', T: 'A' }[cur] || 'A';
    parentB = mutateAt(parentB, p, alt);
  }
  const { markers } = buildInformativeMarkers({ parentA, parentB });
  const observations = markers.map((m, i) => {
    const third = Math.floor(markers.length / 3);
    let base = m.alleleA;
    if (i >= third && i < 2 * third) base = m.alleleB;
    return { markerId: m.id, observedBase: base, quality: null, mappingAmbiguous: false };
  });
  const origin = inferParentalOrigin({ markers, observations, switchPenalty: 2 });
  assert('conversion_compatible', origin.classification === 'conversion_compatible', origin.classification);
  const tracts = findConversionCompatibleTracts(origin, markers);
  assert('one conversion tract', tracts.tracts.length >= 1);
  assert('tract label', tracts.tracts[0].label === 'conversion_compatible_tract');
  const labels = classifyOriginPattern(origin);
  assert('plain label present', typeof labels.plain === 'string' && labels.plain.length > 0);
}

// 4 — Low-Q conflict should not explode switches
console.log('\nFixture 4 — weak conflicting marker');
{
  const parentA = synthDna(70, 9);
  let parentB = parentA;
  for (const p of [8, 18, 28, 38, 48, 58]) {
    parentB = mutateAt(parentB, p, parentA[p] === 'A' ? 'G' : 'A');
  }
  const { markers } = buildInformativeMarkers({ parentA, parentB });
  const observations = markers.map((m, i) => ({
    markerId: m.id,
    observedBase: m.alleleA,
    quality: i === 2 ? 5 : null,
    mappingAmbiguous: false,
  }));
  if (markers.length > 2) {
    observations[2].observedBase =
      markers[2].alleleA === markers[2].alleleB ? 'T' : markers[2].alleleB;
  }
  const origin = inferParentalOrigin({
    markers,
    observations,
    switchPenalty: 12,
    mode: 'phred',
  });
  assert('not multiple_switches', origin.classification !== 'multiple_switches', origin.classification);
  assert('switchCount <= 1', origin.switchCount <= 1, `sw=${origin.switchCount}`);
}

// 5 — Reciprocal-compatible pair
console.log('\nFixture 5 — reciprocal pair');
{
  const parentA = synthDna(80, 11);
  let parentB = parentA;
  for (const p of [15, 30, 45, 60]) {
    parentB = mutateAt(parentB, p, parentA[p] === 'C' ? 'T' : 'C');
  }
  const { markers } = buildInformativeMarkers({ parentA, parentB });
  const leftObs = markers.map((m, i) => ({
    markerId: m.id,
    observedBase: i < markers.length / 2 ? m.alleleA : m.alleleB,
    quality: null,
    mappingAmbiguous: false,
  }));
  const rightObs = markers.map((m, i) => ({
    markerId: m.id,
    observedBase: i < markers.length / 2 ? m.alleleB : m.alleleA,
    quality: null,
    mappingAmbiguous: false,
  }));
  const o1 = inferParentalOrigin({ markers, observations: leftObs, switchPenalty: 4 });
  const o2 = inferParentalOrigin({ markers, observations: rightObs, switchPenalty: 4 });
  const rec = findReciprocalCompatiblePairs([
    { sampleId: 'read_AB', originResult: o1 },
    { sampleId: 'read_BA', originResult: o2 },
  ]);
  assert('reciprocal pair found', rec.pairs.length >= 1);
  assert('sequence_compatible', rec.classification === 'sequence_compatible_reciprocal');
  assert('disclaimer present', rec.disclaimer.includes('not the same physical'));
}

// 6 — Sparse markers → wide uncertainty, no midpoint truth
console.log('\nFixture 6 — sparse markers');
{
  const parentA = synthDna(120, 13);
  let parentB = parentA;
  parentB = mutateAt(parentB, 10, parentA[10] === 'A' ? 'G' : 'A');
  parentB = mutateAt(parentB, 100, parentA[100] === 'C' ? 'T' : 'C');
  const { markers, parentAlignment } = buildInformativeMarkers({ parentA, parentB });
  assert('two sparse markers', markers.length === 2, `n=${markers.length}`);
  const observations = [
    { markerId: markers[0].id, observedBase: markers[0].alleleA, quality: null },
    { markerId: markers[1].id, observedBase: markers[1].alleleB, quality: null },
  ];
  const origin = inferParentalOrigin({ markers, observations, switchPenalty: 2 });
  assert('single transition', origin.transitions.length === 1);
  const span = origin.transitions[0].uncertainty.maxSharedCol - origin.transitions[0].uncertainty.minSharedCol;
  assert('wide uncertainty interval', span > 20, `span=${span}`);
  assert('no breakpoint midpoint field', JSON.stringify(origin).includes('breakpoint') === false);
  excludeMarker(markers, markers[0].id);
}

console.log(`\n${passed} passed, ${failed} failed\n`);
process.exit(failed > 0 ? 1 : 0);
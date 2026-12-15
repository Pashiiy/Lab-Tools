/**
 * Descriptive motif enrichment and matched breakpoint permutation nulls.
 */

import { normalizeSequence } from '../engine/dna.js';
import { searchExactMotif, searchIupacMotif } from './search.js';
import { benjaminiHochberg, holm } from '../stats/fdr.js';

export { benjaminiHochberg, holm };

/** Mulberry32 PRNG for reproducible permutations. */
export function mulberry32(seed) {
  let t = seed >>> 0;
  return function next() {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), t | 1);
    r ^= r + Math.imul(r ^ (r >>> 7), r | 61);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function countMotifInWindows(reference, windows, motif, iupac = false) {
  const search = iupac ? searchIupacMotif : searchExactMotif;
  let total = 0;
  for (const [start, end] of windows) {
    const slice = reference.slice(start, end);
    total += search(slice, motif, { overlapping: true, bothStrands: true }).length;
  }
  return total;
}

/**
 * @param {{
 *   motif: string,
 *   observedCount: number,
 *   eligibleJunctions: number,
 *   reference: string,
 *   window: number,
 *   backgroundWindows: [number, number][],
 * }} params
 */
export function computeDescriptiveEnrichment({
  motif,
  observedCount,
  eligibleJunctions,
  reference,
  window,
  backgroundWindows,
  iupac = false,
}) {
  const ref = normalizeSequence(reference);
  const bgCount = countMotifInWindows(ref, backgroundWindows, motif, iupac);
  const bgBases = backgroundWindows.reduce((n, [s, e]) => n + (e - s), 0);
  const obsRate = eligibleJunctions > 0 ? observedCount / eligibleJunctions : null;
  const bgRate = bgBases > 0 ? bgCount / bgBases : null;
  const expected = bgRate != null && eligibleJunctions > 0 ? bgRate * eligibleJunctions : null;
  const enrichmentRatio =
    expected != null && expected > 0 ? observedCount / expected : null;

  return {
    label: 'descriptive',
    motif,
    observedCount,
    eligibleJunctions,
    observedFrequency: obsRate,
    backgroundCount: bgCount,
    backgroundFrequency: bgRate,
    expected,
    enrichmentRatio,
    window,
  };
}

/**
 * Empirical permutation p: (1 + #{null >= obs}) / (1 + n).
 * @param {number} observedStat
 * @param {number[]} nullStats
 */
export function empiricalPermutationP(observedStat, nullStats) {
  const n = nullStats.length;
  let ge = 0;
  for (const v of nullStats) {
    if (v >= observedStat) ge++;
  }
  return (1 + ge) / (1 + n);
}

/**
 * Permute breakpoint starts preserving deletion lengths; count motif near windows.
 *
 * @param {{
 *   reference: string,
 *   deletions: { start: number, end: number }[],
 *   motif: string,
 *   window?: number,
 *   observedCount: number,
 *   nPerm?: number,
 *   seed?: number,
 *   iupac?: boolean,
 * }} params
 */
export function matchedPermutationEnrichment({
  reference,
  deletions,
  motif,
  window = 25,
  observedCount,
  nPerm = 10000,
  seed = 1,
  iupac = false,
}) {
  const ref = normalizeSequence(reference);
  const refLen = ref.length;
  const lengths = deletions.map((d) => d.end - d.start);
  const rng = mulberry32(seed);

  const nullStats = [];
  for (let p = 0; p < nPerm; p++) {
    /** @type {[number, number][]} */
    const windows = [];
    let cursor = 0;
    const order = deletions.map((_, i) => i);
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    for (const idx of order) {
      const len = lengths[idx];
      const maxStart = Math.max(0, refLen - len);
      const start = maxStart > 0 ? Math.floor(rng() * (maxStart + 1)) : 0;
      const center = start + Math.floor(len / 2);
      const wStart = Math.max(0, center - window);
      const wEnd = Math.min(refLen, center + window);
      windows.push([wStart, wEnd]);
      cursor = start + len;
    }
    nullStats.push(countMotifInWindows(ref, windows, motif, iupac));
  }

  const pValue = empiricalPermutationP(observedCount, nullStats);

  return {
    observedCount,
    pValue,
    nPerm,
    seed,
    nullMean: nullStats.reduce((a, b) => a + b, 0) / (nullStats.length || 1),
    nullStats,
    label: 'descriptive_permutation',
  };
}
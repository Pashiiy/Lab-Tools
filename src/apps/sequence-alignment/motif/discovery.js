/**
 * Observed k-mer counts near breakpoint sites (no genome-wide exhaustive enumeration).
 */

import { normalizeSequence } from '../engine/dna.js';

const DNA = /^[ACGT]+$/;

/**
 * @param {{
 *   reference: string,
 *   breakpoints: { pos: number, side: 'start'|'end' }[],
 *   kMin?: number,
 *   kMax?: number,
 *   window?: number,
 * }} params
 */
export function countKmersNearBreakpoints({
  reference,
  breakpoints,
  kMin = 2,
  kMax = 12,
  window = 25,
}) {
  const ref = normalizeSequence(reference);
  const counts = new Map();

  for (const bp of breakpoints) {
    const center = bp.pos;
    const winStart = Math.max(0, center - window);
    const winEnd = Math.min(ref.length, center + window);
    const slice = ref.slice(winStart, winEnd);

    for (let k = kMin; k <= kMax; k++) {
      for (let i = 0; i + k <= slice.length; i++) {
        const kmer = slice.slice(i, i + k);
        if (!DNA.test(kmer)) continue;
        counts.set(kmer, (counts.get(kmer) ?? 0) + 1);
      }
    }
  }

  return {
    kmerCounts: counts,
    totalKmerObservations: [...counts.values()].reduce((a, b) => a + b, 0),
    breakpoints: breakpoints.length,
    window,
    kRange: [kMin, kMax],
  };
}
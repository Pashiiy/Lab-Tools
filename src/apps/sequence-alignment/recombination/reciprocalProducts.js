/**
 * Reciprocal-compatible read pairs (sequence pattern only).
 * Never claims two samples arose from the same physical recombination event.
 */

/**
 * @param {Array<{ sampleId?: string, originResult: ReturnType<import('./originInference.js').inferParentalOrigin> }>} samplesOriginResults
 */
export function findReciprocalCompatiblePairs(samplesOriginResults) {
  const disclaimer =
    'sequence_compatible_reciprocal describes marker patterns only; not the same physical event.';

  /** @type {Array<{
   *   classification: 'sequence_compatible_reciprocal',
   *   sampleA: string|undefined,
   *   sampleB: string|undefined,
   *   switchDirectionA: 'A_to_B'|'B_to_A',
   *   switchDirectionB: 'A_to_B'|'B_to_A',
   *   overlap: { minSharedCol: number, maxSharedCol: number }
   * }>} */
  const pairs = [];

  const singles = (samplesOriginResults ?? [])
    .map((s, idx) => ({
      sampleId: s.sampleId ?? `sample_${idx}`,
      origin: s.originResult,
    }))
    .filter((s) => s.origin.classification === 'single_switch' && s.origin.transitions.length === 1);

  for (let i = 0; i < singles.length; i++) {
    for (let j = i + 1; j < singles.length; j++) {
      const a = singles[i];
      const b = singles[j];
      const dirA = switchDirection(a.origin);
      const dirB = switchDirection(b.origin);
      if (!dirA || !dirB) continue;
      if (dirA === dirB) continue;

      const ua = a.origin.transitions[0].uncertainty;
      const ub = b.origin.transitions[0].uncertainty;
      const overlapMin = Math.max(ua.minSharedCol, ub.minSharedCol);
      const overlapMax = Math.min(ua.maxSharedCol, ub.maxSharedCol);
      if (overlapMax < overlapMin) continue;

      pairs.push({
        classification: 'sequence_compatible_reciprocal',
        sampleA: a.sampleId,
        sampleB: b.sampleId,
        switchDirectionA: dirA,
        switchDirectionB: dirB,
        overlap: { minSharedCol: overlapMin, maxSharedCol: overlapMax },
      });
    }
  }

  return {
    pairs,
    classification: pairs.length > 0 ? 'sequence_compatible_reciprocal' : 'insufficient',
    disclaimer,
  };
}

/**
 * @param {ReturnType<import('./originInference.js').inferParentalOrigin>} origin
 * @returns {'A_to_B'|'B_to_A'|null}
 */
function switchDirection(origin) {
  const segs = origin.segments;
  if (!segs || segs.length !== 2) return null;
  if (segs[0].parent === 'A' && segs[1].parent === 'B') return 'A_to_B';
  if (segs[0].parent === 'B' && segs[1].parent === 'A') return 'B_to_A';
  return null;
}
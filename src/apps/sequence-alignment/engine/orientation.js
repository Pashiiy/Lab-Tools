/**
 * Forward vs reverse-complement query orientation via dual pairwise alignment.
 */

import { reverseComplement } from './dna.js';
import { alignPairwise } from './pairwiseAligner.js';

function alignedInformativeLength(result) {
  if (!result?.alignedRef) return 0;
  let n = 0;
  for (let i = 0; i < result.alignedRef.length; i++) {
    const r = result.alignedRef[i];
    const q = result.alignedQuery[i];
    if (r !== '-' && q !== '-' && r !== 'N' && q !== 'N') n++;
  }
  return n;
}

/**
 * @param {{
 *   reference: string,
 *   query: string,
 *   mode?: 'global'|'local'|'semi_global',
 *   scores: { match, mismatch, gapOpen, gapExtend },
 *   ambiguousMatchScore?: number,
 *   ambiguityScoreRatio?: number,
 * }} params
 */
export function alignWithOrientationDetection({
  reference,
  query,
  mode = 'global',
  scores,
  ambiguousMatchScore,
  ambiguityScoreRatio = 0.05,
}) {
  const forwardQuery = query;
  const rcQuery = reverseComplement(query);

  const forwardResult = alignPairwise({
    reference,
    query: forwardQuery,
    mode,
    scores,
    ambiguousMatchScore,
  });
  const reverseResult = alignPairwise({
    reference,
    query: rcQuery,
    mode,
    scores,
    ambiguousMatchScore,
  });

  const fScore = forwardResult.score ?? -Infinity;
  const rScore = reverseResult.score ?? -Infinity;
  const fLen = alignedInformativeLength(forwardResult);
  const rLen = alignedInformativeLength(reverseResult);

  let chosen = 'forward';
  if (rScore > fScore) chosen = 'reverse_complement';
  else if (rScore === fScore && rLen > fLen) chosen = 'reverse_complement';

  const winnerScore = Math.max(fScore, rScore);
  const loserScore = Math.min(fScore, rScore);
  const sameLen = fLen === rLen;
  const close =
    winnerScore !== 0 &&
    Math.abs(winnerScore - loserScore) <= Math.abs(winnerScore) * ambiguityScoreRatio;
  const ambiguous = close && sameLen && Math.abs(fScore - rScore) > 1e-9;

  const orientedQuery = chosen === 'forward' ? forwardQuery : rcQuery;

  return {
    chosen,
    forwardResult,
    reverseResult,
    ambiguous,
    orientedQuery,
  };
}
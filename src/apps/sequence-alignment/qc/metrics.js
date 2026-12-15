/**
 * Alignment QC metrics from a pairwise alignment result.
 */

import { isExactBaseMatch, isInformativePair } from '../engine/dna.js';

/**
 * @param {{
 *   alignedRef: string,
 *   alignedQuery: string,
 *   refStart?: number,
 *   refEnd?: number,
 *   queryStart?: number,
 *   queryEnd?: number,
 *   identityBp?: number,
 *   identityGapInclusive?: number,
 *   referenceLength?: number,
 *   queryLength?: number,
 *   orientation?: string,
 *   chosenOrientation?: string,
 * }} alignmentResult
 */
/**
 * Per-read Phred summary for QC tables (raw or trimmed slice).
 * @param {string} [sequence]
 * @param {number[]|null} [qualities]
 */
export function computeReadQualityMetrics(sequence = '', qualities = null) {
  const seq = sequence ?? '';
  const quals = qualities ?? [];
  const n = quals.length;
  if (n === 0) {
    return {
      length: seq.length,
      mean: null,
      median: null,
      q20Fraction: null,
      q30Fraction: null,
      nCount: [...seq].filter((c) => c === 'N').length,
    };
  }
  const sorted = [...quals].sort((a, b) => a - b);
  const mean = quals.reduce((a, b) => a + b, 0) / n;
  const median = sorted[Math.floor(n / 2)];
  const q20 = quals.filter((q) => q >= 20).length;
  const q30 = quals.filter((q) => q >= 30).length;
  return {
    length: Math.max(seq.length, n),
    mean,
    median,
    q20Fraction: q20 / n,
    q30Fraction: q30 / n,
    nCount: [...seq.slice(0, n)].filter((c) => c === 'N').length,
  };
}

export function computeAlignmentMetrics(alignmentResult) {
  const {
    alignedRef = '',
    alignedQuery = '',
    refStart = 0,
    refEnd = 0,
    queryStart = 0,
    queryEnd = 0,
    identityBp,
    identityGapInclusive,
    referenceLength,
    queryLength,
    orientation,
    chosenOrientation,
  } = alignmentResult;

  const refAlignedLen = alignedRef.replace(/-/g, '').length;
  const queryAlignedLen = alignedQuery.replace(/-/g, '').length;

  let subs = 0;
  let insBases = 0;
  let delBases = 0;
  let exact = 0;
  let informative = 0;

  for (let i = 0; i < alignedRef.length; i++) {
    const r = alignedRef[i];
    const q = alignedQuery[i];
    if (r === '-' && q === '-') continue;
    if (r === '-' && q !== '-') {
      insBases++;
      continue;
    }
    if (r !== '-' && q === '-') {
      delBases++;
      continue;
    }
    if (isInformativePair(r, q)) {
      informative++;
      if (isExactBaseMatch(r, q)) exact++;
      else subs++;
    } else if (!isExactBaseMatch(r, q)) {
      subs++;
    }
  }

  const refLen = referenceLength ?? Math.max(refEnd, refAlignedLen);
  const qLen = queryLength ?? Math.max(queryEnd, queryAlignedLen);
  const refCovered = refEnd - refStart;
  const queryCovered = queryEnd - queryStart;

  return {
    referenceLength: refLen,
    queryLength: qLen,
    refAlignedBases: refAlignedLen,
    queryAlignedBases: queryAlignedLen,
    refSpan: [refStart, refEnd],
    querySpan: [queryStart, queryEnd],
    coverageRef: refLen > 0 ? refCovered / refLen : 0,
    coverageQuery: qLen > 0 ? queryCovered / qLen : 0,
    identityBp: identityBp ?? (informative ? exact / informative : 0),
    identityGapInclusive:
      identityGapInclusive ??
      (alignedRef.length ? exact / alignedRef.length : 0),
    substitutionCount: subs,
    insertionBases: insBases,
    deletionBases: delBases,
    orientation: orientation ?? chosenOrientation ?? null,
  };
}
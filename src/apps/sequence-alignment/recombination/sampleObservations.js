import { alignPairwise } from '../engine/pairwiseAligner.js';
import { GENERAL } from '../constants/scoring.js';
import { normalizeSequence } from '../engine/dna.js';
import { inferParentalOrigin } from './originInference.js';

function queryBaseAtRefIndex(alignedRef, alignedQuery, refIndex) {
  let pos = 0;
  for (let i = 0; i < alignedRef.length; i++) {
    const r = alignedRef[i];
    if (r === '-') continue;
    if (pos === refIndex) {
      const q = alignedQuery[i];
      return q === '-' ? null : q;
    }
    pos++;
  }
  return null;
}

function queryIndexAtRefIndex(alignedRef, alignedQuery, refIndex) {
  let pos = 0;
  let qPos = 0;
  for (let i = 0; i < alignedRef.length; i++) {
    const r = alignedRef[i];
    const q = alignedQuery[i];
    if (r !== '-') {
      if (pos === refIndex) {
        return q === '-' ? null : qPos;
      }
      pos++;
    }
    if (q !== '-') qPos++;
  }
  return null;
}

/**
 * Map a sample read onto parent-A coordinates and read alleles at marker sites.
 */
export function buildMarkerObservationsForSample({
  sample,
  parentA,
  markers,
  scores = GENERAL,
  mode = 'fasta',
}) {
  const parentSeq =
    typeof parentA === 'string' ? parentA : normalizeSequence(parentA?.sequence ?? '');
  const seq = normalizeSequence(sample.trimmedSequence || sample.rawSequence || '');
  if (!parentSeq || !seq) return [];

  const aln = alignPairwise({
    reference: parentSeq,
    query: seq,
    mode: 'semi_global',
    scores,
  });

  return (markers ?? []).map((m) => {
    if (m.parentAPos == null) {
      return {
        markerId: m.id,
        observedBase: '',
        quality: null,
        mappingAmbiguous: true,
      };
    }
    const observedBase = queryBaseAtRefIndex(
      aln.alignedRef,
      aln.alignedQuery,
      m.parentAPos
    );
    let quality = null;
    if (mode === 'phred' && sample.qualities?.length && observedBase) {
      const qIdx = queryIndexAtRefIndex(
        aln.alignedRef,
        aln.alignedQuery,
        m.parentAPos
      );
      if (qIdx != null && qIdx < sample.qualities.length) {
        quality = sample.qualities[qIdx];
      }
    }
    return {
      markerId: m.id,
      observedBase: observedBase ?? '',
      quality,
      mappingAmbiguous: !observedBase,
    };
  });
}

export function inferAllSampleOrigins({
  samples,
  parentA,
  markers,
  switchPenalty = 8,
  scores = GENERAL,
}) {
  return (samples ?? [])
    .filter((s) => (s.rawSequence || '').length > 0)
    .map((sample) => {
      const usePhred = Boolean(sample.qualities?.length);
      const observations = buildMarkerObservationsForSample({
        sample,
        parentA,
        markers,
        scores,
        mode: usePhred ? 'phred' : 'fasta',
      });
      const originResult = inferParentalOrigin({
        markers,
        observations,
        switchPenalty,
        mode: usePhred ? 'phred' : 'fasta',
        scores,
      });
      const sharedLength = Math.max(
        1,
        ...(markers ?? []).map((m) => (m.sharedCol ?? 0) + 1)
      );
      originResult._sharedLength = sharedLength;
      return {
        sampleId: sample.id,
        sampleName: sample.displayName,
        originResult,
        observations,
      };
    });
}
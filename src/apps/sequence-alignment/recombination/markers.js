/**
 * Informative parent–parent markers along a shared alignment axis.
 * parentA is the pairwise reference; parentB is the query.
 */

import { GENERAL } from '../constants/scoring.js';
import { alignPairwise } from '../engine/pairwiseAligner.js';
import { isExactBaseMatch, isInformativePair, normalizeSequence } from '../engine/dna.js';

const UNAMBIG = new Set(['A', 'C', 'G', 'T']);

function isAcgt(ch) {
  return ch != null && UNAMBIG.has(String(ch).toUpperCase());
}

/**
 * @param {{ parentA: string, parentB: string, alignment?: { alignedRef: string, alignedQuery: string } }} params
 */
export function buildInformativeMarkers({ parentA, parentB, alignment }) {
  const warnings = [];
  const aNorm = normalizeSequence(parentA);
  const bNorm = normalizeSequence(parentB);

  let parentAlignment = alignment;
  if (!parentAlignment) {
    parentAlignment = alignPairwise({
      reference: aNorm,
      query: bNorm,
      mode: 'global',
      scores: GENERAL,
    });
  }

  const alignedA = parentAlignment.alignedRef ?? '';
  const alignedB = parentAlignment.alignedQuery ?? '';
  const len = alignedA.length;

  if (alignedA.length !== alignedB.length) {
    warnings.push('Parent alignment row lengths differ; markers may be unreliable.');
  }

  const markers = [];
  let posA = 0;
  let posB = 0;
  let informativeCols = 0;
  let identicalInformative = 0;
  let markerIndex = 0;

  for (let col = 0; col < len; col++) {
    const baseA = alignedA[col];
    const baseB = alignedB[col];
    const gapA = baseA === '-';
    const gapB = baseB === '-';

    if (gapA && gapB) continue;

    if (!gapA && !gapB) {
      if (isInformativePair(baseA, baseB)) {
        informativeCols++;
        if (isExactBaseMatch(baseA, baseB)) {
          identicalInformative++;
        } else {
          markers.push({
            id: `m${markerIndex++}`,
            sharedCol: col,
            parentAPos: posA,
            parentBPos: posB,
            alleleA: baseA.toUpperCase(),
            alleleB: baseB.toUpperCase(),
            type: 'substitution',
            excluded: false,
          });
        }
      }
      if (!gapA) posA++;
      if (!gapB) posB++;
      continue;
    }

    // Indel relative to parent A
    if (!gapA && gapB) {
      markers.push({
        id: `m${markerIndex++}`,
        sharedCol: col,
        parentAPos: posA,
        parentBPos: null,
        alleleA: baseA.toUpperCase(),
        alleleB: '-',
        type: 'deletion',
        excluded: false,
      });
      posA++;
      continue;
    }

    if (gapA && !gapB) {
      markers.push({
        id: `m${markerIndex++}`,
        sharedCol: col,
        parentAPos: null,
        parentBPos: posB,
        alleleA: '-',
        alleleB: baseB.toUpperCase(),
        type: 'insertion',
        excluded: false,
      });
      posB++;
    }
  }

  const identicalFraction =
    informativeCols > 0 ? identicalInformative / informativeCols : aNorm === bNorm ? 1 : 0;

  if (markers.length === 0 && aNorm !== bNorm) {
    warnings.push('No ACGT substitution markers; parents may differ only by indels or ambiguous IUPAC.');
  }

  return {
    markers,
    parentAlignment,
    identicalFraction,
    warnings,
  };
}

/**
 * @param {Array<{ id: string, excluded?: boolean }>} markers
 * @param {string} id
 */
export function excludeMarker(markers, id) {
  return markers.map((m) => (m.id === id ? { ...m, excluded: true } : m));
}

export { isAcgt };
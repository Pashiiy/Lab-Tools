import { buildCoordinateMaps } from '../engine/coordinateMaps.js';

/**
 * Query indices of the two bases retained adjacent to an alignment-column deletion
 * (not a synthetic gap in the chromatogram).
 *
 * @returns {{ leftIdx: number|null, rightIdx: number|null }}
 */
export function deletionJunctionQueryFlanks(alignedRef, alignedQuery, alignmentColumns) {
  if (!alignmentColumns || alignmentColumns.length < 2) {
    return { leftIdx: null, rightIdx: null };
  }
  const [colStart, colEnd] = alignmentColumns;
  const maps = buildCoordinateMaps(alignedRef, alignedQuery);
  let leftIdx = null;
  for (let c = colStart - 1; c >= 0; c--) {
    const q = maps.columnToQuery(c);
    if (q != null) {
      leftIdx = q;
      break;
    }
  }
  let rightIdx = null;
  for (let c = colEnd; c < alignedQuery.length; c++) {
    const q = maps.columnToQuery(c);
    if (q != null) {
      rightIdx = q;
      break;
    }
  }
  return { leftIdx, rightIdx };
}

/**
 * Map ungapped query index from pairwise alignment (trimmed, oriented query)
 * to base index in ChromatogramViewer display coordinates.
 */
export function alignmentQueryIndexToDisplaySeqIndex(
  queryIdx,
  { trimInterval, rawLength, orientation }
) {
  if (queryIdx == null || rawLength <= 0) return null;
  const trimStart = trimInterval?.start ?? 0;
  const rawIdx = trimStart + queryIdx;
  if (orientation === 'reverse_complement' || orientation === 'reverse') {
    return rawLength - 1 - rawIdx;
  }
  return rawIdx;
}
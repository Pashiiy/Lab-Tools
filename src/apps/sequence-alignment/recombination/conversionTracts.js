/**
 * Conversion-compatible tracts: internal A–B–A or B–A–B segment patterns.
 * Labeled as compatibility only — not gene_conversion_proven.
 */

/**
 * @param {ReturnType<import('./originInference.js').inferParentalOrigin>} originResult
 * @param {Array<{ id: string, sharedCol: number }>} markers
 */
export function findConversionCompatibleTracts(originResult, markers) {
  const { segments, transitions } = originResult;
  const markerById = new Map(markers.map((m) => [m.id, m]));

  const colOf = (id) => markerById.get(id)?.sharedCol ?? 0;

  /** @type {Array<{
   *   label: 'conversion_compatible_tract',
   *   pattern: 'A-B-A'|'B-A-B',
   *   middleSegmentIndex: number,
   *   minSharedCol: number,
   *   maxSharedCol: number,
   *   minTractLengthSharedCols: number,
   *   maxTractLengthSharedCols: number,
   *   markerIds: string[]
   * }>} */
  const tracts = [];

  if (!segments || segments.length < 3) {
    return { tracts, disclaimer: 'conversion_compatible_tract is not gene_conversion_proven' };
  }

  for (let i = 1; i < segments.length - 1; i++) {
    const left = segments[i - 1];
    const mid = segments[i];
    const right = segments[i + 1];
    if (left.parent !== right.parent || mid.parent === left.parent) continue;

    const pattern = `${left.parent}-${mid.parent}-${right.parent}`;
    if (pattern !== 'A-B-A' && pattern !== 'B-A-B') continue;

    const midStartCol = colOf(mid.markerIds[0]);
    const midEndCol = colOf(mid.markerIds[mid.markerIds.length - 1]);

    const trBefore = transitions[i - 1];
    const trAfter = transitions[i];

    const minCol = midStartCol;
    const maxCol = midEndCol;

    const minLen = Math.max(0, midEndCol - midStartCol);
    const boundLo = trBefore?.uncertainty?.minSharedCol ?? midStartCol;
    const boundHi = trAfter?.uncertainty?.maxSharedCol ?? midEndCol;
    const maxLen = Math.max(minLen, boundHi - boundLo);

    tracts.push({
      label: 'conversion_compatible_tract',
      pattern,
      middleSegmentIndex: i,
      minSharedCol: minCol,
      maxSharedCol: maxCol,
      minTractLengthSharedCols: minLen,
      maxTractLengthSharedCols: maxLen,
      markerIds: mid.markerIds,
    });
  }

  return {
    tracts,
    disclaimer: 'conversion_compatible_tract is not gene_conversion_proven',
  };
}
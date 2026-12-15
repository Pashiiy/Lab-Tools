/**
 * Alignment-column ↔ sequence coordinate maps.
 *
 * Invariant: reference gaps do **not** advance the reference coordinate.
 * Columns are zero-based; reference/query positions are zero-based half-open
 * indices into the original ungapped sequences.
 */

/**
 * @param {string} alignedRef gapped reference row
 * @param {string} alignedQuery gapped query row
 * @param {number} [refStart=0] reference index at column 0 when alignedRef[0] is a base (not '-')
 * @param {number} [queryStart=0] query index at column 0 when alignedQuery[0] is a base
 */
export function buildCoordinateMaps(
  alignedRef,
  alignedQuery,
  refStart = 0,
  queryStart = 0,
) {
  const n = alignedRef.length;
  const columnToRef = new Array(n);
  const columnToQuery = new Array(n);

  let refPos = refStart;
  let queryPos = queryStart;
  let refMin = null;
  let refMax = 0;
  let queryMin = null;
  let queryMax = 0;

  for (let col = 0; col < n; col++) {
    const r = alignedRef[col];
    const q = alignedQuery[col];

    columnToRef[col] = r === '-' ? null : refPos;
    columnToQuery[col] = q === '-' ? null : queryPos;

    if (r !== '-') {
      if (refMin === null) refMin = refPos;
      refMax = refPos + 1;
      refPos++;
    }
    if (q !== '-') {
      if (queryMin === null) queryMin = queryPos;
      queryMax = queryPos + 1;
      queryPos++;
    }
  }

  const refToColumn = new Map();
  const queryToColumn = new Map();
  for (let col = 0; col < n; col++) {
    if (columnToRef[col] != null) refToColumn.set(columnToRef[col], col);
    if (columnToQuery[col] != null) queryToColumn.set(columnToQuery[col], col);
  }

  return {
    columnToRef: (col) => columnToRef[col] ?? null,
    columnToQuery: (col) => columnToQuery[col] ?? null,
    refToColumn: (pos) => refToColumn.get(pos) ?? null,
    queryToColumn: (pos) => queryToColumn.get(pos) ?? null,
    refSpan: refMin == null ? [0, 0] : [refMin, refMax],
    querySpan: queryMin == null ? [0, 0] : [queryMin, queryMax],
    length: n,
  };
}
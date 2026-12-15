/**
 * Multiple-testing adjustments for descriptive enrichment / motif stats.
 */

/**
 * Benjamini–Hochberg FDR adjustment (independent or positive regression dependent tests).
 * @param {number[]} pValues
 * @returns {number[]} adjusted p-values, same order as input
 */
export function benjaminiHochberg(pValues) {
  const m = pValues.length;
  if (m === 0) return [];

  const indexed = pValues.map((p, i) => ({ p: Math.min(1, Math.max(0, p)), i }));
  indexed.sort((a, b) => a.p - b.p);

  const adjusted = new Array(m);
  let minSoFar = 1;
  for (let rank = m; rank >= 1; rank--) {
    const { p, i } = indexed[rank - 1];
    const adj = Math.min(1, (p * m) / rank);
    minSoFar = Math.min(minSoFar, adj);
    adjusted[i] = minSoFar;
  }
  return adjusted;
}

/**
 * Holm step-down adjustment.
 * @param {number[]} pValues
 * @returns {number[]}
 */
export function holm(pValues) {
  const m = pValues.length;
  if (m === 0) return [];

  const indexed = pValues.map((p, i) => ({ p: Math.min(1, Math.max(0, p)), i }));
  indexed.sort((a, b) => a.p - b.p);

  const adjusted = new Array(m);
  let prev = 0;
  for (let k = 0; k < m; k++) {
    const factor = m - k;
    const val = Math.min(1, indexed[k].p * factor);
    const step = Math.max(prev, val);
    adjusted[indexed[k].i] = step;
    prev = step;
  }
  return adjusted;
}
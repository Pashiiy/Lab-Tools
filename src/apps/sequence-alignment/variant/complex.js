/**
 * Group nearby raw deletion gap runs into complex regions without mutating inputs.
 */

/**
 * @param {{ rawRefInterval: [number, number], deletedSequence?: string, size?: number }[]} deletions
 * @param {{ maxRetainedBasesBetween?: number }} [options]
 */
export function groupComplexDeletions(deletions, { maxRetainedBasesBetween = 3 } = {}) {
  if (!deletions.length) return [];

  const sorted = [...deletions].sort((a, b) => a.rawRefInterval[0] - b.rawRefInterval[0]);
  /** @type {typeof sorted[]} */
  const groups = [];
  let current = [sorted[0]];

  const gapBetween = (a, b) => b.rawRefInterval[0] - a.rawRefInterval[1];

  for (let i = 1; i < sorted.length; i++) {
    const prev = current[current.length - 1];
    const d = sorted[i];
  const retained = gapBetween(prev, d);
    if (retained <= maxRetainedBasesBetween) {
      current.push(d);
    } else {
      groups.push(current);
      current = [d];
    }
  }
  groups.push(current);

  return groups.map((gapRuns) => {
    const outerStart = gapRuns[0].rawRefInterval[0];
    const outerEnd = gapRuns[gapRuns.length - 1].rawRefInterval[1];
    const totalDeletedBases = gapRuns.reduce(
      (s, d) => s + (d.size ?? d.rawRefInterval[1] - d.rawRefInterval[0]),
      0,
    );
    let retainedInternalBases = 0;
    for (let i = 1; i < gapRuns.length; i++) {
      retainedInternalBases += gapRuns[i].rawRefInterval[0] - gapRuns[i - 1].rawRefInterval[1];
    }
    return {
      gapRuns: gapRuns.map((g) => ({ ...g })),
      outerSpan: [outerStart, outerEnd],
      gapCount: gapRuns.length,
      totalDeletedBases,
      retainedInternalBases,
      insertedBases: 0,
      netLengthChange: -totalDeletedBases,
      isComplex: gapRuns.length > 1 || retainedInternalBases > 0,
    };
  });
}
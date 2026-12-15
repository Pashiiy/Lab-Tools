/**
 * Row data for reference deletion location map figures.
 */

/**
 * @param {{
 *   referenceLength: number,
 *   variants: Record<string, unknown>[],
 *   sampleId?: string|null,
 * }} params
 */
export function buildDeletionMapRows({ referenceLength, variants, sampleId = null }) {
  const L = referenceLength ?? 0;
  const rows = (variants ?? [])
    .filter(
      (v) =>
        v.type === 'deletion' &&
        v.rawRefInterval &&
        (sampleId == null || v.sampleId === sampleId)
    )
    .map((v, idx) => {
      const [start, end] = v.rawRefInterval;
      return {
        id: `${v.sampleId ?? 'ref'}-${idx}`,
        sampleId: v.sampleId,
        start,
        end,
        start1: start + 1,
        end1: end,
        size: v.size ?? end - start,
        leftPct: L > 0 ? (start / L) * 100 : 0,
        widthPct: L > 0 ? Math.max(((end - start) / L) * 100, 0.2) : 0,
        deletedSequence: v.deletedSequence,
      };
    });
  return { referenceLength: L, deletions: rows };
}
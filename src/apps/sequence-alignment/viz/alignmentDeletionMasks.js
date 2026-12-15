/**
 * Per-reference evaluable / deleted masks from gapped alignments (for D/E frequency).
 */

/**
 * @param {{
 *   referenceLength: number,
 *   alignments: { sampleId: string, alignedRef: string, alignedQuery: string, refStart?: number }[],
 * }} params
 */
export function buildAlignmentDeletionMasks({ referenceLength, alignments }) {
  const L = referenceLength ?? 0;
  const rows = [];

  for (const aln of alignments ?? []) {
    const evaluableMask = new Array(L).fill(false);
    const deletedMask = new Array(L).fill(false);
    const ref = aln.alignedRef ?? '';
    const qry = aln.alignedQuery ?? '';
    let refPos = aln.refStart ?? 0;

    for (let col = 0; col < ref.length; col++) {
      const r = ref[col];
      const q = qry[col];
      if (r === '-') continue;
      if (refPos >= 0 && refPos < L) {
        evaluableMask[refPos] = true;
        if (q === '-') deletedMask[refPos] = true;
      }
      refPos++;
    }

    rows.push({
      sampleId: aln.sampleId,
      evaluableMask,
      deletedMask,
    });
  }

  return rows;
}
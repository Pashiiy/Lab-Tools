/**
 * Per-reference-position retained / deleted / uncovered counts across samples.
 */

/**
 * @param {{
 *   referenceLength: number,
 *   alignments: { sampleId: string, alignedRef: string, alignedQuery: string, refStart?: number }[],
 * }} params
 */
export function buildCoverageTracks({ referenceLength, alignments }) {
  const L = referenceLength ?? 0;
  const retained = new Uint32Array(L);
  const deleted = new Uint32Array(L);
  const uncovered = new Uint32Array(L);

  for (let i = 0; i < L; i++) uncovered[i] = alignments?.length ?? 0;

  for (const aln of alignments ?? []) {
    const ref = aln.alignedRef ?? '';
    const qry = aln.alignedQuery ?? '';
    let refPos = aln.refStart ?? 0;
    const touched = new Uint8Array(L);

    for (let col = 0; col < ref.length; col++) {
      const r = ref[col];
      const q = qry[col];
      if (r === '-') continue;
      if (refPos < 0 || refPos >= L) {
        refPos++;
        continue;
      }
      touched[refPos] = 1;
      if (q === '-') {
        deleted[refPos]++;
      } else {
        retained[refPos]++;
      }
      refPos++;
    }

    for (let i = 0; i < L; i++) {
      if (touched[i]) uncovered[i]--;
    }
  }

  const positions = [];
  for (let i = 0; i < L; i++) {
    positions.push({
      refPos: i,
      refPos1: i + 1,
      retained: retained[i],
      deleted: deleted[i],
      uncovered: uncovered[i],
    });
  }

  return { referenceLength: L, positions };
}

/**
 * Line-chart series for retained / deleted / uncovered counts (optional binning).
 *
 * @param {{
 *   referenceLength: number,
 *   alignments: { sampleId: string, alignedRef: string, alignedQuery: string, refStart?: number }[],
 *   maxPoints?: number,
 * }} params
 */
export function buildCoverageChartSeries({ referenceLength, alignments, maxPoints = 2000 }) {
  const cov = buildCoverageTracks({ referenceLength, alignments });
  const L = cov.referenceLength;
  const positions = cov.positions;
  if (!L || !alignments?.length) {
    return { points: [], countingUnit: 'reads', binned: false };
  }

  const nReads = alignments.length;
  const binWidth = L > maxPoints ? Math.ceil(L / maxPoints) : 1;
  const binned = binWidth > 1;
  const points = [];

  if (!binned) {
    for (const p of positions) {
      points.push({
        position: p.refPos1,
        retained: p.retained,
        deleted: p.deleted,
        uncovered: p.uncovered,
        readDepth: nReads,
      });
    }
  } else {
    for (let start = 0; start < L; start += binWidth) {
      const end = Math.min(L, start + binWidth);
      let retained = 0;
      let deleted = 0;
      let uncovered = 0;
      for (let i = start; i < end; i++) {
        retained += positions[i].retained;
        deleted += positions[i].deleted;
        uncovered += positions[i].uncovered;
      }
      points.push({
        position: Math.floor((start + end) / 2) + 1,
        retained,
        deleted,
        uncovered,
        readDepth: nReads,
        binWidth,
      });
    }
  }

  return { points, countingUnit: 'reads', binned, binWidth, readDepth: nReads };
}
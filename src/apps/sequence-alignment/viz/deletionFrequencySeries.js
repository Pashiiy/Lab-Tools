/**
 * Chart + CSV rows for per-base deletion frequency D(x)/E(x).
 */

import { perBaseDeletionFrequency } from '../stats/deletionFrequency.js';
import { buildAlignmentDeletionMasks } from './alignmentDeletionMasks.js';

const COUNTING_UNIT = 'evaluable reads per position';

/**
 * @param {{
 *   referenceLength: number,
 *   alignments: { sampleId: string, alignedRef: string, alignedQuery: string, refStart?: number }[],
 *   maxPoints?: number,
 * }} params
 */
export function buildPerBaseDeletionFrequencySeries({
  referenceLength,
  alignments,
  maxPoints = 2000,
}) {
  const L = referenceLength ?? 0;
  if (L === 0 || !alignments?.length) {
    return {
      points: [],
      countingUnit: COUNTING_UNIT,
      hasData: false,
      binned: false,
    };
  }

  const maskRows = buildAlignmentDeletionMasks({ referenceLength: L, alignments });
  const { frequency, deletedCount, evaluableCount } = perBaseDeletionFrequency({
    samples: maskRows,
    refLength: L,
  });

  const binWidth =
    L > maxPoints ? Math.ceil(L / maxPoints) : 1;
  const binned = binWidth > 1;

  const points = [];
  if (!binned) {
    for (let x = 0; x < L; x++) {
      const e = evaluableCount[x];
      const d = deletedCount[x];
      points.push({
        position: x + 1,
        frequency: frequency[x],
        deleted: d,
        evaluable: e,
        missing: e === 0,
      });
    }
  } else {
    for (let start = 0; start < L; start += binWidth) {
      const end = Math.min(L, start + binWidth);
      let sumD = 0;
      let sumE = 0;
      let evalPositions = 0;
      for (let x = start; x < end; x++) {
        sumD += deletedCount[x];
        sumE += evaluableCount[x];
        if (evaluableCount[x] > 0) evalPositions++;
      }
      const freq = sumE === 0 ? null : sumD / sumE;
      points.push({
        position: Math.floor((start + end) / 2) + 1,
        positionStart: start + 1,
        positionEnd: end,
        frequency: freq,
        deleted: sumD,
        evaluable: sumE,
        missing: evalPositions === 0,
        binWidth,
      });
    }
  }

  return {
    points,
    countingUnit: COUNTING_UNIT,
    hasData: points.some((p) => !p.missing),
    binned,
    binWidth,
  };
}

/** @param {ReturnType<typeof buildPerBaseDeletionFrequencySeries>['points']} points */
export function deletionFrequencyToCsv(points) {
  const cols = ['refPosition1', 'frequency', 'deletedCount', 'evaluableCount'];
  const lines = [cols.join(',')];
  for (const p of points ?? []) {
    const freq = p.frequency == null ? '' : String(p.frequency);
    lines.push(
      [p.position, freq, p.deleted ?? '', p.evaluable ?? ''].join(',')
    );
  }
  return `${lines.join('\n')}\n`;
}
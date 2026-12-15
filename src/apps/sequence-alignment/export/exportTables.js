/**
 * CSV table builders for variants, metrics, and breakpoints.
 */

import { variantsToCsv } from '../utils/exportVariantsCsv.js';

export { variantsToCsv as variantsCsv };

function esc(v) {
  const s = v == null ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/**
 * @param {Map<string, Record<string, unknown>>|Record<string, unknown>[]} metricsBySample
 * @param {{ id: string, displayName?: string }[]} samples
 */
export function metricsToCsv(metricsBySample, samples) {
  const map =
    metricsBySample instanceof Map
      ? metricsBySample
      : new Map((metricsBySample ?? []).map((m) => [m.sampleId, m]));
  const cols = [
    'sampleId',
    'displayName',
    'identityBp',
    'substitutionCount',
    'insertionBases',
    'deletionBases',
    'orientation',
    'score',
  ];
  const lines = [cols.join(',')];
  for (const s of samples ?? []) {
    const m = map.get(s.id) ?? {};
    lines.push(
      cols
        .map((c) => {
          if (c === 'displayName') return esc(s.displayName);
          if (c === 'sampleId') return esc(s.id);
          return esc(m[c]);
        })
        .join(',')
    );
  }
  return `${lines.join('\n')}\n`;
}

/**
 * @param {Record<string, unknown>[]} variants
 */
export function breakpointsToCsv(variants) {
  const dels = (variants ?? []).filter((v) => v.type === 'deletion' && v.rawRefInterval);
  const cols = ['sampleId', 'start1', 'end1', 'size', 'deletedSequence'];
  const lines = [cols.join(',')];
  for (const v of dels) {
    const [s, e] = v.rawRefInterval;
    lines.push(
      [
        esc(v.sampleId),
        esc(s + 1),
        esc(e),
        esc(v.size),
        esc(v.deletedSequence),
      ].join(',')
    );
  }
  return `${lines.join('\n')}\n`;
}
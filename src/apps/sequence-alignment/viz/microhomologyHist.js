/**
 * Microhomology length distribution at deletion junctions.
 */

import { analyzeMicrohomology } from '../junction/microhomology.js';
import { normalizeIndel } from '../variant/normalize.js';

/**
 * @param {{
 *   reference: string,
 *   variants: Record<string, unknown>[],
 * }} params
 */
export function buildMicrohomologyHist({ reference, variants }) {
  const ref = reference ?? '';
  const lengths = [];

  if (!ref.length) {
    return { bins: [], rows: [], countingUnit: 'deletion events' };
  }

  const dels = (variants ?? []).filter((v) => v.type === 'deletion' && v.rawRefInterval);
  for (const v of dels) {
    const [start, end] = v.rawRefInterval;
    const deleted = v.deletedSequence ?? ref.slice(start, end);

    if (v.junctionMicrohomology?.length != null) {
      lengths.push(Number(v.junctionMicrohomology.length) || 0);
      continue;
    }
    if (v.microhomologyLength != null) {
      lengths.push(Number(v.microhomologyLength) || 0);
      continue;
    }

    let equivalentPlacements = null;
    try {
      const norm = normalizeIndel({
        reference: ref,
        refInterval: [start, end],
        deletedSequence: deleted,
      });
      equivalentPlacements = norm?.equivalentPlacements ?? null;
    } catch {
      equivalentPlacements = null;
    }

    const mh = analyzeMicrohomology({
      reference: ref,
      deletionInterval: [start, end],
      equivalentPlacements,
    });
    lengths.push(mh.length ?? 0);
  }

  const counts = new Map();
  for (const len of lengths) {
    counts.set(len, (counts.get(len) ?? 0) + 1);
  }

  const bins = [...counts.entries()]
    .map(([length, count]) => ({
      length: Number(length),
      label: Number(length) === 0 ? '0 bp' : `${length} bp`,
      count,
    }))
    .sort((a, b) => a.length - b.length);

  const rows = dels.map((v, i) => ({
    sampleId: v.sampleId,
    start1: v.rawRefInterval[0] + 1,
    end1: v.rawRefInterval[1],
    microhomologyLength: lengths[i] ?? 0,
  }));

  return { bins, rows, countingUnit: 'deletion events' };
}
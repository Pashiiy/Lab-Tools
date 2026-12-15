/**
 * Deletion size figures: per-event bars, histogram, scatter, per-sample summary.
 */

function deletionRows(variants) {
  return (variants ?? [])
    .filter((v) => v.type === 'deletion' && v.rawRefInterval)
    .map((v, idx) => {
      const [start, end] = v.rawRefInterval;
      const size = v.size ?? end - start;
      return {
        id: `${v.sampleId ?? 'na'}-${idx}`,
        sampleId: v.sampleId,
        start,
        end,
        start1: start + 1,
        end1: end,
        size,
        label: `${v.sampleId ?? '—'} ${start + 1}–${end}`,
      };
    });
}

/**
 * Horizontal bar chart rows (one bar per deletion event).
 */
export function buildIndividualDeletionSizeRows(variants) {
  const rows = deletionRows(variants);
  return rows
    .slice()
    .sort((a, b) => b.size - a.size || a.start - b.start)
    .map((r) => ({
      ...r,
      barLabel: `${r.size} bp`,
    }));
}

/**
 * @param {Record<string, unknown>[]} variants
 * @param {{ binWidth?: number }} [options]
 */
export function buildDeletionSizeHistogram(variants, { binWidth = 10 } = {}) {
  const dels = deletionRows(variants);
  if (!dels.length) return [];
  const counts = new Map();
  for (const d of dels) {
    const bin = Math.floor(d.size / binWidth) * binWidth;
    const label = bin === 0 ? `1–${binWidth}` : `${bin + 1}–${bin + binWidth}`;
    const key = `${bin}:${label}`;
    const prev = counts.get(key) ?? { binStart: bin, label, count: 0 };
    prev.count++;
    counts.set(key, prev);
  }
  return [...counts.values()].sort((a, b) => a.binStart - b.binStart);
}

/** Start vs end scatter (one point per deletion event). */
export function buildDeletionStartEndScatter(variants) {
  return deletionRows(variants).map((r) => ({
    start1: r.start1,
    end1: r.end1,
    size: r.size,
    sampleId: r.sampleId,
    name: r.label,
  }));
}

/**
 * Per-sample total deleted bp, largest single deletion, net length change vs reference.
 *
 * @param {{
 *   variants: Record<string, unknown>[],
 *   samples: { id: string, displayName?: string }[],
 *   referenceLength: number,
 * }} params
 */
export function buildPerSampleDeletionSizeSummary({
  variants,
  samples,
  referenceLength = 0,
}) {
  const bySample = new Map();
  for (const s of samples ?? []) {
    bySample.set(s.id, {
      sampleId: s.id,
      label: s.displayName ?? s.id,
      deletionEvents: 0,
      totalDeletedBp: 0,
      largestDeletion: 0,
      netLengthChange: 0,
    });
  }

  for (const v of variants ?? []) {
    if (v.type !== 'deletion' || !v.rawRefInterval) continue;
    const row = bySample.get(v.sampleId);
    if (!row) continue;
    const size = v.size ?? v.rawRefInterval[1] - v.rawRefInterval[0];
    row.deletionEvents++;
    row.totalDeletedBp += size;
    row.largestDeletion = Math.max(row.largestDeletion, size);
    row.netLengthChange -= size;
  }

  const refLen = referenceLength ?? 0;
  return [...bySample.values()].map((r) => ({
    ...r,
    derivedAlleleLength: refLen > 0 ? refLen + r.netLengthChange : null,
  }));
}
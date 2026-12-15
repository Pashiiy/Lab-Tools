/**
 * Bin deletion breakpoint starts and ends for histogram charts.
 */

/**
 * @param {Record<string, unknown>[]} variants
 * @param {'start'|'end'} edge
 * @param {{ binWidth?: number }} options
 */
export function buildBreakpointHistogram(variants, edge = 'start', { binWidth = 1 } = {}) {
  const dels = (variants ?? []).filter((v) => v.type === 'deletion' && v.rawRefInterval);
  const counts = new Map();
  for (const v of dels) {
    const pos = v.rawRefInterval[edge === 'start' ? 0 : 1];
    if (pos == null) continue;
    const bin = Math.floor(pos / binWidth) * binWidth;
    const label = bin + 1;
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([position, count]) => ({ position, count, binStart: position - 1 }))
    .sort((a, b) => a.position - b.position);
}
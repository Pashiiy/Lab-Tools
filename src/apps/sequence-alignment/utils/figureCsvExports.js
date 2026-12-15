function esc(v) {
  const s = v == null ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function rowsToCsv(cols, rows) {
  const lines = [cols.join(',')];
  for (const row of rows ?? []) {
    lines.push(cols.map((c) => esc(row[c])).join(','));
  }
  return `${lines.join('\n')}\n`;
}

export function breakpointHistToCsv(startFreq, endFreq) {
  const lines = ['edge,position1,count'];
  for (const r of startFreq ?? []) lines.push(`start,${r.position},${r.count}`);
  for (const r of endFreq ?? []) lines.push(`end,${r.position},${r.count}`);
  return `${lines.join('\n')}\n`;
}

export { deletionFrequencyToCsv } from '../viz/deletionFrequencySeries.js';
/**
 * @param {Record<string, unknown>[]} variants
 */
export function variantsToCsv(variants) {
  const rows = variants ?? [];
  if (rows.length === 0) return 'type,sampleId,coords,size,sequence\n';
  const cols = [
    'type',
    'sampleId',
    'refPos',
    'refStart1',
    'refEnd1',
    'size',
    'refAllele',
    'altAllele',
    'deletedSequence',
    'insertedSequence',
    'reviewStatus',
  ];
  const esc = (v) => {
    const s = v == null ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lineFor = (v) => {
    const start = v.rawRefInterval?.[0] ?? v.refPos;
    const end = v.rawRefInterval?.[1];
    return cols
      .map((c) => {
        if (c === 'refStart1') return esc(start != null ? start + 1 : '');
        if (c === 'refEnd1') return esc(end != null ? end : '');
        return esc(v[c]);
      })
      .join(',');
  };
  return `${cols.join(',')}\n${rows.map(lineFor).join('\n')}\n`;
}

export function downloadText(filename, text, mime = 'text/csv;charset=utf-8') {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
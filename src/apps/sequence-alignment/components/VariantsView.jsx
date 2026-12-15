import { useMemo, useState } from 'react';

function coords1Based(v) {
  if (v.type === 'deletion' && v.rawRefInterval) {
    const [s, e] = v.rawRefInterval;
    return `${s + 1}–${e} (del ${e - s} bp)`;
  }
  if (v.type === 'insertion' && v.interbasePos != null) {
    return `after ${v.interbasePos}`;
  }
  if (v.refPos != null) {
    return `${v.refPos + 1}`;
  }
  return '—';
}

export default function VariantsView({ variants, samples }) {
  const [minDel, setMinDel] = useState(1);
  const sampleNames = useMemo(() => {
    const m = new Map(samples.map((s) => [s.id, s.displayName]));
    return m;
  }, [samples]);

  const filtered = useMemo(() => {
    return (variants ?? []).filter((v) => {
      if (v.type === 'deletion' && v.size != null && v.size < minDel) return false;
      return true;
    });
  }, [variants, minDel]);

  if (!variants?.length) {
    return <p className="sa-empty">No variants detected — run alignment first.</p>;
  }

  return (
    <div className="sa-variants">
      <label className="sa-field sa-field--inline">
        <span className="sa-field__label">Min deletion size (filter)</span>
        <input
          type="number"
          min={1}
          className="lt-input sa-input-narrow"
          value={minDel}
          onChange={(e) => setMinDel(Number(e.target.value) || 1)}
        />
      </label>
      <p className="sa-meta">
        Showing {filtered.length} of {variants.length} records (raw variants retained).
      </p>
      <div className="sa-table-wrap">
        <table className="sa-table">
          <thead>
            <tr>
              <th>Type</th>
              <th>Sample</th>
              <th>Coords (1-based)</th>
              <th>Size</th>
              <th>Allele / sequence</th>
              <th>Review</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((v, idx) => (
              <tr key={`${v.sampleId}-${v.type}-${idx}`}>
                <td>{v.type}</td>
                <td>{sampleNames.get(v.sampleId) ?? v.sampleId ?? '—'}</td>
                <td>{coords1Based(v)}</td>
                <td className="sa-num">{v.size ?? '—'}</td>
                <td className="sa-seq-cell">
                  {v.deletedSequence ??
                    v.insertedSequence ??
                    (v.refAllele && v.altAllele ? `${v.refAllele}→${v.altAllele}` : '—')}
                </td>
                <td>{v.reviewStatus ?? 'auto'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
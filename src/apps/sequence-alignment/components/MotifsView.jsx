import { useMemo, useState } from 'react';
import { searchExactMotif } from '../motif/search.js';

export default function MotifsView({ reference }) {
  const [motif, setMotif] = useState('AAGAA');
  const hits = useMemo(() => {
    if (!reference?.sequence) return [];
    return searchExactMotif(reference.sequence, motif);
  }, [reference, motif]);

  if (!reference?.sequence) {
    return <p className="sa-empty">Import a reference to search motifs.</p>;
  }

  return (
    <div className="sa-motifs">
      <label className="sa-field sa-field--inline">
        <span className="sa-field__label">Motif</span>
        <input
          className="lt-input"
          value={motif}
          onChange={(e) => setMotif(e.target.value)}
          spellCheck={false}
        />
      </label>
      <p className="sa-meta">
        {hits.length} exact hit{hits.length === 1 ? '' : 's'} on {reference.name}
      </p>
      {hits.length === 0 ? (
        <p className="sa-empty">No matches for current motif.</p>
      ) : (
        <div className="sa-table-wrap">
          <table className="sa-table">
            <thead>
              <tr>
                <th>Position (1-based)</th>
                <th>Strand</th>
                <th>Internal (0-based)</th>
              </tr>
            </thead>
            <tbody>
              {hits.map((h, i) => (
                <tr key={`${h.start}-${h.strand}-${i}`}>
                  <td className="sa-num">{h.start + 1}</td>
                  <td>{h.strand}</td>
                  <td className="sa-num">{h.start}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
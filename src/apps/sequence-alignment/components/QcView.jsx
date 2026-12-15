import { useState } from 'react';

function fmtFrac(f) {
  if (f == null || Number.isNaN(f)) return '—';
  return `${(f * 100).toFixed(1)}%`;
}

function fmtQ(n) {
  if (n == null || Number.isNaN(n)) return '—';
  return n.toFixed(1);
}

export default function QcView({
  samples,
  settings,
  metricsBySample,
  alignmentBySample,
  onBatchApplyBiopythonMottTrim,
  onUpdateSampleTrimInterval,
}) {
  const [draftTrim, setDraftTrim] = useState({});

  if (!samples.length) {
    return <p className="sa-empty">No samples imported.</p>;
  }

  const hasAb1 = samples.some((s) => s.inputFormat === 'ab1' || s.qualities?.length);

  return (
    <div className="sa-qc">
      {hasAb1 && (
        <div className="sa-qc__toolbar">
          <button
            type="button"
            className="lt-btn lt-btn--secondary"
            onClick={onBatchApplyBiopythonMottTrim}
          >
            Batch apply Biopython Mott trim
          </button>
          <span className="sa-meta">
            Global trim preset: <strong>{settings?.trimMode ?? 'none'}</strong> (applied on
            next alignment run)
          </span>
        </div>
      )}

      <div className="sa-table-wrap">
        <table className="sa-table sa-table--qc">
          <thead>
            <tr>
              <th>Sample</th>
              <th>Raw len</th>
              <th>Trim len</th>
              <th>Mean Q</th>
              <th>Med Q</th>
              <th>Q20</th>
              <th>Q30</th>
              <th>N</th>
              <th>Trim</th>
              <th>Instrument</th>
              <th>Dye</th>
              <th>Parse</th>
              <th>Align QC</th>
              <th>Manual trim</th>
            </tr>
          </thead>
          <tbody>
            {samples.map((s) => {
              const m = metricsBySample.get(s.id);
              const a = alignmentBySample.get(s.id);
              const rawQm = s.rawQualityMetrics;
              const trimQm = s.trimmedQualityMetrics ?? rawQm;
              const rawLen = (s.rawSequence || '').length;
              const trimLen = (s.trimmedSequence || s.rawSequence || '').length;
              const iv = s.trimInterval ?? { start: 0, end: rawLen };
              const draft = draftTrim[s.id] ?? { start: iv.start, end: iv.end };
              const parseWarn =
                s.parseWarnings?.length > 0
                  ? `${s.parseWarnings.length} warning(s)`
                  : s.parseOk === false
                    ? 'failed'
                    : s.inputFormat === 'ab1'
                      ? 'ok'
                      : '—';

              return (
                <tr key={s.id}>
                  <td>{s.displayName}</td>
                  <td className="sa-num">{rawLen}</td>
                  <td className="sa-num">{trimLen}</td>
                  <td className="sa-num">{fmtQ(trimQm?.mean)}</td>
                  <td className="sa-num">{fmtQ(trimQm?.median)}</td>
                  <td className="sa-num">{fmtFrac(trimQm?.q20Fraction)}</td>
                  <td className="sa-num">{fmtFrac(trimQm?.q30Fraction)}</td>
                  <td className="sa-num">{trimQm?.nCount ?? '—'}</td>
                  <td className="sa-meta-cell">{s.trimMethod ?? settings?.trimMode ?? '—'}</td>
                  <td className="sa-meta-cell">
                    {s.metadata?.instrumentModel ?? '—'}
                  </td>
                  <td className="sa-meta-cell">{s.metadata?.dyeOrder ?? '—'}</td>
                  <td className="sa-meta-cell" title={s.parseWarnings?.join('\n')}>
                    {parseWarn}
                  </td>
                  <td className="sa-meta-cell">
                    {m ? (
                      <>
                        {(m.identityBp * 100).toFixed(1)}% · {a?.chosenOrientation ?? '—'}
                      </>
                    ) : (
                      'Not aligned'
                    )}
                  </td>
                  <td>
                    {s.qualities?.length ? (
                      <div className="sa-qc__manual">
                        <input
                          type="number"
                          className="lt-input sa-table-input sa-num"
                          min={0}
                          max={rawLen}
                          value={draft.start}
                          onChange={(e) =>
                            setDraftTrim((prev) => ({
                              ...prev,
                              [s.id]: { ...draft, start: Number(e.target.value) },
                            }))
                          }
                          aria-label="Trim start"
                        />
                        <span>–</span>
                        <input
                          type="number"
                          className="lt-input sa-table-input sa-num"
                          min={0}
                          max={rawLen}
                          value={draft.end}
                          onChange={(e) =>
                            setDraftTrim((prev) => ({
                              ...prev,
                              [s.id]: { ...draft, end: Number(e.target.value) },
                            }))
                          }
                          aria-label="Trim end"
                        />
                        <button
                          type="button"
                          className="lt-btn lt-btn--secondary sa-chromato__btn"
                          onClick={() =>
                            onUpdateSampleTrimInterval(s.id, {
                              start: draft.start,
                              end: draft.end,
                            })
                          }
                        >
                          Apply
                        </button>
                      </div>
                    ) : (
                      <span className="sa-meta">—</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
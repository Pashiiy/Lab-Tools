import { useMemo, useState } from 'react';
import LtTabs from '../../../shared/ui/LtTabs';
import { parseFasta } from '../import/fasta.js';
import { findConversionCompatibleTracts } from '../recombination/patches.js';
import { findReciprocalCompatiblePairs } from '../recombination/products.js';
import { classifyOriginPattern } from '../recombination/classifyPattern.js';
import { buildOriginPaintTrack } from '../recombination/paintTracks.js';

const INNER_TABS = [
  { id: 'parents', label: 'Parents' },
  { id: 'differences', label: 'Differences' },
  { id: 'origin', label: 'Origin map' },
  { id: 'patches', label: 'Patches' },
  { id: 'products', label: 'Matching products' },
];

function ParentCard({
  slot,
  parent,
  reference,
  samples,
  onSetParent,
  onPasteParent,
}) {
  const [paste, setPaste] = useState('');
  const [pickId, setPickId] = useState('');
  const label = slot === 'A' ? 'Parent A' : 'Parent B';
  const cardClass =
    slot === 'A' ? 'sa-parent-card sa-parent-card--a' : 'sa-parent-card sa-parent-card--b';

  return (
    <section className={cardClass}>
      <h3 className="sa-parent-card__title">{label}</h3>
      {parent ? (
        <p className="sa-meta">
          {parent.name} · {(parent.sequence || '').length} bp
        </p>
      ) : (
        <p className="sa-empty">Not set yet</p>
      )}
      <label className="sa-field">
        <span className="sa-field__label">Paste DNA or FASTA</span>
        <textarea
          className="lt-input sa-textarea"
          rows={3}
          value={paste}
          onChange={(e) => setPaste(e.target.value)}
          placeholder=">parent_name&#10;ACGT..."
        />
      </label>
      <button
        type="button"
        className="lt-btn lt-btn--secondary"
        disabled={!paste.trim()}
        onClick={() => {
          const recs = parseFasta(paste);
          const seq = recs[0]?.sequence || paste.replace(/\s/g, '');
          const name = recs[0]?.displayName || label;
          onPasteParent(slot, name, seq);
          setPaste('');
        }}
      >
        Use as {label}
      </button>
      <label className="sa-field">
        <span className="sa-field__label">Pick from samples or reference</span>
        <div className="sa-field__row">
          <select
            className="lt-input"
            value={pickId}
            onChange={(e) => setPickId(e.target.value)}
          >
            <option value="">— select —</option>
            {reference?.sequence && (
              <option value="__ref__">{reference.name} (reference)</option>
            )}
            {samples.map((s) => (
              <option key={s.id} value={s.id}>
                {s.displayName} ({(s.rawSequence || '').length} bp)
              </option>
            ))}
          </select>
          <button
            type="button"
            className="lt-btn lt-btn--secondary"
            disabled={!pickId}
            onClick={() => {
              if (pickId === '__ref__') {
                onSetParent(slot, { type: 'reference' });
              } else {
                onSetParent(slot, { type: 'sample', id: pickId });
              }
              setPickId('');
            }}
          >
            Use
          </button>
        </div>
      </label>
    </section>
  );
}

export default function ParentsView({
  reference,
  samples,
  parents,
  markers,
  originResults,
  onSetParent,
  onDiscoverMarkers,
  onRunOriginInference,
  onExcludeMarker,
}) {
  const [innerTab, setInnerTab] = useState('parents');

  const reciprocal = useMemo(
    () =>
      findReciprocalCompatiblePairs(
        (originResults ?? []).map((r) => ({
          sampleId: r.sampleId,
          originResult: r.originResult,
        }))
      ),
    [originResults]
  );

  const conversionBySample = useMemo(() => {
    return (originResults ?? []).map((r) => ({
      sampleId: r.sampleId,
      sampleName: r.sampleName,
      tracts: findConversionCompatibleTracts(r.originResult, markers ?? []).tracts,
    }));
  }, [originResults, markers]);

  const handlePasteParent = (slot, name, sequence) => {
    onSetParent(slot, { type: 'paste', name, sequence });
  };

  const renderInner = () => {
    switch (innerTab) {
      case 'parents':
        return (
          <>
            <p className="sa-callout">
              Choose two related DNA versions to compare — for example two centromere
              alleles. Benchy looks for tell-tale differences, then checks whether your
              sequencing reads look more like one parent or the other along the sequence.
            </p>
            <div className="sa-parent-grid">
              <ParentCard
                slot="A"
                parent={parents?.A}
                reference={reference}
                samples={samples}
                onSetParent={onSetParent}
                onPasteParent={handlePasteParent}
              />
              <ParentCard
                slot="B"
                parent={parents?.B}
                reference={reference}
                samples={samples}
                onSetParent={onSetParent}
                onPasteParent={handlePasteParent}
              />
            </div>
            <button
              type="button"
              className="lt-btn lt-btn--secondary"
              disabled={!parents?.A?.sequence || !parents?.B?.sequence}
              onClick={onDiscoverMarkers}
            >
              Find tell-tale differences
            </button>
          </>
        );
      case 'differences':
        return (
          <>
            <p className="sa-meta">
              Informative markers are positions where Parent A and Parent B disagree.
              Uncheck any you want to ignore.
            </p>
            {!markers?.length ? (
              <p className="sa-empty">Run “Find tell-tale differences” on the Parents pane.</p>
            ) : (
              <div className="sa-table-wrap">
                <table className="sa-table">
                  <thead>
                    <tr>
                      <th>Include</th>
                      <th>Position (on A)</th>
                      <th>Type</th>
                      <th>Parent A</th>
                      <th>Parent B</th>
                    </tr>
                  </thead>
                  <tbody>
                    {markers.map((m) => (
                      <tr key={m.id}>
                        <td>
                          <input
                            type="checkbox"
                            checked={!m.excluded}
                            aria-label={`Include marker at ${(m.parentAPos ?? 0) + 1}`}
                            onChange={(e) => onExcludeMarker(m.id, !e.target.checked)}
                          />
                        </td>
                        <td className="sa-num">
                          {m.parentAPos != null ? m.parentAPos + 1 : '—'}
                        </td>
                        <td className="sa-meta-cell">{m.type ?? 'substitution'}</td>
                        <td className="sa-parent-cell--a">{m.alleleA}</td>
                        <td className="sa-parent-cell--b">{m.alleleB}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        );
      case 'origin':
        return (
          <>
            <div className="sa-disclaimer" role="note">
              {reciprocal.disclaimer ||
                'This shows sequence similarity to each parent — not proof of physical DNA crossing.'}
            </div>
            <button
              type="button"
              className="lt-btn lt-btn--secondary"
              disabled={!parents?.A || !parents?.B}
              onClick={onRunOriginInference}
            >
              Update origin map for all samples
            </button>
            {!originResults?.length ? (
              <p className="sa-empty">No results yet — set parents, markers, and samples.</p>
            ) : (
              <>
                <div className="sa-paint-legend" aria-hidden>
                  <span className="sa-paint-swatch sa-paint-swatch--a">Parent A</span>
                  <span className="sa-paint-swatch sa-paint-swatch--b">Parent B</span>
                  <span className="sa-paint-swatch sa-paint-swatch--shared">Same in both</span>
                  <span className="sa-paint-swatch sa-paint-swatch--ambiguous">Uncertain switch zone</span>
                </div>
                <ul className="sa-origin-list">
                  {originResults.map((r) => {
                    const labels = classifyOriginPattern(r.originResult);
                    const or = r.originResult;
                    const sharedLen =
                      (or._sharedLength ??
                        Math.max(
                          0,
                          ...(markers ?? []).map((m) => (m.sharedCol ?? 0) + 1)
                        )) || 1;
                    const paint = buildOriginPaintTrack({
                      markers: markers ?? [],
                      originResult: or,
                      sharedLength: sharedLen,
                    });
                    return (
                      <li key={r.sampleId} className="sa-panel sa-origin-item">
                        <h3 className="sa-panel__title">
                          {r.sampleName}
                          <span className="sa-meta"> · {labels.plain}</span>
                        </h3>
                        {paint.length > 0 && (
                          <div
                            className="sa-paint-track"
                            role="img"
                            aria-label={`Parent similarity track for ${r.sampleName}`}
                          >
                            {paint.map((seg, i) => (
                              <div
                                key={i}
                                className={`sa-paint-seg sa-paint-seg--${seg.state}`}
                                style={{
                                  flexGrow: Math.max(1, seg.end - seg.start),
                                  flexBasis: 0,
                                }}
                                title={`${seg.state}: columns ${seg.start + 1}–${seg.end}`}
                              />
                            ))}
                          </div>
                        )}
                        {or.segments?.length ? (
                          <ul>
                            {or.segments.map((seg, i) => (
                              <li
                                key={i}
                                className={
                                  seg.parent === 'A'
                                    ? 'sa-origin-seg sa-origin-seg--a'
                                    : 'sa-origin-seg sa-origin-seg--b'
                                }
                              >
                                {seg.parent === 'A' ? 'Most like Parent A' : 'Most like Parent B'}
                                {seg.markerIds?.length
                                  ? ` (${seg.markerIds.length} marker sites)`
                                  : ''}
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="sa-meta">Not enough informative sites in this read.</p>
                        )}
                        {or.transitions?.map((tr, i) => (
                          <p key={i} className="sa-meta">
                            Possible switch zone: anywhere between shared columns{' '}
                            {tr.uncertainty.minSharedCol + 1}–{tr.uncertainty.maxSharedCol + 1}
                            {tr.weak ? ' (supported by few markers — treat cautiously)' : ''}.
                          </p>
                        ))}
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </>
        );
      case 'patches':
        return (
          <>
            <p className="sa-meta">
              Conversion-compatible tracts (middle segment flanked by the same parent) — compatibility
              only, not proof of gene conversion.
            </p>
            {!conversionBySample.some((c) => c.tracts.length) ? (
              <p className="sa-empty">
                Run origin inference; patches appear for A–B–A or B–A–B patterns.
              </p>
            ) : (
              conversionBySample
                .filter((c) => c.tracts.length)
                .map((c) => (
                  <div key={c.sampleId} className="sa-panel">
                    <h3 className="sa-panel__title">{c.sampleName}</h3>
                    <div className="sa-table-wrap">
                      <table className="sa-table">
                        <thead>
                          <tr>
                            <th>Pattern</th>
                            <th>Shared cols (min–max)</th>
                            <th>Markers in middle</th>
                          </tr>
                        </thead>
                        <tbody>
                          {c.tracts.map((t, i) => (
                            <tr key={i}>
                              <td>{t.pattern}</td>
                              <td className="sa-meta-cell">
                                {t.minSharedCol}–{t.maxSharedCol}
                              </td>
                              <td className="sa-num">{t.markerIds?.length ?? 0}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ))
            )}
          </>
        );
      case 'products':
        return (
          <>
            <p className="sa-meta">{reciprocal.disclaimer}</p>
            {!reciprocal.pairs?.length ? (
              <p className="sa-empty">
                Run origin inference with multiple single-switch reads to see reciprocal pairs.
              </p>
            ) : (
              <div className="sa-table-wrap">
                <table className="sa-table">
                  <thead>
                    <tr>
                      <th>Sample 1</th>
                      <th>Sample 2</th>
                      <th>Directions</th>
                      <th>Overlap (shared cols)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {reciprocal.pairs.map((p, i) => (
                      <tr key={i}>
                        <td>{p.sampleA}</td>
                        <td>{p.sampleB}</td>
                        <td className="sa-meta-cell">
                          {p.switchDirectionA} / {p.switchDirectionB}
                        </td>
                        <td className="sa-meta-cell">
                          {p.overlap.minSharedCol}–{p.overlap.maxSharedCol}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        );
      default:
        return null;
    }
  };

  return (
    <div className="sa-parents">
      <LtTabs
        tabs={INNER_TABS}
        activeId={innerTab}
        onChange={setInnerTab}
        ariaLabel="Parental origin views"
      />
      {renderInner()}
    </div>
  );
}
import { useMemo, useState } from 'react';
import { isExactBaseMatch } from '../engine/dna.js';
import { buildReferenceIndexedRows } from '../engine/referenceIndexedView.js';
import ChromatogramViewer from './ChromatogramViewer.jsx';
import { alignmentQueryIndexToDisplaySeqIndex } from '../viz/chromatogramHelpers.js';

function classForPair(ref, query) {
  if (ref === '-' && query !== '-') return 'sa-aln__ins';
  if (ref !== '-' && query === '-') return 'sa-aln__del';
  if (ref !== '-' && query !== '-' && !isExactBaseMatch(ref, query)) return 'sa-aln__sub';
  if (ref !== '-' && query !== '-') return 'sa-aln__match';
  return 'sa-aln__gap';
}

function buildRuler(alignedRef, refStart = 0) {
  const ticks = [];
  let refPos = refStart;
  for (let i = 0; i < alignedRef.length; i++) {
    if (alignedRef[i] !== '-') {
      if (refPos % 10 === 0 || i === 0) {
        ticks.push({ col: i, label: refPos + 1 });
      }
      refPos++;
    }
  }
  return ticks;
}

export default function AlignmentWorkspace({
  reference,
  samples,
  alignments,
  alignmentBySample,
  metricsBySample,
  selectedSampleId,
  onSelectSample,
}) {
  const [showIndexed, setShowIndexed] = useState(false);
  const [selectedQueryCol, setSelectedQueryCol] = useState(null);
  const selected =
    samples.find((s) => s.id === selectedSampleId) ?? samples[0] ?? null;
  const alignment = selected ? alignmentBySample.get(selected.id) : null;
  const metrics = selected ? metricsBySample.get(selected.id) : null;

  const indexedView = useMemo(() => {
    if (!reference?.sequence || !alignments?.length) return null;
    const rows = buildReferenceIndexedRows({
      reference: reference.sequence,
      pairwiseAlignments: alignments.map((a) => ({
        sampleId: a.sampleId,
        alignedRef: a.alignedRef,
        alignedQuery: a.alignedQuery,
        refStart: a.refStart ?? 0,
      })),
    });
    return rows;
  }, [reference, alignments]);

  const ruler = useMemo(() => {
    if (!alignment?.alignedRef) return [];
    return buildRuler(alignment.alignedRef, alignment.refStart ?? 0);
  }, [alignment]);

  const refSeq = alignment?.alignedRef ?? '';
  const qrySeq = alignment?.alignedQuery ?? '';

  const chromatogramHighlight = useMemo(() => {
    if (selectedQueryCol == null || !alignment?.alignedQuery) return null;
    let qPos = 0;
    for (let c = 0; c < selectedQueryCol; c++) {
      if (alignment.alignedQuery[c] !== '-') qPos++;
    }
    if (alignment.alignedQuery[selectedQueryCol] === '-') return null;
    const mapped = alignmentQueryIndexToDisplaySeqIndex(qPos, {
      trimInterval: selected?.trimInterval,
      rawLength: (selected?.rawSequence || '').length,
      orientation: alignment.chosenOrientation ?? 'forward',
    });
    return mapped != null ? [mapped] : null;
  }, [selectedQueryCol, alignment, selected]);

  return (
    <div className="sa-aln-workspace">
      <aside className="sa-aln-list">
        <h2 className="sa-panel__title">Samples</h2>
        {samples.length === 0 ? (
          <p className="sa-empty">No samples.</p>
        ) : (
          <ul className="sa-aln-list__ul">
            {samples.map((s) => {
              const m = metricsBySample.get(s.id);
              const a = alignmentBySample.get(s.id);
              return (
                <li key={s.id}>
                  <button
                    type="button"
                    className={`sa-aln-list__item${selected?.id === s.id ? ' sa-aln-list__item--active' : ''}`}
                    onClick={() => onSelectSample(s.id)}
                  >
                    <span className="sa-aln-list__name">{s.displayName}</span>
                    <span className="sa-aln-list__meta">
                      {a?.chosenOrientation ?? '—'}
                      {m?.identityBp != null
                        ? ` · id ${(m.identityBp * 100).toFixed(1)}%`
                        : ''}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </aside>
      <main className="sa-aln-main">
        {!alignment ? (
          <p className="sa-empty">Run alignment or import aligned FASTA to view gapped rows.</p>
        ) : (
          <>
            <div className="sa-aln-legend">
              {indexedView && (
                <button
                  type="button"
                  className="sa-link-btn"
                  onClick={() => setShowIndexed((v) => !v)}
                >
                  {showIndexed ? 'Pairwise gapped view' : 'Reference-indexed rows'}
                </button>
              )}
              <span className="sa-aln__match">match</span>
              <span className="sa-aln__sub">mismatch</span>
              <span className="sa-aln__del">deletion</span>
              <span className="sa-aln__ins">insertion</span>
            </div>
            {metrics && (
              <dl className="sa-metrics-dl">
                <div>
                  <dt>Identity</dt>
                  <dd>{(metrics.identityBp * 100).toFixed(2)}%</dd>
                </div>
                <div>
                  <dt>Subs / ins / del</dt>
                  <dd>
                    {metrics.substitutionCount} / {metrics.insertionBases} /{' '}
                    {metrics.deletionBases}
                  </dd>
                </div>
                <div>
                  <dt>Orientation</dt>
                  <dd>{alignment.chosenOrientation}</dd>
                </div>
                <div>
                  <dt>Score</dt>
                  <dd>{alignment.score != null ? alignment.score.toFixed(1) : '—'}</dd>
                </div>
              </dl>
            )}
            <input
              type="range"
              className="sa-aln-scroll"
              min={0}
              max={Math.max(0, refSeq.length - 80)}
              defaultValue={0}
              onInput={(e) => {
                const el = document.getElementById('sa-aln-viewport');
                if (el) el.scrollLeft = Number(e.target.value) * 8;
              }}
              aria-label="Horizontal scroll"
            />
            {showIndexed && indexedView && (
              <div className="sa-ref-indexed">
                <p className="sa-meta">{indexedView.msaNote}</p>
                <pre className="sa-ref-indexed__row">
                  Ref{' '}
                  {indexedView.referenceRow.join('')}
                </pre>
                {indexedView.sampleRows.map((row) => (
                  <pre key={row.sampleId} className="sa-ref-indexed__row">
                    {row.sampleId.slice(0, 8)} {row.displaySequence}
                    {row.insertionMarkers.length > 0 &&
                      `  ins: ${row.insertionMarkers.map((m) => m.display).join(' ')}`}
                  </pre>
                ))}
              </div>
            )}
            <ChromatogramViewer
              sample={selected}
              orientation={alignment?.chosenOrientation ?? 'forward'}
              trimInterval={selected?.trimInterval}
              highlightSeqIndices={chromatogramHighlight}
              selectedSeqIndex={chromatogramHighlight?.[0] ?? null}
            />
            <div id="sa-aln-viewport" className="sa-aln-viewport" tabIndex={0}>
              <pre className="sa-aln-ruler" aria-hidden>
                {Array.from({ length: refSeq.length }, (_, i) => {
                  const tick = ruler.find((t) => t.col === i);
                  return tick ? String(tick.label).padEnd(4, ' ') : ' ';
                }).join('')}
              </pre>
              <div className="sa-aln-row">
                <span className="sa-aln-row__label">Ref</span>
                <code className="sa-aln-seq">
                  {[...refSeq].map((ch, i) => (
                    <span key={`r-${i}`} className={classForPair(ch, qrySeq[i])}>
                      {ch}
                    </span>
                  ))}
                </code>
              </div>
              <div className="sa-aln-row">
                <span className="sa-aln-row__label">Query</span>
                <code className="sa-aln-seq">
                  {[...qrySeq].map((ch, i) => (
                    <span
                      key={`q-${i}`}
                      role="button"
                      tabIndex={0}
                      className={`${classForPair(refSeq[i], ch)}${selectedQueryCol === i ? ' sa-aln__sel' : ''}`}
                      onClick={() => setSelectedQueryCol(i)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') setSelectedQueryCol(i);
                      }}
                    >
                      {ch}
                    </span>
                  ))}
                </code>
              </div>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
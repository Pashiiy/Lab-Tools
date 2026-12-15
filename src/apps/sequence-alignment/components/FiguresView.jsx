import { useMemo, useRef, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  Legend,
} from 'recharts';
import { exportNodeAsPng } from '../../../shared/viz/exportChartPng';
import { chartTooltipStyle, getChartTheme } from '../../../shared/viz/chartTheme.js';
import { downloadText } from '../utils/exportVariantsCsv.js';
import {
  rowsToCsv,
  breakpointHistToCsv,
  deletionFrequencyToCsv,
} from '../utils/figureCsvExports.js';
import { buildDeletionMapRows } from '../viz/deletionMap.js';
import { buildBreakpointHistogram } from '../viz/breakpointHistogram.js';
import { buildCoverageChartSeries } from '../viz/coverageTracks.js';
import { buildPerBaseDeletionFrequencySeries } from '../viz/deletionFrequencySeries.js';
import {
  buildIndividualDeletionSizeRows,
  buildDeletionSizeHistogram,
  buildDeletionStartEndScatter,
} from '../viz/deletionSizeSeries.js';
import {
  buildPhredQualitySeries,
  buildReadQualityTableRows,
  buildRawVsTrimmedLengthSeries,
} from '../viz/phredQualityPlot.js';
import { buildRearrangementClassBars } from '../viz/rearrangementClassBars.js';
import { buildMicrohomologyHist } from '../viz/microhomologyHist.js';

const FIGURES = [
  { id: 'deletion-map', label: 'Deletion location map' },
  { id: 'breakpoint-hist', label: 'Breakpoint frequencies' },
  { id: 'per-base-del', label: 'Per-base deletion frequency' },
  { id: 'coverage', label: 'Coverage tracks' },
  { id: 'del-sizes', label: 'Individual deletion sizes' },
  { id: 'del-size-hist', label: 'Deletion size histogram' },
  { id: 'start-end-scatter', label: 'Start vs end positions' },
  { id: 'read-quality', label: 'Read quality summary' },
  { id: 'raw-trim', label: 'Raw vs trimmed length' },
  { id: 'microhomology', label: 'Microhomology lengths' },
  { id: 'rearrangement-class', label: 'Junction signature classes' },
];

function chartTickProps() {
  return { fill: 'var(--lt-chart-tick)', fontSize: 11 };
}

function exportPng(ref, filename) {
  if (!ref?.current) return;
  exportNodeAsPng(ref.current, filename, {
    backgroundColor: getComputedStyle(document.documentElement)
      .getPropertyValue('--lt-bg')
      .trim(),
  });
}

function FigureShell({ title, subtitle, onCsv, csvDisabled, onPng, pngDisabled, exportRef, children }) {
  return (
    <section className="sa-figure-panel">
      <header className="sa-figure-panel__head">
        <div>
          <h3 className="sa-figure-panel__title">{title}</h3>
          {subtitle ? <p className="sa-meta sa-figure-panel__subtitle">{subtitle}</p> : null}
        </div>
        <div className="sa-figure-panel__actions">
          {onCsv ? (
            <button
              type="button"
              className="lt-btn lt-btn--secondary sa-figure-panel__btn"
              disabled={csvDisabled}
              onClick={onCsv}
            >
              Export CSV
            </button>
          ) : null}
          {onPng ? (
            <button
              type="button"
              className="lt-btn lt-btn--secondary sa-figure-panel__btn"
              disabled={pngDisabled}
              onClick={onPng}
            >
              Export PNG
            </button>
          ) : null}
        </div>
      </header>
      <div className="sa-figure-panel__body" ref={exportRef}>
        {children}
      </div>
    </section>
  );
}

function FreqTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const p = payload[0]?.payload;
  if (!p) return null;
  const theme = getChartTheme();
  if (p.missing) {
    return (
      <div style={chartTooltipStyle(theme)}>
        Position {p.position}: no evaluable reads
      </div>
    );
  }
  const freq =
    p.frequency != null ? `${(p.frequency * 100).toFixed(1)}%` : '—';
  return (
    <div style={chartTooltipStyle(theme)}>
      Position {p.position}
      <br />
      D/E = {p.deleted}/{p.evaluable} ({freq})
    </div>
  );
}

export default function FiguresView({
  reference,
  variants,
  alignments = [],
  samples = [],
  metricsBySample: _metricsBySample,
  selectedSampleId = null,
  onSelectSample,
}) {
  const [activeFigure, setActiveFigure] = useState(FIGURES[0].id);
  const [phredSampleId, setPhredSampleId] = useState(selectedSampleId ?? '');
  const exportRef = useRef(null);

  const refSeq = reference?.sequence ?? '';
  const refLen = refSeq.length;

  const deletionMap = useMemo(
    () => buildDeletionMapRows({ referenceLength: refLen, variants: variants ?? [] }),
    [variants, refLen]
  );

  const startFreq = useMemo(() => buildBreakpointHistogram(variants, 'start'), [variants]);
  const endFreq = useMemo(() => buildBreakpointHistogram(variants, 'end'), [variants]);

  const delFreq = useMemo(
    () =>
      buildPerBaseDeletionFrequencySeries({
        referenceLength: refLen,
        alignments,
      }),
    [refLen, alignments]
  );

  const coverageSeries = useMemo(
    () => buildCoverageChartSeries({ referenceLength: refLen, alignments }),
    [refLen, alignments]
  );

  const delSizeRows = useMemo(() => buildIndividualDeletionSizeRows(variants), [variants]);
  const delSizeHist = useMemo(() => buildDeletionSizeHistogram(variants), [variants]);
  const delScatter = useMemo(() => buildDeletionStartEndScatter(variants), [variants]);
  const qualityRows = useMemo(() => buildReadQualityTableRows(samples), [samples]);
  const trimSeries = useMemo(() => buildRawVsTrimmedLengthSeries(samples), [samples]);

  const phredSample = useMemo(() => {
    const id = phredSampleId || selectedSampleId || samples[0]?.id;
    return samples.find((s) => s.id === id) ?? samples[0] ?? null;
  }, [samples, phredSampleId, selectedSampleId]);

  const phredSeries = useMemo(
    () => buildPhredQualitySeries(phredSample),
    [phredSample]
  );

  const mhHist = useMemo(
    () => buildMicrohomologyHist({ reference: refSeq, variants }),
    [refSeq, variants]
  );

  const rearrBars = useMemo(
    () => buildRearrangementClassBars({ reference: refSeq, variants }),
    [refSeq, variants]
  );

  const maxDelBar = useMemo(
    () => Math.max(1, ...delSizeRows.map((r) => r.size)),
    [delSizeRows]
  );

  const deletions = deletionMap.deletions;
  const hasRef = Boolean(refSeq);
  const hasAlignments = alignments.length > 0;
  const hasVariants = (variants?.length ?? 0) > 0;

  const effectivePhredId = phredSample?.id ?? '';

  if (!hasRef && !samples.length) {
    return (
      <p className="sa-empty">Import a reference and samples to build figures.</p>
    );
  }

  const renderFigure = () => {
    switch (activeFigure) {
      case 'deletion-map':
        if (!hasRef) {
          return <p className="sa-empty">Reference sequence required.</p>;
        }
        if (!deletions.length) {
          return <p className="sa-empty">No deletions to plot on the reference track.</p>;
        }
        return (
          <FigureShell
            title="Deletion location map"
            subtitle="Each bar = one deletion event on the reference (1-based coordinates)."
            onCsv={() =>
              downloadText(
                'deletion-map.csv',
                rowsToCsv(
                  ['sampleId', 'start1', 'end1', 'size'],
                  deletions.map((d) => ({
                    sampleId: d.sampleId,
                    start1: d.start1,
                    end1: d.end1,
                    size: d.size,
                  }))
                )
              )
            }
            onPng={() => exportPng(exportRef, 'deletion-map.png')}
            exportRef={exportRef}
          >
            <div className="sa-deletion-map">
              <div className="sa-deletion-map__ruler">
                <span>1</span>
                <span>{refLen}</span>
              </div>
              <div className="sa-deletion-map__track" style={{ '--sa-ref-len': refLen }}>
                <div className="sa-deletion-map__backbone" aria-hidden />
                {deletions.map((d) => (
                  <div
                    key={d.id}
                    className="sa-deletion-map__del"
                    style={{ left: `${d.leftPct}%`, width: `${d.widthPct}%` }}
                    title={`${d.sampleId}: ${d.start1}–${d.end1} (${d.size} bp)`}
                  />
                ))}
              </div>
              <p className="sa-meta">
                {deletions.length} deletion event(s) · reference {refLen} bp
              </p>
            </div>
          </FigureShell>
        );

      case 'breakpoint-hist':
        if (!deletions.length) {
          return <p className="sa-empty">No internal deletions for breakpoint histograms.</p>;
        }
        return (
          <FigureShell
            title="Deletion breakpoint frequencies"
            subtitle="Counting unit: deletion events (reads with a called deletion)."
            onCsv={() =>
              downloadText('breakpoint-frequencies.csv', breakpointHistToCsv(startFreq, endFreq))
            }
            onPng={() => exportPng(exportRef, 'breakpoint-histograms.png')}
            exportRef={exportRef}
          >
            <div className="sa-breakpoints__charts">
              <figure className="sa-chart-figure">
                <figcaption>Start positions (reads)</figcaption>
                <ResponsiveContainer width="100%" height={220}>
                  <BarChart data={startFreq}>
                    <CartesianGrid stroke="var(--lt-chart-grid)" strokeDasharray="3 3" />
                    <XAxis dataKey="position" tick={chartTickProps()} />
                    <YAxis allowDecimals={false} tick={chartTickProps()} label={{ value: 'reads', angle: -90, position: 'insideLeft', fill: 'var(--lt-chart-label)', fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="count" fill="var(--lt-accent)" name="reads" />
                  </BarChart>
                </ResponsiveContainer>
              </figure>
              <figure className="sa-chart-figure">
                <figcaption>End positions (reads)</figcaption>
                <ResponsiveContainer width="100%" height={220}>
                  <BarChart data={endFreq}>
                    <CartesianGrid stroke="var(--lt-chart-grid)" strokeDasharray="3 3" />
                    <XAxis dataKey="position" tick={chartTickProps()} />
                    <YAxis allowDecimals={false} tick={chartTickProps()} label={{ value: 'reads', angle: -90, position: 'insideLeft', fill: 'var(--lt-chart-label)', fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="count" fill="var(--lt-brand-navy)" name="reads" />
                  </BarChart>
                </ResponsiveContainer>
              </figure>
            </div>
          </FigureShell>
        );

      case 'per-base-del':
        if (!hasRef || !hasAlignments) {
          return (
            <p className="sa-empty">Run pairwise alignment to compute per-base D(x)/E(x).</p>
          );
        }
        if (!delFreq.hasData) {
          return <p className="sa-empty">No evaluable reference positions across alignments.</p>;
        }
        return (
          <FigureShell
            title="Per-base deletion frequency"
            subtitle={`D(x)/E(x); missing where E(x)=0 (gaps, not zero).${delFreq.binned ? ` Binned ${delFreq.binWidth} bp for display.` : ''}`}
            onCsv={() =>
              downloadText('per-base-deletion-frequency.csv', deletionFrequencyToCsv(delFreq.points))
            }
            onPng={() => exportPng(exportRef, 'per-base-deletion-frequency.png')}
            exportRef={exportRef}
          >
            <ResponsiveContainer width="100%" height={260}>
              <LineChart data={delFreq.points}>
                <CartesianGrid stroke="var(--lt-chart-grid)" strokeDasharray="3 3" />
                <XAxis
                  dataKey="position"
                  tick={chartTickProps()}
                  label={{ value: 'Reference position (1-based)', position: 'insideBottom', offset: -4, fill: 'var(--lt-chart-label)', fontSize: 11 }}
                />
                <YAxis
                  tick={chartTickProps()}
                  domain={[0, 1]}
                  tickFormatter={(v) => `${Math.round(v * 100)}%`}
                  label={{ value: 'D(x)/E(x)', angle: -90, position: 'insideLeft', fill: 'var(--lt-chart-label)', fontSize: 11 }}
                />
                <Tooltip content={<FreqTooltip />} />
                <Line
                  type="monotone"
                  dataKey="frequency"
                  stroke="var(--lt-accent)"
                  dot={false}
                  connectNulls={false}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </FigureShell>
        );

      case 'coverage':
        if (!hasRef || !hasAlignments) {
          return <p className="sa-empty">Align reads to see retained / deleted / uncovered counts.</p>;
        }
        return (
          <FigureShell
            title="Coverage tracks"
            subtitle={`Per-position counts across ${coverageSeries.readDepth} aligned read(s).${coverageSeries.binned ? ` Binned ${coverageSeries.binWidth} bp.` : ''}`}
            onCsv={() =>
              downloadText(
                'coverage-tracks.csv',
                rowsToCsv(['position', 'retained', 'deleted', 'uncovered'], coverageSeries.points)
              )
            }
            onPng={() => exportPng(exportRef, 'coverage-tracks.png')}
            exportRef={exportRef}
          >
            <ResponsiveContainer width="100%" height={280}>
              <LineChart data={coverageSeries.points}>
                <CartesianGrid stroke="var(--lt-chart-grid)" strokeDasharray="3 3" />
                <XAxis dataKey="position" tick={chartTickProps()} />
                <YAxis allowDecimals={false} tick={chartTickProps()} label={{ value: 'reads', angle: -90, position: 'insideLeft', fill: 'var(--lt-chart-label)', fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Line type="monotone" dataKey="retained" stroke="var(--lt-accent)" dot={false} name="Retained" isAnimationActive={false} />
                <Line type="monotone" dataKey="deleted" stroke="var(--lt-danger)" dot={false} name="Deleted" isAnimationActive={false} />
                <Line type="monotone" dataKey="uncovered" stroke="var(--lt-text-muted)" dot={false} name="Uncovered" isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </FigureShell>
        );

      case 'del-sizes':
        if (!delSizeRows.length) {
          return <p className="sa-empty">No deletion events for size bars.</p>;
        }
        return (
          <FigureShell
            title="Individual deletion sizes"
            subtitle="Horizontal bars = deleted interval size per event (bp)."
            onCsv={() =>
              downloadText(
                'deletion-sizes.csv',
                rowsToCsv(['sampleId', 'start1', 'end1', 'size'], delSizeRows)
              )
            }
            onPng={() => exportPng(exportRef, 'deletion-sizes.png')}
            exportRef={exportRef}
          >
            <div className="sa-del-size-list">
              {delSizeRows.map((r) => (
                <div key={r.id} className="sa-del-size-row">
                  <span className="sa-del-size-row__label" title={r.label}>
                    {r.label}
                  </span>
                  <div className="sa-del-size-row__track">
                    <div
                      className="sa-del-size-row__bar"
                      style={{ width: `${(r.size / maxDelBar) * 100}%` }}
                    />
                  </div>
                  <span className="sa-num sa-del-size-row__size">{r.size}</span>
                </div>
              ))}
            </div>
          </FigureShell>
        );

      case 'del-size-hist':
        if (!delSizeHist.length) {
          return <p className="sa-empty">No deletions for size histogram.</p>;
        }
        return (
          <FigureShell
            title="Deletion size histogram"
            subtitle="Counting unit: deletion events (reads)."
            onCsv={() =>
              downloadText(
                'deletion-size-histogram.csv',
                rowsToCsv(['label', 'binStart', 'count'], delSizeHist)
              )
            }
            onPng={() => exportPng(exportRef, 'deletion-size-histogram.png')}
            exportRef={exportRef}
          >
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={delSizeHist}>
                <CartesianGrid stroke="var(--lt-chart-grid)" strokeDasharray="3 3" />
                <XAxis dataKey="label" tick={chartTickProps()} />
                <YAxis allowDecimals={false} tick={chartTickProps()} label={{ value: 'reads', angle: -90, position: 'insideLeft', fill: 'var(--lt-chart-label)', fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="count" fill="var(--lt-accent)" name="reads" />
              </BarChart>
            </ResponsiveContainer>
          </FigureShell>
        );

      case 'start-end-scatter':
        if (!delScatter.length) {
          return <p className="sa-empty">No deletions for start vs end scatter.</p>;
        }
        return (
          <FigureShell
            title="Deletion start vs end"
            subtitle="One point per deletion event; axes are 1-based reference coordinates."
            onCsv={() =>
              downloadText(
                'deletion-start-end.csv',
                rowsToCsv(['sampleId', 'start1', 'end1', 'size'], delScatter)
              )
            }
            onPng={() => exportPng(exportRef, 'deletion-start-end-scatter.png')}
            exportRef={exportRef}
          >
            <ResponsiveContainer width="100%" height={320}>
              <ScatterChart>
                <CartesianGrid stroke="var(--lt-chart-grid)" strokeDasharray="3 3" />
                <XAxis type="number" dataKey="start1" name="Start" tick={chartTickProps()} label={{ value: 'Start (bp)', position: 'insideBottom', fill: 'var(--lt-chart-label)', fontSize: 11 }} />
                <YAxis type="number" dataKey="end1" name="End" tick={chartTickProps()} label={{ value: 'End (bp)', angle: -90, position: 'insideLeft', fill: 'var(--lt-chart-label)', fontSize: 11 }} />
                <Tooltip cursor={{ strokeDasharray: '3 3' }} />
                <Scatter data={delScatter} fill="var(--lt-brand-navy)" />
              </ScatterChart>
            </ResponsiveContainer>
          </FigureShell>
        );

      case 'read-quality':
        if (!samples.length) {
          return <p className="sa-empty">Import samples for read quality summary.</p>;
        }
        return (
          <FigureShell
            title="Read quality summary"
            subtitle="Phred metrics from AB1 qualities when present; table uses trimmed slice when available."
            onCsv={() =>
              downloadText(
                'read-quality-summary.csv',
                rowsToCsv(
                  [
                    'sampleId',
                    'displayName',
                    'rawLen',
                    'trimLen',
                    'meanQ',
                    'medianQ',
                    'q20Fraction',
                    'q30Fraction',
                    'nCount',
                  ],
                  qualityRows
                )
              )
            }
            onPng={() => exportPng(exportRef, 'read-quality.png')}
            exportRef={exportRef}
          >
            <div className="sa-table-wrap">
              <table className="sa-table">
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
                  </tr>
                </thead>
                <tbody>
                  {qualityRows.map((r) => (
                    <tr key={r.sampleId}>
                      <td>{r.displayName}</td>
                      <td className="sa-num">{r.rawLen}</td>
                      <td className="sa-num">{r.trimLen}</td>
                      <td className="sa-num">{r.meanQ?.toFixed(1) ?? '—'}</td>
                      <td className="sa-num">{r.medianQ?.toFixed(1) ?? '—'}</td>
                      <td className="sa-num">
                        {r.q20Fraction != null ? `${(r.q20Fraction * 100).toFixed(1)}%` : '—'}
                      </td>
                      <td className="sa-num">
                        {r.q30Fraction != null ? `${(r.q30Fraction * 100).toFixed(1)}%` : '—'}
                      </td>
                      <td className="sa-num">{r.nCount ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {phredSeries.hasData ? (
              <div className="sa-figure-phred">
                <label className="sa-figure-phred__pick">
                  Phred profile (AB1)
                  <select
                    className="lt-input"
                    value={effectivePhredId}
                    onChange={(e) => {
                      setPhredSampleId(e.target.value);
                      onSelectSample?.(e.target.value);
                    }}
                  >
                    {samples
                      .filter((s) => s.qualities?.length)
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.displayName ?? s.id}
                        </option>
                      ))}
                  </select>
                </label>
                <ResponsiveContainer width="100%" height={200}>
                  <LineChart data={phredSeries.points}>
                    <CartesianGrid stroke="var(--lt-chart-grid)" strokeDasharray="3 3" />
                    <XAxis dataKey="position" tick={chartTickProps()} label={{ value: 'Read position', position: 'insideBottom', offset: -4, fill: 'var(--lt-chart-label)', fontSize: 11 }} />
                    <YAxis tick={chartTickProps()} label={{ value: 'Phred Q', angle: -90, position: 'insideLeft', fill: 'var(--lt-chart-label)', fontSize: 11 }} />
                    <Tooltip />
                    <Line type="monotone" dataKey="quality" stroke="var(--lt-accent)" dot={false} isAnimationActive={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <p className="sa-meta">No per-base quality arrays on samples (import AB1 for Phred plot).</p>
            )}
          </FigureShell>
        );

      case 'raw-trim':
        if (!trimSeries.rows.length) {
          return <p className="sa-empty">No sequence lengths to compare.</p>;
        }
        if (!trimSeries.anyTrimmed) {
          return (
            <p className="sa-empty">
              No trim intervals differ from full read length — adjust trim in QC or run Mott trim.
            </p>
          );
        }
        return (
          <FigureShell
            title="Raw vs trimmed read length"
            subtitle="Side-by-side bar lengths in bp (samples with trim applied)."
            onCsv={() =>
              downloadText(
                'raw-vs-trimmed-length.csv',
                rowsToCsv(['sampleId', 'label', 'rawLen', 'trimmedLen'], trimSeries.rows)
              )
            }
            onPng={() => exportPng(exportRef, 'raw-vs-trimmed.png')}
            exportRef={exportRef}
          >
            <ResponsiveContainer width="100%" height={Math.min(480, 80 + trimSeries.rows.length * 28)}>
              <BarChart
                data={trimSeries.rows}
                layout="vertical"
                margin={{ left: 8, right: 16 }}
              >
                <CartesianGrid stroke="var(--lt-chart-grid)" strokeDasharray="3 3" />
                <XAxis type="number" tick={chartTickProps()} label={{ value: 'bp', position: 'insideBottom', fill: 'var(--lt-chart-label)', fontSize: 11 }} />
                <YAxis type="category" dataKey="label" width={120} tick={chartTickProps()} />
                <Tooltip />
                <Legend />
                <Bar dataKey="rawLen" fill="var(--lt-text-muted)" name="Raw" />
                <Bar dataKey="trimmedLen" fill="var(--lt-accent)" name="Trimmed" />
              </BarChart>
            </ResponsiveContainer>
          </FigureShell>
        );

      case 'microhomology':
        if (!hasRef || !mhHist.bins.length) {
          return (
            <p className="sa-empty">
              {!hasRef ? 'Reference required.' : 'No deletion junctions for microhomology histogram.'}
            </p>
          );
        }
        return (
          <FigureShell
            title="Microhomology length distribution"
            subtitle="Computed with junction analyzer when not stored on variants; counting unit: deletion events."
            onCsv={() =>
              downloadText(
                'microhomology-lengths.csv',
                rowsToCsv(['sampleId', 'start1', 'end1', 'microhomologyLength'], mhHist.rows)
              )
            }
            onPng={() => exportPng(exportRef, 'microhomology-histogram.png')}
            exportRef={exportRef}
          >
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={mhHist.bins}>
                <CartesianGrid stroke="var(--lt-chart-grid)" strokeDasharray="3 3" />
                <XAxis dataKey="label" tick={chartTickProps()} />
                <YAxis allowDecimals={false} tick={chartTickProps()} label={{ value: 'reads', angle: -90, position: 'insideLeft', fill: 'var(--lt-chart-label)', fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="count" fill="var(--lt-brand-navy)" name="reads" />
              </BarChart>
            </ResponsiveContainer>
          </FigureShell>
        );

      case 'rearrangement-class':
        if (!hasRef || !rearrBars.total) {
          return (
            <p className="sa-empty">
              {!hasRef ? 'Reference required.' : 'No deletions for junction signature classes.'}
            </p>
          );
        }
        return (
          <FigureShell
            title="Junction signature classes"
            subtitle="One primary class per deletion from normalized signatures; counting unit: deletion events."
            onCsv={() =>
              downloadText(
                'rearrangement-classes.csv',
                rowsToCsv(['key', 'label', 'count'], rearrBars.bars)
              )
            }
            onPng={() => exportPng(exportRef, 'rearrangement-classes.png')}
            exportRef={exportRef}
          >
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={rearrBars.bars} layout="vertical" margin={{ left: 8, right: 16 }}>
                <CartesianGrid stroke="var(--lt-chart-grid)" strokeDasharray="3 3" />
                <XAxis type="number" allowDecimals={false} tick={chartTickProps()} label={{ value: 'reads', position: 'insideBottom', fill: 'var(--lt-chart-label)', fontSize: 11 }} />
                <YAxis type="category" dataKey="label" width={200} tick={chartTickProps()} />
                <Tooltip />
                <Bar dataKey="count" fill="var(--lt-accent)" name="reads" />
              </BarChart>
            </ResponsiveContainer>
          </FigureShell>
        );

      default:
        return null;
    }
  };

  return (
    <div className="sa-figures">
      <div className="sa-figures__gallery-nav">
        <span className="sa-meta">Figure</span>
        <select
          className="lt-input sa-figures__select"
          value={activeFigure}
          onChange={(e) => setActiveFigure(e.target.value)}
          aria-label="Select figure"
        >
          {FIGURES.map((f) => (
            <option key={f.id} value={f.id}>
              {f.label}
            </option>
          ))}
        </select>
        <span className="sa-meta sa-figures__status">
          {hasRef ? `${refLen} bp ref` : 'No ref'} · {samples.length} sample(s) ·{' '}
          {hasAlignments ? `${alignments.length} alignment(s)` : 'not aligned'}
          {hasVariants ? ` · ${variants.length} variant row(s)` : ''}
        </span>
      </div>
      {renderFigure()}
    </div>
  );
}
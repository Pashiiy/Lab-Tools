import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { reverseComplement, COMPLEMENT } from '../engine/dna.js';

const CHANNELS = [
  { key: 'A', cssVar: '--sa-chromato-a', fallback: '#2d8a4e' },
  { key: 'C', cssVar: '--sa-chromato-c', fallback: '#2563eb' },
  { key: 'G', cssVar: '--sa-chromato-g', fallback: '#1a1a1a' },
  { key: 'T', cssVar: '--sa-chromato-t', fallback: '#dc2626' },
];

function hasTraceData(sample) {
  return (
    sample?.traces &&
    sample.peakPositions &&
    sample.rawSequence &&
    CHANNELS.every(({ key }) => Array.isArray(sample.traces[key]))
  );
}

function complementChannelForRc(channelKey) {
  const c = COMPLEMENT[channelKey];
  if (c === 'A' || c === 'C' || c === 'G' || c === 'T') return c;
  return channelKey;
}

/**
 * @returns {{
 *   seq: string,
 *   peakIdx: number[],
 *   channelData: Record<string, number[]>,
 *   qualities: number[]|null,
 *   traceLen: number,
 * }}
 */
function prepareTraceView(sample, orientation) {
  const { traces, peakPositions, rawSequence, qualities } = sample;
  const rc = orientation === 'reverse_complement' || orientation === 'reverse';
  const seq = rc
    ? reverseComplement(rawSequence)
    : String(rawSequence).toUpperCase();
  const traceLen = Math.max(
    ...CHANNELS.map(({ key }) => traces[key]?.length ?? 0),
    0
  );

  let peakIdx = [...peakPositions];
  if (rc) {
    peakIdx = peakPositions.map((p) =>
      Number.isFinite(p) ? Math.max(0, traceLen - 1 - p) : p
    );
  }

  let quals = qualities ?? null;
  if (rc && quals) quals = [...quals].reverse();

  const channelData = {};
  for (const { key } of CHANNELS) {
    const srcKey = rc ? complementChannelForRc(key) : key;
    const arr = traces[srcKey] ?? [];
    channelData[key] = rc ? [...arr].reverse() : arr;
  }

  return { seq, peakIdx, channelData, qualities: quals, traceLen };
}

function readCssColor(canvas, cssVar, fallback) {
  const host = canvas.closest('.sequence-alignment') ?? document.documentElement;
  const raw = getComputedStyle(host).getPropertyValue(cssVar).trim();
  return raw || fallback;
}

export default function ChromatogramViewer({
  sample,
  orientation = 'forward',
  trimInterval = null,
  highlightSeqIndices = null,
  selectedSeqIndex = null,
}) {
  const canvasRef = useRef(null);
  const wrapRef = useRef(null);
  const [viewStart, setViewStart] = useState(0);
  const [viewWidth, setViewWidth] = useState(400);
  const [channelOn, setChannelOn] = useState({ A: true, C: true, G: true, T: true });
  const [showQuality, setShowQuality] = useState(true);
  const dragRef = useRef(null);

  const view = useMemo(() => {
    if (!hasTraceData(sample)) return null;
    return prepareTraceView(sample, orientation);
  }, [sample, orientation]);

  const traceLen = view?.traceLen ?? 0;
  const viewEnd = Math.min(traceLen, viewStart + viewWidth);

  const trimIv = useMemo(() => {
    if (!trimInterval && sample?.trimInterval) return sample.trimInterval;
    return trimInterval ?? { start: 0, end: traceLen };
  }, [trimInterval, sample?.trimInterval, traceLen]);

  const highlights = useMemo(() => {
    const set = new Set();
    for (const idx of highlightSeqIndices ?? []) {
      if (idx != null) set.add(idx);
    }
    if (selectedSeqIndex != null) set.add(selectedSeqIndex);
    return set;
  }, [highlightSeqIndices, selectedSeqIndex]);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !view) return;
    const dpr = window.devicePixelRatio || 1;
    const cssW = wrapRef.current?.clientWidth ?? 640;
    const marginL = 28;
    const marginR = 8;
    const plotW = Math.max(80, cssW - marginL - marginR);
    const channelH = 44;
    const baseH = 18;
    const qualH = showQuality && view.qualities ? 22 : 0;
    const activeChannels = CHANNELS.filter(({ key }) => channelOn[key]);
    const channelCount = Math.max(activeChannels.length, 1);
    const cssH = channelCount * channelH + baseH + qualH + 8;

    canvas.style.width = `${cssW}px`;
    canvas.style.height = `${cssH}px`;
    canvas.width = Math.floor(cssW * dpr);
    canvas.height = Math.floor(cssH * dpr);

    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);
    ctx.fillStyle = getComputedStyle(canvas).backgroundColor || '#fff';
    ctx.fillRect(0, 0, cssW, cssH);

    const span = Math.max(1, viewEnd - viewStart);
    const xAt = (tracePos) =>
      marginL + ((tracePos - viewStart) / span) * plotW;

    const seqLen = view.seq.length;
    const trimPeaks = [];
    const rc =
      orientation === 'reverse_complement' || orientation === 'reverse';
    for (let bi = trimIv.start; bi < trimIv.end && bi < seqLen; bi++) {
      const disp = rc ? seqLen - 1 - bi : bi;
      const p = view.peakIdx[disp];
      if (p != null) trimPeaks.push(p);
    }
    if (trimPeaks.length) {
      const t0 = Math.max(viewStart, Math.min(...trimPeaks));
      const t1 = Math.min(viewEnd, Math.max(...trimPeaks));
      if (t1 > t0) {
        ctx.fillStyle = 'rgba(100, 116, 139, 0.14)';
        ctx.fillRect(xAt(t0), 0, xAt(t1) - xAt(t0), cssH);
      }
    }

    let row = 0;
    for (const { key, cssVar, fallback } of CHANNELS) {
      if (!channelOn[key]) continue;
      const values = view.channelData[key] ?? [];
      const y0 = row * channelH + 4;
      const plotH = channelH - 8;
      const color = readCssColor(canvas, cssVar, fallback);

      ctx.fillStyle = 'var(--lt-text-muted)';
      ctx.font = '10px monospace';
      ctx.fillText(key, 4, y0 + plotH / 2 + 3);

      let maxVal = 1;
      for (let i = viewStart; i < viewEnd; i++) {
        if (values[i] > maxVal) maxVal = values[i];
      }

      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.beginPath();
      let started = false;
      for (let i = viewStart; i < viewEnd; i++) {
        const x = xAt(i);
        const y = y0 + plotH - (values[i] / maxVal) * plotH;
        if (!started) {
          ctx.moveTo(x, y);
          started = true;
        } else ctx.lineTo(x, y);
      }
      ctx.stroke();
      row++;
    }

    const baseY = channelCount * channelH + 14;
    ctx.font = '10px monospace';
    ctx.textAlign = 'center';
    for (let i = 0; i < view.seq.length; i++) {
      const peak = view.peakIdx[i];
      if (peak == null || peak < viewStart || peak >= viewEnd) continue;
      const x = xAt(peak);
      const base = view.seq[i];
      if (highlights.has(i)) {
        ctx.fillStyle = 'rgba(250, 204, 21, 0.45)';
        ctx.fillRect(x - 5, baseY - 12, 10, 14);
      }
      ctx.fillStyle =
        getComputedStyle(canvas.closest('.sequence-alignment') ?? document.documentElement)
          .getPropertyValue('--lt-text')
          .trim() || '#111';
      ctx.fillText(base, x, baseY);
    }
    ctx.textAlign = 'left';

    if (showQuality && view.qualities?.length) {
      const qY = channelCount * channelH + baseH + 4;
      const qPlotH = qualH - 4;
      const barW = Math.max(2, plotW / span);
      for (let bi = 0; bi < view.qualities.length; bi++) {
        const peak = view.peakIdx[bi];
        if (peak == null || peak < viewStart || peak >= viewEnd) continue;
        const q = view.qualities[bi] ?? 0;
        const x = xAt(peak);
        ctx.fillStyle = `rgba(37, 99, 235, ${Math.min(1, q / 40)})`;
        ctx.fillRect(
          x - barW / 2,
          qY + qPlotH - (q / 40) * qPlotH,
          barW,
          (q / 40) * qPlotH
        );
      }
      ctx.fillStyle = 'var(--lt-text-muted)';
      ctx.font = '9px sans-serif';
      ctx.fillText('Q', marginL - 20, qY + qPlotH / 2);
    }
  }, [
    view,
    viewStart,
    viewEnd,
    channelOn,
    showQuality,
    trimIv,
    traceLen,
    orientation,
    highlights,
  ]);

  useEffect(() => {
    draw();
  }, [draw]);

  useEffect(() => {
    const ro = new ResizeObserver(() => draw());
    if (wrapRef.current) ro.observe(wrapRef.current);
    return () => ro.disconnect();
  }, [draw]);

  const onPan = useCallback(
    (delta) => {
      setViewStart((s) => Math.max(0, Math.min(Math.max(0, traceLen - viewWidth), s + delta)));
    },
    [traceLen, viewWidth]
  );

  if (!sample) return null;

  if (!hasTraceData(sample)) {
    return (
      <p className="sa-meta sa-chromato__empty">
        Chromatogram unavailable — no analyzed AB1 trace data for this sample.
      </p>
    );
  }

  return (
    <div className="sa-chromato" ref={wrapRef}>
      <div className="sa-chromato__controls">
        <label className="sa-field sa-field--inline">
          <span className="sa-field__label">Zoom</span>
          <input
            type="range"
            className="lt-input"
            min={80}
            max={Math.max(traceLen, 80)}
            value={viewWidth}
            onChange={(e) => setViewWidth(Number(e.target.value))}
            aria-label="Zoom window size"
          />
        </label>
        <button
          type="button"
          className="lt-btn lt-btn--secondary sa-chromato__btn"
          onClick={() => onPan(-Math.floor(viewWidth / 4))}
        >
          ←
        </button>
        <button
          type="button"
          className="lt-btn lt-btn--secondary sa-chromato__btn"
          onClick={() => onPan(Math.floor(viewWidth / 4))}
        >
          →
        </button>
        <span className="sa-meta">
          {viewStart + 1}–{viewEnd} / {traceLen}
          {orientation === 'reverse_complement' ? ' · RC' : ''}
        </span>
        <span className="sa-chromato__toggles">
          {CHANNELS.map(({ key }) => (
            <label key={key} className="sa-chromato__toggle">
              <input
                type="checkbox"
                checked={channelOn[key]}
                onChange={(e) =>
                  setChannelOn((prev) => ({ ...prev, [key]: e.target.checked }))
                }
              />
              {key}
            </label>
          ))}
          <label className="sa-chromato__toggle">
            <input
              type="checkbox"
              checked={showQuality}
              onChange={(e) => setShowQuality(e.target.checked)}
            />
            Q
          </label>
        </span>
      </div>
      <canvas
        ref={canvasRef}
        className="sa-chromato__canvas"
        role="img"
        aria-label="Chromatogram trace"
        onPointerDown={(e) => {
          dragRef.current = { x: e.clientX, start: viewStart };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (!dragRef.current) return;
          const wrap = wrapRef.current;
          const plotW = Math.max(80, (wrap?.clientWidth ?? 640) - 36);
          const dx = e.clientX - dragRef.current.x;
          const traceDelta = Math.round((-dx / plotW) * viewWidth);
          if (traceDelta !== 0) {
            setViewStart(
              Math.max(
                0,
                Math.min(
                  Math.max(0, traceLen - viewWidth),
                  dragRef.current.start + traceDelta
                )
              )
            );
          }
        }}
        onPointerUp={() => {
          dragRef.current = null;
        }}
      />
    </div>
  );
}
import { useMemo, useState } from 'react';
import { normalizeIndel } from '../variant/normalize.js';
import { analyzeMicrohomology } from '../junction/microhomology.js';
import { classifyDeletionEvidence } from '../qc/evidence.js';
import ChromatogramViewer from './ChromatogramViewer.jsx';
import {
  deletionJunctionQueryFlanks,
  alignmentQueryIndexToDisplaySeqIndex,
} from '../viz/chromatogramHelpers.js';

const FLANK = 30;

export default function JunctionsView({
  reference,
  variants,
  samples = [],
  alignmentBySample,
}) {
  const deletions = useMemo(
    () => (variants ?? []).filter((v) => v.type === 'deletion' && v.rawRefInterval),
    [variants]
  );
  const [selectedKey, setSelectedKey] = useState('');

  const selected = useMemo(() => {
    if (!deletions.length) return null;
    const key = selectedKey || `${deletions[0].sampleId}:${deletions[0].rawRefInterval.join('-')}`;
    return deletions.find(
      (d) => `${d.sampleId}:${d.rawRefInterval.join('-')}` === key
    );
  }, [deletions, selectedKey]);

  const detail = useMemo(() => {
    if (!selected || !reference?.sequence) return null;
    const [start, end] = selected.rawRefInterval;
    const ref = reference.sequence;
    const left = ref.slice(Math.max(0, start - FLANK), start);
    const right = ref.slice(end, Math.min(ref.length, end + FLANK));
    const deleted = selected.deletedSequence ?? ref.slice(start, end);
    let normalized = null;
    try {
      normalized = normalizeIndel({
        reference: ref,
        refInterval: [start, end],
        deletedSequence: deleted,
      });
    } catch {
      normalized = null;
    }
    let microhomology = null;
    try {
      microhomology = analyzeMicrohomology({
        reference: ref,
        deletionInterval: [start, end],
        equivalentPlacements: normalized?.equivalentPlacements,
      });
    } catch {
      microhomology = null;
    }
    const flankBases = left.length + right.length;
    const evidenceStatus = classifyDeletionEvidence({
      flankIdentity: 1,
      flankAlignedBases: Math.min(FLANK * 2, flankBases),
      hasQuality: false,
    });
    return {
      left,
      right,
      deleted,
      normalized,
      microhomology,
      evidenceStatus,
      start1: start + 1,
      end1: end,
    };
  }, [selected, reference]);

  const traceSample = useMemo(() => {
    if (!selected?.sampleId) return null;
    return samples.find((s) => s.id === selected.sampleId) ?? null;
  }, [selected, samples]);

  const traceAlignment = alignmentBySample?.get?.(selected?.sampleId) ?? null;
  const traceOrientation = traceAlignment?.chosenOrientation ?? 'forward';

  const junctionHighlights = useMemo(() => {
    if (!selected?.alignmentColumns || !traceAlignment) return null;
    const { leftIdx, rightIdx } = deletionJunctionQueryFlanks(
      traceAlignment.alignedRef,
      traceAlignment.alignedQuery,
      selected.alignmentColumns
    );
    const mapCtx = {
      trimInterval: traceSample?.trimInterval,
      rawLength: (traceSample?.rawSequence || '').length,
      orientation: traceOrientation,
    };
    const hi = [];
    for (const idx of [leftIdx, rightIdx]) {
      const mapped = alignmentQueryIndexToDisplaySeqIndex(idx, mapCtx);
      if (mapped != null) hi.push(mapped);
    }
    return hi.length ? hi : null;
  }, [selected, traceAlignment, traceSample, traceOrientation]);

  if (!reference?.sequence) {
    return <p className="sa-empty">Set a reference sequence to inspect junctions.</p>;
  }
  if (deletions.length === 0) {
    return <p className="sa-empty">No deletions detected in current variant set.</p>;
  }

  return (
    <div className="sa-junctions">
      <label className="sa-field">
        <span className="sa-field__label">Deletion</span>
        <select
          className="lt-input"
          value={selectedKey || `${deletions[0].sampleId}:${deletions[0].rawRefInterval.join('-')}`}
          onChange={(e) => setSelectedKey(e.target.value)}
        >
          {deletions.map((d) => {
            const k = `${d.sampleId}:${d.rawRefInterval.join('-')}`;
            const [s, e] = d.rawRefInterval;
            return (
              <option key={k} value={k}>
                {d.sampleId?.slice(0, 8)} · {s + 1}–{e} ({e - s} bp)
              </option>
            );
          })}
        </select>
      </label>
      {detail && (
        <dl className="sa-junctions__seq">
          <div>
            <dt>Left flank ({FLANK} bp max)</dt>
            <dd>
              <code className="sa-mono-copy">{detail.left}</code>
            </dd>
          </div>
          <div>
            <dt>Deleted ({detail.start1}–{detail.end1})</dt>
            <dd>
              <code className="sa-mono-copy">{detail.deleted}</code>
            </dd>
          </div>
          <div>
            <dt>Right flank</dt>
            <dd>
              <code className="sa-mono-copy">{detail.right}</code>
            </dd>
          </div>
          {detail.normalized && (
            <div>
              <dt>Normalized placement</dt>
              <dd className="sa-meta">
                interval [{detail.normalized.normalizedInterval?.[0] + 1},{' '}
                {detail.normalized.normalizedInterval?.[1]}]
              </dd>
            </div>
          )}
          {detail.microhomology && (
            <div>
              <dt>Microhomology</dt>
              <dd>
                <code className="sa-mono-copy">
                  {detail.microhomology.microhomologySequence || '—'} (
                  {detail.microhomology.length} bp, {detail.microhomology.status})
                </code>
              </dd>
            </div>
          )}
          <div>
            <dt>Deletion evidence</dt>
            <dd className="sa-meta">{detail.evidenceStatus}</dd>
          </div>
        </dl>
      )}
      {traceSample?.hasTrace && (
        <div className="sa-junctions__chromato">
          <h3 className="sa-panel__title">Sanger trace</h3>
          <p className="sa-meta">
            Junction highlights: retained query bases flanking the deletion (from alignment).
          </p>
          <ChromatogramViewer
            sample={traceSample}
            orientation={traceOrientation}
            highlightSeqIndices={junctionHighlights}
          />
        </div>
      )}
    </div>
  );
}
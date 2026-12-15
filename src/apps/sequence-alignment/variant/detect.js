/**
 * Variant detection from gapped pairwise alignment strings.
 * Reference coordinates are zero-based half-open on the full ungapped reference.
 */

import { isExactBaseMatch, isInformativePair, normalizeSequence } from '../engine/dna.js';
import { buildCoordinateMaps } from '../engine/coordinateMaps.js';

const UNAMBIGUOUS = new Set(['A', 'C', 'G', 'T']);

function colSpan(chars, predicate) {
  let first = null;
  let last = null;
  for (let c = 0; c < chars.length; c++) {
    if (predicate(chars[c], c)) {
      if (first === null) first = c;
      last = c;
    }
  }
  return first == null ? null : [first, last];
}

/**
 * @param {{
 *   alignedRef: string,
 *   alignedQuery: string,
 *   refStart?: number,
 *   sampleId?: string,
 *   alignmentId?: string,
 *   terminalGapsAreDeletions?: boolean,
 *   referenceLength?: number,
 * }} params
 */
export function detectVariantsFromAlignment({
  alignedRef,
  alignedQuery,
  refStart = 0,
  sampleId = null,
  alignmentId = null,
  terminalGapsAreDeletions = false,
  referenceLength = null,
}) {
  const ref = alignedRef;
  const qry = alignedQuery;
  const n = ref.length;
  const maps = buildCoordinateMaps(ref, qry, refStart, 0);

  const querySpan = colSpan(
    [...Array(n).keys()].map((c) => qry[c]),
    (ch) => ch !== '-',
  );
  const refSpan = colSpan(
    [...Array(n).keys()].map((c) => ref[c]),
    (ch) => ch !== '-',
  );

  const firstQueryCol = querySpan ? querySpan[0] : null;
  const lastQueryCol = querySpan ? querySpan[1] : null;
  const firstRefCol = refSpan ? refSpan[0] : null;
  const lastRefCol = refSpan ? refSpan[1] : null;

  /** @type {Record<string, unknown>[]} */
  const variants = [];
  const deletions = [];
  const insertions = [];

  const meta = { sampleId, alignmentId };

  const isInternalQuerySpan = (col) =>
    firstQueryCol != null && lastQueryCol != null && col >= firstQueryCol && col <= lastQueryCol;

  const isInternalRefSpan = (col) =>
    firstRefCol != null && lastRefCol != null && col >= firstRefCol && col <= lastRefCol;

  let col = 0;
  while (col < n) {
    const r = ref[col];
    const q = qry[col];

    if (r !== '-' && q === '-') {
      let endCol = col;
      let delSeq = '';
      while (endCol < n && ref[endCol] !== '-' && qry[endCol] === '-') {
        delSeq += ref[endCol];
        endCol++;
      }
      const startPos = maps.columnToRef(col);
      const endPos = startPos != null ? startPos + delSeq.length : null;
      const internal =
        terminalGapsAreDeletions ||
        [...Array(endCol - col).keys()].every((k) => isInternalQuerySpan(col + k));

      if (internal && startPos != null && endPos != null) {
        const del = {
          type: 'deletion',
          rawRefInterval: [startPos, endPos],
          deletedSequence: delSeq,
          size: delSeq.length,
          alignmentColumns: [col, endCol],
          ...meta,
        };
        deletions.push(del);
        variants.push(del);
      } else if (startPos != null && endPos != null) {
        variants.push({
          type: 'uncovered_ref',
          rawRefInterval: [startPos, endPos],
          refSequence: delSeq,
          size: delSeq.length,
          alignmentColumns: [col, endCol],
          reason: 'terminal_ref_gap',
          ...meta,
        });
      }
      col = endCol;
      continue;
    }

    if (r === '-' && q !== '-') {
      let endCol = col;
      let insSeq = '';
      while (endCol < n && ref[endCol] === '-' && qry[endCol] !== '-') {
        insSeq += qry[endCol];
        endCol++;
      }
      let anchorRef = col > 0 ? maps.columnToRef(col - 1) : null;
      if (anchorRef == null && col + 1 < n) {
        const nextRef = maps.columnToRef(col + 1);
        if (nextRef != null) anchorRef = nextRef - 1;
      }
      const interbase =
        anchorRef != null ? anchorRef + 1 : (maps.refSpan[0] ?? refStart);
      const refPos = anchorRef != null ? anchorRef : interbase - 1;
      const internal =
        terminalGapsAreDeletions ||
        [...Array(endCol - col).keys()].every((k) => isInternalRefSpan(col + k));

      if (internal) {
        const ins = {
          type: 'insertion',
          refPos: refPos != null ? refPos : interbase - 1,
          interbasePos: interbase,
          insertedSequence: insSeq,
          size: insSeq.length,
          alignmentColumns: [col, endCol],
          ...meta,
        };
        insertions.push(ins);
        variants.push(ins);
      } else {
        variants.push({
          type: 'uncovered_query',
          insertedSequence: insSeq,
          size: insSeq.length,
          alignmentColumns: [col, endCol],
          reason: 'terminal_query_gap',
          ...meta,
        });
      }
      col = endCol;
      continue;
    }

    if (r !== '-' && q !== '-') {
      if (!isExactBaseMatch(r, q)) {
        const refPos = maps.columnToRef(col);
        const Ru = r.toUpperCase();
        const Qu = q.toUpperCase();
        if (!UNAMBIGUOUS.has(Ru) || !UNAMBIGUOUS.has(Qu)) {
          variants.push({
            type: 'ambiguous',
            refPos,
            refAllele: Ru,
            altAllele: Qu,
            alignmentColumn: col,
            ...meta,
          });
        } else {
          variants.push({
            type: 'substitution',
            refPos,
            refAllele: Ru,
            altAllele: Qu,
            alignmentColumn: col,
            ...meta,
          });
        }
      }
      col++;
      continue;
    }

    col++;
  }

  const refAlignedEnd = maps.refSpan[1] ?? refStart;
  const refTotal = referenceLength ?? refAlignedEnd;
  if (!terminalGapsAreDeletions && refStart > 0) {
    variants.push({
      type: 'uncovered_ref',
      rawRefInterval: [0, refStart],
      refSequence: null,
      size: refStart,
      reason: 'upstream_flank',
      ...meta,
    });
  }
  if (!terminalGapsAreDeletions && refTotal > refAlignedEnd) {
    variants.push({
      type: 'uncovered_ref',
      rawRefInterval: [refAlignedEnd, refTotal],
      refSequence: null,
      size: refTotal - refAlignedEnd,
      reason: 'downstream_flank',
      ...meta,
    });
  }

  return {
    variants,
    deletions,
    insertions,
    substitutions: variants.filter((v) => v.type === 'substitution'),
    maps,
    refStart,
    refAlignedEnd,
  };
}
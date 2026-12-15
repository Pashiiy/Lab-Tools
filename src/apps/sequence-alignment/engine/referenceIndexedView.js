/**
 * Reference-indexed combined pairwise display.
 *
 * Unlike a MAFFT multiple-sequence alignment (MSA), which inserts gap columns shared
 * across all rows and optimizes a global colinear homology, this view keeps a single
 * fixed reference coordinate ruler. Each sample is projected independently from its
 * pairwise alignment; insertions appear as interbase markers (^) rather than widening
 * the shared column model, so the reference positions remain comparable across samples.
 */

import { normalizeSequence } from './dna.js';
import { buildCoordinateMaps } from './coordinateMaps.js';

const INSERTION_MARKER = '^';

/**
 * @param {{
 *   reference: string,
 *   pairwiseAlignments: {
 *     sampleId: string,
 *     alignedRef: string,
 *     alignedQuery: string,
 *     refStart?: number,
 *   }[],
 * }} params
 */
export function buildReferenceIndexedRows({ reference, pairwiseAlignments }) {
  const refSeq = normalizeSequence(reference ?? '');
  const L = refSeq.length;
  const referenceRow = refSeq.split('');

  const insertionMarkers = [];
  const sampleRows = [];

  for (const aln of pairwiseAlignments ?? []) {
    const alignedRef = aln.alignedRef ?? '';
    const alignedQuery = aln.alignedQuery ?? '';
    const refStart = aln.refStart ?? 0;
    const maps = buildCoordinateMaps(alignedRef, alignedQuery, refStart, 0);

    const cells = refSeq.split('').map((base, idx) => ({
      kind: 'base',
      refPos: idx,
      refBase: base,
      queryBase: '-',
    }));

    const markers = [];

    for (let col = 0; col < alignedRef.length; col++) {
      const r = alignedRef[col];
      const q = alignedQuery[col];
      if (r !== '-' && q !== '-') {
        const pos = maps.columnToRef(col);
        if (pos != null && pos >= 0 && pos < L) {
          cells[pos] = {
            kind: 'base',
            refPos: pos,
            refBase: refSeq[pos],
            queryBase: q,
          };
        }
      } else if (r === '-' && q !== '-') {
        let endCol = col;
        let insSeq = '';
        while (endCol < alignedRef.length && alignedRef[endCol] === '-' && alignedQuery[endCol] !== '-') {
          insSeq += alignedQuery[endCol];
          endCol++;
        }
        let anchorRef = col > 0 ? maps.columnToRef(col - 1) : null;
        if (anchorRef == null && col + 1 < alignedRef.length) {
          const nextRef = maps.columnToRef(col + 1);
          if (nextRef != null) anchorRef = nextRef - 1;
        }
        const interbase = anchorRef != null ? anchorRef + 1 : refStart;
        const refPos = anchorRef != null ? anchorRef : interbase - 1;
        const marker = {
          refPos,
          interbasePos: interbase,
          insertedSequence: insSeq,
          display: `${INSERTION_MARKER}${insSeq}`,
        };
        markers.push(marker);
        insertionMarkers.push({ sampleId: aln.sampleId, ...marker });
        col = endCol - 1;
      }
    }

    sampleRows.push({
      sampleId: aln.sampleId,
      cells,
      insertionMarkers: markers,
      displaySequence: cells.map((c) => (c.queryBase === '-' ? '.' : c.queryBase)).join(''),
    });
  }

  return {
    referenceRow,
    referenceLength: L,
    sampleRows,
    insertionMarkers,
    insertionMarkerSymbol: INSERTION_MARKER,
    layout: 'reference_indexed_pairwise',
    msaNote:
      'This is not a MAFFT MSA: columns are reference coordinates; insertions are interbase markers.',
  };
}
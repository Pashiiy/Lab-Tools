/**
 * FASTA serializers for sequence alignment exports.
 */

import { serializeFasta } from '../import/fasta.js';
import { normalizeSequence } from '../engine/dna.js';

export function exportOriginalFasta(samples) {
  return serializeFasta(
    (samples ?? []).map((s) => ({
      header: s.displayName || s.header || s.id,
      sequence: normalizeSequence(s.rawSequence ?? ''),
    }))
  );
}

export function exportTrimmedFasta(samples) {
  return serializeFasta(
    (samples ?? []).map((s) => ({
      header: s.displayName || s.header || s.id,
      sequence: normalizeSequence(s.trimmedSequence ?? s.rawSequence ?? ''),
    }))
  );
}

export function exportOrientedFasta(samples, alignments) {
  const bySample = new Map((alignments ?? []).map((a) => [a.sampleId, a]));
  return serializeFasta(
    (samples ?? []).map((s) => {
      const aln = bySample.get(s.id);
      const orient = aln?.chosenOrientation;
      const seq = normalizeSequence(s.trimmedSequence ?? s.rawSequence ?? '');
      const suffix = orient ? ` orientation=${orient}` : '';
      return {
        header: `${s.displayName || s.id}${suffix}`,
        sequence: seq,
      };
    })
  );
}

export function exportAlignedFasta(reference, alignments, samples) {
  const refName = reference?.name ?? 'reference';
  const refRow = { header: refName, sequence: '' };
  const rows = [refRow];
  const bySample = new Map((samples ?? []).map((s) => [s.id, s]));
  for (const aln of alignments ?? []) {
    const sample = bySample.get(aln.sampleId);
    refRow.sequence = aln.alignedRef ?? refRow.sequence;
    rows.push({
      header: sample?.displayName ?? aln.sampleId,
      sequence: aln.alignedQuery ?? '',
    });
  }
  return serializeFasta(rows);
}

export function exportReferenceFasta(reference) {
  if (!reference?.sequence) return '';
  return serializeFasta([
    { header: reference.name || 'reference', sequence: reference.sequence },
  ]);
}
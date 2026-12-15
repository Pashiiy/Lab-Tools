/**
 * Search candidate templated insertion sources — descriptive, not confirmed homology.
 */

import { normalizeSequence, reverseComplement } from '../engine/dna.js';

/**
 * @param {{
 *   insertedSeq: string,
 *   references: { id: string, sequence: string }[],
 *   minLength?: number,
 * }} params
 */
export function searchTemplatedInsertionSources({
  insertedSeq,
  references,
  minLength = 8,
}) {
  const ins = normalizeSequence(insertedSeq);
  if (ins.length < minLength) return [];

  const hits = [];
  for (const { id, sequence } of references) {
    const ref = normalizeSequence(sequence);
    const rcIns = reverseComplement(ins);

    for (let i = 0; i + ins.length <= ref.length; i++) {
      const slice = ref.slice(i, i + ins.length);
      if (slice.length >= minLength && slice === ins) {
        hits.push({
          referenceId: id,
          start: i,
          length: ins.length,
          strand: '+',
          matchSeq: slice,
          label: 'possible_templated_insertion',
        });
      }
    }

    for (let i = 0; i + ins.length <= ref.length; i++) {
      const slice = ref.slice(i, i + ins.length);
      if (slice.length >= minLength && slice === rcIns) {
        hits.push({
          referenceId: id,
          start: i,
          length: ins.length,
          strand: '-',
          matchSeq: slice,
          label: 'possible_templated_insertion',
        });
      }
    }
  }

  return hits;
}
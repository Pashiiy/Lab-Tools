/**
 * Aligned (gapped) multi-sequence FASTA.
 *
 * IMPORTANT: alignment **column index** is not the same as reference genome coordinate.
 * Always map columns → reference positions via `buildCoordinateMaps` and ungapped reference
 * intervals — never treat column numbers as biological ref coords.
 */

import { isValidDnaChar, normalizeSequence } from '../engine/dna.js';
import { createSampleId } from './ids.js';
import { parseFasta, serializeFasta } from './fasta.js';

const GAP_CHARS = new Set(['-', '.']);

/**
 * @param {string} seq gapped sequence
 */
export function ungappedLength(seq) {
  let n = 0;
  for (const c of seq) {
    if (!GAP_CHARS.has(c)) n++;
  }
  return n;
}

/**
 * @param {string} alignedRef gapped reference row
 */
export function extractUngappedReference(alignedRef) {
  return normalizeSequence(alignedRef).replace(/[.\-]/g, '');
}

/**
 * Heuristic: true if any non-trivial sequence row contains gap characters.
 * @param {string} text
 */
export function isAlignedFasta(text) {
  const records = parseFasta(text);
  if (records.length === 0) return false;
  return records.some((r) => /[-.]/.test(r.sequence) && ungappedLength(r.sequence) < r.sequence.length);
}

/**
 * @param {string} text
 * @returns {{
 *   sequences: { id: string, header: string, displayName: string, sequence: string, length: number, columnCount: number }[],
 *   columnCount: number,
 *   warnings: string[]
 * }}
 */
export function parseAlignedFasta(text) {
  const warnings = [];
  const raw = parseFasta(text);
  if (raw.length === 0) {
    return { sequences: [], columnCount: 0, warnings: ['No FASTA records found.'] };
  }

  const columnCount = raw[0].sequence.length;
  const sequences = [];

  for (let i = 0; i < raw.length; i++) {
    const rec = raw[i];
    const seq = rec.sequence;
    if (seq.length !== columnCount) {
      warnings.push(
        `Record "${rec.header}" length ${seq.length} differs from first row column count ${columnCount}.`,
      );
    }
    for (let col = 0; col < seq.length; col++) {
      const c = seq[col];
      if (GAP_CHARS.has(c)) continue;
      const u = c.toUpperCase();
      if (!isValidDnaChar(u) || u === '-') {
        warnings.push(`Invalid IUPAC/gap at column ${col} in "${rec.header}": "${c}"`);
      }
    }
    sequences.push({
      id: createSampleId(),
      header: rec.header,
      displayName: rec.displayName,
      sequence: seq.toUpperCase(),
      length: ungappedLength(seq),
      columnCount: seq.length,
    });
  }

  return { sequences, columnCount, warnings };
}

/**
 * @param {{ header: string, sequence: string }[]} rows
 */
export function serializeAlignedFasta(rows) {
  return serializeFasta(rows);
}
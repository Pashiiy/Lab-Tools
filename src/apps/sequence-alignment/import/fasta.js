/**
 * Multi-record FASTA import/export.
 */

import { normalizeSequence } from '../engine/dna.js';
import { createSampleId } from './ids.js';

/**
 * @param {string} text raw FASTA file content
 * @returns {{ id: string, header: string, displayName: string, sequence: string, length: number }[]}
 */
export function parseFasta(text) {
  if (text == null || text === '') return [];
  const records = [];
  let header = null;
  const seqLines = [];

  const flush = () => {
    if (header == null) return;
    const sequence = normalizeSequence(seqLines.join(''));
    const fullHeader = header.startsWith('>') ? header.slice(1) : header;
    records.push({
      id: createSampleId(),
      header: fullHeader,
      displayName: fullHeader,
      sequence,
      length: sequence.length,
    });
    header = null;
    seqLines.length = 0;
  };

  const lines = String(text).split(/\r?\n/);
  for (const line of lines) {
    if (line.startsWith('>')) {
      flush();
      header = line;
    } else if (header != null) {
      seqLines.push(line);
    }
  }
  flush();
  return records;
}

/**
 * @param {{ header: string, sequence: string }[]} records
 */
export function serializeFasta(records) {
  return records
    .map((r) => `>${r.header}\n${wrapSequence(r.sequence, 80)}`)
    .join('\n');
}

function wrapSequence(seq, width) {
  const s = normalizeSequence(seq);
  const parts = [];
  for (let i = 0; i < s.length; i += width) {
    parts.push(s.slice(i, i + width));
  }
  return parts.join('\n');
}

/** @param {{ sequence: string }[]} records */
export function detectDuplicateSequences(records) {
  const bySeq = new Map();
  const dups = [];
  records.forEach((rec, idx) => {
    const key = rec.sequence;
    if (!key) return;
    if (bySeq.has(key)) {
      dups.push({ indices: [bySeq.get(key), idx], sequence: key });
    } else {
      bySeq.set(key, idx);
    }
  });
  return dups;
}

/** @param {{ header: string }[]} records */
export function detectDuplicateHeaders(records) {
  const byHeader = new Map();
  const dups = [];
  records.forEach((rec, idx) => {
    const key = rec.header;
    if (byHeader.has(key)) {
      dups.push({ indices: [byHeader.get(key), idx], header: key });
    } else {
      byHeader.set(key, idx);
    }
  });
  return dups;
}
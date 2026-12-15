/**
 * Motif search with optional both-strand scanning and IUPAC motifs.
 */

import { normalizeSequence, reverseComplement } from '../engine/dna.js';

const IUPAC_TO_BASES = {
  A: ['A'],
  C: ['C'],
  G: ['G'],
  T: ['T'],
  U: ['T'],
  R: ['A', 'G'],
  Y: ['C', 'T'],
  K: ['G', 'T'],
  M: ['A', 'C'],
  S: ['G', 'C'],
  W: ['A', 'T'],
  B: ['C', 'G', 'T'],
  D: ['A', 'G', 'T'],
  H: ['A', 'C', 'T'],
  V: ['A', 'C', 'G'],
  N: ['A', 'C', 'G', 'T'],
};

function expandIupacMotif(motif) {
  const m = normalizeSequence(motif);
  /** @type {string[][]} */
  const lists = [];
  for (const ch of m) {
    const b = IUPAC_TO_BASES[ch];
    if (!b) throw new Error(`Invalid IUPAC motif symbol: ${ch}`);
    lists.push(b);
  }
  /** @type {string[]} */
  const out = [''];
  for (const opts of lists) {
    const next = [];
    for (const prefix of out) {
      for (const o of opts) next.push(prefix + o);
    }
    out.length = 0;
    out.push(...next);
  }
  return out;
}

function matchesExact(seq, pos, pattern) {
  if (pos + pattern.length > seq.length) return false;
  return seq.slice(pos, pos + pattern.length) === pattern;
}

function matchesIupac(seq, pos, motifChars, motifUpper) {
  if (pos + motifChars.length > seq.length) return false;
  for (let i = 0; i < motifChars.length; i++) {
    const allowed = IUPAC_TO_BASES[motifUpper[i]];
    if (!allowed.includes(seq[pos + i])) return false;
  }
  return true;
}

function isPerfectPalindromeMotif(motif) {
  const m = normalizeSequence(motif);
  return m === reverseComplement(m);
}

function scanForward(sequence, motif, { overlapping, matcher }) {
  const hits = [];
  const mLen = motif.length;
  const limit = overlapping ? sequence.length - mLen + 1 : sequence.length - mLen + 1;
  for (let i = 0; i < limit; i++) {
    if (matcher(sequence, i)) {
      hits.push({ start: i, strand: '+', matchSeq: sequence.slice(i, i + mLen) });
      if (!overlapping) i += mLen - 1;
    }
  }
  return hits;
}

/**
 * @param {string} sequence
 * @param {string} motif
 * @param {{ overlapping?: boolean, bothStrands?: boolean }} [options]
 */
export function searchExactMotif(sequence, motif, { overlapping = true, bothStrands = true } = {}) {
  const seq = normalizeSequence(sequence);
  const m = normalizeSequence(motif);
  if (!m.length) return [];

  const matcher = (s, pos) => matchesExact(s, pos, m);
  const plus = scanForward(seq, m, { overlapping, matcher });

  if (!bothStrands) return plus;

  const palindrome = isPerfectPalindromeMotif(m);
  if (palindrome) {
    return plus;
  }

  const minus = [];
  const limit = seq.length - m.length + 1;
  for (let i = 0; i < limit; i++) {
    const window = seq.slice(i, i + m.length);
    if (reverseComplement(window) === m) {
      minus.push({ start: i, strand: '-', matchSeq: window });
      if (!overlapping) i += m.length - 1;
    }
  }

  return plus.concat(minus);
}

/**
 * @param {string} sequence
 * @param {string} motif IUPAC pattern
 * @param {{ overlapping?: boolean, bothStrands?: boolean }} [options]
 */
export function searchIupacMotif(sequence, motif, { overlapping = true, bothStrands = true } = {}) {
  const seq = normalizeSequence(sequence);
  const m = normalizeSequence(motif);
  if (!m.length) return [];

  const concrete = expandIupacMotif(m);
  const palindrome = isPerfectPalindromeMotif(m);

  /** @type {Map<string, { start: number, strand: string, matchSeq: string }>} */
  const byKey = new Map();

  for (const pat of concrete) {
    const strandHits = searchExactMotif(seq, pat, {
      overlapping,
      bothStrands: bothStrands && !palindrome,
    });
    for (const h of strandHits) {
      const key = `${h.start}:${h.strand}`;
      if (!byKey.has(key)) byKey.set(key, h);
    }
    if (palindrome && bothStrands) {
      for (const h of searchExactMotif(seq, pat, { overlapping, bothStrands: false })) {
        const key = `${h.start}:+`;
        if (!byKey.has(key)) byKey.set(key, h);
      }
    }
  }

  return [...byKey.values()].sort((a, b) => a.start - b.start || a.strand.localeCompare(b.strand));
}
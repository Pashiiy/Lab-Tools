/**
 * IUPAC DNA alphabet helpers for the sequence alignment engine.
 * Internal coordinates use zero-based half-open intervals.
 */

/** Standard + common IUPAC DNA symbols (case-insensitive). */
export const IUPAC_DNA =
  'ACGTURYKMSWBDHVN' + 'acgturykmswbdhvn';

/** Unambiguous bases used for GC and strict identity. */
const UNAMBIGUOUS = new Set(['A', 'C', 'G', 'T']);

/**
 * Watson–Crick / IUPAC complement map (uppercase keys).
 * U is treated as T for complement purposes (RNA-friendly input).
 */
export const COMPLEMENT = {
  A: 'T',
  T: 'A',
  G: 'C',
  C: 'G',
  U: 'A',
  R: 'Y',
  Y: 'R',
  K: 'M',
  M: 'K',
  S: 'S',
  W: 'W',
  B: 'V',
  D: 'H',
  H: 'D',
  V: 'B',
  N: 'N',
};

const IUPAC_PATTERN = /^[ACGTURYKMSWBDHVN\-]*$/i;

/**
 * @param {string} ch Single character (will be uppercased)
 */
export function isValidDnaChar(ch) {
  if (!ch || ch.length !== 1) return false;
  const u = ch.toUpperCase();
  return u in COMPLEMENT || u === '-';
}

/**
 * Uppercase, strip whitespace; retain IUPAC symbols.
 * @param {string} seq
 */
export function normalizeSequence(seq) {
  if (seq == null) return '';
  return String(seq).replace(/\s+/g, '').toUpperCase();
}

/**
 * Reverse complement with IUPAC mappings.
 * @param {string} seq
 */
export function reverseComplement(seq) {
  const s = normalizeSequence(seq);
  let out = '';
  for (let i = s.length - 1; i >= 0; i--) {
    const b = s[i];
    const c = COMPLEMENT[b];
    out += c ?? 'N';
  }
  return out;
}

/** FNV-1a 32-bit → 8-byte hex (fallback when SHA-256 unavailable). */
function fnv1aHex(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/**
 * SHA-256 hex digest of normalized sequence.
 * Uses Web Crypto (`crypto.subtle`) in browser and Node ≥19; FNV-1a fallback otherwise.
 * Avoids `node:crypto` so Vite does not externalize Node builtins into the web bundle.
 * @param {string} seq
 */
export async function sequenceHash(seq) {
  const norm = normalizeSequence(seq);
  const enc = new TextEncoder().encode(norm);

  if (typeof globalThis !== 'undefined' && globalThis.crypto?.subtle) {
    const buf = await globalThis.crypto.subtle.digest('SHA-256', enc);
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }

  return fnv1aHex(norm);
}

/**
 * True if both are unambiguous ACGT and equal.
 */
export function isExactBaseMatch(a, b) {
  const A = a.toUpperCase();
  const B = b.toUpperCase();
  return UNAMBIGUOUS.has(A) && UNAMBIGUOUS.has(B) && A === B;
}

/**
 * True if both columns carry informative (non-gap, non-N) bases for identity denominators.
 */
export function isInformativePair(a, b) {
  if (a === '-' || b === '-') return false;
  const A = a.toUpperCase();
  const B = b.toUpperCase();
  return UNAMBIGUOUS.has(A) && UNAMBIGUOUS.has(B);
}

/**
 * GC% using only A,C,G,T in the denominator.
 * @returns {number|null} fraction 0–1 or null if no countable bases
 */
export function gcContent(seq) {
  const s = normalizeSequence(seq);
  let gc = 0;
  let atcg = 0;
  for (const ch of s) {
    if (ch === 'G' || ch === 'C') {
      gc++;
      atcg++;
    } else if (ch === 'A' || ch === 'T') {
      atcg++;
    }
  }
  return atcg === 0 ? null : gc / atcg;
}

/**
 * Per-base counts and length (gaps excluded if present).
 * @param {string} seq
 */
export function compositionStats(seq) {
  const s = normalizeSequence(seq).replace(/-/g, '');
  const counts = { A: 0, C: 0, G: 0, T: 0, N: 0, other: 0 };
  for (const ch of s) {
    if (ch in counts) counts[ch]++;
    else counts.other++;
  }
  return {
    length: s.length,
    counts,
    gcFraction: gcContent(s),
  };
}

/**
 * @param {string} seq
 */
export function validateDnaSequence(seq) {
  const norm = normalizeSequence(seq);
  if (!norm) return { ok: true, normalized: '', invalidChars: [] };
  const bad = [...new Set([...norm].filter((c) => !isValidDnaChar(c)))];
  return {
    ok: bad.length === 0 && IUPAC_PATTERN.test(norm),
    normalized: norm,
    invalidChars: bad,
  };
}
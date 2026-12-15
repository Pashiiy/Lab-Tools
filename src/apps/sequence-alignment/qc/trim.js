/**
 * Sanger read trimming — coordinates preserved; trimming is not variant calling.
 *
 * Algorithms:
 * - biopythonMottTrim: reproduces Biopython 1.86 Bio.SeqIO.AbiIO._abi_trim
 * - mottTrim: alias kept for older call sites → biopythonMottTrim
 * - slidingWindowTrim: separate Q-window algorithm (NOT labeled Mott)
 * - fixedTrim / manualTrim: explicit coordinate trim
 */

function errorProb(q) {
  const qual = Number(q);
  if (!Number.isFinite(qual)) return 1;
  return 10 ** (qual / -10);
}

/**
 * Biopython 1.86 compatible modified Mott trim (`abi-trim`).
 *
 * Exact behavior from Bio.SeqIO.AbiIO._abi_trim:
 * - cutoff = 0.05 (error-probability style base score: cutoff - 10^(-Q/10))
 * - sequences ≤ 20 bp are returned untrimmed
 * - cumulative score starts at 0; index 0 base is never the trim start origin
 * - trim_start = first index where cumulative score becomes > 0
 * - trim_finish = index of maximum cumulative score (half-open end)
 *
 * @returns {{ sequence, qualities, trimStart, trimEnd, originalLength, algorithm }}
 */
export function biopythonMottTrim(sequence, qualities, { cutoff = 0.05, minSegment = 20 } = {}) {
  const seq = sequence ?? '';
  const quals = qualities ?? [];
  const n = Math.min(seq.length, quals.length || seq.length);

  if (n === 0) {
    return {
      sequence: '',
      qualities: [],
      trimStart: 0,
      trimEnd: 0,
      originalLength: seq.length,
      algorithm: 'biopython-mott-1.86',
    };
  }

  // Biopython uses letter_annotations length; if qualities missing, cannot trim like abi-trim
  if (!qualities || qualities.length === 0) {
    return {
      sequence: seq,
      qualities: [],
      trimStart: 0,
      trimEnd: seq.length,
      originalLength: seq.length,
      algorithm: 'biopython-mott-1.86',
      warning: 'No quality values; sequence returned untrimmed.',
    };
  }

  if (n <= minSegment) {
    return {
      sequence: seq.slice(0, n),
      qualities: quals.slice(0, n),
      trimStart: 0,
      trimEnd: n,
      originalLength: seq.length,
      algorithm: 'biopython-mott-1.86',
    };
  }

  const scoreList = [];
  for (let i = 0; i < n; i++) {
    scoreList.push(cutoff - errorProb(quals[i]));
  }

  const cumulative = [0];
  let started = false;
  let trimStart = 0;
  for (let i = 1; i < n; i++) {
    let score = cumulative[cumulative.length - 1] + scoreList[i];
    if (score < 0) score = 0;
    cumulative.push(score);
    if (!started && score > 0) {
      trimStart = i;
      started = true;
    }
  }

  let trimFinish = 0;
  let maxScore = cumulative[0];
  for (let i = 1; i < cumulative.length; i++) {
    if (cumulative[i] > maxScore) {
      maxScore = cumulative[i];
      trimFinish = i;
    }
  }

  // Biopython: return seq_record[trim_start:trim_finish]
  const trimEnd = trimFinish;
  return {
    sequence: seq.slice(trimStart, trimEnd),
    qualities: quals.slice(trimStart, trimEnd),
    trimStart,
    trimEnd,
    originalLength: seq.length,
    algorithm: 'biopython-mott-1.86',
    cutoff,
  };
}

/** @deprecated Prefer biopythonMottTrim by name; kept as alias. */
export function mottTrim(sequence, qualities, opts) {
  return biopythonMottTrim(sequence, qualities, opts);
}

/**
 * Sliding-window quality trim (NOT Mott). Documented separately.
 * Exposes threshold (Phred), window length, and min retained length.
 */
export function slidingWindowTrim(
  sequence,
  qualities,
  { windowSize = 20, threshold = 20, minLength = 1 } = {}
) {
  const seq = sequence ?? '';
  const quals = qualities ?? [];
  const n = Math.min(seq.length, quals.length);
  if (n === 0) {
    return {
      sequence: '',
      qualities: [],
      trimStart: 0,
      trimEnd: 0,
      originalLength: 0,
      algorithm: 'sliding-window-q',
    };
  }

  const win = Math.min(windowSize, n);
  let trimStart = 0;
  for (let i = 0; i <= n - win; i++) {
    let sum = 0;
    for (let j = 0; j < win; j++) sum += quals[i + j];
    if (sum / win >= threshold) {
      trimStart = i;
      break;
    }
  }

  let trimEnd = n;
  for (let i = n - win; i >= 0; i--) {
    let sum = 0;
    for (let j = 0; j < win; j++) sum += quals[i + j];
    if (sum / win >= threshold) {
      trimEnd = i + win;
      break;
    }
  }

  if (trimEnd - trimStart < minLength) {
    trimStart = 0;
    trimEnd = n;
  }

  return {
    sequence: seq.slice(trimStart, trimEnd),
    qualities: quals.slice(trimStart, trimEnd),
    trimStart,
    trimEnd,
    originalLength: n,
    algorithm: 'sliding-window-q',
    windowSize: win,
    threshold,
  };
}

/**
 * Fixed base trim from ends (e.g. coarse clip). Not a biological deletion.
 */
export function fixedTrim(sequence, qualities = null, { left = 0, right = 0 } = {}) {
  const seq = sequence ?? '';
  const trimStart = Math.min(Math.max(0, left), seq.length);
  const trimEnd = Math.max(trimStart, seq.length - Math.max(0, right));
  const q = qualities ?? [];
  return {
    sequence: seq.slice(trimStart, trimEnd),
    qualities: q.length ? q.slice(trimStart, trimEnd) : [],
    trimStart,
    trimEnd,
    originalLength: seq.length,
    algorithm: 'fixed',
  };
}

/**
 * Manual trim by explicit zero-based half-open [start, end).
 */
export function manualTrim(sequence, qualities = null, { start = 0, end = null } = {}) {
  const seq = sequence ?? '';
  const trimStart = Math.max(0, Math.min(start, seq.length));
  const trimEnd = end == null ? seq.length : Math.max(trimStart, Math.min(end, seq.length));
  const q = qualities ?? [];
  return {
    sequence: seq.slice(trimStart, trimEnd),
    qualities: q.length ? q.slice(trimStart, trimEnd) : [],
    trimStart,
    trimEnd,
    originalLength: seq.length,
    algorithm: 'manual',
  };
}

/**
 * Optional internal low-quality masking with N (disabled by default in workflows).
 * Does NOT remove bases — avoids artificial deletions.
 */
export function maskLowQualityBases(sequence, qualities, { threshold = 20 } = {}) {
  const seq = sequence ?? '';
  const quals = qualities ?? [];
  let out = '';
  let masked = 0;
  for (let i = 0; i < seq.length; i++) {
    if (quals[i] != null && quals[i] < threshold) {
      out += 'N';
      masked++;
    } else {
      out += seq[i];
    }
  }
  return { sequence: out, maskedCount: masked, threshold, algorithm: 'quality-mask-n' };
}

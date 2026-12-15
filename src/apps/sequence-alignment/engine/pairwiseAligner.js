/**
 * Gotoh affine-gap pairwise aligner (Needleman–Wunsch / Smith–Waterman variants).
 * Coordinates: zero-based half-open on ungapped reference/query in outputs.
 */

import { normalizeSequence, isExactBaseMatch, isInformativePair } from './dna.js';
import { buildCigarFromAligned } from './cigar.js';

const ALGORITHM = 'gotoh-js';
const ALGORITHM_VERSION = '1.0.0';

const STATE_M = 0;
const STATE_IX = 1; // gap in query → insertion relative to reference (I in CIGAR)
const STATE_IY = 2; // gap in reference → deletion from reference (D in CIGAR)

/**
 * @param {{ match, mismatch, gapOpen, gapExtend }} scores
 */
function resolveScale(scores) {
  const vals = [scores.match, scores.mismatch, scores.gapOpen, scores.gapExtend];
  const needs = vals.some((v) => !Number.isInteger(v));
  return needs ? 5 : 1;
}

function scaleScores(scores, scale) {
  return {
    match: Math.round(scores.match * scale),
    mismatch: Math.round(scores.mismatch * scale),
    gapOpen: Math.round(scores.gapOpen * scale),
    gapExtend: Math.round(scores.gapExtend * scale),
  };
}

/**
 * Substitution score between two bases (gaps not passed here).
 */
function pairScore(a, b, match, mismatch, ambiguousMatchScore) {
  const A = a.toUpperCase();
  const B = b.toUpperCase();
  const unamb = (c) => c === 'A' || c === 'C' || c === 'G' || c === 'T';
  if (unamb(A) && unamb(B)) return A === B ? match : mismatch;
  if (A === 'N' || B === 'N') return ambiguousMatchScore;
  return ambiguousMatchScore;
}

function alloc2D(rows, cols, fill) {
  const m = new Array(rows);
  for (let i = 0; i < rows; i++) {
    m[i] = new Array(cols);
    if (fill !== undefined) m[i].fill(fill);
  }
  return m;
}

/**
 * Affine gap cost for length k (k >= 1).
 */
function gapCost(k, gapOpen, gapExtend) {
  if (k <= 0) return 0;
  return gapOpen + (k - 1) * gapExtend;
}

/**
 * Recompute alignment score from gapped strings (validation / Test Q).
 */
export function scoreAlignedPair(alignedRef, alignedQuery, scores, ambiguousMatchScore = 0) {
  const scale = resolveScale(scores);
  const s = scaleScores(scores, scale);
  let total = 0;
  const len = alignedRef.length;
  let refGapRun = 0;
  let queryGapRun = 0;

  const flushRefGap = () => {
    if (refGapRun > 0) {
      total += gapCost(refGapRun, s.gapOpen, s.gapExtend);
      refGapRun = 0;
    }
  };
  const flushQueryGap = () => {
    if (queryGapRun > 0) {
      total += gapCost(queryGapRun, s.gapOpen, s.gapExtend);
      queryGapRun = 0;
    }
  };

  for (let i = 0; i < len; i++) {
    const r = alignedRef[i];
    const q = alignedQuery[i];
    if (r === '-' && q === '-') continue;

    if (r === '-') {
      flushQueryGap();
      refGapRun++;
      continue;
    }
    if (q === '-') {
      flushRefGap();
      queryGapRun++;
      continue;
    }
    flushRefGap();
    flushQueryGap();
    total += pairScore(r, q, s.match, s.mismatch, Math.round(ambiguousMatchScore * scale));
  }
  flushRefGap();
  flushQueryGap();
  return total / scale;
}

function identityStats(alignedRef, alignedQuery) {
  let exact = 0;
  let informative = 0;
  let alignedCols = 0;
  const len = alignedRef.length;
  for (let i = 0; i < len; i++) {
    const r = alignedRef[i];
    const q = alignedQuery[i];
    if (r === '-' && q === '-') continue;
    alignedCols++;
    if (isInformativePair(r, q)) {
      informative++;
      if (isExactBaseMatch(r, q)) exact++;
    }
  }
  const identityBp = informative === 0 ? 0 : exact / informative;
  const identityGapInclusive = len === 0 ? 0 : exact / len;
  return { exact, informative, identityBp, identityGapInclusive, alignedCols };
}

function runGotoh(reference, query, mode, s, ambiguousMatchScore) {
  const m = reference.length;
  const n = query.length;
  const NEG = -1e12;

  const M = alloc2D(m + 1, n + 1, NEG);
  const Ix = alloc2D(m + 1, n + 1, NEG);
  const Iy = alloc2D(m + 1, n + 1, NEG);

  /** @type {('D_M'|'D_IX'|'D_IY'|null)[][]} */
  const traceM = alloc2D(m + 1, n + 1, null);
  /** @type {string[][]} */
  const traceIx = alloc2D(m + 1, n + 1, null);
  const traceIy = alloc2D(m + 1, n + 1, null);

  M[0][0] = 0;
  Ix[0][0] = mode === 'global' ? NEG : NEG;
  Iy[0][0] = mode === 'global' ? NEG : NEG;

  for (let j = 1; j <= n; j++) {
    if (mode === 'global') {
      const c = gapCost(j, s.gapOpen, s.gapExtend);
      M[0][j] = c;
      Ix[0][j] = c;
      Iy[0][j] = NEG;
      traceIx[0][j] = j === 1 ? 'L_OPEN_M' : 'L_EXT';
    } else {
      // local + semi_global: free gaps at reference start (row 0).
      M[0][j] = 0;
      Ix[0][j] = 0;
      Iy[0][j] = NEG;
      traceIx[0][j] = 'L_EXT';
    }
  }

  for (let i = 1; i <= m; i++) {
    if (mode === 'global') {
      const c = gapCost(i, s.gapOpen, s.gapExtend);
      M[i][0] = c;
      Iy[i][0] = c;
      Ix[i][0] = NEG;
      traceIy[i][0] = i === 1 ? 'U_OPEN_M' : 'U_EXT';
    } else if (mode === 'semi_global') {
      // Free reference prefix before any query base is consumed.
      M[i][0] = 0;
      Iy[i][0] = 0;
      Ix[i][0] = NEG;
      traceIy[i][0] = 'U_EXT';
    } else {
      M[i][0] = 0;
      Iy[i][0] = 0;
      Ix[i][0] = NEG;
    }
  }

  let bestScore = NEG;
  let bestI = m;
  let bestJ = n;
  let bestState = STATE_M;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const ra = reference[i - 1];
      const qb = query[j - 1];
      const sub = pairScore(ra, qb, s.match, s.mismatch, ambiguousMatchScore);

      let v;
      let t;

      v = M[i - 1][j - 1];
      t = 'D_M';
      if (Ix[i - 1][j - 1] > v) {
        v = Ix[i - 1][j - 1];
        t = 'D_IX';
      }
      if (Iy[i - 1][j - 1] > v) {
        v = Iy[i - 1][j - 1];
        t = 'D_IY';
      }
      let mv = v + sub;
      if (mode === 'local' && mv < 0) mv = 0;
      M[i][j] = mv;
      traceM[i][j] = mv === 0 && mode === 'local' ? null : t;

      const openIx = Math.max(
        M[i][j - 1] + s.gapOpen,
        Ix[i][j - 1] + s.gapOpen,
        Iy[i][j - 1] + s.gapOpen,
      );
      const extIx = Ix[i][j - 1] + s.gapExtend;
      if (extIx >= openIx) {
        Ix[i][j] = extIx;
        traceIx[i][j] = 'L_EXT';
      } else {
        Ix[i][j] = openIx;
        if (M[i][j - 1] + s.gapOpen >= Ix[i][j - 1] + s.gapOpen && M[i][j - 1] + s.gapOpen >= Iy[i][j - 1] + s.gapOpen) {
          traceIx[i][j] = 'L_OPEN_M';
        } else if (Ix[i][j - 1] + s.gapOpen >= Iy[i][j - 1] + s.gapOpen) {
          traceIx[i][j] = 'L_OPEN_IX';
        } else {
          traceIx[i][j] = 'L_OPEN_IY';
        }
      }
      if (mode === 'local' && Ix[i][j] < 0) {
        Ix[i][j] = 0;
        traceIx[i][j] = null;
      }

      const openIy = Math.max(
        M[i - 1][j] + s.gapOpen,
        Ix[i - 1][j] + s.gapOpen,
        Iy[i - 1][j] + s.gapOpen,
      );
      const extIy = Iy[i - 1][j] + s.gapExtend;
      if (extIy >= openIy) {
        Iy[i][j] = extIy;
        traceIy[i][j] = 'U_EXT';
      } else {
        Iy[i][j] = openIy;
        if (M[i - 1][j] + s.gapOpen >= Ix[i - 1][j] + s.gapOpen && M[i - 1][j] + s.gapOpen >= Iy[i - 1][j] + s.gapOpen) {
          traceIy[i][j] = 'U_OPEN_M';
        } else if (Ix[i - 1][j] + s.gapOpen >= Iy[i - 1][j] + s.gapOpen) {
          traceIy[i][j] = 'U_OPEN_IX';
        } else {
          traceIy[i][j] = 'U_OPEN_IY';
        }
      }
      if (mode === 'local' && Iy[i][j] < 0) {
        Iy[i][j] = 0;
        traceIy[i][j] = null;
      }

      if (mode === 'local') {
        for (const [sc, st] of [
          [M[i][j], STATE_M],
          [Ix[i][j], STATE_IX],
          [Iy[i][j], STATE_IY],
        ]) {
          if (sc > bestScore) {
            bestScore = sc;
            bestI = i;
            bestJ = j;
            bestState = st;
          }
        }
      }
    }
  }

  if (mode === 'global') {
    bestScore = Math.max(M[m][n], Ix[m][n], Iy[m][n]);
    bestI = m;
    bestJ = n;
    if (bestScore === Ix[m][n]) bestState = STATE_IX;
    else if (bestScore === Iy[m][n]) bestState = STATE_IY;
    else bestState = STATE_M;
  } else if (mode === 'semi_global') {
    bestScore = NEG;
    for (let i = 0; i <= m; i++) {
      for (const [mat, st] of [
        [M[i][n], STATE_M],
        [Ix[i][n], STATE_IX],
        [Iy[i][n], STATE_IY],
      ]) {
        if (mat > bestScore) {
          bestScore = mat;
          bestI = i;
          bestJ = n;
          bestState = st;
        }
      }
    }
  }

  return {
    M,
    Ix,
    Iy,
    traceM,
    traceIx,
    traceIy,
    bestScore,
    bestI,
    bestJ,
    bestState,
    m,
    n,
  };
}

function traceback(
  reference,
  query,
  mode,
  traceM,
  traceIx,
  traceIy,
  M,
  startI,
  startJ,
  startState,
) {
  const refOut = [];
  const qOut = [];
  let i = startI;
  let j = startJ;
  let state = startState;

  while (i > 0 || j > 0) {
    if (mode === 'semi_global' && j === 0) break;
    if (mode === 'local' && state === STATE_M && M[i][j] === 0) break;

    if (state === STATE_IX) {
      if (j <= 0) break;
      const t = traceIx[i][j];
      qOut.push(query[j - 1]);
      refOut.push('-');
      if (t === 'L_EXT') {
        j--;
        continue;
      }
      j--;
      if (t === 'L_OPEN_M') state = STATE_M;
      else if (t === 'L_OPEN_IX') state = STATE_IX;
      else if (t === 'L_OPEN_IY') state = STATE_IY;
      else state = STATE_M;
      continue;
    }

    if (state === STATE_IY) {
      if (i <= 0) break;
      const t = traceIy[i][j];
      refOut.push(reference[i - 1]);
      qOut.push('-');
      if (t === 'U_EXT') {
        i--;
        continue;
      }
      i--;
      if (t === 'U_OPEN_M') state = STATE_M;
      else if (t === 'U_OPEN_IX') state = STATE_IX;
      else if (t === 'U_OPEN_IY') state = STATE_IY;
      else state = STATE_M;
      continue;
    }

    const t = traceM[i][j];
    if (!t || (mode === 'local' && M[i][j] === 0)) break;
    refOut.push(reference[i - 1]);
    qOut.push(query[j - 1]);
    if (t === 'D_M') state = STATE_M;
    else if (t === 'D_IX') state = STATE_IX;
    else if (t === 'D_IY') state = STATE_IY;
    i--;
    j--;
  }

  refOut.reverse();
  qOut.reverse();
  return { alignedRef: refOut.join(''), alignedQuery: qOut.join('') };
}

/**
 * Map DP endpoint indices to half-open spans on ungapped sequences.
 * @param {number} endI ref prefix length in DP (0..m)
 * @param {number} endJ query prefix length in DP (0..n)
 * @param {string} alignedRef
 * @param {string} alignedQuery
 */
function spansFromDpEnd(endI, endJ, alignedRef, alignedQuery, refLen, queryLen) {
  const refUsed = alignedRef.replace(/-/g, '').length;
  const queryUsed = alignedQuery.replace(/-/g, '').length;
  const refStart = Math.max(0, endI - refUsed);
  const queryStart = Math.max(0, endJ - queryUsed);
  return {
    refStart,
    refEnd: Math.min(refLen, refStart + refUsed),
    queryStart,
    queryEnd: Math.min(queryLen, queryStart + queryUsed),
  };
}

/**
 * @param {{
 *   reference: string,
 *   query: string,
 *   mode?: 'global'|'local'|'semi_global',
 *   scores: { match, mismatch, gapOpen, gapExtend },
 *   ambiguousMatchScore?: number
 * }} params
 */
export function alignPairwise({
  reference,
  query,
  mode = 'global',
  scores,
  ambiguousMatchScore = 0,
}) {
  const warnings = [];
  const ref = normalizeSequence(reference);
  const q = normalizeSequence(query);

  const parameters = {
    mode,
    scores: { ...scores },
    ambiguousMatchScore,
    scale: resolveScale(scores),
  };

  if (!ref || !q) {
    warnings.push('Empty reference or query; no alignment computed.');
    return {
      score: null,
      alignedRef: '',
      alignedQuery: '',
      cigar: '',
      refStart: 0,
      refEnd: 0,
      queryStart: 0,
      queryEnd: 0,
      identityBp: 0,
      identityGapInclusive: 0,
      warnings,
      algorithm: ALGORITHM,
      algorithmVersion: ALGORITHM_VERSION,
      parameters,
    };
  }

  const scale = parameters.scale;
  const s = scaleScores(scores, scale);
  const amb = Math.round(ambiguousMatchScore * scale);

  const dp = runGotoh(ref, q, mode, s, amb);
  const { alignedRef, alignedQuery } = traceback(
    ref,
    q,
    mode,
    dp.traceM,
    dp.traceIx,
    dp.traceIy,
    dp.M,
    dp.bestI,
    dp.bestJ,
    dp.bestState,
  );

  const score = dp.bestScore / scale;
  const cigar = buildCigarFromAligned(alignedRef, alignedQuery);
  const spans = spansFromDpEnd(
    dp.bestI,
    dp.bestJ,
    alignedRef,
    alignedQuery,
    ref.length,
    q.length,
  );
  const { refStart, refEnd, queryStart, queryEnd } = spans;
  const id = identityStats(alignedRef, alignedQuery);

  return {
    score,
    alignedRef,
    alignedQuery,
    cigar,
    refStart,
    refEnd,
    queryStart,
    queryEnd,
    identityBp: id.identityBp,
    identityGapInclusive: id.identityGapInclusive,
    warnings,
    algorithm: ALGORITHM,
    algorithmVersion: ALGORITHM_VERSION,
    parameters,
  };
}
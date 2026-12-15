/**
 * Circular reference helpers: rotation, interval mapping, and short-query alignment
 * via optional doubled-reference search (linear reference coordinates mod L).
 */

import { normalizeSequence } from './dna.js';
import { alignPairwise } from './pairwiseAligner.js';
import { detectVariantsFromAlignment } from '../variant/detect.js';

/**
 * @param {string} sequence
 * @param {number} newOrigin0Based
 */
export function rotateReference(sequence, newOrigin0Based) {
  const s = normalizeSequence(sequence);
  const L = s.length;
  if (L === 0) return '';
  const o = ((newOrigin0Based % L) + L) % L;
  return s.slice(o) + s.slice(0, o);
}

/**
 * Map a possibly wrap-around half-open interval on a circle to one or two linear spans.
 * @param {[number, number]} interval [start, end) in 0..length (end may be <= start for wrap)
 * @param {number} length
 * @returns {[number, number][]}
 */
export function mapCircularInterval(interval, length) {
  if (length <= 0) return [];
  const [startRaw, endRaw] = interval;
  let start = ((startRaw % length) + length) % length;
  let end = ((endRaw % length) + length) % length;
  if (endRaw - startRaw === 0) return [];
  if (end > start && endRaw <= length && startRaw >= 0 && end <= length && start < end) {
    return [[start, end]];
  }
  if (endRaw > length && end > start) {
    return [[start, end]];
  }
  if (start === end) return [[start, Math.min(start + 1, length)]];
  if (end > start) return [[start, end]];
  return [
    [start, length],
    [0, end],
  ];
}

function modPos(pos, L) {
  if (L <= 0) return 0;
  return ((pos % L) + L) % L;
}

/**
 * Variant key for deduplication after circular coordinate folding.
 */
function variantKey(v) {
  if (v.type === 'deletion' && v.rawRefInterval) {
    return `del:${v.rawRefInterval[0]}:${v.rawRefInterval[1]}:${v.size}`;
  }
  if (v.type === 'insertion') {
    return `ins:${v.interbasePos ?? v.refPos}:${v.size}`;
  }
  if (v.type === 'substitution' || v.type === 'ambiguous') {
    return `${v.type}:${v.refPos}:${v.refAllele}:${v.altAllele}`;
  }
  return `${v.type}:${JSON.stringify(v.rawRefInterval ?? v.refPos)}`;
}

/**
 * Fold deletion intervals that cross the origin into canonical circular notation.
 * @param {[number, number]} interval
 * @param {number} L
 */
export function foldDeletionIntervalCircular(interval, L) {
  const [s, e] = interval;
  if (L <= 0 || s == null || e == null) return interval;
  if (e <= L && s >= 0 && e > s) return [modPos(s, L), modPos(e, L)];
  return [modPos(s, L), modPos(e, L)];
}

function remapVariantsToCircular(variants, L, refSeq) {
  if (L <= 0) return [];
  const seen = new Set();
  const out = [];
  for (const v of variants) {
    if (v.type === 'deletion' && v.rawRefInterval) {
      let [s, e] = v.rawRefInterval;
      s = modPos(s, L);
      e = modPos(e, L);
      if (e <= s && v.size > 0) {
        e = s + v.size;
        if (e > L) e = L;
      }
      const next = {
        ...v,
        rawRefInterval: [s, e > L ? L : e],
        circular: true,
      };
      const key = variantKey(next);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(next);
      continue;
    }
    const next = { ...v };
    if (next.refPos != null) next.refPos = modPos(next.refPos, L);
    if (next.interbasePos != null) next.interbasePos = modPos(next.interbasePos, L);
    if (next.rawRefInterval) {
      next.rawRefInterval = [
        modPos(next.rawRefInterval[0], L),
        modPos(next.rawRefInterval[1], L),
      ];
    }
    next.circular = true;
    const key = variantKey(next);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(next);
  }
  return out;
}

/**
 * Build per-reference-position coverage from gapped alignment (uses first hit per position).
 */
function coverageBitmask(alignedRef, refStart, L) {
  const covered = new Uint8Array(L);
  let refPos = refStart;
  for (let i = 0; i < alignedRef.length; i++) {
    const r = alignedRef[i];
    if (r !== '-') {
      const idx = modPos(refPos, L);
      if (idx >= 0 && idx < L) covered[idx] = 1;
      refPos++;
    }
  }
  return covered;
}

function totalDeletionBases(variants) {
  return (variants ?? [])
    .filter((v) => v.type === 'deletion')
    .reduce((s, v) => s + (v.size ?? 0), 0);
}

function coverageCount(alignedRef, refStart, L) {
  const cov = coverageBitmask(alignedRef, refStart, L);
  return [...cov].reduce((a, b) => a + b, 0);
}

function mergeCoverageDedupe(alignedRef, alignedQuery, refStart, L) {
  const n = alignedRef.length;
  const refChars = [];
  const qryChars = [];
  let refPos = refStart;
  const seenRefCol = new Set();

  for (let i = 0; i < n; i++) {
    const r = alignedRef[i];
    const q = alignedQuery[i];
    if (r !== '-') {
      const idx = modPos(refPos, L);
      if (!seenRefCol.has(idx)) {
        seenRefCol.add(idx);
        refChars.push(r);
        qryChars.push(q);
      }
      refPos++;
    } else {
      refChars.push(r);
      qryChars.push(q);
    }
  }
  return { alignedRef: refChars.join(''), alignedQuery: qryChars.join('') };
}

/**
 * @param {{
 *   reference: string,
 *   query: string,
 *   mode?: 'global'|'local'|'semi_global',
 *   scores: { match, mismatch, gapOpen, gapExtend },
 *   maxDoubling?: boolean,
 *   ambiguousMatchScore?: number,
 *   terminalGapsAreDeletions?: boolean,
 * }} params
 */
export function alignCircularQueryToReference({
  reference,
  query,
  mode = 'semi_global',
  scores,
  maxDoubling = true,
  ambiguousMatchScore = 0,
  terminalGapsAreDeletions = false,
}) {
  const warnings = [];
  const ref = normalizeSequence(reference);
  const q = normalizeSequence(query);
  const L = ref.length;

  if (!ref || !q) {
    warnings.push('Empty reference or query.');
    return {
      score: null,
      alignedRef: '',
      alignedQuery: '',
      refStart: 0,
      refEnd: 0,
      variants: [],
      usedDoubledReference: false,
      warnings,
    };
  }

  const linear = alignPairwise({
    reference: ref,
    query: q,
    mode,
    scores,
    ambiguousMatchScore,
  });

  const linearVar = detectVariantsFromAlignment({
    alignedRef: linear.alignedRef,
    alignedQuery: linear.alignedQuery,
    refStart: linear.refStart,
    referenceLength: L,
    terminalGapsAreDeletions,
  });

  let best = linear;
  let usedDoubled = false;
  let refOffset = 0;
  const lenDiff = Math.max(0, L - q.length);

  if (maxDoubling && L > 0 && q.length <= L) {
    const doubled = ref + ref;
    const dbl = alignPairwise({
      reference: doubled,
      query: q,
      mode,
      scores,
      ambiguousMatchScore,
    });
    const dblVar = detectVariantsFromAlignment({
      alignedRef: dbl.alignedRef,
      alignedQuery: dbl.alignedQuery,
      refStart: dbl.refStart,
      referenceLength: doubled.length,
      terminalGapsAreDeletions,
    });
    const dblScore = dbl.score ?? -Infinity;
    const linScore = linear.score ?? -Infinity;
    const dblDel = totalDeletionBases(dblVar.variants);
    const linDel = totalDeletionBases(linearVar.variants);
    const dblCov = coverageCount(dbl.alignedRef, dbl.refStart, L);
    const linCov = coverageCount(linear.alignedRef, linear.refStart, L);

    const dblExplainsGap = lenDiff > 0 && dblDel >= lenDiff;
    const linExplainsGap = lenDiff > 0 && linDel >= lenDiff;

    const pickDoubled =
      dblScore > linScore ||
      (dblExplainsGap && !linExplainsGap) ||
      (dblScore === linScore && dblCov > linCov) ||
      dblCov > linCov;

    if (pickDoubled) {
      best = dbl;
      usedDoubled = true;
      if (best.refStart >= L) {
        refOffset = L;
        best = {
          ...best,
          refStart: best.refStart - L,
          refEnd: best.refEnd - L,
        };
      }
    }
  }

  let { alignedRef, alignedQuery, refStart, refEnd } = best;
  if (usedDoubled) {
    const deduped = mergeCoverageDedupe(alignedRef, alignedQuery, refStart + refOffset, L);
    alignedRef = deduped.alignedRef;
    alignedQuery = deduped.alignedQuery;
    refStart = modPos(refStart + refOffset, L);
    refEnd = Math.min(L, refStart + alignedRef.replace(/-/g, '').length);
    const cov = coverageBitmask(alignedRef, refStart, L);
    const coveredCount = [...cov].reduce((a, b) => a + b, 0);
    if (coveredCount === 0) warnings.push('Doubled-reference alignment produced no circular coverage.');
  }

  const { variants: rawVariants } = detectVariantsFromAlignment({
    alignedRef,
    alignedQuery,
    refStart,
    referenceLength: L,
    terminalGapsAreDeletions,
  });

  const variants = L > 0 ? remapVariantsToCircular(rawVariants, L, ref) : rawVariants;

  return {
    ...best,
    alignedRef,
    alignedQuery,
    refStart,
    refEnd,
    variants,
    usedDoubledReference: usedDoubled,
    circularLength: L,
    warnings: [...(best.warnings ?? []), ...warnings],
  };
}
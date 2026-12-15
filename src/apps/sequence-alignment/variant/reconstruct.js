/**
 * Reconstruct observed sequence from reference + variant list.
 */

import { normalizeSequence } from '../engine/dna.js';
import { buildCoordinateMaps } from '../engine/coordinateMaps.js';

/**
 * Apply variants in left-to-right order with offset tracking.
 * @param {string} reference
 * @param {Record<string, unknown>[]} variants
 */
export function reconstructObservedSequence(reference, variants) {
  const ref = normalizeSequence(reference);
  const sorted = [...variants]
    .filter((v) =>
      ['substitution', 'deletion', 'insertion', 'delins', 'ambiguous'].includes(v.type),
    )
    .sort((a, b) => {
      const pa = vPos(a);
      const pb = vPos(b);
      return pa - pb;
    });

  let seq = ref;
  let offset = 0;
  for (const v of sorted) {
    if (v.type === 'substitution' || v.type === 'ambiguous') {
      const pos = (v.refPos ?? 0) + offset;
      if (pos < 0 || pos >= seq.length) continue;
      seq = seq.slice(0, pos) + v.altAllele + seq.slice(pos + 1);
    } else if (v.type === 'deletion') {
      const [s, e] = v.rawRefInterval;
      const rs = s + offset;
      const re = e + offset;
      seq = seq.slice(0, rs) + seq.slice(re);
      offset -= e - s;
    } else if (v.type === 'insertion') {
      const pos = (v.interbasePos ?? (v.refPos ?? 0) + 1) + offset;
      seq = seq.slice(0, pos) + v.insertedSequence + seq.slice(pos);
      offset += v.insertedSequence.length;
    } else if (v.type === 'delins') {
      const [s, e] = v.rawRefInterval;
      const rs = s + offset;
      const re = e + offset;
      seq = seq.slice(0, rs) + v.altAllele + seq.slice(re);
      offset += v.altAllele.length - (e - s);
    }
  }
  return seq;
}

function vPos(v) {
  if (v.type === 'insertion') return v.interbasePos ?? (v.refPos ?? 0) + 1;
  if (v.rawRefInterval) return v.rawRefInterval[0];
  return v.refPos ?? 0;
}

function haplotypeIndexAtRefPos(refLen, refPos, variants) {
  let idx = refPos;
  const dels = variants
    .filter((v) => v.type === 'deletion')
    .sort((a, b) => a.rawRefInterval[0] - b.rawRefInterval[0]);
  const ins = variants
    .filter((v) => v.type === 'insertion')
    .sort((a, b) => (a.interbasePos ?? 0) - (b.interbasePos ?? 0));
  for (const d of dels) {
    const [s, e] = d.rawRefInterval;
    if (e <= refPos) idx -= e - s;
  }
  for (const insv of ins) {
    const p = insv.interbasePos ?? (insv.refPos ?? 0) + 1;
    if (p <= refPos) idx += insv.insertedSequence.length;
  }
  return idx;
}

/**
 * @returns {{ ok: boolean, expected: string, reconstructed: string, message?: string }}
 */
export function verifyAgainstAlignedQuery({
  reference,
  variants,
  alignedRef,
  alignedQuery,
  refStart = 0,
}) {
  const expected = normalizeSequence(alignedQuery).replace(/-/g, '');
  const haplotype = reconstructObservedSequence(reference, variants);
  const maps = buildCoordinateMaps(alignedRef, alignedQuery, refStart, 0);

  let projected = '';
  for (let col = 0; col < alignedQuery.length; col++) {
    const q = alignedQuery[col];
    if (q === '-') continue;
    const rp = maps.columnToRef(col);
    if (rp != null) {
      const hi = haplotypeIndexAtRefPos(reference.length, rp, variants);
      projected += haplotype[hi] ?? q.toUpperCase();
    } else {
      projected += q.toUpperCase();
    }
  }

  const ok =
    projected === expected ||
    (haplotype === expected &&
      expected.length === reference.length + sumNetIndel(variants));

  return {
    ok,
    expected,
    reconstructed: projected || haplotype,
    message: ok ? undefined : 'Reconstruction invariant failed for aligned query',
  };
}

function sumNetIndel(variants) {
  let d = 0;
  for (const v of variants) {
    if (v.type === 'insertion') d += v.insertedSequence?.length ?? 0;
    if (v.type === 'deletion') d -= v.size ?? v.rawRefInterval[1] - v.rawRefInterval[0];
  }
  return d;
}
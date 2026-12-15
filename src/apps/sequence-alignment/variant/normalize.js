/**
 * Simple indel normalization (left-align / equivalent placements in repeats).
 * GA4HA-inspired placement rules — not VRS-compliant.
 */

import { normalizeSequence } from '../engine/dna.js';

function expandInterval(reference, start, end, inserted = '') {
  return reference.slice(0, start) + inserted + reference.slice(end);
}

function verifyPlacement(reference, interval, altSequence) {
  const [start, end] = interval;
  const obs = expandInterval(reference, start, end, '');
  const delSize = end - start;
  const expected =
    reference.slice(0, start) + altSequence + reference.slice(end);
  if (altSequence.length === delSize) {
    return obs === expected;
  }
  return reference.slice(0, start) + altSequence + reference.slice(end) === expected;
}

function isRepeatUnit(ref, pos, unit) {
  if (!unit.length) return false;
  for (let i = pos; i + unit.length <= ref.length; i += unit.length) {
    if (ref.slice(i, i + unit.length) !== unit) return i === pos ? false : true;
    if (i === pos) continue;
  }
  return ref.slice(pos, pos + unit.length) === unit;
}

/**
 * Enumerate left-shift equivalent placements for tandem unit / homopolymer indels.
 */
function enumerateEquivalentPlacements(reference, start, end, altAllele, deleted) {
  const placements = [];
  const delSeq = deleted ?? reference.slice(start, end);
  const insSeq = altAllele ?? '';
  const observed =
    insSeq.length > 0
      ? reference.slice(0, start) + insSeq + reference.slice(start)
      : reference.slice(0, start) + reference.slice(end);

  const push = (s, e, allele) => {
    const recon =
      allele.length === 0
        ? reference.slice(0, s) + reference.slice(e)
        : reference.slice(0, s) + allele + reference.slice(e);
    if (recon !== observed) return;
    placements.push({
      refInterval: [s, e],
      normalizedAllele: allele,
    });
  };

  push(start, end, insSeq || delSeq);

  const unitLens = new Set([1, 2, 3, 4, 5, 6]);
  for (const ulen of unitLens) {
    const unit = reference.slice(start, start + ulen);
    if (unit.length < ulen) continue;
    if (delSeq.length && delSeq.length % ulen === 0 && delSeq === unit.repeat(delSeq.length / ulen)) {
      let pos = start;
      while (pos >= Math.max(0, start - ulen * 20)) {
        const e = pos + delSeq.length;
        if (e > reference.length) break;
        if (reference.slice(pos, e) === delSeq || insSeq === unit) {
          push(pos, e, insSeq || '');
        }
        pos -= ulen;
      }
    }
    if (insSeq.length && insSeq.length % ulen === 0) {
      const rep = insSeq.length / ulen;
      if (insSeq === unit.repeat(rep)) {
        let pos = start;
        while (pos >= Math.max(0, start - ulen * 20)) {
          push(pos, pos, insSeq);
          pos -= ulen;
        }
      }
    }
  }

  if (delSeq.length && /^(.)\1*$/.test(delSeq)) {
    const base = delSeq[0];
    let pos = start;
    while (pos > 0 && reference[pos - 1] === base) {
      push(pos - 1, pos - 1 + delSeq.length, '');
      pos--;
    }
  }
  if (insSeq.length && /^(.)\1*$/.test(insSeq)) {
    const base = insSeq[0];
    let pos = start;
    while (pos > 0 && reference[pos - 1] === base) {
      push(pos, pos, insSeq);
      pos--;
    }
  }

  const seen = new Set();
  const unique = [];
  for (const p of placements) {
    const key = `${p.refInterval[0]}:${p.refInterval[1]}:${p.normalizedAllele}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(p);
  }
  unique.sort(
    (a, b) => a.refInterval[0] - b.refInterval[0] || a.refInterval[1] - b.refInterval[1],
  );
  return unique;
}

/**
 * @param {{
 *   reference: string,
 *   refInterval: [number, number],
 *   altAllele?: string,
 *   deletedSequence?: string,
 *   insertedSequence?: string,
 * }} params
 */
export function normalizeIndel({
  reference,
  refInterval,
  altAllele,
  deletedSequence,
  insertedSequence,
}) {
  const ref = normalizeSequence(reference);
  const [start, end] = refInterval;
  const deleted = deletedSequence ?? ref.slice(start, end);
  const inserted = insertedSequence ?? altAllele ?? '';
  const observed =
    inserted.length > 0
      ? ref.slice(0, start) + inserted + ref.slice(start)
      : ref.slice(0, start) + ref.slice(end);

  const placements = enumerateEquivalentPlacements(ref, start, end, inserted, deleted);
  const canonical =
    placements.length > 0
      ? placements[0]
      : { refInterval: [start, end], normalizedAllele: inserted || deleted };

  for (const p of placements) {
    const recon =
      p.normalizedAllele.length === 0
        ? ref.slice(0, p.refInterval[0]) + ref.slice(p.refInterval[1])
        : ref.slice(0, p.refInterval[0]) +
          p.normalizedAllele +
          ref.slice(p.refInterval[1]);
    if (recon !== observed) {
      throw new Error('Equivalent placement failed reconstruction check');
    }
  }

  const minStart = placements.length
    ? Math.min(...placements.map((p) => p.refInterval[0]))
    : start;
  const maxEnd = placements.length
    ? Math.max(...placements.map((p) => p.refInterval[1]))
    : end;

  return {
    normalizedInterval: canonical.refInterval,
    equivalentPlacements: placements,
    ambiguityRange: [minStart, maxEnd],
    normalizedAllele:
      inserted.length > 0 ? canonical.normalizedAllele : canonical.normalizedAllele || deleted,
    observedAlternate: observed,
  };
}
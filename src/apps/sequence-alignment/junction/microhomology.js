/**
 * Junction microhomology — same-orientation direct homology at the break, compatible with the allele.
 * Does not infer repair pathway (e.g. MMEJ) and does not hunt arbitrary nearby motifs.
 */

import { normalizeSequence, reverseComplement } from '../engine/dna.js';

function suffixPrefixOverlap(left, right, maxLen) {
  const cap = Math.min(left.length, right.length, maxLen);
  for (let len = cap; len >= 1; len--) {
    const mh = left.slice(left.length - len);
    if (mh === right.slice(0, len)) {
      return { microhomologySequence: mh, length: len };
    }
  }
  return { microhomologySequence: '', length: 0 };
}

function flankSequences(reference, start, end, inserted, maxSearch) {
  const left = reference.slice(Math.max(0, start - maxSearch), start) + (inserted ?? '');
  const right = reference.slice(end, Math.min(reference.length, end + maxSearch));
  return { left, right };
}

function overlapForPlacement(reference, interval, inserted, maxSearch) {
  const [start, end] = interval;
  const { left, right } = flankSequences(reference, start, end, inserted, maxSearch);
  return { ...suffixPrefixOverlap(left, right, maxSearch), interval };
}

/**
 * @param {{
 *   reference: string,
 *   deletionInterval: [number, number],
 *   insertedBases?: string,
 *   equivalentPlacements?: { refInterval: [number, number], normalizedAllele?: string }[] | null,
 *   maxSearch?: number,
 * }} params
 */
export function analyzeMicrohomology({
  reference,
  deletionInterval,
  insertedBases = '',
  equivalentPlacements = null,
  maxSearch = 50,
}) {
  const ref = normalizeSequence(reference);
  const ins = normalizeSequence(insertedBases);
  const notes = [];

  const placements =
    equivalentPlacements && equivalentPlacements.length > 0
      ? equivalentPlacements.map((p) => ({
          refInterval: p.refInterval,
          inserted: ins || normalizeSequence(p.normalizedAllele ?? ''),
        }))
      : [{ refInterval: deletionInterval, inserted: ins }];

  if (placements.length === 0) {
    return {
      microhomologySequence: '',
      length: 0,
      status: 'unresolved',
      compatiblePlacements: [],
      notes: ['No placements to evaluate'],
    };
  }

  const results = placements.map((p) =>
    overlapForPlacement(ref, p.refInterval, p.inserted, maxSearch),
  );

  const lengths = new Set(results.map((r) => r.length));
  const compatiblePlacements = placements.filter((_, i) => results[i].length === Math.max(...results.map((r) => r.length)));

  const bestLen = Math.max(...results.map((r) => r.length));
  const best = results.find((r) => r.length === bestLen) ?? results[0];

  if (lengths.size > 1 && bestLen > 0) {
    notes.push('Equivalent placements yield different microhomology lengths');
  }

  /** @type {'exact'|'none'|'unresolved'} */
  let status;
  if (bestLen > 0) {
    status = lengths.size > 1 ? 'unresolved' : 'exact';
  } else if (lengths.size > 1) {
    status = 'unresolved';
  } else {
    status = 'none';
  }

  return {
    microhomologySequence: best.microhomologySequence,
    length: best.length,
    status,
    compatiblePlacements: compatiblePlacements.map((p) => ({
      refInterval: p.refInterval,
      inserted: p.inserted,
    })),
    notes,
  };
}

/**
 * @param {{
 *   reference: string,
 *   deletionInterval: [number, number],
 *   insertedBases?: string,
 *   observedJunctionSeq?: string,
 * }} params
 */
export function classifyJunctionSignatures({
  reference,
  deletionInterval,
  insertedBases = '',
  observedJunctionSeq = '',
}) {
  const ref = normalizeSequence(reference);
  const [start, end] = deletionInterval;
  const ins = normalizeSequence(insertedBases);
  const junctionWin = 30;

  const mh = analyzeMicrohomology({
    reference: ref,
    deletionInterval,
    insertedBases: ins,
    maxSearch: 50,
  });

  const leftCtx = ref.slice(Math.max(0, start - junctionWin), start) + ins;
  const rightCtx = ref.slice(end, Math.min(ref.length, end + junctionWin));
  const junctionRegion = leftCtx + rightCtx;

  const directRepeatAssociated = (() => {
    const maxUnit = 8;
    for (let len = maxUnit; len >= 2; len--) {
      const unit = ref.slice(start - len, start);
      if (unit.length < len || start - len < 0) continue;
      if (ref.slice(end, end + len) === unit) return true;
    }
    for (let len = 8; len >= 2; len--) {
      for (let i = Math.max(0, start - junctionWin); i + len <= junctionRegion.length; i++) {
        const unit = junctionRegion.slice(i, i + len);
        const j = junctionRegion.indexOf(unit, i + len);
        if (j !== -1 && j - (i + len) <= 12) return true;
      }
    }
    return false;
  })();

  const invertedRepeatAssociated = (() => {
    for (let len = 8; len >= 3; len--) {
      for (let i = 0; i + len <= leftCtx.length; i++) {
        const arm = leftCtx.slice(i, i + len);
        const rc = reverseComplement(arm);
        if (rightCtx.includes(rc)) return true;
      }
    }
    return false;
  })();

  const insertionPresent = ins.length > 0;
  const microhomologyCompatible = mh.length > 0 && mh.status === 'exact';

  const flags = {
    microhomology_compatible: microhomologyCompatible,
    direct_repeat_associated: directRepeatAssociated,
    inverted_repeat_associated: invertedRepeatAssociated,
    insertion_present: insertionPresent,
    no_signature:
      !microhomologyCompatible &&
      !directRepeatAssociated &&
      !invertedRepeatAssociated &&
      !insertionPresent,
    unresolved: mh.status === 'unresolved' || (observedJunctionSeq && mh.status === 'unresolved'),
  };

  if (observedJunctionSeq && mh.status === 'none' && insertionPresent) {
    flags.unresolved = false;
  }

  return flags;
}
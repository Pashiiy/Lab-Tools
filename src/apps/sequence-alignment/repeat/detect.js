/**
 * Direct / inverted repeats, homopolymers, and simple low-complexity spans.
 */

import { normalizeSequence, reverseComplement, isExactBaseMatch } from '../engine/dna.js';

/**
 * @param {string} seq
 * @param {string} armA
 * @param {string} armB
 * @param {number} maxMismatches
 */
function countMismatches(seq, armA, armB, maxMismatches) {
  if (armA.length !== armB.length) return maxMismatches + 1;
  let mm = 0;
  for (let i = 0; i < armA.length; i++) {
    if (!isExactBaseMatch(armA[i], armB[i])) {
      mm++;
      if (mm > maxMismatches) return mm;
    }
  }
  return mm;
}

/**
 * @param {string} sequence
 * @param {{ minLength?: number, maxLength?: number, maxSpacer?: number, maxMismatches?: number }} [opts]
 */
export function findDirectRepeats(
  sequence,
  { minLength = 4, maxLength = 20, maxSpacer = 50, maxMismatches = 0 } = {},
) {
  const seq = normalizeSequence(sequence);
  const hits = [];

  for (let len = maxLength; len >= minLength; len--) {
    for (let i = 0; i + len <= seq.length; i++) {
      const unit = seq.slice(i, i + len);
      for (let j = i + len; j + len <= seq.length && j - (i + len) <= maxSpacer; j++) {
        const other = seq.slice(j, j + len);
        const mm = countMismatches(seq, unit, other, maxMismatches);
        if (mm <= maxMismatches) {
          hits.push({
            unit,
            leftStart: i,
            rightStart: j,
            length: len,
            spacer: j - (i + len),
            mismatches: mm,
          });
        }
      }
    }
  }

  hits.sort(
    (a, b) =>
      b.length - a.length ||
      a.leftStart - b.leftStart ||
      a.rightStart - b.rightStart,
  );
  return hits;
}

/**
 * @param {string} sequence
 * @param {{
 *   minArmLength?: number,
 *   maxArmLength?: number,
 *   minSpacer?: number,
 *   maxSpacer?: number,
 *   maxMismatches?: number,
 * }} [opts]
 */
export function findInvertedRepeats(
  sequence,
  {
    minArmLength = 3,
    maxArmLength = 20,
    minSpacer = 0,
    maxSpacer = 50,
    maxMismatches = 0,
  } = {},
) {
  const seq = normalizeSequence(sequence);
  const hits = [];

  for (let armLen = maxArmLength; armLen >= minArmLength; armLen--) {
    for (let i = 0; i + armLen <= seq.length; i++) {
      const leftArm = seq.slice(i, i + armLen);
      const leftRc = reverseComplement(leftArm);
      for (
        let spacer = minSpacer;
        spacer <= maxSpacer && i + armLen + spacer + armLen <= seq.length;
        spacer++
      ) {
        const rightStart = i + armLen + spacer;
        const rightArm = seq.slice(rightStart, rightStart + armLen);
        const mm = countMismatches(seq, leftRc, rightArm, maxMismatches);
        if (mm <= maxMismatches) {
          hits.push({
            leftArm,
            rightArm,
            leftStart: i,
            rightStart,
            stemLength: armLen,
            spacer,
            mismatches: mm,
          });
        }
      }
    }
  }

  hits.sort(
    (a, b) =>
      b.stemLength - a.stemLength ||
      a.leftStart - b.leftStart ||
      a.spacer - b.spacer,
  );
  return hits;
}

/**
 * @param {string} sequence
 * @param {{ minLength?: number, bases?: string }} [opts]
 */
export function findHomopolymers(sequence, { minLength = 4, bases = 'ACGT' } = {}) {
  const seq = normalizeSequence(sequence);
  const allowed = new Set(bases.toUpperCase());
  const runs = [];
  let i = 0;
  while (i < seq.length) {
    const b = seq[i];
    if (!allowed.has(b)) {
      i++;
      continue;
    }
    let j = i + 1;
    while (j < seq.length && seq[j] === b) j++;
    const len = j - i;
    if (len >= minLength) {
      runs.push({ base: b, start: i, length: len });
    }
    i = j;
  }
  return runs;
}

/**
 * Low-complexity by sliding-window dinucleotide entropy.
 *
 * @param {string} sequence
 * @param {{ minLength?: number, window?: number, maxEntropy?: number }} [opts]
 */
export function findLowComplexity(sequence, { minLength = 10, window = 20, maxEntropy = 1.5 } = {}) {
  const seq = normalizeSequence(sequence);
  const regions = [];
  if (seq.length < window) return regions;

  let runStart = null;
  for (let i = 0; i + window <= seq.length; i++) {
    const w = seq.slice(i, i + window);
    if (!/^[ACGT]+$/.test(w)) {
      runStart = null;
      continue;
    }
    const counts = new Array(4).fill(0);
    for (let k = 0; k < w.length - 1; k++) {
      const di = w[k] + w[k + 1];
      const idx = ['AA', 'AC', 'AG', 'AT'].indexOf(di);
      if (idx >= 0) counts[0]++;
      else counts[1 % 4]++;
    }
    const total = w.length - 1;
    const unique = new Set();
    for (let k = 0; k < w.length - 1; k++) unique.add(w[k] + w[k + 1]);
    const maxFrac = Math.max(
      ...'ACGT'.split('').map((b) => [...w].filter((x) => x === b).length / w.length),
    );
    const low = maxFrac >= 0.85 || unique.size <= 2;

    if (low) {
      if (runStart == null) runStart = i;
    } else if (runStart != null) {
      const len = i + window - runStart;
      if (len >= minLength) regions.push({ start: runStart, length: len, window, maxEntropy });
      runStart = null;
    }
  }
  if (runStart != null) {
    const len = seq.length - runStart;
    if (len >= minLength) regions.push({ start: runStart, length: len, window, maxEntropy });
  }
  return regions;
}

function structureInSequence(seq, structure) {
  if (structure.leftArm && structure.rightArm != null) {
    const { leftStart, rightStart, stemLength, spacer } = structure;
    const left = seq.slice(leftStart, leftStart + stemLength);
    const right = seq.slice(rightStart, rightStart + stemLength);
    if (left !== structure.leftArm || right !== structure.rightArm) return false;
    const gap = rightStart - (leftStart + stemLength);
    return gap === spacer;
  }
  if (structure.unit) {
    const u = structure.unit;
    return (
      seq.slice(structure.leftStart, structure.leftStart + u.length) === u &&
      seq.slice(structure.rightStart, structure.rightStart + u.length) === u
    );
  }
  if (structure.base) {
    const run = seq.slice(structure.start, structure.start + structure.length);
    return run === structure.base.repeat(structure.length);
  }
  return false;
}

/**
 * @param {{
 *   reference: string,
 *   rearrangedSeq: string,
 *   structure: object,
 * }} params
 */
export function classifyStructurePresence({ reference, rearrangedSeq, structure }) {
  const ref = normalizeSequence(reference);
  const alt = normalizeSequence(rearrangedSeq);
  const inRef = structureInSequence(ref, structure);
  const inAlt = structureInSequence(alt, structure);

  if (alt === ref && inRef) return 'present_in_reference';
  if (inRef && inAlt) return 'retained';
  if (inRef && !inAlt) return 'disrupted';
  if (!inRef && inAlt) return 'created';
  return 'disrupted';
}
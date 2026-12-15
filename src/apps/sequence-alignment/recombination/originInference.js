/**
 * Parental-origin segmentation over informative markers (Viterbi DP).
 *
 * FASTA mode (no Phred): log-emissions are derived from the pairwise GENERAL scores
 * (match +2, mismatch −3) via Boltzmann weights w(s)=exp(s), then normalized per
 * observation among {matches expected allele, matches other parental allele, conflict/other}.
 * No fabricated quality values are invented.
 *
 * Phred mode: e = 10^(-Q/10); P(obs|expected base) = 1−e; P(obs|other unambiguous base) = e/3.
 *
 * mappingAmbiguous observations emit nothing (soft skip); DP still advances along the marker axis.
 */

import { GENERAL } from '../constants/scoring.js';
import { isAcgt } from './markers.js';

const STATE_A = 0;
const STATE_B = 1;
const log10 = Math.log10 ?? ((x) => Math.log(x) / Math.LN10);

/**
 * @param {string} observed
 * @param {string} alleleA
 * @param {string} alleleB
 * @param {'A'|'B'} parentState
 * @param {number|null} quality
 * @param {'phred'|'fasta'} mode
 * @param {{ match: number, mismatch: number }} scores
 * @returns {number|null} log10 emission probability, or null to skip
 */
function emissionLogProb(observed, alleleA, alleleB, parentState, quality, mode, scores) {
  if (observed == null || observed === '') return null;
  const obs = String(observed).toUpperCase();
  const expected = parentState === 'A' ? alleleA : alleleB;
  const other = parentState === 'A' ? alleleB : alleleA;

  if (mode === 'phred' && quality != null && Number.isFinite(quality)) {
    const e = Math.pow(10, -quality / 10);
    const matchP = Math.max(1e-12, 1 - e);
    const misP = Math.max(1e-12, e / 3);
    if (expected === '-' || obs === '-') {
      if (obs === expected) return log10(matchP);
      return log10(misP);
    }
    if (!isAcgt(obs)) return null;
    if (obs === expected) return log10(matchP);
    if (isAcgt(other) && obs === other) return log10(misP);
    return log10(misP);
  }

  const { match, mismatch } = scores;
  const wMatch = Math.exp(match);
  const wMis = Math.exp(mismatch);
  const denomTriplet = wMatch + 2 * wMis;

  if (expected === '-' || obs === '-') {
    const denom = wMatch + wMis;
    if (obs === expected) return log10(wMatch / denom);
    return log10(wMis / denom);
  }
  if (!isAcgt(obs)) return null;
  if (obs === expected) return log10(wMatch / denomTriplet);
  if (isAcgt(other) && obs === other) return log10(wMis / denomTriplet);
  return log10(wMis / denomTriplet);
}

/**
 * @param {{
 *   markers: Array<{
 *     id: string, sharedCol: number, alleleA: string, alleleB: string, excluded?: boolean
 *   }>,
 *   observations: Array<{
 *     markerId: string,
 *     observedBase: string,
 *     quality?: number|null,
 *     mappingAmbiguous?: boolean
 *   }>,
 *   switchPenalty?: number,
 *   mode?: 'phred'|'fasta',
 *   scores?: { match: number, mismatch: number }
 * }} params
 */
export function inferParentalOrigin({
  markers,
  observations,
  switchPenalty = 8,
  mode = 'fasta',
  scores = GENERAL,
}) {
  const warnings = [];
  const disclaimer =
    'Parental-origin inference from sequence markers. Does not detect paranemic crossover topology.';

  const activeMarkers = markers.filter((m) => !m.excluded);
  if (activeMarkers.length === 0) {
    return emptyResult('insufficient', warnings, mode, disclaimer, 'No informative markers.');
  }

  const obsById = new Map();
  for (const ob of observations ?? []) {
    obsById.set(ob.markerId, ob);
  }

  const switchCost = switchPenalty;
  const n = activeMarkers.length;

  /** @type {Array<{ a: number|null, b: number|null }>} */
  const emissions = [];
  let informativeObsCount = 0;

  for (let i = 0; i < n; i++) {
    const m = activeMarkers[i];
    const ob = obsById.get(m.id);
    let logA = null;
    let logB = null;
    if (ob && !ob.mappingAmbiguous) {
      logA = emissionLogProb(ob.observedBase, m.alleleA, m.alleleB, 'A', ob.quality ?? null, mode, scores);
      logB = emissionLogProb(ob.observedBase, m.alleleA, m.alleleB, 'B', ob.quality ?? null, mode, scores);
      if (logA != null || logB != null) informativeObsCount++;
    }
    emissions.push({ a: logA, b: logB });
  }

  if (informativeObsCount === 0) {
    return emptyResult('insufficient', warnings, mode, disclaimer, 'No usable marker observations.');
  }

  const negInf = -Infinity;
  const v = [
    [negInf, negInf],
    [negInf, negInf],
  ];
  const back = [];

  const first = emissions[0];
  v[0][STATE_A] = first.a ?? 0;
  v[0][STATE_B] = first.b ?? 0;

  for (let i = 1; i < n; i++) {
    const emit = emissions[i];
    const next = [negInf, negInf];
    const stepBack = [{ from: STATE_A, stay: false }, { from: STATE_B, stay: false }];
    for (const s of [STATE_A, STATE_B]) {
      const e = s === STATE_A ? emit.a ?? 0 : emit.b ?? 0;
      const stayScore = v[i - 1][s] + e;
      const switchFrom = 1 - s;
      const swScore = v[i - 1][switchFrom] + e - switchCost;
      if (stayScore >= swScore) {
        next[s] = stayScore;
        stepBack[s] = { from: s, stay: true };
      } else {
        next[s] = swScore;
        stepBack[s] = { from: switchFrom, stay: false };
      }
    }
    back.push(stepBack);
    v[i] = next;
  }

  let endState = v[n - 1][STATE_A] >= v[n - 1][STATE_B] ? STATE_A : STATE_B;
  /** @type {number[]} */
  const path = new Array(n);
  path[n - 1] = endState;
  for (let i = n - 2; i >= 0; i--) {
    const b = back[i][path[i + 1]];
    path[i] = b.from;
  }

  /** @type {Array<{ parent: 'A'|'B', startMarkerIndex: number, endMarkerIndex: number, markerIds: string[] }>} */
  const segments = [];
  let segStart = 0;
  for (let i = 1; i <= n; i++) {
    const boundary = i === n || path[i] !== path[i - 1];
    if (boundary) {
      const parent = path[i - 1] === STATE_A ? 'A' : 'B';
      const ids = activeMarkers.slice(segStart, i).map((m) => m.id);
      segments.push({
        parent,
        startMarkerIndex: segStart,
        endMarkerIndex: i - 1,
        markerIds: ids,
      });
      segStart = i;
    }
  }

  const switchCount = Math.max(0, segments.length - 1);

  const transitions = [];
  for (let t = 0; t < segments.length - 1; t++) {
    const up = segments[t];
    const down = segments[t + 1];
    const upEndIdx = up.endMarkerIndex;
    const downStartIdx = down.startMarkerIndex;
    const afterM = activeMarkers[upEndIdx];
    const beforeM = activeMarkers[downStartIdx];

    const upSupport = countSupportingMarkers(activeMarkers, obsById, up.startMarkerIndex, upEndIdx, up.parent);
    const downSupport = countSupportingMarkers(
      activeMarkers,
      obsById,
      downStartIdx,
      down.endMarkerIndex,
      down.parent,
    );

    transitions.push({
      afterMarkerId: afterM.id,
      beforeMarkerId: beforeM.id,
      uncertainty: {
        minSharedCol: afterM.sharedCol,
        maxSharedCol: beforeM.sharedCol,
        lastUpstreamMarkerId: afterM.id,
        firstDownstreamMarkerId: beforeM.id,
      },
      supportingMarkersUpstream: upSupport,
      supportingMarkersDownstream: downSupport,
      weak: upSupport < 2 || downSupport < 2,
    });
  }

  if (transitions.some((tr) => tr.weak)) {
    warnings.push('One or more switch intervals are supported by only one flanking marker.');
  }

  let classification = classifyFromSegments(segments, switchCount, informativeObsCount, activeMarkers.length);
  if (classification === 'single_switch' && transitions.length === 1 && transitions[0].weak) {
    warnings.push('Single-switch call is weak; treat interval as uncertain.');
  }

  return {
    segments,
    transitions,
    classification,
    switchCount,
    warnings,
    method: mode === 'phred' ? 'dp-phred' : 'dp-fasta',
    disclaimer,
    /** internal DP path for tests / paint */
    _markerPath: path,
    _activeMarkers: activeMarkers,
  };
}

function countSupportingMarkers(markers, obsById, start, end, parent) {
  let n = 0;
  for (let i = start; i <= end; i++) {
    const m = markers[i];
    const ob = obsById.get(m.id);
    if (!ob || ob.mappingAmbiguous) continue;
    const allele = parent === 'A' ? m.alleleA : m.alleleB;
    if (ob.observedBase && ob.observedBase.toUpperCase() === allele) n++;
  }
  return n;
}

function classifyFromSegments(segments, switchCount, informativeObsCount, markerCount) {
  if (markerCount < 2 || informativeObsCount < 1) return 'insufficient';
  if (switchCount === 0) {
    const only = segments[0]?.parent;
    if (only === 'A') return 'parent_A_like';
    if (only === 'B') return 'parent_B_like';
    return 'ambiguous';
  }
  if (switchCount === 1) return 'single_switch';
  if (switchCount === 2 && segments.length === 3) {
    const pat = segments.map((s) => s.parent).join('-');
    if (pat === 'A-B-A' || pat === 'B-A-B') return 'conversion_compatible';
  }
  if (switchCount >= 2) return 'multiple_switches';
  return 'ambiguous';
}

function emptyResult(classification, warnings, mode, disclaimer, msg) {
  warnings.push(msg);
  return {
    segments: [],
    transitions: [],
    classification,
    switchCount: 0,
    warnings,
    method: mode === 'phred' ? 'dp-phred' : 'dp-fasta',
    disclaimer,
    _markerPath: [],
    _activeMarkers: [],
  };
}
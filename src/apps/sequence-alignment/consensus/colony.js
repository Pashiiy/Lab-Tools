/**
 * Colony-level read grouping and consensus reconciliation (no majority auto-pick).
 */

import { normalizeSequence } from '../engine/dna.js';

const IUPAC_MERGE = {
  A: ['A'],
  C: ['C'],
  G: ['G'],
  T: ['T'],
  R: ['A', 'G'],
  Y: ['C', 'T'],
  M: ['A', 'C'],
  K: ['G', 'T'],
  S: ['G', 'C'],
  W: ['A', 'T'],
  H: ['A', 'C', 'T'],
  B: ['C', 'G', 'T'],
  V: ['A', 'C', 'G'],
  D: ['A', 'G', 'T'],
  N: ['A', 'C', 'G', 'T'],
};

const CODE_TO_IUPAC = {
  A: 'A',
  C: 'C',
  G: 'G',
  T: 'T',
  AC: 'M',
  AG: 'R',
  AT: 'W',
  CG: 'S',
  GT: 'K',
  ACT: 'H',
  AGT: 'D',
  CGT: 'B',
  ACG: 'V',
  ACGT: 'N',
};

/**
 * @param {{ colonyId?: string, group?: string, id: string }[]} samples
 */
export function groupSamplesByColony(samples) {
  const groups = new Map();
  for (const s of samples ?? []) {
    const key = s.colonyId?.trim() || s.group?.trim() || '(ungrouped)';
    if (!groups.has(key)) {
      groups.set(key, { colonyId: key, memberSampleIds: [], members: [] });
    }
    const g = groups.get(key);
    g.memberSampleIds.push(s.id);
    g.members.push(s);
  }
  return [...groups.values()];
}

function deletionSignature(variants, sampleId) {
  return (variants ?? [])
    .filter((v) => v.type === 'deletion' && v.sampleId === sampleId && v.rawRefInterval)
    .map((v) => `${v.rawRefInterval[0]}:${v.rawRefInterval[1]}:${v.size ?? 0}`)
    .sort()
    .join('|');
}

/**
 * @param {{
 *   colonyId: string,
 *   alignments?: { sampleId: string }[],
 *   variants?: Record<string, unknown>[],
 * }} params
 */
export function reconcileColonyReads({ colonyId, alignments, variants }) {
  const memberSampleIds = [...new Set((alignments ?? []).map((a) => a.sampleId))];
  const colonyVariants = (variants ?? []).filter((v) => memberSampleIds.includes(v.sampleId));

  if (memberSampleIds.length === 0) {
    return {
      colonyId,
      consensusStatus: 'insufficient',
      notes: ['No alignments for colony.'],
      memberSampleIds: [],
    };
  }

  if (memberSampleIds.length === 1) {
    return {
      colonyId,
      consensusStatus: 'ok',
      notes: ['Single read in colony.'],
      memberSampleIds,
    };
  }

  const sigs = memberSampleIds.map((id) => deletionSignature(colonyVariants, id));
  const unique = new Set(sigs.filter((s) => s.length > 0));
  const emptyCount = sigs.filter((s) => s.length === 0).length;

  if (unique.size > 1) {
    return {
      colonyId,
      consensusStatus: 'discordant',
      notes: ['Conflicting deletion intervals across colony reads; not auto-resolved.'],
      memberSampleIds,
      deletionSignatures: sigs,
    };
  }

  if (unique.size === 0 && emptyCount < memberSampleIds.length) {
    return {
      colonyId,
      consensusStatus: 'ok',
      notes: ['No shared deletion calls; reads agree on absence.'],
      memberSampleIds,
    };
  }

  if (unique.size === 1) {
    return {
      colonyId,
      consensusStatus: 'ok',
      notes: ['Matching deletion signature across reads.'],
      memberSampleIds,
    };
  }

  return {
    colonyId,
    consensusStatus: 'ok',
    notes: ['Colony reads reconciled.'],
    memberSampleIds,
  };
}

/**
 * IUPAC consensus; disagreements → ambiguity code, never reference fill.
 * @param {string[]} sequences
 * @returns {string}
 */
export function buildAmbiguousConsensus(sequences) {
  const norm = (sequences ?? []).map((s) => normalizeSequence(s)).filter((s) => s.length > 0);
  if (norm.length === 0) return '';
  const L = Math.max(...norm.map((s) => s.length));
  let out = '';
  for (let i = 0; i < L; i++) {
    const chars = new Set();
    for (const seq of norm) {
    const ch = seq[i];
    if (ch == null || ch === '-' || ch === '.') continue;
      const upper = ch.toUpperCase();
      if (IUPAC_MERGE[upper]) {
        for (const b of IUPAC_MERGE[upper]) chars.add(b);
      } else if (upper === 'N') {
        chars.add('N');
      }
    }
    if (chars.size === 0) {
      out += '-';
    } else if (chars.has('N') && chars.size > 1) {
      out += 'N';
    } else {
      const sorted = [...chars].filter((c) => c !== 'N').sort().join('');
      out += CODE_TO_IUPAC[sorted] ?? 'N';
    }
  }
  return out;
}
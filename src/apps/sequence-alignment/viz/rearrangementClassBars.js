/**
 * Rearrangement / junction class counts from normalized deletion signatures.
 */

import { normalizeIndel } from '../variant/normalize.js';
import { classifyJunctionSignatures } from '../junction/microhomology.js';

const CLASS_ORDER = [
  'microhomology_compatible',
  'direct_repeat_associated',
  'inverted_repeat_associated',
  'insertion_present',
  'no_signature',
  'unresolved',
];

const CLASS_LABELS = {
  microhomology_compatible: 'Microhomology at junction',
  direct_repeat_associated: 'Direct repeat at break',
  inverted_repeat_associated: 'Inverted repeat at break',
  insertion_present: 'Insertion at junction',
  no_signature: 'No junction signature',
  unresolved: 'Unresolved junction',
};

/**
 * Assign one primary class per deletion (first matching flag in priority order).
 *
 * @param {{
 *   reference: string,
 *   variants: Record<string, unknown>[],
 * }} params
 */
export function buildRearrangementClassBars({ reference, variants }) {
  const ref = reference ?? '';
  const counts = Object.fromEntries(CLASS_ORDER.map((k) => [k, 0]));

  if (!ref.length) {
    return { bars: [], total: 0, countingUnit: 'deletion events' };
  }

  const dels = (variants ?? []).filter((v) => v.type === 'deletion' && v.rawRefInterval);
  for (const v of dels) {
    const [start, end] = v.rawRefInterval;
    const deleted = v.deletedSequence ?? ref.slice(start, end);
    let inserted = v.insertedSequence ?? v.insertedBases ?? '';
    if (!inserted) {
      try {
        const norm = normalizeIndel({
          reference: ref,
          refInterval: [start, end],
          deletedSequence: deleted,
        });
        const ins = norm?.normalizedAllele ?? '';
        inserted = ins && ins !== deleted ? ins : '';
      } catch {
        inserted = '';
      }
    }

    const flags = classifyJunctionSignatures({
      reference: ref,
      deletionInterval: [start, end],
      insertedBases: typeof inserted === 'string' ? inserted : '',
    });

    let chosen = 'no_signature';
    if (flags.unresolved) chosen = 'unresolved';
    else if (flags.microhomology_compatible) chosen = 'microhomology_compatible';
    else if (flags.direct_repeat_associated) chosen = 'direct_repeat_associated';
    else if (flags.inverted_repeat_associated) chosen = 'inverted_repeat_associated';
    else if (flags.insertion_present) chosen = 'insertion_present';
    else if (flags.no_signature) chosen = 'no_signature';

    counts[chosen] = (counts[chosen] ?? 0) + 1;
  }

  const bars = CLASS_ORDER.filter((k) => counts[k] > 0).map((key) => ({
    key,
    label: CLASS_LABELS[key] ?? key,
    count: counts[key],
  }));

  return {
    bars,
    total: dels.length,
    countingUnit: 'deletion events',
  };
}
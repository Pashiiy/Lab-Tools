/**
 * Per-base deletion frequency across evaluable samples.
 */

function isEvaluable(mask, x) {
  if (mask == null) return false;
  if (typeof mask === 'boolean') return mask;
  if (Array.isArray(mask)) return Boolean(mask[x]);
  if (typeof mask.test === 'function') return mask.test(x);
  return Boolean(mask[x]);
}

function isDeleted(mask, x) {
  if (mask == null) return false;
  if (typeof mask === 'boolean') return mask;
  if (Array.isArray(mask)) return Boolean(mask[x]);
  if (typeof mask.test === 'function') return mask.test(x);
  return Boolean(mask[x]);
}

/**
 * frequency[x] = D(x) / E(x); E(x) === 0 → null (missing).
 *
 * @param {{
 *   samples: { evaluableMask: boolean[] | { test(n: number): boolean }, deletedMask: boolean[] | { test(n: number): boolean } }[],
 *   refLength: number,
 * }} params
 */
export function perBaseDeletionFrequency({ samples, refLength }) {
  const deletedCount = new Array(refLength).fill(0);
  const evaluableCount = new Array(refLength).fill(0);

  for (const sample of samples) {
    for (let x = 0; x < refLength; x++) {
      if (isEvaluable(sample.evaluableMask, x)) {
        evaluableCount[x]++;
        if (isDeleted(sample.deletedMask, x)) {
          deletedCount[x]++;
        }
      }
    }
  }

  const frequency = deletedCount.map((d, x) => {
    const e = evaluableCount[x];
    return e === 0 ? null : d / e;
  });

  return { frequency, deletedCount, evaluableCount };
}
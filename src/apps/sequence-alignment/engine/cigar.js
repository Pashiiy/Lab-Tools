/**
 * CIGAR helpers (SAM-style vs reference: D = deletion from ref, I = insertion to ref).
 */

/**
 * Parse a compact CIGAR string into op objects.
 * @param {string} cigar e.g. "10M2D5M" or "3M2I4M"
 * @returns {{ len: number, op: string }[]}
 */
export function parseCigar(cigar) {
  if (!cigar || typeof cigar !== 'string') return [];
  const ops = [];
  const re = /(\d+)([=XMDINSHP])/gi;
  let m;
  while ((m = re.exec(cigar)) !== null) {
    ops.push({ len: parseInt(m[1], 10), op: m[2].toUpperCase() });
  }
  return ops;
}

/**
 * Build CIGAR from gapped alignment strings (reference row).
 * Merges consecutive match/mismatch columns as M.
 * @param {string} alignedRef
 * @param {string} alignedQuery
 */
export function buildCigarFromAligned(alignedRef, alignedQuery) {
  if (!alignedRef || alignedRef.length !== alignedQuery.length) {
    throw new Error('Aligned reference and query must have equal length');
  }
  const parts = [];
  let i = 0;
  const len = alignedRef.length;

  while (i < len) {
    const r = alignedRef[i];
    const q = alignedQuery[i];

    if (r !== '-' && q !== '-') {
      let m = 0;
      while (
        i < len &&
        alignedRef[i] !== '-' &&
        alignedQuery[i] !== '-'
      ) {
        m++;
        i++;
      }
      if (m > 0) parts.push(`${m}M`);
    } else if (r === '-' && q !== '-') {
      let ins = 0;
      while (i < len && alignedRef[i] === '-' && alignedQuery[i] !== '-') {
        ins++;
        i++;
      }
      parts.push(`${ins}I`);
    } else if (r !== '-' && q === '-') {
      let del = 0;
      while (i < len && alignedRef[i] !== '-' && alignedQuery[i] === '-') {
        del++;
        i++;
      }
      parts.push(`${del}D`);
    } else {
      i++;
    }
  }

  return parts.join('');
}

/**
 * Apply CIGAR to an ungapped reference (optional helper).
 * @param {string} ref
 * @param {string} cigar
 * @returns {{ refWithGaps: string, consumedRef: number }}
 */
export function applyCigar(ref, cigar) {
  const ops = parseCigar(cigar);
  let refWithGaps = '';
  let pos = 0;
  for (const { len, op } of ops) {
    switch (op) {
      case 'M':
      case '=':
      case 'X':
        refWithGaps += ref.slice(pos, pos + len);
        pos += len;
        break;
      case 'D':
        refWithGaps += '-'.repeat(len);
        pos += len;
        break;
      case 'I':
        refWithGaps += '-'.repeat(len);
        break;
      default:
        throw new Error(`Unsupported CIGAR op: ${op}`);
    }
  }
  return { refWithGaps, consumedRef: pos };
}
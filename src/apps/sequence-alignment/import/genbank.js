/**
 * Minimal GenBank flat-file parser (common FEATURES only).
 * Internal coordinates: zero-based half-open [start, end).
 * GenBank FEATURES locations are 1-based inclusive in the file.
 */

import { normalizeSequence } from '../engine/dna.js';

/**
 * Convert GenBank 1-based inclusive pair to 0-based half-open.
 * @param {number} start1
 * @param {number} end1
 * @param {boolean} onComplement strand of feature
 */
export function genbankIntervalToInternal(start1, end1, onComplement = false) {
  const start = Math.min(start1, end1) - 1;
  const end = Math.max(start1, end1);
  return {
    start,
    end,
    strand: onComplement ? -1 : 1,
  };
}

/**
 * @param {string} loc e.g. "341..400", "complement(123..456)", "join(1..5,10..20)"
 * @returns {{ intervals: { start: number, end: number }[], strand: 1|-1, warnings: string[] }}
 */
function parseLocation(loc) {
  const warnings = [];
  let s = loc.trim();
  let strand = 1;

  const compMatch = s.match(/^complement\((.+)\)$/i);
  if (compMatch) {
    strand = -1;
    s = compMatch[1].trim();
  }

  if (/join\(/i.test(s)) {
    warnings.push(`join() location parsed as simple spans where possible: ${loc}`);
    const inner = s.replace(/^join\(/i, '').replace(/\)$/, '');
    const parts = inner.split(',').map((p) => p.trim());
    const intervals = [];
    for (const part of parts) {
      const m = part.match(/^(\d+)\.\.(\d+)$/);
      if (m) {
        intervals.push(genbankIntervalToInternal(Number(m[1]), Number(m[2]), false));
      } else {
        warnings.push(`Unsupported join segment: ${part}`);
      }
    }
    return { intervals, strand, warnings };
  }

  const m = s.match(/^(\d+)\.\.(\d+)$/);
  if (m) {
    const iv = genbankIntervalToInternal(Number(m[1]), Number(m[2]), strand === -1);
    return { intervals: [iv], strand, warnings };
  }

  const single = s.match(/^<?(\d+)>?$/);
  if (single) {
    const n = Number(single[1]);
    const iv = genbankIntervalToInternal(n, n, strand === -1);
    return { intervals: [iv], strand, warnings };
  }

  warnings.push(`Could not parse location: ${loc}`);
  return { intervals: [], strand, warnings };
}

/**
 * @param {string} text GenBank record
 */
export function parseGenbank(text) {
  const warnings = [];
  const str = String(text);
  const lines = str.split(/\r?\n/);

  let locus = '';
  let topology = 'linear';
  let sequence = '';
  let inOrigin = false;
  const features = [];

  let currentFeature = null;

  for (const line of lines) {
    if (line.startsWith('LOCUS')) {
      const m = line.match(/^LOCUS\s+(\S+)/);
      if (m) locus = m[1];
      if (/\bcircular\b/i.test(line)) topology = 'circular';
    } else if (line.trim() === 'ORIGIN') {
      inOrigin = true;
    } else if (inOrigin) {
      if (line.startsWith('//')) break;
      sequence += line.replace(/[^a-zA-Z]/g, '');
    } else if (line.trim() === 'FEATURES') {
      // next lines are features
    } else if (/^\s{5}\S+\s+\d/.test(line) && line.includes('..')) {
      // feature key line with location
      if (currentFeature) features.push(currentFeature);
      const m = line.match(/^\s+(\S+)\s+(\S.*)$/);
      if (m) {
        const [, type, locPart] = m;
        const loc = parseLocation(locPart.replace(/\s+/g, ''));
        warnings.push(...loc.warnings);
        const span = loc.intervals[0] ?? { start: 0, end: 0 };
        currentFeature = {
          type,
          name: null,
          label: null,
          start: span.start,
          end: span.end,
          strand: loc.strand,
          qualifiers: {},
          intervals: loc.intervals,
        };
      }
    } else if (currentFeature && /^\s+\/(\w+)="?([^"]+)"?/.test(line)) {
      const m = line.match(/^\s+\/(\w+)="?([^"]*)"?/);
      if (m) {
        const [, key, val] = m;
        currentFeature.qualifiers[key] = val;
        if (key === 'gene') currentFeature.name = val;
        if (key === 'label') currentFeature.label = val;
        if (key === 'product' && !currentFeature.label) currentFeature.label = val;
      }
    }
  }
  if (currentFeature) features.push(currentFeature);

  return {
    locus,
    topology,
    sequence: normalizeSequence(sequence),
    length: normalizeSequence(sequence).length,
    features,
    warnings,
  };
}
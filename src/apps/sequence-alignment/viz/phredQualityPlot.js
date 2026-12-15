/**
 * Per-read Phred Q vs 1-based position from sample.qualities (AB1 / imported).
 */

/**
 * @param {{
 *   id?: string,
 *   displayName?: string,
 *   qualities?: number[]|null,
 *   trimInterval?: { start: number, end: number },
 * }|null} sample
 */
export function buildPhredQualitySeries(sample) {
  const quals = sample?.qualities;
  if (!sample || !quals?.length) {
    return {
      sampleId: sample?.id ?? null,
      displayName: sample?.displayName ?? sample?.id ?? '—',
      hasData: false,
      points: [],
      trimInterval: null,
    };
  }

  const trim = sample.trimInterval ?? { start: 0, end: quals.length };
  const points = quals.map((quality, i) => ({
    position: i + 1,
    quality,
    inTrim: i >= trim.start && i < trim.end,
  }));

  return {
    sampleId: sample.id,
    displayName: sample.displayName ?? sample.id,
    hasData: true,
    points,
    trimInterval: { ...trim },
  };
}

/**
 * @param {{ id: string, displayName?: string, rawSequence?: string, trimmedSequence?: string, qualities?: number[]|null, trimInterval?: { start: number, end: number }, rawQualityMetrics?: object, trimmedQualityMetrics?: object }[]} samples
 */
export function buildReadQualityTableRows(samples) {
  return (samples ?? []).map((s) => {
    const rawLen = (s.rawSequence ?? '').length;
    const trimLen = (s.trimmedSequence ?? s.rawSequence ?? '').length;
    const qm = s.trimmedQualityMetrics ?? s.rawQualityMetrics;
    return {
      sampleId: s.id,
      displayName: s.displayName ?? s.id,
      rawLen,
      trimLen,
      hasQualities: Boolean(s.qualities?.length),
      meanQ: qm?.mean ?? null,
      medianQ: qm?.median ?? null,
      q20Fraction: qm?.q20Fraction ?? null,
      q30Fraction: qm?.q30Fraction ?? null,
      nCount: qm?.nCount ?? null,
    };
  });
}

/**
 * @param {{ id: string, displayName?: string, rawSequence?: string, trimmedSequence?: string, trimInterval?: { start: number, end: number } }[]} samples
 */
export function buildRawVsTrimmedLengthSeries(samples) {
  const rows = [];
  for (const s of samples ?? []) {
    const rawLen = (s.rawSequence ?? '').length;
    if (!rawLen) continue;
    const iv = s.trimInterval ?? { start: 0, end: rawLen };
    const trimmedLen = (s.trimmedSequence ?? s.rawSequence ?? '').length;
    const hasTrim =
      iv.start > 0 || iv.end < rawLen || trimmedLen !== rawLen;
    rows.push({
      sampleId: s.id,
      label: s.displayName ?? s.id,
      rawLen,
      trimmedLen,
      hasTrim,
    });
  }
  const anyTrimmed = rows.some((r) => r.hasTrim);
  return { rows, anyTrimmed };
}
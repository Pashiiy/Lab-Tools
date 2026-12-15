/**
 * JSON snapshot for workspace persistence (.benchy tool state).
 */

const SCHEMA_VERSION = 1;

function stripAb1Heavy(sample) {
  if (!sample || typeof sample !== 'object') return sample;
  const { traces, peakPositions, channelOrder, ...rest } = sample;
  const qualitiesSummary =
    Array.isArray(rest.qualities) && rest.qualities.length > 0
      ? {
          length: rest.qualities.length,
          min: Math.min(...rest.qualities),
          max: Math.max(...rest.qualities),
          mean:
            rest.qualities.reduce((a, b) => a + b, 0) / rest.qualities.length,
        }
      : null;
  return {
    ...rest,
    qualities: qualitiesSummary ? undefined : rest.qualities,
    qualitiesSummary,
    traces: undefined,
    peakPositions: undefined,
    hasTraceData: Boolean(traces),
  };
}

/**
 * @param {Record<string, unknown>} state Full hook state
 */
export function buildSnapshot(state) {
  const {
    project,
    reference,
    samples,
    settings,
    alignments,
    variants,
    analysisRun,
    msa,
    msaRun,
    selection,
    ui,
    parents,
    markers,
    markerExclusions,
    parentAlignment,
    originResults,
    recombinationSettings,
  } = state;

  return sanitizeForJson({
    schemaVersion: SCHEMA_VERSION,
    project,
    reference,
    samples: (samples ?? []).map(stripAb1Heavy),
    settings,
    alignments: alignments ?? [],
    variants: variants ?? [],
    analysisRun,
    msa: msa ?? null,
    msaRun: msaRun ?? null,
    selection,
    ui: {
      ...ui,
      progress: null,
    },
    parents: parents ?? { A: null, B: null },
    markers: markers ?? [],
    markerExclusions: markerExclusions ?? [],
    parentAlignment: parentAlignment ?? null,
    originResults: originResults ?? [],
    recombinationSettings: recombinationSettings ?? { switchPenalty: 8 },
  });
}

export function sanitizeForJson(value) {
  try {
    return JSON.parse(JSON.stringify(value));
  } catch {
    return null;
  }
}

/**
 * @param {unknown} snap
 */
export function hydrateFromSnapshot(snap) {
  if (!snap || typeof snap !== 'object') return null;
  const o = /** @type {Record<string, unknown>} */ (snap);
  if (!o.project && !o.samples?.length && !o.reference) return null;
  return {
    project: o.project ?? null,
    reference: o.reference ?? null,
    samples: Array.isArray(o.samples) ? o.samples : [],
    settings: o.settings ?? null,
    alignments: Array.isArray(o.alignments) ? o.alignments : [],
    variants: Array.isArray(o.variants) ? o.variants : [],
    analysisRun: o.analysisRun ?? null,
    msa: o.msa ?? null,
    msaRun: o.msaRun ?? null,
    selection: o.selection ?? null,
    ui: o.ui ?? null,
    parents: o.parents ?? { A: null, B: null },
    markers: Array.isArray(o.markers) ? o.markers : [],
    markerExclusions: Array.isArray(o.markerExclusions) ? o.markerExclusions : [],
    parentAlignment: o.parentAlignment ?? null,
    originResults: Array.isArray(o.originResults) ? o.originResults : [],
    recombinationSettings: o.recombinationSettings ?? { switchPenalty: 8 },
  };
}
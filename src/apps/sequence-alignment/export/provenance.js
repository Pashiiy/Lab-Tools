/**
 * Analysis provenance payload for exports and archives.
 */

/**
 * @param {{
 *   reference?: { name?: string, sequence?: string, hash?: string, topology?: string },
 *   samples?: { id: string, displayName?: string, sourceFile?: string }[],
 *   settings?: Record<string, unknown>,
 *   engineVersions?: Record<string, string>,
 *   timestamp?: string,
 *   analysisRun?: Record<string, unknown>|null,
 * }} params
 */
export function buildProvenance({
  reference,
  samples,
  settings,
  engineVersions,
  timestamp,
  analysisRun,
}) {
  return {
    schemaVersion: 1,
    tool: 'sequence-alignment',
    timestamp: timestamp ?? new Date().toISOString(),
    reference: reference
      ? {
          name: reference.name,
          length: reference.sequence?.length ?? 0,
          hash: reference.hash ?? null,
          topology: reference.topology ?? 'linear',
        }
      : null,
    sampleCount: samples?.length ?? 0,
    samples: (samples ?? []).map((s) => ({
      id: s.id,
      displayName: s.displayName,
      sourceFile: s.sourceFile,
    })),
    settings: settings ?? {},
    engineVersions: {
      pairwise: 'gotoh-js@1.0.0',
      ...engineVersions,
    },
    analysisRun: analysisRun ?? null,
  };
}
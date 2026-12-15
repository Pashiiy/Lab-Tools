/**
 * ZIP export bundle: tables, settings, provenance JSON.
 */

import JSZip from 'jszip';
import { buildProvenance } from './provenance.js';
import { exportReferenceFasta, exportAlignedFasta } from './exportFasta.js';
import { variantsCsv, metricsToCsv, breakpointsToCsv } from './exportTables.js';

/**
 * @param {{
 *   reference,
 *   samples,
 *   alignments,
 *   variants,
 *   metricsBySample: Map,
 *   settings,
 *   analysisRun,
 * }} state
 * @returns {Promise<Blob>}
 */
export async function buildExportBundle(state) {
  const zip = new JSZip();
  const provenance = buildProvenance({
    reference: state.reference,
    samples: state.samples,
    settings: state.settings,
    engineVersions: state.engineVersions,
    analysisRun: state.analysisRun,
  });
  zip.file('provenance.json', JSON.stringify(provenance, null, 2));
  zip.file('settings.json', JSON.stringify(state.settings ?? {}, null, 2));

  if (state.variants?.length) {
    zip.file('variants.csv', variantsCsv(state.variants));
    zip.file('breakpoints.csv', breakpointsToCsv(state.variants));
  }
  if (state.samples?.length && state.metricsBySample) {
    zip.file('metrics.csv', metricsToCsv(state.metricsBySample, state.samples));
  }
  if (state.reference?.sequence) {
    zip.file('reference.fasta', exportReferenceFasta(state.reference));
  }
  if (state.alignments?.length) {
    zip.file(
      'aligned.fasta',
      exportAlignedFasta(state.reference, state.alignments, state.samples)
    );
  }

  return zip.generateAsync({ type: 'blob' });
}

export async function downloadExportBundle(state, filename = 'sequence-alignment-export.zip') {
  const blob = await buildExportBundle(state);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
import { useCallback, useMemo } from 'react';
import { useSequenceAlignment } from './hooks/useSequenceAlignment';
import { useToolSnapshot } from '../../shared/persistence/useToolSnapshot';
import ToolHeader from '../../shared/ui/ToolHeader';
import LtTabs from '../../shared/ui/LtTabs';
import ToolActionBar from '../../shared/ui/ToolActionBar';
import SetupView from './components/SetupView';
import AlignmentWorkspace from './components/AlignmentWorkspace';
import QcView from './components/QcView';
import VariantsView from './components/VariantsView';
import BreakpointsView from './components/BreakpointsView';
import JunctionsView from './components/JunctionsView';
import ParentsView from './components/ParentsView';
import MotifsView from './components/MotifsView';
import ColoniesView from './components/ColoniesView';
import StatisticsView from './components/StatisticsView';
import FiguresView from './components/FiguresView';
import { variantsToCsv, downloadText } from './utils/exportVariantsCsv';
import { serializeFasta } from './import/fasta';
import { downloadExportBundle } from './export/exportBundle.js';
import './sequence-alignment.css';

const SA_TABS = [
  { id: 'setup', label: 'Setup' },
  { id: 'alignment', label: 'Alignment' },
  { id: 'qc', label: 'Quality' },
  { id: 'variants', label: 'Changes' },
  { id: 'breakpoints', label: 'Breakpoints' },
  { id: 'junctions', label: 'Junctions' },
  { id: 'parents', label: 'Parents' },
  { id: 'motifs', label: 'Motifs' },
  { id: 'colonies', label: 'Colonies' },
  { id: 'statistics', label: 'Stats' },
  { id: 'figures', label: 'Figures' },
];

export default function SequenceAlignmentApp({
  instanceId,
  isActive,
  initialState = null,
}) {
  const sa = useSequenceAlignment(instanceId, isActive, initialState);

  const subtitle = useMemo(() => {
    const parts = [];
    if (sa.reference?.name) {
      parts.push(`Ref ${sa.reference.name} (${sa.reference.sequence?.length ?? 0} bp)`);
    }
    if (sa.samples.length) parts.push(`${sa.samples.length} sample(s)`);
    if (sa.analysisRun?.finishedAt) {
      parts.push(`Last run ${new Date(sa.analysisRun.finishedAt).toLocaleString()}`);
    }
    return parts.length ? parts.join(' · ') : 'Import reference and reads to begin';
  }, [sa.reference, sa.samples.length, sa.analysisRun]);

  const getToolSnapshot = useCallback(() => {
    if (!sa.reference && sa.samples.length === 0) return undefined;
    return sa.getSnapshot();
  }, [sa.reference, sa.samples.length, sa.getSnapshot]);

  useToolSnapshot(instanceId, 'sequence-alignment', getToolSnapshot);

  const exportVariants = useCallback(() => {
    downloadText('variants.csv', variantsToCsv(sa.variants));
  }, [sa.variants]);

  const exportReferenceFasta = useCallback(() => {
    if (!sa.reference?.sequence) return;
    downloadText(
      `${sa.reference.name || 'reference'}.fasta`,
      serializeFasta([{ header: sa.reference.name, sequence: sa.reference.sequence }]),
      'text/plain;charset=utf-8'
    );
  }, [sa.reference]);

  const exportZipBundle = useCallback(async () => {
    if (!sa.reference && !sa.samples.length) return;
    await downloadExportBundle({
      reference: sa.reference,
      samples: sa.samples,
      alignments: sa.alignments,
      variants: sa.variants,
      metricsBySample: sa.metricsBySample,
      settings: sa.settings,
      analysisRun: sa.analysisRun,
      engineVersions: {
        pairwise: 'gotoh-js@1.0.0',
        mafft: sa.msaRun?.version || sa.ui?.engineAvailability?.mafftVersion || (sa.ui?.engineAvailability?.mafft ? 'available' : 'unavailable'),
      },
    });
  }, [
    sa.reference,
    sa.samples,
    sa.alignments,
    sa.variants,
    sa.metricsBySample,
    sa.settings,
    sa.analysisRun,
    sa.ui?.engineAvailability?.mafft,
  ]);

  const renderTab = () => {
    switch (sa.activeTab) {
      case 'setup':
        return (
          <SetupView
            reference={sa.reference}
            samples={sa.samples}
            settings={sa.settings}
            ui={sa.ui}
            filenameSuggestions={sa.filenameSuggestions}
            onImportFiles={sa.importFiles}
            onImportFastaText={sa.importFastaText}
            onImportAlignedFasta={sa.importAlignedFasta}
            onImportReferenceFile={sa.importReferenceFile}
            onSetReferenceFromSample={sa.setReferenceFromSample}
            onSetReferenceSequence={sa.setReferenceSequence}
            onSetReferenceName={sa.setReferenceName}
            onUpdateSettings={sa.updateSettings}
            onSetScoringPreset={sa.setScoringPreset}
            onUpdateSampleMetadata={sa.updateSampleMetadata}
            onApplyFilenameSuggestions={sa.applyFilenameMetadataSuggestions}
            onRunAlignment={sa.runPairwiseAlignments}
            onRunMafftMsa={sa.runMafftMsa}
            msa={sa.msa}
            msaRun={sa.msaRun}
          />
        );
      case 'alignment':
        return (
          <AlignmentWorkspace
            reference={sa.reference}
            samples={sa.samples}
            alignments={sa.alignments}
            alignmentBySample={sa.alignmentBySample}
            metricsBySample={sa.metricsBySample}
            selectedSampleId={sa.ui.selectedSampleId}
            onSelectSample={sa.setSelectedSampleId}
          />
        );
      case 'qc':
        return (
          <QcView
            samples={sa.samples}
            settings={sa.settings}
            metricsBySample={sa.metricsBySample}
            alignmentBySample={sa.alignmentBySample}
            onBatchApplyBiopythonMottTrim={sa.batchApplyBiopythonMottTrim}
            onUpdateSampleTrimInterval={sa.updateSampleTrimInterval}
          />
        );
      case 'variants':
        return <VariantsView variants={sa.variants} samples={sa.samples} />;
      case 'breakpoints':
        return <BreakpointsView variants={sa.variants} />;
      case 'junctions':
        return (
          <JunctionsView
            reference={sa.reference}
            variants={sa.variants}
            samples={sa.samples}
            alignmentBySample={sa.alignmentBySample}
          />
        );
      case 'parents':
        return (
          <ParentsView
            reference={sa.reference}
            samples={sa.samples}
            parents={sa.parents}
            markers={sa.markers}
            originResults={sa.originResults}
            onSetParent={sa.setParent}
            onDiscoverMarkers={sa.discoverMarkers}
            onRunOriginInference={sa.runOriginInference}
            onExcludeMarker={sa.excludeMarker}
          />
        );
      case 'motifs':
        return <MotifsView reference={sa.reference} />;
      case 'colonies':
        return (
          <ColoniesView
            samples={sa.samples}
            variants={sa.variants}
            alignments={sa.alignments}
          />
        );
      case 'statistics':
        return (
          <StatisticsView
            samples={sa.samples}
            variants={sa.variants}
            reference={sa.reference}
          />
        );
      case 'figures':
        return (
          <FiguresView
            reference={sa.reference}
            variants={sa.variants}
            alignments={sa.alignments}
            samples={sa.samples}
            metricsBySample={sa.metricsBySample}
            selectedSampleId={sa.ui.selectedSampleId}
            onSelectSample={sa.setSelectedSampleId}
          />
        );
      default:
        return null;
    }
  };

  return (
    <div className="sequence-alignment app">
      <ToolHeader title="Sequence Alignment" subtitle={subtitle} />
      <LtTabs
        tabs={SA_TABS}
        activeId={sa.activeTab}
        onChange={sa.setActiveTab}
        ariaLabel="Sequence alignment views"
      />
      <ToolActionBar hint="Tool exports">
        <button
          type="button"
          className="lt-btn lt-btn--secondary"
          disabled={!sa.variants?.length}
          onClick={exportVariants}
        >
          Export variants CSV
        </button>
        <button
          type="button"
          className="lt-btn lt-btn--secondary"
          disabled={!sa.reference?.sequence}
          onClick={exportReferenceFasta}
        >
          Export reference FASTA
        </button>
        <button
          type="button"
          className="lt-btn lt-btn--secondary"
          disabled={!sa.reference && !sa.samples.length}
          onClick={exportZipBundle}
        >
          Export analysis ZIP
        </button>
      </ToolActionBar>
      <h1 className="sa-visually-hidden">Sequence Alignment</h1>
      <div className="sa-workspace">{renderTab()}</div>
    </div>
  );
}
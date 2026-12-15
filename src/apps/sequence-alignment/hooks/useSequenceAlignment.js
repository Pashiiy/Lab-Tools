import { useCallback, useEffect, useMemo, useReducer, useRef } from 'react';
import { SCORING_PRESETS, GENERAL, DEFAULT_MODE } from '../constants/scoring.js';
import { alignWithOrientationDetection } from '../engine/orientation.js';
import { alignCircularQueryToReference } from '../engine/circular.js';
import {
  detectMafftAvailability,
  runMafftAlignment,
  WEB_UNAVAILABLE_REASON,
} from '../engine/mafft.js';
import { sequenceHash, normalizeSequence } from '../engine/dna.js';
import { detectVariantsFromAlignment } from '../variant/detect.js';
import { computeAlignmentMetrics, computeReadQualityMetrics } from '../qc/metrics.js';
import {
  biopythonMottTrim,
  slidingWindowTrim,
  fixedTrim,
  manualTrim,
} from '../qc/trim.js';
import { parseFasta, serializeFasta } from '../import/fasta.js';
import { sha256Hex } from '../import/fileHash.js';
import { parseAlignedFasta, extractUngappedReference } from '../import/alignedFasta.js';
import { parseGenbank } from '../import/genbank.js';
import { parseAb1 } from '../import/ab1.js';
import { suggestMetadataFromFilename } from '../import/metadata.js';
import { createSampleId } from '../import/ids.js';
import { buildSnapshot, hydrateFromSnapshot } from '../persistence/snapshot.js';
import { buildInformativeMarkers } from '../recombination/markers.js';
import { inferAllSampleOrigins } from '../recombination/sampleObservations.js';

function initialMafftAvailability() {
  if (typeof globalThis !== 'undefined' && globalThis.window?.isElectron) {
    return {
      mafft: false,
      mafftReason: 'Checking for MAFFT…',
      mafftVersion: null,
    };
  }
  return {
    mafft: false,
    mafftReason: WEB_UNAVAILABLE_REASON,
    mafftVersion: null,
  };
}

function nowIso() {
  return new Date().toISOString();
}

function defaultProject() {
  return {
    id: createSampleId(),
    name: 'Sequence alignment',
    createdAt: nowIso(),
    modifiedAt: nowIso(),
    schemaVersion: 1,
    notes: '',
  };
}

function defaultSettings() {
  return {
    alignmentMode: DEFAULT_MODE,
    scoringPreset: GENERAL.id,
    scores: { ...GENERAL },
    trimMode: 'none',
    trimFixedLeft: 20,
    trimFixedRight: 20,
    variantThresholds: { minDeletionSize: 1 },
    circular: false,
    mafftStrategy: 'auto',
  };
}

function defaultUi() {
  return {
    activeTab: 'setup',
    warnings: [],
    progress: null,
    selectedSampleId: null,
    engineAvailability: {
      pairwise: true,
      ...initialMafftAvailability(),
    },
  };
}

function initialReducerState(initialState) {
  const hydrated = hydrateFromSnapshot(initialState);
  const base = {
    project: defaultProject(),
    reference: null,
    samples: [],
    settings: defaultSettings(),
    alignments: [],
    variants: [],
    analysisRun: null,
    msa: null,
    msaRun: null,
    selection: { sampleIds: [], variantIds: [], junctionIds: [], refInterval: null },
    ui: defaultUi(),
    filenameSuggestions: [],
    parents: { A: null, B: null },
    markers: [],
    markerExclusions: [],
    parentAlignment: null,
    originResults: [],
    recombinationSettings: { switchPenalty: 8 },
  };
  if (!hydrated) return base;
  return {
    ...base,
    ...hydrated,
    parents: { A: null, B: null, ...hydrated.parents },
    markers: hydrated.markers ?? [],
    markerExclusions: hydrated.markerExclusions ?? [],
    parentAlignment: hydrated.parentAlignment ?? null,
    originResults: hydrated.originResults ?? [],
    recombinationSettings: {
      switchPenalty: 8,
      ...hydrated.recombinationSettings,
    },
    settings: { ...defaultSettings(), ...hydrated.settings },
    msa: hydrated.msa ?? base.msa,
    msaRun: hydrated.msaRun ?? base.msaRun,
    ui: { ...defaultUi(), ...hydrated.ui, engineAvailability: defaultUi().engineAvailability },
    selection: { ...base.selection, ...hydrated.selection },
  };
}

function touchProject(state) {
  return {
    ...state,
    project: { ...state.project, modifiedAt: nowIso() },
  };
}

function reducer(state, action) {
  switch (action.type) {
    case 'patch': {
      const next = touchProject({ ...state, ...action.payload });
      return next;
    }
    case 'set_ui':
      return touchProject({ ...state, ui: { ...state.ui, ...action.payload } });
    case 'push_warning': {
      const warnings = [...state.ui.warnings, action.message].filter(Boolean);
      return touchProject({
        ...state,
        ui: { ...state.ui, warnings: [...new Set(warnings)] },
      });
    }
    default:
      return state;
  }
}

function extOf(name) {
  const m = name.toLowerCase().match(/\.([a-z0-9]+)$/);
  return m ? m[1] : '';
}

function scoresFromPreset(presetId, prevScores) {
  const preset = SCORING_PRESETS[presetId] ?? GENERAL;
  return {
    ...preset,
    ...(prevScores?.custom ? { custom: true } : {}),
  };
}

function sampleEntityFromFasta(rec, extra = {}) {
  const seq = rec.sequence;
  return {
    id: rec.id ?? createSampleId(),
    displayName: rec.displayName ?? rec.header,
    header: rec.header,
    rawSequence: seq,
    trimmedSequence: seq,
    qualities: null,
    group: extra.group ?? '',
    colonyId: extra.colonyId ?? '',
    sourceFile: extra.sourceFile ?? '',
    readKind: extra.readKind ?? 'unknown',
    hasTrace: false,
    inputFormat: extra.inputFormat ?? 'fasta',
    originalFilename: extra.originalFilename ?? extra.sourceFile ?? '',
    trimInterval: { start: 0, end: seq.length },
    trimMethod: 'none',
  };
}

function tracesPresent(parsed) {
  if (!parsed?.traces) return false;
  return ['A', 'C', 'G', 'T'].every((k) => Array.isArray(parsed.traces[k]));
}

export function applyTrimToSample(sample, settings) {
  const seq = sample.rawSequence ?? '';
  const quals = sample.qualities;
  const mode = settings.trimMode ?? 'none';
  let result;
  switch (mode) {
    case 'biopython-mott':
      result = biopythonMottTrim(seq, quals);
      break;
    case 'sliding-window':
      result = slidingWindowTrim(seq, quals);
      break;
    case 'fixed':
      result = fixedTrim(seq, quals, {
        left: settings.trimFixedLeft ?? 0,
        right: settings.trimFixedRight ?? 0,
      });
      break;
    case 'manual': {
      const iv = sample.trimInterval ?? { start: 0, end: seq.length };
      result = manualTrim(seq, quals, { start: iv.start, end: iv.end });
      break;
    }
    default:
      return {
        ...sample,
        trimmedSequence: normalizeSequence(seq),
        trimInterval: { start: 0, end: seq.length },
        trimMethod: 'none',
        trimmedQualityMetrics: computeReadQualityMetrics(seq, quals),
      };
  }
  const trimmedSeq = normalizeSequence(result.sequence);
  return {
    ...sample,
    trimmedSequence: trimmedSeq,
    trimInterval: { start: result.trimStart, end: result.trimEnd },
    trimMethod: result.algorithm ?? mode,
    trimmedQualityMetrics: computeReadQualityMetrics(trimmedSeq, result.qualities),
    rawQualityMetrics:
      sample.rawQualityMetrics ?? computeReadQualityMetrics(seq, quals),
  };
}

export function useSequenceAlignment(instanceId, isActive, initialState = null) {
  const [state, dispatch] = useReducer(reducer, initialState, initialReducerState);
  const runToken = useRef(0);
  const mafftToken = useRef(0);

  useEffect(() => {
    let cancelled = false;
    void detectMafftAvailability().then((m) => {
      if (cancelled) return;
      dispatch({
        type: 'set_ui',
        payload: {
          engineAvailability: {
            pairwise: true,
            mafft: m.available,
            mafftReason: m.available ? '' : m.reason,
            mafftVersion: m.version,
          },
        },
      });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const setActiveTab = useCallback((activeTab) => {
    dispatch({ type: 'set_ui', payload: { activeTab } });
  }, []);

  const updateSettings = useCallback((patch) => {
    dispatch({
      type: 'patch',
      payload: {
        settings: { ...state.settings, ...patch },
      },
    });
  }, [state.settings]);

  const setScoringPreset = useCallback(
    (presetId) => {
      const scores = scoresFromPreset(presetId, state.settings.scores);
      dispatch({
        type: 'patch',
        payload: {
          settings: {
            ...state.settings,
            scoringPreset: presetId,
            scores,
          },
        },
      });
    },
    [state.settings]
  );

  const clearAnalysis = useCallback(() => {
    dispatch({
      type: 'patch',
      payload: {
        alignments: [],
        variants: [],
        analysisRun: null,
      },
    });
  }, []);

  const setReferenceSequence = useCallback(
    async (name, sequence, topology = 'linear', features = []) => {
      const seq = normalizeSequence(sequence);
      if (!seq) return;
      const hash = await sequenceHash(seq);
      clearAnalysis();
      dispatch({
        type: 'patch',
        payload: {
          reference: {
            id: createSampleId(),
            name: name || 'Reference',
            sequence: seq,
            hash,
            topology,
            features,
            version: 1,
          },
        },
      });
    },
    [clearAnalysis]
  );

  const setReferenceFromSample = useCallback(
    async (sampleId) => {
      const sample = state.samples.find((s) => s.id === sampleId);
      if (!sample) return;
      await setReferenceSequence(
        sample.displayName,
        sample.trimmedSequence || sample.rawSequence
      );
    },
    [state.samples, setReferenceSequence]
  );

  const setReferenceName = useCallback((name) => {
    if (!state.reference) return;
    dispatch({
      type: 'patch',
      payload: {
        reference: { ...state.reference, name: name || 'Reference' },
      },
    });
  }, [state.reference]);

  const appendWarnings = useCallback((messages) => {
    for (const m of messages) {
      if (m) dispatch({ type: 'push_warning', message: m });
    }
  }, []);

  const importReferenceFile = useCallback(
    async (file) => {
      if (!file) return;
      const ext = extOf(file.name);
      const text = await file.text();
      if (['gb', 'gbk'].includes(ext)) {
        const gb = parseGenbank(text);
        appendWarnings(gb.warnings);
        if (gb.sequence) {
          await setReferenceSequence(
            gb.locus || file.name.replace(/\.[^.]+$/, ''),
            gb.sequence,
            gb.topology,
            gb.features
          );
        } else {
          appendWarnings([`No sequence found in ${file.name}.`]);
        }
        return;
      }
      const records = parseFasta(text);
      if (!records.length) {
        appendWarnings([`No sequence found in ${file.name}.`]);
        return;
      }
      const rec = records[0];
      await setReferenceSequence(
        rec.displayName || file.name.replace(/\.[^.]+$/, ''),
        rec.sequence
      );
      if (records.length > 1) {
        appendWarnings([
          `${file.name} had ${records.length} records — only the first was set as reference.`,
        ]);
      }
    },
    [appendWarnings, setReferenceSequence]
  );

  const updateSampleMetadata = useCallback((sampleId, patch) => {
    dispatch({
      type: 'patch',
      payload: {
        samples: state.samples.map((s) =>
          s.id === sampleId ? { ...s, ...patch } : s
        ),
      },
    });
  }, [state.samples]);

  const importFastaText = useCallback(
    (text, { asReference = false, sourceFile = '' } = {}) => {
      const records = parseFasta(text);
      if (records.length === 0) {
        appendWarnings(['No FASTA records found in pasted text.']);
        return;
      }
      if (asReference || records.length === 1) {
        void setReferenceSequence(records[0].displayName, records[0].sequence);
      }
      const toImport = asReference ? records.slice(1) : records;
      if (!toImport.length) return;
      const newSamples = toImport.map((r) =>
        sampleEntityFromFasta(r, { sourceFile: sourceFile || 'paste' })
      );
      dispatch({
        type: 'patch',
        payload: {
          samples: [...state.samples, ...newSamples],
        },
      });
    },
    [appendWarnings, setReferenceSequence, state.samples]
  );

  const processFileBlob = useCallback(
    async (file) => {
      const ext = extOf(file.name);
      const suggestion = suggestMetadataFromFilename(file.name);
      const meta = {
        group: suggestion.group != null ? String(suggestion.group) : '',
        colonyId: suggestion.colony != null ? String(suggestion.colony) : '',
        sourceFile: file.name,
      };

      if (['ab1', 'abi'].includes(ext)) {
        const buf = await file.arrayBuffer();
        const bytes = new Uint8Array(buf);
        const ab1 = parseAb1(buf);
        appendWarnings(ab1.warnings);
        const seq = normalizeSequence(ab1.sequence);
        if (!seq) {
          appendWarnings([`No sequence parsed from ${file.name}.`]);
          return null;
        }
        const fileHash = await sha256Hex(bytes);
        dispatch({
          type: 'push_warning',
          message:
            'AB1/Sanger read imported — consider semi_global alignment mode for best results (not applied automatically).',
        });
        const base = sampleEntityFromFasta(
          {
            id: createSampleId(),
            header: file.name,
            displayName: file.name.replace(/\.[^.]+$/, ''),
            sequence: seq,
          },
          {
            sourceFile: file.name,
            readKind: 'sanger',
            hasTrace: tracesPresent(ab1),
            inputFormat: 'ab1',
            originalFilename: file.name,
          }
        );
        const rawQm =
          ab1.qualitySummary != null
            ? {
                length: ab1.qualitySummary.length,
                mean:
                  ab1.qualities?.length > 0
                    ? ab1.qualities.reduce((a, b) => a + b, 0) /
                      ab1.qualities.length
                    : null,
                median: null,
                q20Fraction:
                  ab1.qualitySummary.length > 0
                    ? ab1.qualitySummary.q20 / ab1.qualitySummary.length
                    : null,
                q30Fraction:
                  ab1.qualitySummary.length > 0
                    ? ab1.qualitySummary.q30 / ab1.qualitySummary.length
                    : null,
                nCount: ab1.qualitySummary.nCount,
              }
            : computeReadQualityMetrics(seq, ab1.qualities);
        if (rawQm && ab1.qualities?.length) {
          const sorted = [...ab1.qualities].sort((a, b) => a - b);
          rawQm.median = sorted[Math.floor(sorted.length / 2)];
        }
        return {
          ...base,
          qualities: ab1.qualities,
          peakPositions: ab1.peakPositions,
          traces: ab1.traces,
          rawTraces: ab1.rawTraces,
          channelOrder: ab1.channelOrder,
          metadata: ab1.metadata,
          fileHash,
          parseOk: ab1.ok,
          parseWarnings: ab1.warnings ?? [],
          rawQualityMetrics: rawQm,
          trimmedQualityMetrics: rawQm,
        };
      }

      const text = await file.text();
      if (['gb', 'gbk'].includes(ext)) {
        const gb = parseGenbank(text);
        appendWarnings(gb.warnings);
        if (gb.sequence) {
          await setReferenceSequence(gb.locus || file.name, gb.sequence, gb.topology, gb.features);
        }
        return null;
      }

      const aligned = /[-.]/.test(text) && text.includes('>');
      if (aligned) {
        appendWarnings([
          `Aligned FASTA detected in ${file.name} — use Import aligned FASTA workflow or run import aligned from setup.`,
        ]);
      }

      const records = parseFasta(text);
      return records.map((r) => sampleEntityFromFasta(r, meta));
    },
    [appendWarnings, setReferenceSequence]
  );

  const importFiles = useCallback(
    async (fileList) => {
      const files = [...(fileList ?? [])];
      if (files.length === 0) return;
      const added = [];
      const suggestions = [];
      for (const file of files) {
        const suggestion = suggestMetadataFromFilename(file.name);
        suggestions.push({ file: file.name, suggestion });
        const result = await processFileBlob(file);
        if (Array.isArray(result)) added.push(...result);
        else if (result) added.push(result);
        await new Promise((r) => setTimeout(r, 0));
      }
      if (added.length) {
        dispatch({
          type: 'patch',
          payload: {
            samples: [...state.samples, ...added],
            filenameSuggestions: suggestions,
          },
        });
      }
    },
    [processFileBlob, state.samples]
  );

  const applyFilenameMetadataSuggestions = useCallback(
    (confirmed) => {
      if (!confirmed) return;
      const byFile = new Map(
        (state.filenameSuggestions ?? []).map((s) => [s.file, s.suggestion])
      );
      dispatch({
        type: 'patch',
        payload: {
          samples: state.samples.map((s) => {
            const sug = byFile.get(s.sourceFile);
            if (!sug) return s;
            return {
              ...s,
              group: sug.group != null ? String(sug.group) : s.group,
              colonyId: sug.colony != null ? String(sug.colony) : s.colonyId,
            };
          }),
          filenameSuggestions: [],
        },
      });
    },
    [state.samples, state.filenameSuggestions]
  );

  const runPairwiseAlignments = useCallback(async () => {
    if (!state.reference?.sequence) {
      appendWarnings(['Set a reference sequence before running alignment.']);
      return;
    }
    const token = ++runToken.current;
    const refSeq = state.reference.sequence;
    const refLen = refSeq.length;
    const mode = state.settings.alignmentMode || DEFAULT_MODE;
    const scores = state.settings.scores ?? GENERAL;
    const useCircular =
      state.settings.circular || state.reference.topology === 'circular';
    const samples = state.samples
      .filter((s) => (s.rawSequence || '').length > 0)
      .map((s) => applyTrimToSample(s, state.settings));
    const total = samples.length;
    dispatch({
      type: 'set_ui',
      payload: { progress: { phase: 'align', done: 0, total, label: 'Pairwise alignment' } },
    });

    const alignments = [];
    const allVariants = [];

    for (let i = 0; i < samples.length; i++) {
      if (runToken.current !== token) return;
      const sample = samples[i];
      const query = normalizeSequence(sample.trimmedSequence || sample.rawSequence);
      const orient = alignWithOrientationDetection({
        reference: refSeq,
        query,
        mode,
        scores,
      });
      let result =
        orient.chosen === 'forward' ? orient.forwardResult : orient.reverseResult;
      let circularVariants = null;

      if (useCircular) {
        const orientedQuery =
          orient.chosen === 'forward' ? query : orient.orientedQuery;
        const circ = alignCircularQueryToReference({
          reference: refSeq,
          query: orientedQuery,
          mode,
          scores,
          maxDoubling: true,
          terminalGapsAreDeletions: mode === 'global',
        });
        result = { ...result, ...circ, chosenOrientation: orient.chosen };
        circularVariants = circ.variants;
      }
      const alignmentId = createSampleId();
      const metrics = computeAlignmentMetrics({
        ...result,
        referenceLength: refLen,
        queryLength: query.length,
        orientation: orient.chosen,
        chosenOrientation: orient.chosen,
      });
      const variantPayload =
        circularVariants ??
        detectVariantsFromAlignment({
          alignedRef: result.alignedRef,
          alignedQuery: result.alignedQuery,
          sampleId: sample.id,
          alignmentId,
          referenceLength: refLen,
          terminalGapsAreDeletions: mode === 'global',
        }).variants;
      const tagged = (circularVariants ?? variantPayload).map((v) => ({
        ...v,
        sampleId: sample.id,
        alignmentId,
      }));
      allVariants.push(...tagged);
      alignments.push({
        sampleId: sample.id,
        alignmentId,
        ...result,
        chosenOrientation: orient.chosen,
        orientationAmbiguous: orient.ambiguous,
        metrics,
      });
      dispatch({
        type: 'set_ui',
        payload: {
          progress: {
            phase: 'align',
            done: i + 1,
            total,
            label: `Aligned ${sample.displayName}`,
          },
          selectedSampleId: state.ui.selectedSampleId ?? sample.id,
        },
      });
      await new Promise((r) => setTimeout(r, 0));
    }

    dispatch({
      type: 'patch',
      payload: {
        samples: state.samples.map((s) => {
          const trimmed = samples.find((t) => t.id === s.id);
          return trimmed ?? s;
        }),
        alignments,
        variants: allVariants,
        analysisRun: {
          id: createSampleId(),
          kind: 'pairwise',
          finishedAt: nowIso(),
          sampleCount: samples.length,
          mode,
          preset: state.settings.scoringPreset,
          trimMode: state.settings.trimMode,
        },
      },
    });
    dispatch({ type: 'set_ui', payload: { progress: null } });
  }, [
    appendWarnings,
    state.reference,
    state.samples,
    state.settings,
    state.ui.selectedSampleId,
  ]);

  const runMafftMsa = useCallback(async () => {
    const avail = state.ui.engineAvailability;
    if (!avail?.mafft) {
      appendWarnings([avail?.mafftReason || WEB_UNAVAILABLE_REASON]);
      return;
    }
    const samples = state.samples
      .filter((s) => (s.rawSequence || '').length > 0)
      .map((s) => applyTrimToSample(s, state.settings));
    const records = [];
    if (state.reference?.sequence) {
      records.push({
        header: state.reference.name || 'reference',
        sequence: state.reference.sequence,
      });
    }
    for (const s of samples) {
      records.push({
        header: s.displayName || s.header || s.id,
        sequence: normalizeSequence(s.trimmedSequence || s.rawSequence),
      });
    }
    if (records.length < 2) {
      appendWarnings([
        'MAFFT needs at least two sequences (reference + one sample, or two or more samples).',
      ]);
      return;
    }
    const fastaText = serializeFasta(records);
    const token = ++mafftToken.current;
    const strategy = state.settings.mafftStrategy || 'auto';
    dispatch({
      type: 'set_ui',
      payload: {
        progress: {
          phase: 'mafft',
          done: 0,
          total: 1,
          label: `MAFFT (${strategy})`,
        },
      },
    });
    try {
      const result = await runMafftAlignment({
        strategy,
        fastaText,
        options: { threads: 1 },
      });
      if (mafftToken.current !== token) return;
      if (result.unavailable) {
        appendWarnings([result.reason || 'MAFFT unavailable.']);
        dispatch({
          type: 'set_ui',
          payload: {
            engineAvailability: {
              ...state.ui.engineAvailability,
              mafft: false,
              mafftReason: result.reason,
              mafftVersion: result.version,
            },
          },
        });
        return;
      }
      dispatch({
        type: 'patch',
        payload: {
          msa: {
            alignedFasta: result.alignedFasta,
            strategy: result.strategy,
            version: result.version,
            sequenceCount: result.sequenceCount ?? records.length,
            stderr: result.stderr ?? '',
          },
          msaRun: {
            id: createSampleId(),
            kind: 'mafft_msa',
            finishedAt: nowIso(),
            strategy: result.strategy,
            version: result.version,
            sampleCount: records.length,
            durationMs: result.durationMs ?? null,
          },
        },
      });
    } catch (err) {
      appendWarnings([err?.message || 'MAFFT alignment failed.']);
    } finally {
      if (mafftToken.current === token) {
        dispatch({ type: 'set_ui', payload: { progress: null } });
      }
    }
  }, [appendWarnings, state.reference, state.samples, state.settings, state.ui.engineAvailability]);

  const importAlignedFasta = useCallback(
    async (text, refHeaderHint = null) => {
      const { sequences, warnings } = parseAlignedFasta(text);
      appendWarnings(warnings);
      if (sequences.length < 2) {
        appendWarnings(['Aligned FASTA needs at least reference + one query row.']);
        return;
      }
      let refRow = sequences[0];
      if (refHeaderHint) {
        const found = sequences.find(
          (s) =>
            s.header === refHeaderHint ||
            s.displayName === refHeaderHint ||
            s.header.toLowerCase().includes('ref')
        );
        if (found) refRow = found;
      }
      const refUngapped = extractUngappedReference(refRow.sequence);
      await setReferenceSequence(refRow.displayName, refUngapped);

      const queries = sequences.filter((s) => s !== refRow);
      const newSamples = queries.map((q) =>
        sampleEntityFromFasta(
          {
            ...q,
            sequence: extractUngappedReference(q.sequence),
          },
          { sourceFile: 'aligned-fasta' }
        )
      );

      const alignments = [];
      const allVariants = [];
      const refLen = refUngapped.length;

      for (let qi = 0; qi < newSamples.length; qi++) {
        const sample = newSamples[qi];
        const qRow = queries[qi];
        const alignedRef = refRow.sequence;
        const alignedQuery = qRow.sequence;
        const alignmentId = createSampleId();
        const metrics = computeAlignmentMetrics({
          alignedRef,
          alignedQuery,
          referenceLength: refLen,
          queryLength: sample.rawSequence.length,
          refStart: 0,
          refEnd: refLen,
          queryStart: 0,
          queryEnd: sample.rawSequence.length,
          orientation: 'forward',
        });
        const { variants } = detectVariantsFromAlignment({
          alignedRef,
          alignedQuery,
          sampleId: sample.id,
          alignmentId,
          referenceLength: refLen,
        });
        allVariants.push(...variants);
        alignments.push({
          sampleId: sample.id,
          alignmentId,
          alignedRef,
          alignedQuery,
          refStart: 0,
          refEnd: refLen,
          queryStart: 0,
          queryEnd: sample.rawSequence.length,
          chosenOrientation: 'forward',
          score: null,
          metrics,
        });
      }

      dispatch({
        type: 'patch',
        payload: {
          samples: [...state.samples, ...newSamples],
          alignments,
          variants: allVariants,
          analysisRun: {
            id: createSampleId(),
            kind: 'imported_alignment',
            finishedAt: nowIso(),
            sampleCount: newSamples.length,
          },
        },
      });
    },
    [appendWarnings, setReferenceSequence, state.samples]
  );

  const setSelectedSampleId = useCallback((selectedSampleId) => {
    dispatch({ type: 'set_ui', payload: { selectedSampleId } });
  }, []);

  const batchApplyBiopythonMottTrim = useCallback(() => {
    dispatch({
      type: 'patch',
      payload: {
        settings: { ...state.settings, trimMode: 'biopython-mott' },
        samples: state.samples.map((s) =>
          s.qualities?.length
            ? applyTrimToSample(s, { ...state.settings, trimMode: 'biopython-mott' })
            : s
        ),
      },
    });
  }, [state.samples, state.settings]);

  const resolveParentEntity = useCallback(
    (slot, source) => {
      if (!source) return null;
      if (source.type === 'reference' && state.reference?.sequence) {
        return {
          id: state.reference.id,
          name: state.reference.name,
          sequence: state.reference.sequence,
        };
      }
      if (source.type === 'sample') {
        const sample = state.samples.find((s) => s.id === source.id);
        if (!sample) return null;
        return {
          id: sample.id,
          name: sample.displayName,
          sequence: normalizeSequence(sample.trimmedSequence || sample.rawSequence),
        };
      }
      if (source.type === 'paste' && source.sequence) {
        return {
          id: `parent-${slot}-${createSampleId()}`,
          name: source.name || `Parent ${slot}`,
          sequence: normalizeSequence(source.sequence),
        };
      }
      return null;
    },
    [state.reference, state.samples]
  );

  const setParent = useCallback(
    (slot, source) => {
      const entity = resolveParentEntity(slot, source);
      dispatch({
        type: 'patch',
        payload: {
          parents: { ...state.parents, [slot]: entity },
          markers: [],
          originResults: [],
        },
      });
    },
    [resolveParentEntity, state.parents]
  );

  const discoverMarkers = useCallback(() => {
    const a = state.parents?.A;
    const b = state.parents?.B;
    if (!a?.sequence || !b?.sequence) {
      appendWarnings(['Set Parent A and Parent B before finding differences.']);
      return;
    }
    const built = buildInformativeMarkers({
      parentA: a.sequence,
      parentB: b.sequence,
    });
    appendWarnings(built.warnings);
    const excluded = new Set(state.markerExclusions ?? []);
    const markers = built.markers.map((m) => ({
      ...m,
      excluded: excluded.has(m.id) || m.excluded,
    }));
    dispatch({
      type: 'patch',
      payload: {
        markers,
        parentAlignment: {
          alignedRef: built.parentAlignment.alignedRef,
          alignedQuery: built.parentAlignment.alignedQuery,
        },
        originResults: [],
      },
    });
    if (!markers.filter((m) => !m.excluded).length) {
      appendWarnings(['No tell-tale differences found between the two parents.']);
    }
  }, [appendWarnings, state.parents, state.markerExclusions]);

  const excludeMarker = useCallback(
    (markerId, excluded = true) => {
      const exclusions = new Set(state.markerExclusions ?? []);
      if (excluded) exclusions.add(markerId);
      else exclusions.delete(markerId);
      const markers = (state.markers ?? []).map((m) =>
        m.id === markerId ? { ...m, excluded } : m
      );
      dispatch({
        type: 'patch',
        payload: {
          markerExclusions: [...exclusions],
          markers,
          originResults: [],
        },
      });
    },
    [state.markerExclusions, state.markers]
  );

  const runOriginInference = useCallback(() => {
    const a = state.parents?.A;
    const b = state.parents?.B;
    if (!a?.sequence || !b?.sequence) {
      appendWarnings(['Set both parents first.']);
      return;
    }
    let markers = state.markers;
    let parentAlignment = state.parentAlignment;
    if (!markers?.length) {
      const built = buildInformativeMarkers({
        parentA: a.sequence,
        parentB: b.sequence,
        alignment: parentAlignment ?? undefined,
      });
      markers = built.markers;
      parentAlignment = {
        alignedRef: built.parentAlignment.alignedRef,
        alignedQuery: built.parentAlignment.alignedQuery,
      };
    }
    const active = markers.filter((m) => !m.excluded);
    if (!active.length) {
      appendWarnings(['No markers — run “Find differences” or check parent sequences.']);
      return;
    }
    const originResults = inferAllSampleOrigins({
      samples: state.samples,
      parentA: a,
      markers,
      switchPenalty: state.recombinationSettings?.switchPenalty ?? 8,
      scores: state.settings.scores ?? GENERAL,
    });
    dispatch({
      type: 'patch',
      payload: { markers, parentAlignment, originResults },
    });
  }, [
    appendWarnings,
    state.parents,
    state.markers,
    state.parentAlignment,
    state.samples,
    state.settings.scores,
    state.recombinationSettings,
  ]);

  const updateSampleTrimInterval = useCallback(
    (sampleId, trimInterval) => {
      dispatch({
        type: 'patch',
        payload: {
          samples: state.samples.map((s) => {
            if (s.id !== sampleId) return s;
            const seq = s.rawSequence ?? '';
            const start = Math.max(0, Math.min(trimInterval.start ?? 0, seq.length));
            const end = Math.max(
              start,
              Math.min(trimInterval.end ?? seq.length, seq.length)
            );
            const trimmed = manualTrim(s.rawSequence, s.qualities, { start, end });
            const trimmedSeq = normalizeSequence(trimmed.sequence);
            return {
              ...s,
              trimInterval: { start, end },
              trimMethod: 'manual',
              trimmedSequence: trimmedSeq,
              trimmedQualityMetrics: computeReadQualityMetrics(
                trimmedSeq,
                trimmed.qualities
              ),
            };
          }),
        },
      });
    },
    [state.samples]
  );

  const getSnapshot = useCallback(() => buildSnapshot(state), [state]);

  const alignmentBySample = useMemo(() => {
    const map = new Map();
    for (const a of state.alignments) map.set(a.sampleId, a);
    return map;
  }, [state.alignments]);

  const metricsBySample = useMemo(() => {
    const map = new Map();
    for (const a of state.alignments) {
      if (a.metrics) map.set(a.sampleId, a.metrics);
    }
    return map;
  }, [state.alignments]);

  return {
    instanceId,
    isActive,
    project: state.project,
    reference: state.reference,
    samples: state.samples,
    settings: state.settings,
    alignments: state.alignments,
    alignmentBySample,
    metricsBySample,
    variants: state.variants,
    analysisRun: state.analysisRun,
    msa: state.msa,
    msaRun: state.msaRun,
    selection: state.selection,
    ui: state.ui,
    filenameSuggestions: state.filenameSuggestions,
    parents: state.parents,
    markers: state.markers,
    markerExclusions: state.markerExclusions,
    parentAlignment: state.parentAlignment,
    originResults: state.originResults,
    recombinationSettings: state.recombinationSettings,
    activeTab: state.ui.activeTab,
    setActiveTab,
    updateSettings,
    setScoringPreset,
    importFastaText,
    importFiles,
    importAlignedFasta,
    setReferenceFromSample,
    setReferenceSequence,
    setReferenceName,
    importReferenceFile,
    setParent,
    discoverMarkers,
    runOriginInference,
    excludeMarker,
    updateSampleMetadata,
    applyFilenameMetadataSuggestions,
    runPairwiseAlignments,
    runMafftMsa,
    batchApplyBiopythonMottTrim,
    updateSampleTrimInterval,
    clearAnalysis,
    setSelectedSampleId,
    getSnapshot,
    applyTrimToSample,
    scoringPresets: SCORING_PRESETS,
  };
}
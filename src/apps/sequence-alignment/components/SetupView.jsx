import { useState } from 'react';
import FileDropZone from '../../../shared/ui/FileDropZone';
import { parseFasta } from '../import/fasta.js';
import { SCORING_PRESETS } from '../constants/scoring.js';
import { WEB_UNAVAILABLE_REASON } from '../engine/mafft.js';

const MAFFT_STRATEGIES = [
  { id: 'auto', label: 'Auto (--auto)' },
  { id: 'ginsi', label: 'G-INS-i (accurate, global)' },
  { id: 'linsi', label: 'L-INS-i (accurate, local)' },
  { id: 'einsi', label: 'E-INS-i (sequences with gaps)' },
  { id: 'fftns2', label: 'FFT-NS-2 (fast)' },
];

const READS_ACCEPT =
  '.fasta,.fa,.fna,.gb,.gbk,.ab1,.abi,.txt,application/octet-stream,text/plain';

const REF_ACCEPT = '.fasta,.fa,.gb,.gbk,application/octet-stream,text/plain';

export default function SetupView({
  reference,
  samples,
  settings,
  ui,
  filenameSuggestions,
  onImportFiles,
  onImportFastaText,
  onImportAlignedFasta,
  onImportReferenceFile,
  onSetReferenceFromSample,
  onSetReferenceSequence,
  onSetReferenceName,
  onUpdateSettings,
  onSetScoringPreset,
  onUpdateSampleMetadata,
  onApplyFilenameSuggestions,
  onRunAlignment,
  onRunMafftMsa,
  msa,
  msaRun,
}) {
  const [refPaste, setRefPaste] = useState('');
  const [samplePaste, setSamplePaste] = useState('');
  const [alignedPaste, setAlignedPaste] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [refSampleId, setRefSampleId] = useState('');
  const [refNameDraft, setRefNameDraft] = useState(reference?.name ?? '');
  // Keep draft in sync when reference identity changes (avoid effect setState).
  const [refNameSyncedFor, setRefNameSyncedFor] = useState(reference?.name ?? '');
  if ((reference?.name ?? '') !== refNameSyncedFor) {
    setRefNameSyncedFor(reference?.name ?? '');
    setRefNameDraft(reference?.name ?? '');
  }

  const busy = Boolean(ui.progress);
  const mafftAvail = Boolean(ui.engineAvailability?.mafft);
  const mafftDisabledReason =
    ui.engineAvailability?.mafftReason ||
    (!mafftAvail ? WEB_UNAVAILABLE_REASON : '');
  const canRunMafft = mafftAvail && !busy && samples.length >= 1;

  const useRefPaste = () => {
    const text = refPaste.trim();
    if (!text) return;
    const recs = parseFasta(text);
    const seq = recs[0]?.sequence || text.replace(/\s/g, '');
    const name = refNameDraft.trim() || recs[0]?.displayName || 'Reference';
    void onSetReferenceSequence(name, seq);
    setRefPaste('');
  };

  return (
    <div className="sa-setup">
      <section className="sa-step sa-step--primary sa-panel">
        <h2 className="sa-step__title">
          <span className="sa-step__num">1</span>
          Your reference DNA
        </h2>
        <p className="sa-callout">
          This is the sequence you compare everything against.
        </p>

        <label className="sa-field">
          <span className="sa-field__label">Reference name</span>
          <input
            type="text"
            className="lt-input"
            value={refNameDraft}
            onChange={(e) => setRefNameDraft(e.target.value)}
            onBlur={() => {
              if (reference && refNameDraft !== reference.name) {
                onSetReferenceName(refNameDraft.trim() || 'Reference');
              }
            }}
            placeholder="e.g. plasmid backbone"
            disabled={busy}
          />
        </label>

        {reference?.sequence ? (
          <p className="sa-step__success" role="status">
            Using <strong>{reference.name}</strong> · {reference.sequence.length} bp
          </p>
        ) : null}

        <div className="sa-step__actions">
          <div className="sa-step__action">
            <label className="sa-field">
              <span className="sa-field__label">Paste DNA or FASTA</span>
              <textarea
                className="lt-input sa-textarea"
                rows={4}
                value={refPaste}
                onChange={(e) => setRefPaste(e.target.value)}
                placeholder=">my_reference&#10;ACGT..."
                disabled={busy}
                data-tour="sa-import"
              />
            </label>
            <button
              type="button"
              className="lt-btn lt-btn--primary"
              disabled={!refPaste.trim() || busy}
              onClick={useRefPaste}
            >
              Use as reference
            </button>
          </div>

          <div className="sa-step__action">
            <span className="sa-field__label">Upload a reference file</span>
            <FileDropZone
              accept={REF_ACCEPT}
              multiple={false}
              title="FASTA or GenBank reference"
              formats="FASTA · GenBank"
              onFiles={(files) => {
                const file = files?.[0];
                if (file) void onImportReferenceFile(file);
              }}
              disabled={busy}
            />
          </div>

          <div className="sa-step__action">
            <label className="sa-field">
              <span className="sa-field__label">Pick from imported samples</span>
              <div className="sa-field__row">
                <select
                  className="lt-input"
                  value={refSampleId}
                  onChange={(e) => setRefSampleId(e.target.value)}
                  disabled={!samples.length || busy}
                >
                  <option value="">— select —</option>
                  {samples.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.displayName} ({(s.rawSequence || '').length} bp)
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="lt-btn lt-btn--secondary"
                  disabled={!refSampleId || busy}
                  onClick={() => onSetReferenceFromSample(refSampleId)}
                >
                  Use as reference
                </button>
              </div>
            </label>
          </div>
        </div>
      </section>

      <section className="sa-step sa-panel">
        <h2 className="sa-step__title">
          <span className="sa-step__num">2</span>
          Your sequencing reads
        </h2>
        <FileDropZone
          accept={READS_ACCEPT}
          multiple
          title="Drop AB1 or FASTA files"
          formats="AB1 · FASTA · GenBank"
          onFiles={onImportFiles}
          disabled={busy}
        />
        <p className="sa-meta">
          AB1 files are instrument files — Benchy reads them directly.
        </p>
        <label className="sa-field">
          <span className="sa-field__label">Paste FASTA (adds samples, not reference)</span>
          <textarea
            className="lt-input sa-textarea"
            rows={3}
            value={samplePaste}
            onChange={(e) => setSamplePaste(e.target.value)}
            placeholder=">read_1&#10;ACGT..."
            disabled={busy}
          />
        </label>
        <button
          type="button"
          className="lt-btn lt-btn--secondary"
          disabled={!samplePaste.trim() || busy}
          onClick={() => {
            onImportFastaText(samplePaste, { sourceFile: 'paste' });
            setSamplePaste('');
          }}
        >
          Add as samples
        </button>
      </section>

      <section className="sa-step sa-panel">
        <h2 className="sa-step__title">
          <span className="sa-step__num">3</span>
          How to compare
        </h2>
        <label className="sa-field">
          <span className="sa-field__label">Alignment mode</span>
          <select
            className="lt-input"
            value={settings.alignmentMode}
            onChange={(e) => onUpdateSettings({ alignmentMode: e.target.value })}
            disabled={busy}
          >
            <option value="global">Global — full sequences, end to end (default)</option>
            <option value="semi_global">
              Semi-global — best for partial Sanger reads (recommended for AB1)
            </option>
            <option value="local">Local — find the best matching region only</option>
          </select>
        </label>
        <label className="sa-field">
          <span className="sa-field__label">Trim before aligning</span>
          <select
            className="lt-input"
            value={settings.trimMode ?? 'none'}
            onChange={(e) => onUpdateSettings({ trimMode: e.target.value })}
            disabled={busy}
          >
            <option value="none">Don&apos;t trim</option>
            <option value="biopython-mott">Quality-based trim (Mott)</option>
            <option value="sliding-window">Sliding quality window</option>
            <option value="fixed">Clip fixed ends</option>
            <option value="manual">Manual intervals (per read on Quality tab)</option>
          </select>
        </label>
        {settings.trimMode === 'fixed' && (
          <div className="sa-field__row">
            <label className="sa-field sa-field--compact">
              <span className="sa-field__label">Clip 5′</span>
              <input
                type="number"
                className="lt-input"
                min={0}
                value={settings.trimFixedLeft ?? 20}
                onChange={(e) =>
                  onUpdateSettings({ trimFixedLeft: Number(e.target.value) })
                }
              />
            </label>
            <label className="sa-field sa-field--compact">
              <span className="sa-field__label">Clip 3′</span>
              <input
                type="number"
                className="lt-input"
                min={0}
                value={settings.trimFixedRight ?? 20}
                onChange={(e) =>
                  onUpdateSettings({ trimFixedRight: Number(e.target.value) })
                }
              />
            </label>
          </div>
        )}
        <button
          type="button"
          className="sa-link-btn"
          onClick={() => setShowAdvanced((v) => !v)}
        >
          {showAdvanced ? 'Hide' : 'Show'} advanced scoring
        </button>
        {showAdvanced && (
          <>
            <label className="sa-field">
              <span className="sa-field__label">Scoring preset</span>
              <select
                className="lt-input"
                value={settings.scoringPreset}
                onChange={(e) => onSetScoringPreset(e.target.value)}
                disabled={busy}
              >
                {Object.values(SCORING_PRESETS).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>
            <div className="sa-advanced-grid">
              {['match', 'mismatch', 'gapOpen', 'gapExtend'].map((key) => (
                <label key={key} className="sa-field sa-field--compact">
                  <span className="sa-field__label">{key}</span>
                  <input
                    type="number"
                    step="any"
                    className="lt-input"
                    value={settings.scores?.[key] ?? ''}
                    onChange={(e) =>
                      onUpdateSettings({
                        scores: {
                          ...settings.scores,
                          [key]: Number(e.target.value),
                          custom: true,
                        },
                      })
                    }
                  />
                </label>
              ))}
            </div>
          </>
        )}
      </section>

      <section className="sa-step sa-panel">
        <h2 className="sa-step__title">
          <span className="sa-step__num">4</span>
          Run
        </h2>
        <button
          type="button"
          className="lt-btn lt-btn--primary sa-run-btn"
          disabled={!reference || samples.length === 0 || busy}
          onClick={onRunAlignment}
          data-tour="sa-run"
        >
          Compare to reference
        </button>
        <div className="sa-mafft-block">
          <label className="sa-field">
            <span className="sa-field__label">Optional: MAFFT multi-sequence alignment</span>
            <select
              className="lt-input"
              value={settings.mafftStrategy ?? 'auto'}
              onChange={(e) => onUpdateSettings({ mafftStrategy: e.target.value })}
              disabled={!mafftAvail || busy}
            >
              {MAFFT_STRATEGIES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="lt-btn lt-btn--secondary sa-run-btn"
            disabled={!canRunMafft}
            title={!mafftAvail ? mafftDisabledReason : undefined}
            onClick={onRunMafftMsa}
            data-tour="sa-run-mafft"
          >
            Run MAFFT MSA
          </button>
          {ui.engineAvailability?.mafftVersion && (
            <p className="sa-meta">{ui.engineAvailability.mafftVersion}</p>
          )}
          {msaRun?.finishedAt && (
            <p className="sa-meta" role="status">
              Last MAFFT run {new Date(msaRun.finishedAt).toLocaleString()}
              {msa?.sequenceCount != null ? ` · ${msa.sequenceCount} seqs` : ''}
            </p>
          )}
        </div>
        {ui.progress && (
          <p className="sa-progress" role="status">
            {ui.progress.label} ({ui.progress.done}/{ui.progress.total})
          </p>
        )}
      </section>

      {(ui.warnings?.length > 0 || !ui.engineAvailability?.mafft) && (
        <section className="sa-panel sa-warnings">
          <h2 className="sa-panel__title">Warnings</h2>
          <ul className="sa-warnings__list">
            {!ui.engineAvailability?.mafft && (
              <li>{ui.engineAvailability?.mafftReason ?? WEB_UNAVAILABLE_REASON}</li>
            )}
            {(ui.warnings ?? []).map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </section>
      )}

      {filenameSuggestions?.length > 0 && (
        <section className="sa-panel">
          <h2 className="sa-panel__title">Filename metadata suggestions</h2>
          <p className="sa-meta">
            Patterns matched group/colony fields — apply only after review.
          </p>
          <ul className="sa-suggestions">
            {filenameSuggestions.map((s) => (
              <li key={s.file}>
                <code>{s.file}</code>
                {s.suggestion?.group != null && ` · group ${s.suggestion.group}`}
                {s.suggestion?.colony != null && ` · colony ${s.suggestion.colony}`}
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="lt-btn lt-btn--secondary"
            onClick={() => onApplyFilenameSuggestions(true)}
          >
            Apply suggestions to imported samples
          </button>
        </section>
      )}

      <section className="sa-panel">
        <h2 className="sa-panel__title">Already aligned? Import gapped FASTA</h2>
        <p className="sa-meta">Skips realignment — reference row should be first.</p>
        <textarea
          className="lt-input sa-textarea"
          rows={3}
          value={alignedPaste}
          onChange={(e) => setAlignedPaste(e.target.value)}
          placeholder="Gapped multi-FASTA (reference row first)"
          disabled={busy}
        />
        <button
          type="button"
          className="lt-btn lt-btn--secondary"
          disabled={!alignedPaste.trim() || busy}
          onClick={() => {
            onImportAlignedFasta(alignedPaste);
            setAlignedPaste('');
          }}
        >
          Import aligned FASTA
        </button>
      </section>

      <section className="sa-panel sa-table-panel">
        <h2 className="sa-panel__title">Samples ({samples.length})</h2>
        {samples.length === 0 ? (
          <p className="sa-empty">Import reads in step 2 to populate this table.</p>
        ) : (
          <div className="sa-table-wrap">
            <table className="sa-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Format</th>
                  <th>Length</th>
                  <th>Q20</th>
                  <th>Traces</th>
                  <th>Parse</th>
                  <th>Group</th>
                  <th>Colony ID</th>
                  <th>Kind</th>
                </tr>
              </thead>
              <tbody>
                {samples.map((s) => (
                  <tr key={s.id}>
                    <td>{s.displayName}</td>
                    <td className="sa-meta-cell">{s.inputFormat ?? 'fasta'}</td>
                    <td className="sa-num">{(s.rawSequence || '').length}</td>
                    <td className="sa-num">
                      {s.rawQualityMetrics?.q20Fraction != null
                        ? `${(s.rawQualityMetrics.q20Fraction * 100).toFixed(0)}%`
                        : '—'}
                    </td>
                    <td className="sa-meta-cell">{s.hasTrace ? 'yes' : 'no'}</td>
                    <td className="sa-meta-cell">
                      {s.inputFormat === 'ab1'
                        ? s.parseOk === false
                          ? 'fail'
                          : s.parseWarnings?.length
                            ? 'warn'
                            : 'ok'
                        : '—'}
                    </td>
                    <td>
                      <input
                        className="lt-input sa-table-input"
                        value={s.group ?? ''}
                        onChange={(e) =>
                          onUpdateSampleMetadata(s.id, { group: e.target.value })
                        }
                      />
                    </td>
                    <td>
                      <input
                        className="lt-input sa-table-input"
                        value={s.colonyId ?? ''}
                        onChange={(e) =>
                          onUpdateSampleMetadata(s.id, { colonyId: e.target.value })
                        }
                      />
                    </td>
                    <td className="sa-meta-cell">
                      {s.readKind ?? '—'}
                      {s.hasTrace ? ' · trace' : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
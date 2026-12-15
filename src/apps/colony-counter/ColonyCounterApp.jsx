import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useColonyCounter } from './hooks/useColonyCounter';
import Sidebar from './components/Sidebar';
import Workspace from './components/Workspace';
import BatchSummary from './components/BatchSummary';
import IOSInstallBanner from './components/IOSInstallBanner';
import SessionNameEditor from './components/SessionNameEditor';
import { useToolSnapshot } from '../../shared/persistence/useToolSnapshot';
import PipelineStagesViewer from './components/PipelineStagesViewer';
import {
  isAutoCountAvailable,
  isGroundTruthSaveAvailable,
  isMaskComplete,
  requestAutoCount,
  requestSuggestDish,
  saveGroundTruthFixture,
} from './utils/autoCountClient';
import ToolHeader from '../../shared/ui/ToolHeader';
import ToolActionBar from '../../shared/ui/ToolActionBar';
import LtTabs from '../../shared/ui/LtTabs';
import './colony-counter.css';
import '../../shared/image/image-import.css';

const CC_TABS = [
  { id: 'marking', label: 'Mark Colonies' },
  { id: 'summary', label: 'Batch Summary' },
];

export default function ColonyCounterApp({ instanceId, isActive, initialState = null }) {
  const [viewTab, setViewTab] = useState('marking');
  const [autoCountBusy, setAutoCountBusy] = useState(false);
  const [autoCountDone, setAutoCountDone] = useState(false);
  const [autoCountError, setAutoCountError] = useState(null);
  const [autoCountByType, setAutoCountByType] = useState(null);
  const [interactionMode, setInteractionMode] = useState('mark');
  const [masksByPlate, setMasksByPlate] = useState({});
  const [draftPolygon, setDraftPolygon] = useState([]);
  const [suggestBusy, setSuggestBusy] = useState(false);
  const [debugStages, setDebugStages] = useState(null);
  const [debugBusy, setDebugBusy] = useState(false);
  const [gtDensity, setGtDensity] = useState('moderate');
  const [gtBusy, setGtBusy] = useState(false);
  const [gtToast, setGtToast] = useState(null);

  const {
    dots,
    categories,
    activeCategory,
    setActiveCategory,
    categoryCounts,
    updateCategoryLabel,
    updateCategoryColor,
    addCategory,
    deleteCategory,
    dotRadius,
    setDotRadius,
    opacity,
    setOpacity,
    image,
    loadingImage,
    loadingLabel,
    uploadError,
    dismissUploadError,
    addPlatesFromFiles,
    addDot,
    removeDot,
    moveDot,
    applyAutoColonies,
    getAnalysisPayload,
    clearAll,
    findDotAt,
    undo,
    redo,
    exportImage,
    canUndo,
    canRedo,
    colonyCount,
    dilutionMode,
    setDilutionMode,
    dilutionExponent,
    setDilutionExponent,
    customDilution,
    setCustomDilution,
    volumeMl,
    setVolumeMl,
    sessionName,
    isDirty,
    showSavedFlash,
    saveSession,
    openSession,
    handleSessionFileSelected,
    sessionFileInputRef,
    addPlateFileInputRef,
    handleAddPlateFilesSelected,
    openAddPlatePicker,
    remindSavePulse,
    handleSessionNameChange,
    getSnapshot,
    plates,
    activePlateId,
    switchToPlate,
    renamePlate,
    removePlate,
    goToPrevPlate,
    goToNextPlate,
    canPrevPlate,
    canNextPlate,
    plateMeta,
    updatePlateMeta,
  } = useColonyCounter(instanceId, isActive, initialState);

  const getToolSnapshot = useCallback(
    () => (plates.length > 0 || image ? getSnapshot() : undefined),
    [plates.length, image, getSnapshot]
  );
  useToolSnapshot(instanceId, 'colony-counter', getToolSnapshot);

  const maskKey = activePlateId || 'default';
  const currentMask = masksByPlate[maskKey] || null;
  const maskReady = isMaskComplete(currentMask);
  const currentMaskRef = useRef(currentMask);
  currentMaskRef.current = currentMask;

  const setCurrentMask = useCallback(
    (next) => {
      setMasksByPlate((prev) => {
        const value = typeof next === 'function' ? next(prev[maskKey] || null) : next;
        return { ...prev, [maskKey]: value };
      });
      setAutoCountDone(false);
      setAutoCountError(null);
    },
    [maskKey]
  );

  useEffect(() => {
    setDraftPolygon([]);
    setInteractionMode('mark');
    setAutoCountDone(false);
    setAutoCountByType(null);
  }, [activePlateId]);

  useEffect(() => {
    if (interactionMode !== 'mask-polygon') return undefined;
    const onKey = (e) => {
      if (e.key === 'Enter' && draftPolygon.length >= 3) {
        e.preventDefault();
        setCurrentMask({ type: 'polygon', points: [...draftPolygon] });
        setDraftPolygon([]);
        setInteractionMode('mark');
      } else if (e.key === 'Escape') {
        setDraftPolygon([]);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [interactionMode, draftPolygon, setCurrentMask]);

  const handleAutoCount = useCallback(async () => {
    if (!image?.src || autoCountBusy) return;
    if (!isAutoCountAvailable()) {
      setAutoCountError('Auto Count is available in the Benchy desktop app only.');
      return;
    }
    if (!maskReady) {
      setAutoCountError('Draw a Mask Area before running Auto Count.');
      setInteractionMode('mask-ellipse');
      return;
    }
    if (dots.length > 0) {
      const ok = window.confirm(
        `Replace ${dots.length} existing marker${dots.length === 1 ? '' : 's'} with Auto Count results?`
      );
      if (!ok) return;
    }
    setAutoCountBusy(true);
    setAutoCountError(null);
    try {
      const analysis = getAnalysisPayload?.() || null;
      const maskToUse = currentMaskRef.current;
      if (!isMaskComplete(maskToUse)) {
        setAutoCountError('Draw a Mask Area before running Auto Count.');
        setInteractionMode('mask-ellipse');
        return;
      }
      const result = await requestAutoCount(image.src, maskToUse, image.name || 'plate.png', {
        analysisBase64: analysis?.analysisBase64 || null,
        naturalWidth: image.naturalWidth,
        naturalHeight: image.naturalHeight,
        displayWidth: image.displayWidth,
        displayHeight: image.displayHeight,
      });
      applyAutoColonies(result.colonies || [], { imagingMode: result.imagingMode });
      setAutoCountByType(
        result.imagingMode === 'gelbox_grayscale' ? null : result.countByType || null
      );
      setAutoCountDone(true);
      setInteractionMode('mark');
    } catch (err) {
      setAutoCountError(err?.message || 'Auto Count failed');
      setAutoCountDone(false);
    } finally {
      setAutoCountBusy(false);
    }
  }, [image, autoCountBusy, dots.length, applyAutoColonies, maskReady, getAnalysisPayload]);

  const handleShowStages = useCallback(async () => {
    if (!image?.src || !maskReady || debugBusy) return;
    if (!isAutoCountAvailable()) {
      setAutoCountError('Processing stages are available in the Benchy desktop app only.');
      return;
    }
    setDebugBusy(true);
    setAutoCountError(null);
    try {
      // Same pipeline run returns colonies + stages (not a separate mismatch-prone re-count).
      const analysis = getAnalysisPayload?.() || null;
      const maskToUse = currentMaskRef.current;
      if (!isMaskComplete(maskToUse)) {
        setAutoCountError('Draw a Mask Area before running Auto Count.');
        return;
      }
      const result = await requestAutoCount(image.src, maskToUse, image.name || 'plate.png', {
        debug: true,
        analysisBase64: analysis?.analysisBase64 || null,
        naturalWidth: image.naturalWidth,
        naturalHeight: image.naturalHeight,
        displayWidth: image.displayWidth,
        displayHeight: image.displayHeight,
      });
      if (!result.stages?.length) {
        setAutoCountError('Debug run returned no stages.');
        return;
      }
      applyAutoColonies(result.colonies || [], { imagingMode: result.imagingMode });
      setAutoCountByType(
        result.imagingMode === 'gelbox_grayscale' ? null : result.countByType || null
      );
      setAutoCountDone(true);
      setDebugStages(result.stages);
      setInteractionMode('mark');
    } catch (err) {
      setAutoCountError(err?.message || 'Failed to load processing stages');
    } finally {
      setDebugBusy(false);
    }
  }, [image, maskReady, debugBusy, applyAutoColonies, getAnalysisPayload]);

  const handleSuggestDish = useCallback(async () => {
    if (!image?.src || suggestBusy) return;
    setSuggestBusy(true);
    setAutoCountError(null);
    try {
      // Always detect on the display preview so the ellipse matches the canvas.
      const suggestion = await requestSuggestDish(image.src, image.name || 'plate.png');
      if (!suggestion) {
        setAutoCountError('Could not detect a dish edge — draw an ellipse or polygon manually.');
        return;
      }
      setCurrentMask(suggestion);
      setDraftPolygon([]);
      setInteractionMode('mark');
      setAutoCountError(null);
    } catch (err) {
      setAutoCountError(err?.message || 'Dish detection failed');
    } finally {
      setSuggestBusy(false);
    }
  }, [image, suggestBusy, setCurrentMask]);

  const canSaveGroundTruth =
    isGroundTruthSaveAvailable() &&
    interactionMode === 'mark' &&
    !!image &&
    maskReady &&
    dots.length > 0 &&
    viewTab === 'marking';

  const handleSaveGroundTruth = useCallback(async () => {
    if (!canSaveGroundTruth || gtBusy) return;
    setGtBusy(true);
    setGtToast(null);
    setAutoCountError(null);
    try {
      const plateName =
        plateMeta?.sampleName?.trim() ||
        image?.name?.replace(/\.[^.]+$/, '') ||
        `plate-${activePlateId || '1'}`;
      const result = await saveGroundTruthFixture({
        imageSrc: image.src,
        plateName,
        count: dots.length,
        mask: currentMask,
        density: gtDensity,
        notes: 'Manual count from Benchy Colony Counter',
      });
      setGtToast(
        `Ground truth saved → ${result.relativePath || result.folderName} (${dots.length} markers, ${gtDensity})`
      );
      window.setTimeout(() => setGtToast(null), 5000);
    } catch (err) {
      setAutoCountError(err?.message || 'Failed to save ground truth');
    } finally {
      setGtBusy(false);
    }
  }, [
    canSaveGroundTruth,
    gtBusy,
    plateMeta,
    image,
    activePlateId,
    dots.length,
    currentMask,
    gtDensity,
  ]);

  const typeHint = useMemo(() => {
    if (!autoCountByType) return null;
    const { yeast = 0, contaminant = 0, uncertain = 0 } = autoCountByType;
    return `Yeast ${yeast} · Contaminant ${contaminant} · Uncertain ${uncertain}`;
  }, [autoCountByType]);

  const plateHint =
    plates.length > 1
      ? `Plate ${(plates.findIndex((p) => p.id === activePlateId) + 1) || 1}/${plates.length} · ${colonyCount} colonies`
      : image
        ? `${colonyCount} colonies`
        : 'Upload one or more plate images to begin';

  return (
    <div className="colony-counter app">
      <IOSInstallBanner />
      <ToolHeader title="Colony Counter">
        <SessionNameEditor
          sessionName={sessionName}
          onSessionNameChange={handleSessionNameChange}
          isDirty={isDirty}
          showSavedFlash={showSavedFlash}
        />
      </ToolHeader>

      <LtTabs
        tabs={CC_TABS}
        activeId={viewTab}
        onChange={setViewTab}
        ariaLabel="Colony Counter views"
      />

      <ToolActionBar hint={typeHint ? `${plateHint} · ${typeHint}` : plateHint}>
        <button
          type="button"
          className={`lt-btn lt-btn--primary${remindSavePulse ? ' cc-save-pulse' : ''}`}
          onClick={saveSession}
          disabled={!image && plates.length === 0}
          title="Export this colony session as a .benchy file (Ctrl+S). Workspace autosave is separate — use Save Project in the top bar."
        >
          Export Session File
        </button>
        <button
          type="button"
          className="lt-btn"
          onClick={openSession}
          title="Open a colony .benchy or legacy .colonycount file (Ctrl+O)"
        >
          Open Session File
        </button>
        <button
          type="button"
          className="lt-btn"
          onClick={openAddPlatePicker}
          title="Add more plate images to this batch"
        >
          Add Plates
        </button>
        <button
          type="button"
          className="lt-btn"
          onClick={exportImage}
          disabled={!image}
          data-tour="cc-export"
          title="Download annotated plate image"
        >
          Save Image
        </button>
        <button
          type="button"
          className={`lt-btn${interactionMode.startsWith('mask') ? ' lt-btn--primary' : ''}`}
          onClick={() => {
            setInteractionMode((m) => (m === 'mask-ellipse' ? 'mark' : 'mask-ellipse'));
            setDraftPolygon([]);
          }}
          disabled={!image}
          title="Draw an ellipse mask over the dish (required before Auto Count)"
        >
          Mask Area
        </button>
        <button
          type="button"
          className={`lt-btn${interactionMode === 'mask-polygon' ? ' lt-btn--primary' : ''}`}
          onClick={() => {
            setInteractionMode((m) => (m === 'mask-polygon' ? 'mark' : 'mask-polygon'));
            setDraftPolygon([]);
          }}
          disabled={!image}
          title="Draw a freehand polygon mask (click points; Enter or click first point to close)"
        >
          Polygon Mask
        </button>
        <button
          type="button"
          className="lt-btn"
          onClick={handleSuggestDish}
          disabled={!image || suggestBusy || !isAutoCountAvailable()}
          title="Suggest a circular dish mask — then drag handles to scale"
        >
          {suggestBusy ? 'Detecting…' : 'Detect Dish'}
        </button>
        <button
          type="button"
          className="lt-btn"
          onClick={() => {
            setCurrentMask(null);
            setDraftPolygon([]);
            setAutoCountDone(false);
          }}
          disabled={!image || (!currentMask && !draftPolygon.length)}
          title="Clear counting mask"
        >
          Clear Mask
        </button>
        <button
          type="button"
          className="lt-btn lt-btn--primary"
          onClick={handleAutoCount}
          disabled={!image || autoCountBusy || !maskReady}
          title={
            !isAutoCountAvailable()
              ? 'Auto Count is available in the Benchy desktop app only'
              : !maskReady
                ? 'Draw a Mask Area first'
                : 'Detect colonies inside the mask (desktop)'
          }
        >
          {autoCountBusy ? 'Counting Colonies…' : autoCountDone ? 'Recount' : 'Auto Count'}
        </button>
        <button
          type="button"
          className="lt-btn"
          onClick={handleShowStages}
          disabled={!image || !maskReady || debugBusy || !isAutoCountAvailable()}
          title="Run Auto Count with pipeline stage images from the same pass"
        >
          {debugBusy ? 'Loading Stages…' : 'Show Processing Stages'}
        </button>
        {canSaveGroundTruth && (
          <>
            <label className="cc-gt-density" title="Density label for the accuracy harness">
              <span>Density</span>
              <select
                className="lt-input"
                value={gtDensity}
                onChange={(e) => setGtDensity(e.target.value)}
                disabled={gtBusy}
              >
                <option value="sparse">sparse</option>
                <option value="moderate">moderate</option>
                <option value="dense">dense</option>
                <option value="mixed">mixed</option>
              </select>
            </label>
            <button
              type="button"
              className="lt-btn"
              onClick={handleSaveGroundTruth}
              disabled={gtBusy}
              title="Write this plate’s image, mask, and manual marker count into tests/fixtures for the accuracy harness"
            >
              {gtBusy ? 'Saving…' : 'Save as Ground Truth'}
            </button>
          </>
        )}
        <button
          type="button"
          className="lt-btn lt-btn--danger"
          onClick={clearAll}
          disabled={!image}
        >
          Clear All
        </button>
      </ToolActionBar>

      {gtToast && (
        <div className="cc-gt-toast" role="status">
          <span>{gtToast}</span>
          <button type="button" className="lt-btn lt-btn--small" onClick={() => setGtToast(null)}>
            Dismiss
          </button>
        </div>
      )}

      {interactionMode.startsWith('mask') && (
        <div className="cc-mask-hint" role="status">
          {interactionMode === 'mask-ellipse'
            ? 'Drag on the plate to draw an ellipse, or drag the blue handles to resize an existing mask. Yellow center moves it.'
            : 'Click to place polygon vertices. Click near the first point or press Enter to close.'}
        </div>
      )}

      {interactionMode === 'mark' && currentMask?.type === 'ellipse' && (
        <div className="cc-mask-hint" role="status">
          Dish mask: drag blue handles to scale/resize, yellow center to move. Scroll over the rim to scale.
        </div>
      )}

      {autoCountError && (
        <div className="cc-auto-count-error" role="alert">
          <span>{autoCountError}</span>
          <button type="button" className="lt-btn lt-btn--small" onClick={() => setAutoCountError(null)}>
            Dismiss
          </button>
        </div>
      )}

      {debugStages && (
        <PipelineStagesViewer stages={debugStages} onClose={() => setDebugStages(null)} />
      )}

      <input
        ref={sessionFileInputRef}
        type="file"
        accept=".benchy,.labtools,.colonycount"
        className="cc-hidden-input"
        onChange={handleSessionFileSelected}
      />
      <input
        ref={addPlateFileInputRef}
        type="file"
        accept="image/*,.tif,.tiff"
        multiple
        className="cc-hidden-input"
        onChange={handleAddPlateFilesSelected}
      />

      <div className="app__body app-layout">
        {viewTab === 'summary' ? (
          <div className="cc-batch-summary-wrap">
            <BatchSummary plates={plates} sessionName={sessionName} />
          </div>
        ) : (
          <>
            <Sidebar
              colonyCount={colonyCount}
              categories={categories}
              activeCategory={activeCategory}
              categoryCounts={categoryCounts}
              dots={dots}
              onSelectCategory={setActiveCategory}
              onUpdateCategoryLabel={updateCategoryLabel}
              onUpdateCategoryColor={updateCategoryColor}
              onAddCategory={addCategory}
              onDeleteCategory={deleteCategory}
              dilutionMode={dilutionMode}
              setDilutionMode={setDilutionMode}
              dilutionExponent={dilutionExponent}
              setDilutionExponent={setDilutionExponent}
              customDilution={customDilution}
              setCustomDilution={setCustomDilution}
              volumeMl={volumeMl}
              setVolumeMl={setVolumeMl}
              dotRadius={dotRadius}
              setDotRadius={setDotRadius}
              opacity={opacity}
              setOpacity={setOpacity}
              canUndo={canUndo}
              canRedo={canRedo}
              onUndo={undo}
              onRedo={redo}
              hasImage={!!image}
              plateMeta={plateMeta}
              onPlateMetaChange={updatePlateMeta}
              plateCount={plates.length}
            />
            <div className="workspace-area">
              <Workspace
                image={image}
                loadingImage={loadingImage}
                loadingLabel={loadingLabel}
                uploadError={uploadError}
                onDismissUploadError={dismissUploadError}
                dots={dots}
                opacity={opacity}
                onUpload={addPlatesFromFiles}
                onAddDot={addDot}
                onRemoveDot={removeDot}
                onMoveDot={moveDot}
                findDotAt={findDotAt}
                activePlateId={activePlateId}
                plates={plates}
                onSelectPlate={switchToPlate}
                onRenamePlate={renamePlate}
                onRemovePlate={removePlate}
                onPrevPlate={goToPrevPlate}
                onNextPlate={goToNextPlate}
                onAddPlates={openAddPlatePicker}
                canPrevPlate={canPrevPlate}
                canNextPlate={canNextPlate}
                isActive={isActive}
                interactionMode={interactionMode}
                mask={currentMask}
                draftPolygon={draftPolygon}
                onMaskChange={setCurrentMask}
                onDraftPolygonChange={setDraftPolygon}
              />
            </div>
          </>
        )}
      </div>
    </div>
  );
}

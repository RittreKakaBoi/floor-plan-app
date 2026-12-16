import { CheckCircle2, AlertCircle } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { BearingPlotterModal } from './components/BearingPlotterModal';
import {
  FloorPlanCanvas,
  type FloorPlanCanvasHandle,
} from './components/canvas/FloorPlanCanvas';
import { CanvasHud } from './components/CanvasHud';
import { LeftToolbar } from './components/LeftToolbar';
import { RightPropertiesPanel } from './components/RightPropertiesPanel';
import { RotateControlBar, type RotationSnapStep } from './components/RotateControlBar';
import { TopBar } from './components/TopBar';
import { useFloorPlanStore } from './hooks/useFloorPlanStore';
import type { GeneratedBlockSpec, LotBoundaryItem, Point2D } from './types/floorplan';
import { generateBlockFromPrompt } from './utils/blockGenerator';
import {
  computePolygonArea,
  createId,
  formatArea,
  getWallLength,
  normalizeAngle,
  updateWallByLengthAndAngle,
} from './utils/geometry';
import { downloadJsonFile, parseAndValidateFloorPlan } from './utils/serialization';

interface ToastState {
  id: number;
  kind: 'success' | 'error';
  message: string;
}

interface BearingModalState {
  open: boolean;
  editingLot: LotBoundaryItem | null;
}

export function App() {
  const {
    state,
    items,
    selectedIds,
    selectedItems,
    canUndo,
    canRedo,
    setTool,
    selectItems,
    toggleSelectItem,
    addSelectItems,
    selectAll,
    setPlanName,
    toggleSnap,
    toggleObjectSnap,
    toggleDimensions,
    addItem,
    updateItemCommit,
    updateItemLive,
    replaceItemsLive,
    translateItemsCommit,
    commitLiveSnapshot,
    deleteItems,
    duplicateItems,
    rotateItems,
    undo,
    redo,
    loadPlan,
    clearPlan,
    loadSample,
  } = useFloorPlanStore();

  const canvasRef = useRef<FloorPlanCanvasHandle>(null);
  const labelInputRef = useRef<HTMLInputElement>(null);
  const [scale, setScale] = useState(1);
  const [cursorMeters, setCursorMeters] = useState<Point2D | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [pendingGeneratedBlock, setPendingGeneratedBlock] = useState<GeneratedBlockSpec | null>(
    null
  );
  const [isRotateBarOpen, setIsRotateBarOpen] = useState(false);
  const [rotateBasePoint, setRotateBasePoint] = useState<Point2D | null>(null);
  const [liveRotateDelta, setLiveRotateDelta] = useState<number | null>(null);
  const [rotationSnapStep, setRotationSnapStep] = useState<RotationSnapStep>(15);
  const [bearingModal, setBearingModal] = useState<BearingModalState>({
    open: false,
    editingLot: null,
  });

  const showToast = useCallback((kind: 'success' | 'error', message: string) => {
    const id = Date.now();
    setToast({ id, kind, message });
    window.setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 3200);
  }, []);

  const handleCloseRotateBar = useCallback(() => {
    canvasRef.current?.cancelRotatePreview();
    setIsRotateBarOpen(false);
    setRotateBasePoint(null);
    setLiveRotateDelta(null);
  }, []);

  const handleToggleRotateBar = useCallback(() => {
    if (isRotateBarOpen) {
      handleCloseRotateBar();
    } else if (selectedIds.length > 0) {
      canvasRef.current?.cancelActiveDraft();
      setTool('select');
      setRotateBasePoint(null);
      setLiveRotateDelta(null);
      setIsRotateBarOpen(true);
    }
  }, [handleCloseRotateBar, isRotateBarOpen, selectedIds.length, setTool]);

  const handleResetRotateBasePoint = useCallback(() => {
    canvasRef.current?.cancelRotatePreview();
    setRotateBasePoint(null);
    setLiveRotateDelta(null);
  }, []);

  const handleSelectTool = useCallback(
    (tool: Parameters<typeof setTool>[0]) => {
      if (isRotateBarOpen) {
        handleCloseRotateBar();
      }
      canvasRef.current?.cancelActiveDraft();
      setTool(tool);
    },
    [handleCloseRotateBar, isRotateBarOpen, setTool]
  );

  const handleRotateSelectedByDelta = useCallback(
    (deltaDeg: number) => {
      if (selectedIds.length === 0 || !Number.isFinite(deltaDeg) || deltaDeg === 0) return;
      // Restore any uncommitted live mouse sweep before applying exact numeric angle around pivot
      canvasRef.current?.cancelRotatePreview();
      setLiveRotateDelta(null);
      rotateItems(selectedIds, deltaDeg, rotateBasePoint ?? undefined);
      const sign = deltaDeg > 0 ? '+' : '';
      const pivotNote = rotateBasePoint ? ' around base point' : '';
      showToast(
        'success',
        `Rotated ${selectedIds.length > 1 ? `${selectedIds.length} objects` : 'object'} by ${sign}${deltaDeg}°${pivotNote}`
      );
    },
    [rotateBasePoint, rotateItems, selectedIds, showToast]
  );

  const handleCommitBasePointRotate = useCallback(
    (deltaDeg: number) => {
      setRotateBasePoint(null);
      setLiveRotateDelta(null);
      setIsRotateBarOpen(false);
      const sign = deltaDeg > 0 ? '+' : '';
      showToast(
        'success',
        `Rotated ${selectedIds.length > 1 ? `${selectedIds.length} objects` : 'object'} by ${sign}${deltaDeg}° around base point`
      );
    },
    [selectedIds.length, showToast]
  );

  const handleSetSelectedAbsoluteAngle = useCallback(
    (targetDeg: number) => {
      if (selectedItems.length !== 1) return;
      const target = selectedItems[0];
      const normalized = normalizeAngle(targetDeg);
      updateItemCommit(target.id, (prev) => {
        if (prev.type === 'wall') {
          return updateWallByLengthAndAngle(prev, getWallLength(prev), normalized);
        }
        if (
          prev.type === 'door' ||
          prev.type === 'window' ||
          prev.type === 'furniture' ||
          prev.type === 'room-label'
        ) {
          return { ...prev, rotation: normalized };
        }
        return prev;
      });
      showToast('success', `Set rotation to ${normalized}°`);
    },
    [selectedItems, showToast, updateItemCommit]
  );

  const handleGenerateBlock = useCallback(
    (prompt: string) => {
      const spec = generateBlockFromPrompt(prompt);
      setPendingGeneratedBlock(spec);
      canvasRef.current?.cancelActiveDraft();
      setTool('furniture-custom');
      showToast(
        'success',
        `Generated "${spec.label}" (${spec.width.toFixed(2)} × ${spec.height.toFixed(2)} m) — click canvas to place`
      );
    },
    [setTool, showToast]
  );

  const handleOpenBearingPlotter = useCallback((editingLot?: LotBoundaryItem | null) => {
    canvasRef.current?.cancelActiveDraft();
    setBearingModal({ open: true, editingLot: editingLot ?? null });
  }, []);

  const handlePlotBearingLot = useCallback(
    (payload: {
      editingId?: string;
      label: string;
      points: Point2D[];
      showBearings: boolean;
    }) => {
      const area = computePolygonArea(payload.points);
      if (payload.editingId) {
        updateItemCommit(payload.editingId, (item) =>
          item.type === 'lot-boundary'
            ? {
                ...item,
                label: payload.label,
                points: payload.points,
                showBearings: payload.showBearings,
                showEdgeLengths: true,
                showArea: true,
              }
            : item
        );
        const updatedItems = items.map((item) =>
          item.id === payload.editingId && item.type === 'lot-boundary'
            ? {
                ...item,
                label: payload.label,
                points: payload.points,
                showBearings: payload.showBearings,
                showEdgeLengths: true,
                showArea: true,
              }
            : item
        );
        setBearingModal({ open: false, editingLot: null });
        window.setTimeout(() => {
          canvasRef.current?.fitToView(updatedItems);
        }, 50);
        showToast('success', `Updated "${payload.label}" (${formatArea(area)})`);
        return;
      }

      const newLot: LotBoundaryItem = {
        id: createId('lot'),
        type: 'lot-boundary',
        label: payload.label,
        points: payload.points,
        showEdgeLengths: true,
        showArea: true,
        showBearings: payload.showBearings,
      };
      addItem(newLot, true);
      setTool('select');
      setBearingModal({ open: false, editingLot: null });
      const nextItems = [...items, newLot];
      window.setTimeout(() => {
        canvasRef.current?.fitToView(nextItems);
      }, 50);
      showToast('success', `Plotted "${payload.label}" (${formatArea(area)})`);
    },
    [addItem, items, setTool, showToast, updateItemCommit]
  );

  // Global keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (bearingModal.open) {
        if (e.key === 'Escape') {
          e.preventDefault();
          setBearingModal({ open: false, editingLot: null });
        }
        return;
      }

      const target = e.target as HTMLElement | null;
      const isEditingInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);

      // Ctrl/Cmd shortcuts when not typing in an input
      if ((e.ctrlKey || e.metaKey) && !isEditingInput) {
        const key = e.key.toLowerCase();
        if (key === 'z' && !e.shiftKey) {
          e.preventDefault();
          undo();
          return;
        }
        if ((key === 'z' && e.shiftKey) || key === 'y') {
          e.preventDefault();
          redo();
          return;
        }
        if (key === 'a') {
          e.preventDefault();
          selectAll();
          return;
        }
        if (key === 'd' && selectedIds.length > 0) {
          e.preventDefault();
          duplicateItems(selectedIds);
          return;
        }
      }

      if (e.key === 'Escape' && isRotateBarOpen) {
        e.preventDefault();
        handleCloseRotateBar();
        return;
      }

      if (isEditingInput) return;

      if (e.key === 'Escape') {
        canvasRef.current?.cancelActiveDraft();
        if (state.activeTool !== 'select') {
          handleSelectTool('select');
        } else {
          selectItems([]);
        }
        return;
      }

      if (e.key === 'Enter' && state.activeTool === 'lot-boundary') {
        e.preventDefault();
        canvasRef.current?.finishLotDraft();
        return;
      }

      if (e.key === 'Backspace' && state.activeTool === 'lot-boundary') {
        if (canvasRef.current?.popLotDraftVertex()) {
          e.preventDefault();
          return;
        }
      }

      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedIds.length > 0) {
        e.preventDefault();
        deleteItems(selectedIds);
        return;
      }

      switch (e.key.toLowerCase()) {
        case 'v':
          handleSelectTool('select');
          break;
        case 'w':
          handleSelectTool('wall');
          break;
        case 'l':
          handleSelectTool('lot-boundary');
          break;
        case 'd':
          handleSelectTool('door');
          break;
        case 'n':
          handleSelectTool('window');
          break;
        case 't':
          handleSelectTool('room-label');
          break;
        case '1':
          handleSelectTool('furniture-bed');
          break;
        case '2':
          handleSelectTool('furniture-table');
          break;
        case '3':
          handleSelectTool('furniture-sofa');
          break;
        case '4':
          handleSelectTool('furniture-counter');
          break;
        case '5':
          handleSelectTool('furniture-sink');
          break;
        case '6':
          handleSelectTool('furniture-stove');
          break;
        case '7':
          handleSelectTool('furniture-fridge');
          break;
        case 'g':
          toggleSnap();
          break;
        case 'o':
          toggleObjectSnap();
          break;
        case 'r':
          if (selectedIds.length > 0) {
            rotateItems(selectedIds, e.shiftKey ? -90 : 90);
          }
          break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    bearingModal.open,
    deleteItems,
    duplicateItems,
    handleCloseRotateBar,
    handleSelectTool,
    isRotateBarOpen,
    redo,
    rotateItems,
    selectAll,
    selectItems,
    selectedIds,
    state.activeTool,
    toggleObjectSnap,
    toggleSnap,
    undo,
  ]);

  const handleSaveJson = useCallback(() => {
    downloadJsonFile(state.planName, items);
    showToast('success', `Saved "${state.planName}" as JSON`);
  }, [items, showToast, state.planName]);

  const handleLoadJsonFile = useCallback(
    async (file: File) => {
      try {
        const text = await file.text();
        const parsed = parseAndValidateFloorPlan(text);
        if (!parsed.ok) {
          showToast('error', parsed.error);
          return;
        }
        loadPlan(parsed.doc.name, parsed.doc.items);
        window.setTimeout(() => {
          canvasRef.current?.fitToView(parsed.doc.items);
        }, 40);
        showToast('success', `Loaded "${parsed.doc.name}" (${parsed.doc.items.length} items)`);
      } catch {
        showToast('error', 'Unable to read the selected file.');
      }
    },
    [loadPlan, showToast]
  );

  const handleExportPng = useCallback(() => {
    const ok = canvasRef.current?.exportPng(state.planName);
    if (ok) {
      showToast('success', `Exported "${state.planName}.png" (2× HiDPI)`);
    } else {
      showToast('error', 'Failed to export PNG image.');
    }
  }, [showToast, state.planName]);

  const handleNewBlank = useCallback(() => {
    clearPlan();
    canvasRef.current?.resetZoom();
    showToast('success', 'Started a blank floor plan');
  }, [clearPlan, showToast]);

  const handleLoadSample = useCallback(() => {
    loadSample();
    window.setTimeout(() => {
      canvasRef.current?.fitToView();
    }, 40);
    showToast('success', 'Loaded sample studio apartment');
  }, [loadSample, showToast]);

  const handleRequestLabelEdit = useCallback(() => {
    window.setTimeout(() => {
      labelInputRef.current?.focus();
      labelInputRef.current?.select();
    }, 30);
  }, []);

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-[#FAFAF8]">
      <TopBar
        planName={state.planName}
        canUndo={canUndo}
        canRedo={canRedo}
        hasSelection={selectedIds.length > 0}
        isRotateBarOpen={isRotateBarOpen}
        snapToGrid={state.snapToGrid}
        objectSnap={state.objectSnap}
        showDimensions={state.showDimensions}
        onPlanNameChange={setPlanName}
        onUndo={undo}
        onRedo={redo}
        onToggleRotateBar={handleToggleRotateBar}
        onToggleSnap={toggleSnap}
        onToggleObjectSnap={toggleObjectSnap}
        onToggleDimensions={toggleDimensions}
        onNewBlank={handleNewBlank}
        onSaveJson={handleSaveJson}
        onLoadJsonFile={handleLoadJsonFile}
        onExportPng={handleExportPng}
      />

      <main className="flex-1 flex min-h-0 overflow-hidden">
        <LeftToolbar
          activeTool={state.activeTool}
          pendingGeneratedBlock={pendingGeneratedBlock}
          onSelectTool={handleSelectTool}
          onOpenBearingPlotter={() => handleOpenBearingPlotter(null)}
          onGenerateBlock={handleGenerateBlock}
        />

        <div className="relative flex-1 flex min-w-0 min-h-0 overflow-hidden">
          <FloorPlanCanvas
            ref={canvasRef}
            items={items}
            activeTool={state.activeTool}
            pendingGeneratedBlock={pendingGeneratedBlock}
            selectedIds={selectedIds}
            snapToGrid={state.snapToGrid}
            objectSnap={state.objectSnap}
            showDimensions={state.showDimensions}
            rotationSnapStep={rotationSnapStep}
            isRotateMode={isRotateBarOpen && selectedItems.length > 0}
            rotateBasePoint={rotateBasePoint}
            onSetRotateBasePoint={setRotateBasePoint}
            onRotateLiveDeltaChange={setLiveRotateDelta}
            onCommitBasePointRotate={handleCommitBasePointRotate}
            onSelectItems={selectItems}
            onToggleSelectItem={toggleSelectItem}
            onAddSelectItems={addSelectItems}
            onAddItem={addItem}
            onUpdateItemLive={updateItemLive}
            onReplaceItemsLive={replaceItemsLive}
            onUpdateItemCommit={updateItemCommit}
            onCommitLiveSnapshot={commitLiveSnapshot}
            onScaleChange={setScale}
            onCursorMove={setCursorMeters}
            onRequestLabelEdit={handleRequestLabelEdit}
            onSetTool={handleSelectTool}
          />

          {isRotateBarOpen && selectedItems.length > 0 && (
            <RotateControlBar
              selectedItems={selectedItems}
              basePoint={rotateBasePoint}
              liveDeltaDeg={liveRotateDelta}
              rotationSnapStep={rotationSnapStep}
              onChangeRotationSnapStep={setRotationSnapStep}
              onRotateByDelta={handleRotateSelectedByDelta}
              onSetAbsoluteAngle={handleSetSelectedAbsoluteAngle}
              onResetBasePoint={handleResetRotateBasePoint}
              onClose={handleCloseRotateBar}
            />
          )}

          <CanvasHud
            scale={scale}
            activeTool={state.activeTool}
            cursorMeters={cursorMeters}
            onZoomIn={() => canvasRef.current?.zoomIn()}
            onZoomOut={() => canvasRef.current?.zoomOut()}
            onResetZoom={() => canvasRef.current?.resetZoom()}
            onFitToView={() => canvasRef.current?.fitToView()}
          />

          {/* Toast Notification */}
          {toast && (
            <div
              role="status"
              className={`pointer-events-none absolute bottom-14 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium shadow-md border transition-all ${
                toast.kind === 'success'
                  ? 'bg-slate-900 text-white border-slate-800'
                  : 'bg-red-50 text-red-800 border-red-200'
              }`}
            >
              {toast.kind === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
              )}
              <span>{toast.message}</span>
            </div>
          )}
        </div>

        <RightPropertiesPanel
          items={items}
          selectedItems={selectedItems}
          snapToGrid={state.snapToGrid}
          objectSnap={state.objectSnap}
          showDimensions={state.showDimensions}
          labelInputRef={labelInputRef}
          onSelectItems={selectItems}
          onUpdateItem={updateItemCommit}
          onDeleteItems={deleteItems}
          onDuplicateItems={duplicateItems}
          onRotateItems={rotateItems}
          onTranslateItems={translateItemsCommit}
          onToggleSnap={toggleSnap}
          onToggleObjectSnap={toggleObjectSnap}
          onToggleDimensions={toggleDimensions}
          onLoadSample={handleLoadSample}
          onClearPlan={handleNewBlank}
          onOpenBearingPlotter={handleOpenBearingPlotter}
        />
      </main>

      {bearingModal.open && (
        <BearingPlotterModal
          editingLot={bearingModal.editingLot}
          onClose={() => setBearingModal({ open: false, editingLot: null })}
          onPlotLot={handlePlotBearingLot}
        />
      )}
    </div>
  );
}

export default App;

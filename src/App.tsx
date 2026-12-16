import { CheckCircle2, AlertCircle } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  FloorPlanCanvas,
  type FloorPlanCanvasHandle,
} from './components/canvas/FloorPlanCanvas';
import { CanvasHud } from './components/CanvasHud';
import { LeftToolbar } from './components/LeftToolbar';
import { RightPropertiesPanel } from './components/RightPropertiesPanel';
import { TopBar } from './components/TopBar';
import { useFloorPlanStore } from './hooks/useFloorPlanStore';
import type { Point2D } from './types/floorplan';
import { downloadJsonFile, parseAndValidateFloorPlan } from './utils/serialization';

interface ToastState {
  id: number;
  kind: 'success' | 'error';
  message: string;
}

export function App() {
  const {
    state,
    items,
    selectedItem,
    canUndo,
    canRedo,
    setTool,
    selectItem,
    setPlanName,
    toggleSnap,
    toggleDimensions,
    addItem,
    updateItemCommit,
    updateItemLive,
    commitLiveSnapshot,
    deleteItem,
    duplicateItem,
    rotateItem,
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

  const showToast = useCallback((kind: 'success' | 'error', message: string) => {
    const id = Date.now();
    setToast({ id, kind, message });
    window.setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 3200);
  }, []);

  const handleSelectTool = useCallback(
    (tool: Parameters<typeof setTool>[0]) => {
      canvasRef.current?.cancelActiveDraft();
      setTool(tool);
    },
    [setTool]
  );

  // Global keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditingInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);

      // Undo / Redo work even if focus isn't inside an input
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
        if (key === 'd' && state.selectedId) {
          e.preventDefault();
          duplicateItem(state.selectedId);
          return;
        }
      }

      if (isEditingInput) return;

      if (e.key === 'Escape') {
        canvasRef.current?.cancelActiveDraft();
        if (state.activeTool !== 'select') {
          handleSelectTool('select');
        } else {
          selectItem(null);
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

      if ((e.key === 'Delete' || e.key === 'Backspace') && state.selectedId) {
        e.preventDefault();
        deleteItem(state.selectedId);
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
        case 'g':
          toggleSnap();
          break;
        case 'r':
          if (state.selectedId) {
            rotateItem(state.selectedId, e.shiftKey ? -90 : 90);
          }
          break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    deleteItem,
    duplicateItem,
    handleSelectTool,
    redo,
    rotateItem,
    selectItem,
    state.activeTool,
    state.selectedId,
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
        snapToGrid={state.snapToGrid}
        showDimensions={state.showDimensions}
        onPlanNameChange={setPlanName}
        onUndo={undo}
        onRedo={redo}
        onToggleSnap={toggleSnap}
        onToggleDimensions={toggleDimensions}
        onNewBlank={handleNewBlank}
        onSaveJson={handleSaveJson}
        onLoadJsonFile={handleLoadJsonFile}
        onExportPng={handleExportPng}
      />

      <main className="flex-1 flex min-h-0 overflow-hidden">
        <LeftToolbar activeTool={state.activeTool} onSelectTool={handleSelectTool} />

        <div className="relative flex-1 flex min-w-0 min-h-0 overflow-hidden">
          <FloorPlanCanvas
            ref={canvasRef}
            items={items}
            activeTool={state.activeTool}
            selectedId={state.selectedId}
            snapToGrid={state.snapToGrid}
            showDimensions={state.showDimensions}
            onSelect={selectItem}
            onAddItem={addItem}
            onUpdateItemLive={updateItemLive}
            onUpdateItemCommit={updateItemCommit}
            onCommitLiveSnapshot={commitLiveSnapshot}
            onScaleChange={setScale}
            onCursorMove={setCursorMeters}
            onRequestLabelEdit={handleRequestLabelEdit}
            onSetTool={handleSelectTool}
          />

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
              className={`absolute top-4 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium shadow-md border transition-all ${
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
          selectedItem={selectedItem}
          snapToGrid={state.snapToGrid}
          showDimensions={state.showDimensions}
          labelInputRef={labelInputRef}
          onUpdateItem={updateItemCommit}
          onDeleteItem={deleteItem}
          onDuplicateItem={duplicateItem}
          onRotateItem={rotateItem}
          onToggleSnap={toggleSnap}
          onToggleDimensions={toggleDimensions}
          onLoadSample={handleLoadSample}
          onClearPlan={handleNewBlank}
        />
      </main>
    </div>
  );
}

export default App;

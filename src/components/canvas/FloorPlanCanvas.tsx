import type Konva from 'konva';
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Arc, Circle, Group, Layer, Line, Rect, Stage, Text, Transformer } from 'react-konva';
import {
  FURNITURE_DEFAULTS,
  type DoorItem,
  type FloorPlanItem,
  type FurnitureItem,
  type FurnitureKind,
  type GeneratedBlockSpec,
  type LotBoundaryItem,
  type Point2D,
  type RoomLabelItem,
  type ToolType,
  type WallItem,
  type WindowItem,
} from '../../types/floorplan';
import {
  computePlanBounds,
  computePolygonArea,
  createId,
  findNearestWallEndpoint,
  formatArea,
  formatMeters,
  getHostWallEndDimensions,
  getItemsInMarquee,
  getRotationSnapArray,
  getWallAngleDeg,
  getWallLength,
  metersToPx,
  normalizeAngle,
  PIXELS_PER_METER,
  pxToMeters,
  resolveDraftEndpoint,
  resolveSmartMoveSnap,
  resolveSmartSnap,
  rotateFloorPlanItemsAroundPoint,
  roundToPrecision,
  snapAngleToStep,
  snapPointToGrid,
  snapPointToNearestWall,
  translateFloorPlanItem,
  type SnapResult,
} from '../../utils/geometry';
import { downloadDataUrl, sanitizeFilename } from '../../utils/serialization';
import { DoorShape } from './DoorShape';
import { DraftDimensionBar } from './DraftDimensionBar';
import { FurnitureShape, FurnitureVisuals } from './FurnitureShape';
import { GridLayer } from './GridLayer';
import { LotBoundaryShape } from './LotBoundaryShape';
import { RoomLabelShape } from './RoomLabelShape';
import { SnapOverlay } from './SnapOverlay';
import { WallShape } from './WallShape';
import { WindowShape } from './WindowShape';

export const CANVAS_BG = '#FAFAF8';
const MIN_SCALE = 0.04;
const MAX_SCALE = 4.0;

export interface FloorPlanCanvasHandle {
  zoomIn: () => void;
  zoomOut: () => void;
  resetZoom: () => void;
  fitToView: (overrideItems?: FloorPlanItem[]) => void;
  exportPng: (planName: string) => boolean;
  cancelActiveDraft: () => void;
  cancelRotatePreview: () => void;
  finishLotDraft: () => boolean;
  popLotDraftVertex: () => boolean;
}

interface FloorPlanCanvasProps {
  items: FloorPlanItem[];
  activeTool: ToolType;
  pendingGeneratedBlock?: GeneratedBlockSpec | null;
  selectedIds: string[];
  snapToGrid: boolean;
  objectSnap: boolean;
  showDimensions: boolean;
  rotationSnapStep?: number;
  isRotateMode?: boolean;
  rotateBasePoint?: Point2D | null;
  onSetRotateBasePoint?: (pt: Point2D | null) => void;
  onRotateLiveDeltaChange?: (deltaDeg: number | null) => void;
  onCommitBasePointRotate?: (deltaDeg: number, basePoint: Point2D) => void;
  onSelectItems: (ids: string[]) => void;
  onToggleSelectItem: (id: string) => void;
  onAddSelectItems: (ids: string[]) => void;
  onAddItem: (item: FloorPlanItem, select?: boolean) => void;
  onUpdateItemLive: (id: string, updater: (item: FloorPlanItem) => FloorPlanItem) => void;
  onReplaceItemsLive: (items: FloorPlanItem[]) => void;
  onUpdateItemCommit: (id: string, updater: (item: FloorPlanItem) => FloorPlanItem) => void;
  onCommitLiveSnapshot: (beforeItems: FloorPlanItem[]) => void;
  onScaleChange: (scale: number) => void;
  onCursorMove: (pt: Point2D | null) => void;
  onRequestLabelEdit?: () => void;
  onSetTool: (tool: ToolType) => void;
}

interface GhostPlacement {
  x: number;
  y: number;
  rotation: number;
  thickness: number;
  snappedToWall: boolean;
}

interface MarqueeDraft {
  start: Point2D;
  current: Point2D;
  additive: boolean;
}

export const FloorPlanCanvas = forwardRef<FloorPlanCanvasHandle, FloorPlanCanvasProps>(
  (
    {
      items,
      activeTool,
      pendingGeneratedBlock = null,
      selectedIds,
      snapToGrid,
      objectSnap,
      showDimensions,
      rotationSnapStep = 15,
      isRotateMode = false,
      rotateBasePoint = null,
      onSetRotateBasePoint,
      onRotateLiveDeltaChange,
      onCommitBasePointRotate,
      onSelectItems,
      onToggleSelectItem,
      onAddSelectItems,
      onAddItem,
      onUpdateItemLive,
      onReplaceItemsLive,
      onUpdateItemCommit,
      onCommitLiveSnapshot,
      onScaleChange,
      onCursorMove,
      onRequestLabelEdit,
      onSetTool,
    },
    ref
  ) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const stageRef = useRef<Konva.Stage>(null);
    const draftLayerRef = useRef<Konva.Layer>(null);
    const overlayLayerRef = useRef<Konva.Layer>(null);
    const exportBgRef = useRef<Konva.Rect>(null);
    const transformerRef = useRef<Konva.Transformer>(null);
    const nodeMapRef = useRef<Map<string, Konva.Group>>(new Map());
    const dragSnapshotRef = useRef<FloorPlanItem[] | null>(null);
    const hasInitialFitRef = useRef(false);

    // Interactive Base-Point Rotate refs & live preview state
    const rotateOriginSnapshotRef = useRef<FloorPlanItem[] | null>(null);
    const rotateRefAngleDegRef = useRef<number>(0);

    const [viewport, setViewport] = useState({ width: 900, height: 640 });
    const [stagePos, setStagePos] = useState({ x: 140, y: 110 });
    const [scale, setScale] = useState(1);

    // Pan state (Space+drag or middle-mouse drag)
    const [isSpaceHeld, setIsSpaceHeld] = useState(false);
    const [isPanning, setIsPanning] = useState(false);
    const panOriginRef = useRef<{ pointerX: number; pointerY: number; stageX: number; stageY: number } | null>(null);

    // Marquee rectangle selection state (left-drag on empty canvas in Select mode)
    const [marquee, setMarquee] = useState<MarqueeDraft | null>(null);

    // Wall drawing state
    const [wallDraftStart, setWallDraftStart] = useState<Point2D | null>(null);
    const [wallDraftEnd, setWallDraftEnd] = useState<Point2D | null>(null);

    // Lot boundary polygon plotting state
    const [lotDraftPoints, setLotDraftPoints] = useState<Point2D[]>([]);
    const [lotDraftCursor, setLotDraftCursor] = useState<Point2D | null>(null);

    // Manual Length & Angle override inputs while drawing walls or lot boundaries
    const [draftLengthInput, setDraftLengthInput] = useState('');
    const [draftAngleInput, setDraftAngleInput] = useState('');
    const draftLengthInputRef = useRef<HTMLInputElement>(null);

    // Ghost preview for doors, windows, labels, furniture
    const [ghost, setGhost] = useState<GhostPlacement | null>(null);

    // Active AutoCAD-style OSNAP / alignment tracking feedback
    const [activeSnap, setActiveSnap] = useState<SnapResult | null>(null);

    // Interactive Base-Point Rotate hover & live sweep overlay
    const [rotateCursorWorld, setRotateCursorWorld] = useState<Point2D | null>(null);
    const [rotateLivePreview, setRotateLivePreview] = useState<{
      deltaDeg: number;
      cursorPt: Point2D;
      snapped: boolean;
      refAngleDeg: number;
    } | null>(null);

    // Live floating angle readout while dragging Konva's rotation handle
    const [liveRotationBadge, setLiveRotationBadge] = useState<{
      x: number;
      y: number;
      angle: number;
      snapped: boolean;
    } | null>(null);

    const rotationSnaps = useMemo(
      () => getRotationSnapArray(rotationSnapStep),
      [rotationSnapStep]
    );

    const isSelectInteractive = activeTool === 'select' && !isRotateMode;

    const parsedDraftLength = useMemo(() => {
      const trimmed = draftLengthInput.trim();
      if (!trimmed) return null;
      const n = parseFloat(trimmed);
      return Number.isFinite(n) && n > 0 ? n : null;
    }, [draftLengthInput]);

    const parsedDraftAngle = useMemo(() => {
      const trimmed = draftAngleInput.trim();
      if (!trimmed) return null;
      const n = parseFloat(trimmed);
      return Number.isFinite(n) ? n : null;
    }, [draftAngleInput]);

    const clearDraftOverrides = useCallback(() => {
      setDraftLengthInput('');
      setDraftAngleInput('');
    }, []);

    const lotBoundaries = useMemo(
      () => items.filter((item): item is LotBoundaryItem => item.type === 'lot-boundary'),
      [items]
    );
    const walls = useMemo(
      () => items.filter((item): item is WallItem => item.type === 'wall'),
      [items]
    );
    const doors = useMemo(
      () => items.filter((item): item is DoorItem => item.type === 'door'),
      [items]
    );
    const windows = useMemo(
      () => items.filter((item): item is WindowItem => item.type === 'window'),
      [items]
    );
    const furniture = useMemo(
      () => items.filter((item): item is FurnitureItem => item.type === 'furniture'),
      [items]
    );
    const labels = useMemo(
      () => items.filter((item): item is RoomLabelItem => item.type === 'room-label'),
      [items]
    );

    const selectedIdSet = useMemo(() => new Set(selectedIds), [selectedIds]);
    const selectedItems = useMemo(
      () => items.filter((i) => selectedIdSet.has(i.id)),
      [items, selectedIdSet]
    );
    const selectedItem = selectedItems.length === 1 ? selectedItems[0] : null;
    const isMultiSelected = selectedIds.length > 1;
    const multiSelectBounds = useMemo(
      () => (isMultiSelected ? computePlanBounds(selectedItems, 0.15) : null),
      [isMultiSelected, selectedItems]
    );

    const registerNode = useCallback((id: string, node: Konva.Group | null) => {
      if (node) {
        nodeMapRef.current.set(id, node);
      } else {
        nodeMapRef.current.delete(id);
      }
    }, []);

    // Observe container dimensions
    useEffect(() => {
      const el = containerRef.current;
      if (!el) return;
      const updateSize = () => {
        const rect = el.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          setViewport({ width: Math.floor(rect.width), height: Math.floor(rect.height) });
        }
      };
      updateSize();
      const observer = new ResizeObserver(updateSize);
      observer.observe(el);
      return () => observer.disconnect();
    }, []);

    // Track spacebar for pan mode and Tab to focus Length input during line drafting
    useEffect(() => {
      const onKeyDown = (e: KeyboardEvent) => {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA') return;
        if (e.code === 'Space' && !e.repeat) {
          e.preventDefault();
          setIsSpaceHeld(true);
          return;
        }
        const isDraftingLine =
          (activeTool === 'wall' && wallDraftStart !== null) ||
          (activeTool === 'lot-boundary' && lotDraftPoints.length > 0);
        if (e.key === 'Tab' && isDraftingLine) {
          e.preventDefault();
          draftLengthInputRef.current?.focus();
          draftLengthInputRef.current?.select();
        }
      };
      const onKeyUp = (e: KeyboardEvent) => {
        if (e.code === 'Space') {
          setIsSpaceHeld(false);
          setIsPanning(false);
          panOriginRef.current = null;
        }
      };
      window.addEventListener('keydown', onKeyDown);
      window.addEventListener('keyup', onKeyUp);
      return () => {
        window.removeEventListener('keydown', onKeyDown);
        window.removeEventListener('keyup', onKeyUp);
      };
    }, [activeTool, lotDraftPoints.length, wallDraftStart]);

    // Sync scale up to parent HUD
    useEffect(() => {
      onScaleChange(scale);
    }, [scale, onScaleChange]);

    // Attach Konva Transformer to selected resizable non-wall, non-lot item
    useEffect(() => {
      const tr = transformerRef.current;
      if (!tr) return;
      if (
        isSelectInteractive &&
        selectedItem &&
        selectedItem.type !== 'wall' &&
        selectedItem.type !== 'lot-boundary'
      ) {
        const node = nodeMapRef.current.get(selectedItem.id);
        if (node) {
          tr.nodes([node]);
          tr.getLayer()?.batchDraw();
          return;
        }
      }
      tr.nodes([]);
      tr.getLayer()?.batchDraw();
    }, [selectedItem, isSelectInteractive, items]);

    const applyZoomAroundPoint = useCallback(
      (nextScaleRaw: number, centerX: number, centerY: number) => {
        const nextScale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, roundToPrecision(nextScaleRaw, 3)));
        const mousePointTo = {
          x: (centerX - stagePos.x) / scale,
          y: (centerY - stagePos.y) / scale,
        };
        setScale(nextScale);
        setStagePos({
          x: centerX - mousePointTo.x * nextScale,
          y: centerY - mousePointTo.y * nextScale,
        });
      },
      [scale, stagePos]
    );

    const fitToView = useCallback(
      (overrideItems?: FloorPlanItem[]) => {
        const targetItems = overrideItems ?? items;
        const bounds = computePlanBounds(targetItems, 1.2);
        if (!bounds) {
          setScale(1);
          setStagePos({ x: viewport.width * 0.2, y: viewport.height * 0.2 });
          return;
        }
        const contentW = metersToPx(bounds.width);
        const contentH = metersToPx(bounds.height);
        const fitScale = Math.min(
          1.4,
          Math.max(
            MIN_SCALE,
            Math.min((viewport.width - 80) / contentW, (viewport.height - 80) / contentH)
          )
        );
        const centerWorldX = metersToPx((bounds.minX + bounds.maxX) / 2);
        const centerWorldY = metersToPx((bounds.minY + bounds.maxY) / 2);
        setScale(roundToPrecision(fitScale, 3));
        setStagePos({
          x: viewport.width / 2 - centerWorldX * fitScale,
          y: viewport.height / 2 - centerWorldY * fitScale,
        });
      },
      [items, viewport.height, viewport.width]
    );

    // Auto-fit once initial viewport is measured
    useEffect(() => {
      if (!hasInitialFitRef.current && viewport.width > 100 && viewport.height > 100) {
        hasInitialFitRef.current = true;
        fitToView();
      }
    }, [viewport.width, viewport.height, fitToView]);

    const commitLotDraft = useCallback(
      (pointsToCommit: Point2D[]): boolean => {
        if (pointsToCommit.length < 3) return false;
        const lotIndex = lotBoundaries.length + 1;
        const newLot: LotBoundaryItem = {
          id: createId('lot'),
          type: 'lot-boundary',
          points: pointsToCommit,
          label: lotIndex === 1 ? 'Lot Boundary' : `Lot ${lotIndex}`,
          showEdgeLengths: true,
          showArea: true,
        };
        onAddItem(newLot, true);
        setLotDraftPoints([]);
        setLotDraftCursor(null);
        setActiveSnap(null);
        clearDraftOverrides();
        onSetTool('select');
        return true;
      },
      [clearDraftOverrides, lotBoundaries.length, onAddItem, onSetTool]
    );

    const commitWallSegment = useCallback(
      (startPt: Point2D, endPt: Point2D, terminateOnExisting = false) => {
        const length = Math.hypot(endPt.x - startPt.x, endPt.y - startPt.y);
        if (length < 0.15) return;
        const newWall: WallItem = {
          id: createId('wall'),
          type: 'wall',
          x1: startPt.x,
          y1: startPt.y,
          x2: endPt.x,
          y2: endPt.y,
          thickness: 0.15,
        };
        onAddItem(newWall, false);
        clearDraftOverrides();
        setActiveSnap(null);
        const closedLoop =
          terminateOnExisting || findNearestWallEndpoint(endPt, walls, 0.05) !== null;
        if (closedLoop) {
          setWallDraftStart(null);
          setWallDraftEnd(null);
        } else {
          setWallDraftStart(endPt);
          setWallDraftEnd(endPt);
        }
      },
      [clearDraftOverrides, onAddItem, walls]
    );

    const commitLotCorner = useCallback(
      (nextPt: Point2D) => {
        if (lotDraftPoints.length >= 3) {
          const first = lotDraftPoints[0];
          if (Math.hypot(nextPt.x - first.x, nextPt.y - first.y) <= 0.15) {
            commitLotDraft(lotDraftPoints);
            return;
          }
        }
        if (lotDraftPoints.length > 0) {
          const prev = lotDraftPoints[lotDraftPoints.length - 1];
          if (Math.hypot(nextPt.x - prev.x, nextPt.y - prev.y) < 0.1) {
            return;
          }
        }
        setLotDraftPoints((prev) => [...prev, nextPt]);
        setLotDraftCursor(nextPt);
        clearDraftOverrides();
      },
      [clearDraftOverrides, commitLotDraft, lotDraftPoints]
    );

    useImperativeHandle(
      ref,
      () => ({
        zoomIn: () => applyZoomAroundPoint(scale * 1.2, viewport.width / 2, viewport.height / 2),
        zoomOut: () => applyZoomAroundPoint(scale / 1.2, viewport.width / 2, viewport.height / 2),
        resetZoom: () => applyZoomAroundPoint(1, viewport.width / 2, viewport.height / 2),
        fitToView,
        cancelActiveDraft: () => {
          setWallDraftStart(null);
          setWallDraftEnd(null);
          setLotDraftPoints([]);
          setLotDraftCursor(null);
          setActiveSnap(null);
          clearDraftOverrides();
          setGhost(null);
        },
        cancelRotatePreview: () => {
          if (rotateOriginSnapshotRef.current) {
            onReplaceItemsLive(rotateOriginSnapshotRef.current);
            rotateOriginSnapshotRef.current = null;
          }
          setRotateLivePreview(null);
          setRotateCursorWorld(null);
          setActiveSnap(null);
        },
        finishLotDraft: () => commitLotDraft(lotDraftPoints),
        popLotDraftVertex: () => {
          if (lotDraftPoints.length === 0) return false;
          setLotDraftPoints((prev) => prev.slice(0, -1));
          return true;
        },
        exportPng: (planName: string) => {
          const stage = stageRef.current;
          const overlayLayer = overlayLayerRef.current;
          const exportBg = exportBgRef.current;
          if (!stage || !overlayLayer || !exportBg) return false;

          const bounds = computePlanBounds(items, 1.0);
          const gridLayer = stage.findOne<Konva.Layer>('.grid-layer');
          const selectionHandles = stage.find('.selection-handle');

          const prevPos = stage.position();
          const prevScale = stage.scale();

          try {
            overlayLayer.hide();
            selectionHandles.forEach((n) => n.hide());

            let exportX = 0;
            let exportY = 0;
            let exportW = viewport.width;
            let exportH = viewport.height;

            if (bounds) {
              if (gridLayer) gridLayer.hide();
              const bx = metersToPx(bounds.minX);
              const by = metersToPx(bounds.minY);
              const bw = metersToPx(bounds.width);
              const bh = metersToPx(bounds.height);
              const maxDim = Math.max(bw, bh);
              const exportScale = maxDim > 1800 ? 1800 / maxDim : 1;

              exportBg.setAttrs({
                x: bx,
                y: by,
                width: bw,
                height: bh,
                fill: '#FFFFFF',
                visible: true,
              });

              stage.scale({ x: exportScale, y: exportScale });
              stage.position({ x: -bx * exportScale, y: -by * exportScale });
              exportX = 0;
              exportY = 0;
              exportW = Math.ceil(bw * exportScale);
              exportH = Math.ceil(bh * exportScale);
            }

            stage.batchDraw();

            const dataUrl = stage.toDataURL({
              x: exportX,
              y: exportY,
              width: exportW,
              height: exportH,
              pixelRatio: 2,
              mimeType: 'image/png',
            });

            downloadDataUrl(dataUrl, `${sanitizeFilename(planName)}.png`);
            return true;
          } finally {
            exportBg.visible(false);
            if (gridLayer) gridLayer.show();
            selectionHandles.forEach((n) => n.show());
            overlayLayer.show();
            stage.scale(prevScale);
            stage.position(prevPos);
            stage.batchDraw();
          }
        },
      }),
      [
        applyZoomAroundPoint,
        clearDraftOverrides,
        commitLotDraft,
        fitToView,
        items,
        lotDraftPoints,
        onReplaceItemsLive,
        scale,
        viewport.height,
        viewport.width,
      ]
    );

    const getPointerWorldMeters = useCallback((): Point2D | null => {
      const stage = stageRef.current;
      if (!stage) return null;
      const pointer = stage.getPointerPosition();
      if (!pointer) return null;
      const wx = (pointer.x - stagePos.x) / scale;
      const wy = (pointer.y - stagePos.y) / scale;
      return { x: pxToMeters(wx), y: pxToMeters(wy) };
    }, [scale, stagePos]);

    const runSmartSnap = useCallback(
      (
        rawPt: Point2D,
        opts?: {
          anchor?: Point2D | null;
          extensionAxis?: { origin: Point2D; angleRad: number } | null;
          excludeWallId?: string;
          excludeLotId?: string;
          disableAll?: boolean;
          shiftConstrain?: boolean;
        }
      ): SnapResult =>
        resolveSmartSnap(rawPt, {
          walls,
          lotBoundaries,
          anchor: opts?.anchor ?? null,
          extensionAxis: opts?.extensionAxis ?? null,
          excludeWallId: opts?.excludeWallId,
          excludeLotId: opts?.excludeLotId,
          gridSnap: snapToGrid,
          objectSnap,
          disableAll: opts?.disableAll ?? false,
          shiftConstrain: opts?.shiftConstrain ?? false,
          scale,
        }),
      [lotBoundaries, objectSnap, scale, snapToGrid, walls]
    );

    const handleSnapMoveDelta = useCallback(
      (
        draggedId: string,
        rawDx: number,
        rawDy: number,
        altKey: boolean,
        gridStep: number
      ): { dx: number; dy: number } => {
        const base = dragSnapshotRef.current ?? items;
        const movingIds =
          selectedIdSet.has(draggedId) && selectedIds.length > 1
            ? selectedIds
            : [draggedId];
        const res = resolveSmartMoveSnap(
          base,
          movingIds,
          { dx: rawDx, dy: rawDy },
          {
            gridSnap: snapToGrid,
            objectSnap,
            disableAll: altKey,
            scale,
            gridStep,
          }
        );
        setActiveSnap(res.snap);
        return { dx: res.dx, dy: res.dy };
      },
      [items, objectSnap, scale, selectedIdSet, selectedIds, snapToGrid]
    );

    const handleShapeSelect = useCallback(
      (id: string, additive: boolean) => {
        if (additive) {
          onToggleSelectItem(id);
        } else {
          onSelectItems([id]);
        }
      },
      [onSelectItems, onToggleSelectItem]
    );

    const handleDragStartSnapshot = useCallback(() => {
      dragSnapshotRef.current = items;
    }, [items]);

    const handleCommitSnapshot = useCallback(() => {
      setActiveSnap(null);
      if (dragSnapshotRef.current) {
        onCommitLiveSnapshot(dragSnapshotRef.current);
        dragSnapshotRef.current = null;
      }
    }, [onCommitLiveSnapshot]);

    const handleGroupDragMove = useCallback(
      (draggedId: string, dx: number, dy: number, excludeDragged: boolean) => {
        const base = dragSnapshotRef.current ?? items;
        const nextItems = base.map((item) => {
          if (!selectedIdSet.has(item.id)) return item;
          if (excludeDragged && item.id === draggedId) return item;
          return translateFloorPlanItem(item, dx, dy);
        });
        onReplaceItemsLive(nextItems);
      },
      [items, onReplaceItemsLive, selectedIdSet]
    );

    const handleGroupDragEnd = useCallback(
      (dx: number, dy: number) => {
        const base = dragSnapshotRef.current ?? items;
        const nextItems = base.map((item) =>
          selectedIdSet.has(item.id) ? translateFloorPlanItem(item, dx, dy) : item
        );
        onReplaceItemsLive(nextItems);
        handleCommitSnapshot();
      },
      [handleCommitSnapshot, items, onReplaceItemsLive, selectedIdSet]
    );

    const handleWheel = (e: Konva.KonvaEventObject<WheelEvent>) => {
      e.evt.preventDefault();
      const stage = stageRef.current;
      if (!stage) return;
      const pointer = stage.getPointerPosition();
      if (!pointer) return;

      const scaleBy = 1.09;
      const direction = e.evt.deltaY > 0 ? -1 : 1;
      const nextScale = direction > 0 ? scale * scaleBy : scale / scaleBy;
      applyZoomAroundPoint(nextScale, pointer.x, pointer.y);
    };

    const handleMouseDown = (e: Konva.KonvaEventObject<MouseEvent>) => {
      const stage = stageRef.current;
      if (!stage) return;

      // Right-click finishes active wall chain, closes lot boundary, or cancels active rotate preview
      if (e.evt.button === 2) {
        if (isRotateMode) {
          if (rotateOriginSnapshotRef.current) {
            onReplaceItemsLive(rotateOriginSnapshotRef.current);
            rotateOriginSnapshotRef.current = null;
          }
          setRotateLivePreview(null);
          setRotateCursorWorld(null);
          setActiveSnap(null);
          onRotateLiveDeltaChange?.(null);
          onSetRotateBasePoint?.(null);
          return;
        }
        if (wallDraftStart) {
          setWallDraftStart(null);
          setWallDraftEnd(null);
          setActiveSnap(null);
        }
        if (activeTool === 'lot-boundary' && lotDraftPoints.length >= 3) {
          commitLotDraft(lotDraftPoints);
        }
        return;
      }

      const pointer = stage.getPointerPosition();
      if (!pointer) return;

      const clickedEmpty = e.target === stage;

      // Pan via middle click or Space+drag
      if (e.evt.button === 1 || isSpaceHeld) {
        setIsPanning(true);
        panOriginRef.current = {
          pointerX: pointer.x,
          pointerY: pointer.y,
          stageX: stagePos.x,
          stageY: stagePos.y,
        };
        return;
      }

      if (e.evt.button !== 0) return;

      const worldPt = getPointerWorldMeters();
      if (!worldPt) return;

      // Interactive AutoCAD-style Base-Point Rotate Mode
      if (isRotateMode) {
        if (!rotateBasePoint) {
          const snapRes = runSmartSnap(worldPt, { disableAll: e.evt.altKey });
          const basePt = snapRes.point;
          rotateOriginSnapshotRef.current = items;

          // Reference ray points from basePt toward selection center (or East 0° if pivot is at center)
          const selBounds = computePlanBounds(selectedItems, 0);
          let refAngleDeg = 0;
          if (selBounds) {
            const cx = (selBounds.minX + selBounds.maxX) / 2;
            const cy = (selBounds.minY + selBounds.maxY) / 2;
            if (Math.hypot(cx - basePt.x, cy - basePt.y) >= 0.08) {
              refAngleDeg = (Math.atan2(cy - basePt.y, cx - basePt.x) * 180) / Math.PI;
            }
          }
          rotateRefAngleDegRef.current = refAngleDeg;
          setActiveSnap(null);
          setRotateCursorWorld(null);
          setRotateLivePreview({ deltaDeg: 0, cursorPt: basePt, snapped: true, refAngleDeg });
          onSetRotateBasePoint?.(basePt);
          onRotateLiveDeltaChange?.(0);
          return;
        }

        // Click #2: Commit the live rotated preview around rotateBasePoint into Undo history
        const snapshot = rotateOriginSnapshotRef.current;
        const appliedDelta = rotateLivePreview?.deltaDeg ?? 0;
        rotateOriginSnapshotRef.current = null;
        setRotateLivePreview(null);
        setRotateCursorWorld(null);
        setActiveSnap(null);
        onRotateLiveDeltaChange?.(null);

        if (snapshot && Math.abs(appliedDelta) >= 0.05) {
          onCommitLiveSnapshot(snapshot);
          onCommitBasePointRotate?.(appliedDelta, rotateBasePoint);
        } else {
          onSetRotateBasePoint?.(null);
        }
        return;
      }

      // Marquee rectangle selection when left-dragging on empty canvas in Select mode
      if (activeTool === 'select' && clickedEmpty) {
        setMarquee({
          start: worldPt,
          current: worldPt,
          additive: e.evt.shiftKey || e.evt.ctrlKey || e.evt.metaKey,
        });
        return;
      }

      if (activeTool === 'lot-boundary') {
        const lastAnchor =
          lotDraftPoints.length > 0 ? lotDraftPoints[lotDraftPoints.length - 1] : null;
        const snapRes = runSmartSnap(worldPt, {
          anchor: lastAnchor,
          disableAll: e.evt.altKey,
          shiftConstrain: e.evt.shiftKey,
        });
        let nextPt = snapRes.point;

        // Apply manual length/angle overrides if entered
        if (lastAnchor && (parsedDraftLength !== null || parsedDraftAngle !== null)) {
          nextPt = resolveDraftEndpoint(lastAnchor, nextPt, parsedDraftLength, parsedDraftAngle);
        } else if (lotDraftPoints.length >= 3) {
          // Clicking close to the first corner (after >= 3 vertices) closes the lot polygon
          const first = lotDraftPoints[0];
          const distToStart = Math.hypot(worldPt.x - first.x, worldPt.y - first.y);
          if (distToStart <= 0.45) {
            commitLotDraft(lotDraftPoints);
            return;
          }
        }

        commitLotCorner(nextPt);
        return;
      }

      if (activeTool === 'wall') {
        if (!wallDraftStart) {
          const startSnap = runSmartSnap(worldPt, {
            disableAll: e.evt.altKey,
          });
          setWallDraftStart(startSnap.point);
          setWallDraftEnd(startSnap.point);
          setActiveSnap(startSnap);
          clearDraftOverrides();
        } else {
          const endSnap = runSmartSnap(worldPt, {
            anchor: wallDraftStart,
            disableAll: e.evt.altKey,
            shiftConstrain: e.evt.shiftKey,
          });
          const hasManualOverride = parsedDraftLength !== null || parsedDraftAngle !== null;
          const endPt = resolveDraftEndpoint(
            wallDraftStart,
            endSnap.point,
            parsedDraftLength,
            parsedDraftAngle
          );
          const snappedOntoWall =
            !hasManualOverride &&
            (endSnap.kind === 'endpoint' ||
              endSnap.kind === 'intersection' ||
              endSnap.kind === 'midpoint' ||
              endSnap.kind === 'perpendicular' ||
              endSnap.kind === 'nearest-wall');
          commitWallSegment(wallDraftStart, endPt, snappedOntoWall);
        }
        return;
      }

      if (activeTool === 'door') {
        const wallSnap = !e.evt.altKey ? snapPointToNearestWall(worldPt, walls, 0.45, true) : null;
        const pos = wallSnap
          ? { x: wallSnap.x, y: wallSnap.y }
          : snapPointToGrid(worldPt, snapToGrid && !e.evt.altKey);
        const newDoor: DoorItem = {
          id: createId('door'),
          type: 'door',
          x: pos.x,
          y: pos.y,
          width: 0.9,
          thickness: wallSnap ? wallSnap.thickness : 0.16,
          rotation: wallSnap ? wallSnap.rotation : 0,
          swingDirection: 'left',
          swingInward: false,
          openAngle: 90,
        };
        onAddItem(newDoor, true);
        return;
      }

      if (activeTool === 'window') {
        const wallSnap = !e.evt.altKey ? snapPointToNearestWall(worldPt, walls, 0.45, true) : null;
        const pos = wallSnap
          ? { x: wallSnap.x, y: wallSnap.y }
          : snapPointToGrid(worldPt, snapToGrid && !e.evt.altKey);
        const newWin: WindowItem = {
          id: createId('win'),
          type: 'window',
          x: pos.x,
          y: pos.y,
          width: 1.5,
          thickness: wallSnap ? wallSnap.thickness : 0.16,
          rotation: wallSnap ? wallSnap.rotation : 0,
        };
        onAddItem(newWin, true);
        return;
      }

      if (activeTool === 'room-label') {
        const pos = snapPointToGrid(worldPt, snapToGrid && !e.evt.altKey);
        const newLabel: RoomLabelItem = {
          id: createId('label'),
          type: 'room-label',
          x: pos.x,
          y: pos.y,
          text: 'NEW ROOM',
          sublabel: '12.0 m²',
          fontSize: 13,
          rotation: 0,
        };
        onAddItem(newLabel, true);
        onSetTool('select');
        return;
      }

      if (activeTool.startsWith('furniture-')) {
        const pos = snapPointToGrid(worldPt, snapToGrid && !e.evt.altKey);
        if (activeTool === 'furniture-custom' && pendingGeneratedBlock) {
          const newFurn: FurnitureItem = {
            id: createId('furn'),
            type: 'furniture',
            kind: pendingGeneratedBlock.kind,
            x: pos.x,
            y: pos.y,
            width: pendingGeneratedBlock.width,
            height: pendingGeneratedBlock.height,
            rotation: 0,
            label: pendingGeneratedBlock.label,
            customShapes: pendingGeneratedBlock.customShapes,
            generatedPrompt: pendingGeneratedBlock.prompt,
          };
          onAddItem(newFurn, true);
          onSetTool('select');
          return;
        }
        const kind = activeTool.replace('furniture-', '') as FurnitureKind;
        const defaults = FURNITURE_DEFAULTS[kind];
        const newFurn: FurnitureItem = {
          id: createId('furn'),
          type: 'furniture',
          kind,
          x: pos.x,
          y: pos.y,
          width: defaults.width,
          height: defaults.height,
          rotation: 0,
          label: defaults.label,
        };
        onAddItem(newFurn, true);
        onSetTool('select');
      }
    };

    const handleDblClick = () => {
      if (activeTool === 'lot-boundary' && lotDraftPoints.length >= 3) {
        commitLotDraft(lotDraftPoints);
      }
    };

    const handleMouseMove = (e: Konva.KonvaEventObject<MouseEvent>) => {
      const stage = stageRef.current;
      if (!stage) return;
      const pointer = stage.getPointerPosition();
      if (!pointer) return;

      if (isPanning && panOriginRef.current) {
        const dx = pointer.x - panOriginRef.current.pointerX;
        const dy = pointer.y - panOriginRef.current.pointerY;
        setStagePos({
          x: panOriginRef.current.stageX + dx,
          y: panOriginRef.current.stageY + dy,
        });
        return;
      }

      const worldPt = getPointerWorldMeters();
      if (!worldPt) return;
      onCursorMove({ x: roundToPrecision(worldPt.x, 2), y: roundToPrecision(worldPt.y, 2) });

      // While dragging a shape or endpoint, its own dragmove handler owns activeSnap feedback
      if (dragSnapshotRef.current) return;

      if (marquee) {
        setMarquee((prev) => (prev ? { ...prev, current: worldPt } : null));
        return;
      }

      if (isRotateMode) {
        if (!rotateBasePoint) {
          const snapRes = runSmartSnap(worldPt, { disableAll: e.evt.altKey });
          setActiveSnap(snapRes);
          setRotateCursorWorld(snapRes.point);
          return;
        }

        setActiveSnap(null);
        // Capture snapshot lazily if user applied a numeric rotation and then started sweeping again
        if (!rotateOriginSnapshotRef.current) {
          rotateOriginSnapshotRef.current = items;
          const selBounds = computePlanBounds(selectedItems, 0);
          let refAngleDeg = 0;
          if (selBounds) {
            const cx = (selBounds.minX + selBounds.maxX) / 2;
            const cy = (selBounds.minY + selBounds.maxY) / 2;
            if (Math.hypot(cx - rotateBasePoint.x, cy - rotateBasePoint.y) >= 0.08) {
              refAngleDeg =
                (Math.atan2(cy - rotateBasePoint.y, cx - rotateBasePoint.x) * 180) / Math.PI;
            }
          }
          rotateRefAngleDegRef.current = refAngleDeg;
        }

        if (Math.hypot(worldPt.x - rotateBasePoint.x, worldPt.y - rotateBasePoint.y) < 0.06) {
          return;
        }

        const cursorAngleDeg =
          (Math.atan2(worldPt.y - rotateBasePoint.y, worldPt.x - rotateBasePoint.x) * 180) /
          Math.PI;
        const rawDelta =
          (((cursorAngleDeg - rotateRefAngleDegRef.current) % 360) + 540) % 360 - 180;

        const activeStep = e.evt.altKey ? 0 : e.evt.shiftKey ? 45 : rotationSnapStep;
        let appliedDelta = roundToPrecision(rawDelta, 1);
        let snapped = false;
        if (activeStep > 0) {
          appliedDelta = Math.round(rawDelta / activeStep) * activeStep;
          if (appliedDelta === -180) appliedDelta = 180;
          snapped = true;
        }

        const rotatedItems = rotateFloorPlanItemsAroundPoint(
          rotateOriginSnapshotRef.current,
          selectedIds,
          appliedDelta,
          rotateBasePoint
        );
        onReplaceItemsLive(rotatedItems);
        setRotateLivePreview({
          deltaDeg: appliedDelta,
          cursorPt: worldPt,
          snapped,
          refAngleDeg: rotateRefAngleDegRef.current,
        });
        onRotateLiveDeltaChange?.(appliedDelta);
        return;
      }

      if (activeTool === 'lot-boundary') {
        const lastAnchor =
          lotDraftPoints.length > 0 ? lotDraftPoints[lotDraftPoints.length - 1] : null;
        const snapRes = runSmartSnap(worldPt, {
          anchor: lastAnchor,
          disableAll: e.evt.altKey,
          shiftConstrain: e.evt.shiftKey,
        });
        let candidate = snapRes.point;
        let showSnap: SnapResult | null = snapRes;

        if (lotDraftPoints.length >= 3) {
          const first = lotDraftPoints[0];
          if (Math.hypot(worldPt.x - first.x, worldPt.y - first.y) <= 0.45) {
            candidate = first;
            showSnap = null;
          }
        }
        setLotDraftCursor(candidate);
        setActiveSnap(
          parsedDraftLength !== null && parsedDraftAngle !== null ? null : showSnap
        );
        return;
      }

      if (activeTool === 'wall') {
        if (wallDraftStart) {
          const snapRes = runSmartSnap(worldPt, {
            anchor: wallDraftStart,
            disableAll: e.evt.altKey,
            shiftConstrain: e.evt.shiftKey,
          });
          setWallDraftEnd(snapRes.point);
          setActiveSnap(
            parsedDraftLength !== null && parsedDraftAngle !== null ? null : snapRes
          );
        } else {
          const snapRes = runSmartSnap(worldPt, {
            disableAll: e.evt.altKey,
          });
          setActiveSnap(snapRes);
          setGhost({
            x: snapRes.point.x,
            y: snapRes.point.y,
            rotation: 0,
            thickness: 0.15,
            snappedToWall: false,
          });
        }
        return;
      }

      setActiveSnap(null);

      if (activeTool === 'door' || activeTool === 'window') {
        const wallSnap = !e.evt.altKey ? snapPointToNearestWall(worldPt, walls, 0.45, true) : null;
        if (wallSnap) {
          setGhost({
            x: wallSnap.x,
            y: wallSnap.y,
            rotation: wallSnap.rotation,
            thickness: wallSnap.thickness,
            snappedToWall: true,
          });
        } else {
          const snapped = snapPointToGrid(worldPt, snapToGrid && !e.evt.altKey);
          setGhost({
            x: snapped.x,
            y: snapped.y,
            rotation: 0,
            thickness: 0.16,
            snappedToWall: false,
          });
        }
        return;
      }

      if (activeTool !== 'select') {
        const snapped = snapPointToGrid(worldPt, snapToGrid && !e.evt.altKey);
        setGhost({
          x: snapped.x,
          y: snapped.y,
          rotation: 0,
          thickness: 0,
          snappedToWall: false,
        });
      } else {
        setGhost(null);
      }
    };

    const handleMouseUp = () => {
      if (isPanning) {
        setIsPanning(false);
        panOriginRef.current = null;
        return;
      }
      if (marquee) {
        const dxPx = (marquee.current.x - marquee.start.x) * PIXELS_PER_METER * scale;
        const dyPx = (marquee.current.y - marquee.start.y) * PIXELS_PER_METER * scale;
        const dragged = Math.hypot(dxPx, dyPx) > 5;
        if (dragged) {
          const matchedIds = getItemsInMarquee(items, {
            minX: marquee.start.x,
            minY: marquee.start.y,
            maxX: marquee.current.x,
            maxY: marquee.current.y,
          });
          if (marquee.additive) {
            onAddSelectItems(matchedIds);
          } else {
            onSelectItems(matchedIds);
          }
        } else if (!marquee.additive) {
          onSelectItems([]);
        }
        setMarquee(null);
      }
    };

    // Determine Transformer anchors for selected item type
    const enabledAnchors = useMemo(() => {
      if (!selectedItem) return [];
      if (selectedItem.type === 'furniture') {
        return [
          'top-left',
          'top-center',
          'top-right',
          'middle-left',
          'middle-right',
          'bottom-left',
          'bottom-center',
          'bottom-right',
        ];
      }
      if (selectedItem.type === 'door' || selectedItem.type === 'window') {
        return ['middle-left', 'middle-right'];
      }
      return [];
    }, [selectedItem]);

    // Resolve active wall endpoint using optional manual length/angle overrides
    const resolvedWallEnd = useMemo(() => {
      if (!wallDraftStart) return null;
      const pointerEnd = wallDraftEnd ?? wallDraftStart;
      return resolveDraftEndpoint(
        wallDraftStart,
        pointerEnd,
        parsedDraftLength,
        parsedDraftAngle
      );
    }, [parsedDraftAngle, parsedDraftLength, wallDraftEnd, wallDraftStart]);

    // Resolve active lot boundary cursor using optional manual length/angle overrides
    const resolvedLotCursor = useMemo(() => {
      if (lotDraftPoints.length === 0) return lotDraftCursor;
      const last = lotDraftPoints[lotDraftPoints.length - 1];
      const pointerEnd = lotDraftCursor ?? last;
      return resolveDraftEndpoint(
        last,
        pointerEnd,
        parsedDraftLength,
        parsedDraftAngle
      );
    }, [lotDraftCursor, lotDraftPoints, parsedDraftAngle, parsedDraftLength]);

    // Live wall preview metrics
    const wallPreviewInfo = useMemo(() => {
      if (!wallDraftStart || !resolvedWallEnd) return null;
      const len = getWallLength({
        x1: wallDraftStart.x,
        y1: wallDraftStart.y,
        x2: resolvedWallEnd.x,
        y2: resolvedWallEnd.y,
      });
      const angle = getWallAngleDeg({
        x1: wallDraftStart.x,
        y1: wallDraftStart.y,
        x2: resolvedWallEnd.x,
        y2: resolvedWallEnd.y,
      });
      const x1 = metersToPx(wallDraftStart.x);
      const y1 = metersToPx(wallDraftStart.y);
      const x2 = metersToPx(resolvedWallEnd.x);
      const y2 = metersToPx(resolvedWallEnd.y);
      const midX = (x1 + x2) / 2;
      const midY = (y1 + y2) / 2;
      const rad = (angle * Math.PI) / 180;
      const offset = 26 / scale;
      const nx = -Math.sin(rad);
      const ny = Math.cos(rad);
      const sign = ny > 0.01 ? -1 : 1;
      const labelX = midX + nx * offset * sign;
      const labelY = midY + ny * offset * sign;
      return { x1, y1, x2, y2, len, angle, labelX, labelY };
    }, [wallDraftStart, resolvedWallEnd, scale]);

    // When a wall draft starts along an existing wall, keep showing its distances from the
    // host wall's endpoints unless activeSnap is already displaying guides on that same wall.
    const startWallRefDims = useMemo(() => {
      if (activeTool !== 'wall' || !wallDraftStart) return [];
      const hostDims = getHostWallEndDimensions(wallDraftStart, walls);
      if (hostDims.length === 0) return [];

      const activeRefs = activeSnap?.referenceDimensions ?? [];
      if (activeRefs.length > 0) {
        // Check if activeSnap is already measuring along the same host wall
        const hostEndpoints = hostDims.flatMap((d) => [
          { x: d.x1, y: d.y1 },
          { x: d.x2, y: d.y2 },
        ]);
        const overlapsSameWall = activeRefs.some(
          (r) =>
            r.style === 'along-wall' &&
            hostEndpoints.some(
              (ep) =>
                (Math.hypot(r.x1 - ep.x, r.y1 - ep.y) < 0.02 ||
                  Math.hypot(r.x2 - ep.x, r.y2 - ep.y) < 0.02) &&
                !(Math.hypot(ep.x - wallDraftStart.x, ep.y - wallDraftStart.y) < 0.02)
            )
        );
        if (overlapsSameWall) return [];
      }
      return hostDims;
    }, [activeSnap, activeTool, wallDraftStart, walls]);

    // Active line-drafting bar state (shown for Wall after start click, or Lot Boundary after P1)
    const activeLineDraft = useMemo(() => {
      if (activeTool === 'wall' && wallDraftStart && resolvedWallEnd) {
        return {
          mode: 'wall' as const,
          liveLength: getWallLength({
            x1: wallDraftStart.x,
            y1: wallDraftStart.y,
            x2: resolvedWallEnd.x,
            y2: resolvedWallEnd.y,
          }),
          liveAngle: getWallAngleDeg({
            x1: wallDraftStart.x,
            y1: wallDraftStart.y,
            x2: resolvedWallEnd.x,
            y2: resolvedWallEnd.y,
          }),
          endPt: resolvedWallEnd,
        };
      }
      if (activeTool === 'lot-boundary' && lotDraftPoints.length > 0 && resolvedLotCursor) {
        const last = lotDraftPoints[lotDraftPoints.length - 1];
        return {
          mode: 'lot-boundary' as const,
          liveLength: getWallLength({
            x1: last.x,
            y1: last.y,
            x2: resolvedLotCursor.x,
            y2: resolvedLotCursor.y,
          }),
          liveAngle: getWallAngleDeg({
            x1: last.x,
            y1: last.y,
            x2: resolvedLotCursor.x,
            y2: resolvedLotCursor.y,
          }),
          endPt: resolvedLotCursor,
        };
      }
      return null;
    }, [activeTool, lotDraftPoints, resolvedLotCursor, resolvedWallEnd, wallDraftStart]);

    const handleCommitActiveLineSegment = useCallback(() => {
      if (!activeLineDraft) return;
      if (activeLineDraft.mode === 'wall' && wallDraftStart) {
        commitWallSegment(wallDraftStart, activeLineDraft.endPt);
      } else if (activeLineDraft.mode === 'lot-boundary') {
        commitLotCorner(activeLineDraft.endPt);
      }
    }, [activeLineDraft, commitLotCorner, commitWallSegment, wallDraftStart]);

    const handleFinishActiveLineDraft = useCallback(() => {
      setWallDraftStart(null);
      setWallDraftEnd(null);
      setLotDraftPoints([]);
      setLotDraftCursor(null);
      setActiveSnap(null);
      clearDraftOverrides();
    }, [clearDraftOverrides]);

    const cursorClass = isPanning
      ? 'cursor-grabbing'
      : isSpaceHeld
        ? 'cursor-grab'
        : isRotateMode
          ? 'cursor-crosshair'
          : activeTool === 'select'
            ? 'cursor-default'
            : 'cursor-crosshair';

    return (
      <div
        ref={containerRef}
        id="floorplan-canvas-container"
        className={`relative flex-1 h-full overflow-hidden select-none ${cursorClass}`}
        onContextMenu={(e) => e.preventDefault()}
        onMouseLeave={() => {
          onCursorMove(null);
          setGhost(null);
          setActiveSnap(null);
        }}
      >
        {activeLineDraft && (
          <DraftDimensionBar
            mode={activeLineDraft.mode}
            lotCornerCount={lotDraftPoints.length}
            liveLength={activeLineDraft.liveLength}
            liveAngle={activeLineDraft.liveAngle}
            lengthInput={draftLengthInput}
            angleInput={draftAngleInput}
            lengthInputRef={draftLengthInputRef}
            onLengthInputChange={setDraftLengthInput}
            onAngleInputChange={setDraftAngleInput}
            onCommitSegment={handleCommitActiveLineSegment}
            onClearOverrides={clearDraftOverrides}
            onCloseLot={
              activeLineDraft.mode === 'lot-boundary' && lotDraftPoints.length >= 3
                ? () => commitLotDraft(lotDraftPoints)
                : undefined
            }
            onFinishDraft={handleFinishActiveLineDraft}
          />
        )}

        <Stage
          ref={stageRef}
          width={viewport.width}
          height={viewport.height}
          x={stagePos.x}
          y={stagePos.y}
          scaleX={scale}
          scaleY={scale}
          onWheel={handleWheel}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onDblClick={handleDblClick}
        >
          {/* Layer 1: Dynamic Infinite 0.5m Grid */}
          <GridLayer
            stageX={stagePos.x}
            stageY={stagePos.y}
            scale={scale}
            viewportWidth={viewport.width}
            viewportHeight={viewport.height}
            canvasBg={CANVAS_BG}
          />

          {/* Layer 2: Floor Plan Architecture & Furniture */}
          <Layer ref={draftLayerRef} name="draft-layer">
            {/* Hidden white sheet revealed synchronously during HiDPI PNG export */}
            <Rect ref={exportBgRef} visible={false} listening={false} />

            {/* Site Lot Boundaries rendered beneath building elements */}
            {lotBoundaries.map((lot) => (
              <LotBoundaryShape
                key={lot.id}
                lot={lot}
                isSelected={selectedIdSet.has(lot.id)}
                isMultiSelected={isMultiSelected && selectedIdSet.has(lot.id)}
                isSelectMode={isSelectInteractive}
                snapToGrid={snapToGrid}
                scale={scale}
                onSelect={(additive) => handleShapeSelect(lot.id, additive)}
                onDragStartSnapshot={handleDragStartSnapshot}
                onUpdateLive={(fn) =>
                  onUpdateItemLive(lot.id, (prev) =>
                    prev.type === 'lot-boundary' ? fn(prev) : prev
                  )
                }
                onUpdateCommit={(fn) =>
                  onUpdateItemCommit(lot.id, (prev) =>
                    prev.type === 'lot-boundary' ? fn(prev) : prev
                  )
                }
                onGroupDragMove={(dx, dy) => handleGroupDragMove(lot.id, dx, dy, true)}
                onGroupDragEnd={handleGroupDragEnd}
                onCommitSnapshot={handleCommitSnapshot}
                onSnapCorner={(pt, exLotId, anchorPt, mods) => {
                  const res = runSmartSnap(pt, {
                    excludeLotId: exLotId,
                    anchor: anchorPt,
                    disableAll: mods.altKey,
                    shiftConstrain: mods.shiftKey,
                  });
                  setActiveSnap(res);
                  return res.point;
                }}
                onSnapMoveDelta={(dx, dy, alt) =>
                  handleSnapMoveDelta(lot.id, dx, dy, alt, 0.5)
                }
                onClearSnap={() => setActiveSnap(null)}
              />
            ))}

            {/* Furniture blocks rendered below walls/openings */}
            {furniture.map((item) => (
              <FurnitureShape
                key={item.id}
                item={item}
                isSelected={selectedIdSet.has(item.id)}
                isMultiSelected={isMultiSelected && selectedIdSet.has(item.id)}
                isSelectMode={isSelectInteractive}
                snapToGrid={snapToGrid}
                onSelect={(additive) => handleShapeSelect(item.id, additive)}
                onDragStartSnapshot={handleDragStartSnapshot}
                onUpdateLive={(fn) =>
                  onUpdateItemLive(item.id, (prev) =>
                    prev.type === 'furniture' ? fn(prev) : prev
                  )
                }
                onGroupDragMove={(dx, dy) => handleGroupDragMove(item.id, dx, dy, false)}
                onCommitSnapshot={handleCommitSnapshot}
                onSnapMoveDelta={(dx, dy, alt) =>
                  handleSnapMoveDelta(item.id, dx, dy, alt, 0.25)
                }
                onClearSnap={() => setActiveSnap(null)}
                registerNode={registerNode}
              />
            ))}

            {/* Structural Walls */}
            {walls.map((wall) => (
              <WallShape
                key={wall.id}
                wall={wall}
                isSelected={selectedIdSet.has(wall.id)}
                isMultiSelected={isMultiSelected && selectedIdSet.has(wall.id)}
                isSelectMode={isSelectInteractive}
                showDimensions={showDimensions}
                snapToGrid={snapToGrid}
                scale={scale}
                allWalls={walls}
                onSelect={(additive) => handleShapeSelect(wall.id, additive)}
                onDragStartSnapshot={handleDragStartSnapshot}
                onUpdateLive={(fn) =>
                  onUpdateItemLive(wall.id, (prev) =>
                    prev.type === 'wall' ? fn(prev) : prev
                  )
                }
                onGroupDragMove={(dx, dy) => handleGroupDragMove(wall.id, dx, dy, true)}
                onGroupDragEnd={handleGroupDragEnd}
                onCommitSnapshot={handleCommitSnapshot}
                onSnapEndpoint={(pt, exId, anchorPt, mods, extAxis) => {
                  const res = runSmartSnap(pt, {
                    excludeWallId: exId,
                    anchor: anchorPt,
                    extensionAxis: extAxis,
                    disableAll: mods.altKey,
                    shiftConstrain: mods.shiftKey,
                  });
                  setActiveSnap(res);
                  return res.point;
                }}
                onSnapMoveDelta={(dx, dy, alt) =>
                  handleSnapMoveDelta(wall.id, dx, dy, alt, 0.5)
                }
                onClearSnap={() => setActiveSnap(null)}
              />
            ))}

            {/* Doors (overlay wall mask + swing arc) */}
            {doors.map((door) => (
              <DoorShape
                key={door.id}
                door={door}
                isSelected={selectedIdSet.has(door.id)}
                isMultiSelected={isMultiSelected && selectedIdSet.has(door.id)}
                isSelectMode={isSelectInteractive}
                snapToGrid={snapToGrid}
                canvasBg={CANVAS_BG}
                walls={walls}
                onSelect={(additive) => handleShapeSelect(door.id, additive)}
                onDragStartSnapshot={handleDragStartSnapshot}
                onUpdateLive={(fn) =>
                  onUpdateItemLive(door.id, (prev) =>
                    prev.type === 'door' ? fn(prev) : prev
                  )
                }
                onGroupDragMove={(dx, dy) => handleGroupDragMove(door.id, dx, dy, false)}
                onCommitSnapshot={handleCommitSnapshot}
                onSnapMoveDelta={(dx, dy, alt) =>
                  handleSnapMoveDelta(door.id, dx, dy, alt, 0.25)
                }
                onClearSnap={() => setActiveSnap(null)}
                registerNode={registerNode}
              />
            ))}

            {/* Windows */}
            {windows.map((win) => (
              <WindowShape
                key={win.id}
                win={win}
                isSelected={selectedIdSet.has(win.id)}
                isMultiSelected={isMultiSelected && selectedIdSet.has(win.id)}
                isSelectMode={isSelectInteractive}
                snapToGrid={snapToGrid}
                canvasBg={CANVAS_BG}
                walls={walls}
                onSelect={(additive) => handleShapeSelect(win.id, additive)}
                onDragStartSnapshot={handleDragStartSnapshot}
                onUpdateLive={(fn) =>
                  onUpdateItemLive(win.id, (prev) =>
                    prev.type === 'window' ? fn(prev) : prev
                  )
                }
                onGroupDragMove={(dx, dy) => handleGroupDragMove(win.id, dx, dy, false)}
                onCommitSnapshot={handleCommitSnapshot}
                onSnapMoveDelta={(dx, dy, alt) =>
                  handleSnapMoveDelta(win.id, dx, dy, alt, 0.25)
                }
                onClearSnap={() => setActiveSnap(null)}
                registerNode={registerNode}
              />
            ))}

            {/* Room Labels */}
            {labels.map((label) => (
              <RoomLabelShape
                key={label.id}
                label={label}
                isSelected={selectedIdSet.has(label.id)}
                isMultiSelected={isMultiSelected && selectedIdSet.has(label.id)}
                isSelectMode={isSelectInteractive}
                snapToGrid={snapToGrid}
                onSelect={(additive) => handleShapeSelect(label.id, additive)}
                onDragStartSnapshot={handleDragStartSnapshot}
                onUpdateLive={(fn) =>
                  onUpdateItemLive(label.id, (prev) =>
                    prev.type === 'room-label' ? fn(prev) : prev
                  )
                }
                onGroupDragMove={(dx, dy) => handleGroupDragMove(label.id, dx, dy, false)}
                onCommitSnapshot={handleCommitSnapshot}
                onSnapMoveDelta={(dx, dy, alt) =>
                  handleSnapMoveDelta(label.id, dx, dy, alt, 0.25)
                }
                onClearSnap={() => setActiveSnap(null)}
                onRequestEdit={onRequestLabelEdit}
                registerNode={registerNode}
              />
            ))}
          </Layer>

          {/* Layer 3: Interactive Overlays, Live Wall Measurement & Transformer */}
          <Layer ref={overlayLayerRef} name="overlay-layer">
            {/* Transformer for resizing & rotating Furniture, Doors, Windows, Labels */}
            <Transformer
              ref={transformerRef}
              enabledAnchors={enabledAnchors}
              rotateEnabled
              rotationSnaps={rotationSnaps}
              rotationSnapTolerance={rotationSnapStep >= 45 ? 10 : 7}
              borderStroke="#2563EB"
              borderStrokeWidth={1.2}
              anchorFill="#FFFFFF"
              anchorStroke="#1D4ED8"
              anchorSize={8}
              anchorCornerRadius={2}
              keepRatio={false}
              onTransform={(e) => {
                const tr = transformerRef.current;
                const node = tr?.nodes()[0];
                if (!tr || !node) return;
                if (tr.getActiveAnchor() !== 'rotater') {
                  if (liveRotationBadge) setLiveRotationBadge(null);
                  return;
                }
                const altBypass = Boolean((e.evt as MouseEvent | undefined)?.altKey);
                let deg = normalizeAngle(node.rotation());
                let snapped = false;
                if (!altBypass && rotationSnapStep > 0) {
                  const candidate = snapAngleToStep(deg, rotationSnapStep);
                  const diff = Math.min(
                    Math.abs(deg - candidate),
                    360 - Math.abs(deg - candidate)
                  );
                  if (diff <= 0.6) {
                    deg = candidate;
                    snapped = true;
                  }
                }
                setLiveRotationBadge({
                  x: node.x(),
                  y: node.y(),
                  angle: deg,
                  snapped,
                });
              }}
              onTransformEnd={() => setLiveRotationBadge(null)}
              boundBoxFunc={(oldBox, newBox) => {
                if (newBox.width < 24 || newBox.height < 14) {
                  return oldBox;
                }
                return newBox;
              }}
            />

            {/* Live Canvas Rotation Handle Angle & Quick-Snap Badge */}
            {liveRotationBadge && (() => {
              const inv = 1 / scale;
              const text = liveRotationBadge.snapped
                ? `${liveRotationBadge.angle}° · SNAP`
                : `${liveRotationBadge.angle}°`;
              const badgeW = Math.max(54, text.length * 6.8 + 14);
              return (
                <Group
                  x={liveRotationBadge.x}
                  y={liveRotationBadge.y - 44 * inv}
                  scaleX={inv}
                  scaleY={inv}
                  listening={false}
                >
                  <Rect
                    x={-badgeW / 2}
                    y={-12}
                    width={badgeW}
                    height={24}
                    fill={liveRotationBadge.snapped ? '#059669' : '#0F172A'}
                    cornerRadius={6}
                    shadowColor="rgba(15, 23, 42, 0.25)"
                    shadowBlur={8}
                    shadowOffsetY={2}
                  />
                  <Text
                    x={-badgeW / 2}
                    y={-5.5}
                    width={badgeW}
                    align="center"
                    text={text}
                    fontSize={10.5}
                    fontFamily="JetBrains Mono, monospace"
                    fontStyle="700"
                    fill="#FFFFFF"
                  />
                </Group>
              );
            })()}

            {/* Live Lot Boundary Polygon Plotting Preview */}
            {activeTool === 'lot-boundary' && (() => {
              const previewPoints = resolvedLotCursor
                ? [...lotDraftPoints, resolvedLotCursor]
                : lotDraftPoints;
              const isClosing =
                lotDraftPoints.length >= 3 &&
                resolvedLotCursor !== null &&
                Math.hypot(
                  resolvedLotCursor.x - lotDraftPoints[0].x,
                  resolvedLotCursor.y - lotDraftPoints[0].y
                ) < 0.05;
              const flatPreview = previewPoints.flatMap((p) => [metersToPx(p.x), metersToPx(p.y)]);
              const lastPlaced =
                lotDraftPoints.length > 0 ? lotDraftPoints[lotDraftPoints.length - 1] : null;
              const activeLen =
                lastPlaced && resolvedLotCursor
                  ? Math.hypot(resolvedLotCursor.x - lastPlaced.x, resolvedLotCursor.y - lastPlaced.y)
                  : 0;
              const activeAngle =
                lastPlaced && resolvedLotCursor
                  ? getWallAngleDeg({
                      x1: lastPlaced.x,
                      y1: lastPlaced.y,
                      x2: resolvedLotCursor.x,
                      y2: resolvedLotCursor.y,
                    })
                  : 0;
              const previewArea =
                previewPoints.length >= 3
                  ? computePolygonArea(isClosing ? lotDraftPoints : previewPoints)
                  : 0;

              return (
                <Group listening={false}>
                  {/* Translucent preview fill once 3+ points exist */}
                  {previewPoints.length >= 3 && (
                    <Line
                      points={flatPreview}
                      closed
                      fill="rgba(15, 118, 110, 0.08)"
                    />
                  )}

                  {/* Surveyor dash-dot boundary lines */}
                  {previewPoints.length >= 2 && (
                    <Line
                      points={flatPreview}
                      closed={isClosing}
                      stroke="#0F766E"
                      strokeWidth={2.2 / scale}
                      dash={[12 / scale, 5 / scale, 3 / scale, 5 / scale]}
                    />
                  )}

                  {/* Initial cursor snap dot before first click */}
                  {lotDraftPoints.length === 0 && resolvedLotCursor && (
                    <Circle
                      x={metersToPx(resolvedLotCursor.x)}
                      y={metersToPx(resolvedLotCursor.y)}
                      radius={5 / scale}
                      fill="#0F766E"
                      stroke="#FFFFFF"
                      strokeWidth={2 / scale}
                    />
                  )}

                  {/* Placed corner markers */}
                  {lotDraftPoints.map((pt, idx) => {
                    const isFirst = idx === 0;
                    const highlightClose = isFirst && isClosing;
                    return (
                      <Group key={`draft-lot-pt-${idx}`}>
                        {highlightClose && (
                          <Circle
                            x={metersToPx(pt.x)}
                            y={metersToPx(pt.y)}
                            radius={12 / scale}
                            fill="rgba(16, 185, 129, 0.22)"
                            stroke="#059669"
                            strokeWidth={1.8 / scale}
                          />
                        )}
                        <Circle
                          x={metersToPx(pt.x)}
                          y={metersToPx(pt.y)}
                          radius={(highlightClose ? 6.5 : 5) / scale}
                          fill={isFirst ? '#0F766E' : '#FFFFFF'}
                          stroke="#0F766E"
                          strokeWidth={2 / scale}
                        />
                        <Text
                          x={metersToPx(pt.x) + 8 / scale}
                          y={metersToPx(pt.y) - 14 / scale}
                          text={highlightClose ? 'P1 · Click to close' : `P${idx + 1}`}
                          fontSize={10 / scale}
                          fontFamily="JetBrains Mono, monospace"
                          fontStyle="700"
                          fill="#0F766E"
                        />
                      </Group>
                    );
                  })}

                  {/* Target preview endpoint dot when locked */}
                  {lastPlaced && resolvedLotCursor && activeLen >= 0.1 && !isClosing && (
                    <Circle
                      x={metersToPx(resolvedLotCursor.x)}
                      y={metersToPx(resolvedLotCursor.y)}
                      radius={4.5 / scale}
                      fill="#0F766E"
                      stroke="#FFFFFF"
                      strokeWidth={1.8 / scale}
                    />
                  )}

                  {/* Floating live edge length, angle, and running area badge */}
                  {lastPlaced && resolvedLotCursor && activeLen >= 0.1 && (() => {
                    const mx = metersToPx((lastPlaced.x + resolvedLotCursor.x) / 2);
                    const my = metersToPx((lastPlaced.y + resolvedLotCursor.y) / 2);
                    const rad = (activeAngle * Math.PI) / 180;
                    const lx = mx - Math.sin(rad) * (24 / scale);
                    const ly = my + Math.cos(rad) * (24 / scale);
                    const badgeText =
                      previewArea > 0
                        ? `${formatMeters(activeLen)} · ${Math.round(activeAngle)}° · ${formatArea(previewArea)}`
                        : `${formatMeters(activeLen)} · ${Math.round(activeAngle)}°`;
                    const badgeW = Math.max(114, badgeText.length * 6.8 + 16);
                    return (
                      <Group x={lx} y={ly} scaleX={1 / scale} scaleY={1 / scale}>
                        <Rect
                          x={-badgeW / 2}
                          y={-13}
                          width={badgeW}
                          height={26}
                          fill="#0F766E"
                          cornerRadius={6}
                          shadowColor="rgba(15, 23, 42, 0.25)"
                          shadowBlur={8}
                          shadowOffsetY={2}
                        />
                        <Text
                          x={-badgeW / 2}
                          y={-6}
                          width={badgeW}
                          align="center"
                          text={badgeText}
                          fontSize={11}
                          fontFamily="JetBrains Mono, monospace"
                          fontStyle="600"
                          fill="#FFFFFF"
                        />
                      </Group>
                    );
                  })()}
                </Group>
              );
            })()}

            {/* Wall starting snap indicator before first click */}
            {activeTool === 'wall' && !wallDraftStart && ghost && (
              <Circle
                x={metersToPx(ghost.x)}
                y={metersToPx(ghost.y)}
                radius={5 / scale}
                fill="#2563EB"
                stroke="#FFFFFF"
                strokeWidth={2 / scale}
                listening={false}
              />
            )}

            {/* Active Wall Draft + Live Length Readout in Meters */}
            {activeTool === 'wall' && wallPreviewInfo && (
              <Group listening={false}>
                <Line
                  points={[
                    wallPreviewInfo.x1,
                    wallPreviewInfo.y1,
                    wallPreviewInfo.x2,
                    wallPreviewInfo.y2,
                  ]}
                  stroke="#1D4ED8"
                  strokeWidth={metersToPx(0.15)}
                  lineCap="square"
                  opacity={0.72}
                />
                <Circle
                  x={wallPreviewInfo.x1}
                  y={wallPreviewInfo.y1}
                  radius={5 / scale}
                  fill="#FFFFFF"
                  stroke="#1D4ED8"
                  strokeWidth={2 / scale}
                />
                <Circle
                  x={wallPreviewInfo.x2}
                  y={wallPreviewInfo.y2}
                  radius={5 / scale}
                  fill="#1D4ED8"
                  stroke="#FFFFFF"
                  strokeWidth={2 / scale}
                />
                {/* Floating Live Metric Badge */}
                <Group
                  x={wallPreviewInfo.labelX}
                  y={wallPreviewInfo.labelY}
                  scaleX={1 / scale}
                  scaleY={1 / scale}
                >
                  <Rect
                    x={-54}
                    y={-13}
                    width={108}
                    height={26}
                    fill="#0F172A"
                    cornerRadius={6}
                    shadowColor="rgba(15, 23, 42, 0.25)"
                    shadowBlur={8}
                    shadowOffsetY={2}
                  />
                  <Text
                    x={-54}
                    y={-6}
                    width={108}
                    align="center"
                    text={`${formatMeters(wallPreviewInfo.len)} · ${Math.round(wallPreviewInfo.angle)}°`}
                    fontSize={11}
                    fontFamily="JetBrains Mono, monospace"
                    fontStyle="600"
                    fill="#FFFFFF"
                  />
                </Group>
              </Group>
            )}

            {/* Live Ghost Preview for Door */}
            {activeTool === 'door' && ghost && (
              <Group
                x={metersToPx(ghost.x)}
                y={metersToPx(ghost.y)}
                rotation={ghost.rotation}
                opacity={0.75}
                listening={false}
              >
                <Rect
                  x={-metersToPx(0.45)}
                  y={-metersToPx(ghost.thickness) / 2}
                  width={metersToPx(0.9)}
                  height={metersToPx(ghost.thickness)}
                  fill={ghost.snappedToWall ? '#DBEAFE' : '#E2E8F0'}
                  stroke="#1D4ED8"
                  strokeWidth={1.5}
                />
                <Arc
                  x={-metersToPx(0.45)}
                  y={0}
                  innerRadius={0}
                  outerRadius={metersToPx(0.9)}
                  angle={90}
                  rotation={0}
                  fill="rgba(37, 99, 235, 0.1)"
                  stroke="#2563EB"
                  strokeWidth={1.2}
                  dash={[4, 3]}
                />
                <Line
                  points={[-metersToPx(0.45), 0, -metersToPx(0.45), metersToPx(0.9)]}
                  stroke="#1D4ED8"
                  strokeWidth={3}
                />
              </Group>
            )}

            {/* Live Ghost Preview for Window */}
            {activeTool === 'window' && ghost && (
              <Group
                x={metersToPx(ghost.x)}
                y={metersToPx(ghost.y)}
                rotation={ghost.rotation}
                opacity={0.8}
                listening={false}
              >
                <Rect
                  x={-metersToPx(0.75)}
                  y={-metersToPx(ghost.thickness) / 2}
                  width={metersToPx(1.5)}
                  height={metersToPx(ghost.thickness)}
                  fill="#DBEAFE"
                  stroke="#1D4ED8"
                  strokeWidth={1.6}
                />
                <Line
                  points={[-metersToPx(0.75), 0, metersToPx(0.75), 0]}
                  stroke="#2563EB"
                  strokeWidth={1.4}
                />
              </Group>
            )}

            {/* Live Ghost Preview for Room Label */}
            {activeTool === 'room-label' && ghost && (
              <Group
                x={metersToPx(ghost.x)}
                y={metersToPx(ghost.y)}
                opacity={0.75}
                listening={false}
              >
                <Rect
                  x={-55}
                  y={-18}
                  width={110}
                  height={36}
                  fill="#EFF6FF"
                  stroke="#2563EB"
                  strokeWidth={1.2}
                  dash={[4, 3]}
                  cornerRadius={6}
                />
                <Text
                  x={-55}
                  y={-6}
                  width={110}
                  align="center"
                  text="NEW ROOM"
                  fontSize={12}
                  fontFamily="Inter, sans-serif"
                  fontStyle="700"
                  fill="#1D4ED8"
                />
              </Group>
            )}

            {/* Live Ghost Preview for Furniture, Kitchen & Generated CAD Blocks */}
            {activeTool.startsWith('furniture-') &&
              ghost && (() => {
                const isCustom = activeTool === 'furniture-custom' && pendingGeneratedBlock;
                const kind: FurnitureKind = isCustom
                  ? pendingGeneratedBlock.kind
                  : (activeTool.replace('furniture-', '') as FurnitureKind);
                const def = FURNITURE_DEFAULTS[kind];
                const widthM = isCustom ? pendingGeneratedBlock.width : def.width;
                const heightM = isCustom ? pendingGeneratedBlock.height : def.height;
                const label = isCustom ? pendingGeneratedBlock.label : def.label;
                const customShapes = isCustom ? pendingGeneratedBlock.customShapes : undefined;

                return (
                  <Group
                    x={metersToPx(ghost.x)}
                    y={metersToPx(ghost.y)}
                    opacity={0.72}
                    listening={false}
                  >
                    <FurnitureVisuals
                      kind={kind}
                      widthMeters={widthM}
                      heightMeters={heightM}
                      label={label}
                      customShapes={customShapes}
                      isSelected
                    />
                  </Group>
                );
              })()}

            {/* Subtle Group Bounding Box when multiple objects are selected */}
            {multiSelectBounds && activeTool === 'select' && (() => {
              const gx = metersToPx(multiSelectBounds.minX);
              const gy = metersToPx(multiSelectBounds.minY);
              const gw = metersToPx(multiSelectBounds.width);
              const gh = metersToPx(multiSelectBounds.height);
              const badgeText = `${selectedIds.length} selected`;
              const badgeW = Math.max(66, badgeText.length * 6.5 + 14);
              const inv = 1 / scale;
              return (
                <Group listening={false}>
                  <Rect
                    x={gx}
                    y={gy}
                    width={gw}
                    height={gh}
                    stroke="#2563EB"
                    strokeWidth={1.25 * inv}
                    dash={[6 * inv, 4 * inv]}
                    fill="rgba(37, 99, 235, 0.025)"
                    cornerRadius={4 * inv}
                  />
                  <Group x={gx} y={gy - 22 * inv} scaleX={inv} scaleY={inv}>
                    <Rect
                      x={0}
                      y={0}
                      width={badgeW}
                      height={18}
                      fill="#1D4ED8"
                      cornerRadius={4}
                    />
                    <Text
                      x={0}
                      y={4}
                      width={badgeW}
                      align="center"
                      text={badgeText}
                      fontSize={9.5}
                      fontFamily="JetBrains Mono, monospace"
                      fontStyle="600"
                      fill="#FFFFFF"
                    />
                  </Group>
                </Group>
              );
            })()}

            {/* Active Marquee Selection Rectangle */}
            {marquee && (() => {
              const minX = Math.min(marquee.start.x, marquee.current.x);
              const minY = Math.min(marquee.start.y, marquee.current.y);
              const wM = Math.abs(marquee.current.x - marquee.start.x);
              const hM = Math.abs(marquee.current.y - marquee.start.y);
              if (wM * PIXELS_PER_METER * scale < 4 && hM * PIXELS_PER_METER * scale < 4) {
                return null;
              }
              const hitCount = getItemsInMarquee(items, {
                minX,
                minY,
                maxX: minX + wM,
                maxY: minY + hM,
              }).length;
              const rx = metersToPx(minX);
              const ry = metersToPx(minY);
              const rw = metersToPx(wM);
              const rh = metersToPx(hM);
              const inv = 1 / scale;
              const countLabel = `${hitCount} ${hitCount === 1 ? 'item' : 'items'}`;
              const badgeW = Math.max(52, countLabel.length * 6.5 + 12);
              return (
                <Group listening={false}>
                  <Rect
                    x={rx}
                    y={ry}
                    width={rw}
                    height={rh}
                    fill="rgba(37, 99, 235, 0.10)"
                    stroke="#2563EB"
                    strokeWidth={1.3 * inv}
                    dash={[5 * inv, 3 * inv]}
                  />
                  {hitCount > 0 && (
                    <Group x={rx + rw - badgeW * inv} y={ry + rh + 6 * inv} scaleX={inv} scaleY={inv}>
                      <Rect
                        x={0}
                        y={0}
                        width={badgeW}
                        height={18}
                        fill="#0F172A"
                        cornerRadius={4}
                      />
                      <Text
                        x={0}
                        y={4}
                        width={badgeW}
                        align="center"
                        text={countLabel}
                        fontSize={9.5}
                        fontFamily="JetBrains Mono, monospace"
                        fontStyle="600"
                        fill="#FFFFFF"
                      />
                    </Group>
                  )}
                </Group>
              );
            })()}

            {/* Interactive Base-Point Rotate Mode Overlay (Pivot Reticle, Rays, Swept Arc & Badge) */}
            {isRotateMode && !rotateBasePoint && rotateCursorWorld && (() => {
              const px = metersToPx(rotateCursorWorld.x);
              const py = metersToPx(rotateCursorWorld.y);
              const inv = 1 / scale;
              return (
                <Group x={px} y={py} scaleX={inv} scaleY={inv} listening={false}>
                  <Circle
                    radius={11}
                    fill="rgba(15, 118, 110, 0.12)"
                    stroke="#0F766E"
                    strokeWidth={1.6}
                    dash={[3, 2]}
                  />
                  <Line points={[-15, 0, 15, 0]} stroke="#0F766E" strokeWidth={1.3} />
                  <Line points={[0, -15, 0, 15]} stroke="#0F766E" strokeWidth={1.3} />
                  <Circle radius={3} fill="#FFFFFF" stroke="#0F766E" strokeWidth={1.8} />
                </Group>
              );
            })()}

            {isRotateMode && rotateBasePoint && (() => {
              const bx = metersToPx(rotateBasePoint.x);
              const by = metersToPx(rotateBasePoint.y);
              const inv = 1 / scale;
              const delta = rotateLivePreview?.deltaDeg ?? 0;
              const refDeg = rotateLivePreview?.refAngleDeg ?? 0;
              const refRad = (refDeg * Math.PI) / 180;
              const activeRad = ((refDeg + delta) * Math.PI) / 180;
              const cursorDistPx = rotateLivePreview
                ? Math.hypot(
                    metersToPx(rotateLivePreview.cursorPt.x) - bx,
                    metersToPx(rotateLivePreview.cursorPt.y) - by
                  )
                : 0;
              const rayLen = Math.max(72 * inv, cursorDistPx);
              const arcRadius = Math.max(30 * inv, Math.min(70 * inv, rayLen * 0.45));
              const refEndX = bx + Math.cos(refRad) * rayLen;
              const refEndY = by + Math.sin(refRad) * rayLen;
              const actEndX = bx + Math.cos(activeRad) * rayLen;
              const actEndY = by + Math.sin(activeRad) * rayLen;

              const absDelta = Math.abs(delta);
              const arcRotation = delta >= 0 ? refDeg : refDeg + delta;
              const isSnapped = Boolean(rotateLivePreview?.snapped && rotationSnapStep > 0);
              const sign = delta > 0 ? '+' : '';
              const badgeText = isSnapped
                ? `${sign}${delta}° · SNAP`
                : `${sign}${delta}°`;
              const badgeW = Math.max(54, badgeText.length * 6.8 + 14);
              const badgeDist = Math.max(56 * inv, rayLen * 0.65);
              const badgeX = bx + Math.cos(activeRad) * badgeDist;
              const badgeY = by + Math.sin(activeRad) * badgeDist - 18 * inv;

              return (
                <Group listening={false}>
                  {/* Swept angle wedge */}
                  {absDelta >= 0.5 && (
                    <Arc
                      x={bx}
                      y={by}
                      innerRadius={0}
                      outerRadius={arcRadius}
                      angle={absDelta}
                      rotation={arcRotation}
                      fill={isSnapped ? 'rgba(5, 150, 105, 0.14)' : 'rgba(37, 99, 235, 0.12)'}
                      stroke={isSnapped ? '#059669' : '#2563EB'}
                      strokeWidth={1.4 * inv}
                    />
                  )}

                  {/* Reference 0° ray */}
                  <Line
                    points={[bx, by, refEndX, refEndY]}
                    stroke="#64748B"
                    strokeWidth={1.2 * inv}
                    dash={[5 * inv, 4 * inv]}
                    opacity={0.75}
                  />

                  {/* Active rotated ray */}
                  <Line
                    points={[bx, by, actEndX, actEndY]}
                    stroke={isSnapped ? '#059669' : '#1D4ED8'}
                    strokeWidth={1.8 * inv}
                  />

                  {/* Locked Base Point Pivot Target Reticle */}
                  <Group x={bx} y={by} scaleX={inv} scaleY={inv}>
                    <Circle
                      radius={12}
                      fill="rgba(15, 118, 110, 0.14)"
                      stroke="#0F766E"
                      strokeWidth={1.8}
                    />
                    <Line points={[-16, 0, 16, 0]} stroke="#0F766E" strokeWidth={1.4} />
                    <Line points={[0, -16, 0, 16]} stroke="#0F766E" strokeWidth={1.4} />
                    <Circle radius={3.5} fill="#FFFFFF" stroke="#0F766E" strokeWidth={2} />
                  </Group>

                  {/* Live Floating Angle Badge */}
                  <Group x={badgeX} y={badgeY} scaleX={inv} scaleY={inv}>
                    <Rect
                      x={-badgeW / 2}
                      y={-12}
                      width={badgeW}
                      height={24}
                      fill={isSnapped ? '#059669' : '#0F172A'}
                      cornerRadius={6}
                      shadowColor="rgba(15, 23, 42, 0.24)"
                      shadowBlur={8}
                      shadowOffsetY={2}
                    />
                    <Text
                      x={-badgeW / 2}
                      y={-5.5}
                      width={badgeW}
                      align="center"
                      text={badgeText}
                      fontSize={10.5}
                      fontFamily="JetBrains Mono, monospace"
                      fontStyle="700"
                      fill="#FFFFFF"
                    />
                  </Group>
                </Group>
              );
            })()}

            {/* AutoCAD-style Smart OSNAP Glyphs & Alignment Tracking Guides */}
            <SnapOverlay
              snap={activeSnap}
              extraReferenceDimensions={startWallRefDims}
              scale={scale}
            />
          </Layer>
        </Stage>
      </div>
    );
  }
);

FloorPlanCanvas.displayName = 'FloorPlanCanvas';

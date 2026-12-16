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
  constrainWallAngle,
  createId,
  findNearestWallEndpoint,
  formatArea,
  formatMeters,
  getWallAngleDeg,
  getWallLength,
  metersToPx,
  pxToMeters,
  roundToPrecision,
  snapPointToGrid,
  snapPointToNearestWall,
} from '../../utils/geometry';
import { downloadDataUrl, sanitizeFilename } from '../../utils/serialization';
import { DoorShape } from './DoorShape';
import { FurnitureShape } from './FurnitureShape';
import { GridLayer } from './GridLayer';
import { LotBoundaryShape } from './LotBoundaryShape';
import { RoomLabelShape } from './RoomLabelShape';
import { WallShape } from './WallShape';
import { WindowShape } from './WindowShape';

export const CANVAS_BG = '#FAFAF8';
const MIN_SCALE = 0.25;
const MAX_SCALE = 4.0;

export interface FloorPlanCanvasHandle {
  zoomIn: () => void;
  zoomOut: () => void;
  resetZoom: () => void;
  fitToView: (overrideItems?: FloorPlanItem[]) => void;
  exportPng: (planName: string) => boolean;
  cancelActiveDraft: () => void;
  finishLotDraft: () => boolean;
  popLotDraftVertex: () => boolean;
}

interface FloorPlanCanvasProps {
  items: FloorPlanItem[];
  activeTool: ToolType;
  selectedId: string | null;
  snapToGrid: boolean;
  showDimensions: boolean;
  onSelect: (id: string | null) => void;
  onAddItem: (item: FloorPlanItem, select?: boolean) => void;
  onUpdateItemLive: (id: string, updater: (item: FloorPlanItem) => FloorPlanItem) => void;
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

export const FloorPlanCanvas = forwardRef<FloorPlanCanvasHandle, FloorPlanCanvasProps>(
  (
    {
      items,
      activeTool,
      selectedId,
      snapToGrid,
      showDimensions,
      onSelect,
      onAddItem,
      onUpdateItemLive,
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

    const [viewport, setViewport] = useState({ width: 900, height: 640 });
    const [stagePos, setStagePos] = useState({ x: 140, y: 110 });
    const [scale, setScale] = useState(1);

    // Pan state
    const [isSpaceHeld, setIsSpaceHeld] = useState(false);
    const [isPanning, setIsPanning] = useState(false);
    const panOriginRef = useRef<{ pointerX: number; pointerY: number; stageX: number; stageY: number } | null>(null);
    const didPanMoveRef = useRef(false);

    // Wall drawing state
    const [wallDraftStart, setWallDraftStart] = useState<Point2D | null>(null);
    const [wallDraftEnd, setWallDraftEnd] = useState<Point2D | null>(null);

    // Lot boundary polygon plotting state
    const [lotDraftPoints, setLotDraftPoints] = useState<Point2D[]>([]);
    const [lotDraftCursor, setLotDraftCursor] = useState<Point2D | null>(null);

    // Ghost preview for doors, windows, labels, furniture
    const [ghost, setGhost] = useState<GhostPlacement | null>(null);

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

    const selectedItem = useMemo(
      () => items.find((i) => i.id === selectedId) ?? null,
      [items, selectedId]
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

    // Track spacebar for pan mode
    useEffect(() => {
      const onKeyDown = (e: KeyboardEvent) => {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA') return;
        if (e.code === 'Space' && !e.repeat) {
          e.preventDefault();
          setIsSpaceHeld(true);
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
    }, []);

    // Sync scale up to parent HUD
    useEffect(() => {
      onScaleChange(scale);
    }, [scale, onScaleChange]);

    // Attach Konva Transformer to selected resizable non-wall, non-lot item
    useEffect(() => {
      const tr = transformerRef.current;
      if (!tr) return;
      if (
        activeTool === 'select' &&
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
    }, [selectedItem, activeTool, items]);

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
        onSetTool('select');
        return true;
      },
      [lotBoundaries.length, onAddItem, onSetTool]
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
          setGhost(null);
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

              exportBg.setAttrs({
                x: bx,
                y: by,
                width: bw,
                height: bh,
                fill: '#FFFFFF',
                visible: true,
              });

              stage.scale({ x: 1, y: 1 });
              stage.position({ x: -bx, y: -by });
              exportX = 0;
              exportY = 0;
              exportW = Math.ceil(bw);
              exportH = Math.ceil(bh);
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
        commitLotDraft,
        fitToView,
        items,
        lotDraftPoints,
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

    const snapEndpoint = useCallback(
      (rawPt: Point2D, excludeId?: string, disableSnap = false): Point2D => {
        if (disableSnap) {
          return { x: roundToPrecision(rawPt.x, 2), y: roundToPrecision(rawPt.y, 2) };
        }
        const nearCorner = findNearestWallEndpoint(rawPt, walls, 0.25, excludeId);
        if (nearCorner) return nearCorner;
        return snapPointToGrid(rawPt, snapToGrid);
      },
      [snapToGrid, walls]
    );

    const handleDragStartSnapshot = useCallback(() => {
      dragSnapshotRef.current = items;
    }, [items]);

    const handleCommitSnapshot = useCallback(() => {
      if (dragSnapshotRef.current) {
        onCommitLiveSnapshot(dragSnapshotRef.current);
        dragSnapshotRef.current = null;
      }
    }, [onCommitLiveSnapshot]);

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

      // Right-click finishes active wall chain or closes lot boundary
      if (e.evt.button === 2) {
        if (wallDraftStart) {
          setWallDraftStart(null);
          setWallDraftEnd(null);
        }
        if (activeTool === 'lot-boundary' && lotDraftPoints.length >= 3) {
          commitLotDraft(lotDraftPoints);
        }
        return;
      }

      const pointer = stage.getPointerPosition();
      if (!pointer) return;

      const clickedEmpty = e.target === stage;

      // Pan via middle click, Space+drag, or dragging empty canvas in Select mode
      if (e.evt.button === 1 || isSpaceHeld || (activeTool === 'select' && clickedEmpty && e.evt.button === 0)) {
        setIsPanning(true);
        didPanMoveRef.current = false;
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

      if (activeTool === 'lot-boundary') {
        let nextPt = snapPointToGrid(worldPt, snapToGrid && !e.evt.altKey);
        if (lotDraftPoints.length > 0 && e.evt.shiftKey) {
          nextPt = snapPointToGrid(
            constrainWallAngle(lotDraftPoints[lotDraftPoints.length - 1], worldPt),
            snapToGrid && !e.evt.altKey
          );
        }

        // Clicking close to the first corner (after >= 3 vertices) closes the lot polygon
        if (lotDraftPoints.length >= 3) {
          const first = lotDraftPoints[0];
          const distToStart = Math.hypot(worldPt.x - first.x, worldPt.y - first.y);
          if (distToStart <= 0.45) {
            commitLotDraft(lotDraftPoints);
            return;
          }
        }

        // Ignore duplicate click on exact same point as previous vertex
        if (lotDraftPoints.length > 0) {
          const prev = lotDraftPoints[lotDraftPoints.length - 1];
          if (Math.hypot(nextPt.x - prev.x, nextPt.y - prev.y) < 0.1) {
            return;
          }
        }

        setLotDraftPoints((prev) => [...prev, nextPt]);
        setLotDraftCursor(nextPt);
        return;
      }

      if (activeTool === 'wall') {
        const snapped = snapEndpoint(worldPt, undefined, e.evt.altKey);
        if (!wallDraftStart) {
          setWallDraftStart(snapped);
          setWallDraftEnd(snapped);
        } else {
          let endPt = snapped;
          if (e.evt.shiftKey) {
            endPt = snapPointToGrid(
              constrainWallAngle(wallDraftStart, worldPt),
              snapToGrid && !e.evt.altKey
            );
          }
          const length = Math.hypot(endPt.x - wallDraftStart.x, endPt.y - wallDraftStart.y);
          if (length >= 0.15) {
            const newWall: WallItem = {
              id: createId('wall'),
              type: 'wall',
              x1: wallDraftStart.x,
              y1: wallDraftStart.y,
              x2: endPt.x,
              y2: endPt.y,
              thickness: 0.15,
            };
            onAddItem(newWall, false);
            // Chain next wall from the end of this wall for fast room outlining
            const closedLoop =
              findNearestWallEndpoint(endPt, walls, 0.05) !== null;
            if (closedLoop) {
              setWallDraftStart(null);
              setWallDraftEnd(null);
            } else {
              setWallDraftStart(endPt);
              setWallDraftEnd(endPt);
            }
          }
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

      if (
        activeTool === 'furniture-bed' ||
        activeTool === 'furniture-table' ||
        activeTool === 'furniture-sofa'
      ) {
        const kind = activeTool.replace('furniture-', '') as FurnitureKind;
        const defaults = FURNITURE_DEFAULTS[kind];
        const pos = snapPointToGrid(worldPt, snapToGrid && !e.evt.altKey);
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
        if (Math.hypot(dx, dy) > 3) {
          didPanMoveRef.current = true;
        }
        setStagePos({
          x: panOriginRef.current.stageX + dx,
          y: panOriginRef.current.stageY + dy,
        });
        return;
      }

      const worldPt = getPointerWorldMeters();
      if (!worldPt) return;
      onCursorMove({ x: roundToPrecision(worldPt.x, 2), y: roundToPrecision(worldPt.y, 2) });

      if (activeTool === 'lot-boundary') {
        let candidate = snapPointToGrid(worldPt, snapToGrid && !e.evt.altKey);
        if (lotDraftPoints.length > 0 && e.evt.shiftKey) {
          candidate = snapPointToGrid(
            constrainWallAngle(lotDraftPoints[lotDraftPoints.length - 1], worldPt),
            snapToGrid && !e.evt.altKey
          );
        }
        if (lotDraftPoints.length >= 3) {
          const first = lotDraftPoints[0];
          if (Math.hypot(worldPt.x - first.x, worldPt.y - first.y) <= 0.45) {
            candidate = first;
          }
        }
        setLotDraftCursor(candidate);
        return;
      }

      if (activeTool === 'wall') {
        if (wallDraftStart) {
          let candidate = snapEndpoint(worldPt, undefined, e.evt.altKey);
          if (e.evt.shiftKey) {
            candidate = snapPointToGrid(
              constrainWallAngle(wallDraftStart, worldPt),
              snapToGrid && !e.evt.altKey
            );
          }
          setWallDraftEnd(candidate);
        } else {
          const snapped = snapEndpoint(worldPt, undefined, e.evt.altKey);
          setGhost({
            x: snapped.x,
            y: snapped.y,
            rotation: 0,
            thickness: 0.15,
            snappedToWall: false,
          });
        }
        return;
      }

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
        const wasClickOnEmpty = !didPanMoveRef.current && activeTool === 'select' && !isSpaceHeld;
        setIsPanning(false);
        panOriginRef.current = null;
        if (wasClickOnEmpty) {
          onSelect(null);
        }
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

    // Live wall preview metrics
    const wallPreviewInfo = useMemo(() => {
      if (!wallDraftStart || !wallDraftEnd) return null;
      const len = getWallLength({
        x1: wallDraftStart.x,
        y1: wallDraftStart.y,
        x2: wallDraftEnd.x,
        y2: wallDraftEnd.y,
      });
      const angle = getWallAngleDeg({
        x1: wallDraftStart.x,
        y1: wallDraftStart.y,
        x2: wallDraftEnd.x,
        y2: wallDraftEnd.y,
      });
      const x1 = metersToPx(wallDraftStart.x);
      const y1 = metersToPx(wallDraftStart.y);
      const x2 = metersToPx(wallDraftEnd.x);
      const y2 = metersToPx(wallDraftEnd.y);
      const midX = (x1 + x2) / 2;
      const midY = (y1 + y2) / 2;
      const rad = (angle * Math.PI) / 180;
      const offset = 24 / scale;
      const labelX = midX - Math.sin(rad) * offset;
      const labelY = midY + Math.cos(rad) * offset;
      return { x1, y1, x2, y2, len, angle, labelX, labelY };
    }, [wallDraftStart, wallDraftEnd, scale]);

    const cursorClass = isPanning
      ? 'cursor-grabbing'
      : isSpaceHeld
        ? 'cursor-grab'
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
        }}
      >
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
                isSelected={selectedId === lot.id}
                isSelectMode={activeTool === 'select'}
                snapToGrid={snapToGrid}
                scale={scale}
                onSelect={() => onSelect(lot.id)}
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
                onCommitSnapshot={handleCommitSnapshot}
              />
            ))}

            {/* Furniture blocks rendered below walls/openings */}
            {furniture.map((item) => (
              <FurnitureShape
                key={item.id}
                item={item}
                isSelected={selectedId === item.id}
                isSelectMode={activeTool === 'select'}
                snapToGrid={snapToGrid}
                onSelect={() => onSelect(item.id)}
                onDragStartSnapshot={handleDragStartSnapshot}
                onUpdateLive={(fn) =>
                  onUpdateItemLive(item.id, (prev) =>
                    prev.type === 'furniture' ? fn(prev) : prev
                  )
                }
                onCommitSnapshot={handleCommitSnapshot}
                registerNode={registerNode}
              />
            ))}

            {/* Structural Walls */}
            {walls.map((wall) => (
              <WallShape
                key={wall.id}
                wall={wall}
                isSelected={selectedId === wall.id}
                isSelectMode={activeTool === 'select'}
                showDimensions={showDimensions}
                snapToGrid={snapToGrid}
                scale={scale}
                allWalls={walls}
                onSelect={() => onSelect(wall.id)}
                onDragStartSnapshot={handleDragStartSnapshot}
                onUpdateLive={(fn) =>
                  onUpdateItemLive(wall.id, (prev) =>
                    prev.type === 'wall' ? fn(prev) : prev
                  )
                }
                onCommitSnapshot={handleCommitSnapshot}
                onSnapEndpoint={(pt, exId) => snapEndpoint(pt, exId, false)}
              />
            ))}

            {/* Doors (overlay wall mask + swing arc) */}
            {doors.map((door) => (
              <DoorShape
                key={door.id}
                door={door}
                isSelected={selectedId === door.id}
                isSelectMode={activeTool === 'select'}
                snapToGrid={snapToGrid}
                canvasBg={CANVAS_BG}
                walls={walls}
                onSelect={() => onSelect(door.id)}
                onDragStartSnapshot={handleDragStartSnapshot}
                onUpdateLive={(fn) =>
                  onUpdateItemLive(door.id, (prev) =>
                    prev.type === 'door' ? fn(prev) : prev
                  )
                }
                onCommitSnapshot={handleCommitSnapshot}
                registerNode={registerNode}
              />
            ))}

            {/* Windows */}
            {windows.map((win) => (
              <WindowShape
                key={win.id}
                win={win}
                isSelected={selectedId === win.id}
                isSelectMode={activeTool === 'select'}
                snapToGrid={snapToGrid}
                canvasBg={CANVAS_BG}
                walls={walls}
                onSelect={() => onSelect(win.id)}
                onDragStartSnapshot={handleDragStartSnapshot}
                onUpdateLive={(fn) =>
                  onUpdateItemLive(win.id, (prev) =>
                    prev.type === 'window' ? fn(prev) : prev
                  )
                }
                onCommitSnapshot={handleCommitSnapshot}
                registerNode={registerNode}
              />
            ))}

            {/* Room Labels */}
            {labels.map((label) => (
              <RoomLabelShape
                key={label.id}
                label={label}
                isSelected={selectedId === label.id}
                isSelectMode={activeTool === 'select'}
                snapToGrid={snapToGrid}
                onSelect={() => onSelect(label.id)}
                onDragStartSnapshot={handleDragStartSnapshot}
                onUpdateLive={(fn) =>
                  onUpdateItemLive(label.id, (prev) =>
                    prev.type === 'room-label' ? fn(prev) : prev
                  )
                }
                onCommitSnapshot={handleCommitSnapshot}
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
              rotationSnaps={[0, 15, 30, 45, 60, 75, 90, 105, 120, 135, 150, 165, 180, 195, 210, 225, 240, 255, 270, 285, 300, 315, 330, 345]}
              rotationSnapTolerance={5}
              borderStroke="#2563EB"
              borderStrokeWidth={1.2}
              anchorFill="#FFFFFF"
              anchorStroke="#1D4ED8"
              anchorSize={8}
              anchorCornerRadius={2}
              keepRatio={false}
              boundBoxFunc={(oldBox, newBox) => {
                if (newBox.width < 24 || newBox.height < 14) {
                  return oldBox;
                }
                return newBox;
              }}
            />

            {/* Live Lot Boundary Polygon Plotting Preview */}
            {activeTool === 'lot-boundary' && (() => {
              const previewPoints = lotDraftCursor
                ? [...lotDraftPoints, lotDraftCursor]
                : lotDraftPoints;
              const isClosing =
                lotDraftPoints.length >= 3 &&
                lotDraftCursor !== null &&
                Math.hypot(
                  lotDraftCursor.x - lotDraftPoints[0].x,
                  lotDraftCursor.y - lotDraftPoints[0].y
                ) < 0.01;
              const flatPreview = previewPoints.flatMap((p) => [metersToPx(p.x), metersToPx(p.y)]);
              const lastPlaced =
                lotDraftPoints.length > 0 ? lotDraftPoints[lotDraftPoints.length - 1] : null;
              const activeLen =
                lastPlaced && lotDraftCursor
                  ? Math.hypot(lotDraftCursor.x - lastPlaced.x, lotDraftCursor.y - lastPlaced.y)
                  : 0;
              const activeAngle =
                lastPlaced && lotDraftCursor
                  ? getWallAngleDeg({
                      x1: lastPlaced.x,
                      y1: lastPlaced.y,
                      x2: lotDraftCursor.x,
                      y2: lotDraftCursor.y,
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
                  {lotDraftPoints.length === 0 && lotDraftCursor && (
                    <Circle
                      x={metersToPx(lotDraftCursor.x)}
                      y={metersToPx(lotDraftCursor.y)}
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

                  {/* Floating live edge length, angle, and running area badge */}
                  {lastPlaced && lotDraftCursor && activeLen >= 0.1 && (() => {
                    const mx = metersToPx((lastPlaced.x + lotDraftCursor.x) / 2);
                    const my = metersToPx((lastPlaced.y + lotDraftCursor.y) / 2);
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

            {/* Live Ghost Preview for Furniture */}
            {(activeTool === 'furniture-bed' ||
              activeTool === 'furniture-table' ||
              activeTool === 'furniture-sofa') &&
              ghost && (() => {
                const kind = activeTool.replace('furniture-', '') as FurnitureKind;
                const def = FURNITURE_DEFAULTS[kind];
                const gw = metersToPx(def.width);
                const gh = metersToPx(def.height);
                return (
                  <Group
                    x={metersToPx(ghost.x)}
                    y={metersToPx(ghost.y)}
                    opacity={0.65}
                    listening={false}
                  >
                    <Rect
                      x={-gw / 2}
                      y={-gh / 2}
                      width={gw}
                      height={gh}
                      fill="#EFF6FF"
                      stroke="#1D4ED8"
                      strokeWidth={1.5}
                      dash={[5, 4]}
                      cornerRadius={4}
                    />
                    <Text
                      x={-gw / 2}
                      y={-7}
                      width={gw}
                      align="center"
                      text={`${def.label} (${def.width}×${def.height}m)`}
                      fontSize={10}
                      fontFamily="JetBrains Mono, monospace"
                      fill="#1D4ED8"
                    />
                  </Group>
                );
              })()}
          </Layer>
        </Stage>
      </div>
    );
  }
);

FloorPlanCanvas.displayName = 'FloorPlanCanvas';

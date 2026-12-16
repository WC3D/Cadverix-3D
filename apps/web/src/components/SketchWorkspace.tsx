"use client";

import { ChevronUp, CornerDownRight, Home, Link, Link2Off, LockKeyhole, LockKeyholeOpen, Minus, Plus, Split, Trash2, Waves } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import type { ManifoldToplevel, Vec2 } from "manifold-3d";
import { RangeProperty, SnapGridControl } from "@/components/workplane/ShapeInspector";
import type { ExtrusionDirection } from "@/lib/sketchExtrusion";
import { SketchRevolvePreview, type SketchPreviewBody } from "@/components/SketchRevolvePreview";
import { TouchControls } from "@/components/TouchControls";
import { useTouchNavigation } from "@/components/useTouchNavigation";
import { parseMeasurementInput, formatLengthForWorkspace, displayToMillimeters } from "@/lib/measurementUnits";
import { WORKPLANE_MAJOR_GRID_INTERVAL } from "@/lib/workplaneGrid";
import { closestPointOnSketchSegment, type SketchSegmentPlacement } from "@/lib/sketchPointRefinement";
import { isSketchPanGesture } from "@/lib/sketchPointerControls";
import { mirrorSign, resizedImportedMeshPositions } from "@/lib/workplaneShapes";
import { circleFromPoints, sketchCircles } from "@/lib/sketchCircles";
import { arcFromThreePoints, arcSketchGeometry } from "@/lib/sketchArcs";
import { fullyConstrainedLines, moveConstrainedSketchPoint } from "@/lib/sketchConstraints";
import { rectFromPoints } from "@/lib/sketchRectangles";
import { polygonFromPoints } from "@/lib/sketchPolygons";
import { cadSketchSelectableRegions } from "@/lib/sketchCadProfile";
import { sketchDimensionAnchorCandidates, sketchDimensionAnchorKey, sketchDimensionAnchorPoint, sketchDistanceDimensionValue, type SketchDimensionAnchorCandidate } from "@/lib/sketchDimensions";
import { dedupeSketchSnapCandidates, sameSketchSnap, snapSketchPoint, type SketchSnapCandidate, type SketchSnapResult } from "@/lib/sketchSnapping";
import { translateSketchPoints } from "@/lib/sketchTransforms";
import { inspectSketchEndpoints, SKETCH_REPAIR_GAP_LIMIT } from "@/lib/sketchRepair";
import { DEFAULT_SNAP_GRID, DEFAULT_WORKPLANE_WORKSPACE, normalizeSnapGrid, normalizeWorkspaceSettings } from "@/lib/workplaneSettings";
import type { GridSize, SketchDimensionAnchor, SketchImage, SketchOperation, SketchPoint, SketchProfile, SketchSegment, WorkplaneShape, WorkplaneWorkspaceSettings } from "@/types/sketchforge";

export type SketchPrimitive = "rectangle" | "circle" | "triangle" | "hexagon";
export type SketchTool = "line" | "bezier" | "arc-three-point" | "smooth" | "circle-center" | "circle-diameter" | "rect-corner" | "rect-center" | "poly-inscribed" | "poly-circumscribed" | "poly-edge" | "text" | SketchPrimitive | "select" | "refine" | "erase" | "trim" | "extend" | "repair" | "dimension" | "measure";
export type SketchCircleDraft = {
  tool: "circle-center" | "circle-diameter";
  first: { x: number; z: number };
};
export type SketchRectDraft = {
  tool: "rect-corner" | "rect-center";
  first: { x: number; z: number };
};
export type SketchPolygonDraft = {
  tool: "poly-inscribed" | "poly-circumscribed" | "poly-edge";
  first: { x: number; z: number };
  sides: number;
};
export type SketchTextDraft = {
  tool: "text";
  position: { x: number; z: number };
};
export type SketchSelection =
  | { kind: "point"; id: string }
  | { kind: "segment"; id: string }
  | { kind: "image"; id: string }
  | { kind: "text"; id: string }
  | { kind: "multiple"; pointIds: string[]; segmentIds: string[]; imageIds?: string[]; textIds?: string[] }
  | null;
export type SketchMeasurement = { start: SketchPoint; end: SketchPoint } | null;

type SketchWorkspaceProps = {
  onCorner: (id: string, kind: "fillet" | "chamfer", amount: number) => void;
  profile: SketchProfile;
  operation?: SketchOperation;
  extrusionDistance: number;
  extrusionDirection: ExtrusionDirection;
  onExtrusionDistance: (distance: number) => void;
  onExtrusionDirection: (direction: ExtrusionDirection) => void;
  sketchName: string;
  onSketchName: (name: string) => void;
  onSaveSketch: () => void;
  savingSketch: boolean;
  selectedRegionIds: readonly string[];
  revolvePreviewPositions?: number[] | null;
  extrusionPreviewPositions?: number[] | null;
  previewBodies?: SketchPreviewBody[];
  referenceShapes: WorkplaneShape[];
  referenceGeometryRuntime: ManifoldToplevel | null;
  tool: SketchTool;
  activePointId: string | null;
  selected: SketchSelection;
  measurement: SketchMeasurement;
  pendingMeasurementStart: SketchPoint | null;
  circleDraft: SketchCircleDraft | null;
  rectDraft: SketchRectDraft | null;
  polygonDraft: SketchPolygonDraft | null;
  textDraft: SketchTextDraft | null;
  initialSnap?: GridSize;
  initialWorkspace?: WorkplaneWorkspaceSettings;
  planeName?: string;
  onPlanePoint: (point: { x: number; z: number }, handles?: { handleIn: { x: number; z: number }; handleOut: { x: number; z: number } }) => void;
  onAddPrimitive: (primitive: SketchPrimitive, center: { x: number; z: number }) => void;
  onAddArc: (geometry: ReturnType<typeof arcSketchGeometry>) => void;
  onPointPress: (id: string) => void;
  onSelectSegment: (id: string) => void;
  onSelectRegion: (id: string) => void;
  onSelectAllRegions: () => void;
  onClearRegionSelection: () => void;
  onSelectMany: (pointIds: string[], segmentIds: string[], imageIds: string[], textIds: string[]) => void;
  onSelectImage: (id: string) => void;
  onSelectText: (id: string) => void;
  onUpdateImage: (id: string, patch: Partial<SketchImage>, message?: string) => void;
  onDeleteImage: (id: string) => void;
  onDeletePoint: (id: string) => void;
  onDeleteSegment: (id: string) => void;
  onTrimExtend: (id: string, point: { x: number; z: number }, mode: "trim" | "extend") => void;
  onMovePoint: (id: string, point: { x: number; z: number }) => void;
  onMovePoints: (ids: string[], delta: { x: number; z: number }) => void;
  onTransformPoints: (points: SketchPoint[], message?: string) => void;
  onMoveHandle: (id: string, handle: "in" | "out", point: { x: number; z: number }) => void;
  onMoveDimension: (dimensionId: string, offset: { x: number; z: number }) => void;
  onInsertPoint: (segmentId: string, point: { x: number; z: number }, amount: number) => void;
  onSetPointMode: (id: string, mode: "corner" | "smooth" | "split") => void;
  onTogglePointFixed: (id: string) => void;
  onToggleSegmentConstraint: (id: string, kind: "horizontal" | "vertical") => void;
  onSetSegmentLength: (id: string, value: number | null) => boolean;
  onAddDistanceDimension: (start: SketchDimensionAnchor, end: SketchDimensionAnchor, value?: number) => boolean;
  onDeleteDimension: (id: string) => void;
  onClearMeasurement: () => void;
  onTextSubmit: (text: string) => void;
  onTextCancel: () => void;
};

type PathStep = { segment: SketchSegment; from: SketchPoint; to: SketchPoint };
type DisplayPath = { id: string; points: SketchPoint[]; steps: PathStep[]; closed: boolean };
type SketchReferenceFootprint = { fillD: string | null; outlineD: string | null };
type PointerAction =
  | { kind: "bezier"; pointerId: number; origin: { x: number; z: number }; current: { x: number; z: number } }
  | { kind: "move-point"; pointerId: number; pointId: string; current: { x: number; z: number } }
  | { kind: "move-center"; pointerId: number; centerId: string; pointIds: string[]; origin: { x: number; z: number }; current: { x: number; z: number } }
  | { kind: "move-selection"; pointerId: number; origin: { x: number; z: number }; current: { x: number; z: number }; startPoints: SketchPoint[] }
  | { kind: "resize-selection"; pointerId: number; handle: ResizeHandle; current: { x: number; z: number }; startPoints: SketchPoint[]; bounds: SelectionBounds }
  | { kind: "move-handle"; pointerId: number; pointId: string; handle: "in" | "out"; current: { x: number; z: number } }
  | { kind: "move-dimension"; pointerId: number; dimensionId: string; origin: { x: number; z: number }; current: { x: number; z: number }; grabOffset: { x: number; z: number }; midpoint: { x: number; z: number } }
  | { kind: "pan"; pointerId: number; clientX: number; clientY: number }
  | { kind: "marquee"; pointerId: number; origin: { x: number; z: number }; current: { x: number; z: number } }
  | { kind: "move-image"; pointerId: number; imageId: string; origin: { x: number; z: number }; current: { x: number; z: number }; start: SketchImage }
  | { kind: "resize-image"; pointerId: number; imageId: string; handle: ResizeHandle; current: { x: number; z: number }; start: SketchImage };

type ResizeHandle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";
type SelectionBounds = { minX: number; maxX: number; minZ: number; maxZ: number; width: number; depth: number; cx: number; cz: number };

function snapStep(size: GridSize) {
  if (size === "Off") return 0;
  if (size === "Brick") return 8;
  return Number.parseFloat(size) || 1;
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function resizeSketchImage(start: SketchImage, handle: ResizeHandle, point: { x: number; z: number }): Partial<SketchImage> {
  const minimum = 0.5;
  const startsWest = handle.includes("w");
  const startsEast = handle.includes("e");
  const startsNorth = handle.includes("n");
  const startsSouth = handle.includes("s");
  const minX = start.x - start.width / 2;
  const maxX = start.x + start.width / 2;
  const minZ = start.z - start.depth / 2;
  const maxZ = start.z + start.depth / 2;
  const aspect = start.width / Math.max(minimum, start.depth);

  if (start.lockAspect !== false) {
    if ((startsWest || startsEast) && (startsNorth || startsSouth)) {
      const fixedX = startsWest ? maxX : minX;
      const fixedZ = startsNorth ? maxZ : minZ;
      const widthScale = Math.abs(point.x - fixedX) / Math.max(minimum, start.width);
      const depthScale = Math.abs(point.z - fixedZ) / Math.max(minimum, start.depth);
      const scale = Math.max(minimum / Math.min(start.width, start.depth), widthScale, depthScale);
      const width = Math.max(minimum, start.width * scale);
      const depth = Math.max(minimum, start.depth * scale);
      const xDirection = startsWest ? -1 : 1;
      const zDirection = startsNorth ? -1 : 1;
      return { width, depth, x: fixedX + xDirection * width / 2, z: fixedZ + zDirection * depth / 2 };
    }
    if (startsWest || startsEast) {
      const fixedX = startsWest ? maxX : minX;
      const width = Math.max(minimum, Math.abs(point.x - fixedX));
      return { width, depth: Math.max(minimum, width / aspect), x: fixedX + (startsWest ? -1 : 1) * width / 2 };
    }
    const fixedZ = startsNorth ? maxZ : minZ;
    const depth = Math.max(minimum, Math.abs(point.z - fixedZ));
    return { depth, width: Math.max(minimum, depth * aspect), z: fixedZ + (startsNorth ? -1 : 1) * depth / 2 };
  }

  let nextMinX = minX;
  let nextMaxX = maxX;
  let nextMinZ = minZ;
  let nextMaxZ = maxZ;
  if (startsWest) nextMinX = Math.min(point.x, maxX - minimum);
  if (startsEast) nextMaxX = Math.max(point.x, minX + minimum);
  if (startsNorth) nextMinZ = Math.min(point.z, maxZ - minimum);
  if (startsSouth) nextMaxZ = Math.max(point.z, minZ + minimum);
  return {
    x: (nextMinX + nextMaxX) / 2,
    z: (nextMinZ + nextMaxZ) / 2,
    width: nextMaxX - nextMinX,
    depth: nextMaxZ - nextMinZ,
  };
}

function boundsForSketchPoints(points: SketchPoint[]): SelectionBounds | null {
  if (points.length < 2) return null;
  const xs = points.map((point) => point.x);
  const zs = points.map((point) => point.z);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minZ = Math.min(...zs);
  const maxZ = Math.max(...zs);
  return {
    minX,
    maxX,
    minZ,
    maxZ,
    width: maxX - minX,
    depth: maxZ - minZ,
    cx: (minX + maxX) / 2,
    cz: (minZ + maxZ) / 2,
  };
}

function transformSelectedSketchPoints(points: SketchPoint[], dx: number, dz: number) {
  return points.map((point) => ({
    ...point,
    x: point.x + dx,
    z: point.z + dz,
    handleIn: point.handleIn ? { x: point.handleIn.x + dx, z: point.handleIn.z + dz } : undefined,
    handleOut: point.handleOut ? { x: point.handleOut.x + dx, z: point.handleOut.z + dz } : undefined,
  }));
}

function resizeSketchPoints(points: SketchPoint[], bounds: SelectionBounds, handle: ResizeHandle, current: { x: number; z: number }) {
  const minimum = 0.5;
  let minX = bounds.minX;
  let maxX = bounds.maxX;
  let minZ = bounds.minZ;
  let maxZ = bounds.maxZ;
  if (handle.includes("w")) minX = Math.min(current.x, bounds.maxX - minimum);
  if (handle.includes("e")) maxX = Math.max(current.x, bounds.minX + minimum);
  if (handle.includes("n")) minZ = Math.min(current.z, bounds.maxZ - minimum);
  if (handle.includes("s")) maxZ = Math.max(current.z, bounds.minZ + minimum);
  const width = Math.max(minimum, bounds.width);
  const depth = Math.max(minimum, bounds.depth);
  const scaleX = (maxX - minX) / width;
  const scaleZ = (maxZ - minZ) / depth;
  const map = (value: { x: number; z: number }) => ({
    x: minX + (value.x - bounds.minX) * scaleX,
    z: minZ + (value.z - bounds.minZ) * scaleZ,
  });
  return points.map((point) => ({
    ...point,
    ...map(point),
    handleIn: point.handleIn ? map(point.handleIn) : undefined,
    handleOut: point.handleOut ? map(point.handleOut) : undefined,
  }));
}

function formatDimension(value: number, accuracy: 1 | 2 | 3) {
  const threshold = 0.5 * 10 ** -accuracy;
  return (Math.abs(value) < threshold ? 0 : value).toFixed(accuracy);
}

function dimensionPillSize(label: string, screenUnit: number, extra = 24) {
  return {
    width: Math.max(48, label.length * 7.5 + extra) * screenUnit,
    height: 26 * screenUnit,
    radius: 5 * screenUnit,
  };
}

function cubicPoint(start: SketchPoint, first: { x: number; z: number }, second: { x: number; z: number }, end: SketchPoint, amount: number) {
  const inverse = 1 - amount;
  return {
    x: inverse ** 3 * start.x + 3 * inverse ** 2 * amount * first.x + 3 * inverse * amount ** 2 * second.x + amount ** 3 * end.x,
    z: inverse ** 3 * start.z + 3 * inverse ** 2 * amount * first.z + 3 * inverse * amount ** 2 * second.z + amount ** 3 * end.z,
  };
}

function segmentDimension(segment: SketchSegment, pointById: Map<string, SketchPoint>) {
  const start = pointById.get(segment.startId);
  const end = pointById.get(segment.endId);
  if (!start || !end) return null;
  const first = start.handleOut;
  const second = end.handleIn;
  if (segment.kind === "line" || !first || !second) {
    return {
      length: Math.hypot(end.x - start.x, end.z - start.z),
      midpoint: { x: (start.x + end.x) / 2, z: (start.z + end.z) / 2 },
    };
  }
  let length = 0;
  let previous = start;
  for (let index = 1; index <= 32; index += 1) {
    const point = cubicPoint(start, first, second, end, index / 32);
    length += Math.hypot(point.x - previous.x, point.z - previous.z);
    previous = { ...point, id: "curve-sample" };
  }
  return { length, midpoint: cubicPoint(start, first, second, end, 0.5) };
}

function SketchDimensionGuides({ start, end, position, screenUnit }: { start: SketchPoint; end: SketchPoint; position: { x: number; z: number }; screenUnit: number }) {
  const length = Math.hypot(end.x - start.x, end.z - start.z);
  if (length < 0.000001) return null;
  const nx = -(end.z - start.z) / length;
  const nz = (end.x - start.x) / length;
  const offset = (position.x - start.x) * nx + (position.z - start.z) * nz;
  const a = { x: start.x + nx * offset, z: start.z + nz * offset };
  const b = { x: end.x + nx * offset, z: end.z + nz * offset };
  const tick = 3 * screenUnit;
  return <g className="sketch-dimension-guides" pointerEvents="none">
    <line x1={start.x} y1={start.z} x2={a.x} y2={a.z} />
    <line x1={end.x} y1={end.z} x2={b.x} y2={b.z} />
    <line x1={a.x} y1={a.z} x2={b.x} y2={b.z} />
    {[a, b].map((point, index) => <line key={index} x1={point.x - nx * tick} y1={point.z - nz * tick} x2={point.x + nx * tick} y2={point.z + nz * tick} />)}
  </g>;
}

function orderedPaths(profile: SketchProfile): DisplayPath[] {
  const pointById = new Map(profile.points.map((point) => [point.id, point]));
  const adjacency = new Map<string, Array<{ pointId: string; segment: SketchSegment }>>();
  profile.points.forEach((point) => adjacency.set(point.id, []));
  const valid = profile.segments.filter((segment) => {
    if (!pointById.has(segment.startId) || !pointById.has(segment.endId)) return false;
    adjacency.get(segment.startId)?.push({ pointId: segment.endId, segment });
    adjacency.get(segment.endId)?.push({ pointId: segment.startId, segment });
    return true;
  });
  const unvisited = new Set(valid.map((segment) => segment.id));
  const paths: DisplayPath[] = [];
  while (unvisited.size > 0) {
    const seedId = unvisited.values().next().value as string;
    const seed = valid.find((segment) => segment.id === seedId);
    if (!seed) break;
    const component = new Set<string>();
    const queue = [seed.startId, seed.endId];
    while (queue.length) {
      const id = queue.pop();
      if (!id || component.has(id)) continue;
      component.add(id);
      adjacency.get(id)?.forEach((edge) => queue.push(edge.pointId));
    }
    const startId = [...component].find((id) => (adjacency.get(id)?.filter((edge) => unvisited.has(edge.segment.id)).length ?? 0) === 1) ?? seed.startId;
    const first = pointById.get(startId);
    if (!first) break;
    const points = [first];
    const steps: PathStep[] = [];
    let currentId = startId;
    for (let guard = 0; guard <= valid.length; guard += 1) {
      const edge = adjacency.get(currentId)?.find((candidate) => unvisited.has(candidate.segment.id));
      if (!edge) break;
      const from = pointById.get(currentId);
      const to = pointById.get(edge.pointId);
      if (!from || !to) break;
      unvisited.delete(edge.segment.id);
      steps.push({ segment: edge.segment, from, to });
      currentId = to.id;
      if (currentId === startId) break;
      points.push(to);
    }
    paths.push({ id: seed.id, points, steps, closed: currentId === startId && steps.length >= 3 });
  }
  return paths;
}

function curveControls(step: PathStep) {
  const forward = step.segment.startId === step.from.id;
  return {
    first: forward ? step.from.handleOut : step.from.handleIn,
    second: forward ? step.to.handleIn : step.to.handleOut,
  };
}

function pathData(path: DisplayPath) {
  const first = path.points[0];
  if (!first) return "";
  const commands = [`M ${first.x} ${first.z}`];
  path.steps.forEach((step) => {
    const controls = curveControls(step);
    if (step.segment.kind !== "line" && controls.first && controls.second) {
      commands.push(`C ${controls.first.x} ${controls.first.z} ${controls.second.x} ${controls.second.z} ${step.to.x} ${step.to.z}`);
    } else {
      commands.push(`L ${step.to.x} ${step.to.z}`);
    }
  });
  if (path.closed) commands.push("Z");
  return commands.join(" ");
}

function segmentData(segment: SketchSegment, pointById: Map<string, SketchPoint>) {
  const from = pointById.get(segment.startId);
  const to = pointById.get(segment.endId);
  if (!from || !to) return "";
  const step = { segment, from, to };
  const controls = curveControls(step);
  return segment.kind !== "line" && controls.first && controls.second
    ? `M ${from.x} ${from.z} C ${controls.first.x} ${controls.first.z} ${controls.second.x} ${controls.second.z} ${to.x} ${to.z}`
    : `M ${from.x} ${from.z} L ${to.x} ${to.z}`;
}

function isRoundReference(shape: WorkplaneShape) {
  return ["cylinder", "sphere", "cone", "torus", "tube", "ring", "halfSphere"].includes(shape.kind);
}

function sketchReferencePoint(shape: WorkplaneShape, x: number, z: number) {
  return {
    x: shape.x + x * mirrorSign(shape.mirrorX),
    z: shape.z + z * mirrorSign(shape.mirrorZ),
  };
}

export function importedMeshFootprint(shape: WorkplaneShape, runtime: ManifoldToplevel): SketchReferenceFootprint | null {
  if (!shape.importedMesh) return null;
  const positions = resizedImportedMeshPositions(shape);
  if (positions.length < 9) return null;
  const triangles: Vec2[][] = [];
  try {
    for (let index = 0; index + 8 < positions.length; index += 9) {
      const triangle: Vec2[] = [0, 3, 6].map((offset) => [positions[index + offset] * mirrorSign(shape.mirrorX), positions[index + offset + 2] * mirrorSign(shape.mirrorZ)]);
      if (!triangle.every((point) => point.every(Number.isFinite))) return null;
      const [a, b, c] = triangle;
      const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
      if (area === 0) continue;
      triangles.push(area < 0 ? triangle.reverse() : triangle);
    }
    if (!triangles.length) return null;
    const section = new runtime.CrossSection(triangles);
    try {
      const outline = section.simplify();
      try {
        const d = outline.toPolygons().map((ring) => ring.map(([x, z], index) => `${index ? "L" : "M"} ${shape.x + x} ${shape.z + z}`).join(" ") + " Z").join(" ");
        return d ? { fillD: d, outlineD: d } : null;
      } finally {
        outline.delete();
      }
    } finally {
      section.delete();
    }
  } catch (error) {
    console.warn("Unable to project sketch body reference", error);
    return null;
  }
}

export function SketchWorkspace({
  onCorner,
  profile,
  operation = "extrude",
  extrusionDistance,
  extrusionDirection,
  onExtrusionDistance,
  onExtrusionDirection,
  sketchName,
  onSketchName,
  onSaveSketch,
  savingSketch,
  selectedRegionIds,
  revolvePreviewPositions = null,
  extrusionPreviewPositions = null,
  previewBodies,
  referenceShapes,
  referenceGeometryRuntime,
  tool,
  activePointId,
  selected,
  measurement,
  pendingMeasurementStart,
  circleDraft,
  rectDraft,
  polygonDraft,
  textDraft,
  initialSnap,
  initialWorkspace,
  planeName = "Base XZ plane",
  onPlanePoint: onParentPlanePoint,
  onAddPrimitive,
  onAddArc,
  onPointPress: onParentPointPress,
  onSelectSegment,
  onSelectRegion,
  onSelectAllRegions,
  onClearRegionSelection,
  onSelectMany,
  onSelectImage,
  onSelectText,
  onUpdateImage,
  onDeleteImage,
  onDeletePoint,
  onDeleteSegment,
  onTrimExtend,
  onMovePoint,
  onMovePoints,
  onTransformPoints,
  onMoveHandle,
  onMoveDimension,
  onInsertPoint,
  onSetPointMode,
  onTogglePointFixed,
  onToggleSegmentConstraint,
  onSetSegmentLength,
  onAddDistanceDimension,
  onDeleteDimension,
  onClearMeasurement,
  onTextSubmit,
  onTextCancel,
}: SketchWorkspaceProps) {
  const [cornerAmount, setCornerAmount] = useState(2);
  const [repairEndpointIndex, setRepairEndpointIndex] = useState(0);
  const repair = useMemo(() => tool === "repair" ? inspectSketchEndpoints(profile) : null, [profile, tool]);
  const locateRepairPoints = (points: SketchPoint[]) => {
    onSelectMany(points.map((point) => point.id), [], [], []);
    setPan({ x: points.reduce((sum, point) => sum + point.x, 0) / points.length, z: points.reduce((sum, point) => sum + point.z, 0) / points.length });
    setZoom((value) => Math.max(value, 2));
  };
  const formatDimension = (value: number, _accuracy: number) => formatLengthForWorkspace(value, workspace);
  const workspace = useMemo(() => normalizeWorkspaceSettings(initialWorkspace, DEFAULT_WORKPLANE_WORKSPACE), [initialWorkspace]);
  const [snap, setSnap] = useState<GridSize>(() => normalizeSnapGrid(initialSnap, DEFAULT_SNAP_GRID));
  const [snapOpen, setSnapOpen] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, z: 0 });
  const [hover, setHover] = useState<SketchSnapResult | null>(null);
  const [snapToGridLines, setSnapToGridLines] = useState(false);
  const [snapToGeometry, setSnapToGeometry] = useState(true);
  const [refinePreview, setRefinePreview] = useState<{ segmentId: string; placement: SketchSegmentPlacement } | null>(null);
  const [pointerAction, setPointerAction] = useState<PointerAction | null>(null);
  const [svgSize, setSvgSize] = useState({ width: 0, height: 0 });
  const svgRef = useRef<SVGSVGElement | null>(null);
  const textInputRef = useRef<HTMLInputElement | null>(null);
  const [textDraftValue, setTextDraftValue] = useState("");
  const [pendingDimensionAnchor, setPendingDimensionAnchor] = useState<SketchDimensionAnchorCandidate | null>(null);
  const [arcPoints, setArcPoints] = useState<{ x: number; z: number }[]>([]);
  const [arcError, setArcError] = useState("");
  const [referenceMode, setReferenceMode] = useState(false);
  const [dimensionEdit, setDimensionEdit] = useState<{
    target: { kind: "length" | "diameter"; segmentId: string } | { kind: "distance"; start: SketchDimensionAnchor; end: SketchDimensionAnchor };
    position: { x: number; z: number }; draft: string; original: number; error?: string;
  } | null>(null);
  useEffect(() => { setDimensionEdit(null); setReferenceMode(false); setPendingDimensionAnchor(null); }, [tool]);
  useEffect(() => { setArcPoints([]); setArcError(""); }, [tool, profile]);
  useEffect(() => {
    const cancel = (event: KeyboardEvent) => {
      if (event.key === "Escape") { setArcPoints([]); setArcError(""); }
    };
    window.addEventListener("keydown", cancel);
    return () => window.removeEventListener("keydown", cancel);
  }, []);
  const onPlanePoint: SketchWorkspaceProps["onPlanePoint"] = (point, handles) => {
    if (tool !== "arc-three-point") { onParentPlanePoint(point, handles); return; }
    setArcError("");
    if (arcPoints.length < 2) {
      if (arcPoints[0] && Math.hypot(point.x - arcPoints[0].x, point.z - arcPoints[0].z) < 1e-4) {
        setArcError("Choose a different end point");
        return;
      }
      setArcPoints([...arcPoints, { x: point.x, z: point.z }]);
      return;
    }
    const arc = arcFromThreePoints(arcPoints[0]!, arcPoints[1]!, point);
    if (!arc) { setArcError("Move the third point away from the straight line between the endpoints"); return; }
    onAddArc(arcSketchGeometry(arc));
    setArcPoints([]);
  };
  const onPointPress = (id: string) => {
    const point = profile.points.find((entry) => entry.id === id);
    if (tool === "arc-three-point" && point) onPlanePoint(point);
    else onParentPointPress(id);
  };
  useEffect(() => {
    if (textDraft) {
      setTextDraftValue("");
      requestAnimationFrame(() => textInputRef.current?.focus());
    }
  }, [textDraft]);
  const width = workspace.width / zoom;
  const depth = workspace.depth / zoom;
  const screenUnit = useMemo(() => {
    const fittedScale = Math.min(
      svgSize.width > 0 ? svgSize.width / width : 0,
      svgSize.height > 0 ? svgSize.height / depth : 0,
    );
    return fittedScale > 0 ? 1 / fittedScale : Math.max(width, depth) / 720;
  }, [depth, svgSize.height, svgSize.width, width]);
  const displayProfile = useMemo(() => {
    if (pointerAction?.kind === "move-selection") {
      const moved = transformSelectedSketchPoints(
        pointerAction.startPoints,
        pointerAction.current.x - pointerAction.origin.x,
        pointerAction.current.z - pointerAction.origin.z,
      );
      const movedById = new Map(moved.map((point) => [point.id, point]));
      return { ...profile, points: profile.points.map((point) => movedById.get(point.id) ?? point) };
    }
    if (pointerAction?.kind === "resize-selection") {
      const resized = resizeSketchPoints(pointerAction.startPoints, pointerAction.bounds, pointerAction.handle, pointerAction.current);
      const resizedById = new Map(resized.map((point) => [point.id, point]));
      return { ...profile, points: profile.points.map((point) => resizedById.get(point.id) ?? point) };
    }
    if (pointerAction?.kind === "move-point") {
      return moveConstrainedSketchPoint(profile, pointerAction.pointId, pointerAction.current).profile;
    }
    if (pointerAction?.kind === "move-center") {
      return translateSketchPoints(profile, pointerAction.pointIds, {
        x: pointerAction.current.x - pointerAction.origin.x,
        z: pointerAction.current.z - pointerAction.origin.z,
      });
    }
    if (pointerAction?.kind === "move-handle") {
      return {
        ...profile,
        points: profile.points.map((point) => {
          if (point.id !== pointerAction.pointId) return point;
          const next = { ...point, handleIn: point.handleIn ? { ...point.handleIn } : undefined, handleOut: point.handleOut ? { ...point.handleOut } : undefined };
          if (pointerAction.handle === "in") next.handleIn = { ...pointerAction.current };
          else next.handleOut = { ...pointerAction.current };
          if (point.mode === "smooth") {
            const opposite = { x: point.x * 2 - pointerAction.current.x, z: point.z * 2 - pointerAction.current.z };
            if (pointerAction.handle === "in") next.handleOut = opposite;
            else next.handleIn = opposite;
          }
          return next;
        }),
      };
    }
    return profile;
  }, [pointerAction, profile]);
  const displayImages = useMemo(() => {
    const images = profile.images ?? [];
    if (pointerAction?.kind === "move-image") {
      const deltaX = pointerAction.current.x - pointerAction.origin.x;
      const deltaZ = pointerAction.current.z - pointerAction.origin.z;
      return images.map((image) => image.id === pointerAction.imageId ? { ...image, x: pointerAction.start.x + deltaX, z: pointerAction.start.z + deltaZ } : image);
    }
    if (pointerAction?.kind === "resize-image") {
      return images.map((image) => image.id === pointerAction.imageId ? { ...image, ...resizeSketchImage(pointerAction.start, pointerAction.handle, pointerAction.current) } : image);
    }
    return images;
  }, [pointerAction, profile.images]);
  const pointById = useMemo(() => new Map(displayProfile.points.map((point) => [point.id, point])), [displayProfile.points]);
  const paths = useMemo(() => orderedPaths(displayProfile), [displayProfile]);
  const circles = useMemo(() => sketchCircles(displayProfile), [displayProfile]);
  const circlePointIds = useMemo(() => new Set(displayProfile.segments.filter(s => circles.has(s.id)).map(s => s.startId)), [circles, displayProfile.segments]);
  const isCirclePoint = (anchor: SketchDimensionAnchor) => anchor.kind === "point" && circlePointIds.has(anchor.pointId);
  const circlePointSelected = pendingDimensionAnchor && isCirclePoint(pendingDimensionAnchor.anchor);
  const referenceDistance = referenceMode || circlePointSelected;
  const fullyConstrained = useMemo(() => fullyConstrainedLines(profile), [profile]);
  const dimensionAnchorCandidates = useMemo(() => tool !== "dimension" ? [] : referenceMode
    ? sketchDimensionAnchorCandidates(displayProfile)
    : displayProfile.points.filter(p => !p.projectionId).map((p): SketchDimensionAnchorCandidate => ({
      ...p, kind: "point", anchor: { kind: "point", pointId: p.id }, label: "Endpoint",
    })), [displayProfile, tool, referenceMode]);
  const regions = useMemo(() => {
    if (operation !== "extrude") return [];
    try {
      return cadSketchSelectableRegions(displayProfile);
    } catch {
      return [];
    }
  }, [displayProfile, operation]);
  const selectedRegionIdSet = useMemo(() => new Set(selectedRegionIds), [selectedRegionIds]);
  const fixedPointIds = useMemo(() => new Set((profile.constraints ?? []).flatMap((constraint) => constraint.kind === "fixed" ? [constraint.pointId] : [])), [profile.constraints]);
  const horizontalSegmentIds = useMemo(() => new Set((profile.constraints ?? []).flatMap((constraint) => constraint.kind === "horizontal" ? [constraint.segmentId] : [])), [profile.constraints]);
  const verticalSegmentIds = useMemo(() => new Set((profile.constraints ?? []).flatMap((constraint) => constraint.kind === "vertical" ? [constraint.segmentId] : [])), [profile.constraints]);
  const dimensionBySegmentId = useMemo(() => new Map((profile.dimensions ?? []).flatMap((dimension) => dimension.kind === "length" ? [[dimension.segmentId, dimension] as const] : [])), [profile.dimensions]);
  const activePoint = activePointId ? pointById.get(activePointId) ?? null : null;
  const selectedPoint = selected?.kind === "point" ? pointById.get(selected.id) ?? null : null;
  const selectedSegment = selected?.kind === "segment" ? displayProfile.segments.find((segment) => segment.id === selected.id) ?? null : null;
  const selectedImage = selected?.kind === "image" ? displayImages.find((image) => image.id === selected.id) ?? null : null;
  const selectedGeometryPoints = selected?.kind === "multiple"
    ? selected.pointIds.map((id) => pointById.get(id)).filter((point): point is SketchPoint => Boolean(point))
    : [];
  const selectedGeometryBounds = boundsForSketchPoints(selectedGeometryPoints);
  const isPointSelected = (id: string) => selected?.kind === "point" ? selected.id === id : selected?.kind === "multiple" ? selected.pointIds.includes(id) : false;
  const isSegmentSelected = (id: string) => selected?.kind === "segment" ? selected.id === id : selected?.kind === "multiple" ? selected.segmentIds.includes(id) : false;
  const gridStep = clamp(workspace.gridBlockSize, 1, 200);
  useEffect(() => {
    if (pendingDimensionAnchor && !dimensionAnchorCandidates.some((candidate) => candidate.id === pendingDimensionAnchor.id)) setPendingDimensionAnchor(null);
  }, [dimensionAnchorCandidates, pendingDimensionAnchor]);
  const chooseDimensionAnchor = (candidate: SketchDimensionAnchorCandidate) => {
    setDimensionEdit(null);
    if (!pendingDimensionAnchor) {
      setPendingDimensionAnchor(candidate);
      return;
    }
    if (sketchDimensionAnchorKey(pendingDimensionAnchor.anchor) === sketchDimensionAnchorKey(candidate.anchor)) {
      setPendingDimensionAnchor(null);
      return;
    }
    const start = pendingDimensionAnchor.anchor, end = candidate.anchor;
    // Moving a single Bézier quarter point would deform the circle.
    if (referenceDistance || isCirclePoint(end)) onAddDistanceDimension(start, end);
    else if (start.kind === "point" && end.kind === "point") {
      const segment = displayProfile.segments.find(s => (!s.kind || s.kind === "line") &&
        ((s.startId === start.pointId && s.endId === end.pointId) || (s.endId === start.pointId && s.startId === end.pointId)));
      const value = Math.hypot(candidate.x - pendingDimensionAnchor.x, candidate.z - pendingDimensionAnchor.z);
      if (segment) editDimension(segment, value);
      else editDistance(start, end, value, pendingDimensionAnchor, candidate);
    }
    setPendingDimensionAnchor(null);
  };
  const verticalLines = useMemo(() => {
    const lines: number[] = [];
    const start = Math.ceil((-workspace.width / 2) / gridStep) * gridStep;
    for (let x = start; x <= workspace.width / 2 + 0.0001; x += gridStep) lines.push(Number(x.toFixed(6)));
    return lines;
  }, [gridStep, workspace.width]);
  const horizontalLines = useMemo(() => {
    const lines: number[] = [];
    const start = Math.ceil((-workspace.depth / 2) / gridStep) * gridStep;
    for (let z = start; z <= workspace.depth / 2 + 0.0001; z += gridStep) lines.push(Number(z.toFixed(6)));
    return lines;
  }, [gridStep, workspace.depth]);

  const centerSnapCandidates = useMemo<SketchSnapCandidate[]>(() => paths
    .filter((path) => path.closed && path.points.length >= 3)
    .map((path) => {
      const xs = path.points.map((point) => point.x);
      const zs = path.points.map((point) => point.z);
      return {
        id: `center:${path.id}`,
        kind: "center" as const,
        label: "Center",
        x: (Math.min(...xs) + Math.max(...xs)) / 2,
        z: (Math.min(...zs) + Math.max(...zs)) / 2,
        ownerPointIds: path.points.map((point) => point.id),
      };
    }), [paths]);
  const snapCandidates = useMemo(() => dedupeSketchSnapCandidates([
    ...displayProfile.points.map((point) => ({
      id: `point:${point.id}`,
      kind: "point" as const,
      label: "Point",
      x: point.x,
      z: point.z,
      ownerPointIds: [point.id],
    })),
    ...displayProfile.segments.flatMap((segment) => {
      const dimension = segmentDimension(segment, pointById);
      return dimension ? [{
        id: `midpoint:${segment.id}`,
        kind: "midpoint" as const,
        label: "Midpoint",
        x: dimension.midpoint.x,
        z: dimension.midpoint.z,
        ownerPointIds: [segment.startId, segment.endId],
      }] : [];
    }),
    ...centerSnapCandidates,
    ...(profile.texts ?? []).map((text) => ({
      id: `text:${text.id}`,
      kind: "center" as const,
      label: "Text anchor",
      x: text.x,
      z: text.z,
    })),
  ]), [centerSnapCandidates, displayProfile.points, displayProfile.segments, pointById, profile.texts]);

  const [touchNavigate, setTouchNavigate] = useState(false);
  const touchAvailable = useTouchNavigation(svgRef, {
    resetKey: `${touchNavigate}:${tool}`,
    allowTap: !touchNavigate,
    singleAction: () => touchNavigate ? "navigate" : "edit",
    navigate: (gesture) => {
      const svg = svgRef.current;
      const matrix = svg?.getScreenCTM();
      if (!svg || !matrix) return;
      const unitX = 1 / Math.max(0.0001, Math.hypot(matrix.a, matrix.b));
      const unitY = 1 / Math.max(0.0001, Math.hypot(matrix.c, matrix.d));
      const center = svg.createSVGPoint();
      center.x = gesture.center.x;
      center.y = gesture.center.y;
      const anchor = center.matrixTransform(matrix.inverse());
      const nextZoom = clamp(zoom * gesture.scale, 0.75, 6);
      const ratio = zoom / nextZoom;
      setZoom(nextZoom);
      setPan({
        x: clamp(anchor.x + (pan.x - gesture.dx * unitX - anchor.x) * ratio, -workspace.width / 2, workspace.width / 2),
        z: clamp(anchor.y + (pan.z - gesture.dy * unitY - anchor.y) * ratio, -workspace.depth / 2, workspace.depth / 2),
      });
      setHover(null);
    },
  });

  const pointFromEvent = (event: { clientX: number; clientY: number }, magnetic = true) => {
    const svg = svgRef.current;
    const matrix = svg?.getScreenCTM();
    if (!svg || !matrix) return null;
    const screenPoint = svg.createSVGPoint();
    screenPoint.x = event.clientX;
    screenPoint.y = event.clientY;
    const local = screenPoint.matrixTransform(matrix.inverse());
    let candidates = snapCandidates;
    if (pointerAction?.kind === "move-point") {
      candidates = candidates.filter((candidate) => !candidate.ownerPointIds?.includes(pointerAction.pointId));
    } else if (pointerAction?.kind === "move-center") {
      const movingPointIds = new Set(pointerAction.pointIds);
      candidates = candidates.filter((candidate) => !candidate.ownerPointIds?.some((id) => movingPointIds.has(id)));
    }
    const snapped = snapSketchPoint({ x: local.x, z: local.y }, {
      precisionStep: snapStep(snap),
      gridStep,
      tolerance: 10 * screenUnit,
      snapToGridLines: magnetic && snapToGridLines,
      snapToGeometry: magnetic && snapToGeometry,
      candidates,
    });
    return {
      ...snapped,
      x: clamp(snapped.x, -workspace.width / 2, workspace.width / 2),
      z: clamp(snapped.z, -workspace.depth / 2, workspace.depth / 2),
    };
  };

  const svgToScreen = (svgX: number, svgZ: number) => {
    const svg = svgRef.current;
    const matrix = svg?.getScreenCTM();
    if (!svg || !matrix) return { left: 0, top: 0 };
    const svgPoint = svg.createSVGPoint();
    svgPoint.x = svgX;
    svgPoint.y = svgZ;
    const screen = svgPoint.matrixTransform(matrix);
    const stage = svg.closest(".sketch-workspace-stage")?.getBoundingClientRect();
    if (!stage) return { left: screen.x, top: screen.y };
    return { left: screen.x - stage.left, top: screen.y - stage.top };
  };

  useEffect(() => {
    if (tool !== "refine") setRefinePreview(null);
  }, [tool]);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const updateSize = () => {
      const bounds = svg.getBoundingClientRect();
      setSvgSize({ width: bounds.width, height: bounds.height });
    };
    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(svg);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      setZoom((current) => clamp(current * (event.deltaY > 0 ? 0.88 : 1.14), 0.75, 6));
    };
    svg.addEventListener("wheel", handleWheel, { passive: false });
    return () => svg.removeEventListener("wheel", handleWheel);
  }, []);

  const beginPan = (event: ReactPointerEvent<SVGElement>) => {
    event.preventDefault();
    event.stopPropagation();
    svgRef.current?.setPointerCapture(event.pointerId);
    setPointerAction({ kind: "pan", pointerId: event.pointerId, clientX: event.clientX, clientY: event.clientY });
  };

  const isPanGesture = isSketchPanGesture;
  const handlePanPointerDownCapture = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (isSketchPanGesture(event)) beginPan(event);
  };

  const handlePlanePointerDown = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (isPanGesture(event)) {
      beginPan(event);
      return;
    }
    if (event.button !== 0 || (event.target !== event.currentTarget && (event.target as Element).closest("[data-sketch-entity]"))) return;
    const point = pointFromEvent(event, tool !== "select");
    if (!point) return;
    event.preventDefault();
    if (tool === "bezier") {
      event.currentTarget.setPointerCapture(event.pointerId);
      setPointerAction({ kind: "bezier", pointerId: event.pointerId, origin: point, current: point });
    } else if (tool === "select") {
      event.currentTarget.setPointerCapture(event.pointerId);
      setPointerAction({ kind: "marquee", pointerId: event.pointerId, origin: point, current: point });
    } else if (tool === "arc-three-point" || tool === "line" || tool === "smooth" || tool === "circle-center" || tool === "circle-diameter" || tool === "rect-corner" || tool === "rect-center" || tool === "poly-inscribed" || tool === "poly-circumscribed" || tool === "poly-edge" || tool === "text" || tool === "measure") {
      onPlanePoint(point);
    }
  };

  const handlePointerMove = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (pointerAction?.kind === "pan") {
      const matrix = svgRef.current?.getScreenCTM();
      const scaleX = matrix ? Math.max(0.0001, Math.hypot(matrix.a, matrix.b)) : 1;
      const scaleY = matrix ? Math.max(0.0001, Math.hypot(matrix.c, matrix.d)) : 1;
      const deltaX = event.clientX - pointerAction.clientX;
      const deltaY = event.clientY - pointerAction.clientY;
      setPan((current) => ({
        x: clamp(current.x - deltaX / scaleX, -workspace.width / 2, workspace.width / 2),
        z: clamp(current.z - deltaY / scaleY, -workspace.depth / 2, workspace.depth / 2),
      }));
      setPointerAction({ ...pointerAction, clientX: event.clientX, clientY: event.clientY });
      return;
    }
    const magnetic = pointerAction
      ? pointerAction.kind === "bezier" || pointerAction.kind === "move-point" || pointerAction.kind === "move-center" || pointerAction.kind === "move-handle"
      : tool !== "select";
    const point = pointFromEvent(event, magnetic);
    setHover((current) => sameSketchSnap(current, point) ? current : point);
    if (point && pointerAction && !sameSketchSnap(pointerAction.current, point)) setPointerAction({ ...pointerAction, current: point });
  };

  const finishPointerAction = (event: ReactPointerEvent<SVGSVGElement>) => {
    const action = pointerAction;
    if (!action || action.pointerId !== event.pointerId) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    if (action.kind === "pan") {
      setPointerAction(null);
      return;
    }
    if (action.kind === "marquee") {
      const minX = Math.min(action.origin.x, action.current.x);
      const maxX = Math.max(action.origin.x, action.current.x);
      const minZ = Math.min(action.origin.z, action.current.z);
      const maxZ = Math.max(action.origin.z, action.current.z);
      const contains = (point: { x: number; z: number }) => point.x >= minX && point.x <= maxX && point.z >= minZ && point.z <= maxZ;
      const pointIds = profile.points.filter((point) => !point.projectionId && contains(point)).map((point) => point.id);
      const segmentIds = profile.segments.filter((segment) => {
        if (segment.projectionId) return false;
        const start = pointById.get(segment.startId);
        const end = pointById.get(segment.endId);
        return Boolean(start && end && (contains(start) || contains(end) || contains({ x: (start.x + end.x) / 2, z: (start.z + end.z) / 2 })));
      }).map((segment) => segment.id);
      const imageIds = (profile.images ?? []).filter((image) => {
        const imageMinX = image.x - image.width / 2;
        const imageMaxX = image.x + image.width / 2;
        const imageMinZ = image.z - image.depth / 2;
        const imageMaxZ = image.z + image.depth / 2;
        return imageMaxX >= minX && imageMinX <= maxX && imageMaxZ >= minZ && imageMinZ <= maxZ;
      }).map((image) => image.id);
      const textIds = (profile.texts ?? []).filter((text) => {
        return text.x >= minX && text.x <= maxX && text.z >= minZ && text.z <= maxZ;
      }).map((text) => text.id);
      onSelectMany(pointIds, segmentIds, imageIds, textIds);
      setPointerAction(null);
      return;
    }
    if (action.kind === "bezier") {
      const dx = action.current.x - action.origin.x;
      const dz = action.current.z - action.origin.z;
      onPlanePoint(action.origin, {
        handleIn: { x: action.origin.x - dx, z: action.origin.z - dz },
        handleOut: { x: action.origin.x + dx, z: action.origin.z + dz },
      });
    } else if (action.kind === "move-selection") {
      onTransformPoints(
        transformSelectedSketchPoints(action.startPoints, action.current.x - action.origin.x, action.current.z - action.origin.z),
        "Sketch shape moved",
      );
    } else if (action.kind === "resize-selection") {
      onTransformPoints(resizeSketchPoints(action.startPoints, action.bounds, action.handle, action.current), "Sketch shape resized");
    } else if (action.kind === "move-point") {
      onMovePoint(action.pointId, action.current);
    } else if (action.kind === "move-center") {
      const delta = { x: action.current.x - action.origin.x, z: action.current.z - action.origin.z };
      if (Math.hypot(delta.x, delta.z) > screenUnit * 0.1) onMovePoints(action.pointIds, delta);
    } else if (action.kind === "move-handle") {
      onMoveHandle(action.pointId, action.handle, action.current);
    } else if (action.kind === "move-dimension") {
      if (Math.hypot(action.current.x - action.origin.x, action.current.z - action.origin.z) > screenUnit * 3) {
        onMoveDimension(action.dimensionId, {
          x: action.current.x + action.grabOffset.x - action.midpoint.x,
          z: action.current.z + action.grabOffset.z - action.midpoint.z,
        });
      }
    } else if (action.kind === "move-image") {
      onUpdateImage(action.imageId, {
        x: action.start.x + action.current.x - action.origin.x,
        z: action.start.z + action.current.z - action.origin.z,
      }, "Sketch image moved");
    } else if (action.kind === "resize-image") {
      onUpdateImage(action.imageId, resizeSketchImage(action.start, action.handle, action.current), "Sketch image resized");
    }
    setPointerAction(null);
  };

  const beginEntityDrag = (event: ReactPointerEvent<SVGElement>, action: PointerAction) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    // Keep dimension clicks on the label so double-click can open its editor.
    (action.kind === "move-dimension" ? event.currentTarget : svgRef.current)?.setPointerCapture(event.pointerId);
    setPointerAction(action);
  };

  const measurementLength = measurement ? Math.hypot(measurement.end.x - measurement.start.x, measurement.end.z - measurement.start.z) : 0;
  const measurementLabel = formatDimension(measurementLength, workspace.accuracy);
  const previewLength = activePoint && hover ? Math.hypot(hover.x - activePoint.x, hover.z - activePoint.z) : 0;
  const previewLabel = formatDimension(previewLength, workspace.accuracy);
  const circlePreview = circleDraft && hover ? (() => {
    return circleFromPoints(circleDraft.tool === "circle-center" ? "center-radius" : "diameter", circleDraft.first, hover);
  })() : null;
  const rectPreview = rectDraft && hover ? (() => {
    return rectFromPoints(rectDraft.tool === "rect-corner" ? "corner" : "center", rectDraft.first, hover);
  })() : null;
  const polygonPreview = polygonDraft && hover ? (() => {
    return polygonFromPoints(
      polygonDraft.tool === "poly-inscribed" ? "inscribed" : polygonDraft.tool === "poly-circumscribed" ? "circumscribed" : "edge",
      polygonDraft.sides,
      polygonDraft.first,
      hover,
    );
  })() : null;
  const labelOffset = 22 * screenUnit;
  const dimensionDrag = (dimensionId: string, midpoint: { x: number; z: number }, initial: { x: number; z: number }) => {
    const action = pointerAction?.kind === "move-dimension" && pointerAction.dimensionId === dimensionId ? pointerAction : null;
    const position = action ? { x: action.current.x + action.grabOffset.x, z: action.current.z + action.grabOffset.z } : initial;
    const onPointerDown = (event: ReactPointerEvent<SVGGElement>) => {
      if (isPanGesture(event)) return beginPan(event);
      if (event.button !== 0) return;
      if (tool === "erase") {
        event.preventDefault();
        event.stopPropagation();
        onDeleteDimension(dimensionId);
        return;
      }
      const point = pointFromEvent(event, false);
      if (!point) return;
      beginEntityDrag(event, {
        kind: "move-dimension", dimensionId, midpoint, pointerId: event.pointerId, origin: point, current: point,
        grabOffset: { x: initial.x - point.x, z: initial.z - point.z },
      });
    };
    return {
      position, dragging: !!action,
      props: {
        onPointerDown, transform: `translate(${position.x} ${position.z})`,
        pointerEvents: tool === "select" || tool === "dimension" || tool === "erase" ? "auto" : "none",
      },
    };
  };
  const dimensionPosition = (segment: SketchSegment, midpoint: { x: number; z: number }) => {
    const start = pointById.get(segment.startId)!;
    const end = pointById.get(segment.endId)!;
    const vertical = Math.abs(end.x - start.x) < 0.0001;
    return {
      x: midpoint.x + (segment.dimensionLabelOffset?.x ?? (vertical ? -labelOffset : 0)),
      z: midpoint.z + (segment.dimensionLabelOffset?.z ?? (vertical ? 0 : -labelOffset)),
    };
  };
  const pointRadius = (touchAvailable ? 9 : 3) * screenUnit;
  const controlPointRadius = (touchAvailable ? 12 : 6) * screenUnit;
  const hoverPointRadius = 5 * screenUnit;
  const handleSize = (touchAvailable ? 24 : 12) * screenUnit;
  const handleRadius = 2 * screenUnit;
  const selectedImageBounds = selectedImage ? {
    minX: selectedImage.x - selectedImage.width / 2,
    maxX: selectedImage.x + selectedImage.width / 2,
    minZ: selectedImage.z - selectedImage.depth / 2,
    maxZ: selectedImage.z + selectedImage.depth / 2,
  } : null;
  const imageResizeHandles: Array<{ id: ResizeHandle; x: number; z: number }> = selectedImage && selectedImageBounds && !selectedImage.locked ? [
    { id: "nw", x: selectedImageBounds.minX, z: selectedImageBounds.minZ },
    { id: "n", x: selectedImage.x, z: selectedImageBounds.minZ },
    { id: "ne", x: selectedImageBounds.maxX, z: selectedImageBounds.minZ },
    { id: "e", x: selectedImageBounds.maxX, z: selectedImage.z },
    { id: "se", x: selectedImageBounds.maxX, z: selectedImageBounds.maxZ },
    { id: "s", x: selectedImage.x, z: selectedImageBounds.maxZ },
    { id: "sw", x: selectedImageBounds.minX, z: selectedImageBounds.maxZ },
    { id: "w", x: selectedImageBounds.minX, z: selectedImage.z },
  ] : [];
  const selectionResizeHandles: Array<{ id: ResizeHandle; x: number; z: number }> = selectedGeometryBounds ? [
    { id: "nw", x: selectedGeometryBounds.minX, z: selectedGeometryBounds.minZ },
    { id: "ne", x: selectedGeometryBounds.maxX, z: selectedGeometryBounds.minZ },
    { id: "se", x: selectedGeometryBounds.maxX, z: selectedGeometryBounds.maxZ },
    { id: "sw", x: selectedGeometryBounds.minX, z: selectedGeometryBounds.maxZ },
  ] : [];
  const referenceFootprints = useMemo(
    () => new Map(referenceGeometryRuntime ? referenceShapes.filter((shape) => !shape.hidden && shape.importedMesh).map((shape) => [shape.id, importedMeshFootprint(shape, referenceGeometryRuntime)]) : []),
    [referenceShapes, referenceGeometryRuntime],
  );
  const editDistance = (start: SketchDimensionAnchor, end: SketchDimensionAnchor, value: number, a: { x: number; z: number }, b: { x: number; z: number }, position?: { x: number; z: number }) => {
    setDimensionEdit({ target: { kind: "distance", start, end }, draft: formatDimension(value, workspace.accuracy), original: value,
      position: position ?? { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 - labelOffset } });
  };
  const editDimension = (segment: SketchSegment, value: number, position?: { x: number; z: number }) => {
    const circle = circles.get(segment.id);
    const dimension = segmentDimension(segment, pointById);
    if (!dimension || segment.projectionId || (!circle && segment.kind && segment.kind !== "line")) return;
    const original = circle?.diameter ?? value;
    setPendingDimensionAnchor(null);
    setDimensionEdit({ target: { kind: circle ? "diameter" : "length", segmentId: segment.id },
      position: position ?? (circle ? { x: circle.center.x, z: circle.center.z - circle.diameter / 2 - labelOffset } : dimensionPosition(segment, dimension.midpoint)),
      draft: formatDimension(original, workspace.accuracy), original });
  };
  const commitDimensionEdit = () => {
    if (!dimensionEdit) return;
    const value = dimensionEdit.draft === formatDimension(dimensionEdit.original, workspace.accuracy)
      ? dimensionEdit.original
      : displayToMillimeters(parseMeasurementInput(dimensionEdit.draft), workspace);
    if (!Number.isFinite(value) || value <= 0.000001) {
      setDimensionEdit({ ...dimensionEdit, error: `Enter a positive ${dimensionEdit.target.kind}` });
      return;
    }
    const target = dimensionEdit.target;
    const ok = target.kind === "distance" ? onAddDistanceDimension(target.start, target.end, value) : onSetSegmentLength(target.segmentId, value);
    setDimensionEdit(ok ? null : { ...dimensionEdit, error: "Conflicts with constraints" });
  };

  return (
    <main className="sketch-workspace-stage">
      {touchAvailable ? <TouchControls sketch navigate={touchNavigate} onNavigateChange={setTouchNavigate} /> : null}
      <div className="sketch-mode-badge">{operation === "revolve" ? "Revolve sketch" : "Sketch view"} - {planeName}</div>
      <div className="sketch-document-save" onPointerDown={(event) => event.stopPropagation()}>
        <input aria-label="Sketch name" value={sketchName} maxLength={80} onChange={(event) => onSketchName(event.currentTarget.value)} />
        <button type="button" disabled={savingSketch} onClick={onSaveSketch}>{savingSketch ? "Saving sketch…" : "Save sketch only"}</button>
      </div>
      {operation === "extrude" && regions.length > 0 ? (
        <div className="sketch-profile-selection-status">
          <span><strong>{selectedRegionIds.length} of {regions.length}</strong> profiles selected</span>
          <span className="hint">{tool === "select" ? "Click profiles to toggle" : "Use Select to choose profiles"}</span>
          <button type="button" onClick={onSelectAllRegions}>All</button>
          <button type="button" onClick={onClearRegionSelection}>Clear</button>
        </div>
      ) : null}
      {operation === "extrude" && regions.length > 0 && tool !== "repair" ? <section className="sketch-extrusion-settings" aria-label="Extrusion feature">
        <strong>Extrude</strong>
        <p>Normal to sketch plane · {selectedRegionIds.length} profiles</p>
        <RangeProperty label="Extrusion distance" value={extrusionDistance} min={0.01} max={160} workspace={workspace} onChange={onExtrusionDistance} />
        <label>Direction<select aria-label="Extrusion direction" value={extrusionDirection} onChange={(event) => onExtrusionDirection(event.currentTarget.value as ExtrusionDirection)}>
          <option value="positive">One side</option><option value="negative">Reverse</option><option value="symmetric">Symmetric (total distance)</option>
        </select></label>
        <small>Edit the sketch to change the cross-section. Finish sketch applies this feature.</small>
      </section> : null}
      {tool === "measure" && (
        <div className="sketch-dimension-status sketch-measure-hint" role="status">
          <strong>Measure · Temporary</strong>
          <div>{pendingMeasurementStart ? "Choose the second point." : measurement ? "Switch tools to clear this measurement." : "Pick two points. Geometry stays unchanged."}</div>
        </div>
      )}
      {tool === "dimension" ? (
        <div className="sketch-dimension-status">
          <strong>Smart Dimension · {referenceDistance ? "Saved reference" : "Drives geometry"}</strong>
          {circlePointSelected ? "Pick another point to save a reference distance."
            : pendingDimensionAnchor ? `First anchor: ${pendingDimensionAnchor.label}. Choose the second anchor.`
            : referenceMode ? "Choose two endpoints, midpoints, or intersections."
            : "Click a line, a circle edge for Ø, or two points."}
          <label><input type="checkbox" checked={referenceMode} onChange={event => {
            setReferenceMode(event.target.checked); setPendingDimensionAnchor(null); setDimensionEdit(null);
          }} /> Reference only</label>
          <div role="status">{referenceDistance ? "Updates with geometry without changing it." : `Saved with sketch · ${fullyConstrained.size} fully constrained ${fullyConstrained.size === 1 ? "line" : "lines"} (green)`}</div>
        </div>
      ) : null}
      <SketchRevolvePreview positions={operation === "revolve" ? revolvePreviewPositions : extrusionPreviewPositions} bodies={previewBodies} operation={operation} planeName={planeName} />
      {referenceShapes.some((shape) => !shape.hidden && shape.importedMesh && !referenceFootprints.get(shape.id)) ? <div className="sketch-dimension-status" role="status">{referenceGeometryRuntime ? "A body outline could not be projected. Use the 3D preview; model geometry is unchanged." : "Preparing body outlines…"}</div> : null}
      {repair ? (
        <section className="sketch-repair-panel" aria-label="Repair Sketch inspection">
          <strong>Repair Sketch</strong>
          <p role="status">{repair.endpoints.length} open endpoints · {repair.gaps.length} possible gaps</p>
          <p>Endpoint gaps up to {formatDimension(SKETCH_REPAIR_GAP_LIMIT, workspace.accuracy)}. Open paths may be intentional. Geometry is unchanged.</p>
          {repair.endpoints.length ? <button type="button" onClick={() => {
            locateRepairPoints([repair.endpoints[repairEndpointIndex % repair.endpoints.length]]);
            setRepairEndpointIndex((index) => index + 1);
          }}>Locate next open endpoint</button> : <p>No open endpoints found. This is not a full sketch validity check.</p>}
          {repair.gaps.length ? <ul aria-label="Possible endpoint gaps">{repair.gaps.map((gap, index) => (
            <li key={`${gap.start.id}:${gap.end.id}`}><button type="button" onClick={() => locateRepairPoints([gap.start, gap.end])}>Locate gap {index + 1}: {formatDimension(gap.distance, workspace.accuracy)}</button></li>
          ))}</ul> : null}
        </section>
      ) : null}
      <div className="camera-controls sketch-camera-controls" aria-label="Sketch view controls">
        <button aria-label="Reset sketch view" onClick={() => { setZoom(1); setPan({ x: 0, z: 0 }); }}><Home size={28} /></button>
        <button aria-label="Zoom in" onClick={() => setZoom((value) => clamp(value * 1.25, 0.75, 6))}><Plus size={33} /></button>
        <button aria-label="Zoom out" onClick={() => setZoom((value) => clamp(value / 1.25, 0.75, 6))}><Minus size={33} /></button>
      </div>
      <section className="sketch-plate-wrap" aria-label="2D sketch plate">
        <svg
          ref={svgRef}
          className={`sketch-plate tool-${tool} ${pointerAction?.kind === "pan" ? "panning" : ""}`}
          viewBox={`${pan.x - width / 2} ${pan.z - depth / 2} ${width} ${depth}`}
          preserveAspectRatio="xMidYMid meet"
          onPointerDownCapture={handlePanPointerDownCapture}
          onPointerDown={handlePlanePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishPointerAction}
          onPointerCancel={() => setPointerAction(null)}
          onPointerLeave={() => {
            if (!pointerAction) setHover(null);
            setRefinePreview(null);
          }}
          onContextMenu={(event) => event.preventDefault()}
          onDragOver={(event) => {
            if (!event.dataTransfer.types.includes("application/x-sketchforge-sketch-primitive")) return;
            event.preventDefault();
            event.dataTransfer.dropEffect = "copy";
          }}
          onDrop={(event) => {
            const primitive = event.dataTransfer.getData("application/x-sketchforge-sketch-primitive") as SketchPrimitive;
            if (!["rectangle", "circle", "triangle", "hexagon"].includes(primitive)) return;
            event.preventDefault();
            const point = pointFromEvent(event);
            if (point) onAddPrimitive(primitive, point);
          }}
        >
          <rect className="sketch-plate-background" x={-workspace.width / 2} y={-workspace.depth / 2} width={workspace.width} height={workspace.depth} />
          {workspace.showGrid ? (
            <g className="sketch-grid" pointerEvents="none">
              {verticalLines.map((x) => <line className={Math.abs(x) < 0.0001 ? "axis vertical-axis" : Math.abs(x / gridStep) % WORKPLANE_MAJOR_GRID_INTERVAL < 0.0001 ? "major" : "minor"} key={`x-${x}`} x1={x} y1={-workspace.depth / 2} x2={x} y2={workspace.depth / 2} />)}
              {horizontalLines.map((z) => <line className={Math.abs(z) < 0.0001 ? "axis horizontal-axis" : Math.abs(z / gridStep) % WORKPLANE_MAJOR_GRID_INTERVAL < 0.0001 ? "major" : "minor"} key={`z-${z}`} x1={-workspace.width / 2} y1={z} x2={workspace.width / 2} y2={z} />)}
              <circle className="sketch-origin" cx={0} cy={0} r={5 * screenUnit} />
            </g>
          ) : null}
          {operation === "revolve" ? (
            <g className="sketch-revolve-guide" pointerEvents="none">
              <rect x={0} y={-workspace.depth / 2} width={workspace.width / 2} height={workspace.depth} />
              <line x1={0} y1={-workspace.depth / 2} x2={0} y2={workspace.depth / 2} />
              <text x={-5 * screenUnit} y={-workspace.depth / 2 + 18 * screenUnit} fontSize={12 * screenUnit}>REVOLVE AXIS</text>
            </g>
          ) : null}
          <g className="sketch-reference-images">
            {displayImages.map((image) => (
              <image
                key={image.id}
                data-sketch-entity="image"
                className={image.locked ? "locked" : undefined}
                aria-label={image.name}
                href={image.dataUrl}
                x={image.x - image.width / 2}
                y={image.z - image.depth / 2}
                width={image.width}
                height={image.depth}
                opacity={image.opacity ?? 0.55}
                preserveAspectRatio="none"
                pointerEvents={tool === "select" ? "auto" : "none"}
                onPointerDown={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  if (isPanGesture(event)) {
                    beginPan(event);
                    return;
                  }
                  if (event.button !== 0 || tool !== "select") return;
                  onSelectImage(image.id);
                  if (image.locked) return;
                  const point = pointFromEvent(event, false);
                  if (!point) return;
                  beginEntityDrag(event, {
                    kind: "move-image",
                    pointerId: event.pointerId,
                    imageId: image.id,
                    origin: point,
                    current: point,
                    start: { ...image },
                  });
                }}
              />
            ))}
          </g>
          <g className="sketch-texts">
            {(profile.texts ?? []).map((text) => (
              <text
                key={text.id}
                data-sketch-entity="text"
                x={text.x}
                y={text.z}
                fontSize={text.fontSize * screenUnit}
                textAnchor="middle"
                dominantBaseline="central"
                className="sketch-text-item"
                pointerEvents={tool === "select" ? "auto" : "none"}
                onPointerDown={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  if (isPanGesture(event)) {
                    beginPan(event);
                    return;
                  }
                  if (event.button !== 0 || tool !== "select") return;
                  onSelectText(text.id);
                }}
              >
                {text.text}
              </text>
            ))}
          </g>
          <g className="sketch-reference-shapes" pointerEvents="none">
            {referenceShapes.filter((shape) => !shape.hidden).map((shape) => {
              const footprint = referenceFootprints.get(shape.id);
              if (shape.importedMesh && !footprint) return null;
              return (
                <g key={shape.id} transform={`rotate(${shape.rotation ?? 0} ${shape.x} ${shape.z})`}>
                  {footprint?.fillD || footprint?.outlineD ? (
                    <>
                      {footprint.fillD ? <path className="sketch-reference-mesh-face" d={footprint.fillD} /> : null}
                      {footprint.outlineD ? <path className="sketch-reference-mesh-outline" d={footprint.outlineD} /> : null}
                    </>
                  ) : isRoundReference(shape) ? (
                    <ellipse cx={shape.x} cy={shape.z} rx={shape.width / 2} ry={shape.depth / 2} />
                  ) : (
                    <rect x={shape.x - shape.width / 2} y={shape.z - shape.depth / 2} width={shape.width} height={shape.depth} />
                  )}
                </g>
              );
            })}
          </g>
          <rect className="sketch-plate-border" x={-workspace.width / 2} y={-workspace.depth / 2} width={workspace.width} height={workspace.depth} pointerEvents="none" />
          {pointerAction?.kind === "marquee" ? (
            <rect
              className="sketch-selection-marquee"
              x={Math.min(pointerAction.origin.x, pointerAction.current.x)}
              y={Math.min(pointerAction.origin.z, pointerAction.current.z)}
              width={Math.abs(pointerAction.current.x - pointerAction.origin.x)}
              height={Math.abs(pointerAction.current.z - pointerAction.origin.z)}
              pointerEvents="none"
            />
          ) : null}
          <g className="sketch-profile-fills">
            {operation === "extrude" ? regions.map((region, index) => (
              <path
                key={region.id}
                className={`selectable ${selectedRegionIdSet.has(region.id) ? "selected" : ""}`}
                d={[region.outer, ...region.holes].map(pathData).join(" ")}
                pointerEvents={tool === "select" ? "fill" : "none"}
                role="button"
                aria-label={`Extrusion profile ${index + 1}${selectedRegionIdSet.has(region.id) ? ", selected" : ""}`}
                aria-pressed={selectedRegionIdSet.has(region.id)}
                tabIndex={tool === "select" ? 0 : -1}
                onPointerDown={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  if (isPanGesture(event)) {
                    beginPan(event);
                    return;
                  }
                  if (event.button === 0 && tool === "select") onSelectRegion(region.id);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    onSelectRegion(region.id);
                  }
                }}
              />
            )) : paths.some((path) => path.closed) ? <path d={paths.filter((path) => path.closed).map(pathData).join(" ")} pointerEvents="none" /> : null}
          </g>
          {snapToGeometry || tool === "select" ? (
            <g className="sketch-center-points">
              {centerSnapCandidates.map((center) => {
                const pointIds = center.ownerPointIds ?? [];
                const movable = pointIds.length > 0 && pointIds.every((id) => {
                  const point = pointById.get(id);
                  return point && !point.projectionId && !fixedPointIds.has(id);
                });
                const dragging = pointerAction?.kind === "move-center" && pointerAction.centerId === center.id;
                return (
                  <g
                    key={center.id}
                    data-sketch-entity="center"
                    className={`${tool === "select" ? movable ? "movable" : "locked" : ""} ${dragging ? "dragging" : ""}`}
                    transform={`translate(${center.x} ${center.z})`}
                    pointerEvents={tool === "select" ? "auto" : "none"}
                    onPointerDown={(event) => {
                      if (isPanGesture(event)) {
                        beginPan(event);
                        return;
                      }
                      if (event.button !== 0 || tool !== "select" || !movable) return;
                      const point = pointFromEvent(event, false);
                      if (!point) return;
                      beginEntityDrag(event, {
                        kind: "move-center",
                        pointerId: event.pointerId,
                        centerId: center.id,
                        pointIds,
                        origin: point,
                        current: point,
                      });
                    }}
                  >
                    <title>{movable ? "Drag to move this closed profile" : "Fixed or projected profiles cannot be moved"}</title>
                    <circle r={6 * screenUnit} />
                    <line x1={-4 * screenUnit} y1={0} x2={4 * screenUnit} y2={0} />
                    <line x1={0} y1={-4 * screenUnit} x2={0} y2={4 * screenUnit} />
                  </g>
                );
              })}
            </g>
          ) : null}
          {hover?.snap ? (
            <g className="sketch-snap-feedback" pointerEvents="none">
              {hover.snap.xGuide !== undefined ? <line className="guide" x1={hover.snap.xGuide} y1={pan.z - depth / 2} x2={hover.snap.xGuide} y2={pan.z + depth / 2} /> : null}
              {hover.snap.zGuide !== undefined ? <line className="guide" x1={pan.x - width / 2} y1={hover.snap.zGuide} x2={pan.x + width / 2} y2={hover.snap.zGuide} /> : null}
              <circle className={`marker ${hover.snap.kind}`} cx={hover.x} cy={hover.z} r={8 * screenUnit} />
              <text x={hover.x + 12 * screenUnit} y={hover.z - 10 * screenUnit} fontSize={11 * screenUnit}>{hover.snap.label}</text>
            </g>
          ) : null}
          <g className="sketch-profile-hit-targets" pointerEvents={tool === "select" ? "stroke" : "none"}>
            {paths.filter((path) => path.closed).map((path) => (
              <path
                key={`hit-${path.id}`}
                data-sketch-entity="closed-profile"
                d={pathData(path)}
                onPointerDown={(event) => {
                  if (isPanGesture(event)) {
                    beginPan(event);
                    return;
                  }
                  if (event.button !== 0 || tool !== "select") return;
                  const point = pointFromEvent(event);
                  if (!point) return;
                  const pointIds = path.points.map((entry) => entry.id);
                  const segmentIds = path.steps.map((step) => step.segment.id);
                  const startPoints = pointIds.map((id) => profile.points.find((entry) => entry.id === id)).filter((entry): entry is SketchPoint => Boolean(entry)).map((entry) => ({ ...entry, handleIn: entry.handleIn ? { ...entry.handleIn } : undefined, handleOut: entry.handleOut ? { ...entry.handleOut } : undefined }));
                  onSelectMany(pointIds, segmentIds, [], []);
                  beginEntityDrag(event, { kind: "move-selection", pointerId: event.pointerId, origin: point, current: point, startPoints });
                }}
              />
            ))}
          </g>
          <g className="sketch-segments">
            {displayProfile.segments.map((segment) => (
              <path
                data-sketch-entity="segment"
                data-fully-constrained={fullyConstrained.has(segment.id) || undefined}
                className={`${isSegmentSelected(segment.id) ? "selected" : ""} ${horizontalSegmentIds.has(segment.id) || verticalSegmentIds.has(segment.id) || dimensionBySegmentId.has(segment.id) ? "constrained" : ""} ${segment.projectionId ? "projected" : ""}`}
                key={segment.id}
                d={segmentData(segment, pointById)}
                pointerEvents={segment.projectionId ? "none" : undefined}
                onPointerMove={(event) => {
                  if (tool !== "refine") return;
                  const target = pointFromEvent(event);
                  const start = pointById.get(segment.startId);
                  const end = pointById.get(segment.endId);
                  if (!target || !start || !end) return;
                  setRefinePreview({ segmentId: segment.id, placement: closestPointOnSketchSegment(segment, start, end, target) });
                }}
                onPointerLeave={() => {
                  if (tool === "refine") setRefinePreview((current) => current?.segmentId === segment.id ? null : current);
                }}
                onPointerDown={(event) => {
                  const point = pointFromEvent(event);
                  event.preventDefault();
                  event.stopPropagation();
                  if (isPanGesture(event)) beginPan(event);
                  else if (tool === "erase") onDeleteSegment(segment.id);
                  else if (event.button === 0 && tool === "dimension" && !referenceMode) {
                    const dimension = segmentDimension(segment, pointById);
                    if (dimension && (circles.has(segment.id) || !segment.kind || segment.kind === "line")) editDimension(segment, dimension.length);
                    else onSelectSegment(segment.id);
                  }
                  else if (event.button === 0 && (tool === "trim" || tool === "extend") && point) onTrimExtend(segment.id, point, tool);
                  else if (event.button === 0 && tool === "refine" && point) {
                    const start = pointById.get(segment.startId);
                    const end = pointById.get(segment.endId);
                    if (start && end) {
                      const placement = closestPointOnSketchSegment(segment, start, end, point);
                      onInsertPoint(segment.id, placement.point, placement.amount);
                    }
                  }
                  else if (event.button === 0 && tool === "bezier" && point) {
                    svgRef.current?.setPointerCapture(event.pointerId);
                    setPointerAction({ kind: "bezier", pointerId: event.pointerId, origin: point, current: point });
                  }
                  else if (event.button === 0 && point && (["arc-three-point", "line", "smooth", "circle-center", "circle-diameter", "rect-corner", "rect-center", "poly-inscribed", "poly-circumscribed", "poly-edge", "text", "measure"] as SketchTool[]).includes(tool)) onPlanePoint(point);
                  else if (event.button === 0 && tool === "select" && point) {
                    onSelectSegment(segment.id);
                  } else if (event.button === 0) onSelectSegment(segment.id);
                }}
              />
            ))}
          </g>
          {tool === "refine" && refinePreview ? (
            <circle
              className="sketch-cursor-point"
              cx={refinePreview.placement.point.x}
              cy={refinePreview.placement.point.z}
              r={hoverPointRadius}
              opacity={0.72}
              pointerEvents="none"
            />
          ) : null}
          <g className="sketch-segment-dimensions">
            {(profile.dimensions ?? []).map((storedDimension) => {
              if (storedDimension.kind !== "length") {
                const circle = storedDimension.kind === "diameter" ? circles.get(storedDimension.segmentId) : null;
                const start = storedDimension.kind === "distance" ? sketchDimensionAnchorPoint(displayProfile, storedDimension.start) : circle?.points[0];
                const end = storedDimension.kind === "distance" ? sketchDimensionAnchorPoint(displayProfile, storedDimension.end) : circle?.points[2];
                const value = storedDimension.kind === "distance" ? sketchDistanceDimensionValue(displayProfile, storedDimension.start, storedDimension.end) : storedDimension.value;
                if (!start || !end || value === null) return null;
                const deltaX = end.x - start.x;
                const deltaZ = end.z - start.z;
                const length = Math.max(0.000001, Math.hypot(deltaX, deltaZ));
                const midpoint = circle?.center ?? { x: (start.x + end.x) / 2, z: (start.z + end.z) / 2 };
                const offset = storedDimension.labelOffset ?? (circle
                  ? { x: 0, z: -circle.diameter / 2 - labelOffset }
                  : { x: deltaZ / length * labelOffset, z: -deltaX / length * labelOffset });
                const drag = dimensionDrag(storedDimension.id, midpoint, { x: midpoint.x + offset.x, z: midpoint.z + offset.z });
                const label = `${circle ? "Ø " : ""}${formatDimension(value, workspace.accuracy)}`;
                const editable = storedDimension.value !== undefined && (tool === "select" || tool === "dimension");
                const edit = () => {
                  if (!editable) return;
                  if (storedDimension.kind === "distance") editDistance(storedDimension.start, storedDimension.end, value, start, end, drag.position);
                  else if (circle) editDimension(circle.segments[0], value, drag.position);
                };
                const pill = dimensionPillSize(label, screenUnit, 18);
                return (
                  <g className="sketch-distance-dimension" key={storedDimension.id}>
                    <line x1={start.x} y1={start.z} x2={end.x} y2={end.z} pointerEvents="none" />
                    {(storedDimension.labelOffset || drag.dragging) && (
                      <line x1={midpoint.x} y1={midpoint.z} x2={drag.position.x} y2={drag.position.z} pointerEvents="none" />
                    )}
                    <g
                      data-sketch-entity="dimension"
                      className={`${storedDimension.value === undefined ? "reference" : "driving"} movable ${drag.dragging ? "dragging" : ""}`}
                      role={editable ? "button" : undefined} tabIndex={editable ? 0 : undefined}
                      aria-label={editable ? `Edit ${storedDimension.kind} ${label}` : undefined}
                      onDoubleClick={edit}
                      onKeyDown={event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); event.stopPropagation(); edit(); } }}
                      {...drag.props}
                    >
                      <title>{editable ? "Drag to reposition · double-click to edit" : "Reference only · drag to reposition"}</title>
                      <rect x={-pill.width / 2} y={-pill.height / 2} width={pill.width} height={pill.height} rx={pill.radius} />
                      <text y={5 * screenUnit} fontSize={13 * screenUnit}>{label}</text>
                    </g>
                  </g>
                );
              }
              const segment = displayProfile.segments.find((entry) => entry.id === storedDimension.segmentId);
              const dimension = segment ? segmentDimension(segment, pointById) : null;
              if (!segment || !dimension || segment.projectionId) return null;
              const label = formatDimension(storedDimension.value, workspace.accuracy);
              const pill = dimensionPillSize(label, screenUnit, 18);
              const defaultPosition = dimensionPosition(segment, dimension.midpoint);
              const drag = dimensionDrag(storedDimension.id, dimension.midpoint, defaultPosition);
              return (
                <g key={storedDimension.id}>
                <SketchDimensionGuides start={pointById.get(segment.startId)!} end={pointById.get(segment.endId)!} position={drag.position} screenUnit={screenUnit} />
                <g
                  data-sketch-entity="dimension"
                  className={`driving movable ${drag.dragging ? "dragging" : ""}`}
                  role="button"
                  aria-label={`Edit length ${label}`}
                  tabIndex={tool === "select" || tool === "dimension" ? 0 : -1}
                  onDoubleClick={(event) => { event.stopPropagation(); if (tool === "select" || tool === "dimension") editDimension(segment, storedDimension.value); }}
                  onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); event.stopPropagation(); editDimension(segment, storedDimension.value); } }}
                  {...drag.props}
                >
                  <title>Double-click to edit length · drag to reposition</title>
                  <rect x={-pill.width / 2} y={-pill.height / 2} width={pill.width} height={pill.height} rx={pill.radius} />
                  <text y={5 * screenUnit} fontSize={13 * screenUnit}>{label}</text>
                </g>
                </g>
              );
            })}
          </g>
          <g className="sketch-segment-dimensions">
            {selected?.kind === "multiple" ? null : displayProfile.segments
              .filter((segment) => !segment.projectionId && (!segment.kind || segment.kind === "line") && !dimensionBySegmentId.has(segment.id) && (isSegmentSelected(segment.id) || tool === "dimension" && !referenceMode))
              .map((segment) => {
                const dimension = segmentDimension(segment, pointById);
                if (!dimension) return null;
                const label = formatDimension(dimension.length, workspace.accuracy);
                const pill = dimensionPillSize(label, screenUnit, 18);
                const position = dimensionPosition(segment, dimension.midpoint);
                return (
                  <g key={`dimension-${segment.id}`} transform={`translate(${position.x} ${position.z})`}
                    role="button" aria-label={`Set length ${label}`} tabIndex={0}
                    onPointerDown={(event) => {
                      event.stopPropagation();
                      if (event.button === 0 && tool === "dimension" && !referenceMode) editDimension(segment, dimension.length);
                    }}
                    onDoubleClick={(event) => { event.stopPropagation(); editDimension(segment, dimension.length); }}
                    onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); event.stopPropagation(); editDimension(segment, dimension.length); } }}>
                    <title>Double-click to set driving length</title>
                    <rect x={-pill.width / 2} y={-pill.height / 2} width={pill.width} height={pill.height} rx={pill.radius} />
                    <text y={5 * screenUnit} fontSize={13 * screenUnit}>{label}</text>
                  </g>
                );
              })}
          </g>
          <g className="sketch-constraint-indicators" pointerEvents="none">
            {displayProfile.segments.map((segment) => {
              const start = pointById.get(segment.startId);
              const end = pointById.get(segment.endId);
              const horizontal = horizontalSegmentIds.has(segment.id);
              const vertical = verticalSegmentIds.has(segment.id);
              if (!start || !end || (!horizontal && !vertical)) return null;
              return (
                <text
                  key={`constraint-${segment.id}`}
                  x={(start.x + end.x) / 2 + 9 * screenUnit}
                  y={(start.z + end.z) / 2 + 16 * screenUnit}
                  fontSize={12 * screenUnit}
                >
                  {horizontal ? "H" : "V"}
                </text>
              );
            })}
            {displayProfile.points.filter((point) => fixedPointIds.has(point.id)).map((point) => (
              <text key={`fixed-${point.id}`} x={point.x + 8 * screenUnit} y={point.z - 8 * screenUnit} fontSize={11 * screenUnit}>F</text>
            ))}
          </g>
          {selectedGeometryBounds && tool === "select" ? (() => {
            const widthLabel = formatDimension(selectedGeometryBounds.width, workspace.accuracy);
            const depthLabel = formatDimension(selectedGeometryBounds.depth, workspace.accuracy);
            const widthPill = dimensionPillSize(widthLabel, screenUnit, 18);
            const depthPill = dimensionPillSize(depthLabel, screenUnit, 18);
            return (
              <g className="sketch-geometry-selection">
                <rect
                  data-sketch-entity="selection-box"
                  className="sketch-geometry-selection-box"
                  x={selectedGeometryBounds.minX}
                  y={selectedGeometryBounds.minZ}
                  width={selectedGeometryBounds.width}
                  height={selectedGeometryBounds.depth}
                  onPointerDown={(event) => {
                    if (event.button === 1) {
                      beginPan(event);
                      return;
                    }
                    if (event.button !== 0 || selected?.kind !== "multiple") return;
                    const point = pointFromEvent(event);
                    if (!point) return;
                    const startPoints = selected.pointIds.map((id) => profile.points.find((entry) => entry.id === id)).filter((entry): entry is SketchPoint => Boolean(entry)).map((entry) => ({ ...entry, handleIn: entry.handleIn ? { ...entry.handleIn } : undefined, handleOut: entry.handleOut ? { ...entry.handleOut } : undefined }));
                    beginEntityDrag(event, { kind: "move-selection", pointerId: event.pointerId, origin: point, current: point, startPoints });
                  }}
                />
                <g className="sketch-geometry-dimension" pointerEvents="none" transform={`translate(${selectedGeometryBounds.cx} ${selectedGeometryBounds.minZ - labelOffset})`}>
                  <rect x={-widthPill.width / 2} y={-widthPill.height / 2} width={widthPill.width} height={widthPill.height} rx={widthPill.radius} />
                  <text y={5 * screenUnit} fontSize={13 * screenUnit}>{widthLabel}</text>
                </g>
                <g className="sketch-geometry-dimension" pointerEvents="none" transform={`translate(${selectedGeometryBounds.maxX + 34 * screenUnit} ${selectedGeometryBounds.cz})`}>
                  <rect x={-depthPill.width / 2} y={-depthPill.height / 2} width={depthPill.width} height={depthPill.height} rx={depthPill.radius} />
                  <text y={5 * screenUnit} fontSize={13 * screenUnit}>{depthLabel}</text>
                </g>
                {selectionResizeHandles.map((handle) => (
                  <rect
                    key={`selection-handle-${handle.id}`}
                    data-sketch-entity="selection-handle"
                    className={`sketch-geometry-resize-handle handle-${handle.id}`}
                    x={handle.x - handleSize / 2}
                    y={handle.z - handleSize / 2}
                    width={handleSize}
                    height={handleSize}
                    rx={handleRadius}
                    onPointerDown={(event) => {
                      if (event.button === 1) {
                        beginPan(event);
                        return;
                      }
                      if (event.button !== 0 || selected?.kind !== "multiple") return;
                      const startPoints = selected.pointIds.map((id) => profile.points.find((entry) => entry.id === id)).filter((entry): entry is SketchPoint => Boolean(entry)).map((entry) => ({ ...entry, handleIn: entry.handleIn ? { ...entry.handleIn } : undefined, handleOut: entry.handleOut ? { ...entry.handleOut } : undefined }));
                      const bounds = boundsForSketchPoints(startPoints);
                      if (!bounds) return;
                      beginEntityDrag(event, { kind: "resize-selection", pointerId: event.pointerId, handle: handle.id, current: { x: handle.x, z: handle.z }, startPoints, bounds });
                    }}
                  />
                ))}
              </g>
            );
          })() : null}
          {activePoint && hover && (["line", "bezier", "smooth"] as SketchTool[]).includes(tool) ? <line className="sketch-preview-line" x1={activePoint.x} y1={activePoint.z} x2={hover.x} y2={hover.z} pointerEvents="none" /> : null}
          {activePoint && hover && (["line", "bezier", "smooth"] as SketchTool[]).includes(tool) ? (
            <g className="sketch-segment-dimensions preview" pointerEvents="none" transform={`translate(${(activePoint.x + hover.x) / 2} ${(activePoint.z + hover.z) / 2 - labelOffset})`}>
              {(() => {
                const pill = dimensionPillSize(previewLabel, screenUnit, 18);
                return (
                  <>
                    <rect x={-pill.width / 2} y={-pill.height / 2} width={pill.width} height={pill.height} rx={pill.radius} />
                    <text y={5 * screenUnit} fontSize={13 * screenUnit}>{previewLabel}</text>
                  </>
                );
              })()}
            </g>
          ) : null}
          {tool === "arc-three-point" && arcPoints.length > 0 ? (
            <g className="sketch-arc-preview" pointerEvents="none">
              <path className="sketch-preview-line" d={(() => {
                const start = arcPoints[0]!;
                const end = arcPoints[1] ?? hover ?? start;
                const arc = arcPoints[1] && hover ? arcFromThreePoints(start, end, hover) : null;
                return arc ? `M ${start.x} ${start.z} A ${arc.radius} ${arc.radius} 0 ${Math.abs(arc.sweep) > Math.PI ? 1 : 0} ${arc.sweep > 0 ? 1 : 0} ${end.x} ${end.z}` : `M ${start.x} ${start.z} L ${end.x} ${end.z}`;
              })()} fill="none" />
              {arcPoints.map((point, index) => <circle key={index} className="sketch-cursor-point" cx={point.x} cy={point.z} r={hoverPointRadius} />)}
            </g>
          ) : null}
          {circleDraft && hover && circlePreview ? (
            <g className="sketch-circle-preview" pointerEvents="none">
              <circle cx={circlePreview.center.x} cy={circlePreview.center.z} r={circlePreview.radius} />
              <line
                className="sketch-preview-line"
                x1={circleDraft.first.x}
                y1={circleDraft.first.z}
                x2={hover.x}
                y2={hover.z}
              />
              <circle className="center" cx={circlePreview.center.x} cy={circlePreview.center.z} r={pointRadius} />
              <g className="sketch-segment-dimensions preview" transform={`translate(${(circleDraft.first.x + hover.x) / 2} ${(circleDraft.first.z + hover.z) / 2 - labelOffset})`}>
                {(() => {
                  const label = `${circleDraft.tool === "circle-center" ? "R" : "Ø"} ${formatDimension(circleDraft.tool === "circle-center" ? circlePreview.radius : circlePreview.radius * 2, workspace.accuracy)}`;
                  const pill = dimensionPillSize(label, screenUnit, 18);
                  return (
                    <>
                      <rect x={-pill.width / 2} y={-pill.height / 2} width={pill.width} height={pill.height} rx={pill.radius} />
                      <text y={5 * screenUnit} fontSize={13 * screenUnit}>{label}</text>
                    </>
                  );
                })()}
              </g>
            </g>
          ) : null}
          {rectDraft && hover && rectPreview ? (
            <g className="sketch-rect-preview" pointerEvents="none">
              <rect
                x={rectPreview.minX}
                y={rectPreview.minZ}
                width={rectPreview.width}
                height={rectPreview.height}
              />
              <line
                className="sketch-preview-line"
                x1={rectDraft.first.x}
                y1={rectDraft.first.z}
                x2={hover.x}
                y2={hover.z}
              />
              <g className="sketch-segment-dimensions preview" transform={`translate(${(rectDraft.first.x + hover.x) / 2} ${(rectDraft.first.z + hover.z) / 2 - labelOffset})`}>
                {(() => {
                  const label = `${formatDimension(rectPreview.width, workspace.accuracy)} × ${formatDimension(rectPreview.height, workspace.accuracy)}`;
                  const pill = dimensionPillSize(label, screenUnit, 18);
                  return (
                    <>
                      <rect x={-pill.width / 2} y={-pill.height / 2} width={pill.width} height={pill.height} rx={pill.radius} />
                      <text y={5 * screenUnit} fontSize={13 * screenUnit}>{label}</text>
                    </>
                  );
                })()}
              </g>
            </g>
          ) : null}
          {polygonDraft && hover && polygonPreview ? (() => {
            const angleStep = (2 * Math.PI) / polygonDraft.sides;
            const vertices = Array.from({ length: polygonDraft.sides }, (_, i) => ({
              x: polygonPreview.center.x + polygonPreview.circumR * Math.cos(polygonPreview.startAngle + i * angleStep),
              z: polygonPreview.center.z + polygonPreview.circumR * Math.sin(polygonPreview.startAngle + i * angleStep),
            }));
            const polyD = vertices.map((v, i) => `${i === 0 ? "M" : "L"}${v.x} ${v.z}`).join(" ") + " Z";
            return (
              <g className="sketch-polygon-preview" pointerEvents="none">
                <path d={polyD} />
                <line
                  className="sketch-preview-line"
                  x1={polygonDraft.first.x}
                  y1={polygonDraft.first.z}
                  x2={hover.x}
                  y2={hover.z}
                />
                <circle className="center" cx={polygonPreview.center.x} cy={polygonPreview.center.z} r={pointRadius} />
                <g className="sketch-segment-dimensions preview" transform={`translate(${(polygonDraft.first.x + hover.x) / 2} ${(polygonDraft.first.z + hover.z) / 2 - labelOffset})`}>
                  {(() => {
                    const label = `${polygonDraft.sides}-gon  R ${formatDimension(polygonPreview.circumR, workspace.accuracy)}`;
                    const pill = dimensionPillSize(label, screenUnit, 18);
                    return (
                      <>
                        <rect x={-pill.width / 2} y={-pill.height / 2} width={pill.width} height={pill.height} rx={pill.radius} />
                        <text y={5 * screenUnit} fontSize={13 * screenUnit}>{label}</text>
                      </>
                    );
                  })()}
                </g>
              </g>
            );
          })() : null}
          {textDraft ? (
            <g className="sketch-text-draft" pointerEvents="none">
              <text
                x={textDraft.position.x}
                y={textDraft.position.z}
                fontSize={10 * screenUnit}
                textAnchor="middle"
                dominantBaseline="central"
                className="sketch-text-preview"
              >
                {"Click to place text"}
              </text>
            </g>
          ) : null}
          {pointerAction?.kind === "bezier" ? (
            <g className="sketch-drag-handles" pointerEvents="none">
              <line x1={pointerAction.origin.x * 2 - pointerAction.current.x} y1={pointerAction.origin.z * 2 - pointerAction.current.z} x2={pointerAction.current.x} y2={pointerAction.current.z} />
              <circle cx={pointerAction.origin.x} cy={pointerAction.origin.z} r={controlPointRadius} />
            </g>
          ) : null}
          {tool === "measure" && measurement ? (
            <g className="sketch-measurement">
              <line x1={measurement.start.x} y1={measurement.start.z} x2={measurement.end.x} y2={measurement.end.z} />
              <circle className="sketch-measurement-point" cx={measurement.start.x} cy={measurement.start.z} r={pointRadius} pointerEvents="none" />
              <circle className="sketch-measurement-point" cx={measurement.end.x} cy={measurement.end.z} r={pointRadius} pointerEvents="none" />
              <g
                className="sketch-measurement-pill"
                role="button"
                aria-label="Remove measurement"
                transform={`translate(${(measurement.start.x + measurement.end.x) / 2} ${(measurement.start.z + measurement.end.z) / 2 - labelOffset})`}
                onPointerDown={(event) => {
                  if (isPanGesture(event)) {
                    beginPan(event);
                    return;
                  }
                  event.preventDefault();
                  event.stopPropagation();
                  onClearMeasurement();
                }}
              >
                <rect x={-dimensionPillSize(measurementLabel, screenUnit, 30).width / 2} y={-dimensionPillSize(measurementLabel, screenUnit, 30).height / 2} width={dimensionPillSize(measurementLabel, screenUnit, 30).width} height={dimensionPillSize(measurementLabel, screenUnit, 30).height} rx={dimensionPillSize(measurementLabel, screenUnit, 30).radius} />
                <text x={-5 * screenUnit} y={5 * screenUnit} fontSize={13 * screenUnit}>{measurementLabel}</text>
                <text className="remove" x={dimensionPillSize(measurementLabel, screenUnit, 30).width / 2 - 8 * screenUnit} y={5 * screenUnit} fontSize={14 * screenUnit}>x</text>
              </g>
            </g>
          ) : null}
          {pendingMeasurementStart ? (
            <g className="sketch-measurement pending" pointerEvents="none">
              {hover ? <line x1={pendingMeasurementStart.x} y1={pendingMeasurementStart.z} x2={hover.x} y2={hover.z} /> : null}
              <circle className="sketch-measurement-point pending" cx={pendingMeasurementStart.x} cy={pendingMeasurementStart.z} r={pointRadius} />
              {hover ? <circle className="sketch-measurement-point hover" cx={hover.x} cy={hover.z} r={pointRadius} /> : null}
            </g>
          ) : null}
          {selectedPoint && tool === "select" ? (
            <g className="sketch-curve-handles">
              {selectedPoint.handleIn ? <><line x1={selectedPoint.x} y1={selectedPoint.z} x2={selectedPoint.handleIn.x} y2={selectedPoint.handleIn.z} /><circle data-sketch-entity="handle" cx={selectedPoint.handleIn.x} cy={selectedPoint.handleIn.z} r={controlPointRadius} onPointerDown={(event) => isPanGesture(event) ? beginPan(event) : beginEntityDrag(event, { kind: "move-handle", pointerId: event.pointerId, pointId: selectedPoint.id, handle: "in", current: selectedPoint.handleIn! })} /></> : null}
              {selectedPoint.handleOut ? <><line x1={selectedPoint.x} y1={selectedPoint.z} x2={selectedPoint.handleOut.x} y2={selectedPoint.handleOut.z} /><circle data-sketch-entity="handle" cx={selectedPoint.handleOut.x} cy={selectedPoint.handleOut.z} r={controlPointRadius} onPointerDown={(event) => isPanGesture(event) ? beginPan(event) : beginEntityDrag(event, { kind: "move-handle", pointerId: event.pointerId, pointId: selectedPoint.id, handle: "out", current: selectedPoint.handleOut! })} /></> : null}
            </g>
          ) : null}
          <g className="sketch-points">
            {displayProfile.points.map((point) => (
              <circle
                data-sketch-entity="point"
                className={`${isPointSelected(point.id) ? "selected" : ""} ${activePointId === point.id ? "active" : ""} ${fixedPointIds.has(point.id) ? "fixed" : ""} ${point.projectionId ? "projected" : ""}`}
                key={point.id}
                cx={point.x}
                cy={point.z}
                r={pointRadius}
                pointerEvents={point.projectionId || tool === "trim" || tool === "extend" ? "none" : undefined}
                onPointerDown={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  if (isPanGesture(event)) {
                    beginPan(event);
                  } else if (tool === "erase" || tool === "refine") {
                    onDeletePoint(point.id);
                  } else if (event.button === 0 && tool === "repair") {
                    onSelectMany([point.id], [], [], []);
                  } else if (event.button === 0 && tool === "select") {
                    onPointPress(point.id);
                    if (!fixedPointIds.has(point.id)) beginEntityDrag(event, { kind: "move-point", pointerId: event.pointerId, pointId: point.id, current: { x: point.x, z: point.z } });
                  } else if (event.button === 0) {
                    onPointPress(point.id);
                  }
                }}
              />
            ))}
          </g>
          {repair ? <g className="sketch-repair-markers" pointerEvents="none" aria-hidden="true">
            {repair.gaps.map((gap) => <line key={`${gap.start.id}:${gap.end.id}`} x1={gap.start.x} y1={gap.start.z} x2={gap.end.x} y2={gap.end.z} />)}
            {repair.endpoints.map((point) => <circle key={point.id} cx={point.x} cy={point.z} r={pointRadius + 4 * screenUnit} />)}
          </g> : null}
          {tool === "dimension" ? (
            <g className="sketch-dimension-anchors">
              {dimensionAnchorCandidates.map((candidate) => {
                const active = pendingDimensionAnchor?.id === candidate.id;
                return (
                  <g
                    key={candidate.id}
                    className={`${candidate.kind} ${active ? "active" : ""}`}
                    transform={`translate(${candidate.x} ${candidate.z})`}
                    onPointerDown={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      if (isPanGesture(event)) beginPan(event);
                      else if (event.button === 0) chooseDimensionAnchor(candidate);
                    }}
                  >
                    <circle className="hit" r={9 * screenUnit} />
                    {candidate.kind === "midpoint" ? <rect x={-4 * screenUnit} y={-4 * screenUnit} width={8 * screenUnit} height={8 * screenUnit} transform="rotate(45)" /> : <circle r={4.5 * screenUnit} />}
                    {candidate.kind === "intersection" ? <><line x1={-6 * screenUnit} y1={0} x2={6 * screenUnit} y2={0} /><line x1={0} y1={-6 * screenUnit} x2={0} y2={6 * screenUnit} /></> : null}
                  </g>
                );
              })}
            </g>
          ) : null}
          {selectedImage && selectedImageBounds && tool === "select" ? (
            <g className="sketch-image-selection">
              <rect
                className="sketch-image-selection-box"
                x={selectedImageBounds.minX}
                y={selectedImageBounds.minZ}
                width={selectedImage.width}
                height={selectedImage.depth}
                pointerEvents="none"
              />
              <g className="sketch-image-dimension width" pointerEvents="none" transform={`translate(${selectedImage.x} ${selectedImageBounds.minZ - labelOffset})`}>
                {(() => {
                  const label = formatDimension(selectedImage.width, workspace.accuracy);
                  const pill = dimensionPillSize(label, screenUnit, 18);
                  return (
                    <>
                      <rect x={-pill.width / 2} y={-pill.height / 2} width={pill.width} height={pill.height} rx={pill.radius} />
                      <text y={5 * screenUnit} fontSize={13 * screenUnit}>{label}</text>
                    </>
                  );
                })()}
              </g>
              <g className="sketch-image-dimension depth" pointerEvents="none" transform={`translate(${selectedImageBounds.maxX + 34 * screenUnit} ${selectedImage.z})`}>
                {(() => {
                  const label = formatDimension(selectedImage.depth, workspace.accuracy);
                  const pill = dimensionPillSize(label, screenUnit, 18);
                  return (
                    <>
                      <rect x={-pill.width / 2} y={-pill.height / 2} width={pill.width} height={pill.height} rx={pill.radius} />
                      <text y={5 * screenUnit} fontSize={13 * screenUnit}>{label}</text>
                    </>
                  );
                })()}
              </g>
              {imageResizeHandles.map((handle) => (
                <rect
                  key={handle.id}
                  data-sketch-entity="image-handle"
                  className={`sketch-image-resize-handle handle-${handle.id}`}
                  x={handle.x - handleSize / 2}
                  y={handle.z - handleSize / 2}
                  width={handleSize}
                  height={handleSize}
                  rx={handleRadius}
                  onPointerDown={(event) => {
                    if (isPanGesture(event)) {
                      beginPan(event);
                      return;
                    }
                    if (event.button !== 0) return;
                    const point = pointFromEvent(event, false);
                    if (!point) return;
                    beginEntityDrag(event, {
                      kind: "resize-image",
                      pointerId: event.pointerId,
                      imageId: selectedImage.id,
                      handle: handle.id,
                      current: point,
                      start: { ...selectedImage },
                    });
                  }}
                />
              ))}
            </g>
          ) : null}
          {hover && (["line", "bezier", "smooth", "measure"] as SketchTool[]).includes(tool) ? <circle className="sketch-cursor-point" cx={hover.x} cy={hover.z} r={hoverPointRadius} pointerEvents="none" /> : null}
          {dimensionEdit && <foreignObject x={dimensionEdit.position.x - 90 * screenUnit} y={dimensionEdit.position.z - 16 * screenUnit} width={180 * screenUnit} height={70 * screenUnit}>
            <form className="sketch-inline-dimension" style={{ width: 180, transform: `scale(${screenUnit})`, transformOrigin: "top left" }}
              onPointerDown={(event) => event.stopPropagation()} onDoubleClick={(event) => event.stopPropagation()}
              onSubmit={(event) => { event.preventDefault(); commitDimensionEdit(); }}
              onKeyDown={(event) => { event.stopPropagation(); if (event.key === "Escape") { event.preventDefault(); setDimensionEdit(null); } }}>
              <input aria-label={`Sketch dimension ${dimensionEdit.target.kind}`} aria-invalid={!!dimensionEdit.error} autoFocus inputMode="decimal" value={dimensionEdit.draft}
                onFocus={(event) => event.currentTarget.select()}
                onChange={(event) => setDimensionEdit({ ...dimensionEdit, draft: event.currentTarget.value, error: undefined })} />
              <button type="submit" aria-label="Apply sketch dimension">✓</button>
              {dimensionEdit.error ? <small role="alert">{dimensionEdit.error}</small> : <small>{dimensionEdit.target.kind === "diameter" ? "Ø Diameter · " : ""}Enter to apply · Esc to cancel</small>}
            </form>
          </foreignObject>}
        </svg>
      </section>
      {tool === "arc-three-point" ? <div className="sketch-arc-help" role="status">
        {arcError || ["Arc: choose the start point", "Arc: choose the end point", "Arc: choose the height / bulge point"][arcPoints.length]}
        {arcPoints.length > 0 ? <button type="button" onClick={() => { setArcPoints([]); setArcError(""); }}>Cancel arc</button> : null}
      </div> : null}
      {textDraft ? (() => {
        const pos = svgToScreen(textDraft.position.x, textDraft.position.z);
        return (
          <div
            className="sketch-text-input-overlay"
            style={{ position: "absolute", left: pos.left, top: pos.top, transform: "translate(-50%, -50%)", zIndex: 10 }}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <input
              ref={textInputRef}
              type="text"
              className="sketch-text-input"
              value={textDraftValue}
              onChange={(e) => setTextDraftValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  const trimmed = textDraftValue.trim();
                  if (trimmed) onTextSubmit(trimmed);
                  else onTextCancel();
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  onTextCancel();
                }
                e.stopPropagation();
              }}
              onBlur={() => {
                const trimmed = textDraftValue.trim();
                if (trimmed) onTextSubmit(trimmed);
                else onTextCancel();
              }}
              placeholder="Type text..."
            />
          </div>
        );
      })() : null}
      {selectedImage && tool === "select" ? (
        <SketchImageInspector
          image={selectedImage}
          accuracy={workspace.accuracy}
          onClose={() => onSelectMany([], [], [], [])}
          onUpdate={(patch, message) => onUpdateImage(selectedImage.id, patch, message)}
          onDelete={() => onDeleteImage(selectedImage.id)}
        />
      ) : null}
      {selectedSegment && !dimensionEdit && (tool === "select" || tool === "dimension" && !referenceMode && !circles.has(selectedSegment.id)) ? (
        <SketchSegmentInspector
          key={selectedSegment.id}
          segment={selectedSegment}
          workspace={workspace}
          length={segmentDimension(selectedSegment, pointById)?.length ?? 0}
          accuracy={workspace.accuracy}
          horizontal={horizontalSegmentIds.has(selectedSegment.id)}
          vertical={verticalSegmentIds.has(selectedSegment.id)}
          dimensionValue={dimensionBySegmentId.get(selectedSegment.id)?.value ?? null}
          dimensionOnly={tool === "dimension"}
          onClose={() => onSelectMany([], [], [], [])}
          onToggleConstraint={(kind) => onToggleSegmentConstraint(selectedSegment.id, kind)}
          onSetLength={(value) => onSetSegmentLength(selectedSegment.id, value)}
        />
      ) : null}
      {selectedPoint && tool === "select" ? (
        <div className="sketch-point-actions" aria-label="Point actions">
          <button type="button" title="Make corner" onClick={() => onSetPointMode(selectedPoint.id, "corner")}><CornerDownRight /><span>Corner</span></button>
          <button type="button" title="Make smooth" onClick={() => onSetPointMode(selectedPoint.id, "smooth")}><Waves /><span>Smooth</span></button>
          <button type="button" title="Split handles" onClick={() => onSetPointMode(selectedPoint.id, "split")}><Split /><span>Split</span></button>
          <label>Corner mm<input type="number" aria-label="Sketch corner amount" value={cornerAmount} min="0.01" step="0.1" onChange={(event) => setCornerAmount(Number(event.currentTarget.value))} /></label>
          <button type="button" onClick={() => onCorner(selectedPoint.id, "fillet", cornerAmount)}>Fillet corner</button><button type="button" onClick={() => onCorner(selectedPoint.id, "chamfer", cornerAmount)}>Chamfer corner</button>
          <button className={fixedPointIds.has(selectedPoint.id) ? "active" : ""} type="button" title={fixedPointIds.has(selectedPoint.id) ? "Release point" : "Fix point"} aria-pressed={fixedPointIds.has(selectedPoint.id)} onClick={() => onTogglePointFixed(selectedPoint.id)}>
            {fixedPointIds.has(selectedPoint.id) ? <LockKeyhole /> : <LockKeyholeOpen />}
            <span>{fixedPointIds.has(selectedPoint.id) ? "Fixed" : "Fix"}</span>
          </button>
        </div>
      ) : null}
      <div className="grid-settings sketch-grid-settings">
        <SnapGridControl snap={snap} snapOpen={snapOpen} units={workspace.units} onSnapChange={setSnap} onSnapOpenChange={setSnapOpen} />
        <div className="sketch-snap-mode-buttons" role="group" aria-label="Sketch magnetic snapping">
          <button type="button" className={snapToGridLines ? "active" : ""} aria-pressed={snapToGridLines} onClick={() => setSnapToGridLines((enabled) => !enabled)}>Grid lines</button>
          <button type="button" className={snapToGeometry ? "active" : ""} aria-pressed={snapToGeometry} onClick={() => setSnapToGeometry((enabled) => !enabled)}>Geometry</button>
        </div>
      </div>
    </main>
  );
}

function SketchSegmentInspector({
  workspace,
  segment,
  length,
  accuracy,
  horizontal,
  vertical,
  dimensionValue,
  dimensionOnly,
  onClose,
  onToggleConstraint,
  onSetLength,
}: {
  segment: SketchSegment;
  workspace: WorkplaneWorkspaceSettings;
  length: number;
  accuracy: 1 | 2 | 3;
  horizontal: boolean;
  vertical: boolean;
  dimensionValue: number | null;
  dimensionOnly: boolean;
  onClose: () => void;
  onToggleConstraint: (kind: "horizontal" | "vertical") => void;
  onSetLength: (value: number | null) => void;
}) {
  const editable = !segment.kind || segment.kind === "line";
  const formatDimension = (value: number, _accuracy: number) => formatLengthForWorkspace(value, workspace);
  const [draft, setDraft] = useState(formatDimension(dimensionValue ?? length, accuracy));
  useEffect(() => setDraft(formatDimension(dimensionValue ?? length, accuracy)), [accuracy, dimensionValue, length, workspace.units, workspace.scale, workspace.inchDisplay]);
  const commitLength = () => {
    const value = draft === formatDimension(dimensionValue ?? length, accuracy) ? dimensionValue ?? length : displayToMillimeters(parseMeasurementInput(draft), workspace);
    if (Number.isFinite(value) && value > 0) onSetLength(value);
    else setDraft(formatDimension(dimensionValue ?? length, accuracy));
  };

  return (
    <aside className="shape-inspector sketch-constraint-inspector" aria-label="Segment constraints" onPointerDown={(event) => event.stopPropagation()}>
      <div className="shape-inspector-header">
        <button className="inspector-header-icon" type="button" aria-label="Close segment constraints" onClick={onClose}>
          <ChevronUp size={26} strokeWidth={2.8} />
        </button>
        <strong>{dimensionOnly ? "Dimension" : "Segment"}</strong>
      </div>
      <div className="property-card">
        <div className="property-card-header static"><span>Driving dimension</span></div>
        <div className="property-list">
          <label className="sketch-constraint-length-field">
            <span>Length</span>
            <div>
              <input
                type="text"
                inputMode="decimal"
                value={draft}
                autoFocus={dimensionOnly}
                disabled={!editable}
                onChange={(event) => setDraft(event.currentTarget.value)}
                onKeyDown={(event) => { if (event.key === "Enter") commitLength(); }}
              />
              <span>mm</span>
            </div>
          </label>
          <button className="sketch-set-dimension" type="button" disabled={!editable} onClick={commitLength}>{dimensionValue === null ? "Set driving length" : "Update driving length"}</button>
          {dimensionValue !== null ? <button className="sketch-remove-dimension" type="button" onClick={() => onSetLength(null)}>Remove driving length</button> : null}
        </div>
      </div>
      {!dimensionOnly ? <div className="property-card">
        <div className="property-card-header static"><span>Geometric constraints</span></div>
        <div className="sketch-constraint-buttons">
          <button className={horizontal ? "active" : ""} type="button" disabled={!editable} aria-pressed={horizontal} onClick={() => onToggleConstraint("horizontal")}>H <span>Horizontal</span></button>
          <button className={vertical ? "active" : ""} type="button" disabled={!editable} aria-pressed={vertical} onClick={() => onToggleConstraint("vertical")}>V <span>Vertical</span></button>
        </div>
      </div> : null}
    </aside>
  );
}

function SketchImageInspector({
  image,
  accuracy,
  onClose,
  onUpdate,
  onDelete,
}: {
  image: SketchImage;
  accuracy: 1 | 2 | 3;
  onClose: () => void;
  onUpdate: (patch: Partial<SketchImage>, message?: string) => void;
  onDelete: () => void;
}) {
  const aspect = image.width / Math.max(0.5, image.depth);
  const updateWidth = (width: number) => onUpdate({
    width,
    ...(image.lockAspect !== false ? { depth: Math.max(0.5, width / aspect) } : {}),
  }, "Sketch image width updated");
  const updateDepth = (depth: number) => onUpdate({
    depth,
    ...(image.lockAspect !== false ? { width: Math.max(0.5, depth * aspect) } : {}),
  }, "Sketch image height updated");

  return (
    <aside className="shape-inspector sketch-image-inspector" aria-label={`${image.name} image settings`} onPointerDown={(event) => event.stopPropagation()}>
      <div className="shape-inspector-header">
        <button className="inspector-header-icon" type="button" aria-label="Close image settings" onClick={onClose}>
          <ChevronUp size={26} strokeWidth={2.8} />
        </button>
        <strong>{image.name}</strong>
        <div className="inspector-header-actions">
          <button
            className={image.locked ? "inspector-header-icon active" : "inspector-header-icon"}
            type="button"
            aria-label={image.locked ? "Unlock sketch image" : "Lock sketch image"}
            title={`${image.locked ? "Unlock" : "Lock"} image (L)`}
            onClick={() => onUpdate({ locked: !image.locked }, image.locked ? "Sketch image unlocked" : "Sketch image locked")}
          >
            {image.locked ? <LockKeyhole size={25} strokeWidth={2.2} /> : <LockKeyholeOpen size={25} strokeWidth={2.2} />}
          </button>
          <button className="inspector-header-icon danger" type="button" aria-label="Delete sketch image" title={image.locked ? "Unlock image before deleting" : "Delete image"} onClick={onDelete} disabled={image.locked}>
            <Trash2 size={25} strokeWidth={2.2} />
          </button>
        </div>
      </div>
      <div className="sketch-image-preview-card">
        <img src={image.dataUrl} alt="" />
        <span>{image.pixelWidth} × {image.pixelHeight} px</span>
      </div>
      <div className="property-card">
        <div className="property-card-header static"><span>Properties</span></div>
        <div className="property-list">
          <SketchImageRange label="Width" value={image.width} min={0.5} max={200} accuracy={accuracy} disabled={image.locked} onChange={updateWidth} />
          <SketchImageRange label="Height" value={image.depth} min={0.5} max={200} accuracy={accuracy} disabled={image.locked} onChange={updateDepth} />
          <SketchImageRange label="Opacity" value={(image.opacity ?? 0.55) * 100} min={5} max={100} accuracy={1} suffix="%" disabled={image.locked} onChange={(opacity) => onUpdate({ opacity: opacity / 100 }, "Sketch image opacity updated")} />
          <SketchImagePositionField label="Position X" value={image.x} accuracy={accuracy} disabled={image.locked} onChange={(x) => onUpdate({ x }, "Sketch image moved")} />
          <SketchImagePositionField label="Position Y" value={image.z} accuracy={accuracy} disabled={image.locked} onChange={(z) => onUpdate({ z }, "Sketch image moved")} />
          <button className={`sketch-image-aspect-toggle ${image.lockAspect !== false ? "active" : ""}`} type="button" disabled={image.locked} onClick={() => onUpdate({ lockAspect: image.lockAspect === false }, "Image aspect ratio setting updated")}>
            {image.lockAspect !== false ? <Link size={17} /> : <Link2Off size={17} />}
            <span>{image.lockAspect !== false ? "Aspect ratio locked" : "Aspect ratio unlocked"}</span>
          </button>
        </div>
      </div>
    </aside>
  );
}

function SketchImageRange({
  label,
  value,
  min,
  max,
  accuracy,
  suffix = "mm",
  disabled = false,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  accuracy: 1 | 2 | 3;
  suffix?: string;
  disabled?: boolean;
  onChange: (value: number) => void;
}) {
  const safeValue = clamp(Number.isFinite(value) ? value : min, min, max);
  const [draft, setDraft] = useState(formatDimension(safeValue, accuracy));
  useEffect(() => setDraft(formatDimension(safeValue, accuracy)), [accuracy, safeValue]);
  const commit = () => {
    const parsed = parseMeasurementInput(draft);
    onChange(clamp(Number.isFinite(parsed) ? parsed : safeValue, min, max));
  };
  const position = ((safeValue - min) / Math.max(0.001, max - min)) * 100;
  return (
    <label className="range-property sketch-image-range" style={{ "--slider-pos": `${position}%` } as CSSProperties}>
      <span>{label}</span>
      <div className="sketch-image-range-row">
        <input
          className="sketch-image-number-input"
          type="text"
          inputMode="decimal"
          value={draft}
          disabled={disabled}
          onChange={(event) => setDraft(event.currentTarget.value)}
          onBlur={commit}
          onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }}
        />
        <span>{suffix}</span>
      </div>
      <input type="range" min={min} max={max} step={accuracy === 1 ? 0.1 : 0.01} value={safeValue} disabled={disabled} onChange={(event) => onChange(Number(event.currentTarget.value))} />
    </label>
  );
}

function SketchImagePositionField({
  label,
  value,
  accuracy,
  disabled = false,
  onChange,
}: {
  label: string;
  value: number;
  accuracy: 1 | 2 | 3;
  disabled?: boolean;
  onChange: (value: number) => void;
}) {
  const formatted = formatDimension(value, accuracy);
  const [draft, setDraft] = useState(formatted);
  useEffect(() => setDraft(formatted), [formatted]);
  const commit = () => {
    const parsed = parseMeasurementInput(draft);
    const next = Number.isFinite(parsed) ? parsed : value;
    onChange(next);
    setDraft(formatDimension(next, accuracy));
  };

  return (
    <label className="sketch-image-position-field">
      <span>{label}</span>
      <input
        type="text"
        inputMode="decimal"
        value={draft}
        disabled={disabled}
        onChange={(event) => setDraft(event.currentTarget.value)}
        onBlur={commit}
        onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }}
      />
    </label>
  );
}

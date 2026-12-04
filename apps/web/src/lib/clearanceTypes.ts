import { isReferenceShape } from "@/lib/workplaneShapes";
import type { WorkplaneShape } from "@/types/sketchforge";

export const CLEARANCE_SEARCH_MM = 5;
export const CLEARANCE_TOUCH_MM = 0.001;
export const CLEARANCE_MAX_SOURCES = 64;
export const CLEARANCE_MAX_PARTS = 64;
export const CLEARANCE_MAX_TRIANGLES = 250_000;
export const CLEARANCE_PAIR_TRIANGLES = 100_000;
export type ClearanceScope = "selection" | "visible";
export type ClearancePoint = [number, number, number];
export type ClearanceMeshInput = { id: string; name: string; positions?: Float32Array; indices?: Uint32Array; error?: string };
export type ClearancePart = { key: string; id: string; name: string };
export type ClearancePair = {
  a: string; b: string;
  kind: "overlap" | "touching" | "gap" | "unchecked";
  gapMm?: number; volumeMm3?: number;
  pointA?: ClearancePoint; pointB?: ClearancePoint;
  reason?: string;
};
export type ClearanceResult = {
  parts: ClearancePart[]; pairs: ClearancePair[]; clearCount: number;
  skipped: { id: string; name: string; reason: string }[];
};
export type ClearanceRequest = { meshes: ClearanceMeshInput[]; splitParts: boolean; assetBase: string };

export function clearanceSources(shapes: WorkplaneShape[], selectedIds: string[], scope: ClearanceScope) {
  return shapes.filter((shape) => !shape.hidden && !shape.hole && !shape.imagePlate && !isReferenceShape(shape) && (scope === "visible" || selectedIds.includes(shape.id)));
}

export function validClearanceThreshold(value: number) {
  return Number.isFinite(value) && value >= 0.01 && value <= CLEARANCE_SEARCH_MM;
}

export function clearancePairStatus(pair: ClearancePair, threshold: number) {
  return pair.kind === "gap" ? (pair.gapMm! < threshold ? "Too tight" : "Enough gap") :
    pair.kind === "overlap" ? "Overlap" : pair.kind === "touching" ? "Touching" : "Unchecked";
}

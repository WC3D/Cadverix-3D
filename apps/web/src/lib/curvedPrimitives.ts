// Quadratic sections adapted from henmedia/layerling curvedCone.ts and
// cadProfileExtrusion.ts (AGPL-3.0), 17ccd2a17917487f3b33bf12b671efafa94e495a.
import * as THREE from "three";
import type { WorkplaneShape } from "@/types/sketchforge";

export function curvedPrimitiveSection(shape: Pick<WorkplaneShape, "kind" | "width" | "height" | "curvedConeTop" | "curvedConeBend">) {
  const base = shape.width / 2, height = shape.height;
  if (shape.kind === "paraboloid") return { base, top: 0, height, control: { x: base / 2, y: height } };
  const top = base * Math.min(1, Math.max(0, shape.curvedConeTop ?? 0.25));
  const bend = Math.min(1, Math.max(-1, shape.curvedConeBend ?? -0.8)), share = Math.abs(bend);
  const middle = { x: (base + top) / 2, y: height / 2 }, corner = bend < 0 ? { x: top, y: 0 } : { x: base, y: height };
  return { base, top, height, control: { x: middle.x + (corner.x - middle.x) * share, y: middle.y + (corner.y - middle.y) * share } };
}
export function curvedPrimitiveProfile(shape: Parameters<typeof curvedPrimitiveSection>[0]) {
  const s = curvedPrimitiveSection(shape), path = new THREE.Shape();
  path.moveTo(0, 0); path.lineTo(s.base, 0);
  path.quadraticCurveTo(s.control.x, s.control.y, s.top, s.height);
  if (s.top > 0) path.lineTo(0, s.height);
  path.closePath(); return path;
}
export function createCurvedPrimitiveGeometry(shape: WorkplaneShape) {
  const points = curvedPrimitiveProfile(shape).getPoints(48);
  if (points[0].distanceTo(points[points.length - 1]) < 1e-9) points.pop();
  const sides = shape.kind === "paraboloid" ? 2 * Math.round(shape.steps ?? 32) : Math.round(shape.sides ?? 96);
  const geometry = new THREE.LatheGeometry(points, Math.max(8, Math.min(512, sides)));
  geometry.scale(1, 1, shape.depth / shape.width);
  return geometry;
}

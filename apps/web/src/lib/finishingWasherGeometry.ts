// Section adapted from Layerling finishingWasherGeometry.ts (AGPL-3.0), 17ccd2a1.
import * as THREE from "three";
import { toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { normalizeScrewHoleAngle } from "@/lib/screwHoleGeometry";

type Options = { width: number; depth: number; height: number; screwHoleShaft?: number; screwHoleHeadDepth?: number; screwHoleAngle?: number };
export function finishingWasherMeasures(s: Options) {
  const height = Math.max(0.05, s.height), outer = Math.max(0.05, s.width / 2);
  const shaft = Math.min(outer - Math.min(0.2, outer / 4), Math.max(Math.min(0.1, outer / 4), (s.screwHoleShaft ?? 4.5) / 2));
  const slope = Math.tan(normalizeScrewHoleAngle(s.screwHoleAngle) * Math.PI / 360);
  const deepest = Math.min(height - Math.min(0.2, height / 4), (outer - Math.min(0.2, (outer - shaft) / 2) - shaft) / slope);
  const seatDepth = Math.max(0, Math.min(deepest, s.screwHoleHeadDepth ?? 2.45));
  return { height, outer, shaft, seatDepth, seat: shaft + seatDepth * slope, rim: (height - seatDepth) / 4 };
}
export function finishingWasherPath(s: Options) {
  const m = finishingWasherMeasures(s), path = new THREE.Shape();
  path.moveTo(m.shaft, 0); path.lineTo(m.outer, 0); path.lineTo(m.outer, m.rim);
  path.absellipse(m.seat, m.rim, m.outer - m.seat, m.height - m.rim, 0, Math.PI / 2, false, 0);
  if (m.seatDepth > 1e-8) path.lineTo(m.shaft, m.height - m.seatDepth);
  path.closePath(); return path;
}
export function createFinishingWasherGeometry(s: Options) {
  const mesh = new THREE.LatheGeometry(finishingWasherPath(s).getPoints(32), 96);
  mesh.scale(1, 1, s.depth / s.width);
  const result = toCreasedNormals(mesh, Math.PI / 6); if (result !== mesh) mesh.dispose();
  result.computeBoundingBox(); return result;
}

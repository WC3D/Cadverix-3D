import * as THREE from "three";
import { toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { WorkplaneShape } from "@/types/sketchforge";
// shortcut: two-section solid lofts and a fixed vase belly; extend when the richer profile editor is ported.

export function loftProfilePaths(s: WorkplaneShape) {
  const profile = (width: number, depth: number, round: boolean) => {
    const path = new THREE.Shape();
    if (round) {
      for (let i = 0; i < 4; i++) path.absellipse(0, 0, width / 2, depth / 2, (i / 2 + 0.25) * Math.PI, ((i + 1) / 2 + 0.25) * Math.PI, false, 0);
    } else {
      path.moveTo(width / 2, depth / 2); path.lineTo(-width / 2, depth / 2); path.lineTo(-width / 2, -depth / 2); path.lineTo(width / 2, -depth / 2); path.lineTo(width / 2, depth / 2);
    }
    return path;
  };
  return [profile(s.width, s.depth, s.loftBottom === "round"), profile(Math.max(1, Math.min(s.width, s.loftTopWidth ?? 30)), Math.max(1, Math.min(s.depth, s.loftTopDepth ?? 30)), s.loftTop !== "rectangle")];
}
export function vaseProfilePath(s: WorkplaneShape) {
  const r = s.width / 2, h = s.height, neck = r * Math.min(1, Math.max(0.2, s.vaseNeckRatio ?? 0.45));
  const wall = Math.min(Math.max(0.2, s.vaseWall ?? 1.2), Math.min(r, neck) * 0.45);
  const floor = Math.min(Math.max(0.2, s.vaseBase ?? 1.2), h / 4);
  const lower = new THREE.QuadraticBezierCurve(new THREE.Vector2(r * 0.65, 0), new THREE.Vector2(r, h * 0.15), new THREE.Vector2(r, h * 0.4));
  const upper = new THREE.QuadraticBezierCurve(lower.v2.clone(), new THREE.Vector2(r, h * 0.7), new THREE.Vector2(neck, h));
  // Split the lower quadratic at the inner floor, keeping the same radial wall on both curves.
  let low = 0, high = 1;
  for (let i = 0; i < 40; i++) { const mid = (low + high) / 2; if (lower.getPoint(mid).y < floor) low = mid; else high = mid; }
  const t = (low + high) / 2, at = lower.getPoint(t), control = lower.v1.clone().lerp(lower.v2, t);
  const path = new THREE.Shape(); path.moveTo(0, 0); path.lineTo(lower.v0.x, 0);
  path.quadraticCurveTo(lower.v1.x, lower.v1.y, lower.v2.x, lower.v2.y);
  path.quadraticCurveTo(upper.v1.x, upper.v1.y, upper.v2.x, upper.v2.y);
  path.lineTo(neck - wall, h); path.quadraticCurveTo(upper.v1.x - wall, upper.v1.y, upper.v0.x - wall, upper.v0.y);
  path.quadraticCurveTo(control.x - wall, control.y, at.x - wall, at.y);
  path.lineTo(0, floor); path.closePath(); return path;
}
export function createProfileGeneratorGeometry(s: WorkplaneShape) {
  let raw: THREE.BufferGeometry;
  if (s.kind === "vase") {
    raw = new THREE.LatheGeometry(vaseProfilePath(s).getPoints(48), 96); raw.scale(1, 1, s.depth / s.width);
  } else {
    const paths = loftProfilePaths(s), loops = paths.map((path) => path.curves.flatMap((curve) => Array.from({ length: 24 }, (_, i) => curve.getPoint(i / 24))));
    const n = loops[0].length, positions: number[] = [], indices: number[] = [];
    loops.forEach((loop, row) => loop.forEach((p) => positions.push(p.x, row * s.height, -p.y)));
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; indices.push(i, j, j + n, i, j + n, i + n); }
    for (const row of [0, 1]) for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(loops[row], [])) indices.push(...(row ? [a + n, b + n, c + n] : [a, c, b]));
    raw = new THREE.BufferGeometry(); raw.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3)); raw.setIndex(indices);
  }
  const result = toCreasedNormals(raw, Math.PI / 6); if (result !== raw) raw.dispose();
  result.computeBoundingBox(); return result;
}

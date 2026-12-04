import * as THREE from "three";
import { toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";
// shortcut: round meanders with plain ends; add mounting eyes/tabs when their shared CAD profiles are ported.

type Options = { width: number; depth: number; height: number; springTurns?: number; springWire?: number };
export function flatSpringSettings(s: Options) {
  const width = Math.max(4, s.width), depth = Math.max(2, s.depth);
  const maxTurns = Math.min(30, Math.max(1, Math.floor(width * 0.45 / 0.4) - 1));
  const turns = Math.round(Math.min(maxTurns, Math.max(1, s.springTurns ?? 4)));
  const spacing = width / (turns + 1);
  const wire = Math.min(Math.max(0.4, s.springWire ?? 1.2), spacing * 0.45, depth / 4);
  return { width, depth, turns, maxTurns, spacing, wire };
}

/** Offset a rounded serpentine centre line; all boundaries are lines or true circular arcs. */
export function flatSpringPath(s: Options) {
  const m = flatSpringSettings(s), half = m.wire / 2, across = m.depth / 2 - half;
  const points = [new THREE.Vector2(-m.width / 2, 0)];
  for (let i = 0; i <= m.turns; i++) {
    const x = -m.width / 2 + (i + 0.5) * m.spacing, side = i % 2 ? -1 : 1;
    points.push(new THREE.Vector2(x, i > 0 ? -side * across : 0));
    points.push(new THREE.Vector2(x, i === m.turns ? 0 : side * across));
  }
  points.push(new THREE.Vector2(m.width / 2, 0));
  const radius = Math.min(m.spacing / 2, across / 2), path = new THREE.Shape();
  const sides = (offset: number, reverse: boolean) => {
    const list = reverse ? [...points].reverse() : points;
    for (let i = 0; i < list.length; i++) {
      const p = list[i], incoming = p.clone().sub(list[Math.max(0, i - 1)]).normalize(), outgoing = list[Math.min(list.length - 1, i + 1)].clone().sub(p).normalize();
      if (i === 0 || i === list.length - 1) {
        const v = i === 0 ? outgoing : incoming, at = p.clone().add(new THREE.Vector2(-v.y, v.x).multiplyScalar(offset));
        if (i === 0 && !reverse) path.moveTo(at.x, at.y); else path.lineTo(at.x, at.y);
        continue;
      }
      const turn = Math.sign(incoming.cross(outgoing));
      const r = Math.min(radius, p.distanceTo(list[i - 1]) / 2, p.distanceTo(list[i + 1]) / 2);
      const normal = new THREE.Vector2(-incoming.y, incoming.x);
      const center = p.clone().addScaledVector(incoming, -r).addScaledVector(normal, turn * r);
      const start = Math.atan2(-turn * normal.y, -turn * normal.x), bandRadius = r - turn * offset;
      path.absarc(center.x, center.y, bandRadius, start, start + turn * Math.PI / 2, turn < 0);
    }
  };
  sides(half, false); sides(half, true); path.closePath(); return path;
}
export function createFlatSpringGeometry(s: Options) {
  const raw = new THREE.ExtrudeGeometry(flatSpringPath(s), { depth: s.height, bevelEnabled: false, curveSegments: 12 });
  raw.rotateX(-Math.PI / 2);
  const result = toCreasedNormals(raw, Math.PI / 6); if (result !== raw) raw.dispose();
  result.computeBoundingBox(); return result;
}

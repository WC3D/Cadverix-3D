// Symmetric Hirth flank planes and bounded crossed-knurl sampling adapted from
// henmedia/layerling hirthGeometry.ts / knurlGeometry.ts (AGPL-3.0), 17ccd2a1.
import * as THREE from "three";
import type { MechanicalShapeFields } from "@/types/sketchforge";
type Shape = MechanicalShapeFields & { width: number; depth: number; height: number; teeth?: number; toothSize?: number; centerHoleSize?: number };
const bounded = (value: number | undefined, fallback: number, min: number, max: number) => Math.min(max, Math.max(min, Number.isFinite(value) ? value! : fallback));
export function hirthSettings(shape: Shape) {
  const teeth = Math.round(bounded(shape.teeth, 24, 6, 90));
  const toothHeight = bounded(shape.toothSize, Math.PI * Math.min(shape.width, shape.depth) / (2 * teeth), Math.min(0.2, shape.height / 10), Math.min(shape.height * 0.95, Math.min(shape.width, shape.depth) / 2));
  const bore = bounded(shape.centerHoleSize, 10, 0, Math.max(0, Math.min(shape.width, shape.depth) - 2));
  // Layerling #1320: steep-flank run as a share of one tooth, reversed about its crest.
  const angle = shape.hirthSteepFlank && shape.hirthSteepFlank > 0 ? bounded(shape.hirthSteepFlank, 75, 45, 89) : 0;
  const steep = angle ? Math.min(0.5, toothHeight / Math.tan(angle * Math.PI / 180) / (Math.PI * Math.min(shape.width, shape.depth) / teeth)) : 0.5;
  const split = shape.hirthReverse ? 1 - steep : steep;
  return { teeth, toothHeight, bore, split, apex: shape.height - toothHeight / 2 };
}
export function hirthFlanks(shape: Shape) {
  const m = hirthSettings(shape), pitch = 2 * Math.PI / m.teeth, crest = (1 - m.split) / 2;
  return Array.from({ length: m.teeth * 2 }, (_, i) => {
    const tooth = Math.floor(i / 2), down = i % 2 === 0;
    return { from: (tooth + crest + (down ? 0 : m.split)) * pitch, to: (tooth + crest + (down ? m.split : 1)) * pitch, sign: down ? 1 : -1 };
  });
}
export function createHirthGeometry(shape: Shape) {
  const m = hirthSettings(shape), n = m.teeth * 8, positions: number[] = [], indices: number[] = [];
  const point = (x: number, y: number, z: number) => { const index = positions.length / 3; positions.push(x, y, z); return index; };
  const outer: number[] = [], base: number[] = [], inner: number[] = [], foot: number[] = [];
  const flanks = hirthFlanks(shape);
  for (let i = 0; i < n; i++) {
    const { from, to, sign } = flanks[Math.floor(i / 4)], angle = from + (to - from) * (i % 4) / 4;
    const det = Math.cos(from) * Math.sin(to) - Math.sin(from) * Math.cos(to);
    const a = sign * (Math.sin(to) + Math.sin(from)) / det, b = -sign * (Math.cos(from) + Math.cos(to)) / det;
    const x = Math.cos(angle) * shape.width / 2, z = Math.sin(angle) * shape.depth / 2;
    const y = (x: number, z: number) => m.apex + m.toothHeight / 2 * (a * x * 2 / shape.width + b * z * 2 / shape.depth);
    outer.push(point(x, y(x, z), z)); base.push(point(x, 0, z));
    if (m.bore) {
      const scale = m.bore / (2 * Math.hypot(x, z));
      inner.push(point(x * scale, y(x * scale, z * scale), z * scale)); foot.push(point(x * scale, 0, z * scale));
    }
  }
  const topCentre = point(0, m.apex, 0), bottomCentre = point(0, 0, 0);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    indices.push(base[i], outer[i], outer[j], base[i], outer[j], base[j]);
    if (m.bore) indices.push(inner[i], outer[j], outer[i], inner[i], inner[j], outer[j], foot[i], base[i], base[j], foot[i], base[j], foot[j], foot[i], foot[j], inner[j], foot[i], inner[j], inner[i]);
    else indices.push(topCentre, outer[j], outer[i], bottomCentre, base[i], base[j]);
  }
  const geometry = new THREE.BufferGeometry(); geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3)); geometry.setIndex(indices);
  const flat = geometry.toNonIndexed(); geometry.dispose(); flat.computeVertexNormals(); return flat;
}
export function knurlSettings(shape: Shape) {
  const radius = shape.width / 2, height = shape.height, diamond = shape.knurlPattern === "diamond";
  const angle = bounded(shape.knurlAngle, 30, 10, 60), twist = diamond ? height * Math.tan(angle * Math.PI / 180) / radius : 0;
  const columnBudget = Math.sqrt(60_000 * 2 * Math.PI / Math.max(twist, 1e-6));
  const count = Math.round(bounded(shape.knurlCount, 30, 6, Math.max(6, Math.min(120, Math.floor(Math.PI * shape.width / 0.8), Math.floor(columnBudget / 2) - 1))));
  const depth = bounded(shape.knurlDepth, 0.6, Math.min(0.1, radius / 10), radius / 3);
  const chamfer = bounded(shape.knurlChamfer, 0.5, 0, Math.max(0, Math.min(radius / 2, height / 2 - 0.001)));
  return { radius, height, diamond, angle, twist, count, depth, chamfer, columns: count * 2 * Math.max(1, Math.min(4, Math.floor(columnBudget / (count * 2)))) };
}
export function createKnurlGeometry(shape: Shape) {
  const m = knurlSettings(shape), positions: number[] = [], indices: number[] = [], step = 2 * Math.PI / m.columns;
  const rows = m.diamond ? Math.max(1, Math.round(m.twist / step)) : 1;
  const levels = m.diamond ? Array.from({ length: rows + 1 }, (_, row) => ({ y: row * m.height / rows, turn: row * step }))
    : [...new Set([0, m.chamfer, m.height - m.chamfer, m.height])].map((y) => ({ y, turn: 0 }));
  const radiusAt = (angle: number) => {
    const pitch = 2 * Math.PI / m.count, local = ((angle % pitch) + pitch) % pitch, phi = Math.min(local, pitch - local);
    const dx = Math.cos(pitch / 2) * (m.radius - m.depth) - m.radius, dz = Math.sin(pitch / 2) * (m.radius - m.depth);
    return m.radius * dz / (Math.cos(phi) * dz - Math.sin(phi) * dx);
  };
  levels.forEach(({ y, turn }) => {
    for (let i = 0; i < m.columns; i++) {
      const angle = i * step, r = Math.min(radiusAt(angle - turn), radiusAt(angle + turn), m.radius - m.chamfer + Math.min(y, m.height - y));
      positions.push(Math.cos(angle) * r, y, Math.sin(angle) * r * shape.depth / shape.width);
    }
  });
  for (let row = 0; row < levels.length - 1; row++) for (let i = 0; i < m.columns; i++) {
    const a = row * m.columns + i, b = row * m.columns + (i + 1) % m.columns, turn = (levels[row].turn + levels[row + 1].turn) / 2, angle = (i + 0.5) * step;
    if (radiusAt(angle - turn) <= radiusAt(angle + turn)) indices.push(a, a + m.columns, b + m.columns, a, b + m.columns, b);
    else indices.push(a, a + m.columns, b, b, a + m.columns, b + m.columns);
  }
  const bottom = positions.length / 3; positions.push(0, 0, 0, 0, m.height, 0);
  const topStart = (levels.length - 1) * m.columns;
  for (let i = 0; i < m.columns; i++) { const j = (i + 1) % m.columns; indices.push(bottom, i, j, bottom + 1, topStart + j, topStart + i); }
  const geometry = new THREE.BufferGeometry(); geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3)); geometry.setIndex(indices);
  const flat = geometry.toNonIndexed(); geometry.dispose(); flat.computeVertexNormals(); return flat;
}

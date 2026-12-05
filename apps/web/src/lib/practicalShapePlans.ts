// Core Gridfinity steps and pin-hinge measures adapted from henmedia/layerling
// gridfinityGeometry.ts / hingeGeometry.ts (AGPL-3.0), 17ccd2a1.
import * as THREE from "three";
import type { WorkplaneShape } from "@/types/sketchforge";
import { gridfinitySettings, hingeSettings } from "@/lib/practicalShapeSettings";
import { printedLabelPlan } from "@/lib/printedLabelPlans";
import { mountingShapePlan } from "@/lib/mountingGenerators";

export type ProfilePiece = { kind: "profile"; width: number; depth: number; radius: number; x: number; z: number; levels: [number, number][] };
export type RoundPiece = { kind: "round"; radius: number; length: number; bore?: number; axis: "x" | "y"; center: [number, number, number] };
export type PlanarPiece = { kind: "planar"; axis?: "x"; path: THREE.Shape; scale: number; height: number; at: [number, number, number] };
export type PracticalPiece = ProfilePiece | RoundPiece | PlanarPiece;
export type PracticalBody = { add: PracticalPiece[]; cut: PracticalPiece[]; after?: PracticalPiece[] };

export function roundedRectanglePath(width: number, depth: number, radius: number) {
  const path = new THREE.Shape(), r = Math.max(0, Math.min(radius, width / 2, depth / 2));
  if (r < 1e-8) return new THREE.Shape([new THREE.Vector2(-width / 2, -depth / 2), new THREE.Vector2(width / 2, -depth / 2), new THREE.Vector2(width / 2, depth / 2), new THREE.Vector2(-width / 2, depth / 2), new THREE.Vector2(-width / 2, -depth / 2)]);
  path.moveTo(width / 2, depth / 2 - r);
  path.absarc(width / 2 - r, depth / 2 - r, r, 0, Math.PI / 2, false);
  path.absarc(-width / 2 + r, depth / 2 - r, r, Math.PI / 2, Math.PI, false);
  path.absarc(-width / 2 + r, -depth / 2 + r, r, Math.PI, 3 * Math.PI / 2, false);
  path.absarc(width / 2 - r, -depth / 2 + r, r, 3 * Math.PI / 2, 2 * Math.PI, false);
  path.closePath(); return path;
}
export function piecePath(p: ProfilePiece, inset: number) {
  return roundedRectanglePath(p.width - 2 * inset, p.depth - 2 * inset, p.radius - inset);
}
const profile = (width: number, depth: number, radius: number, levels: [number, number][], x = 0, z = 0): ProfilePiece => ({ kind: "profile", width, depth, radius, levels, x, z });

export function practicalShapePlan(shape: WorkplaneShape): PracticalBody[] {
  if (shape.kind === "skadis" || shape.kind === "latch") return mountingShapePlan(shape);
  if (shape.kind === "tag" || shape.kind === "qrCode") return printedLabelPlan(shape);
  if (shape.kind === "ruler") {
    const length = Math.round(Math.min(200, Math.max(10, shape.width))), depth = Math.max(8, shape.depth), height = Math.max(1, shape.height);
    const body: PracticalBody = { add: [profile(length, depth, 0, [[0, 0], [0, height]])], cut: [] };
    for (let mm = 1; mm < length; mm++) {
      const tick = mm % 10 === 0 ? depth * 0.4 : mm % 5 === 0 ? depth * 0.28 : depth * 0.16;
      body.cut.push(profile(0.3, tick, 0, [[0, height - 0.4], [0, height + 0.1]], -length / 2 + mm, -depth / 2 + tick / 2));
    }
    // Seven-segment numerals remain geometry, not textures; the left end is zero.
    const digits = ["abcedf", "bc", "abged", "abgcd", "fgbc", "afgcd", "afgecd", "abc", "abcdefg", "abfgcd"];
    const segments: Record<string, [number, number, number, number]> = { a: [0, 2, 1.6, 0.3], g: [0, 0, 1.6, 0.3], d: [0, -2, 1.6, 0.3], f: [-0.8, 1, 0.3, 1.7], b: [0.8, 1, 0.3, 1.7], e: [-0.8, -1, 0.3, 1.7], c: [0.8, -1, 0.3, 1.7] };
    for (let mm = 10; mm < length; mm += 10) {
      const label = String(mm);
      [...label].forEach((digit, index) => {
        for (const segment of digits[Number(digit)]) {
          const [dx, dz, w, d] = segments[segment];
          body.cut.push(profile(w, d, 0, [[0, height - 0.4], [0, height + 0.1]], -length / 2 + mm + (index - (label.length - 1) / 2) * 2.4 + dx, depth / 2 - 3 - dz));
        }
      });
    }
    return [body];
  }
  if (shape.kind === "gridfinity") {
    const m = gridfinitySettings(shape), top = m.y * 7;
    const body: PracticalBody = { add: [profile(m.width, m.depth, m.plate ? 4 : 3.75, [[0, m.plate ? 0 : 4.75], [0, m.height]])], cut: [] };
    for (let i = 0; i < m.x; i++) for (let j = 0; j < m.z; j++) {
      const x = (i - (m.x - 1) / 2) * 42, z = (j - (m.z - 1) / 2) * 42;
      if (m.plate) body.cut.push(profile(42, 42, 4, [[2.85, -0.1], [2.85, 0.35], [2.15, 1.05], [2.15, 2.85], [0, 5], [0, 5.1]], x, z));
      else {
        // The extra 0.01 mm at the top lies inside the body and joins the foot robustly.
        body.add.push(profile(41.5, 41.5, 3.75, [[2.95, 0], [2.15, 0.8], [2.15, 2.6], [0, 4.75], [0, 4.76]], x, z));
        if (m.magnets) for (const dx of [-13, 13]) for (const dz of [-13, 13]) body.cut.push({ kind: "round", radius: 3.25, length: 2.5, axis: "y", center: [x + dx, 1.15, z + dz] });
      }
    }
    if (!m.plate) body.cut.push(profile(m.width, m.depth, 3.75, m.lip
      ? [[m.wall, 5.95], [m.wall, top - (2.6 - m.wall)], [2.6, top], [1.9, top + 0.7], [1.9, top + 2.5], [0, top + 4.4], [0, top + 4.5]]
      : [[m.wall, 5.95], [m.wall, top + 0.1]]));
    if (!m.plate) {
      body.after = [];
      for (let i = 1; i < m.compartmentsX; i++) body.after.push(profile(m.wall, m.depth - 2 * m.wall + 0.02, 0, [[0, 5.94], [0, top - 0.85]], (i / m.compartmentsX - 0.5) * (m.width - 2 * m.wall)));
      for (let j = 1; j < m.compartmentsZ; j++) body.after.push(profile(m.width - 2 * m.wall + 0.02, m.wall, 0, [[0, 5.94], [0, top - 0.85]], 0, (j / m.compartmentsZ - 0.5) * (m.depth - 2 * m.wall)));
    }
    return [body];
  }
  if (shape.kind === "hinge") {
    const m = hingeSettings(shape), bodies: PracticalBody[] = [{ add: [], cut: [] }, { add: [], cut: [] }];
    for (const side of [0, 1]) {
      const sign = side === 0 ? -1 : 1, wing = m.depth / 2 - m.reach;
      bodies[side].add.push(profile(m.width, wing, 0, [[0, 0], [0, m.leaf]], 0, sign * (m.reach + wing / 2)));
      for (let i = 1; i <= m.holes; i++) bodies[side].cut.push({ kind: "round", radius: m.screw / 2, length: m.leaf + 0.2, axis: "y", center: [(i / (m.holes + 1) - 0.5) * m.width, m.leaf / 2, sign * (m.reach + wing / 2)] });
    }
    for (let i = 0; i < m.knuckles; i++) {
      const side = i % 2, sign = side === 0 ? -1 : 1, x = -m.width / 2 + m.length / 2 + i * (m.length + m.clearance);
      bodies[side].add.push({ kind: "round", radius: m.radius, length: m.length, bore: side ? m.pin / 2 + m.clearance : undefined, axis: "x", center: [x, m.radius, 0] });
      bodies[side].add.push(profile(m.length, m.reach + 0.01, 0, [[0, 0], [0, m.leaf]], x, sign * (m.reach + 0.01) / 2));
    }
    bodies[0].add.push({ kind: "round", radius: m.pin / 2, length: m.width, axis: "x", center: [0, m.radius, 0] });
    return bodies;
  }
  throw new Error("No practical generator plan for this shape");
}

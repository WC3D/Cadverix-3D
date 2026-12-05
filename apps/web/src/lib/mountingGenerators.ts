// Fit measures/profiles adapted from henmedia/layerling skadisGeometry.ts,
// lidLatch.ts and latchShape.ts, c1ffa83c7177 (AGPL-3.0).
import * as THREE from "three";
import type { EnclosureShapeFields, WorkplaneShape } from "@/types/sketchforge";
import type { PracticalBody, PracticalPiece } from "@/lib/practicalShapePlans";

const clamp = (v: number | undefined, fallback: number, min: number, max: number) => Math.min(max, Math.max(min, Number.isFinite(v) ? v! : fallback));
export function skadisSettings(s: EnclosureShapeFields & { width: number; depth: number; height: number }) {
  const gap = clamp(s.skadisClearance, 0.2, 0, 1), hookDepth = 8 + 2 * gap;
  const width = clamp(s.width, 30, 5, 200), height = clamp(s.height, 30, 13, 200);
  const plate = clamp(s.depth - hookDepth, 4, 1, 100 - hookDepth);
  const room = 15 - 2 * (2.5 - Math.sqrt(2.5 ** 2 - (2.5 - gap) ** 2)) - 11;
  const rise = (r: number) => r <= 2 * gap ? 0 : r - Math.sqrt(r * r - (r - 2 * gap) ** 2);
  let low = 0, high = 2;
  if (room <= 0) high = 0;
  else if (rise(2) > room) {
    for (let i = 0; i < 40; i++) { const r = (low + high) / 2; if (rise(r) <= room) low = r; else high = r; }
    high = Math.floor(low * 100) / 100;
  }
  return { width, height, depth: plate + hookDepth, plate, gap, fillet: clamp(s.skadisFillet, 0, 0, high), maxFillet: high };
}

function clipMeasures(s: EnclosureShapeFields) {
  const width = clamp(s.latchWidth, 12, 6, 30), grip = clamp(s.latchGrip, 0.3, 0.05, 1);
  const diameter = clamp(width / 4, 3, 2.5, 5), pin = diameter / 2, socket = pin + 0.15;
  const rim = socket + clamp(diameter / 2, 1.5, 1.2, 2.5);
  const cheekRadius = pin + clamp(diameter * 0.4, 1.2, 1, 2), cheek = clamp(diameter * 0.8, 2.4, 2, 4);
  const minSpacing = 2 * rim + 3;
  return { width, grip, pin, socket, rim, cheekRadius, cheek, reach: cheekRadius + 0.4, minSpacing,
    spacing: clamp(s.latchSpacing, minSpacing, minSpacing, 80),
    opening: Math.max(diameter * 0.9 - grip, diameter * 0.4) / 2,
    lidOpening: Math.max(diameter * 0.85 - grip, diameter * 0.4) / 2 };
}

function clipPath(m: ReturnType<typeof clipMeasures>, pose: "measure" | "standing" | "flat" = "measure", along = 0, out = 0) {
  // Coordinates are along the pins (v) and out of the wall (n).
  const path = new THREE.Shape();
  const point = (v: number, n: number) => pose === "standing" ? new THREE.Vector2(n + out, v + along) : pose === "flat" ? new THREE.Vector2(v + along, out - n) : new THREE.Vector2(v, n);
  const arc = (v: number, n: number, radius: number, from: number, to: number) => {
    const center = point(v, n);
    const start = pose === "standing" ? Math.PI / 2 - from : pose === "flat" ? -from : from;
    const end = pose === "standing" ? Math.PI / 2 - to : pose === "flat" ? -to : to;
    // absarc does not connect an initial moveTo when there are no preceding curves.
    const first = new THREE.Vector2(center.x + radius * Math.cos(start), center.y + radius * Math.sin(start));
    if (path.currentPoint.distanceTo(first) > 1e-6) path.lineTo(first.x, first.y);
    path.absarc(center.x, center.y, radius, start, end, pose === "measure" ? to < from : to > from);
  };
  const socketAt = (center: number, from: number, opening: number) => {
    const nose = (m.rim - m.socket) / 2, middle = (m.rim + m.socket) / 2;
    const past = Math.acos(Math.min(1, Math.max(0, (opening + nose) / middle)));
    arc(center, m.reach, m.rim, from, -past);
    arc(center + Math.cos(past) * middle, m.reach - Math.sin(past) * middle, nose, -past, -past - Math.PI);
    arc(center, m.reach, m.socket, -past, Math.PI + past);
    arc(center - Math.cos(past) * middle, m.reach - Math.sin(past) * middle, nose, past, past - Math.PI);
    arc(center, m.reach, m.rim, Math.PI + past, Math.PI);
  };
  const start = point(-m.rim - 6, m.reach + m.rim);
  path.moveTo(start.x, start.y);
  socketAt(m.spacing, Math.PI / 2, m.lidOpening);
  socketAt(0, 0, m.opening);
  const end = point(-m.rim - 6, m.reach);
  path.lineTo(end.x, end.y); path.closePath();
  return path;
}

export function latchSettings(s: EnclosureShapeFields) {
  const m = clipMeasures(s), path = clipPath(m);
  const points = path.curves.flatMap((curve) => {
    const steps = curve instanceof THREE.EllipseCurve ? Math.max(2, Math.ceil(Math.abs(curve.aEndAngle - curve.aStartAngle) / (Math.PI / 24))) : 1;
    return Array.from({ length: steps + 1 }, (_, i) => curve.getPoint(i / steps));
  });
  const near = Math.min(0, ...points.map((p) => p.y)), far = Math.max(...points.map((p) => p.y), m.reach + m.cheekRadius);
  const run = m.reach + m.cheekRadius * Math.SQRT2, bodyPin = Math.max(m.rim + 6, run);
  const part = s.latchPart === "pins" || s.latchPart === "clip" ? s.latchPart : "both";
  if (part === "clip") {
    const low = Math.min(...points.map((p) => p.x)), high = Math.max(...points.map((p) => p.x));
    const clipNear = Math.min(...points.map((p) => p.y)), clipFar = Math.max(...points.map((p) => p.y));
    return { ...m, clipWidth: m.width, path, part, bodyPin: -low, run, near: clipNear, width: high - low, depth: clipFar - clipNear, height: m.width };
  }
  return { ...m, clipWidth: m.width, path, part, bodyPin, run, near, width: m.width + 2 * (0.4 + m.cheek), depth: far - near, height: bodyPin + m.spacing + run };
}

export function latchDimensions(s: EnclosureShapeFields) {
  const m = latchSettings(s);
  return { width: m.width, depth: m.depth, height: m.height };
}

const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): PracticalPiece => ({
  kind: "profile", width: x1 - x0, depth: z1 - z0, radius: 0, x: (x0 + x1) / 2, z: (z0 + z1) / 2, levels: [[0, y0], [0, y1]],
});

export function mountingShapePlan(s: WorkplaneShape): PracticalBody[] {
  if (s.kind === "skadis") {
    const m = skadisSettings(s), front = m.depth / 2, back = front - m.plate, tabBack = back - 5 - 2 * m.gap;
    const body: PracticalBody = { add: [box(-m.width / 2, m.width / 2, 0, m.height, back, front)], cut: [] };
    const count = Math.floor(Math.max(0, m.width - (5 - 2 * m.gap) - 2) / 40 + 1e-9) + 1, half = (5 - 2 * m.gap) / 2;
    const top = m.height - 2, bottom = top - 5;
    for (let i = 0; i < count; i++) {
      const x = (i - (count - 1) / 2) * 40;
      body.add.push(box(x - half, x + half, bottom - 6, top, tabBack - 3, tabBack));
      const rows = [bottom];
      for (let y = bottom - 40; y >= 0; y -= 40) rows.push(y);
      for (const y of rows) {
        body.add.push(box(x - half, x + half, y, y + 5, tabBack, back));
        if (m.fillet > 1e-6) {
          const path = new THREE.Shape(), r = m.fillet;
          path.moveTo(back - r, y + 5);
          path.absarc(back - r, y + 5 + r, r, -Math.PI / 2, 0, false);
          path.lineTo(back, y + 5); path.closePath();
          body.add.push({ kind: "planar", axis: "x", path, scale: 1, height: 2 * half, at: [x - half, 0, 0] });
        }
      }
    }
    return [body];
  }
  const m = latchSettings(s), center = m.near + m.depth / 2;
  if (m.part === "clip") {
    const path = clipPath(m, "flat", m.bodyPin - m.width / 2, center);
    return [{ add: [{ kind: "planar", path, scale: 1, height: m.height, at: [0, 0, 0] }], cut: [] }];
  }
  const bodies: PracticalBody[] = [];
  for (const [pin, way] of [[m.bodyPin, -1], [m.bodyPin + m.spacing, 1]]) {
    const path = new THREE.Shape();
    path.moveTo(-center, pin - way * m.cheekRadius);
    path.absarc(m.reach - center, pin, m.cheekRadius, -way * Math.PI / 2, way * Math.PI / 4, way < 0);
    path.lineTo(-center, pin + way * m.run); path.closePath();
    const inside = m.clipWidth / 2 + 0.4, outside = inside + m.cheek;
    bodies.push({ add: [
      { kind: "round", radius: m.pin, length: 2 * inside, axis: "x", center: [0, pin, m.reach - center] },
      ...[-outside, inside].map((x): PracticalPiece => ({ kind: "planar", axis: "x", path, scale: 1, height: m.cheek, at: [x, 0, 0] })),
    ], cut: [] });
  }
  if (m.part === "both") {
    const path = clipPath(m, "standing", m.bodyPin, -center);
    bodies.push({ add: [{ kind: "planar", axis: "x", path, scale: 1, height: m.clipWidth, at: [-m.clipWidth / 2, 0, 0] }], cut: [] });
  }
  return bodies;
}

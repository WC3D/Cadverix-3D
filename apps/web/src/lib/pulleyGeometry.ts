// True GT2 groove arcs and stacked-ring mesh adapted from henmedia/layerling
// pulleyGeometry.ts (AGPL-3.0), 17ccd2a17917487f3b33bf12b671efafa94e495a.
import * as THREE from "three";
import { toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { pulleyMeasures } from "@/lib/pulleySettings";

type Point = { x: number; z: number };
type Arc = Point & { radius: number; start: number; end: number };
const add = (a: Point, b: Point, scale = 1) => ({ x: a.x + b.x * scale, z: a.z + b.z * scale });
const sub = (a: Point, b: Point) => ({ x: a.x - b.x, z: a.z - b.z });
const length = (p: Point) => Math.hypot(p.x, p.z);
function crossings(c1: Point, r1: number, c2: Point, r2: number) {
  const d = length(sub(c2, c1)), along = (d * d + r1 * r1 - r2 * r2) / (2 * d);
  const across = Math.sqrt(Math.max(0, r1 * r1 - along * along));
  const unit = { x: (c2.x - c1.x) / d, z: (c2.z - c1.z) / d }, foot = add(c1, unit, along), normal = { x: -unit.z, z: unit.x };
  return [add(foot, normal, across), add(foot, normal, -across)];
}
function arc(centre: Point, radius: number, from: Point, to: Point): Arc {
  const start = Math.atan2(from.z - centre.z, from.x - centre.x);
  let delta = Math.atan2(to.z - centre.z, to.x - centre.x) - start;
  while (delta > Math.PI) delta -= 2 * Math.PI;
  while (delta < -Math.PI) delta += 2 * Math.PI;
  return { ...centre, radius, start, end: start + delta };
}
export function pulleyToothArcs(m: ReturnType<typeof pulleyMeasures>): Arc[] {
  const R = m.outsideRadius, origin = { x: 0, z: 0 };
  const grooves = Array.from({ length: m.teeth }, (_, index) => {
    const angle = index * 2 * Math.PI / m.teeth, out = { x: Math.cos(angle), z: Math.sin(angle) }, across = { x: -out.z, z: out.x };
    const local = (a: number, b: number) => add(add({ x: R * out.x, z: R * out.z }, across, a), out, b);
    const tip = local(0, -(0.75 - 0.555));
    const side = (sign: number) => {
      const flank = local(-sign * 0.4, 0), points = crossings(origin, R - 0.15, flank, 1.15);
      const along = (p: Point) => (p.x - R * out.x) * across.x + (p.z - R * out.z) * across.z;
      const fillet = sign * along(points[0]) > sign * along(points[1]) ? points[0] : points[1];
      const land = { x: fillet.x * R / length(fillet), z: fillet.z * R / length(fillet) };
      const toFillet = sub(fillet, flank), toTip = sub(tip, flank);
      return { flank, fillet, land, filletFlank: add(flank, toFillet, 1 / length(toFillet)), flankTip: add(flank, toTip, 1 / length(toTip)) };
    };
    return { tip, left: side(-1), right: side(1) };
  });
  return grooves.flatMap(({ left, right, tip }, index) => [
    arc(left.fillet, 0.15, left.land, left.filletFlank), arc(left.flank, 1, left.filletFlank, left.flankTip),
    arc(tip, 0.555, left.flankTip, right.flankTip), arc(right.flank, 1, right.flankTip, right.filletFlank),
    arc(right.fillet, 0.15, right.filletFlank, right.land), arc(origin, R, right.land, grooves[(index + 1) % m.teeth].left.land),
  ]);
}
export function createPulleyGeometry(shape: Parameters<typeof pulleyMeasures>[0]) {
  const m = pulleyMeasures(shape), toothRing: Point[] = [];
  for (const a of pulleyToothArcs(m)) {
    const steps = Math.max(1, Math.ceil(Math.abs(a.end - a.start) / (Math.PI / 30)));
    for (let i = 0; i < steps; i++) {
      const angle = a.start + (a.end - a.start) * i / steps;
      toothRing.push({ x: a.x + a.radius * Math.cos(angle), z: a.z + a.radius * Math.sin(angle) });
    }
  }
  const sides = Math.max(96, m.teeth * 4);
  const circle = (r: number, count = sides) => Array.from({ length: count }, (_, i) => ({ x: r * Math.cos(i * 2 * Math.PI / count), z: r * Math.sin(i * 2 * Math.PI / count) }));
  const flangeRing = circle(m.flangeRadius), hubRing = circle(m.hubRadius), boreRing = m.boreRadius ? circle(m.boreRadius, Math.max(48, Math.round(sides / 2))) : null;
  const levels: Array<{ ring: Point[]; bottom: number; top: number; radius: number }> = [];
  if (m.flange) levels.push({ ring: flangeRing, bottom: 0, top: m.flange, radius: m.flangeRadius });
  levels.push({ ring: toothRing, bottom: m.flange, top: m.flange + m.beltWidth, radius: m.outsideRadius });
  if (m.flange) levels.push({ ring: flangeRing, bottom: m.flange + m.beltWidth, top: 2 * m.flange + m.beltWidth, radius: m.flangeRadius });
  if (m.hubHeight) levels.push({ ring: hubRing, bottom: 2 * m.flange + m.beltWidth, top: m.height, radius: m.hubRadius });
  const positions: number[] = [], indices: number[] = [];
  const place = (ring: Point[], y: number) => {
    const offset = positions.length / 3;
    ring.forEach((p) => positions.push(p.x, y, p.z)); return offset;
  };
  const wall = (ring: Point[], bottom: number, top: number, inward = false) => {
    const low = place(ring, bottom), high = place(ring, top);
    ring.forEach((_, i) => {
      const j = (i + 1) % ring.length;
      if (inward) indices.push(low + i, low + j, high + j, low + i, high + j, high + i);
      else indices.push(low + i, high + i, high + j, low + i, high + j, low + j);
    }); return { low, high };
  };
  const cap = (outer: Point[], offset: number, inner: Point[] | null, innerOffset: number, up: boolean) => {
    const triangles = THREE.ShapeUtils.triangulateShape(outer.map((p) => new THREE.Vector2(p.x, p.z)), inner ? [inner.map((p) => new THREE.Vector2(p.x, p.z))] : []);
    const vertex = (i: number) => i < outer.length ? offset + i : innerOffset + i - outer.length;
    const point = (i: number) => i < outer.length ? outer[i] : inner![i - outer.length];
    for (const [a, b, c] of triangles) {
      const pa = point(a), pb = point(b), pc = point(c);
      const facesUp = (pb.z - pa.z) * (pc.x - pa.x) - (pb.x - pa.x) * (pc.z - pa.z) > 0;
      indices.push(vertex(a), ...(facesUp === up ? [vertex(b), vertex(c)] : [vertex(c), vertex(b)]));
    }
  };
  const walls = levels.map((l) => wall(l.ring, l.bottom, l.top)), bore = boreRing ? wall(boreRing, 0, m.height, true) : null, last = levels.length - 1;
  cap(levels[0].ring, walls[0].low, boreRing, bore?.low ?? 0, false);
  cap(levels[last].ring, walls[last].high, boreRing, bore?.high ?? 0, true);
  for (let i = 0; i < last; i++) {
    const below = levels[i], above = levels[i + 1];
    if (Math.abs(below.radius - above.radius) < 1e-9) continue;
    if (below.radius > above.radius) cap(below.ring, walls[i].high, above.ring, walls[i + 1].low, true);
    else cap(above.ring, walls[i + 1].low, below.ring, walls[i].high, false);
  }
  const indexed = new THREE.BufferGeometry(); indexed.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3)); indexed.setIndex(indices);
  const geometry = toCreasedNormals(indexed, Math.PI / 15); indexed.dispose(); geometry.computeBoundingBox(); return geometry;
}

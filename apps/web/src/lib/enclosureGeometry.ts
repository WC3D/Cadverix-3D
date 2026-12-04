// Plans/profiles adapted from henmedia/layerling screwBoss.ts, snapFit.ts and rib.ts
// (AGPL-3.0), 17ccd2a17917487f3b33bf12b671efafa94e495a. Meshes use Three's native builders.
import * as THREE from "three";
import { mergeGeometries, toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { EnclosureShapeFields } from "@/types/sketchforge";
import { createPortGeometry } from "@/lib/portGeometry";

type Dimensions = { width: number; depth: number; height: number; hole?: boolean };
const clamp = (value: number | undefined, fallback: number, min: number, max: number) => Math.min(max, Math.max(min, Number.isFinite(value) ? value! : fallback));
export const SCREW_BOSS_SIZES = {
  M2: { hole: 3.2, length: 4, outer: 6, screw: 2 }, "M2.5": { hole: 3.6, length: 5.7, outer: 7, screw: 2.5 },
  M3: { hole: 4, length: 5.7, outer: 8, screw: 3 }, M4: { hole: 5.6, length: 8.1, outer: 10, screw: 4 }, M5: { hole: 6.4, length: 9.5, outer: 12, screw: 5 },
} as const;

export function screwBossPlan(shape: Dimensions & EnclosureShapeFields) {
  const key = shape.screwBossSize;
  const preset = key && Object.hasOwn(SCREW_BOSS_SIZES, key) ? SCREW_BOSS_SIZES[key] : SCREW_BOSS_SIZES.M3;
  const tapping = shape.screwBossFastener === "selfTapping";
  const diameter = Math.min(shape.width, shape.depth), wallMin = Math.min(0.4, diameter / 5);
  const hole = clamp(shape.screwBossHole, tapping ? preset.screw * 0.8 : preset.hole, diameter / 20, diameter - 2 * wallMin);
  const holeDepth = clamp(shape.screwBossHoleDepth, tapping ? preset.screw * 2.5 + 1 : preset.length + 1, shape.height / 100, shape.height);
  const through = holeDepth >= shape.height - 1e-6;
  const chamfer = Math.max(0, Math.min(0.5, (diameter - hole) / 2 - wallMin, holeDepth / 4));
  return { hole, holeDepth, through, chamfer };
}

export function createScrewBossGeometry(shape: Dimensions & EnclosureShapeFields) {
  const { hole, holeDepth, through, chamfer } = screwBossPlan(shape);
  const R = shape.width / 2, r = hole / 2, H = shape.height, floor = through ? 0 : H - holeDepth;
  const profile = shape.hole
    ? [[0, floor], [r, floor], [r, H - chamfer], [r + chamfer, H], [0, H]]
    : through
      ? [[r, 0], [R, 0], [R, H], [r + chamfer, H], [r, H - chamfer], [r, 0]]
      : [[0, 0], [R, 0], [R, H], [r + chamfer, H], [r, H - chamfer], [r, floor], [0, floor]];
  const points = profile.filter((p, i) => !i || p[0] !== profile[i - 1][0] || p[1] !== profile[i - 1][1]);
  const geometry = new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), 64);
  // The outer post follows the box; its insert pocket stays circular under unequal X/Y resizing.
  if (!shape.hole && Math.abs(shape.depth - shape.width) > 1e-9) {
    const position = geometry.getAttribute("position");
    for (let i = 0; i < position.count; i++) {
      if (Math.hypot(position.getX(i), position.getZ(i)) > r + chamfer + 1e-5) position.setZ(i, position.getZ(i) * shape.depth / shape.width);
    }
  }
  geometry.userData.keepsItsHeight = true;
  return geometry;
}

function prism(points: Array<{ x: number; y: number }>, depth: number) {
  const outline = points.filter((point, index) => !index || Math.hypot(point.x - points[index - 1].x, point.y - points[index - 1].y) > 1e-9);
  const geometry = new THREE.ExtrudeGeometry(new THREE.Shape(outline.map((p) => new THREE.Vector2(p.x, p.y))), { depth, bevelEnabled: false, steps: 1 });
  geometry.translate(0, 0, -depth / 2);
  return geometry;
}

export function snapFitPlan(shape: Dimensions & EnclosureShapeFields) {
  const { depth: d, height: h } = shape;
  const thickness = clamp(shape.snapFitThickness, 1.6, Math.min(0.4, d / 10), d / 3);
  const lead = clamp(shape.snapFitLeadAngle, 30, 10, 60), retain = clamp(shape.snapFitRetainAngle, 90, 30, 90);
  const clearance = clamp(shape.snapFitClearance, 0.2, 0, Math.min(2, d / 10, h / 10));
  const foot = clamp(shape.snapFitFoot, 1.6, h / 100, h / 4);
  const riseFactor = 1 / Math.tan(lead * Math.PI / 180), holdFactor = 1 / Math.tan(retain * Math.PI / 180);
  const maxUndercut = Math.min(d / 4, (h - foot) * 0.6 / (riseFactor + holdFactor + 0.5), (h - clearance - Math.min(0.6, h / 25)) * 0.9 / (riseFactor + holdFactor + 1.5));
  const undercut = clamp(shape.snapFitUndercut, 1, maxUndercut / 100, maxUndercut);
  const land = Math.min(0.4, undercut / 2), holdTip = h - undercut * riseFactor - land, hold = holdTip - undercut * holdFactor;
  const front = d / 2 - undercut - (shape.snapFitPart === "both" || !shape.snapFitPart ? clearance : 0);
  const fillet = Math.min(thickness / 2, foot / 2, 1);
  return { thickness, undercut, clearance, foot, lead, retain, holdTip, hold, land, front, fillet,
    strain: 1.5 * thickness * undercut / (hold - foot) ** 2 };
}

export function snapFitProfilePaths(shape: Dimensions & EnclosureShapeFields) {
  const { depth: d, height: h } = shape, p = snapFitPlan(shape), part = shape.snapFitPart ?? "both";
  const paths: THREE.Shape[] = [];
  const pathFrom = (outline: Array<{ x: number; y: number }>) => {
    const path = new THREE.Shape(outline.map((p) => new THREE.Vector2(p.x, p.y)));
    paths.push(path); return path;
  };
  if (part !== "catch") {
    const back = p.front - p.thickness;
    const outline = [{ x: -d / 2, y: 0 }, { x: p.front, y: 0 }, { x: p.front, y: p.hold },
      { x: p.front + p.undercut, y: p.holdTip }, { x: p.front + p.undercut, y: p.holdTip + p.land },
      { x: p.front, y: h }, { x: back, y: h }, { x: back, y: p.foot + p.fillet }];
    const path = pathFrom(outline);
    path.absarc(back - p.fillet, p.foot + p.fillet, p.fillet, 0, -Math.PI / 2, true);
    path.lineTo(-d / 2, p.foot); path.closePath();
  }
  if (part !== "hook") {
    if (part === "catch") {
      const rise = Math.min(h * 0.4, d / Math.tan(p.retain * Math.PI / 180));
      pathFrom([{ x: -d / 2, y: h - rise }, { x: -d / 2, y: h * 0.8 - rise }, { x: d / 2, y: 0 }, { x: d / 2, y: h }]).closePath();
    }
    else {
      const top = p.hold - p.clearance, tip = Math.min(0.6, h / 25);
      pathFrom([{ x: d / 2 - p.undercut, y: top }, { x: d / 2 - p.undercut, y: top - tip },
        { x: d / 2, y: top - tip - p.undercut }, { x: d / 2, y: top + p.holdTip - p.hold }]).closePath();
    }
  }
  return paths;
}
export function createSnapFitGeometry(shape: Dimensions & EnclosureShapeFields) {
  const geometries = snapFitProfilePaths(shape).map((path) => {
    const geometry = prism(path.getPoints(4), shape.width);
    geometry.rotateY(-Math.PI / 2); return geometry;
  });
  const geometry = mergeGeometries(geometries)!;
  geometries.forEach((item) => item.dispose());
  geometry.rotateX(Math.PI); // Hook hangs from its mounting foot, as under a lid.
  geometry.translate(0, shape.height, 0);
  return geometry;
}

export function ribProfilePath(shape: Dimensions & EnclosureShapeFields) {
  if (shape.ribFoot && shape.ribStyle === "gusset") throw new Error("Gusset feet are not implemented; use a straight rib foot or a separate base plate");
  const { width: w, height: h } = shape;
  const foot = shape.ribFoot && shape.ribStyle !== "gusset";
  const d = foot ? clamp(shape.ribThickness, shape.depth / 3, Math.min(0.2, shape.depth / 3), Math.max(0.2, shape.depth - 0.8)) : shape.depth;
  const base = foot ? clamp(shape.ribFootThickness, 0.8, Math.min(0.2, h / 4), h / 2) : 0;
  if (shape.ribStyle === "gusset") {
    const end = Math.min(0.6, w / 10, h / 10);
    const path = new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0), new THREE.Vector2(w / 2, end), new THREE.Vector2(-w / 2 + end, h), new THREE.Vector2(-w / 2, h)]);
    path.closePath(); return { path, length: d, acrossX: false };
  }
  const path = new THREE.Shape(); path.moveTo(foot ? -shape.depth / 2 : -d / 2, 0); path.lineTo(foot ? shape.depth / 2 : d / 2, 0);
  if (foot) { path.lineTo(shape.depth / 2, base); path.lineTo(d / 2, base); }
  if (shape.ribTop === "round") {
    const r = Math.min(d / 2, (h - base) / 2);
    path.lineTo(d / 2, h - r); path.absarc(d / 2 - r, h - r, r, 0, Math.PI / 2, false);
    path.lineTo(-d / 2 + r, h); path.absarc(-d / 2 + r, h - r, r, Math.PI / 2, Math.PI, false);
  } else if (shape.ribTop === "chamfer") {
    const c = Math.min(d / 3, (h - base) / 3);
    path.lineTo(d / 2, h - c); path.lineTo(d / 2 - c, h); path.lineTo(-d / 2 + c, h); path.lineTo(-d / 2, h - c);
  } else { path.lineTo(d / 2, h); path.lineTo(-d / 2, h); }
  if (foot) { path.lineTo(-d / 2, base); path.lineTo(-shape.depth / 2, base); }
  path.closePath(); return { path, length: w, acrossX: true };
}
export function createRibGeometry(shape: Dimensions & EnclosureShapeFields) {
  const profile = ribProfilePath(shape), geometry = prism(profile.path.getPoints(4), profile.length);
  if (profile.acrossX) geometry.rotateY(-Math.PI / 2);
  return geometry;
}

export function createEnclosureGeometry(shape: Dimensions & EnclosureShapeFields & { kind: string; cornerFillet?: number }) {
  const geometry = shape.kind === "screwBoss" ? createScrewBossGeometry(shape)
    : shape.kind === "snapFit" ? createSnapFitGeometry(shape)
    : shape.kind === "rib" ? createRibGeometry(shape) : createPortGeometry(shape);
  const finished = toCreasedNormals(geometry, Math.PI / 6);
  finished.userData.keepsItsHeight = geometry.userData.keepsItsHeight;
  if (finished !== geometry) geometry.dispose();
  finished.computeBoundingBox();
  return finished;
}

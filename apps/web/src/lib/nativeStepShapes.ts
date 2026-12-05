import * as THREE from "three";
import type { Edge, Shape3D, Solid } from "brepjs";
import type { Brep, BrepSolid } from "@/lib/brepKernel";
import type { WorkplaneShape } from "@/types/sketchforge";
import { curvedPrimitiveProfile } from "@/lib/curvedPrimitives";
import { ribProfilePath, screwBossPlan, snapFitProfilePaths } from "@/lib/enclosureGeometry";
import { portProfilePath } from "@/lib/portGeometry";
import { pulleyMeasures } from "@/lib/pulleySettings";
import { pulleyToothArcs } from "@/lib/pulleyGeometry";
import { shapeHasTaper } from "@/lib/workplaneShapes";
import { hirthFlanks, hirthSettings, knurlSettings } from "@/lib/mechanicalGeometry";
import { screwHoleProfile } from "@/lib/screwHoleGeometry";
import { finishingWasherPath } from "@/lib/finishingWasherGeometry";
import { flatSpringPath } from "@/lib/flatSpringGeometry";
import { loftProfilePaths, vaseProfilePath } from "@/lib/profileGeneratorGeometry";
import { dovetailOutlineForShape } from "@/lib/dovetailGeometry";
import { piecePath, practicalShapePlan, roundedRectanglePath as roundedRectangle, type PracticalPiece } from "@/lib/practicalShapePlans";
import { latchDimensions } from "@/lib/mountingGenerators";

export const NATIVE_STEP_KINDS: ReadonlySet<WorkplaneShape["kind"]> = new Set([
  "curvedCone", "paraboloid", "screwBoss", "snapFit", "rib", "port", "pulley", "hirth", "knurl",
  "roundedBox", "ellipse", "slot", "tube", "ring", "counterbore", "countersink", "dovetail", "roundRoof", "halfSphere", "torus", "wedge", "roof",
  "gridfinity", "hinge", "skadis", "latch", "doubleCountersink", "finishingWasher", "flatSpring", "ruler", "loft", "vase", "tag", "qrCode",
]);
type Point3 = [number, number, number];

function solid(brep: Brep, body: Shape3D): BrepSolid {
  if (!brep.isSolid(body)) {
    const solids = brep.getSolids(body);
    if (solids.length !== 1) throw new Error(`CAD construction produced ${solids.length} solids instead of one`);
    body = solids[0];
  }
  if (!brep.isSolid(body) || !brep.isValid(body)) throw new Error("CAD construction did not produce a valid solid");
  const volume = brep.unwrap(brep.measureVolume(body));
  if (!Number.isFinite(volume) || volume <= 0) throw new Error("CAD construction produced an empty or inverted solid");
  return brep.unwrap(brep.validSolid(body));
}
function profileFace(brep: Brep, path: THREE.Shape, map: (point: THREE.Vector2) => Point3 = (p) => [p.x, p.y, 0]) {
  const edges: Edge[] = [];
  for (const curve of path.curves) {
    const from = curve.getPoint(0), to = curve.getPoint(1);
    if (curve instanceof THREE.LineCurve) {
      if (from.distanceTo(to) > 1e-8) edges.push(brep.line(map(from), map(to)));
    } else if (curve instanceof THREE.QuadraticBezierCurve) edges.push(brep.unwrap(brep.bezier([curve.v0, curve.v1, curve.v2].map(map))));
    else if (curve instanceof THREE.CubicBezierCurve) edges.push(brep.unwrap(brep.bezier([curve.v0, curve.v1, curve.v2, curve.v3].map(map))));
    else if (curve instanceof THREE.EllipseCurve && Math.abs(curve.xRadius - curve.yRadius) < 1e-8) {
      if (from.distanceTo(to) > 1e-8) edges.push(brep.threePointArc(map(from), map(curve.getPoint(0.5)), map(to)));
    } else if (curve instanceof THREE.EllipseCurve && curve.aRotation === 0) {
      const quarter = curve.xRadius < curve.yRadius ? 90 : 0;
      const arc = brep.unwrap(brep.ellipseArc(Math.max(curve.xRadius, curve.yRadius), Math.min(curve.xRadius, curve.yRadius), curve.aStartAngle * 180 / Math.PI - quarter, curve.aEndAngle * 180 / Math.PI - quarter));
      const oriented = quarter ? brep.rotate(arc, quarter, { axis: [0, 0, 1] }) : arc;
      edges.push(brep.translate(oriented, [curve.aX, curve.aY, 0]));
    } else throw new Error("Unsupported exact profile curve; no mesh substitution was made");
  }
  const wire = brep.unwrap(brep.wireLoop(edges));
  if (!brep.isPlanarWire(wire)) throw new Error("The CAD profile is not planar");
  return brep.unwrap(brep.face(wire));
}
function revolve(brep: Brep, path: THREE.Shape) {
  return solid(brep, brep.unwrap(brep.revolve(profileFace(brep, path), { axis: [0, 1, 0] })));
}
function stretchDepth(brep: Brep, body: BrepSolid, ratio: number) {
  if (Math.abs(ratio - 1) < 1e-9) return body;
  return solid(brep, brep.unwrap(brep.applyMatrix(body, { linear: [1, 0, 0, 0, 1, 0, 0, 0, ratio], translation: [0, 0, 0] })));
}
function ellipsePost(brep: Brep, width: number, depth: number, height: number) {
  if (Math.abs(width - depth) < 1e-9) return brep.cylinder(width / 2, height, { axis: [0, 1, 0] });
  // The adapter ignores xDir; build in standard XY and place it with rigid rotations.
  let edge = brep.unwrap(brep.ellipse(Math.max(width, depth) / 2, Math.min(width, depth) / 2));
  if (width < depth) edge = brep.rotate(edge, 90, { axis: [0, 0, 1] });
  const wire = brep.unwrap(brep.wireLoop([edge]));
  if (!brep.isPlanarWire(wire)) throw new Error("The elliptical post profile is not planar");
  return solid(brep, brep.rotate(brep.unwrap(brep.extrude(brep.unwrap(brep.face(wire)), [0, 0, height])), -90, { axis: [1, 0, 0] }));
}

function uprightProfile(brep: Brep, path: THREE.Shape, height: number) {
  return solid(brep, brep.unwrap(brep.extrude(profileFace(brep, path, (p) => [p.x, 0, p.y]), [0, height, 0])));
}
function practicalCadPiece(brep: Brep, piece: PracticalPiece) {
  if (piece.kind === "planar") {
    if (piece.axis === "x") {
      return solid(brep, brep.unwrap(brep.extrude(profileFace(brep, piece.path, (p) => [piece.at[0] + piece.height, p.y + piece.at[1], p.x + piece.at[2]]), [-piece.height, 0, 0])));
    }
    const map = (p: THREE.Vector2): Point3 => [p.x * piece.scale + piece.at[0], piece.at[1], -p.y * piece.scale + piece.at[2]];
    let face = profileFace(brep, piece.path, map);
    if (piece.path.holes.length) {
      const holes = piece.path.holes.map((path) => {
        const outline = new THREE.Shape(); outline.curves = path.curves;
        const wire = brep.getWires(profileFace(brep, outline, map))[0];
        if (!brep.isClosedWire(wire) || !brep.isPlanarWire(wire)) throw new Error("The text counter is not a closed planar wire");
        return wire;
      });
      face = brep.addHoles(face, holes);
    }
    return solid(brep, brep.unwrap(brep.extrude(face, [0, piece.height, 0])));
  }
  if (piece.kind === "profile") {
    const wires = piece.levels.map(([inset, y]) => brep.getWires(profileFace(brep, piecePath(piece, inset), (p) => [p.x + piece.x, y, p.y + piece.z]))[0]);
    return solid(brep, brep.unwrap(brep.loft(wires, { ruled: true })));
  }
  const axis: Point3 = piece.axis === "x" ? [1, 0, 0] : [0, 1, 0];
  const at = piece.center.map((v, i) => v - axis[i] * piece.length / 2) as Point3;
  const outer = brep.cylinder(piece.radius, piece.length, { axis, at });
  return piece.bore ? solid(brep, brep.unwrap(brep.cut(outer, brep.cylinder(piece.bore, piece.length + 0.2, { axis, at: at.map((v, i) => v - axis[i] * 0.1) as Point3 })))) : outer;
}
function practicalCadBody(brep: Brep, shape: WorkplaneShape) {
  const bodies = practicalShapePlan(shape).map((plan) => {
    let body = solid(brep, brep.unwrap(brep.fuseAll(plan.add.map((piece) => practicalCadPiece(brep, piece)))));
    if (plan.cut.length) body = solid(brep, brep.unwrap(brep.cutAll(body, plan.cut.map((piece) => practicalCadPiece(brep, piece)))));
    if (plan.after?.length) body = solid(brep, brep.unwrap(brep.fuseAll([body, ...plan.after.map((piece) => practicalCadPiece(brep, piece))])));
    return body;
  });
  const body = bodies.length === 1 ? bodies[0] : brep.compound(bodies);
  if (shape.kind === "latch") {
    const natural = latchDimensions(shape);
    return brep.unwrap(brep.applyMatrix(body, { linear: [shape.width / natural.width, 0, 0, 0, shape.height / natural.height, 0, 0, 0, shape.depth / natural.depth], translation: [0, 0, 0] }));
  }
  return body;
}

// Exact planar crown clipped by an elliptical rim, adapted from Layerling hirthSolid.ts (AGPL-3.0, 17ccd2a1).
function hirthBody(brep: Brep, shape: WorkplaneShape) {
  const m = hirthSettings(shape), rx = shape.width / 2, rz = shape.depth / 2, reach = 1.25;
  const bottom = Math.min(0, m.apex - reach * m.toothHeight / 2) - 1;
  const rim: Point3[] = hirthFlanks(shape).map(({ from: angle }, i) => {
    return [reach * rx * Math.cos(angle), m.apex + reach * m.toothHeight / 2 * (i % 2 ? -1 : 1), reach * rz * Math.sin(angle)];
  });
  const foot = (p: Point3): Point3 => [p[0], bottom, p[2]];
  const faces = rim.flatMap((p, i) => {
    const q = rim[(i + 1) % rim.length];
    return [brep.unwrap(brep.polygon([[0, m.apex, 0], q, p])), brep.unwrap(brep.polygon([q, foot(q), foot(p), p]))];
  });
  faces.push(brep.unwrap(brep.polygon(rim.map(foot))));
  const crown = brep.unwrap(brep.solid(faces));
  let body = solid(brep, brep.unwrap(brep.intersect(crown, ellipsePost(brep, shape.width, shape.depth, shape.height + 1))));
  if (m.bore) body = solid(brep, brep.unwrap(brep.cut(body, brep.cylinder(m.bore / 2, shape.height + 1, { axis: [0, 1, 0] }))));
  return body;
}

function knurlBody(brep: Brep, shape: WorkplaneShape) {
  const m = knurlSettings(shape);
  if (m.diamond) throw new Error("Diamond knurls are mesh-only: export STL, OBJ or 3MF for geometry, or SKF/LYL for editable settings. Choose Straight for native STEP");
  const points: Point3[] = Array.from({ length: m.count * 2 }, (_, i) => {
    const angle = i * Math.PI / m.count, r = m.radius - (i % 2 ? m.depth : 0);
    return [Math.cos(angle) * r, 0, Math.sin(angle) * r];
  });
  const face = brep.unwrap(brep.polygon(points));
  let body = solid(brep, brep.unwrap(brep.extrude(face, [0, m.height, 0])));
  if (m.chamfer) {
    const r = m.radius, c = m.chamfer, h = m.height;
    const cap = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(r - c, 0), new THREE.Vector2(r, c), new THREE.Vector2(r, h - c), new THREE.Vector2(r - c, h), new THREE.Vector2(0, h)]);
    cap.closePath(); body = solid(brep, brep.unwrap(brep.intersect(body, revolve(brep, cap))));
  }
  return stretchDepth(brep, body, shape.depth / shape.width);
}

/** Native local bodies: X/Z centered, Y from zero up. No triangle-to-face conversion. */
export function buildNativeStepShape(brep: Brep, shape: WorkplaneShape): Shape3D {
  if (shape.importedMesh) throw new Error("Baked geometry needs a retained CAD B-Rep for exact STEP export");
  if (shapeHasTaper(shape)) throw new Error("This tapered generator has no exact STEP evaluator yet");
  const { width, depth, height } = shape;
  let body: Solid;
  switch (shape.kind) {
    case "gridfinity":
    case "skadis":
    case "latch":
    case "tag":
    case "qrCode":
    case "ruler":
    case "hinge": return practicalCadBody(brep, shape);
    case "finishingWasher": body = stretchDepth(brep, revolve(brep, finishingWasherPath(shape)), depth / width); break;
    case "flatSpring": body = uprightProfile(brep, flatSpringPath(shape), height); break;
    case "vase": body = stretchDepth(brep, revolve(brep, vaseProfilePath(shape)), depth / width); break;
    case "loft": {
      const wires = loftProfilePaths(shape).map((path, i) => brep.translate(brep.getWires(profileFace(brep, path))[0], [0, 0, i * height]));
      body = solid(brep, brep.rotate(brep.unwrap(brep.loft(wires, { ruled: true })), -90, { axis: [1, 0, 0] })); break;
    }
    case "ellipse": body = ellipsePost(brep, width, depth, height); break;
    case "roundedBox": {
      if ((shape.topBottomFillet ?? 0) > 1e-4) throw new Error("Rounded boxes with top/bottom fillets need a retained CAD body for STEP; the fillet was not omitted");
      body = uprightProfile(brep, roundedRectangle(width, depth, shape.cornerFillet ?? 5), height); break;
    }
    case "slot": body = uprightProfile(brep, roundedRectangle(width, depth, Math.min(width, depth) / 2), height); break;
    case "tube":
    case "ring": {
      const thickness = Math.min(Math.max(0.1, shape.bevel ?? 4), Math.max(0.1, Math.min(width, depth) / 2 - 0.1));
      const innerWidth = Math.max(0.2, width - 2 * thickness), innerDepth = Math.max(0.2, depth - 2 * thickness);
      body = brep.unwrap(brep.cut(ellipsePost(brep, width, depth, height), ellipsePost(brep, innerWidth, innerDepth, height))); break;
    }
    case "counterbore":
    case "countersink":
    case "doubleCountersink": {
      const section = screwHoleProfile({ ...shape, kind: shape.kind });
      const path = new THREE.Shape([new THREE.Vector2(0, 0), ...section.map((p) => new THREE.Vector2(p.r, p.y)), new THREE.Vector2(0, height)]);
      path.closePath(); body = stretchDepth(brep, revolve(brep, path), depth / width); break;
    }
    case "dovetail": {
      const path = new THREE.Shape(dovetailOutlineForShape(shape).map((p) => new THREE.Vector2(p.x, p.y)));
      path.closePath(); body = uprightProfile(brep, path, height); break;
    }
    case "wedge":
    case "roof": {
      const points = [new THREE.Vector2(-width / 2, 0), new THREE.Vector2(width / 2, 0), new THREE.Vector2(shape.kind === "wedge" ? width / 2 : 0, height)];
      const path = new THREE.Shape(points); path.closePath();
      body = brep.translate(brep.unwrap(brep.extrude(profileFace(brep, path), [0, 0, depth])), [0, 0, -depth / 2]); break;
    }
    case "roundRoof": {
      const path = new THREE.Shape(); path.moveTo(-width / 2, 0); path.absarc(0, 0, width / 2, Math.PI, 0, true); path.closePath();
      const roof = brep.translate(brep.unwrap(brep.extrude(profileFace(brep, path), [0, 0, depth])), [0, 0, -depth / 2]);
      body = brep.unwrap(brep.applyMatrix(roof, { linear: [1, 0, 0, 0, 2 * height / width, 0, 0, 0, 1], translation: [0, 0, 0] })); break;
    }
    case "halfSphere": body = brep.unwrap(brep.intersect(brep.ellipsoid(width / 2, height, depth / 2), brep.box(width + 2, height + 1, depth + 2, { at: [0, (height + 1) / 2, 0], centered: true }))); break;
    case "torus": {
      const tube = Math.max(0.1, height / 2), major = Math.max(0.2, Math.min(width, depth) / 2 - tube), diameter = 2 * (major + tube);
      const torus = brep.torus(major, tube, { axis: [0, 1, 0] });
      body = brep.unwrap(brep.applyMatrix(torus, { linear: [width / diameter, 0, 0, 0, 1, 0, 0, 0, depth / diameter], translation: [0, height / 2, 0] })); break;
    }
    case "curvedCone":
    case "paraboloid": body = stretchDepth(brep, revolve(brep, curvedPrimitiveProfile(shape)), depth / width); break;
    case "screwBoss": {
      const p = screwBossPlan(shape), r = p.hole / 2, floor = p.through ? 0 : height - p.holeDepth;
      const path = new THREE.Shape([new THREE.Vector2(0, floor), new THREE.Vector2(r, floor), new THREE.Vector2(r, height - p.chamfer), new THREE.Vector2(r + p.chamfer, height), new THREE.Vector2(0, height)]);
      path.closePath();
      const pocket = revolve(brep, path);
      body = shape.hole ? pocket : brep.unwrap(brep.cutAll(ellipsePost(brep, width, depth, height), [pocket]));
      break;
    }
    case "rib": {
      const p = ribProfilePath(shape);
      body = brep.translate(brep.unwrap(brep.extrude(profileFace(brep, p.path), [0, 0, p.length])), [0, 0, -p.length / 2]);
      if (p.acrossX) body = brep.rotate(body, -90, { axis: [0, 1, 0] });
      break;
    }
    case "snapFit": {
      const pieces = snapFitProfilePaths(shape).map((path) => {
        let piece = brep.translate(brep.unwrap(brep.extrude(profileFace(brep, path), [0, 0, width])), [0, 0, -width / 2]);
        piece = brep.rotate(piece, -90, { axis: [0, 1, 0] });
        piece = brep.rotate(piece, 180, { axis: [1, 0, 0] });
        return solid(brep, brep.translate(piece, [0, height, 0]));
      });
      return pieces.length === 1 ? pieces[0] : brep.compound(pieces);
    }
    case "hirth": body = hirthBody(brep, shape); break;
    case "knurl": body = knurlBody(brep, shape); break;
    case "port": body = brep.translate(brep.unwrap(brep.extrude(profileFace(brep, portProfilePath(shape)), [0, 0, depth])), [0, 0, -depth / 2]); break;
    case "pulley": {
      const m = pulleyMeasures(shape), path = new THREE.Shape(), arcs = pulleyToothArcs(m), first = arcs[0];
      path.moveTo(first.x + first.radius * Math.cos(first.start), first.z + first.radius * Math.sin(first.start));
      for (const arc of arcs) path.absarc(arc.x, arc.z, arc.radius, arc.start, arc.end, arc.end < arc.start);
      path.closePath();
      const band = brep.translate(brep.unwrap(brep.extrude(profileFace(brep, path, (p) => [p.x, 0, p.y]), [0, m.beltWidth, 0])), [0, m.flange, 0]);
      const parts = [band];
      if (m.flange) {
        parts.push(brep.cylinder(m.flangeRadius, m.flange, { axis: [0, 1, 0] }));
        parts.push(brep.translate(brep.cylinder(m.flangeRadius, m.flange, { axis: [0, 1, 0] }), [0, m.flange + m.beltWidth, 0]));
      }
      if (m.hubHeight) parts.push(brep.translate(brep.cylinder(m.hubRadius, m.hubHeight, { axis: [0, 1, 0] }), [0, 2 * m.flange + m.beltWidth, 0]));
      body = parts.length === 1 ? band : brep.unwrap(brep.fuseAll(parts));
      if (m.boreRadius) body = brep.unwrap(brep.cutAll(body, [brep.cylinder(m.boreRadius, m.height, { axis: [0, 1, 0] })]));
      break;
    }
    default: throw new Error("No native STEP evaluator for this generator");
  }
  return solid(brep, body);
}

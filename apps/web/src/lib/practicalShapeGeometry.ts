import * as THREE from "three";
import type { ManifoldToplevel } from "manifold-3d";
import { mergeGeometries, toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { practicalShapePlan, type PracticalPiece } from "@/lib/practicalShapePlans";
import type { WorkplaneShape } from "@/types/sketchforge";
import { buildRoundedRectContour } from "@/lib/roundedBoxGeometry";
import type { ManifoldSolid } from "@/lib/manifoldSplit";
import { latchDimensions } from "@/lib/mountingGenerators";

let geometryRuntime: ManifoldToplevel | null = null;
export const setPracticalGeometryRuntime = (runtime: ManifoldToplevel) => { geometryRuntime = runtime; };
export const practicalGeometryReady = () => geometryRuntime !== null;

function pieceGeometry(piece: PracticalPiece) {
  if (piece.kind === "planar") {
    // Arc endpoints can differ by rounding; extruding both leaves cracks after welding.
    const clean = (points: THREE.Vector2[]) => points.filter((p, i) => !i || p.distanceToSquared(points[i - 1]) > 1e-12);
    const sampled = piece.path.extractPoints(8), path = new THREE.Shape(clean(sampled.shape));
    path.holes = sampled.holes.map((points) => new THREE.Path(clean(points)));
    const geometry = new THREE.ExtrudeGeometry(path, { depth: piece.height, bevelEnabled: false });
    if (piece.axis === "x") {
      geometry.rotateY(-Math.PI / 2);
      geometry.translate(piece.at[0] + piece.height, piece.at[1], piece.at[2]);
      return geometry;
    }
    geometry.rotateX(-Math.PI / 2); geometry.scale(piece.scale, 1, piece.scale); geometry.translate(...piece.at); return geometry;
  }
  if (piece.kind === "round") {
    const { radius: r, length: h, bore } = piece;
    const geometry = bore ? new THREE.LatheGeometry([[bore, -h / 2], [r, -h / 2], [r, h / 2], [bore, h / 2], [bore, -h / 2]].map(([x, y]) => new THREE.Vector2(x, y)), 64) : new THREE.CylinderGeometry(r, r, h, 64);
    if (piece.axis === "x") geometry.rotateZ(-Math.PI / 2);
    geometry.translate(...piece.center); return geometry;
  }
  const loops = piece.levels.map(([inset]) => {
    return buildRoundedRectContour(piece.width - 2 * inset, piece.depth - 2 * inset, piece.radius - inset, 8).map((p) => new THREE.Vector2(p.x, p.z));
  });
  const n = loops[0].length, positions: number[] = [], indices: number[] = [];
  loops.forEach((loop, level) => loop.forEach((p) => positions.push(p.x + piece.x, piece.levels[level][1], p.y + piece.z)));
  for (let row = 0; row + 1 < loops.length; row++) for (let i = 0; i < n; i++) {
    const a = row * n + i, b = row * n + (i + 1) % n;
    indices.push(a, a + n, b + n, a, b + n, b);
  }
  for (const row of [0, loops.length - 1]) for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(loops[row], [])) {
    const start = row * n;
    indices.push(...(row === 0 ? [start + a, start + b, start + c] : [start + a, start + c, start + b]));
  }
  const geometry = new THREE.BufferGeometry(); geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3)); geometry.setIndex(indices); geometry.computeVertexNormals();
  return geometry;
}

export function createPracticalShapeGeometry(shape: WorkplaneShape, runtime = geometryRuntime) {
  if (!runtime) throw new Error("Generator geometry is still loading; try again in a moment");
  const made: ManifoldSolid[] = [], results: THREE.BufferGeometry[] = [];
  const keep = (solid: ManifoldSolid) => { made.push(solid); return solid; };
  const pieceSolid = (piece: PracticalPiece) => {
    const geometry = pieceGeometry(piece);
    try {
      const p = geometry.getAttribute("position"), indices = geometry.index ? new Uint32Array(geometry.index.array) : Uint32Array.from({ length: p.count }, (_, i) => i);
      const mesh = new runtime.Mesh({ numProp: 3, vertProperties: new Float32Array(p.array), triVerts: indices, tolerance: 1e-6 });
      mesh.merge(); return keep(runtime.Manifold.ofMesh(mesh));
    } finally { geometry.dispose(); }
  };
  try {
    for (const body of practicalShapePlan(shape)) {
      let result = keep(runtime.Manifold.union(body.add.map(pieceSolid)));
      if (body.cut.length) result = keep(result.subtract(keep(runtime.Manifold.union(body.cut.map(pieceSolid)))));
      if (body.after?.length) result = keep(runtime.Manifold.union([result, ...body.after.map(pieceSolid)]));
      if (result.status() !== "NoError" || result.numTri() < 1) throw new Error("The generator did not produce a closed printable mesh");
      const mesh = result.getMesh(), positions = new Float32Array(mesh.numVert * 3);
      for (let i = 0; i < mesh.numVert; i++) positions.set(mesh.vertProperties.subarray(i * mesh.numProp, i * mesh.numProp + 3), i * 3);
      const geometry = new THREE.BufferGeometry(); geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3)); geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(mesh.triVerts), 1)); results.push(geometry);
    }
    const combined = mergeGeometries(results)!, finished = toCreasedNormals(combined, Math.PI / 6);
    if (shape.kind === "latch") {
      const natural = latchDimensions(shape);
      finished.scale(shape.width / natural.width, shape.height / natural.height, shape.depth / natural.depth);
    }
    if (finished !== combined) combined.dispose(); finished.computeBoundingBox(); return finished;
  } finally {
    results.forEach((geometry) => geometry.dispose());
    new Set(made).forEach((solid) => solid.delete());
  }
}

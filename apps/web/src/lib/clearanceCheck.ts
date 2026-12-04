// Intersection/distance checks and cavity-aware splitting adapted from henmedia/layerling
// clearanceCheck.ts (AGPL-3.0), 17ccd2a17917487f3b33bf12b671efafa94e495a.
import type { ManifoldToplevel } from "manifold-3d";
import * as THREE from "three";
import { MeshBVH } from "three-mesh-bvh";
import type { ManifoldSolid } from "@/lib/manifoldSplit";
import { CLEARANCE_MAX_PARTS, CLEARANCE_MAX_SOURCES, CLEARANCE_MAX_TRIANGLES, CLEARANCE_PAIR_TRIANGLES, CLEARANCE_SEARCH_MM, CLEARANCE_TOUCH_MM, type ClearanceMeshInput, type ClearancePart, type ClearancePoint, type ClearanceResult } from "@/lib/clearanceTypes";

type Box = { min: readonly number[]; max: readonly number[] };
type Part = ClearancePart & { solid: ManifoldSolid; box: Box; geometry?: THREE.BufferGeometry; bvh?: MeshBVH };
const near = (a: Box, b: Box, reach: number) => [0, 1, 2].every((k) => a.min[k] - reach <= b.max[k] && b.min[k] - reach <= a.max[k]);
const point = (value: THREE.Vector3): ClearancePoint => [value.x, value.y, value.z];

function separateParts(runtime: ManifoldToplevel, solid: ManifoldSolid, created: ManifoldSolid[]) {
  const components = solid.decompose();
  created.push(...components);
  const bodies = components.filter((component) => component.volume() > 0);
  const cavities = components.filter((component) => component.volume() < 0);
  if (bodies.length <= 1) return [solid];
  if (bodies.length > CLEARANCE_MAX_PARTS || components.length > 256) throw new Error("Too many disconnected parts or boundary shells; check a smaller object or turn off separate-parts checking");
  const holes = new Map<ManifoldSolid, ManifoldSolid[]>();
  for (const cavity of cavities) {
    const box = cavity.boundingBox();
    const holder = bodies.filter((body) => {
      const outer = body.boundingBox();
      return [0, 1, 2].every((k) => outer.min[k] <= box.min[k] + 1e-9 && outer.max[k] >= box.max[k] - 1e-9);
    }).sort((a, b) => a.volume() - b.volume())[0];
    if (!holder) throw new Error("Cannot associate an internal cavity with its body");
    holes.set(holder, [...(holes.get(holder) ?? []), cavity]);
  }
  return bodies.map((body) => {
    const inside = holes.get(body);
    if (!inside) return body;
    // compose() now lazy-unions and can drop inward skins; rebuild their signed mesh instead.
    const meshes = [body, ...inside].map((skin) => skin.getMesh());
    const positions = new Float32Array(meshes.reduce((sum, mesh) => sum + mesh.numVert * 3, 0));
    const indices = new Uint32Array(meshes.reduce((sum, mesh) => sum + mesh.triVerts.length, 0));
    let vertexOffset = 0, indexOffset = 0;
    for (const mesh of meshes) {
      for (let i = 0; i < mesh.numVert; i++) positions.set(mesh.vertProperties.subarray(i * mesh.numProp, i * mesh.numProp + 3), (vertexOffset + i) * 3);
      for (let i = 0; i < mesh.triVerts.length; i++) indices[indexOffset + i] = mesh.triVerts[i] + vertexOffset;
      vertexOffset += mesh.numVert; indexOffset += mesh.triVerts.length;
    }
    const whole = runtime.Manifold.ofMesh(new runtime.Mesh({ numProp: 3, vertProperties: positions, triVerts: indices }));
    created.push(whole);
    return whole;
  });
}

function partGeometry(part: Part) {
  if (!part.geometry) {
    const mesh = part.solid.getMesh();
    const positions = new Float32Array(mesh.numVert * 3);
    for (let i = 0; i < mesh.numVert; i++) positions.set(mesh.vertProperties.subarray(i * mesh.numProp, i * mesh.numProp + 3), i * 3);
    part.geometry = new THREE.BufferGeometry();
    part.geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    part.geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(mesh.triVerts), 1));
    part.bvh = new MeshBVH(part.geometry);
  }
  return part.geometry;
}

export function checkClearanceMeshes(runtime: ManifoldToplevel, meshes: ClearanceMeshInput[], splitParts: boolean): ClearanceResult {
  if (!meshes.length || meshes.length > CLEARANCE_MAX_SOURCES) throw new Error(`Choose between 1 and ${CLEARANCE_MAX_SOURCES} visible solid objects`);
  if (new Set(meshes.map((mesh) => mesh.id)).size !== meshes.length) throw new Error("Clearance source IDs must be unique");
  if (meshes.reduce((sum, mesh) => sum + (mesh.indices?.length ?? 0) / 3, 0) > CLEARANCE_MAX_TRIANGLES) throw new Error(`Clearance checks support at most ${CLEARANCE_MAX_TRIANGLES.toLocaleString()} input triangles. Simplify or check a smaller selection.`);
  if (meshes.reduce((sum, mesh) => sum + (mesh.positions?.length ?? 0), 0) > CLEARANCE_MAX_TRIANGLES * 9) throw new Error("Too many mesh vertices. Simplify or check a smaller selection.");
  const result: ClearanceResult = { parts: [], pairs: [], clearCount: 0, skipped: [] };
  const created: ManifoldSolid[] = [], parts: Part[] = [];
  try {
    for (const input of meshes) {
      try {
        if (input.error) throw new Error(input.error);
        const { positions, indices } = input;
        if (!(positions instanceof Float32Array) || !(indices instanceof Uint32Array) || positions.length < 9 || positions.length % 3 || indices.length < 12 || indices.length % 3 || !positions.every(Number.isFinite) || !indices.every((index) => index < positions.length / 3)) throw new Error("Invalid or empty mesh data");
        const mesh = new runtime.Mesh({ numProp: 3, vertProperties: positions, triVerts: indices, tolerance: 1e-5 });
        mesh.merge();
        const solid = runtime.Manifold.ofMesh(mesh);
        created.push(solid);
        if (solid.status() !== "NoError" || solid.isEmpty() || !(solid.volume() > 0)) throw new Error("Not a valid closed solid; repair the mesh first");
        const pieces = splitParts ? separateParts(runtime, solid, created) : [solid];
        if (parts.length + pieces.length > CLEARANCE_MAX_PARTS) throw new Error(`More than ${CLEARANCE_MAX_PARTS} parts; check a smaller selection`);
        if (pieces.some((piece) => piece.status() !== "NoError" || !(piece.volume() > 0))) throw new Error("Could not reconstruct valid separate parts");
        const sourceParts = pieces.map((piece, index) => ({
          key: `${input.id}:${index}`, id: input.id, name: pieces.length > 1 ? `${input.name} · Part ${index + 1}` : input.name,
          solid: piece, box: piece.boundingBox(),
        }));
        parts.push(...sourceParts);
      } catch (error) {
        result.skipped.push({ id: input.id, name: input.name, reason: error instanceof Error ? error.message : "Could not read solid" });
      }
    }
    result.parts = parts.map(({ key, id, name }) => ({ key, id, name }));
    const identity = new THREE.Matrix4();
    for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++) {
      const a = parts[i], b = parts[j], pair = { a: a.key, b: b.key };
      if (!near(a.box, b.box, CLEARANCE_SEARCH_MM)) { result.clearCount++; continue; }
      if (a.solid.numTri() + b.solid.numTri() > CLEARANCE_PAIR_TRIANGLES) {
        result.pairs.push({ ...pair, kind: "unchecked", reason: `Pair exceeds ${CLEARANCE_PAIR_TRIANGLES.toLocaleString()} triangles` });
        continue;
      }
      try {
        let volume = 0;
        if (near(a.box, b.box, 0)) {
          const common = a.solid.intersect(b.solid);
          try {
            if (common.status() !== "NoError") throw new Error("Solid intersection failed");
            volume = Math.max(0, common.volume());
            if (!Number.isFinite(volume)) throw new Error("Invalid intersection volume");
          } finally { common.delete(); }
        }
        if (volume > 0) {
          result.pairs.push({ ...pair, kind: volume >= 0.01 ? "overlap" : "touching", volumeMm3: volume });
          continue;
        }
        partGeometry(a);
        const geometryB = partGeometry(b);
        const hitA = { point: new THREE.Vector3(), distance: 0, faceIndex: 0 }, hitB = { point: new THREE.Vector3(), distance: 0, faceIndex: 0 };
        const found = a.bvh!.closestPointToGeometry(geometryB, identity, hitA, hitB, 0, CLEARANCE_SEARCH_MM);
        if (!found) { result.clearCount++; continue; }
        if (!Number.isFinite(hitA.distance) || hitA.distance < 0) throw new Error("Invalid surface distance");
        result.pairs.push({ ...pair, kind: hitA.distance < CLEARANCE_TOUCH_MM ? "touching" : "gap", gapMm: hitA.distance, pointA: point(hitA.point), pointB: point(hitB.point) });
      } catch (error) {
        result.pairs.push({ ...pair, kind: "unchecked", reason: error instanceof Error ? error.message : "Measurement failed" });
      }
    }
    return result;
  } finally {
    parts.forEach((part) => part.geometry?.dispose());
    new Set(created).forEach((solid) => solid.delete());
  }
}

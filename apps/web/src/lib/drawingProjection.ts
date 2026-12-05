import * as THREE from "three";
import { MeshBVH } from "three-mesh-bvh";
import type { DrawingPoint, DrawingPoint3 } from "@/lib/drawingSheet";
import { EdgeTable } from "@/lib/edgeTable";
import { GridWelder } from "@/lib/gridWeld";

export type DrawingMesh = { vertices: readonly DrawingPoint3[]; faces: readonly [number, number, number][] };
export type DrawingProjection = {
  lines: { a: DrawingPoint; b: DrawingPoint; hidden: boolean }[];
  anchors: { point: DrawingPoint3; projected: DrawingPoint; depth: number; hidden: boolean }[];
  visiblePath: string; hiddenPath: string;
  center: DrawingPoint3; width: number; height: number;
};
export const MAX_DRAWING_TRIANGLES = 100_000;
export const MAX_DRAWING_EDGES = 12_000;

function rotationMatrix(rotation: DrawingPoint3) {
  return new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rotation.map((angle) => angle * Math.PI / 180) as DrawingPoint3, "XYZ"));
}

export function projectDrawingPoint(point: DrawingPoint3, rotation: DrawingPoint3, center: DrawingPoint3): DrawingPoint {
  const p = new THREE.Vector3(...point).applyMatrix4(rotationMatrix(rotation));
  return [p.x - center[0], center[1] - p.y];
}

/** Orthographic sharp/silhouette edges with bounded, BVH-tested hidden lines.
 * Projection is derived from the actual model mesh and never changes it. */
export function projectDrawingMeshes(meshes: readonly DrawingMesh[], rotation: DrawingPoint3): DrawingProjection {
  const triangleCount = meshes.reduce((sum, mesh) => sum + mesh.faces.length, 0);
  if (!triangleCount) throw new Error("This view has no solid geometry");
  if (triangleCount > MAX_DRAWING_TRIANGLES) throw new Error("Drawing views support up to 100,000 triangles. Choose fewer or simpler objects.");
  if (meshes.reduce((sum, mesh) => sum + mesh.vertices.length, 0) > MAX_DRAWING_TRIANGLES * 3) throw new Error("Drawing source has too many vertices");
  const matrix = rotationMatrix(rotation);
  const points: THREE.Vector3[] = [];
  const originals: DrawingPoint3[] = [];
  const indices: number[] = [];
  // Numeric welding/edge tables adapted from henmedia/layerling, c1ffa83c7177 (AGPL-3.0).
  const welded = new GridWelder(meshes.reduce((sum, mesh) => sum + mesh.vertices.length, 0));
  const edges = new EdgeTable(triangleCount * 3);
  const edgeUses = new Uint32Array(edges.capacity);
  const edgeStart = new Int32Array(edges.capacity), edgeEnd = new Int32Array(edges.capacity);
  const firstNormal = new Int32Array(edges.capacity), secondNormal = new Int32Array(edges.capacity);
  const normals: THREE.Vector3[] = [];
  const edgeOrder: number[] = [];
  const pointId = (point: DrawingPoint3) => {
    if (point.length !== 3 || !point.every(Number.isFinite)) throw new Error("Drawing source contains invalid coordinates");
    const id = welded.id(Math.round(point[0] * 100000), Math.round(point[1] * 100000), Math.round(point[2] * 100000));
    if (!welded.added) return id;
    originals.push([...point]);
    points.push(new THREE.Vector3(...point).applyMatrix4(matrix));
    return id;
  };
  for (const mesh of meshes) {
    const ids = mesh.vertices.map(pointId);
    for (const face of mesh.faces) {
      const [a, b, c] = face.map((index) => ids[index]);
      if (a === undefined || b === undefined || c === undefined) throw new Error("Drawing source contains an invalid triangle");
      const normal = points[b]!.clone().sub(points[a]!).cross(points[c]!.clone().sub(points[a]!));
      if (normal.lengthSq() < 1e-18) continue;
      normal.normalize();
      const normalId = normals.length;
      normals.push(normal);
      indices.push(a, b, c);
      for (const [start, end] of [[a, b], [b, c], [c, a]]) {
        const slot = edges.slot(start!, end!);
        if (edges.added) {
          edgeStart[slot] = start!; edgeEnd[slot] = end!;
          edgeOrder.push(slot);
          firstNormal[slot] = normalId;
        } else if (edgeUses[slot] === 1) secondNormal[slot] = normalId;
        edgeUses[slot]++;
      }
    }
  }
  if (!indices.length) throw new Error("Drawing source contains no usable triangles");
  const bounds = new THREE.Box3().setFromPoints(points);
  const center = bounds.getCenter(new THREE.Vector3()).toArray() as DrawingPoint3;
  const size = bounds.getSize(new THREE.Vector3());
  const project = (p: THREE.Vector3): DrawingPoint => [p.x - center[0], center[1] - p.y];
  const creaseCos = Math.cos(25 * Math.PI / 180);
  const candidates = edgeOrder.filter((slot) => edgeUses[slot] !== 2
    || normals[firstNormal[slot]].dot(normals[secondNormal[slot]]) < creaseCos
    || (Math.max(normals[firstNormal[slot]].z, normals[secondNormal[slot]].z) > 1e-7 && Math.min(normals[firstNormal[slot]].z, normals[secondNormal[slot]].z) < -1e-7));
  if (candidates.length > MAX_DRAWING_EDGES) throw new Error("This view has too many drawing edges. Choose fewer or simpler objects.");
  const geometry = new THREE.BufferGeometry();
  // Keep the BVH near the origin so Float32 storage does not lose small edge
  // detail on parts placed far from the model origin.
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(points.flatMap((point) => [point.x - center[0], point.y - center[1], point.z - center[2]]), 3));
  geometry.setIndex(indices);
  const lines = new Map<string, DrawingProjection["lines"][number]>();
  const anchors: DrawingProjection["anchors"] = [];
  try {
    const bvh = new MeshBVH(geometry, { targetLeafSize: 8 });
    const tolerance = Math.max(0.0001, size.length() * 1e-6);
    const top = bounds.max.z - center[2] + size.length() + 1;
    const ray = new THREE.Ray(new THREE.Vector3(), new THREE.Vector3(0, 0, -1));
    const hidden = (p: THREE.Vector3) => {
      ray.origin.set(p.x - center[0], p.y - center[1], top);
      const hit = bvh.raycastFirst(ray, THREE.DoubleSide);
      return Boolean(hit && hit.distance < top - (p.z - center[2]) - tolerance);
    };
    const add = (a: THREE.Vector3, b: THREE.Vector3, depth = 0) => {
      const p = project(a), q = project(b);
      if (Math.hypot(q[0] - p[0], q[1] - p[1]) < 1e-6) return;
      const visibility = [0.2, 0.5, 0.8].map((t) => hidden(a.clone().lerp(b, t)));
      if (depth < 4 && visibility.some((value) => value !== visibility[0])) {
        const middle = a.clone().lerp(b, 0.5);
        add(a, middle, depth + 1); add(middle, b, depth + 1); return;
      }
      const keys = [p, q].map((point) => point.map((v) => Math.round(v * 100000)).join(",")).sort();
      const key = keys.join(":");
      const isHidden = visibility[1]!;
      if (!lines.has(key) || !isHidden) lines.set(key, { a: p, b: q, hidden: isHidden });
    };
    candidates.forEach((slot) => add(points[edgeStart[slot]]!, points[edgeEnd[slot]]!));
    for (const id of new Set(candidates.flatMap((slot) => [edgeStart[slot], edgeEnd[slot]]))) anchors.push({ point: originals[id]!, projected: project(points[id]!), depth: points[id]!.z, hidden: hidden(points[id]!) });
  } finally { geometry.dispose(); }
  const list = [...lines.values()];
  const path = (hidden: boolean) => list.filter((line) => line.hidden === hidden).map(({ a, b }) => `M ${a.join(" ")} L ${b.join(" ")}`).join(" ");
  return { lines: list, anchors, visiblePath: path(false), hiddenPath: path(true), center, width: size.x, height: size.y };
}

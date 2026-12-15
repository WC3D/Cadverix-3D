import * as THREE from "three";
import type { ModifierFace } from "./layerlingModifierTypes";
import type { PlacementWorkplane } from "./placementWorkplane";

export type PickedSurface = PlacementWorkplane & { triangles?: Float32Array };

// A plane alone cannot distinguish islands or exclude a hole in a face.
export function cadFaceAtPoint(faces: ModifierFace[], plane: PlacementWorkplane) {
  const point = new THREE.Vector3().copy(plane.origin);
  const normal = new THREE.Vector3().copy(plane.normal);
  const triangle = new THREE.Triangle();
  return faces.find(face => {
    const data = face.triangles;
    if (!face.normal || !data || normal.dot(face.normal) < 0.99999) return false;
    const delta = new THREE.Vector3().copy(face.center).sub(point);
    if (Math.abs(delta.dot(face.normal)) > 0.001) return false;
    for (let i = 0; i < data.length; i += 9) {
      triangle.a.fromArray(data, i);
      triangle.b.fromArray(data, i + 3);
      triangle.c.fromArray(data, i + 6);
      if (triangle.containsPoint(point)) return true;
    }
    return false;
  });
}

// Quick face tools also work on meshes without CAD topology. Follow shared
// edges on the hit plane so disconnected surfaces don't light up together.
export function connectedFaceTriangles(mesh: THREE.Mesh, hit: THREE.Face) {
  const { index, attributes: { position } } = mesh.geometry;
  const point = (i: number) => new THREE.Vector3().fromBufferAttribute(position, i);
  const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(hit.normal, point(hit.a));
  const edges = new Map<string, number[]>();
  const triangles: THREE.Vector3[][] = [];
  const keys: string[][] = [];
  let seed = -1;
  for (let i = 0; i < (index?.count ?? position.count); i += 3) {
    const a = index?.getX(i) ?? i;
    const p = point(a);
    if (Math.abs(plane.distanceToPoint(p)) > 1e-5) continue;
    const b = index?.getX(i + 1) ?? i + 1, c = index?.getX(i + 2) ?? i + 2;
    const vertices = [p, point(b), point(c)];
    if (vertices.some(v => Math.abs(plane.distanceToPoint(v)) > 1e-5)) continue;
    const id = triangles.length;
    if (a === hit.a && b === hit.b && c === hit.c) seed = id;
    triangles.push(vertices);
    const ids = vertices.map(v => v.toArray().join(","));
    keys.push(ids.map((v, j) => {
      const other = ids[(j + 1) % 3];
      const key = v < other ? `${v}:${other}` : `${other}:${v}`;
      const owners = edges.get(key) ?? [];
      owners.push(id);
      edges.set(key, owners);
      return key;
    }));
  }
  if (seed < 0) return;
  const connected = new Set([seed]);
  for (const id of connected) {
    for (const key of keys[id]) for (const neighbor of edges.get(key)!) connected.add(neighbor);
  }
  const result = new Float32Array(connected.size * 9);
  let offset = 0;
  for (const id of connected) for (const v of triangles[id]) {
    v.applyMatrix4(mesh.matrixWorld).toArray(result, offset);
    offset += 3;
  }
  return result;
}

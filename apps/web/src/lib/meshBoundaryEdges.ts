// Adapted from henmedia/layerling editorMeshCore.ts, c1ffa83c7177 (AGPL-3.0).
import { EdgeTable } from "@/lib/edgeTable";
import { weldFlatOnGrid } from "@/lib/gridWeld";

export function positionsBoundaryEdges(positions: ArrayLike<number>, tolerance = 0.0005) {
  const triangles = Math.floor(positions.length / 9);
  const { ids } = weldFlatOnGrid(positions, tolerance);
  const table = new EdgeTable(triangles * 3);
  const uses = new Uint8Array(table.capacity);
  const from = new Int32Array(table.capacity), to = new Int32Array(table.capacity);
  const order: number[] = [];
  for (let triangle = 0; triangle < triangles; triangle++) {
    const first = triangle * 3;
    const a = ids[first], b = ids[first + 1], c = ids[first + 2];
    // Collapsed triangles neither cover a gap nor create one.
    if (a === b || b === c || c === a) continue;
    for (let side = 0; side < 3; side++) {
      const start = first + side, end = first + (side + 1) % 3;
      const slot = table.slot(ids[start], ids[end]);
      if (table.added) {
        from[slot] = start;
        to[slot] = end;
        order.push(slot);
        uses[slot] = 1;
      } else uses[slot] = 2;
    }
  }
  const open: { count: number; midpoint: [number, number, number] }[] = [];
  for (const slot of order) {
    if (uses[slot] !== 1) continue;
    const a = from[slot] * 3, b = to[slot] * 3;
    open.push({ count: 1, midpoint: [(positions[a] + positions[b]) / 2, (positions[a + 1] + positions[b + 1]) / 2, (positions[a + 2] + positions[b + 2]) / 2] });
  }
  return open;
}

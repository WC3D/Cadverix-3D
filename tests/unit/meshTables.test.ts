import { describe, expect, it } from "vitest";
import { EdgeTable } from "@/lib/edgeTable";
import { GridWelder, weldFlatOnGrid } from "@/lib/gridWeld";
import { positionsBoundaryEdges } from "@/lib/meshBoundaryEdges";

describe("numeric mesh tables", () => {
  it("preserves string-key rounding, first-seen order, large coordinates and signed zero", () => {
    const positions = [-0, 0, 0, 0, -0, 0, 1e12, -1e12, 0, 0.00025, -0.00025, 0];
    for (let i = 0; i < 1000; i++) positions.push(Math.sin(i) * 7, Math.cos(i) * 7, i % 5);
    for (const step of [0.0005, 0.1, 3]) {
      const reference = new Map<string, number>();
      const expected: number[] = [];
      for (let i = 0; i < positions.length; i += 3) {
        const key = positions.slice(i, i + 3).map((v) => Math.round(v / step)).join(",");
        if (!reference.has(key)) reference.set(key, reference.size);
        expected.push(reference.get(key)!);
      }
      const actual = weldFlatOnGrid(positions, step);
      expect([...actual.ids]).toEqual(expected);
      expect(actual.count).toBe(reference.size);
    }
  });

  it("keeps exceptional coordinates and large integer triples distinct", () => {
    const welder = new GridWelder(4);
    expect(welder.id(-0, NaN, Infinity)).toBe(0);
    expect(welder.id(0, NaN, Infinity)).toBe(0);
    expect(welder.added).toBe(false);
    expect(welder.id(2 ** 40, 0, 0)).toBe(1);
    expect(welder.id(2 ** 40 + 1, 0, 0)).toBe(2);
    expect(welder.added).toBe(true);
  });

  it("keeps reversed edges together even across hash collisions", () => {
    const table = new EdgeTable(1000), slots = new Set<number>();
    for (let i = 0; i < 1000; i++) {
      const slot = table.slot(i, i + 1);
      expect(table.added).toBe(true);
      slots.add(slot);
      expect(table.slot(i + 1, i)).toBe(slot);
      expect(table.added).toBe(false);
    }
    expect(slots.size).toBe(1000);
  });

  it("retains open-edge order and ignores collapsed triangles", () => {
    const square = [0, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 0, 1, 0, 1, 0, 0, 1];
    expect(positionsBoundaryEdges(square)).toEqual([
      { count: 1, midpoint: [0.5, 0, 0] }, { count: 1, midpoint: [1, 0, 0.5] },
      { count: 1, midpoint: [0.5, 0, 1] }, { count: 1, midpoint: [0, 0, 0.5] },
    ]);
    expect(positionsBoundaryEdges([...square, 0, 0, 0, 0, 0, 0, 1, 0, 0])).toEqual(positionsBoundaryEdges(square));
    expect(positionsBoundaryEdges([...square, ...square])).toEqual([]);
    expect(positionsBoundaryEdges([])).toEqual([]);
  });
});

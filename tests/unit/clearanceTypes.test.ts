import { expect, it } from "vitest";
import { clearancePairStatus, clearanceSources, validClearanceThreshold } from "@/lib/clearanceTypes";
import type { WorkplaneShape } from "@/types/sketchforge";

const box: WorkplaneShape = { id: "box", name: "Box", kind: "box", color: "#ff0000", x: 0, z: 0, elevation: 0, width: 20, depth: 20, height: 20, size: 20, rotation: 0 };
it("checks visible solids including locked bodies, but not cutters or reference objects", () => {
  const shapes = [box, { ...box, id: "locked", locked: true }, { ...box, id: "hidden", hidden: true },
    { ...box, id: "hole", hole: true }, { ...box, id: "sketch", kind: "sketchProfile" as const },
    { ...box, id: "plane", kind: "constructionPlane" as const }];
  expect(clearanceSources(shapes, [], "visible").map(({ id }) => id)).toEqual(["box", "locked"]);
  expect(clearanceSources(shapes, ["locked", "hole", "hidden"], "selection").map(({ id }) => id)).toEqual(["locked"]);
  expect(clearanceSources(shapes, [], "selection")).toEqual([]);
});
it("validates thresholds over the complete measured search range", () => {
  for (const value of [0.01, 0.3, 5]) expect(validClearanceThreshold(value)).toBe(true);
  for (const value of [0, -1, NaN, Infinity, 5.001]) expect(validClearanceThreshold(value)).toBe(false);
});
it("reclassifies gaps without hiding overlaps, touching or unchecked pairs", () => {
  const pair = { a: "a", b: "b", kind: "gap" as const, gapMm: 0.3 };
  expect(clearancePairStatus(pair, 0.4)).toBe("Too tight");
  expect(clearancePairStatus(pair, 0.3)).toBe("Enough gap");
  expect(clearancePairStatus({ ...pair, kind: "overlap" }, 0.01)).toBe("Overlap");
  expect(clearancePairStatus({ ...pair, kind: "touching" }, 0.01)).toBe("Touching");
  expect(clearancePairStatus({ ...pair, kind: "unchecked" }, 5)).toBe("Unchecked");
});

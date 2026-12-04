import { afterAll, beforeAll, describe, expect, it } from "vitest";
import Module, { type ManifoldToplevel } from "manifold-3d";
import { checkClearanceMeshes } from "@/lib/clearanceCheck";
import { CLEARANCE_MAX_TRIANGLES, type ClearanceMeshInput } from "@/lib/clearanceTypes";
import type { ManifoldSolid } from "@/lib/manifoldSplit";
import { articulateSolid } from "@/lib/flexiJoints";
import { MODIFIER_DEFAULTS } from "@/lib/layerlingModifierTypes";

describe("clearance checks against real meshes", () => {
  let runtime: ManifoldToplevel;
  const created: ManifoldSolid[] = [];
  const keep = (solid: ManifoldSolid) => { created.push(solid); return solid; };
  beforeAll(async () => { runtime = await Module(); runtime.setup(); });
  afterAll(() => new Set(created).forEach((solid) => solid.delete()));
  function input(id: string, solid: ManifoldSolid): ClearanceMeshInput {
    const mesh = solid.getMesh(), positions = new Float32Array(mesh.numVert * 3);
    for (let i = 0; i < mesh.numVert; i++) positions.set(mesh.vertProperties.subarray(i * mesh.numProp, i * mesh.numProp + 3), i * 3);
    return { id, name: id, positions, indices: new Uint32Array(mesh.triVerts) };
  }
  const cube = () => keep(runtime.Manifold.cube([10, 10, 10]));

  it.each([[-2, "overlap"], [-0.00001, "touching"], [0, "touching"], [0.0005, "touching"], [0.2, "gap"], [2, "gap"], [8, "clear"]])("measures a %s mm edge gap as %s", (gap, kind) => {
    const a = cube(), b = keep(cube().translate([10 + Number(gap), 0, 0]));
    const inputs = [input("a", a), input("b", b)], before = inputs[0].positions!.slice();
    const result = checkClearanceMeshes(runtime, inputs, true);
    expect(result.skipped).toEqual([]);
    expect(result.parts).toHaveLength(2);
    if (kind === "clear") { expect(result.clearCount).toBe(1); expect(result.pairs).toEqual([]); }
    else {
      expect(result.pairs[0].kind).toBe(kind);
      if (kind === "gap") expect(result.pairs[0].gapMm).toBeCloseTo(Number(gap), 4);
      if (kind === "overlap") expect(result.pairs[0].volumeMm3).toBeCloseTo(200, 4);
    }
    expect(inputs[0].positions).toEqual(before);
    expect(a.volume()).toBeCloseTo(1000);
  });

  it("detects contained material even when its surfaces do not intersect", () => {
    const result = checkClearanceMeshes(runtime, [input("outer", cube()), input("inner", keep(keep(runtime.Manifold.cube([2, 2, 2])).translate([4, 4, 4])))], true);
    expect(result.pairs[0].kind).toBe("overlap");
    expect(result.pairs[0].volumeMm3).toBeCloseTo(8);
  });
  it("measures transformed surfaces rather than axis-aligned box gaps", () => {
    const a = keep(cube().rotate([0, 37, 0]));
    const b = keep(keep(cube().translate([10.2, 0, 0])).rotate([0, 37, 0]));
    const result = checkClearanceMeshes(runtime, [input("a", a), input("b", b)], true);
    expect(result.pairs[0].kind).toBe("gap");
    expect(result.pairs[0].gapMm).toBeCloseTo(0.2, 4);
  });
  it("measures gaps between layers using scene Y as the height axis", () => {
    const result = checkClearanceMeshes(runtime, [input("a", cube()), input("b", keep(cube().translate([0, 10.2, 0])))], true);
    const pair = result.pairs[0];
    expect(pair.kind).toBe("gap");
    expect(pair.gapMm).toBeCloseTo(0.2, 4);
    expect(Math.abs(pair.pointB![1] - pair.pointA![1])).toBeCloseTo(0.2, 4);
  });
  it("checks the existing print-in-place flexi links without false overlaps", () => {
    const source = keep(runtime.Manifold.cube([90, 8, 24]));
    const { links } = articulateSolid(runtime, source, { ...MODIFIER_DEFAULTS.flexi, joints: 2 });
    created.push(...links);
    const result = checkClearanceMeshes(runtime, links.map((link, index) => input(`link-${index}`, link)), true);
    expect(result.parts).toHaveLength(3);
    expect(result.skipped).toEqual([]);
    expect(result.pairs.length).toBeGreaterThan(0);
    expect(result.pairs.every((pair) => pair.kind === "gap")).toBe(true);
  });
  it("retains cavity walls when separating a body inside a hollow body", () => {
    const outer = keep(runtime.Manifold.cube([20, 20, 20]));
    const cavity = keep(keep(runtime.Manifold.cube([16, 16, 16])).translate([2, 2, 2]));
    const shell = keep(outer.subtract(cavity)), inner = keep(cube().translate([5, 5, 5]));
    const assembly = keep(runtime.Manifold.union([shell, inner]));
    const source = input("assembly", assembly);
    const result = checkClearanceMeshes(runtime, [source], true);
    expect(result.skipped).toEqual([]);
    expect(result.parts).toHaveLength(2);
    expect(result.pairs[0].kind).toBe("gap");
    expect(result.pairs[0].gapMm).toBeCloseTo(3);
    const unsplit = checkClearanceMeshes(runtime, [source], false);
    expect(unsplit.parts).toHaveLength(1);
    expect(unsplit.pairs).toEqual([]);
  });
  it("reports malformed and open meshes instead of treating them as clear", () => {
    const closed = input("closed", cube());
    const open = { ...input("open", cube()), indices: closed.indices!.slice(3) };
    const badIndex = { ...input("bad-index", cube()), indices: new Uint32Array(closed.indices!) }; badIndex.indices[0] = 1e9;
    const badVertex = { ...input("bad-vertex", cube()), positions: new Float32Array(closed.positions!) }; badVertex.positions[0] = NaN;
    const result = checkClearanceMeshes(runtime, [closed, open, badIndex, badVertex], true);
    expect(result.parts).toHaveLength(1);
    expect(result.skipped.map(({ id }) => id)).toEqual(["open", "bad-index", "bad-vertex"]);
    expect(result.clearCount).toBe(0);
  });
  it("reports oversized nearby pairs as unchecked", () => {
    const dense = keep(cube().refine(100));
    expect(dense.numTri()).toBeGreaterThan(100_000);
    const result = checkClearanceMeshes(runtime, [input("dense", dense), input("nearby", keep(cube().translate([10.2, 0, 0])))], true);
    expect(result.pairs[0].kind).toBe("unchecked");
    expect(result.clearCount).toBe(0);
  });
  it("bounds source count, triangle budget and duplicate IDs before kernel work", () => {
    const source = input("a", cube());
    expect(() => checkClearanceMeshes(runtime, [], true)).toThrow("between 1 and 64");
    expect(() => checkClearanceMeshes(runtime, Array.from({ length: 65 }, (_, index) => ({ ...source, id: `${index}` })), true)).toThrow("between 1 and 64");
    expect(() => checkClearanceMeshes(runtime, [source, source], true)).toThrow("unique");
    expect(() => checkClearanceMeshes(runtime, [{ ...source, indices: new Uint32Array(CLEARANCE_MAX_TRIANGLES * 3 + 3) }], true)).toThrow("input triangles");
  });
  it("reports an object exceeding the separated-part budget as skipped", () => {
    const bodies = Array.from({ length: 65 }, (_, index) => keep(cube().translate([index * 20, 0, 0])));
    const result = checkClearanceMeshes(runtime, [input("many-parts", keep(runtime.Manifold.union(bodies)))], true);
    expect(result.parts).toEqual([]);
    expect(result.skipped[0].reason).toContain("Too many disconnected parts");
    expect(result.clearCount).toBe(0);
  });
});

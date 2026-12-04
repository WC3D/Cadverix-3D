import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import Module, { type ManifoldToplevel } from "manifold-3d";
import { createPracticalShapeGeometry } from "@/lib/practicalShapeGeometry";
import { makeShapeFromAsset, toolbarShapeAssets } from "@/lib/shapeCatalog";
import { canonicalizeShape } from "@/lib/workplaneShapes";
import type { ManifoldSolid } from "@/lib/manifoldSplit";
import type { WorkplaneShape } from "@/types/sketchforge";

vi.mock("@/lib/brepKernel", async () => {
  const brep = await import("brepjs"), { OcctKernel } = await import("occt-wasm");
  const wasm = join(dirname(fileURLToPath(import.meta.resolve("occt-wasm"))), "occt-wasm.wasm");
  let ready: Promise<typeof brep> | undefined;
  return { loadBrepWithOcct: () => ready ??= (async () => {
    brep.registerKernel("occt-wasm", brep.OcctWasmAdapter.fromKernel(await OcctKernel.init({ wasm })));
    return brep;
  })() };
});

describe("Gridfinity and print-in-place hinge kernels", () => {
  let runtime: ManifoldToplevel;
  const made: ManifoldSolid[] = [], keep = (s: ManifoldSolid) => { made.push(s); return s; };
  const source = (kind: "gridfinity" | "hinge", patch: Partial<WorkplaneShape> = {}) => canonicalizeShape({ ...makeShapeFromAsset(toolbarShapeAssets.find((a) => a.kind === kind)!), ...patch });
  beforeAll(async () => { runtime = await Module(); runtime.setup(); });
  afterAll(() => new Set(made).forEach((s) => s.delete()));
  function solid(shape: WorkplaneShape) {
    const geometry = createPracticalShapeGeometry(shape, runtime), p = geometry.getAttribute("position");
    expect(Array.from(p.array).every(Number.isFinite)).toBe(true);
    const mesh = new runtime.Mesh({ numProp: 3, vertProperties: new Float32Array(p.array), triVerts: geometry.index ? new Uint32Array(geometry.index.array) : Uint32Array.from({ length: p.count }, (_, i) => i), tolerance: 1e-5 });
    mesh.merge(); const result = keep(runtime.Manifold.ofMesh(mesh)); geometry.dispose();
    expect(result.status()).toBe("NoError"); expect(result.volume()).toBeGreaterThan(0); return result;
  }
  it.each([
    { kind: "gridfinity" as const },
    { kind: "gridfinity" as const, gridfinityType: "baseplate" as const },
    { kind: "gridfinity" as const, gridfinityMagnets: true },
    { kind: "gridfinity" as const, gridfinityLip: false, gridfinityWallThickness: 1.75 },
    { kind: "hinge" as const },
  ])("makes closed, correctly sized geometry for %j", (patch) => {
    const shape = source(patch.kind, patch), body = solid(shape), box = body.boundingBox();
    expect(box.max[0] - box.min[0]).toBeCloseTo(shape.width, 3);
    expect(box.max[1] - box.min[1]).toBeCloseTo(shape.height, 3);
    expect(box.max[2] - box.min[2]).toBeCloseTo(shape.depth, 3);
    expect(box.min[1]).toBeCloseTo(0, 4);
    const pieces = body.decompose(); made.push(...pieces);
    expect(pieces.length).toBe(shape.kind === "hinge" ? 2 : 1);
  });
  it("fits the bin feet into their baseplate and stacks bins without overlap", () => {
    const bin = solid(source("gridfinity")), plate = solid(source("gridfinity", { gridfinityType: "baseplate" }));
    expect(keep(plate.intersect(keep(bin.translate([0, 0.25, 0])))).volume()).toBeLessThan(0.001);
    expect(keep(bin.intersect(keep(bin.translate([0, 21 - 0.35, 0])))).volume()).toBeLessThan(0.001);
  });
  it("keeps both hinge leaves separate through a half turn", () => {
    const pieces = solid(source("hinge")).decompose(); made.push(...pieces);
    expect(pieces).toHaveLength(2);
    const b = pieces.find((part) => { const box = part.boundingBox(); return box.max[2] > -box.min[2]; })!, a = pieces.find((part) => part !== b)!;
    // Negative X rotation lifts the +Z leaf off the build plate towards the other leaf.
    for (const angle of [0, -45, -90, -180]) {
      const turned = keep(keep(keep(b.translate([0, -4, 0])).rotate([angle, 0, 0])).translate([0, 4, 0]));
      expect(keep(a.intersect(turned)).volume(), `fold angle ${angle}`).toBeLessThan(0.001);
    }
  });
  it.each(["gridfinity", "hinge"] as const)("round-trips %s as native STEP consistent with its mesh", async (kind) => {
    const brep = await (await import("@/lib/brepKernel")).loadBrepWithOcct();
    const { exportShapesToStep } = await import("@/lib/stepExport");
    const shape = source(kind), expected = solid(shape).volume(), result = await exportShapesToStep([shape]);
    expect(result.skipped).toEqual([]);
    const restored = brep.unwrap(await brep.importSTEP(result.blob));
    const ratio = brep.unwrap(brep.measureVolume(restored)) / expected;
    expect(ratio).toBeGreaterThan(0.985); expect(ratio).toBeLessThan(1.015);
    expect(brep.getSolids(restored).length).toBe(kind === "hinge" ? 2 : 1);
    expect(await result.blob.text()).not.toContain("FACETED_BREP");
  });
});

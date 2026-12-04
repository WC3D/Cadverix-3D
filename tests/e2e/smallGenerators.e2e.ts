import { beforeAll, describe, expect, it, vi } from "vitest";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import Module, { type ManifoldToplevel } from "manifold-3d";
import type { BufferGeometry } from "three";
import { createFlatSpringGeometry } from "@/lib/flatSpringGeometry";
import { createFinishingWasherGeometry } from "@/lib/finishingWasherGeometry";
import { createScrewHoleGeometry, screwHoleProfile } from "@/lib/screwHoleGeometry";
import { createPracticalShapeGeometry } from "@/lib/practicalShapeGeometry";
import { createEnclosureGeometry } from "@/lib/enclosureGeometry";
import { createHirthGeometry } from "@/lib/mechanicalGeometry";
import { createProfileGeneratorGeometry } from "@/lib/profileGeneratorGeometry";
import { makeShapeFromAsset, toolbarShapeAssets } from "@/lib/shapeCatalog";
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

export const part = (kind: WorkplaneShape["kind"], patch: Partial<WorkplaneShape> = {}) => ({ ...makeShapeFromAsset(toolbarShapeAssets.find((a) => a.kind === kind)!), hole: false, ...patch });
describe("small generators and advanced profiles", () => {
  let runtime: ManifoldToplevel;
  beforeAll(async () => { runtime = await Module(); runtime.setup(); });
  function checkedVolume(geometry: BufferGeometry) {
    try {
      const p = geometry.getAttribute("position"), mesh = new runtime.Mesh({ numProp: 3, vertProperties: new Float32Array(p.array), triVerts: geometry.index ? new Uint32Array(geometry.index.array) : Uint32Array.from({ length: p.count }, (_, i) => i), tolerance: 1e-5 });
      mesh.merge(); const solid = runtime.Manifold.ofMesh(mesh);
      try { expect(solid.status()).toBe("NoError"); expect(solid.volume()).toBeGreaterThan(0); return solid.volume(); } finally { solid.delete(); }
    } finally { geometry.dispose(); }
  }
  const cases = [
    part("doubleCountersink"), part("doubleCountersink", { height: 1 }),
    part("finishingWasher"), part("finishingWasher", { screwHoleHeadDepth: 0 }),
    part("flatSpring"), part("flatSpring", { springTurns: 1 }), part("flatSpring", { springTurns: 30 }),
    part("ruler", { width: 20 }),
    part("rib", { ribFoot: true, depth: 6, ribThickness: 1.6 }),
    part("rib", { ribFoot: true, depth: 6, ribTop: "round" }),
    part("hirth", { hirthSteepFlank: 75 }), part("hirth", { hirthSteepFlank: 89, hirthReverse: true }),
    part("loft"), part("loft", { loftBottom: "round", loftTop: "rectangle", width: 50, depth: 30, loftTopWidth: 30, loftTopDepth: 15 }),
    part("vase"), part("vase", { width: 30, depth: 20, height: 5, vaseWall: 20, vaseBase: 20 }),
    part("tag"), part("tag", { text: "BOB", tagIcon: "heart" }), part("tag", { text: "", tagIcon: "star" }),
    part("tag", { text: "ALICE", width: 25, tagIcon: "star" }),
    part("qrCode", { text: "https://example.com" }),
    part("gridfinity", { gridfinityCompartmentsX: 3, gridfinityCompartmentsZ: 2 }),
    part("hinge", { hingeScrewHoles: 3, hingeScrewDiameter: 3.4 }),
  ];
  it.each(cases.map((s) => [JSON.stringify({ kind: s.kind, turns: s.springTurns, height: s.height, angle: s.hirthSteepFlank, reverse: s.hirthReverse, top: s.ribTop, seat: s.screwHoleHeadDepth }), s] as const))("makes closed mesh and native STEP for %s", async (_, shape) => {
    const brep = await (await import("@/lib/brepKernel")).loadBrepWithOcct(), { exportShapesToStep } = await import("@/lib/stepExport");
    const mesh = shape.kind === "flatSpring" ? createFlatSpringGeometry(shape)
      : shape.kind === "loft" || shape.kind === "vase" ? createProfileGeneratorGeometry(shape)
      : shape.kind === "finishingWasher" ? createFinishingWasherGeometry(shape)
      : ["ruler", "tag", "qrCode", "gridfinity", "hinge"].includes(shape.kind) ? createPracticalShapeGeometry(shape, runtime)
      : shape.kind === "rib" ? createEnclosureGeometry(shape)
      : shape.kind === "hirth" ? createHirthGeometry(shape)
      : createScrewHoleGeometry({ ...shape, kind: "doubleCountersink" });
    const volume = checkedVolume(mesh), exported = await exportShapesToStep([shape]);
    expect(exported.skipped).toEqual([]);
    const restored = brep.unwrap(await brep.importSTEP(exported.blob));
    expect(brep.isValid(restored)).toBe(true);
    expect(brep.unwrap(brep.measureVolume(restored)) / volume).toBeCloseTo(1, 2);
    expect(await exported.blob.text()).not.toContain("FACETED_BREP");
  });
  it("keeps the short double sink symmetric and at its requested angle", () => {
    const p = screwHoleProfile({ kind: "doubleCountersink", width: 6.6, height: 1, screwHoleAngle: 90 });
    expect(p).toHaveLength(3); expect(p[0].r).toBe(p[2].r); expect(p[1].r).toBeCloseTo(2.8);
  });
});

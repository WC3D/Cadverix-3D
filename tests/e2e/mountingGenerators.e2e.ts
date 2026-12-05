import { beforeAll, expect, it } from "vitest";
import Module, { type ManifoldToplevel } from "manifold-3d";
import * as brep from "brepjs";
import { OcctKernel } from "occt-wasm";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createPracticalShapeGeometry } from "@/lib/practicalShapeGeometry";
import { buildNativeStepShape } from "@/lib/nativeStepShapes";
import { makeShapeFromAsset, toolbarShapeAssets } from "@/lib/shapeCatalog";
import { latchDimensions } from "@/lib/mountingGenerators";
import type { WorkplaneShape } from "@/types/sketchforge";

let runtime: ManifoldToplevel;
beforeAll(async () => {
  runtime = await Module(); runtime.setup();
  const wasm = join(dirname(fileURLToPath(import.meta.resolve("occt-wasm"))), "occt-wasm.wasm");
  brep.registerKernel("occt-wasm", brep.OcctWasmAdapter.fromKernel(await OcctKernel.init({ wasm })));
});
const part = (kind: "skadis" | "latch", fields: Partial<WorkplaneShape> = {}) => {
  const shape = { ...makeShapeFromAsset(toolbarShapeAssets.find((a) => a.kind === kind)!), ...fields };
  return kind === "latch" ? { ...shape, ...latchDimensions(shape) } : shape;
};
const cases = [
  part("skadis"), part("skadis", { skadisFillet: 0 }), part("skadis", { width: 90, height: 90 }),
  part("skadis", { width: 5, height: 13, skadisFillet: 0 }), part("skadis", { skadisClearance: 1, skadisFillet: 2, depth: 14 }),
  part("latch"), part("latch", { latchPart: "pins" }), part("latch", { latchPart: "clip" }),
  part("latch", { latchWidth: 6, latchGrip: 1 }), part("latch", { latchWidth: 30, latchGrip: 0.05, latchSpacing: 80 }),
];
const stretched = part("latch");
cases.push({ ...stretched, width: stretched.width * 1.4, depth: stretched.depth * 0.9, height: stretched.height * 0.7 });
it.each(cases.map((s, i) => [i, s] as const))("makes printable mesh and matching native CAD for mounting case %s", async (_, shape) => {
  const geometry = createPracticalShapeGeometry(shape, runtime);
  let meshSolid: ReturnType<ManifoldToplevel["Manifold"]["ofMesh"]> | undefined;
  try {
    const p = geometry.getAttribute("position");
    const mesh = new runtime.Mesh({ numProp: 3, vertProperties: new Float32Array(p.array), triVerts: geometry.index ? new Uint32Array(geometry.index.array) : Uint32Array.from({ length: p.count }, (_, i) => i), tolerance: 1e-5 });
    mesh.merge();
    meshSolid = runtime.Manifold.ofMesh(mesh);
    expect(meshSolid.status()).toBe("NoError");
    expect(meshSolid.volume()).toBeGreaterThan(0);
    const components = meshSolid.decompose();
    expect(components.length).toBe(shape.kind === "skadis" || shape.latchPart === "clip" ? 1 : shape.latchPart === "pins" ? 2 : 3);
    components.forEach((c) => c.delete());
    const body = buildNativeStepShape(brep, shape);
    expect(brep.isValid(body)).toBe(true);
    expect(brep.unwrap(brep.measureVolume(body)) / meshSolid.volume()).toBeCloseTo(1, 2);
    const exported = brep.unwrap(brep.exportSTEP(body));
    const restored = brep.unwrap(await brep.importSTEP(exported));
    expect(brep.unwrap(brep.measureVolume(restored)) / meshSolid.volume()).toBeCloseTo(1, 2);
    expect(await exported.text()).not.toContain("FACETED_BREP");
  } finally { meshSolid?.delete(); geometry.dispose(); }
});

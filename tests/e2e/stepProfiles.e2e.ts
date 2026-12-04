import { beforeAll, describe, expect, it, vi } from "vitest";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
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

let brep: typeof import("brepjs");
beforeAll(async () => { brep = await (await import("@/lib/brepKernel")).loadBrepWithOcct(); });
const part = (kind: WorkplaneShape["kind"], patch: Partial<WorkplaneShape> = {}) => ({ ...makeShapeFromAsset(toolbarShapeAssets.find((a) => a.kind === kind)!), hole: false, ...patch });

describe("native STEP profiles", () => {
  it.each(["roundedBox", "ellipse", "slot", "tube", "counterbore", "countersink", "dovetail", "roundRoof", "halfSphere", "torus", "wedge"] as const)("exports %s with a valid solid and conserved volume", async (kind) => {
    const { buildNativeStepShape } = await import("@/lib/nativeStepShapes"), { exportShapesToStep } = await import("@/lib/stepExport");
    const source = part(kind), body = buildNativeStepShape(brep, source);
    expect(brep.isValid(body)).toBe(true);
    const expected = brep.unwrap(brep.measureVolume(body));
    expect(expected).toBeGreaterThan(0);
    const box = brep.getBounds(body);
    expect(box.yMin).toBeCloseTo(0, 4); expect(box.yMax).toBeCloseTo(source.height, 4);
    const result = await exportShapesToStep([source]);
    expect(result.skipped).toEqual([]);
    const restored = brep.unwrap(await brep.importSTEP(result.blob));
    expect(brep.unwrap(brep.measureVolume(restored)) / expected).toBeCloseTo(1, 3);
    expect(await result.blob.text()).not.toContain("FACETED_BREP");
  });
  it.each([[30, 20], [20, 30]])("preserves oval tube walls and volume at %s × %s", async (width, depth) => {
    const { buildNativeStepShape } = await import("@/lib/nativeStepShapes");
    const body = buildNativeStepShape(brep, part("tube", { width, depth, height: 10, bevel: 2 }));
    const expected = Math.PI / 4 * (width * depth - (width - 4) * (depth - 4)) * 10;
    expect(brep.unwrap(brep.measureVolume(body))).toBeCloseTo(expected, 3);
    const box = brep.getBounds(body);
    expect(box.xMax - box.xMin).toBeCloseTo(width, 4); expect(box.zMax - box.zMin).toBeCloseTo(depth, 4);
  });
  it("keeps circular arcs in a rounded box rather than extruding a sampled polygon", async () => {
    const { buildNativeStepShape } = await import("@/lib/nativeStepShapes");
    const body = buildNativeStepShape(brep, part("roundedBox", { width: 40, depth: 30, height: 20, cornerFillet: 5 }));
    expect(brep.unwrap(brep.measureVolume(body))).toBeCloseTo((40 * 30 - (4 - Math.PI) * 25) * 20, 3);
  });
  it("rejects an unimplemented top/bottom fillet instead of dropping it", async () => {
    const { exportShapesToStep } = await import("@/lib/stepExport");
    await expect(exportShapesToStep([part("roundedBox", { topBottomFillet: 2 })])).rejects.toThrow(/fillet was not omitted/);
  });
});

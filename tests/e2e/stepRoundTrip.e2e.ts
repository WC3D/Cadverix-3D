import { beforeAll, describe, expect, it, vi } from "vitest";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import type { WorkplaneShape } from "@/types/sketchforge";
import type { BufferGeometry } from "three";

// Drive the REAL exporter/importer against the REAL OpenCascade kernel, loaded
// from node_modules instead of the browser-only /occt/ URL. Everything else in
// stepExport.ts / stepImport.ts runs unmodified.
vi.mock("@/lib/brepKernel", async () => {
  const brep = await import("brepjs");
  const { OcctKernel } = await import("occt-wasm");
  const wasm = join(dirname(fileURLToPath(import.meta.resolve("occt-wasm"))), "occt-wasm.wasm");
  let ready: Promise<typeof brep> | null = null;
  return {
    loadBrepWithOcct: () =>
      (ready ??= (async () => {
        const kernel = await OcctKernel.init({ wasm });
        brep.registerKernel("occt-wasm", brep.OcctWasmAdapter.fromKernel(kernel));
        return brep;
      })()),
  };
});

let brep: typeof import("brepjs");
let exportShapesToStep: typeof import("@/lib/stepExport").exportShapesToStep;
let importedShapeFromStep: typeof import("@/lib/stepImport").importedShapeFromStep;

beforeAll(async () => {
  brep = await import("brepjs");
  ({ exportShapesToStep } = await import("@/lib/stepExport"));
  ({ importedShapeFromStep } = await import("@/lib/stepImport"));
  // Warm the kernel via the mocked loader so brepjs has a registered kernel for
  // the re-import assertions below.
  const { loadBrepWithOcct } = await import("@/lib/brepKernel");
  await loadBrepWithOcct();
});

function shape(overrides: Partial<WorkplaneShape>): WorkplaneShape {
  return {
    id: Math.random().toString(36).slice(2),
    name: "Shape",
    kind: "box",
    color: "#0098c7",
    x: 0,
    z: 0,
    size: 10,
    width: 10,
    depth: 10,
    height: 10,
    rotation: 0,
    ...overrides,
  };
}

async function reimportVolume(blob: Blob): Promise<number> {
  const r = await brep.importSTEP(blob);
  if (!r.ok) throw new Error(`reimport failed: ${String(r.error?.message ?? r.error)}`);
  const v = brep.measureVolume(r.value);
  if (!v.ok) throw new Error("measureVolume failed");
  return v.value;
}

const PI = Math.PI;
const near = (a: number, b: number, relTol = 0.01) => Math.abs(a - b) <= relTol * Math.abs(b) + 1e-6;

function meshVolume(geometry: BufferGeometry) {
  const mesh = geometry.index ? geometry.toNonIndexed() : geometry, p = mesh.getAttribute("position");
  let volume = 0;
  for (let i = 0; i < p.count; i += 3) volume += (p.getX(i) * (p.getY(i + 1) * p.getZ(i + 2) - p.getZ(i + 1) * p.getY(i + 2)) + p.getY(i) * (p.getZ(i + 1) * p.getX(i + 2) - p.getX(i + 1) * p.getZ(i + 2)) + p.getZ(i) * (p.getX(i + 1) * p.getY(i + 2) - p.getY(i + 1) * p.getX(i + 2))) / 6;
  mesh.dispose(); if (mesh !== geometry) geometry.dispose();
  return volume;
}

describe("STEP export round-trip (real OCCT kernel)", () => {
  it("fuses face-adjacent cylinders into one solid", () => {
    const a = brep.cylinder(8, 1, { axis: [0, 1, 0] });
    const b = brep.cylinder(6, 7, { axis: [0, 1, 0], at: [0, 1, 0] });
    const joined = brep.unwrap(brep.fuseAll([a, b]));
    expect(brep.getSolids(joined)).toHaveLength(1);
  });
  it.each(["curvedCone", "paraboloid", "screwBoss", "snapFit", "rib", "port", "pulley", "hirth", "knurl"] as const)("round-trips native %s as a valid CAD solid", async (kind) => {
    const { makeShapeFromAsset, toolbarShapeAssets } = await import("@/lib/shapeCatalog");
    const part = makeShapeFromAsset(toolbarShapeAssets.find((asset) => asset.kind === kind)!);
    part.hole = false;
    const { buildNativeStepShape } = await import("@/lib/nativeStepShapes");
    const expected = brep.unwrap(brep.measureVolume(buildNativeStepShape(brep, part)));
    const { createCurvedPrimitiveGeometry } = await import("@/lib/curvedPrimitives");
    const { createEnclosureGeometry } = await import("@/lib/enclosureGeometry");
    const { createPulleyGeometry } = await import("@/lib/pulleyGeometry");
    const { createHirthGeometry, createKnurlGeometry } = await import("@/lib/mechanicalGeometry");
    const geometry = kind === "curvedCone" || kind === "paraboloid" ? createCurvedPrimitiveGeometry(part) : kind === "pulley" ? createPulleyGeometry(part) : kind === "hirth" ? createHirthGeometry(part) : kind === "knurl" ? createKnurlGeometry(part) : createEnclosureGeometry(part);
    const ratio = meshVolume(geometry) / expected;
    expect(ratio).toBeGreaterThan(0.985);
    expect(ratio).toBeLessThan(1.015);
    const result = await exportShapesToStep([part]);
    expect(result.skipped).toEqual([]);
    expect(result.exportedCount).toBe(1);
    expect(near(await reimportVolume(result.blob), expected, 0.001)).toBe(true);
  });
  it("rejects diamond knurls without attempting a slow CAD sweep", async () => {
    const { makeShapeFromAsset, toolbarShapeAssets } = await import("@/lib/shapeCatalog");
    const { buildNativeStepShape } = await import("@/lib/nativeStepShapes");
    const part = { ...makeShapeFromAsset(toolbarShapeAssets.find((asset) => asset.kind === "knurl")!), knurlPattern: "diamond" as const };
    const noKernel = new Proxy({} as typeof brep, { get: () => { throw new Error("CAD kernel was accessed"); } });
    expect(() => buildNativeStepShape(noKernel, part)).toThrow(/Diamond knurls are mesh-only/);
    await expect(exportShapesToStep([part])).rejects.toThrow(/Diamond knurls are mesh-only/);
  });
  it("cuts a native connector opening from its surrounding body", async () => {
    const body = shape({ width: 40, height: 30, depth: 4 });
    const hole = shape({ kind: "port", width: 10, height: 8, depth: 6, hole: true });
    const { buildNativeStepShape } = await import("@/lib/nativeStepShapes");
    const cutterVolume = brep.unwrap(brep.measureVolume(buildNativeStepShape(brep, hole)));
    const result = await exportShapesToStep([body, hole]);
    expect(result.skipped).toEqual([]);
    expect(near(await reimportVolume(result.blob), 40 * 30 * 4 - cutterVolume * 4 / 6, 0.001)).toBe(true);
  });
  it.each([
    { kind: "curvedCone", curvedConeTop: 0, curvedConeBend: -0.8 },
    { kind: "curvedCone", curvedConeTop: 1, curvedConeBend: 1 },
    { kind: "screwBoss", width: 12, depth: 12, screwBossHoleDepth: 10 },
    { kind: "rib", ribTop: "round" },
    { kind: "rib", ribStyle: "gusset" },
    { kind: "pulley", pulleyFlange: 0, pulleyHubHeight: 0, centerHoleSize: 0 },
    { kind: "snapFit", snapFitPart: "hook" },
    { kind: "snapFit", snapFitPart: "catch" },
    { kind: "hirth", width: 50, depth: 30, centerHoleSize: 0 },
  ] satisfies Partial<WorkplaneShape>[])("exports exact generator variant %j", async (patch) => {
    const { makeShapeFromAsset, toolbarShapeAssets } = await import("@/lib/shapeCatalog");
    const { canonicalizeShape } = await import("@/lib/workplaneShapes");
    const part = canonicalizeShape({ ...makeShapeFromAsset(toolbarShapeAssets.find((asset) => asset.kind === patch.kind)!), ...patch });
    const result = await exportShapesToStep([part]);
    expect(result.skipped).toEqual([]);
    expect(await reimportVolume(result.blob)).toBeGreaterThan(0);
  });
  it("exports an axis-tangent cusp without damaging subsequent CAD exports", async () => {
    const result = await exportShapesToStep([shape({}), shape({ kind: "curvedCone", curvedConeTop: 0, curvedConeBend: -1 })]);
    expect(result.exportedCount).toBe(2);
    expect(result.skipped).toEqual([]);
    expect(await reimportVolume(result.blob)).toBeGreaterThan(1000);
  });
  it.each(["curvedCone", "paraboloid", "screwBoss"] as const)("round-trips elliptical %s STEP surfaces", async (kind) => {
    const result = await exportShapesToStep([shape({}), shape({ kind, width: 30, depth: 20 })]);
    expect(result.exportedCount).toBe(2);
    expect(result.skipped).toEqual([]);
    expect(await reimportVolume(result.blob)).toBeGreaterThan(1000);
  });
  it.each(["screwBoss", "hirth"] as const)("retains both oval axis orientations for %s", async (kind) => {
    const { makeShapeFromAsset, toolbarShapeAssets } = await import("@/lib/shapeCatalog");
    const { buildNativeStepShape } = await import("@/lib/nativeStepShapes");
    for (const [width, depth] of [[30, 20], [20, 30]]) {
      const part = { ...makeShapeFromAsset(toolbarShapeAssets.find((asset) => asset.kind === kind)!), width, depth };
      const box = brep.getBounds(buildNativeStepShape(brep, part));
      expect(box.xMax - box.xMin).toBeCloseTo(width, 2);
      expect(box.zMax - box.zMin).toBeCloseTo(depth, 2);
    }
  });
  it("reports a mesh-only knurl without losing the other body", async () => {
    const part = shape({ kind: "knurl", width: 20, depth: 20, height: 5, knurlPattern: "diamond", knurlCount: 6, knurlChamfer: 0 });
    const result = await exportShapesToStep([shape({}), part]);
    expect(result.exportedCount).toBe(1);
    expect(result.skipped[0].reason).toMatch(/Diamond knurls are mesh-only/);
    expect(await reimportVolume(result.blob)).toBeCloseTo(1000, 3);
  });
  it("exports box + cylinder + sphere as exact B-Rep with conserved volume", async () => {
    const box = shape({ kind: "box", name: "Box", x: -30, width: 10, depth: 6, height: 4 });
    const cyl = shape({ kind: "cylinder", name: "Cyl", x: 0, width: 8, depth: 8, height: 12 });
    const sph = shape({ kind: "sphere", name: "Sph", x: 30, width: 10, depth: 10, height: 10 });

    const { blob, exportedCount, skipped } = await exportShapesToStep([box, cyl, sph]);
    expect(exportedCount).toBe(3);
    expect(skipped).toEqual([]);

    const expected = 10 * 6 * 4 + PI * 4 * 4 * 12 + (4 / 3) * PI * 5 ** 3;
    expect(near(await reimportVolume(blob), expected)).toBe(true);
  });

  it("subtracts an overlapping hole and conserves the cut volume", async () => {
    const body = shape({ kind: "box", name: "Plate", width: 20, depth: 20, height: 10, elevation: 0 });
    // Cylinder hole punched fully through the plate's full height (overhangs both faces).
    const hole = shape({ kind: "cylinder", name: "Bore", hole: true, width: 6, depth: 6, height: 14, elevation: -2 });

    const { blob, exportedCount, skipped } = await exportShapesToStep([body, hole]);
    expect(exportedCount).toBe(1);
    expect(skipped).toEqual([]);

    const expected = 20 * 20 * 10 - PI * 3 * 3 * 10;
    expect(near(await reimportVolume(blob), expected)).toBe(true);
  });

  it("leaves a body untouched when the hole's AABB does not reach it", async () => {
    const body = shape({ kind: "box", name: "Plate", x: 0, width: 10, depth: 10, height: 10 });
    const farHole = shape({ kind: "cylinder", name: "Bore", hole: true, x: 500, width: 4, depth: 4, height: 20 });

    const { blob } = await exportShapesToStep([body, farHole]);
    expect(near(await reimportVolume(blob), 1000)).toBe(true);
  });

  it("exports a full cone in a multi-solid assembly with conserved volume (occt-wasm 3.6.1 fix)", async () => {
    const cone = shape({ kind: "cone", name: "Cone", x: -20, width: 8, depth: 8, height: 10, baseRadius: 4, topRadius: 0 });
    const box = shape({ kind: "box", name: "Box", x: 20, width: 6, depth: 6, height: 6 });

    const { blob, exportedCount, skipped } = await exportShapesToStep([cone, box]);
    expect(exportedCount).toBe(2);
    expect(skipped).toEqual([]);

    const expected = (1 / 3) * PI * 4 * 4 * 10 + 6 * 6 * 6;
    expect(near(await reimportVolume(blob), expected)).toBe(true);
  });

  it("exports a truncated cone with conserved volume", async () => {
    const frustum = shape({ kind: "cone", name: "Frustum", width: 10, depth: 10, height: 12, baseRadius: 5, topRadius: 2 });
    const { blob, exportedCount } = await exportShapesToStep([frustum]);
    expect(exportedCount).toBe(1);
    // Frustum volume = (π h / 3)(R² + R r + r²), with R=5, r=2, h=12.
    const expected = (PI * 12 / 3) * (25 + 10 + 4);
    expect(near(await reimportVolume(blob), expected)).toBe(true);
  });

  it("exports an edge-modified mesh from its stored exact CAD B-Rep", async () => {
    const source = brep.cylinder(5, 20, { axis: [0, 1, 0] });
    const serialized = brep.toBREP(source);
    expect(serialized.ok).toBe(true);
    const modified = shape({
      kind: "mesh",
      name: "Filleted cylinder",
      x: 12,
      z: -4,
      elevation: 3,
      width: 20,
      depth: 20,
      height: 40,
      cadBrep: (serialized as { value: string }).value,
      cadBrepFrame: { x: 0, z: 0, elevation: -10, width: 10, depth: 10, height: 20 },
    });

    const { blob, exportedCount, skipped } = await exportShapesToStep([modified]);
    expect(exportedCount).toBe(1);
    expect(skipped).toEqual([]);
    expect(near(await reimportVolume(blob), PI * 10 * 10 * 40)).toBe(true);
  });

  it("exports generated fasteners and internal/external threads as B-Rep", async () => {
    const thread = { threadPitch: 2, threadDepth: 0.2, threadHandedness: "right" as const, threadQuality: 12 };
    const screw = shape({ kind: "screw", name: "Screw", x: -24, width: 8, depth: 8, height: 6, shaftDiameter: 4, headHeight: 2, threadMode: "external", ...thread });
    const nut = shape({ kind: "nut", name: "Nut", x: -8, width: 8, depth: 8, height: 2, boreDiameter: 4, threadMode: "internal", ...thread });
    const washer = shape({ kind: "washer", name: "Washer", x: 8, width: 8, depth: 8, height: 1, boreDiameter: 4 });
    const external = shape({ kind: "cylinder", name: "External", x: 24, width: 4, depth: 4, height: 2, threadMode: "external", ...thread });
    const internal = shape({ kind: "cylinder", name: "Internal", x: 40, width: 8, depth: 8, height: 2, boreDiameter: 4, threadMode: "internal", ...thread });

    const { blob, exportedCount, skipped } = await exportShapesToStep([screw, nut, washer, external, internal]);
    expect(exportedCount).toBe(5);
    expect(skipped).toEqual([]);
    expect(await reimportVolume(blob)).toBeGreaterThan(0);
  });

  it("skips non-exact shapes with descriptive reasons but still exports the rest", async () => {
    const box = shape({ kind: "box", name: "Box", width: 8, depth: 8, height: 8 });
    const pyramid = shape({ kind: "pyramid", name: "Pyramid", width: 8, depth: 8, height: 8 });
    const meshNoBrep = shape({ kind: "mesh", name: "RawMesh" });

    const { exportedCount, skipped } = await exportShapesToStep([box, pyramid, meshNoBrep]);
    expect(exportedCount).toBe(1);
    expect(skipped.map((s) => s.kind).sort()).toEqual(["mesh", "pyramid"]);
    expect(skipped.find((s) => s.kind === "pyramid")?.reason).toMatch(/no exact B-Rep mapping/i);
    expect(skipped.find((s) => s.kind === "mesh")?.reason).toMatch(/no B-Rep source/i);
  });

  it("throws when there is nothing exact to export", async () => {
    await expect(exportShapesToStep([shape({ kind: "pyramid", name: "Pyramid" })])).rejects.toThrow(/No supported primitive or exact CAD body/i);
  });
});

describe("STEP import → re-export round-trip (real OCCT kernel)", () => {
  it("imports a STEP body, stores its B-Rep, and re-exports it losslessly", async () => {
    // Author a source STEP file straight from the kernel: a 12×8×6 box in CAD Z-up.
    const src = brep.exportSTEP(brep.box(12, 8, 6, { centered: true }));
    expect(src.ok).toBe(true);
    const bytes = await (src as { value: Blob }).value.arrayBuffer();

    const imported = await importedShapeFromStep("widget.step", bytes);
    expect(imported.kind).toBe("mesh");
    expect(imported.importedMesh?.sourceFormat).toBe("step");
    expect(imported.importedMesh?.brepStep).toBeTruthy();
    // Importer maps CAD Z-up (X12,Y8,Z6) to SketchForge Y-up (width12, height6, depth8).
    expect(near(imported.importedMesh!.baseWidth, 12)).toBe(true);
    expect(near(imported.importedMesh!.baseHeight, 6)).toBe(true);
    expect(near(imported.importedMesh!.baseDepth, 8)).toBe(true);

    // Re-export the imported body at native size and confirm volume survives the
    // import-normalize → store → re-emit pipeline.
    const reexport = await exportShapesToStep([imported]);
    expect(reexport.exportedCount).toBe(1);
    expect(reexport.skipped).toEqual([]);
    expect(near(await reimportVolume(reexport.blob), 12 * 8 * 6)).toBe(true);
  });
});

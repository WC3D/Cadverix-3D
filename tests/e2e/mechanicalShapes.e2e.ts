import { afterAll, beforeAll, describe, expect, it } from "vitest";
import Module, { type ManifoldToplevel } from "manifold-3d";
import { createPulleyGeometry } from "@/lib/pulleyGeometry";
import { createCurvedPrimitiveGeometry } from "@/lib/curvedPrimitives";
import { pulleyMeasures } from "@/lib/pulleySettings";
import { createHirthGeometry, createKnurlGeometry, hirthSettings, knurlSettings } from "@/lib/mechanicalGeometry";
import { makeShapeFromAsset, toolbarShapeAssets } from "@/lib/shapeCatalog";
import { canonicalizeShape } from "@/lib/workplaneShapes";
import type { ManifoldSolid } from "@/lib/manifoldSplit";
import type { WorkplaneShape } from "@/types/sketchforge";

describe("mechanical meshes against the real kernel", () => {
  let runtime: ManifoldToplevel;
  const made: ManifoldSolid[] = [], keep = (solid: ManifoldSolid) => { made.push(solid); return solid; };
  beforeAll(async () => { runtime = await Module(); runtime.setup(); });
  afterAll(() => new Set(made).forEach((solid) => solid.delete()));
  const shape = (kind: WorkplaneShape["kind"], patch: Partial<WorkplaneShape> = {}) => canonicalizeShape({ ...makeShapeFromAsset(toolbarShapeAssets.find((asset) => asset.kind === kind)!), ...patch });
  function solid(source: WorkplaneShape) {
    const geometry = source.kind === "curvedCone" || source.kind === "paraboloid" ? createCurvedPrimitiveGeometry(source) : source.kind === "pulley" ? createPulleyGeometry(source) : source.kind === "hirth" ? createHirthGeometry(source) : createKnurlGeometry(source);
    const p = geometry.getAttribute("position");
    expect(Array.from(p.array).every(Number.isFinite)).toBe(true);
    expect(p.count / 3).toBeLessThan(125_000);
    const mesh = new runtime.Mesh({ numProp: 3, vertProperties: new Float32Array(p.array), triVerts: geometry.index ? new Uint32Array(geometry.index.array) : Uint32Array.from({ length: p.count }, (_, i) => i), tolerance: 1e-5 });
    mesh.merge(); const result = keep(runtime.Manifold.ofMesh(mesh)); geometry.dispose();
    expect(result.status()).toBe("NoError"); expect(result.volume()).toBeGreaterThan(0); return result;
  }
  it.each([10, 20, 60, 200])("makes a closed %s-tooth GT2 pulley at its natural dimensions", (teeth) => {
    const source = shape("pulley", { teeth }), m = pulleyMeasures(source), box = solid(source).boundingBox();
    expect(box.max[0] - box.min[0]).toBeCloseTo(m.diameter, 4);
    expect(box.max[1] - box.min[1]).toBeCloseTo(m.height, 4);
  });
  it.each(["curvedCone", "paraboloid"] as const)("makes a closed %s with elliptical resizing", (kind) => {
    for (const top of [0, 0.25, 1]) for (const bend of [-1, 0, 1]) {
      const source = shape(kind, { width: 30, depth: 20, curvedConeTop: top, curvedConeBend: bend });
      const box = solid(source).boundingBox();
      expect(box.min[1]).toBeCloseTo(0, 5);
      expect(box.max[1]).toBeCloseTo(source.height, 5);
      expect(box.max[0] - box.min[0]).toBeCloseTo(30, 4);
      expect(box.max[2] - box.min[2]).toBeCloseTo(20, 4);
    }
  });
  it.each([{ pulleyFlange: 0 }, { pulleyHubHeight: 0 }, { pulleyFlange: 0, pulleyHubHeight: 0, centerHoleSize: 0 }, { teeth: 10, centerHoleSize: 100, pulleyHubDiameter: 100 }])("keeps optional pulley parts and bore limits closed: %j", (patch) => { solid(shape("pulley", patch)); });
  it.each([6, 24, 90])("creates symmetric Hirth teeth at count %s, with and without a bore", (teeth) => {
    solid(shape("hirth", { teeth })); solid(shape("hirth", { teeth, centerHoleSize: 0 }));
  });
  it("makes mating Hirth halves contact without overlap, and clash half a tooth out", () => {
    const source = shape("hirth"), m = hirthSettings(source), a = solid(source);
    const flipped = keep(a.rotate([180, 0, 0])), mate = keep(flipped.translate([0, 2 * m.apex, 0]));
    expect(keep(a.intersect(mate)).volume()).toBeLessThan(0.001);
    const indexed = keep(mate.rotate([0, 360 / m.teeth, 0]));
    expect(keep(a.intersect(indexed)).volume()).toBeLessThan(0.001);
    const misaligned = keep(mate.rotate([0, 180 / m.teeth, 0]));
    expect(keep(a.intersect(misaligned)).volume()).toBeGreaterThan(1);
  });
  it("keeps an oval Hirth bore round and root material intact", () => {
    const source = shape("hirth", { width: 50, depth: 30, toothSize: 100, height: 4 });
    const result = solid(source), probe = keep(keep(runtime.Manifold.cylinder(10, 2, 2, 64)).rotate([-90, 0, 0]));
    expect(keep(result.intersect(probe)).volume()).toBeLessThan(1e-6);
    const geometry = createHirthGeometry(source), position = geometry.getAttribute("position");
    const inner = Array.from({ length: position.count }, (_, i) => Math.hypot(position.getX(i), position.getZ(i))).filter((r) => r > 0 && r < 10);
    expect(inner.length).toBeGreaterThan(20);
    for (const radius of inner) expect(radius).toBeCloseTo(5, 4);
    geometry.dispose();
    expect(hirthSettings(source).toothHeight).toBeLessThan(source.height);
  });
  it.each(["straight", "diamond"] as const)("makes a closed %s grip with and without end chamfers", (knurlPattern) => {
    solid(shape("knurl", { knurlPattern })); solid(shape("knurl", { knurlPattern, knurlChamfer: 0 }));
  });
  it.each([{ width: 1, depth: 1, height: 500 }, { width: 500, depth: 500, height: 500 }, { width: 20, depth: 10, height: 500 }])("bounds crossed-knurl cost at extreme dimensions: %j", (dimensions) => {
    const source = shape("knurl", { ...dimensions, knurlPattern: "diamond", knurlCount: 120, knurlAngle: 60 });
    const m = knurlSettings(source);
    expect(m.count).toBeGreaterThanOrEqual(6); solid(source);
  });
});

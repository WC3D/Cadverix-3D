import { afterAll, beforeAll, describe, expect, it } from "vitest";
import Module, { type ManifoldToplevel } from "manifold-3d";
import { createEnclosureGeometry, screwBossPlan, snapFitPlan } from "@/lib/enclosureGeometry";
import { PORT_PRESETS, portPresetSize } from "@/lib/portGeometry";
import { makeShapeFromAsset, toolbarShapeAssets } from "@/lib/shapeCatalog";
import type { ManifoldSolid } from "@/lib/manifoldSplit";
import type { WorkplaneShape } from "@/types/sketchforge";

describe("enclosure shape geometry against the real boolean kernel", () => {
  let runtime: ManifoldToplevel;
  const created: ManifoldSolid[] = [];
  const keep = (solid: ManifoldSolid) => { created.push(solid); return solid; };
  beforeAll(async () => { runtime = await Module(); runtime.setup(); });
  afterAll(() => new Set(created).forEach((solid) => solid.delete()));
  const source = (kind: WorkplaneShape["kind"], patch: Partial<WorkplaneShape> = {}) => ({ ...makeShapeFromAsset(toolbarShapeAssets.find((asset) => asset.kind === kind)!), ...patch });
  function solid(shape: WorkplaneShape) {
    const geometry = createEnclosureGeometry(shape), position = geometry.getAttribute("position");
    expect(Array.from(position.array).every(Number.isFinite)).toBe(true);
    const mesh = new runtime.Mesh({ numProp: 3, vertProperties: new Float32Array(position.array), triVerts: geometry.index ? new Uint32Array(geometry.index.array) : Uint32Array.from({ length: position.count }, (_, index) => index), tolerance: 1e-6 });
    mesh.merge();
    const result = keep(runtime.Manifold.ofMesh(mesh));
    geometry.dispose();
    expect(result.status()).toBe("NoError");
    expect(result.volume()).toBeGreaterThan(0);
    return result;
  }
  it.each(["screwBoss", "snapFit", "rib", "port"] as const)("creates a closed %s with its requested bounds", (kind) => {
    const shape = source(kind), result = solid(shape), box = result.boundingBox();
    expect(box.max[0] - box.min[0]).toBeCloseTo(shape.width, 4);
    expect(box.max[1] - box.min[1]).toBeCloseTo(shape.height, 4);
    expect(box.max[2] - box.min[2]).toBeCloseTo(shape.depth, 4);
    expect(box.min[1]).toBeCloseTo(0, 5);
  });
  it("retains the blind boss floor and places its hole-mode pocket at the top", () => {
    const shape = source("screwBoss"), plan = screwBossPlan(shape), boss = solid(shape);
    const probe = keep(keep(runtime.Manifold.cube([1, 1, 1])).translate([-0.5, 0, -0.5]));
    expect(keep(boss.intersect(probe)).volume()).toBeCloseTo(1);
    const pocket = solid({ ...shape, hole: true });
    expect(pocket.boundingBox().min[1]).toBeCloseTo(shape.height - plan.holeDepth, 5);
    expect(pocket.boundingBox().max[1]).toBeCloseTo(shape.height, 5);
    expect(keep(boss.intersect(pocket)).volume()).toBeLessThan(1e-5);
  });
  it("creates a through boss and keeps the pocket circular in an elliptical post", () => {
    const shape = source("screwBoss", { screwBossHoleDepth: 10, width: 12, depth: 8 });
    const boss = solid(shape), pocket = solid({ ...shape, hole: true });
    expect(keep(boss.intersect(pocket)).volume()).toBeLessThan(1e-5);
    expect(pocket.boundingBox().min[1]).toBeCloseTo(0);
    const box = pocket.boundingBox();
    expect(box.max[0] - box.min[0]).toBeCloseTo(box.max[2] - box.min[2], 4);
  });
  it.each(["both", "hook", "catch"] as const)("builds the %s snap-fit variant", (snapFitPart) => {
    const result = solid(source("snapFit", { snapFitPart })), parts = result.decompose(); created.push(...parts);
    expect(parts.length).toBe(snapFitPart === "both" ? 2 : 1);
    if (parts.length === 2) expect(keep(parts[0].intersect(parts[1])).volume()).toBeLessThan(1e-6);
  });
  it.each([10, 30, 60])("keeps a short snap-fit closed at a %s° lead angle", (snapFitLeadAngle) => {
    const shape = source("snapFit", { width: 4, depth: 3, height: 4, snapFitLeadAngle, snapFitUndercut: 10, snapFitThickness: 20, snapFitRetainAngle: 30 });
    const result = solid(shape), box = result.boundingBox();
    expect(box.min[1]).toBeGreaterThanOrEqual(-1e-5);
    expect(box.max[1]).toBeLessThanOrEqual(shape.height + 1e-5);
    expect(Number.isFinite(snapFitPlan(shape).strain)).toBe(true);
  });
  it("changes the catch holding face with its retaining angle", () => {
    const square = solid(source("snapFit", { snapFitPart: "catch", snapFitRetainAngle: 90 }));
    const sloped = solid(source("snapFit", { snapFitPart: "catch", snapFitRetainAngle: 45 }));
    expect(keep(square.subtract(sloped)).volume()).toBeGreaterThan(1);
  });
  it.each(["flat", "round", "chamfer"] as const)("builds the %s rib top", (ribTop) => { solid(source("rib", { ribTop })); });
  it("creates a clipped triangular gusset", () => {
    const rib = solid(source("rib")), gusset = solid(source("rib", { ribStyle: "gusset" }));
    expect(gusset.volume()).toBeLessThan(rib.volume() * 0.6);
    expect(gusset.volume()).toBeGreaterThan(rib.volume() * 0.5);
  });
  it.each(Object.keys(PORT_PRESETS) as Array<keyof typeof PORT_PRESETS>)("makes a closed %s cutter with adjustable clearance", (preset) => {
    const shape = source("port", portPresetSize(preset)), cutter = solid(shape);
    const larger = solid(source("port", { ...portPresetSize(preset, 0.2), portClearance: 0.2 }));
    expect(larger.volume()).toBeGreaterThan(cutter.volume());
    const wall = keep(runtime.Manifold.cube([50, 30, 4], true));
    const cut = keep(wall.subtract(cutter));
    expect(cut.status()).toBe("NoError");
    expect(cut.volume()).toBeLessThan(wall.volume());
  });
});

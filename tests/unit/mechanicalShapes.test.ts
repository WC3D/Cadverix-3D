import { describe, expect, it } from "vitest";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { pulleyFootprint, pulleyMeasures, pulleySizedPatch } from "@/lib/pulleySettings";
import { pulleyToothArcs } from "@/lib/pulleyGeometry";
import { makeShapeFromAsset, toolbarShapeAssets } from "@/lib/shapeCatalog";
import { canonicalizeShape, shapeHasTaper, shapeTaperScaleAt } from "@/lib/workplaneShapes";
import { exportLylProject, exportSkfProject, importSkfProject } from "@/lib/skfProject";
import { editorHistoryEntry } from "@/lib/editorHistory";
import { DEFAULT_SNAP_GRID, DEFAULT_WORKPLANE_WORKSPACE, normalizeWorkspaceSettings } from "@/lib/workplaneSettings";
import type { WorkplaneShape } from "@/types/sketchforge";

const create = (kind: WorkplaneShape["kind"]) => makeShapeFromAsset(toolbarShapeAssets.find((asset) => asset.kind === kind)!);
const input = (shapes: WorkplaneShape[]) => ({ projectName: "Mechanical parts", createdAt: 1, modifiedAt: 2, shapes, history: [editorHistoryEntry(shapes, [])], historyIndex: 0, assets: [], workspace: DEFAULT_WORKPLANE_WORKSPACE, snapGrid: DEFAULT_SNAP_GRID, placementElevation: 0 });

describe("mechanical generator contracts", () => {
  it("keeps the GT2 pitch diameter at two millimeters per tooth", () => {
    for (const teeth of [10, 20, 60, 200]) {
      const m = pulleyMeasures({ teeth });
      expect((2 * m.outsideRadius + 0.508) * Math.PI / teeth).toBeCloseTo(2, 10);
      expect(m.rootRadius - m.boreRadius).toBeGreaterThanOrEqual(0.8 - 1e-9);
    }
  });
  it("joins every groove arc continuously and keeps the GT2 tip radii", () => {
    const m = pulleyMeasures({}), arcs = pulleyToothArcs(m);
    expect(arcs).toHaveLength(6 * m.teeth);
    const at = (arc: typeof arcs[number], angle: number) => [arc.x + arc.radius * Math.cos(angle), arc.z + arc.radius * Math.sin(angle)];
    arcs.forEach((arc, index) => {
      const a = at(arc, arc.end), next = arcs[(index + 1) % arcs.length], b = at(next, next.start);
      expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeLessThan(1e-8);
      if (index % 6 === 2) { expect(arc.radius).toBe(0.555); expect(Math.hypot(arc.x, arc.z) - arc.radius).toBeCloseTo(m.rootRadius, 10); }
    });
  });
  it("translates pulley sizing into tooth count and band width without tapering", () => {
    const shape = create("pulley"), patch = pulleySizedPatch(shape, { width: 30, height: 20 });
    const resized = canonicalizeShape({ ...shape, ...patch });
    expect(resized.teeth).toBeGreaterThan(shape.teeth!);
    expect(resized.pulleyBeltWidth).toBe(12);
    expect(resized).toMatchObject(pulleyFootprint(resized));
    expect(pulleySizedPatch(shape, patch)).toEqual(patch);
    expect(shapeHasTaper({ ...resized, taperTopWidth: 500 })).toBe(false);
    expect(shapeTaperScaleAt({ ...resized, taperTopWidth: 500 }, 1)).toBe(1);
    const customized = makeShapeFromAsset(toolbarShapeAssets.find((asset) => asset.kind === "pulley")!, undefined, { width: 30, height: 20 });
    expect(customized.teeth).toBe(resized.teeth); expect(customized.pulleyBeltWidth).toBe(12);
  });
  it("retains mechanical workspace defaults while bounding malformed values", () => {
    const workspace = normalizeWorkspaceSettings({ shapeCustomizations: {
      pulley: { teeth: 35, pulleyBeltWidth: 9, pulleyFlange: 2 }, hirth: { teeth: 28, toothSize: 3 },
      knurl: { knurlPattern: "diamond", knurlCount: 999, knurlDepth: 0.8, knurlAngle: NaN },
    } });
    expect(workspace.shapeCustomizations.pulley).toMatchObject({ teeth: 35, pulleyBeltWidth: 9, pulleyFlange: 2 });
    expect(workspace.shapeCustomizations.hirth).toMatchObject({ teeth: 28, toothSize: 3 });
    expect(workspace.shapeCustomizations.knurl).toEqual({ knurlPattern: "diamond", knurlCount: 120, knurlDepth: 0.8 });
  });
  it("round-trips the native settings through SKF and LYL", async () => {
    const shapes = [create("pulley"), create("hirth"), create("knurl")];
    const restored = await importSkfProject(await exportSkfProject(input(shapes)));
    expect(restored.shapes).toMatchObject(JSON.parse(JSON.stringify(shapes)));
    expect(restored.history[0].shapes).toMatchObject(JSON.parse(JSON.stringify(shapes)));
    const lyl = await importSkfProject(await exportLylProject(input(shapes)));
    expect(lyl.shapes).toMatchObject(JSON.parse(JSON.stringify(shapes)));
  });
  it.each([["teeth", 2], ["knurlCount", 6.5], ["knurlPattern", "unknown"], ["pulleyBeltWidth", -1], ["centerHoleSize", -2]])("rejects invalid mechanical field %s", async (field, value) => {
    const files = unzipSync(await exportSkfProject(input([create("pulley")]))), document = JSON.parse(strFromU8(files["project.json"]));
    document.states[0].nodes[0].definition[String(field)] = value;
    files["project.json"] = strToU8(JSON.stringify(document));
    await expect(importSkfProject(zipSync(files))).rejects.toThrow(String(field));
  });
});

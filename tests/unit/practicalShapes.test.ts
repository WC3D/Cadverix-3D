import { describe, expect, it } from "vitest";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { makeShapeFromAsset, toolbarShapeAssets, toolbarGeneratorAssets } from "@/lib/shapeCatalog";
import { canonicalizeShape, shapeHasTaper, workplaneShapesEqual } from "@/lib/workplaneShapes";
import { gridfinitySettings, hingeSettings } from "@/lib/practicalShapeSettings";
import { parametricShapeGeometryFields } from "@/lib/parametricShapeGeometry";
import { exportLylProject, exportSkfProject, importSkfProject } from "@/lib/skfProject";
import { editorHistoryEntry } from "@/lib/editorHistory";
import { DEFAULT_SNAP_GRID, DEFAULT_WORKPLANE_WORKSPACE, normalizeWorkspaceSettings } from "@/lib/workplaneSettings";
import type { WorkplaneShape } from "@/types/sketchforge";

const source = (kind: "gridfinity" | "hinge", patch: Partial<WorkplaneShape> = {}) => canonicalizeShape({ ...makeShapeFromAsset(toolbarShapeAssets.find((a) => a.kind === kind)!), ...patch });
const input = (shapes: WorkplaneShape[]) => ({ projectName: "Practical parts", createdAt: 1, modifiedAt: 2, shapes, history: [editorHistoryEntry(shapes, [])], historyIndex: 0, assets: [], workspace: DEFAULT_WORKPLANE_WORKSPACE, snapGrid: DEFAULT_SNAP_GRID, placementElevation: 0 });

describe("practical generator contracts", () => {
  it("exposes the new generators and normalizes dimensions to the physical grid", () => {
    expect(toolbarGeneratorAssets.map((a) => a.kind)).toEqual(expect.arrayContaining(["gridfinity", "hinge"]));
    expect(source("gridfinity", { width: 100, depth: 60, height: 30 })).toMatchObject({ width: 83.5, depth: 41.5, height: 32.4 });
    expect(source("gridfinity", { gridfinityType: "baseplate" })).toMatchObject({ width: 84, depth: 42, height: 5 });
    expect(gridfinitySettings(source("gridfinity", { width: 1e6, depth: 1e6 })).x).toBe(4);
    expect(shapeHasTaper({ ...source("gridfinity"), taperTopWidth: 500 })).toBe(false);
  });
  it("bounds hinge cost, leaves a bore wall and keeps the leaf below the bore", () => {
    const m = hingeSettings(source("hinge", { width: 8, depth: 1, height: 4, hingeKnuckles: 15, hingePinDiameter: 20, hingeLeafThickness: 10, hingeClearance: 1 }));
    expect(m.knuckles % 2).toBe(1); expect(m.length).toBeGreaterThanOrEqual(1);
    expect(m.pin / 2 + m.clearance).toBeLessThan(m.radius);
    expect(m.leaf).toBeLessThanOrEqual(m.radius - m.pin / 2 - m.clearance);
    expect(m.depth / 2 - m.reach).toBeGreaterThanOrEqual(0.5);
  });
  it.each(["gridfinity", "hinge"] as const)("round-trips editable %s and history through SKF and LYL", async (kind) => {
    const shapes = [source(kind)];
    for (const exporter of [exportSkfProject, exportLylProject]) {
      const restored = await importSkfProject(await exporter(input(shapes)));
      expect(restored.shapes).toMatchObject(JSON.parse(JSON.stringify(shapes)));
      expect(restored.history[0].shapes).toMatchObject(JSON.parse(JSON.stringify(shapes)));
    }
  });
  it("invalidates geometry and editor equality when practical fields change", () => {
    const a = source("hinge"), b = source("hinge", { hingeClearance: 0.6 });
    expect(workplaneShapesEqual(a, b)).toBe(false);
    expect(parametricShapeGeometryFields(a)).not.toEqual(parametricShapeGeometryFields(b));
    expect(normalizeWorkspaceSettings({ shapeCustomizations: { gridfinity: { gridfinityType: "baseplate" }, hinge: { hingeClearance: 0.6 } } }).shapeCustomizations).toMatchObject({ gridfinity: { gridfinityType: "baseplate" }, hinge: { hingeClearance: 0.6 } });
  });
  it.each([["hingeClearance", -1], ["hingeKnuckles", 4.5], ["gridfinityType", "tray"], ["gridfinityMagnets", "yes"]])("rejects invalid practical field %s", async (field, value) => {
    const files = unzipSync(await exportSkfProject(input([source("hinge")]))), doc = JSON.parse(strFromU8(files["project.json"]));
    doc.states[0].nodes[0].definition[String(field)] = value; files["project.json"] = strToU8(JSON.stringify(doc));
    await expect(importSkfProject(zipSync(files))).rejects.toThrow(String(field));
  });
  it("rejects advanced upstream hinge features instead of dropping them", async () => {
    const files = unzipSync(await exportLylProject(input([source("hinge")]))), doc = JSON.parse(strFromU8(files["project.json"]));
    doc.states[0].nodes[0].definition.hingeStyle = "cone"; files["project.json"] = strToU8(JSON.stringify(doc));
    await expect(importSkfProject(zipSync(files))).rejects.toThrow("hingeStyle");
  });
});

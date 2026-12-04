import { describe, expect, it } from "vitest";
import jsQR from "jsqr";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { makeShapeFromAsset, toolbarShapeAssets } from "@/lib/shapeCatalog";
import { canonicalizeShape, workplaneShapesEqual } from "@/lib/workplaneShapes";
import { exportLylProject, exportSkfProject, importSkfProject } from "@/lib/skfProject";
import { editorHistoryEntry } from "@/lib/editorHistory";
import { DEFAULT_SNAP_GRID, DEFAULT_WORKPLANE_WORKSPACE, normalizeWorkspaceSettings } from "@/lib/workplaneSettings";
import { printedLabelPlan, printedLabelTextError, qrMatrix } from "@/lib/printedLabelPlans";
import { parametricShapeGeometryFields } from "@/lib/parametricShapeGeometry";
import type { WorkplaneShape } from "@/types/sketchforge";

const part = (kind: WorkplaneShape["kind"], patch: Partial<WorkplaneShape> = {}) => canonicalizeShape({ ...makeShapeFromAsset(toolbarShapeAssets.find((a) => a.kind === kind)!), ...patch });
const input = (shapes: WorkplaneShape[]) => ({ projectName: "Small generators", createdAt: 1, modifiedAt: 2, shapes, history: [editorHistoryEntry(shapes, [])], historyIndex: 0, assets: [], workspace: DEFAULT_WORKPLANE_WORKSPACE, snapGrid: DEFAULT_SNAP_GRID, placementElevation: 0 });

describe("small generator persistence and input", () => {
  it.each(["doubleCountersink", "finishingWasher", "flatSpring", "ruler", "loft", "vase", "tag", "qrCode"] as const)("preserves editable %s and history in SKF", async (kind) => {
    const shapes = [part(kind)], restored = await importSkfProject(await exportSkfProject(input(shapes)));
    expect(restored.shapes).toMatchObject(JSON.parse(JSON.stringify(shapes)));
    expect(restored.history[0].shapes).toMatchObject(JSON.parse(JSON.stringify(shapes)));
  });
  it.each([part("doubleCountersink"), part("finishingWasher"), part("hirth", { hirthSteepFlank: 75, hirthReverse: true })])("round-trips compatible $kind through editable LYL", async (shape) => {
    expect((await importSkfProject(await exportLylProject(input([shape])))).shapes[0]).toMatchObject(JSON.parse(JSON.stringify(shape)));
  });
  it.each(["flatSpring", "ruler", "loft", "vase", "tag", "qrCode"] as const)("rejects LYL for %s instead of baking it", async (kind) => {
    await expect(exportLylProject(input([part(kind)]))).rejects.toThrow(/SKF/);
  });
  it.each([part("rib", { ribFoot: true, ribThickness: 1, ribFootThickness: 0.5, depth: 4 }), part("hirth", { hirthSteepFlank: 75, hirthReverse: true }), part("gridfinity", { gridfinityCompartmentsX: 3 }), part("hinge", { hingeScrewHoles: 2 })])("retains advanced $kind fields and invalidates equality/cache", async (shape) => {
    expect((await importSkfProject(await exportSkfProject(input([shape])))).shapes[0]).toMatchObject(JSON.parse(JSON.stringify(shape)));
    const before = part(shape.kind);
    expect(workplaneShapesEqual(before, shape)).toBe(false);
    expect(parametricShapeGeometryFields(before)).not.toEqual(parametricShapeGeometryFields(shape));
  });
  it.each([["vaseWall", -1], ["loftTop", "triangle"], ["ribFoot", "yes"], ["hirthReverse", 1], ["hirthSteepFlank", 90], ["tagIcon", "missing"]])("rejects malformed %s on import", async (field, value) => {
    const files = unzipSync(await exportSkfProject(input([part("vase")]))), doc = JSON.parse(strFromU8(files["project.json"]));
    doc.states[0].nodes[0].definition[String(field)] = value; files["project.json"] = strToU8(JSON.stringify(doc));
    await expect(importSkfProject(zipSync(files))).rejects.toThrow(String(field));
  });
  it("bounds utility dimensions and keeps fields in workspace defaults", () => {
    expect(part("ruler", { width: 500, depth: 2 })).toMatchObject({ width: 200, depth: 12 });
    expect(part("qrCode", { width: 40, depth: 100 })).toMatchObject({ width: 40, depth: 40 });
    expect(normalizeWorkspaceSettings({ shapeCustomizations: { vase: { vaseWall: 2 }, loft: { loftTop: "rectangle" }, rib: { ribFoot: true }, hirth: { hirthReverse: true } } }).shapeCustomizations).toMatchObject({ vase: { vaseWall: 2 }, loft: { loftTop: "rectangle" }, rib: { ribFoot: true }, hirth: { hirthReverse: true } });
  });
  it("rejects unsupported tag glyphs and invalid QR text without replacing them", () => {
    expect(printedLabelTextError("tag", "NAME")).toBe("");
    expect(printedLabelTextError("tag", "😀")).toMatch(/font/);
    expect(() => part("qrCode", { text: "" })).toThrow(/QR text/);
    expect(() => qrMatrix("é".repeat(61))).toThrow(/UTF-8/);
  });
  it.each(["loft", "vase"] as const)("rejects upstream %s LYL instead of interpreting different parameters", async (kind) => {
    const files = unzipSync(await exportLylProject(input([part("doubleCountersink")]))), doc = JSON.parse(strFromU8(files["project.json"]));
    doc.states[0].nodes[0].definition.kind = kind; files["project.json"] = strToU8(JSON.stringify(doc));
    await expect(importSkfProject(zipSync(files))).rejects.toThrow(/parameters are not compatible/);
  });
  it.each(["https://example.com", "Café — 東京", "a".repeat(120)])("independently decodes QR geometry for %s", (text) => {
    const shape = part("qrCode", { text }), n = qrMatrix(text).length, size = (n + 8) * 8, pixels = new Uint8ClampedArray(size * size * 4).fill(255), scale = size / shape.width;
    for (const piece of printedLabelPlan(shape)[0].add) {
      if (piece.kind !== "profile" || piece.levels[1][1] < shape.height) continue;
      const x0 = Math.round((piece.x - piece.width / 2 + shape.width / 2) * scale), z0 = Math.round((piece.z - piece.depth / 2 + shape.depth / 2) * scale);
      const x1 = Math.round((piece.x + piece.width / 2 + shape.width / 2) * scale), z1 = Math.round((piece.z + piece.depth / 2 + shape.depth / 2) * scale);
      for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) { const i = (z * size + x) * 4; pixels[i] = pixels[i + 1] = pixels[i + 2] = 0; }
    }
    expect(jsQR(pixels, size, size)?.data).toBe(text);
  });
});

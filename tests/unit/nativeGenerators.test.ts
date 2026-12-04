import { describe, expect, it } from "vitest";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { makeShapeFromAsset, toolbarShapeAssets, toolbarGeneratorAssets } from "@/lib/shapeCatalog";
import { exportLylProject, exportSkfProject, importSkfProject } from "@/lib/skfProject";
import { editorHistoryEntry } from "@/lib/editorHistory";
import { DEFAULT_SNAP_GRID, DEFAULT_WORKPLANE_WORKSPACE, normalizeWorkspaceSettings } from "@/lib/workplaneSettings";
import { assertNativeLylCompatible, NATIVE_LYL_KINDS } from "@/lib/nativeLylSupport";
import { parametricShapeGeometryFields } from "@/lib/parametricShapeGeometry";
import type { WorkplaneShape } from "@/types/sketchforge";

const create = (kind: WorkplaneShape["kind"], patch: Partial<WorkplaneShape> = {}) => ({ ...makeShapeFromAsset(toolbarShapeAssets.find((a) => a.kind === kind)!), ...patch });
const input = (shapes: WorkplaneShape[]) => ({ projectName: "Native generators", createdAt: 1, modifiedAt: 2, shapes, history: [editorHistoryEntry(shapes, [])], historyIndex: 0, assets: [], workspace: DEFAULT_WORKPLANE_WORKSPACE, snapGrid: DEFAULT_SNAP_GRID, placementElevation: 0 });

describe("native generator persistence", () => {
  it("makes curved primitives available in the Generators menu", () => {
    expect(toolbarGeneratorAssets.map((asset) => asset.kind)).toEqual(expect.arrayContaining(["curvedCone", "paraboloid"]));
  });
  it.each([...NATIVE_LYL_KINDS])("preserves editable %s settings and history in LYL", async (kind) => {
    const original = create(kind);
    const restored = await importSkfProject(await exportLylProject(input([original])));
    expect(restored.shapes).toMatchObject(JSON.parse(JSON.stringify([original])));
    expect(restored.history[0].shapes).toMatchObject(JSON.parse(JSON.stringify([original])));
  });
  it("retains customized quadratic settings in SKF, workspace defaults and geometry keys", async () => {
    const original = create("curvedCone", { curvedConeTop: 0.6, curvedConeBend: 0.9 });
    expect((await importSkfProject(await exportSkfProject(input([original])))).shapes[0]).toMatchObject(JSON.parse(JSON.stringify(original)));
    expect(normalizeWorkspaceSettings({ shapeCustomizations: { curvedCone: { curvedConeTop: 0.6, curvedConeBend: 0.9 } } }).shapeCustomizations.curvedCone).toMatchObject({ curvedConeTop: 0.6, curvedConeBend: 0.9 });
    expect(parametricShapeGeometryFields(original)).not.toEqual(parametricShapeGeometryFields({ ...original, curvedConeBend: -0.9 }));
  });
  it.each([
    ["screwBoss", { width: 10, depth: 8 }, /oval/],
    ["screwBoss", { screwBossFastener: "selfTapping" }, /self-tapping/],
    ["rib", { ribTop: "round", height: 0.5 }, /short rib/],
    ["hirth", { toothSize: 100 }, /tooth-height/],
    ["knurl", { width: 20, depth: 10 }, /oval/],
  ] as const)("rejects incompatible %s variants instead of changing their meaning", (kind, patch, reason) => {
    expect(() => assertNativeLylCompatible(create(kind, patch))).toThrow(reason);
  });
  it("rejects unsupported upstream variants during LYL import", async () => {
    const files = unzipSync(await exportLylProject(input([create("rib")])));
    const document = JSON.parse(strFromU8(files["project.json"]));
    document.states[0].nodes[0].definition.ribFoot = true;
    files["project.json"] = strToU8(JSON.stringify(document));
    await expect(importSkfProject(zipSync(files))).rejects.toThrow(/rib-foot/);
  });
  it.each([false, true])("maps the snap hook's forward axis with mirrorZ=%s", async (mirrorZ) => {
    const original = create("snapFit", { mirrorZ });
    const bytes = await exportLylProject(input([original]));
    const document = JSON.parse(strFromU8(unzipSync(bytes)["project.json"]));
    expect(document.states[0].nodes[0].definition.mirrorZ).toBe(!mirrorZ);
    expect(Boolean((await importSkfProject(bytes)).shapes[0].mirrorZ)).toBe(mirrorZ);
  });
});

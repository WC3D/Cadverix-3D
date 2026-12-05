import { expect, it, vi } from "vitest";
import * as THREE from "three";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { exportLylProject, exportSkfProject, importSkfProject, LylMeshFallbackAvailable, type SkfProjectDocumentV1, type SkfShapeNodeV1 } from "@/lib/skfProject";
import { editorHistoryEntry } from "@/lib/editorHistory";
import { makeShapeFromAsset, toolbarShapeAssets } from "@/lib/shapeCatalog";
import { DEFAULT_SNAP_GRID, DEFAULT_WORKPLANE_WORKSPACE } from "@/lib/workplaneSettings";
import { sha256Hex } from "@/lib/projectAssets";

async function fixture() {
  const box = makeShapeFromAsset(toolbarShapeAssets.find((a) => a.kind === "box")!);
  const geometry = new THREE.BoxGeometry(10, 10, 10).toNonIndexed();
  const mesh = { ...box, id: "fallback-object", name: "Upstream part", kind: "mesh" as const, width: 10, depth: 10, height: 10,
    importedMesh: { positions: Array.from(geometry.getAttribute("position").array), baseWidth: 10, baseDepth: 10, baseHeight: 10, triangleCount: 12, sourceFormat: "json" as const } };
  geometry.dispose();
  const next = { ...mesh, x: 15, rotationX: 20, mirrorZ: true };
  const input = { projectName: "LYL fallback", createdAt: 1, modifiedAt: 2, shapes: [box, next], history: [editorHistoryEntry([box, mesh], []), editorHistoryEntry([box, next], ["fallback-object"])], historyIndex: 1, assets: [], workspace: DEFAULT_WORKPLANE_WORKSPACE, snapGrid: DEFAULT_SNAP_GRID, placementElevation: 0 };
  const files = unzipSync(await exportLylProject(input));
  const document = JSON.parse(strFromU8(files["project.json"])) as SkfProjectDocumentV1;
  const nodes = document.states.flatMap((s) => s.nodes).filter((n) => n.objectId === mesh.id);
  nodes.forEach((node) => { node.definition.kind = "archPart"; node.definition.archPartModel = "rundbogenfenster"; });
  const bytes = () => { files["project.json"] = strToU8(JSON.stringify(document)); return zipSync(files); };
  return { files, document, nodes, bytes };
}

it("requires explicit approval, retains supported objects and restores mesh transforms/history", async () => {
  const f = await fixture();
  await expect(importSkfProject(f.bytes())).rejects.toBeInstanceOf(LylMeshFallbackAvailable);
  const restored = await importSkfProject(f.bytes(), { allowLylMeshFallback: true });
  expect(restored.shapes[0].kind).toBe("box");
  expect(restored.shapes[1]).toMatchObject({ kind: "mesh", name: "Upstream part (LYL geometry only)", x: 15, rotationX: 20, mirrorZ: true, importedMesh: { triangleCount: 12 } });
  expect(restored.shapes[1]).not.toHaveProperty("archPartModel");
  expect(restored.history).toHaveLength(2);
  expect(restored.history[0].shapes[1].x).toBe(0);
  expect(restored.importWarnings).toHaveLength(1);
  const input = { ...restored };
  const saved = await importSkfProject(await exportSkfProject(input));
  expect(saved.shapes).toEqual(restored.shapes);
  expect(saved.history).toEqual(restored.history);
});

it.each(["vase", "loft", "patties", "skadis"] as const)("uses retained mesh for incompatible %s without regenerating a source", async (kind) => {
  const f = await fixture();
  f.nodes.forEach((node) => { node.definition.kind = kind; if (kind === "skadis") node.definition.width = 300; });
  const sourceImporter = vi.fn();
  const restored = await importSkfProject(f.bytes(), { allowLylMeshFallback: true, sourceImporter });
  expect(restored.shapes[1].kind).toBe("mesh");
  expect(sourceImporter).not.toHaveBeenCalled();
});

it("refuses missing saved geometry and does not treat arbitrary assets as meshes", async () => {
  const f = await fixture();
  f.nodes.forEach((node) => { delete node.importedMesh; });
  await expect(importSkfProject(f.bytes(), { allowLylMeshFallback: true })).rejects.toThrow("no standalone saved mesh");
});

it("does not pretend an unsupported post-mesh deformation was baked", async () => {
  const f = await fixture();
  f.nodes.forEach((node) => { node.definition.extrudeTwist = 45; });
  await expect(importSkfProject(f.bytes(), { allowLylMeshFallback: true })).rejects.toThrow("not known to be baked");
});

it("retains supported local-frame taper settings during geometry-only conversion", async () => {
  const f = await fixture();
  f.nodes.forEach((node) => { node.definition.taperTopWidth = 5; node.definition.taperTopDepth = 8; });
  const restored = await importSkfProject(f.bytes(), { allowLylMeshFallback: true });
  expect(restored.shapes[1]).toMatchObject({ taperTopWidth: 5, taperTopDepth: 8 });
});

it.each([
  (node: SkfShapeNodeV1) => { node.definition.width = -10; },
  (node: SkfShapeNodeV1) => { node.definition.rotationX = "bad"; },
  (node: SkfShapeNodeV1) => { node.importedMesh!.triangleCount = 1; },
  (node: SkfShapeNodeV1) => { node.importedMesh!.baseWidth = 0; },
])("does not bypass transform or saved mesh validation", async (mutate) => {
  const f = await fixture();
  f.nodes.forEach(mutate);
  await expect(importSkfProject(f.bytes(), { allowLylMeshFallback: true })).rejects.toThrow();
});

it("still verifies asset hashes, including fallback meshes", async () => {
  const f = await fixture();
  const asset = f.document.assets.find((a) => a.kind === "derived-mesh")!;
  f.files[asset.path][16] ^= 1;
  await expect(importSkfProject(f.bytes(), { allowLylMeshFallback: true })).rejects.toThrow("integrity check");
});

it("rejects non-finite saved coordinates even when the asset hash is correct", async () => {
  const f = await fixture();
  const asset = f.document.assets.find((a) => a.kind === "derived-mesh")!;
  const bytes = f.files[asset.path];
  new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).setFloat64(16, NaN, true);
  asset.sha256 = await sha256Hex(bytes);
  await expect(importSkfProject(f.bytes(), { allowLylMeshFallback: true })).rejects.toThrow("invalid triangles");
});

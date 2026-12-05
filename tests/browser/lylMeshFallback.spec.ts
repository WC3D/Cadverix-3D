import { expect, test } from "@playwright/test";
import { createHash } from "node:crypto";
import { zipSync, strToU8 } from "fflate";
import * as THREE from "three";

function lylFixture(savedMesh = true) {
  const geometry = new THREE.BoxGeometry(10, 10, 10).toNonIndexed();
  const positions = Array.from(geometry.getAttribute("position").array);
  geometry.dispose();
  const bytes = new Uint8Array(16 + positions.length * 8);
  bytes.set(strToU8("LYLMSH1\0"));
  const view = new DataView(bytes.buffer); view.setUint32(8, positions.length, true);
  positions.forEach((v, i) => view.setFloat64(16 + i * 8, v, true));
  const base = { color: "#5c8aa8", x: 0, z: 0, elevation: 0, width: 10, depth: 10, height: 10, size: 10, rotation: 0 };
  const document = {
    schema: "com.layerling.project", formatVersion: 2, minimumReaderVersion: 2, createdWithVersion: "Layerling fixture",
    metadata: { projectName: "Compatibility sample", units: "mm", createdAt: "2026-12-05T00:00:00.000Z", modifiedAt: "2026-12-05T00:00:00.000Z" },
    assets: savedMesh ? [{ id: "mesh-asset", kind: "derived-mesh", path: "meshes/part.lylmesh", mediaType: "application/vnd.layerling.mesh", byteLength: bytes.byteLength, sha256: createHash("sha256").update(bytes).digest("hex") }] : [],
    sceneStateId: "state-1",
    states: [{ id: "state-1", rootNodeIds: ["box-node", "part-node"], nodes: [
      { nodeId: "box-node", objectId: "box", objectType: "native", workplaneId: "base", definition: { ...base, id: "box", name: "Editable box", kind: "box", x: 20 } },
      { nodeId: "part-node", objectId: "part", objectType: "native", workplaneId: "base", definition: { ...base, id: "part", name: "Building part", kind: "archPart", archPartModel: "rundbogenfenster" },
        ...(savedMesh ? { importedMesh: { meshAssetId: "mesh-asset", baseWidth: 10, baseDepth: 10, baseHeight: 10, triangleCount: 12, sourceFormat: "json" } } : {}) },
    ] }],
    history: { index: 0, entries: [{ stateId: "state-1", selectedObjectIds: [] }] },
    features: [], sketches: [], groups: [], exactCad: [], workplanes: [{ id: "base", kind: "base", elevation: 0 }],
    editor: { workspace: {}, snapGrid: "1.0 mm", selectedWorkplaneId: "base", placementElevation: 0 },
  };
  return { name: "compatibility.lyl", mimeType: "application/vnd.layerling.project+zip",
    buffer: Buffer.from(zipSync({ "project.json": strToU8(JSON.stringify(document)), ...(savedMesh ? { "meshes/part.lylmesh": bytes } : {}) })) };
}
const scene = async (page: import("@playwright/test").Page) => JSON.parse(await page.locator("[data-codex-state]").textContent() ?? "{}");
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const original = window.fetch.bind(window);
    window.fetch = (url, init) => /\/api\/(?:cadverix|sketchforge)-mcp/.test(String(url)) ? Promise.resolve(new Response("", { status: 404 })) : original(url, init);
  });
  await page.goto("/");
});
test("geometry-only LYL import asks first, traps focus and allows cancellation without creating a project", async ({ page }) => {
  await page.locator('input[type="file"][accept*=".lyl"]').first().setInputFiles(lylFixture());
  const dialog = page.getByRole("dialog", { name: "Import saved geometry instead?" });
  await expect(dialog).toBeVisible();
  const cancel = dialog.getByRole("button", { name: "Cancel", exact: true });
  await expect(cancel).toBeFocused();
  await cancel.press("Shift+Tab");
  await expect(dialog.getByRole("button", { name: "Import saved geometry", exact: true })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
  expect(JSON.parse(await page.locator("[data-codex-projects]").textContent() ?? "[]")).toEqual([]);
});
test("approved LYL import preserves editable objects, labels converted meshes and survives reload", async ({ page }) => {
  const errors: string[] = []; page.on("pageerror", (e) => errors.push(e.message));
  await page.locator('input[type="file"][accept*=".lyl"]').first().setInputFiles(lylFixture());
  await page.getByRole("dialog", { name: "Import saved geometry instead?" }).getByRole("button", { name: "Import saved geometry", exact: true }).click();
  await expect.poll(async () => (await scene(page)).shapeCount).toBe(2);
  const before = (await scene(page)).shapes;
  expect(before.map((s: { kind: string }) => s.kind)).toEqual(["box", "mesh"]);
  expect(before[1].name).toContain("LYL geometry only");
  await page.reload();
  await expect.poll(async () => (await scene(page)).shapeCount).toBe(2);
  expect((await scene(page)).shapes).toEqual(before);
  expect(errors).toEqual([]);
});
test("a LYL generator without saved geometry is not guessed or opened empty", async ({ page }) => {
  await page.locator('input[type="file"][accept*=".lyl"]').first().setInputFiles(lylFixture(false));
  await expect(page.getByRole("dialog", { name: "Import saved geometry instead?" })).toHaveCount(0);
  await expect(page.locator(".dashboard-import-notice").first()).toContainText("no standalone saved mesh");
  expect(JSON.parse(await page.locator("[data-codex-projects]").textContent() ?? "[]")).toEqual([]);
});

test("cancelling fallback from the editor leaves the current project untouched", async ({ page }) => {
  await page.getByRole("button", { name: "Create new 3D design", exact: true }).click();
  await page.getByRole("button", { name: "Add shape", exact: true }).click();
  await page.getByRole("button", { name: "Box", exact: true }).click();
  await expect.poll(async () => (await scene(page)).shapeCount).toBe(1);
  const before = (await scene(page)).shapes, url = page.url();
  await page.locator('input[type="file"][accept=".skf,.lyl"]').setInputFiles(lylFixture());
  const dialog = page.getByRole("dialog", { name: "Import saved geometry instead?" });
  await expect(dialog).toBeVisible();
  expect(await dialog.evaluate((node) => node.matches(":modal"))).toBe(true);
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(page.url()).toBe(url);
  expect((await scene(page)).shapes).toEqual(before);
});

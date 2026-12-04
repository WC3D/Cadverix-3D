import { expect, test, type Page } from "@playwright/test";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { strFromU8, unzipSync } from "fflate";

const scene = async (page: Page) => JSON.parse(await page.locator("[data-codex-state]").textContent() ?? "{}");
function input(page: Page, label: string) {
  return page.locator(".shape-inspector .range-property").filter({ has: page.locator(".range-property-name", { hasText: new RegExp(`^${label}$`) }) }).locator('input[type="text"]');
}
async function revision(page: Page) {
  return page.evaluate(() => JSON.parse(localStorage.getItem("sketchForge.projects") ?? "[]").find((project: { id: string }) => project.id === new URL(location.href).searchParams.get("project"))?.revision ?? 0);
}
async function viewportHash(page: Page) {
  const image = await page.evaluate(async () => {
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    return (window as unknown as { sketchforgeCaptureCanvas: () => string }).sketchforgeCaptureCanvas();
  });
  return createHash("sha256").update(image).digest("hex");
}

async function savedField(page: Page, field: string) {
  const bytes = await page.evaluate(() => new Promise<number[]>((resolve, reject) => {
    const open = indexedDB.open("sketchForge.projectShapes", 3);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const request = open.result.transaction("projectShapes", "readonly").objectStore("projectShapes").get(new URL(location.href).searchParams.get("project")!);
      request.onsuccess = () => { open.result.close(); resolve(Array.from(request.result?.skfPackage ?? [])); };
      request.onerror = () => { open.result.close(); reject(request.error); };
    };
  }));
  if (!bytes.length) return undefined;
  const document = JSON.parse(strFromU8(unzipSync(new Uint8Array(bytes))["project.json"]));
  const state = document.states.find((state: { id: string }) => state.id === document.sceneStateId);
  return state.nodes.find((node: { nodeId: string }) => node.nodeId === state.rootNodeIds[0])?.definition[field];
}

const cases = [
  { name: "Screw boss", kind: "screwBoss", field: "Pocket Diameter", stored: "screwBossHole", value: 4.8 },
  { name: "Snap-fit", kind: "snapFit", field: "Undercut", stored: "snapFitUndercut", value: 1.5 },
  { name: "Rib / gusset", kind: "rib", field: "Width", stored: "width", value: 30 },
  { name: "Connector opening", kind: "port", field: "Extra Clearance", stored: "portClearance", value: 0.5 },
];
for (const { name, kind, field, stored, value } of cases) test(`${name}: live geometry, undo/redo, saved settings and 3MF export`, async ({ page }) => {
  const errors: string[] = [], requests: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("requestfailed", (request) => { if (!request.failure()?.errorText.includes("ABORTED")) requests.push(request.url()); });
  await page.addInitScript(() => {
    const original = window.fetch.bind(window);
    window.fetch = (url, init) => /\/api\/(?:cadverix|sketchforge)-mcp/.test(String(url)) ? Promise.resolve(new Response("", { status: 404 })) : original(url, init);
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Create new 3D design", exact: true }).click();
  const initial = await revision(page);
  await page.getByRole("button", { name: "Add generator", exact: true }).click();
  await page.getByRole("button", { name, exact: true }).click();
  await expect.poll(async () => (await scene(page)).shapes[0]?.kind).toBe(kind);
  await expect.poll(() => revision(page)).toBeGreaterThan(initial);
  if (kind === "rib") await page.getByRole("combobox", { name: "Rib Style", exact: true }).selectOption("gusset");
  if (kind === "port") await page.getByRole("combobox", { name: "Connector", exact: true }).selectOption("HDMI");
  await page.mouse.move(10, 10);
  const before = await viewportHash(page), saved = await revision(page);
  const property = input(page, field), oldValue = await property.inputValue();
  await property.fill(String(value)); await property.press("Enter");
  await expect.poll(async () => Number(await property.inputValue())).toBe(value);
  await page.mouse.move(10, 10);
  await expect.poll(() => viewportHash(page)).not.toBe(before);
  const after = await viewportHash(page);
  await expect.poll(() => revision(page)).toBeGreaterThan(saved);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(property).toHaveValue(oldValue);
  await page.mouse.move(10, 10);
  await expect.poll(() => viewportHash(page)).toBe(before);
  const undoRevision = await revision(page);
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await expect.poll(async () => Number(await property.inputValue())).toBe(value);
  await expect.poll(() => revision(page)).toBeGreaterThan(undoRevision);
  await expect.poll(() => savedField(page, stored)).toBe(value);
  await page.reload();
  await page.locator(".scene-shape-row").filter({ hasText: name }).first().click();
  await expect.poll(async () => Number(await input(page, field).inputValue())).toBe(value);
  if (kind === "rib") await expect(page.getByRole("combobox", { name: "Rib Style", exact: true })).toHaveValue("gusset");
  if (kind === "port") await expect(page.getByRole("combobox", { name: "Opening Profile", exact: true })).toHaveValue("hdmi");
  await page.mouse.move(10, 10);
  await expect.poll(() => viewportHash(page)).toBe(after);
  if (kind === "screwBoss") {
    await page.getByRole("button", { name: "Hole", exact: true }).click();
    await page.mouse.move(10, 10);
    await expect.poll(() => viewportHash(page)).not.toBe(after);
    await page.getByRole("button", { name: "Solid", exact: true }).click();
    await page.mouse.move(10, 10);
    await expect.poll(() => viewportHash(page)).toBe(after);
  }
  if (kind === "port") {
    await input(page, "Length").fill("30"); await input(page, "Length").press("Enter");
    await page.getByRole("button", { name: "Add shape", exact: true }).click();
    await page.getByRole("button", { name: "Box", exact: true }).click();
    await page.keyboard.press("ControlOrMeta+a");
    await expect.poll(async () => (await scene(page)).selectedIds.length).toBe(2);
    await page.locator('[data-tool-group="combine"]').getByRole("button", { name: "Group", exact: true }).click();
    await expect.poll(async () => (await scene(page)).shapeCount).toBe(1);
    await expect.poll(async () => (await scene(page)).shapes[0]?.importedTriangles).toBeGreaterThan(12);
  }
  await page.getByRole("button", { name: "Export", exact: true }).click();
  await page.getByRole("radio", { name: /^3MF:/ }).click();
  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export 3MF", exact: true }).click();
  const download = await downloading;
  const files = unzipSync(await readFile((await download.path())!));
  const model = strFromU8(files["3D/3dmodel.model"]);
  expect((model.match(/<vertex\b/g) ?? []).length).toBeGreaterThan(3);
  expect((model.match(/<triangle\b/g) ?? []).length).toBeGreaterThan(3);
  expect(errors).toEqual([]); expect(requests).toEqual([]);
});

import { expect, test, type Page } from "@playwright/test";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { strFromU8, unzipSync } from "fflate";

const scene = async (page: Page) => JSON.parse(await page.locator("[data-codex-state]").textContent() ?? "{}");
const input = (page: Page, label: string) => page.locator(".shape-inspector .range-property").filter({ has: page.locator(".range-property-name", { hasText: new RegExp(`^${label}$`) }) }).locator('input[type="text"]');
async function canvasHash(page: Page) {
  const data = await page.evaluate(async () => {
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    return (window as unknown as { sketchforgeCaptureCanvas: () => string }).sketchforgeCaptureCanvas();
  });
  return createHash("sha256").update(data).digest("hex");
}
async function savedField(page: Page, field: string) {
  const bytes = await page.evaluate(() => new Promise<number[]>((resolve, reject) => {
    const open = indexedDB.open("sketchForge.projectShapes", 3);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const read = open.result.transaction("projectShapes", "readonly").objectStore("projectShapes").get(new URL(location.href).searchParams.get("project")!);
      read.onsuccess = () => { open.result.close(); resolve(Array.from(read.result?.skfPackage ?? [])); };
      read.onerror = () => { open.result.close(); reject(read.error); };
    };
  }));
  if (!bytes.length) return undefined;
  const document = JSON.parse(strFromU8(unzipSync(new Uint8Array(bytes))["project.json"]));
  const state = document.states.find((state: { id: string }) => state.id === document.sceneStateId);
  return state.nodes.find((node: { nodeId: string }) => node.nodeId === state.rootNodeIds[0])?.definition[field];
}
const cases = [
  { name: "Gridfinity", kind: "gridfinity", field: "Wall Thickness", stored: "gridfinityWallThickness", value: 1.5 },
  { name: "Print-in-place hinge", kind: "hinge", field: "Hinge Clearance", stored: "hingeClearance", value: 0.6 },
  { name: "Curved Cone", kind: "curvedCone", field: "Side Bend", stored: "curvedConeBend", value: 0.5, inputValue: 50 },
  { name: "Paraboloid", kind: "paraboloid", field: "Steps", stored: "steps", value: 48 },
  { name: "GT2 Pulley", kind: "pulley", field: "Teeth", stored: "teeth", value: 30 },
  { name: "Hirth Joint", kind: "hirth", field: "Tooth Height", stored: "toothSize", value: 3.5 },
  { name: "Knurled grip", kind: "knurl", field: "Groove Depth", stored: "knurlDepth", value: 1 },
];
for (const { name, kind, field, stored, value, inputValue = value } of cases) test(`${name}: editable geometry, history, saved state and 3MF mesh`, async ({ page }) => {
  const errors: string[] = [], failures: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("requestfailed", (request) => { if (!request.failure()?.errorText.includes("ABORTED")) failures.push(request.url()); });
  await page.addInitScript(() => {
    const original = window.fetch.bind(window);
    window.fetch = (url, init) => /\/api\/(?:cadverix|sketchforge)-mcp/.test(String(url)) ? Promise.resolve(new Response("", { status: 404 })) : original(url, init);
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Create new 3D design", exact: true }).click();
  await page.getByRole("button", { name: "Add generator", exact: true }).click();
  await page.getByRole("button", { name, exact: true }).click();
  await expect.poll(async () => (await scene(page)).shapes[0]?.kind).toBe(kind);
  if (kind === "knurl") await page.getByRole("combobox", { name: "Knurl Pattern", exact: true }).selectOption("diamond");
  await page.mouse.move(10, 10);
  const before = await canvasHash(page), oldValue = await input(page, field).inputValue();
  await input(page, field).fill(String(inputValue)); await input(page, field).press("Enter");
  await expect.poll(async () => Number(await input(page, field).inputValue())).toBe(inputValue);
  await page.mouse.move(10, 10);
  await expect.poll(() => canvasHash(page)).not.toBe(before);
  const after = await canvasHash(page);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(input(page, field)).toHaveValue(oldValue);
  await page.mouse.move(10, 10); await expect.poll(() => canvasHash(page)).toBe(before);
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await expect.poll(() => savedField(page, stored)).toBe(value);
  if (kind === "gridfinity" || kind === "hinge") {
    await page.mouse.move(10, 10);
    await expect.poll(() => canvasHash(page)).toBe(after);
  }
  await page.reload();
  await page.locator(".scene-shape-row").filter({ hasText: name }).first().click();
  await expect.poll(async () => Number(await input(page, field).inputValue())).toBe(inputValue);
  if (kind === "knurl") await expect(page.getByRole("combobox", { name: "Knurl Pattern", exact: true })).toHaveValue("diamond");
  await page.mouse.move(10, 10); await expect.poll(() => canvasHash(page)).toBe(after);
  await page.getByRole("button", { name: "Export", exact: true }).click();
  await page.getByRole("radio", { name: /^3MF:/ }).click();
  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export 3MF", exact: true }).click();
  const download = await downloading, files = unzipSync(await readFile((await download.path())!));
  const model = strFromU8(files["3D/3dmodel.model"]);
  expect((model.match(/<triangle\b/g) ?? []).length).toBeGreaterThan(50);
  if (kind === "pulley") {
    const x = [...model.matchAll(/<vertex\b[^>]*\bx="([^"]+)"/g)].map((match) => Number(match[1]));
    const actual = Math.max(...x) - Math.min(...x);
    expect(actual).toBeCloseTo(30 * 2 / Math.PI - 0.508 + 3, 2);
  }
  await page.getByRole("radio", { name: /^LYL:/ }).click();
  const lylDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export Layerling Project", exact: true }).click();
  const lyl = JSON.parse(strFromU8(unzipSync(await readFile((await (await lylDownload).path())!))["project.json"]));
  const lylState = lyl.states.find((state: { id: string }) => state.id === lyl.sceneStateId);
  expect(lylState.nodes.find((node: { nodeId: string }) => node.nodeId === lylState.rootNodeIds[0]).definition[stored]).toBe(value);
  expect(errors).toEqual([]); expect(failures).toEqual([]);
});

for (const { name } of cases) test(`${name}: native STEP worker download`, async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() => {
    const original = window.fetch.bind(window);
    window.fetch = (url, init) => /\/api\/(?:cadverix|sketchforge)-mcp/.test(String(url)) ? Promise.resolve(new Response("", { status: 404 })) : original(url, init);
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Create new 3D design", exact: true }).click();
  await page.getByRole("button", { name: "Add generator", exact: true }).click();
  await page.getByRole("button", { name, exact: true }).click();
  await page.getByRole("button", { name: "Export", exact: true }).click();
  await page.getByRole("radio", { name: /^STEP:/ }).click();
  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export STEP", exact: true }).click();
  const step = await readFile((await (await downloading).path())!, "utf8");
  expect(step).toContain("ISO-10303-21");
  expect(step).toMatch(/MANIFOLD_SOLID_BREP/);
  expect(step).not.toMatch(/FACETED_BREP/);
  expect(errors).toEqual([]);
});

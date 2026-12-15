import { expect, test, type Page } from "@playwright/test";
import { chooseModifyTool } from "./helpers/modifyTools";
import { strToU8, zipSync, unzipSync } from "fflate";
import { readFile } from "node:fs/promises";
const scene = async (page: Page) => JSON.parse(await page.locator("[data-codex-state]").textContent() ?? "{}");
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const fetch = window.fetch.bind(window);
    window.fetch = (input, init) => /\/api\/(?:cadverix|sketchforge)-mcp/.test(String(input)) ? Promise.resolve(new Response("", { status: 404 })) : fetch(input, init);
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Create new 3D design", exact: true }).click();
});
test("XYZ patterns preview without committing, apply once, and undo", async ({ page }) => {
  await page.getByRole("button", { name: "Add shape", exact: true }).click();
  await page.getByRole("button", { name: "Box", exact: true }).click();
  await chooseModifyTool(page, "3D pattern / array");
  await page.getByLabel("Pattern Z (height) count", { exact: true }).fill("2");
  await page.getByRole("button", { name: "Preview pattern", exact: true }).click();
  await expect.poll(async () => (await scene(page)).shapeCount).toBe(1);
  await page.getByRole("button", { name: "Create pattern", exact: true }).click();
  await expect.poll(async () => (await scene(page)).shapeCount).toBe(4);
  const grid = (await scene(page)).shapes;
  expect(grid.map((shape: { elevation: number }) => shape.elevation).sort((a: number, b: number) => a - b)).toEqual([0, 0, 30, 30]);
  expect(new Set(grid.map((shape: { z: number }) => shape.z)).size).toBe(1);
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect.poll(async () => (await scene(page)).shapeCount).toBe(1);
});
test("exports a compatible editable Layerling project", async ({ page }) => {
  await page.getByRole("button", { name: "Add shape", exact: true }).click();
  await page.getByRole("button", { name: "Box", exact: true }).click();
  await page.getByRole("button", { name: "Add note", exact: true }).click();
  await page.locator(".three-workplane-host").click({ position: { x: 200, y: 240 } });
  await page.getByPlaceholder("Write a note...").fill("Check this face");
  await page.getByRole("button", { name: "Export", exact: true }).click();
  await page.getByRole("radio", { name: "LYL: Layerling project", exact: true }).click();
  await expect(page.getByLabel("Saved project action history", { exact: true })).toBeVisible();
  const downloaded = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export Layerling Project", exact: true }).click();
  const projectDownload = await downloaded;
  expect(projectDownload.suggestedFilename()).toMatch(/\.lyl$/);
  const files = unzipSync(await readFile((await projectDownload.path())!));
  const document = JSON.parse(Buffer.from(files["project.json"]).toString());
  expect(document.schema).toBe("com.layerling.project");
  expect(document.states.some((state: { notes?: Array<{ text: string }> }) => state.notes?.some((note) => note.text === "Check this face"))).toBe(true);
});
test("shells overlapping grouped boxes as one solid and restores the editable group on undo", async ({ page }) => {
  for (let i = 0; i < 2; i++) {
    await page.getByRole("button", { name: "Add shape", exact: true }).click();
    await page.getByRole("button", { name: "Box", exact: true }).click();
  }
  for (let i = 0; i < 10; i++) await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Control+a");
  await page.getByRole("button", { name: "Quick Group" }).click();
  await expect.poll(async () => (await scene(page)).shapes[0].groupedCount).toBe(2);
  const group = (await scene(page)).shapes;
  expect(group[0].width).toBe(30);
  await page.getByRole("button", { name: "Quick Shell" }).click();
  await page.getByRole("button", { name: "Apply shell" }).click();
  await expect(page.locator(".editor-toast")).toContainText("Shelled", { timeout: 15000 });
  const result = (await scene(page)).shapes;
  expect(result).toHaveLength(1);
  expect(result[0]).toMatchObject({ width: 30, height: 20, depth: 20, groupedCount: 0 });
  expect(result[0].cadBrepLength).toBeGreaterThan(0);
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect.poll(async () => (await scene(page)).shapes).toEqual(group);
});
test("shells a box in the browser worker and preserves exact CAD geometry", async ({ page }) => {
  test.setTimeout(90000);
  await page.getByRole("button", { name: "Add shape", exact: true }).click();
  await page.getByRole("button", { name: "Box", exact: true }).click();
  await chooseModifyTool(page, "Shell / hollow");
  await page.getByRole("button", { name: "Apply shell", exact: true }).click();
  await expect(page.locator(".editor-toast")).toContainText("Shelled", { timeout: 65000 });
  expect((await scene(page)).shapes[0].cadBrepLength).toBeGreaterThan(0);
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  expect((await scene(page)).shapes[0].kind).toBe("box");
});
test("imports nested cross-file 3MF components with local ID collisions", async ({ page }) => {
  const ns = 'xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:p="http://schemas.microsoft.com/3dmanufacturing/production/2015/06"';
  const archive = zipSync({
    "_rels/.rels": strToU8('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>'),
    "3D/3dmodel.model": strToU8(`<model ${ns} unit="millimeter" requiredextensions="p"><resources><object id="1"><components><component objectid="1" p:path="/3D/Objects/part.model" transform="1 0 0 0 1 0 0 0 1 10 0 0"/></components></object></resources><build><item objectid="1"/></build></model>`),
    "3D/Objects/part.model": strToU8(`<model ${ns} unit="millimeter"><resources><object id="1"><mesh><vertices><vertex x="0" y="0" z="0"/><vertex x="20" y="0" z="0"/><vertex x="0" y="20" z="0"/><vertex x="0" y="0" z="20"/></vertices><triangles><triangle v1="0" v2="2" v3="1"/><triangle v1="0" v2="1" v3="3"/><triangle v1="0" v2="3" v3="2"/><triangle v1="1" v2="2" v3="3"/></triangles></mesh></object></resources></model>`),
  });
  await page.locator('input[type="file"][accept^=".3mf"]').setInputFiles({ name: "assembly.3mf", mimeType: "model/3mf", buffer: Buffer.from(archive) });
  await expect.poll(async () => (await scene(page)).shapeCount).toBe(1);
  expect((await scene(page)).shapes[0].width).toBeCloseTo(20);
});
test("splits disconnected bodies from the Combine toolbar and undoes as one action", async ({ page }) => {
  const ns = 'xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"';
  const vertices = [
    [0, 0, 0], [10, 0, 0], [0, 10, 0], [0, 0, 10],
    [30, 0, 0], [40, 0, 0], [30, 10, 0], [30, 0, 10],
  ].map(([x, y, z]) => `<vertex x="${x}" y="${y}" z="${z}"/>`).join("");
  const triangles = [[0, 2, 1], [0, 1, 3], [0, 3, 2], [1, 2, 3], [4, 6, 5], [4, 5, 7], [4, 7, 6], [5, 6, 7]]
    .map(([v1, v2, v3]) => `<triangle v1="${v1}" v2="${v2}" v3="${v3}"/>`).join("");
  const archive = zipSync({
    "_rels/.rels": strToU8('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>'),
    "3D/3dmodel.model": strToU8(`<model ${ns} unit="millimeter"><resources><object id="1" type="model"><mesh><vertices>${vertices}</vertices><triangles>${triangles}</triangles></mesh></object></resources><build><item objectid="1"/></build></model>`),
  });
  await page.locator('input[type="file"][accept^=".3mf"]').setInputFiles({ name: "disconnected.3mf", mimeType: "model/3mf", buffer: Buffer.from(archive) });
  await expect.poll(async () => (await scene(page)).shapeCount).toBe(1);
  await expect(page.locator('[data-tool-group="combine"]').getByRole("button", { name: "Split by plane", exact: true })).toBeVisible();
  await page.getByRole("treeitem").filter({ hasText: "disconnected" }).first().click();
  const splitBodies = page.getByRole("button", { name: "Bodies split", exact: true });
  await expect(splitBodies).toBeEnabled();
  await splitBodies.click();
  await expect.poll(async () => (await scene(page)).shapeCount).toBe(2);
  expect((await scene(page)).selectedIds).toHaveLength(2);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect.poll(async () => (await scene(page)).shapeCount).toBe(1);
});
test("printer settings and local recovery snapshots survive reload", async ({ page }) => {
  await page.getByRole("button", { name: "Add shape", exact: true }).click();
  await page.getByRole("button", { name: "Box", exact: true }).click();
  await page.getByRole("button", { name: "Workspace settings", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Workspace settings", exact: true });
  await dialog.getByRole("button", { name: "Workplane", exact: true }).click();
  await page.getByLabel("Printer preset", { exact: true }).selectOption("bambu-a1-mini");
  await dialog.getByRole("button", { name: "Close settings", exact: true }).first().click();
  await expect(page.locator(".printer-status")).toContainText("180 × 180 × 180");
  await page.reload();
  await expect(page.locator(".printer-status")).toContainText("180 × 180 × 180");
  await expect.poll(async () => (await scene(page)).shapeCount).toBe(1);
  const originalUrl = page.url();
  // HTTP LAN deployments may not expose crypto.randomUUID.
  await page.evaluate(() => Object.defineProperty(crypto, "randomUUID", { value: undefined, configurable: true }));
  await page.getByRole("button", { name: "Home dashboard", exact: true }).click();
  await page.getByRole("button", { name: "Storage & backups", exact: true }).click();
  const downloaded = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download backup", exact: true }).click();
  const backupDownload = await downloaded;
  expect(unzipSync(await readFile((await backupDownload.path())!))["project.json"]).toBeDefined();
  await page.getByRole("button", { name: "Snapshot now", exact: true }).click();
  await expect(page.getByRole("button", { name: "Snapshot now", exact: true })).toBeEnabled();
  await expect(page.getByRole("status")).toContainText("Snapshot saved locally");
  await expect(page.getByRole("button", { name: "Restore as copy", exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "Restore as copy", exact: true }).first().click();
  await expect(page).toHaveURL(/project=/);
  await expect.poll(async () => (await scene(page)).shapeCount).toBe(1);
  expect(page.url()).not.toBe(originalUrl);
});

test("fractional viewport edits convert to millimeters without rounding an untouched value", async ({ page }) => {
  await page.getByRole("button", { name: "Add shape", exact: true }).click();
  await page.getByRole("button", { name: "Box", exact: true }).click();
  await page.getByRole("button", { name: "Workspace settings", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Workspace settings", exact: true });
  await dialog.getByRole("button", { name: "Measurement", exact: true }).click();
  await dialog.locator(".workspace-select").filter({ hasText: /^Units/ }).locator("select").selectOption("Imperial");
  await dialog.getByRole("button", { name: "Close settings", exact: true }).first().click();
  const dimension = page.getByRole("button", { name: "width dimension", exact: true }).first();
  await page.getByRole("button", { name: "Resize", exact: true }).first().click();
  await expect(dimension).toHaveText("25/32");
  await dimension.click();
  await page.getByRole("textbox", { name: "width dimension", exact: true }).press("Enter");
  expect((await scene(page)).shapes[0].width).toBe(20);
  await dimension.click();
  const input = page.getByRole("textbox", { name: "width dimension", exact: true });
  await input.fill("1 5/8"); await input.press("Enter");
  await expect.poll(async () => (await scene(page)).shapes[0].width).toBeCloseTo(41.275, 3);
});

test("sketch clipboard and corner fillet preserve connected geometry and undo", async ({ page }) => {
  await page.getByRole("tab", { name: "Sketch", exact: true }).click();
  await page.getByRole("button", { name: "Sketch to 3D options" }).click();
  await page.getByRole("menuitem", { name: /^Extrude sketch/ }).click();
  await page.getByRole("button", { name: "XZ · Top", exact: true }).click();
  await page.getByRole("button", { name: "Line", exact: true }).click();
  await page.touchscreen.tap(600, 600); await page.touchscreen.tap(850, 600); await page.touchscreen.tap(850, 450);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Select", exact: true }).click();
  const points = page.locator('.sketch-points [data-sketch-entity="point"]');
  await points.nth(1).click();
  await page.getByRole("button", { name: "Fillet corner", exact: true }).click();
  await expect(page.locator(".sketch-segments path")).toHaveCount(3);
  await expect(page.locator(".sketch-segments path").last()).toHaveAttribute("d", /C/);
  await page.keyboard.press("ControlOrMeta+a");
  await page.getByRole("button", { name: "Sketch duplicate", exact: true }).click();
  await expect(page.locator(".sketch-segments path")).toHaveCount(6);
  await page.getByRole("button", { name: "Sketch undo", exact: true }).click();
  await expect(page.locator(".sketch-segments path")).toHaveCount(3);
});

test("sketch Trim/Extend reaches a boundary and supports undo and redo", async ({ page }) => {
  await page.getByRole("tab", { name: "Sketch", exact: true }).click();
  await page.getByRole("button", { name: "Sketch to 3D options" }).click();
  await page.getByRole("menuitem", { name: /^Extrude sketch/ }).click();
  await page.getByRole("button", { name: "XZ · Top", exact: true }).click();
  const clickPoint = async (x: number, z: number) => {
    const screen = await page.locator("svg.sketch-plate").evaluate((svg: SVGSVGElement, point) => {
      const position = svg.createSVGPoint();
      position.x = point.x; position.y = point.z;
      const screen = position.matrixTransform(svg.getScreenCTM()!);
      return { x: screen.x, y: screen.y };
    }, { x, z });
    await page.mouse.click(screen.x, screen.y);
  };
  await clickPoint(-40, 0); await clickPoint(0, 0);
  await page.getByRole("button", { name: "Line", exact: true }).click();
  await clickPoint(20, -20); await clickPoint(20, 20);
  const segments = page.locator(".sketch-segments path");
  await expect(segments).toHaveCount(2);
  await page.getByRole("button", { name: "Extend Entities", exact: true }).click();
  await expect(page.getByRole("button", { name: "Extend Entities", exact: true })).toHaveAttribute("aria-pressed", "true");
  await clickPoint(-5, 0);
  await expect(page.locator(".editor-toast")).toContainText("Line extended");
  await expect(segments).toHaveCount(3);
  const extended = await segments.evaluateAll((paths) => paths.map((path) => path.getAttribute("d")));
  await expect(segments.first()).toHaveAttribute("d", /20 0/);
  await page.getByRole("button", { name: "Sketch undo", exact: true }).click();
  await expect(segments).toHaveCount(2);
  await page.getByRole("button", { name: "Sketch redo", exact: true }).click();
  await expect.poll(() => segments.evaluateAll((paths) => paths.map((path) => path.getAttribute("d")))).toEqual(extended);
  await page.getByRole("button", { name: "Trim Entities", exact: true }).click();
  await clickPoint(-20, 0);
  await expect(page.locator(".editor-toast")).toContainText("Line trimmed");
  await expect(segments).toHaveCount(2);
  await page.getByRole("button", { name: "Sketch undo", exact: true }).click();
  await expect.poll(() => segments.evaluateAll((paths) => paths.map((path) => path.getAttribute("d")))).toEqual(extended);
});

test("Repair Sketch highlights and locates endpoints without editing geometry", async ({ page }) => {
  await page.getByRole("tab", { name: "Sketch", exact: true }).click();
  await page.getByRole("button", { name: "Sketch to 3D options" }).click();
  await page.getByRole("menuitem", { name: /^Extrude sketch/ }).click();
  await page.getByRole("button", { name: "XZ · Top", exact: true }).click();
  const clickPoint = async (x: number, z: number) => {
    const screen = await page.locator("svg.sketch-plate").evaluate((svg: SVGSVGElement, point) => {
      const position = svg.createSVGPoint();
      position.x = point.x; position.y = point.z;
      const screen = position.matrixTransform(svg.getScreenCTM()!);
      return { x: screen.x, y: screen.y };
    }, { x, z });
    await page.mouse.click(screen.x, screen.y);
  };
  await clickPoint(-40, 0); await clickPoint(0, 0);
  await page.getByRole("button", { name: "Line", exact: true }).click();
  await clickPoint(20, -20); await clickPoint(20, 20);
  const geometry = () => page.locator(".sketch-segments path").evaluateAll((paths) => paths.map((path) => path.getAttribute("d")));
  const before = await geometry();
  await page.getByRole("button", { name: "Repair Sketch", exact: true }).click();
  const panel = page.getByRole("region", { name: "Repair Sketch inspection" });
  await expect(panel.getByRole("status")).toHaveText("4 open endpoints · 0 possible gaps");
  await expect(page.locator(".sketch-repair-markers circle")).toHaveCount(4);
  await panel.getByRole("button", { name: "Locate next open endpoint" }).click();
  await expect(page.locator(".sketch-points circle.selected")).toHaveCount(1);
  await page.locator(".sketch-points circle").nth(1).click();
  await page.locator(".sketch-points circle").first().click();
  await expect.poll(geometry).toEqual(before);
  await page.getByRole("button", { name: "Sketch undo", exact: true }).click();
  await expect(panel.getByRole("status")).toHaveText("2 open endpoints · 0 possible gaps");
  await expect(page.locator(".sketch-repair-markers circle")).toHaveCount(2);
  await page.getByRole("button", { name: "Sketch redo", exact: true }).click();
  await expect(panel.getByRole("status")).toHaveText("4 open endpoints · 0 possible gaps");
  await expect.poll(geometry).toEqual(before);
  await page.setViewportSize({ width: 390, height: 844 });
  const bounds = (await panel.boundingBox())!;
  expect(bounds.x).toBeGreaterThanOrEqual(0);
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(390);
  await page.getByRole("button", { name: "Select", exact: true }).click();
  await expect(panel).toHaveCount(0);
  await expect(page.locator(".sketch-repair-markers")).toHaveCount(0);
});

test("face pivot rotates around the picked face and lay-flat is undoable", async ({ page }) => {
  await page.getByRole("button", { name: "Add shape", exact: true }).click();
  await page.getByRole("button", { name: "Box", exact: true }).click();
  await page.getByRole("button", { name: "Center view on selection", exact: true }).click();
  await page.keyboard.press("4");
  await chooseModifyTool(page, "Face tools / rotation pivot");
  await page.getByRole("button", { name: "Pick face pivot", exact: true }).click();
  await page.waitForTimeout(350);
  const canvas = page.locator(".workplane-wrap canvas");
  const box = (await canvas.boundingBox())!;
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.locator(".editor-toast")).toContainText("Face pivot set");
  await page.keyboard.press("r");
  await expect.poll(async () => Math.abs((await scene(page)).shapes[0].x)).toBeGreaterThan(1);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await chooseModifyTool(page, "Face tools / rotation pivot");
  await page.getByRole("button", { name: "Lay flat on face", exact: true }).click();
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.locator(".editor-toast")).toContainText("Laid selection flat");
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  expect((await scene(page)).shapes[0].kind).toBe("box");
});

test("phone modeling tools fit the viewport and create a pattern by touch", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Add shape", exact: true }).tap();
  await page.getByRole("button", { name: "Box", exact: true }).tap();
  await chooseModifyTool(page, "3D pattern / array", true);
  const panel = page.getByRole("complementary", { name: "3D pattern", exact: true });
  const bounds = (await panel.boundingBox())!;
  expect(bounds.x).toBeGreaterThanOrEqual(0);
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(390);
  expect(bounds.y + bounds.height).toBeLessThanOrEqual(844);
  expect(bounds.height).toBeLessThan(844 * 0.6);
  await panel.getByRole("button", { name: "Create pattern", exact: true }).tap();
  await expect.poll(async () => (await scene(page)).shapeCount).toBe(2);
  await panel.getByRole("button", { name: "Close", exact: true }).tap();
  await expect(panel).toHaveCount(0);
});

test("circular patterns use a picked workplane center and preserve settings when picking or cancelling", async ({ page }) => {
  await page.getByRole("button", { name: "Add shape", exact: true }).click();
  await page.getByRole("button", { name: "Box", exact: true }).click();
  await page.getByRole("button", { name: "Center view on selection", exact: true }).click();
  await page.keyboard.press("5");
  await chooseModifyTool(page, "3D pattern / array");
  await page.getByLabel("3D pattern type", { exact: true }).selectOption("circular");
  await page.getByLabel("Circular pattern count", { exact: true }).fill("2");
  await page.getByRole("button", { name: "Pick center on workplane", exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByLabel("Circular pattern count", { exact: true })).toHaveValue("2");
  expect((await scene(page)).selectedIds).toHaveLength(1);
  await page.getByRole("button", { name: "Pick center on workplane", exact: true }).click();
  const canvas = (await page.locator(".workplane-wrap canvas").boundingBox())!;
  await page.touchscreen.tap(canvas.x + canvas.width / 2 + 100, canvas.y + canvas.height / 2 + 50);
  await expect(page.getByLabel("3D pattern type", { exact: true })).toHaveValue("circular");
  await expect(page.getByLabel("Circular pattern count", { exact: true })).toHaveValue("2");
  const label = await page.getByLabel("Circular pattern center", { exact: true }).textContent();
  const coordinates = /X ([\d.-]+), Y ([\d.-]+), Z ([\d.-]+)/.exec(label!)!;
  expect(coordinates).not.toBeNull();
  const [x, y, z] = coordinates.slice(1).map(Number);
  expect(Math.hypot(x, y)).toBeGreaterThan(0);
  expect(z).toBe(0);
  await page.getByRole("button", { name: "Pick center on workplane", exact: true }).click();
  await page.getByRole("button", { name: "Cancel picking", exact: true }).click();
  await expect(page.getByLabel("Circular pattern center", { exact: true })).toHaveText(label!);
  await page.getByRole("button", { name: "Create pattern", exact: true }).click();
  await expect.poll(async () => (await scene(page)).shapeCount).toBe(2);
  const shapes = (await scene(page)).shapes;
  expect((shapes[0].x + shapes[1].x) / 2).toBeCloseTo(x, 3);
  expect((shapes[0].z + shapes[1].z) / 2).toBeCloseTo(y, 3);
  expect(shapes[1].elevation).toBe(shapes[0].elevation);
  await page.getByRole("button", { name: "Clear workplane center", exact: true }).click();
  await expect(page.getByLabel("Circular pattern center", { exact: true })).toContainText("world origin");
});

import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { strFromU8, unzipSync } from "fflate";
import type { SkfProjectDocumentV1 } from "../../apps/web/src/lib/skfProject";

const sample = process.env.CADVERIX_LYL_FIXTURE;
test("external grouped latch LYL imports natively, undoes, ungroups and remains editable", async ({ page }) => {
  test.skip(!sample, "Set CADVERIX_LYL_FIXTURE to a private grouped-latch LYL sample");
  const original = await readFile(sample!);
  const document = JSON.parse(strFromU8(unzipSync(original)["project.json"])) as SkfProjectDocumentV1;
  const active = document.states.find((s) => s.id === document.sceneStateId)!;
  const group = active.nodes.find((n) => n.groupedShapeNodeIds?.length)!;
  expect(group).toBeDefined();
  const errors: string[] = [], failures: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("requestfailed", (r) => { if (!r.failure()?.errorText.includes("ABORTED")) failures.push(r.url()); });
  await page.addInitScript(() => {
    const original = window.fetch.bind(window);
    window.fetch = (url, init) => /\/api\/(?:cadverix|sketchforge)-mcp/.test(String(url)) ? Promise.resolve(new Response("", { status: 404 })) : original(url, init);
  });
  const scene = async () => JSON.parse(await page.locator("[data-codex-state]").textContent() ?? "{}");
  await page.goto("/");
  await page.locator('input[type="file"][accept*=".lyl"]').first().setInputFiles(sample!);
  await expect.poll(async () => (await scene()).shapeCount).toBe(active.rootNodeIds.length);
  await expect(page.getByRole("dialog", { name: "Import saved geometry instead?" })).toHaveCount(0);
  const before = (await scene()).shapes;
  expect(before.find((s: { id: string }) => s.id === group.objectId)).toMatchObject({
    importedTriangles: group.importedMesh!.triangleCount,
    groupedCount: group.groupedShapeNodeIds!.length,
  });
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  const previous = document.states.find((s) => s.id === document.history.entries[document.history.index - 1].stateId)!;
  await expect.poll(async () => (await scene()).shapeCount).toBe(previous.rootNodeIds.length);
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await expect.poll(async () => (await scene()).shapes).toEqual(before);
  await page.locator(".scene-shape-row").filter({ hasText: String(group.definition.name) }).first().click();
  await page.keyboard.press("Control+k");
  const search = page.getByRole("dialog", { name: "Search commands", exact: true });
  await search.getByRole("textbox").fill("Ungroup");
  await search.getByRole("button", { name: /^Ungroup/ }).click();
  await expect.poll(async () => (await scene()).shapeCount).toBe(group.groupedShapeNodeIds!.length);
  await page.locator(".scene-shape-row").filter({ hasText: "Latch" }).first().click();
  await expect(page.getByRole("combobox", { name: "Latch Part", exact: true })).toHaveValue("both");
  const grip = page.locator(".shape-inspector .range-property").filter({ has: page.locator(".range-property-name", { hasText: /^Grip$/ }) }).locator('input[type="text"]');
  await expect.poll(async () => Number(await grip.inputValue())).toBe(0.3);
  await grip.fill("0.4"); await grip.press("Enter");
  await expect.poll(async () => Number(await grip.inputValue())).toBe(0.4);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect.poll(async () => Number(await grip.inputValue())).toBe(0.3);
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await expect.poll(async () => Number(await grip.inputValue())).toBe(0.4);
  await expect.poll(async () => {
    const bytes = await page.evaluate(() => new Promise<number[]>((resolve, reject) => {
      const open = indexedDB.open("sketchForge.projectShapes", 3);
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        const request = db.transaction("projectShapes", "readonly").objectStore("projectShapes").get(new URL(location.href).searchParams.get("project")!);
        request.onsuccess = () => { db.close(); resolve(Array.from(request.result?.skfPackage ?? [])); };
        request.onerror = () => { db.close(); reject(request.error); };
      };
    }));
    if (!bytes.length) return undefined;
    const saved = JSON.parse(strFromU8(unzipSync(new Uint8Array(bytes))["project.json"])) as SkfProjectDocumentV1;
    return saved.states.find((s) => s.id === saved.sceneStateId)?.nodes.find((n) => n.definition.kind === "latch")?.definition.latchGrip;
  }).toBe(0.4);
  await page.reload();
  await expect.poll(async () => (await scene()).shapeCount).toBe(group.groupedShapeNodeIds!.length);
  await page.locator(".scene-shape-row").filter({ hasText: "Latch" }).first().click();
  await expect.poll(async () => Number(await grip.inputValue())).toBe(0.4);
  expect(errors).toEqual([]);
  expect(failures).toEqual([]);
  expect(await readFile(sample!)).toEqual(original);
});

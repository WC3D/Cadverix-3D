import { expect, test, type Page } from "@playwright/test";
import { strFromU8, unzipSync } from "fflate";

type Shape = { id: string; x: number; width: number };
const scene = async (page: Page): Promise<{ shapes: Shape[]; selectedIds: string[] }> => JSON.parse(await page.locator("[data-codex-state]").textContent() ?? "{}");
const positions = async (page: Page) => (await scene(page)).shapes.map(({ id, x, width }) => ({ id, x, width }));

async function savedPositions(page: Page) {
  const bytes = await page.evaluate(async () => {
    const id = new URL(location.href).searchParams.get("project");
    return new Promise<number[]>((resolve, reject) => {
      const open = indexedDB.open("sketchForge.projectShapes", 3);
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const read = open.result.transaction("projectShapes", "readonly").objectStore("projectShapes").get(id!);
        read.onsuccess = () => { open.result.close(); resolve(Array.from(read.result?.skfPackage ?? [])); };
        read.onerror = () => { open.result.close(); reject(read.error); };
      };
    });
  });
  if (!bytes.length) return [];
  const document = JSON.parse(strFromU8(unzipSync(new Uint8Array(bytes))["project.json"]));
  const state = document.states.find((state: { id: string }) => state.id === document.sceneStateId);
  return state.rootNodeIds.map((id: string) => {
    const node = state.nodes.find((node: { nodeId: string }) => node.nodeId === id);
    return { id: node.objectId, x: node.definition.x, width: node.definition.width };
  });
}

test("equal-gap handles preview, apply, undo, redo and persist different-sized parts", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() => {
    const original = window.fetch.bind(window);
    window.fetch = (input, init) => /\/api\/(?:cadverix|sketchforge)-mcp/.test(String(input)) ? Promise.resolve(new Response("", { status: 404 })) : original(input, init);
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Create new 3D design", exact: true }).click();
  for (const [index, steps] of [0, 25, 60].entries()) {
    await page.getByRole("button", { name: "Add shape", exact: true }).click();
    await page.getByRole("button", { name: "Box", exact: true }).click();
    if (index === 1) {
      const width = page.locator(".range-property").filter({ has: page.locator(".range-property-name", { hasText: /^Width$/ }) }).locator('input[type="text"]');
      await width.fill("10");
      await width.press("Enter");
      await width.blur();
    }
    for (let step = 0; step < steps; step++) await page.keyboard.press("ArrowRight");
  }
  await page.keyboard.press("ControlOrMeta+a");
  await expect.poll(async () => (await scene(page)).selectedIds.length).toBe(3);
  const before = await positions(page);
  await page.getByRole("button", { name: "Search commands", exact: true }).click();
  const search = page.getByRole("dialog", { name: "Search commands", exact: true });
  await search.getByRole("textbox").fill("equal gaps");
  await search.getByRole("button", { name: /Align/ }).click();
  const distribute = page.getByRole("button", { name: "Distribute with equal gaps along X", exact: true });
  await expect(distribute).toBeEnabled();
  await expect(page.getByRole("button", { name: /Distribute with equal gaps along Y: Not enough room/ })).toBeDisabled();
  await expect(page.getByRole("button", { name: /Distribute with equal gaps along Z: Not enough room/ })).toBeDisabled();
  await distribute.focus();
  expect(await positions(page)).toEqual(before);
  await distribute.click();
  await expect(page.locator(".editor-toast")).toContainText("Distributed");
  const after = await positions(page);
  const sorted = [...after].sort((a, b) => a.x - b.x);
  const gap = (a: Shape, b: Shape) => b.x - b.width / 2 - a.x - a.width / 2;
  expect(gap(sorted[0], sorted[1])).toBeCloseTo(gap(sorted[1], sorted[2]), 3);
  expect(after[0]).toEqual(before[0]);
  expect(after[2]).toEqual(before[2]);
  expect(after[1].x).not.toBe(before[1].x);
  await expect(page.getByRole("button", { name: "Already distributed with equal gaps along X", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  expect(await positions(page)).toEqual(before);
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  expect(await positions(page)).toEqual(after);
  await expect.poll(() => savedPositions(page)).toEqual(after);
  await page.reload();
  await expect.poll(() => positions(page)).toEqual(after);
  expect(errors).toEqual([]);
});

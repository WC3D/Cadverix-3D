import { expect, test, type Page } from "@playwright/test";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { strFromU8, unzipSync } from "fflate";

const input = (page: Page, label: string) => page.locator(".shape-inspector .range-property").filter({ has: page.locator(".range-property-name", { hasText: new RegExp(`^${label}$`) }) }).locator('input[type="text"]');
async function hash(page: Page) {
  const image = await page.evaluate(async () => {
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    return (window as unknown as { sketchforgeCaptureCanvas: () => string }).sketchforgeCaptureCanvas();
  });
  return createHash("sha256").update(image).digest("hex");
}
async function stored(page: Page, field: string) {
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
  const doc = JSON.parse(strFromU8(unzipSync(new Uint8Array(bytes))["project.json"])), state = doc.states.find((s: { id: string }) => s.id === doc.sceneStateId);
  return state.nodes.find((n: { nodeId: string }) => n.nodeId === state.rootNodeIds[0])?.definition[field];
}
const cases = [
  { name: "Skådis hook", field: "Slot Clearance", stored: "skadisClearance", value: 0.4 },
  { name: "Latch", field: "Grip", stored: "latchGrip", value: 0.6 },
  { name: "Hirth Joint", field: "Steep Flank", stored: "hirthSteepFlank", value: 80, setup: { label: "Tooth Style", value: "Ratchet" } },
  { name: "Rib / gusset", field: "Foot Thickness", stored: "ribFootThickness", value: 1.2, setup: { label: "Rib Foot", value: "On" } },
  { name: "Gridfinity", field: "Compartments Across", stored: "gridfinityCompartmentsX", value: 3 },
  { name: "Print-in-place hinge", field: "Mounting Holes", stored: "hingeScrewHoles", value: 2 },
  { name: "Double countersink", field: "Head Angle", stored: "screwHoleAngle", value: 110, cutter: true },
  { name: "Finishing washer", field: "Seat Depth", stored: "screwHoleHeadDepth", value: 1.5 },
  { name: "Flat spring", field: "Turns", stored: "springTurns", value: 6 },
  { name: "Printable ruler", field: "Scale Length", stored: "width", value: 60 },
  { name: "Transition loft", field: "Top Width", stored: "loftTopWidth", value: 20 },
  { name: "Vase", field: "Neck Diameter %", stored: "vaseNeckRatio", value: 60, saved: 0.6 },
  { name: "Name / icon tag", field: "Tag Text", stored: "text", value: "ALICE", text: true },
  { name: "QR code", field: "QR Text", stored: "text", value: "https://cadverix.example", text: true },
];
for (const item of cases) test(`${item.name}: edit, history, reload, printable mesh and exact STEP`, async ({ page }) => {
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
  await page.getByRole("button", { name: item.name, exact: true }).click();
  if (item.setup) await page.getByRole("combobox", { name: item.setup.label, exact: true }).selectOption(item.setup.value);
  if (item.cutter) await page.getByRole("button", { name: "Solid", exact: true }).click();
  const control = item.text ? page.getByRole("textbox", { name: item.field, exact: true }) : input(page, item.field);
  const beforeValue = await control.inputValue(); await page.mouse.move(10, 10); const before = await hash(page);
  await control.fill(String(item.value)); await control.press("Enter");
  await page.mouse.move(10, 10); await expect.poll(() => hash(page)).not.toBe(before);
  const after = await hash(page);
  await page.getByRole("button", { name: "Undo", exact: true }).click(); await expect(control).toHaveValue(beforeValue);
  await page.mouse.move(10, 10); await expect.poll(() => hash(page)).toBe(before);
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await expect.poll(() => stored(page, item.stored)).toBe(item.saved ?? item.value);
  await page.reload(); await page.locator(".scene-shape-row").filter({ hasText: item.name }).first().click();
  if (item.text) await expect(control).toHaveValue(String(item.value));
  else await expect.poll(async () => Number(await control.inputValue())).toBe(item.value);
  await page.mouse.move(10, 10); await expect.poll(() => hash(page)).toBe(after);
  await page.getByRole("button", { name: "Export", exact: true }).click();
  for (const format of ["3MF", "STEP"]) {
    await page.getByRole("radio", { name: new RegExp(`^${format}:`) }).click();
    const downloading = page.waitForEvent("download"); await page.getByRole("button", { name: `Export ${format}`, exact: true }).click();
    const bytes = await readFile((await (await downloading).path())!);
    if (format === "STEP") { expect(bytes.toString()).toContain("MANIFOLD_SOLID_BREP"); expect(bytes.toString()).not.toContain("FACETED_BREP"); }
    else expect((strFromU8(unzipSync(bytes)["3D/3dmodel.model"]).match(/<triangle\b/g) ?? []).length).toBeGreaterThan(item.name === "Rib / gusset" ? 20 : 50);
  }
  expect(errors).toEqual([]); expect(failures).toEqual([]);
});

import { expect, test, type Page } from "@playwright/test";
import { chooseModifyTool } from "./helpers/modifyTools";

const scene = async (page: Page) => JSON.parse(await page.locator("[data-codex-state]").textContent() ?? "{}");
async function addBox(page: Page) {
  await page.getByRole("button", { name: "Add shape", exact: true }).click();
  await page.getByRole("button", { name: "Box", exact: true }).click();
}
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const original = window.fetch.bind(window);
    window.fetch = (input, init) => /\/api\/(?:cadverix|sketchforge)-mcp/.test(String(input)) ? Promise.resolve(new Response("", { status: 404 })) : original(input, init);
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Create new 3D design", exact: true }).click();
});

test("checks overlaps in the real worker without geometry or undo-history changes", async ({ page }) => {
  const errors: string[] = [], failedRequests: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("requestfailed", (request) => { if (!request.failure()?.errorText.includes("ABORTED")) failedRequests.push(`${request.url()}: ${request.failure()?.errorText}`); });
  await addBox(page); await addBox(page);
  const before = (await scene(page)).shapes;
  await chooseModifyTool(page, "Check clearance");
  const panel = page.locator('[data-modeling-section="clearance"]');
  await panel.getByLabel("Clearance scope", { exact: true }).selectOption("visible");
  await panel.getByRole("button", { name: "Check clearance", exact: true }).click();
  await expect(panel.getByRole("status")).toContainText("2 parts · 1 overlap", { timeout: 30000 });
  await expect(panel.getByRole("list", { name: "Clearance results", exact: true })).toContainText("8000");
  expect((await scene(page)).shapes).toEqual(before);
  await panel.getByRole("button", { name: /^Select pair:/ }).click();
  await expect.poll(async () => (await scene(page)).selectedIds.length).toBe(2);
  await panel.getByLabel("Minimum clearance", { exact: true }).fill("");
  await expect(panel.getByRole("button", { name: "Check clearance", exact: true })).toBeDisabled();
  await panel.getByLabel("Minimum clearance", { exact: true }).fill("0.01");
  await expect(panel.getByRole("status")).toContainText("1 overlap");
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect.poll(async () => (await scene(page)).shapeCount).toBe(1);
  await expect(panel.getByRole("list", { name: "Clearance results", exact: true })).toHaveCount(0);
  expect(errors).toEqual([]); expect(failedRequests).toEqual([]);
});

test("measures a gap, reclassifies the stored measurement, and clears changed settings", async ({ page }) => {
  await addBox(page); await addBox(page);
  for (let i = 0; i < 21; i++) await page.keyboard.press("ArrowRight");
  const before = (await scene(page)).shapes;
  await chooseModifyTool(page, "Check clearance");
  const panel = page.locator('[data-modeling-section="clearance"]');
  await panel.getByLabel("Clearance scope", { exact: true }).selectOption("visible");
  await panel.getByLabel("Minimum clearance", { exact: true }).fill("2");
  await panel.getByRole("button", { name: "Check clearance", exact: true }).click();
  await expect(panel.getByRole("status")).toContainText("1 too tight", { timeout: 30000 });
  await expect(panel.getByRole("list", { name: "Clearance results", exact: true })).toContainText("1.0000 mm");
  await panel.getByLabel("Minimum clearance", { exact: true }).fill("0.5");
  await expect(panel.getByRole("status")).toContainText("1 enough gap");
  expect((await scene(page)).shapes).toEqual(before);
  await panel.getByLabel("Check separate parts inside each object", { exact: true }).uncheck();
  await expect(panel.getByRole("list", { name: "Clearance results", exact: true })).toHaveCount(0);
});

test("closing the panel terminates a pending check", async ({ page }) => {
  await addBox(page); await addBox(page);
  await page.evaluate(() => {
    const state = window as unknown as { clearanceTerminations: number };
    state.clearanceTerminations = 0;
    const Original = window.Worker;
    window.Worker = class extends Original {
      private inspection = false;
      postMessage(message: unknown, options?: StructuredSerializeOptions | Transferable[]) {
        if (message && typeof message === "object" && "splitParts" in message && "meshes" in message) { this.inspection = true; return; }
        super.postMessage(message, options as StructuredSerializeOptions);
      }
      terminate() { if (this.inspection) state.clearanceTerminations++; super.terminate(); }
    };
  });
  const before = (await scene(page)).shapes;
  await chooseModifyTool(page, "Check clearance");
  const panel = page.locator('[data-modeling-section="clearance"]');
  await panel.getByRole("button", { name: "Check clearance", exact: true }).click();
  await expect(panel.getByRole("button", { name: "Cancel clearance check", exact: true })).toBeVisible();
  await page.getByRole("complementary", { name: "Check clearance", exact: true }).getByRole("button", { name: "Close", exact: true }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { clearanceTerminations: number }).clearanceTerminations)).toBe(1);
  expect((await scene(page)).shapes).toEqual(before);
});

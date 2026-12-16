import { expect, test, type Page } from "@playwright/test";
import { chooseModifyTool } from "./helpers/modifyTools";

test.use({ hasTouch: false, isMobile: false, viewport: { width: 1440, height: 1000 } });
const scene = async (page: Page) => JSON.parse(await page.locator("[data-codex-state]").textContent() ?? "{}");
const addBox = async (page: Page) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Create new 3D design", exact: true }).click();
  await page.getByRole("button", { name: "Add shape", exact: true }).click();
  await page.getByRole("button", { name: "Box", exact: true }).click();
};

for (const [label, added, exact] of [
  ["Flexi joints", 1, false], ["Cookie cutter", 1, false], ["Lid", 1, false],
  ["Offset body", 0, true], ["Push / pocket face", 0, true], ["Simplify mesh", 0, false], ["Surface texture", 0, false],
] as const) test(`${label}: preview, apply, undo and redo`, async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("requestfailed", (request) => {
    if (/\.wasm|worker|manifold\.js/.test(request.url()) && !request.failure()?.errorText.includes("ABORTED")) errors.push(request.failure()?.errorText ?? request.url());
  });
  await addBox(page);
  const original = await scene(page);
  await chooseModifyTool(page, label);
  const panel = page.getByRole("region", { name: label, exact: true });
  await expect(panel).toBeVisible();
  if (label === "Lid") await panel.getByLabel("Lid type", { exact: true }).selectOption("flat");
  if (label === "Push / pocket face") await panel.getByRole("checkbox", { name: /Face \d+: Top/ }).check();
  await panel.getByRole("button", { name: "Preview modifier", exact: true }).click();
  const apply = panel.getByRole("button", { name: "Apply modifier", exact: true });
  await expect(apply).toBeEnabled({ timeout: 90000 });
  expect((await scene(page)).shapeCount).toBe(original.shapeCount);
  await apply.click();
  await expect(panel).toHaveCount(0);
  await expect.poll(async () => (await scene(page)).shapeCount).toBe(original.shapeCount + added);
  const modified = await scene(page);
  expect(modified.shapes.some((shape: { kind: string; importedTriangles: number }) => shape.kind === "mesh" && shape.importedTriangles > 0)).toBe(true);
  if (exact) expect(modified.shapes[0].cadBrepLength).toBeGreaterThan(0);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect.poll(async () => (await scene(page)).shapes).toEqual(original.shapes);
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await expect.poll(async () => (await scene(page)).shapes).toEqual(modified.shapes);
  if (label === "Offset body" || label === "Flexi joints") {
    await page.reload();
    await expect.poll(async () => (await scene(page)).shapes).toEqual(modified.shapes);
  }
  expect(errors).toEqual([]);
});

for (const [tool, label] of [["Fillet", "Fillet radius"], ["Chamfer", "Chamfer distance"]]) {
  test(`${tool}: pick an edge, drag and refine the live preview`, async ({ page }) => {
    await addBox(page);
    const original = (await scene(page)).shapes;
    await page.getByRole("button", { name: "Center view on selection" }).click();
    await page.keyboard.press("5");
    await page.getByRole("button", { name: `Quick ${tool}` }).click();
    const panel = page.getByRole("complementary", { name: `${tool} edges` });
    await expect(panel.getByText("All sharp edges")).toBeEnabled();
    // Locate the box silhouette on the center scanline independently of zoom and DPI.
    const canvas = page.locator(".workplane-wrap canvas");
    const point = await canvas.evaluate(async node => {
      const image = new Image();
      image.src = (window as unknown as { sketchforgeCaptureCanvas(): string }).sketchforgeCaptureCanvas();
      await image.decode();
      const row = document.createElement("canvas");
      row.width = image.width;
      const ctx = row.getContext("2d")!;
      ctx.drawImage(image, 0, -Math.floor(image.height / 2));
      const data = ctx.getImageData(0, 0, image.width, 1).data;
      for (let x = Math.floor(image.width / 2); x > 0; x--) {
        if (data[x * 4] < 2 * data[x * 4 + 1]) return { x: x * node.clientWidth / image.width, y: node.clientHeight / 2 };
      }
      throw Error("No box edge");
    });
    await canvas.click({ position: point });
    const handle = page.getByRole("button", { name: `Drag ${label.toLowerCase()}` });
    const input = page.getByLabel(`${label} (mm)`);
    const apply = panel.getByRole("button", { name: "Apply" });
    await expect(apply).toBeEnabled();
    await handle.hover();
    const r = (await handle.boundingBox())!;
    expect(r.x + r.width).toBeLessThan((await panel.boundingBox())!.x);
    const before = await canvas.screenshot();
    await page.mouse.down();
    await page.mouse.move(r.x + 22, r.y - 30, { steps: 8 });
    await expect(apply).toBeEnabled();
    expect((await canvas.screenshot()).equals(before)).toBe(false);
    await page.mouse.up();
    await expect(apply).toBeEnabled();
    expect(Number(await input.inputValue())).toBeGreaterThan(1);
    await input.fill("-1");
    await expect(apply).toBeDisabled();
    await input.fill("2.35");
    await input.press("Enter");
    await expect(apply).toBeEnabled();
    await expect(panel.getByRole("slider").first()).toHaveValue("2.35");
    expect((await scene(page)).shapes).toEqual(original);
    await apply.click();
    await expect.poll(async () => (await scene(page)).shapes[0].edgeTreatments?.[0]).toMatchObject({
      kind: tool.toLowerCase(), amount: 2.35, edgeCount: 1,
    });
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await expect.poll(async () => (await scene(page)).shapes).toEqual(original);
    await page.getByRole("button", { name: `Quick ${tool}` }).click();
    await panel.getByText("All sharp edges").click();
    await input.fill("1.25");
    await input.press("Escape");
    await expect(handle).toHaveCount(0);
    expect((await scene(page)).shapes).toEqual(original);
  });
}

test("drag the face handle both ways, refine the signed depth and apply one undoable change", async ({ page }) => {
  await addBox(page);
  const original = (await scene(page)).shapes;
  await page.getByRole("button", { name: "Quick Push / pocket" }).click();
  await page.getByRole("checkbox", { name: /Face \d+: Top/ }).check();
  const handle = page.getByRole("button", { name: "Drag face depth" });
  const signed = page.getByLabel("Signed face depth (mm)");
  const apply = page.getByRole("button", { name: "Apply modifier" });
  const drag = async (dy: number) => {
    const r = (await handle.boundingBox())!;
    const x = r.x + r.width / 2, y = r.y + r.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + dy, { steps: 6 });
    await expect(apply).toBeDisabled();
    await page.mouse.up();
  };
  await drag(-24);
  const pushed = Number(await signed.inputValue());
  expect(pushed).toBeGreaterThan(2);
  expect(Number.isInteger(pushed)).toBe(true);
  await expect(page.getByLabel("Face direction")).toHaveValue("out");
  await expect(apply).toBeEnabled({ timeout: 15000 });
  await drag(56);
  expect(Number(await signed.inputValue())).toBeLessThan(0);
  await expect(page.getByLabel("Face direction")).toHaveValue("in");
  await signed.fill("-3.5");
  await expect(page.getByLabel("Push / pocket depth (mm)")).toHaveValue("3.5");
  await expect(apply).toBeEnabled({ timeout: 15000 });
  expect((await scene(page)).shapes).toEqual(original);
  await apply.click();
  await expect.poll(async () => (await scene(page)).shapes[0].height).toBe(16.5);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect.poll(async () => (await scene(page)).shapes).toEqual(original);
});

test("the box stays extended between a side drag and the exact preview", async ({ page }) => {
  await addBox(page);
  await page.getByRole("button", { name: "Quick Push / pocket" }).click();
  await page.getByRole("checkbox", { name: /Face \d+: Left/ }).check();
  const handle = page.getByRole("button", { name: "Drag face depth" });
  // Measure the rendered red body, excluding the DOM handle and the cyan guide.
  const width = () => page.evaluate(async () => {
    const image = new Image();
    image.src = (window as unknown as { sketchforgeCaptureCanvas(): string }).sketchforgeCaptureCanvas();
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.width; canvas.height = image.height;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(image, 0, 0);
    const pixels = ctx.getImageData(0, 0, image.width, image.height).data;
    let min = image.width, max = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i] < 100 || pixels[i] < 2 * Math.max(pixels[i + 1], pixels[i + 2])) continue;
      const x = (i / 4) % image.width;
      min = Math.min(min, x); max = Math.max(max, x);
    }
    return max - min;
  });
  await handle.hover();
  const start = await width();
  expect(start).toBeGreaterThan(0);
  const r = (await handle.boundingBox())!;
  await page.mouse.down();
  await page.mouse.move(r.x - 70, r.y + r.height / 2, { steps: 5 });
  await expect.poll(width).toBeGreaterThan(start + 20);
  const dragged = await width();
  await page.mouse.up();
  expect(Math.abs(await width() - dragged)).toBeLessThan(4);
  await expect(page.getByRole("button", { name: "Apply modifier" })).toBeEnabled();
  expect(Math.abs(await width() - dragged)).toBeLessThan(4);
});

test("signed depth cancels a stale preview and Escape discards the edit", async ({ page }) => {
  await addBox(page);
  const original = (await scene(page)).shapes;
  await page.getByRole("button", { name: "Quick Push / pocket" }).click();
  await page.getByRole("checkbox", { name: /Face \d+: Right/ }).check();
  const signed = page.getByLabel("Signed face depth (mm)");
  const apply = page.getByRole("button", { name: "Apply modifier" });
  await signed.fill("4");
  await expect(page.getByText("Calculating…", { exact: true }).first()).toBeVisible();
  await signed.fill("0");
  await expect(page.getByRole("alert").filter({ hasText: "Face depth" })).toBeVisible();
  await expect(apply).toBeDisabled();
  await signed.fill("2.25");
  await expect(apply).toBeEnabled({ timeout: 15000 });
  await signed.press("Escape");
  await expect(signed).toHaveCount(0);
  expect((await scene(page)).shapes).toEqual(original);
});

test("viewport picking and the face list target the same surface for a pocket", async ({ page }) => {
  await addBox(page);
  await page.getByRole("button", { name: "Center view on selection" }).click();
  await page.keyboard.press("5");
  await page.getByRole("button", { name: "Quick Push / pocket" }).click();
  const panel = page.getByRole("region", { name: "Push / pocket face" });
  const top = panel.getByRole("checkbox", { name: /Face \d+: Top/ });
  await expect(top).toBeEnabled();
  const canvas = page.locator(".workplane-wrap canvas");
  const before = await canvas.screenshot();
  await canvas.hover();
  await expect.poll(async () => (await canvas.screenshot()).equals(before)).toBe(false);
  const hint = page.getByText("Select a flat face to show the amber arrow.");
  await expect(hint).toBeVisible();
  await canvas.click();
  await expect(hint).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Drag face depth" })).toBeVisible();
  await expect(top).toBeChecked();
  await expect(panel.getByRole("status")).toContainText("Push outward");
  await panel.getByLabel("Face direction").selectOption("in");
  await expect(panel.getByRole("status")).toContainText("Pocket inward");
  await panel.getByRole("button", { name: "Preview modifier" }).click();
  const apply = panel.getByRole("button", { name: "Apply modifier" });
  await expect(apply).toBeEnabled();
  await panel.getByLabel("Push / pocket depth (mm)").fill("3");
  await expect(apply).toBeDisabled();
  await expect(apply).toBeEnabled();
  expect((await scene(page)).shapes[0].height).toBe(20);
  await apply.click();
  await expect.poll(async () => (await scene(page)).shapes[0].height).toBe(17);
  expect((await scene(page)).shapes[0].elevation).toBe(0);
});

test("Pick face carries the chosen face into Push / pocket", async ({ page }) => {
  await addBox(page);
  await page.getByRole("button", { name: "Center view on selection" }).click();
  await page.getByRole("button", { name: "Quick Pick face" }).click();
  await page.locator(".workplane-wrap canvas").click();
  await page.getByRole("button", { name: "Quick Push / pocket" }).click();
  await expect(page.locator(".modifier-face-list input:checked")).toHaveCount(1);
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  expect((await scene(page)).shapes[0].kind).toBe("box");
});

test("invalid face deletion and cancel keep the original intact", async ({ page }) => {
  await addBox(page);
  const original = await scene(page);
  await chooseModifyTool(page, "Delete faces");
  const panel = page.getByRole("region", { name: "Delete faces", exact: true });
  await panel.getByRole("checkbox", { name: /Face \d+: Top/ }).check();
  await panel.getByRole("button", { name: "Preview modifier", exact: true }).click();
  await expect(panel.getByRole("alert")).toContainText("cannot be deleted", { timeout: 90000 });
  await expect(panel.getByRole("button", { name: "Apply modifier", exact: true })).toBeDisabled();
  await panel.getByRole("button", { name: "Cancel", exact: true }).click();
  expect((await scene(page)).shapes).toEqual(original.shapes);
});

test("changing settings invalidates a preview before it can be saved", async ({ page }) => {
  await addBox(page);
  await chooseModifyTool(page, "Offset body");
  const panel = page.getByRole("region", { name: "Offset body", exact: true });
  await panel.getByRole("button", { name: "Preview modifier", exact: true }).click();
  await expect(panel.getByRole("button", { name: "Apply modifier", exact: true })).toBeEnabled();
  await panel.getByLabel("Body offset (mm)", { exact: true }).fill("2");
  await expect(panel.getByRole("button", { name: "Apply modifier", exact: true })).toBeDisabled();
  await panel.getByRole("button", { name: "Cancel", exact: true }).click();
  expect((await scene(page)).shapes[0].kind).toBe("box");
});

test("canceling a running modifier cannot commit a late result", async ({ page }) => {
  await addBox(page);
  const before = (await scene(page)).shapes;
  await chooseModifyTool(page, "Surface texture");
  const panel = page.getByRole("region", { name: "Surface texture", exact: true });
  await panel.getByRole("button", { name: "Preview modifier", exact: true }).click();
  await panel.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(panel).toHaveCount(0);
  await chooseModifyTool(page, "Offset body");
  await expect(page.getByRole("region", { name: "Offset body", exact: true })).toBeVisible();
  expect((await scene(page)).shapes).toEqual(before);
});

test("text relief is prepared locally and previewed without changing the source", async ({ page }) => {
  await addBox(page);
  await chooseModifyTool(page, "Surface texture");
  const panel = page.getByRole("region", { name: "Surface texture", exact: true });
  await panel.getByLabel("Texture pattern", { exact: true }).selectOption("text");
  await panel.getByLabel("Texture text", { exact: true }).fill("CAD");
  await panel.getByLabel("Texture spacing (mm)", { exact: true }).fill("20");
  await panel.getByRole("button", { name: "Preview modifier", exact: true }).click();
  await expect(panel.getByRole("button", { name: "Apply modifier", exact: true })).toBeEnabled();
  expect((await scene(page)).shapes[0].kind).toBe("box");
  await panel.getByRole("button", { name: "Cancel", exact: true }).click();
});

test("local image height maps produce a preview", async ({ page }) => {
  await addBox(page);
  const png = await page.evaluate(() => {
    const canvas = document.createElement("canvas"); canvas.width = canvas.height = 16;
    const context = canvas.getContext("2d")!; context.fillStyle = "white"; context.fillRect(0, 0, 8, 16);
    return canvas.toDataURL("image/png").split(",")[1];
  });
  await chooseModifyTool(page, "Surface texture");
  const panel = page.getByRole("region", { name: "Surface texture", exact: true });
  await panel.getByLabel("Texture pattern", { exact: true }).selectOption("image");
  await panel.getByLabel("Texture spacing (mm)", { exact: true }).fill("20");
  await panel.getByLabel("Texture height map", { exact: true }).setInputFiles({ name: "relief.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
  await expect(panel.getByRole("status")).toHaveText("Height map loaded locally");
  await panel.getByRole("button", { name: "Preview modifier", exact: true }).click();
  await expect(panel.getByRole("button", { name: "Apply modifier", exact: true })).toBeEnabled();
  await panel.getByRole("button", { name: "Cancel", exact: true }).click();
  expect((await scene(page)).shapes[0].kind).toBe("box");
});

test("new modifier panels do not stay active behind an existing tool", async ({ page }) => {
  await addBox(page);
  await chooseModifyTool(page, "Offset body");
  await expect(page.getByRole("region", { name: "Offset body", exact: true })).toBeVisible();
  await chooseModifyTool(page, "Mirror");
  await expect(page.getByRole("region", { name: "Offset body", exact: true })).toHaveCount(0);
  await chooseModifyTool(page, "Offset body");
  await expect(page.getByRole("region", { name: "Offset body", exact: true })).toBeVisible();
  await chooseModifyTool(page, "Fillet");
  await expect(page.getByRole("region", { name: "Offset body", exact: true })).toHaveCount(0);
});

test("modifier controls remain usable on a phone-sized screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await addBox(page);
  await chooseModifyTool(page, "Offset body");
  const panel = page.getByRole("region", { name: "Offset body", exact: true });
  await expect(panel).toBeInViewport();
  await panel.getByRole("button", { name: "Preview modifier", exact: true }).click();
  await expect(panel.getByRole("button", { name: "Apply modifier", exact: true })).toBeEnabled();
  await panel.getByRole("button", { name: "Apply modifier", exact: true }).click();
  await expect(panel).toHaveCount(0);
  expect((await scene(page)).shapes[0].cadBrepLength).toBeGreaterThan(0);
});

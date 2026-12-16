import { expect, test, type Locator, type Page } from "@playwright/test";

async function dragLabel(page: Page, label: Locator) {
  const paths = page.locator(".sketch-segments path");
  const geometry = () => paths.evaluateAll(nodes => nodes.map(node => node.getAttribute("d")));
  const before = await geometry();
  const box = (await label.locator("rect").boundingBox())!;
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 75, y - 55, { steps: 6 });
  await page.mouse.up();
  await expect.poll(async () => (await label.locator("rect").boundingBox())!.x).toBeGreaterThan(box.x + 60);
  expect(await geometry()).toEqual(before);
  return label.getAttribute("transform");
}

async function startSketch(page: Page) {
  await page.goto("/?editor=1");
  await page.getByRole("tab", { name: "Sketch", exact: true }).click();
  await page.getByRole("button", { name: "Sketch to 3D options" }).click();
  await page.getByRole("menuitem", { name: /^Extrude sketch/ }).click();
  await page.getByRole("button", { name: "XZ · Top", exact: true }).click();
  return async (x: number, z: number) => {
    const screen = await page.locator("svg.sketch-plate").evaluate((svg: SVGSVGElement, point) => {
      const position = svg.createSVGPoint();
      position.x = point.x; position.y = point.z;
      const screen = position.matrixTransform(svg.getScreenCTM()!);
      return { x: screen.x, y: screen.y };
    }, { x, z });
    await page.mouse.click(screen.x, screen.y);
  };
}

test("Measure clears on tool change while a smart dimension stays editable", async ({ page }) => {
  const click = await startSketch(page);
  const tool = (name: string) => page.getByRole("button", { name, exact: true }).click();
  await tool("Line");
  await click(-40, 30); await click(0, 30);
  await page.keyboard.press("Escape");
  await tool("Smart Dimension");
  await click(-20, 30);
  await page.getByLabel("Sketch dimension length").press("Enter");
  await tool("Measure");
  await expect(page.locator(".sketch-measure-hint")).toContainText("Temporary");
  await click(-40, 60); await click(-10, 60);
  await expect(page.locator(".sketch-measurement-pill")).toContainText("30");
  await tool("Smart Dimension");
  await expect(page.locator(".sketch-dimension-status")).toContainText("Drives geometry");
  await expect(page.getByRole("button", { name: /^Edit length/ })).toContainText("40");
  await tool("Measure");
  await expect(page.locator(".sketch-measurement-pill")).toHaveCount(0);
});

test("Smart Dimension marks anchored lines and keeps midpoint references read-only", async ({ page }) => {
  const click = await startSketch(page);
  const tool = (name: string) => page.getByRole("button", { name, exact: true }).click();
  await tool("Line");
  await click(-40, 30); await click(0, 30);
  await page.keyboard.press("Escape");
  await tool("Select");
  await click(-40, 30);
  await tool("Fix");
  await tool("Smart Dimension");
  await click(-20, 30);
  await page.getByLabel("Sketch dimension length").press("Enter");
  await expect(page.locator(".sketch-segments path")).toHaveAttribute("data-fully-constrained", "true");
  await page.getByLabel("Reference only").check();
  await click(-40, 30); await click(-20, 30);
  const reference = page.locator(".sketch-distance-dimension .reference");
  await expect(reference).toContainText("20");
  const initial = await reference.getAttribute("transform");
  await dragLabel(page, reference);
  await reference.dblclick();
  await expect(page.locator(".sketch-inline-dimension")).toHaveCount(0);
  await tool("Sketch undo");
  await expect(reference).toHaveAttribute("transform", initial!);
});

test("Smart Dimension measures a chord between the left and bottom dots of an Ø80 circle", async ({ page }) => {
  const click = await startSketch(page);
  await page.getByRole("button", { name: "Center Point Circle", exact: true }).click();
  await click(0, 0); await click(40, 0);
  await page.getByRole("button", { name: "Smart Dimension", exact: true }).click();
  await click(40 / Math.SQRT2, 40 / Math.SQRT2);
  const input = page.getByLabel("Sketch dimension diameter");
  await input.press("Enter");
  const diameter = page.getByRole("button", { name: /^Edit diameter/ });
  await expect(diameter).toContainText("Ø 80");
  await click(-40, 0);
  await expect(input).toHaveCount(0);
  const status = page.locator(".sketch-dimension-status");
  await expect(status).toContainText("Pick another point");
  const desktop = page.viewportSize()!;
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(status).toBeInViewport({ ratio: 1 });
  await page.setViewportSize(desktop);
  await click(0, 40);
  const chord = page.locator(".sketch-distance-dimension .reference");
  await expect(chord).toContainText("56.57");
  await expect(diameter).toContainText("Ø 80");
  await diameter.dblclick();
  await input.fill("60");
  await input.press("Enter");
  await expect(chord).toContainText("42.43");
});

test("Smart Dimension drives a line, endpoint spacing and a circle without changing its center", async ({ page }) => {
  const click = await startSketch(page);
  const tool = (name: string) => page.getByRole("button", { name, exact: true }).click();
  const enter = async (kind: string, value: string) => {
    const input = page.getByLabel(`Sketch dimension ${kind}`, { exact: true });
    await input.fill(value);
    await input.press("Enter");
    await expect(input).toHaveCount(0);
  };
  await tool("Line");
  await click(-50, 30); await click(-10, 30);
  await page.keyboard.press("Escape");
  await tool("Smart Dimension");
  await click(-30, 30);
  await enter("length", "80");
  await expect(page.getByRole("button", { name: /^Edit length/ })).toContainText("80");
  await tool("Line");
  await click(-50, 60); await click(-10, 60);
  await page.keyboard.press("Escape");
  await tool("Smart Dimension");
  await click(-50, 30); await click(-50, 60);
  await enter("distance", "35");
  const distance = page.getByRole("button", { name: /^Edit distance/ });
  await expect(distance).toContainText("35");
  await dragLabel(page, distance);
  await distance.dblclick();
  await enter("distance", "40");
  await expect(distance).toContainText("40");
  await tool("Center Point Circle");
  await click(15, 65); await click(35, 65);
  await tool("Smart Dimension");
  await click(15 + Math.sqrt(200), 65 + Math.sqrt(200));
  await enter("diameter", "12");
  const diameter = page.getByRole("button", { name: /^Edit diameter/ });
  await expect(diameter).toContainText("Ø 12");
  await expect(page.locator(".sketch-segments path").nth(2)).toHaveAttribute("d", /^M\s*21[ ,]+65/);
  await click(15 + 6 / Math.SQRT2, 65 + 6 / Math.SQRT2);
  await page.getByLabel("Sketch dimension diameter").press("Escape");
  await tool("Select");
  const moved = await dragLabel(page, diameter);
  await diameter.dblclick();
  await enter("diameter", "18");
  await expect(diameter).toHaveAttribute("transform", moved!);
  await expect(diameter).toContainText("Ø 18");
  await tool("Sketch undo");
  await expect(diameter).toContainText("Ø 12");
});

for (const vertical of [false, true]) test(`${vertical ? "Vertical" : "Horizontal"} sketch lengths edit inline, validate, cancel, drag, and undo`, async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const clickPoint = await startSketch(page);
  await page.getByRole("button", { name: "Line", exact: true }).click();
  await clickPoint(-40, 30);
  await clickPoint(vertical ? -40 : 0, vertical ? 70 : 30);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Select", exact: true }).click();
  // Unselected edges no longer produce a label on every line.
  await expect(page.getByRole("button", { name: /^Set length/ })).toHaveCount(0);
  await clickPoint(vertical ? -40 : -20, vertical ? 50 : 30);
  await page.getByRole("button", { name: /^Set length/ }).dblclick();
  const input = page.getByRole("textbox", { name: "Sketch dimension length", exact: true });
  await input.fill("-5");
  await input.press("Enter");
  await expect(input).toHaveAttribute("aria-invalid", "true");
  await expect(page.locator(".sketch-inline-dimension").getByRole("alert")).toHaveText("Enter a positive length");
  await input.fill("50");
  await input.press("Enter");
  const dimension = page.getByRole("button", { name: /^Edit length/ });
  await expect(dimension).toContainText("50");
  await expect(page.locator(".sketch-dimension-guides line")).toHaveCount(5);
  const pathAfterEdit = await page.locator(".sketch-segments path").getAttribute("d");
  await dimension.dblclick();
  await input.fill("70");
  await input.press("Escape");
  await expect(input).toHaveCount(0);
  await expect(page.locator(".sketch-segments path")).toHaveAttribute("d", pathAfterEdit!);
  await dimension.focus();
  await dimension.press("Enter");
  await input.fill("60");
  await page.getByRole("button", { name: "Apply sketch dimension", exact: true }).click();
  await expect(dimension).toContainText("60");
  await page.getByRole("button", { name: "Sketch undo", exact: true }).click();
  await expect(dimension).toContainText("50");
  await expect(page.locator(".sketch-segments path")).toHaveAttribute("d", pathAfterEdit!);
  const beforeDrag = await dimension.getAttribute("transform");
  const bounds = (await dimension.boundingBox())!;
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width / 2 + 45, bounds.y + bounds.height / 2 - 35, { steps: 5 });
  await page.mouse.up();
  await expect(dimension).not.toHaveAttribute("transform", beforeDrag!);
  await expect(page.locator(".sketch-segments path")).toHaveAttribute("d", pathAfterEdit!);
  await dimension.dblclick();
  await expect(input).toBeVisible();
  await input.press("Escape");
  expect(errors).toEqual([]);
});

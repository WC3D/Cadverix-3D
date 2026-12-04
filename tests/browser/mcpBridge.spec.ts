import { expect, test } from "@playwright/test";

test("registers the browser editor over the real 127.0.0.1 MCP route", async ({ page, baseURL }) => {
  const url = new URL(baseURL!); url.hostname = "127.0.0.1";
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(url.href);
  const registered = page.waitForResponse((response) => response.url().endsWith("/api/cadverix-mcp") && response.request().postDataJSON()?.type === "heartbeat");
  await page.getByRole("button", { name: "Create new 3D design", exact: true }).click();
  const response = await registered;
  expect(response.status()).toBe(200);
  expect((await response.json()).ok).toBe(true);
  expect(errors).toEqual([]);
});

for (const status of [401, 403, 404]) test(`stops polling and heartbeats after MCP HTTP ${status}`, async ({ page }) => {
  let requests = 0;
  await page.route("**/api/cadverix-mcp", async (route) => {
    requests++;
    await route.fulfill({ status, contentType: "application/json", body: JSON.stringify({ error: "Bridge unavailable" }) });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Create new 3D design", exact: true }).waitFor();
  await page.clock.install();
  const denied = page.waitForResponse((response) => response.url().endsWith("/api/cadverix-mcp") && response.status() === status);
  await page.getByRole("button", { name: "Create new 3D design", exact: true }).click();
  await denied;
  await expect.poll(() => requests).toBeGreaterThan(0);
  await page.clock.fastForward(20_000);
  const stoppedAt = requests;
  await page.evaluate(() => { window.dispatchEvent(new Event("focus")); document.dispatchEvent(new Event("visibilitychange")); });
  await page.clock.fastForward(20_000);
  expect(requests).toBe(stoppedAt);
  // React development Strict Mode starts two effects, each with one heartbeat and one poll.
  expect(requests).toBeLessThanOrEqual(4);
});

test("shows the offending shape and complete reason when STEP cannot export it", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Create new 3D design", exact: true }).click();
  await page.getByRole("button", { name: "Add generator", exact: true }).click();
  await page.getByRole("button", { name: "Knurled grip", exact: true }).click();
  await page.getByRole("combobox", { name: "Knurl Pattern", exact: true }).selectOption("diamond");
  await page.getByRole("button", { name: "Export", exact: true }).click();
  await page.getByRole("radio", { name: /^STEP:/ }).click();
  await page.getByRole("button", { name: "Export STEP", exact: true }).click();
  const notice = page.getByRole("status");
  await expect(notice).toContainText("Knurled grip: Diamond knurls are mesh-only");
  await expect(notice).toHaveCSS("white-space", "normal");
  expect(await notice.evaluate((element) => {
    const range = document.createRange(); range.selectNodeContents(element);
    return range.getClientRects().length;
  })).toBeGreaterThan(1);
});

import { expect, test, type Page } from "@playwright/test";
import { strFromU8, unzipSync } from "fflate";

async function position(page: Page) {
  return JSON.parse(await page.locator("[data-codex-state]").textContent() ?? "{}").shapes?.[0]?.x;
}

async function savedHistory(page: Page) {
  const bytes = await page.evaluate(async () => new Promise<number[]>((resolve, reject) => {
    const open = indexedDB.open("sketchForge.projectShapes", 3);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const read = db.transaction("projectShapes", "readonly").objectStore("projectShapes").get("undo-memory-test");
      read.onsuccess = () => { db.close(); resolve(Array.from(read.result?.skfPackage ?? [])); };
      read.onerror = () => { db.close(); reject(read.error); };
    };
  }));
  if (!bytes.length) return null;
  const document = JSON.parse(strFromU8(unzipSync(new Uint8Array(bytes))["project.json"]));
  return { entries: document.history.entries.length, index: document.history.index };
}

test("undo history above 64 MiB survives edits, undo/redo, autosave and reload", async ({ page }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  const failures: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
  page.on("requestfailed", (request) => {
    if (request.failure()?.errorText !== "net::ERR_ABORTED") failures.push(`${request.url()}: ${request.failure()?.errorText}`);
  });
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Create new 3D design", exact: true })).toBeVisible();
  const historyBytes = await page.evaluate(async () => {
    const id = "undo-memory-test";
    const now = Date.now();
    const notes = Array.from({ length: 200 }, (_, index) => ({
      id: `note-${index}`, text: "x".repeat(2000), x: 0, y: 0, z: 0, collapsed: true,
    }));
    const history = Array.from({ length: 90 }, (_, x) => ({
      shapes: [{
        id: "box-1", name: "History test box", kind: "box", color: "#d41721",
        x, z: 0, elevation: 0, size: 20, width: 20, depth: 20, height: 20,
        rotation: 0, locked: false, hidden: false,
      }],
      selectedIds: ["box-1"], notes,
    }));
    // Seed the supported legacy record; loading recomputes real fingerprints and byte estimates.
    await new Promise<void>((resolve, reject) => {
      const open = indexedDB.open("sketchForge.projectShapes", 3);
      open.onerror = () => reject(open.error);
      open.onupgradeneeded = () => {
        for (const store of ["projectShapes", "projectShapeResources"]) {
          if (!open.result.objectStoreNames.contains(store)) open.result.createObjectStore(store, { keyPath: "id" });
        }
      };
      open.onsuccess = () => {
        const db = open.result;
        const tx = db.transaction("projectShapes", "readwrite");
        tx.objectStore("projectShapes").put({
          id, revision: now, updatedAt: now, shapes: history[89].shapes, history, historyIndex: 89,
        });
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = () => { db.close(); reject(tx.error); };
      };
    });
    localStorage.setItem("sketchForge.projects", JSON.stringify([{
      id, name: "Undo memory test", createdAt: now, updatedAt: now, revision: now,
      shapes: 1, accent: "cyan", workspace: { historyLimit: "unlimited" },
    }]));
    return history.reduce((bytes, entry) => bytes + JSON.stringify(entry).length * 2, 0);
  });
  expect(historyBytes).toBeGreaterThan(64 * 1024 * 1024);
  console.log(`Seeded undo history: ${(historyBytes / 1024 / 1024).toFixed(2)} MiB (UTF-16 serialized data)`);
  await page.goto("/?editor=1&project=undo-memory-test");
  await expect.poll(() => position(page)).toBe(89);
  // A real new edit must not evict any of the existing 90 large states.
  await page.getByRole("button", { name: "Add shape", exact: true }).click();
  await page.getByRole("button", { name: "Box", exact: true }).click();
  await expect.poll(async () => JSON.parse(await page.locator("[data-codex-state]").textContent() ?? "{}").shapeCount).toBe(2);
  await expect.poll(() => savedHistory(page), { timeout: 30_000 }).toEqual({ entries: 91, index: 90 });
  await page.reload();
  await expect(page.getByRole("button", { name: "Undo", exact: true })).toBeEnabled();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect.poll(async () => JSON.parse(await page.locator("[data-codex-state]").textContent() ?? "{}").shapeCount).toBe(1);
  for (let x = 88; x >= 0; x--) {
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await expect.poll(() => position(page)).toBe(x);
  }
  await expect(page.getByRole("button", { name: "Undo", exact: true })).toBeDisabled();
  await expect.poll(() => savedHistory(page), { timeout: 30_000 }).toEqual({ entries: 91, index: 0 });
  await page.reload();
  await expect.poll(() => position(page)).toBe(0);
  for (let x = 1; x <= 89; x++) {
    await page.getByRole("button", { name: "Redo", exact: true }).click();
    await expect.poll(() => position(page)).toBe(x);
  }
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await expect.poll(async () => JSON.parse(await page.locator("[data-codex-state]").textContent() ?? "{}").shapeCount).toBe(2);
  await expect(page.getByRole("button", { name: "Redo", exact: true })).toBeDisabled();
  await expect.poll(() => savedHistory(page), { timeout: 30_000 }).toEqual({ entries: 91, index: 90 });
  expect(errors).toEqual([]);
  expect(failures).toEqual([]);
});

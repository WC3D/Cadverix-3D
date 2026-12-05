import { readFile } from "node:fs/promises";
import { expect, it } from "vitest";
import { exportSkfProject, importSkfProject } from "@/lib/skfProject";

// Optional private fixture: never copy user designs into the repository.
const sample = process.env.CADVERIX_LYL_FIXTURE;
it.skipIf(!sample)("imports an external LYL without fallback and preserves its SKF history/geometry", async () => {
  const original = await readFile(sample!);
  const restored = await importSkfProject(original);
  expect(restored.importWarnings ?? []).toEqual([]);
  const saved = await exportSkfProject(restored);
  const again = await importSkfProject(saved);
  expect(again.shapes).toEqual(restored.shapes);
  expect(again.history).toEqual(restored.history);
  expect(again.historyIndex).toBe(restored.historyIndex);
  expect(await readFile(sample!)).toEqual(original);
  console.log(JSON.stringify({
    roots: restored.shapes.map((s) => ({ kind: s.kind, triangles: s.importedMesh?.triangleCount, children: s.groupedShapes?.map((c) => c.kind) })),
    historySteps: restored.history.length,
    historyIndex: restored.historyIndex,
    fallback: false,
    skfRoundTrip: true,
  }));
});

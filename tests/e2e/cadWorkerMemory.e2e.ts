import { expect, it, vi } from "vitest";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { OcctKernel } from "occt-wasm";
import * as THREE from "three";
import { cadModifierWorker } from "../helpers/cadModifierWorker";
import type { CadModifierMeshPart } from "@/lib/cadModifierTypes";

it("keeps the prepared body valid and handle counts stable across successful and failed previews", async () => {
  const wasm = join(dirname(fileURLToPath(import.meta.resolve("occt-wasm"))), "occt-wasm.wasm");
  const cad = await OcctKernel.init({ wasm });
  const worker = cadModifierWorker(async () => cad);
  const geometry = new THREE.BoxGeometry(10, 10, 10).translate(0, 5, 0);
  const part: CadModifierMeshPart = { hole: false, positions: new Float32Array(geometry.getAttribute("position").array), indices: new Uint32Array(geometry.index!.array) };
  geometry.dispose();
  try {
    await worker.send({ type: "prepare", requestId: 1, sharpAngle: 20, parts: [part] });
    const ready = worker.messages.at(-1)!;
    expect(ready.type).toBe("ready");
    if (ready.type !== "ready") throw new Error(JSON.stringify(ready));
    const preparedCount = cad.shapeCount;
    for (let i = 0; i < 8; i++) {
      await worker.send({ type: "preview", requestId: i + 2, sessionId: 1, kind: "chamfer", edgeIds: [ready.selectableEdgeIds[0]], amount: 0.2 + i * 0.01, quality: "draft", chamferAngle: 45 });
      expect(worker.messages.at(-1)!.type).toBe("preview");
      expect(cad.shapeCount).toBe(preparedCount);
    }
    const invalid = vi.spyOn(cad, "isValid").mockReturnValue(false);
    try {
      await worker.send({ type: "preview", requestId: 10, sessionId: 1, kind: "chamfer", edgeIds: [ready.selectableEdgeIds[0]], amount: 0.2, quality: "draft", chamferAngle: 45 });
      expect(worker.messages.at(-1)!.type).toBe("error");
    } finally { invalid.mockRestore(); }
    expect(cad.shapeCount).toBe(preparedCount);
    await worker.send({ type: "preview", requestId: 11, sessionId: 1, kind: "chamfer", edgeIds: [ready.selectableEdgeIds[0]], amount: 0.2, quality: "draft", chamferAngle: 45 });
    expect(worker.messages.at(-1)!.type).toBe("preview");
    expect(cad.shapeCount).toBe(preparedCount);
    await worker.send({ type: "dispose", requestId: 12 });
    expect(cad.shapeCount).toBe(0);
  } finally { cad.releaseAll(); }
});

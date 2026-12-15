import { expect, it } from "vitest";
import { fileURLToPath } from "node:url";
import { OcctKernel } from "occt-wasm";
import { cadModifierWorker } from "../helpers/cadModifierWorker";

it("fuses overlapping box operands before shelling without an internal partition", async () => {
  const wasm = fileURLToPath(new URL("occt-wasm.wasm", import.meta.resolve("occt-wasm")));
  const cad = await OcctKernel.init({ wasm });
  const worker = cadModifierWorker(async () => cad);
  try {
    await worker.send({ type: "shell", requestId: 1, opening: "top", thickness: 2,
      parts: [0, 10].map(x => ({ hole: false, primitive: { kind: "box", width: 20, height: 20, depth: 20,
        transform: [1, 0, 0, x, 0, 1, 0, 0, 0, 0, 1, 0] } })) });
    const result = worker.messages.at(-1);
    if (result?.type !== "preview" || !result.brep) throw new Error("No grouped shell produced");
    const solid = cad.fromBREP(result.brep);
    expect(cad.getVolume(solid)).toBeCloseTo(30 * 20 * 20 - 26 * 16 * 18);
    const faces = cad.getSubShapes(solid, "face");
    const floor = faces.find(face => Math.abs(cad.getSurfaceCenterOfMass(face).y - 2) < 1e-6);
    expect(cad.getSurfaceArea(floor!)).toBeCloseTo(26 * 16);
  } finally { cad.releaseAll(); }
});

it("opens exactly the requested ends of a cube and preserves 1 mm walls", async () => {
  const wasm = fileURLToPath(new URL("occt-wasm.wasm", import.meta.resolve("occt-wasm")));
  const cad = await OcctKernel.init({ wasm });
  const worker = cadModifierWorker(async () => cad);
  try {
    for (const opening of ["bottom", "top", "both", "closed"] as const) {
      await worker.send({ type: "shell", requestId: 1, opening, thickness: 1,
        parts: [{ hole: false, primitive: { kind: "box", width: 10, height: 10, depth: 10 } }] });
      const result = worker.messages.at(-1);
      if (result?.type !== "preview" || !result.brep) throw new Error(`${opening}: ${JSON.stringify(result)}`);
      const solid = cad.fromBREP(result.brep);
      const bounds = cad.getBoundingBox(solid);
      expect(bounds.xmax - bounds.xmin).toBeCloseTo(10);
      expect(bounds.ymax - bounds.ymin).toBeCloseTo(10);
      expect(bounds.zmax - bounds.zmin).toBeCloseTo(10);
      const faces = cad.getSubShapes(solid, "face");
      for (const end of ["top", "bottom"] as const) {
        const y = end === "top" ? 10 : 0;
        const face = faces.find(f => Math.abs(cad.getSurfaceCenterOfMass(f).y - y) < 1e-6)!;
        expect(cad.getSurfaceArea(face), `${opening}: ${end}`).toBeCloseTo(opening === "both" || opening === end ? 36 : 100);
      }
      const depth = opening === "both" ? 10 : opening === "closed" ? 8 : 9;
      expect(cad.getVolume(solid)).toBeCloseTo(1000 - 8 * 8 * depth);
    }
  } finally { cad.releaseAll(); }
});

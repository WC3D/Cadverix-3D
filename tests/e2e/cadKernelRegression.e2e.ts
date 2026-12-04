import { beforeAll, expect, it } from "vitest";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import * as brep from "brepjs";
import { OcctKernel } from "occt-wasm";

beforeAll(async () => {
  const wasm = join(dirname(fileURLToPath(import.meta.resolve("occt-wasm"))), "occt-wasm.wasm");
  brep.registerKernel("occt-wasm", brep.OcctWasmAdapter.fromKernel(await OcctKernel.init({ wasm })));
});

it("serializes an affine cylinder through BREP and STEP", async () => {
  const body = brep.unwrap(brep.applyMatrix(brep.cylinder(5, 10), { linear: [1, 0, 0, 0, 2, 0, 0, 0, 1], translation: [0, 0, 0] }));
  expect(brep.unwrap(brep.measureVolume(body)) / (500 * Math.PI)).toBeCloseTo(1, 4);
  const source = brep.unwrap(brep.toBREP(body));
  const restored = brep.unwrap(brep.fromBREP(source));
  const result = brep.unwrap(brep.exportSTEP(restored));
  expect(brep.unwrap(brep.measureVolume(brep.unwrap(await brep.importSTEP(result))))).toBeCloseTo(500 * Math.PI, 2);
  const assembly = brep.unwrap(brep.exportAssemblySTEP([{ shape: restored, name: "Oval post", color: "#0098c7" }]));
  expect(brep.unwrap(brep.measureVolume(brep.unwrap(await brep.importSTEP(assembly))))).toBeCloseTo(500 * Math.PI, 2);
});

// Keep the upstream intersection bug executable; an unexpected pass means the rejection can be revisited.
it.fails("known OCCT limitation: common of short six-groove opposite sweeps is empty", () => {
  const points: [number, number, number][] = Array.from({ length: 12 }, (_, i) => {
    const a = i * Math.PI / 6, r = i % 2 ? 9.4 : 10;
    return [r * Math.cos(a), 0, r * Math.sin(a)];
  });
  const profile = brep.getWires(brep.unwrap(brep.polygon(points)))[0];
  if (!brep.isClosedWire(profile)) throw new Error("Open groove profile");
  const body = brep.unwrap(brep.twistExtrude(profile, 15, [0, 0, 0], [0, 5, 0]));
  if (Array.isArray(body)) throw new Error("Unexpected shell");
  const other = brep.mirror(body, { normal: [0, 0, 1] });
  const a = brep.getBounds(body), b = brep.getBounds(other);
  expect(a.yMin).toBeCloseTo(0, 3);
  expect(a.yMax).toBeCloseTo(5, 3);
  expect(b.yMin).toBeCloseTo(0, 3);
  expect(b.yMax).toBeCloseTo(5, 3);
  expect(brep.unwrap(brep.measureVolume(other))).toBeGreaterThan(0);
  const common = brep.unwrap(brep.intersect(body, other));
  expect(brep.getSolids(common)).toHaveLength(1);
});

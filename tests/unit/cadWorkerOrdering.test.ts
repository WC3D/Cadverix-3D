import { expect, it, vi } from "vitest";
import type { OcctKernel } from "occt-wasm";
import { cadModifierWorker } from "../helpers/cadModifierWorker";

it("finishes kernel recovery before processing the next request, and continues after errors", async () => {
  let resolveInitial!: (cad: OcctKernel) => void, resolveRecovery!: (cad: OcctKernel) => void;
  let recoveryStarted!: () => void;
  const initial = new Promise<OcctKernel>((resolve) => { resolveInitial = resolve; });
  const recovery = new Promise<OcctKernel>((resolve) => { resolveRecovery = resolve; });
  const started = new Promise<void>((resolve) => { recoveryStarted = resolve; });
  const initialize = vi.fn().mockImplementationOnce(() => initial).mockImplementationOnce(() => { recoveryStarted(); return recovery; });
  const worker = cadModifierWorker(initialize);
  const first = worker.send({ type: "prepare", requestId: 1, sharpAngle: 20, parts: [{ hole: false, brep: "invalid", positions: new Float32Array(9), indices: new Uint32Array([0, 1, 2]) }] });
  const second = worker.send({ type: "dispose", requestId: 2 });
  resolveInitial({ releaseAll() {}, fromBREP() { throw new Error("bad BREP"); } } as unknown as OcctKernel);
  await started;
  expect(worker.messages).toEqual([]);
  resolveRecovery({ releaseAll() {}, importStl() { throw new Error("bad mesh"); } } as unknown as OcctKernel);
  await Promise.all([first, second]);
  expect(worker.messages.map(({ type, requestId }) => [type, requestId])).toEqual([["error", 1], ["disposed", 2]]);
  await worker.send({ type: "dispose", requestId: 3 });
  expect(worker.messages.at(-1)).toEqual({ type: "disposed", requestId: 3 });
});

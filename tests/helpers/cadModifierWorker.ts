import { readFileSync } from "node:fs";
import { transformSync } from "esbuild";
import * as occt from "occt-wasm";
import * as runtime from "@/lib/cadModifierRuntime";
import * as groups from "@/lib/cadModifierGroups";
import * as rim from "@/lib/cadPlanarRim";
import * as rimKernel from "@/lib/cadPlanarRimKernel";
import * as solidTools from "@/lib/cadSolidTools";
import * as modifierTypes from "@/lib/layerlingModifierTypes";
import type { CadModifierWorkerRequest, CadModifierWorkerResponse } from "@/lib/cadModifierTypes";

/** Execute the actual worker handler, substituting only its browser WASM loader. */
export function cadModifierWorker(initialize: () => Promise<occt.OcctKernel>) {
  const messages: CadModifierWorkerResponse[] = [];
  const self = {
    postMessage: (message: CadModifierWorkerResponse) => messages.push(message),
    onmessage: null as unknown as (event: { data: CadModifierWorkerRequest }) => Promise<void>,
  };
  const dependencies: Record<string, unknown> = {
    "occt-wasm": { ...occt, OcctKernel: class { constructor(raw: occt.OcctKernel) { return raw; } } },
    "/occt/occt-wasm.js": { __esModule: true, default: initialize },
    "@/lib/cadModifierRuntime": runtime,
    "@/lib/cadModifierGroups": groups,
    "@/lib/cadPlanarRim": rim,
    "@/lib/cadPlanarRimKernel": rimKernel,
    "@/lib/cadSolidTools": solidTools,
    "@/lib/layerlingModifierTypes": modifierTypes,
  };
  const source = readFileSync(new URL("../../apps/web/src/workers/cadModifier.worker.ts", import.meta.url), "utf8");
  const { code } = transformSync(source, { loader: "ts", format: "cjs", supported: { "dynamic-import": false } });
  new Function("require", "self", "module", code)((name: string) => {
    if (!(name in dependencies)) throw new Error(`Unexpected worker import: ${name}`);
    return dependencies[name];
  }, self, { exports: {} });
  return { messages, send: (data: CadModifierWorkerRequest) => self.onmessage({ data }) };
}

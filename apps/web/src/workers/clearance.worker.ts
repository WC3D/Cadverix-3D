/// <reference lib="webworker" />
import type Module from "manifold-3d";
import { checkClearanceMeshes } from "@/lib/clearanceCheck";
import type { ClearanceRequest } from "@/lib/clearanceTypes";

self.onmessage = async (event: MessageEvent<ClearanceRequest>) => {
  try {
    const { meshes, splitParts, assetBase } = event.data;
    if (typeof splitParts !== "boolean") throw new Error("Invalid separate-parts setting");
    const module = await import(/* webpackIgnore: true */ new URL("manifold.js", assetBase).href) as { default: typeof Module };
    const runtime = await module.default({ locateFile: ((file: string) => new URL(file, assetBase).href) as () => string });
    runtime.setup();
    self.postMessage(checkClearanceMeshes(runtime, meshes, splitParts));
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : "Clearance check failed" });
  }
};

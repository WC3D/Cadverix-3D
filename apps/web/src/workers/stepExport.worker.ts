/// <reference lib="webworker" />
import { exportShapesToStep } from "@/lib/stepExport";
import type { WorkplaneShape } from "@/types/sketchforge";

self.onmessage = async (event: MessageEvent<{ shapes: WorkplaneShape[] }>) => {
  try {
    self.postMessage(await exportShapesToStep(event.data.shapes));
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : "STEP export failed" });
  }
};

// Presets and cut-corner proportions adapted from henmedia/layerling portGeometry.ts
// (AGPL-3.0), 17ccd2a17917487f3b33bf12b671efafa94e495a. Dimensions include upstream's nominal fitting room.
import * as THREE from "three";
import type { EnclosureShapeFields } from "@/types/sketchforge";

type Profile = NonNullable<EnclosureShapeFields["portProfile"]>;
export const PORT_PRESETS = {
  "USB-C": { width: 9.4, height: 3.7, corner: 1.85, profile: "rounded" },
  "USB-C plug": { width: 12.8, height: 7, corner: 3.5, profile: "rounded" },
  "Micro-USB": { width: 8, height: 3.1, corner: 0.6, profile: "rounded" },
  "USB-A": { width: 13, height: 5.6, corner: 0.5, profile: "rounded" },
  HDMI: { width: 15.7, height: 6.2, corner: 0.3, profile: "hdmi" },
  "Mini-HDMI": { width: 11.2, height: 3.1, corner: 0.3, profile: "miniHdmi" },
  "Micro-HDMI": { width: 6.8, height: 3.6, corner: 0.3, profile: "microHdmi" },
  DisplayPort: { width: 17.1, height: 5.76, corner: 0.8, profile: "displayPort" },
  "Mini DisplayPort": { width: 8.8, height: 5.9, corner: 0.4, profile: "miniDisplayPort" },
  RJ45: { width: 16.7, height: 14.4, corner: 1, profile: "rounded" },
} satisfies Record<string, { width: number; height: number; corner: number; profile: Profile }>;
const CHAMFERS = { hdmi: [2.45 / 15.7, 1.2 / 6.2], miniHdmi: [1 / 11.2, 0.7 / 3.1], microHdmi: [1 / 6.8, 0.9 / 3.6], displayPort: [1.8 / 17.1, 1.8 / 5.76], miniDisplayPort: [1.4 / 8.8, 1.4 / 5.9] };
export function portPresetSize(name: keyof typeof PORT_PRESETS, clearance = 0) {
  const preset = PORT_PRESETS[name], gap = Math.min(2, Math.max(0, Number.isFinite(clearance) ? clearance : 0));
  return { width: preset.width + 2 * gap, height: preset.height + 2 * gap, cornerFillet: preset.corner + gap, portProfile: preset.profile };
}
export function portPresetFor(shape: { width: number; height: number; cornerFillet?: number; portProfile?: Profile; portClearance?: number }) {
  return (Object.keys(PORT_PRESETS) as Array<keyof typeof PORT_PRESETS>).find((name) => {
    const preset = portPresetSize(name, shape.portClearance);
    return preset.portProfile === (shape.portProfile ?? "rounded") && Math.abs(preset.width - shape.width) < 0.005 && Math.abs(preset.height - shape.height) < 0.005 && Math.abs(preset.cornerFillet - (shape.cornerFillet ?? 1.85)) < 0.005;
  });
}
export function portProfilePath(shape: { width: number; height: number; cornerFillet?: number; portProfile?: Profile }) {
  const { width: w, height: h } = shape, profile = shape.portProfile ?? "rounded";
  const cut = profile !== "rounded" && Object.hasOwn(CHAMFERS, profile) ? CHAMFERS[profile] : null;
  const cx = cut ? cut[0] * w : 0, cy = cut ? cut[1] * h : 0;
  const r = Math.max(0, Math.min(Number.isFinite(shape.cornerFillet) ? shape.cornerFillet! : 1.85, (w - cx) / 2, (h - cy) / 2));
  const path = new THREE.Shape(); let started = false;
  const push = (x: number, y: number) => { if (started) path.lineTo(x, y); else { path.moveTo(x, y); started = true; } };
  const corner = (x: number, y: number, angle: number) => {
    push(x + r * Math.cos(angle), y + r * Math.sin(angle));
    if (r > 1e-9) path.absarc(x, y, r, angle, angle + Math.PI / 2, false);
  };
  if (cut && profile !== "displayPort") { push(w / 2 - cx, 0); push(w / 2, cy); }
  else corner(w / 2 - r, r, -Math.PI / 2);
  corner(w / 2 - r, h - r, 0); corner(-w / 2 + r, h - r, Math.PI / 2);
  if (cut) { push(-w / 2, cy); push(-w / 2 + cx, 0); }
  else corner(-w / 2 + r, r, Math.PI);
  path.closePath(); return path;
}
export function createPortGeometry(shape: { width: number; depth: number; height: number; cornerFillet?: number; portProfile?: Profile }) {
  const points = portProfilePath(shape).getPoints(4).filter((p, i, all) => !i || p.distanceTo(all[i - 1]) > 1e-9);
  if (points[0].distanceTo(points[points.length - 1]) < 1e-9) points.pop();
  const geometry = new THREE.ExtrudeGeometry(new THREE.Shape(points), { depth: shape.depth, bevelEnabled: false, steps: 1 });
  geometry.translate(0, 0, -shape.depth / 2);
  return geometry;
}

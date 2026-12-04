// GT2 measures adapted from henmedia/layerling pulleyGeometry.ts (AGPL-3.0), 17ccd2a1.
import type { MechanicalShapeFields, WorkplaneShape } from "@/types/sketchforge";
type Source = MechanicalShapeFields & { teeth?: number; centerHoleSize?: number };
const bounded = (value: number | undefined, fallback: number, min: number, max: number) => Math.min(max, Math.max(min, Number.isFinite(value) ? value! : fallback));
export const normalizePulleyTeeth = (value?: number) => Math.round(bounded(value, 20, 10, 200));
export function pulleyMeasures(shape: Source) {
  const teeth = normalizePulleyTeeth(shape.teeth), outsideRadius = teeth / Math.PI - 0.254, rootRadius = outsideRadius - 0.75;
  const beltWidth = bounded(shape.pulleyBeltWidth, 7, 1, 100);
  const flange = bounded(shape.pulleyFlange, 1, 0, 10) < 0.05 ? 0 : bounded(shape.pulleyFlange, 1, 0, 10);
  const flangeRadius = outsideRadius + (flange ? bounded(shape.pulleyFlangeRise, 1.5, 0.5, 20) : 0);
  const hubHeight = bounded(shape.pulleyHubHeight, 6, 0, 100) < 0.05 ? 0 : bounded(shape.pulleyHubHeight, 6, 0, 100);
  const hubLimit = flange ? flangeRadius : rootRadius - 0.2;
  const boreWanted = bounded(shape.centerHoleSize, 5, 0, 500) / 2;
  const hubRadius = hubHeight ? bounded(shape.pulleyHubDiameter, 12, 2 * Math.min(hubLimit, boreWanted + 0.8), 2 * hubLimit) / 2 : 0;
  const bore = Math.min(boreWanted, Math.max(0, Math.min(rootRadius, hubHeight ? hubRadius : Infinity) - 0.8));
  return { teeth, outsideRadius, rootRadius, beltWidth, flange, flangeRadius, hubHeight, hubRadius, boreRadius: bore < 0.05 ? 0 : bore,
    height: 2 * flange + beltWidth + hubHeight, diameter: 2 * Math.max(outsideRadius, flangeRadius, hubRadius) };
}
export function pulleyFootprint(shape: Source) {
  const m = pulleyMeasures(shape);
  return { width: m.diameter, depth: m.diameter, height: m.height, size: m.diameter };
}
export function pulleySizedPatch(shape: WorkplaneShape, patch: Partial<WorkplaneShape>): Partial<WorkplaneShape> {
  if (shape.kind !== "pulley" || shape.importedMesh) return patch;
  const next = { ...shape, ...patch }, m = pulleyMeasures(next);
  const width = patch.width ?? patch.depth;
  const teeth = width !== undefined && Math.abs(width - shape.width) > 1e-6
    ? normalizePulleyTeeth(Math.PI * (width - (m.flange ? 2 * (m.flangeRadius - m.outsideRadius) : 0) + 0.508) / 2) : m.teeth;
  const pulleyBeltWidth = patch.height !== undefined && Math.abs(patch.height - shape.height) > 1e-6
    ? bounded(patch.height - 2 * m.flange - m.hubHeight, 7, 1, 100) : m.beltWidth;
  return { ...patch, teeth, pulleyBeltWidth, ...pulleyFootprint({ ...next, teeth, pulleyBeltWidth }) };
}

import type { PracticalShapeFields, WorkplaneShape } from "@/types/sketchforge";

export const PRACTICAL_NUMERIC_LIMITS = {
  gridfinityCompartmentsX: [1, 4], gridfinityCompartmentsZ: [1, 4], hingeScrewHoles: [0, 4], hingeScrewDiameter: [0.8, 8],
  loftTopWidth: [1, 500], loftTopDepth: [1, 500], vaseNeckRatio: [0.2, 1], vaseWall: [0.2, 20], vaseBase: [0.2, 20],
  gridfinityWallThickness: [0.8, 1.75], hingeKnuckles: [3, 15], hingePinDiameter: [0.4, 30],
  hingeLeafThickness: [0.1, 15], hingeClearance: [0.1, 1],
} as const;
export const practicalShapeFields = (s: PracticalShapeFields): PracticalShapeFields => ({
  tagIcon: s.tagIcon,
  loftBottom: s.loftBottom, loftTop: s.loftTop, loftTopWidth: s.loftTopWidth, loftTopDepth: s.loftTopDepth,
  vaseNeckRatio: s.vaseNeckRatio, vaseWall: s.vaseWall, vaseBase: s.vaseBase,
  gridfinityType: s.gridfinityType, gridfinityLip: s.gridfinityLip, gridfinityMagnets: s.gridfinityMagnets,
  gridfinityWallThickness: s.gridfinityWallThickness, hingeKnuckles: s.hingeKnuckles,
  gridfinityCompartmentsX: s.gridfinityCompartmentsX, gridfinityCompartmentsZ: s.gridfinityCompartmentsZ,
  hingeScrewHoles: s.hingeScrewHoles, hingeScrewDiameter: s.hingeScrewDiameter,
  hingePinDiameter: s.hingePinDiameter, hingeLeafThickness: s.hingeLeafThickness, hingeClearance: s.hingeClearance,
});
const clamp = (v: number | undefined, fallback: number, min: number, max: number) => Math.min(max, Math.max(min, Number.isFinite(v) ? v! : fallback));
type Source = PracticalShapeFields & { width: number; depth: number; height: number };

export function gridfinitySettings(s: Source) {
  const plate = s.gridfinityType === "baseplate", lip = !plate && s.gridfinityLip !== false;
  const x = Math.round(clamp((s.width + (plate ? 0 : 0.5)) / 42, 2, 1, 4));
  const z = Math.round(clamp((s.depth + (plate ? 0 : 0.5)) / 42, 1, 1, 4));
  const y = Math.round(clamp((s.height - (lip ? 4.4 : 0)) / 7, 3, 2, 20));
  const compartmentsX = Math.round(clamp(s.gridfinityCompartmentsX, 1, 1, 4)), compartmentsZ = Math.round(clamp(s.gridfinityCompartmentsZ, 1, 1, 4));
  return { plate, lip, x, z, y, compartmentsX, compartmentsZ, width: x * 42 - (plate ? 0 : 0.5), depth: z * 42 - (plate ? 0 : 0.5), height: plate ? 5 : y * 7 + (lip ? 4.4 : 0), wall: clamp(s.gridfinityWallThickness, 0.95, 0.8, 1.75), magnets: !plate && s.gridfinityMagnets === true };
}
export function hingeSettings(s: Source) {
  const height = clamp(s.height, 8, 4, 30), radius = height / 2, clearance = clamp(s.hingeClearance, 0.4, 0.1, 1);
  const width = clamp(s.width, 40, 8, 200), pin = clamp(s.hingePinDiameter, 3, 0.4, 2 * (radius - clearance - 0.4));
  const leaf = clamp(s.hingeLeafThickness, 2, 0.1, radius - pin / 2 - clearance);
  const reach = Math.sqrt((radius + clearance) ** 2 - (radius - leaf) ** 2);
  const depth = clamp(s.depth, 40, 2 * (reach + 0.5), 200);
  let knuckles = Math.round(clamp(s.hingeKnuckles, 5, 3, 15));
  if (knuckles % 2 === 0) knuckles++;
  while (knuckles > 3 && (width - (knuckles - 1) * clearance) / knuckles < 1) knuckles -= 2;
  const wing = depth / 2 - reach, askedHoles = Math.round(clamp(s.hingeScrewHoles, 0, 0, 4));
  const holes = wing >= 1.8 && width / (askedHoles + 1) >= 1.8 ? askedHoles : 0;
  const screw = clamp(s.hingeScrewDiameter, 3.4, 0.8, Math.max(0.8, Math.min(wing - 1, width / (holes + 1) - 1, 8)));
  return { width, depth, height, radius, clearance, pin, leaf, reach, knuckles, holes, screw, length: (width - (knuckles - 1) * clearance) / knuckles };
}
export function practicalShapeDimensions(s: Source & { kind: WorkplaneShape["kind"]; importedMesh?: unknown }) {
  if (s.kind === "qrCode" && !s.importedMesh) {
    const width = clamp(s.width, 50, 10, 200); return { width, depth: width, height: clamp(s.height, 3, 1, 20), size: width };
  }
  if (s.kind === "tag" && !s.importedMesh) return { width: clamp(s.width, 70, 25, 200), depth: clamp(s.depth, 24, 12, 100), height: clamp(s.height, 3, 1, 20) };
  if ((s.kind === "loft" || s.kind === "vase") && !s.importedMesh) return { width: clamp(s.width, 40, 4, 500), depth: clamp(s.depth, 40, 4, 500), height: clamp(s.height, 40, 1, 500) };
  if (s.kind === "ruler" && !s.importedMesh) return { width: Math.round(clamp(s.width, 50, 10, 200)), depth: clamp(s.depth, 16, 12, 50), height: clamp(s.height, 2, 1, 10), size: Math.max(Math.round(clamp(s.width, 50, 10, 200)), clamp(s.depth, 16, 12, 50)) };
  if (s.kind === "flatSpring" && !s.importedMesh) return { width: clamp(s.width, 60, 4, 500), depth: clamp(s.depth, 16, 2, 200), height: clamp(s.height, 3, 0.2, 50) };
  if (s.importedMesh || !["gridfinity", "hinge"].includes(s.kind)) return {};
  const m = s.kind === "gridfinity" ? gridfinitySettings(s) : hingeSettings(s);
  return { width: m.width, depth: m.depth, height: m.height, size: Math.max(m.width, m.depth) };
}

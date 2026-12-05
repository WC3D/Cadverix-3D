// Compatibility checks against henmedia/layerling 17ccd2a1; reject different
// parameter semantics rather than baking an editable generator into a mesh.
import type { WorkplaneShape } from "@/types/sketchforge";
import { SCREW_BOSS_SIZES, screwBossPlan, snapFitPlan } from "@/lib/enclosureGeometry";
import { hirthSettings, knurlSettings } from "@/lib/mechanicalGeometry";
import { shapeHasTaper } from "@/lib/workplaneShapes";
import { hingeSettings, practicalShapeDimensions, practicalShapeFields } from "@/lib/practicalShapeSettings";
import { skadisSettings } from "@/lib/mountingGenerators";

export const NATIVE_LYL_KINDS: ReadonlySet<WorkplaneShape["kind"]> = new Set(["skadis", "latch", "curvedCone", "paraboloid", "screwBoss", "snapFit", "rib", "port", "pulley", "hirth", "knurl", "gridfinity", "hinge", "doubleCountersink", "finishingWasher"]);
const same = (a: number, b: number) => Math.abs(a - b) < 1e-7;
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
export function assertNativeLylCompatible(shape: WorkplaneShape, direction: "read" | "write" = "write") {
  if (!NATIVE_LYL_KINDS.has(shape.kind)) return;
  const fail = (reason: string): never => { throw new Error(`Layerling cannot preserve '${shape.name}': ${reason}. Use SKF to preserve it.`); };
  const extra = shape as unknown as Record<string, unknown>;
  if (shape.importedMesh || shape.cadBrep) fail("modified generators need their retained geometry");
  if (shapeHasTaper(shape)) fail("this generator's taper has not been verified");
  for (const field of ["surfaceTexture", "surfaceTextureLayers", "surfaceTextureMask", "slope", "narrow"]) if (extra[field] !== undefined) fail(`unsupported ${field}`);
  if (shape.kind === "skadis") {
    const m = skadisSettings(shape);
    if (!same(m.width, shape.width) || !same(m.height, shape.height) || !same(m.depth, shape.depth)) fail("Skådis supports plates up to 200 mm and total depth up to 100 mm");
    if (!same(m.fillet, shape.skadisFillet ?? 0)) fail("the inner rounding would obstruct the board slot");
  }
  if (shape.kind === "skadis" || shape.kind === "latch") {
    const supported = shape.kind === "skadis" ? ["skadisClearance", "skadisFillet"] : ["latchPart", "latchWidth", "latchGrip", "latchSpacing"];
    if (shape.kind === "latch" && [shape.width, shape.depth, shape.height].some((v) => v < 0.1 || v > 500)) fail("latch dimensions must stay between 0.1 and 500 mm");
    for (const [field, value] of Object.entries(extra)) if (field.startsWith(shape.kind) && !supported.includes(field) && value !== undefined) fail(`unsupported ${field}`);
  }
  if (shape.kind === "doubleCountersink" || shape.kind === "finishingWasher") {
    for (const field of ["screwHoleRecess", "screwHoleChamfer", "screwHoleSlot", "shapeDrillPointAngle"]) if (extra[field]) fail(`unsupported ${field}`);
  }
  if (shape.kind === "gridfinity" || shape.kind === "hinge") {
    if ((shape.gridfinityCompartmentsX ?? 1) > 1 || (shape.gridfinityCompartmentsZ ?? 1) > 1 || (shape.hingeScrewHoles ?? 0) > 0) fail("divider/mounting-hole compatibility is not verified; SKF preserves these options");
    const dimensions = practicalShapeDimensions(shape);
    if (!same(dimensions.width!, shape.width) || !same(dimensions.depth!, shape.depth) || !same(dimensions.height!, shape.height)) fail("the practical generator exceeds this port's supported dimensions or grid");
    const supported = new Set(Object.keys(practicalShapeFields(shape)));
    const neutral: Record<string, unknown> = { hingeStyle: "pin", hingeLeafStyle: "plate", gridfinityCornerRadius: 4, gridfinityBinCornerRadius: 3.75, gridfinityFloorHeight: 5.95, gridfinityCompartmentsX: 1, gridfinityCompartmentsZ: 1 };
    for (const [field, value] of Object.entries(extra)) {
      if (field.startsWith(shape.kind) && !supported.has(field) && value !== undefined && value !== false && value !== 0 && value !== neutral[field]) fail(`unsupported ${field}`);
    }
    if (shape.kind === "hinge" && hingeSettings(shape).leaf < 0.4) fail("the hinge leaf is below Layerling's minimum thickness");
  }
  if (shape.kind === "snapFit") {
    if (shape.snapFitPart === "catch") fail("the standalone catch has a different upstream profile");
    if (shape.width < 0.5 || shape.depth < 0.5 || shape.height < 1) fail("the snap-fit is below Layerling's minimum dimensions");
    const p = snapFitPlan(shape), thickness = clamp(shape.snapFitThickness ?? 1.6, 0.4, 20), undercut = clamp(shape.snapFitUndercut ?? 1, 0.2, 10);
    const clearance = clamp(shape.snapFitClearance ?? 0.2, 0, 2), foot = clamp(shape.snapFitFoot ?? 1.6, 0, shape.height / 3), fillet = Math.min(thickness / 2, 1);
    if (![same(thickness, p.thickness), same(undercut, p.undercut), same(clearance, p.clearance), same(foot, p.foot), same(fillet, p.fillet)].every(Boolean)) fail("the snap-fit's physical-fit clamps differ upstream");
    if (p.front - p.thickness + shape.depth / 2 <= fillet + 0.2 || p.retain >= 89.9 && p.retain < 90) fail("the hook root or retaining face differs upstream");
    if ((!shape.snapFitPart || shape.snapFitPart === "both") && (shape.height < 15 || p.hold - p.clearance - 0.6 - p.undercut <= 0)) fail("this short catch differs upstream");
  }
  if (shape.kind === "rib") {
    if (shape.ribFoot) fail("rib-foot cap/clamp compatibility has not been verified; SKF preserves the foot");
    if (Math.min(shape.width, shape.depth, shape.height) < 0.2) fail("ribs smaller than Layerling's minimum size");
    if (shape.ribStyle !== "gusset" && (shape.ribTop === "round" && shape.height <= shape.depth / 2 + 0.1 || shape.ribTop === "chamfer" && shape.height <= shape.depth / 3 + 0.1)) fail("this short rib cap has different upstream semantics");
  }
  if (shape.kind === "screwBoss") {
    if (!same(shape.width, shape.depth) || shape.height < 0.5) fail("an oval or undersized screw boss");
    if (shape.screwBossFastener === "selfTapping") fail("self-tapping size IDs still need an upstream mapping");
    if (extra.screwBossGussets !== undefined && extra.screwBossGussets !== 0) fail("integrated boss gussets are not implemented here");
    const p = screwBossPlan(shape), size = SCREW_BOSS_SIZES[shape.screwBossSize ?? "M3"], d = shape.width;
    if (d < 1.2) fail("the boss is below Layerling's minimum diameter");
    const hole = clamp(shape.screwBossHole ?? size.hole, 0.4, d - 0.8), depth = clamp(shape.screwBossHoleDepth ?? size.length + 1, 0.2, shape.height);
    const chamfer = Math.max(0, Math.min(0.5, (d - hole) / 2 - 0.4, depth / 4));
    if (!same(hole, p.hole) || !same(depth, p.holeDepth) || !same(chamfer, p.chamfer) || !p.through && shape.height - depth <= 0.2 + 1e-9) fail("the pocket's limits or blind floor differ upstream");
    if (direction === "read") {
      const diameter = extra.screwBossDiameter ?? Math.min(size.outer, d);
      if (typeof diameter !== "number" || !Number.isFinite(diameter) || !same(diameter, d)) fail("the boss diameter does not match its footprint");
    }
  }
  if (shape.kind === "hirth") {
    const m = hirthSettings(shape), height = Math.max(0.6, shape.height);
    const wanted = shape.toothSize && shape.toothSize > 0 ? shape.toothSize : Math.max(0.2, Math.round(Math.PI * Math.min(shape.width, shape.depth) / (2 * m.teeth) * 10) / 10);
    const native = Math.min(Math.max(0.2, Math.min(height, Math.min(shape.width, shape.depth) / 2)), Math.max(0.2, wanted));
    if (!same(height, shape.height) || !same(native, m.toothHeight)) fail("the Hirth tooth-height clamp differs upstream");
  }
  if (shape.kind === "knurl") {
    if (!same(shape.width, shape.depth)) fail("oval knurled grips have not been verified");
    const m = knurlSettings(shape), count = clamp(Math.round(shape.knurlCount ?? 30), 6, Math.max(6, Math.min(180, Math.floor(Math.PI * shape.width / 0.8))));
    const depth = clamp(shape.knurlDepth ?? 0.6, 0.1, Math.max(0.1, shape.width / 6));
    const chamfer = clamp(shape.knurlChamfer ?? 0, 0, Math.max(0, Math.min(shape.width / 4, shape.height / 2 - 0.05)));
    if (!same(count, m.count) || !same(depth, m.depth) || !same(chamfer, m.chamfer)) fail("the knurl's size or geometry-budget clamp differs upstream");
  }
}

/** The local snap hook points along -Z; Layerling's equivalent points along +Z. */
export function nativeLylPlacement(shape: WorkplaneShape): Partial<WorkplaneShape> {
  return shape.kind === "snapFit" ? { mirrorZ: !shape.mirrorZ } : {};
}

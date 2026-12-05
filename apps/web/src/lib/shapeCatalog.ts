import { canonicalizeShape } from "@/lib/workplaneShapes";
import { createLocalId } from "@/lib/localIds";
import {
  DEFAULT_GEAR_CENTER_HOLE_SIZE,
  DEFAULT_GEAR_HELIX_ANGLE,
  DEFAULT_GEAR_HELIX_QUALITY,
  DEFAULT_GEAR_TEETH,
  DEFAULT_GEAR_TOOTH_SIZE,
  DEFAULT_GEAR_TYPE,
  normalizeGearCenterHoleSize,
  normalizeGearHelixAngle,
  normalizeGearHelixQuality,
  normalizeGearTeeth,
  normalizeGearToothSize,
  normalizeGearToothWidth,
  normalizeGearType,
} from "@/lib/gearGeometry";
import { DEFAULT_THREAD_HANDEDNESS, DEFAULT_THREAD_QUALITY, METRIC_THREAD_PRESETS, normalizeThreadDepth } from "@/lib/fastenerGeometry";
import { DEFAULT_ROUNDED_BOX_CORNER_FILLET, DEFAULT_ROUNDED_BOX_QUALITY, DEFAULT_ROUNDED_BOX_TOP_BOTTOM_FILLET } from "@/lib/roundedBoxGeometry";
import { DEFAULT_STAR_INNER_SIZE, DEFAULT_STAR_POINTS, DEFAULT_STAR_QUALITY } from "@/lib/starGeometry";
import { DEFAULT_HEART_QUALITY, DEFAULT_HEART_TIP_FILLET } from "@/lib/heartGeometry";
import { DEFAULT_CRESCENT_QUALITY, DEFAULT_CRESCENT_TIP_FILLET } from "@/lib/crescentGeometry";
import { DEFAULT_SCREW_HOLE_ANGLE, DEFAULT_SCREW_HOLE_HEAD_DEPTH, DEFAULT_SCREW_HOLE_SHAFT } from "@/lib/screwHoleGeometry";
import { DEFAULT_DOVETAIL_CLEARANCE, DEFAULT_DOVETAIL_NECK_RATIO } from "@/lib/dovetailGeometry";
import { DEFAULT_SPRING_QUALITY, DEFAULT_SPRING_TURNS, DEFAULT_SPRING_WIRE, springSettings } from "@/lib/springGeometry";
import { DEFAULT_HONEYCOMB_CELL_SIZE, DEFAULT_HONEYCOMB_FRAME_WIDTH, DEFAULT_HONEYCOMB_WALL_THICKNESS, normalizeHoneycombCellSize, normalizeHoneycombFrameWidth, normalizeHoneycombWallThickness } from "@/lib/honeycombGeometry";
import { teardropHeightForTipAngle } from "@/lib/teardropGeometry";
import { DEFAULT_BENT_TUBE_SEGMENTS } from "@/lib/bentTubeGeometry";
import { enclosureShapeFields } from "@/lib/enclosureShapeFields";
import { portPresetSize } from "@/lib/portGeometry";
import { mechanicalShapeFields } from "@/lib/mechanicalShapeFields";
import { normalizePulleyTeeth, pulleyFootprint, pulleySizedPatch } from "@/lib/pulleySettings";
import { practicalShapeFields } from "@/lib/practicalShapeSettings";
import { latchDimensions } from "@/lib/mountingGenerators";
import type { ShapeAsset, ShapeCustomization, ShapeKind, WorkplaneShape } from "@/types/sketchforge";

export type ToolbarShapeAsset = ShapeAsset & { menuIcon: string };

export const toolbarShapeAssets: ToolbarShapeAsset[] = [
  { id: "skadis", name: "Skådis hook", src: "assets/cadverix/shapes/skadis.svg", menuIcon: "assets/cadverix/shapes/skadis.svg", kind: "skadis", color: "#5f7f9a" },
  { id: "latch", name: "Latch", src: "assets/cadverix/shapes/latch.svg", menuIcon: "assets/cadverix/shapes/latch.svg", kind: "latch", color: "#5c8aa8" },
  { id: "tag", name: "Name / icon tag", src: "assets/cadverix/shapes/tag.svg", menuIcon: "assets/cadverix/shapes/tag.svg", kind: "tag", color: "#438d83" },
  { id: "qr-code", name: "QR code", src: "assets/cadverix/shapes/qr-code.svg", menuIcon: "assets/cadverix/shapes/qr-code.svg", kind: "qrCode", color: "#777777" },
  { id: "loft", name: "Transition loft", src: "assets/cadverix/shapes/loft.svg", menuIcon: "assets/cadverix/shapes/loft.svg", kind: "loft", color: "#547caa" },
  { id: "vase", name: "Vase", src: "assets/cadverix/shapes/vase.svg", menuIcon: "assets/cadverix/shapes/vase.svg", kind: "vase", color: "#b07894" },
  { id: "double-countersink", name: "Double countersink", src: "assets/cadverix/shapes/double-countersink.svg", menuIcon: "assets/cadverix/shapes/double-countersink.svg", kind: "doubleCountersink", color: "#8a98a6", hole: true },
  { id: "finishing-washer", name: "Finishing washer", src: "assets/cadverix/shapes/finishing-washer.svg", menuIcon: "assets/cadverix/shapes/finishing-washer.svg", kind: "finishingWasher", color: "#81909d" },
  { id: "flat-spring", name: "Flat spring", src: "assets/cadverix/shapes/flat-spring.svg", menuIcon: "assets/cadverix/shapes/flat-spring.svg", kind: "flatSpring", color: "#667784" },
  { id: "ruler", name: "Printable ruler", src: "assets/cadverix/shapes/ruler.svg", menuIcon: "assets/cadverix/shapes/ruler.svg", kind: "ruler", color: "#c9a848" },
  { id: "gridfinity", name: "Gridfinity", src: "assets/cadverix/shapes/gridfinity.svg", menuIcon: "assets/cadverix/shapes/gridfinity.svg", kind: "gridfinity", color: "#4f7fa8" },
  { id: "hinge", name: "Print-in-place hinge", src: "assets/cadverix/shapes/hinge.svg", menuIcon: "assets/cadverix/shapes/hinge.svg", kind: "hinge", color: "#3f8f6b" },
  { id: "curved-cone", name: "Curved Cone", src: "assets/cadverix/shapes/curved-cone.svg", menuIcon: "assets/cadverix/shapes/curved-cone.svg", kind: "curvedCone", color: "#9b59b6" },
  { id: "paraboloid", name: "Paraboloid", src: "assets/cadverix/shapes/paraboloid.svg", menuIcon: "assets/cadverix/shapes/paraboloid.svg", kind: "paraboloid", color: "#8fdc5a" },
  { id: "pulley", name: "GT2 Pulley", src: "assets/cadverix/shapes/pulley.svg", menuIcon: "assets/cadverix/shapes/pulley.svg", kind: "pulley", color: "#8a96a3" },
  { id: "hirth", name: "Hirth Joint", src: "assets/cadverix/shapes/hirth.svg", menuIcon: "assets/cadverix/shapes/hirth.svg", kind: "hirth", color: "#7d8f9e" },
  { id: "knurl", name: "Knurled grip", src: "assets/cadverix/shapes/knurl.svg", menuIcon: "assets/cadverix/shapes/knurl.svg", kind: "knurl", color: "#7a8a99" },
  { id: "screw-boss", name: "Screw boss", src: "assets/cadverix/shapes/screw-boss.svg", menuIcon: "assets/cadverix/shapes/screw-boss.svg", kind: "screwBoss", color: "#8c7b6b" },
  { id: "snap-fit", name: "Snap-fit", src: "assets/cadverix/shapes/snap-fit.svg", menuIcon: "assets/cadverix/shapes/snap-fit.svg", kind: "snapFit", color: "#4f8f7a" },
  { id: "rib", name: "Rib / gusset", src: "assets/cadverix/shapes/rib.svg", menuIcon: "assets/cadverix/shapes/rib.svg", kind: "rib", color: "#7b8794" },
  { id: "port", name: "Connector opening", src: "assets/cadverix/shapes/port.svg", menuIcon: "assets/cadverix/shapes/port.svg", kind: "port", color: "#5b7d99", hole: true },
  { id: "box", name: "Box", src: "assets/sketchforge/shape-icons-gray/box.png", menuIcon: "assets/sketchforge/shape-icons-gray/box.png", kind: "box", color: "#d41721" },
  { id: "rounded-box", name: "Rounded Box", src: "assets/sketchforge/shape-icons-gray/rounded-box.svg", menuIcon: "assets/sketchforge/shape-icons-gray/rounded-box.svg", kind: "roundedBox", color: "#d94a32" },
  { id: "cylinder", name: "Cylinder", src: "assets/sketchforge/shape-icons-gray/cylinder.png", menuIcon: "assets/sketchforge/shape-icons-gray/cylinder.png", kind: "cylinder", color: "#d97813" },
  { id: "ellipse", name: "Ellipse", src: "assets/sketchforge/shape-icons-gray/ellipse.svg", menuIcon: "assets/sketchforge/shape-icons-gray/ellipse.svg", kind: "ellipse", color: "#e08a25" },
  { id: "slot", name: "Capsule", src: "assets/sketchforge/shape-icons-gray/slot.svg", menuIcon: "assets/sketchforge/shape-icons-gray/slot.svg", kind: "slot", color: "#26a69a" },
  { id: "sphere", name: "Sphere", src: "assets/sketchforge/shape-icons-gray/sphere.png", menuIcon: "assets/sketchforge/shape-icons-gray/sphere.png", kind: "sphere", color: "#0098c7" },
  { id: "cone", name: "Cone", src: "assets/sketchforge/shape-icons-gray/cone.png", menuIcon: "assets/sketchforge/shape-icons-gray/cone.png", kind: "cone", color: "#6e2786" },
  { id: "pyramid", name: "Pyramid", src: "assets/sketchforge/shape-icons-gray/pyramid.png", menuIcon: "assets/sketchforge/shape-icons-gray/pyramid.png", kind: "pyramid", color: "#f2cf10" },
  { id: "wedge", name: "Wedge", src: "assets/sketchforge/shape-icons-gray/wedge.png", menuIcon: "assets/sketchforge/shape-icons-gray/wedge.png", kind: "wedge", color: "#33983d" },
  { id: "star", name: "Star", src: "assets/sketchforge/shape-icons-gray/star.svg", menuIcon: "assets/sketchforge/shape-icons-gray/star.svg", kind: "star", color: "#f2cf10" },
  { id: "heart", name: "Heart", src: "assets/sketchforge/shape-icons-gray/heart.svg", menuIcon: "assets/sketchforge/shape-icons-gray/heart.svg", kind: "heart", color: "#e83e6f" },
  { id: "crescent", name: "Crescent", src: "assets/sketchforge/shape-icons-gray/crescent.svg", menuIcon: "assets/sketchforge/shape-icons-gray/crescent.svg", kind: "crescent", color: "#7c6bd0" },
  { id: "teardrop", name: "Teardrop", src: "assets/sketchforge/shape-icons-gray/teardrop.svg", menuIcon: "assets/sketchforge/shape-icons-gray/teardrop.svg", kind: "teardrop", color: "#4aa6c7", hole: true },
  { id: "counterbore", name: "Counterbore", src: "assets/sketchforge/shape-icons-gray/counterbore.svg", menuIcon: "assets/sketchforge/shape-icons-gray/counterbore.svg", kind: "counterbore", color: "#8a98a6", hole: true },
  { id: "countersink", name: "Countersink", src: "assets/sketchforge/shape-icons-gray/countersink.svg", menuIcon: "assets/sketchforge/shape-icons-gray/countersink.svg", kind: "countersink", color: "#8a98a6", hole: true },
  { id: "dovetail", name: "Dovetail", src: "assets/sketchforge/shape-icons-gray/dovetail.svg", menuIcon: "assets/sketchforge/shape-icons-gray/dovetail.svg", kind: "dovetail", color: "#7f8c4f" },
  { id: "text", name: "Text", src: "assets/sketchforge/shape-icons-gray/text.png", menuIcon: "assets/sketchforge/shape-icons-gray/text.png", kind: "text", color: "#cf101b" },
  { id: "round-roof", name: "Round Roof", src: "assets/sketchforge/shape-icons-gray/round-roof.png", menuIcon: "assets/sketchforge/shape-icons-gray/round-roof.png", kind: "roundRoof", color: "#67c4ce" },
  { id: "half-sphere", name: "Half Sphere", src: "assets/sketchforge/shape-icons-gray/half-sphere.png", menuIcon: "assets/sketchforge/shape-icons-gray/half-sphere.png", kind: "halfSphere", color: "#c9009a" },
  { id: "torus", name: "Torus", src: "assets/sketchforge/shape-icons-gray/torus.png", menuIcon: "assets/sketchforge/shape-icons-gray/torus.png", kind: "torus", color: "#0098c7" },
  { id: "tube", name: "Tube", src: "assets/sketchforge/shape-icons-gray/tube.png", menuIcon: "assets/sketchforge/shape-icons-gray/tube.png", kind: "tube", color: "#ce7013" },
  { id: "gear", name: "Gear", src: "assets/sketchforge/gear-types/spur.png", menuIcon: "assets/sketchforge/gear-types/spur.png", kind: "gear", color: "#6f7f8d" },
  { id: "screw", name: "Screw", src: "assets/sketchforge/shape-icons-gray/screw.svg", menuIcon: "assets/sketchforge/shape-icons-gray/screw.svg", kind: "screw", color: "#677786" },
  { id: "washer", name: "Washer", src: "assets/sketchforge/shape-icons-gray/washer.svg", menuIcon: "assets/sketchforge/shape-icons-gray/washer.svg", kind: "washer", color: "#81909d" },
  { id: "nut", name: "Nut", src: "assets/sketchforge/shape-icons-gray/nut.svg", menuIcon: "assets/sketchforge/shape-icons-gray/nut.svg", kind: "nut", color: "#596976" },
  { id: "spring", name: "Spring", src: "assets/sketchforge/shape-icons-gray/spring.svg", menuIcon: "assets/sketchforge/shape-icons-gray/spring.svg", kind: "spring", color: "#667784" },
  { id: "honeycomb", name: "Honeycomb", src: "assets/sketchforge/shape-icons-gray/honeycomb.svg", menuIcon: "assets/sketchforge/shape-icons-gray/honeycomb.svg", kind: "honeycomb", color: "#d4a017" },
  { id: "bent-tube", name: "Bent Tube", src: "assets/cadverix/shapes/bent-tube.svg", menuIcon: "assets/cadverix/shapes/bent-tube.svg", kind: "bentTube", color: "#3d91a8" },
];

const GENERATOR_KINDS: ReadonlySet<ShapeKind> = new Set(["skadis", "latch", "gear", "screw", "washer", "nut", "spring", "honeycomb", "bentTube", "screwBoss", "snapFit", "rib", "port", "pulley", "hirth", "knurl", "curvedCone", "paraboloid", "gridfinity", "hinge", "doubleCountersink", "finishingWasher", "flatSpring", "ruler", "loft", "vase", "tag", "qrCode"]);
export const toolbarBasicShapeAssets = toolbarShapeAssets.filter((asset) => !GENERATOR_KINDS.has(asset.kind));
export const toolbarGeneratorAssets = toolbarShapeAssets.filter((asset) => GENERATOR_KINDS.has(asset.kind));

export function shapeAssetDefaultDimensions(kind: ShapeKind) {
  if (kind === "skadis") return { width: 30, depth: 12.4, height: 30 };
  if (kind === "latch") return latchDimensions({});
  if (kind === "tag") return { width: 70, depth: 24, height: 3 };
  if (kind === "qrCode") return { width: 50, depth: 50, height: 3 };
  if (kind === "loft") return { width: 40, depth: 40, height: 30 };
  if (kind === "vase") return { width: 40, depth: 40, height: 60 };
  if (kind === "doubleCountersink") return { width: 6.6, depth: 6.6, height: 6 };
  if (kind === "finishingWasher") return { width: 13.4, depth: 13.4, height: 3.95 };
  if (kind === "flatSpring") return { width: 60, depth: 16, height: 3 };
  if (kind === "ruler") return { width: 50, depth: 16, height: 2 };
  if (kind === "gridfinity") return { width: 83.5, depth: 41.5, height: 25.4 };
  if (kind === "hinge") return { width: 40, depth: 40, height: 8 };
  if (kind === "curvedCone") return { width: 30, depth: 30, height: 30 };
  if (kind === "paraboloid") return { width: 22, depth: 22, height: 20 };
  if (kind === "pulley") return pulleyFootprint({});
  if (kind === "hirth") return { width: 40, depth: 40, height: 10 };
  if (kind === "knurl") return { width: 20, depth: 20, height: 15 };
  if (kind === "screwBoss") return { width: 8, depth: 8, height: 10 };
  if (kind === "snapFit") return { width: 8, depth: 9, height: 16 };
  if (kind === "rib") return { width: 40, depth: 1.6, height: 8 };
  if (kind === "port") return { width: 9.4, depth: 10, height: 3.7 };
  const m6 = METRIC_THREAD_PRESETS.find((preset) => preset.id === "m6")!;
  if (kind === "screw") return { width: m6.headAcrossFlats * 2 / Math.sqrt(3), depth: m6.headAcrossFlats, height: 24 };
  if (kind === "nut") return { width: m6.nutAcrossFlats * 2 / Math.sqrt(3), depth: m6.nutAcrossFlats, height: m6.nutHeight };
  if (kind === "washer") return { width: 12, depth: 12, height: 1.6 };
  if (kind === "roundedBox") return { width: 40, depth: 30, height: 20 };
  if (kind === "ellipse") return { width: 26, depth: 16, height: 20 };
  if (kind === "slot") return { width: 40, depth: 20, height: 20 };
  if (kind === "star" || kind === "heart" || kind === "crescent") return { width: 40, depth: 40, height: 10 };
  if (kind === "teardrop") return { width: 6, depth: 20, height: teardropHeightForTipAngle(6, 90) };
  if (kind === "counterbore") return { width: 6.4, depth: 6.4, height: 12 };
  if (kind === "countersink") return { width: 6.6, depth: 6.6, height: 8 };
  if (kind === "dovetail") return { width: 30, depth: 20, height: 10 };
  if (kind === "spring") return { width: 20, depth: 20, height: 30 };
  if (kind === "honeycomb") return { width: 60, depth: 60, height: 3 };
  if (kind === "bentTube") return { width: 55, depth: 30, height: 10 };
  const roundProfile = kind === "sphere" || kind === "torus" || kind === "ring" || kind === "halfSphere";
  const flatProfile = kind === "torus" || kind === "ring" || kind === "text" || kind === "gear";
  const size = kind === "gear" ? 30 : roundProfile ? 22 : 20;
  return {
    width: kind === "text" ? 86 : size,
    depth: kind === "text" ? 28 : size,
    height: kind === "gear" ? 6 : kind === "text" ? 10 : kind === "roundRoof" ? 10 : kind === "halfSphere" ? 11 : flatProfile ? 5 : 20,
  };
}

export function shapeAssetSpecialDefaults(kind: ShapeKind, dimensions = shapeAssetDefaultDimensions(kind)): ShapeCustomization {
  if (kind === "skadis") return { skadisClearance: 0.2, skadisFillet: 1 };
  if (kind === "latch") return { latchPart: "both", latchWidth: 12, latchGrip: 0.3 };
  if (kind === "tag") return { text: "NAME", tagIcon: "none" };
  if (kind === "qrCode") return { text: "https://example.com" };
  if (kind === "loft") return { loftBottom: "rectangle", loftTop: "round", loftTopWidth: 30, loftTopDepth: 30 };
  if (kind === "vase") return { vaseNeckRatio: 0.45, vaseWall: 1.2, vaseBase: 1.2 };
  if (kind === "doubleCountersink") return { sides: 96, screwHoleShaft: 3.4, screwHoleAngle: 90 };
  if (kind === "finishingWasher") return { screwHoleShaft: 4.5, screwHoleHeadDepth: 2.45, screwHoleAngle: 90 };
  if (kind === "flatSpring") return { springTurns: 4, springWire: 1.2 };
  if (kind === "gridfinity") return { gridfinityType: "bin", gridfinityLip: true, gridfinityMagnets: false, gridfinityWallThickness: 0.95 };
  if (kind === "hinge") return { hingeKnuckles: 5, hingePinDiameter: 3, hingeLeafThickness: 2, hingeClearance: 0.4 };
  if (kind === "curvedCone") return { curvedConeTop: 0.25, curvedConeBend: -0.8 };
  if (kind === "paraboloid") return { steps: 32 };
  if (kind === "pulley") return { teeth: 20, centerHoleSize: 5, pulleyBeltWidth: 7, pulleyFlange: 1, pulleyFlangeRise: 1.5, pulleyHubHeight: 6, pulleyHubDiameter: 12 };
  if (kind === "hirth") return { teeth: 24, toothSize: 2.6, centerHoleSize: 10 };
  if (kind === "knurl") return { knurlPattern: "straight", knurlCount: 30, knurlDepth: 0.6, knurlAngle: 30, knurlChamfer: 0.5 };
  if (kind === "screwBoss") return { screwBossFastener: "insert", screwBossSize: "M3" };
  if (kind === "snapFit") return { snapFitPart: "both", snapFitThickness: 1.6, snapFitUndercut: 1, snapFitClearance: 0.2, snapFitLeadAngle: 30, snapFitRetainAngle: 90, snapFitFoot: 1.6 };
  if (kind === "rib") return { ribStyle: "straight", ribTop: "flat" };
  if (kind === "port") return { cornerFillet: portPresetSize("USB-C").cornerFillet, portProfile: "rounded", portClearance: 0 };
  if (kind === "cylinder") return { sides: 96 };
  if (kind === "sphere") return { steps: 24 };
  if (kind === "halfSphere") return { steps: 32 };
  if (kind === "cone") return { topRadius: 0, baseRadius: dimensions.width / 2, sides: 96 };
  if (kind === "pyramid") return { sides: 4 };
  if (kind === "roundRoof") return { sides: 64 };
  if (kind === "ellipse" || kind === "slot" || kind === "teardrop") return { sides: 96 };
  if (kind === "roundedBox") return { cornerFillet: DEFAULT_ROUNDED_BOX_CORNER_FILLET, topBottomFillet: DEFAULT_ROUNDED_BOX_TOP_BOTTOM_FILLET, roundedBoxQuality: DEFAULT_ROUNDED_BOX_QUALITY };
  if (kind === "star") return { starPoints: DEFAULT_STAR_POINTS, starInnerSize: DEFAULT_STAR_INNER_SIZE, starOuterFillet: 0, starInnerFillet: 0, starQuality: DEFAULT_STAR_QUALITY };
  if (kind === "heart") return { heartTipFillet: DEFAULT_HEART_TIP_FILLET, heartQuality: DEFAULT_HEART_QUALITY };
  if (kind === "crescent") return { crescentThickness: dimensions.width * 0.35, crescentTipFillet: DEFAULT_CRESCENT_TIP_FILLET, crescentQuality: DEFAULT_CRESCENT_QUALITY };
  if (kind === "counterbore") return { sides: 96, screwHoleShaft: DEFAULT_SCREW_HOLE_SHAFT, screwHoleHeadDepth: DEFAULT_SCREW_HOLE_HEAD_DEPTH };
  if (kind === "countersink") return { sides: 96, screwHoleShaft: DEFAULT_SCREW_HOLE_SHAFT, screwHoleAngle: DEFAULT_SCREW_HOLE_ANGLE };
  if (kind === "dovetail") return { dovetailNeckWidth: dimensions.width * DEFAULT_DOVETAIL_NECK_RATIO, dovetailClearance: DEFAULT_DOVETAIL_CLEARANCE };
  if (kind === "spring") return { springTurns: DEFAULT_SPRING_TURNS, springWire: DEFAULT_SPRING_WIRE, springQuality: DEFAULT_SPRING_QUALITY };
  if (kind === "honeycomb") return { honeycombCellSize: DEFAULT_HONEYCOMB_CELL_SIZE, honeycombWallThickness: DEFAULT_HONEYCOMB_WALL_THICKNESS, honeycombFrameWidth: DEFAULT_HONEYCOMB_FRAME_WIDTH };
  if (kind === "bentTube") return { bentTubeSize: 10, bentTubeWall: 1.5, bentTubeQuality: 32, bentTubeSegments: DEFAULT_BENT_TUBE_SEGMENTS.map((segment) => ({ ...segment })) };
  if (kind === "tube" || kind === "ring") return { bevel: 4 };
  if (kind === "text") return { text: "TEXT", font: "Multilanguage", bevel: 0, segments: 0 };
  if (kind === "gear") {
    const teeth = DEFAULT_GEAR_TEETH;
    const toothSize = normalizeGearToothSize(DEFAULT_GEAR_TOOTH_SIZE, dimensions.width, dimensions.depth);
    return {
      teeth,
      toothSize,
      toothWidth: normalizeGearToothWidth(undefined, dimensions.width, dimensions.depth, teeth),
      centerHoleSize: normalizeGearCenterHoleSize(DEFAULT_GEAR_CENTER_HOLE_SIZE, dimensions.width, dimensions.depth, toothSize),
      gearType: DEFAULT_GEAR_TYPE,
      helixAngle: DEFAULT_GEAR_HELIX_ANGLE,
      helixQuality: DEFAULT_GEAR_HELIX_QUALITY,
    };
  }
  const m6 = METRIC_THREAD_PRESETS.find((preset) => preset.id === "m6")!;
  if (kind === "screw") return {
    threadMode: "external", threadFamily: "metric", threadPreset: m6.id, threadPitch: m6.pitch,
    threadDepth: normalizeThreadDepth(undefined, m6.diameter, m6.pitch), threadHandedness: DEFAULT_THREAD_HANDEDNESS,
    threadQuality: DEFAULT_THREAD_QUALITY, shaftDiameter: m6.diameter, headHeight: m6.headHeight,
  };
  if (kind === "nut") return {
    threadMode: "internal", threadFamily: "metric", threadPreset: m6.id, threadPitch: m6.pitch,
    threadDepth: normalizeThreadDepth(undefined, m6.diameter, m6.pitch), threadHandedness: DEFAULT_THREAD_HANDEDNESS,
    threadQuality: DEFAULT_THREAD_QUALITY, boreDiameter: m6.diameter,
  };
  if (kind === "washer") return { boreDiameter: 6.6, threadQuality: DEFAULT_THREAD_QUALITY };
  return {};
}

export function sceneShape(shape: Partial<WorkplaneShape> & Pick<WorkplaneShape, "name" | "kind" | "color">): WorkplaneShape {
  const width = shape.width ?? shape.size ?? 20;
  const depth = shape.depth ?? shape.size ?? 20;
  const height = shape.height ?? 20;
  return canonicalizeShape({
    ...enclosureShapeFields(shape),
    ...mechanicalShapeFields(shape),
    ...practicalShapeFields(shape),
    id: shape.id ?? createLocalId("shape"),
    name: shape.name,
    kind: shape.kind,
    color: shape.color,
    hole: shape.hole,
    x: shape.x ?? 0,
    z: shape.z ?? 0,
    elevation: shape.elevation ?? 0,
    size: shape.size ?? Math.max(width, depth),
    width,
    depth,
    height,
    rotation: shape.rotation ?? 0,
    rotationX: shape.rotationX ?? 0,
    rotationZ: shape.rotationZ ?? 0,
    radius: shape.radius,
    steps: shape.steps,
    sides: shape.sides,
    bevel: shape.bevel,
    segments: shape.segments,
    topRadius: shape.topRadius,
    baseRadius: shape.baseRadius,
    taperTopWidth: shape.taperTopWidth,
    taperTopDepth: shape.taperTopDepth,
    taperBottomWidth: shape.taperBottomWidth,
    taperBottomDepth: shape.taperBottomDepth,
    taperTopScale: shape.taperTopScale,
    taperBottomScale: shape.taperBottomScale,
    teeth: shape.teeth,
    toothSize: shape.toothSize,
    toothWidth: shape.toothWidth,
    centerHoleSize: shape.centerHoleSize,
    gearType: shape.gearType,
    helixAngle: shape.helixAngle,
    helixQuality: shape.helixQuality,
    threadMode: shape.threadMode,
    threadFamily: shape.threadFamily,
    threadPreset: shape.threadPreset,
    threadPitch: shape.threadPitch,
    threadDepth: shape.threadDepth,
    threadHandedness: shape.threadHandedness,
    threadQuality: shape.threadQuality,
    boreDiameter: shape.boreDiameter,
    shaftDiameter: shape.shaftDiameter,
    headHeight: shape.headHeight,
    cornerFillet: shape.cornerFillet,
    topBottomFillet: shape.topBottomFillet,
    roundedBoxQuality: shape.roundedBoxQuality,
    starPoints: shape.starPoints,
    starInnerSize: shape.starInnerSize,
    starOuterFillet: shape.starOuterFillet,
    starInnerFillet: shape.starInnerFillet,
    starQuality: shape.starQuality,
    heartTipFillet: shape.heartTipFillet,
    heartQuality: shape.heartQuality,
    crescentThickness: shape.crescentThickness,
    crescentTipFillet: shape.crescentTipFillet,
    crescentQuality: shape.crescentQuality,
    screwHoleShaft: shape.screwHoleShaft,
    screwHoleHeadDepth: shape.screwHoleHeadDepth,
    screwHoleAngle: shape.screwHoleAngle,
    dovetailNeckWidth: shape.dovetailNeckWidth,
    dovetailClearance: shape.dovetailClearance,
    springTurns: shape.springTurns,
    springWire: shape.springWire,
    springQuality: shape.springQuality,
    honeycombCellSize: shape.honeycombCellSize,
    honeycombWallThickness: shape.honeycombWallThickness,
    honeycombFrameWidth: shape.honeycombFrameWidth,
    bentTubeSize: shape.bentTubeSize,
    bentTubeWall: shape.bentTubeWall,
    bentTubeQuality: shape.bentTubeQuality,
    bentTubeSegments: shape.bentTubeSegments?.map((segment) => ({ ...segment })),
    text: shape.text,
    font: shape.font,
    importedMesh: shape.importedMesh,
    imagePlate: shape.imagePlate,
    sketchProfile: shape.sketchProfile,
    sketchOperation: shape.sketchOperation,
    sketchRevolve: shape.sketchRevolve,
    groupedShapes: shape.groupedShapes,
    groupedBaseWidth: shape.groupedBaseWidth,
    groupedBaseDepth: shape.groupedBaseDepth,
    groupedBaseHeight: shape.groupedBaseHeight,
    groupOperation: shape.groupOperation,
    locked: shape.locked ?? false,
    hidden: shape.hidden ?? false,
  });
}

export function makeShapeFromAsset(
  asset: ShapeAsset,
  point?: { x: number; z: number; elevation?: number },
  customization: ShapeCustomization = {},
): WorkplaneShape {
  const defaults = shapeAssetDefaultDimensions(asset.kind);
  const width = customization.width ?? defaults.width;
  const depth = customization.depth ?? defaults.depth;
  const height = customization.height ?? defaults.height;
  const size = Math.max(width, depth);
  const gearTeeth = asset.kind === "gear" ? normalizeGearTeeth(customization.teeth ?? DEFAULT_GEAR_TEETH) : asset.kind === "pulley" ? normalizePulleyTeeth(customization.teeth) : asset.kind === "hirth" ? Math.round(Math.min(90, Math.max(6, customization.teeth ?? 24))) : undefined;
  const gearToothSize = asset.kind === "gear" ? normalizeGearToothSize(customization.toothSize ?? DEFAULT_GEAR_TOOTH_SIZE, width, depth) : undefined;
  const special = shapeAssetSpecialDefaults(asset.kind, { width, depth, height });
  const spring = asset.kind === "spring" ? springSettings({
    springTurns: customization.springTurns ?? special.springTurns,
    springWire: customization.springWire ?? special.springWire,
    springQuality: customization.springQuality ?? special.springQuality,
  }, Math.max(width, depth), height) : undefined;

  const created: WorkplaneShape = {
    id: createLocalId(asset.id),
    ...enclosureShapeFields({ ...special, ...customization }),
    ...mechanicalShapeFields({ ...special, ...customization }),
    ...practicalShapeFields({ ...special, ...customization }),
    name: asset.name,
    kind: asset.kind,
    color: asset.color,
    hole: asset.hole,
    x: point?.x ?? 0,
    z: point?.z ?? 0,
    elevation: point?.elevation ?? 0,
    size,
    width,
    depth,
    height,
    rotation: 0,
    rotationX: 0,
    rotationZ: 0,
    radius: asset.kind === "box" ? 0 : undefined,
    text: ["text", "tag", "qrCode"].includes(asset.kind) ? customization.text ?? special.text ?? "TEXT" : undefined,
    font: asset.kind === "text" ? customization.font ?? "Multilanguage" : undefined,
    steps: asset.kind === "box" ? 10 : asset.kind === "sphere" ? customization.steps ?? 24 : asset.kind === "halfSphere" || asset.kind === "paraboloid" ? customization.steps ?? 32 : undefined,
    sides: ["cylinder", "cone", "curvedCone", "ellipse", "slot", "teardrop", "counterbore", "countersink", "doubleCountersink"].includes(asset.kind) ? customization.sides ?? special.sides ?? 96 : asset.kind === "roundRoof" ? customization.sides ?? 64 : asset.kind === "pyramid" ? customization.sides ?? 4 : undefined,
    bevel: asset.kind === "cylinder" ? 0 : asset.kind === "tube" || asset.kind === "ring" ? customization.bevel ?? 4 : asset.kind === "text" ? customization.bevel : undefined,
    segments: asset.kind === "cylinder" ? 1 : asset.kind === "text" ? customization.segments : undefined,
    topRadius: asset.kind === "cone" ? customization.topRadius ?? 0 : undefined,
    baseRadius: asset.kind === "cone" ? customization.baseRadius ?? width / 2 : undefined,
    teeth: gearTeeth,
    toothSize: asset.kind === "hirth" ? customization.toothSize ?? special.toothSize : gearToothSize,
    toothWidth: asset.kind === "gear" && customization.toothWidth !== undefined
      ? normalizeGearToothWidth(customization.toothWidth, width, depth, gearTeeth)
      : undefined,
    centerHoleSize: asset.kind === "gear" ? normalizeGearCenterHoleSize(customization.centerHoleSize ?? DEFAULT_GEAR_CENTER_HOLE_SIZE, width, depth, gearToothSize) : ["pulley", "hirth"].includes(asset.kind) ? customization.centerHoleSize ?? special.centerHoleSize : undefined,
    gearType: asset.kind === "gear" ? normalizeGearType(customization.gearType ?? DEFAULT_GEAR_TYPE) : undefined,
    helixAngle: asset.kind === "gear" ? normalizeGearHelixAngle(customization.helixAngle ?? DEFAULT_GEAR_HELIX_ANGLE) : undefined,
    helixQuality: asset.kind === "gear" ? normalizeGearHelixQuality(customization.helixQuality ?? DEFAULT_GEAR_HELIX_QUALITY) : undefined,
    threadMode: customization.threadMode ?? special.threadMode ?? (asset.kind === "cylinder" ? "none" : undefined),
    threadFamily: customization.threadFamily ?? special.threadFamily,
    threadPreset: customization.threadPreset ?? special.threadPreset,
    threadPitch: customization.threadPitch ?? special.threadPitch,
    threadDepth: customization.threadDepth ?? special.threadDepth,
    threadHandedness: customization.threadHandedness ?? special.threadHandedness,
    threadQuality: customization.threadQuality ?? special.threadQuality,
    boreDiameter: customization.boreDiameter ?? special.boreDiameter,
    shaftDiameter: customization.shaftDiameter ?? special.shaftDiameter,
    headHeight: customization.headHeight ?? special.headHeight,
    cornerFillet: customization.cornerFillet ?? special.cornerFillet,
    topBottomFillet: customization.topBottomFillet ?? special.topBottomFillet,
    roundedBoxQuality: customization.roundedBoxQuality ?? special.roundedBoxQuality,
    starPoints: customization.starPoints ?? special.starPoints,
    starInnerSize: customization.starInnerSize ?? special.starInnerSize,
    starOuterFillet: customization.starOuterFillet ?? special.starOuterFillet,
    starInnerFillet: customization.starInnerFillet ?? special.starInnerFillet,
    starQuality: customization.starQuality ?? special.starQuality,
    heartTipFillet: customization.heartTipFillet ?? special.heartTipFillet,
    heartQuality: customization.heartQuality ?? special.heartQuality,
    crescentThickness: customization.crescentThickness ?? special.crescentThickness,
    crescentTipFillet: customization.crescentTipFillet ?? special.crescentTipFillet,
    crescentQuality: customization.crescentQuality ?? special.crescentQuality,
    screwHoleShaft: customization.screwHoleShaft ?? special.screwHoleShaft,
    screwHoleHeadDepth: customization.screwHoleHeadDepth ?? special.screwHoleHeadDepth,
    screwHoleAngle: customization.screwHoleAngle ?? special.screwHoleAngle,
    dovetailNeckWidth: customization.dovetailNeckWidth ?? special.dovetailNeckWidth,
    dovetailClearance: customization.dovetailClearance ?? special.dovetailClearance,
    springTurns: asset.kind === "flatSpring" ? customization.springTurns ?? special.springTurns : spring?.turns,
    springWire: asset.kind === "flatSpring" ? customization.springWire ?? special.springWire : spring?.wire,
    springQuality: spring?.quality,
    honeycombCellSize: asset.kind === "honeycomb" ? normalizeHoneycombCellSize(customization.honeycombCellSize ?? special.honeycombCellSize) : undefined,
    honeycombWallThickness: asset.kind === "honeycomb" ? normalizeHoneycombWallThickness(customization.honeycombWallThickness ?? special.honeycombWallThickness) : undefined,
    honeycombFrameWidth: asset.kind === "honeycomb" ? Math.min(normalizeHoneycombFrameWidth(customization.honeycombFrameWidth ?? special.honeycombFrameWidth), Math.max(0, Math.min(width, depth) / 2 - 0.5)) : undefined,
    bentTubeSize: customization.bentTubeSize ?? special.bentTubeSize,
    bentTubeWall: customization.bentTubeWall ?? special.bentTubeWall,
    bentTubeQuality: customization.bentTubeQuality ?? special.bentTubeQuality,
    bentTubeSegments: (customization.bentTubeSegments ?? special.bentTubeSegments)?.map((segment) => ({ ...segment })),
    locked: false,
    hidden: false,
  };
  if (asset.kind === "pulley") Object.assign(created, pulleySizedPatch({ ...created, ...pulleyFootprint(created) }, {
    width: customization.teeth === undefined ? customization.width ?? customization.depth : undefined,
    height: customization.pulleyBeltWidth === undefined ? customization.height : undefined,
  }));
  return canonicalizeShape(created);
}

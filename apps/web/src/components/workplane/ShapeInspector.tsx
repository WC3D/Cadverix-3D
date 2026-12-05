"use client";

import { ChevronDown, ChevronUp, LockKeyhole, LockKeyholeOpen, Split } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type Dispatch, type SetStateAction } from "react";
import { ToolbarHideSelectedIcon } from "@/components/icons";
import {
  DEFAULT_GEAR_HELIX_ANGLE,
  DEFAULT_GEAR_HELIX_QUALITY,
  DEFAULT_GEAR_TEETH,
  DEFAULT_GEAR_TOOTH_SIZE,
  MAX_GEAR_HELIX_ANGLE,
  MAX_GEAR_HELIX_QUALITY,
  MIN_GEAR_HELIX_ANGLE,
  MIN_GEAR_HELIX_QUALITY,
  gearCenterHoleLimits,
  normalizeGearHelixAngle,
  normalizeGearHelixQuality,
  normalizeGearCenterHoleSize,
  normalizeGearToothSize,
  normalizeGearToothWidth,
  normalizeGearType,
  gearToothPitch,
} from "@/lib/gearGeometry";
import {
  DEFAULT_THREAD_QUALITY,
  MAX_THREAD_QUALITY,
  MIN_THREAD_QUALITY,
  THREAD_PRESETS,
  normalizeBoreDiameter,
  normalizeThreadDepth,
  normalizeThreadPitch,
  normalizeThreadQuality,
} from "@/lib/fastenerGeometry";
import { displayStepFromMillimeters, displayToMillimeters, formatFractionalInches, formatMeasurementNumber, lengthDisplayUnit, millimetersToDisplay, parseMeasurementInput } from "@/lib/measurementUnits";
import { snapGridOptionsForUnits } from "@/lib/workplaneSettings";
import { resizedShapeSize, shapeDepth, shapeHasTaper, shapeOverallFootprintDimensions, shapeTaperDimensions, shapeWidth } from "@/lib/workplaneShapes";
import { normalizeSketchRevolveSettings } from "@/lib/sketchRevolve";
import { isSketchExtrusion } from "@/lib/sketchExtrusion";
import { MAX_HIGH_RESOLUTION_SIDES } from "@/lib/workplaneSettings";
import { normalizeBentTubeSegments } from "@/lib/bentTubeGeometry";
import { normalizeHoneycombCellSize, normalizeHoneycombFrameWidth, normalizeHoneycombWallThickness } from "@/lib/honeycombGeometry";
import { normalizeSpringQuality, normalizeSpringTurns, normalizeSpringWire, springTurnLimits, springWireLimits } from "@/lib/springGeometry";
import { SCREW_BOSS_SIZES, screwBossPlan, snapFitPlan } from "@/lib/enclosureGeometry";
import { gridfinitySettings, hingeSettings } from "@/lib/practicalShapeSettings";
import { latchDimensions, latchSettings, skadisSettings } from "@/lib/mountingGenerators";
import { flatSpringSettings } from "@/lib/flatSpringGeometry";
import { finishingWasherMeasures } from "@/lib/finishingWasherGeometry";
import { printedLabelTextError, qrMatrix } from "@/lib/printedLabelPlans";
import { PORT_PRESETS, portPresetFor, portPresetSize } from "@/lib/portGeometry";
import { ENCLOSURE_ENUM_VALUES } from "@/lib/enclosureShapeFields";
import { pulleyMeasures } from "@/lib/pulleySettings";
import { hirthSettings, knurlSettings } from "@/lib/mechanicalGeometry";
import type { GearType, GridSize, MeasurementAccuracy, WorkplaneShape, WorkplaneWorkspaceSettings } from "@/types/sketchforge";

const MIN_SHAPE_SIZE = 0.01;
const SOLID_COLORS = [
  "#d41721",
  "#ff4b4b",
  "#ff7a1a",
  "#d97813",
  "#f6a21a",
  "#f2cf10",
  "#f7e65a",
  "#a8d642",
  "#33983d",
  "#1fb66d",
  "#18b99a",
  "#0098c7",
  "#49c7ef",
  "#3b82f6",
  "#294c93",
  "#5b5ce2",
  "#6e2786",
  "#9b3bd2",
  "#c9009a",
  "#f062b6",
  "#8a5a2b",
  "#b98254",
  "#f2caa0",
  "#ffffff",
  "#cfd8df",
  "#8a98a6",
  "#4b5563",
  "#111111",
];
const TEXT_FONT_OPTIONS = ["Multilanguage", "Sans", "Serif", "Script", "Monospace", "Rounded", "Stencil"];
const GEAR_TYPE_OPTIONS: Array<{ value: GearType; label: string }> = [
  { value: "spur", label: "Spur gear" },
  { value: "helical", label: "Helical gear" },
  { value: "bevel", label: "Bevel gear" },
];

type RangePropertyConfig = {
  type?: "range";
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
};

type TextPropertyConfig = {
  type: "text";
  label: string;
  value: string;
  onChange: (value: string) => void;
  maxLength?: number;
  validate?: (value: string) => string;
};

type SelectPropertyConfig = {
  type: "select";
  label: string;
  value: string;
  options: string[];
  onChange: (value: string) => void;
};

type ShapePropertyConfig = RangePropertyConfig | TextPropertyConfig | SelectPropertyConfig;
export type ShapeInspectorUpdateOptions = { resizeAxis?: "width" | "depth" | "height" };
type ShapeInspectorUpdate = (patch: Partial<WorkplaneShape>, options?: ShapeInspectorUpdateOptions) => void;

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function formatPropertyNumber(value: number, accuracy: MeasurementAccuracy, step: number) {
  if (step >= 1) return String(Math.round(value));
  return formatMeasurementNumber(value, accuracy, step);
}

function propertyUsesLengthUnit(label: string) {
  if (label === "Extrusion distance") return true;
  if (["Depth", "Pocket Diameter", "Pocket Depth", "Arm Thickness", "Undercut", "Foot Thickness", "Corner Radius", "Extra Clearance", "Belt Width", "Flange Thickness", "Flange Rise", "Hub Height", "Hub Diameter", "Tooth Height", "Groove Depth", "End Chamfer"].includes(label)) return true;
  return ["Radius", "Length", "Width", "Height", "Bevel", "Top Radius", "Base Radius", "Thickness", "Tooth Size", "Tooth Width", "Center Hole", "Top Length", "Top Width", "Bottom Length", "Bottom Width", "Bore Diameter", "Shaft Diameter", "Head Height", "Head Across Flats", "Across Flats", "Thread Pitch", "Thread Depth", "Corner Fillet", "Top/Bottom Fillet", "Inner Size", "Outer Fillet", "Inner Fillet", "Tip Fillet", "Head Depth", "Neck Width", "Clearance", "Wire Diameter", "Cell Size", "Wall Thickness", "Frame Width", "Tube Diameter"].includes(label)
    || /^Segment \d+ (Length|Radius)$/.test(label);
}

function getShapePropertiesWithAppLimits(shape: WorkplaneShape, onUpdate: ShapeInspectorUpdate, textWidthMax = 260): ShapePropertyConfig[] {
  const baseWidth = shapeWidth(shape);
  const baseDepth = shapeDepth(shape);
  const footprint = shapeOverallFootprintDimensions(shape);
  const width = footprint.width;
  const depth = footprint.depth;
  const taper = shapeTaperDimensions(shape);
  const widthPatch = (value: number): Partial<WorkplaneShape> => {
    if (!shapeHasTaper(shape)) {
      return { width: value, size: resizedShapeSize(value, baseDepth) };
    }
    const scale = value / Math.max(MIN_SHAPE_SIZE, width);
    const nextBaseWidth = Math.max(MIN_SHAPE_SIZE, baseWidth * scale);
    return {
      width: nextBaseWidth,
      size: resizedShapeSize(nextBaseWidth, baseDepth),
      taperTopWidth: Math.max(MIN_SHAPE_SIZE, taper.topWidth * scale),
      taperBottomWidth: Math.max(MIN_SHAPE_SIZE, taper.bottomWidth * scale),
    };
  };
  const depthPatch = (value: number): Partial<WorkplaneShape> => {
    if (!shapeHasTaper(shape)) {
      return { depth: value, size: resizedShapeSize(baseWidth, value) };
    }
    const scale = value / Math.max(MIN_SHAPE_SIZE, depth);
    const nextBaseDepth = Math.max(MIN_SHAPE_SIZE, baseDepth * scale);
    return {
      depth: nextBaseDepth,
      size: resizedShapeSize(baseWidth, nextBaseDepth),
      taperTopDepth: Math.max(MIN_SHAPE_SIZE, taper.topDepth * scale),
      taperBottomDepth: Math.max(MIN_SHAPE_SIZE, taper.bottomDepth * scale),
    };
  };
  const setWidth = (value: number) => onUpdate(widthPatch(value), { resizeAxis: "width" });
  const setDepth = (value: number) => onUpdate(depthPatch(value), { resizeAxis: "depth" });
  const setConeWidth = (value: number) => {
    const patch = widthPatch(value);
    patch.baseRadius = Math.max(MIN_SHAPE_SIZE, (patch.width ?? baseWidth) / 2);
    onUpdate(patch, { resizeAxis: "width" });
  };
  const setBaseRadius = (value: number) => {
    const diameter = value * 2;
    onUpdate({ baseRadius: value, width: diameter, size: resizedShapeSize(diameter, baseDepth) }, { resizeAxis: "width" });
  };
  const setHeight = (height: number) => onUpdate({ height }, { resizeAxis: "height" });
  const enclosureDimensions: ShapePropertyConfig[] = [
    { label: "Width", value: width, min: MIN_SHAPE_SIZE, max: 160, onChange: setWidth },
    { label: "Length", value: depth, min: MIN_SHAPE_SIZE, max: 160, onChange: setDepth },
    { label: "Height", value: shape.height, min: MIN_SHAPE_SIZE, max: 160, onChange: setHeight },
  ];
  if (shape.kind === "skadis") {
    const m = skadisSettings(shape);
    return [
      { label: "Slot Clearance", value: m.gap, min: 0, max: 1, step: 0.05, onChange: (skadisClearance) => {
        const next = skadisSettings({ ...shape, skadisClearance, depth: m.plate + 8 + 2 * skadisClearance });
        onUpdate({ skadisClearance, skadisFillet: next.fillet, depth: next.depth });
      } },
      { label: "Inner Rounding", value: m.fillet, min: 0, max: m.maxFillet, step: 0.1, onChange: (skadisFillet) => onUpdate({ skadisFillet }) },
      { label: "Plate Thickness", value: m.plate, min: 1, max: 30, step: 0.1, onChange: (plate) => onUpdate({ depth: plate + 8 + 2 * m.gap }) },
      { label: "Width", value: m.width, min: 5, max: 200, onChange: setWidth },
      { label: "Height", value: m.height, min: 13, max: 200, onChange: setHeight },
    ];
  }
  if (shape.kind === "latch") {
    const m = latchSettings(shape);
    const update = (patch: Partial<WorkplaneShape>) => onUpdate({ ...patch, ...latchDimensions({ ...shape, ...patch }) });
    return [
      { type: "select", label: "Latch Part", value: m.part, options: ["both", "pins", "clip"], onChange: (latchPart) => update({ latchPart: latchPart as WorkplaneShape["latchPart"] }) },
      { label: "Clip Width", value: m.clipWidth, min: 6, max: 30, step: 0.1, onChange: (latchWidth) => update({ latchWidth }) },
      { label: "Grip", value: m.grip, min: 0.05, max: 1, step: 0.05, onChange: (latchGrip) => update({ latchGrip }) },
      { label: "Pin Spacing", value: m.spacing, min: m.minSpacing, max: 80, step: 0.1, onChange: (latchSpacing) => update({ latchSpacing }) },
      ...enclosureDimensions.map((p) => ({ ...p, min: 0.1, max: 500 })),
    ];
  }
  if (shape.kind === "tag" || shape.kind === "qrCode") return [
    { type: "text", label: shape.kind === "tag" ? "Tag Text" : "QR Text", value: shape.text ?? (shape.kind === "tag" ? "NAME" : "https://example.com"), maxLength: shape.kind === "tag" ? 48 : 120, validate: (value) => printedLabelTextError(shape.kind, value), onChange: (text) => onUpdate({ text }) },
    ...(shape.kind === "tag" ? [{ type: "select" as const, label: "Tag Icon", value: shape.tagIcon ?? "none", options: ["none", "star", "heart"], onChange: (value: string) => onUpdate({ tagIcon: value as WorkplaneShape["tagIcon"] }) }] : []),
    ...enclosureDimensions.filter((property) => shape.kind !== "qrCode" || property.label !== "Length").map((property) => ({ ...property, min: property.label === "Height" ? 1 : shape.kind === "qrCode" ? 10 : property.label === "Width" ? 25 : 12, max: property.label === "Height" ? 20 : 200 })),
  ];
  if (shape.kind === "loft") return [
    { type: "select", label: "Bottom Outline", value: shape.loftBottom ?? "rectangle", options: ["rectangle", "round"], onChange: (value) => onUpdate({ loftBottom: value as WorkplaneShape["loftBottom"] }) },
    { type: "select", label: "Top Outline", value: shape.loftTop ?? "round", options: ["rectangle", "round"], onChange: (value) => onUpdate({ loftTop: value as WorkplaneShape["loftTop"] }) },
    { label: "Top Width", value: Math.min(width, shape.loftTopWidth ?? 30), min: 1, max: width, step: 0.1, onChange: (loftTopWidth) => onUpdate({ loftTopWidth }) },
    { label: "Top Length", value: Math.min(depth, shape.loftTopDepth ?? 30), min: 1, max: depth, step: 0.1, onChange: (loftTopDepth) => onUpdate({ loftTopDepth }) },
    ...enclosureDimensions.map((property) => ({ ...property, min: property.label === "Height" ? 1 : 4, max: 500 })),
  ];
  if (shape.kind === "vase") return [
    { label: "Neck Diameter %", value: (shape.vaseNeckRatio ?? 0.45) * 100, min: 20, max: 100, step: 1, onChange: (value) => onUpdate({ vaseNeckRatio: value / 100 }) },
    { label: "Vase Wall", value: Math.min(shape.vaseWall ?? 1.2, width / 2 * (shape.vaseNeckRatio ?? 0.45) * 0.45), min: 0.2, max: Math.min(20, width / 2 * (shape.vaseNeckRatio ?? 0.45) * 0.45), step: 0.1, onChange: (vaseWall) => onUpdate({ vaseWall }) },
    { label: "Vase Floor", value: Math.min(shape.vaseBase ?? 1.2, shape.height / 4), min: 0.2, max: Math.min(20, shape.height / 4), step: 0.1, onChange: (vaseBase) => onUpdate({ vaseBase }) },
    ...enclosureDimensions.map((property) => ({ ...property, min: property.label === "Height" ? 1 : 4, max: 500 })),
  ];
  if (shape.kind === "finishingWasher") {
    const m = finishingWasherMeasures(shape);
    return [
      { label: "Bore Diameter", value: m.shaft * 2, min: 0.1, max: width - 0.4, step: 0.1, onChange: (screwHoleShaft) => onUpdate({ screwHoleShaft }) },
      { label: "Seat Depth", value: m.seatDepth, min: 0, max: shape.height - 0.2, step: 0.05, onChange: (screwHoleHeadDepth) => onUpdate({ screwHoleHeadDepth }) },
      { label: "Seat Angle", value: shape.screwHoleAngle ?? 90, min: 30, max: 150, step: 1, onChange: (screwHoleAngle) => onUpdate({ screwHoleAngle }) },
      ...enclosureDimensions,
    ];
  }
  if (shape.kind === "flatSpring") {
    const m = flatSpringSettings(shape);
    return [
      { label: "Turns", value: m.turns, min: 1, max: m.maxTurns, step: 1, onChange: (springTurns) => onUpdate({ springTurns: Math.round(springTurns) }) },
      { label: "Band Width", value: m.wire, min: 0.4, max: Math.min(m.spacing * 0.45, depth / 4), step: 0.1, onChange: (springWire) => onUpdate({ springWire }) },
      ...enclosureDimensions.map((property) => ({ ...property, min: property.label === "Width" ? 4 : property.label === "Length" ? 2 : 0.2, max: property.label === "Width" ? 500 : property.label === "Length" ? 200 : 50 })),
    ];
  }
  if (shape.kind === "ruler") return [
    { label: "Scale Length", value: width, min: 10, max: 200, step: 1, onChange: setWidth },
    { label: "Ruler Width", value: depth, min: 12, max: 50, step: 1, onChange: setDepth },
    { label: "Thickness", value: shape.height, min: 1, max: 10, step: 0.1, onChange: setHeight },
  ];
  if (shape.kind === "gridfinity") {
    const m = gridfinitySettings(shape), margin = m.plate ? 0 : 0.5;
    return [
      { type: "select", label: "Gridfinity Type", value: m.plate ? "baseplate" : "bin", options: ["bin", "baseplate"], onChange: (value) => onUpdate({ gridfinityType: value as "bin" | "baseplate", height: value === "baseplate" ? 5 : 25.4 }) },
      { label: "Grid Columns", value: m.x, min: 1, max: 4, step: 1, onChange: (x) => onUpdate({ width: Math.round(x) * 42 - margin }) },
      { label: "Grid Rows", value: m.z, min: 1, max: 4, step: 1, onChange: (z) => onUpdate({ depth: Math.round(z) * 42 - margin }) },
      ...(m.plate ? [] : [
        { label: "Height Units", value: m.y, min: 2, max: 20, step: 1, onChange: (y: number) => onUpdate({ height: Math.round(y) * 7 + (m.lip ? 4.4 : 0) }) },
        { label: "Compartments Across", value: m.compartmentsX, min: 1, max: 4, step: 1, onChange: (gridfinityCompartmentsX: number) => onUpdate({ gridfinityCompartmentsX: Math.round(gridfinityCompartmentsX) }) },
        { label: "Compartments Deep", value: m.compartmentsZ, min: 1, max: 4, step: 1, onChange: (gridfinityCompartmentsZ: number) => onUpdate({ gridfinityCompartmentsZ: Math.round(gridfinityCompartmentsZ) }) },
        { label: "Wall Thickness", value: m.wall, min: 0.8, max: 1.75, step: 0.05, onChange: (gridfinityWallThickness: number) => onUpdate({ gridfinityWallThickness }) },
        { type: "select" as const, label: "Stacking Lip", value: m.lip ? "On" : "Off", options: ["On", "Off"], onChange: (value: string) => onUpdate({ gridfinityLip: value === "On", height: m.y * 7 + (value === "On" ? 4.4 : 0) }) },
        { type: "select" as const, label: "Magnet Pockets", value: m.magnets ? "On" : "Off", options: ["On", "Off"], onChange: (value: string) => onUpdate({ gridfinityMagnets: value === "On" }) },
      ]),
    ];
  }
  if (shape.kind === "hinge") {
    const m = hingeSettings(shape);
    return [
      { label: "Knuckles", value: m.knuckles, min: 3, max: 15, step: 2, onChange: (hingeKnuckles) => onUpdate({ hingeKnuckles: Math.round(hingeKnuckles) }) },
      { label: "Mounting Holes", value: m.holes, min: 0, max: 4, step: 1, onChange: (hingeScrewHoles) => onUpdate({ hingeScrewHoles: Math.round(hingeScrewHoles) }) },
      ...(m.holes ? [{ label: "Mounting Diameter", value: m.screw, min: 0.8, max: Math.min(8, m.depth / 2 - m.reach - 1, m.width / (m.holes + 1) - 1), step: 0.1, onChange: (hingeScrewDiameter: number) => onUpdate({ hingeScrewDiameter }) }] : []),
      { label: "Pin Diameter", value: m.pin, min: 0.4, max: 2 * (m.radius - m.clearance - 0.4), step: 0.1, onChange: (hingePinDiameter) => onUpdate({ hingePinDiameter }) },
      { label: "Leaf Thickness", value: m.leaf, min: 0.1, max: m.radius - m.pin / 2 - m.clearance, step: 0.1, onChange: (hingeLeafThickness) => onUpdate({ hingeLeafThickness }) },
      { label: "Hinge Clearance", value: m.clearance, min: 0.1, max: 1, step: 0.05, onChange: (hingeClearance) => onUpdate({ hingeClearance }) },
      ...enclosureDimensions.map((property) => ({ ...property, min: property.label === "Height" ? 4 : property.label === "Width" ? 8 : 2 * (m.reach + 0.5), max: property.label === "Height" ? 30 : 200 })),
    ];
  }
  if (shape.kind === "curvedCone") return [
    { label: "Top Diameter %", value: (shape.curvedConeTop ?? 0.25) * 100, min: 0, max: 100, step: 1, onChange: (value) => onUpdate({ curvedConeTop: value / 100 }) },
    { label: "Side Bend", value: (shape.curvedConeBend ?? -0.8) * 100, min: -100, max: 100, step: 1, onChange: (value) => onUpdate({ curvedConeBend: value / 100 }) },
    { label: "Sides", value: shape.sides ?? 96, min: 8, max: MAX_HIGH_RESOLUTION_SIDES, step: 1, onChange: (sides) => onUpdate({ sides: Math.round(sides) }) }, ...enclosureDimensions,
  ];
  if (shape.kind === "pulley") {
    const m = pulleyMeasures(shape);
    return [
      { label: "Teeth", value: m.teeth, min: 10, max: 200, step: 1, onChange: (teeth) => onUpdate({ teeth: Math.round(teeth) }) },
      { label: "Belt Width", value: m.beltWidth, min: 1, max: 100, step: 0.1, onChange: (pulleyBeltWidth) => onUpdate({ pulleyBeltWidth }) },
      { label: "Flange Thickness", value: m.flange, min: 0, max: 10, step: 0.1, onChange: (pulleyFlange) => onUpdate({ pulleyFlange }) },
      ...(m.flange ? [{ label: "Flange Rise", value: shape.pulleyFlangeRise ?? 1.5, min: 0.5, max: 20, step: 0.1, onChange: (pulleyFlangeRise: number) => onUpdate({ pulleyFlangeRise }) }] : []),
      { label: "Hub Height", value: m.hubHeight, min: 0, max: 100, step: 0.1, onChange: (pulleyHubHeight) => onUpdate({ pulleyHubHeight }) },
      ...(m.hubHeight ? [{ label: "Hub Diameter", value: m.hubRadius * 2, min: 0.1, max: m.diameter, step: 0.1, onChange: (pulleyHubDiameter: number) => onUpdate({ pulleyHubDiameter }) }] : []),
      { label: "Bore Diameter", value: m.boreRadius * 2, min: 0, max: m.rootRadius * 2 - 1.6, step: 0.1, onChange: (centerHoleSize) => onUpdate({ centerHoleSize }) },
    ];
  }
  if (shape.kind === "hirth") {
    const m = hirthSettings(shape);
    return [
      { label: "Teeth", value: m.teeth, min: 6, max: 90, step: 1, onChange: (teeth) => onUpdate({ teeth: Math.round(teeth) }) },
      { type: "select", label: "Tooth Style", value: shape.hirthSteepFlank ? "Ratchet" : "Symmetric", options: ["Symmetric", "Ratchet"], onChange: (value) => onUpdate({ hirthSteepFlank: value === "Ratchet" ? 75 : 0 }) },
      ...(shape.hirthSteepFlank ? [
        { label: "Steep Flank", value: shape.hirthSteepFlank, min: 45, max: 89, step: 1, onChange: (hirthSteepFlank: number) => onUpdate({ hirthSteepFlank }) },
        { type: "select" as const, label: "Ratchet Direction", value: shape.hirthReverse ? "Reverse" : "Forward", options: ["Forward", "Reverse"], onChange: (value: string) => onUpdate({ hirthReverse: value === "Reverse" }) },
      ] : []),
      { label: "Tooth Height", value: m.toothHeight, min: 0.01, max: Math.min(shape.height * 0.95, width / 2, depth / 2), step: 0.1, onChange: (toothSize) => onUpdate({ toothSize }) },
      { label: "Bore Diameter", value: m.bore, min: 0, max: Math.max(0, Math.min(width, depth) - 2), step: 0.1, onChange: (centerHoleSize) => onUpdate({ centerHoleSize }) }, ...enclosureDimensions,
    ];
  }
  if (shape.kind === "knurl") {
    const m = knurlSettings(shape);
    return [
      { type: "select", label: "Knurl Pattern", value: shape.knurlPattern ?? "straight", options: ["straight", "diamond"], onChange: (value) => onUpdate({ knurlPattern: value as WorkplaneShape["knurlPattern"] }) },
      { label: "Grooves", value: m.count, min: 6, max: 120, step: 1, onChange: (knurlCount) => onUpdate({ knurlCount: Math.round(knurlCount) }) },
      { label: "Groove Depth", value: m.depth, min: 0.01, max: Math.min(100, width / 6), step: 0.1, onChange: (knurlDepth) => onUpdate({ knurlDepth }) },
      ...(m.diamond ? [{ label: "Groove Angle", value: m.angle, min: 10, max: 60, step: 1, onChange: (knurlAngle: number) => onUpdate({ knurlAngle }) }] : []),
      { label: "End Chamfer", value: m.chamfer, min: 0, max: Math.max(0, Math.min(width / 4, shape.height / 2 - 0.001)), step: 0.1, onChange: (knurlChamfer) => onUpdate({ knurlChamfer }) },
      ...enclosureDimensions.map((property) => ({ ...property, min: property.label === "Height" ? 0.1 : 1, max: 500 })),
    ];
  }
  if (shape.kind === "screwBoss") {
    const plan = screwBossPlan(shape);
    const fasteners = { "Heat-set insert": "insert", "Self-tapping screw": "selfTapping", Custom: "custom" } as const;
    return [
      { type: "select", label: "Fastener", value: Object.keys(fasteners).find((key) => fasteners[key as keyof typeof fasteners] === (shape.screwBossFastener ?? "insert"))!, options: Object.keys(fasteners), onChange: (value) => onUpdate({ screwBossFastener: fasteners[value as keyof typeof fasteners], screwBossHole: value === "Custom" ? plan.hole : undefined, screwBossHoleDepth: value === "Custom" ? plan.holeDepth : undefined }) },
      { type: "select", label: "Boss Size", value: shape.screwBossSize ?? "M3", options: Object.keys(SCREW_BOSS_SIZES), onChange: (value) => {
        const size = value as keyof typeof SCREW_BOSS_SIZES, diameter = SCREW_BOSS_SIZES[size].outer;
        onUpdate({ screwBossSize: size, width: diameter, depth: diameter, size: diameter, height: Math.max(shape.height, SCREW_BOSS_SIZES[size].length + 2), screwBossHole: undefined, screwBossHoleDepth: undefined });
      } },
      { label: "Pocket Diameter", value: plan.hole, min: 0.01, max: Math.min(500, Math.min(width, depth) * 0.95), step: 0.1, onChange: (screwBossHole) => onUpdate({ screwBossHole }) },
      { label: "Pocket Depth", value: plan.holeDepth, min: 0.01, max: Math.min(500, shape.height), step: 0.1, onChange: (screwBossHoleDepth) => onUpdate({ screwBossHoleDepth }) },
      ...enclosureDimensions,
    ];
  }
  if (shape.kind === "snapFit") {
    const plan = snapFitPlan(shape);
    const properties: ShapePropertyConfig[] = [
      { type: "select", label: "Snap Part", value: shape.snapFitPart ?? "both", options: [...ENCLOSURE_ENUM_VALUES.snapFitPart], onChange: (value) => onUpdate({ snapFitPart: value as WorkplaneShape["snapFitPart"] }) },
      { label: "Arm Thickness", value: plan.thickness, min: 0.01, max: Math.min(20, depth / 3), step: 0.1, onChange: (snapFitThickness) => onUpdate({ snapFitThickness }) },
      { label: "Undercut", value: plan.undercut, min: 0.01, max: 10, step: 0.1, onChange: (snapFitUndercut) => onUpdate({ snapFitUndercut }) },
      { label: "Clearance", value: plan.clearance, min: 0, max: 2, step: 0.05, onChange: (snapFitClearance) => onUpdate({ snapFitClearance }) },
      { label: "Lead Angle", value: plan.lead, min: 10, max: 60, step: 1, onChange: (snapFitLeadAngle) => onUpdate({ snapFitLeadAngle }) },
      { label: "Retaining Angle", value: plan.retain, min: 30, max: 90, step: 1, onChange: (snapFitRetainAngle) => onUpdate({ snapFitRetainAngle }) },
      { label: "Foot Thickness", value: plan.foot, min: 0.01, max: Math.min(50, shape.height / 4), step: 0.1, onChange: (snapFitFoot) => onUpdate({ snapFitFoot }) },
      ...enclosureDimensions,
    ];
    return properties.filter((property) => shape.snapFitPart === "catch"
      ? ["Snap Part", "Retaining Angle", "Width", "Length", "Height"].includes(property.label)
      : property.label !== "Clearance" || !shape.snapFitPart || shape.snapFitPart === "both");
  }
  if (shape.kind === "rib") return [
    { type: "select", label: "Rib Style", value: shape.ribStyle ?? "straight", options: [...ENCLOSURE_ENUM_VALUES.ribStyle], onChange: (value) => onUpdate({ ribStyle: value as WorkplaneShape["ribStyle"], ...(value === "gusset" ? { ribFoot: false } : {}) }) },
    ...(shape.ribStyle === "gusset" ? [] : [
      { type: "select" as const, label: "Rib Foot", value: shape.ribFoot ? "On" : "Off", options: ["On", "Off"], onChange: (value: string) => onUpdate(value === "On" ? { ribFoot: true, ribThickness: depth, depth: depth * 3 } : { ribFoot: false, depth: shape.ribThickness ?? depth / 3 }) },
      ...(shape.ribFoot ? [
        { label: "Rib Thickness", value: shape.ribThickness ?? depth / 3, min: 0.2, max: Math.max(0.2, depth - 0.8), step: 0.1, onChange: (ribThickness: number) => onUpdate({ ribThickness }) },
        { label: "Foot Thickness", value: shape.ribFootThickness ?? 0.8, min: 0.2, max: Math.min(50, shape.height / 2), step: 0.1, onChange: (ribFootThickness: number) => onUpdate({ ribFootThickness }) },
      ] : []),
    ]),
    ...(shape.ribStyle === "gusset" ? [] : [{ type: "select" as const, label: "Rib Top", value: shape.ribTop ?? "flat", options: [...ENCLOSURE_ENUM_VALUES.ribTop], onChange: (value: string) => onUpdate({ ribTop: value as WorkplaneShape["ribTop"] }) }]),
    ...enclosureDimensions,
  ];
  if (shape.kind === "port") {
    const preset = portPresetFor(shape);
    return [
      { type: "select", label: "Connector", value: preset ?? "Custom", options: [...(preset ? [] : ["Custom"]), ...Object.keys(PORT_PRESETS)], onChange: (value) => {
        if (value === "Custom") return;
        const next = portPresetSize(value as keyof typeof PORT_PRESETS, shape.portClearance);
        onUpdate({ ...next, size: Math.max(next.width, baseDepth) });
      } },
      { type: "select", label: "Opening Profile", value: shape.portProfile ?? "rounded", options: [...ENCLOSURE_ENUM_VALUES.portProfile], onChange: (value) => onUpdate({ portProfile: value as WorkplaneShape["portProfile"] }) },
      { label: "Extra Clearance", value: shape.portClearance ?? 0, min: 0, max: 2, step: 0.05, onChange: (portClearance) => {
        const delta = portClearance - (shape.portClearance ?? 0);
        onUpdate({ portClearance, ...(preset ? portPresetSize(preset, portClearance) : { width: Math.max(0.01, baseWidth + 2 * delta), height: Math.max(0.01, shape.height + 2 * delta), cornerFillet: Math.max(0, (shape.cornerFillet ?? 0) + delta) }) });
      } },
      { label: "Corner Radius", value: shape.cornerFillet ?? 1.85, min: 0, max: Math.min(width, shape.height) / 2, step: 0.1, onChange: (cornerFillet) => onUpdate({ cornerFillet }) },
      ...enclosureDimensions,
    ];
  }
  const threadMode = shape.kind === "screw" ? "external" : shape.kind === "nut" ? "internal" : shape.threadMode ?? "none";
  const threadDiameter = threadMode === "internal"
    ? normalizeBoreDiameter(shape.boreDiameter, Math.min(width, depth))
    : shape.kind === "screw"
      ? shape.shaftDiameter ?? Math.min(width, depth) * 0.6
      : Math.min(width, depth);
  const threadPitch = normalizeThreadPitch(shape.threadPitch, threadDiameter);
  const threadDepth = normalizeThreadDepth(shape.threadDepth, threadDiameter, threadPitch);
  const threadPreset = THREAD_PRESETS.find((preset) => preset.id === shape.threadPreset);
  const threadProperties = (): ShapePropertyConfig[] => [
    {
      type: "select",
      label: "Thread Standard",
      value: threadPreset?.label ?? "Custom",
      options: ["Custom", ...THREAD_PRESETS.map((preset) => preset.label)],
      onChange: (label) => {
        const preset = THREAD_PRESETS.find((candidate) => candidate.label === label);
        if (!preset) {
          onUpdate({ threadPreset: "custom", threadFamily: "custom" });
          return;
        }
        const diameterPatch = shape.kind === "screw"
          ? { shaftDiameter: preset.diameter, width: preset.headAcrossFlats * 2 / Math.sqrt(3), depth: preset.headAcrossFlats, size: preset.headAcrossFlats * 2 / Math.sqrt(3), headHeight: preset.headHeight }
          : shape.kind === "nut"
            ? { boreDiameter: preset.diameter, width: preset.nutAcrossFlats * 2 / Math.sqrt(3), depth: preset.nutAcrossFlats, size: preset.nutAcrossFlats * 2 / Math.sqrt(3), height: preset.nutHeight }
          : threadMode === "internal"
            ? { boreDiameter: preset.diameter }
            : { width: preset.diameter, depth: preset.diameter, size: preset.diameter };
        onUpdate({
          threadPreset: preset.id,
          threadFamily: preset.family,
          threadPitch: preset.pitch,
          threadDepth: normalizeThreadDepth(undefined, preset.diameter, preset.pitch),
          ...diameterPatch,
        });
      },
    },
    { label: "Thread Pitch", value: threadPitch, min: 0.1, max: Math.max(0.1, threadDiameter * 2), step: 0.05, onChange: (threadPitch) => onUpdate({ threadPitch, threadPreset: "custom", threadFamily: "custom" }) },
    { label: "Thread Depth", value: threadDepth, min: 0, max: Math.max(0.1, threadDiameter * 0.22), step: 0.05, onChange: (threadDepth) => onUpdate({ threadDepth, threadPreset: "custom", threadFamily: "custom" }) },
    { type: "select", label: "Handedness", value: shape.threadHandedness === "left" ? "Left" : "Right", options: ["Right", "Left"], onChange: (value) => onUpdate({ threadHandedness: value === "Left" ? "left" : "right" }) },
    { label: "Thread Quality", value: normalizeThreadQuality(shape.threadQuality ?? DEFAULT_THREAD_QUALITY), min: MIN_THREAD_QUALITY, max: MAX_THREAD_QUALITY, step: 1, onChange: (threadQuality) => onUpdate({ threadQuality: Math.round(threadQuality) }) },
  ];

  if (isSketchExtrusion(shape)) {
    return [{ label: "Extrusion distance", value: shape.height, min: MIN_SHAPE_SIZE, max: 160, onChange: setHeight }];
  }

  if (shape.sketchOperation === "revolve" || shape.sketchRevolve) {
    const settings = normalizeSketchRevolveSettings(shape.sketchRevolve);
    const updateRevolve = (patch: Partial<typeof settings>) => onUpdate({ sketchRevolve: normalizeSketchRevolveSettings({ ...settings, ...patch }) });
    return [
      { label: "Start Angle", value: settings.startAngle, min: 0, max: 359, step: 1, onChange: (startAngle) => updateRevolve({ startAngle }) },
      { label: "Sweep", value: settings.sweepAngle, min: -360, max: 360, step: 1, onChange: (sweepAngle) => updateRevolve({ sweepAngle }) },
      { label: "Sides", value: settings.sides, min: 3, max: MAX_HIGH_RESOLUTION_SIDES, step: 1, onChange: (sides) => updateRevolve({ sides }) },
      { label: "Length", value: depth, min: MIN_SHAPE_SIZE, max: 160, onChange: setDepth },
      { label: "Width", value: width, min: MIN_SHAPE_SIZE, max: 160, onChange: setWidth },
      { label: "Height", value: shape.height, min: MIN_SHAPE_SIZE, max: 160, onChange: setHeight },
    ];
  }

  if (shape.kind === "box") {
    return [
      { label: "Length", value: depth, min: MIN_SHAPE_SIZE, max: 160, onChange: setDepth },
      { label: "Width", value: width, min: MIN_SHAPE_SIZE, max: 160, onChange: setWidth },
      { label: "Height", value: shape.height, min: MIN_SHAPE_SIZE, max: 160, onChange: setHeight },
    ];
  }

  if (shape.kind === "cylinder") {
    const properties: ShapePropertyConfig[] = [
      {
        type: "select",
        label: "Thread",
        value: threadMode === "internal" ? "Internal" : threadMode === "external" ? "External" : "None",
        options: ["None", "External", "Internal"],
        onChange: (value) => {
          const nextMode = value.toLowerCase() as WorkplaneShape["threadMode"];
          if (nextMode === "none") {
            onUpdate({ threadMode: nextMode });
            return;
          }
          const diameter = nextMode === "internal" ? normalizeBoreDiameter(shape.boreDiameter, Math.min(width, depth)) : Math.min(width, depth);
          const pitch = normalizeThreadPitch(shape.threadPitch, diameter);
          onUpdate({
            threadMode: nextMode,
            threadFamily: shape.threadFamily ?? "custom",
            threadPreset: shape.threadPreset ?? "custom",
            threadPitch: pitch,
            threadDepth: normalizeThreadDepth(shape.threadDepth, diameter, pitch),
            threadHandedness: shape.threadHandedness ?? "right",
            threadQuality: normalizeThreadQuality(shape.threadQuality),
            ...(nextMode === "internal" ? { boreDiameter: diameter } : {}),
          });
        },
      },
      { label: "Sides", value: shape.sides ?? 96, min: 3, max: MAX_HIGH_RESOLUTION_SIDES, step: 1, onChange: (sides) => onUpdate({ sides: Math.round(sides) }) },
      { label: "Length", value: depth, min: MIN_SHAPE_SIZE, max: 160, onChange: setDepth },
      { label: "Width", value: width, min: MIN_SHAPE_SIZE, max: 160, onChange: setWidth },
      { label: "Height", value: shape.height, min: MIN_SHAPE_SIZE, max: 160, onChange: setHeight },
    ];
    if (threadMode === "internal") properties.splice(1, 0, { label: "Bore Diameter", value: threadDiameter, min: 0.1, max: Math.min(width, depth) * 0.9, step: 0.1, onChange: (boreDiameter) => onUpdate({ boreDiameter, threadPreset: "custom", threadFamily: "custom" }) });
    if (threadMode !== "none") properties.splice(threadMode === "internal" ? 2 : 1, 0, ...threadProperties());
    return properties;
  }

  if (shape.kind === "screw") {
    return [
      ...threadProperties(),
      { label: "Shaft Diameter", value: shape.shaftDiameter ?? threadDiameter, min: 0.1, max: Math.min(width, depth) * 0.9, step: 0.1, onChange: (shaftDiameter) => onUpdate({ shaftDiameter, threadPreset: "custom", threadFamily: "custom" }) },
      { label: "Head Height", value: shape.headHeight ?? shape.height * 0.28, min: 0.1, max: shape.height * 0.8, step: 0.1, onChange: (headHeight) => onUpdate({ headHeight }) },
      { label: "Head Across Flats", value: depth, min: MIN_SHAPE_SIZE, max: 160, onChange: (acrossFlats) => onUpdate({ depth: acrossFlats, width: acrossFlats * 2 / Math.sqrt(3), size: acrossFlats * 2 / Math.sqrt(3), threadPreset: "custom", threadFamily: "custom" }) },
      { label: "Height", value: shape.height, min: MIN_SHAPE_SIZE, max: 160, onChange: setHeight },
    ];
  }

  if (shape.kind === "nut") {
    return [
      ...threadProperties(),
      { label: "Bore Diameter", value: threadDiameter, min: 0.1, max: Math.min(width, depth) * 0.9, step: 0.1, onChange: (boreDiameter) => onUpdate({ boreDiameter, threadPreset: "custom", threadFamily: "custom" }) },
      { label: "Across Flats", value: depth, min: MIN_SHAPE_SIZE, max: 160, onChange: (acrossFlats) => onUpdate({ depth: acrossFlats, width: acrossFlats * 2 / Math.sqrt(3), size: acrossFlats * 2 / Math.sqrt(3), threadPreset: "custom", threadFamily: "custom" }) },
      { label: "Height", value: shape.height, min: MIN_SHAPE_SIZE, max: 160, onChange: setHeight },
    ];
  }

  if (shape.kind === "washer") {
    return [
      { label: "Bore Diameter", value: normalizeBoreDiameter(shape.boreDiameter, Math.min(width, depth)), min: 0.1, max: Math.min(width, depth) * 0.9, step: 0.1, onChange: (boreDiameter) => onUpdate({ boreDiameter }) },
      { label: "Length", value: depth, min: MIN_SHAPE_SIZE, max: 160, onChange: setDepth },
      { label: "Width", value: width, min: MIN_SHAPE_SIZE, max: 160, onChange: setWidth },
      { label: "Height", value: shape.height, min: MIN_SHAPE_SIZE, max: 160, onChange: setHeight },
    ];
  }

  if (shape.kind === "roundedBox") {
    return [
      { label: "Corner Fillet", value: shape.cornerFillet ?? 5, min: 0, max: Math.min(width, depth) / 2, step: 0.1, onChange: (cornerFillet) => onUpdate({ cornerFillet }) },
      { label: "Top/Bottom Fillet", value: shape.topBottomFillet ?? 0, min: 0, max: Math.min(width, depth, shape.height) / 2, step: 0.1, onChange: (topBottomFillet) => onUpdate({ topBottomFillet }) },
      { label: "Quality", value: shape.roundedBoxQuality ?? 8, min: 2, max: 32, step: 1, onChange: (roundedBoxQuality) => onUpdate({ roundedBoxQuality: Math.round(roundedBoxQuality) }) },
      { label: "Length", value: depth, min: MIN_SHAPE_SIZE, max: 160, onChange: setDepth },
      { label: "Width", value: width, min: MIN_SHAPE_SIZE, max: 160, onChange: setWidth },
      { label: "Height", value: shape.height, min: MIN_SHAPE_SIZE, max: 160, onChange: setHeight },
    ];
  }

  if (shape.kind === "ellipse" || shape.kind === "slot" || shape.kind === "teardrop") {
    return [
      { label: "Sides", value: shape.sides ?? 96, min: 8, max: MAX_HIGH_RESOLUTION_SIDES, step: 1, onChange: (sides) => onUpdate({ sides: Math.round(sides) }) },
      { label: "Length", value: depth, min: MIN_SHAPE_SIZE, max: 160, onChange: setDepth },
      { label: "Width", value: width, min: MIN_SHAPE_SIZE, max: 160, onChange: setWidth },
      { label: "Height", value: shape.height, min: MIN_SHAPE_SIZE, max: 160, onChange: setHeight },
    ];
  }

  if (shape.kind === "star") {
    return [
      { label: "Points", value: shape.starPoints ?? 5, min: 3, max: 32, step: 1, onChange: (starPoints) => onUpdate({ starPoints: Math.round(starPoints) }) },
      { label: "Inner Size", value: shape.starInnerSize ?? Math.max(width, depth) / 2, min: 1, max: Math.max(width, depth) * 0.95, step: 0.1, onChange: (starInnerSize) => onUpdate({ starInnerSize }) },
      { label: "Outer Fillet", value: shape.starOuterFillet ?? 0, min: 0, max: 80, step: 0.5, onChange: (starOuterFillet) => onUpdate({ starOuterFillet }) },
      { label: "Inner Fillet", value: shape.starInnerFillet ?? 0, min: 0, max: 80, step: 0.5, onChange: (starInnerFillet) => onUpdate({ starInnerFillet }) },
      { label: "Quality", value: shape.starQuality ?? 16, min: 4, max: 48, step: 1, onChange: (starQuality) => onUpdate({ starQuality: Math.round(starQuality) }) },
      { label: "Length", value: depth, min: MIN_SHAPE_SIZE, max: 160, onChange: setDepth },
      { label: "Width", value: width, min: MIN_SHAPE_SIZE, max: 160, onChange: setWidth },
      { label: "Height", value: shape.height, min: MIN_SHAPE_SIZE, max: 160, onChange: setHeight },
    ];
  }

  if (shape.kind === "heart" || shape.kind === "crescent") {
    const properties: ShapePropertyConfig[] = [];
    if (shape.kind === "crescent") properties.push({ label: "Thickness", value: shape.crescentThickness ?? width * 0.35, min: 1, max: width * 0.85, step: 0.1, onChange: (crescentThickness) => onUpdate({ crescentThickness }) });
    properties.push(
      { label: "Tip Fillet", value: shape.kind === "heart" ? shape.heartTipFillet ?? 0 : shape.crescentTipFillet ?? 0.5, min: 0, max: 80, step: 0.5, onChange: (value) => onUpdate(shape.kind === "heart" ? { heartTipFillet: value } : { crescentTipFillet: value }) },
      { label: "Quality", value: shape.kind === "heart" ? shape.heartQuality ?? 32 : shape.crescentQuality ?? 32, min: 8, max: 96, step: 1, onChange: (value) => onUpdate(shape.kind === "heart" ? { heartQuality: Math.round(value) } : { crescentQuality: Math.round(value) }) },
      { label: "Length", value: depth, min: MIN_SHAPE_SIZE, max: 160, onChange: setDepth },
      { label: "Width", value: width, min: MIN_SHAPE_SIZE, max: 160, onChange: setWidth },
      { label: "Height", value: shape.height, min: MIN_SHAPE_SIZE, max: 160, onChange: setHeight },
    );
    return properties;
  }

  if (shape.kind === "counterbore" || shape.kind === "countersink" || shape.kind === "doubleCountersink") {
    return [
      { label: "Shaft Diameter", value: shape.screwHoleShaft ?? 3.4, min: 0.1, max: width * 0.95, step: 0.1, onChange: (screwHoleShaft) => onUpdate({ screwHoleShaft }) },
      ...(shape.kind === "counterbore"
        ? [{ label: "Head Depth", value: shape.screwHoleHeadDepth ?? 3.2, min: 0.1, max: shape.height - 0.1, step: 0.1, onChange: (screwHoleHeadDepth: number) => onUpdate({ screwHoleHeadDepth }) }]
        : [{ label: "Head Angle", value: shape.screwHoleAngle ?? 90, min: 30, max: 150, step: 1, onChange: (screwHoleAngle: number) => onUpdate({ screwHoleAngle }) }]),
      { label: "Sides", value: shape.sides ?? 96, min: 8, max: MAX_HIGH_RESOLUTION_SIDES, step: 1, onChange: (sides) => onUpdate({ sides: Math.round(sides) }) },
      { label: "Length", value: depth, min: MIN_SHAPE_SIZE, max: 160, onChange: setDepth },
      { label: "Width", value: width, min: MIN_SHAPE_SIZE, max: 160, onChange: setWidth },
      { label: "Height", value: shape.height, min: MIN_SHAPE_SIZE, max: 160, onChange: setHeight },
    ];
  }

  if (shape.kind === "dovetail") {
    return [
      { label: "Neck Width", value: shape.dovetailNeckWidth ?? width / 2, min: 0.1, max: width, step: 0.1, onChange: (dovetailNeckWidth) => onUpdate({ dovetailNeckWidth }) },
      { label: "Clearance", value: shape.dovetailClearance ?? 0.2, min: 0, max: 5, step: 0.05, onChange: (dovetailClearance) => onUpdate({ dovetailClearance }) },
      { label: "Length", value: depth, min: MIN_SHAPE_SIZE, max: 160, onChange: setDepth },
      { label: "Width", value: width, min: MIN_SHAPE_SIZE, max: 160, onChange: setWidth },
      { label: "Height", value: shape.height, min: MIN_SHAPE_SIZE, max: 160, onChange: setHeight },
    ];
  }

  if (shape.kind === "spring") {
    const diameter = Math.max(width, depth);
    const wire = normalizeSpringWire(shape.springWire, diameter, shape.height);
    const wireLimits = springWireLimits(diameter, shape.height);
    const turns = normalizeSpringTurns(shape.springTurns, diameter, shape.height, wire);
    const turnLimits = springTurnLimits(diameter, shape.height, wire);
    return [
      { label: "Turns", value: turns, min: turnLimits.min, max: turnLimits.max, step: 1, onChange: (springTurns) => onUpdate({ springTurns: normalizeSpringTurns(springTurns, diameter, shape.height, wire) }) },
      { label: "Wire Diameter", value: wire, min: wireLimits.min, max: wireLimits.max, step: 0.1, onChange: (springWire) => {
        const nextWire = normalizeSpringWire(springWire, diameter, shape.height);
        onUpdate({ springWire: nextWire, springTurns: normalizeSpringTurns(shape.springTurns, diameter, shape.height, nextWire) });
      } },
      { label: "Quality", value: normalizeSpringQuality(shape.springQuality), min: 12, max: 96, step: 4, onChange: (springQuality) => onUpdate({ springQuality: normalizeSpringQuality(springQuality) }) },
      { label: "Length", value: depth, min: MIN_SHAPE_SIZE, max: 160, onChange: setDepth },
      { label: "Width", value: width, min: MIN_SHAPE_SIZE, max: 160, onChange: setWidth },
      { label: "Height", value: shape.height, min: MIN_SHAPE_SIZE, max: 160, onChange: setHeight },
    ];
  }

  if (shape.kind === "honeycomb") {
    const maxFrameWidth = Math.max(0, Math.min(width, depth) / 2 - 0.5);
    const frameWidth = Math.min(normalizeHoneycombFrameWidth(shape.honeycombFrameWidth), maxFrameWidth);
    return [
      { label: "Cell Size", value: normalizeHoneycombCellSize(shape.honeycombCellSize), min: 2, max: 100, step: 0.1, onChange: (honeycombCellSize) => onUpdate({ honeycombCellSize: normalizeHoneycombCellSize(honeycombCellSize) }) },
      { label: "Wall Thickness", value: normalizeHoneycombWallThickness(shape.honeycombWallThickness), min: 0.4, max: 50, step: 0.1, onChange: (honeycombWallThickness) => onUpdate({ honeycombWallThickness: normalizeHoneycombWallThickness(honeycombWallThickness) }) },
      { label: "Frame Width", value: frameWidth, min: 0, max: maxFrameWidth, step: 0.1, onChange: (honeycombFrameWidth) => onUpdate({ honeycombFrameWidth: Math.min(normalizeHoneycombFrameWidth(honeycombFrameWidth), maxFrameWidth) }) },
      { label: "Length", value: depth, min: MIN_SHAPE_SIZE, max: 160, onChange: setDepth },
      { label: "Width", value: width, min: MIN_SHAPE_SIZE, max: 160, onChange: setWidth },
      { label: "Height", value: shape.height, min: MIN_SHAPE_SIZE, max: 160, onChange: setHeight },
    ];
  }

  if (shape.kind === "bentTube") {
    const tubeSize = shape.bentTubeSize ?? 10;
    const segments = normalizeBentTubeSegments(shape.bentTubeSegments, tubeSize);
    const updateSegment = (index: number, patch: Partial<(typeof segments)[number]>) => onUpdate({
      bentTubeSegments: segments.map((segment, position) => position === index ? { ...segment, ...patch } : segment),
    });
    const properties: ShapePropertyConfig[] = [
      { label: "Tube Diameter", value: tubeSize, min: 1, max: 100, step: 0.1, onChange: (bentTubeSize) => onUpdate({ bentTubeSize, bentTubeSegments: normalizeBentTubeSegments(segments, bentTubeSize) }) },
      { label: "Wall Thickness", value: shape.bentTubeWall ?? 1.5, min: 0.2, max: Math.max(0.2, tubeSize / 2 - 0.1), step: 0.1, onChange: (bentTubeWall) => onUpdate({ bentTubeWall }) },
      { label: "Quality", value: shape.bentTubeQuality ?? 32, min: 12, max: 96, step: 4, onChange: (bentTubeQuality) => onUpdate({ bentTubeQuality: Math.round(bentTubeQuality / 4) * 4 }) },
    ];
    segments.forEach((segment, index) => {
      properties.push(
        { label: `Segment ${index + 1} Length`, value: segment.length, min: 0, max: 200, step: 0.5, onChange: (length) => updateSegment(index, { length }) },
        { label: `Segment ${index + 1} Bend`, value: segment.bendAngle, min: -180, max: 180, step: 1, onChange: (bendAngle) => updateSegment(index, { bendAngle }) },
        { label: `Segment ${index + 1} Radius`, value: segment.bendRadius, min: tubeSize / 2 + 0.1, max: 200, step: 0.5, onChange: (bendRadius) => updateSegment(index, { bendRadius }) },
        { label: `Segment ${index + 1} Roll`, value: segment.roll, min: -180, max: 180, step: 1, onChange: (roll) => updateSegment(index, { roll }) },
      );
    });
    properties.push(
      { label: "Length", value: depth, min: MIN_SHAPE_SIZE, max: 160, onChange: setDepth },
      { label: "Width", value: width, min: MIN_SHAPE_SIZE, max: 160, onChange: setWidth },
      { label: "Height", value: shape.height, min: MIN_SHAPE_SIZE, max: 160, onChange: setHeight },
    );
    return properties;
  }

  if (shape.kind === "sphere") {
    return [
      { label: "Steps", value: shape.steps ?? 24, min: 6, max: 64, step: 1, onChange: (steps) => onUpdate({ steps: Math.round(steps) }) },
      { label: "Length", value: depth, min: MIN_SHAPE_SIZE, max: 160, onChange: setDepth },
      { label: "Width", value: width, min: MIN_SHAPE_SIZE, max: 160, onChange: setWidth },
      { label: "Height", value: shape.height, min: MIN_SHAPE_SIZE, max: 160, onChange: setHeight },
    ];
  }

  if (shape.kind === "halfSphere" || shape.kind === "paraboloid") {
    return [
      { label: "Steps", value: shape.steps ?? 32, min: 6, max: 64, step: 1, onChange: (steps) => onUpdate({ steps: Math.round(steps) }) },
      { label: "Length", value: depth, min: MIN_SHAPE_SIZE, max: 160, onChange: setDepth },
      { label: "Width", value: width, min: MIN_SHAPE_SIZE, max: 160, onChange: setWidth },
      { label: "Height", value: shape.height, min: MIN_SHAPE_SIZE, max: 160, onChange: setHeight },
    ];
  }

  if (shape.kind === "cone") {
    return [
      { label: "Top Radius", value: shape.topRadius ?? 0, min: 0, max: 40, onChange: (topRadius) => onUpdate({ topRadius }) },
      { label: "Base Radius", value: shape.baseRadius ?? baseWidth / 2, min: MIN_SHAPE_SIZE, max: 80, onChange: setBaseRadius },
      { label: "Length", value: depth, min: MIN_SHAPE_SIZE, max: 160, onChange: setDepth },
      { label: "Width", value: width, min: MIN_SHAPE_SIZE, max: 160, onChange: setConeWidth },
      { label: "Height", value: shape.height, min: MIN_SHAPE_SIZE, max: 160, onChange: setHeight },
      { label: "Sides", value: shape.sides ?? 96, min: 3, max: MAX_HIGH_RESOLUTION_SIDES, step: 1, onChange: (sides) => onUpdate({ sides: Math.round(sides) }) },
    ];
  }

  if (shape.kind === "pyramid") {
    return [
      { label: "Sides", value: shape.sides ?? 4, min: 3, max: 24, step: 1, onChange: (sides) => onUpdate({ sides: Math.round(sides) }) },
      { label: "Length", value: depth, min: MIN_SHAPE_SIZE, max: 160, onChange: setDepth },
      { label: "Width", value: width, min: MIN_SHAPE_SIZE, max: 160, onChange: setWidth },
      { label: "Height", value: shape.height, min: MIN_SHAPE_SIZE, max: 160, onChange: setHeight },
    ];
  }

  if (shape.kind === "roundRoof") {
    return [
      { label: "Sides", value: shape.sides ?? 64, min: 4, max: MAX_HIGH_RESOLUTION_SIDES, step: 1, onChange: (sides) => onUpdate({ sides: Math.round(sides) }) },
      { label: "Length", value: depth, min: MIN_SHAPE_SIZE, max: 160, onChange: setDepth },
      { label: "Width", value: width, min: MIN_SHAPE_SIZE, max: 160, onChange: setWidth },
      { label: "Height", value: shape.height, min: MIN_SHAPE_SIZE, max: 160, onChange: setHeight },
    ];
  }

  if (shape.kind === "tube" || shape.kind === "ring") {
    return [
      { label: "Thickness", value: shape.bevel ?? 4, min: 0.5, max: 20, onChange: (bevel) => onUpdate({ bevel }) },
      { label: "Length", value: depth, min: MIN_SHAPE_SIZE, max: 160, onChange: setDepth },
      { label: "Width", value: width, min: MIN_SHAPE_SIZE, max: 160, onChange: setWidth },
      { label: "Height", value: shape.height, min: MIN_SHAPE_SIZE, max: 160, onChange: setHeight },
    ];
  }

  if (shape.kind === "gear") {
    const setGearWidth = (value: number) => {
      const toothSize = normalizeGearToothSize(shape.toothSize, value, depth);
      const toothWidth = normalizeGearToothWidth(shape.toothWidth, value, depth, shape.teeth);
      const centerHoleSize = normalizeGearCenterHoleSize(shape.centerHoleSize, value, depth, toothSize);
      onUpdate({ width: value, size: resizedShapeSize(value, depth), toothSize, toothWidth, centerHoleSize }, { resizeAxis: "width" });
    };
    const setGearDepth = (value: number) => {
      const toothSize = normalizeGearToothSize(shape.toothSize, width, value);
      const toothWidth = normalizeGearToothWidth(shape.toothWidth, width, value, shape.teeth);
      const centerHoleSize = normalizeGearCenterHoleSize(shape.centerHoleSize, width, value, toothSize);
      onUpdate({ depth: value, size: resizedShapeSize(width, value), toothSize, toothWidth, centerHoleSize }, { resizeAxis: "depth" });
    };
    const teeth = shape.teeth ?? DEFAULT_GEAR_TEETH;
    const toothPitch = gearToothPitch(width, depth, teeth);
    const toothSize = normalizeGearToothSize(shape.toothSize ?? DEFAULT_GEAR_TOOTH_SIZE, width, depth);
    const centerHoleLimits = gearCenterHoleLimits(width, depth, toothSize);
    const properties: ShapePropertyConfig[] = [
      {
        label: "Teeth",
        value: teeth,
        min: 6,
        max: 64,
        step: 1,
        onChange: (value) => {
          const nextTeeth = Math.round(value);
          onUpdate({
            teeth: nextTeeth,
            toothWidth: normalizeGearToothWidth(shape.toothWidth, width, depth, nextTeeth),
          });
        },
      },
      {
        label: "Tooth Size",
        value: toothSize,
        min: 0.2,
        max: Math.max(0.2, Math.min(width, depth) * 0.22),
        step: 0.1,
        onChange: (nextToothSize) => onUpdate({
          toothSize: nextToothSize,
          centerHoleSize: normalizeGearCenterHoleSize(shape.centerHoleSize, width, depth, nextToothSize),
        }),
      },
      {
        label: "Tooth Width",
        value: normalizeGearToothWidth(shape.toothWidth, width, depth, teeth),
        min: toothPitch * 0.12,
        max: toothPitch * 0.82,
        step: 0.1,
        onChange: (toothWidth) => onUpdate({ toothWidth }),
      },
    ];
    if (normalizeGearType(shape.gearType) === "helical") {
      properties.push({
        label: "Helix Angle",
        value: normalizeGearHelixAngle(shape.helixAngle ?? DEFAULT_GEAR_HELIX_ANGLE),
        min: MIN_GEAR_HELIX_ANGLE,
        max: MAX_GEAR_HELIX_ANGLE,
        step: 1,
        onChange: (helixAngle) => onUpdate({ helixAngle }),
      });
      properties.push({
        label: "Quality",
        value: normalizeGearHelixQuality(shape.helixQuality ?? DEFAULT_GEAR_HELIX_QUALITY),
        min: MIN_GEAR_HELIX_QUALITY,
        max: MAX_GEAR_HELIX_QUALITY,
        step: 1,
        onChange: (helixQuality) => onUpdate({ helixQuality: Math.round(helixQuality) }),
      });
    }
    properties.push(
      {
        label: "Center Hole",
        value: normalizeGearCenterHoleSize(shape.centerHoleSize, width, depth, toothSize),
        min: centerHoleLimits.min,
        max: centerHoleLimits.max,
        step: 0.1,
        onChange: (centerHoleSize) => onUpdate({ centerHoleSize }),
      },
      { label: "Length", value: depth, min: MIN_SHAPE_SIZE, max: 160, onChange: setGearDepth },
      { label: "Width", value: width, min: MIN_SHAPE_SIZE, max: 160, onChange: setGearWidth },
      { label: "Height", value: shape.height, min: MIN_SHAPE_SIZE, max: 160, onChange: setHeight },
    );
    return properties;
  }

  if (shape.kind === "text") {
    return [
      {
        type: "text",
        label: "Text",
        value: shape.text ?? "TEXT",
        onChange: (text) => {
          const nextText = text.slice(0, 24) || " ";
          const nextWidth = clamp(Math.max(Math.min(46, textWidthMax), nextText.length * 19), MIN_SHAPE_SIZE, textWidthMax);
          onUpdate({ text: nextText, width: nextWidth, size: nextWidth });
        },
      },
      { type: "select", label: "Font", value: shape.font ?? "Multilanguage", options: TEXT_FONT_OPTIONS, onChange: (font) => onUpdate({ font }) },
      { label: "Width", value: width, min: MIN_SHAPE_SIZE, max: textWidthMax, onChange: setWidth },
      { label: "Height", value: depth, min: MIN_SHAPE_SIZE, max: 160, onChange: setDepth },
      { label: "Depth", value: shape.height, min: MIN_SHAPE_SIZE, max: 40, onChange: setHeight },
      { label: "Bevel", value: shape.bevel ?? 0, min: 0, max: 8, onChange: (bevel) => onUpdate({ bevel }) },
      { label: "Segments", value: shape.segments ?? 0, min: 0, max: 24, step: 1, onChange: (segments) => onUpdate({ segments: Math.round(segments) }) },
    ];
  }

  return [
    { label: "Length", value: depth, min: MIN_SHAPE_SIZE, max: 160, onChange: setDepth },
    { label: "Width", value: width, min: MIN_SHAPE_SIZE, max: 160, onChange: setWidth },
    { label: "Height", value: shape.height, min: MIN_SHAPE_SIZE, max: 160, onChange: setHeight },
  ];
}

function getShapeProperties(shape: WorkplaneShape, onUpdate: ShapeInspectorUpdate, workspace: WorkplaneWorkspaceSettings): ShapePropertyConfig[] {
  const customLimit = workspace.shapeCustomizations[shape.kind]?.maxDimension;
  const properties = getShapePropertiesWithAppLimits(shape, onUpdate, customLimit ?? 260);
  if (customLimit === undefined) return properties;
  return properties.map((property) => {
    if (property.type === "text" || property.type === "select") return property;
    if (["Length", "Width", "Height"].includes(property.label)) return { ...property, max: shape.kind === "knurl" ? Math.min(500, customLimit) : customLimit };
    if (["Top Radius", "Base Radius"].includes(property.label)) return { ...property, max: customLimit / 2 };
    return property;
  });
}

export function ShapeInspector({
  shape,
  snap,
  snapOpen,
  workspace,
  onUpdate,
  onSnapChange,
  onSnapOpenChange,
  onEditSketch,
  canSeparateParts = false,
  onSeparateParts,
  onInteractionActiveChange,
  collapsed = false,
  onCollapsedChange,
}: {
  shape: WorkplaneShape;
  snap: GridSize;
  snapOpen: boolean;
  workspace: WorkplaneWorkspaceSettings;
  onUpdate: ShapeInspectorUpdate;
  onSnapChange: Dispatch<SetStateAction<GridSize>>;
  onSnapOpenChange: Dispatch<SetStateAction<boolean>>;
  onEditSketch?: () => void;
  canSeparateParts?: boolean;
  onSeparateParts?: () => void;
  onInteractionActiveChange?: (active: boolean) => void;
  collapsed?: boolean;
  onCollapsedChange?: (collapsed: boolean) => void;
}) {
  const solidColor = shape.color;
  const locked = Boolean(shape.locked);
  const properties = getShapeProperties(shape, onUpdate, workspace);
  const gearType = shape.kind === "gear" ? normalizeGearType(shape.gearType) : null;
  const primaryProperties = shape.kind === "gear"
    ? properties.filter((property) => ["Center Hole", "Length", "Width", "Height"].includes(property.label))
    : properties;
  const gearTeethProperties = shape.kind === "gear"
    ? properties.filter((property) => ["Teeth", "Tooth Size", "Tooth Width"].includes(property.label))
    : [];
  const gearHelixProperties = shape.kind === "gear"
    ? properties.filter((property) => ["Helix Angle", "Quality"].includes(property.label))
    : [];
  const taper = shapeTaperDimensions(shape);
  const taperDimensionMax = workspace.shapeCustomizations[shape.kind]?.maxDimension ?? 480;
  const supportsTaper = (!isSketchExtrusion(shape) || shapeHasTaper(shape)) && !["gear", "screw", "washer", "nut", "pulley"].includes(shape.kind) && !(shape.kind === "cylinder" && shape.threadMode !== undefined && shape.threadMode !== "none");
  const taperProperties: ShapePropertyConfig[] = supportsTaper ? [
    {
      label: "Top Length",
      value: taper.topDepth,
      min: MIN_SHAPE_SIZE,
      max: taperDimensionMax,
      onChange: (taperTopDepth) => onUpdate({ taperTopDepth, taperTopWidth: taper.topWidth, taperTopScale: undefined }),
    },
    {
      label: "Top Width",
      value: taper.topWidth,
      min: MIN_SHAPE_SIZE,
      max: taperDimensionMax,
      onChange: (taperTopWidth) => onUpdate({ taperTopWidth, taperTopDepth: taper.topDepth, taperTopScale: undefined }),
    },
    {
      label: "Bottom Length",
      value: taper.bottomDepth,
      min: MIN_SHAPE_SIZE,
      max: taperDimensionMax,
      onChange: (taperBottomDepth) => onUpdate({ taperBottomDepth, taperBottomWidth: taper.bottomWidth, taperBottomScale: undefined }),
    },
    {
      label: "Bottom Width",
      value: taper.bottomWidth,
      min: MIN_SHAPE_SIZE,
      max: taperDimensionMax,
      onChange: (taperBottomWidth) => onUpdate({ taperBottomWidth, taperBottomDepth: taper.bottomDepth, taperBottomScale: undefined }),
    },
  ] : [];
  const isSketchRevolve = shape.sketchOperation === "revolve" || Boolean(shape.sketchRevolve);
  const inspectorRef = useRef<HTMLElement>(null);
  const [propertiesOpen, setPropertiesOpen] = useState(true);
  const [taperOpen, setTaperOpen] = useState(false);
  const [gearTeethOpen, setGearTeethOpen] = useState(true);
  const [gearHelixOpen, setGearHelixOpen] = useState(true);
  const [colorOpen, setColorOpen] = useState(false);
  const customColorInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => () => onInteractionActiveChange?.(false), [onInteractionActiveChange]);
  useEffect(() => {
    const input = customColorInputRef.current;
    if (!colorOpen || !input) {
      return;
    }

    // React's color-input onChange follows the native input event and fires for
    // every movement in the picker. Commit only the native change event, which
    // fires after the user finishes choosing, so dragging stays responsive.
    const commitCustomColor = () => {
      onUpdate({ color: input.value, hole: false });
    };
    input.addEventListener("change", commitCustomColor);
    return () => input.removeEventListener("change", commitCustomColor);
  }, [colorOpen, onUpdate]);
  useLayoutEffect(() => {
    inspectorRef.current?.scrollTo({ top: 0, left: 0 });
  }, [isSketchRevolve, shape.id]);

  return (
    <aside ref={inspectorRef} className={`shape-inspector ${isSketchRevolve ? "sketch-revolve-inspector" : ""} ${shape.kind === "gear" ? "gear-inspector" : ""} ${collapsed ? "minimized" : ""}`} aria-label={`${shape.name} shape settings`} onPointerDown={(event) => event.stopPropagation()}>
      <div className="shape-inspector-header">
        <button
          className="inspector-header-icon"
          aria-label={collapsed ? "Expand shape settings" : "Minimize shape settings"}
          aria-expanded={!collapsed}
          onClick={() => onCollapsedChange?.(!collapsed)}
        >
          {collapsed ? <ChevronDown size={26} strokeWidth={2.8} /> : <ChevronUp size={26} strokeWidth={2.8} />}
        </button>
        <strong>{shape.name}</strong>
        <div className="inspector-header-actions">
          <button className={locked ? "inspector-header-icon active" : "inspector-header-icon"} aria-label={locked ? "Unlock shape" : "Lock shape"} onClick={() => onUpdate({ locked: !locked })}>
            {locked ? <LockKeyhole size={31} strokeWidth={2.4} /> : <LockKeyholeOpen size={31} strokeWidth={2.4} />}
          </button>
          <button className={shape.hidden ? "inspector-header-icon active" : "inspector-header-icon"} aria-label={shape.hidden ? "Show shape" : "Hide shape"} onClick={() => onUpdate({ hidden: !shape.hidden })}>
            <ToolbarHideSelectedIcon />
          </button>
        </div>
      </div>

      {!collapsed ? (
        <>
      <div className="shape-state-card" role="group" aria-label="Shape mode">
        <button
          className={!shape.hole ? "active solid-choice" : "solid-choice"}
          onClick={() => {
            const wasHole = Boolean(shape.hole);
            onUpdate({ hole: false, color: solidColor });
            setColorOpen((open) => (wasHole ? false : !open));
          }}
          disabled={locked}
          aria-pressed={!shape.hole}
          aria-expanded={colorOpen}
        >
          <span className="large-solid-swatch" style={{ "--swatch": solidColor } as CSSProperties} />
          <span>Solid</span>
        </button>
        <button
          className={shape.hole ? "active hole-choice" : "hole-choice"}
          onClick={() => {
            onUpdate({ hole: true });
            setColorOpen(false);
          }}
          disabled={locked}
          aria-pressed={shape.hole}
        >
          <span className="large-hole-swatch" />
          <span>Hole</span>
        </button>
      </div>

      {colorOpen ? (
        <div className="color-card" aria-label="Shape color">
          <div className="color-card-header">
            <span>Color</span>
            <span className="color-value">{solidColor.toUpperCase()}</span>
          </div>
          <div className="color-grid">
            {SOLID_COLORS.map((color) => (
              <button
                key={color}
                className={solidColor.toLowerCase() === color.toLowerCase() && !shape.hole ? "selected" : ""}
                type="button"
                style={{ "--shape-swatch": color } as CSSProperties}
                title={color.toUpperCase()}
                aria-label={`Set color ${color}`}
                disabled={locked}
                onClick={() => {
                  onUpdate({ color, hole: false });
                  setColorOpen(false);
                }}
              />
            ))}
            <label className={locked ? "custom-color disabled" : "custom-color"} title="Custom color">
              <input
                key={`${shape.id}-${solidColor}`}
                ref={customColorInputRef}
                type="color"
                defaultValue={solidColor}
                disabled={locked}
                onFocus={() => onInteractionActiveChange?.(true)}
                onBlur={() => onInteractionActiveChange?.(false)}
              />
              <span>Custom</span>
            </label>
          </div>
        </div>
      ) : null}

      {shape.sketchProfile && onEditSketch ? (
        <button className="edit-sketch-button" type="button" disabled={locked} onClick={onEditSketch}>
          Edit sketch
        </button>
      ) : null}

      {canSeparateParts && onSeparateParts ? (
        <button className="inspector-action-button" type="button" disabled={locked} onClick={onSeparateParts}>
          <Split size={17} strokeWidth={2.5} />
          <span>Separate Parts</span>
        </button>
      ) : null}

      <div className={`property-card ${propertiesOpen ? "" : "collapsed"}`}>
        <button
          className="property-card-header"
          type="button"
          aria-expanded={propertiesOpen}
          aria-controls={`properties-${shape.id}`}
          onClick={() => setPropertiesOpen((open) => !open)}
        >
          <span>Properties</span>
          <ChevronUp className={propertiesOpen ? "" : "collapsed"} size={25} strokeWidth={2.8} />
        </button>
        {propertiesOpen ? (
          <div className="property-list" id={`properties-${shape.id}`}>
            {gearType ? (
              <GearTypeSelector
                value={gearType}
                disabled={locked}
                onChange={(gearType) => onUpdate({ gearType })}
              />
            ) : null}
            <ShapePropertyRows properties={primaryProperties} workspace={workspace} disabled={locked} onInteractionActiveChange={onInteractionActiveChange} />
            {shape.kind === "pulley" ? <p>GT2: fixed 2 mm pitch. Diameter and total height follow the teeth, band, flanges and hub. Width handles choose a tooth count; height handles change belt width. Test fit before loading a belt.</p> : null}
            {shape.kind === "gridfinity" ? <p>42 mm grid; up to 4 × 4 cells. Bins use 7 mm height units, a 1.2 mm floor and optional 6.5 × 2.4 mm magnet pockets. Test-print a foot/socket before making a large set.</p> : null}
             {shape.kind === "hinge" ? <p>Two separate leaves with an integrated pin, printed flat. Clearance applies around the pin and between knuckles. Test your printer and material; bridges can sag and fuse moving parts.</p> : null}
             {shape.kind === "skadis" ? <p>Fits the nominal 5 × 15 mm slots on a 40 mm Skådis grid. Add holders to the plate's front. Test-print the clearance and rounding; this is not load-rated.</p> : null}
             {shape.kind === "latch" ? <p>Both includes two separate pin mounts and a removable clip. Print and fit-test the clip separately. Changing fit settings restores the natural dimensions; stretching changes the fit.</p> : null}
            {shape.kind === "knurl" && shape.knurlPattern === "diamond" ? <p>Crossed knurls are mesh-only for geometry exports: use STL, OBJ or 3MF. SKF/compatible LYL keep their settings editable. Choose Straight for native STEP.</p> : null}
            {shape.kind === "ruler" ? <p>Millimetre scale starts at the left edge. Engraved ticks are 1 mm apart, numbered every 10 mm. Print at 100% and check against a calibrated rule; shrinkage affects accuracy.</p> : null}
            {shape.kind === "flatSpring" ? <p>Rounded serpentine band with plain ends. Band width is limited to keep turns apart. Test the material and layer direction; this is not a rated load-bearing spring. SKF keeps its settings editable.</p> : null}
            {shape.kind === "loft" ? <p>Solid ruled transition between rectangular or round ends, with the top no wider than the bottom. No twist, offset, hollow wall or middle sections. SKF preserves its controls.</p> : null}
            {shape.kind === "vase" ? <p>Hollow quadratic body with an open neck and closed floor. Wall thickness is radial before elliptical stretching. Not a spiral-vase-mode solid; check the slicer and water-tightness. SKF preserves its controls.</p> : null}
            {shape.kind === "tag" ? <p>Raised bold text/icon on a rounded plate with a 4 mm key-ring hole. Text is fitted uniformly; unsupported font characters are rejected. SKF preserves its controls.</p> : null}
            {shape.kind === "qrCode" ? <p>UTF-8, medium error correction, four-module quiet zone. Modules: {(shape.width / (qrMatrix(shape.text ?? "https://example.com").length + 8)).toFixed(2)} mm; aim for at least 0.8 mm. Print raised modules dark on a light plate, using a filament change or paint. Scan a test print; geometry alone does not guarantee readability. SKF preserves its controls.</p> : null}
            {shape.kind === "hirth" ? <p>Symmetric radial teeth. A second copy turned over mates at whole-tooth increments. Root material and bore walls are retained; test fit before applying load.</p> : null}
            {shape.kind === "knurl" ? <p>Groove count is limited by pitch and mesh budget. Crossed grooves are tessellated; check the preview and slicer before printing.</p> : null}
            {shape.kind === "screwBoss" ? <p>Preset insert/pilot sizes are starting points. Test the fit against the fastener datasheet. Set pocket depth equal to height for a through hole. Hole mode cuts only the pocket.</p> : null}
            {shape.kind === "snapFit" && shape.snapFitPart !== "catch" ? <p>Estimated root strain: {(snapFitPlan(shape).strain * 100).toFixed(1)}%. This is not a strength guarantee; test the material and clearance. Parameters are limited to what fits inside the box.</p> : null}
            {shape.kind === "port" ? <p>Presets include nominal fitting room; Extra Clearance adds room per side. Check the actual connector drawing. These are cutters along the local depth axis.</p> : null}
          </div>
        ) : null}
      </div>
      {supportsTaper ? (
        <div className={`property-card ${taperOpen ? "" : "collapsed"}`}>
          <button
            className="property-card-header"
            type="button"
            aria-expanded={taperOpen}
            aria-controls={`taper-${shape.id}`}
            onClick={() => setTaperOpen((open) => !open)}
          >
            <span>Taper</span>
            <ChevronUp className={taperOpen ? "" : "collapsed"} size={25} strokeWidth={2.8} />
          </button>
          {taperOpen ? (
            <div className="property-list" id={`taper-${shape.id}`}>
              <ShapePropertyRows properties={taperProperties} workspace={workspace} disabled={locked} onInteractionActiveChange={onInteractionActiveChange} />
            </div>
          ) : null}
        </div>
      ) : null}
      {shape.kind === "gear" ? (
        <div className={`property-card ${gearTeethOpen ? "" : "collapsed"}`}>
          <button
            className="property-card-header"
            type="button"
            aria-expanded={gearTeethOpen}
            aria-controls={`gear-teeth-${shape.id}`}
            onClick={() => setGearTeethOpen((open) => !open)}
          >
            <span>Teeth</span>
            <ChevronUp className={gearTeethOpen ? "" : "collapsed"} size={25} strokeWidth={2.8} />
          </button>
          {gearTeethOpen ? (
            <div className="property-list" id={`gear-teeth-${shape.id}`}>
              <ShapePropertyRows properties={gearTeethProperties} workspace={workspace} disabled={locked} onInteractionActiveChange={onInteractionActiveChange} />
            </div>
          ) : null}
        </div>
      ) : null}
      {gearType === "helical" ? (
        <div className={`property-card ${gearHelixOpen ? "" : "collapsed"}`}>
          <button
            className="property-card-header"
            type="button"
            aria-expanded={gearHelixOpen}
            aria-controls={`gear-helix-${shape.id}`}
            onClick={() => setGearHelixOpen((open) => !open)}
          >
            <span>Helix</span>
            <ChevronUp className={gearHelixOpen ? "" : "collapsed"} size={25} strokeWidth={2.8} />
          </button>
          {gearHelixOpen ? (
            <div className="property-list" id={`gear-helix-${shape.id}`}>
              <ShapePropertyRows properties={gearHelixProperties} workspace={workspace} disabled={locked} onInteractionActiveChange={onInteractionActiveChange} />
            </div>
          ) : null}
        </div>
      ) : null}
      <div className="inspector-snap-dock">
        <SnapGridControl snap={snap} snapOpen={snapOpen} units={workspace.units} onSnapChange={onSnapChange} onSnapOpenChange={onSnapOpenChange} />
      </div>
        </>
      ) : null}
    </aside>
  );
}

function ShapePropertyRows({
  properties,
  workspace,
  disabled,
  onInteractionActiveChange,
}: {
  properties: ShapePropertyConfig[];
  workspace: WorkplaneWorkspaceSettings;
  disabled?: boolean;
  onInteractionActiveChange?: (active: boolean) => void;
}) {
  return properties.map((property) => {
    if (property.type === "text") {
      return <TextProperty key={property.label} {...property} disabled={disabled} onInteractionActiveChange={onInteractionActiveChange} />;
    }
    if (property.type === "select") {
      return <SelectProperty key={property.label} {...property} disabled={disabled} />;
    }
    return <RangeProperty key={property.label} {...property} workspace={workspace} disabled={disabled} onInteractionActiveChange={onInteractionActiveChange} />;
  });
}

export function SnapGridControl({
  snap,
  snapOpen,
  units,
  onSnapChange,
  onSnapOpenChange,
}: {
  snap: GridSize;
  snapOpen: boolean;
  units: string;
  onSnapChange: Dispatch<SetStateAction<GridSize>>;
  onSnapOpenChange: Dispatch<SetStateAction<boolean>>;
}) {
  return (
    <div className="snap-row">
      <span>Snap Grid</span>
      <button className="snap-select" onClick={() => onSnapOpenChange((value) => !value)}>
        {snap}
        <ChevronDown size={12} fill="currentColor" />
      </button>
      {snapOpen ? (
        <div className="snap-menu">
          {snapGridOptionsForUnits(units).map((size) => (
            <button
              key={size}
              className={size === snap ? "selected" : ""}
              onClick={() => {
                onSnapChange(size);
                onSnapOpenChange(false);
              }}
            >
              {size}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function RangeProperty({
  label,
  value,
  min,
  max,
  step = 0.01,
  workspace,
  disabled,
  onChange,
  onInteractionActiveChange,
}: RangePropertyConfig & { workspace: WorkplaneWorkspaceSettings; disabled?: boolean; onInteractionActiveChange?: (active: boolean) => void }) {
  const allowsAboveSliderMax = label === "Extrusion distance" || label === "Length" || label === "Width" || label === "Height" || label.endsWith(" Length") || label.endsWith(" Width");
  const isLength = propertyUsesLengthUnit(label);
  const accuracy = workspace.accuracy;
  const actualValue = Math.max(min, Number.isFinite(value) ? value : min);
  const controlValue = isLength ? millimetersToDisplay(actualValue, workspace) : actualValue;
  const controlMin = isLength ? millimetersToDisplay(min, workspace) : min;
  const controlMax = isLength ? millimetersToDisplay(max, workspace) : max;
  const controlStep = isLength ? displayStepFromMillimeters(step, workspace) : step;
  const formatControlValue = (next: number) => isLength && lengthDisplayUnit(workspace).label === "in"
    ? formatFractionalInches(next)
    : formatPropertyNumber(next, accuracy, controlStep);
  const sliderValue = clamp(controlValue, controlMin, controlMax);
  const position = ((sliderValue - controlMin) / Math.max(Number.EPSILON, controlMax - controlMin)) * 100;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(formatControlValue(controlValue));
  const unit = isLength ? lengthDisplayUnit(workspace).label : null;
  const toModelValue = (nextValue: number) => isLength ? displayToMillimeters(nextValue, workspace) : nextValue;
  const commitDraft = () => {
    const next = parseMeasurementInput(draft);
    const finiteNext = Number.isFinite(next) ? next : controlValue;
    const nextModelValue = toModelValue(finiteNext);
    onChange(allowsAboveSliderMax ? Math.max(min, nextModelValue) : clamp(nextModelValue, min, max));
    setEditing(false);
    onInteractionActiveChange?.(false);
  };
  const handleSliderChange = (nextValue: number) => {
    const next = clamp(Number.isFinite(nextValue) ? nextValue : controlMin, controlMin, controlMax);
    onChange(clamp(toModelValue(next), min, max));
    setDraft(formatControlValue(next));
  };
  return (
    <label className="range-property" style={{ "--slider-pos": `${position}%` } as CSSProperties}>
      <span className="range-property-header">
        <span className="range-property-name">{label}</span>
        <span className="range-value-control">
          <input
            type="text"
            value={editing ? draft : formatControlValue(controlValue)}
            disabled={disabled}
            inputMode={unit === "in" ? "text" : "decimal"}
            onFocus={() => {
              onInteractionActiveChange?.(true);
              setDraft(formatControlValue(controlValue));
              setEditing(true);
            }}
            onChange={(event) => setDraft(event.currentTarget.value)}
            onBlur={commitDraft}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.currentTarget.blur();
              } else if (event.key === "Escape") {
                setDraft(formatControlValue(controlValue));
                setEditing(false);
              }
            }}
          />
          {unit ? <span className="range-value-unit">{unit}</span> : null}
        </span>
      </span>
      <div className="range-control">
        <input
          type="range"
          min={controlMin}
          max={controlMax}
          step={controlStep}
          value={sliderValue}
          disabled={disabled}
          onFocus={() => onInteractionActiveChange?.(true)}
          onBlur={() => onInteractionActiveChange?.(false)}
          onPointerDown={() => onInteractionActiveChange?.(true)}
          onPointerUp={() => onInteractionActiveChange?.(false)}
          onPointerCancel={() => onInteractionActiveChange?.(false)}
          onChange={(event) => handleSliderChange(Number(event.currentTarget.value))}
        />
      </div>
    </label>
  );
}

function TextProperty({ label, value, disabled, onChange, onInteractionActiveChange, maxLength = 24, validate }: TextPropertyConfig & { disabled?: boolean; onInteractionActiveChange?: (active: boolean) => void }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const error = validate?.(draft) ?? "";
  return (
    <label className="text-property">
      <span>{label}</span>
      <input
        type="text"
        value={validate ? draft : value}
        disabled={disabled}
        maxLength={maxLength}
        aria-invalid={Boolean(error)}
        onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }}
        spellCheck={false}
        onFocus={() => onInteractionActiveChange?.(true)}
        onBlur={() => onInteractionActiveChange?.(false)}
        onChange={(event) => { const next = event.currentTarget.value; setDraft(next); if (!validate?.(next)) onChange(next); }}
      />
      {error ? <small role="alert">{error}</small> : null}
    </label>
  );
}

function SelectProperty({ label, value, options, disabled, onChange }: SelectPropertyConfig & { disabled?: boolean }) {
  return (
    <label className="select-property">
      <span>{label}</span>
      <select value={value} disabled={disabled} onChange={(event) => onChange(event.currentTarget.value)}>
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    </label>
  );
}

function GearTypePreview({ type }: { type: GearType }) {
  return <img src={`assets/sketchforge/gear-types/${type}.png`} alt="" aria-hidden="true" />;
}

function GearTypeSelector({ value, disabled, onChange }: { value: GearType; disabled?: boolean; onChange: (value: GearType) => void }) {
  return (
    <div className="gear-type-property" role="group" aria-label="Gear type">
      <span>Gear Type</span>
      <div className="gear-type-options">
        {GEAR_TYPE_OPTIONS.map((option) => (
          <button
            key={option.value}
            className={value === option.value ? "selected" : ""}
            type="button"
            disabled={disabled}
            aria-pressed={value === option.value}
            onClick={() => onChange(option.value)}
          >
            <GearTypePreview type={option.value} />
            <span>{option.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

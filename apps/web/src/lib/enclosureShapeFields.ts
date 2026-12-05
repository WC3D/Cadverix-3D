import type { EnclosureShapeFields } from "@/types/sketchforge";

export const ENCLOSURE_NUMERIC_LIMITS = {
  skadisClearance: [0, 1], skadisFillet: [0, 2],
  latchWidth: [6, 30], latchGrip: [0.05, 1], latchSpacing: [0, 80],
  screwBossHole: [0.01, 500], screwBossHoleDepth: [0.01, 500],
  ribThickness: [0.2, 500], ribFootThickness: [0.2, 50],
  snapFitThickness: [0.01, 20], snapFitUndercut: [0.01, 10], snapFitClearance: [0, 2],
  snapFitLeadAngle: [10, 60], snapFitRetainAngle: [30, 90], snapFitFoot: [0.01, 50], portClearance: [0, 2],
} as const;
export const ENCLOSURE_ENUM_VALUES = {
  latchPart: ["both", "pins", "clip"],
  screwBossFastener: ["insert", "selfTapping", "custom"], screwBossSize: ["M2", "M2.5", "M3", "M4", "M5"],
  snapFitPart: ["both", "hook", "catch"], ribStyle: ["straight", "gusset"], ribTop: ["flat", "round", "chamfer"],
  portProfile: ["rounded", "hdmi", "miniHdmi", "microHdmi", "displayPort", "miniDisplayPort"],
} as const;

export function enclosureShapeFields(shape: EnclosureShapeFields): EnclosureShapeFields {
  return {
    skadisClearance: shape.skadisClearance, skadisFillet: shape.skadisFillet,
    latchPart: shape.latchPart, latchWidth: shape.latchWidth, latchGrip: shape.latchGrip, latchSpacing: shape.latchSpacing,
    screwBossFastener: shape.screwBossFastener, screwBossSize: shape.screwBossSize,
    screwBossHole: shape.screwBossHole, screwBossHoleDepth: shape.screwBossHoleDepth,
    snapFitPart: shape.snapFitPart, snapFitThickness: shape.snapFitThickness, snapFitUndercut: shape.snapFitUndercut,
    snapFitClearance: shape.snapFitClearance, snapFitLeadAngle: shape.snapFitLeadAngle,
    snapFitRetainAngle: shape.snapFitRetainAngle, snapFitFoot: shape.snapFitFoot,
    ribStyle: shape.ribStyle, ribTop: shape.ribTop, portProfile: shape.portProfile, portClearance: shape.portClearance,
    ribFoot: shape.ribFoot, ribThickness: shape.ribThickness, ribFootThickness: shape.ribFootThickness,
  };
}

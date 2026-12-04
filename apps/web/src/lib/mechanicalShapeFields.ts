import type { MechanicalShapeFields } from "@/types/sketchforge";

export const MECHANICAL_NUMERIC_LIMITS = {
  hirthSteepFlank: [0, 89],
  curvedConeTop: [0, 1], curvedConeBend: [-1, 1],
  pulleyBeltWidth: [1, 100], pulleyFlange: [0, 10], pulleyFlangeRise: [0.5, 20],
  pulleyHubHeight: [0, 100], pulleyHubDiameter: [0.1, 200],
  knurlCount: [6, 120], knurlDepth: [0.01, 100], knurlAngle: [10, 60], knurlChamfer: [0, 500],
} as const;
export function mechanicalShapeFields(shape: MechanicalShapeFields): MechanicalShapeFields {
  return {
    hirthSteepFlank: shape.hirthSteepFlank, hirthReverse: shape.hirthReverse,
    curvedConeTop: shape.curvedConeTop, curvedConeBend: shape.curvedConeBend,
    pulleyBeltWidth: shape.pulleyBeltWidth, pulleyFlange: shape.pulleyFlange, pulleyFlangeRise: shape.pulleyFlangeRise,
    pulleyHubHeight: shape.pulleyHubHeight, pulleyHubDiameter: shape.pulleyHubDiameter,
    knurlPattern: shape.knurlPattern, knurlCount: shape.knurlCount, knurlDepth: shape.knurlDepth,
    knurlAngle: shape.knurlAngle, knurlChamfer: shape.knurlChamfer,
  };
}

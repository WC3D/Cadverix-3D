import { createLocalId } from "@/lib/localIds";
import type { WorkplaneShape } from "@/types/sketchforge";
import { pulleyFootprint, pulleyMeasures } from "@/lib/pulleySettings";
import { practicalShapeDimensions } from "@/lib/practicalShapeSettings";
import { skadisSettings } from "@/lib/mountingGenerators";
import { printedLabelTextError } from "@/lib/printedLabelPlans";

export function normalizeDegrees(value: number) {
  return ((value % 360) + 360) % 360;
}

export function cleanRotationDegrees(value: number, precision = 1) {
  if (!Number.isFinite(value)) {
    return 0;
  }
  const normalized = normalizeDegrees(value);
  const rounded = Number(normalized.toFixed(precision));
  const zeroThreshold = precision <= 1 ? 0.5 : 0.05;
  if (rounded < zeroThreshold || rounded >= 360 - zeroThreshold || Object.is(rounded, -0)) {
    return 0;
  }
  return rounded;
}

export function cleanNearZero(value: number, epsilon = 0.005) {
  return Math.abs(value) < epsilon ? 0 : value;
}

export function shapeTransformShouldRemainEditable(shape: WorkplaneShape) {
  return shape.kind === "text" || Boolean(shape.groupedShapes?.length);
}

export function cloneWorkplaneShapeTreeWithFreshIds(shape: WorkplaneShape, suffix: string): WorkplaneShape {
  return {
    ...shape,
    id: createLocalId(`${shape.id}-${suffix}`),
    groupedShapes: shape.groupedShapes?.map((child) => cloneWorkplaneShapeTreeWithFreshIds(child, suffix)),
    sculptSource: shape.sculptSource ? cloneWorkplaneShapeTreeWithFreshIds(shape.sculptSource, suffix) : undefined,
  };
}

export function shapeWidth(shape: WorkplaneShape) {
  return shape.width ?? shape.size;
}

export function shapeDepth(shape: WorkplaneShape) {
  return shape.depth ?? shape.size;
}

export function normalizeTaperScale(value?: number) {
  if (!Number.isFinite(value)) return 1;
  return Math.min(3, Math.max(0.05, value as number));
}

function positiveTaperDimension(value: number | undefined, fallback: number) {
  if (!Number.isFinite(value)) return fallback;
  return Math.max(0.01, value as number);
}

export function shapeTaperDimensions(shape: WorkplaneShape) {
  const width = shapeWidth(shape);
  const depth = shapeDepth(shape);
  return {
    topWidth: positiveTaperDimension(shape.taperTopWidth, width * normalizeTaperScale(shape.taperTopScale)),
    topDepth: positiveTaperDimension(shape.taperTopDepth, depth * normalizeTaperScale(shape.taperTopScale)),
    bottomWidth: positiveTaperDimension(shape.taperBottomWidth, width * normalizeTaperScale(shape.taperBottomScale)),
    bottomDepth: positiveTaperDimension(shape.taperBottomDepth, depth * normalizeTaperScale(shape.taperBottomScale)),
  };
}

export function shapeHasTaper(shape: WorkplaneShape) {
  if (["gear", "screw", "washer", "nut", "pulley", "gridfinity", "hinge", "ruler", "flatSpring"].includes(shape.kind) || shape.kind === "cylinder" && shape.threadMode !== undefined && shape.threadMode !== "none") return false;
  const width = shapeWidth(shape);
  const depth = shapeDepth(shape);
  const taper = shapeTaperDimensions(shape);
  return Math.abs(taper.topWidth - width) > 1e-6 || Math.abs(taper.topDepth - depth) > 1e-6 || Math.abs(taper.bottomWidth - width) > 1e-6 || Math.abs(taper.bottomDepth - depth) > 1e-6;
}

export function shapeOverallFootprintDimensions(shape: WorkplaneShape) {
  if (!shapeHasTaper(shape)) {
    return { width: shapeWidth(shape), depth: shapeDepth(shape) };
  }
  const taper = shapeTaperDimensions(shape);
  return {
    width: Math.max(taper.topWidth, taper.bottomWidth),
    depth: Math.max(taper.topDepth, taper.bottomDepth),
  };
}

export function shapeTaperScaleAt(shape: WorkplaneShape, normalizedHeight: number, axis: "width" | "depth" = "width") {
  if (["gear", "screw", "washer", "nut", "pulley"].includes(shape.kind) || shape.kind === "cylinder" && shape.threadMode !== undefined && shape.threadMode !== "none") return 1;
  const taper = shapeTaperDimensions(shape);
  const base = axis === "width" ? shapeWidth(shape) : shapeDepth(shape);
  const bottom = axis === "width" ? taper.bottomWidth : taper.bottomDepth;
  const top = axis === "width" ? taper.topWidth : taper.topDepth;
  const t = Math.min(1, Math.max(0, Number.isFinite(normalizedHeight) ? normalizedHeight : 0));
  return (bottom + (top - bottom) * t) / Math.max(0.01, base);
}

export function meshYawDegrees(shape: WorkplaneShape) {
  const isRoundPrimitive = !shape.importedMesh && (shape.kind === "cylinder" || shape.kind === "cone");
  const isCircular = Math.abs(shapeWidth(shape) - shapeDepth(shape)) < 0.0005;
  if (!isRoundPrimitive || !isCircular) {
    return shape.rotation;
  }

  // A tessellated circular primitive is only invariant by one whole side step.
  // Preserve the remaining yaw so low-sided cylinders (for example a triangular
  // prism) are baked and used in booleans at the same angle shown in the viewport.
  const sides = Math.max(3, Math.round(shape.sides ?? 96));
  const sideStep = 360 / sides;
  const normalized = normalizeDegrees(shape.rotation);
  const equivalentYaw = normalized - Math.round(normalized / sideStep) * sideStep;
  return Math.abs(equivalentYaw) < 1e-9 ? 0 : equivalentYaw;
}

function edgeTreatmentPreserveZone(shape: WorkplaneShape): number {
  const own = Math.max(...(shape.edgeTreatments ?? []).map((feature) => feature.amount), 0);
  const child = Math.max(...(shape.groupedShapes ?? []).map(edgeTreatmentPreserveZone), 0);
  return Math.max(own, child);
}

export function preservesEdgeTreatmentSize(shape: WorkplaneShape) {
  return shape.edgeResizeMode === "preserve" && Boolean(shape.importedMesh && edgeTreatmentPreserveZone(shape) > 0);
}

function edgePreservedCoordinate(value: number, baseSize: number, targetSize: number, centered: boolean, requestedZone: number) {
  const oldMin = centered ? -baseSize / 2 : 0;
  const oldMax = oldMin + baseSize;
  const newMin = centered ? -targetSize / 2 : 0;
  const zone = Math.max(0, Math.min(requestedZone, baseSize / 2, targetSize / 2));
  if (zone <= 1e-6 || Math.abs(baseSize - targetSize) <= 1e-9) {
    return newMin + (value - oldMin) * targetSize / Math.max(0.001, baseSize);
  }
  const distanceFromMin = value - oldMin;
  const distanceFromMax = oldMax - value;
  if (distanceFromMin <= zone) return newMin + distanceFromMin;
  if (distanceFromMax <= zone) return newMin + targetSize - distanceFromMax;
  const oldInterior = Math.max(1e-6, baseSize - zone * 2);
  const newInterior = Math.max(0, targetSize - zone * 2);
  return newMin + zone + (distanceFromMin - zone) * newInterior / oldInterior;
}

export function resizedImportedCoordinates(shape: WorkplaneShape, sourcePositions: number[]) {
  const mesh = shape.importedMesh;
  if (!mesh) return [];
  const width = shapeWidth(shape);
  const depth = shapeDepth(shape);
  const height = shape.height;
  const preserve = preservesEdgeTreatmentSize(shape);
  const zone = preserve ? edgeTreatmentPreserveZone(shape) : 0;
  const positions = new Array<number>(sourcePositions.length);
  for (let index = 0; index + 2 < sourcePositions.length; index += 3) {
    if (preserve) {
      positions[index] = edgePreservedCoordinate(sourcePositions[index], mesh.baseWidth, width, true, zone);
      positions[index + 1] = edgePreservedCoordinate(sourcePositions[index + 1], mesh.baseHeight, height, false, zone);
      positions[index + 2] = edgePreservedCoordinate(sourcePositions[index + 2], mesh.baseDepth, depth, true, zone);
    } else {
      positions[index] = sourcePositions[index] * width / Math.max(0.001, mesh.baseWidth);
      positions[index + 1] = sourcePositions[index + 1] * height / Math.max(0.001, mesh.baseHeight);
      positions[index + 2] = sourcePositions[index + 2] * depth / Math.max(0.001, mesh.baseDepth);
    }
  }
  return positions;
}

export function resizedImportedMeshPositions(shape: WorkplaneShape) {
  return shape.importedMesh ? resizedImportedCoordinates(shape, shape.importedMesh.positions) : [];
}

export function resizedShapeSize(width: number, depth: number) {
  return Math.max(width, depth);
}

export function proportionalResizeScale(startWidth: number, startDepth: number, nextWidth: number, nextDepth: number) {
  const widthScale = nextWidth / Math.max(0.001, startWidth);
  const depthScale = nextDepth / Math.max(0.001, startDepth);
  if (!Number.isFinite(widthScale) || !Number.isFinite(depthScale)) {
    return 1;
  }
  return Math.abs(widthScale - 1) >= Math.abs(depthScale - 1) ? widthScale : depthScale;
}

export function fallbackSolidColor(shape: WorkplaneShape) {
  if (shape.sketchOperation === "revolve") return "#78b96b";
  if (shape.kind === "cylinder") return "#d97813";
  if (shape.kind === "sphere") return "#0098c7";
  if (shape.kind === "cone") return "#6e2786";
  if (shape.kind === "pyramid") return "#f2cf10";
  if (shape.kind === "gear") return "#6f7f8d";
  return "#d41721";
}

export function withHoleMode(shape: WorkplaneShape, hole: boolean, parentColor?: string): WorkplaneShape {
  const color = parentColor ?? shape.color;
  return {
    ...shape,
    hole,
    color,
    groupedShapes: shape.groupedShapes?.map((child) => withHoleMode(child, hole, parentColor)),
  };
}

export function mirrorSign(value?: boolean) {
  return value ? -1 : 1;
}

export function mirroredAxisCount(shape: WorkplaneShape) {
  return [shape.mirrorX, shape.mirrorY, shape.mirrorZ].filter(Boolean).length;
}

export function canonicalizeShape(shape: WorkplaneShape): WorkplaneShape {
  if (shape.kind === "rib" && shape.ribFoot && shape.ribStyle === "gusset") throw new Error("Gusset feet are not supported; use a straight rib foot or a separate base plate");
  if (shape.kind === "tag" || shape.kind === "qrCode") {
    const error = printedLabelTextError(shape.kind, shape.text ?? (shape.kind === "tag" ? "NAME" : "https://example.com"));
    if (error) throw new Error(error);
  }
  const next: WorkplaneShape = {
    ...shape,
    rotation: cleanRotationDegrees(shape.rotation ?? 0),
    rotationX: cleanRotationDegrees(shape.rotationX ?? 0),
    rotationZ: cleanRotationDegrees(shape.rotationZ ?? 0),
    mirrorX: shape.mirrorX || undefined,
    mirrorY: shape.mirrorY || undefined,
    mirrorZ: shape.mirrorZ || undefined,
  };
  if (shape.kind === "pulley" && !shape.importedMesh) {
    const m = pulleyMeasures(shape);
    Object.assign(next, pulleyFootprint(shape), { teeth: m.teeth, pulleyBeltWidth: m.beltWidth });
  }
  if (shape.kind === "knurl" && !shape.importedMesh) {
    next.width = Math.min(500, Math.max(1, shape.width)); next.depth = Math.min(500, Math.max(1, shape.depth));
    next.height = Math.min(500, Math.max(0.1, shape.height)); next.size = Math.max(next.width, next.depth);
  }
  Object.assign(next, practicalShapeDimensions(shape));
  if (shape.kind === "skadis" && !shape.importedMesh) {
    const m = skadisSettings(shape);
    Object.assign(next, { width: m.width, depth: m.depth, height: m.height, size: Math.max(m.width, m.depth) });
  }
  if (shape.groupedShapes) {
    const children = shape.groupedShapes.map(canonicalizeShape);
    next.groupedShapes = children.every((child, index) => child === shape.groupedShapes![index]) ? shape.groupedShapes : children;
  }
  if (shape.sketchRevolve) {
    next.sketchRevolve = {
      startAngle: shape.sketchRevolve.startAngle,
      sweepAngle: shape.sketchRevolve.sweepAngle,
      sides: shape.sketchRevolve.sides,
      quality: shape.sketchRevolve.quality,
    };
    if (Object.keys(shape.sketchRevolve).every((key) => key in next.sketchRevolve!)) next.sketchRevolve = shape.sketchRevolve;
  }
  if (shape.edgeTreatmentHistory) {
    const history = shape.edgeTreatmentHistory.map((entry) => {
      const before = canonicalizeShape(entry.before);
      return before === entry.before ? entry : { ...entry, before };
    });
    next.edgeTreatmentHistory = history.every((entry, index) => entry === shape.edgeTreatmentHistory![index]) ? shape.edgeTreatmentHistory : history;
  }
  if (shape.sculptSource) next.sculptSource = canonicalizeShape(shape.sculptSource);
  // Preserve immutable resource identity when normalization has nothing to do.
  return (Object.keys(next) as Array<keyof WorkplaneShape>).every((key) => next[key] === shape[key]) ? shape : next;
}

export function isReferenceShape(shape: WorkplaneShape) {
  return shape.kind === "constructionPlane" || shape.kind === "sketchProfile";
}

export function workplaneShapesEqual(a: WorkplaneShape, b: WorkplaneShape) {
  return (
    a.id === b.id &&
    a.name === b.name &&
    a.kind === b.kind &&
    a.color === b.color &&
    a.hole === b.hole &&
    a.x === b.x &&
    a.z === b.z &&
    a.elevation === b.elevation &&
    a.size === b.size &&
    a.width === b.width &&
    a.depth === b.depth &&
    a.height === b.height &&
    a.rotation === b.rotation &&
    a.rotationX === b.rotationX &&
    a.rotationZ === b.rotationZ &&
    (a.rotationPivot === b.rotationPivot || Boolean(a.rotationPivot && b.rotationPivot && a.rotationPivot.every((value, index) => value === b.rotationPivot![index]))) &&
    a.mirrorX === b.mirrorX &&
    a.mirrorY === b.mirrorY &&
    a.mirrorZ === b.mirrorZ &&
    a.radius === b.radius &&
    a.steps === b.steps &&
    a.sides === b.sides &&
    a.bevel === b.bevel &&
    a.segments === b.segments &&
    a.topRadius === b.topRadius &&
    a.baseRadius === b.baseRadius &&
    a.taperTopWidth === b.taperTopWidth &&
    a.taperTopDepth === b.taperTopDepth &&
    a.taperBottomWidth === b.taperBottomWidth &&
    a.taperBottomDepth === b.taperBottomDepth &&
    a.taperTopScale === b.taperTopScale &&
    a.taperBottomScale === b.taperBottomScale &&
    a.teeth === b.teeth &&
    a.toothSize === b.toothSize &&
    a.toothWidth === b.toothWidth &&
    a.centerHoleSize === b.centerHoleSize &&
    a.gearType === b.gearType &&
    a.helixAngle === b.helixAngle &&
    a.helixQuality === b.helixQuality &&
    a.threadMode === b.threadMode &&
    a.threadFamily === b.threadFamily &&
    a.threadPreset === b.threadPreset &&
    a.threadPitch === b.threadPitch &&
    a.threadDepth === b.threadDepth &&
    a.threadHandedness === b.threadHandedness &&
    a.threadQuality === b.threadQuality &&
    a.boreDiameter === b.boreDiameter &&
    a.shaftDiameter === b.shaftDiameter &&
    a.headHeight === b.headHeight &&
    a.cornerFillet === b.cornerFillet &&
    a.topBottomFillet === b.topBottomFillet &&
    a.roundedBoxQuality === b.roundedBoxQuality &&
    a.starPoints === b.starPoints &&
    a.starInnerSize === b.starInnerSize &&
    a.starOuterFillet === b.starOuterFillet &&
    a.starInnerFillet === b.starInnerFillet &&
    a.starQuality === b.starQuality &&
    a.heartTipFillet === b.heartTipFillet &&
    a.heartQuality === b.heartQuality &&
    a.crescentThickness === b.crescentThickness &&
    a.crescentTipFillet === b.crescentTipFillet &&
    a.crescentQuality === b.crescentQuality &&
    a.screwHoleShaft === b.screwHoleShaft &&
    a.screwHoleHeadDepth === b.screwHoleHeadDepth &&
    a.screwHoleAngle === b.screwHoleAngle &&
    a.dovetailNeckWidth === b.dovetailNeckWidth &&
    a.dovetailClearance === b.dovetailClearance &&
    a.screwBossFastener === b.screwBossFastener && a.screwBossSize === b.screwBossSize &&
    a.screwBossHole === b.screwBossHole && a.screwBossHoleDepth === b.screwBossHoleDepth &&
    a.snapFitPart === b.snapFitPart && a.snapFitThickness === b.snapFitThickness &&
    a.snapFitUndercut === b.snapFitUndercut && a.snapFitClearance === b.snapFitClearance &&
    a.snapFitLeadAngle === b.snapFitLeadAngle && a.snapFitRetainAngle === b.snapFitRetainAngle &&
    a.snapFitFoot === b.snapFitFoot && a.ribStyle === b.ribStyle && a.ribTop === b.ribTop &&
    a.ribFoot === b.ribFoot && a.ribThickness === b.ribThickness && a.ribFootThickness === b.ribFootThickness &&
    a.skadisClearance === b.skadisClearance && a.skadisFillet === b.skadisFillet &&
    a.latchPart === b.latchPart && a.latchWidth === b.latchWidth && a.latchGrip === b.latchGrip && a.latchSpacing === b.latchSpacing &&
    a.loftBottom === b.loftBottom && a.loftTop === b.loftTop && a.loftTopWidth === b.loftTopWidth && a.loftTopDepth === b.loftTopDepth &&
    a.vaseNeckRatio === b.vaseNeckRatio && a.vaseWall === b.vaseWall && a.vaseBase === b.vaseBase &&
    a.tagIcon === b.tagIcon &&
    a.gridfinityCompartmentsX === b.gridfinityCompartmentsX && a.gridfinityCompartmentsZ === b.gridfinityCompartmentsZ &&
    a.hingeScrewHoles === b.hingeScrewHoles && a.hingeScrewDiameter === b.hingeScrewDiameter &&
    a.hirthSteepFlank === b.hirthSteepFlank && a.hirthReverse === b.hirthReverse &&
    a.portProfile === b.portProfile && a.portClearance === b.portClearance &&
    a.pulleyBeltWidth === b.pulleyBeltWidth && a.pulleyFlange === b.pulleyFlange && a.pulleyFlangeRise === b.pulleyFlangeRise &&
    a.pulleyHubHeight === b.pulleyHubHeight && a.pulleyHubDiameter === b.pulleyHubDiameter &&
    a.knurlPattern === b.knurlPattern && a.knurlCount === b.knurlCount && a.knurlDepth === b.knurlDepth &&
    a.knurlAngle === b.knurlAngle && a.knurlChamfer === b.knurlChamfer &&
    a.curvedConeTop === b.curvedConeTop && a.curvedConeBend === b.curvedConeBend &&
    a.gridfinityType === b.gridfinityType && a.gridfinityLip === b.gridfinityLip && a.gridfinityMagnets === b.gridfinityMagnets && a.gridfinityWallThickness === b.gridfinityWallThickness &&
    a.hingeKnuckles === b.hingeKnuckles && a.hingePinDiameter === b.hingePinDiameter && a.hingeLeafThickness === b.hingeLeafThickness && a.hingeClearance === b.hingeClearance &&
    a.springTurns === b.springTurns &&
    a.springWire === b.springWire &&
    a.springQuality === b.springQuality &&
    a.honeycombCellSize === b.honeycombCellSize &&
    a.honeycombWallThickness === b.honeycombWallThickness &&
    a.honeycombFrameWidth === b.honeycombFrameWidth &&
    a.bentTubeSize === b.bentTubeSize &&
    a.bentTubeWall === b.bentTubeWall &&
    a.bentTubeQuality === b.bentTubeQuality &&
    JSON.stringify(a.bentTubeSegments) === JSON.stringify(b.bentTubeSegments) &&
    a.text === b.text &&
    a.font === b.font &&
    a.importedMesh === b.importedMesh &&
    a.imagePlate === b.imagePlate &&
    a.sketchProfile === b.sketchProfile &&
    a.sketchFeature === b.sketchFeature &&
    a.constructionPlane === b.constructionPlane &&
    a.sketchPlane === b.sketchPlane &&
    a.sketchOperation === b.sketchOperation &&
    a.sketchRevolve === b.sketchRevolve &&
    a.sculpted === b.sculpted &&
    a.sculptSource === b.sculptSource &&
    a.disabledFeatures === b.disabledFeatures &&
    a.edgeTreatments === b.edgeTreatments &&
    a.edgeTreatmentHistory === b.edgeTreatmentHistory &&
    a.cadDisplayEdges === b.cadDisplayEdges &&
    a.cadDisplayEdgesVersion === b.cadDisplayEdgesVersion &&
    a.edgeResizeMode === b.edgeResizeMode &&
    a.cadBrep === b.cadBrep &&
    a.cadBrepFrame === b.cadBrepFrame &&
    a.cadPrimitiveFrame === b.cadPrimitiveFrame &&
    a.groupedShapes === b.groupedShapes &&
    a.groupedBaseWidth === b.groupedBaseWidth &&
    a.groupedBaseDepth === b.groupedBaseDepth &&
    a.groupedBaseHeight === b.groupedBaseHeight &&
    a.groupOperation === b.groupOperation &&
    a.locked === b.locked &&
    a.hidden === b.hidden
  );
}

export function serializeShapesForSync(shapes: WorkplaneShape[]) {
  return JSON.stringify(shapes.map(canonicalizeShape));
}

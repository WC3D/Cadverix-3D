import { createLocalId } from "@/lib/localIds";
import type { SketchPoint, SketchProfile, SketchSegment } from "@/types/sketchforge";

const CIRCLE_BEZIER_KAPPA = 0.5522847498307936;

// Existing sketches store circles as four cubic quarters, including rotated and mirrored copies.
export function sketchCircles(profile: SketchProfile) {
  const points = new Map(profile.points.map(p => [p.id, p]));
  const outgoing = new Map(profile.segments.filter(s => s.kind === "bezier" && !s.projectionId).map(s => [s.startId, s]));
  const circles = new Map<string, { center: { x: number; z: number }; diameter: number; segments: SketchSegment[]; points: SketchPoint[] }>();
  for (const first of outgoing.values()) {
    if (circles.has(first.id)) continue;
    const segments = [first];
    while (segments.length < 4) {
      const next = outgoing.get(segments.at(-1)!.endId);
      if (!next || segments.includes(next)) break;
      segments.push(next);
    }
    if (segments.length !== 4 || segments[3].endId !== first.startId) continue;
    const ring = segments.map(s => points.get(s.startId)).filter((p): p is SketchPoint => !!p && !p.projectionId);
    if (ring.length !== 4) continue;
    const [a, b, c] = ring;
    const center = { x: (a.x + c.x) / 2, z: (a.z + c.z) / 2 };
    const diameter = Math.hypot(a.x - c.x, a.z - c.z);
    if (diameter < 1e-6) continue;
    const sign = Math.sign((a.x - center.x) * (b.z - center.z) - (a.z - center.z) * (b.x - center.x));
    const close = (p: { x: number; z: number } | undefined, x: number, z: number) =>
      p && Math.hypot(p.x - x, p.z - z) < diameter * 1e-5;
    if (!sign || !ring.every((p, i) => {
      const dx = sign * (center.z - p.z), dz = sign * (p.x - center.x);
      return close(ring[(i + 1) % 4], center.x + dx, center.z + dz)
        && close(p.handleOut, p.x + dx * CIRCLE_BEZIER_KAPPA, p.z + dz * CIRCLE_BEZIER_KAPPA)
        && close(p.handleIn, p.x - dx * CIRCLE_BEZIER_KAPPA, p.z - dz * CIRCLE_BEZIER_KAPPA);
    })) continue;
    const circle = { center, diameter, segments, points: ring };
    segments.forEach(s => circles.set(s.id, circle));
  }
  return circles;
}

export function circleFromPoints(
  mode: "center-radius" | "diameter",
  first: { x: number; z: number },
  second: { x: number; z: number },
) {
  const center = mode === "center-radius"
    ? first
    : { x: (first.x + second.x) / 2, z: (first.z + second.z) / 2 };
  const radius = Math.hypot(second.x - first.x, second.z - first.z) / (mode === "center-radius" ? 1 : 2);
  return { center, radius };
}

export function circleSketchGeometry(
  center: { x: number; z: number },
  radius: number,
  createId: (prefix: string) => string = createLocalId,
): { points: SketchPoint[]; segments: SketchSegment[] } {
  const handleOffset = radius * CIRCLE_BEZIER_KAPPA;
  const pointIds = Array.from({ length: 4 }, () => createId("sketch-point"));
  const points: SketchPoint[] = [
    {
      id: pointIds[0],
      x: center.x + radius,
      z: center.z,
      handleIn: { x: center.x + radius, z: center.z - handleOffset },
      handleOut: { x: center.x + radius, z: center.z + handleOffset },
      mode: "smooth",
    },
    {
      id: pointIds[1],
      x: center.x,
      z: center.z + radius,
      handleIn: { x: center.x + handleOffset, z: center.z + radius },
      handleOut: { x: center.x - handleOffset, z: center.z + radius },
      mode: "smooth",
    },
    {
      id: pointIds[2],
      x: center.x - radius,
      z: center.z,
      handleIn: { x: center.x - radius, z: center.z + handleOffset },
      handleOut: { x: center.x - radius, z: center.z - handleOffset },
      mode: "smooth",
    },
    {
      id: pointIds[3],
      x: center.x,
      z: center.z - radius,
      handleIn: { x: center.x - handleOffset, z: center.z - radius },
      handleOut: { x: center.x + handleOffset, z: center.z - radius },
      mode: "smooth",
    },
  ];
  const segments: SketchSegment[] = pointIds.map((startId, index) => ({
    id: createId("sketch-segment"),
    startId,
    endId: pointIds[(index + 1) % pointIds.length],
    kind: "bezier",
  }));
  return { points, segments };
}

// Equal-gap behavior adapted from henmedia/layerling (AGPL-3.0), 17ccd2a1, alignDistribute.ts.
export type DistributionMember = { id: string; min: number; max: number; fixed: boolean };
export const DISTRIBUTION_EPSILON = 0.0005;

export function equalGapOffsets(members: DistributionMember[]) {
  const offsets = new Map<string, number>();
  const blocked = (problem: string) => ({ offsets: new Map<string, number>(), problem });
  if (members.length < 3) return blocked("Select at least three shapes for equal gaps");
  if (members.some(({ min, max }) => !Number.isFinite(min) || !Number.isFinite(max) || max < min)) {
    return blocked("Cannot distribute shapes with invalid bounds");
  }
  // shortcut: one row between the outer parts; add board/row detection when those workflows are needed.
  const sorted = [...members].sort((a, b) => a.min - b.min || a.max - b.max || a.id.localeCompare(b.id));
  const first = sorted[0], last = sorted[sorted.length - 1];
  const widths = sorted.reduce((sum, member) => sum + member.max - member.min, 0);
  const gap = (last.max - first.min - widths) / (sorted.length - 1);
  if (gap < 0) return blocked("Not enough room between the outer shapes for equal gaps");
  let cursor = first.max + gap;
  for (const member of sorted.slice(1, -1)) {
    const delta = cursor - member.min;
    if (Math.abs(delta) > DISTRIBUTION_EPSILON) {
      if (member.fixed) return blocked("A locked shape or anchor between the outer shapes prevents equal gaps");
      offsets.set(member.id, delta);
    }
    cursor += member.max - member.min + gap;
  }
  return { offsets, problem: null };
}

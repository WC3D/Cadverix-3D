import { describe, expect, it } from "vitest";
import { equalGapOffsets, type DistributionMember } from "@/lib/alignDistribute";

const part = (id: string, min: number, max: number, fixed = false): DistributionMember => ({ id, min, max, fixed });

describe("equal-gap distribution", () => {
  it("uses edge gaps, not centers, and leaves the outer parts fixed", () => {
    const members = [part("last", 90, 110), part("first", -10, 10), part("middle", 25, 35)];
    const original = structuredClone(members);
    const result = equalGapOffsets(members);
    expect(result.problem).toBeNull();
    expect([...result.offsets]).toEqual([["middle", 20]]);
    expect(members).toEqual(original);
  });

  it("moves several differently-sized parts and is idempotent", () => {
    const members = [part("a", -50, -40), part("b", -35, -15), part("c", 0, 5), part("d", 40, 55)];
    const result = equalGapOffsets(members);
    const placed = members.map((member) => {
      const offset = result.offsets.get(member.id) ?? 0;
      return { ...member, min: member.min + offset, max: member.max + offset };
    });
    const gaps = placed.slice(1).map((member, index) => member.min - placed[index].max);
    for (const gap of gaps) expect(gap).toBeCloseTo(55 / 3);
    expect(equalGapOffsets(placed).offsets.size).toBe(0);
  });

  it("allows locked or anchored endpoints and already-positioned fixed middle parts", () => {
    expect([...equalGapOffsets([part("a", 0, 10, true), part("b", 15, 25), part("c", 40, 50, true)]).offsets]).toEqual([["b", 5]]);
    const result = equalGapOffsets([part("a", 0, 10), part("b", 20, 30, true), part("c", 40, 50)]);
    expect(result.problem).toBeNull();
    expect(result.offsets.size).toBe(0);
  });

  it("rejects the whole operation if an interior locked part or anchor would move", () => {
    const result = equalGapOffsets([part("a", 0, 10), part("b", 11, 21), part("c", 25, 35, true), part("d", 60, 70)]);
    expect(result.problem).toContain("locked shape or anchor");
    expect(result.offsets.size).toBe(0);
  });

  it("supports touching parts but never creates negative gaps", () => {
    expect(equalGapOffsets([part("a", 0, 10), part("b", 5, 15), part("c", 20, 30)]).offsets.get("b")).toBe(5);
    const result = equalGapOffsets([part("a", 0, 20), part("b", 5, 25), part("c", 10, 30)]);
    expect(result.problem).toContain("Not enough room");
    expect(result.offsets.size).toBe(0);
  });

  it("rejects too few parts and invalid bounds without moving anything", () => {
    for (const members of [[], [part("a", 0, 10), part("b", 20, 30)],
      [part("a", 0, 10), part("b", NaN, 20), part("c", 30, 40)],
      [part("a", 0, 10), part("b", 20, Infinity), part("c", 30, 40)],
      [part("a", 0, 10), part("b", 20, 15), part("c", 30, 40)]]) {
      expect(equalGapOffsets(members).problem).not.toBeNull();
      expect(equalGapOffsets(members).offsets.size).toBe(0);
    }
  });
});

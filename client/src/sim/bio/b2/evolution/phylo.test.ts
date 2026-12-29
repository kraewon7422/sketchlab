import { describe, expect, it } from "vitest";
import { leafOrder, pDistanceCounts, SAMPLE_SEQS, upgma } from "./phylo";

describe("UPGMA", () => {
  // Wikipedia "UPGMA" worked example
  const D = [
    [0, 17, 21, 31, 23],
    [17, 0, 30, 34, 21],
    [21, 30, 0, 28, 39],
    [31, 34, 28, 0, 43],
    [23, 21, 39, 43, 0],
  ];
  const m = upgma(D);
  it("merges in the textbook order with the textbook heights", () => {
    expect([m[0]!.a, m[0]!.b, m[0]!.height]).toEqual([0, 1, 8.5]);
    expect(m[1]!.height).toBeCloseTo(11, 9);
    expect([m[1]!.a, m[1]!.b].sort()).toEqual([4, 5]); // e joins (a,b)
    expect(m[2]!.height).toBeCloseTo(14, 9);
    expect([m[2]!.a, m[2]!.b]).toEqual([2, 3]);
    expect(m[3]!.height).toBeCloseTo(16.5, 9);
  });
  it("leaf order lists every leaf once", () => {
    expect(leafOrder(5, m).sort()).toEqual([0, 1, 2, 3, 4]);
  });
  it("sample sequences put human & chimp together first", () => {
    const mm = upgma(pDistanceCounts(SAMPLE_SEQS));
    expect([mm[0]!.a, mm[0]!.b]).toEqual([0, 1]);
    expect(SAMPLE_SEQS.every((s) => s.length === 20)).toBe(true);
  });
});

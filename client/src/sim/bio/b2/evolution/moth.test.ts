import { describe, expect, it } from "vitest";
import { darkPheno, nextQ, qFromSurvivors, runQ } from "./moth";

describe("peppered moth selection", () => {
  it("sooty bark drives the dark allele towards 1", () => {
    const h = runQ(0.02, 150, 1, 0.6);
    expect(h[h.length - 1]!).toBeGreaterThan(0.95);
  });
  it("pale bark makes the dark allele decline", () => {
    const h = runQ(0.8, 100, 0, 0.6);
    expect(h[h.length - 1]!).toBeLessThan(0.05);
  });
  it("frequencies stay inside [0,1]", () => {
    for (const bg of [0, 0.3, 0.5, 0.8, 1])
      for (const pr of [0, 0.5, 1])
        for (const q of [0, 0.001, 0.5, 0.999, 1]) {
          const n = nextQ(q, bg, pr);
          expect(n).toBeGreaterThanOrEqual(0);
          expect(n).toBeLessThanOrEqual(1);
        }
  });
  it("no predation → Hardy–Weinberg equilibrium (q unchanged)", () => {
    expect(nextQ(0.3, 1, 0)).toBeCloseTo(0.3, 12);
    expect(darkPheno(0.5)).toBeCloseTo(0.75, 12);
  });
  it("survivor counts give the allele frequency of survivors", () => {
    // 아무도 안 먹히면 q 그대로: 검은형 비율 = 1 − p²
    const q = 0.4;
    const n = 10000;
    const d = darkPheno(q) * n;
    expect(qFromSurvivors(q, d, n - d)).toBeCloseTo(q, 9);
  });
});

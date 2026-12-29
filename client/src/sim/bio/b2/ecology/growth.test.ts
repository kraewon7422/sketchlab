import { describe, expect, it } from "vitest";
import { expN, inflectionT, logisticN, logisticRate } from "./growth";

describe("population growth", () => {
  it("logistic tends to K", () => {
    expect(logisticN(10, 0.5, 1000, 60)).toBeCloseTo(1000, 3);
    expect(logisticN(2000, 0.5, 1000, 60)).toBeCloseTo(1000, 3);
  });
  it("max dN/dt at K/2", () => {
    const K = 800;
    let best = 0;
    let at = 0;
    for (let N = 0; N <= K; N += 1) {
      const v = logisticRate(N, 0.3, K);
      if (v > best) {
        best = v;
        at = N;
      }
    }
    expect(at).toBe(K / 2);
    expect(logisticN(10, 0.3, K, inflectionT(10, 0.3, K))).toBeCloseTo(K / 2, 6);
  });
  it("logistic stays below exponential", () => {
    for (let t = 1; t < 30; t++) expect(logisticN(10, 0.4, 500, t)).toBeLessThan(expN(10, 0.4, t));
  });
});

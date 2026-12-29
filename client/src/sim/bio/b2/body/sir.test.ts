import { describe, expect, it } from "vitest";
import { rng } from "../kit";
import { counts, finalSize, herdThreshold, makeAgents, sirOde, stepAgents } from "./sir";

describe("SIR", () => {
  it("final size for R0 = 2 is 0.797", () => {
    expect(finalSize(2)).toBeCloseTo(0.7968, 3);
  });
  it("no epidemic below threshold or above herd immunity", () => {
    expect(finalSize(0.8)).toBe(0);
    expect(herdThreshold(3)).toBeCloseTo(2 / 3, 9);
    expect(finalSize(3, 0.7)).toBe(0);
    expect(finalSize(3, 0.5)).toBeGreaterThan(0.1);
  });
  it("ODE conserves S+I+R and matches the final-size equation", () => {
    const pts = sirOde(2, 7, 0, 600, 1e-5);
    for (const p of pts) expect(p.S + p.I + p.R).toBeCloseTo(1, 6);
    expect(pts[pts.length - 1]!.R).toBeCloseTo(finalSize(2), 2);
  });
  it("agent model keeps the head count and spreads above threshold", () => {
    const r = rng(7);
    const a = makeAgents(300, 0, r, 5);
    for (let k = 0; k < 2000; k++) stepAgents(a, 0.05, 4, 6, r);
    const c = counts(a);
    expect(c[0] + c[1] + c[2] + c[3]).toBe(300);
    expect(c[2]).toBeGreaterThan(100);
  });
});

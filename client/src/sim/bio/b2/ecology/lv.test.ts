import { describe, expect, it } from "vitest";
import { lvEq, lvPeriod, lvRun, lvV } from "./lv";

const p = { a: 1, b: 0.1, g: 1.5, d: 0.075 };

describe("Lotka–Volterra", () => {
  it("conserves V over 10 periods (RK4)", () => {
    const T = lvPeriod(p, 10, 5);
    const r = lvRun(p, 10, 5, 10 * T, 0.002);
    const v0 = lvV(p, 10, 5);
    let worst = 0;
    for (let i = 0; i < r.x.length; i += 50) worst = Math.max(worst, Math.abs(lvV(p, r.x[i]!, r.y[i]!) - v0) / Math.abs(v0));
    expect(worst).toBeLessThan(1e-6);
  });
  it("small-amplitude period ≈ 2π/√(αγ)", () => {
    const [xe, ye] = lvEq(p);
    const T = lvPeriod(p, xe * 1.01, ye);
    expect(T).toBeCloseTo((2 * Math.PI) / Math.sqrt(p.a * p.g), 2);
  });
  it("larger orbits have longer periods", () => {
    const [xe, ye] = lvEq(p);
    expect(lvPeriod(p, xe * 3, ye)).toBeGreaterThan(lvPeriod(p, xe * 1.1, ye));
  });
});

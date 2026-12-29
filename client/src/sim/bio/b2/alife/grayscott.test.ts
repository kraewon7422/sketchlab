import { describe, expect, it } from "vitest";
import { rng } from "../kit";
import { GS_PRESETS, makeGS, seed, stepGS } from "./grayscott";

describe("그레이–스콧", () => {
  it("모든 무늬에서 값이 [0, 1] 안에 머물고 무늬가 생긴다", () => {
    for (const p of GS_PRESETS) {
      const g = makeGS(64, 64);
      const r = rng(7);
      for (let i = 0; i < 5; i++) seed(g, Math.floor(r() * 64), Math.floor(r() * 64), 4, r);
      stepGS(g, p.F, p.k, 2000);
      let lo = Infinity;
      let hi = -Infinity;
      let mean = 0;
      for (let i = 0; i < g.u.length; i++) {
        lo = Math.min(lo, g.u[i]!, g.v[i]!);
        hi = Math.max(hi, g.u[i]!, g.v[i]!);
        mean += g.v[i]!;
        expect(Number.isFinite(g.u[i]!)).toBe(true);
      }
      expect(lo).toBeGreaterThanOrEqual(-1e-6);
      expect(hi).toBeLessThanOrEqual(1 + 1e-6);
      // 패턴이 사라지지 않았다 (v가 남아 있다)
      expect(mean / g.v.length).toBeGreaterThan(0.01);
    }
  });
  it("균일 상태 (u=1, v=0)는 그대로", () => {
    const g = makeGS(16, 16);
    stepGS(g, 0.03, 0.06, 100);
    expect(Math.max(...g.v)).toBe(0);
    expect(Math.min(...g.u)).toBeCloseTo(1, 12);
  });
});

import { describe, expect, it } from "vitest";
import { carbonFlux, carbonNow, carbonPath, carbonTotal, carbonYear, GTC_PER_PPM, N_NODES, N_PROCESSES, ppmOf } from "./cycles";

describe("carbon box model", () => {
  it("1 ppm = 2.12 GtC", () => {
    expect(ppmOf(2.12)).toBeCloseTo(1, 9);
    expect(ppmOf(carbonNow().A)).toBeCloseTo(412, 6);
    expect(GTC_PER_PPM).toBe(2.12);
  });
  it("conserves carbon (fossil burned is added)", () => {
    let s = carbonNow();
    const t0 = carbonTotal(s);
    for (let y = 0; y < 100; y++) s = carbonYear(s, 10, 1);
    expect(carbonTotal(s)).toBeCloseTo(t0, 6);
    expect(s.burned).toBeCloseTo(1000, 6);
  });
  it("present sinks are realistic (ocean ≈ 2.8, land ≈ 3.1 GtC/yr)", () => {
    const f = carbonFlux(carbonNow());
    expect(f.oceanNet).toBeGreaterThan(2);
    expect(f.oceanNet).toBeLessThan(3.6);
    expect(f.gpp - f.landOut).toBeGreaterThan(2);
    expect(f.gpp - f.landOut).toBeLessThan(4);
  });
  it("more emission → more CO₂; zero emission → CO₂ falls", () => {
    const hi = carbonPath(50, 15, 1);
    const now = carbonPath(50, 9.5, 1.1);
    const zero = carbonPath(50, 0, 0);
    expect(hi[50]!).toBeGreaterThan(now[50]!);
    expect(now[50]!).toBeGreaterThan(412);
    expect(zero[50]!).toBeLessThan(412);
    // airborne fraction near 40–50 % at present emissions
    const rise = (now[1]! - now[0]!) * GTC_PER_PPM;
    expect(rise / 10.6).toBeGreaterThan(0.3);
    expect(rise / 10.6).toBeLessThan(0.6);
  });
});

describe("nitrogen cycle", () => {
  it("is closed: every compound has an inflow and an outflow", () => {
    for (const n of N_NODES) {
      expect(N_PROCESSES.some((p) => p.to === n)).toBe(true);
      expect(N_PROCESSES.some((p) => p.from === n)).toBe(true);
    }
  });
});

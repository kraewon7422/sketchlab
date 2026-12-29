import { describe, expect, it } from "vitest";
import { protonsPerAtp, stages, synthaseCount, tally, totalAtp } from "./respiration";

describe("세포 호흡 장부", () => {
  it("산소 호흡: 포도당 1개 ≈ 32 ATP (말산 셔틀) / 30 ATP (글리세롤 3-인산 셔틀)", () => {
    expect(totalAtp(true, "malate")).toBe(32);
    expect(totalAtp(true, "g3p")).toBe(30);
  });
  it("발효: ATP 2개뿐, NADH는 다시 NAD⁺로", () => {
    expect(totalAtp(false)).toBe(2);
    const t = tally(stages(false, "malate", "lactate"), 9);
    expect(t.nadh).toBe(0);
    expect(t.co2).toBe(0);
    expect(tally(stages(false, "malate", "ethanol"), 9).co2).toBe(2);
  });
  it("탄소 6개가 모두 CO₂ 6개로, O₂ 6개 → H₂O 6개, NADH·FADH₂는 다 쓰인다", () => {
    const t = tally(stages(true), 9);
    expect(t.co2).toBe(6);
    expect(t.o2).toBe(6);
    expect(t.h2o).toBe(6);
    expect(t.nadh).toBeCloseTo(0, 12);
    expect(t.fadh2).toBeCloseTo(0, 12);
  });
  it("TCA까지: NADH 10, FADH₂ 2, ATP 4", () => {
    const t = tally(stages(true), 3);
    expect(t.nadh).toBe(10);
    expect(t.fadh2).toBe(2);
    expect(t.atp).toBe(4);
  });
  it("ATP 합성효소: 한 바퀴에 ATP 3개, H⁺ c개", () => {
    expect(synthaseCount(2 * Math.PI + 1e-9, 8)).toEqual({ atp: 3, h: 8 });
    expect(synthaseCount(4 * Math.PI + 1e-9, 10)).toEqual({ atp: 6, h: 20 });
    expect(protonsPerAtp(8)).toBeCloseTo(2.667, 3);
  });
});

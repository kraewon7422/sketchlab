import { describe, expect, it } from "vitest";
import { simulateGlucose } from "./glucose";

describe("blood glucose feedback", () => {
  it("fasting glucose stays near 90 mg/dL", () => {
    const s = simulateGlucose("fast", "normal");
    for (let i = 0; i < s.G.length; i += 30) expect(Math.abs(s.G[i]! - 90)).toBeLessThan(5);
    // 글루카곤이 간 글리코젠을 꺼내 쓴다
    expect(s.glyc[300]!).toBeLessThan(s.glyc[0]!);
  });
  it("a normal meal peaks below 180 and returns near baseline by 180 min", () => {
    const s = simulateGlucose("meal", "normal");
    expect(s.peak).toBeLessThan(180);
    expect(s.peak).toBeGreaterThan(120);
    expect(Math.abs(s.G[180]! - s.base)).toBeLessThan(10);
    // 인슐린이 오르고 글루카곤이 내려간다
    expect(Math.max(...s.I)).toBeGreaterThan(40);
    expect(Math.min(...s.Gn)).toBeLessThan(40);
  });
  it("type 1 diabetes peaks above 200", () => {
    expect(simulateGlucose("meal", "t1").peak).toBeGreaterThan(200);
    expect(simulateGlucose("meal", "t2").peak).toBeGreaterThan(simulateGlucose("meal", "normal").peak);
  });
});

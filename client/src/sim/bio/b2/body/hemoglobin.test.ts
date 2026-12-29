import { describe, expect, it } from "vitest";
import { hill, p50, P50_STD, STD } from "./hemoglobin";

describe("O₂–Hb dissociation", () => {
  it("S(P50) = 0.5 and standard P50 ≈ 26.8 mmHg", () => {
    expect(p50(STD)).toBeCloseTo(P50_STD, 6);
    expect(hill(p50(STD), p50(STD))).toBeCloseTo(0.5, 9);
  });
  it("arterial blood (100 mmHg) is 97–99 % saturated", () => {
    const s = hill(100, p50(STD));
    expect(s).toBeGreaterThan(0.97);
    expect(s).toBeLessThan(0.99);
  });
  it("Bohr effect and friends shift the curve right", () => {
    expect(p50({ ...STD, pH: 7.2 })).toBeGreaterThan(p50(STD));
    expect(p50({ ...STD, T: 40 })).toBeGreaterThan(p50(STD));
    expect(p50({ ...STD, pco2: 60 })).toBeGreaterThan(p50(STD));
    expect(p50({ ...STD, bpg: 8 })).toBeGreaterThan(p50(STD));
    // pH 7.2 → logP50 + 0.096 → ≈ 33.6 mmHg
    expect(p50({ ...STD, pH: 7.2 })).toBeCloseTo(26.8 * Math.pow(10, 0.096), 4);
  });
});

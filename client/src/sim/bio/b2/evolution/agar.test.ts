import { describe, expect, it } from "vitest";
import { incubate, newPlate, psi, zoneDiameters } from "./agar";

const one = (dose: number, mic: number) => {
  const p = incubate(newPlate([{ x: 45, y: 45, d: 0 }], { mutants: false, seed: 1, dose: [dose, 1, 1], mic: [mic, 1, 1] }));
  return { z: zoneDiameters(p)[0]!, p };
};

describe("Kirby–Bauer disc diffusion", () => {
  it("ψ(MIC) = 0, growth below, killing above", () => {
    expect(psi(1, 1)).toBeCloseTo(0, 12);
    expect(psi(0.1, 1)).toBeGreaterThan(0.9);
    expect(psi(10, 1)).toBeLessThan(-1.5);
  });
  it("zone grows with the dose", () => {
    const a = one(5, 0.5).z;
    const b = one(30, 0.5).z;
    expect(a).toBeGreaterThan(10);
    expect(b).toBeGreaterThan(a + 3);
  });
  it("zone shrinks with a higher MIC (resistance)", () => {
    const a = one(10, 0.3).z;
    const b = one(10, 3).z;
    expect(a).toBeGreaterThan(b + 3);
  });
  it("concentrations stay finite and non-negative", () => {
    const { p } = one(30, 0.5);
    for (const C of p.C) for (const v of C) expect(Number.isFinite(v) && v >= 0).toBe(true);
    for (const v of p.B) expect(v >= 0 && v <= 1.0001).toBe(true);
  });
});

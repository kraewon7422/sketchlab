import { describe, expect, it } from "vitest";
import { coronaPrims, phagePhase, phagePrims, PHAGE_T_END } from "./virus";

describe("virus models", () => {
  it("coronavirus has a few dozen spikes and a cutaway shows RNA", () => {
    const whole = coronaPrims(false);
    const cut = coronaPrims(true);
    expect(whole.filter((p) => p.k === "rod" && p.c === "#C4473B").length).toBeGreaterThanOrEqual(25);
    expect(cut.some((p) => p.k === "rod" && p.c === "#F2C14E")).toBe(true);
    expect(whole.some((p) => p.k === "rod" && p.c === "#F2C14E")).toBe(false);
  });
  it("phage infection runs in order: land → contract → inject", () => {
    const a = phagePhase(0);
    const z = phagePhase(PHAGE_T_END);
    expect(a.land).toBe(0);
    expect(a.dna).toBe(0);
    expect([z.land, z.contract, z.dna]).toEqual([1, 1, 1]);
    expect(phagePhase(3).dna).toBe(0);
    expect(phagePrims(1, false).inside.length).toBe(0);
    expect(phagePrims(PHAGE_T_END, false).inside.length).toBeGreaterThan(50);
    for (const t of [0, 2, 4, 7]) for (const p of phagePrims(t, true).main) if (p.k === "ball") expect(p.p.every(Number.isFinite)).toBe(true);
  });
});

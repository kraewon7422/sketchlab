import { describe, expect, it } from "vitest";
import { cost, MAX_POP, newWorld, step } from "./creatures";

describe("evolving creatures", () => {
  it("energy cost = ½·size³·speed² + sight", () => {
    expect(cost({ speed: 1, size: 1, sight: 1 })).toBeCloseTo(1.5, 12);
    expect(cost({ speed: 2, size: 1, sight: 0.5 })).toBeCloseTo(2.5, 12);
    expect(cost({ speed: 1, size: 2, sight: 1 })).toBeCloseTo(5, 12);
  });
  it("is deterministic for a seed", () => {
    const a = newWorld(7);
    const b = newWorld(7);
    for (let i = 0; i < 300; i++) {
      step(a, 0.05, 12, 0.1);
      step(b, 0.05, 12, 0.1);
    }
    expect(a.critters.map((c) => [c.x, c.y, c.speed])).toEqual(b.critters.map((c) => [c.x, c.y, c.speed]));
  });
  it("population never exceeds the cap even with a flood of food", () => {
    const w = newWorld(3);
    for (let i = 0; i < 700; i++) {
      step(w, 0.05, 200, 0.1);
      expect(w.critters.length).toBeLessThanOrEqual(MAX_POP);
    }
    expect(w.born).toBeGreaterThan(0);
  }, 20000);
});

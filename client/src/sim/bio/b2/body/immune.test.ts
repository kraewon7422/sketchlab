import { describe, expect, it } from "vitest";
import { peakIn, simulateImmune, SYMPTOM } from "./immune";

describe("primary vs secondary immune response", () => {
  const s = simulateImmune([
    { day: 0, kind: "antigen" },
    { day: 30, kind: "antigen" },
  ]);
  it("secondary IgG peak is ≥10× the primary and comes sooner", () => {
    const p1 = peakIn(s, s.AG, 0, 30);
    const p2 = peakIn(s, s.AG, 30, 60);
    expect(p2.v).toBeGreaterThan(10 * p1.v);
    expect(p2.day - 30).toBeLessThan(p1.day);
  });
  it("IgM leads in the primary response", () => {
    const i7 = 70;
    expect(s.AM[i7]!).toBeGreaterThan(s.AG[i7]!);
  });
  it("a vaccine keeps a later infection below the symptom threshold", () => {
    const u = simulateImmune([{ day: 25, kind: "infection" }]);
    const v = simulateImmune([
      { day: 0, kind: "antigen" },
      { day: 25, kind: "infection" },
    ]);
    const pu = peakIn(u, u.P, 25, 60).v;
    const pv = peakIn(v, v.P, 25, 60).v;
    expect(pu).toBeGreaterThan(SYMPTOM);
    expect(pv).toBeLessThan(SYMPTOM);
    expect(pv).toBeLessThan(pu);
  });
});

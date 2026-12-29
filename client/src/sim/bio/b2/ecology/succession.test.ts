import { describe, expect, it } from "vitest";
import { cover, dominant, forestYear, groundLight, soilDepth } from "./succession";

describe("succession", () => {
  it("dominant stage never goes backwards (primary and secondary)", () => {
    for (const k of ["primary", "secondary"] as const) {
      let last = -1;
      for (let t = 0; t <= 300; t++) {
        const d = dominant(k, t);
        expect(d).toBeGreaterThanOrEqual(last);
        last = Math.max(last, d);
      }
      expect(last).toBe(5); // ends in shade-tree climax
    }
  });
  it("primary starts with lichens, secondary with grasses", () => {
    expect(dominant("primary", 25)).toBe(0);
    expect(dominant("secondary", 10)).toBe(2);
  });
  it("secondary reaches forest sooner", () => {
    expect(forestYear("secondary")).toBeLessThan(forestYear("primary"));
  });
  it("cover sums ≤ 1, light falls, soil deepens", () => {
    for (let t = 0; t <= 300; t += 10) expect(cover("primary", t).reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(1 + 1e-9);
    expect(groundLight("primary", 300)).toBeLessThan(groundLight("primary", 50));
    expect(soilDepth("primary", 300)).toBeGreaterThan(soilDepth("primary", 10));
  });
});

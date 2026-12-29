import { describe, expect, it } from "vitest";
import { fft2 } from "./fft";
import { decodeRLE, growth, makeWorld, mass, ORBIUM_RLE, stamp, stepLenia } from "./lenia";

describe("FFT", () => {
  it("앞으로 → 뒤로 하면 제자리", () => {
    const re = Float64Array.from({ length: 64 }, (_, i) => Math.sin(i * 1.7) + (i % 5));
    const im = new Float64Array(64);
    const copy = re.slice();
    fft2(re, im, 8, 8, false);
    fft2(re, im, 8, 8, true);
    for (let i = 0; i < 64; i++) expect(re[i]!).toBeCloseTo(copy[i]!, 9);
  });
});

describe("레니아", () => {
  it("성장 함수: u = μ 에서 +1, 멀면 −1", () => {
    expect(growth(0.15, 0.15, 0.015)).toBe(1);
    expect(growth(0.5, 0.15, 0.015)).toBe(-1);
  });
  it("Orbium 20×20을 읽고, 60걸음 뒤에도 살아서 움직인다", () => {
    const pat = decodeRLE(ORBIUM_RLE);
    expect(pat.w).toBe(20);
    expect(pat.h).toBe(20);
    const w = makeWorld(64, 64, 13);
    stamp(w, pat, 22, 22);
    const m0 = mass(w);
    const com = () => {
      let sx = 0;
      let sy = 0;
      let m = 0;
      for (let y = 0; y < 64; y++)
        for (let x = 0; x < 64; x++) {
          const v = w.A[y * 64 + x]!;
          sx += v * x;
          sy += v * y;
          m += v;
        }
      return [sx / m, sy / m];
    };
    const c0 = com();
    for (let i = 0; i < 60; i++) stepLenia(w, 0.15, 0.015, 0.1);
    const m1 = mass(w);
    expect(m1 / m0).toBeGreaterThan(0.75);
    expect(m1 / m0).toBeLessThan(1.3);
    const c1 = com();
    expect(Math.hypot(c1[0]! - c0[0]!, c1[1]! - c0[1]!)).toBeGreaterThan(1);
    for (const v of w.A) expect(v >= 0 && v <= 1).toBe(true);
  });
});

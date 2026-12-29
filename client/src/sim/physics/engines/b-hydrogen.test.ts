import { describe, expect, it } from "vitest";
import { hEnergy, lineNm, meanR, psiXYZ, radial, realY } from "./b-hydrogen";

const integrate = (f: (r: number) => number, R = 120, n = 24000) => {
  let s = 0;
  const h = R / n;
  for (let i = 1; i < n; i++) s += f(i * h);
  return s * h;
};

describe("수소 원자", () => {
  it("지름 함수는 규격화되어 있다: ∫R²r²dr = 1", () => {
    for (const [n, l] of [
      [1, 0],
      [2, 0],
      [2, 1],
      [3, 2],
      [4, 1],
      [4, 3],
    ] as const)
      expect(integrate((r) => radial(n, l, r) ** 2 * r * r)).toBeCloseTo(1, 5);
  });
  it("⟨r⟩ = [3n² − l(l+1)]/2 a₀", () => {
    for (const [n, l] of [
      [1, 0],
      [2, 1],
      [3, 0],
      [3, 2],
    ] as const)
      expect(integrate((r) => radial(n, l, r) ** 2 * r ** 3)).toBeCloseTo(meanR(n, l), 4);
  });
  it("지름 마디 수 = n − l − 1", () => {
    for (const [n, l] of [
      [3, 0],
      [3, 1],
      [4, 1],
      [4, 3],
    ] as const) {
      let c = 0;
      let prev = radial(n, l, 0.01);
      for (let r = 0.02; r < 80; r += 0.01) {
        const v = radial(n, l, r);
        if (v * prev < 0) c++;
        prev = v;
      }
      expect(c).toBe(n - l - 1);
    }
  });
  it("구면 조화 함수는 규격화되어 있다 (∫|Y|²dΩ = 1)", () => {
    for (const [l, m] of [
      [0, 0],
      [1, -1],
      [2, 2],
      [3, -2],
    ] as const) {
      let s = 0;
      const N = 200;
      for (let i = 0; i < N; i++) {
        const th = ((i + 0.5) / N) * Math.PI;
        for (let j = 0; j < 2 * N; j++) {
          const ph = ((j + 0.5) / (2 * N)) * 2 * Math.PI;
          s += realY(l, m, th, ph) ** 2 * Math.sin(th);
        }
      }
      expect(s * (Math.PI / N) * (Math.PI / N)).toBeCloseTo(1, 3);
    }
  });
  it("에너지 −13.6/n² eV, 발머 Hα = 656 nm", () => {
    expect(hEnergy(1)).toBeCloseTo(-13.606, 3);
    expect(hEnergy(2)).toBeCloseTo(-3.401, 3);
    expect(lineNm(2, 3)).toBeCloseTo(656.1, 0);
    expect(lineNm(1, 2)).toBeCloseTo(121.5, 0);
  });
  it("2pz는 xy 평면에서 0, z축 위아래로 부호가 반대", () => {
    expect(psiXYZ(2, 1, 0, 1, 1, 0)).toBeCloseTo(0, 12);
    expect(psiXYZ(2, 1, 0, 0, 0, 2) * psiXYZ(2, 1, 0, 0, 0, -2)).toBeLessThan(0);
  });
});

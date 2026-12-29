import { describe, expect, it } from "vitest";
import { bandShape, fermiDirac, intrinsicN, junction, kTeV, MATERIALS, shockley, solveCarriers } from "./b-solid-semi";

describe("페르미–디랙 분포", () => {
  it("f(E_F) = 1/2, f(E_F+x) + f(E_F−x) = 1", () => {
    for (const T of [10, 300, 1000]) {
      const kT = kTeV(T);
      expect(fermiDirac(0.5, 0.5, kT)).toBe(0.5);
      for (const x of [0.01, 0.05, 0.3]) expect(fermiDirac(0.5 + x, 0.5, kT) + fermiDirac(0.5 - x, 0.5, kT)).toBeCloseTo(1, 12);
    }
    // 절대 영도: 계단
    expect(fermiDirac(0.4, 0.5, 0)).toBe(1);
    expect(fermiDirac(0.6, 0.5, 0)).toBe(0);
  });
});

describe("진성 운반자 농도", () => {
  it("Si 300 K ≈ 10¹⁰ cm⁻³ 정도, 온도가 오르면 늘고, 띠틈이 클수록 적다", () => {
    const si = intrinsicN(MATERIALS.si, 300);
    expect(si).toBeGreaterThan(3e9);
    expect(si).toBeLessThan(3e10);
    expect(intrinsicN(MATERIALS.si, 400)).toBeGreaterThan(si * 100);
    expect(intrinsicN(MATERIALS.ge, 300)).toBeGreaterThan(si);
    expect(intrinsicN(MATERIALS.gaas, 300)).toBeLessThan(si);
    expect(intrinsicN(MATERIALS.diamond, 300)).toBeLessThan(1e-20);
    let prev = 0;
    for (let T = 200; T <= 800; T += 100) {
      const n = intrinsicN(MATERIALS.si, T);
      expect(n).toBeGreaterThan(prev);
      prev = n;
    }
  });

  it("전하 중성: 진성이면 n = p = n_i, E_F ≈ E_i / n형이면 n ≈ N_d, E_F는 위로", () => {
    const m = MATERIALS.si;
    const c0 = solveCarriers(m, 300, m.eg, 0, 0);
    expect(c0.n / c0.ni).toBeCloseTo(1, 3);
    expect(c0.p / c0.ni).toBeCloseTo(1, 3);
    expect(c0.ef).toBeCloseTo(c0.ei, 4);
    const cn = solveCarriers(m, 300, m.eg, 1e16, 0);
    expect(cn.n / 1e16).toBeGreaterThan(0.95);
    expect(cn.n * cn.p).toBeCloseTo(c0.ni * c0.ni, -12);
    expect(cn.ef).toBeGreaterThan(c0.ef + 0.3);
    const cp = solveCarriers(m, 300, m.eg, 0, 1e16);
    expect(cp.ef).toBeLessThan(c0.ef - 0.3);
    // 낮은 온도: 도너가 얼어붙어 (덜 이온화) n < N_d
    expect(solveCarriers(m, 40, m.eg, 1e16, 0).n).toBeLessThan(0.5e16);
  });
});

describe("p–n 접합", () => {
  it("Si, Nₐ = N_d = 10¹⁶: V_bi ≈ 0.7 V, 공핍층 ≈ 0.4 μm, 역방향이면 넓어진다", () => {
    const J = junction(MATERIALS.si, 300, 1e16, 1e16, 0);
    expect(J.vbi).toBeGreaterThan(0.65);
    expect(J.vbi).toBeLessThan(0.76);
    expect(J.w * 1e6).toBeGreaterThan(0.3);
    expect(J.w * 1e6).toBeLessThan(0.5);
    expect(junction(MATERIALS.si, 300, 1e16, 1e16, -5).w).toBeGreaterThan(J.w * 2);
    expect(junction(MATERIALS.si, 300, 1e16, 1e16, 0.5).w).toBeLessThan(J.w);
    // 띠 모양: 연속, p쪽 1 · n쪽 0
    expect(bandShape(-1, J)).toBe(1);
    expect(bandShape(1, J)).toBe(0);
    expect(bandShape(-1e-15, J)).toBeCloseTo(bandShape(1e-15, J), 6);
    expect(bandShape(0, J)).toBeCloseTo(0.5, 6); // 같은 도핑이면 반씩
  });

  it("쇼클리: I(0) = 0, 역방향 → −I₀, 순방향 지수 증가", () => {
    expect(shockley(0, 1e-12, 300)).toBe(0);
    expect(shockley(-1, 1e-12, 300)).toBeCloseTo(-1e-12, 20);
    expect(shockley(0.6, 1, 300) / shockley(0.5, 1, 300)).toBeCloseTo(Math.exp(0.1 / kTeV(300)), 2);
  });
});

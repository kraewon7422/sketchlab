import { describe, expect, it } from "vitest";
import { EU_EV } from "./b-quantum";
import { boxLevel, boxState, CN1D, kOf, omegaOf, oscLength, packetStepR, reviveTime, stepR } from "./b-schrod";

describe("크랭크–니콜슨 슈뢰딩거", () => {
  it("노름이 수천 단계 뒤에도 1 (오차 < 1e-6)", () => {
    const s = new CN1D(1024, -60, 60);
    const w = omegaOf(0.5);
    s.setup(
      Array.from(s.x, (x) => 0.5 * w * w * x * x),
      0.05,
    );
    s.gaussian(-10, 3, 1.2);
    expect(s.norm()).toBeCloseTo(1, 12);
    s.step(3000);
    expect(Math.abs(s.norm() - 1)).toBeLessThan(1e-6);
  });

  it("무한 우물: 고유 상태는 그대로 머물고 에너지 = n²π²ħ²/2mL²", () => {
    const L = 10;
    const s = new CN1D(399, 0, L);
    s.setup(new Float64Array(399), 0.02);
    for (let i = 0; i < s.n; i++) {
      s.re[i] = boxState(2, L, s.x[i]!);
      s.im[i] = 0;
    }
    s.normalize();
    const p0 = Float64Array.from(s.re, (r, i) => r * r + s.im[i]! ** 2);
    const e = s.energy() * EU_EV;
    expect(Math.abs(e - boxLevel(2, L)) / boxLevel(2, L)).toBeLessThan(0.002);
    s.step(2000);
    let err = 0;
    for (let i = 0; i < s.n; i++) err = Math.max(err, Math.abs(s.re[i]! ** 2 + s.im[i]! ** 2 - p0[i]!));
    expect(err).toBeLessThan(1e-6);
  });

  it("무한 우물: (1)+(2) 겹침은 주기 2πħ/(E₂−E₁)로 출렁인다", () => {
    const L = 10;
    const s = new CN1D(399, 0, L);
    const dt = 0.01;
    s.setup(new Float64Array(399), dt);
    for (let i = 0; i < s.n; i++) {
      s.re[i] = boxState(1, L, s.x[i]!) + boxState(2, L, s.x[i]!);
      s.im[i] = 0;
    }
    s.normalize();
    const x0 = s.meanX();
    const T = (2 * Math.PI) / ((boxLevel(2, L) - boxLevel(1, L)) / EU_EV);
    s.step(Math.round(T / 2 / dt));
    const xh = s.meanX();
    s.step(Math.round(T / 2 / dt));
    // 반 주기 뒤에는 반대편, 한 주기 뒤에는 제자리
    expect(Math.abs(xh - (L - x0))).toBeLessThan(0.05);
    expect(Math.abs(s.meanX() - x0)).toBeLessThan(0.05);
    expect(reviveTime(L)).toBeCloseTo((4 * L * L) / Math.PI, 10);
  });

  it("조화 진동자: 결맞음 상태 ⟨x⟩(t) = x₀ cos ωt", () => {
    const hw = 0.5;
    const w = omegaOf(hw);
    const l = oscLength(hw);
    const s = new CN1D(1200, -14 * l, 14 * l);
    const T = (2 * Math.PI) / w;
    const dt = T / 4000;
    s.setup(
      Array.from(s.x, (x) => 0.5 * w * w * x * x),
      dt,
    );
    const x0 = 3 * l;
    s.gaussian(x0, l / Math.SQRT2, 0);
    s.step(1000); // T/4
    expect(Math.abs(s.meanX()) / x0).toBeLessThan(0.01);
    s.step(1000); // T/2
    expect(s.meanX() / x0).toBeCloseTo(-1, 2);
    // 에너지 = ħω(½ + |α|²), |α|² = x₀²/2ℓ²
    expect(s.energy() * EU_EV).toBeCloseTo(hw * (0.5 + (x0 * x0) / (2 * l * l)), 2);
  });

  it("계단 퍼텐셜: 반사율 ≈ 이론 (파속 평균)", () => {
    for (const [E, V0] of [
      [4, 3],
      [6, 2],
      [2, 3],
    ] as const) {
      const s = new CN1D(2400, 0, 400);
      s.setup(
        Array.from(s.x, (x) => (x > 200 ? V0 / EU_EV : 0)),
        0.04,
      );
      const sigma = 12;
      s.gaussian(130, sigma, kOf(E));
      const tEnd = 110 / kOf(E);
      s.step(Math.round(tEnd / 0.04));
      const R = 1 - s.probBeyond(200);
      const Rt = packetStepR(E, V0, sigma);
      expect(Math.abs(R - Rt)).toBeLessThan(0.012);
    }
    expect(stepR(2, 3)).toBe(1);
    expect(stepR(4, 3)).toBeCloseTo(((2 - 1) / (2 + 1)) ** 2, 10);
  });
});

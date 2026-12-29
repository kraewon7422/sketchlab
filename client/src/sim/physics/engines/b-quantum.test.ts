import { describe, expect, it } from "vitest";
import { barrierT, compton, comptonShift, dgAngle, electronLambda, FFT, kMax, METALS, packetT, photoCurrent, ringRadius, slitIntensity, thresholdNm, Tunnel, wellGroundAnalytic, wellStates } from "./b-quantum";

describe("콤프턴 산란", () => {
  it("90°에서 Δλ = h/mc = 2.426 pm", () => {
    expect(comptonShift(Math.PI / 2) * 1e12).toBeCloseTo(2.426, 3);
    expect(comptonShift(Math.PI) * 1e12).toBeCloseTo(4.853, 3);
    expect(comptonShift(0)).toBe(0);
  });
  it("에너지 보존: E = E′ + K_e, 정면 충돌이면 전자는 앞으로 (φ = 0)", () => {
    const r = compton(17_480, 1.1);
    expect(r.E2 + r.Ke).toBeCloseTo(17_480, 6);
    // λ′ − λ 와 에너지로 구한 값이 같아야
    const lam = 1239.841984 / 17_480;
    const lam2 = 1239.841984 / r.E2;
    expect((lam2 - lam) * 1e-9).toBeCloseTo(comptonShift(1.1), 15);
    expect(compton(17_480, Math.PI).phi).toBeCloseTo(0, 6);
  });
});

describe("광전 효과", () => {
  it("나트륨(φ = 2.28 eV) 문턱 파장 ≈ 544 nm", () => {
    const na = METALS.find((m) => m.id === "Na")!;
    expect(thresholdNm(na.phi)).toBeCloseTo(543.8, 0);
    expect(kMax(thresholdNm(na.phi) + 1, na.phi)).toBe(0);
    expect(kMax(400, na.phi)).toBeCloseTo(1239.84 / 400 - 2.28, 2);
  });
  it("전류: 정지 전압에서 0, 역전압이 약할수록 많이, 순전압에서 포화", () => {
    const K = 1.5;
    expect(photoCurrent(-K, K, 1)).toBe(0);
    expect(photoCurrent(-2, K, 1)).toBe(0);
    expect(photoCurrent(-0.5, K, 1)).toBeGreaterThan(photoCurrent(-1, K, 1));
    expect(photoCurrent(5, K, 1)).toBeCloseTo(1, 3);
    expect(photoCurrent(1, 0, 1)).toBe(0); // 문턱 아래면 아무리 세도 0
  });
});

describe("이중 슬릿", () => {
  it("어두운 무늬: d sinθ = (m + ½)λ", () => {
    const lam = 500e-9;
    const d = 0.25e-3;
    const a = 0.04e-3;
    const L = 1;
    for (const m of [0, 1, 2]) {
      const s = ((m + 0.5) * lam) / d;
      const y = (L * s) / Math.sqrt(1 - s * s);
      expect(slitIntensity(y, lam, a, d, L)).toBeLessThan(1e-12);
      // 어느 슬릿인지 재면 그 자리가 다시 밝다
      expect(slitIntensity(y, lam, a, d, L, true)).toBeGreaterThan(0.5);
    }
    expect(slitIntensity(0, lam, a, d, L)).toBe(1);
    // 밝은 무늬 y = λL/d 근처
    expect(slitIntensity((lam * L) / d, lam, a, d, L)).toBeGreaterThan(0.85);
  });
});

describe("전자 회절", () => {
  it("54 V 전자: λ ≈ 0.167 nm, 니켈 극대 약 51°", () => {
    expect(electronLambda(54) * 1e9).toBeCloseTo(0.167, 3);
    expect((dgAngle(54) * 180) / Math.PI).toBeCloseTo(50.9, 0);
  });
  it("상대론 보정: 100 kV에서 3.70 pm", () => {
    expect(electronLambda(100_000) * 1e12).toBeCloseTo(3.7, 2);
  });
  it("흑연 고리는 전압이 높을수록 작아진다", () => {
    expect(ringRadius(electronLambda(5000), 0.213e-9, 0.135)).toBeLessThan(ringRadius(electronLambda(2000), 0.213e-9, 0.135));
  });
});

describe("FFT", () => {
  it("앞뒤로 돌리면 원래대로", () => {
    const n = 64;
    const re = new Float64Array(n).map((_, i) => Math.sin(i * 0.3) + 0.2 * i);
    const im = new Float64Array(n).map((_, i) => Math.cos(i * 0.7));
    const r0 = Float64Array.from(re);
    const i0 = Float64Array.from(im);
    const f = new FFT(n);
    f.run(re, im, false);
    f.run(re, im, true);
    for (let i = 0; i < n; i++) {
      expect(re[i]).toBeCloseTo(r0[i]!, 10);
      expect(im[i]).toBeCloseTo(i0[i]!, 10);
    }
  });
});

describe("터널링", () => {
  it("파속 노름이 많은 단계 뒤에도 1로 보존된다", () => {
    const t = new Tunnel({ E: 3, V0: 4, a: 3 });
    expect(t.norm()).toBeCloseTo(1, 6);
    t.step(1500);
    expect(t.norm()).toBeCloseTo(1, 6);
  });
  it("사각 장벽 투과율: 수치 결과 ≈ 해석해 (파속 평균)", () => {
    for (const p of [
      { E: 3, V0: 4, a: 3 },
      { E: 5, V0: 4, a: 4 },
      { E: 2, V0: 5, a: 2 },
    ]) {
      const t = new Tunnel(p);
      while (!t.done) t.step(20);
      const T = t.probRight();
      const Ta = packetT(p.E, p.V0, p.a, Tunnel.SIGMA);
      expect(Math.abs(T - Ta)).toBeLessThan(0.01);
      expect(T + t.probLeft()).toBeGreaterThan(0.995);
    }
  });
  it("해석해의 성질: 장벽이 없으면 1, 두꺼울수록 작다", () => {
    expect(barrierT(2, 0, 5)).toBe(1);
    expect(barrierT(2, 4, 6)).toBeLessThan(barrierT(2, 4, 3));
  });
  it("유한 우물 바닥 상태 = 해석해", () => {
    const { states } = wellStates(10, 8);
    expect(states.length).toBeGreaterThan(1);
    expect(Math.abs(states[0]!.E - wellGroundAnalytic(10, 8))).toBeLessThan(0.02);
    // 에너지는 위로 갈수록 커진다
    for (let i = 1; i < states.length; i++) expect(states[i]!.E).toBeGreaterThan(states[i - 1]!.E);
  });
});

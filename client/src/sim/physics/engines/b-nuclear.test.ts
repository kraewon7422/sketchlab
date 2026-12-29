import { describe, expect, it } from "vitest";
import {
  bateman,
  bindingEnergy,
  bPerA,
  chandrasekhar,
  CO56_HALF,
  DT_SPLIT,
  fates,
  fissionQ,
  FISSION_TOTAL,
  gamowEnergyKeV,
  gamowIntegrand,
  gamowPeak,
  ignitionTriple,
  ISOTOPES,
  kEff,
  KB_KEV,
  lightCurve,
  NI56_HALF,
  plasma,
  PP_STEPS,
  Q_DT,
  Q_PP_TOTAL,
  radioactiveL,
  remaining,
  remnantOf,
  sigmaVDT,
  simulateGenerations,
  specificPower,
  tripleForQ,
} from "./b-nuclear";

/** 시험용 고정 난수 (mulberry32) */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe("결합 에너지 (바이츠제커 공식)", () => {
  it("B/A 봉우리는 철·니켈 근처 ≈ 8.8 MeV", () => {
    let best = 0;
    let bestA = 0;
    for (let A = 10; A <= 240; A++) {
      const v = bPerA(A);
      if (v > best) {
        best = v;
        bestA = A;
      }
    }
    expect(bestA).toBeGreaterThanOrEqual(50);
    expect(bestA).toBeLessThanOrEqual(66);
    expect(best).toBeGreaterThan(8.6);
    expect(best).toBeLessThan(9.0);
    // Fe-56 실제 8.79 MeV, U-235 실제 7.59 MeV
    expect(bindingEnergy(56, 26) / 56).toBeCloseTo(8.79, 0);
    expect(Math.abs(bindingEnergy(235, 92) / 235 - 7.59)).toBeLessThan(0.1);
  });
  it("U-235 + n → Ba-141 + Kr-92 + 3n : ≈ 200 MeV (공식으로 170–210)", () => {
    const Q = fissionQ(235, 92, 141, 56, 92, 36);
    expect(Q).toBeGreaterThan(155);
    expect(Q).toBeLessThan(215);
    expect(FISSION_TOTAL).toBeCloseTo(207, -1);
  });
});

describe("연쇄 반응", () => {
  const base = { enrich: 0.04, moderator: true, rods: 0.3 };
  it("확률의 합 = 1", () => {
    for (const p of [base, { ...base, moderator: false, enrich: 0.9 }, { ...base, rods: 1 }]) {
      const F = fates(p);
      expect(F.leak + F.fission + F.c235 + F.c238 + F.rod + F.other).toBeCloseTo(1, 10);
    }
  });
  it("제어봉을 넣을수록 k는 줄고, 농축도를 올릴수록 는다", () => {
    let prev = Infinity;
    for (let r = 0; r <= 1.0001; r += 0.1) {
      const k = kEff({ ...base, rods: r });
      expect(k).toBeLessThan(prev);
      prev = k;
    }
    prev = 0;
    for (const e of [0.0072, 0.01, 0.02, 0.03, 0.05, 0.1, 0.2, 0.5, 0.93]) {
      const k = kEff({ ...base, enrich: e });
      expect(k).toBeGreaterThan(prev);
      prev = k;
    }
  });
  it("천연 우라늄 + 경수는 임계 못 넘음 · 저농축 경수로는 넘음 · 빠른 중성자는 고농축이어야", () => {
    expect(kEff({ enrich: 0.0072, moderator: true, rods: 0 })).toBeLessThan(1);
    expect(kEff({ enrich: 0.04, moderator: true, rods: 0 })).toBeGreaterThan(1.1);
    expect(kEff({ enrich: 0.04, moderator: false, rods: 0 })).toBeLessThan(0.5);
    expect(kEff({ enrich: 0.9, moderator: false, rods: 0 })).toBeGreaterThan(1.1);
  });
  it("몬테카를로 평균 증배 = 공식 k (세대 비율)", () => {
    for (const p of [base, { ...base, rods: 0 }, { ...base, rods: 1 }]) {
      const k = kEff(p);
      const g = simulateGenerations(p, 3000, 6, rng(7));
      const ratio = Math.pow(g[6]! / g[0]!, 1 / 6);
      expect(ratio).toBeCloseTo(k, 1);
    }
  });
});

describe("핵융합", () => {
  it("Q값: D–T 17.6 MeV (He 3.5 · n 14.1), pp 연쇄 26.7 MeV", () => {
    expect(Q_DT).toBeCloseTo(17.59, 2);
    expect(DT_SPLIT[0]).toBeCloseTo(3.5, 1);
    expect(DT_SPLIT[1]).toBeCloseTo(14.05, 1); // 흔히 14.1 MeV라 부른다
    expect(Q_PP_TOTAL).toBeCloseTo(26.73, 2);
    // 단계를 더해도 같은 값: 2×(pp + 소멸 + dp) + ³He³He
    expect(2 * (PP_STEPS.pp + PP_STEPS.annihilation + PP_STEPS.dp) + PP_STEPS.he3).toBeCloseTo(Q_PP_TOTAL, 6);
    expect(PP_STEPS.pp).toBeCloseTo(0.42, 2);
    expect(PP_STEPS.dp).toBeCloseTo(5.49, 2);
    expect(PP_STEPS.he3).toBeCloseTo(12.86, 2);
  });
  it("감마 에너지·봉우리: D–T E_G ≈ 1182 keV, 태양 중심 pp 봉우리 ≈ 6 keV", () => {
    expect(gamowEnergyKeV(1, 1, 2.014, 3.016)).toBeCloseTo(1182, -1);
    const EGpp = gamowEnergyKeV(1, 1, 1.00728, 1.00728);
    expect(EGpp).toBeCloseTo(493, -1);
    const kT = KB_KEV * 1.57e7; // 태양 중심 15.7 MK
    const E0 = gamowPeak(EGpp, kT);
    expect(E0).toBeGreaterThan(5.5);
    expect(E0).toBeLessThan(6.6);
    // 봉우리에서 최대
    expect(gamowIntegrand(E0, EGpp, kT)).toBeCloseTo(1, 10);
    expect(gamowIntegrand(E0 * 0.8, EGpp, kT)).toBeLessThan(1);
    expect(gamowIntegrand(E0 * 1.2, EGpp, kT)).toBeLessThan(1);
  });
  it("Bosch–Hale ⟨σv⟩(10 keV) = 1.14×10⁻²² m³/s · 점화 nTτ 최소 ≈ 3×10²¹", () => {
    expect(sigmaVDT(10) / 1e-22).toBeCloseTo(1.136, 1);
    let best = Infinity;
    for (let T = 3; T <= 60; T += 0.5) best = Math.min(best, ignitionTriple(T));
    expect(best).toBeGreaterThan(2.5e21);
    expect(best).toBeLessThan(4e21);
    // Q = 1 은 점화보다 아래
    expect(tripleForQ(15, 1)).toBeLessThan(ignitionTriple(15));
    const p = plasma(1e20, 15, (tripleForQ(15, 10) / (1e20 * 15)) * 1.0001);
    expect(p.Q).toBeGreaterThan(9.9);
    expect(p.Q).toBeLessThan(10.2);
  });
});

describe("핵전지", () => {
  it("반감기 지수 감소", () => {
    expect(remaining(87.7, 87.7)).toBeCloseTo(0.5, 12);
    expect(remaining(3 * 12.32, 12.32)).toBeCloseTo(0.125, 12);
    expect(remaining(0, 5)).toBe(1);
  });
  it("Pu-238 붕괴열 ≈ 0.57 W/g, Po-210 ≈ 140 W/g", () => {
    const pu = ISOTOPES.find((i) => i.id === "Pu-238")!;
    const po = ISOTOPES.find((i) => i.id === "Po-210")!;
    expect(specificPower(pu)).toBeCloseTo(0.568, 2);
    expect(specificPower(po)).toBeGreaterThan(135);
    expect(specificPower(po)).toBeLessThan(145);
  });
});

describe("초신성", () => {
  it("찬드라세카르 질량 ≈ 1.44–1.46 M☉ (μe = 2)", () => {
    expect(chandrasekhar(2)).toBeGreaterThan(1.43);
    expect(chandrasekhar(2)).toBeLessThan(1.47);
  });
  it("⁵⁶Ni → ⁵⁶Co → ⁵⁶Fe 베이트먼 해", () => {
    for (const t of [0, 3, 10, 40, 200]) {
      const [a, b, c] = bateman(t);
      expect(a + b + c).toBeCloseTo(1, 12);
      expect(c).toBeGreaterThanOrEqual(-1e-12);
    }
    expect(bateman(NI56_HALF)[0]).toBeCloseTo(0.5, 12);
    // Co 최대 시각 t = ln(λ1/λ2)/(λ1 − λ2) ≈ 24 일
    const l1 = Math.LN2 / NI56_HALF;
    const l2 = Math.LN2 / CO56_HALF;
    const tmax = Math.log(l1 / l2) / (l1 - l2);
    expect(tmax).toBeCloseTo(24.2, 0);
    expect(bateman(tmax)[1]).toBeGreaterThan(bateman(tmax - 1)[1]);
    expect(bateman(tmax)[1]).toBeGreaterThan(bateman(tmax + 1)[1]);
    // 나중에는 Co 붕괴 꼬리: 77일마다 반
    const r = radioactiveL(300, 0.6) / radioactiveL(300 - CO56_HALF, 0.6);
    expect(r).toBeCloseTo(0.5, 1);
  });
  it("Ia 광도곡선: 봉우리 15–22일, 봉우리 광도 ≈ 1–1.5×10⁴³ erg/s (M_Ni = 0.6)", () => {
    let best = 0;
    let bt = 0;
    for (let t = 1; t < 60; t += 0.5) {
      const L = lightCurve("Ia", t, 0.6);
      if (L > best) {
        best = L;
        bt = t;
      }
    }
    expect(bt).toBeGreaterThan(14);
    expect(bt).toBeLessThan(23);
    expect(best).toBeGreaterThan(1e43);
    expect(best).toBeLessThan(1.6e43);
  });
  it("남는 것: 질량이 크면 블랙홀", () => {
    expect(remnantOf(5)).toBe("wd");
    expect(remnantOf(15)).toBe("ns");
    expect(remnantOf(35)).toBe("bh");
  });
});

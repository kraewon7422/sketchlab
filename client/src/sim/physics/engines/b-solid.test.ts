import { describe, expect, it } from "vitest";
import { braggAngles, braggIntensity, computeForces, createLattice, diAmplitudes, diOmega, latticeEnergy, launchPacket, monoGroup, monoOmega, stepLattice } from "./b-solid";

describe("1차원 사슬 분산 관계", () => {
  it("단원자: ω = 2√(K/m)|sin(ka/2)|, 영역 끝 k = π/a 에서 최대 2√(K/m)", () => {
    const K = 3;
    const m = 2;
    const a = 1.5;
    for (const k of [-1.7, -0.3, 0.2, 1.1]) expect(monoOmega(k, K, m, a)).toBeCloseTo(2 * Math.sqrt(K / m) * Math.abs(Math.sin((k * a) / 2)), 12);
    expect(monoOmega(Math.PI / a, K, m, a)).toBeCloseTo(2 * Math.sqrt(K / m), 12);
    expect(monoOmega(0, K, m, a)).toBe(0);
    // 대칭과 2π/a 주기
    expect(monoOmega(0.7, K, m, a)).toBeCloseTo(monoOmega(-0.7, K, m, a), 12);
    expect(monoOmega(0.7 + (2 * Math.PI) / a, K, m, a)).toBeCloseTo(monoOmega(0.7, K, m, a), 10);
  });

  it("단원자 무리 속도: 긴 파장에서 소리 빠르기 a√(K/m), 영역 끝에서 0, 수치 미분과 같다", () => {
    const K = 2;
    const m = 1;
    const a = 1;
    expect(monoGroup(1e-6, K, m, a)).toBeCloseTo(Math.sqrt(2), 6);
    expect(monoGroup(Math.PI / a, K, m, a)).toBeCloseTo(0, 10);
    const k = 0.9;
    const h = 1e-6;
    expect(monoGroup(k, K, m, a)).toBeCloseTo((monoOmega(k + h, K, m, a) - monoOmega(k - h, K, m, a)) / (2 * h), 6);
  });

  it("이원자: k = 0 에서 음향 0·광학 √(2K(1/m+1/M)), 영역 끝에서 √(2K/M)과 √(2K/m) 사이 틈", () => {
    const K = 1.3;
    const m = 1;
    const M = 3;
    const a = 2;
    expect(diOmega(0, K, m, M, a, false)).toBeCloseTo(0, 10);
    expect(diOmega(0, K, m, M, a, true)).toBeCloseTo(Math.sqrt(2 * K * (1 / m + 1 / M)), 10);
    const kz = Math.PI / a;
    expect(diOmega(kz, K, m, M, a, false)).toBeCloseTo(Math.sqrt((2 * K) / M), 10);
    expect(diOmega(kz, K, m, M, a, true)).toBeCloseTo(Math.sqrt((2 * K) / m), 10);
    // 같은 질량이면 틈이 닫힌다
    expect(diOmega(kz, K, 1, 1, a, true) - diOmega(kz, K, 1, 1, a, false)).toBeCloseTo(0, 6);
  });

  it("이원자 진폭: k = 0 음향은 함께, 광학은 반대로 (질량 반비례) 움직인다", () => {
    const o = new Float64Array(3);
    diAmplitudes(0, 1, 1, 2, 1, false, o);
    expect(o[0]).toBeCloseTo(1, 6);
    expect(o[1]).toBeCloseTo(1, 6);
    diAmplitudes(0, 1, 1, 2, 1, true, o);
    // m1 u + m2 v = 0 → v = −u/2
    expect((o[1] ?? 0) / (o[0] ?? 1)).toBeCloseTo(-0.5, 6);
  });
});

describe("브래그 회절", () => {
  it("2d sinθ = nλ: Cu Kα (1.5406 Å), d = 2.0 Å", () => {
    const th = braggAngles(2.0, 1.5406);
    expect(th.length).toBe(2);
    expect(th[0]).toBeCloseTo((Math.asin(1.5406 / 4) * 180) / Math.PI, 10);
    expect(th[0]).toBeCloseTo(22.65, 1);
    expect(th[1]).toBeCloseTo(50.35, 1);
  });

  it("브래그 각에서 세기 1, 사이에서는 거의 0", () => {
    const [t1] = braggAngles(3, 1.5);
    expect(braggIntensity(t1 ?? 0, 3, 1.5, 12)).toBeCloseTo(1, 6);
    expect(braggIntensity((t1 ?? 0) + 4, 3, 1.5, 12)).toBeLessThan(0.05);
  });
});

describe("2차원 격자 적분", () => {
  it("열욕 없이 에너지가 보존된다 (속도-베를레, 드리프트 < 0.5%)", () => {
    for (const kind of ["square", "tri"] as const) {
      const L = createLattice(14, 10, kind, 30);
      launchPacket(L, kind === "tri", 6, 0.12, 30);
      computeForces(L, 1);
      const e0 = latticeEnergy(L, 1, 1);
      const E0 = e0.kin + e0.pot;
      expect(E0).toBeGreaterThan(0);
      let maxDev = 0;
      for (let s = 0; s < 4000; s++) {
        stepLattice(L, 0.05, 1, 1, 0);
        if (s % 50 === 0) {
          const e = latticeEnergy(L, 1, 1);
          maxDev = Math.max(maxDev, Math.abs(e.kin + e.pot - E0) / E0);
        }
      }
      expect(maxDev).toBeLessThan(0.005);
    }
  });

  it("열욕(랑주뱅)이 원자당 운동 에너지를 kT 로 맞춘다 (2차원: ⟨½mv²⟩ = kT)", () => {
    const L = createLattice(20, 20, "square", 30);
    L.bath.fill(2);
    computeForces(L, 1);
    let sum = 0;
    let cnt = 0;
    for (let s = 0; s < 6000; s++) {
      stepLattice(L, 0.05, 1, 1, 0.5);
      if (s > 1000 && s % 10 === 0) {
        const e = latticeEnergy(L, 1, 1);
        let free = 0;
        for (let i = 0; i < L.n; i++) if (!L.pin[i]) free++;
        sum += e.kin / free;
        cnt++;
      }
    }
    expect(sum / cnt).toBeGreaterThan(1.8);
    expect(sum / cnt).toBeLessThan(2.2);
  });
});

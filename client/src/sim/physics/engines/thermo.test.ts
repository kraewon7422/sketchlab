import { describe, expect, it } from "vitest";
import { GasBox, kTm, mb2d } from "./gas";
import { cycle, exchange, HeatRod, lnOmega, R, rng, rodSteady, ROD_MATS, shareTable, theoryEta, type CycleParams, type EngineKey } from "./thermo";

const P: CycleParams = { Th: 800, Tc: 300, r: 6, gamma: 1.4, n: 1, regen: false };

describe("열기관 사이클", () => {
  it("카르노: η = 1 − Tc/Th", () => {
    const c = cycle("carnot", { ...P, r: 2.5 });
    expect(c.eta).toBeCloseTo(1 - 300 / 800, 10);
  });

  it("오토: η = 1 − r^(1−γ)", () => {
    for (const r of [4, 6, 8, 10]) {
      const c = cycle("otto", { ...P, Th: 2000, r });
      expect(c.eta).toBeCloseTo(1 - r ** (1 - 1.4), 10);
    }
  });

  it("브레이턴: η = 1 − rp^(−(γ−1)/γ)", () => {
    const c = cycle("brayton", { ...P, Th: 1400, r: 10 });
    expect(c.eta).toBeCloseTo(1 - 10 ** (-0.4 / 1.4), 10);
  });

  it("디젤: 교과서 식과 같다", () => {
    const p = { ...P, Th: 1800, r: 18 };
    expect(cycle("diesel", p).eta).toBeCloseTo(theoryEta("diesel", p)!, 10);
  });

  it("스털링: 재생기 없으면 식대로, 있으면 카르노 효율", () => {
    const p = { ...P, r: 3 };
    const no = cycle("stirling", p);
    const Cv = R / 0.4;
    const expected = (R * 500 * Math.log(3)) / (R * 800 * Math.log(3) + Cv * 500);
    expect(no.eta).toBeCloseTo(expected, 10);
    expect(no.eta).toBeLessThan(1 - 300 / 800);
    expect(cycle("stirling", { ...p, regen: true }).eta).toBeCloseTo(1 - 300 / 800, 10);
    // 일 = nR(Th−Tc) ln r
    expect(no.W).toBeCloseTo(R * 500 * Math.log(3), 6);
  });

  it("모든 사이클: 한 바퀴에 ΣΔU = 0, ΣΔS = 0, ΣQ = ΣW (1e−9 안)", () => {
    const keys: EngineKey[] = ["carnot", "stirling", "otto", "diesel", "brayton", "rankine"];
    for (const k of keys) {
      const c = cycle(k, { ...P, Th: k === "rankine" ? 573 : 1500, r: k === "carnot" || k === "stirling" ? 3 : 8 });
      const dU = c.steps.reduce((s, x) => s + x.dU, 0);
      const dS = c.steps.reduce((s, x) => s + x.dS, 0);
      const Q = c.steps.reduce((s, x) => s + x.Q, 0);
      const W = c.steps.reduce((s, x) => s + x.W, 0);
      const scale = Math.max(1, Math.abs(c.Qin));
      expect(Math.abs(dU) / scale, k).toBeLessThan(1e-9);
      expect(Math.abs(Q - W) / scale, k).toBeLessThan(1e-9);
      if (k !== "rankine") expect(Math.abs(dS), k).toBeLessThan(1e-9);
      // 각 과정 안에서도 첫째 법칙 Q = ΔU + W
      if (k !== "rankine") for (const s of c.steps) expect(Math.abs(s.Q - (s.dU + s.W)) / scale).toBeLessThan(1e-12);
      // 효율은 카르노 한계를 넘지 않는다
      expect(c.eta, k).toBeLessThanOrEqual(c.carnot + 1e-9);
      expect(c.eta, k).toBeGreaterThan(0);
    }
  });

  it("단열 과정은 ΔS = 0, 경로 끝이 상태와 맞다", () => {
    const c = cycle("otto", { ...P, Th: 2000, r: 8 });
    const s = c.steps[0]!;
    expect(s.dS).toBeCloseTo(0, 9);
    const last = s.path.at(-1)!;
    expect(last.T).toBeCloseTo(s.b.T, 6);
    expect(last.V).toBeCloseTo(s.b.V, 9);
  });

  it("랭킨 (간이 증기표): 효율이 그럴듯한 범위 (300 °C / 40 °C → 30~38%)", () => {
    const c = cycle("rankine", { ...P, Th: 573.15, Tc: 313.15 });
    expect(c.eta).toBeGreaterThan(0.3);
    expect(c.eta).toBeLessThan(0.38);
  });
});

describe("아인슈타인 고체", () => {
  it("Ω(3, 2) = 6, Ω(N, 0) = 1", () => {
    expect(Math.exp(lnOmega(3, 2))).toBeCloseTo(6, 9);
    expect(lnOmega(50, 0)).toBe(0);
  });

  it("에너지를 나누는 가짓수는 q_A/N_A = q_B/N_B 근처에서 가장 많다", () => {
    const t = shareTable(300, 200, 100);
    const best = t.indexOf(Math.max(...t));
    expect(Math.abs(best - 60)).toBeLessThanOrEqual(1);
  });

  it("무작위 주고받기: 양자 수 보존, A에 몰린 에너지가 퍼진다", () => {
    const osc = new Int32Array(400);
    for (let i = 0; i < 100; i++) osc[i] = 4; // A(앞 100개)에만 400개
    exchange(osc, 200000, rng(3));
    const total = osc.reduce((s, v) => s + v, 0);
    const qa = osc.slice(0, 100).reduce((s, v) => s + v, 0);
    expect(total).toBe(400);
    expect(Math.abs(qa - 100)).toBeLessThan(40);
  });
});

describe("기체 상자", () => {
  it("열욕 없이 갇힌 기체: 에너지 보존, 압력 ≈ NkT/A", () => {
    const g = new GasBox(300, 50, 30, 300, 11);
    g.bath = false;
    const E0 = g.energy();
    for (let i = 0; i < 4000; i++) g.step(0.2);
    expect(Math.abs(g.energy() - E0) / E0).toBeLessThan(1e-9);
    // 원판 넓이만큼 이상 기체보다 조금 크다 (몇 %)
    expect(g.P / g.idealP()).toBeGreaterThan(0.9);
    expect(g.P / g.idealP()).toBeLessThan(1.2);
  });

  it("단열 압축하면 뜨거워지고, 피스톤이 한 일 = ΔU", () => {
    const g = new GasBox(200, 50, 30, 300, 5);
    g.bath = false;
    const U0 = g.energy();
    const T0 = g.temperature();
    for (let i = 0; i < 2000; i++) {
      g.movePiston(g.L - 0.01, 0.2);
      g.step(0.2, 20);
    }
    expect(g.temperature()).toBeGreaterThan(T0 * 1.1);
    expect((g.energy() - U0 - g.work) / U0).toBeLessThan(1e-9);
  });

  it("맥스웰 분포는 넓이가 1", () => {
    let s = 0;
    const dv = 0.001;
    for (let v = 0; v < 3; v += dv) s += mb2d(v, 300) * dv;
    expect(s).toBeCloseTo(1, 3);
    expect(Math.sqrt(kTm(300))).toBeCloseTo(0.25, 2);
  });
});

describe("열전도 막대 (푸리에 법칙)", () => {
  it("정상 상태는 직선이고, 열 흐름은 kAΔT/L", () => {
    const rod = new HeatRod("copper", 0.3, 61, 373, 293);
    rod.advance(rod.tau * 3);
    let worst = 0;
    for (let i = 0; i < rod.n; i++) worst = Math.max(worst, Math.abs(rod.T[i]! - rodSteady(i * rod.dx, rod.L, 373, 293)));
    expect(worst).toBeLessThan(0.05);
    const q = (ROD_MATS.copper.k * (373 - 293)) / 0.3; // W/m²
    expect(rod.fluxIn()).toBeCloseTo(q, -1);
    expect(Math.abs(rod.fluxIn() - q) / q).toBeLessThan(0.002);
    expect(Math.abs(rod.fluxOut() - q) / q).toBeLessThan(0.002);
  });

  it("처음엔 들어가는 열이 나가는 열보다 많다 (막대가 데워지는 중)", () => {
    const rod = new HeatRod("aluminium", 0.5, 51, 400, 300);
    rod.advance(rod.tau * 0.05);
    expect(rod.fluxIn()).toBeGreaterThan(rod.fluxOut() * 5);
  });

  it("가장 느린 모드는 e^(−π²αt/L²)로 줄어든다", () => {
    // T(x,0) − 직선 = A·sin(πx/L) 로 시작하면 진폭이 정확히 그 비율로 준다
    const rod = new HeatRod("steel", 0.2, 101, 300, 300);
    for (let i = 0; i < rod.n; i++) rod.T[i] = 300 + 10 * Math.sin((Math.PI * i) / (rod.n - 1));
    const t = rod.tau * 0.1;
    rod.advance(t);
    const mid = rod.T[50]! - 300;
    expect(mid / 10).toBeCloseTo(Math.exp((-(Math.PI ** 2) * rod.alpha * t) / rod.L ** 2), 3);
  });

  it("오른쪽 끝을 막으면 막대 전체가 Th로 고르게 된다", () => {
    const rod = new HeatRod("glass", 0.1, 41, 350, 290);
    rod.insulated = true;
    rod.advance(rod.tau * 4);
    for (let i = 0; i < rod.n; i++) expect(Math.abs(rod.T[i]! - 350)).toBeLessThan(0.1);
  });

  it("재료가 달라도 확산 시간 τ = L²ρc/k (구리는 유리보다 수백 배 빠르다)", () => {
    const cu = new HeatRod("copper", 0.3, 31, 373, 293);
    const gl = new HeatRod("glass", 0.3, 31, 373, 293);
    expect(cu.tau).toBeCloseTo((0.3 ** 2 * 8960 * 385) / 401, 6);
    expect(gl.tau / cu.tau).toBeGreaterThan(200);
  });
});

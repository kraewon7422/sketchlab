/**
 * 혈당 조절 — Bergman 최소 모형을 바탕으로 한 작은 ODE (분 단위).
 *   G' = −Sg·(G − Gb) − X·G + Ra(t)/V + Lgn − Uex          (Bergman, Ider, Bowden, Cobelli 1979, Am J Physiol 236:E667)
 *   X' = −p2·X + p3·(I − Ib)                                  인슐린의 "원격" 작용 (근육·지방 세포의 포도당 흡수)
 *   I' = −n·I + σ·[G − h]⁺                                    이자 β세포 분비 (Toffolo et al. 1980 꼴)
 *   Gn' = −kg·(Gn − Gn*(G, I))                                α세포 글루카곤 — 혈당이 낮으면 늘고 인슐린이 누른다
 *   Lgn = kL·(Gn − Gnb)                                       간: 글루카곤 → 글리코젠 분해 → 포도당 방출
 * 장 흡수는 두 칸 사슬(Q1 → Q2 → 혈액, Dalla Man et al. 2007 단순형). 75 g 포도당 식사, 분포 부피 V ≈ 1.9 dL/kg × 70 kg.
 * 숫자는 교과서 크기에 맞춘 어림값이다 (정상 공복 ≈ 90 mg/dL, 식후 최고 < 180, 2~3시간 뒤 제자리).
 */

export type GluScenario = "meal" | "fast" | "exercise";
export type GluCond = "normal" | "t1" | "t2";

export interface GluSeries {
  t: Float64Array;
  G: Float64Array;
  I: Float64Array;
  Gn: Float64Array;
  /** 간 글리코젠 (공복 처음 = 1) */
  glyc: Float64Array;
  /** 근육·지방의 포도당 흡수 (mg/dL/min) */
  uptake: Float64Array;
  /** 간의 포도당 방출(+) / 저장(−) */
  liver: Float64Array;
  peak: number;
  base: number;
}

const V = 133; // dL
const Gb = 90;
const Ib = 10; // µU/mL
const Gnb = 75; // pg/mL

interface Par {
  sg: number;
  p2: number;
  p3: number;
  n: number;
  sigma: number;
  h: number;
  /** 간 인슐린 저항성 → 공복에도 간이 포도당을 더 낸다 (mg/dL/min) */
  hgp: number;
  /** 글루카곤 배수 (1형: 섬 안 인슐린 브레이크가 없어 α세포가 덜 눌린다) */
  gnx: number;
}

function par(c: GluCond): Par {
  const base: Par = { sg: 0.015, p2: 0.025, p3: 2.2e-5, n: 0.12, sigma: 0, h: 80, hgp: 0, gnx: 1 };
  base.sigma = (base.n * Ib) / (Gb - base.h); // 공복에 Ib를 유지할 만큼
  if (c === "t1") return { ...base, sigma: base.sigma * 0.08, hgp: 0.2, gnx: 2.2 }; // β세포가 거의 없다 (주사 맞기 전)
  if (c === "t2") return { ...base, p3: base.p3 * 0.3, sigma: base.sigma * 0.6, hgp: 0.9 }; // 인슐린 저항성 + 분비 부족
  return base;
}

export function simulateGlucose(sc: GluScenario, cond: GluCond, minutes = 300, dt = 0.25): GluSeries {
  const p = par(cond);
  const N = Math.round(minutes / 1) + 1;
  const out: GluSeries = { t: new Float64Array(N), G: new Float64Array(N), I: new Float64Array(N), Gn: new Float64Array(N), glyc: new Float64Array(N), uptake: new Float64Array(N), liver: new Float64Array(N), peak: 0, base: 0 };
  let G = Gb;
  let I = Ib;
  let X = 0;
  let Gn = Gnb;
  let q1 = 0;
  let q2 = 0;
  let glyc = 1;
  const ka = 0.026;
  const kg = 0.08;
  const kL = 0.012; // mg/dL/min per pg/mL
  const gnTarget = (g: number, i: number) => Gnb * Math.max(0.35, Math.min(4, 1 + (3 * (Gb - g)) / Gb)) * Math.max(0.6, Math.min(1.3, 1 - 0.008 * (i - Ib)));
  let liverOut = 0;
  let upt = 0;
  const step = (t: number, record: boolean) => {
    const ex = sc === "exercise" && t >= 30 && t < 90 ? 1 : 0;
    const ra = (0.9 * ka * q2 * 1000) / V; // g → mg/dL/min
    const uex = ex * 0.004 * G; // 운동: 인슐린 없이도 근육이 포도당을 쓴다 (GLUT4)
    // 운동 중에는 교감 신경이 글루카곤을 올리고 인슐린 분비를 누른다
    const sig = ex ? p.sigma * 0.4 : p.sigma;
    const gnT = gnTarget(G, I) * p.gnx * (ex ? 1.6 : 1);
    liverOut = kL * (Gn - Gnb);
    upt = X * G + uex;
    const dG = -p.sg * (G - Gb) - X * G + ra + liverOut + p.hgp - uex;
    const dX = -p.p2 * X + p.p3 * (I - Ib);
    const dI = -p.n * I + sig * Math.max(0, G - p.h);
    const dGn = -kg * (Gn - gnT);
    G = Math.max(20, G + dG * dt);
    X += dX * dt;
    I = Math.max(0, I + dI * dt);
    Gn += dGn * dt;
    const d1 = -ka * q1;
    q2 += (ka * q1 - ka * q2) * dt;
    q1 += d1 * dt;
    // 간 글리코젠: 간이 포도당을 내보내면 줄고, 인슐린이 높으면(식후) 쌓인다 + 공복 기초 소모
    glyc = Math.max(0, Math.min(1.6, glyc + dt * (-0.0006 - 0.0005 * (liverOut + p.hgp) + 0.00003 * Math.max(0, I - Ib))));
    void record;
  };
  // 조건마다 공복 정상 상태에서 출발
  for (let t = 0; t < 900; t += dt) step(-1000, false);
  glyc = 1;
  out.base = G;
  if (sc === "meal") q1 = 75;
  let k = 0;
  for (let t = 0; k < N; t += dt) {
    if (t >= k - 1e-9) {
      out.t[k] = k;
      out.G[k] = G;
      out.I[k] = I;
      out.Gn[k] = Gn;
      out.glyc[k] = glyc;
      out.uptake[k] = upt;
      out.liver[k] = liverOut;
      out.peak = Math.max(out.peak, G);
      k++;
    }
    step(t, true);
  }
  return out;
}

export const GLU = { Gb, Ib, Gnb };

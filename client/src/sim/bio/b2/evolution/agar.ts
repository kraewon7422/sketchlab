import { mulberry } from "./rand";

/**
 * 디스크 확산법 (Kirby–Bauer) — 지름 90 mm 배지, 1칸 = 1 mm, 시간 단위 = 시간(h).
 *   항생제: 지름 6 mm 종이 디스크에서 천천히 풀려 한천(두께 4 mm)으로 확산 (D ≈ 1.8 mm²/h ≈ 5·10⁻⁶ cm²/s,
 *     작은 분자의 젤 속 확산 계수 크기), 조금씩 분해.
 *   세균: 처음엔 고르게 얇게 바른 잔디(0.01), 로지스틱 성장. 약 효과는 약력학 함수 ψ(c)
 *     (Regoes et al. 2004, Antimicrob. Agents Chemother. 48:3670): c = MIC에서 순성장 0, 그 이상이면 죽는다.
 *     자라는 세포만 죽는다고 보아 ψ에 (1 − 밀도)를 곱한다 → 잔디가 빽빽해진 뒤엔 약이 와도 안 죽는다 ("임계 시간").
 *   내성 돌연변이: 처음부터 아주 드물게 섞여 있다 (MIC 8배) → 억제 띠 안에 군집으로 자란다.
 *   억제 띠 지름 = 디스크 중심에서 잔디(감수성 세균)가 다시 짙어지는 곳까지의 거리 × 2.
 */

export interface Drug {
  ko: string;
  en: string;
  code: string;
  /** 디스크 한 장의 양 (µg) */
  dose: number;
  /** 최소 억제 농도 (µg/mL) */
  mic: number;
  color: string;
}

export const DRUGS: Drug[] = [
  { ko: "페니실린", en: "Penicillin", code: "P", dose: 10, mic: 0.4, color: "#2563EB" },
  { ko: "테트라사이클린", en: "Tetracycline", code: "TE", dose: 30, mic: 4, color: "#E2733F" },
  { ko: "스트렙토마이신", en: "Streptomycin", code: "S", dose: 10, mic: 2, color: "#7C3AED" },
];

export interface Disc {
  x: number;
  y: number;
  d: number;
}

export const DISH = 90;
const AGAR_ML_PER_CELL = 0.004; // 1 mm × 1 mm × 4 mm
const D_DRUG = 1.8;
const K_REL = 0.6; // 디스크에서 풀리는 빠르기 (1/h)
const K_DEG = 0.02; // 분해 (1/h)
const R_GROW = 1.0; // 1/h (배가 시간 ≈ 42분)
const PSI_MIN = -2;
const KAPPA = 2;
export const RES_FACTOR = 8;
export const INCUBATE = 18;
export const DT = 0.1;

export interface Plate {
  n: number;
  inDish: Uint8Array;
  B: Float32Array;
  R: Float32Array;
  C: Float32Array[];
  tmp: Float32Array;
  res: Array<{ cells: number[]; m: number; d: number }>;
  t: number;
  discs: Disc[];
  mics: number[];
}

/** 약력학 성장률 ψ(c)/ψmax (Regoes 2004) */
export function psi(c: number, mic: number): number {
  const z = Math.pow(c / mic, KAPPA);
  return 1 - ((1 - PSI_MIN) * z) / (z - PSI_MIN);
}

export function newPlate(discs: Disc[], opts: { mutants: boolean; seed: number; dose?: number[]; mic?: number[] }): Plate {
  const n = DISH;
  const inDish = new Uint8Array(n * n);
  const c0 = (n - 1) / 2;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) inDish[y * n + x] = (x - c0) ** 2 + (y - c0) ** 2 <= (n / 2 - 1) ** 2 ? 1 : 0;
  const B = new Float32Array(n * n);
  const R = new Float32Array(n * n);
  const rand = mulberry(opts.seed);
  for (let i = 0; i < n * n; i++) {
    if (!inDish[i]) continue;
    B[i] = 0.01;
    if (opts.mutants && rand() < 1 / 350) R[i] = 0.01;
  }
  const C = DRUGS.map(() => new Float32Array(n * n));
  const res = discs.map((dc) => {
    const cells: number[] = [];
    for (let y = Math.floor(dc.y - 3); y <= Math.ceil(dc.y + 3); y++)
      for (let x = Math.floor(dc.x - 3); x <= Math.ceil(dc.x + 3); x++)
        if (x >= 0 && y >= 0 && x < n && y < n && inDish[y * n + x] && (x + 0.5 - dc.x) ** 2 + (y + 0.5 - dc.y) ** 2 <= 9) cells.push(y * n + x);
    return { cells, m: opts.dose?.[dc.d] ?? DRUGS[dc.d]!.dose, d: dc.d };
  });
  return { n, inDish, B, R, C, tmp: new Float32Array(n * n), res, t: 0, discs, mics: opts.mic ?? DRUGS.map((d) => d.mic) };
}

function diffuse(p: Plate, f: Float32Array, D: number, dt: number) {
  const { n, inDish, tmp } = p;
  const a = D * dt; // dx = 1 mm
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const i = y * n + x;
      if (!inDish[i]) {
        tmp[i] = 0;
        continue;
      }
      const v = f[i]!;
      // 배지 벽은 막혀 있다 (밖이면 자기 값)
      const l = x > 0 && inDish[i - 1] ? f[i - 1]! : v;
      const r = x < n - 1 && inDish[i + 1] ? f[i + 1]! : v;
      const u = y > 0 && inDish[i - n] ? f[i - n]! : v;
      const d = y < n - 1 && inDish[i + n] ? f[i + n]! : v;
      tmp[i] = v + a * (l + r + u + d - 4 * v);
    }
  f.set(tmp);
}

/** 한 걸음 (DT 시간) */
export function stepPlate(p: Plate): void {
  const dt = DT;
  // 디스크 → 한천
  for (const r of p.res) {
    if (!r.cells.length || r.m <= 0) continue;
    const out = r.m * (1 - Math.exp(-K_REL * dt));
    r.m -= out;
    const per = out / r.cells.length / AGAR_ML_PER_CELL;
    const C = p.C[r.d]!;
    for (const i of r.cells) C[i] = C[i]! + per;
  }
  for (let k = 0; k < p.C.length; k++) {
    if (!p.res.some((r) => r.d === k)) continue;
    const C = p.C[k]!;
    diffuse(p, C, D_DRUG, dt);
    const dec = Math.exp(-K_DEG * dt);
    for (let i = 0; i < C.length; i++) C[i] = C[i]! * dec;
  }
  const { B, R, inDish, C, mics } = p;
  for (let i = 0; i < B.length; i++) {
    if (!inDish[i]) continue;
    let gs = 1;
    let gr = 1;
    for (let k = 0; k < C.length; k++) {
      const c = C[k]![i]!;
      if (c <= 0) continue;
      gs = Math.min(gs, psi(c, mics[k]!));
      gr = Math.min(gr, psi(c, mics[k]! * RES_FACTOR));
    }
    const room = Math.max(0, 1 - B[i]! - R[i]!);
    B[i] = Math.max(0, B[i]! + R_GROW * gs * B[i]! * room * dt);
    R[i] = Math.max(0, R[i]! + R_GROW * 0.9 * gr * R[i]! * room * dt);
  }
  // 내성 군집은 옆으로 조금 퍼진다
  diffuse(p, R, 0.004, dt);
  p.t += dt;
}

/** 디스크마다 억제 띠 지름 (mm) — 16방향 평균. 띠가 없으면 디스크 지름 6 */
export function zoneDiameters(p: Plate): number[] {
  const { n, B, inDish } = p;
  return p.discs.map((dc) => {
    let sum = 0;
    let cnt = 0;
    for (let a = 0; a < 16; a++) {
      const th = (a / 16) * Math.PI * 2;
      let rr = 3;
      let hitWall = false;
      for (; rr < 45; rr += 0.5) {
        const x = Math.floor(dc.x + Math.cos(th) * rr);
        const y = Math.floor(dc.y + Math.sin(th) * rr);
        if (x < 0 || y < 0 || x >= n || y >= n || !inDish[y * n + x]) {
          hitWall = true;
          break;
        }
        if (B[y * n + x]! > 0.5) break;
      }
      if (!hitWall) {
        sum += rr;
        cnt++;
      }
    }
    return cnt ? Math.max(6, 2 * (sum / cnt)) : 6;
  });
}

/** 끝까지 배양 (시험용) */
export function incubate(p: Plate, hours = INCUBATE): Plate {
  while (p.t < hours - 1e-9) stepPlate(p);
  return p;
}

/** 저장되는 상태 */
export interface AgarState {
  discs: Disc[];
  /** 지금 놓을 약 (DRUGS 번호) */
  drug: number;
  /** 처음부터 드물게 섞인 내성 돌연변이 */
  mutants: boolean;
  seed: number;
}

export const agarDefaults: AgarState = {
  discs: [
    { x: 26, y: 34, d: 0 },
    { x: 64, y: 34, d: 1 },
    { x: 45, y: 66, d: 2 },
  ],
  drug: 0,
  mutants: true,
  seed: 1,
};

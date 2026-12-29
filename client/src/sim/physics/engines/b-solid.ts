/**
 * 고체 물리 엔진 (화면 없음)
 *   1) 2차원 격자: 원자 + 용수철, 속도-베를레 적분 + 랑주뱅 열욕(온도)
 *   2) 1차원 사슬 분산 관계: 단원자 ω = 2√(K/m)|sin(ka/2)|, 이원자 음향·광학 가지
 *   3) 브래그 회절: 2d sinθ = nλ, N겹 면의 세기
 * 격자 단위: 길이 = px, 질량 m = 1, 시간 = 시뮬레이션 단위 (화면에서 배속을 곱한다)
 */

export type LatticeKind = "square" | "tri";

export interface Lattice {
  n: number;
  cols: number;
  rows: number;
  kind: LatticeKind;
  a: number;
  x0: Float64Array;
  y0: Float64Array;
  x: Float64Array;
  y: Float64Array;
  vx: Float64Array;
  vy: Float64Array;
  fx: Float64Array;
  fy: Float64Array;
  /** 가장자리 고정 원자 */
  pin: Uint8Array;
  /** 결합 (i, j, 평형 길이, 상대 강성) */
  bi: Int32Array;
  bj: Int32Array;
  bl: Float64Array;
  bk: Float64Array;
  /** 원자마다 열욕 온도 kT (음수 = 열욕 없음) */
  bath: Float64Array;
}

/** cols×rows 격자 (ox, oy = 왼쪽 위 원자 자리). 정사각은 대각 용수철(0.5K)을 더해 전단에도 버틴다 */
export function createLattice(cols: number, rows: number, kind: LatticeKind, a: number, ox = 0, oy = 0): Lattice {
  const n = cols * rows;
  const x0 = new Float64Array(n);
  const y0 = new Float64Array(n);
  const pin = new Uint8Array(n);
  const dy = kind === "tri" ? (a * Math.sqrt(3)) / 2 : a;
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      x0[i] = ox + c * a + (kind === "tri" && r % 2 === 1 ? a / 2 : 0);
      y0[i] = oy + r * dy;
      pin[i] = r === 0 || c === 0 || r === rows - 1 || c === cols - 1 ? 1 : 0;
    }
  const bonds: [number, number, number][] = [];
  const id = (c: number, r: number) => (c >= 0 && c < cols && r >= 0 && r < rows ? r * cols + c : -1);
  const add = (i: number, j: number, k: number) => {
    if (i >= 0 && j >= 0 && !(pin[i] && pin[j])) bonds.push([i, j, k]);
  };
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const i = id(c, r);
      add(i, id(c + 1, r), 1);
      if (kind === "square") {
        add(i, id(c, r + 1), 1);
        add(i, id(c + 1, r + 1), 0.5);
        add(i, id(c - 1, r + 1), 0.5);
      } else if (r % 2 === 0) {
        add(i, id(c, r + 1), 1);
        add(i, id(c - 1, r + 1), 1);
      } else {
        add(i, id(c, r + 1), 1);
        add(i, id(c + 1, r + 1), 1);
      }
    }
  const m = bonds.length;
  const bi = new Int32Array(m);
  const bj = new Int32Array(m);
  const bl = new Float64Array(m);
  const bk = new Float64Array(m);
  bonds.forEach(([i, j, k], b) => {
    bi[b] = i;
    bj[b] = j;
    bl[b] = Math.hypot(x0[j]! - x0[i]!, y0[j]! - y0[i]!);
    bk[b] = k;
  });
  return { n, cols, rows, kind, a, x0, y0, x: Float64Array.from(x0), y: Float64Array.from(y0), vx: new Float64Array(n), vy: new Float64Array(n), fx: new Float64Array(n), fy: new Float64Array(n), pin, bi, bj, bl, bk, bath: new Float64Array(n).fill(-1) };
}

/** 모두 제자리·정지 */
export function resetLattice(L: Lattice): void {
  L.x.set(L.x0);
  L.y.set(L.y0);
  L.vx.fill(0);
  L.vy.fill(0);
}

export function computeForces(L: Lattice, K: number): void {
  const { x, y, fx, fy, bi, bj, bl, bk } = L;
  fx.fill(0);
  fy.fill(0);
  for (let b = 0; b < bi.length; b++) {
    const i = bi[b]!;
    const j = bj[b]!;
    const dx = x[j]! - x[i]!;
    const dy = y[j]! - y[i]!;
    const len = Math.sqrt(dx * dx + dy * dy) || 1e-9;
    const s = (K * bk[b]! * (len - bl[b]!)) / len;
    fx[i]! += s * dx;
    fy[i]! += s * dy;
    fx[j]! -= s * dx;
    fy[j]! -= s * dy;
  }
}

// 표준 정규 난수 (박스-뮬러, 짝 하나를 남겨 둔다 — 할당 없음)
let spare = 0;
let hasSpare = false;
export function gauss(): number {
  if (hasSpare) {
    hasSpare = false;
    return spare;
  }
  let u = 0;
  while (u <= 1e-12) u = Math.random();
  const v = Math.random();
  const r = Math.sqrt(-2 * Math.log(u));
  spare = r * Math.sin(2 * Math.PI * v);
  hasSpare = true;
  return r * Math.cos(2 * Math.PI * v);
}

/**
 * 한 걸음: 속도-베를레 (힘은 L.fx에 이미 들어 있어야 한다 — 처음엔 computeForces 한 번)
 *   + 열욕이 있는 원자는 랑주뱅 O 단계 v ← c v + √((1−c²)kT/m) ξ
 *   hold ≥ 0 이면 그 원자를 (hx, hy)에 붙잡는다 (손으로 끌기)
 */
export function stepLattice(L: Lattice, dt: number, K: number, m: number, gamma: number, hold = -1, hx = 0, hy = 0): void {
  const { n, x, y, vx, vy, fx, fy, pin, bath } = L;
  const h = (0.5 * dt) / m;
  for (let i = 0; i < n; i++) {
    if (pin[i]) continue;
    vx[i]! += h * fx[i]!;
    vy[i]! += h * fy[i]!;
    x[i]! += dt * vx[i]!;
    y[i]! += dt * vy[i]!;
  }
  if (hold >= 0) {
    x[hold] = hx;
    y[hold] = hy;
    vx[hold] = 0;
    vy[hold] = 0;
  }
  computeForces(L, K);
  const c = Math.exp(-gamma * dt);
  for (let i = 0; i < n; i++) {
    if (pin[i] || i === hold) continue;
    vx[i]! += h * fx[i]!;
    vy[i]! += h * fy[i]!;
    const kT = bath[i]!;
    if (kT >= 0 && gamma > 0) {
      const s = Math.sqrt(((1 - c * c) * kT) / m);
      vx[i] = c * vx[i]! + s * gauss();
      vy[i] = c * vy[i]! + s * gauss();
    }
  }
}

/** 운동 에너지 + 탄성 퍼텐셜 에너지 */
export function latticeEnergy(L: Lattice, K: number, m: number): { kin: number; pot: number } {
  let kin = 0;
  for (let i = 0; i < L.n; i++) kin += 0.5 * m * (L.vx[i]! ** 2 + L.vy[i]! ** 2);
  let pot = 0;
  for (let b = 0; b < L.bi.length; b++) {
    const i = L.bi[b]!;
    const j = L.bj[b]!;
    const len = Math.hypot(L.x[j]! - L.x[i]!, L.y[j]! - L.y[i]!);
    pot += 0.5 * K * L.bk[b]! * (len - L.bl[b]!) ** 2;
  }
  return { kin, pot };
}

/** 긴 파장 소리 빠르기 (세로파 c_L, 가로파 c_T) — 정사각(대각 0.5K) / 삼각 격자 */
export function soundSpeeds(kind: LatticeKind, K: number, m: number, a: number): { cl: number; ct: number } {
  const w = a * Math.sqrt(K / m);
  return kind === "square" ? { cl: w * Math.sqrt(1.5), ct: w * Math.sqrt(0.5) } : { cl: w * Math.sqrt(9 / 8), ct: w * Math.sqrt(3 / 8) };
}

/** 왼쪽에서 오른쪽으로 가는 파동 묶음 (세로파 = x로, 가로파 = y로 흔들림) */
export function launchPacket(L: Lattice, transverse: boolean, amp: number, k: number, c: number): void {
  resetLattice(L);
  let xmin = Infinity;
  let xmax = -Infinity;
  for (let i = 0; i < L.n; i++) {
    xmin = Math.min(xmin, L.x0[i]!);
    xmax = Math.max(xmax, L.x0[i]!);
  }
  const xc = xmin + Math.min(4 * L.a, (xmax - xmin) * 0.25);
  const sg = 1.8 * L.a;
  for (let i = 0; i < L.n; i++) {
    if (L.pin[i]) continue;
    const s = L.x0[i]! - xc;
    const e = Math.exp(-((s / sg) ** 2));
    const u = amp * e * Math.cos(k * s);
    const du = amp * e * ((-2 * s) / (sg * sg)) * Math.cos(k * s) - amp * e * k * Math.sin(k * s);
    // u(x − ct) → v = −c u'
    if (transverse) {
      L.y[i] = L.y0[i]! + u;
      L.vy[i] = -c * du;
    } else {
      L.x[i] = L.x0[i]! + u;
      L.vx[i] = -c * du;
    }
  }
}

/** 원자 idx 둘레를 바깥으로 밀어 둥근 파동을 낸다 */
export function radialPulse(L: Lattice, idx: number, amp: number): void {
  const R = 1.7 * L.a;
  for (let i = 0; i < L.n; i++) {
    if (L.pin[i]) continue;
    const dx = L.x0[i]! - L.x0[idx]!;
    const dy = L.y0[i]! - L.y0[idx]!;
    const r = Math.hypot(dx, dy);
    if (r < 1e-9 || r > R) continue;
    const u = amp * (1 - r / R);
    L.x[i]! += (u * dx) / r;
    L.y[i]! += (u * dy) / r;
  }
}

/** 가장 가까운 움직이는 원자 (없으면 −1) */
export function nearestAtom(L: Lattice, px: number, py: number, maxD: number): number {
  let best = -1;
  let bd = maxD * maxD;
  for (let i = 0; i < L.n; i++) {
    if (L.pin[i]) continue;
    const d = (L.x[i]! - px) ** 2 + (L.y[i]! - py) ** 2;
    if (d < bd) {
      bd = d;
      best = i;
    }
  }
  return best;
}

// ── 1차원 사슬 분산 관계

/** 단원자 사슬: ω(k) = 2√(K/m)|sin(ka/2)| */
export function monoOmega(k: number, K: number, m: number, a: number): number {
  return 2 * Math.sqrt(K / m) * Math.abs(Math.sin((k * a) / 2));
}

/** 단원자 무리 속도 dω/dk = a√(K/m) cos(ka/2) · sign(sin(ka/2)) */
export function monoGroup(k: number, K: number, m: number, a: number): number {
  const s = Math.sin((k * a) / 2);
  return a * Math.sqrt(K / m) * Math.cos((k * a) / 2) * (s >= 0 ? 1 : -1);
}

/**
 * 이원자 사슬 (질량 m1, m2 번갈아, 단위칸 길이 a, 같은 용수철 K):
 *   ω² = K(1/m1+1/m2) ∓ K√((1/m1+1/m2)² − 4 sin²(ka/2)/(m1 m2))   (− 음향, + 광학)
 */
export function diOmega(k: number, K: number, m1: number, m2: number, a: number, optical: boolean): number {
  const s = 1 / m1 + 1 / m2;
  const sn = Math.sin((k * a) / 2);
  const root = Math.sqrt(Math.max(0, s * s - (4 * sn * sn) / (m1 * m2)));
  return Math.sqrt(Math.max(0, K * (s + (optical ? root : -root))));
}

/**
 * 이원자 모드의 두 원자 진폭 (복소수: 원자1 = (u,0), 원자2 = (vr, vi)), 큰 쪽이 1이 되게.
 *   (2K − m1ω²) u = K(1 + e^{−ika}) v
 */
export function diAmplitudes(k: number, K: number, m1: number, m2: number, a: number, optical: boolean, out: Float64Array): void {
  const w2 = diOmega(k, K, m1, m2, a, optical) ** 2;
  const A = 2 * K - m1 * w2;
  const br = K * (1 + Math.cos(k * a));
  const bi = -K * Math.sin(k * a);
  const bb = br * br + bi * bi;
  let u = 1;
  let vr: number;
  let vi: number;
  if (bb < 1e-12) {
    // 영역 끝: 한쪽 원자만 움직인다
    if (Math.abs(A) < 1e-9 * K) {
      vr = 0;
      vi = 0;
    } else {
      u = 0;
      vr = 1;
      vi = 0;
    }
  } else {
    // v = A u / (br + i bi)
    vr = (A * br) / bb;
    vi = (-A * bi) / bb;
  }
  const big = Math.max(Math.abs(u), Math.hypot(vr, vi)) || 1;
  out[0] = u / big;
  out[1] = vr / big;
  out[2] = vi / big;
}

// ── 브래그 회절

/** 2d sinθ = nλ 를 만족하는 각 (도), n = 1, 2, … */
export function braggAngles(d: number, lam: number): number[] {
  const out: number[] = [];
  for (let n = 1; n * lam <= 2 * d; n++) out.push((Math.asin((n * lam) / (2 * d)) * 180) / Math.PI);
  return out;
}

/** N겹 면에서 반사된 빛의 세기 (최댓값 1): sin²(Nφ/2) / (N² sin²(φ/2)), φ = 2π·2d sinθ/λ */
export function braggIntensity(thetaDeg: number, d: number, lam: number, N: number): number {
  const phi = (2 * Math.PI * 2 * d * Math.sin((thetaDeg * Math.PI) / 180)) / lam;
  const s = Math.sin(phi / 2);
  if (Math.abs(s) < 1e-9) return 1;
  const v = Math.sin((N * phi) / 2) / (N * s);
  return v * v;
}

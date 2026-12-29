/**
 * SIR 감염병 모형 (Kermack & McKendrick 1927).
 *   S' = −β·S·I,  I' = β·S·I − γ·I,  R' = γ·I   (비율, 합 = 1),  γ = 1/감염 기간,  R₀ = β/γ
 *   집단 면역 문턱 = 1 − 1/R₀ (그 비율 이상이 면역이면 Rₑ = R₀·S < 1 → 번지지 못한다)
 *   최종 크기 z (백신 비율 v): z = (1 − v)(1 − e^{−R₀ z})  — 가장 큰 근 (R₀(1−v) ≤ 1이면 0)
 * 점(행위자) 모형: 사람 점이 상자 안을 움직이며, 반지름 ρ 안에 들어온 감염자에게서 시간당 λ의 위험으로 옮는다.
 *   잘 섞인다면 한 감염자 곁(반지름 ρ 안)에 있는 사람 수의 기댓값 = n·πρ² (n = 밀도, 상자 넓이 1)
 *   → R₀ = λ·n·πρ²·τ → λ = R₀ / (n·πρ²·τ).
 *   (공간 상관 때문에 실제 퍼짐은 ODE보다 조금 느리다 — 점은 그림, 곡선은 이론.)
 */

export interface SirPoint {
  t: number;
  S: number;
  I: number;
  R: number;
}

export function sirOde(R0: number, tau: number, v: number, days: number, i0 = 0.002, dt = 0.05): SirPoint[] {
  const g = 1 / tau;
  const b = R0 * g;
  let S = Math.max(0, 1 - v - i0);
  let I = i0;
  let R = 0;
  const out: SirPoint[] = [];
  const every = Math.max(1, Math.round(0.5 / dt));
  const n = Math.round(days / dt);
  const f = (s: number, i: number) => [-b * s * i, b * s * i - g * i, g * i] as const;
  for (let k = 0; k <= n; k++) {
    if (k % every === 0) out.push({ t: k * dt, S, I, R });
    // RK4
    const a1 = f(S, I);
    const a2 = f(S + (dt / 2) * a1[0], I + (dt / 2) * a1[1]);
    const a3 = f(S + (dt / 2) * a2[0], I + (dt / 2) * a2[1]);
    const a4 = f(S + dt * a3[0], I + dt * a3[1]);
    S += (dt / 6) * (a1[0] + 2 * a2[0] + 2 * a3[0] + a4[0]);
    I += (dt / 6) * (a1[1] + 2 * a2[1] + 2 * a3[1] + a4[1]);
    R += (dt / 6) * (a1[2] + 2 * a2[2] + 2 * a3[2] + a4[2]);
  }
  return out;
}

/** 최종적으로 걸리는 비율 (전체 인구 기준) */
export function finalSize(R0: number, v = 0): number {
  const s0 = 1 - v;
  if (R0 * s0 <= 1) return 0;
  // f(z) = s0(1 − e^{−R0 z}) − z 는 (0, s0]에서 양수 근 하나 — 이분법
  let lo = 1e-9;
  let hi = s0;
  for (let i = 0; i < 100; i++) {
    const m = (lo + hi) / 2;
    if (s0 * (1 - Math.exp(-R0 * m)) - m > 0) lo = m;
    else hi = m;
  }
  return (lo + hi) / 2;
}

export const herdThreshold = (R0: number) => Math.max(0, 1 - 1 / R0);

// ───────────────────────────── 점 모형

/** 0 = 감수성 S, 1 = 감염 I, 2 = 회복 R, 3 = 백신 V */
export interface Agents {
  n: number;
  x: Float32Array;
  y: Float32Array;
  vx: Float32Array;
  vy: Float32Array;
  st: Uint8Array;
  /** 감염된 뒤 지난 날 */
  age: Float32Array;
  t: number;
}

export const RHO = 0.035; // 접촉 반지름 (상자 = 1)
export const SPEED = 0.06; // 상자/일

export function makeAgents(n: number, v: number, rnd: () => number, seeds = 3): Agents {
  const a: Agents = { n, x: new Float32Array(n), y: new Float32Array(n), vx: new Float32Array(n), vy: new Float32Array(n), st: new Uint8Array(n), age: new Float32Array(n), t: 0 };
  for (let i = 0; i < n; i++) {
    a.x[i] = rnd();
    a.y[i] = rnd();
    const th = rnd() * Math.PI * 2;
    a.vx[i] = Math.cos(th) * SPEED;
    a.vy[i] = Math.sin(th) * SPEED;
    a.st[i] = rnd() < v ? 3 : 0;
  }
  let put = 0;
  for (let i = 0; i < n && put < seeds; i++)
    if (a.st[i] === 0) {
      a.st[i] = 1;
      put++;
    }
  return a;
}

/** 감염 위험률 λ (/일) — R₀가 맞도록 */
export function contactHazard(R0: number, tau: number, n: number): number {
  return R0 / (n * Math.PI * RHO * RHO * tau);
}

export function stepAgents(a: Agents, dt: number, R0: number, tau: number, rnd: () => number): void {
  const p = 1 - Math.exp(-contactHazard(R0, tau, a.n) * dt);
  const r2 = RHO * RHO;
  for (let i = 0; i < a.n; i++) {
    if (a.st[i] !== 1 || a.age[i]! < 0) continue;
    for (let j = 0; j < a.n; j++) {
      if (a.st[j] !== 0) continue;
      const dx = a.x[i]! - a.x[j]!;
      const dy = a.y[i]! - a.y[j]!;
      if (dx * dx + dy * dy < r2 && rnd() < p) {
        a.st[j] = 1;
        a.age[j] = -1e-6; // 이번 걸음에 걸린 사람은 이번에 옮기지 않는다
      }
    }
  }
  for (let i = 0; i < a.n; i++) {
    if (a.st[i] === 1) {
      a.age[i] = a.age[i]! + dt;
      // 지수 분포 감염 기간 (ODE와 같은 가정): 회복 확률 dt/τ
      if (a.age[i]! > 0 && rnd() < dt / tau) a.st[i] = 2;
    }
    // 조금씩 방향을 틀며 걷기 + 벽에서 튕기기
    const th = (rnd() - 0.5) * 0.6;
    const c = Math.cos(th);
    const s = Math.sin(th);
    let vx = a.vx[i]! * c - a.vy[i]! * s;
    let vy = a.vx[i]! * s + a.vy[i]! * c;
    let x = a.x[i]! + vx * dt;
    let y = a.y[i]! + vy * dt;
    if (x < 0) {
      x = -x;
      vx = -vx;
    }
    if (x > 1) {
      x = 2 - x;
      vx = -vx;
    }
    if (y < 0) {
      y = -y;
      vy = -vy;
    }
    if (y > 1) {
      y = 2 - y;
      vy = -vy;
    }
    a.x[i] = x;
    a.y[i] = y;
    a.vx[i] = vx;
    a.vy[i] = vy;
  }
  a.t += dt;
}

export function counts(a: Agents): [number, number, number, number] {
  const c: [number, number, number, number] = [0, 0, 0, 0];
  for (let i = 0; i < a.n; i++) c[a.st[i] as 0 | 1 | 2 | 3]++;
  return c;
}

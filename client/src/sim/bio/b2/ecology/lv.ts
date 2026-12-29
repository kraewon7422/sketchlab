/**
 * 로트카–볼테라 포식자–피식자 모형 (Lotka 1925, Volterra 1926).
 *   dx/dt = αx − βxy   (피식자: 토끼)
 *   dy/dt = δxy − γy   (포식자: 여우)
 * 보존량 V = δx − γ ln x + βy − α ln y — 궤도마다 일정해서 위상 평면의 궤도는 닫힌 고리가 된다.
 * 평형점 (γ/δ, α/β) 근처의 작은 진동 주기 ≈ 2π/√(αγ).
 * 참고: Murray, Mathematical Biology I (3rd ed.), §3.1.
 */
export interface LVParams {
  a: number;
  b: number;
  g: number;
  d: number;
}

export function lvDeriv(p: LVParams, x: number, y: number): [number, number] {
  return [p.a * x - p.b * x * y, p.d * x * y - p.g * y];
}

/** RK4 한 걸음 */
export function lvStep(p: LVParams, x: number, y: number, h: number): [number, number] {
  const [k1x, k1y] = lvDeriv(p, x, y);
  const [k2x, k2y] = lvDeriv(p, x + (h / 2) * k1x, y + (h / 2) * k1y);
  const [k3x, k3y] = lvDeriv(p, x + (h / 2) * k2x, y + (h / 2) * k2y);
  const [k4x, k4y] = lvDeriv(p, x + h * k3x, y + h * k3y);
  return [x + (h / 6) * (k1x + 2 * k2x + 2 * k3x + k4x), y + (h / 6) * (k1y + 2 * k2y + 2 * k3y + k4y)];
}

export function lvV(p: LVParams, x: number, y: number): number {
  return p.d * x - p.g * Math.log(x) + p.b * y - p.a * Math.log(y);
}

export const lvEq = (p: LVParams): [number, number] => [p.g / p.d, p.a / p.b];

/** t = 0..T 를 h 간격으로 */
export function lvRun(p: LVParams, x0: number, y0: number, T: number, h = 0.01): { t: number[]; x: number[]; y: number[] } {
  const n = Math.ceil(T / h);
  const t = [0];
  const x = [x0];
  const y = [y0];
  let cx = x0;
  let cy = y0;
  for (let i = 1; i <= n; i++) {
    [cx, cy] = lvStep(p, cx, cy, h);
    t.push(i * h);
    x.push(cx);
    y.push(cy);
  }
  return { t, x, y };
}

/** 피식자 수가 위로 평형값을 지나는 시각들 사이 간격의 평균 = 주기 */
export function lvPeriod(p: LVParams, x0: number, y0: number, h = 0.005): number {
  const run = lvRun(p, x0, y0, (2 * Math.PI) / Math.sqrt(p.a * p.g) * 6, h);
  const xe = lvEq(p)[0];
  const cross: number[] = [];
  for (let i = 1; i < run.x.length; i++) {
    const a = run.x[i - 1]! - xe;
    const b = run.x[i]! - xe;
    if (a < 0 && b >= 0) cross.push(run.t[i - 1]! + (h * -a) / (b - a));
  }
  if (cross.length < 2) return NaN;
  return (cross[cross.length - 1]! - cross[0]!) / (cross.length - 1);
}

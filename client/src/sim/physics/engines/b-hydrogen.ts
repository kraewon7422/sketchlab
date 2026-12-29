/**
 * 수소 원자 궤도 ψₙₗₘ = Rₙₗ(r) · Yₗₘ(θ, φ) (실수 구면 조화 함수) — 길이 단위 보어 반지름 a₀ = 0.529 Å.
 *   Rₙₗ(r) = N (2r/n)ˡ e^{−r/n} L^{2l+1}_{n−l−1}(2r/n),  N² = (2/n)³ (n−l−1)! / (2n (n+l)!)
 *   Eₙ = −13.606 eV / n²
 */

export const RYDBERG_EV = 13.605_693;
export const BOHR_A = 0.529_177;

function fact(n: number): number {
  let f = 1;
  for (let i = 2; i <= n; i++) f *= i;
  return f;
}

/** 일반화 라게르 다항식 L^α_k(x) (점화식) */
export function laguerre(k: number, alpha: number, x: number): number {
  if (k === 0) return 1;
  let a = 1;
  let b = 1 + alpha - x;
  for (let j = 1; j < k; j++) {
    const c = ((2 * j + 1 + alpha - x) * b - (j + alpha) * a) / (j + 1);
    a = b;
    b = c;
  }
  return b;
}

/** 지름 함수 Rₙₗ(r) (a₀ 단위, ∫R²r²dr = 1) */
export function radial(n: number, l: number, r: number): number {
  const rho = (2 * r) / n;
  const N = Math.sqrt((8 / (n * n * n)) * (fact(n - l - 1) / (2 * n * fact(n + l))));
  return N * Math.pow(rho, l) * Math.exp(-rho / 2) * laguerre(n - l - 1, 2 * l + 1, rho);
}

/** 연관 르장드르 Pₗᵐ(x), m ≥ 0 (콘던–쇼틀리 부호 없음) */
export function legendre(l: number, m: number, x: number): number {
  let pmm = 1;
  const s = Math.sqrt(Math.max(0, 1 - x * x));
  for (let i = 1; i <= m; i++) pmm *= (2 * i - 1) * s;
  if (l === m) return pmm;
  let p1 = x * (2 * m + 1) * pmm;
  if (l === m + 1) return p1;
  let p0 = pmm;
  for (let ll = m + 2; ll <= l; ll++) {
    const p2 = ((2 * ll - 1) * x * p1 - (ll + m - 1) * p0) / (ll - m);
    p0 = p1;
    p1 = p2;
  }
  return p1;
}

/** 실수 구면 조화 함수 — m > 0: cos mφ, m < 0: sin |m|φ */
export function realY(l: number, m: number, theta: number, phi: number): number {
  const am = Math.abs(m);
  const K = Math.sqrt(((2 * l + 1) / (4 * Math.PI)) * (fact(l - am) / fact(l + am)));
  const P = legendre(l, am, Math.cos(theta));
  if (m === 0) return K * P;
  return Math.SQRT2 * K * P * (m > 0 ? Math.cos(am * phi) : Math.sin(am * phi));
}

/** 데카르트 좌표 (a₀)에서 ψ */
export function psiXYZ(n: number, l: number, m: number, x: number, y: number, z: number): number {
  const r = Math.hypot(x, y, z);
  const theta = r > 0 ? Math.acos(z / r) : 0;
  const phi = Math.atan2(y, x);
  return radial(n, l, r) * realY(l, m, theta, phi);
}

/** 에너지 (eV) */
export const hEnergy = (n: number) => -RYDBERG_EV / (n * n);
/** ⟨r⟩ = [3n² − l(l+1)]/2 (a₀) */
export const meanR = (n: number, l: number) => (3 * n * n - l * (l + 1)) / 2;
/** n₂ → n₁ 전이 때 나오는 빛의 파장 (nm) */
export const lineNm = (n1: number, n2: number) => 1239.841_98 / (hEnergy(n2) - hEnergy(n1));

/** 궤도 이름: 1s, 2pz, 3dxy … */
const SUB = ["s", "p", "d", "f"] as const;
const REAL_NAMES: Record<string, string> = {
  "1,0": "z",
  "1,1": "x",
  "1,-1": "y",
  "2,0": "z²",
  "2,1": "xz",
  "2,-1": "yz",
  "2,2": "x²−y²",
  "2,-2": "xy",
  "3,0": "z³",
  "3,1": "xz²",
  "3,-1": "yz²",
  "3,2": "z(x²−y²)",
  "3,-2": "xyz",
  "3,3": "x(x²−3y²)",
  "3,-3": "y(3x²−y²)",
};
export function orbitalName(n: number, l: number, m: number): string {
  return `${n}${SUB[l]}${l > 0 ? (REAL_NAMES[`${l},${m}`] ?? "") : ""}`;
}

/**
 * 단면 ψ 값 (res × res, 반폭 ext a₀). plane "xz": 위 = +z, "xy": 위 = +y.
 * 돌려주는 최댓값 |ψ|로 색을 맞춘다.
 */
export function sliceGrid(n: number, l: number, m: number, plane: "xz" | "xy", res: number, ext: number): { v: Float32Array; max: number } {
  const v = new Float32Array(res * res);
  let max = 0;
  for (let j = 0; j < res; j++) {
    const b = ext - ((j + 0.5) / res) * 2 * ext;
    for (let i = 0; i < res; i++) {
      const a = ((i + 0.5) / res) * 2 * ext - ext;
      const p = plane === "xz" ? psiXYZ(n, l, m, a, 0, b) : psiXYZ(n, l, m, a, b, 0);
      v[j * res + i] = p;
      const q = Math.abs(p);
      if (q > max) max = q;
    }
  }
  return { v, max };
}

/** 단면 반폭 (a₀): 바깥 꼬리까지 들어오게 */
export const sliceExtent = (n: number) => 2.6 * n * n + 5;

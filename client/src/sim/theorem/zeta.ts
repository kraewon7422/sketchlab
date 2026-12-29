/**
 * 리만 제타 함수 ζ(s) — 리만 가설: "자명하지 않은 영점은 모두 Re s = 1/2 위에 있다".
 *   2026.11 Claude로 만든 증명이 Lean 코드로 발표됨 (Lean FRO·Mathlib 인증, 수학자 검토 중) — RiemannView 머리말.
 *   문제 소개(클레이 연구소): https://www.claymath.org/millennium/riemann-hypothesis/
 *   처음 영점들의 값: LMFDB https://www.lmfdb.org/zeros/zeta/ (14.134725…, 21.022039…, 25.010857…)
 *
 * 계산:
 *   Re s ≥ 1/2 : Borwein 알고리즘 2 (교대 η 급수 가속) — ζ(s) = −1/(d_n(1−2^{1−s})) Σ (−1)^k (d_k − d_n)/(k+1)^s
 *   Re s < 1/2 : 함수 방정식 ζ(s) = 2^s π^{s−1} sin(πs/2) Γ(1−s) ζ(1−s)
 *   임계선 위: 리만–지겔 Z(t) = e^{iθ(t)} ζ(1/2 + it) (실수) — 부호가 바뀌는 곳이 영점
 */

export type C = [number, number];
const cmul = (a: C, b: C): C => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
const cdiv = (a: C, b: C): C => {
  const d = b[0] * b[0] + b[1] * b[1];
  return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d];
};
const cexp = (a: C): C => {
  const e = Math.exp(a[0]);
  return [e * Math.cos(a[1]), e * Math.sin(a[1])];
};
/** x^s (x > 0 실수) */
const rpow = (x: number, s: C): C => cexp([s[0] * Math.log(x), s[1] * Math.log(x)]);
const csin = (a: C): C => [Math.sin(a[0]) * Math.cosh(a[1]), Math.cos(a[0]) * Math.sinh(a[1])];

// Borwein 계수 (n = 60 이면 |Im s| ≲ 60 까지 충분히 정확)
const NB = 60;
const DK: number[] = (() => {
  const d: number[] = [];
  let sum = 0;
  let term = 1 / NB; // i = 0: (n−1)! 4^0 / (n! 0!) = 1/n
  for (let i = 0; i <= NB; i++) {
    if (i > 0) term *= ((NB + i - 1) * 4 * (NB - i + 1)) / ((2 * i - 1) * (2 * i));
    sum += term;
    d.push(NB * sum);
  }
  return d;
})();

/** Lanczos 근사 Γ(z) (복소) */
const LG = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
export function cgamma(z: C): C {
  if (z[0] < 0.5) {
    // 반사 공식 Γ(z)Γ(1−z) = π / sin(πz)
    return cdiv([Math.PI, 0], cmul(csin([Math.PI * z[0], Math.PI * z[1]]), cgamma([1 - z[0], -z[1]])));
  }
  const zz: C = [z[0] - 1, z[1]];
  let x: C = [LG[0]!, 0];
  for (let i = 1; i < 9; i++) x = [x[0] + cdiv([LG[i]!, 0], [zz[0] + i, zz[1]])[0], x[1] + cdiv([LG[i]!, 0], [zz[0] + i, zz[1]])[1]];
  const t: C = [zz[0] + 7.5, zz[1]];
  // √(2π) t^(z+1/2) e^(−t) x
  const lt: C = [Math.log(Math.hypot(t[0], t[1])), Math.atan2(t[1], t[0])];
  const pw = cexp(cmul([zz[0] + 0.5, zz[1]], lt));
  return cmul(cmul([Math.sqrt(2 * Math.PI), 0], pw), cmul(cexp([-t[0], -t[1]]), x));
}

function zetaRight(s: C): C {
  let sum: C = [0, 0];
  const dn = DK[NB]!;
  for (let k = 0; k < NB; k++) {
    const p = rpow(k + 1, [-s[0], -s[1]]);
    const c = ((k % 2 ? -1 : 1) * (DK[k]! - dn)) / dn;
    sum = [sum[0] + c * p[0], sum[1] + c * p[1]];
  }
  const two = rpow(2, [1 - s[0], -s[1]]);
  return cdiv([-sum[0], -sum[1]], [1 - two[0], -two[1]]);
}

/** ζ(s) — s = 1 은 극 (무한대) */
export function zeta(s: C): C {
  if (s[0] >= 0.5) return zetaRight(s);
  const one: C = [1 - s[0], -s[1]];
  const f = cmul(cmul(rpow(2, s), rpow(Math.PI, [s[0] - 1, s[1]])), cmul(csin([(Math.PI * s[0]) / 2, (Math.PI * s[1]) / 2]), cgamma(one)));
  return cmul(f, zetaRight(one));
}

/** 리만–지겔 세타 θ(t) (스털링 전개) */
export function rsTheta(t: number): number {
  return (t / 2) * Math.log(t / (2 * Math.PI)) - t / 2 - Math.PI / 8 + 1 / (48 * t) + 7 / (5760 * t ** 3);
}

/** Z(t) = e^{iθ(t)} ζ(1/2 + it) — 실수값 (|Z| = |ζ|), 부호가 바뀌면 영점 */
export function hardyZ(t: number): number {
  const z = zeta([0.5, t]);
  // 작은 t는 θ(t) = arg Γ(1/4 + it/2) − (t/2) ln π 를 그대로 (2π 차이는 e^{iθ}에 상관없다)
  let th: number;
  if (t < 10) {
    const g = cgamma([0.25, t / 2]);
    th = Math.atan2(g[1], g[0]) - (t / 2) * Math.log(Math.PI);
  } else th = rsTheta(t);
  return Math.cos(th) * z[0] - Math.sin(th) * z[1];
}

/** 0 < t ≤ T 의 임계선 위 영점 (부호 바뀜 + 이분법) */
export function criticalZeros(T: number, h = 0.05): number[] {
  const out: number[] = [];
  let a = 2;
  let fa = hardyZ(a);
  for (let b = a + h; b <= T; b += h) {
    const fb = hardyZ(b);
    if (fa === 0 || fa * fb < 0) {
      let lo = a;
      let hi = b;
      let flo = fa;
      for (let i = 0; i < 40; i++) {
        const m = (lo + hi) / 2;
        const fm = hardyZ(m);
        if (flo * fm <= 0) hi = m;
        else {
          lo = m;
          flo = fm;
        }
      }
      out.push((lo + hi) / 2);
    }
    a = b;
    fa = fb;
  }
  return out;
}

/** x 이하 소수 개수 π(x) (에라토스테네스 체) — 누적 배열로 */
export function primePi(N: number): Int32Array {
  const sieve = new Uint8Array(N + 1);
  const pi = new Int32Array(N + 1);
  let c = 0;
  for (let i = 2; i <= N; i++) {
    if (!sieve[i]) {
      c++;
      for (let j = i * i; j <= N; j += i) sieve[j] = 1;
    }
    pi[i] = c;
  }
  return pi;
}

/** 로그 적분 Li(x) = ∫₂^x dt/ln t (오프셋 판, x ≥ 2) — 라마누잔 급수로 li(x) − li(2) */
export function Li(x: number): number {
  const li = (v: number) => {
    const L = Math.log(v);
    let sum = 0;
    let fact = 1;
    let inner = 0;
    for (let n = 1; n < 120; n++) {
      fact *= n;
      if ((n - 1) % 2 === 0) inner += 1 / (2 * Math.floor((n - 1) / 2) + 1);
      const term = ((n % 2 ? 1 : -1) * L ** n) / (fact * 2 ** (n - 1)) * inner;
      sum += term;
      if (Math.abs(term) < 1e-17 * Math.abs(sum)) break;
    }
    return 0.5772156649015329 + Math.log(L) + Math.sqrt(v) * sum;
  };
  return li(x) - li(2);
}

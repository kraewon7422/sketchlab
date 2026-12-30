import { fft2 } from "./fft";

/**
 * 레니아 (Lenia) — 연속 세포 자동자 (Bert Chan, "Lenia — Biology of Artificial Life", Complex Systems 28:3, 2019).
 *   A ← clip(A + Δt·G(K∗A), 0, 1)
 *   K: 반지름 R 고리 모양 커널 (다항식 핵 (4r(1−r))⁴, 합 1로 정규화)
 *   G: 성장 함수 2·(1 − (u−μ)²/(9σ²))⁴₊ − 1
 * 합성곱은 FFT로 (격자 가로·세로는 2의 거듭제곱, 둥근 세계).
 * 같은 만든이의 Lenia Lab (C:\dev\projects\lenia-lab) 계산을 TypeScript로 옮겼다.
 *
 * ORBIUM 세포 값은 Bert Chan의 Lenia 저장소(https://github.com/Chakazul/Lenia, Python/animals.json)에서 왔다 — MIT License:
 *   Copyright (c) 2018 Bert Chan
 *   Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
 *   documentation files (the "Software"), to deal in the Software without restriction, including without limitation
 *   the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to
 *   permit persons to whom the Software is furnished to do so, subject to the following conditions:
 *   The above copyright notice and this permission notice shall be included in all copies or substantial portions of
 *   the Software.
 *   THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE
 *   WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
 *   COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR
 *   OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
 */

/** Orbium unicaudatus (R 13, T 10, μ 0.15, σ 0.015) — Chan의 RLE */
export const ORBIUM_RLE =
  "7.MD6.qL$6.pKqEqFURpApBRAqQ$5.VqTrSsBrOpXpWpTpWpUpCrQ$4.CQrQsTsWsApITNPpGqGvL$3.IpIpWrOsGsBqXpJ4.LsFrL$A.DpKpSpJpDqOqUqSqE5.ExD$qL.pBpTT2.qCrGrVrWqM5.sTpP$.pGpWpD3.qUsMtItQtJ6.tL$.uFqGH3.pXtOuR2vFsK5.sM$.tUqL4.GuNwAwVxBwNpC4.qXpA$2.uH5.vBxGyEyMyHtW4.qIpL$2.wV5.tIyG3yOxQqW2.FqHpJ$2.tUS4.rM2yOyJyOyHtVpPMpFqNV$2.HsR4.pUxAyOxLxDxEuVrMqBqGqKJ$3.sLpE3.pEuNxHwRwGvUuLsHrCqTpR$3.TrMS2.pFsLvDvPvEuPtNsGrGqIP$4.pRqRpNpFpTrNtGtVtStGsMrNqNpF$5.pMqKqLqRrIsCsLsIrTrFqJpHE$6.RpSqJqPqVqWqRqKpRXE$8.OpBpIpJpFTK!";

function ch2val(c: string): number {
  if (c === "." || c === "b") return 0;
  if (c === "o") return 255;
  if (c.length === 1) return c.charCodeAt(0) - 64;
  return (c.charCodeAt(0) - 112) * 24 + (c.charCodeAt(1) - 65 + 25);
}

/** Chan의 2차원 RLE → { w, h, data(0..1) } */
export function decodeRLE(st: string): { w: number; h: number; data: Float32Array } {
  const rows: number[][] = [];
  let row: number[] = [];
  let cnt = "";
  let last = "";
  for (const ch of st.replace(/!$/, "") + "$") {
    if (ch >= "0" && ch <= "9") cnt += ch;
    else if ("pqrstuvwxy@".includes(ch)) last = ch;
    else if (ch === "$") {
      rows.push(row);
      for (let k = 1; k < (Number(cnt) || 1); k++) rows.push([]);
      row = [];
      cnt = "";
      last = "";
    } else {
      const v = ch2val(last + ch) / 255;
      for (let k = 0; k < (Number(cnt) || 1); k++) row.push(v);
      cnt = "";
      last = "";
    }
  }
  const h = rows.length;
  const w = Math.max(...rows.map((r) => r.length));
  const data = new Float32Array(w * h);
  rows.forEach((r, y) => r.forEach((v, x) => (data[y * w + x] = v)));
  return { w, h, data };
}

export const kernelCore = (r: number) => {
  const q = 4 * r * (1 - r);
  return q * q * q * q;
};

export function growth(u: number, mu: number, sigma: number): number {
  const d = u - mu;
  const q = Math.max(0, 1 - (d * d) / (9 * sigma * sigma));
  return q * q * q * q * 2 - 1;
}

export interface LeniaWorld {
  nx: number;
  ny: number;
  R: number;
  A: Float32Array;
  /** 커널의 FFT (실수부·허수부) */
  kr: Float64Array;
  ki: Float64Array;
  re: Float64Array;
  im: Float64Array;
}

/** 고리 여러 겹 커널 값 (r = 거리/R). b = 고리마다 높이 — [1]이면 고리 하나 (Chan의 kernel_shell) */
export function kernelShell(r: number, b: readonly number[] = [1]): number {
  if (r >= 1 || r <= 0) return 0;
  const B = b.length;
  const Br = B * r;
  const i = Math.min(Math.floor(Br), B - 1);
  return b[i]! * kernelCore(Br % 1);
}

export function makeWorld(nx: number, ny: number, R = 13, b: readonly number[] = [1]): LeniaWorld {
  const pow2 = (n: number) => n > 0 && (n & (n - 1)) === 0;
  if (!pow2(nx) || !pow2(ny)) throw new Error(`Lenia world must be a power of two (got ${nx}×${ny})`);
  const kr = new Float64Array(nx * ny);
  const ki = new Float64Array(nx * ny);
  let sum = 0;
  for (let dy = -R; dy <= R; dy++)
    for (let dx = -R; dx <= R; dx++) {
      const w = kernelShell(Math.hypot(dx, dy) / R, b);
      if (w <= 0) continue;
      kr[((dy + ny) % ny) * nx + ((dx + nx) % nx)] = w;
      sum += w;
    }
  for (let i = 0; i < kr.length; i++) kr[i] = kr[i]! / sum;
  fft2(kr, ki, nx, ny, false);
  return { nx, ny, R, A: new Float32Array(nx * ny), kr, ki, re: new Float64Array(nx * ny), im: new Float64Array(nx * ny) };
}

/** 한 걸음 (dt = 1/T) */
export function stepLenia(w: LeniaWorld, mu: number, sigma: number, dt = 0.1): void {
  const { re, im, A, kr, ki, nx, ny } = w;
  for (let i = 0; i < A.length; i++) {
    re[i] = A[i]!;
    im[i] = 0;
  }
  fft2(re, im, nx, ny, false);
  for (let i = 0; i < re.length; i++) {
    const a = re[i]!;
    const b = im[i]!;
    re[i] = a * kr[i]! - b * ki[i]!;
    im[i] = a * ki[i]! + b * kr[i]!;
  }
  fft2(re, im, nx, ny, true);
  for (let i = 0; i < A.length; i++) {
    const v = A[i]! + dt * growth(re[i]!, mu, sigma);
    A[i] = v < 0 ? 0 : v > 1 ? 1 : v;
  }
}

/** 생물 놓기 (x, y = 왼쪽 위 칸, 둥근 세계로 감는다) */
export function stamp(w: LeniaWorld, pat: { w: number; h: number; data: Float32Array }, x0: number, y0: number, rot = 0): void {
  for (let y = 0; y < pat.h; y++)
    for (let x = 0; x < pat.w; x++) {
      const v = pat.data[y * pat.w + x]!;
      // 90° 단위 회전 (돌릴 때마다 가로·세로가 바뀐다)
      let px = x;
      let py = y;
      let ph = pat.h;
      let pw = pat.w;
      for (let r = 0; r < rot % 4; r++) {
        [px, py] = [ph - 1 - py, px];
        [pw, ph] = [ph, pw];
      }
      const gx = (((x0 + px) % w.nx) + w.nx) % w.nx;
      const gy = (((y0 + py) % w.ny) + w.ny) % w.ny;
      w.A[gy * w.nx + gx] = Math.max(w.A[gy * w.nx + gx]!, v);
    }
}

export function mass(w: LeniaWorld): number {
  let m = 0;
  for (const v of w.A) m += v;
  return m;
}

/** 무작위 덩어리 몇 개 */
export function soup(w: LeniaWorld, rnd: () => number, blobs = 6): void {
  w.A.fill(0);
  const s = w.R * 2;
  for (let b = 0; b < blobs; b++) {
    const cx = Math.floor(rnd() * w.nx);
    const cy = Math.floor(rnd() * w.ny);
    for (let y = 0; y < s; y++)
      for (let x = 0; x < s; x++) {
        const gx = (cx + x) % w.nx;
        const gy = (cy + y) % w.ny;
        w.A[gy * w.nx + gx] = rnd() * (rnd() < 0.6 ? 1 : 0);
      }
  }
}

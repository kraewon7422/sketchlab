/** 2의 거듭제곱 크기의 복소 FFT (제자리, 반복형 기수 2) — 레니아 합성곱용 */
export function fft1(re: Float64Array, im: Float64Array, inv: boolean): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      let t = re[i]!;
      re[i] = re[j]!;
      re[j] = t;
      t = im[i]!;
      im[i] = im[j]!;
      im[j] = t;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = ((inv ? 2 : -2) * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k;
        const b = a + len / 2;
        const xr = re[b]! * cr - im[b]! * ci;
        const xi = re[b]! * ci + im[b]! * cr;
        re[b] = re[a]! - xr;
        im[b] = im[a]! - xi;
        re[a] = re[a]! + xr;
        im[a] = im[a]! + xi;
        const nr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = nr;
      }
    }
  }
  if (inv) {
    for (let i = 0; i < n; i++) {
      re[i] = re[i]! / n;
      im[i] = im[i]! / n;
    }
  }
}

/** 2차원 FFT (가로 nx × 세로 ny, 행 우선) */
export function fft2(re: Float64Array, im: Float64Array, nx: number, ny: number, inv: boolean): void {
  const rr = new Float64Array(nx);
  const ri = new Float64Array(nx);
  for (let y = 0; y < ny; y++) {
    const o = y * nx;
    for (let x = 0; x < nx; x++) {
      rr[x] = re[o + x]!;
      ri[x] = im[o + x]!;
    }
    fft1(rr, ri, inv);
    for (let x = 0; x < nx; x++) {
      re[o + x] = rr[x]!;
      im[o + x] = ri[x]!;
    }
  }
  const cr = new Float64Array(ny);
  const ci = new Float64Array(ny);
  for (let x = 0; x < nx; x++) {
    for (let y = 0; y < ny; y++) {
      cr[y] = re[y * nx + x]!;
      ci[y] = im[y * nx + x]!;
    }
    fft1(cr, ci, inv);
    for (let y = 0; y < ny; y++) {
      re[y * nx + x] = cr[y]!;
      im[y * nx + x] = ci[y]!;
    }
  }
}

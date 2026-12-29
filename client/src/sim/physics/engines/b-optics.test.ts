import { describe, expect, it } from "vitest";
import { brewster, buildScene, cauchy, criticalAngle, imageDistance, imageOf, makeEl, malusChain, refractDir, thinFilmR, Tracer } from "./b-optics";

const DEG = Math.PI / 180;

describe("광학 엔진", () => {
  it("스넬의 법칙: 공기 → 유리(1.5), 30° → 19.47°", () => {
    const th = 30 * DEG;
    // 법선 (0,−1)을 향해 아래로 들어가는 빛 (법선은 들어오는 쪽을 향한다)
    const d = refractDir(Math.sin(th), Math.cos(th), 0, -1, 1, 1.5);
    expect(d).not.toBeNull();
    const [dx, dy] = d!;
    expect(Math.hypot(dx, dy)).toBeCloseTo(1, 9);
    expect(Math.asin(dx) / DEG).toBeCloseTo(Math.asin(Math.sin(th) / 1.5) / DEG, 9);
    expect(Math.asin(dx) / DEG).toBeCloseTo(19.47, 2);
    expect(dy).toBeGreaterThan(0);
    // n₁ sin θ₁ = n₂ sin θ₂
    expect(1 * Math.sin(th)).toBeCloseTo(1.5 * dx, 12);
  });

  it("임계각: 유리 1.5 → 공기 41.8°, 넘으면 전반사", () => {
    expect(criticalAngle(1.5, 1) / DEG).toBeCloseTo(41.81, 2);
    expect(criticalAngle(1, 1.5)).toBeNaN();
    const a = 45 * DEG;
    expect(refractDir(Math.sin(a), Math.cos(a), 0, -1, 1.5, 1)).toBeNull();
    const b = 40 * DEG;
    expect(refractDir(Math.sin(b), Math.cos(b), 0, -1, 1.5, 1)).not.toBeNull();
  });

  it("얇은 렌즈 공식 1/f = 1/a + 1/b", () => {
    expect(imageDistance(10, 30)).toBeCloseTo(15, 12);
    expect(imageDistance(10, 20)).toBeCloseTo(20, 12); // 2f → 2f
    expect(imageDistance(10, 5)).toBeCloseTo(-10, 12); // 초점 안쪽: 허상
    expect(imageDistance(-10, 30)).toBeCloseTo(-7.5, 12); // 오목 렌즈
  });

  it("렌즈를 지난 평행 광선은 초점에서 만난다 (광선 추적)", () => {
    const els = [makeEl("lens", 1, 300, 200, { f: 100, h: 200 }), makeEl("source", 2, 100, 200, { src: "beam", count: 5, spread: 120, nm: 550 })];
    const tr = new Tracer();
    tr.trace(buildScene(els), els, -1, false);
    let n = 0;
    for (let i = 0; i < tr.count; i++) {
      const o = i * 6;
      const x1 = tr.seg[o]!;
      const y1 = tr.seg[o + 1]!;
      const x2 = tr.seg[o + 2]!;
      const y2 = tr.seg[o + 3]!;
      if (Math.abs(x1 - 300) > 0.01 || Math.abs(y1 - 200) < 1) continue;
      // 렌즈 뒤 선분이 y = 200 을 지나는 x
      const t = (200 - y1) / (y2 - y1);
      expect(x1 + t * (x2 - x1)).toBeCloseTo(400, 3);
      n++;
    }
    expect(n).toBe(4);
  });

  it("물체가 2f에 있으면 같은 크기의 거꾸로 된 실상", () => {
    const lens = makeEl("lens", 1, 400, 200, { f: 100 });
    const obj = makeEl("source", 2, 200, 200, { src: "object", h: 50 });
    const im = imageOf(obj, lens)!;
    expect(im.b).toBeCloseTo(200, 9);
    expect(im.m).toBeCloseTo(-1, 9);
    expect(im.real).toBe(true);
    expect(im.tx).toBeCloseTo(600, 9);
    expect(im.ty).toBeCloseTo(250, 9);
  });

  it("오목 거울: 곡률 중심(2f)의 물체는 제자리에 거꾸로", () => {
    const m = makeEl("mirror", 1, 400, 200, { ang: Math.PI, R: 200, h: 160 });
    const obj = makeEl("source", 2, 200, 200, { src: "object", h: 40 });
    const im = imageOf(obj, m)!;
    expect(im.b).toBeCloseTo(200, 9);
    expect(im.m).toBeCloseTo(-1, 9);
  });

  it("코시 분산: 파란빛의 굴절률이 빨간빛보다 크다", () => {
    for (const g of ["silica", "bk7", "flint", "water", "diamond"] as const) expect(cauchy(g, 450)).toBeGreaterThan(cauchy(g, 650));
    expect(cauchy("bk7", 589)).toBeCloseTo(1.517, 2);
    expect(cauchy("flint", 589)).toBeCloseTo(1.767, 2);
  });

  it("프리즘이 백색광을 나누고 보라가 빨강보다 더 꺾인다", () => {
    const prism = makeEl("prism", 1, 300, 200, { apex: 60, w: 160, glass: "flint" });
    const src = makeEl("source", 2, 80, 300, { src: "ray", nm: 0, ang: -30 * DEG });
    const els = [prism, src];
    const tr = new Tracer();
    tr.trace(buildScene(els), els, 0, false);
    const last = new Map<number, number>();
    for (let i = 0; i < tr.count; i++) {
      const nm = tr.seg[i * 6 + 5]!;
      if (nm > 0) last.set(nm, i);
    }
    const dir = (nm: number) => {
      const o = last.get(nm)! * 6;
      return Math.atan2(tr.seg[o + 3]! - tr.seg[o + 1]!, tr.seg[o + 2]! - tr.seg[o]!);
    };
    const red = dir(665);
    const violet = dir(405);
    // 처음 방향 −30°에서 얼마나 꺾였나 (프리즘은 아래로 = +각도로 꺾는다)
    const dev = (a: number) => a - -30 * DEG;
    expect(dev(violet)).toBeGreaterThan(dev(red));
    expect((dev(violet) - dev(red)) / DEG).toBeGreaterThan(1);
    expect(tr.snell.ok).toBe(true);
    expect(tr.snell.n1 * Math.sin(tr.snell.th1)).toBeCloseTo(tr.snell.n2 * Math.sin(tr.snell.th2), 9);
  });

  it("반원 유리 속 광선은 임계각을 넘으면 전반사", () => {
    const semi = makeEl("block", 1, 300, 200, { shape: 1, w: 200 });
    const th = 50 * DEG;
    // 둥근 면 쪽에서 평면 가운데(원점)를 겨눈다 → 둥근 면은 수직으로 통과
    const src = makeEl("source", 2, 300 - 160 * Math.cos(th), 200 - 160 * Math.sin(th), { src: "ray", nm: 650, ang: th });
    const els = [semi, src];
    const tr = new Tracer();
    tr.trace(buildScene(els), els, 0, false);
    expect(tr.snell.ok).toBe(true);
    expect(tr.snell.tir).toBe(true);
    expect(tr.snell.th1 / DEG).toBeCloseTo(50, 0); // 둥근 면은 64각형이라 조금 어긋난다
  });
});

describe("얇은 막 · 편광", () => {
  it("λ/4 반사 방지막: nf = √ns, t = λ/(4nf) 이면 반사 0", () => {
    const ns = 1.52;
    const nf = Math.sqrt(ns);
    expect(thinFilmR(550, 550 / (4 * nf), nf, ns)).toBeLessThan(1e-12);
    // 막이 없으면 맨 유리 반사 ((n−1)/(n+1))²
    expect(thinFilmR(550, 0, nf, ns)).toBeCloseTo(((ns - 1) / (ns + 1)) ** 2, 10);
  });
  it("아주 얇은 비누막은 검게 보인다 (반 파장 뒤집힘 → 상쇄)", () => {
    expect(thinFilmR(550, 1, 1.33, 1)).toBeLessThan(1e-3);
    // λ/4 두께 비누막은 반사가 가장 밝다: 2nt = λ/2
    const t = 550 / (4 * 1.33);
    expect(thinFilmR(550, t, 1.33, 1)).toBeGreaterThan(thinFilmR(550, t * 1.5, 1.33, 1));
  });
  it("말뤼스: I = I₀/2 · cos²θ, 가운데 45° 판을 넣으면 1/8", () => {
    expect(malusChain([0, 90])).toBeCloseTo(0, 12);
    expect(malusChain([0, 60])).toBeCloseTo(0.5 * 0.25, 12);
    expect(malusChain([0, 45, 90])).toBeCloseTo(0.125, 12);
    expect((brewster(1, 1.5) * 180) / Math.PI).toBeCloseTo(56.31, 2);
  });
});

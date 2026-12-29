import { describe, expect, it } from "vitest";
import { parseSim } from "../apps";
import { absMag, luminosity, makeCluster, moonPhase, orbitPos, PLANETS, starRadius, wienNm } from "./bodies";
import { blackbodyRGB } from "./gl";

describe("천문학 과학", () => {
  it("흑체 색: 온도가 오를수록 파랑/빨강 비가 커진다 (단조 증가)", () => {
    let prev = 0;
    for (let T = 2500; T <= 40000; T += 500) {
      const [r, , b] = blackbodyRGB(T);
      const k = b / Math.max(r, 1e-6);
      expect(k, `T=${T}`).toBeGreaterThanOrEqual(prev - 1e-9);
      prev = k;
    }
    const [r3, , b3] = blackbodyRGB(3000);
    expect(r3).toBeGreaterThan(b3); // 붉은 별
    const [r2, , b2] = blackbodyRGB(25000);
    expect(b2).toBeGreaterThan(r2); // 푸른 별
  });
  it("케플러 제3법칙: 실제 행성 T²/a³ ≈ 1 (년, AU)", () => {
    for (const p of PLANETS) expect((p.T * p.T) / (p.a * p.a * p.a), p.en).toBeCloseTo(1, 1);
  });
  it("케플러 제2법칙: 근일점에서 더 빠르다", () => {
    const e = 0.2;
    const step = 1e-3;
    const near = Math.hypot(...orbitPos(1, e, 0, 1, step).map((v, i) => v - orbitPos(1, e, 0, 1, 0)[i]!) as [number, number]);
    const far = Math.hypot(...orbitPos(1, e, 0, 1, 0.5 + step).map((v, i) => v - orbitPos(1, e, 0, 1, 0.5)[i]!) as [number, number]);
    expect(near / far).toBeCloseTo((1 + e) / (1 - e), 1);
  });
  it("태양: 빈 피크 ≈ 502 nm, 절대 등급 4.83, 주계열 반지름 1", () => {
    expect(wienNm(5772)).toBeCloseTo(502, 0);
    expect(starRadius(5772, "ms")).toBeCloseTo(1, 2);
    expect(luminosity(1, 5772)).toBeCloseTo(1, 6);
    expect(absMag(1)).toBeCloseTo(4.83, 2);
  });
  it("주계열: 뜨거울수록 크고 밝다", () => {
    let pr = 0;
    for (const T of [3000, 4000, 5000, 6000, 8000, 12000, 20000, 35000]) {
      const r = starRadius(T, "ms");
      expect(r).toBeGreaterThan(pr);
      pr = r;
    }
    expect(starRadius(3600, "super")).toBeGreaterThan(300); // 베텔게우스급
    expect(starRadius(10000, "wd")).toBeLessThan(0.02);
  });
  it("구상 성단은 전향점 위 주계열 별이 없고, 산개 성단엔 뜨거운 별이 있다", () => {
    const g = makeCluster("globular").hr;
    const o = makeCluster("open").hr;
    expect(Math.max(...o.map(([T]) => T))).toBeGreaterThan(10000);
    // 구상 성단의 밝은(>10 L☉) 별은 모두 거성 가지 또는 수평 가지
    for (const [T, L] of g) if (L > 10) expect(T < 5200 || (L >= 40 && L <= 60)).toBe(true);
  });
  it("달의 위상 이름", () => {
    expect(moonPhase(0).en).toBe("New moon");
    expect(moonPhase(7.4).en).toBe("First quarter");
    expect(moonPhase(14.8).en).toBe("Full moon");
    expect(moonPhase(22.1).en).toBe("Last quarter");
  });
});

describe("천문·지구 별칭", () => {
  const m = (s: string) => parseSim(s);
  const is = (s: string, app: string, preset: string) => {
    const r = m(s);
    expect(r?.app, s).toBe(app);
    expect(r?.preset, s).toBe(preset);
  };
  it("천문학", () => {
    is("태양", "astro", "sun");
    is("the sun", "astro", "sun");
    is("행성 지구", "astro", "earth");
    is("달", "astro", "moon");
    is("화성", "astro", "mars");
    is("목성", "astro", "jupiter");
    is("토성", "astro", "saturn");
    is("천문학", "astro", "solar");
    is("태양계", "astro", "solar");
    is("케플러 법칙", "astro", "solar");
    is("별", "astro", "star");
    is("HR도", "astro", "hr");
    is("헤르츠스프룽-러셀", "astro", "hr");
    is("프록시마 센타우리", "astro", "proxima");
    is("Proxima Centauri", "astro", "proxima");
    is("성단", "astro", "pleiades");
    is("플레이아데스", "astro", "pleiades");
    is("구상 성단", "astro", "globular");
    is("성운", "astro", "orion");
    is("오리온 성운", "astro", "orion");
    is("고리 성운", "astro", "ring");
    is("게 성운", "astro", "crab");
    is("은하", "astro", "galaxy");
    is("milky way", "astro", "galaxy");
  });
  it("3D 지구", () => {
    is("지구", "earth", "earth");
    is("3D 지구", "earth", "earth");
    is("지구본", "earth", "earth");
    is("대기 순환", "earth", "atm");
    is("대기 대순환", "earth", "atm");
    is("해류", "earth", "ocean");
    is("해양 순환", "earth", "ocean");
    is("심층 순환", "earth", "thermohaline");
    is("엘니뇨", "earth", "enso");
    is("라니냐", "earth", "enso");
    is("El Niño", "earth", "enso");
    is("계절", "earth", "seasons");
    is("온실 효과", "earth", "climate");
    is("조석", "earth", "tides");
  });
});

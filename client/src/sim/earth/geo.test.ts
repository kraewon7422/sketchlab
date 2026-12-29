import { describe, expect, it } from "vitest";
import { cellCount, CONVEYOR, CURRENTS, dailyInsolation, dayLength, declination, declinationApprox, EARTH, elevAt, energyBalance, isLand, loadElevation, noonAltitude, pathLength, perihelionDay, pointAt, sst, sunPosition, surfaceWind, trueFromMean, meanFromTrue } from "./geo";

describe("육지 마스크 (Natural Earth 110m)", () => {
  it("알려진 곳이 맞다", () => {
    expect(isLand(37.57, 126.98)).toBe(true); // 서울
    expect(isLand(0, -160)).toBe(false); // 태평양 한가운데
    expect(isLand(23, 10)).toBe(true); // 사하라
    expect(isLand(-80, 0)).toBe(true); // 남극
    expect(isLand(30, -40)).toBe(false); // 대서양
    expect(isLand(-25, 135)).toBe(true); // 오스트레일리아
    expect(isLand(-10, 80)).toBe(false); // 인도양
  });
});

describe("높이 (ETOPO1)", () => {
  it("히말라야는 갠지스 평원보다 훨씬 높고, 마리아나 해구는 깊다", async () => {
    const g = await loadElevation();
    const tibet = Math.max(elevAt(g, 28, 87), elevAt(g, 32, 88), elevAt(g, 28.5, 86.5));
    expect(tibet).toBeGreaterThan(4500);
    expect(elevAt(g, 26, 84)).toBeLessThan(300);
    expect(elevAt(g, 11.5, 142.5)).toBeLessThan(-6500);
    expect(elevAt(g, 37.5, 127)).toBeGreaterThan(0);
    expect(elevAt(g, 0, -160)).toBeLessThan(-3000);
    expect(elevAt(g, -15, -70)).toBeGreaterThan(3000); // 안데스 알티플라노
  });
});

describe("공전 궤도와 태양", () => {
  it("케플러 방정식: 평균 ↔ 진근점 이각이 서로 되돌아간다", () => {
    for (const e of [0, 0.0167, 0.3, 0.6])
      for (const M of [0.1, 1, 2.5, 4, 6]) {
        const back = meanFromTrue(trueFromMean(M, e), e);
        expect(Math.cos(back)).toBeCloseTo(Math.cos(M), 8);
        expect(Math.sin(back)).toBeCloseTo(Math.sin(M), 8);
      }
  });
  it("근일점은 1월 3일 무렵, 거리 0.983 AU", () => {
    const d = perihelionDay(EARTH);
    expect(d).toBeGreaterThan(0.5);
    expect(d).toBeLessThan(5);
    expect(sunPosition(d, EARTH).r).toBeCloseTo(0.9833, 3);
    expect(sunPosition(d + 182.6, EARTH).r).toBeCloseTo(1.0167, 3);
  });
  it("태양 적위 = −23.44° cos(360°(N+10)/365) ± 1°", () => {
    for (let N = 0; N < 365; N += 5) {
      const lam = sunPosition(N, EARTH).lam;
      expect(Math.abs(declination(lam, EARTH.tilt) - declinationApprox(N))).toBeLessThan(1);
    }
  });
  it("하지·동지 서울(37.5°N) 낮 길이 ≈ 14.6 h / 9.4 h (굴절 무시; 실제 14h47m / 9h34m)", () => {
    expect(dayLength(37.5, 23.44)).toBeCloseTo(14.59, 1);
    expect(dayLength(37.5, -23.44)).toBeCloseTo(9.41, 1);
    expect(Math.abs(dayLength(37.5, 23.44) - 14.5)).toBeLessThan(0.5);
    expect(Math.abs(dayLength(37.5, -23.44) - 9.8)).toBeLessThan(0.5);
    expect(dayLength(0, 10)).toBeCloseTo(12, 0);
    expect(dayLength(80, 20)).toBe(24); // 백야
    expect(dayLength(80, -20)).toBe(0); // 극야
  });
  it("남중 고도 = 90° − φ + δ", () => {
    for (const [p, d] of [[37.5, 23.44], [37.5, -23.44], [37.5, 0], [10, 5]] as const) expect(noonAltitude(p, d)).toBeCloseTo(90 - p + d, 9);
    expect(noonAltitude(37.5, 23.44)).toBeCloseTo(75.94, 2);
  });
  it("하루 평균 일사량: 춘분 적도 ≈ S/π, 하지 북극이 적도보다 많다", () => {
    expect(dailyInsolation(0, 0)).toBeCloseTo(1361 / Math.PI, 3);
    expect(dailyInsolation(90, 23.44)).toBeGreaterThan(dailyInsolation(0, 23.44));
    expect(dailyInsolation(-90, 23.44)).toBe(0);
  });
  it("복사 평형: α=0.3 온실 없으면 ≈ 255 K, ε=0.78이면 ≈ 288 K", () => {
    const a = energyBalance(1361, 0.3, 0);
    expect(a.Te).toBeCloseTo(254.6, 0);
    expect(a.Ts).toBeCloseTo(a.Te, 6);
    expect(energyBalance(1361, 0.3, 0.78).Ts).toBeGreaterThan(286);
    expect(energyBalance(1361, 0.3, 0.78).Ts).toBeLessThan(290);
  });
});

describe("대기 대순환", () => {
  it("지구는 반구당 3세포, 느린 자전은 1세포, 빠르면 더 많다", () => {
    expect(cellCount(24)).toBe(3);
    expect(cellCount(240)).toBe(1);
    expect(cellCount(6)).toBeGreaterThan(3);
  });
  it("무역풍·편서풍·극동풍 방향", () => {
    const w = (lat: number) => surfaceWind(lat, 0, 24);
    expect(w(15).u).toBeLessThan(0); // 북동 무역풍
    expect(w(15).v).toBeLessThan(0);
    expect(w(-15).u).toBeLessThan(0); // 남동 무역풍
    expect(w(-15).v).toBeGreaterThan(0);
    expect(w(45).u).toBeGreaterThan(0); // 편서풍
    expect(w(-45).u).toBeGreaterThan(0);
    expect(w(75).u).toBeLessThan(0); // 극동풍
    expect(Math.abs(w(30).u) + Math.abs(w(30).v)).toBeLessThan(0.5); // 아열대 무풍대
  });
});

describe("해류 경로는 바다 위", () => {
  const all = [...CURRENTS.map((c) => ({ name: c.ko, pts: c.pts })), { name: "컨베이어 표층", pts: CONVEYOR.surface }, { name: "컨베이어 심층", pts: CONVEYOR.deep }];
  for (const c of all)
    it(c.name, () => {
      const acc = pathLength(c.pts);
      const L = acc[acc.length - 1]!;
      const bad: string[] = [];
      let n = 0;
      for (let s = 0; s <= L; s += 0.5) {
        const [lon, lat] = pointAt(c.pts, acc, s);
        n++;
        if (isLand(lat, lon)) bad.push(`${lon.toFixed(1)},${lat.toFixed(1)}`);
      }
      expect(bad.length / n, bad.slice(0, 8).join(" ")).toBeLessThan(0.04);
    });
});

describe("엘니뇨·라니냐 해수면 온도", () => {
  it("평년엔 서태평양이 동태평양보다 따뜻하고, 엘니뇨는 동쪽이 따뜻해지고 라니냐는 차가워진다", () => {
    expect(sst(0, 150, 0)).toBeGreaterThan(sst(0, -100, 0) + 3);
    expect(sst(0, -110, 1)).toBeGreaterThan(sst(0, -110, 0) + 1.5);
    expect(sst(0, -110, -1)).toBeLessThan(sst(0, -110, 0) - 1);
  });
});

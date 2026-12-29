import { blackbodyRGB, type Vec3 } from "./gl";

/**
 * 천문학 상자의 자료 — 천체 사실(출처는 줄마다), 별의 물리(흑체 색·슈테판–볼츠만), 행성 궤도(케플러), 성단·은하 점 만들기.
 * 출처: NASA Planetary Fact Sheets (nssdc.gsfc.nasa.gov/planetary/factsheet), NASA Sun Fact Sheet,
 *       ESO/Anglada-Escudé et al. 2016 (프록시마 b), Gaia DR3 거리, Harris 1996 (2010판) 구상 성단 목록.
 */

export type Subject = "sun" | "earth" | "moon" | "mars" | "jupiter" | "saturn" | "star" | "hr" | "proxima" | "pleiades" | "globular" | "orion" | "ring" | "crab" | "solar" | "galaxy";

export const SUBJECTS: Subject[] = ["sun", "earth", "moon", "mars", "jupiter", "saturn", "star", "hr", "proxima", "pleiades", "globular", "orion", "ring", "crab", "solar", "galaxy"];

/** 화면 방식: 구(셰이더로 그린 천체) · 점(성단·은하·태양계) · 부피(성운) */
export const KIND: Record<Subject, "body" | "points" | "volume"> = {
  sun: "body", earth: "body", moon: "body", mars: "body", jupiter: "body", saturn: "body", star: "body", hr: "body", proxima: "body",
  pleiades: "points", globular: "points", solar: "points", galaxy: "points",
  orion: "volume", ring: "volume", crab: "volume",
};

export interface Fact {
  ko: string;
  en: string;
  v: string;
  vEn?: string;
}
const f = (ko: string, en: string, v: string, vEn?: string): Fact => ({ ko, en, v, ...(vEn ? { vEn } : {}) });

/** 읽기 표 — 실제 값 */
export const FACTS: Record<Subject, Fact[]> = {
  // NASA Sun Fact Sheet
  sun: [f("반지름", "Radius", "695,700 km (지구의 109배)", "695,700 km (109 Earths)"), f("질량", "Mass", "1.989×10³⁰ kg"), f("표면 온도", "Surface temp.", "5,772 K"), f("핵 온도", "Core temp.", "1,570만 K", "15.7 million K"), f("자전 (적도)", "Rotation (equator)", "25.4일", "25.4 days"), f("나이", "Age", "46억 년", "4.6 billion yr")],
  // NASA Earth Fact Sheet
  earth: [f("반지름", "Radius", "6,371 km"), f("질량", "Mass", "5.972×10²⁴ kg"), f("태양까지", "From the Sun", "1.000 AU (1억 4960만 km)", "1.000 AU (149.6 million km)"), f("공전 주기", "Year", "365.256일", "365.256 days"), f("자전 주기", "Day (sidereal)", "23시간 56분", "23 h 56 min"), f("자전축", "Axial tilt", "23.44°"), f("평균 기온", "Mean temp.", "15 °C")],
  // NASA Moon Fact Sheet
  moon: [f("반지름", "Radius", "1,737 km (지구의 0.27배)", "1,737 km (0.27 Earth)"), f("질량", "Mass", "7.35×10²² kg"), f("지구까지", "From Earth", "384,400 km"), f("공전 (항성월)", "Orbit (sidereal)", "27.32일", "27.32 days"), f("삭망월", "Synodic month", "29.53일", "29.53 days")],
  // NASA Mars Fact Sheet; Olympus Mons 21.9 km (MOLA)
  mars: [f("반지름", "Radius", "3,390 km (지구의 0.53배)", "3,390 km (0.53 Earth)"), f("질량", "Mass", "6.42×10²³ kg"), f("태양까지", "From the Sun", "1.524 AU"), f("공전 주기", "Year", "687일", "687 days"), f("하루", "Day", "24시간 37분", "24 h 37 min"), f("평균 기온", "Mean temp.", "−65 °C"), f("올림푸스 산", "Olympus Mons", "높이 21.9 km", "21.9 km high"), f("마리너스 협곡", "Valles Marineris", "길이 4,000 km · 깊이 7 km", "4,000 km long · 7 km deep")],
  // NASA Jupiter Fact Sheet
  jupiter: [f("반지름", "Radius", "69,911 km (지구의 11배)", "69,911 km (11 Earths)"), f("질량", "Mass", "1.898×10²⁷ kg (지구의 318배)", "1.898×10²⁷ kg (318 Earths)"), f("태양까지", "From the Sun", "5.20 AU"), f("공전 주기", "Year", "11.86년", "11.86 yr"), f("하루", "Day", "9시간 56분", "9 h 56 min"), f("대적점", "Great Red Spot", "지구보다 큰 폭풍", "a storm wider than Earth")],
  // NASA Saturn Fact Sheet
  saturn: [f("반지름", "Radius", "58,232 km (지구의 9.1배)", "58,232 km (9.1 Earths)"), f("밀도", "Density", "0.69 g/cm³ (물보다 작음)", "0.69 g/cm³ (less than water)"), f("태양까지", "From the Sun", "9.54 AU"), f("공전 주기", "Year", "29.4년", "29.4 yr"), f("하루", "Day", "10시간 39분", "10 h 39 min"), f("고리 지름", "Ring span", "약 27만 km · 두께 수십 m", "≈ 270,000 km · tens of m thick")],
  star: [],
  hr: [],
  // Proxima: Gaia DR3 거리 1.3020 pc, M5.5Ve, Teff ≈ 2,990 K, R ≈ 0.154 R☉, M ≈ 0.122 M☉; Proxima b: a = 0.0485 AU, P = 11.19 d (Faria et al. 2022)
  proxima: [f("거리", "Distance", "4.24광년 (태양 다음으로 가장 가까운 별)", "4.24 light-years (nearest star after the Sun)"), f("분광형", "Spectral type", "M5.5Ve (적색 왜성, 섬광성)", "M5.5Ve (red dwarf, flare star)"), f("표면 온도", "Surface temp.", "약 3,000 K", "≈ 3,000 K"), f("반지름", "Radius", "태양의 0.15배", "0.15 Sun"), f("질량", "Mass", "태양의 0.12배", "0.12 Sun"), f("밝기", "Luminosity", "태양의 0.0016배", "0.0016 Sun"), f("프록시마 b", "Proxima b", "지구 질량 ≥ 1.07배 · 0.0485 AU · 11.2일", "≥ 1.07 Earth masses · 0.0485 AU · 11.2 days")],
  // Pleiades: 거리 444 ly (136 pc, Gaia), 나이 약 1억 년
  pleiades: [f("거리", "Distance", "약 444광년", "≈ 444 light-years"), f("나이", "Age", "약 1억 년 (젊음)", "≈ 100 million yr (young)"), f("별 수", "Members", "약 1,000개", "≈ 1,000"), f("밝은 별", "Brightest", "푸른 B형 별 (알키오네 등)", "blue B stars (Alcyone …)")],
  // M13: Harris 1996 (2010) — 22,200 ly, 지름 약 145 ly, 나이 약 120억 년
  globular: [f("거리", "Distance", "약 22,200광년", "≈ 22,200 light-years"), f("지름", "Diameter", "약 145광년", "≈ 145 light-years"), f("별 수", "Members", "수십만 개", "several hundred thousand"), f("나이", "Age", "약 120억 년 (늙음)", "≈ 12 billion yr (old)")],
  // M42: 1,344 ly (Hipparcos/VLBA 412 pc), 지름 약 24 ly
  orion: [f("거리", "Distance", "약 1,344광년", "≈ 1,344 light-years"), f("지름", "Diameter", "약 24광년", "≈ 24 light-years"), f("종류", "Type", "발광 성운 · 별이 태어나는 곳", "emission nebula · star nursery"), f("빛", "Light", "Hα 656 nm (빨강) · [O III] 501 nm (청록)", "Hα 656 nm (red) · [O III] 501 nm (teal)")],
  // M57: 약 2,300 ly (Gaia), 지름 약 1 ly
  ring: [f("거리", "Distance", "약 2,300광년", "≈ 2,300 light-years"), f("지름", "Diameter", "약 1광년", "≈ 1 light-year"), f("종류", "Type", "행성상 성운 (태양 같은 별의 끝)", "planetary nebula (a Sun-like star's end)"), f("가운데", "Centre", "백색 왜성", "white dwarf")],
  // M1: 약 6,500 ly, SN 1054, 펄서 주기 33.7 ms
  crab: [f("거리", "Distance", "약 6,500광년", "≈ 6,500 light-years"), f("폭발", "Explosion", "1054년 초신성 (기록에 남음)", "supernova of 1054 (recorded)"), f("지름", "Diameter", "약 11광년", "≈ 11 light-years"), f("가운데", "Centre", "펄서 (1초에 30번 회전)", "pulsar (30 turns per second)")],
  solar: [],
  // 우리은하: 지름 약 10만 ly, 별 1000억~4000억 개, 태양은 중심에서 약 26,000 ly, 공전 약 2억 3천만 년
  galaxy: [f("우리은하 지름", "Milky Way diameter", "약 10만 광년", "≈ 100,000 light-years"), f("별 수", "Stars", "1천억~4천억 개", "100–400 billion"), f("태양의 위치", "Sun's place", "중심에서 약 26,000광년", "≈ 26,000 ly from the centre"), f("태양의 공전", "Sun's orbit", "약 2억 3천만 년에 한 바퀴", "one lap per ≈ 230 million yr")],
};

// ─────────────────────────────────────────── 별의 물리

export const T_SUN = 5772;

/** 주계열 표 (분광형, 온도 K, 반지름 R☉) — 교과서 값 (Pecaut & Mamajek 2013 표를 반올림) */
export const MAIN_SEQ: Array<[string, number, number]> = [
  ["O5", 41400, 12],
  ["B0", 31400, 7.2],
  ["B5", 15700, 3.9],
  ["A0", 9700, 2.2],
  ["A5", 8100, 1.7],
  ["F0", 7200, 1.5],
  ["F5", 6550, 1.3],
  ["G2", 5772, 1.0],
  ["G5", 5660, 0.93],
  ["K0", 5270, 0.85],
  ["K5", 4440, 0.69],
  ["M0", 3850, 0.59],
  ["M3", 3410, 0.39],
  ["M5", 3060, 0.2],
  ["M8", 2650, 0.11],
];

export type LumClass = "ms" | "giant" | "super" | "wd";

/** 온도·광도 계급 → 반지름 (R☉) */
export function starRadius(T: number, cls: LumClass): number {
  if (cls === "wd") return 0.012;
  if (cls === "giant") return T > 7000 ? 6 : 10 + (5200 - Math.min(5200, T)) / 60;
  if (cls === "super") return T > 10000 ? 60 : 300 + (5000 - Math.min(5000, T)) / 4;
  // 주계열: log T에 대해 표를 선형 보간
  const lt = Math.log10(T);
  for (let i = 0; i < MAIN_SEQ.length - 1; i++) {
    const [, t1, r1] = MAIN_SEQ[i]!;
    const [, t2, r2] = MAIN_SEQ[i + 1]!;
    if (T <= t1 && T >= t2) {
      const k = (lt - Math.log10(t1)) / (Math.log10(t2) - Math.log10(t1));
      return Math.pow(10, Math.log10(r1) + k * (Math.log10(r2) - Math.log10(r1)));
    }
  }
  return T > MAIN_SEQ[0]![1] ? MAIN_SEQ[0]![2] : MAIN_SEQ[MAIN_SEQ.length - 1]![2];
}

/** 광도 L/L☉ = R² (T/T☉)⁴ (슈테판–볼츠만) */
export const luminosity = (R: number, T: number): number => R * R * Math.pow(T / T_SUN, 4);
/** 빈의 변위 법칙 λmax = 2.898×10⁻³ m·K / T (nm) */
export const wienNm = (T: number): number => 2.897771955e6 / T;
/** 절대 등급 M = 4.83 − 2.5 log L */
export const absMag = (L: number): number => 4.83 - 2.5 * Math.log10(L);

/** 분광형 이름 (가장 가까운 표 값) */
export function spectralType(T: number): string {
  const letters: Array<[string, number]> = [["O", 30000], ["B", 10000], ["A", 7500], ["F", 6000], ["G", 5200], ["K", 3700], ["M", 0]];
  for (const [l, lo] of letters) if (T >= lo) return l;
  return "M";
}

/** HR도에 찍는 이름난 별 (T K, L L☉) — Hipparcos·교과서 값 */
export const FAMOUS: Array<{ ko: string; en: string; T: number; L: number }> = [
  { ko: "태양", en: "Sun", T: 5772, L: 1 },
  { ko: "시리우스 A", en: "Sirius A", T: 9940, L: 25.4 },
  { ko: "시리우스 B", en: "Sirius B", T: 25000, L: 0.056 },
  { ko: "베텔게우스", en: "Betelgeuse", T: 3600, L: 100000 },
  { ko: "리겔", en: "Rigel", T: 12100, L: 120000 },
  { ko: "알데바란", en: "Aldebaran", T: 3900, L: 440 },
  { ko: "프록시마", en: "Proxima", T: 2990, L: 0.0016 },
  { ko: "스피카", en: "Spica", T: 22400, L: 20500 },
];

export const starColor = (T: number): Vec3 => blackbodyRGB(T);

// ─────────────────────────────────────────── 행성 궤도 (케플러)

/** 행성: 긴반지름 a (AU), 이심률 e, 근일점 경도 ϖ (°), 주기 T (년), 반지름 (km), 색 — NASA Planetary Fact Sheet */
export const PLANETS: Array<{ ko: string; en: string; a: number; e: number; w: number; T: number; r: number; c: Vec3 }> = [
  { ko: "수성", en: "Mercury", a: 0.387, e: 0.2056, w: 77.5, T: 0.2408, r: 2440, c: [0.7, 0.66, 0.6] },
  { ko: "금성", en: "Venus", a: 0.723, e: 0.0068, w: 131.5, T: 0.6152, r: 6052, c: [0.95, 0.85, 0.6] },
  { ko: "지구", en: "Earth", a: 1.0, e: 0.0167, w: 102.9, T: 1.0, r: 6371, c: [0.35, 0.6, 1.0] },
  { ko: "화성", en: "Mars", a: 1.524, e: 0.0934, w: 336.0, T: 1.8809, r: 3390, c: [0.9, 0.45, 0.28] },
  { ko: "목성", en: "Jupiter", a: 5.203, e: 0.0484, w: 14.75, T: 11.862, r: 69911, c: [0.9, 0.78, 0.6] },
  { ko: "토성", en: "Saturn", a: 9.537, e: 0.0542, w: 92.4, T: 29.457, r: 58232, c: [0.92, 0.84, 0.6] },
  { ko: "천왕성", en: "Uranus", a: 19.19, e: 0.0472, w: 170.9, T: 84.02, r: 25362, c: [0.6, 0.85, 0.9] },
  { ko: "해왕성", en: "Neptune", a: 30.07, e: 0.0086, w: 44.97, T: 164.8, r: 24622, c: [0.35, 0.5, 1.0] },
];
/** 핼리 혜성 (JPL): a = 17.8 AU, e = 0.967, 주기 75.3년 */
export const HALLEY = { ko: "핼리 혜성", en: "Halley's Comet", a: 17.83, e: 0.967, w: 111.3, T: 75.3 };

export function keplerE(M: number, e: number): number {
  let E = e < 0.8 ? M : Math.PI;
  for (let i = 0; i < 40; i++) {
    const d = (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
    E -= d;
    if (Math.abs(d) < 1e-12) break;
  }
  return E;
}
/** 궤도 위치 (궤도면 x, y — AU), 시각 t(년), 처음 평균 근점 이각 M0 */
export function orbitPos(a: number, e: number, wDeg: number, T: number, t: number, M0 = 0): [number, number] {
  const M = M0 + (2 * Math.PI * t) / T;
  const E = keplerE(((M % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI), e);
  const x = a * (Math.cos(E) - e);
  const y = a * Math.sqrt(1 - e * e) * Math.sin(E);
  const w = (wDeg * Math.PI) / 180;
  return [x * Math.cos(w) - y * Math.sin(w), x * Math.sin(w) + y * Math.cos(w)];
}

// ─────────────────────────────────────────── 점 구름 (성단·은하)

/** 결정적 난수 (같은 그림이 늘 나오게) */
export function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const gauss = (r: () => number) => Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(2 * Math.PI * r());

export interface Cloud {
  /** x, y, z, r, g, b, 크기, 밝기 */
  data: Float32Array;
  n: number;
  /** HR도에 찍을 (T, L) 표본 */
  hr: Array<[number, number]>;
}

function push(out: number[], p: Vec3, c: Vec3, size: number, b: number) {
  out.push(p[0], p[1], p[2], c[0], c[1], c[2], size, b);
}

/**
 * 성단 — 산개(플레이아데스: 젊어서 뜨겁고 푸른 별이 아직 있다) / 구상(M13: 늙어서 G형 아래 주계열 + 붉은 거성 + 수평 가지)
 * 별 온도는 질량에서: 주계열 T ≈ 5772·M^0.505, L ≈ M^3.5. 늙은 성단은 전향점 질량(≈0.85 M☉)보다 무거운 별이 이미 거성이 됐다.
 */
export function makeCluster(kind: "open" | "globular"): Cloud {
  const r = rng(kind === "open" ? 45 : 13);
  const out: number[] = [];
  const hr: Array<[number, number]> = [];
  const N = kind === "open" ? 900 : 16000;
  for (let i = 0; i < N; i++) {
    // 초기 질량 함수 (살피터, 0.15–8 M☉)
    const u = r();
    const m = Math.pow(Math.pow(0.15, -1.35) - u * (Math.pow(0.15, -1.35) - Math.pow(8, -1.35)), -1 / 1.35);
    let T: number;
    let L: number;
    if (kind === "globular" && m > 0.85) {
      // 거성 가지(붉은 거성) 또는 수평 가지
      if (r() < 0.65) {
        T = 4000 + r() * 1100;
        L = Math.pow(10, 1 + r() * 2.2);
      } else {
        T = 6000 + r() * 6000;
        L = 40 + r() * 20;
      }
    } else {
      const mm = Math.min(m, kind === "globular" ? 0.85 : 8);
      T = 5772 * Math.pow(mm, 0.505);
      L = Math.pow(mm, 3.5);
    }
    if (i % (kind === "open" ? 2 : 25) === 0) hr.push([T, L]);
    let p: Vec3;
    if (kind === "open") {
      const s = 1.1;
      p = [gauss(r) * s, gauss(r) * s * 0.8, gauss(r) * s];
    } else {
      // 플러머 분포: r = a / sqrt(u^(−2/3) − 1)
      const a = 0.45;
      const rr = Math.min(6, a / Math.sqrt(Math.pow(r() * 0.98 + 0.01, -2 / 3) - 1));
      const th = Math.acos(2 * r() - 1);
      const ph = 2 * Math.PI * r();
      p = [rr * Math.sin(th) * Math.cos(ph), rr * Math.cos(th), rr * Math.sin(th) * Math.sin(ph)];
    }
    const size = Math.min(kind === "open" ? 14 : 6, (kind === "open" ? 1.6 : 1.1) + Math.pow(L, 0.22) * (kind === "open" ? 1.3 : 0.9));
    push(out, p, blackbodyRGB(T), size, Math.min(1, 0.35 + 0.18 * Math.log10(1 + L * 10)));
  }
  if (kind === "open") {
    // 플레이아데스의 밝은 B형 일곱 별 (반사 성운과 함께)
    const seven: Vec3[] = [[0.2, 0.1, 0.1], [-0.7, 0.4, 0.2], [0.9, -0.3, -0.2], [-0.2, -0.6, 0.4], [0.5, 0.7, -0.4], [-1.0, -0.2, -0.3], [1.3, 0.35, 0.2]];
    for (const p of seven) {
      const T = 12000 + r() * 3000;
      push(out, p, blackbodyRGB(T), 18, 1);
      hr.push([T, 200 + r() * 800]);
    }
  }
  return { data: new Float32Array(out), n: out.length / 8, hr };
}

export type GalaxyType = "E" | "S" | "SB" | "Irr";

/** 은하 — 타원(늙은 붉은 별), 나선(팔에 젊고 푸른 별·분홍 HII 영역), 막대 나선(우리은하), 불규칙 */
export function makeGalaxy(t: GalaxyType): Cloud {
  const r = rng(t === "E" ? 7 : t === "S" ? 11 : t === "SB" ? 21 : 31);
  const out: number[] = [];
  const N = 26000;
  const old: Vec3 = [1.0, 0.82, 0.6];
  for (let i = 0; i < N; i++) {
    if (t === "E") {
      const rr = Math.min(5, 0.6 / Math.sqrt(Math.pow(r() * 0.98 + 0.01, -2 / 3) - 1));
      const th = Math.acos(2 * r() - 1);
      const ph = 2 * Math.PI * r();
      push(out, [rr * Math.sin(th) * Math.cos(ph) * 1.4, rr * Math.cos(th) * 0.8, rr * Math.sin(th) * Math.sin(ph)], [1.0, 0.8 + r() * 0.1, 0.6], 1.6, 0.5);
      continue;
    }
    if (t === "Irr") {
      const c = Math.floor(r() * 5);
      const cx = [0, 1.2, -1, 0.5, -0.4][c]!;
      const cz = [0, 0.6, -0.4, -1.1, 0.9][c]!;
      const young = r() < 0.5;
      push(out, [cx + gauss(r) * 0.6, gauss(r) * 0.2, cz + gauss(r) * 0.6], young ? [0.65, 0.78, 1.0] : old, young ? 1.9 : 1.5, young ? 0.7 : 0.5);
      continue;
    }
    const u = r();
    if (u < 0.22) {
      // 팽대부 (늙은 별)
      const rr = Math.abs(gauss(r)) * 0.45;
      const th = Math.acos(2 * r() - 1);
      const ph = 2 * Math.PI * r();
      let p: Vec3 = [rr * Math.sin(th) * Math.cos(ph), rr * Math.cos(th) * 0.6, rr * Math.sin(th) * Math.sin(ph)];
      if (t === "SB") p = [p[0] * 2.6, p[1], p[2] * 0.8];
      push(out, p, [1.0, 0.85, 0.62], 1.7, 0.6);
      continue;
    }
    // 원반: 로그 나선 두 팔 + 흩어진 별
    const arm = r() < 0.5 ? 0 : Math.PI;
    const rr = (t === "SB" ? 1.1 : 0.5) + Math.pow(r(), 0.8) * 3.6;
    const pitch = 0.22;
    const th = arm + Math.log(rr / 0.5) / Math.tan(pitch);
    const inArm = r() < 0.7;
    const spread = inArm ? 0.16 + rr * 0.05 : 1.2;
    const a = th + gauss(r) * spread;
    const p: Vec3 = [rr * Math.cos(a), gauss(r) * 0.06, rr * Math.sin(a)];
    const hii = inArm && r() < 0.05;
    const young = inArm && r() < 0.55;
    push(out, p, hii ? [1.0, 0.45, 0.65] : young ? [0.6, 0.75, 1.0] : [1.0, 0.9, 0.75], hii ? 3.2 : young ? 1.8 : 1.4, hii ? 0.8 : young ? 0.7 : 0.4);
  }
  return { data: new Float32Array(out), n: out.length / 8, hr: [] };
}

/** 가까운 별 (적경 h, 적위 °, 거리 ly) — SIMBAD·RECONS */
export const NEAR: Array<{ ko: string; en: string; ra: number; dec: number; d: number; T: number }> = [
  { ko: "프록시마", en: "Proxima", ra: 14.495, dec: -62.68, d: 4.24, T: 2990 },
  { ko: "알파 센타우리 A·B", en: "Alpha Centauri A & B", ra: 14.66, dec: -60.835, d: 4.37, T: 5790 },
  { ko: "바너드 별", en: "Barnard's Star", ra: 17.963, dec: 4.693, d: 5.96, T: 3130 },
  { ko: "볼프 359", en: "Wolf 359", ra: 10.941, dec: 7.015, d: 7.86, T: 2800 },
  { ko: "랄랑드 21185", en: "Lalande 21185", ra: 11.056, dec: 35.97, d: 8.31, T: 3550 },
  { ko: "시리우스", en: "Sirius", ra: 6.752, dec: -16.716, d: 8.6, T: 9940 },
  { ko: "로스 154", en: "Ross 154", ra: 18.83, dec: -23.836, d: 9.7, T: 3300 },
  { ko: "엡실론 에리다니", en: "Epsilon Eridani", ra: 3.549, dec: -9.458, d: 10.5, T: 5080 },
  { ko: "타우 세티", en: "Tau Ceti", ra: 1.734, dec: -15.937, d: 11.9, T: 5340 },
];
export function radec(ra: number, dec: number, d: number): Vec3 {
  const a = (ra * 15 * Math.PI) / 180;
  const b = (dec * Math.PI) / 180;
  return [d * Math.cos(b) * Math.cos(a), d * Math.sin(b), -d * Math.cos(b) * Math.sin(a)];
}

/** 달의 위상 이름 (월령 일) */
export function moonPhase(age: number): { ko: string; en: string; riseKo: string; riseEn: string } {
  const k = (((age / 29.530589) % 1) + 1) % 1;
  const P: Array<[number, string, string, string, string]> = [
    [0.03, "삭 (새달)", "New moon", "해와 함께 뜨고 진다 — 보이지 않는다", "rises and sets with the Sun — not visible"],
    [0.22, "초승달", "Waxing crescent", "해 진 뒤 서쪽 하늘에 잠깐", "low in the west after sunset"],
    [0.28, "상현달", "First quarter", "정오에 떠서 자정에 진다 — 초저녁 남쪽", "rises at noon, sets at midnight — south at dusk"],
    [0.47, "차가는 달", "Waxing gibbous", "오후에 떠서 새벽에 진다", "rises in the afternoon, sets before dawn"],
    [0.53, "보름달 (망)", "Full moon", "해 질 때 떠서 해 뜰 때 진다 — 밤새 보인다", "rises at sunset, sets at sunrise — up all night"],
    [0.72, "기우는 달", "Waning gibbous", "밤에 떠서 아침에 진다", "rises in the evening, sets in the morning"],
    [0.78, "하현달", "Last quarter", "자정에 떠서 정오에 진다 — 새벽 남쪽", "rises at midnight, sets at noon — south at dawn"],
    [0.97, "그믐달", "Waning crescent", "새벽 동쪽 하늘에 잠깐", "low in the east before sunrise"],
    [1.01, "삭 (새달)", "New moon", "해와 함께 뜨고 진다 — 보이지 않는다", "rises and sets with the Sun — not visible"],
  ];
  const hit = P.find((p) => k < p[0])!;
  return { ko: hit[1], en: hit[2], riseKo: hit[3], riseEn: hit[4] };
}

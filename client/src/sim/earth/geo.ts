import { ELEV_H, ELEV_W, ELEV_ZB64 } from "./elevation";
import { LAND_H, LAND_RLE, LAND_W } from "./landmask";

/**
 * 3D 지구의 과학 — 육지·높이 자료 풀기, 공전 궤도(케플러), 태양 적위·낮 길이·남중 고도·일사량,
 * 복사 평형 온도, 대기 대순환(세포) 바람, 표층 해류·심층 순환 경로, 엘니뇨·라니냐 해수면 온도.
 * 각도는 따로 적지 않으면 도(°). day = 1월 1일 0시(UTC)부터 지난 날수 (소수 포함).
 */

const RAD = Math.PI / 180;
export const YEAR = 365.2422;
/** 춘분(태양 황경 0°) — 해마다 3월 20일 무렵 (1월 1일부터 약 79일 — 윤년 주기로 78.6~79.4) */
export const EQUINOX_DAY = 79.0;
/** 지금 지구 — 자전축 23.44°, 이심률 0.0167, 근일점일 때 태양 황경 ≈ 283° (1월 3일 무렵). NASA Earth Fact Sheet */
export const EARTH = { tilt: 23.44, e: 0.0167, peri: 283 };
/** 태양 상수 (W/m²) — NASA Earth Fact Sheet 1361 */
export const SOLAR_CONSTANT = 1361;
export const SIGMA = 5.670374e-8;

// ─────────────────────────────────────────── 육지·높이 자료

let landCache: Uint8Array | null = null;
/** 720×360 육지 마스크 (1 = 육지) — Natural Earth 110m */
export function landMask(): Uint8Array {
  if (landCache) return landCache;
  const bin = atob(LAND_RLE);
  const out = new Uint8Array(LAND_W * LAND_H);
  let pos = 0;
  let v = 0;
  let i = 0;
  while (i < bin.length) {
    let n = 0;
    let sh = 0;
    for (;;) {
      const b = bin.charCodeAt(i++);
      n |= (b & 0x7f) << sh;
      sh += 7;
      if (!(b & 0x80)) break;
    }
    if (v) out.fill(1, pos, pos + n);
    pos += n;
    v ^= 1;
  }
  landCache = out;
  return out;
}

const wrapLon = (lon: number) => ((((lon + 180) % 360) + 360) % 360) - 180;

export function isLand(lat: number, lon: number): boolean {
  const x = Math.min(LAND_W - 1, Math.floor(((wrapLon(lon) + 180) / 360) * LAND_W));
  const y = Math.min(LAND_H - 1, Math.max(0, Math.floor(((90 - lat) / 180) * LAND_H)));
  return landMask()[y * LAND_W + x] === 1;
}

/** 8비트 높이 값 → 미터 (128 = 해수면) */
export function elevMeters(q: number): number {
  if (q >= 128) {
    const k = (q - 128) / 127;
    return 8800 * k * k;
  }
  const k = (127 - q) / 124;
  return -11000 * k * k;
}

let elevPromise: Promise<Uint8Array> | null = null;
/** 720×361 높이 격자 (8비트) — ETOPO1. zlib을 브라우저 DecompressionStream으로 푼다 (비동기) */
export function loadElevation(): Promise<Uint8Array> {
  if (elevPromise) return elevPromise;
  elevPromise = (async () => {
    const bin = atob(ELEV_ZB64);
    const z = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) z[i] = bin.charCodeAt(i);
    const stream = new Blob([z]).stream().pipeThrough(new DecompressionStream("deflate"));
    const raw = new Uint8Array(await new Response(stream).arrayBuffer());
    // 'sub' 필터 풀기: 행 안에서 왼쪽 값에 더한다
    for (let y = 0; y < ELEV_H; y++) for (let x = 1; x < ELEV_W; x++) raw[y * ELEV_W + x] = (raw[y * ELEV_W + x]! + raw[y * ELEV_W + x - 1]!) & 255;
    return raw;
  })();
  return elevPromise;
}

/** 가장 가까운 격자점의 높이 (m) */
export function elevAt(grid: Uint8Array, lat: number, lon: number): number {
  const x = Math.round((wrapLon(lon) + 180) * 2) % ELEV_W;
  const y = Math.max(0, Math.min(ELEV_H - 1, Math.round((90 - lat) * 2)));
  return elevMeters(grid[y * ELEV_W + x]!);
}

// ─────────────────────────────────────────── 공전 궤도와 태양

/** 케플러 방정식 M = E − e sin E (뉴턴 방법) */
export function eccentricAnomaly(M: number, e: number): number {
  let E = e < 0.8 ? M : Math.PI;
  for (let i = 0; i < 30; i++) {
    const d = (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
    E -= d;
    if (Math.abs(d) < 1e-12) break;
  }
  return E;
}
export function trueFromMean(M: number, e: number): number {
  const E = eccentricAnomaly(M, e);
  return 2 * Math.atan2(Math.sqrt(1 + e) * Math.sin(E / 2), Math.sqrt(1 - e) * Math.cos(E / 2));
}
export function meanFromTrue(nu: number, e: number): number {
  const E = 2 * Math.atan2(Math.sqrt(1 - e) * Math.sin(nu / 2), Math.sqrt(1 + e) * Math.cos(nu / 2));
  return E - e * Math.sin(E);
}

export interface OrbitParams {
  /** 이심률 */
  e: number;
  /** 근일점일 때 태양 황경 (°) — 세차 운동으로 바뀐다 */
  peri: number;
}

export interface SunPos {
  /** 태양 황경 λ (라디안) */
  lam: number;
  /** 진근점 이각 ν (라디안, 근일점 0) */
  nu: number;
  /** 지구–태양 거리 (AU) */
  r: number;
}

/** 날짜 → 태양 황경·거리. 달력은 춘분에 맞춘다 (근일점이 바뀌어도 춘분은 3월 20일) */
export function sunPosition(day: number, o: OrbitParams): SunPos {
  const w = o.peri * RAD;
  const Meq = meanFromTrue(-w, o.e);
  const M = Meq + (2 * Math.PI * (day - EQUINOX_DAY)) / YEAR;
  const nu = trueFromMean(M, o.e);
  const r = (1 - o.e * o.e) / (1 + o.e * Math.cos(nu));
  return { lam: w + nu, nu, r };
}

/** 근일점 날짜 (day) */
export function perihelionDay(o: OrbitParams): number {
  const Meq = meanFromTrue(-o.peri * RAD, o.e);
  let d = EQUINOX_DAY - (Meq / (2 * Math.PI)) * YEAR;
  d = ((d % YEAR) + YEAR) % YEAR;
  return d;
}

/** 태양 적위 δ (°) — sin δ = sin ε sin λ */
export const declination = (lam: number, tilt: number): number => Math.asin(Math.sin(tilt * RAD) * Math.sin(lam)) / RAD;
/** 교과서 근사식 δ ≈ −23.44° cos(360°(N+10)/365), N = 1월 1일이 0 */
export const declinationApprox = (N: number): number => -23.44 * Math.cos(((360 * (N + 10)) / 365) * RAD);

/** 낮의 길이 (시간) — cos H₀ = −tan φ tan δ (대기 굴절·태양 크기 무시) */
export function dayLength(lat: number, decl: number): number {
  const c = -Math.tan(lat * RAD) * Math.tan(decl * RAD);
  if (c <= -1) return 24;
  if (c >= 1) return 0;
  return (2 * Math.acos(c)) / RAD / 15;
}
/** 남중 고도 (°) = 90° − |φ − δ| */
export const noonAltitude = (lat: number, decl: number): number => 90 - Math.abs(lat - decl);
/** 하루 평균 일사량 (W/m², 대기 위) — Q = (S/π)(1/r²)(H₀ sinφ sinδ + cosφ cosδ sinH₀) */
export function dailyInsolation(lat: number, decl: number, S = SOLAR_CONSTANT, r = 1): number {
  const p = lat * RAD;
  const d = decl * RAD;
  const c = -Math.tan(p) * Math.tan(d);
  const H0 = c <= -1 ? Math.PI : c >= 1 ? 0 : Math.acos(c);
  return (S / Math.PI / (r * r)) * (H0 * Math.sin(p) * Math.sin(d) + Math.cos(p) * Math.cos(d) * Math.sin(H0));
}
/** 지금 태양 고도 (°) — 시각 h(지방 태양시) */
export function sunAltitude(lat: number, decl: number, solarHour: number): number {
  const H = (solarHour - 12) * 15 * RAD;
  const s = Math.sin(lat * RAD) * Math.sin(decl * RAD) + Math.cos(lat * RAD) * Math.cos(decl * RAD) * Math.cos(H);
  return Math.asin(Math.max(-1, Math.min(1, s))) / RAD;
}

/**
 * 복사 평형 — Tₑ = [S(1−α)/(4σ)]^{1/4}, 한 겹 대기(적외선 흡수율 ε) 온실 모형 Tₛ = Tₑ·(2/(2−ε))^{1/4}
 *   S=1361, α=0.3 → Tₑ ≈ 255 K, ε≈0.78 → Tₛ ≈ 288 K (15 °C)
 */
export function energyBalance(S: number, albedo: number, eps: number): { Te: number; Ts: number } {
  const Te = Math.pow((S * (1 - albedo)) / (4 * SIGMA), 0.25);
  return { Te, Ts: Te * Math.pow(2 / (2 - Math.min(0.999, eps)), 0.25) };
}

const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
export function dayToDate(day: number): { m: number; d: number } {
  let n = Math.floor(((day % 365) + 365) % 365);
  for (let m = 0; m < 12; m++) {
    if (n < MONTH_DAYS[m]!) return { m: m + 1, d: n + 1 };
    n -= MONTH_DAYS[m]!;
  }
  return { m: 12, d: 31 };
}

// ─────────────────────────────────────────── 대기 대순환 (세포 모형)

/** 자전 주기(시간)에 따른 반구당 세포 수 — 지구(24 h) 3개, 느리면 1개(금성처럼), 빠르면 늘어난다(목성처럼) */
export const cellCount = (periodH: number): number => Math.max(1, Math.min(7, Math.round(3 * Math.sqrt(24 / periodH))));

/** 열대 수렴대(ITCZ) 위도 — 태양을 한 달쯤 늦게 따라가 북반구 여름엔 북쪽(≈+6°), 겨울엔 남쪽 */
export const itczLat = (declLagged: number): number => 0.27 * declLagged;

/** 세포 경계 위도 (북·남) */
export function cellEdges(itcz: number, n: number): { north: number[]; south: number[] } {
  const north: number[] = [];
  const south: number[] = [];
  for (let k = 0; k <= n; k++) {
    north.push(itcz + (k * (90 - itcz)) / n);
    south.push(itcz - (k * (90 + itcz)) / n);
  }
  return { north, south };
}

/**
 * 지표 바람 (m/s) — u 동쪽(+ = 서풍), v 북쪽.
 *   세포 k(적도 쪽부터 0): 짝수 = 직접 순환(지표에서 적도 쪽으로), 홀수 = 간접 순환(극 쪽으로).
 *   전향력: 북반구는 오른쪽, 남반구는 왼쪽으로 꺾인다. 꺾이는 각 = atan(4·(24/P)·|sin φ|).
 */
export function surfaceWind(lat: number, itcz: number, periodH: number): { u: number; v: number } {
  const n = cellCount(periodH);
  const north = lat >= itcz;
  const span = north ? 90 - itcz : 90 + itcz;
  const x = Math.min(0.9999, Math.abs(lat - itcz) / span) * n;
  const k = Math.floor(x);
  const f = x - k;
  const toward = k % 2 === 0 ? -1 : 1; // −1 = ITCZ 쪽으로
  const sigma = (north ? 1 : -1) * toward; // +1 = 북쪽으로
  const mag = (n === 3 ? [7, 9, 5][k]! : 7) * Math.sin(Math.PI * f);
  const omega = 24 / periodH;
  const a = Math.atan(4 * omega * Math.abs(Math.sin(lat * RAD)));
  const hemi = lat >= 0 ? 1 : -1;
  return { u: sigma * hemi * Math.sin(a) * mag, v: sigma * Math.cos(a) * mag };
}

// ─────────────────────────────────────────── 해류

export interface Current {
  ko: string;
  en: string;
  warm: boolean;
  /** [경도, 위도] — 경도는 이어지게 (날짜 변경선을 넘으면 180보다 커질 수 있다) */
  pts: Array<[number, number]>;
  /** 이름을 늘 보일 큰 해류 */
  major?: boolean;
  /** 우리나라 주변 (가까이 볼 때만 이름) */
  korea?: boolean;
}

/** 주요 표층 해류 — 교과서 해류도(난류 빨강·한류 파랑)를 따라 바다 위에 그린 경로 (geo.test가 바다 위인지 확인) */
export const CURRENTS: Current[] = [
  // 북태평양 (시계 방향 아열대 순환)
  { ko: "북적도 해류", en: "N. Equatorial Current", warm: true, pts: [[245, 14], [230, 13], [210, 13], [190, 13], [170, 13], [150, 13], [135, 13], [127, 14]] },
  { ko: "쿠로시오 해류", en: "Kuroshio", warm: true, major: true, pts: [[127, 14], [124, 18], [123, 22], [123.8, 25.5], [127, 28.8], [130.5, 31], [134, 32.6], [138, 33.6], [141.5, 35.3], [146, 36.5], [152, 37.5], [158, 38.5]] },
  { ko: "북태평양 해류", en: "N. Pacific Current", warm: true, pts: [[158, 38.5], [170, 40.5], [185, 42], [200, 43], [215, 44], [225, 45], [230, 46]] },
  { ko: "캘리포니아 해류", en: "California Current", warm: false, major: true, pts: [[230, 46], [233, 42], [235.5, 37], [238, 33], [242, 28], [245, 23], [246, 18], [245, 14]] },
  { ko: "알래스카 해류", en: "Alaska Current", warm: true, pts: [[226, 48], [220, 52], [214, 56], [206, 56.3], [198, 53.8], [190, 51.6]] },
  { ko: "오야시오 해류", en: "Oyashio", warm: false, pts: [[166, 57], [163, 53.5], [159, 50], [154, 46.5], [149, 43.3], [146.5, 40.5], [150, 38.5]] },
  { ko: "적도 반류", en: "Equatorial Countercurrent", warm: true, pts: [[130, 5.5], [145, 6], [165, 6.5], [185, 7], [210, 7], [240, 7], [265, 7]] },
  // 우리나라 주변
  { ko: "쓰시마 난류", en: "Tsushima Current", warm: true, korea: true, pts: [[127.5, 31.5], [128.8, 33.6], [130.2, 35.2], [132, 36.4], [134.5, 37.6], [137.3, 39.5], [139.4, 41.4]] },
  { ko: "동한 난류", en: "East Korea Warm Current", warm: true, korea: true, pts: [[129.8, 35.4], [130.2, 36.6], [130.3, 37.8], [131, 38.9], [133, 39.6]] },
  { ko: "북한 한류", en: "North Korea Cold Current", warm: false, korea: true, pts: [[131.8, 42.3], [130.5, 41.1], [129.6, 40.1], [129.1, 39.1], [129.2, 38.2]] },
  { ko: "황해 난류", en: "Yellow Sea Warm Current", warm: true, korea: true, pts: [[125.5, 32.3], [124.7, 34.3], [124.1, 35.9], [123.9, 37.4]] },
  // 북대서양
  { ko: "북적도 해류", en: "N. Equatorial Current", warm: true, pts: [[-20, 16], [-30, 15], [-42, 14.5], [-55, 14.5], [-66, 15], [-75, 15.8], [-82, 18], [-85.6, 21.5], [-87, 24.3], [-84, 25], [-81.2, 23.9]] },
  { ko: "멕시코 만류", en: "Gulf Stream", warm: true, major: true, pts: [[-79.8, 25.2], [-79.5, 28], [-78.8, 31], [-75.3, 35], [-72, 37.5], [-67, 39.5], [-60, 41], [-52, 42.5], [-45, 44]] },
  { ko: "북대서양 해류", en: "N. Atlantic Drift", warm: true, pts: [[-45, 44], [-38, 47], [-30, 50.5], [-22, 54], [-14, 57.5], [-6, 60.5], [2, 63.5], [8, 66.5], [14, 70], [22, 72.5]] },
  { ko: "카나리아 해류", en: "Canary Current", warm: false, pts: [[-14, 43], [-13, 38.5], [-13.5, 33], [-17.5, 29], [-18.5, 23.5], [-20, 18], [-20, 16]] },
  { ko: "래브라도 해류", en: "Labrador Current", warm: false, pts: [[-62, 64], [-60, 60.5], [-56.5, 56], [-53, 52.5], [-51, 48.5], [-50, 45]] },
  { ko: "동그린란드 해류", en: "East Greenland Current", warm: false, pts: [[-8, 78], [-14, 74], [-18, 70.5], [-28, 67], [-36, 64], [-42, 60.5], [-47, 59.5]] },
  // 남대서양 (시계 반대 방향)
  { ko: "남적도 해류", en: "S. Equatorial Current", warm: true, pts: [[5, -3], [-5, -3], [-15, -4], [-25, -5.5], [-32, -7.5], [-34.5, -11]] },
  { ko: "브라질 해류", en: "Brazil Current", warm: true, pts: [[-35, -12], [-37.5, -17], [-39, -21], [-42, -25], [-46, -29], [-50, -34], [-53, -38]] },
  { ko: "벵겔라 해류", en: "Benguela Current", warm: false, major: true, pts: [[16, -35], [14.5, -30], [12, -25], [10.5, -20], [10, -15], [9, -10], [7, -5]] },
  // 남태평양
  { ko: "훔볼트(페루) 해류", en: "Humboldt (Peru) Current", warm: false, major: true, pts: [[-78, -44], [-76, -38], [-74.5, -32], [-73, -25], [-73.5, -19], [-78.5, -14], [-80.5, -9], [-83, -4.5], [-86, -2]] },
  { ko: "남적도 해류", en: "S. Equatorial Current", warm: true, pts: [[-90, -2], [-105, -3], [-125, -4], [-145, -5], [-165, -6], [-185, -7.5], [-198, -12]] },
  { ko: "동오스트레일리아 해류", en: "East Australian Current", warm: true, pts: [[157, -15], [156, -21], [155, -25.5], [154.6, -29], [153.3, -33], [151.8, -36.5], [152, -39]] },
  // 인도양
  { ko: "남적도 해류", en: "S. Equatorial Current", warm: true, pts: [[112, -12], [100, -13], [85, -13], [70, -12.5], [58, -12], [52, -11.5], [44, -12]] },
  { ko: "아굴라스 해류", en: "Agulhas Current", warm: true, major: true, pts: [[42, -15], [40.5, -20], [37, -25], [34, -29], [31, -32], [27.5, -35], [23, -37.5], [19, -39]] },
  { ko: "서오스트레일리아 해류", en: "West Australian Current", warm: false, pts: [[112, -36], [111, -31], [110.5, -26], [109, -21], [108, -16]] },
  // 남극 순환 해류 (서풍 피류 — 한 바퀴)
  {
    ko: "남극 순환 해류",
    en: "Antarctic Circumpolar Current",
    warm: false,
    major: true,
    pts: [[-180, -60], [-160, -61], [-140, -61], [-120, -60], [-100, -59], [-80, -58], [-64, -58], [-50, -54], [-35, -51], [-20, -50], [0, -49], [20, -47], [40, -47], [60, -48], [80, -50], [100, -52], [120, -54], [140, -55], [160, -57], [180, -60]],
  },
];

/** 심층 순환(해양 컨베이어 벨트) — 따뜻한 표층 흐름과 차가운 심층 흐름. 북대서양·남극 주변에서 가라앉는다 */
export const CONVEYOR: { surface: Array<[number, number]>; deep: Array<[number, number]> } = {
  surface: [[200, 38], [192, 20], [182, 8], [160, 2], [140, -2], [125, -9], [112, -14], [90, -16], [65, -22], [45, -32], [28, -38], [12, -34], [0, -22], [-12, -10], [-25, 0], [-40, 9], [-55, 18], [-68, 26], [-70, 34], [-58, 41], [-42, 48], [-30, 55], [-24, 61]],
  deep: [[-30, 60], [-40, 50], [-46, 38], [-42, 25], [-32, 10], [-28, -8], [-30, -28], [-28, -45], [-15, -55], [10, -56], [40, -54], [70, -52], [100, -54], [130, -56], [160, -58], [-170, -52], [-160, -36], [-160, -18], [-165, 0], [-168, 18], [-162, 34]],
};

/** 다각선 길이 (위경도 도 단위, 대략) */
export function pathLength(pts: Array<[number, number]>): number[] {
  const acc = [0];
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1]!, pts[i]!];
    const dx = (b[0] - a[0]) * Math.cos(((a[1] + b[1]) / 2) * RAD);
    acc.push(acc[i - 1]! + Math.hypot(dx, b[1] - a[1]));
  }
  return acc;
}

/** 다각선 위 s(도) 지점 [경도, 위도, 진행 방향 단위벡터(동, 북)] */
export function pointAt(pts: Array<[number, number]>, acc: number[], s: number): [number, number, number, number] {
  const L = acc[acc.length - 1]!;
  const t = Math.max(0, Math.min(L, s));
  let i = 1;
  while (i < acc.length - 1 && acc[i]! < t) i++;
  const a = pts[i - 1]!;
  const b = pts[i]!;
  const seg = acc[i]! - acc[i - 1]! || 1;
  const f = (t - acc[i - 1]!) / seg;
  const dx = (b[0] - a[0]) * Math.cos(((a[1] + b[1]) / 2) * RAD);
  const dy = b[1] - a[1];
  const l = Math.hypot(dx, dy) || 1;
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, dx / l, dy / l];
}

// ─────────────────────────────────────────── 엘니뇨·라니냐

export type Enso = -1 | 0 | 1;

/** 해수면 온도 (°C) 단순 모형 — 서태평양 난수역, 동태평양 찬 혀(용승), 엘니뇨는 동쪽이 +2.5 °C, 라니냐는 −1.5 °C */
export function sst(lat: number, lon: number, enso: Enso): number {
  const s = Math.sin(lat * RAD);
  let T = 28.5 - 24 * s * s;
  const L = wrapLon(lon);
  // 동태평양 찬 혀: 경도 −170°~−80°, 적도 ±6°
  const east = smooth(-175, -100, L) * (1 - smooth(-82, -76, L));
  const tongue = Math.exp(-((lat / 6) ** 2)) * east;
  // 페루 앞바다 연안 용승
  const peru = Math.exp(-(((L + 80) / 6) ** 2)) * Math.exp(-(((lat + 10) / 9) ** 2));
  const k = enso === 1 ? 0.25 : enso === -1 ? 1.4 : 1;
  T -= 4 * tongue * k + 3 * peru * (enso === 1 ? 0.3 : enso === -1 ? 1.3 : 1);
  // 서태평양 난수역
  const west = Math.exp(-(((((L - 150 + 540) % 360) - 180) / 30) ** 2)) * Math.exp(-((lat / 12) ** 2));
  T += 1 * west * (enso === -1 ? 1.2 : enso === 1 ? 0.6 : 1);
  if (enso === 1) T += 1.2 * Math.exp(-(((L + 130) / 40) ** 2)) * Math.exp(-((lat / 8) ** 2));
  return T;
}
function smooth(a: number, b: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** 기본 장소 — 서울 (37.57°N, 126.98°E) */
export const SEOUL = { lat: 37.57, lon: 126.98 };

import { camFrame, compileProgram, hitSphere, project, rayDir, RAY_UNIFORMS, setRayUniforms, uniforms, type Cam, type CamFrame, type Vec3 } from "../astro/gl";
import { ELEV_H, ELEV_W } from "./elevation";
import { CONVEYOR, CURRENTS, itczLat, landMask, loadElevation, pathLength, pointAt, sunPosition, surfaceWind, declination, type Enso } from "./geo";
import { LAND_H, LAND_W } from "./landmask";
import { BG_FS, BG_VS, GLOBE_FS, GLOBE_VS, PTS_FS, PTS_VS } from "./shaders";

/**
 * 3D 지구 그리기 — WebGL2 하나에 배경(별·태양·달) → 지구 메시 → 조석 껍질 → 바람·해류 입자·선 순서로.
 * 좌표: 세계(GL) y = 황도 북쪽. 지구 고정 좌표 x = 경도 0°, y = 동경 90°, z = 북극.
 */

const RAD = Math.PI / 180;
/** 공전 궤도 보기의 1 AU 길이 */
export const ORBIT_A = 2.4;
export const ORBIT_EARTH_S = 0.14;
const SYNODIC = 29.530589;
/** 2026-01-18 19:52 UTC 삭 (1월 1일부터 17.83일) */
const NEW_MOON_DAY = 17.83;

export interface Frame {
  view: "globe" | "orbit";
  day: number;
  hour: number;
  tilt: number;
  e: number;
  peri: number;
  periodH: number;
  sun: number;
  albedo: number;
  Tmean: number;
  relief: number;
  atm: boolean;
  ocean: boolean;
  deep: boolean;
  ensoOn: boolean;
  enso: Enso;
  clouds: boolean;
  temp: boolean;
  grid: boolean;
  tide: boolean;
  bathy: boolean;
  place: { lat: number; lon: number };
  cam: Cam;
  ocam: Cam;
}

export interface Label {
  key: string;
  text: string;
  x: number;
  y: number;
  color: string;
  /** 0 작은 글씨, 1 보통, 2 굵게 */
  weight: number;
}

/** 지구 고정 → 세계(GL) 회전 (열 우선 3×3) */
export function earthModel(lam: number, tilt: number, hour: number): Float32Array {
  const ce = Math.cos(tilt * RAD);
  const se = Math.sin(tilt * RAD);
  const alpha = Math.atan2(ce * Math.sin(lam), Math.cos(lam));
  const th = alpha + (hour - 12) * 15 * RAD;
  const ct = Math.cos(th);
  const st = Math.sin(th);
  const col = (vx: number, vy: number, vz: number): Vec3 => {
    const qx = ct * vx - st * vy;
    const qy = st * vx + ct * vy;
    const qz = vz;
    const ex = qx;
    const ey = qy * ce + qz * se;
    const ez = -qy * se + qz * ce;
    return [ex, ez, -ey];
  };
  const a = col(1, 0, 0);
  const b = col(0, 1, 0);
  const c = col(0, 0, 1);
  return new Float32Array([...a, ...b, ...c]);
}

const mulM = (m: Float32Array, v: Vec3): Vec3 => [m[0]! * v[0] + m[3]! * v[1] + m[6]! * v[2], m[1]! * v[0] + m[4]! * v[1] + m[7]! * v[2], m[2]! * v[0] + m[5]! * v[1] + m[8]! * v[2]];
const mulMT = (m: Float32Array, v: Vec3): Vec3 => [m[0]! * v[0] + m[1]! * v[1] + m[2]! * v[2], m[3]! * v[0] + m[4]! * v[1] + m[5]! * v[2], m[6]! * v[0] + m[7]! * v[1] + m[8]! * v[2]];
export const llToVec = (lat: number, lon: number, r = 1): Vec3 => [r * Math.cos(lat * RAD) * Math.cos(lon * RAD), r * Math.cos(lat * RAD) * Math.sin(lon * RAD), r * Math.sin(lat * RAD)];
export const sunWorld = (lam: number): Vec3 => [Math.cos(lam), 0, -Math.sin(lam)];

/** 이 프레임의 기하 — 화면 밖 계산(고르기·이름표)과 그리기가 같이 쓴다 */
export function geometry(f: Frame, W: number, H: number) {
  const sp = sunPosition(f.day, { e: f.e, peri: f.peri });
  const M = earthModel(sp.lam, f.tilt, f.hour);
  const sW = sunWorld(sp.lam);
  const sunE = mulMT(M, sW);
  const globe = f.view === "globe";
  const center: Vec3 = globe ? [0, 0, 0] : [-sW[0] * sp.r * ORBIT_A, 0, -sW[2] * sp.r * ORBIT_A];
  const S = globe ? 1 : ORBIT_EARTH_S;
  const sunYaw = Math.atan2(sW[0], sW[2]);
  const c = globe ? { ...f.cam, yaw: f.cam.yaw + sunYaw } : f.ocam;
  const cf = camFrame(c, [0, 0, 0], W / H, globe ? 0.02 : 0.02, 400);
  const decl = declination(sp.lam, f.tilt);
  const moonLam = sp.lam + 2 * Math.PI * (((f.day + f.hour / 24 - NEW_MOON_DAY) / SYNODIC) % 1);
  const moonDir = sunWorld(moonLam);
  return { sp, M, sW, sunE, center, S, cf, decl, moonDir, moonE: mulMT(M, moonDir) };
}

/** 화면 점 → 지구 위 [위도, 경도] (빗나가면 null) */
export function pickLatLon(f: Frame, W: number, H: number, x: number, y: number): { lat: number; lon: number } | null {
  if (f.view !== "globe") return null;
  const g = geometry(f, W, H);
  const d = rayDir(g.cf, x, y, W, H);
  const t = hitSphere(g.cf.eye, d, g.center, g.S * 1.005);
  if (t < 0) return null;
  const w: Vec3 = [g.cf.eye[0] + d[0] * t, g.cf.eye[1] + d[1] * t, g.cf.eye[2] + d[2] * t];
  const p = mulMT(g.M, w);
  const r = Math.hypot(p[0], p[1], p[2]);
  return { lat: Math.asin(p[2] / r) / RAD, lon: Math.atan2(p[1], p[0]) / RAD };
}

// ─────────────────────────────────────────── 입자

const WIND_N = 1500;
const WIND_K = 7;
const FLOAT_PER_V = 8;

interface OceanP {
  c: number;
  s: number;
  off: number;
}

function makeOcean(): { paths: Array<{ pts: Array<[number, number]>; acc: number[]; warm: boolean; deep?: boolean; speed: number }>; ps: OceanP[] } {
  const paths: Array<{ pts: Array<[number, number]>; acc: number[]; warm: boolean; deep?: boolean; speed: number }> = CURRENTS.map((c) => ({ pts: c.pts, acc: pathLength(c.pts), warm: c.warm, speed: c.major ? 5 : 3.6 }));
  paths.push({ pts: CONVEYOR.surface, acc: pathLength(CONVEYOR.surface), warm: true, speed: 4.2 }, { pts: CONVEYOR.deep, acc: pathLength(CONVEYOR.deep), warm: false, deep: true, speed: 3.4 });
  const ps: OceanP[] = [];
  paths.forEach((p, i) => {
    const L = p.acc[p.acc.length - 1]!;
    const n = Math.ceil(L / (i >= CURRENTS.length ? 1.1 : 1.1));
    for (let k = 0; k < n; k++) ps.push({ c: i, s: Math.random() * L, off: (Math.random() - 0.5) * 1.4 });
  });
  return { paths, ps };
}

export interface EarthRenderer {
  draw(f: Frame, W: number, H: number, dt: number, time: number): Label[];
  dispose(): void;
}

export function createEarthRenderer(cv: HTMLCanvasElement, onReady: () => void): EarthRenderer | string {
  const gl = cv.getContext("webgl2", { antialias: true, alpha: false, preserveDrawingBuffer: true, powerPreference: "high-performance" });
  if (!gl) return "nogl";
  let bg: WebGLProgram;
  let globe: WebGLProgram;
  let pts: WebGLProgram;
  try {
    bg = compileProgram(gl, BG_VS, BG_FS);
    globe = compileProgram(gl, GLOBE_VS, GLOBE_FS);
    pts = compileProgram(gl, PTS_VS, PTS_FS);
  } catch (e) {
    return String(e instanceof Error ? e.message : e);
  }
  const uB = uniforms(gl, bg, [...RAY_UNIFORMS, "uView", "uSun", "uEarthC", "uEarthR", "uMoonC", "uMoonR", "uVP", "uTime"] as const);
  const uG = uniforms(gl, globe, ["uModel", "uC", "uS", "uVP", "uElev", "uLand", "uRelief", "uShell", "uMoonE", "uSunE", "uTideK", "uEyeE", "uTime", "uTilt", "uDecl", "uR", "uS0", "uAlbedo", "uTmean", "uItcz", "uClouds", "uTemp", "uGrid", "uBathy", "uEnso", "uSST", "uNight", "uPlace"] as const);
  const uP = uniforms(gl, pts, ["uModel", "uC", "uS", "uVP", "uDpr", "uRound", "uEye", "uFade"] as const);

  // ── 지구 메시 (경도 256 × 위도 128)
  const NX = 256;
  const NY = 128;
  const ll = new Float32Array((NX + 1) * (NY + 1) * 2);
  for (let j = 0; j <= NY; j++)
    for (let i = 0; i <= NX; i++) {
      const k = (j * (NX + 1) + i) * 2;
      ll[k] = -Math.PI + (i / NX) * 2 * Math.PI;
      ll[k + 1] = Math.PI / 2 - (j / NY) * Math.PI;
    }
  const idx = new Uint32Array(NX * NY * 6);
  let q = 0;
  for (let j = 0; j < NY; j++)
    for (let i = 0; i < NX; i++) {
      const a = j * (NX + 1) + i;
      const b = a + NX + 1;
      idx.set([a, b, a + 1, a + 1, b, b + 1], q);
      q += 6;
    }
  const vaoG = gl.createVertexArray();
  gl.bindVertexArray(vaoG);
  const vbG = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vbG);
  gl.bufferData(gl.ARRAY_BUFFER, ll, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const ibG = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibG);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
  gl.bindVertexArray(null);

  // ── 텍스처: 육지(바로), 높이(풀리면)
  const tex = (w: number, h: number, data: Uint8Array) => {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, w, h, 0, gl.RED, gl.UNSIGNED_BYTE, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  };
  const lm = landMask();
  const land8 = new Uint8Array(lm.length);
  for (let i = 0; i < lm.length; i++) land8[i] = lm[i]! ? 255 : 0;
  const texLand = tex(LAND_W, LAND_H, land8);
  // 높이를 풀기 전엔 육지 마스크로 대충 (육지 = 해발 30 m, 바다 = −3000 m)
  const tmp = new Uint8Array(ELEV_W * ELEV_H);
  for (let y = 0; y < ELEV_H; y++) for (let x = 0; x < ELEV_W; x++) tmp[y * ELEV_W + x] = lm[Math.min(LAND_H - 1, y) * LAND_W + x] ? 135 : 90;
  const texElev = tex(ELEV_W, ELEV_H, tmp);
  let alive = true;
  void loadElevation().then((g) => {
    if (!alive || gl.isContextLost()) return;
    gl.bindTexture(gl.TEXTURE_2D, texElev);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, ELEV_W, ELEV_H, 0, gl.RED, gl.UNSIGNED_BYTE, g);
    onReady();
  });

  // ── 입자 버퍼
  const MAXV = WIND_N * WIND_K + 16000 + 2000;
  const data = new Float32Array(MAXV * FLOAT_PER_V);
  const vaoP = gl.createVertexArray();
  gl.bindVertexArray(vaoP);
  const vbP = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vbP);
  gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
  const stride = FLOAT_PER_V * 4;
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 4, gl.FLOAT, false, stride, 12);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 1, gl.FLOAT, false, stride, 28);
  gl.bindVertexArray(null);

  const wLat = new Float32Array(WIND_N * WIND_K);
  const wLon = new Float32Array(WIND_N * WIND_K);
  const wLife = new Float32Array(WIND_N);
  const spawn = (i: number, lat0?: number, lon0?: number, dlat = 180, dlon = 360) => {
    const lat = lat0 === undefined ? Math.asin(2 * Math.random() - 1) / RAD : lat0 + (Math.random() - 0.5) * dlat;
    const lon = lon0 === undefined ? Math.random() * 360 - 180 : lon0 + (Math.random() - 0.5) * dlon;
    for (let k = 0; k < WIND_K; k++) {
      wLat[i * WIND_K + k] = lat;
      wLon[i * WIND_K + k] = lon;
    }
    wLife[i] = 1.5 + Math.random() * 3.5;
  };
  for (let i = 0; i < WIND_N; i++) {
    spawn(i);
    wLife[i] = Math.random() * 4;
  }
  const ocean = makeOcean();
  let trail = 0;
  let lastEnso = false;

  let n = 0;
  const put = (p: Vec3, r: number, g: number, b: number, a: number, size: number) => {
    if (n >= MAXV) return;
    const o = n * FLOAT_PER_V;
    data[o] = p[0];
    data[o + 1] = p[1];
    data[o + 2] = p[2];
    data[o + 3] = r;
    data[o + 4] = g;
    data[o + 5] = b;
    data[o + 6] = a;
    data[o + 7] = size;
    n++;
  };

  return {
    draw(f, W, H, dt, time) {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const cw = Math.max(1, Math.round(W * dpr));
      const ch = Math.max(1, Math.round(H * dpr));
      if (cv.width !== cw || cv.height !== ch) {
        cv.width = cw;
        cv.height = ch;
      }
      const g = geometry(f, W, H);
      const cf: CamFrame = g.cf;
      const globeV = f.view === "globe";
      const labels: Label[] = [];
      gl.viewport(0, 0, cw, ch);
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
      gl.depthFunc(gl.LEQUAL);
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

      // 배경
      const moonOn = f.tide && globeV;
      const moonC: Vec3 = [g.moonDir[0] * 3.4, 0, g.moonDir[2] * 3.4];
      gl.useProgram(bg);
      setRayUniforms(gl, uB, cf, cw, ch);
      gl.uniform1i(uB.uView, globeV ? 0 : 1);
      gl.uniform3fv(uB.uSun, g.sW);
      gl.uniform3fv(uB.uEarthC, g.center);
      gl.uniform1f(uB.uEarthR, g.S);
      gl.uniform3fv(uB.uMoonC, moonC);
      gl.uniform1f(uB.uMoonR, moonOn ? 0.27 : 0);
      gl.uniformMatrix4fv(uB.uVP, false, cf.viewProj);
      gl.uniform1f(uB.uTime, time);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      // 지구
      const eyeE = mulMT(g.M, [(cf.eye[0] - g.center[0]) / g.S, (cf.eye[1] - g.center[1]) / g.S, (cf.eye[2] - g.center[2]) / g.S]);
      const declLag = declination(sunPosition(f.day - 30, { e: f.e, peri: f.peri }).lam, f.tilt);
      const itcz = itczLat(declLag);
      gl.useProgram(globe);
      gl.uniformMatrix3fv(uG.uModel, false, g.M);
      gl.uniform3fv(uG.uC, g.center);
      gl.uniform1f(uG.uS, g.S);
      gl.uniformMatrix4fv(uG.uVP, false, cf.viewProj);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texElev);
      gl.uniform1i(uG.uElev, 0);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, texLand);
      gl.uniform1i(uG.uLand, 1);
      gl.uniform1f(uG.uRelief, globeV ? f.relief : 0);
      gl.uniform1i(uG.uShell, 0);
      gl.uniform3fv(uG.uSunE, g.sunE);
      gl.uniform3fv(uG.uMoonE, g.moonE);
      gl.uniform1f(uG.uTideK, 0.11);
      gl.uniform3fv(uG.uEyeE, eyeE);
      gl.uniform1f(uG.uTime, time);
      gl.uniform1f(uG.uTilt, f.tilt * RAD);
      gl.uniform1f(uG.uDecl, g.decl * RAD);
      gl.uniform1f(uG.uR, g.sp.r);
      gl.uniform1f(uG.uS0, 1361 * f.sun);
      gl.uniform1f(uG.uAlbedo, f.albedo);
      gl.uniform1f(uG.uTmean, f.Tmean);
      gl.uniform1f(uG.uItcz, itcz * RAD);
      gl.uniform1i(uG.uClouds, f.clouds ? 1 : 0);
      gl.uniform1i(uG.uTemp, f.temp ? 1 : 0);
      gl.uniform1i(uG.uGrid, f.grid ? 1 : 0);
      gl.uniform1i(uG.uBathy, f.bathy ? 1 : 0);
      gl.uniform1i(uG.uEnso, f.enso);
      gl.uniform1i(uG.uSST, f.ensoOn ? 1 : 0);
      gl.uniform1i(uG.uNight, globeV ? 1 : 0);
      gl.uniform2f(uG.uPlace, f.place.lon * RAD, f.place.lat * RAD);
      gl.bindVertexArray(vaoG);
      gl.drawElements(gl.TRIANGLES, idx.length, gl.UNSIGNED_INT, 0);

      // ── 입자·선
      n = 0;
      const rWind = 1.012 + (f.relief * 8800) / 6.371e6;
      if (globeV && f.atm) {
        trail += dt;
        const step = trail > 0.05;
        if (step) trail = 0;
        for (let i = 0; i < WIND_N; i++) {
          const b = i * WIND_K;
          if (step) for (let k = WIND_K - 1; k > 0; k--) {
            wLat[b + k] = wLat[b + k - 1]!;
            wLon[b + k] = wLon[b + k - 1]!;
          }
          const lat = wLat[b]!;
          const w = surfaceWind(lat, itcz, f.periodH);
          const kk = 0.55 * dt;
          wLat[b] = Math.max(-89, Math.min(89, lat + w.v * kk));
          wLon[b] = wLon[b]! + (w.u * kk) / Math.max(0.15, Math.cos(lat * RAD));
          wLife[i] = wLife[i]! - dt;
          if (wLife[i]! <= 0) spawn(i);
          const sp = Math.hypot(w.u, w.v);
          for (let k = 0; k < WIND_K; k++) {
            const a = (1 - k / WIND_K) * Math.min(1, wLife[i]! * 2) * Math.min(1, 0.25 + sp / 6);
            put(llToVec(wLat[b + k]!, wLon[b + k]!, rWind), 0.92, 0.97, 1, 0.85 * a, 2.6 - k * 0.22);
          }
        }
      } else if (globeV && f.ensoOn) {
        // 엘니뇨 보기: 적도 태평양 무역풍만 (세기가 바뀐다)
        if (!lastEnso) for (let i = 0; i < 300; i++) spawn(i, 0, -140, 22, 100);
        trail += dt;
        const step = trail > 0.05;
        if (step) trail = 0;
        const str = f.enso === 1 ? 0.3 : f.enso === -1 ? 1.6 : 1;
        for (let i = 0; i < 300; i++) {
          const b = i * WIND_K;
          if (step) for (let k = WIND_K - 1; k > 0; k--) {
            wLat[b + k] = wLat[b + k - 1]!;
            wLon[b + k] = wLon[b + k - 1]!;
          }
          const lat = wLat[b]!;
          const lon = wLon[b]!;
          // 동쪽 → 서쪽 (엘니뇨면 서쪽에서 서풍이 부는 곳도)
          const west = f.enso === 1 && ((lon % 360) + 360) % 360 < 185 ? -0.6 : 1;
          wLon[b] = lon - 7 * str * west * dt;
          wLat[b] = lat - Math.sign(lat) * 0.8 * dt;
          wLife[i] = wLife[i]! - dt;
          if (wLife[i]! <= 0) spawn(i, 0, -140, 22, 100);
          for (let k = 0; k < WIND_K; k++) put(llToVec(wLat[b + k]!, wLon[b + k]!, rWind), 0.9, 0.98, 1, 0.9 * (1 - k / WIND_K) * Math.min(1, wLife[i]! * 2), 2.7 - k * 0.22);
        }
      }
      lastEnso = globeV && f.ensoOn && !f.atm;
      if (globeV && f.ocean) {
        const showDeep = f.deep;
        for (const p of ocean.ps) {
          const path = ocean.paths[p.c]!;
          const isConv = p.c >= CURRENTS.length;
          if (isConv !== showDeep) continue;
          const L = path.acc[path.acc.length - 1]!;
          p.s += path.speed * dt;
          if (p.s > L) p.s -= L;
          const [cr, cg, cb] = path.deep ? [0.42, 0.5, 1.0] : path.warm ? [1.0, 0.45, 0.3] : [0.35, 0.72, 1.0];
          for (let k = 0; k < 7; k++) {
            const s = p.s - k * 0.32;
            if (s < 0) break;
            const [lon, lat, ex, ny] = pointAt(path.pts, path.acc, s);
            const la = lat + ex * p.off;
            const lo = lon - (ny * p.off) / Math.max(0.2, Math.cos(lat * RAD));
            const fade = Math.min(1, s / 2, (L - s) / 2);
            put(llToVec(la, lo, path.deep ? 1.003 : 1.004), cr, cg, cb, (path.deep ? 0.75 : 0.95) * (1 - k / 7) * fade, (path.deep ? 2.6 : 3.0) - k * 0.25);
          }
        }
      }
      // 이름표 (지구 위) — 화면 쪽을 향한 것만
      const toScreen = (lat: number, lon: number, r = 1.02): [number, number, number] | null => {
        const pE = llToVec(lat, lon, r);
        const w = mulM(g.M, pE);
        const wp: Vec3 = [g.center[0] + w[0] * g.S, g.center[1] + w[1] * g.S, g.center[2] + w[2] * g.S];
        const facing = (pE[0] * eyeE[0] + pE[1] * eyeE[1] + pE[2] * eyeE[2]) / (r * Math.hypot(eyeE[0], eyeE[1], eyeE[2]));
        const s = project(cf, wp, W, H);
        return s ? [s[0], s[1], facing] : null;
      };
      if (globeV && f.ocean && !f.deep) {
        const near = f.cam.dist < 2.7;
        const veryNear = f.cam.dist < 2.0;
        CURRENTS.forEach((c, i) => {
          if (c.korea ? !veryNear : !c.major && !near) return;
          const path = ocean.paths[i]!;
          const [lon, lat] = pointAt(path.pts, path.acc, path.acc[path.acc.length - 1]! * (c.major ? 0.5 : 0.45));
          const s = toScreen(lat, lon);
          if (s && s[2] > 0.45) labels.push({ key: `c${i}`, text: `${c.ko}|${c.en}`, x: s[0], y: s[1], color: c.warm ? "#FFB199" : "#A8D4FF", weight: c.major ? 1 : 0 });
        });
      }
      if (globeV && f.ocean && f.deep) {
        for (const [k, lat, lon, ko, en] of [["sink1", 63, -28, "침강 (북대서양)", "sinking (N. Atlantic)"], ["up1", 30, -160, "용승 (북태평양)", "upwelling (N. Pacific)"], ["deep", -55, 40, "차가운 심층수", "cold deep water"]] as const) {
          const s = toScreen(lat, lon);
          if (s && s[2] > 0.35) labels.push({ key: k, text: `${ko}|${en}`, x: s[0], y: s[1], color: k === "deep" ? "#B4BEFF" : "#FFD39A", weight: 1 });
        }
      }
      if (globeV && f.atm) {
        // 바람띠 이름 — 지구에서 화면 가운데를 향한 경선 위에
        const lonC = Math.atan2(eyeE[1], eyeE[0]) / RAD - 28;
        const bands: Array<[number, string, string]> = [
          [15, "북동 무역풍", "NE trades"],
          [-15, "남동 무역풍", "SE trades"],
          [45, "편서풍", "westerlies"],
          [-45, "편서풍", "westerlies"],
          [74, "극동풍", "polar easterlies"],
          [-72, "극동풍", "polar easterlies"],
        ];
        if (f.periodH > 15 && f.periodH < 38)
          bands.forEach(([lat, ko, en], i) => {
            if (W < 500 && i >= 4) return;
            const s = toScreen(lat + itcz * 0.5, lonC, rWind + 0.01);
            if (s && s[2] > 0.3) labels.push({ key: `w${i}`, text: `${ko}|${en}`, x: s[0], y: s[1], color: "#E8F1FF", weight: 1 });
          });
        const s = toScreen(itcz, lonC + 40, rWind);
        if (s && s[2] > 0.3) labels.push({ key: "itcz", text: "열대 수렴대|ITCZ", x: s[0], y: s[1], color: "#FFC7A8", weight: 0 });
      }
      if (globeV) {
        const s = toScreen(f.place.lat, f.place.lon, 1.03 + (f.relief * 2000) / 6.371e6);
        if (s && s[2] > 0.15) labels.push({ key: "place", text: "📍", x: s[0], y: s[1] - 6, color: "#FFD84D", weight: 2 });
      }
      if (moonOn) {
        const s = project(cf, moonC, W, H);
        if (s) labels.push({ key: "moon", text: "달|Moon", x: s[0], y: s[1] - 30, color: "#E5E7EB", weight: 1 });
        const ss = project(cf, [g.sW[0] * 2.6, 0, g.sW[2] * 2.6], W, H);
        if (ss) labels.push({ key: "sundir", text: "☀ 태양 쪽|☀ toward the Sun", x: ss[0], y: ss[1], color: "#FFD28A", weight: 1 });
      }

      // 공전 궤도 보기: 궤도·자전축·표지
      let lineStart = -1;
      let lineCount = 0;
      if (!globeV) {
        lineStart = n;
        const o = { e: f.e, peri: f.peri };
        const pos = (lam: number): Vec3 => {
          const nu = lam - f.peri * RAD;
          const r = (1 - o.e * o.e) / (1 + o.e * Math.cos(nu));
          const s = sunWorld(lam);
          return [-s[0] * r * ORBIT_A, 0, -s[2] * r * ORBIT_A];
        };
        const SEG = 180;
        for (let i = 0; i < SEG; i++) {
          const a = (i / SEG) * 2 * Math.PI;
          const b = ((i + 1) / SEG) * 2 * Math.PI;
          put(pos(a), 0.75, 0.82, 1, 0.55, 1);
          put(pos(b), 0.75, 0.82, 1, 0.55, 1);
        }
        // 장축 (근일점–원일점)
        put(pos(f.peri * RAD), 1, 0.85, 0.5, 0.35, 1);
        put(pos(f.peri * RAD + Math.PI), 1, 0.85, 0.5, 0.35, 1);
        // 자전축
        const ax = mulM(g.M, [0, 0, 1]);
        const L = 0.26;
        put([g.center[0] - ax[0] * L, g.center[1] - ax[1] * L, g.center[2] - ax[2] * L], 1, 0.9, 0.55, 0.9, 1);
        put([g.center[0] + ax[0] * L, g.center[1] + ax[1] * L, g.center[2] + ax[2] * L], 1, 0.9, 0.55, 0.9, 1);
        lineCount = n - lineStart;
        const marks: Array<[number, string, string, string]> = [
          [0, "춘분", "March equinox", "#BFE3FF"],
          [Math.PI / 2, "하지", "June solstice", "#FFE1A8"],
          [Math.PI, "추분", "Sept. equinox", "#BFE3FF"],
          [(3 * Math.PI) / 2, "동지", "Dec. solstice", "#C9D6FF"],
          [f.peri * RAD, "근일점", "perihelion", "#FFC2A8"],
          [f.peri * RAD + Math.PI, "원일점", "aphelion", "#FFC2A8"],
        ];
        for (const [lam, ko, en, color] of marks) {
          const p = pos(lam);
          const s = project(cf, p, W, H);
          if (s) labels.push({ key: ko, text: `${ko}|${en}`, x: s[0], y: s[1] + (ko.length === 3 ? 14 : -14), color, weight: 0 });
        }
        const ss = project(cf, [0, 0, 0], W, H);
        if (ss) labels.push({ key: "sun", text: "태양|Sun", x: ss[0], y: ss[1] + 36, color: "#FFD28A", weight: 1 });
        const es = project(cf, g.center, W, H);
        if (es) labels.push({ key: "earth", text: "지구|Earth", x: es[0], y: es[1] - 26, color: "#CFE6FF", weight: 1 });
      }

      if (n > 0) {
        gl.useProgram(pts);
        gl.bindVertexArray(vaoP);
        gl.bindBuffer(gl.ARRAY_BUFFER, vbP);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, n * FLOAT_PER_V);
        gl.uniformMatrix4fv(uP.uVP, false, cf.viewProj);
        gl.uniform1f(uP.uDpr, dpr);
        gl.uniform3fv(uP.uEye, cf.eye);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
        const pointsEnd = lineStart < 0 ? n : lineStart;
        if (pointsEnd > 0) {
          gl.uniformMatrix3fv(uP.uModel, false, g.M);
          gl.uniform3fv(uP.uC, g.center);
          gl.uniform1f(uP.uS, g.S);
          gl.uniform1i(uP.uRound, 1);
          gl.uniform1i(uP.uFade, 1);
          gl.drawArrays(gl.POINTS, 0, pointsEnd);
        }
        if (lineCount > 0) {
          gl.uniformMatrix3fv(uP.uModel, false, new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]));
          gl.uniform3fv(uP.uC, [0, 0, 0]);
          gl.uniform1f(uP.uS, 1);
          gl.uniform1i(uP.uRound, 0);
          gl.uniform1i(uP.uFade, 0);
          gl.drawArrays(gl.LINES, lineStart, lineCount);
        }
        gl.depthMask(true);
        gl.disable(gl.BLEND);
      }

      // 조석 껍질 (반투명, 마지막에)
      if (globeV && f.tide) {
        gl.useProgram(globe);
        gl.uniform1i(uG.uShell, 1);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
        gl.bindVertexArray(vaoG);
        gl.drawElements(gl.TRIANGLES, idx.length, gl.UNSIGNED_INT, 0);
        gl.depthMask(true);
        gl.disable(gl.BLEND);
        const tipE = g.moonE;
        for (const [k, sgn] of [["t1", 1], ["t2", -1]] as const) {
          const lat = Math.asin(tipE[2] * sgn) / RAD;
          const lon = Math.atan2(tipE[1] * sgn, tipE[0] * sgn) / RAD;
          const s = toScreen(lat, lon, 1.08);
          if (s && s[2] > 0.2) labels.push({ key: k, text: "만조|high tide", x: s[0], y: s[1], color: "#BDE7FF", weight: 1 });
        }
      }
      gl.bindVertexArray(null);
      return labels;
    },
    dispose() {
      alive = false;
      gl.deleteProgram(bg);
      gl.deleteProgram(globe);
      gl.deleteProgram(pts);
      gl.deleteBuffer(vbG);
      gl.deleteBuffer(ibG);
      gl.deleteBuffer(vbP);
      gl.deleteVertexArray(vaoG);
      gl.deleteVertexArray(vaoP);
      gl.deleteTexture(texLand);
      gl.deleteTexture(texElev);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}

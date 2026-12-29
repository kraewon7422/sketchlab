import { Pause, Play, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties, type ReactElement } from "react";
import { getLang, tr } from "../../i18n";
import { theme } from "../../render/theme";
import { landMask } from "../earth/geo";
import { LAND_H, LAND_W } from "../earth/landmask";
import { Note } from "../notes";
import { useOnScreen } from "../physics/ui";
import { btn, onBtn, Pills, Readout, Slide, useAutoHeight } from "../theorem/kit";
import { readState, type SimAppProps } from "../types";
import { absMag, FACTS, HALLEY, KIND, luminosity, makeCluster, makeGalaxy, moonPhase, NEAR, orbitPos, PLANETS, radec, spectralType, starColor, starRadius, SUBJECTS, wienNm, type Cloud, type GalaxyType, type LumClass, type Subject } from "./bodies";
import { camFrame, compileProgram, project, RAY_UNIFORMS, setRayUniforms, uniforms, type Cam, type CamFrame, type Vec3 } from "./gl";
import { HRDiagram } from "./HR";
import { BODY_FS, BODY_VS, NEB_FS, PTS_FS, PTS_VS } from "./shaders";
import SupernovaBox from "./SupernovaBox";
import { useDocVisible, useOrbit } from "./useOrbit";

/**
 * 천문학 — 상자 하나에 천체 하나. 태양·지구·달·화성·목성·토성(셰이더로 그린 구), 별(흑체 색 + HR도),
 * 프록시마 센타우리(섬광·행성 b·생명 가능 지대·가까운 별 지도), 성단(산개·구상 + 색–등급도), 성운(부피 광선 행진),
 * 태양계(케플러 법칙), 은하(허블 분류). 끌기 = 돌리기, 휠(누른 뒤)·두 손가락 = 확대.
 */

interface St {
  subj: Subject;
  cam: Cam;
  playing: boolean;
  speed: number;
  T: number;
  cls: LumClass;
  age: number;
  real: boolean;
  halley: boolean;
  gtype: GalaxyType;
  near: boolean;
  flare: boolean;
}

const CAM: Record<Subject, Cam> = {
  sun: { yaw: 0.3, pitch: 0.15, dist: 3.6 },
  earth: { yaw: 0.6, pitch: 0.25, dist: 3.4 },
  moon: { yaw: 0, pitch: 0, dist: 3.4 },
  mars: { yaw: 0.5, pitch: 0.3, dist: 12 },
  jupiter: { yaw: 0.4, pitch: 0.1, dist: 3.5 },
  saturn: { yaw: 0.5, pitch: 0.42, dist: 6.2 },
  star: { yaw: 0.3, pitch: 0.15, dist: 3.8 },
  hr: { yaw: 0.3, pitch: 0.15, dist: 3.8 },
  proxima: { yaw: 0.4, pitch: 0.55, dist: 22 },
  pleiades: { yaw: 0.2, pitch: 0.2, dist: 7 },
  globular: { yaw: 0.2, pitch: 0.2, dist: 7 },
  orion: { yaw: 0, pitch: 0.1, dist: 5.2 },
  ring: { yaw: 0, pitch: 0.15, dist: 5 },
  crab: { yaw: 0, pitch: 0.1, dist: 5 },
  solar: { yaw: 0.4, pitch: 0.7, dist: 12 },
  galaxy: { yaw: 0.3, pitch: 0.75, dist: 11 },
};

function initial(preset: string | undefined): St {
  const subj = (SUBJECTS as string[]).includes(preset ?? "") ? (preset as Subject) : "sun";
  return { subj, cam: { ...CAM[subj] }, playing: true, speed: subj === "solar" ? 30 : 1, T: 5772, cls: "ms", age: 7.4, real: false, halley: true, gtype: "SB", near: false, flare: true };
}
const persist = (s: St) => JSON.stringify({ ...s, playing: false });

/** 태양계 화면 거리: 실제 비율은 1 AU = 0.42, 줄인 것은 √a */
const solarR = (a: number, real: boolean) => (real ? a * 0.42 : 1.35 * Math.sqrt(a));

interface Lab {
  key: string;
  text: string;
  x: number;
  y: number;
  color: string;
  small?: boolean;
}

interface Renderer {
  draw(s: St, W: number, H: number, t: number, cloud: Cloud | null): Lab[];
  dispose(): void;
}

const BODY_KIND: Partial<Record<Subject, number>> = { sun: 0, earth: 1, moon: 2, mars: 3, jupiter: 4, saturn: 5, star: 6, hr: 6, proxima: 7 };
/** 자전 주기 (일) — 화면 자전 빠르기에만 쓴다 */
const ROT_DAYS: Partial<Record<Subject, number>> = { sun: 25.4, earth: 1, moon: 27.3, mars: 1.03, jupiter: 0.41, saturn: 0.44, star: 20, hr: 20, proxima: 83 };

function createRenderer(cv: HTMLCanvasElement): Renderer | string {
  const gl = cv.getContext("webgl2", { antialias: true, alpha: false, preserveDrawingBuffer: true });
  if (!gl) return "nogl";
  let body: WebGLProgram, neb: WebGLProgram, pts: WebGLProgram;
  try {
    body = compileProgram(gl, BODY_VS, BODY_FS);
    neb = compileProgram(gl, BODY_VS, NEB_FS);
    pts = compileProgram(gl, PTS_VS, PTS_FS);
  } catch (e) {
    return String(e instanceof Error ? e.message : e);
  }
  const uB = uniforms(gl, body, [...RAY_UNIFORMS, "uKind", "uLight", "uTime", "uRot", "uFlare", "uColor", "uLand", "uSat[0]", "uSatN", "uOrb[0]", "uOrbN", "uHZ", "uCmp"] as const);
  const uN = uniforms(gl, neb, [...RAY_UNIFORMS, "uNeb", "uTime"] as const);
  const uP = uniforms(gl, pts, ["uVP", "uDpr", "uScale", "uRotM", "uLine"] as const);
  const lm = landMask();
  const land8 = new Uint8Array(lm.length);
  for (let i = 0; i < lm.length; i++) land8[i] = lm[i]! ? 255 : 0;
  const texLand = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texLand);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, LAND_W, LAND_H, 0, gl.RED, gl.UNSIGNED_BYTE, land8);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const vao = gl.createVertexArray();
  // 점 VAO 두 개: 고정 구름(성단·은하) / 매 프레임 바뀌는 점·선
  const mkVao = (buf: WebGLBuffer | null) => {
    const v = gl.createVertexArray();
    gl.bindVertexArray(v);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 32, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 32, 24);
    gl.bindVertexArray(null);
    return v;
  };
  const vbCloud = gl.createBuffer();
  const vbDyn = gl.createBuffer();
  const vaoCloud = mkVao(vbCloud);
  const vaoDyn = mkVao(vbDyn);
  let uploaded: Cloud | null = null;
  const dyn: number[] = [];
  const lines: number[] = [];
  const P = (p: Vec3, c: Vec3, size: number, b: number) => dyn.push(p[0], p[1], p[2], c[0], c[1], c[2], size, b);
  const Ln = (a: Vec3, b: Vec3, c: Vec3, k: number) => lines.push(a[0], a[1], a[2], c[0], c[1], c[2], 1, k, b[0], b[1], b[2], c[0], c[1], c[2], 1, k);
  const I3 = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);

  return {
    draw(s, W, H, t, cloud) {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const kind = KIND[s.subj];
      // 성운은 무거워서 조금 낮은 해상도로
      const q = kind === "volume" ? 0.7 : 1;
      const cw = Math.max(1, Math.round(W * dpr * q));
      const ch = Math.max(1, Math.round(H * dpr * q));
      if (cv.width !== cw || cv.height !== ch) {
        cv.width = cw;
        cv.height = ch;
      }
      gl.viewport(0, 0, cw, ch);
      const cf: CamFrame = camFrame(s.cam, [0, 0, 0], W / H, 0.05, 600);
      const labs: Lab[] = [];
      const lab = (key: string, ko: string, en: string, p: Vec3, color = "#E5E7EB", dy = -14, small = false) => {
        const sp = project(cf, p, W, H);
        if (sp && sp[0] > -40 && sp[0] < W + 40 && sp[1] > -20 && sp[1] < H + 20) labs.push({ key, text: tr(ko, en), x: Math.max(34, Math.min(W - 34, sp[0])), y: sp[1] + dy, color, small });
      };
      const pointsMode = kind === "points" || (s.subj === "proxima" && s.near);
      if (!pointsMode && kind === "volume") {
        gl.useProgram(neb);
        setRayUniforms(gl, uN, cf, cw, ch);
        gl.uniform1i(uN.uNeb, s.subj === "orion" ? 0 : s.subj === "ring" ? 1 : 2);
        gl.uniform1f(uN.uTime, t);
        gl.bindVertexArray(vao);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      } else if (!pointsMode) {
        gl.useProgram(body);
        setRayUniforms(gl, uB, cf, cw, ch);
        gl.uniform1i(uB.uKind, BODY_KIND[s.subj] ?? 0);
        let light: Vec3 = [0.8, 0.25, 0.55];
        if (s.subj === "moon") {
          // 월령 0 = 해가 달 뒤쪽(삭), 14.8 = 해가 지구 쪽(망). 지구는 +z 방향(카메라 쪽)
          const ph = (2 * Math.PI * s.age) / 29.530589;
          light = [Math.sin(ph), 0, -Math.cos(ph)];
        }
        const ll = Math.hypot(...light);
        gl.uniform3f(uB.uLight, light[0] / ll, light[1] / ll, light[2] / ll);
        gl.uniform1f(uB.uTime, t);
        gl.uniform1f(uB.uRot, s.subj === "moon" ? 0 : (t * 0.6) / Math.sqrt(ROT_DAYS[s.subj] ?? 1));
        gl.uniform1f(uB.uFlare, s.subj === "proxima" && s.flare ? Math.max(0, Math.sin(t * 1.3) * Math.sin(t * 0.37)) : 0);
        const col = starColor(s.subj === "proxima" ? 2990 : s.T);
        gl.uniform3f(uB.uColor, col[0], col[1], col[2]);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, texLand);
        gl.uniform1i(uB.uLand, 0);
        const sats: number[] = [];
        const orbs: number[] = [];
        let hz: [number, number] = [0, 0];
        if (s.subj === "mars") {
          // 포보스 2.76 R♂ · 7.66 h, 데이모스 6.92 R♂ · 30.3 h (크기는 15배로 키움) — NASA Mars Fact Sheet
          const a1 = (t * 2 * Math.PI) / 7.66;
          const a2 = (t * 2 * Math.PI) / 30.3;
          const p1: Vec3 = [2.76 * Math.cos(a1), 0, -2.76 * Math.sin(a1)];
          const p2: Vec3 = [6.92 * Math.cos(a2), 0, -6.92 * Math.sin(a2)];
          sats.push(...p1, 0.1, ...p2, 0.07);
          orbs.push(2.76, 6.92);
          lab("phobos", "포보스", "Phobos", p1);
          lab("deimos", "데이모스", "Deimos", p2);
        }
        if (s.subj === "proxima") {
          // 프록시마 b: 0.0485 AU → 6 (별 반지름 단위로 줄임), 생명 가능 지대 약 0.042–0.082 AU (Kopparapu 2013 보수적 경계)
          const sc = 6 / 0.0485;
          const a = (t * 2 * Math.PI) / 11.19;
          const pb: Vec3 = [6 * Math.cos(a), 0, -6 * Math.sin(a)];
          sats.push(...pb, 0.32);
          orbs.push(6);
          hz = [0.042 * sc, 0.082 * sc];
          lab("pb", "프록시마 b", "Proxima b", pb, "#FFD9C2");
          lab("hz", "생명 가능 지대", "habitable zone", [0, 0, -0.09 * sc], "#86EFAC", 0, true);
        }
        const satArr = new Float32Array(12);
        satArr.set(sats);
        gl.uniform4fv(uB["uSat[0]"], satArr);
        gl.uniform1i(uB.uSatN, sats.length / 4);
        const orbArr = new Float32Array(3);
        orbArr.set(orbs);
        gl.uniform1fv(uB["uOrb[0]"], orbArr);
        gl.uniform1i(uB.uOrbN, orbs.length);
        gl.uniform2f(uB.uHZ, hz[0], hz[1]);
        let cmp = 0;
        if (s.subj === "star" || s.subj === "hr") {
          cmp = 1 / starRadius(s.T, s.cls);
          if (cmp > 2.6 || cmp < 0.04 || Math.abs(cmp - 1) < 0.1) cmp = 0;
          if (cmp > 0) {
            const sp = project(cf, [0, 0, 0], W, H);
            if (sp) labs.push({ key: "cmp", text: tr("태양 크기", "Sun's size"), x: sp[0], y: sp[1] - (cmp / (s.cam.dist * Math.tan((38 * Math.PI) / 360))) * (H / 2) - 10, color: "#FDE68A", small: true });
          }
        }
        gl.uniform1f(uB.uCmp, cmp);
        gl.bindVertexArray(vao);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      } else {
        gl.clearColor(0.008, 0.01, 0.02, 1);
        gl.clear(gl.COLOR_BUFFER_BIT);
        dyn.length = 0;
        lines.length = 0;
        let rot = I3;
        let scale = 1;
        if (s.subj === "solar") {
          P([0, 0, 0], [1, 0.8, 0.45], 26, 1.2);
          lab("sun", "태양", "Sun", [0, 0, 0], "#FFD28A", 20);
          const yr = t / 365.25;
          const orbit = (a: number, e: number, w: number, c: Vec3, b: number) => {
            const N = 160;
            let prev: Vec3 | null = null;
            for (let j = 0; j <= N; j++) {
              const E = (j / N) * 2 * Math.PI;
              const x0 = a * (Math.cos(E) - e);
              const y0 = a * Math.sqrt(1 - e * e) * Math.sin(E);
              const wr = (w * Math.PI) / 180;
              const x = x0 * Math.cos(wr) - y0 * Math.sin(wr);
              const y = x0 * Math.sin(wr) + y0 * Math.cos(wr);
              const r = Math.hypot(x, y) || 1;
              const k = solarR(r, s.real) / r;
              const p: Vec3 = [x * k, 0, -y * k];
              if (prev) Ln(prev, p, c, b);
              prev = p;
            }
          };
          PLANETS.forEach((p, i) => {
            orbit(p.a, p.e, p.w, p.c, 0.32);
            const [x, y] = orbitPos(p.a, p.e, p.w, p.T, yr, i * 0.9);
            const r = Math.hypot(x, y);
            const k = solarR(r, s.real) / r;
            const pos: Vec3 = [x * k, 0, -y * k];
            P(pos, p.c, s.real ? 6 : 5 + Math.log10(p.r) * 1.6, 1);
            if (!s.real || i >= 4 || s.cam.dist < 6) lab(`p${i}`, p.ko, p.en, pos, "#E5E7EB", -12, true);
          });
          if (s.halley) {
            const h = HALLEY;
            orbit(h.a, h.e, h.w, [0.5, 0.8, 1], 0.28);
            // 같은 시간 간격(약 3.1년)의 자리 — 케플러 제2법칙: 태양 가까이서 띄엄띄엄
            for (let j = 0; j < 24; j++) {
              const [hx, hy] = orbitPos(h.a, h.e, h.w, h.T, (j / 24) * h.T, 0);
              const rr = Math.hypot(hx, hy);
              const kk = solarR(rr, s.real) / rr;
              P([hx * kk, 0, -hy * kk], [0.5, 0.8, 1], 3.2, 0.7);
            }
            const [x, y] = orbitPos(h.a, h.e, h.w, h.T, yr, 2.8);
            const r = Math.hypot(x, y);
            const k = solarR(r, s.real) / r;
            P([x * k, 0, -y * k], [0.7, 0.95, 1], 8, 1);
            lab("halley", h.ko, h.en, [x * k, 0, -y * k], "#BDE7FF", -12, true);
          }
        } else if (s.subj === "proxima") {
          // 가까운 별 지도 — 태양 둘레 12광년 (적경·적위·거리: SIMBAD/RECONS)
          const k = 0.75;
          P([0, 0, 0], starColor(5772), 12, 1);
          lab("sun", "태양", "Sun", [0, 0, 0], "#FFD28A", 16);
          for (const n of NEAR) {
            const p = radec(n.ra, n.dec, n.d * k);
            P(p, starColor(n.T), n.T > 5000 ? 11 : 8, 1);
            lab(n.en, `${n.ko} ${n.d}`, `${n.en} ${n.d}`, p, n.en === "Proxima" ? "#FFB4A0" : "#E5E7EB", n.en === "Proxima" ? 14 : -12, true);
            Ln([0, 0, 0], p, [0.6, 0.7, 1], 0.22);
          }
        } else {
          if (cloud && cloud !== uploaded) {
            gl.bindBuffer(gl.ARRAY_BUFFER, vbCloud);
            gl.bufferData(gl.ARRAY_BUFFER, cloud.data, gl.STATIC_DRAW);
            uploaded = cloud;
          }
          const a = t * (s.subj === "galaxy" ? 0.03 : 0.02);
          rot = new Float32Array([Math.cos(a), 0, -Math.sin(a), 0, 1, 0, Math.sin(a), 0, Math.cos(a)]);
          scale = s.subj === "galaxy" ? 1.35 : s.subj === "globular" ? 0.9 : 1.1;
          if (s.subj === "galaxy" && s.gtype === "SB") {
            // 태양: 중심에서 26,000 / 50,000 ≈ 0.52 × 반지름(≈4.1)
            const p: Vec3 = [2.15 * Math.cos(2.2), 0.02, 2.15 * Math.sin(2.2)];
            P(p, [1, 0.9, 0.4], 9, 1);
            const rp: Vec3 = [Math.cos(a) * p[0] + Math.sin(a) * p[2], p[1], -Math.sin(a) * p[0] + Math.cos(a) * p[2]];
            lab("sunpos", "태양 (우리 위치)", "Sun (we are here)", rp, "#FDE68A", -12, true);
          }
        }
        gl.useProgram(pts);
        gl.uniformMatrix4fv(uP.uVP, false, cf.viewProj);
        gl.uniform1f(uP.uDpr, dpr);
        gl.uniform1f(uP.uScale, scale);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE);
        if (cloud && uploaded === cloud) {
          gl.bindVertexArray(vaoCloud);
          gl.uniformMatrix3fv(uP.uRotM, false, rot);
          gl.uniform1i(uP.uLine, 0);
          gl.drawArrays(gl.POINTS, 0, cloud.n);
        }
        const nP = dyn.length / 8;
        const nL = lines.length / 8;
        if (nP + nL > 0) {
          gl.bindVertexArray(vaoDyn);
          gl.bindBuffer(gl.ARRAY_BUFFER, vbDyn);
          gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([...dyn, ...lines]), gl.STREAM_DRAW);
          gl.uniformMatrix3fv(uP.uRotM, false, s.subj === "galaxy" ? rot : I3);
          if (nL) {
            gl.uniform1i(uP.uLine, 1);
            gl.drawArrays(gl.LINES, nP, nL);
          }
          if (nP) {
            gl.uniform1i(uP.uLine, 0);
            gl.drawArrays(gl.POINTS, 0, nP);
          }
        }
        gl.disable(gl.BLEND);
      }
      gl.bindVertexArray(null);
      return labs;
    },
    dispose() {
      gl.deleteProgram(body);
      gl.deleteProgram(neb);
      gl.deleteProgram(pts);
      gl.deleteBuffer(vbCloud);
      gl.deleteBuffer(vbDyn);
      gl.deleteTexture(texLand);
      gl.deleteVertexArray(vao);
      gl.deleteVertexArray(vaoCloud);
      gl.deleteVertexArray(vaoDyn);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}

/** 큰 수·작은 수는 ×10ⁿ 꼴로 */
function fmtNum(v: number, d = 2): string {
  if (v >= 1000 || v < 0.01) {
    const e = Math.floor(Math.log10(v));
    const m = v / Math.pow(10, e);
    const sup = String(e)
      .replace("-", "⁻")
      .replace(/\d/g, (c) => "⁰¹²³⁴⁵⁶⁷⁸⁹"[Number(c)]!);
    return `${m.toFixed(1)}×10${sup}`;
  }
  return v.toFixed(v >= 100 ? 0 : d);
}

/** 천문학 상자: 초신성은 2D 단계 그림(SupernovaBox), 나머지는 3D 천체 (AstroSky) */
export default function AstroApp(props: SimAppProps): ReactElement {
  return props.data.preset === "supernova" ? <SupernovaBox {...props} /> : <AstroSky {...props} />;
}

function AstroSky({ data, width, interactive, commit, setHeight }: SimAppProps): ReactElement {
  const rootRef = useRef<HTMLDivElement>(null);
  useAutoHeight(rootRef, setHeight);
  const hostRef = useRef<HTMLDivElement>(null);
  const labelRef = useRef<HTMLDivElement>(null);
  const load = (): St => {
    const d = initial(data.preset);
    const s = readState<St>(data, d);
    if (!(SUBJECTS as string[]).includes(s.subj)) s.subj = d.subj;
    return { ...s, cam: { ...d.cam, ...s.cam }, playing: data.state ? false : d.playing };
  };
  const S = useRef<St>(load());
  const saved = useRef(data.state ?? "");
  const [, setVer] = useState(0);
  const refresh = () => setVer((v) => v + 1);
  const [err, setErr] = useState<string | null>(null);
  const R = useRef<Renderer | null>(null);
  const dirty = useRef(true);
  const moving = useRef(0);
  const onScreen = useOnScreen(rootRef);
  const docVis = useDocVisible();
  const W = Math.max(300, Math.round(width));
  const H = Math.round(Math.min(Math.max(W * 0.7, 280), 560));
  const sizeRef = useRef({ W, H });
  sizeRef.current = { W, H };
  const cloudRef = useRef<{ key: string; c: Cloud } | null>(null);
  const getCloud = (s: St): Cloud | null => {
    if (s.subj !== "pleiades" && s.subj !== "globular" && s.subj !== "galaxy") return null;
    const key = s.subj === "galaxy" ? `g${s.gtype}` : s.subj;
    if (cloudRef.current?.key !== key) cloudRef.current = { key, c: s.subj === "galaxy" ? makeGalaxy(s.gtype) : makeCluster(s.subj === "pleiades" ? "open" : "globular") };
    return cloudRef.current.c;
  };

  useEffect(() => {
    const st = data.state ?? "";
    if (st !== saved.current) {
      S.current = { ...load(), playing: false };
      saved.current = st;
      dirty.current = true;
      refresh();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  const save = (label: string, preset?: string) => {
    const json = persist(S.current);
    if (json === saved.current && !preset) return;
    saved.current = json;
    commit(preset ? { state: json, preset } : { state: json }, label);
  };

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const cv = document.createElement("canvas");
    cv.style.cssText = "display:block;width:100%;height:100%;border-radius:12px";
    host.prepend(cv);
    const r = createRenderer(cv);
    if (typeof r === "string") {
      setErr(r === "nogl" ? tr("이 브라우저는 WebGL2를 지원하지 않아 천체를 그릴 수 없어요.", "This browser has no WebGL2, so the sky can't be drawn.") : `${tr("셰이더 오류", "Shader error")}: ${r}`);
      return () => cv.remove();
    }
    R.current = r;
    return () => {
      R.current = null;
      r.dispose();
      cv.remove();
    };
  }, []);

  useEffect(() => {
    if (!onScreen) return;
    let raf = 0;
    let last = performance.now();
    let t = 0;
    const pool: HTMLSpanElement[] = [];
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const r = R.current;
      if (!r || !docVis.current) return;
      const dt = Math.max(0, Math.min(0.05, (now - last) / 1000));
      last = now;
      const s = S.current;
      if (s.playing) t += dt * s.speed;
      // 멈춰 있으면 시점이 바뀔 때만 다시 그린다 (성운은 무겁다)
      if (!s.playing && !dirty.current && now - moving.current > 150) return;
      dirty.current = false;
      const { W: w, H: h } = sizeRef.current;
      const labs = r.draw(s, w, h, t, getCloud(s));
      const host = labelRef.current;
      if (!host) return;
      labs.forEach((l, i) => {
        let el = pool[i];
        if (!el) {
          el = document.createElement("span");
          el.style.cssText = "position:absolute;left:0;top:0;white-space:nowrap;pointer-events:none;font-weight:600;text-shadow:0 1px 3px #000,0 0 2px #000;will-change:transform";
          host.appendChild(el);
          pool[i] = el;
        }
        if (el.textContent !== l.text) el.textContent = l.text;
        el.style.display = "block";
        el.style.color = l.color;
        el.style.fontSize = l.small ? "10.5px" : "11.5px";
        el.style.transform = `translate(${Math.round(l.x)}px,${Math.round(l.y)}px) translate(-50%,-50%)`;
      });
      for (let i = labs.length; i < pool.length; i++) pool[i]!.style.display = "none";
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      for (const el of pool) el.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onScreen]);

  useEffect(() => {
    dirty.current = true;
  }, [W, H]);

  const touch = () => {
    dirty.current = true;
    moving.current = performance.now();
  };
  const set = (patch: Partial<St>, label: string | null, preset?: string) => {
    Object.assign(S.current, patch);
    touch();
    refresh();
    if (label) save(label, preset);
  };
  const s = S.current;
  const camRef = useRef<Cam>(s.cam);
  camRef.current = s.cam;
  const wide = s.subj === "solar" || s.subj === "galaxy" || s.subj === "proxima";
  const orbit = useOrbit({ host: hostRef, cam: camRef, interactive, minDist: wide ? 2 : 1.4, maxDist: s.subj === "solar" ? 60 : s.subj === "proxima" ? 40 : 18, onMove: touch, onEnd: () => save(tr("시점", "View")) });
  const switchSubj = (subj: Subject) => {
    if (subj === s.subj) return;
    set({ subj, cam: { ...CAM[subj] } }, tr("천체 바꾸기", "Change object"), subj);
  };
  const ko = getLang() === "ko";
  const row: CSSProperties = { display: "flex", flexWrap: "wrap", justifyContent: "center", alignItems: "center", gap: 6, padding: "0 8px" };
  const sliders: CSSProperties = { display: "grid", gap: 4, width: "100%", maxWidth: 420, justifySelf: "center", boxSizing: "border-box", padding: "0 8px" };

  const R0 = starRadius(s.T, s.cls);
  const L0 = luminosity(R0, s.T);
  const facts = FACTS[s.subj];
  const ph = moonPhase(s.age);
  const cloud = getCloud(s);
  const overlay: CSSProperties = { position: "absolute", right: 10, top: 8, left: 10, fontSize: 11.5, color: "#CBD5E1", textShadow: "0 1px 2px #000", pointerEvents: "none", textAlign: "right", wordBreak: "keep-all" };

  return (
    <div ref={rootRef} style={{ width: W, display: "grid", gap: 8, pointerEvents: interactive ? "auto" : "none", fontFamily: theme.font.ui, color: theme.color.ink }}>
      <div ref={hostRef} role="img" aria-label={tr("천체 — 끌어서 돌리기", "Sky object — drag to orbit")} {...orbit} style={{ position: "relative", width: W, height: H, background: "#03050a", borderRadius: 12, overflow: "hidden", touchAction: "none", cursor: interactive ? "grab" : undefined }}>
        <div ref={labelRef} style={{ position: "absolute", inset: 0, pointerEvents: "none", overflow: "hidden" }} />
        {err && <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", padding: 24, textAlign: "center", fontSize: 13, color: "#D1D5DB", wordBreak: "keep-all" }}>{err}</div>}
        {s.subj === "solar" && (
          <div style={overlay}>
            {s.real ? tr("실제 거리 비율", "True distance scale") : tr("거리는 √로 줄임", "Distances √-compressed")} · {tr("행성 크기 확대", "planets enlarged")}
          </div>
        )}
        {s.subj === "mars" && <div style={overlay}>{tr("위성 크기 15배 확대 · 거리는 실제 비율", "Moons enlarged 15× · true distances")}</div>}
        {s.subj === "proxima" && <div style={overlay}>{s.near ? tr("태양 둘레 12광년 · 숫자 = 거리(광년)", "12 ly around the Sun · numbers = light-years") : tr("별·행성 크기 확대", "Star and planet enlarged")}</div>}
      </div>

      <div style={row}>
        <button type="button" onClick={() => set({ playing: !s.playing }, null)} style={s.playing ? onBtn : btn}>
          {s.playing ? <Pause size={14} /> : <Play size={14} />} {s.playing ? tr("멈추기", "Pause") : tr("재생", "Play")}
        </button>
        <button type="button" style={btn} onClick={() => set({ cam: { ...CAM[s.subj] } }, tr("시점 처음으로", "Reset view"))}>
          <RotateCcw size={14} /> {tr("시점", "View")}
        </button>
        {s.subj === "solar" && (
          <>
            <button type="button" aria-pressed={s.real} style={s.real ? onBtn : btn} onClick={() => set({ real: !s.real, cam: { ...s.cam, dist: !s.real ? 24 : 12 } }, tr("거리 비율", "Distance scale"))}>
              {tr("실제 거리", "True distances")}
            </button>
            <button type="button" aria-pressed={s.halley} style={s.halley ? onBtn : btn} onClick={() => set({ halley: !s.halley }, tr("핼리 혜성", "Halley's Comet"))}>
              {tr("핼리 혜성", "Halley's Comet")}
            </button>
          </>
        )}
        {s.subj === "proxima" && !s.near && (
          <button type="button" aria-pressed={s.flare} style={s.flare ? onBtn : btn} onClick={() => set({ flare: !s.flare }, tr("섬광", "Flares"))}>
            {tr("섬광", "Flares")}
          </button>
        )}
      </div>
      {(s.subj === "pleiades" || s.subj === "globular") && (
        <Pills value={s.subj} style={{ marginTop: 0, padding: "0 8px" }} label={tr("성단 종류", "Cluster type")} options={[{ v: "pleiades" as Subject, label: tr("산개 성단", "Open cluster") }, { v: "globular" as Subject, label: tr("구상 성단", "Globular cluster") }]} onChange={switchSubj} />
      )}
      {(s.subj === "orion" || s.subj === "ring" || s.subj === "crab") && (
        <Pills
          value={s.subj}
          style={{ marginTop: 0, padding: "0 8px" }}
          label={tr("성운 종류", "Nebula type")}
          options={[
            { v: "orion" as Subject, label: tr("발광 성운", "Emission") },
            { v: "ring" as Subject, label: tr("행성상 성운", "Planetary") },
            { v: "crab" as Subject, label: tr("초신성 잔해", "Supernova remnant") },
          ]}
          onChange={switchSubj}
        />
      )}
      {(s.subj === "star" || s.subj === "hr") && (
        <Pills
          value={s.cls}
          style={{ marginTop: 0, padding: "0 8px" }}
          label={tr("광도 계급", "Luminosity class")}
          options={[
            { v: "ms" as LumClass, label: tr("주계열", "Main sequence") },
            { v: "giant" as LumClass, label: tr("거성", "Giant") },
            { v: "super" as LumClass, label: tr("초거성", "Supergiant") },
            { v: "wd" as LumClass, label: tr("백색 왜성", "White dwarf") },
          ]}
          onChange={(v) => set({ cls: v }, tr("광도 계급", "Luminosity class"))}
        />
      )}
      {s.subj === "galaxy" && (
        <Pills
          value={s.gtype}
          style={{ marginTop: 0, padding: "0 8px" }}
          label={tr("허블 분류", "Hubble type")}
          options={[
            { v: "E" as GalaxyType, label: tr("타원 E", "Elliptical E") },
            { v: "S" as GalaxyType, label: tr("나선 S", "Spiral S") },
            { v: "SB" as GalaxyType, label: tr("막대 나선 SB", "Barred SB") },
            { v: "Irr" as GalaxyType, label: tr("불규칙", "Irregular") },
          ]}
          onChange={(v) => set({ gtype: v }, tr("은하 종류", "Galaxy type"))}
        />
      )}
      {s.subj === "proxima" && (
        <Pills value={s.near ? 1 : 0} style={{ marginTop: 0, padding: "0 8px" }} label={tr("보기", "View")} options={[{ v: 0, label: tr("프록시마 행성계", "Proxima system") }, { v: 1, label: tr("가까운 별들", "Nearest stars") }]} onChange={(v) => set({ near: v === 1, cam: v === 1 ? { yaw: 0.6, pitch: 0.5, dist: 16 } : { ...CAM.proxima } }, tr("보기 바꾸기", "Change view"))} />
      )}

      {(s.subj === "star" || s.subj === "hr") && (
        <>
          <div style={sliders} inert={!interactive}>
            <Slide label="T" name={tr("표면 온도", "Surface temperature")} value={Math.log10(s.T)} min={Math.log10(2600)} max={Math.log10(40000)} step={0.002} show={`${Math.round(s.T / 100) * 100} K`} onSlide={(v, done) => set({ T: Math.pow(10, v) }, done ? tr("별 온도", "Star temperature") : null)} />
          </div>
          <Readout style={{ marginTop: 0, padding: "0 8px" }}>
            {tr("분광형", "Type")} <b>{spectralType(s.T)}</b> · {tr("가장 센 빛", "Peak")} <b>{Math.round(wienNm(s.T))} nm</b> · {tr("반지름", "Radius")} <b>{fmtNum(R0)} R☉</b>
            <br />
            {tr("광도", "Luminosity")} <b>{fmtNum(L0)} L☉</b> · {tr("절대 등급", "Abs. magnitude")} <b>{absMag(L0).toFixed(1).replace("-", "−")}</b>
          </Readout>
          <HRDiagram width={W - 16} T={s.T} L={L0} />
        </>
      )}
      {s.subj === "moon" && (
        <>
          <div style={sliders} inert={!interactive}>
            <Slide label={tr("월령", "age")} name={tr("월령 (일)", "Moon age (days)")} value={s.age} min={0} max={29.5} step={0.1} show={`${s.age.toFixed(1)}${tr("일", " d")}`} onSlide={(v, done) => set({ age: v }, done ? tr("월령", "Moon age") : null)} />
          </div>
          <Readout style={{ marginTop: 0, padding: "0 8px" }}>
            <b>{ko ? ph.ko : ph.en}</b> · {ko ? ph.riseKo : ph.riseEn}
          </Readout>
        </>
      )}
      {(s.subj === "solar" || s.subj === "sun" || s.subj === "jupiter" || s.subj === "saturn" || s.subj === "earth" || s.subj === "mars") && (
        <div style={sliders} inert={!interactive}>
          <Slide label="⏱" name={tr("시간 빠르기", "Time speed")} value={s.speed} min={0} max={s.subj === "solar" ? 400 : 6} step={s.subj === "solar" ? 5 : 0.1} show={s.subj === "solar" ? tr(`${s.speed}일/초`, `${s.speed} d/s`) : `×${s.speed.toFixed(1)}`} onSlide={(v, done) => set({ speed: v }, done ? tr("시간 빠르기", "Time speed") : null)} />
        </div>
      )}
      {s.subj === "solar" && (
        <>
          <div style={{ display: "grid", gridTemplateColumns: `repeat(${W >= 520 ? 4 : 2}, auto)`, justifyContent: "center", columnGap: 14, rowGap: 2, fontSize: 12, padding: "0 8px" }}>
            {PLANETS.map((p) => (
              <span key={p.en} style={{ whiteSpace: "nowrap" }}>
                {tr(p.ko, p.en)} <b style={{ fontVariantNumeric: "tabular-nums" }}>{((p.T * p.T) / (p.a * p.a * p.a)).toFixed(3)}</b>
              </span>
            ))}
          </div>
          <Readout style={{ marginTop: 0, padding: "0 8px" }}>{tr("T²/a³ (년²/AU³) — 모든 행성이 1 (케플러 제3법칙)", "T²/a³ (yr²/AU³) is 1 for every planet (Kepler's third law)")}</Readout>
        </>
      )}
      {(s.subj === "pleiades" || s.subj === "globular") && cloud && <HRDiagram width={W - 16} dots={cloud.hr} turnoff={s.subj === "globular" ? 5900 : undefined} />}

      {facts.length > 0 && (
        <div style={{ display: "grid", gridTemplateColumns: W >= 520 ? "1fr 1fr" : "1fr", columnGap: 16, rowGap: 3, fontSize: 12.5, padding: "0 12px", maxWidth: 640, justifySelf: "center", width: "100%", boxSizing: "border-box" }}>
          {facts.map((f) => (
            <div key={f.en} style={{ display: "flex", gap: 8, minWidth: 0 }}>
              <span style={{ color: theme.color.asymptote, whiteSpace: "nowrap" }}>{tr(f.ko, f.en)}</span>
              <span style={{ fontWeight: 600, wordBreak: "keep-all", overflowWrap: "anywhere", minWidth: 0 }}>{f.vEn ? tr(f.v, f.vEn) : f.v}</span>
            </div>
          ))}
        </div>
      )}

      <Note>{tr("끌기 = 돌리기 · 휠(한 번 누른 뒤)·두 손가락 = 확대", "Drag to orbit · wheel (after a click) or pinch to zoom")}</Note>
      <Note>{tr(...NOTES[s.subj])}</Note>
      <Note style={{ fontSize: 11 }}>{tr("자료: NASA 행성·태양 자료표, Gaia DR3, Harris 구상 성단 목록, Faria 외 2022 (프록시마 b). 표면 무늬는 사진이 아니라 계산으로 만든 모습이다.", "Data: NASA planetary and Sun fact sheets, Gaia DR3, Harris globular-cluster catalogue, Faria et al. 2022 (Proxima b). Surface patterns are procedural, not photographs.")}</Note>
    </div>
  );
}

const NOTES: Record<Subject, [string, string]> = {
  sun: ["태양 표면(광구)의 쌀알 무늬는 아래에서 올라오는 뜨거운 대류 세포다. 가장자리가 어두운 것(주연 감광)은 가장자리에서 더 얕고 차가운 층을 보기 때문. 흑점은 자기장이 대류를 막아 주변보다 약 1,500 K 차가운 곳, 홍염은 자기장을 따라 떠오른 플라스마다. 에너지는 핵에서 수소 핵융합으로 만든다.", "The granules on the photosphere are hot convection cells rising from below. The edge looks darker (limb darkening) because there we see shallower, cooler layers. Sunspots are about 1,500 K cooler where magnetic fields block convection; prominences are plasma lifted along magnetic loops. The energy comes from hydrogen fusion in the core."],
  earth: ["우주에서 본 지구. 바다가 70%를 덮고, 대기가 가장자리를 푸르게 감싼다. 대기·해양 순환과 계절은 '3D 지구' 상자에서 자세히 볼 수 있다.", "Earth from space. Oceans cover 70% and the atmosphere wraps the edge in blue. See the separate '3D Earth' box for winds, currents and seasons."],
  moon: ["달은 스스로 빛나지 않고 햇빛을 반사한다. 달이 지구를 도는 동안 햇빛 받는 반쪽을 보는 각도가 바뀌어 위상이 생긴다 (삭 → 초승 → 상현 → 망 → 하현 → 그믐, 29.5일). 늘 같은 면만 보이는 것은 자전 주기와 공전 주기가 같기 때문이다 (동주기 자전).", "The Moon shines by reflected sunlight. As it orbits, we see more or less of its sunlit half, giving the phases (new → crescent → first quarter → full → last quarter, 29.5 days). We always see the same face because its spin and orbit take the same time (tidal locking)."],
  mars: ["화성은 산화철 때문에 붉다. 태양계에서 가장 높은 화산 올림푸스 산과 가장 긴 협곡 마리너스 협곡, 물과 이산화 탄소 얼음으로 된 극관이 있다. 위성 포보스와 데이모스는 감자 모양의 작은 바위다.", "Mars is red from iron oxide. It has the tallest volcano in the solar system (Olympus Mons), the longest canyon (Valles Marineris) and polar caps of water and CO₂ ice. Its moons Phobos and Deimos are small, potato-shaped rocks."],
  jupiter: ["목성은 수소·헬륨 기체 행성이다. 빠른 자전(10시간)이 구름을 밝은 대와 어두운 띠로 늘이고, 대적점은 수백 년 넘게 이어지는 거대한 고기압 폭풍이다.", "Jupiter is a hydrogen–helium giant. Its fast 10-hour spin stretches the clouds into light zones and dark belts; the Great Red Spot is a giant high-pressure storm that has lasted for centuries."],
  saturn: ["토성 고리는 얼음과 바위 조각 수십억 개로 되어 있고, 지름은 27만 km지만 두께는 수십 m뿐이다. 카시니 간극은 위성 미마스의 중력 공명이 만든 빈틈이다. 토성은 밀도가 물보다 작다.", "Saturn's rings are billions of ice and rock pieces: 270,000 km across but only tens of metres thick. The Cassini Division is a gap cleared by a resonance with the moon Mimas. Saturn is less dense than water."],
  star: ["별의 색은 표면 온도로 정해진다 (흑체 복사). 뜨거우면 푸르고 차가우면 붉다. 가장 센 빛의 파장은 λ = 2.9×10⁻³/T (빈의 법칙), 광도는 L = 4πR²σT⁴ (슈테판–볼츠만 법칙). 같은 온도라도 반지름이 크면(거성) 훨씬 밝다. 점선 원은 태양 크기다.", "A star's colour is set by its surface temperature (blackbody radiation): hot is blue, cool is red. Peak wavelength λ = 2.9×10⁻³/T (Wien), luminosity L = 4πR²σT⁴ (Stefan–Boltzmann). At the same temperature a bigger star (a giant) is far brighter. The dashed circle is the Sun's size."],
  hr: ["HR도: 별의 90%는 주계열(수소를 태우는 시기)에 있다. 뜨거운 주계열 별일수록 무겁고 밝고 짧게 산다. 수소를 다 쓰면 거성·초거성이 되고, 태양 같은 별은 마지막에 백색 왜성이 된다.", "HR diagram: about 90% of stars sit on the main sequence, burning hydrogen. Hotter main-sequence stars are heavier, brighter and shorter-lived. When hydrogen runs out they swell into giants or supergiants; Sun-like stars end as white dwarfs."],
  proxima: ["프록시마 센타우리는 알파 센타우리 A·B와 삼중성을 이루는 작은 적색 왜성으로, 가끔 큰 섬광을 터뜨린다. 행성 b는 별에 아주 가까워(0.05 AU) 11일 만에 한 바퀴 돌지만, 별이 어두워서 액체 물이 있을 수 있는 '생명 가능 지대' 안에 있다. 빛으로도 4.24년 걸린다.", "Proxima Centauri is a small red dwarf in a triple system with Alpha Centauri A and B, and it throws out big flares. Planet b orbits very close (0.05 AU, 11 days), but the star is so dim that this is inside the habitable zone, where liquid water could exist. Its light takes 4.24 years to reach us."],
  pleiades: ["산개 성단은 같은 구름에서 함께 태어난 젊은 별 수백~수천 개다. 플레이아데스는 1억 살쯤이라 뜨겁고 푸른 B형 별이 아직 살아 있다. 아래 색–등급도에서 주계열이 위쪽 끝까지 이어진다.", "An open cluster is a few hundred to a few thousand young stars born together. The Pleiades is about 100 million years old, so hot blue B stars still shine; in the diagram below the main sequence reaches all the way up."],
  globular: ["구상 성단은 수십만 개의 늙은 별이 공 모양으로 모인 것으로, 은하 헤일로에 있다. 120억 년이 지나 무거운 별은 이미 거성이 되어서, 색–등급도에서 주계열이 전향점에서 꺾이고 붉은 거성 가지가 보인다. 전향점의 높이로 나이를 잰다.", "A globular cluster is a ball of hundreds of thousands of old stars in the galactic halo. After 12 billion years the heavy stars have become giants, so the main sequence bends off at the turnoff and a red-giant branch appears. The turnoff's height gives the cluster's age."],
  orion: ["발광 성운: 가운데 뜨거운 어린 별(사다리꼴 성단)의 자외선이 수소 기체를 이온화해 빛나게 한다. 빨강은 수소 Hα(656 nm), 청록은 산소 [O III](501 nm). 별이 태어나는 곳이다.", "Emission nebula: ultraviolet light from hot young stars at the centre (the Trapezium) ionises the hydrogen gas and makes it glow. Red is hydrogen-alpha (656 nm), teal is oxygen [O III] (501 nm). This is where stars are born."],
  ring: ["행성상 성운: 태양 정도 질량의 별이 마지막에 바깥 껍질을 부드럽게 내뿜은 것이다. 가운데에는 뜨거운 핵이 백색 왜성으로 남는다. 이름과 달리 행성과는 관계없다 (옛 망원경에서 행성처럼 둥글게 보였을 뿐).", "Planetary nebula: the outer layers a Sun-like star gently puffs off at the end of its life. The hot core is left as a white dwarf in the middle. Despite the name it has nothing to do with planets; old telescopes just showed a round, planet-like disc."],
  crab: ["초신성 잔해: 무거운 별이 1054년에 폭발하고 남은 구름이다 (낮에도 보였다는 기록이 있다). 가운데 중성자별(펄서)이 1초에 30번 돌며 빛을 낸다. 폭발 과정 자체는 천문학의 ‘초신성’ 상자에서 볼 수 있다.", "Supernova remnant: the debris of a massive star that exploded in 1054 (records say it was visible in daylight). A neutron star (pulsar) at the centre spins 30 times a second. The explosion itself is in the Astronomy \u201cSupernova\u201d box."],
  solar: ["케플러 제1법칙: 행성은 태양을 한 초점으로 하는 타원 궤도를 돈다. 제2법칙: 같은 시간에 같은 넓이를 쓸고 지나간다. 핼리 혜성의 점(같은 시간 간격)이 태양 가까이서 띄엄띄엄, 멀리서 촘촘한 까닭이다. 제3법칙: T² ∝ a³ (표의 값이 모두 1).", "Kepler's first law: planets move on ellipses with the Sun at one focus. Second: equal areas in equal times, which is why Halley's dots (equal time steps) spread out near the Sun and bunch up far away. Third: T² ∝ a³ (every value in the table is 1)."],
  galaxy: ["허블 분류: 타원 은하(E, 늙은 붉은 별, 기체 적음), 나선 은하(S, 팔에서 별이 태어나 푸른 별과 분홍 HII 영역), 막대 나선 은하(SB, 우리은하), 불규칙 은하(Irr, 마젤란 구름). 태양은 우리은하 중심에서 약 26,000광년 떨어져 2억 3천만 년에 한 바퀴 돈다.", "Hubble types: elliptical (E, old red stars, little gas), spiral (S, star birth in the arms: blue stars and pink HII regions), barred spiral (SB, like the Milky Way) and irregular (Irr, like the Magellanic Clouds). The Sun sits about 26,000 light-years from the centre and takes 230 million years per lap."],
};

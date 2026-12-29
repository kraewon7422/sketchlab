import { useEffect, useRef, useState, type ReactElement } from "react";
import { tr } from "../../../i18n";
import { Pause, Play, RotateCcw, Trash2 } from "lucide-react";
import { btn, MONO, onBtn } from "../../../render/figureKit";
import { theme } from "../../../render/theme";
import { FLUIDS, type Body, type FluidPreset } from "./pbf";
import { selectPill } from "../ui";
import { FluidRenderer, type Ball } from "./ssfr";
import { BX, BY, BZ, PR, SimHost, type Scene } from "./simHost";

/**
 * 3D 유체 상자 — PBF 입자(웹 작업자에서 계산)를 화면 공간 유체 그리기로 매끈한 물처럼 그린다.
 *   끌기: 돌려 보기 · 흔들기(상자를 끌면 그만큼 가속 → 출렁) · 장애물 놓기(바닥 고정 구) · 물체 놓기(뜨거나 가라앉는 공)
 *   물체를 누르면 고르기 → 지우기 단추 / Delete 키. 모두 지우기.
 *   장면: 둑 무너짐 · 물방울 · 출렁이는 그릇 · 두 기둥 충돌 · 잔잔한 수조. 유체: 물·기름·꿀·용암 (실제 밀도·점성 표시)
 *   저장하는 것: 유체 종류·장면·시점·기울기·장애물·물체를 떨어뜨린 자리와 재료 (입자 위치는 저장하지 않고 장면에서 다시 만든다)
 */

type Mode = "orbit" | "shake" | "ball" | "body";
type MatKey = "wood" | "ice" | "plastic" | "iron";
interface SavedBody {
  x: number;
  z: number;
  r: number;
  rho: number;
}
export interface F3State {
  fluid: FluidPreset["key"];
  scene: Scene;
  yaw: number;
  pitch: number;
  tilt: number;
  balls: { x: number; z: number; r: number }[];
  /** 떨어뜨린 물체 (떨어뜨린 자리 · 반지름 · 밀도) — 처음부터 하면 같은 자리에서 다시 떨어진다 */
  bodies?: SavedBody[];
  /** 물체 놓기 재료 */
  mat?: MatKey;
}
export const F3_DEFAULT: F3State = {
  fluid: "water",
  scene: "dam",
  yaw: -0.55,
  pitch: 0.42,
  tilt: 0,
  balls: [],
};

/** 물체 재료 — 밀도 (kg/m³) 와 색 */
const MATS: { key: MatKey; ko: string; en: string; rho: number; color: [number, number, number] }[] = [
  { key: "wood", ko: "나무", en: "Wood", rho: 600, color: [0.76, 0.55, 0.3] },
  { key: "ice", ko: "얼음", en: "Ice", rho: 920, color: [0.8, 0.93, 0.99] },
  { key: "plastic", ko: "플라스틱", en: "Plastic", rho: 1200, color: [0.9, 0.32, 0.26] },
  { key: "iron", ko: "쇠", en: "Iron", rho: 7800, color: [0.4, 0.43, 0.48] },
];
const matOf = (rho: number) => MATS.reduce((a, m) => (Math.abs(m.rho - rho) < Math.abs(a.rho - rho) ? m : a), MATS[0]!);
const BODY_R = 0.055;
const DROP_Y = 0.56;
const MAX_BODIES = 8;

/** 유체마다 그리기 값: 빛깔별 흡수(맑기)·불투명도 */
const LOOK: Record<FluidPreset["key"], { clarity: number; opac: number; foam: number }> = {
  water: { clarity: 4, opac: 1.3, foam: 0.5 },
  oil: { clarity: 12, opac: 12, foam: 0.05 },
  honey: { clarity: 26, opac: 35, foam: 0.05 },
  lava: { clarity: 40, opac: 90, foam: 0 },
};

// ───── 작은 행렬 도구 (열 우선)
function persp(fov: number, asp: number, n: number, fa: number): Float32Array {
  const t = 1 / Math.tan(fov / 2);
  return new Float32Array([t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (fa + n) / (n - fa), -1, 0, 0, (2 * fa * n) / (n - fa), 0]);
}
function mul(a: Float32Array, b: Float32Array): Float32Array {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] = o[c * 4 + r]! + a[k * 4 + r]! * b[c * 4 + k]!;
  return o;
}
/** 상자 가운데를 바라보는 궤도 카메라: view 행렬 + 카메라 위치 */
function orbit(yaw: number, pitch: number, dist: number): { view: Float32Array; eye: [number, number, number] } {
  const cx = BX / 2;
  const cy = BY * 0.38;
  const cz = BZ / 2;
  const ex = cx + dist * Math.cos(pitch) * Math.sin(yaw);
  const ey = cy + dist * Math.sin(pitch);
  const ez = cz + dist * Math.cos(pitch) * Math.cos(yaw);
  let fx = cx - ex;
  let fy = cy - ey;
  let fz = cz - ez;
  const fl = Math.hypot(fx, fy, fz);
  fx /= fl;
  fy /= fl;
  fz /= fl;
  // 오른쪽 = f × up
  let rx = -fz;
  let rz = fx;
  const rl = Math.hypot(rx, rz) || 1;
  rx /= rl;
  rz /= rl;
  const ry = 0;
  const ux = ry * fz - rz * fy;
  const uy = rz * fx - rx * fz;
  const uz = rx * fy - ry * fx;
  const view = new Float32Array([rx, ux, -fx, 0, ry, uy, -fy, 0, rz, uz, -fz, 0, -(rx * ex + ry * ey + rz * ez), -(ux * ex + uy * ey + uz * ez), fx * ex + fy * ey + fz * ez, 1]);
  return { view, eye: [ex, ey, ez] };
}

/** figureKit의 알약 단추 그대로 (고른 것만 파랑) */
const pill = (on: boolean): React.CSSProperties => (on ? onBtn : btn);
/** 단추 줄 — 가운데 · 줄바꿈 */
const rowCss: React.CSSProperties = { display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center", justifyContent: "center" };

type Sel = { k: "ball"; i: number } | { k: "body"; id: number } | null;

export default function Fluid3D({
  width,
  height,
  interactive,
  saved,
  save,
}: {
  width: number;
  height: number;
  interactive: boolean;
  saved: F3State | undefined;
  save: (s: F3State, label: string) => void;
}): ReactElement {
  const [st, setSt] = useState<F3State>(() => ({ ...F3_DEFAULT, ...(saved ?? {}) }));
  const cur = useRef(st);
  cur.current = st;
  const [mode, setMode] = useState<Mode>("orbit");
  const [playing, setPlaying] = useState(true);
  const playRef = useRef(playing);
  playRef.current = playing;
  const [info, setInfo] = useState({ n: 0, fps: 0, ms: 0 });
  const [err, setErr] = useState<string | null>(null);
  const [sel, setSel] = useState<Sel>(null);
  const selRef = useRef<Sel>(null);
  selRef.current = sel;
  const [, bump] = useState(0);
  const host = useRef<HTMLDivElement>(null);
  const sim = useRef<SimHost | null>(null);
  /** 저장한 물체 순서 ↔ 작업자 속 물체 번호 */
  const liveIds = useRef<number[]>([]);
  const nextId = useRef(1);
  const camRef = useRef({ yaw: st.yaw, pitch: st.pitch });
  const shake = useRef({ ax: 0, az: 0, t: 0 });
  const geomRef = useRef<{ proj: Float32Array; view: Float32Array; W: number; H: number } | null>(null);

  const fluid = FLUIDS.find((f) => f.key === st.fluid) ?? FLUIDS[0]!;
  const mat = MATS.find((m) => m.key === (st.mat ?? "wood")) ?? MATS[0]!;
  // 조작 줄 높이를 재서 나머지를 상자에 준다 (폰에서는 줄이 여러 개로 접힌다)
  const ctrl = useRef<HTMLDivElement>(null);
  const [ctrlH, setCtrlH] = useState(78);
  useEffect(() => {
    const el = ctrl.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setCtrlH(Math.ceil(el.offsetHeight) + 6)); // 노트 확대·축소와 무관한 실제 높이
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const W = Math.max(260, width);
  const H = Math.max(200, height - ctrlH);
  const sizeRef = useRef({ W, H });
  const [gen, setGen] = useState(0);
  sizeRef.current = { W, H };

  const commit = (patch: Partial<F3State>, label: string) => {
    const next = { ...cur.current, ...patch };
    cur.current = next;
    setSt(next);
    save(next, label);
  };

  const sphereList = (balls: F3State["balls"]) => balls.map((b) => ({ x: b.x, y: b.r * 0.55, z: b.z, r: b.r }));
  /** 저장한 물체들을 처음 자리에서 다시 떨어뜨린다 */
  const dropSaved = (h: SimHost) => {
    h.send({ k: "clearBodies" });
    liveIds.current = (cur.current.bodies ?? []).map((b) => {
      const id = nextId.current++;
      h.send({ k: "addBody", id, x: b.x, y: DROP_Y, z: b.z, r: b.r, rho: b.rho });
      return id;
    });
  };
  const restart = () => {
    const h = sim.current;
    if (!h) return;
    h.send({ k: "scene", scene: cur.current.scene });
    dropSaved(h);
    shake.current.t = 0;
  };

  // 계산기 (작업자) — 상자가 있는 동안 하나
  useEffect(() => {
    const h = new SimHost();
    sim.current = h;
    const s = cur.current;
    h.send({ k: "fluid", key: s.fluid });
    h.send({ k: "tilt", v: s.tilt });
    h.send({ k: "spheres", list: sphereList(s.balls) });
    h.send({ k: "scene", scene: s.scene });
    dropSaved(h);
    return () => {
      h.dispose();
      sim.current = null;
    };
  }, []);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    setSel(null);
    restart();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [st.scene]);
  useEffect(() => {
    sim.current?.send({ k: "fluid", key: st.fluid });
  }, [st.fluid]);
  useEffect(() => {
    sim.current?.send({ k: "spheres", list: sphereList(st.balls) });
  }, [st.balls]);
  useEffect(() => {
    sim.current?.send({ k: "tilt", v: st.tilt });
  }, [st.tilt]);

  // WebGL — 캔버스는 effect 안에서 만들고 정리 때 지운다 (StrictMode 재마운트에서 잃은 컨텍스트를 다시 쓰지 않게)
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const cv = document.createElement("canvas");
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    // 크기가 바뀌면 캔버스만 다시 맞춘다 (높이 손잡이를 끄는 동안 셰이더를 매번 새로 만들지 않게)
    const fit = () => {
      const { W, H } = sizeRef.current;
      const pw = Math.round(W * dpr);
      const ph = Math.round(H * dpr);
      if (cv.width !== pw || cv.height !== ph) {
        cv.width = pw;
        cv.height = ph;
        cv.style.cssText = `width:${W}px;height:${H}px;display:block`;
      }
    };
    fit();
    el.appendChild(cv);
    const gl = cv.getContext("webgl2", { antialias: true });
    // 컨텍스트를 잃으면(휴대폰·상자가 많을 때) 새 캔버스로 다시 만든다
    const onLost = (e: Event) => {
      e.preventDefault();
      setTimeout(() => setGen((g) => g + 1), 300);
    };
    cv.addEventListener("webglcontextlost", onLost);
    if (!gl) {
      setErr(tr("이 브라우저는 WebGL2를 지원하지 않아 3D 유체를 보여 줄 수 없어요", "This browser doesn't support WebGL2, so the 3D fluid can't be shown"));
      el.removeChild(cv);
      return;
    }
    // 상자 모서리 + 바닥 격자
    const lines: number[] = [];
    const E = [
      [0, 0, 0, BX, 0, 0],
      [0, 0, BZ, BX, 0, BZ],
      [0, 0, 0, 0, 0, BZ],
      [BX, 0, 0, BX, 0, BZ],
      [0, BY, 0, BX, BY, 0],
      [0, BY, BZ, BX, BY, BZ],
      [0, BY, 0, 0, BY, BZ],
      [BX, BY, 0, BX, BY, BZ],
      [0, 0, 0, 0, BY, 0],
      [BX, 0, 0, BX, BY, 0],
      [0, 0, BZ, 0, BY, BZ],
      [BX, 0, BZ, BX, BY, BZ],
    ];
    for (const e of E) lines.push(...e);
    const nEdge = lines.length / 3;
    for (let g = 0.1; g < BX - 1e-6; g += 0.1) lines.push(g, 0, 0, g, 0, BZ);
    for (let g = 0.1; g < BZ - 1e-6; g += 0.1) lines.push(0, 0, g, BX, 0, g);
    const nLine = lines.length / 3;
    let R: FluidRenderer;
    try {
      R = new FluidRenderer(gl, new Float32Array(lines));
    } catch (e) {
      setErr(String(e));
      el.removeChild(cv);
      return;
    }
    let raf = 0;
    let last = performance.now();
    let frames = 0;
    let fpsT = last;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const h = sim.current;
      if (!h) return;
      const dt = Math.max(0, Math.min(0.05, (now - last) / 1000));
      last = now;
      fit();
      let ax = 0;
      if (playRef.current) {
        // 출렁이는 그릇 장면: 그릇이 저절로 좌우로 흔들린다
        if (cur.current.scene === "slosh") {
          shake.current.t += dt;
          ax = 4.2 * Math.sin(shake.current.t * 3.1);
        } else ax = shake.current.ax;
        shake.current.ax *= 0.9;
        shake.current.az *= 0.9;
      }
      h.tick(dt, ax, playRef.current ? shake.current.az : 0, playRef.current);
      const fr = h.frame;
      // 그리기
      const asp = cv.width / cv.height;
      const proj = persp(0.75, asp, 0.05, 10);
      const { view } = orbit(camRef.current.yaw, camRef.current.pitch, 1.75);
      geomRef.current = { proj, view, W: sizeRef.current.W, H: sizeRef.current.H };
      const fl = FLUIDS.find((q) => q.key === cur.current.fluid) ?? FLUIDS[0]!;
      const look = LOOK[fl.key];
      const s = selRef.current;
      const balls: Ball[] = cur.current.balls.map((b, i) => ({ x: b.x, y: b.r * 0.55, z: b.z, r: b.r, sel: s?.k === "ball" && s.i === i }));
      for (const b of fr.bodies) balls.push({ x: b.x, y: b.y, z: b.z, r: b.r, color: matOf(b.rho).color, sel: s?.k === "body" && s.id === b.id });
      R.render(
        {
          proj,
          view,
          mvp: mul(proj, view),
          tanH: Math.tan(0.375),
          pos: fr.pos,
          spd: fr.spd,
          n: fr.n,
          rad: PR * 1.8,
          color: fl.color,
          foam: look.foam,
          clarity: look.clarity,
          opac: look.opac,
          spheres: balls,
          lines: [
            { start: 0, count: nEdge, color: [0.1, 0.1, 0.1, 0.85] },
            { start: nEdge, count: nLine - nEdge, color: [0.82, 0.84, 0.87, 1] },
          ],
        },
        cv.width,
        cv.height,
        1 / dpr, // 흐림은 CSS 픽셀 해상도로 (폰에서 4배 덜 든다)
      );
      frames++;
      if (now - fpsT > 600) {
        setInfo({ n: fr.n, fps: Math.round((frames * 1000) / (now - fpsT)), ms: fr.ms });
        frames = 0;
        fpsT = now;
      }
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      cv.removeEventListener("webglcontextlost", onLost);
      if (!gl.isContextLost()) R.dispose();
      gl.getExtension("WEBGL_lose_context")?.loseContext();
      el.removeChild(cv);
    };
  }, [gen]);

  // ───── 화면 점 → 세계 광선
  const ray = (sx: number, sy: number): { o: [number, number, number]; d: [number, number, number] } | null => {
    const g = geomRef.current;
    if (!g) return null;
    const nx = (sx / g.W) * 2 - 1;
    const ny = 1 - (sy / g.H) * 2;
    const { view, eye } = orbit(camRef.current.yaw, camRef.current.pitch, 1.75);
    const t = 1 / g.proj[5]!;
    const asp = g.W / g.H;
    // 카메라 좌표의 광선 → 세계 (view 의 회전은 직교 → 전치가 역)
    const cx = nx * t * asp;
    const cy = ny * t;
    return {
      o: eye,
      d: [view[0]! * cx + view[1]! * cy - view[2]!, view[4]! * cx + view[5]! * cy - view[6]!, view[8]! * cx + view[9]! * cy - view[10]!],
    };
  };
  /** 화면 점 → 높이 y0 평면 위 점 */
  const floorHit = (sx: number, sy: number, y0: number): [number, number] | null => {
    const r = ray(sx, sy);
    if (!r || Math.abs(r.d[1]) < 1e-6) return null;
    const k = (y0 - r.o[1]) / r.d[1];
    if (k <= 0) return null;
    return [r.o[0] + r.d[0] * k, r.o[2] + r.d[2] * k];
  };
  /** 화면 점 아래 가장 가까운 장애물·물체 */
  const pick = (sx: number, sy: number): Sel => {
    const r = ray(sx, sy);
    if (!r) return null;
    const dl = Math.hypot(...r.d);
    const d = r.d.map((q) => q / dl) as [number, number, number];
    let best = Infinity;
    let hit: Sel = null;
    const test = (x: number, y: number, z: number, rad: number, s: Sel) => {
      const ox = r.o[0] - x;
      const oy = r.o[1] - y;
      const oz = r.o[2] - z;
      const b = ox * d[0] + oy * d[1] + oz * d[2];
      const c = ox * ox + oy * oy + oz * oz - (rad * 1.15) ** 2; // 조금 넉넉히 (손가락)
      const disc = b * b - c;
      if (disc < 0) return;
      const tt = -b - Math.sqrt(disc);
      if (tt > 0 && tt < best) {
        best = tt;
        hit = s;
      }
    };
    cur.current.balls.forEach((b, i) => test(b.x, b.r * 0.55, b.z, b.r, { k: "ball", i }));
    for (const b of sim.current?.frame.bodies ?? []) test(b.x, b.y, b.z, b.r, { k: "body", id: b.id });
    return hit;
  };

  const removeSelected = () => {
    const s = selRef.current;
    if (!s) return;
    if (s.k === "ball") commit({ balls: cur.current.balls.filter((_, i) => i !== s.i) }, tr("장애물 지우기", "Delete obstacle"));
    else {
      sim.current?.send({ k: "removeBody", id: s.id });
      const idx = liveIds.current.indexOf(s.id);
      if (idx >= 0) {
        liveIds.current = liveIds.current.filter((_, i) => i !== idx);
        commit({ bodies: (cur.current.bodies ?? []).filter((_, i) => i !== idx) }, tr("물체 지우기", "Delete object"));
      }
    }
    setSel(null);
  };
  const clearAll = () => {
    sim.current?.send({ k: "clearBodies" });
    liveIds.current = [];
    setSel(null);
    commit({ balls: [], bodies: [] }, tr("장애물·물체 모두 지우기", "Clear obstacles and objects"));
  };

  // ───── 끌기
  const drag = useRef<{ x: number; y: number; t: number; sx: number; sy: number; moved: boolean } | null>(null);
  const localXY = (e: React.PointerEvent): [number, number] => {
    const r = e.currentTarget.getBoundingClientRect();
    // 노트 확대(zoom)가 있으면 화면 px ≠ CSS px
    const kz = r.width > 0 ? r.width / sizeRef.current.W : 1;
    return [(e.clientX - r.left) / kz, (e.clientY - r.top) / kz];
  };
  const onDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!interactive) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    e.currentTarget.focus({ preventScroll: true });
    const [sx, sy] = localXY(e);
    if (mode === "ball" || mode === "body") {
      const hit = pick(sx, sy);
      if (hit) {
        setSel(hit);
        return;
      }
      const p = floorHit(sx, sy, 0.04);
      const m = 0.07;
      if (!p || p[0] < m || p[0] > BX - m || p[1] < m || p[1] > BZ - m) return;
      if (mode === "ball" && cur.current.balls.length < 6) {
        commit({ balls: [...cur.current.balls, { x: p[0], z: p[1], r: 0.075 }] }, tr("장애물 놓기", "Place obstacle"));
        setSel({ k: "ball", i: cur.current.balls.length - 1 });
      } else if (mode === "body" && liveIds.current.length < MAX_BODIES) {
        const id = nextId.current++;
        sim.current?.send({ k: "addBody", id, x: p[0], y: DROP_Y, z: p[1], r: BODY_R, rho: mat.rho });
        liveIds.current = [...liveIds.current, id];
        commit({ bodies: [...(cur.current.bodies ?? []), { x: p[0], z: p[1], r: BODY_R, rho: mat.rho }] }, tr("물체 놓기", "Drop object"));
        setSel({ k: "body", id });
      }
      return;
    }
    drag.current = { x: e.clientX, y: e.clientY, t: performance.now(), sx, sy, moved: false };
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    const now = performance.now();
    const dtt = Math.max(8, now - d.t) / 1000;
    if (!d.moved) {
      const [lx, ly] = localXY(e);
      d.moved = Math.hypot(lx - d.sx, ly - d.sy) > 4;
    }
    d.x = e.clientX;
    d.y = e.clientY;
    d.t = now;
    if (mode === "orbit") {
      camRef.current.yaw -= dx * 0.008;
      camRef.current.pitch = Math.max(0.05, Math.min(1.35, camRef.current.pitch + dy * 0.006));
    } else {
      // 화면에서 끈 방향 → 상자 바닥 평면의 가속 (카메라 방향 기준)
      const yaw = camRef.current.yaw;
      const s = 0.0016 / dtt / dtt;
      shake.current.ax = Math.max(-40, Math.min(40, (dx * Math.cos(yaw) + dy * Math.sin(yaw) * 0.6) * s * 0.02));
      shake.current.az = Math.max(-40, Math.min(40, (-dx * Math.sin(yaw) + dy * Math.cos(yaw) * 0.6) * s * 0.02));
    }
  };
  const onUp = () => {
    const d = drag.current;
    if (d && !d.moved) setSel(pick(d.sx, d.sy)); // 누르기만 했으면 고르기 (빈 곳이면 고르기 풀기)
    else if (d && mode === "orbit") commit({ yaw: camRef.current.yaw, pitch: camRef.current.pitch }, tr("돌려 보기", "Rotate view"));
    drag.current = null;
  };
  const onKey = (e: React.KeyboardEvent) => {
    if ((e.key === "Delete" || e.key === "Backspace") && selRef.current) {
      // 상자(그림) 자체가 지워지지 않게 여기서 멈춘다
      e.preventDefault();
      e.stopPropagation();
      removeSelected();
    } else if (e.key === "Escape" && selRef.current) {
      e.stopPropagation();
      setSel(null);
    }
  };

  // 고른 물체 읽기 (잠긴 비율 vs 밀도 비) — 0.3 초마다 다시 그린다
  useEffect(() => {
    if (sel?.k !== "body") return;
    const id = setInterval(() => bump((n) => n + 1), 300);
    return () => clearInterval(id);
  }, [sel]);
  const selBody: Body | undefined = sel?.k === "body" ? sim.current?.frame.bodies.find((b) => b.id === sel.id) : undefined;

  const modes: [Mode, string][] = [
    ["orbit", tr("돌려 보기", "Rotate")],
    ["shake", tr("흔들기", "Shake")],
    ["ball", tr("장애물", "Obstacle")],
    ["body", tr("물체 놓기", "Drop object")],
  ];
  const scenes: [Scene, string][] = [
    ["dam", tr("둑 무너짐", "Dam break")],
    ["drop", tr("물방울", "Drop")],
    ["slosh", tr("출렁이는 그릇", "Sloshing tank")],
    ["double", tr("두 물기둥", "Two columns")],
    ["pool", tr("잔잔한 수조", "Calm pool")],
  ];
  const nObj = st.balls.length + (st.bodies?.length ?? 0);
  return (
    <div style={{ width: W, display: "grid", gap: 6 }}>
      <div ref={ctrl} style={{ display: "grid", gap: 6 }}>
        <div style={rowCss}>
          {FLUIDS.map((f) => (
            <button key={f.key} type="button" style={pill(st.fluid === f.key)} onClick={() => commit({ fluid: f.key }, tr("유체 바꾸기", "Change fluid"))}>
              <span style={{ display: "inline-block", width: 9, height: 9, borderRadius: 9, marginRight: 5, background: `rgb(${f.color.map((c) => Math.round(c * 255)).join(",")})` }} />
              {tr(f.ko, f.en)}
            </button>
          ))}
          {/* 장면 — 알약 여러 개 대신 고르기 하나 (좁은 상자에서도 짧게) */}
          <select aria-label={tr("장면", "Scene")} value={st.scene} onChange={(e) => commit({ scene: e.target.value as Scene }, tr("장면 바꾸기", "Change scene"))} style={selectPill}>
            {scenes.map(([k, name]) => (
              <option key={k} value={k}>
                {name}
              </option>
            ))}
          </select>
        </div>
        <div style={rowCss}>
          <button type="button" style={pill(playing)} aria-label={playing ? tr("멈춤", "Pause") : tr("재생", "Play")} onClick={() => setPlaying((p) => !p)}>
            {playing ? <Pause size={14} /> : <Play size={14} />}
            {playing ? tr("멈춤", "Pause") : tr("재생", "Play")}
          </button>
          <button type="button" style={pill(false)} onClick={restart}>
            <RotateCcw size={13} />
            {tr("처음부터", "Restart")}
          </button>
          {modes.map(([k, name]) => (
            <button key={k} type="button" style={pill(mode === k)} onClick={() => setMode(k)}>
              {name}
            </button>
          ))}
          {mode === "body" && (
            <select aria-label={tr("재료", "Material")} value={mat.key} onChange={(e) => commit({ mat: e.target.value as MatKey }, tr("재료", "Material"))} style={selectPill}>
              {MATS.map((m) => (
                <option key={m.key} value={m.key}>
                  {tr(m.ko, m.en)} {m.rho / 1000} g/cm³
                </option>
              ))}
            </select>
          )}
          {/* 늘 보이게 (고른 것이 없으면 흐리게) — 골랐다고 단추 줄이 접히며 화면 크기가 바뀌지 않게 */}
          <button type="button" style={{ ...pill(false), opacity: sel ? 1 : 0.45 }} disabled={!sel} title={tr("고른 것 지우기 (Delete 키)", "Delete selected (Delete key)")} onClick={removeSelected}>
            <Trash2 size={13} />
            {tr("지우기", "Delete")}
          </button>
          <button type="button" style={{ ...pill(false), opacity: nObj ? 1 : 0.45 }} disabled={!nObj} onClick={clearAll}>
            {tr("모두 지우기", "Clear all")}
          </button>
          <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13, color: theme.color.ink }}>
            <i style={{ fontFamily: MONO }} title={tr("기울기", "Tilt")}>
              θ
            </i>
            <input
              type="range"
              min={-0.35}
              max={0.35}
              step={0.01}
              value={st.tilt}
              onChange={(e) => setSt({ ...cur.current, tilt: +e.target.value })}
              onPointerUp={() => save(cur.current, tr("기울기", "Tilt"))}
              onKeyUp={() => save(cur.current, tr("기울기", "Tilt"))}
              aria-label={tr("기울기", "Tilt")}
              style={{ width: 110, accentColor: theme.color.accent, touchAction: "pan-x" }}
            />
            <span style={{ fontFamily: MONO, minWidth: 30, textAlign: "right" }}>{Math.round((st.tilt * 180) / Math.PI)}°</span>
          </label>
        </div>
      </div>
      <div
        ref={host}
        tabIndex={interactive ? 0 : -1}
        aria-label={tr("3D 유체 화면", "3D fluid view")}
        onKeyDown={onKey}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        style={{
          position: "relative",
          width: W,
          height: H,
          outline: "none",
          touchAction: "none",
          cursor: interactive ? (mode === "ball" || mode === "body" ? "crosshair" : mode === "shake" ? "move" : "grab") : undefined,
          pointerEvents: interactive ? "auto" : "none",
        }}
      >
        {err && (
          <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", padding: 16, fontSize: 13, color: theme.color.asymptote, textAlign: "center" }}>{err}</div>
        )}
        <div
          style={{
            position: "absolute",
            left: 4,
            right: 4,
            bottom: 4,
            textAlign: "center",
            fontSize: 12,
            color: theme.color.asymptote,
            pointerEvents: "none",
            fontFamily: "KaTeX_Main, serif",
          }}
        >
          {selBody ? (
            <>
              {tr(matOf(selBody.rho).ko, matOf(selBody.rho).en)} ρ = {selBody.rho} kg/m³ ·{" "}
              {selBody.rho > fluid.rho
                ? tr("유체보다 무거워 가라앉아요", "denser than the fluid, so it sinks")
                : `${tr("잠긴 부피", "submerged")} ${Math.round(selBody.sub * 100)} % (ρ/ρ${tr("유체", "fluid")} = ${Math.round((selBody.rho / fluid.rho) * 100)} %)`}
            </>
          ) : (
            <>
              {tr(fluid.ko, fluid.en)} · ρ = {fluid.rho} kg/m³ · μ = {fluid.mu} Pa·s · {info.n.toLocaleString()} {tr("입자", "particles")} · {info.fps} fps
            </>
          )}
        </div>
      </div>
    </div>
  );
}

import { Eraser, Pause, Play, RotateCcw, StepForward, Trash2 } from "lucide-react";
import { useEffect, useRef, useState, type PointerEvent as RPointerEvent, type ReactElement } from "react";
import { tr } from "../../../i18n";
import { FlipFluid, splat, SPLASH, type Obstacle } from "../engines/fluid";
import { insideObstacle, obstacleSize, SmokeFluid, type SmokeObstacle } from "../engines/smoke";
import Fluid3D, { type F3State } from "../fluid3d/Fluid3D";
import type { ModeProps } from "../modeTypes";
import { Note, useNotes } from "../../notes";
import { C, fitCanvas, fmt, localPoint, Panel, Pick, Pill, Range, Row, Seg, SERIF, Tex, useElementSize, useLoop } from "../ui";

/**
 * 유체 샌드박스 — 두 가지:
 *   물 (FLIP/PIC 입자-격자): 댐 붕괴 · 출렁임 공진 · 물결 수조 · 물덩이 · 뜨고 가라앉기. 끌어 밀기 · 붓기 · 장애물 · 뜨는 공 · 수조 기울이기
 *   연기·염료 (안정 유체 나비에-스토크스): 카르만 소용돌이 길(풍동) · 켈빈-헬름홀츠 · 레일리-테일러 · 연기 기둥 · 분사 · 염료 놀이.
 *     염료 / 소용돌이도 / 압력 보기. 원·상자 장애물을 놓고 끌고 지운다 (최대 12개, 상태에 저장).
 * 화면: 물은 입자 밀도장을 고운 격자에 뿌려 매끈한 수면으로, 빠른 곳은 하얀 거품빛.
 * 수조는 폭 60 cm, 풍동은 폭 2 m로 고정 — 상자를 키우면 같은 장면이 더 크고 더 촘촘하게 보인다.
 * 액체: 물 · 기름 · 꿀 · 용암 — 점성 μ(Pa·s)는 격자에서 암시적으로 풀어 진짜로 느리게 흐른다.
 * 상태(장면·설정)는 멈출 때·슬라이더 놓을 때 저장.
 */

type SpeedKey = "0.25" | "0.5" | "1";
const SPEEDS: Array<{ key: SpeedKey; label: string }> = [
  { key: "0.25", label: "¼×" },
  { key: "0.5", label: "½×" },
  { key: "1", label: "1×" },
];
/** 수조 · 풍동 실제 폭 (m) */
const TANK_W = 0.6;
const TUNNEL_W = 2;
type Liquid = "water" | "oil" | "honey" | "lava" | "custom";
/** 액체 — 밀도 kg/m³, 점성 Pa·s, 얕은 곳·깊은 곳 색 */
const LIQUIDS: Record<Exclude<Liquid, "custom">, { ko: string; en: string; rho: number; mu: number; light: [number, number, number]; dark: [number, number, number] }> = {
  water: { ko: "물", en: "Water", rho: 1000, mu: 0.001, light: [96, 168, 245], dark: [30, 98, 206] },
  oil: { ko: "식용유", en: "Cooking oil", rho: 910, mu: 0.065, light: [246, 214, 110], dark: [205, 152, 32] },
  honey: { ko: "꿀", en: "Honey", rho: 1420, mu: 10, light: [244, 178, 62], dark: [176, 96, 14] },
  lava: { ko: "용암", en: "Lava", rho: 2700, mu: 1000, light: [255, 170, 60], dark: [190, 40, 20] },
};
const liquidColors = (o: { liquid: Liquid; mu: number }) => {
  if (o.liquid !== "custom") return LIQUIDS[o.liquid];
  // 직접 고르면 점성 따라 물빛 → 꿀빛
  const t = clamp01((Math.log10(o.mu) + 3) / 4);
  const mix = (a: number[], b: number[]) => a.map((v, i) => v + (b[i]! - v) * t) as [number, number, number];
  return { light: mix(LIQUIDS.water.light, LIQUIDS.honey.light), dark: mix(LIQUIDS.water.dark, LIQUIDS.honey.dark) };
};
type Sub = "water" | "smoke";
type WaterPreset = "dam" | "slosh" | "waves" | "drop" | "float" | "empty";
type SmokePreset = "karman" | "kh" | "rt" | "plume" | "jet" | "paint";
type SmokeTool = "dye" | "circle" | "box";
/** 저장하는 연기 장애물 (m) — 상자는 반폭 w · 반높이 hh */
interface SmokeOb {
  kind: "circle" | "box";
  x: number;
  y: number;
  r: number;
  w?: number;
  hh?: number;
}
const MAX_SMOKE_OBS = 12;
type WaterTool = "push" | "pour" | "obstacle" | "float";
type View = "dye" | "curl" | "pressure";

interface Opts {
  sub: Sub;
  water: WaterPreset;
  smoke: SmokePreset;
  tool: WaterTool;
  view: View;
  g: number;
  liquid: Liquid;
  /** 점성 (Pa·s) */
  mu: number;
  flip: number;
  /** 느린 화면 (시뮬레이션 시간 배율) */
  speed: number;
  rho: number;
  ballRho: number;
  cell: number;
  tilt: number;
  nu: number;
  U: number;
  eps: number;
  sres: number;
  /** 연기 도구 */
  stool: SmokeTool;
  /** 연기 장애물 — 없으면 장면 기본값 (장면을 바꾸면 지운다) */
  smokeObs?: SmokeOb[];
}

const DEF: Opts = { sub: "water", water: "dam", smoke: "karman", tool: "push", view: "dye", g: 9.81, liquid: "water", mu: 0.001, flip: 0.92, speed: 1, rho: 1000, ballRho: 500, cell: 7, tilt: 0, nu: 0.0015, U: 1, eps: 0, sres: 48, stool: "dye" };

const WATER_PRESETS: Array<{ key: WaterPreset; ko: string; en: string }> = [
  { key: "dam", ko: "댐 붕괴", en: "Dam break" },
  { key: "slosh", ko: "출렁임 (공진)", en: "Sloshing (resonance)" },
  { key: "waves", ko: "물결 수조", en: "Wave tank" },
  { key: "drop", ko: "물덩이 떨어뜨리기", en: "Drop into a pool" },
  { key: "float", ko: "뜨고 가라앉기 (밀도)", en: "Float or sink (density)" },
  { key: "empty", ko: "빈 수조", en: "Empty tank" },
];
const SMOKE_PRESETS: Array<{ key: SmokePreset; ko: string; en: string }> = [
  { key: "karman", ko: "카르만 소용돌이 길", en: "Kármán vortex street" },
  { key: "kh", ko: "켈빈-헬름홀츠 불안정", en: "Kelvin–Helmholtz instability" },
  { key: "rt", ko: "레일리-테일러 불안정", en: "Rayleigh–Taylor instability" },
  { key: "plume", ko: "연기 기둥 (부력)", en: "Rising plume (buoyancy)" },
  { key: "jet", ko: "분사 (소용돌이 쌍)", en: "Pulsed jet (vortex pairs)" },
  { key: "paint", ko: "염료 놀이", en: "Paint with dye" },
];

interface Buf {
  fw: number;
  fh: number;
  rho: Float32Array;
  spd: Float32Array;
  tmp: Float32Array;
  img: ImageData | null;
  off: HTMLCanvasElement | null;
}

/** 출렁임 장면: 수조 첫 고유 진동(공진 주기)으로 ±5° 흔든다 — ω² = gk·tanh(kd), k = π/L */
function sloshTilt(g: number, L: number, d: number, t: number): number {
  const k = Math.PI / L;
  return 5 * Math.sin(Math.sqrt(g * k * Math.tanh(k * d)) * t);
}

function Fluid2D({ width, height, interactive, saved, save }: ModeProps): ReactElement {
  const [o, setO] = useState<Opts>(() => ({ ...DEF, ...((saved ?? {}) as Partial<Opts>) }));
  const oRef = useRef(o);
  oRef.current = o;
  const [playing, setPlaying] = useState(true);
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const size = useElementSize(stageRef);
  const cw = Math.max(120, size.w || width);
  const ch = Math.max(120, size.h || height - 140);
  const [, bump] = useState(0);

  const water = useRef<FlipFluid | null>(null);
  const smoke = useRef<SmokeFluid | null>(null);
  const buf = useRef<Buf | null>(null);
  const tRef = useRef(0);
  /** 고른 장애물 · 공 (지우기 버튼 / Delete 키) */
  const [selected, setSelected] = useState<Obstacle | null>(null);
  const selRef = useRef<Obstacle | null>(null);
  selRef.current = selected;
  const ptr = useRef<{ x: number; y: number; vx: number; vy: number; t: number; down: boolean; ob: Obstacle | null; hue: number; placed?: boolean; moved?: boolean } | null>(null);

  // 시뮬레이터 — 크기·해상도가 바뀌면 다시 만든다 (끄는 중엔 0.25초 기다렸다가)
  const [built, setBuilt] = useState("");
  // 높이는 조금(단추 줄이 한 줄 늘고 줄 때 등) 바뀌어서는 다시 만들지 않는다 — 고르기만 해도 장면이 처음부터 시작되지 않게
  const simH = useRef(ch);
  if (Math.abs(ch - simH.current) > Math.max(48, simH.current * 0.12)) simH.current = ch;
  const key = `${o.sub}|${Math.round(cw)}|${Math.round(simH.current)}|${o.cell}|${o.sres}`;
  useEffect(() => {
    const id = setTimeout(() => setBuilt(key), built ? 250 : 0);
    return () => clearTimeout(id);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!built) return;
    load(oRef.current.sub === "water" ? oRef.current.water : oRef.current.smoke);
  }, [built]); // eslint-disable-line react-hooks/exhaustive-deps

  /** 풍동 배율 (px/m) */
  const sppm = () => cw / TUNNEL_W;
  /** 수조 그림 자리 (px) */
  const tank = () => ({ x: 14, y: 18, w: cw - 28, h: ch - 28 });

  function load(p: WaterPreset | SmokePreset) {
    const op = oRef.current;
    tRef.current = 0;
    if (op.sub === "water") {
      const T = tank();
      const W = TANK_W;
      const H = (TANK_W * T.h) / T.w;
      const f = new FlipFluid(W, H, Math.max(16, Math.round(T.h / op.cell)), 12000);
      const h = f.h;
      f.flipRatio = op.flip;
      f.viscosity = op.mu / op.rho;
      f.rho = op.rho;
      switch (p as WaterPreset) {
        case "dam":
          f.fillRect(h, h, Math.min(W * 0.36, 1), H * 0.78);
          break;
        case "slosh":
          f.fillRect(h, h, W - h, H * 0.42);
          break;
        case "waves":
          f.paddle = { x: h * 2.2, vx: 0 };
          f.fillRect(h * 3.4, h, W - h, H * 0.45);
          break;
        case "drop":
          f.fillRect(h, h, W - h, H * 0.3);
          f.fillRect(W * 0.42, H * 0.62, W * 0.58, H * 0.92);
          break;
        case "float":
          f.fillRect(h, h, W - h, H * 0.48);
          for (const [x, rho] of [
            [0.22, 300],
            [0.5, 850],
            [0.78, 2500],
          ] as const)
            f.obstacles.push({ x: W * x, y: H * 0.82, r: 0.032, vx: 0, vy: 0, rho });
          break;
        case "empty":
          break;
      }
      water.current = f;
      smoke.current = null;
      const fw = Math.round(f.nx * 2);
      const fh = Math.round(f.ny * 2 * SPLASH);
      buf.current = { fw, fh, rho: new Float32Array(fw * fh), spd: new Float32Array(fw * fh), tmp: new Float32Array(fw * fh), img: null, off: null };
    } else {
      const W = TUNNEL_W;
      const H = (TUNNEL_W * ch) / cw;
      const s = new SmokeFluid(W, H, op.sres);
      s.nu0 = op.nu;
      s.vorticity = op.eps;
      const def: SmokeOb[] = [];
      switch (p as SmokePreset) {
        case "karman":
          s.inflow = op.U;
          s.fade = 0.15;
          // 가운데에서 살짝 비껴 두면 대칭이 빨리 깨져 소용돌이가 일찍 떨어진다
          def.push({ kind: "circle", x: Math.min(W * 0.22, 0.6), y: H / 2 + s.h * 0.3, r: Math.min(0.09, H * 0.08) });
          break;
        case "rt":
          // 무거운 (파란) 염료가 위, 가벼운 맑은 유체가 아래 — 아래로 2 m/s² × 염료 농도의 힘
          s.gravity = 2;
          s.rayleighTaylor([0.8, 0.42, 0.06]);
          break;
        case "jet":
          s.fade = 0.1;
          break;
        case "kh":
          for (let i = 0; i < s.nx; i++)
            for (let j = 0; j < s.ny; j++) {
              const c = i * s.ny + j;
              const y = (j + 0.5) * s.h;
              const up = y > H / 2 + 0.012 * Math.sin((i * s.h * 2 * Math.PI) / (W / 4));
              s.u[c] = up ? 0.5 : -0.5;
              [s.dr[c], s.dg[c], s.db[c]] = up ? [0.08, 0.55, 0.8] : [0.8, 0.42, 0.06];
            }
          break;
        case "plume":
          s.buoyancy = 2.5;
          s.fade = 0.12;
          break;
        case "paint":
          break;
      }
      for (const q of (op.smokeObs ?? def).slice(0, MAX_SMOKE_OBS)) {
        const ob: SmokeObstacle = q.kind === "box" ? { kind: "box", x: q.x, y: q.y, w: q.w ?? q.r, hh: q.hh ?? q.r, r: q.r, vx: 0, vy: 0 } : { kind: "circle", x: q.x, y: q.y, r: q.r, vx: 0, vy: 0 };
        clampSmokeOb(s, ob);
        s.obstacles.push(ob);
      }
      setSelected(null);
      smoke.current = s;
      water.current = null;
      buf.current = { fw: s.nx, fh: s.ny, rho: new Float32Array(1), spd: new Float32Array(1), tmp: new Float32Array(1), img: null, off: null };
    }
    bump((n) => n + 1);
  }

  const set = (patch: Partial<Opts>, done: boolean, label: string) => {
    const next = { ...oRef.current, ...patch };
    oRef.current = next;
    setO(next);
    const f = water.current;
    if (f) {
      f.flipRatio = next.flip;
      f.viscosity = next.mu / next.rho;
      f.rho = next.rho;
    }
    const s = smoke.current;
    if (s) {
      s.nu0 = next.nu;
      s.vorticity = next.eps;
      if (s.inflow > 0) s.inflow = next.U;
    }
    if (done) save(next, label);
  };
  /** 연기 장애물 저장 — 놓기·옮기기·지우기 한 번에 한 번 */
  const saveSmokeObs = (label: string) => {
    const s = smoke.current;
    if (!s) return;
    const r4 = (v: number) => Math.round(v * 1e4) / 1e4;
    const list: SmokeOb[] = s.obstacles.map((q) => (q.kind === "box" ? { kind: "box", x: r4(q.x), y: r4(q.y), r: r4(q.r), w: r4(q.w ?? q.r), hh: r4(q.hh ?? q.r) } : { kind: "circle", x: r4(q.x), y: r4(q.y), r: r4(q.r) }));
    set({ smokeObs: list }, true, label);
  };

  // ── 좌표: 화면(px) ↔ 시뮬레이션(m, y 위쪽)
  /** 수조 그림 배율 — 기울여도 상자 안에 들어가게 */
  const fitK = () => {
    const T = tank();
    const th = Math.abs((oRef.current.tilt * Math.PI) / 180);
    const bw = T.w * Math.cos(th) + T.h * Math.sin(th);
    const bh = T.w * Math.sin(th) + T.h * Math.cos(th);
    return Math.min(1, T.w / bw, T.h / bh);
  };
  const tiltNow = () => {
    const op = oRef.current;
    const f = water.current;
    return op.tilt + (op.water === "slosh" && f ? sloshTilt(op.g, f.W, f.H * 0.42, tRef.current) : 0);
  };
  const toSim = (e: { clientX: number; clientY: number; currentTarget: Element }): [number, number] => {
    const [px, py] = localPoint(e.currentTarget, e.clientX, e.clientY, cw);
    if (oRef.current.sub === "smoke") return [px / sppm(), (ch - py) / sppm()];
    const T = tank();
    const th = (tiltNow() * Math.PI) / 180;
    const dx = px - (T.x + T.w / 2);
    const dy = py - (T.y + T.h / 2);
    // 그릴 때 −θ로 돌렸으니 +θ로 되돌린다
    const lx = dx * Math.cos(th) - dy * Math.sin(th);
    const ly = dx * Math.sin(th) + dy * Math.cos(th);
    const fk = fitK();
    const f = water.current;
    const k = f ? T.w / (f.nx * f.h) : T.w / TANK_W;
    return [(lx / fk + T.w / 2) / k, (T.h / 2 - ly / fk) / k];
  };

  const onDown = (e: RPointerEvent<HTMLCanvasElement>) => {
    if (!interactive) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const [x, y] = toSim(e);
    const op = oRef.current;
    if (op.sub === "smoke") {
      // 연기: 장애물을 누르면 고르고 끌기 · 원/상자 도구로 빈 곳을 누르면 새로 놓기 · 염료 도구는 붓기
      e.currentTarget.focus({ preventScroll: true });
      const s = smoke.current;
      let so: SmokeObstacle | null = null;
      if (s) for (const q of s.obstacles) if (insideObstacle(q, x, y, 0.025)) so = q;
      let placed = false;
      if (!so && s && op.stool !== "dye" && s.obstacles.length < MAX_SMOKE_OBS) {
        so = op.stool === "box" ? { kind: "box", x, y, w: 0.06, hh: 0.06, r: Math.hypot(0.06, 0.06), vx: 0, vy: 0 } : { kind: "circle", x, y, r: 0.07, vx: 0, vy: 0 };
        clampSmokeOb(s, so);
        s.obstacles.push(so);
        placed = true;
      }
      if (so) so.held = true;
      setSelected(so);
      ptr.current = { x, y, vx: 0, vy: 0, t: performance.now(), down: true, ob: so, hue: (ptr.current?.hue ?? 190) + 47, placed, moved: false };
      if (!playing) draw();
      return;
    }
    let ob: Obstacle | null = null;
    const obs = op.sub === "water" ? water.current?.obstacles : smoke.current?.obstacles;
    const grab = op.sub === "water" ? 0.012 : 0.03;
    if (obs) for (const q of obs) if (Math.hypot(q.x - x, q.y - y) < q.r + grab) ob = q;
    if (!ob && op.sub === "water" && water.current && (op.tool === "obstacle" || op.tool === "float")) {
      ob = op.tool === "obstacle" ? { x, y, r: 0.03, vx: 0, vy: 0 } : { x, y, r: 0.03, vx: 0, vy: 0, rho: op.ballRho };
      water.current.obstacles.push(ob);
    }
    if (ob) ob.held = true;
    if (ob !== selected) setSelected(ob);
    ptr.current = { x, y, vx: 0, vy: 0, t: performance.now(), down: true, ob, hue: (ptr.current?.hue ?? 190) + 47 };
    if (!playing) draw();
  };
  const onMove = (e: RPointerEvent<HTMLCanvasElement>) => {
    const p = ptr.current;
    if (!p?.down) return;
    const [x, y] = toSim(e);
    const now = performance.now();
    const dt = Math.max(0.008, (now - p.t) / 1000);
    p.vx = p.vx * 0.5 + ((x - p.x) / dt) * 0.5;
    p.vy = p.vy * 0.5 + ((y - p.y) / dt) * 0.5;
    p.x = x;
    p.y = y;
    p.t = now;
    if (p.ob) {
      p.ob.x = x;
      p.ob.y = y;
      if (smoke.current && oRef.current.sub === "smoke") {
        clampSmokeOb(smoke.current, p.ob);
        p.moved = true;
      }
    }
    if (!playing) draw();
  };
  const onUp = () => {
    const p = ptr.current;
    if (!p) return;
    if (p.ob) {
      p.ob.held = false;
      if (p.ob.rho === undefined) p.ob.vx = p.ob.vy = 0;
      if (oRef.current.sub === "smoke" && (p.placed || p.moved)) saveSmokeObs(p.placed ? tr("장애물 놓기", "Place obstacle") : tr("장애물 옮기기", "Move obstacle"));
    }
    p.down = false;
    p.ob = null;
  };

  // ── 한 프레임
  const advance = (dt: number) => {
    const op = oRef.current;
    const p = ptr.current;
    tRef.current += dt;
    const t = tRef.current;
    const f = water.current;
    if (f) {
      const th = (tiltNow() * Math.PI) / 180;
      f.gx = -op.g * Math.sin(th);
      f.gy = -op.g * Math.cos(th);
      if (f.paddle) {
        const om = 2 * Math.PI * 1.4;
        f.paddle.x = f.h * 2.2 + 0.018 * (1 - Math.cos(om * t));
        f.paddle.vx = 0.018 * om * Math.sin(om * t);
      }
      if (p?.down) {
        if (p.ob) {
          p.ob.vx = p.vx;
          p.ob.vy = p.vy;
        } else if (op.tool === "pour") {
          for (let i = 0; i < 6; i++) f.add(p.x + (Math.random() - 0.5) * 0.02, p.y + (Math.random() - 0.5) * 0.02, p.vx * 0.5, p.vy * 0.5 - 0.6);
        } else if (op.tool === "push") f.push(p.x, p.y, p.vx, p.vy, 0.05);
      }
      // CFL: 한 단계에 입자가 칸 하나 넘게 가지 않도록 나눠 걷는다 (최대 4번)
      const n = Math.min(4, Math.max(1, Math.ceil((f.stats().maxSpeed * dt) / (0.9 * f.h))));
      for (let i = 0; i < n; i++) f.step(dt / n);
    }
    const s = smoke.current;
    if (s) {
      if (p?.down) {
        if (p.ob) {
          p.ob.vx = p.vx;
          p.ob.vy = p.vy;
        } else {
          p.hue = (p.hue + dt * 60) % 360;
          const [r, g, b] = hsl(p.hue, 0.75, 0.5);
          s.inject(p.x, p.y, p.vx, p.vy, 0.05, [1 - r, 1 - g, 1 - b], 0.35);
        }
      }
      // 분사: 0.6초 뿜고 1.6초 쉰다 — 뿜을 때마다 버섯 모양 소용돌이 쌍이 앞으로 나간다
      if (op.smoke === "jet" && t % 2.2 < 0.6) s.inject(s.h * 2.5, (s.ny * s.h) / 2, op.U, 0, 0.06, [0.1, 0.55, 0.85], 0.3);
      if (op.smoke === "plume") s.inject((s.nx * s.h) / 2 + 0.015 * Math.sin(t * 2.3), s.h * 2.5, 0, 0.35, 0.07, [0.5, 0.48, 0.42], 0.12);
      s.step(dt);
    }
  };

  const frame = useRef(0);
  useLoop(playing, (dt) => {
    advance(Math.min(1 / 60, dt) * oRef.current.speed);
    draw();
    // 읽기 판은 0.2초마다만 다시 그린다
    if (++frame.current % 12 === 0) bump((n) => n + 1);
  });
  useEffect(() => {
    if (!playing) draw();
  });

  function draw() {
    const cv = canvasRef.current;
    if (!cv) return;
    const ctx = fitCanvas(cv, cw, ch);
    if (!ctx) return;
    ctx.clearRect(0, 0, cw, ch);
    const b = buf.current;
    if (water.current && b) drawWater(ctx, water.current, b);
    if (smoke.current && b) drawSmoke(ctx, smoke.current, b, oRef.current.view);
  }

  function offscreen(b: Buf): CanvasRenderingContext2D | null {
    if (!b.off) b.off = document.createElement("canvas");
    if (b.off.width !== b.fw || b.off.height !== b.fh) {
      b.off.width = b.fw;
      b.off.height = b.fh;
      b.img = null;
    }
    const octx = b.off.getContext("2d");
    if (octx && !b.img) b.img = octx.createImageData(b.fw, b.fh);
    return octx;
  }

  function drawWater(ctx: CanvasRenderingContext2D, f: FlipFluid, b: Buf) {
    const op = oRef.current;
    const T = tank();
    const th = (tiltNow() * Math.PI) / 180;
    splat(f, b.fw, b.fh, b.rho, b.spd, b.tmp);
    const octx = offscreen(b);
    if (!octx || !b.img) return;
    const px = b.img.data;
    // 고운 칸 하나에 평소 들어가는 입자 수 (격자 칸 기준 정지 밀도를 나눠서)
    const per = (b.fw / f.nx) * (b.fh / (f.ny * SPLASH));
    const rest = f.restDensity > 0 ? f.restDensity / per : 0.32;
    const { light: L0, dark: D0 } = liquidColors(op);
    const lava = op.liquid === "lava";
    for (let y = 0; y < b.fh; y++)
      for (let x = 0; x < b.fw; x++) {
        const c = y * b.fw + x;
        const o4 = ((b.fh - 1 - y) * b.fw + x) * 4;
        const d = b.rho[c]! / rest;
        const a = smooth(0.22, 0.5, d);
        if (a <= 0) {
          px[o4 + 3] = 0;
          continue;
        }
        const sp = b.spd[c]! / Math.max(b.rho[c]!, 1e-4);
        const deep = clamp01(0.55 * clamp01((d - 0.55) / 0.8) + 0.6 * (1 - y / (b.fh * 0.7)) - 0.15);
        // 얕은 곳 밝은 파랑 → 깊은 곳 진한 파랑, 빠른 곳은 거품빛, 가장자리는 밝게
        let r = L0[0] + (D0[0] - L0[0]) * deep;
        let g = L0[1] + (D0[1] - L0[1]) * deep;
        let bl = L0[2] + (D0[2] - L0[2]) * deep;
        // 용암: 겉은 식어 검게 굳는다 (가장자리일수록)
        if (lava) {
          const crust = clamp01((0.75 - d) * 2.2) * 0.85;
          r += (58 - r) * crust;
          g += (40 - g) * crust;
          bl += (36 - bl) * crust;
        }
        const foam = lava ? 0 : clamp01((sp - 0.9) / 1.6) * 0.85;
        r += (232 - r) * foam;
        g += (244 - g) * foam;
        bl += (255 - bl) * foam;
        const rim = lava ? 0 : (1 - a) * 0.55;
        r += (190 - r) * rim;
        g += (225 - g) * rim;
        bl += (255 - bl) * rim;
        px[o4] = r;
        px[o4 + 1] = g;
        px[o4 + 2] = bl;
        px[o4 + 3] = a * 255;
      }
    octx.putImageData(b.img, 0, 0);
    // 미터 → 수조 그림 px: 격자 전체(nx·h)가 수조 폭에 맞게
    const k = T.w / (f.nx * f.h);
    const X = (x: number) => x * k;
    const Y = (y: number) => T.h - y * k;
    ctx.save();
    ctx.translate(T.x + T.w / 2, T.y + T.h / 2);
    ctx.rotate(-th);
    const fk = fitK();
    ctx.scale(fk, fk);
    ctx.translate(-T.w / 2, -T.h / 2);
    const gx0 = X(f.h);
    const gx1 = X((f.nx - 1) * f.h);
    const gy1 = Y(f.h);
    // 유리 수조 안쪽
    ctx.fillStyle = "#F6F9FE";
    ctx.fillRect(gx0, Y(f.H), gx1 - gx0, gy1 - Y(f.H));
    // 깊이 눈금 (5 cm)
    ctx.strokeStyle = C.sub;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let m = 0.05; m < f.H - f.h; m += 0.05) {
      ctx.moveTo(gx1 - 6, Y(f.h + m));
      ctx.lineTo(gx1, Y(f.h + m));
    }
    ctx.stroke();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    const spanY = SPLASH * f.ny * f.h;
    ctx.drawImage(b.off!, 0, 0, b.fw, b.fh, X(0), Y(spanY), X(f.nx * f.h) - X(0), Y(0) - Y(spanY));
    // 물결 판
    if (f.paddle) {
      ctx.fillStyle = "#E5E7EB";
      ctx.strokeStyle = C.ink;
      ctx.lineWidth = 1.4;
      const top = Y(f.H * 0.85);
      ctx.fillRect(gx0, top, X(f.paddle.x) - gx0, gy1 - top);
      ctx.strokeRect(gx0, top, X(f.paddle.x) - gx0, gy1 - top);
    }
    // 장애물 · 뜨는 공
    for (const ob of f.obstacles) {
      const cx = X(ob.x);
      const cy = Y(ob.y);
      const R = ob.r * k;
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      if (ob.rho !== undefined) {
        const gr = ctx.createRadialGradient(cx - R * 0.35, cy - R * 0.35, 1, cx, cy, R);
        const [c0, c1] = ob.rho < f.rho * 0.6 ? ["#FFF4DE", "#E6B565"] : ob.rho < f.rho ? ["#FDE5D6", "#E2733F"] : ["#E5E7EB", "#4B5563"];
        gr.addColorStop(0, c0);
        gr.addColorStop(1, c1);
        ctx.fillStyle = gr;
      } else ctx.fillStyle = "#EEF0F3";
      ctx.fill();
      ctx.strokeStyle = ob === selRef.current ? C.accent : C.ink;
      ctx.lineWidth = ob === selRef.current ? 2.4 : 1.4;
      ctx.stroke();
      if (ob === selRef.current) {
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.arc(cx, cy, R + 5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      if (ob.rho !== undefined && R > 9) {
        ctx.fillStyle = ob.rho >= f.rho ? "#fff" : C.ink;
        ctx.font = `${Math.round(Math.min(13, R * 0.55))}px ${SERIF}`;
        ctx.textAlign = "center";
        ctx.fillText(`${Math.round(ob.rho)}`, cx, cy + 3.5);
      }
    }
    // 수조 벽 (U자)
    ctx.strokeStyle = C.ink;
    ctx.lineWidth = 2;
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(gx0, Y(f.H));
    ctx.lineTo(gx0, gy1);
    ctx.lineTo(gx1, gy1);
    ctx.lineTo(gx1, Y(f.H));
    ctx.stroke();
    // 손 둘레
    const p = ptr.current;
    if (p?.down && !p.ob) {
      ctx.beginPath();
      ctx.arc(X(p.x), Y(p.y), (op.tool === "pour" ? 0.03 : 0.12) * k, 0, Math.PI * 2);
      ctx.strokeStyle = C.accent;
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 3]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
  }

  function drawSmoke(ctx: CanvasRenderingContext2D, s: SmokeFluid, b: Buf, view: View) {
    const octx = offscreen(b);
    if (!octx || !b.img) return;
    const px = b.img.data;
    const { nx, ny } = s;
    let scale = 1;
    if (view === "curl") {
      s.computeCurl();
      let m = 0;
      for (let c = 0; c < s.n; c++) m = Math.max(m, Math.abs(s.curl[c]!));
      scale = 1 / Math.max(1, m * 0.45);
    } else if (view === "pressure") {
      let m = 0;
      for (let c = 0; c < s.n; c++) m = Math.max(m, Math.abs(s.p[c]!));
      scale = 1 / Math.max(1e-6, m * 0.6);
    }
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < ny; j++) {
        const c = i * ny + j;
        const o4 = ((ny - 1 - j) * nx + i) * 4;
        let r: number;
        let g: number;
        let bl: number;
        if (s.s[c] === 0 && i > 0 && j > 0 && j < ny - 1 && i < nx - 1) [r, g, bl] = [238, 240, 243];
        else if (view === "dye") [r, g, bl] = [255 * Math.exp(-1.7 * Math.max(0, s.dr[c]!)), 255 * Math.exp(-1.7 * Math.max(0, s.dg[c]!)), 255 * Math.exp(-1.7 * Math.max(0, s.db[c]!))]; // 염료가 짙어져도 새까매지지 않게 (흡수 법칙)
        else [r, g, bl] = diverge(Math.max(-1, Math.min(1, (view === "curl" ? s.curl[c]! : s.p[c]!) * scale)));
        px[o4] = r;
        px[o4 + 1] = g;
        px[o4 + 2] = bl;
        px[o4 + 3] = 255;
      }
    octx.putImageData(b.img, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    const PPM = sppm();
    const cs = s.h * PPM; // 칸 i는 x∈[i·h,(i+1)·h]
    ctx.drawImage(b.off!, 0, 0, nx, ny, 0, ch - ny * cs, nx * cs, ny * cs);
    for (const ob of s.obstacles) {
      const sel = ob === selRef.current;
      const cx = ob.x * PPM;
      const cy = ch - ob.y * PPM;
      const shape = (pad: number) => {
        ctx.beginPath();
        if (ob.kind === "box") {
          const w = (ob.w ?? ob.r) * PPM + pad;
          const hh = (ob.hh ?? ob.r) * PPM + pad;
          ctx.rect(cx - w, cy - hh, 2 * w, 2 * hh);
        } else ctx.arc(cx, cy, ob.r * PPM + pad, 0, Math.PI * 2);
      };
      shape(0);
      ctx.fillStyle = "#EEF0F3";
      ctx.fill();
      ctx.strokeStyle = sel ? C.accent : C.ink;
      ctx.lineWidth = sel ? 2.4 : 1.5;
      ctx.stroke();
      if (sel) {
        ctx.setLineDash([3, 3]);
        shape(5);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
    if (s.inflow > 0) {
      ctx.strokeStyle = C.muted;
      ctx.fillStyle = C.muted;
      ctx.lineWidth = 1.2;
      for (let q = 1; q <= 3; q++) {
        const y = (ch * q) / 4;
        ctx.beginPath();
        ctx.moveTo(4, y);
        ctx.lineTo(15, y);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(19, y);
        ctx.lineTo(14, y - 3);
        ctx.lineTo(14, y + 3);
        ctx.fill();
      }
    }
  }

  // ── 읽기
  const f = water.current;
  const s = smoke.current;
  const cyl = s?.obstacles[0];
  const notes = useNotes();
  const Re = s && cyl && s.inflow > 0 ? (s.inflow * obstacleSize(cyl)) / Math.max(1e-6, s.nu0) : null;
  let depth = 0;
  if (f) {
    let maxY = 0;
    for (let k = 0; k < f.count; k += 7) maxY = Math.max(maxY, f.pos[2 * k + 1]!);
    depth = Math.max(0, Math.min(f.H, maxY) - f.h);
  }

  const removeSelected = () => {
    const ob = selRef.current;
    if (!ob) return;
    for (const list of [water.current?.obstacles, smoke.current?.obstacles]) {
      const i = list ? list.indexOf(ob) : -1;
      if (list && i >= 0) list.splice(i, 1);
    }
    setSelected(null);
    if (smoke.current) saveSmokeObs(tr("장애물 지우기", "Delete obstacle"));
    draw();
  };
  const clearObstacles = () => {
    if (water.current) water.current.obstacles.length = 0;
    if (smoke.current) smoke.current.obstacles.length = 0;
    setSelected(null);
    if (smoke.current) saveSmokeObs(tr("장애물 모두 지우기", "Clear obstacles"));
    draw();
  };

  const reset = () => {
    setSelected(null);
    load(o.sub === "water" ? o.water : o.smoke);
    draw();
  };
  const togglePlay = () => {
    if (playing) save(oRef.current, tr("멈춤", "Pause"));
    setPlaying(!playing);
  };

  return (
    <div style={{ width, height, display: "flex", flexDirection: "column" }}>
      <Row style={{ padding: "6px 8px 4px" }}>
        {o.sub === "water" ? (
          <Pick
            name={tr("장면", "Scene")}
            value={o.water}
            options={WATER_PRESETS.map((p) => ({ key: p.key, label: tr(p.ko, p.en) }))}
            onChange={(k) => {
              set({ water: k, tilt: 0 }, true, tr("장면 바꾸기", "Load scene"));
              load(k);
            }}
          />
        ) : (
          <Pick
            name={tr("장면", "Scene")}
            value={o.smoke}
            options={SMOKE_PRESETS.map((p) => ({ key: p.key, label: tr(p.ko, p.en) }))}
            onChange={(k) => {
              set({ smoke: k, smokeObs: undefined }, true, tr("장면 바꾸기", "Load scene"));
              load(k);
            }}
          />
        )}
        {o.sub === "water" ? (
          <Seg
            size="s"
            value={o.tool}
            options={[
              { key: "push", label: tr("밀기", "Push") },
              { key: "pour", label: tr("붓기", "Pour") },
              { key: "obstacle", label: tr("장애물", "Obstacle") },
              { key: "float", label: tr("뜨는 공", "Floating ball") },
            ]}
            onChange={(k) => set({ tool: k }, true, tr("도구", "Tool"))}
          />
        ) : (
          <>
            <Seg
              size="s"
              value={o.stool}
              options={[
                { key: "dye", label: tr("염료", "Dye"), title: tr("끌어서 염료 붓기", "Drag to add dye") },
                { key: "circle", label: tr("원", "Circle"), title: tr("원 장애물 놓기", "Place a round obstacle") },
                { key: "box", label: tr("상자", "Box"), title: tr("상자 장애물 놓기", "Place a box obstacle") },
              ]}
              onChange={(k) => set({ stool: k }, true, tr("도구", "Tool"))}
            />
            <Pick<View>
              name={tr("보기", "View")}
              value={o.view}
              options={[
                { key: "dye", label: tr("염료 보기", "Show dye") },
                { key: "curl", label: tr("소용돌이도", "Vorticity") },
                { key: "pressure", label: tr("압력", "Pressure") },
              ]}
              onChange={(k) => set({ view: k }, true, tr("보기", "View"))}
            />
          </>
        )}
        {o.sub === "water" && (
          <Pick
            name={tr("액체", "Liquid")}
            value={o.liquid === "custom" ? "" : o.liquid}
            options={(Object.keys(LIQUIDS) as Array<keyof typeof LIQUIDS>).map((k) => ({ key: k, label: `${tr(LIQUIDS[k].ko, LIQUIDS[k].en)} · ${muText(LIQUIDS[k].mu)}` }))}
            onChange={(k) => set({ liquid: k, mu: LIQUIDS[k].mu, rho: LIQUIDS[k].rho, flip: k === "water" ? 0.92 : oRef.current.flip }, true, tr("액체 바꾸기", "Change liquid"))}
          />
        )}
        {/* 늘 자리를 지킨다 — 골랐을 때만 나타나면 줄이 바뀌어 화면 높이가 바뀌고 시뮬레이션이 다시 만들어진다 */}
        <Pill title={tr("고른 것 지우기 (Delete 키)", "Delete selected (Delete key)")} onClick={removeSelected} disabled={!selected}>
          <Trash2 size={13} /> {width >= 820 ? tr("지우기", "Delete") : null}
        </Pill>
        <Pill title={tr("장애물 모두 지우기", "Clear all obstacles")} onClick={clearObstacles} disabled={!(water.current?.obstacles.length || smoke.current?.obstacles.length)}>
          <Eraser size={13} /> {width >= 820 ? tr("모두 지우기", "Clear obstacles") : null}
        </Pill>
        <Pick<SpeedKey> name={tr("재생 속도 (느린 화면)", "Playback speed (slow motion)")} value={SPEEDS.find((x) => x.key === String(o.speed))?.key ?? "1"} options={SPEEDS} onChange={(k) => set({ speed: Number(k) }, true, tr("재생 속도", "Playback speed"))} />
        <Pill title={playing ? tr("멈춤", "Pause") : tr("재생", "Play")} on={playing} onClick={togglePlay} style={{ minWidth: 38 }}>
          {playing ? <Pause size={14} /> : <Play size={14} />}
        </Pill>
        <Pill
          title={tr("한 걸음", "Step")}
          disabled={playing}
          onClick={() => {
            advance(1 / 60);
            draw();
            bump((n) => n + 1);
          }}
        >
          <StepForward size={13} />
        </Pill>
        <Pill title={tr("처음부터", "Restart")} onClick={reset}>
          <RotateCcw size={13} />
        </Pill>
      </Row>
      <div ref={stageRef} style={{ position: "relative", flex: 1, minHeight: 0 }}>
        <canvas
          ref={canvasRef}
          tabIndex={interactive ? 0 : -1}
          aria-label={tr("유체 화면", "Fluid view")}
          onKeyDown={(e) => {
            if ((e.key === "Delete" || e.key === "Backspace") && selRef.current) {
              e.preventDefault();
              e.stopPropagation();
              removeSelected();
            } else if (e.key === "Escape") setSelected(null);
          }}
          onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} style={{ width: cw, height: ch, display: "block", touchAction: "none", outline: "none", cursor: interactive ? "crosshair" : undefined }}
        />
        <Panel style={{ right: 30, top: 8, whiteSpace: "nowrap" }}>
          {o.sub === "water" && f ? (
            <>
              <div>
                {tr("입자", "Particles")} <b style={{ fontFamily: SERIF }}>{f.count.toLocaleString()}</b>
              </div>
              <div style={{ fontFamily: SERIF }}>
                <i>ρ</i> = {o.rho} kg/m³ · <i>μ</i> = {muText(o.mu)}
              </div>
              <div style={{ fontFamily: SERIF }}>
                <i>h</i> ≈ {fmt(depth, 2)} m · <i>p</i>
                <sub>{tr("바닥", "bed")}</sub> = <i>ρgh</i> ≈ {fmt((o.rho * o.g * depth) / 1000, 2)} kPa
              </div>
              <div style={{ fontFamily: SERIF }}>
                |<i>v</i>|<sub>max</sub> = {fmt(f.stats().maxSpeed, 2)} m/s
              </div>
              {selected?.rho !== undefined && (
                <div style={{ fontFamily: SERIF }}>
                  {selected.rho > o.rho
                    ? tr("공이 더 무거워 가라앉아요", "The ball is denser, so it sinks")
                    : `${tr("잠긴 넓이", "Submerged")} ${Math.round((selected.sub ?? 0) * 100)} % · ρ₀/ρ = ${Math.round((selected.rho / o.rho) * 100)} %`}
                </div>
              )}
            </>
          ) : s ? (
            <>
              <div style={{ fontFamily: SERIF }}>
                {tr("격자", "Grid")} {s.nx - 2}×{s.ny - 2}
              </div>
              {Re !== null && (
                <div style={{ fontFamily: SERIF }}>
                  <i>Re</i> = <i>UD</i>/<i>ν</i> ≈ <b>{fmt(Re, 0)}</b>
                </div>
              )}
              {notes && Re !== null && <div style={{ color: C.muted, fontSize: 11 }}>{Re < 47 ? tr("층흐름 — 소용돌이가 떨어지지 않음", "Laminar — no shedding") : Re < 200 ? tr("주기적인 소용돌이 떨어짐", "Periodic vortex shedding") : tr("흐트러진 소용돌이 길", "Irregular wake")}</div>}
            </>
          ) : null}
        </Panel>
        {/* 캔버스 위에 겹쳐 보여 준다 — 설명을 켜고 꺼도 시뮬레이션 크기가 바뀌지 않게 */}
        <Note style={{ position: "absolute", left: 0, right: 0, bottom: 4, margin: 0, padding: "2px 8px", pointerEvents: "none", background: "rgba(255,255,255,0.82)" }}>
        {o.sub === "water"
          ? o.tool === "push"
            ? tr("끌어서 물 밀기 · 공·장애물은 끌어 옮기기", "Drag to push water · drag balls and obstacles")
            : o.tool === "pour"
              ? tr("누르고 있으면 물이 나와요", "Hold to pour")
              : tr("누르면 놓기 · 끌어 옮기기", "Tap to place · drag to move")
          : o.stool === "dye"
            ? tr("끌어서 염료 붓기 · 장애물은 끌어 옮기기", "Drag to add dye · drag obstacles to move them")
            : tr("빈 곳을 누르면 놓기 · 끌어 옮기기 · Delete로 지우기", "Tap empty space to place · drag to move · Delete removes")}
        {" · "}
        {o.sub === "water" ? tr("FLIP 입자-격자", "FLIP particle‑in‑cell") : tr("안정 유체 (Stam)", "Stable fluids (Stam)")}
        {width >= 560 && (
          <div style={{ color: C.ink, whiteSpace: "nowrap", overflow: "hidden" }}>
            <Tex tex={"\\rho\\Big(\\frac{\\partial \\mathbf u}{\\partial t}+(\\mathbf u\\cdot\\nabla)\\mathbf u\\Big)=-\\nabla p+\\mu\\nabla^2\\mathbf u+\\rho\\mathbf g,\\quad \\nabla\\cdot\\mathbf u=0"} size={12} />
          </div>
        )}
        </Note>
      </div>
      <Row style={{ padding: "4px 8px 6px" }}>
        {o.sub === "water" ? (
          <>
            <Range label="g" name={tr("중력", "Gravity")} value={o.g} min={0} max={20} step={0.1} show={fmt(o.g, 1)} width={140} onChange={(v, d) => set({ g: v }, d, tr("중력", "Gravity"))} />
            <Range label="θ" name={tr("수조 기울기", "Tank tilt")} value={o.tilt} min={-30} max={30} step={0.5} show={`${fmt(o.tilt, 0)}°`} width={140} onChange={(v, d) => set({ tilt: v }, d, tr("수조 기울기", "Tank tilt"))} />
            <Range label="μ" name={tr("점성 (Pa·s)", "Viscosity (Pa·s)")} value={Math.log10(o.mu)} min={-3} max={3} step={0.05} show={muText(o.mu)} width={160} onChange={(v, d) => set({ mu: 10 ** v, liquid: "custom" }, d, tr("점성", "Viscosity"))} />
            <Range label="ρ" name={tr("액체 밀도 (kg/m³)", "Liquid density (kg/m³)")} value={o.rho} min={500} max={3000} step={10} show={`${o.rho}`} width={150} onChange={(v, d) => set({ rho: v, liquid: "custom" }, d, tr("밀도", "Density"))} />
            {o.tool === "float" && <Range label="ρ₀" name={tr("새 공의 밀도", "New ball density")} value={o.ballRho} min={100} max={3000} step={50} show={`${o.ballRho}`} width={150} onChange={(v, d) => set({ ballRho: v }, d, tr("공 밀도", "Ball density"))} />}
            <Range label="FLIP" name={tr("FLIP 비율 (높을수록 잘 튄다)", "FLIP ratio (higher = splashier)")} value={o.flip} min={0} max={1} step={0.01} show={fmt(o.flip, 2)} width={150} onChange={(v, d) => set({ flip: v }, d, tr("FLIP 비율", "FLIP ratio"))} />
            <Range label="Δx" name={tr("해상도 (칸 크기, px)", "Resolution (cell size, px)")} value={16 - o.cell} min={4} max={11} step={1} show={`${o.cell}px`} width={140} onChange={(v, d) => d && set({ cell: 16 - v }, true, tr("해상도", "Resolution"))} />
          </>
        ) : (
          <>
            <Range label="ν" name={tr("동점성 (m²/s)", "Kinematic viscosity (m²/s)")} value={Math.log10(Math.max(1e-5, o.nu))} min={-4.5} max={-1.5} step={0.05} show={o.nu.toExponential(1)} width={170} onChange={(v, d) => set({ nu: 10 ** v }, d, tr("점성", "Viscosity"))} />
            {(o.smoke === "karman" || o.smoke === "jet") && <Range label="U" name={o.smoke === "jet" ? tr("분사 속도", "Jet speed") : tr("흐름 속도", "Flow speed")} value={o.U} min={0.2} max={2.5} step={0.05} show={`${fmt(o.U, 2)} m/s`} width={160} onChange={(v, d) => set({ U: v }, d, tr("흐름 속도", "Flow speed"))} />}
            <Range label="ε" name={tr("소용돌이 가두기", "Vorticity confinement")} value={o.eps} min={0} max={20} step={0.5} show={fmt(o.eps, 1)} width={140} onChange={(v, d) => set({ eps: v }, d, tr("소용돌이 가두기", "Vorticity confinement"))} />
            <Range label="N" name={tr("해상도 (세로 칸 수)", "Resolution (cells tall)")} value={o.sres} min={24} max={96} step={8} show={`${o.sres}`} width={140} onChange={(v, d) => d && set({ sres: v }, true, tr("해상도", "Resolution"))} />
          </>
        )}
      </Row>
    </div>
  );
}

/** 장애물이 벽 밖으로 나가지 않게 (풍동 안쪽 칸 범위) */
function clampSmokeOb(s: SmokeFluid, ob: { x: number; y: number; r: number; kind?: "circle" | "box"; w?: number; hh?: number }) {
  const ex = ob.kind === "box" ? (ob.w ?? ob.r) : ob.r;
  const ey = ob.kind === "box" ? (ob.hh ?? ob.r) : ob.r;
  ob.x = Math.max(s.h + ex, Math.min((s.nx - 1) * s.h - ex, ob.x));
  ob.y = Math.max(s.h + ey, Math.min((s.ny - 1) * s.h - ey, ob.y));
}

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** 파랑(−) · 흰색(0) · 빨강(+) */
function diverge(v: number): [number, number, number] {
  if (v < 0) {
    const t = -v;
    return [255 + (37 - 255) * t, 255 + (99 - 255) * t, 255 + (235 - 255) * t];
  }
  return [255 + (220 - 255) * v, 255 + (38 - 255) * v, 255 + (38 - 255) * v];
}

function hsl(h: number, s: number, l: number): [number, number, number] {
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0), f(8), f(4)];
}

/** 점성 읽기 좋게: 0.001 Pa·s → "1.0 mPa·s" */
function muText(mu: number): string {
  if (mu < 0.1) return `${fmt(mu * 1000, mu < 0.01 ? 1 : 0)} mPa·s`;
  return `${fmt(mu, mu < 10 ? 1 : 0)} Pa·s`;
}

/**
 * 유체 모드 — 2D(평면: FLIP 물 · 안정 유체 연기)와 3D(입체: 위치 기반 유체) 중 고른다.
 * 저장: { dim, ...2D 옵션, d3 } — 예전 저장(dim 없음)은 2D로 연다.
 */
type Saved = Partial<Opts> & { dim?: "2d" | "3d"; d3?: F3State };
export default function FluidMode(props: ModeProps): ReactElement {
  const all = useRef<Saved>((props.saved ?? {}) as Saved);
  const [dim, setDim] = useState<"2d" | "3d">(all.current.dim ?? ((all.current as { tab?: string }).tab === "3d" ? "3d" : "2d")); // 프리셋 "fluid/3d"는 { tab: "3d" }로 온다
  const put = (patch: Saved, label: string) => {
    all.current = { ...all.current, ...patch };
    props.save(all.current, label);
  };
  const notes = useNotes();
  // 물(2D) · 연기·염료(2D) · 3D 물 — 한 줄 알약으로 (저장 모양은 그대로: dim + sub)
  const [sub, setSub] = useState<Sub>(all.current.sub === "smoke" ? "smoke" : "water");
  const tab: Sub | "3d" = dim === "3d" ? "3d" : sub;
  const ROW = 40;
  return (
    <div style={{ width: props.width, height: props.height, display: "flex", flexDirection: "column" }}>
      <Row style={{ padding: "0 8px", height: ROW - 4, flex: "none" }}>
        <Seg
          value={tab}
          options={[
            { key: "water", label: tr("물", "Water") },
            { key: "smoke", label: tr("연기·염료", "Smoke & dye") },
            { key: "3d", label: tr("3D 물", "3D water") },
          ]}
          onChange={(k) => {
            if (k === "3d") {
              setDim("3d");
              put({ dim: "3d" }, tr("2D/3D 바꾸기", "Switch 2D/3D"));
            } else {
              setDim("2d");
              setSub(k);
              put({ dim: "2d", sub: k }, tr("유체 종류", "Fluid type"));
            }
          }}
        />
        {notes && props.width >= 420 && <span style={{ fontSize: 12, color: C.muted, whiteSpace: "nowrap" }}>{dim === "2d" ? tr("단면", "Cross-section") : tr("돌리고 흔들기", "Rotate and shake")}</span>}
      </Row>
      {dim === "2d" ? (
        <Fluid2D key={sub} {...props} height={props.height - ROW} saved={all.current} save={(st, label) => put(st as Saved, label)} />
      ) : (
        <div style={{ paddingTop: 2 }}>
          <Fluid3D width={props.width} height={props.height - ROW - 4} interactive={props.interactive} saved={all.current.d3} save={(st, label) => put({ d3: st }, label)} />
        </div>
      )}
    </div>
  );
}

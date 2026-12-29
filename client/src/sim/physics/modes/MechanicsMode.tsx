import { Circle, Eraser, Feather, Hand, Layers, Pause, Pin, Play, Rewind, SkipBack, Square, StepForward, Trash2, Triangle, Undo2, X as Close } from "lucide-react";
import { useEffect, useId, useRef, useState, type PointerEvent as RPointerEvent, type ReactElement, type ReactNode } from "react";
import { tr } from "../../../i18n";
import {
  addAnchor,
  addBody,
  addLink,
  addRamp,
  addWall,
  boxVerts,
  cloneWorld,
  DT,
  energy,
  externalForce,
  hitTest,
  History,
  nodePos,
  preset,
  PRESETS,
  pulleyPoints,
  pulleyTension,
  removeNode,
  step,
  SUB,
  type Body,
  type BodyKind,
  type Grab,
  type Link,
  type PresetKey,
  type World,
} from "../engines/mechanics";
import type { ModeProps } from "../modeTypes";
import { Note } from "../../notes";
import { Arrow, C, fmt, localPoint, Num, Panel, Pick, Pill, Range, Row, Seg, SERIF, Toggle, useDeleteKey, useElementSize, useLoop } from "../ui";

/**
 * 역학 샌드박스 — 공·깃털·상자·쇠공을 놓고, 용수철·막대·줄로 잇고, 빗면·벽을 그린다.
 *   손 도구: 끌어 옮기기(재생 중엔 잡아 던지기) · 속도 화살표 끝을 끌어 처음 속도 정하기 · 용수철 고르기
 *   시간: 재생 · 멈춤 · 한 걸음 · 거꾸로 재생 · 타임라인 끌기 · 속도 0.25×~4× · 상태 저장 + 비교(흐린 유령)
 *   세상 폭은 약 9 m로 두고 상자 폭에 맞춰 확대 — 상자를 키우면 같은 장면이 크게 보인다.
 */

const FLOOR_PAD = 10; // 바닥 아래 빗금 자리 (px)
/**
 * 화면 배율 (상자마다 따로 — 여러 상자를 놓아도 서로 섞이지 않게 컴포넌트 안에서 계산한다).
 *   좁은 상자는 세상 폭 ≈ 9 m에 맞춰 줄이고, 760 px보다 넓히면 배율은 그대로 두고 공간이 넓어진다 (옆으로 넓히기).
 *   ppm = px/m, vpx = px per (m/s), apx = px per (m/s²)
 */
const scaleFor = (cw: number) => {
  const ppm = Math.max(40, Math.min(85, cw / 9));
  return { ppm, vpx: (14 * ppm) / 60, apx: (5 * ppm) / 60 };
};

type Tool = "hand" | BodyKind | "spring" | "rod" | "rope" | "ramp" | "wall" | "erase";
type Play = "pause" | "play" | "rev";

interface UI {
  preset: PresetKey;
  trails: boolean;
  showV: boolean;
  showA: boolean;
  showE: boolean;
  speed: number;
}

interface Saved {
  world?: World;
  ui?: Partial<UI>;
}

const KIND_NAME: Record<BodyKind, [string, string]> = {
  ball: ["공", "Ball"],
  heavy: ["쇠공", "Iron ball"],
  feather: ["깃털", "Feather"],
  box: ["상자", "Box"],
  sun: ["태양", "Sun"],
};

type Gesture =
  | { t: "move"; kind: "body" | "anchor" | "solid"; id: number; lx: number; ly: number; moved: boolean }
  | { t: "grab"; id: number }
  | { t: "vel"; id: number }
  | { t: "acc"; id: number }
  | { t: "place"; kind: BodyKind; x0: number; y0: number; x: number; y: number }
  | { t: "link"; kind: Link["kind"]; from: number | null; x0: number; y0: number; x: number; y: number }
  | { t: "solid"; kind: "ramp" | "wall"; x0: number; y0: number; x: number; y: number };

const SPEEDS = [0.25, 0.5, 1, 2, 4];
const GRAVITY: Array<{ g: number; ko: string; en: string }> = [
  { g: 9.8, ko: "지구", en: "Earth" },
  { g: 1.62, ko: "달", en: "Moon" },
  { g: 3.71, ko: "화성", en: "Mars" },
  { g: 24.8, ko: "목성", en: "Jupiter" },
  { g: 0, ko: "무중력", en: "Zero g" },
];

export default function MechanicsMode({ width, height, interactive, saved, save }: ModeProps): ReactElement {
  const init = (saved ?? {}) as Saved;
  const [ui, setUi] = useState<UI>({ preset: "freefall", trails: false, showV: true, showA: false, showE: true, speed: 1, ...init.ui });
  const stageRef = useRef<HTMLDivElement>(null);
  const size = useElementSize(stageRef);
  const cw = size.w || width;
  const ch = size.h || Math.max(200, height - 130);
  const SC = scaleFor(cw);
  const Wm = cw / SC.ppm;
  const Hm = Math.max(1, (ch - FLOOR_PAD) / SC.ppm);

  const worldRef = useRef<World | null>(null);
  if (!worldRef.current) {
    const w = init.world ? (structuredClone(init.world) as World) : preset("freefall", Wm, Hm);
    worldRef.current = w;
  }
  const histRef = useRef<History>(new History(1800));
  const cursorRef = useRef(0);
  const subRef = useRef(0);
  const accRef = useRef(0);
  const grabRef = useRef<Grab | null>(null);
  const gestRef = useRef<Gesture | null>(null);
  const snapRef = useRef<World | null>(null);
  const ghostRef = useRef<{ w: World; h: History; view: World } | null>(null);
  const eMaxRef = useRef(1);
  const [play, setPlay] = useState<Play>("pause");
  const [tool, setTool] = useState<Tool>("hand");
  const [sel, setSel] = useState<number | null>(null);
  const [, bump] = useState(0);
  const redraw = () => bump((n) => (n + 1) % 1_000_000);
  const [hasSnap, setHasSnap] = useState(false);
  const [compare, setCompare] = useState(false);
  const uid = useId().replace(/:/g, "");
  const rootRef = useRef<HTMLDivElement>(null);
  // Delete / Backspace: 고른 물체·연결·지형을 지운다 (상자 자체는 그대로)
  useDeleteKey(rootRef, () => interactive && sel !== null, () => removeSel());

  const world = worldRef.current;
  const hist = histRef.current;

  // 처음 · 크기 바뀔 때: 세상 크기를 상자에 맞춘다 (상자를 키우면 공간이 넓어진다)
  useEffect(() => {
    let w = worldRef.current;
    if (!w) return;
    // 아직 손대지 않은 처음 장면은 실제 화면 크기를 잰 뒤 다시 만든다 (위쪽 물체가 화면 밖에 놓이지 않게)
    if (!touchedRef.current && !init.world && w.t === 0 && size.w > 0) {
      w = preset(ui.preset, Wm, Hm);
      worldRef.current = w;
      hist.reset(w);
      cursorRef.current = 0;
    }
    w.W = Wm;
    w.H = Hm;
    if (hist.count === 0) {
      hist.reset(w);
      cursorRef.current = 0;
    }
    redraw();
  }, [Wm, Hm]); // eslint-disable-line react-hooks/exhaustive-deps

  const touchedRef = useRef(false);
  const persist = (label: string, nextUi: UI = ui) => {
    touchedRef.current = true;
    save({ world: worldRef.current, ui: nextUi }, label);
  };

  /** 1/60 s 칸 중간이면 마저 걸어 칸에 맞춘다 */
  const settle = () => {
    const w = worldRef.current;
    if (!w) return;
    if (subRef.current > 0) {
      while (subRef.current < SUB) {
        step(w, DT, null);
        subRef.current++;
      }
      subRef.current = 0;
      hist.push(w);
      cursorRef.current = hist.count - 1;
    }
    accRef.current = 0;
  };

  /** 구조가 바뀌었다 (넣기·지우기·옮기기) → 기록을 지금부터 다시 */
  const restart = () => {
    const w = worldRef.current;
    if (!w) return;
    subRef.current = 0;
    accRef.current = 0;
    hist.reset(w);
    cursorRef.current = 0;
    ghostRef.current = null;
    setCompare(false);
  };

  const pause = (label = tr("멈춤", "Pause")) => {
    settle();
    grabRef.current = null;
    setPlay("pause");
    persist(label);
  };

  const startPlay = () => {
    settle();
    if (cursorRef.current < hist.count - 1) hist.truncate(cursorRef.current);
    setPlay("play");
  };

  const startRev = () => {
    settle();
    if (hist.count <= 1) return;
    if (cursorRef.current <= 0) cursorRef.current = hist.count - 1;
    setPlay("rev");
  };

  const stepOnce = () => {
    settle();
    if (cursorRef.current < hist.count - 1) hist.truncate(cursorRef.current);
    const w = worldRef.current;
    if (!w) return;
    for (let i = 0; i < SUB; i++) step(w, DT, null);
    hist.push(w);
    cursorRef.current = hist.count - 1;
    syncGhost();
    redraw();
  };

  const scrub = (f: number, done: boolean) => {
    settle();
    if (play !== "pause") setPlay("pause");
    cursorRef.current = f;
    const w = worldRef.current;
    if (w) hist.restore(w, f);
    syncGhost();
    redraw();
    if (done) persist(tr("시간 옮기기", "Scrub timeline"));
  };

  // 비교 유령 — 저장한 상태에서 같은 시간만큼 따로 굴린다
  const syncGhost = () => {
    const g = ghostRef.current;
    const w = worldRef.current;
    if (!g || !w) return;
    const k = Math.round((w.t - g.h.time(0)) * 60);
    if (k < 0) return;
    let guard = 0;
    while (g.h.count - 1 < k && g.h.count < g.h.cap && guard++ < 240) {
      for (let i = 0; i < SUB; i++) step(g.w, DT, null);
      g.h.push(g.w);
    }
    g.h.restore(g.view, Math.min(k, g.h.count - 1));
  };

  useLoop(play !== "pause", (dt) => {
    const w = worldRef.current;
    if (!w) return;
    if (play === "play") {
      accRef.current += dt * ui.speed;
      let n = 0;
      while (accRef.current >= DT && n < 64) {
        step(w, DT, grabRef.current);
        accRef.current -= DT;
        n++;
        if (++subRef.current === SUB) {
          subRef.current = 0;
          hist.push(w);
          cursorRef.current = hist.count - 1;
        }
      }
    } else {
      cursorRef.current -= dt * ui.speed * 60;
      if (cursorRef.current <= 0) {
        cursorRef.current = 0;
        hist.restore(w, 0);
        setPlay("pause");
        persist(tr("되감기 끝", "Rewound to start"));
      } else hist.restore(w, cursorRef.current);
    }
    syncGhost();
    redraw();
  });

  const loadPreset = (k: PresetKey) => {
    const info = PRESETS.find((p) => p.key === k);
    const w = preset(k, Wm, Hm);
    worldRef.current = w;
    snapRef.current = null;
    setHasSnap(false);
    setSel(null);
    setPlay("pause");
    eMaxRef.current = 1;
    restart();
    const next: UI = { ...ui, preset: k, trails: info?.trails ?? false };
    setUi(next);
    save({ world: w, ui: next }, tr("장면 바꾸기", "Load scene"));
  };

  const setOpt = (patch: Partial<UI>, label: string) => {
    const next = { ...ui, ...patch };
    setUi(next);
    persist(label, next);
  };

  const snapshot = () => {
    settle();
    const w = worldRef.current;
    if (!w) return;
    snapRef.current = cloneWorld(w);
    setHasSnap(true);
  };

  const toSnap = () => {
    const s = snapRef.current;
    if (!s) return;
    settle();
    worldRef.current = cloneWorld(s);
    worldRef.current.W = Wm;
    worldRef.current.H = Hm;
    setPlay("pause");
    restart();
    if (compare) {
      startGhost();
      setCompare(true); // restart()가 끈 비교를 다시 켠다
    }
    persist(tr("저장한 상태로", "Back to saved state"));
    redraw();
  };

  const startGhost = () => {
    const s = snapRef.current;
    if (!s) return;
    const g = { w: cloneWorld(s), h: new History(1800), view: cloneWorld(s) };
    g.w.W = g.view.W = Wm;
    g.w.H = g.view.H = Hm;
    g.h.reset(g.w);
    ghostRef.current = g;
    syncGhost();
  };

  const toggleCompare = (on: boolean) => {
    setCompare(on);
    if (on) startGhost();
    else ghostRef.current = null;
    redraw();
  };

  // ── 좌표
  const toWorld = (e: { clientX: number; clientY: number; currentTarget: Element }): [number, number] => {
    const [px, py] = localPoint(e.currentTarget, e.clientX, e.clientY, cw);
    return [px / SC.ppm, (ch - FLOOR_PAD - py) / SC.ppm];
  };
  const X = (x: number) => x * SC.ppm;
  const Y = (y: number) => ch - FLOOR_PAD - y * SC.ppm;

  const linkAt = (w: World, x: number, y: number): Link | null => {
    for (const l of w.links) {
      const a = nodePos(w, l.a);
      const b = nodePos(w, l.b);
      if (!a || !b) continue;
      const near = (p: [number, number], q: [number, number]) => {
        const dx = q[0] - p[0];
        const dy = q[1] - p[1];
        const L2 = dx * dx + dy * dy || 1;
        const u = Math.max(0, Math.min(1, ((x - p[0]) * dx + (y - p[1]) * dy) / L2));
        return Math.hypot(p[0] + u * dx - x, p[1] + u * dy - y) < 0.12;
      };
      // 도르래 줄은 두 가닥 (바퀴 양 끝 → 물체)
      const P = l.kind === "pulley" ? pulleyPoints(w, l) : null;
      if (P ? near(a, [P[0], P[1]]) || near(b, [P[2], P[3]]) : near(a, b)) return l;
    }
    return null;
  };

  const selBody = world.bodies.find((b) => b.id === sel) ?? null;
  const selLink = world.links.find((l) => l.id === sel) ?? null;

  const velHandle = (b: Body): [number, number] => {
    const v = Math.hypot(b.vx, b.vy);
    if (v * SC.vpx < 14) return [X(b.x) + (b.shape === "circle" ? b.r : b.hw) * SC.ppm + 16, Y(b.y)];
    return [X(b.x) + b.vx * SC.vpx, Y(b.y) - b.vy * SC.vpx];
  };

  /** 주는 가속도(일정한 힘) 손잡이 — 0이면 물체 아래쪽 */
  const accHandle = (b: Body): [number, number] => {
    const ax = b.ax ?? 0;
    const ay = b.ay ?? 0;
    if (Math.hypot(ax, ay) * SC.apx < 14) return [X(b.x), Y(b.y) + (b.shape === "circle" ? b.r : b.hh) * SC.ppm + 16];
    return [X(b.x) + ax * SC.apx, Y(b.y) - ay * SC.apx];
  };

  const onDown = (e: RPointerEvent<SVGSVGElement>) => {
    if (!interactive) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const w = worldRef.current;
    if (!w) return;
    const [x, y] = toWorld(e);
    const hit = hitTest(w, x, y);
    if (tool === "hand") {
      // 속도 손잡이 (멈춤 중, 고른 물체)
      if (play === "pause" && selBody && !selBody.fixed) {
        const [hx, hy] = velHandle(selBody);
        if (Math.hypot(hx - X(x), hy - Y(y)) < 12) {
          gestRef.current = { t: "vel", id: selBody.id };
          return;
        }
        const [qx, qy] = accHandle(selBody);
        if (Math.hypot(qx - X(x), qy - Y(y)) < 12) {
          gestRef.current = { t: "acc", id: selBody.id };
          return;
        }
      }
      if (hit) {
        setSel(hit.id);
        if (hit.kind === "body" && play === "play") {
          grabRef.current = { id: hit.id, x, y };
          gestRef.current = { t: "grab", id: hit.id };
        } else gestRef.current = { t: "move", kind: hit.kind, id: hit.id, lx: x, ly: y, moved: false };
        redraw();
        return;
      }
      const l = linkAt(w, x, y);
      setSel(l ? l.id : null);
      return;
    }
    if (tool === "erase") {
      const target = hit?.id ?? linkAt(w, x, y)?.id;
      if (target !== undefined) {
        settle();
        removeNode(w, target);
        if (sel === target) setSel(null);
        restart();
        persist(tr("지우기", "Erase"));
        redraw();
      }
      return;
    }
    if (tool === "spring" || tool === "rod" || tool === "rope") {
      const from = hit && hit.kind !== "solid" ? hit.id : null;
      const p = from !== null ? nodePos(w, from) : null;
      gestRef.current = { t: "link", kind: tool, from, x0: p ? p[0] : x, y0: p ? p[1] : y, x, y };
      redraw();
      return;
    }
    if (tool === "ramp" || tool === "wall") {
      gestRef.current = { t: "solid", kind: tool, x0: x, y0: y, x, y };
      return;
    }
    gestRef.current = { t: "place", kind: tool, x0: x, y0: y, x, y };
    redraw();
  };

  const onMove = (e: RPointerEvent<SVGSVGElement>) => {
    const g = gestRef.current;
    const w = worldRef.current;
    if (!g || !w) return;
    const [x, y] = toWorld(e);
    if (g.t === "grab") {
      if (grabRef.current) {
        grabRef.current.x = x;
        grabRef.current.y = y;
      }
    } else if (g.t === "move") {
      const dx = x - g.lx;
      const dy = y - g.ly;
      g.lx = x;
      g.ly = y;
      g.moved = true;
      if (play !== "pause") {
        settle();
        setPlay("pause");
      }
      if (g.kind === "body") {
        const b = w.bodies.find((q) => q.id === g.id);
        if (b) {
          b.x = Math.max(0, Math.min(w.W, b.x + dx));
          b.y = Math.max(0, Math.min(w.H, b.y + dy));
          b.vx = b.vy = b.w = 0;
        }
      } else if (g.kind === "anchor") {
        const a = w.anchors.find((q) => q.id === g.id);
        if (a) {
          a.x += dx;
          a.y += dy;
        }
      } else {
        const s = w.solids.find((q) => q.id === g.id);
        if (s) s.pts = s.pts.map((v, i) => v + (i % 2 ? dy : dx));
      }
    } else if (g.t === "vel") {
      const b = w.bodies.find((q) => q.id === g.id);
      if (b) {
        b.vx = (X(x) - X(b.x)) / SC.vpx;
        b.vy = (Y(b.y) - Y(y)) / SC.vpx;
        const v = Math.hypot(b.vx, b.vy);
        if (v < 0.15) b.vx = b.vy = 0;
      }
    } else if (g.t === "acc") {
      const b = w.bodies.find((q) => q.id === g.id);
      if (b) {
        let ax = (X(x) - X(b.x)) / SC.apx;
        let ay = (Y(b.y) - Y(y)) / SC.apx;
        // 손잡이가 처음 자리 근처면 0 (끄기)
        if (Math.hypot(ax, ay) < 0.4) ax = ay = 0;
        b.ax = Math.round(ax * 10) / 10;
        b.ay = Math.round(ay * 10) / 10;
      }
    } else {
      g.x = x;
      g.y = y;
    }
    redraw();
  };

  const onUp = (e: RPointerEvent<SVGSVGElement>) => {
    const g = gestRef.current;
    gestRef.current = null;
    const w = worldRef.current;
    if (!g || !w) return;
    const [x, y] = toWorld(e);
    if (g.t === "grab") {
      grabRef.current = null;
      return;
    }
    if (g.t === "move") {
      if (g.moved) {
        restart();
        persist(tr("옮기기", "Move"));
      }
      redraw();
      return;
    }
    if (g.t === "vel" || g.t === "acc") {
      restart();
      persist(g.t === "vel" ? tr("처음 속도", "Initial velocity") : tr("주는 힘", "Applied force"));
      redraw();
      return;
    }
    settle();
    if (g.t === "place") {
      const b = addBody(w, g.kind, Math.max(0.3, Math.min(w.W - 0.3, g.x0)), Math.max(0.3, Math.min(w.H - 0.3, g.y0)));
      const dpx = Math.hypot(X(x) - X(g.x0), Y(y) - Y(g.y0));
      if (dpx > 8) {
        b.vx = (X(x) - X(g.x0)) / SC.vpx;
        b.vy = (Y(g.y0) - Y(y)) / SC.vpx;
      }
      setSel(b.id);
      restart();
      persist(tr("물체 놓기", "Add object"));
    } else if (g.t === "link") {
      const hit = hitTest(w, x, y);
      let a = g.from;
      let b = hit && hit.kind !== "solid" ? hit.id : null;
      if (a === null) a = addAnchor(w, g.x0, g.y0).id;
      if (b === null || b === a) {
        if (Math.hypot(x - g.x0, y - g.y0) < 0.2) {
          // 고정점만 찍고 끝
          if (g.from === null) {
            restart();
            persist(tr("고정점", "Pivot"));
          }
          redraw();
          return;
        }
        b = addAnchor(w, x, y).id;
      }
      const l = addLink(w, g.kind, a, b, g.kind === "spring" ? { k: 40, c: 0.2 } : {});
      if (l && g.kind === "spring") l.len = Math.max(0.3, l.len * 0.8);
      if (l) setSel(l.id);
      restart();
      persist(g.kind === "spring" ? tr("용수철 잇기", "Add spring") : g.kind === "rod" ? tr("막대 잇기", "Add rod") : tr("줄 잇기", "Add rope"));
    } else if (g.t === "solid") {
      const s = g.kind === "ramp" ? addRamp(w, g.x0, g.y0, x, y) : addWall(w, g.x0, g.y0, x, y);
      if (s) {
        restart();
        persist(g.kind === "ramp" ? tr("빗면 그리기", "Add ramp") : tr("벽 그리기", "Add wall"));
      }
    }
    redraw();
  };

  // ── 읽기
  const E = energy(world);
  eMaxRef.current = Math.max(eMaxRef.current * 0.999, Math.abs(E.ke), Math.abs(E.pe), Math.abs(E.spring), Math.abs(E.total), 1e-6);
  const cur = Math.round(cursorRef.current);
  const accel = (b: Body, bi: number): [number, number] => {
    if (hist.bodies === world.bodies.length && cur >= 1) {
      const p = hist.sample(bi, cur - 1);
      const q = hist.sample(bi, cur);
      return [(q[2] - p[2]) * 60, (q[3] - p[3]) * 60];
    }
    const [fx, fy] = externalForce(world, b);
    return [fx / b.m, fy / b.m];
  };

  const ghost = compare && ghostRef.current && world.t >= ghostRef.current.h.time(0) - 1e-9 ? ghostRef.current.view : null;
  const g = gestRef.current;

  const tools: Array<{ k: Tool; icon: ReactNode; ko: string; en: string }> = [
    { k: "hand", icon: <Hand size={14} />, ko: "손", en: "Hand" },
    { k: "ball", icon: <Circle size={13} />, ko: "공", en: "Ball" },
    { k: "heavy", icon: <span style={{ width: 11, height: 11, borderRadius: 6, background: "currentColor", display: "inline-block" }} />, ko: "쇠공", en: "Iron ball" },
    { k: "feather", icon: <Feather size={13} />, ko: "깃털", en: "Feather" },
    { k: "box", icon: <Square size={12} />, ko: "상자", en: "Box" },
    { k: "spring", icon: <SpringIcon />, ko: "용수철", en: "Spring" },
    { k: "rod", icon: <RodIcon />, ko: "막대", en: "Rod" },
    { k: "rope", icon: <RopeIcon />, ko: "줄", en: "Rope" },
    { k: "ramp", icon: <Triangle size={13} />, ko: "빗면", en: "Ramp" },
    { k: "wall", icon: <WallIcon />, ko: "벽", en: "Wall" },
    { k: "erase", icon: <Eraser size={13} />, ko: "지우개", en: "Eraser" },
  ];

  const hint =
    tool === "hand"
      ? play === "play"
        ? tr("물체를 잡아 던져 보세요", "Grab an object and throw it")
        : tr("끌어 옮기기 · 파란 점 = 처음 속도 · 주황 네모 = 힘", "Drag to move · blue dot = velocity · orange square = force")
      : tool === "spring" || tool === "rod" || tool === "rope"
        ? tr("물체(또는 빈 곳)에서 물체로 끌어 잇기", "Drag from an object (or empty space) to another object")
        : tool === "ramp" || tool === "wall"
          ? tr("끌어서 그리기", "Drag to draw")
          : tool === "erase"
            ? tr("지울 것을 누르기", "Tap something to remove it")
            : tr("누르면 놓기 · 끌면 그 방향으로 던지기", "Tap to place · drag to launch it");

  const presetNote = PRESETS.find((p) => p.key === ui.preset)?.note;

  return (
    <div ref={rootRef} style={{ width, height, display: "flex", flexDirection: "column" }}>
      <Row style={{ padding: "6px 8px 4px" }}>
        <Pick name={tr("장면", "Scene")} value={ui.preset} options={PRESETS.map((p) => ({ key: p.key, label: tr(p.ko, p.en) }))} onChange={loadPreset} />
        {tools.map((t) => (
          <Pill key={t.k} on={tool === t.k} title={tr(t.ko, t.en)} onClick={() => setTool(t.k)} style={{ padding: "2px 8px" }}>
            {t.icon}
            {width >= 900 && <span>{tr(t.ko, t.en)}</span>}
          </Pill>
        ))}
      </Row>
      <div ref={stageRef} style={{ position: "relative", flex: 1, minHeight: 0 }}>
        <svg
          width={cw}
          height={ch}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          style={{ display: "block", touchAction: "none", cursor: tool === "hand" ? (play === "play" ? "grab" : "default") : tool === "erase" ? "not-allowed" : "crosshair" }}
        >
          <defs>
            <pattern id={`h${uid}`} width={7} height={7} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width={7} height={7} fill="#F3F5F8" />
              <line x1={0} y1={0} x2={0} y2={7} stroke="#C4CAD3" strokeWidth={1.2} />
            </pattern>
            <radialGradient id={`b${uid}`} cx="35%" cy="30%" r="75%">
              <stop offset="0" stopColor="#FFFFFF" />
              <stop offset="1" stopColor="#BFD3F2" />
            </radialGradient>
            <radialGradient id={`i${uid}`} cx="35%" cy="30%" r="80%">
              <stop offset="0" stopColor="#C9CED6" />
              <stop offset="1" stopColor="#3F4651" />
            </radialGradient>
            <radialGradient id={`s${uid}`} cx="50%" cy="50%" r="50%">
              <stop offset="0" stopColor="#FFF4C2" />
              <stop offset="0.6" stopColor="#FBBF24" />
              <stop offset="1" stopColor="#F59E0B" />
            </radialGradient>
            <linearGradient id={`w${uid}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#F7E9D3" />
              <stop offset="1" stopColor="#E9CFA9" />
            </linearGradient>
          </defs>
          {/* 1 m 격자 */}
          <path
            d={
              Array.from({ length: Math.floor(Wm) + 1 }, (_, i) => `M${X(i)},0V${Y(0)}`).join("") +
              Array.from({ length: Math.floor(Hm) + 1 }, (_, i) => `M0,${Y(i)}H${cw}`).join("")
            }
            stroke={C.grid}
            strokeWidth={1}
          />
          {/* 바닥 */}
          {world.params.floor && (
            <g>
              <rect x={0} y={Y(0)} width={cw} height={FLOOR_PAD} fill={`url(#h${uid})`} />
              <line x1={0} y1={Y(0)} x2={cw} y2={Y(0)} stroke={C.ink} strokeWidth={1.5} />
            </g>
          )}
          {/* 1 m 자 */}
          <g transform={`translate(${12},${Y(0) - 8})`} fontFamily={SERIF} fontSize={10.5} fill={C.muted}>
            <path d={`M0,-3V3M0,0H${SC.ppm}M${SC.ppm},-3V3`} stroke={C.muted} strokeWidth={1} />
            <text x={SC.ppm / 2} y={-6} textAnchor="middle">
              1 m
            </text>
          </g>
          {/* 중심 중력 */}
          {world.params.central && <circle cx={X(world.params.central.x)} cy={Y(world.params.central.y)} r={3} fill="none" stroke={C.muted} />}
          {/* 지형 */}
          {world.solids.map((s) => (
            <path
              key={s.id}
              d={`M${s.pts.map((v, i) => (i % 2 ? Y(v) : X(v)).toFixed(1)).join(" ").replace(/(\S+) (\S+)/g, "$1,$2")}Z`}
              fill={`url(#h${uid})`}
              stroke={sel === s.id ? C.accent : C.ink}
              strokeWidth={1.4}
              strokeLinejoin="round"
            />
          ))}
          {/* 자취 (0.1 s마다 점 — 스트로보 사진처럼) */}
          {ui.trails && hist.bodies === world.bodies.length && <Trails hist={hist} cur={cur} world={world} X={X} Y={Y} />}
          {/* 연결 */}
          {world.links.map((l) => (
            <LinkView key={l.id} w={world} l={l} X={X} Y={Y} on={sel === l.id} />
          ))}
          {/* 비교 유령 */}
          {ghost && (
            <g opacity={0.3}>
              {ghost.links.map((l) => (
                <LinkView key={l.id} w={ghost} l={l} X={X} Y={Y} on={false} />
              ))}
              {ghost.bodies.map((b) => (
                <BodyView key={b.id} b={b} X={X} Y={Y} uid={uid} on={false} />
              ))}
            </g>
          )}
          {/* 고정점 */}
          {world.anchors.map((a) => (
            <g key={a.id}>
              <path d={`M${X(a.x) - 7},${Y(a.y) - 7}H${X(a.x) + 7}`} stroke={C.ink} strokeWidth={1.4} />
              <path d={[0, 1, 2, 3].map((i) => `M${X(a.x) - 6 + i * 4},${Y(a.y) - 7}l3,-4`).join("")} stroke={C.ink} strokeWidth={0.9} />
              <circle cx={X(a.x)} cy={Y(a.y)} r={3.4} fill="#fff" stroke={sel === a.id ? C.accent : C.ink} strokeWidth={1.4} />
            </g>
          ))}
          {/* 물체 */}
          {world.bodies.map((b) => (
            <BodyView key={b.id} b={b} X={X} Y={Y} uid={uid} on={sel === b.id} />
          ))}
          {/* 화살표 */}
          {world.bodies.map((b, bi) => {
            if (b.fixed) return null;
            const out: ReactNode[] = [];
            const v = Math.hypot(b.vx, b.vy);
            if (ui.showV && v > 0.05) out.push(<Arrow key="v" x1={X(b.x)} y1={Y(b.y)} x2={X(b.x) + clampLen(b.vx * SC.vpx, b.vy * SC.vpx, 180)[0]} y2={Y(b.y) - clampLen(b.vx * SC.vpx, b.vy * SC.vpx, 180)[1]} color={C.accent} label={`${fmt(v, 1)} m/s`} />);
            if (ui.showA) {
              const [ax, ay] = accel(b, bi);
              const a = Math.hypot(ax, ay);
              if (a > 0.1) {
                const [lx, ly] = clampLen(ax * SC.apx, ay * SC.apx, 140);
                out.push(<Arrow key="a" x1={X(b.x)} y1={Y(b.y)} x2={X(b.x) + lx} y2={Y(b.y) - ly} color={C.orange} label={`${fmt(a, 1)} m/s²`} labelSide={-1} />);
              }
            }
            const fa = Math.hypot(b.ax ?? 0, b.ay ?? 0);
            if (fa > 0.01) {
              const [lx, ly] = clampLen((b.ax ?? 0) * SC.apx, (b.ay ?? 0) * SC.apx, 160);
              out.push(
                <g key="f" opacity={0.9}>
                  <line x1={X(b.x)} y1={Y(b.y)} x2={X(b.x) + lx} y2={Y(b.y) - ly} stroke={C.orange} strokeWidth={1.4} strokeDasharray="4 3" />
                  <Arrow x1={X(b.x) + lx * 0.7} y1={Y(b.y) - ly * 0.7} x2={X(b.x) + lx} y2={Y(b.y) - ly} color={C.orange} width={1.4} label={`F ${fmt(b.m * fa, 1)} N`} labelSide={-1} />
                </g>,
              );
            }
            return <g key={b.id}>{out}</g>;
          })}
          {/* 속도 손잡이 */}
          {interactive && tool === "hand" && play === "pause" && selBody && !selBody.fixed && (
            <g>
              <circle cx={velHandle(selBody)[0]} cy={velHandle(selBody)[1]} r={6} fill="#fff" stroke={C.accent} strokeWidth={1.6} style={{ cursor: "move" }} />
              <rect x={accHandle(selBody)[0] - 5.5} y={accHandle(selBody)[1] - 5.5} width={11} height={11} rx={2} fill="#fff" stroke={C.orange} strokeWidth={1.6} style={{ cursor: "move" }} />
            </g>
          )}
          {/* 그리는 중 미리보기 */}
          {g?.t === "place" && (
            <g>
              <BodyView b={{ ...addBodyPreview(g.kind), x: g.x0, y: g.y0 }} X={X} Y={Y} uid={uid} on={false} faint />
              {Math.hypot(X(g.x) - X(g.x0), Y(g.y) - Y(g.y0)) > 8 && <Arrow x1={X(g.x0)} y1={Y(g.y0)} x2={X(g.x)} y2={Y(g.y)} color={C.accent} label={`${fmt(Math.hypot(X(g.x) - X(g.x0), Y(g.y) - Y(g.y0)) / SC.vpx, 1)} m/s`} />}
            </g>
          )}
          {g?.t === "link" && <line x1={X(g.x0)} y1={Y(g.y0)} x2={X(g.x)} y2={Y(g.y)} stroke={C.accent} strokeWidth={1.5} strokeDasharray="5 4" />}
          {g?.t === "solid" && <line x1={X(g.x0)} y1={Y(g.y0)} x2={X(g.x)} y2={Y(g.y)} stroke={C.accent} strokeWidth={g.kind === "wall" ? 8 : 1.5} strokeOpacity={g.kind === "wall" ? 0.35 : 1} strokeDasharray={g.kind === "ramp" ? "5 4" : undefined} strokeLinecap="round" />}
        </svg>
        {/* 읽기 판 */}
        {ui.showE && (
          <Panel style={{ right: 8, top: 8, width: 150 }}>
            <div style={{ fontWeight: 600, marginBottom: 3 }}>{tr("에너지", "Energy")}</div>
            <EBar label="K" v={E.ke} max={eMaxRef.current} color={C.accent} />
            <EBar label="U" v={E.pe} max={eMaxRef.current} color={C.orange} />
            {world.links.some((l) => l.kind === "spring") && <EBar label="Uₛ" v={E.spring} max={eMaxRef.current} color={C.green} />}
            <EBar label="E" v={E.total} max={eMaxRef.current} color={C.ink} />
          </Panel>
        )}
        {(selBody || selLink) && (
          <Panel style={{ left: 8, top: 8, minWidth: 128 }}>
            {selBody ? <BodyReadout w={world} b={selBody} a={accel(selBody, world.bodies.indexOf(selBody))} /> : selLink ? <LinkReadout w={world} l={selLink} /> : null}
          </Panel>
        )}
        <div style={{ position: "absolute", left: 12, bottom: FLOOR_PAD + 26, fontFamily: SERIF, fontSize: 13, color: C.ink, pointerEvents: "none" }}>
          <i>t</i> = {fmt(world.t, 2)} s
        </div>
      </div>
      {presetNote && <Note style={{ margin: "2px 6px 0" }}>{tr(...presetNote)}</Note>}
      {interactive && <Note style={{ margin: "2px 6px 0" }}>{hint}</Note>}
      {/* 시간 */}
      <Row style={{ padding: "5px 6px 2px", gap: 6 }}>
        <Pill title={tr("처음으로", "Back to start")} onClick={() => scrub(0, true)}>
          <SkipBack size={13} />
        </Pill>
        <Pill title={tr("거꾸로 재생", "Play backwards")} on={play === "rev"} onClick={() => (play === "rev" ? pause() : startRev())} disabled={hist.count <= 1}>
          <Rewind size={13} />
        </Pill>
        <Pill title={play === "play" ? tr("멈춤", "Pause") : tr("재생", "Play")} on={play === "play"} onClick={() => (play === "play" ? pause() : startPlay())} style={{ minWidth: 40 }}>
          {play === "play" ? <Pause size={14} /> : <Play size={14} />}
        </Pill>
        <Pill title={tr("한 걸음 (1/60초)", "Step (1/60 s)")} onClick={stepOnce} disabled={play !== "pause"}>
          <StepForward size={13} />
        </Pill>
        <input
          type="range"
          aria-label={tr("타임라인", "Timeline")}
          title={tr("타임라인 — 끌어서 앞뒤로", "Timeline — drag to scrub")}
          min={0}
          max={Math.max(1, hist.count - 1)}
          step={0.01}
          value={Math.min(cursorRef.current, Math.max(1, hist.count - 1))}
          onChange={(e) => scrub(Number(e.target.value), false)}
          onPointerUp={(e) => scrub(Number(e.currentTarget.value), true)}
          style={{ flex: "1 1 120px", minWidth: 120, accentColor: C.accent, touchAction: "pan-x" }}
        />
        <Pick name={tr("재생 속도", "Playback speed")} value={String(ui.speed)} options={SPEEDS.map((s) => ({ key: String(s), label: `${s}×` }))} onChange={(v) => setOpt({ speed: Number(v) }, tr("재생 속도", "Playback speed"))} />
        <Pill title={tr("지금 상태 저장 (비교용)", "Save this state (to compare)")} onClick={snapshot} on={false}>
          <Pin size={13} />
          {width >= 600 && <span>{tr("저장", "Save")}</span>}
        </Pill>
        <Pill title={tr("저장한 상태로 돌아가기", "Back to the saved state")} onClick={toSnap} disabled={!hasSnap}>
          <Undo2 size={13} />
        </Pill>
        <Pill title={tr("비교 — 저장한 상태를 흐리게 같이 돌리기", "Compare — run the saved state as a faint ghost")} on={compare} onClick={() => toggleCompare(!compare)} disabled={!hasSnap}>
          <Layers size={13} />
          {width >= 600 && <span>{tr("비교", "Compare")}</span>}
        </Pill>
      </Row>
      {/* 설정 */}
      <Row style={{ padding: "3px 8px 6px", minHeight: 34 }}>
        {selBody && !selBody.fixed ? (
          <>
            <span style={{ fontSize: 12.5, fontWeight: 600 }}>{tr(...KIND_NAME[selBody.kind])}</span>
            <Range label="m" name={tr("질량", "Mass")} value={Math.log10(selBody.m)} min={-3} max={2} step={0.01} show={`${selBody.m < 0.1 ? fmt(selBody.m * 1000, 0) + " g" : fmt(selBody.m, selBody.m < 10 ? 2 : 1) + " kg"}`} width={180} onChange={(v, done) => editBody((b) => (b.m = 10 ** v), done, tr("질량", "Mass"))} />
            <Range label="e" name={tr("반발 계수", "Restitution")} value={selBody.e} min={0} max={1} step={0.01} show={fmt(selBody.e, 2)} width={140} onChange={(v, done) => editBody((b) => (b.e = v), done, tr("반발 계수", "Restitution"))} />
            <Range label="μ" name={tr("마찰 계수", "Friction")} value={selBody.mu} min={0} max={1.2} step={0.01} show={fmt(selBody.mu, 2)} width={140} onChange={(v, done) => editBody((b) => (b.mu = v), done, tr("마찰 계수", "Friction"))} />
            <span style={{ display: "inline-flex", flexWrap: "wrap", alignItems: "center", rowGap: 4 }}>
              <Num label={<span style={{ color: C.accent }}>v₀</span>} name={tr("속력 (m/s)", "Speed (m/s)")} value={Math.hypot(selBody.vx, selBody.vy)} unit="m/s" min={0} max={60} onCommit={(v) => editBody((b) => setPolar(b, "v", v, null), true, tr("처음 속도", "Initial velocity"))} />
              <Num label="θ" name={tr("속도 방향 (°, 오른쪽 0°, 반시계)", "Velocity direction (°, 0° = right, counterclockwise)")} value={deg(selBody.vx, selBody.vy)} unit="°" step={5} digits={0} width={52} onCommit={(t) => editBody((b) => setPolar(b, "v", null, t), true, tr("속도 방향", "Velocity direction"))} />
              <Num label={<span style={{ color: C.orange }}>a</span>} name={tr("주는 가속도 (m/s²) — 일정한 힘 F = ma", "Applied acceleration (m/s²) — constant force F = ma")} value={Math.hypot(selBody.ax ?? 0, selBody.ay ?? 0)} unit="m/s²" min={0} max={100} onCommit={(v) => editBody((b) => setPolar(b, "a", v, null), true, tr("주는 힘", "Applied force"))} />
              <Num label="φ" name={tr("힘 방향 (°)", "Force direction (°)")} value={deg(selBody.ax ?? 0, selBody.ay ?? 0)} unit="°" step={5} digits={0} width={52} onCommit={(t) => editBody((b) => setPolar(b, "a", null, t), true, tr("힘 방향", "Force direction"))} />
            </span>
            <Pill title={tr("지우기", "Delete")} onClick={() => removeSel()}>
              <Trash2 size={13} />
            </Pill>
            <Pill title={tr("선택 해제", "Deselect")} onClick={() => setSel(null)}>
              <Close size={13} />
            </Pill>
          </>
        ) : selLink ? (
          <>
            <span style={{ fontSize: 12.5, fontWeight: 600 }}>{linkName(selLink)}</span>
            {selLink.kind === "spring" && <Range label="k" name={tr("용수철 상수", "Spring constant")} value={selLink.k} min={2} max={300} step={1} show={`${fmt(selLink.k, 0)} N/m`} width={190} onChange={(v, done) => editLink((l) => (l.k = v), done, tr("용수철 상수", "Spring constant"))} />}
            {selLink.kind === "spring" && <Range label="c" name={tr("감쇠", "Damping")} value={selLink.c} min={0} max={5} step={0.05} show={fmt(selLink.c, 2)} width={140} onChange={(v, done) => editLink((l) => (l.c = v), done, tr("감쇠", "Damping"))} />}
            <Range label="L₀" name={tr("길이", "Length")} value={selLink.len} min={0.2} max={6} step={0.05} show={`${fmt(selLink.len, 2)} m`} width={170} onChange={(v, done) => editLink((l) => (l.len = v), done, tr("길이", "Length"))} />
            <Pill title={tr("지우기", "Delete")} onClick={() => removeSel()}>
              <Trash2 size={13} />
            </Pill>
            <Pill title={tr("선택 해제", "Deselect")} onClick={() => setSel(null)}>
              <Close size={13} />
            </Pill>
          </>
        ) : (
          <>
            <Range label="g" name={tr("중력 가속도", "Gravity")} value={world.params.g} min={0} max={25} step={0.01} show={`${fmt(world.params.g, 2)}`} width={150} onChange={(v, done) => editWorld((w) => (w.params.g = v), done, tr("중력", "Gravity"))} />
            <Seg
              size="s"
              value={(GRAVITY.find((q) => Math.abs(q.g - world.params.g) < 0.005)?.ko ?? "") as string}
              options={GRAVITY.map((q) => ({ key: q.ko, label: tr(q.ko, q.en) }))}
              onChange={(k) => editWorld((w) => (w.params.g = GRAVITY.find((q) => q.ko === k)?.g ?? 9.8), true, tr("중력", "Gravity"))}
            />
            <Seg size="s" value={world.params.air ? "air" : "vac"} options={[{ key: "air", label: tr("공기", "Air") }, { key: "vac", label: tr("진공", "Vacuum") }]} onChange={(k) => editWorld((w) => (w.params.air = k === "air"), true, tr("공기 저항", "Air resistance"))} />
            {world.params.air && <Range label="ρ" name={tr("공기 밀도", "Air density")} value={world.params.rho} min={0.1} max={6} step={0.05} show={`${fmt(world.params.rho, 2)}`} width={130} onChange={(v, done) => editWorld((w) => (w.params.rho = v), done, tr("공기 밀도", "Air density"))} />}
            <Toggle on={ui.showV} onChange={(v) => setOpt({ showV: v }, tr("속도 화살표", "Velocity arrows"))}>
              <i style={{ fontFamily: SERIF, color: ui.showV ? undefined : C.accent }}>v</i>
            </Toggle>
            <Toggle on={ui.showA} onChange={(v) => setOpt({ showA: v }, tr("가속도 화살표", "Acceleration arrows"))}>
              <i style={{ fontFamily: SERIF, color: ui.showA ? undefined : C.orange }}>a</i>
            </Toggle>
            <Toggle on={ui.trails} onChange={(v) => setOpt({ trails: v }, tr("자취", "Trails"))}>
              {tr("자취", "Trails")}
            </Toggle>
            <Toggle on={ui.showE} onChange={(v) => setOpt({ showE: v }, tr("에너지", "Energy"))}>
              {tr("에너지", "Energy")}
            </Toggle>
          </>
        )}
      </Row>
    </div>
  );

  function editBody(f: (b: Body) => void, done: boolean, label: string) {
    const b = worldRef.current?.bodies.find((q) => q.id === sel);
    if (!b) return;
    f(b);
    if (done) {
      settle();
      restart();
      persist(label);
    }
    redraw();
  }
  function editLink(f: (l: Link) => void, done: boolean, label: string) {
    const l = worldRef.current?.links.find((q) => q.id === sel);
    if (!l) return;
    f(l);
    if (done) {
      settle();
      restart();
      persist(label);
    }
    redraw();
  }
  function editWorld(f: (w: World) => void, done: boolean, label: string) {
    const w = worldRef.current;
    if (!w) return;
    f(w);
    if (done) {
      settle();
      if (cursorRef.current < hist.count - 1) hist.truncate(cursorRef.current);
      persist(label);
    }
    redraw();
  }
  function removeSel() {
    const w = worldRef.current;
    if (!w || sel === null) return;
    settle();
    removeNode(w, sel);
    setSel(null);
    restart();
    persist(tr("지우기", "Delete"));
  }
}

// ─────────────────────────────────────────────────────────── 그림 조각

/** 벡터 방향 (°, 오른쪽 0°, 반시계 +) */
function deg(x: number, y: number): number {
  if (Math.hypot(x, y) < 1e-9) return 0;
  return Math.round((Math.atan2(y, x) * 180) / Math.PI);
}

/** 크기·방향 중 하나만 바꿔 속도(v) 또는 주는 가속도(a)에 넣기 */
function setPolar(b: Body, which: "v" | "a", mag: number | null, angDeg: number | null): void {
  const x = which === "v" ? b.vx : (b.ax ?? 0);
  const y = which === "v" ? b.vy : (b.ay ?? 0);
  const m = mag ?? Math.hypot(x, y);
  const t = ((angDeg ?? deg(x, y)) * Math.PI) / 180;
  const nx = Math.abs(m * Math.cos(t)) < 1e-9 ? 0 : m * Math.cos(t);
  const ny = Math.abs(m * Math.sin(t)) < 1e-9 ? 0 : m * Math.sin(t);
  if (which === "v") {
    b.vx = nx;
    b.vy = ny;
  } else {
    b.ax = nx;
    b.ay = ny;
  }
}

function clampLen(x: number, y: number, max: number): [number, number] {
  const L = Math.hypot(x, y);
  return L > max ? [(x / L) * max, (y / L) * max] : [x, y];
}

function addBodyPreview(kind: BodyKind): Body {
  const w = { W: 1, H: 1, t: 0, bodies: [], solids: [], anchors: [], links: [], params: { g: 0, air: false, rho: 0, floor: false, walls: false, ceiling: false, central: null }, nextId: -1 } as World;
  return addBody(w, kind, 0, 0);
}

type Map1 = (v: number) => number;

function BodyView({ b, X, Y, uid, on, faint }: { b: Body; X: Map1; Y: Map1; uid: string; on: boolean; faint?: boolean }) {
  const ppm = X(1) - X(0);
  const cx = X(b.x);
  const cy = Y(b.y);
  const ring = on ? <circle cx={cx} cy={cy} r={(b.shape === "circle" ? b.r : Math.hypot(b.hw, b.hh)) * ppm + 5} fill="none" stroke={C.accent} strokeWidth={1.3} strokeDasharray="4 3" /> : null;
  const op = faint || b.ghost ? 0.4 : 1;
  if (b.kind === "feather") {
    const R = b.r * ppm;
    const ang = (-b.a * 180) / Math.PI + Math.sin(b.x * 3) * 18 - 30;
    return (
      <g opacity={op}>
        {ring}
        <g transform={`translate(${cx},${cy}) rotate(${ang})`}>
          <path d={`M${-R * 1.6},0 C${-R * 0.6},${-R * 0.95} ${R * 0.9},${-R * 0.85} ${R * 1.6},0 C${R * 0.9},${R * 0.7} ${-R * 0.6},${R * 0.8} ${-R * 1.6},0Z`} fill="#FBF5EA" stroke="#9A8263" strokeWidth={1} />
          <path d={Array.from({ length: 7 }, (_, i) => { const x = -R * 1.1 + i * R * 0.36; return `M${x},0l${R * 0.28},${-R * 0.55}M${x},0l${R * 0.28},${R * 0.5}`; }).join("")} stroke="#C9B79C" strokeWidth={0.7} />
          <path d={`M${-R * 2.1},${R * 0.12} Q0,${-R * 0.12} ${R * 1.6},0`} fill="none" stroke="#7D6649" strokeWidth={1.2} strokeLinecap="round" />
        </g>
      </g>
    );
  }
  if (b.shape === "circle") {
    const R = b.r * ppm;
    const fill = b.kind === "heavy" ? `url(#i${uid})` : b.kind === "sun" ? `url(#s${uid})` : `url(#b${uid})`;
    return (
      <g opacity={op}>
        {b.kind === "sun" && <circle cx={cx} cy={cy} r={R * 1.6} fill="#FDE68A" opacity={0.25} />}
        {ring}
        <circle cx={cx} cy={cy} r={R} fill={fill} stroke={b.kind === "sun" ? "#D97706" : C.ink} strokeWidth={1.4} />
        {b.kind !== "sun" && <line x1={cx} y1={cy} x2={cx + Math.cos(b.a) * R * 0.8} y2={cy - Math.sin(b.a) * R * 0.8} stroke={b.kind === "heavy" ? "#E5E7EB" : "#5B7DB8"} strokeWidth={1.1} strokeLinecap="round" />}
      </g>
    );
  }
  const v = boxVerts(b);
  const d = `M${[0, 1, 2, 3].map((i) => `${X(v[2 * i] as number).toFixed(1)},${Y(v[2 * i + 1] as number).toFixed(1)}`).join("L")}Z`;
  return (
    <g opacity={op}>
      {ring}
      <path d={d} fill={`url(#w${uid})`} stroke={C.ink} strokeWidth={1.4} strokeLinejoin="round" />
      <path d={`M${X(v[0] as number)},${Y(v[1] as number)}L${X(v[4] as number)},${Y(v[5] as number)}`} stroke="#C9A97A" strokeWidth={0.8} />
    </g>
  );
}

function LinkView({ w, l, X, Y, on }: { w: World; l: Link; X: Map1; Y: Map1; on: boolean }) {
  const a = nodePos(w, l.a);
  const b = nodePos(w, l.b);
  if (!a || !b) return null;
  const x1 = X(a[0]);
  const y1 = Y(a[1]);
  const x2 = X(b[0]);
  const y2 = Y(b[1]);
  const color = on ? C.accent : C.ink;
  if (l.kind === "pulley") {
    const P = pulleyPoints(w, l);
    if (!P) return null;
    const r = (P[2] - P[0]) / 2;
    const ppm = X(1) - X(0);
    const ax = X(P[0] + r);
    const ay = Y(P[1]);
    const rope = on ? C.accent : "#8B6B4A";
    return (
      <g>
        <path d={`M${x1},${y1}L${X(P[0])},${Y(P[1])}A${r * ppm},${r * ppm} 0 0 1 ${X(P[2])},${Y(P[3])}L${x2},${y2}`} fill="none" stroke={rope} strokeWidth={1.6} strokeLinecap="round" />
        <circle cx={ax} cy={ay} r={r * ppm - 1.5} fill="#F3F5F8" stroke={color} strokeWidth={1.4} />
        <circle cx={ax} cy={ay} r={2.4} fill={color} />
      </g>
    );
  }
  if (l.kind === "rod") return <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={color} strokeWidth={2} strokeLinecap="round" />;
  if (l.kind === "rope") {
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const sag = Math.max(0, l.len - d) * (X(1) - X(0)) * 0.7;
    return <path d={`M${x1},${y1}Q${(x1 + x2) / 2},${(y1 + y2) / 2 + sag} ${x2},${y2}`} fill="none" stroke={on ? C.accent : "#8B6B4A"} strokeWidth={1.6} strokeLinecap="round" />;
  }
  // 용수철 지그재그 — 감은 수는 그대로, 늘면 간격이 넓어진다
  const L = Math.hypot(x2 - x1, y2 - y1) || 1;
  const ux = (x2 - x1) / L;
  const uy = (y2 - y1) / L;
  const nx = -uy;
  const ny = ux;
  const coils = 12;
  const lead = Math.min(10, L * 0.15);
  const amp = 6;
  let d = `M${x1},${y1}L${x1 + ux * lead},${y1 + uy * lead}`;
  for (let i = 0; i < coils * 2; i++) {
    const s = lead + ((i + 0.5) / (coils * 2)) * (L - 2 * lead);
    const side = i % 2 ? -amp : amp;
    d += `L${x1 + ux * s + nx * side},${y1 + uy * s + ny * side}`;
  }
  d += `L${x2 - ux * lead},${y2 - uy * lead}L${x2},${y2}`;
  return <path d={d} fill="none" stroke={on ? C.accent : C.green} strokeWidth={1.3} strokeLinejoin="round" />;
}

function Trails({ hist, cur, world, X, Y }: { hist: History; cur: number; world: World; X: Map1; Y: Map1 }) {
  const from = Math.max(0, cur - 600);
  return (
    <g>
      {world.bodies.map((b, bi) => {
        if (b.fixed) return null;
        let line = "";
        const dots: ReactNode[] = [];
        for (let i = from; i <= cur; i += 2) {
          const [x, y] = hist.sample(bi, i);
          line += `${line ? "L" : "M"}${X(x).toFixed(1)},${Y(y).toFixed(1)}`;
          if ((i - from) % 6 === 0) dots.push(<circle key={i} cx={X(x)} cy={Y(y)} r={1.8} fill={C.accent} opacity={0.25 + (0.5 * (i - from)) / Math.max(1, cur - from)} />);
        }
        return (
          <g key={b.id}>
            <path d={line} fill="none" stroke={C.accent} strokeOpacity={0.22} strokeWidth={1.4} />
            {dots}
          </g>
        );
      })}
    </g>
  );
}

function EBar({ label, v, max, color }: { label: string; v: number; max: number; color: string }) {
  const k = Math.max(-1, Math.min(1, v / max));
  return (
    <div style={{ display: "grid", gridTemplateColumns: "18px 1fr 50px", alignItems: "center", gap: 5, height: 16 }}>
      <i style={{ fontFamily: SERIF, color }}>{label}</i>
      <span style={{ position: "relative", height: 7, background: C.grid, borderRadius: 4 }}>
        <span style={{ position: "absolute", left: k >= 0 ? 0 : `${(1 + k) * 100}%`, width: `${Math.abs(k) * 100}%`, top: 0, bottom: 0, background: color, borderRadius: 4, opacity: 0.85 }} />
      </span>
      <span style={{ fontFamily: SERIF, textAlign: "right" }}>{fmt(v, Math.abs(v) < 10 ? 2 : 1)} J</span>
    </div>
  );
}

function BodyReadout({ w, b, a }: { w: World; b: Body; a: [number, number] }) {
  const v = Math.hypot(b.vx, b.vy);
  const am = Math.hypot(a[0], a[1]);
  const fa = Math.hypot(b.ax ?? 0, b.ay ?? 0);
  // 원운동: 고정점에 막대·줄로 묶였거나 중심 중력 — 반지름, 접선 속력, 구심력
  let center: [number, number] | null = null;
  for (const l of w.links) {
    if (l.kind === "spring") continue;
    const other = l.a === b.id ? l.b : l.b === b.id ? l.a : null;
    const an = other === null ? undefined : w.anchors.find((q) => q.id === other);
    if (an) center = [an.x, an.y];
  }
  if (!center && w.params.central) center = [w.params.central.x, w.params.central.y];
  let circ: { r: number; vt: number } | null = null;
  if (center) {
    const dx = b.x - center[0];
    const dy = b.y - center[1];
    const r = Math.hypot(dx, dy);
    if (r > 0.05) circ = { r, vt: Math.abs(dx * b.vy - dy * b.vx) / r };
  }
  const row = (k: ReactNode, val: string) => (
    <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
      <span style={{ fontFamily: SERIF, fontStyle: "italic" }}>{k}</span>
      <span style={{ fontFamily: SERIF }}>{val}</span>
    </div>
  );
  return (
    <>
      <div style={{ fontWeight: 600, marginBottom: 2 }}>{tr(...KIND_NAME[b.kind])}</div>
      {row("m", b.m < 0.1 ? `${fmt(b.m * 1000, 1)} g` : `${fmt(b.m, 2)} kg`)}
      {row(<span style={{ color: C.accent }}>v</span>, `${fmt(v, 2)} m/s · ${deg(b.vx, b.vy)}°`)}
      {row(<span style={{ color: C.orange }}>a</span>, `${fmt(am, 2)} m/s²`)}
      {fa > 0 && row(<span style={{ color: C.orange }}>F</span>, `${fmt(b.m * fa, 2)} N · ${deg(b.ax ?? 0, b.ay ?? 0)}°`)}
      {row("p", `${fmt(b.m * v, 2)} kg·m/s`)}
      {row("K", `${fmt(0.5 * b.m * v * v, 2)} J`)}
      {row("h", `${fmt(b.y, 2)} m`)}
      {circ && (
        <div style={{ borderTop: `1px solid ${C.line}`, marginTop: 3, paddingTop: 3 }}>
          {row("r", `${fmt(circ.r, 2)} m`)}
          {row("ω", `${fmt(circ.vt / circ.r, 2)} rad/s`)}
          {row(
            <>
              F<sub>c</sub> = mv²/r
            </>,
            `${fmt((b.m * circ.vt * circ.vt) / circ.r, 2)} N`,
          )}
        </div>
      )}
    </>
  );
}

function linkName(l: Link): string {
  return l.kind === "spring" ? tr("용수철", "Spring") : l.kind === "rod" ? tr("막대", "Rod") : l.kind === "pulley" ? tr("도르래 줄", "Pulley rope") : tr("줄", "Rope");
}

function LinkReadout({ w, l }: { w: World; l: Link }) {
  const a = nodePos(w, l.a);
  const b = nodePos(w, l.b);
  const P = l.kind === "pulley" ? pulleyPoints(w, l) : null;
  const d = a && b ? (P ? Math.hypot(a[0] - P[0], a[1] - P[1]) + Math.hypot(b[0] - P[2], b[1] - P[3]) : Math.hypot(b[0] - a[0], b[1] - a[1])) : l.len;
  return (
    <>
      <div style={{ fontWeight: 600, marginBottom: 2 }}>{linkName(l)}</div>
      <div style={{ fontFamily: SERIF }}>
        <i>L</i> = {fmt(d, 2)} m
      </div>
      {l.kind === "pulley" && (
        <div style={{ fontFamily: SERIF }}>
          <i>T</i> = {fmt(pulleyTension(w, l), 1)} N
        </div>
      )}
      {l.kind === "spring" && (
        <>
          <div style={{ fontFamily: SERIF }}>
            <i>x</i> = {fmt(d - l.len, 2)} m
          </div>
          <div style={{ fontFamily: SERIF }}>
            <i>F</i> = −<i>kx</i> = {fmt(-l.k * (d - l.len), 1)} N
          </div>
        </>
      )}
    </>
  );
}

function SpringIcon() {
  return (
    <svg width={16} height={12} viewBox="0 0 16 12" fill="none" stroke="currentColor" strokeWidth={1.4} strokeLinejoin="round">
      <path d="M0,6H2L3.5,2L5.5,10L7.5,2L9.5,10L11.5,2L13,6H16" />
    </svg>
  );
}
function RodIcon() {
  return (
    <svg width={14} height={14} viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth={1.4}>
      <path d="M2,1H12M7,1L7,9.5" />
      <circle cx={7} cy={11} r={2.4} fill="currentColor" />
    </svg>
  );
}
function RopeIcon() {
  return (
    <svg width={14} height={14} viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth={1.4} strokeLinecap="round">
      <path d="M2,1H12M7,1C9,3.5 5,6 7,9.5" />
      <circle cx={7} cy={11} r={2.4} />
    </svg>
  );
}
function WallIcon() {
  return (
    <svg width={14} height={14} viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth={1.3}>
      <rect x={1.5} y={5} width={11} height={4} rx={0.6} />
      <path d="M4,5L6,9M7,5L9,9M10,5L12,9" strokeWidth={0.8} />
    </svg>
  );
}

import { Eraser, Pause, Play, RotateCcw, Trash2 } from "lucide-react";
import { useEffect, useReducer, useRef, useState, type PointerEvent as RPointerEvent, type ReactElement } from "react";
import { tr } from "../../../i18n";
import { Note, useNotes } from "../../notes";
import { Slider } from "../../../render/figureKit";
import { bar, fitCanvas, fix, local, readout, sliders, uiText, useLoop } from "../engines/b-kit";
import { COURANT, Ripple, type WaveSource, type WaveWall } from "../engines/waves";
import { selectPill } from "../ui";
import { chip, controls, Stage, useStage, type SubProps } from "./b-quantum-kit";

/**
 * 물결통 — 2차원 파동 방정식 (b-waves 엔진). 파원(점·평면파)과 벽을 놓고 간섭·회절을 본다.
 *   격자 한 칸 ≈ 3 px. 작은 캔버스에 칠한 뒤 부드럽게 늘려 그려 칸이 보이지 않게 한다.
 *   고른 파원·벽은 Delete 키나 [지우기]로 없앤다 (상자 자체는 지워지지 않게 키를 먼저 가로챈다).
 */

export interface RippleP {
  sources: WaveSource[];
  walls: WaveWall[];
  /** 파장 (px) */
  lam: number;
  view: "wave" | "int";
  preset: Preset;
}
type Preset = "two" | "single" | "double" | "reflect" | "empty";
const PRESETS: Preset[] = ["two", "single", "double", "reflect", "empty"];

/** 슬릿 판: x 위치, 가운데 y, 틈 폭 a, 틈 간격 d (모두 비율) */
function slitWalls(x: number, gaps: number[], a: number): WaveWall[] {
  const out: WaveWall[] = [];
  let y = 0;
  for (const g of [...gaps].sort((p, q) => p - q)) {
    out.push({ x1: x, y1: y, x2: x, y2: g - a / 2 });
    y = g + a / 2;
  }
  out.push({ x1: x, y1: y, x2: x, y2: 1 });
  return out;
}

export function presetRipple(p: Preset, lam = 26): RippleP {
  const base = { lam, view: "wave" as const, preset: p };
  switch (p) {
    case "two":
      return { ...base, sources: [pt(0.42, 0.5), pt(0.58, 0.5)], walls: [] };
    case "single":
      return { ...base, sources: [line(0.06)], walls: slitWalls(0.32, [0.5], 0.12) };
    case "double":
      return { ...base, sources: [line(0.06)], walls: slitWalls(0.32, [0.42, 0.58], 0.05) };
    case "reflect":
      return { ...base, sources: [pt(0.3, 0.5)], walls: [{ x1: 0.62, y1: 0.15, x2: 0.62, y2: 0.85 }] };
    case "empty":
      return { ...base, sources: [pt(0.5, 0.5)], walls: [] };
  }
}
const pt = (x: number, y: number): WaveSource => ({ x, y, kind: "point", phase: 0 });
const line = (x: number): WaveSource => ({ x, y: 0.5, kind: "line", phase: 0 });
export const RIPPLE0: RippleP = presetRipple("double");

/** 저장된 값 바로잡기 */
export function readRipple(v: RippleP): RippleP {
  const num = (x: unknown, d: number) => (typeof x === "number" && Number.isFinite(x) ? x : d);
  const cl = (x: unknown) => Math.max(0, Math.min(1, num(x, 0.5)));
  return {
    lam: Math.max(12, Math.min(60, num(v.lam, 26))),
    view: v.view === "int" ? "int" : "wave",
    preset: PRESETS.includes(v.preset) ? v.preset : "double",
    sources: Array.isArray(v.sources) ? v.sources.slice(0, 12).map((s) => ({ x: cl(s?.x), y: cl(s?.y), kind: s?.kind === "line" ? "line" : "point", phase: num(s?.phase, 0) })) : [],
    walls: Array.isArray(v.walls) ? v.walls.slice(0, 60).map((w) => ({ x1: cl(w?.x1), y1: cl(w?.y1), x2: cl(w?.x2), y2: cl(w?.y2) })) : [],
  };
}

/**
 * Delete/Backspace로 고른 것 지우기 — 앱 전체의 Delete 처리(상자 지우기)보다 먼저 잡아 멈춘다.
 * (에이전트 E가 ui.tsx에 같은 이름의 공용 훅을 넣는 중 — 합칠 때 그것으로 바꿔도 된다. 서명 동일)
 */
export function useDeleteKey(active: boolean, onDelete: () => void): void {
  const ref = useRef(onDelete);
  ref.current = onDelete;
  useEffect(() => {
    if (!active) return;
    const h = (e: KeyboardEvent) => {
      if (e.key !== "Delete" && e.key !== "Backspace") return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      e.preventDefault();
      e.stopPropagation();
      ref.current();
    };
    window.addEventListener("keydown", h, true);
    return () => window.removeEventListener("keydown", h, true);
  }, [active]);
}

type Tool = "select" | "point" | "line" | "wall";
type Sel = { k: "s" | "w"; i: number } | null;

const segDist = (px: number, py: number, w: WaveWall, W: number, H: number) => {
  const ax = w.x1 * W;
  const ay = w.y1 * H;
  const bx = w.x2 * W;
  const by = w.y2 * H;
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
};

export default function RippleTank({ p, set, interactive }: SubProps<RippleP>): ReactElement {
  const notes = useNotes();
  const s = useStage();
  const [playing, setPlaying] = useState(true);
  const [tool, setTool] = useState<Tool>("select");
  const [sel, setSel] = useState<Sel>(null);
  const [, tick] = useReducer((x: number) => x + 1, 0);
  const sim = useRef(new Ripple());
  const off = useRef<HTMLCanvasElement | null>(null);
  const gain = useRef(1);
  // 끄는 동안의 값 (놓을 때 한 번 기록)
  const live = useRef(p);
  live.current = p;
  const [drag, setDrag] = useState<{ sources: WaveSource[]; walls: WaveWall[] } | null>(null);
  const cur = drag ?? p;
  const curRef = useRef(cur);
  curRef.current = cur;

  // 격자 크기: 칸 ≈ 3 px, 많아야 약 6만 칸
  const cell = Math.max(3, Math.sqrt((s.w * s.h) / 60000));
  const nx = Math.max(20, Math.round(s.w / cell));
  const ny = Math.max(20, Math.round(s.h / cell));
  const lamCells = p.lam / cell;
  const wallKey = JSON.stringify(cur.walls);
  useEffect(() => {
    if (s.w <= 0 || s.h <= 0) return;
    sim.current.resize(nx, ny);
    sim.current.setWalls(curRef.current.walls, Math.max(1, 3.2 / cell));
  }, [nx, ny, wallKey, cell, s.w, s.h]);
  // 파장·파원 종류가 바뀌면 물을 고요하게
  const srcKey = `${p.lam}|${p.sources.length}|${p.sources.map((q) => q.kind + q.phase).join()}`;
  useEffect(() => sim.current.clear(), [srcKey]);

  const draw = () => {
    const { w, h } = s;
    const ctx = fitCanvas(s.cv.current, w, h);
    const R = sim.current;
    if (!ctx || R.nx === 0) return;
    off.current ??= document.createElement("canvas");
    const oc = off.current;
    if (oc.width !== R.nx || oc.height !== R.ny) {
      oc.width = R.nx;
      oc.height = R.ny;
    }
    const octx = oc.getContext("2d");
    if (!octx) return;
    const img = octx.createImageData(R.nx, R.ny);
    const d = img.data;
    const n = R.nx * R.ny;
    const int = p.view === "int";
    const src = int ? R.avg : R.u;
    // 밝기 맞춤: 화면 전체 RMS로 (파원 바로 옆 큰 값에 끌려가지 않게)
    let ss = 0;
    for (let k = 0; k < n; k++) ss += int ? src[k]! : src[k]! * src[k]!;
    const rms = Math.sqrt(ss / n);
    const target = int ? 1 / Math.max(1e-9, 3 * rms * rms) : 1 / Math.max(1e-6, 2.6 * rms);
    gain.current += (target - gain.current) * 0.08;
    const gk = Number.isFinite(gain.current) ? gain.current : target;
    for (let k = 0; k < n; k++) {
      const q = k * 4;
      if (R.wall[k]) {
        d[q] = 75;
        d[q + 1] = 85;
        d[q + 2] = 99;
        d[q + 3] = 255;
        continue;
      }
      if (int) {
        // 세기: 어두운 남색 → 노랑
        const v = Math.min(1, src[k]! * gk);
        d[q] = 20 + 235 * Math.min(1, v * 1.4);
        d[q + 1] = 24 + 200 * v;
        d[q + 2] = 60 + 40 * (1 - v);
      } else {
        // 물결: 골 = 짙은 파랑, 마루 = 밝은 하늘색
        const v = Math.max(-1, Math.min(1, src[k]! * gk));
        const c = 0.5 + 0.5 * v;
        d[q] = 18 + 200 * c;
        d[q + 1] = 64 + 178 * c;
        d[q + 2] = 128 + 125 * c;
      }
      d[q + 3] = 255;
    }
    octx.putImageData(img, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(oc, 0, 0, R.nx * cell, R.ny * cell);
    // 벽 (선으로 또렷이)
    const c = curRef.current;
    c.walls.forEach((wl, i) => {
      const on = sel?.k === "w" && sel.i === i;
      ctx.strokeStyle = on ? "#F59E0B" : "#374151";
      ctx.lineWidth = on ? 5 : 4;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(wl.x1 * w, wl.y1 * h);
      ctx.lineTo(wl.x2 * w, wl.y2 * h);
      ctx.stroke();
    });
    // 파원
    c.sources.forEach((q, i) => {
      const on = sel?.k === "s" && sel.i === i;
      ctx.lineWidth = on ? 3 : 2;
      ctx.strokeStyle = on ? "#F59E0B" : "#fff";
      ctx.fillStyle = "#E2733F";
      if (q.kind === "point") {
        ctx.beginPath();
        ctx.arc(q.x * w, q.y * h, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.fillRect(q.x * w - 3, 4, 6, h - 8);
        ctx.strokeRect(q.x * w - 3, 4, 6, h - 8);
      }
    });
    // 그리는 중인 벽
    const g = gesture.current;
    if (g?.k === "wall") {
      ctx.strokeStyle = "rgba(55,65,81,0.7)";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(g.x0, g.y0);
      ctx.lineTo(g.x1, g.y1);
      ctx.stroke();
    }
    // 파장 막대
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(w - 14 - p.lam, h - 12);
    ctx.lineTo(w - 14, h - 12);
    ctx.stroke();
    uiText(ctx, "λ", w - 14 - p.lam / 2, h - 22, 12, "#fff", "center");
  };

  useEffect(draw);
  let frame = 0;
  useLoop(playing && s.w > 0, (dt) => {
    const R = sim.current;
    if (R.nx === 0) return;
    const steps = Math.max(1, Math.min(6, Math.round(dt * 180)));
    const srcs = curRef.current.sources;
    for (let k = 0; k < steps; k++) R.step(srcs, lamCells);
    draw();
    if (++frame % 15 === 0) tick();
  });

  // ── 고르기 · 끌기 · 놓기
  const gesture = useRef<{ k: "move"; sel: NonNullable<Sel>; px: number; py: number; moved: boolean } | { k: "wall"; x0: number; y0: number; x1: number; y1: number } | null>(null);
  const hit = (x: number, y: number): Sel => {
    const c = curRef.current;
    for (let i = c.sources.length - 1; i >= 0; i--) {
      const q = c.sources[i]!;
      if (q.kind === "point" ? Math.hypot(x - q.x * s.w, y - q.y * s.h) < 14 : Math.abs(x - q.x * s.w) < 10) return { k: "s", i };
    }
    for (let i = c.walls.length - 1; i >= 0; i--) if (segDist(x, y, c.walls[i]!, s.w, s.h) < 9) return { k: "w", i };
    return null;
  };
  const onDown = (e: RPointerEvent<HTMLCanvasElement>) => {
    if (!interactive) return;
    const q = local(e);
    e.currentTarget.setPointerCapture(e.pointerId);
    if (tool === "point" || tool === "line") {
      const src: WaveSource = tool === "point" ? { x: q.x / s.w, y: q.y / s.h, kind: "point", phase: 0 } : { x: q.x / s.w, y: 0.5, kind: "line", phase: 0 };
      const next = [...p.sources, src].slice(-12);
      set({ sources: next }, true, tr("파원 놓기", "Add source"));
      setSel({ k: "s", i: next.length - 1 });
      setTool("select");
      return;
    }
    if (tool === "wall") {
      gesture.current = { k: "wall", x0: q.x, y0: q.y, x1: q.x, y1: q.y };
      return;
    }
    const h = hit(q.x, q.y);
    setSel(h);
    if (h) gesture.current = { k: "move", sel: h, px: q.x, py: q.y, moved: false };
  };
  const onMove = (e: RPointerEvent<HTMLCanvasElement>) => {
    const g = gesture.current;
    if (!g) return;
    const q = local(e);
    if (g.k === "wall") {
      g.x1 = q.x;
      g.y1 = q.y;
      if (!playing) draw();
      return;
    }
    const dx = (q.x - g.px) / s.w;
    const dy = (q.y - g.py) / s.h;
    g.px = q.x;
    g.py = q.y;
    g.moved = true;
    const c = curRef.current;
    const cl = (v: number) => Math.max(0, Math.min(1, v));
    if (g.sel.k === "s") {
      const sources = c.sources.map((o, i) => (i === g.sel.i ? { ...o, x: cl(o.x + dx), y: o.kind === "line" ? 0.5 : cl(o.y + dy) } : o));
      setDrag({ sources, walls: c.walls });
    } else {
      const walls = c.walls.map((o, i) => (i === g.sel.i ? { x1: cl(o.x1 + dx), y1: cl(o.y1 + dy), x2: cl(o.x2 + dx), y2: cl(o.y2 + dy) } : o));
      setDrag({ sources: c.sources, walls });
    }
  };
  const onUp = () => {
    const g = gesture.current;
    gesture.current = null;
    if (!g) return;
    if (g.k === "wall") {
      if (Math.hypot(g.x1 - g.x0, g.y1 - g.y0) > 8) {
        const next = [...p.walls, { x1: g.x0 / s.w, y1: g.y0 / s.h, x2: g.x1 / s.w, y2: g.y1 / s.h }].slice(-60);
        set({ walls: next }, true, tr("벽 그리기", "Draw wall"));
        setSel({ k: "w", i: next.length - 1 });
      }
      return;
    }
    if (g.moved && drag) set({ sources: drag.sources, walls: drag.walls }, true, g.sel.k === "s" ? tr("파원 옮기기", "Move source") : tr("벽 옮기기", "Move wall"));
    setDrag(null);
  };

  const remove = () => {
    if (!sel) return;
    if (sel.k === "s") set({ sources: p.sources.filter((_, i) => i !== sel.i) }, true, tr("파원 지우기", "Delete source"));
    else set({ walls: p.walls.filter((_, i) => i !== sel.i) }, true, tr("벽 지우기", "Delete wall"));
    setSel(null);
  };
  useDeleteKey(interactive && sel !== null, remove);
  // 고른 것이 없어졌으면 (Undo 등) 고르기 풀기
  useEffect(() => {
    if (sel && (sel.k === "s" ? !p.sources[sel.i] : !p.walls[sel.i])) setSel(null);
  }, [p, sel]);

  const presetName = (q: Preset) =>
    ({
      two: tr("두 파원 간섭", "Two-source interference"),
      single: tr("단일 슬릿 회절", "Single-slit diffraction"),
      double: tr("이중 슬릿", "Double slit"),
      reflect: tr("벽에서 반사", "Reflection from a wall"),
      empty: tr("파원 하나", "One source"),
    })[q];

  // 읽기: 두 점 파원이면 간격 d와 밝은 줄 수
  const pts = p.sources.filter((q) => q.kind === "point");
  const dPx = pts.length === 2 ? Math.hypot((pts[0]!.x - pts[1]!.x) * s.w, (pts[0]!.y - pts[1]!.y) * s.h) : 0;
  const selSrc = sel?.k === "s" ? p.sources[sel.i] : undefined;
  return (
    <>
      <Stage s={s} interactive={interactive} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp}>
        <div style={{ ...readout, background: "rgba(255,255,255,0.85)" }}>
          <div>
            λ = {Math.round(p.lam)} px · c = fλ
          </div>
          {dPx > 0 && (
            <div>
              d = {Math.round(dPx)} px = {fix(dPx / p.lam, 2)}λ
            </div>
          )}
          {dPx > 0 && notes && <div style={{ fontSize: 11.5 }}>{tr("보강: |r₁−r₂| = mλ · 밝은 줄", "Bright: |r₁−r₂| = mλ ·")} {2 * Math.floor(dPx / p.lam) + 1}{tr("개", " bright lines")}</div>}
          {(p.preset === "double" || p.preset === "single") && notes && <div style={{ fontSize: 11.5 }}>{p.preset === "double" ? "d sin θ = mλ" : "a sin θ = mλ (" + tr("어두운 줄", "dark") + ")"}</div>}
        </div>
      </Stage>
      <div style={controls}>
        <div style={bar}>
          <button type="button" style={chip(playing)} disabled={!interactive} onClick={() => setPlaying((v) => !v)} aria-label={playing ? tr("멈춤", "Pause") : tr("재생", "Play")}>
            {playing ? <Pause size={14} /> : <Play size={14} />}
          </button>
          <button type="button" style={chip(false)} disabled={!interactive} onClick={() => (sim.current.clear(), draw())} aria-label={tr("물 고요하게", "Calm the water")} title={tr("물 고요하게", "Calm the water")}>
            <RotateCcw size={14} />
          </button>
          <select aria-label={tr("물결통 예제", "Ripple tank preset")} value={p.preset} disabled={!interactive} onChange={(e) => (setSel(null), set(presetRipple(e.target.value as Preset, p.lam), true, tr("물결통 예제", "Ripple tank preset")))} style={selectPill}>
            {PRESETS.map((q) => (
              <option key={q} value={q}>
                {presetName(q)}
              </option>
            ))}
          </select>
          <button type="button" style={chip(p.view === "int")} disabled={!interactive} onClick={() => set({ view: p.view === "int" ? "wave" : "int" }, true, tr("세기 보기", "Intensity view"))}>
            {tr("세기", "Intensity")}
          </button>
        </div>
        <div style={bar}>
          <button type="button" style={chip(tool === "select")} disabled={!interactive} onClick={() => setTool("select")}>
            {tr("고르기", "Select")}
          </button>
          <button type="button" style={chip(tool === "point")} disabled={!interactive} onClick={() => setTool("point")}>
            + {tr("점 파원", "Point source")}
          </button>
          <button type="button" style={chip(tool === "line")} disabled={!interactive} onClick={() => setTool("line")}>
            + {tr("평면파", "Plane wave")}
          </button>
          <button type="button" style={chip(tool === "wall")} disabled={!interactive} onClick={() => setTool("wall")}>
            + {tr("벽", "Wall")}
          </button>
          {sel && (
            <button type="button" style={{ ...chip(false), color: "#B91C1C", borderColor: "#FCA5A5" }} disabled={!interactive} onClick={remove} title={tr("고른 것 지우기 (Delete 키)", "Delete selected (Delete key)")}>
              <Trash2 size={13} /> {tr("지우기", "Delete")}
            </button>
          )}
          {!sel && p.walls.length > 0 && (
            <button type="button" style={chip(false)} disabled={!interactive} onClick={() => set({ walls: [] }, true, tr("벽 모두 지우기", "Clear walls"))} title={tr("벽 모두 지우기", "Clear all walls")}>
              <Eraser size={13} /> {tr("벽 모두", "All walls")}
            </button>
          )}
        </div>
        <Note style={{ margin: 0 }}>
          {tool === "wall" ? tr("끌어서 벽을 그려요", "Drag to draw a wall") : tool === "select" ? tr("파원·벽을 눌러 고르고 끌어 옮겨요 · Delete로 지우기", "Tap a source or wall to select, drag to move · Delete removes it") : tr("물 위를 눌러 놓아요", "Tap the water to place it")}
          {" · "}
          {p.view === "int" ? tr("밝은 곳 = 시간 평균 세기가 큰 곳 (마디선은 검게)", "Bright = high time-averaged intensity (nodal lines stay dark)") : tr("밝은 곳 = 마루, 어두운 곳 = 골", "Light = crest, dark = trough")}
        </Note>
        {interactive && (
          <div style={sliders(2)}>
            <Slider label="λ" name={tr("파장", "Wavelength")} value={p.lam} min={12} max={60} step={1} show={`${Math.round(p.lam)} px`} onSlide={(v, d) => set({ lam: v }, d, tr("파장", "Wavelength"))} />
            {selSrc && (
              <Slider
                label="φ"
                name={tr("위상", "Phase")}
                value={selSrc.phase}
                min={0}
                max={360}
                step={15}
                show={`${Math.round(selSrc.phase)}°`}
                onSlide={(v, d) => sel && set({ sources: p.sources.map((q, i) => (i === sel.i ? { ...q, phase: v } : q)) }, d, tr("위상", "Phase"))}
              />
            )}
          </div>
        )}
        {notes && <div style={{ fontSize: 11.5, color: "#6B7280", textAlign: "center" }}>{tr(`2차원 파동 방정식 · 가장자리는 파동을 흡수 · c·Δt/Δx = ${COURANT}`, `2D wave equation · edges absorb waves · c·Δt/Δx = ${COURANT}`)}</div>}
      </div>
    </>
  );
}

import { Pause, Play, RotateCcw } from "lucide-react";
import type React from "react";
import { useContext, useEffect, useRef, type CSSProperties, type ReactElement, type ReactNode, type RefObject } from "react";
import { tr } from "../../../i18n";
import { MONO } from "../../../render/figureKit";
import { theme } from "../../../render/theme";
import { SimVisible } from "../../physics/engines/b-kit";
import { useOnScreen } from "../../physics/ui";
import { btn, onBtn } from "../../theorem/kit";

/**
 * 생명과학 B2 상자들이 함께 쓰는 작은 부품.
 *   ViewProps: 상자 하나의 약속 (st = 저장되는 JSON 상태, set(patch, 기록?, 이름)).
 *   useTick: 재생 중 + 화면에 보일 때만 도는 rAF 고리.
 *   Plot: 얇은 선의 좌표축 (눈금·이름) — 곡선은 children으로.
 */

export { Controls, Num, Pills, Readout, btn, onBtn, ORANGE, overlayText } from "../../theorem/kit";
export { Note } from "../../notes";
export { MONO };

export interface ViewProps<S> {
  st: S;
  /** commit=true면 Undo 1단계로 기록, false면 미리보기만 (끄는 중) */
  set: (patch: Partial<S>, commit: boolean, label: string) => void;
  W: number;
  interactive: boolean;
}

/** 색 — theme 기본 + 생명과학에서 자주 쓰는 몇 가지 (연하고 깨끗하게) */
export const K = {
  ink: theme.color.ink,
  grey: theme.color.asymptote,
  line: "#E3E6EB",
  grid: "#EEF0F3",
  soft: "#F7F8FA",
  blue: theme.color.accent,
  orange: "#E2733F",
  green: "#16A34A",
  leaf: "#65A30D",
  red: "#DC2626",
  purple: "#7C3AED",
  teal: "#0D9488",
  gold: "#CA8A04",
  pink: "#DB2777",
  brown: "#92400E",
  sky: "#0EA5E9",
} as const;

export const FONT = theme.font.ui;

/** 재생 고리 — active이고 상자가 화면 근처에 보일 때만 tick(dt초, 최대 0.05)을 부른다 */
export function useTick(active: boolean, root: RefObject<HTMLElement | null>, tick: (dt: number) => void): void {
  const ref = useRef(tick);
  ref.current = tick;
  const visible = useContext(SimVisible);
  const onScreen = useOnScreen(root);
  const on = active && visible && onScreen;
  useEffect(() => {
    if (!on) return;
    let raf = 0;
    let last = performance.now();
    const go = (now: number) => {
      const dt = Math.max(0, Math.min(0.05, (now - last) / 1000));
      last = Math.max(last, now);
      ref.current(dt);
      raf = requestAnimationFrame(go);
    };
    raf = requestAnimationFrame(go);
    return () => cancelAnimationFrame(raf);
  }, [on]);
}

/** 재생 / 멈춤 알약 */
export function PlayBtn({ on, onClick, label, disabled }: { on: boolean; onClick: () => void; label?: string; disabled?: boolean }): ReactElement {
  return (
    <button type="button" style={on ? onBtn : btn} onClick={onClick} disabled={disabled} aria-pressed={on}>
      {on ? <Pause size={14} /> : <Play size={14} />} {on ? tr("멈추기", "Pause") : (label ?? tr("재생", "Play"))}
    </button>
  );
}

export function ResetBtn({ onClick, label, disabled }: { onClick: () => void; label?: string; disabled?: boolean }): ReactElement {
  return (
    <button type="button" style={btn} onClick={onClick} disabled={disabled}>
      <RotateCcw size={14} /> {label ?? tr("처음부터", "Reset")}
    </button>
  );
}

/** 켜기/끄기 알약 */
export function TogglePill({ on, onClick, children, title }: { on: boolean; onClick: () => void; children: ReactNode; title?: string }): ReactElement {
  return (
    <button type="button" title={title} aria-pressed={on} style={on ? onBtn : btn} onClick={onClick}>
      {children}
    </button>
  );
}

// ─────────────────────────────── 좌표축

export interface Scale {
  x: (v: number) => number;
  y: (v: number) => number;
  /** 그림 칸 (px) */
  l: number;
  r: number;
  t: number;
  b: number;
}

export function makeScale(box: { x: number; y: number; w: number; h: number }, pad: { l: number; r: number; t: number; b: number }, xr: [number, number], yr: [number, number], logY = false, logX = false): Scale {
  const l = box.x + pad.l;
  const r = box.x + box.w - pad.r;
  const t = box.y + pad.t;
  const b = box.y + box.h - pad.b;
  const fx = logX ? (v: number) => (Math.log10(Math.max(v, 1e-12)) - Math.log10(xr[0])) / (Math.log10(xr[1]) - Math.log10(xr[0])) : (v: number) => (v - xr[0]) / (xr[1] - xr[0]);
  const fy = logY ? (v: number) => (Math.log10(Math.max(v, 1e-12)) - Math.log10(yr[0])) / (Math.log10(yr[1]) - Math.log10(yr[0])) : (v: number) => (v - yr[0]) / (yr[1] - yr[0]);
  return { x: (v) => l + fx(v) * (r - l), y: (v) => b - fy(v) * (b - t), l, r, t, b };
}

/** 점들 → SVG path (NaN은 끊는다) */
export function pathOf(pts: Array<[number, number]>): string {
  let d = "";
  let pen = false;
  for (const [x, y] of pts) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      pen = false;
      continue;
    }
    d += `${pen ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`;
    pen = true;
  }
  return d;
}

const tickText: CSSProperties = { fontSize: 11, fill: theme.color.asymptote, fontFamily: MONO };
const nameText: CSSProperties = { fontSize: 11.5, fill: theme.color.ink, fontFamily: FONT };

/** 얇은 좌표축 + 눈금. xt/yt: [값, 글] */
export function Axes({ s, xt, yt, xName, yName, grid = true }: { s: Scale; xt: Array<[number, string]>; yt: Array<[number, string]>; xName?: string; yName?: string; grid?: boolean }): ReactElement {
  return (
    <g>
      {grid &&
        yt.map(([v], i) => <line key={`gy${i}`} x1={s.l} x2={s.r} y1={s.y(v)} y2={s.y(v)} stroke={K.grid} strokeWidth={1} />)}
      <line x1={s.l} x2={s.r} y1={s.b} y2={s.b} stroke={K.ink} strokeWidth={1} />
      <line x1={s.l} x2={s.l} y1={s.t} y2={s.b} stroke={K.ink} strokeWidth={1} />
      {xt.map(([v, t], i) => (
        <g key={`x${i}`}>
          <line x1={s.x(v)} x2={s.x(v)} y1={s.b} y2={s.b + 3} stroke={K.ink} />
          <text x={s.x(v)} y={s.b + 14} textAnchor="middle" style={tickText}>
            {t}
          </text>
        </g>
      ))}
      {yt.map(([v, t], i) => (
        <g key={`y${i}`}>
          <line x1={s.l - 3} x2={s.l} y1={s.y(v)} y2={s.y(v)} stroke={K.ink} />
          <text x={s.l - 5} y={s.y(v) + 3.5} textAnchor="end" style={tickText}>
            {t}
          </text>
        </g>
      ))}
      {xName && (
        <text x={s.r} y={s.b + 27} textAnchor="end" style={nameText}>
          {xName}
        </text>
      )}
      {yName && (
        <text x={s.l + 4} y={s.t - 6} textAnchor="start" style={nameText}>
          {yName}
        </text>
      )}
    </g>
  );
}

/** 범례 한 칸 (짧은 선 + 이름) — SVG 안 */
export function Legend({ x, y, items, gap = 12 }: { x: number; y: number; items: Array<{ color: string; label: string; dash?: string }>; gap?: number }): ReactElement {
  let cx = x;
  return (
    <g>
      {items.map((it, i) => {
        const w = 16 + 6 + it.label.length * 6.6 + gap;
        const g = (
          <g key={i} transform={`translate(${cx},${y})`}>
            <line x1={0} x2={16} y1={0} y2={0} stroke={it.color} strokeWidth={2} strokeDasharray={it.dash} />
            <text x={21} y={4} style={{ fontSize: 11.5, fill: K.ink, fontFamily: FONT }}>
              {it.label}
            </text>
          </g>
        );
        cx += w;
        return g;
      })}
    </g>
  );
}

/** HTML 범례 (줄 바꿈 됨) — 좁은 상자에서 안전 */
export function KeyRow({ items }: { items: Array<{ color: string; label: ReactNode; dash?: boolean; dot?: boolean }> }): ReactElement {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: "2px 12px", fontSize: 12, color: K.ink, marginTop: 2 }}>
      {items.map((it, i) => (
        <span key={i} style={{ display: "inline-flex", alignItems: "center", gap: 5, whiteSpace: "nowrap" }}>
          {it.dot ? (
            <span style={{ width: 9, height: 9, borderRadius: 9, background: it.color, display: "inline-block" }} />
          ) : (
            <span style={{ width: 16, height: 0, borderTop: `2px ${it.dash ? "dashed" : "solid"} ${it.color}`, display: "inline-block" }} />
          )}
          {it.label}
        </span>
      ))}
    </div>
  );
}

/** 0..1 → 보기 좋은 눈금 값들 */
export function ticks(lo: number, hi: number, n = 5): number[] {
  const span = hi - lo;
  const raw = span / n;
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const m = raw / p;
  const step = (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + 1e-9; v += step) out.push(Math.round(v / step) * step);
  return out;
}

/** 시드 있는 난수 (mulberry32) */
export function rng(seed: number): () => number {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 캔버스 선명하게 (CSS w×h) */
export function fit2d(c: HTMLCanvasElement, w: number, h: number): CanvasRenderingContext2D | null {
  const k = Math.min(2, window.devicePixelRatio || 1);
  const Wp = Math.max(1, Math.round(w * k));
  const Hp = Math.max(1, Math.round(h * k));
  if (c.width !== Wp || c.height !== Hp) {
    c.width = Wp;
    c.height = Hp;
  }
  const ctx = c.getContext("2d");
  ctx?.setTransform(k, 0, 0, k, 0, 0);
  return ctx;
}

/** 화면 좌표 → 요소 CSS 좌표 (노트 확대와 무관) */
export function localXY(e: { clientX: number; clientY: number }, el: Element, cssW: number, cssH: number): [number, number] {
  const r = el.getBoundingClientRect();
  if (r.width === 0 || r.height === 0) return [0, 0];
  return [((e.clientX - r.left) * cssW) / r.width, ((e.clientY - r.top) * cssH) / r.height];
}

/** 좁은 상자인가 (휴대폰 폭) */
export const narrow = (W: number) => W < 520;

/**
 * 끌어서 돌리는 3차원 시점 (앱 안에서만 — 기록하지 않는다). 손을 떼면 천천히 계속 돈다(auto).
 *   handlers를 캔버스에 붙인다. cam.current를 그릴 때 읽는다.
 */
export function useOrbit(init: { yaw: number; pitch: number }, onMove?: () => void) {
  const cam = useRef({ yaw: init.yaw, pitch: init.pitch, drag: false, lx: 0, ly: 0, touched: false });
  const handlers = {
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      const c = cam.current;
      c.drag = true;
      c.touched = true;
      c.lx = e.clientX;
      c.ly = e.clientY;
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
      const c = cam.current;
      if (!c.drag) return;
      c.yaw += (e.clientX - c.lx) * 0.01;
      c.pitch = Math.max(-1.4, Math.min(1.4, c.pitch + (e.clientY - c.ly) * 0.01));
      c.lx = e.clientX;
      c.ly = e.clientY;
      onMove?.();
    },
    onPointerUp: () => {
      cam.current.drag = false;
    },
    onPointerCancel: () => {
      cam.current.drag = false;
    },
  };
  return { cam, handlers };
}

/**
 * 이름 · 슬라이더 · 지금 값 — 끄는 동안 onSlide(v, false), 놓으면 onSlide(v, true) (Undo 1단계).
 * 이름은 보통 글씨 (기울이지 않음) — "빛", "CO₂" 같은 짧은 말을 쓴다.
 */
export function Slide({ label, name, value, min, max, step, show, onSlide }: { label: ReactNode; name: string; value: number; min: number; max: number; step: number; show: string; onSlide: (v: number, done: boolean) => void }): ReactElement {
  const end = (e: { currentTarget: HTMLInputElement }) => onSlide(Number(e.currentTarget.value), true);
  return (
    <label style={{ display: "grid", gridTemplateColumns: "minmax(34px, auto) 1fr minmax(56px, auto)", gap: 8, alignItems: "center", width: "100%", fontSize: 12.5, color: theme.color.ink, minWidth: 0 }}>
      <span style={{ whiteSpace: "nowrap", textAlign: "right", color: theme.color.ink }}>{label}</span>
      <input
        type="range"
        aria-label={name}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onSlide(Number(e.target.value), false)}
        onPointerUp={end}
        onKeyUp={end}
        style={{ width: "100%", minWidth: 0, accentColor: theme.color.accent, touchAction: "pan-x" }}
      />
      <span style={{ fontFamily: MONO, textAlign: "right", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{show}</span>
    </label>
  );
}

/** 슬라이더 묶음 — 가운데, 양옆 여백 12, 최대 420. 선택 중(interactive=false)엔 inert로 잠근다 */
export function SliderBox({ children, interactive, width }: { children: ReactNode; interactive: boolean; width: number }): ReactElement {
  return (
    <div inert={!interactive} style={{ display: "grid", gap: 4, width: Math.min(width - 24, 420), margin: "6px auto 0" }}>
      {children}
    </div>
  );
}

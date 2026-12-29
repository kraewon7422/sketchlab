import { createContext, useContext, useEffect, useRef, useState, type RefObject } from "react";
import { theme } from "../../../render/theme";

/**
 * 전자기·광학·양자·고체 모드가 함께 쓰는 부품 (화면 없는 순수 도구 + 작은 훅).
 *   물리 상수(CODATA 2018) · 파장 → 색 · 캔버스 맞추기 · 재생 고리 · 그리기 도우미 · 공통 모양
 */

// ── 물리 상수 (CODATA 2018 권장값, SI)
export const C = 299_792_458; // 빛의 속력 m/s (정의값)
export const H = 6.626_070_15e-34; // 플랑크 상수 J·s (정의값)
export const HBAR = H / (2 * Math.PI);
export const QE = 1.602_176_634e-19; // 기본 전하 C (정의값)
export const ME = 9.109_383_7015e-31; // 전자 질량 kg
export const MP = 1.672_621_923_69e-27; // 양성자 질량 kg
export const EPS0 = 8.854_187_8128e-12; // 진공 유전율 F/m
export const MU0 = 1.256_637_062_12e-6; // 진공 투자율 N/A²
export const KE = 1 / (4 * Math.PI * EPS0); // 쿨롱 상수 ≈ 8.988e9
export const KB = 1.380_649e-23; // 볼츠만 상수 J/K (정의값)
export const EV = QE; // 1 eV = 1.602e-19 J
export const KB_EV = KB / QE; // 볼츠만 상수 eV/K ≈ 8.617e-5

// ── 색
export const INK = theme.color.ink;
export const ACCENT = theme.color.accent;
export const ORANGE = "#E2733F";
export const FAINT = "#EEF0F3";
export const GRID = "#E5E7EB";
export const MUTED = theme.color.asymptote;
export const POS = "#D64545"; // + 전하·N극
export const NEG = "#2F6DB5"; // − 전하·S극
export const MATH = "KaTeX_Main, 'Times New Roman', serif";
export const UI = theme.font.ui;

/** 가시광 파장(nm) → sRGB 0~255 (Bruton 근사 + 가장자리 어둡게). 380 nm 밑·780 nm 위는 어두운 보라·빨강 */
export function wavelengthRGB(nm: number, out: [number, number, number] = [0, 0, 0]): [number, number, number] {
  let r = 0;
  let g = 0;
  let b = 0;
  if (nm < 440) {
    r = -(nm - 440) / 60;
    b = 1;
  } else if (nm < 490) {
    g = (nm - 440) / 50;
    b = 1;
  } else if (nm < 510) {
    g = 1;
    b = -(nm - 510) / 20;
  } else if (nm < 580) {
    r = (nm - 510) / 70;
    g = 1;
  } else if (nm < 645) {
    r = 1;
    g = -(nm - 645) / 65;
  } else r = 1;
  let f = 1;
  if (nm < 420) f = 0.3 + (0.7 * Math.max(0, nm - 380)) / 40;
  else if (nm > 700) f = 0.3 + (0.7 * Math.max(0, 780 - nm)) / 80;
  const gam = (v: number) => Math.round(255 * Math.pow(Math.max(0, Math.min(1, v * f)), 0.8));
  out[0] = gam(r);
  out[1] = gam(g);
  out[2] = gam(b);
  return out;
}

export const rgbCss = (c: readonly [number, number, number], a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

/** 숫자 → "1.23×10⁻⁴" (지수 위첨자) */
export function sci(v: number, d = 2): string {
  if (v === 0 || !Number.isFinite(v)) return v === 0 ? "0" : "—";
  const e = Math.floor(Math.log10(Math.abs(v)));
  if (e >= -2 && e <= 3) return fix(v, Math.max(0, d - e));
  const m = v / 10 ** e;
  const sup = String(e).replace("-", "⁻").replace(/\d/g, (c) => "⁰¹²³⁴⁵⁶⁷⁸⁹"[Number(c)] as string);
  return `${fix(m, d)}×10${sup}`;
}
/** 소수 자리 고정 + 진짜 빼기 기호 */
export const fix = (v: number, d = 2) => v.toFixed(d).replace("-", "−");

// ── 훅

/** 요소의 실제 크기 (ResizeObserver) */
export function useSize(ref: RefObject<HTMLElement | null>): { w: number; h: number } {
  const [s, setS] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      const w = Math.round(el.clientWidth);
      const h = Math.round(el.clientHeight);
      setS((o) => (o.w === w && o.h === h ? o : { w, h }));
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return s;
}

/** 캔버스를 CSS 크기 w×h · 화면 배율로 맞추고, 1 CSS px = 1 단위인 ctx를 돌려준다 (바뀔 때만 크기 다시 잡음) */
export function fitCanvas(c: HTMLCanvasElement | null, w: number, h: number): CanvasRenderingContext2D | null {
  if (!c || w <= 0 || h <= 0) return null;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const W = Math.round(w * dpr);
  const Hh = Math.round(h * dpr);
  if (c.width !== W || c.height !== Hh) {
    c.width = W;
    c.height = Hh;
  }
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

/** 재생 중일 때만 도는 requestAnimationFrame 고리 — dt(초, 최대 1/20)로 step을 부른다. 언마운트하면 멈춘다 */
/**
 * 상자가 화면에 보이는가 — PhysicsApp이 IntersectionObserver로 재서 내려 준다 (기본 true).
 * useLoop(여기·ui.tsx)이 읽어 화면 밖 상자의 애니메이션을 멈춘다.
 */
export const SimVisible = createContext(true);

export function useLoop(playing: boolean, step: (dt: number) => void): void {
  const ref = useRef(step);
  ref.current = step;
  // 상자가 화면 밖이면 쉰다 (PhysicsApp이 IntersectionObserver로 알려 준다)
  const visible = useContext(SimVisible);
  const on = playing && visible;
  useEffect(() => {
    if (!on) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.max(0, Math.min(0.05, (now - last) / 1000));
      last = now;
      ref.current(dt);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [on]);
}

/** 포인터 → 요소 안 CSS 좌표 */
export function local(e: { clientX: number; clientY: number; currentTarget: Element }): { x: number; y: number } {
  const r = e.currentTarget.getBoundingClientRect();
  // 화면 확대(캔버스 zoom)가 있으면 화면 px ≠ CSS px → 요소의 CSS 폭으로 나눈다
  const cssW = (e.currentTarget as HTMLElement).offsetWidth;
  const k = cssW > 0 && r.width > 0 ? r.width / cssW : 1;
  return { x: (e.clientX - r.left) / k, y: (e.clientY - r.top) / k };
}

/** 저장된 상태 읽기 — 모양이 다르면 기본값과 섞는다 */
export function readSaved<T extends object>(saved: unknown, fallback: T): T {
  if (!saved || typeof saved !== "object" || Array.isArray(saved)) return fallback;
  return { ...fallback, ...(saved as Partial<T>) };
}

// ── 그리기 도우미

/** 화살표 (머리 크기 hd px) */
export function arrow(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, hd = 7): void {
  const a = Math.atan2(y2 - y1, x2 - x1);
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - hd * Math.cos(a - 0.38), y2 - hd * Math.sin(a - 0.38));
  ctx.lineTo(x2 - hd * 0.6 * Math.cos(a), y2 - hd * 0.6 * Math.sin(a));
  ctx.lineTo(x2 - hd * Math.cos(a + 0.38), y2 - hd * Math.sin(a + 0.38));
  ctx.closePath();
  ctx.fill();
}

/** 옅은 모눈 */
export function gridLines(ctx: CanvasRenderingContext2D, w: number, h: number, step: number, color = FAINT): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = step; x < w; x += step) {
    ctx.moveTo(Math.round(x) + 0.5, 0);
    ctx.lineTo(Math.round(x) + 0.5, h);
  }
  for (let y = step; y < h; y += step) {
    ctx.moveTo(0, Math.round(y) + 0.5);
    ctx.lineTo(w, Math.round(y) + 0.5);
  }
  ctx.stroke();
}

/** 수식체 글자 (기울임 기본) */
export function mathText(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, size = 14, color: string = INK, align: CanvasTextAlign = "left", italic = true): void {
  ctx.font = `${italic ? "italic " : ""}${size}px ${MATH}`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.fillText(s, x, y);
}

/** UI 글자 */
export function uiText(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, size = 12, color: string = MUTED, align: CanvasTextAlign = "left"): void {
  ctx.font = `${size}px ${UI}`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.fillText(s, x, y);
}

/** 작은 그래프 틀: 축 + 이름. 안쪽 영역 {x,y,w,h}를 돌려준다 */
export function plotFrame(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, xl: string, yl: string): { x: number; y: number; w: number; h: number } {
  // 틀 상자는 그리지 않는다 (기존 그림처럼 종이 위에 바로) — 뒤 그림만 옅게 가린다
  ctx.fillStyle = "rgba(255,255,255,0.88)";
  ctx.fillRect(x, y, w, h);
  const p = { x: x + 30, y: y + 10, w: w - 42, h: h - 34 };
  ctx.strokeStyle = INK;
  ctx.fillStyle = INK;
  ctx.lineWidth = 1;
  arrow(ctx, p.x, p.y + p.h, p.x + p.w + 6, p.y + p.h, 5);
  arrow(ctx, p.x, p.y + p.h, p.x, p.y - 4, 5);
  mathText(ctx, xl, p.x + p.w, p.y + p.h + 14, 12, INK, "right");
  mathText(ctx, yl, p.x - 6, p.y + 4, 12, INK, "right");
  return p;
}

// ── 공통 모양 (figureKit의 btn·onBtn·Slider와 같은 말투: 바깥 틀 없음 · 가운데 줄 · 알약 단추)

/** 모드 전체 틀: 위 조작 줄 · 그림 · 아래 조작 칸 */
export const shell = (w: number, h: number) => ({ width: w, height: h, display: "flex", flexDirection: "column", gap: 6, color: INK, fontFamily: UI, userSelect: "none" }) as const;
/** 조작 줄 (가운데, 줄바꿈) */
export const bar = { display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "center", gap: 8, minHeight: 30 } as const;
/** 슬라이더 칸 — 많아야 cols열, 한 칸이 160px보다 좁아지면 줄을 줄인다 (휴대폰 폭에서 막대가 뭉개지지 않게) */
export const sliders = (cols: number) => ({ display: "grid", gridTemplateColumns: `repeat(auto-fit, minmax(max(160px, calc((100% - ${(cols - 1) * 14}px) / ${cols})), 1fr))`, columnGap: 14, rowGap: 2 }) as const;
/** 그림 칸 — 테두리·바탕 없이 종이 위에 바로 */
export const stage = { position: "relative", flex: 1, minHeight: 120, overflow: "hidden" } as const;
/** figureKit의 btn·onBtn과 같은 알약 (엔진·시험이 화면 꾸러미를 끌어오지 않게 여기 따로 적는다) */
const pillBase = { minWidth: 30, minHeight: 30, padding: "3px 10px", border: `1px solid ${theme.color.sub}`, borderRadius: 999, background: theme.color.bg, color: theme.color.ink, fontSize: 12.5, cursor: "pointer", whiteSpace: "nowrap", pointerEvents: "auto", display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 4 } as const;
const pillOnBase = { ...pillBase, background: theme.color.accent, color: "#fff", border: `1px solid ${theme.color.accent}` } as const;
/** 하위 탭 = 알약 단추 (고른 것만 파랑) */
export const subTab = (on: boolean) => ({ ...(on ? pillOnBase : pillBase), minHeight: 28, padding: "2px 11px" }) as const;
/** 하위 탭 줄 */
export const tabRow = { display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "center", gap: 6 } as const;
/** 그림 위에 띄우는 읽기 — 상자 없이 옅은 흰 바탕만 */
export const readout = { position: "absolute", left: 6, top: 6, padding: "2px 5px", borderRadius: 4, background: "rgba(255,255,255,0.78)", fontFamily: MATH, fontSize: 12.5, lineHeight: 1.4, color: INK, pointerEvents: "none", maxWidth: "62%" } as const;
/** 작은 안내 글 (보통 <Note> 안에 둔다) */
export const hint = { fontSize: 12, color: MUTED, wordBreak: "keep-all", textAlign: "center" } as const;

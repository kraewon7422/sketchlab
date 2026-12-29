import type { ReactNode } from "react";
import { btn, onBtn } from "../../../render/figureKit";

/**
 * 고체 모드의 하위 화면들이 함께 쓰는 약속·부품
 *   st = 이 화면의 상태 조각, set(next, label) — label이 있으면 저장(Undo 1단계), 없으면 화면만
 */
export interface ViewProps<S> {
  st: S;
  set: (next: S, label?: string) => void;
  playing: boolean;
  interactive: boolean;
  /** 멈춰 있으면 재생을 켠다 (원자를 끌거나 두드릴 때) */
  play: () => void;
}

export function Chip({ on, onClick, children, title, disabled }: { on: boolean; onClick: () => void; children: ReactNode; title?: string; disabled?: boolean }) {
  return (
    <button type="button" title={title} disabled={disabled} aria-pressed={on} onClick={onClick} style={{ ...(on ? onBtn : btn), minHeight: 28, padding: "2px 10px", opacity: disabled ? 0.4 : 1 }}>
      {children}
    </button>
  );
}

/** 칩 묶음 사이의 얇은 세로선 */
export const Sep = () => <span aria-hidden style={{ width: 1, height: 18, background: "#E5E7EB", margin: "0 2px" }} />;

/** 0~63 → 운동 에너지 색 (차가움 = 잿빛 남색 → 뜨거움 = 주황·빨강), 미리 만든 표 */
export const HEAT: string[] = Array.from({ length: 64 }, (_, i) => {
  const t = i / 63;
  // #3B4A63 → #2563EB → #E2733F → #C2281D
  const stops: [number, number, number][] = [
    [59, 74, 99],
    [37, 99, 235],
    [226, 115, 63],
    [194, 40, 29],
  ];
  const s = Math.min(2.999, t * 3);
  const k = Math.floor(s);
  const f = s - k;
  const a = stops[k] as [number, number, number];
  const b = stops[k + 1] as [number, number, number];
  return `rgb(${Math.round(a[0] + (b[0] - a[0]) * f)},${Math.round(a[1] + (b[1] - a[1]) * f)},${Math.round(a[2] + (b[2] - a[2]) * f)})`;
});

/** 수식 조각: 글자 + (선택) 아래·위 첨자. 기울임은 i */
export type Part = string | { t: string; sub?: string; sup?: string; i?: boolean };

/**
 * 조각들을 이어 그린다 — 예: ["n = ", { t: "E", sub: "F", i: true }, " − …"]
 * 끝 x를 돌려준다. align "right"면 x가 오른쪽 끝
 */
export function rich(ctx: CanvasRenderingContext2D, parts: readonly Part[], x: number, y: number, size: number, color: string, align: "left" | "right" | "center" = "left"): number {
  const MF = "KaTeX_Main, 'Times New Roman', serif";
  const font = (sz: number, it: boolean) => `${it ? "italic " : ""}${sz}px ${MF}`;
  const width = () => {
    let wsum = 0;
    for (const p of parts) {
      if (typeof p === "string") {
        ctx.font = font(size, false);
        wsum += ctx.measureText(p).width;
      } else {
        ctx.font = font(size, p.i ?? true);
        wsum += ctx.measureText(p.t).width;
        ctx.font = font(size * 0.7, p.i ?? true);
        wsum += Math.max(p.sub ? ctx.measureText(p.sub).width : 0, p.sup ? ctx.measureText(p.sup).width : 0) + 1;
      }
    }
    return wsum;
  };
  let cx = x;
  if (align !== "left") {
    const wsum = width();
    cx = align === "right" ? x - wsum : x - wsum / 2;
  }
  ctx.fillStyle = color;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  for (const p of parts) {
    if (typeof p === "string") {
      ctx.font = font(size, false);
      ctx.fillText(p, cx, y);
      cx += ctx.measureText(p).width;
    } else {
      const it = p.i ?? true;
      ctx.font = font(size, it);
      ctx.fillText(p.t, cx, y);
      cx += ctx.measureText(p.t).width + 0.5;
      ctx.font = font(size * 0.7, it);
      let ew = 0;
      if (p.sub) {
        ctx.fillText(p.sub, cx, y + size * 0.3);
        ew = ctx.measureText(p.sub).width;
      }
      if (p.sup) {
        ctx.fillText(p.sup, cx, y - size * 0.38);
        ew = Math.max(ew, ctx.measureText(p.sup).width);
      }
      cx += ew + 1;
    }
  }
  return cx;
}

/** 위첨자 숫자 ("16" → "¹⁶") */
export const supNum = (s: string) => s.replace("-", "⁻").replace(/[0-9.]/g, (c) => (c === "." ? "·" : ("⁰¹²³⁴⁵⁶⁷⁸⁹"[Number(c)] as string)));

/** 10^x 를 "1.0×10¹⁶" 꼴로 */
export function pow10(logv: number): string {
  const e = Math.floor(logv + 1e-9);
  const m = 10 ** (logv - e);
  return `${m.toFixed(1)}×10${supNum(String(e))}`;
}

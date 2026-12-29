import { tr } from "../i18n";
import { penOpts, theme } from "../render/theme";
import { grainDefs } from "./grain";
import { nibStrokePath } from "./nibStroke";
import { pressureCurve, tuning } from "./penTuning";
import { centerlinePath, smoothStrokePath, type SmoothOptions } from "./smoothOutline";
import type { Point } from "./types";

/**
 * 펜 종류·선 모양 (삼성노트 펜 패널처럼) — 진행 중 획(PointerCanvas)과 저장된 획(InkLayer)이
 * 이 한 곳의 정의를 같이 써서, 그리는 동안과 다 그린 뒤 모양이 같다.
 * 손맛 숫자는 모두 penTuning.json (PC 조정 페이지에서 바꾼다).
 *
 * 삼성노트 차례: 만년필 · 캘리그래피 펜 · 펜 · 연필 · 브러시
 *   만년필       필압 + 속도 (빨리 쓰면 가늘게), 굵기 흐름을 부드럽게, 끝에서 튕기듯 가늘어짐
 *   캘리그래피 펜 납작한 펜촉을 일정한 각도로 쓸어 그린다 (nibStroke.ts) — 세로·가로 획은 굵고
 *                펜촉 방향으로 그으면 가늘다. 필압은 살짝만
 *   펜           선 모양: 굵기 일정 · 필압 · 긴 점선 · 짧은 점선
 *   연필         도장 엔진 (stampBrush.ts) — 필압이 진하기를 바꾸고 종이 결이 비친다 + 투명도
 *   브러시       수채화 — 필압에 크게 반응, 번지는 가장자리 · 젖은 테두리 · 머문 곳에 물감 고임
 *   형광펜: 둥근 촉 / 사각 촉, 필압 없음
 * 저장되는 이름(ballpoint …)은 예전 그대로 — 예전 획도 그대로 열린다.
 * 필압 사용은 Stroke.pressure (없으면 예전 규칙: 볼펜·캘리그래피는 고른 굵기, 나머지는 필압).
 */
export type PenBrush = "ballpoint" | "fountain" | "calligraphy" | "pencil" | "brush" | "custom";
export type HighlightBrush = "round" | "chisel";
export type Brush = PenBrush | HighlightBrush;
/** solid = 실선, dashed = 긴 점선(파선), dotted = 짧은 점선. taper·thin은 예전 획만 */
export type LineStyle = "solid" | "taper" | "thin" | "dashed" | "dotted";

/** 펜 이름 — 부를 때의 언어로 (모듈 상수면 언어를 바꿔도 그대로라 함수) */
export const penBrushes = (): Array<[PenBrush, string]> => [
  ["fountain", tr("만년필", "Fountain pen")],
  ["calligraphy", tr("캘리그래피 펜", "Calligraphy")],
  ["ballpoint", tr("펜", "Pen")],
  ["pencil", tr("연필", "Pencil")],
  ["brush", tr("수채화 브러시", "Watercolor")],
];
export const highlightBrushes = (): Array<[HighlightBrush, string]> => [
  ["round", tr("둥근 촉", "Round tip")],
  ["chisel", tr("사각 촉", "Chisel tip")],
];

/** 패널의 선 모양 단추 네 개 (삼성노트): 굵기 일정 · 필압 · 긴 점선 · 짧은 점선 */
export type LineChoice = "even" | "pressure" | "dashed" | "dotted";
export const lineChoices = (): Array<[LineChoice, string]> => [
  ["even", tr("굵기 일정 (필압 안 받음)", "Even width (no pressure)")],
  ["pressure", tr("필압 받기", "Pressure")],
  ["dashed", tr("긴 점선", "Long dashes")],
  ["dotted", tr("짧은 점선", "Short dashes")],
];
/** 선 모양을 고를 수 있는 펜 (삼성노트: 펜·연필만) */
export const hasLineStyles = (brush: Brush | undefined): boolean => brush === "ballpoint" || brush === "pencil";

/** 획 하나의 모양 — Stroke에 저장되는 필드와 같다 (없는 필드는 예전 획 = 볼펜·실선) */
export interface StrokeLook {
  tool: "pen" | "highlighter";
  color?: string | undefined;
  width?: number | undefined;
  brush?: Brush | undefined;
  line?: LineStyle | undefined;
  /** 형광펜·연필 투명도 0~1 */
  opacity?: number | undefined;
  /** 가져온 브러시 id (brush = "custom") */
  stamp?: string | undefined;
  /** 필압 받기 (없으면 예전 규칙) */
  pressure?: boolean | undefined;
  /** 영역 지우개로 잘린 끝 — 그쪽 끝은 가늘어지지 않는다 */
  cutStart?: boolean | undefined;
  cutEnd?: boolean | undefined;
}

/** 이 획이 필압을 쓰나 */
export function usesPressure(look: StrokeLook): boolean {
  if (look.tool === "highlighter") return false;
  if (look.pressure !== undefined) return look.pressure;
  // 예전 획: 볼펜(이름 없음)·캘리그래피는 고른 굵기, 나머지 펜은 필압
  return look.brush !== undefined && look.brush !== "ballpoint" && look.brush !== "calligraphy";
}

/** 펜 종류의 크기 배율 (조정 페이지의 "크기") */
export function sizeScale(look: StrokeLook): number {
  const t = tuning();
  if (look.tool === "highlighter") return t.highlighter.sizeScale;
  switch (look.brush) {
    case "fountain":
      return t.fountain.sizeScale;
    case "calligraphy":
      return t.calligraphy.sizeScale;
    case "pencil":
      return t.pencil.sizeScale;
    case "brush":
    case "custom":
      return t.brush.sizeScale;
    default:
      return t.ballpoint.sizeScale;
  }
}

/** 도장 엔진으로 그리는 펜 (연필 · 수채화 · 가져온 브러시) */
export const isRasterBrush = (look: StrokeLook): boolean => look.tool === "pen" && (look.brush === "pencil" || look.brush === "brush" || look.brush === "custom") && look.line !== "dashed" && look.line !== "dotted";

/**
 * 만년필 손맛: 필압 곡선 × 속도(빨리 쓰면 가늘게) → 굵기를 부드럽게 따라가게 (거리 기준 저역 필터)
 * → 획 끝에서 튕기듯 가늘어짐. 결과는 필압 자리에 "굵기 배율"로 넣어 외곽선 계산에 쓴다.
 * 잘린 끝(cutEnd)은 튕기지 않는다.
 */
export function fountainDynamics(points: readonly Point[], look: Pick<StrokeLook, "pressure" | "cutEnd" | "brush" | "tool"> = { tool: "pen", brush: "fountain" }): Point[] {
  const f = tuning().fountain;
  const pressureOn = usesPressure({ tool: "pen", brush: "fountain", pressure: look.pressure });
  if (points.length < 2) return points.map((p) => ({ ...p, p: pressureCurve(pressureOn ? p.p : 0.5, f.pressureLo, f.pressureHi, f.pressureGamma) }));
  const out: Point[] = [];
  let w = -1;
  let total = 0;
  for (let i = 1; i < points.length; i++) total += Math.hypot((points[i] as Point).x - (points[i - 1] as Point).x, (points[i] as Point).y - (points[i - 1] as Point).y);
  const lag = Math.max(1, f.lagPx);
  const zone = look.cutEnd ? 0 : Math.min(total * f.flickShare, f.flickLen);
  // 속도는 최근 6px 이상 간 거리로 잰다 — 촘촘한 표본(그리는 중)과 솎은 점(저장된 획)에서 같은 값
  const vs: number[] = [0];
  {
    let j = 0;
    let back = 0;
    for (let i = 1; i < points.length; i++) {
      const p = points[i] as Point;
      const prev = points[i - 1] as Point;
      back += Math.hypot(p.x - prev.x, p.y - prev.y);
      while (j < i - 1) {
        const a = points[j] as Point;
        const b = points[j + 1] as Point;
        const step = Math.hypot(b.x - a.x, b.y - a.y);
        if (back - step < 6) break;
        back -= step;
        j++;
      }
      vs.push(back / Math.max(1, p.t - (points[j] as Point).t)); // px/ms
    }
    // 첫 점은 다음 구간의 속도로 (멈춰 있다고 보면 시작이 괜히 굵어진다)
    vs[0] = vs[1] ?? 0;
  }
  let run = 0;
  let prevTarget = -1;
  for (let i = 0; i < points.length; i++) {
    const p = points[i] as Point;
    const prev = points[Math.max(0, i - 1)] as Point;
    const d = Math.hypot(p.x - prev.x, p.y - prev.y);
    run += d;
    const v = vs[i] as number;
    const speed = Math.min(1.3, Math.max(f.speedMin, 1.3 - f.speedThin * v));
    const target = pressureCurve(pressureOn ? p.p : 0.5, f.pressureLo, f.pressureHi, f.pressureGamma) * speed;
    if (w < 0) w = target;
    else {
      // 굵기가 목표를 거리 기준으로 따라간다 (lagPx마다 약 63 %) — 점 사이를 2px 걸음으로 나눠 표본 간격과 무관하게
      const m = Math.max(1, Math.ceil(d / 2));
      const a = 1 - Math.exp(-d / m / lag);
      for (let k = 1; k <= m; k++) {
        const tk = prevTarget + (target - prevTarget) * (k / m);
        w += (tk - w) * a;
      }
    }
    prevTarget = target;
    const left = total - run;
    const flick = zone > 0 && left < zone ? Math.max(f.flickMin, (left / zone) ** 0.6) : 1;
    out.push({ ...p, p: w * flick });
  }
  return out;
}

/** 만년필 끝의 튕기듯 가늘어지는 구간 최대 길이 — 그리는 동안 이 구간은 굳히지 않는다 */
export const flickMax = (): number => tuning().fountain.flickLen;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function outlineOptions(look: StrokeLook, baseWidth: number): SmoothOptions {
  const t = tuning();
  const w = baseWidth * sizeScale(look);
  if (look.tool === "highlighter") {
    return look.brush === "chisel" ? { baseWidth: w, pressure: () => 1, nib: { angle: (t.highlighter.chiselAngleDeg * Math.PI) / 180, min: t.highlighter.chiselMin } } : { baseWidth: w, pressure: () => 1 };
  }
  // 예전 획의 "가는 선"
  if (look.line === "thin") return { baseWidth: w * 0.6, pressure: () => 1 };
  const lineTaper = look.line === "taper" && !look.cutEnd ? { taperEnd: 0.55 } : {};
  const on = usesPressure(look);
  switch (look.brush) {
    case "fountain":
      // fountainDynamics가 넣은 굵기 배율 그대로
      return { baseWidth: w, pressure: (p) => clamp(p, 0.05, 3) };
    case "pencil": {
      // (점선·파선 연필과 예전 미리보기만 — 실선 연필은 도장 엔진)
      const k = t.pencil.sizePressure;
      return { baseWidth: w, pressure: (p) => (on ? 1 - k + k * Math.min(2, p * 2) : 1), ...lineTaper };
    }
    case "brush":
    case "custom": {
      const b = t.brush;
      return { baseWidth: w, pressure: (p) => (on ? pressureCurve(p, b.pressureLo, b.pressureHi, b.pressureGamma) : 1) };
    }
    default: {
      const b = t.ballpoint;
      return { baseWidth: w, pressure: (p) => (on ? pressureCurve(p, b.pressureLo, b.pressureHi, b.pressureGamma) : 1), ...lineTaper };
    }
  }
}

/** 수채화·브러시 외곽선 옵션 (도장 엔진이 같이 쓴다) */
/** 수채화 칠 모양 — scaledWidth는 이미 크기 배율(sizeScale)을 곱한 굵기 (두 번 곱하지 않게) */
export function brushOutlineOptions(look: StrokeLook, scaledWidth: number): SmoothOptions {
  return { ...outlineOptions({ ...look, brush: "brush" }, 1), baseWidth: scaledWidth };
}

/** 도장 그림(연필·가져온 브러시) 전체 투명도 — 그리는 중 조각과 다 그은 그림이 같은 값을 쓴다 */
export function rasterOpacity(look: StrokeLook): number | undefined {
  return look.brush === "pencil" ? (look.opacity ?? 0.9) : undefined;
}

/**
 * 이 획이 칠해질 수 있는 가장 굵은 반폭 (월드 px) — 지우개가 "보이는 가장자리"에서부터 닿게.
 * 지금 가중치(필압 최대 배율·크기 배율·번짐)에서 바로 계산한다.
 */
export function maxHalfWidth(look: StrokeLook): number {
  const t = tuning();
  const w = (look.width ?? (look.tool === "highlighter" ? penOpts.highlightWidth.default : 2.6)) * sizeScale(look);
  if (look.tool === "highlighter") return w / 2;
  if (isLineDrawn(look)) return w / 2;
  const on = usesPressure(look);
  let k: number;
  switch (look.brush) {
    case "fountain":
      // 필압 최대 × 느리게 쓸 때 최대 1.3배
      k = (on ? Math.max(1, t.fountain.pressureHi) : 1) * 1.3;
      break;
    case "calligraphy":
      k = t.calligraphy.nibLength * (on ? Math.max(1, t.calligraphy.pressureHi) : 1);
      break;
    case "pencil":
      k = (on ? 1 + t.pencil.sizePressure : 1) * 1.1;
      break;
    case "brush":
      k = (on ? Math.max(1, t.brush.pressureHi) : 1) * (1 + t.brush.bleedAmount * 0.5);
      break;
    case "custom":
      k = (on ? Math.max(1, t.brush.pressureHi) : 1) * 1.1;
      break;
    default:
      k = (on ? Math.max(1, t.ballpoint.pressureHi) : 1) * 1.05;
  }
  return (w * k) / 2;
}

/** 점선·파선은 외곽선을 칠하지 않고 중심선을 굵기만큼 긋는다 */
export const isLineDrawn = (look: StrokeLook): boolean => look.tool === "pen" && (look.line === "dashed" || look.line === "dotted");

/** 캘리그래피 펜촉 */
function calligraphyD(points: readonly Point[], look: StrokeLook, w: number): string {
  const c = tuning().calligraphy;
  const s = w * c.sizeScale;
  const on = usesPressure(look);
  return nibStrokePath(points, s * c.nibLength, (c.nibAngleDeg * Math.PI) / 180, s * c.nibThin, on ? (p) => pressureCurve(p, c.pressureLo, c.pressureHi) : undefined);
}

/** 획 → SVG path d */
export function strokeD(points: readonly Point[], look: StrokeLook): string {
  const w = look.width ?? (look.tool === "highlighter" ? penOpts.highlightWidth.default : 2.6);
  if (isLineDrawn(look)) return centerlinePath(points);
  if (look.tool === "pen" && look.brush === "calligraphy" && look.line !== "thin") return calligraphyD(points, look, w);
  if (look.tool === "pen" && look.brush === "fountain" && look.line !== "thin") return smoothStrokePath(fountainDynamics(points, look), outlineOptions(look, w));
  return smoothStrokePath(points, outlineOptions(look, w));
}

/** 만년필: 이미 fountainDynamics를 거친 점으로 외곽선만 (그리는 중 조각마다 굵기 흐름이 끊기지 않게) */
export function fountainOutlineD(dynamicPoints: readonly Point[], look: StrokeLook): string {
  return smoothStrokePath(dynamicPoints, outlineOptions(look, look.width ?? 2.6));
}

// ─────────────────────────────────────────────────────────── 질감 (종이 결)

/** 캔버스 SVG 안에 한 번 넣는 정의 (점선 연필 결) — 내보내기에도 같이 담긴다 */
export function inkFilterMarkup(): string {
  return grainDefs();
}

/** 이 획에 결 가리개가 필요한가 (점선·파선 연필 — 실선 연필·브러시는 도장 엔진이 결을 넣는다) */
export function strokeMask(look: StrokeLook): string | undefined {
  if (look.tool !== "pen") return undefined;
  // 수채화는 그리는 동안 맑은 물감 (결은 다 그은 그림에서 — 미리보기에 흰 티가 박히지 않게)
  if (look.brush === "pencil") return "url(#sl-pencil-mask)";
  return undefined;
}

/** 획을 그리는 속성 (SVG path에 그대로) */
export function strokeAttrs(look: StrokeLook): {
  fill: string;
  stroke?: string;
  strokeWidth?: number;
  strokeDasharray?: string;
  strokeLinecap?: "round";
  strokeLinejoin?: "round";
  opacity?: number;
  mixBlendMode?: "multiply";
  mask?: string;
} {
  const color = look.color ?? theme.color.ink;
  if (look.tool === "highlighter") {
    return { fill: color, opacity: look.opacity ?? penOpts.highlightOpacity, mixBlendMode: "multiply" };
  }
  const mask = strokeMask(look);
  // 연필은 고른 투명도 (예전 연필 획은 0.82) · 수채화·가져온 브러시의 벡터 모양은 옅게
  const opacity =
    look.brush === "pencil" ? (look.opacity ?? 0.82) : look.brush === "brush" ? Math.min(0.9, tuning().brush.coreAlpha + 0.1) : look.brush === "custom" ? 0.55 : undefined;
  const extra = { ...(opacity !== undefined ? { opacity } : {}), ...(mask ? { mask } : {}) };
  if (isLineDrawn(look)) {
    const w = (look.width ?? 2.6) * sizeScale(look);
    return {
      fill: "none",
      stroke: color,
      strokeWidth: w,
      // 긴 점선 = 긴 선 + 짧은 틈 · 짧은 점선 = 동그란 점 (삼성노트)
      strokeDasharray: look.line === "dashed" ? `${w * 3.2} ${w * 2.4}` : `0 ${w * 2.2}`,
      strokeLinecap: "round",
      strokeLinejoin: "round",
      ...extra,
    };
  }
  return { fill: color, ...extra };
}

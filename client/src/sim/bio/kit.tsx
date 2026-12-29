import { Pause, Play, RotateCcw } from "lucide-react";
import type { PointerEvent as RPointerEvent, ReactElement, ReactNode } from "react";
import { tr } from "../../i18n";
import { theme } from "../../render/theme";
import { btn, onBtn, Pills } from "../theorem/kit";
import type { BioKey } from "./state";

/** 생명과학 상자 공용 부품 — 색 · 재생 단추 · 가까운 주제 알약 */

export const INK = theme.color.ink;
export const BLUE = theme.color.accent;
export const GREY = theme.color.asymptote;
export const ORANGE = "#E2733F";
export const GREEN = "#2FA37A";
export const RED = "#DC4A3F";
export const PURPLE = "#8B5FBF";
export const GRID = "#EEF0F3";
export const SOFT = "#F7F8FA";
export const SERIF = "KaTeX_Main, 'Times New Roman', serif";

/** 그림 안 작은 글씨 (SVG text) */
export const small = { fontSize: 11.5, fill: GREY, fontFamily: theme.font.ui } as const;
export const label = { fontSize: 12, fill: INK, fontFamily: theme.font.ui } as const;

/** 화면 좌표 → SVG 좌표 (노트 확대·축소와 무관) */
export function svgXY(e: RPointerEvent<Element>, el: Element | null, W: number, H: number): [number, number] {
  const r = el?.getBoundingClientRect();
  if (!r || r.width === 0) return [0, 0];
  return [((e.clientX - r.left) * W) / r.width, ((e.clientY - r.top) * H) / r.height];
}

export function PlayBtn({ on, onClick, interactive, label: l }: { on: boolean; onClick: () => void; interactive: boolean; label?: string }): ReactElement {
  return (
    <button type="button" style={on ? onBtn : btn} onClick={onClick} disabled={!interactive} aria-pressed={on}>
      {on ? <Pause size={14} /> : <Play size={14} />} {on ? tr("멈추기", "Pause") : (l ?? tr("재생", "Play"))}
    </button>
  );
}

export function ResetBtn({ onClick, interactive, label: l }: { onClick: () => void; interactive: boolean; label?: string }): ReactElement {
  return (
    <button type="button" style={btn} onClick={onClick} disabled={!interactive}>
      <RotateCcw size={14} /> {l ?? tr("처음부터", "Start over")}
    </button>
  );
}

/** 켜고 끄는 알약 하나 */
export function Toggle({ on, onClick, children, interactive }: { on: boolean; onClick: () => void; children: ReactNode; interactive: boolean }): ReactElement {
  return (
    <button type="button" style={on ? onBtn : btn} aria-pressed={on} onClick={onClick} disabled={!interactive}>
      {children}
    </button>
  );
}

/** 가까운 주제끼리 갈아타는 알약 줄 (복제·전사·번역 / 동물·식물·세균) */
export function TopicPills({ k, options, go }: { k: BioKey; options: Array<{ v: BioKey; ko: string; en: string }>; go: (k: BioKey) => void }): ReactElement {
  return <Pills value={k} options={options.map((o) => ({ v: o.v, label: tr(o.ko, o.en) }))} onChange={(v) => v !== k && go(v)} label={tr("주제", "Topic")} />;
}

/** 0~1 사이로 */
export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
/** 구간 [a, b]에서 t의 진행 (0~1) */
export const seg = (t: number, a: number, b: number) => clamp01((t - a) / (b - a));
export const ease = (u: number) => u * u * (3 - 2 * u);

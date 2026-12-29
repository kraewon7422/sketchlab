import type { ReactElement } from "react";
import { theme } from "../../../../render/theme";
import { MONO } from "../kit";

/**
 * 이름 · 슬라이더 · 값 한 줄 — 이름 칸 폭을 고정해 여러 줄의 슬라이더 시작점이 가지런하다.
 * 끄는 동안 onSlide(v, false), 놓으면 onSlide(v, true) (Undo 1단계).
 */
export function BSlide({ label, name, value, min, max, step, show, onSlide, lw = 64, vw = 74 }: { label: string; name: string; value: number; min: number; max: number; step: number; show: string; onSlide: (v: number, done: boolean) => void; lw?: number; vw?: number }): ReactElement {
  const end = (e: { currentTarget: HTMLInputElement }) => onSlide(Number(e.currentTarget.value), true);
  return (
    <label style={{ display: "grid", gridTemplateColumns: `${lw}px 1fr ${vw}px`, gap: 8, alignItems: "center", width: "100%", fontSize: 12.5, color: theme.color.ink, minWidth: 0 }}>
      <span style={{ whiteSpace: "nowrap", textAlign: "right", overflow: "hidden", textOverflow: "ellipsis" }}>{label}</span>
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

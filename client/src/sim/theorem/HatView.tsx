import { useMemo, type ReactElement } from "react";
import { tr } from "../../i18n";
import { theme } from "../../render/theme";
import { hatPatch, hatPoly, isMirror, type HatLabel } from "./hat";
import { Slider } from "../../render/figureKit";
import { Note } from "../notes";
import { btn, Controls, Num, onBtn, ORANGE, Readout, SliderBox } from "./kit";
import type { HatState, ViewProps } from "./state";

/**
 * 아인슈타인 타일 — 모자 하나로 평면을 덮는 치환 타일링 (Smith–Myers–Kaplan–Goodman-Strauss 2023).
 *   단계를 올리면 H·T·P·F 메타타일이 더 큰 메타타일로 바뀌며 모자가 4 → 25 → 169 → 1156장으로 는다.
 *   주황 = 뒤집힌(거울상) 모자. 메타타일 색 보기 = Kaplan의 H·T·P·F 묶음.
 */

const cache = new Map<number, ReturnType<typeof hatPatch>>();
const patchOf = (level: number) => {
  let p = cache.get(level);
  if (!p) {
    p = hatPatch(level);
    cache.set(level, p);
  }
  return p;
};

const META_FILL: Record<HatLabel, string> = { H1: "#F2A477", H: "#D6E3FB", T: "#FFFFFF", P: "#EEF1F6", F: "#BFD0F4" };

export function HatView({ W, interactive, st, set, tabs }: ViewProps<HatState>): ReactElement {
  const level = Math.max(1, Math.min(4, Math.round(st.level)));
  const { hats } = patchOf(level);
  const polys = useMemo(() => hats.map((h) => ({ p: hatPoly(h.T), m: isMirror(h.T), label: h.label })), [hats]);
  const H = Math.round(Math.min(W * 0.72, 480));

  let x0 = Infinity;
  let x1 = -Infinity;
  let y0 = Infinity;
  let y1 = -Infinity;
  for (const { p } of polys)
    for (const q of p) {
      x0 = Math.min(x0, q.x);
      x1 = Math.max(x1, q.x);
      y0 = Math.min(y0, q.y);
      y1 = Math.max(y1, q.y);
    }
  const sc = Math.min((W - 16) / (x1 - x0), (H - 16) / (y1 - y0));
  const ox = (W - (x1 - x0) * sc) / 2;
  const oy = (H - (y1 - y0) * sc) / 2;
  const path = (p: Array<{ x: number; y: number }>) => "M" + p.map((q) => `${(ox + (q.x - x0) * sc).toFixed(1)},${(H - oy - (q.y - y0) * sc).toFixed(1)}`).join("L") + "Z";

  const mirrors = polys.filter((x) => x.m).length;
  const sw = level >= 4 ? 0.45 : level === 3 ? 0.7 : 1.1;
  const fillOf = (x: (typeof polys)[number]) => {
    if (x.m && st.mirror) return ORANGE;
    if (st.meta) return META_FILL[x.label];
    return "#E8EFFD";
  };

  return (
    <div>
      <svg width={W} height={H} role="img" aria-label={tr(`모자 타일 ${polys.length}장`, `${polys.length} hat tiles`)} style={{ display: "block" }}>
        {polys.map((x, i) => (
          <path key={i} d={path(x.p)} fill={fillOf(x)} stroke={theme.color.ink} strokeWidth={sw} strokeLinejoin="round" />
        ))}
      </svg>
      {tabs}
      <Readout>
        {tr("모자 ", "Hats ")}
        <Num>{polys.length.toLocaleString("en-US")}</Num>
        {tr(" · 뒤집힌 모자 ", " · reflected ")}
        <Num color={ORANGE}>{mirrors.toLocaleString("en-US")}</Num>
        <span style={{ color: theme.color.asymptote }}>{` (${((mirrors / polys.length) * 100).toFixed(1)}%)`}</span>
      </Readout>
      <Controls>
        <button type="button" aria-pressed={st.mirror} style={st.mirror ? onBtn : btn} onClick={() => set({ mirror: !st.mirror }, true, tr("거울상 강조", "Highlight reflections"))}>
          {tr("뒤집힌 모자", "Reflected hats")}
        </button>
        <button type="button" aria-pressed={st.meta} style={st.meta ? onBtn : btn} onClick={() => set({ meta: !st.meta }, true, tr("메타타일 색", "Metatile colours"))}>
          {tr("메타타일 색", "Metatile colours")}
        </button>
      </Controls>
      <SliderBox interactive={interactive} width={W}>
        <Slider label="n" name={tr("치환 단계", "Substitution level")} value={level} min={1} max={4} step={1} show={`${level}`} onSlide={(v, done) => set({ level: v }, done, tr("치환 단계", "Substitution level"))} />
      </SliderBox>
      <Note>
        {tr(
          "모양 하나로 평면을 덮되 무늬가 절대 반복되지 않는 타일 — David Smith 외 (2023). 뒤집힌 모자(주황)가 꼭 섞인다.",
          "One shape that tiles the plane but never periodically — David Smith et al. (2023). Some reflected hats (orange) are always needed.",
        )}
      </Note>
      <Note>arXiv:2303.10798 · {tr("치환 그림: C. S. Kaplan, hatviz", "substitution: C. S. Kaplan, hatviz")}</Note>
    </div>
  );
}

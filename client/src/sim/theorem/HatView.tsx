import { useMemo, type ReactElement } from "react";
import { tr } from "../../i18n";
import { theme } from "../../render/theme";
import { hatPatch, hatPoly, isMirror, type HatLabel } from "./hat";
import { btn, Card, MONO, onBtn, ORANGE, Row, Slide, SOFT, Stat } from "./kit";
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

export function HatView({ W, st, set }: ViewProps<HatState>): ReactElement {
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
    <div style={{ display: "grid", gap: 8 }}>
      <svg width={W} height={H} role="img" aria-label={tr(`모자 타일 ${polys.length}장`, `${polys.length} hat tiles`)} style={{ display: "block", background: SOFT, borderRadius: 10, border: "1px solid #E3E6EB" }}>
        {polys.map((x, i) => (
          <path key={i} d={path(x.p)} fill={fillOf(x)} stroke={theme.color.ink} strokeWidth={sw} strokeLinejoin="round" />
        ))}
      </svg>
      <Row>
        <Stat label={tr("모자", "Hats")} value={polys.length.toLocaleString("en-US")} />
        <Stat label={tr("뒤집힌 모자", "Reflected")} value={mirrors.toLocaleString("en-US")} color={ORANGE} />
        <Stat label={tr("비율", "Ratio")} value={`${((mirrors / polys.length) * 100).toFixed(1)}%`} />
      </Row>
      <Slide label={tr("단계", "lvl")} name={tr("치환 단계", "Substitution level")} value={level} min={1} max={4} step={1} show={`${level}`} onSlide={(v, done) => set({ level: v }, done, tr("치환 단계", "Substitution level"))} />
      <Row>
        <button type="button" aria-pressed={st.mirror} style={st.mirror ? onBtn : btn} onClick={() => set({ mirror: !st.mirror }, true, tr("거울상 강조", "Highlight reflections"))}>
          {tr("뒤집힌 모자 강조", "Highlight reflected hats")}
        </button>
        <button type="button" aria-pressed={st.meta} style={st.meta ? onBtn : btn} onClick={() => set({ meta: !st.meta }, true, tr("메타타일 색", "Metatile colours"))}>
          {tr("메타타일(H·T·P·F) 색", "Metatile (H·T·P·F) colours")}
        </button>
      </Row>
      <Card accent={ORANGE}>
        <b>{tr("아인슈타인(ein Stein = 돌 하나) 문제: ", "The einstein (\u201cone stone\u201d) problem: ")}</b>
        {tr(
          "모양 하나만으로 평면을 빈틈없이 덮되, 어떻게 덮어도 절대 같은 무늬가 반복(주기)되지 않는 타일이 있을까? 2023년 취미 수학자 David Smith가 찾은 \u201c모자\u201d가 그 답이다 — 정육각형을 쪼갠 연(kite) 8개를 붙인 모양으로, Myers·Kaplan·Goodman-Strauss와 함께 컴퓨터 도움 증명까지 마쳤다.",
          "Is there a single shape that tiles the plane, but only ever non-periodically? In 2023 hobbyist David Smith found the \u201chat\u201d — eight kites cut from a hexagon grid — and with Myers, Kaplan and Goodman-Strauss proved it works.",
        )}
        <div style={{ marginTop: 4 }}>
          {tr(
            "모자 타일링에는 뒤집힌 모자(주황)가 꼭 섞인다. 몇 달 뒤 같은 팀은 뒤집지 않고도 되는 \u201c스펙터(Spectre)\u201d를 찾았다 — 진짜 의미의 아인슈타인.",
            "Hat tilings always need some reflected hats (orange). Months later the same team found the \u201cSpectre\u201d, which needs no reflections at all — a true einstein.",
          )}
        </div>
        <div style={{ fontSize: 11, color: theme.color.asymptote, marginTop: 4, fontFamily: MONO }}>arXiv:2303.10798 · arXiv:2305.17743 · {tr("치환 그림: C. S. Kaplan, hatviz (BSD-3)", "substitution: C. S. Kaplan, hatviz (BSD-3)")}</div>
      </Card>
    </div>
  );
}

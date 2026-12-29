import { Pause, Play } from "lucide-react";
import { useId, useMemo, useRef, useState, type ReactElement } from "react";
import { tr } from "../../i18n";
import { theme } from "../../render/theme";
import { Slider } from "../../render/figureKit";
import { Note } from "../notes";
import { btn, Controls, MONO, Num, onBtn, ORANGE, overlayText, Readout, SliderBox, SOFT, useLoop } from "./kit";
import { pathOf, SOFA_AREA, sofaShape, toHall, type P2, type SofaKind, type SofaShape } from "./sofa";
import type { SofaState, ViewProps } from "./state";

/**
 * 소파 옮기기 — 폭 1인 ㄱ자 복도를 실제로 돌아 나가는 Hammersley·Gerver 소파.
 *   복도 기준: 소파가 들어와서(0~20%) 돌며 미끄러지고(20~80%) 아래로 나간다(80~100%).
 *   소파 기준: 소파는 그대로, 복도가 돌고 미끄러진다 — 소파 = 모든 복도 자리의 공통 부분 (Romik의 그림 5).
 */

const cache = new Map<SofaKind, SofaShape>();
const shapeOf = (k: SofaKind) => {
  let s = cache.get(k);
  if (!s) {
    s = sofaShape(k, 320, 180, 200);
    cache.set(k, s);
  }
  return s;
};

/** 진행 u → (회전각 t, 들어오기·나가기 밀기) */
function pose(u: number): { t: number; dx: number; dy: number } {
  if (u < 0.2) return { t: 0, dx: -2.4 * (1 - u / 0.2), dy: 0 };
  if (u > 0.8) return { t: Math.PI / 2, dx: 0, dy: -2.6 * ((u - 0.8) / 0.2) };
  return { t: ((u - 0.2) / 0.6) * (Math.PI / 2), dx: 0, dy: 0 };
}

export function SofaView({ W, interactive, st, set, tabs }: ViewProps<SofaState>): ReactElement {
  const shape = useMemo(() => shapeOf(st.kind), [st.kind]);
  const other = useMemo(() => shapeOf(st.kind === "gerver" ? "hammersley" : "gerver"), [st.kind]);
  const [play, setPlay] = useState(false);
  const clipId = useId();
  const uRef = useRef(st.u);
  uRef.current = st.u;
  useLoop(
    play,
    (dt) => {
      let u = uRef.current + dt / 7;
      if (u > 1) u = 0;
      set({ u }, false, "");
      return true;
    },
    () => set({}, true, tr("소파 재생", "Sofa playback")),
  );

  const H = Math.round(Math.min(W * 0.66, 440));
  const path = pathOf(st.kind);
  const { t, dx, dy } = pose(st.u);

  // 보는 범위
  const hall = st.frame === "hall";
  const view = hall ? { x0: -4.4, x1: 2.0, y0: -3.1, y1: 1.6 } : { x0: shape.x0 - 0.5, x1: shape.x1 + 0.6, y0: -1.6, y1: 2.2 };
  const sc = Math.min((W - 20) / (view.x1 - view.x0), (H - 20) / (view.y1 - view.y0));
  const ox = (W - (view.x1 - view.x0) * sc) / 2;
  const oy = (H - (view.y1 - view.y0) * sc) / 2;
  const X = (x: number) => ox + (x - view.x0) * sc;
  const Y = (y: number) => H - oy - (y - view.y0) * sc;
  const poly = (P: P2[]) => P.map((p) => `${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`).join(" ");

  const sofaHall = (s: SofaShape, k: SofaKind) => s.outline.map((p) => {
    const q = toHall(p, t, pathOf(k));
    return { x: q.x + dx, y: q.y + dy };
  });
  /** 복도 벽 (복도 좌표) → 소파 좌표 */
  const wallsAt = (tt: number): P2[][] => {
    const o = path(tt);
    const R = (x: number, y: number): P2 => ({ x: o.x + Math.cos(tt) * x - Math.sin(tt) * y, y: o.y + Math.sin(tt) * x + Math.cos(tt) * y });
    return [
      [R(-8, 1), R(1, 1), R(1, -8)],
      [R(-8, 0), R(0, 0), R(0, -8)],
    ];
  };

  const wallC = theme.color.ink;
  const color = st.kind === "gerver" ? ORANGE : theme.color.accent;
  const fill = st.kind === "gerver" ? "rgba(226,115,63,0.22)" : "rgba(37,99,235,0.18)";
  const ghostT = Array.from({ length: 13 }, (_, i) => (i / 12) * (Math.PI / 2));
  const tPath = Array.from({ length: 61 }, (_, i) => path((i / 60) * (Math.PI / 2)));


  return (
    <div>
      <svg width={W} height={H} role="img" aria-label={tr("ㄱ자 복도와 소파", "L-shaped hallway and sofa")} style={{ display: "block" }}>
        <defs>
          <clipPath id={clipId}>
            <rect x={0} y={0} width={W} height={H} />
          </clipPath>
        </defs>
        <g clipPath={`url(#${clipId})`}>
          {hall ? (
            <>
              {/* 복도 바닥 */}
              <path d={`M${X(-9)},${Y(1)} H${X(1)} V${Y(-9)} H${X(0)} V${Y(0)} H${X(-9)} Z`} fill={SOFT} />
              <path d={`M${X(-9)},${Y(1)} H${X(1)} V${Y(-9)}`} fill="none" stroke={wallC} strokeWidth={2} />
              <path d={`M${X(-9)},${Y(0)} H${X(0)} V${Y(-9)}`} fill="none" stroke={wallC} strokeWidth={2} />
              {/* 다른 소파 (비교용, 흐리게) */}
              <polygon points={poly(sofaHall(other, st.kind === "gerver" ? "hammersley" : "gerver"))} fill="none" stroke={theme.color.asymptote} strokeDasharray="4 3" strokeWidth={1} />
              <polygon points={poly(sofaHall(shape, st.kind))} fill={fill} stroke={color} strokeWidth={1.6} strokeLinejoin="round" />
              <text x={X(-4.2)} y={Y(1) - 8} fontSize={12} fill={theme.color.asymptote}>
                {tr("폭 1", "width 1")}
              </text>
            </>
          ) : (
            <>
              {ghostT.map((g, i) =>
                wallsAt(g).map((w, j) => <polyline key={`${i}-${j}`} points={poly(w)} fill="none" stroke="#D9DEE6" strokeWidth={0.8} />),
              )}
              <polygon points={poly(shape.outline)} fill={fill} stroke={color} strokeWidth={1.6} strokeLinejoin="round" />
              {wallsAt(t).map((w, j) => (
                <polyline key={j} points={poly(w)} fill="none" stroke={wallC} strokeWidth={2} />
              ))}
              <polyline points={poly(tPath)} fill="none" stroke={theme.color.ok} strokeWidth={1.4} strokeDasharray="5 3" />
              <circle cx={X(path(t).x)} cy={Y(path(t).y)} r={4} fill={theme.color.ok} />
              <text x={X(path(t).x) + 8} y={Y(path(t).y) - 8} fontSize={12} fill={theme.color.ok} fontFamily={MONO}>
                x(t)
              </text>
            </>
          )}
        </g>
        <text x={4} y={H - 6} style={overlayText}>
          {`t = ${((t * 180) / Math.PI).toFixed(0)}°`}
        </text>
      </svg>

      {tabs}
      <Readout>
        {tr("넓이 ", "Area ")}
        <Num color={color}>{SOFA_AREA[st.kind].toFixed(5)}</Num>
        <span style={{ color: theme.color.asymptote }}>{st.kind === "gerver" ? tr(" · 가장 큼 (Baek 2024)", " · the largest (Baek 2024)") : " · π/2 + 2/π"}</span>
      </Readout>
      <Controls>
        {(["hammersley", "gerver"] as const).map((k) => (
          <button key={k} type="button" aria-pressed={st.kind === k} style={st.kind === k ? onBtn : btn} onClick={() => set({ kind: k }, true, tr("소파 바꾸기", "Change sofa"))}>
            {k === "gerver" ? "Gerver" : "Hammersley"}
          </button>
        ))}
        <button type="button" aria-pressed={st.frame === "sofa"} style={st.frame === "sofa" ? onBtn : btn} onClick={() => set({ frame: st.frame === "sofa" ? "hall" : "sofa" }, true, tr("보는 기준", "Frame"))}>
          {tr("소파 기준", "Sofa frame")}
        </button>
        <button type="button" style={play ? onBtn : btn} onClick={() => {
            if (play) set({}, true, tr("소파 재생", "Sofa playback"));
            setPlay(!play);
          }} disabled={!interactive}>
          {play ? <Pause size={14} /> : <Play size={14} />} {play ? tr("멈추기", "Pause") : tr("움직이기", "Move")}
        </button>
      </Controls>
      <SliderBox interactive={interactive} width={W}>
        <Slider label="u" name={tr("진행", "Progress")} value={st.u} min={0} max={1} step={0.002} show={`${Math.round(st.u * 100)}%`} onSlide={(v, done) => set({ u: v }, done, tr("소파 진행", "Sofa progress"))} />
      </SliderBox>

      <Note>
        {tr(
          "폭 1인 ㄱ자 복도를 돌아 나갈 수 있는 가장 큰 도형은? 백진언(2024)이 Gerver의 소파(곡선 18조각)가 답임을 증명 — arXiv:2411.19826.",
          "What is the largest shape that fits around the corner of a width-1 L-shaped hallway? Jineon Baek (2024) proved it is Gerver\u2019s 18-piece sofa — arXiv:2411.19826.",
        )}
      </Note>
      <Note>{tr(`점선 = 비교용 다른 소파 · 이 그림에서 잰 넓이 ${shape.area.toFixed(3)} (회전각 200개로 근사)`, `Dashed = the other sofa · area measured here ${shape.area.toFixed(3)} (200 rotation steps)`)}</Note>
    </div>
  );
}

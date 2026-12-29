import { Pause, Play } from "lucide-react";
import { useId, useMemo, useRef, useState, type ReactElement } from "react";
import { tr } from "../../i18n";
import { theme } from "../../render/theme";
import { btn, Card, MONO, onBtn, ORANGE, Row, Seg, Slide, SOFT, Stat, useLoop } from "./kit";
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

export function SofaView({ W, interactive, st, set }: ViewProps<SofaState>): ReactElement {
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

  const areaH = SOFA_AREA.hammersley;
  const areaG = SOFA_AREA.gerver;
  const barW = Math.min(W - 150, 300);

  return (
    <div style={{ display: "grid", gap: 8 }}>
      <svg width={W} height={H} role="img" aria-label={tr("ㄱ자 복도와 소파", "L-shaped hallway and sofa")} style={{ display: "block", background: "#fff", borderRadius: 10, border: "1px solid #E3E6EB" }}>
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
        <text x={10} y={H - 10} fontSize={12} fill={theme.color.asymptote} fontFamily={MONO}>
          {`t = ${((t * 180) / Math.PI).toFixed(0)}°`}
        </text>
      </svg>

      <Row>
        <Seg<SofaKind>
          value={st.kind}
          label={tr("소파", "Sofa")}
          options={[
            { v: "hammersley", label: "Hammersley 1968" },
            { v: "gerver", label: "Gerver 1992" },
          ]}
          onChange={(k) => set({ kind: k }, true, tr("소파 바꾸기", "Change sofa"))}
        />
        <Seg<"hall" | "sofa">
          value={st.frame}
          label={tr("보는 기준", "Frame")}
          options={[
            { v: "hall", label: tr("복도 기준", "Hallway view") },
            { v: "sofa", label: tr("소파 기준", "Sofa view") },
          ]}
          onChange={(f) => set({ frame: f }, true, tr("보는 기준", "Frame"))}
        />
        <button type="button" style={play ? onBtn : btn} onClick={() => setPlay(!play)} disabled={!interactive}>
          {play ? <Pause size={14} /> : <Play size={14} />} {play ? tr("멈추기", "Pause") : tr("움직이기", "Move")}
        </button>
      </Row>
      <Slide label="u" name={tr("진행", "Progress")} value={st.u} min={0} max={1} step={0.002} show={`${Math.round(st.u * 100)}%`} onSlide={(v, done) => set({ u: v }, done, tr("소파 진행", "Sofa progress"))} />

      <div style={{ display: "grid", gap: 4 }}>
        {(
          [
            ["hammersley", "Hammersley", areaH, theme.color.accent, "π/2 + 2/π"],
            ["gerver", "Gerver", areaG, ORANGE, tr("곡선 18조각", "18 curve pieces")],
          ] as const
        ).map(([k, name, a, c, how]) => (
          <div key={k} style={{ display: "grid", gridTemplateColumns: `86px ${barW}px auto`, alignItems: "center", gap: 8, fontSize: 12.5 }}>
            <span style={{ fontWeight: st.kind === k ? 650 : 400 }}>{name}</span>
            <span style={{ height: 10, borderRadius: 5, background: "#EEF1F6", overflow: "hidden" }}>
              <span style={{ display: "block", height: "100%", width: `${((a - 2) / 0.25) * 100}%`, background: c, borderRadius: 5 }} />
            </span>
            <span style={{ fontFamily: MONO, whiteSpace: "nowrap" }}>
              {a.toFixed(5)} <span style={{ color: theme.color.asymptote, fontFamily: theme.font.ui, fontSize: 11.5 }}>{how}</span>
            </span>
          </div>
        ))}
        <Row style={{ justifyContent: "flex-start" }}>
          <Stat label={tr("이 그림에서 잰 넓이", "Area measured here")} value={shape.area.toFixed(3)} />
          <span style={{ fontSize: 11.5, color: theme.color.asymptote }}>{tr("(회전각을 200개로 나눠 셌다 — 조금 크게 나온다)", "(200 rotation angles — slightly over)")}</span>
        </Row>
      </div>

      <Card accent={ORANGE}>
        <b>{tr("문제 (Moser 1966): ", "The problem (Moser 1966): ")}</b>
        {tr(
          "폭 1인 ㄱ자 복도의 모퉁이를 돌아 나갈 수 있는 평면 도형 중 넓이가 가장 큰 것은? Hammersley는 반원을 파낸 모양으로 π/2 + 2/π ≈ 2.2074를, Gerver는 곡선 18조각으로 된 2.21953…을 찾았다. 2024년 말 백진언(Jineon Baek)이 119쪽 증명으로 Gerver의 소파가 가장 크다는 것을 보였다 (arXiv:2411.19826, 검증 중인 프리프린트).",
          "What is the largest area of a shape that can be carried around the corner of an L-shaped hallway of width 1? Hammersley\u2019s shape with a half-disc cut out gives π/2 + 2/π ≈ 2.2074; Gerver\u2019s 18-piece shape gives 2.21953…. In late 2024 Jineon Baek posted a 119-page proof that Gerver\u2019s sofa is the largest (arXiv:2411.19826, a preprint under review).",
        )}
      </Card>
    </div>
  );
}

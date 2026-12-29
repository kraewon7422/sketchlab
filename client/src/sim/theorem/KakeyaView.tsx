import { Pause, Play } from "lucide-react";
import { useMemo, useRef, useState, type PointerEvent as RPointerEvent, type ReactElement } from "react";
import { tr } from "../../i18n";
import { theme } from "../../render/theme";
import { perronAlpha, perronTree, unionArea } from "./kakeya";
import { Slider } from "../../render/figureKit";
import { Note } from "../notes";
import { btn, Controls, Num, onBtn, ORANGE, overlayText, Readout, SliderBox, Tex, useLoop } from "./kit";
import type { KakeyaState, ViewProps } from "./state";

/**
 * 카케야 — 2차원 페론 나무로 "모든 방향의 바늘을 담는데 넓이는 0에 가깝게"를 보이고, 3차원 결과(Wang–Zahl 2025)를 설명한다.
 *   삼각형: 높이 1, 밑변 2/√3 (정삼각형) → 밑변에서 꼭짓점으로 가는 선분은 길이가 1 이상, 방향은 60°~120°.
 *   세 묶음(0°·60°·120° 돌림)이면 모든 방향 (선분은 방향을 180° 단위로 본다).
 *   4차원은 Kakeya4View (2026).
 */

const B = 2 / Math.sqrt(3);
const ROT = [0, 60, 120];
const MAXN = 10;

const rotPt = (x: number, y: number, deg: number, cx: number, cy: number): [number, number] => {
  const a = (deg * Math.PI) / 180;
  const dx = x - cx;
  const dy = y - cy;
  return [cx + dx * Math.cos(a) - dy * Math.sin(a), cy + dx * Math.sin(a) + dy * Math.cos(a)];
};

export function KakeyaView({ W, interactive, st, set, tabs }: ViewProps<KakeyaState>): ReactElement {
  const n = Math.max(0, Math.min(MAXN, Math.round(st.n)));
  const tris = useMemo(() => perronTree(n, perronAlpha(n)), [n]);
  const areas = useMemo(() => Array.from({ length: MAXN + 1 }, (_, k) => unionArea(perronTree(k, perronAlpha(k)), 1, 300) * B), []);
  const [play, setPlay] = useState<null | "needle" | "build">(null);
  const dirRef = useRef(st.dir);
  dirRef.current = st.dir;
  const buildT = useRef(0);

  // 바늘 돌리기 / 단계 쌓기 재생
  useLoop(
    play !== null,
    (dt) => {
      if (play === "needle") {
        let d = dirRef.current + dt * 28;
        if (!st.all && d > 120) d = 60;
        if (st.all && d >= 180) d -= 180;
        set({ dir: d }, false, "");
        return true;
      }
      buildT.current += dt;
      if (buildT.current > 0.7) {
        buildT.current = 0;
        if (n >= MAXN) return false;
        set({ n: n + 1 }, false, "");
      }
      return true;
    },
    () => {
      setPlay(null);
      set({}, true, tr("카케야 재생", "Kakeya playback"));
    },
  );

  // ── 그림 좌표: 한 묶음은 x ∈ [0, B]·(밀린 만큼), y ∈ [0, 1]
  const H = Math.round(Math.min(W * 0.62, 420));
  let xmin = Infinity;
  let xmax = -Infinity;
  for (const t of tris) {
    xmin = Math.min(xmin, t.x0 * B, t.ax * B);
    xmax = Math.max(xmax, t.x1 * B, t.ax * B);
  }
  const cx = (xmin + xmax) / 2;
  const cy = 0.45;
  const copies = st.all ? ROT : [0];
  const pts: Array<[number, number]> = [];
  for (const r of copies)
    for (const t of tris)
      for (const [x, y] of [
        [t.x0 * B, 0],
        [t.x1 * B, 0],
        [t.ax * B, 1],
      ] as Array<[number, number]>)
        pts.push(rotPt(x, y, r, cx, cy));
  let bx0 = Infinity;
  let bx1 = -Infinity;
  let by0 = Infinity;
  let by1 = -Infinity;
  for (const [x, y] of pts) {
    bx0 = Math.min(bx0, x);
    bx1 = Math.max(bx1, x);
    by0 = Math.min(by0, y);
    by1 = Math.max(by1, y);
  }
  const pad = 12;
  const sc = Math.min((W - 2 * pad) / Math.max(1e-6, bx1 - bx0), (H - 2 * pad) / Math.max(1e-6, by1 - by0));
  const X = (x: number) => pad + (x - bx0) * sc + (W - 2 * pad - (bx1 - bx0) * sc) / 2;
  const Y = (y: number) => H - pad - (y - by0) * sc - (H - 2 * pad - (by1 - by0) * sc) / 2;

  // 바늘: 방향 d를 맡는 묶음과 조각을 찾는다
  const N = tris.length;
  const dir = st.all ? ((st.dir % 180) + 180) % 180 : Math.max(60, Math.min(120, st.dir));
  const copy = st.all ? ROT.findIndex((r) => {
    const a = (((dir - r) % 180) + 180) % 180;
    return a >= 60 && a <= 120;
  }) : 0;
  const rr = copies[Math.max(0, copy)] ?? 0;
  const local = (((dir - rr) % 180) + 180) % 180;
  const cot = 1 / Math.tan((local * Math.PI) / 180);
  const i = Math.max(0, Math.min(N - 1, Math.floor(N * (0.5 - cot / B))));
  const tri = tris[i]!;
  const apex: [number, number] = [tri.ax * B, 1];
  const foot: [number, number] = [apex[0] - cot, 0];
  const [ax, ay] = rotPt(apex[0], apex[1], rr, cx, cy);
  const [fx, fy] = rotPt(foot[0], foot[1], rr, cx, cy);

  // 끌어서 바늘 방향 바꾸기
  const drag = useRef(false);
  const onPtr = (e: RPointerEvent<SVGSVGElement>, kind: "down" | "move" | "up") => {
    if (!interactive) return;
    if (kind === "down") {
      drag.current = true;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        /* 무시 */
      }
    }
    if (!drag.current) return;
    if (kind === "up") {
      drag.current = false;
      set({}, true, tr("바늘 방향", "Needle direction"));
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const mx = (fx + ax) / 2;
    const my = (fy + ay) / 2;
    let d = (Math.atan2(-(py - Y(my)), px - X(mx)) * 180) / Math.PI;
    d = ((d % 180) + 180) % 180;
    if (!st.all) d = Math.max(60, Math.min(120, d));
    set({ dir: d }, false, "");
  };

  const A = areas[n] ?? 0;
  const A0 = areas[0] ?? B / 2;
  const fill = st.all ? ["rgba(37,99,235,0.13)", "rgba(226,115,63,0.13)", "rgba(5,150,105,0.13)"] : ["rgba(37,99,235,0.16)"];
  const stroke = st.all ? ["rgba(37,99,235,0.55)", "rgba(226,115,63,0.6)", "rgba(5,150,105,0.6)"] : ["rgba(37,99,235,0.6)"];
  const chartW = Math.min(220, W * 0.6);

  return (
    <div>
      <svg
        width={W}
        height={H}
        style={{ display: "block", touchAction: "none", cursor: interactive ? "crosshair" : undefined }}
        onPointerDown={(e) => onPtr(e, "down")}
        onPointerMove={(e) => onPtr(e, "move")}
        onPointerUp={(e) => onPtr(e, "up")}
        onPointerCancel={(e) => onPtr(e, "up")}
        role="img"
        aria-label={tr("페론 나무 — 끌어서 바늘 방향 바꾸기", "Perron tree — drag to turn the needle")}
      >
        {copies.map((r, c) =>
          tris.map((t, k) => {
            const p = [rotPt(t.x0 * B, 0, r, cx, cy), rotPt(t.x1 * B, 0, r, cx, cy), rotPt(t.ax * B, 1, r, cx, cy)];
            const hot = c === Math.max(0, copy) && k === i;
            return <polygon key={`${c}-${k}`} points={p.map(([x, y]) => `${X(x).toFixed(1)},${Y(y).toFixed(1)}`).join(" ")} fill={hot ? "rgba(226,115,63,0.28)" : fill[c]} stroke={hot ? ORANGE : stroke[c]} strokeWidth={hot ? 1.2 : N > 256 ? 0.3 : 0.6} strokeLinejoin="round" />;
          }),
        )}
        <line x1={X(fx)} y1={Y(fy)} x2={X(ax)} y2={Y(ay)} stroke={ORANGE} strokeWidth={3} strokeLinecap="round" />
        <circle cx={X(fx)} cy={Y(fy)} r={3.5} fill={ORANGE} />
        <circle cx={X(ax)} cy={Y(ay)} r={3.5} fill={ORANGE} />
        <text x={4} y={14} style={overlayText}>
          {`2ⁿ = ${N}`}
        </text>
      </svg>

      {tabs}
      <Readout>
        {tr("넓이 ", "Area ")}
        <Num>{A.toFixed(4)}</Num>
        {tr(" · 처음의 ", " · ")}
        <Num color={theme.color.accent}>{`${((A / A0) * 100).toFixed(1)}%`}</Num>
        {tr("", " of the start")}
        {" · θ "}
        <Num>{`${dir.toFixed(0)}°`}</Num>
      </Readout>
      <Note>
        {/* 단계별 넓이 막대 */}
        <svg width={chartW} height={46} role="img" aria-label={tr("단계별 넓이", "Area by step")} style={{ display: "block", margin: "2px auto 0" }}>
          {areas.map((a, k) => {
            const bw = chartW / areas.length;
            const h = (a / A0) * 34;
            return <rect key={k} x={k * bw + 1} y={36 - h} width={bw - 2} height={h} rx={1.5} fill={k === n ? theme.color.accent : "#C9D6F5"} />;
          })}
          <text x={0} y={45} fontSize={10} fill={theme.color.asymptote}>
            n = 0
          </text>
          <text x={chartW} y={45} fontSize={10} textAnchor="end" fill={theme.color.asymptote}>
            {MAXN}
          </text>
        </svg>
      </Note>

      <Controls>
        <button type="button" style={play === "needle" ? onBtn : btn} onClick={() => {
            if (play) set({}, true, tr("카케야 재생", "Kakeya playback"));
            setPlay(play === "needle" ? null : "needle");
          }}>
          {play === "needle" ? <Pause size={14} /> : <Play size={14} />} {tr("바늘 돌리기", "Turn needle")}
        </button>
        <button
          type="button"
          style={play === "build" ? onBtn : btn}
          onClick={() => {
            if (play === "build") {
              set({}, true, tr("카케야 재생", "Kakeya playback"));
              return setPlay(null);
            }
            buildT.current = 0;
            set({ n: 0 }, false, "");
            setPlay("build");
          }}
        >
          {play === "build" ? <Pause size={14} /> : <Play size={14} />} {tr("나무 키우기", "Grow tree")}
        </button>
        <button type="button" aria-pressed={st.all} style={st.all ? onBtn : btn} onClick={() => set({ all: !st.all, dir: st.all ? 90 : st.dir }, true, tr("모든 방향", "All directions"))}>
          {tr("모든 방향", "All directions")}
        </button>
      </Controls>
      <SliderBox interactive={interactive} width={W}>
        <Slider label="n" name={tr("페론 나무 단계", "Perron tree step")} value={n} min={0} max={MAXN} step={1} show={`${n}`} onSlide={(v, done) => set({ n: v }, done, tr("카케야 단계", "Kakeya step"))} />
        <Slider label="θ" name={tr("바늘 방향", "Needle direction")} value={dir} min={st.all ? 0 : 60} max={st.all ? 179 : 120} step={1} show={`${dir.toFixed(0)}°`} onSlide={(v, done) => set({ dir: v }, done, tr("바늘 방향", "Needle direction"))} />
      </SliderBox>

      <Note>{tr("바늘을 모든 방향으로 담는 집합도 넓이는 0에 가깝게 줄일 수 있다 — 그래도 차원은 2.", "A set holding a needle in every direction can have almost zero area — yet its dimension is still 2.")}</Note>
      <Note>
        <Tex tex={"K\\subset\\mathbb{R}^3\\ \\text{Kakeya} \\Rightarrow \\dim K = 3"} />
        <br />
        {tr("3차원은 Hong Wang · Joshua Zahl이 2025년에 증명 (arXiv:2502.17655).", "3D proved by Hong Wang and Joshua Zahl in 2025 (arXiv:2502.17655).")}
      </Note>
    </div>
  );
}

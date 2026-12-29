import { Pause, Play } from "lucide-react";
import { useMemo, useRef, useState, type PointerEvent as RPointerEvent, type ReactElement } from "react";
import { tr } from "../../i18n";
import { Slider } from "../../render/figureKit";
import { theme } from "../../render/theme";
import { Note } from "../notes";
import { btn, Controls, Num, onBtn, overlayText, Readout, SliderBox, Tex, useLoop } from "./kit";
import type { Kakeya4State, ViewProps } from "./state";

/**
 * 카케야 추측 4차원 — 명제의 그림 (증명이 아니다).
 *   명제: ℝ⁴에서 모든 방향의 길이 1 선분을 담는 집합은 하우스도르프 차원이 4.
 *   2026년 OpenAI 모델이 낸 논문들 가운데 이 증명이 있었다 (Quanta Magazine, 2026.12 보도). 3차원은 Wang–Zahl 2025 (KakeyaView).
 * 그림: 4차원의 방향(3-구 위의 점) 수백 개마다 길이 1 바늘을 원점에 꽂고, xw 평면으로 돌리며 4D → 3D(원근) → 2D로 비춘다.
 *   슬라이더 w = 방향의 4번째 성분 크기 |w| (바늘은 ±방향이 같아서). w 성분이 그 값 근처인 바늘만 파랗게 — 방향 3-구를 w = 상수로 자른 조각(2-구).
 */

const NDIR = 360;
const BAND = 0.07;

type V4 = [number, number, number, number];

/** 3-구 위에 고르게 흩은 방향 — 씨앗 고정 난수(정규분포 → 정규화) */
function directions(n: number): V4[] {
  let s = 0x9e3779b9;
  const rnd = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
  const out: V4[] = [];
  while (out.length < n) {
    const v: V4 = [gauss(), gauss(), gauss(), gauss()];
    const L = Math.hypot(...v);
    if (L < 1e-6) continue;
    // 선분은 d와 −d가 같은 방향 — x ≥ 0 쪽으로 맞춘다 (그래서 슬라이더는 |w|)
    const sg = v[0] < 0 ? -1 : 1;
    out.push([(sg * v[0]) / L, (sg * v[1]) / L, (sg * v[2]) / L, (sg * v[3]) / L]);
  }
  return out;
}

export function Kakeya4View({ W, interactive, st, set, tabs }: ViewProps<Kakeya4State>): ReactElement {
  const dirs = useMemo(() => directions(NDIR), []);
  const [play, setPlay] = useState(false);
  const spinRef = useRef(st.spin);
  spinRef.current = st.spin;
  const w = Math.max(0, Math.min(1, st.w));

  useLoop(
    play,
    (dt) => {
      set({ spin: (spinRef.current + dt * 24) % 360 }, false, "");
      return true;
    },
    () => set({}, true, tr("4차원 돌리기", "4D rotation")),
  );

  const H = Math.round(Math.min(W * 0.78, 420));
  // 바늘 반쪽(0.5)이 원근(× 약 0.53)을 거쳐 그림 반 폭의 ~85%에 닿게
  const R = Math.min(W, H) * 1.6;
  const cx = W / 2;
  const cy = H / 2;

  // 4D 회전 (xw 평면 = spin, yz·xz는 고정 기울기) → 원근 4D→3D → 정사영 3D→2D
  const segs = useMemo(() => {
    const a = (st.spin * Math.PI) / 180;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const b = 0.42; // yz 기울기
    const cb = Math.cos(b);
    const sb = Math.sin(b);
    const c = 0.55; // xz 돌림
    const cc = Math.cos(c);
    const sc = Math.sin(c);
    const proj = (p: V4): [number, number, number] => {
      let [x, y, z, ww] = p;
      [x, ww] = [ca * x - sa * ww, sa * x + ca * ww];
      const f = 1 / (1.9 - 0.55 * ww); // 4번째 축 원근
      x *= f;
      y *= f;
      z *= f;
      [x, z] = [cc * x + sc * z, -sc * x + cc * z];
      [y, z] = [cb * y - sb * z, sb * y + cb * z];
      return [cx + x * R, cy - y * R, z];
    };
    return dirs.map((d) => {
      const half: V4 = [d[0] / 2, d[1] / 2, d[2] / 2, d[3] / 2];
      const p = proj(half);
      const q = proj([-half[0], -half[1], -half[2], -half[3]]);
      return { p, q, hot: Math.abs(Math.abs(d[3]) - w) < BAND, depth: (p[2] + q[2]) / 2 };
    });
  }, [dirs, st.spin, w, cx, cy, R]);
  const hot = segs.filter((s) => s.hot).sort((a, b) => a.depth - b.depth);
  const cold = segs.filter((s) => !s.hot);

  // 옆으로 끌어서 돌리기
  const drag = useRef<{ x: number; spin: number } | null>(null);
  const onPtr = (e: RPointerEvent<SVGSVGElement>, kind: "down" | "move" | "up") => {
    if (!interactive) return;
    if (kind === "down") {
      drag.current = { x: e.clientX, spin: st.spin };
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        /* 무시 */
      }
      return;
    }
    if (!drag.current) return;
    if (kind === "up") {
      drag.current = null;
      set({}, true, tr("4차원 돌리기", "4D rotation"));
      return;
    }
    set({ spin: (((drag.current.spin + (e.clientX - drag.current.x) * 0.6) % 360) + 360) % 360 }, false, "");
  };

  return (
    <div>
      <svg
        width={W}
        height={H}
        role="img"
        aria-label={tr("4차원의 모든 방향 바늘 — 옆으로 끌어 돌리기", "Needles in every 4D direction — drag sideways to rotate")}
        style={{ display: "block", touchAction: "none", cursor: interactive ? "grab" : undefined }}
        onPointerDown={(e) => onPtr(e, "down")}
        onPointerMove={(e) => onPtr(e, "move")}
        onPointerUp={(e) => onPtr(e, "up")}
        onPointerCancel={(e) => onPtr(e, "up")}
      >
        <g stroke="#B9C0CB" strokeOpacity={0.55} strokeWidth={0.8} strokeLinecap="round">
          {cold.map((s, i) => (
            <line key={i} x1={s.p[0].toFixed(1)} y1={s.p[1].toFixed(1)} x2={s.q[0].toFixed(1)} y2={s.q[1].toFixed(1)} />
          ))}
        </g>
        <g strokeLinecap="round">
          {hot.map((s, i) => (
            <line key={i} x1={s.p[0].toFixed(1)} y1={s.p[1].toFixed(1)} x2={s.q[0].toFixed(1)} y2={s.q[1].toFixed(1)} stroke={theme.color.accent} strokeWidth={1.8} strokeOpacity={0.55 + 0.4 * Math.max(0, Math.min(1, (s.depth + 1) / 2))} />
          ))}
        </g>
        <circle cx={cx} cy={cy} r={2.5} fill={theme.color.ink} />
        <text x={4} y={14} style={overlayText}>
          ℝ⁴
        </text>
      </svg>

      {tabs}
      <Readout>
        <span style={{ color: theme.color.asymptote }}>{tr("명제 그림 · ", "Picture of the statement · ")}</span>
        {"|w| ≈ "}
        <Num>{w.toFixed(2)}</Num>
        {tr(" · 바늘 ", " · needles ")}
        <Num color={theme.color.accent}>{hot.length}</Num>
        <span style={{ color: theme.color.asymptote }}>{` / ${NDIR}`}</span>
      </Readout>
      <Controls>
        <button type="button" style={play ? onBtn : btn} onClick={() => {
            // 멈출 때 지금 각도를 저장 (Undo 한 단계)
            if (play) set({}, true, tr("4차원 돌리기", "4D rotation"));
            setPlay(!play);
          }} disabled={!interactive}>
          {play ? <Pause size={14} /> : <Play size={14} />} {play ? tr("멈추기", "Pause") : tr("4차원 돌리기", "Rotate in 4D")}
        </button>
      </Controls>
      <SliderBox interactive={interactive} width={W}>
        <Slider label="w" name={tr("4번째 축 w", "4th axis w")} value={w} min={0} max={1} step={0.01} show={w.toFixed(2)} onSlide={(v, done) => set({ w: v }, done, tr("4번째 축", "4th axis"))} />
      </SliderBox>

      <Note>
        <Tex tex={"K\\subset\\mathbb{R}^4\\ \\text{Kakeya} \\Rightarrow \\dim_H K = 4"} />
        <br />
        {tr("4차원 모든 방향의 길이 1 바늘 (회색). w = 방향의 4번째 성분 — 그 값의 바늘만 파랗게 (3차원 조각).", "Unit needles in every 4D direction (grey). w = the direction's 4th component — needles with that value turn blue (a 3D slice).")}
      </Note>
      <Note>{tr("증명은 2026년 OpenAI 모델이 낸 논문들 중 하나 (Quanta 보도). 이 그림은 명제일 뿐 증명이 아니다.", "The proof was among 2026 papers produced by an OpenAI model (reported by Quanta). This is a picture of the statement, not the proof.")}</Note>
    </div>
  );
}

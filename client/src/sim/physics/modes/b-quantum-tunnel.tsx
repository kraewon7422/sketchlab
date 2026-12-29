import { Pause, Play, RotateCcw } from "lucide-react";
import { useEffect, useMemo, useReducer, useRef, useState, type ReactElement } from "react";
import { tr } from "../../../i18n";
import { Note, useNotes } from "../../notes";
import { Slider } from "../../../render/figureKit";
import { ACCENT, bar, fitCanvas, fix, GRID, INK, mathText, MUTED, ORANGE, readout, sliders, uiText, useLoop } from "../engines/b-kit";
import { barrierT, EU_EV, packetT, TU_S, Tunnel, wellStates } from "../engines/b-quantum";
import { chip, controls, Stage, useStage, type SubProps } from "./b-quantum-kit";
import { BoxView, DrawView, OscView, StepView } from "./b-quantum-schrod";
import { selectPill } from "../ui";

/**
 * 터널링 — 전자 파속이 사각 장벽에 부딪힌다 (시간 의존 슈뢰딩거 방정식, 분할 단계 FFT).
 *   E < V₀여도 일부가 장벽을 뚫고 지나간다. 측정한 투과율을 해석해 T(E)와 비교.
 * 속박 상태 — 유한 사각 우물의 에너지 준위와 고유 함수 (수치 대각화).
 * 상자 · 조화 진동자 · 계단 · 직접 그리기 — b-quantum-schrod.tsx (크랭크–니콜슨).
 */

export type TunnelView = "scatter" | "bound" | "box" | "sho" | "step" | "draw";
export interface TunnelP {
  view: TunnelView;
  /** 전자 에너지 (eV) */
  E: number;
  /** 장벽 높이 (eV) */
  V0: number;
  /** 장벽 폭 (Å) */
  a: number;
  /** 우물 깊이 (eV) · 폭 (Å) */
  wV0: number;
  wa: number;
  /** 상자: 폭 (Å) · 겹친 상태 (n = 1~5 비트) · 파속으로 시작 */
  boxL: number;
  boxMask: number;
  boxPacket: boolean;
  /** 조화 진동자: ħω (eV) · 처음 위치 (ℓ 단위) · 압축 상태 */
  hw: number;
  x0: number;
  squeeze: boolean;
  /** 계단: E · V₀ (eV) */
  sE: number;
  sV0: number;
  /** 그리기: 전자 에너지 (eV) · 퍼텐셜 칸 (eV, 48개) */
  dE: number;
  dV: number[] | null;
}
export const TUNNEL0: TunnelP = { view: "scatter", E: 3, V0: 4, a: 3, wV0: 12, wa: 8, boxL: 10, boxMask: 3, boxPacket: false, hw: 0.5, x0: 2.5, squeeze: false, sE: 4, sV0: 3, dE: 3, dV: null };

const LEVEL_COLORS = [ACCENT, ORANGE, "#059669", "#7C3AED", "#DB2777", "#0891B2", "#CA8A04", "#4B5563"];

export default function Tunnelling(props: SubProps<TunnelP>): ReactElement {
  const chips = <ViewChips {...props} />;
  switch (props.p.view) {
    case "bound":
      return <Bound {...props} />;
    case "box":
      return <BoxView {...props} viewChips={chips} />;
    case "sho":
      return <OscView {...props} viewChips={chips} />;
    case "step":
      return <StepView {...props} viewChips={chips} />;
    case "draw":
      return <DrawView {...props} viewChips={chips} />;
    default:
      return <Scatter {...props} />;
  }
}

/** 보기 고르기 — 알약이 여섯이라 작은 선택 상자로 */
function ViewChips({ p, set, interactive }: SubProps<TunnelP>) {
  const names: Record<TunnelView, string> = {
    scatter: tr("장벽 투과", "Barrier"),
    bound: tr("유한 우물", "Finite well"),
    box: tr("상자 속 입자", "Particle in a box"),
    sho: tr("조화 진동자", "Harmonic oscillator"),
    step: tr("계단 퍼텐셜", "Potential step"),
    draw: tr("직접 그리기", "Draw your own"),
  };
  return (
    <select aria-label={tr("퍼텐셜", "Potential")} value={p.view} disabled={!interactive} onChange={(e) => set({ view: e.target.value as TunnelView }, true, names[e.target.value as TunnelView])} style={selectPill}>
      {(Object.keys(names) as TunnelView[]).map((v) => (
        <option key={v} value={v}>
          {names[v]}
        </option>
      ))}
    </select>
  );
}

function Scatter({ p, set, interactive }: SubProps<TunnelP>): ReactElement {
  const notes = useNotes();
  const s = useStage();
  const [playing, setPlaying] = useState(false);
  const [, tick] = useReducer((x: number) => x + 1, 0);
  const sim = useRef<Tunnel | null>(null);
  sim.current ??= new Tunnel({ E: p.E, V0: p.V0, a: p.a });
  const peak0 = 1 / (Math.sqrt(2 * Math.PI) * Tunnel.SIGMA);

  const reset = () => {
    sim.current?.reset({ E: p.E, V0: p.V0, a: p.a });
    setPlaying(false);
    tick();
  };
  // 값이 바뀌면 처음부터
  useEffect(() => {
    sim.current?.reset({ E: p.E, V0: p.V0, a: p.a });
    setPlaying(false);
  }, [p.E, p.V0, p.a]);

  const draw = () => {
    const { w, h } = s;
    const ctx = fitCanvas(s.cv.current, w, h);
    const t = sim.current;
    if (!ctx || !t) return;
    ctx.clearRect(0, 0, w, h);
    const L = 14;
    const R = w - 14;
    const pw = R - L;
    const span = Math.max(300, Math.min(Tunnel.L, 300 + (w - 640) * 0.3));
    const xc = 190;
    const xa = xc - span / 2;
    const X = (x: number) => L + ((x - xa) / span) * pw;
    const base = h - 24;
    const top = Math.min(76, h * 0.22); // 위쪽 띠는 읽기 칸 자리
    const ph = base - top;
    const Emax = Math.max(p.E, p.V0) * 1.4 + 0.5;
    const Y = (e: number) => base - (e / Emax) * ph;
    // 축 (nm, 장벽 가운데 = 0)
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(L, base + 0.5);
    ctx.lineTo(R, base + 0.5);
    ctx.stroke();
    for (let nm = -20; nm <= 20; nm += 5) {
      const x = X(Tunnel.CENTER + nm * 10);
      if (x < L + 8 || x > R - 8) continue;
      ctx.beginPath();
      ctx.moveTo(x, base);
      ctx.lineTo(x, base + 4);
      ctx.stroke();
      uiText(ctx, nm === 0 ? "0" : `${fix(nm, 0)}`, x, base + 12, 9.5, MUTED, "center");
    }
    uiText(ctx, "x (nm)", R, base + 12, 9.5, MUTED, "right");
    // 장벽
    const bx0 = X(t.left);
    const bx1 = X(t.right);
    ctx.fillStyle = "rgba(107,114,128,0.16)";
    ctx.fillRect(bx0, Y(p.V0), bx1 - bx0, base - Y(p.V0));
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(L, base);
    ctx.lineTo(bx0, base);
    ctx.lineTo(bx0, Y(p.V0));
    ctx.lineTo(bx1, Y(p.V0));
    ctx.lineTo(bx1, base);
    ctx.lineTo(R, base);
    ctx.stroke();
    mathText(ctx, `V₀ = ${fix(p.V0, 1)} eV`, bx1 + 6, Y(p.V0) - 2, 12, INK);
    // 에너지 선
    const ye = Y(p.E);
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = MUTED;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(L, ye);
    ctx.lineTo(R, ye);
    ctx.stroke();
    ctx.setLineDash([]);
    mathText(ctx, "E", L + 2, ye - 9, 13, MUTED);
    // |ψ|² (채움) · Re ψ (선) — 기준선 = E
    const A2 = Math.min(ph * 0.42, ye - top + 30) / peak0;
    const A1 = (ph * 0.12) / Math.sqrt(peak0);
    const N = Tunnel.N;
    const ix = (px: number) => Math.min(N - 1, Math.max(0, Math.round((xa + (px / pw) * span) / t.dx)));
    ctx.beginPath();
    ctx.moveTo(L, ye);
    for (let px = 0; px <= pw; px++) {
      const i = ix(px);
      ctx.lineTo(L + px, ye - (t.re[i]! ** 2 + t.im[i]! ** 2) * A2);
    }
    ctx.lineTo(R, ye);
    ctx.closePath();
    ctx.fillStyle = "rgba(37,99,235,0.22)";
    ctx.fill();
    ctx.strokeStyle = ACCENT;
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.beginPath();
    for (let px = 0; px <= pw; px++) {
      const y = ye - t.re[ix(px)]! * A1;
      if (px) ctx.lineTo(L + px, y);
      else ctx.moveTo(L + px, y);
    }
    ctx.strokeStyle = "rgba(226,115,63,0.75)";
    ctx.lineWidth = 1;
    ctx.stroke();
    // 범례
    const lx = R - 8;
    ctx.fillStyle = "rgba(37,99,235,0.35)";
    ctx.fillRect(lx - 120, 12, 12, 8);
    uiText(ctx, "|ψ|²", lx - 104, 16, 11, INK);
    ctx.strokeStyle = ORANGE;
    ctx.beginPath();
    ctx.moveTo(lx - 64, 16);
    ctx.lineTo(lx - 52, 16);
    ctx.stroke();
    uiText(ctx, "Re ψ", lx - 48, 16, 11, INK);
  };

  useEffect(draw);
  let frame = 0;
  useLoop(playing, (dt) => {
    const t = sim.current;
    if (!t) return;
    // 파속이 초당 약 45 Å 나아가도록
    const n = Math.max(1, Math.min(60, Math.round((45 * dt) / (t.k0 * t.dt))));
    t.step(n);
    draw();
    if (++frame % 6 === 0) tick();
    if (t.done) {
      setPlaying(false);
      tick();
    }
  });

  const t = sim.current;
  const Tm = t.probRight();
  const Rm = t.probLeft();
  const Ta = barrierT(p.E, p.V0, p.a);
  const Tp = useMemo(() => packetT(p.E, p.V0, p.a, Tunnel.SIGMA), [p.E, p.V0, p.a]);
  const narrow = s.w > 0 && s.w < 520;
  return (
    <>
      <Stage s={s}>
        <div style={readout}>
          <div>
            T<sub>{tr("측정", "sim")}</sub> = {fix(Tm, 3)} · R = {fix(Rm, 3)}
          </div>
          <div>
            T<sub>{tr("해석", "exact")}</sub>(E) = {fix(Ta, 3)}
            <span style={{ color: MUTED }}> · {tr("파속 평균", "packet avg")} {fix(Tp, 3)}</span>
          </div>
          <div style={{ color: MUTED, fontSize: 11.5 }}>
            t = {fix((t.t * TU_S) / 1e-15, 1)} fs{notes && <> · {p.E < p.V0 ? tr("E < V₀ : 고전적으로는 못 지나감", "E < V₀: classically forbidden") : tr("E > V₀ : 그래도 일부는 반사", "E > V₀: some still reflects")}</>}
          </div>
        </div>
      </Stage>
      <div style={controls}>
        <div style={bar}>
          <button type="button" style={chip(playing)} disabled={!interactive || t.done} onClick={() => setPlaying((v) => !v)}>
            {playing ? <Pause size={14} /> : <Play size={14} />} {playing ? tr("멈춤", "Pause") : tr("재생", "Play")}
          </button>
          <button type="button" style={chip(false)} disabled={!interactive} onClick={reset} aria-label={tr("처음으로", "Reset")}>
            <RotateCcw size={14} />
          </button>
          <ViewChips p={p} set={set} interactive={interactive} />
        </div>
        <Note style={{ margin: 0 }}>{tr("전자 · 처음 파속 폭 1.5 nm", "Electron · initial packet width 1.5 nm")}</Note>
        {interactive && (
          <div style={sliders(narrow ? 2 : 3)}>
            <Slider label="E" name={tr("전자 에너지", "Electron energy")} value={p.E} min={0.5} max={10} step={0.1} show={`${fix(p.E, 1)} eV`} onSlide={(v, d) => set({ E: v }, d, tr("전자 에너지", "Electron energy"))} />
            <Slider label="V₀" name={tr("장벽 높이", "Barrier height")} value={p.V0} min={0} max={10} step={0.1} show={`${fix(p.V0, 1)} eV`} onSlide={(v, d) => set({ V0: v }, d, tr("장벽 높이", "Barrier height"))} />
            <Slider label="a" name={tr("장벽 폭", "Barrier width")} value={p.a} min={1} max={10} step={0.1} show={`${fix(p.a / 10, 2)} nm`} onSlide={(v, d) => set({ a: v }, d, tr("장벽 폭", "Barrier width"))} />
          </div>
        )}
      </div>
    </>
  );
}

function Bound({ p, set, interactive }: SubProps<TunnelP>): ReactElement {
  const notes = useNotes();
  const s = useStage();
  const well = useMemo(() => wellStates(p.wV0, p.wa), [p.wV0, p.wa]);
  const st = well.states;
  const einf = (Math.PI / p.wa) ** 2 / 2 * EU_EV; // 무한 우물 바닥 위 E₁

  const draw = () => {
    const { w, h } = s;
    const ctx = fitCanvas(s.cv.current, w, h);
    if (!ctx) return;
    ctx.clearRect(0, 0, w, h);
    const L = 16;
    const R = w - (w > 520 ? 110 : 70);
    const X0 = well.x[0]!;
    const X1 = well.x[well.x.length - 1]!;
    const X = (x: number) => L + ((x - X0) / (X1 - X0)) * (R - L);
    const top = Math.min(72, h * 0.2);
    const bot = h - 30;
    const Emin = -p.wV0 * 1.12;
    const Emax = p.wV0 * 0.1;
    const Y = (e: number) => bot - ((e - Emin) / (Emax - Emin)) * (bot - top);
    // 고전적으로 못 가는 곳 (우물 밖) 옅게
    ctx.fillStyle = "#F7F8FA";
    ctx.fillRect(L, top, X(-p.wa / 2) - L, bot - top);
    ctx.fillRect(X(p.wa / 2), top, R - X(p.wa / 2), bot - top);
    // 퍼텐셜
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(L, Y(0));
    ctx.lineTo(X(-p.wa / 2), Y(0));
    ctx.lineTo(X(-p.wa / 2), Y(-p.wV0));
    ctx.lineTo(X(p.wa / 2), Y(-p.wV0));
    ctx.lineTo(X(p.wa / 2), Y(0));
    ctx.lineTo(R, Y(0));
    ctx.stroke();
    mathText(ctx, "0 eV", R + 4, Y(0), 11, MUTED, "left", false);
    mathText(ctx, `−${fix(p.wV0, 1)} eV`, X(0), Y(-p.wV0) + 10, 11, MUTED, "center", false);
    // 폭 표시
    ctx.strokeStyle = MUTED;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(X(-p.wa / 2), bot + 6);
    ctx.lineTo(X(p.wa / 2), bot + 6);
    ctx.stroke();
    mathText(ctx, `a = ${fix(p.wa / 10, 2)} nm`, (X(-p.wa / 2) + X(p.wa / 2)) / 2, bot + 14, 11, MUTED, "center");
    // 준위 + 고유 함수
    let gap = Infinity;
    for (let i = 1; i < st.length; i++) gap = Math.min(gap, st[i]!.E - st[i - 1]!.E);
    if (!Number.isFinite(gap)) gap = p.wV0 * 0.6;
    const amp = Math.min(0.42 * gap, p.wV0 * 0.3) / (Emax - Emin) * (bot - top);
    st.forEach((b, n) => {
      const c = LEVEL_COLORS[n % LEVEL_COLORS.length]!;
      const ye = Y(b.E);
      ctx.strokeStyle = GRID;
      ctx.setLineDash([4, 3]);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(L, ye);
      ctx.lineTo(R, ye);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = c;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      const xs = well.x;
      for (let i = 0; i < xs.length; i++) {
        const y = ye - b.psi[i]! * amp;
        if (i) ctx.lineTo(X(xs[i]!), y);
        else ctx.moveTo(X(xs[i]!), y);
      }
      ctx.stroke();
      mathText(ctx, `n=${n + 1}  ${fix(b.E, 2)} eV`, R + 4, ye, 11, c, "left", false);
    });
  };
  useEffect(draw);

  const narrow = s.w > 0 && s.w < 520;
  const e1 = st[0];
  return (
    <>
      <Stage s={s}>
        <div style={readout}>
          <div>
            {tr("속박 상태", "Bound states")} {st.length}
            {tr("개", "")}
          </div>
          {e1 && (
            <div>
              {tr("바닥 위 E₁", "E₁ above floor")} = {fix(e1.E + p.wV0, 3)} eV
            </div>
          )}
          <div style={{ color: MUTED, fontSize: 11.5, display: notes ? undefined : "none" }}>
            {tr("무한 우물이면", "Infinite well:")} π²ħ²/2ma² = {fix(einf, 3)} eV
          </div>
        </div>
      </Stage>
      <div style={controls}>
        <div style={bar}>
          <ViewChips p={p} set={set} interactive={interactive} />
        </div>
        <Note style={{ margin: 0 }}>{tr("우물 밖으로 스민 꼬리 = 터널링의 이유", "The tails outside the well are why tunnelling happens")}</Note>
        {interactive && (
          <div style={sliders(narrow ? 1 : 2)}>
            <Slider label="V₀" name={tr("우물 깊이", "Well depth")} value={p.wV0} min={1} max={30} step={0.5} show={`${fix(p.wV0, 1)} eV`} onSlide={(v, d) => set({ wV0: v }, d, tr("우물 깊이", "Well depth"))} />
            <Slider label="a" name={tr("우물 폭", "Well width")} value={p.wa} min={2} max={20} step={0.5} show={`${fix(p.wa / 10, 2)} nm`} onSlide={(v, d) => set({ wa: v }, d, tr("우물 폭", "Well width"))} />
          </div>
        )}
      </div>
    </>
  );
}

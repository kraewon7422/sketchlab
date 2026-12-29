import { Pause, Play } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent, type ReactElement } from "react";
import { btn, onBtn, Slider } from "../../../render/figureKit";
import { tr } from "../../../i18n";
import { Note } from "../../notes";
import { coilLinkage } from "../engines/b-em";
import { ACCENT, bar, fitCanvas, INK, local, mathText, MUTED, NEG, ORANGE, plotFrame, POS, readout, fix, sliders, stage, uiText, useLoop, useSize } from "../engines/b-kit";
import { Btn, Line, type SubProps } from "./b-em-ui";

/**
 * 전자기 유도 — 막대자석을 코일 속으로 넣었다 빼면 검류계 바늘이 흔들린다.
 *   ε = −N dΦ/dt (자석은 점 쌍극자, 고리 자속 Φ = μ0 m a² / 2(a²+z²)^{3/2}).
 *   유도 전류의 방향(코일 끝의 N/S)으로 렌츠 법칙을 보여 주고, 아래에 ε·Φ 그래프를 그린다. 1 px = 1 mm.
 */

export interface FState {
  N: number;
  /** 자석 세기 배율 */
  m: number;
  /** true: N극이 왼쪽 */
  flip: boolean;
  /** 자동 왕복 빠르기 (Hz) */
  f: number;
  /** 자석 가운데 위치 (코일 가운데 기준 px) */
  x: number;
}
export const F_DEFAULT: FState = { N: 200, m: 1, flip: false, f: 0.4, x: -190 };

const MM = 1e-3;
const A_PX = 44; // 코일 반지름
const L_PX = 120; // 코일 길이
const MAG_L = 100;
const MAG_H = 26;
const M0 = 1.5; // 자기 모멘트 A·m² (네오디뮴 막대 정도)
const HIST = 420;

/** 전압 → 알맞은 단위 */
const volts = (v: number) => (Math.abs(v) >= 1 ? `${fix(v, 2)} V` : Math.abs(v) >= 1e-3 ? `${fix(v * 1e3, 2)} mV` : `${fix(v * 1e6, 1)} μV`);

export default function Faraday({ interactive, st, set }: SubProps<FState>): ReactElement {
  const box = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const { w, h } = useSize(box);
  const [auto, setAuto] = useState(false);
  const [active, setActive] = useState(false);
  const live = useRef(st);
  live.current = st;
  const S = useRef({ x: st.x, target: st.x, v: 0, t: 0, th: 0, om: 0, phase: 0, eps: 0, lam: 0, hist: new Float32Array(2 * HIST), hn: 0, hh: 0, o: new Float64Array(2), flow: 0, quiet: 0, grab: 0 });
  const dragging = useRef(false);
  const [read, setRead] = useState({ eps: 0, lam: 0 });

  const layout = useCallback(() => {
    const graphH = Math.max(90, Math.min(150, h * 0.32));
    const axisY = Math.max(70, (h - graphH) * 0.5);
    const coilX = w / 2 - Math.min(60, w * 0.08);
    return { graphH, axisY, coilX, gx: w - 70, gy: axisY + 8 };
  }, [w, h]);

  /** 자석이 다닐 수 있는 범위 (코일 가운데 기준) — 검류계를 가리지 않게 */
  const range = useCallback((): [number, number] => {
    const { coilX, gx } = layout();
    const R = Math.min(46, (h - layout().graphH) * 0.3);
    return [-coilX + MAG_L / 2 + 6, gx - R - 14 - MAG_L / 2 - coilX];
  }, [layout, h]);

  /** 기전력 기준 크기 (검류계 눈금 끝) — v = 1 m/s 로 가장 가파른 곳을 지날 때 */
  const eRef = useMemo(() => {
    const o = new Float64Array(2);
    let mx = 0;
    for (let x = -0.3; x <= 0.3; x += 0.004) {
      coilLinkage(M0 * st.m, A_PX * MM, x, 0, L_PX * MM, st.N, o);
      mx = Math.max(mx, Math.abs(o[1]!));
    }
    return mx * 1 || 1;
  }, [st.m, st.N]);
  const scale = useCallback(() => eRef, [eRef]);

  const draw = useCallback(() => {
    const ctx = fitCanvas(cv.current, w, h);
    if (!ctx) return;
    const s = S.current;
    const st0 = live.current;
    const { graphH, axisY, coilX, gx, gy } = layout();
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, w, h);
    const eScale = scale();
    const flow = Math.max(-1, Math.min(1, s.eps / (eScale || 1)));

    // 축
    ctx.strokeStyle = "#E5E7EB";
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(10, axisY);
    ctx.lineTo(w - 10, axisY);
    ctx.stroke();
    ctx.setLineDash([]);

    const turns = Math.max(6, Math.min(16, Math.round(st0.N / 25)));
    const tx = (i: number) => coilX - L_PX / 2 + (L_PX * (i + 0.5)) / turns;
    const EX = 9;
    // 코일 뒤쪽 반
    ctx.strokeStyle = "#D9B08C";
    ctx.lineWidth = 1.6;
    for (let i = 0; i < turns; i++) {
      ctx.beginPath();
      ctx.ellipse(tx(i), axisY, EX, A_PX, 0, Math.PI / 2, (3 * Math.PI) / 2);
      ctx.stroke();
    }

    // 자석
    const mx = coilX + s.x;
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.14)";
    ctx.shadowBlur = 6;
    ctx.shadowOffsetY = 2;
    const nRight = !st0.flip;
    ctx.fillStyle = nRight ? NEG : POS;
    ctx.beginPath();
    ctx.roundRect(mx - MAG_L / 2, axisY - MAG_H / 2, MAG_L / 2, MAG_H, [5, 0, 0, 5]);
    ctx.fill();
    ctx.fillStyle = nRight ? POS : NEG;
    ctx.beginPath();
    ctx.roundRect(mx, axisY - MAG_H / 2, MAG_L / 2, MAG_H, [0, 5, 5, 0]);
    ctx.fill();
    ctx.restore();
    ctx.font = `600 14px Pretendard Variable, Pretendard, system-ui, sans-serif`;
    ctx.fillStyle = "#fff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(nRight ? "S" : "N", mx - MAG_L * 0.3, axisY + 1);
    ctx.fillText(nRight ? "N" : "S", mx + MAG_L * 0.3, axisY + 1);

    // 코일 앞쪽 반 (구리색) + 흐르는 전류 점
    ctx.strokeStyle = "#B8733A";
    ctx.lineWidth = 2.4;
    for (let i = 0; i < turns; i++) {
      ctx.beginPath();
      ctx.ellipse(tx(i), axisY, EX, A_PX, 0, -Math.PI / 2, Math.PI / 2);
      ctx.stroke();
    }
    if (Math.abs(flow) > 0.02) {
      // ε > 0 → 오른쪽 끝이 N: 오른쪽에서 볼 때 반시계 → 앞쪽 반에서는 아래로 흐름
      ctx.fillStyle = ORANGE;
      for (let i = 0; i < turns; i++)
        for (let k = 0; k < 3; k++) {
          const u = (((k / 3 + s.flow) % 1) + 1) % 1;
          const t = -Math.PI / 2 + Math.PI * u;
          ctx.beginPath();
          ctx.arc(tx(i) + EX * Math.cos(t), axisY + A_PX * Math.sin(t), 2.2, 0, 2 * Math.PI);
          ctx.fill();
        }
      // 코일 끝 극
      const mag = Math.min(1, Math.abs(flow) * 1.5);
      ctx.globalAlpha = 0.35 + 0.65 * mag;
      const rightN = flow > 0;
      const lab = (t: string, x: number, col: string) => {
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(x, axisY - A_PX - 16, 10, 0, 2 * Math.PI);
        ctx.fill();
        uiText(ctx, t, x, axisY - A_PX - 15.5, 12, "#fff", "center");
      };
      lab(rightN ? "N" : "S", coilX + L_PX / 2 + 4, rightN ? POS : NEG);
      lab(rightN ? "S" : "N", coilX - L_PX / 2 - 4, rightN ? NEG : POS);
      ctx.globalAlpha = 1;
    }

    // 도선 → 검류계
    const R = Math.min(46, (h - graphH) * 0.3);
    ctx.strokeStyle = "#B8733A";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(tx(0), axisY + A_PX);
    ctx.lineTo(tx(0), axisY + A_PX + 16);
    ctx.lineTo(gx - 12, axisY + A_PX + 16);
    ctx.lineTo(gx - 12, gy + 6);
    ctx.moveTo(tx(turns - 1), axisY + A_PX);
    ctx.lineTo(tx(turns - 1), axisY + A_PX + 8);
    ctx.lineTo(gx + 12, axisY + A_PX + 8);
    ctx.lineTo(gx + 12, gy + 6);
    ctx.stroke();

    // 검류계
    ctx.fillStyle = "#fff";
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(gx - R - 8, gy - R - 6, 2 * R + 16, R + 22, 10);
    ctx.fill();
    ctx.stroke();
    ctx.lineWidth = 1;
    for (let k = -5; k <= 5; k++) {
      const a = -Math.PI / 2 + (k / 5) * 0.9;
      const r1 = R - (k % 5 === 0 ? 9 : 5);
      ctx.beginPath();
      ctx.moveTo(gx + R * Math.cos(a) * 0.95, gy + R * Math.sin(a) * 0.95);
      ctx.lineTo(gx + r1 * Math.cos(a) * 0.95, gy + r1 * Math.sin(a) * 0.95);
      ctx.stroke();
    }
    uiText(ctx, "0", gx, gy - R + 10, 10, MUTED, "center");
    uiText(ctx, "−", gx - R * 0.78, gy - R * 0.42, 12, MUTED, "center");
    uiText(ctx, "+", gx + R * 0.78, gy - R * 0.42, 12, MUTED, "center");
    mathText(ctx, "G", gx, gy - R * 0.3, 15, INK, "center", false);
    const na = -Math.PI / 2 + s.th;
    ctx.strokeStyle = POS;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(gx, gy);
    ctx.lineTo(gx + (R - 6) * Math.cos(na), gy + (R - 6) * Math.sin(na));
    ctx.stroke();
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(gx, gy, 3.5, 0, 2 * Math.PI);
    ctx.fill();

    // 그래프: ε(주황), Λ(파랑, 최댓값으로 나눔)
    const p = plotFrame(ctx, 8, h - graphH - 6, w - 16, graphH, "t", "");
    const mid = p.y + p.h / 2;
    ctx.strokeStyle = "#E5E7EB";
    ctx.beginPath();
    ctx.moveTo(p.x, mid);
    ctx.lineTo(p.x + p.w, mid);
    ctx.stroke();
    const o = s.o;
    coilLinkage(M0 * st0.m, A_PX * MM, 0, 0, L_PX * MM, st0.N, o);
    const lamMax = Math.abs(o[0]!) || 1;
    const n = Math.min(s.hn, HIST);
    const series = (k: number, col: string, sc: number) => {
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let i = 0; i < n; i++) {
        const j = (s.hh - n + i + HIST) % HIST;
        const x = p.x + (p.w * (HIST - n + i)) / HIST;
        const y = mid - (p.h / 2 - 4) * Math.max(-1.2, Math.min(1.2, s.hist[2 * j + k]! / sc));
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    };
    series(1, ACCENT, lamMax);
    series(0, ORANGE, eScale || 1);
    mathText(ctx, "ε", p.x + 8, p.y + 8, 14, ORANGE);
    mathText(ctx, "NΦ", p.x + 24, p.y + 8, 13, ACCENT);
     
  }, [w, h, layout, scale]);

  useEffect(() => {
    if (!dragging.current && !auto) {
      // 좁은 화면에서도 자석이 그림 안에 있게
      const [lo, hi] = range();
      const x = w > 0 ? Math.max(lo, Math.min(hi, st.x)) : st.x;
      S.current.x = x;
      S.current.target = x;
    }
    draw();
  }, [st, draw, auto, range, w]);

  useLoop(active || auto, (dt) => {
    const s = S.current;
    const st0 = live.current;
    const xPrev = s.x;
    if (auto) {
      s.phase += 2 * Math.PI * st0.f * dt;
      const [lo, hi] = range();
      s.x = (lo + hi) / 2 - ((hi - lo) / 2) * Math.cos(s.phase);
    } else s.x += (s.target - s.x) * Math.min(1, dt * 25);
    const vRaw = ((s.x - xPrev) * MM) / Math.max(dt, 1e-3);
    s.v += (vRaw - s.v) * 0.5;
    coilLinkage(M0 * st0.m * (st0.flip ? -1 : 1), A_PX * MM, s.x * MM, 0, L_PX * MM, st0.N, s.o);
    s.lam = s.o[0]!;
    s.eps = -s.o[1]! * s.v;
    // 검류계 바늘: 감쇠 진동자
    const target = Math.max(-1.1, Math.min(1.1, s.eps / (scale() || 1))) * 0.9;
    const acc = -60 * (s.th - target) - 9 * s.om;
    s.om += acc * dt;
    s.th += s.om * dt;
    s.flow += (s.eps / (scale() || 1)) * dt * 1.6;
    s.hist[2 * s.hh] = s.eps;
    s.hist[2 * s.hh + 1] = s.lam;
    s.hh = (s.hh + 1) % HIST;
    s.hn++;
    draw();
    setRead({ eps: s.eps, lam: s.lam });
    // 조용해지면 멈춘다
    if (!auto && !dragging.current && Math.abs(s.th) < 1e-3 && Math.abs(s.om) < 1e-3 && Math.abs(s.target - s.x) < 0.2) {
      if (++s.quiet > 90) setActive(false);
    } else s.quiet = 0;
  });

  const down = (e: RPointerEvent<HTMLCanvasElement>) => {
    if (!interactive || auto) return;
    const p = local(e);
    const { axisY, coilX } = layout();
    const mx = coilX + S.current.x;
    if (Math.abs(p.x - mx) > MAG_L / 2 + 8 || Math.abs(p.y - axisY) > MAG_H / 2 + 14) return;
    dragging.current = true;
    S.current.target = S.current.x;
    S.current.grab = p.x - mx;
    setActive(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: RPointerEvent<HTMLCanvasElement>) => {
    if (!dragging.current) return;
    const p = local(e);
    const { coilX } = layout();
    const grab = S.current.grab;
    const [lo, hi] = range();
    S.current.target = Math.max(lo, Math.min(hi, p.x - grab - coilX));
  };
  const up = () => {
    if (!dragging.current) return;
    dragging.current = false;
    set({ x: Math.round(S.current.target) }, tr("자석 옮기기", "Move magnet"));
  };

  return (
    <>
      <div ref={box} style={stage}>
        <canvas
          ref={cv}
          aria-label={tr("전자기 유도 — 자석을 좌우로 끌어 코일에 넣어 보세요", "Induction — drag the magnet in and out of the coil")}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          style={{ position: "absolute", inset: 0, width: "100%", height: "100%", touchAction: "none", pointerEvents: interactive ? "auto" : "none", cursor: interactive && !auto ? "grab" : undefined }}
        />
        <div style={readout}>
          <Line>ε = −N dΦ/dt = {volts(read.eps)}</Line>
          <Line dim>
            NΦ = {Math.abs(read.lam) >= 1e-3 ? `${fix(read.lam * 1e3, 2)} mWb` : `${fix(read.lam * 1e6, 1)} μWb`} · N = {st.N}
          </Line>
        </div>
      </div>
      <div style={bar}>
        <button
          type="button"
          style={auto ? onBtn : btn}
          disabled={!interactive}
          onClick={() => {
            if (auto) set({ x: Math.round(S.current.x) }, tr("자동 왕복 멈춤", "Stop auto motion"));
            else {
              const [lo, hi] = range();
              S.current.phase = Math.acos(Math.max(-1, Math.min(1, ((lo + hi) / 2 - S.current.x) / ((hi - lo) / 2))));
            }
            setAuto(!auto);
            setActive(true);
          }}
        >
          {auto ? <Pause size={14} /> : <Play size={14} />} {auto ? tr("멈추기", "Pause") : tr("자동 왕복", "Auto in & out")}
        </button>
        <Btn onClick={() => set({ flip: !st.flip }, tr("자석 뒤집기", "Flip magnet"))}>{tr("N↔S 뒤집기", "Flip N↔S")}</Btn>
      </div>
      <Note style={{ margin: 0 }}>{tr("자석을 끌어 코일에 넣고 빼기 · 유도 전류는 자속 변화를 막는다", "Drag the magnet through the coil · the induced current opposes the change")}</Note>
      <div style={sliders(3)}>
        <Slider label="N" name={tr("감은 수", "Turns")} value={st.N} min={10} max={500} step={10} show={`${st.N}`} onSlide={(v, done) => set({ N: v }, done ? tr("감은 수", "Turns") : undefined)} />
        <Slider label="m" name={tr("자석 세기", "Magnet strength")} value={st.m} min={0.2} max={3} step={0.1} show={`×${st.m.toFixed(1)}`} onSlide={(v, done) => set({ m: v }, done ? tr("자석 세기", "Magnet strength") : undefined)} />
        <Slider label="f" name={tr("왕복 빠르기", "In-and-out rate")} value={st.f} min={0.1} max={1.5} step={0.05} show={`${st.f.toFixed(2)} Hz`} onSlide={(v, done) => set({ f: v }, done ? tr("왕복 빠르기", "In-and-out rate") : undefined)} />
      </div>
    </>
  );
}

import { Pause, Play, RotateCcw } from "lucide-react";
import { useEffect, useReducer, useRef, useState, type PointerEvent as RPointerEvent, type ReactElement } from "react";
import { tr } from "../../../i18n";
import { Note, useNotes } from "../../notes";
import { Slider } from "../../../render/figureKit";
import { bar, fitCanvas, fix, INK, local, MUTED, ORANGE, readout, sliders, uiText, useLoop } from "../engines/b-kit";
import { dopplerSource, machAngle } from "../engines/waves";
import { chip, controls, Stage, useStage, type SubProps } from "./b-quantum-kit";

/**
 * 도플러 효과 — 움직이는 음원이 한 주기마다 원형 파면을 낸다. 파면은 낸 자리에서 소리 속력으로 퍼진다.
 *   앞쪽은 파면이 촘촘(높은 음), 뒤쪽은 성김(낮은 음). 음원이 소리보다 빠르면 파면이 겹쳐 마하 원뿔(충격파).
 *   관측자(마이크)는 끌어서 옮긴다 — 실제로 파면이 지나가는 간격을 재어 공식 값과 비교한다.
 */

export interface DopP {
  /** 음원 속력 / 소리 속력 */
  M: number;
  /** 음원 진동수 (Hz) */
  f0: number;
  /** 관측자 위치 (비율) */
  ox: number;
  oy: number;
}
export const DOP0: DopP = { M: 0.5, f0: 440, ox: 0.82, oy: 0.5 };

const V_SOUND = 340;
/** 화면 속 소리 속력 (px/s) · 정지 파면 간격 (px) */
const C_VIS = 110;
const LAM_VIS = 34;

interface Front {
  x: number;
  y: number;
  t: number;
}

export default function Doppler({ p, set, interactive }: SubProps<DopP>): ReactElement {
  const notes = useNotes();
  const s = useStage();
  const [playing, setPlaying] = useState(true);
  const [, tick] = useReducer((x: number) => x + 1, 0);
  const st = useRef({ t: 0, sx: 0, fronts: [] as Front[], nextEmit: 0, hits: [] as number[], passed: new Set<number>(), lastCos: 1, started: false });
  const [obs, setObs] = useState<{ x: number; y: number } | null>(null);
  const ob = obs ?? { x: p.ox, y: p.oy };
  const obRef = useRef(ob);
  obRef.current = ob;
  const pr = useRef(p);
  pr.current = p;

  const restart = () => {
    const S = st.current;
    S.t = 0;
    S.sx = pr.current.M > 0.01 ? 0.08 : 0.5;
    S.fronts = [];
    S.nextEmit = 0;
    S.hits = [];
    S.passed = new Set();
    S.started = true;
  };
  if (!st.current.started) restart();
  useEffect(restart, [p.M]);

  const T_VIS = LAM_VIS / C_VIS; // 화면 속 한 주기 (s)
  const step = (dt: number) => {
    const S = st.current;
    const { w, h } = s;
    if (w <= 0) return;
    S.t += dt;
    S.sx += (pr.current.M * C_VIS * dt) / w;
    if (S.sx > 1.08) {
      // 다시 왼쪽에서 (이미 퍼진 파면은 그대로 둔다)
      S.sx = -0.05;
      S.hits = [];
    }
    while (S.t >= S.nextEmit) {
      // 낸 시각에 맞춘 자리 (프레임이 길어도 간격이 고르게)
      const back = S.t - S.nextEmit;
      S.fronts.push({ x: (S.sx - (pr.current.M * C_VIS * back) / w) * w, y: h / 2, t: S.nextEmit });
      S.nextEmit += T_VIS;
    }
    const diag = Math.hypot(w, h) + 40;
    S.fronts = S.fronts.filter((f) => C_VIS * (S.t - f.t) < diag);
    // 관측자에 닿은 파면 시각 기록
    const o = obRef.current;
    const oxp = o.x * w;
    const oyp = o.y * h;
    for (const f of S.fronts) {
      if (S.passed.has(f.t)) continue;
      const r = C_VIS * (S.t - f.t);
      const d = Math.hypot(oxp - f.x, oyp - f.y);
      if (r >= d) {
        S.passed.add(f.t);
        // 닿은 순간의 정확한 시각 = 낸 시각 + 거리/속력
        S.hits.push(f.t + d / C_VIS);
        S.hits.sort((a, b) => a - b);
        if (S.hits.length > 5) S.hits.shift();
        // 이 파면을 낸 순간 음원 → 관측자 방향과 진행 방향 사이 cos
        S.lastCos = d > 0 ? (oxp - f.x) / d : 1;
      }
    }
    if (S.passed.size > 400) S.passed = new Set([...S.passed].filter((t) => S.fronts.some((f) => f.t === t)));
  };

  const draw = () => {
    const { w, h } = s;
    const ctx = fitCanvas(s.cv.current, w, h);
    if (!ctx) return;
    ctx.clearRect(0, 0, w, h);
    const S = st.current;
    // 파면
    ctx.lineWidth = 1.3;
    for (const f of S.fronts) {
      const r = C_VIS * (S.t - f.t);
      const a = Math.max(0.08, 0.75 - r / (Math.hypot(w, h) * 1.1));
      ctx.strokeStyle = `rgba(37,99,235,${a})`;
      ctx.beginPath();
      ctx.arc(f.x, f.y, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    // 마하 원뿔
    const ma = machAngle(p.M, 1);
    const sx = S.sx * w;
    const sy = h / 2;
    if (Number.isFinite(ma)) {
      const L = Math.hypot(w, h);
      ctx.strokeStyle = "rgba(226,115,63,0.8)";
      ctx.lineWidth = 1.6;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(sx - L * Math.cos(ma), sy - L * Math.sin(ma));
      ctx.lineTo(sx, sy);
      ctx.lineTo(sx - L * Math.cos(ma), sy + L * Math.sin(ma));
      ctx.stroke();
      ctx.setLineDash([]);
    }
    // 음원
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(sx, sy, 7, 0, Math.PI * 2);
    ctx.fill();
    if (p.M > 0.01) {
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(sx + 10, sy);
      ctx.lineTo(sx + 10 + 18 * Math.min(1.5, p.M), sy);
      ctx.stroke();
    }
    // 관측자 (마이크)
    const o = obRef.current;
    const ox = o.x * w;
    const oy = o.y * h;
    ctx.fillStyle = ORANGE;
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(ox - 6, oy - 10, 12, 16, 5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = INK;
    ctx.fillRect(ox - 1, oy + 6, 2, 8);
    uiText(ctx, tr("관측자", "listener"), ox, oy + 24, 10.5, ORANGE, "center");
  };

  useEffect(draw);
  let frame = 0;
  useLoop(playing && s.w > 0, (dt) => {
    step(dt);
    draw();
    if (++frame % 12 === 0) tick();
  });

  // 관측자 끌기
  const dragging = useRef(false);
  const onDown = (e: RPointerEvent<HTMLCanvasElement>) => {
    if (!interactive) return;
    const q = local(e);
    if (Math.hypot(q.x - ob.x * s.w, q.y - ob.y * s.h) > 26) return;
    dragging.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onMove = (e: RPointerEvent<HTMLCanvasElement>) => {
    if (!dragging.current) {
      const q = local(e);
      e.currentTarget.style.cursor = Math.hypot(q.x - ob.x * s.w, q.y - ob.y * s.h) < 26 ? "grab" : "default";
      return;
    }
    const q = local(e);
    setObs({ x: Math.max(0.02, Math.min(0.98, q.x / s.w)), y: Math.max(0.04, Math.min(0.96, q.y / s.h)) });
    st.current.hits = [];
    if (!playing) draw();
  };
  const onUp = () => {
    if (!dragging.current) return;
    dragging.current = false;
    if (obs) set({ ox: obs.x, oy: obs.y }, true, tr("관측자 옮기기", "Move listener"));
    setObs(null);
  };

  const S = st.current;
  // 잰 진동수: 최근 파면 도착 간격
  const hs = S.hits;
  const measured = hs.length >= 3 ? ((hs.length - 1) / (hs[hs.length - 1]! - hs[0]!)) * T_VIS * p.f0 : NaN;
  const theory = dopplerSource(p.f0, p.M * V_SOUND, V_SOUND, S.lastCos);
  const sup = p.M > 1;
  return (
    <>
      <Stage s={s} interactive={interactive} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp}>
        <div style={readout}>
          <div>
            f′ = f / (1 − (v<sub>s</sub>/v) cos θ)
          </div>
          <div>
            {tr("앞", "ahead")} {sup ? "—" : `${fix(p.f0 / (1 - p.M), 0)} Hz`} · {tr("뒤", "behind")} {fix(p.f0 / (1 + p.M), 0)} Hz
          </div>
          <div style={{ color: ORANGE }}>
            {tr("관측자", "listener")}: {Number.isFinite(measured) ? `${fix(measured, 0)} Hz` : "…"}
            {!sup && Number.isFinite(measured) && <span style={{ color: MUTED }}> ({tr("공식", "formula")} {fix(theory, 0)} Hz)</span>}
          </div>
          {sup && <div style={{ color: ORANGE }}>sin α = v/v<sub>s</sub> → α = {fix((machAngle(p.M, 1) * 180) / Math.PI, 1)}°</div>}
        </div>
      </Stage>
      <div style={controls}>
        <div style={bar}>
          <button type="button" style={chip(playing)} disabled={!interactive} onClick={() => setPlaying((x) => !x)} aria-label={playing ? tr("멈춤", "Pause") : tr("재생", "Play")}>
            {playing ? <Pause size={14} /> : <Play size={14} />}
          </button>
          <button type="button" style={chip(false)} disabled={!interactive} onClick={() => (restart(), draw(), tick())} aria-label={tr("처음으로", "Reset")}>
            <RotateCcw size={14} />
          </button>
          {[0, 0.5, 0.9, 1, 1.5].map((m) => (
            <button key={m} type="button" style={chip(Math.abs(p.M - m) < 1e-6)} disabled={!interactive} onClick={() => set({ M: m }, true, tr("음원 속력", "Source speed"))}>
              {m === 0 ? tr("정지", "At rest") : m === 1 ? tr("음속", "Mach 1") : `${m} v`}
            </button>
          ))}
        </div>
        <Note style={{ margin: 0 }}>{sup ? tr("소리보다 빠르면 파면이 한 원뿔에 겹쳐 충격파(소닉 붐)가 생겨요", "Faster than sound: wavefronts pile onto a cone — a shock wave (sonic boom)") : tr("앞쪽은 파면이 촘촘 → 높은 소리, 뒤쪽은 성김 → 낮은 소리 · 관측자를 끌어 보세요", "Ahead the fronts bunch up → higher pitch; behind they spread → lower · drag the listener")}</Note>
        {interactive && (
          <div style={sliders(2)}>
            <Slider label="M" name={tr("음원 속력 (음속의 몇 배)", "Source speed (in units of sound speed)")} value={p.M} min={0} max={1.6} step={0.05} show={`${fix(p.M, 2)} v`} onSlide={(v, d) => set({ M: v }, d, tr("음원 속력", "Source speed"))} />
            <Slider label="f" name={tr("음원 진동수", "Source frequency")} value={p.f0} min={100} max={1000} step={10} show={`${p.f0} Hz`} onSlide={(v, d) => set({ f0: v }, d, tr("음원 진동수", "Source frequency"))} />
          </div>
        )}
        {notes && <div style={{ fontSize: 11.5, color: MUTED, textAlign: "center" }}>{tr(`소리 속력 v = ${V_SOUND} m/s · v_s = ${fix(p.M * V_SOUND, 0)} m/s`, `Sound speed v = ${V_SOUND} m/s · v_s = ${fix(p.M * V_SOUND, 0)} m/s`)}</div>}
      </div>
    </>
  );
}

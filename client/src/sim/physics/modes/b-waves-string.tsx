import { Pause, Play } from "lucide-react";
import { useEffect, useRef, useState, type ReactElement } from "react";
import { tr } from "../../../i18n";
import { Note, useNotes } from "../../notes";
import { Slider } from "../../../render/figureKit";
import { ACCENT, bar, fitCanvas, fix, INK, mathText, MUTED, ORANGE, readout, sliders, uiText, useLoop } from "../engines/b-kit";
import { antinodes, harmonic, harmonicLambda, modeShape, nodes, stringSpeed, type Ends } from "../engines/waves";
import { chip, controls, Stage, useStage, type SubProps } from "./b-quantum-kit";

/**
 * 정상파 — 양 끝 고정 줄 · 열린 관 · 한쪽 닫힌 관.
 *   y = A·모양(x)·cos ωt. [진행파 둘]을 켜면 같은 크기로 반대로 가는 두 파동이 더해져 정상파가 되는 것을 보인다.
 *   관 속은 공기 알갱이가 좌우로 떨린다 (종파) — 곡선은 그 변위의 크기.
 */

export interface StringP {
  ends: Ends;
  n: number;
  /** 줄: 장력 N · 선밀도 g/m · 길이 m */
  T: number;
  mu: number;
  L: number;
  /** 관: 길이 m (음속 343 m/s) */
  pipeL: number;
  /** n과 n+1을 겹치기 */
  two: boolean;
  /** 두 진행파 보이기 */
  travel: boolean;
}
export const STRING0: StringP = { ends: "string", n: 3, T: 80, mu: 5, L: 0.65, pipeL: 0.5, two: false, travel: false };
const V_SOUND = 343;

export default function StandingWave({ p, set, interactive }: SubProps<StringP>): ReactElement {
  const notes = useNotes();
  const s = useStage();
  const [playing, setPlaying] = useState(true);
  const t = useRef(0);
  const pipe = p.ends !== "string";
  const n = Math.max(1, Math.min(8, Math.round(p.n)));
  const v = pipe ? V_SOUND : stringSpeed(p.T, p.mu / 1000);
  const L = pipe ? p.pipeL : p.L;
  const f = harmonic(n, v, L, p.ends);
  const f2 = harmonic(n + 1, v, L, p.ends);
  const lam = harmonicLambda(n, L, p.ends);

  const draw = () => {
    const { w, h } = s;
    const ctx = fitCanvas(s.cv.current, w, h);
    if (!ctx) return;
    ctx.clearRect(0, 0, w, h);
    const x0 = 30;
    const x1 = w - 30;
    const cy = h * 0.55;
    const A = Math.min(h * 0.26, 80);
    // 화면 속 진동은 느리게: 기본 진동이 약 0.7 Hz, 위 배음은 그 정수배
    const base = 0.7;
    const ratio = (m: number) => harmonic(m, 1, 1, p.ends) / harmonic(1, 1, 1, p.ends);
    const ph = (m: number) => 2 * Math.PI * base * ratio(m) * t.current;
    const X = (u: number) => x0 + u * (x1 - x0);
    const shape = (u: number) => (p.two ? 0.5 * (modeShape(n, u, 1, p.ends) * Math.cos(ph(n)) + modeShape(n + 1, u, 1, p.ends) * Math.cos(ph(n + 1))) : modeShape(n, u, 1, p.ends) * Math.cos(ph(n)));
    // 관 그림
    if (pipe) {
      ctx.fillStyle = "#F3F6FA";
      ctx.fillRect(x0, cy - A - 14, x1 - x0, 2 * A + 28);
      ctx.strokeStyle = "#9CA3AF";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(x0, cy - A - 14);
      ctx.lineTo(x1, cy - A - 14);
      ctx.moveTo(x0, cy + A + 14);
      ctx.lineTo(x1, cy + A + 14);
      if (p.ends === "closed") {
        ctx.moveTo(x0, cy - A - 14);
        ctx.lineTo(x0, cy + A + 14);
      }
      ctx.stroke();
      // 공기 알갱이: 좌우로 변위
      const cols = Math.max(24, Math.round((x1 - x0) / 9));
      ctx.fillStyle = "rgba(37,99,235,0.55)";
      for (let i = 0; i <= cols; i++) {
        const u = i / cols;
        const dx = shape(u) * Math.min(7, ((x1 - x0) / cols) * 0.9);
        for (let r = -3; r <= 3; r++) {
          ctx.beginPath();
          ctx.arc(X(u) + dx, cy + (r * (A + 6)) / 3.4, 1.8, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else {
      // 줄 양 끝 고정점
      ctx.fillStyle = INK;
      ctx.fillRect(x0 - 8, cy - 22, 8, 44);
      ctx.fillRect(x1, cy - 22, 8, 44);
    }
    // 포락선 (±모양)
    if (!p.two) {
      ctx.strokeStyle = "rgba(107,114,128,0.35)";
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 1;
      for (const sg of [1, -1]) {
        ctx.beginPath();
        for (let i = 0; i <= 200; i++) {
          const u = i / 200;
          const y = cy - sg * A * modeShape(n, u, 1, p.ends);
          if (i) ctx.lineTo(X(u), y);
          else ctx.moveTo(X(u), y);
        }
        ctx.stroke();
      }
      ctx.setLineDash([]);
    }
    // 진행파 둘 (한 모드일 때)
    if (p.travel && !p.two) {
      const k = p.ends === "closed" ? ((2 * n - 1) * Math.PI) / 2 : n * Math.PI;
      const w0 = ph(n);
      const trig = p.ends === "open" ? Math.cos : Math.sin;
      for (const [sg, col] of [
        [-1, "rgba(226,115,63,0.75)"],
        [1, "rgba(5,150,105,0.75)"],
      ] as const) {
        ctx.strokeStyle = col;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        for (let i = 0; i <= 200; i++) {
          const u = i / 200;
          const y = cy - A * 0.5 * trig(k * u + sg * w0);
          if (i) ctx.lineTo(X(u), y);
          else ctx.moveTo(X(u), y);
        }
        ctx.stroke();
      }
    }
    // 정상파
    ctx.strokeStyle = pipe ? ACCENT : INK;
    ctx.lineWidth = pipe ? 2 : 2.6;
    ctx.beginPath();
    for (let i = 0; i <= 240; i++) {
      const u = i / 240;
      const y = cy - A * shape(u);
      if (i) ctx.lineTo(X(u), y);
      else ctx.moveTo(X(u), y);
    }
    ctx.stroke();
    // 마디 N · 배 A
    if (!p.two) {
      const nd = nodes(n, 1, p.ends);
      for (const u of nd) {
        ctx.fillStyle = ORANGE;
        ctx.beginPath();
        ctx.arc(X(u), cy, 4, 0, Math.PI * 2);
        ctx.fill();
        uiText(ctx, tr("마디", "N"), X(u), cy + A + (pipe ? 30 : 18), 10.5, ORANGE, "center");
      }
      for (const u of antinodes(n, 1, p.ends)) uiText(ctx, tr("배", "A"), X(u), cy - A - (pipe ? 26 : 14), 10.5, ACCENT, "center");
    }
    // 길이
    mathText(ctx, `L = ${fix(L * 100, 0)} cm`, (x0 + x1) / 2, h - 10, 12, MUTED, "center");
  };
  useEffect(draw);
  useLoop(playing, (dt) => {
    t.current += dt;
    draw();
  });

  const endsName: Record<Ends, string> = {
    string: tr("줄 (양 끝 고정)", "String (both ends fixed)"),
    open: tr("열린 관", "Open pipe"),
    closed: tr("한쪽 닫힌 관", "Closed pipe"),
  };
  return (
    <>
      <Stage s={s}>
        <div style={readout}>
          <div>
            {p.ends === "closed" ? <>fₙ = (2n−1)v/4L</> : <>fₙ = nv/2L</>} · v = {pipe ? `${V_SOUND} m/s` : <>√(T/μ) = {fix(v, 1)} m/s</>}
          </div>
          <div>
            {p.two ? (
              <>
                f{sub(n)} = {fix(f, 0)} Hz · f{sub(n + 1)} = {fix(f2, 0)} Hz
              </>
            ) : (
              <>
                f{sub(p.ends === "closed" ? 2 * n - 1 : n)} = {fix(f, 1)} Hz · λ = {fix(lam * 100, 1)} cm
              </>
            )}
          </div>
          {notes && <div style={{ color: MUTED, fontSize: 11.5 }}>{p.ends === "closed" ? tr("닫힌 끝 = 마디, 열린 끝 = 배 → 홀수 배음만", "Closed end = node, open end = antinode → odd harmonics only") : p.ends === "open" ? tr("열린 끝은 공기가 가장 크게 떨리는 배", "Open ends are antinodes where air moves most") : tr("마디 사이 = λ/2", "Node to node = λ/2")}</div>}
        </div>
      </Stage>
      <div style={controls}>
        <div style={bar}>
          <button type="button" style={chip(playing)} disabled={!interactive} onClick={() => setPlaying((x) => !x)} aria-label={playing ? tr("멈춤", "Pause") : tr("재생", "Play")}>
            {playing ? <Pause size={14} /> : <Play size={14} />}
          </button>
          {(Object.keys(endsName) as Ends[]).map((e) => (
            <button key={e} type="button" style={chip(p.ends === e)} disabled={!interactive} onClick={() => set({ ends: e }, true, endsName[e])}>
              {endsName[e]}
            </button>
          ))}
        </div>
        <div style={bar}>
          {[1, 2, 3, 4, 5, 6].map((m) => (
            <button key={m} type="button" style={chip(n === m)} disabled={!interactive} onClick={() => set({ n: m }, true, tr("배음", "Harmonic"))}>
              n={m}
            </button>
          ))}
          <button type="button" style={chip(p.two)} disabled={!interactive} onClick={() => set({ two: !p.two }, true, tr("두 배음 겹치기", "Mix two harmonics"))}>
            n + (n+1)
          </button>
          <button type="button" style={chip(p.travel)} disabled={!interactive || p.two} onClick={() => set({ travel: !p.travel }, true, tr("진행파 둘", "Two travelling waves"))}>
            {tr("진행파 둘", "Two travelling waves")}
          </button>
        </div>
        <Note style={{ margin: 0 }}>{p.travel ? tr("주황 → , 초록 ← 두 진행파의 합 = 제자리에서 떨리는 정상파", "Orange → and green ← add up to a wave that only shakes in place") : pipe ? tr("관 속 점 = 공기 알갱이 (앞뒤로 떨리는 종파)", "Dots = air parcels (a longitudinal wave, shaking back and forth)") : tr("줄을 세게 당기거나(T↑) 가볍게(μ↓) 하면 음이 높아져요", "Pull harder (T↑) or use a lighter string (μ↓) for a higher note")}</Note>
        {interactive && (
          <div style={sliders(3)}>
            {pipe ? (
              <Slider label="L" name={tr("관 길이", "Pipe length")} value={p.pipeL} min={0.1} max={2} step={0.01} show={`${fix(p.pipeL * 100, 0)} cm`} onSlide={(x, d) => set({ pipeL: x }, d, tr("관 길이", "Pipe length"))} />
            ) : (
              <>
                <Slider label="T" name={tr("장력", "Tension")} value={p.T} min={5} max={300} step={1} show={`${p.T} N`} onSlide={(x, d) => set({ T: x }, d, tr("장력", "Tension"))} />
                <Slider label="μ" name={tr("선밀도", "Linear density")} value={p.mu} min={0.5} max={20} step={0.5} show={`${fix(p.mu, 1)} g/m`} onSlide={(x, d) => set({ mu: x }, d, tr("선밀도", "Linear density"))} />
                <Slider label="L" name={tr("줄 길이", "String length")} value={p.L} min={0.2} max={1.5} step={0.01} show={`${fix(p.L * 100, 0)} cm`} onSlide={(x, d) => set({ L: x }, d, tr("줄 길이", "String length"))} />
              </>
            )}
          </div>
        )}
      </div>
    </>
  );
}

const sub = (k: number) => String(k).replace(/\d/g, (c) => "₀₁₂₃₄₅₆₇₈₉"[Number(c)]!);

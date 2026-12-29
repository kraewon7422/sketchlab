import { useMemo, useRef, useState, type ReactElement } from "react";
import { Slider } from "../../render/figureKit";
import { useLoop } from "../physics/ui";
import { tr } from "../../i18n";
import { Note } from "../notes";
import { Controls, Num, Readout, SliderBox } from "../theorem/kit";
import { HH, runCable, runHH, runSynapse, spikeTimes, SYN, quantaFor } from "./hh";
import { BLUE, GREEN, GREY, GRID, INK, ORANGE, PlayBtn, PURPLE, RED, small, svgXY, Toggle } from "./kit";
import type { ApState, MyelinState, SynapseState, ViewProps } from "./state";

/**
 * 신경 — 활동 전위(호지킨–헉슬리) · 도약 전도(말이집 축삭 케이블) · 화학적 시냅스.
 * 계산은 hh.ts (bio.test.ts: 정점 ≈ +40 mV, 실무율, 불응기, 오징어 축삭 18.8 m/s, 시간적 가중).
 */

/** 전압 → 색 (−80 파랑 … −55 회색 … +40 주황빨강) */
function vColor(v: number): string {
  const u = Math.max(0, Math.min(1, (v + 80) / 120));
  const stops: Array<[number, [number, number, number]]> = [
    [0, [47, 111, 214]],
    [0.2, [150, 170, 200]],
    [0.45, [232, 160, 32]],
    [1, [220, 60, 50]],
  ];
  let i = 0;
  while (i < stops.length - 2 && stops[i + 1]![0] < u) i++;
  const [a, ca] = stops[i]!;
  const [b, cb] = stops[i + 1]!;
  const f = (u - a) / (b - a);
  return `rgb(${ca.map((c, k) => Math.round(c + (cb[k]! - c) * f)).join(",")})`;
}

// ─────────────────────────────────────────── 활동 전위

const T_AP = 40;
const STIM_T = 2;

export function ApView({ W, interactive, st, set }: ViewProps<ApState>): ReactElement {
  const stims = useMemo(() => [{ t: STIM_T, dur: st.dur, amp: st.amp }, ...(st.gap > 0 ? [{ t: STIM_T + st.gap, dur: st.dur, amp: st.amp }] : [])], [st.amp, st.dur, st.gap]);
  const trace = useMemo(() => runHH({ stims, T: T_AP, dt: 0.01, temp: st.temp, na: st.ttx ? 0 : 1, k: st.tea ? 0 : 1 }), [stims, st.temp, st.ttx, st.tea]);
  const spikes = spikeTimes(trace);
  const [play, setPlay] = useState(false);
  const tRef = useRef(st.t);
  tRef.current = st.t;
  useLoop(play, (dt) => {
    const t = tRef.current + dt * 4;
    if (t >= T_AP) {
      setPlay(false);
      set({ t: T_AP }, true, tr("재생", "Play"));
      return;
    }
    set({ t }, false, "");
  });
  const idx = Math.max(0, Math.min(trace.t.length - 1, Math.round(st.t / 0.01)));
  const V = trace.V[idx]!;
  const m = trace.m[idx]!;
  const h = trace.h[idx]!;
  const n = trace.n[idx]!;
  const INa = trace.INa[idx]!;
  const IK = trace.IK[idx]!;

  // ── 막과 통로 그림
  const mh = Math.round(Math.min(150, Math.max(120, W * 0.24)));
  const memY = mh * 0.5;
  const memT = 22;
  const chW = Math.min(58, W * 0.13);
  const naX = W * 0.34;
  const kX = W * 0.66;
  const naOpen = m ** 3; // 활성화 문
  const naInact = 1 - h; // 비활성화 공
  const kOpen = n ** 4;
  const channel = (x: number, open: number, color: string, name: string, plug: number) => {
    const gapW = 4 + open * chW * 0.32;
    return (
      <g>
        <rect x={x - chW / 2} y={memY - memT / 2 - 8} width={chW / 2 - gapW / 2} height={memT + 16} rx={7} fill={color} fillOpacity={0.85} />
        <rect x={x + gapW / 2} y={memY - memT / 2 - 8} width={chW / 2 - gapW / 2} height={memT + 16} rx={7} fill={color} fillOpacity={0.85} />
        {plug > 0.02 && <circle cx={x} cy={memY + memT / 2 + 10 - plug * 6} r={5.5} fill={INK} fillOpacity={0.25 + 0.6 * plug} />}
        {plug > 0.02 && <line x1={x + chW / 2 - 3} y1={memY + memT / 2 + 6} x2={x + 3} y2={memY + memT / 2 + 10 - plug * 6} stroke={INK} strokeOpacity={0.3 + 0.5 * plug} strokeWidth={1} />}
        <text x={x} y={memY - memT / 2 - 14} textAnchor="middle" style={{ ...small, fill: color, fontWeight: 700 }}>
          {name}
        </text>
      </g>
    );
  };
  const arrow = (x: number, I: number, color: string) => {
    // 길이·굵기 모두 전류 크기에 비례 (작으면 안 그린다)
    const mag = Math.min(1, Math.abs(I) / 600);
    if (mag < 0.03) return null;
    const inward = I < 0;
    const half = mh * (0.12 + 0.26 * Math.sqrt(mag));
    const dir = inward ? 1 : -1;
    const y0 = memY - dir * half;
    const y1 = memY + dir * half;
    const w = 1.5 + 5 * Math.sqrt(mag);
    return (
      <g opacity={0.45 + 0.55 * Math.sqrt(mag)}>
        <line x1={x} y1={y0} x2={x} y2={y1 - dir * 8} stroke={color} strokeWidth={w} strokeLinecap="round" />
        <polygon points={`${x},${y1} ${x - w - 4},${y1 - dir * 10} ${x + w + 4},${y1 - dir * 10}`} fill={color} />
      </g>
    );
  };
  const membrane = (
    <svg width={W} height={mh} style={{ display: "block" }} role="img" aria-label={tr("세포막의 이온 통로", "Ion channels in the membrane")}>
      <text x={8} y={14} style={small}>
        {tr("세포 밖", "outside")}
      </text>
      <text x={8} y={mh - 6} style={small}>
        {tr("세포 안", "inside")}
      </text>
      <rect x={0} y={memY - memT / 2} width={W} height={memT} fill="#F4E6C8" />
      {Array.from({ length: Math.floor(W / 9) }, (_, i) => (
        <g key={i}>
          <circle cx={i * 9 + 4} cy={memY - memT / 2 + 3} r={3} fill="#E0B868" />
          <circle cx={i * 9 + 4} cy={memY + memT / 2 - 3} r={3} fill="#E0B868" />
        </g>
      ))}
      {channel(naX, naOpen * (1 - naInact * 0.0), ORANGE, "Na⁺", naInact)}
      {channel(kX, kOpen, BLUE, "K⁺", 0)}
      {arrow(naX - chW * 0.9, INa, ORANGE)}
      {arrow(kX + chW * 0.9, IK, BLUE)}
      <text x={W - 8} y={mh - 6} textAnchor="end" style={{ ...small, fill: vColor(V), fontWeight: 700 }}>
        {V.toFixed(0)} mV
      </text>
    </svg>
  );

  // ── 전압 그래프
  const gh = Math.round(Math.min(230, Math.max(170, W * 0.36)));
  const pad = { l: 40, r: 10, t: 10, b: 30 };
  const vMin = -90;
  const vMax = 60;
  const gx = (t: number) => pad.l + (t / T_AP) * (W - pad.l - pad.r);
  const gy = (v: number) => pad.t + ((vMax - v) / (vMax - vMin)) * (gh - pad.t - pad.b - 14);
  const gy01 = (x: number) => gy(vMin) - x * (gy(vMin) - gy(vMax));
  const stimY = gh - pad.b + 4;
  const step = 5;
  const line = (arr: Float32Array, f: (v: number) => number) => {
    const pts: string[] = [];
    for (let i = 0; i < arr.length; i += step) pts.push(`${gx(trace.t[i]!).toFixed(1)},${f(arr[i]!).toFixed(1)}`);
    return pts.join(" ");
  };
  const stimPts: string[] = [];
  for (let i = 0; i < trace.I.length; i += step) stimPts.push(`${gx(trace.t[i]!).toFixed(1)},${(stimY + 8 - Math.min(1, trace.I[i]! / 40) * 10).toFixed(1)}`);
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef(false);
  const scrub = (e: React.PointerEvent<SVGSVGElement>, done: boolean) => {
    const [x] = svgXY(e, svgRef.current, W, gh);
    const t = Math.max(0, Math.min(T_AP, ((x - pad.l) / (W - pad.l - pad.r)) * T_AP));
    set({ t }, done, tr("시점", "Time"));
  };
  const graph = (
    <svg
      ref={svgRef}
      width={W}
      height={gh}
      style={{ display: "block", touchAction: "pan-y", cursor: interactive ? "ew-resize" : undefined }}
      role="img"
      aria-label={tr("막전위 그래프", "Membrane potential")}
      onPointerDown={(e) => {
        if (!interactive) return;
        setPlay(false);
        drag.current = true;
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          /* 캡처 실패해도 누른 곳으로는 간다 */
        }
        scrub(e, false);
      }}
      onPointerMove={(e) => drag.current && scrub(e, false)}
      onPointerUp={(e) => {
        if (!drag.current) return;
        drag.current = false;
        scrub(e, true);
      }}
    >
      {[40, 0, -40, -80].map((v) => (
        <g key={v}>
          <line x1={pad.l} x2={W - pad.r} y1={gy(v)} y2={gy(v)} stroke={GRID} />
          <text x={pad.l - 5} y={gy(v) + 4} textAnchor="end" style={small}>
            {v}
          </text>
        </g>
      ))}
      <line x1={pad.l} x2={W - pad.r} y1={gy(-55)} y2={gy(-55)} stroke={RED} strokeOpacity={0.5} strokeDasharray="4 4" />
      <text x={W - pad.r - 2} y={gy(-55) - 4} textAnchor="end" style={{ ...small, fill: RED }}>
        {tr("역치 ≈ −55", "threshold ≈ −55")}
      </text>
      <text x={W - pad.r - 2} y={gy(HH.ENa) + 12} textAnchor="end" style={small}>
        E
        <tspan dy={3} fontSize={8.5}>
          Na
        </tspan>
        <tspan dy={-3}> +50</tspan>
      </text>
      <line x1={pad.l} x2={W - pad.r} y1={gy(HH.ENa)} y2={gy(HH.ENa)} stroke={ORANGE} strokeOpacity={0.4} strokeDasharray="2 4" />
      <line x1={pad.l} x2={W - pad.r} y1={gy(HH.EK)} y2={gy(HH.EK)} stroke={BLUE} strokeOpacity={0.4} strokeDasharray="2 4" />
      <text x={W - pad.r - 2} y={gy(HH.EK) + 12} textAnchor="end" style={small}>
        E
        <tspan dy={3} fontSize={8.5}>
          K
        </tspan>
        <tspan dy={-3}> −77</tspan>
      </text>
      {st.gates && (
        <>
          <polyline points={line(trace.m, gy01)} fill="none" stroke={ORANGE} strokeWidth={1.1} strokeOpacity={0.8} />
          <polyline points={line(trace.h, gy01)} fill="none" stroke={PURPLE} strokeWidth={1.1} strokeOpacity={0.8} />
          <polyline points={line(trace.n, gy01)} fill="none" stroke={BLUE} strokeWidth={1.1} strokeOpacity={0.8} />
        </>
      )}
      <polyline points={line(trace.V, gy)} fill="none" stroke={INK} strokeWidth={2} strokeLinejoin="round" />
      <polyline points={stimPts.join(" ")} fill="none" stroke={GREEN} strokeWidth={1.3} />
      <text x={pad.l - 5} y={stimY + 8} textAnchor="end" style={{ ...small, fill: GREEN }}>
        I
      </text>
      {[0, 10, 20, 30, 40].map((t) => (
        <text key={t} x={gx(t)} y={gh - 3} textAnchor={t === 40 ? "end" : "middle"} style={small}>
          {t === 40 ? "40 ms" : t}
        </text>
      ))}
      <line x1={gx(st.t)} x2={gx(st.t)} y1={pad.t} y2={gh - pad.b + 14} stroke={ORANGE} strokeWidth={1.2} />
      <circle cx={gx(st.t)} cy={gy(V)} r={4} fill={vColor(V)} stroke="#fff" strokeWidth={1.5} />
    </svg>
  );
  const peak = Math.max(...trace.V);
  return (
    <div>
      {membrane}
      {graph}
      <Readout>
        {"t "}
        <Num>{st.t.toFixed(1)}</Num>
        {" ms · V "}
        <Num color={vColor(V)}>{V.toFixed(1)}</Num>
        {" mV · "}
        {tr("스파이크 ", "spikes ")}
        <Num>{spikes.length}</Num>
        {spikes.length > 0 && (
          <>
            {tr(" · 정점 ", " · peak ")}
            <Num>{peak.toFixed(0)}</Num>
            {" mV"}
          </>
        )}
        {st.gates && (
          <span style={{ color: GREY }}>
            {" · "}
            <span style={{ color: ORANGE }}>m {m.toFixed(2)}</span> <span style={{ color: PURPLE }}>h {h.toFixed(2)}</span> <span style={{ color: BLUE }}>n {n.toFixed(2)}</span>
          </span>
        )}
      </Readout>
      <SliderBox interactive={interactive} width={W - 24}>
        <Slider label="I" name={tr("자극 세기 (μA/cm²)", "Stimulus (μA/cm²)")} value={st.amp} min={0} max={40} step={0.5} show={`${st.amp}`} onSlide={(v, done) => set({ amp: v }, done, tr("자극 세기", "Stimulus"))} />
        <Slider label="τ" name={tr("자극 길이 (ms)", "Stimulus length (ms)")} value={st.dur} min={0.1} max={5} step={0.1} show={`${st.dur.toFixed(1)}`} onSlide={(v, done) => set({ dur: v }, done, tr("자극 길이", "Stimulus length"))} />
        <Slider label="Δt" name={tr("두 번째 자극까지 (ms, 0 = 없음)", "Gap to 2nd stimulus (ms, 0 = none)")} value={st.gap} min={0} max={30} step={0.5} show={st.gap > 0 ? `${st.gap}` : "—"} onSlide={(v, done) => set({ gap: v }, done, tr("두 번째 자극", "Second stimulus"))} />
        <Slider label="T" name={tr("온도 (°C)", "Temperature (°C)")} value={st.temp} min={6.3} max={30} step={0.1} show={`${st.temp.toFixed(1)}°`} onSlide={(v, done) => set({ temp: v }, done, tr("온도", "Temperature"))} />
      </SliderBox>
      <Controls>
        <PlayBtn
          on={play}
          interactive={interactive}
          onClick={() => {
            if (play) {
              setPlay(false);
              set({}, true, tr("재생", "Play"));
            } else {
              if (st.t >= T_AP - 0.01) set({ t: 0 }, false, "");
              setPlay(true);
            }
          }}
        />
        <Toggle on={st.ttx} interactive={interactive} onClick={() => set({ ttx: !st.ttx }, true, "TTX")}>
          {tr("TTX (Na⁺ 차단)", "TTX (Na⁺ block)")}
        </Toggle>
        <Toggle on={st.tea} interactive={interactive} onClick={() => set({ tea: !st.tea }, true, "TEA")}>
          {tr("TEA (K⁺ 차단)", "TEA (K⁺ block)")}
        </Toggle>
        <Toggle on={st.gates} interactive={interactive} onClick={() => set({ gates: !st.gates }, true, tr("게이트 m·h·n", "Gates m·h·n"))}>
          m·h·n
        </Toggle>
      </Controls>
      <Note>
        {tr(
          "자극으로 막이 역치(약 −55 mV)를 넘으면 전압 의존 Na⁺ 통로(m 문)가 열려 Na⁺가 들어오고(탈분극, 약 +40 mV까지), 곧 비활성화 공(h)이 막는다. 늦게 열린 K⁺ 통로(n)로 K⁺가 나가 재분극되고 잠깐 과분극된다. 역치를 넘으면 자극 세기와 관계없이 같은 크기(실무율). 두 번째 자극을 바로 주면 h가 회복되지 않아 반응이 없다(불응기). 그래프를 끌어 시점을 옮기면 위 통로 그림이 따라간다. 모형은 호지킨–헉슬리(1952) 오징어 축삭.",
          "When a stimulus pushes the membrane past threshold (about −55 mV), voltage-gated Na⁺ channels (m gates) open, Na⁺ rushes in and the membrane depolarises to about +40 mV; the inactivation ball (h) then blocks them. Slower K⁺ channels (n) let K⁺ out, so it repolarises and briefly overshoots below rest. Above threshold the spike is the same size however strong the stimulus (all-or-none). A second stimulus too soon fails because h has not recovered (refractory period). Drag on the graph to move in time; the channels above follow. Model: Hodgkin–Huxley (1952) squid axon.",
        )}
      </Note>
    </div>
  );
}

// ─────────────────────────────────────────── 도약 전도

export function MyelinView({ W, interactive, st, set }: ViewProps<MyelinState>): ReactElement {
  const d = st.d;
  const L = 10;
  const T = Math.min(16, 1.5 + L / (0.85 * Math.sqrt(d)));
  const temp = 18.5;
  const un = useMemo(() => runCable({ d, myelin: false, L, T, temp, rec: 0.02 }), [d, T]);
  const my = useMemo(() => runCable({ d, myelin: true, L, T, temp, rec: 0.02 }), [d, T]);
  const [play, setPlay] = useState(false);
  const tRef = useRef(st.t);
  tRef.current = st.t;
  useLoop(play, (dt) => {
    const t = tRef.current + (dt * T) / 7;
    if (t >= T) {
      setPlay(false);
      set({ t: T }, true, tr("재생", "Play"));
      return;
    }
    set({ t }, false, "");
  });
  const t = Math.min(st.t, T);
  const fi = (run: typeof un) => Math.max(0, Math.min(run.frames.length - 1, Math.round(t / 0.02)));
  const H = 190;
  const pad = 16;
  const X = (mm: number) => pad + (mm / L) * (W - 2 * pad);
  const axon = (run: typeof un, y: number, myelin: boolean, title: string, v: number) => {
    const fr = run.frames[fi(run)]!;
    const segs: ReactElement[] = [];
    const r = 7;
    for (let i = 0; i < run.x.length; i++) {
      const x0 = i === 0 ? 0 : (run.x[i - 1]! + run.x[i]!) / 2;
      const x1 = i === run.x.length - 1 ? L : (run.x[i]! + run.x[i + 1]!) / 2;
      segs.push(<rect key={i} x={X(x0)} y={y - r / 2} width={Math.max(0.6, X(x1) - X(x0) + 0.4)} height={r} fill={vColor(fr[i]!)} />);
    }
    // 말이집 (결절 사이) — 결절은 틈으로 남긴다
    const sheaths: ReactElement[] = [];
    const sparks: ReactElement[] = [];
    if (myelin) {
      let start = -1;
      for (let i = 0; i <= run.x.length; i++) {
        const isNode = i === run.x.length || run.node[i] === 1;
        if (!isNode && start < 0) start = i;
        if (isNode && start >= 0) {
          const a = (run.x[start - 1] ?? 0) + 0.002;
          const b = run.x[i] ?? L;
          const xa = X(a) + 1.5;
          const xb = X(b) - 1.5;
          if (xb - xa > 2) sheaths.push(<rect key={`m${i}`} x={xa} y={y - r / 2 - 6} width={xb - xa} height={r + 12} rx={(r + 12) / 2} fill="#F3E7C4" fillOpacity={0.82} stroke="#D9C38A" strokeWidth={0.8} />);
          start = -1;
        }
        if (i < run.x.length && run.node[i] === 1 && fr[i]! > -10) sparks.push(<circle key={`s${i}`} cx={X(run.x[i]!)} cy={y - r / 2 - 9} r={2.6} fill={ORANGE} />);
      }
    }
    return (
      <g>
        <text x={pad} y={y - 22} style={{ ...small, fill: INK, fontWeight: 600 }}>
          {title}
        </text>
        <text x={W - pad} y={y - 22} textAnchor="end" style={{ ...small, fill: BLUE, fontWeight: 700 }}>
          {v > 0 ? `${v.toFixed(1)} m/s` : "—"}
        </text>
        <rect x={X(0) - 1} y={y - r / 2 - 1} width={X(L) - X(0) + 2} height={r + 2} rx={(r + 2) / 2} fill="none" stroke={GREY} strokeOpacity={0.5} />
        {segs}
        {sheaths}
        {sparks}
      </g>
    );
  };
  return (
    <div>
      <svg width={W} height={H} style={{ display: "block" }} role="img" aria-label={tr("민말이집과 말이집 축삭", "Unmyelinated and myelinated axons")}>
        {axon(un, 58, false, tr("민말이집 축삭", "Unmyelinated axon"), un.v)}
        {axon(my, 138, true, tr("말이집 축삭 (도약 전도)", "Myelinated axon (saltatory)"), my.v)}
        {[0, 2.5, 5, 7.5, 10].map((mm) => (
          <text key={mm} x={X(mm)} y={H - 4} textAnchor={mm === 10 ? "end" : mm === 0 ? "start" : "middle"} style={small}>
            {mm === 10 ? "10 mm" : mm}
          </text>
        ))}
      </svg>
      <Readout>
        {"t "}
        <Num>{t.toFixed(2)}</Num>
        {" ms · "}
        {tr("말이집이 ", "myelin is ")}
        <Num color={BLUE}>{un.v > 0 && my.v > 0 ? (my.v / un.v).toFixed(1) : "—"}</Num>
        {tr("배 빠름", "× faster")}
      </Readout>
      <SliderBox interactive={interactive} width={W - 24}>
        <Slider label="d" name={tr("축삭 지름 (μm)", "Axon diameter (μm)")} value={d} min={1} max={20} step={1} show={`${d} μm`} onSlide={(v, done) => (setPlay(false), set({ d: v, t: 0 }, done, tr("축삭 지름", "Axon diameter")))} />
        <Slider label="t" name={tr("시간 (ms)", "Time (ms)")} value={t} min={0} max={T} step={0.01} show={`${t.toFixed(2)}`} onSlide={(v, done) => (setPlay(false), set({ t: v }, done, tr("시간", "Time")))} />
      </SliderBox>
      <Controls>
        <PlayBtn
          on={play}
          interactive={interactive}
          label={tr("자극", "Stimulate")}
          onClick={() => {
            if (play) {
              setPlay(false);
              set({}, true, tr("재생", "Play"));
            } else {
              if (st.t >= T - 0.01) set({ t: 0 }, false, "");
              setPlay(true);
            }
          }}
        />
      </Controls>
      <Note>
        {tr(
          "왼쪽 끝을 자극하면 활동 전위(주황)가 오른쪽으로 퍼진다. 민말이집 축삭은 막 전체가 차례로 탈분극돼 느리고, 속도는 지름의 제곱근에 비례한다. 말이집(슈반 세포·희소돌기아교세포가 감은 막)은 전류가 새지 않고 막 축전 용량을 크게 줄여, 활동 전위가 랑비에 결절에서만 일어나 결절에서 결절로 건너뛴다(도약 전도) — 같은 굵기에서 열 배 넘게 빠르다. 다발성 경화증은 이 말이집이 손상되는 병이다. 모형은 호지킨–헉슬리 통로 + 케이블, 18.5 °C.",
          "Stimulating the left end sends an action potential (orange) to the right. In an unmyelinated axon every patch of membrane must depolarise in turn, so it is slow, and speed grows with the square root of diameter. Myelin (membrane wrapped by Schwann cells or oligodendrocytes) stops current leaking and slashes membrane capacitance, so spikes happen only at the nodes of Ranvier and jump from node to node (saltatory conduction) — more than ten times faster at the same diameter. Multiple sclerosis damages this myelin. Model: Hodgkin–Huxley channels on a cable, 18.5 °C.",
        )}
      </Note>
    </div>
  );
}

// ─────────────────────────────────────────── 시냅스

const T_SYN = 60;

/** 0~1 의사 난수 (자리 고정) */
const hash = (i: number) => {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

export function SynapseView({ W, interactive, st, set }: ViewProps<SynapseState>): ReactElement {
  const spikes = useMemo(() => Array.from({ length: st.burst }, (_, i) => 5 + i * st.isi), [st.burst, st.isi]);
  const run = useMemo(() => runSynapse({ spikes, inhib: st.inhib, ca: st.ca, receptor: st.block ? 0.15 : 1, clearance: st.slow ? 3 : 1, T: T_SYN }), [spikes, st.inhib, st.ca, st.block, st.slow]);
  const [play, setPlay] = useState(false);
  const tRef = useRef(st.t);
  tRef.current = st.t;
  useLoop(play, (dt) => {
    const t = tRef.current + dt * 6;
    if (t >= T_SYN) {
      setPlay(false);
      set({ t: T_SYN }, true, tr("재생", "Play"));
      return;
    }
    set({ t }, false, "");
  });
  const t = st.t;
  const idx = Math.max(0, Math.min(run.t.length - 1, Math.round(t / 0.05)));
  const V = run.V[idx]!;
  const g = run.g[idx]!;
  const q = quantaFor(st.ca);
  const nt = st.inhib ? "#8B5FBF" : "#2FA37A";

  // ── 시냅스 그림
  const sh = Math.round(Math.min(220, Math.max(180, W * 0.34)));
  const cx = W / 2;
  const bw = Math.min(W * 0.7, 360);
  const preBot = sh * 0.46;
  const postTop = sh * 0.6;
  const els: ReactElement[] = [];
  // 시냅스 앞 말단
  els.push(<path key="pre" d={`M ${cx - bw * 0.18} 0 L ${cx - bw * 0.18} ${preBot - 50} Q ${cx - bw / 2} ${preBot - 40} ${cx - bw / 2} ${preBot - 8} Q ${cx - bw / 2} ${preBot} ${cx - bw / 2 + 12} ${preBot} L ${cx + bw / 2 - 12} ${preBot} Q ${cx + bw / 2} ${preBot} ${cx + bw / 2} ${preBot - 8} Q ${cx + bw / 2} ${preBot - 40} ${cx + bw * 0.18} ${preBot - 50} L ${cx + bw * 0.18} 0 Z`} fill="#FBF3E4" stroke="#D9B26A" strokeWidth={1.6} />);
  // 시냅스 뒤 막
  // 시냅스 뒤 — 가지 돌기 가시: 머리는 넓고 아래로 가는 목
  const pw = bw * 0.5;
  els.push(
    <path
      key="post"
      d={`M ${cx - pw} ${postTop + 12} Q ${cx - pw - 2} ${postTop} ${cx - pw + 14} ${postTop} L ${cx + pw - 14} ${postTop} Q ${cx + pw + 2} ${postTop} ${cx + pw} ${postTop + 12} C ${cx + pw * 0.96} ${sh - 14} ${cx + pw * 0.3} ${sh - 22} ${cx + pw * 0.26} ${sh + 2} L ${cx - pw * 0.26} ${sh + 2} C ${cx - pw * 0.3} ${sh - 22} ${cx - pw * 0.96} ${sh - 14} ${cx - pw} ${postTop + 12} Z`}
      fill={V > SYN.thresh ? "#FCE3D9" : "#EEF2FA"}
      stroke="#9DB0D6"
      strokeWidth={1.6}
    />,
  );
  // 시냅스 후 밀집부 (수용체가 모인 곳)
  els.push(<line key="psd" x1={cx - pw * 0.78} x2={cx + pw * 0.78} y1={postTop + 3} y2={postTop + 3} stroke="#7F93BD" strokeWidth={5} strokeLinecap="round" strokeOpacity={0.35} />);
  if (W >= 520) {
    els.push(
      <text key="preL" x={cx - bw / 2 - 10} y={preBot - 18} textAnchor="end" style={small}>
        {tr("축삭 말단", "axon terminal")}
      </text>,
      <text key="postL" x={cx - pw - 10} y={postTop + 30} textAnchor="end" style={small}>
        {tr("가지 돌기", "dendrite")}
      </text>,
    );
  }
  // 활동 전위가 막 도착했나 (스파이크 뒤 0~3 ms 동안 Ca²⁺ 통로 열림)
  const since = spikes.map((s) => t - s).filter((x) => x >= 0);
  const last = since.length ? Math.min(...since) : Infinity;
  const caOpen = last < 3;
  if (caOpen) els.push(<rect key="ap" x={cx - bw * 0.18} y={0} width={bw * 0.36} height={preBot - 50} fill={ORANGE} fillOpacity={0.18 * (1 - last / 3)} />);
  // Ca²⁺ 통로 (양 옆)
  for (const s of [-1, 1]) {
    const x = cx + s * bw * 0.42;
    els.push(<rect key={`ca${s}`} x={x - 5} y={preBot - 6} width={10} height={12} rx={3} fill={caOpen ? "#E8A020" : "#C9CED6"} />);
    if (caOpen)
      for (let k = 0; k < 4; k++) {
        const u = (last / 3 + k * 0.25) % 1;
        els.push(<circle key={`cai${s}${k}`} cx={x + (hash(k) - 0.5) * 10} cy={preBot + 14 - u * 40} r={2.2} fill="#E8A020" opacity={1 - u} />);
      }
  }
  if (W >= 420)
    els.push(
      <text key="calab" x={cx + bw / 2 + 8} y={preBot - 2} style={{ ...small, fill: "#C27C0E" }}>
        Ca²⁺
      </text>,
    );
  // 소포 — 스파이크마다 q개가 막으로 가서 터진다
  const sites = Array.from({ length: 8 }, (_, i) => cx + (i - 3.5) * (bw / 10));
  const nVes = 12;
  const per = Math.max(1, Math.min(4, Math.round(q / 3)));
  for (let i = 0; i < nVes; i++) {
    const hx = cx + (hash(i + 1) - 0.5) * bw * 0.62;
    const hy = preBot - 22 - hash(i + 7) * 28;
    // 소포 i는 스파이크 floor(i / per)번째에 터진다 (그림에는 스파이크마다 per개 — 방출 수 q에 비례)
    const k = Math.floor(i / per);
    const fusedAt = k < spikes.length && t >= spikes[k]! ? spikes[k] : undefined;
    if (fusedAt !== undefined) {
      const u = Math.min(1, (t - fusedAt) / 1);
      const sx = sites[i % sites.length]!;
      if (u < 1) els.push(<circle key={`v${i}`} cx={hx + (sx - hx) * u} cy={hy + (preBot - 5 - hy) * u} r={6} fill="#fff" stroke={nt} strokeWidth={1.4} />);
      else if (t - fusedAt < 12) els.push(<path key={`v${i}`} d={`M ${sx - 6} ${preBot} Q ${sx} ${preBot - 7 * Math.max(0, 1 - (t - fusedAt - 1) / 3)} ${sx + 6} ${preBot}`} fill="none" stroke={nt} strokeWidth={1.2} />);
    } else {
      els.push(
        <g key={`v${i}`}>
          <circle cx={hx} cy={hy} r={6} fill="#fff" stroke={nt} strokeWidth={1.4} />
          <circle cx={hx - 1.5} cy={hy - 1} r={1.3} fill={nt} />
          <circle cx={hx + 1.8} cy={hy + 1.2} r={1.3} fill={nt} />
        </g>,
      );
    }
  }
  // 신경 전달 물질 — 틈에 퍼지고 수용체에 붙었다가 사라진다
  const clear = st.slow ? 3 : 1;
  for (const s of spikes) {
    const dt = t - s - 0.5;
    if (dt < 0 || dt > 8 * clear) continue;
    const life = 1 - dt / (8 * clear);
    const count = Math.min(40, q * 3);
    for (let k = 0; k < count; k++) {
      const site = sites[k % sites.length]!;
      const ang = hash(k * 3 + s) * Math.PI;
      const rr = Math.min(1, Math.sqrt(dt / 1.2)) * (8 + hash(k + 11) * 26);
      const x = site + Math.cos(ang) * rr;
      const y = Math.min(postTop - 3, preBot + 3 + Math.sin(ang) * rr * 0.6);
      els.push(<circle key={`n${s}-${k}`} cx={x} cy={y} r={1.9} fill={nt} opacity={life} />);
    }
  }
  // 수용체 (리간드 개폐 이온 통로)
  const bound = Math.min(1, g / (SYN.gq * q * 0.9 + 1e-9));
  for (let i = 0; i < 6; i++) {
    const x = cx + (i - 2.5) * (bw / 7.5);
    const open = st.block ? bound * 0.15 : bound;
    els.push(<rect key={`r${i}`} x={x - 6} y={postTop - 4} width={12} height={12} rx={3} fill={st.block ? "#9CA3AF" : open > 0.15 ? nt : "#B9C4D8"} />);
    if (open > 0.15) els.push(<line key={`ri${i}`} x1={x} y1={postTop + 10} x2={x} y2={postTop + 10 + 14 * open} stroke={st.inhib ? PURPLE : ORANGE} strokeWidth={2} strokeLinecap="round" />);
  }
  els.push(
    <text key="ion" x={cx + pw + 8} y={postTop + 22} style={{ ...small, fill: st.inhib ? PURPLE : ORANGE }}>
      {st.inhib ? "Cl⁻ ↓" : "Na⁺ ↓"}
    </text>,
  );
  if (W >= 420)
    els.push(
      <text key="nt" x={cx - bw / 2 - 10} y={(preBot + postTop) / 2 + 4} textAnchor="end" style={{ ...small, fill: nt }}>
        {st.inhib ? "GABA" : tr("글루탐산", "glutamate")}
      </text>,
    );
  const pic = (
    <svg width={W} height={sh} style={{ display: "block" }} role="img" aria-label={tr("화학적 시냅스", "Chemical synapse")}>
      {els}
    </svg>
  );

  // ── 시냅스 후 전위 그래프
  const gh = Math.round(Math.min(190, Math.max(150, W * 0.3)));
  const pad = { l: 40, r: 10, t: 10, b: 22 };
  const gx = (x: number) => pad.l + (x / T_SYN) * (W - pad.l - pad.r);
  const vmin = -80;
  const vmax = 35;
  const gy = (v: number) => pad.t + ((vmax - v) / (vmax - vmin)) * (gh - pad.t - pad.b);
  const pts: string[] = [];
  for (let i = 0; i < run.t.length; i += 4) pts.push(`${gx(run.t[i]!).toFixed(1)},${gy(run.V[i]!).toFixed(1)}`);
  const graph = (
    <svg width={W} height={gh} style={{ display: "block" }} role="img" aria-label={tr("시냅스 후 막전위", "Postsynaptic potential")}>
      {[30, 0, -50, -70].map((v) => (
        <g key={v}>
          <line x1={pad.l} x2={W - pad.r} y1={gy(v)} y2={gy(v)} stroke={GRID} />
          <text x={pad.l - 5} y={gy(v) + 4} textAnchor="end" style={small}>
            {v}
          </text>
        </g>
      ))}
      <line x1={pad.l} x2={W - pad.r} y1={gy(SYN.thresh)} y2={gy(SYN.thresh)} stroke={RED} strokeOpacity={0.5} strokeDasharray="4 4" />
      <text x={W - pad.r - 2} y={gy(SYN.thresh) - 4} textAnchor="end" style={{ ...small, fill: RED }}>
        {tr("역치", "threshold")}
      </text>
      {spikes.map((s) => (
        <line key={s} x1={gx(s)} x2={gx(s)} y1={gh - pad.b} y2={gh - pad.b - 8} stroke={ORANGE} strokeWidth={2} />
      ))}
      <polyline points={pts.join(" ")} fill="none" stroke={INK} strokeWidth={1.8} />
      <line x1={gx(t)} x2={gx(t)} y1={pad.t} y2={gh - pad.b} stroke={ORANGE} strokeWidth={1} />
      {[0, 20, 40, 60].map((x) => (
        <text key={x} x={gx(x)} y={gh - 4} textAnchor={x === 60 ? "end" : "middle"} style={small}>
          {x === 60 ? "60 ms" : x}
        </text>
      ))}
    </svg>
  );
  const peak = Math.max(...run.V);
  const trough = Math.min(...run.V);
  return (
    <div>
      {pic}
      {graph}
      <Readout>
        {tr("시냅스 뒤 ", "Postsynaptic ")}
        <Num color={vColor(V)}>{V.toFixed(1)}</Num>
        {" mV · "}
        {st.inhib ? (
          <>
            IPSP <Num color={PURPLE}>{(trough - SYN.Vrest).toFixed(1)}</Num>
            {" mV"}
          </>
        ) : (
          <>
            EPSP <Num color={GREEN}>+{(Math.min(peak, SYN.thresh) - SYN.Vrest).toFixed(1)}</Num>
            {" mV"}
          </>
        )}
        {tr(" · 소포 ", " · vesicles ")}
        <Num>{q}</Num>
        {tr("개/자극", "/spike")}
        {run.post.length > 0 && <b style={{ color: ORANGE }}>{tr(" · 활동 전위!", " · fires!")}</b>}
      </Readout>
      <SliderBox interactive={interactive} width={W - 24}>
        <Slider label="#" name={tr("연달은 자극 수", "Spikes in a burst")} value={st.burst} min={1} max={6} step={1} show={`${st.burst}`} onSlide={(v, done) => set({ burst: v }, done, tr("자극 수", "Spikes"))} />
        <Slider label="Δt" name={tr("자극 간격 (ms)", "Interval (ms)")} value={st.isi} min={2} max={20} step={0.5} show={`${st.isi}`} onSlide={(v, done) => set({ isi: v }, done, tr("자극 간격", "Interval"))} />
        <Slider label="Ca" name={tr("바깥 Ca²⁺ (mM)", "External Ca²⁺ (mM)")} value={st.ca} min={0.2} max={4} step={0.1} show={`${st.ca.toFixed(1)}`} onSlide={(v, done) => set({ ca: v }, done, "Ca²⁺")} />
      </SliderBox>
      <Controls>
        <PlayBtn
          on={play}
          interactive={interactive}
          label={tr("자극", "Fire")}
          onClick={() => {
            if (play) {
              setPlay(false);
              set({}, true, tr("재생", "Play"));
            } else {
              set({ t: 0 }, false, "");
              setPlay(true);
            }
          }}
        />
        <Toggle on={st.inhib} interactive={interactive} onClick={() => set({ inhib: !st.inhib }, true, tr("억제성 시냅스", "Inhibitory synapse"))}>
          {tr("억제성 (GABA)", "Inhibitory (GABA)")}
        </Toggle>
        <Toggle on={st.block} interactive={interactive} onClick={() => set({ block: !st.block }, true, tr("수용체 차단", "Receptor blocker"))}>
          {tr("수용체 차단", "Block receptors")}
        </Toggle>
        <Toggle on={st.slow} interactive={interactive} onClick={() => set({ slow: !st.slow }, true, tr("재흡수 억제", "Reuptake blocked"))}>
          {tr("재흡수 억제", "Block reuptake")}
        </Toggle>
      </Controls>
      <Note>
        {tr(
          "활동 전위가 축삭 말단에 오면 Ca²⁺ 통로가 열리고, 들어온 Ca²⁺가 소포를 막에 붙여 신경 전달 물질을 시냅스 틈으로 내보낸다(세포 밖 배출). 물질이 시냅스 뒤 수용체(이온 통로)에 붙으면 흥분성은 Na⁺가 들어와 EPSP, 억제성(GABA)은 Cl⁻가 들어와 IPSP가 생긴다. EPSP 하나는 역치에 못 미치지만 빠르게 이어지면 더해져(시간적 가중) 활동 전위가 난다. 재흡수·분해를 막으면(일부 우울증 약·신경 독) 물질이 오래 남아 효과가 길어진다.",
          "When an action potential reaches the axon terminal, Ca²⁺ channels open and the incoming Ca²⁺ makes vesicles fuse with the membrane, releasing neurotransmitter into the cleft (exocytosis). It binds receptors that are ion channels on the postsynaptic cell: excitatory ones let Na⁺ in (EPSP), inhibitory GABA receptors let Cl⁻ in (IPSP). One EPSP stays below threshold, but quick ones add up (temporal summation) and fire a spike. Blocking reuptake or breakdown (some antidepressants and nerve toxins) keeps transmitter around longer.",
        )}
      </Note>
    </div>
  );
}

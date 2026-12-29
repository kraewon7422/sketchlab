import { useRef, useState, type ReactElement } from "react";
import { Slider } from "../../render/figureKit";
import { useLoop } from "../physics/ui";
import { tr } from "../../i18n";
import { Note } from "../notes";
import { Controls, Num, Readout, SliderBox } from "../theorem/kit";
import { BLUE, GREY, GRID, INK, ORANGE, PlayBtn, RED, ResetBtn, small, Toggle } from "./kit";
import { cycleTemp, PHASES, pcrCurve, strandCounts } from "./pcr";
import type { PcrState, ViewProps } from "./state";

/**
 * PCR — 온도 순환(95 → 55 → 72 °C)을 돌리며 표적 DNA가 2ⁿ으로 늘어나는 것을 본다.
 * 위: 한 사이클의 온도 곡선 + 지금 단계의 가닥 그림 · 아래: 사이클별 복사본 수 (로그 눈금이면 직선 → 정체기).
 * 계산은 pcr.ts.
 */

const K = 1e12; // 정체기 상한 (복사본) — 반응 25–50 μL에서 흔히 10¹¹–10¹² 근처에서 멈춘다

function sciText(v: number): string {
  if (v < 1e5) return Math.round(v).toLocaleString("en-US");
  const e = Math.floor(Math.log10(v));
  return `${(v / 10 ** e).toFixed(2)}×10${sup(e)}`;
}
const SUP = "⁰¹²³⁴⁵⁶⁷⁸⁹";
const sup = (n: number) => String(n).split("").map((d) => SUP[+d] ?? d).join("");

export function PcrView({ W, interactive, st, set }: ViewProps<PcrState>): ReactElement {
  const [play, setPlay] = useState(false);
  const cRef = useRef(st.c);
  cRef.current = st.c;
  useLoop(play, (dt) => {
    const c = cRef.current + dt / 1.6;
    if (c >= st.cycles) {
      setPlay(false);
      set({ c: st.cycles }, true, tr("PCR 돌리기", "Run PCR"));
      return;
    }
    set({ c }, false, "");
  });
  const toggle = () => {
    if (play) {
      setPlay(false);
      set({}, true, tr("PCR 돌리기", "Run PCR"));
    } else {
      if (st.c >= st.cycles) set({ c: 0 }, false, "");
      setPlay(true);
    }
  };
  const N0 = 10 ** st.logN0;
  const curve = pcrCurve(N0, st.cycles, st.E, st.plateau ? K : Infinity);
  const n = Math.min(st.cycles, Math.floor(st.c + 1e-9));
  const u = st.c >= st.cycles ? 0.999 : st.c - n;
  const ct = cycleTemp(u);
  const running = st.c > 0 && st.c < st.cycles;
  const N = curve[n]!;
  const wide = W >= 560;
  const topH = Math.round(Math.min(150, W * 0.36));
  const tempW = wide ? Math.round(W * 0.42) : W;
  const strandW = wide ? W - tempW : W;

  // ── 온도 곡선 (한 사이클)
  const tp = { l: 30, r: 8, t: 12, b: 20 };
  const tx = (v: number) => tp.l + v * (tempW - tp.l - tp.r);
  const ty = (T: number) => tp.t + ((100 - T) / 55) * (topH - tp.t - tp.b);
  const tpts: string[] = [];
  for (let i = 0; i <= 120; i++) tpts.push(`${tx(i / 120).toFixed(1)},${ty(cycleTemp(i / 120).T).toFixed(1)}`);
  const phaseCol = { denature: RED, anneal: BLUE, extend: ORANGE };
  const tempSvg = (
    <svg width={tempW} height={topH} style={{ display: "block" }} role="img" aria-label={tr("온도 순환", "Thermal cycle")}>
      {PHASES.map((p, i) => (
        <g key={p.k}>
          <rect x={tx(i / 3)} y={tp.t} width={tx(1 / 3) - tx(0)} height={topH - tp.t - tp.b} fill={phaseCol[p.k]} fillOpacity={ct.phase === p.k && running ? 0.1 : 0.03} />
          <text x={tx(i / 3 + 1 / 6)} y={topH - 5} textAnchor="middle" style={{ ...small, fill: ct.phase === p.k && running ? phaseCol[p.k] : GREY }}>
            {tr(p.ko, p.en)}
          </text>
        </g>
      ))}
      {[95, 72, 55].map((T) => (
        <text key={T} x={tp.l - 4} y={ty(T) + 4} textAnchor="end" style={small}>
          {T}°
        </text>
      ))}
      <polyline points={tpts.join(" ")} fill="none" stroke={INK} strokeWidth={1.6} />
      {running && <circle cx={tx(u)} cy={ty(ct.T)} r={4.5} fill={phaseCol[ct.phase]} stroke="#fff" strokeWidth={1.5} />}
    </svg>
  );

  // ── 지금 단계의 가닥 그림
  const sp = { l: 14, r: 14 };
  const L = strandW - sp.l - sp.r;
  const yA = topH * 0.36;
  const yB = topH * 0.64;
  const sep = ct.phase === "denature" ? Math.min(1, ct.inPhase / 0.6) : 1;
  const melted = running ? sep : 0;
  const ann = ct.phase === "anneal" ? Math.min(1, ct.inPhase / 0.7) : ct.phase === "extend" ? 1 : 0;
  const ext = ct.phase === "extend" ? Math.min(1, ct.inPhase / 0.85) : 0;
  const t0 = sp.l + L * 0.3;
  const t1 = sp.l + L * 0.7;
  const pl = L * 0.08;
  const gapY = (topH * 0.14) * melted;
  const strandSvg = (
    <svg width={strandW} height={topH} style={{ display: "block" }} role="img" aria-label={tr("가닥 그림", "Strands")}>
      {/* 표적 구간 */}
      <rect x={t0} y={6} width={t1 - t0} height={topH - 18} rx={6} fill={GRID} />
      <text x={(t0 + t1) / 2} y={topH - 4} textAnchor="middle" style={small}>
        {tr("표적", "target")}
      </text>
      <line x1={sp.l} x2={sp.l + L} y1={yA - gapY} y2={yA - gapY} stroke={INK} strokeWidth={3} strokeLinecap="round" />
      <line x1={sp.l} x2={sp.l + L} y1={yB + gapY} y2={yB + gapY} stroke={INK} strokeWidth={3} strokeLinecap="round" strokeOpacity={0.55} />
      {melted < 0.2 &&
        Array.from({ length: 16 }, (_, i) => {
          const x = sp.l + ((i + 0.5) / 16) * L;
          return <line key={i} x1={x} x2={x} y1={yA + 3} y2={yB - 3} stroke={GREY} strokeWidth={1} strokeDasharray="2 2" />;
        })}
      {running && ann > 0 && (
        <g>
          {/* 정방향 프라이머: 아래 가닥의 표적 왼쪽 끝에 붙어 오른쪽으로 신장 · 역방향: 위 가닥의 오른쪽 끝에 붙어 왼쪽으로 */}
          <line x1={t0} x2={t0 + pl + (t1 - t0 - pl) * ext} y1={yB + gapY - 7 - (1 - ann) * 16} y2={yB + gapY - 7 - (1 - ann) * 16} stroke={BLUE} strokeWidth={3} strokeLinecap="round" opacity={ann} />
          <line x1={t0} x2={t0 + pl} y1={yB + gapY - 7 - (1 - ann) * 16} y2={yB + gapY - 7 - (1 - ann) * 16} stroke={ORANGE} strokeWidth={3.4} strokeLinecap="round" opacity={ann} />
          <line x1={t1 - pl - (t1 - t0 - pl) * ext} x2={t1} y1={yA - gapY + 7 + (1 - ann) * 16} y2={yA - gapY + 7 + (1 - ann) * 16} stroke={BLUE} strokeWidth={3} strokeLinecap="round" opacity={ann} />
          <line x1={t1 - pl} x2={t1} y1={yA - gapY + 7 + (1 - ann) * 16} y2={yA - gapY + 7 + (1 - ann) * 16} stroke={ORANGE} strokeWidth={3.4} strokeLinecap="round" opacity={ann} />
          {ct.phase === "extend" && ext < 1 && (
            <>
              <circle cx={t0 + pl + (t1 - t0 - pl) * ext} cy={yB + gapY - 7} r={5} fill={BLUE} fillOpacity={0.85} />
              <circle cx={t1 - pl - (t1 - t0 - pl) * ext} cy={yA - gapY + 7} r={5} fill={BLUE} fillOpacity={0.85} />
            </>
          )}
        </g>
      )}
    </svg>
  );

  // ── 복사본 그래프
  const gH = Math.round(Math.min(220, Math.max(160, W * 0.36)));
  const gp = { l: 46, r: 12, t: 10, b: 24 };
  const maxN = Math.max(...curve);
  const logMax = Math.ceil(Math.log10(Math.max(10, maxN)));
  const logMin = Math.floor(st.logN0);
  const gx = (c: number) => gp.l + (c / st.cycles) * (W - gp.l - gp.r);
  const gy = (v: number) => (st.log ? gp.t + (1 - (Math.log10(Math.max(1, v)) - logMin) / Math.max(1, logMax - logMin)) * (gH - gp.t - gp.b) : gp.t + (1 - v / maxN) * (gH - gp.t - gp.b));
  const ideal = pcrCurve(N0, st.cycles, 1);
  const tStep = Math.max(1, Math.ceil((logMax - logMin + 1) / 7));
  const ticksY = st.log ? Array.from({ length: logMax - logMin + 1 }, (_, i) => logMin + i).filter((_, i) => i % tStep === 0) : [0, 0.25, 0.5, 0.75, 1].map((f) => f * maxN);
  const graph = (
    <svg width={W} height={gH} style={{ display: "block", marginTop: 4 }} role="img" aria-label={tr("사이클별 DNA 복사본 수", "DNA copies per cycle")}>
      {ticksY.map((v) => {
        const y = st.log ? gy(10 ** v) : gy(v);
        return (
          <g key={v}>
            <line x1={gp.l} x2={W - gp.r} y1={y} y2={y} stroke={GRID} />
            <text x={gp.l - 5} y={y + 4} textAnchor="end" style={small}>
              {st.log ? `10${sup(v)}` : v === 0 ? "0" : sciText(v)}
            </text>
          </g>
        );
      })}
      {[0, 10, 20, 30, 40].filter((c) => c <= st.cycles && gx(st.cycles) - gx(c) > 64).map((c) => (
        <text key={c} x={gx(c)} y={gH - 6} textAnchor="middle" style={small}>
          {c}
        </text>
      ))}
      <text x={W - gp.r} y={gH - 6} textAnchor="end" style={small}>
        {st.cycles}
        {tr(" 사이클", " cycles")}
      </text>
      <polyline points={ideal.map((v, c) => `${gx(c).toFixed(1)},${Math.max(gp.t - 6, gy(v)).toFixed(1)}`).join(" ")} fill="none" stroke={GREY} strokeWidth={1.1} strokeDasharray="4 4" />
      <polyline points={curve.map((v, c) => `${gx(c).toFixed(1)},${gy(v).toFixed(1)}`).join(" ")} fill="none" stroke={BLUE} strokeOpacity={0.25} strokeWidth={2} />
      <polyline points={curve.slice(0, n + 1).map((v, c) => `${gx(c).toFixed(1)},${gy(v).toFixed(1)}`).join(" ")} fill="none" stroke={BLUE} strokeWidth={2.2} />
      {curve.slice(0, n + 1).map((v, c) => (st.cycles <= 30 || c % 2 === 0 ? <circle key={c} cx={gx(c)} cy={gy(v)} r={2.4} fill={BLUE} /> : null))}
      <text x={W - gp.r - 4} y={gH - gp.b - 8} textAnchor="end" style={{ ...small, fill: GREY }}>
        {tr("점선: 이상적 2ⁿ", "dashed: ideal 2ⁿ")}
      </text>
    </svg>
  );

  const strands = strandCounts(n);
  return (
    <div>
      <div style={{ display: wide ? "flex" : "block" }}>
        {tempSvg}
        {strandSvg}
      </div>
      {graph}
      <Readout>
        {tr("사이클 ", "Cycle ")}
        <Num>{n}</Num>
        {running && (
          <>
            {" · "}
            <span style={{ color: phaseCol[ct.phase] }}>{tr(PHASES.find((p) => p.k === ct.phase)!.ko, PHASES.find((p) => p.k === ct.phase)!.en)}</span> <Num>{Math.round(ct.T)}</Num>
            {" °C"}
          </>
        )}
        {" · "}
        {tr("표적 DNA ", "")}
        <Num color={BLUE}>{sciText(N)}</Num>
        {tr("개", " copies")}
        {st.E === 1 && !st.plateau && n > 0 && (
          <span style={{ color: GREY }}>
            {" = "}
            {sciText(N0)}·2{sup(n)}
          </span>
        )}
      </Readout>
      {st.logN0 === 0 && st.E === 1 && n >= 1 && (
        <Readout style={{ color: GREY, marginTop: 0 }}>
          {tr("정확한 표적 길이 이중 가닥 ", "Exact-length duplexes ")}
          <Num>{strands.exactDuplex.toLocaleString("en-US")}</Num> = 2{sup(n)} − 2·{n}
        </Readout>
      )}
      <SliderBox interactive={interactive} width={W - 24}>
        <Slider label="n" name={tr("사이클 수", "Cycles")} value={st.cycles} min={10} max={40} step={1} show={`${st.cycles}`} onSlide={(v, done) => (setPlay(false), set({ cycles: v, c: Math.min(st.c, v) }, done, tr("사이클 수", "Cycles")))} />
        <Slider label="E" name={tr("효율", "Efficiency")} value={st.E} min={0.5} max={1} step={0.01} show={`${Math.round(st.E * 100)}%`} onSlide={(v, done) => set({ E: v }, done, tr("효율", "Efficiency"))} />
        <Slider label={<>N₀</>} name={tr("처음 주형 수", "Starting copies")} value={st.logN0} min={0} max={6} step={1} show={sciText(N0)} onSlide={(v, done) => set({ logN0: v }, done, tr("처음 주형 수", "Starting copies"))} />
      </SliderBox>
      <Controls>
        <PlayBtn on={play} onClick={toggle} interactive={interactive} label={tr("돌리기", "Run")} />
        <ResetBtn interactive={interactive} onClick={() => (setPlay(false), set({ c: 0 }, true, tr("처음부터", "Start over")))} />
        <Toggle on={st.plateau} interactive={interactive} onClick={() => set({ plateau: !st.plateau }, true, tr("정체기", "Plateau"))}>
          {tr("정체기", "Plateau")}
        </Toggle>
        <Toggle on={st.log} interactive={interactive} onClick={() => set({ log: !st.log }, true, tr("로그 눈금", "Log scale"))}>
          {tr("로그 눈금", "Log scale")}
        </Toggle>
      </Controls>
      <Note>
        {tr(
          "95 °C에서 두 가닥이 떨어지고(변성), 55 °C에서 짧은 프라이머(주황)가 표적 양 끝에 붙고(결합), 72 °C에서 열에 강한 Taq 중합 효소가 프라이머 뒤로 새 가닥(파랑)을 잇는다(신장). 한 사이클마다 표적이 두 배라 n번이면 2ⁿ배 — 30번이면 약 10억 배. 로그 눈금에서 곧은 선이 휘어 눕는 곳이 정체기(프라이머·dNTP·효소가 모자람)이고, 처음 주형이 많을수록 일찍 올라온다(실시간 PCR의 Ct).",
          "At 95 °C the strands separate (denature), at 55 °C short primers (orange) stick to both ends of the target (anneal), and at 72 °C heat-stable Taq polymerase extends new strands (blue) from the primers (extend). Each cycle doubles the target, so n cycles give 2ⁿ — about a billion after 30. On the log scale the straight line bends over at the plateau (primers, dNTPs and enzyme run short), and more starting template rises earlier (the Ct of real-time PCR).",
        )}
      </Note>
    </div>
  );
}

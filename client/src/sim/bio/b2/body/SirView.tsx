import { useEffect, useMemo, useRef, useState, type ReactElement } from "react";
import { tr } from "../../../../i18n";
import { Axes, Controls, fit2d, K, KeyRow, makeScale, narrow, Note, Num, pathOf, PlayBtn, Readout, ResetBtn, rng, SliderBox, useTick, type ViewProps } from "../kit";
import { counts, finalSize, herdThreshold, makeAgents, sirOde, stepAgents, type Agents } from "./sir";
import { BSlide } from "./ui";
import type { SirState } from "./state";

/**
 * 감염병 확산 (SIR) — 왼쪽: 사람 점 300개가 움직이며 옮긴다, 오른쪽: 같은 R₀의 SIR 곡선(이론)과 점 수(실제).
 * 백신 비율이 집단 면역 문턱 1 − 1/R₀를 넘으면 번지지 못한다. 계산은 sir.ts.
 */

const N = 300;
const COL = [K.blue, K.red, "#A3A8B0", K.green];

export default function SirView({ st, set, W, interactive }: ViewProps<SirState>): ReactElement {
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const nar = narrow(W);
  const A = nar ? Math.min(W, 330) : Math.min(300, Math.round(W * 0.42));
  const GW = nar ? W : W - A - 12;
  const GH = nar ? 230 : A;
  const sim = useRef<{ a: Agents; r: () => number; hist: Array<[number, number, number, number, number]> } | null>(null);
  const [, setFrame] = useState(0);
  const [play, setPlay] = useState(false);
  const reset = () => {
    const r = rng(st.seed * 7919 + 17);
    const a = makeAgents(N, st.vacc, r, 3);
    sim.current = { a, r, hist: [[0, ...counts(a)]] };
    setFrame((f) => f + 1);
  };
  if (!sim.current) {
    const r = rng(st.seed * 7919 + 17);
    const a = makeAgents(N, st.vacc, r, 3);
    sim.current = { a, r, hist: [[0, ...counts(a)]] };
  }
  // 조건이 바뀌면 처음부터 (같은 씨앗이면 같은 출발)
  const key = `${st.R0}|${st.vacc}|${st.tau}|${st.seed}`;
  const lastKey = useRef(key);
  useEffect(() => {
    if (lastKey.current === key) return;
    lastKey.current = key;
    reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const ode = useMemo(() => sirOde(st.R0, st.tau, st.vacc, 400, 3 / N), [st.R0, st.tau, st.vacc]);
  const T = useMemo(() => {
    let peak = 0;
    let end = 400;
    ode.forEach((p, i) => {
      if (p.I > ode[peak]!.I) peak = i;
    });
    for (let i = peak; i < ode.length; i++)
      if (ode[i]!.I < 0.002) {
        end = ode[i]!.t;
        break;
      }
    return Math.min(400, Math.max(60, Math.ceil((end * 1.1) / 20) * 20));
  }, [ode]);

  useTick(play, root, (dt) => {
    const s = sim.current!;
    const steps = Math.max(1, Math.round((dt * 6) / 0.05)); // 1초에 6일
    for (let i = 0; i < steps; i++) stepAgents(s.a, 0.05, st.R0, st.tau, s.r);
    const c = counts(s.a);
    s.hist.push([s.a.t, ...c]);
    if (c[1] === 0 || s.a.t >= T) setPlay(false);
    setFrame((f) => f + 1);
  });

  // 점 그리기
  const a = sim.current.a;
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const g = fit2d(c, A, A);
    if (!g) return;
    g.clearRect(0, 0, A, A);
    g.fillStyle = K.soft;
    g.fillRect(0, 0, A, A);
    g.strokeStyle = K.line;
    g.strokeRect(0.5, 0.5, A - 1, A - 1);
    const m = 6;
    const sz = A - 2 * m;
    for (const want of [3, 2, 0, 1]) {
      for (let i = 0; i < a.n; i++) {
        if (a.st[i] !== want) continue;
        const x = m + a.x[i]! * sz;
        const y = m + a.y[i]! * sz;
        if (want === 1) {
          g.fillStyle = "rgba(220,38,38,0.12)";
          g.beginPath();
          g.arc(x, y, 0.035 * sz, 0, Math.PI * 2);
          g.fill();
        }
        g.fillStyle = COL[want]!;
        g.beginPath();
        g.arc(x, y, 3, 0, Math.PI * 2);
        g.fill();
      }
    }
  });

  const s = makeScale({ x: 0, y: 0, w: GW, h: GH }, { l: 38, r: 18, t: 18, b: 34 }, [0, T], [0, 100]);
  const curve = (f: (p: (typeof ode)[number]) => number) => pathOf(ode.filter((p) => p.t <= T).map((p) => [s.x(p.t), s.y(100 * f(p))] as [number, number]));
  const hist = sim.current.hist;
  const c = counts(a);
  const herd = herdThreshold(st.R0);
  const z = finalSize(st.R0, st.vacc);
  const thin = Math.max(1, Math.floor(hist.length / 120));
  return (
    <div ref={root}>
      <div style={{ display: "flex", flexDirection: nar ? "column" : "row", alignItems: "center", justifyContent: "center", gap: 12 }}>
        <canvas ref={canvas} style={{ width: A, height: A, display: "block" }} role="img" aria-label={tr("움직이는 사람 점", "Moving people")} />
        <svg width={GW} height={GH} role="img" aria-label={tr("SIR 곡선", "SIR curves")} style={{ display: "block" }}>
          <Axes s={s} xt={[0, T / 2, T].map((v) => [v, `${Math.round(v)}`] as [number, string])} yt={[0, 50, 100].map((v) => [v, `${v}`] as [number, string])} xName={tr("날", "days")} yName={tr("인구 비율 (%)", "% of population")} />
          {st.vacc > 0 && <path d={curve(() => st.vacc)} stroke={K.green} strokeWidth={1.4} fill="none" />}
          <path d={curve((p) => p.S)} stroke={K.blue} strokeWidth={1.8} fill="none" />
          <path d={curve((p) => p.I)} stroke={K.red} strokeWidth={1.8} fill="none" />
          <path d={curve((p) => p.R)} stroke="#8B9099" strokeWidth={1.8} fill="none" />
          {hist
            .filter((_, i) => i % thin === 0)
            .map(([t, S, I, R], i) => (
              <g key={i}>
                <circle cx={s.x(t)} cy={s.y((100 * S) / N)} r={1.6} fill={K.blue} fillOpacity={0.55} />
                <circle cx={s.x(t)} cy={s.y((100 * I) / N)} r={1.6} fill={K.red} fillOpacity={0.55} />
                <circle cx={s.x(t)} cy={s.y((100 * R) / N)} r={1.6} fill="#8B9099" fillOpacity={0.55} />
              </g>
            ))}
        </svg>
      </div>
      <KeyRow
        items={[
          { color: K.blue, label: tr("감수성 S", "Susceptible S"), dot: true },
          { color: K.red, label: tr("감염 I", "Infected I"), dot: true },
          { color: "#A3A8B0", label: tr("회복 R", "Recovered R"), dot: true },
          { color: K.green, label: tr("백신 V", "Vaccinated V"), dot: true },
          { color: K.ink, label: tr("선 = 이론, 점 = 사람", "lines = theory, dots = people") },
        ]}
      />
      <Readout>
        {tr("날 ", "Day ")}
        <Num>{a.t.toFixed(0)}</Num> · I <Num color={K.red}>{c[1]}</Num> · R <Num>{c[2]}</Num> · {tr("집단 면역 문턱 ", "Herd-immunity threshold ")}
        <Num color={K.green}>{(herd * 100).toFixed(0)}%</Num> · {tr("예상 최종 감염 ", "Predicted total infected ")}
        <Num color={K.red}>{(z * 100).toFixed(0)}%</Num>
      </Readout>
      <Controls>
        <PlayBtn on={play} disabled={!interactive} onClick={() => setPlay(!play)} label={tr("퍼뜨리기", "Spread")} />
        <ResetBtn
          disabled={!interactive}
          onClick={() => {
            setPlay(false);
            set({ seed: st.seed + 1 }, true, tr("다시 시작", "Start over"));
          }}
        />
      </Controls>
      <SliderBox interactive={interactive} width={W}>
        <BSlide label="R₀" name={tr("기초 감염 재생산 수", "Basic reproduction number")} value={st.R0} min={0.5} max={6} step={0.1} show={st.R0.toFixed(1)} onSlide={(v, done) => set({ R0: Math.round(v * 10) / 10 }, done, "R₀")} />
        <BSlide label={tr("백신", "Vaccine")} name={tr("백신 맞은 비율", "Vaccinated share")} value={st.vacc} min={0} max={0.9} step={0.05} show={`${Math.round(st.vacc * 100)}%`} onSlide={(v, done) => set({ vacc: Math.round(v * 20) / 20 }, done, tr("백신 비율", "Vaccination"))} />
        <BSlide label={tr("기간", "Days")} name={tr("감염 기간 (일)", "Infectious period (days)")} value={st.tau} min={3} max={14} step={1} show={tr(`${st.tau}일`, `${st.tau} d`)} onSlide={(v, done) => set({ tau: Math.round(v) }, done, tr("감염 기간", "Infectious period"))} />
      </SliderBox>
      <Note>
        {tr(
          "R₀는 모두가 감수성일 때 한 감염자가 옮기는 평균 사람 수. 면역인 비율이 1 − 1/R₀를 넘으면 한 사람이 평균 1명도 못 옮겨 유행이 꺼진다(집단 면역) — R₀ = 3이면 67%. 백신 비율을 그 위로 올려 보자. 곡선은 잘 섞인 집단의 SIR 방정식, 점은 실제로 움직이는 사람이라 운에 따라 조금 다르다.",
          "R₀ is how many people one case infects when everyone is susceptible. Once more than 1 − 1/R₀ of people are immune, each case passes it on to fewer than one person and the outbreak dies out (herd immunity) — 67% for R₀ = 3. Try pushing vaccination above that line. The curves are the SIR equations for a well-mixed population; the dots are moving people, so chance makes them differ a little.",
        )}
      </Note>
    </div>
  );
}

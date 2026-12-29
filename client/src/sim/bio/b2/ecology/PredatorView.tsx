import { useMemo, useRef, useState, type PointerEvent as RPointerEvent, type ReactElement } from "react";
import { tr } from "../../../../i18n";
import { Axes, K, KeyRow, localXY, makeScale, narrow, Note, Num, PlayBtn, Readout, Slide, SliderBox, ticks, useTick, type ViewProps, Controls, ResetBtn } from "../kit";
import { lvEq, lvPeriod, lvRun, lvV, type LVParams } from "./lv";
import { PredatorDefaults, type PredatorState } from "./state";

const RABBIT = K.blue;
const FOX = K.orange;

const fmt = (v: number) => (v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2));

export default function PredatorView({ st, set, W, interactive }: ViewProps<PredatorState>): ReactElement {
  const root = useRef<HTMLDivElement>(null);
  const phaseRef = useRef<SVGSVGElement>(null);
  const nar = narrow(W);
  const pw = nar ? W : Math.floor((W - 12) / 2);
  const ph = Math.round(nar ? Math.min(W * 0.72, 280) : Math.min(pw * 0.78, 300));
  const p: LVParams = { a: st.a, b: st.b, g: st.g, d: st.d };
  const [xe, ye] = lvEq(p);
  const T = useMemo(() => lvPeriod(p, st.x0, st.y0), [st.a, st.b, st.g, st.d, st.x0, st.y0]); // eslint-disable-line react-hooks/exhaustive-deps
  const span = Number.isFinite(T) ? T * 3 : 30;
  const run = useMemo(() => lvRun(p, st.x0, st.y0, span, span / 1200), [st.a, st.b, st.g, st.d, st.x0, st.y0, span]); // eslint-disable-line react-hooks/exhaustive-deps
  const drift = useMemo(() => {
    const v0 = lvV(p, st.x0, st.y0);
    let w = 0;
    for (let i = 0; i < run.x.length; i += 20) w = Math.max(w, Math.abs(lvV(p, run.x[i]!, run.y[i]!) - v0));
    return w / Math.abs(v0);
  }, [run]); // eslint-disable-line react-hooks/exhaustive-deps

  const [play, setPlay] = useState(false);
  const [cur, setCur] = useState(0); // 0..1 of span
  useTick(play, root, (dt) => setCur((c) => (c + dt / 9) % 1));

  // 다른 궤도들 (평형점에서 x 방향으로 띄운 시작점)
  const orbits = useMemo(
    () =>
      [1.25, 1.7, 2.4, 3.3].map((f) => {
        const Tf = lvPeriod(p, xe * f, ye);
        return lvRun(p, xe * f, ye, Number.isFinite(Tf) ? Tf * 1.02 : 20, (Number.isFinite(Tf) ? Tf : 20) / 500);
      }),
    [st.a, st.b, st.g, st.d], // eslint-disable-line react-hooks/exhaustive-deps
  );

  const xMax = Math.max(...run.x, ...orbits[3]!.x) * 1.08;
  const yMax = Math.max(...run.y, ...orbits[3]!.y) * 1.08;
  const nMax = Math.max(xMax, yMax);

  // 시간 그래프
  const ts = makeScale({ x: 0, y: 0, w: pw, h: ph }, { l: 40, r: 10, t: 20, b: 32 }, [0, span], [0, nMax]);
  const tpath = (arr: number[]) => arr.map((v, i) => `${i ? "L" : "M"}${ts.x(run.t[i]!).toFixed(1)},${ts.y(v).toFixed(1)}`).join("");
  // 위상 평면
  const ps = makeScale({ x: 0, y: 0, w: pw, h: ph }, { l: 40, r: 12, t: 20, b: 32 }, [0, xMax], [0, yMax]);
  const opath = (r: { x: number[]; y: number[] }) => r.x.map((v, i) => `${i ? "L" : "M"}${ps.x(v).toFixed(1)},${ps.y(r.y[i]!).toFixed(1)}`).join("");
  const ci = Math.min(run.x.length - 1, Math.round(cur * (run.x.length - 1)));
  const cx = run.x[ci]!;
  const cy = run.y[ci]!;

  const tap = (e: RPointerEvent<SVGSVGElement>) => {
    if (!interactive || !phaseRef.current) return;
    const [mx, my] = localXY(e, phaseRef.current, pw, ph);
    const x = ((mx - ps.l) / (ps.r - ps.l)) * xMax;
    const y = ((ps.b - my) / (ps.b - ps.t)) * yMax;
    if (x <= 0.5 || y <= 0.3 || x > xMax || y > yMax) return;
    setCur(0);
    set({ x0: Math.round(x * 10) / 10, y0: Math.round(y * 10) / 10 }, true, tr("시작점 바꾸기", "Set starting point"));
  };

  const tt = ticks(0, span, nar ? 4 : 5).map((v) => [v, v.toFixed(0)] as [number, string]);
  const slide = (k: keyof LVParams, name: string) => (v: number, done: boolean) => set({ [k]: v } as Partial<PredatorState>, done, name);
  return (
    <div ref={root}>
      <div style={{ display: "flex", flexDirection: nar ? "column" : "row", gap: nar ? 4 : 12 }}>
        <svg width={pw} height={ph} style={{ display: "block" }} role="img" aria-label={tr("시간에 따른 개체 수", "Population over time")}>
          <Axes s={ts} xt={tt} yt={ticks(0, nMax, 4).map((v) => [v, v.toFixed(0)])} xName={tr("시간", "time")} yName={tr("개체 수", "number")} />
          <path d={tpath(run.x)} fill="none" stroke={RABBIT} strokeWidth={2} />
          <path d={tpath(run.y)} fill="none" stroke={FOX} strokeWidth={2} />
          <line x1={ts.x(run.t[ci]!)} x2={ts.x(run.t[ci]!)} y1={ts.t} y2={ts.b} stroke={K.grey} strokeDasharray="3 3" />
          <circle cx={ts.x(run.t[ci]!)} cy={ts.y(cx)} r={4} fill={RABBIT} />
          <circle cx={ts.x(run.t[ci]!)} cy={ts.y(cy)} r={4} fill={FOX} />
        </svg>
        <svg ref={phaseRef} width={pw} height={ph} style={{ display: "block", cursor: interactive ? "crosshair" : undefined, touchAction: "none" }} onPointerDown={tap} role="img" aria-label={tr("위상 평면 (토끼–여우)", "Phase plane (rabbits vs foxes)")}>
          <Axes s={ps} xt={ticks(0, xMax, 4).map((v) => [v, v.toFixed(0)])} yt={ticks(0, yMax, 4).map((v) => [v, v.toFixed(0)])} xName={tr("토끼", "rabbits")} yName={tr("여우", "foxes")} />
          {orbits.map((o, i) => (
            <path key={i} d={opath(o)} fill="none" stroke={K.grey} strokeOpacity={0.5} strokeWidth={1} />
          ))}
          <line x1={ps.x(xe)} x2={ps.x(xe)} y1={ps.t} y2={ps.b} stroke={FOX} strokeOpacity={0.35} strokeDasharray="4 4" />
          <line x1={ps.l} x2={ps.r} y1={ps.y(ye)} y2={ps.y(ye)} stroke={RABBIT} strokeOpacity={0.35} strokeDasharray="4 4" />
          <path d={opath(run)} fill="none" stroke={K.purple} strokeWidth={2} />
          <circle cx={ps.x(xe)} cy={ps.y(ye)} r={3} fill={K.ink} />
          <circle cx={ps.x(st.x0)} cy={ps.y(st.y0)} r={3.5} fill="#fff" stroke={K.purple} strokeWidth={1.5} />
          <circle cx={ps.x(cx)} cy={ps.y(cy)} r={5.5} fill={K.purple} stroke="#fff" strokeWidth={1.5} />
        </svg>
      </div>
      <KeyRow
        items={[
          { color: RABBIT, label: tr("🐇 토끼 (피식자)", "🐇 Rabbits (prey)") },
          { color: FOX, label: tr("🦊 여우 (포식자)", "🦊 Foxes (predators)") },
          { color: K.purple, label: tr("지금 궤도", "Current orbit") },
        ]}
      />
      <Readout>
        {tr("주기 ", "Period ")}
        <Num>{Number.isFinite(T) ? T.toFixed(2) : "—"}</Num>
        {tr(" · 평형 ", " · equilibrium ")}
        <Num>
          ({fmt(xe)}, {fmt(ye)})
        </Num>
        {tr(" · 보존량 V 오차 ", " · drift in V ")}
        <Num>{drift.toExponential(1)}</Num>
      </Readout>
      <Controls>
        <PlayBtn on={play} onClick={() => setPlay(!play)} disabled={!interactive} />
        <ResetBtn
          disabled={!interactive}
          onClick={() => {
            setPlay(false);
            setCur(0);
            set({ ...PredatorDefaults }, true, tr("처음 값으로", "Reset values"));
          }}
        />
      </Controls>
      <SliderBox interactive={interactive} width={W}>
        <Slide label="α" name={tr("토끼 번식률", "Rabbit birth rate")} value={st.a} min={0.2} max={2} step={0.05} show={st.a.toFixed(2)} onSlide={slide("a", tr("토끼 번식률", "Rabbit birth rate"))} />
        <Slide label="β" name={tr("잡아먹히는 비율", "Predation rate")} value={st.b} min={0.02} max={0.3} step={0.005} show={st.b.toFixed(3)} onSlide={slide("b", tr("잡아먹히는 비율", "Predation rate"))} />
        <Slide label="γ" name={tr("여우 사망률", "Fox death rate")} value={st.g} min={0.2} max={2} step={0.05} show={st.g.toFixed(2)} onSlide={slide("g", tr("여우 사망률", "Fox death rate"))} />
        <Slide label="δ" name={tr("여우 번식 효율", "Fox reproduction rate")} value={st.d} min={0.02} max={0.2} step={0.005} show={st.d.toFixed(3)} onSlide={slide("d", tr("여우 번식 효율", "Fox reproduction rate"))} />
      </SliderBox>
      <Note>
        {tr(
          "토끼가 늘면 먹이가 많아진 여우가 뒤따라 늘고, 여우가 많아지면 토끼가 줄고, 그러면 여우도 준다. 여우 그래프는 토끼보다 4분의 1 주기 늦다. 오른쪽 위상 평면에서 궤도는 닫힌 고리 — V = δx − γ ln x + βy − α ln y가 변하지 않기 때문이다. 위상 평면을 톡 치면 그 점에서 시작한다.",
          "More rabbits feed more foxes, so foxes rise a little later; then foxes eat the rabbits down and starve themselves. The fox curve lags the rabbit curve by about a quarter period. In the phase plane every orbit is a closed loop because V = δx − γ ln x + βy − α ln y never changes. Tap the phase plane to start from that point.",
        )}
      </Note>
    </div>
  );
}

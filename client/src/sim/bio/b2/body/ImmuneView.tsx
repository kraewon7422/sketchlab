import { useMemo, useRef, useState, type ReactElement } from "react";
import { tr } from "../../../../i18n";
import { Axes, Controls, K, KeyRow, makeScale, Note, Num, pathOf, Pills, PlayBtn, Readout, SliderBox, useTick, type ViewProps } from "../kit";
import { peakIn, simulateImmune, SYMPTOM, type ImmSeries } from "./immune";
import { BSlide } from "./ui";
import type { ImmState } from "./state";

/**
 * 1차·2차 면역 반응과 백신 — 항체 곡선(로그 눈금)과 병원체 양. 맨 위 작은 그림 줄은 지금 날의 세포 수를 따라 진해진다.
 * 계산은 immune.ts.
 */

const IGM = K.orange;
const IGG = K.blue;
const BUG = K.red;
const DAYS = 60;
const SUP = "⁰¹²³⁴⁵⁶⁷⁸⁹";
/** 6.9×10² 꼴 */
const sci = (v: number) => {
  if (v < 1) return "0";
  const e = Math.floor(Math.log10(v));
  const m = v / 10 ** e;
  return e < 3 ? v.toFixed(0) : `${m.toFixed(1)}×10${String(e).split("").map((d) => SUP[Number(d)]).join("")}`;
};

function Strip({ s, k, W }: { s: ImmSeries; k: number; W: number }): ReactElement {
  const a = (v: number, top: number) => 0.15 + 0.85 * Math.min(1, Math.log10(1 + v) / Math.log10(1 + top));
  const P = s.P[k]!;
  const E = s.E[k]!;
  const M = s.M[k]!;
  const Ab = s.AG[k]! + s.AM[k]!;
  const step = Math.min(110, (W - 40) / 4);
  const x0 = W / 2 - step * 1.5;
  const lab = { fontSize: 10.5, fill: K.ink, textAnchor: "middle" as const };
  const arrow = (x: number) => <path d={`M${x + 22},30 h${step - 44} l-5,-4 m5,4 l-5,4`} fill="none" stroke={K.grey} strokeWidth={1.2} />;
  const Y = (x: number, y: number, r: number) => <path d={`M${x},${y + r} V${y} L${x - r * 0.8},${y - r} M${x},${y} L${x + r * 0.8},${y - r}`} stroke={IGG} strokeWidth={2} fill="none" strokeLinecap="round" />;
  return (
    <svg width={W} height={62} role="img" aria-label={tr("항원에서 항체까지", "From antigen to antibodies")} style={{ display: "block" }}>
      <g opacity={a(P, 1e5)}>
        <circle cx={x0} cy={30} r={11} fill={BUG} fillOpacity={0.85} />
        {Array.from({ length: 10 }, (_, i) => {
          const th = (i / 10) * Math.PI * 2;
          return <line key={i} x1={x0 + Math.cos(th) * 11} y1={30 + Math.sin(th) * 11} x2={x0 + Math.cos(th) * 16} y2={30 + Math.sin(th) * 16} stroke={BUG} strokeWidth={2} />;
        })}
      </g>
      <text x={x0} y={58} style={lab}>
        {tr("항원", "Antigen")}
      </text>
      {arrow(x0)}
      <circle cx={x0 + step} cy={30} r={13} fill="#C7D7F7" stroke={IGG} />
      <circle cx={x0 + step} cy={30} r={6} fill={IGG} fillOpacity={0.6} />
      <text x={x0 + step} y={58} style={lab}>
        {tr("B 세포", "B cell")}
      </text>
      {arrow(x0 + step)}
      <g opacity={a(E, 300)}>
        <ellipse cx={x0 + 2 * step - 8} cy={24} rx={13} ry={10} fill="#DCE6FB" stroke={IGG} />
        <path d={`M${x0 + 2 * step - 16},22 q8,-5 16,0 M${x0 + 2 * step - 16},27 q8,-5 16,0`} stroke={IGG} fill="none" />
      </g>
      <g opacity={a(M, 30)}>
        <circle cx={x0 + 2 * step + 12} cy={38} r={9} fill="#E9DDFB" stroke={K.purple} />
        <text x={x0 + 2 * step + 12} y={42} textAnchor="middle" style={{ fontSize: 10, fill: K.purple }}>
          M
        </text>
      </g>
      <text x={x0 + 2 * step} y={58} style={lab}>
        {tr("형질·기억 세포", "Plasma / memory")}
      </text>
      {arrow(x0 + 2 * step)}
      <g opacity={a(Ab, 3000)}>
        {Y(x0 + 3 * step - 10, 28, 8)}
        {Y(x0 + 3 * step + 6, 22, 8)}
        {Y(x0 + 3 * step + 8, 38, 7)}
      </g>
      <text x={x0 + 3 * step} y={58} style={lab}>
        {tr("항체", "Antibodies")}
      </text>
    </svg>
  );
}

export default function ImmuneView({ st, set, W, interactive }: ViewProps<ImmState>): ReactElement {
  const root = useRef<HTMLDivElement>(null);
  const boost = st.mode === "boost";
  const s = useMemo(
    () =>
      boost
        ? simulateImmune([
            { day: 0, kind: "antigen" },
            { day: st.day2, kind: "antigen" },
          ])
        : simulateImmune([
            { day: 0, kind: "antigen" },
            { day: st.day2, kind: "infection" },
          ]),
    [boost, st.day2],
  );
  const u = useMemo(() => (boost ? null : simulateImmune([{ day: st.day2, kind: "infection" }])), [boost, st.day2]);
  const [day, setDay] = useState(DAYS);
  const [play, setPlay] = useState(false);
  useTick(play, root, (dt) =>
    setDay((d) => {
      const n = d + dt * 8;
      if (n >= DAYS) {
        setPlay(false);
        return DAYS;
      }
      return n;
    }),
  );
  const k = Math.min(s.day.length - 1, Math.round(day * 10));
  const H = Math.round(Math.min(W * 0.6, 340));
  const pad = { l: 44, r: 12, t: 26, b: 34 };
  const sc = boost ? makeScale({ x: 0, y: 0, w: W, h: H }, pad, [0, DAYS], [0.1, 1e4], true) : makeScale({ x: 0, y: 0, w: W, h: H }, pad, [0, DAYS], [1, 1e8], true);
  const lineOf = (arr: Float64Array, upto: number, floor: number) => pathOf(Array.from(arr.subarray(0, upto + 1), (v, i) => [sc.x(s.day[i]!), sc.y(Math.max(floor, v))] as [number, number]));
  const full = s.day.length - 1;
  const p1 = peakIn(s, s.AG, 0, st.day2);
  const p2 = peakIn(s, s.AG, st.day2, DAYS);
  const pu = u ? peakIn(u, u.P, st.day2, DAYS).v : 0;
  const pv = peakIn(s, s.P, st.day2, DAYS).v;
  const yt = boost ? [0.1, 1, 10, 100, 1000, 10000] : [1, 100, 1e4, 1e6, 1e8];
  const fmt = (v: number) => (v >= 1000 ? `10${["⁰", "¹", "²", "³", "⁴", "⁵", "⁶", "⁷", "⁸"][Math.round(Math.log10(v))]}` : `${v}`);
  const mark = (d: number, label: string) => (
    <g key={label}>
      <line x1={sc.x(d)} x2={sc.x(d)} y1={sc.t} y2={sc.b} stroke={K.ink} strokeOpacity={0.35} strokeDasharray="3 3" />
      <text x={sc.x(d) + 4} y={sc.t + 10} style={{ fontSize: 11, fill: K.ink }}>
        {label}
      </text>
    </g>
  );
  return (
    <div ref={root}>
      <Strip s={s} k={k} W={W} />
      <svg width={W} height={H} role="img" aria-label={boost ? tr("항체 농도 그래프", "Antibody levels") : tr("병원체 양 그래프", "Pathogen load")} style={{ display: "block" }}>
        <Axes s={sc} xt={[0, 10, 20, 30, 40, 50, 60].map((v) => [v, `${v}`] as [number, string])} yt={yt.map((v) => [v, fmt(v)] as [number, string])} xName={tr("날", "days")} yName={boost ? tr("항체 농도 (상대값, 로그)", "Antibody level (relative, log)") : tr("병원체 양 (로그)", "Pathogen load (log)")} />
        {boost ? (
          <>
            {mark(0, tr("1차 노출", "1st exposure"))}
            {mark(st.day2, tr("2차 노출", "2nd exposure"))}
            <path d={lineOf(s.AM, full, 0.1)} fill="none" stroke={IGM} strokeOpacity={0.18} strokeWidth={2} />
            <path d={lineOf(s.AG, full, 0.1)} fill="none" stroke={IGG} strokeOpacity={0.18} strokeWidth={2} />
            <path d={lineOf(s.AM, k, 0.1)} fill="none" stroke={IGM} strokeWidth={2} />
            <path d={lineOf(s.AG, k, 0.1)} fill="none" stroke={IGG} strokeWidth={2.2} />
          </>
        ) : (
          <>
            <rect x={sc.l} width={sc.r - sc.l} y={sc.t} height={sc.y(SYMPTOM) - sc.t} fill={BUG} fillOpacity={0.05} />
            <line x1={sc.l} x2={sc.r} y1={sc.y(SYMPTOM)} y2={sc.y(SYMPTOM)} stroke={BUG} strokeOpacity={0.6} strokeDasharray="5 4" />
            <text x={sc.r - 4} y={sc.y(SYMPTOM) - 5} textAnchor="end" style={{ fontSize: 11, fill: BUG }}>
              {tr("증상이 나타나는 양", "Symptom threshold")}
            </text>
            {mark(0, tr("백신", "Vaccine"))}
            {mark(st.day2, tr("감염", "Infection"))}
            {u && <path d={pathOf(Array.from(u.P.subarray(0, k + 1), (v, i) => [sc.x(u.day[i]!), sc.y(Math.max(1, v))] as [number, number]))} fill="none" stroke={K.grey} strokeWidth={2} strokeDasharray="6 4" />}
            {k >= st.day2 * 10 && <path d={pathOf(Array.from(s.P.subarray(st.day2 * 10, k + 1), (v, i) => [sc.x(s.day[i + st.day2 * 10]!), sc.y(Math.max(1, v))] as [number, number]))} fill="none" stroke={BUG} strokeWidth={2.2} />}
            <path d={lineOf(s.AG, k, 1)} fill="none" stroke={IGG} strokeWidth={1.6} strokeOpacity={0.7} />
          </>
        )}
        <line x1={sc.x(day)} x2={sc.x(day)} y1={sc.t} y2={sc.b} stroke={K.ink} strokeOpacity={0.2} />
      </svg>
      {boost ? (
        <KeyRow
          items={[
            { color: IGM, label: "IgM" },
            { color: IGG, label: "IgG" },
          ]}
        />
      ) : (
        <KeyRow
          items={[
            { color: BUG, label: tr("병원체 (백신 맞음)", "Pathogen (vaccinated)") },
            { color: K.grey, label: tr("병원체 (안 맞음)", "Pathogen (unvaccinated)"), dash: true },
            { color: IGG, label: tr("IgG (백신 맞음)", "IgG (vaccinated)") },
          ]}
        />
      )}
      <Readout>
        {boost ? (
          <>
            {tr("IgG 최고 — 1차 ", "Peak IgG — primary ")}
            <Num>{p1.v.toFixed(0)}</Num> ({tr(`${p1.day.toFixed(0)}일째`, `day ${p1.day.toFixed(0)}`)}) · {tr("2차 ", "secondary ")}
            <Num color={IGG}>{p2.v.toFixed(0)}</Num> ({tr(`노출 뒤 ${(p2.day - st.day2).toFixed(0)}일`, `${(p2.day - st.day2).toFixed(0)} days after`)}) · <Num color={IGG}>×{(p2.v / Math.max(1e-9, p1.v)).toFixed(0)}</Num>
          </>
        ) : (
          <>
            {tr("병원체 최고 — 안 맞음 ", "Peak pathogen — unvaccinated ")}
            <Num>{sci(pu)}</Num> · {tr("맞음 ", "vaccinated ")}
            <Num color={BUG}>{sci(pv)}</Num> · {pv < SYMPTOM ? tr("증상 없이 지나감", "cleared without symptoms") : tr("증상 있음", "symptomatic")}
          </>
        )}
      </Readout>
      <Controls>
        <PlayBtn
          on={play}
          disabled={!interactive}
          onClick={() => {
            if (!play && day >= DAYS) setDay(0);
            setPlay(!play);
          }}
        />
      </Controls>
      <Pills
        value={st.mode}
        label={tr("보기", "View")}
        options={[
          { v: "boost", label: tr("1차·2차 반응", "Primary vs secondary") },
          { v: "vaccine", label: tr("백신 효과", "Vaccine effect") },
        ]}
        onChange={(v) => (set({ mode: v }, true, tr("보기 바꾸기", "Switch view")), setDay(0), setPlay(true))}
      />
      <SliderBox interactive={interactive} width={W}>
        <BSlide lw={84} label={boost ? tr("2차 노출", "2nd exposure") : tr("감염", "Infection")} name={boost ? tr("2차 노출 날", "Day of second exposure") : tr("감염된 날", "Day of infection")} value={st.day2} min={20} max={50} step={1} show={tr(`${st.day2}일째`, `day ${st.day2}`)} onSlide={(v, done) => set({ day2: Math.round(v) }, done, boost ? tr("2차 노출 날", "Second exposure day") : tr("감염된 날", "Infection day"))} />
      </SliderBox>
      <Note>
        {tr(
          "처음 만난 항원에는 맞는 B 세포가 아주 적어 늘어나는 데 1주쯤 걸리고(1차 반응), IgM이 먼저 나온다. 이때 기억 세포가 남아 같은 항원을 다시 만나면 2~3일 만에 훨씬 많은 IgG가 나온다(2차 반응). 백신은 병을 일으키지 않는 항원으로 1차 반응을 미리 겪게 해, 진짜 병원체가 들어오면 증상이 나타나기 전에 없앤다.",
          "On first meeting an antigen only a few matching B cells exist, so it takes about a week for them to multiply (primary response) and IgM comes first. Memory cells are left behind, so a second meeting brings far more IgG within 2–3 days (secondary response). A vaccine gives a harmless antigen so the primary response happens in advance; when the real pathogen arrives it is cleared before symptoms appear.",
        )}
      </Note>
    </div>
  );
}

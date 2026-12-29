import { useMemo, useRef, useState, type ReactElement } from "react";
import { tr } from "../../../../i18n";
import { Axes, Controls, K, KeyRow, makeScale, narrow, Note, Num, pathOf, Pills, PlayBtn, Readout, useTick, type ViewProps } from "../kit";
import { GLU, simulateGlucose } from "./glucose";
import type { GluState } from "./state";

/**
 * 혈당 조절 — 식사·단식·운동 상황에서 인슐린과 글루카곤이 혈당을 70–140 mg/dL 안으로 되돌리는 음성 피드백.
 * 왼쪽 그림(이자 β·α세포, 간 글리코젠, 근육)이 오른쪽 그래프의 시각(세로선)을 따라 움직인다. 계산은 glucose.ts.
 */

const INS = K.blue;
const GCG = K.orange;
const SUGAR = K.red;
const MAXT = 300;
const nw = { whiteSpace: "nowrap" } as const;

function Organs({ G, I, Gn, glyc, liver, uptake, size }: { G: number; I: number; Gn: number; glyc: number; liver: number; uptake: number; size: number }): ReactElement {
  const iA = Math.min(1, I / 80);
  const gA = Math.min(1, Gn / 150);
  const dots = Math.round(Math.min(40, G / 7));
  const arrow = (x1: number, y1: number, x2: number, y2: number, w: number, c: string) =>
    w > 0.3 ? (
      <g stroke={c} fill={c}>
        <line x1={x1} y1={y1} x2={x2} y2={y2} strokeWidth={w} strokeLinecap="round" />
        <path d={`M${x2},${y2} l${-5 - w},${y2 > y1 ? -7 - w : 7 + w} l${10 + 2 * w},0 Z`} stroke="none" />
      </g>
    ) : null;
  const t = { fontSize: 10.5, fill: K.ink, textAnchor: "middle" as const };
  return (
    <svg width={size} height={(size * 200) / 220} viewBox="0 0 220 200" role="img" aria-label={tr("이자 · 간 · 근육", "Pancreas, liver and muscle")} style={{ display: "block" }}>
      {/* 혈관 */}
      <rect x={6} y={14} width={208} height={34} rx={17} fill="#FBE4E4" stroke="#E9B4B4" />
      {Array.from({ length: dots }, (_, i) => (
        <circle key={i} cx={18 + ((i * 71) % 186)} cy={22 + ((i * 13) % 19)} r={3} fill={SUGAR} fillOpacity={0.75} />
      ))}
      <text x={110} y={10} style={t}>
        {tr("혈액 속 포도당", "Glucose in blood")}
      </text>
      {/* 이자 */}
      <path d="M 14 150 C 20 120, 70 118, 80 134 C 88 146, 60 170, 30 168 C 18 166, 12 160, 14 150 Z" fill="#F6E7C8" stroke="#D7BD8A" />
      {[0, 1, 2, 3].map((k) => (
        <circle key={`b${k}`} cx={30 + k * 11} cy={143 + (k % 2) * 6} r={4} fill={INS} fillOpacity={0.25 + 0.75 * iA} />
      ))}
      {[0, 1, 2].map((k) => (
        <circle key={`a${k}`} cx={36 + k * 12} cy={157 - (k % 2) * 3} r={3.4} fill={GCG} fillOpacity={0.25 + 0.75 * gA} />
      ))}
      <text x={46} y={186} style={t}>
        {tr("이자", "Pancreas")}
      </text>
      {arrow(40, 118, 40, 54, 1 + 5 * iA, INS)}
      {arrow(62, 120, 62, 54, 1 + 5 * gA, GCG)}
      {/* 간 */}
      <path d="M 92 128 C 100 100, 160 98, 158 120 C 156 150, 120 170, 100 160 C 90 154, 88 140, 92 128 Z" fill="#E4C1B4" stroke="#B98371" />
      <rect x={110} y={118} width={30} height={30} rx={3} fill="#fff" stroke="#B98371" />
      <rect x={110} y={148 - 30 * Math.min(1, glyc / 1.6)} width={30} height={30 * Math.min(1, glyc / 1.6)} rx={3} fill={K.brown} fillOpacity={0.55} />
      <text x={125} y={186} style={t}>
        {tr("간 (글리코젠)", "Liver")}
      </text>
      {liver > 0.02 ? arrow(118, 104, 118, 54, Math.min(6, 1 + liver * 5), SUGAR) : liver < -0.02 ? arrow(132, 54, 132, 104, Math.min(6, 1 - liver * 5), SUGAR) : null}
      {/* 근육 */}
      <rect x={168} y={108} width={44} height={56} rx={10} fill="#EFC3C3" stroke="#C88" />
      {[0, 1, 2, 3].map((k) => (
        <line key={k} x1={172} x2={208} y1={118 + k * 12} y2={118 + k * 12} stroke="#C88" />
      ))}
      <text x={190} y={186} style={t}>
        {tr("근육·지방", "Muscle")}
      </text>
      {arrow(190, 54, 190, 102, Math.min(7, 0.5 + uptake * 3), SUGAR)}
    </svg>
  );
}

export default function GlucoseView({ st, set, W, interactive }: ViewProps<GluState>): ReactElement {
  const root = useRef<HTMLDivElement>(null);
  const sim = useMemo(() => simulateGlucose(st.sc, st.cond), [st.sc, st.cond]);
  const [t, setT] = useState(MAXT);
  const [play, setPlay] = useState(false);
  useTick(play, root, (dt) =>
    setT((x) => {
      const n = x + dt * 30;
      if (n >= MAXT) {
        setPlay(false);
        return MAXT;
      }
      return n;
    }),
  );
  const nar = narrow(W);
  const picW = nar ? Math.min(240, W * 0.7) : 220;
  const GW = nar ? W : W - picW - 10;
  const GH = nar ? 310 : 300;
  const gTop = Math.max(200, Math.ceil((sim.peak + 20) / 50) * 50);
  const sG = makeScale({ x: 0, y: 0, w: GW, h: GH * 0.64 }, { l: 38, r: 10, t: 18, b: 8 }, [0, MAXT], [40, gTop]);
  const sH = makeScale({ x: 0, y: GH * 0.64, w: GW, h: GH * 0.36 }, { l: 38, r: 10, t: 16, b: 32 }, [0, MAXT], [0, 1]);
  const iMax = Math.max(60, ...sim.I);
  const gnMax = Math.max(150, ...sim.Gn);
  const k = Math.min(MAXT, Math.max(0, Math.round(t)));
  const cut = (arr: Float64Array, f: (v: number) => number) => pathOf(Array.from(arr.subarray(0, k + 1), (v, i) => [sG.x(i), f(v)] as [number, number]));
  const ghost = (arr: Float64Array, f: (v: number) => number) => pathOf(Array.from(arr, (v, i) => [sG.x(i), f(v)] as [number, number]));
  const yG = (v: number) => sG.y(Math.min(gTop, v));
  const yI = (v: number) => sH.y(v / iMax);
  const yN = (v: number) => sH.y(v / gnMax);
  const ev = st.sc === "meal" ? { at: 0, label: tr("식사", "Meal") } : st.sc === "exercise" ? { at: 30, to: 90, label: tr("운동", "Exercise") } : null;
  const g = sim.G[k]!;
  const state = g > 140 ? tr("높음", "high") : g < 70 ? tr("낮음", "low") : tr("정상 범위", "normal range");
  return (
    <div ref={root}>
      <div style={{ display: "flex", flexDirection: nar ? "column" : "row", alignItems: "center", gap: 10 }}>
        <Organs G={g} I={sim.I[k]!} Gn={sim.Gn[k]!} glyc={sim.glyc[k]!} liver={sim.liver[k]!} uptake={sim.uptake[k]!} size={picW} />
        <svg width={GW} height={GH} role="img" aria-label={tr("혈당 · 인슐린 · 글루카곤 그래프", "Glucose, insulin and glucagon over time")} style={{ display: "block" }}>
          <rect x={sG.l} width={sG.r - sG.l} y={sG.y(140)} height={sG.y(70) - sG.y(140)} fill={K.green} fillOpacity={0.08} />
          {ev && "to" in ev && ev.to ? <rect x={sG.x(ev.at)} width={sG.x(ev.to) - sG.x(ev.at)} y={sG.t} height={sH.b - sG.t} fill={K.sky} fillOpacity={0.08} /> : null}
          {ev ? (
            <text x={sG.x(ev.at) + 4} y={sG.t + 10} style={{ fontSize: 11, fill: K.sky }}>
              {ev.label}
            </text>
          ) : null}
          <Axes s={sG} xt={[]} yt={[70, 140, ...(gTop >= 250 ? [250] : [])].map((v) => [v, `${v}`] as [number, string])} yName={tr("혈당 (mg/dL)", "Glucose (mg/dL)")} />
          <path d={ghost(sim.G, yG)} fill="none" stroke={SUGAR} strokeOpacity={0.18} strokeWidth={2} />
          <path d={cut(sim.G, yG)} fill="none" stroke={SUGAR} strokeWidth={2.2} />
          <Axes s={sH} xt={[0, 60, 120, 180, 240, 300].map((v) => [v, `${v}`] as [number, string])} yt={[]} grid={false} xName={tr("분", "min")} />
          <text x={sH.l + 4} y={sH.t - 3} style={{ fontSize: 11, fill: K.ink }}>
            {tr("호르몬 (상대값)", "Hormones (relative)")}
          </text>
          <path d={ghost(sim.I, yI)} fill="none" stroke={INS} strokeOpacity={0.18} strokeWidth={1.6} />
          <path d={cut(sim.I, yI)} fill="none" stroke={INS} strokeWidth={1.8} />
          <path d={ghost(sim.Gn, yN)} fill="none" stroke={GCG} strokeOpacity={0.18} strokeWidth={1.6} />
          <path d={cut(sim.Gn, yN)} fill="none" stroke={GCG} strokeWidth={1.8} />
          <line x1={sG.x(k)} x2={sG.x(k)} y1={sG.t} y2={sH.b} stroke={K.ink} strokeOpacity={0.4} strokeDasharray="3 3" />
          <circle cx={sG.x(k)} cy={yG(g)} r={4} fill={SUGAR} />
        </svg>
      </div>
      <KeyRow
        items={[
          { color: SUGAR, label: tr("혈당", "Glucose") },
          { color: INS, label: tr("인슐린 (β세포)", "Insulin (β cells)") },
          { color: GCG, label: tr("글루카곤 (α세포)", "Glucagon (α cells)") },
          { color: K.green, label: tr("정상 70–140", "Normal 70–140"), dot: true },
        ]}
      />
      <Readout>
        <span style={nw}>
          <Num>{k}</Num>
          {tr("분 · 혈당 ", " min · glucose ")}
          <Num color={SUGAR}>{g.toFixed(0)}</Num> mg/dL ({state})
        </span>{" "}
        ·{" "}
        <span style={nw}>
          {tr("인슐린 ", "insulin ")}
          <Num color={INS}>{sim.I[k]!.toFixed(0)}</Num> µU/mL
        </span>{" "}
        ·{" "}
        <span style={nw}>
          {tr("글루카곤 ", "glucagon ")}
          <Num color={GCG}>{sim.Gn[k]!.toFixed(0)}</Num> pg/mL
        </span>
      </Readout>
      <Controls>
        <PlayBtn
          on={play}
          disabled={!interactive}
          onClick={() => {
            if (!play && t >= MAXT) setT(0);
            setPlay(!play);
          }}
        />
      </Controls>
      <Pills
        value={st.sc}
        label={tr("상황", "Situation")}
        options={[
          { v: "meal", label: tr("식사", "Meal") },
          { v: "fast", label: tr("단식", "Fasting") },
          { v: "exercise", label: tr("운동", "Exercise") },
        ]}
        onChange={(v) => (set({ sc: v }, true, tr("상황 바꾸기", "Change situation")), setT(0), setPlay(true))}
      />
      <Pills
        value={st.cond}
        label={tr("몸 상태", "Condition")}
        options={[
          { v: "normal", label: tr("정상", "Healthy") },
          { v: "t1", label: tr("1형 당뇨", "Type 1 diabetes") },
          { v: "t2", label: tr("2형 당뇨", "Type 2 diabetes") },
        ]}
        onChange={(v) => (set({ cond: v }, true, tr("몸 상태 바꾸기", "Change condition")), setT(0), setPlay(true))}
      />
      <Note>
        {tr(
          `혈당이 오르면 이자 β세포가 인슐린을 내 근육·지방 세포가 포도당을 받아들이고 간이 글리코젠으로 저장한다. 혈당이 내리면 α세포가 글루카곤을 내 간이 글리코젠을 분해해 포도당을 내보낸다 — 결과가 원인을 되돌리는 음성 피드백. 1형 당뇨는 β세포가 파괴되어 인슐린이 거의 없고, 2형은 세포가 인슐린에 둔해진다(인슐린 저항성). 공복 기준 ${GLU.Gb} mg/dL.`,
          `When glucose rises, β cells in the pancreas release insulin: muscle and fat take up glucose and the liver stores it as glycogen. When it falls, α cells release glucagon and the liver breaks glycogen down and releases glucose — negative feedback, where the response undoes the change. In type 1 diabetes the β cells are destroyed so there is almost no insulin; in type 2 the cells respond poorly to insulin (insulin resistance). Fasting baseline ${GLU.Gb} mg/dL.`,
        )}
      </Note>
    </div>
  );
}

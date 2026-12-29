import { useMemo, useRef, useState, type ReactElement } from "react";
import { tr } from "../../../../i18n";
import { Axes, Controls, K, KeyRow, makeScale, narrow, Note, Num, pathOf, Pills, PlayBtn, Readout, SliderBox, useTick, type ViewProps } from "../kit";
import { ecg, emaxAt, HEART_PARAMS, phaseAt, sampleAt, simulateHeart, type HeartCycle, type Phase } from "./heart";
import { BSlide } from "./ui";
import type { HeartState } from "./state";

/**
 * 심장 박동 주기 — 왼쪽: 네 개의 방과 판막이 뛰는 그림, 오른쪽: Wiggers 도표(압력·부피·심전도) 또는 P–V 고리.
 * 계산은 heart.ts (시간에 따라 변하는 탄성 모형). 재생 시각은 앱 안에만 (기록하지 않는다).
 */

const RED = "#D94848";
const VEIN = "#5B6FD6";
const PHASE_FILL: Record<Phase, string> = { fill: "#E8F1FD", ivc: "#FDF0E6", eject: "#FDE8E8", ivr: "#F1ECFD" };
const phaseName = (p: Phase) =>
  ({ fill: tr("충만기", "Filling"), ivc: tr("등용적 수축", "Isovolumic contraction"), eject: tr("박출기", "Ejection"), ivr: tr("등용적 이완", "Isovolumic relaxation") })[p];

const wigT = (tt: number, c: HeartCycle) => {
  const t0 = c.atrial - 0.08 - c.tc;
  return tt >= t0 + c.tc ? tt - c.tc : tt;
};

/** 심장 그림 (viewBox 200×230) */
function HeartPic({ c, t, size }: { c: HeartCycle; t: number; size: number }): ReactElement {
  const v = sampleAt(c.vlv, t, c);
  const va = sampleAt(c.vla, t, c);
  let vaMin = Infinity;
  let vaMax = 0;
  for (const x of c.vla) {
    vaMin = Math.min(vaMin, x);
    vaMax = Math.max(vaMax, x);
  }
  const sv = 0.78 + 0.22 * ((v - c.esv) / Math.max(1, c.edv - c.esv));
  const sa = 0.8 + 0.2 * ((va - vaMin) / Math.max(1, vaMax - vaMin));
  const ph = phaseAt(t, c);
  const s = ((t % c.tc) + c.tc) % c.tc;
  const mitralOpen = c.mitral[Math.floor((s / c.tc) * c.mitral.length) % c.mitral.length] === 1;
  const aorticOpen = c.aortic[Math.floor((s / c.tc) * c.aortic.length) % c.aortic.length] === 1;
  // 두 판막 한 쌍: 열리면 아래로 늘어지고 닫히면 가로로 맞닿는다
  const leaflets = (x: number, y: number, open: boolean, color: string, down = true) => {
    const d = down ? 1 : -1;
    const a = open ? 1.25 : 0.12;
    const L = 11;
    return (
      <g stroke={color} strokeWidth={2.4} strokeLinecap="round">
        <line x1={x - 11} y1={y} x2={x - 11 + Math.cos(a) * L} y2={y + d * Math.sin(a) * L} />
        <line x1={x + 11} y1={y} x2={x + 11 - Math.cos(a) * L} y2={y + d * Math.sin(a) * L} />
      </g>
    );
  };
  const label = { fontSize: 10.5, fill: "#fff", fontWeight: 600, textAnchor: "middle" as const, pointerEvents: "none" as const };
  return (
    <svg width={size} height={(size * 230) / 200} viewBox="0 0 200 230" role="img" aria-label={tr("뛰고 있는 심장 단면", "Beating heart cross-section")} style={{ display: "block" }}>
      {/* 큰 혈관 */}
      <path d="M 118 104 C 116 70, 108 40, 120 22 C 134 4, 168 8, 172 34 L 172 60" fill="none" stroke={RED} strokeOpacity={0.85} strokeWidth={15} strokeLinecap="round" />
      <path d="M 84 106 C 86 76, 92 54, 78 36 C 66 22, 40 26, 30 36" fill="none" stroke={VEIN} strokeOpacity={0.85} strokeWidth={13} strokeLinecap="round" />
      <path d="M 40 40 L 40 64" fill="none" stroke={VEIN} strokeOpacity={0.55} strokeWidth={12} strokeLinecap="round" />
      {/* 심방 */}
      <ellipse cx={60} cy={78} rx={30 * sa} ry={23 * sa} fill={VEIN} fillOpacity={0.82} />
      <ellipse cx={140} cy={76} rx={30 * sa} ry={23 * sa} fill={RED} fillOpacity={0.82} />
      {/* 심실 (벽 + 속) */}
      <path d="M 100 104 C 60 100, 30 120, 40 160 C 50 196, 86 214, 102 222 C 122 212, 168 196, 172 156 C 176 118, 140 100, 100 104 Z" fill="#F4D3CF" stroke="#C98B85" strokeWidth={1} />
      <ellipse cx={70} cy={150} rx={24 * sv} ry={36 * sv} transform="rotate(-16 70 150)" fill={VEIN} fillOpacity={0.85} />
      <ellipse cx={132} cy={152} rx={26 * sv} ry={44 * sv} transform="rotate(14 132 152)" fill={RED} fillOpacity={0.88} />
      {/* 판막: 방실판(삼첨판·승모판)은 심방 아래, 반달판(폐동맥판·대동맥판)은 심실 출구 */}
      {leaflets(62, 101, mitralOpen, "#3A3A3A")}
      {leaflets(140, 99, mitralOpen, "#3A3A3A")}
      {leaflets(84, 108, aorticOpen, "#3A3A3A", false)}
      {leaflets(118, 106, aorticOpen, "#3A3A3A", false)}
      <text x={60} y={82} style={label}>
        {tr("우심방", "RA")}
      </text>
      <text x={140} y={80} style={label}>
        {tr("좌심방", "LA")}
      </text>
      <text x={68} y={156} style={label}>
        {tr("우심실", "RV")}
      </text>
      <text x={133} y={158} style={label}>
        {tr("좌심실", "LV")}
      </text>
      <text x={100} y={228} textAnchor="middle" style={{ fontSize: 10.5, fill: K.ink }}>
        {phaseName(ph)}
      </text>
    </svg>
  );
}

export default function HeartView({ st, set, W, interactive }: ViewProps<HeartState>): ReactElement {
  const root = useRef<HTMLDivElement>(null);
  const c = useMemo(() => simulateHeart(st.hr), [st.hr]);
  const [play, setPlay] = useState(true);
  const [t, setT] = useState(0.05);
  // 실제 시간의 0.35배로 천천히
  useTick(play, root, (dt) => setT((x) => (x + dt * 0.35) % c.tc));
  const nar = narrow(W);
  const picW = nar ? Math.min(220, W * 0.62) : 230;
  const GW = nar ? W : W - picW - 8;
  const GH = st.view === "pv" ? Math.round(Math.min(GW * 0.78, 300)) : nar ? 330 : 300;
  const tt = ((t % c.tc) + c.tc) % c.tc;
  // Wiggers 창 안의 시각 (창이 음수 시각에서 시작)
  const tw = wigT(tt, c);

  const wig = useMemo(() => {
    if (st.view !== "wiggers") return null;
    const pad = { l: 38, r: 20, t: 16, b: 4 };
    const hP = GH * 0.5;
    const hV = GH * 0.24;
    const hE = GH * 0.26;
    // 창은 P파 조금 앞에서 시작해 한 주기 (QRS = 0 s가 왼쪽 가까이 온다)
    const t0 = c.atrial - 0.08 - c.tc;
    const t1 = t0 + c.tc;
    const sP = makeScale({ x: 0, y: 0, w: GW, h: hP }, pad, [t0, t1], [0, 150]);
    const sV = makeScale({ x: 0, y: hP, w: GW, h: hV }, { ...pad, t: 12 }, [t0, t1], [Math.floor(c.esv / 10) * 10 - 10, Math.ceil(c.edv / 10) * 10 + 10]);
    const sE = makeScale({ x: 0, y: hP + hV, w: GW, h: hE }, { ...pad, t: 12, b: 18 }, [t0, t1], [-0.4, 1.2]);
    const M = 360;
    const xs = Array.from({ length: M + 1 }, (_, i) => t0 + (i / M) * c.tc);
    const line = (s: typeof sP, arr: Float64Array) => pathOf(xs.map((x) => [s.x(x), s.y(sampleAt(arr, x, c))] as [number, number]));
    const ecgPts = xs.map((x) => [sE.x(x), sE.y(ecg(x, c))] as [number, number]);
    // 단계 띠
    const bands: Array<{ a: number; b: number; p: Phase }> = [];
    let cur = phaseAt(t0, c);
    let a0 = t0;
    for (let i = 1; i <= M; i++) {
      const x = xs[i]!;
      const p = i === M ? null : phaseAt(x, c);
      if (p !== cur) {
        bands.push({ a: a0, b: x, p: cur });
        if (p) cur = p;
        a0 = x;
      }
    }
    return { sP, sV, sE, t0, t1, ao: line(sP, c.pao), lv: line(sP, c.plv), la: line(sP, c.pla), vol: line(sV, c.vlv), ecg: pathOf(ecgPts), bands, hP, hV };
  }, [st.view, c, GW, GH]);

  const pv = useMemo(() => {
    if (st.view !== "pv") return null;
    const s = makeScale({ x: 0, y: 0, w: GW, h: GH }, { l: 40, r: 12, t: 18, b: 34 }, [0, 170], [0, 160]);
    const loop = pathOf(Array.from(c.vlv, (v, i) => [s.x(v), s.y(c.plv[i]!)] as [number, number])) + "Z";
    const em = emaxAt(c.hr);
    const v0 = HEART_PARAMS.v0;
    const vTop = Math.min(170, v0 + 160 / em);
    const espvr = pathOf([
      [s.x(v0), s.y(0)],
      [s.x(vTop), s.y(em * (vTop - v0))],
    ]);
    const edpvr = pathOf([
      [s.x(v0), s.y(0)],
      [s.x(170), s.y(HEART_PARAMS.emin * (170 - v0))],
    ]);
    const at = (time: number): [number, number] => [s.x(sampleAt(c.vlv, time, c)), s.y(sampleAt(c.plv, time, c))];
    return { s, loop, espvr, edpvr, A: at(c.ev.mc), B: at(c.ev.ao), C: at(c.ev.ac), D: at(c.ev.mo) };
  }, [st.view, c, GW, GH]);

  const small = { fontSize: 11, fill: K.ink };
  const graph =
    st.view === "wiggers" && wig ? (
      <svg width={GW} height={GH} role="img" aria-label={tr("Wiggers 도표", "Wiggers diagram")} style={{ display: "block" }}>
        {wig.bands.map((b, i) => (
          <rect key={i} x={wig.sP.x(b.a)} y={0} width={Math.max(0, wig.sP.x(b.b) - wig.sP.x(b.a))} height={GH - 18} fill={PHASE_FILL[b.p]} />
        ))}
        <Axes s={wig.sP} xt={[]} yt={[0, 40, 80, 120].map((v) => [v, `${v}`] as [number, string])} yName="mmHg" />
        <path d={wig.ao} fill="none" stroke={RED} strokeWidth={1.8} />
        <path d={wig.lv} fill="none" stroke={K.blue} strokeWidth={1.8} />
        <path d={wig.la} fill="none" stroke={K.orange} strokeWidth={1.6} />
        <Axes s={wig.sV} xt={[]} yt={[Math.round(c.esv), Math.round(c.edv)].map((v) => [v, `${v}`] as [number, string])} grid={false} />
        <text x={wig.sV.l + 4} y={wig.sV.t - 2} style={small}>
          {tr("좌심실 부피 (mL)", "LV volume (mL)")}
        </text>
        <path d={wig.vol} fill="none" stroke={K.purple} strokeWidth={1.8} />
        <Axes s={wig.sE} xt={[0, wig.t1].map((v) => [v, `${v.toFixed(2)} s`] as [number, string])} yt={[]} grid={false} />
        <text x={wig.sE.l + 4} y={wig.sE.t - 2} style={small}>
          {tr("심전도", "ECG")}
        </text>
        <path d={wig.ecg} fill="none" stroke={K.ink} strokeWidth={1.3} />
        <line x1={wig.sP.x(tw)} x2={wig.sP.x(tw)} y1={4} y2={wig.sE.b} stroke={K.ink} strokeOpacity={0.55} strokeDasharray="3 3" />
        <circle cx={wig.sP.x(tw)} cy={wig.sP.y(sampleAt(c.plv, tt, c))} r={3.5} fill={K.blue} />
        <circle cx={wig.sP.x(tw)} cy={wig.sV.y(sampleAt(c.vlv, tt, c))} r={3.5} fill={K.purple} />
      </svg>
    ) : pv ? (
      <svg width={GW} height={GH} role="img" aria-label={tr("압력–부피 고리", "Pressure–volume loop")} style={{ display: "block" }}>
        <Axes s={pv.s} xt={[0, 50, 100, 150].map((v) => [v, `${v}`] as [number, string])} yt={[0, 40, 80, 120, 160].map((v) => [v, `${v}`] as [number, string])} xName={tr("좌심실 부피 (mL)", "LV volume (mL)")} yName={tr("압력 (mmHg)", "Pressure (mmHg)")} />
        <path d={pv.espvr} stroke={K.grey} strokeDasharray="5 4" strokeWidth={1.2} fill="none" />
        <path d={pv.edpvr} stroke={K.grey} strokeDasharray="2 3" strokeWidth={1.2} fill="none" />
        <path d={pv.loop} fill={K.blue} fillOpacity={0.08} stroke={K.blue} strokeWidth={2} />
        {(
          [
            [pv.A, "①"],
            [pv.B, "②"],
            [pv.C, "③"],
            [pv.D, "④"],
          ] as Array<[[number, number], string]>
        ).map(([p, l], i) => (
          <g key={i}>
            <circle cx={p[0]} cy={p[1]} r={3} fill={K.ink} />
            <text x={p[0] + (i === 0 || i === 1 ? 6 : -6)} y={p[1] + (i === 1 || i === 2 ? -6 : 14)} textAnchor={i === 0 || i === 1 ? "start" : "end"} style={{ fontSize: 12, fill: K.ink }}>
              {l}
            </text>
          </g>
        ))}
        <circle cx={pv.s.x(sampleAt(c.vlv, tt, c))} cy={pv.s.y(sampleAt(c.plv, tt, c))} r={5} fill={K.orange} stroke="#fff" strokeWidth={1.5} />
      </svg>
    ) : null;

  return (
    <div ref={root}>
      <div style={{ display: "flex", flexDirection: nar ? "column" : "row", alignItems: "center", gap: 8 }}>
        <HeartPic c={c} t={tt} size={picW} />
        {graph}
      </div>
      {st.view === "wiggers" ? (
        <KeyRow
          items={[
            { color: RED, label: tr("대동맥압", "Aortic") },
            { color: K.blue, label: tr("좌심실압", "LV") },
            { color: K.orange, label: tr("좌심방압", "LA") },
            ...(["fill", "ivc", "eject", "ivr"] as Phase[]).map((p) => ({ color: PHASE_FILL[p], label: phaseName(p), dot: true })),
          ]}
        />
      ) : (
        <KeyRow
          items={[
            { color: K.ink, label: tr("① 승모판 닫힘", "① Mitral closes"), dot: true },
            { color: K.ink, label: tr("② 대동맥판 열림", "② Aortic opens"), dot: true },
            { color: K.ink, label: tr("③ 대동맥판 닫힘", "③ Aortic closes"), dot: true },
            { color: K.ink, label: tr("④ 승모판 열림", "④ Mitral opens"), dot: true },
            { color: K.grey, label: tr("수축기 끝 압력–부피 관계", "End-systolic P–V line"), dash: true },
          ]}
        />
      )}
      <Readout>
        {tr("박출량 ", "Stroke volume ")}
        <Num>{c.sv.toFixed(0)}</Num> mL · {tr("박출률 ", "Ejection fraction ")}
        <Num>{(c.ef * 100).toFixed(0)}</Num>% · {tr("심박출량 ", "Cardiac output ")}
        <Num>{c.co.toFixed(1)}</Num> L/min · {tr("혈압 ", "BP ")}
        <Num>
          {c.sys.toFixed(0)}/{c.dia.toFixed(0)}
        </Num>
      </Readout>
      <Controls>
        <PlayBtn on={play} onClick={() => setPlay(!play)} disabled={!interactive} />
      </Controls>
      <Pills
        value={st.view}
        label={tr("그래프", "Graph")}
        options={[
          { v: "wiggers", label: tr("Wiggers 도표", "Wiggers diagram") },
          { v: "pv", label: tr("P–V 고리", "P–V loop") },
        ]}
        onChange={(v) => set({ view: v }, true, tr("그래프 바꾸기", "Switch graph"))}
      />
      <SliderBox interactive={interactive} width={W}>
        <BSlide label={tr("심박", "HR")} name={tr("심박수", "Heart rate")} value={st.hr} min={50} max={180} step={1} show={`${st.hr} bpm`} onSlide={(v, done) => set({ hr: Math.round(v) }, done, tr("심박수", "Heart rate"))} />
      </SliderBox>
      <Note>
        {tr(
          "심실이 수축하기 시작하면 압력이 심방보다 높아져 승모판이 닫히고, 대동맥압을 넘을 때까지 부피가 그대로인 '등용적 수축'이 이어진다. 대동맥판이 열리면 피가 나가고(박출), 닫힌 뒤 다시 부피가 그대로인 채 압력이 떨어진다(등용적 이완). 심전도의 P파는 심방, QRS는 심실의 탈분극, T파는 심실의 재분극이다. P–V 고리의 넓이는 한 번 뛸 때 심실이 한 일이다.",
          "When the ventricle starts to contract its pressure rises above the atrium and the mitral valve shuts; volume then stays fixed (isovolumic contraction) until the pressure beats the aorta. The aortic valve opens and blood leaves (ejection); once it closes, pressure falls at fixed volume (isovolumic relaxation). On the ECG the P wave is atrial depolarisation, QRS ventricular depolarisation and T ventricular repolarisation. The area inside the P–V loop is the work done in one beat.",
        )}
      </Note>
    </div>
  );
}

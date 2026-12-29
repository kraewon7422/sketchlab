import { useMemo, useRef, useState, type ReactElement } from "react";
import { getLang, tr } from "../../../../i18n";
import { Axes, Controls, FONT, K, makeScale, narrow, Note, Num, PlayBtn, Readout, Slide, SliderBox, useTick, type ViewProps } from "../kit";
import { carbonPath, GTC_PER_PPM } from "./cycles";
import { ArrowDef, bez, Flow, type Pt } from "./flow";
import type { CarbonState } from "./state";

/** 탄소 순환 — 흐르는 그림 + 100년 대기 CO₂ (4상자 모형, cycles.ts) */

interface Arrow {
  id: string;
  ko: string;
  en: string;
  a: Pt;
  c: Pt;
  b: Pt;
  flux: number;
  color: string;
  /** 이름 자리 (곡선 위 0..1) — 이웃 이름과 겹치지 않게 높이를 엇갈린다 */
  lt: number;
}

const COLORS: string[] = [K.green, K.grey, K.gold, K.brown, K.red, K.ink, K.sky, K.blue];

export default function CarbonView({ st, set, W, interactive }: ViewProps<CarbonState>): ReactElement {
  const root = useRef<HTMLDivElement>(null);
  const nar = narrow(W);
  const H = Math.round(nar ? W * 1.15 : Math.min(W * 0.56, 430));
  const en = getLang() === "en";
  const [play, setPlay] = useState(true);
  const [ph, setPh] = useState(0);
  useTick(play, root, (dt) => setPh((p) => (p + dt) % 1000));
  const P = (x: number, y: number): Pt => [x * W, y * H];

  const ground = 0.56;
  const seaX = 0.62;
  // IPCC AR6 WG1 Fig. 5.12 어림값 (GtC/년)
  const arrows: Arrow[] = [
    { id: "ps", ko: "광합성", en: "Photosynthesis", a: P(0.17, 0.15), c: P(0.05, 0.3), b: P(0.12, 0.42), flux: 120, color: K.green, lt: 0.5 },
    { id: "defor", ko: "산림 파괴", en: "Deforestation", a: P(0.05, 0.44), c: P(0.0, 0.3), b: P(0.06, 0.14), flux: st.defor, color: K.red, lt: 0.85 },
    { id: "resp", ko: "호흡", en: "Respiration", a: P(0.25, 0.42), c: P(0.31, 0.3), b: P(0.28, 0.14), flux: 60, color: K.grey, lt: 0.62 },
    { id: "litter", ko: "낙엽·사체", en: "Litter", a: P(0.17, 0.53), c: P(0.15, 0.62), b: P(0.22, 0.68), flux: 60, color: K.brown, lt: 0.5 },
    { id: "decomp", ko: "분해", en: "Decay", a: P(0.33, 0.68), c: P(0.46, 0.5), b: P(0.4, 0.14), flux: 60, color: K.brown, lt: 0.62 },
    { id: "fossil", ko: "화석 연료", en: "Fossil fuels", a: P(0.5, 0.8), c: P(0.58, 0.45), b: P(0.52, 0.14), flux: st.fossil, color: K.ink, lt: 0.66 },
    { id: "oin", ko: "바다 흡수", en: "Ocean uptake", a: P(0.7, 0.14), c: P(0.66, 0.4), b: P(0.73, ground + 0.05), flux: 80, color: K.sky, lt: 0.2 },
    { id: "oout", ko: "바다 방출", en: "Outgassing", a: P(0.89, ground + 0.05), c: P(0.96, 0.4), b: P(0.9, 0.14), flux: 78, color: K.sky, lt: 0.42 },
    { id: "deep", ko: "심층으로", en: "To deep sea", a: P(0.8, ground + 0.12), c: P(0.84, 0.76), b: P(0.8, 0.88), flux: 90, color: K.blue, lt: 0.5 },
  ];
  const label = (ar: Arrow) => {
    const [x, y] = bez(ar.a, ar.c, ar.b, ar.lt);
    const txt = `${en ? ar.en : ar.ko} ${ar.flux >= 10 ? ar.flux.toFixed(0) : ar.flux.toFixed(1)}`;
    const fw = nar ? 5.6 : 6.2;
    const half = (txt.length * fw) / 2 + 5;
    const cx = Math.max(half + 2, Math.min(W - half - 2, x));
    return (
      <g key={`l${ar.id}`}>
        <rect x={cx - half} y={y - 9} width={half * 2} height={17} rx={8.5} fill="#fff" fillOpacity={0.88} />
        <text x={cx} y={y + 3.5} textAnchor="middle" style={{ fontSize: nar ? 10 : 11, fill: ar.color === K.grey ? K.ink : ar.color, fontFamily: FONT }}>
          {txt}
        </text>
      </g>
    );
  };

  // 100년 상자 모형
  const path = useMemo(() => carbonPath(100, st.fossil, st.defor), [st.fossil, st.defor]);
  const keep = useMemo(() => carbonPath(100, 9.5, 1.1), []);
  const zero = useMemo(() => carbonPath(100, 0, 0), []);
  const gH = nar ? 170 : 150;
  const yMax = Math.max(700, ...path) * 1.02;
  const gs = makeScale({ x: 0, y: 0, w: W, h: gH }, { l: 44, r: 14, t: 22, b: 30 }, [0, 100], [300, yMax]);
  const line = (a: number[]) => a.map((v, i) => `${i ? "L" : "M"}${gs.x(i).toFixed(1)},${gs.y(v).toFixed(1)}`).join("");
  const rise = path[1]! - path[0]!;
  const yt = [300, 400, 500, 600, 700, 800, 1000, 1200, 1400].filter((v) => v <= yMax);

  const trees = [0.1, 0.17, 0.24, 0.31].map((x, i) => ({ x, h: 0.1 + (i % 2) * 0.03 }));
  const fs = (n: number) => ({ fontSize: n, fontFamily: FONT });
  return (
    <div ref={root}>
      <svg width={W} height={H} style={{ display: "block" }} role="img" aria-label={tr("탄소 순환", "Carbon cycle")}>
        <defs>
          <linearGradient id="cc-sky" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#E6F1FB" />
            <stop offset="1" stopColor="#FFFFFF" />
          </linearGradient>
          <linearGradient id="cc-sea" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#BFE3F5" />
            <stop offset="1" stopColor="#3D7FB0" />
          </linearGradient>
          {COLORS.map((c, i) => (
            <ArrowDef key={i} id={`cc-a${i}`} color={c} />
          ))}
        </defs>
        <rect x={0} y={0} width={W} height={ground * H} fill="url(#cc-sky)" />
        {/* 땅 · 흙 · 화석 연료 */}
        <rect x={0} y={ground * H} width={seaX * W} height={(1 - ground) * H} fill="#EFE5D3" />
        <rect x={0} y={ground * H} width={seaX * W} height={0.16 * H} fill="#C9A77C" fillOpacity={0.5} />
        <rect x={0.04 * W} y={0.8 * H} width={0.52 * W} height={0.13 * H} rx={10} fill="#3B3B3B" fillOpacity={0.88} />
        <text x={0.22 * W} y={0.87 * H + 4} textAnchor="middle" style={{ ...fs(11.5), fill: "#fff" }}>
          {tr("화석 연료 ≈ 930", "Fossil fuels ≈ 930")}
        </text>
        <text x={0.02 * W} y={(ground + 0.145) * H} style={{ ...fs(11), fill: K.brown }}>
          {tr("토양 ≈ 1700", "Soil ≈ 1700")}
        </text>
        {/* 바다 */}
        <rect x={seaX * W} y={(ground - 0.02) * H} width={(1 - seaX) * W} height={(1.02 - ground) * H} fill="url(#cc-sea)" />
        <line x1={seaX * W} x2={W} y1={(ground + 0.18) * H} y2={(ground + 0.18) * H} stroke="#fff" strokeOpacity={0.6} strokeDasharray="4 4" />
        <text x={W - 6} y={(ground + 0.16) * H} textAnchor="end" style={{ ...fs(11), fill: "#1E4E73" }}>
          {tr("표층 ≈ 900", "Surface ≈ 900")}
        </text>
        <text x={W - 6} y={0.97 * H} textAnchor="end" style={{ ...fs(11), fill: "#fff" }}>
          {tr("심층 ≈ 37 100", "Deep ≈ 37,100")}
        </text>
        {/* 대기 */}
        <text x={W / 2} y={0.07 * H} textAnchor="middle" style={{ ...fs(nar ? 11.5 : 12.5), fill: K.ink, fontWeight: 600 }}>
          {tr("대기 ≈ 875 GtC (412 ppm)", "Atmosphere ≈ 875 GtC (412 ppm)")}
        </text>
        {/* 나무 · 사슴 · 버섯 · 공장 */}
        {trees.map((t, i) => (
          <g key={i}>
            <rect x={t.x * W - 2} y={(ground - t.h * 0.45) * H} width={4} height={t.h * 0.45 * H} fill="#8B5E3C" />
            <circle cx={t.x * W} cy={(ground - t.h * 0.62) * H} r={Math.min(t.h * 0.4 * H, 0.045 * W)} fill={K.leaf} fillOpacity={0.85} />
          </g>
        ))}
        <text x={0.4 * W} y={(ground - 0.012) * H} textAnchor="middle" style={{ fontSize: nar ? 18 : 24 }}>
          🦌
        </text>
        <text x={0.3 * W} y={(ground + 0.1) * H} textAnchor="middle" style={{ fontSize: nar ? 14 : 17 }}>
          🍄
        </text>
        <g transform={`translate(${0.5 * W},${ground * H})`}>
          <rect x={-13} y={-18} width={26} height={18} fill="#9CA3AF" />
          <rect x={5} y={-32} width={6} height={16} fill="#6B7280" />
        </g>
        {arrows.map((ar, i) => (
          <Flow key={ar.id} id={`cc-a${COLORS.indexOf(ar.color)}`} a={ar.a} c={ar.c} b={ar.b} color={ar.color} width={1.4 + Math.sqrt(Math.max(0, ar.flux)) * 0.45} phase={(ph * (0.05 + ar.flux / 700) + i * 0.13) % 1} dots={Math.max(1, Math.round(1 + Math.sqrt(ar.flux) / 2.4))} dim={ar.flux <= 0.01} />
        ))}
        {arrows.map(label)}
      </svg>
      <svg width={W} height={gH} style={{ display: "block", marginTop: 6 }} role="img" aria-label={tr("100년 동안의 대기 CO₂", "Atmospheric CO₂ over 100 years")}>
        <Axes s={gs} xt={[0, 25, 50, 75, 100].map((v) => [v, `${v}`])} yt={yt.map((v) => [v, `${v}`])} xName={tr("년 뒤", "years from now")} yName="CO₂ (ppm)" />
        <path d={line(zero)} fill="none" stroke={K.green} strokeWidth={1.3} strokeDasharray="5 4" />
        <path d={line(keep)} fill="none" stroke={K.grey} strokeWidth={1.3} strokeDasharray="5 4" />
        <path d={line(path)} fill="none" stroke={K.red} strokeWidth={2} />
        <circle cx={gs.x(100)} cy={gs.y(path[100]!)} r={3.5} fill={K.red} />
      </svg>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: "2px 14px", fontSize: 12, color: K.ink }}>
        {(
          [
            [K.red, "solid", tr("지금 설정", "This setting")],
            [K.grey, "dashed", tr("지금 배출 유지", "Today's emissions")],
            [K.green, "dashed", tr("배출 0", "Zero emissions")],
          ] as const
        ).map(([c, s, l]) => (
          <span key={l} style={{ display: "inline-flex", alignItems: "center", gap: 5, whiteSpace: "nowrap" }}>
            <span style={{ width: 16, borderTop: `2px ${s} ${c}`, display: "inline-block" }} />
            {l}
          </span>
        ))}
      </div>
      <Readout>
        {tr("대기 CO₂ ", "CO₂ ")}
        <Num color={rise > 0 ? K.red : K.green}>{(rise >= 0 ? "+" : "") + rise.toFixed(2)}</Num>
        {tr(" ppm/년 · 100년 뒤 ", " ppm/yr · in 100 years ")}
        <Num color={K.red}>{path[100]!.toFixed(0)}</Num>
        {" ppm"}
        {st.fossil + st.defor > 0.1 && (
          <>
            {tr(" · 대기에 남는 비율 ", " · airborne fraction ")}
            <Num>{`${Math.round(((rise * GTC_PER_PPM) / (st.fossil + st.defor)) * 100)}%`}</Num>
          </>
        )}
      </Readout>
      <Controls>
        <PlayBtn on={play} onClick={() => setPlay(!play)} disabled={!interactive} />
      </Controls>
      <SliderBox interactive={interactive} width={W}>
        <Slide label={tr("화석 연료", "Fossil")} name={tr("화석 연료 배출", "Fossil fuel emissions")} value={st.fossil} min={0} max={25} step={0.5} show={st.fossil.toFixed(1)} onSlide={(v, d) => set({ fossil: v }, d, tr("화석 연료 배출", "Fossil fuel emissions"))} />
        <Slide label={tr("산림 파괴", "Forest loss")} name={tr("산림 파괴", "Deforestation")} value={st.defor} min={0} max={5} step={0.1} show={st.defor.toFixed(1)} onSlide={(v, d) => set({ defor: v }, d, tr("산림 파괴", "Deforestation"))} />
      </SliderBox>
      <Note>
        {tr(
          "화살표 숫자는 GtC(10억 톤 탄소)/년, 저장량도 GtC (IPCC AR6). 광합성은 호흡·분해와, 바다 흡수는 방출과 거의 맞먹지만, 화석 연료를 태우면 수백만 년 묻혀 있던 탄소가 한쪽으로만 나온다. 그중 절반쯤은 바다와 숲이 흡수하고 나머지가 대기에 쌓인다 (1 ppm ≈ 2.12 GtC). 아래 그래프는 지금 배출을 100년 동안 유지할 때의 간단한 4상자 모형.",
          "Arrow numbers are GtC (billion tonnes of carbon) per year; stores are in GtC (IPCC AR6). Photosynthesis is nearly balanced by respiration and decay, and ocean uptake by outgassing — but burning fossil fuels releases carbon buried for millions of years, one way only. Oceans and forests absorb about half; the rest builds up in the air (1 ppm ≈ 2.12 GtC). The chart runs a simple four-box model with these emissions held for 100 years.",
        )}
      </Note>
    </div>
  );
}

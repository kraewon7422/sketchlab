import { useRef, useState, type ReactElement } from "react";
import { tr } from "../../../../i18n";
import type { PhotoState } from "./state";
import { Axes, K, makeScale, narrow, Note, Num, pathOf, Pills, PlayBtn, Readout, Slide, SliderBox, ticks, useTick, type ViewProps } from "../kit";
import { CALVIN_PER_G3P, lightSpeed, photoRate } from "./photo";

/**
 * 광합성 — 명반응(틸라코이드 막의 전자 전달) · 캘빈 회로 · 광합성 속도(제한 요인) 세 그림.
 * 빛 세기·CO₂·온도 슬라이더는 세 그림에 모두 쓰인다 (애니메이션 빠르기도 그 값을 따른다).
 * 속도 계산은 photo.ts (FvCB 모형, 시험 있음).
 */


const STROMA = "#F3F9EE";
const LUMEN = "#FFF7E8";
const MEMB = "#E9E2C8";
const E_COL = "#F2B705";
const H_COL = K.red;

/** 꺾은선 위 u(0..1) 위치 */
function along(pts: Array<[number, number]>, u: number): [number, number] {
  const seg: number[] = [];
  let tot = 0;
  for (let i = 1; i < pts.length; i++) {
    const d = Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]);
    seg.push(d);
    tot += d;
  }
  let s = (((u % 1) + 1) % 1) * tot;
  for (let i = 0; i < seg.length; i++) {
    if (s <= seg[i]!) {
      const k = s / (seg[i]! || 1);
      const a = pts[i]!;
      const b = pts[i + 1]!;
      return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
    }
    s -= seg[i]!;
  }
  return pts[pts.length - 1]!;
}

const small = { fontSize: 11, fill: K.ink } as const;
const tiny = { fontSize: 10.5, fill: K.grey } as const;

function LightReactions({ W, t, speed, I }: { W: number; t: number; speed: number; I: number }) {
  const nar = narrow(W);
  const H = nar ? 250 : 290;
  const mT = Math.round(H * 0.43);
  const mB = mT + 30;
  const X = (f: number) => f * W;
  const cw = Math.max(34, W * 0.085);
  const xs = { psii: X(0.14), b6f: X(0.37), psi: X(0.58), fnr: X(0.73), atp: X(0.9) };
  const tt = t * (0.25 + speed);
  // 전자 경로: PSII → PQ(막 안) → b6f → PC(루멘) → PSI → Fd → FNR
  const ePath: Array<[number, number]> = [
    [xs.psii, mT + 15],
    [xs.psii + cw * 0.5, mT + 9],
    [xs.b6f - cw * 0.45, mT + 9],
    [xs.b6f, mT + 15],
    [xs.b6f, mB + 14],
    [xs.psi, mB + 14],
    [xs.psi, mT + 15],
    [xs.psi + cw * 0.3, mT - 16],
    [xs.fnr, mT - 18],
  ];
  const electrons = speed > 0.01 ? Array.from({ length: 7 }, (_, i) => along(ePath, tt * 0.35 + i / 7)) : [];
  // 빛 (물결 화살표) — 세기에 따라 진하게
  const photon = (x: number, k: number) => {
    // 비스듬히 내려오는 물결 화살표 (hν) — 세 줄을 어긋나게
    const dx = (k - 1) * 16;
    const u = (tt * 0.9 + k * 0.33) % 1;
    const len = 30;
    const y0 = 8 + u * (mT - 62);
    const d = Array.from({ length: 16 }, (_, i) => {
      const s = i / 15;
      return `${i ? "L" : "M"}${(x + dx - 14 + s * 10 + Math.sin(s * 14) * 3).toFixed(1)},${(y0 + s * len).toFixed(1)}`;
    }).join("");
    return <path key={`${x}${k}`} d={d} fill="none" stroke={E_COL} strokeWidth={1.7} strokeLinecap="round" strokeOpacity={Math.min(0.95, 0.12 + I / 1500) * (1 - u * 0.5)} />;
  };
  // 빛 모음 안테나 (LHC) — 광계 둘레의 작은 엽록소 단백질
  const antenna = (x: number) =>
    [-1, 1].map((sgn) => [0, 1].map((j) => <circle key={`${x}${sgn}${j}`} cx={x + sgn * (cw / 2 + 7 + j * 11)} cy={(mT + mB) / 2 + (j ? 3 : -3)} r={6.5} fill="#CFE8BC" stroke={K.green} strokeWidth={0.8} />));
  // 루멘의 H⁺ (많을수록 기울기 큼)
  const nH = Math.round(5 + speed * 16);
  const lumenH = Array.from({ length: nH }, (_, i) => {
    const x = X(0.04) + ((i * 61.7) % (W * 0.92));
    const y = mB + 26 + ((i * 37.3) % (H - mB - 36)) + Math.sin(t * 2 + i) * 3;
    return <text key={i} x={x} y={y} style={{ fontSize: 10, fill: H_COL, fontWeight: 600 }}>H⁺</text>;
  });
  // b6f가 기질 → 루멘으로 퍼 올리는 H⁺, ATP 합성효소로 돌아가는 H⁺
  const pump = Array.from({ length: 2 }, (_, i) => {
    const u = (tt * 0.5 + i / 2) % 1;
    return (
      <text key={`p${i}`} x={xs.b6f + cw * 0.34} y={mT - 16 + u * (mB - mT + 34)} style={{ fontSize: 10, fill: H_COL, fontWeight: 600 }} opacity={speed > 0.01 ? 1 : 0}>
        H⁺
      </text>
    );
  });
  const back = Array.from({ length: 3 }, (_, i) => {
    const u = (tt * 0.6 + i / 3) % 1;
    return (
      <text key={`a${i}`} x={xs.atp - 4} y={mB + 22 - u * (mB - mT + 46)} style={{ fontSize: 10, fill: H_COL, fontWeight: 600 }} opacity={speed > 0.01 ? 1 - u * 0.6 : 0}>
        H⁺
      </text>
    );
  });
  const o2 = (tt * 0.3) % 1;
  const rot = tt * 3;
  const block = (x: number, label: string, fill: string, stroke: string, top = 16, bot = 12) => (
    <g>
      <rect x={x - cw / 2} y={mT - top} width={cw} height={mB - mT + top + bot} rx={10} fill={fill} stroke={stroke} strokeWidth={1.2} />
      <text x={x} y={(mT + mB) / 2 + 4} textAnchor="middle" style={{ fontSize: 11.5, fontWeight: 650, fill: stroke }}>
        {label}
      </text>
    </g>
  );
  const lipids = [];
  for (let x = 4; x < W; x += 7) {
    lipids.push(<circle key={`u${x}`} cx={x} cy={mT + 3} r={2.6} fill="#D9CDA0" />, <circle key={`d${x}`} cx={x} cy={mB - 3} r={2.6} fill="#D9CDA0" />);
  }
  return (
    <svg width={W} height={H} style={{ display: "block" }} role="img" aria-label={tr("틸라코이드 막의 명반응", "Light reactions in the thylakoid membrane")}>
      <rect x={0} y={0} width={W} height={mT} fill={STROMA} />
      <rect x={0} y={mB} width={W} height={H - mB} fill={LUMEN} />
      <rect x={0} y={mT} width={W} height={mB - mT} fill={MEMB} />
      {lipids}
      <text x={8} y={16} style={tiny}>
        {tr("스트로마", "Stroma")}
      </text>
      <text x={8} y={H - 8} style={tiny}>
        {tr("틸라코이드 내부", "Thylakoid lumen")}
      </text>
      {[0, 1, 2].map((k) => photon(xs.psii, k))}
      {[0, 1, 2].map((k) => photon(xs.psi, k))}
      {/* 전자 경로 (옅은 선) */}
      <path d={pathOf(ePath)} fill="none" stroke={E_COL} strokeWidth={1.2} strokeDasharray="3 3" />
      {antenna(xs.psii)}
      {antenna(xs.psi)}
      {block(xs.psii, "PSII", "#E3F2D9", K.green, 18, 16)}
      {block(xs.b6f, nar ? "b₆f" : "b₆f", "#EFE6FB", K.purple, 14, 12)}
      {block(xs.psi, "PSI", "#D9EDCB", "#3F7D1C", 18, 12)}
      {/* PQ — 막 안을 오가는 운반체 */}
      <ellipse cx={xs.psii + cw * 0.5 + ((Math.sin(tt * 2) + 1) / 2) * (xs.b6f - xs.psii - cw)} cy={mT + 9} rx={9} ry={5} fill="#fff" stroke={K.gold} />
      {!nar && (
        <text x={(xs.psii + xs.b6f) / 2} y={mT + 25} textAnchor="middle" style={tiny}>
          PQ
        </text>
      )}
      {/* PC — 루멘 쪽 운반체 */}
      <circle cx={xs.b6f + ((Math.sin(tt * 2 + 1) + 1) / 2) * (xs.psi - xs.b6f)} cy={mB + 14} r={6} fill="#fff" stroke={K.sky} />
      {/* FNR */}
      <ellipse cx={xs.fnr} cy={mT - 14} rx={cw * 0.42} ry={11} fill="#FDE8D7" stroke={K.orange} strokeWidth={1.2} />
      <text x={xs.fnr} y={mT - 10} textAnchor="middle" style={{ fontSize: 10.5, fontWeight: 650, fill: K.orange }}>
        FNR
      </text>
      <text x={xs.fnr} y={mT - 34} textAnchor="middle" style={small}>
        {nar ? "NADPH" : "NADP⁺ → NADPH"}
      </text>
      {/* ATP 합성효소: 막 속 기둥 + 기질 쪽 머리 (돈다) */}
      <rect x={xs.atp - 9} y={mT - 4} width={18} height={mB - mT + 10} rx={5} fill="#FCE7F3" stroke={K.pink} />
      <circle cx={xs.atp} cy={mT - 22} r={15} fill="#FCE7F3" stroke={K.pink} strokeWidth={1.2} />
      {[0, 1, 2].map((k) => (
        <circle key={k} cx={xs.atp + Math.cos(rot + (k * 2 * Math.PI) / 3) * 7.5} cy={mT - 22 + Math.sin(rot + (k * 2 * Math.PI) / 3) * 7.5} r={4.5} fill={K.pink} fillOpacity={0.55} />
      ))}
      <text x={xs.atp} y={mT - 44} textAnchor="middle" style={small}>
        {nar ? "ATP" : "ADP + Pᵢ → ATP"}
      </text>
      {/* 물 분해 */}
      <text x={xs.psii} y={mB + 36} textAnchor="middle" style={small}>
        {nar ? "2H₂O" : "2H₂O → O₂ + 4H⁺"}
      </text>
      <g opacity={speed > 0.01 ? 1 - o2 : 0}>
        <circle cx={xs.psii - cw * 0.2 - o2 * 26} cy={mB + 48 + o2 * 30} r={8} fill="#fff" stroke={K.sky} />
        <text x={xs.psii - cw * 0.2 - o2 * 26} y={mB + 51 + o2 * 30} textAnchor="middle" style={{ fontSize: 8.5, fill: K.sky }}>
          O₂
        </text>
      </g>
      {lumenH}
      {pump}
      {back}
      {electrons.map(([x, y], i) => (
        <g key={i}>
          <circle cx={x} cy={y} r={4.2} fill={E_COL} stroke="#fff" strokeWidth={1} />
        </g>
      ))}
    </svg>
  );
}

function Calvin({ W, t, speed }: { W: number; t: number; speed: number }) {
  const nar = narrow(W);
  const H = nar ? 312 : 322;
  const R = Math.min(W * 0.24, 98);
  const cx = W / 2;
  const cy = H / 2 + 12;
  const P = (deg: number, r = R): [number, number] => [cx + Math.cos((deg * Math.PI) / 180) * r, cy + Math.sin((deg * Math.PI) / 180) * r];
  const turn = t * (0.15 + 0.5 * speed);
  const tokens = Array.from({ length: 12 }, (_, i) => {
    const a = ((turn + i / 12) % 1) * 360 - 90;
    const [x, y] = P(a);
    return <circle key={i} cx={x} cy={y} r={4} fill={K.green} fillOpacity={0.8} />;
  });
  const node = (deg: number, label: string, col: string) => {
    const [x, y] = P(deg);
    return (
      <g>
        <circle cx={x} cy={y} r={nar ? 22 : 26} fill="#fff" stroke={col} strokeWidth={1.6} />
        {label.split("\n").map((l, i, a) => (
          <text key={i} x={x} y={y + 4 + (i - (a.length - 1) / 2) * 12} textAnchor="middle" style={{ fontSize: nar ? 9 : 11, fontWeight: 650, fill: col }}>
            {l}
          </text>
        ))}
      </g>
    );
  };
  const lab = (deg: number, text: string, r = R) => {
    const [x, y] = P(deg, r);
    return (
      <text x={x} y={y + 4} textAnchor="middle" style={{ fontSize: 11.5, fill: K.ink, paintOrder: "stroke", stroke: "#fff", strokeWidth: 4 }}>
        {text}
      </text>
    );
  };
  const g3p = Math.floor(turn);
  const [ix, iy] = P(-90, R + 26);
  const [rx, ry] = P(30, R + 26);
  const [lx, ly] = P(150, R + 26);
  const [ox, oy] = P(90, R + 26);
  const arrowHead = "url(#cvArrow)";
  return (
    <div>
      <svg width={W} height={H} style={{ display: "block" }} role="img" aria-label={tr("캘빈 회로", "Calvin cycle")}>
        <defs>
          <marker id="cvArrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M0,0 L10,5 L0,10 z" fill={K.ink} />
          </marker>
        </defs>
        <rect x={0} y={0} width={W} height={H} fill={STROMA} rx={12} />
        <circle cx={cx} cy={cy} r={R} fill="none" stroke={K.green} strokeWidth={2} strokeOpacity={0.35} />
        {tokens}
        {lab(-30, "6 3PG", R + (nar ? 0 : 0))}
        {lab(90, "6 G3P")}
        {lab(210, "3 RuBP")}
        {node(-90, tr("탄소\n고정", "Carbon\nfixation"), K.green)}
        {node(30, tr("환원", "Reduction"), K.orange)}
        {node(150, tr("재생", "Regener-\nation"), K.purple)}
        {/* 들어오는 것 */}
        <line x1={ix} y1={iy - 30} x2={ix} y2={iy - 4} stroke={K.ink} markerEnd={arrowHead} />
        <text x={ix + 6} y={iy - 26} style={small}>
          3 CO₂
        </text>
        <text x={rx + 4} y={ry - 6} style={small}>
          6 ATP
        </text>
        <text x={rx + 4} y={ry + 8} style={small}>
          6 NADPH
        </text>
        <text x={lx - 4} y={ly + 2} textAnchor="end" style={small}>
          3 ATP
        </text>
        <line x1={ox} y1={oy - 6} x2={ox} y2={Math.min(H - 6, oy + 14)} stroke={K.ink} markerEnd={arrowHead} />
        <text x={ox + 8} y={Math.min(H - 8, oy + 12)} style={{ ...small, fontWeight: 650 }}>
          {tr("1 G3P → 포도당", "1 G3P → glucose")}
        </text>
        <text x={8} y={16} style={tiny}>
          {tr("스트로마", "Stroma")}
        </text>
      </svg>
      <Readout>
        {tr("G3P ", "G3P ")}
        <Num color={K.green}>{g3p}</Num>
        {tr(" · 포도당 ", " · glucose ")}
        <Num color={K.green}>{Math.floor(g3p / 2)}</Num>
        {" · CO₂ "}
        <Num>{g3p * CALVIN_PER_G3P.co2}</Num>
        {" · ATP "}
        <Num>{g3p * CALVIN_PER_G3P.atp}</Num>
        {" · NADPH "}
        <Num>{g3p * CALVIN_PER_G3P.nadph}</Num>
      </Readout>
    </div>
  );
}

function RatePlot({ W, st }: { W: number; st: PhotoState }) {
  const H = Math.round(Math.min(310, Math.max(220, W * 0.42)));
  const xr: [number, number] = st.x === "I" ? [0, 2000] : st.x === "C" ? [0, 1500] : [0, 50];
  const s = makeScale({ x: 0, y: 0, w: W, h: H }, { l: 40, r: 64, t: 22, b: 34 }, xr, [-3, 36]);
  const f = (x: number, alt?: number) => {
    if (st.x === "I") return photoRate(x, alt ?? st.C, st.T).A;
    if (st.x === "C") return photoRate(alt ?? st.I, x, st.T).A;
    return photoRate(alt ?? st.I, st.C, x).A;
  };
  const curve = (alt?: number) => pathOf(Array.from({ length: 121 }, (_, i) => xr[0] + ((xr[1] - xr[0]) * i) / 120).map((x) => [s.x(x), s.y(f(x, alt))]));
  // 비교 곡선: 다른 요인을 바꿨을 때
  const alts: Array<{ v: number; label: string }> = st.x === "I" ? [{ v: 1000, label: "CO₂ 1000" }, { v: 200, label: "CO₂ 200" }] : [{ v: 2000, label: tr("빛 2000", "Light 2000") }, { v: 200, label: tr("빛 200", "Light 200") }];
  const cur = st.x === "I" ? st.I : st.x === "C" ? st.C : st.T;
  const xName = st.x === "I" ? tr("빛 세기 (µmol m⁻² s⁻¹)", "Light (µmol m⁻² s⁻¹)") : st.x === "C" ? tr("CO₂ 농도 (ppm)", "CO₂ (ppm)") : tr("온도 (°C)", "Temperature (°C)");
  return (
    <svg width={W} height={H} style={{ display: "block" }} role="img" aria-label={tr("광합성 속도 그래프", "Photosynthesis rate graph")}>
      <Axes s={s} xt={ticks(xr[0], xr[1], 4).map((x) => [x, String(x)])} yt={[0, 10, 20, 30].map((y) => [y, String(y)])} xName={xName} yName={tr("순광합성 속도", "Net photosynthesis")} />
      <line x1={s.l} x2={s.r} y1={s.y(0)} y2={s.y(0)} stroke={K.grey} strokeWidth={1} />
      {alts.map((a) => {
        const end = f(xr[1], a.v);
        return (
          <g key={a.label}>
            <path d={curve(a.v)} fill="none" stroke={K.grey} strokeWidth={1.3} strokeDasharray="5 4" />
            <text x={s.r + 4} y={s.y(end) + 4} style={{ fontSize: 10.5, fill: K.grey }}>
              {a.label}
            </text>
          </g>
        );
      })}
      <path d={curve()} fill="none" stroke={K.green} strokeWidth={2.4} />
      <circle cx={s.x(cur)} cy={s.y(f(cur))} r={5} fill="#fff" stroke={K.ink} strokeWidth={1.6} />
    </svg>
  );
}

export default function PhotosynthesisView({ st, set, W, interactive }: ViewProps<PhotoState>): ReactElement {
  const root = useRef<HTMLDivElement>(null);
  const [t, setT] = useState(0);
  const out = photoRate(st.I, st.C, st.T);
  const speed = lightSpeed(st.I, st.T);
  const cspeed = Math.max(0, out.A) / 25;
  useTick(st.play && st.view !== "rate", root, (dt) => setT((x) => x + dt));
  const limitName = out.limit === "light" ? tr("빛", "light") : out.limit === "co2" ? "CO₂" : tr("온도", "temperature");
  return (
    <div ref={root}>
      <Pills
        label={tr("그림", "View")}
        style={{ marginTop: 0, marginBottom: 6 }}
        value={st.view}
        onChange={(v) => set({ view: v }, true, tr("그림 바꾸기", "Change view"))}
        options={[
          { v: "light", label: tr("명반응", "Light reactions") },
          { v: "calvin", label: tr("캘빈 회로", "Calvin cycle") },
          { v: "rate", label: tr("광합성 속도", "Rate") },
        ]}
      />
      {st.view === "light" && <LightReactions W={W} t={t} speed={speed} I={st.I} />}
      {st.view === "calvin" && <Calvin W={W} t={t} speed={cspeed} />}
      {st.view === "rate" && (
        <>
          <RatePlot W={W} st={st} />
          <Pills
            label={tr("가로축", "x-axis")}
            value={st.x}
            onChange={(v) => set({ x: v }, true, tr("가로축 바꾸기", "Change x-axis"))}
            options={[
              { v: "I", label: tr("빛 세기", "Light") },
              { v: "C", label: "CO₂" },
              { v: "T", label: tr("온도", "Temperature") },
            ]}
          />
        </>
      )}
      <Readout>
        {tr("순광합성 ", "Net rate ")}
        <Num color={K.green}>{out.A.toFixed(1)}</Num>
        {" µmol m⁻² s⁻¹ · "}
        {tr("제한 요인 ", "limited by ")}
        <b style={{ color: out.limit === "light" ? K.gold : out.limit === "co2" ? K.blue : K.red }}>{limitName}</b>
      </Readout>
      {st.view !== "rate" && (
        <div style={{ display: "flex", justifyContent: "center", marginTop: 6 }}>
          <PlayBtn on={st.play} onClick={() => set({ play: !st.play }, true, st.play ? tr("멈추기", "Pause") : tr("재생", "Play"))} />
        </div>
      )}
      <SliderBox interactive={interactive} width={W}>
        <Slide label={tr("빛", "Light")} name={tr("빛 세기", "Light intensity")} value={st.I} min={0} max={2000} step={20} show={`${st.I}`} onSlide={(v, d) => set({ I: v }, d, tr("빛 세기", "Light intensity"))} />
        <Slide label="CO₂" name={tr("CO₂ 농도", "CO₂ concentration")} value={st.C} min={0} max={1500} step={10} show={`${st.C} ppm`} onSlide={(v, d) => set({ C: v }, d, tr("CO₂ 농도", "CO₂ concentration"))} />
        <Slide label={tr("온도", "Temp")} name={tr("온도", "Temperature")} value={st.T} min={0} max={50} step={1} show={`${st.T} °C`} onSlide={(v, d) => set({ T: v }, d, tr("온도", "Temperature"))} />
      </SliderBox>
      <Note>
        {st.view === "light"
          ? tr(
              "빛을 받은 광계 II가 물을 분해해 전자를 얻고(O₂ 발생), 전자는 PQ → 사이토크롬 b₆f → PC → 광계 I → 페레독신 → FNR로 흘러 NADPH를 만든다. 이 동안 H⁺가 틸라코이드 안에 쌓이고, H⁺가 ATP 합성효소로 빠져나가며 ATP를 만든다 (광인산화).",
              "Light-driven photosystem II splits water for electrons (releasing O₂). Electrons flow PQ → cytochrome b₆f → plastocyanin → photosystem I → ferredoxin → FNR, making NADPH. Meanwhile H⁺ builds up inside the thylakoid and flows back out through ATP synthase, making ATP (photophosphorylation).",
            )
          : st.view === "calvin"
            ? tr(
                "스트로마의 캘빈 회로: 루비스코가 CO₂를 RuBP(5탄소)에 붙이고, 명반응의 ATP·NADPH로 G3P를 만든 뒤, 대부분은 RuBP로 되돌린다. CO₂ 3개가 들어올 때마다 G3P 1개가 나가고, G3P 2개로 포도당 1개를 만든다.",
                "The Calvin cycle in the stroma: Rubisco attaches CO₂ to RuBP (5 carbons), ATP and NADPH from the light reactions turn the products into G3P, and most of it is recycled into RuBP. Every 3 CO₂ in gives 1 G3P out; 2 G3P make one glucose.",
              )
            : tr(
                "광합성 속도는 가장 모자란 요인이 정한다 (제한 요인). 빛이 약하면 빛을 늘려야 빨라지고, 빛이 충분하면 CO₂를 늘려야 빨라진다. 온도가 너무 높으면 효소가 망가져 느려진다. 어두우면 호흡만 해서 순광합성이 음수가 된다.",
                "The scarcest factor sets the rate (the limiting factor). In dim light only more light helps; in bright light only more CO₂ helps. Too hot and the enzymes fail. In the dark the leaf only respires, so net photosynthesis goes negative.",
              )}
      </Note>
    </div>
  );
}

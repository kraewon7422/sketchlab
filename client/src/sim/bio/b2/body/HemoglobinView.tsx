import { useMemo, type ReactElement } from "react";
import { tr } from "../../../../i18n";
import { Axes, btn, Controls, K, KeyRow, makeScale, Note, Num, onBtn, pathOf, Readout, SliderBox, TogglePill, type ViewProps } from "../kit";
import { HBF_P50, hill, MB_P50, p50, STD } from "./hemoglobin";
import { BSlide } from "./ui";
import type { HbState } from "./state";

/**
 * 산소–헤모글로빈 해리 곡선 — 온도·pH·CO₂·2,3-BPG를 바꾸면 곡선이 좌우로 움직인다 (보어 효과).
 * 폐(100 mmHg)와 조직 사이 포화도 차이 = 조직에 내려놓는 산소. 계산은 hemoglobin.ts.
 */

const PRESETS: Array<{ key: string; ko: string; en: string; v: Partial<HbState> }> = [
  { key: "rest", ko: "휴식", en: "Rest", v: { T: 37, pH: 7.4, pco2: 40, bpg: 5, tissue: 40 } },
  { key: "ex", ko: "운동하는 근육", en: "Exercising muscle", v: { T: 39.5, pH: 7.2, pco2: 55, bpg: 5, tissue: 20 } },
  { key: "alt", ko: "고산 적응", en: "High altitude", v: { T: 37, pH: 7.45, pco2: 30, bpg: 7.5, tissue: 35 } },
];

export default function HemoglobinView({ st, set, W, interactive }: ViewProps<HbState>): ReactElement {
  const H = Math.round(Math.min(W * 0.62, 380)) + 16;
  const s = makeScale({ x: 0, y: 0, w: W, h: H }, { l: 44, r: 44, t: 36, b: 36 }, [0, 120], [0, 100]);
  const P50 = p50(st);
  const P50s = p50(STD);
  const curves = useMemo(() => {
    const mk = (f: (p: number) => number) => {
      const pts: Array<[number, number]> = [];
      for (let i = 0; i <= 240; i++) {
        const p = (i / 240) * 120;
        pts.push([s.x(p), s.y(100 * f(p))]);
      }
      return pathOf(pts);
    };
    return { std: mk((p) => hill(p, P50s)), cur: mk((p) => hill(p, P50)), mb: mk((p) => hill(p, MB_P50, 1)), hbf: mk((p) => hill(p, HBF_P50)) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [P50, P50s, W, H]);
  const sLung = hill(100, P50);
  const sTis = hill(st.tissue, P50);
  const give = sLung - sTis;
  const giveStd = hill(100, P50s) - hill(st.tissue, P50s);
  const lab = { fontSize: 11, fill: K.ink };
  const active = PRESETS.find((p) => Object.entries(p.v).every(([k, v]) => Math.abs((st as unknown as Record<string, number>)[k]! - (v as number)) < 1e-6))?.key;
  const slide = (k: keyof HbState, name: string, round: (v: number) => number) => (v: number, done: boolean) => set({ [k]: round(v) } as Partial<HbState>, done, name);
  return (
    <div>
      <svg width={W} height={H} role="img" aria-label={tr("산소 해리 곡선", "Oxygen dissociation curve")} style={{ display: "block" }}>
        <Axes
          s={s}
          xt={[0, 20, 40, 60, 80, 100, 120].map((v) => [v, `${v}`] as [number, string])}
          yt={[0, 25, 50, 75, 100].map((v) => [v, `${v}`] as [number, string])}
          xName={tr("산소 분압 Po₂ (mmHg)", "Po₂ (mmHg)")}
        />
        <text x={s.l + 4} y={13} style={lab}>
          {tr("헤모글로빈 산소 포화도 (%)", "Hb saturation (%)")}
        </text>
        {st.mb && <path d={curves.mb} fill="none" stroke={K.teal} strokeWidth={1.6} />}
        {st.fetal && <path d={curves.hbf} fill="none" stroke={K.purple} strokeWidth={1.6} />}
        <path d={curves.std} fill="none" stroke={K.grey} strokeWidth={1.5} strokeDasharray="5 4" />
        <path d={curves.cur} fill="none" stroke={K.blue} strokeWidth={2.2} />
        {/* P50 */}
        <path d={`M${s.l},${s.y(50)}H${s.x(P50)}V${s.b}`} fill="none" stroke={K.blue} strokeOpacity={0.45} strokeDasharray="3 3" />
        <text x={s.x(P50) + 4} y={s.b - 6} style={{ ...lab, fill: K.blue }}>
          P50
        </text>
        {/* 폐 · 조직 */}
        {(
          [
            [100, sLung, tr("폐", "Lungs")],
            [st.tissue, sTis, tr("조직", "Tissue")],
          ] as Array<[number, number, string]>
        ).map(([p, sat, name]) => (
          <g key={name}>
            <line x1={s.x(p)} x2={s.x(p)} y1={s.t} y2={s.b} stroke={K.line} strokeWidth={1.2} />
            <text x={s.x(p)} y={s.t - 6} textAnchor="middle" style={lab}>
              {name}
            </text>
            <line x1={s.x(p)} x2={s.x(100) + 12} y1={s.y(100 * sat)} y2={s.y(100 * sat)} stroke={K.orange} strokeOpacity={0.5} strokeDasharray="2 3" />
            <circle cx={s.x(p)} cy={s.y(100 * sat)} r={4.5} fill={K.orange} stroke="#fff" strokeWidth={1.5} />
          </g>
        ))}
        {/* 내려놓은 산소 */}
        <line x1={s.x(100) + 12} x2={s.x(100) + 12} y1={s.y(100 * sLung)} y2={s.y(100 * sTis)} stroke={K.orange} strokeWidth={3} />
        <text x={s.x(100) + 18} y={(s.y(100 * sLung) + s.y(100 * sTis)) / 2 + 4} style={{ ...lab, fill: K.orange }}>
          {(give * 100).toFixed(0)}%
        </text>
      </svg>
      <KeyRow
        items={[
          { color: K.blue, label: tr("지금", "Now") },
          { color: K.grey, label: tr("표준 (37 °C, pH 7.4)", "Standard (37 °C, pH 7.4)"), dash: true },
          ...(st.mb ? [{ color: K.teal, label: tr("미오글로빈", "Myoglobin") }] : []),
          ...(st.fetal ? [{ color: K.purple, label: tr("태아 헤모글로빈", "Fetal Hb") }] : []),
          { color: K.orange, label: tr("조직에 내려놓는 O₂", "O₂ unloaded"), dot: true },
        ]}
      />
      <Readout>
        P50 <Num color={K.blue}>{P50.toFixed(1)}</Num> mmHg · {tr("폐 ", "lungs ")}
        <Num>{(sLung * 100).toFixed(0)}</Num>% → {tr("조직 ", "tissue ")}
        <Num>{(sTis * 100).toFixed(0)}</Num>% · {tr("내려놓음 ", "unloaded ")}
        <Num color={K.orange}>{(give * 100).toFixed(0)}</Num>%
        <span style={{ color: K.grey }}>{` (${tr("표준", "std")} ${(giveStd * 100).toFixed(0)}%)`}</span>
      </Readout>
      <Controls>
        {PRESETS.map((p) => (
          <button key={p.key} type="button" style={active === p.key ? onBtn : btn} aria-pressed={active === p.key} onClick={() => set(p.v, true, tr(p.ko, p.en))}>
            {tr(p.ko, p.en)}
          </button>
        ))}
        <TogglePill on={st.mb} onClick={() => set({ mb: !st.mb }, true, tr("미오글로빈", "Myoglobin"))}>
          {tr("미오글로빈", "Myoglobin")}
        </TogglePill>
        <TogglePill on={st.fetal} onClick={() => set({ fetal: !st.fetal }, true, tr("태아 헤모글로빈", "Fetal Hb"))}>
          {tr("태아 Hb", "Fetal Hb")}
        </TogglePill>
      </Controls>
      <SliderBox interactive={interactive} width={W}>
        <BSlide label={tr("체온", "Temp")} name={tr("체온", "Temperature")} value={st.T} min={30} max={43} step={0.5} show={`${st.T.toFixed(1)} °C`} onSlide={slide("T", tr("체온", "Temperature"), (v) => Math.round(v * 2) / 2)} />
        <BSlide label="pH" name="pH" value={st.pH} min={6.9} max={7.8} step={0.01} show={st.pH.toFixed(2)} onSlide={slide("pH", "pH", (v) => Math.round(v * 100) / 100)} />
        <BSlide label="Pco₂" name={tr("이산화 탄소 분압", "CO₂ partial pressure")} value={st.pco2} min={20} max={80} step={1} show={`${st.pco2} mmHg`} onSlide={slide("pco2", "Pco₂", Math.round)} />
        <BSlide label="2,3-BPG" name="2,3-BPG" value={st.bpg} min={0} max={10} step={0.5} show={`${st.bpg.toFixed(1)} mM`} onSlide={slide("bpg", "2,3-BPG", (v) => Math.round(v * 2) / 2)} />
        <BSlide label={tr("조직 Po₂", "Tissue Po₂")} name={tr("조직의 산소 분압", "Tissue oxygen pressure")} value={st.tissue} min={15} max={60} step={1} show={`${st.tissue} mmHg`} onSlide={slide("tissue", tr("조직 Po₂", "Tissue Po₂"), Math.round)} />
      </SliderBox>
      <Note>
        {tr(
          "헤모글로빈의 네 자리는 서로 도와 산소를 붙잡아(협동성) S자 곡선이 된다. 온도·CO₂·산(낮은 pH)·2,3-BPG가 늘면 곡선이 오른쪽으로 옮겨(보어 효과) 같은 분압에서 산소를 더 많이 내려놓는다 — 운동하는 근육에 꼭 필요한 성질. 미오글로빈과 태아 헤모글로빈은 왼쪽에 있어 산소를 더 꽉 잡는다.",
          "Haemoglobin's four sites help each other bind oxygen (cooperativity), giving an S-shaped curve. More heat, CO₂, acid (lower pH) or 2,3-BPG shifts it right (the Bohr effect), so more oxygen is released at the same pressure — just what working muscle needs. Myoglobin and fetal haemoglobin sit to the left and hold oxygen more tightly.",
        )}
      </Note>
    </div>
  );
}

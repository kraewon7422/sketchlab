import { useRef, useState, type ReactElement } from "react";
import { getLang, tr } from "../../../../i18n";
import { Controls, FONT, K, narrow, Note, Num, PlayBtn, Readout, useTick, type ViewProps } from "../kit";
import { N_PROCESSES, type NNode } from "./cycles";
import { ArrowDef, bez, Flow, type Pt } from "./flow";
import type { NitrogenState } from "./state";

/** 질소 순환 — 과정 번호를 톡 치면 그 과정과 하는 생물이 보인다 (자료는 cycles.ts) */

const NODE: Record<NNode, { x: number; y: number; ko: string; en: string; icon?: string; chem?: string }> = {
  N2: { x: 0.5, y: 0.08, ko: "대기 N₂ (78 %)", en: "Air N₂ (78 %)", chem: "N₂" },
  plant: { x: 0.44, y: 0.5, ko: "식물", en: "Plants", icon: "🌽" },
  animal: { x: 0.7, y: 0.5, ko: "동물", en: "Animals", icon: "🐄" },
  organic: { x: 0.12, y: 0.86, ko: "유기물", en: "Dead matter", icon: "🍂" },
  NH4: { x: 0.37, y: 0.8, ko: "암모늄", en: "Ammonium", chem: "NH₄⁺" },
  NO2: { x: 0.6, y: 0.92, ko: "아질산", en: "Nitrite", chem: "NO₂⁻" },
  NO3: { x: 0.84, y: 0.8, ko: "질산", en: "Nitrate", chem: "NO₃⁻" },
};

// 곡선: [시작, 조절점, 끝] (0..1 좌표)
const CURVE: Record<string, [Pt, Pt, Pt]> = {
  fixBio: [[0.42, 0.12], [0.2, 0.38], [0.35, 0.74]],
  haber: [[0.36, 0.08], [0.0, 0.16], [0.31, 0.75]],
  lightning: [[0.6, 0.11], [0.98, 0.16], [0.86, 0.73]],
  nitri1: [[0.43, 0.85], [0.47, 0.97], [0.55, 0.93]],
  nitri2: [[0.66, 0.92], [0.76, 0.96], [0.8, 0.85]],
  assimNO3: [[0.8, 0.74], [0.64, 0.6], [0.48, 0.49]],
  assimNH4: [[0.38, 0.74], [0.36, 0.64], [0.42, 0.57]],
  eat: [[0.5, 0.45], [0.57, 0.36], [0.64, 0.45]],
  deathP: [[0.39, 0.56], [0.24, 0.6], [0.12, 0.78]],
  deathA: [[0.7, 0.6], [0.4, 0.66], [0.17, 0.8]],
  ammon: [[0.18, 0.91], [0.27, 0.97], [0.33, 0.85]],
  denit: [[0.9, 0.74], [0.8, 0.3], [0.63, 0.1]],
};

const PCOLOR: Record<string, string> = {
  fixBio: K.green,
  haber: K.grey,
  lightning: K.gold,
  nitri1: K.purple,
  nitri2: K.purple,
  assimNO3: K.leaf,
  assimNH4: K.leaf,
  eat: K.orange,
  deathP: K.brown,
  deathA: K.brown,
  ammon: K.brown,
  denit: K.sky,
};
const COLS = [...new Set(Object.values(PCOLOR))];

export default function NitrogenView({ st, set, W, interactive }: ViewProps<NitrogenState>): ReactElement {
  const root = useRef<HTMLDivElement>(null);
  const nar = narrow(W);
  const H = Math.round(nar ? W * 1.15 : Math.min(W * 0.62, 470));
  const en = getLang() === "en";
  const [play, setPlay] = useState(false);
  const [ph, setPh] = useState(0);
  const [auto, setAuto] = useState(-1);
  const clock = useRef(0);
  useTick(true, root, (dt) => {
    setPh((p) => (p + dt) % 1000);
    if (!play) return;
    clock.current += dt;
    if (clock.current > 2.2) {
      clock.current = 0;
      setAuto((i) => (i + 1) % N_PROCESSES.length);
    }
  });
  const focus = play && auto >= 0 ? N_PROCESSES[auto]!.id : st.focus;
  const fp = N_PROCESSES.find((p) => p.id === focus);
  const P = (p: Pt): Pt => [p[0] * W, p[1] * H];
  const ground = 0.56;
  const pick = (id: string) => {
    if (!interactive) return;
    setPlay(false);
    setAuto(-1);
    const next = st.focus === id ? "" : id;
    const p = N_PROCESSES.find((q) => q.id === id)!;
    set({ focus: next }, true, next ? tr(`${p.ko} 보기`, `Show ${p.en.toLowerCase()}`) : tr("강조 끄기", "Clear highlight"));
  };

  return (
    <div ref={root}>
      <svg width={W} height={H} style={{ display: "block" }} role="img" aria-label={tr("질소 순환", "Nitrogen cycle")}>
        <defs>
          <linearGradient id="nc-sky" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#E6F1FB" />
            <stop offset="1" stopColor="#FFFFFF" />
          </linearGradient>
          {COLS.map((c, i) => (
            <ArrowDef key={i} id={`nc-a${i}`} color={c} />
          ))}
        </defs>
        <rect x={0} y={0} width={W} height={ground * H} fill="url(#nc-sky)" />
        <rect x={0} y={ground * H} width={W} height={(1 - ground) * H} fill="#EFE5D3" />
        <rect x={0} y={ground * H} width={W} height={4} fill={K.leaf} fillOpacity={0.5} />
        {/* 콩과 식물 + 뿌리혹 · 번개 · 공장 */}
        <text x={0.2 * W} y={(ground - 0.01) * H} textAnchor="middle" style={{ fontSize: nar ? 18 : 22 }}>
          🌱
        </text>
        {[0, 1, 2].map((i) => (
          <circle key={i} cx={0.2 * W + (i - 1) * 7} cy={(ground + 0.05) * H + (i % 2) * 6} r={3.5} fill="#F4C7A1" stroke={K.brown} strokeWidth={0.8} />
        ))}
        <text x={0.93 * W} y={0.3 * H} textAnchor="middle" style={{ fontSize: nar ? 18 : 22 }}>
          ⚡
        </text>
        <text x={0.06 * W} y={0.34 * H} textAnchor="middle" style={{ fontSize: nar ? 17 : 21 }}>
          🏭
        </text>
        {N_PROCESSES.map((p, i) => {
          const [a, c, b] = CURVE[p.id]!;
          const col = PCOLOR[p.id]!;
          const on = !focus || focus === p.id;
          return <Flow key={p.id} id={`nc-a${COLS.indexOf(col)}`} a={P(a)} c={P(c)} b={P(b)} color={col} width={focus === p.id ? 4 : 1.2 + Math.sqrt(p.flux) * 0.12} phase={(ph * (0.1 + p.flux / 1500) + i * 0.17) % 1} dots={Math.max(2, Math.round(Math.sqrt(p.flux) / 4))} dim={!on} />;
        })}
        {(Object.keys(NODE) as NNode[]).map((k) => {
          const n = NODE[k];
          const x = n.x * W;
          const y = n.y * H;
          if (n.chem) {
            const wide = k === "N2" ? (nar ? 108 : 120) : nar ? 52 : 60;
            return (
              <g key={k}>
                <rect x={x - wide / 2} y={y - 13} width={wide} height={26} rx={13} fill="#fff" stroke={k === "N2" ? K.sky : K.purple} strokeWidth={1.2} />
                <text x={x} y={y + 4.5} textAnchor="middle" style={{ fontSize: nar ? 12 : 13, fontWeight: 600, fill: K.ink, fontFamily: FONT }}>
                  {k === "N2" ? (en ? n.en : n.ko) : n.chem}
                </text>
              </g>
            );
          }
          return (
            <g key={k}>
              <text x={x} y={y + 6} textAnchor="middle" style={{ fontSize: nar ? 20 : 24 }}>
                {n.icon}
              </text>
              <text x={x} y={y + (nar ? 22 : 26)} textAnchor="middle" style={{ fontSize: 11, fill: K.ink, fontFamily: FONT }}>
                {en ? n.en : n.ko}
              </text>
            </g>
          );
        })}
        {N_PROCESSES.map((p, i) => {
          const [a, c, b] = CURVE[p.id]!;
          const [x, y] = bez(P(a), P(c), P(b), 0.5);
          const col = PCOLOR[p.id]!;
          const on = focus === p.id;
          return (
            <g key={`b${p.id}`} onClick={() => pick(p.id)} style={{ cursor: interactive ? "pointer" : undefined }} role="button" aria-label={en ? p.en : p.ko} aria-pressed={on}>
              <circle cx={x} cy={y} r={14} fill="transparent" />
              <circle cx={x} cy={y} r={9} fill={on ? col : "#fff"} stroke={col} strokeWidth={1.4} />
              <text x={x} y={y + 3.8} textAnchor="middle" style={{ fontSize: 10.5, fontWeight: 700, fill: on ? "#fff" : col, fontFamily: FONT }}>
                {i + 1}
              </text>
            </g>
          );
        })}
      </svg>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 4, marginTop: 6 }}>
        {N_PROCESSES.map((p, i) => {
          const on = focus === p.id;
          const col = PCOLOR[p.id]!;
          return (
            <button key={p.id} type="button" disabled={!interactive} aria-pressed={on} onClick={() => pick(p.id)} style={{ border: `1px solid ${on ? col : K.line}`, background: on ? col : "#fff", color: on ? "#fff" : K.ink, borderRadius: 999, padding: "2px 8px", fontSize: 11.5, cursor: "pointer", whiteSpace: "nowrap", fontFamily: FONT }}>
              <b style={{ color: on ? "#fff" : col }}>{i + 1}</b> {en ? p.en : p.ko}
            </button>
          );
        })}
      </div>
      <Readout style={{ minHeight: 36 }}>
        {fp ? (
          <>
            <b style={{ color: PCOLOR[fp.id] }}>
              {N_PROCESSES.indexOf(fp) + 1}. {en ? fp.en : fp.ko}
            </b>
            {" · "}
            {en ? fp.whoEn : fp.whoKo}
            <br />
            <Num>{NODE[fp.from].chem ?? (en ? NODE[fp.from].en : NODE[fp.from].ko)}</Num>
            {" → "}
            <Num>{NODE[fp.to].chem ?? (en ? NODE[fp.to].en : NODE[fp.to].ko)}</Num>
            {" · ≈ "}
            <Num>{fp.flux}</Num>
            {tr(" Tg N/년", " Tg N/yr")}
          </>
        ) : (
          <span style={{ color: K.grey }}>{tr("번호를 톡 치면 그 과정이 보인다", "Tap a number to see that step")}</span>
        )}
      </Readout>
      <Controls>
        <PlayBtn on={play} label={tr("차례로 보기", "Step through")} onClick={() => (setPlay(!play), (clock.current = 0), setAuto(play ? -1 : 0))} disabled={!interactive} />
      </Controls>
      <Note>
        {tr(
          "공기의 78 %가 N₂지만 대부분의 생물은 N₂를 바로 쓰지 못한다. 뿌리혹박테리아 같은 질소 고정 세균(과 번개, 하버–보슈 비료 공장)이 N₂를 NH₄⁺로 바꾸고, 질산화 세균이 NH₄⁺ → NO₂⁻ → NO₃⁻로 바꾸면 식물이 흡수해 단백질·핵산을 만든다(질소 동화). 사체와 배설물은 분해자가 다시 NH₄⁺로 돌리고(암모니아화), 탈질 세균은 NO₃⁻를 N₂로 공기에 되돌린다. 숫자는 Tg N/년 어림값 (Fowler 외 2013).",
          "78 % of air is N₂, yet most living things can't use it directly. Nitrogen-fixing bacteria such as Rhizobium (plus lightning and Haber–Bosch fertiliser plants) turn N₂ into NH₄⁺; nitrifying bacteria convert NH₄⁺ → NO₂⁻ → NO₃⁻, which plants absorb to make proteins and nucleic acids (assimilation). Decomposers turn dead matter and waste back into NH₄⁺ (ammonification), and denitrifying bacteria return NO₃⁻ to the air as N₂. Figures are rough global Tg N/yr (Fowler et al. 2013).",
        )}
      </Note>
    </div>
  );
}

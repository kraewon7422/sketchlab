import { Plus } from "lucide-react";
import { useMemo, type ReactElement } from "react";
import { tr } from "../../i18n";
import { theme } from "../../render/theme";
import { Note } from "../notes";
import { btn, Controls, Num, onBtn, Pills, Readout } from "../theorem/kit";
import { BLUE, GREEN, GREY, INK, ORANGE, ResetBtn, SERIF, small } from "./kit";
import { chiSquare, crossMany, expected, fuse, gametes, gameteText, GENES, genoText, intRatio, MODE_GENES, phenoKey, type GeneDef, type Genotype, type Mode } from "./mendel";
import type { MendelState, ViewProps } from "./state";

/**
 * 멘델 교배기 — 부모 유전자형을 고르면 생식세포 · 퍼넷 사각형 · 기대 비율이 나오고,
 * [교배]를 누를수록 실제 자손 수가 쌓이며 기대 비율로 다가간다 (χ² 검정 함께). 계산은 mendel.ts.
 */

const MODES: Array<{ v: Mode; ko: string; en: string }> = [
  { v: "mono", ko: "한 쌍", en: "Monohybrid" },
  { v: "di", ko: "두 쌍", en: "Dihybrid" },
  { v: "tri", ko: "세 쌍", en: "Trihybrid" },
  { v: "incomplete", ko: "불완전 우성", en: "Incomplete dominance" },
  { v: "abo", ko: "ABO 혈액형", en: "ABO blood type" },
  { v: "xlinked", ko: "반성 유전", en: "Sex-linked" },
];

/** 고를 수 있는 유전자형 (엄마·아빠) */
function choices(d: GeneDef, dad: boolean): Array<[number, number]> {
  if (d.x) return dad ? [[0, -1], [1, -1]] : [[0, 0], [0, 1], [1, 1]];
  if (d.alleles.length === 3) return [[0, 0], [0, 2], [1, 1], [1, 2], [0, 1], [2, 2]];
  return [[0, 0], [0, 1], [1, 1]];
}

/** 모드를 바꿀 때 처음 부모 (잡종끼리) */
export function startParents(mode: Mode): { mom: Genotype; dad: Genotype } {
  const n = MODE_GENES[mode].length;
  if (mode === "abo") return { mom: [[0, 2]], dad: [[1, 2]] };
  if (mode === "xlinked") return { mom: [[0, 1]], dad: [[0, -1]] };
  return { mom: Array.from({ length: n }, () => [0, 1] as [number, number]), dad: Array.from({ length: n }, () => [0, 1] as [number, number]) };
}

export function MendelView({ W, interactive, st, set }: ViewProps<MendelState>): ReactElement {
  const defs = useMemo(() => MODE_GENES[st.mode].map((k) => GENES[k]), [st.mode]);
  // 저장본이 모드와 맞지 않으면 기본 부모로
  const ok = (g: Genotype) => g.length === defs.length && g.every((p, i) => choices(defs[i]!, false).concat(choices(defs[i]!, true)).some((c) => c[0] === p[0] && c[1] === p[1]));
  const sp = startParents(st.mode);
  const mom = ok(st.mom) ? st.mom : sp.mom;
  const dad = ok(st.dad) ? st.dad : sp.dad;
  const gm = gametes(mom);
  const gf = gametes(dad);
  const classes = useMemo(() => expected(defs, mom, dad), [defs, mom, dad]);
  const counts = useMemo(() => crossMany(defs, mom, dad, st.n, st.seed), [defs, mom, dad, st.n, st.seed]);
  const ratio = intRatio(classes.map((c) => c.p));
  const chi = chiSquare(counts, classes.map((c) => c.p));

  const traitName = (key: number[]) => {
    const xi = defs.some((d) => d.x);
    const parts: string[] = [];
    if (xi) parts.push(key[0] === 0 ? tr("암컷", "female") : tr("수컷", "male"));
    defs.forEach((d, i) => {
      const t = d.traits[key[i + (xi ? 1 : 0)]!]!;
      parts.push(tr(t.ko, t.en));
    });
    return parts.join(tr(" · ", ", "));
  };

  const setParent = (who: "mom" | "dad", gi: number, g: [number, number]) => {
    const cur = who === "mom" ? mom : dad;
    const next = cur.map((p, i) => (i === gi ? g : p)) as Genotype;
    set({ mom: who === "mom" ? next : mom, dad: who === "dad" ? next : dad, n: 0 }, true, tr("부모 유전자형", "Parent genotype"));
  };

  // ── 퍼넷 사각형
  const nC = gf.length;
  const nR = gm.length;
  const maxW = Math.min(W - 12, 560);
  const head = Math.max(34, Math.min(52, maxW / (nC + 1)));
  const cell = Math.max(30, Math.min(64, (maxW - head) / nC));
  const pw = head + cell * nC;
  const ph = head + cell * nR;
  const fs = Math.max(9, Math.min(13, cell / (defs.length * 2.1 + (defs.some((d) => d.x || d.alleles.length === 3) ? 1.4 : 0))));
  const iconR = cell >= 44 ? Math.min(9, cell * 0.17) : 0;
  const punnett = (
    <svg width={pw} height={ph} style={{ display: "block", margin: "4px auto 0" }} role="img" aria-label={tr("퍼넷 사각형", "Punnett square")}>
      <text x={head / 2} y={head / 2 - 2} textAnchor="middle" fontSize={11} fill={GREY}>
        ♀╲♂
      </text>
      {gf.map((g, j) => (
        <g key={`c${j}`}>
          <rect x={head + j * cell} y={0} width={cell} height={head} fill="#EEF3FE" stroke="#fff" />
          <text x={head + (j + 0.5) * cell} y={head / 2 + 4} textAnchor="middle" fontSize={fs + 1} fontWeight={700} fill={BLUE} fontFamily={SERIF}>
            {gameteText(defs, g.alleles)}
          </text>
          {g.p !== 1 / nC && (
            <text x={head + (j + 0.5) * cell} y={head - 3} textAnchor="middle" fontSize={9} fill={GREY}>
              {Math.round(g.p * 100)}%
            </text>
          )}
        </g>
      ))}
      {gm.map((g, i) => (
        <g key={`r${i}`}>
          <rect x={0} y={head + i * cell} width={head} height={cell} fill="#FDEEE6" stroke="#fff" />
          <text x={head / 2} y={head + (i + 0.5) * cell + 4} textAnchor="middle" fontSize={fs + 1} fontWeight={700} fill={ORANGE} fontFamily={SERIF}>
            {gameteText(defs, g.alleles)}
          </text>
        </g>
      ))}
      {gm.map((a, i) =>
        gf.map((b, j) => {
          const g = fuse(a, b);
          const key = phenoKey(defs, g);
          const x = head + j * cell;
          const y = head + i * cell;
          return (
            <g key={`${i}-${j}`}>
              <rect x={x} y={y} width={cell} height={cell} fill="#fff" stroke={theme.color.sub} strokeWidth={0.7} />
              <text x={x + cell / 2} y={y + (iconR ? cell * 0.36 : cell / 2 + fs * 0.35)} textAnchor="middle" fontSize={fs} fill={INK} fontFamily={SERIF}>
                {genoText(defs, g)}
              </text>
              {iconR > 0 && <Icon defs={defs} k={key} cx={x + cell / 2} cy={y + cell * 0.7} r={iconR} />}
            </g>
          );
        }),
      )}
    </svg>
  );

  // ── 비율 막대 (기대 = 주황 테두리, 실제 = 파랑 채움). 좁으면 이름을 막대 위에 둔다
  const stack = W < 520;
  const iconW = 26;
  const boxW = Math.min(W - 16, 520);
  // 이름 칸은 가장 긴 이름만큼 (한글 ≈ 12px, 라틴 ≈ 7px)
  const textW = (x: string) => [...x].reduce((w, ch) => w + (ch.charCodeAt(0) > 0x2e80 ? 12.2 : 7), 0);
  const nameW = stack ? 0 : Math.min(boxW * 0.42, Math.max(56, ...classes.map((c) => textW(traitName(c.key)) + 14)));
  const numW = 64;
  const barW = Math.max(80, boxW - iconW - nameW - numW);
  const rowH = stack ? 36 : 26;
  const total = Math.max(1, st.n);
  const bars = (
    <svg width={boxW} height={classes.length * rowH + 6} style={{ display: "block", margin: "8px auto 0" }} role="img" aria-label={tr("표현형 비율", "Phenotype ratio")}>
      {classes.map((c, i) => {
        const y = i * rowH + 3;
        const obs = counts[i]! / total;
        const by = stack ? y + 17 : y + 6;
        const bh = stack ? 12 : rowH - 12;
        const bx = iconW + nameW;
        return (
          <g key={c.key.join()}>
            <Icon defs={defs} k={c.key} cx={iconW / 2} cy={stack ? y + rowH / 2 : y + rowH / 2 - 1} r={8} />
            <text x={iconW + 2} y={stack ? y + 12 : y + rowH / 2 + 3} fontSize={12} fill={INK}>
              {traitName(c.key)}
            </text>
            <rect x={bx} y={by} width={barW} height={bh} rx={4} fill="#F3F5F8" />
            {st.n > 0 && <rect x={bx} y={by} width={barW * obs} height={bh} rx={4} fill={BLUE} fillOpacity={0.75} />}
            <rect x={bx} y={by} width={barW * c.p} height={bh} rx={4} fill="none" stroke={ORANGE} strokeWidth={1.6} />
            <text x={bx + barW + 6} y={by + bh / 2 + 4} style={small}>
              <tspan fill={ORANGE} fontWeight={700}>
                {ratio[i]}
              </tspan>
              {st.n > 0 && <tspan fill={BLUE}>{`  ${counts[i]}`}</tspan>}
            </text>
          </g>
        );
      })}
    </svg>
  );

  const parentRow = (who: "mom" | "dad") => {
    const g = who === "mom" ? mom : dad;
    const key = phenoKey(defs, g);
    return (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 6, flexWrap: "wrap", marginTop: 6 }}>
        <span style={{ fontSize: 15, color: who === "mom" ? ORANGE : BLUE, fontWeight: 700, width: 16, textAlign: "center" }}>{who === "mom" ? "♀" : "♂"}</span>
        <svg width={22} height={22} style={{ display: "block" }} aria-hidden>
          <Icon defs={defs} k={key} cx={11} cy={11} r={8} />
        </svg>
        {defs.map((d, gi) => (
          <span key={gi} role="group" aria-label={tr(d.ko, d.en)} style={{ display: "inline-flex", gap: 3, flexWrap: "wrap", justifyContent: "center" }}>
            {choices(d, who === "dad").map((c) => {
              const on = g[gi]![0] === c[0] && g[gi]![1] === c[1];
              return (
                <button key={c.join()} type="button" aria-pressed={on} disabled={!interactive} onClick={() => setParent(who, gi, c)} style={{ ...(on ? onBtn : btn), minWidth: 0, padding: "2px 8px", fontFamily: SERIF, fontSize: 13 }}>
                  {genoText([d], [c])}
                </button>
              );
            })}
          </span>
        ))}
      </div>
    );
  };

  const cross = (k: number) => set({ n: Math.min(100000, st.n + k) }, true, tr("교배", "Cross"));
  return (
    <div>
      <Pills value={st.mode} options={MODES.map((m) => ({ v: m.v, label: tr(m.ko, m.en) }))} onChange={(v) => set({ mode: v, ...startParents(v), n: 0 }, true, tr("교배 종류", "Cross type"))} style={{ marginTop: 2 }} />
      {parentRow("mom")}
      {parentRow("dad")}
      {punnett}
      {bars}
      <Readout>
        {tr("기대 ", "Expected ")}
        <b style={{ color: ORANGE }}>{ratio.join(" : ")}</b>
        {st.n > 0 && (
          <>
            {tr(" · 자손 ", " · offspring ")}
            <Num color={BLUE}>{st.n.toLocaleString("en-US")}</Num>
            {" · χ² "}
            <Num>{chi.chi2.toFixed(2)}</Num>
            {tr(" (자유도 ", " (df ")}
            {chi.df}
            {") · p "}
            <Num color={chi.p >= 0.05 ? GREEN : "#DC4A3F"}>{chi.p < 0.001 ? "< 0.001" : chi.p.toFixed(3)}</Num>
          </>
        )}
      </Readout>
      <Controls>
        {[1, 10, 100, 1000].map((k) => (
          <button key={k} type="button" style={btn} disabled={!interactive} onClick={() => cross(k)}>
            <Plus size={13} /> {k.toLocaleString("en-US")}
          </button>
        ))}
        {st.n > 0 && <ResetBtn interactive={interactive} onClick={() => set({ n: 0, seed: st.seed + 1 }, true, tr("처음부터", "Start over"))} />}
      </Controls>
      <Note>
        {tr(
          "생식세포에는 대립유전자 쌍 중 하나만 들어가고(분리 법칙), 서로 다른 유전자는 따로 들어간다(독립 법칙). 퍼넷 사각형 칸마다 확률이 같아 Rr×Rr은 3:1, RrYy×RrYy는 9:3:3:1. 적게 교배하면 비율이 흔들리지만 많이 할수록 기대(주황 테두리)에 다가간다. χ² 검정의 p가 0.05보다 크면 '기대 비율과 다르다'고 말할 근거가 없다. 반성 유전에서 아들은 X를 엄마에게서만 받아 열성 형질이 더 자주 나타난다.",
          "Each gamete gets one allele of each pair (segregation), and different genes sort independently (independent assortment). Every cell of the Punnett square is equally likely, so Rr×Rr gives 3:1 and RrYy×RrYy gives 9:3:3:1. Few offspring make the ratio wobble; many bring it close to the expectation (orange outline). If the χ² test gives p above 0.05 there is no evidence against the expected ratio. In sex-linked inheritance sons get their only X from the mother, so recessive traits show up more often in males.",
        )}
      </Note>
    </div>
  );
}

/** 표현형 그림 — 완두(씨 모양·색, 꽃), 금어초, 혈액형, 초파리 */
function Icon({ defs, k, cx, cy, r }: { defs: GeneDef[]; k: number[]; cx: number; cy: number; r: number }): ReactElement {
  const has = (g: GeneDef) => defs.indexOf(g);
  const xi = defs.some((d) => d.x);
  const trait = (g: GeneDef) => k[has(g) + (xi ? 1 : 0)]!;
  if (defs[0] === GENES.snap) return <Flower cx={cx} cy={cy} r={r} color={GENES.snap.traits[trait(GENES.snap)]!.color} />;
  if (defs[0] === GENES.abo) {
    const t = GENES.abo.traits[trait(GENES.abo)]!;
    return (
      <g>
        <path d={`M ${cx} ${cy - r} C ${cx + r * 0.9} ${cy - r * 0.1} ${cx + r} ${cy + r * 0.9} ${cx} ${cy + r} C ${cx - r} ${cy + r * 0.9} ${cx - r * 0.9} ${cy - r * 0.1} ${cx} ${cy - r} Z`} fill={t.color} />
        <text x={cx} y={cy + r * 0.55} textAnchor="middle" fontSize={r * (t.ko.length > 2 ? 0.75 : 1.0)} fontWeight={700} fill="#fff">
          {["A", "B", "AB", "O"][trait(GENES.abo)]}
        </text>
      </g>
    );
  }
  if (defs[0] === GENES.eye) {
    const eye = GENES.eye.traits[trait(GENES.eye)]!.color;
    const male = k[0] === 1;
    return (
      <g>
        <ellipse cx={cx} cy={cy + r * 0.25} rx={r * 0.48} ry={r * 0.72} fill="#C9A66B" stroke="#8C6B3A" strokeWidth={0.6} />
        {male && <ellipse cx={cx} cy={cy + r * 0.75} rx={r * 0.38} ry={r * 0.22} fill="#3B2A16" />}
        <ellipse cx={cx - r * 0.62} cy={cy + r * 0.1} rx={r * 0.42} ry={r * 0.22} fill="#E6EEF6" stroke="#B8C4D3" strokeWidth={0.5} transform={`rotate(-25 ${cx - r * 0.62} ${cy + r * 0.1})`} />
        <ellipse cx={cx + r * 0.62} cy={cy + r * 0.1} rx={r * 0.42} ry={r * 0.22} fill="#E6EEF6" stroke="#B8C4D3" strokeWidth={0.5} transform={`rotate(25 ${cx + r * 0.62} ${cy + r * 0.1})`} />
        <circle cx={cx} cy={cy - r * 0.55} r={r * 0.38} fill="#C9A66B" />
        <circle cx={cx - r * 0.3} cy={cy - r * 0.62} r={r * 0.24} fill={eye} stroke="#8C3A2A" strokeWidth={0.5} />
        <circle cx={cx + r * 0.3} cy={cy - r * 0.62} r={r * 0.24} fill={eye} stroke="#8C3A2A" strokeWidth={0.5} />
      </g>
    );
  }
  // 완두
  const shapeT = trait(GENES.shape);
  const color = has(GENES.color) >= 0 ? GENES.color.traits[trait(GENES.color)]!.color : GENES.color.traits[0]!.color;
  const seed =
    shapeT === 0 ? (
      <circle cx={cx} cy={cy} r={r * 0.82} fill={color} stroke="rgba(0,0,0,0.25)" strokeWidth={0.6} />
    ) : (
      <path d={wrinkle(cx, cy, r * 0.82)} fill={color} stroke="rgba(0,0,0,0.3)" strokeWidth={0.6} />
    );
  if (has(GENES.flower) < 0) return seed;
  const fc = GENES.flower.traits[trait(GENES.flower)]!.color;
  return (
    <g>
      <g transform={`translate(${-r * 0.45} 0)`}>{seed}</g>
      <Flower cx={cx + r * 0.85} cy={cy - r * 0.35} r={r * 0.62} color={fc} />
    </g>
  );
}

function Flower({ cx, cy, r, color }: { cx: number; cy: number; r: number; color: string }): ReactElement {
  return (
    <g>
      {Array.from({ length: 5 }, (_, i) => {
        const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
        return <ellipse key={i} cx={cx + Math.cos(a) * r * 0.5} cy={cy + Math.sin(a) * r * 0.5} rx={r * 0.42} ry={r * 0.3} transform={`rotate(${(a * 180) / Math.PI} ${cx + Math.cos(a) * r * 0.5} ${cy + Math.sin(a) * r * 0.5})`} fill={color} stroke="rgba(0,0,0,0.22)" strokeWidth={0.5} />;
      })}
      <circle cx={cx} cy={cy} r={r * 0.2} fill="#F2C531" />
    </g>
  );
}

const wrinkle = (cx: number, cy: number, r: number) => {
  const pts: string[] = [];
  for (let i = 0; i <= 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const rr = r * (0.86 + 0.12 * Math.sin(a * 7) + 0.04 * Math.cos(a * 3));
    pts.push(`${(cx + rr * Math.cos(a)).toFixed(2)},${(cy + rr * Math.sin(a)).toFixed(2)}`);
  }
  return `M ${pts.join(" L ")} Z`;
};

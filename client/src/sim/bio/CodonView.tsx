import { useMemo, useState, type CSSProperties, type ReactElement } from "react";
import { tr } from "../../i18n";
import { theme } from "../../render/theme";
import { Note } from "../notes";
import { btn, Controls, onBtn, Pills, Readout } from "../theorem/kit";
import { AA, classify, CLS_COLOR, CODE, firstAUG, mutate, SAMPLES, toDNA, toRNA, translate, type MutClass } from "./codon";
import { BASE_COLOR } from "./dna";
import { BLUE, GREY, INK, ORANGE, ResetBtn, SERIF } from "./kit";
import type { CodonState, ViewProps } from "./state";

/**
 * 코돈 번역기 — DNA(또는 mRNA)를 치면 단백질로 번역. 염기를 두드려 치환·삽입·결실 돌연변이를 넣으면
 * 침묵·미스센스·넌센스·틀 이동을 바로 보여 준다. 아래는 표준 코돈표 바퀴 (안쪽부터 1·2·3번째 염기).
 * 계산은 codon.ts (Codon Forge에서 옮김).
 */

const MONO = "ui-monospace, Consolas, monospace";
const ORDER = "UCAG";

export function CodonView({ W, interactive, st, set }: ViewProps<CodonState>): ReactElement {
  const sample = SAMPLES.find((s) => s.key === st.sample) ?? SAMPLES[0]!;
  const ref = st.dna || sample.dna;
  const alt = st.mut || ref;
  const [draft, setDraft] = useState<string | null>(null);
  const [hover, setHover] = useState<number>(-1);
  const rna = toRNA(alt);
  const start = Math.max(0, firstAUG(toRNA(ref)));
  const res = useMemo(() => classify(ref, alt, start), [ref, alt, start]);
  const tl = translate(rna, start);
  const refProt = res.ref.protein + (res.ref.stop ? "*" : "");
  const altProt = tl.protein + (tl.stop ? "*" : "");
  const mutated = alt !== ref;
  // 바뀐 염기 자리 (처음 다른 곳)
  let diff = -1;
  if (mutated) {
    diff = 0;
    while (diff < ref.length && diff < alt.length && toDNA(ref)[diff] === toDNA(alt)[diff]) diff++;
  }
  const usedCodons = new Set(tl.codons);
  const focusCodon = hover >= start ? rna.slice(start + Math.floor((hover - start) / 3) * 3, start + Math.floor((hover - start) / 3) * 3 + 3) : "";

  const applyAt = (i: number) => {
    const base = st.base;
    const next = mutate(toDNA(alt), st.kind, i, base);
    if (next.length < 6 || next === toDNA(alt)) return;
    set({ mut: next }, true, tr("돌연변이", "Mutation"));
  };
  const commitSeq = (raw: string) => {
    setDraft(null);
    const v = toDNA(raw).slice(0, 120);
    if (v.length >= 6 && v !== toDNA(ref)) set({ dna: v, mut: "" }, true, tr("서열 바꾸기", "Change sequence"));
  };

  const cls = res.cls;
  const clsName: Record<MutClass, [string, string]> = {
    none: ["돌연변이 없음", "No mutation"],
    silent: ["침묵 돌연변이", "Silent mutation"],
    missense: ["미스센스 돌연변이", "Missense mutation"],
    nonsense: ["넌센스 돌연변이", "Nonsense mutation"],
    frameshift: ["틀 이동 돌연변이", "Frameshift mutation"],
    inframe: ["틀 유지 삽입·결실", "In-frame indel"],
    stoploss: ["종결 코돈 잃음", "Stop-loss"],
    startloss: ["시작 코돈 잃음", "Start-loss"],
  };
  const clsColor: Record<MutClass, string> = { none: GREY, silent: "#2FA37A", missense: ORANGE, nonsense: "#DC4A3F", frameshift: "#8B5FBF", inframe: BLUE, stoploss: "#DC4A3F", startloss: "#DC4A3F" };
  const aaName = (a: string | undefined) => (a === "*" ? tr("종결", "Stop") : a && AA[a] ? AA[a]!.t3 : "—");

  // ── 코돈 칸 (mRNA, 시작 코돈부터 3개씩)

  const cells: ReactElement[] = [];
  if (start > 0)
    cells.push(
      <div key="utr" style={{ display: "flex", flexDirection: "column", alignItems: "center", opacity: 0.5 }}>
        <span style={{ display: "flex" }}>{[...rna.slice(0, start)].map((b, i) => baseBtn(b, i))}</span>
        <span style={{ fontSize: 10.5, color: GREY }}>5′ UTR</span>
      </div>,
    );
  function baseBtn(b: string, i: number): ReactElement {
    const isDiff = i === diff && mutated;
    const st2: CSSProperties = { width: 15, height: 22, padding: 0, border: "none", borderRadius: 4, background: isDiff ? "#FFE7D6" : hover === i ? "#EEF3FE" : "transparent", color: BASE_COLOR[b] ?? INK, fontFamily: SERIF, fontWeight: 700, fontSize: 14, cursor: interactive ? "pointer" : "default", lineHeight: "22px" };
    return (
      <button key={i} type="button" style={st2} disabled={!interactive} onClick={() => applyAt(i)} onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(-1)} aria-label={tr(`${i + 1}번째 염기 ${b}`, `Base ${i + 1}: ${b}`)}>
        {b}
      </button>
    );
  }
  const codonCount = Math.floor((rna.length - start) / 3);
  for (let c = 0; c < codonCount; c++) {
    const i0 = start + c * 3;
    const cod = rna.slice(i0, i0 + 3);
    const a = CODE[cod] ?? "?";
    const afterStop = tl.stop && c > tl.stopIndex;
    const changed = res.cls !== "none" && c >= Math.max(0, res.at) && res.at >= 0 && (res.cls === "frameshift" || c === res.at) && !afterStop;
    const color = a === "*" ? CLS_COLOR.stop : AA[a] ? CLS_COLOR[AA[a]!.cls] : GREY;
    cells.push(
      <div key={c} style={{ display: "flex", flexDirection: "column", alignItems: "center", opacity: afterStop ? 0.35 : 1, padding: "1px 1px 2px", borderRadius: 7, border: `1px solid ${changed ? ORANGE : "transparent"}`, background: c % 2 ? "#F7F8FA" : "transparent" }}>
        <span style={{ display: "flex" }}>{[...cod].map((b, j) => baseBtn(b, i0 + j))}</span>
        <span style={{ fontSize: 11.5, fontWeight: 650, color: "#fff", background: color, borderRadius: 999, padding: "0 6px", minWidth: 30, textAlign: "center", lineHeight: "17px" }}>{st.short ? (a === "*" ? "■" : a) : a === "*" ? tr("종결", "Stop") : (AA[a]?.t3 ?? "?")}</span>
      </div>,
    );
  }
  const tail = rna.slice(start + codonCount * 3);
  if (tail) cells.push(<span key="tail" style={{ display: "flex", opacity: 0.5 }}>{[...tail].map((b, j) => baseBtn(b, start + codonCount * 3 + j))}</span>);

  const protRow = (p: string, other: string, color: string) => (
    <div style={{ fontFamily: MONO, fontSize: 13, letterSpacing: "0.04em", wordBreak: "break-all", lineHeight: 1.5, color, textAlign: "center" }}>
      {[...p].map((ch, i) => (
        <span key={i} style={{ background: other[i] !== ch ? "#FFE7D6" : undefined, color: ch === "*" ? "#DC4A3F" : undefined, borderRadius: 3 }}>
          {ch}
        </span>
      ))}
    </div>
  );

  const wheel = Math.min(W - 16, 330);
  return (
    <div>
      <Controls style={{ marginTop: 2 }}>
        <Pills value={st.dna ? "" : st.sample} options={SAMPLES.map((s) => ({ v: s.key, label: tr(s.ko, s.en) }))} onChange={(v) => set({ sample: v, dna: "", mut: "" }, true, tr("예시 유전자", "Sample gene"))} style={{ marginTop: 0 }} />
      </Controls>
      <Controls>
        <input
          aria-label={tr("DNA 또는 mRNA 서열", "DNA or mRNA sequence")}
          value={draft ?? toDNA(ref)}
          disabled={!interactive}
          spellCheck={false}
          onChange={(e) => setDraft(e.target.value.toUpperCase())}
          onBlur={(e) => commitSeq(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") (e.target as HTMLInputElement).blur();
            e.stopPropagation();
          }}
          style={{ ...btn, width: Math.min(W - 20, 520), fontFamily: MONO, fontSize: 12, cursor: "text", justifyContent: "flex-start" }}
        />
      </Controls>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 3, justifyContent: "center", margin: "8px 6px 0" }}>{cells}</div>
      <div style={{ margin: "8px auto 0", width: Math.min(W - 20, 560) }}>
        {mutated ? (
          <>
            {protRow(refProt, altProt, GREY)}
            {protRow(altProt, refProt, INK)}
          </>
        ) : (
          protRow(refProt, refProt, INK)
        )}
      </div>
      <Readout>
        <b style={{ color: clsColor[cls] }}>{tr(...clsName[cls])}</b>
        {(cls === "missense" || cls === "nonsense") && (
          <>
            {" · "}
            {tr(`${res.at + 1}번째 코돈 `, `codon ${res.at + 1}: `)}
            {aaName(res.from)} → {aaName(res.to)}
            {cls === "missense" && <span style={{ color: GREY }}>{res.conservative ? tr(" (성질 비슷)", " (similar)") : tr(" (성질 다름)", " (different)")}</span>}
          </>
        )}
        {cls === "frameshift" && (
          <>
            {tr(" · ", " · from codon ")}
            {res.at + 1}
            {tr("번째부터 모두 바뀜", " on, everything changes")}
          </>
        )}
        {cls === "none" && (
          <span style={{ color: GREY }}>
            {" · "}
            {tl.protein.length}
            {tr("개 아미노산", " amino acids")}
          </span>
        )}
      </Readout>
      <Controls>
        <Pills
          value={st.kind}
          options={[
            { v: "sub", label: tr("치환", "Substitute") },
            { v: "ins", label: tr("삽입", "Insert") },
            { v: "del", label: tr("결실", "Delete") },
          ]}
          onChange={(v) => set({ kind: v }, true, tr("돌연변이 종류", "Mutation type"))}
          style={{ marginTop: 0 }}
        />
        {st.kind !== "del" && (
          <span role="group" aria-label={tr("넣을 염기", "Base")} style={{ display: "inline-flex", gap: 4 }}>
            {(["A", "C", "G", "T"] as const).map((b) => (
              <button key={b} type="button" aria-pressed={st.base === b} onClick={() => set({ base: b }, true, tr("염기 고르기", "Pick base"))} disabled={!interactive} style={{ ...(st.base === b ? onBtn : btn), minWidth: 30, fontFamily: SERIF, fontWeight: 700, ...(st.base === b ? { background: BASE_COLOR[b], borderColor: BASE_COLOR[b] } : { color: BASE_COLOR[b] }) }}>
                {b}
              </button>
            ))}
          </span>
        )}
      </Controls>
      <Controls>
        <button type="button" style={st.short ? onBtn : btn} aria-pressed={st.short} disabled={!interactive} onClick={() => set({ short: !st.short }, true, tr("한 글자 표기", "One-letter codes"))}>
          {tr("한 글자", "1-letter")}
        </button>
        {mutated && <ResetBtn interactive={interactive} onClick={() => set({ mut: "" }, true, tr("돌연변이 지우기", "Clear mutation"))} label={tr("원래대로", "Original")} />}
      </Controls>
      <CodonWheel size={wheel} used={usedCodons} focus={focusCodon} />
      <Note>
        {tr(
          "염기를 두드리면 고른 돌연변이가 들어간다. 코돈 64개 중 61개가 아미노산 20종을, 3개(UAA·UAG·UGA)가 종결을 뜻한다. 셋째 염기가 바뀌어도 같은 아미노산인 경우가 많아(축퇴) 침묵 돌연변이가 생긴다. 염기 1·2개를 넣거나 빼면 읽는 틀이 밀려 뒤가 모두 바뀐다(틀 이동). 예시 HBB에서 Met 다음부터 세어 6번째(시작 코돈부터 세면 7번째) 코돈 GAG→GTG가 낫 모양 적혈구 빈혈증이다(Glu→Val).",
          "Tap a base to apply the chosen mutation. Of the 64 codons, 61 code for the 20 amino acids and 3 (UAA, UAG, UGA) mean stop. A change in the third base often keeps the same amino acid (degeneracy), giving a silent mutation. Inserting or deleting one or two bases shifts the reading frame and changes everything after it. In the HBB example, codon 6 counting after Met (codon 7 counting from the start codon) GAG→GTG is sickle-cell anaemia (Glu→Val).",
        )}
      </Note>
    </div>
  );
}

/** 표준 코돈표 바퀴 — 안쪽부터 1번째·2번째·3번째 염기, 바깥 아미노산 */
function CodonWheel({ size, used, focus }: { size: number; used: Set<string>; focus: string }): ReactElement {
  const c = size / 2;
  const R = [c * 0.16, c * 0.34, c * 0.52, c * 0.7, c * 0.98];
  const arc = (r0: number, r1: number, a0: number, a1: number) => {
    const p = (r: number, a: number) => `${(c + r * Math.cos(a)).toFixed(2)},${(c + r * Math.sin(a)).toFixed(2)}`;
    const large = a1 - a0 > Math.PI ? 1 : 0;
    return `M ${p(r0, a0)} L ${p(r1, a0)} A ${r1} ${r1} 0 ${large} 1 ${p(r1, a1)} L ${p(r0, a1)} A ${r0} ${r0} 0 ${large} 0 ${p(r0, a0)} Z`;
  };
  const A0 = -Math.PI / 2;
  const els: ReactElement[] = [];
  const txt = (r: number, a: number, s: string, size2: number, color: string, key: string, rotate = false, weight = 700) => {
    const x = c + r * Math.cos(a);
    const y = c + r * Math.sin(a);
    let deg = (a * 180) / Math.PI;
    if (deg > 90 && deg < 270) deg -= 180;
    if (deg < -90) deg += 180;
    return (
      <text key={key} x={x} y={y} textAnchor="middle" dominantBaseline="central" fontSize={size2} fontWeight={weight} fill={color} fontFamily={SERIF} transform={rotate ? `rotate(${deg.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)})` : undefined}>
        {s}
      </text>
    );
  };
  for (let i = 0; i < 4; i++) {
    const a0 = A0 + (i * 2 * Math.PI) / 4;
    const a1 = a0 + (2 * Math.PI) / 4;
    const b1 = ORDER[i]!;
    els.push(<path key={`r1${i}`} d={arc(R[0]!, R[1]!, a0, a1)} fill={BASE_COLOR[b1]} fillOpacity={focus[0] === b1 ? 1 : 0.85} stroke="#fff" strokeWidth={1.2} />);
    els.push(txt((R[0]! + R[1]!) / 2, (a0 + a1) / 2, b1, size * 0.045, "#fff", `t1${i}`));
    for (let j = 0; j < 4; j++) {
      const b0 = a0 + (j * (a1 - a0)) / 4;
      const bb = b0 + (a1 - a0) / 4;
      const b2 = ORDER[j]!;
      const on2 = focus.slice(0, 2) === b1 + b2;
      els.push(<path key={`r2${i}${j}`} d={arc(R[1]!, R[2]!, b0, bb)} fill={BASE_COLOR[b2]} fillOpacity={on2 ? 0.95 : 0.55} stroke="#fff" strokeWidth={1} />);
      els.push(txt((R[1]! + R[2]!) / 2, (b0 + bb) / 2, b2, size * 0.036, "#fff", `t2${i}${j}`));
      // 같은 아미노산 코돈은 바깥 칸을 합쳐 이름 하나
      let k = 0;
      while (k < 4) {
        const cod0 = b1 + b2 + ORDER[k]!;
        const aa = CODE[cod0]!;
        let m = k + 1;
        while (m < 4 && CODE[b1 + b2 + ORDER[m]!] === aa) m++;
        const g0 = b0 + (k * (bb - b0)) / 4;
        const g1 = b0 + (m * (bb - b0)) / 4;
        const anyUsed = Array.from({ length: m - k }, (_, q) => used.has(b1 + b2 + ORDER[k + q]!)).some(Boolean);
        const col = aa === "*" ? "#1A1A1A" : CLS_COLOR[AA[aa]!.cls];
        els.push(<path key={`r4${i}${j}${k}`} d={arc(R[3]!, R[4]!, g0, g1)} fill={col} fillOpacity={anyUsed ? 0.95 : 0.22} stroke="#fff" strokeWidth={1} />);
        els.push(txt((R[3]! + R[4]!) / 2 + 2, (g0 + g1) / 2, aa === "*" ? "Stop" : AA[aa]!.t3, Math.min(size * 0.034, 11.5), anyUsed ? "#fff" : INK, `t4${i}${j}${k}`, true, 600));
        k = m;
      }
      for (let q = 0; q < 4; q++) {
        const g0 = b0 + (q * (bb - b0)) / 4;
        const g1 = g0 + (bb - b0) / 4;
        const b3 = ORDER[q]!;
        const cod = b1 + b2 + b3;
        const isF = cod === focus;
        els.push(<path key={`r3${i}${j}${q}`} d={arc(R[2]!, R[3]!, g0, g1)} fill={isF ? ORANGE : used.has(cod) ? "#E9EEF8" : "#fff"} stroke={theme.color.sub} strokeWidth={0.6} />);
        els.push(txt((R[2]! + R[3]!) / 2, (g0 + g1) / 2, b3, size * 0.028, isF ? "#fff" : (BASE_COLOR[b3] ?? INK), `t3${i}${j}${q}`));
      }
    }
  }
  return (
    <svg width={size} height={size} style={{ display: "block", margin: "8px auto 0" }} role="img" aria-label={tr("표준 코돈표", "Standard codon table")}>
      {els}
    </svg>
  );
}

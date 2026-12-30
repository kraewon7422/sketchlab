import type React from "react";
import { useEffect, useMemo, useRef, useState, type ReactElement } from "react";
import { tr } from "../../../../i18n";
import { btn, Controls, fit2d, K, KeyRow, localXY, MONO, narrow, Note, Num, Pills, PlayBtn, Readout, ResetBtn, TogglePill, useOrbit, useTick, type ViewProps } from "../kit";
import { render, type Cam, type Prim, type V3 } from "../three";
import { aa3, aaClass, alignSeq, assignSS, bestPartner, contactFraction, covariation, distMatrix, foldFit, foldStep, makeFold, precision, quantile, simulateMsa, topPairs, type Fold, type Msa, type Pair } from "./alphafold";
import { cartoon, extent, hydroColor, plddtColor, rainbow, SS_COLOR, superpose, toV3 } from "./protein";
import { AF_MODELS, PROTEINS, type AfModel } from "./proteinData";
import type { AfProtein, AlphaFoldState } from "./state";

/**
 * AlphaFold가 단백질 구조를 맞히는 흐름 — 고등학생용 5단계.
 *   ① 서열 ② MSA·공진화(예시로 만든 정렬 — 실제 자료 아님) ③ 거리 지도 ④ 구조 만들기(거리 맞추기 + 재활용) ⑤ 신뢰도(pLDDT)
 * 실제 자료: AlphaFold DB 모델의 좌표·pLDDT, PDB 실험 구조. 계산은 alphafold.ts (시험 있음).
 */

type Props = ViewProps<AlphaFoldState>;

interface Data {
  key: AfProtein;
  m: AfModel;
  p: V3[];
  n: number;
  D: Float64Array;
  ss: string;
  /** 실험 구조 (미오글로빈 1MBN · GFP 1EMA) — 서열 정렬로 맞춘 짝 [AF 칸, 실험 칸] */
  exp?: { pdb: string; p: V3[]; pairs: Array<[number, number]> };
}

const DATA = new Map<string, Data>();
function dataOf(key: AfProtein): Data {
  let d = DATA.get(key);
  if (d) return d;
  const m = AF_MODELS.find((x) => x.key === key) ?? AF_MODELS[0]!;
  const p = toV3(m.ca);
  const ch = PROTEINS.find((x) => x.key === key)?.chains[0];
  d = { key, m, p, n: p.length, D: distMatrix(p), ss: assignSS(p) };
  if (ch) d.exp = { pdb: key === "myoglobin" ? "1MBN" : "1EMA", p: toV3(ch.ca), pairs: alignSeq(m.seq, ch.seq) };
  DATA.set(key, d);
  return d;
}

interface Cov {
  msa: Msa;
  C: Float64Array;
  top: Pair[];
  prec: number;
  base: number;
  scale: number;
}
const ROWS = 40;
const COV = new Map<string, Cov>();
function covOf(d: Data, seed: number): Cov {
  const k = `${d.key}:${seed}`;
  let c = COV.get(k);
  if (c) return c;
  const msa = simulateMsa(d.m.seq, d.D, ROWS, seed);
  const C = covariation(msa.seqs);
  const top = topPairs(C, d.n, Math.floor(d.n / 2));
  c = { msa, C, top, prec: precision(top, d.D, d.n), base: contactFraction(d.D, d.n), scale: quantile(C, 0.995) };
  if (COV.size > 12) COV.clear();
  COV.set(k, c);
  return c;
}

const FONT = "'Pretendard Variable', system-ui, sans-serif";
const CLASS_NAME = (): string[] => [tr("소수성", "hydrophobic"), tr("중간", "in between"), tr("극성", "polar"), tr("음전하 −", "negative −"), tr("양전하 +", "positive +")];
const CLASS_COLOR = ["#EA580C", "#D6C7A1", "#60A5FA", "#DC2626", "#2563EB"];
const resName = (d: Data, i: number) => `${i + 1} ${aa3(d.m.seq[i] ?? "")}`;

const STEPS = (): Array<{ v: number; label: string }> => [
  { v: 1, label: tr("① 서열", "① Sequence") },
  { v: 2, label: tr("② MSA·공진화", "② MSA · co-evolution") },
  { v: 3, label: tr("③ 거리 지도", "③ Distance map") },
  { v: 4, label: tr("④ 구조 만들기", "④ Build the structure") },
  { v: 5, label: tr("⑤ 신뢰도", "⑤ Confidence") },
];

export default function AlphaFoldView({ st, set, W, interactive }: Props): ReactElement {
  const key: AfProtein = st.protein === "gfp" || st.protein === "proinsulin" ? st.protein : "myoglobin";
  const d = dataOf(key);
  const seed = st.seed ?? 1;
  const step = Math.min(5, Math.max(1, Math.round(st.step) || 1));
  const p = { d, st, set, W, interactive, seed };
  return (
    <div>
      <Pills label={tr("단계", "Step")} value={step} onChange={(v) => set({ step: v }, true, tr("단계 바꾸기", "Change step"))} options={STEPS()} style={{ marginTop: 0, marginBottom: 8 }} />
      {step === 1 && <SeqStep key={key} {...p} />}
      {step === 2 && <MsaStep key={`${key}:${seed}`} {...p} />}
      {step === 3 && <MapStep key={key} {...p} />}
      {step === 4 && <FoldStep {...p} />}
      {step === 5 && <ConfStep key={key} {...p} />}
      <Pills
        label={tr("단백질", "Protein")}
        value={key}
        onChange={(v) => set({ protein: v }, true, tr("단백질 바꾸기", "Change protein"))}
        options={[
          { v: "myoglobin", label: tr("미오글로빈", "Myoglobin") },
          { v: "gfp", label: "GFP" },
          { v: "proinsulin", label: tr("프리프로인슐린", "Preproinsulin") },
        ]}
      />
      <div style={{ textAlign: "center", fontSize: 11, color: K.grey, marginTop: 6, wordBreak: "keep-all", lineHeight: 1.4 }}>
        {tr("모델·pLDDT: AlphaFold DB (CC BY 4.0; Jumper 2021, Varadi 2024) · 실험 구조: PDB 1MBN, 1EMA", "Models & pLDDT: AlphaFold DB (CC BY 4.0; Jumper 2021, Varadi 2024) · Experiments: PDB 1MBN, 1EMA")}
      </div>
    </div>
  );
}

interface StepProps extends Props {
  d: Data;
  seed: number;
}

// ─────────────────────────────── ① 서열

function SeqStep({ d, W, interactive }: StepProps): ReactElement {
  const nar = narrow(W);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [sel, setSel] = useState<number | null>(null);
  const cell = nar ? 14 : 17;
  const numW = 26;
  const blockW = 10 * cell + 5;
  const bpr = Math.max(1, Math.floor((W - 8 - numW) / blockW));
  const perRow = bpr * 10;
  const rows = Math.ceil(d.n / perRow);
  const rowH = cell + 5;
  const x0 = Math.max(4, Math.floor((W - (numW + bpr * blockW)) / 2));
  const H = rows * rowH + 4;
  const at = (i: number): [number, number] => {
    const r = Math.floor(i / perRow);
    const c = i % perRow;
    return [x0 + numW + Math.floor(c / 10) * blockW + (c % 10) * cell, 2 + r * rowH];
  };

  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const g = fit2d(c, W, H);
    if (!g) return;
    g.clearRect(0, 0, W, H);
    g.textBaseline = "middle";
    g.fillStyle = K.grey;
    g.font = `10px ${MONO}`;
    g.textAlign = "right";
    for (let r = 0; r < rows; r++) g.fillText(String(r * perRow + 1), x0 + numW - 5, 2 + r * rowH + cell / 2);
    g.textAlign = "center";
    g.font = `700 ${nar ? 9.5 : 11}px ${FONT}`;
    for (let i = 0; i < d.n; i++) {
      const a = d.m.seq[i]!;
      const [x, y] = at(i);
      const k = aaClass(a);
      g.fillStyle = hydroColor(a);
      g.beginPath();
      g.roundRect(x + 0.5, y, cell - 1.5, cell, 3);
      g.fill();
      if (sel === i) {
        g.strokeStyle = K.ink;
        g.lineWidth = 2;
        g.stroke();
      }
      g.fillStyle = k === 1 ? K.ink : "#fff";
      g.fillText(a, x + cell / 2 - 0.25, y + cell / 2 + 0.5);
    }
  });

  const tap = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!interactive) return;
    const [x, y] = localXY(e, e.currentTarget, W, H);
    for (let i = 0; i < d.n; i++) {
      const [cx, cy] = at(i);
      if (x >= cx && x < cx + cell && y >= cy && y < cy + rowH) return setSel(i === sel ? null : i);
    }
    setSel(null);
  };

  return (
    <div>
      <canvas ref={canvas} onPointerDown={tap} style={{ width: W, height: H, display: "block" }} aria-label={tr(`아미노산 서열 ${d.n}개 (누르면 이름)`, `Amino-acid sequence, ${d.n} residues (tap for names)`)} />
      <Readout>
        {tr("길이 ", "Length ")}
        <Num>{d.n}</Num>
        {tr("개 아미노산", " amino acids")}
        {sel !== null && (
          <>
            {" · "}
            <Num color={hydroColor(d.m.seq[sel]!)}>{resName(d, sel)}</Num>
            {` (${CLASS_NAME()[aaClass(d.m.seq[sel]!)]})`}
          </>
        )}
      </Readout>
      <KeyRow items={CLASS_COLOR.map((c, i) => ({ color: c, label: CLASS_NAME()[i]!, dot: true }))} />
      <Note>
        {tr(
          "AlphaFold에 넣어 주는 것은 이 글자 줄 하나다. AlphaFold는 이 서열로 데이터베이스에서 친척 서열들을 찾아(②) 함께 보고 3차원 모양을 맞힌다. 이 방법(AlphaFold 2, 2020년 발표)을 만든 허사비스와 점퍼는 2024년 노벨 화학상의 절반을 받았다.",
          "What you give AlphaFold is this one string: the order of the 20 kinds of amino acid. It then searches databases for related sequences (step ②) and predicts the 3D shape from them. Hassabis and Jumper, who built this method (AlphaFold 2, presented in 2020), shared half of the 2024 Nobel Prize in Chemistry.",
        )}
        {d.key === "myoglobin" && tr(" 맨 앞 M(메티오닌)은 번역 시작 신호라 실험 구조 1MBN에는 없다.", " The first M (methionine) is the start signal of translation and is missing from the experimental structure 1MBN.")}
      </Note>
    </div>
  );
}

// ─────────────────────────────── ② MSA · 공진화

function MsaStep({ d, W, interactive, set, seed }: StepProps): ReactElement {
  const nar = narrow(W);
  const cov = covOf(d, seed);
  const { msa, C, top } = cov;
  const canvas = useRef<HTMLCanvasElement>(null);
  const [k, setK] = useState(0);
  const [pick, setPick] = useState<Pair | null>(null);
  const sel: Pair = pick ?? top[k] ?? { i: 0, j: 6, s: 0 };
  const padL = 6;
  const plotW = W - 12;
  const cw = plotW / d.n;
  const arcH = nar ? 54 : 70;
  const rh = nar ? 3 : 4;
  const msaY = arcH + 4;
  const msaH = ROWS * rh;
  const tickY = msaY + msaH + 12;
  const stripY = tickY + 10;
  const labW = 62;
  const sw = (W - padL * 2 - labW) / ROWS;
  const sh = 18;
  const H = stripY + sh * 2 + 6 + 4;
  const nArc = Math.min(24, top.length);
  const q = msa.seqs[0]!;
  const changed = (r: number, i: number) => msa.seqs[r]![i] !== q[i];
  let ci = 0;
  let cj = 0;
  let both = 0;
  for (let r = 1; r < ROWS; r++) {
    const a = changed(r, sel.i);
    const b = changed(r, sel.j);
    if (a) ci++;
    if (b) cj++;
    if (a && b) both++;
  }

  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const g = fit2d(c, W, H);
    if (!g) return;
    g.clearRect(0, 0, W, H);
    const xc = (i: number) => padL + (i + 0.5) * cw;
    // 공진화 상위 쌍 → 호
    const arc = (pr: Pair, on: boolean) => {
      const a = xc(pr.i);
      const b = xc(pr.j);
      const h = Math.min(arcH - 6, 10 + (Math.abs(pr.j - pr.i) / d.n) * arcH * 1.4);
      g.strokeStyle = on ? K.purple : "rgba(124,58,237,0.28)";
      g.lineWidth = on ? 2.2 : 1;
      g.beginPath();
      g.moveTo(a, arcH);
      g.bezierCurveTo(a, arcH - h * 1.33, b, arcH - h * 1.33, b, arcH);
      g.stroke();
    };
    for (let t = 0; t < nArc; t++) arc(top[t]!, false);
    arc(sel, true);
    // 정렬 한눈에: 사람 서열과 같은 칸은 연한 회색, 바뀐 칸은 아미노산 성질 색
    for (let r = 0; r < ROWS; r++)
      for (let i = 0; i < d.n; i++) {
        const a = msa.seqs[r]![i]!;
        g.fillStyle = r === 0 || a !== q[i] ? hydroColor(a) : "#ECEEF2";
        g.fillRect(padL + i * cw, msaY + r * rh, Math.max(cw - (cw > 3 ? 0.4 : 0), 0.6), rh - (r === 0 ? 0 : 0.5));
      }
    g.strokeStyle = K.ink;
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(padL, msaY + rh + 0.5);
    g.lineTo(padL + plotW, msaY + rh + 0.5);
    g.stroke();
    // 고른 두 열
    g.strokeStyle = K.purple;
    g.lineWidth = 1.5;
    for (const i of [sel.i, sel.j]) g.strokeRect(padL + i * cw - 1.5, msaY - 2, cw + 3, msaH + 4);
    // 눈금
    g.fillStyle = K.grey;
    g.font = `10px ${MONO}`;
    g.textAlign = "center";
    g.textBaseline = "alphabetic";
    for (const v of [1, 50, 100, 150, 200]) if (v <= d.n) g.fillText(String(v), Math.max(padL + 6, xc(v - 1)), tickY);
    // 두 열 확대: 종 40개를 가로로
    const strip = (i: number, y: number) => {
      g.fillStyle = K.ink;
      g.font = `600 11.5px ${FONT}`;
      g.textAlign = "left";
      g.textBaseline = "middle";
      g.fillText(`${tr("자리", "pos")} ${i + 1}`, padL, y + sh / 2);
      for (let r = 0; r < ROWS; r++) {
        const a = msa.seqs[r]![i]!;
        const ch = r === 0 || a !== q[i];
        const x = padL + labW + r * sw;
        g.fillStyle = ch ? hydroColor(a) : "#ECEEF2";
        g.fillRect(x, y, sw - 0.8, sh);
        if (sw >= 10) {
          g.fillStyle = ch ? (aaClass(a) === 1 ? K.ink : "#fff") : K.grey;
          g.font = `700 10px ${FONT}`;
          g.textAlign = "center";
          g.fillText(a, x + (sw - 0.8) / 2, y + sh / 2 + 0.5);
        }
      }
    };
    strip(sel.i, stripY);
    strip(sel.j, stripY + sh + 6);
  });

  const tap = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!interactive) return;
    const [x, y] = localXY(e, e.currentTarget, W, H);
    if (y > msaY + msaH + 4) return;
    const i = Math.max(0, Math.min(d.n - 1, Math.floor((x - padL) / cw)));
    const b = bestPartner(C, d.n, i);
    setPick({ i: Math.min(i, b.j), j: Math.max(i, b.j), s: b.s });
  };
  const go = (dk: number) => {
    setPick(null);
    setK((v) => (v + dk + nArc) % Math.max(1, nArc));
  };
  const dist = d.D[sel.i * d.n + sel.j]!;

  return (
    <div>
      <Readout style={{ color: K.grey, marginTop: 0, marginBottom: 2 }}>{tr(`예시로 만든 정렬 (실제 데이터 아님) · ${ROWS}종 × ${d.n}자리`, `Simulated alignment (not real data) · ${ROWS} species × ${d.n} positions`)}</Readout>
      <canvas ref={canvas} onPointerDown={tap} style={{ width: W, height: H, display: "block", cursor: interactive ? "pointer" : undefined }} aria-label={tr("예시 다중 서열 정렬 (열을 누르면 가장 함께 바뀌는 짝)", "Simulated multiple sequence alignment (tap a column to see its partner)")} />
      <Readout>
        {tr("자리 ", "Positions ")}
        <Num color={K.purple}>{sel.i + 1}</Num>
        {" ↔ "}
        <Num color={K.purple}>{sel.j + 1}</Num>
        {tr(" · 함께 바뀐 종 ", " · changed together: ")}
        <Num>
          {both}/{Math.max(ci, cj)}
        </Num>
        {" · "}
        <span style={{ whiteSpace: "nowrap" }}>
          {tr("AF 모델 거리 ", "AF model distance ")}
          <Num color={dist < 8 ? K.green : K.grey}>{dist.toFixed(1)} Å</Num>
        </span>
      </Readout>
      <Readout style={{ marginTop: 0 }}>
        {tr(`점수 상위 ${top.length}쌍 중 AF 모델에서 맞닿은 쌍 `, `Top ${top.length} pairs that touch in the AF model: `)}
        <Num color={K.green}>{Math.round(cov.prec * 100)}%</Num>{" "}
        <span style={{ whiteSpace: "nowrap" }}>
          {tr("(아무 쌍이나 고르면 ", "(random pairs: ")}
          <Num>{(cov.base * 100).toFixed(1)}%</Num>
          {")"}
        </span>
      </Readout>
      <Controls>
        <button type="button" style={btn} disabled={!interactive} onClick={() => go(-1)}>
          {tr("◀ 이전 쌍", "◀ Previous pair")}
        </button>
        <button type="button" style={btn} disabled={!interactive} onClick={() => go(1)}>
          {tr("다음 쌍 ▶", "Next pair ▶")}
        </button>
        <ResetBtn label={tr("새 예시 정렬", "New example")} disabled={!interactive} onClick={() => set({ seed: seed + 1 }, true, tr("새 예시 정렬", "New example alignment"))} />
      </Controls>
      <Note>
        {tr(
          "실제 AlphaFold는 데이터베이스에서 친척 단백질 서열 수천 개를 찾아 줄을 맞춘다(MSA). 이 정렬은 원리를 보이려고 지어낸 것이다: 3D에서 맞닿은 자리 일부가 함께 바뀌도록 만들었다. 한 자리가 바뀌면 맞닿은 짝도 따라 바뀌어야 모양이 유지되므로, 함께 변하는 열(보라색 호)은 3D에서 가까울 가능성이 크다. 점수는 상호 정보량(APC 보정)이다.",
          "The real AlphaFold searches databases for thousands of related sequences and lines them up (an MSA). This alignment is invented to show the idea: some positions that touch in 3D were made to change together. When one position mutates, its contact partner has to change too to keep the shape, so columns that vary together (purple arcs) are likely close in 3D. The score is mutual information with APC correction.",
        )}
        {d.key === "proinsulin" && tr(" 프리프로인슐린 모델은 맞닿은 쌍이 거의 없어서 이 예시에도 신호가 거의 없다.", " The preproinsulin model has almost no contacts, so even this example carries almost no signal.")}
      </Note>
    </div>
  );
}

// ─────────────────────────────── ③ 거리 지도

const DIST_STOPS: Array<[number, [number, number, number]]> = [
  [0, [8, 48, 107]],
  [0.33, [47, 127, 193]],
  [0.6, [183, 212, 234]],
  [1, [255, 255, 255]],
];
function distRGB(dv: number): [number, number, number] {
  const t = Math.min(1, dv / 24);
  for (let k = 1; k < DIST_STOPS.length; k++) {
    const [t1, c1] = DIST_STOPS[k]!;
    const [t0, c0] = DIST_STOPS[k - 1]!;
    if (t <= t1) {
      const f = (t - t0) / (t1 - t0);
      return [c0[0] + (c1[0] - c0[0]) * f, c0[1] + (c1[1] - c0[1]) * f, c0[2] + (c1[2] - c0[2]) * f];
    }
  }
  return [255, 255, 255];
}
const PURPLE: [number, number, number] = [109, 40, 217];

function MapStep({ d, W, interactive, seed }: StepProps): ReactElement {
  const nar = narrow(W);
  const cov = covOf(d, seed);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [cellSel, setCellSel] = useState<[number, number] | null>(null);
  const S = Math.min(W - 44, nar ? 400 : 420);
  const x0 = Math.round((W - S) / 2 + 14);
  const y0 = 14;
  const H = y0 + S + 4;
  const img = useMemo(() => {
    if (typeof document === "undefined") return null;
    const n = d.n;
    const o = document.createElement("canvas");
    o.width = n;
    o.height = n;
    const og = o.getContext("2d");
    if (!og) return null;
    const im = og.createImageData(n, n);
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        let c: [number, number, number];
        if (i === j) c = [31, 41, 55];
        else if (j > i) c = distRGB(d.D[i * n + j]!);
        else {
          const v = Math.max(0, Math.min(1, cov.C[i * n + j]! / cov.scale));
          c = [255 + (PURPLE[0] - 255) * v, 255 + (PURPLE[1] - 255) * v, 255 + (PURPLE[2] - 255) * v];
        }
        const o4 = (i * n + j) * 4;
        im.data[o4] = c[0];
        im.data[o4 + 1] = c[1];
        im.data[o4 + 2] = c[2];
        im.data[o4 + 3] = 255;
      }
    og.putImageData(im, 0, 0);
    return o;
  }, [d, cov]);

  useEffect(() => {
    const c = canvas.current;
    if (!c || !img) return;
    const g = fit2d(c, W, H);
    if (!g) return;
    g.clearRect(0, 0, W, H);
    g.imageSmoothingEnabled = false;
    g.drawImage(img, x0, y0, S, S);
    const u = S / d.n;
    // 2차 구조 띠 (위 · 왼쪽)
    for (let i = 0; i < d.n; i++) {
      const s = d.ss[i] as "H" | "E" | "-";
      if (s === "-") continue;
      g.fillStyle = SS_COLOR[s];
      g.fillRect(x0 + i * u, y0 - 8, Math.max(u, 0.8), 5);
      g.fillRect(x0 - 8, y0 + i * u, 5, Math.max(u, 0.8));
    }
    g.strokeStyle = K.line;
    g.lineWidth = 1;
    g.strokeRect(x0 - 0.5, y0 - 0.5, S + 1, S + 1);
    // 눈금 (왼쪽)
    g.fillStyle = K.grey;
    g.font = `10px ${MONO}`;
    g.textAlign = "right";
    g.textBaseline = "middle";
    for (const v of [1, 50, 100, 150, 200]) if (v <= d.n) g.fillText(String(v), x0 - 11, y0 + (v - 0.5) * u);
    // 이름 (흰 테두리 글씨)
    const label = (t: string, x: number, y: number, al: CanvasTextAlign, col: string) => {
      g.font = `600 11.5px ${FONT}`;
      g.textAlign = al;
      g.textBaseline = "middle";
      g.lineWidth = 3.5;
      g.strokeStyle = "rgba(255,255,255,0.92)";
      g.strokeText(t, x, y);
      g.fillStyle = col;
      g.fillText(t, x, y);
    };
    label(tr("AF 모델 거리 (예측)", "AF model distances (predicted)"), x0 + S - 6, y0 + 12, "right", "#0B3B7A");
    label(tr("공진화 점수 (예시)", "Co-evolution score (example)"), x0 + 6, y0 + S - 12, "left", K.purple);
    if (cellSel) {
      const [i, j] = cellSel;
      g.strokeStyle = K.orange;
      g.lineWidth = 1;
      g.setLineDash([3, 3]);
      g.beginPath();
      g.moveTo(x0, y0 + (i + 0.5) * u);
      g.lineTo(x0 + S, y0 + (i + 0.5) * u);
      g.moveTo(x0 + (j + 0.5) * u, y0);
      g.lineTo(x0 + (j + 0.5) * u, y0 + S);
      g.stroke();
      g.setLineDash([]);
      g.lineWidth = 2;
      g.strokeRect(x0 + j * u - 2, y0 + i * u - 2, u + 4, u + 4);
    }
  });

  const tap = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!interactive) return;
    const [x, y] = localXY(e, e.currentTarget, W, H);
    const j = Math.floor(((x - x0) / S) * d.n);
    const i = Math.floor(((y - y0) / S) * d.n);
    if (i < 0 || j < 0 || i >= d.n || j >= d.n) return setCellSel(null);
    setCellSel([i, j]);
  };
  const lo = cellSel ? Math.min(...cellSel) : 0;
  const hi = cellSel ? Math.max(...cellSel) : 0;
  const dv = d.D[lo * d.n + hi]!;
  const cv = cov.C[lo * d.n + hi]! / cov.scale;

  return (
    <div>
      <canvas ref={canvas} onPointerDown={tap} style={{ width: W, height: H, display: "block", cursor: interactive ? "crosshair" : undefined }} aria-label={tr("잔기 쌍 거리 지도 (누르면 거리)", "Residue-pair distance map (tap for distance)")} />
      <Readout>
        {cellSel ? (
          <>
            {tr("잔기 ", "Residues ")}
            <Num>{resName(d, cellSel[0])}</Num>
            {" – "}
            <Num>{resName(d, cellSel[1])}</Num>
            {": "}
            <Num color={dv < 8 && lo !== hi ? K.green : K.ink}>{lo === hi ? "0" : dv.toFixed(1)} Å</Num>
            {lo !== hi && (
              <>
                {tr(" · 공진화 ", " · co-evolution ")}
                <Num color={K.purple}>{Math.max(0, cv).toFixed(2)}</Num>
              </>
            )}
          </>
        ) : (
          tr("진할수록 가깝다 · 칸을 누르면 거리", "Darker = closer · tap a cell for the distance")
        )}
      </Readout>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: "4px 14px", fontSize: 11.5, color: K.ink, marginTop: 4 }}>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 5, whiteSpace: "nowrap" }}>
          <span style={{ fontFamily: MONO }}>0</span>
          <span style={{ width: 70, height: 8, borderRadius: 2, background: "linear-gradient(90deg, rgb(8,48,107), rgb(47,127,193) 33%, rgb(183,212,234) 60%, #fff)", border: `1px solid ${K.line}` }} />
          <span style={{ fontFamily: MONO }}>24 Å+</span>
        </span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 5, whiteSpace: "nowrap" }}>
          {tr("공진화 낮음", "co-evolution low")}
          <span style={{ width: 50, height: 8, borderRadius: 2, background: "linear-gradient(90deg, #fff, rgb(109,40,217))", border: `1px solid ${K.line}` }} />
          {tr("높음", "high")}
        </span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 5, whiteSpace: "nowrap" }}>
          <span style={{ width: 9, height: 9, borderRadius: 9, background: SS_COLOR.H }} />
          {tr("나선", "helix")}
          <span style={{ width: 9, height: 9, borderRadius: 9, background: SS_COLOR.E, marginLeft: 6 }} />
          {tr("병풍", "strand")}
        </span>
      </div>
      <Note>
        {tr(
          "AlphaFold 안에는 잔기 쌍마다 정보를 담은 N×N 표(쌍 표현)가 있고, 신경망이 이 표를 여러 번 고친다. 위 삼각형은 완성된 AF 모델의 Cα 거리, 아래 삼각형은 ②의 예시 공진화 점수다. 나선은 대각선을 따라 붙은 굵은 띠로, 병풍 가닥끼리는 대각선과 떨어진 가는 줄무늬로 보인다.",
          "Inside AlphaFold is an N×N table with information about every residue pair (the pair representation), which the network refines many times. The upper triangle is the Cα distance in the finished AF model; the lower triangle is the example co-evolution score from step ②. Helices show up as thick bands along the diagonal, paired β-strands as thin stripes away from it.",
        )}
      </Note>
    </div>
  );
}

// ─────────────────────────────── ④ 구조 만들기

function FoldStep({ d, st, set, W, interactive, seed }: StepProps): ReactElement {
  const nar = narrow(W);
  const H = nar ? 320 : 380;
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const fold = useRef<Fold | null>(null);
  const pauseUntil = useRef(0);
  const zoom = useRef(0);
  const frame = useRef(0);
  const [run, setRun] = useState(0);
  const [info, setInfo] = useState({ pass: 0, rmsd: NaN });
  const { cam, handlers } = useOrbit({ yaw: 0.3, pitch: 0.25 });
  const ghost = useMemo(() => cartoon(d.p, "-".repeat(d.n), { color: () => "#9CA3AF", sub: 2, coil: 0.3, alpha: 0.35 }), [d]);
  const targetR = useMemo(() => extent(d.p), [d]);

  useEffect(() => {
    fold.current = makeFold(d.p, seed * 1000 + run);
    pauseUntil.current = performance.now() + 400;
    zoom.current = 0;
    setInfo({ pass: 0, rmsd: NaN });
  }, [d, seed, run]);

  // 접힘이 한 걸음 나아갔을 때만 겹치기·카툰을 다시 계산하고, 화면이 그대로면 그리지 않는다
  const cache = useRef<{ f: Fold | null; ver: number; rmsd: number; prims: Prim[]; want: number; sig: string }>({ f: null, ver: -1, rmsd: NaN, prims: [], want: 0, sig: "" });
  const ver = useRef(0);
  const draw = () => {
    const c = canvas.current;
    const f = fold.current;
    if (!c || !f) return null;
    const k = cache.current;
    if (k.f !== f || k.ver !== ver.current) {
      const fit = foldFit(f, d.p);
      k.f = f;
      k.ver = ver.current;
      k.rmsd = fit.rmsd;
      k.prims = cartoon(fit.p, d.ss, { color: (i) => rainbow(i / (d.n - 1)), sub: 3 });
      k.want = Math.max(targetR, extent(fit.p)) * 1.12;
      k.sig = "";
    }
    zoom.current = zoom.current ? zoom.current + (k.want - zoom.current) * 0.08 : k.want;
    const sig = `${k.ver}|${cam.current.yaw.toFixed(4)}|${cam.current.pitch.toFixed(4)}|${zoom.current.toFixed(3)}|${st.target ? 1 : 0}|${W}x${H}`;
    if (sig === k.sig) return k.rmsd;
    k.sig = sig;
    const g = fit2d(c, W, H);
    if (!g) return null;
    const camv: Cam = { yaw: cam.current.yaw, pitch: cam.current.pitch, zoom: zoom.current, persp: 0.004 };
    render(g, W, H, camv, st.target ? [...ghost, ...k.prims] : k.prims);
    return k.rmsd;
  };

  useTick(true, root, (dt) => {
    if (!cam.current.drag && !cam.current.touched) cam.current.yaw += dt * 0.2;
    const f = fold.current;
    if (!f) return;
    const now = performance.now();
    const before = f.pass;
    if (st.play && f.pass < 3 && now >= pauseUntil.current) {
      foldStep(f, 1);
      ver.current++;
      if (f.pass !== before) pauseUntil.current = now + 700;
    }
    const r = draw();
    frame.current++;
    if (r !== null && (frame.current % 6 === 0 || f.pass !== before)) setInfo((o) => (o.pass === f.pass && Math.abs(o.rmsd - r) < 0.05 ? o : { pass: f.pass, rmsd: r }));
  });

  const done = info.pass >= 3;
  const chip = (k: number) => {
    const on = info.pass === k;
    const past = info.pass > k;
    return (
      <span key={k} style={{ display: "inline-block", minWidth: 20, padding: "0 6px", margin: "0 2px", borderRadius: 999, fontFamily: MONO, fontSize: 12, lineHeight: "18px", textAlign: "center", color: on ? "#fff" : past ? K.ink : K.grey, background: on ? K.blue : past ? "#DCE7F7" : K.soft, border: `1px solid ${on ? K.blue : K.line}` }}>
        {k + 1}
      </span>
    );
  };

  return (
    <div ref={root}>
      <canvas ref={canvas} style={{ width: W, height: H, display: "block", touchAction: "none", cursor: interactive ? "grab" : undefined }} {...(interactive ? handlers : {})} aria-label={tr("거리 지도를 맞추며 접히는 사슬 (끌어서 돌리기)", "Chain folding to match the distance map (drag to rotate)")} />
      <Readout>
        <span style={{ whiteSpace: "nowrap" }}>
          {tr("재활용 ", "Recycle ")}
          {[0, 1, 2].map(chip)}
        </span>
        <span style={{ whiteSpace: "nowrap" }}>
          {" · RMSD "}
          <Num color={info.rmsd < 2 ? K.green : info.rmsd < 5 ? K.orange : K.ink}>{Number.isFinite(info.rmsd) ? `${info.rmsd.toFixed(1)} Å` : "–"}</Num>
          {tr(" (AF 모델과)", " (vs AF model)")}
          {done && tr(" · 다 접힘", " · done")}
        </span>
      </Readout>
      <Controls>
        <PlayBtn
          on={st.play && !done}
          label={done ? tr("다시 접기", "Fold again") : undefined}
          disabled={!interactive}
          onClick={() => {
            if (done) {
              setRun((v) => v + 1);
              if (!st.play) set({ play: true }, true, tr("재생", "Play"));
            } else set({ play: !st.play }, true, st.play ? tr("멈추기", "Pause") : tr("재생", "Play"));
          }}
        />
        <ResetBtn disabled={!interactive} onClick={() => setRun((v) => v + 1)} />
        <TogglePill on={!!st.target} onClick={() => interactive && set({ target: !st.target }, true, tr("목표 겹쳐 보기", "Show target"))}>
          {tr("목표(AF 모델) 겹쳐 보기", "Show target (AF model)")}
        </TogglePill>
      </Controls>
      <Note>
        {tr(
          "실제 AlphaFold의 구조 모듈은 신경망이 잔기마다 위치와 방향을 직접 고친다. 여기서는 흉내만 낸다: AF 모델의 거리 지도에 잡음을 섞어 목표로 삼고, 모든 쌍의 거리를 맞추도록 사슬을 조금씩 옮긴다. 재활용은 앞 결과를 다시 넣어 한 번 더 다듬는 것으로, 여기선 목표 잡음이 5 → 2 → 0.5 Å로 준다. 거리만으로는 오른손·왼손 모양(거울상)을 가를 수 없어서, 이어진 Cα 4개가 감긴 방향도 맞춘다.",
          "AlphaFold's real structure module is a network that directly updates each residue's position and orientation. This is only an imitation: it takes the AF model's distance map plus noise as the target and nudges the chain until every pair distance fits. Recycling feeds the result back in for another pass; here the target noise drops 5 → 2 → 0.5 Å. Distances alone cannot tell a shape from its mirror image, so the twist of every four consecutive Cα atoms is matched too.",
        )}
      </Note>
    </div>
  );
}

// ─────────────────────────────── ⑤ 신뢰도

const PRO_REGIONS = (): Array<{ a: number; b: number; label: string }> => [
  { a: 1, b: 24, label: tr("신호 펩타이드", "signal") },
  { a: 25, b: 54, label: tr("B 사슬", "B chain") },
  { a: 57, b: 87, label: tr("C 펩타이드", "C-peptide") },
  { a: 90, b: 110, label: tr("A 사슬", "A chain") },
];

function ConfStep({ d, st, set, W, interactive }: StepProps): ReactElement {
  const nar = narrow(W);
  const H = nar ? 300 : 360;
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const bars = useRef<HTMLCanvasElement>(null);
  const [sel, setSel] = useState<number | null>(null);
  const { cam, handlers } = useOrbit({ yaw: 0.3, pitch: 0.25 });
  const pl = d.m.plddt;
  const mean = pl.reduce((s, v) => s + v, 0) / pl.length;
  const overlay = !!d.exp && st.overlay;
  const pro = d.key === "proinsulin";
  const BH = pro ? 70 : 50;

  // 큰 단백질(GFP 238개)은 곡선을 덜 잘게 — 돌 때 화면이 끊기지 않게
  const sub = d.n > 200 ? 2 : 3;
  const af = useMemo(() => cartoon(d.p, d.ss, { color: (i) => plddtColor(pl[i] ?? 0), sub }), [d, pl, sub]);
  const ex = useMemo(() => {
    const e = d.exp;
    if (!e) return null;
    const A = e.pairs.map(([a]) => d.p[a]!);
    const B = e.pairs.map(([, b]) => e.p[b]!);
    const fit = superpose(A, B);
    return { rmsd: fit.rmsd, count: A.length, // 비교용 회색 사슬은 잔기 사이 곧은 막대로만 (그림 조각 수를 줄인다)
    prims: cartoon(fit.B, "-".repeat(fit.B.length), { color: () => "#4B5563", sub: 1, coil: 0.55, alpha: 0.5 }) };
  }, [d]);
  const R = useMemo(() => extent(d.p) * 1.02, [d]);

  const last = useRef("");
  const draw = () => {
    const c = canvas.current;
    if (!c) return;
    // 카메라·겹치기·크기가 그대로면 다시 그리지 않는다 (손으로 돌린 뒤 멈춰 있을 때)
    const sig = `${cam.current.yaw.toFixed(4)}|${cam.current.pitch.toFixed(4)}|${overlay ? 1 : 0}|${W}x${H}|${d.key}`;
    if (sig === last.current) return;
    last.current = sig;
    const g = fit2d(c, W, H);
    if (!g) return;
    const camv: Cam = { yaw: cam.current.yaw, pitch: cam.current.pitch, zoom: R, persp: 0.004 };
    render(g, W, H, camv, overlay && ex ? [...af, ...ex.prims] : af);
  };
  useTick(true, root, (dt) => {
    if (!cam.current.drag && !cam.current.touched) cam.current.yaw += dt * 0.2;
    draw();
  });

  // pLDDT 막대
  const bx0 = 26;
  const bw = W - bx0 - 6;
  const by0 = 4;
  const bh = 40;
  useEffect(() => {
    draw();
    const c = bars.current;
    if (!c) return;
    const g = fit2d(c, W, BH);
    if (!g) return;
    g.clearRect(0, 0, W, BH);
    const u = bw / d.n;
    // 세로축 30–100 (그보다 낮은 값은 바닥에 붙인다)
    const y = (v: number) => by0 + bh * (1 - Math.max(0, v - 30) / 70);
    g.font = `10px ${MONO}`;
    g.textAlign = "right";
    g.textBaseline = "middle";
    for (const v of [50, 70, 90]) {
      const lab = v !== 70;
      g.strokeStyle = K.grid;
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(bx0, y(v) + 0.5);
      g.lineTo(bx0 + bw, y(v) + 0.5);
      g.stroke();
      g.fillStyle = K.grey;
      if (lab) g.fillText(String(v), bx0 - 4, y(v));
    }
    for (let i = 0; i < d.n; i++) {
      g.fillStyle = plddtColor(pl[i]!);
      g.fillRect(bx0 + i * u, y(pl[i]!), Math.max(u - (u > 3 ? 0.5 : 0), 0.7), by0 + bh - y(pl[i]!));
    }
    g.strokeStyle = K.ink;
    g.beginPath();
    g.moveTo(bx0, by0 + bh + 0.5);
    g.lineTo(bx0 + bw, by0 + bh + 0.5);
    g.stroke();
    if (sel !== null) {
      g.strokeStyle = K.ink;
      g.lineWidth = 1.5;
      g.strokeRect(bx0 + sel * u - 1, by0 - 1, u + 2, bh + 2);
    }
    if (pro) {
      g.font = `11px ${FONT}`;
      g.textAlign = "center";
      g.textBaseline = "alphabetic";
      for (const r of PRO_REGIONS()) {
        const a = bx0 + (r.a - 1) * u;
        const b = bx0 + r.b * u;
        const yy = by0 + bh + 6;
        g.strokeStyle = K.grey;
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(a + 1, yy);
        g.lineTo(a + 1, yy + 4);
        g.lineTo(b - 1, yy + 4);
        g.lineTo(b - 1, yy);
        g.stroke();
        g.fillStyle = K.ink;
        g.fillText(r.label, (a + b) / 2, yy + 17);
      }
    }
  });

  const tapBar = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!interactive) return;
    const [x] = localXY(e, e.currentTarget, W, BH);
    const i = Math.floor(((x - bx0) / bw) * d.n);
    setSel(i >= 0 && i < d.n && i !== sel ? i : null);
  };
  const bands = [
    { c: plddtColor(95), label: tr("매우 높음 ≥90", "Very high ≥90") },
    { c: plddtColor(80), label: tr("높음 70–90", "High 70–90") },
    { c: plddtColor(60), label: tr("낮음 50–70", "Low 50–70") },
    { c: plddtColor(40), label: tr("매우 낮음 <50", "Very low <50") },
  ];

  return (
    <div ref={root}>
      <canvas ref={canvas} style={{ width: W, height: H, display: "block", touchAction: "none", cursor: interactive ? "grab" : undefined }} {...(interactive ? handlers : {})} aria-label={tr("pLDDT로 색칠한 AlphaFold 모델 (끌어서 돌리기)", "AlphaFold model coloured by pLDDT (drag to rotate)")} />
      <KeyRow items={bands.map((b) => ({ color: b.c, label: b.label, dot: true }))} />
      <canvas ref={bars} onPointerDown={tapBar} style={{ width: W, height: BH, display: "block", marginTop: 6, cursor: interactive ? "pointer" : undefined }} aria-label={tr("잔기별 pLDDT 막대 (누르면 값)", "pLDDT per residue (tap for value)")} />
      <Readout>
        {sel !== null ? (
          <>
            {tr("잔기 ", "Residue ")}
            <Num>{resName(d, sel)}</Num>
            {": pLDDT "}
            <Num>{pl[sel]}</Num>
          </>
        ) : (
          <>
            {tr("평균 pLDDT ", "Mean pLDDT ")}
            <Num>{mean.toFixed(0)}</Num>
          </>
        )}
        {overlay && ex && d.exp && (
          <>
            {tr(` · 실험 구조(${d.exp.pdb})와 Cα RMSD `, ` · Cα RMSD vs experiment (${d.exp.pdb}) `)}
            <Num color={K.green}>{ex.rmsd.toFixed(2)} Å</Num>
            {tr(` (${ex.count}쌍)`, ` (${ex.count} pairs)`)}
          </>
        )}
      </Readout>
      {d.exp && (
        <Controls>
          <TogglePill on={st.overlay} onClick={() => interactive && set({ overlay: !st.overlay }, true, tr("실험 구조 겹쳐 보기", "Overlay experiment"))}>
            {tr(`실험 구조(${d.exp.pdb}) 겹쳐 보기`, `Overlay experiment (${d.exp.pdb})`)}
          </TogglePill>
        </Controls>
      )}
      <Note>
        {tr(
          "pLDDT는 AlphaFold가 잔기마다 스스로 매긴 자신감(0–100)이다. 높으면 그 자리 모양이 실험과 잘 맞을 때가 많고, 50 아래는 대개 정해진 모양 없이 흔들리는 부분이다.",
          "pLDDT is AlphaFold's own confidence for each residue (0–100). High values usually match experiment well; below 50 is usually a region with no fixed shape.",
        )}
        {d.exp && tr(" 회색 실험 구조는 X선 결정학으로 잰 것이다.", " The grey experimental structure was measured by X-ray crystallography.")}
        {pro &&
          tr(
            " 프리프로인슐린 모델은 대부분 70 아래다. 신호 펩타이드는 세포 밖으로 나갈 때, C 펩타이드는 인슐린이 될 때 잘려 나간다. 점수가 낮은 곳의 좌표는 '이 모양이다'가 아니라 '잘 모르겠다'로 읽어야 한다.",
            " Most of the preproinsulin model is below 70. The signal peptide is cut off on the way out of the cell, and the C-peptide is cut out when insulin matures. Coordinates with low scores mean 'not sure', not 'this is the shape'.",
          )}
      </Note>
    </div>
  );
}

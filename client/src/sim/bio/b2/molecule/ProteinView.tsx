import { useEffect, useMemo, useRef, useState, type ReactElement } from "react";
import { tr } from "../../../../i18n";
import { selectPill } from "../../../physics/ui";
import { btn, Controls, fit2d, K, KeyRow, narrow, Note, Num, onBtn, Pills, Readout, useOrbit, useTick, type ViewProps } from "../kit";
import { render, rotate, type Cam, type Prim, type V3 } from "../three";
import { cartoon, extent, hetPrims, hydroColor, rainbow, SS_COLOR, toV3 } from "./protein";
import { PROTEINS, type ProteinStructure } from "./proteinData";
import type { ProteinColor, ProteinKey, ProteinState } from "./state";

/**
 * 3D 단백질 구조 — RCSB PDB의 실제 구조 6개를 카툰(나선 굵은 관 · 병풍 화살표 띠 · 고리 가는 관)으로 그린다.
 * 끌어서 돌리기 (기록 안 함), 가만히 두면 천천히 돈다. 잔기를 누르면 이름·번호·2차 구조를 보여 준다.
 * 계산은 protein.ts, 자료는 proteinData.ts, 그리기는 three.ts (캔버스 화가 알고리즘 — WebGL 문맥을 쓰지 않는다).
 */

interface Meta {
  pdb: string;
  year: number;
  ko: { name: string; desc: string };
  en: { name: string; desc: string };
}

const META: Record<ProteinKey, Meta> = {
  trpcage: {
    pdb: "1L2Y",
    year: 2002,
    ko: { name: "트립케이지", desc: "아미노산 20개뿐인 아주 작은 단백질. 나선과 고리가 트립토판 하나를 우리처럼 감싸고, 몇 마이크로초 만에 저절로 접힌다." },
    en: { name: "Trp-cage", desc: "A tiny protein of just 20 amino acids. A helix and a loop wrap a single tryptophan like a cage, and it folds by itself in a few microseconds." },
  },
  insulin: {
    pdb: "4INS",
    year: 1989,
    ko: { name: "인슐린", desc: "A 사슬(21개)과 B 사슬(30개)이 이황화 결합 2개로 묶인 호르몬이다. A 사슬 안에도 하나가 더 있다. 혈당을 낮춘다." },
    en: { name: "Insulin", desc: "A hormone made of an A chain (21) and a B chain (30) tied by two disulfide bonds, with one more inside the A chain. It lowers blood sugar." },
  },
  ubiquitin: {
    pdb: "1UBQ",
    year: 1987,
    ko: { name: "유비퀴틴", desc: "거의 모든 세포에 있는 작은 단백질. 다른 단백질에 붙어 '분해하라'는 표지가 된다. 병풍 다섯 가닥 위에 나선 하나가 얹혀 있다." },
    en: { name: "Ubiquitin", desc: "A small protein found in almost every cell. Attached to another protein it marks it for destruction. One helix lies across a five-stranded sheet." },
  },
  myoglobin: {
    pdb: "1MBN",
    year: 1958,
    ko: { name: "미오글로빈", desc: "근육에 산소를 저장한다. 나선 8개가 헴 하나를 감싸고, 헴 가운데 철 원자에 산소가 붙는다. X선으로 처음 밝혀진 단백질 구조다 (켄드루, 1958)." },
    en: { name: "Myoglobin", desc: "Stores oxygen in muscle. Eight helices hold one heme, and oxygen binds to the iron at its centre. The first protein structure solved by X-rays (Kendrew, 1958)." },
  },
  gfp: {
    pdb: "1EMA",
    year: 1996,
    ko: { name: "녹색 형광 단백질 (GFP)", desc: "해파리의 형광 단백질. 병풍 11가닥이 통을 만들고, 가운데 아미노산 세 개(65–67번)가 스스로 고리를 만들어 초록빛을 낸다. 2008년 노벨 화학상." },
    en: { name: "Green fluorescent protein (GFP)", desc: "A jellyfish protein. Eleven strands form a barrel, and three amino acids in the middle (65–67) cyclise into the chromophore that glows green. Nobel Prize in Chemistry 2008." },
  },
  hemoglobin: {
    pdb: "2HHB",
    year: 1984,
    ko: { name: "헤모글로빈", desc: "적혈구에서 산소를 나른다. α 사슬 2개와 β 사슬 2개가 헴을 하나씩 품어 산소 4개를 싣는다. 하나가 붙으면 나머지도 더 잘 붙는다." },
    en: { name: "Hemoglobin", desc: "Carries oxygen in red blood cells. Two α and two β chains each hold a heme, four oxygens in all. Once one binds, the others bind more easily." },
  },
};

const KEYS: ProteinKey[] = ["trpcage", "insulin", "ubiquitin", "myoglobin", "gfp", "hemoglobin"];
const CHAIN_COLOR = ["#2563EB", "#E2733F", "#16A34A", "#7C3AED"];
const AA3: Record<string, string> = { A: "Ala", R: "Arg", N: "Asn", D: "Asp", C: "Cys", Q: "Gln", E: "Glu", G: "Gly", H: "His", I: "Ile", L: "Leu", K: "Lys", M: "Met", F: "Phe", P: "Pro", S: "Ser", T: "Thr", W: "Trp", Y: "Tyr", V: "Val" };
const OFF = new WeakMap<HTMLCanvasElement, HTMLCanvasElement>();

/** 사슬 이름 — 헤모글로빈은 α·β, 인슐린은 A·B */
const chainName = (p: ProteinStructure, ci: number) => (p.key === "hemoglobin" ? ["α₁", "β₁", "α₂", "β₂"][ci] ?? p.chains[ci]!.id : p.chains[ci]!.id);

interface Built {
  p: ProteinStructure;
  ca: V3[][];
  zoom: number;
  base: Prim[][];
  het: Prim[];
}

function build(p: ProteinStructure, color: ProteinColor): Built {
  const ca = p.chains.map((c) => toV3(c.ca));
  const all = ca.flat();
  const total = all.length;
  const sub = total > 300 ? 2 : total > 120 ? 3 : total > 60 ? 4 : 6;
  let k0 = 0;
  const base = p.chains.map((c, ci) => {
    const off = k0;
    k0 += c.seq.length;
    const col = (i: number): string => {
      if (color === "rainbow") return rainbow(p.chains.length > 1 ? i / Math.max(1, c.seq.length - 1) : (off + i) / Math.max(1, total - 1));
      if (color === "chain") return CHAIN_COLOR[ci % CHAIN_COLOR.length]!;
      if (color === "hydro") return hydroColor(c.seq[i]!);
      return SS_COLOR[(c.ss[i] as "H" | "E" | "-") ?? "-"] ?? SS_COLOR["-"];
    };
    return cartoon(ca[ci]!, c.ss, { color: col, sub, coil: p.key === "trpcage" ? 0.6 : 0.45, edges: false });
  });
  const het: Prim[] = [];
  for (const h of p.het) het.push(...hetPrims(h.el, h.xyz, h.name === "CRO" ? "#16A34A" : undefined));
  for (const [c1, r1, c2, r2] of p.ssbond) het.push({ k: "rod", a: ca[c1]![r1]!, b: ca[c2]![r2]!, r: 0.32, c: "#EAB308" });
  return { p, ca, zoom: extent(all) * 1.12, base, het };
}

export default function ProteinView({ st, set, W, interactive }: ViewProps<ProteinState>): ReactElement {
  const root = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const nr = narrow(W);
  const key: ProteinKey = KEYS.includes(st.protein) ? st.protein : "myoglobin";
  const meta = META[key];
  const H = Math.round(Math.min(W * (nr ? 0.95 : 0.66), 480));
  const prot = PROTEINS.find((p) => p.key === key)!;
  // 사슬 하나뿐인 단백질에서 "사슬" 색은 뜻이 없다 → 2차 구조로
  const color: ProteinColor = st.color === "chain" && prot.chains.length < 2 ? "ss" : st.color;
  const B = useMemo(() => build(prot, color), [prot, color]);
  const [picked, setPicked] = useState<{ c: number; i: number } | null>(null);
  const down = useRef<{ x: number; y: number } | null>(null);
  const { cam, handlers } = useOrbit({ yaw: 0.4, pitch: 0.2 }, () => paint());

  const view = (): Cam => ({ yaw: cam.current.yaw, pitch: cam.current.pitch, zoom: B.zoom, persp: 0.012 });

  const paint = () => {
    const c = cv.current;
    if (!c) return;
    const g = fit2d(c, W, H);
    if (!g) return;
    const bg = g.createRadialGradient(W / 2, H * 0.45, 10, W / 2, H / 2, Math.max(W, H) * 0.7);
    bg.addColorStop(0, "#FFFFFF");
    bg.addColorStop(1, "#F1F4F8");
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);
    let off = OFF.get(c);
    if (!off) OFF.set(c, (off = document.createElement("canvas")));
    if (off.width !== c.width || off.height !== c.height) {
      off.width = c.width;
      off.height = c.height;
    }
    const og = off.getContext("2d")!;
    og.setTransform(c.width / W, 0, 0, c.height / H, 0, 0);
    const prims: Prim[] = B.base.flat();
    if (st.het) prims.push(...B.het);
    if (picked) {
      const p = B.ca[picked.c]?.[picked.i];
      if (p) prims.push({ k: "ball", p, r: 1.6, c: "#111827", a: 0.9 });
    }
    render(og, W, H, view(), prims);
    g.drawImage(off, 0, 0, W, H);
    // 1 nm 눈금
    const px = Math.min(W, H) / 2 / B.zoom * 10;
    const x0 = 14;
    const y0 = H - 14;
    g.strokeStyle = K.ink;
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(x0, y0);
    g.lineTo(x0 + px, y0);
    g.stroke();
    g.fillStyle = K.ink;
    g.font = "11.5px 'Pretendard Variable', Pretendard, system-ui, sans-serif";
    g.fillText("1 nm", x0, y0 - 6);
  };
  useEffect(paint);
  // 다른 단백질로 바꾸면 고른 잔기는 지운다
  useEffect(() => setPicked(null), [key]);

  // 큰 단백질(헤모글로빈)은 돌 때 30 fps로만 다시 그린다
  const acc = useRef(0);
  useTick(true, root, (dt) => {
    if (!st.spin || cam.current.drag) return;
    cam.current.yaw += dt * 0.3;
    acc.current += dt;
    if (B.ca.flat().length > 300 && acc.current < 1 / 30) return;
    acc.current = 0;
    paint();
  });

  // 잔기 누르기 — 화면에 투영한 Cα 중 가장 가까운 것 (가까운 쪽이 앞이면 그것)
  const pickAt = (sx: number, sy: number) => {
    const cm = view();
    const sc = Math.min(W, H) / 2 / cm.zoom;
    let best: { c: number; i: number; d: number; z: number } | null = null;
    B.ca.forEach((chain, ci) =>
      chain.forEach((p, i) => {
        const q = rotate(p, cm);
        const k = 1 / (1 - q[2] * cm.persp);
        const x = W / 2 + q[0] * sc * k;
        const y = H / 2 - q[1] * sc * k;
        const d = Math.hypot(x - sx, y - sy);
        if (d < 14 && (!best || d + (best.z - q[2]) * 0.3 < best.d)) best = { c: ci, i, d, z: q[2] };
      }),
    );
    setPicked(best ? { c: (best as { c: number }).c, i: (best as { i: number }).i } : null);
  };

  const h = interactive
    ? {
        ...handlers,
        onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
          down.current = { x: e.clientX, y: e.clientY };
          handlers.onPointerDown(e);
        },
        onPointerUp: (e: React.PointerEvent<HTMLElement>) => {
          handlers.onPointerUp();
          const d = down.current;
          down.current = null;
          if (d && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 5) {
            const r = e.currentTarget.getBoundingClientRect();
            pickAt(((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H);
          }
        },
        onPointerCancel: () => {
          down.current = null;
          handlers.onPointerCancel();
        },
      }
    : {};

  const residues = B.p.chains.reduce((s, c) => s + c.seq.length, 0);
  const ssAll = B.p.chains.map((c) => c.ss).join("");
  const pct = (ch: string) => Math.round((100 * ssAll.split("").filter((s) => s === ch).length) / Math.max(1, ssAll.length));

  const legend =
    color === "ss"
      ? [
          { color: SS_COLOR.H, label: tr("α 나선", "α helix"), dot: true },
          { color: SS_COLOR.E, label: tr("β 병풍", "β sheet"), dot: true },
          { color: SS_COLOR["-"], label: tr("고리", "Loop"), dot: true },
        ]
      : color === "rainbow"
        ? [
            { color: rainbow(0), label: tr("N 말단", "N-terminus"), dot: true },
            { color: rainbow(1), label: tr("C 말단", "C-terminus"), dot: true },
          ]
        : color === "chain"
          ? B.p.chains.map((_, ci) => ({ color: CHAIN_COLOR[ci % CHAIN_COLOR.length]!, label: tr(`사슬 ${chainName(B.p, ci)}`, `Chain ${chainName(B.p, ci)}`), dot: true }))
          : [
              { color: "#EA580C", label: tr("소수성", "Hydrophobic"), dot: true },
              { color: "#60A5FA", label: tr("극성", "Polar"), dot: true },
              { color: "#DC2626", label: tr("음전하", "Negative"), dot: true },
              { color: "#2563EB", label: tr("양전하", "Positive"), dot: true },
            ];
  if (st.het && B.p.het.some((x) => x.name === "HEM")) legend.push({ color: "#B45309", label: tr("헴 (철)", "Heme (iron)"), dot: true });
  if (st.het && B.p.het.some((x) => x.name === "CRO")) legend.push({ color: "#16A34A", label: tr("발색단", "Chromophore"), dot: true });
  if (st.het && B.p.ssbond.length) legend.push({ color: "#EAB308", label: tr("이황화 결합", "Disulfide bond"), dot: true });

  const pk = picked ? B.p.chains[picked.c] : null;

  return (
    <div ref={root}>
      <canvas
        ref={cv}
        {...h}
        style={{ display: "block", width: W, height: H, borderRadius: 10, touchAction: "none", cursor: interactive ? "grab" : undefined }}
        role="img"
        aria-label={tr(`${meta.ko.name} 3차원 구조 (PDB ${meta.pdb})`, `3D structure of ${meta.en.name} (PDB ${meta.pdb})`)}
      />
      <KeyRow items={legend} />
      <Readout>
        <b>{tr(meta.ko.name, meta.en.name)}</b>
        {" · PDB "}
        <Num>{meta.pdb}</Num>
        {tr(" · 아미노산 ", " · ")}
        <Num>{residues}</Num>
        {tr("개", " residues")}
        {B.p.chains.length > 1 && (
          <>
            {tr(" · 사슬 ", " · chains ")}
            <Num>{B.p.chains.length}</Num>
          </>
        )}
        <span style={{ whiteSpace: "nowrap" }}>
          {tr(" · 나선 ", " · helix ")}
          <Num color={SS_COLOR.H}>{pct("H")}%</Num>
          {tr(" · 병풍 ", " · sheet ")}
          <Num color="#B58900">{pct("E")}%</Num>
        </span>
      </Readout>
      {pk && picked && (
        <Readout style={{ marginTop: 0 }}>
          {tr("고른 잔기: ", "Picked: ")}
          <b>
            {AA3[pk.seq[picked.i]!] ?? pk.seq[picked.i]} {pk.start + picked.i}
          </b>
          {B.p.chains.length > 1 && tr(` (사슬 ${chainName(B.p, picked.c)})`, ` (chain ${chainName(B.p, picked.c)})`)}
          {" · "}
          {pk.ss[picked.i] === "H" ? tr("나선", "helix") : pk.ss[picked.i] === "E" ? tr("병풍", "sheet") : tr("고리", "loop")}
        </Readout>
      )}
      <Controls>
        <select aria-label={tr("단백질", "Protein")} value={key} disabled={!interactive} onChange={(e) => set({ protein: e.target.value as ProteinKey }, true, tr("단백질 고르기", "Choose a protein"))} style={selectPill}>
          {KEYS.map((k) => (
            <option key={k} value={k}>
              {tr(META[k].ko.name, META[k].en.name)}
            </option>
          ))}
        </select>
        <button type="button" style={st.spin ? onBtn : btn} aria-pressed={st.spin} disabled={!interactive} onClick={() => set({ spin: !st.spin }, true, tr("자동 회전", "Auto-rotate"))}>
          {tr("회전", "Spin")}
        </button>
        {(B.p.het.length > 0 || B.p.ssbond.length > 0) && (
          <button type="button" style={st.het ? onBtn : btn} aria-pressed={st.het} disabled={!interactive} onClick={() => set({ het: !st.het }, true, tr("보조 인자", "Cofactors"))}>
            {B.p.ssbond.length ? tr("이황화 결합", "Disulfides") : B.p.het.some((x) => x.name === "CRO") ? tr("발색단", "Chromophore") : tr("헴", "Heme")}
          </button>
        )}
      </Controls>
      <Pills
        label={tr("색칠", "Colour by")}
        value={color}
        onChange={(v) => set({ color: v }, true, tr("색칠 방식", "Colouring"))}
        options={[
          { v: "ss", label: tr("2차 구조", "Structure") },
          { v: "rainbow", label: tr("N→C", "N→C") },
          ...(B.p.chains.length > 1 ? [{ v: "chain" as const, label: tr("사슬", "Chain") }] : []),
          { v: "hydro", label: tr("소수성", "Hydrophobic") },
        ]}
      />
      <Note>
        {tr(
          `${meta.ko.desc} 소수성으로 칠하면 기름을 좋아하는 아미노산(주황)이 안쪽에 모인 것이 보인다. 구조: PDB ${meta.pdb} (${meta.year}), RCSB Protein Data Bank.`,
          `${meta.en.desc} Colour by hydrophobicity to see oily amino acids (orange) packed inside. Structure: PDB ${meta.pdb} (${meta.year}), RCSB Protein Data Bank.`,
        )}
      </Note>
    </div>
  );
}

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactElement, type ReactNode } from "react";
import { tr } from "../../i18n";
import { btn, onBtn, Slider } from "../../render/figureKit";
import { theme } from "../../render/theme";
import { readState, type SimAppProps } from "../types";
import { byId, CATS, ENTRIES, type Cat, type Entry, type Piezo } from "./catalog";
import { buildChain, dipoleSum, type PolymerId } from "./chains";
import { cof, mackay, mof5, zif8, type Frame } from "./frameworks";
import { add, buildSupercell, coordination, cross, dist, dot, dSpacing, hullFaces, millerPlanes, mul, neighbors, norm, siteFrac, sub, type Structure, type V3 } from "./lattice";
import { colorOf, pickAtom, projector, Scene3DView, useOrbit, type SAtom, type Scene, type View3 } from "./Scene3D";
import { CofSheet, Diffraction, Formula2D, PanZoom, PenroseTiles, SERIF, usePenrose, type Pan } from "./Views2D";

/**
 * 재료·결정 — 결정 구조·금속 화합물·압전체·MOF/COF·고분자·준결정을 한 상자에서.
 * 3D(단위 세포·초세포·다면체·밀러 면·압전 누르기/전기장)와 2D(반복 단위·타일링·층)를 항목마다 알맞게 고른다.
 */

interface St {
  id: string;
  view?: View3;
  style: "ball" | "fill";
  n: number;
  cell: boolean;
  poly: boolean;
  plane: boolean;
  hkl: V3;
  mode: "press" | "field";
  /** 누르는 응력 (MPa), 전기장 (kV/mm, +는 분극 방향) */
  press: number;
  field: number;
  pol: 1 | -1;
  gen: number;
  sym: boolean;
  diff: boolean;
  pan: Pan;
  phase: "alpha" | "beta";
  cof3d: boolean;
  pore: boolean;
  faces: boolean;
}

const DEF: St = { id: "nacl", style: "ball", n: 1, cell: true, poly: false, plane: false, hkl: [1, 1, 1], mode: "press", press: 0, field: 0, pol: 1, gen: 5, sym: false, diff: false, pan: { zoom: 1, x: 0, y: 0 }, phase: "beta", cof3d: false, pore: true, faces: true };
const DEF_VIEW: View3 = { yaw: -0.62, pitch: 0.36 };

/** 칩에 보일 짧은 이름 */
const SHORT: Record<string, [string, string]> = {
  nacl: ["NaCl", "NaCl"], cscl: ["CsCl", "CsCl"], diamond: ["다이아몬드", "Diamond"], graphite: ["흑연", "Graphite"], graphene: ["그래핀", "Graphene"], si: ["Si", "Si"],
  cu: ["Cu · fcc", "Cu · fcc"], fe: ["Fe · bcc", "Fe · bcc"], mg: ["Mg · hcp", "Mg · hcp"], zns: ["ZnS", "ZnS"], caf2: ["CaF₂", "CaF₂"], mgo: ["MgO", "MgO"],
  rutile: ["TiO₂ 루틸", "TiO₂ rutile"], perovskite: ["CaTiO₃", "CaTiO₃"], quartz: ["석영", "Quartz"], batio3: ["BaTiO₃", "BaTiO₃"], pzt: ["PZT", "PZT"], zno: ["ZnO", "ZnO"],
  aln: ["AlN", "AlN"], pvdf: ["PVDF", "PVDF"], mof5: ["MOF-5", "MOF-5"], zif8: ["ZIF-8", "ZIF-8"], cof1: ["COF-1", "COF-1"], cof5: ["COF-5", "COF-5"],
  pe: ["폴리에틸렌", "PE"], pvc: ["PVC", "PVC"], ptfe: ["테플론", "PTFE"], nylon66: ["나일론-6,6", "Nylon-6,6"], pet: ["PET", "PET"], ps: ["폴리스타이렌", "PS"],
  penrose: ["펜로즈 타일링", "Penrose tiling"], icosa: ["정이십면체 클러스터", "Icosahedral cluster"],
};

/** 공-막대에서 공 반지름 (Å) — Mol3D와 같은 값 */
const BALL: Record<string, number> = { H: 0.24, C: 0.36, N: 0.35, O: 0.34, F: 0.32, Cl: 0.42, B: 0.36, Zn: 0.44, Al: 0.5, Mn: 0.48 };
/** 공간 채움 (반데르발스 / 금속 반지름, Å) */
const VDW: Record<string, number> = { H: 1.1, C: 1.7, N: 1.55, O: 1.52, F: 1.47, Cl: 1.75, B: 1.92, Zn: 1.39, Al: 1.43, Mn: 1.27 };
/** 원자 번호 (구조 인자 근사 f ≈ Z) */
const Z: Record<string, number> = { H: 1, B: 5, C: 6, N: 7, O: 8, F: 9, Na: 11, Mg: 12, Al: 13, Si: 14, S: 16, Cl: 17, Ca: 20, Ti: 22, Mn: 25, Fe: 26, Cu: 29, Zn: 30, Zr: 40, Cs: 55, Ba: 56, Pb: 82 };

const LAMBDA_CU = 1.5406; // Cu Kα (Å)

/** 항목마다 처음 보기 — 석영은 나선이 보이게 2×2×2 + 사면체, 그래핀은 3×3 */
function initFor(id: string): Partial<St> {
  const e = byId(id);
  const sheet = e.view.t === "crystal" && e.view.st.sheet;
  return { n: sheet ? 3 : id === "quartz" ? 2 : 1, poly: ["quartz", "rutile", "perovskite", "batio3", "pzt"].includes(id) };
}

export default function MaterialApp(props: SimAppProps): ReactElement {
  const { data, width, interactive, commit, preview, setHeight } = props;
  const first = data.preset && ENTRIES.some((e) => e.id === data.preset) ? data.preset : DEF.id;
  const saved = readState<St>(data, { ...DEF, id: first, ...initFor(first) });
  const st: St = { ...saved, hkl: Array.isArray(saved.hkl) && saved.hkl.length === 3 ? saved.hkl : DEF.hkl, pan: saved.pan ?? DEF.pan };
  const entry = byId(st.id);
  const [cat, setCat] = useState<Cat>(entry.cats[0]!);
  useEffect(() => setCat((c) => (entry.cats.includes(c) ? c : entry.cats[0]!)), [entry]);
  const root = useRef<HTMLDivElement>(null);
  const W = Math.max(300, Math.round(width));

  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const fit = () => setHeight(Math.ceil(el.offsetHeight));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  });

  const save = (patch: Partial<St>, label: string) => commit({ state: JSON.stringify({ ...st, ...patch }) }, label);
  const peek = (patch: Partial<St>) => preview({ state: JSON.stringify({ ...st, ...patch }) });
  const pick = (id: string) => {
    if (id === st.id) return;
    const e = byId(id);
    // 항목을 바꾸면 그 항목에 맞는 처음 상태로 (보기 방식·확대는 그대로)
    save({ id, view: undefined, ...initFor(e.id), plane: false, press: 0, field: 0, pol: 1, pan: DEF.pan, cof3d: false }, tr("재료 바꾸기", "Change material"));
  };

  const pad = 14;
  const inner = W - pad * 2;
  return (
    <div ref={root} style={{ width: W, boxSizing: "border-box", background: theme.color.bg, border: "1px solid #E5E7EB", borderRadius: 14, boxShadow: "0 1px 2px rgba(17,24,39,0.04)", fontFamily: theme.font.ui, color: theme.color.ink, pointerEvents: interactive ? "auto" : "none", overflow: "hidden" }}>
      {/* 분류 · 항목 */}
      <div style={{ padding: `12px ${pad}px 10px`, borderBottom: "1px solid #F0F1F3", display: "grid", gap: 8 }}>
        <div role="tablist" aria-label={tr("분류", "Category")} style={{ display: "flex", flexWrap: "wrap", gap: 2 }}>
          {CATS.map((c) => (
            <button key={c.id} type="button" role="tab" aria-selected={cat === c.id} onClick={() => setCat(c.id)} style={tab(cat === c.id, interactive)}>
              {tr(c.ko, c.en)}
            </button>
          ))}
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
          {ENTRIES.filter((e) => e.cats.includes(cat)).map((e) => (
            <button key={e.id} type="button" aria-pressed={e.id === st.id} onClick={() => pick(e.id)} style={chip(e.id === st.id, interactive)}>
              {tr(...(SHORT[e.id] ?? [e.ko, e.en]))}
            </button>
          ))}
        </div>
      </div>
      {/* 제목 */}
      <div style={{ padding: `12px ${pad}px 4px`, display: "flex", alignItems: "baseline", flexWrap: "wrap", gap: "4px 10px" }}>
        <span style={{ fontSize: 17, fontWeight: 700, letterSpacing: -0.2, minWidth: 0 }}>{tr(entry.ko, entry.en)}</span>
        <span style={{ fontFamily: SERIF, fontSize: 17 }}>{entry.formula}</span>
        <span style={{ display: "inline-flex", gap: 6, marginLeft: "auto" }}>
          <Badge>{entry.dim}</Badge>
          {entry.schematic && <Badge tone="warm">{tr("모식도", "Schematic")}</Badge>}
        </span>
      </div>
      <Body key={entry.id} entry={entry} st={st} save={save} peek={peek} W={inner} pad={pad} interactive={interactive} />
      {/* 설명 */}
      <div style={{ padding: `4px ${pad}px 14px`, display: "grid", gap: 10 }}>
        <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.6, color: "#374151", wordBreak: "keep-all", overflowWrap: "anywhere" }}>{tr(entry.desc.ko, entry.desc.en)}</p>
        <dl style={{ margin: 0, display: "grid", gridTemplateColumns: inner > 520 ? "repeat(2, minmax(0, 1fr))" : "minmax(0, 1fr)", gap: "6px 18px" }}>
          {entry.facts.map((f) => (
            <div key={f.ko} style={{ display: "grid", gridTemplateColumns: "88px minmax(0, 1fr)", gap: 10, alignItems: "baseline", borderTop: "1px solid #F0F1F3", paddingTop: 6 }}>
              <dt style={{ fontSize: 12, color: theme.color.asymptote, wordBreak: "keep-all" }}>{tr(f.ko, f.en)}</dt>
              <dd style={{ margin: 0, fontSize: 13, fontFamily: /[가-힣]/.test(f.v) ? undefined : SERIF, wordBreak: "keep-all", overflowWrap: "anywhere" }}>{f.vEn ? tr(f.v, f.vEn) : f.v}</dd>
            </div>
          ))}
        </dl>
        <div style={{ fontSize: 11, color: theme.color.asymptote, lineHeight: 1.5, overflowWrap: "anywhere" }}>
          {tr("출처", "Source")} · {entry.src}
          {entry.piezo && ` · ${entry.piezo.src}`}
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────── 본문 (그림 + 조작)

interface BodyProps {
  entry: Entry;
  st: St;
  save: (p: Partial<St>, label: string) => void;
  peek: (p: Partial<St>) => void;
  W: number;
  pad: number;
  interactive: boolean;
}

function Body(p: BodyProps): ReactElement {
  const v = p.entry.view;
  if (v.t === "penrose") return <PenroseBody {...p} />;
  if (v.t === "cof" && !p.st.cof3d) return <Cof2DBody {...p} k={v.k} />;
  return <ThreeBody {...p} />;
}

/** 압전: 누르기·전기장에 따른 변형·분극 (모두 실제 단위 값과 그림용 과장 배율) */
function piezoState(pz: Piezo, st: St) {
  const sigMax = pz.Y < 10 ? 20 : 100; // 고분자는 20 MPa, 세라믹·결정은 100 MPa까지
  // 강유전체: 분극과 반대로 Ec보다 센 전기장 → 분극 뒤집힘
  const pol: 1 | -1 = pz.Ec !== undefined && st.mode === "field" && st.field * st.pol <= -pz.Ec ? (-st.pol as 1 | -1) : st.pol;
  const ferro = pz.Ec !== undefined;
  const s = ferro ? pol : 1;
  if (st.mode === "press") {
    const sig = st.press;
    const eps = -(sig / (pz.Y * 1000)); // 압축 변형 (음수)
    const dP = -pz.d * sig * 1e-4 * s; // μC/cm², 분극 방향 기준 (+ = 분극 쪽)
    const epsMax = sigMax / (pz.Y * 1000);
    return { pol, sigMax, eps, epsVis: (eps / epsMax) * 0.09, dP, dPmax: Math.abs(pz.d) * sigMax * 1e-4, Q: (pz.d * sig) / 10 };
  }
  const E = st.field;
  const S = pz.d * E * 1e-6 * s; // 분극 방향 전기장이면 d>0에서 늘어난다
  const Smax = Math.abs(pz.d) * pz.Emax * 1e-6;
  return { pol, sigMax, eps: S, epsVis: (S / Smax) * 0.09, dP: 0, dPmax: 1, Q: 0 };
}

/** 그림용 변형: 축 방향으로 가운데를 기준으로 늘이거나 줄인다 */
function strainer(axis: 0 | 2, eps: number, c: V3) {
  return (q: V3): V3 => {
    const r: V3 = [...q] as V3;
    r[axis] = c[axis] + (q[axis] - c[axis]) * (1 + eps);
    return r;
  };
}

function ThreeBody({ entry, st, save, peek, W, interactive }: BodyProps): ReactElement {
  const uid = useId().replace(/:/g, "");
  const v = entry.view;
  const pz = entry.piezo;
  const ps = pz ? piezoState(pz, st) : null;
  const pol = ps?.pol ?? st.pol;
  const wide = v.t === "polymer";
  const H = wide ? Math.round(Math.max(220, Math.min(420, W * 0.5))) : Math.round(Math.max(260, Math.min(640, W * 0.74)));
  const [sel, setSel] = useState(-1);

  // ── 장면 (변형 전) — 항목·보기 방식이 바뀔 때만 다시 만든다
  const base = useMemo(() => makeScene(entry, st, pol), [entry, st.style, st.n, st.cell, st.poly, st.plane, st.hkl[0], st.hkl[1], st.hkl[2], st.phase, st.pore, st.faces, pol]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── 압전 변형·화살표
  const scene: Scene = useMemo(() => {
    if (!pz || !ps || (v.t === "polymer" && st.phase === "alpha")) return base.scene;
    const ax = pz.axis;
    const T = strainer(ax, ps.epsVis, base.center);
    const sc: Scene = {
      ...base.scene,
      atoms: base.scene.atoms.map((a) => ({ ...a, p: T(a.p) })),
      lines: base.scene.lines.map((l) => ({ ...l, a: T(l.a), b: T(l.b) })),
      faces: base.scene.faces.map((f) => ({ ...f, pts: f.pts.map(T) })),
      planes: base.scene.planes.map((pl) => pl.map(T)),
      arrows: [],
      glyphs: [],
    };
    const lo = base.lo.map((x, i) => (i === ax ? base.center[i]! + (x - base.center[i]!) * (1 + ps.epsVis) : x)) as V3;
    const hi = base.hi.map((x, i) => (i === ax ? base.center[i]! + (x - base.center[i]!) * (1 + ps.epsVis) : x)) as V3;
    const u: V3 = ax === 2 ? [0, 0, 1] : [1, 0, 0];
    const side: V3 = ax === 2 ? [1, 0, 0] : [0, 0, 1];
    const span = hi[ax]! - lo[ax]!;
    const c = mul(add(lo, hi), 0.5);
    const faceLo = add(c, mul(u, -span / 2));
    const faceHi = add(c, mul(u, span / 2));
    const out = (hi[side.indexOf(1)]! - lo[side.indexOf(1)]!) / 2 + 1.6;
    const ferro = pz.Ec !== undefined && pz.Ps !== undefined;
    // 전극 판 (누르는 판 겸) — 축에 수직인 두 면 바로 바깥
    const GAP = 1.0;
    const plate = (sgn: 1 | -1): V3[] => {
      const at = sgn > 0 ? hi[ax]! + GAP : lo[ax]! - GAP;
      const [i1, i2] = ax === 2 ? [0, 1] : [1, 2];
      const q = (x: number, y: number): V3 => {
        const r: V3 = [0, 0, 0];
        r[ax] = at;
        r[i1] = x;
        r[i2] = y;
        return r;
      };
      const m = 0.5;
      return [q(lo[i1]! - m, lo[i2]! - m), q(hi[i1]! + m, lo[i2]! - m), q(hi[i1]! + m, hi[i2]! + m), q(lo[i1]! - m, hi[i2]! + m)];
    };
    sc.faces.push({ pts: plate(1), color: "#B8BFCA", alpha: 0.42 }, { pts: plate(-1), color: "#B8BFCA", alpha: 0.42 });
    const plateHi = add(faceHi, mul(u, GAP));
    const plateLo = add(faceLo, mul(u, -GAP));
    // 자발 분극 (강유전체) — 남색 굵은 화살표, 옆에
    if (ferro) {
      const len = span * 0.38;
      const at = add(c, mul(side, out));
      sc.arrows.push({ a: add(at, mul(u, -len * pol)), b: add(at, mul(u, len * pol)), color: theme.color.accent, label: "P", width: 3.2 });
    }
    if (st.mode === "press" && st.press > 0) {
      // 누르는 힘
      const f = 1.2 + 1.6 * (st.press / ps.sigMax);
      for (const [face, sgn] of [
        [plateHi, 1],
        [plateLo, -1],
      ] as const)
        sc.arrows.push({ a: add(face, mul(u, sgn * (f + 0.3))), b: add(face, mul(u, sgn * 0.3)), color: theme.color.ink, label: sgn > 0 ? "F" : undefined, width: 2.6, tail: true });
      // 유도 분극 ΔP와 표면 전하
      const k = Math.abs(ps.dP) / ps.dPmax;
      if (k > 0.01) {
        const dir = Math.sign(ps.dP) * (ferro ? pol : 1);
        const at = add(c, mul(side, -out));
        const len = span * 0.12 + span * 0.3 * k;
        sc.arrows.push({ a: add(at, mul(u, -len * dir)), b: add(at, mul(u, len * dir)), color: "#E2733F", label: "ΔP", width: 2.6 });
        const m = Math.max(1, Math.round(1 + 3 * k));
        const other: V3 = ax === 2 ? [0, 1, 0] : [0, 1, 0];
        const wide = (hi[1]! - lo[1]!) * 0.8;
        for (let i = 0; i < m; i++) {
          const t = m === 1 ? 0 : (i / (m - 1) - 0.5) * wide;
          // ΔP가 향하는 면 = +, 반대 면 = −
          sc.glyphs.push({ p: add(dir > 0 ? plateHi : plateLo, mul(other, t)), text: "+", color: "#C2281D" });
          sc.glyphs.push({ p: add(dir > 0 ? plateLo : plateHi, mul(other, t)), text: "−", color: theme.color.accent });
        }
      }
    }
    if (st.mode === "field" && st.field !== 0) {
      // 전극: E가 +축 방향이면 아래 전극이 +
      const dir = Math.sign(st.field);
      const at = add(c, mul(side, -out));
      const len = span * 0.12 + span * 0.3 * Math.min(1, Math.abs(st.field) / pz.Emax);
      sc.arrows.push({ a: add(at, mul(u, -len * dir)), b: add(at, mul(u, len * dir)), color: "#059669", label: "E", width: 2.6 });
      const other: V3 = [0, 1, 0];
      const wide = (hi[1]! - lo[1]!) * 0.8;
      for (let i = 0; i < 3; i++) {
        const t = (i / 2 - 0.5) * wide;
        sc.glyphs.push({ p: add(dir > 0 ? plateLo : plateHi, mul(other, t)), text: "+", color: "#C2281D" });
        sc.glyphs.push({ p: add(dir > 0 ? plateHi : plateLo, mul(other, t)), text: "−", color: theme.color.accent });
      }
    }
    return sc;
  }, [base, pz, ps, pol, st.mode, st.press, st.field, st.phase, v.t]);

  const defView = entry.id === "icosa" ? axisView([0, 1, (1 + Math.sqrt(5)) / 2]) : entry.view.t === "polymer" ? { yaw: -0.25, pitch: 0.28 } : DEF_VIEW;
  const savedView = st.view ?? defView;
  const P0 = useRef(projector(savedView, base.center, base.R, W, H, wide));
  const { view, handlers, animateTo } = useOrbit(
    savedView,
    defView,
    (vw) => save({ view: vw }, tr("3D 회전", "Rotate 3D")),
    (x, y) => setSel(pickAtom(scene, P0.current, x, y)),
  );
  const P = useMemo(() => projector(view, base.center, base.R, W, H, wide), [view, base.center, base.R, W, H, wide]);
  P0.current = P;

  // 고른 원자 → 이웃 정보 + 이웃까지 점선
  const info = useMemo(() => atomInfo(base, scene, sel, pol), [base, scene, sel, pol]);
  const shown: Scene = useMemo(() => (info?.lines.length ? { ...scene, lines: [...scene.lines, ...info.lines] } : scene), [scene, info]);
  useEffect(() => setSel(-1), [st.n, st.style, st.phase]);

  const isCrystal = v.t === "crystal";
  const stc = isCrystal ? v.st : null;
  const maxN = stc?.sheet ? 6 : 3;
  const hkl = st.hkl;
  const d = stc && st.plane && (hkl[0] || hkl[1] || hkl[2]) ? dSpacing(stc.cell, hkl) : 0;

  return (
    <div style={{ display: "grid", gap: 8 }}>
      <div style={{ position: "relative", width: "100%", display: "grid", justifyItems: "center" }}>
        <svg width={W} height={H} role="img" aria-label={tr(`${entry.ko} 3D 모형`, `${entry.en} 3D model`)} style={{ display: "block", touchAction: "none", pointerEvents: interactive ? "auto" : "none", cursor: interactive ? "grab" : undefined }} {...handlers}>
          <rect width={W} height={H} fill="transparent" />
          <Scene3DView scene={shown} P={P} H={H} sel={sel} uid={uid} axesView={view} />
        </svg>
        {info && (
          <div style={{ position: "absolute", top: 8, right: 22, maxWidth: Math.min(260, W - 40), background: "rgba(255,255,255,0.94)", border: "1px solid #E5E7EB", borderRadius: 10, padding: "7px 10px", fontSize: 12.5, lineHeight: 1.5, boxShadow: "0 2px 8px rgba(17,24,39,0.06)", pointerEvents: "none" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 600 }}>
              <Dot el={info.el} />
              {info.title}
            </div>
            {info.rows.map((r) => (
              <div key={r} style={{ color: "#4B5563", fontFamily: SERIF }}>
                {r}
              </div>
            ))}
          </div>
        )}
      </div>
      <div style={{ textAlign: "center", fontSize: 11.5, color: theme.color.asymptote, marginTop: -4, padding: "0 14px", wordBreak: "keep-all" }}>
        {W < 420 ? tr("끌어서 돌리기 · 원자를 톡", "Drag to rotate · tap an atom") : tr("끌어서 돌리기 · 원자를 톡 → 배위수·거리 · 두 번 톡 = 처음 각도", "Drag to rotate · tap an atom for CN & distances · double-tap to reset")}
      </div>

      {/* 조작 */}
      <Row>
        {v.t !== "cof" || st.cof3d ? (
          <Seg
            items={[
              ["ball", tr("공-막대", "Ball & stick")],
              ["fill", tr("공간 채움", "Space-filling")],
            ]}
            value={st.style}
            onPick={(s) => save({ style: s as St["style"] }, tr("보기 방식", "View style"))}
            interactive={interactive}
          />
        ) : null}
        {v.t === "cof" && (
          <Seg
            items={[
              ["2d", tr("2D 층", "2D sheet")],
              ["3d", tr("3D 적층", "3D stack")],
            ]}
            value={st.cof3d ? "3d" : "2d"}
            onPick={(s) => save({ cof3d: s === "3d" }, tr("2D·3D", "2D·3D"))}
            interactive={interactive}
          />
        )}
        {stc && (
          <>
            <Toggle on={st.cell} onClick={() => save({ cell: !st.cell }, tr("단위 세포", "Unit cell"))} interactive={interactive}>
              {tr("단위 세포", "Unit cell")}
            </Toggle>
            {stc.poly && (
              <Toggle on={st.poly} onClick={() => save({ poly: !st.poly }, tr("배위 다면체", "Polyhedra"))} interactive={interactive}>
                {tr("배위 다면체", "Polyhedra")}
              </Toggle>
            )}
            <Step label={tr("초세포", "Supercell")} value={st.n} min={1} max={maxN} show={stc.sheet ? `${st.n}×${st.n}` : `${st.n}×${st.n}×${st.n}`} onChange={(n) => save({ n }, tr("초세포", "Supercell"))} interactive={interactive} />
          </>
        )}
        {(v.t === "frame" && v.f !== "mackay") || (v.t === "cof" && st.cof3d) ? (
          <Toggle on={st.pore} onClick={() => save({ pore: !st.pore }, tr("기공", "Pore"))} interactive={interactive}>
            {tr("기공 보기", "Show pore")}
          </Toggle>
        ) : null}
        {v.t === "frame" && v.f === "mackay" && (
          <>
            <Toggle on={st.faces} onClick={() => save({ faces: !st.faces }, tr("껍질 면", "Shell faces"))} interactive={interactive}>
              {tr("껍질 면", "Shell faces")}
            </Toggle>
            {(
              [
                ["5", [0, 1, (1 + Math.sqrt(5)) / 2]],
                ["3", [1, 1, 1]],
                ["2", [0, 0, 1]],
              ] as const
            ).map(([n, ax]) => (
              <button key={n} type="button" onClick={() => animateTo(axisView(ax as unknown as V3))} style={pill(false, interactive)}>
                {tr(`${n}회 축`, `${n}-fold axis`)}
              </button>
            ))}
          </>
        )}
        {v.t === "polymer" && v.id === "pvdf" && (
          <Seg
            items={[
              ["alpha", tr("α상 (TGTG̅)", "α (TGTG̅)")],
              ["beta", tr("β상 (전부 트랜스)", "β (all-trans)")],
            ]}
            value={st.phase}
            onPick={(s) => save({ phase: s as St["phase"], press: 0, field: 0 }, tr("결정상", "Phase"))}
            interactive={interactive}
          />
        )}
      </Row>

      {stc && !stc.sheet && (
        <Row>
          <Toggle on={st.plane} onClick={() => save({ plane: !st.plane }, tr("밀러 면", "Miller plane"))} interactive={interactive}>
            {tr("밀러 면", "Miller plane")} <span style={{ fontFamily: SERIF }}>({hkl.join("")})</span>
          </Toggle>
          {st.plane && (
            <>
              {(["h", "k", "l"] as const).map((nm, i) => (
                <Step key={nm} label={nm} italic value={hkl[i]!} min={0} max={3} show={String(hkl[i])} onChange={(x) => save({ hkl: hkl.map((y, j) => (j === i ? x : y)) as V3 }, tr("밀러 지수", "Miller index"))} interactive={interactive} />
              ))}
              {d > 0 && <Readout>{planeReadout(stc, hkl, d)}</Readout>}
            </>
          )}
        </Row>
      )}

      {pz && ps && <PiezoPanel pz={pz} ps={ps} st={st} save={save} peek={peek} interactive={interactive} polymer={v.t === "polymer"} />}

      {v.t === "polymer" && (
        <div style={{ display: "grid", justifyItems: "center", gap: 4, padding: "6px 0 2px", borderTop: "1px solid #F0F1F3", margin: "0 0" }}>
          <div style={{ fontSize: 11.5, color: theme.color.asymptote }}>{tr("반복 단위 (2D 구조식)", "Repeat unit (2D structure)")}</div>
          <div style={{ maxWidth: W, overflowX: "auto" }}>
            <Formula2D id={v.id} width={W} />
          </div>
        </div>
      )}
    </div>
  );
}

/** 밀러 면 읽기: d, Cu Kα 브래그 각 2θ, 구조 인자 (f ≈ Z 근사) */
function planeReadout(stc: Structure, hkl: V3, d: number): ReactNode {
  const s = LAMBDA_CU / (2 * d);
  const tt = s <= 1 ? (2 * Math.asin(s) * 180) / Math.PI : null;
  let re = 0;
  let im = 0;
  let sumZ = 0;
  for (const site of stc.sites) {
    const f = siteFrac(site);
    const z = (Z[site.el] ?? 10) * (site.occ ?? 1) + (site.alt ? (Z[site.alt] ?? 10) * (1 - (site.occ ?? 1)) : 0);
    const ph = 2 * Math.PI * (hkl[0] * f[0] + hkl[1] * f[1] + hkl[2] * f[2]);
    re += z * Math.cos(ph);
    im += z * Math.sin(ph);
    sumZ += z;
  }
  const F = Math.hypot(re, im);
  const absent = F < 1e-3 * sumZ;
  return (
    <>
      <i>d</i>
      <sub>{hkl.join("")}</sub> = {d.toFixed(3)} Å
      {tt !== null && (
        <>
          {" · "}2<i>θ</i> = {tt.toFixed(2)}° <span style={{ color: theme.color.asymptote }}>(Cu Kα)</span>
        </>
      )}
      {" · "}
      {absent ? <span style={{ color: "#C2281D" }}>{tr("|F| = 0 → 소멸 (회절 안 됨)", "|F| = 0 → systematically absent")}</span> : <>|<i>F</i>|²/|<i>F</i>|²ₘₐₓ = {((F / sumZ) ** 2).toFixed(2)}</>}
    </>
  );
}

function PiezoPanel({ pz, ps, st, save, peek, interactive, polymer }: { pz: Piezo; ps: ReturnType<typeof piezoState>; st: St; save: BodyProps["save"]; peek: BodyProps["peek"]; interactive: boolean; polymer: boolean }) {
  const ferro = pz.Ec !== undefined;
  const fmt = (x: number, dgt = 2) => (Math.abs(x) < 1e-12 ? "0" : x.toFixed(dgt).replace("-", "−"));
  const axisName = pz.axis === 0 ? tr("a축", "a-axis") : tr("c축", "c-axis");
  const dimLabel = polymer ? tr("두께 방향", "thickness") : axisName;
  if (polymer && st.phase === "alpha")
    return (
      <Panel>
        <span style={{ fontSize: 12.5, color: "#4B5563", wordBreak: "keep-all" }}>{tr("α상은 사슬 안 쌍극자가 서로 상쇄돼 압전성이 거의 없다 → β상으로 바꿔 보세요.", "In the α phase the chain dipoles cancel — almost no piezoelectricity. Switch to β.")}</span>
      </Panel>
    );
  return (
    <Panel>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
        <Seg
          items={[
            ["press", tr("누르기 · 정압전", "Squeeze · direct")],
            ["field", tr("전기장 · 역압전", "Field · converse")],
          ]}
          value={st.mode}
          onPick={(m) => save({ mode: m as St["mode"], press: 0, field: 0, pol: ps.pol }, tr("압전 효과", "Piezo effect"))}
          interactive={interactive}
        />
        <span style={{ fontFamily: SERIF, fontSize: 14 }}>
          {pz.dName} = {fmt(pz.d, Math.abs(pz.d) < 10 ? 2 : 0)} pC/N
        </span>
      </div>
      {st.mode === "press" ? (
        <>
          <Slider label="σ" name={tr("누르는 응력", "Compressive stress")} value={st.press} min={0} max={ps.sigMax} step={ps.sigMax / 100} show={`${fmt(st.press, 0)} MPa`} onSlide={(x, done) => (done ? save({ press: x }, tr("누르기", "Squeeze")) : peek({ press: x }))} />
          <Readout>
            Δ<i>P</i> = −<i>d</i>·σ = {fmt(ps.dP, 3)} μC/cm² · {tr("1 cm² 판", "1 cm² plate")}: <i>Q</i> = <i>d</i>·<i>F</i> = {Math.abs(ps.Q) >= 1000 ? `${fmt(Math.abs(ps.Q) / 1000, 2)} μC` : `${fmt(Math.abs(ps.Q), 1)} nC`} · {dimLabel} {tr("변형", "strain")} {fmt(ps.eps * 100, 4)} %
          </Readout>
        </>
      ) : (
        <>
          <Slider label="E" name={tr("전기장", "Electric field")} value={st.field} min={-pz.Emax} max={pz.Emax} step={pz.Emax / 100} show={`${fmt(st.field, pz.Emax >= 10 ? 0 : 2)} kV/mm`} onSlide={(x, done) => (done ? save({ field: x, pol: ps.pol }, tr("전기장", "Electric field")) : peek({ field: x }))} />
          <Readout>
            <i>S</i> = <i>d</i>·<i>E</i> = {fmt(ps.eps * 100, 4)} % · {tr("1 mm 두께 판이", "a 1 mm plate changes by")} {fmt(ps.eps * 1e6, 0)} nm{tr(" 변함", "")}
            {ferro && (
              <>
                {" · "}
                <i>E</i>
                <sub>c</sub> ≈ {pz.Ec} kV/mm {st.field * st.pol <= -(pz.Ec ?? 0) ? <b style={{ color: "#E2733F" }}>{tr("→ 분극 뒤집힘!", "→ polarization switched!")}</b> : null}
              </>
            )}
          </Readout>
        </>
      )}
      <div style={{ fontSize: 11.5, color: theme.color.asymptote, wordBreak: "keep-all" }}>
        {tr("그림의 변형은 보이게 크게 과장했다 (실제 값은 위 숫자). ", "The drawn deformation is exaggerated (real values above). ")}
        {ferro && pz.Ps ? tr(`자발 분극 Ps ≈ ${pz.Ps} μC/cm² (파란 화살표).`, `Spontaneous polarization Ps ≈ ${pz.Ps} μC/cm² (blue arrow).`) : tr("자발 분극을 뒤집을 수 없는 압전체.", "Not ferroelectric: polarization cannot be switched.")}
      </div>
    </Panel>
  );
}

// ─────────────────────────────────────────── 2D 본문

function PenroseBody({ st, save, W, interactive }: BodyProps): ReactElement {
  const H = Math.round(Math.max(260, Math.min(620, W * 0.72)));
  const [gen, setGen] = useState(st.gen);
  useEffect(() => setGen(st.gen), [st.gen]);
  const live = usePenrose(gen);
  // 넓으면 나란히, 좁으면 회절 무늬를 아래에
  const side = st.diff && W >= 760;
  const tileW = side ? Math.round((W - 10) / 2) : W;
  const dsz = side ? W - tileW - 10 : Math.min(W, 340);
  const ratio = live.thin ? live.thick / live.thin : 0;
  const err = ratio ? ((ratio / 1.6180339887 - 1) * 100).toFixed(1) : "—";
  return (
    <div style={{ display: "grid", gap: 8 }}>
      <div style={{ display: "flex", gap: 10, justifyContent: "center", alignItems: "center", flexWrap: "wrap" }}>
        <div style={{ borderRadius: 12, overflow: "hidden", boxShadow: "inset 0 0 0 1px #EEF0F3" }}>
          <PanZoom W={tileW} H={side ? dsz : H} world={1} pan={st.pan} onPan={(pp, done) => done && save({ pan: pp }, tr("옮기기·확대", "Pan · zoom"))} interactive={interactive} label={tr("펜로즈 타일링", "Penrose tiling")}>
            {(s) => <PenroseTiles gen={gen} sym={st.sym} s={s} />}
          </PanZoom>
        </div>
        {st.diff && <Diffraction gen={gen} size={dsz} />}
      </div>
      <Row>
        <div style={{ flex: "1 1 220px", minWidth: 200 }}>
          <Slider label="g" name={tr("접어 넣기 세대", "Deflation generation")} value={gen} min={1} max={7} step={1} show={tr(`${gen}세대`, `gen ${gen}`)} onSlide={(x, done) => (done ? save({ gen: x }, tr("세대", "Generation")) : setGen(x))} />
        </div>
        <Toggle on={st.sym} onClick={() => save({ sym: !st.sym }, tr("5회 대칭", "5-fold symmetry"))} interactive={interactive}>
          {tr("5회 대칭 거울선", "5-fold mirror lines")}
        </Toggle>
        <Toggle on={st.diff} onClick={() => save({ diff: !st.diff }, tr("회절 무늬", "Diffraction"))} interactive={interactive}>
          {tr("회절 무늬", "Diffraction")}
        </Toggle>
        <Zoom pan={st.pan} save={save} interactive={interactive} />
      </Row>
      <Row>
      <Readout>
        <Sw c="#DCE6FA" /> {tr("굵은", "thick")} {live.thick} · <Sw c="#FBE2D3" /> {tr("얇은", "thin")} {live.thin} · {tr("비", "ratio")} = {ratio ? ratio.toFixed(4) : "—"} <span style={{ color: theme.color.asymptote }}>(φ = 1.6180, {tr("차이", "off by")} {err} %)</span>
      </Readout>
      </Row>
    </div>
  );
}

function Cof2DBody({ st, save, W, interactive, k }: BodyProps & { k: "cof1" | "cof5" }): ReactElement {
  const H = Math.round(Math.max(260, Math.min(620, W * 0.72)));
  const f = useMemo(() => cof(k, 2.7, 1), [k]);
  const world = f.D * 2.2;
  return (
    <div style={{ display: "grid", gap: 8 }}>
      <div style={{ margin: "0 auto", borderRadius: 12, overflow: "hidden", boxShadow: "inset 0 0 0 1px #EEF0F3" }}>
        <PanZoom W={W} H={H} world={world} pan={st.pan} onPan={(pp, done) => done && save({ pan: pp }, tr("옮기기·확대", "Pan · zoom"))} interactive={interactive} label={tr("COF 2차원 층", "COF 2D sheet")}>
          {(s) => <CofSheet k={k} s={s} />}
        </PanZoom>
      </div>
      <Row>
        <Seg
          items={[
            ["2d", tr("2D 층", "2D sheet")],
            ["3d", tr("3D 적층", "3D stack")],
          ]}
          value="2d"
          onPick={(s) => save({ cof3d: s === "3d" }, tr("2D·3D", "2D·3D"))}
          interactive={interactive}
        />
        <Zoom pan={st.pan} save={save} interactive={interactive} />
        <Readout>
          {tr("마디 간격", "Node spacing")} {f.D.toFixed(1)} Å · <i>a</i> = {f.a.toFixed(1)} Å <span style={{ color: theme.color.asymptote }}>({tr("실험", "exp.")} {k === "cof1" ? "15.42" : "29.7"} Å)</span> · {tr("꼭짓점 = C, H 생략", "vertices = C, H omitted")}
        </Readout>
      </Row>
    </div>
  );
}

// ─────────────────────────────────────────── 장면 만들기

interface Base {
  scene: Scene;
  center: V3;
  R: number;
  lo: V3;
  hi: V3;
  /** 결정이면 초세포 (이웃 정보용) */
  st?: Structure;
  sites?: number[];
}

function bbox(pts: V3[]): { lo: V3; hi: V3 } {
  const lo: V3 = [Infinity, Infinity, Infinity];
  const hi: V3 = [-Infinity, -Infinity, -Infinity];
  for (const p of pts)
    for (let i = 0; i < 3; i++) {
      lo[i] = Math.min(lo[i]!, p[i]!);
      hi[i] = Math.max(hi[i]!, p[i]!);
    }
  return { lo, hi };
}

function emptyScene(): Scene {
  return { atoms: [], bonds: [], lines: [], faces: [], planes: [], spheres: [], arrows: [], glyphs: [], stick: 0.14 };
}

function makeScene(entry: Entry, st: St, pol: 1 | -1): Base {
  const v = entry.view;
  const sc = emptyScene();
  if (v.t === "crystal") {
    const S = v.st;
    const b = buildSupercell(S, st.n, pol);
    sc.atoms = b.atoms.map((a) => ({ el: a.el, alt: a.alt, p: a.p, r: st.style === "fill" ? (S.radius[a.el] ?? 1) : Math.max(0.24, Math.min(0.78, (S.radius[a.el] ?? 1) * 0.42)) }));
    sc.bonds = st.style === "fill" ? [] : b.bonds.map(([i, j]) => [i, j, 1]);
    if (st.cell) {
      for (const [a, c] of b.box) sc.lines.push({ a, b: c, kind: "box" });
      if (st.n > 1) for (const [a, c] of b.inner) sc.lines.push({ a, b: c, kind: "inner" });
    }
    if (st.poly && S.poly) {
      for (const [cEl, lEl, dmax] of S.poly) {
        b.atoms.forEach((a) => {
          if (a.el !== cEl) return;
          const lig = b.atoms.filter((q) => q.el === lEl && dist(q.p, a.p) <= dmax).map((q) => q.p);
          if (lig.length < 4) return;
          for (const [i, j, k] of hullFaces(lig)) sc.faces.push({ pts: [lig[i]!, lig[j]!, lig[k]!], color: polyColor(cEl), alpha: 0.32 });
        });
      }
    }
    if (st.plane && !S.sheet) sc.planes = millerPlanes(b.m, b.n, st.hkl);
    sc.axes = b.m;
    sc.stick = 0.13;
    // 상자 꼭짓점으로 크기 잡기 (원자 구성이 바뀌어도 그림 크기가 흔들리지 않게)
    const corners = b.box.flatMap(([p, q]) => [p, q]);
    const { lo, hi } = bbox(corners);
    const center = mul(add(lo, hi), 0.5);
    const maxR = Math.max(...sc.atoms.map((a) => a.r));
    // 압전체는 옆에 화살표·전하 표시가 들어갈 자리를 조금 남긴다
    const R = Math.max(...corners.map((p) => dist(p, center)), ...sc.atoms.map((a) => dist(a.p, center) + a.r)) + maxR * 0.1 + (entry.piezo ? 2.2 : 0.2);
    return { scene: sc, center, R, lo, hi, st: S, sites: b.atoms.map((a) => a.site) };
  }
  let frame: Frame;
  let rot: ((p: V3) => V3) | null = null;
  if (v.t === "polymer") {
    const ch = buildChain(v.id, unitsFor(v.id, st.phase), st.phase);
    frame = { atoms: ch.atoms, bonds: ch.bonds };
    rot = chainFrame(ch, v.id, pol);
  } else if (v.t === "cof") {
    frame = cof(v.k, v.k === "cof1" ? 1.6 : 1.05, 2);
    if (!st.pore) frame = { ...frame, pore: undefined };
  } else if (v.t === "frame" && v.f === "mof5") frame = mof5();
  else if (v.t === "frame" && v.f === "zif8") frame = zif8();
  else frame = mackay();
  const pts = frame.atoms.map((a) => (rot ? rot(a.p) : a.p));
  sc.atoms = frame.atoms.map((a, i): SAtom => ({ el: a.el, p: pts[i]!, r: st.style === "fill" ? (VDW[a.el] ?? 1.6) : (BALL[a.el] ?? 0.45) }));
  sc.bonds = st.style === "fill" ? [] : frame.bonds;
  sc.stick = 0.12;
  if (frame.pore && st.pore && v.t !== "polymer") sc.spheres.push({ c: frame.pore.c, r: v.t === "cof" ? Math.min(frame.pore.r, 6) : frame.pore.r });
  if (frame.faces && st.faces) for (const f of frame.faces) sc.faces.push({ pts: f.pts, color: polyColor(f.el), alpha: f.el === "Mn" ? 0.12 : 0.28 });
  const { lo, hi } = bbox(pts);
  const center = mul(add(lo, hi), 0.5);
  const R = Math.max(...pts.map((p) => dist(p, center))) + (st.style === "fill" ? 1.6 : 0.5) + (entry.piezo ? 1.5 : 0);
  return { scene: sc, center, R, lo, hi };
}

const polyColor = (el: string) => ({ Ti: "#7FA3D9", Zr: "#5FB7B2", Si: "#D9B77A", Zn: "#8EA0C2", Al: "#C9B4B4", Na: "#A68BE0", Cs: "#8A72C9", Mg: "#7CC47C", Ca: "#7CC47C", Cl: "#5CC07A", S: "#E8C23A", F: "#9BD07A", O: "#F08A84", Mn: "#B79BE0" })[el] ?? "#9AA3B2";

function unitsFor(id: PolymerId, phase: St["phase"]): number {
  return { pe: 8, pvc: 8, ptfe: 10, nylon66: 2, pet: 2, ps: 6, pvdf: phase === "alpha" ? 4 : 8 }[id];
}

/** 사슬을 화면에 놓기: 사슬 축 = x, 지그재그 면(또는 PVDF 쌍극자) = z */
function chainFrame(ch: ReturnType<typeof buildChain>, id: PolymerId, pol: 1 | -1): (p: V3) => V3 {
  const e1 = ch.axis;
  let up: V3;
  if (id === "pvdf") up = dipoleSum(ch);
  else {
    // 가운데 쯤 주사슬 세 원자의 꺾인 방향
    const k = 6;
    const a = ch.atoms[k]!.p;
    const b = ch.atoms[k + 1]!.p;
    const c = ch.atoms[k + 2]!.p;
    up = sub(b, mul(add(a, c), 0.5));
  }
  const e3 = norm(sub(up, mul(e1, dot(up, e1))));
  const e2 = cross(e3, e1);
  const c0 = mul(ch.atoms.reduce((s, a) => add(s, a.p), [0, 0, 0] as V3), 1 / ch.atoms.length);
  return (p: V3) => {
    const q = sub(p, c0);
    return [dot(q, e1), dot(q, e2), dot(q, e3) * (id === "pvdf" ? pol : 1)];
  };
}

/** 이 방향을 정면으로 보는 시점 */
function axisView(v: V3): View3 {
  const n = norm(v);
  return { yaw: Math.atan2(-n[0], -n[1]), pitch: Math.asin(n[2]) };
}

/** 고른 원자의 정보 */
function atomInfo(base: Base, scene: Scene, sel: number, pol: 1 | -1): { el: string; title: string; rows: string[]; lines: Scene["lines"] } | null {
  const a = scene.atoms[sel];
  if (!a) return null;
  const name = a.alt ? `${a.el}/${a.alt}` : a.el;
  if (base.st && base.sites) {
    const site = base.sites[sel]!;
    const c = coordination(neighbors(base.st, site, pol));
    const kinds = [...new Set(c.shell.map((n) => n.el))].join(", ");
    const dmax = Math.max(...c.shell.map((n) => n.d));
    const lines: Scene["lines"] = [];
    scene.atoms.forEach((q, j) => {
      if (j === sel) return;
      const dd = dist(base.scene.atoms[j]!.p, base.scene.atoms[sel]!.p);
      if (dd > 0.1 && dd <= dmax + 0.02) lines.push({ a: a.p, b: q.p, kind: "nn" });
    });
    const ds = [...new Set(c.shell.map((n) => n.d.toFixed(2)))].slice(0, 3).join(" / ");
    return {
      el: a.el,
      title: name,
      rows: [`${tr("배위수", "CN")} ${c.cn} (${kinds})`, `${tr("최근접", "nearest")} ${ds} Å`, `${tr("분수 좌표", "frac.")} (${siteFrac(base.st.sites[site]!, pol).map((x) => x.toFixed(3)).join(", ")})`],
      lines,
    };
  }
  // 분자형: 결합한 원자와 결합 길이
  const nb = scene.bonds.filter(([i, j]) => i === sel || j === sel).map(([i, j]) => (i === sel ? j : i));
  const rows = nb.length ? [`${tr("결합", "bonds")} ${nb.length}${tr("개", "")}`, ...nb.slice(0, 4).map((j) => `${a.el}–${scene.atoms[j]!.el} ${dist(a.p, scene.atoms[j]!.p).toFixed(2)} Å`)] : [tr("결합 보기는 공-막대에서", "Bonds show in ball & stick")];
  return { el: a.el, title: name, rows, lines: [] };
}

// ─────────────────────────────────────────── 작은 부품

function tab(on: boolean, interactive: boolean): CSSProperties {
  return {
    border: "none",
    background: on ? "#EEF3FE" : "transparent",
    color: on ? theme.color.accent : "#4B5563",
    fontWeight: on ? 600 : 500,
    fontSize: 13,
    padding: "6px 11px",
    borderRadius: 999,
    cursor: "pointer",
    whiteSpace: "nowrap",
    flex: "0 0 auto",
    pointerEvents: interactive ? "auto" : "none",
  };
}

function chip(on: boolean, interactive: boolean): CSSProperties {
  return { ...(on ? onBtn : btn), minHeight: 28, padding: "2px 11px", fontSize: 12.5, pointerEvents: interactive ? "auto" : "none" };
}
const pill = chip;

function Badge({ children, tone }: { children: ReactNode; tone?: "warm" }) {
  return <span style={{ fontSize: 11, fontWeight: 600, letterSpacing: 0.3, padding: "2px 8px", borderRadius: 999, background: tone ? "#FDF0E8" : "#F1F4F9", color: tone ? "#B4561F" : "#475569", whiteSpace: "nowrap" }}>{children}</span>;
}

function Row({ children }: { children: ReactNode }) {
  return <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, padding: "0 14px" }}>{children}</div>;
}

function Panel({ children }: { children: ReactNode }) {
  return <div style={{ margin: "2px 14px 0", padding: "10px 12px", borderRadius: 12, background: "#F8FAFC", border: "1px solid #EEF1F5", display: "grid", gap: 8 }}>{children}</div>;
}

function Readout({ children }: { children: ReactNode }) {
  return <span style={{ fontSize: 12.5, color: "#374151", fontFamily: SERIF, lineHeight: 1.55, wordBreak: "keep-all", overflowWrap: "anywhere" }}>{children}</span>;
}

function Toggle({ on, onClick, interactive, children }: { on: boolean; onClick: () => void; interactive: boolean; children: ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} style={pill(on, interactive)}>
      {children}
    </button>
  );
}

function Seg({ items, value, onPick, interactive }: { items: Array<[string, string]>; value: string; onPick: (v: string) => void; interactive: boolean }) {
  return (
    <span role="radiogroup" style={{ display: "inline-flex", padding: 2, borderRadius: 15, background: "#F1F3F6", gap: 2, maxWidth: "100%", flexWrap: "wrap" }}>
      {items.map(([k, label]) => (
        <button
          key={k}
          type="button"
          role="radio"
          aria-checked={value === k}
          onClick={() => onPick(k)}
          style={{ border: "none", borderRadius: 999, padding: "4px 11px", minHeight: 26, fontSize: 12.5, cursor: "pointer", whiteSpace: "nowrap", background: value === k ? "#fff" : "transparent", color: value === k ? theme.color.ink : "#6B7280", fontWeight: value === k ? 600 : 500, boxShadow: value === k ? "0 1px 2px rgba(17,24,39,0.12)" : "none", pointerEvents: interactive ? "auto" : "none" }}
        >
          {label}
        </button>
      ))}
    </span>
  );
}

function Step({ label, value, min, max, show, onChange, interactive, italic }: { label: string; value: number; min: number; max: number; show: string; onChange: (v: number) => void; interactive: boolean; italic?: boolean }) {
  const b = (dis: boolean): CSSProperties => ({ ...btn, minWidth: 26, minHeight: 26, padding: 0, opacity: dis ? 0.35 : 1, pointerEvents: interactive ? "auto" : "none" });
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12.5, color: "#4B5563", whiteSpace: "nowrap" }}>
      <span style={italic ? { fontFamily: SERIF, fontStyle: "italic", fontSize: 14 } : undefined}>{label}</span>
      <button type="button" aria-label={`${label} −`} disabled={value <= min} onClick={() => onChange(value - 1)} style={b(value <= min)}>
        −
      </button>
      <b style={{ minWidth: 14, textAlign: "center", color: theme.color.ink, fontFamily: SERIF, fontWeight: 500 }}>{show}</b>
      <button type="button" aria-label={`${label} +`} disabled={value >= max} onClick={() => onChange(value + 1)} style={b(value >= max)}>
        +
      </button>
    </span>
  );
}

function Zoom({ pan, save, interactive }: { pan: Pan; save: BodyProps["save"]; interactive: boolean }) {
  const set = (z: number) => save({ pan: { ...pan, zoom: Math.max(0.6, Math.min(12, z)) } }, tr("확대", "Zoom"));
  const b: CSSProperties = { ...btn, minWidth: 28, minHeight: 28, padding: 0, pointerEvents: interactive ? "auto" : "none" };
  return (
    <span style={{ display: "inline-flex", gap: 4, alignItems: "center" }}>
      <button type="button" aria-label={tr("축소", "Zoom out")} onClick={() => set(pan.zoom / 1.4)} style={b}>
        −
      </button>
      <button type="button" aria-label={tr("확대", "Zoom in")} onClick={() => set(pan.zoom * 1.4)} style={b}>
        +
      </button>
      <button type="button" onClick={() => save({ pan: { zoom: 1, x: 0, y: 0 } }, tr("처음 보기", "Reset view"))} style={{ ...b, padding: "0 10px", fontSize: 12 }}>
        {tr("처음", "Reset")}
      </button>
    </span>
  );
}

function Dot({ el }: { el: string }) {
  return <span style={{ width: 10, height: 10, borderRadius: "50%", background: colorDot(el), boxShadow: "inset 0 0 0 1px rgba(26,26,26,0.25)", flex: "0 0 auto" }} />;
}
const colorDot = colorOf;

function Sw({ c }: { c: string }) {
  return <span style={{ display: "inline-block", width: 10, height: 10, borderRadius: 2, background: c, boxShadow: "inset 0 0 0 1px rgba(26,26,26,0.35)", verticalAlign: "-1px" }} />;
}

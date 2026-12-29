import type { SceneIR } from "@sketchlab/shared";
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactElement } from "react";
import { addAcross, addAtom, addGroup, addRing, cycleWedge, flipEZ, fromMolblock, GROUPS, REAGENTS, removeAtom, setElement, setOrder, shiftCharge, toMolblock, type EMol, type Group, type Reagent } from "../chem/editor";
import { nameMolecule, parseSmiles } from "../chem/iupac";
import { nameRing } from "../chem/ringName";
import { layoutMolecule, type AtomLabel, type ChemDrawing } from "../chem/layout";
import { depict, loadRDKit, smilesFromMolblock } from "../chem/rdkit";
import { localName, nameByStructure } from "../chem/names";
import { moleculeProps, type MolProps } from "../chem/props";
import type { ObjectItem } from "../ink/types";
import { sessionStore } from "../store/session";
import { btn, onBtn } from "./figureKit";
import { isFresh } from "./Shape2DView";
import { Mol3D } from "./Mol3D";
import { getLang, tr } from "../i18n";
import { chem, theme } from "./theme";

/**
 * 화학 구조식 객체 (마스터스펙 v4 §13) — 교과서 골격식.
 * 배치는 RDKit(lazy WASM), 선·기호는 우리 손으로 그린다 (앱의 다른 그림과 같은 선 굵기·색).
 * 사슬 분자면 IUPAC 이름(영어·한국어)을 앱이 지어 아래에 보인다:
 *   [왜 이 이름?] 주 사슬을 칠하고 탄소에 1, 2, 3 … 번호, 이름 짓는 차례
 *   [구조 바꾸기] 원자를 톡 → 원소 바꾸기·탄소 잇기·지우기, 결합을 톡 → 단일 → 이중 → 삼중 (이름이 바로 바뀐다)
 */

type ChemIR = Extract<SceneIR, { kind: "chem" }>;

/** 같은 분자를 다시 계산하지 않게 (Undo·선택 때마다 다시 그려진다) */
const cache = new Map<string, Promise<ChemDrawing>>();

export function chemDrawing(data: ChemIR["data"], bond: number): Promise<ChemDrawing> {
  const full = data.style === "full";
  const stereo = !!data.showStereo;
  const k = `${data.smiles}|${full}|${data.aromaticCircle}|${bond}|${stereo}`;
  let p = cache.get(k);
  if (!p) {
    p = loadRDKit().then((rd) => {
      const dp = depict(rd, data.smiles, full);
      if (!dp) throw new Error(tr(`구조식을 읽지 못했어요: ${data.smiles}`, `Couldn't read the structure: ${data.smiles}`));
      const drawing = layoutMolecule(dp.json, {
        ...chem,
        bond,
        showCarbons: full,
        aromaticCircle: data.aromaticCircle,
        wedges: dp.wedges,
        ...(stereo ? { stereoLabels: { cip: dp.cip, ez: dp.ez } } : {}),
      });
      drawing.canonical = dp.canonical;
      drawing.molblock = full ? (depict(rd, data.smiles, false)?.molblock ?? dp.molblock) : dp.molblock;
      const known = nameByStructure(dp.canonical, (smi) => {
        const m = rd.get_mol(smi);
        if (!m) return null;
        const c = m.get_smiles();
        m.delete();
        return c;
      });
      if (known) drawing.knownName = known;
      return drawing;
    });
    p.catch(() => cache.delete(k));
    cache.set(k, p);
  }
  return p;
}

export default memo(function ChemObject({ item, interactive = false }: { item: ObjectItem; interactive?: boolean }): ReactElement | null {
  if (item.ir.kind !== "chem") return null;
  return <ChemBox item={item} ir={item.ir} interactive={interactive} />;
});

function Label({ l, size }: { l: AtomLabel; size: number }) {
  const h = l.hydrogens > 0 ? "H" : "";
  const count = l.hydrogens > 1 ? String(l.hydrogens) : "";
  const subSize = size * 0.7;
  // 원소 기호의 가운데가 원자 자리에 오도록: 기호를 가운데 정렬, 수소는 그 옆에 이어 붙인다
  const symW = size * 0.62 * l.symbol.length;
  const charge = l.charge && (
    <tspan fontSize={subSize} dy={-size * 0.45}>
      {l.charge}
    </tspan>
  );
  return (
    <g>
      {/* 원소 기호만 원자 자리에 가운데 정렬 — 전하는 따로 오른쪽 위에 (같이 쓰면 기호가 왼쪽으로 밀린다) */}
      <text x={l.at[0]} y={l.at[1] + size * 0.36} textAnchor="middle">
        {l.symbol}
      </text>
      {l.charge && (!h || l.hLeft) && (
        <text x={l.at[0] + symW / 2} y={l.at[1] + size * 0.36 - size * 0.45} textAnchor="start" fontSize={subSize}>
          {l.charge}
        </text>
      )}
      {h && !l.hLeft && (
        <text x={l.at[0] + symW / 2} y={l.at[1] + size * 0.36} textAnchor="start">
          H
          {count && (
            <tspan fontSize={subSize} dy={size * 0.25}>
              {count}
            </tspan>
          )}
          {charge && (
            <tspan fontSize={subSize} dy={count ? -size * 0.7 : -size * 0.45}>
              {l.charge}
            </tspan>
          )}
        </text>
      )}
      {h && l.hLeft && (
        <text x={l.at[0] - symW / 2} y={l.at[1] + size * 0.36} textAnchor="end">
          H
          {count && (
            <tspan fontSize={subSize} dy={size * 0.25}>
              {count}
            </tspan>
          )}
        </text>
      )}
    </g>
  );
}

const ELEMENTS = ["C", "N", "O", "S", "P", "F", "Cl", "Br", "I", "B", "Si"];
const RINGS: Array<{ n: number; aromatic?: boolean; ko: string; en: string }> = [
  { n: 3, ko: "3각", en: "3-ring" },
  { n: 4, ko: "4각", en: "4-ring" },
  { n: 5, ko: "5각", en: "5-ring" },
  { n: 6, ko: "6각", en: "6-ring" },
  { n: 6, aromatic: true, ko: "벤젠", en: "Benzene" },
  { n: 7, ko: "7각", en: "7-ring" },
];
const ACCENT = "#E2733F";

function ChemBox({ item, ir, interactive }: { item: ObjectItem; ir: ChemIR; interactive: boolean }) {
  const bond = item.transform.scale;
  const [state, setState] = useState<{ drawing: ChemDrawing | null; error: string | null }>({ drawing: null, error: null });
  const fresh = isFresh(item.id);
  const [why, setWhy] = useState(false);
  const [edit, setEdit] = useState(false);
  const [selAtom, setSelAtom] = useState<number | null>(null);
  const [selBond, setSelBond] = useState<number | null>(null);
  const [editNote, setEditNote] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    chemDrawing(ir.data, bond).then(
      (drawing) => alive && setState({ drawing, error: null }),
      (e: unknown) => alive && setState({ drawing: null, error: e instanceof Error ? e.message : tr("구조식을 그리지 못했어요", "Couldn't draw the structure") }),
    );
    return () => {
      alive = false;
    };
  }, [ir.data, bond]);

  // 사슬 분자면 앱이 직접 읽고 이름을 짓는다 (고리·에테르 등은 null → 이름 줄 없음)
  const mol = useMemo(() => parseSmiles(ir.data.smiles), [ir.data.smiles]);
  const naming = useMemo(() => (mol ? nameMolecule(mol) : null), [mol]);

  const d = state.drawing;
  const size = bond * chem.fontScale;
  // 관용명 캡션에 이미 IUPAC 이름이 들어 있으면 다시 쓰지 않는다
  // 캡션: 넣을 때 붙은 이름, 없으면 구조로 찾은 목록 이름 (직접 고친 분자가 아는 물질이 되면 이름이 뜬다)
  const rawCaption = ir.data.commonName ?? d?.knownName;
  const caption = rawCaption ? localName(rawCaption) : rawCaption;
  const showName = !!naming && !(caption ?? "").includes(naming.en) && !(caption ?? "").includes(naming.ko);
  const [props, setProps] = useState<MolProps | null>(null);
  useEffect(() => {
    if (!ir.data.showProps) return;
    let alive = true;
    void loadRDKit().then((rd) => alive && setProps(moleculeProps(rd, ir.data.smiles)));
    return () => {
      alive = false;
    };
  }, [ir.data.showProps, ir.data.smiles]);

  const boxRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = boxRef.current;
    if (!el || !d) return;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const b = item.bbox;
    if (Math.abs(b.maxY - b.minY - h) > 2 || Math.abs(b.maxX - b.minX - w) > 2) sessionStore.getState().fitObjectBox(item.id, { minX: item.transform.x, minY: item.transform.y, maxX: item.transform.x + w, maxY: item.transform.y + h });
  });

  /** 고칠 그래프 (그림과 원자 번호가 같다) */
  const emol = useMemo<EMol | null>(() => (d?.molblock ? fromMolblock(d.molblock) : null), [d]);
  // 사슬 이름이 없으면 고리 이름 (사이클로헥산올, 4-나이트로페놀 …)
  const ringName = useMemo(() => (!naming && emol ? nameRing(emol) : null), [naming, emol]);

  /** 고친 분자를 RDKit으로 다시 읽어 기록 (Undo 1단계). 원자가가 맞지 않으면 알려 주고 그대로 둔다 */
  const commitMol = (next: EMol | null, label: string, note?: string) => {
    if (!next || next.atoms.length === 0) return;
    void loadRDKit().then((rd) => {
      const smiles = smilesFromMolblock(rd, toMolblock(next));
      if (!smiles) {
        setEditNote(tr("이렇게는 원자가가 맞지 않아요 (결합이 너무 많아요)", "That breaks valence rules (too many bonds on an atom)"));
        return;
      }
      const now = sessionStore.getState().items.find((i) => i.id === item.id);
      if (!now || now.kind !== "object" || now.ir.kind !== "chem") return;
      const rest = { ...now.ir.data };
      delete rest.commonName;
      sessionStore.getState().commitObjectIR(item.id, now.ir, { ...now.ir, data: { ...rest, smiles } }, label);
      setSelAtom(null);
      setSelBond(null);
      setEditNote(note ?? null);
    });
  };

  const at = (i: number) => d?.atoms[i];

  return (
    <div
      ref={boxRef}
      data-overlay-id={item.id}
      className={fresh ? "sl-fade-in" : undefined}
      style={{ position: "absolute", left: item.transform.x, top: item.transform.y, pointerEvents: "none", color: theme.color.ink, minWidth: d ? d.width : undefined }}
    >
      {d && ir.data.show3d && emol ? (
        <Mol3D item={item} molblock={emol} view={ir.data.view} interactive={interactive} width={Math.max(260, d.width)} />
      ) : d ? (
        <svg width={d.width} height={d.height} style={{ display: "block", overflow: "visible", margin: "0 auto" }}>
          {/* 주 사슬 칠하기 */}
          {why && naming && (
            <polyline
              points={naming.chain.map((i) => (at(i) ?? [0, 0]).join(",")).join(" ")}
              fill="none"
              stroke={ACCENT}
              strokeOpacity={0.28}
              strokeWidth={bond * 0.42}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}
          <g stroke={theme.color.ink} strokeWidth={chem.lineWidth} strokeLinecap="round" fill="none">
            {d.lines.map(([p, q], i) => (
              <line key={i} x1={p[0]} y1={p[1]} x2={q[0]} y2={q[1]} />
            ))}
            {d.circles.map((c, i) => (
              <circle key={`c${i}`} cx={c.c[0]} cy={c.c[1]} r={c.r} />
            ))}
          </g>
          <Wedges d={d} bond={bond} />
          {d.stereo.length > 0 && (
            <g fill={ACCENT} fontFamily={chem.font} fontStyle="italic" fontSize={size * 0.78} textAnchor="middle" dominantBaseline="central">
              {d.stereo.map((t, i) => (
                <text key={`s${i}`} x={t.at[0]} y={t.at[1]}>
                  ({t.text})
                </text>
              ))}
            </g>
          )}
          <g fill={theme.color.ink} fontFamily={chem.font} fontSize={size}>
            {d.labels.map((l, i) => (
              <Label key={i} l={l} size={size} />
            ))}
          </g>
          {/* 주 사슬 번호 */}
          {why &&
            naming?.chain.map((i, k) => {
              const p = at(i);
              if (!p) return null;
              return (
                <g key={`n${i}`}>
                  <circle cx={p[0]} cy={p[1] - bond * 0.42} r={bond * 0.2} fill={ACCENT} />
                  <text x={p[0]} y={p[1] - bond * 0.42} textAnchor="middle" dominantBaseline="central" fontSize={bond * 0.24} fill="#fff" fontWeight={700}>
                    {k + 1}
                  </text>
                </g>
              );
            })}
          {/* 편집: 결합·원자 톡 */}
          {edit && emol && (
            <g style={{ pointerEvents: "auto" }}>
              {emol.bonds.map(({ a, b }, k) => {
                const p = at(a);
                const q = at(b);
                if (!p || !q) return null;
                return (
                  <line
                    key={`b${k}`}
                    data-bond={k}
                    x1={p[0]}
                    y1={p[1]}
                    x2={q[0]}
                    y2={q[1]}
                    stroke={selBond === k ? ACCENT : "transparent"}
                    strokeOpacity={0.4}
                    strokeWidth={bond * 0.3}
                    strokeLinecap="round"
                    style={{ cursor: "pointer" }}
                    onClick={() => {
                      setSelBond((s) => (s === k ? null : k));
                      setSelAtom(null);
                      setEditNote(null);
                    }}
                  />
                );
              })}
              {emol.atoms.map((_, i) => {
                const p = at(i);
                if (!p) return null;
                return (
                  <circle
                    key={`a${i}`}
                    data-atom={i}
                    cx={p[0]}
                    cy={p[1]}
                    r={bond * 0.2}
                    fill={selAtom === i ? ACCENT : "transparent"}
                    fillOpacity={0.35}
                    stroke={selAtom === i ? ACCENT : theme.color.accent}
                    strokeOpacity={0.6}
                    strokeDasharray={selAtom === i ? undefined : "2 2"}
                    style={{ cursor: "pointer" }}
                    onClick={() => {
                      setSelAtom((s) => (s === i ? null : i));
                      setSelBond(null);
                      setEditNote(null);
                    }}
                  />
                );
              })}
            </g>
          )}
        </svg>
      ) : (
        <div style={{ padding: theme.space[3], fontSize: 13, color: state.error ? theme.color.danger : theme.color.asymptote }}>
          {state.error ?? tr("구조식 준비 중…", "Preparing structure…")}
        </div>
      )}
      {d && caption && <div style={{ textAlign: "center", marginTop: theme.space[1], fontSize: 15, whiteSpace: "nowrap" }}>{caption}</div>}
      {d && showName && naming && (
        <div style={{ textAlign: "center", marginTop: 2, fontSize: caption ? 13 : 15, color: caption ? theme.color.asymptote : theme.color.ink, whiteSpace: "nowrap" }}>
          {/* 영어 화면에서는 영어 이름만 */}
          {getLang() === "en" ? naming.en : <>{naming.ko} <span style={{ color: theme.color.asymptote }}>({naming.en})</span></>}
        </div>
      )}
      {d && !naming && ringName && !(caption ?? "").toLowerCase().includes(ringName.en) && !(caption ?? "").includes(ringName.ko) && (
        <div style={{ textAlign: "center", marginTop: 2, fontSize: caption ? 13 : 15, color: caption ? theme.color.asymptote : theme.color.ink, whiteSpace: "nowrap" }}>
          {getLang() === "en" ? ringName.en : <>{ringName.ko} <span style={{ color: theme.color.asymptote }}>({ringName.en})</span></>}
        </div>
      )}
      {d && ir.data.showProps && props && <PropsCard p={props} width={d.width} iupac={naming?.en} />}
      {d && why && naming && (
        <ol style={{ margin: "6px auto 0", paddingLeft: 20, maxWidth: Math.max(260, d.width), fontSize: 12.5, lineHeight: 1.55, color: theme.color.ink, wordBreak: "keep-all" }}>
          {naming.steps.map((s, k) => (
            <li key={k}>{s}</li>
          ))}
        </ol>
      )}
      {d && interactive && (
        <div data-export-skip style={{ marginTop: 6, display: "grid", gap: 6, justifyItems: "center", pointerEvents: "auto" }}>
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 6 }}>
            {naming && (
              <button type="button" style={why ? onBtn : btn} onClick={() => setWhy((v) => !v)}>
                {tr("왜 이 이름?", "Why this name?")}
              </button>
            )}
            {emol && !ir.data.show3d && (
              <button
                type="button"
                style={edit ? onBtn : btn}
                onClick={() => {
                  setEdit((v) => !v);
                  setSelAtom(null);
                  setSelBond(null);
                  setEditNote(null);
                }}
              >
                {edit ? tr("편집 끝", "Done") : tr("구조 바꾸기", "Edit structure")}
              </button>
            )}
          </div>
          {edit && emol && selAtom !== null && emol.atoms[selAtom] && <AtomTools m={emol} i={selAtom} commit={commitMol} />}
          {edit && emol && selBond !== null && emol.bonds[selBond] && <BondTools m={emol} k={selBond} commit={commitMol} />}
          {edit && editNote && <div style={{ fontSize: 12.5, color: ACCENT, textAlign: "center", maxWidth: Math.max(280, d.width), wordBreak: "keep-all" }}>{editNote}</div>}
          {edit && selAtom === null && selBond === null && (
            <div style={{ fontSize: 12, color: theme.color.asymptote, textAlign: "center", wordBreak: "keep-all", maxWidth: Math.max(280, d.width) }}>
              {tr("원자를 톡 → 원소·전하·고리·작용기 · 결합을 톡 → 단일·이중·삼중, 쐐기(입체), E/Z, 첨가 반응", "Tap an atom for element, charge, rings and groups. Tap a bond for order, wedges (stereo), E/Z and addition reactions.")}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

type Commit = (next: EMol | null, label: string, note?: string) => void;
const row = { display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 5 } as const;
const rowLabel = { fontSize: 11.5, color: theme.color.asymptote, alignSelf: "center", marginRight: 2 } as const;
const small = { ...btn, minHeight: 32, padding: "0 10px" };
const smallOn = { ...onBtn, minHeight: 32, padding: "0 10px" };

/** 원자를 골랐을 때: 원소 · 전하 · 잇기 · 고리 · 작용기 · 지우기 */
function AtomTools({ m, i, commit }: { m: EMol; i: number; commit: Commit }) {
  const a = m.atoms[i] as EMol["atoms"][number];
  const [more, setMore] = useState(false);
  return (
    <div style={{ display: "grid", gap: 6, justifyItems: "center" }}>
      <div style={row}>
        {ELEMENTS.map((el) => (
          <button key={el} type="button" style={a.el === el ? smallOn : small} onClick={() => a.el !== el && commit(setElement(m, i, el), tr("원소 바꾸기", "Change element"))}>
            {el}
          </button>
        ))}
      </div>
      <div style={row}>
        <button type="button" style={small} onClick={() => commit(addAtom(m, i, "C"), tr("탄소 잇기", "Add carbon"))}>
          {tr("+ 탄소", "+ Carbon")}
        </button>
        <button type="button" style={small} aria-label={tr("전하 +1", "Charge +1")} onClick={() => commit(shiftCharge(m, i, 1), tr("전하 바꾸기", "Change charge"))}>
          ⊕
        </button>
        <button type="button" style={small} aria-label={tr("전하 −1", "Charge −1")} onClick={() => commit(shiftCharge(m, i, -1), tr("전하 바꾸기", "Change charge"))}>
          ⊖
        </button>
        {m.atoms.length > 1 && (
          <button type="button" style={{ ...small, color: theme.color.danger }} onClick={() => commit(removeAtom(m, i), tr("원자 지우기", "Delete atom"))}>
            {tr("지우기", "Delete")}
          </button>
        )}
      </div>
      <div style={row}>
        <span style={rowLabel}>{tr("고리", "Ring")}</span>
        {RINGS.map((r) => (
          <button key={`${r.n}${r.aromatic ? "a" : ""}`} type="button" style={small} onClick={() => commit(addRing(m, i, r.n, r.aromatic), tr("고리 붙이기", "Add ring"))}>
            {tr(r.ko, r.en)}
          </button>
        ))}
      </div>
      <div style={row}>
        <span style={rowLabel}>{tr("작용기", "Group")}</span>
        {(more ? GROUPS : GROUPS.slice(0, 7)).map((g) => (
          <button key={g.id} type="button" title={tr(g.ko, g.en)} style={small} onClick={() => commit(addGroup(m, i, g.id as Group), tr(`${g.ko} 붙이기`, `Add ${g.en}`))}>
            {g.label}
          </button>
        ))}
        <button type="button" style={small} onClick={() => setMore((v) => !v)}>
          {more ? tr("접기", "Less") : tr("더 보기", "More")}
        </button>
      </div>
    </div>
  );
}

/** 결합을 골랐을 때: 차수 · 쐐기 · E/Z · 첨가 반응 */
function BondTools({ m, k, commit }: { m: EMol; k: number; commit: Commit }) {
  const b = m.bonds[k] as EMol["bonds"][number];
  const ez = b.order === 2 ? flipEZ(m, k) : null;
  return (
    <div style={{ display: "grid", gap: 6, justifyItems: "center" }}>
      <div style={row}>
        {[1, 2, 3].map((o) => (
          <button key={o} type="button" style={b.order === o ? smallOn : small} onClick={() => b.order !== o && commit(setOrder(m, k, o), tr("결합 바꾸기", "Change bond"))}>
            {o === 1 ? tr("단일 ─", "Single ─") : o === 2 ? tr("이중 ═", "Double ═") : tr("삼중 ≡", "Triple ≡")}
          </button>
        ))}
      </div>
      <div style={row}>
        {b.order === 1 && (
          <button type="button" style={b.stereo ? smallOn : small} onClick={() => commit(cycleWedge(m, k), tr("입체 쐐기", "Stereo wedge"))}>
            {b.stereo === 1 ? tr("쐐기 ▶ (앞으로)", "Wedge ▶ (toward you)") : b.stereo === 6 ? tr("점선 쐐기 (뒤로)", "Hash (away from you)") : tr("쐐기 넣기", "Add wedge")}
          </button>
        )}
        {ez && (
          <button type="button" style={small} onClick={() => commit(ez, tr("E/Z 뒤집기", "Flip E/Z"))}>
            {tr("E ↔ Z 뒤집기", "Flip E ↔ Z")}
          </button>
        )}
      </div>
      {b.order >= 2 && (
        <div style={row}>
          <span style={rowLabel}>{tr("첨가 반응", "Addition")}</span>
          {REAGENTS.map((r) => (
            <button
              key={r.id}
              type="button"
              title={tr(r.ko, r.en)}
              style={small}
              onClick={() => {
                const out = addAcross(m, k, r.id as Reagent);
                if (out) commit(out.mol, tr(`${r.label} 첨가`, `Add ${r.label}`), tr(out.note.ko, out.note.en));
              }}
            >
              + {r.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** 입체 쐐기: 채운 삼각형(앞으로) · 점선 쐐기(뒤로) — 좁은 끝이 입체 중심 */
function Wedges({ d, bond }: { d: ChemDrawing; bond: number }) {
  if (!d.wedges.length) return null;
  const half = bond * 0.11;
  return (
    <g>
      {d.wedges.map((w, i) => {
        const dx = w.to[0] - w.from[0];
        const dy = w.to[1] - w.from[1];
        const L = Math.hypot(dx, dy) || 1;
        const nx = (-dy / L) * half;
        const ny = (dx / L) * half;
        if (w.kind === "wedge") {
          return <polygon key={i} points={`${w.from[0]},${w.from[1]} ${w.to[0] + nx},${w.to[1] + ny} ${w.to[0] - nx},${w.to[1] - ny}`} fill={theme.color.ink} stroke={theme.color.ink} strokeWidth={chem.lineWidth * 0.5} strokeLinejoin="round" />;
        }
        const n = Math.max(4, Math.round(L / (bond * 0.12)));
        const ticks = [];
        for (let k = 1; k <= n; k++) {
          const t = k / n;
          const cx = w.from[0] + dx * t;
          const cy = w.from[1] + dy * t;
          ticks.push(<line key={k} x1={cx + nx * t} y1={cy + ny * t} x2={cx - nx * t} y2={cy - ny * t} />);
        }
        return (
          <g key={i} stroke={theme.color.ink} strokeWidth={chem.lineWidth * 0.8} strokeLinecap="round">
            {ticks}
          </g>
        );
      })}
    </g>
  );
}

const fmt = (n: number, d = 1) => (Math.round(n * 10 ** d) / 10 ** d).toLocaleString("ko-KR");

/** 작용기·상태 이름 (props.ts는 한국어 키로 돌려준다) → 영어 화면용 */
const EN_TERMS: Record<string, string> = {
  카복실산: "carboxylic acid", 에스터: "ester", "산 무수물": "acid anhydride", 아마이드: "amide", "산 할로젠화물": "acyl halide",
  알데하이드: "aldehyde", 케톤: "ketone", 페놀: "phenol", 알코올: "alcohol", 에터: "ether", 나이트로: "nitro", 나이트릴: "nitrile",
  아민: "amine", "아닐린형 아민": "aryl amine", "방향족 질소 고리": "aromatic N-heterocycle", 싸이올: "thiol", 설폰산: "sulfonic acid",
  인산기: "phosphate", 할로젠: "halide", "알카인 (삼중 결합)": "alkyne (triple bond)", "알켄 (이중 결합)": "alkene (double bond)",
  "방향족 고리": "aromatic ring", 고체: "solid", 액체: "liquid", 기체: "gas",
};
const term = (ko: string): string => tr(ko, EN_TERMS[ko] ?? ko);

/** 물성 카드 — 계산한 값과 PubChem 값(출처 표시) */
function PropsCard({ p, width, iupac }: { p: MolProps; width: number; iupac?: string | undefined }) {
  const rows: Array<[string, string]> = [[tr("분자식", "Formula"), p.formula], [tr("분자량", "Molar mass"), `${fmt(p.mw, 2)} g/mol`]];
  if (p.state) rows.push([tr("25 °C 상태", "State at 25 °C"), term(p.state)]);
  if (p.mp != null) rows.push([tr("녹는점", "Melting point"), `${p.mp} °C`]);
  if (p.bp != null) rows.push([tr("끓는점", "Boiling point"), `${p.bp} °C`]);
  if (p.groups.length) rows.push([tr("작용기", "Functional groups"), p.groups.map(term).join(" · ")]);
  if (p.rings) rows.push([tr("고리", "Rings"), p.aromaticRings ? tr(`${p.rings}개 (방향족 ${p.aromaticRings})`, `${p.rings} (${p.aromaticRings} aromatic)`) : tr(`${p.rings}개`, String(p.rings))]);
  if (p.stereoCenters) rows.push([tr("입체 중심", "Stereocenters"), tr(`${p.stereoCenters}개 (키랄)`, `${p.stereoCenters} (chiral)`)]);
  rows.push([tr("수소 결합", "H-bonds"), tr(`주개 ${p.hbd} · 받개 ${p.hba}`, `${p.hbd} donors · ${p.hba} acceptors`)]);
  rows.push(["logP", `${fmt(p.logP, 2)} ${p.logP > 1 ? tr("(기름에 잘 녹음)", "(fat-soluble)") : p.logP < 0 ? tr("(물에 잘 녹음)", "(water-soluble)") : ""}`.trim()]);
  const name = iupac ?? p.iupac;
  if (name) rows.push(["IUPAC", name]);
  return (
    <div style={{ margin: "8px auto 0", maxWidth: Math.max(240, Math.min(360, width + 40)), border: `1px solid ${theme.color.sub}`, borderRadius: 10, padding: "6px 10px", fontSize: 12.5, lineHeight: 1.5, color: theme.color.ink }}>
      <div style={{ display: "grid", gridTemplateColumns: "auto 1fr", columnGap: 10 }}>
        {rows.map(([k, v]) => (
          <div key={k} style={{ display: "contents" }}>
            <span style={{ color: theme.color.asymptote, whiteSpace: "nowrap" }}>{k}</span>
            <span style={{ wordBreak: k === "IUPAC" ? "break-word" : "keep-all", overflowWrap: "anywhere" }}>{v}</span>
          </div>
        ))}
      </div>
      {(p.mp != null || p.bp != null) && <div style={{ marginTop: 4, fontSize: 11, color: theme.color.asymptote }}>{tr("녹는점·끓는점: PubChem 실험값", "Melting/boiling points: PubChem experimental data")} (CID {p.cid})</div>}
    </div>
  );
}

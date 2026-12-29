import { useRef, useState, type ReactElement } from "react";
import { tr } from "../../../i18n";
import { readSaved, shell, subTab, tabRow } from "../engines/b-kit";
import type { ModeProps } from "../modeTypes";
import EM3D, { type S3State, S3_DEFAULT } from "./b-em-3d";
import Electric, { type EState, E_DEFAULT } from "./b-em-electric";
import Faraday, { type FState, F_DEFAULT } from "./b-em-faraday";
import Magnetic, { type BState, B_DEFAULT } from "./b-em-magnetic";
import Particle, { type QState, Q_DEFAULT } from "./b-em-particle";
import Unified, { type UState, U_DEFAULT } from "./b-em-unified";

/**
 * 전자기 모드 — 하위 탭: 자유 실험(모두 한 공간) · 전기장 · 자기장 · 하전 입자 · 전자기 유도 · 3D.
 * 상태는 탭별로 나눠 한 덩어리로 저장한다. 캔버스 칸이 커지면 공간이 넓어진다(늘이지 않음).
 */

type Tab = "u" | "e" | "b" | "q" | "f" | "d3";
interface EMState {
  tab: Tab;
  u: UState;
  e: EState;
  b: BState;
  q: QState;
  f: FState;
  /** 3D 보기 (없던 옛 저장도 열리게 선택 항목) */
  d3?: S3State;
}
const DEFAULT: EMState = { tab: "u", u: U_DEFAULT, e: E_DEFAULT, b: B_DEFAULT, q: Q_DEFAULT, f: F_DEFAULT };

export default function EMMode({ width, height, interactive, saved, save }: ModeProps): ReactElement {
  const [st, setSt] = useState<EMState>(() => {
    const s = readSaved(saved, DEFAULT);
    return { ...s, u: { ...U_DEFAULT, ...s.u }, e: { ...E_DEFAULT, ...s.e }, b: { ...B_DEFAULT, ...s.b }, q: { ...Q_DEFAULT, ...s.q }, f: { ...F_DEFAULT, ...s.f }, d3: { ...S3_DEFAULT, ...s.d3 } };
  });
  const cur = useRef(st);

  const tabs: [Tab, string][] = [
    ["u", tr("자유 실험", "Free lab")],
    ["e", tr("전기장", "Electric field")],
    ["b", tr("자기장", "Magnetic field")],
    ["q", tr("하전 입자", "Charged particles")],
    ["f", tr("전자기 유도", "Induction")],
    ["d3", "3D"],
  ];
  /** 탭 하나의 상태 바꾸기 (label 있으면 저장) */
  function setPart<K extends Tab>(k: K, patch: Partial<EMState[K]>, label?: string) {
    const next = { ...cur.current, [k]: { ...(cur.current[k] as object), ...patch } } as EMState;
    cur.current = next;
    setSt(next);
    if (label) save(next, label);
  }
  const pick = (t: Tab) => {
    if (t === cur.current.tab) return;
    const next = { ...cur.current, tab: t };
    cur.current = next;
    setSt(next);
    save(next, tr("전자기 탭", "EM tab"));
  };

  const sub = { interactive };
  return (
    <div style={shell(width, height)}>
      <div role="tablist" style={tabRow}>
        {tabs.map(([k, name]) => (
          <button key={k} type="button" role="tab" aria-selected={st.tab === k} onClick={() => pick(k)} style={subTab(st.tab === k)}>
            {name}
          </button>
        ))}
      </div>
      {st.tab === "u" && <Unified {...sub} st={st.u} set={(p, l) => setPart("u", p, l)} />}
      {st.tab === "e" && <Electric {...sub} st={st.e} set={(p, l) => setPart("e", p, l)} />}
      {st.tab === "b" && <Magnetic {...sub} st={st.b} set={(p, l) => setPart("b", p, l)} />}
      {st.tab === "q" && <Particle {...sub} st={st.q} set={(p, l) => setPart("q", p, l)} />}
      {st.tab === "f" && <Faraday {...sub} st={st.f} set={(p, l) => setPart("f", p, l)} />}
      {st.tab === "d3" && <EM3D {...sub} st={st.d3 ?? S3_DEFAULT} set={(p, l) => setPart("d3", p, l)} />}
    </div>
  );
}

import { useRef, useState, type ReactElement } from "react";
import { tr } from "../../../i18n";
import { readSaved, shell, subTab, tabRow } from "../engines/b-kit";
import type { ModeProps } from "../modeTypes";
import Compton, { COMPTON0, type ComptonP } from "./b-quantum-compton";
import Photo, { PHOTO0, type PhotoP } from "./b-quantum-photo";
import { Diffraction, DIFF0, DoubleSlit, SLIT0, type DiffP, type SlitP } from "./b-quantum-slit";
import Tunnelling, { TUNNEL0, type TunnelP } from "./b-quantum-tunnel";
import Hydrogen, { HYD0, type HydP } from "./b-quantum-hydrogen";

/**
 * 양자 모드 — 하위 탭 여섯: 광전 효과 · 이중 슬릿 · 전자 회절 · 콤프턴 산란 ·
 *   슈뢰딩거(장벽·유한 우물·상자·조화 진동자·계단·직접 그리기) · 수소 원자 궤도.
 * 상태 = 지금 탭 + 탭마다의 값. 슬라이더를 놓을 때·단추를 누를 때만 save (Undo 1단계).
 */

type Tab = "photo" | "slit" | "diff" | "compton" | "tunnel" | "hyd";
interface QState {
  tab: Tab;
  photo: PhotoP;
  slit: SlitP;
  diff: DiffP;
  compton: ComptonP;
  tunnel: TunnelP;
  hyd: HydP;
}
type Sub = Exclude<keyof QState, "tab">;
const Q0: QState = { tab: "photo", photo: PHOTO0, slit: SLIT0, diff: DIFF0, compton: COMPTON0, tunnel: TUNNEL0, hyd: HYD0 };
const TABS: readonly Tab[] = ["photo", "slit", "diff", "compton", "tunnel", "hyd"];

function load(saved: unknown): QState {
  const s = readSaved<QState>(saved, Q0);
  return {
    tab: TABS.includes(s.tab) ? s.tab : "photo",
    photo: readSaved(s.photo, PHOTO0),
    slit: readSaved(s.slit, SLIT0),
    diff: readSaved(s.diff, DIFF0),
    compton: readSaved(s.compton, COMPTON0),
    tunnel: readSaved(s.tunnel, TUNNEL0),
    hyd: readSaved(s.hyd, HYD0),
  };
}

export default function QuantumMode({ width, height, interactive, saved, save }: ModeProps): ReactElement {
  const [st, setSt] = useState(() => load(saved));
  const ref = useRef(st);
  ref.current = st;

  const update =
    <K extends Sub>(key: K) =>
    (patch: Partial<QState[K]>, done: boolean, label: string) => {
      const n: QState = { ...ref.current, [key]: { ...ref.current[key], ...patch } };
      ref.current = n;
      setSt(n);
      if (done) save(n, label);
    };
  const go = (tab: Tab) => {
    if (tab === ref.current.tab) return;
    const n = { ...ref.current, tab };
    ref.current = n;
    setSt(n);
    save(n, tr("양자 탭 바꾸기", "Switch quantum tab"));
  };

  const names: Record<Tab, string> = {
    photo: tr("광전 효과", "Photoelectric effect"),
    slit: tr("이중 슬릿", "Double slit"),
    diff: tr("전자 회절", "Electron diffraction"),
    compton: tr("콤프턴 산란", "Compton scattering"),
    tunnel: tr("슈뢰딩거", "Schrödinger"),
    hyd: tr("수소 원자", "Hydrogen atom"),
  };

  return (
    <div style={shell(width, height)}>
      <div role="tablist" style={tabRow}>
        {TABS.map((t) => (
          <button key={t} type="button" role="tab" aria-selected={st.tab === t} disabled={!interactive && st.tab !== t} style={subTab(st.tab === t)} onClick={() => go(t)}>
            {names[t]}
          </button>
        ))}
      </div>
      {st.tab === "photo" && <Photo p={st.photo} set={update("photo")} interactive={interactive} />}
      {st.tab === "slit" && <DoubleSlit p={st.slit} set={update("slit")} interactive={interactive} />}
      {st.tab === "diff" && <Diffraction p={st.diff} set={update("diff")} interactive={interactive} />}
      {st.tab === "compton" && <Compton p={st.compton} set={update("compton")} interactive={interactive} />}
      {st.tab === "tunnel" && <Tunnelling p={st.tunnel} set={update("tunnel")} interactive={interactive} />}
      {st.tab === "hyd" && <Hydrogen p={st.hyd} set={update("hyd")} interactive={interactive} />}
    </div>
  );
}

import { useRef, useState, type ReactElement } from "react";
import { tr } from "../../../i18n";
import { bar, readSaved, shell, subTab } from "../engines/b-kit";
import type { ModeProps } from "../modeTypes";
import Compton, { COMPTON0, type ComptonP } from "./b-quantum-compton";
import Photo, { PHOTO0, type PhotoP } from "./b-quantum-photo";
import { Diffraction, DIFF0, DoubleSlit, SLIT0, type DiffP, type SlitP } from "./b-quantum-slit";
import Tunnelling, { TUNNEL0, type TunnelP } from "./b-quantum-tunnel";

/**
 * 양자 모드 — 하위 탭 다섯: 광전 효과 · 이중 슬릿 · 전자 회절 · 콤프턴 산란 · 터널링(속박 상태 포함).
 * 상태 = 지금 탭 + 탭마다의 값. 슬라이더를 놓을 때·단추를 누를 때만 save (Undo 1단계).
 */

type Tab = "photo" | "slit" | "diff" | "compton" | "tunnel";
interface QState {
  tab: Tab;
  photo: PhotoP;
  slit: SlitP;
  diff: DiffP;
  compton: ComptonP;
  tunnel: TunnelP;
}
type Sub = Exclude<keyof QState, "tab">;
const Q0: QState = { tab: "photo", photo: PHOTO0, slit: SLIT0, diff: DIFF0, compton: COMPTON0, tunnel: TUNNEL0 };
const TABS: readonly Tab[] = ["photo", "slit", "diff", "compton", "tunnel"];

function load(saved: unknown): QState {
  const s = readSaved<QState>(saved, Q0);
  return {
    tab: TABS.includes(s.tab) ? s.tab : "photo",
    photo: readSaved(s.photo, PHOTO0),
    slit: readSaved(s.slit, SLIT0),
    diff: readSaved(s.diff, DIFF0),
    compton: readSaved(s.compton, COMPTON0),
    tunnel: readSaved(s.tunnel, TUNNEL0),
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
    tunnel: tr("터널링", "Tunnelling"),
  };

  return (
    <div style={shell(width, height)}>
      <div role="tablist" style={{ ...bar, flexWrap: "nowrap", overflowX: "auto", scrollbarWidth: "none" }}>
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
    </div>
  );
}

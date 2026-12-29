import { useRef, useState, type ReactElement } from "react";
import { tr } from "../../../i18n";
import { readSaved, shell, subTab, tabRow } from "../engines/b-kit";
import type { ModeProps } from "../modeTypes";
import Doppler, { DOP0, type DopP } from "./b-waves-doppler";
import RippleTank, { readRipple, RIPPLE0, type RippleP } from "./b-waves-ripple";
import StandingWave, { STRING0, type StringP } from "./b-waves-string";

/**
 * 파동 모드 — 하위 탭 셋: 물결통(간섭·회절, 파원·벽 놓기) · 정상파(줄·관) · 도플러 효과.
 * 상태 = 지금 탭 + 탭마다의 값. 슬라이더를 놓을 때·단추를 누를 때·끌기를 끝낼 때만 save (Undo 1단계).
 */

type Tab = "ripple" | "string" | "doppler";
interface WState {
  tab: Tab;
  ripple: RippleP;
  string: StringP;
  doppler: DopP;
}
type Sub = Exclude<keyof WState, "tab">;
const TABS: readonly Tab[] = ["ripple", "string", "doppler"];

function load(saved: unknown): WState {
  const s = readSaved<WState>(saved, { tab: "ripple", ripple: RIPPLE0, string: STRING0, doppler: DOP0 });
  return {
    tab: TABS.includes(s.tab) ? s.tab : "ripple",
    ripple: readRipple(readSaved(s.ripple, RIPPLE0)),
    string: readSaved(s.string, STRING0),
    doppler: readSaved(s.doppler, DOP0),
  };
}

export default function WavesMode({ width, height, interactive, saved, save }: ModeProps): ReactElement {
  const [st, setSt] = useState(() => load(saved));
  const ref = useRef(st);
  ref.current = st;

  const update =
    <K extends Sub>(key: K) =>
    (patch: Partial<WState[K]>, done: boolean, label: string) => {
      const n: WState = { ...ref.current, [key]: { ...ref.current[key], ...patch } };
      ref.current = n;
      setSt(n);
      if (done) save(n, label);
    };
  const go = (tab: Tab) => {
    if (tab === ref.current.tab) return;
    const n = { ...ref.current, tab };
    ref.current = n;
    setSt(n);
    save(n, tr("파동 탭 바꾸기", "Switch waves tab"));
  };

  const names: Record<Tab, string> = {
    ripple: tr("물결통", "Ripple tank"),
    string: tr("정상파", "Standing waves"),
    doppler: tr("도플러 효과", "Doppler effect"),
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
      {st.tab === "ripple" && <RippleTank p={st.ripple} set={update("ripple")} interactive={interactive} />}
      {st.tab === "string" && <StandingWave p={st.string} set={update("string")} interactive={interactive} />}
      {st.tab === "doppler" && <Doppler p={st.doppler} set={update("doppler")} interactive={interactive} />}
    </div>
  );
}

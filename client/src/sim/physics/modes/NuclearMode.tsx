import { useRef, useState, type ReactElement } from "react";
import { tr } from "../../../i18n";
import { readSaved, shell, subTab, tabRow } from "../engines/b-kit";
import type { ModeProps } from "../modeTypes";
import Battery, { BAT0, type BatP } from "./b-nuc-battery";
import Fission, { FISSION0, type FissionP } from "./b-nuc-fission";
import Fusion, { FUSION0, type FusionP } from "./b-nuc-fusion";
import Supernova, { SN0, type SnP } from "./b-nuc-supernova";

/**
 * 원자핵 모드 — 하위 탭 셋: 핵분열(연쇄 반응) · 핵융합(D–T · pp 연쇄 · 로슨 조건) · 핵전지(RTG · 베타볼타).
 * 초신성은 천문학 상자로 옮겼다 (astro/SupernovaBox). 예전에 초신성 탭으로 저장한 상자는 그 탭을 그대로 보여 준다.
 * 상태 = 지금 탭 + 탭마다의 값. 슬라이더를 놓을 때·단추를 누를 때만 save (Undo 1단계).
 */

type Tab = "fission" | "fusion" | "battery" | "supernova";
interface NState {
  tab: Tab;
  fission: FissionP;
  fusion: FusionP;
  battery: BatP;
  supernova: SnP;
}
type Sub = Exclude<keyof NState, "tab">;
const N0: NState = { tab: "fission", fission: FISSION0, fusion: FUSION0, battery: BAT0, supernova: SN0 };
const TABS: readonly Tab[] = ["fission", "fusion", "battery", "supernova"];

function load(saved: unknown): NState {
  const s = readSaved<NState>(saved, N0);
  // 미리 정한 화면으로 열 때 "nuclear/fusion:pp" → {tab, fusion:{view}}
  return {
    tab: TABS.includes(s.tab) ? s.tab : "fission",
    fission: readSaved(s.fission, FISSION0),
    fusion: readSaved(s.fusion, FUSION0),
    battery: readSaved(s.battery, BAT0),
    supernova: readSaved(s.supernova, SN0),
  };
}

export default function NuclearMode({ width, height, interactive, saved, save }: ModeProps): ReactElement {
  const [st, setSt] = useState(() => load(saved));
  const ref = useRef(st);
  ref.current = st;

  const update =
    <K extends Sub>(key: K) =>
    (patch: Partial<NState[K]>, done: boolean, label: string) => {
      const n: NState = { ...ref.current, [key]: { ...ref.current[key], ...patch } };
      ref.current = n;
      setSt(n);
      if (done) save(n, label);
    };
  const go = (tab: Tab) => {
    if (tab === ref.current.tab) return;
    const n = { ...ref.current, tab };
    ref.current = n;
    setSt(n);
    save(n, tr("원자핵 탭 바꾸기", "Switch nuclear tab"));
  };

  const names: Record<Tab, string> = {
    fission: tr("핵분열", "Fission"),
    fusion: tr("핵융합", "Fusion"),
    battery: tr("핵전지", "Nuclear battery"),
    supernova: tr("초신성", "Supernova"),
  };

  return (
    <div style={shell(width, height)}>
      <div role="tablist" style={tabRow}>
        {TABS.filter((t) => t !== "supernova" || st.tab === "supernova").map((t) => (
          <button key={t} type="button" role="tab" aria-selected={st.tab === t} disabled={!interactive && st.tab !== t} style={subTab(st.tab === t)} onClick={() => go(t)}>
            {names[t]}
          </button>
        ))}
      </div>
      {st.tab === "fission" && <Fission p={st.fission} set={update("fission")} interactive={interactive} />}
      {st.tab === "fusion" && <Fusion p={st.fusion} set={update("fusion")} interactive={interactive} />}
      {st.tab === "battery" && <Battery p={st.battery} set={update("battery")} interactive={interactive} />}
      {st.tab === "supernova" && <Supernova p={st.supernova} set={update("supernova")} interactive={interactive} />}
    </div>
  );
}

import { Pause, Play } from "lucide-react";
import { useRef, useState, type ReactElement } from "react";
import { tr } from "../../../i18n";
import { btn, onBtn } from "../../../render/figureKit";
import { shell, subTab, tabRow } from "../engines/b-kit";
import type { ModeProps } from "../modeTypes";
import { BandView, BraggView, PNView, type BandState, type BraggState, type PNState } from "./b-solid-bands";
import { DispersionView, LatticeView, type DispState, type LatState } from "./b-solid-lattice";
import { SOLAR0, SolarView, type SolarState } from "./b-solid-solar";

/**
 * 고체 물리 — 격자 진동(포논) · 분산 관계 · 에너지 띠 · p–n 접합 · 태양 전지 · 브래그 회절
 * 상태는 화면마다 한 조각씩, 놓을 때·탭을 바꿀 때만 저장한다.
 */

type Tab = "lattice" | "disp" | "band" | "pn" | "solar" | "bragg";

interface SolidState {
  tab: Tab;
  lat: LatState;
  disp: DispState;
  band: BandState;
  pn: PNState;
  solar: SolarState;
  bragg: BraggState;
}

const DEF: SolidState = {
  tab: "lattice",
  lat: { kind: "square", K: 1, T: 300, exag: 2, bath: "all", heat: true },
  disp: { diatomic: false, kk: 0.5, K: 1, ratio: 2.5, optical: false },
  band: { mat: "si", eg: 1.12, T: 300, dope: "i", logN: 16 },
  pn: { bias: 0, logNa: 16, logNd: 16, T: 300 },
  solar: SOLAR0,
  bragg: { theta: 20, d: 2.82, lam: 1.54, N: 6 },
};

function load(saved: unknown): SolidState {
  if (!saved || typeof saved !== "object") return DEF;
  const s = saved as Partial<SolidState>;
  const tabs: Tab[] = ["lattice", "disp", "band", "pn", "solar", "bragg"];
  return {
    tab: s.tab && tabs.includes(s.tab) ? s.tab : DEF.tab,
    lat: { ...DEF.lat, ...s.lat },
    disp: { ...DEF.disp, ...s.disp },
    band: { ...DEF.band, ...s.band },
    pn: { ...DEF.pn, ...s.pn },
    solar: { ...DEF.solar, ...s.solar },
    bragg: { ...DEF.bragg, ...s.bragg },
  };
}

export default function SolidMode({ width, height, interactive, saved, save }: ModeProps): ReactElement {
  const [st, setSt] = useState(() => load(saved));
  const cur = useRef(st);
  const [playing, setPlaying] = useState(true);

  const put = (next: SolidState, label?: string) => {
    cur.current = next;
    setSt(next);
    if (label) save(next, label);
  };
  function slice<K extends Exclude<keyof SolidState, "tab">>(key: K) {
    return (next: SolidState[K], label?: string) => put({ ...cur.current, [key]: next }, label);
  }
  const common = { playing, interactive, play: () => setPlaying(true) };

  const TABS: [Tab, string][] = [
    ["lattice", tr("격자 진동", "Lattice vibrations")],
    ["disp", tr("분산 관계", "Dispersion")],
    ["band", tr("에너지 띠", "Energy bands")],
    ["pn", tr("p–n 접합", "p–n junction")],
    ["solar", tr("태양 전지", "Solar cell")],
    ["bragg", tr("브래그 회절", "Bragg diffraction")],
  ];

  return (
    <div style={shell(width, height)} inert={!interactive}>
      <div style={tabRow}>
        <div role="tablist" style={{ display: "contents" }}>
          {TABS.map(([k, name]) => (
            <button key={k} type="button" role="tab" aria-selected={st.tab === k} style={subTab(st.tab === k)} onClick={() => k !== st.tab && put({ ...cur.current, tab: k }, tr("고체 화면 바꾸기", "Switch solid-state view"))}>
              {name}
            </button>
          ))}
        </div>
        <button type="button" aria-label={playing ? tr("멈추기", "Pause") : tr("재생", "Play")} style={{ ...(playing ? btn : onBtn), minHeight: 28, padding: "2px 10px", flexShrink: 0 }} onClick={() => setPlaying((p) => !p)}>
          {playing ? <Pause size={14} /> : <Play size={14} />}
          {playing ? tr("멈추기", "Pause") : tr("재생", "Play")}
        </button>
      </div>
      {st.tab === "lattice" && <LatticeView st={st.lat} set={slice("lat")} {...common} />}
      {st.tab === "disp" && <DispersionView st={st.disp} set={slice("disp")} {...common} />}
      {st.tab === "band" && <BandView st={st.band} set={slice("band")} {...common} />}
      {st.tab === "pn" && <PNView st={st.pn} set={slice("pn")} {...common} />}
      {st.tab === "solar" && <SolarView st={st.solar} set={slice("solar")} {...common} />}
      {st.tab === "bragg" && <BraggView st={st.bragg} set={slice("bragg")} {...common} />}
    </div>
  );
}

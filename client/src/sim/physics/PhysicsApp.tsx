import { lazy, Suspense, useRef, useState, type ComponentType, type PointerEvent as RPointerEvent, type ReactElement } from "react";
import { tr } from "../../i18n";
import { readState, type SimAppProps } from "../types";
import type { ModeProps } from "./modeTypes";
import { btn, onBtn } from "../../render/figureKit";
import { C, useElementSize } from "./ui";

/**
 * 물리 샌드박스 — 한 상자 안에서 위쪽 탭으로 역학·유체·열역학·전자기·광학·양자·고체를 갈아탄다.
 *   상자 폭 = props.width (손잡이로 키우면 시뮬레이션 공간 자체가 넓어진다), 높이 = 아래 손잡이로 끌어 맞춤.
 *   상태: data.state = JSON {mode, modes:{역학:…, 유체:…}} — 모드마다 자기 상태를 save()로 남긴다 (Undo 1단계).
 */

export type ModeKey = "mechanics" | "fluid" | "thermo" | "em" | "optics" | "waves" | "quantum" | "solid" | "nuclear";

const MODES: Array<{ key: ModeKey; ko: string; en: string }> = [
  { key: "mechanics", ko: "역학", en: "Mechanics" },
  { key: "fluid", ko: "유체", en: "Fluids" },
  { key: "thermo", ko: "열역학", en: "Thermo" },
  { key: "em", ko: "전자기", en: "E&M" },
  { key: "optics", ko: "광학", en: "Optics" },
  { key: "waves", ko: "파동", en: "Waves" },
  { key: "quantum", ko: "양자", en: "Quantum" },
  { key: "solid", ko: "고체", en: "Solid state" },
  { key: "nuclear", ko: "핵·천체", en: "Nuclear & astro" },
];

const VIEWS: Record<ModeKey, ComponentType<ModeProps>> = {
  mechanics: lazy(() => import("./modes/MechanicsMode")),
  fluid: lazy(() => import("./modes/FluidMode")),
  thermo: lazy(() => import("./modes/ThermoMode")),
  em: lazy(() => import("./modes/EMMode")),
  optics: lazy(() => import("./modes/OpticsMode")),
  waves: lazy(() => import("./modes/WavesMode")),
  quantum: lazy(() => import("./modes/QuantumMode")),
  solid: lazy(() => import("./modes/SolidMode")),
  nuclear: lazy(() => import("./modes/NuclearMode")),
};

interface Saved {
  mode: ModeKey;
  modes: Partial<Record<ModeKey, unknown>>;
}

const GRIP_H = 12;
const MIN_H = 360;
const MAX_H = 2400;

const isMode = (k: unknown): k is ModeKey => typeof k === "string" && MODES.some((m) => m.key === k);

/**
 * 처음 놓을 때의 상태 — 예시 이름 "모드/세부탭" 또는 "모드/세부탭:보기" 를 그 화면으로 연다.
 *   예) "quantum/hyd" → 양자 · 수소 원자,  "quantum/tunnel:box" → 양자 · 슈뢰딩거 · 상자 속 입자
 */
function startFrom(preset: string | undefined): Saved {
  const [m, sub] = (preset ?? "").split("/");
  const mode: ModeKey = isMode(m) ? m : "mechanics";
  if (!sub || !isMode(m)) return { mode, modes: {} };
  const [tab, view] = sub.split(":");
  const inner: Record<string, unknown> = { tab };
  if (view) inner[tab!] = { view };
  return { mode, modes: { [mode]: inner } };
}

/**
 * 되돌리기(Undo)·다시하기가 data.state를 바꾸면, 안의 탭들은 처음 읽은 상태를 들고 있으므로
 * 우리가 쓴 값이 아닐 때 통째로 다시 연다 (key 바꾸기).
 */
export default function PhysicsApp(sim: SimAppProps): ReactElement {
  const last = useRef(sim.data.state);
  const gen = useRef(0);
  if (sim.data.state !== last.current) {
    last.current = sim.data.state;
    gen.current++;
  }
  return <PhysicsInner key={gen.current} sim={sim} onWrote={(st) => (last.current = st)} />;
}

function PhysicsInner({ sim, onWrote }: { sim: SimAppProps; onWrote: (state: string) => void }): ReactElement {
  const { width, data, interactive } = sim;
  const [first] = useState(() => readState<Saved>(data, startFrom(data.preset)));
  const [mode, setMode] = useState<ModeKey>(isMode(first.mode) ? first.mode : "mechanics");
  const modesRef = useRef<Partial<Record<ModeKey, unknown>>>(first.modes ?? {});
  const [liveH, setLiveH] = useState<number | null>(null);
  const H = Math.round(liveH ?? data.h ?? 520);
  // 위 탭 줄은 좁은 상자에서 두 줄로 접힌다 → 실제 높이를 재서 뺀다
  const tabRef = useRef<HTMLDivElement | null>(null);
  const tabH = useElementSize(tabRef).h || 38;
  const innerH = Math.max(120, H - tabH - GRIP_H);

  const write = (m: ModeKey, label: string) => {
    const state = JSON.stringify({ mode: m, modes: modesRef.current });
    onWrote(state);
    sim.commit({ state }, label);
  };

  const pick = (m: ModeKey) => {
    if (m === mode) return;
    setMode(m);
    write(m, tr("물리 탭 바꾸기", "Switch physics tab"));
  };

  const save = (m: ModeKey) => (state: unknown, label: string) => {
    modesRef.current = { ...modesRef.current, [m]: state };
    write(m, label);
  };

  // 아래 손잡이로 높이 맞추기 — 끄는 동안은 화면에서만, 놓을 때 한 번 기록
  const grip = useRef<{ y: number; h: number; k: number } | null>(null);
  const onGripDown = (e: RPointerEvent<HTMLDivElement>) => {
    if (!interactive) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const box = e.currentTarget.parentElement?.getBoundingClientRect();
    grip.current = { y: e.clientY, h: H, k: box && box.width > 0 ? box.width / width : 1 };
  };
  const onGripMove = (e: RPointerEvent<HTMLDivElement>) => {
    const g = grip.current;
    if (!g) return;
    setLiveH(Math.max(MIN_H, Math.min(MAX_H, g.h + (e.clientY - g.y) / g.k)));
  };
  const onGripUp = () => {
    const g = grip.current;
    grip.current = null;
    if (g && liveH !== null && Math.abs(liveH - g.h) > 1) sim.commit({ h: Math.round(liveH) }, tr("상자 높이", "Box height"));
    setLiveH(null);
  };

  const View = VIEWS[mode];
  const narrow = width < 420; // 휴대폰 폭: 탭 일곱 개가 한 줄에 들어가게 조금 촘촘히
  // 기존 그림처럼 바깥 틀 없이: 위 가운데 탭 알약 · 그림 · 아래 높이 손잡이 (제목은 SimObject가 아래에 그린다)
  return (
    <div style={{ width, height: H, position: "relative", overflow: "hidden", pointerEvents: interactive ? "auto" : "none", boxSizing: "border-box", display: "flex", flexDirection: "column" }}>
      <div ref={tabRef} role="tablist" aria-label={tr("물리 분야", "Physics topic")} data-export-skip style={{ flex: "none", display: "flex", flexWrap: "wrap", justifyContent: "center", alignItems: "center", gap: narrow ? 4 : 6, padding: "4px 0 8px" }}>
        {MODES.map((m) => {
          const on = m.key === mode;
          return (
            <button key={m.key} type="button" role="tab" aria-selected={on} onClick={() => pick(m.key)} style={{ ...(on ? onBtn : btn), flex: "none", ...(narrow ? { padding: "3px 7px" } : null) }}>
              {tr(m.ko, m.en)}
            </button>
          );
        })}
      </div>
      <div style={{ position: "relative", height: innerH, flex: "none", overflow: "hidden" }}>
        <Suspense fallback={<div style={{ height: "100%", display: "grid", placeItems: "center", fontSize: 13, color: C.muted }}>{tr("불러오는 중…", "Loading…")}</div>}>
          <View key={mode} width={width} height={innerH} interactive={interactive} saved={modesRef.current[mode]} save={save(mode)} sim={sim} />
        </Suspense>
      </div>
      <div
        data-export-skip
        role="separator"
        aria-orientation="horizontal"
        aria-label={tr("끌어서 상자 높이 바꾸기", "Drag to resize the box height")}
        title={tr("끌어서 높이 바꾸기", "Drag to resize")}
        onPointerDown={onGripDown}
        onPointerMove={onGripMove}
        onPointerUp={onGripUp}
        onPointerCancel={onGripUp}
        style={{ height: GRIP_H, flex: "none", cursor: interactive ? "ns-resize" : undefined, touchAction: "none", display: "grid", placeItems: "center" }}
      >
        <span style={{ width: 36, height: 4, borderRadius: 2, background: liveH !== null ? C.accent : C.sub, opacity: interactive ? 1 : 0 }} />
      </div>
    </div>
  );
}

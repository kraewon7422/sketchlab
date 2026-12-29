import { lazy, Suspense, useRef, useState, type ComponentType, type PointerEvent as RPointerEvent, type ReactElement } from "react";
import { tr } from "../../i18n";
import { readState, type SimAppProps } from "../types";
import type { ModeProps } from "./modeTypes";
import { btn, onBtn } from "../../render/figureKit";
import { C } from "./ui";

/**
 * 물리 샌드박스 — 한 상자 안에서 위쪽 탭으로 역학·유체·열역학·전자기·광학·양자·고체를 갈아탄다.
 *   상자 폭 = props.width (손잡이로 키우면 시뮬레이션 공간 자체가 넓어진다), 높이 = 아래 손잡이로 끌어 맞춤.
 *   상태: data.state = JSON {mode, modes:{역학:…, 유체:…}} — 모드마다 자기 상태를 save()로 남긴다 (Undo 1단계).
 */

export type ModeKey = "mechanics" | "fluid" | "thermo" | "em" | "optics" | "quantum" | "solid";

const MODES: Array<{ key: ModeKey; ko: string; en: string }> = [
  { key: "mechanics", ko: "역학", en: "Mechanics" },
  { key: "fluid", ko: "유체", en: "Fluids" },
  { key: "thermo", ko: "열역학", en: "Thermo" },
  { key: "em", ko: "전자기", en: "E&M" },
  { key: "optics", ko: "광학", en: "Optics" },
  { key: "quantum", ko: "양자", en: "Quantum" },
  { key: "solid", ko: "고체", en: "Solid state" },
];

const VIEWS: Record<ModeKey, ComponentType<ModeProps>> = {
  mechanics: lazy(() => import("./modes/MechanicsMode")),
  fluid: lazy(() => import("./modes/FluidMode")),
  thermo: lazy(() => import("./modes/ThermoMode")),
  em: lazy(() => import("./modes/EMMode")),
  optics: lazy(() => import("./modes/OpticsMode")),
  quantum: lazy(() => import("./modes/QuantumMode")),
  solid: lazy(() => import("./modes/SolidMode")),
};

interface Saved {
  mode: ModeKey;
  modes: Partial<Record<ModeKey, unknown>>;
}

const TAB_H = 38;
const GRIP_H = 12;
const MIN_H = 360;
const MAX_H = 2400;

const isMode = (k: unknown): k is ModeKey => typeof k === "string" && MODES.some((m) => m.key === k);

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
  const [first] = useState(() => readState<Saved>(data, { mode: isMode(data.preset) ? data.preset : "mechanics", modes: {} }));
  const [mode, setMode] = useState<ModeKey>(isMode(first.mode) ? first.mode : "mechanics");
  const modesRef = useRef<Partial<Record<ModeKey, unknown>>>(first.modes ?? {});
  const [liveH, setLiveH] = useState<number | null>(null);
  const H = Math.round(liveH ?? data.h ?? 520);
  const innerH = H - TAB_H - GRIP_H;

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
  return (
    <div
      style={{
        width,
        height: H,
        position: "relative",
        background: "#fff",
        border: `1px solid ${C.line}`,
        borderRadius: 12,
        overflow: "hidden",
        pointerEvents: interactive ? "auto" : "none",
        boxSizing: "border-box",
        display: "flex",
        flexDirection: "column",
      }}
    >
      <div role="tablist" aria-label={tr("물리 분야", "Physics topic")} data-export-skip style={{ height: TAB_H, flex: "none", display: "flex", alignItems: "center", gap: 5, padding: "0 8px", borderBottom: `1px solid ${C.grid}`, overflowX: "auto", scrollbarWidth: "none" }}>
        <span style={{ fontSize: 12.5, fontWeight: 600, color: C.ink, marginRight: 4, whiteSpace: "nowrap" }}>{tr("물리 샌드박스", "Physics Sandbox")}</span>
        {MODES.map((m) => {
          const on = m.key === mode;
          return (
            <button key={m.key} type="button" role="tab" aria-selected={on} onClick={() => pick(m.key)} style={{ ...(on ? onBtn : btn), minHeight: 26, minWidth: 0, padding: "2px 10px", flex: "none" }}>
              {tr(m.ko, m.en)}
            </button>
          );
        })}
      </div>
      <div style={{ position: "relative", height: innerH, flex: "none", overflow: "hidden" }}>
        <Suspense fallback={<div style={{ height: "100%", display: "grid", placeItems: "center", fontSize: 13, color: C.muted }}>{tr("불러오는 중…", "Loading…")}</div>}>
          <View key={mode} width={width - 2} height={innerH} interactive={interactive} saved={modesRef.current[mode]} save={save(mode)} sim={sim} />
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
        style={{ height: GRIP_H, flex: "none", cursor: interactive ? "ns-resize" : undefined, touchAction: "none", display: "grid", placeItems: "center", borderTop: `1px solid ${C.grid}` }}
      >
        <span style={{ width: 36, height: 4, borderRadius: 2, background: liveH !== null ? C.accent : C.sub }} />
      </div>
    </div>
  );
}

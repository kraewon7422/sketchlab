import { lazy, Suspense, useRef, useState, type ComponentType, type PointerEvent as RPointerEvent, type ReactElement } from "react";
import { tr } from "../../i18n";
import { readState, type SimAppProps } from "../types";
import type { ModeProps } from "./modeTypes";
import { btn, onBtn } from "../../render/figureKit";
import { C, SimVisible, useElementSize, useOnScreen } from "./ui";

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
const MIN_W = 300;
const MAX_W = 1600;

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
  const { data, interactive } = sim;
  const [first] = useState(() => readState<Saved>(data, startFrom(data.preset)));
  const [mode, setMode] = useState<ModeKey>(isMode(first.mode) ? first.mode : "mechanics");
  const modesRef = useRef<Partial<Record<ModeKey, unknown>>>(first.modes ?? {});
  const [liveH, setLiveH] = useState<number | null>(null);
  const [liveW, setLiveW] = useState<number | null>(null);
  const H = Math.round(liveH ?? data.h ?? 520);
  // 옆·모서리 손잡이로 끄는 동안은 화면에서만 넓히고, 놓을 때 상자 폭(transform.scale)과 함께 한 번 기록
  const width = Math.round(liveW ?? sim.width);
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

  // 손잡이로 크기 맞추기 — 아래(높이) · 오른쪽(폭) · 오른쪽 아래 모서리(둘 다). 끄는 동안은 화면에서만, 놓을 때 한 번 기록.
  //   k = 화면 px / CSS px (노트 확대·축소) — 끈 거리를 k로 나눠 상자 크기로
  const rootRef = useRef<HTMLDivElement | null>(null);
  const grip = useRef<{ x: number; y: number; w: number; h: number; k: number; ax: "h" | "w" | "both" } | null>(null);
  const gripDown = (ax: "h" | "w" | "both") => (e: RPointerEvent<HTMLDivElement>) => {
    if (!interactive) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const box = rootRef.current?.getBoundingClientRect();
    grip.current = { x: e.clientX, y: e.clientY, w: width, h: H, k: box && box.width > 0 ? box.width / width : 1, ax };
  };
  const onGripMove = (e: RPointerEvent<HTMLDivElement>) => {
    const g = grip.current;
    if (!g) return;
    if (g.ax !== "w") setLiveH(Math.max(MIN_H, Math.min(MAX_H, g.h + (e.clientY - g.y) / g.k)));
    if (g.ax !== "h") setLiveW(Math.max(MIN_W, Math.min(MAX_W, g.w + (e.clientX - g.x) / g.k)));
  };
  const onGripUp = () => {
    const g = grip.current;
    grip.current = null;
    if (g) {
      const dh = liveH !== null && Math.abs(liveH - g.h) > 1 ? Math.round(liveH) : null;
      const dw = liveW !== null && Math.abs(liveW - g.w) > 1 ? Math.round(liveW) : null;
      if (dw !== null && sim.resize) sim.resize(dw, dh, tr("상자 크기", "Box size"));
      else if (dh !== null) sim.commit({ h: dh }, tr("상자 높이", "Box height"));
    }
    setLiveH(null);
    setLiveW(null);
  };
  // 화면 밖(노트를 넘겨 안 보이는 곳)의 상자는 애니메이션을 쉰다 — 여러 상자를 놓아도 보이는 것만 계산
  const onScreen = useOnScreen(rootRef);
  const gripEvents = { onPointerMove: onGripMove, onPointerUp: onGripUp, onPointerCancel: onGripUp };
  const dragging = liveH !== null || liveW !== null;

  const View = VIEWS[mode];
  const narrow = width < 420; // 휴대폰 폭: 탭 일곱 개가 한 줄에 들어가게 조금 촘촘히
  // 기존 그림처럼 바깥 틀 없이: 위 가운데 탭 알약 · 그림 · 아래 높이 손잡이 (제목은 SimObject가 아래에 그린다)
  return (
    <div ref={rootRef} style={{ width, height: H, position: "relative", overflow: "hidden", pointerEvents: interactive ? "auto" : "none", boxSizing: "border-box", display: "flex", flexDirection: "column" }}>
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
          <SimVisible.Provider value={onScreen}>
            <View key={mode} width={width} height={innerH} interactive={interactive} saved={modesRef.current[mode]} save={save(mode)} sim={sim} />
          </SimVisible.Provider>
        </Suspense>
      </div>
      <div
        data-export-skip
        role="separator"
        aria-orientation="horizontal"
        aria-label={tr("끌어서 상자 높이 바꾸기", "Drag to resize the box height")}
        title={tr("끌어서 높이 바꾸기", "Drag to resize")}
        onPointerDown={gripDown("h")}
        {...gripEvents}
        style={{ height: GRIP_H, flex: "none", cursor: interactive ? "ns-resize" : undefined, touchAction: "none", display: "grid", placeItems: "center" }}
      >
        <span style={{ width: 36, height: 4, borderRadius: 2, background: liveH !== null && liveW === null ? C.accent : C.sub, opacity: interactive ? 1 : 0 }} />
      </div>
      {/* 오른쪽 가장자리 가운데: 폭 */}
      <div
        data-export-skip
        role="separator"
        aria-orientation="vertical"
        aria-label={tr("끌어서 상자 폭 바꾸기", "Drag to resize the box width")}
        title={tr("끌어서 폭 바꾸기", "Drag to resize")}
        onPointerDown={gripDown("w")}
        {...gripEvents}
        style={{ position: "absolute", right: 0, top: "50%", width: 12, height: 56, marginTop: -28, cursor: interactive ? "ew-resize" : undefined, touchAction: "none", display: interactive ? "grid" : "none", placeItems: "center" }}
      >
        <span style={{ width: 4, height: 36, borderRadius: 2, background: liveW !== null && liveH === null ? C.accent : C.sub }} />
      </div>
      {/* 오른쪽 아래 모서리: 폭과 높이 함께 */}
      <div
        data-export-skip
        role="separator"
        aria-label={tr("끌어서 상자 폭과 높이 바꾸기", "Drag to resize the box")}
        title={tr("끌어서 크기 바꾸기", "Drag to resize")}
        onPointerDown={gripDown("both")}
        {...gripEvents}
        style={{ position: "absolute", right: 0, bottom: 0, width: 18, height: 18, cursor: interactive ? "nwse-resize" : undefined, touchAction: "none", display: interactive ? "block" : "none" }}
      >
        <svg width={18} height={18} aria-hidden style={{ display: "block" }}>
          <path d="M16 6 L6 16 M16 11 L11 16" stroke={dragging && liveW !== null && liveH !== null ? C.accent : C.sub} strokeWidth={1.6} strokeLinecap="round" />
        </svg>
      </div>
    </div>
  );
}

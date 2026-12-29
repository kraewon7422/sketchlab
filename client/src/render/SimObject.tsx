import { lazy, memo, Suspense, useLayoutEffect, useRef, type ComponentType, type ReactElement } from "react";
import { tr } from "../i18n";
import type { ObjectItem } from "../ink/types";
import { SIM_PRESETS } from "../sim/apps";
import type { SimAppProps, SimData, SimIR } from "../sim/types";
import { sessionStore } from "../store/session";
import { isFresh } from "./Shape2DView";
import { theme } from "./theme";

/**
 * 시뮬레이션 상자 — 앱(물리 샌드박스·4차원 도형·튜링 기계·정리)을 처음 쓸 때 불러와(lazy) 띄운다.
 * 상자 폭 = transform.scale(손잡이로 키우면 앱 공간도 넓어진다), 높이 = 앱이 정한 값(data.h).
 * 제목 줄은 여기서 그려 모든 앱이 같은 모양을 갖는다.
 */

const APPS: Record<SimData["app"], ComponentType<SimAppProps>> = {
  physics: lazy(() => import("../sim/physics/PhysicsApp")),
  hyper4d: lazy(() => import("../sim/hyper4d/Hyper4DApp")),
  turing: lazy(() => import("../sim/cs/TuringApp")),
  theorem: lazy(() => import("../sim/theorem/TheoremApp")),
  material: lazy(() => import("../sim/material/MaterialApp")),
};

export default memo(function SimObject({ item, interactive }: { item: ObjectItem; interactive: boolean }): ReactElement | null {
  if (item.ir.kind !== "sim") return null;
  return <SimBox item={item} ir={item.ir} interactive={interactive} />;
});

function now(item: ObjectItem): SimIR | null {
  const it = sessionStore.getState().items.find((i) => i.id === item.id);
  return it && it.kind === "object" && it.ir.kind === "sim" ? it.ir : null;
}

function SimBox({ item, ir, interactive }: { item: ObjectItem; ir: SimIR; interactive: boolean }) {
  const W = item.transform.scale;
  const App = APPS[ir.data.app];
  const boxRef = useRef<HTMLDivElement>(null);
  const fresh = isFresh(item.id);

  // 실제 높이에 맞춰 객체 상자(선택·지우개·겹침 판정)를 고친다
  useLayoutEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const fit = () => {
      const h = el.offsetHeight;
      const b = item.bbox;
      if (h > 0 && Math.abs(b.maxY - b.minY - h) > 2) sessionStore.getState().fitObjectBox(item.id, { minX: item.transform.x, minY: item.transform.y, maxX: item.transform.x + W, maxY: item.transform.y + h });
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  });

  const props: SimAppProps = {
    item,
    data: ir.data,
    width: W,
    interactive,
    commit: (patch, label) => {
      const cur = now(item);
      if (cur) sessionStore.getState().commitObjectIR(item.id, cur, { ...cur, data: { ...cur.data, ...patch } }, label);
    },
    preview: (patch) => {
      const cur = now(item);
      if (cur) sessionStore.getState().previewObjectIR(item.id, { ...cur, data: { ...cur.data, ...patch } });
    },
    setHeight: (h) => {
      const cur = now(item);
      if (cur && Math.abs((cur.data.h ?? 0) - h) > 1) sessionStore.getState().previewObjectIR(item.id, { ...cur, data: { ...cur.data, h } });
    },
  };

  return (
    <div
      ref={boxRef}
      data-overlay-id={item.id}
      className={fresh ? "sl-fade-in" : undefined}
      style={{ position: "absolute", left: item.transform.x, top: item.transform.y, width: W, pointerEvents: "none", color: theme.color.ink }}
    >
      <Suspense fallback={<div style={{ height: ir.data.h ?? 320, display: "grid", placeItems: "center", fontSize: 13, color: theme.color.asymptote }}>{tr("불러오는 중…", "Loading…")}</div>}>
        <App {...props} />
      </Suspense>
    </div>
  );
}

/** 수식 시트·입력에서 처음 놓을 크기 */
export function simSize(data: SimData): { w: number; h: number } {
  const p = SIM_PRESETS.find((s) => s.app === data.app && s.preset === data.preset) ?? SIM_PRESETS.find((s) => s.app === data.app);
  return { w: p?.w ?? 560, h: data.h ?? p?.h ?? 480 };
}

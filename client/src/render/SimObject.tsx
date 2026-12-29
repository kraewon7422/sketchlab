import { lazy, memo, Suspense, useLayoutEffect, useRef, type ComponentType, type ReactElement } from "react";
import { tr } from "../i18n";
import type { ObjectItem } from "../ink/types";
import { SIM_PRESETS } from "../sim/apps";
import { NotesContext } from "../sim/notes";
import type { SimAppProps, SimData, SimIR } from "../sim/types";
import { sessionStore } from "../store/session";
import { isFresh } from "./Shape2DView";
import { theme } from "./theme";

/**
 * 시뮬레이션 상자 — 앱(물리 샌드박스·4차원 도형·튜링 기계·정리·재료·생명과학)을 처음 쓸 때 불러와(lazy) 띄운다.
 * 상자 폭 = transform.scale(손잡이로 키우면 앱 공간도 넓어진다), 높이 = 앱이 정한 값(data.h).
 * 제목 줄은 여기서 그려 모든 앱이 같은 모양을 갖는다.
 */

const APPS: Record<SimData["app"], ComponentType<SimAppProps>> = {
  physics: lazy(() => import("../sim/physics/PhysicsApp")),
  hyper4d: lazy(() => import("../sim/hyper4d/Hyper4DApp")),
  turing: lazy(() => import("../sim/cs/TuringApp")),
  theorem: lazy(() => import("../sim/theorem/TheoremApp")),
  material: lazy(() => import("../sim/material/MaterialApp")),
  astro: lazy(() => import("../sim/astro/AstroApp")),
  earth: lazy(() => import("../sim/earth/EarthApp")),
  bio: lazy(() => import("../sim/bio/BioApp")),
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
  const beforePreview = useRef<SimIR | null>(null);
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
    // 다음 프레임에 맞춘다 — 같은 프레임에 높이를 바꾸면 "ResizeObserver loop" 경고가 난다
    let raf = 0;
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(fit);
    });
    ro.observe(el);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  });

  const props: SimAppProps = {
    item,
    data: ir.data,
    width: W,
    interactive,
    commit: (patch, label) => {
      const cur = now(item);
      // 미리보기(슬라이더 끌기)가 있었다면 그 전 상태가 Undo의 "이전"이다
      const before = beforePreview.current ?? cur;
      beforePreview.current = null;
      if (cur && before) sessionStore.getState().commitObjectIR(item.id, before, { ...cur, data: { ...cur.data, ...patch } }, label);
    },
    preview: (patch) => {
      const cur = now(item);
      if (!cur) return;
      if (!beforePreview.current) beforePreview.current = cur;
      sessionStore.getState().previewObjectIR(item.id, { ...cur, data: { ...cur.data, ...patch } });
    },
    resize: (w, h, label) => {
      const cur = now(item);
      const it = sessionStore.getState().items.find((i) => i.id === item.id);
      if (!cur || !it || it.kind !== "object") return;
      const before = beforePreview.current ?? cur;
      beforePreview.current = null;
      sessionStore.getState().previewObjectIR(item.id, before);
      const oldH = cur.data.h ?? it.bbox.maxY - it.bbox.minY;
      const ir = h === null ? cur : { ...cur, data: { ...cur.data, h } };
      // 자리 상자는 대충 맞추고, 실제 높이는 아래 ResizeObserver가 다시 맞춘다
      sessionStore.getState().resizeObject(item.id, ir, w, { minX: it.transform.x, minY: it.transform.y, maxX: it.transform.x + w, maxY: it.bbox.maxY + (h === null ? 0 : h - oldH) }, label);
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
      <NotesContext.Provider value={!!ir.data.notes}>
        <Suspense fallback={<div style={{ height: ir.data.h ?? 320, display: "grid", placeItems: "center", fontSize: 13, color: theme.color.asymptote }}>{tr("불러오는 중…", "Loading…")}</div>}>
          <App {...props} />
        </Suspense>
      </NotesContext.Provider>
      {/* 기존 그림(로렌츠 끌개 등)과 같은 아래 가운데 제목 — ▸/▾로 설명 켜고 끄기 */}
      <button
        type="button"
        aria-expanded={!!ir.data.notes}
        aria-label={`${simTitle(ir.data)} — ${ir.data.notes ? tr("설명 접기", "Hide notes") : tr("설명 펴기", "Show notes")}`}
        onClick={() => props.commit({ notes: !ir.data.notes }, ir.data.notes ? tr("설명 접기", "Hide notes") : tr("설명 펴기", "Show notes"))}
        style={{ display: "block", margin: "4px auto 0", padding: "1px 8px", border: "none", borderRadius: 8, background: "transparent", color: theme.color.ink, fontSize: 15, fontWeight: 600, fontFamily: "inherit", cursor: interactive ? "pointer" : "default", pointerEvents: interactive ? "auto" : "none" }}
      >
        {simTitle(ir.data)}
        {interactive && (
          <span data-export-skip style={{ marginLeft: 5, fontSize: 11, color: theme.color.asymptote }}>
            {ir.data.notes ? "▾" : "▸"}
          </span>
        )}
      </button>
    </div>
  );
}

/** 상자 아래 제목 — 물리·재료는 앱 이름 (안에서 탭을 바꾸므로), 나머지는 고른 예시 이름 */
export function simTitle(data: SimData): string {
  if (data.app === "physics") return tr("물리 샌드박스", "Physics sandbox");
  if (data.app === "material") return tr("재료·결정", "Materials & crystals");
  // 3D 지구는 안에서 겹쳐 보기를 켜고 끄므로 앱 이름 (천문학은 고른 천체 이름이 preset을 따라간다)
  if (data.app === "earth") return tr("3D 지구", "3D Earth");
  // 안에서 고른 것(정리 탭·튜링 기계)이 있으면 제목도 따라간다
  let key = data.preset;
  try {
    const st = data.state ? (JSON.parse(data.state) as { tab?: unknown; key?: unknown }) : null;
    let inner = data.app === "theorem" ? st?.tab : data.app === "turing" || data.app === "bio" ? st?.key : undefined;
    if (inner === "bb3s") inner = "bb3"; // BB(3) 1의 개수 기계는 따로 예시 줄이 없다
    if (typeof inner === "string" && SIM_PRESETS.some((s) => s.app === data.app && s.preset === inner)) key = inner;
  } catch {
    /* 깨진 상태면 처음 예시 이름 */
  }
  const p = SIM_PRESETS.find((s) => s.app === data.app && s.preset === key) ?? SIM_PRESETS.find((s) => s.app === data.app);
  return p ? tr(p.ko, p.en) : "";
}

/** 수식 시트·입력에서 처음 놓을 크기 */
export function simSize(data: SimData): { w: number; h: number } {
  const p = SIM_PRESETS.find((s) => s.app === data.app && s.preset === data.preset) ?? SIM_PRESETS.find((s) => s.app === data.app);
  return { w: p?.w ?? 560, h: data.h ?? p?.h ?? 480 };
}

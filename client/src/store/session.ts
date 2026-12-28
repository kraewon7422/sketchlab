import type { SceneIR } from "@sketchlab/shared";
import { cloneItem, recolorItem, rotateItem, scaleItem, transformItem, translateItem, type Affine } from "../ink/editing";
import { cutStroke } from "../ink/erase";
import { applyPatches, enablePatches, produceWithPatches, type Patch } from "immer";
import { useStore } from "zustand";
import { createStore, type StoreApi } from "zustand/vanilla";
import { bboxOfPoints, distanceToPolyline, unionBBoxes } from "../ink/geometry";
import { shouldJoinGroup } from "../ink/grouping";
import { onTape } from "../ink/tape";
import type { BBox, CanvasItem, InkItem, ObjectItem, Stroke } from "../ink/types";
import { distanceToShape2D, type ObjectTransform } from "../render/shape2dGeometry";

/**
 * ⚠️ D6 — 이 호출이 없으면 produceWithPatches가 런타임에 던진다.
 * 모듈 최상단에 두는 이유: 스토어를 import 하는 순간 반드시 실행되므로
 * "부팅 코드에서 호출하는 걸 깜빡했다"가 원천적으로 불가능해진다.
 */
enablePatches();

/**
 * 세션 스토어 — 캔버스에 무엇이 있는지에 대한 단일 진실 (§5.3).
 *
 * 설계 메모
 * - 저장소(IndexedDB)를 여기서 직접 부르지 않는다. store/persistence.ts 가
 *   items 참조 변화를 구독해서 처리한다. 그래야 스토어가 순수하게 테스트된다.
 * - zustand/vanilla 로 만들고 React 훅은 얇게 감싼다. 스토어 로직 테스트에
 *   React 렌더러가 필요 없다.
 * - Undo 단위는 §5.3 그대로: 스트로크 추가 / 인식 적용 / 이동 / 삭제.
 *   pointermove 마다 커밋하지 않는다 — 진행 중인 획은 컴포넌트의 ref에만 있다.
 */

/** 되돌리기 대상이 되는 문서 상태. history 자신은 여기에 들어가지 않는다. */
interface Doc {
  items: CanvasItem[];
  selection: string[];
  activeGroupId: string | null;
}

interface HistoryEntry {
  /** 디버그 패널·테스트에서 무엇을 되돌리는지 알아보기 위한 이름 */
  label: string;
  forward: Patch[];
  inverse: Patch[];
  /** 같은 키로 이어 들어온 변경은 한 단계로 합친다 (지우개 한 번 문지르기 = Undo 1번) */
  mergeKey?: string;
}

/** 지우개가 지울 것만 고르기 (삼성노트: 형광펜만 지우기 · 테이프만 지우기) */
export interface EraseOnly {
  highlight: boolean;
  tape: boolean;
}

export interface SessionState extends Doc {
  history: { undo: HistoryEntry[]; redo: HistoryEntry[] };

  /**
   * 획을 추가하고, 그 획이 들어간 그룹 id를 돌려준다.
   * newGroup: 자동 그룹핑을 건너뛰고 새 그룹으로 — "그리고 멈추기" 스냅은 그 획 하나만 바꿔야 한다.
   */
  addStroke(stroke: Stroke, options?: { newGroup?: boolean }): string;
  /**
   * 잉크 그룹을 인식 결과 객체로 그 자리에서 교체한다 (§12.2 in-place). Undo 1단위 "인식 적용".
   * 대상이 없거나 잉크가 아니면 null.
   */
  /** bbox: 바뀐 객체가 차지할 자리 (없으면 원래 잉크 자리) */
  replaceWithObject(inkId: string, ir: SceneIR, transform: ObjectTransform, bbox?: BBox): string | null;
  /** 손그림 없이 만든 객체(수식 입력 등)를 추가한다. Undo 1단위 "객체 추가". */
  /** atBack: 맨 뒤(손글씨 아래)에 — 사진·PDF 배경. locked: 잠근 채로 (PDF 쪽 배경) */
  addObject(ir: SceneIR, transform: ObjectTransform, bbox: BBox, options?: { atBack?: boolean; locked?: boolean }): string;
  /**
   * 객체 IR을 이력 없이 바꾼다 — 슬라이더를 끄는 동안 매 프레임 호출된다.
   * 끝나면 commitObjectIR로 한 번에 기록한다 (Undo가 슬라이더 틱마다 쌓이지 않게).
   */
  previewObjectIR(id: string, ir: SceneIR): void;
  /**
   * 객체의 자리 상자만 실제 크기에 맞춘다 (이력 없이) — 코드 블록처럼 결과가 나오면서 키가 바뀌는 객체.
   * 선택·올가미·빈자리 찾기가 실제 크기를 쓰게. 커지면서 바로 아래의 것을 덮으면 그 아래를 함께 내린다.
   */
  fitObjectBox(id: string, bbox: BBox): void;
  /** 객체 여러 개를 한 번에 (검산 표시·연습 문제) — Undo 1단위 */
  addObjects(list: ReadonlyArray<{ ir: SceneIR; transform: ObjectTransform; bbox: BBox }>, label: string): string[];
  /** 항목 삭제 (선택 메뉴의 "삭제"). Undo 1단위 */
  removeItems(ids: readonly string[]): void;
  /**
   * 끌어서 옮기는 중 — 이력 없이 base(끌기 시작할 때의 항목들)에서 (dx, dy)만큼 옮긴 모습을 보여 준다.
   * 끝나면 commitTranslate로 한 번에 기록 (Undo 1단위 "이동").
   */
  previewTranslate(ids: readonly string[], dx: number, dy: number, base: readonly CanvasItem[]): void;
  commitTranslate(ids: readonly string[], dx: number, dy: number, base: readonly CanvasItem[]): void;
  /** 크기 바꾸는 중 — previewTranslate와 같은 방식 (끝나면 commitScale로 Undo 1단위 "크기") */
  previewScale(ids: readonly string[], k: number, ox: number, oy: number, base: readonly CanvasItem[]): void;
  commitScale(ids: readonly string[], k: number, ox: number, oy: number, base: readonly CanvasItem[]): void;
  /** 돌리기·늘이기 중 (손글씨·정리한 도형) — 끝나면 commitAffine으로 Undo 1단위 */
  previewAffine(ids: readonly string[], m: Affine, base: readonly CanvasItem[]): void;
  commitAffine(ids: readonly string[], m: Affine | null, base: readonly CanvasItem[], label: string): void;
  /** 돌리는 중 (무엇이든 — 손글씨는 점을, 객체는 각도를) — 끝나면 commitRotate로 Undo 1단위 */
  previewRotate(ids: readonly string[], rad: number, cx: number, cy: number, base: readonly CanvasItem[]): void;
  commitRotate(ids: readonly string[], rad: number, cx: number, cy: number, base: readonly CanvasItem[]): void;
  /** 잠그기·풀기 (Undo 1단위) */
  setLocked(ids: readonly string[], locked: boolean): void;
  /** 맨 앞으로·맨 뒤로 (같은 층 안에서의 순서, Undo 1단위) */
  reorder(ids: readonly string[], where: "front" | "back"): void;
  /** 다시 칠하기 (색·굵기). 같은 mergeKey면 슬라이더를 끄는 동안의 변경을 Undo 1단계로 */
  recolorItems(ids: readonly string[], color: string | undefined, width: number | undefined, mergeKey?: string): void;
  /** 복제 — 살짝 비켜 놓고 복제본을 선택한다. Undo 1단위 */
  duplicateItems(ids: readonly string[]): string[];
  /** 붙여넣기 — 받은 항목들을 새 id로 (dx, dy) 옮겨 넣고 고른다. Undo 1단위 */
  pasteItems(items: readonly CanvasItem[], dx: number, dy: number): string[];
  commitObjectIR(id: string, before: SceneIR, after: SceneIR, label: string): void;
  /** 객체의 내용과 자리 상자를 함께 바꾼다 (글 상자 편집). Undo 1단위 */
  replaceObject(id: string, ir: SceneIR, bbox: BBox, label: string): void;
  /** IR과 배율(transform.scale)·자리 상자를 함께 바꾼다 (Undo 1단계) */
  resizeObject(id: string, ir: SceneIR, scale: number, bbox: BBox, label: string): void;
  /**
   * 지정한 지점 근처를 지운다. 지운(바뀐) 획 수를 돌려준다.
   *   stroke: 닿은 획을 통째로 (획 지우기)
   *   area:   원 안 부분만 잘라 낸다 (영역 지우기)
   * gestureKey가 같으면 한 번 문지른 것으로 보고 Undo 1단계로 합친다.
   */
  eraseAt(x: number, y: number, radius: number, mode?: "stroke" | "area", gestureKey?: string, only?: EraseOnly): number;
  /** 스타일 변경 도구: 반경 안에 닿은 획의 색·굵기를 바꾼다 (같은 gestureKey = Undo 1단계). 바꾼 획 수 */
  restyleAt(x: number, y: number, radius: number, color: string, width: number, gestureKey?: string): number;
  /** 페이지 모두 지우기 (Undo 가능) */
  clearAll(): void;
  setSelection(ids: string[]): void;
  setActiveGroup(id: string | null): void;
  undo(): void;
  redo(): void;
  /** 부팅 시 IndexedDB에서 복원. 되돌리기 이력에 남기지 않는다 (§5.3 단방향). */
  hydrate(items: CanvasItem[]): void;
}

/** 이력이 무한정 쌓여 메모리를 먹지 않게 한다. */
const MAX_HISTORY = 100;

export const sessionStore: StoreApi<SessionState> = createStore<SessionState>((set, get) => {
  /**
   * 문서를 바꾸고 그 변경을 되돌리기 이력에 기록한다.
   * 아무것도 바뀌지 않았으면 이력을 더럽히지 않는다 — 사용자가 undo를 눌렀는데
   * 아무 일도 안 일어나는 것처럼 보이는 상황을 막는다.
   */
  const commit = (label: string, recipe: (draft: Doc) => void, mergeKey?: string): void => {
    const state = get();
    const doc: Doc = {
      items: state.items,
      selection: state.selection,
      activeGroupId: state.activeGroupId,
    };

    const [next, forward, inverse] = produceWithPatches(doc, recipe);
    if (forward.length === 0) return;

    const last = state.history.undo[state.history.undo.length - 1];
    const merged =
      mergeKey && last?.mergeKey === mergeKey
        ? [...state.history.undo.slice(0, -1), { label, forward: [...last.forward, ...forward], inverse: [...inverse, ...last.inverse], mergeKey }]
        : [...state.history.undo, { label, forward, inverse, ...(mergeKey ? { mergeKey } : {}) }];
    set({
      items: next.items,
      selection: next.selection,
      activeGroupId: next.activeGroupId,
      history: {
        undo: merged.slice(-MAX_HISTORY),
        // 새 작업을 하면 앞으로 가기는 무효가 된다 — 일반적인 편집기 동작.
        redo: [],
      },
    });
  };

  const travel = (direction: "undo" | "redo"): void => {
    const state = get();
    const source = direction === "undo" ? state.history.undo : state.history.redo;
    const entry = source[source.length - 1];
    if (!entry) return;

    const doc: Doc = {
      items: state.items,
      selection: state.selection,
      activeGroupId: state.activeGroupId,
    };
    const next = applyPatches(doc, direction === "undo" ? entry.inverse : entry.forward);

    const remaining = source.slice(0, -1);
    const other = direction === "undo" ? state.history.redo : state.history.undo;

    set({
      items: next.items,
      selection: next.selection,
      activeGroupId: next.activeGroupId,
      history:
        direction === "undo"
          ? { undo: remaining, redo: [...other, entry] }
          : { undo: [...other, entry], redo: remaining },
    });
  };

  return {
    items: [],
    selection: [],
    activeGroupId: null,
    history: { undo: [], redo: [] },

    addStroke(stroke, options = {}) {
      let groupId = "";
      commit("스트로크 추가", (draft) => {
        const active = options.newGroup ? undefined : findInkItem(draft.items, draft.activeGroupId);
        const lastStroke = active?.strokes[active.strokes.length - 1];

        // 펜 획과 형광펜 획은 한 묶음이 되지 않는다 (✨ 정리 결과가 서로 달라서)
        const sameTool = (lastStroke?.tool ?? "pen") === (stroke.tool ?? "pen");
        if (active && lastStroke && sameTool && shouldJoinGroup(lastStroke, stroke)) {
          active.strokes.push(stroke);
          active.bbox = unionBBoxes(active.strokes.map((s) => s.bbox));
          groupId = active.id;
          return;
        }

        const item: InkItem = {
          id: newId("ink"),
          kind: "ink",
          strokes: [stroke],
          bbox: stroke.bbox,
        };
        draft.items.push(item);
        draft.activeGroupId = item.id;
        groupId = item.id;
      });
      return groupId;
    },

    replaceWithObject(inkId, ir, transform, bbox) {
      const target = get().items.find((i) => i.id === inkId);
      if (!target || target.kind !== "ink") return null;

      const object: ObjectItem = {
        id: newId("obj"),
        kind: "object",
        ir,
        bbox: bbox ?? target.bbox,
        sourceStrokes: target.strokes,
        transform,
      };
      commit("인식 적용", (draft) => {
        const index = draft.items.findIndex((i) => i.id === inkId);
        if (index === -1) return;
        // 같은 자리(같은 순서)에 넣는다 — 위에 겹친 다른 그림과의 앞뒤 관계가 바뀌지 않게.
        draft.items[index] = object;
        if (draft.activeGroupId === inkId) draft.activeGroupId = null;
        draft.selection = draft.selection.filter((id) => id !== inkId);
      });
      return object.id;
    },

    addObject(ir, transform, bbox, options = {}) {
      const object: ObjectItem = { id: newId("obj"), kind: "object", ir, bbox, sourceStrokes: [], transform, ...(options.locked ? { locked: true } : {}) };
      commit("객체 추가", (draft) => {
        if (options.atBack) draft.items.unshift(object);
        else draft.items.push(object);
        draft.activeGroupId = null;
      });
      return object.id;
    },

    addObjects(list, label) {
      const objects: ObjectItem[] = list.map((o) => ({ id: newId("obj"), kind: "object", ir: o.ir, bbox: o.bbox, sourceStrokes: [], transform: o.transform }));
      if (objects.length === 0) return [];
      commit(label, (draft) => {
        draft.items.push(...objects);
        draft.activeGroupId = null;
      });
      return objects.map((o) => o.id);
    },

    removeItems(ids) {
      commit("삭제", (draft) => {
        draft.items = draft.items.filter((i) => !ids.includes(i.id));
        draft.selection = draft.selection.filter((id) => !ids.includes(id));
        if (draft.activeGroupId && ids.includes(draft.activeGroupId)) draft.activeGroupId = null;
      });
    },

    resizeObject(id, ir, scale, bbox, label) {
      commit(label, (draft) => {
        const target = draft.items.find((i) => i.id === id);
        if (target && target.kind === "object") {
          target.ir = ir;
          target.transform = { ...target.transform, scale };
          target.bbox = bbox;
        }
      });
    },

    replaceObject(id, ir, bbox, label) {
      commit(label, (draft) => {
        const target = draft.items.find((i) => i.id === id);
        if (target && target.kind === "object") {
          target.ir = ir;
          target.bbox = bbox;
        }
      });
    },

    previewTranslate(ids, dx, dy, base) {
      set({ items: base.map((i) => (ids.includes(i.id) ? translateItem(i, dx, dy) : i)) });
    },

    commitTranslate(ids, dx, dy, base) {
      set({ items: [...base] });
      if (dx === 0 && dy === 0) return;
      commit("이동", (draft) => {
        draft.items = draft.items.map((i) => (ids.includes(i.id) ? translateItem(i, dx, dy) : i));
      });
    },

    previewScale(ids, k, ox, oy, base) {
      set({ items: base.map((i) => (ids.includes(i.id) ? scaleItem(i, k, ox, oy) : i)) });
    },

    commitScale(ids, k, ox, oy, base) {
      set({ items: [...base] });
      if (k === 1) return;
      commit("크기", (draft) => {
        draft.items = draft.items.map((i) => (ids.includes(i.id) ? scaleItem(i, k, ox, oy) : i));
      });
    },

    previewAffine(ids, m, base) {
      set({ items: base.map((i) => (ids.includes(i.id) ? transformItem(i, m) : i)) });
    },

    commitAffine(ids, m, base, label) {
      set({ items: [...base] });
      if (!m) return;
      commit(label, (draft) => {
        draft.items = draft.items.map((i) => (ids.includes(i.id) ? transformItem(i, m) : i));
      });
    },

    previewRotate(ids, rad, cx, cy, base) {
      set({ items: base.map((i) => (ids.includes(i.id) ? rotateItem(i, rad, cx, cy) : i)) });
    },

    commitRotate(ids, rad, cx, cy, base) {
      set({ items: [...base] });
      if (rad === 0) return;
      commit("돌리기", (draft) => {
        draft.items = draft.items.map((i) => (ids.includes(i.id) ? rotateItem(i, rad, cx, cy) : i));
      });
    },

    setLocked(ids, locked) {
      commit(locked ? "잠금" : "잠금 해제", (draft) => {
        for (const i of draft.items) if (ids.includes(i.id)) i.locked = locked || undefined;
      });
    },

    reorder(ids, where) {
      commit(where === "front" ? "맨 앞으로" : "맨 뒤로", (draft) => {
        const moving = draft.items.filter((i) => ids.includes(i.id));
        const rest = draft.items.filter((i) => !ids.includes(i.id));
        draft.items = where === "front" ? [...rest, ...moving] : [...moving, ...rest];
      });
    },

    recolorItems(ids, color, width, mergeKey) {
      commit(
        "다시 칠하기",
        (draft) => {
          draft.items = draft.items.map((i) => (ids.includes(i.id) ? recolorItem(i, color, width) : i));
        },
        mergeKey,
      );
    },

    duplicateItems(ids) {
      const originals = get().items.filter((i) => ids.includes(i.id));
      const clones = originals.map((i) => cloneItem(i, newId, 24, 24));
      commit("복제", (draft) => {
        draft.items.push(...clones);
        draft.selection = clones.map((c) => c.id);
        draft.activeGroupId = null;
      });
      return clones.map((c) => c.id);
    },

    pasteItems(items, dx, dy) {
      const clones = items.map((i) => cloneItem(i, newId, dx, dy));
      commit("붙여넣기", (draft) => {
        draft.items.push(...clones);
        draft.selection = clones.map((c) => c.id);
        draft.activeGroupId = null;
      });
      return clones.map((c) => c.id);
    },

    previewObjectIR(id, ir) {
      set({
        items: get().items.map((item) => (item.id === id && item.kind === "object" ? { ...item, ir } : item)),
      });
    },

    fitObjectBox(id, bbox) {
      const items = get().items;
      const old = items.find((i) => i.id === id)?.bbox;
      if (!old) return;
      // 커지면서 바로 아래 것(같은 세로줄)을 덮게 되면, 그 아래 것들을 함께 내려 준다 (공책처럼)
      const GAP = 16;
      const below = (i: CanvasItem) => i.id !== id && i.bbox.minY >= old.maxY - 1 && i.bbox.maxX > bbox.minX && i.bbox.minX < bbox.maxX;
      const hit = items.filter((i) => below(i) && i.bbox.minY < bbox.maxY + GAP);
      const shift = hit.length ? bbox.maxY + GAP - Math.min(...hit.map((i) => i.bbox.minY)) : 0;
      set({
        items: items.map((item) => (item.id === id && item.kind === "object" ? { ...item, bbox } : shift > 0 && below(item) ? translateItem(item, 0, shift) : item)),
      });
    },

    commitObjectIR(id, before, after, label) {
      // 미리보기로 바뀐 상태를 "이전"으로 되돌린 뒤 정식으로 기록 — 패치가 before → after 한 단계가 된다.
      get().previewObjectIR(id, before);
      commit(label, (draft) => {
        const target = draft.items.find((i) => i.id === id);
        if (target && target.kind === "object") target.ir = after;
      });
    },

    eraseAt(x, y, radius, mode = "stroke", gestureKey, only) {
      let removed = 0;
      // 형광펜만 / 테이프만 지우기 (삼성노트 지우개 옵션) — 둘 다 켜면 둘 다
      const filtered = !!only && (only.highlight || only.tape);
      const strokeOk = (s: Stroke) => !filtered || (!!only?.highlight && s.tool === "highlighter");

      commit("지우개", (draft) => {
        const survivors: CanvasItem[] = [];

        for (const item of draft.items) {
          if (item.locked) {
            survivors.push(item); // 잠근 것은 지우개가 건드리지 않는다
            continue;
          }
          if (item.kind === "object") {
            // 인식된 객체는 선에 닿으면 통째로 지운다 (획 단위 지우개와 같은 감각). Undo로 복구.
            if (!filtered && item.ir.kind === "shape2d" && distanceToShape2D(item.ir.data, item.transform, x, y) <= radius) {
              removed += 1;
              continue;
            }
            // 마스킹 테이프도 지우개가 닿으면 통째로 뗀다 (두 지우개 방식 모두)
            if ((!filtered || !!only?.tape) && item.ir.kind === "tape" && onTape(item.ir.data, item.transform, x, y, radius)) {
              removed += 1;
              continue;
            }
            // 그래프·화학 구조식·입체·수식은 지우개로 지우지 않는다 — 옆 필기를 지우다 통째로 날아가지 않게.
            // 눌러서 선택 메뉴의 [삭제]로만 지운다.
            survivors.push(item);
            continue;
          }

          let kept: Stroke[];
          if (mode === "area") {
            // 원 안 부분만 잘라 내고, 남은 조각은 새 획으로 (색·굵기·종류는 그대로)
            kept = [];
            for (const s of item.strokes) {
              if (!strokeOk(s)) {
                kept.push(s);
                continue;
              }
              const reach = radius + strokeHalfWidth(s);
              if (!nearBox(s.bbox, x, y, reach)) {
                kept.push(s);
                continue;
              }
              const pieces = cutStroke(s.points, x, y, reach);
              if (pieces === null) {
                kept.push(s);
                continue;
              }
              removed += 1;
              const first = s.points[0];
              const last = s.points[s.points.length - 1];
              for (const pts of pieces) {
                // 잘린 끝은 가늘어지지 않게 (만년필 튕김·끝이 가는 선이 자른 자리마다 생기지 않도록)
                const cutStart = pts[0] !== first || !!s.cutStart;
                const cutEnd = pts[pts.length - 1] !== last || !!s.cutEnd;
                const { cutStart: _a, cutEnd: _b, ...rest } = s;
                void _a;
                void _b;
                kept.push({ ...rest, id: newId("s"), points: pts, bbox: bboxOfPoints(pts), ...(cutStart ? { cutStart: true } : {}), ...(cutEnd ? { cutEnd: true } : {}) });
              }
            }
          } else {
            // 지우개 원이 획의 "칠해진 가장자리"에 닿으면 (굵은 형광펜은 가운데 선까지 가지 않아도)
            kept = item.strokes.filter((s) => {
              if (!strokeOk(s)) return true;
              const reach = radius + strokeHalfWidth(s);
              return !nearBox(s.bbox, x, y, reach) || distanceToPolyline(x, y, s.points) > reach;
            });
            removed += item.strokes.length - kept.length;
          }

          // 획이 하나도 안 남은 그룹은 통째로 사라진다.
          if (kept.length === 0) continue;

          if (kept.length !== item.strokes.length || kept.some((s, i) => s !== item.strokes[i])) {
            item.strokes = kept;
            item.bbox = unionBBoxes(kept.map((s) => s.bbox));
          }
          survivors.push(item);
        }

        if (removed === 0) return;

        draft.items = survivors;
        // 지운 뒤 활성 그룹이 사라졌으면 다음 획은 새 그룹으로 시작해야 한다.
        if (!survivors.some((i) => i.id === draft.activeGroupId)) {
          draft.activeGroupId = null;
        }
      }, gestureKey);

      return removed;
    },

    restyleAt(x, y, radius, color, width, gestureKey) {
      let changed = 0;
      commit("스타일 변경", (draft) => {
        for (const item of draft.items) {
          if (item.kind !== "ink" || item.locked) continue;
          let touched = false;
          for (const s of item.strokes) {
            if (s.color === color && s.width === width) continue;
            // 굵은 획은 가장자리만 스쳐도 닿은 것으로
            if (distanceToPolyline(x, y, s.points) > radius + (s.width ?? 2.6) / 2) continue;
            s.color = color;
            s.width = width;
            changed += 1;
            touched = true;
          }
          if (touched) item.bbox = unionBBoxes(item.strokes.map((s) => s.bbox));
        }
      }, gestureKey);
      return changed;
    },

    clearAll() {
      commit("모두 지우기", (draft) => {
        draft.items = [];
        draft.selection = [];
        draft.activeGroupId = null;
      });
    },

    setSelection(ids) {
      // 선택은 되돌리기 대상이 아니다. 이력을 더럽히지 않도록 직접 set 한다.
      set({ selection: ids });
    },

    setActiveGroup(id) {
      set({ activeGroupId: id });
    },

    undo: () => travel("undo"),
    redo: () => travel("redo"),

    hydrate(items) {
      set({
        items,
        selection: [],
        activeGroupId: null,
        history: { undo: [], redo: [] },
      });
    },
  };
});

function findInkItem(items: CanvasItem[], id: string | null): InkItem | undefined {
  if (!id) return undefined;
  const found = items.find((i) => i.id === id);
  return found && found.kind === "ink" ? found : undefined;
}

let idCounter = 0;

/**
 * 로컬 전용 식별자.
 *
 * crypto.randomUUID()를 쓰지 않는 이유: 그 API도 secure context 전용이라
 * 혹시 http로 열린 환경에서 스토어가 통째로 죽는다. 여기서 필요한 건
 * 세션 안에서만 유일하면 되는 값이라 카운터로 충분하다.
 */
export function newId(prefix: string): string {
  idCounter += 1;
  return `${prefix}-${idCounter}-${Math.floor(Math.random() * 1e6).toString(36)}`;
}

/** 테스트 전용 — 스토어를 초기 상태로 되돌린다. */
export function __resetSession(): void {
  sessionStore.setState({
    items: [],
    selection: [],
    activeGroupId: null,
    history: { undo: [], redo: [] },
  });
}

/** 지우개가 닿았다고 볼 획의 반폭 (월드 px) — 굵은 형광펜·필압 펜도 칠해진 가장자리부터 */
export function strokeHalfWidth(s: Stroke): number {
  const w = s.width ?? (s.tool === "highlighter" ? 19 : 2.6);
  // 필압 펜은 세게 누르면 기본 굵기보다 굵어진다 (만년필 최대 ≈ 1.8배) — 약간 넉넉히
  const k = s.tool === "highlighter" ? 1 : s.brush === "fountain" || s.brush === "brush" ? 1.4 : s.brush === "calligraphy" ? 1.8 : 1.15;
  return (w * k) / 2;
}

/** 상자 근처인가 (먼 획은 자세히 재지 않는다) */
function nearBox(b: Stroke["bbox"], x: number, y: number, r: number): boolean {
  return x >= b.minX - r && x <= b.maxX + r && y >= b.minY - r && y <= b.maxY + r;
}

/** 스트로크를 만든다. 컴포넌트와 테스트가 같은 경로를 쓰도록 여기 둔다. */
export function createStroke(
  points: Stroke["points"],
  endedAt: number,
  style?: { tool: Stroke["tool"]; color: string; width: number; brush?: Stroke["brush"]; line?: Stroke["line"]; opacity?: Stroke["opacity"]; stamp?: string | undefined; pressure?: boolean | undefined },
): Stroke {
  return {
    id: newId("stroke"),
    points,
    bbox: bboxOfPoints(points),
    endedAt,
    tool: style?.tool ?? "pen",
    ...(style ? { color: style.color, width: style.width } : {}),
    // 기본값(볼펜·실선·둥근 형광펜)은 저장하지 않는다 — 예전 획과 같은 모양
    ...(style?.brush && style.brush !== "ballpoint" && style.brush !== "round" ? { brush: style.brush } : {}),
    ...(style?.line && style.line !== "solid" ? { line: style.line } : {}),
    ...(style?.opacity !== undefined ? { opacity: style.opacity } : {}),
    ...(style?.brush === "custom" && style.stamp ? { stamp: style.stamp } : {}),
    ...(style?.pressure !== undefined && style.tool === "pen" ? { pressure: style.pressure } : {}),
  };
}

export function useSession<T>(selector: (state: SessionState) => T): T {
  return useStore(sessionStore, selector);
}

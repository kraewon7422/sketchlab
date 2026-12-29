import type { SceneDataOf } from "@sketchlab/shared";
import { buildFromInput } from "./build";
import { tr } from "../i18n";

/**
 * 그래프 식 편집 — 이미 만든 그래프(y = x², r = 2cos θ, x² + y² = 4, 부등식 …)의 식을 고치고, 지우고, 더한다.
 * 줄마다 수식 시트와 같은 해석기(buildFromInput)로 읽어서 함수 하나짜리 그래프가 되는지 본다.
 * 보는 범위·색·문자(계수) 값은 그대로 두고, 바뀐 식에 맞지 않는 것(정적분 음영·캡션)만 정리한다.
 */
type PlotData = SceneDataOf<"plot2d">;
type Fn = PlotData["functions"][number];

/** 이 그래프는 식으로 고칠 수 있나 (특수 곡선·투퍼·막대 그래프·확률분포는 식이 아니다) */
export function canEditEquations(d: PlotData): boolean {
  return !d.tupper && !(d.special ?? []).length && !(d.bars ?? []).length && !(d.series ?? []).length && !d.dist;
}

/** 편집 칸에 보일 식 (저장된 LaTeX 그대로 — 수식 시트에 그대로 넣을 수 있는 모양) */
export function equationLines(d: PlotData): string[] {
  return d.functions.map((f) => f.latex);
}

export type EditResult = { ok: true; data: PlotData } | { ok: false; line: number; message: string };

/**
 * 줄들로 그래프 다시 짓기. 빈 줄은 무시, 줄이 하나도 없으면 실패 (그래프를 지우려면 객체를 지운다).
 * refit이면 첫 식에 맞춘 새 범위, 아니면 지금 범위 그대로.
 */
export function applyEquations(d: PlotData, lines: readonly string[], refit = false): EditResult {
  const fns: Fn[] = [];
  const params: NonNullable<PlotData["params"]> = [];
  const keep = new Map((d.params ?? []).map((p) => [p.name, p]));
  let firstView: PlotData["view"] | null = null;
  const rows = lines.map((l, i) => [l.trim(), i] as const).filter(([l]) => l.length > 0);
  if (rows.length === 0) return { ok: false, line: 0, message: tr("식이 하나는 있어야 해요", "Add at least one equation") };
  for (const [line, i] of rows) {
    const r = buildFromInput(line);
    if (!r.ok) return { ok: false, line: i, message: r.message };
    if (r.ir.kind !== "plot2d" || r.ir.data.functions.length !== 1 || !canEditEquations(r.ir.data)) {
      return { ok: false, line: i, message: tr("그래프로 그릴 수 있는 식이 아니에요 (y = …, r = …, x² + y² = …, 부등식)", "This can't be graphed (try y = …, r = …, x² + y² = …, or an inequality)") };
    }
    const f = r.ir.data.functions[0] as Fn;
    // 같은 자리의 예전 색을 이어받는다
    const color = d.functions[fns.length]?.color;
    fns.push({ ...f, ...(color ? { color } : {}) });
    for (const p of r.ir.data.params ?? []) if (!params.some((q) => q.name === p.name)) params.push(keep.get(p.name) ?? p);
    firstView ??= r.ir.data.view;
  }
  if (params.length > 4) return { ok: false, line: rows[rows.length - 1]?.[1] ?? 0, message: tr("문자(계수)는 모두 합쳐 4개까지예요", "Up to 4 parameters in total") };
  const { params: _p, shade, caption, ...rest } = d;
  void _p;
  // 식이 하나도 안 바뀌었으면 캡션(∫ 식 등)도 그대로
  const same = fns.length === d.functions.length && fns.every((f, i) => f.latex === d.functions[i]?.latex);
  // 정적분 음영은 가리키는 식이 그대로 남아 있을 때만
  const keptShade = (shade ?? []).filter((s) => fns[s.fn]?.kind === "explicit" && fns[s.fn]?.latex === d.functions[s.fn]?.latex);
  const view = refit && firstView ? { ...firstView, xLabel: d.view.xLabel, yLabel: d.view.yLabel } : d.view;
  const data: PlotData = {
    ...rest,
    functions: fns,
    view: Object.fromEntries(Object.entries(view).filter(([, v]) => v !== undefined)) as PlotData["view"],
    ...(params.length ? { params } : {}),
    ...(keptShade.length ? { shade: keptShade } : {}),
    ...(same && caption ? { caption } : {}),
  };
  return { ok: true, data };
}

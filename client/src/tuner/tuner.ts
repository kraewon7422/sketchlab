/**
 * 펜 가중치 조정 페이지 (개발 서버 전용, /pen-tuner.html).
 * 앱과 같은 펜 엔진(brushes · stampBrush)으로 미리보기를 그리고, 숫자를 바꾸면 개발 서버를 거쳐
 * 태블릿 앱에 바로 보낸다. [저장]은 src/ink/penTuning.json에 쓴다 (vite.config.ts penTuner).
 */
import { sizeScale, strokeAttrs, strokeD, type Brush, type StrokeLook } from "../ink/brushes";
import { BUILTIN } from "../ink/brushLibrary";
import { savedTuning, setTuning, tuning, type PenTuning } from "../ink/penTuning";
import { renderStampStroke } from "../ink/stampBrush";
import type { Point } from "../ink/types";

interface Param {
  key: string;
  label: string;
  hint: string;
  min: number;
  max: number;
  step: number;
}
type Section = keyof PenTuning;

const P = (key: string, label: string, hint: string, min: number, max: number, step: number): Param => ({ key, label, hint, min, max, step });

const TABS: Array<{ sec: Section; name: string; brush: Brush; tool: "pen" | "highlighter"; params: Param[] }> = [
  {
    sec: "ballpoint",
    name: "펜",
    brush: "ballpoint",
    tool: "pen",
    params: [
      P("sizeScale", "크기 배율", "같은 굵기 단계에서 실제로 그려지는 굵기 (1 = 그대로)", 0.4, 2, 0.01),
      P("pressureLo", "살살 쓸 때 굵기", "필압 받기를 켰을 때, 가장 살살 쓴 곳의 굵기 배율", 0.1, 1.2, 0.01),
      P("pressureHi", "꾹 누를 때 굵기", "필압 받기를 켰을 때, 가장 세게 누른 곳의 굵기 배율", 0.8, 2.5, 0.01),
      P("pressureGamma", "필압 곡선", "1보다 작으면 살살 써도 금방 굵어지고(볼펜 느낌), 크면 세게 눌러야 굵어진다", 0.3, 3, 0.01),
    ],
  },
  {
    sec: "fountain",
    name: "만년필",
    brush: "fountain",
    tool: "pen",
    params: [
      P("sizeScale", "크기 배율", "같은 굵기 단계에서 실제로 그려지는 굵기", 0.4, 2, 0.01),
      P("pressureLo", "살살 쓸 때 굵기", "가장 살살 쓴 곳의 굵기 배율", 0.05, 1, 0.01),
      P("pressureHi", "꾹 누를 때 굵기", "가장 세게 누른 곳의 굵기 배율", 0.8, 3, 0.01),
      P("pressureGamma", "필압 곡선", "크면 세게 눌러야 굵어진다", 0.3, 3, 0.01),
      P("speedThin", "빨리 쓰면 가늘게", "속도(px/ms)당 얼마나 가늘어지나 — 0이면 속도와 무관", 0, 1.2, 0.01),
      P("speedMin", "가장 가늘어지는 한계", "아무리 빨리 써도 이 배율 아래로는 안 가늘어짐", 0.2, 1, 0.01),
      P("lagPx", "굵기 부드러움 (px)", "굵기가 바뀔 때 따라가는 거리 — 크면 굵기가 천천히·매끈하게 바뀐다", 2, 80, 1),
      P("flickLen", "끝 튕김 길이 (px)", "획 끝에서 가늘어지는 구간의 최대 길이", 0, 120, 1),
      P("flickShare", "끝 튕김 비율", "짧은 획에서는 길이의 이 비율만큼만 가늘어짐", 0, 0.5, 0.01),
      P("flickMin", "끝 튕김 가장 가늘 때", "획 맨 끝의 굵기 배율", 0.05, 1, 0.01),
    ],
  },
  {
    sec: "calligraphy",
    name: "캘리그래피",
    brush: "calligraphy",
    tool: "pen",
    params: [
      P("sizeScale", "크기 배율", "", 0.4, 2, 0.01),
      P("nibAngleDeg", "펜촉 각도 (도)", "-45 = 오른쪽 위로 놓인 펜촉 (오른쪽 위로 그으면 가늘다)", -90, 90, 1),
      P("nibLength", "펜촉 길이", "굵기 대비 펜촉 길이 — 가장 굵은 획의 굵기", 0.6, 4, 0.01),
      P("nibThin", "가장 가늘 때", "펜촉 방향으로 그었을 때의 굵기 (굵기 대비)", 0.02, 1, 0.01),
      P("pressureLo", "필압: 살살", "필압 받기를 켰을 때 살살 쓴 곳의 펜촉 배율", 0.3, 1.2, 0.01),
      P("pressureHi", "필압: 꾹", "필압 받기를 켰을 때 꾹 누른 곳의 펜촉 배율", 0.8, 2, 0.01),
    ],
  },
  {
    sec: "pencil",
    name: "연필",
    brush: "pencil",
    tool: "pen",
    params: [
      P("sizeScale", "크기 배율", "", 0.4, 2, 0.01),
      P("flow", "흑연 진하기", "도장 하나의 진하기 — 크면 진하고 매끈", 0.05, 1, 0.01),
      P("opacityPressure", "필압 → 진하기", "1이면 살살 쓸 때 아주 옅고, 0이면 필압과 무관", 0, 1, 0.01),
      P("opacityGamma", "진하기 곡선", "크면 세게 눌러야 진해진다", 0.3, 3, 0.01),
      P("sizePressure", "필압 → 굵기", "연필은 굵기보다 진하기가 바뀐다 — 작게", 0, 1, 0.01),
      P("grainDepth", "종이 결", "1이면 종이 결이 또렷이 비친다", 0, 1, 0.01),
      P("grainScale", "결 크기 (px)", "결 무늬 한 칸의 크기", 8, 120, 1),
      P("hardness", "심 단단함", "도장 가장자리 — 크면 또렷, 작으면 부드럽게 번짐", 0.05, 0.98, 0.01),
      P("spacing", "도장 간격", "작으면 촘촘하고 매끈 (느려짐)", 0.03, 0.5, 0.01),
      P("jitter", "크기 떨림", "도장마다 크기가 조금씩 달라지는 정도", 0, 0.6, 0.01),
    ],
  },
  {
    sec: "brush",
    name: "수채화",
    brush: "brush",
    tool: "pen",
    params: [
      P("sizeScale", "크기 배율", "", 0.4, 2, 0.01),
      P("pressureLo", "살살 쓸 때 굵기", "", 0.02, 1, 0.01),
      P("pressureHi", "꾹 누를 때 굵기", "", 0.8, 3.5, 0.01),
      P("pressureGamma", "필압 곡선", "", 0.3, 3, 0.01),
      P("coreAlpha", "가운데 물감 진하기", "", 0.05, 1, 0.01),
      P("bleedLayers", "번짐 겹 수", "가장자리를 흔든 옅은 막의 수 — 많으면 부드럽게 번진다 (느려짐)", 0, 12, 1),
      P("bleedAmount", "번짐 폭", "막이 획 밖으로 퍼지는 정도 (반지름 대비)", 0, 1, 0.01),
      P("bleedAlpha", "번짐 진하기", "막 한 겹의 진하기", 0, 0.4, 0.005),
      P("bleedSoft", "번짐 흐림", "막 가장자리를 흐리는 정도 (굵기 대비)", 0, 0.6, 0.01),
      P("edgeDarken", "젖은 테두리", "마르며 테두리가 진해지는 정도", 0, 5, 0.05),
      P("edgeBlur", "테두리 두께", "진해지는 테두리 띠의 두께 (굵기 대비)", 0.02, 0.6, 0.01),
      P("poolAmount", "물감 고임", "펜을 멈춘 곳에 물감이 고여 진해지는 정도", 0, 1.5, 0.01),
      P("poolMs", "고임 시간 (ms)", "이만큼 멈추면 가장 진하게 고인다", 50, 1500, 10),
      P("grainDepth", "종이 결", "", 0, 1, 0.01),
      P("grainScale", "결 크기 (px)", "", 20, 300, 1),
    ],
  },
  {
    sec: "highlighter",
    name: "형광펜",
    brush: "chisel",
    tool: "highlighter",
    params: [
      P("sizeScale", "크기 배율", "", 0.4, 2, 0.01),
      P("chiselAngleDeg", "사각 촉 각도 (도)", "90 = 가로획 굵게, 세로획 가늘게", -90, 90, 1),
      P("chiselMin", "사각 촉 가장 가늘 때", "촉 방향으로 그었을 때의 굵기 배율", 0.05, 1, 0.01),
    ],
  },
  {
    sec: "input",
    name: "입력 (모든 펜)",
    brush: "ballpoint",
    tool: "pen",
    params: [
      P("pressureEma", "필압 따라가기", "1 = 센서 값 그대로, 작으면 필압 떨림이 걸러진다 (너무 작으면 굵기 변화가 늦다)", 0.05, 1, 0.01),
      P("startAvgPoints", "시작 평균 점 수", "닿는 순간 튀는 필압을 처음 몇 점 평균으로 — 시작 덩어리·바늘 끝 방지", 0, 20, 1),
      P("endGuardMs", "끝 받치기 시간 (ms)", "떼기 직전 이 시간 동안 필압이 뚝 떨어지는 것을 받친다", 0, 150, 1),
      P("endKeep", "끝 받치기 정도", "끝 필압이 직전 필압의 이 배율 아래로 안 내려간다 (0 = 받치지 않음)", 0, 1, 0.01),
      P("stabilizeMaxPx", "흔들림 보정 최대 (화면 px)", "펜 패널 '흔들림 보정' 100 %일 때의 줄 길이", 0, 30, 0.5),
      P("fullSpeed", "보정이 꺼지는 속도 (px/ms)", "이보다 빨리 쓰면 흔들림 보정 없이 바로 따라온다", 0.2, 6, 0.1),
      P("catchUp", "빠를 때 따라붙기", "빨리 쓸 때 선이 펜촉을 따라붙는 비율 (1 = 바로)", 0.3, 1, 0.01),
    ],
  },
  {
    sec: "simplify",
    name: "저장 (점 줄이기)",
    brush: "fountain",
    tool: "pen",
    params: [
      P("epsilonPx", "모양 허용 오차 (화면 px)", "다 그은 획의 점을 줄일 때 모양이 어긋나도 되는 거리 — 작으면 정확하지만 파일이 커진다", 0.1, 2, 0.05),
      P("pressureTol", "필압 허용 오차", "필압이 이만큼 넘게 바뀐 점은 남긴다 — 떼는 순간 굵기가 바뀌지 않게", 0.005, 0.2, 0.005),
      P("timeTolMs", "시간 허용 오차 (ms)", "속도가 바뀐 점을 남긴다 (만년필)", 0, 60, 1),
    ],
  },
];

// ─────────────────────────────────────────────── 상태

const $ = (id: string) => document.getElementById(id) as HTMLElement;
let tab = TABS[0] as (typeof TABS)[number];
let saved = savedTuning();
let lastStroke: { brush: string; tool: string; width: number; pointerType: string; points: Array<[number, number, number, number]> } | null = null;
const hot = import.meta.hot;

function values(): PenTuning {
  return tuning();
}
function get(sec: Section, key: string): number {
  return (values()[sec] as Record<string, number>)[key] as number;
}
function setValue(sec: Section, key: string, v: number): void {
  const next = JSON.parse(JSON.stringify(values())) as Record<string, Record<string, number>>;
  (next[sec] as Record<string, number>)[key] = v;
  setTuning(next);
  hot?.send("pen-tuning:set", next);
  refresh();
}

function toast(msg: string): void {
  const t = $("toast");
  t.textContent = msg;
  t.classList.add("on");
  setTimeout(() => t.classList.remove("on"), 1600);
}

// ─────────────────────────────────────────────── 화면

function renderTabs(): void {
  const box = $("tabs");
  box.replaceChildren(
    ...TABS.map((t) => {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = t.name;
      b.setAttribute("aria-pressed", String(t === tab));
      b.onclick = () => {
        tab = t;
        renderTabs();
        renderParams();
        refresh();
      };
      return b;
    }),
  );
}

function renderParams(): void {
  const box = $("params");
  box.replaceChildren(
    ...tab.params.map((p) => {
      const row = document.createElement("div");
      row.className = "row";
      row.dataset["key"] = p.key;
      const label = document.createElement("label");
      label.textContent = p.label;
      const num = document.createElement("input");
      num.type = "number";
      num.min = String(p.min);
      num.max = String(p.max);
      num.step = String(p.step);
      const reset = document.createElement("button");
      reset.type = "button";
      reset.className = "reset";
      reset.textContent = "↺";
      reset.title = "저장된 값으로";
      const range = document.createElement("input");
      range.type = "range";
      range.min = String(p.min);
      range.max = String(p.max);
      range.step = String(p.step);
      label.htmlFor = `r-${p.key}`;
      range.id = `r-${p.key}`;
      const hint = document.createElement("div");
      hint.className = "hint";
      hint.textContent = p.hint;
      range.oninput = () => setValue(tab.sec, p.key, Number(range.value));
      num.onchange = () => {
        const v = Number(num.value);
        if (Number.isFinite(v)) setValue(tab.sec, p.key, v);
      };
      reset.onclick = () => setValue(tab.sec, p.key, (saved[tab.sec] as Record<string, number>)[p.key] as number);
      row.append(label, num, reset, range);
      if (p.hint) row.append(hint);
      return row;
    }),
  );
}

/** 슬라이더·숫자 칸·미리보기를 지금 값으로 */
function refresh(): void {
  for (const row of Array.from($("params").querySelectorAll<HTMLElement>(".row"))) {
    const key = row.dataset["key"] ?? "";
    const v = get(tab.sec, key);
    const range = row.querySelector<HTMLInputElement>('input[type="range"]');
    const num = row.querySelector<HTMLInputElement>('input[type="number"]');
    if (range && document.activeElement !== range) range.value = String(v);
    if (num && document.activeElement !== num) num.value = String(v);
    row.classList.toggle("changed", v !== (saved[tab.sec] as Record<string, number>)[key]);
  }
  renderSpecimen();
  renderReplay();
}

// ─────────────────────────────────────────────── 미리보기 (앱과 같은 엔진)

const NS = "http://www.w3.org/2000/svg";

/** 획 하나를 svg 안에 (연필·수채화는 앱처럼 도장 엔진 그림으로) */
function drawStroke(svg: SVGSVGElement, pts: readonly Point[], look: StrokeLook, seed: number): void {
  const raster = look.tool === "pen" && (look.brush === "pencil" || look.brush === "brush") && look.line !== "dashed" && look.line !== "dotted";
  if (raster) {
    const b = BUILTIN[look.brush as string];
    const r = b ? renderStampStroke(pts, b, look.color ?? "#262626", (look.width ?? 3) * sizeScale(look), 1, 3, seed, () => refresh(), look.pressure ?? true) : null;
    if (r) {
      const img = document.createElementNS(NS, "image");
      img.setAttribute("href", r.url);
      img.setAttribute("x", String(r.x));
      img.setAttribute("y", String(r.y));
      img.setAttribute("width", String(r.w));
      img.setAttribute("height", String(r.h));
      img.setAttribute("preserveAspectRatio", "none");
      if (look.brush === "pencil") img.setAttribute("opacity", String(look.opacity ?? 0.8));
      if (look.brush === "brush") img.style.mixBlendMode = "multiply";
      svg.append(img);
      return;
    }
  }
  const path = document.createElementNS(NS, "path");
  const a = strokeAttrs(look);
  path.setAttribute("d", strokeD(pts, look));
  path.setAttribute("fill", a.fill);
  if (a.stroke) path.setAttribute("stroke", a.stroke);
  if (a.strokeWidth !== undefined) path.setAttribute("stroke-width", String(a.strokeWidth));
  if (a.strokeDasharray) path.setAttribute("stroke-dasharray", a.strokeDasharray);
  if (a.strokeLinecap) path.setAttribute("stroke-linecap", a.strokeLinecap);
  if (a.opacity !== undefined) path.setAttribute("opacity", String(a.opacity));
  if (a.mixBlendMode) path.style.mixBlendMode = a.mixBlendMode;
  svg.append(path);
}

/** 견본 획: 필압 살살→꾹→살살 곧은 선 · 빠른 물결 · 천천히 쓴 고리 · 멈췄다 떼기 */
function specimens(): Array<{ y: number; pts: Point[]; label: string }> {
  const ramp: Point[] = Array.from({ length: 120 }, (_, i) => ({ x: 30 + i * 4.6, y: 0, p: 0.05 + 0.9 * Math.sin((i / 119) * Math.PI), t: i * 8 }));
  const fast: Point[] = Array.from({ length: 80 }, (_, i) => ({ x: 30 + i * 7, y: Math.sin(i / 6) * 22, p: 0.45, t: i * 4 }));
  const slow: Point[] = Array.from({ length: 160 }, (_, i) => {
    // 필기체 고리 (e e e e): 앞으로 가며 동그라미
    const a = (i / 159) * Math.PI * 2 * 4;
    return { x: 50 + i * 1.5 - Math.sin(a) * 24, y: -Math.cos(a) * 24 + 4, p: 0.3 + 0.4 * Math.abs(Math.sin(a / 2)), t: i * 14 };
  });
  const hold: Point[] = [...Array.from({ length: 50 }, (_, i) => ({ x: 30 + i * 6, y: -i * 0.4, p: 0.55, t: i * 10 })), ...Array.from({ length: 30 }, (_, i) => ({ x: 324 + (i % 2) * 0.3, y: -20, p: 0.6, t: 500 + i * 15 }))];
  return [
    { y: 50, pts: ramp, label: "필압 살살 → 꾹 → 살살" },
    { y: 130, pts: fast, label: "빠르게 쓴 물결" },
    { y: 225, pts: slow, label: "천천히 쓴 고리" },
    { y: 305, pts: hold, label: "끝에서 멈췄다 떼기" },
  ];
}

function renderSpecimen(): void {
  const box = $("specimen");
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 620 345");
  const width = tab.tool === "highlighter" ? 18 : tab.brush === "brush" ? 9 : 4;
  for (const [i, s] of specimens().entries()) {
    const t = document.createElementNS(NS, "text");
    t.setAttribute("x", "30");
    t.setAttribute("y", String(s.y - 30));
    t.setAttribute("font-size", "11");
    t.setAttribute("fill", "#8a929b");
    t.textContent = s.label;
    svg.append(t);
    const pts = s.pts.map((p) => ({ ...p, y: p.y + s.y }));
    const color = tab.tool === "highlighter" ? "#FACC15" : tab.brush === "brush" ? "#2F7FD8" : "#262626";
    drawStroke(svg, pts, { tool: tab.tool, brush: tab.brush, width, color, pressure: true, ...(tab.tool === "highlighter" ? { opacity: 0.38 } : {}) }, 7 + i);
  }
  box.replaceChildren(svg);
}

function renderReplay(): void {
  const s = lastStroke;
  if (!s) return;
  const pts: Point[] = s.points.map(([x, y, p, t]) => ({ x, y, p, t }));
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  const pad = s.width * 3 + 10;
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", `${minX - pad} ${minY - pad} ${maxX - minX + pad * 2} ${maxY - minY + pad * 2}`);
  svg.style.maxHeight = "320px";
  drawStroke(svg, pts, { tool: s.tool === "highlighter" ? "highlighter" : "pen", brush: s.brush as Brush, width: s.width, color: s.tool === "highlighter" ? "#FACC15" : "#262626", pressure: true }, 3);
  $("replay").replaceChildren(svg);

  // 숫자: 필압 범위 · 초당 점 수 · 속도
  const ps = pts.map((p) => p.p);
  const dur = (pts[pts.length - 1]?.t ?? 0) - (pts[0]?.t ?? 0);
  let len = 0;
  for (let i = 1; i < pts.length; i++) len += Math.hypot((pts[i] as Point).x - (pts[i - 1] as Point).x, (pts[i] as Point).y - (pts[i - 1] as Point).y);
  // 받은 글자는 textContent로만 넣는다 (같은 와이파이의 다른 기기가 보낸 값이 페이지 코드가 되지 않게)
  const stat = (label: string, v: string) => {
    const box = document.createElement("div");
    box.className = "stat";
    const small = document.createElement("small");
    small.textContent = label;
    const b = document.createElement("b");
    b.textContent = v;
    box.append(small, b);
    return box;
  };
  $("stats").replaceChildren(
    stat("입력", s.pointerType === "pen" ? "S Pen" : String(s.pointerType)),
    stat("펜 · 굵기", `${String(s.brush)} · ${Number(s.width).toFixed(2)}`),
    stat("점 수", String(pts.length)),
    stat("초당 점", dur > 0 ? `${Math.round((pts.length * 1000) / dur)} Hz` : "–"),
    stat("필압 최소·평균·최대", `${Math.min(...ps).toFixed(2)} · ${(ps.reduce((a, b) => a + b, 0) / ps.length).toFixed(2)} · ${Math.max(...ps).toFixed(2)}`),
    stat("평균 속도", dur > 0 ? `${(len / dur).toFixed(2)} px/ms` : "–"),
  );
  const bins = Array.from({ length: 10 }, () => 0);
  for (const p of ps) bins[Math.min(9, Math.floor(p * 10))] = (bins[Math.min(9, Math.floor(p * 10))] as number) + 1;
  const top = Math.max(1, ...bins);
  $("hist").replaceChildren(
    ...bins.map((b, i) => {
      const el = document.createElement("span");
      el.style.height = `${(b / top) * 100}%`;
      el.title = `${(i / 10).toFixed(1)}~${((i + 1) / 10).toFixed(1)}: ${b}점`;
      return el;
    }),
  );
}

// ─────────────────────────────────────────────── 연결

$("save").onclick = () => {
  hot?.send("pen-tuning:save", values());
};
$("revert").onclick = () => {
  hot?.send("pen-tuning:revert", {});
  toast("저장된 값으로 되돌렸어요");
};
$("copy").onclick = () => {
  void navigator.clipboard.writeText(JSON.stringify(values(), null, 2)).then(() => toast("JSON을 복사했어요"));
};

if (hot) {
  hot.on("pen-tuning:state", (data: unknown) => {
    setTuning(data);
    $("status").innerHTML = "<b>●</b> 개발 서버에 연결됨 — 태블릿 앱에 바로 들어가요";
    refresh();
  });
  hot.on("pen-tuning:saved", () => {
    saved = JSON.parse(JSON.stringify(values())) as PenTuning;
    toast("저장했어요 — penTuning.json이 앱의 기본값이 됐어요");
    refresh();
  });
  hot.on("pen-tuning:stroke", (data: unknown) => {
    lastStroke = data as typeof lastStroke;
    renderReplay();
  });
  hot.send("pen-tuning:get", {});
} else {
  $("status").textContent = "개발 서버(npm run dev)에서만 쓸 수 있어요";
}

renderTabs();
renderParams();
refresh();

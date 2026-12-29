import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent, type ReactElement } from "react";
import { tr } from "../../../i18n";
import { btn, onBtn, Slider } from "../../../render/figureKit";
import { ACCENT, arrow, bar, fitCanvas, fix, gridLines, INK, local, mathText, NEG, ORANGE, readout, readSaved, shell, sliders, stage, uiText, useSize, wavelengthRGB } from "../engines/b-kit";
import { buildScene, cauchy, criticalAngle, GLASS, GLASSES, imageOf, inPoly, makeEl, mirrorR, NM_D, Tracer, type El, type Glass, type Kind, type Scene, type Src } from "../engines/b-optics";
import type { ModeProps } from "../modeTypes";
import { selectPill } from "../ui";
import { Note } from "../../notes";
import { FILM0, Polarizers, POL0, ThinFilm, type FilmP, type PolP } from "./b-optics-wave";
import { subTab, tabRow } from "../engines/b-kit";

/**
 * 광학 샌드박스 — 광원·렌즈·거울·유리·프리즘·광섬유를 끌어 놓고 광선이 어떻게 꺾이는지 본다.
 *   몸통을 끌면 옮기기, 위의 작은 동그라미를 끌면 돌리기. 고르면 아래에 그 요소의 값이 나온다.
 *   10 px = 1 cm 로 읽는다. 상자를 키우면 놓을 자리가 넓어진다(확대가 아님).
 */

type Preset = "prism" | "lens" | "tir" | "fibre" | "periscope" | "concave";
interface St {
  els: El[];
  preset: Preset;
  /** 약한 부분 반사도 보이기 */
  partial: boolean;
}

const DEG = Math.PI / 180;
const PRESETS: Preset[] = ["prism", "lens", "tir", "fibre", "periscope", "concave"];
const presetName = (p: Preset) =>
  ({
    prism: tr("프리즘 분산", "Prism dispersion"),
    lens: tr("볼록 렌즈와 상", "Convex lens imaging"),
    tir: tr("전반사 · 임계각", "Total internal reflection"),
    fibre: tr("광섬유", "Optical fiber"),
    periscope: tr("잠망경", "Periscope"),
    concave: tr("오목 거울 초점", "Concave mirror focus"),
  })[p];
const glassName = (g: Glass) => tr(GLASS[g].ko, GLASS[g].en);
const cm = (px: number) => `${fix(px / 10, 1)} cm`;

/** 처음 장면 — 지금 무대 크기에 맞춰 놓는다 */
function presetEls(p: Preset, W: number, H: number): El[] {
  const m = Math.min(W, H);
  switch (p) {
    case "prism": {
      const side = Math.max(110, m * 0.46);
      const pr = makeEl("prism", 1, W * 0.48, H * 0.5, { w: side, apex: 60, glass: "flint" });
      // 왼쪽 면 가운데를 약 60°로 비스듬히 겨눈다 (최소 편의 근처)
      const al = 30 * DEG;
      const ht = side * Math.cos(al);
      const b = 2 * side * Math.sin(al);
      const mx = pr.x - b / 4;
      const my = pr.y - ht / 6;
      const a = -30 * DEG;
      const dist = Math.min(W * 0.34, (mx - 40) / Math.cos(a), (H - 20 - my) / Math.sin(-a));
      return [pr, makeEl("source", 2, mx - Math.cos(a) * dist, my - Math.sin(a) * dist, { src: "ray", nm: 0, ang: a })];
    }
    case "lens": {
      const f = Math.max(50, W * 0.15);
      const lx = W * 0.54;
      return [makeEl("lens", 1, lx, H / 2, { f, h: H * 0.72 }), makeEl("source", 2, lx - 2.1 * f, H / 2, { src: "object", h: H * 0.17, count: 7, spread: 34, nm: 0 })];
    }
    case "tir": {
      const r = Math.max(70, m * 0.32);
      const ox = W * 0.58;
      const oy = H * 0.5;
      const a = 34 * DEG;
      const d = r + Math.min(70, W * 0.1);
      return [makeEl("block", 1, ox, oy, { shape: 1, w: 2 * r, glass: "bk7" }), makeEl("source", 2, ox - d * Math.cos(a), oy - d * Math.sin(a), { src: "ray", nm: 640, ang: a })];
    }
    case "fibre": {
      // 레이저를 들어가는 면 가운데로 살짝 비스듬히 → 안에서 전반사로 지그재그
      const fx = Math.max(70, W * 0.14);
      const fy = H * 0.3;
      const th = Math.max(22, H * 0.08);
      const a = 11 * DEG;
      return [makeEl("fibre", 1, fx, fy, { len: W * 0.74, bend: 55, h: th, glass: "bk7" }), makeEl("source", 2, fx - 44 * Math.cos(a), fy - th * 0.25 - 44 * Math.sin(a), { src: "ray", nm: 532, ang: a })];
    }
    case "periscope": {
      const x = W * 0.45;
      return [
        makeEl("mirror", 1, x, H * 0.24, { ang: 135 * DEG, h: Math.max(70, H * 0.22) }),
        makeEl("mirror", 2, x, H * 0.78, { ang: -45 * DEG, h: Math.max(70, H * 0.22) }),
        makeEl("source", 3, W * 0.08, H * 0.24, { src: "beam", nm: 532, count: 5, spread: Math.max(30, H * 0.09) }),
      ];
    }
    case "concave":
      return [makeEl("mirror", 1, W * 0.82, H / 2, { ang: Math.PI, R: W * 0.62, h: H * 0.72 }), makeEl("source", 2, W * 0.06, H / 2, { src: "beam", nm: 0, count: 9, spread: H * 0.56 })];
  }
}

// 색 문자열 캐시 (그릴 때마다 만들지 않게)
const COLOR = new Map<number, string>();
function rayRGB(nm: number): string {
  let c = COLOR.get(nm);
  if (!c) {
    if (nm === 0) c = "38,38,38";
    else {
      const [r, g, b] = wavelengthRGB(nm);
      // 흰 바탕에서 노랑·연두가 잘 보이게 조금 어둡게
      c = `${Math.round(r * 0.86)},${Math.round(g * 0.8)},${Math.round(b * 0.86)}`;
    }
    COLOR.set(nm, c);
  }
  return c;
}

/** 요소 크기 (돌리기 손잡이 거리) */
function extent(e: El): number {
  switch (e.kind) {
    case "lens":
    case "mirror":
      return e.h / 2;
    case "source":
      return e.src === "beam" ? e.spread / 2 + 8 : e.src === "object" ? e.h : 10;
    case "block":
      return e.shape === 1 ? e.w / 2 : e.h / 2;
    case "prism":
      return (2 / 3) * e.w * Math.cos((e.apex * DEG) / 2);
    case "fibre":
      return e.h / 2;
  }
}
const handlePos = (e: El) => {
  const d = extent(e) + 20;
  return { x: e.x + Math.sin(e.ang) * d, y: e.y - Math.cos(e.ang) * d };
};

function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const L2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L2));
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}

/** 위에 있는 것부터 맞는 요소 찾기 */
function hitEl(els: readonly El[], sc: Scene, x: number, y: number): number {
  for (let i = els.length - 1; i >= 0; i--) {
    const e = els[i]!;
    const c = Math.cos(e.ang);
    const s = Math.sin(e.ang);
    if (e.kind === "source") {
      if (e.src === "object") {
        if (segDist(x, y, e.x, e.y, e.x + s * e.h, e.y - c * e.h) < 10) return i;
      } else if (e.src === "beam") {
        const hh = e.spread / 2 + 4;
        if (segDist(x, y, e.x - c * 8 + s * hh, e.y - s * 8 - c * hh, e.x - c * 8 - s * hh, e.y - s * 8 + c * hh) < 12) return i;
      } else if (Math.hypot(x - e.x + c * 12, y - e.y + s * 12) < 18) return i;
    } else if (e.kind === "lens" || e.kind === "mirror") {
      const hh = e.h / 2;
      if (segDist(x, y, e.x + s * hh, e.y - c * hh, e.x - s * hh, e.y + c * hh) < 10) return i;
    } else {
      const p = sc.polys[i];
      if (p && inPoly(p, x, y)) return i;
    }
  }
  return -1;
}

// ─────────────────────────────────────────────── 그리기

function polyPath(ctx: CanvasRenderingContext2D, p: Float64Array) {
  ctx.beginPath();
  ctx.moveTo(p[0]!, p[1]!);
  for (let k = 2; k < p.length; k += 2) ctx.lineTo(p[k]!, p[k + 1]!);
  ctx.closePath();
}

function drawScene(ctx: CanvasRenderingContext2D, W: number, H: number, st: St, sc: Scene, tracer: Tracer, sel: number) {
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, W, H);
  gridLines(ctx, W, H, 40);
  const els = st.els;
  const S = els[sel];

  // 고른 렌즈·거울의 광축
  if (S && (S.kind === "lens" || S.kind === "mirror")) {
    const c = Math.cos(S.ang);
    const s = Math.sin(S.ang);
    ctx.save();
    ctx.setLineDash([6, 4]);
    ctx.strokeStyle = "rgba(156,163,175,0.8)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(S.x - c * 3000, S.y - s * 3000);
    ctx.lineTo(S.x + c * 3000, S.y + s * 3000);
    ctx.stroke();
    ctx.restore();
  }

  // 유리 채우기
  els.forEach((e, i) => {
    const p = sc.polys[i];
    if (!p) return;
    polyPath(ctx, p);
    ctx.fillStyle = e.glass === "water" ? "rgba(96,165,250,0.16)" : e.glass === "diamond" ? "rgba(203,213,225,0.4)" : "rgba(147,197,253,0.22)";
    ctx.fill();
  });

  // 광선 (빛나는 테두리 → 선)
  const seg = tracer.seg;
  ctx.lineCap = "round";
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < tracer.count; i++) {
      const o = i * 6;
      const nm = seg[o + 5]!;
      if (pass === 0 && nm === 0) continue;
      const a = Math.min(1, 0.14 + seg[o + 4]! * 0.86);
      ctx.strokeStyle = `rgba(${rayRGB(nm)},${pass === 0 ? a * 0.13 : nm === 0 ? a * 0.82 : a})`;
      ctx.lineWidth = pass === 0 ? 5 : nm === 0 ? 1.4 : 1.6;
      ctx.beginPath();
      ctx.moveTo(seg[o]!, seg[o + 1]!);
      ctx.lineTo(seg[o + 2]!, seg[o + 3]!);
      ctx.stroke();
    }
  }

  // 요소 테두리
  els.forEach((e, i) => {
    const p = sc.polys[i];
    if (p) {
      polyPath(ctx, p);
      ctx.strokeStyle = "#4B7BD8";
      ctx.lineWidth = 1.2;
      ctx.stroke();
      return;
    }
    ctx.save();
    ctx.translate(e.x, e.y);
    ctx.rotate(e.ang);
    if (e.kind === "lens") drawLens(ctx, e);
    else if (e.kind === "mirror") drawMirror(ctx, e);
    else drawSource(ctx, e);
    ctx.restore();
  });

  // 물체의 상 (가장 가까운 렌즈·거울)
  for (const o of els) {
    if (o.kind !== "source" || o.src !== "object") continue;
    let best: ReturnType<typeof imageOf> = null;
    let lens: El | null = null;
    for (const e of els) {
      const im = imageOf(o, e);
      if (im && (!best || im.a < best.a)) {
        best = im;
        lens = e;
      }
    }
    if (!best || !lens) continue;
    ctx.save();
    if (!best.real && lens.kind === "lens") {
      // 허상: 렌즈를 지난 광선을 거꾸로 이은 점선이 상의 끝에서 만난다
      const c = Math.cos(lens.ang);
      const s = Math.sin(lens.ang);
      ctx.setLineDash([3, 4]);
      ctx.strokeStyle = "rgba(226,115,63,0.55)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let i = 0; i < tracer.count; i++) {
        const sx = seg[i * 6]! - lens.x;
        const sy = seg[i * 6 + 1]! - lens.y;
        if (Math.abs(sx * c + sy * s) > 0.05 || Math.abs(-sx * s + sy * c) > lens.h / 2) continue;
        ctx.moveTo(seg[i * 6]!, seg[i * 6 + 1]!);
        ctx.lineTo(best.tx, best.ty);
      }
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.strokeStyle = ORANGE;
    ctx.fillStyle = ORANGE;
    ctx.lineWidth = 2.4;
    if (!best.real) ctx.setLineDash([5, 4]);
    if (Math.hypot(best.tx - best.bx, best.ty - best.by) > 3) arrow(ctx, best.bx, best.by, best.tx, best.ty, 9);
    ctx.setLineDash([]);
    uiText(ctx, best.real ? tr("실상", "Real image") : tr("허상", "Virtual image"), best.bx + 8, best.by + (best.ty > best.by ? -10 : 10), 11.5, ORANGE);
    ctx.restore();
  }

  // 고른 요소: 초점 · 돌리기 손잡이 · 점선 테두리 · 스넬 각
  if (S) {
    if (S.kind === "lens" || S.kind === "mirror") {
      const c = Math.cos(S.ang);
      const s = Math.sin(S.ang);
      const R = mirrorR(S);
      const pts: [number, string][] = S.kind === "lens" ? [[S.f, "F′"], [-S.f, "F"]] : R !== 0 ? [[R / 2, "F"], [R, "C"]] : [];
      for (const [d, lab] of pts) {
        const x = S.x + c * d;
        const y = S.y + s * d;
        ctx.fillStyle = INK;
        ctx.beginPath();
        ctx.arc(x, y, 3, 0, Math.PI * 2);
        ctx.fill();
        mathText(ctx, lab, x + 5, y + 12, 13);
      }
    }
    const h = handlePos(S);
    ctx.strokeStyle = ACCENT;
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(S.x, S.y);
    ctx.lineTo(h.x, h.y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = "#fff";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(h.x, h.y, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(h.x, h.y, 3, -2.2, 1.2);
    ctx.stroke();
    const p = sc.polys[sel];
    if (p) {
      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = ACCENT;
      ctx.lineWidth = 1.4;
      polyPath(ctx, p);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    drawSnell(ctx, tracer);
  }
}

function drawLens(ctx: CanvasRenderingContext2D, e: El) {
  const hh = e.h / 2;
  const t = Math.max(4, Math.min(16, 1600 / Math.abs(e.f)));
  ctx.beginPath();
  if (e.f > 0) {
    ctx.moveTo(0, -hh);
    ctx.quadraticCurveTo(t * 2, 0, 0, hh);
    ctx.quadraticCurveTo(-t * 2, 0, 0, -hh);
  } else {
    const w = t * 0.8 + 3;
    ctx.moveTo(-w, -hh);
    ctx.lineTo(w, -hh);
    ctx.quadraticCurveTo(3 - w, 0, w, hh);
    ctx.lineTo(-w, hh);
    ctx.quadraticCurveTo(w - 3, 0, -w, -hh);
  }
  ctx.closePath();
  ctx.fillStyle = "rgba(147,197,253,0.28)";
  ctx.fill();
  ctx.strokeStyle = "#4B7BD8";
  ctx.lineWidth = 1.2;
  ctx.stroke();
  // 가운데 얇은 렌즈 선 + 끝 표시 (볼록: 바깥 화살촉, 오목: 안쪽)
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(0, -hh);
  ctx.lineTo(0, hh);
  const k = e.f > 0 ? 1 : -1;
  for (const sy of [-1, 1]) {
    const y = sy * hh;
    ctx.moveTo(-6, y - sy * k * 7);
    ctx.lineTo(0, y);
    ctx.lineTo(6, y - sy * k * 7);
  }
  ctx.stroke();
}

function drawMirror(ctx: CanvasRenderingContext2D, e: El) {
  const hh = e.h / 2;
  const R = mirrorR(e);
  const xs = (y: number) => (R === 0 ? 0 : R - Math.sign(R) * Math.sqrt(R * R - y * y));
  // 뒷면 빗금
  ctx.strokeStyle = "rgba(26,26,26,0.45)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let y = -hh + 4; y <= hh; y += 8) {
    const x = xs(y);
    ctx.moveTo(x - 1, y);
    ctx.lineTo(x - 8, y + 7);
  }
  ctx.stroke();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.6;
  ctx.lineCap = "round";
  ctx.beginPath();
  for (let i = 0; i <= 40; i++) {
    const y = -hh + (2 * hh * i) / 40;
    if (i === 0) ctx.moveTo(xs(y), y);
    else ctx.lineTo(xs(y), y);
  }
  ctx.stroke();
}

function drawSource(ctx: CanvasRenderingContext2D, e: El) {
  const col = e.nm === 0 ? "#F5F5F4" : `rgb(${rayRGB(e.nm)})`;
  ctx.lineWidth = 1.2;
  if (e.src === "object") {
    ctx.strokeStyle = ORANGE;
    ctx.fillStyle = ORANGE;
    ctx.lineWidth = 2.6;
    arrow(ctx, 0, 0, 0, -e.h, 10);
    uiText(ctx, tr("물체", "Object"), 6, 12, 11.5, ORANGE);
    return;
  }
  if (e.src === "point") {
    ctx.fillStyle = "rgba(250,204,21,0.25)";
    ctx.beginPath();
    ctx.arc(0, 0, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = e.nm === 0 ? "#FACC15" : col;
    ctx.strokeStyle = INK;
    ctx.beginPath();
    ctx.arc(0, 0, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    return;
  }
  const hh = e.src === "beam" ? e.spread / 2 + 5 : 7;
  const len = e.src === "beam" ? 16 : 30;
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.roundRect(-len - 2, -hh, len, 2 * hh, 4);
  ctx.fill();
  // 빛 나오는 창
  ctx.fillStyle = col;
  ctx.fillRect(-5, -hh + 3, 3, 2 * hh - 6);
  if (e.src === "ray") {
    ctx.fillStyle = "#6B7280";
    ctx.fillRect(-len + 4, -2, 10, 4);
  }
}

function drawSnell(ctx: CanvasRenderingContext2D, tracer: Tracer) {
  const sn = tracer.snell;
  if (!sn.ok) return;
  const { px, py, nx, ny } = sn;
  ctx.save();
  ctx.setLineDash([4, 3]);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(px + nx * 48, py + ny * 48);
  ctx.lineTo(px - nx * 48, py - ny * 48);
  ctx.stroke();
  ctx.setLineDash([]);
  if (sn.th1 < 0.02) {
    ctx.restore();
    return;
  }
  // 들어오는 쪽 법선(n) ↔ 들어온 광선의 반대(−d) 사이가 θ₁
  const aN = Math.atan2(ny, nx);
  let dI = Math.atan2(-sn.dy, -sn.dx) - aN;
  while (dI > Math.PI) dI -= 2 * Math.PI;
  while (dI < -Math.PI) dI += 2 * Math.PI;
  const arc = (r: number, a0: number, a1: number, col: string) => {
    ctx.strokeStyle = col;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(px, py, r, Math.min(a0, a1), Math.max(a0, a1));
    ctx.stroke();
  };
  arc(24, aN, aN + dI, ORANGE);
  mathText(ctx, "θ₁", px + Math.cos(aN + dI / 2) * 37, py + Math.sin(aN + dI / 2) * 37, 13, ORANGE, "center");
  if (sn.tir) {
    // 전반사: 반사각 = 입사각 (법선의 반대편)
    arc(24, aN, aN - dI, ORANGE);
    mathText(ctx, "θ₁", px + Math.cos(aN - dI / 2) * 37, py + Math.sin(aN - dI / 2) * 37, 13, ORANGE, "center");
  } else {
    // 꺾인 빛: −n에서 반대 회전 방향으로 θ₂
    const aT = aN + Math.PI;
    const sg = dI >= 0 ? 1 : -1;
    arc(30, aT, aT + sg * sn.th2, NEG);
    mathText(ctx, "θ₂", px + Math.cos(aT + (sg * sn.th2) / 2) * 43, py + Math.sin(aT + (sg * sn.th2) / 2) * 43, 13, NEG, "center");
  }
  ctx.restore();
}

// ─────────────────────────────────────────────── 화면

const selectStyle: CSSProperties = selectPill;

function RayOptics({ width, height, interactive, saved, save }: Pick<ModeProps, "width" | "height" | "interactive" | "saved" | "save">): ReactElement {
  const [st, setSt] = useState<St>(() => {
    const s = readSaved<St>(saved, { els: [], preset: "prism", partial: true });
    if (!Array.isArray(s.els) || s.els.length === 0) s.els = presetEls(s.preset, width - 2, Math.max(160, height - 150));
    return s;
  });
  const [sel, setSel] = useState(-1);
  const stRef = useRef(st);
  stRef.current = st;
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const size = useSize(stageRef);
  const [tracer] = useState(() => new Tracer());
  const scene = useMemo(() => buildScene(st.els), [st.els]);
  const drag = useRef<{ mode: "move" | "rotate"; i: number; dx: number; dy: number; moved: boolean } | null>(null);
  // 읽기 칸이 쓸 스넬 기록 (그린 뒤 채워진다)
  const [snell, setSnell] = useState<Tracer["snell"] | null>(null);

  // 광선 다시 추적 + 그리기 (바뀔 때만)
  useEffect(() => {
    const ctx = fitCanvas(canvasRef.current, size.w, size.h);
    if (!ctx) return;
    tracer.trace(scene, st.els, sel, st.partial);
    drawScene(ctx, size.w, size.h, st, scene, tracer, sel);
    const s = tracer.snell;
    setSnell((o) => (o && o.ok === s.ok && o.th1 === s.th1 && o.th2 === s.th2 && o.n1 === s.n1 && o.nm === s.nm && o.tir === s.tir ? o : { ...s }));
  }, [st, scene, sel, size, tracer]);

  const commit = (next: St, label: string) => {
    setSt(next);
    save(next, label);
  };
  /** 고른 요소 고치기 — done이면 기록 */
  const edit = (patch: Partial<El>, done: boolean, label: string) => {
    const cur = stRef.current;
    if (!cur.els[sel]) return;
    const next = { ...cur, els: cur.els.map((e, i) => (i === sel ? { ...e, ...patch } : e)) };
    if (done) commit(next, label);
    else setSt(next);
  };

  const applyPreset = (p: Preset) => {
    setSel(-1);
    commit({ ...stRef.current, preset: p, els: presetEls(p, size.w || width, size.h || height - 150) }, tr("광학 예제", "Optics preset"));
  };
  const add = (kind: Kind) => {
    const cur = stRef.current;
    const id = cur.els.reduce((m, e) => Math.max(m, e.id), 0) + 1;
    const W = size.w || width;
    const Hh = size.h || height - 150;
    const j = (cur.els.length % 5) * 14;
    const e = makeEl(kind, id, kind === "source" ? W * 0.12 + j : W / 2 + j, Hh / 2 + j);
    if (kind === "lens" || kind === "mirror") e.h = Math.min(e.h, Hh * 0.7);
    if (kind === "mirror") e.ang = Math.PI;
    if (kind === "fibre") {
      e.x = W * 0.2;
      e.len = Math.min(e.len, W * 0.6);
    }
    setSel(cur.els.length);
    commit({ ...cur, els: [...cur.els, e] }, tr("광학 요소 추가", "Add optical element"));
  };
  const remove = () => {
    const cur = stRef.current;
    if (!cur.els[sel]) return;
    setSel(-1);
    commit({ ...cur, els: cur.els.filter((_, i) => i !== sel) }, tr("광학 요소 지우기", "Delete optical element"));
  };

  // ── 포인터: 몸통 끌기 = 옮기기, 손잡이 끌기 = 돌리기
  const onHandle = (S: El | undefined, x: number, y: number) => {
    if (!S) return false;
    const h = handlePos(S);
    return Math.hypot(x - h.x, y - h.y) < 13;
  };
  const onDown = (ev: RPointerEvent<HTMLCanvasElement>) => {
    if (!interactive) return;
    const p = local(ev);
    const cur = stRef.current;
    if (onHandle(cur.els[sel], p.x, p.y)) {
      drag.current = { mode: "rotate", i: sel, dx: 0, dy: 0, moved: false };
      ev.currentTarget.setPointerCapture(ev.pointerId);
      return;
    }
    const i = hitEl(cur.els, scene, p.x, p.y);
    setSel(i);
    if (i < 0) return;
    const e = cur.els[i]!;
    drag.current = { mode: "move", i, dx: p.x - e.x, dy: p.y - e.y, moved: false };
    ev.currentTarget.setPointerCapture(ev.pointerId);
  };
  const onMove = (ev: RPointerEvent<HTMLCanvasElement>) => {
    if (!interactive) return;
    const p = local(ev);
    const d = drag.current;
    const cur = stRef.current;
    if (!d) {
      ev.currentTarget.style.cursor = onHandle(cur.els[sel], p.x, p.y) ? "alias" : hitEl(cur.els, scene, p.x, p.y) >= 0 ? "grab" : "default";
      return;
    }
    const e = cur.els[d.i];
    if (!e) return;
    let patch: Partial<El>;
    if (d.mode === "move") patch = { x: Math.max(4, Math.min(size.w - 4, p.x - d.dx)), y: Math.max(4, Math.min(size.h - 4, p.y - d.dy)) };
    else {
      const a = Math.atan2(p.y - e.y, p.x - e.x) + Math.PI / 2;
      // 1°씩, Shift는 15°씩
      const step = (ev.shiftKey ? 15 : 1) * DEG;
      const r = Math.round(a / step) * step;
      patch = { ang: Math.atan2(Math.sin(r), Math.cos(r)) };
    }
    d.moved = true;
    ev.currentTarget.style.cursor = d.mode === "move" ? "grabbing" : "alias";
    setSt({ ...cur, els: cur.els.map((x, i) => (i === d.i ? { ...x, ...patch } : x)) });
  };
  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    if (d?.moved) save(stRef.current, d.mode === "move" ? tr("광학 요소 옮기기", "Move optical element") : tr("광학 요소 돌리기", "Rotate optical element"));
  };

  const S = st.els[sel];
  const tools: [Kind, string][] = [
    ["source", tr("광원", "Light")],
    ["lens", tr("렌즈", "Lens")],
    ["mirror", tr("거울", "Mirror")],
    ["block", tr("유리", "Glass")],
    ["prism", tr("프리즘", "Prism")],
    ["fibre", tr("광섬유", "Fiber")],
  ];

  return (
    <div style={shell(width, height)}>
      {/* 위: 예제 · 추가 */}
      <div style={{ ...bar, pointerEvents: interactive ? "auto" : "none", opacity: interactive ? 1 : 0.55 }}>
        <select aria-label={tr("광학 예제", "Optics preset")} value={st.preset} disabled={!interactive} onChange={(e) => applyPreset(e.target.value as Preset)} style={selectStyle}>
          {PRESETS.map((p) => (
            <option key={p} value={p}>
              {presetName(p)}
            </option>
          ))}
        </select>
        {tools.map(([k, name]) => (
          <button key={k} type="button" disabled={!interactive} style={btn} onClick={() => add(k)}>
            + {name}
          </button>
        ))}
      </div>

      {/* 가운데: 무대 */}
      <div ref={stageRef} style={stage}>
        <canvas
          ref={canvasRef}
          aria-label={tr("광학 무대", "Optics stage")}
          style={{ position: "absolute", inset: 0, width: "100%", height: "100%", touchAction: "none", pointerEvents: interactive ? "auto" : "none" }}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
        />
        <Readout el={S} snell={snell} els={st.els} />
      </div>

      {/* 아래: 고른 요소의 값 */}
      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        {S ? (
          <Panel e={S} edit={edit} remove={remove} interactive={interactive} />
        ) : (
          <>
            <div style={{ ...bar, pointerEvents: interactive ? "auto" : "none", opacity: interactive ? 1 : 0.55 }}>
              <button type="button" disabled={!interactive} style={st.partial ? onBtn : btn} onClick={() => commit({ ...st, partial: !st.partial }, tr("약한 반사 보기", "Show weak reflections"))}>
                {tr("약한 반사", "Weak reflections")}
              </button>
            </div>
            <Note style={{ margin: 0 }}>
              {tr("눌러 고르고 끌어 옮기기 · 작은 동그라미로 돌리기", "Tap to select, drag to move · turn with the small circle")}
              <br />
              {tr("유리 속에서 색마다 다르게 꺾여 갈라져요 (분산) · 10 px = 1 cm", "Each colour bends differently in glass (dispersion) · 10 px = 1 cm")}
            </Note>
          </>
        )}
      </div>
    </div>
  );
}

/** 캔버스 위 읽기 칸 */
function Readout({ el, snell, els }: { el: El | undefined; snell: Tracer["snell"] | null; els: El[] }) {
  if (!el) return null;
  const lines: string[] = [];
  if (el.kind === "block" || el.kind === "prism" || el.kind === "fibre") {
    const nD = cauchy(el.glass, NM_D);
    lines.push(`${glassName(el.glass)} · n = ${fix(nD, 3)} · θc = ${fix(criticalAngle(nD, 1) / DEG, 1)}°`);
    if (snell?.ok) {
      lines.push("n₁ sin θ₁ = n₂ sin θ₂");
      if (snell.tir) lines.push(`${fix(snell.n1, 3)} × sin ${fix(snell.th1 / DEG, 1)}° > 1 → ${tr("전반사", "total internal reflection")}`);
      else lines.push(`${fix(snell.n1, 3)} × sin ${fix(snell.th1 / DEG, 1)}° = ${fix(snell.n2, 3)} × sin ${fix(snell.th2 / DEG, 1)}°`);
      lines.push(snell.nm > 0 ? `λ = ${Math.round(snell.nm)} nm` : tr(`백색광 (${NM_D} nm 기준)`, `White light (at ${NM_D} nm)`));
    } else lines.push(tr("이 요소에 닿는 빛이 없습니다", "No light reaches this element"));
  } else if (el.kind === "lens") {
    lines.push(`${el.f > 0 ? tr("볼록 렌즈", "Convex lens") : tr("오목 렌즈", "Concave lens")} · f = ${cm(el.f)}`);
    lines.push("1/f = 1/a + 1/b");
    const o = els.find((x) => imageOf(x, el));
    const im = o ? imageOf(o, el) : null;
    if (im) lines.push(`a = ${cm(im.a)}, b = ${cm(im.b)}, m = ${fix(im.m, 2)}`);
  } else if (el.kind === "mirror") {
    const R = mirrorR(el);
    lines.push(R === 0 ? tr("평면 거울", "Flat mirror") : `${R > 0 ? tr("오목 거울", "Concave mirror") : tr("볼록 거울", "Convex mirror")} · f = R/2 = ${cm(R / 2)}`);
    lines.push(tr("입사각 = 반사각", "angle of incidence = angle of reflection"));
    const o = els.find((x) => imageOf(x, el));
    const im = o ? imageOf(o, el) : null;
    if (im) lines.push(`a = ${cm(im.a)}, b = ${cm(im.b)}, m = ${fix(im.m, 2)}`);
  } else {
    lines.push({ ray: tr("레이저 광선", "Laser ray"), beam: tr("평행광", "Parallel beam"), point: tr("점광원", "Point source"), object: tr("물체 (끝에서 빛이 퍼짐)", "Object (light spreads from its tip)") }[el.src]);
    lines.push(el.nm === 0 ? tr("백색광", "White light") : `λ = ${Math.round(el.nm)} nm`);
  }
  return (
    <div style={readout}>
      {lines.map((l, i) => (
        <div key={i} style={i === 0 ? { fontWeight: 600 } : undefined}>
          {l}
        </div>
      ))}
    </div>
  );
}

/** 고른 요소의 조작 칸 */
function Panel({ e, edit, remove, interactive }: { e: El; edit: (p: Partial<El>, done: boolean, label: string) => void; remove: () => void; interactive: boolean }) {
  const chip = (on: boolean) => (on ? onBtn : btn);
  const deg = Math.round(e.ang / DEG);
  const angle = <Slider key="ang" label="θ" name={tr("방향", "Angle")} value={deg} min={-180} max={180} step={1} show={`${deg}°`} onSlide={(v, d) => edit({ ang: v * DEG }, d, tr("방향", "Angle"))} />;
  const glassSel = (
    <select aria-label={tr("재질", "Material")} value={e.glass} disabled={!interactive} onChange={(x) => edit({ glass: x.target.value as Glass }, true, tr("재질", "Material"))} style={selectStyle}>
      {GLASSES.map((g) => (
        <option key={g} value={g}>
          {glassName(g)} (n = {fix(cauchy(g, NM_D), 3)})
        </option>
      ))}
    </select>
  );
  let chips: ReactElement;
  const rows: ReactElement[] = [];
  if (e.kind === "source") {
    const srcs: [Src, string][] = [
      ["ray", tr("광선", "Ray")],
      ["beam", tr("평행광", "Beam")],
      ["point", tr("점광원", "Point")],
      ["object", tr("물체", "Object")],
    ];
    chips = (
      <>
        {srcs.map(([s, n]) => (
          <button
            key={s}
            type="button"
            style={chip(e.src === s)}
            onClick={() => edit({ src: s, spread: s === "beam" ? 60 : s === "point" ? 360 : s === "object" ? 34 : e.spread, count: s === "point" ? 24 : s === "object" ? 7 : e.count, h: s === "object" ? 60 : e.h }, true, tr("광원 종류", "Light type"))}
          >
            {n}
          </button>
        ))}
        <button type="button" style={chip(e.nm === 0)} onClick={() => edit({ nm: 0 }, true, tr("백색광", "White light"))}>
          {tr("백색", "White")}
        </button>
        <button type="button" style={chip(e.nm !== 0)} onClick={() => edit({ nm: e.nm || 650 }, true, tr("단색광", "Single color"))}>
          {tr("단색", "Single color")}
        </button>
      </>
    );
    if (e.nm !== 0) rows.push(<Slider key="nm" label="λ" name={tr("파장", "Wavelength")} value={e.nm} min={380} max={720} step={5} show={`${e.nm} nm`} onSlide={(v, d) => edit({ nm: v }, d, tr("파장", "Wavelength"))} />);
    rows.push(angle);
    if (e.src === "beam") rows.push(<Slider key="w" label="w" name={tr("광선 폭", "Beam width")} value={e.spread} min={10} max={400} step={2} show={cm(e.spread)} onSlide={(v, d) => edit({ spread: v }, d, tr("광선 폭", "Beam width"))} />);
    if (e.src === "point" || e.src === "object") rows.push(<Slider key="a" label="α" name={tr("퍼지는 각", "Spread angle")} value={e.spread} min={4} max={360} step={1} show={`${e.spread}°`} onSlide={(v, d) => edit({ spread: v }, d, tr("퍼지는 각", "Spread angle"))} />);
    if (e.src === "object") rows.push(<Slider key="h" label="h" name={tr("물체 높이", "Object height")} value={e.h} min={10} max={200} step={2} show={cm(e.h)} onSlide={(v, d) => edit({ h: v }, d, tr("물체 높이", "Object height"))} />);
    if (e.src !== "ray") rows.push(<Slider key="n" label="N" name={tr("광선 수", "Number of rays")} value={e.count} min={1} max={e.src === "point" ? 72 : 31} step={1} show={`${e.count}`} onSlide={(v, d) => edit({ count: v }, d, tr("광선 수", "Number of rays"))} />);
  } else if (e.kind === "lens") {
    const sg = e.f < 0 ? -1 : 1;
    chips = (
      <>
        <button type="button" style={chip(e.f > 0)} onClick={() => edit({ f: Math.abs(e.f) }, true, tr("볼록 렌즈", "Convex lens"))}>
          {tr("볼록", "Convex")}
        </button>
        <button type="button" style={chip(e.f < 0)} onClick={() => edit({ f: -Math.abs(e.f) }, true, tr("오목 렌즈", "Concave lens"))}>
          {tr("오목", "Concave")}
        </button>
      </>
    );
    rows.push(
      <Slider key="f" label="f" name={tr("초점 거리", "Focal length")} value={Math.abs(e.f)} min={30} max={600} step={5} show={cm(e.f)} onSlide={(v, d) => edit({ f: sg * v }, d, tr("초점 거리", "Focal length"))} />,
      <Slider key="h" label="h" name={tr("렌즈 높이", "Lens height")} value={e.h} min={40} max={600} step={5} show={cm(e.h)} onSlide={(v, d) => edit({ h: v }, d, tr("렌즈 높이", "Lens height"))} />,
      angle,
    );
  } else if (e.kind === "mirror") {
    const kinds: [number, string][] = [
      [0, tr("평면", "Flat")],
      [1, tr("오목", "Concave")],
      [-1, tr("볼록", "Convex")],
    ];
    chips = (
      <>
        {kinds.map(([k, n]) => (
          <button key={k} type="button" style={chip(Math.sign(e.R) === k)} onClick={() => edit({ R: k * (Math.abs(e.R) || 300) }, true, tr("거울 종류", "Mirror type"))}>
            {n}
          </button>
        ))}
      </>
    );
    if (e.R !== 0) rows.push(<Slider key="R" label="R" name={tr("곡률 반지름", "Radius of curvature")} value={Math.abs(e.R)} min={60} max={1500} step={10} show={cm(Math.abs(e.R))} onSlide={(v, d) => edit({ R: Math.sign(e.R) * v }, d, tr("곡률 반지름", "Radius of curvature"))} />);
    rows.push(<Slider key="h" label="h" name={tr("거울 높이", "Mirror height")} value={e.h} min={30} max={600} step={5} show={cm(e.h)} onSlide={(v, d) => edit({ h: v }, d, tr("거울 높이", "Mirror height"))} />, angle);
  } else if (e.kind === "block") {
    chips = (
      <>
        <button type="button" style={chip(e.shape === 0)} onClick={() => edit({ shape: 0 }, true, tr("유리 모양", "Glass shape"))}>
          {tr("직사각형", "Rectangle")}
        </button>
        <button type="button" style={chip(e.shape === 1)} onClick={() => edit({ shape: 1 }, true, tr("유리 모양", "Glass shape"))}>
          {tr("반원", "Half disc")}
        </button>
        {glassSel}
      </>
    );
    rows.push(<Slider key="w" label={e.shape === 1 ? "D" : "w"} name={e.shape === 1 ? tr("지름", "Diameter") : tr("폭", "Width")} value={e.w} min={30} max={600} step={5} show={cm(e.w)} onSlide={(v, d) => edit({ w: v }, d, tr("크기", "Size"))} />);
    if (e.shape === 0) rows.push(<Slider key="h" label="h" name={tr("높이", "Height")} value={e.h} min={20} max={500} step={5} show={cm(e.h)} onSlide={(v, d) => edit({ h: v }, d, tr("크기", "Size"))} />);
    rows.push(angle);
  } else if (e.kind === "prism") {
    chips = glassSel;
    rows.push(
      <Slider key="a" label="α" name={tr("꼭지각", "Apex angle")} value={e.apex} min={15} max={100} step={1} show={`${e.apex}°`} onSlide={(v, d) => edit({ apex: v }, d, tr("꼭지각", "Apex angle"))} />,
      <Slider key="w" label="L" name={tr("옆면 길이", "Side length")} value={e.w} min={50} max={500} step={5} show={cm(e.w)} onSlide={(v, d) => edit({ w: v }, d, tr("크기", "Size"))} />,
      angle,
    );
  } else {
    chips = glassSel;
    rows.push(
      <Slider key="b" label="φ" name={tr("굽힘", "Bend")} value={e.bend} min={-150} max={150} step={1} show={`${e.bend}°`} onSlide={(v, d) => edit({ bend: v }, d, tr("굽힘", "Bend"))} />,
      <Slider key="L" label="L" name={tr("길이", "Length")} value={e.len} min={100} max={1400} step={10} show={cm(e.len)} onSlide={(v, d) => edit({ len: v }, d, tr("길이", "Length"))} />,
      <Slider key="d" label="d" name={tr("굵기", "Thickness")} value={e.h} min={10} max={80} step={1} show={cm(e.h)} onSlide={(v, d) => edit({ h: v }, d, tr("굵기", "Thickness"))} />,
      angle,
    );
  }
  return (
    <>
      <div style={{ ...bar, pointerEvents: interactive ? "auto" : "none", opacity: interactive ? 1 : 0.6 }}>
        {chips}
        <button type="button" style={{ ...btn, color: "#B91C1C", borderColor: "#FCA5A5" }} onClick={remove}>
          {tr("지우기", "Delete")}
        </button>
      </div>
      <div style={{ ...sliders(2), pointerEvents: interactive ? "auto" : "none" }}>{rows}</div>
    </>
  );
}

// ───────────────────────────────────────── 보기 고르기: 광선 · 얇은 막 · 편광

type View = "rays" | "film" | "pol";
const VIEWS: readonly View[] = ["rays", "film", "pol"];
/** 저장 꼴: 광선 상태(St) 그대로 + 덧붙인 칸 (옛 노트는 view가 없어 광선으로 열린다) */
interface Extra {
  view?: View;
  film?: FilmP;
  pol?: PolP;
}

export default function OpticsMode({ width, height, interactive, saved, save }: ModeProps): ReactElement {
  const [ex, setEx] = useState<Required<Extra>>(() => {
    const s = readSaved<Extra>(saved, {});
    return { view: s.view && VIEWS.includes(s.view) ? s.view : "rays", film: readSaved(s.film, FILM0), pol: readSaved(s.pol, POL0) };
  });
  const exRef = useRef(ex);
  exRef.current = ex;
  // 광선 쪽이 마지막으로 남긴 상태 (다른 보기에서 저장할 때 함께 넣는다)
  const rays = useRef<unknown>(saved);
  const write = (next: Required<Extra>, label: string) => {
    const base = rays.current && typeof rays.current === "object" ? (rays.current as object) : {};
    save({ ...base, ...next }, label);
  };
  const go = (view: View) => {
    if (view === exRef.current.view) return;
    const n = { ...exRef.current, view };
    exRef.current = n;
    setEx(n);
    write(n, tr("광학 보기 바꾸기", "Switch optics view"));
  };
  const update =
    <K extends "film" | "pol">(key: K) =>
    (patch: Partial<Required<Extra>[K]>, done: boolean, label: string) => {
      const n = { ...exRef.current, [key]: { ...exRef.current[key], ...patch } };
      exRef.current = n;
      setEx(n);
      if (done) write(n, label);
    };
  const names: Record<View, string> = { rays: tr("광선", "Rays"), film: tr("얇은 막 간섭", "Thin-film colours"), pol: tr("편광", "Polarization") };
  const TAB_H = 34;
  return (
    <div style={shell(width, height)}>
      <div role="tablist" style={tabRow}>
        {VIEWS.map((v) => (
          <button key={v} type="button" role="tab" aria-selected={ex.view === v} disabled={!interactive && ex.view !== v} style={subTab(ex.view === v)} onClick={() => go(v)}>
            {names[v]}
          </button>
        ))}
      </div>
      {ex.view === "rays" && (
        <RayOptics
          width={width}
          height={Math.max(160, height - TAB_H)}
          interactive={interactive}
          saved={rays.current}
          save={(st, label) => {
            rays.current = st;
            save({ ...(st as object), ...exRef.current }, label);
          }}
        />
      )}
      {ex.view === "film" && <ThinFilm p={ex.film} set={update("film")} interactive={interactive} />}
      {ex.view === "pol" && <Polarizers p={ex.pol} set={update("pol")} interactive={interactive} />}
    </div>
  );
}

import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import { useEffect, useRef, useState, type ReactElement } from "react";
import { tr } from "../../../i18n";
import { Note } from "../../notes";
import { Slider } from "../../../render/figureKit";
import { ACCENT, bar, fitCanvas, fix, GRID, INK, mathText, MUTED, ORANGE, plotFrame, readout, sliders, uiText, useLoop } from "../engines/b-kit";
import { bateman, BURN_STAGES, chandrasekhar, lightCurve, radioactiveL, remnantMass, remnantOf, schwarzschildKm } from "../engines/b-nuclear";
import { clamp01, ease, glow, lerp, NU, sup } from "./b-nuc-kit";
import { chip, controls, Stage, useStage, type SubProps } from "./b-quantum-kit";

/**
 * 초신성 — 시간 띠를 끌거나 재생해서 단계별로 본다.
 *   핵붕괴형(II): 양파 껍질 별(H·He·C·O·Ne·Si·Fe) → 철 핵이 찬드라세카르 질량(≈1.4 M☉) → 붕괴(<1 s) →
 *     중성자화 p + e⁻ → n + νₑ → 핵 밀도에서 튕김(충격파) → 중성미자 폭발 → 폭발 → 중성자별/블랙홀
 *   Ia형: 짝별에서 물질을 받아 백색 왜성이 M_Ch 에 다가감 → 탄소 점화 → 열핵 폭주 → 산산조각 (남는 것 없음)
 *   아래 그래프: 광도곡선 — ⁵⁶Ni(6.1 d) → ⁵⁶Co(77.2 d) → ⁵⁶Fe 붕괴가 빛을 낸다.
 */

export interface SnP {
  kind: "cc" | "Ia";
  /** 처음 질량 (M☉), 핵붕괴형만 */
  mass: number;
  /** 시간 띠 위치 (단계 번호 + 단계 안 비율) */
  pos: number;
}
export const SN0: SnP = { kind: "cc", mass: 18, pos: 0 };

interface StageInfo {
  ko: string;
  en: string;
  /** 실제 걸리는 시간 (글) */
  dur: [string, string];
}

// 핵붕괴형 단계 — 연소 시간은 25 M☉ 별 (Woosley, Heger & Weaver 2002)
const CC: StageInfo[] = [
  { ko: "수소 연소", en: "Hydrogen burning", dur: ["≈ 670만 년", "≈ 6.7 Myr"] },
  { ko: "헬륨 연소 (적색 초거성)", en: "Helium burning (red supergiant)", dur: ["≈ 84만 년", "≈ 840,000 yr"] },
  { ko: "탄소 연소", en: "Carbon burning", dur: ["≈ 520년", "≈ 520 yr"] },
  { ko: "네온 연소", en: "Neon burning", dur: ["≈ 11개월", "≈ 11 months"] },
  { ko: "산소 연소", en: "Oxygen burning", dur: ["≈ 5개월", "≈ 5 months"] },
  { ko: "규소 연소 → 철 핵", en: "Silicon burning → iron core", dur: ["≈ 하루", "≈ 1 day"] },
  { ko: "철 핵 붕괴", en: "Iron-core collapse", dur: ["≈ 0.2 초", "≈ 0.2 s"] },
  { ko: "중성자화 p + e⁻ → n + νₑ", en: "Neutronization p + e⁻ → n + νₑ", dur: ["밀리초", "milliseconds"] },
  { ko: "핵 밀도에서 튕김 · 충격파", en: "Core bounce · shock wave", dur: ["≈ 1 ms", "≈ 1 ms"] },
  { ko: "중성미자 폭발", en: "Neutrino burst", dur: ["≈ 10 초", "≈ 10 s"] },
  { ko: "폭발", en: "Explosion", dur: ["몇 시간 뒤 표면", "surface in hours"] },
  { ko: "남은 별", en: "Remnant", dur: ["수만 년 성운", "nebula for ~10⁴ yr"] },
];
const IA: StageInfo[] = [
  { ko: "짝별에서 물질 받기", en: "Accreting from a companion", dur: ["수백만 년", "millions of years"] },
  { ko: "찬드라세카르 한계에 다가감", en: "Approaching the Chandrasekhar limit", dur: ["≈ 100년 끓음", "≈ 100 yr simmering"] },
  { ko: "탄소 점화 · 열핵 폭주", en: "Carbon ignition · thermonuclear runaway", dur: ["≈ 1 초", "≈ 1 s"] },
  { ko: "폭발 — 남는 것 없음", en: "Explosion — nothing left", dur: ["≈ 10⁴ km/s", "≈ 10⁴ km/s"] },
  { ko: "Ni → Co → Fe 빛", en: "Ni → Co → Fe glow", dur: ["몇 달", "months"] },
];

// 양파 껍질 색 (바깥 → 안)
const SHELLS: Array<[string, string]> = [
  ["H", "#F5D76E"],
  ["He", "#F2A65A"],
  ["C", "#8BC34A"],
  ["O", "#4FC3F7"],
  ["Ne", "#BA68C8"],
  ["Si", "#90A4AE"],
  ["Fe", "#8D5A4A"],
];

/** 가장자리가 출렁이는 원 (분출물 손가락 — 레일리–테일러 불안정 흉내) */
function blob(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, wob: number, seed: number) {
  ctx.beginPath();
  const n = 72;
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    const k = 1 + wob * (0.5 * Math.sin(7 * a + seed) + 0.3 * Math.sin(13 * a + 2 * seed) + 0.2 * Math.sin(23 * a + 3.1 * seed));
    const px = x + Math.cos(a) * r * k;
    const py = y + Math.sin(a) * r * k;
    if (i) ctx.lineTo(px, py);
    else ctx.moveTo(px, py);
  }
  ctx.closePath();
}

const PLAY_S = 2.6; // 단계 하나 재생 시간 (s)

export default function Supernova({ p, set, interactive }: SubProps<SnP>): ReactElement {
  const s = useStage();
  const kind = p.kind === "Ia" ? "Ia" : "cc";
  const list = kind === "cc" ? CC : IA;
  const NS = list.length;
  const [playing, setPlaying] = useState(false);
  const [live, setLive] = useState<number | null>(null);
  const pos = Math.max(0, Math.min(NS - 0.001, live ?? p.pos));
  const posRef = useRef(pos);
  posRef.current = pos;
  const t = useRef(0);
  const stage = Math.floor(pos);
  const f = pos - stage;
  const mass = Math.max(8, Math.min(40, p.mass));
  const rem = remnantOf(mass);
  const mNi = kind === "Ia" ? 0.6 : 0.07;
  /** 폭발 뒤 날짜 (광도곡선 표시용) */
  const expl = kind === "cc" ? 10 : 3;
  const days = pos < expl ? -1 : ((pos - expl) / (NS - expl)) * 400;

  const draw = () => {
    const { w, h } = s;
    const ctx = fitCanvas(s.cv.current, w, h);
    if (!ctx) return;
    ctx.clearRect(0, 0, w, h);
    const wide = w >= 560;
    const aw = wide ? Math.round(w * 0.58) : w;
    const ah = wide ? h : Math.round(h * 0.62);
    const cx = aw / 2;
    const cy = ah / 2 + (wide ? 18 : 22);
    const R = Math.max(40, Math.min(aw * 0.36, ah * 0.36));
    if (kind === "cc") drawCC(ctx, cx, cy, R, aw);
    else drawIa(ctx, cx, cy, R, aw);
    // ── 광도곡선
    const gx = wide ? aw + 4 : 0;
    const gy = wide ? Math.max(66, h * 0.16) : ah + 4;
    const gw = wide ? w - aw - 6 : w;
    const gh = wide ? Math.min(260, h - gy - 4) : h - ah - 6;
    if (gw < 120 || gh < 60) return;
    const g = plotFrame(ctx, gx, gy, gw, gh, tr("일", "days"), "L");
    const L0 = 40;
    const L1 = 44;
    const X = (d: number) => g.x + (d / 400) * g.w;
    const Y = (L: number) => g.y + g.h - ((Math.log10(Math.max(1e39, L)) - L0) / (L1 - L0)) * g.h;
    ctx.strokeStyle = GRID;
    ctx.lineWidth = 1;
    for (let e = L0 + 1; e < L1; e++) {
      ctx.beginPath();
      ctx.moveTo(g.x, Y(10 ** e));
      ctx.lineTo(g.x + g.w, Y(10 ** e));
      ctx.stroke();
      uiText(ctx, `10${sup(e)}`, g.x - 3, Y(10 ** e), 9, MUTED, "right");
    }
    for (const d of [100, 200, 300]) uiText(ctx, String(d), X(d), g.y + g.h + 9, 9, MUTED, "center");
    // 방사성 가열 (점선)
    ctx.strokeStyle = ORANGE;
    ctx.setLineDash([4, 3]);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (let i = 0; i <= 120; i++) {
      const d = 1 + (399 * i) / 120;
      const y = Y(radioactiveL(d, mNi));
      if (i) ctx.lineTo(X(d), y);
      else ctx.moveTo(X(d), y);
    }
    ctx.stroke();
    ctx.setLineDash([]);
    // 관측 광도
    ctx.strokeStyle = ACCENT;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i <= 160; i++) {
      const d = 0.5 + (399.5 * i) / 160;
      const y = Y(lightCurve(kind === "Ia" ? "Ia" : "II", d, mNi));
      if (i) ctx.lineTo(X(d), y);
      else ctx.moveTo(X(d), y);
    }
    ctx.stroke();
    uiText(ctx, kind === "Ia" ? `Ia · ⁵⁶Ni ${mNi} M☉` : `II-P · ⁵⁶Ni ${mNi} M☉`, g.x + g.w - 2, g.y + 6, 10, INK, "right");
    uiText(ctx, tr("⁵⁶Co 붕괴", "⁵⁶Co decay"), X(300), Y(radioactiveL(300, mNi)) - 10, 9.5, ORANGE, "center");
    if (days >= 0) {
      const L = lightCurve(kind === "Ia" ? "Ia" : "II", Math.max(0.5, days), mNi);
      ctx.fillStyle = ORANGE;
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(X(days), Y(L), 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  };

  // ── 핵붕괴형
  const drawCC = (ctx: CanvasRenderingContext2D, cx: number, cy: number, R: number, aw: number) => {
    const tt = t.current;
    // 별 껍질 반지름 (보기용 — 실제로는 철 핵이 지구만 하고 별은 태양계만 하다)
    const shellR = (i: number) => R * (1 - i * 0.135);
    if (stage <= 5) {
      // 몇 번째 껍질까지 생겼나: 단계 s에서 s+1번째 재가 자란다
      const grown = stage + f;
      const giant = stage >= 1 ? 1 : f;
      const envR = R * (0.78 + 0.22 * giant);
      // 바깥 대기 (질량이 클수록 푸른빛 → 초거성은 붉게)
      glow(ctx, cx, cy, envR * 1.25, stage >= 1 ? "255,140,90" : "140,170,255", 0.25);
      for (let i = 0; i < SHELLS.length; i++) {
        let r = i === 0 ? envR : shellR(i) * (envR / R);
        if (i > 0) {
          const k = clamp01(grown - (i - 1));
          if (k <= 0) break;
          r *= ease(k);
        }
        const [, col] = SHELLS[i]!;
        const gr = ctx.createRadialGradient(cx - r * 0.2, cy - r * 0.2, r * 0.1, cx, cy, r);
        gr.addColorStop(0, i === 0 ? "#FFF6D8" : "#ffffff");
        gr.addColorStop(i === 0 ? 0.5 : 0.15, col);
        gr.addColorStop(1, col);
        ctx.fillStyle = gr;
        ctx.globalAlpha = i === 0 ? 0.9 : 0.95;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.strokeStyle = "rgba(17,24,39,0.18)";
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      // 껍질 이름 — 오른쪽에 줄 세워
      const shown = Math.min(SHELLS.length, Math.floor(grown) + 2);
      const lx = Math.min(aw - 18, cx + R + 26);
      for (let i = 0; i < shown; i++) {
        const r = i === 0 ? envR * 0.92 : shellR(i) * (envR / R) * ease(clamp01(grown - (i - 1))) * 0.8;
        if (i > 0 && r < 3) continue;
        const ly = cy - R * 0.75 + i * Math.min(20, R * 0.26);
        ctx.strokeStyle = "rgba(17,24,39,0.35)";
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(cx + r * 0.7, cy - r * 0.7);
        ctx.lineTo(lx - 12, ly);
        ctx.stroke();
        mathText(ctx, SHELLS[i]![0], lx, ly, 12.5, INK, "center", false);
      }
      // 핵 연소 반짝임
      const core = shellR(Math.min(6, stage + 1)) * (envR / R) * ease(clamp01(grown - stage));
      glow(ctx, cx, cy, Math.max(8, core * 0.8), "255,255,220", 0.5 + 0.2 * Math.sin(tt * 6));
      return;
    }
    // 철 핵 크게 보기 — 껍질은 바깥에 남아 있다(아직 모름)
    const coreR0 = R * 0.42;
    if (stage <= 9) {
      // 바깥 껍질들 (붕괴 동안 거의 그대로)
      for (let i = 2; i < 6; i++) {
        ctx.fillStyle = SHELLS[i]![1];
        ctx.globalAlpha = 0.35;
        ctx.beginPath();
        ctx.arc(cx, cy, R * (1 - (i - 2) * 0.13), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    if (stage === 6) {
      // 붕괴: 반지름이 빠르게 준다 + 안으로 화살
      const r = lerp(coreR0, coreR0 * 0.18, ease(f) ** 1.5);
      ctx.fillStyle = SHELLS[6]![1];
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.fillStyle = INK;
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        const r1 = coreR0 * 1.25;
        const r2 = r + 8;
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
        ctx.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
        ctx.stroke();
      }
      uiText(ctx, tr("철 핵 ≈ 1.4 M☉", "iron core ≈ 1.4 M☉"), cx, cy + coreR0 + 26, 11.5, INK, "center");
      return;
    }
    const nsR = coreR0 * 0.18;
    if (stage === 7) {
      // 중성자화: 철 → 중성자 (색이 회색으로) + νₑ 방출
      ctx.fillStyle = `rgb(${Math.round(lerp(141, 120, f))},${Math.round(lerp(90, 130, f))},${Math.round(lerp(74, 160, f))})`;
      ctx.beginPath();
      ctx.arc(cx, cy, nsR, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = NU;
      ctx.setLineDash([3, 3]);
      ctx.lineWidth = 1.2;
      for (let k = 0; k < 14; k++) {
        const a = k * 2.399;
        const r1 = nsR + ((tt * 140 + k * 23) % (R * 1.1));
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
        ctx.lineTo(cx + Math.cos(a) * (r1 + 10), cy + Math.sin(a) * (r1 + 10));
        ctx.stroke();
      }
      ctx.setLineDash([]);
      mathText(ctx, "νₑ", cx + R * 0.6, cy - R * 0.55, 13, NU, "center", false);
      return;
    }
    if (stage === 8 || stage === 9) {
      // 튕김: 충격파 고리가 밖으로 (8에서는 멈칫, 9에서 중성미자가 되살림)
      const ring = stage === 8 ? lerp(nsR, coreR0 * 0.9, ease(f)) : lerp(coreR0 * 0.9, R * 1.05, ease(f));
      glow(ctx, cx, cy, ring * 1.1, "255,200,120", stage === 8 ? 0.35 : 0.5);
      ctx.strokeStyle = ORANGE;
      ctx.lineWidth = 3;
      blob(ctx, cx, cy, ring, stage === 9 ? 0.06 : 0.02, 1.3);
      ctx.stroke();
      ctx.fillStyle = "#77839A";
      ctx.beginPath();
      ctx.arc(cx, cy, nsR, 0, Math.PI * 2);
      ctx.fill();
      if (stage === 9) {
        ctx.strokeStyle = NU;
        ctx.setLineDash([3, 3]);
        ctx.lineWidth = 1.2;
        for (let k = 0; k < 40; k++) {
          const a = k * 2.399;
          const r1 = nsR + ((tt * 220 + k * 17) % (R * 1.3));
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
          ctx.lineTo(cx + Math.cos(a) * (r1 + 9), cy + Math.sin(a) * (r1 + 9));
          ctx.stroke();
        }
        ctx.setLineDash([]);
        mathText(ctx, "ν", cx + R * 0.75, cy - R * 0.7, 14, NU, "center");
      }
      return;
    }
    // 10 폭발 · 11 남은 별
    const ex = stage === 10 ? ease(f) : 1;
    const rr = lerp(R * 0.95, R * 1.18, ex) * (stage === 11 ? 1 + 0.04 * f : 1);
    const fade = stage === 11 ? 0.55 - 0.3 * f : 1;
    glow(ctx, cx, cy, rr * 1.3, "255,220,150", (stage === 10 ? 0.8 * (1 - ex * 0.5) : 0.25) * fade);
    const layers: Array<[number, string, number]> = [
      [1, SHELLS[0]![1], 0.12],
      [0.82, SHELLS[1]![1], 0.16],
      [0.62, SHELLS[3]![1], 0.2],
      [0.42, SHELLS[5]![1], 0.24],
    ];
    for (const [k, col, wob] of layers) {
      ctx.fillStyle = col;
      ctx.globalAlpha = 0.55 * fade;
      blob(ctx, cx, cy, rr * k, wob * ex, k * 9);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    if (stage === 11) {
      // 성운 안쪽은 비어 간다 (부드럽게)
      const hole = ctx.createRadialGradient(cx, cy, 0, cx, cy, rr * 0.42);
      hole.addColorStop(0, "rgba(255,255,255,0.95)");
      hole.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = hole;
      ctx.beginPath();
      ctx.arc(cx, cy, rr * 0.42, 0, Math.PI * 2);
      ctx.fill();
      if (rem === "bh") {
        // 블랙홀: 검은 원 + 빛 고리
        glow(ctx, cx, cy, 34, "255,170,60", 0.5);
        ctx.strokeStyle = "rgba(255,170,60,0.9)";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.ellipse(cx, cy, 26, 8, -0.25, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = "#000";
        ctx.beginPath();
        ctx.arc(cx, cy, 12, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // 중성자별(펄서): 도는 빛줄기
        const a = tt * 3;
        ctx.fillStyle = "rgba(37,99,235,0.18)";
        for (const s2 of [0, Math.PI]) {
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.arc(cx, cy, rr * 0.9, a + s2 - 0.12, a + s2 + 0.12);
          ctx.closePath();
          ctx.fill();
        }
        glow(ctx, cx, cy, 16, "120,160,255", 0.8);
        ctx.fillStyle = "#3B5BDB";
        ctx.beginPath();
        ctx.arc(cx, cy, 5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  };

  // ── Ia형
  const drawIa = (ctx: CanvasRenderingContext2D, cx: number, cy: number, R: number, aw: number) => {
    const tt = t.current;
    if (stage <= 1) {
      // 짝별(적색 거성) → 흐름 → 강착 원반 → 백색 왜성
      const gx = cx - R * 0.55;
      const wx = cx + R * 0.6;
      const gR = R * 0.55;
      glow(ctx, gx, cy, gR * 1.4, "255,130,90", 0.3);
      const gr = ctx.createRadialGradient(gx - gR * 0.3, cy - gR * 0.3, 4, gx, cy, gR);
      gr.addColorStop(0, "#FFD3B0");
      gr.addColorStop(1, "#E0674A");
      ctx.fillStyle = gr;
      ctx.beginPath();
      // 로슈 엽: 백색 왜성 쪽으로 늘어난 모양
      ctx.ellipse(gx + gR * 0.08, cy, gR * 1.08, gR, 0, 0, Math.PI * 2);
      ctx.fill();
      // 흐름
      ctx.strokeStyle = "rgba(224,103,74,0.6)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(gx + gR * 1.12, cy);
      ctx.quadraticCurveTo(wx - R * 0.15, cy - R * 0.25, wx - R * 0.05, cy - R * 0.08);
      ctx.stroke();
      // 강착 원반
      const spin = tt * 1.5;
      for (let k = 0; k < 3; k++) {
        ctx.strokeStyle = `rgba(242,166,90,${0.5 - k * 0.12})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(wx, cy, R * (0.22 + k * 0.06), R * (0.06 + k * 0.015), 0, spin + k, spin + k + Math.PI * 1.5);
        ctx.stroke();
      }
      // 백색 왜성: 무거울수록 작다 (R ∝ M^{−1/3}, M_Ch에 가까우면 급히 줄어듦)
      const M = stage === 0 ? lerp(1.0, 1.3, f) : lerp(1.3, 1.38, f);
      const wr = Math.max(4, 11 * Math.cbrt(1 / M) * Math.sqrt(Math.max(0.05, 1 - (M / 1.44) ** (4 / 3))) * 1.4);
      glow(ctx, wx, cy, wr * 3, "200,220,255", 0.6);
      ctx.fillStyle = "#F4F7FF";
      ctx.strokeStyle = "#9AA9C7";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(wx, cy, wr, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      uiText(ctx, `${fix(M, 2)} M☉`, wx, cy + wr + 22, 11.5, INK, "center");
      if (stage === 1 && f > 0.5) glow(ctx, wx, cy, wr, "255,190,80", (f - 0.5) * 1.6);
      return;
    }
    if (stage === 2) {
      // 열핵 불꽃: 가운데에서 거품처럼 번지는 불길
      const wr = R * 0.5;
      ctx.fillStyle = "#E8EEFA";
      ctx.beginPath();
      ctx.arc(cx, cy, wr, 0, Math.PI * 2);
      ctx.fill();
      const fr = wr * ease(f);
      ctx.fillStyle = "rgba(226,115,63,0.85)";
      blob(ctx, cx, cy, fr, 0.25, tt * 2);
      ctx.fill();
      glow(ctx, cx, cy, fr * 1.2, "255,230,120", 0.6);
      uiText(ctx, "C + O → ⁵⁶Ni", cx, cy + wr + 18, 12, INK, "center");
      return;
    }
    // 3 폭발 · 4 빛: 분출물 색이 Ni(주황) → Co(분홍) → Fe(갈색)
    const ex = stage === 3 ? ease(f) : 1;
    const rr = lerp(R * 0.5, R * 0.95, ex) * (stage === 4 ? 1 + 0.08 * f : 1);
    const d = Math.max(0, days);
    const [ni, co, fe] = bateman(d);
    glow(ctx, cx, cy, rr * 1.4, "255,220,150", stage === 3 ? 0.8 : 0.3 + 0.3 * (ni + co));
    const col = `rgb(${Math.round(226 * ni + 214 * co + 141 * fe)},${Math.round(115 * ni + 96 * co + 90 * fe)},${Math.round(63 * ni + 140 * co + 74 * fe)})`;
    const eg = ctx.createRadialGradient(cx, cy, rr * 0.1, cx, cy, rr * 1.1);
    eg.addColorStop(0, "rgba(255,240,200,0.95)");
    eg.addColorStop(0.55, col);
    eg.addColorStop(1, col);
    ctx.fillStyle = eg;
    ctx.globalAlpha = 0.8;
    blob(ctx, cx, cy, rr, 0.12 * ex, 4.2);
    ctx.fill();
    ctx.globalAlpha = 1;
    if (stage === 4) {
      // 조성 막대 Ni · Co · Fe
      const bw = Math.min(aw - 40, 220);
      const bx = cx - bw / 2;
      const by = cy + rr + 14;
      const parts: Array<[string, number, string]> = [
        ["⁵⁶Ni", ni, "#E2733F"],
        ["⁵⁶Co", co, "#D6608C"],
        ["⁵⁶Fe", fe, "#8D5A4A"],
      ];
      let x = bx;
      for (const [name, v, c] of parts) {
        ctx.fillStyle = c;
        ctx.fillRect(x, by, bw * v, 10);
        if (bw * v > 34) uiText(ctx, name, x + (bw * v) / 2, by + 20, 10, INK, "center");
        x += bw * v;
      }
    }
  };

  useEffect(draw);
  useLoop(s.w > 0, (dt) => {
    t.current += dt;
    if (playing) {
      const np = posRef.current + dt / PLAY_S;
      if (np >= NS - 0.001) {
        setPlaying(false);
        setLive(null);
        set({ pos: NS - 0.001 }, true, tr("초신성 시간", "Supernova time"));
      } else setLive(np);
    }
    draw();
  });

  const stop = () => {
    if (!playing) return;
    setPlaying(false);
    const v = posRef.current;
    setLive(null);
    set({ pos: v }, true, tr("초신성 시간", "Supernova time"));
  };
  const jump = (dir: number) => {
    setPlaying(false);
    setLive(null);
    const np = Math.max(0, Math.min(NS - 0.001, Math.floor(posRef.current) + dir));
    set({ pos: np }, true, tr("초신성 단계", "Supernova stage"));
  };
  const info = list[stage]!;
  const narrow = s.w > 0 && s.w < 520;
  let detail: string;
  if (kind === "cc") {
    if (stage <= 5) {
      const b = BURN_STAGES[stage]!;
      detail = `${b.fuel} → ${b.ash} · T ≈ ${fix(b.T, 2)} GK`;
    } else if (stage === 6) detail = `${tr("찬드라세카르 질량", "Chandrasekhar mass")} 5.83/μₑ² ≈ ${fix(chandrasekhar(2), 2)} M☉`;
    else if (stage === 7) detail = tr("전자가 양성자에 잡힌다", "electrons captured by protons");
    else if (stage === 8) detail = `ρ ≈ 2.7×10¹⁴ g/cm³`;
    else if (stage === 9) detail = tr("에너지 99% ≈ 3×10⁴⁶ J 를 ν가", "ν carry 99% ≈ 3×10⁴⁶ J");
    else if (stage === 10) detail = `≈ 10⁴⁴ J ${tr("운동 에너지", "kinetic")}`;
    else
      detail =
        rem === "bh"
          ? `${tr("블랙홀", "black hole")} ≈ ${fix(remnantMass(mass), 0)} M☉ · rₛ ≈ ${fix(schwarzschildKm(remnantMass(mass)), 0)} km`
          : `${tr("중성자별", "neutron star")} ≈ ${fix(remnantMass(mass), 1)} M☉ · r ≈ 12 km`;
  } else {
    if (stage <= 1) detail = `${tr("한계", "limit")} M ≈ ${fix(chandrasekhar(2), 2)} M☉`;
    else if (stage === 2) detail = tr("탄소 핵융합이 폭주", "carbon fusion runs away");
    else if (stage === 3) detail = `≈ 0.6 M☉ ⁵⁶Ni`;
    else detail = `⁵⁶Ni 6.1 d → ⁵⁶Co 77.2 d → ⁵⁶Fe`;
  }
  return (
    <>
      <Stage s={s}>
        <div style={readout}>
          <div>
            {stage + 1}/{NS} · {tr(info.ko, info.en)}
          </div>
          <div style={{ color: MUTED }}>{tr(info.dur[0], info.dur[1])}</div>
          <div style={{ color: ACCENT }}>{detail}</div>
          {days >= 0 && <div style={{ color: ORANGE }}>{fix(days, 0)} {tr("일", "days")}</div>}
        </div>
      </Stage>
      <div style={controls}>
        <div style={bar}>
          <button
            type="button"
            style={chip(playing)}
            disabled={!interactive}
            onClick={() => {
              if (playing) stop();
              else {
                if (pos >= NS - 0.01) set({ pos: 0 }, false, "");
                setPlaying(true);
              }
            }}
            aria-label={playing ? tr("멈춤", "Pause") : tr("재생", "Play")}
          >
            {playing ? <Pause size={14} /> : <Play size={14} />}
          </button>
          <button type="button" style={chip(false)} disabled={!interactive} onClick={() => jump(-1)} aria-label={tr("이전 단계", "Previous stage")}>
            <ChevronLeft size={14} />
          </button>
          <button type="button" style={chip(false)} disabled={!interactive} onClick={() => jump(1)} aria-label={tr("다음 단계", "Next stage")}>
            <ChevronRight size={14} />
          </button>
          <button type="button" style={chip(kind === "cc")} aria-pressed={kind === "cc"} disabled={!interactive} onClick={() => kind !== "cc" && (setPlaying(false), setLive(null), set({ kind: "cc", pos: 0 }, true, tr("초신성 종류", "Supernova type")))}>
            {tr("핵붕괴 (II형)", "Core collapse (II)")}
          </button>
          <button type="button" style={chip(kind === "Ia")} aria-pressed={kind === "Ia"} disabled={!interactive} onClick={() => kind !== "Ia" && (setPlaying(false), setLive(null), set({ kind: "Ia", pos: 0 }, true, tr("초신성 종류", "Supernova type")))}>
            {tr("Ia형 (백색 왜성)", "Type Ia (white dwarf)")}
          </button>
        </div>
        {interactive && (
          <div style={sliders(kind === "cc" && !narrow ? 2 : 1)}>
            <Slider
              label="t"
              name={tr("시간 띠", "Timeline")}
              value={pos}
              min={0}
              max={NS - 0.001}
              step={0.01}
              show={`${stage + 1}/${NS}`}
              onSlide={(v, d) => {
                setPlaying(false);
                setLive(d ? null : v);
                if (d) set({ pos: v }, true, tr("초신성 시간", "Supernova time"));
              }}
            />
            {kind === "cc" && <Slider label="M" name={tr("처음 별 질량", "Initial star mass")} value={mass} min={8} max={40} step={0.5} show={`${fix(mass, 0)} M☉`} onSlide={(v, d) => set({ mass: v }, d, tr("별 질량", "Star mass"))} />}
          </div>
        )}
        <Note style={{ margin: 0 }}>
          {kind === "cc"
            ? tr(
                `무거운 별은 가벼운 원소부터 차례로 태워 양파처럼 층을 쌓아요(시간은 25 M☉ 별 기준). 철은 핵자당 결합 에너지가 가장 커서 더 태워도 에너지가 안 나와요 — 철 핵이 전자 축퇴압으로 버틸 수 있는 한계(찬드라세카르 질량)를 넘으면 무너져요. 처음 질량 ${fix(mass, 0)} M☉ → ${rem === "bh" ? "블랙홀" : "중성자별"} (약 20–25 M☉ 위는 대체로 블랙홀, 실제로는 섞여 있어요). 광도곡선의 평평한 부분은 수소 재결합, 꼬리는 ⁵⁶Co 붕괴(77일마다 반)예요.`,
                `A massive star burns ever-heavier fuels in an onion of shells (times for a 25 M☉ star). Iron has the highest binding energy per nucleon, so burning it releases nothing — once the iron core passes the limit electron degeneracy can hold (the Chandrasekhar mass) it collapses. Initial mass ${fix(mass, 0)} M☉ → ${rem === "bh" ? "black hole" : "neutron star"} (above ~20–25 M☉ usually a black hole; reality is patchy). The light-curve plateau is hydrogen recombination; the tail is ⁵⁶Co decay (halving every 77 days).`,
              )
            : tr(
                "탄소·산소 백색 왜성이 짝별에서 물질을 받아 찬드라세카르 질량 가까이 가면 중심에서 탄소가 점화되고, 1초 만에 별 전체가 타서 산산조각 나요(남는 것 없음). 빛은 새로 만든 ⁵⁶Ni → ⁵⁶Co → ⁵⁶Fe 붕괴에서 나와요. 밝기가 거의 일정해서 우주 거리를 재는 '표준 촛불'로 써요.",
                "A carbon–oxygen white dwarf accreting from a companion nears the Chandrasekhar mass; carbon ignites in the centre and within a second the whole star burns and is blown apart (no remnant). The light comes from freshly made ⁵⁶Ni → ⁵⁶Co → ⁵⁶Fe decay. Their nearly uniform peak brightness makes them 'standard candles' for measuring cosmic distances.",
              )}
        </Note>
      </div>
    </>
  );
}

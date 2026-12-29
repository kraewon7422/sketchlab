import { Pause, Play, RotateCcw, Zap } from "lucide-react";
import { useEffect, useMemo, useReducer, useRef, useState, type PointerEvent as RPointerEvent, type ReactElement } from "react";
import { tr } from "../../../i18n";
import { Note } from "../../notes";
import { Slider } from "../../../render/figureKit";
import { ACCENT, bar, fitCanvas, fix, GRID, local, MUTED, NEG, ORANGE, plotFrame, POS, readout, sci, sliders, uiText, useLoop } from "../engines/b-kit";
import { fates, FISSION_TOTAL, kEff, MEV_J, sampleFate, sampleNu, type FateKind } from "../engines/b-nuclear";
import { clamp01, drawNucleus, GAMMA, glow, nucleusR, sup, wavy } from "./b-nuc-kit";
import { chip, controls, Stage, useStage, type SubProps } from "./b-quantum-kit";

/**
 * 핵분열 연쇄 반응 — 중성자 하나하나가 확률(단면적)대로 운명을 맞는다:
 *   U-235를 쪼갬(→ Ba-141 + Kr-92 + 중성자 2–3개 + ≈200 MeV) · U-238/U-235에 잡힘 · 제어봉에 흡수 · 밖으로 샘.
 *   감속재(물)가 있으면 중성자가 물 분자와 부딪혀 느려진(열중성자) 뒤 흡수된다.
 *   세대마다 태어난 중성자 수를 세어 k = N(g+1)/N(g) 를 잰다. 넘치면 러시안 룰렛(반을 버리고 무게 ×2)으로 개수만 줄인다.
 */

export interface FissionP {
  /** U-235 농축도 (비율) */
  enrich: number;
  moderator: boolean;
  /** 제어봉 삽입 0~1 */
  rods: number;
}
export const FISSION0: FissionP = { enrich: 0.04, moderator: true, rods: 0.2 };

const E_MIN = 0.0072;
const E_MAX = 0.93;
/** 슬라이더 0~1 ↔ 농축도 (로그 눈금) */
const toEnrich = (u: number) => E_MIN * Math.pow(E_MAX / E_MIN, u);
const fromEnrich = (e: number) => Math.log(e / E_MIN) / Math.log(E_MAX / E_MIN);

const CAP = 260; // 화면에 동시에 그리는 중성자 수 한도
const SPACING = 34; // 핵 사이 간격 (px)
const BALL = 0.72; // 핵자 공 반지름 (px) → U 핵 반지름 ≈ 11 px
const ROD_W = 12;

interface Nuc {
  x: number;
  y: number;
  /** 1 = U-235, 0 = U-238 */
  fissile: 0 | 1;
  /** 쪼개진 뒤 다시 채워질 때까지 남은 시간 (s), 0이면 있음 */
  gone: number;
  /** 포획 깜빡임 */
  flash: number;
}
interface Neutron {
  /** 지나갈 꺾은선 (px) */
  px: number[];
  py: number[];
  /** 구간마다 속도 (px/s) */
  sp: number[];
  seg: number;
  /** 구간 안 진행 (px) */
  d: number;
  x: number;
  y: number;
  fate: FateKind;
  target: number; // 핵 번호 (−1 없음)
  gen: number;
}
interface Frag {
  x: number;
  y: number;
  vx: number;
  vy: number;
  t: number;
  Z: number;
  N: number;
}
interface Flash {
  x: number;
  y: number;
  t: number;
  kind: "fission" | "capture" | "rod";
}

export default function Fission({ p, set, interactive }: SubProps<FissionP>): ReactElement {
  const s = useStage();
  const [playing, setPlaying] = useState(true);
  const [, tick] = useReducer((x: number) => x + 1, 0);
  const pr = useRef(p);
  pr.current = p;
  const F = useMemo(() => fates(p), [p]);
  const k = useMemo(() => kEff(p), [p]);
  const Fr = useRef(F);
  Fr.current = F;

  const sim = useRef({
    nuc: [] as Nuc[],
    n: [] as Neutron[],
    frags: [] as Frag[],
    flashes: [] as Flash[],
    /** 세대별 태어난 수 (실제 = 그림 × 무게) */
    births: [] as number[],
    /** 세대별 아직 살아 있는 그림 중성자 수 */
    alive: [] as number[],
    w: 1,
    fissions: 0,
    t: 0,
    layout: "",
  });

  /** 핵 배치 (상자 크기·농축도가 바뀌면 다시) — 그림 비율은 낮은 농축도를 보이게 조금 키운다 */
  const visFrac = (e: number) => Math.min(0.9, 0.08 + 0.9 * e);
  const area = () => {
    const { w, h } = s;
    const wide = w >= 560;
    const aw = wide ? Math.round(w * 0.6) : w;
    const ah = wide ? h : Math.max(140, h - 120);
    return { x: 0, y: 0, w: aw, h: ah, wide };
  };
  const layoutNuclei = () => {
    const S = sim.current;
    const A = area();
    const key = `${A.w}x${A.h}`;
    const f = visFrac(pr.current.enrich);
    if (S.layout !== key) {
      S.nuc = [];
      const cols = Math.max(3, Math.floor((A.w - 24) / SPACING));
      const rows = Math.max(3, Math.floor((A.h - 24) / (SPACING * 0.87)));
      const ox = (A.w - (cols - 1) * SPACING) / 2;
      const oy = (A.h - (rows - 1) * SPACING * 0.87) / 2;
      for (let r = 0; r < rows; r++)
        for (let c = 0; c < cols - (r % 2); c++) S.nuc.push({ x: ox + c * SPACING + (r % 2 ? SPACING / 2 : 0), y: oy + r * SPACING * 0.87, fissile: 0, gone: 0, flash: 0 });
      S.layout = key;
    }
    // 고르게 섞인 U-235 자리 (결정적: 번호 해시)
    S.nuc.forEach((nu, i) => {
      const hsh = ((i * 2654435761) >>> 0) / 4294967296;
      nu.fissile = hsh < f ? 1 : 0;
    });
  };

  const rodXs = (w: number) => {
    const n = w >= 420 ? 4 : 3;
    return Array.from({ length: n }, (_, i) => ((i + 1) * w) / (n + 1));
  };

  /** 가까운 후보 중 하나 (멀수록 덜 뽑힘). 비어 있는 자리만 남았으면 그 자리도 (새 연료로 본다) — 그림이 확률을 바꾸지 않게 */
  const pickNucleus = (x: number, y: number, fissile: 0 | 1, any = false): number => {
    const S = sim.current;
    let best = -1;
    let bs = Infinity;
    for (let i = 0; i < S.nuc.length; i++) {
      const nu = S.nuc[i]!;
      if (nu.fissile !== fissile || (!any && nu.gone > 0)) continue;
      const d = Math.hypot(nu.x - x, nu.y - y);
      if (d < 8) continue;
      const score = d * (0.6 + Math.random() * 0.9);
      if (score < bs) {
        bs = score;
        best = i;
      }
    }
    return best < 0 && !any ? pickNucleus(x, y, fissile, true) : best;
  };

  /** 중성자 하나 태우기 — 운명을 먼저 뽑고 길을 만든다 */
  const spawn = (x: number, y: number, gen: number) => {
    const S = sim.current;
    const A = area();
    const q = pr.current;
    let fate = sampleFate(Fr.current, Math.random());
    let target = -1;
    let tx: number;
    let ty: number;
    if (fate === "fission" || fate === "c235") {
      target = pickNucleus(x, y, 1);
      if (target < 0) fate = "other";
    } else if (fate === "c238") {
      target = pickNucleus(x, y, 0);
      if (target < 0) fate = "other";
    }
    if (target >= 0) {
      tx = S.nuc[target]!.x;
      ty = S.nuc[target]!.y;
    } else if (fate === "rod") {
      const xs = rodXs(A.w);
      const rx = xs.reduce((a, b) => (Math.abs(b - x) < Math.abs(a - x) ? b : a), xs[0]!);
      tx = rx;
      ty = Math.random() * Math.max(10, q.rods * A.h);
    } else if (fate === "leak") {
      const a = Math.random() * Math.PI * 2;
      const L = A.w + A.h;
      tx = x + Math.cos(a) * L;
      ty = y + Math.sin(a) * L;
    } else {
      const a = Math.random() * Math.PI * 2;
      const r = 30 + Math.random() * 70;
      tx = Math.max(6, Math.min(A.w - 6, x + Math.cos(a) * r));
      ty = Math.max(6, Math.min(A.h - 6, y + Math.sin(a) * r));
    }
    const px = [x];
    const py = [y];
    const sp: number[] = [];
    const FAST = 260;
    const SLOW = 70;
    if (q.moderator && fate !== "leak") {
      // 물 분자와 몇 번 부딪히며 느려진다 (꺾은선), 마지막 구간은 열중성자 속력
      const hops = 3 + Math.floor(Math.random() * 3);
      for (let i = 1; i <= hops; i++) {
        const f = i / (hops + 1);
        const jx = (Math.random() - 0.5) * 70 * (1 - f);
        const jy = (Math.random() - 0.5) * 70 * (1 - f);
        const cx = x + (tx - x) * f + jx;
        const cy = y + (ty - y) * f + jy;
        px.push(cx);
        py.push(cy);
        sp.push(FAST * Math.pow(0.55, i - 1) + SLOW);
      }
      sp.push(SLOW);
    } else sp.push(fate === "leak" && q.moderator ? FAST * 0.6 : FAST);
    px.push(tx);
    py.push(ty);
    S.n.push({ px, py, sp, seg: 0, d: 0, x, y, fate, target, gen });
    S.alive[gen] = (S.alive[gen] ?? 0) + 1;
    S.births[gen] = (S.births[gen] ?? 0) + S.w;
  };

  const restart = (fire = 16) => {
    const S = sim.current;
    S.n = [];
    S.frags = [];
    S.flashes = [];
    S.births = [];
    S.alive = [];
    S.w = 1;
    S.fissions = 0;
    for (const nu of S.nuc) {
      nu.gone = 0;
      nu.flash = 0;
    }
    const A = area();
    for (let i = 0; i < fire; i++) spawn(A.w / 2 + (Math.random() - 0.5) * 30, A.h / 2 + (Math.random() - 0.5) * 30, 0);
  };

  // 크기가 잡히면 배치하고 시작
  useEffect(() => {
    if (s.w <= 0 || s.h <= 0) return;
    const fresh = sim.current.layout === "";
    layoutNuclei();
    if (fresh) restart();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.w, s.h, p.enrich]);

  const end = (nn: Neutron) => {
    const S = sim.current;
    S.alive[nn.gen] = Math.max(0, (S.alive[nn.gen] ?? 1) - 1);
    if (nn.fate === "fission" && nn.target >= 0) {
      // 먼저 쪼개져 빈 자리여도 그대로 핵분열로 센다 (운명은 태어날 때 확률로 정했다)
      const nu = S.nuc[nn.target]!;
      nu.gone = 5 + Math.random() * 3;
      S.fissions += S.w;
      const a = Math.random() * Math.PI;
      const v = 55;
      // 그림 수 한도 (초임계에서 프레임이 무거워지지 않게) — 세는 것은 그대로
      if (S.frags.length < 90) {
        S.frags.push({ x: nu.x, y: nu.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, Z: 56, N: 85 });
        S.frags.push({ x: nu.x, y: nu.y, vx: -Math.cos(a) * v * 1.4, vy: -Math.sin(a) * v * 1.4, t: 0, Z: 36, N: 56 });
      }
      if (S.flashes.length < 60) S.flashes.push({ x: nu.x, y: nu.y, t: 0, kind: "fission" });
      const kids = sampleNu(Fr.current.nu, Math.random());
      for (let i = 0; i < kids; i++) spawn(nu.x, nu.y, nn.gen + 1);
    } else if (nn.target >= 0) {
      S.nuc[nn.target]!.flash = 1;
      if (S.flashes.length < 60) S.flashes.push({ x: nn.x, y: nn.y, t: 0, kind: "capture" });
    } else if (S.flashes.length < 60 && (nn.fate === "rod" || nn.fate === "other")) S.flashes.push({ x: nn.x, y: nn.y, t: 0, kind: nn.fate === "rod" ? "rod" : "capture" });
    return true;
  };

  const step = (dt: number) => {
    const S = sim.current;
    S.t += dt;
    for (const nu of S.nuc) {
      if (nu.gone > 0) nu.gone = Math.max(0, nu.gone - dt);
      if (nu.flash > 0) nu.flash = Math.max(0, nu.flash - dt * 1.5);
    }
    const A = area();
    const keep: Neutron[] = [];
    // 그대로 돌리면 사라질 수 있게 배열을 바꾸는 동안 새로 태어난 것은 S.n 끝에 붙는다
    const list = S.n;
    S.n = [];
    for (const nn of list) {
      let move = nn.sp[nn.seg]! * dt;
      let done = false;
      while (move > 0) {
        const x0 = nn.px[nn.seg]!;
        const y0 = nn.py[nn.seg]!;
        const x1 = nn.px[nn.seg + 1]!;
        const y1 = nn.py[nn.seg + 1]!;
        const L = Math.hypot(x1 - x0, y1 - y0);
        if (nn.d + move < L) {
          nn.d += move;
          const f = nn.d / L;
          nn.x = x0 + (x1 - x0) * f;
          nn.y = y0 + (y1 - y0) * f;
          move = 0;
        } else {
          move -= L - nn.d;
          nn.seg++;
          nn.d = 0;
          nn.x = x1;
          nn.y = y1;
          if (nn.seg >= nn.px.length - 1) {
            done = true;
            break;
          }
        }
      }
      if (nn.fate === "leak" && (nn.x < -10 || nn.y < -10 || nn.x > A.w + 10 || nn.y > A.h + 10)) {
        S.alive[nn.gen] = Math.max(0, (S.alive[nn.gen] ?? 1) - 1);
        continue;
      }
      if (done) {
        if (!end(nn)) keep.push(nn);
      } else keep.push(nn);
    }
    S.n = keep.concat(S.n);
    // 러시안 룰렛: 너무 많으면 반만 남기고 무게 ×2 (평균은 그대로)
    while (S.n.length > CAP) {
      const k2: Neutron[] = [];
      for (const nn of S.n) {
        if (Math.random() < 0.5) k2.push(nn);
        else S.alive[nn.gen] = Math.max(0, (S.alive[nn.gen] ?? 1) - 1);
      }
      S.n = k2;
      S.w *= 2;
    }
    for (const f of S.frags) {
      f.t += dt;
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.vx *= 1 - dt * 1.2;
      f.vy *= 1 - dt * 1.2;
    }
    S.frags = S.frags.filter((f) => f.t < 1.4);
    for (const fl of S.flashes) fl.t += dt;
    S.flashes = S.flashes.filter((fl) => fl.t < 0.9);
  };

  const draw = () => {
    const { w, h } = s;
    const ctx = fitCanvas(s.cv.current, w, h);
    if (!ctx) return;
    const S = sim.current;
    const A = area();
    ctx.clearRect(0, 0, w, h);
    // 감속재 (물)
    if (p.moderator) {
      ctx.fillStyle = "rgba(47,109,181,0.07)";
      ctx.beginPath();
      ctx.roundRect(2, 2, A.w - 4, A.h - 4, 10);
      ctx.fill();
    } else {
      ctx.strokeStyle = GRID;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.roundRect(2, 2, A.w - 4, A.h - 4, 10);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    // 핵
    for (const nu of S.nuc) {
      if (nu.gone > 0) {
        // 새 연료가 차오르는 중 — 옅은 테두리
        const back = clamp01(1 - nu.gone / 1.2);
        if (back > 0) drawNucleus(ctx, 92, nu.fissile ? 143 : 146, nu.x, nu.y, BALL, back * 0.8);
        continue;
      }
      if (nu.flash > 0) glow(ctx, nu.x, nu.y, 16, nu.fissile ? "226,115,63" : "47,109,181", nu.flash * 0.6);
      if (nu.fissile) glow(ctx, nu.x, nu.y, 14, "226,115,63", 0.22);
      drawNucleus(ctx, 92, nu.fissile ? 143 : 146, nu.x, nu.y, BALL, nu.fissile ? 1 : 0.32);
    }
    // 제어봉
    const depth = p.rods * A.h;
    if (depth > 1) {
      for (const rx of rodXs(A.w)) {
        const g = ctx.createLinearGradient(rx - ROD_W / 2, 0, rx + ROD_W / 2, 0);
        g.addColorStop(0, "#3F4652");
        g.addColorStop(0.45, "#8C95A3");
        g.addColorStop(1, "#3F4652");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.roundRect(rx - ROD_W / 2, -4, ROD_W, depth + 4, [0, 0, 4, 4]);
        ctx.fill();
      }
    }
    // 섬광 · 조각
    for (const fl of S.flashes) {
      const a = 1 - fl.t / 0.9;
      if (fl.kind === "fission") {
        glow(ctx, fl.x, fl.y, 10 + fl.t * 60, "255,190,80", a * 0.85);
        ctx.strokeStyle = `rgba(226,115,63,${a * 0.7})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(fl.x, fl.y, 6 + fl.t * 46, 0, Math.PI * 2);
        ctx.stroke();
        if (fl.t < 0.45) for (let j = 0; j < 2; j++) {
          const an = (fl.x * 7 + fl.y * 3 + j * 2.4) % (Math.PI * 2);
          const r0 = 6 + fl.t * 90;
          wavy(ctx, fl.x + Math.cos(an) * r0, fl.y + Math.sin(an) * r0, fl.x + Math.cos(an) * (r0 + 22), fl.y + Math.sin(an) * (r0 + 22), GAMMA, 6, 2.2, 0, 1.2);
        }
      } else glow(ctx, fl.x, fl.y, 9, fl.kind === "rod" ? "63,70,82" : "47,109,181", a * 0.5);
    }
    for (const f of S.frags) {
      const a = clamp01(1.4 - f.t) * 0.95;
      drawNucleus(ctx, f.Z, f.N, f.x, f.y, BALL * 1.1, a);
      if (S.n.length < 30 && f.t < 1) uiText(ctx, f.Z === 56 ? "Ba" : "Kr", f.x, f.y - nucleusR(f.Z + f.N, BALL * 1.1) - 7, 10, `rgba(17,24,39,${a})`, "center");
    }
    // 중성자: 빠름 = 주황 꼬리, 느림(열) = 파랑 점
    for (const nn of S.n) {
      const fast = nn.sp[nn.seg]! > 150;
      if (fast) {
        const x0 = nn.px[nn.seg]!;
        const y0 = nn.py[nn.seg]!;
        const L = Math.hypot(nn.x - x0, nn.y - y0) || 1;
        const tl = Math.min(14, L);
        ctx.strokeStyle = "rgba(226,115,63,0.55)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(nn.x - ((nn.x - x0) / L) * tl, nn.y - ((nn.y - y0) / L) * tl);
        ctx.lineTo(nn.x, nn.y);
        ctx.stroke();
      }
      ctx.fillStyle = fast ? "#9A3412" : NEG;
      ctx.beginPath();
      ctx.arc(nn.x, nn.y, fast ? 2.6 : 2.8, 0, Math.PI * 2);
      ctx.fill();
    }
    // ── 세대 그래프 (log N)
    const gx = A.wide ? A.w + 6 : 0;
    const gy = A.wide ? 70 : A.h + 6;
    const gw = A.wide ? w - A.w - 8 : w;
    const gh = A.wide ? Math.min(260, h - 80) : h - A.h - 8;
    if (gw > 120 && gh > 70) {
      const g = plotFrame(ctx, gx, gy, gw, gh, tr("세대", "generation"), "N");
      const B = S.births;
      const G = Math.max(12, B.length);
      const g0 = Math.max(0, B.length - 30);
      const span = Math.max(12, Math.min(30, G - g0));
      let lmax = 1;
      for (let i = g0; i < B.length; i++) lmax = Math.max(lmax, Math.log10(Math.max(1, B[i]!)));
      const top = Math.max(2, Math.ceil(lmax + 0.3));
      const bw = g.w / span;
      for (let i = g0; i < B.length; i++) {
        const v = Math.log10(Math.max(1, B[i]!)) / top;
        const x = g.x + (i - g0) * bw;
        const live = (S.alive[i] ?? 0) > 0;
        ctx.fillStyle = live ? "rgba(37,99,235,0.35)" : ACCENT;
        ctx.fillRect(x + 1, g.y + g.h * (1 - v), Math.max(1, bw - 2), g.h * v);
      }
      for (let e = 0; e < top; e += top > 6 ? 2 : 1) uiText(ctx, e === 0 ? "1" : `10${sup(e)}`, g.x - 4, g.y + g.h * (1 - e / top), 9, MUTED, "right");
      uiText(ctx, String(g0), g.x, g.y + g.h + 9, 9, MUTED, "left");
    }
  };

  useEffect(draw);
  let frame = 0;
  useLoop(playing && s.w > 0, (dt) => {
    step(dt);
    draw();
    if (++frame % 10 === 0) tick();
  });

  // 클릭 = 중성자 하나 쏘기
  const onDown = (e: RPointerEvent<HTMLCanvasElement>) => {
    if (!interactive) return;
    const q = local(e);
    const A = area();
    if (q.x > A.w || q.y > A.h) return;
    const S = sim.current;
    if (S.n.length === 0) {
      S.births = [];
      S.alive = [];
      S.w = 1;
    }
    let g = 0;
    while ((S.alive[g] ?? 0) === 0 && g < S.births.length - 1) g++;
    spawn(q.x, q.y, S.n.length ? g : 0);
    if (!playing) setPlaying(true);
  };

  const S = sim.current;
  // 잰 k: 끝난 세대끼리 비율
  const B = S.births;
  let lastDone = -1;
  for (let i = 0; i < B.length; i++) if ((S.alive[i] ?? 0) === 0 && i < B.length - 1) lastDone = i;
  let measured = NaN;
  if (lastDone >= 1) {
    // 최근 8세대: (자식 합) ÷ (부모 합) — 한 세대 비율보다 덜 출렁인다
    const a = Math.max(0, lastDone - 8);
    let par = 0;
    let kid = 0;
    for (let i = a; i < lastDone; i++) {
      par += B[i]!;
      kid += B[i + 1]!;
    }
    if (par >= 30) measured = kid / par;
  }
  const state = k < 0.985 ? "sub" : k > 1.015 ? "super" : "crit";
  const stCol = state === "sub" ? NEG : state === "super" ? POS : "#15803D";
  const energyJ = S.fissions * FISSION_TOTAL * MEV_J;
  const dead = S.n.length === 0;
  const narrow = s.w > 0 && s.w < 520;
  return (
    <>
      <Stage s={s} interactive={interactive} onPointerDown={onDown}>
        <div style={{ ...readout, ...(s.w >= 560 ? { left: "auto", right: 6, maxWidth: "39%" } : null) }}>
          <div>
            k<sub>eff</sub> = {fix(k, 3)}
            {Number.isFinite(measured) && <span style={{ color: MUTED }}> · {tr("잰 값", "measured")} {fix(measured, 2)}</span>}
          </div>
          <div style={{ color: stCol, fontFamily: "inherit" }}>{state === "sub" ? tr("미임계 — 꺼져 감", "Subcritical — dying out") : state === "super" ? tr("초임계 — 불어남", "Supercritical — growing") : tr("임계 — 일정", "Critical — steady")}</div>
          <div style={{ color: MUTED }}>
            {tr("핵분열", "fissions")} {S.fissions < 1e6 ? Math.round(S.fissions) : sci(S.fissions, 1)} · {sci(energyJ, 1)} J
          </div>
        </div>
        {dead && interactive && (
          <div style={{ position: "absolute", left: 0, top: "42%", width: s.w >= 560 ? "60%" : "100%", display: "flex", justifyContent: "center", pointerEvents: "none" }}>
            <span style={{ padding: "3px 10px", borderRadius: 999, background: "rgba(255,255,255,0.9)", fontSize: 12.5, color: MUTED, wordBreak: "keep-all", textAlign: "center" }}>{tr("연쇄 반응이 멈췄어요 · 눌러서 중성자 쏘기", "Chain stopped · tap to fire a neutron")}</span>
          </div>
        )}
      </Stage>
      <div style={controls}>
        <div style={bar}>
          <button type="button" style={chip(playing)} disabled={!interactive} onClick={() => setPlaying((v) => !v)} aria-label={playing ? tr("멈춤", "Pause") : tr("재생", "Play")}>
            {playing ? <Pause size={14} /> : <Play size={14} />}
          </button>
          <button type="button" style={chip(false)} disabled={!interactive} onClick={() => (restart(), setPlaying(true), tick())} aria-label={tr("처음으로", "Reset")}>
            <RotateCcw size={14} />
          </button>
          <button type="button" style={chip(false)} disabled={!interactive} onClick={() => (restart(16), setPlaying(true), tick())}>
            <Zap size={14} /> {tr("중성자 쏘기", "Fire neutrons")}
          </button>
          <button type="button" style={chip(p.moderator)} aria-pressed={p.moderator} disabled={!interactive} onClick={() => set({ moderator: !p.moderator }, true, tr("감속재", "Moderator"))}>
            {tr("감속재(물)", "Water moderator")}
          </button>
        </div>
        {interactive && (
          <div style={sliders(narrow ? 1 : 2)}>
            <Slider label="²³⁵U" name={tr("우라늄-235 농축도", "U-235 enrichment")} value={fromEnrich(p.enrich)} min={0} max={1} step={0.005} show={`${p.enrich < 0.1 ? fix(p.enrich * 100, 1) : Math.round(p.enrich * 100)}%`} onSlide={(v, d) => set({ enrich: toEnrich(v) }, d, tr("농축도", "Enrichment"))} />
            <Slider label="▮" name={tr("제어봉 삽입", "Control rods")} value={p.rods} min={0} max={1} step={0.01} show={`${Math.round(p.rods * 100)}%`} onSlide={(v, d) => set({ rods: v }, d, tr("제어봉", "Control rods"))} />
          </div>
        )}
        <Note style={{ margin: 0 }}>
          {tr(
            `U-235 + n → Ba-141 + Kr-92 + 2–3 n, 한 번에 약 ${Math.round(FISSION_TOTAL)} MeV (조각의 운동 에너지가 대부분). k = 핵분열 확률 × 평균 중성자 수(ν ≈ ${fix(F.nu, 2)}). 천연 우라늄(0.7%)은 물 감속로에서 임계를 못 넘고, 감속재 없이 빠른 중성자로는 고농축이어야 넘어요. 실제 중성자 수명은 10⁻⁴ s(열)·10⁻⁸ s(빠름) — 그림은 느리게, U-235 비율은 낮은 농축도에서 보이게 늘려 그렸어요.`,
            `U-235 + n → Ba-141 + Kr-92 + 2–3 n, about ${Math.round(FISSION_TOTAL)} MeV each (mostly fragment kinetic energy). k = fission probability × neutrons per fission (ν ≈ ${fix(F.nu, 2)}). Natural uranium (0.7%) can't go critical with a water moderator; without a moderator (fast neutrons) it needs high enrichment. Real neutron lifetimes are ~10⁻⁴ s (thermal) and ~10⁻⁸ s (fast) — slowed down here, and U-235 is drawn more often at low enrichment so you can see it.`,
          )}
        </Note>
        <Note style={{ margin: 0 }}>
          <span style={{ color: ORANGE }}>●</span> {tr("빠른 중성자", "fast neutron")} · <span style={{ color: NEG }}>●</span> {tr("열중성자", "thermal neutron")} · {tr("밝은 핵 = U-235, 흐린 핵 = U-238", "bright = U-235, faint = U-238")} · {tr("운명 확률", "fate odds")}: {tr("분열", "fission")} {Math.round(F.fission * 100)}% · {tr("샘", "leak")} {Math.round(F.leak * 100)}% · {tr("포획", "capture")} {Math.round((F.c235 + F.c238 + F.other) * 100)}% · {tr("제어봉", "rods")} {Math.round(F.rod * 100)}%
        </Note>
      </div>
    </>
  );
}


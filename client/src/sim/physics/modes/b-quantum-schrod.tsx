import { Pause, Play, RotateCcw } from "lucide-react";
import { useEffect, useMemo, useReducer, useRef, useState, type PointerEvent as RPointerEvent, type ReactElement, type ReactNode } from "react";
import { tr } from "../../../i18n";
import { Note, useNotes } from "../../notes";
import { Slider } from "../../../render/figureKit";
import { ACCENT, bar, fitCanvas, fix, INK, local, mathText, MUTED, ORANGE, readout, sliders, uiText, useLoop } from "../engines/b-kit";
import { EU_EV, TU_S } from "../engines/b-quantum";
import { boxLevel, boxState, CN1D, kOf, omegaOf, oscLength, packetStepR, reviveTime, shoLevel, stepR } from "../engines/b-schrod";
import { chip, controls, Stage, useStage, type SubProps } from "./b-quantum-kit";
import type { TunnelP } from "./b-quantum-tunnel";

/**
 * 슈뢰딩거 탭의 새 보기 넷 — 모두 크랭크–니콜슨 풀이기(CN1D) 하나로 돈다.
 *   상자(무한 우물) · 조화 진동자 · 계단 퍼텐셜 · 직접 그리는 퍼텐셜
 */

const GREEN = "#059669";
const FS = TU_S / 1e-15; // 시간 단위 → fs
const DRAW_BINS = 48;
const DRAW_L = 200;
const DRAW_EMAX = 10;

/** 한 장면 — 풀이기 설정과 그림 범위 */
interface Scene {
  key: string;
  n: number;
  xMin: number;
  xMax: number;
  dt: number;
  /** 퍼텐셜 (eV) */
  Vev: (x: number) => number;
  init: (s: CN1D) => void;
  /** 화면 1초에 흐르는 시뮬 시간 (시간 단위) */
  speed: number;
  /** 그림 x 범위 */
  showMin: number;
  showMax: number;
  /** 그림 에너지 범위 (eV) */
  eMin: number;
  eMax: number;
  levels?: { E: number; label: string }[];
  /** 이 시각에서 멈춤 (파속이 벽에 닿기 전) */
  tEnd?: number;
  /** 바닥 기준선을 ⟨E⟩ 대신 고정 (eV) */
  base?: number;
}

/** 공통 화면: 퍼텐셜 + Re/Im/|ψ|², 재생, 읽기 */
function PacketView({ scene, interactive, chips, readouts, after, onPaint, paintRef }: { scene: Scene; interactive: boolean; chips: ReactNode; readouts: (s: CN1D) => ReactNode; after?: ReactNode; onPaint?: (x: number, e: number, done: boolean) => void; paintRef?: { current: number } }): ReactElement {
  const s = useStage();
  const [playing, setPlaying] = useState(false);
  const [reim, setReim] = useState(true);
  const [, tick] = useReducer((x: number) => x + 1, 0);
  const sim = useRef<CN1D | null>(null);
  const sceneRef = useRef(scene);
  sceneRef.current = scene;
  const peak = useRef(1);

  const build = () => {
    const sc = sceneRef.current;
    const c = new CN1D(sc.n, sc.xMin, sc.xMax);
    c.setup(
      Array.from(c.x, (x) => sc.Vev(x) / EU_EV),
      sc.dt,
    );
    sc.init(c);
    let m = 0;
    for (let i = 0; i < c.n; i++) m = Math.max(m, c.re[i]! ** 2 + c.im[i]! ** 2);
    peak.current = m || 1;
    sim.current = c;
  };
  if (!sim.current) build();
  // 장면이 바뀌면 처음부터 (그리기 보기의 퍼텐셜만 바뀌면 ψ는 그대로 두고 V만 바꾼다)
  const lastKey = useRef(scene.key);
  const lastPaint = useRef(paintRef?.current ?? 0);
  if (lastKey.current !== scene.key) {
    lastKey.current = scene.key;
    build();
  } else if (paintRef && paintRef.current !== lastPaint.current && sim.current) {
    const c = sim.current;
    for (let i = 0; i < c.n; i++) c.V[i] = scene.Vev(c.x[i]!) / EU_EV;
    c.factor();
  }
  if (paintRef) lastPaint.current = paintRef.current;

  const geom = () => {
    const { w, h } = s;
    const L = 40;
    const R = w - 12;
    const top = Math.min(84, h * 0.24);
    const bot = h - 24;
    const sc = sceneRef.current;
    const X = (x: number) => L + ((x - sc.showMin) / (sc.showMax - sc.showMin)) * (R - L);
    const Y = (e: number) => bot - ((e - sc.eMin) / (sc.eMax - sc.eMin)) * (bot - top);
    return { w, h, L, R, top, bot, X, Y };
  };

  const draw = () => {
    const ctx = fitCanvas(s.cv.current, s.w, s.h);
    const c = sim.current;
    if (!ctx || !c) return;
    const { w, h, L, R, top, bot, X, Y } = geom();
    const sc = sceneRef.current;
    ctx.clearRect(0, 0, w, h);
    // 에너지 축
    ctx.strokeStyle = INK;
    ctx.fillStyle = INK;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(L, bot + 0.5);
    ctx.lineTo(R, bot + 0.5);
    ctx.moveTo(L + 0.5, bot);
    ctx.lineTo(L + 0.5, top - 6);
    ctx.stroke();
    const span = sc.eMax - sc.eMin;
    const stepE = span > 12 ? 5 : span > 5 ? 2 : span > 2 ? 1 : span > 0.8 ? 0.5 : 0.1;
    for (let e = Math.ceil(sc.eMin / stepE) * stepE; e <= sc.eMax + 1e-9; e += stepE) {
      const y = Y(e);
      if (y < top - 4) continue;
      ctx.beginPath();
      ctx.moveTo(L - 3, y);
      ctx.lineTo(L, y);
      ctx.stroke();
      uiText(ctx, fix(e, stepE < 1 ? 1 : 0), L - 5, y, 9.5, MUTED, "right");
    }
    uiText(ctx, "eV", L - 5, top - 12, 9.5, MUTED, "right");
    // x 눈금 (nm)
    const xs = sc.showMax - sc.showMin;
    const stepX = xs > 150 ? 50 : xs > 60 ? 20 : xs > 25 ? 10 : 5;
    for (let x = Math.ceil(sc.showMin / stepX) * stepX; x <= sc.showMax; x += stepX) {
      const px = X(x);
      if (px > R - 34) continue;
      ctx.beginPath();
      ctx.moveTo(px, bot);
      ctx.lineTo(px, bot + 3);
      ctx.stroke();
      uiText(ctx, fix(x / 10, stepX < 10 ? 1 : 0), px, bot + 12, 9.5, MUTED, "center");
    }
    uiText(ctx, "x (nm)", R, bot + 12, 9.5, MUTED, "right");
    // 준위
    for (const lv of sc.levels ?? []) {
      const y = Y(lv.E);
      if (y < top || y > bot) continue;
      ctx.strokeStyle = "rgba(107,114,128,0.45)";
      ctx.setLineDash([3, 4]);
      ctx.beginPath();
      ctx.moveTo(L, y);
      ctx.lineTo(R, y);
      ctx.stroke();
      ctx.setLineDash([]);
      uiText(ctx, lv.label, R - 2, y - 7, 9.5, MUTED, "right");
    }
    // 퍼텐셜
    ctx.beginPath();
    const npx = Math.max(2, Math.round(R - L));
    for (let p = 0; p <= npx; p++) {
      const x = sc.showMin + (p / npx) * xs;
      const y = Math.max(top - 6, Math.min(bot, Y(sc.Vev(x))));
      if (p) ctx.lineTo(L + p, y);
      else ctx.moveTo(L + p, y);
    }
    ctx.lineTo(R, bot);
    ctx.lineTo(L, bot);
    ctx.closePath();
    ctx.fillStyle = "rgba(107,114,128,0.13)";
    ctx.fill();
    ctx.beginPath();
    for (let p = 0; p <= npx; p++) {
      const x = sc.showMin + (p / npx) * xs;
      const y = Math.max(top - 6, Math.min(bot, Y(sc.Vev(x))));
      if (p) ctx.lineTo(L + p, y);
      else ctx.moveTo(L + p, y);
    }
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.4;
    ctx.stroke();
    // ψ — 기준선 = ⟨E⟩ (또는 고정)
    const Em = sc.base ?? c.energy() * EU_EV;
    const yb = Y(Em);
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = MUTED;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(L, yb);
    ctx.lineTo(R, yb);
    ctx.stroke();
    ctx.setLineDash([]);
    mathText(ctx, "⟨E⟩", L + 4, yb - 9, 12, MUTED);
    const amp = Math.max(30, Math.min((bot - top) * 0.55, yb - top - 4));
    const A2 = amp / peak.current;
    const A1 = (amp * 0.45) / Math.sqrt(peak.current);
    const idx = (x: number) => Math.min(c.n - 1, Math.max(0, Math.round((x - c.x0) / c.dx - 1)));
    const at = (p: number) => idx(sc.showMin + (p / npx) * xs);
    ctx.save();
    ctx.beginPath();
    ctx.rect(L + 1, top - 8, R - L, bot - top + 8);
    ctx.clip();
    if (reim) {
      for (const [arr, col] of [
        [c.re, "rgba(226,115,63,0.85)"],
        [c.im, "rgba(5,150,105,0.7)"],
      ] as const) {
        ctx.beginPath();
        for (let p = 0; p <= npx; p++) {
          const y = yb - arr[at(p)]! * A1;
          if (p) ctx.lineTo(L + p, y);
          else ctx.moveTo(L + p, y);
        }
        ctx.strokeStyle = col;
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }
    ctx.beginPath();
    ctx.moveTo(L, yb);
    for (let p = 0; p <= npx; p++) {
      const i = at(p);
      ctx.lineTo(L + p, yb - (c.re[i]! ** 2 + c.im[i]! ** 2) * A2);
    }
    ctx.lineTo(R, yb);
    ctx.closePath();
    ctx.fillStyle = "rgba(37,99,235,0.2)";
    ctx.fill();
    ctx.strokeStyle = ACCENT;
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.restore();
    // 범례
    const lx = R - 6;
    let ly = 12;
    const legend = (col: string, label: string, fill: boolean) => {
      if (fill) {
        ctx.fillStyle = col;
        ctx.fillRect(lx - 52, ly - 4, 12, 8);
      } else {
        ctx.strokeStyle = col;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(lx - 52, ly);
        ctx.lineTo(lx - 40, ly);
        ctx.stroke();
      }
      uiText(ctx, label, lx - 36, ly, 11, INK);
      ly += 15;
    };
    legend("rgba(37,99,235,0.4)", "|ψ|²", true);
    if (reim) {
      legend(ORANGE, "Re ψ", false);
      legend(GREEN, "Im ψ", false);
    }
  };

  useEffect(draw);
  let frame = 0;
  useLoop(playing, (dt) => {
    const c = sim.current;
    if (!c) return;
    const sc = sceneRef.current;
    const n = Math.max(1, Math.min(400, Math.round((sc.speed * dt) / c.dt)));
    c.step(n);
    draw();
    if (++frame % 6 === 0) tick();
    if (sc.tEnd !== undefined && c.t >= sc.tEnd) {
      setPlaying(false);
      tick();
    }
  });

  const reset = () => {
    build();
    setPlaying(false);
    tick();
  };
  // 그리기: 캔버스를 끌어 퍼텐셜 칠하기
  const painting = useRef(false);
  const paintAt = (e: RPointerEvent<HTMLCanvasElement>, done: boolean) => {
    if (!onPaint) return;
    const p = local(e);
    const { L, R, top, bot } = geom();
    const sc = sceneRef.current;
    const x = sc.showMin + ((p.x - L) / (R - L)) * (sc.showMax - sc.showMin);
    const ev = sc.eMin + ((bot - p.y) / (bot - top)) * (sc.eMax - sc.eMin);
    onPaint(x, Math.max(0, Math.min(sc.eMax, ev)), done);
  };
  const c = sim.current!;
  const ended = scene.tEnd !== undefined && c.t >= scene.tEnd;
  return (
    <>
      <Stage
        s={s}
        interactive={interactive && !!onPaint}
        onPointerDown={(e) => {
          if (!onPaint || !interactive) return;
          painting.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          paintAt(e, false);
        }}
        onPointerMove={(e) => painting.current && paintAt(e, false)}
        onPointerUp={(e) => {
          if (!painting.current) return;
          painting.current = false;
          paintAt(e, true);
        }}
      >
        <div style={readout}>
          {readouts(c)}
          <div style={{ color: MUTED, fontSize: 11.5 }}>
            t = {fix(c.t * FS, 2)} fs · ∫|ψ|²dx = {fix(c.norm(), 6)}
          </div>
        </div>
      </Stage>
      <div style={controls}>
        <div style={bar}>
          <button type="button" style={chip(playing)} disabled={!interactive || ended} onClick={() => setPlaying((v) => !v)}>
            {playing ? <Pause size={14} /> : <Play size={14} />} {playing ? tr("멈춤", "Pause") : tr("재생", "Play")}
          </button>
          <button type="button" style={chip(false)} disabled={!interactive} onClick={reset} aria-label={tr("처음으로", "Reset")}>
            <RotateCcw size={14} />
          </button>
          <button type="button" style={chip(reim)} disabled={!interactive} onClick={() => setReim((v) => !v)}>
            Re · Im
          </button>
          {chips}
        </div>
        {after}
      </div>
    </>
  );
}

// ───────────────────────────────────────── 상자 (무한 우물)

export function BoxView({ p, set, interactive, viewChips }: SubProps<TunnelP> & { viewChips: ReactNode }): ReactElement {
  const notes = useNotes();
  const L = p.boxL;
  const mask = p.boxMask || 1;
  const picked = [1, 2, 3, 4, 5].filter((n) => mask & (1 << (n - 1)));
  const packet = p.boxPacket;
  const scene = useMemo<Scene>(() => {
    const picked = [1, 2, 3, 4, 5].filter((n) => mask & (1 << (n - 1)));
    const E5 = boxLevel(5, L);
    const k0 = (5 * Math.PI) / L;
    const Ep = (k0 * k0 * EU_EV) / 2;
    const top = Math.max(packet ? Ep * 1.6 : boxLevel(Math.max(...picked), L) * 1.5, boxLevel(2, L) * 1.6);
    // 가장 느린 맥놀이가 약 4초에 한 번
    let speed: number;
    if (packet) speed = L / k0 / 1.2;
    else if (picked.length > 1) speed = (2 * Math.PI) / ((boxLevel(picked[1]!, L) - boxLevel(picked[0]!, L)) / EU_EV) / 4;
    else speed = (2 * Math.PI) / (boxLevel(picked[0]!, L) / EU_EV) / 2.5;
    const dt = Math.min(0.02, 0.05 / (Math.max(E5, Ep * 1.5) / EU_EV));
    return {
      key: `box|${L}|${mask}|${packet}`,
      n: 399,
      xMin: 0,
      xMax: L,
      dt,
      Vev: (x: number) => (x <= 0 || x >= L ? 1e3 : 0),
      init: (s) => {
        if (packet) s.gaussian(L / 4, L / 14, k0);
        else {
          for (let i = 0; i < s.n; i++) {
            let v = 0;
            for (const n of picked) v += boxState(n, L, s.x[i]!);
            s.re[i] = v;
            s.im[i] = 0;
          }
          s.normalize();
        }
      },
      speed,
      showMin: -L * 0.08,
      showMax: L * 1.08,
      eMin: 0,
      eMax: top,
      levels: [1, 2, 3, 4, 5].map((n) => ({ E: boxLevel(n, L), label: `n=${n}` })),
    };
  }, [L, mask, packet]);
  const toggle = (n: number) => {
    const m = mask ^ (1 << (n - 1));
    set({ boxMask: m === 0 ? mask : m, boxPacket: false }, true, tr("상태 고르기", "Pick states"));
  };
  return (
    <PacketView
      scene={scene}
      interactive={interactive}
      chips={viewChips}
      readouts={(c) => (
        <>
          <div>
            Eₙ = n²π²ħ²/2mL² · E₁ = {fix(boxLevel(1, L), 3)} eV
          </div>
          <div>
            ⟨E⟩ = {fix(c.energy() * EU_EV, 3)} eV · ⟨x⟩ = {fix(c.meanX() / 10, 3)} nm
          </div>
          {packet ? (
            <div style={{ color: MUTED, fontSize: 11.5 }}>T_rev = 4mL²/πħ = {fix(reviveTime(L) * FS, 1)} fs</div>
          ) : picked.length > 1 ? (
            <div style={{ color: MUTED, fontSize: 11.5 }}>
              T = h/(E{sub(picked[1]!)}−E{sub(picked[0]!)}) = {fix(((2 * Math.PI) / ((boxLevel(picked[1]!, L) - boxLevel(picked[0]!, L)) / EU_EV)) * FS, 2)} fs
            </div>
          ) : (
            notes && <div style={{ color: MUTED, fontSize: 11.5 }}>{tr("고유 상태: |ψ|²는 그대로, 위상만 돈다", "Eigenstate: |ψ|² stays, only the phase turns")}</div>
          )}
        </>
      )}
      after={
        <>
          <div style={bar}>
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} type="button" style={chip(!packet && picked.includes(n))} disabled={!interactive} onClick={() => toggle(n)}>
                n={n}
              </button>
            ))}
            <button type="button" style={chip(packet)} disabled={!interactive} onClick={() => set({ boxPacket: !packet }, true, tr("파속", "Wave packet"))}>
              {tr("파속", "Wave packet")}
            </button>
          </div>
          <Note style={{ margin: 0 }}>{packet ? tr("벽에 부딪히며 퍼졌다가 T_rev마다 처음 모양으로 되살아나요", "It spreads as it bounces, then revives into its first shape every T_rev") : tr("두 상태를 겹치면 에너지 차이만큼의 진동수로 출렁여요", "Two states together slosh at the frequency of their energy difference")}</Note>
          {interactive && (
            <div style={sliders(2)}>
              <Slider label="L" name={tr("상자 폭", "Box width")} value={L} min={5} max={20} step={0.5} show={`${fix(L / 10, 2)} nm`} onSlide={(v, d) => set({ boxL: v }, d, tr("상자 폭", "Box width"))} />
            </div>
          )}
        </>
      }
    />
  );
}

const sub = (n: number) => "₀₁₂₃₄₅₆₇₈₉"[n] ?? String(n);

// ───────────────────────────────────────── 조화 진동자

export function OscView({ p, set, interactive, viewChips }: SubProps<TunnelP> & { viewChips: ReactNode }): ReactElement {
  const notes = useNotes();
  const hw = p.hw;
  const a = p.x0;
  const sq = p.squeeze;
  const w = omegaOf(hw);
  const l = oscLength(hw);
  const T = (2 * Math.PI) / w;
  const scene = useMemo<Scene>(() => {
    const X = 9 * l;
    const sigma = (l / Math.SQRT2) * (sq ? 0.5 : 1);
    // 정규화된 가우스의 에너지: ħω[(ℓ²/(4σ²) + σ²/ℓ²)/2 ... ] 대신 넉넉히
    const eTop = hw * (0.5 + (a * a) / 2) * 1.25 + hw * (sq ? 2.6 : 1.6);
    return {
      key: `sho|${hw}|${a}|${sq}`,
      n: 900,
      xMin: -X,
      xMax: X,
      dt: T / 1600,
      Vev: (x: number) => 0.5 * w * w * x * x * EU_EV,
      init: (s) => s.gaussian(a * l, sigma, 0),
      speed: T / 3,
      showMin: -X * 0.85,
      showMax: X * 0.85,
      eMin: 0,
      eMax: eTop,
      levels: Array.from({ length: 12 }, (_, n) => ({ E: shoLevel(n, hw), label: `n=${n}` })).filter((v) => v.E < eTop),
    };
  }, [hw, a, sq, l, w, T]);
  return (
    <PacketView
      scene={scene}
      interactive={interactive}
      chips={viewChips}
      readouts={(c) => (
        <>
          <div>
            ⟨x⟩ = {fix(c.meanX() / 10, 3)} nm · x₀cos ωt = {fix((a * l * Math.cos(w * c.t)) / 10, 3)} nm
          </div>
          <div>
            Eₙ = (n + ½)ħω · ⟨E⟩ = {fix(c.energy() * EU_EV, 3)} eV
          </div>
          <div style={{ color: MUTED, fontSize: 11.5 }}>T = 2π/ω = {fix(T * FS, 2)} fs</div>
        </>
      )}
      after={
        <>
          <div style={bar}>
            <button type="button" style={chip(!sq)} disabled={!interactive} onClick={() => set({ squeeze: false }, true, tr("결맞음 상태", "Coherent state"))}>
              {tr("결맞음 상태", "Coherent state")}
            </button>
            <button type="button" style={chip(sq)} disabled={!interactive} onClick={() => set({ squeeze: true }, true, tr("압축 상태", "Squeezed state"))}>
              {tr("압축 상태", "Squeezed state")}
            </button>
          </div>
          <Note style={{ margin: 0 }}>{sq ? tr("폭이 좁게 시작하면 진동하며 숨 쉬듯 넓어졌다 좁아져요", "Start narrow and the width breathes in and out as it swings") : tr("결맞음 상태는 모양을 지키며 고전 진자처럼 흔들려요", "A coherent state keeps its shape and swings like a classical pendulum")}</Note>
          {interactive && (
            <div style={sliders(2)}>
              <Slider label="ħω" name={tr("진동 에너지 간격", "Level spacing")} value={hw} min={0.2} max={2} step={0.05} show={`${fix(hw, 2)} eV`} onSlide={(v, d) => set({ hw: v }, d, tr("진동 에너지 간격", "Level spacing"))} />
              <Slider label="x₀" name={tr("처음 위치", "Start offset")} value={a} min={0} max={4} step={0.1} show={`${fix(a, 1)} ℓ`} onSlide={(v, d) => set({ x0: v }, d, tr("처음 위치", "Start offset"))} />
            </div>
          )}
          {notes && <div style={{ fontSize: 11.5, color: MUTED, textAlign: "center" }}>ℓ = √(ħ/mω) = {fix(l / 10, 3)} nm</div>}
        </>
      }
    />
  );
}

// ───────────────────────────────────────── 계단 퍼텐셜

export function StepView({ p, set, interactive, viewChips }: SubProps<TunnelP> & { viewChips: ReactNode }): ReactElement {
  const notes = useNotes();
  const E = p.sE;
  const V0 = p.sV0;
  const k0 = kOf(E);
  const sigma = 12;
  const scene = useMemo<Scene>(
    () => ({
      key: `step|${E}|${V0}`,
      n: 2400,
      xMin: 0,
      xMax: 400,
      dt: 0.04,
      Vev: (x: number) => (x > 200 ? V0 : 0),
      init: (s) => s.gaussian(130, sigma, k0),
      speed: 45 / k0,
      showMin: 70,
      showMax: 330,
      eMin: 0,
      eMax: Math.max(E, V0) * 1.45 + 0.5,
      tEnd: 110 / k0,
      base: E,
    }),
    [E, V0, k0],
  );
  const Rp = useMemo(() => packetStepR(E, V0, sigma), [E, V0]);
  return (
    <PacketView
      scene={scene}
      interactive={interactive}
      chips={viewChips}
      readouts={(c) => {
        const T = c.probBeyond(200);
        return (
          <>
            <div>
              R<sub>{tr("측정", "sim")}</sub> = {fix(1 - T, 3)} · T = {fix(T, 3)}
            </div>
            <div>
              R = ((k₁−k₂)/(k₁+k₂))² = {fix(stepR(E, V0), 3)}
              <span style={{ color: MUTED }}>
                {" "}
                · {tr("파속 평균", "packet avg")} {fix(Rp, 3)}
              </span>
            </div>
            {notes && <div style={{ color: MUTED, fontSize: 11.5 }}>{E < V0 ? tr("E < V₀: 모두 반사, 계단 안으로 조금 스며듦", "E < V₀: all reflects, a little seeps into the step") : tr("E > V₀: 고전적으론 다 지나가지만 일부 반사", "E > V₀: classically all passes, yet some reflects")}</div>}
          </>
        );
      }}
      after={
        interactive && (
          <div style={sliders(2)}>
            <Slider label="E" name={tr("전자 에너지", "Electron energy")} value={E} min={0.5} max={10} step={0.1} show={`${fix(E, 1)} eV`} onSlide={(v, d) => set({ sE: v }, d, tr("전자 에너지", "Electron energy"))} />
            <Slider label="V₀" name={tr("계단 높이", "Step height")} value={V0} min={0} max={10} step={0.1} show={`${fix(V0, 1)} eV`} onSlide={(v, d) => set({ sV0: v }, d, tr("계단 높이", "Step height"))} />
          </div>
        )
      }
    />
  );
}

// ───────────────────────────────────────── 직접 그리기

export function DrawView({ p, set, interactive, viewChips }: SubProps<TunnelP> & { viewChips: ReactNode }): ReactElement {
  const notes = useNotes();
  const [bins, setBins] = useState<number[]>(() => normBins(p.dV));
  const binsRef = useRef(bins);
  binsRef.current = bins;
  const ver = useRef(0);
  useEffect(() => {
    const b = normBins(p.dV);
    binsRef.current = b;
    ver.current++;
    setBins(b);
  }, [p.dV]);
  const E = p.dE;
  const k0 = kOf(E);
  const Vev = useMemo(() => {
    return (x: number) => {
      const b = binsRef.current;
      const i = Math.floor((x / DRAW_L) * DRAW_BINS);
      return i < 0 || i >= DRAW_BINS ? 0 : b[i]!;
    };
  }, []);
  const scene = useMemo<Scene>(
    () => ({
      key: `draw|${E}`,
      n: 1000,
      xMin: 0,
      xMax: DRAW_L,
      dt: 0.04,
      Vev,
      init: (s) => s.gaussian(30, 7, k0),
      speed: 40 / k0,
      showMin: 0,
      showMax: DRAW_L,
      eMin: 0,
      eMax: DRAW_EMAX,
      base: E,
    }),
    [E, k0, Vev],
  );
  const last = useRef<number | null>(null);
  const onPaint = (x: number, e: number, done: boolean) => {
    const i = Math.max(0, Math.min(DRAW_BINS - 1, Math.floor((x / DRAW_L) * DRAW_BINS)));
    const v = e < 0.25 ? 0 : Math.round(e * 10) / 10;
    const nb = binsRef.current.slice();
    const from = last.current ?? i;
    for (let k = Math.min(from, i); k <= Math.max(from, i); k++) nb[k] = v;
    last.current = done ? null : i;
    binsRef.current = nb;
    ver.current++;
    setBins(nb);
    if (done) set({ dV: nb }, true, tr("퍼텐셜 그리기", "Draw potential"));
  };
  return (
    <PacketView
      scene={scene}
      interactive={interactive}
      chips={viewChips}
      onPaint={onPaint}
      paintRef={ver}
      readouts={(c) => (
        <>
          <div>
            E = {fix(E, 1)} eV · λ = h/p = {fix((2 * Math.PI) / k0 / 10, 3)} nm
          </div>
          <div>
            ⟨x⟩ = {fix(c.meanX() / 10, 2)} nm
          </div>
          {notes && <div style={{ color: MUTED, fontSize: 11.5 }}>{tr("양 끝은 무한히 높은 벽", "Both ends are infinitely high walls")}</div>}
        </>
      )}
      after={
        <>
          <div style={bar}>
            <button type="button" style={chip(false)} disabled={!interactive} onClick={() => set({ dV: DOUBLE }, true, tr("이중 장벽", "Double barrier"))}>
              {tr("이중 장벽", "Double barrier")}
            </button>
            <button type="button" style={chip(false)} disabled={!interactive} onClick={() => set({ dV: RAMP }, true, tr("비탈", "Ramp"))}>
              {tr("비탈", "Ramp")}
            </button>
            <button type="button" style={chip(false)} disabled={!interactive} onClick={() => set({ dV: LATTICE }, true, tr("격자", "Lattice"))}>
              {tr("격자", "Lattice")}
            </button>
            <button type="button" style={chip(false)} disabled={!interactive} onClick={() => set({ dV: new Array<number>(DRAW_BINS).fill(0) }, true, tr("퍼텐셜 지우기", "Clear potential"))}>
              {tr("비우기", "Clear")}
            </button>
          </div>
          <Note style={{ margin: 0 }}>{tr("그림 위를 끌어 퍼텐셜을 그려요 (돌아가는 중에도 바뀜)", "Drag on the plot to draw the potential (works while running)")}</Note>
          {interactive && (
            <div style={sliders(2)}>
              <Slider label="E" name={tr("전자 에너지", "Electron energy")} value={E} min={0.5} max={8} step={0.1} show={`${fix(E, 1)} eV`} onSlide={(v, d) => set({ dE: v }, d, tr("전자 에너지", "Electron energy"))} />
            </div>
          )}
        </>
      }
    />
  );
}

const DOUBLE = Array.from({ length: DRAW_BINS }, (_, i) => (i === 22 || i === 27 ? 6 : 0));
/** 비탈: 전기장 속 전자처럼 퍼텐셜이 일정하게 오른다 → 되돌아 나오는 곳(고전 반환점) */
const RAMP = Array.from({ length: DRAW_BINS }, (_, i) => (i < 18 ? 0 : Math.round(((i - 18) / (DRAW_BINS - 18)) * 90) / 10));
/** 격자: 같은 장벽이 줄지어 있으면 어떤 에너지는 잘 지나가고 어떤 에너지는 막힌다 (띠 구조의 시작) */
const LATTICE = Array.from({ length: DRAW_BINS }, (_, i) => (i >= 16 && i < 44 && i % 4 === 0 ? 4 : 0));

function normBins(v: unknown): number[] {
  if (!Array.isArray(v)) return DOUBLE.slice();
  const out = new Array<number>(DRAW_BINS).fill(0);
  for (let i = 0; i < DRAW_BINS; i++) {
    const x = Number(v[i]);
    out[i] = Number.isFinite(x) ? Math.max(0, Math.min(DRAW_EMAX, x)) : 0;
  }
  return out;
}

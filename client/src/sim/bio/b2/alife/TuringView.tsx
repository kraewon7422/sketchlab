import type React from "react";
import { useEffect, useRef, type ReactElement } from "react";
import { tr } from "../../../../i18n";
import { Controls, fit2d, localXY, narrow, Note, Pills, PlayBtn, ResetBtn, rng, Slide, SliderBox, useTick, type ViewProps } from "../kit";
import { GS_PRESETS, makeGS, seed, stepGS, type GSGrid } from "./grayscott";
import type { TuringState } from "./state";

/**
 * 튜링 패턴 — 그레이–스콧 반응–확산 (grayscott.ts, 시험 있음). 끌면 활성 물질을 칠한다.
 */

const PX = 2.5; // 화면 화소 / 격자 칸

export default function TuringView({ st, set, W, interactive }: ViewProps<TuringState>): ReactElement {
  const nar = narrow(W);
  const H = Math.round(nar ? W * 0.9 : W * 0.5);
  const nx = Math.round(W / PX);
  const ny = Math.round(H / PX);
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const off = useRef<HTMLCanvasElement | null>(null);
  const grid = useRef<GSGrid | null>(null);
  const preset = GS_PRESETS.find((p) => p.key === st.preset) ?? GS_PRESETS[0]!;
  const painting = useRef(false);

  const paint = () => {
    const g0 = grid.current;
    const c = canvas.current;
    if (!g0 || !c) return;
    const o = (off.current ??= document.createElement("canvas"));
    o.width = g0.nx;
    o.height = g0.ny;
    const og = o.getContext("2d");
    const g = fit2d(c, W, H);
    if (!og || !g) return;
    const img = og.createImageData(g0.nx, g0.ny);
    const { lo, hi } = preset;
    for (let i = 0; i < g0.v.length; i++) {
      const x = Math.max(0, Math.min(1, (g0.v[i]! - 0.08) / 0.24));
      const t = x * x * (3 - 2 * x); // 부드러운 계단 → 경계가 또렷하게
      img.data[i * 4] = lo[0] + (hi[0] - lo[0]) * t;
      img.data[i * 4 + 1] = lo[1] + (hi[1] - lo[1]) * t;
      img.data[i * 4 + 2] = lo[2] + (hi[2] - lo[2]) * t;
      img.data[i * 4 + 3] = 255;
    }
    og.putImageData(img, 0, 0);
    g.imageSmoothingEnabled = true;
    g.drawImage(o, 0, 0, W, H);
  };

  useEffect(() => {
    const g = makeGS(nx, ny);
    const r = rng(st.seed * 31 + 7);
    const n = Math.max(6, Math.round((nx * ny) / 900));
    for (let i = 0; i < n; i++) seed(g, Math.floor(r() * nx), Math.floor(r() * ny), 3 + Math.floor(r() * 3), r);
    // 빨리 무늬가 보이게 미리 조금 돌려 둔다
    stepGS(g, st.F, st.k, 600);
    grid.current = g;
    paint();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nx, ny, st.seed, st.preset]);
  useEffect(paint);

  useTick(st.play, root, () => {
    const g = grid.current;
    if (!g) return;
    stepGS(g, st.F, st.k, 12);
    paint();
  });

  const brush = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const g = grid.current;
    if (!g || !interactive) return;
    const [x, y] = localXY(e, e.currentTarget, W, H);
    seed(g, Math.floor(x / PX), Math.floor(y / PX), 3, Math.random);
    paint();
  };

  return (
    <div ref={root}>
      <canvas
        ref={canvas}
        onPointerDown={(e) => {
          painting.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          brush(e);
        }}
        onPointerMove={(e) => painting.current && brush(e)}
        onPointerUp={() => (painting.current = false)}
        style={{ width: W, height: H, display: "block", borderRadius: 10, cursor: interactive ? "crosshair" : undefined, touchAction: "none" }}
        aria-label={tr("반응–확산 무늬 (끌어서 칠하기)", "Reaction–diffusion pattern (drag to paint)")}
      />
      <Pills
        label={tr("무늬", "Pattern")}
        value={st.preset}
        onChange={(v) => {
          const p = GS_PRESETS.find((q) => q.key === v)!;
          set({ preset: v, F: p.F, k: p.k }, true, tr("무늬 바꾸기", "Change pattern"));
        }}
        options={GS_PRESETS.map((p) => ({ v: p.key, label: tr(p.ko, p.en) }))}
      />
      <Controls>
        <PlayBtn on={st.play} disabled={!interactive} onClick={() => set({ play: !st.play }, true, st.play ? tr("멈추기", "Pause") : tr("재생", "Play"))} />
        <ResetBtn disabled={!interactive} onClick={() => set({ seed: st.seed + 1 }, true, tr("새로 시작", "Restart"))} />
      </Controls>
      <SliderBox interactive={interactive} width={W}>
        <Slide label="F" name={tr("공급 속도 F", "Feed rate F")} value={st.F} min={0.01} max={0.08} step={0.0005} show={st.F.toFixed(4)} onSlide={(v, d) => set({ F: v }, d, tr("공급 속도", "Feed rate"))} />
        <Slide label="k" name={tr("제거 속도 k", "Kill rate k")} value={st.k} min={0.045} max={0.07} step={0.0005} show={st.k.toFixed(4)} onSlide={(v, d) => set({ k: v }, d, tr("제거 속도", "Kill rate"))} />
      </SliderBox>
      <Note>
        {tr(
          "튜링(1952)은 서로 반응하면서 빠르기가 다르게 퍼지는 두 물질만으로 무늬가 저절로 생길 수 있다고 했다. 그레이–스콧 모형에서 원료 u는 빨리 퍼지고 활성 물질 v는 u를 먹으며 늘어난다. 공급 F와 제거 k를 조금 바꾸면 줄무늬·점무늬·산호 모양이 나온다. 끌어서 v를 칠해 보자.",
          "Turing (1952) showed that two chemicals that react and spread at different speeds can form patterns on their own. In the Gray–Scott model the feedstock u spreads fast while the activator v feeds on it. Small changes in feed F and kill k give stripes, spots or coral. Drag to paint v.",
        )}
      </Note>
    </div>
  );
}

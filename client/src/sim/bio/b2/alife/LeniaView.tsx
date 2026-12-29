import type React from "react";
import { useEffect, useRef, useState, type ReactElement } from "react";
import { tr } from "../../../../i18n";
import { Controls, fit2d, K, localXY, narrow, Note, Num, Pills, PlayBtn, Readout, ResetBtn, rng, Slide, SliderBox, useTick, type ViewProps } from "../kit";
import { decodeRLE, makeWorld, mass, ORBIUM_RLE, soup, stamp, stepLenia, type LeniaWorld } from "./lenia";
import type { LeniaState } from "./state";

/**
 * 레니아 — 연속 세포 자동자 생물 (Bert Chan). 계산은 lenia.ts (FFT 합성곱, 시험 있음).
 * 누르면 그 자리에 오비움을 놓는다 (세계 자체는 저장하지 않는다 — 매개변수만).
 */

const ORB = decodeRLE(ORBIUM_RLE);

// 흰 종이에 어울리는 색 지도: 0 흰색 → 청록 → 남색
const STOPS: Array<[number, number, number]> = [
  [255, 255, 255],
  [214, 240, 236],
  [94, 200, 186],
  [32, 140, 170],
  [37, 70, 180],
  [30, 27, 75],
];
const LUT = (() => {
  const out = new Uint8ClampedArray(256 * 3);
  for (let i = 0; i < 256; i++) {
    const x = (i / 255) * (STOPS.length - 1);
    const j = Math.min(Math.floor(x), STOPS.length - 2);
    const f = x - j;
    for (let c = 0; c < 3; c++) out[i * 3 + c] = STOPS[j]![c]! + (STOPS[j + 1]![c]! - STOPS[j]![c]!) * f;
  }
  return out;
})();

function populate(w: LeniaWorld, st: LeniaState): void {
  const r = rng(st.seed * 7919 + 13);
  w.A.fill(0);
  if (st.start === "soup") soup(w, r, Math.round((w.nx * w.ny) / 2400));
  else if (st.start === "orbium") stamp(w, ORB, Math.floor(w.nx / 2 - 10), Math.floor(w.ny / 2 - 10), 0);
  else {
    // 겹치지 않게 격자 칸마다 하나씩 (칸 안에서 조금 흔들기)
    // 모두 같은 방향으로 헤엄치게 (둥근 세계라 서로 부딪히지 않는다 — 부딪히면 폭발하듯 퍼진다)
    const rot = Math.floor(r() * 4);
    const gx = Math.max(2, Math.floor(w.nx / 64));
    const gy = Math.max(2, Math.floor(w.ny / 64));
    for (let j = 0; j < gy; j++)
      for (let i = 0; i < gx; i++) {
        const x = Math.floor(((i + 0.5) * w.nx) / gx - 10 + (r() - 0.5) * 14);
        const y = Math.floor(((j + 0.5) * w.ny) / gy - 10 + (r() - 0.5) * 14);
        stamp(w, ORB, x, y, rot);
      }
  }
}

export default function LeniaView({ st, set, W, interactive }: ViewProps<LeniaState>): ReactElement {
  const nar = narrow(W);
  const nx = nar ? 128 : 256;
  const ny = 128;
  const H = Math.round((W * ny) / nx);
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const off = useRef<HTMLCanvasElement | null>(null);
  const world = useRef<LeniaWorld | null>(null);
  const [info, setInfo] = useState({ t: 0, m: 0 });
  const tRef = useRef(0);

  const paint = () => {
    const w = world.current;
    const c = canvas.current;
    if (!w || !c) return;
    const o = (off.current ??= document.createElement("canvas"));
    o.width = w.nx;
    o.height = w.ny;
    const og = o.getContext("2d");
    const g = fit2d(c, W, H);
    if (!og || !g) return;
    const img = og.createImageData(w.nx, w.ny);
    for (let i = 0; i < w.A.length; i++) {
      const v = Math.round(w.A[i]! * 255) * 3;
      img.data[i * 4] = LUT[v]!;
      img.data[i * 4 + 1] = LUT[v + 1]!;
      img.data[i * 4 + 2] = LUT[v + 2]!;
      img.data[i * 4 + 3] = 255;
    }
    og.putImageData(img, 0, 0);
    g.imageSmoothingEnabled = true;
    g.drawImage(o, 0, 0, W, H);
  };

  // 세계 만들기 (크기·시작 모양·씨앗이 바뀌면 새로)
  useEffect(() => {
    const w = makeWorld(nx, ny, 13);
    populate(w, st);
    world.current = w;
    tRef.current = 0;
    setInfo({ t: 0, m: mass(w) });
    paint();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nx, ny, st.start, st.seed]);
  useEffect(paint);

  useTick(st.play, root, () => {
    const w = world.current;
    if (!w) return;
    stepLenia(w, st.mu, st.sigma, 0.1);
    tRef.current += 1;
    paint();
    if (tRef.current % 10 === 0) setInfo({ t: tRef.current, m: mass(w) });
  });

  const drop = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const w = world.current;
    if (!w || !interactive) return;
    const [x, y] = localXY(e, e.currentTarget, W, H);
    stamp(w, ORB, Math.floor((x / W) * w.nx) - 10, Math.floor((y / H) * w.ny) - 10, Math.floor(Math.random() * 4));
    paint();
  };

  return (
    <div ref={root}>
      <canvas ref={canvas} onPointerDown={drop} style={{ width: W, height: H, display: "block", borderRadius: 10, cursor: interactive ? "copy" : undefined, touchAction: "none" }} aria-label={tr("레니아 세계 (누르면 오비움을 놓는다)", "Lenia world (tap to drop an Orbium)")} />
      <Readout>
        {tr("시간 ", "Time ")}
        <Num>{(info.t / 10).toFixed(0)}</Num>
        {tr(" · 질량 ", " · mass ")}
        <Num color={K.teal}>{info.m.toFixed(0)}</Num>
      </Readout>
      <Controls>
        <PlayBtn on={st.play} disabled={!interactive} onClick={() => set({ play: !st.play }, true, st.play ? tr("멈추기", "Pause") : tr("재생", "Play"))} />
        <ResetBtn disabled={!interactive} onClick={() => set({ seed: st.seed + 1 }, true, tr("새로 시작", "Restart"))} />
      </Controls>
      <Pills
        label={tr("시작 모양", "Start")}
        value={st.start}
        onChange={(v) => set({ start: v }, true, tr("시작 모양", "Start pattern"))}
        options={[
          { v: "orbium", label: tr("오비움 1마리", "One Orbium") },
          { v: "flock", label: tr("오비움 무리", "Orbium flock") },
          { v: "soup", label: tr("무작위", "Random soup") },
        ]}
      />
      <SliderBox interactive={interactive} width={W}>
        <Slide label="μ" name={tr("성장 중심 μ", "Growth centre μ")} value={st.mu} min={0.1} max={0.2} step={0.001} show={st.mu.toFixed(3)} onSlide={(v, d) => set({ mu: v }, d, "μ")} />
        <Slide label="σ" name={tr("성장 폭 σ", "Growth width σ")} value={st.sigma} min={0.005} max={0.03} step={0.0005} show={st.sigma.toFixed(4)} onSlide={(v, d) => set({ sigma: v }, d, "σ")} />
      </SliderBox>
      <Note>
        {tr(
          "레니아는 라이프 게임을 연속으로 바꾼 세포 자동자다. 각 칸은 둘레 고리(반지름 13칸)의 평균을 보고, 그 값이 μ 근처면 자라고 멀면 줄어든다. 이 단순한 규칙에서 헤엄치는 '오비움' 같은 생물이 나온다. μ·σ를 조금만 바꿔도 생물이 터지거나 사라진다. 그림을 누르면 오비움을 놓는다. 생물 데이터: Bert Chan (MIT).",
          "Lenia is a continuous version of the Game of Life. Each cell looks at the average of a ring around it (radius 13) and grows if that value is near μ, shrinks otherwise. This simple rule gives rise to swimming creatures like Orbium. Nudge μ or σ and they explode or fade. Tap the world to drop an Orbium. Creature data: Bert Chan (MIT).",
        )}
      </Note>
    </div>
  );
}

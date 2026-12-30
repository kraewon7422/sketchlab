import type React from "react";
import { useEffect, useRef, useState, type ReactElement } from "react";
import { tr } from "../../../../i18n";
import { selectPill } from "../../../physics/ui";
import { btn, Controls, fit2d, K, localXY, narrow, Note, Num, Pills, PlayBtn, Readout, ResetBtn, rng, Slide, SliderBox, useTick, type ViewProps } from "../kit";
import { decodeRLE, makeWorld, mass, soup, stamp, stepLenia, type LeniaWorld } from "./lenia";
import { LENIA_SPECIES, type LeniaSpecies } from "./leniaSpecies";
import type { LeniaState } from "./state";

/**
 * 레니아 — 연속 세포 자동자 생물 (Bert Chan). 계산은 lenia.ts (FFT 합성곱, 시험 있음).
 * 생물 12종 (leniaSpecies.ts): 종마다 규칙(R·μ·σ·고리 겹수)이 달라서, 종을 바꾸면 세계도 그 규칙으로 새로 만든다.
 * 누르면 그 자리에 고른 생물을 놓는다 (세계 자체는 저장하지 않는다 — 매개변수만).
 */

const PATS = new Map<string, ReturnType<typeof decodeRLE>>();
const patOf = (sp: LeniaSpecies) => {
  let p = PATS.get(sp.code);
  if (!p) PATS.set(sp.code, (p = decodeRLE(sp.cells)));
  return p;
};
const speciesOf = (code: string | undefined): LeniaSpecies => LENIA_SPECIES.find((s) => s.code === code) ?? LENIA_SPECIES[0]!;
const nameOf = (sp: LeniaSpecies) => tr(sp.ko.name, sp.en.name);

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

function populate(w: LeniaWorld, st: LeniaState, sp: LeniaSpecies): void {
  const r = rng(st.seed * 7919 + 13);
  const pat = patOf(sp);
  w.A.fill(0);
  if (st.start === "soup") soup(w, r, Math.round((w.nx * w.ny) / 2400));
  else if (st.start === "one" || st.start === "orbium") stamp(w, pat, Math.floor(w.nx / 2 - pat.w / 2), Math.floor(w.ny / 2 - pat.h / 2), 0);
  else {
    // 겹치지 않게 칸마다 하나씩 (칸 = 생물 크기 + 커널 지름 — 서로의 커널이 닿지 않게)
    // 모두 같은 방향으로 헤엄치게 (둥근 세계라 서로 부딪히지 않는다 — 부딪히면 폭발하듯 퍼진다)
    const rot = Math.floor(r() * 4);
    const cell = Math.max(pat.w, pat.h) + 2 * sp.R + 6;
    const gx = Math.max(1, Math.floor(w.nx / cell));
    const gy = Math.max(1, Math.floor(w.ny / cell));
    const jit = Math.max(0, (Math.min(w.nx / gx, w.ny / gy) - cell) * 0.8);
    for (let j = 0; j < gy; j++)
      for (let i = 0; i < gx; i++) {
        const x = Math.floor(((i + 0.5) * w.nx) / gx - pat.w / 2 + (r() - 0.5) * jit);
        const y = Math.floor(((j + 0.5) * w.ny) / gy - pat.h / 2 + (r() - 0.5) * jit);
        stamp(w, pat, x, y, rot);
      }
  }
}

export default function LeniaView({ st, set, W, interactive }: ViewProps<LeniaState>): ReactElement {
  const nar = narrow(W);
  const sp = speciesOf(st.species);
  // 큰 생물(R 18이거나 45칸 넘게)은 세계를 정사각형 256×256으로 키운다 — 작으면 무리가 1마리뿐이다.
  // 가로·세로는 꼭 2의 거듭제곱 (FFT가 그 크기만 받는다 — 160이면 NaN이 되어 까맣게 된다)
  const big = sp.R > 13 || Math.max(patOf(sp).w, patOf(sp).h) > 45;
  const nx = nar && !big ? 128 : 256;
  const ny = big ? 256 : 128;
  // 정사각형 세계는 넓은 상자에서 너무 길어진다 — 그림 폭을 줄여 가운데 둔다
  const CW = big && !nar ? Math.min(W, 480) : W;
  const H = Math.round((CW * ny) / nx);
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
    const g = fit2d(c, CW, H);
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
    g.drawImage(o, 0, 0, CW, H);
  };

  // 세계 만들기 (크기·종·시작 모양·씨앗이 바뀌면 새로)
  useEffect(() => {
    const w = makeWorld(nx, ny, sp.R, sp.b);
    populate(w, st, sp);
    world.current = w;
    tRef.current = 0;
    setInfo({ t: 0, m: mass(w) });
    paint();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nx, ny, sp.code, st.start, st.seed]);
  useEffect(paint);

  const frame = useRef(0);
  useTick(st.play, root, () => {
    const w = world.current;
    if (!w) return;
    // 큰 세계(256×256)는 휴대폰에서 두 프레임에 한 걸음 — 화면이 끊기지 않게
    if (big && nar && frame.current++ % 2) return;
    stepLenia(w, st.mu, st.sigma, 1 / sp.T);
    tRef.current += 1;
    paint();
    if (tRef.current % 10 === 0) setInfo({ t: tRef.current, m: mass(w) });
  });

  const drop = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const w = world.current;
    if (!w || !interactive) return;
    const pat = patOf(sp);
    const [x, y] = localXY(e, e.currentTarget, CW, H);
    const rot = Math.floor(Math.random() * 4);
    // 돌린 뒤의 가로·세로로 손가락 아래 가운데에 놓는다
    const [rw, rh] = rot % 2 ? [pat.h, pat.w] : [pat.w, pat.h];
    stamp(w, pat, Math.floor((x / CW) * w.nx - rw / 2), Math.floor((y / H) * w.ny - rh / 2), rot);
    paint();
  };

  // 종을 바꾸면 그 종의 규칙(μ·σ)으로 돌아간다 — 다른 종의 μ로는 곧바로 사라진다
  const pick = (code: string) => {
    const n = speciesOf(code);
    set({ species: n.code, mu: n.m, sigma: n.s, start: st.start === "orbium" ? "one" : st.start }, true, tr("생물 종", "Species"));
  };
  const changed = Math.abs(st.mu - sp.m) > 1e-6 || Math.abs(st.sigma - sp.s) > 1e-7;

  return (
    <div ref={root}>
      <canvas ref={canvas} onPointerDown={drop} style={{ width: CW, height: H, display: "block", margin: "0 auto", borderRadius: 10, cursor: interactive ? "copy" : undefined, touchAction: "none" }} aria-label={tr(`레니아 세계 (누르면 ${sp.ko.name}을 놓는다)`, `Lenia world (tap to drop a ${sp.en.name})`)} />
      <Readout>
        <b>{nameOf(sp)}</b>
        <span style={{ color: K.grey, fontStyle: "italic" }}>{` ${sp.name}`}</span>
        {tr(" · 시간 ", " · time ")}
        <Num>{(info.t / sp.T).toFixed(0)}</Num>
        {tr(" · 질량 ", " · mass ")}
        <Num color={K.teal}>{info.m.toFixed(0)}</Num>
      </Readout>
      <Controls>
        <select aria-label={tr("생물 종", "Species")} value={sp.code} disabled={!interactive} onChange={(e) => pick(e.target.value)} style={selectPill}>
          {LENIA_SPECIES.map((s) => (
            <option key={s.code} value={s.code}>
              {nameOf(s)}
            </option>
          ))}
        </select>
        <PlayBtn on={st.play} disabled={!interactive} onClick={() => set({ play: !st.play }, true, st.play ? tr("멈추기", "Pause") : tr("재생", "Play"))} />
        <ResetBtn disabled={!interactive} onClick={() => set({ seed: st.seed + 1 }, true, tr("새로 시작", "Restart"))} />
      </Controls>
      <Pills
        label={tr("시작 모양", "Start")}
        value={st.start === "orbium" ? "one" : st.start}
        onChange={(v) => set({ start: v }, true, tr("시작 모양", "Start pattern"))}
        options={[
          { v: "one", label: tr("1마리", "One") },
          { v: "flock", label: tr("무리", "Group") },
          { v: "soup", label: tr("무작위", "Random soup") },
        ]}
      />
      <SliderBox interactive={interactive} width={W}>
        <Slide label="μ" name={tr("성장 중심 μ", "Growth centre μ")} value={st.mu} min={+(sp.m * 0.6).toFixed(3)} max={+(sp.m * 1.4).toFixed(3)} step={0.001} show={st.mu.toFixed(3)} onSlide={(v, d) => set({ mu: v }, d, "μ")} />
        <Slide label="σ" name={tr("성장 폭 σ", "Growth width σ")} value={st.sigma} min={+(sp.s * 0.5).toFixed(4)} max={+(sp.s * 1.6).toFixed(4)} step={0.0001} show={st.sigma.toFixed(4)} onSlide={(v, d) => set({ sigma: v }, d, "σ")} />
      </SliderBox>
      {changed && (
        <Controls>
          <button type="button" disabled={!interactive} onClick={() => set({ mu: sp.m, sigma: sp.s }, true, tr("종의 규칙으로", "Species rule"))} style={btn}>
            {tr(`${sp.ko.name} 규칙으로 되돌리기`, `Back to the ${sp.en.name} rule`)}
          </button>
        </Controls>
      )}
      <Note>
        {tr(
          `${sp.ko.desc} 규칙: 커널 반지름 ${sp.R}칸, 고리 ${sp.b.length}겹, μ ${sp.m}, σ ${sp.s}. 각 칸은 둘레 고리의 평균이 μ 근처면 자라고 멀면 줄어든다. 그림을 누르면 이 생물을 놓는다. 생물 데이터: Bert Chan (MIT).`,
          `${sp.en.desc} Rule: kernel radius ${sp.R}, ${sp.b.length} ring${sp.b.length > 1 ? "s" : ""}, μ ${sp.m}, σ ${sp.s}. Each cell grows when the average over its ring is near μ and shrinks otherwise. Tap the world to drop this creature. Creature data: Bert Chan (MIT).`,
        )}
      </Note>
    </div>
  );
}

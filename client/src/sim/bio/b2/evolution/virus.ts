import { fibSphere, icosahedron, type Prim, type V3 } from "../three";

/**
 * 바이러스 3차원 모형 — 길이 단위 1 = 50 nm.
 *   코로나바이러스(SARS-CoV-2): 지름 약 100 nm (60–140 nm), 스파이크(S) 약 20 nm, 한 입자에 스파이크 약 25–40개
 *     (Ke et al. 2020, Nature 588:498 — 저온 전자 단층 촬영). 외피 = 지질막 + M·E 단백질, 안쪽 RNA는 N 단백질에 감겨 있다.
 *   T4 박테리오파지: 머리 약 120 × 86 nm (늘어난 정이십면체), 꼬리 약 100 nm, 꼬리 섬유 6개 (약 145 nm),
 *     감염 때 꼬리 칼집이 수축해 속 관이 세포벽을 뚫고 DNA를 넣는다 (Leiman et al. 2010, Virol. J. 7:355).
 */

export type VirusKind = "corona" | "phage";

export interface VirusState {
  kind: VirusKind;
  cut: boolean;
}

export const virusDefaults: VirusState = { kind: "corona", cut: false };

const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

/** 서로 수직인 두 벡터 */
function basis(n: V3): [V3, V3] {
  const a: V3 = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const u: V3 = [n[1] * a[2] - n[2] * a[1], n[2] * a[0] - n[0] * a[2], n[0] * a[1] - n[1] * a[0]];
  const ul = Math.hypot(...u);
  const uu = mul(u, 1 / ul);
  const v: V3 = [n[1] * uu[2] - n[2] * uu[1], n[2] * uu[0] - n[0] * uu[2], n[0] * uu[1] - n[1] * uu[0]];
  return [uu, v];
}

// 스파이크 자리 — 고르게 + 살짝 흔들기 (고정)
const SPIKES: V3[] = fibSphere(34).map((p, i) => {
  const j = Math.sin(i * 12.9898) * 0.18;
  const q: V3 = [p[0] + j, p[1] - j * 0.5, p[2] + Math.cos(i * 7.1) * 0.15];
  const l = Math.hypot(...q);
  return mul(q, 1 / l);
});
const MDOTS = fibSphere(170);
const EDOTS = fibSphere(9);

/** 카메라 쪽을 가리키는 세계 방향 (three.ts rotate의 역) */
export function towardCamera(yaw: number, pitch: number): V3 {
  return [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)];
}

/** 코로나바이러스. cut이면 카메라 쪽 반구(eye 방향 성분 > 0.1)를 잘라 안을 보인다 */
export function coronaPrims(cut: boolean, eye: V3 = [0, 0, 1]): Prim[] {
  const out: Prim[] = [];
  const dot = (p: V3) => p[0] * eye[0] + p[1] * eye[1] + p[2] * eye[2];
  const keep = (p: V3) => !cut || dot(p) < 0.1;
  if (!cut) out.push({ k: "ball", p: [0, 0, 0], r: 1, c: "#E7B3A2" });
  else {
    // 외피를 면으로 (잘린 반구)
    const NA = 16;
    const NB = 30;
    for (let i = 0; i < NA; i++)
      for (let j = 0; j < NB; j++) {
        const t0 = (i / NA) * Math.PI;
        const t1 = ((i + 1) / NA) * Math.PI;
        const p0 = (j / NB) * Math.PI * 2;
        const p1 = ((j + 1) / NB) * Math.PI * 2;
        const pt = (t: number, p: number): V3 => [Math.sin(t) * Math.cos(p), Math.cos(t), Math.sin(t) * Math.sin(p)];
        const quad = [pt(t0, p0), pt(t0, p1), pt(t1, p1), pt(t1, p0)];
        const cx = quad.reduce((s, q) => s + dot(q), 0) / 4;
        if (cx > 0.1) continue;
        out.push({ k: "face", pts: quad, c: "#E7B3A2" });
      }
    // 잘린 면의 막 두께 (테두리 고리)
    const [u, v] = basis(eye);
    for (let j = 0; j < 56; j++) {
      const a = (j / 56) * Math.PI * 2;
      const r = Math.sqrt(1 - 0.01);
      out.push({ k: "ball", p: add(mul(eye, 0.1), add(mul(u, Math.cos(a) * r), mul(v, Math.sin(a) * r))), r: 0.04, c: "#C98673" });
    }
    // RNA + N 단백질 — 공 안에 감긴 실타래 (구면 나선)
    let prev: V3 | null = null;
    const M = 150;
    for (let i = 0; i <= M; i++) {
      const s = i / M;
      const th = s * Math.PI;
      const ph = s * Math.PI * 2 * 9;
      const rr = 0.62 + 0.08 * Math.sin(s * 37);
      const p: V3 = [Math.sin(th) * Math.cos(ph) * rr, Math.cos(th) * rr, Math.sin(th) * Math.sin(ph) * rr];
      if (prev) out.push({ k: "rod", a: prev, b: p, r: 0.016, c: "#F2C14E" });
      if (i % 3 === 0) out.push({ k: "ball", p, r: 0.062, c: "#5A6FDB" });
      prev = p;
    }
  }
  for (const m of MDOTS) if (keep(m)) out.push({ k: "ball", p: mul(m, 0.995), r: 0.032, c: "#C38C7C" });
  for (const e of EDOTS) if (keep(e)) out.push({ k: "ball", p: mul(e, 1.01), r: 0.055, c: "#E8B93A" });
  for (const n of SPIKES) {
    if (!keep(n)) continue;
    const [u, v] = basis(n);
    out.push({ k: "rod", a: mul(n, 0.98), b: mul(n, 1.24), r: 0.028, c: "#C4473B" });
    // 삼량체 머리 (곤봉 모양)
    const tip = mul(n, 1.33);
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2;
      out.push({ k: "ball", p: add(tip, add(mul(u, Math.cos(a) * 0.055), mul(v, Math.sin(a) * 0.055))), r: 0.07, c: "#D9574A" });
    }
    out.push({ k: "ball", p: mul(n, 1.25), r: 0.06, c: "#CF4E42" });
  }
  return out;
}

const ICO = icosahedron();
const GROUND_Y = -2.6;

/** 감염 진행 → 모양 값 */
export function phagePhase(t: number): { drop: number; land: number; contract: number; dna: number } {
  return {
    drop: 1 - ease(clamp01(t / 2.4)),
    land: ease(clamp01((t - 1.6) / 0.9)),
    contract: ease(clamp01((t - 2.8) / 0.7)),
    dna: clamp01((t - 3.6) / 3.2),
  };
}
export const PHAGE_T_END = 7.6;
/** 멈춰 있을 때 보여 줄 장면 (세포벽에 내려앉은 모습) */
export const PHAGE_REST = 2.6;

/** T4 박테리오파지. t = 감염 애니메이션 시간 (초) */
export function phagePrims(t: number, cut: boolean): { main: Prim[]; inside: Prim[] } {
  const out: Prim[] = [];
  const inside: Prim[] = [];
  const ph = phagePhase(t);
  const yb = GROUND_Y + 0.14 + ph.drop * 2.6; // 기저판 높이
  const sheathLen = lerp(2.0, 1.05, ph.contract);
  const sheathR = lerp(0.2, 0.3, ph.contract);
  const top = yb + sheathLen;
  // 세포벽 — 둥근 판을 고리·부채꼴로 잘게 나눈다 (깊이 정렬이 맞게)
  const RINGS = [0, 0.8, 1.6, 2.4];
  const SECT = 28;
  for (let i = 0; i < RINGS.length - 1; i++)
    for (let j = 0; j < SECT; j++) {
      const a0 = (j / SECT) * Math.PI * 2 - 0.004;
      const a1 = ((j + 1) / SECT) * Math.PI * 2 + 0.004;
      const r0 = Math.max(0, RINGS[i]! - 0.01);
      const r1 = RINGS[i + 1]!;
      const P = (r: number, a: number): V3 => [Math.cos(a) * r, GROUND_Y, Math.sin(a) * r];
      out.push({ k: "face", pts: r0 > 0 ? [P(r0, a0), P(r1, a0), P(r1, a1), P(r0, a1)] : [P(0, 0), P(r1, a0), P(r1, a1)], c: "#D7C7A3" });
    }
  // 머리 — 늘어난 정이십면체
  const hc: V3 = [0, top + 0.12 + 1.2, 0];
  // 꼭짓점 하나가 위로 오게 z축으로 31.7° 돌린 뒤 세로로 늘인다 (5회 대칭축 = 긴 축)
  const th = Math.atan(1 / ((1 + Math.sqrt(5)) / 2));
  const hv = ICO.v.map((p) => {
    const x = p[0] * Math.cos(th) + p[1] * Math.sin(th);
    const y = -p[0] * Math.sin(th) + p[1] * Math.cos(th);
    return [x * 0.86, y * 1.2, p[2] * 0.86] as V3;
  });
  for (const f of ICO.f) out.push({ k: "face", pts: f.map((i) => add(hc, hv[i]!)), c: "#86AEDD", a: cut ? 0.28 : 1, line: "#4F74A6" });
  // 머리 안 DNA (남은 양)
  if (cut) {
    const left = 1 - ph.dna;
    const M = Math.round(120 * left);
    let prev: V3 | null = null;
    for (let i = 0; i <= M; i++) {
      const s = i / 120;
      const a = s * Math.PI * 2 * 11;
      const y = -0.85 + s * 1.7;
      const r = 0.55 * Math.sqrt(Math.max(0, 1 - (y / 1.05) ** 2));
      const p: V3 = add(hc, [Math.cos(a) * r, y, Math.sin(a) * r]);
      if (prev) out.push({ k: "rod", a: prev, b: p, r: 0.022, c: "#F2C14E" });
      prev = p;
    }
  }
  // 목깃
  for (let k = 0; k < 10; k++) {
    const a = (k / 10) * Math.PI * 2;
    out.push({ k: "ball", p: [Math.cos(a) * 0.26, top + 0.06, Math.sin(a) * 0.26], r: 0.08, c: "#2F5E9E" });
  }
  // 꼬리 칼집 — 줄무늬 고리
  const rings = 15;
  for (let r = 0; r < rings; r++) {
    const y = yb + 0.12 + (r / (rings - 1)) * (sheathLen - 0.2);
    const col = r % 2 ? "#3D73BC" : "#5B8FD3";
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2 + r * 0.2;
      out.push({ k: "ball", p: [Math.cos(a) * sheathR, y, Math.sin(a) * sheathR], r: lerp(0.1, 0.12, ph.contract), c: col });
    }
  }
  // 속 관 (수축하면 아래로 튀어나와 벽을 뚫는다)
  const tubeBottom = yb - 0.05 - ph.contract * 0.55;
  out.push({ k: "rod", a: [0, top, 0], b: [0, tubeBottom, 0], r: 0.055, c: "#7D8FA8" });
  // 기저판 (육각형) + 짧은 꼬리 핀
  const hex: V3[] = [];
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    hex.push([Math.cos(a) * 0.42, yb, Math.sin(a) * 0.42]);
  }
  out.push({ k: "face", pts: hex, c: "#33507A" });
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2 + Math.PI / 6;
    const base: V3 = [Math.cos(a) * 0.34, yb, Math.sin(a) * 0.34];
    out.push({ k: "rod", a: base, b: [Math.cos(a) * 0.4, yb - 0.14, Math.sin(a) * 0.4], r: 0.03, c: "#33507A" });
    // 꼬리 섬유 — 무릎에서 꺾인다. 날 때는 접혀 있고, 내려앉으면 벽을 짚는다
    const kneeR = lerp(0.95, 1.15, ph.land);
    const kneeY = lerp(yb + 0.75, yb + 0.35, ph.land);
    const footR = lerp(1.35, 1.95, ph.land);
    const footY = lerp(yb - 0.35, GROUND_Y + 0.03, ph.land);
    const knee: V3 = [Math.cos(a) * kneeR, kneeY, Math.sin(a) * kneeR];
    const foot: V3 = [Math.cos(a) * footR, footY, Math.sin(a) * footR];
    out.push({ k: "rod", a: base, b: knee, r: 0.03, c: "#4A6E9E" });
    out.push({ k: "rod", a: knee, b: foot, r: 0.026, c: "#4A6E9E" });
    out.push({ k: "ball", p: knee, r: 0.045, c: "#4A6E9E" });
  }
  // 세포 안으로 들어간 DNA
  if (ph.dna > 0) {
    const M = Math.round(90 * ph.dna);
    let prev: V3 = [0, tubeBottom, 0];
    for (let i = 1; i <= M; i++) {
      const s = i / 90;
      const a = s * Math.PI * 2 * 3.2;
      const r = 0.15 + s * 1.1;
      const p: V3 = [Math.cos(a) * r, GROUND_Y - 0.25 - s * 0.9 + Math.sin(s * 23) * 0.06, Math.sin(a) * r];
      inside.push({ k: "rod", a: prev, b: p, r: 0.024, c: "#F2C14E" });
      prev = p;
    }
  }
  return { main: out, inside };
}

/** 모형 전체가 들어가는 화면 반폭 (세계 단위) */
export const ZOOM: Record<VirusKind, number> = { corona: 1.55, phage: 3.2 };
/** 그림 중심 높이 (세계 단위, 위로) */
export const CENTER_Y: Record<VirusKind, number> = { corona: 0, phage: -0.35 };


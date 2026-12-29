import { KE, MU0 } from "./b-kit";

/**
 * 통합 전자기 공간 (화면 없음) — 한 공간에 고정 전하·자유 입자·직선 도선·막대자석·균일 B 영역·균일 E 영역(평행판)·도선 고리를 함께 놓는다.
 *   모두 같은 규칙: 입자는 F = q(E + v×B)  (E = 모든 전하의 쿨롱 장 + 평행판 장, B⊥ = 균일 B 영역)
 *                 고리는 기전력 ε = −dΦ/dt, 유도 전류 I = ε/R, 힘 F = I ∇Φ (렌츠: 움직임을 막는다)
 *   좌표: 위치 mm (화면처럼 y 아래쪽), 속도 m/s, 시간 s. 종이 밖으로 나오는 방향(⊙)을 +로 적는다.
 *   2D 평면 실험이라 종이면에 놓인 자기장(도선·자석이 만드는 B)은 평면 안 운동에 힘을 주지 않는다 (힘이 종이에 수직 → 평면이 막는다).
 *   그 B는 장선으로 보여 주고, 평면 안 운동을 휘게 하는 것은 종이에 수직인 B(영역)다.
 */

export type Item =
  | { t: "q"; id: number; x: number; y: number; q: number; free: boolean; m: number; vx: number; vy: number }
  | { t: "w"; id: number; x: number; y: number; I: number }
  | { t: "mag"; id: number; x: number; y: number; a: number; s: number }
  | { t: "bz"; id: number; x: number; y: number; w: number; h: number; B: number }
  | { t: "ez"; id: number; x: number; y: number; w: number; h: number; E: number; a: number }
  | { t: "loop"; id: number; x: number; y: number; w: number; h: number; R: number; m: number; vx: number; vy: number; free: boolean };

/** 단위: q 전하 μC 아님 — nC (고정·자유 모두), m 입자 질량 ng, E kV/m, B T, I A, 고리 R Ω, 고리 m g */
export const NC = 1e-9;
export const NG = 1e-12; // ng → kg
export const MMM = 1e-3; // mm → m

export const inRect = (it: { x: number; y: number; w: number; h: number }, x: number, y: number) => Math.abs(x - it.x) <= it.w / 2 && Math.abs(y - it.y) <= it.h / 2;

/**
 * (x, y) mm 에서의 E (V/m, 화면 좌표: y 아래) 와 종이 밖 B (T).
 * skip: 자기 자신은 빼고 (자유 입자가 자기 장을 받지 않게). soft: 너무 가까우면 이 거리(mm)로 막는다.
 */
export function fieldAt(items: Item[], x: number, y: number, out: { ex: number; ey: number; bz: number; v: number }, skip = -1, soft = 3, freeSrc = true): void {
  let ex = 0;
  let ey = 0;
  let bz = 0;
  let v = 0;
  for (const it of items) {
    if (it.id === skip) continue;
    if (it.t === "q") {
      // 입자끼리 힘을 끄면 자유 입자는 장을 만들지 않는다 (흩어진 이온 빔처럼)
      if (it.free && !freeSrc) continue;
      const dx = (x - it.x) * MMM;
      const dy = (y - it.y) * MMM;
      // 플러머 완화: r² → r² + ε² (힘과 위치 에너지가 같은 식에서 나와 에너지가 보존된다)
      const r2 = dx * dx + dy * dy + (soft * MMM) ** 2;
      const r = Math.sqrt(r2);
      const k = (KE * it.q * NC) / (r2 * r);
      ex += k * dx;
      ey += k * dy;
      v += (KE * it.q * NC) / r;
    } else if (it.t === "ez" && inRect(it, x, y)) {
      const a = (it.a * Math.PI) / 180;
      ex += it.E * 1e3 * Math.cos(a);
      ey += it.E * 1e3 * Math.sin(a);
    } else if (it.t === "bz" && inRect(it, x, y)) {
      bz += it.B;
    }
  }
  out.ex = ex;
  out.ey = ey;
  out.bz = bz;
  out.v = v;
}

/** 직선 도선(종이에 수직)이 만드는 종이면 B (T) — 장선 그리기와 읽기용. 화면 좌표 (y 아래) */
export function wireInPlaneB(items: Item[], x: number, y: number, out: Float64Array): void {
  let bx = 0;
  let by = 0;
  for (const it of items) {
    if (it.t !== "w") continue;
    const dx = (x - it.x) * MMM;
    const dy = (y - it.y) * MMM;
    const r2 = Math.max(dx * dx + dy * dy, (3 * MMM) ** 2);
    // ⊙(종이 밖) 전류 → 반시계(수학 좌표) = 화면 좌표(y 아래)에서는 시계 방향으로 보인다: B ∝ ẑ × r̂ 에서 y 부호가 뒤집힘
    const k = (MU0 * it.I) / (2 * Math.PI * r2);
    bx += k * dy;
    by += -k * dx;
  }
  out[0] = bx;
  out[1] = by;
}

/** 고리를 지나는 종이 밖 자속 Φ (Wb) = Σ B·(겹친 넓이) */
export function loopFlux(items: Item[], lp: { x: number; y: number; w: number; h: number }): number {
  let phi = 0;
  for (const it of items) {
    if (it.t !== "bz") continue;
    const ox = Math.max(0, Math.min(lp.x + lp.w / 2, it.x + it.w / 2) - Math.max(lp.x - lp.w / 2, it.x - it.w / 2));
    const oy = Math.max(0, Math.min(lp.y + lp.h / 2, it.y + it.h / 2) - Math.max(lp.y - lp.h / 2, it.y - it.h / 2));
    phi += it.B * ox * oy * MMM * MMM;
  }
  return phi;
}

/** 움직이는 것의 실행 중 상태 (저장 안 함) */
export interface Live {
  t: number;
  /** 고리마다: 직전 자속, 기전력, 전류 */
  loops: Map<number, { phi: number; emf: number; I: number }>;
  /** 입자 자취 (mm) */
  trails: Map<number, number[]>;
}

export function newLive(): Live {
  return { t: 0, loops: new Map(), trails: new Map() };
}

const F = { ex: 0, ey: 0, bz: 0, v: 0 };

/**
 * dt 초 진행. 자유 입자: 보리스 방법 (B만 있으면 속력 보존). 걸음은 입자가 한 번에 0.4 mm 넘게 가지 않고,
 * 회전각이 0.15 rad 넘지 않게 잘게 나눈다. bounds(mm)가 있으면 벽에서 튕긴다.
 */
export function stepWorld(items: Item[], live: Live, dt: number, bounds: { w: number; h: number } | null, trail = true, mutual = true): void {
  if (dt <= 0) return;
  // 쪼갤 걸음 수: 가장 빠른 입자·가장 센 회전 기준
  let need = 1;
  for (const it of items) {
    if (it.t !== "q" || !it.free) continue;
    const sp = Math.hypot(it.vx, it.vy);
    need = Math.max(need, (sp * dt) / (0.4 * MMM));
    fieldAt(items, it.x, it.y, F, it.id, 3, mutual);
    const w = Math.abs((it.q * NC * F.bz) / (it.m * NG));
    need = Math.max(need, (w * dt) / 0.15);
    const acc = (Math.hypot(F.ex, F.ey) * Math.abs(it.q * NC)) / (it.m * NG);
    need = Math.max(need, Math.sqrt((acc * dt * dt) / (0.4 * MMM)));
  }
  const n = Math.min(400, Math.ceil(need));
  const h = dt / n;
  const free = items.filter((it): it is Extract<Item, { t: "q" }> => it.t === "q" && it.free);
  for (let s = 0; s < n; s++) {
    for (const p of free) {
      fieldAt(items, p.x, p.y, F, p.id, 3, mutual);
      const qm = ((p.q * NC) / (p.m * NG)) * h * 0.5;
      let vx = p.vx + qm * F.ex;
      let vy = p.vy + qm * F.ey;
      // 화면 좌표(y 아래)에서 종이 밖(⊙)은 오른손 좌표의 −z → 회전 방향이 뒤집힌다
      const t = -qm * F.bz;
      const sf = (2 * t) / (1 + t * t);
      const px = vx + vy * t;
      const py = vy - vx * t;
      vx += py * sf;
      vy -= px * sf;
      vx += qm * F.ex;
      vy += qm * F.ey;
      p.vx = vx;
      p.vy = vy;
    }
    for (const p of free) {
      p.x += (p.vx * h) / MMM;
      p.y += (p.vy * h) / MMM;
      if (bounds) {
        const hw = bounds.w / 2 - 4;
        const hh = bounds.h / 2 - 4;
        if (p.x < -hw || p.x > hw) {
          p.x = Math.max(-hw, Math.min(hw, p.x));
          p.vx = -p.vx;
        }
        if (p.y < -hh || p.y > hh) {
          p.y = Math.max(-hh, Math.min(hh, p.y));
          p.vy = -p.vy;
        }
      }
    }
  }
  // 도선 고리
  for (const lp of items) {
    if (lp.t !== "loop") continue;
    const st = live.loops.get(lp.id) ?? { phi: loopFlux(items, lp), emf: 0, I: 0 };
    if (lp.free || lp.vx || lp.vy) {
      // 힘 F = I ∇Φ — 고리를 조금 옮겨 자속 기울기를 잰다
      const d = 0.5;
      const gx = (loopFlux(items, { ...lp, x: lp.x + d }) - loopFlux(items, { ...lp, x: lp.x - d })) / (2 * d * MMM);
      const gy = (loopFlux(items, { ...lp, y: lp.y + d }) - loopFlux(items, { ...lp, y: lp.y - d })) / (2 * d * MMM);
      // 잘게 나눠 적분 (강한 제동에서도 안정 — 감쇠 시간 m R / (∂Φ)² 보다 작게)
      const k = (gx * gx + gy * gy) / Math.max(1e-9, lp.R);
      const sub = lp.free ? Math.min(200, Math.max(1, Math.ceil((dt * k) / (lp.m * 1e-3) / 0.2))) : 1;
      const hh = dt / sub;
      for (let s = 0; s < sub; s++) {
        if (lp.free) {
          const emf = -(gx * lp.vx + gy * lp.vy);
          const I = emf / lp.R;
          lp.vx += ((I * gx) / (lp.m * 1e-3)) * hh;
          lp.vy += ((I * gy) / (lp.m * 1e-3)) * hh;
        }
        lp.x += (lp.vx * hh) / MMM;
        lp.y += (lp.vy * hh) / MMM;
      }
    }
    const phi = loopFlux(items, lp);
    let emf = -(phi - st.phi) / dt;
    if (Math.abs(emf) < 1e-12) emf = 0; // 반올림 찌꺼기는 0으로
    live.loops.set(lp.id, { phi, emf, I: emf / lp.R });
  }
  live.t += dt;
  if (trail)
    for (const p of free) {
      let tr = live.trails.get(p.id);
      if (!tr) live.trails.set(p.id, (tr = []));
      const lx = tr[tr.length - 2];
      const ly = tr[tr.length - 1];
      if (lx === undefined || ly === undefined || Math.hypot(p.x - lx, p.y - ly) > 1.2) {
        tr.push(p.x, p.y);
        if (tr.length > 1600) tr.splice(0, tr.length - 1600);
      }
    }
}

/** 고리가 지금 자속을 바꾸지 않을 때도 읽기 값을 맞춰 둔다 (끌어서 옮긴 뒤 등) */
export function syncLoops(items: Item[], live: Live): void {
  for (const lp of items) if (lp.t === "loop") live.loops.set(lp.id, { phi: loopFlux(items, lp), emf: live.loops.get(lp.id)?.emf ?? 0, I: live.loops.get(lp.id)?.I ?? 0 });
}

/** 운동 에너지 합 (J) */
export function kinetic(items: Item[]): number {
  let e = 0;
  for (const it of items) if (it.t === "q" && it.free) e += 0.5 * it.m * NG * (it.vx * it.vx + it.vy * it.vy);
  return e;
}

/** 전기 위치 에너지 합 (J) — 자유 입자와 모든 전하 사이 (자유끼리는 한 번만) */
export function potentialEnergy(items: Item[], mutual = true): number {
  let u = 0;
  const qs = items.filter((it): it is Extract<Item, { t: "q" }> => it.t === "q");
  for (let i = 0; i < qs.length; i++)
    for (let j = i + 1; j < qs.length; j++) {
      const a = qs[i]!;
      const b = qs[j]!;
      if (!a.free && !b.free) continue;
      if (a.free && b.free && !mutual) continue;
      const r = Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2 + 9) * MMM; // fieldAt 과 같은 완화 ε = 3 mm
      u += (KE * a.q * NC * b.q * NC) / r;
    }
  return u;
}

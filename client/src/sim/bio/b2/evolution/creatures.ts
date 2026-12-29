import { gauss, mulberry } from "./rand";

/**
 * 진화하는 생물 — 먹이를 먹고, 에너지를 쓰고, 넉넉하면 둘로 나뉘며(돌연변이), 0이 되면 죽는다.
 *   착안: Primer, "Simulating Natural Selection" (2018, YouTube) — 코드는 직접 썼다.
 *   에너지 비용/초 = 0.5·size³·speed² + sight   (운동 에너지 ½mv², 질량 ∝ 크기³ · 감각 기관 유지비)
 *   크기가 1.25배 넘게 큰 생물은 작은 생물을 먹을 수 있다.
 */

export interface Critter {
  id: number;
  x: number;
  y: number;
  dir: number;
  speed: number;
  size: number;
  sight: number;
  energy: number;
  gen: number;
}

export interface World {
  w: number;
  h: number;
  t: number;
  critters: Critter[];
  food: Array<[number, number]>;
  nextId: number;
  rand: () => number;
  foodAcc: number;
  /** 1초마다 평균 기록 [t, n, speed, size, sight] */
  hist: Array<[number, number, number, number, number]>;
  histAcc: number;
  born: number;
}

export const MAX_POP = 220;
export const MAX_FOOD = 260;
export const E_BIRTH = 10;
export const E_SPLIT = 20;

export function cost(c: Pick<Critter, "speed" | "size" | "sight">): number {
  return 0.5 * c.size ** 3 * c.speed ** 2 + c.sight;
}

export function newWorld(seed: number, w = 100, h = 62, n = 24): World {
  const rand = mulberry(seed);
  const wd: World = { w, h, t: 0, critters: [], food: [], nextId: 0, rand, foodAcc: 0, hist: [], histAcc: 0, born: 0 };
  for (let i = 0; i < n; i++) wd.critters.push({ id: wd.nextId++, x: rand() * w, y: rand() * h, dir: rand() * 6.283, speed: 1, size: 1, sight: 1, energy: E_BIRTH, gen: 0 });
  for (let i = 0; i < 60; i++) wd.food.push([rand() * w, rand() * h]);
  record(wd);
  return wd;
}

function record(wd: World) {
  const n = wd.critters.length;
  let sp = 0;
  let sz = 0;
  let si = 0;
  for (const c of wd.critters) {
    sp += c.speed;
    sz += c.size;
    si += c.sight;
  }
  wd.hist.push(n ? [wd.t, n, sp / n, sz / n, si / n] : [wd.t, 0, NaN, NaN, NaN]);
  if (wd.hist.length > 400) wd.hist.shift();
}

const clampT = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** dt초 (작게 나눠서 부를 것, ≤ 0.1). foodRate = 초당 먹이 수, mut = 돌연변이 표준편차 */
export function step(wd: World, dt: number, foodRate: number, mut: number): void {
  const r = wd.rand;
  wd.t += dt;
  wd.foodAcc += foodRate * dt;
  while (wd.foodAcc >= 1) {
    wd.foodAcc -= 1;
    if (wd.food.length < MAX_FOOD) wd.food.push([r() * wd.w, r() * wd.h]);
  }
  const SPEED = 6; // 칸/초 (speed 1일 때)
  const SIGHT = 9; // 칸 (sight 1일 때)
  const born: Critter[] = [];
  const dead = new Set<number>();
  for (const c of wd.critters) {
    if (dead.has(c.id)) continue;
    const rad = 0.9 * c.size;
    const see = SIGHT * c.sight;
    // 가장 가까운 먹이 또는 먹을 수 있는 작은 생물
    let tx = NaN;
    let ty = NaN;
    let best = see * see;
    for (const [fx, fy] of wd.food) {
      const d = (fx - c.x) ** 2 + (fy - c.y) ** 2;
      if (d < best) {
        best = d;
        tx = fx;
        ty = fy;
      }
    }
    let flee = false;
    for (const o of wd.critters) {
      if (o === c || dead.has(o.id)) continue;
      const d = (o.x - c.x) ** 2 + (o.y - c.y) ** 2;
      if (d > see * see) continue;
      if (c.size > o.size * 1.25 && d < best) {
        best = d;
        tx = o.x;
        ty = o.y;
      } else if (o.size > c.size * 1.25 && d < (see * 0.6) ** 2 && !flee) {
        // 큰 생물에게서 달아난다
        flee = true;
        tx = c.x - (o.x - c.x);
        ty = c.y - (o.y - c.y);
      }
    }
    if (Number.isFinite(tx)) c.dir = Math.atan2(ty - c.y, tx - c.x);
    else c.dir += gauss(r) * 1.5 * dt;
    const v = SPEED * c.speed;
    c.x += Math.cos(c.dir) * v * dt;
    c.y += Math.sin(c.dir) * v * dt;
    if (c.x < 0 || c.x > wd.w) {
      c.dir = Math.PI - c.dir;
      c.x = clampT(c.x, 0, wd.w);
    }
    if (c.y < 0 || c.y > wd.h) {
      c.dir = -c.dir;
      c.y = clampT(c.y, 0, wd.h);
    }
    // 먹기
    for (let i = wd.food.length - 1; i >= 0; i--) {
      const [fx, fy] = wd.food[i]!;
      if ((fx - c.x) ** 2 + (fy - c.y) ** 2 < (rad + 0.6) ** 2) {
        c.energy += 4;
        wd.food.splice(i, 1);
      }
    }
    for (const o of wd.critters) {
      if (o === c || dead.has(o.id) || !(c.size > o.size * 1.25)) continue;
      if ((o.x - c.x) ** 2 + (o.y - c.y) ** 2 < (rad + 0.9 * o.size) ** 2) {
        dead.add(o.id);
        c.energy += 4 + o.energy * 0.5;
      }
    }
    c.energy -= cost(c) * dt;
    if (c.energy <= 0) dead.add(c.id);
    else if (c.energy >= E_SPLIT && wd.critters.length + born.length - dead.size < MAX_POP) {
      c.energy -= E_BIRTH;
      const m = (v0: number) => clampT(v0 + gauss(r) * mut, 0.2, 3);
      born.push({ id: wd.nextId++, x: c.x, y: c.y, dir: r() * 6.283, speed: m(c.speed), size: m(c.size), sight: m(c.sight), energy: E_BIRTH, gen: c.gen + 1 });
      wd.born++;
    }
  }
  if (dead.size) wd.critters = wd.critters.filter((c) => !dead.has(c.id));
  for (const b of born) if (wd.critters.length < MAX_POP) wd.critters.push(b);
  wd.histAcc += dt;
  if (wd.histAcc >= 1) {
    wd.histAcc -= 1;
    record(wd);
  }
}

/** 저장되는 상태 (생물들 자체는 저장하지 않는다 — 시드로 다시 시작) */
export interface CreaturesState {
  /** 초당 먹이 수 */
  food: number;
  /** 돌연변이 크기 (표준편차) */
  mut: number;
  seed: number;
}

export const creaturesDefaults: CreaturesState = { food: 9, mut: 0.12, seed: 1 };

/**
 * 핵·천체 모드 그림 도우미 — 핵자 공(양성자·중성자) 묶음을 미리 그려 두고(캐시) 붙인다.
 *   양성자 = 빨강, 중성자 = 회청색. 큰 핵(U-235 등)도 한 번만 그려서 매 프레임은 drawImage 한 번.
 */

export const PROTON = "#DE5246";
export const NEUTRON = "#8E9AAF";
export const GAMMA = "#8B5CF6";
export const NU = "#0F9D8A"; // 중성미자
export const POSITRON = "#E2733F";
export const ELECTRON = "#2F6DB5";

const cache = new Map<string, HTMLCanvasElement>();

/** 공 하나 (빛 받은 쪽이 밝은 구) */
function ball(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string): void {
  const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
  g.addColorStop(0, "#ffffff");
  g.addColorStop(0.28, color);
  g.addColorStop(1, shade(color, -0.35));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

/** #rrggbb 밝기 바꾸기 (k < 0 어둡게) */
export function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k);
  return `rgb(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

/** 결정적 난수 (seed 고정) */
function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 핵의 겉 반지름 (px) — 핵자 공 반지름 b, A개 */
/** 핵 덩어리의 실제 바깥 반지름 — 가장 바깥 핵자 중심(해바라기 나선 0.95b·√(A−½)) + 흔들림 0.125b + 공 반지름 b.
 *  이보다 작으면 그림 조각(스프라이트) 가장자리에서 핵자가 잘리고, 이름표가 핵자에 겹친다. */
export const nucleusR = (A: number, b: number) => (A <= 1 ? b : b * (0.95 * Math.sqrt(A - 0.5) + 1.15));

/**
 * Z개 양성자 + N개 중성자 묶음 그림 (가운데 맞춤). 해바라기 배열로 둥글게 채우고, 뒤쪽 공부터 그린다.
 *   b = 공 하나의 반지름 (px). 캐시되므로 몇 가지 크기만 쓰자.
 */
export function nucleusSprite(Z: number, N: number, b: number): HTMLCanvasElement | null {
  if (typeof document === "undefined") return null;
  const dpr = Math.min(2, (typeof window !== "undefined" && window.devicePixelRatio) || 1);
  const key = `${Z}/${N}/${b}/${dpr}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const A = Z + N;
  const R = nucleusR(A, b);
  const S = Math.ceil(2 * (R + 2));
  const cv = document.createElement("canvas");
  cv.width = Math.ceil(S * dpr);
  cv.height = Math.ceil(S * dpr);
  const ctx = cv.getContext("2d");
  if (!ctx) return null;
  ctx.scale(dpr, dpr);
  const rnd = mulberry(A * 131 + Z);
  // 자리: 해바라기 나선
  const pts: Array<{ x: number; y: number; z: number }> = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < A; i++) {
    const rr = A === 1 ? 0 : b * 0.95 * Math.sqrt(i + 0.5);
    const th = i * golden;
    pts.push({ x: rr * Math.cos(th) + (rnd() - 0.5) * b * 0.25, y: rr * Math.sin(th) + (rnd() - 0.5) * b * 0.25, z: rnd() });
  }
  // 양성자 자리 고르기 (섞기)
  const kinds: number[] = Array.from({ length: A }, (_, i) => (i < Z ? 1 : 0));
  for (let i = A - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [kinds[i], kinds[j]] = [kinds[j]!, kinds[i]!];
  }
  // 바깥 공부터 (안쪽이 위로 보이게) — 거리 큰 것 먼저
  const order = pts.map((_, i) => i).sort((i, j) => Math.hypot(pts[j]!.x, pts[j]!.y) - Math.hypot(pts[i]!.x, pts[i]!.y));
  const c = S / 2;
  for (const i of order) ball(ctx, c + pts[i]!.x, c + pts[i]!.y, b, kinds[i] ? PROTON : NEUTRON);
  cache.set(key, cv);
  return cv;
}

/** 핵 붙이기 (가운데 x,y) */
export function drawNucleus(ctx: CanvasRenderingContext2D, Z: number, N: number, x: number, y: number, b: number, alpha = 1): void {
  const sp = nucleusSprite(Z, N, b);
  if (!sp) return;
  const dpr = sp.width / Math.ceil(2 * (nucleusR(Z + N, b) + 2));
  const S = sp.width / dpr;
  if (alpha < 1) ctx.globalAlpha = alpha;
  ctx.drawImage(sp, x - S / 2, y - S / 2, S, S);
  if (alpha < 1) ctx.globalAlpha = 1;
}

/** 부드러운 빛 무리 */
export function glow(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, rgb: string, a: number): void {
  if (a <= 0 || r <= 0) return;
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(${rgb},${a})`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

/** 물결선 (광자·감마선): x1,y1 → x2,y2, 파장 lam px, 진폭 amp, 흐름 위상 ph */
export function wavy(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, color: string, lam = 8, amp = 3, ph = 0, lw = 1.5): void {
  const L = Math.hypot(x2 - x1, y2 - y1);
  if (L < 1) return;
  const ux = (x2 - x1) / L;
  const uy = (y2 - y1) / L;
  ctx.strokeStyle = color;
  ctx.lineWidth = lw;
  ctx.beginPath();
  const n = Math.max(8, Math.ceil(L / 2));
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * L;
    const env = Math.min(1, t / 6, (L - t) / 6);
    const o = amp * env * Math.sin(((t - ph) / lam) * Math.PI * 2);
    const x = x1 + ux * t - uy * o;
    const y = y1 + uy * t + ux * o;
    if (i) ctx.lineTo(x, y);
    else ctx.moveTo(x, y);
  }
  ctx.stroke();
}

/** 작은 점 입자 (전자·양전자·중성미자) */
export function dot(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

/** 부드러운 걸음 (0→1) */
export const ease = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
export const clamp01 = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** 정수 → 위첨자 ("21" → "²¹") */
export const sup = (n: number) => String(n).replace("-", "⁻").replace(/\d/g, (c) => "⁰¹²³⁴⁵⁶⁷⁸⁹"[Number(c)] as string);

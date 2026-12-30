/**
 * 아주 작은 캔버스 3차원 그리기 — 공 · 막대 · 면을 깊이 순서(먼 것부터)로 칠한다 (화가 알고리즘).
 * WebGL 문맥을 쓰지 않아 상자를 여러 개 놓아도 GPU 문맥이 모자라지 않고, 지울 것도 없다.
 * ATP 합성효소 · 바이러스 모형이 쓴다. 수백 개 정도의 도형이면 한 프레임 1 ms 안쪽.
 */

export type V3 = [number, number, number];

export interface Cam {
  yaw: number;
  pitch: number;
  /** 화면 반폭에 들어오는 세계 크기 */
  zoom: number;
  /** 원근 세기 (0 = 평행 투영) */
  persp: number;
}

export type Prim =
  | { k: "ball"; p: V3; r: number; c: string; a?: number; /** 그러데이션 없이 단색 원 (작은 원자 수백 개를 빨리) */ flat?: boolean }
  | { k: "rod"; a: V3; b: V3; r: number; c: string; alpha?: number }
  | { k: "face"; pts: V3[]; c: string; a?: number; line?: string };

interface Placed {
  z: number;
  draw: (g: CanvasRenderingContext2D) => void;
}

/** 색 문자열(#rrggbb) 밝기 조절 */
export function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(k >= 0 ? v + (255 - v) * k : v * (1 + k))));
  return `rgb(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

export function rotate(p: V3, cam: Cam): V3 {
  const cy = Math.cos(cam.yaw);
  const sy = Math.sin(cam.yaw);
  const cp = Math.cos(cam.pitch);
  const sp = Math.sin(cam.pitch);
  const x1 = p[0] * cy + p[2] * sy;
  const z1 = -p[0] * sy + p[2] * cy;
  const y2 = p[1] * cp - z1 * sp;
  const z2 = p[1] * sp + z1 * cp;
  return [x1, y2, z2];
}

/** 장면을 w×h 칸에 그린다. 세계 y는 위쪽. 빛은 왼쪽 위 앞에서 */
export function render(g: CanvasRenderingContext2D, w: number, h: number, cam: Cam, prims: Prim[], bg?: string): void {
  if (bg) {
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
  } else g.clearRect(0, 0, w, h);
  const sc = Math.min(w, h) / 2 / cam.zoom;
  const cx = w / 2;
  const cy = h / 2;
  const proj = (q: V3): [number, number, number] => {
    const k = cam.persp > 0 ? 1 / (1 - q[2] * cam.persp) : 1;
    return [cx + q[0] * sc * k, cy - q[1] * sc * k, k];
  };
  const L: V3 = [-0.45, 0.6, 0.66];
  const out: Placed[] = [];
  for (const pr of prims) {
    if (pr.k === "ball") {
      const q = rotate(pr.p, cam);
      const [x, y, k] = proj(q);
      const r = pr.r * sc * k;
      if (r < 0.2) continue;
      out.push({
        z: q[2],
        draw: (c) => {
          if (pr.flat) {
            c.globalAlpha = pr.a ?? 1;
            c.fillStyle = pr.c;
            c.beginPath();
            c.arc(x, y, r, 0, Math.PI * 2);
            c.fill();
            c.globalAlpha = 1;
            return;
          }
          const gr = c.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.08, x, y, r);
          gr.addColorStop(0, shade(pr.c, 0.55));
          gr.addColorStop(0.55, pr.c);
          gr.addColorStop(1, shade(pr.c, -0.35));
          c.globalAlpha = pr.a ?? 1;
          c.fillStyle = gr;
          c.beginPath();
          c.arc(x, y, r, 0, Math.PI * 2);
          c.fill();
          c.globalAlpha = 1;
        },
      });
    } else if (pr.k === "rod") {
      const qa = rotate(pr.a, cam);
      const qb = rotate(pr.b, cam);
      const [x1, y1, k1] = proj(qa);
      const [x2, y2, k2] = proj(qb);
      const r = pr.r * sc * (k1 + k2) * 0.5;
      out.push({
        z: (qa[2] + qb[2]) / 2,
        draw: (c) => {
          c.globalAlpha = pr.alpha ?? 1;
          c.lineCap = "round";
          c.strokeStyle = shade(pr.c, -0.3);
          c.lineWidth = r * 2;
          c.beginPath();
          c.moveTo(x1, y1);
          c.lineTo(x2, y2);
          c.stroke();
          // 밝은 줄로 원기둥 느낌
          const dx = x2 - x1;
          const dy = y2 - y1;
          const len = Math.hypot(dx, dy) || 1;
          const ox = (-dy / len) * r * 0.35;
          const oy = (dx / len) * r * 0.35;
          c.strokeStyle = pr.c;
          c.lineWidth = r * 1.3;
          c.beginPath();
          c.moveTo(x1 - ox * 0.6, y1 - oy * 0.6);
          c.lineTo(x2 - ox * 0.6, y2 - oy * 0.6);
          c.stroke();
          c.strokeStyle = shade(pr.c, 0.45);
          c.lineWidth = Math.max(0.6, r * 0.45);
          c.beginPath();
          c.moveTo(x1 - ox, y1 - oy);
          c.lineTo(x2 - ox, y2 - oy);
          c.stroke();
          c.globalAlpha = 1;
        },
      });
    } else {
      const qs = pr.pts.map((p) => rotate(p, cam));
      // 법선 (회전 후) → 밝기
      const a = qs[0]!;
      const b = qs[1]!;
      const d = qs[2]!;
      const u: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const v: V3 = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
      let n: V3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const nl = Math.hypot(...n) || 1;
      n = [n[0] / nl, n[1] / nl, n[2] / nl];
      if (n[2] < 0) n = [-n[0], -n[1], -n[2]];
      const lam = Math.max(0, n[0] * L[0] + n[1] * L[1] + n[2] * L[2]);
      const z = qs.reduce((s, q) => s + q[2], 0) / qs.length;
      const pts = qs.map(proj);
      out.push({
        z,
        draw: (c) => {
          c.globalAlpha = pr.a ?? 1;
          c.fillStyle = shade(pr.c, -0.45 + lam * 0.75);
          c.beginPath();
          pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
          c.closePath();
          c.fill();
          if (pr.line) {
            c.strokeStyle = pr.line;
            c.lineWidth = 0.7;
            c.stroke();
          }
          c.globalAlpha = 1;
        },
      });
    }
  }
  out.sort((p, q) => p.z - q.z);
  for (const o of out) o.draw(g);
}

/** 정이십면체 꼭짓점 12개 · 면 20개 (반지름 1) */
export function icosahedron(): { v: V3[]; f: Array<[number, number, number]> } {
  const t = (1 + Math.sqrt(5)) / 2;
  const raw: V3[] = [
    [-1, t, 0],
    [1, t, 0],
    [-1, -t, 0],
    [1, -t, 0],
    [0, -1, t],
    [0, 1, t],
    [0, -1, -t],
    [0, 1, -t],
    [t, 0, -1],
    [t, 0, 1],
    [-t, 0, -1],
    [-t, 0, 1],
  ];
  const v = raw.map((p) => {
    const l = Math.hypot(...p);
    return [p[0] / l, p[1] / l, p[2] / l] as V3;
  });
  const f: Array<[number, number, number]> = [
    [0, 11, 5],
    [0, 5, 1],
    [0, 1, 7],
    [0, 7, 10],
    [0, 10, 11],
    [1, 5, 9],
    [5, 11, 4],
    [11, 10, 2],
    [10, 7, 6],
    [7, 1, 8],
    [3, 9, 4],
    [3, 4, 2],
    [3, 2, 6],
    [3, 6, 8],
    [3, 8, 9],
    [4, 9, 5],
    [2, 4, 11],
    [6, 2, 10],
    [8, 6, 7],
    [9, 8, 1],
  ];
  return { v, f };
}

/** 구 위에 고르게 점 n개 (피보나치 나선) */
export function fibSphere(n: number): V3[] {
  const out: V3[] = [];
  const ga = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const y = 1 - (2 * (i + 0.5)) / n;
    const r = Math.sqrt(1 - y * y);
    out.push([Math.cos(ga * i) * r, y, Math.sin(ga * i) * r]);
  }
  return out;
}

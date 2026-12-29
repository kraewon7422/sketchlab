/**
 * 4차원 도형 — HYPERSLICE(같은 만든이, MIT, https://github.com/kraewon7422/hyperslice)를 옮겼다.
 *   4차원 부호 거리 함수(SDF) → 4×4 회전 행렬로 4차원 공간 전체를 돌리고 → w = 0 단면(3차원)을 스피어 트레이싱.
 *   회전이 직교 행렬이라 거리를 보존 → 단면 안의 거리의 안전한 하한 → 단면이 근사가 아니라 정확하다.
 */

export interface Angles {
  xy: number;
  xz: number;
  yz: number;
  xw: number;
  yw: number;
  zw: number;
}
export const ZERO: Angles = { xy: 0, xz: 0, yz: 0, xw: 0, yw: 0, zw: 0 };

/** 단위 행렬 (열 우선: m[열*4 + 행], uniformMatrix4fv와 같은 순서) */
const ident = () => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

/** 축 i·j가 이루는 평면에서 t만큼 회전 — 4차원에는 회전 "축"이 없고 회전 "평면"만 있다 (평면 6개) */
function givens(i: number, j: number, t: number): Float32Array {
  const m = ident();
  const c = Math.cos(t);
  const s = Math.sin(t);
  m[i * 4 + i] = c;
  m[j * 4 + j] = c;
  m[i * 4 + j] = s;
  m[j * 4 + i] = -s;
  return m;
}

export function mul4(a: Float32Array, b: Float32Array): Float32Array {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++) {
      let v = 0;
      for (let k = 0; k < 4; k++) v += a[k * 4 + r]! * b[c * 4 + k]!;
      o[c * 4 + r] = v;
    }
  return o;
}

/** 각도(라디안) 여섯 개 → 회전 행렬 (XY → XZ → YZ → XW → YW → ZW 순서로 곱한다, hyperslice와 같게) */
export function buildRot(a: Angles): Float32Array {
  let m = givens(0, 1, a.xy);
  m = mul4(givens(0, 2, a.xz), m);
  m = mul4(givens(1, 2, a.yz), m);
  m = mul4(givens(0, 3, a.xw), m);
  m = mul4(givens(1, 3, a.yw), m);
  m = mul4(givens(2, 3, a.zw), m);
  return m;
}

/** 행렬 × 4차원 점 (열 우선) */
export function apply4(m: Float32Array, p: [number, number, number, number]): [number, number, number, number] {
  const o: [number, number, number, number] = [0, 0, 0, 0];
  for (let r = 0; r < 4; r++) o[r] = m[r]! * p[0] + m[4 + r]! * p[1] + m[8 + r]! * p[2] + m[12 + r]! * p[3];
  return o;
}

export interface Obj4 {
  /** 셰이더의 uObj 번호 */
  id: number;
  key: string;
  ko: string;
  en: string;
  group: "poly" | "round" | "fractal";
  noteKo: string;
  noteEn: string;
}

/** 열두 가지 (hyperslice와 같은 집합, 같은 번호) */
export const OBJECTS: Obj4[] = [
  { id: 1, key: "tesseract", ko: "테서랙트", en: "Tesseract", group: "poly", noteKo: "4차원 정육면체 — 정육면체 칸 8개. XW = 45°에서 단면 폭이 정확히 √2배", noteEn: "The 4-cube — 8 cubic cells. At XW = 45° the slice is exactly √2 wider" },
  { id: 5, key: "16cell", ko: "16포체", en: "16-cell", group: "poly", noteKo: "4차원 정팔면체 — 사면체 칸 16개. 단면은 정팔면체", noteEn: "The 4D cross-polytope — 16 tetrahedral cells. Its slices are octahedra" },
  { id: 3, key: "24cell", ko: "24포체", en: "24-cell", group: "poly", noteKo: "3차원 짝이 없는 정다포체 — 테서랙트 ∩ 16포체. w = 0 단면은 육팔면체", noteEn: "No 3D counterpart at all — tesseract ∩ 16-cell. Its w = 0 slice is a cuboctahedron" },
  { id: 11, key: "cell600", ko: "600포체", en: "600-cell", group: "poly", noteKo: "꼭짓점 120 · 모서리 720 · 삼각형 1200 · 사면체 칸 600 — 황금비로 지은 4차원 정이십면체", noteEn: "120 vertices · 720 edges · 1200 triangles · 600 tetrahedral cells — the 4D icosahedron, built on the golden ratio" },
  { id: 0, key: "glome", ko: "4차원 구 (글롬)", en: "Glome (4-sphere)", group: "round", noteKo: "단면은 반지름 √(R² − w²)인 공 — w가 R을 넘으면 사라진다", noteEn: "Slices are balls of radius √(R² − w²) — push w past R and it is gone" },
  { id: 2, key: "duocylinder", ko: "듀오실린더", en: "Duocylinder", group: "round", noteKo: "원판 × 원판 — 4차원 아래에서는 만들 수 없다", noteEn: "Disk × disk — impossible below four dimensions" },
  { id: 6, key: "spherinder", ko: "구기둥 (스페린더)", en: "Spherinder", group: "round", noteKo: "공 × 선분 — 단면이 크기가 전혀 안 변하다가 갑자기 사라진다", noteEn: "Ball × interval — the slice never changes size, then vanishes with no warning" },
  { id: 7, key: "cubinder", ko: "큐빈더", en: "Cubinder", group: "round", noteKo: "원판 × 정사각형", noteEn: "Disk × square" },
  { id: 8, key: "tiger", ko: "타이거", en: "Tiger", group: "round", noteKo: "관 자체가 두 번째 원을 따라 도는 도넛 — 도넛의 도넛", noteEn: "A torus whose tube is itself swept around a second circle" },
  { id: 4, key: "julia", ko: "사원수 줄리아 z² + c", en: "Quaternion Julia z² + c", group: "fractal", noteKo: "사원수로 z ← z² + c — 4차원보다 적은 차원으로는 쓸 수 없다", noteEn: "z ← z² + c over the quaternions — natively four-dimensional" },
  { id: 9, key: "julia3", ko: "사원수 줄리아 z³ + c", en: "Quaternion Julia z³ + c", group: "fractal", noteKo: "세제곱이라 꽃잎이 셋", noteEn: "Cubic, so three-fold lobes instead of two" },
  { id: 10, key: "foldbox", ko: "폴드박스 (4D 만델박스)", en: "Foldbox (4D Mandelbox)", group: "fractal", noteKo: "상자 접기 + 구 접기를 4차원 그대로", noteEn: "Box fold + sphere fold, straight in four dimensions" },
];

export const objById = (id: number) => OBJECTS.find((o) => o.id === id) ?? OBJECTS[0]!;
export const objByKey = (key: string | undefined) => OBJECTS.find((o) => o.key === key) ?? null;
export const isJulia = (id: number) => id === 4 || id === 9;

/**
 * 600포체의 면 법선 — 부호 반전 16가지에 대해 대칭이라 |p|로 접으면 600개가 54개로 준다.
 *   hyperslice/cell600.py가 꼭짓점 120개에서 직접 유도·검증한 값 (cell600.json).
 */
export const D600 = 0.9256147934977392;
export const N600 = new Float32Array([
  0, 0, 0.707107, 0.707107, 0, 0.135045, 0.925615, 0.353553, 0, 0.218508, 0.790569, 0.572061, 0, 0.353553, 0.135045, 0.925615, 0, 0.572061, 0.218508, 0.790569, 0, 0.707107, 0, 0.707107, 0, 0.707107, 0.707107, 0, 0, 0.790569, 0.572061, 0.218508, 0, 0.925615, 0.353553, 0.135045,
  0.135045, 0, 0.353553, 0.925615, 0.135045, 0.353553, 0.925615, 0, 0.135045, 0.572061, 0.572061, 0.572061, 0.135045, 0.925615, 0, 0.353553, 0.218508, 0, 0.572061, 0.790569, 0.218508, 0.218508, 0.218508, 0.925615, 0.218508, 0.218508, 0.925615, 0.218508, 0.218508, 0.353553, 0.707107, 0.572061,
  0.218508, 0.572061, 0.353553, 0.707107, 0.218508, 0.572061, 0.790569, 0, 0.218508, 0.707107, 0.572061, 0.353553, 0.218508, 0.790569, 0, 0.572061, 0.218508, 0.925615, 0.218508, 0.218508, 0.353553, 0, 0.925615, 0.135045, 0.353553, 0.135045, 0, 0.925615, 0.353553, 0.218508, 0.572061, 0.707107,
  0.353553, 0.353553, 0.353553, 0.790569, 0.353553, 0.353553, 0.790569, 0.353553, 0.353553, 0.572061, 0.707107, 0.218508, 0.353553, 0.707107, 0.218508, 0.572061, 0.353553, 0.790569, 0.353553, 0.353553, 0.353553, 0.925615, 0.135045, 0, 0.572061, 0, 0.790569, 0.218508, 0.572061, 0.135045, 0.572061, 0.572061,
  0.572061, 0.218508, 0, 0.790569, 0.572061, 0.218508, 0.707107, 0.353553, 0.572061, 0.353553, 0.218508, 0.707107, 0.572061, 0.572061, 0.135045, 0.572061, 0.572061, 0.572061, 0.572061, 0.135045, 0.572061, 0.707107, 0.353553, 0.218508, 0.572061, 0.790569, 0.218508, 0, 0.707107, 0, 0, 0.707107,
  0.707107, 0, 0.707107, 0, 0.707107, 0.218508, 0.353553, 0.572061, 0.707107, 0.353553, 0.572061, 0.218508, 0.707107, 0.572061, 0.218508, 0.353553, 0.707107, 0.707107, 0, 0, 0.790569, 0, 0.218508, 0.572061, 0.790569, 0.218508, 0.572061, 0, 0.790569, 0.353553, 0.353553, 0.353553,
  0.790569, 0.572061, 0, 0.218508, 0.925615, 0, 0.135045, 0.353553, 0.925615, 0.135045, 0.353553, 0, 0.925615, 0.218508, 0.218508, 0.218508, 0.925615, 0.353553, 0, 0.135045,
]);

/** CPU 쪽 같은 거리 함수 (테스트·빈 단면 판정용 일부) */
export function sdf4(id: number, p: [number, number, number, number]): number {
  const [x, y, z, w] = p;
  switch (id) {
    case 0:
      return Math.hypot(x, y, z, w) - 1.25;
    case 1: {
      const d = [Math.abs(x) - 0.92, Math.abs(y) - 0.92, Math.abs(z) - 0.92, Math.abs(w) - 0.92];
      return Math.hypot(...d.map((v) => Math.max(v, 0))) + Math.min(Math.max(...d), 0);
    }
    case 5: {
      const s = 0.85;
      return (0.5 * (Math.abs(x) + Math.abs(y) + Math.abs(z) + Math.abs(w)) / s - 1) * s;
    }
    case 11: {
      const s = 1.62;
      const q = [Math.abs(x) / s, Math.abs(y) / s, Math.abs(z) / s, Math.abs(w) / s];
      let d = -1e9;
      for (let i = 0; i < 54; i++) d = Math.max(d, q[0]! * N600[i * 4]! + q[1]! * N600[i * 4 + 1]! + q[2]! * N600[i * 4 + 2]! + q[3]! * N600[i * 4 + 3]!);
      return (d - D600) * s;
    }
    default:
      return NaN;
  }
}

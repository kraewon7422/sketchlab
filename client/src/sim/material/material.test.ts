import { describe, expect, it } from "vitest";
import { chemFromInput } from "../../chem/names";
import { parseSim, SIM_PRESETS } from "../apps";
import { ENTRIES } from "./catalog";
import { buildChain, dipoleSum, repeatLength } from "./chains";
import { ALN, BATIO3, CAF2, COPPER, CSCL, DIAMOND, GRAPHENE, GRAPHITE, IRON, MAGNESIUM, MGO, NACL, PEROVSKITE, PZT, QUARTZ, RUTILE, SILICON, ZNO, ZNS } from "./crystals";
import { cof, mackay, mof5, zif8 } from "./frameworks";
import { buildSupercell, cellCounts, coordination, dSpacing, dist, millerPlanes, neighbors, reduceCounts, type Structure } from "./lattice";
import { diffraction, penrose, PHI, vertices } from "./penrose";

/** 자리 i(원소 el의 첫 자리)의 배위 정보 */
function coord(st: Structure, el: string) {
  const i = st.sites.findIndex((s) => s.el === el);
  return coordination(neighbors(st, i));
}

describe("결정 · 가장 가까운 이웃 거리 (Å)", () => {
  it.each([
    ["NaCl Na–Cl", NACL, "Na", 2.82, 0.01],
    ["다이아몬드 C–C", DIAMOND, "C", 1.545, 0.01],
    ["규소 Si–Si", SILICON, "Si", 2.352, 0.01],
    ["구리 Cu–Cu", COPPER, "Cu", 2.556, 0.01],
    ["철 Fe–Fe", IRON, "Fe", 2.482, 0.01],
    ["CsCl Cs–Cl", CSCL, "Cs", 3.571, 0.01],
    ["석영 Si–O", QUARTZ, "Si", 1.61, 0.015],
    ["ZnO Zn–O", ZNO, "Zn", 1.98, 0.015],
    ["AlN Al–N", ALN, "Al", 1.89, 0.02],
    ["ZnS Zn–S", ZNS, "Zn", 2.342, 0.01],
    ["CaF₂ Ca–F", CAF2, "Ca", 2.365, 0.01],
    ["MgO Mg–O", MGO, "Mg", 2.106, 0.01],
    ["루틸 Ti–O", RUTILE, "Ti", 1.95, 0.02],
    ["흑연 C–C", GRAPHITE, "C", 1.423, 0.01],
    ["마그네슘 Mg–Mg", MAGNESIUM, "Mg", 3.19, 0.03],
  ] as const)("%s", (_n, st, el, d, tol) => {
    expect(Math.abs(coord(st, el).nn - d)).toBeLessThan(tol);
  });

  it("BaTiO₃ Ti–O는 1.8 ~ 2.2 Å로 갈라진다 (정방 변형)", () => {
    const c = coord(BATIO3, "Ti");
    expect(c.cn).toBe(6);
    const ds = c.shell.map((n) => n.d);
    expect(Math.min(...ds)).toBeGreaterThan(1.8);
    expect(Math.max(...ds)).toBeLessThan(2.25);
    expect(Math.max(...ds) - Math.min(...ds)).toBeGreaterThan(0.2);
  });
});

describe("배위수", () => {
  it.each([
    ["NaCl", NACL, "Na", 6],
    ["NaCl Cl", NACL, "Cl", 6],
    ["CsCl", CSCL, "Cs", 8],
    ["다이아몬드", DIAMOND, "C", 4],
    ["fcc 구리", COPPER, "Cu", 12],
    ["bcc 철", IRON, "Fe", 8],
    ["hcp 마그네슘", MAGNESIUM, "Mg", 12],
    ["석영 Si", QUARTZ, "Si", 4],
    ["석영 O", QUARTZ, "O", 2],
    ["형석 Ca", CAF2, "Ca", 8],
    ["형석 F", CAF2, "F", 4],
    ["루틸 Ti", RUTILE, "Ti", 6],
    ["루틸 O", RUTILE, "O", 3],
    ["ZnO Zn", ZNO, "Zn", 4],
    ["흑연 C", GRAPHITE, "C", 3],
    ["페로브스카이트 Ti", PEROVSKITE, "Ti", 6],
    ["PZT B 자리", PZT, "Zr", 6],
    ["BaTiO₃ Ba", BATIO3, "Ba", 12],
  ] as const)("%s → %i", (_n, st, el, cn) => {
    expect(coord(st, el).cn).toBe(cn);
  });
});

describe("단위 세포 조성 = 화학식", () => {
  it.each([
    ["NaCl", NACL, { Na: 1, Cl: 1 }],
    ["CsCl", CSCL, { Cs: 1, Cl: 1 }],
    ["CaF₂", CAF2, { Ca: 1, F: 2 }],
    ["TiO₂", RUTILE, { Ti: 1, O: 2 }],
    ["SiO₂", QUARTZ, { Si: 1, O: 2 }],
    ["ZnO", ZNO, { Zn: 1, O: 1 }],
    ["AlN", ALN, { Al: 1, N: 1 }],
    ["ZnS", ZNS, { Zn: 1, S: 1 }],
    ["MgO", MGO, { Mg: 1, O: 1 }],
    ["CaTiO₃", PEROVSKITE, { Ca: 1, Ti: 1, O: 3 }],
    ["BaTiO₃", BATIO3, { Ba: 1, Ti: 1, O: 3 }],
    ["C (다이아몬드)", DIAMOND, { C: 1 }],
    ["C (흑연)", GRAPHITE, { C: 1 }],
    ["C (그래핀)", GRAPHENE, { C: 1 }],
  ] as const)("%s", (_n, st, f) => {
    expect(reduceCounts(cellCounts(st))).toEqual(f);
  });

  it("단위 세포 속 원자 수 (NaCl 8 · 석영 9 · 루틸 6 · 다이아몬드 8 · hcp 2)", () => {
    expect(NACL.sites.length).toBe(8);
    expect(QUARTZ.sites.length).toBe(9);
    expect(RUTILE.sites.length).toBe(6);
    expect(DIAMOND.sites.length).toBe(8);
    expect(MAGNESIUM.sites.length).toBe(2);
  });

  it("PZT: Pb : (Zr+Ti) : O = 1 : 1 : 3, Zr 52 %", () => {
    const n = cellCounts(PZT);
    expect(n.Pb).toBe(1);
    expect((n.Zr ?? 0) + (n.Ti ?? 0)).toBeCloseTo(1, 6);
    expect(n.Zr).toBeCloseTo(0.52, 6);
    expect(n.O).toBe(3);
  });
});

describe("초세포 · 밀러 면", () => {
  it("NaCl 1×1×1: 꼭짓점·면 원자까지 27개, 결합은 Na–Cl만", () => {
    const b = buildSupercell(NACL, 1);
    expect(b.atoms.length).toBe(27);
    for (const [i, j] of b.bonds) expect(new Set([b.atoms[i]!.el, b.atoms[j]!.el])).toEqual(new Set(["Na", "Cl"]));
    expect(b.box.length).toBe(12);
  });

  it("석영: 상자 밖 O를 데려와 Si마다 사면체(O 4개)가 온전하다", () => {
    const b = buildSupercell(QUARTZ, 1);
    b.atoms.forEach((a, i) => {
      if (a.el !== "Si") return;
      const k = b.bonds.filter(([x, y]) => x === i || y === i).length;
      expect(k).toBe(4);
    });
  });

  it("3×3×3에서도 원자 1500개 아래 (성능 상한)", () => {
    for (const st of [NACL, DIAMOND, SILICON, CAF2, QUARTZ, RUTILE, BATIO3, PZT, ZNO, GRAPHITE]) expect(buildSupercell(st, 3).atoms.length).toBeLessThan(1500);
  });

  it("면 간격 d(hkl): 입방 a/√(h²+k²+l²)", () => {
    expect(dSpacing(NACL.cell, [1, 1, 1])).toBeCloseTo(5.6402 / Math.sqrt(3), 4);
    expect(dSpacing(NACL.cell, [2, 0, 0])).toBeCloseTo(5.6402 / 2, 4);
    // 육방: 1/d² = 4/3·(h²+hk+k²)/a² + l²/c²
    const d = dSpacing(QUARTZ.cell, [1, 0, 1]);
    expect(1 / d ** 2).toBeCloseTo((4 / 3) / 4.9134 ** 2 + 1 / 5.4052 ** 2, 6);
  });

  it("(111) 면이 단위 세포를 자르면 삼각형 둘, 2×2×2에서는 육각형도", () => {
    const b = buildSupercell(NACL, 1);
    const ps = millerPlanes(b.m, b.n, [1, 1, 1]);
    expect(ps.map((p) => p.length).sort()).toEqual([3, 3]);
    const b2 = buildSupercell(NACL, 2);
    expect(millerPlanes(b2.m, b2.n, [1, 1, 1]).map((p) => p.length).sort()).toEqual([3, 3, 3, 3, 6]);
  });

  it("분극을 뒤집으면 Ti가 반대쪽으로", () => {
    const up = buildSupercell(BATIO3, 1, 1).atoms.find((a) => a.el === "Ti")!;
    const dn = buildSupercell(BATIO3, 1, -1).atoms.find((a) => a.el === "Ti")!;
    expect(up.p[2]).toBeGreaterThan(BATIO3.cell.c / 2);
    expect(dn.p[2]).toBeLessThan(BATIO3.cell.c / 2);
  });
});

describe("고분자 사슬", () => {
  it("폴리에틸렌 지그재그: C–C 1.54 Å, 반복 길이 ≈ 2.54 Å", () => {
    expect(repeatLength("pe")).toBeGreaterThan(2.5);
    expect(repeatLength("pe")).toBeLessThan(2.6);
  });
  it("PTFE 나선은 지그재그보다 조금 짧다 (CF₂ 하나에 ≈ 1.30 Å)", () => {
    expect(repeatLength("ptfe") / 2).toBeGreaterThan(1.25);
    expect(repeatLength("ptfe") / 2).toBeLessThan(1.32);
  });
  it("PVDF β상은 C–F 쌍극자가 한쪽으로 모이고, α상(TGTG̅)은 많이 상쇄된다", () => {
    const b = buildChain("pvdf", 6, "beta");
    const a = buildChain("pvdf", 3, "alpha");
    const perp = (ch: ReturnType<typeof buildChain>) => {
      const s = dipoleSum(ch);
      const along = s[0] * ch.axis[0] + s[1] * ch.axis[1] + s[2] * ch.axis[2];
      return Math.hypot(s[0] - along * ch.axis[0], s[1] - along * ch.axis[1], s[2] - along * ch.axis[2]);
    };
    expect(perp(b) / 6).toBeGreaterThan(1);
    expect(perp(a) / 6).toBeLessThan(perp(b) / 6);
  });
  it("모든 사슬의 결합 길이가 0.9 ~ 1.8 Å (원자가 겹치지 않는다)", () => {
    for (const id of ["pe", "pvc", "ptfe", "nylon66", "pet", "ps", "pvdf"] as const) {
      const ch = buildChain(id, 3);
      for (const [a, b] of ch.bonds) {
        const d = dist(ch.atoms[a]!.p, ch.atoms[b]!.p);
        expect(d, `${id} ${ch.atoms[a]!.el}-${ch.atoms[b]!.el}`).toBeGreaterThan(0.9);
        expect(d, `${id} ${ch.atoms[a]!.el}-${ch.atoms[b]!.el}`).toBeLessThan(1.8);
      }
    }
  });
});

describe("골격 물질 모식도", () => {
  it("MOF-5: Zn₄O 덩이 8개, BDC 12개 — Zn 32 · 링커 고리 C 72", () => {
    const f = mof5();
    expect(f.atoms.filter((a) => a.el === "Zn").length).toBe(32);
    expect(f.atoms.filter((a) => a.el === "C").length).toBe(12 * 8);
  });
  it("ZIF-8: 소달라이트 케이지 = Zn 24개, 이미다졸 다리 36개", () => {
    const f = zif8();
    expect(f.atoms.filter((a) => a.el === "Zn").length).toBe(24);
    expect(f.atoms.filter((a) => a.el === "N").length).toBe(72);
  });
  it("COF-1·COF-5 격자 상수가 실험값과 4 % 안 (15.42 Å, 29.7 Å)", () => {
    expect(Math.abs(cof("cof1", 1).a / 15.42 - 1)).toBeLessThan(0.04);
    expect(Math.abs(cof("cof5", 1).a / 29.7 - 1)).toBeLessThan(0.04);
  });
  it("COF 결합 길이가 1.0 ~ 1.8 Å", () => {
    for (const k of ["cof1", "cof5"] as const) {
      const f = cof(k, 1.5);
      for (const [a, b] of f.bonds) {
        const d = dist(f.atoms[a]!.p, f.atoms[b]!.p);
        expect(d, `${k} ${f.atoms[a]!.el}-${f.atoms[b]!.el}`).toBeGreaterThan(1.0);
        expect(d, `${k} ${f.atoms[a]!.el}-${f.atoms[b]!.el}`).toBeLessThan(1.8);
      }
    }
  });
  it("매케이 클러스터 54원자", () => {
    expect(mackay().atoms.length).toBe(54);
  });
});

describe("준결정 (펜로즈 P3)", () => {
  it("굵은 / 얇은 마름모 수 → 황금비 (2 % 안)", () => {
    const { tris, rhombs } = penrose(8);
    const t0 = tris.filter((t) => t.color === 0).length;
    const t1 = tris.filter((t) => t.color === 1).length;
    expect(Math.abs(t1 / t0 / PHI - 1)).toBeLessThan(0.02);
    const thick = rhombs.filter((r) => r.thick).length;
    const thin = rhombs.length - thick;
    expect(Math.abs(thick / thin / PHI - 1)).toBeLessThan(0.02);
  });
  it("마름모 모양: 굵은 72°, 얇은 36°", () => {
    const { rhombs } = penrose(3);
    const angle = (r: (typeof rhombs)[number]) => {
      const [B, A, Cc] = r.pts;
      const u = [B[0] - A[0], B[1] - A[1]];
      const v = [Cc[0] - A[0], Cc[1] - A[1]];
      return (Math.acos((u[0]! * v[0]! + u[1]! * v[1]!) / Math.hypot(u[0]!, u[1]!) / Math.hypot(v[0]!, v[1]!)) * 180) / Math.PI;
    };
    for (const r of rhombs) expect([36, 72, 108, 144].some((a) => Math.abs(angle(r) - a) < 0.01)).toBe(true);
  });
  it("회절 무늬가 10회 대칭 (36° 돌린 무늬와 상관계수 > 0.85, 90° 돌린 것보다 확실히 높다)", () => {
    const { rhombs } = penrose(4);
    const pts = vertices(rhombs);
    const size = 61;
    const I = diffraction(pts, 1 / PHI ** 4, size);
    const half = (size - 1) / 2;
    const corr = (rot: number) => {
      const xs: number[] = [];
      const ys: number[] = [];
      for (let j = 0; j < size; j++)
        for (let i = 0; i < size; i++) {
          const x = i - half;
          const y = j - half;
          const r = Math.hypot(x, y);
          if (r < 3 || r > half - 2) continue;
          const t = Math.atan2(y, x) + rot;
          const u = Math.round(r * Math.cos(t) + half);
          const v = Math.round(r * Math.sin(t) + half);
          xs.push(I[j * size + i]!);
          ys.push(I[v * size + u]!);
        }
      const mx = xs.reduce((s, x) => s + x, 0) / xs.length;
      const my = ys.reduce((s, x) => s + x, 0) / ys.length;
      let sxy = 0;
      let sxx = 0;
      let syy = 0;
      xs.forEach((x, k) => {
        sxy += (x - mx) * (ys[k]! - my);
        sxx += (x - mx) ** 2;
        syy += (ys[k]! - my) ** 2;
      });
      return sxy / Math.sqrt(sxx * syy);
    };
    const c36 = corr(Math.PI / 5);
    expect(c36).toBeGreaterThan(0.85);
    expect(c36 - corr(Math.PI / 2)).toBeGreaterThan(0.1);
    expect(c36).toBeGreaterThan(corr(Math.PI / 2));
  });
});

describe("입력 이름 → 재료 상자", () => {
  it.each([
    ["석영", "quartz"],
    ["quartz", "quartz"],
    ["PZT", "pzt"],
    ["NaCl", "nacl"],
    ["다이아몬드", "diamond"],
    ["PVDF", "pvdf"],
    ["MOF-5", "mof5"],
    ["COF-5", "cof5"],
    ["ZIF-8", "zif8"],
    ["준결정", "penrose"],
    ["펜로즈 타일링", "penrose"],
    ["BaTiO3", "batio3"],
    ["폴리에틸렌", "pe"],
    ["테플론", "ptfe"],
    ["면심 입방", "cu"],
    ["페로브스카이트", "perovskite"],
  ])("%s → %s", (input, id) => {
    const p = parseSim(input);
    expect(p?.app).toBe("material");
    expect(p?.preset).toBe(id);
    // 화학 구조식 이름으로 먼저 잡히지 않는다 (SMILES로 '추측'만 되면 시트가 수식 쪽으로 넘긴다)
    const c = chemFromInput(input);
    expect(!c || c.guessed).toBe(true);
  });

  it("목록의 모든 재료에 프리셋이 있다", () => {
    for (const e of ENTRIES) expect(SIM_PRESETS.some((p) => p.app === "material" && p.preset === e.id), e.id).toBe(true);
  });
});

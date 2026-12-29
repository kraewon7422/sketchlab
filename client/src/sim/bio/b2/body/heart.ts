/**
 * 심장 박동 주기 — 시간에 따라 변하는 탄성(time-varying elastance) 좌심실 모형.
 *   P_lv = E(t)·(V − V0)  (Suga & Sagawa 1974, Circ Res 35:117)
 *   E(t) = (Emax − Emin)·En(t) + Emin, En = 이중 Hill 함수 (Stergiopulos, Meister, Westerhof 1996, Am J Physiol 270:H2050;
 *   계수는 Simaan et al. 2009, IEEE TBME 56:1016 — tn = t/Tmax, Tmax = 0.2 + 0.1555·tc)
 *   좌심방도 같은 꼴(작은 탄성, 심실보다 먼저 수축), 대동맥 = 2요소 Windkessel(탄성 C_a + 말초 저항 R_s),
 *   정맥 = 큰 탄성 그릇. 판막(승모판·대동맥판)은 한쪽으로만 흐르는 다이오드 + 작은 저항.
 * 닫힌 고리라 피의 양이 보존된다. 여러 번 뛰게 해 정상 상태가 된 마지막 한 주기를 기록한다.
 */

export interface HeartCycle {
  hr: number;
  /** 한 주기 길이 (s) */
  tc: number;
  /** 표본 시각 (s, 0 = 심실 수축 시작 = QRS) */
  t: Float64Array;
  plv: Float64Array;
  vlv: Float64Array;
  pla: Float64Array;
  vla: Float64Array;
  pao: Float64Array;
  /** 판막 열림 (1/0) */
  mitral: Uint8Array;
  aortic: Uint8Array;
  edv: number;
  esv: number;
  sv: number;
  ef: number;
  /** L/min */
  co: number;
  sys: number;
  dia: number;
  /** 판막 사건 시각 (s): 승모판 닫힘(QRS 앞이면 음수) · 대동맥판 열림 · 대동맥판 닫힘 · 승모판 열림 */
  ev: { mc: number; ao: number; ac: number; mo: number };
  /** 심방 수축 시작 시각 (s, 주기 안) — ECG의 P파 */
  atrial: number;
  /** 심실 수축 끝(T파 무렵) 시각 */
  tEnd: number;
}

const P = {
  emax: 2.6, // mmHg/mL (75 bpm)
  emin: 0.06,
  v0: 10,
  laMax: 0.28,
  laMin: 0.15,
  laV0: 4,
  ca: 1.15, // mL/mmHg 대동맥 탄성
  rs: 1.0, // mmHg·s/mL 말초 저항
  cv: 30, // 정맥 탄성
  rv: 0.012, // 정맥 → 좌심방
  rm: 0.006, // 승모판
  ra: 0.003, // 대동맥판
  total: 545, // 순환하는 피의 (늘어난) 양 mL — 정상 상태 압력을 맞추는 값
};

/** 이중 Hill 활성 함수 (최댓값 1로 맞춤) */
export function activation(t: number, tc: number): number {
  const tmax = 0.2 + 0.1555 * tc;
  const tn = (((t % tc) + tc) % tc) / tmax;
  const a = Math.pow(tn / 0.7, 1.9);
  const b = Math.pow(tn / 1.17, 21.9);
  return (1.55 * (a / (1 + a))) / (1 + b);
}

/** 그 심박에서의 수축기 끝 탄성 (ESPVR 기울기, mmHg/mL) — 교감 신경 효과 포함 */
export function emaxAt(hr: number): number {
  return P.emax * (1 + 1.2 * (Math.max(0, hr - 75) / 105));
}

const cache = new Map<number, HeartCycle>();

export function simulateHeart(hrIn: number): HeartCycle {
  const hr = Math.round(hrIn);
  const hit = cache.get(hr);
  if (hit) return hit;
  const tc = 60 / hr;
  // 교감 신경: 심박이 빠를 때 수축력(Emax)과 정맥 긴장(되돌아오는 피)이 함께 오른다 — 없으면 빠른 맥에서 박출량이 무너진다
  const symp = Math.max(0, hr - 75) / 105;
  const emax = emaxAt(hr);
  const total = P.total + 260 * symp;
  const rs = P.rs * (1 - 0.45 * symp); // 운동 중 근육 혈관 확장
  const dt = 0.0001;
  const steps = Math.round(tc / dt);
  // 심방 수축은 QRS보다 약 0.1 s 먼저 시작해 심실 수축 직전에 끝난다 (P파는 그보다 조금 앞 — PR 간격 ≈ 0.16 s)
  const pr = Math.min(0.1, tc * 0.16);
  const atrial = tc - pr;
  const laAct = (t: number) => {
    const s = (((t - atrial) % tc) + tc) % tc;
    const dur = Math.min(0.12, tc * 0.19);
    return s < dur ? Math.sin((Math.PI * s) / dur) ** 2 : 0;
  };
  let vlv = 120;
  let vla = 50;
  let pao = 90;
  let vven = total - vlv - vla - pao * P.ca;
  const N = 400;
  const out = {
    t: new Float64Array(N),
    plv: new Float64Array(N),
    vlv: new Float64Array(N),
    pla: new Float64Array(N),
    vla: new Float64Array(N),
    pao: new Float64Array(N),
    mitral: new Uint8Array(N),
    aortic: new Uint8Array(N),
  };
  const beats = 14;
  let mo = 0;
  let mc = 0;
  let ao = 0;
  let ac = 0;
  const closes: number[] = [];
  let pm = false;
  let pa = false;
  for (let b = 0; b < beats; b++) {
    const last = b === beats - 1;
    for (let i = 0; i < steps; i++) {
      const t = i * dt;
      const e = (emax - P.emin) * activation(t, tc) + P.emin;
      const plv = e * (vlv - P.v0);
      const ela = (P.laMax - P.laMin) * laAct(t) + P.laMin;
      const pla = ela * (vla - P.laV0);
      const pven = vven / P.cv;
      const qv = (pven - pla) / P.rv;
      const qm = pla > plv ? (pla - plv) / P.rm : 0;
      const qa = plv > pao ? (plv - pao) / P.ra : 0;
      const qs = (pao - pven) / rs;
      if (last) {
        const m = qm > 0;
        const a = qa > 0;
        if (i > 0) {
          if (pm && !m) closes.push(t);
          if (!pm && m && t > tc * 0.25 && !mo) mo = t;
          if (!pa && a && !ao) ao = t;
          if (pa && !a && !ac) ac = t;
        }
        pm = m;
        pa = a;
        const k = Math.floor((i * N) / steps);
        if (Math.floor(((i - 1) * N) / steps) !== k || i === 0) {
          out.t[k] = t;
          out.plv[k] = plv;
          out.vlv[k] = vlv;
          out.pla[k] = pla;
          out.vla[k] = vla;
          out.pao[k] = pao;
          out.mitral[k] = m ? 1 : 0;
          out.aortic[k] = a ? 1 : 0;
        }
      } else {
        pm = qm > 0;
        pa = qa > 0;
      }
      vlv += (qm - qa) * dt;
      vla += (qv - qm) * dt;
      pao += ((qa - qs) / P.ca) * dt;
      vven += (qs - qv) * dt;
    }
  }
  let edv = 0;
  let esv = Infinity;
  let sys = 0;
  let dia = Infinity;
  for (let k = 0; k < N; k++) {
    edv = Math.max(edv, out.vlv[k]!);
    esv = Math.min(esv, out.vlv[k]!);
    sys = Math.max(sys, out.pao[k]!);
    dia = Math.min(dia, out.pao[k]!);
  }
  // 승모판 닫힘 = 대동맥판 열림 바로 앞의 닫힘 (심방 수축 뒤 QRS 전에 닫히면 음수 시각이 된다)
  let best = Infinity;
  for (const c of closes) {
    const d = (((ao - c) % tc) + tc) % tc;
    if (d < best) {
      best = d;
      mc = ao - d;
    }
  }
  const sv = edv - esv;
  const res: HeartCycle = { hr, tc, ...out, edv, esv, sv, ef: sv / edv, co: (sv * hr) / 1000, sys, dia, ev: { mc, ao, ac, mo }, atrial, tEnd: ac + 0.04 };
  cache.set(hr, res);
  return res;
}

/** 합성 심전도 (mV) — P · Q · R · S · T 가우스 합 (McSharry et al. 2003, IEEE TBME 50:289의 생각을 시각만 맞춰 단순화) */
export function ecg(t: number, c: HeartCycle): number {
  const tc = c.tc;
  const g = (mu: number, a: number, w: number) => {
    let d = t - mu;
    d -= Math.round(d / tc) * tc; // 주기적으로
    return a * Math.exp(-(d * d) / (2 * w * w));
  };
  const pT = c.atrial - 0.04;
  const tT = c.ev.ac - 0.07;
  return g(pT, 0.15, 0.022) + g(-0.025, -0.12, 0.008) + g(0, 1.1, 0.011) + g(0.028, -0.25, 0.01) + g(tT, 0.32, 0.045);
}

export type Phase = "fill" | "ivc" | "eject" | "ivr";

/** 주기 안 시각 → 단계 (충만기 · 등용적 수축 · 박출 · 등용적 이완) */
export function phaseAt(t: number, c: HeartCycle): Phase {
  let s = ((t % c.tc) + c.tc) % c.tc;
  if (c.ev.mc < 0 && s >= c.ev.mc + c.tc) s -= c.tc;
  if (s < c.ev.mc) return "fill";
  if (s < c.ev.ao) return "ivc";
  if (s < c.ev.ac) return "eject";
  if (s < c.ev.mo) return "ivr";
  return "fill";
}

/** 표본 보간 */
export function sampleAt(arr: Float64Array, t: number, c: HeartCycle): number {
  const s = ((t % c.tc) + c.tc) % c.tc;
  const f = (s / c.tc) * arr.length;
  const i = Math.floor(f) % arr.length;
  const j = (i + 1) % arr.length;
  const u = f - Math.floor(f);
  return arr[i]! * (1 - u) + arr[j]! * u;
}

export const HEART_PARAMS = P;

/**
 * 1차·2차 면역 반응 — 작은 ODE 모형 (시간 단위: 일).
 *   P  항원/병원체: 감염이면 증식(r), 백신(죽은·조각 항원)이면 증식하지 않는다. 항체가 붙어 제거된다.
 *   E  형질 세포(항체를 만드는 B 세포): 처음 만나는 항원은 수가 적은 미접촉 B 세포에서 출발해 클론 증식이 필요하다(늦다),
 *      기억 세포 M이 있으면 그 수만큼 곧바로 많이 시작한다(빠르다).
 *   AM IgM (1차 반응에서 먼저), AG IgG (클래스 전환 뒤, 2차 반응에서 대부분)
 *   M  기억 B 세포 — 반응 동안 만들어져 오래 남는다.
 * 교과서 곡선(Janeway's Immunobiology 10판 그림 11.x · 생명과학Ⅰ 교과서)의 모양 — 1차: 지연 ~7일, IgM 먼저,
 * 2차: 지연 2~3일, IgG가 10~100배 많고 오래 간다 — 을 재현하도록 고른 어림 계수.
 */

export interface ImmEvent {
  day: number;
  kind: "antigen" | "infection";
}

export interface ImmSeries {
  day: Float64Array;
  P: Float64Array;
  AM: Float64Array;
  AG: Float64Array;
  E: Float64Array;
  M: Float64Array;
}

/** 이 병원체 양을 넘으면 증상이 나타난다고 본다 */
export const SYMPTOM = 1e4;
const r = 1.6; // 병원체 증식률 /일
const Kcap = 1e7; // 몸 안 최대치
const K = 50; // 항원 반쯤 자극
const kA = 0.004; // 항체에 의한 제거

export function simulateImmune(events: ImmEvent[], days = 60, dt = 0.005): ImmSeries {
  const n = Math.round(days * 10) + 1; // 0.1일 간격 기록
  const o: ImmSeries = { day: new Float64Array(n), P: new Float64Array(n), AM: new Float64Array(n), AG: new Float64Array(n), E: new Float64Array(n), M: new Float64Array(n) };
  let P = 0;
  let rep = 0; // 지금 항원이 증식하는가
  let N = 1; // 미접촉 B 세포 중 활성된 것 (클론)
  let En = 0;
  let Em = 0;
  let AM = 0;
  let AG = 0;
  let M = 0;
  let Mi = 0;
  let sw = 0; // 클래스 전환된 비율
  const ev = [...events].sort((a, b) => a.day - b.day);
  let ei = 0;
  let k = 0;
  for (let t = 0; k < n; t += dt) {
    while (ei < ev.length && ev[ei]!.day <= t + 1e-9) {
      const e = ev[ei++]!;
      if (e.kind === "antigen") {
        P += 1000;
        rep = 0;
      } else {
        P += 10;
        rep = 1;
      }
    }
    if (t >= k * 0.1 - 1e-9) {
      o.day[k] = k * 0.1;
      o.P[k] = P;
      o.AM[k] = AM;
      o.AG[k] = AG;
      o.E[k] = En + Em;
      o.M[k] = M;
      k++;
    }
    const act = P / (P + K);
    // 미접촉 B 세포 클론: 항원이 있으면 하루 ~2배로 증식 (≈ 7일이면 수백 배)
    const dN = act * 0.75 * N - 0.3 * (1 - act) * (N - 1); // 항원이 사라지면 클론은 줄어든다
    // 형질 세포 ① 미접촉 클론에서 (IgM → 늦게 IgG로 전환) ② 기억 세포에서 곧바로 (이미 전환됨 → IgG)
    const dEn = act * 0.01 * N - 0.35 * En;
    const dEm = act * 18 * M - 0.5 * Em;
    // 기억 세포는 배중심에서 몇 주 걸려 성숙한다 (Mi → M)
    const dMi = act * 0.02 * N - 0.08 * Mi;
    const dM = 0.08 * Mi - 0.002 * M;
    const dsw = act * 0.05 * (1 - sw);
    const dAM = 8 * En * (1 - sw) - 0.25 * AM; // IgM 반감기 ~3일
    const dAG = En * sw + Em - 0.033 * AG; // IgG 반감기 ~3주
    const growth = rep ? r * P * (1 - P / Kcap) : 0;
    // 항체가 병원체를 덮어 제거 (백신 항원은 대부분 스스로 사라지므로 항체 제거를 약하게)
    const dP = growth - kA * (rep ? 1 : 0.05) * (AM * 0.6 + AG) * P - (rep ? 0 : 0.35 * P);
    N = Math.max(1, N + dN * dt);
    En = Math.max(0, En + dEn * dt);
    Em = Math.max(0, Em + dEm * dt);
    Mi += dMi * dt;
    M += dM * dt;
    sw = Math.min(1, sw + dsw * dt);
    AM += dAM * dt;
    AG += dAG * dt;
    P = Math.max(0, P + dP * dt);
    if (P < 1e-3) P = 0;
  }
  return o;
}

/** 배열에서 [from, to) 날 사이 최댓값과 그 날 */
export function peakIn(s: ImmSeries, arr: Float64Array, from: number, to: number): { v: number; day: number } {
  let v = 0;
  let day = from;
  for (let i = 0; i < s.day.length; i++) {
    const d = s.day[i]!;
    if (d < from || d >= to) continue;
    if (arr[i]! > v) {
      v = arr[i]!;
      day = d;
    }
  }
  return { v, day };
}

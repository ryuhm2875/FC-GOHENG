// 1대1·경합·공 획득
// 경기장 시뮬레이션(sim.js)에서 역할별로 나눈 모듈
import { rand, range, clamp } from "../../rng.js";
import { PEN_FOUL, boxCutOf, RUN, DRIB, BOD_K, OV, other, dirOf, ox, oy, hyp, sig, threat, OUT_K, gkOf, emit, launch, give, loose } from "./base.js";
import { landLoose } from "./possession.js";
import { shoot } from "./shoot.js";
import { setRestart } from "./restart.js";

// ── 판단 ──
// 패스 길에서 가로채일 확률 (실제로 차기 전 판단에도, 찬 순간 결과를 정할 때도 같은 계산)
export function laneRisk(S, from, to, tp, air) {
  const b = S.ball, d = hyp(tp[0] - b.x, tp[1] - b.y);
  const T = air ? 0.35 + d / 26 : 0.12 + d / 15.5;
  const opp = other(from.team);
  const passQ = from.st.pass, list = [];
  let keep = 1;
  for (const o of S.P) {
    if (o.team !== opp) continue;
    if (o.pos === "GK" && !(ox(from.team, tp[0]) > 93 && Math.abs(tp[1] - 34) < 12)) continue;
    let s = ((o.x - b.x) * (tp[0] - b.x) + (o.y - b.y) * (tp[1] - b.y)) / Math.max(1, d * d);
    s = clamp(s, 0.05, 1);
    if (air && s < 0.85) continue;
    const lx = b.x + (tp[0] - b.x) * s, ly = b.y + (tp[1] - b.y) * s;
    const dl = hyp(o.x - lx, o.y - ly);
    const tb = 0.1 + s * T;
    const to_ = Math.max(0, dl - (o.pos === "GK" ? 1.6 : 0.9)) / (7.6 * o.pace) + 0.22 + (o.stun > 0 ? 0.4 : 0);
    let pi = sig((tb - to_) * 5) * (air ? 0.5 : S.ik) * Math.exp((o.st.def - passQ) / 70) * (ox(from.team, lx) > 70 ? S.ft : 1);
    if (s > 0.92 && to) { const tr = hyp(to.x - tp[0], to.y - tp[1]) / (7.6 * to.pace); pi *= clamp(1.4 - (to_ - tr) * 1.5, 0.3, 1.4); }
    pi = clamp(pi, 0, 0.92);
    if (pi > 0.01) { list.push([o, pi, [lx, ly], s]); keep *= 1 - pi; }
  }
  if (air && to) {                          // 공중볼은 떨어지는 자리에서 경합: 받는 선수보다 수비가 가까우면 손해
    let dD = 99; for (const o of S.P) if (o.team === opp && o.ri) dD = Math.min(dD, hyp(o.x - tp[0], o.y - tp[1]));
    const dR = hyp(to.x - tp[0], to.y - tp[1]);
    keep *= clamp(0.5 + (dD - dR) / 8, 0.15, 0.92);
  }
  return { risk: 1 - keep, list, T };
}

// 공 가진 선수의 판단: 슈팅 / 패스 / 드리블 / 걷어 내기
// 값 = 공을 지킨 채 그 자리에 있을 때의 위협(+기본 소유 가치), 잃으면 상대가 그 자리에서 갖는 위협만큼 손해
export const keepV = (ax, ay) => threat(ax, ay) + 0.012;
export const lossV = (ax, ay) => threat(105 - ax, 68 - ay) + 0.012;
// 골키퍼와 1 대 1: 공 가진 선수 앞(골문 쪽)에 수비가 없음
export function oneOnOne(S, H) {
  if (H.pos === "GK" || H.me && S.bias?.me) return false;
  const team = H.team, hx = ox(team, H.x), hy = oy(team, H.y);
  if (hx < 72 || hx > 100 || Math.abs(hy - 34) > 15) return false;                                  // 측면 끝에서는 1 대 1이 아님 (각이 없음)
  for (const o of S.P) {
    if (o.team === team || !o.ri || o.pos === "GK") continue;
    const dx = ox(team, o.x) - hx, dy = Math.abs(oy(team, o.y) - hy);
    if (dx > -1.5 && dy < dx * 0.55 + 3 && hyp(dx, dy) < 26) return false;
  }
  return true;
}
// 1 대 1 처리: 골키퍼가 각을 좁히며 나오고, 공격수는 일찍 차거나·골키퍼를 제치거나·칩슛
export function oneOnOneAct(S, H) {
  const team = H.team, g = dirOf(team), gk = gkOf(S, other(team));
  if (!gk) return false;
  const hx = ox(team, H.x), hy = oy(team, H.y), dGoal = hyp(105 - hx, 34 - hy);
  if (S.oneOn !== H) { S.oneOn = H; emit(S, "gkOut", { gk: gk.name, by: H.name, team, me: H.me }); }
  const gx = team === "us" ? 105 : 0, k = clamp(0.45 - dGoal / 120, 0.22, 0.42);
  if (!(gk.stun > 0)) gk.ov = OV(gx + (H.x - gx) * k, 34 + (H.y - 34) * k, RUN + 0.6, "recv");    // 각을 좁히며 나옴
  const dk = hyp(gk.x - H.x, gk.y - H.y), gkOut = Math.abs(ox(team, gk.x) - 105) > 5;
  if (gk.stun > 0 && dGoal < 20) { shoot(S, H, {}); return true; }                                 // 골키퍼를 제쳤으면 빈 골문으로
  if (dk < 6.5 && !(gk.stun > 0) && hx < 99) {
    if (rand() < 0.3 + (H.st.drib - 50) / 140) {                                                    // 골키퍼까지 제침
      const side = hy < 34 ? 1 : -1;
      H.ov = OV(clamp(H.x + g * 4, 2, 103), clamp(H.y + side * 5.5, 3, 65), DRIB + 1, "carry");
      gk.stun = 1.3; gk.ov = OV(gk.x, gk.y + (H.y < gk.y ? -1 : 1) * 1.2, 2, "recv");
      emit(S, "roundGK", { by: H.name, team, me: H.me });
      S.decideAt = S.t + 0.55; return true;
    }
    shoot(S, H, {}); return true;
  }
  if (gkOut && dGoal > 10 && dGoal < 26 && dk > 4.5 && rand() < 0.18) { shoot(S, H, { kind: "chip" }); return true; }   // 나와 있는 골키퍼 머리 위로
  if (dGoal <= 12) { shoot(S, H, {}); return true; }
  H.ov = OV(clamp(H.x + g * 6, 2, 103), clamp(H.y + (34 - H.y) * 0.3, 3, 65), DRIB + 0.8, "carry");   // 골문 쪽으로 몰고 감
  S.decideAt = S.t + 0.3; return true;
}
// 그 자리에서 가장 가까운 상대 필드 선수의 빠르기 (뒷공간 경주 상대)
export function foePace(S, foe, at) {
  let best = null, bd = 99;
  for (const o of S.P) { if (o.team !== foe || !o.ri || o.pos === "GK") continue; const d = hyp(o.x - at[0], o.y - at[1]); if (d < bd) { bd = d; best = o; } }
  return best ? best.pace : 1;
}

// ── 몸싸움 (태클) ──
export function duels(S) {
  const H = S.holder;
  if (!H || H.pos === "GK" || S.stage || S.scur || S.phase !== "play") return;
  const fresh = S.t - (S.wonAt ?? -9);                     // 공을 막 따낸 직후에는 상대도 자리를 잡느라 바로 태클하지 못함
  for (const d of S.P) {
    if (d.team === H.team || d.pos === "GK" || d.cool > S.t || d.stun > 0) continue;
    if (fresh < (S.style[d.team]?.press ? 0.4 : 0.9)) continue;
    if (hyp(d.x - H.x, d.y - H.y) > 1.7) { d.eng = 0; continue; }
    const hx = ox(H.team, H.x), hy = oy(H.team, H.y), pen = hx > 88.5 && Math.abs(hy - 34) < 20;   // 박스 안
    if (!d.eng) { d.eng = S.t + range(0.3, 0.6); continue; }          // 붙자마자 들어가지 않고 잠깐 맞섬 (그사이 패스할 수 있음)
    if (S.t < d.eng && !(pen && rand() < boxCutOf(H.team))) continue;         // 박스 안에서는 오래 버티지 않고 발을 넣는다 (§94 페널티킥, §98 공격 팀별)
    d.cool = S.t + range(1.0, 1.6); d.eng = 0;
    const rough = S.style[d.team]?.rough ? 1.5 : 1;
    const inPlan = S.plan && !S.plan.recycle && S.plan.team === H.team;
    const building = S.plan?.build && S.plan.team === H.team;
    let p = clamp((S.tk * (ox(H.team, H.x) > 70 ? S.ft : 1) + (d.st.def - H.st.drib) / 85 + (d.bod - H.bod) / BOD_K) * (inPlan ? (S.brk?.[H.team] ?? S.brk0) : 1) * (building ? 0.75 : 1), 0.04, 0.75);
    const r = rand();
    if (r < p) {
      const keep = rand() < 0.75;                            // 뺏어서 가짐 / 발로 쳐 내 흘러감 (해설이 '빼앗았다'라고 말해도 되는지, §90)
      const toTouch = Math.abs(H.y - 34) > 23 && rand() < OUT_K.touchTackle;   // 터치라인 가까이에서는 발을 뻗어 밖으로 걷어 냄: 상대 스로인 (§90)
      emit(S, "tackle", { by: d.name, team: d.team, victim: H.name, me: d.me, victimMe: H.me, x: ox(d.team, H.x), loose: !keep || toTouch, out: toTouch });
      H.stun = 0.5; H.ov = null;
      if (toTouch) { S.last = d; S.lastTeam = d.team; S.holder = null; launch(S, clamp(H.x + range(-3, 3), 2, 103), H.y < 34 ? -1.5 : 69.5, { h: 0.6, kind: "deflect", then: S2 => landLoose(S2) }); }
      else if (keep) give(S, d);
      else { S.last = d; S.lastTeam = d.team; loose(S, dirOf(d.team) * range(2, 6), range(-4, 4)); }
      return;
    }
    if (r < p + 0.05 * rough * (pen ? PEN_FOUL[H.team] : 1) && !(S.noFoulUntil > S.t)) {   // 반칙 (내 수비 장면 직후 몇 초는 없음). 박스 안은 더 자주
      const card = rand() < (pen ? 0.35 : 0.14 * rough);
      emit(S, "foul", { by: d.name, team: d.team, victim: H.name, me: d.me, victimMe: H.me, card, pen, x: hx, y: hy });
      d.stun = 0.4;
      if (pen && !S.noPen?.[H.team]) return setRestart(S, "pk", H.team);
      return setRestart(S, "fk", H.team, H.x, H.y);
    }
    // 제쳤다
    d.stun = 0.7;
    emit(S, "beat", { by: H.name, team: H.team, victim: d.name, me: H.me, victimMe: d.me, x: ox(H.team, H.x) });
    S.decideAt = Math.min(S.decideAt, S.t + 0.2);
    return;
  }
}
// 흘러 있는 공 줍기
export function pickup(S) {
  if (S.holder || S.ball.fl || S.phase !== "play") return;
  const b = S.ball;
  let best = null, bd = 1.5;
  for (const p of S.P) { if (S.pickOnly && p !== S.pickOnly) continue; const d = hyp(p.x - b.x, p.y - b.y) - (p.pos === "GK" && ox(p.team, b.x) < 16 ? 0.8 : 0); if (d < bd) { bd = d; best = p; } }
  if (best) {
    const prev = S.poss;
    give(S, best);
    if (prev !== best.team) emit(S, "win", { by: best.name, team: best.team, me: best.me, x: ox(best.team, b.x) });
  }
}

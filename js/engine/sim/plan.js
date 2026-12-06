// 빌드업 계획(대본 없이 공을 옮기는 순서)
// 경기장 시뮬레이션(sim.js)에서 역할별로 나눈 모듈
import { rand, range, int, clamp } from "../../rng.js";
import { PLAYS } from "../../../data/match.js";
import { RUN, SPRINT, DRIB, OV, dirOf, ox, oy, hyp, xgAt, emit, SIMK } from "./base.js";
import { offLine } from "./shape.js";
import { passTo } from "./possession.js";
import { shoot } from "./shoot.js";
import { step } from "./loop.js";

// ── 공격 계획 (data/match.js의 PLAYS) ──
// 공을 잡은 팀은 공격 방식 하나를 정하고(측면, 침투, 롱볼, 역습…), 단계마다 그 자리로 공을 보냄.
// 패스가 끊기는지, 몸싸움에서 지는지는 실제 위치(패스 길, 거리)로 정해지고, brk가 팀 전력 차이를 반영함
const OPEN_PLAYS = PLAYS.filter(p => !["corner", "freekick", "penalty", "throwin"].includes(p.id));
function zoneY(spec, side) {
  if (typeof spec === "number") return spec;
  if (spec === "W") return side < 0 ? 7.5 : 60.5;
  if (spec === "H") return side < 0 ? 20 : 48;
  if (spec === "WO") return side < 0 ? 60.5 : 7.5;   // 반대편 측면 (방향 전환 패스를 차는 쪽)
  if (spec === "HO") return side < 0 ? 48 : 20;
  if (spec === "PF") return side < 0 ? 41 : 27;      // 크로스를 올리는 쪽에서 먼 골대 앞 (§130 반대편 포스트)
  return 34 + side * 3;
}
export function endPlan(S) {
  if (S.plan) for (const p of S.P) if (p.ov?.plan) p.ov = null;
  S.plan = null;
}
// 계획의 단계 자리 (그 팀 기준 좌표 → 경기장 절대 좌표). off는 공격 시작 때 한 번 정해진 ±2~3m 자리 오프셋 (§99)
// off는 그 팀 기준 좌표라 상대 팀은 경기장 좌표로 옮길 때 방향이 뒤집힘
function planZone(P, step) {
  const sg = dirOf(P.team);
  const x = ox(P.team, step.at[0]) + sg * (P.off?.[0] || 0);
  const y = oy(P.team, zoneY(step.at[1], P.side)) + sg * (P.off?.[1] || 0);
  return [clamp(x, 1.5, 103.5), clamp(y, 2, 66)];
}
export function newPlan(S, H, force = false) {
  const team = H.team, hx = ox(team, H.x), st = S.style[team] || {};
  const won = S.wonAt != null && S.t - S.wonAt < 1.2 && S.lastRestart == null;
  S.lastRestart = null;
  const pA = force || (team === "them" && S.bias?.them) ? 1 : (S.attackP?.[team] ?? 0.75);
  // 빌드업: 자기 진영에서 공을 잡으면(역습이 아닐 때) 짧은 패스로 몇 번 돌리며 전진한 뒤 공격 방식을 고름
  if (!force && hx < 52 && H.pos !== "GK" && !(won && hx > 22 && (st.counter || rand() < 0.35)) && rand() < (st.keep ? 0.9 : st.long ? 0.35 : 0.7)) {
    S.plan = { team, recycle: true, build: true, need: int(2, 5) + (st.keep ? 2 : 0), done: 0, until: S.t + range(5, 8) };
    emit(S, "build", { team, by: H.name, x: hx });
    return;
  }
  if (!force && H.pos === "GK" && rand() < (st.long ? 0.3 : 0.65)) {   // 골키퍼가 잡으면 대부분 짧게 수비수에게
    S.plan = { team, recycle: true, build: true, need: int(2, 4), done: 0, until: S.t + range(5, 8) };
    return;
  }
  if (rand() > pA) { S.plan = { team, recycle: true, until: S.t + range(1.8, 3.6) }; return; }
  const mates = S.P.filter(p => p.team === team);
  const hasLong = mates.some(p => p.longShot && p.ri);
  let fwPace = 1; for (const p of mates) if (p.pos === "FW" && p.pace > fwPace) fwPace = p.pace;   // 발 빠른 공격수가 있으면 뒷공간을 노리는 공격을 더 (§A)
  const pairs = [];
  for (const pl of OPEN_PLAYS) {
    let w = pl.weight;
    const first = pl.steps[0];
    if (pl.id === "keeper") { if (H.pos !== "GK") continue; w *= 3; }
    else if (H.pos === "GK") continue;
    if (pl.id === "counter") { if (!won || hx < (st.counter ? 12 : 22) || hx > 62) continue; w *= st.counter ? 3 : 1.8; }   // 역습형은 자기 박스 앞에서 뺏어도 바로 역습
    if (pl.id === "press") { if (!won || hx < 70 || H.pos !== "FW") continue; w *= 4; }
    if (pl.id === "solo" && (H.pos !== "FW" || hx < 45 || hx > 72)) continue;
    if (pl.id === "longshot" && !hasLong) continue;
    if (pl.id === "secondball") { if (!won || S.t - (S.clearT ?? -9) > 4 || (H.pos !== "MF" && H.pos !== "FW") || hx < 64 || hx > 86) continue; w *= 6; }   // 걷어 낸 공을 박스 앞에서 주웠을 때만 (§130)
    if (S.bias?.planPos && team === "us" && pl.steps.some(st => st.who === S.bias.planPos && st.at[0] >= 78)) w *= 2.5;   // 내 장면을 기다릴 때: 내가 마무리 근처에 끼는 공격
    if (S.bias?.lure && S.bias.lureTeam === team && S.bias.lure.includes(pl.id)) w *= 3;   // 기다리는 장면의 모양을 만드는 공격 (data/scenes.js lure)
    if (fwPace > 1 && (pl.id === "counter" || pl.steps.some(x => x.behind))) w *= 1 + (fwPace - 1) * 6;
    if (st.long && ["long", "keeper", "switch", "recycleSwitch"].includes(pl.id)) w *= 1.8;
    if (st.cross && ["wing", "overlap", "wingdribble", "cutin", "earlycross", "farpost"].includes(pl.id)) w *= 2.2;   // 측면형: 측면에서 안으로 접는 컷인도 어울림 (§99)
    if (st.keep && ["build", "buildup", "onetwo", "triangle", "recycleSwitch", "layoff"].includes(pl.id)) w *= 1.5;   // 점유형: 짧은 삼각 패스·템포 전환
    // 지금 공 자리보다 한참 뒤에서 시작하는 공격은 중간부터
    const lastX = pl.steps[pl.steps.length - 1].at[0];
    if (lastX < hx - 4) continue;
    if (pl.minX != null && hx < pl.minX) continue;      // 그 자리에서만 어울리는 공격 (§99: 인사이드 컷인·템포 전환…)
    if (pl.maxX != null && hx > pl.maxX) continue;
    if (pl.whole && pl.steps[0].at[0] < hx - 6) continue;   // 처음 단계부터만 하는 공격 (§130: 크로스·떨궈 주기를 말하는 단계에서 갑자기 시작하지 않게)
    if (first.at[0] > hx + 45) w *= 0.4;
    pairs.push([pl, w]);
  }
  if (!pairs.length) { S.plan = { team, recycle: true, until: S.t + range(1.5, 3) }; return; }
  let r = rand() * pairs.reduce((a, x) => a + x[1], 0), pl = pairs[0][0];
  for (const [x, w] of pairs) if ((r -= w) <= 0) { pl = x; break; }
  let side = rand() < 0.5 ? -1 : 1;
  const me = S.bias?.defSide && team === "them" ? S.P.find(p => p.me) : null;          // 내 수비 장면을 기다릴 때: 상대 공격이 내 쪽으로
  if (me) side = oy(team, me.y) < 34 ? -1 : 1;
  if (S.bias?.lureSide && team === "us" && S.bias.lure?.includes(pl.id)) { const mm = S.P.find(p => p.me); if (mm) side = oy(team, mm.y) < 34 ? -1 : 1; }   // 오버래핑 장면: 내 쪽 측면으로
  // 시작 단계: 공 자리를 이미 지난 단계는 건너뜀. 지금 공 가진 선수가 그 단계 포지션이면 그 단계를 맡음
  let i = 0;
  while (i < pl.steps.length - 1 && pl.steps[i].at[0] < hx - 6) i++;
  const cur = pl.steps[i];
  const fits = cur.who === H.pos || (cur.who === "GK" && H.pos === "GK") || pl.id === "secondball";   // 세컨드볼은 주운 선수(미드필더·공격수)가 그대로
  // 측면으로 벌림·반대편 전환을 공 가진 선수가 시작하면 그 선수 자리에 맞는 쪽으로 (전환은 반대쪽, 가운데에서 벌리면 가까운 측면)
  if (!me && fits && i === 0 && ["wing", "switch"].includes(pl.id)) {
    const hy = oy(team, H.y);
    side = cur.at[1] === "C" ? (hy < 34 ? -1 : 1) : Math.abs(zoneY(cur.at[1], -1) - hy) <= Math.abs(zoneY(cur.at[1], 1) - hy) ? -1 : 1;
  }
  S.plan = { team, id: pl.id, steps: pl.steps, finish: pl.finish, side, i: fits ? i : i - 1, actors: [], t0: S.t };
  // 자리 변주 (§99): 공격을 시작할 때 한 번만 ±2~3m 자리를 비켜 잡음. 매 프레임 흔들지 않고, 내 장면·대본·연출 중에는 넣지 않음
  if (!S.scur && !S.script.length && !S.bias) S.plan.off = [Math.sin(S.t * 1.7 + hx * 0.11) * 2.6, Math.cos(S.t * 1.3 + oy(team, H.y) * 0.09) * 2.2];
  if (fits) S.plan.actors[i] = H;
  planRun(S);
  if (fits) emit(S, "step", { play: pl.id, i, a: H.name, b: S.plan.actors[i + 1]?.name || null, team, me: H.me, first: true, x: hx });
}
// 다음 단계 선수를 고르고 그 자리로 뛰어가게 함
export function planNext(S) {
  const P = S.plan; if (!P || P.recycle) return null;
  const j = P.i + 1, step = P.steps[j];
  if (!step) return null;
  if (P.actors[j]) return { j, step, r: P.actors[j] };
  const H = S.holder;
  if (step.same) return { j, step, r: H };
  const best = pickActor(S, P, step, H);
  if (!best) return null;
  P.actors[j] = best;
  return { j, step, r: best };
}
// 그 단계를 맡을 선수: 단계 자리에서 가장 가까운 그 포지션 선수 (not: 빼는 선수)
function pickActor(S, P, step, not) {
  const team = P.team;
  const zx = ox(team, step.at[0]), zy = oy(team, zoneY(step.at[1], P.side));
  let best = null, bd = 1e9;
  for (const p of S.P) {
    if (p.team !== team || p === not) continue;
    if (step.who === "GK" ? p.pos !== "GK" : p.pos !== step.who) continue;
    let d = hyp(p.x - zx, p.y - zy);
    if (p.me) d *= S.bias?.me ? 0.35 : (S.meBias ?? 1);    // 내 차례가 다가오면, 그리고 잘할수록 공이 나에게 더 자주 옴
    if (p.ace && S.style[team]?.ace) d *= 0.6;
    if (step.behind && p.pace > 1) d *= 1 - (p.pace - 1) * 4;   // 뒷공간으로 뛰는 단계는 발 빠른 선수에게 (§A)
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}
function planRun(S) {
  const P = S.plan; if (!P || P.recycle) return;
  const n = planNext(S); if (!n || n.step.same || n.r === S.holder) return;
  const [zx, zy] = planZone(P, n.step);
  const off = offLine(S, P.team) - 0.8;
  n.r.ov = OV(clamp(ox(P.team, Math.min(ox(P.team, zx), off)), 2, 103), clamp(zy, 2, 66), RUN + 0.6, "plan");
}
// 계획대로 받으면 다음 단계로
export function planRecv(S, r, header = false) {
  const P = S.plan;
  if (!P || P.recycle || P.team !== r.team) return;
  if (P.expect && P.expect.r === r) {
    P.i = P.expect.i; P.expect = null;
    if (r.ov?.plan) r.ov = null;
    planRun(S);
    emit(S, "step", { play: P.id, i: P.i, a: r.name, b: P.actors[P.i + 1]?.name || null, team: r.team, me: r.me, header, prev: P.actors[P.i - 1]?.name || null, x: ox(r.team, r.x), d: S.passD ?? null, air: S.passAir ?? null, deep: ox(r.team, r.x) >= offLine(S, r.team) - 6 });   // deep: 상대 수비 라인 가까이에서 받음 ('찔러 준다'라고 말해도 되는지)
  } else if (!header) { endPlan(S); }
}
// 계획에 따른 판단. 처리했으면 true
export function planDecide(S, H) {
  const P = S.plan, team = H.team, g = dirOf(team);
  const hx = ox(team, H.x), hy = oy(team, H.y);
  const dGoal = hyp(105 - hx, 34 - hy);
  let near = 99; for (const o of S.P) if (o.team !== team && o.ri) near = Math.min(near, hyp(o.x - H.x, o.y - H.y));
  // 좋은 슈팅 자리면 계획과 상관없이 때림
  if (hx >= 70 && dGoal <= 21 && xgAt(hx, hy) * (near < 1.6 ? 0.55 : 1) > 0.17) { shoot(S, H, {}); return true; }
  // 중거리 시도 (§90): 박스 앞에서 앞이 조금 열리면 가끔 때려 봄. 대부분 막히거나 빗나감 (경기 결과는 거의 그대로, 통계의 슈팅 수가 축구다워짐)
  // 중거리 시도 (§90): 박스 앞에서 앞이 조금 열리면 가끔 때려 봄. 대부분 막히거나 빗나가고, 흘러나온 공으로 공격이 이어지기도 함
  if (!P.pot && !H.me && !S.bias && !S.scur && !S.script.length && H.pos !== "DF" && hx >= 66 && dGoal > 18 && dGoal <= 30 && Math.abs(hy - 34) < 17 && near > 1.2) {
    P.pot = true;
    if (rand() < SIMK.potP) { shoot(S, H, { kind: "long", pot: true }); return true; }
  }
  const n = planNext(S);
  if (!n) {                                            // 마지막 단계: 마무리
    if (P.finish === "long" && dGoal < 32) { shoot(S, H, { kind: dGoal > 21 ? "long" : "shot" }); return true; }   // 가까우면 중거리라고 부르지 않음
    P.fin ??= S.t;
    const open = near > 4.5;                           // 앞이 비어 있으면 조금 더 들어가서
    if (hx >= 70 && (dGoal <= (open ? 14 : 21) || (dGoal <= 23 && S.t - P.fin > 0.9))) { shoot(S, H, {}); return true; }
    if (S.t - P.fin < 1.8 && hx < 97) {                // 슈팅 자리까지 몰고 감
      const tx = ox(team, Math.min(hx + 7, 93)), ty = oy(team, hy + (34 - hy) * 0.5);
      H.ov = OV(tx, ty, DRIB + (H.st.drib - 50) / 60, "carry"); S.decideAt = S.t + 0.35; return true;
    }
    endPlan(S); return false;
  }
  const { j, step, r } = n;
  if (P.steps[j - 1]?.nod && P.i === j - 1) { endPlan(S); return false; }   // 반대편 포스트에서 머리로 떨구지 못하고 발로 받았으면 이 공격은 접음 (해설이 '머리로'라고 말하지 않게, §130)
  const [zx, zy] = planZone(P, step);
  if (step.same || r === H) {                          // 같은 선수가 몰고 감
    if (hyp(H.x - zx, H.y - zy) < 4 || (ox(team, H.x) > step.at[0] - 3)) {
      P.i = j; P.actors[j] = H;
      planRun(S);
      emit(S, "step", { play: P.id, i: j, a: H.name, b: P.actors[j + 1]?.name || null, team, me: H.me, carried: true, x: ox(team, H.x) });
      S.decideAt = S.t + 0.15; return true;
    }
    H.ov = OV(zx, zy, DRIB + (H.st.drib - 50) / 60 + (step.at[1] === "W" ? 0.6 : 0), "carry");
    S.decideAt = S.t + range(0.35, 0.6);
    return true;
  }
  // 컷백: 골라인 가까이까지 파고든 뒤, 뒤에서 들어오는 동료 앞으로 낮게 깔아 줌 (띄운 크로스가 아님)
  if (P.id === "cutback" && j === P.steps.length - 1 && P.steps[P.i]?.at?.[0] >= 97) {
    const sg = hy < 34 ? -1 : 1;
    P.cb ??= S.t;
    if (hx < 95 && S.t - P.cb < 3.2 && near > 1.3) {
      H.ov = OV(ox(team, 98.5), oy(team, 34 + sg * clamp(Math.abs(hy - 34), 9, 17)), DRIB + (H.st.drib - 50) / 60 + 0.6, "carry");
      S.decideAt = S.t + range(0.3, 0.5); return true;
    }
    if (hx < 90) { endPlan(S); return false; }             // 깊이 못 들어갔으면 컷백이 아님: 평소 판단으로
    const tpc = [ox(team, clamp(hx - range(7, 10), 85, 91)), oy(team, 34 + sg * range(0, 5))];
    passTo(S, H, r, tpc, { air: false, step: j, noOff: true, kind: "ground" });
    return true;
  }
  // 받을 선수가 아직 자리에 없으면 잠깐 기다림 (압박이 없을 때만)
  const rd = hyp(r.x - zx, r.y - zy);
  if (rd > 9 && near > 3 && !(H.waitT > 0.8) && !step.behind) {
    H.waitT = (H.waitT || 0) + 0.3; H.ov = null; S.decideAt = S.t + 0.3; return true;
  }
  H.waitT = 0;
  // 수비 뒤 공간으로 (뒷공간·스루패스): 받을 선수는 라인에 붙어 있다가 공이 떠나는 순간 뛰어듦
  if (step.behind) {
    const line = offLine(S, team), rx = ox(team, r.x), ry = oy(team, r.y);
    const px = clamp(Math.max(rx + 8, line + 5), hx + 8, 92), py = ry + (34 - ry) * 0.25;
    const tp2 = [ox(team, px), oy(team, py)], d2 = hyp(tp2[0] - H.x, tp2[1] - H.y);
    passTo(S, H, r, tp2, { air: d2 > 30 || P.id === "behind", step: j, space: true, kind: d2 > 30 || P.id === "behind" ? (d2 > 40 ? "long" : "air") : "through" });
    return true;
  }
  // 패스: 달려가는 선수면 그 공간으로, 서 있는 선수면 발밑으로
  const runner = r.ov?.plan && rd > 3;
  let tp = [clamp(r.x + g * 0.8, 2, 103), r.y];
  if (runner) {                                        // 뛰는 선수가 닿을 수 있는 만큼만 앞으로
    const d0 = hyp(r.x - H.x, r.y - H.y), T0 = 0.12 + d0 / 15.5, reach = 7.6 * T0 + 1;
    const k = Math.min(1, reach / Math.max(1, rd)) * 0.9;
    tp = [clamp(r.x + (zx - r.x) * k, 2, 103), clamp(r.y + (zy - r.y) * k, 2, 66)];
  }
  const d = hyp(tp[0] - H.x, tp[1] - H.y);
  const prevSpec = P.steps[P.i]?.at?.[1];
  const cross = (step.cross && prevSpec === "W" && hx >= 64) || ((step.at[1] === "C" || step.at[1] === "PF") && prevSpec === "W" && hx > 84);   // step.cross: 깊이 들어가지 않고 일찍 올리는 크로스 (§130)
  const air = cross || d > 32 || (["long", "switch", "keeper"].includes(P.id) && j === (P.id === "keeper" ? 1 : P.id === "switch" ? 1 : 1) && d > 22);
  if (step.cross && !cross) { endPlan(S); return false; }   // 얼리 크로스 자리가 아니면 이 공격은 접고 평소 판단으로 (해설이 '크로스'라고 말하지 않게)
  passTo(S, H, r, tp, { air, cross, step: j, kind: cross ? "cross" : undefined });
  if (step.nod && cross && S.plan === P && P.steps[j + 1] && !P.actors[j + 1]) {   // 반대편 포스트 (§130): 머리로 떨궈 줄 공을 받을 동료도 크로스와 함께 문전으로 뛰어듦
    const s2 = P.steps[j + 1], a2 = pickActor(S, P, s2, r);
    if (a2 && a2 !== H && !(a2.me && S.bias?.me)) { P.actors[j + 1] = a2; const [x2, y2] = planZone(P, s2); a2.ov = OV(x2, y2, SPRINT, "plan"); }
  }
  return true;
}

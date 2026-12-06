// 세트피스·재개·킥오프·골 세리머니
// 경기장 시뮬레이션(sim.js)에서 역할별로 나눈 모듈
import { rand, range, clamp } from "../../rng.js";
import { KICKOFF_X, JOG, RUN, SPRINT, OV, other, dirOf, ox, oy, hyp, gkOf, emit, launch, give, formOf } from "./base.js";
import { passTo } from "./possession.js";
import { shoot } from "./shoot.js";
import { endPlan } from "./plan.js";

// ── 경기 재개 ──
export function setRestart(S, kind, team, x, y) {
  S.phase = "dead"; S.holder = null; S.ball.roll = null; endPlan(S);
  S.shot = null;
  for (const p of S.P) if (p.ov?.recv || p.ov?.carry) p.ov = null;
  const delay = { throw: 0.8, goalkick: 1.1, corner: 1.5, fk: 1.3, pk: 2.4, kickoff: 2.4 }[kind] || 1.0;
  S.restart = { kind, team, x, y, at: S.t + delay };
  S.poss = team; S.chain = [];
}
export function prepRestart(S) {
  const R = S.restart, team = R.team, g = dirOf(team);
  if (R.ready) return;
  if (R.kind === "kickoff") return;
  let spot;
  if (R.kind === "goalkick") spot = [team === "us" ? 5.5 : 99.5, 34 + range(-8, 8)];
  else if (R.kind === "pk") spot = [team === "us" ? 94 : 11, 34];
  else spot = [clamp(R.x, 0.5, 104.5), clamp(R.y, 0.3, 67.7)];
  R.spot = spot;
  let taker = R.taker;
  if (!taker && S.pickTaker) taker = S.pickTaker(R.kind, team, spot) || null;   // 세트피스 전담 키커 (설정한 팀·선수만)
  if (!taker) {
    if (R.kind === "goalkick") taker = gkOf(S, team);
    else if (R.kind === "pk") taker = S.pkTaker?.(team) || S.P.filter(p => p.team === team && p.pos !== "GK").sort((a, b) => b.st.shoot - a.st.shoot)[0];
    else if (R.kind === "corner") taker = S.P.filter(p => p.team === team && p.pos === "MF").sort((a, b) => hyp(a.x - spot[0], a.y - spot[1]) - hyp(b.x - spot[0], b.y - spot[1]))[0];
    else taker = S.P.filter(p => p.team === team && p.pos !== "GK").sort((a, b) => hyp(a.x - spot[0], a.y - spot[1]) - hyp(b.x - spot[0], b.y - spot[1]))[0];
  }
  R.taker = taker;
  // 공은 그 자리로 굴러가거나 날아감 (순간이동 없음)
  const d = hyp(spot[0] - S.ball.x, spot[1] - S.ball.y);
  if (d > 0.5) launch(S, spot[0], spot[1], { air: d > 8, T: 0.35 + d / 24, h: Math.min(5, 0.8 + d * 0.12), kind: "reset" });   // 공이 그 자리로 날아감 (그동안 기다림)
  taker.ov = OV(spot[0] - g * 1.0, spot[1] + (R.kind === "throw" ? (spot[1] < 34 ? -0.6 : 0.6) : 0), 11, "keep");
  if (R.kind === "corner") { packBox(S, team, taker); if (S.spVar && !R.script) cornerPlan(S, R, taker, spot); }   // 내 장면(대본) 코너킥은 갈래를 정하지 않음
  if (R.kind === "pk") { const gk = S.P.find(p => p.team !== team && p.pos === "GK"); if (gk) gk.ov = OV(team === "us" ? 104.4 : 0.6, 34, 9, "keep"); }   // 나머지는 zoneFix가 박스·아크 밖으로
  if (R.kind === "throw") {                       // 스로인: 가까운 동료 둘이 받으러 다가옴 (짧게 앞으로 / 안쪽으로)
    const inF = a => clamp(spot[1] < 34 ? spot[1] + a : spot[1] - a, 3, 65);
    const sup = [[clamp(spot[0] + g * 9, 3, 102), inF(6)], [clamp(spot[0] - g * 4, 3, 102), inF(13)]];
    const mates = S.P.filter(p => p.team === team && p !== taker && p.pos !== "GK" && !p.ov).sort((a, b) => hyp(a.x - spot[0], a.y - spot[1]) - hyp(b.x - spot[0], b.y - spot[1]));
    const used = new Set();
    for (const pt of sup) { const c = mates.filter(p => !used.has(p)).sort((a, b) => hyp(a.x - pt[0], a.y - pt[1]) - hyp(b.x - pt[0], b.y - pt[1]))[0]; if (!c) break; used.add(c); if (hyp(c.x - spot[0], c.y - spot[1]) > 12) c.ov = OV(pt[0] + range(-1.5, 1.5), pt[1] + range(-1.5, 1.5), RUN, "keep"); }
  }
  if (R.kind === "fk" && ox(team, spot[0]) > 70) {        // 프리킥 벽
    const goalX = team === "us" ? 105 : 0, dd = hyp(goalX - spot[0], 34 - spot[1]), ux = (goalX - spot[0]) / dd, uy = (34 - spot[1]) / dd;
    const wide = Math.abs(spot[1] - 34) > 18, nW = Math.min(wide ? 2 : 5, dd < 20 ? 5 : dd < 25 ? 4 : dd < 31 ? 3 : 2);   // 벽 인원: 가까울수록 많이, 측면이면 둘
    const wall = S.P.filter(p => p.team !== team && p.pos !== "GK").sort((a, b) => hyp(a.x - spot[0], a.y - spot[1]) - hyp(b.x - spot[0], b.y - spot[1])).slice(0, nW);
    R.wall = wall;
    wall.forEach((p, i) => { const o = i - (nW - 1) / 2; p.ov = OV(spot[0] + ux * 9.4 - uy * o * 1.1, spot[1] + uy * 9.4 + ux * o * 1.1, 10, "keep"); });   // 벽: 프리킥을 차면 풀림 (예전엔 안 풀려서 벽 선 선수들이 그 자리에 묶여 있었음)
    if (ox(team, spot[0]) > 75) packBox(S, team, taker, true);
    if (S.spVar && !S.bias && !R.script && dd < 28 && Math.abs(spot[1] - 34) < 16 && rand() < 0.25) {   // 슈팅 거리 프리킥: 가끔 옆 동료에게 밀어 줌 (벽 옆으로 각을 바꿈)
      const sd = spot[1] < 34 ? 1 : -1, pt = [spot[0] + ux * 0.8 - uy * sd * 4.5, spot[1] + uy * 0.8 + ux * sd * 4.5];   // 가운데 쪽으로 4.5m
      const who = S.P.filter(p => p.team === team && p !== taker && p.pos !== "GK" && p.pos !== "DF" && !p.me && !p.ov).sort((a, b) => hyp(a.x - pt[0], a.y - pt[1]) - hyp(b.x - pt[0], b.y - pt[1]))[0];
      if (who && hyp(who.x - pt[0], who.y - pt[1]) < 30) { who.ov = OV(pt[0], pt[1], RUN, "keep"); R.v = "layoff"; R.to = who; R.pt = pt; }
    }
  }
  else if (R.kind === "fk" && R.pack) packBox(S, team, taker, true);
  R.ready = true;
  R.setupAt = { team, taker, spot };                      // "공을 내려놓는다" 같은 문장은 차는 선수가 그 자리에 왔을 때
}
// 코너킥 갈래 (S.spVar): 먼 쪽으로 높이 50%, 니어포스트로 끊어 들어가 머리 18%, 짧게 17%, 박스 바깥으로 빼 줌 15%
// 받을 선수는 미리 그 자리로 (keep: 차면 풀림). 내가 받을 선수가 되지는 않음 (내 장면은 따로)
function cornerPlan(S, R, taker, spot) {
  const team = R.team, g = dirOf(team), goalX = team === "us" ? 105 : 0, sd = spot[1] < 34 ? -1 : 1;   // sd: 코너가 있는 쪽 (y 34 기준)
  const r = rand(); R.v = r < 0.5 ? "far" : r < 0.68 ? "near" : r < 0.85 ? "short" : "edge";
  const mine = S.P.filter(p => p.team === team && p !== taker && p.pos !== "GK" && !p.me);
  const near = (pt, list) => list.sort((a, b) => hyp(a.x - pt[0], a.y - pt[1]) - hyp(b.x - pt[0], b.y - pt[1]))[0];
  let pt, who = null;
  if (R.v === "near") { pt = [goalX - g * 5.2, 34 + sd * 3.4]; who = mine.filter(p => p.ov && ox(team, p.ov.x) > 85).sort((a, b) => b.st.jump - a.st.jump)[0]; }
  else if (R.v === "short") { pt = [spot[0] - g * 4, clamp(spot[1] - sd * 7, 3, 65)]; who = near(pt, mine.filter(p => p.pos !== "DF")); }
  else { pt = [goalX - g * (R.v === "edge" ? 24.5 : 20), 34 - sd * (R.v === "edge" ? 2.5 : 4)]; who = near(pt, mine.filter(p => !p.ov && p.pos === "MF")); }   // edge: 골문 24.5m (각이 서는 자리) — 20m에서 때리면 거의 다 들어갔다 (§93)
  if (!who || hyp((who.ov?.x ?? who.x) - pt[0], (who.ov?.y ?? who.y) - pt[1]) > 30) { R.v = "far"; return; }   // 받을 선수가 너무 멀면 예전 방식 (박스에 자리 잡으러 가는 선수는 그 자리에서 잼)
  who.ov = OV(pt[0], pt[1], RUN, "keep"); R.to = who; R.pt = pt;
  if (R.v !== "near") {                                   // 짧게·박스 바깥: 수비 하나가 따라 나와 골문 쪽 2.5m에 붙음
    const gx = goalX - pt[0], gy = 34 - pt[1], gd = hyp(gx, gy) || 1;
    const pool = S.P.filter(p => p.team !== team && p.pos !== "GK" && !p.ov);
    const mk = near(pt, pool);
    if (mk) mk.ov = OV(pt[0] + gx / gd * (R.v === "edge" ? 1.6 : 2.5), pt[1] + gy / gd * (R.v === "edge" ? 1.6 : 2.5), RUN, "keep");
    if (R.v === "edge") {                                 // 박스 바깥 코너: 두 번째 수비가 옆에서 함께 막아 섬 (슈팅 각을 좀힘, §93)
      const mk2 = near(pt, pool.filter(p => p !== mk));
      if (mk2) mk2.ov = OV(pt[0] + gx / gd * 1.6, clamp(pt[1] + (sd > 0 ? 3.0 : -3.0), 4, 64), RUN, "keep");
    }
  }
}
// 재시작 때 상대가 들어가면 안 되는 곳 (프리킥·코너 9.15m, 스로인 2m, 골킥 상대는 박스 밖, 페널티킥은 키커·골키퍼 말고 모두 박스·아크 밖)
// 들어가 있으면 그 밖으로 보내고, 모두 나가 있으면 true
export function zoneFix(S) {
  const R = S.restart, team = R.team, sp = R.spot; if (!sp) return true;
  const g = dirOf(team);
  const push = (p, x, y) => {                               // (x, y)가 금지 구역이면 밀어낼 자리, 아니면 null
    if (R.kind === "pk") {
      if (p.pos === "GK" && p.team !== team) return null;
      const inBox = ox(team, x) > 87.8 && Math.abs(y - 34) < 20.6, near = hyp(x - sp[0], y - sp[1]) < 9.4;
      return inBox || near ? [ox(team, 84), clamp(y, 14, 54)] : null;
    }
    if (p.team === team || p.pos === "GK" && R.kind !== "goalkick") return null;
    if (R.kind === "goalkick") { if (p.pos === "GK") return null; return ox(team, x) < 17 && Math.abs(y - 34) < 20.6 ? [ox(team, 18.5), y] : null; }
    const r = R.kind === "throw" ? 2.2 : 9.15, d = hyp(x - sp[0], y - sp[1]);
    if (d >= r) return null;
    if (R.wall?.includes(p) && d > 8.8) return null;
    const ux = d > 0.3 ? (x - sp[0]) / d : -g, uy = d > 0.3 ? (y - sp[1]) / d : 0;
    const q = [clamp(sp[0] + ux * (r + 0.6), 0.5, 104.5), clamp(sp[1] + uy * (r + 0.6), 0.5, 67.5)];
    return hyp(q[0] - sp[0], q[1] - sp[1]) < r ? null : q;    // 터치라인에 막혀 못 나가면 그냥 둠
  };
  let ok = true;
  for (const p of S.P) {
    if (p === R.taker) continue;
    if (push(p, p.x, p.y)) ok = false;
    const tgt = p.ov?.keep ? [p.ov.x, p.ov.y] : [p.tx ?? p.x, p.ty ?? p.y];
    const q = push(p, tgt[0], tgt[1]);
    if (q) p.ov = OV(q[0], q[1], p.ov?.keep ? Math.max(p.ov.v, RUN) : RUN, "keep");
  }
  return ok;
}
export function announceSetup(S) {
  const R = S.restart, a = R.setupAt; if (!a) return;
  const { team, taker, spot } = a;
  if (taker && hyp(taker.x - spot[0], taker.y - spot[1]) > 4 && S.t < R.at + 3) return;
  R.setupAt = null;
  emit(S, "setup", { kind: R.kind, team, taker: taker?.name, me: !!taker?.me, x: ox(team, spot[0]), y: oy(team, spot[1]) });
}
function packBox(S, team, except, soft) {
  const gx = dirOf(team), goalX = team === "us" ? 105 : 0;
  const A = [[-7, -5], [-9, 3], [-12, -1], [-5, 6], [-14, 7]], D = [[-5, -3], [-6, 2], [-8, 6], [-10, -6], [-4, 0], [-11, 2]];
  const key = ["LCB", "RCB", "ST1", "ST2", "RCM"];
  const atk = S.P.filter(p => p.team === team && p !== except && p.pos !== "GK" && !p.ov).sort((a, b) => (key.includes(b.role) ? 1 : 0) - (key.includes(a.role) ? 1 : 0));
  const dfn = S.P.filter(p => p.team !== team && p.pos !== "GK" && !p.ov).sort((a, b) => Math.abs(a.x - goalX) - Math.abs(b.x - goalX));
  atk.slice(0, soft ? 3 : 5).forEach((p, i) => { p.ov = OV(goalX + gx * A[i][0], 34 + A[i][1] + range(-1, 1), 10, "keep"); });
  dfn.slice(0, soft ? 3 : 6).forEach((p, i) => { p.ov = OV(goalX + gx * D[i][0], 34 + D[i][1] + range(-1, 1), 10, "keep"); });
}
export function takeRestart(S) {
  const R = S.restart; S.restart = null; S.phase = "play";
  for (const p of S.P) if (p.ov?.keep) p.ov = null;
  const team = R.team, g = dirOf(team);
  if (R.kind === "kickoff") { const k = S.P.find(p => p.team === team && p.role === "ST1"); give(S, k); const r = S.P.find(p => p.team === team && p.role === "LCM"); emit(S, "kickoff", { team }); passTo(S, k, r, [r.x, r.y], { force: true, kind: "ground" }); return; }
  const T = R.taker; if (!T) return;
  if (hyp(T.x - S.ball.x, T.y - S.ball.y) > 3) { S.ball.fl = null; S.ball.x = clamp(T.x + g * 0.8, 0.3, 104.7); S.ball.y = T.y; }
  give(S, T);
  S.lastRestart = R.kind;
  emit(S, "restart", { kind: R.kind, team, taker: T.name, me: T.me, x: ox(team, R.spot[0]) });
  if (R.script) return;                                  // 내 장면이 이어서 정함
  if (R.giveBack) {                                      // 페어플레이: 상대가 스로인을 우리 선수에게 돌려줌 (가로채기·경합 없이 그대로 받음)
    const r = R.giveBack; emit(S, "giveBack", { team, a: T.name, b: r.name });
    S.last = T; S.lastTeam = team; T.ov = null;
    launch(S, r.x, r.y, { air: true, kind: "pass", then: S2 => { give(S2, r); emit(S2, "recv", { p: r.name, team: r.team, from: T.name, fx: T.x, fy: T.y, kind: "throw", me: r.me, x: S2.ball.x, y: S2.ball.y, air: true }); } });
    r.ov = OV(r.x, r.y, RUN, "recv");
    return;
  }
  const mates = S.P.filter(p => p.team === team && p !== T && p.pos !== "GK");
  if (R.kind === "pk") return shoot(S, T, { kind: "pk" });
  if (R.kind === "corner" && R.v && R.v !== "far" && R.to && R.to.team === team && !R.to.me) {   // 코너킥 갈래: 니어포스트·짧게·박스 바깥 (먼 쪽으로 띄우는 예전 방식은 아래)
    emit(S, "spKind", { team, k: R.v, a: T.name, me: T.me });
    const r = R.to;
    if (R.v === "near") return passTo(S, T, r, R.pt, { air: true, cross: true, noOff: true, kind: "cross" });
    if (R.v === "edge") S.fShot = { p: r, until: S.t + 3.5, qm: 0.55, kind: "long" };   // 박스 바깥으로 빼 준 공: 받는 선수가 바로 때림 (등지고 받은 자리라 힘이 덜 실림, §93)
    return passTo(S, T, r, R.pt, { force: true, kind: "ground" });            // 받을 자리로 (아직 뛰어오는 중이어도 그 자리에서 만남)
  }
  if (R.kind === "fk" && R.v === "layoff" && R.to && !R.to.me && !T.me) {   // 프리킥 갈래: 옆으로 살짝 밀어 주고 그 선수가 바로 슈팅
    emit(S, "spKind", { team, k: "layoff", a: T.name, me: T.me });
    S.fShot = { p: R.to, until: S.t + 2 };
    return passTo(S, T, R.to, R.pt, { force: true, kind: "ground" });
  }
  if (R.kind === "corner") {
    const box = mates.filter(p => ox(team, p.x) > 88).sort((a, b) => b.st.jump - a.st.jump);
    const r = box[Math.floor(rand() * Math.min(3, box.length))] || mates[0];
    return passTo(S, T, r, [r.x + range(-1, 1), r.y + range(-1, 1)], { air: true, cross: true, noOff: true, kind: "cross" });
  }
  if (R.kind === "fk") {
    const fx = ox(team, R.spot[0]), fy = oy(team, R.spot[1]), dg = hyp(105 - fx, 34 - fy);
    if (dg < 28 && Math.abs(fy - 34) < 16 && rand() < 0.55) return shoot(S, T, { kind: "fk" });
    if (fx > 75) { const box = mates.filter(p => ox(team, p.x) > 86); const r = box[Math.floor(rand() * box.length)]; if (r) return passTo(S, T, r, [r.x, r.y], { air: true, cross: true, kind: "cross" }); }
  }
  if (R.kind === "goalkick" && rand() < (S.style[team]?.long ? 0.8 : 0.5)) {
    const fws = mates.filter(p => p.pos === "FW" || p.pos === "MF");
    const r = fws[Math.floor(rand() * fws.length)];
    return passTo(S, T, r, [clamp(r.x + g * 3, 2, 103), r.y], { air: true, kind: "long" });
  }
  // 짧게 가까운 동료에게
  const r = mates.sort((a, b) => hyp(a.x - T.x, a.y - T.y) - hyp(b.x - T.x, b.y - T.y))[0];
  passTo(S, T, r, [r.x, r.y], { air: R.kind === "throw", force: true, kind: R.kind === "throw" ? "throw" : "ground" });
}
// 골 세리머니: 득점자는 가까운 터치라인 쪽으로 달려가고, 가까이 있던 동료들이 몰려가 감쌈.
// 실점 팀은 고개 숙이고 천천히 제자리로 걸어감. 득점 팀 뒷선은 그 자리에서 천천히 돌아섬
export const CELEBRATE = 1.6;                       // 세리머니 시간 (시뮬레이션 초)
export function celebrate(S, team, by) {
  const g = dirOf(team);
  const cx = clamp(by.x - g * 1, 8, 97), cy = by.y < 34 ? 12 : 56;        // 득점자가 달려갈 곳: 박스 모서리 바깥, 관중석 쪽
  by.ov = OV(cx, cy, RUN, "keep");
  const near = S.P.filter(p => p.team === team && p !== by && p.pos !== "GK" && hyp(p.x - by.x, p.y - by.y) < 38)
    .sort((a, b) => hyp(a.x - by.x, a.y - by.y) - hyp(b.x - by.x, b.y - by.y)).slice(0, 5);
  near.forEach((p, i) => { const a = (i / 5) * Math.PI * 2; p.ov = OV(cx + Math.cos(a) * 1.6 - g * 1.2, cy + Math.sin(a) * 1.6 * (cy < 34 ? 1 : -1) * 0.6 + (cy < 34 ? 1.2 : -1.2), RUN, "keep"); });
  for (const p of S.P) {
    if (p === by || near.includes(p)) continue;
    const pt = kickoffPoint(S, p, other(team));
    if (p.team !== team) p.ov = OV(pt[0], pt[1], p.pos === "GK" ? 2 : 3.2, "keep");        // 실점 팀: 천천히 걸어서
    else p.ov = OV(p.x + (pt[0] - p.x) * 0.3, p.y + (pt[1] - p.y) * 0.3, 2.6, "keep");     // 득점 팀 나머지: 박수 치며 조금씩
  }
}
// 킥오프 자리 (공을 차는 팀 kickTeam 기준). 받는 팀은 센터서클(9.15m) 밖
function kickoffPoint(S, p, kickTeam) {
  const f = formOf(S, p.team).t[p.role];
  let pt = p.pos === "GK" ? [4, 34] : [KICKOFF_X[p.pos], 34 + (f ? f.d[1] : 0) * 21];
  if (p.team === kickTeam && p.role === "ST1") pt = [51.6, 34];
  else if (p.team === kickTeam && p.role === "ST2") pt = [49.5, 27.5];
  else if (p.team !== kickTeam) { const dx = 52.5 - pt[0], dy = pt[1] - 34; if (hyp(dx, dy) < 10) pt = [pt[0], 34 + (dy < 0 ? -1 : 1) * Math.sqrt(100 - dx * dx)]; }   // 받는 팀 공격수는 서클 가장자리 양옆에
  return [ox(p.team, pt[0]), oy(p.team, pt[1])];
}
export function kickoffSetup(S, team, instant, script = false, goalAt = null) {
  S.phase = "dead"; S.holder = null; S.ball.roll = null; S.shot = null; S.chain = []; S.poss = team; endPlan(S);
  for (const p of S.P) {
    const [x, y] = kickoffPoint(S, p, team);
    if (instant) { p.x = x; p.y = y; p.tx = x; p.ty = y; p.vx = 0; p.vy = 0; p.ov = null; }
    else p.ov = OV(x, y, p.team === team ? JOG : SPRINT, "keep");       // 득점 팀은 서둘러 돌아오고, 실점 팀은 이미 걸어오던 중
  }
  if (instant) { S.ball.fl = null; S.ball.x = 52.5; S.ball.y = 34; S.ball.z = 0; }
  else { const d = hyp(52.5 - S.ball.x, 34 - S.ball.y); if (d > 0.5) launch(S, 52.5, 34, { air: true, T: 0.6 + d / 20, h: 2.5, kind: "reset" }); }   // 실점 팀이 공을 꺼내 낮게 차서 가운데로
  S.restart = { kind: "kickoff", team, at: S.t + (instant ? 0.6 : 1.4), ready: true, script, settle: instant ? null : S.t + 7.5, goalAt };
}
// 킥오프 규칙대로 섰나: 모두 자기 진영 안, 받는 팀은 센터서클(9.15m) 밖
// + 거의 다 멈춰 섬 (자리로 뛰어가는 선수가 둘 이하): 아직 달리는 중에 킥오프하지 않게
export const settled = S => { const k = S.restart.team; return S.P.every(p => ox(p.team, p.x) <= 52.8 && (p.team === k || hyp(p.x - 52.5, p.y - 34) >= 9.15)) && S.P.filter(p => hyp(p.vx, p.vy) > 3).length <= 2; };

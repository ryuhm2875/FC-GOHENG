// 연출 단계와 대본(script) 실행
// 경기장 시뮬레이션(sim.js)에서 역할별로 나눈 모듈
import { range, clamp } from "../../rng.js";
import { RUN, SPRINT, OV, other, dirOf, ox, oy, hyp, meOf, gkOf, emit, launch, give } from "./base.js";
import { offLine } from "./shape.js";
import { passTo, landLoose } from "./possession.js";
import { shoot } from "./shoot.js";
import { setRestart } from "./restart.js";
import { step } from "./loop.js";

// ── 내 장면 연출 (짧게 자리 잡기) ──
// hint: { holder, press, pressGap, gk:[dx,dy], dur }
export function stageStart(S, hint) {
  S.stage = { ...hint, until: S.t + (hint.dur ?? 0.8) };
  const H = hint.holder;
  if (H && S.holder !== H) {
    if (hyp(H.x - S.ball.x, H.y - S.ball.y) < 3 && !S.ball.fl) give(S, H);
  }
  if (H && S.holder !== H) S.stage.holder = S.holder || null;          // 공이 그 선수에게 없으면 실제로 공 가진 선수 기준으로
  if (H) H.ov = OV(H.x + dirOf(H.team) * 0.6, H.y, 2.5);
  // 장면이 말하는 자리로 미리 움직일 선수들 (컷백을 받으러 뛰는 상대, 골키퍼 앞에 서는 나…). 공 가진 선수가 들어 있으면 공을 몰고 감
  for (const [p, x, y, v, tag] of hint.moves || []) p.ov = OV(clamp(x, 1, 104), clamp(y, 1.5, 66.5), v ?? RUN, tag === "carry" && p === S.holder ? "carry" : "stage");
}
export function stageTick(S) {
  const st = S.stage;
  // 공이 날아가는 중이면 받는 선수가 잡을 때까지 기다림 (그 선수 기준으로 자리를 잡게)
  if (!st.holder || st.holder !== S.holder) { if (S.holder && !S.ball.fl) { st.holder = S.holder; st.pressers = null; } else if (!S.holder && !S.ball.fl) { S.stage = null; for (const p of S.P) if (p.ov?.stage) p.ov = null; return; } else { if (S.t >= st.until + 3) { S.stage = null; for (const p of S.P) if (p.ov?.stage) p.ov = null; } return; } }
  const H = st.holder;
  const def = other(H.team);
  const n = st.press ?? (H.team === "us" ? 1 : 0);
  // 압박하는 선수는 처음 정한 사람을 끝까지 (가까운 순서가 바뀌어도 다른 선수로 바뀌지 않게)
  if (!st.pressers) {
    const pool = S.P.filter(p => p.team === def && p.pos !== "GK" && !p.me), near = pt => pool.slice().sort((a, b) => hyp(a.x - pt.x, a.y - pt.y) - hyp(b.x - pt.x, b.y - pt.y));
    st.pressers = near(H).slice(0, n);
    // 센터백 짝을 막는 선수: 그 짝에게 가장 가까운 상대 (첫 번째 압박 선수 말고)
    const pair = st.mark2 && (S.P.find(q => q.team === H.team && q !== H && (q.role === "LCB" || q.role === "RCB") && (H.role === "LCB" || H.role === "RCB")) || S.P.filter(q => q.team === H.team && q !== H && q.pos === "DF" && !q.me).sort((a, b) => hyp(a.x - H.x, a.y - H.y) - hyp(b.x - H.x, b.y - H.y))[0]);   // 센터백 짝 (공 가진 선수가 센터백이면 다른 센터백)
    if (pair && n >= 2) { st.pressers[1] = near(pair).find(p => p !== st.pressers[0]); st.pair = pair; }
  }
  let arrived = true;
  st.pressers.forEach((p, i) => {
    let tx, ty;
    if (i === 1 && st.mark2) {
      // 두 번째 선수는 공 가진 선수 옆의 다른 동료(센터백 짝)를 막음
      const pair = st.pair;
      if (pair) {
        // 짝 센터백은 공 가진 선수와 12m 넘게 벌려 섬 (골키퍼 앞에 뭉치지 않게)
        if (!st.pairAt) { const sy = pair.y >= H.y ? 1 : -1; let py = Math.abs(pair.y - H.y) < 12 ? H.y + sy * 14 : pair.y; if (py < 6 || py > 62) py = H.y - sy * 14; st.pairAt = [Math.max(pair.x, H.x), clamp(py, 6, 62)]; }
        pair.ov = OV(st.pairAt[0], st.pairAt[1], RUN, "stage");
        tx = pair.x - dirOf(def) * 2; ty = pair.y;
        if (hyp(pair.x - st.pairAt[0], pair.y - st.pairAt[1]) > 2) arrived = false;
      }
    }
    if (tx == null) { const gap = (st.pressGap ?? 1.8) + i * 1.4, side = i === 0 ? 0 : (i % 2 ? 2.6 : -2.6); tx = H.x - dirOf(def) * gap; ty = H.y + side; }
    p.ov = OV(clamp(tx, 1, 104), clamp(ty, 1, 67), hyp(p.x - tx, p.y - ty) > 5 ? SPRINT : RUN, "stage");
    if (hyp(p.x - tx, p.y - ty) > 2.5) arrived = false;
  });
  // 한쪽으로 몰린 장면: 상대 필드 선수들이 공 쪽 측면으로 좁혀 들어옴 (반대편 측면이 빔)
  if (st.shift) {
    if (!st.shiftY) st.shiftY = new Map(S.P.filter(p => p.team === def && p.pos !== "GK" && !st.pressers.includes(p)).map(p => [p, [p.x, clamp(p.y + (H.y - p.y) * 0.45, 3, 65)]]));
    for (const [p, t] of st.shiftY) { p.ov = OV(t[0], t[1], RUN, "stage"); if (hyp(p.x - t[0], p.y - t[1]) > 3) arrived = false; }
  }
  // 빈 공간 장면: 공 가진 선수 앞 12m 길목의 상대는 옆으로 비켜남 (한 박자 늦게 돌아오는 모습)
  if (st.clear) {
    const g = dirOf(H.team);
    for (const p of S.P) {
      if (p.team !== def || p.pos === "GK" || st.pressers.includes(p)) continue;
      const ax = (p.x - H.x) * g;
      if (ax > -1.5 && ax < 13.5 && Math.abs(p.y - H.y) < 8.5) {
        const sy = p.y >= H.y ? 1 : -1;
        let ty = H.y + sy * 9.5; if (ty < 2 || ty > 66) ty = H.y - sy * 9.5;
        p.ov = OV(clamp(p.x - g * 3, 1, 104), clamp(ty, 1, 67), SPRINT, "stage");
        arrived = false;
      } else if (p.ov?.stage) p.ov = null;
    }
  }
  const me = meOf(S);
  if (me && H.team !== me.team && st.mePress !== false && !(st.moves || []).some(mv => mv[0] === me)) me.ov = OV(clamp(H.x - dirOf(me.team) * (st.meGap ?? 2.4), 1, 104), H.y + (34 - H.y) * 0.1, RUN, "stage");
  if (st.gk) { const g = gkOf(S, def); if (g) g.ov = OV(clamp(H.x + dirOf(H.team) * st.gk, 1, 104), 34 + (H.y - 34) * 0.4, 7, "stage"); }
  // 미리 움직일 선수들이 그 자리에 왔는지 (몰고 가는 선수는 ov가 풀리지 않게 다시 걸어 둠)
  if (st.moves) for (const [p, x, y, v, tag] of st.moves) {
    const tx = clamp(x, 1, 104), ty = clamp(y, 1.5, 66.5);
    if (hyp(p.x - tx, p.y - ty) > 2.2) { arrived = false; if (!p.ov) p.ov = OV(tx, ty, v ?? RUN, tag === "carry" && p === S.holder ? "carry" : "stage"); }
  }
  // 상대 공 장면: 내가 그 선수 가까이 붙을 때까지 (최대 2.5초 더). 화면에서 "막아야 한다" 때 내가 멀리 있지 않게
  const close = !me || H.team === me.team || st.mePress === false || hyp(me.x - H.x, me.y - H.y) < (st.meGap ?? 2.4) + 2.5;
  // 센터백 둘을 막는 장면(mark2)은 두 번째 상대가 닿을 때까지 조금 더 기다림
  if (S.t >= st.until && ((close && arrived) || S.t >= st.until + (st.mark2 || st.moves ? 4 : 2.5))) { S.stage = null; for (const p of S.P) if (p.ov?.stage) p.ov = null; if (H.ov) H.ov = null; }
}
export function stageDone(S) { return !S.stage; }

// ── 대본: 내 장면 선택 결과를 경기장에서 실제로 일어나게 함 ──
// 단계: { do: "shot", by, result, kind } { do: "pass", from, to, air } { do: "carry", by, dist } { do: "steal", by }
//       { do: "give", to } { do: "restart", kind, team, x, y, taker, then:[...] } { do: "emit", lines } { do: "wait", t }
export function setScript(S, steps) { S.script = steps.slice(); S.scur = null; S.stage = null; S.pickOnly = null; for (const p of S.P) if (p.ov?.stage) p.ov = null; }
export function runScript(S) {
  for (let guard = 0; guard < 6; guard++) {
    if (S.scur) {
      const c = S.scur;
      if (c.until && !c.until(S)) { if (S.t < c.deadline) return; S.timeouts = (S.timeouts || 0) + 1; S.pickOnly = null; if (S.trace) S.trace.push({ t: S.t, k: "timeout", step: c.name }); }
      S.scur = null;
    }
    const st = S.script.shift();
    if (!st) { if (S.trace && !S.traceEnd) { S.traceEnd = true; S.trace.push({ t: S.t, k: "end", team: S.restart ? S.restart.team : S.holder ? S.holder.team : null, restart: S.restart?.kind || null, fl: !!S.ball.fl }); } return; }
    S.traceEnd = false;
    S.scur = startStep(S, st);
    if (S.scur) S.scur.name = st.do + (st.by ? ":" + st.by.name : st.to ? ":" + st.to.name : "");
  }
}
function startStep(S, st) {
  const busy = (fn, max = 6) => ({ until: fn, deadline: S.t + max });
  const ready = () => !S.ball.fl && S.phase === "play";
  if (st.do === "emit") { emit(S, "lines", { lines: st.lines }); return null; }
  if (st.do === "runTo") { const p = st.p; if (p && p !== S.holder) p.ov = OV(clamp(st.x, 2, 103), clamp(st.y, 2, 66), st.v ?? SPRINT, "recv"); return null; }   // 공 없는 선수가 먼저 뛰어 들어감
  if (st.do === "waitNear") { const { p } = st; if (st.hold && S.holder === st.hold) st.hold.ov = OV(st.hold.x, st.hold.y, 1.5, "carry"); return busy(() => hyp(p.x - st.x, p.y - st.y) < (st.r ?? 3), st.max ?? 3); }
  if (st.do === "wait") { const end = S.t + st.t; return busy(() => S.t >= end, st.t + 0.1); }
  if (st.do === "give") { const p = st.to; if (hyp(p.x - S.ball.x, p.y - S.ball.y) > 2.5 && !S.ball.fl) { launch(S, p.x, p.y, { T: 0.3, kind: "pass" }); return busy(() => !S.ball.fl, 1); } give(S, p); S.decideAt = S.t + range(0.4, 0.8); return null; }
  if (st.do === "steal") {
    // 공 가진 선수는 거의 멈추고, 빼앗는 선수가 달려가 발을 넣음 (공이 미끄러져 붙지 않게 실제로 닿을 때까지)
    const p = st.by, H = S.holder;
    if (H === p) return null;
    if (H) { H.stun = 0.8; H.ov = OV(H.x, H.y, 1.2); }
    S.pickOnly = p;
    emit(S, "steal", { by: p.name, team: p.team, victim: H?.name, silent: true });
    if (p.pos === "GK") {
      // 골키퍼는 골문을 비우고 공을 쫓아 25~35m까지 나가지 않음 (§93): 가까운 공만 골문 앞에서 잡고,
      // 멀리 있는 공은 대본 문장("골키퍼가 잡았다")대로 골키퍼가 나온 자리로 와서 품에 안김
      const goalX = p.team === "us" ? 0 : 105, g = dirOf(p.team), far = hyp(S.ball.x - goalX, S.ball.y - 34) > 16;
      const tx = far ? clamp(goalX + g * 11, 1, 104) : clamp(S.ball.x, Math.min(goalX, goalX + g * 2), Math.max(goalX, goalX + g * 16));
      const ty = far ? clamp(34 + (S.ball.y - 34) * 0.55, 22, 46) : clamp(S.ball.y, 4, 64);
      p.ov = OV(tx, ty, SPRINT);
      return { until: S2 => {
          if (S2.holder === p) { p.ov = null; S2.pickOnly = null; return true; }
          const b = S2.ball;
          if (!far) { p.ov = OV(b.x, b.y, SPRINT);
            if (!b.fl && hyp(p.x - b.x, p.y - b.y) < 1.4) { p.ov = null; give(S2, p); S2.decideAt = S2.t + range(0.3, 0.6); S2.pickOnly = null; return true; }
            return false; }
          if (!b.fl && hyp(p.x - tx, p.y - ty) < 2.2) {     // 골키퍼가 나온 자리로 공이 굴러와 품에 (그 자리에 선 채로 받음)
            p.ov = null; S2.holder = null; S2.last = p; S2.lastTeam = p.team;
            launch(S2, p.x, p.y, { T: Math.max(0.3, hyp(b.x - p.x, b.y - p.y) / 20), kind: "pass", then: S3 => { S3.pickOnly = null; give(S3, p); } });
          }
          return false; },
        deadline: S.t + (far ? 4.5 : 1.2 + hyp(p.x - S.ball.x, p.y - S.ball.y) / 7.5) };
    }
    return { until: S2 => { const b = S2.ball; p.ov = OV(b.x, b.y, SPRINT);
        if (S2.holder === p) { p.ov = null; S2.pickOnly = null; return true; }
        if (!b.fl && hyp(p.x - b.x, p.y - b.y) < 1.4) { p.ov = null; give(S2, p); S2.decideAt = S2.t + range(0.3, 0.6); S2.pickOnly = null; return true; }
        return false; },
      deadline: S.t + 1.2 + hyp(p.x - S.ball.x, p.y - S.ball.y) / 7.5 };
  }
  // 걷어 내기 / 밖으로 차기: 공에 닿은 뒤 멀리 (out: "touch" 터치라인 밖, "goal" 골라인 밖)
  if (st.do === "clear") {
    const p = st.by, H = S.holder;
    if (H && H !== p) { H.stun = 0.8; H.ov = OV(H.x, H.y, 1.2); }
    S.pickOnly = p;
    const kick = S2 => {
      S2.pickOnly = null; p.ov = null;
      const g = dirOf(p.team), b = S2.ball;
      let tx = clamp(b.x + g * range(20, 32), 2, 103), ty = clamp(b.y + range(-14, 14), 3, 65);
      if (st.out === "touch") { tx = clamp(b.x + g * range(4, 12), 2, 103); ty = b.y < 34 ? -3 : 71; }
      if (st.out === "touchFar") { tx = clamp(b.x + g * range(16, 26), 2, 103); ty = b.y < 34 ? 71 : -3; }   // 반대편으로 넘긴 공이 길어서 그쪽 터치라인 밖으로
      if (st.out === "goal") { tx = p.team === "us" ? 108 : -3; ty = clamp(b.y + range(-10, 10), 10, 58); }
      S2.last = p; S2.lastTeam = p.team; S2.holder = null;
      emit(S2, "clear", { by: p.name, team: p.team, me: p.me, x: ox(p.team, b.x), silent: true });
      launch(S2, tx, ty, { air: true, h: st.out === "touchFar" ? 7 : st.out ? 3 : 6, kind: "clear", then: S3 => landLoose(S3) });
    };
    return { until: S2 => { const b = S2.ball; if (b.fl) return false;
        if (S2.holder === p || hyp(p.x - b.x, p.y - b.y) < 1.5) { kick(S2); return true; }
        p.ov = OV(b.x, b.y, SPRINT); return false; },
      deadline: S.t + 1.2 + hyp(p.x - S.ball.x, p.y - S.ball.y) / 7.5 };
  }
  // 가로채기: from이 to에게 준 패스를 by가 길목에서 끊음
  if (st.do === "passCut") {
    const { from, to } = st;
    if (S.holder !== from) return null;
    const b = S.ball, dx = to.x - b.x, dy = to.y - b.y, L2 = Math.max(1, dx * dx + dy * dy);
    // 패스 길 위에서 가장 빨리 닿을 수 있는 상대가 끊음 (문장이 이름을 말하면 그 선수, 단 너무 멀면 가까운 선수)
    const reach = (o, uu) => hyp(o.x - (b.x + dx * uu), o.y - (b.y + dy * uu)) / 8.2 - (st.air ? 0.35 : 0.12) - uu * Math.sqrt(L2) / (st.air ? 26 : 15.5);
    const bestU = o => { let bu = 0.5, bv = 1e9; for (let uu = 0.25; uu <= 0.86; uu += 0.05) { const v = reach(o, uu); if (v < bv) { bv = v; bu = uu; } } return [bu, bv]; };
    let [u, slack] = bestU(st.by);
    if (slack > 1.2) { for (const o of S.P) if (o.team !== from.team && o.ri && o.pos !== "GK") { const [uu, vv] = bestU(o); if (vv < slack) { slack = vv; u = uu; st.by = o; } } }
    const cutBy = st.by, P = [b.x + dx * u, b.y + dy * u];
    const T = Math.max((st.air ? 0.35 + hyp(P[0] - b.x, P[1] - b.y) / 26 : 0.15 + hyp(P[0] - b.x, P[1] - b.y) / 15.5), hyp(cutBy.x - P[0], cutBy.y - P[1]) / 8.2 + 0.1);
    const by = cutBy;
    S.last = from; S.lastTeam = from.team; from.ov = null;
    emit(S, "pass", { from: from.name, to: to.name, team: from.team, kind: "ground", me: from.me, toMe: to.me, silent: true });
    by.ov = OV(P[0], P[1], SPRINT, "recv");
    S.pickOnly = by;
    launch(S, P[0], P[1], { kind: "pass", T, air: !!st.air, h: st.air ? 3.5 : undefined, then: S2 => { S2.pickOnly = null;
      if (hyp(by.x - P[0], by.y - P[1]) < 2.8) {
        if (st.air && st.headClear) { emit(S2, "header", { by: by.name, team: by.team, me: by.me, from: from.name, r: to.name, x: P[0], silent: true }); S2.last = by; S2.lastTeam = by.team;
          launch(S2, clamp(P[0] + dirOf(by.team) * range(14, 22), 2, 103), clamp(P[1] + range(-10, 10), 2, 66), { air: true, h: 5, kind: "clear", then: S3 => landLoose(S3) }); return; }
        give(S2, by); emit(S2, "intercept", { by: by.name, team: by.team, from: from.name, r: to.name, me: by.me, silent: true });
      } else { S2.pickOnly = by; by.ov = OV(P[0], P[1], SPRINT, "recv"); landLoose(S2); } } });
    return busy(() => !S.ball.fl && (S.holder === by || S.phase !== "play" || (st.air && st.headClear && S.holder !== from)), T + 2.5);   // 머리로 걷어 낸 공은 떨어지면 끝
  }
  // 제치기: by가 공을 몰고 victim을 지나쳐 감 (victim은 잠깐 멈칫)
  if (st.do === "beat") {
    const p = st.by, v = st.victim;
    if (S.holder !== p) return null;
    if (v) { v.stun = 1.2; v.ov = OV(v.x, v.y, 1); }
    const g = dirOf(p.team), tx = clamp(p.x + g * (st.dist ?? 9), 3, 102), ty = clamp(p.y + (v && Math.abs(v.y - p.y) < 3 ? (p.y < 34 ? 3 : -3) : 0), 3, 65);
    p.ov = OV(tx, ty, 8, "carry");
    return busy(S2 => { if (hyp(p.x - tx, p.y - ty) < 0.8 || S2.holder !== p) { if (v) v.ov = null; return true; } return false; }, (st.dist ?? 9) / 7 + 1);
  }
  if (st.do === "carry") {
    const p = st.by;
    if (S.holder !== p) {
      // 공이 멀리 있으면 먼저 가서 잡고 나서 몰고 감 (공이 미끄러져 붙지 않게)
      if (S.ball.fl || hyp(p.x - S.ball.x, p.y - S.ball.y) > 2.5) { S.script.unshift({ ...st, reached: true }); return st.reached ? null : startStep(S, { do: "steal", by: p }); }
      give(S, p);
    }
    const g = dirOf(p.team);
    const dist = st.toGoal != null ? clamp(105 - ox(p.team, p.x) - st.toGoal, 0, 60) : st.dist ?? 9;   // toGoal: 골문에서 이만큼 남을 때까지
    if (dist < 1) return null;
    const ty0 = st.toGoal != null ? p.y + (34 - p.y) * 0.45 : p.y + (st.dy ?? (34 - p.y) * 0.25);
    const tx = clamp(p.x + g * dist, 3, 102), ty = clamp(ty0, 3, 65);
    p.ov = OV(tx, ty, st.v ?? 7.6, "carry");
    if (!st.noStun) for (const o of S.P) if (o.team !== p.team && hyp(o.x - p.x, o.y - p.y) < (st.beat ? 7 : 4) && (o.pos !== "GK" || st.roundGK)) o.stun = st.beat ? 1.3 : 0.9;   // 제친 수비는 잠깐 휘청
    if (st.gkOut) { const gk = gkOf(S, other(p.team)); if (gk) { const gx = p.team === "us" ? 105 : 0, k = 0.38; gk.ov = OV(gx + (tx - gx) * k, 34 + (ty - 34) * k, RUN, "recv"); } }   // 골키퍼가 각을 좁히며 나옴
    return busy(S2 => hyp(p.x - tx, p.y - ty) < 0.8 || S2.holder !== p, hyp(tx - p.x, ty - p.y) / (st.v ?? 7.6) + 2.2);   // 옆으로 길게 모는 경우도 시간 넉넉히
  }
  // 공간 패스: 받을 선수가 먼저 뛰기 시작하고, 공은 그 선수가 닿을 빈 공간(수비 라인 뒤·사이)으로
  // air: 수비 머리 위로 띄움(뒷공간 한 방) / cross: 박스 안으로 / cut: 컷백(받는 선수가 뒤에서 들어옴) / overhit: 너무 길어서 골키퍼가 잡음
  if (st.do === "space") {
    const { from, to } = st, team = from.team, g = dirOf(team);
    if (S.holder !== from) give(S, from);
    const fx = ox(team, from.x), rx = ox(team, to.x), ry = to.y;
    let px, py;
    if (st.cross) { px = range(92, 96); py = 34 + (ry < 34 ? -1 : 1) * range(1, 5); }
    else if (st.cut) { px = range(88, 91.5); py = 34 + (from.y < 34 ? 1 : -1) * range(0, 5); }
    else {
      const line = offLine(S, team);
      px = clamp(Math.max(rx + (st.air ? 11 : 8), line + (st.air ? 6 : 4)), fx + 6, st.overhit ? 98 : 90);
      py = ry + (34 - ry) * (st.air ? 0.15 : 0.3);
      if (st.wide) { px = clamp(rx + 6, fx - 4, 88); py = ry; }
      if (st.along) { px = clamp(rx + 9, fx + 4, 88); py = ry + (ry < 34 ? -1.5 : 1.5); }   // 터치라인을 따라 달리는 선수 앞으로 (오버래핑)
    }
    if (st.overhit) { px = Math.max(px, 95.5); py = 34 + (py - 34) * 0.4; }
    const tp = [clamp(ox(team, px), 2, 103), clamp(py, 3, 65)];
    const d = hyp(tp[0] - S.ball.x, tp[1] - S.ball.y);
    S.last = from; S.lastTeam = team; S.chain.push(from); from.ov = null;
    emit(S, "pass", { from: from.name, to: to.name, team, kind: st.cross ? "cross" : st.air ? (d > 40 ? "long" : "air") : "through", fx, fy: oy(team, from.y), tx: px, ty: oy(team, tp[1]), me: from.me, toMe: to.me, silent: true });
    const air = !!(st.air || st.cross);
    const T0 = air ? 0.35 + d / 26 : 0.12 + d / 15.5;
    const need = hyp(to.x - tp[0], to.y - tp[1]) / 8.4 + 0.15;           // 받을 선수가 그 자리에 닿는 시간만큼은 날아감
    const T = Math.max(T0, st.overhit ? T0 : need);
    to.ov = OV(tp[0] - g * 0.4, tp[1], SPRINT, "recv");
    // 수비: 가장 가까운 한 명이 반 박자 늦게 따라감 (뒷공간 경주)
    const chaser = S.P.filter(p => p.team !== team && p.ri && p.pos !== "GK" && !p.stun).sort((a, b) => hyp(a.x - tp[0], a.y - tp[1]) - hyp(b.x - tp[0], b.y - tp[1]))[0];
    if (chaser && !st.cross) chaser.ov = OV(tp[0] - g * 2.2, tp[1] + (chaser.y < tp[1] ? -1.2 : 1.2), 7.6, "recv");
    const gk = gkOf(S, other(team));
    if (st.overhit && gk) gk.ov = OV(tp[0], tp[1], SPRINT, "recv");
    launch(S, tp[0], tp[1], { air, T, h: st.cross ? 3.2 : st.air ? Math.min(9, 2.5 + d * 0.12) : undefined, kind: "pass", then: S2 => {
      if (st.overhit && gk) { give(S2, gk); return; }                                   // 문장은 결과 문장이 말함 (골키퍼가 잡는다)
      if (hyp(to.x - tp[0], to.y - tp[1]) < 2.6) give(S2, to);
      else { S2.pickOnly = to; S2.holder = null; S2.ball.fl = null; S2.ball.roll = null; to.ov = OV(tp[0], tp[1], SPRINT, "recv"); }   // 공은 그 자리에 멈추고 받을 선수가 달려가 잡음 (밖으로 나가지 않게)
    } });
    return busy(() => !S.ball.fl && S.holder === (st.overhit && gk ? gk : to), T + 3);
  }
  if (st.do === "pass") {
    const { from, to } = st;
    if (S.holder !== from) {
      if (S.ball.fl || hyp(from.x - S.ball.x, from.y - S.ball.y) > 2.5) { if (st.reached) return null; S.script.unshift({ ...st, reached: true }); return startStep(S, { do: "steal", by: from }); }
      give(S, from);
    }
    const g = dirOf(to.team);
    const tp = st.tp || [clamp(to.x + g * (st.lead ?? 2), 2, 103), clamp(to.y, 2, 66)];
    passTo(S, from, to, tp, { air: !!st.air, cross: !!st.cross, force: true, kind: st.kind || (st.air ? "air" : "ground") });
    if (S.ball.fl) {
      const need = hyp(to.x - tp[0], to.y - tp[1]) / 8.2 + 0.1;              // 받을 선수가 그 자리에 닿을 시간만큼은 공이 날아가게 (도착 전에 공이 미끄러져 붙지 않게)
      if (S.ball.fl.T < need) S.ball.fl.T = need;
      S.ball.fl.then = S2 => { give(S2, to); };
    }
    return busy(() => !S.ball.fl, (S.ball.fl?.T ?? 0) + 1.5);
  }
  if (st.do === "shot") {
    const p = st.by;
    if (S.shotVar && S.holder !== p && !st.fetch && (S.ball.fl || hyp(p.x - S.ball.x, p.y - S.ball.y) > 3)) {   // §132: 공에서 먼 선수는 먼저 공까지 뛰어감 (공이 발 앞으로 순간이동하지 않게)
      st.fetch = true; S.script.unshift(st); S.pickOnly = p;
      const bx = S.ball.fl ? S.ball.fl.x1 : S.ball.x, by = S.ball.fl ? S.ball.fl.y1 : S.ball.y;
      p.ov = OV(clamp(bx, 1, 104), clamp(by, 1, 67), SPRINT + 0.6, "recv");
      return busy(() => !S.ball.fl && (S.holder === p || hyp(p.x - S.ball.x, p.y - S.ball.y) < 1.6), 2.5);
    }
    if (S.holder !== p) { if (hyp(p.x - S.ball.x, p.y - S.ball.y) > 3) { S.ball.fl = null; S.ball.x = p.x + dirOf(p.team) * 0.8; S.ball.y = p.y; } give(S, p); }
    shoot(S, p, { result: st.result, kind: st.kind || "shot", assist: st.assist ?? null, silent: true, saveKind: st.saveKind || null, blocker: st.blocker || null, parryTo: st.parryTo || null, miss: st.miss || null });
    return busy(() => !S.shot, 4);                         // 슈팅 결과가 나는 순간 다음 단계(중계 문장)로
  }
  if (st.do === "restart") {
    setRestart(S, st.kind, st.team, st.x, st.y);
    S.restart.taker = st.taker || null;
    S.restart.script = !st.giveBack;                     // giveBack: 상대가 우리 선수에게 공을 돌려주는 스로인 (쓰러진 선수 장면)
    S.restart.giveBack = st.giveBack || null;
    S.restart.at = S.t + (st.delay ?? 1.4);
    S.restart.pack = !!st.pack;                          // 먼 프리킥: 박스 안에 모임
    if (st.runner) st.runner.ov = OV(st.runTo[0], st.runTo[1], SPRINT, "recv");   // 받을 동료는 먼저 박스로 뛰어 들어감 (공을 받으면 풀림)
    if (st.runs) for (const [p, x, y] of st.runs) if (p) p.ov = OV(clamp(x, 2, 103), clamp(y, 2, 66), SPRINT, "plan");   // plan: 공이 제자리에 놓일 때(give) 풀리지 않게   // 세트피스 갈래 선택지: 공을 내려놓는 동안 미리 그 자리로
    return busy(S2 => S2.phase === "play" && !S2.restart, (st.delay ?? 1.4) + 5);
  }
  // 몸으로 막아 공을 골라인 밖으로: 공은 천천히 굴러 라인을 넘고(마지막 터치는 상대 → 우리 골킥), 나는 공 옆에서 등으로 막고, 상대는 등 뒤에
  if (st.do === "shield") {
    const p = st.by, o = st.opp, b = S.ball;
    if (S.holder) { S.holder.ov = null; S.holder = null; }
    if (o) { S.last = o; S.lastTeam = o.team; }
    const gx = p.team === "us" ? -2.2 : 107.2, ty = clamp(b.y + (b.y < 34 ? -1 : 1), 2, 66);
    launch(S, gx, ty, { T: 1.5, kind: "pass", then: S2 => landLoose(S2) });
    const lx = p.team === "us" ? 0.9 : 104.1, g = dirOf(p.team);            // 공과 함께 라인 쪽으로 걸어가며 등으로 막음 (착지하면 풀림)
    p.ov = OV(lx, clamp(ty + (ty < 34 ? 1.1 : -1.1), 1, 67), 4.4, "recv");
    if (o) { o.stun = 1.4; o.ov = OV(lx + g * 1.6, clamp(ty + (ty < 34 ? 2.4 : -2.4), 1, 67), 4.2, "recv"); }
    return busy(S2 => !S2.ball.fl, 2.2);
  }
  if (st.do === "release") { S.decideAt = S.t + 0.3; return null; }
  return null;
}
// 대본이 다 끝났는지
export const scriptDone = S => !S.script.length && !S.scur;
export const isDead = S => S.phase === "dead";

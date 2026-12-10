// 공을 잡았을 때의 판단과 패스
// 경기장 시뮬레이션(sim.js)에서 역할별로 나눈 모듈
import { rand, range, clamp } from "../../rng.js";
import { RUN, SPRINT, DRIB, wxOf, BOD_K, OV, other, dirOf, ox, oy, hyp, OUT_K, xgAt, gkOf, emit, launch, give, SIMK } from "./base.js";
import { offLine } from "./shape.js";
import { laneRisk, keepV, lossV, oneOnOne, oneOnOneAct, foePace } from "./duel.js";
import { shoot } from "./shoot.js";
import { endPlan, newPlan, planNext, planRecv, planDecide } from "./plan.js";
import { setRestart } from "./restart.js";
import { step } from "./loop.js";

export function decide(S) {
  const H = S.holder; if (!H) return;
  if (S.fShot) { const f = S.fShot; S.fShot = null; if (f.p === H && S.t < f.until && !H.me) return shoot(S, H, { qm: f.qm ?? 0.5, kind: f.kind, pot: !!f.pot }); }   // 프리킥·코너킥을 옆으로 받은 선수: 바로 슈팅 (2초 안, 다른 판단이 먼저면 없던 일)
  if (oneOnOne(S, H) && oneOnOneAct(S, H)) return;
  if (S.oneOn && S.oneOn !== H) S.oneOn = null;
  if (!S.plan || S.plan.team !== H.team) newPlan(S, H);
  if (S.plan && !S.plan.recycle && planDecide(S, H)) return;
  if (S.plan?.recycle && (S.t >= S.plan.until || (S.plan.build && (S.plan.done >= S.plan.need || ox(H.team, H.x) > 60)))) {   // 빌드업이 끝나면(패스 몇 번 또는 상대 진영) 공격 시작
    endPlan(S); newPlan(S, H, true); if (S.plan && !S.plan.recycle && planDecide(S, H)) return;
  }
  const team = H.team, g = dirOf(team), foe = other(team);
  const hx = ox(team, H.x), hy = oy(team, H.y);
  let near = 99, nearO = null;
  for (const o of S.P) if (o.team === foe && o.ri) { const d = hyp(o.x - H.x, o.y - H.y); if (d < near) { near = d; nearO = o; } }
  const st = S.style[team] || {};
  const cw = !!st.counter && S.wonAt != null && S.t - S.wonAt < 4 && hx < 72;   // 역습형: 뺏은 직후에는 앞으로, 길게
  const noise = () => Math.exp((rand() - 0.5) * 0.7);
  const opts = [];
  const here = keepV(hx, hy), lose = lossV(hx, hy);

  if (H.pos === "GK") {                     // 골키퍼: 짧게 수비수에게, 아니면 길게
    for (const r of S.P) {
      if (r.team !== team || !r.ri) continue;
      const long = r.pos !== "DF";
      const tp = [clamp(r.x + g * (long ? 2 : 0), 2, 103), r.y], lr = laneRisk(S, H, r, tp, long);
      const v = keepV(ox(team, tp[0]), oy(team, tp[1])) * (long ? (st.long ? 0.6 : 0.35) : 1);
      opts.push({ k: "pass", r, tp, air: long, u: Math.max(0, (1 - lr.risk) * v - lr.risk * lossV(ox(team, tp[0]), oy(team, tp[1]))) * noise() });
    }
  } else {
    // 슈팅 (공격 3분의 1 지역에서만. 중거리는 성향이 있을 때만 가끔)
    const dGoal = hyp(105 - hx, 34 - hy);
    if (hx >= 70 && dGoal < 30 && (dGoal <= 21 || (H.longShot && rand() < 0.35))) {
      const q = xgAt(hx, hy) * (near < 1.6 ? 0.55 : near < 3 ? 0.8 : 1);
      opts.push({ k: "shoot", u: (q * 1.5 + 0.02) * noise() * (S.shootMul?.[team] ?? 1) });
    } else if (SIMK.potU && hx >= 66 && dGoal > 21 && dGoal <= 30 && Math.abs(hy - 34) < 17 && near > 1.5 && !H.me && !S.bias && !S.scur && !S.script.length && !(S.plan && !S.plan.recycle)) {
      opts.push({ k: "shoot", pot: true, u: SIMK.potU * (near > 4 ? 1.4 : 1) * noise() * (S.shootMul?.[team] ?? 1) });   // 중거리 시도 (§90): 공격 계획 없이 박스 앞에서 공을 잡으면 가끔 때려 봄. 대부분 막히거나 빗나감
    }
    // 패스
    const off = offLine(S, team);
    for (const r of S.P) {
      if (r.team !== team || r === H || !r.ri) continue;
      const lead = r.ov?.recv ? 0 : 0.45;
      const tp = [clamp(r.x + r.vx * lead + g * (r.pos === "FW" ? 1.5 : 0.5), 2, 103), clamp(r.y + r.vy * lead, 2, 66)];
      const rx = ox(team, tp[0]), ry = oy(team, tp[1]);
      const dist = hyp(tp[0] - H.x, tp[1] - H.y);
      const build = S.plan?.build && S.plan.team === team;
      if (dist < 4 || dist > (build ? 26 : st.long || cw ? 50 : 40)) continue;
      const wide = hx > 78 && Math.abs(hy - 34) > 12 && rx > 86 && Math.abs(ry - 34) < 12;
      const air = wide || dist > 32;
      const lr = laneRisk(S, H, r, tp, air);
      const offside = ox(team, r.x) > off + 0.3 && rx > 52.5;
      let v = keepV(rx, ry);
      if (wide) v = 0.17 * Math.exp((r.st.jump - 50) / 60) * (st.cross ? 1.3 : 1);          // 크로스: 문전 경합
      const mid = lossV((hx + rx) / 2, (hy + ry) / 2);
      let free = 99; for (const o of S.P) if (o.team === foe && o.ri) free = Math.min(free, hyp(o.x - tp[0], o.y - tp[1]));
      v += clamp(free - 2, 0, 6) * 0.0012;                                                 // 받을 자리에 여유가 있으면 더 좋음
      let u = (1 - lr.risk) * (v + clamp(rx - hx, -15, 30) * S.prog * (cw ? 1.8 : st.keep ? 0.75 : 1) * (S.gs[team].cur === "chase" ? 1 + 0.15 * S.gs[team].k : S.gs[team].cur === "open" ? 1 + 0.1 * S.gs[team].k : 1)) - lr.risk * mid;   // 점유형은 앞으로 덜 서두름
      if (offside) u = Math.min(u, 0) - 0.01;
      if (air && !wide) u *= st.long ? 0.6 : cw ? 0.55 : 0.4;
      if (r === S.chain[S.chain.length - 1]) u *= 0.75;                                       // 방금 준 선수에게 바로 돌려주는 건 덜
      if (st.keep && !air) u *= 1.1 * (1 - lr.risk * 0.6);   // 점유형: 끊길 만한 패스는 덜 고름 (공을 지킴)
      if (st.long && air && !wide && r.pos === "FW" && (H.pos === "DF" || H.pos === "GK")) u *= 1.4;   // 롱볼형: 수비가 공격수 머리로 바로
      if (st.ace && r.ace) u *= 1.5;
      if (build) { if (air) continue; u = (1 - lr.risk) * (keepV(rx, ry) + clamp(rx - hx, -10, 20) * S.prog * 0.5 + 0.006) - lr.risk * mid * 1.4; }   // 빌드업: 안전한 짧은 패스
      if (r.runUntil > S.t && free > 3) u *= 1.35;                                           // 패스하고 뛰어든 선수 (원투)
      if (r.me && S.bias?.me) u = u > 0 ? u * S.bias.me : u;
      opts.push({ k: "pass", r, tp, air, cross: wide, u: (u > 0 ? u * noise() : u), risk: lr.risk });
      // 침투 패스: 뛰어드는 선수 앞 빈 공간으로
      if ((r.runner || r.pos === "FW" || r.runUntil > S.t) && !build && !offside && ox(team, r.x) > 55 && ox(team, r.x) > hx - 5) {
        for (const L of [7, 12]) {
          const sp = [clamp(r.x + g * L, 3, 102), clamp(r.y + (34 - r.y) * 0.15, 3, 65)];
          const sx = ox(team, sp[0]), sy = oy(team, sp[1]);
          if (sx > 101) continue;
          const d2 = hyp(sp[0] - H.x, sp[1] - H.y);
          if (d2 > 48) continue;
          const air2 = d2 > 30;
          const lr2 = laneRisk(S, H, r, sp, air2);
          let u2 = (1 - lr2.risk) * (keepV(sx, sy) + clamp(sx - hx, -15, 30) * S.prog) - lr2.risk * lossV((hx + sx) / 2, (hy + sy) / 2);
          u2 *= (S.style[team]?.counter ? 1.15 : 1) * (air2 ? 0.45 : 1);
          if (u2 > 0) { const fp = foePace(S, foe, sp); if (r.pace !== 1 || fp !== 1) u2 *= clamp(1 + (r.pace - fp) * 4, 0.75, 1.35); }   // 발 빠른 선수에게는 뒷공간 패스를 더 (§A)
          if (r.me && S.bias?.me) u2 = u2 > 0 ? u2 * S.bias.me : u2;
          opts.push({ k: "pass", r, tp: sp, air: air2, through: true, space: true, u: u2 > 0 ? u2 * noise() : u2, risk: lr2.risk });
        }
      }
    }
    // 드리블: 앞에 공간이 있으면 몰고 나감, 수비가 막고 있으면 제치기
    // 앞으로 7m. 박스 근처에서는 골문 쪽으로 파고듦
    const wing = Math.abs(hy - 34) > 14 && hx < 94;                                            // 측면에서는 터치라인을 따라 끝까지
    const k = wing ? 0 : clamp((hx - 72) / 22, 0, 1), gxT = ox(team, 99), dxT = gxT - H.x, dyT = 34 - H.y, dT = hyp(dxT, dyT) || 1;
    const ux = (1 - k) * g + k * dxT / dT, uy = (1 - k) * (34 - H.y) * 0.004 + k * dyT / dT, un = hyp(ux, uy) || 1;
    const ahead = [clamp(H.x + ux / un * 7, 2, 103), clamp(H.y + uy / un * 7, 3, 65)];
    let block = 0, front = false;
    for (const o of S.P) {
      if (o.team !== foe || !o.ri) continue;
      const d = hyp(o.x - ahead[0], o.y - ahead[1]); if (d < 6) block += (6 - d) / 6;
      if (hyp(o.x - H.x, o.y - H.y) < 3.5 && (o.x - H.x) * g > -0.5) front = true;
    }
    // §99 드리블 방향 변주: (1) 측면 깊은 곳에서는 가끔 45도 안쪽 컷인, (2) 앞이 막혔으면 수비가 덜 붙은 대각선으로 탈압박
    // 매 프레임이 아니라 판단할 때만, 난수를 더 쓰지 않고(위상으로) 고름. 뒤로 물러나는·터치라인 밖으로 나가는 방향은 고르지 않음
    let carryKind = "fwd";
    if (!S.scur && !S.script.length && !S.bias) {
      const freeAt = tp => { let f = 99; for (const o of S.P) if (o.team === foe && o.ri) f = Math.min(f, hyp(o.x - tp[0], o.y - tp[1])); return f; };
      const sg = hy < 34 ? 1 : -1;                                                    // 가운데 쪽(+1) / 터치라인 쪽(-1)
      const inward = [clamp(H.x + 4.6, 2, 103), clamp(H.y + sg * 4.8, 3.5, 64.5)];     // 45도 안쪽
      const outward = [clamp(H.x + 4.2, 2, 103), clamp(H.y - sg * 4.4, 3.5, 64.5)];    // 45도 바깥
      const fwd = freeAt(ahead);
      if (front || block > 0.5) {                                                      // 앞이 막혔으면 수비가 비켜 준 대각선으로
        const two = [inward, outward].sort((a, b) => freeAt(b) - freeAt(a))[0];
        if (two && freeAt(two) > fwd + 0.2) { ahead[0] = two[0]; ahead[1] = two[1]; carryKind = two === inward ? "cutin" : "escape"; }
      } else if (wing && hx >= 58 && hx <= 92 && freeAt(inward) > fwd - 0.8 && Math.sin(S.t * 0.37 + H.ph[0] * 1.3) > 0) {
        ahead[0] = inward[0]; ahead[1] = inward[1]; carryKind = "cutin";                // 측면 깊은 곳: 가끔 안쪽으로 접어 들어감 (인사이드 컷인)
      }
    }
    const va = keepV(ox(team, ahead[0]), oy(team, ahead[1])) + 7 * S.prog;
    let carryU;
    if (front || block > 0.6) {
      const pT = clamp(S.tk + 0.06 + ((nearO?.st.def ?? 50) - H.st.drib) / 85 + ((nearO?.bod ?? 0) - H.bod) / BOD_K, 0.1, 0.8);
      carryU = (1 - pT) * va - pT * lose * 0.9;
    } else carryU = va * (1 - Math.min(0.5, block * 0.25)) * (near < 6 ? 0.75 : 1);
    if (st.counter && S.chain.length < 3) carryU *= 1.15;
    if (near > 7 && !front && block < 0.3) carryU *= 1.25;                                   // 앞이 비었으면 몰고 나감
    if (S.plan?.build && near > 6 && hx < 55) carryU *= 1.15;                                 // 빌드업 중 압박이 없으면 몰고 올라감
    if (S.plan?.build && near < 4 && carryU > 0) carryU *= 0.3 + Math.max(0, (H.st.drib - 55) / 100);   // 빌드업 중 압박이 오면 혼자 끌지 않고 짧게 내줌 (드리블 좋은 선수만 가끔 벗겨 냄)
    if ((H.pos === "FW" || H.role === "LM" || H.role === "RM") && hx > 62 && front) carryU *= 1 + (H.st.drib - 50) / 120;   // 공격 3분의 1: 드리블 좋은 선수는 제치기를 더 시도
    if (hx > 70 && carryU > 0) carryU *= near < 5 ? 0.55 : 0.8;                            // 박스 근처에서 계속 끌면 막힘
    opts.push({ k: "carry", carry: carryKind, tp: ahead, u: carryU > 0 ? carryU * noise() * (st.keep ? 0.8 : 1) : carryU });
    // 걷어 내기: 자기 박스 근처에서 압박받으면
    if (hx < 25 && near < 3.5) opts.push({ k: "clear", u: 0.01 * noise() });
    // 공 지키기 (잠깐 기다림)
    if (!H.held) opts.push({ k: "hold", u: near < 2.5 ? here * 0.5 - lose * 0.35 : here * 0.85 * noise() });
  }
  let best = opts[0];
  for (const o of opts) if (o.u > best.u) best = o;
  if (cw && best.k === "pass" && best.r && ox(team, best.tp[0]) - hx >= 18 && hyp(best.tp[0] - H.x, best.tp[1] - H.y) >= 24) emit(S, "counterGo", { team, by: H.name, to: best.r.name });
  if (S.dbg) { const k = (S.plan?.build ? "B_" + (near < 3 ? "압박_" : "") : "") + (hx > 70 ? "F_" : "") + best.k + (best.k === "carry" && best.carry !== "fwd" ? "_" + best.carry : "") + (H.pos === "GK" ? "GK" : "") + (best.air ? "A" : "") + (best.through ? "T" : "") + (best.k === "pass" && best.r && ox(team, best.tp[0]) < hx - 3 ? "back" : ""); S.dbg[k] = (S.dbg[k] || 0) + 1; }
  act(S, H, best);
}
function avgDef(S, team) { let s = 0, n = 0; for (const p of S.P) if (p.team === team && p.pos !== "GK") { s += p.st.def; n++; } return n ? s / n : 50; }

function act(S, H, o) {
  const g = dirOf(H.team);
  if (o.k === "shoot") return shoot(S, H, o.pot ? { kind: "long", pot: true } : {});
  if (o.k === "pass") return passTo(S, H, o.r, o.tp, { air: o.air, cross: o.cross, space: !!o.space });
  if (o.k === "carry") {
    H.ov = OV(o.tp[0], o.tp[1], DRIB + (H.st.drib - 50) / 60, "carry");
    S.decideAt = S.t + range(0.5, 0.9);
    return;
  }
  if (o.k === "clear") {
    const touch = Math.abs(H.y - 34) > 16 && rand() < OUT_K.clearTouch;   // 측면에서 몰리면 터치라인 밖으로 (§90)
    const tx = clamp(H.x + g * (touch ? range(12, 28) : range(35, 50)), 3, 102), ty = touch ? (H.y < 34 ? -3 : 71) : clamp(H.y + range(-18, 18), 2, 66);
    emit(S, "clear", { by: H.name, team: H.team, me: H.me, x: ox(H.team, H.x) });
    launch(S, tx, ty, { air: true, h: 9, kind: "clear", then: S2 => landLoose(S2) });
    S.last = H; S.lastTeam = H.team;
    return;
  }
  // 공 지키기: 제자리에 서 있지 않고 가장 가까운 상대 반대쪽으로 몸을 돌려 비켜섬
  let nx = 0, ny = 0, nd = 99;
  for (const q of S.P) if (q.team !== H.team && q.ri) { const d = hyp(q.x - H.x, q.y - H.y); if (d < nd) { nd = d; nx = q.x; ny = q.y; } }
  if (nd < 8) { const ux = (H.x - nx) / Math.max(0.5, nd), uy = (H.y - ny) / Math.max(0.5, nd); H.ov = OV(clamp(H.x + ux * 2.5 + g * 0.6, 3, 102), clamp(H.y + uy * 2.5, 3, 65), 2.6, "carry"); }
  else H.ov = OV(clamp(H.x + g * 2.5, 3, 102), H.y, 3.2, "carry");
  H.held = true; S.decideAt = S.t + range(0.3, 0.6);
}

// 패스 실행: 찬 순간 결과(성공·가로채기·빗나감·오프사이드)를 정하고 공을 보냄
export function passTo(S, H, r, tp, { air = false, cross = false, force = false, kind, noOff = false, step = null, space = false } = {}) {
  const team = H.team;
  const d = hyp(tp[0] - S.ball.x, tp[1] - S.ball.y);
  const offside = !force && !noOff && ox(team, r.x) > offLine(S, team) + 0.3 && ox(team, tp[0]) > 52.5;
  S.passD = d;                                             // 방금 찬 패스 길이 (해설이 길게라고 말해도 되는지)
  S.passAir = !!air;                                       // 방금 찬 패스가 떴는지 (해설이 '머리로'라고 말해도 되는지, §90)
  const lr = laneRisk(S, H, r, tp, air);
  const pk = kind || (cross ? "cross" : air ? (d > 40 ? "long" : "air") : (ox(team, tp[0]) - ox(team, H.x) > 14 && ox(team, tp[0]) > 60 ? "through" : "ground"));
  emit(S, "pass", { from: H.name, to: r.name, team, kind: pk, fx: ox(team, H.x), fy: oy(team, H.y), tx: ox(team, tp[0]), ty: oy(team, tp[1]), me: H.me, toMe: r.me });
  if (S.style[team]?.long && air && r.pos === "FW" && (H.pos === "DF" || H.pos === "GK") && hyp(tp[0] - H.x, tp[1] - H.y) >= 32) emit(S, "longBall", { team, by: H.name, to: r.name });   // 롱볼형: 뒤에서 공격수 머리로
  if (S.plan?.build && S.plan.team === team) S.plan.done++;
  // 패스하고 움직이기: 준 선수는 앞쪽 빈 공간으로 뛰어 다시 받을 준비 (원투). 수비·골키퍼는 빼고
  if (!force && H.pos !== "GK" && H.pos !== "DF" && ox(team, H.x) > 30 && ox(team, H.x) < 88 && rand() < 0.6) {
    const g = dirOf(team), side = Math.abs(r.y - H.y) > 2 ? Math.sign(H.y - r.y) * 0 : (H.y < 34 ? 1 : -1);
    H.runUntil = S.t + range(1.3, 2.0);
    H.runTo[0] = clamp(r.x + g * range(7, 11), 3, 102); H.runTo[1] = clamp(H.y + (r.y - H.y) * 0.3 + side * 3, 4, 64);
  }
  S.last = H; S.lastTeam = team;
  S.chain.push(H);
  H.ov = null;
  if (!force && air && ox(team, H.x) >= 72 && Math.abs(oy(team, H.y) - 34) > 12 && ox(team, tp[0]) > 84 && Math.abs(oy(team, tp[1]) - 34) < 16) {   // 측면 크로스가 바로 앞 수비 발에 맞음 (§90)
    const bl = S.P.filter(p => p.team !== team && p.pos !== "GK" && p.ri && hyp(p.x - H.x, p.y - H.y) < 2.4 && (tp[0] - H.x) * (p.x - H.x) + (tp[1] - H.y) * (p.y - H.y) > 0)[0];
    if (bl && rand() < OUT_K.crossBlock) {
      emit(S, "crossBlock", { by: bl.name, team: bl.team, from: H.name, me: bl.me, fromMe: H.me });
      S.last = bl; S.lastTeam = bl.team; r.ov = null;
      if (rand() < 0.6) {                                    // 골라인 밖으로: 코너킥
        S.deflect = { kind: "block", t: S.t };
        launch(S, team === "us" ? 106.5 : -1.5, clamp(H.y + (H.y < 34 ? 1 : -1) * range(0, 6), 1, 67), { air: true, h: 2, kind: "deflect", then: S2 => landLoose(S2) });
      } else launch(S, clamp(H.x - dirOf(team) * range(3, 8), 2, 103), clamp(H.y + (34 - H.y) * range(0.1, 0.4), 1, 67), { air: rand() < 0.5, h: 1.5, kind: "deflect", then: S2 => landLoose(S2) });
      return;
    }
  }
  const err = force ? 0 : clamp(0.035 + (55 - H.st.pass) / 650 + (air ? 0.04 : 0) + (step != null ? 0 : wxOf(S).err), 0.01, 0.12) * (step != null ? 0.5 : 1)
    * (S.plan?.build && S.plan.team === team && !air && d < 20 ? 0.5 : 1);                 // 빌드업의 짧은 패스는 실수가 적음
  let roll = rand();
  if (roll < err) {                                    // 빗나간 패스: 엉뚱한 곳으로 흘러감
    let ex = clamp(tp[0] + range(-7, 7), -2, 107), ey = clamp(tp[1] + range(-7, 7), -2, 70);
    if (Math.abs(tp[1] - 34) > 20 && rand() < OUT_K.errTouch) ey = tp[1] < 34 ? range(-3, -0.8) : range(68.8, 71);   // 측면으로 보낸 패스가 길어 터치라인 밖으로 (§90)
    launch(S, ex, ey, { air, kind: "pass", then: S2 => landLoose(S2) });
    r.ov = OV(ex, ey, SPRINT, "recv");
    return;
  }
  roll = rand();
  const brk = step != null ? (S.brk?.[team] ?? S.brk0) * (team === "them" && S.bias?.them ? 0.5 : 1) : 1;
  if (!force && roll < Math.min(0.95, lr.risk * brk) && lr.list.length) {     // 가로채기
    let w = rand() * lr.list.reduce((a, x) => a + x[1], 0), pick = lr.list[0];
    for (const x of lr.list) { if ((w -= x[1]) <= 0) { pick = x; break; } }
    const [o, , pt, s] = pick;
    const T = 0.1 + s * lr.T;
    launch(S, pt[0], pt[1], { air: air && s > 0.85, T, kind: "pass", then: S2 => {
      if (hyp(o.x - pt[0], o.y - pt[1]) < 2.8 && Math.abs(pt[1] - 34) > 22 && !o.me && rand() < OUT_K.cutTouch) {   // 측면에서 발을 뻗어 끊었지만 공이 터치라인 밖으로 (§90)
        emit(S2, "intercept", { by: o.name, team: o.team, from: H.name, r: r.name, me: o.me, x: pt[0], out: true });
        S2.last = o; S2.lastTeam = o.team;
        launch(S2, clamp(pt[0] + range(-4, 4), 2, 103), pt[1] < 34 ? -1.5 : 69.5, { h: 0.8, kind: "deflect", then: S3 => landLoose(S3) });
        return;
      }
      if (hyp(o.x - pt[0], o.y - pt[1]) < 2.8) { emit(S2, air ? "header" : "intercept", { by: o.name, team: o.team, from: H.name, r: r.name, me: o.me, x: pt[0] });
        if (air && o.pos !== "GK") { const g2 = dirOf(o.team); launch(S2, clamp(pt[0] + g2 * range(14, 26), 2, 103), clamp(pt[1] + range(-12, 12), 2, 66), { air: true, h: 5, kind: "clear", then: S3 => landLoose(S3) }); S2.last = o; S2.lastTeam = o.team; }
        else { give(S2, o); if (o.pos === "GK") emit(S2, "claim", { by: o.name, team: o.team }); } }
      else landLoose(S2);
    } });
    o.ov = OV(pt[0], pt[1], 9, "recv");
    r.ov = OV(tp[0], tp[1], RUN, "recv");
    return;
  }
  if (S.plan && S.plan.team === team) S.plan.expect = step != null ? { r, i: step } : null;
  // 바람 부는 날: 공중볼이 조금 옆으로 밀린다 (대본 연출·강제 패스는 그대로)
  const drift = S.wx === "wind" && air && !force && step == null ? range(-wxOf(S).drift, wxOf(S).drift) : 0;
  const tp2 = drift ? [tp[0], clamp(tp[1] + drift, 1.5, 66.5)] : tp;
  let chaser = null;
  if (space) {                                          // 수비 뒤 공간: 가장 가까운 수비가 반 박자 늦게 쫓아감
    chaser = S.P.filter(p => p.team !== team && p.ri && p.pos !== "GK" && !(p.stun > 0)).sort((a, b) => hyp(a.x - tp[0], a.y - tp[1]) - hyp(b.x - tp[0], b.y - tp[1]))[0] || null;
    if (chaser) chaser.ov = OV(tp[0] - dirOf(team) * 2.4, tp[1] + (chaser.y < tp[1] ? -1.3 : 1.3), 7.5, "recv");
  }
  const T = launch(S, tp2[0], tp2[1], { air, kind: "pass", h: cross ? 3.2 : air && space ? Math.min(9, 2.5 + d * 0.12) : undefined, then: S2 => arrive(S2, r, H, pk, offside, space ? chaser?.name || "" : null) });
  if (space && S.ball.fl) { const need = hyp(r.x - tp2[0], r.y - tp2[1]) / 8.4 + 0.1; if (S.ball.fl.T < need) S.ball.fl.T = need; }
  const need = hyp(r.x - tp2[0], r.y - tp2[1]) / Math.max(0.2, S.ball.fl?.T ?? T);
  r.ov = OV(tp2[0] - dirOf(team) * 0.6, tp2[1], clamp(Math.max(space ? SPRINT : RUN, need * 1.05), RUN, 9.5), "recv");
  if (cross && d >= 14) { let n = 0;   // §146 몇 미터 굴러가는 짧은 크로스에는 "문전으로 뛰어든다"를 붙이지 않음
    for (const p of S.P) if (p.team === team && p !== H && p.ri && (p.boxRun || ox(team, p.x) > 86)) n++; if (n >= 2) emit(S, "boxRun", { by: H.name, team, n, me: H.me }); }
}
function arrive(S, r, from, kind, offside, space = null) {
  const b = S.ball;
  if (offside && hyp(r.x - b.x, r.y - b.y) < 4) {
    emit(S, "offside", { r: r.name, team: r.team, me: r.me });
    return setRestart(S, "fk", other(r.team), b.x, b.y);
  }
  // 공중볼: 문전 경합 (헤더, 골키퍼, 수비가 걷어 냄)
  if (kind === "cross" || kind === "air" || kind === "long") {
    const def = other(r.team);
    const gk = gkOf(S, def);
    const inBox = ox(r.team, b.x) > 88.5 && Math.abs(b.y - 34) < 20;
    if (gk && inBox && hyp(gk.x - b.x, gk.y - b.y) < 3.2 && ox(r.team, b.x) > 94 && rand() < (S.gkStyle[def] === "aerial" ? 0.68 : 0.55)) { emit(S, "claim", { by: gk.name, team: def }); return give(S, gk); }   // 골키퍼가 손 닿는 거리일 때만 (멀리서 공이 미끄러져 붙지 않게)
    const ds = S.P.filter(p => p.team === def && p.pos !== "GK" && hyp(p.x - b.x, p.y - b.y) < 3.2);
    const rd = hyp(r.x - b.x, r.y - b.y);
    if (space != null && rd < 3.4) { give(S, r); emit(S, "recv", { p: r.name, team: r.team, from: from.name, fx: from.x, fy: from.y, kind, me: r.me, x: b.x, y: b.y, air: true, behind: true, chaser: space || null }); planRecv(S, r); return; }
    if (rd > 3.4 && !ds.length) { if (S.dbg) S.dbg["missA_" + kind] = (S.dbg["missA_" + kind] || 0) + 1; return landLoose(S); }
    let pAtt = rd > 3.4 ? 0 : ds.length ? clamp(0.5 + (r.st.jump - Math.max(...ds.map(d => d.st.jump))) / 70 - (ds.length - 1) * 0.12 + (kind === "cross" && S.lastRestart === "corner" ? 0.04 : 0), 0.12, 0.85) : 0.92;   // 코너킥 크로스: 문전에서 한 발 먼저 뛰어드는 쪽이 조금 유리 (§93)
    if (S.dbg) S.dbg["duelA_" + kind] = (S.dbg["duelA_" + kind] || 0) + 1;
    if (rand() < pAtt) {
      if (inBox && ox(r.team, b.x) > 90 && kind !== "long" && !(r.me && S.bias?.me)) {   // 내 장면을 기다릴 때는 내가 받고 멈춤
        const P = S.plan, nod = P && !P.recycle && P.team === r.team && P.expect?.r === r && P.steps[P.expect.i]?.nod && !S.scur && !S.script.length;
        planRecv(S, r, true);
        if (nod) {                                         // 반대편 포스트에서 머리로 다시 문전으로 (§130). 받을 동료가 가까이 없으면 그냥 헤더 슈팅
          const n2 = planNext(S);
          if (n2 && n2.r !== r && !(n2.r.me && S.bias?.me) && hyp(n2.r.x - b.x, n2.r.y - b.y) < 16) return passTo(S, r, n2.r, [n2.r.x + dirOf(r.team) * 0.5, n2.r.y], { air: true, force: true, kind: "head", step: n2.j });
        }
        return shoot(S, r, { kind: "head", assist: from });
      }
      give(S, r); emit(S, "recv", { p: r.name, team: r.team, from: from.name, fx: from.x, fy: from.y, kind, me: r.me, x: b.x, y: b.y, air: true, behind: space != null, chaser: space || null }); planRecv(S, r);
      return;
    }
    const d = ds.sort((a, b2) => hyp(a.x - b.x, a.y - b.y) - hyp(b2.x - b.x, b2.y - b.y))[0];
    if (!d) return landLoose(S);
    emit(S, "header", { by: d.name, team: d.team, me: d.me, from: from.name, r: r.name, x: b.x });
    S.last = d; S.lastTeam = d.team;
    const g = dirOf(d.team);
    const mate = ox(d.team, b.x) > 30 && rand() < 0.5 ? S.P.filter(p => p.team === d.team && p !== d && p.ri && hyp(p.x - b.x, p.y - b.y) < 16).sort((p, q) => hyp(p.x - b.x, p.y - b.y) - hyp(q.x - b.x, q.y - b.y))[0] : null;
    if (mate) { S.poss = d.team; S.chain = []; return passTo(S, d, mate, [mate.x, mate.y], { air: true, force: true, kind: "head" }); }
    if (kind === "cross" && ox(d.team, b.x) < 16 && rand() < OUT_K.headBehind) {    // 자기 골문 앞 크로스를 머리로 골라인 밖으로 (코너킥, §90)
      const gy = b.y + range(-9, 9), ty = Math.abs(gy - 34) < 7 ? 34 + (gy < 34 ? -1 : 1) * range(7, 13) : gy;
      S.deflect = { kind: "clear", t: S.t };
      launch(S, d.team === "us" ? -1.5 : 106.5, clamp(ty, 4, 64), { air: true, h: 3.5, kind: "clear", then: S2 => landLoose(S2) });
      return;
    }
    launch(S, clamp(b.x + g * range(12, 24), 2, 103), clamp(b.y + range(-14, 14), 1, 67), { air: true, h: 5, kind: "clear", then: S2 => landLoose(S2) });
    return;
  }
  if (hyp(r.x - b.x, r.y - b.y) < 2.6) { give(S, r); emit(S, "recv", { p: r.name, team: r.team, from: from.name, fx: from.x, fy: from.y, kind, me: r.me, x: b.x, y: b.y, overlap: !!r.overlap, ax: ox(r.team, b.x), behind: space != null, chaser: space || null }); planRecv(S, r); }
  else { if (S.dbg) S.dbg["miss_" + kind] = (S.dbg["miss_" + kind] || 0) + 1; landLoose(S); }
}
// 장면 연출용: from이 찬 땅볼이 (x, y)에 멈춤 (받는 선수 없음, 마지막 터치는 from)
export function kickLoose(S, from, x, y, T) {
  S.last = from; S.lastTeam = from.team; S.holder = null; from.ov = null;
  emit(S, "pass", { from: from.name, to: "", team: from.team, kind: "through", me: from.me, toMe: false, silent: true });
  launch(S, clamp(x, 1, 104), clamp(y, 1, 67), { T, kind: "pass", then: S2 => landLoose(S2) });
}
// 붙어 있던 수비(by)가 발을 뻗어 공을 라인 밖으로 차 냄: 공이 실제로 라인을 넘은 뒤 스로인·코너킥 (세트피스 장면을 기다릴 때)
export function pokeOut(S, by, x, y) {
  S.last = by; S.lastTeam = by.team; S.lastClear = null;
  for (const q of S.P) if (q.ov && (q.ov.recv || q.ov.carry)) q.ov = null;
  launch(S, x, y, { kind: "pass", then: S2 => landLoose(S2) });
}
// 공이 땅에 떨어짐: 밖이면 경기 재개, 아니면 흘러 있는 공
export function landLoose(S) {
  const b = S.ball;
  for (const q of S.P) if (q.ov && (q.ov.recv || q.ov.carry)) q.ov = null;
  if (outCheck(S)) return;
  S.holder = null; b.roll = null;
}
export function outCheck(S) {
  const b = S.ball;
  if (b.x > 0 && b.x < 105 && b.y > 0 && b.y < 68) return false;
  const lastTeam = S.lastTeam || "us";
  if (b.y <= 0 || b.y >= 68) {
    emit(S, "out", { kind: "throw", team: other(lastTeam), by: S.last?.name, byTeam: lastTeam });
    setRestart(S, "throw", other(lastTeam), clamp(b.x, 1, 104), b.y <= 0 ? 0.3 : 67.7);
    return true;
  }
  const atkGoalOf = b.x >= 105 ? "us" : "them";            // 이 골라인을 공격하는 팀
  if (lastTeam === atkGoalOf) { emit(S, "out", { kind: "goalkick", team: other(atkGoalOf), by: S.last?.name, byTeam: lastTeam }); setRestart(S, "goalkick", other(atkGoalOf)); }
  else { emit(S, "out", { kind: "corner", team: atkGoalOf, by: S.last?.name, byTeam: lastTeam, cause: S.deflect && S.t - S.deflect.t < 4 ? S.deflect.kind : S.last?.pos === "GK" ? "save" : "clear" }); S.deflect = null; setRestart(S, "corner", atkGoalOf, b.x >= 105 ? 104.3 : 0.7, b.y < 34 ? 0.7 : 67.3); }
  return true;
}

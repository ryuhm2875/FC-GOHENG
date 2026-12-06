// 결과를 경기장에서 보여 줄 대본(scriptSteps)
// 경기 해설·장면 선택(match.js)에서 역할별로 나눈 모듈
import { rand, range, clamp } from "../../rng.js";
import { SCENES } from "../../../data/scenes.js";
import { meOf, gkOf } from "../sim.js";
import { CAL } from "./base.js";
import { SP, ONE_TWO } from "./narrate.js";
import { nearestP } from "./situation.js";
import { shotMove, passTarget, CLEAR_FIRST, isShotChoice, actOf } from "./resolve.js";

// 선택 결과 → 경기장 대본
export function scriptFor(state, m, pd, c, out, R, tail, outLines = [], outTpl = "") {
  const steps = scriptSteps(state, m, pd, c, out, R, tail, outTpl);
  // 결과 문장은 핵심 동작(main) 바로 뒤에. 없으면 맨 앞
  const i = steps.findIndex(x => x.main);
  steps.splice(i >= 0 ? i + 1 : 0, 0, { do: "emit", lines: outLines });
  return steps;
}
function scriptSteps(state, m, pd, c, out, R, tail, outTpl) {
  const S = m.sim, M = meOf(S);
  const ctx = pd.ctx || { cat: "recv", poss: pd.sit.poss || "us" };
  const v = pd.vars;
  const steps = [];
  const scSit = SCENES[pd.sit.id] || {};
  const emit = { do: "emit", lines: tail };
  m._lastAct = null;
  if (!M) return [emit, { do: "release" }];
  const mate = (v.mate && SP(m, v.mate, "us")) || nearestP(S, "us", S.ball, p => !p.me && p.ri);
  const opp = (v.opp && SP(m, v.opp, "them")) || nearestP(S, "them", M, p => p.ri);
  let holder = S.holder;
  // 세트피스: 경기 재개 자리부터
  const setKind = { "set:corner": "corner", "set:cornerKick": "corner", "set:fkShot": "fk", "set:fkKick": "fk", "set:pk": "pk", "set:throw": "throw", "defset:corner": "corner", "defset:throw": "throw" }[ctx.cat];
  if (setKind) {
    const team = ctx.poss, set = ctx.set;
    let taker = set?.taker || (team === "us" ? mate : opp);
    if (["set:cornerKick", "set:fkShot", "set:fkKick", "set:pk", "set:throw"].includes(ctx.cat)) taker = M;
    if (out === "matePk" || out === "setPiece") taker = mate;                       // 동료에게 맡김
    const spot = set?.spot || (set && set.x != null ? [set.x, set.y] : [S.ball.x, S.ball.y]);   // 아직 공을 내려놓기 전이면 재개 자리로
    steps.push({ do: "restart", kind: setKind, team, x: spot[0], y: spot[1], taker, delay: 0.7, main: !["set:corner", "defset:corner", "defset:throw"].includes(ctx.cat) });
    holder = taker;
    if (ctx.cat === "set:corner" && /짧게 받|박스 바깥에서 빼 주는/.test(c.label)) {   // 짧은 코너킥을 받으러 나감 / 박스 바깥에서 땅볼을 기다림
      const cy = spot[1] < 34 ? -1 : 1, edge = /박스 바깥/.test(c.label);
      const tp = edge ? [85, 34 - cy * 4] : [clamp(spot[0] - 4, 96, 102), clamp(spot[1] - cy * 7, 4, 64)];
      { const r = steps.findLast(x => x.do === "restart"); (r.runs ||= []).push([M, tp[0], tp[1]]); }   // 공을 내려놓는 동안 미리 뜀
      steps.push({ do: "waitNear", p: M, x: tp[0], y: tp[1], r: 2.5, max: 3.5, hold: taker });
      steps.push({ do: "pass", from: taker, to: M, tp, kind: "ground", main: true }); holder = M;
    } else if (ctx.cat === "set:corner") {
      const cy = spot[1] < 34 ? -1 : 1, near = /니어/.test(c.label), far = /먼 쪽/.test(c.label);
      const tp = near ? [101, 34 + cy * 3.5] : far ? [97.5, 34 - cy * 5] : M.x < 88 ? [94, 34 - cy * 2] : [M.x, M.y];
      if (near || far || M.x < 88) steps.push({ do: "runTo", p: M, x: tp[0], y: tp[1] });   // 니어로 끊어 들어가거나 먼 쪽에서 기다림 (박스 밖에 있었으면 박스 안으로)
      steps.push({ do: "pass", from: taker, to: M, air: true, cross: true, tp, kind: "cross", main: true }); holder = M;
    }
    // 세트피스 갈래 선택지 (코너킥 뒤로 깔아 줌, 프리킥 벽 옆, 상대 짧은 코너킥): 처음부터 끝까지 여기서 짬
    const cy0 = spot[1] < 34 ? -1 : 1;
    const early = st => { const r = steps.findLast(x => x.do === "restart"); (r.runs ||= []).push([st.p, st.x, st.y]); };   // 공을 내려놓는 동안 미리 뛰기 시작 (재개 대본의 runs)
    const shot0 = (p, res, kind) => steps.push({ do: "shot", by: p, result: res || "wide", kind, saveKind: (res || "wide") === "save" ? R?.save || null : null, miss: CAL.shotVar && res === R?.res ? R?.miss || null : null });   // shotBy는 아래에서 만들어지므로
    if (ctx.cat === "defset:corner" && /짧게 주는/.test(c.label)) {   // 상대 짧은 코너킥: 가까운 상대가 받으러 오고, 나는 따라 나감
      const tp = [clamp(spot[0] + 4, 3, 9), clamp(spot[1] - cy0 * 7, 4, 64)];
      const okR = p => p.ri && p !== taker && p.pos !== "GK" && (out === "win" || p !== opp);   // 실점 쪽이면 {opp}는 박스 안에서 마무리하므로 받는 선수가 아님
      const rcv = nearestP(S, "them", { x: tp[0], y: tp[1] }, p => okR(p) && p.pos !== "DF") || nearestP(S, "them", { x: tp[0], y: tp[1] }, okR);
      early({ do: "runTo", p: rcv, x: tp[0], y: tp[1] });
      steps.push({ do: "runTo", p: M, x: tp[0] + 1.5, y: tp[1] - cy0 * 1.5 });   // 나는 차기 전까지 9.15m 밖 (차는 순간 달려 나감)
      steps.push({ do: "waitNear", p: rcv, x: tp[0], y: tp[1], r: 1.5, max: 2.5, hold: taker });
      steps.push({ do: "pass", from: taker, to: rcv, tp, kind: "ground" }); holder = rcv;
      if (out === "win") { steps.push({ do: "steal", by: M, main: true }); holder = M; }
      else {                                                                      // 한 번 접고 박스로 올림
        const box = opp && opp !== rcv && opp !== taker ? opp : nearestP(S, "them", { x: 7, y: 34 }, p => p.ri && p !== rcv && p !== taker && p.pos !== "GK");   // 기록된 상대({opp})가 마무리
        const bt = [6.5, 34 + cy0 * 2];                                           // 박스 안 니어 쪽 (차기 전에 미리 들어감)
        early({ do: "runTo", p: box, x: bt[0], y: bt[1] });
        steps.push({ do: "pass", from: rcv, to: box, air: true, cross: true, tp: bt, kind: "cross", main: true }); holder = box;
        if (R) shot0(box, R.res, "head");
      }
      steps.push(emit); steps.push({ do: "release" }); return steps;
    }
    if (ctx.cat === "set:cornerKick" && /뒤로 깔아/.test(c.label)) {           // 코너킥: 뒤로 낮게 깔아 박스 안 뒤쪽 동료에게
      const tp = [90, 34 - cy0 * 3];
      const tgt = mate && !mate.me && mate.ri && mate.pos !== "GK" ? mate : nearestP(S, "us", { x: tp[0], y: tp[1] }, p => !p.me && p.ri && p.pos !== "GK");   // 문장의 {mate}가 받음
      early({ do: "runTo", p: tgt, x: tp[0], y: tp[1] });
      steps.push({ do: "waitNear", p: tgt, x: tp[0], y: tp[1], r: 2, max: 3, hold: M });
      steps.push({ do: "pass", from: M, to: tgt, tp, kind: "ground", main: out !== "turnover" }); holder = tgt;
      if (out === "turnover") { const o = R?.res === "goal" && opp ? opp : nearestP(S, "them", { x: tp[0], y: tp[1] }, p => p.ri && p.pos !== "GK");   // 실점으로 이어지면 기록된 상대({opp})가 steps.push({ do: "steal", by: o, main: true }); holder = o;
        if (R?.res === "goal") { steps.push({ do: "carry", by: o, toGoal: 15, v: 8.2 }); shot0(o, "goal", "shot"); } }
      else shot0(tgt, R?.res, "shot");
      steps.push(emit); steps.push({ do: "release" }); return steps;
    }
    if (ctx.cat === "set:fkShot" && /벽 옆/.test(c.label)) {                   // 프리킥: 벽 옆(가운데 쪽 4.5m)의 동료에게 살짝 밀어 줌
      const sd = spot[1] < 34 ? 1 : -1, tp = [spot[0] + 0.8, clamp(spot[1] + sd * 4.5, 4, 64)];
      const tgt = mate && !mate.me && mate.ri && mate.pos !== "GK" ? mate : nearestP(S, "us", { x: tp[0], y: tp[1] }, p => !p.me && p.ri && p.pos !== "GK");   // 문장의 {mate}가 받음
      early({ do: "runTo", p: tgt, x: tp[0], y: tp[1] });
      steps.push({ do: "waitNear", p: tgt, x: tp[0], y: tp[1], r: 1.5, max: 3, hold: M });
      steps.push({ do: "pass", from: M, to: tgt, tp, kind: "ground", main: out !== "turnover" }); holder = tgt;
      if (out === "turnover") { const o = R?.res === "goal" && opp ? opp : nearestP(S, "them", { x: tp[0], y: tp[1] }, p => p.ri && p.pos !== "GK");   // 실점으로 이어지면 기록된 상대({opp})가 steps.push({ do: "steal", by: o, main: R?.res === "goal" }); holder = o;
        if (R?.res === "goal") { steps.push({ do: "carry", by: o, toGoal: 15, v: 8.2 }); shot0(o, "goal", "shot"); }   // 걷어 낸 공이 역습 골로
        else { steps.push({ do: "clear", by: o, main: true }); holder = null; } }
      else shot0(tgt, R?.res, "shot");
      steps.push(emit); steps.push({ do: "release" }); return steps;
    }
    if (false) {
    } else if (ctx.cat.startsWith("defset")) {
      const tgt = ["win", "keep"].includes(out) ? M : opp !== taker ? opp : nearestP(S, "them", { x: 10, y: 34 }, p => p.ri && p !== taker);
      steps.push({ do: "pass", from: taker, to: tgt, air: true, cross: true, tp: [tgt.x, tgt.y], kind: "cross", main: true }); holder = tgt;
    }
  }
  const ensure = (p, main = false) => {
    if (!p || holder === p) return;
    if (!holder || holder.team !== p.team) steps.push({ do: "steal", by: p, main });
    else steps.push({ do: "pass", from: holder, to: p, lead: 0.5, main });
    holder = p;
  };
  const nearOpp = (pt, f = () => true) => nearestP(S, "them", pt, p => p.ri && f(p));
  const nearMate = (pt, f = () => true) => nearestP(S, "us", pt, p => !p.me && p.ri && p.pos !== "GK" && f(p));
  const shotBy = (p, res, kind) => { steps.push({ do: "shot", by: p, result: res || "wide", kind, saveKind: (res || "wide") === "save" ? R?.save || null : null, miss: CAL.shotVar && res === R?.res ? R?.miss || null : null }); holder = null; };
  // 슈팅 자리까지 몰고 감 (예전 엔진처럼 골문 앞 25m 안에서 때리게). 대본 단계 전에 공 가진 선수가 바뀌므로 그 선수 자리로 셈
  const approach = (p, far = 20, main = false, o = {}) => steps.push({ do: "carry", by: p, toGoal: far, v: 8.2, main, ...o });
  const P_ = pd.play || { kind: "lay", carry: false };
  const recvP = pd.recv && !pd.recv.me ? pd.recv : null;
  // 공을 내주는 방식 (패스 종류마다 받는 선수의 움직임까지)
  const deliver = (from, to, kind, main) => {
    const tx = from.x, wide = Math.abs(from.y - 34) > 14;
    if (kind === "cross" || kind === "cut") {
      const bx = kind === "cut" ? 90 : 94, by = 34 + (from.y < 34 ? 1 : -1) * (kind === "cut" ? 2 : -2);
      steps.push({ do: "runTo", p: to, x: bx, y: by });                                     // 받을 동료는 먼저 박스로 뛰기 시작
      if (kind === "cut" && tx < 92) steps.push({ do: "carry", by: from, dist: clamp(97 - tx, 3, 14), dy: (from.y < 34 ? 1 : -1) * clamp(Math.abs(from.y - 34) - 13, 0, 10), v: 7.8 });   // 골라인 앞까지 파고든 뒤
      else if (kind === "cross" && wide && tx < 84) steps.push({ do: "carry", by: from, dist: clamp(88 - tx, 4, 14), dy: 0, v: 7.8 });   // 측면을 타고 올라간 뒤
      const dec = nearestP(S, "us", { x: 95, y: 34 }, p => !p.me && p.ri && p.pos !== "GK" && p !== to && p !== from);   // 다른 동료도 니어포스트로 뛰어듦
      if (dec && kind === "cross") steps.push({ do: "runTo", p: dec, x: 96.5, y: 34 + (from.y < 34 ? -4 : 4) });
      steps.push({ do: "waitNear", p: to, x: bx, y: by, r: 9, max: 2.5, hold: from });        // 동료가 박스 근처에 오면 올림 (그동안 나는 공을 지킴)
      steps.push({ do: "space", from, to, cross: kind === "cross", cut: kind === "cut", main });
    } else if (kind === "over" || kind === "through") steps.push({ do: "space", from, to, air: kind === "over", main });
    else if (kind === "switch") steps.push({ do: "space", from, to, air: true, wide: true, main });
    else if (kind === "wide") steps.push({ do: "pass", from, to, lead: 1.6, air: Math.hypot(to.x - from.x, to.y - from.y) > 30, main });
    else if (kind === "lay" && Math.hypot(to.x - from.x, to.y - from.y) > 24 && to.x > from.x) steps.push({ do: "space", from, to, air: Math.hypot(to.x - from.x, to.y - from.y) > 36, main });   // 멀리 있는 동료에게는 앞 공간으로
    else steps.push({ do: "pass", from, to, lead: kind === "head" ? 1 : 1.6, air: kind === "head", main });
    holder = to;
  };
  // 받은 동료의 마무리 (패스 종류마다 다르게)
  const mateFinish = (p, kind) => {
    const res = R?.res;
    if (kind === "cross") return shotBy(p, res, "head");
    if (kind === "cut") return shotBy(p, res, "shot");
    if (kind === "over" || kind === "through") {
      approach(p, 11, false, { gkOut: true });
      if (res === "goal" && rand() < 0.4) steps.push({ do: "carry", by: p, dist: 4, dy: p.y < 34 ? 5 : -5, beat: true, roundGK: true, v: 7.4 });   // 골키퍼까지 제치고
      return shotBy(p, res, "shot");
    }
    if (kind === "lay" && p.x > 84) return shotBy(p, res, "shot");                       // 박스 근처면 바로
    approach(p, kind === "switch" ? 16 : 14);
    shotBy(p, res, "shot");
  };
  // 원투: 동료에게 주고 앞으로 뛰어 다시 받음 (결과 문장은 돌려받는 순간)
  const oneTwo = p => { if (!p || p === M || p.me) return false; steps.push({ do: "pass", from: M, to: p, lead: 0 }); steps.push({ do: "pass", from: p, to: M, lead: 4, main: true }); holder = M; return true; };
  const twoTxt = ONE_TWO.test(outTpl);
  // 골키퍼 앞 장면: 동료가 박스 밖에서 때림 (시야 가리기 / 내가 발을 갖다 대 굴절 / 골키퍼가 쳐 낸 공을 내가)
  if (scSit.screen && !setKind) {
    const sh = S.holder && S.holder.team === "us" && !S.holder.me ? S.holder : mate && !mate.me ? mate : null;
    if (sh) {
      if (/방향/.test(c.label)) {
        steps.push({ do: "pass", from: sh, to: M, lead: 0, main: out !== "miss" }); holder = M;
        shotBy(M, R?.res || (out === "miss" ? "wide" : "save"), "shot");
        if (out === "miss") steps[steps.length - 1].main = true;
      } else if (/쳐 낼/.test(c.label) && out === "shot") {
        const px = clamp(M.x - 2.5, 88, 101), py = clamp(M.y + (M.y < 34 ? -1.5 : 1.5), 24, 44);
        steps.push({ do: "shot", by: sh, result: "save", kind: "long", saveKind: "parry", parryTo: [px, py], main: true });
        steps.push({ do: "steal", by: M }); holder = M;
        shotBy(M, R?.res || "save", "shot");
      } else {
        steps.push({ do: "wait", t: 0.3, main: true });
        shotBy(sh, R?.res || "save", "long");
      }
      steps.push(emit);
      steps.push({ do: "release" });
      return steps;
    }
  }
  // 흘려 보내기 장면: 측면 동료가 깔아 준 땅볼이 먼저 나에게 (흘려 보내는 선택과, 수비가 먼저 걷어 내는 결과는 빼고)
  if (scSit.lowIn && !setKind && out !== "decoy" && !(out === "miss" && CLEAR_FIRST.test(outTpl))) {
    const H0 = S.holder;
    if (H0 && H0.team === "us" && !H0.me && H0.pos !== "GK") { steps.push({ do: "pass", from: H0, to: M, lead: 0.4, main: ["shot", "tapIn"].includes(out) }); holder = M; }
  }
  const shootKind = { shot: "shot", chip: "chip", tapIn: "shot", longShot: "long", acro: "head", head: "head" };   // chip: 골키퍼 키를 넘기는 공은 높이 떠서 천천히 (sim shoot의 chip)
  const shotOut = ["shot", "chip", "tapIn", "longShot", "acro", "head"].includes(out) || (out === "miss" && isShotChoice(c));
  if (out === "miss" && CLEAR_FIRST.test(outTpl)) {
    // "수비가 먼저 걷어 낸다"처럼 슈팅 전에 막힌 결과: 슈팅 없이, 나에게 오던 공(코너킥·컷백·크로스)이나 내 공을 상대가 먼저 걷어 냄
    const H0 = S.holder, gkC = /\{ogk|골키퍼/.test(outTpl) ? gkOf(S, "them") : null;
    const last = steps[steps.length - 1], lastPass = last && last.do === "pass" && last.to === M ? steps.pop() : null;
    const from = lastPass ? lastPass.from : H0 && H0.team === "us" && !H0.me && H0.pos !== "GK" ? H0 : null;
    if (from) {
      const by = gkC || nearOpp({ x: (from.x + M.x) / 2, y: (from.y + M.y) / 2 });
      const air = !!lastPass?.air || /머리/.test(outTpl) || (SCENES[pd.sit.id]?.arrive && /머리/.test(c.label));
      if (by) { steps.push({ do: "passCut", from, to: M, by, air, headClear: air && /머리/.test(outTpl), main: true }); holder = by; }
    } else {
      ensure(M);
      const by = gkC || nearOpp(M);
      if (by) { steps.push({ do: "clear", by, main: true }); holder = null; }
    }
    steps.push(emit);
  } else if (shotOut || out === "pk") {
    const mv = setKind ? null : shotMove(c.label, outTpl), H0 = S.holder;
    let ot = false, ran = false;
    const arrive = SCENES[pd.sit.id]?.arrive;
    if (H0 && H0.team === "us" && !H0.me && H0.pos !== "GK" && ((arrive && (mv === "run" || out === "head")) || (out !== "head" && /컷백이|뒤로 깔린/.test(outTpl)))) {
      if (out !== "head" && H0.x < 94) {                                                   // 컷백: 동료가 골라인 가까이까지 파고든 뒤 뒤로 깔아 줌
        steps.push({ do: "runTo", p: M, x: 88, y: 34 + (H0.y < 34 ? 2 : -2) });
        steps.push({ do: "carry", by: H0, dist: clamp(97 - H0.x, 3, 27), dy: (H0.y < 34 ? 1 : -1) * clamp(Math.abs(H0.y - 34) - 13, 0, 10), v: 7.8 });
      }
      steps.push({ do: "space", from: H0, to: M, cut: out !== "head", cross: out === "head", main: out !== "miss" });   // 측면의 동료가 박스로 뛰어드는 나에게 (컷백·크로스)
      holder = M; ran = true;
    } else if (mv === "run" && !twoTxt && H0 && H0.team === "us" && !H0.me && H0.pos !== "GK") {
      steps.push({ do: "space", from: H0, to: M, air: H0.x < M.x - 22, main: out !== "miss" });   // 동료가 공을 가졌고 내가 뒷공간으로 뛰어듦
      holder = M; ran = true;
    } else ensure(M);
    if (!ran) ot = twoTxt && !setKind && oneTwo(mate && !mate.me ? mate : nearMate(M));
    // 결과 문장: 성공(슈팅 기회)은 슈팅 자리에 왔을 때(원투·침투면 받을 때, 드리블이면 제칠 때), 실패(빗나감)는 슈팅이 끝났을 때
    let mainDone = ran && out !== "miss" || ot;
    if (!setKind && mv === "drib") { const o = nearestP(S, "them", { x: M.x + 6, y: M.y }, p => p.ri && p.pos !== "GK"); steps.push({ do: "carry", by: M, dist: 8, dy: /안으로|안쪽으로/.test(c.label + outTpl) ? (M.y < 34 ? 4 : -4) : o ? (o.y > M.y ? -3.5 : 3.5) : 0, beat: true, v: 7.8, main: out !== "miss" && !mainDone }); mainDone = mainDone || out !== "miss"; }
    if (!setKind && !(arrive && ran)) approach(M, out === "longShot" || c.win === "longShot" ? 25 : out === "head" || out === "tapIn" ? 9 : mv === "first" ? 22 : ran ? 11 : 17, out !== "miss" && !mainDone, { gkOut: ran || ["chip", "tapIn"].includes(out) });
    const kind = setKind === "pk" ? "pk" : ctx.cat === "set:fkShot" ? "fk" : R?.kind === "head" || out === "head" || out === "acro" || (c.stats["phys.jump"] || 0) >= 0.5 ? "head" : c.win === "chip" && shotOut ? "chip" : shootKind[out] || (R?.kind ?? "shot");
    shotBy(M, R?.res || (out === "miss" ? "wide" : "save"), kind);
    if (out === "miss" || setKind) steps[steps.length - 1].main = !steps.some(x => x.main);
    steps.push(emit);
  } else if (["assist", "keyPass", "killPass"].includes(out)) {
    if ((scSit.overlap || scSit.underlap && /바깥/.test(c.label)) && holder && holder.team === "us" && !holder.me) {   // 오버래핑: 측면 동료가 터치라인 따라 내 앞 공간으로
      if (scSit.underlap) {                                                               // 미드필더는 안쪽에서 동료 바깥으로 돌아 뜀
        const ty = holder.y < 34 ? 3.5 : 64.5;
        steps.push({ do: "runTo", p: M, x: clamp(holder.x + 1, 2, 96), y: ty, v: 8.6 });
        steps.push({ do: "waitNear", p: M, x: clamp(holder.x + 1, 2, 96), y: ty, r: 4, max: 2.6, hold: holder });
      }
      steps.push({ do: "space", from: holder, to: M, along: true }); holder = M;
    }
    ensure(M, ctx.poss === "them");
    const wingP = /\{wing/.test(outTpl) && v.wing ? SP(m, v.wing, "us") : null;              // "{wing|과/와} 원터치로 주고받아" — 주고받는 동료는 {wing}
    if (twoTxt) oneTwo(wingP && !wingP.me ? wingP : mate && !mate.me ? mate : nearMate(M));
    const tgt = mate && mate !== M && !mate.me ? mate : recvP || nearestP(S, "us", { x: 92, y: 34 }, p => !p.me && p.ri);
    let mainDone = twoTxt || ctx.poss === "them";
    if (P_.carry && !setKind) {                                                              // 내가 먼저 몰고 나감 (제친 수비는 휘청)
      const o = nearestP(S, "them", { x: M.x + 6, y: M.y }, p => p.ri && p.pos !== "GK");
      const far = /하프라인/.test(outTpl) ? clamp(55 - M.x, 10, 34) : /박스 앞까지/.test(outTpl) ? clamp(84 - M.x, 10, 34) : M.x < 40 ? 14 : 10;   // 문장이 말한 곳까지
      steps.push({ do: "carry", by: M, dist: far, dy: o ? (o.y > M.y ? -3 : 3) : 0, beat: true, v: 7.8, main: !mainDone }); mainDone = true;
    }
    if (tgt && setKind === "corner") {
      steps.push({ do: "pass", from: M, to: tgt, lead: 2.5, air: true, cross: true, main: !mainDone });
      holder = tgt; shotBy(tgt, R?.res, "head");
    } else if (tgt && pd.relay && pd.relay !== tgt) {
      deliver(M, pd.relay, P_.kind === "head" ? "head" : "lay", !mainDone);                 // 나 → 동료 → 공격수 (동료가 수비 뒤로 찔러 줌)
      steps.push({ do: "space", from: pd.relay, to: tgt, air: pd.relay.x < 45 });
      holder = tgt;
      mateFinish(tgt, "through");
    } else if (tgt) {
      deliver(M, tgt, setKind ? "lay" : P_.kind, !mainDone);
      mateFinish(tgt, setKind ? "lay" : P_.kind);
    }
    steps.push(emit);
  } else if (out === "decoy" && scSit.dummy) {
    const H0 = S.holder, w = (v.wing && SP(m, v.wing, "us")) || mate;
    if (H0 && H0.team === "us" && !H0.me && w) { steps.push({ do: "pass", from: H0, to: w, lead: 0.3, main: true }); holder = w; }
    else ensure(w, true);
    shotBy(w, R?.res, "shot");
    steps.push(emit);
  } else if (out === "decoy") {
    ensure(mate, true);
    if (SCENES[pd.sit.id]?.overlap) {                                            // 오버래핑 미끼: 내가 바깥으로 달려 나가고 수비 한 명이 따라옴
      const tx = clamp(M.x + 12, 2, 98), ty = M.y < 34 ? 3 : 65, fol = nearestP(S, "them", M, p => p.ri && p.pos !== "GK");
      steps.push({ do: "runTo", p: M, x: tx, y: ty });
      if (fol) steps.push({ do: "runTo", p: fol, x: tx - 1.5, y: ty + (ty < 34 ? 2 : -2), v: 8 });
      steps.push({ do: "wait", t: 0.6 });
    }
    approach(mate, 14);
    shotBy(mate, R?.res, "shot");
    steps.push(emit);
  } else if (out === "setPiece" && R?.far && !setKind) {
    steps.push({ do: "restart", kind: "fk", team: "us", x: S.ball.x, y: S.ball.y, taker: nearestP(S, "us", S.ball, p => p.ri && p.pos !== "GK"), delay: 1.0 });   // 가까운 선수가 짧은 프리킥으로 이어 감 (반칙 문장은 휘슬과 함께)
    steps.push(emit);
  } else if (out === "setPiece" && R?.cross && !setKind) {
    // 먼 프리킥: 박스에 동료들이 모인 뒤 길게 올리고, 동료가 머리로 마무리
    const taker = nearestP(S, "us", S.ball, p => p !== mate && p.ri && p.pos !== "GK");
    const box = [96, 34 + range(-4, 4)];
    steps.push({ do: "restart", kind: "fk", team: "us", x: S.ball.x, y: S.ball.y, taker, delay: clamp(Math.hypot(mate.x - box[0], mate.y - box[1]) / 8.5, 1.6, 4.5), pack: true, runner: mate, runTo: box });
    steps.push({ do: "waitNear", p: mate, x: box[0], y: box[1], r: 3, max: 3 });
    steps.push({ do: "pass", from: taker, to: mate, air: true, cross: true, tp: box, kind: "cross" });   // 반칙 문장은 휘슬과 함께 (맨 앞)
    holder = mate;
    shotBy(mate, R.res, "head");
    steps.push(emit);
  } else if (out === "matePk" || out === "setPiece") {
    if (!setKind) { steps.push({ do: "restart", kind: out === "matePk" ? "pk" : "fk", team: "us", x: S.ball.x, y: S.ball.y, taker: mate, delay: 0.9 }); holder = mate; }   // 반칙·양보 문장은 바로
    shotBy(holder || mate, R?.res, out === "matePk" ? "pk" : "fk");
    steps.push(emit);
  } else if (!setKind && ["win", "keep", "turnover", "danger", "offside", "card"].includes(out) && actOf(outTpl, out, ctx.poss)) {
    let act = actOf(outTpl, out, ctx.poss);
    // 선택지가 받는 사람·방법을 말하면 그대로 보이게 (결과 문장이 두루뭉술해도 공은 고른 곳으로)
    const L_ = ctx.poss === "us" ? c.label || "" : "";
    const iGK = /골키퍼(에게|까지)[^.]*(백패스|돌려|돌린다)/.test(L_) && !/돌리라고/.test(L_);
    const iCB = /센터백에게/.test(L_);
    const iSwitch = /반대(편|쪽)/.test(L_) && /전환|벌린|롱패스/.test(L_);
    const iDrib = /몰고/.test(L_) && !/측면으로 벌린/.test(L_);
    const lost = out === "turnover" || out === "danger";
    if (out === "keep" && iGK && ["passBack", "passNear", "hold", "passWide"].includes(act)) act = "passGK";
    if (out === "keep" && iCB && ["passBack", "passNear", "hold", "passWide", "passSwitch"].includes(act)) act = "passCB";
    if (lost && iGK && /쫓아/.test(outTpl)) act = "passGK";                               // 느린 백패스: 공은 골키퍼까지 가고 상대가 쫓아옴
    else if (lost && (iGK || iCB) && ["steal", "gkLoss"].includes(act)) act = "cut";
    if (lost && iSwitch && act === "steal") act = "cut";
    if (lost && iDrib && act === "cut" && !/패스|킥|크로스|컷백/.test(outTpl)) act = "steal";
    const otherCB = () => nearestP(S, "us", M, p => !p.me && p.ri && (p.role === "LCB" || p.role === "RCB")) || nearMate({ x: M.x - 6, y: M.y });
    m._lastAct = act;
    const H = S.holder;                                                          // 지금 공 가진 선수 (장면 연출 뒤)
    const oppH = H && H.team === "them" ? H : opp;
    const restart = (kind, team, x, y, extra = {}) => steps.push({ do: "restart", kind, team, x, y, delay: 1.0, ...extra });   // 휘슬 문장은 바로 (main 아님)
    const sideY = y => (y < 34 ? 0.3 : 67.7);
    if (scSit.byline && oppH && ["win", "danger"].includes(out)) {                 // 컷백 막기: 고른 자리로 먼저 움직임 (페널티 지점 쪽 / 공 가진 선수에게 / 가까운 포스트)
      const sg = oppH.y < 34 ? -1 : 1;
      const tp = /페널티/.test(c.label) ? [11, 34 + sg * 1.5] : /바짝/.test(c.label) ? [oppH.x + 1.6, oppH.y - sg * 1.4] : [2.2, 34 + sg * 3.4];
      steps.push({ do: "runTo", p: M, x: tp[0], y: tp[1], v: 8.6 });
      steps.push({ do: "wait", t: 0.6 });
    }
    switch (act) {
      // ── 우리 공 장면 ──
      case "hold": ensure(M); steps.push({ do: "wait", t: 0.8, main: true }); break;
      case "none": steps.push({ do: "wait", t: 0.4, main: true }); break;
      case "passSwitch": {                                                        // 반대편으로 크게 넘김 (띄운 공, 받는 선수 앞 공간)
        ensure(M);
        if (/몰고 (나가|올라)/.test(outTpl)) steps.push({ do: "carry", by: M, dist: 7, v: 7 });
        const tgt = /\{mate/.test(outTpl) && mate && !mate.me ? mate : passTarget(S, M, act, mate);
        if (tgt) { steps.push({ do: "space", from: M, to: tgt, air: true, wide: true, main: true }); holder = tgt; }
        break;
      }
      case "passCB": { ensure(M); const cb = otherCB(); if (cb) { steps.push({ do: "pass", from: M, to: cb, lead: 0, main: true }); holder = cb; } break; }
      case "passNear": case "passWide": case "passBack": case "passGK": {
        ensure(M);
        if (act === "passGK") {                                                    // 골키퍼가 멀면 한 번에 안 감: 뒤쪽 동료를 거쳐 골키퍼까지
          const gk = gkOf(S, "us");
          if (gk && Math.hypot(gk.x - M.x, gk.y - M.y) > 34) {
            const via = nearMate({ x: (M.x + gk.x) / 2, y: (M.y + gk.y) / 2 }, p => p.x < M.x - 5 && Math.hypot(p.x - gk.x, p.y - gk.y) < 34);
            if (via) { steps.push({ do: "pass", from: M, to: via, lead: 0, main: true }); steps.push({ do: "wait", t: 0.5 }); steps.push({ do: "pass", from: via, to: gk, lead: 0 }); holder = gk; break; }
          }
        }
        if (/몰고 (나가|올라)/.test(outTpl)) steps.push({ do: "carry", by: M, dist: 7, v: 7 });    // "몇 걸음 몰고 나가 … 벌렸다"
        const tgt = act !== "passGK" && /\{mate/.test(outTpl) && mate && !mate.me ? mate : passTarget(S, M, act, mate);   // 문장이 이름을 말하면 그 선수에게 (resolve에서 같은 기준으로 이름을 정함)
        if (tgt && twoTxt && act === "passNear") oneTwo(tgt);
        else if (tgt) { steps.push({ do: "pass", from: M, to: tgt, lead: act === "passBack" || act === "passGK" ? 0 : 1, main: true }); holder = tgt; }
        break;
      }
      case "throwUs": ensure(M); restart("throw", "us", M.x, sideY(M.y), { taker: nearMate({ x: M.x, y: sideY(M.y) }) }); break;
      case "outReturn": {                                                          // 쓰러진 상대 때문에 일부러 밖으로 찬 공: 스로인은 상대 몫, 상대가 우리 선수에게 던져 돌려줌 (§87)
        ensure(M); steps.push({ do: "clear", by: M, out: "touch", main: true });
        steps.push({ do: "wait", t: 1.8 });
        const rx = clamp(M.x + 6, 4, 100), ry = sideY(M.y);
        restart("throw", "them", rx, ry, { taker: nearOpp({ x: rx, y: ry }), giveBack: nearMate({ x: rx, y: ry }) });
        break;
      }
      case "outThem":
        if (ctx.poss === "them" && H && H.team === "them" && /밀어냈|몰아냈|어깨/.test(outTpl)) {   // 몸을 붙여 바깥으로: 상대가 터치라인 쪽으로 밀려가다 공이 나감 (내가 차 낸 게 아님)
          const ty = H.y < 34 ? 2.5 : 65.5, dy = clamp(ty - H.y, -16, 16);
          steps.push({ do: "carry", by: H, dist: 3, dy, v: 6.4 });
          steps.push({ do: "runTo", p: M, x: H.x, y: H.y + dy * 0.9 });
          steps.push({ do: "clear", by: H, out: "touch", main: true });
        } else { ensure(M); steps.push({ do: "clear", by: M, out: "touch", main: true }); }
        break;
      case "outLoss": ensure(M); steps.push({ do: "clear", by: M, out: iSwitch ? "touchFar" : /터치라인/.test(outTpl) || M.y < 20 || M.y > 48 ? "touch" : "goal", main: true }); break;   // 전환이 길었으면 반대편 터치라인 밖으로
      case "dummy": {                                                              // 흘려 보냄: 공이 내 옆을 지나 옆·뒤의 동료에게, 그 동료가 앞으로 치고 나감
        ensure(M);
        const w = (v.wing && SP(m, v.wing, "us")) || nearMate(M);
        if (w && !w.me) { steps.push({ do: "pass", from: M, to: w, lead: 2.5, main: true }); holder = w; steps.push({ do: "carry", by: w, dist: 8 }); }
        break;
      }
      case "gkLoss": {
        ensure(M); const gk = gkOf(S, "them");
        if (gk && recvP && /길|패스|롱|찬 공/.test(outTpl)) { steps.push({ do: "space", from: M, to: recvP, air: P_.kind !== "through", overhit: true, main: true }); holder = gk; }   // 공간으로 찬 공이 너무 길어 골키퍼가 나와서 잡음
        else if (gk) { steps.push({ do: "pass", from: M, to: gk, lead: 0, main: true }); holder = gk; }
        break;
      }
      case "cut": {
        // 공 가진 쪽이 동료면 그 동료가 나에게 주는 패스가, 나면 내가 동료에게 주는 패스가 끊김
        const from = H && H.team === "us" ? H : M;
        if (from === M) ensure(M);
        let to = from === M ? (recvP || (mate && mate !== M ? mate : nearMate(M))) : M;
        if (from === M && (iGK || /골키퍼/.test(c.label))) to = gkOf(S, "us") || to;       // 골키퍼에게 돌린 공이 끊김
        if (from === M && iCB) to = otherCB() || to;                                        // 옆 센터백에게 돌린 공이 끊김
        if (from === M && iSwitch) to = passTarget(S, M, "passSwitch", mate) || to;         // 반대편으로 넘기던 공이 끊김
        if (from === M && /흘려/.test(c.label) && v.wing) to = SP(m, v.wing, "us") || to;    // 흘려 보낸 공이 끊김
        const named = /\{opp[|}]/.test(outTpl) && opp && opp.ri ? opp : null;               // 문장이 끊은 상대 이름을 말하면 그 선수가
        const cutter = named || nearOpp({ x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 });
        if (cutter && to) { steps.push({ do: "passCut", from, to, by: cutter, air: from === M && (iSwitch || ["over", "cross", "switch", "head"].includes(P_.kind)), headClear: /머리/.test(outTpl), main: true }); holder = /머리/.test(outTpl) ? null : cutter; } else ensure(cutter, true);
        break;
      }
      case "oppClear": { const d = /\{opp[|}]/.test(outTpl) && opp && opp.ri && Math.hypot(opp.x - S.ball.x, opp.y - S.ball.y) < 10 ? opp : nearOpp(S.ball); steps.push({ do: "clear", by: d, main: true }); holder = null; break; }
      case "steal":
        if (ctx.poss === "them") ensure(M, true);                                          // 상대 공 장면: 내가 빼앗음
        else if (iDrib && lost && holder === M) {                                          // 몰고 가다 뺏김: 몇 걸음은 실제로 몰고 나간 뒤에
          const g_ = 1, ahead = { x: M.x + g_ * 5.5, y: M.y + (34 - M.y) * 0.12 };
          const th = /\{opp[|}]/.test(outTpl) && opp && opp.ri && Math.hypot(opp.x - ahead.x, opp.y - ahead.y) < 14 ? opp : nearOpp(ahead);
          steps.push({ do: "carry", by: M, dist: 5.5, dy: (34 - M.y) * 0.12, v: 6.8, noStun: true });
          ensure(th, true);
        }
        else ensure(/\{opp[|}]/.test(outTpl) && opp && opp.ri ? opp : oppH !== H ? oppH : nearOpp(S.ball), true);   // 우리 공 장면: 상대가 빼앗음 (문장에 이름이 있으면 그 선수)
        break;
      // ── 상대 공 장면 ──
      case "offside": {
        const run2 = ctx.poss === "them" && /\{opp2/.test(outTpl) && v.opp2 ? SP(m, v.opp2, "them") : null;   // 뛰어든 상대에게 패스가 가는 순간 깃발
        if (run2 && H && H.team === "them" && H !== run2) { steps.push({ do: "pass", from: H, to: run2, lead: 1.5, main: true }); holder = run2; restart("fk", "us", run2.x - 1.5, run2.y); break; }
        restart("fk", ctx.poss === "them" ? "us" : "them", ctx.poss === "them" ? (oppH?.x ?? S.ball.x) : M.x, ctx.poss === "them" ? (oppH?.y ?? S.ball.y) : M.y); break;
      }
      case "foulThem": restart("fk", "us", S.ball.x, S.ball.y); break;
      case "shieldOut": {                                                          // 몸으로 막아 골라인 밖으로 (우리 골킥)
        if (S.holder && S.holder.team === "us") break;
        steps.push({ do: "shield", by: M, opp: (v.opp && SP(m, v.opp, "them")) || nearOpp(M), main: true }); holder = null;
        break;
      }
      case "oppPassCut": {                                                         // 상대가 다른 상대에게 주는 패스를 내가 끊음
        const from = H && H.team === "them" ? H : oppH;
        const to = (v.opp2 && SP(m, v.opp2, "them")) || nearestP(S, "them", { x: (from?.x ?? 30) - 14, y: 34 }, p => p !== from && p.ri && p.pos !== "GK");
        if (from && to) {
          const mx = (from.x + to.x) / 2, my = (from.y + to.y) / 2;
          if (Math.hypot(M.x - mx, M.y - my) > 4) steps.push({ do: "runTo", p: M, x: mx, y: my, v: 8.6 });   // 길목으로 (내려가 메움·끝까지 따라감)
          steps.push({ do: "wait", t: 0.35 });
          steps.push({ do: "passCut", from, to, by: M, main: true }); holder = M;
        } else ensure(M, true);
        break;
      }
      case "foulUs": restart("fk", "them", S.ball.x, S.ball.y); break;
      case "outThrowUs": steps.push({ do: "clear", by: M, out: "touch", main: true }); break;
      case "outGoalUs": steps.push({ do: "clear", by: M, out: "goal", main: true }); break;
      case "blockShot": {                                                         // 상대가 찬 슈팅이 내 몸에 맞음
        const sh = H && H.team === "them" ? H : oppH;
        if (sh) { m.stats.them.shots++; steps.push({ do: "shot", by: sh, result: "block", blocker: M, kind: "shot", main: true }); holder = null; }
        break;
      }
      case "clear": case "clearMate": steps.push({ do: "clear", by: act === "clearMate" ? (nearMate(S.ball) || M) : M, main: true }); holder = null; break;
      case "gkUs": {                                                              // 우리 골키퍼가 잡음 (공이 우리 골문 가까이 있을 때만. 아니면 내가 걷어 냄)
        const gk = gkOf(S, "us");
        const bl = S.ball.fl ? [S.ball.fl.x1, S.ball.fl.y1] : [S.ball.x, S.ball.y];   // 공이 날아가는 중이면 도착할 자리 (뒷공간 경주는 공이 30m 밖까지 넘어감)
        // 골키퍼가 나올 수 있는 거리(골문 20m, "뛰쳐나와"는 22m) 안일 때만. 그보다 먼 공은 내가 걷어 냄 (§93)
        if (gk && bl[0] <= (/뛰쳐나와/.test(outTpl) ? 22 : 20)) ensure(gk, true); else { steps.push({ do: "clear", by: M, main: true }); holder = null; }
        break;
      }
      case "toOurGK": { const gk = gkOf(S, "us"); if (H && H.team === "them" && gk) { steps.push({ do: "pass", from: H, to: gk, lead: 0, main: true }); holder = gk; } break; }
      case "oppToGK": { const gk = gkOf(S, "them"); if (H && H.team === "them" && gk && H !== gk) { steps.push({ do: "pass", from: H, to: gk, lead: 0, main: true }); holder = gk; } else steps.push({ do: "wait", t: 0.6, main: true }); break; }
      case "oppLong": case "oppLongLost": {
        const kicker = H && H.team === "them" ? H : nearOpp(S.ball);
        if (kicker) steps.push({ do: "clear", by: kicker, main: true });
        holder = null; break;
      }
      case "oppOutThrowUs": { const k2 = H && H.team === "them" ? H : nearOpp(S.ball); steps.push({ do: "clear", by: k2, out: "touch", main: true }); break; }
      case "oppCross": {                                                        // 크로스를 허용: 상대가 우리 박스로 띄움
        const cr = H && H.team === "them" ? H : oppH;
        const tgt = cr && nearestP(S, "them", { x: 8, y: 34 }, p => p !== cr && p.ri && p.pos !== "GK");
        if (cr && tgt) { steps.push({ do: "pass", from: cr, to: tgt, air: true, cross: true, tp: [clamp(tgt.x, 6, 14), clamp(tgt.y, 26, 42)], kind: "cross", main: true }); holder = tgt; }
        else steps.push({ do: "wait", t: 0.5, main: true });
        break;
      }
      case "beat": if (H && H.team === "them") { steps.push({ do: "beat", by: H, victim: M, dist: 9, main: true }); } break;
      case "oppSwitch": {                                                        // 상대가 반대편 측면으로 크게 넘김 (비슷한 높이, 가장 넓은 선수)
        if (!H || H.team !== "them") { steps.push({ do: "wait", t: 0.6, main: true }); break; }
        const far = S.P.filter(p => p.team === "them" && p !== H && p.ri && p.pos !== "GK" && Math.sign(p.y - 34) !== Math.sign(H.y - 34) && Math.abs(p.y - H.y) >= 20 && Math.abs(p.x - H.x) < 18)
          .sort((a, b) => (Math.abs(b.y - 34) - Math.abs(a.y - 34)) - (Math.abs(b.x - H.x) - Math.abs(a.x - H.x)) * 0.8)[0]
          || nearestP(S, "them", { x: H.x, y: 68 - H.y }, p => p !== H && p.ri && p.pos !== "GK");
        if (far) { steps.push({ do: "space", from: H, to: far, air: true, wide: true, main: true }); holder = far; }
        break;
      }
      case "oppForward": case "oppSide": case "oppBack": {
        if (!H || H.team !== "them") { steps.push({ do: "wait", t: 0.6, main: true }); break; }
        const dir = act === "oppForward" ? -12 : act === "oppBack" ? 12 : 0;        // 상대는 -x로 공격
        const tgt = act === "oppSide"                                                // "안쪽 동료에게": 가운데 쪽 가까운 동료 (예전엔 반대편 측면 끝으로 30m)
          ? nearestP(S, "them", { x: H.x - 2, y: H.y + (34 - H.y) * 0.7 }, p => p !== H && p.ri && p.pos !== "GK" && Math.abs(p.y - 34) < Math.abs(H.y - 34) + 2 && Math.hypot(p.x - H.x, p.y - H.y) < 24)
            || nearestP(S, "them", H, p => p !== H && p.ri && p.pos !== "GK")
          : nearestP(S, "them", { x: H.x + dir, y: H.y }, p => p !== H && p.ri && p.pos !== "GK" && (act === "oppBack" ? p.x > H.x + 2 : p.x < H.x - 2));
        if (tgt) { steps.push({ do: "pass", from: H, to: tgt, lead: 0, main: true }); holder = tgt; }
        break;
      }
      case "oppAttack": {                                                         // 상대가 나를 제치고 몰고 감 (슈팅은 아래에서)
        const att = H && H.team === "them" ? H : opp;
        if (S.holder !== att) ensure(att, true);
        else steps.push({ do: "beat", by: att, victim: M, dist: 7, main: true });
        holder = att;
        break;
      }
      case "contain": default:
        if (ctx.poss === "them" && H && H.team === "them") {                     // 막아서자 상대가 머뭇거리다 뒤나 옆으로 돌림
          const back = nearestP(S, "them", { x: H.x + (out === "win" ? 12 : 2), y: out === "win" ? H.y : 68 - H.y }, p => p !== H && p.ri && p.pos !== "GK" && (out === "win" ? p.x > H.x + 2 : true));
          steps.push({ do: "wait", t: 0.5 });
          if (back) { steps.push({ do: "pass", from: H, to: back, lead: 0, main: true }); holder = back; } else steps.push({ do: "wait", t: 0.4, main: true });
        }
        else if (out === "win") { ensure(M, true); }
        break;
    }
    // 공을 잃은 뒤 실점·위기로 이어질 때: 공 가진 상대가 (골키퍼면 공격수에게 길게 차 준 뒤) 몰고 가서 슈팅
    const attacker = () => {
      const want = opp && opp.ri && opp.pos !== "GK" ? opp : nearestP(S, "them", { x: 35, y: 34 }, p => p.ri && p.pos !== "GK");   // 문장·득점 기록에 적힌 상대 선수
      if (holder && holder.team === "them") {
        if (holder !== want && want) { steps.push({ do: "pass", from: holder, to: want, air: holder.pos === "GK", lead: holder.pos === "GK" ? 0 : 1 }); holder = want; }
        return holder;
      }
      if (want) ensure(want, true);
      return want || opp;
    };
    if (out === "danger") {
      const att = attacker();
      if (R) { approach(att, 15); shotBy(att, R.res, "shot"); }
      else if (holder === att) steps.push({ do: "carry", by: att, dist: 10 });
    }
    if (out === "turnover" && R?.res === "goal") { const att = attacker(); approach(att, 15); shotBy(att, "goal", "shot"); }
    if (out === "card") restart("fk", "them", S.ball.x, S.ball.y);
    steps.push(emit);
  } else if (out === "win") {
    if (ctx.poss === "them") { ensure(M, true); steps.push(emit); }
    else { ensure(M); steps.push({ do: "carry", by: M, dist: 9, main: true }); steps.push(emit); }
  } else if (out === "keep") {
    if (ctx.poss === "us") {
      ensure(M);
      const back = nearestP(S, "us", { x: M.x - 8, y: M.y }, p => !p.me && p.ri && p.x < M.x + 2);
      if (twoTxt) oneTwo(nearMate(M));
      else if (back) { steps.push({ do: "pass", from: M, to: back, lead: 0, main: true }); holder = back; }
    }
    steps.push(emit);
  } else if (out === "turnover" || out === "miss") {
    ensure(opp, true);
    if (R?.res === "goal") { approach(opp, 15); shotBy(opp, "goal", "shot"); }
    steps.push(emit);
  } else if (out === "danger") {
    ensure(opp, true);
    if (R) { approach(opp, 15); shotBy(opp, R.res, "shot"); }
    else steps.push({ do: "carry", by: opp, dist: 10 });
    steps.push(emit);
  } else if (out === "pkAgainst") {
    steps.push({ do: "restart", kind: "pk", team: "them", taker: opp, delay: 1.2, main: true });
    holder = opp;
    shotBy(opp, R?.res || "save", "pk");
    steps.push(emit);
  } else if (out === "offside" || out === "card") {
    steps.push(emit);
    steps.push({ do: "restart", kind: "fk", team: "them", x: out === "offside" ? M.x : S.ball.x, y: out === "offside" ? M.y : S.ball.y, delay: 1.0 });
  } else steps.push(emit);
  steps.push({ do: "release" });
  return steps;
}

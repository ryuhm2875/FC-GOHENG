// 슈팅과 골키퍼
// 경기장 시뮬레이션(sim.js)에서 역할별로 나눈 모듈
import { rand, range, clamp } from "../../rng.js";
import { RUN, wxOf, OV, other, dirOf, ox, oy, hyp, POT_Q, xgAt, gkOf, minuteOf, emit, launch, give, SIMK } from "./base.js";
import { landLoose } from "./possession.js";
import { setRestart, CELEBRATE, celebrate } from "./restart.js";

// ── 슈팅 ──
// 결과는 찬 순간 정함 (opts.result로 정해서 넣을 수도 있음: 내 장면 선택 결과)
// ── 골키퍼 성향 (§132) ──
// 성향마다 잘 막는 슈팅과 약한 슈팅이 있음 (골 확률 배율). base는 성향마다 실제 슈팅 분포에서 평균이 1이 되게 맞춘 값
// (tools/dev/keeper-audit.mjs가 성향별 '배율 평균'을 잼). 페널티킥에는 쓰지 않음
export const GK_STYLE = {
  sweeper: { base: 1.01, oneOn: 0.8, chip: 1.3, long: 1.12 },   // 나오는 골키퍼: 1 대 1에 강하고, 머리 위로 넘기는 칩슛·중거리에 약함
  reflex:  { base: 1, close: 0.85, long: 1.1 },              // 반사신경: 코앞 슈팅에 강하고 중거리에 약함
  aerial:  { base: 1.01, head: 0.85, close: 1.06 },             // 공중볼: 헤더에 강하고(크로스도 더 잘 잡음), 가까운 땅볼에 조금 약함
  steady:  { base: 1.01, long: 0.82, fk: 0.85, close: 1.08, oneOn: 1.06 },   // 안정형: 중거리·프리킥에 강하고 코앞·1 대 1에 조금 약함
};
const GK_KEYS = ["oneOn", "close", "head", "long", "chip", "fk"];
export function gkMul(style, f) {
  const g = GK_STYLE[style]; if (!g) return 1;
  let k = g.base; for (const key of GK_KEYS) if (f[key] && g[key]) k *= g[key];
  return k;
}
// 골이 아닌 슈팅이 어떻게 안 들어갔는지 (§132): 빗나감 over 위로·near 한 뼘 옆·side 옆그물 / 골대 post 기둥·bar 크로스바 / 선방 catch·parry·feet 발·corner 손끝으로 코너
function missDetail(result, kind, hx, hy, dGoal) {
  const r = rand(), tight = Math.abs(hy - 34) > Math.max(1, 105 - hx) * 0.9, long = kind === "long" || dGoal > 21;
  if (result === "wide") {
    if (kind === "head") return r < 0.65 ? "over" : "near";
    if (tight) return r < 0.6 ? "side" : r < 0.9 ? "near" : "over";
    if (long) return r < 0.55 ? "over" : r < 0.85 ? "near" : "side";
    return r < 0.4 ? "over" : r < 0.85 ? "near" : "side";
  }
  if (result === "post") return r < (kind === "head" || long ? 0.6 : 0.35) ? "bar" : "post";
  if (result === "save") {
    if (dGoal < 11) return r < 0.35 ? "catch" : r < 0.75 ? "feet" : "corner";   // 선방 중 손끝으로 코너는 예전(약 16%)과 같게
    if (long) return r < 0.72 ? "catch" : r < 0.88 ? "parry" : "corner";
    if (kind === "head") return r < 0.66 ? "catch" : r < 0.84 ? "parry" : "corner";
    return r < 0.58 ? "catch" : r < 0.85 ? "parry" : "corner";
  }
  return null;
}
export function shoot(S, H, opts = {}) {
  const team = H.team, def = other(team);
  const hx = ox(team, H.x), hy = oy(team, H.y);
  const kind = opts.kind || (hyp(105 - hx, 34 - hy) > 21 ? "long" : "shot");
  let result = opts.result;
  let q = 0;
  if (!result) {
    const near = S.P.filter(p => p.team === def && p.pos !== "GK").reduce((m, o) => Math.min(m, hyp(o.x - H.x, o.y - H.y)), 99);
    q = xgAt(hx, hy) * (near < 1.5 ? 0.6 : near < 3 ? 0.82 : 1) * (kind === "head" ? 0.75 : kind === "chip" ? 1.6 : 1);
    q *= Math.exp(((H.st.shoot ?? 50) - (S.str[team] || 50)) / 40);
    q *= 1 + (team === "us" ? 1 : -1) * (S.flow || 0) * 0.3;
    if (H.qMul) q *= H.qMul(kind);
    if (opts.qm) q *= opts.qm;                              // 상황 보정 (프리킥을 옆으로 받아 찬 슈팅: 벽이 뛰어나와 막음)
    q *= wxOf(S).shot;                                      // 비·눈 오는 날은 공이 미끄럽고 무거워 슈팅이 조금 약해짐
    const gs = S.gkStyle[def];
    if (gs && kind !== "pk") { const dG = hyp(105 - hx, 34 - hy); q *= gkMul(gs, { oneOn: S.oneOn === H, close: dG < 11, head: kind === "head", long: kind === "long" || dG > 21, chip: kind === "chip", fk: kind === "fk" }); }   // §132
    if (opts.pot || kind === "fk") q = clamp(q * (kind === "fk" ? SIMK.fkQ : POT_Q), 0.005, 0.2);   // 중거리 시도·직접 프리킥: 전력 보정(conv) 없이 실제 확률 가깝게 (§90, 프리킥 배율은 §92에서 3.2로 — 0.2 상한이 곧 "프리킥은 20%까지")
    else q = clamp(q * (S.conv?.[team] ?? 1), 0.005, 0.8);
    const gk0 = gkOf(S, def); if (gk0 && gk0.stun > 0) q = Math.max(q, 0.35);                       // 골키퍼를 제친 뒤 빈 골문
    const r = rand();
    if (r < q) result = "goal";
    else {
      const w = rand(), pBlock = kind === "fk" ? 0.3 : opts.pot ? 0.42 : near < 2 ? 0.28 : 0.1;   // 프리킥은 벽, 중거리는 앞의 수비 몸에
      const pSave = opts.pot ? 0.26 : 0.42, pPost = opts.pot ? 0.04 : 0.08;   // 중거리 시도는 빗나가는 것도 많음
      result = w < pBlock ? "block" : w < pBlock + pSave ? "save" : w < pBlock + pSave + pPost ? "post" : "wide";
    }
  }
  // §132 어떻게 안 들어갔는지 (장면 결과는 문장이 정한 값만, 없으면 예전 궤적)
  let miss = opts.miss || (S.shotVar && !opts.result && result !== "goal" && result !== "block" && kind !== "pk" ? missDetail(result, kind, hx, hy, hyp(105 - hx, 34 - hy)) : null);
  const assist = opts.assist !== undefined ? opts.assist : (S.chain.length && S.chain[S.chain.length - 1] !== H && S.chain[S.chain.length - 1].team === team ? S.chain[S.chain.length - 1] : null);
  const gk = gkOf(S, def);
  const goalX = team === "us" ? 105 : 0;
  let ty = range(30.8, 37.2);
  let tx = goalX + dirOf(team) * 0.8;
  let hFl = null, zE = 0, ground = false;
  if (result === "wide" && miss === "over") {                // 크로스바 위로: 골문 안쪽 방향, 골라인에서 2.8m쯤 높이
    ty = range(31.5, 36.5); tx = goalX + dirOf(team) * range(1.5, 3);   // 골라인 바로 뒤 (예전 빗나감과 비행 시간이 비슷하게)
    const dL = Math.abs(goalX - H.x), dT = hyp(tx - H.x, ty - H.y), u = clamp(dL / Math.max(0.5, dT), 0.2, 0.95);
    hFl = clamp(2.8 / (4 * u * (1 - u)), 2.5, 9);
  } else if (result === "wide" && (miss === "near" || miss === "side")) {   // 한 뼘 옆 / 옆그물 (슈팅한 쪽 골대 바깥)
    const lo = miss === "side" ? hy < 34 : rand() < 0.5, off = miss === "side" ? range(0.1, 0.5) : range(0.3, 1.1);
    ty = lo ? 30.34 - off : 37.66 + off; tx = goalX + dirOf(team) * (miss === "side" ? 0.7 : 1.2);
  } else if (result === "wide") { ty = rand() < 0.5 ? range(26, 30) : range(38, 42); tx = goalX + dirOf(team) * 1.2; }
  if (result === "post" && miss === "bar") { ty = range(31.5, 36.5); tx = goalX - dirOf(team) * 0.2; zE = 2.4; hFl = 1.1; }   // 크로스바: 그 높이에서 맞고 튀어나옴
  else if (result === "post") { ty = rand() < 0.5 ? 30.35 : 37.65; tx = goalX - dirOf(team) * 0.2; }
  if (result === "save" && gk && gk.stun > 0) { result = "post"; if (miss) miss = "post"; }   // 쓰러진 골키퍼는 막을 수 없음 (골대를 맞고 나옴)
  if (result === "save") { tx = goalX - dirOf(team) * 1.3; if (gk) { tx = gk.x + (goalX - gk.x) * 0.25; ty = clamp(gk.y, 29.5, 38.5); } }   // 선방: 골키퍼가 있는 쪽으로 (멀리서 공이 손에 붙지 않게)
  if (result === "save" && miss === "corner" && gk) { ty = clamp(gk.y + (gk.y < 34 ? -1 : 1) * range(1.6, 2.6), 30.8, 37.2); }   // 손끝으로: 골키퍼 옆 구석 쪽 (몸을 날려 닿음)
  if (result === "save" && miss === "feet") ground = true;   // 코앞 땅볼을 발로
  let blocker = null;
  if (result === "block" && opts.blocker) { blocker = opts.blocker; tx = blocker.x - dirOf(team) * 0.4; ty = blocker.y; }       // 정해진 수비(나)의 몸에 맞음
  else if (result === "block") {
    blocker = S.P.filter(p => p.team === def && p.pos !== "GK").sort((a, b) => hyp(a.x - H.x, a.y - H.y) - hyp(b.x - H.x, b.y - H.y))[0];
    if (blocker) { tx = (H.x + blocker.x) / 2 + dirOf(team) * 0.8; ty = (H.y + blocker.y) / 2; } else result = "save";
  }
  if (gk && result !== "block") {
    const dive = result === "save" ? ty : result === "goal" ? ty + (ty > 34 ? -2.4 : 2.4) : 34 + (ty - 34) * 0.4;
    gk.ov = result === "save" ? OV(tx, ty, 9) : OV(goalX - dirOf(team) * 1.2, clamp(dive, 30, 38), 9);
  }
  const saveKind = opts.saveKind || (miss === "catch" || miss === "corner" ? miss : miss === "parry" || miss === "feet" ? "parry" : null);
  S.shot = { by: H, team, result, kind, assist, pot: !!opts.pot, forced: !!opts.result, gk, blocker, saveKind, parryTo: opts.parryTo || null, miss };
  emit(S, "shot", { by: H.name, team, kind, result, pot: !!opts.pot, me: H.me, assist: assist?.name || null, assistMe: !!assist?.me, x: hx, y: hy, q, silent: !!opts.silent, forced: !!opts.result });
  S.last = H; S.lastTeam = team; H.ov = null;
  const airR = kind === "head" || kind === "long" || kind === "chip" || rand() < 0.3;
  launch(S, tx, ty, { shot: true, air: hFl != null || zE ? true : ground ? false : airR, h: hFl ?? (kind === "head" ? 1.6 : kind === "chip" ? 4.5 : 1.2), T: kind === "chip" ? 0.5 + hyp(tx - H.x, ty - H.y) / 14 : undefined, kind: "shot", zE, then: S2 => shotEnd(S2) });
}
function shotEnd(S) {
  const sh = S.shot; S.shot = null;
  if (!sh) return landLoose(S);
  const { team, result, gk, by } = sh;
  const def = other(team);
  if (gk) gk.ov = null;
  // 선방: 잡음(catch) / 쳐 냄(parry) / 쳐 내서 골라인 밖(corner). 중계 문장이 이 값을 보고 고름
  let save = null;
  if (result === "save") save = sh.saveKind || (gk && rand() < 0.62 ? "catch" : rand() < 0.45 ? "corner" : "parry");
  if (save === "catch" && (!gk || hyp(gk.x - S.ball.x, gk.y - S.ball.y) > 2.6)) save = "parry";   // 손이 닿을 때만 잡음
  emit(S, "shotEnd", { by: by.name, team, result, me: by.me, gk: gk?.name, blocker: sh.blocker?.name, blockerMe: !!sh.blocker?.me, kind: sh.kind, forced: sh.forced, assist: sh.assist?.name || null, assistMe: !!sh.assist?.me, save, ...(S.shotVar || S.gkStyle[def] ? { miss: sh.miss && (result !== "save" || save === sh.saveKind) ? sh.miss : result === "save" ? save : null, style: S.gkStyle[def], one: S.oneOn === by } : {}) });
  if (result === "goal") {
    S.ball.x = team === "us" ? 104.6 : 0.4;
    S.sc[team]++;
    if (S.gsOn && Math.abs(S.sc.us - S.sc.them) <= 2 && minuteOf(S) < 64) { S.surge[team] = S.t + CELEBRATE + 18; S.surgeSaid[team] = false; }   // 골을 넣은 팀이 기세를 몰아 압박 (킥오프 뒤 약 4분)
    emit(S, "goal", { team, by: by.name, me: by.me, assist: sh.assist?.name || null, assistMe: !!sh.assist?.me, forced: sh.forced, kind: sh.kind });
    S.phase = "dead"; S.restart = { kind: "kickoff", team: def, at: S.t + 99, celebrate: S.t + CELEBRATE, goalAt: S.t };
    S.holder = null;
    celebrate(S, team, by);
    return;
  }
  // 공을 골라인 밖으로 실제로 보냄 (코너킥은 공이 라인을 넘은 뒤 outCheck가 선언)
  const overLine = (kind, spread) => {
    const goalX = team === "us" ? 106.5 : -1.5;
    let ty = S.ball.y + range(-spread, spread);
    if (Math.abs(ty - 34) < 6) ty = 34 + (ty < 34 ? -1 : 1) * range(6, 12);
    S.deflect = { kind, t: S.t };
    launch(S, goalX, clamp(ty, 2, 66), { air: true, h: 2.2, kind: "deflect", then: S2 => landLoose(S2) });
  };
  if (result === "save") {
    if (save === "catch") return give(S, gk);
    S.last = gk; S.lastTeam = def;
    if (save === "corner") return overLine("save", 9);
    const g = dirOf(def);
    if (sh.parryTo) { launch(S, sh.parryTo[0], sh.parryTo[1], { air: true, h: 2, kind: "parry", then: S2 => landLoose(S2) }); return; }   // 장면 결과: 쳐 낸 공이 정해진 자리로 (흘러나온 공이 내 앞)
    launch(S, clamp(S.ball.x + g * range(6, 12), 2, 103), clamp(S.ball.y + range(-10, 10), 2, 66), { air: sh.miss !== "feet", h: 2, kind: "parry", then: S2 => landLoose(S2) });   // 발로 막은 공은 낮게 흘러나옴 (§132)
    return;
  }
  if (result === "block") {
    S.last = sh.blocker; S.lastTeam = def;
    if (rand() < 0.3) return overLine("block", 12);
    const g = dirOf(def);
    if (sh.pot && rand() < 0.75) {                          // 중거리 시도가 몸에 맞고 흘러나옴: 공격하던 쪽 동료 앞으로 (공격이 이어짐, §90)
      const mt = S.P.filter(p => p.team === team && p !== by && p.ri && p.pos !== "GK" && ox(team, p.x) > 55).sort((a, b) => hyp(a.x - S.ball.x, a.y - S.ball.y) - hyp(b.x - S.ball.x, b.y - S.ball.y))[0];
      if (mt) { launch(S, clamp(mt.x + range(-2, 2), 2, 103), clamp(mt.y + range(-2, 2), 2, 66), { air: rand() < 0.5, h: 1.6, kind: "deflect", then: S2 => landLoose(S2) }); mt.ov = OV(mt.x, mt.y, RUN, "recv"); return; }
    }
    launch(S, clamp(S.ball.x + g * range(4, 12), 2, 103), clamp(S.ball.y + range(-9, 9), 2, 66), { air: rand() < 0.5, h: 2, kind: "deflect", then: S2 => landLoose(S2) });
    return;
  }
  if (result === "post") {
    S.last = by; S.lastTeam = team;
    launch(S, clamp(S.ball.x - dirOf(team) * range(5, 10), 2, 103), clamp(S.ball.y + (S.ball.y < 34 ? -1 : 1) * range(2, 6), 2, 66), { air: true, h: 2, kind: "rebound", then: S2 => landLoose(S2) });
    return;
  }
  // 빗나감: 골킥
  emit(S, "out", { kind: "goalkick", team: def, by: by.name, byTeam: team, shot: true });
  setRestart(S, "goalkick", def);
}

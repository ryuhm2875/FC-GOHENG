// 경기 준비(양 팀 구성·출전 여부·시뮬레이션 시작)
// 경기 해설·장면 선택(match.js)에서 역할별로 나눈 모듈
import { POSITIONS } from "../../../data/player.js";
import { GOALKEEPERS } from "../../../data/roster.js";
import { int, normal, chance, clamp, shuffle } from "../../rng.js";
import { ovr, depthChart, teamStrength, activeRoster } from "../team.js";
import { hasTrait, conditionOf } from "../growth.js";
import { styleOf, formOfTeam } from "../advice.js";
import { oppLineup } from "../opponents.js";
import { nemesisOf } from "../nemesis.js";
import { KICKER_KIND } from "../kicker.js";
import { createSim, meOf } from "../sim.js";
import { LENGTH, detailOf, KICKER_REACH, randomName, eligibility, keeperOf, ourKeeper, oppKeeperStyle, keeperStyle, practiceSplit, pickTalk, CAL, sig, styleSim, OPP_TASTE, pitchPlayers } from "./base.js";
import { recentOf, sceneNext } from "./situation.js";

export function prepareMatch(state, info, fx) {
  sceneNext();
  const p = state.player;
  const elig = eligibility(state, fx);
  const depth = depthChart(state);

  let status = "out", minIn = 0;
  if (fx.practice) status = "start";                 // 청백전: 늘 선발
  else if (elig.ok) {
    if (depth.rank <= depth.slots) status = "start";
    else if (!fx.official) { status = "sub"; minIn = int(30, 40); }
    else if (depth.rank <= depth.slots + 2 && chance(0.65)) { status = "sub"; minIn = int(45, 60); }
    else if (depth.rank <= depth.slots + 3) status = "bench";
  }
  let restNote = null;
  const cup = fx.jn ? state.jnCup                    // 전남 대표 경기: 뽑힌 선수라 늘 선발
    : fx.sel ? (fx.finale === "trial" ? state.finale?.trial?.cup : state.finale?.call?.cup) || null : null;   // 중3 소집 경기·예비 고1 (§140)
  if (cup) { status = elig.ok ? "start" : "out"; minIn = 0; }
  if (status === "start" && fx.official && !fx.ko && p.condition.fatigue >= 85) {
    status = "sub"; minIn = int(40, 50);
    restNote = `피로가 ${Math.round(p.condition.fatigue)}까지 쌓여 감독님이 후반에 넣기로 하셨다.`;
  }
  const onPitch = status === "start" || status === "sub";
  const cond = conditionOf(p);
  const teamAvg = cup ? cup.str : teamStrength(state, false);
  const myOvr = ovr(p);
  const star = onPitch ? clamp((myOvr - teamAvg) / 15 + (hasTrait(p, "ace") ? 0.2 : 0), 0, 1.7) : 0;

  const roster0 = cup ? cup.squad.map(x => ({ name: x.name, number: x.number, position: x.pos, ovrNow: cup.str + (x.school ? 0.5 : 0) + (x.nemesis ? 1 : 0), school: x.school })) : activeRoster(state);
  const split = fx.practice ? practiceSplit(state, roster0) : null;
  const roster = split ? [...split.a, ...split.rest] : roster0;          // 청백전: 우리 편은 A조 (모자라면 남은 선수)
  const lineup = [];
  for (const [pos, def] of Object.entries(POSITIONS)) {
    const n = def.slots - (status === "start" && pos === p.position ? 1 : 0);
    roster.filter(m => m.position === pos).sort((a, b) => b.ovrNow - a.ovrNow).slice(0, n)
      .forEach(m => lineup.push({ name: m.name, number: m.number, pos, ovr: m.ovrNow, ...(m.school ? { school: m.school } : {}) }));
  }
  // 안전장치: 어느 포지션이 모자라면 다른 포지션 후보가 내려오거나 올라가서 채우고, 그래도 없으면 신입생이 채움
  for (const [pos, def] of Object.entries(POSITIONS)) {
    const need = def.slots - (status === "start" && pos === p.position ? 1 : 0);
    let have = lineup.filter(x => x.pos === pos).length;
    while (have < need) {
      const spare = roster.filter(m => !lineup.some(l => l.name === m.name)).sort((a, b) => b.ovrNow - a.ovrNow)[0];
      if (spare) lineup.push({ name: spare.name, number: spare.number, pos, ovr: spare.ovrNow });
      else lineup.push({ name: `신입생 ${randomName()}`, number: 90 + have, pos, ovr: 40 });
      have++;
    }
  }
  // 상대 필드 선수 10명 (DF 4, MF 4, FW 2). 경기장 위 번호와 중계 이름이 같은 사람
  const usedNames = new Set([p.name, ...roster.map(r => r.name), ...GOALKEEPERS.map(g => g.name)]);
  // 핵심 선수가 있는 팀은 그 판에서 고정된 선수단으로 (data/world.js의 OPPONENT_STARS)
  const nem = nemesisOf(state, fx.opponent.name);
  const known = cup?.oppSquad ? { lineup: cup.oppSquad, ace: null, absent: null } : oppLineup(state, fx.opponent.name, info.turn, nem?.name);   // 소집 경기는 정해 둔 상대 명단 (§140)
  let oppPlayers;
  if (split) {                                        // 청백전: 상대는 B조 (우리 축구부 선수들)
    split.b.forEach(x => usedNames.add(x.name));
    oppPlayers = split.b.map(x => ({ name: x.name, number: x.number, pos: x.position }));
    const pool = split.rest.filter(m => !lineup.some(l => l.name === m.name));
    for (const [pos, n] of [["DF", 4], ["MF", 4], ["FW", 2]]) {
      for (let have = oppPlayers.filter(x => x.pos === pos).length; have < n; have++) {
        const sp = pool.shift();
        if (sp) oppPlayers.push({ name: sp.name, number: sp.number, pos });
        else { let name; do { name = randomName(); } while (usedNames.has(name)); usedNames.add(name); oppPlayers.push({ name: `신입생 ${name}`, number: 90 + oppPlayers.length, pos }); }
      }
    }
    oppPlayers.sort((a, b) => ["DF", "MF", "FW"].indexOf(a.pos) - ["DF", "MF", "FW"].indexOf(b.pos));
  } else if (known) {
    oppPlayers = known.lineup.map(x => ({ name: x.name, number: x.number, pos: x.pos, star: x.star, trait: x.trait || null }));
    oppPlayers.forEach(x => usedNames.add(x.name));
    for (const [pos, n] of [["DF", 4], ["MF", 4], ["FW", 2]]) {
      for (let have = oppPlayers.filter(x => x.pos === pos).length; have < n; have++) {
        let name; do { name = randomName(); } while (usedNames.has(name)); usedNames.add(name);
        oppPlayers.push({ name, number: 40 + oppPlayers.length, pos });
      }
    }
    oppPlayers.sort((a, b) => ["DF", "MF", "FW"].indexOf(a.pos) - ["DF", "MF", "FW"].indexOf(b.pos));
  } else {
    oppPlayers = shuffle([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 14, 17]).slice(0, 10).map((n, i) => {
      let name; do { name = randomName(); } while (usedNames.has(name)); usedNames.add(name);
      return { name, number: n, pos: i < 4 ? "DF" : i < 8 ? "MF" : "FW" };
    });
  }
  const oppAce = known?.ace ? { name: known.ace.name, pos: known.ace.pos, trait: known.ace.trait, grade: known.ace.grade, number: known.ace.number } : null;
  // 교체로 들어갈 같은 포지션 후보 (부상 교체용)
  const benchAll = roster.filter(m => !lineup.some(l => l.name === m.name)).sort((a, b) => (b.position === p.position) - (a.position === p.position) || b.ovrNow - a.ovrNow);
  const bench = benchAll.map(m => ({ name: m.name, number: m.number }));

  // 내가 뛰면 내 능력치와 컨디션이 팀 전력에 직접 더해짐
  const ours = cup ? cup.str * 0.6 + 50 * 0.4 + (onPitch ? (myOvr - teamAvg) * 0.12 + cond.match * 15 : 0)
    : teamStrength(state, onPitch) * 0.6 + 50 * 0.4 + (onPitch ? (myOvr - teamAvg) * 0.12 + cond.match * 15 : 0)
    + (keeperOf(state).strong ? 1.5 : 0);
  const theirs = split ? teamStrength(state, false) * 0.6 + 50 * 0.4 : fx.opponent.strength + (oppAce ? 0.6 : known?.absent ? -1.5 : 0) + (nem ? 1.2 : 0);   // 맞수가 있는 날은 그 팀이 더 독하게 나옴   // 에이스가 뛰면 조금 더 강하고, 빠지면 약해짐

  // 시간에 맞춰 일어나는 일 (분위기 문장, 교체 투입, 부상). 골과 공격은 경기장에서 실제로 일어남
  const timed = [];
  for (let i = 0, n = int(3, 5); i < n; i++) timed.push({ type: "ambient", minute: int(2, LENGTH - 1) });
  const momentQ = [];
  if (onPitch) {
    const from = status === "start" ? 1 : minIn + 1;
    // 능력치가 팀 평균보다 높을수록 공이 더 자주 나에게 옴
    // 미드필더는 조율·도움·수비를 다 하는 자리라 선택 상황이 2~3번 더 (교체 출전은 뛴 시간만큼)
    const extra = p.position === "MF" ? int(3, 4) : 0;               // 계획의 80%쯤이 실제로 나오므로 3~4개를 더 넣어 실제로 2~3번 더
    const n = status === "start" ? int(6, 7) + Math.round(star * 1.5) + (chance(CAL.mq) ? 1 : 0) + extra
      : Math.max(2, Math.round((LENGTH - minIn) / LENGTH * (7 + star * 2 + extra)));
    for (let i = 0; i < n; i++) momentQ.push(int(from, Math.max(from + 4, LENGTH - 6)));   // 경기장에서 상황이 올 때까지 기다리므로 끝나기 조금 전까지만
    if (status === "sub") timed.push({ type: "subIn", minute: minIn });
    // 경기 중 부상 (드묾). 피로가 높을수록, 유리몸이면 더 자주
    const share = (LENGTH - (status === "start" ? 0 : minIn)) / LENGTH;
    const injP = 0.012 * share * (1 + p.condition.fatigue / 60) * (hasTrait(p, "glassBody") ? 1.8 : 1) * (hasTrait(p, "comeback") ? 0.8 : 1);
    if (chance(injP)) timed.push({ type: "injury", minute: int(from + 3, LENGTH - 2) });
  }
  timed.sort((a, b) => a.minute - b.minute);
  momentQ.sort((a, b) => a - b);

  // 날씨와 시간대 (화면 연출과 중계 문장에만 쓰임. 승패 계산에는 영향 없음)
  const mo = info.month;
  const weather = [6, 7].includes(mo) ? (chance(0.38) ? "rain" : mo === 7 && chance(0.4) ? "hot" : "clear")
    : mo === 8 ? (chance(0.18) ? "rain" : chance(0.5) ? "hot" : "clear")
    : [12, 1, 2].includes(mo) ? (chance(0.45) ? "cold" : chance(0.2) ? "wind" : "clear")
    : chance(0.1) ? "rain" : chance(0.22) ? "wind" : "clear";
  const sky = ["summer", "winter"].includes(fx.comp) ? (chance(0.5) ? "night" : "day") : fx.comp === "league" && chance(0.3) ? "dusk" : "day";
  let physGap = 0;
  if (fx.comp === "hs") physGap = clamp((172 - p.body.height) / 120 + (58 - p.stats.phys.strength) / 160, 0, 0.12);

  const m = {
    fx, turn: info.turn, grade: info.grade, status, reason: elig.ok ? null : elig.reason, restNote,
    star, me: p.name, myPos: p.position, detail: detailOf(p), detailKey: detailOf(p) ? p.detailPos : null,
    minIn: status === "sub" ? minIn : 0, onPitch,
    prep: state.meetingBuff?.turn === info.turn ? state.meetingBuff : null,    // 경기 전 미팅에서 한 대답
    order: (() => {                                  // 감독님 주간 지시를 따른 주 (orders.js)
      const o = state.order;
      if (!o || !o.done || o.turn !== state.calendar.turn || !o.stat || o.stat.startsWith("student")) return null;
      return o.tag ? { tag: o.tag, bonus: 0.03 } : { tag: null, bonus: 0.015 };
    })(),
    bond: (() => {                                   // 복선 회수: 정해진 기간 안의 선발 경기 한 번
      const b = state.flags.bond; if (!b) return null;
      if (b.until != null && info.turn > b.until) { state.flags.bond = null; return null; }
      if (status !== "start" || fx.sel) return null;   // 고흥FC 동료 이야기라 선발팀 경기에선 아껴 둠 (§140)
      state.flags.bond = null; return b;
    })(),
    lineupStart: lineup.map(x => ({ ...x })),
    ours, theirs, lineup, oppPlayers, oppAce, oppAceAbsent: known?.absent?.name || null, bench, nemesisOn: nem && oppPlayers.some(x => x.name === nem.name) ? nem.name : cup?.nemSide === "foe" && oppPlayers.some(x => x.name === cup.nemName) ? cup.nemName : null, talk: pickTalk(state, fx, status, star),   // nemesisOn: 소집 경기 상대 편 맞수도 (§140)
    gk: { us: cup ? cup.gk : ourKeeper(state), them: cup?.oppGk || split?.gkB || (() => { let n; do { n = randomName(); } while (usedNames.has(n)); usedNames.add(n); return n; })() }, myNumber: p.number,
    timed, momentQ, minute: 0, score: [0, 0],
    stats: { us: { shots: 0, on: 0, corners: 0, cards: 0 }, them: { shots: 0, on: 0, corners: 0, cards: 0 }, poss: 50 },
    goalsLog: [],
    my: { goals: 0, assists: 0, delta: 0, decisions: 0, successes: 0, log: [], followed: 0, timing: [] },
    formSwing: hasTrait(p, "inconsistent") ? normal(0, 0.06) : 0, physGap,
    feed: [], pending: null, half: 1, done: false, used: {}, trailed: { us: false, them: false },
    weather, sky,
    flow: 0,                                       // 경기 흐름 −1(상대) ~ +1(우리). 내 선택의 성공·실패로 바뀜
    started: false, lastT: -9,
  };
  // 경기장 시뮬레이션
  m.players = pitchPlayers(state, m);
  const oppStyle = styleSim(fx.opponent.name);
  m.oppForm = fx.practice || fx.elementary ? "442" : formOfTeam(fx.opponent.name);   // 상대 포메이션 (청백전·초등부는 4-4-2)
  m.gkStyle = CAL.gkStyle ? { us: keeperStyle(m.gk.us), them: m.fx.practice ? keeperStyle(m.gk.them) : oppKeeperStyle(fx.opponent, m.gk.them) } : { us: null, them: null };
  const S = createSim({ gkStyle: m.gkStyle, shotVar: !!CAL.shotVar, spVar: !!CAL.sp, gsOn: !!CAL.gs, players: m.players, str: { us: ours, them: theirs }, style: { us: {}, them: oppStyle }, form: { them: m.oppForm }, blocks: { us: "mid", them: oppStyle.block || "mid" }, weather });
  const D = ours - theirs;
  S.brk = { us: CAL.brk * Math.exp(-D / CAL.kb), them: CAL.brk * Math.exp(D / CAL.kb) };
  S.attackP = { us: sig(CAL.a0 + D / CAL.ka), them: sig(CAL.a0 - D / CAL.ka) };
  // 그날그날 운 (같은 전력이라도 잘 들어가는 날, 안 들어가는 날이 있음)
  S.conv = { us: CAL.cu * Math.exp(D / (D > 0 ? CAL.kcu : CAL.kcun)) * Math.exp(normal(0, CAL.luck)),
    them: CAL.ct * (CAL.ft + (1 - CAL.ft) * Math.exp(-D / (D < 0 ? CAL.kctn : CAL.kct))) * Math.exp(normal(0, CAL.luck)) };
  S.meBias = onPitch ? (p.position === "MF" ? CAL.meBiasMF : CAL.meBias) / (1 + star * 0.4) : 1;   // 잘하는 선수일수록 동료들이 더 자주 찾음
  S.noPen = {};
  Object.defineProperty(m, "sim", { value: S, enumerable: false, configurable: true, writable: true });
  m.oppBlock = oppStyle.block || "mid";
  // 세트피스 전담 키커(§107): 재시작 자리에서 내가 경기장 위에 있으면 그 공을 내가 찹니다
  const kickerFlags = state.flags?.kicker || {};
  S.pickTaker = (kind, team, spot) => {
    const k = KICKER_KIND[kind];
    if (!k || team !== "us" || !kickerFlags[k]) return null;
    const M = meOf(S);
    if (!M || !M.ri || M.stun > 0) return null;                                                     // 벤치·퇴장·넘어진 상태는 기본 키커
    if (spot && Math.hypot(M.x - spot[0], M.y - spot[1]) > KICKER_REACH) return null;              // 너무 멀면 공이 순간이동하므로 기본 키커
    return M;
  };
  m.oppTaste = fx.elementary ? null : OPP_TASTE[styleOf(fx.opponent.name).key] || null;   // 상대 성향에 따라 자주 나오는 장면
  m.recent = {}; for (const ids of recentOf(state)) for (const id of ids) m.recent[id] = (m.recent[id] || 0) + 1;   // 최근 경기에서 본 장면
  return m;
}

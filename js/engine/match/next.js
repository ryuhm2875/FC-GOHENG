// 다음 줄(next) — 사건을 해설로 바꾸고 장면을 띄움
// 경기 해설·장면 선택(match.js)에서 역할별로 나눈 모듈
import { EDGE } from "../edge.js";
import { JN_TALK, SITUATIONS, LINES, HALFTIME_TALK, HT_TALK } from "../../../data/match.js";
import { SEL_TALK, FAREWELL } from "../../../data/finale.js";
import { chance, pick, clamp } from "../../rng.js";
import { TEAM_NAME } from "../season.js";
import { SCENES } from "../../../data/scenes.js";
import { setGameState, step as simStep, HALF_T, playT, kickoffSetup, setScript, stageStart, minuteOf, meOf } from "../sim.js";
import { staffOf, LENGTH, HALF, fill, say, CAL, HT_ORDER, HT_ORDER_LINE } from "./base.js";
import { narrate, holdLine, timedEvent, swapMe, sitCat } from "./narrate.js";
import { momentCtx, canSit, sceneDist, wantSituation, CHANCE_LEAD, CHANCE_PULL, CHANCE_DFREB, CHANCE_DFCORNER, pickSituation, wantFits, wantWhy, wantPatience, makeSetPiece } from "./situation.js";
import { startMoment } from "./moment.js";
import { setTactic, endTactic, finishStaging, kickoffLines, CHUNK, FLOW_RULE, flowSay } from "./tactics.js";
import { soStart, soNext } from "./shootout.js";

export function next(state, m) {
  if (m.pending || m.done) return { kind: m.done ? "ft" : "moment", lines: [], frames: [] };
  if (m.so) return soNext(state, m);                 // 승부차기
  const S = m.sim;
  const lines = [];
  { const R = FLOW_RULE, before = m.flow || 0; let f = before;   // 경기 흐름: 지난 구간의 골·실점·슈팅과 시간
    f *= Math.pow(0.5, CHUNK / R.half);
    const ls = m._fs || m.score;                    // 저장했다 이어 하는 경기(예전 저장)는 지금 점수부터
    f += R.goalUs * Math.max(0, m.score[0] - ls[0]) - R.goalThem * Math.max(0, m.score[1] - ls[1]);
    m._fs = [...m.score];
    for (let i = m._evi ?? S.ev.length; i < S.ev.length; i++) { const e = S.ev[i]; if (e.type === "shot" && !e.me) f += e.team === "us" ? R.shot : -R.shot; }
    m._evi = S.ev.length;
    m.flow = clamp(f, -1, 1);
    flowSay(m, before, t => lines.push({ t, k: "stat", minute: m.minute, ts: S.t })); }
  S.flow = m.flow;
  if (m.record) S.rec = [];
  let cut = false;
  if (!m.started) { m.started = true; lines.push(...kickoffLines(state, m)); }
  // 경기 막판 블록 높이: 이기는 팀은 내려앉고, 지는 팀은 올라감
  { const [a, b] = m.score, late = m.minute >= 52;
    S.block.us = late && a > b ? "low" : late && a < b ? "high" : "mid";
    S.block.them = late && b > a ? "low" : late && b < a ? "high" : m.oppBlock;
    // 경기 국면 (CAL.gs 0이면 끔): 55분부터 1~2골 차면 앞선 팀은 잠그기, 뒤진 팀은 쫓아가기 (3골 차 넘게 벌어지면 승부가 기울어 그대로). 모양은 sim.js에서 4분에 걸쳐 바뀜
    const on = CAL.gs && m.minute >= 55 && Math.abs(a - b) <= 2, open = CAL.gs && m.minute >= 60 && a === b;   // 동점으로 60분을 넘기면 난타전
    setGameState(S, "us", on && a > b ? "lock" : on && a < b ? "chase" : open ? "open" : null);
    setGameState(S, "them", on && b > a ? "lock" : on && b < a ? "chase" : open ? "open" : null); }
  if (m.half2Pending) {
    m.half2Pending = false; cut = true;
    kickoffSetup(S, "them", true);
    lines.push({ t: say(LINES.secondHalf, {}), k: "whistle", minute: HALF, ts: S.t, half2: true });
    if (m.htOrder) { setTactic(m, m.htOrder, 45); lines.push({ t: HT_ORDER_LINE[m.htOrder], k: "info", minute: HALF, ts: S.t }); m.htOrder = null; }   // 하프타임 지시: 후반 처음 15분
    else if (m.htNote) { lines.push({ t: m.htNote, k: "info", minute: HALF, ts: S.t }); m.htNote = null; }   // 내가 건의한 후반 전술 (§106)
  }
  const t0 = S.t;
  let kind = "line";
  for (let guard = 0; guard < 2000; guard++) {
    const n0 = S.ev.length;
    simStep(S);
    m.minute = Math.min(LENGTH, minuteOf(S));
    for (let i = n0; i < S.ev.length; i++) lines.push(...narrate(state, m, S.ev[i]));
    if (S.t - m.lastT > 8 && S.phase === "play" && S.holder && S.holder.pos !== "GK" && !S.ball.fl && !S.script.length && !S.scur && !m.staging) lines.push(...holdLine(m));
    while (m.timed.length && m.timed[0].minute <= m.minute) lines.push(...timedEvent(state, m, m.timed.shift(), S.t));
    if (m.staging && (!m.onPitch || m.injured || m.subbedOff || !meOf(S))) {   // 장면 준비 중에 내가 다치거나 교체되면 장면 취소 (빈 대본으로 글만 남던 문제)
      m.staging = null; S.stage = null; S.pickOnly = null; S.bias = null;
      for (const p of S.P) if (p.ov?.stage) p.ov = null;
    }
    if (m.staging?.waitFn) {                                // 장면이 준비될 때까지 (굴러가는 공에 내가 먼저 닿을 때 등)
      if (m.staging.waitFn(S)) { m.staging.waitFn = null; finishStaging(state, m); kind = "moment"; break; }
      if (S.t > m.staging.waitUntil) { m.staging = null; S.pickOnly = null; for (const p of S.P) if (p.ov?.stage) p.ov = null; }   // 끝내 모양이 안 나오면 장면 없음 (문장과 다르게 보이지 않게)
      continue;
    }
    if (m.staging?.waitRecv) {                              // 동료 패스가 나에게 닿으면 장면 연출 시작
      const M = meOf(S);
      const want = m.staging.recvBy || M;
      if (m.staging.mustRecv && S.holder !== want && (S.t > m.staging.waitRecv || (!S.ball.fl && S.holder))) { m.staging = null; continue; }   // 긴 공을 상대가 먼저 따냈으면 장면 없음 (문장이 "받았다"고 말하므로)
      if (S.holder === want || S.t > m.staging.waitRecv) { m.staging.waitRecv = 0; stageStart(S, m.staging.hint); }
      continue;
    }
    if (m.staging) { if (!S.stage) { finishStaging(state, m); kind = "moment"; break; } continue; }
    if (m.tactic && S.t > m.tactic.until) endTactic(m);
    // 경기 막판 뒤지고 내가 공을 잡았을 때: 마지막 기회를 잡는 장면 (한 경기 한 번, §93)
    if (m.myPos !== "DF" && m.onPitch && !m.injured && !m.subbedOff && !m.used.fwLast && m.minute >= 62 && m.score[0] < m.score[1] && S.phase === "play" && !S.ball.fl && !S.script.length && !S.scur && !S.stage && playT(S) < (m.half === 1 ? HALF_T : 2 * HALF_T) - 7) {
      const M = meOf(S), sit = SITUATIONS.find(x => x.id === "fw_last");
      if (M && S.holder === M && sit && canSit(state, m, sit) && sceneDist(m, sit) <= 14) {
        m.used.fwLast = true;
        if (chance(0.6)) { m.momentQ.unshift(m.minute); m.want = null; startMoment(state, m, sit, { cat: "recv", poss: "us", holder: M }, lines, S.t); continue; }
      }
    }
    // 경기 막판 앞서고 내가 공을 잡았을 때: 코너 플래그 쪽으로 몰고 가 시간을 끄는 장면 (한 경기 한 번, §93)
    if (m.myPos !== "DF" && m.onPitch && !m.injured && !m.subbedOff && !m.used.fwCorner && m.minute >= 58 && m.score[0] > m.score[1] && S.phase === "play" && !S.ball.fl && !S.script.length && !S.scur && !S.stage && playT(S) < (m.half === 1 ? HALF_T : 2 * HALF_T) - 7) {
      const M = meOf(S), sit = SITUATIONS.find(x => x.id === "fw_corner_flag");
      if (M && S.holder === M && sit && canSit(state, m, sit) && sceneDist(m, sit) <= 11) {
        m.used.fwCorner = true;
        if (chance(0.5)) { m.momentQ.unshift(m.minute); m.want = null; startMoment(state, m, sit, { cat: "recv", poss: "us", holder: M }, lines, S.t); continue; }
      }
    }
    // 수비수: 우리 코너킥을 얻으면 (한 경기 한 번, edge.js dfCorner) 박스로 올라가는 장면. 내가 그 코너를 차는 날은 빼 (§107)
    if (m.myPos === "DF" && m.onPitch && meOf(S) && !m.injured && !m.subbedOff && !m.used.dfCorner && S.restart?.kind === "corner" && S.restart.team === "us" && S.restart.taker !== meOf(S) && !S.restart.hold && S.restart.ready && !S.script.length && !S.scur && playT(S) < (m.half === 1 ? HALF_T : 2 * HALF_T) - 7) {
      m.used.dfCorner = true;
      const sit = SITUATIONS.find(x => x.id === "df_corner_attack");
      if (sit && chance(EDGE.dfCorner)) { m.momentQ.unshift(m.minute); m.want = null; startMoment(state, m, sit, { cat: "set:corner", poss: "us", set: S.restart }, lines, S.t); continue; }
    }
    // 빼앗은 공이 나에게 오면 바로 이어지는 장면 (2초 안에)
    if (m.chainSit && !S.script.length && !S.scur) {
      const Mc = meOf(S);
      if (S.t - m.chainSit.t > 9 || !m.onPitch || S.phase !== "play") m.chainSit = null;
      else if (Mc && S.holder === Mc && !S.ball.fl) {
        const sit = SITUATIONS.find(x => x.id === m.chainSit.id); m.chainSit = null;
        if (sit && playT(S) < (m.half === 1 ? HALF_T : 2 * HALF_T) - 7 && sceneDist(m, sit) <= 15) { m.momentQ.unshift(m.minute); startMoment(state, m, sit, { cat: "turn", poss: "us", holder: Mc }, lines, S.t); continue; }   // 이어지는 장면도 그 장면 자리(15m 안)에서만
      }
    }
    // 내 순간: 정해 둔 때가 되면 공이나 상황이 나에게 오기를 기다림 (그동안 동료들이 나를 더 찾음)
    const halfEnd = m.half === 1 ? HALF_T : 2 * HALF_T;
    // 드물게 오는 순간(세트피스, 막힌 슈팅에서 흘러나온 공)은 기다리지 않고 바로 잡음. 다음 장면 차례가 4분 안이면 앞당겨서 (페널티킥은 15분 안이면 늘)
    // (그 순간이 지나면 다시 오지 않으므로, 차례를 기다리거나 미리 고른 장면을 고집하면 이런 장면이 거의 안 나왔음)
    if (m.onPitch && !m.injured && !m.subbedOff && m.momentQ.length && m.minute >= m.momentQ[0] - (S.restart?.kind === "pk" ? 15 : CHANCE_LEAD) && S.t >= (m.nextOk || 0) && playT(S) < halfEnd - 7
      && !S.script.length && !S.scur && S.ev.length > n0 && S.ev.slice(n0).some(e => e.type === "setup" || e.type === "shotEnd")) {
      const ctx = momentCtx(state, m, S.ev.slice(n0));
      if (ctx && (ctx.rebound || ctx.cat.includes(":")) && (m.minute >= m.momentQ[0] || ctx.cat === "set:pk" || chance(CHANCE_PULL) && !(m.myPos === "DF" && ctx.cat === "set:corner"))
        && chance(ctx.rebound && ctx.poss === "them" ? CHANCE_DFREB : ctx.cat === "defset:corner" ? CHANCE_DFCORNER : 1)) {   // 상대 코너킥·우리 박스 혼전은 자주 생겨서 일부만 (다 잡으면 수비수 장면의 5%씩)
        const sit = pickSituation(state, m, ctx, ctx.rebound ? s => !!SCENES[s.id]?.after || SCENES[s.id]?.from === "loose" : null);
        if (sit) { m.want = null; startMoment(state, m, sit, ctx, lines, S.t); continue; }
      }
    }
    const due = m.onPitch && !m.injured && !m.subbedOff && m.momentQ.length && m.minute >= m.momentQ[0] && S.t >= (m.nextOk || 0)
      && playT(S) < halfEnd - 7;                                   // 휘슬 직전(2분 20초)에는 새 장면을 시작하지 않음 (크로스·침투처럼 긴 결과도 경기장에서 다 이어지도록)
    if (due && !S.script.length && !S.scur) {
      if (!m.want) { const w = wantSituation(state, m); m.want = w ? { sit: w, cat: sitCat(w), t0: m.minute } : null; }
      const mateLure = SCENES[m.want?.sit.id]?.lure && SCENES[m.want.sit.id].holder === "mate";   // 동료가 공을 끌고 가야 하는 장면: 공이 나에게 일찍 오지 않게
      S.bias = { me: mateLure ? 1 : 3, planPos: !mateLure && m.want && (m.want.sit.poss || "us") === "us" && m.want.sit.zone === "att" ? state.player.position : null,
        defSide: m.want?.sit.poss === "them",
        them: m.want?.sit.poss === "them" && m.minute - m.want.t0 >= 1.5,
        lure: SCENES[m.want?.sit.id]?.lure || null, lureTeam: m.want?.sit.poss === "them" ? "them" : "us", lureSide: !!SCENES[m.want?.sit.id]?.lureSide };   // 기다리는 장면 모양을 만드는 공격 패턴          // 내 수비 장면을 오래 기다리면 상대가 조금 더 적극적으로 올라옴
      let ctx = momentCtx(state, m, S.ev.slice(n0));
      // 미드필더: 공이 우리 진영 깊은 곳(x34 안)이면 중원으로 나올 때까지 기다림 (수비·뒤로 돌리기 장면만 나오지 않게). 5분 넘게 기다리면 허용
      const backlog = m.momentQ.length >= 2 && m.minute >= m.momentQ[1];        // 밀린 장면이 쌓였으면 깊은 곳에서도
      if (ctx && m.myPos === "MF" && !ctx.cat.includes(":") && S.ball.x < 34 && m.want && m.minute - m.want.t0 < 5 && m.minute < 63 && !backlog) ctx = null;
      let sit = null;
      if (m.dbgWant && m.want && ctx) { const id = m.want.sit.id, d = (m.wdbg ||= {})[id] ||= {}; const k = wantWhy(m, m.want, ctx); d[k] = (d[k] || 0) + 1; }   // 개발용: 기다리는 장면이 어디서 막히는지 (tools/dev/variety-audit.mjs WHY=1). 상황이 아예 없을 때는 세지 않음
      if (ctx && m.want && wantFits(m, m.want, ctx)) sit = m.want.sit;
      else if (ctx && (!m.want || m.minute - m.want.t0 >= wantPatience(m, m.want, ctx))) sit = pickSituation(state, m, ctx);   // 오래 안 맞으면 지금 상황에 맞는 장면으로
      if (sit) { m.want = null; startMoment(state, m, sit, ctx, lines, S.t); }
      else if (m.want?.cat.includes(":") && m.minute - m.want.t0 >= 1.5) makeSetPiece(m, m.want);
    } else if (S.bias && !due) S.bias = null;
    const end = m.half === 1 ? HALF_T : 2 * HALF_T;
    const busy = S.ball.fl || S.shot || S.script.length || S.scur || m.staging;
    if (playT(S) >= end && !busy) { kind = m.half === 1 ? "ht" : "ft"; break; }
    if (playT(S) >= end + (S.script.length || S.scur ? 20 : 6)) { kind = m.half === 1 ? "ht" : "ft"; flushScript(m, lines); break; }   // 안전장치: 끝나지 않은 장면 결과는 휘슬 전에 마저 적음
    if (S.t - t0 >= CHUNK && !m.staging && !S.scur) break;
  }
  const min = m.minute;
  const L = (t, k = "info", extra = {}) => lines.push({ t, k, minute: min, ts: S.t, ...extra });
  if (kind === "moment") { m.nextOk = S.t + (m.myPos === "MF" ? 1.5 : 3); }   // 미드필더는 선택 상황이 많아 간격을 짧게
  if (kind === "ht") {
    m.half = 2; m.half2Pending = true; m.minute = HALF;
    const [a, b] = m.score;
    const mood = a > b ? "winning" : a === b ? "drawing" : "losing";
    L(`전반 종료. ${m.fx.usName || TEAM_NAME} ${a} : ${b} ${m.fx.opponent.name}`, "whistle", { poss: null, htWhistle: true });
    L(statLine(m), "stat");
    const htSay = m.fx.finale === "farewell" ? FAREWELL.half : pick(m.fx.jn ? JN_TALK.team[mood] : m.fx.sel ? SEL_TALK.team[mood] : HALFTIME_TALK[mood].filter(t => m.gkStyle?.them !== "aerial" || !t.includes("높은 공에 약하다")));   // 공중볼에 강한 골키퍼라고 소개해 놓고 반대로 말하지 않게
      // §141
    L(`${staffOf(m, "coach")}: "${htSay}"`, "coach");
    m.htOrder = HT_ORDER[htSay] || null;
    // 전반 내 경기 평가 → 라커룸에서 따로 하는 이야기. 전반이 많이 아쉬우면 교체
    if (m.status === "start" && m.onPitch && !m.injured) {
      const d1 = m.my.delta, dec = m.my.decisions, suc = m.my.successes;
      const poor = dec >= 2 && (d1 <= -0.35 || (suc === 0 && d1 < -0.1));
      const good = d1 >= 0.6 || m.my.goals > 0 || m.my.assists > 0;
      const rep = m.bench?.find(b => !m.lineup.some(l => l.name === b.name));
      const off = poor && rep && chance((m.fx.ko ? 0.35 : 0.6) * (m.star >= 1 ? 0.5 : 1));
      const md = off ? "off" : good ? "praise" : poor ? "scold" : "calm";
      const T = HT_TALK[md];
      m.htTalk = { mood: md, text: fill(pick(m.fx.jn ? JN_TALK.halftime[md] : m.fx.sel ? SEL_TALK.halftime[md] : T.text), { me: state.player.name.length === 3 ? state.player.name.slice(1) : state.player.name }), choices: T.choices };
      if (off) {
        m.onPitch = false; m.subbedOff = { minute: HALF };
        m.lineup.push({ name: rep.name, number: rep.number, pos: m.myPos });
        swapMe(m, rep, false);
        L(fill("교체: {me|이/가} 나오고 {r|이/가} 들어간다. 전반의 아쉬움을 안고 벤치로 걸어 나간다.", { me: m.me, r: rep.name }), "me-bad",
          { injuredOff: { name: rep.name, number: rep.number } });
      }
    }
  }
  if (kind === "ft") {
    m.minute = LENGTH;
    L(say(LINES.fulltime, {}), "whistle", { poss: null });
    L(statLine(m), "stat");
    if (m.fx.finale === "farewell") L(pick(FAREWELL.end), "info");   // 고흥FC 마지막 경기 (§141)
    if (m.fx.ko && m.score[0] === m.score[1]) { soStart(state, m, L); kind = "line"; }   // 토너먼트 무승부: 경기장에서 승부차기
    else m.done = true;
  }
  for (const l of lines) if (l.flow == null) l.flow = Math.round(m.flow * 100) / 100;   // 화면 흐름 막대: 그 줄이 나올 때의 흐름
  m.feed.push(...lines);
  const frames = m.record ? S.rec : [];
  if (m.record) S.rec = [];
  return { kind, lines, frames, cut };
}

// 전반·후반 종료 휘슬이 장면 결과보다 먼저 울릴 때: 남은 중계 문장을 휘슬 전에 내보내고 대본은 버림 (후반 킥오프 뒤에 나오지 않게)
function flushScript(m, lines) {
  const S = m.sim;
  for (const st of S.script) if (st.do === "emit") for (const l of st.lines) lines.push({ ...l, minute: Math.min(LENGTH, m.minute), ts: S.t });
  setScript(S, []);
  m.lastT = S.t;
}

// 점유율은 경기장에서 실제로 공을 가진 시간으로
export function possShare(m) {
  const S = m.sim, a = S?.possT.us || 0, b = S?.possT.them || 0;
  return a + b > 1 ? Math.round(clamp(a / (a + b) * 100, 22, 78)) : 50;
}
export function statLine(m) {
  m.stats.poss = possShare(m);
  const u = m.stats.us, t = m.stats.them;
  return `점유율 ${m.stats.poss}% 대 ${100 - m.stats.poss}%, 슈팅 ${u.shots} 대 ${t.shots} (유효 ${u.on} 대 ${t.on}), 코너킥 ${u.corners} 대 ${t.corners}`;
}

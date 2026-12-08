// 해설 문장 달기·분위기 문장·교체
// 경기 해설·장면 선택(match.js)에서 역할별로 나눈 모듈
import { GK_STYLE_LINE, GK_DAY, LINES, PLAYS, FINISH, RESULT, AMBIENT, ME_IN_PLAY, BREAK, PREMATCH, SIM_LINES } from "../../../data/match.js";
import { chance, pick, weighted, clamp } from "../../rng.js";
import { TEAM_NAME } from "../season.js";
import { SCENES } from "../../../data/scenes.js";
import { minuteOf, meOf } from "../sim.js";
import { staffOf, LENGTH, fill, tagFit, TAG_LABEL, CAL, myBody, myStats, myShotMul } from "./base.js";
import { chainFor } from "./situation.js";
import { INJURY_LINES } from "./finish.js";

// ── 이름 ────────────────────────────
export const mateName = (m, prefer = ["FW", "MF"]) => {
  const pool = m.lineup.filter(x => prefer.includes(x.pos));
  return pick(pool.length ? pool : m.lineup)?.name || "동료";
};
export const oppName = (m, prefer = ["FW", "MF"]) => {
  if (m.nemesisOn && m.oppPlayers.some(x => x.name === m.nemesisOn && prefer.includes(x.pos)) && chance(0.4)) return m.nemesisOn;   // 맞수 이름이 자주 나옴
  if (m.oppAce && prefer.includes(m.oppAce.pos) && m.oppPlayers.some(x => x.name === m.oppAce.name) && chance(0.35)) return m.oppAce.name;
  const pool = m.oppPlayers.filter(x => prefer.includes(x.pos));
  return pick(pool.length ? pool : m.oppPlayers).name;
};

// 골이 들어간 뒤 스코어와 흐름을 알려 주는 한 줄
export function goalNote(m, team, min, ts) {
  const [a, b] = m.score;
  const d = team === "us" ? a - b : b - a;      // 득점한 팀 기준 점수 차
  const behind = team === "us" ? m.trailed.us : m.trailed.them;
  // 골 뒤 한 줄 (같은 문장이 반복되지 않게 몇 가지 중에서 고름)
  const N = {
    tie:   [["동점골! 승부는 다시 원점이다.", "균형을 맞췄다! 이제부터 다시 시작이다."], ["동점골을 내줬다.", "다시 동점이 됐다. 아쉽다."]],
    flip:  [["역전골! 경기를 뒤집었다!", "뒤집었다! 벤치가 모두 일어섰다!"], ["역전골을 내줬다…", "경기가 뒤집혔다. 다시 따라가야 한다."]],
    first: [["선제골! 경기장 분위기가 우리 쪽으로 넘어온다.", "먼저 골문을 열었다!"], ["먼저 실점했다.", "선제골을 내줬다. 아직 시간은 많다."]],
    ahead: [["앞서 나가는 골!", "다시 앞서 간다!"], ["다시 리드를 내줬다.", "상대가 다시 앞서 나간다."]],
    more:  [["달아나는 골! 격차를 벌린다.", "한 골 더! 상대가 고개를 숙인다."], ["격차가 벌어진다.", "두 골 차 이상. 따라가기가 버거워진다."]],
    chase: [["한 골 따라붙었다!", "추격골! 아직 끝나지 않았다!"], ["상대가 한 골 따라붙었다.", "한 골 차로 좁혀졌다. 긴장해야 한다."]],
  };
  const kind = d === 0 ? "tie" : d === 1 && behind ? "flip" : d === 1 ? (a + b === 1 ? "first" : "ahead") : d >= 2 ? "more" : "chase";
  const note = pick(N[kind][team === "us" ? 0 : 1]);
  if (a < b) m.trailed.us = true;
  if (b < a) m.trailed.them = true;
  return { t: `${note} ${m.fx.usName || TEAM_NAME} ${a} : ${b} ${m.fx.opponent.name}`, k: "stat", minute: min, ts };
}

// ── 경기장 ↔ 중계 ───────────────────
// 경기장에서 일어난 사건(sim.js의 ev)을 중계 문장과 기록으로 바꿈
export const SP = (m, name, team) => (name ? m.sim.P.find(p => p.name === name && (!team || p.team === team)) : null) || null;
// 이름을 말하는 문장: 그 선수가 실제로 공 가까이 있는지 (원투처럼 둘을 같이 말할 때)
const nearBall = (m, name, d = 11) => { const p = SP(m, name); return !!p && Math.hypot(p.x - m.sim.ball.x, p.y - m.sim.ball.y) <= d; };
const ownX = (team, x) => (team === "us" ? x : 105 - x);
const PLAY_BY = Object.fromEntries(PLAYS.map(p => [p.id, p]));
// §99 현대축구 전개(인사이드 컷인·미끼 런·삼각 패스·템포 전환)가 처음 시작될 때 한 번 불는 해설 (한 경기 한 번)
const PLAN_LINE = {
  cutin:        ["측면에서 안으로 접어 들어오는 움직임. 요즘 축구의 기본이다.", "터치라인을 버리지 않고, 공을 잡은 쪽이 안쪽으로 접는다. 수비가 반으로 갈린다."],
  decoy:        ["공격수가 바깥으로 빠져 수비를 끌고, 2선이 그 빈자리로 들어간다.", "미끼가 먼저 움직인다. 수비가 따라가면 중앙이 열린다."],
  triangle:     ["측면과 하프스페이스, 박스 앞. 세 명이 만드는 작은 삼각형이다.", "짧은 삼각 패스로 수비를 안으로 빨아들인다."],
  recycleSwitch:["앞이 막히면 뒤로 한 번 물린다. 그리고 반대편으로 크게 돌린다.", "서두르지 않는다. 한 번 돌려 반대쪽 빈 측면을 연다."],
};
const FIN_KIND = { shot: "shot", head: "header", long: "long", fk: "fk", pk: "pk", chip: "chip" };
const ambFor = (m, ev) => AMBIENT.filter(a => a.ev === ev && !((m.fx.jn || m.fx.sel) && a.home) && (!a.wx || a.wx.includes(m.weather || "clear")) && (m.tplUse?.[a.t] || 0) < 2
  && m.sim.t - (m.tplT?.[a.t] ?? -99) > 40);                     // 같은 경기에서 두 번까지, 그것도 한참 떨어져서
// 문장 고르기: 같은 묶음에서 이번 경기에 덜 쓴 문장부터 (같은 문장이 되풀이되지 않게)
export function fresh(m, arr) {
  const u = (m.tplUse ||= {}), key = x => (typeof x === "string" ? x : x.t);
  const pool = arr.filter(y => (u[key(y)] || 0) < 2);              // 같은 문장은 한 경기에 두 번까지
  const use = pool.length ? pool : arr;                             // 묶음이 작아 다 썼으면 어쩔 수 없이
  let low = Infinity; for (const x of use) low = Math.min(low, u[key(x)] || 0);
  const x = pick(use.filter(y => (u[key(y)] || 0) === low));
  u[key(x)] = (u[key(x)] || 0) + 1;
  (m.tplT ||= {})[key(x)] = m.sim?.t ?? 0;
  return x;
}
// 바로 앞 줄이 이미 말한 재개 낱말(스로인·코너킥…)을 3초 안에 또 쓰지 않음 ("…걷어 냈다. 스로인." 다음 "…의 스로인.")
const RESTART_W = ["코너킥", "프리킥", "오프사이드", "스로인", "골킥"];
function echoPrev(m, t, ts) {
  const p = m.lastText;
  if (!p || ts - m.lastT >= 3 || /!/.test(t)) return false;
  return RESTART_W.some(w => p.includes(w) && t.includes(w));
}
// 분위기 문장 연결: 난수를 더 쓰지 않고(해설 선택이 경기 난수 흐름을 바꾸지 않게) 때때로 한 줄
const ambSometimes = (m, ev, n = 4) => (Math.round(m.sim.t * 10) + ev.length) % n === 0 ? ambFor(m, ev) : [];

// 선방 문장 갈래: 골키퍼가 잡았다 / 쳐 냈다
const CATCH_RE = /잡아 낸|잡아낸|잡는다|품|안았|안긴|정면/, PARRY_RE = /쳐 냈|쳐 낸|쳐냈/;
export { CATCH_RE, PARRY_RE };
// 코너킥 문장 갈래: 문장이 말하는 원인 (골키퍼 선방 / 수비 몸에 맞음 / 걷어 냄 / 아무 때나)
const cornerTag = t => (/골키퍼|손끝/.test(t) ? "save" : /몸에 맞고|발에 맞고/.test(t) ? "block" : /걷어 낸|걷어 냈/.test(t) ? "clear" : "any");
// 원투 문장: 주고 다시 받음
const INCOMING_RE = /머리|공중볼|컷백|크로스|스루|찔러|롱볼|떨군|떨궈|넘어온|날아온|연결|패스|내준|건네|받아/;   // 받은 패스를 말하는 낱말 (§132)
export const ONE_TWO = /원터치로 돌려준다|다시 받았다|돌려받았다|다시 돌아온 공/;
export function narrate(state, m, e) {
  const pick = arr => fresh(m, arr);
  const S = m.sim, out = [];
  const minute = Math.min(LENGTH, e.minute);
  const add = (t, k, extra = {}) => {
    if (!/^me/.test(k) && echoPrev(m, t, e.t)) return;      // 앞 줄이 이미 말한 재개 낱말을 되풀이하는 줄은 버림
    out.push({ t, k, minute, ts: e.t, ...extra }); m.lastT = e.t; m.lastText = t;
  };
  const quiet = () => e.t - m.lastT < 1.4;                 // 중계가 너무 잦지 않게 (작은 사건만)
  const kt = team => (team === "us" ? "us" : "them");
  const my = m.my;
  switch (e.type) {
    case "step": {
      const pl = PLAY_BY[e.play], st = pl?.steps[e.i];
      if (!st) break;
      if (st.onPass || st.onCross) {                                              // 패스 방향을 말하는 문장: 실제 패스를 보고 나서 씀 ("pass"). onCross: 실제로 크로스를 올렸을 때만 (§130)
        m.stepPend = { e, st };
        if (e.me && e.team === "us") { my.involved = (my.involved || 0) + 1; my.delta += m.myPos === "MF" ? 0.008 : 0.02; }
        break;
      }
      // §99 현대 전술 패턴이 처음 나올 때: 계획의 의도를 한 줄로만 (한 경기 한 번, 내 장면·대본 중에는 넣지 않음)
      if (e.first && !e.me && !S.scur && !S.script.length && !S.bias && !quiet() && PLAN_LINE[e.play] && tac(m, "plan-" + e.play, 1, 600)) {
        const arr = PLAN_LINE[e.play];
        add(arr[Math.floor(S.t + e.play.length) % arr.length], kt(e.team));   // 난수를 더 쓰지 않음: 해설 흐름(난수)이 달라지지 않게
        break;
      }
      const near = e.x == null || Math.abs(e.x - st.at[0]) <= 13;                 // 문장이 말하는 자리와 실제 공 자리가 맞을 때만
      const tx = st.t.filter(t => (!/\{b[|}]/.test(t) || (e.b && e.b !== e.a)) && !(/\{b[|}]/.test(t) && !nearBall(m, e.b)) && !(/길게/.test(t) && e.d != null && e.d < 24) && !(/짧게|원터치/.test(t) && e.d != null && e.d > 26) && !(/머리|공중볼/.test(t) && e.air === false) && !(/찔러|수비 뒤로|뒷공간/.test(t) && e.deep === false)
        && !((e.first && e.i > 0 || e.carried && !st.same) && INCOMING_RE.test(t)));   // §132: 공격이 중간 단계부터 시작됐거나(공을 주웠거나 따냄), 패스 없이 그 자리까지 몰고 왔으면 '방금 받은 패스'를 말하는 문장은 쓰지 않음   // 짧은 패스에 '길게', 긴 패스에 '짧게', 땅볼에 '머리로'라고 하지 않음
      if (e.me && e.team === "us") {
        my.involved = (my.involved || 0) + 1; my.delta += m.myPos === "MF" ? 0.008 : 0.02;
        if (S.bias?.me) break;                                                   // 곧 내 장면이 이어지면 따로 적지 않음
        if (tx.length && near) add(fill(pick(tx), { a: e.a, b: e.b }), "me-auto");
        else if (!quiet()) add(fill(pick(ME_IN_PLAY.build), { me: m.me }), "me-auto");
        break;
      }
      if (!tx.length || !near || quiet() || !chance(e.first ? 0.55 : 0.85)) break;
      add(fill(pick(tx), { a: e.a, b: e.b }), kt(e.team));
      break;
    }
    case "recv":
      if (e.me) my.involved = (my.involved || 0) + 1;
      // 수비수인 내가 빌드업에서 이어 준 패스 (한 경기 최대 +0.3)
      if (m.myPos === "DF" && e.team === "us" && e.from === m.me && (my.buildCredit || 0) < 0.3) { my.buildCredit = (my.buildCredit || 0) + 0.015; my.delta += 0.015; }
      if (m.switchPend && m.switchPend.to === e.p && e.t - m.switchPend.t < 4) {
        const sp = m.switchPend; m.switchPend = null;
        if (!quiet() && chance(0.65) && tac(m, "switch", 3, 15)) { add(fill(pick(SIM_LINES.switch), { a: sp.from, b: e.p }), e.me ? "me-auto" : kt(e.team)); break; }
      }
      if (e.overlap && !quiet() && e.ax > 55) { add(fill(pick(SIM_LINES.overlap), { a: e.p }), e.me ? "me-auto" : kt(e.team)); break; }
      // 수비 뒤로 빠져나가 받음 (상대 진영에서만, 너무 잦지 않게)
      if (e.behind && ownX(e.team, e.x) > 60 && !quiet() && tac(m, "behind" + e.team, 6, 8)) {
        const ch = e.chaser && chance(0.35) ? SP(m, e.chaser) : null;
        if (ch && Math.hypot(ch.x - e.x, ch.y - e.y) < 6) add(fill(pick(SIM_LINES.chase), { d: e.chaser }), kt(e.team));
        else add(fill(pick(SIM_LINES.behind), { a: e.from, b: e.p }), e.me ? "me-auto" : kt(e.team));
      }
      break;
    case "gkOut":
      if (!quiet() && tac(m, "gkOut", 8, 6)) add(fill(pick(SIM_LINES.gkOut), { gk: e.gk }), kt(e.team));
      break;
    case "roundGK":
      if (e.me) { my.delta += 0.05; my.involved = (my.involved || 0) + 1; }
      add(fill(pick(SIM_LINES.roundGK), { a: e.by }), e.me ? "me-auto" : kt(e.team));
      break;
    case "boxRun":
      if (!quiet() && chance(0.6) && tac(m, "boxRun", 5, 10)) add(fill(pick(SIM_LINES.boxRun), { a: e.by, n: e.n }), e.me ? "me-auto" : kt(e.team));
      break;
    case "spKind": {   // 세트피스 갈래 (코너킥 니어·짧게·박스 바깥, 롱스로). 차는 선수 이름만 (받는 선수는 멀리 있을 때가 많음)
      const pool = SIM_LINES["sp_" + e.k];
      if (pool && tac(m, "sp" + e.k, 3, 20)) add(fill(pick(pool), { a: e.a }), e.me ? "me-auto" : kt(e.team));
      break;
    }
    case "lockOn": case "chaseOn": case "surgeOn": case "openOn": {
      const pool = SIM_LINES[e.type + (e.team === "us" ? "Us" : "Them")];
      if (pool && !quiet() && tac(m, e.type + e.team, 2, 60)) add(pick(pool), kt(e.team));   // 이름을 넣지 않음: 올라간 측면 수비는 공과 멀리 있을 때가 많음
      break;
    }
    case "lineHigh": case "sitDeep": case "gegen": case "counterGo": case "keepLong": case "boxLoad": case "longBall": {
      const pool = SIM_LINES[e.type + (e.team === "us" ? "Us" : "Them")];
      if (pool && !quiet() && tac(m, e.type + e.team, e.type === "gegen" || e.type === "longBall" ? 3 : e.type === "counterGo" ? 4 : 2, e.type === "gegen" || e.type === "longBall" ? 40 : e.type === "counterGo" ? 20 : 90))
        add(fill(pick(pool), { a: e.a || e.by, b: e.b || e.to }), e.by === m.me ? "me-auto" : kt(e.team));
      break;
    }
    case "build":
      if (!quiet() && chance(0.55) && tac(m, "build" + e.team, 2, 30)) add(fill(pick(e.team === "us" ? SIM_LINES.buildUs : SIM_LINES.buildThem), { a: e.by }), kt(e.team));
      break;
    case "intercept": case "tackle": {
      const atk = e.team === "us" ? "them" : "us";
      const ax = ownX(atk, S.ball.x);
      if (e.me) {
        my.delta += m.myPos === "DF" ? 0.24 * CAL.dfk : 0.2; my.stops = (my.stops || 0) + 1; my.involved = (my.involved || 0) + 1;
        if (!m.chainSit && m.onPitch && meOf(S) && (my.chained || 0) < 3 && chance(m.myPos === "MF" ? 0.35 : m.myPos === "DF" ? 0.12 : 0)) { m.chainSit = { id: chainFor(m), t: S.t }; my.chained = (my.chained || 0) + 1; }   // 빼앗자마자 내 판단
        add(fill(pick(e.out ? ME_IN_PLAY.stopOut : ME_IN_PLAY.stop.slice(0, 2)), { me: m.me }), "me-auto");
      } else if (e.victimMe) {
        my.delta -= e.out ? 0.02 : 0.04;
        add(fill(pick(e.out ? BREAK.tackleOut : e.loose ? BREAK.tackleLoose : BREAK.tackle), { d: e.by, a: m.me }), "them");
      } else if (e.silent) {                                                        // 내 장면 결과로 끊긴 패스: 결과 문장이 말함
      } else if (ax > 58 && !quiet()) {
        if (e.type === "intercept") {
          const amb = e.team === "us" ? ambSometimes(m, "interceptUs") : [];
          add(amb.length ? fill(pick(amb).t, {}) : fill(pick(e.out ? BREAK.cutOut : BREAK.intercept), { d: e.by, a: e.from, r: e.r }), kt(e.team), amb.length ? { amb: true } : {});
        } else {
          const amb = e.team === "us" && e.victim ? ambSometimes(m, "tackleUs") : [];
          add(amb.length ? fill(pick(amb).t, { o: e.victim, a: e.victim }) : fill(pick(e.out ? BREAK.tackleOut : e.loose ? BREAK.tackleLoose : BREAK.tackle), { d: e.by, a: e.victim }), kt(e.team), amb.length ? { amb: true } : {});
        }
      }
      break;
    }
    case "crossBlock": {                                                          // 측면 크로스가 바로 앞 수비 발에 맞음 (§90). 코너킥이면 코너킥 문장이 이어 말함
      if (e.me) { my.delta += 0.1 * (m.myPos === "DF" ? CAL.dfk : 1); my.stops = (my.stops || 0) + 1; my.involved = (my.involved || 0) + 1; add(fill(pick(ME_IN_PLAY.crossBlock), { me: m.me }), "me-auto"); }
      else if (e.fromMe) add(fill(pick(BREAK.crossBlockMe), { d: e.by }), "them");
      else if (!quiet() && chance(0.6)) add(fill(pick(BREAK.crossBlock), { d: e.by, a: e.from }), kt(e.team));
      break;
    }
    case "header": {
      if (e.me) { my.delta += 0.15 * (m.myPos === "DF" ? CAL.dfk : 1); my.stops = (my.stops || 0) + 1; add(fill(pick(SIM_LINES.headClear), { d: m.me }), "me-auto"); break; }
      const atk = e.team === "us" ? "them" : "us";
      if (ownX(atk, S.ball.x) > 84 && !quiet() && chance(0.6)) add(fill(pick(SIM_LINES.headClear), { d: e.by }), kt(e.team));
      break;
    }
    case "claim": {
      const amb = e.team === "us" && chance(0.4) ? ambFor(m, "claimUs") : [];
      add(amb.length ? fill(pick(amb).t, { gk: e.by }) : fill(pick(BREAK.claim), { gk: e.by }), kt(e.team), amb.length ? { amb: true } : {});
      break;
    }
    case "beat": {
      if (e.me) { my.delta += 0.03; my.involved = (my.involved || 0) + 1; }
      if ((e.me || ownX(e.team, S.ball.x) > 62) && !quiet() && e.t - (m.beatT ?? -9) > 5 && chance(e.me ? 0.8 : 0.45)) { m.beatT = e.t; add(fill(pick(SIM_LINES.beat), { a: e.by, d: e.victim }), e.me ? "me-auto" : kt(e.team)); }
      break;
    }
    case "foul": {
      const victim = e.team === "us" ? "them" : "us";
      if (e.me) my.delta -= e.card ? 0.15 : 0.05;
      if (e.card) {
        m.stats[e.team].cards++;
        if (e.team === "us" && !e.me) (m.cardsUs ||= []).push(e.by);
        const amb = AMBIENT.filter(a => a.card === e.team);
        add(fill(pick(amb).t, { o: e.by, a: e.by }), "card");
      }
      if (e.pen) { add(victim === "us" ? fill(PLAY_BY.penalty.steps[0].t[0], { a: e.victim }) : fill(pick(SIM_LINES.pkThem), { d: e.by }), kt(victim)); break; }
      const vx = ownX(victim, S.ball.x);
      if (vx > 70 && Math.abs(S.ball.y - 34) < 20) add(pick(victim === "us" ? SIM_LINES.fkUs : SIM_LINES.fkThem), kt(victim));
      else if (!e.card && !quiet() && chance(0.5)) {
        const amb = victim === "us" && chance(0.25) ? ambFor(m, "foulOnUs") : [];
        add(amb.length ? fill(pick(amb).t, { a: e.victim, o: e.by }) : fill(pick(SIM_LINES.foul), { d: e.by, v: e.victim }), "info", amb.length ? { amb: true } : {});
      }
      break;
    }
    case "offside": {
      if (e.me) my.delta -= 0.05;
      add(chance(0.25) ? ambFor(m, "offside")[0]?.t || "오프사이드." : fill(pick(BREAK.offside), { r: e.r }), "info");
      break;
    }
    case "out": {
      if (e.kind === "corner") {
        m.stats[e.team].corners++;
        const all = e.team === "us" ? SIM_LINES.cornerUs : SIM_LINES.cornerThem, pool = all.filter(t => ["any", e.cause].includes(cornerTag(t)));
        add(pick(pool.length ? pool : all), kt(e.team)); break;
      }
      if (e.shot || quiet()) break;
      if (e.kind === "throw" && (S.scur || S.script.length)) break;               // 내 장면 결과로 나간 공은 결과 문장이 이미 말함
      if (e.kind === "throw") {
        const amb = e.byTeam === "us" && S.lastClear ? ambFor(m, "clearOut") : e.byTeam === "them" && e.team === "us" ? ambFor(m, "themOut") : [];
        if (amb.length && chance(0.35)) add(fill(pick(amb).t, { a: e.by, o: e.by }), kt(e.byTeam), { amb: true });
        else if (chance(0.06)) { const far = ambFor(m, "outFar"); if (far.length) add(pick(far).t, "info"); }
      } else if (e.kind === "goalkick" && e.by && !S.lastClear && chance(0.5)) add(fill(pick(BREAK.out), { a: e.by }), kt(e.byTeam));   // 걷어 낸 공은 '패스가 길었다'가 아님
      break;
    }
    case "setup": {
      if (e.kind === "corner") add(fill(pick(e.team === "us" ? SIM_LINES.cornerTake : SIM_LINES.cornerTakeThem), { a: e.taker }), kt(e.team));
      else if (e.kind === "fk" && e.x > 70 && e.team === "us") add(fill(pick(SIM_LINES.fkTake), { a: e.taker }), "us");
      else if (e.kind === "throw" && e.team === "us" && !quiet() && chance(0.2)) { const a = ambFor(m, "throwUs"); if (a.length) add(fill(pick(a).t, { a: e.taker }), "us", { amb: true }); }
      else if (e.kind === "goalkick" && e.team === "them" && !quiet() && chance(0.15)) { const a = ambFor(m, "gkLongThem"); if (a.length) add(pick(a).t, "them", { amb: true }); }
      break;
    }
    case "clear":
      S.lastClear = true;
      if (e.me && e.x != null && e.x < 40 && m.myPos !== "FW") { my.delta += 0.16 * (m.myPos === "DF" ? CAL.dfk : 1); my.stops = (my.stops || 0) + 1; }   // 우리 진영에서 내가 걷어 낸 공 (수비 기여)
      break;
    case "pass": {
      S.lastClear = false;
      if (e.silent) break;
      const lp = m.lastPass;
      m.lastPass = { from: e.from, to: e.to, t: e.t, team: e.team };
      // "측면으로 벌린다"·"반대편으로 바꾼다": 공이 정말 옆(반대편)으로 갔을 때만. 앞으로 길게 찼으면 이 문장은 쓰지 않음
      const sp = m.stepPend; m.stepPend = null;
      if (sp && sp.e.a === e.from && sp.e.team === e.team && e.t - sp.e.t < 5) {
        const dx = e.tx - e.fx, dy = Math.abs(e.ty - e.fy);
        const wide = sp.e.play === "switch" || sp.e.play === "recycleSwitch" ? dy >= 22 && dy >= dx * 0.6 : dy >= 10 && dy >= dx * 0.8;
        const tx = sp.st.t.filter(t => (!/\{b[|}]/.test(t) || e.to !== e.from) && !(/\{b[|}]/.test(t) && e.fx != null && Math.hypot(e.tx - e.fx, e.ty - e.fy) > 12));   // 받는 선수 이름은 짧은 패스일 때만 (긴 공은 찬 순간 그 선수가 공과 멂)
        const mine = sp.e.me && e.team === "us";
        if ((sp.st.onCross ? e.kind === "cross" : wide) && tx.length && (mine ? !S.bias?.me : !quiet() && chance(sp.e.first ? 0.55 : 0.85))) {
          add(fill(pick(tx), { a: e.from, b: e.to }), mine ? "me-auto" : kt(e.team));
          break;
        }
      }
      // 원투: A→B 다음 바로 B→A
      if (lp && lp.team === e.team && lp.from === e.to && lp.to === e.from && e.t - lp.t < 3 && !quiet() && nearBall(m, e.from) && nearBall(m, e.to) && chance(0.75) && tac(m, "oneTwo", 3, 15)) { add(fill(pick(SIM_LINES.oneTwo), { a: e.to, b: e.from }), e.me || e.toMe ? "me-auto" : kt(e.team)); break; }
      // 방향 전환: 반대편으로 길게. 문장은 공이 그 선수에게 닿았을 때
      if ((e.kind === "air" || e.kind === "long") && e.fy != null && Math.abs(e.ty - e.fy) > 28) m.switchPend = { from: e.from, to: e.to, t: e.t, team: e.team };
      break;
    }
    case "shot": {
      if (e.forced) break;
      m.stats[e.team].shots++;
      const fk = FIN_KIND[e.kind] || "shot";
      if (e.me) add(fill(pick(ME_IN_PLAY[{ header: "head", fk: "fk", pk: "pk" }[fk]] || ME_IN_PLAY.shot), { me: m.me }), "me-auto");
      else add(fill(pick(FINISH[fk]), { a: e.by }), kt(e.team));
      break;
    }
    case "shotEnd": {
      if (e.forced) break;
      const team = e.team, R = RESULT[team];
      const vars = { a: e.by, gk: e.gk || (team === "us" ? m.gk.them : m.gk.us), d: e.blocker || (team === "us" ? oppName(m, ["DF"]) : mateName(m, ["DF"])) };
      if (e.result === "goal" || e.result === "save") m.stats[team].on++;
      if (e.blockerMe) { my.delta += 0.15 * (m.myPos === "DF" ? CAL.dfk : 1); my.stops = (my.stops || 0) + 1; }
      if (e.result === "goal") {
        team === "us" ? m.score[0]++ : m.score[1]++;
        const ast = e.kind === "long" || e.kind === "fk" || e.kind === "pk" ? null : e.assist;
        m.goalsLog.push({ team, name: e.by, minute, assist: ast, me: team === "us" && e.me, myAssist: team === "us" && !!ast && e.assistMe });
        if (team === "us" && e.me) { my.goals++; my.delta += 0.85; }
        if (team === "us" && ast && e.assistMe) { my.assists++; my.delta += 0.45; }
        add(fill(pick(R.goal), vars), e.me && team === "us" ? "goal-me" : team === "us" ? "goal-us" : "goal-them", { score: [...m.score] });
        out.push(goalNote(m, team, minute, e.t));
      } else {
        // 중거리 슈팅이 골문과 먼 자리(또는 옆으로 넓은 자리)에서 막혔으면: 몸을 던진 수비가 아니라 몸에 맞고 굴절된 것 (경기장 자리와 문장 일치)
        const gx = team === "us" ? 105 : 0;
        const farBlock = e.result === "block" && (Math.abs(S.ball.x - gx) > 28 || Math.abs(S.ball.y - 34) > 12);
        let pool = farBlock ? (R.block_far || R.block) : (R[e.result] || R.save);
        const sty = e.result === "save" && e.style ? GK_STYLE_LINE[e.style] : null;          // §132 골키퍼 성향이 드러나는 선방
        const styT = sty && ((e.style === "sweeper" && e.one) || (e.style === "reflex" && e.miss === "feet") || (e.style === "aerial" && e.kind === "head") || (e.style === "steady" && e.kind === "long" && e.miss === "catch")) ? sty[e.miss === "catch" ? "catch" : "parry"] : null;
        if (e.miss && R[`${e.result}_${e.miss}`]) pool = R[`${e.result}_${e.miss}`];          // §132 어떻게 안 들어갔는지 (경기장 궤적과 같은 값)
        else if (e.result === "save" && e.save) { const f = pool.filter(t => e.save === "catch" ? !PARRY_RE.test(t) : !CATCH_RE.test(t)); if (f.length) pool = f; }
        const amb = team === "them" && e.result === "save" ? ambSometimes(m, "saveUs") : [];
        add(amb.length ? fill(pick(amb).t, vars) : fill(pick(styT && chance(0.6) ? styT : pool), vars), kt(team), amb.length ? { amb: true } : {});
        if (e.result === "save" && e.style) {                                                // 선방이 세 번 쌓이면 '오늘 그 골키퍼의 날'
          const sv = (m.gkSaves ||= { us: 0, them: 0 }); sv[team]++;
          if (sv[team] === 3 && !quiet()) add(fill(pick(GK_DAY[team]), vars), kt(team));
        }
      }
      break;
    }
    case "lines": for (const l of e.lines) out.push({ ...l, minute, ts: e.t }); m.lastT = e.t; if (e.lines.length) m.lastText = e.lines[e.lines.length - 1].t; break;
    default: break;
  }
  return out;
}

// 전술 문장 횟수 제한: 같은 종류는 한 경기 max번까지, gap초(시뮬레이션) 넘게 떨어져서
function tac(m, key, max, gap) {
  const r = ((m.tacUse ||= {})[key] ||= { n: 0, t: -99 });
  if (r.n >= max || m.sim.t - r.t < gap) return false;
  r.n++; r.t = m.sim.t; return true;
}
// 해설이 한참 없을 때: 지금 공 가진 선수와 자리를 짧게 (경기 시간 2분 40초쯤 조용하면)
export function holdLine(m) {
  const S = m.sim, H = S.holder, x = ownX(H.team, H.x);
  const zone = x < 35 ? "def" : x < 70 ? "mid" : "att";
  const pool = SIM_LINES.hold[`${H.team}_${zone}`];
  const u = m.tplUse || {}, left = pool.filter(t => (u[t] || 0) < 2);
  if (!left.length) return [];                     // 이 자리 문장을 다 두 번씩 썼으면 같은 문장을 세 번 쓰지 않고 넘어감
  m.lastT = S.t;
  const t = fill(fresh(m, left), { a: H.name });
  m.lastText = t;
  return [{ t, k: H.me ? "me-auto" : H.team, minute: Math.min(LENGTH, minuteOf(S)), ts: S.t }];
}

// 시간에 맞춰 일어나는 일: 분위기 문장, 교체 투입, 부상
export function timedEvent(state, m, ev, ts) {
  const S = m.sim, min = Math.min(LENGTH, ev.minute), out = [];
  const L = (t, k = "info", extra = {}) => out.push({ t, k, minute: min, ts, ...extra });
  if (ev.type === "ambient") {
    const dead = S.phase === "dead", recycle = S.poss === "them" && S.ball.x > 60;
    const fit = AMBIENT.filter(x => !((m.fx.jn || m.fx.sel) && x.home) && (!x.ev || (x.ev === "dead" && dead) || (x.ev === "themRecycle" && recycle)) && !x.card
      && (!x.wx || x.wx.includes(m.weather || "clear")) && (!x.sky || x.sky === m.sky) && (!x.early || min < 15) && (!x.late || min >= 58) && (!x.min || min >= x.min) && !m.used[`amb${AMBIENT.indexOf(x)}`]
      && (!x.after || AMBIENT.some((y, i) => y.t.startsWith(x.after) && m.used[`amb${i}`])));
    if (!fit.length) return out;
    const a = pick(fit);
    m.used[`amb${AMBIENT.indexOf(a)}`] = true;                  // 같은 경기에서 같은 문장은 한 번만
    const av = { a: mateName(m, ["DF", "MF"]), o: oppName(m), coach: staffOf(m, "coach"), gk: m.gk.us };
    L(fill(a.t, av), "info", { amb: true });
  }
  if (ev.type === "injury" && m.onPitch && !m.injured) {
    const type = weighted([["ankle", 0.55], ["hamstring", 0.3], ["knee", 0.15]]);
    const t = INJURY_LINES[type];
    m.injured = { type, minute: min, cause: t.cause };
    m.onPitch = false;
    L(fill(pick(t.lines), { me: m.me }), "me-bad");
    L(fill("의무 트레이너가 뛰어 들어간다. {coach|이/가} 벤치에서 교체 사인을 보낸다.", { coach: staffOf(m, "coach") }), "coach");
    const rep = m.bench?.[0];
    if (rep) m.lineup.push({ name: rep.name, number: rep.number, pos: m.myPos });
    swapMe(m, rep || { name: "교체 선수", number: "" }, false);
    L(pick(t.after) + (rep ? fill(` ${rep.number}번 {r|이/가} 대신 교체 투입된다.`, { r: rep.name }) : ""), "info", { injuredOff: rep || { name: "교체 선수", number: "" } });
  }
  if (ev.type === "subIn") {
    // 경기장 위에서 내 자리에 서 있던 동료가 나간다 (화면의 점도 같은 사람)
    const same = m.lineup.filter(x => x.pos === m.myPos);
    const slotTok = m.detail ? m.sim.P.find(p => p.subSlot) : null;                 // 세부 포지션이 정해졌으면 그 자리 선수와 바뀜 (왼쪽 윙어면 왼쪽 측면)
    const outP = (slotTok && same.find(x => x.name === slotTok.name)) || same.at(-1);   // 아니면 같은 자리에서 가장 약한 선수가 나감 (명단은 능력치 순)
    if (outP) m.lineup = m.lineup.filter(x => x !== outP);
    const tok = (slotTok && outP && slotTok.name === outP.name ? slotTok : null) || (outP && m.sim.P.find(p => p.team === "us" && p.name === outP.name)) || m.sim.P.find(p => p.subSlot);
    if (tok) swapIn(state, m, tok);
    L(fill(`교체: {o|이/가} 나오고 {me|이/가} 들어간다. `, { o: outP?.name || "동료", me: m.me }) + pick(LINES.subIn), "me",
      { subIn: true, outNo: outP?.number ?? "", outName: outP?.name || "" });
    // 들어가는 순간 받는 지시. 이 지시를 따르면 성공률 +4%p
    const st = pick(PREMATCH.filter(t => t.when === "sub" && (!t.tag || tagFit(m.myPos, t.tag) >= 0.18)));
    if (st) {
      m.talk = { who: st.who, text: st.t, tag: st.tag };
      L(`${staffOf(m, st.who)}: "${st.t}"${st.tag ? ` (지시: ${TAG_LABEL[st.tag]})` : ""}`, "coach", { fast: true });
    }
  }
  return out;
}
// 경기장 위 내 점을 다른 선수에게 넘김 (부상·하프타임 교체) / 내 점으로 바꿈 (교체 투입)
export function swapMe(m, who, _me) {
  const p = meOf(m.sim); if (!p) return;
  p.me = false; p.name = who.name; p.number = who.number; p.qMul = null; p.longShot = false;
  p.st = { pass: m.ours, shoot: m.ours, drib: m.ours, def: m.ours, jump: m.ours };
  p.pace = 1; p.sta = 1; p.bod = 0;                          // 들어온 동료는 보통 몸 (§A)
}
function swapIn(state, m, tok) {
  const pl = state.player;
  tok.me = true; tok.name = pl.name; tok.number = pl.number; tok.st = myStats(pl); tok.qMul = myShotMul(state, m);
  if (CAL.phys !== 0) {                                        // 내 몸 (§A): 후반에 들어와 다리가 가벼움
    const b = { st: {} }; myBody(state, m, b);
    tok.pace = clamp(b.pace, 0.92, 1.08); tok.bod = clamp(b.bod, -20, 20); tok.sta = clamp(b.sta * 0.5, 0.4, 1.6);
  }
  tok.longShot = pl.stats.tech.shoot >= 62 && tok.pos !== "DF";
}

// ── 내 순간: 공이나 상황이 실제로 나에게 왔을 때 ──────
// 장면(SITUATIONS)의 출발 방식(data/scenes.js의 from, holder)을 경기장 상황 종류로 묶음
export function sitCat(sit) {
  const sc = SCENES[sit.id] || {}, f = sc.from;
  if (sc.holder === "mate" || sc.holder === "df") return "mate";
  if (f === "corner") return "set:corner";
  if (f === "kicker") return (sc.at?.[0]?.[0] ?? 0) > 100 ? "set:cornerKick" : "set:fkKick";
  if (f === "fk") return "set:fkShot";
  if (f === "pk") return "set:pk";
  if (f === "throw") return "set:throw";
  if (f === "oppCorner") return "defset:corner";
  if (f === "oppThrow") return "defset:throw";
  if (["oppLong", "oppCross"].includes(f)) return "defair";
  if (sit.poss === "them") return "def";
  if (["cross", "lowcross", "long"].includes(f)) return "air";
  if (["loose", "save"].includes(f)) return "loose";
  if (f === "turn") return "turn";
  return "recv";
}

// 전술·하프타임·킥오프 해설·흐름 규칙
// 경기 해설·장면 선택(match.js)에서 역할별로 나눈 모듈
import { GK_INTRO, LINES, SIGNATURE, ME_IN_PLAY, FLOW } from "../../../data/match.js";
import { SEL_OPP_INTRO, FAREWELL } from "../../../data/finale.js";
import { numberSince } from "../finale.js";
import { picketOn, PICKET } from "../../../data/events5.js";
import { pick, clamp, getPath } from "../../rng.js";
import { depthChart } from "../team.js";
import { TEAM_NAME } from "../season.js";
import { styleOf } from "../advice.js";
import { isBirthdayWeek } from "../birthday.js";
import { turnInfo } from "../calendar.js";
import { SCENES } from "../../../data/scenes.js";
import { meOf, gkOf } from "../sim.js";
import { staffOf, fill, say, choiceTag, timingOf, sig, STYLE_INTRO, meets } from "./base.js";
import { mateName, oppName, SP } from "./narrate.js";
import { pickFresh, choiceMood, nearestP } from "./situation.js";
import { prob } from "./resolve.js";

// ── 전·후반 베이스 전술 (감독 주도 → 발언권 해금형, §106) ─────────────────────────
// 경기 중 15초짜리 임시 지시(setTactic)와 따로 삽니다. 임시 지시는 keep에 그 순간 상태를 저장했다가 끝나면 되돌리므로,
// 베이스 전술을 먼저 깔아 두면 임시 지시가 끝날 때 이 상태로 돌아옵니다.
// 보정은 ±5~8% 안으로 절제 (S.scur·S.bias·S.script 진행은 건드리지 않음)
export const PRE_TACTICS = [
  { k: "steady", label: "감독님 기본 전술", short: "기본", desc: "준비한 그대로, 균형 유지" },
  { k: "press", label: "전방 압박 & 몰아치기", short: "압박", desc: "앞에서부터 압박, 공격·슈팅 조금 더" },
  { k: "compact", label: "수비 간격 & 뒷공간 역습", short: "간격", desc: "간격을 좁혀 막고, 뺏으면 뒷공간으로" },
  { k: "wide", label: "측면 넓히기", short: "측면", desc: "폭을 넓게 쓰고 크로스를 자주" },
];
export const HT_TACTICS = [
  { k: "hold", label: "그대로 유지", short: "유지", desc: "전반 흐름 그대로 간다" },
  { k: "push", label: "라인 올리고 총공세", short: "총공세", desc: "수비 라인을 올려 앞으로 밀어붙인다" },
  { k: "lock", label: "공 돌리며 잠그기", short: "잠그기", desc: "공을 돌리며 시간을 끌고, 상대에게 공을 덜 준다" },
  { k: "behind", label: "뒷공간 역습", short: "역습", desc: "내려앉아 버티다가, 뺏으면 한 번에 뒷공간으로" },
];
export const TACTIC_NAME = Object.fromEntries([...PRE_TACTICS, ...HT_TACTICS].map(t => [t.k, t.label]));
// 전술을 정했을 때 중계에 남는 한 줄 (경기 시작 / 후반 시작)
const TACTIC_LINE = {
  steady: "오늘은 감독님이 준비한 기본 전술로 간다.", press: "오늘은 앞에서부터 압박해 몰아치기로 했다.",
  compact: "오늘은 간격을 좁혀 버티다가, 뺏으면 뒷공간을 노린다.", wide: "오늘은 측면을 넓게 쓰기로 했다.",
  push: "후반은 라인을 올려 총공세로 간다.", lock: "후반은 공을 돌리면서 시간을 끌기로 했다.", behind: "후반은 내려서서 뒷공간 역습으로 간다.", hold: "후반은 전반 흐름 그대로 간다.",
};
// 발언권: 주장 완장, 또는 포지션 1순위 + 감독 신뢰 65, 또는 감독 신뢰 75
// (경기 전·하프타임 전술은 선발로 뛰는 경기에서만 열립니다)
export function tacticsVoice(state) {
  if (state.flags?.captain) return true;
  if ((state.relations?.coach ?? 0) >= 75) return true;
  return depthChart(state).rank === 1 && (state.relations?.coach ?? 0) >= 65;
}
function baseEffect(S, k) {
  if (k === "steady" || k === "hold") return;                                    // 기본·유지: 경기장 수치를 바꾸지 않음
  if (k === "press" || k === "push") { S.style.us = { ...S.style.us, press: true, counter: true }; S.attackP.us = Math.min(0.98, S.attackP.us + (k === "push" ? 0.06 : 0.05)); S.shootMul = { ...(S.shootMul || {}), us: (S.shootMul?.us ?? 1) * 1.05 }; }
  if (k === "compact") { S.style.us = { ...S.style.us, compact: true, counter: true }; S.attackP.them = S.attackP.them * 0.95; }
  if (k === "wide") { S.style.us = { ...S.style.us, cross: true, wide: true }; S.attackP.us = Math.min(0.98, S.attackP.us + 0.04); }
  if (k === "lock") { S.style.us = { ...S.style.us, keep: true, compact: true }; S.attackP.them = S.attackP.them * 0.92; }
  if (k === "behind") { S.style.us = { ...S.style.us, counter: true }; S.attackP.us = Math.min(0.98, S.attackP.us + 0.03); }
}
function endBaseTactic(m) {
  const S = m.sim, T = m.baseTactic; if (!T) return;
  S.style.us = T.keep; S.attackP = T.att; S.shootMul = T.sm || null;
  m.baseTactic = null;
}
// 전·후반 전술을 정합니다 (경기 전 / 하프타임 화면). auto: 화면 없이 자동 진행할 때(감독 신뢰 변화 없음)
export function setBaseTactic(state, m, k, { auto = false } = {}) {
  const S = m?.sim;
  if (!S || m.done) return null;
  if (m.tactic) endTactic(m);                          // 임시 지시를 먼저 걷어 내고 (베이스 상태로 돌아온 뒤)
  endBaseTactic(m);                                    // 앞서 깔아 둔 베이스도 원래대로
  m.baseTacticKey = k;
  if (k !== "steady" && k !== "hold") {
    m.baseTactic = { k, keep: { ...S.style.us }, att: { ...S.attackP }, sm: S.shootMul ? { ...S.shootMul } : null };
    baseEffect(S, k);
  }
  if (m.half2Pending) {                                 // 하프타임에 내가 건의한 후반 전술: 감독님의 정해진 하프타임 지시와 엇갈리므로 내 쪽으로 바꾼다
    m.htOrder = null;
    m.htNote = TACTIC_LINE[k] || null;
  }
  if (!auto && k === "steady" && state?.relations) state.relations.coach = clamp(state.relations.coach + 1, 0, 100);   // 감독님 뜻을 따름: 신뢰 소폭 상승
  return m.baseTacticKey;
}
// 화면 없이 경기를 굴릴 때(결과만 보기·다른 경기 자동 진행): 발언권이 있으면 감독님이 정한 전술로 시작합니다
export function autoBaseTactic(state, m) {
  if (!m || m.baseTacticKey || m.status !== "start" || !tacticsVoice(state)) return;
  const key = styleOf(m.fx.opponent.name).key;
  const pickIt = { press: "compact", long: "press", counter: "press", keep: "press", cross: "compact", rough: "wide", ace: "compact", low: "wide" }[key] || "steady";
  setBaseTactic(state, m, pickIt, { auto: true });
}
// 경기 흐름 지시: up 몰아침(슈팅·공격 시작 늘림, 압박) / calm 공 돌리기(상대 공격 시작 줄임) / wide 측면 공격
// high 라인 올리기(압박형 움직임) / behind 뺏으면 뒷공간(역습형 움직임) / compact 간격 좁히기 (하프타임 지시)
export function setTactic(m, k, dur = 15) {
  const S = m.sim;
  if (m.tactic) endTactic(m);
  m.tactic = { k, until: S.t + dur, keep: { ...S.style.us }, att: { ...S.attackP }, sm: S.shootMul ? { ...S.shootMul } : null };
  if (k === "up") { S.style.us = { ...S.style.us, press: true, counter: true }; S.attackP.us = Math.min(0.98, S.attackP.us + 0.06); S.shootMul = { ...(S.shootMul || {}), us: (S.shootMul?.us ?? 1) * 1.25 }; }
  if (k === "calm") { S.style.us = { ...S.style.us, keep: true }; S.attackP.them = S.attackP.them * 0.8; }
  if (k === "wide") { S.style.us = { ...S.style.us, cross: true, wide: true }; S.attackP.us = Math.min(0.98, S.attackP.us + 0.03); }
  if (k === "high") S.style.us = { ...S.style.us, press: true };
  if (k === "behind") S.style.us = { ...S.style.us, counter: true };
  if (k === "compact") S.style.us = { ...S.style.us, compact: true };
}
export function endTactic(m) {
  const S = m.sim, T = m.tactic; if (!T) return;
  S.style.us = T.keep; S.attackP = T.att; if (T.sm) S.shootMul = T.sm; else S.shootMul = null;
  m.tactic = null;
}
export function finishStaging(state, m) {
  const { sit, ctx, sv } = m.staging;
  m.staging = null;
  const S = m.sim;
  if (SCENES[sit.id]?.goalline) { const gk = gkOf(S, "us"); if (gk) gk.stun = 2.5; }     // 쓰러진 골키퍼는 잠깐 못 일어남
  m._sitPoss = sit.poss || "us";
  m._sitCat = ctx.cat || "";
  let noWing = false;
  if (SCENES[sit.id]?.scan) {                              // 흘려 보낼 동료: 선택지가 뜨는 순간 내 옆·뒤에 가장 가까운 동료 (멀면 흘려 보내기 선택지와 그 동료를 말하는 문장을 뺌)
    const M = meOf(S), w = M && nearestP(S, "us", M, p => !p.me && p.ri && p.pos !== "GK" && p.x <= M.x + 4);
    if (w) sv.wing = w.name;
    noWing = !w || Math.hypot(w.x - M.x, w.y - M.y) > 15;
  }
  if (SCENES[sit.id]?.even) {                              // 2 대 2: 선택지가 뜨는 순간 공 가진 상대에게 가장 가까운 다른 우리 선수가 {mate}
    const H = S.holder, M = meOf(S);
    if (H && M) { const w = nearestP(S, "us", H, p => !p.me && p.ri && p.pos !== "GK" && p.x < H.x - 1); if (w) sv.mate = w.name; }
  }
  if ((sit.poss || "us") === "us" && !SCENES[sit.id]?.down && !ctx.cat.includes(":") && sit.text.some(t => /\{opp[|}]/.test(t))) {   // 장면 문장의 {opp}: 선택지가 뜨는 순간 멀어졌으면 나에게 가장 가까운 상대로 ("센터백"이면 수비수 중에서)
    const M = meOf(S), cur = SP(m, sv.opp, "them"), cb = sit.text.some(t => /센터백/.test(t));
    if (M && (!cur || Math.hypot(cur.x - M.x, cur.y - M.y) > 9)) { const o = nearestP(S, "them", M, p => p.ri && p.pos !== "GK" && (!cb || p.pos === "DF")); if (o && Math.hypot(o.x - M.x, o.y - M.y) < 9) sv.opp = o.name; }
  }
  const list = sit.choices.filter(c => meets(state, c.requires) && !(noWing && /흘려/.test(c.label))).map(c => (c.requires ? { ...c, signature: true } : c));
  const sig = SIGNATURE[sit.id];
  if (sig && Object.entries(sig.requires).every(([k, v]) => getPath(state.player.stats, k) >= v)) list.push({ ...sig, signature: true });
  // 선택지 글자에 {mate} 같은 자리 표시가 남지 않게 (경기 장면 선택지는 따로 채우지 않으므로 안전장치)
  const lab = t => /\{/.test(t) ? fill(t, { mate: mateName(m), opp: oppName(m), gk: m.gk.us, ogk: m.gk.them }) : t;
  // 경기 상황에 따라 보이는 선택지 이름만 바뀜 (c.by[상황][0]). 엔진은 늘 원래 이름(c.label)을 읽으므로 화면 동작·타이밍은 그대로
  const ck = choiceMood(m);
  const choices = list.map(c => { const p = prob(state, m, c); return { label: lab(c.by?.[ck]?.[0] || c.label), p, signature: !!c.signature,
    level: p >= 0.65 ? "높음" : p >= 0.4 ? "보통" : "낮음", timing: timingOf(c), follow: !!(m.talk?.tag && choiceTag(c) === m.talk.tag) }; });
  const evIn = sec => S.ev.filter(e => e.t >= S.t - sec);
  const cornerOk = t => !/코너킥 뒤/.test(t) || ((evIn(15).some(e => (e.type === "out" || e.type === "restart") && e.kind === "corner") || ctx.cat.includes("corner"))
    && evIn(8).some(e => ["clear", "header"].includes(e.type) || (e.type === "shotEnd" && e.result === "block")));   // "코너킥 뒤 걷혀 나온 공"은 실제로 코너킥 뒤 걷어 냈을 때만
  const texts = sit.text.filter(t => (!noWing || !/\{wing/.test(t)) && cornerOk(t));
  m.pending = { sit, list, ck, vars: sv, text: fill(pickFresh("s:" + sit.id, texts.length ? texts : sit.text), sv), choices, ball: [S.ball.x, S.ball.y], ctx };
}

// 경기 시작 줄
export function kickoffLines(state, m) {
  const out = [], L = (t, k = "info", extra = {}) => out.push({ t, k, minute: 0, ts: m.sim.t, ...extra });
  const intro = STYLE_INTRO[styleOf(m.fx.opponent.name).key];
  if (m.fx.sel && SEL_OPP_INTRO[m.fx.finale]) L(`오늘 상대 · ${m.fx.opponent.name} — ${SEL_OPP_INTRO[m.fx.finale]}.`, "info");   // 소집 경기·예비 고1 (§141)
  else if (intro && !m.fx.elementary) L(`오늘 상대 · ${m.fx.opponent.name} — ${intro[0]}. ${intro[1]}`, "info");
  if (m.gkStyle?.them && GK_INTRO[m.gkStyle.them] && !m.fx.elementary) L(`상대 골키퍼 · ${m.gk.them} — ${GK_INTRO[m.gkStyle.them]}`, "info");   // §132
  L(say(LINES.kickoff, { us: m.fx.usName || TEAM_NAME }), "whistle");
  if (m.fx.finale === "farewell") {                                                  // 고흥FC 마지막 경기 (§141)
    L(fill(FAREWELL.kickoff, { num: state.player.number, name: state.player.name, since: { 1: "중1 때부터", 2: "중2 때부터", 3: "올해" }[numberSince(state)] }), "info");
    if (m.nemesisOn) L(fill(FAREWELL.kickoffNem, { team: m.fx.opponent.name, nem: m.nemesisOn }), "info");
  }
  const pk = picketOn(state, m.fx);                                                  // 시험 내기에 이겨서 선생님이 피켓 들고 오신 경기 (§142)
  if (pk) {
    pk.shown = m.turn ?? state.calendar.turn;
    L(PICKET.line(state.player.number, state.player.name.length === 3 ? state.player.name.slice(1) : state.player.name, pk.score, ["summer", "winter"].includes(m.fx.comp)), "me");
    if (m.status !== "start") L(PICKET.bench, "me");
  }
  if (m.fx.sel && m.status === "start") {                                            // 선발팀에서 맞수와 같은 편
    const mate = m.lineup.find(x => x.name === state.finale?.call?.cup?.nemName && m.fx.finale !== "trial");
    if (mate) L(fill("{n|이/가} 같은 유니폼을 입고 옆에 섰다. 눈이 마주치자 짧게 고개를 끄덕인다.", { n: mate.name }), "me");
  }
  if (m.baseTacticKey && TACTIC_LINE[m.baseTacticKey]) L(TACTIC_LINE[m.baseTacticKey], "info");   // 감독님이 정한 오늘 전술 (§106)
  if (m.bond && m.status === "start") L(m.bond.line, "me");   // 예전 선택이 돌아오는 순간
  if (m.status !== "start") L(m.status === "bench" || m.status === "sub" ? "벤치에서 경기를 지켜본다. 언제 부를지 모른다." : (m.reason || "관중석에서 경기를 지켜본다."));
  if (m.restNote) L(m.restNote, "coach");
  if (m.nemesisOn && m.status !== "out") {                                           // 다른 학교 맞수와 만나는 날
    const met = (state.nemesis?.log || []).filter(x => x.name === m.nemesisOn).length;
    L(fill(met ? pick(["맞은편에 {n|이/가} 보인다. 눈이 마주쳤다. 서로 먼저 고개를 돌리지 않는다.", "{n}. 오늘도 상대 명단 맨 위에 그 이름이 있다.", "{n|이/가} 몸을 풀다 말고 이쪽을 본다. 이번이 {k}번째 맞대결이다."])
      : "상대 명단에 {n|이/가} 있다. 얘기로만 듣던 그 동갑내기다.", { n: m.nemesisOn, k: met + 1 }), "me");
  }
  if (m.detail && m.status === "start" && !state.flags.detailDebut) {               // 세부 포지션이 정해진 뒤 첫 선발
    state.flags.detailDebut = true;
    L(fill("{d|으로/로} 서는 첫 경기. 감독님이 정해 준 자리로 걸어가 섰다.", { d: m.detail.label }), "me");
  }
  if (m.star >= 1 && m.status === "start") L(fill(pick(ME_IN_PLAY.marked), { me: m.me }), "me-auto");
  if (m.status === "start" && isBirthdayWeek(state, turnInfo(state)))
    L(fill("생일 주간에 선발 출전한 {me}. 벤치에서 {a|이/가} 손가락으로 케이크 모양을 그려 보인다.", { me: m.me, a: staffOf(m, "assistant") }), "coach");
  if (state.flags.captain && m.status === "start" && !m.fx.sel) L(fill("주장 완장을 찬 {me|이/가} 상대 주장과 악수하고 동전 던지기에 나선다.", { me: m.me }), "me");
  if (state.player.number === 10 && m.grade === 3 && m.status === "start" && !state.flags.played10) {
    state.flags.played10 = true;
    L("등에 10번을 단 첫 경기. 관중석에서 엄마가 휴대폰을 높이 든다.", "me");
  }
  // 큰 부상 뒤 복귀전
  if (m.status === "start" && state.flags.returnTurn != null && m.turn - state.flags.returnTurn <= 3) {
    m.comeback = true; state.flags.returnTurn = null;
    L(fill("{me}의 복귀전. 벤치에서 {a|이/가} 엄지를 들어 보인다.", { me: m.me, a: staffOf(m, "assistant") }), "coach");
  }
  return out;
}

// ── 진행 ────────────────────────────
// 경기장을 조금씩 굴리며 중계 줄을 만듦. kind: "line" 계속 / "moment" 선택 대기 / "ht" 하프타임 / "ft" 종료
// m.record가 켜져 있으면 그사이 경기장 모습(frames)을 함께 돌려줌 (화면이 그대로 그림)
export const CHUNK = 5;
// 경기 흐름 규칙 (§102): 내 선택 말고도 골·실점·슈팅에 흔들리고, 시간이 지나면 가운데로 돌아옴
// half: 반감기(시뮬레이션 초, 3초 ≈ 1분), goalUs/goalThem: 골·실점 한 번에 움직이는 양, shot: 내가 안 찬 슈팅 하나,
// fail/failBad: 내 선택 실패(보통/위험해짐), risk: 과감한 선택(diff ≥ 5) 실패 때 더 꺾이는 양(성공 때는 절반만큼 더 오름)
export const FLOW_RULE = { half: 45, goalUs: 0.35, goalThem: 0.55, shot: 0, fail: 0.25, failBad: 0.45, risk: 0.2, say: 0.45 };
// 흐름이 넘어가는 순간 해설 한 줄 (같은 쪽으로는 한 번만, 반대쪽으로 넘어가야 다시)
export function flowSay(m, before, push) {
  const f = m.flow || 0, R = FLOW_RULE;
  if (f >= R.say && before < R.say && m._flowSaid !== 1) { m._flowSaid = 1; push(pick(FLOW.up)); }
  else if (f <= -R.say && before > -R.say && m._flowSaid !== -1) { m._flowSaid = -1; push(pick(FLOW.down)); }
}                                   // 한 번에 굴리는 시뮬레이션 시간(초)

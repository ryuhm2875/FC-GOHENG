// 선택 결과 처리 — 확률·결과 문장·경기장 동작
// 경기 해설·장면 선택(match.js)에서 역할별로 나눈 모듈
import { EDGE } from "../edge.js";
import { OUTCOMES, LINES } from "../../../data/match.js";
import { rand, chance, pick, clamp, getPath } from "../../rng.js";
import { hasTrait, conditionOf } from "../growth.js";
import { SCENES } from "../../../data/scenes.js";
import { gkMul, setScript, meOf, gkOf } from "../sim.js";
import { staffOf, HALF, fill, choiceTag, CAL } from "./base.js";
import { mateName, goalNote, SP, fresh, CATCH_RE, PARRY_RE } from "./narrate.js";
import { pickFresh, nearestP, chainFor } from "./situation.js";
import { setTactic, FLOW_RULE, flowSay } from "./tactics.js";
import { scriptFor } from "./script.js";
import { soResolve } from "./shootout.js";

const SETPIECE = /^set:(corner|cornerKick|fkKick|fkShot|pk|so)$/;   // 세트피스 (스로인 빼고, 승부차기 포함)
// §146 포지션·학년별 난이도. 능력치가 오르는 만큼 상대가 따라오지 않아 중3에는 거의 모든 선택이 '높음'이 되던 것을 맞춤
//  tight: 성공 확률에서 빼는 값 [중1, 중2, 중3] (음수면 쉬워짐). 수비수는 실패가 곧 위기라 거의 그대로, 중1은 조금 쉽게
//  safeCut: 공격수·미드필더의 안전한 선택(diff < 0) 최저 성공률을 낮추는 값 / bold: 과감한 선택(diff ≥ 6)이 성공했을 때 평점 덤
//  dfDanger·dfConcede: 수비수가 뚫렸을 때 평점 감점 배율·실점 확률 배율 (동료가 커버하는 경우가 더 많게)
export const BAL = { tight: { FW: [0, 0.03, 0.07], MF: [0, 0.01, 0.05], DF: [-0.04, 0, 0.01] }, safeCut: 0.05, bold: 0.12, dfDanger: 0.7, dfConcede: 0.8 };
const tightOf = (state, m) => (BAL.tight[m.myPos] || [])[(state.calendar?.grade || 0) - 1] || 0;
export function prob(state, m, c) {
  const p = state.player;
  let s = 0, w = 0;
  for (const [path, k] of Object.entries(c.stats)) { s += getPath(p.stats, path) * k; w += k; }
  s /= w;
  let x = 0.45 + (s - (m.theirs + c.diff)) / 70;
  x += (p.stats.mental.confidence - 50) / 350;
  x += conditionOf(p).match;                       // 컨디션 (피로 + 사기)
  // 후반이 될수록 체력이 낮거나 지친 선수는 무뎌짐
  // 교체 투입 선수는 경기 전체 시간이 아니라 들어온 뒤 실제로 뛴 시간으로만 잰다 (후반 50분에 들어간 선수는 65분이 되어도 15분치)
  const onFrom = m.status === "sub" ? Math.max(HALF, m.minIn || 0) : HALF;
  if (m.minute > onFrom) {
    const tired = Math.max(0, (p.condition.fatigue - 40) / 100) + Math.max(0, (60 - p.stats.phys.stamina) / 100);
    x -= tired * ((m.minute - onFrom) / HALF) * 0.15 * (hasTrait(p, "ironLungs") ? 0.4 : 1);
  }
  const big = m.fx.tournament || m.fx.comp === "hs";
  if (big && hasTrait(p, "bigGame")) x += 0.05;
  if (big && hasTrait(p, "timid")) x -= 0.06;
  if (big && hasTrait(p, "champion")) x += 0.03;
  if (m._sitPoss === "them" && hasTrait(p, "wall")) x += 0.05;
  if (big && hasTrait(p, "strongHeart")) x += 0.05;
  if (m.status === "sub" && hasTrait(p, "joker")) x += 0.06;                                  // 조커: 교체로 들어간 경기
  if (m._sitPoss === "them" && m.myPos === "MF" && hasTrait(p, "unsungHero")) x += 0.05;     // 언성 히어로: 끊는 장면
  if (SETPIECE.test(m._sitCat || "") && hasTrait(p, "setPiece")) x += 0.07;                  // 세트피스 장인
  if (hasTrait(p, "modelStudent") && (c.stats["mental.focus"] || 0) >= 0.3) x += 0.03;   // 모범생: 집중력 장면
  if (m.talk?.tag && choiceTag(c) === m.talk.tag) x += 0.04;
  if (m.prep && (!m.prep.tag || choiceTag(c) === m.prep.tag)) x += m.prep.bonus;   // 미팅에서 다짐한 대로
  if (m.htBuff && (!m.htBuff.tag || choiceTag(c) === m.htBuff.tag)) x += m.htBuff.bonus;   // 하프타임 이야기
  if (m.order && (!m.order.tag || choiceTag(c) === m.order.tag)) x += m.order.bonus;   // 감독님 지시대로 준비한 주
  if (m.bond) x += m.bond.bonus;                                                            // 예전에 쌓은 인연
  if (hasTrait(p, "clutch") && m.score[0] < m.score[1] && m.minute > HALF) x += 0.07;
  if (c.physical) x -= m.physGap;
  x += m.formSwing;
  const tight = tightOf(state, m);
  x -= tight;
  // 안전한 선택(diff가 음수: 짧은 패스·자리 지키기·거리 두기)은 실력이 모자라도 웬만하면 됨 (쉬운 선택이 자주 끊겨 당황스럽지 않게)
  // §146 공격수·미드필더는 최저선을 조금 낮추고 학년 난이도도 같이 적용 (안전한 선택만 고르는 게 늘 정답이 되지 않게)
  if (c.diff < 0) x = Math.max(x + -c.diff * 0.01, Math.min(0.88, 0.62 + -c.diff * 0.03) - (m.myPos === "DF" ? Math.max(0, tight) : tight + BAL.safeCut));
  return clamp(x, 0.05, 0.95);
}

// ── 내 선택 처리 ────────────────────
// 성공·실패와 골 확률 계산은 예전과 같고, 결과는 경기장에서 실제로 일어나게 함(대본).
// 결과 문장 중 골·선방처럼 공이 도착해야 알 수 있는 줄은 경기장에서 그 순간이 왔을 때 나옴
// 결과 문장 → 경기장에서 보여 줄 슈팅 결과 (문장과 화면이 어긋나지 않게 문장 내용으로 정함)
// 선택지 문장(이름 + 결과 문장) → 경기장에서 할 패스 종류
// over: 수비 머리 위로 뒷공간 / through: 수비 사이·뒤로 땅볼 / switch: 반대편 측면으로 길게 / cross: 박스 안으로 띄움 / cut: 컷백
// head: 머리로 떨궈 줌 / lay: 가까운 동료에게 짧게. carry: 패스 전에 내가 몰고 감(드리블)
const PASS_RE = [
  ["cut", /컷백|뒤로 깔아/],
  ["cross", /크로스|감아 올린|박스 안으로 길게|박스 한가운데로|문전으로|롱 스로인|길게 던|박스 쪽으로 길게/],
  ["switch", /반대편|반대쪽|대각선|전환/],
  ["wide", /넓게 벌|측면으로 벌|측면의|측면으로 넓게/],
  ["over", /뒷공간|수비 뒤로|머리 위로|머리를 넘긴|길게|롱패스|한 번에/],
  ["through", /스루|찔러|찌른|찔렀|침투 패스|킬패스|사이로|틈|가르는|빈 공간으로|비운 자리로|빈 골문/],
  ["head", /머리로|헤더로|떨궈|떨궜/],
];
const CARRY_RE = /몰고|벗겨|벗기|돌아섰|돌아선다|치고|탈압박|턴|빙글|돌았|뛰었|지나쳤|헛다리|빠져나갔|건너뛰/;
export function playKind(label, tpl) {
  const t = `${label} ${tpl}`;
  const k = PASS_RE.find(([, re]) => re.test(t))?.[0] || "lay";
  const carry = CARRY_RE.test(t) && !/^(스루|크로스)/.test(label) && !/찔러 준다$|내준다$|벌린다$/.test(label);
  return { kind: k, carry };
}
// 내 슈팅 선택의 움직임: run 뒷공간 침투 / first 그 자리에서 바로 / drib 제치고 들어감 / carry 몰고 감
export function shotMove(label, tpl) {
  const t = `${label} ${tpl}`;
  if (/침투|뒷공간|라인을 깨|뛰어들|니어로|뛰어 들어|빠져서 다시|컷백이 정확히|공이 정확히 온다|돌아온 공/.test(t)) return "run";
  if (/원터치|발리|바로 때|그대로 때|밀어 넣|논스톱|발을 갖다|방향만|헤더|머리|떨어지는 공|흘러나왔|발끝을 내밀|갖다 댔/.test(t)) return "first";
  if (/제친|제쳤|드리블|돌파|파고|헛다리|사포|돌아서|접|뚫고|벗겨|떼어|따돌|찢었|흔들/.test(t)) return "drib";
  return "carry";
}
// 패스 종류에 맞는 받을 동료 (경기장 자리 기준)
function pickReceiver(S, M, kind, avoid) {
  const team = "us", mates = S.P.filter(p => p.team === team && !p.me && p.ri && p.pos !== "GK" && p !== avoid);
  const ahead = mates.filter(p => p.x > M.x + 5);
  const by = (arr, f) => arr.slice().sort((a, b) => f(a) - f(b))[0] || null;
  if (kind === "over" || kind === "through") {
    const pool = ahead.filter(p => Math.abs(p.y - M.y) < 32);
    return by(pool.filter(p => p.pos === "FW"), p => -p.x) || by(pool, p => -p.x) || by(mates, p => -p.x);
  }
  // 반대편 전환: 반대쪽 측면에서 나와 비슷한 높이에 있는 가장 넓은 동료 (앞으로 한참 나가 있는 선수에게 길게 차는 건 전환이 아님)
  if (kind === "switch" || kind === "wide") {
    const sc = p => -Math.abs(p.y - 34) + Math.max(0, p.x - M.x - 6) * 0.9 + Math.max(0, M.x - p.x - 4) * 0.5;
    if (kind === "switch") {
      const opp = mates.filter(p => Math.sign(p.y - 34) !== Math.sign(M.y - 34) && Math.abs(p.y - M.y) >= 22 && p.x > M.x - 10 && p.x < M.x + 20);
      return by(opp, sc) || by(mates.filter(p => Math.abs(p.y - M.y) >= 18 && p.x > M.x - 12 && p.x < M.x + 24), sc) || by(mates, p => -Math.abs(p.y - M.y));
    }
    const side = mates.filter(p => Math.abs(p.y - M.y) >= 10 && Math.abs(p.y - 34) > 12 && p.x > M.x - 10 && p.x < M.x + 16);
    return by(side, p => Math.abs(p.x - M.x) * 0.6 - Math.abs(p.y - M.y) * 0.3) || by(mates.filter(p => Math.abs(p.y - M.y) >= 8 && p.x < M.x + 20), p => Math.abs(p.x - M.x)) || by(mates, p => Math.hypot(p.x - M.x, p.y - M.y));
  }
  if (kind === "cross" || kind === "cut") return by(mates.filter(p => p.pos === "FW"), p => Math.hypot(p.x - 94, p.y - 34)) || by(mates, p => Math.hypot(p.x - 94, p.y - 34));
  // lay / head: 가까운 동료 (앞이나 옆이면 더 좋음)
  return by(mates.filter(p => Math.hypot(p.x - M.x, p.y - M.y) < 24), p => Math.hypot(p.x - M.x, p.y - M.y) - (p.x > M.x ? 5 : 0) - (p.pos === "FW" ? 3 : 0)) || by(mates, p => Math.hypot(p.x - M.x, p.y - M.y));
}
// 선방 문장 → 골키퍼 동작 (잡음 catch / 쳐 냄 parry / 쳐 내서 코너킥 corner). 문장이 말하지 않으면 null(경기장이 정함)
function saveKindOf(t) {
  if (/코너/.test(t)) return "corner";
  if (PARRY_RE.test(t)) return rand() < 0.55 ? "parry" : "corner";
  if (CATCH_RE.test(t)) return "catch";
  return null;
}
// 결과 문장이 말하는 패스를 받을 동료 (경기장 대본과 같은 기준)
export function passTarget(S, M, act, mate) {
  const nearMate = (pt, f = () => true) => nearestP(S, "us", pt, p => !p.me && p.ri && p.pos !== "GK" && f(p));
  if (act === "passGK") return gkOf(S, "us");
  // 측면으로 벌림: 옆으로 멀리 있는 동료. 앞으로 한참 나가 있는 선수(롱볼이 됨)는 빼고
  if (act === "passWide") return pickReceiver(S, M, "wide") || mate;
  // 반대편 전환: 반대쪽 측면, 나와 비슷한 높이 (앞으로 멀리 나간 선수 말고)
  if (act === "passSwitch") return pickReceiver(S, M, "switch") || mate;
  if (act === "passBack") return nearMate({ x: M.x - 12, y: M.y }, p => p.x < M.x - 2) || mate;
  return mate && mate !== M && !mate.me && Math.hypot(mate.x - M.x, mate.y - M.y) < 30 ? mate : nearMate(M);
}
// §132 결과 문장이 말하는 '어떻게' (경기장 궤적을 문장에 맞춤). 모르면 null (예전 궤적)
function missKindOf(t) {
  if (/크로스바를 (맞|때)/.test(t)) return "bar";
  if (/골대를 맞|골포스트를 맞|골대 안쪽|골대를 때/.test(t)) return "post";
  if (/크로스바 위|크로스바를 넘|골대 위로|골대를 (살짝 )?넘|하늘|관중석으로|위로 (크게 )?뜬|높이 떴/.test(t)) return "over";
  if (/옆 ?그물/.test(t)) return "side";
  if (/빗나|벗어|비껴|옆으로|한 뼘/.test(t)) return "near";
  if (/다리를 뻗|발을 뻗어 막|발로 막/.test(t)) return "feet";
  return null;
}
function shotResOf(t, fallback) {
  if (/골대를 맞|골포스트를 맞|골대 안쪽|크로스바를 (맞|때)|골대를 때/.test(t)) return "post";
  if (/빗나|벗어|넘어|옆으로|비껴|위로|관중석/.test(t)) return "wide";
  if (/벽에|수비 발|굴절|걷어 냈/.test(t)) return "block";
  if (/골키퍼|품으로|쳐 냈|막아|막혔|잡아 낸|선방|정면/.test(t)) return "save";
  return fallback;
}
export function resolve(state, m, ci, timing = null) {
  if (m.pending?.so) return soResolve(state, m, ci, timing);
  const pick = arr => fresh(m, arr);                 // 같은 경기에서 같은 결과 문장이 되풀이되지 않게
  const pd = m.pending;
  const c = pd.list[ci];
  const bonus = timing ? { perfect: 0.12, good: 0.06, miss: -0.04 }[timing] || 0 : 0;
  const p = clamp(pd.choices[ci].p + bonus, 0.03, 0.97);
  if (timing) m.my.timing.push(timing);
  if (pd.choices[ci].follow) m.my.followed++;
  const ok = rand() < p;
  const out = ok ? c.win : c.lose;
  const v = pd.vars;
  const min = m.minute;
  const pl = state.player;
  const S = m.sim, ts = S.t;
  // 상황 설명을 기록에 남겨야 나중에 읽어도 앞뒤가 이어짐
  const head = [{ t: pd.text, k: "me", minute: min, ts, fast: true },
                { t: `▶ ${pd.choices[ci].label}${timing ? ` ${{ perfect: "(완벽한 타이밍!)", good: "(좋은 타이밍)", miss: "(타이밍이 어긋났다)" }[timing]}` : ""}`, k: "me", minute: min, ts }];
  // 결과 문장은 경기장에서 그 동작이 끝나는 순간에 나옴 (대본 안에 넣음, scriptFor). 문장 틀은 동작을 고르는 데도 씀
  // 상황 이름으로 보였던 선택지가 성공하면 그 상황의 한마디를 앞에 붙임 (c.by[상황][1]. 동작을 정하는 정규식에 걸리지 않는 말만, add-texts.mjs가 확인)
  const pre = ok && pd.ck && c.by?.[pd.ck]?.[1];
  // 앞말을 붙일 땐 첫 문장에만 (둘째 문장부터는 앞에 "서두르지 않았다" 같은 말이 붙어 있어 앞말과 부딪칠 수 있음)
  const outTpl = pre ? pre + " " + c.winText[0] : pickFresh(`r:${pd.sit.id}:${ci}:${ok ? 1 : 0}`, ok ? c.winText : c.loseText);
  { const a0 = (pd.sit.poss || "us") === "us" && /\{mate/.test(outTpl) ? actOf(outTpl, out, "us") : null;
    if (["passNear", "passWide", "passSwitch", "passBack"].includes(a0)) { const M0 = meOf(S), t = M0 && passTarget(S, M0, a0, SP(m, v.mate, "us")); if (t && !t.me && t.pos !== "GK") v.mate = t.name; } }
  // 패스 선택: 문장이 말하는 패스 종류에 맞는 동료가 받음 (문장의 {mate}도 그 동료)
  pd.play = null;
  if ((pd.sit.poss || "us") === "us" || ["keyPass", "assist", "killPass"].includes(ok ? c.win : c.lose)) {
    const pk = playKind(c.label, outTpl), M0 = meOf(S);
    pd.play = pk;
    if (M0 && ["assist", "keyPass", "killPass", "turnover", "danger"].includes(out) && !(pd.ctx?.cat || "").startsWith("set:corner") && !(pd.ctx?.cat || "").startsWith("set:cornerKick")) {
      const skip = /거치지 않고/.test(outTpl) ? SP(m, v.mate, "us") : null;
      const rcv = pickReceiver(S, M0, pk.kind, skip);
      if (rcv) { pd.recv = rcv; if (!skip && /\{mate/.test(outTpl)) v.mate = rcv.name; }
    }
  }
  const outLines = [{ t: fill(outTpl, v), k: ok ? "me-good" : "me-bad", minute: min, ts }];
  // 결과 문장이 두 번째 상대({opp2})가 공을 받는다고 말하면: 그 선수가 받아 때림 (득점 기록·경기장 모두 그 선수)
  if (v.opp2 && /\{opp2[|}]/.test(outTpl) && ["danger", "keep", "turnover"].includes(out)) { v.oppHolder = v.opp; v.opp = v.opp2; }
  const scSit = SCENES[pd.sit.id] || {};
  if (ok && c.trust) state.relations.coach = clamp(state.relations.coach + c.trust, 0, 100);   // 매너 있는 선택: 감독님 신뢰
  if (ok && pd.choices[ci].follow) outLines.push({ t: fill("{c|이/가} 벤치에서 주먹을 쥔다. 경기 전 지시 그대로다.", { c: staffOf(m, m.talk.who) }), k: "coach", minute: min, ts });

  const main = Object.entries(c.stats).sort((a, b) => b[1] - a[1])[0][0];
  m.my.decisions++; if (ok) m.my.successes++;
  if (ok && /^set:(corner|cornerKick|fkKick|fkShot|pk)$/.test(pd.ctx?.cat || "") && (pd.sit.poss || "us") === "us") m.my.setOk = (m.my.setOk || 0) + 1;
  m.my.log.push({ sit: pd.sit.id, label: c.label, ok, out, stat: main, value: getPath(pl.stats, main), level: pd.choices[ci].level, minute: min, signature: !!c.signature,
    diff: c.diff ?? 0, sc: Math.sign(m.score[0] - m.score[1]), auto: !!(m.autoAll || m.autoNext),
    nb: pd.list.filter(x => (x.diff ?? 0) >= 5).length, ns: pd.list.filter(x => (x.diff ?? 0) <= -4).length, no: pd.list.length });   // diff·sc·auto: 선택 성향 기록용
  m.autoNext = false;
  m.my.delta += OUTCOMES[out].rating * (m.myPos === "MF" ? CAL.mfk : 1)      // 미드필더는 선택이 많은 만큼 하나하나의 몫을 조금 줄여 평점 수준을 맞춤
    * (out === "danger" && m.myPos === "DF" ? BAL.dfDanger : 1);               // §146 수비수가 뚫린 장면은 감점을 덜 (뚫려도 뒤에 동료가 있음)
  if (ok && (c.diff ?? 0) >= 6 && m.myPos !== "DF") m.my.delta += BAL.bold * (m.myPos === "MF" ? CAL.mfk : 1);   // §146 과감한 선택이 성공하면 덤
  if (pd.sit.id === "penalty" && out === "miss") { m.stats.us.shots++; m.stats.us.on++; }
  else if (out === "miss" && isShotChoice(c) && !CLEAR_FIRST.test(outTpl)) m.stats.us.shots++;   // 빗나간 슈팅도 슈팅 수에

  const tail = [];
  let R = null;
  const L = (t, k, extra = {}) => tail.push({ t, k, ...extra });
  const finish = (stat, goalTxt, saveTxt, wideTxt, kind = "shot") => {
    m.stats.us.shots++;
    const q = clamp(0.035 + CAL.fin + (stat - (m.theirs + 4)) / 120 + (pl.stats.mental.confidence - 50) / 400 + conditionOf(pl).match * 0.6
      + (hasTrait(pl, "finisher") ? 0.04 : 0)
      + (kind === "head" && m.myPos === "DF" && pd.sit.id === "df_corner_attack" ? EDGE.dfHead + (hasTrait(pl, "aerial") ? EDGE.dfAerial : 0) : 0), 0.04, 0.36 + CAL.fin) * gkMul(m.gkStyle?.them, { head: kind === "head", chip: out === "chip", long: kind === "long" });   // §132 상대 골키퍼 성향
    if (rand() < q) {
      m.stats.us.on++; m.score[0]++; m.my.goals++; m.my.delta += 0.75;
      m.goalsLog.push({ team: "us", name: pl.name, minute: min, me: true });
      L(fill(pick(goalTxt), v), "goal-me", { score: [...m.score] });
      tail.push(goalNote(m, "us", min));
      R = { who: "me", res: "goal", kind };
    } else {
      const saved = rand() < 0.6;
      const t = pick(saved ? saveTxt : wideTxt);
      L(fill(t, v), "me");
      R = { who: "me", res: shotResOf(t, saved ? "save" : "wide"), kind, save: saveKindOf(t), miss: missKindOf(t) };
      if (R.res === "save") m.stats.us.on++;                       // 유효 슈팅은 골키퍼가 막은 것만
    }
  };
  const teammateFinish = (q, goalTxt = LINES.assistGoal, missTxt = LINES.assistMiss, credit = true, kind = "shot") => {
    m.stats.us.shots++;
    if (credit && hasTrait(pl, "playmaker")) q += 0.06;
    q *= gkMul(m.gkStyle?.them, { head: kind === "head", long: kind === "long" });   // §132
    if (rand() < q) {
      m.stats.us.on++; m.score[0]++;
      if (credit) { m.my.assists++; m.my.delta += 0.6; }
      m.goalsLog.push({ team: "us", name: v.mate, minute: min, assist: credit ? pl.name : null, myAssist: credit });
      L(fill(pick(goalTxt), v), "goal-us", { score: [...m.score] });
      tail.push(goalNote(m, "us", min));
      R = { who: "mate", res: "goal", kind };
    } else {
      const t = pick(missTxt);
      L(fill(t, v), "us");
      R = { who: "mate", res: shotResOf(t, "save"), kind, save: saveKindOf(t), miss: missKindOf(t) };
    }
  };
  const concede = (q, txtGoal, txtSave) => {
    if (out !== "pkAgainst") q *= gkMul(m.gkStyle?.us, {});   // §132 우리 골키퍼 성향 (기본 배율만)
    if (rand() < q) {
      m.stats.them.shots++; m.stats.them.on++; m.score[1]++; m.my.delta -= 0.25;
      m.goalsLog.push({ team: "them", name: v.opp, minute: min, myFault: true });
      L(fill(pick(txtGoal), v), "goal-them", { score: [...m.score] });
      tail.push(goalNote(m, "them", min));
      R = { who: "opp", res: "goal" };
    } else if (txtSave) {
      m.stats.them.shots++;
      const saver = nearestP(m.sim, "us", m.sim.ball, p => !p.me && p.ri && p.pos !== "GK");   // 실제로 공 가까이 있던 동료가 걷어 냄
      const t = pick(txtSave);
      L(fill(t, { ...v, mate: saver?.name || mateName(m, ["DF"]) }), "them");
      R = { who: "opp", res: shotResOf(t, "save"), save: saveKindOf(t), miss: missKindOf(t) };
    }
  };

  const arriveB = SCENES[pd.sit.id]?.arrive ? 16 : 0;                                // 늦게 뛰어든 2선 침투는 수비가 놓친 좋은 기회 (컷백·흘러나온 공)
  const wingB = m.detail?.group === "winger" && ["wing_isolation", "skill_wing"].includes(pd.sit.id) ? 12 : 0;   // 윙어가 안으로 접고 들어가 때리는 슈팅 (자기 자리의 무기)
  if (out === "shot") finish(pl.stats.tech.shoot + arriveB + wingB, LINES.myShotGoal, LINES.myShotSaved, LINES.myShotWide);
  if (out === "chip") finish(pl.stats.tech.shoot + 8, LINES.myChipGoal, LINES.myChipMiss, LINES.myChipMiss);
  if (out === "head") finish(pl.stats.phys.jump * 0.6 + pl.stats.tech.shoot * 0.4 + arriveB * 0.6, LINES.myHeadGoal, LINES.myHeadMiss, LINES.myHeadMiss, "head");
  // 우리 진영 깊은 곳에서 나온 결정적 패스: 받은 동료가 한 번 더 앞으로 연결하고 공격수가 마무리 (혼자 60m를 몰고 가지 않게)
  if (["assist", "keyPass", "killPass"].includes(out) && pd.recv) {
    v.mate = pd.recv.name;                                                          // 마무리하는 동료 = 실제로 공을 받는 동료
    // 짧게 내준 공이 우리 진영 깊은 곳이면: 받은 동료가 한 번 더 앞으로 찔러 공격수가 마무리
    if (["lay", "head"].includes(pd.play?.kind) && pd.ball[0] < 62) {
      const fin = nearestP(S, "us", { x: 92, y: 34 }, p => !p.me && p.ri && p.pos === "FW" && p !== pd.recv);
      if (fin && fin.x > pd.recv.x + 8) { pd.relay = pd.recv; v.mate = fin.name; }
    }
  } else if (["assist", "keyPass", "killPass"].includes(out) && pd.ball[0] < 62) {
    const partner = SP(m, v.mate, "us");
    const fin = nearestP(S, "us", { x: 92, y: 34 }, p => !p.me && p.ri && p.pos === "FW" && p !== partner);
    if (partner && fin && fin.x > partner.x + 8) { pd.relay = partner; v.mate = fin.name; }
  }
  if (out === "assist") teammateFinish(0.35);
  if (out === "keyPass") teammateFinish(0.18);
  if (out === "killPass") teammateFinish(0.5);
  if (out === "tapIn") finish(pl.stats.tech.shoot + 20, LINES.tapGoal, LINES.myShotSaved, LINES.myShotWide);
  if (out === "pk") {
    m.stats.us.shots++; m.stats.us.on++; m.score[0]++; m.my.goals++; m.my.delta += 0.6;
    m.goalsLog.push({ team: "us", name: pl.name, minute: min, me: true });
    L(fill(pick(LINES.pkGoal), v), "goal-me", { score: [...m.score] });
    tail.push(goalNote(m, "us", min));
    R = { who: "me", res: "goal", kind: "pk" };
  }
  if (out === "matePk") teammateFinish(0.72, LINES.matePkGoal, LINES.matePkMiss, false, "pk");
  if (out === "setPiece") {
    // 골문과 먼 곳에서 얻은 프리킥은 직접 차지 않고 박스 안으로 길게 올림 (공격 3분의 1 밖에서는 슛하지 않음)
    const [bx, by] = pd.ball, deep = !(pd.ctx?.cat || "").startsWith("set:") && (bx < 72 || Math.abs(by - 34) >= 18);
    if (deep && bx < 52) R = { far: true };                // 우리 진영 반칙: 슈팅 없이 프리킥으로 다시 시작 (짧게 이어 감)
    const tgt = deep && !R ? nearestP(S, "us", { x: 93, y: 34 }, p => !p.me && p.ri && p.pos === "FW") || nearestP(S, "us", { x: 93, y: 34 }, p => !p.me && p.ri) : null;
    if (R?.far) { /* 다시 시작만 */ }
    else if (tgt) { v.mate = tgt.name; teammateFinish(0.12, LINES.fkCrossGoal, LINES.fkCrossMiss, false, "head"); R.cross = true; }
    else teammateFinish(0.16, LINES.fkGoal, LINES.fkMiss, false, "fk");
  }
  if (out === "longShot") finish(pl.stats.tech.shoot - 14 + arriveB * 0.6, LINES.myLongGoal, LINES.myLongSaved, LINES.myLongWide, "long");
  if (out === "acro") finish((pl.stats.phys.jump + pl.stats.phys.agility + pl.stats.tech.shoot) / 3 + 2, LINES.acroGoal, LINES.acroMiss, LINES.acroMiss, "head");
  if (out === "card") m.stats.us.cards++;
  if (out === "decoy" && scSit.screen) teammateFinish(0.3, SCREEN_GOAL, SCREEN_MISS, false, "long");   // 골키퍼 시야를 가린 사이 동료의 중거리 슈팅
  else if (out === "decoy" && scSit.dummy) { v.mate = v.wing || v.mate; teammateFinish(0.34, ["{mate|이/가} 그대로 밀어 넣었다! 골!", "흘려보낸 공을 {mate|이/가} 마무리! 골!"], LINES.assistMiss, false); }   // 흘려 보낸 공을 뒤에서 뛰어든 동료가
  else if (out === "decoy") teammateFinish(0.3, ["{mate|이/가} 빈 공간에서 마무리한다! 골!", "내가 비운 자리로 {mate|이/가} 뛰어들었다! 골!"], LINES.assistMiss, false);   // 도움은 아니지만 공간을 만든 몫
  // 골키퍼 앞 장면: 동료의 슈팅을 골키퍼가 잡거나(시야를 못 가렸을 때·흘러나온 공을 노렸는데 잡았을 때) 쳐 냄(흘러나온 공을 내가)
  if (scSit.screen && (out === "miss" && !/방향/.test(c.label) || out === "shot" && /쳐 낼/.test(c.label))) {
    if (!(out === "miss" && isShotChoice(c) && !CLEAR_FIRST.test(outTpl))) m.stats.us.shots++;   // 위에서 '빗나간 슈팅'으로 이미 센 경우는 한 번만 ("쳐 낼 공을 노린다" 실패: 동료 슈팅 한 번)
    m.stats.us.on++;
    if (out === "miss") R = { who: "mate", res: "save", kind: "long", save: "catch" };
  }
  if (out === "pkAgainst") concede(0.74, LINES.pkAgainstGoal, LINES.pkAgainstSave);
  // 공이 라인 밖으로 나간 결과 문장이면 그 자리에서 바로 실점하지 않음 (경기장에서는 다시 시작부터)
  const wentOut = /^out/.test(actOf(outTpl, out, pd.sit.poss || "us") || "");
  if (out === "turnover" && !wentOut) concede(0.1, pd.sit.poss === "them" ? LINES.leakGoal : LINES.turnoverGoal, null);
  if (out === "danger" && !wentOut) concede(0.38 * (m.myPos === "DF" ? BAL.dfConcede : 1), LINES.dangerGoal, SCENES[pd.sit.id]?.goalline ? GOALLINE_SAVE : LINES.dangerSave);   // 골키퍼가 쓰러진 장면은 골키퍼 선방 문장 없이
  if (out === "pk" || out === "miss") { /* pk는 위에서, miss는 대본에서 */ }
  if (out === "miss" && pd.sit.id === "penalty") R = { who: "me", res: "save", kind: "pk" };

  // 경기 흐름: 내 선택이 통하면 우리 쪽으로, 막히면 상대 쪽으로 (흐름을 탄 팀이 더 잘 넣음)
  const big = ["shot", "chip", "head", "tapIn", "pk", "longShot", "acro", "win", "killPass", "assist"].includes(out);
  const bad = ["danger", "turnover", "pkAgainst", "card"].includes(out);
  const before = m.flow || 0;
  { const R = FLOW_RULE, d = c.diff ?? 0, rk = d >= 5 ? (ok ? R.risk / 2 : -R.risk) : 0;   // 과감한 선택은 흐름도 크게 흔듦
    m.flow = clamp(before * 0.7 + (ok ? (big ? 0.32 : 0.2) : (bad ? -R.failBad : -R.fail)) + rk, -1, 1); }
  flowSay(m, before, t => L(t, "stat"));

  // 경기 흐름 정하기 (미드필더): 성공하면 5분쯤(시뮬레이션 15초) 팀 움직임이 바뀜
  if (c.tactic && ok) setTactic(m, c.tactic);
  // 빼앗자마자 이어지는 장면: 미드필더는 역습 판단, 수비수는 뒤에서 한 번에 (공이 실제로 나에게 오면)
  m.chainSit = null;
  if (ok && (pd.sit.poss || "us") === "them" && out === "win" && chance(m.myPos === "MF" ? 0.7 : m.myPos === "DF" ? 0.25 : 0)) m.chainSit = { id: chainFor(m), t: S.t };
  if ((pd.sit.poss || "us") === "them" && ["win", "keep"].includes(out)) S.noFoulUntil = S.t + 8;   // 막아 낸 직전 장면 뒤 바로 반칙이 나와 문장과 엇갈리지 않게
  setScript(S, scriptFor(state, m, pd, c, out, R, tail, outLines, outTpl));
  m.pending = null;
  m.feed.push(...head);
  return { ok, outcome: out, lines: head, outText: outLines[0].t, outTpl, act: m._lastAct };
}
const SCREEN_GOAL = ["골키퍼가 공을 늦게 봤다! {mate}의 중거리 슈팅이 그대로 골망으로! 골!", "{ogk|이/가} 한 발도 못 움직였다! {mate}의 슈팅이 골문 구석에 꽂힌다! 골!"];
const SCREEN_MISS = ["{ogk|이/가} 늦게 봤지만 몸을 날려 쳐 냈다!", "{mate}의 슈팅이 골대를 살짝 벗어난다."];
export const CLEAR_FIRST = /(수비|상대|\}|가|이) (한 발 )?먼저 (머리로 )?걷어|뛰쳐나와 먼저 걷어/;   // 슈팅 전에 상대가 먼저 걷어 낸 결과 (슈팅 없음)
const GOALLINE_SAVE = ["골대를 맞고 나왔다! 살았다!", "공이 골대 옆으로 비껴 나간다. 가슴을 쓸어내린다."];
export const isShotChoice = c => (c.stats["tech.shoot"] || 0) >= 0.5 || ["shot", "chip", "head", "tapIn", "longShot", "acro", "pk"].includes(c.win);

// 결과 문장 → 경기장에서 할 동작 (문장이 말한 대로 바둑알이 움직이게)
// 우리 공 장면: keep(지킴) / turnover·danger(잃음). 상대 공 장면: win(막음) / keep(못 막음)
export function actOf(tpl, out, poss) {
  const t = tpl || "";
  if (/오프사이드/.test(t)) return "offside";
  if (poss === "us") {
    if (out === "keep") {
      if (/(컷백|패스|크로스)이? ?(이|가) [^.]*(발에 걸렸|끊)/.test(t)) return "cut";            // 동료가 나에게 주던 공이 막힘 (그대로 공은 상대에게)
      if (/흘려 ?보냈/.test(t)) return "dummy";                                          // 받지 않고 흘려 보냄: 공이 내 옆을 지나 동료에게
      if (/스로인을 얻었다/.test(t)) return "throwUs";
      if (/밖으로 찼|터치라인 밖으로|밖으로 걷어/.test(t)) return /돌려준다/.test(t) ? "outReturn" : "outThem";
      if (/\{gk\}에게|골키퍼에게|골키퍼를 거쳐/.test(t)) return "passGK";
      if (/반대편|반대쪽|전환/.test(t)) return "passSwitch";
      if (/측면|넓게|벌렸/.test(t)) return "passWide";
      if (/뒤로|수비에게/.test(t)) return "passBack";
      if (/내줬|내준다|연결|이었|원터치|주고|돌려줬|옆으로|줬다|돌리며/.test(t)) return "passNear";
      if (/흘러갔|흘렀|다른 곳으로/.test(t)) return "none";
      return "hold";
    }
    if (out === "turnover" || out === "danger") {
      if (/라인 밖|라인을 넘|멀리 날아|너무 멀리/.test(t)) return "outLoss";
      if (/킥이 짧/.test(t)) return "cut";
      if (/골키퍼|\{ogk|품으로|덮친다|안았다/.test(t)) return "gkLoss";
      if (/끊|가로채|걸렸|걸린|읽고|그대로 갔|막혔|막아섰|다리에 맞|발에 맞았|패스가 짧았|패스가 약했|떨군 공을|돌아온 패스|가로챈|공이 짧았|패스가 휘었/.test(t)) return "cut";
      if (/걷어|받아 냈/.test(t)) return "oppClear";
      return "steal";
    }
    return null;
  }
  // 상대 공 장면
  if (out === "win") {
    if (/골라인을 넘었다/.test(t)) return "shieldOut";                                 // 몸으로 막아 공이 우리 골라인을 넘음 (우리 골킥)
    if (/(깔아 준|내준) 공을|주려던 패스/.test(t)) return "oppPassCut";                  // 상대가 다른 상대에게 주는 패스를 내가 끊음
    if (/경고를 받|오히려 경고/.test(t)) return "foulThem";
    if (/몸에 맞고|허벅지에 맞고|가슴으로 받아 냈/.test(t)) return "blockShot";
    if (/우리 스로인/.test(t)) return "outThrowUs";
    if (/골라인 밖/.test(t)) return "outGoalUs";
    if (/관중석|라인을 넘|터치라인 밖/.test(t)) return "outThem";
    if (/\{gk[|}]/.test(t) && /잡|걷어|안|덮쳤|덮친/.test(t)) return "gkUs";
    if (/빼앗|우리 공|내 것|찾아왔|빼냈|주웠|내 발에 걸렸|끊어 냈|먼저 끊었|가로채|가슴으로 받아/.test(t)) return "steal";
    if (/걷어|차 냈|날아간|튀어 ?나간|쳐 냈|공을 툭|흐른다|흘렀|아무도 없는 곳|떨어진다|발끝보다 먼저/.test(t)) return "clear";
    if (/뒤로 돌린|옆으로 돌린|돌린다/.test(t)) return "oppBack";
    return "contain";
  }
  if (out === "danger" || out === "pkAgainst") return out === "danger" ? "oppAttack" : null;
  if (out === "keep" || out === "turnover") {                                    // 상대 공 장면의 '못 막음'(keep·turnover): 상대가 실제로 앞으로·옆으로 연결
    if (/크로스를 허용|크로스가 올라|크로스를 올/.test(t)) return "oppCross";
    if (/휘슬/.test(t)) return "foulUs";
    if (/\{gk\}의 가슴|안겼다/.test(t)) return "toOurGK";
    if (/\{ogk[|}]/.test(t) && /돌린|침착하게 반대/.test(t)) return "oppToGK";
    if (/길게 찬다|길게 차 낸|길게 걷어|먼저 걷어|먼저 찼/.test(t)) return /동료가 따냈다/.test(t) ? "oppLongLost" : "oppLong";
    if (/골키퍼에게 돌린/.test(t)) return "oppToGK";
    if (/터치라인 밖으로 차 냈/.test(t)) return "oppOutThrowUs";
    if (/벗겨 냈|빠져나간/.test(t)) return "beat";
    if (/앞으로|찔렀/.test(t)) return "oppForward";
    if (/반대편|반대쪽/.test(t) && /넘겼|돌렸|돌린다|바꿨|바꾼다|전환/.test(t)) return "oppSwitch";
    if (/넘겼|돌렸|돌린다|공을 돌린/.test(t)) return "oppSide";
    if (/걷어 냈/.test(t)) return "clearMate";
    return "contain";
  }
  return null;
}

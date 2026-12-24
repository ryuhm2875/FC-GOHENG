// 자동 진행·경기 종료 정리
// 경기 해설·장면 선택(match.js)에서 역할별로 나눈 모듈
import { applyEdge, edgeRating, edgeFatigue } from "../edge.js";
import { int, normal, chance, pick, clamp } from "../../rng.js";
import { hasTrait, applyGain } from "../growth.js";
import { applyResult } from "../season.js";
import { matchMails } from "../advice.js";
import { noteOpp } from "../opponents.js";
import { nemesisAfter } from "../nemesis.js";
import { LENGTH, DEV, CAL } from "./base.js";
import { sitCat } from "./narrate.js";
import { canSit, RECENT_N, recentOf, newSceneOk, holderOk } from "./situation.js";
import { autoBaseTactic } from "./tactics.js";
import { next, possShare } from "./next.js";
import { resolve } from "./resolve.js";
import { ORD } from "./shootout.js";

const VALUE = { goal: 1, chip: 0.45, shot: 0.35, head: 0.3, assist: 0.45, killPass: 0.55, keyPass: 0.3, win: 0.3, keep: 0.1, miss: 0, turnover: -0.12, danger: -0.38,
  tapIn: 0.6, pk: 1, matePk: 0.6, setPiece: 0.2, offside: -0.05, pkAgainst: -0.75, longShot: 0.2, acro: 0.35, card: -0.15, decoy: 0.25 };
export function autoChoice(m) {
  const pd = m.pending;
  if (pd.so) return pd.choices.reduce((bi, c, i, a) => (c.p > a[bi].p ? i : bi), 0);   // 승부차기: 가장 자신 있는 쪽
  let best = 0, bestV = -9;
  pd.list.forEach((c, i) => {
    const p = pd.choices[i].p;
    const v = p * (VALUE[c.win] ?? 0) + (1 - p) * (VALUE[c.lose] ?? 0);
    if (v > bestV) { bestV = v; best = i; }
  });
  return best;
}

export function autoPlay(state, m, { untilShootout = false } = {}) {
  let guard = 0;
  m.autoAll = true;
  autoBaseTactic(state, m);            // 화면 없이 진행할 때: 발언권이 있으면 감독님이 전술을 정해 둔다 (전·하프타임 대기 없음)
  while (!m.done && guard++ < 5000) {
    if (untilShootout && m.so) { m.autoAll = false; return; }   // '결과만 보기'도 승부차기는 건너뛰지 않음
    if (m.pending) resolve(state, m, autoChoice(m));
    else next(state, m);
  }
}

const rec0 = state => state.record;

// 경기 중 부상 문장
export const INJURY_LINES = {
  ankle: { cause: "경기 중 상대 태클에 발목이 꺾였다.",
    lines: ["{me|이/가} 상대 태클에 걸려 넘어졌다. 발목을 붙잡고 일어나지 못한다.", "착지하던 {me}의 발목이 안쪽으로 꺾였다. 표정이 일그러진다."],
    after: ["동료의 부축을 받아 절뚝이며 경기장을 빠져나간다.", "벤치에서 얼음찜질을 한다. 발목이 금세 부어오른다."] },
  hamstring: { cause: "전력 질주 중 허벅지 뒤가 당겼다.",
    lines: ["전력으로 뛰던 {me|이/가} 갑자기 멈춰 선다. 허벅지 뒤를 잡는다.", "{me|이/가} 공을 쫓다가 다리를 절기 시작한다. 햄스트링이다."],
    after: ["더 뛰겠다고 했지만 감독님은 고개를 저으셨다.", "벤치에 앉아 수건을 머리에 덮는다."] },
  knee: { cause: "몸싸움 끝에 무릎을 다쳤다.",
    lines: ["경합 끝에 넘어진 {me|이/가} 무릎을 감싸 쥔다. 경기가 멈췄다.", "{me}의 무릎이 상대와 부딪혔다. 쉽게 일어나지 못한다."],
    after: ["들것이 들어왔다. 관중석이 조용해진다.", "부축을 받고 나가며 하늘을 올려다본다."] },
};

// ── 경기 끝 ─────────────────────────
export function finishMatch(state, m) {
  if (m.seen && Object.keys(m.seen).length) { const r = recentOf(state); r.push(Object.keys(m.seen)); while (r.length > RECENT_N) r.shift(); }
  const p = state.player, fx = m.fx;
  m.stats.poss = possShare(m);
  const [gf, ga] = m.score;
  let shootout = null;
  if (fx.ko && gf === ga && m.so?.done) shootout = { win: m.so.win === "us", us: m.so.us.filter(Boolean).length, them: m.so.them.filter(Boolean).length, ...(m.my.so != null ? { me: m.my.so } : {}) };   // me: 내 킥이 들어갔나 (찼을 때만)   // 경기장에서 찬 승부차기
  else if (fx.ko && gf === ga) {
    const pw = 0.5 + (m.ours - m.theirs) / 80 + (m.onPitch ? (p.stats.tech.shoot - 50) / 400 : 0);
    const win = chance(clamp(pw, 0.2, 0.8));
    const k = int(3, 5);
    shootout = win ? { win, us: k, them: k - 1 } : { win, us: k - 1, them: k };
    m.feed.push({ t: `승부차기 ${shootout.us} : ${shootout.them}. ${win ? "이겼다!" : "졌다…"}`, k: win ? "goal-us" : "goal-them", minute: LENGTH });
  }

  noteOpp(state, m);                               // 상대 에이스 맞대결 기록
  state.meetingBuff = null;
  let minutes = m.status === "start" ? LENGTH : m.status === "sub" ? LENGTH - m.minIn : 0;
  if (m.injured) minutes = Math.max(1, m.injured.minute - (m.status === "sub" ? m.minIn : 0));
  if (m.subbedOff) minutes = m.subbedOff.minute;
  // 후반 승부처 골 (55분 이후, 동점을 만들거나 앞서게 한 내 골)
  let clutch = 0;
  { let a = 0, b = 0;
    for (const g of m.goalsLog.slice().sort((x, y) => x.minute - y.minute)) {
      if (g.team === "us") { const before = a - b; a++; if (g.me && g.minute >= 55 && before <= 0 && a - b >= 0) clutch++; } else b++;
    } }
  if (clutch) rec0(state).clutchGoals = (rec0(state).clutchGoals || 0) + clutch;
  let rating = null;
  if (minutes > 0) {
    // 포지션마다 평점이 고르게 (공격수는 골 하나에 평점이 크게 뛰어 최우수 선수를 거의 독차지했음 → 조금 줄이고, 수비수는 무실점·수비 기여를 더 쳐 줌)
    let r = 6.1 + m.my.delta * 0.66 * (CAL.rk[p.position] ?? 1) + (gf > ga ? 0.3 : gf < ga ? -0.3 : 0) + normal(0, 0.2);
    if (p.position === "DF" && ga === 0) r += CAL.dfCS;
    if (p.position === "DF" && ga >= 3) r -= 0.2;
    if (minutes < 25) r = 6 + (r - 6) * 0.6;
    r += edgeRating(p.position, m.my);                       // §155 미드필더: 도움과 가로채기를 모두 한 경기
    rating = Math.round(clamp(r, 4, 10) * 10) / 10;
  }
  const result = gf > ga ? "승" : gf < ga ? "패" : (shootout ? (shootout.win ? "승" : "패") : "무");
  const mom = rating != null && rating >= 8 && result !== "패";

  // 동료 평점과 경기 최우수 선수 (진 경기면 상대 팀에서 나옴)
  const team = [], seenN = new Set([p.name]);
  for (const x of [...(m.lineupStart || []), ...m.lineup]) {
    if (seenN.has(x.name)) continue; seenN.add(x.name);
    const late = m.lineupStart && !m.lineupStart.some(y => y.name === x.name);      // 교체로 들어온 선수
    const g = m.goalsLog.filter(z => z.team === "us" && z.name === x.name).length;
    const a = m.goalsLog.filter(z => z.team === "us" && z.assist === x.name).length;
    let r = 6.3 + (result === "승" ? 0.3 : result === "패" ? -0.3 : 0) + normal(0, 0.42) + g * 0.9 + a * 0.5
      + (x.pos === "DF" && ga === 0 ? 0.3 : 0) - (x.pos === "DF" && ga >= 3 ? 0.25 : 0);
    if (late) r = 6.2 + (r - 6.2) * 0.6;
    team.push({ name: x.name, number: x.number, pos: x.pos, r });
  }
  team.push({ name: m.gk.us, number: 1, pos: "GK", r: 6.3 + (ga === 0 ? 0.6 : -0.2 * Math.max(0, ga - 1)) + (m.stats.them.on - ga) * 0.12 + normal(0, 0.35) });
  team.forEach(t => { t.r = Math.round(clamp(t.r, 4.5, 9.6) * 10) / 10; });
  let momName = null, momTeam = "us";
  if (result === "패") {
    momTeam = "them";
    const sc = {}; for (const z of m.goalsLog) if (z.team === "them") sc[z.name] = (sc[z.name] || 0) + 1;
    momName = Object.entries(sc).sort((x, y) => y[1] - x[1])[0]?.[0] || m.oppAce?.name || pick(m.oppPlayers).name;
  } else if (mom) {
    team.forEach(t => { if (t.r >= rating) t.r = Math.round((rating - 0.1) * 10) / 10; });
    momName = p.name;
  } else {
    const top = team.slice().sort((x, y) => y.r - x.r)[0];
    if (rating != null && top.r <= rating) top.r = Math.min(10, Math.round((rating + 0.1) * 10) / 10);
    momName = top.name;
  }
  if (minutes > 0) team.push({ name: p.name, number: p.number, pos: p.position, r: rating, me: true });
  const ORD = { GK: 0, DF: 1, MF: 2, FW: 3 };
  m.teamRatings = team.sort((x, y) => ORD[x.pos] - ORD[y.pos] || y.r - x.r);
  m.mom = { name: momName, team: momTeam };

  const rec = state.record;
  if (minutes > 0) {
    rec.apps++; if (m.status === "start") rec.starts++;
    rec.goals += m.my.goals; rec.assists += m.my.assists; rec.ratings.push(rating);
    rec.setPieces = (rec.setPieces || 0) + (m.my.setOk || 0) + (m.my.so === true ? 1 : 0);   // 세트피스 성공 ('세트피스 장인')
    if (mom) rec.mom = (rec.mom || 0) + 1;
    state.relations.coach = clamp(state.relations.coach + (rating - 6.6) * 0.8, 0, 100);
    p.condition.fatigue = clamp(p.condition.fatigue + (fx.jn ? 9 : 16) * edgeFatigue(p.position) * minutes / LENGTH, 0, 100);   // 소년체전은 하루 걸러 한 경기씩
    if (m.my.goals) applyGain(state, "mental.confidence", m.my.goals * 1.2, { raw: true });
    applyGain(state, "mental.competitive", 0.4, { raw: true });
    if (rating >= 7.5) applyGain(state, "mental.confidence", 0.5, { raw: true });
    if (rating < 5.8) applyGain(state, "mental.confidence", -0.6, { raw: true });
  }
  p.condition.morale = clamp(p.condition.morale + (result === "승" ? 6 : result === "패" ? (hasTrait(p, "moodMaker") ? -2 : -5) : 0)
    + (m.onPitch ? 0 : -3) + (mom ? 5 : 0), 0, 100);

  const notes = applyResult(state, fx, gf, ga, { shootoutWin: shootout?.win ?? null, rating,
    my: { goals: m.my.goals, assists: m.my.assists, stops: m.my.stops || 0, ok: m.my.successes, n: m.my.decisions, pos: p.position, phys: m.physGap || 0 } });

  const res = {
    turn: m.turn, grade: m.grade, comp: fx.compLabel, compId: fx.comp, round: fx.round, official: fx.official,
    opponent: fx.opponent.name, ...(fx.usName ? { usName: fx.usName } : {}), gf, ga, result, status: m.status, minutes, goals: m.my.goals, assists: m.my.assists,
    rating, reason: m.reason, shootout, mom, momName, school: fx.school?.name || null,
    possession: m.stats.poss, shots: [m.stats.us.shots, m.stats.them.shots], involved: m.my.involved || 0, stops: m.my.stops || 0,
    injury: m.injured || null, subbedOff: !!m.subbedOff, clutch, elementary: !!fx.elementary, ko: !!fx.ko,
    decisions: m.my.decisions, successes: m.my.successes, detail: m.detailKey || null, big: !!(fx.tournament || fx.comp === "hs"),
  };
  const edge = applyEdge(state, { status: m.status, minutes, ga, rating, my: m.my });   // §155 포지션 강점
  if (edge) res.edge = edge;
  if (nemesisAfter(state, fx, res, m)) res.nemesis = m.nemesisOn;                    // 맞수와의 맞대결 기록·메일
  DEV.onFinish?.(m, res);                          // 시험 도구가 경기 내용을 들여다볼 때만
  rec.matches.push(res);
  matchMails(state, m, res, notes);
  res.notes = notes.map(n => typeof n === "string" ? n : n.title);
  return res;
}
// 점검 도구용 (tools/dev): 장면 조건 함수
export const _dev = { holderOk: (ctx, s, S, m) => holderOk(ctx, s, S, m), newSceneOk: (ctx, sc, S, m) => newSceneOk(ctx, sc, S, m), sitCat: s => sitCat(s), canSit: (state, m, s) => canSit(state, m, s) };

// 개인상: 주말리그·전국대회가 끝나면 시상 (§135)
// - closeLeague / finishTour 는 '시상 예정'만 남김 (그 경기가 record.matches 에 들어가기 전이라서)
// - 그 주가 끝날 때(endWeek) settleAwards 가 실제 시상
// - 다른 학교 선수 기록은 저장되지 않으므로, 경쟁자 기록은 저장 파일마다 고정된 가상 기록 (게임 난수를 쓰지 않음 → 시뮬레이션 흐름 그대로)
import { HIGH_SCHOOLS, HS_TIERS, LEAGUE_OPPONENTS, NATIONAL_OPPONENTS, OPPONENT_STARS } from "../../data/world.js";
import { mail } from "../state.js";
import { ovr } from "./team.js";
import { turnInfo } from "./calendar.js";
import { person } from "./relations.js";
import { STAFF } from "../../data/roster.js";

export const AWARD_LABEL = { scorer: "득점왕", assist: "도움왕", best11: "베스트 11", mvp: "MVP" };
export const AWARD_ICON = { scorer: "⚽", assist: "🅰️", best11: "⭐", mvp: "🏆" };
const POS_KO = { FW: "공격수", MF: "미드필더", DF: "수비수" };

// 경쟁자 기록 (리그 9경기 / 전국대회): 1위 기록 = base + spread × (0~1). 2위는 1위보다 1~2 적음
// (tools/simulate.mjs 150판으로 맞춤: 중3 에이스 공격수의 리그 득점왕이 열에 네 번쯤, 중1은 거의 없음)
const RIVAL = {
  league: { scorer: [16, 8], assist: [11, 8] },
  tour:   { scorer: [9, 6], assist: [6, 5] },
};
// 베스트 11 문턱 (포지션별 점수, 출전 비중 60% 이상): 포지션마다 수상 비율이 비슷하게 맞춤
const BEST11 = { FW: 9.4, MF: 8.45, DF: 8.15 };
// MVP: 팀 성적(리그 1위 / 대회 우승) + 포지션별 점수가 베스트 11 문턱보다 높고, 경기 최우수 선수 횟수
// (리그 2위·대회 4강~준우승도 아주 잘했으면). 최우수 선수는 공격수가 많이 받으므로 포지션마다 필요 횟수를 줄임
const MVP_UP = { champ: 0.1, deep: 0.45 };
const MVP_MOM = { league: 4, tour: 3 }, MOM_POS = { FW: 1, MF: 0.75, DF: 0.8 };
const SHARE_MIN = 0.6;

// 저장 파일마다 고정된 0~1 값 (게임 난수를 쓰지 않음)
function h01(state, key) {
  let h = 2166136261;
  for (const ch of `${state.meta?.createdAt || 0}|${key}`) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; }
  return h / 4294967296;
}

// ── 시상 예정 (season.js 에서 호출) ─
export function markAwardsDue(state, d) {
  (state.awardsDue ||= []).push({ ...d, turn: state.calendar.turn });
}

// 대회에 속한 경기 (구버전 저장도 같은 방식: 학년 + 대회 + 리그는 전·후반기)
export function compMatches(state, d) {
  const ph = d.kind === "league" ? (d.half === "전반기" ? "league1" : "league2") : null;
  return state.record.matches.filter(m => m.grade === d.grade && (d.kind === "league"
    ? m.compId === "league" && turnInfo({ calendar: { turn: m.turn } })?.phase === ph
    : m.compId === d.comp));
}

export function compStats(state, d) {
  const ms = compMatches(state, d);
  const pl = ms.filter(m => m.minutes > 0), rt = pl.filter(m => m.rating != null);
  const sum = k => pl.reduce((a, m) => a + (m[k] || 0), 0);
  const games = Math.max(ms.length, d.games || 0);
  return { games, apps: pl.length, share: games ? pl.length / games : 0,
    goals: sum("goals"), assists: sum("assists"), stops: sum("stops"), involved: sum("involved"),
    clean: pl.filter(m => m.ga === 0).length, mom: pl.filter(m => m.mom).length,
    avg: rt.length ? rt.reduce((a, m) => a + m.rating, 0) / rt.length : 0 };
}

// 포지션별 점수: 평균 평점 + 포지션에 맞는 기록 (공격수만 유리하지 않게)
export function best11Score(pos, s) {
  const n = Math.max(1, s.apps);
  if (pos === "FW") return s.avg + 0.45 * s.goals / n + 0.2 * s.assists / n;
  if (pos === "MF") return s.avg + 0.4 * s.assists / n + 0.25 * s.goals / n + 0.04 * s.stops / n;
  return s.avg + 0.07 * s.stops / n + 0.3 * s.clean / n + 0.15 * (s.goals + s.assists) / n;
}

// 경쟁자 (이름은 그 대회에 나온 학교의 이름 있는 선수, 맞수가 있으면 맞수)
function rivalOf(state, d, kind) {
  const teams = d.kind === "league" ? LEAGUE_OPPONENTS.map(o => o.name) : (d.teams?.length ? d.teams : NATIONAL_OPPONENTS.map(o => o.name));
  const want = kind === "scorer" ? ["FW"] : ["MF", "FW"];
  const R = RIVAL[d.kind === "league" ? "league" : "tour"][kind];
  const key = `${d.key}|${kind}`;
  let top = Math.round(R[0] + R[1] * h01(state, key));
  const nem = state.nemesis;
  const cand = [];
  if (nem && teams.includes(nem.team) && want.includes(nem.pos)) cand.push({ name: nem.name, team: nem.team, nem: true });
  for (const t of teams) for (const r of OPPONENT_STARS[t] || []) if (want.includes(r[1]) && r[2] !== nem?.name) cand.push({ name: r[2], team: t });
  if (!cand.length) cand.push({ name: "다른 학교 선수", team: "" });
  const i = cand[0].nem ? 0 : Math.floor(h01(state, key + "|n") * cand.length);
  const first = cand[i];
  const rest = cand.filter(c => c !== first);
  const second = rest.length ? rest[Math.floor(h01(state, key + "|n2") * rest.length)] : null;
  return { first: { ...first, n: top }, second: second ? { ...second, n: Math.max(0, top - 1 - Math.floor(h01(state, key + "|g2") * 2)) } : null };
}

// ── 리그 진행 중 득점·도움 순위 (팀 화면) ─
export function leagueRace(state) {
  const lg = state.league;
  if (!lg || !lg.rounds?.length) return null;
  const d = { kind: "league", key: lg.key, grade: lg.grade, half: lg.half, games: lg.rounds.length };
  const s = compStats(state, d);
  const frac = lg.finished ? 1 : lg.played / lg.rounds.length;
  const now = (r, k) => (r ? { ...r, n: Math.min(r.n, Math.round(r.n * frac + (frac > 0 && frac < 1 ? h01(state, `${d.key}|${k}|${lg.played}`) * 0.8 - 0.4 : 0))) } : null);
  const board = kind => {
    const rv = rivalOf(state, d, kind), mine = kind === "scorer" ? s.goals : s.assists;
    return [now(rv.first, kind + 1), now(rv.second, kind + 2), { name: state.player.name, team: "고흥FC", n: mine, me: true }]
      .filter(Boolean).sort((a, b) => b.n - a.n || (b.me ? 1 : 0) - (a.me ? 1 : 0));
  };
  return { played: lg.played, rounds: lg.rounds.length, scorer: board("scorer"), assist: board("assist") };
}

// ── 시상 (endWeek 에서 호출) ─
// 반환: 이번 주 받은 상 목록 (주간 보고에 보여 줌)
export function settleAwards(state) {
  const due = state.awardsDue;
  if (!due?.length) return [];
  state.awardsDue = [];
  const got = [];
  for (const d of due) got.push(...judge(state, d));
  return got;
}

function judge(state, d) {
  const p = state.player, s = compStats(state, d);
  const rec = state.record.awards ||= [];
  if (rec.some(a => a.key === d.key)) return [];                        // 같은 대회를 두 번 시상하지 않음
  const won = [];
  const label = d.label;
  for (const kind of ["scorer", "assist"]) {
    const mine = kind === "scorer" ? s.goals : s.assists;
    const rv = rivalOf(state, d, kind).first;
    if (mine >= 2 && mine >= rv.n) won.push({ kind, n: mine, shared: mine === rv.n, rival: rv });
  }
  if (s.share >= SHARE_MIN && s.apps >= 3 && best11Score(p.position, s) >= BEST11[p.position] + (h01(state, `${d.key}|b11`) - 0.5) * 0.16) won.push({ kind: "best11", pos: p.position });
  const champ = d.kind === "league" ? d.rank === 1 : d.best === "우승";
  const deep = d.kind === "league" ? d.rank <= 2 : ["준우승", "결승", "4강"].includes(d.best);
  const sc = best11Score(p.position, s), momNeed = Math.ceil(MVP_MOM[d.kind === "league" ? "league" : "tour"] * MOM_POS[p.position]);
  if (s.share >= SHARE_MIN && s.mom >= momNeed && ((champ && sc >= BEST11[p.position] + MVP_UP.champ) || (deep && !champ && sc >= BEST11[p.position] + MVP_UP.deep)))
    won.push({ kind: "mvp", champ });
  if (!won.length) return [];

  const list = won.map(w => ({ key: d.key, comp: d.kind, grade: d.grade, label, kind: w.kind, name: `${label} ${AWARD_LABEL[w.kind]}${w.shared ? " (공동)" : ""}`,
    pos: p.position, turn: state.calendar.turn, stat: w.kind === "scorer" ? `${s.goals}골` : w.kind === "assist" ? `${s.assists}도움` : `평균 평점 ${s.avg.toFixed(2)}`,
    ...(w.rival?.nem && w.kind !== "best11" ? { nemesis: w.rival.name } : {}) }));
  rec.push(...list);
  reward(state, d, list);
  notify(state, d, list, s);
  return list;
}

// 보상: 사기·감독 신뢰·고교 관심도 (대회 하나당 상한)
function reward(state, d, list) {
  const p = state.player, nat = d.kind !== "league";
  const w = list.reduce((a, x) => a + (x.kind === "mvp" ? 2 : 1), 0);
  p.condition.morale = Math.min(100, p.condition.morale + Math.min(10, 4 * w));
  state.relations.coach = Math.min(100, state.relations.coach + Math.min(5, 2 * w));
  // 관심도: 대회 하나당 리그 최대 +6, 전국대회 최대 +8. 같은 학교가 상 소식을 여러 번 들을수록 덜 오름 (진학 문턱이 서류만으로 내려가지 않게)
  const gain = Math.min(nat ? 8 : 6, (nat ? 4 : 3) * w);
  for (const sc of interestedSchools(state)) {
    const e = state.scouting[sc.id] ||= { interest: 0, seen: 0, offered: false };
    e.interest = Math.min(100, e.interest + Math.round(gain / (1 + (e.byAward || 0) * 0.5)));
    e.byAward = (e.byAward || 0) + 1;
  }
}

// 소식을 듣는 학교: 이미 본 학교 중 관심이 높은 곳, 모자라면 지금 실력에 맞는 학교 (최대 2곳)
const TIER_ORDER = ["footballHS", "regional", "national", "proYouth"];
function interestedSchools(state) {
  const seen = HIGH_SCHOOLS.filter(h => state.scouting[h.id]).sort((a, b) => state.scouting[b.id].interest - state.scouting[a.id].interest);
  const out = seen.slice(0, 2);
  if (out.length < 2) {
    const o = ovr(state.player), target = o >= 70 ? 3 : o >= 62 ? 2 : o >= 52 ? 1 : 0;
    const rest = HIGH_SCHOOLS.filter(h => !out.includes(h) && HS_TIERS[h.tier])
      .sort((a, b) => Math.abs(TIER_ORDER.indexOf(a.tier) - target) - Math.abs(TIER_ORDER.indexOf(b.tier) - target) || h01(state, a.id) - h01(state, b.id));
    out.push(...rest.slice(0, 2 - out.length));
  }
  return out;
}

// 단톡방 (게임 난수를 쓰지 않으려고 life.js chatText 대신 이름을 직접 채움)
const GROUP_CHEER = {
  scorer: ["{friend}: 득점왕 실화냐 ㅋㅋㅋ 오늘 저녁은 {name} 한턱 각\n\n{junior}: 형 축하드려요!! 골 냄새 맡는 코 저도 주세요\n\n{assistant}: 축하한다. 내일 훈련은 평소대로다"],
  assist: ["{friend}: {name} 도움왕!! 내 골 절반은 네 거다 ㅋㅋ\n\n{junior}: 패스 받아먹은 사람 손 ✋✋✋\n\n{assistant}: 축하한다. 눈 좋은 거 인정"],
  best11: ["{friend}: 베스트 11 명단에 {name} 이름 있다! 캡처해 둠 📸\n\n{junior}: 형 이제 사인 연습하셔야 돼요\n\n{assistant}: 축하한다. 명단에 오른 날만 기뻐해라"],
  mvp:    ["{friend}: MVP {name}!!! 오늘부터 단톡방 이름 MVP로 바꿔라\n\n{junior}: 형 진짜 멋있었어요 🔥\n\n{coach}: 축하한다. 팀이 같이 받은 상이다"],
};
function chat(state, t) {
  const v = { name: state.player.name, coach: STAFF.coach, assistant: STAFF.assistant,
    friend: person(state, "friend")?.name || "동기", junior: person(state, "junior")?.name || "후배" };
  return t.replace(/\{(\w+)\}/g, (m, k) => v[k] ?? m);
}
function notify(state, d, list, s) {
  const p = state.player, names = list.map(a => AWARD_LABEL[a.kind]).join(", ");
  const top = list.find(a => a.kind === "mvp") || list[0];
  const nem = list.find(a => a.nemesis);
  mail(state, "coach", `${d.label} 개인상: ${names}`,
    `대회 본부에서 연락이 왔다. ${d.label} ${names}${list.length > 1 ? " 동시 수상" : ""}이다.\n\n`
    + `${d.label} 기록: ${s.apps}경기 ${s.goals}골 ${s.assists}도움, 평균 평점 ${s.avg.toFixed(2)}.`
    + `${nem ? `\n\n${nem.nemesis}보다 앞섰다. 그 녀석도 이 소식 들었을 거다.` : ""}`
    + `\n\n상은 지난 경기에 주는 거다. 다음 경기는 다시 처음부터다. 고등학교 감독님들도 이런 소식은 다 듣는다.`);
  const msgs = GROUP_CHEER[top.kind];
  mail(state, "group", `${d.label} ${AWARD_LABEL[top.kind]}`, chat(state, msgs[Math.floor(h01(state, `${d.key}|cheer`) * msgs.length)]));
}

// 리그 막판 (남은 경기 2): 득점·도움 경쟁이 붙어 있으면 단톡방이 들썩임 (리그마다 한 번)
export function raceChat(state) {
  const lg = state.league;
  if (!lg || lg.finished || lg.raceNoted || lg.rounds.length - lg.played !== 2) return;
  const r = leagueRace(state);
  if (!r) return;
  for (const kind of ["scorer", "assist"]) {
    const b = r[kind], me = b.find(x => x.me), lead = b.find(x => !x.me);
    if (!me || !lead || me.n < 2) continue;
    const gap = lead.n - me.n;
    if (gap < 0 || gap > 2) continue;
    lg.raceNoted = true;
    const w = kind === "scorer" ? "골" : "도움";
    const who = state.nemesis?.name === lead.name ? `맞수 ${lead.name}` : `${lead.team.replace(/ U-15$/, "")} ${lead.name}`;
    mail(state, "group", `${AWARD_LABEL[kind]} 경쟁`, chat(state, gap === 0
      ? `{friend}: ${kind === "scorer" ? "득점" : "도움"} 순위 봤냐? {name} ${me.n}${w}, ${who} ${lead.n}${w}. 공동 1위다 ㄷㄷ\n\n{junior}: 남은 두 경기가 진짜네요\n\n{assistant}: 순위표 보지 말고 공 봐라`
      : `{friend}: ${AWARD_LABEL[kind]}까지 ${gap}${w} 남았다며? ${who} ${lead.n}${w}, {name} ${me.n}${w}\n\n{junior}: 남은 두 경기 형한테 몰아드릴게요 ㅋㅋ\n\n{assistant}: 몰아주긴 뭘 몰아줘. 하던 대로 해라`));
    return;
  }
}

// 카드 테두리: 올해(같은 학년) 베스트 11 또는 MVP
export function cardHonor(state) {
  const a = (state.record.awards || []).filter(x => x.grade === state.calendar.grade && (x.kind === "best11" || x.kind === "mvp"));
  return a.length ? a.at(-1) : null;
}
export { POS_KO };

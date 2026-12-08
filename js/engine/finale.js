// 중3 가을·겨울 (§141): 후반기 리그가 끝난 뒤 졸업까지 연습경기 세 자리를 특별한 경기로
// 11월 2주 소집 경기: U-15 대표(상위 5%) / 골든에이지 훈련(그다음) / 리그 올스타(리그에서 뛴 선수) — 못 뽑히면 연습경기
// 11월 3주 예비 고1 합류: 진학할 고등학교 1학년들과 다른 고교 2학년 팀 상대, 경기 뒤 입학 전 과제
// 12월 1주 고흥FC 마지막 경기 → 다음 주 완장(등번호) 넘기기
// 저장: state.finale (없으면 빈 객체로 시작. 저장 버전은 그대로)
// 경기는 모두 comp "friendly"(연습경기)로 치르고 fx.finale 로 구분 → 리그·대회·개인상·진학 판정에는 안 들어가고 통산 기록에는 들어감
import { SURNAMES, GIVEN_NAMES, LEAGUE_OPPONENTS, NATIONAL_OPPONENTS, HIGH_SCHOOLS, OPPONENT_STARS } from "../../data/world.js";
import { POSITIONS, STAT_LABEL } from "../../data/player.js";
import { ACTIONS } from "../../data/actions.js";
import { SEL_STAFF, SEL_INFO, EAST_TEAMS, WEST_TEAMS, JP_NAMES, JP_GK, CALLUP_MAIL, NEM_NOTE, TRIAL, FAREWELL, SEL_MEETING, SEL_ANSWER, SEL_CHAT, sceneOf } from "../../data/finale.js";
import { shuffle, weighted, pick, getPath, clamp } from "../rng.js";
import { mail, mailFrom } from "../state.js";
import { ovr, mateGrade, activeRoster } from "./team.js";
import { person } from "./relations.js";
import { chatText } from "./life.js";
import { compMatches } from "./awards.js";
import { nationalSelection } from "./career.js";

export const FIN_AT = { call: { month: 11, week: 2 }, trial: { month: 11, week: 3 }, farewell: { month: 12, week: 1 } };
const at = (info, w) => info && info.grade === 3 && info.month === w.month && info.week === w.week;
export const finaleOf = state => (state.finale ||= {});

// 조사 붙여 채우기 ({n|이/가})
const bat = w => { const c = String(w).charCodeAt(String(w).length - 1); return c >= 0xAC00 && c <= 0xD7A3 && (c - 0xAC00) % 28 !== 0; };
export const fillF = (t, v) => t.replace(/\{(\w+)(?:\|([^/}]+)\/([^}]+))?\}/g, (_, k, a, b) => { const x = v[k] ?? ""; return a ? x + (bat(x) ? a : b) : x; });
const given = name => (name.length === 3 ? name.slice(1) : name);

// ── 소집 점수: 종합 능력치 + 큰 무대 기록 ─
// U-15 대표(상위 5%)는 nationalSelection, 그다음 약 35% → 골든에이지 훈련 (tools/simulate.mjs 로 맞춤)
export const CALL_NEED = { golden: 72 };
const MEDAL = { gold: 3, silver: 2, bronze: 1, first: 0 };
export function callScore(state) {
  const g3 = (state.record.awards || []).filter(a => a.grade === 3);
  const nat = g3.filter(a => a.comp === "tour").length, lg = g3.filter(a => a.comp === "league").length;
  const medals = [state.jnCup?.medal, ...(state.jnHistory || []).map(h => h.medal)].map(m => MEDAL[m] || 0);
  const summer = state.record.tournaments.find(t => t.grade === 3 && t.comp === "summer")?.best;
  const tour = { "우승": 1.5, "준우승": 1, "결승": 1, "4강": 0.5 }[summer] || 0;
  return ovr(state.player) + 1.5 * Math.min(2, nat) + 0.5 * Math.min(2, lg) + Math.max(0, ...medals) + tour;
}
// U-15 대표는 원래 있던 대표 선발(career.js nationalSelection, 엔딩 '청소년 국가대표'와 같은 판정)을 11월 2주로 당겨서 씀
export function callTier(state, nat = nationalSelection(state)) {
  if (nat.selected) return "u15";
  if (callScore(state) >= CALL_NEED.golden) return "golden";
  // 올스타: 후반기 리그에서 세 경기 넘게 뛴 선수
  const apps = compMatches(state, { kind: "league", grade: 3, half: "후반기" }).filter(m => m.minutes > 0).length;
  return apps >= 3 ? "allstar" : null;
}

// ── 선발팀 만들기 ─
// 이름 있는 선수(OPPONENT_STARS) 중 지금 중3인 선수를 먼저, 모자라면 새 이름
function stars(teams, used) {
  return teams.flatMap(team => (OPPONENT_STARS[team] || []).filter(r => r[0] === "동기").map(r => ({ team, pos: r[1], name: r[2] }))).filter(s => !used.has(s.name));
}
function newName(used) { let n; do { n = weighted(SURNAMES) + pick(GIVEN_NAMES); } while (used.has(n)); used.add(n); return n; }
function buildSide(state, { teams, nem, me, used, schoolOf }) {
  const nums = shuffle([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20].filter(n => n !== state.player.number));
  const pool = shuffle(stars(teams, used));
  const side = [];
  for (const [pos, def] of Object.entries(POSITIONS)) {
    const want = def.slots + (me ? 1 : 0) - (me && pos === state.player.position ? 1 : 0);   // 우리 편은 교체 한 명 더, 내 자리는 하나 빼고
    if (nem && nem.pos === pos && !used.has(nem.name)) { used.add(nem.name); side.push({ name: nem.name, number: nums.shift(), pos, school: nem.team, nemesis: true }); }
    for (const s of pool.filter(x => x.pos === pos)) {
      if (side.filter(x => x.pos === pos).length >= want) break;
      if (used.has(s.name)) continue;
      used.add(s.name); side.push({ name: s.name, number: nums.shift(), pos, school: s.team });
    }
    while (side.filter(x => x.pos === pos).length < want) side.push({ name: newName(used), number: nums.shift(), pos, school: schoolOf ? schoolOf() : null });
  }
  return side;
}

// 소집 (11월 2주 시작 때 한 번)
export function makeCall(state, tier) {          // (내보내기: tools/dev/award-test.html 에서 단계별 화면 확인용)
  const p = state.player, o = ovr(p), nem = state.nemesis;
  const used = new Set([p.name, ...state.team.roster.map(m => m.name)]);
  const info = SEL_INFO[tier];
  let squad, oppSquad, oppGk, str, edge, nemSide = null;
  if (tier === "u15") {
    const nat = NATIONAL_OPPONENTS.map(t => t.name);                  // 다른 시·도 학교 선수들 (전남에서는 나 혼자)
    const mate = nem && (nem.level === "national" || nat.includes(nem.team)) ? nem : null;   // 전국 맞수는 같은 태극마크
    squad = buildSide(state, { teams: nat, nem: mate, me: true, used, schoolOf: () => pick(NATIONAL_OPPONENTS).name });
    if (mate) nemSide = "mate";
    const jp = shuffle(JP_NAMES);
    oppSquad = [["DF", 4], ["MF", 4], ["FW", 2]].flatMap(([pos, n]) => Array.from({ length: n }, () => ({ name: jp.shift(), number: 0, pos })));
    oppSquad.forEach((x, i) => { x.number = [2, 3, 4, 5, 6, 8, 10, 14, 9, 11][i]; });
    oppGk = pick(JP_GK);
    str = Math.max(o + 1, 70); edge = 1;
  } else if (tier === "golden") {
    const hn = ["순천 새벽별중", "광양 쇠울중", "여수 바다솔중", "장흥 정남진중", "목포 갈매기FC U-15", "목포 유달중", "해남 땅끝중", "영광 칠산중", "광주 빛고을중"];
    const mate = nem && hn.includes(nem.team) ? nem : null;
    squad = buildSide(state, { teams: hn, nem: mate, me: true, used, schoolOf: () => pick(hn) });
    if (mate) nemSide = "mate";
    const foe = nem && !mate && nem.level === "national" ? nem : null;          // 전국 맞수는 영남 쪽에서 만날 수도
    oppSquad = buildSide(state, { teams: [], nem: foe, me: false, used });
    if (foe) nemSide = "foe";
    oppGk = newName(used);
    str = Math.max(o - 1, 62); edge = 0.5;
  } else {
    const east = nem && EAST_TEAMS.includes(nem.team) ? nem : null, west = nem && WEST_TEAMS.includes(nem.team) ? nem : null;
    squad = buildSide(state, { teams: EAST_TEAMS, nem: east, me: true, used, schoolOf: () => pick(EAST_TEAMS) });
    oppSquad = buildSide(state, { teams: WEST_TEAMS, nem: west, me: false, used });
    nemSide = east ? "mate" : west ? "foe" : null;
    oppGk = newName(used);
    str = Math.max(o - 2, 60); edge = 0;
  }
  const staff = SEL_STAFF[tier];
  return { tier, str, squad, gk: newName(used), oppSquad: oppSquad.map(x => ({ name: x.name, number: x.number, pos: x.pos })), oppGk,
    opp: { id: `SEL_${tier}`, name: info.oppName, strength: Math.round((str * 0.6 + 20 + edge) * 10) / 10, color: info.opp.color, color2: info.opp.color2 },
    staff, nemName: nemSide ? nem.name : null, nemSide, turn: state.calendar.turn };
}

// 예비 고1 (11월 3주 시작 때 한 번)
function makeTrial(state) {
  const sc = state.career?.school, school = sc && HIGH_SCHOOLS.find(h => h.id === sc.id);
  if (!school) return null;
  const p = state.player, used = new Set([p.name, ...state.team.roster.map(m => m.name)]);
  const other = shuffle(HIGH_SCHOOLS.filter(h => h.id !== school.id)).sort((a, b) => Math.abs(a.strength - school.strength) - Math.abs(b.strength - school.strength))[0];
  const squad = buildSide(state, { teams: [], nem: null, me: true, used, schoolOf: () => school.name });
  const oppSquad = buildSide(state, { teams: [], nem: null, me: false, used });
  const str = school.strength - 3;
  return { tier: "trial", school: { id: school.id, name: school.name, coach: school.coach, color: school.color, color2: school.color2 }, str, squad,
    gk: newName(used), oppSquad: oppSquad.map(x => ({ name: x.name, number: x.number, pos: x.pos })), oppGk: newName(used),
    opp: { id: "SEL_trial", name: `${other.name} 2학년`, strength: Math.round(((other.strength - 1) * 0.6 + 20 + 0.8) * 10) / 10, color: other.color, color2: other.color2 },
    staff: { coach: school.coach, assistant: school.coach, coachFace: "npc_hs_coach", assistantFace: "npc_hs_coach" },   // 고교 쪽은 감독님 한 분이 다 말함 (그림 npc_hs_coach)
    turn: state.calendar.turn };
}

// 마지막 경기 상대: 맞수 학교가 리그 팀이면 그 학교, 아니면 3년 동안 가장 많이 만난 리그 팀
function farewellOpp(state) {
  const nem = state.nemesis, lg = LEAGUE_OPPONENTS.map(t => t.name);
  let name = nem && lg.includes(nem.team) ? nem.team : null;
  if (!name) {
    const cnt = {};
    for (const m of state.record.matches) if (lg.includes(m.opponent)) cnt[m.opponent] = (cnt[m.opponent] || 0) + 1;
    name = Object.entries(cnt).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] || lg[0];
  }
  const o = LEAGUE_OPPONENTS.find(t => t.name === name);
  return { id: "F", name: o.name, strength: 50 + o.strength + 0.5, color: o.color, color2: o.color2 };
}

// ── 이번 주 경기 (season.js clubFixture 의 연습경기 자리에서) ─
// 다쳤으면 null → 평소 연습경기 (소집 경기는 '부상으로 못 감' 소식만)
export function finaleFixture(state, info, base) {
  if (!info || info.grade !== 3) return null;
  const f = state.finale;
  if (!f) return null;
  const hurt = !!state.player.condition.injury;
  const selFx = (cup, extra) => ({ ...base, comp: "friendly", compLabel: extra.compLabel, round: null, official: false, tournament: false, ko: false,
    finale: cup.tier, sel: true, usName: extra.usName, usKit: extra.kit, opponent: cup.opp, staff: cup.staff });
  if (at(info, FIN_AT.call) && f.call?.cup && !hurt) {
    const I = SEL_INFO[f.call.tier];
    return selFx(f.call.cup, { compLabel: I.compLabel, usName: I.usName, kit: I.kit });
  }
  if (at(info, FIN_AT.trial) && f.trial?.cup && !hurt) {
    const c = f.trial.cup;
    return selFx(c, { compLabel: "예비 고1 연습경기", usName: `${c.school.name} 1학년`, kit: { fill: c.school.color, stroke: c.school.color2, text: c.school.color2, gk: "#43A047", gkText: "#FFFFFF" } });
  }
  if (at(info, FIN_AT.farewell) && !f.farewell?.played) {
    return { ...base, compLabel: "고흥FC 마지막 경기", finale: "farewell", opponent: farewellOpp(state) };
  }
  return null;
}
export const finaleCup = (state, fx) => (fx?.sel ? (fx.finale === "trial" ? state.finale?.trial?.cup : state.finale?.call?.cup) : null);

// ── 주가 넘어갈 때 (week.js, 다음 주 info) ─
export function finaleWeekly(state, next) {
  if (!next || next.grade !== 3) return;
  const f = finaleOf(state), p = state.player;
  if (at(next, FIN_AT.call) && !f.call) {
    // 대표 명단 발표: 원래 12월 2주에 하던 발표(nationalModal)를 이 주에 (뽑히면 이번 주 한일 교류전)
    const nat = state.career.national || nationalSelection(state);
    if (!state.career.national) {
      state.career.national = nat;
      state.flags.nationalTeam = nat.selected;
      if (!state.pending) state.pending = { type: "national" };
    }
    const tier = callTier(state, nat);
    f.call = { tier, score: Math.round(callScore(state) * 10) / 10, nat: nat.score };
    if (!tier) return;
    const cup = makeCall(state, tier);
    f.call.cup = cup;
    const M = CALLUP_MAIL[tier];
    if (p.condition.injury) {
      f.call.injured = true;
      mail(state, "coach", M.title, CALLUP_MAIL.injured[tier]);
      return;
    }
    const nemNote = cup.nemSide ? `\n\n${fillF(NEM_NOTE[cup.nemSide], { nem: cup.nemName })}` : "";
    mail(state, M.from, M.title, fillF(M.body, { name: p.name }) + nemNote);
    mail(state, "group", M.title, chatText(state, M.chat));
  }
  if (at(next, FIN_AT.trial) && !f.trial) {
    const cup = makeTrial(state);
    f.trial = cup ? { cup } : { none: true };
    if (!cup) return;
    if (p.condition.injury) { f.trial.injured = true; return; }
    mailFrom(state, `${cup.school.name} ${cup.school.coach}`, "scout", fillF(TRIAL.mail.title, { school: cup.school.name }),
      fillF(TRIAL.mail.body, { coach: cup.school.coach, opp: cup.opp.name.replace(/ 2학년$/, "") }));
  }
}

// ── 경기 결과 (season.js applyResult) ─
export function finaleAfter(state, fx, gf, ga, rating, my) {
  const f = finaleOf(state), notes = [];
  const res = gf > ga ? "win" : gf === ga ? "draw" : "lose";
  if (fx.finale === "farewell") {
    f.farewell = { played: true, gf, ga, opp: fx.opponent.name, rating, turn: state.calendar.turn, heirs: heirsOf(state), scene: sceneOf(state, "ev_farewell") };   // scene: 그 주 주간 보고 그림
    return notes;
  }
  if (fx.sel && fx.finale !== "trial") {
    Object.assign(f.call, { played: true, gf, ga, rating });
    if (rating != null && rating >= 7) {
      const bonus = fx.finale === "u15" ? 2 : 1;                     // 소식은 고등학교에도 감 (이미 진학이 정해져 있어 엔딩엔 영향 거의 없음)
      for (const h of HIGH_SCHOOLS) { const e = state.scouting[h.id]; if (e) e.interest = Math.min(100, e.interest + bonus); }
    }
    state.player.condition.morale = clamp(state.player.condition.morale + (res === "win" ? 6 : res === "draw" ? 3 : 1), 0, 100);
    return notes;
  }
  if (fx.finale === "trial") {
    Object.assign(f.trial, { played: true, gf, ga, rating });
    const t = taskFor(state, my);
    f.task = { ...t, school: f.trial.cup.school.name, coach: f.trial.cup.school.coach, turn: state.calendar.turn };
    const band = rating == null ? "low" : rating >= 7.8 ? "great" : rating >= 7 ? "good" : rating >= 6.3 ? "ok" : "low";
    mailFrom(state, `${f.task.school} ${f.task.coach}`, "scout", "입학 전 과제",
      fillF(TRIAL.task, { good: TRIAL.good[band], label: t.label, target: t.target, from: t.from }));
    mail(state, "group", "예비 고1", chatText(state, TRIAL.chat));
    return notes;
  }
  return notes;
}

// 입학 전 과제: 최종 스카우트 리포트의 보완점(능력치) → 없으면 포지션 핵심 능력치 중 가장 낮은 것
// 남은 4주 동안 그 능력치 훈련을 꾸준히 넣으면 닿는 만큼 (높은 능력치일수록 덜 오름)
const TASK_UP = from => (from < 60 ? 3 : from < 72 ? 2 : 1);
function taskFor(state, my) {
  const p = state.player;
  const rep = (state.career?.scoutReports || []).find(r => r.kind === "final");
  // 한 가지 훈련으로 꾸준히 올릴 수 있는 능력치만 (점프력처럼 주 훈련이 없는 능력치는 과제로 내지 않음)
  // 최종 리포트 보완점 + 포지션 핵심 능력치 가운데 가장 낮은 것 (낮을수록 한 달 훈련으로 눈에 띄게 오름)
  const trainable = k => ACTIONS.some(a => (a.gains?.[k] || 0) >= 1.5);
  const cands = new Set(Object.keys(POSITIONS[p.position].weights).filter(k => STAT_LABEL[k] && trainable(k)));
  for (const w of rep?.weaknesses || []) if (w.stat && !w.stat.startsWith("student") && trainable(w.stat)) cands.add(w.stat);
  const stat = [...cands].sort((a, b) => getPath(p.stats, a) - getPath(p.stats, b))[0];
  const from = Math.floor(getPath(p.stats, stat));
  return { stat, label: STAT_LABEL[stat] || stat, from, target: from + TASK_UP(from) };
}
export function taskStatus(state) {
  const t = state.finale?.task;
  if (!t) return null;
  const now = Math.floor(getPath(state.player.stats, t.stat));
  return { ...t, now, done: t.closed ? t.done : now >= t.target };
}
// 졸업 주 (week.js, state.finished 직전): 과제 판정 메일
export function finaleGraduate(state) {
  const f = state.finale, t = taskStatus(state);
  if (!f || !t || t.closed) return;
  f.task.closed = true; f.task.done = t.done; f.task.now = t.now;
  mailFrom(state, `${t.school} ${t.coach}`, "scout", t.done ? "과제 확인" : "과제는 입학하고 같이",
    fillF(t.done ? TRIAL.done : TRIAL.miss, { school: t.school, coach: t.coach, label: t.label, now: t.now }));
}

// ── 완장(등번호) 넘겨줄 후배 ─
// A: 가장 아끼는 후배(관계의 junior), B: 같은 포지션에서 가장 잘하는 2학년(없으면 1학년)
export function heirsOf(state) {
  const g = state.calendar.grade, p = state.player;
  const jr = activeRoster(state).filter(m => mateGrade(m, g) < 3);
  const a = person(state, "junior")?.name || jr.sort((x, y) => mateGrade(y, g) - mateGrade(x, g) || y.ovrNow - x.ovrNow)[0]?.name || null;
  const b = jr.filter(m => m.position === p.position && m.name !== a).sort((x, y) => mateGrade(y, g) - mateGrade(x, g) || y.ovrNow - x.ovrNow)[0]?.name
    || jr.filter(m => m.name !== a).sort((x, y) => y.ovrNow - x.ovrNow)[0]?.name || null;
  const coach = jr.filter(m => m.name !== a && m.name !== b).sort((x, y) => mateGrade(y, g) - mateGrade(x, g) || y.ovrNow - x.ovrNow)[0]?.name || b || a;
  return { a, b, coach };
}
// 완장 이벤트에 쓰는 이름·문장 (events.js eventVars)
// 지금 등번호를 몇 학년부터 달았는지 (문장에 '3년 동안'을 함부로 쓰지 않게)
export function numberSince(state) {
  const h = state.player.numberHistory || [], num = state.player.number;
  let g = 3;
  for (let i = h.length - 1; i >= 0 && h[i].number === num; i--) g = h[i].grade;
  return g;
}
const wornFor = g => (g === 1 ? "3년 동안" : g === 2 ? "2년 동안" : "올해");
export function finaleVars(state) {
  const f = state.finale?.farewell;
  if (!f) return {};
  const cap = !!state.flags.captain, num = state.player.number, since = numberSince(state);
  return { heirA: f.heirs?.a || "후배", heirB: f.heirs?.b || "후배", heirC: f.heirs?.coach || "후배",
    armItem: cap ? "주장 완장" : `등번호 ${num}번`,
    armText: cap ? "라커룸 정리를 마치고 나오는데 감독님이 부르셨다. 1년 동안 찼던 주황색 주장 완장을 손에 쥐여 주신다."
      : `라커룸 정리를 마치고 나오는데 감독님이 부르셨다. 손에 ${wornFor(since)} 입은 ${num}번 유니폼이 들려 있다.` };
}
// 고른 후배 (완장 이벤트의 mark: heir_a / heir_b / heir_c)
export function heirOf(state) {
  const h = state.finale?.farewell?.heirs, m = state.marks || {};
  if (!h) return null;
  const name = m.heir_a ? h.a : m.heir_b ? h.b : m.heir_c ? h.coach : null;
  return name ? { name, item: state.flags.captain ? "주장 완장" : `등번호 ${state.player.number}번`, by: m.heir_c ? "coach" : "me" } : null;
}

// 엔딩·요약에 쓰는 한 줄들
export function finaleSummary(state) {
  const f = state.finale;
  if (!f) return null;
  const callLabel = { u15: "U-15 대표 (한일 교류전)", golden: "골든에이지 훈련", allstar: "리그 올스타전" }[f.call?.tier] || null;
  const t = taskStatus(state);
  return { call: f.call?.tier || null, callLabel, callPlayed: !!f.call?.played, callResult: f.call?.played ? `${f.call.gf}:${f.call.ga}` : null,
    school: f.trial?.cup?.school?.name || null, task: t ? { label: t.label, done: !!t.done, now: t.now, target: t.target } : null,
    farewell: f.farewell?.played ? { opp: f.farewell.opp, gf: f.farewell.gf, ga: f.farewell.ga } : null,
    heir: heirOf(state) };
}
export { FAREWELL };

// ── 경기 전 미팅 (advice.js meetingScript 에서) ─
// 말하는 사람: assist·coach (modals.js 미팅 창은 sc.who 로 이름·얼굴을 바꿈)
export function finaleMeeting(state, fx) {
  const p = state.player, gv = given(p.name);
  const L = [], A = t => L.push({ who: "assist", t }), C = t => L.push({ who: "coach", t }), N = t => L.push({ who: "nar", t });
  const staffWho = s => ({ assist: { name: s.assistant, face: s.assistantFace }, coach: { name: s.coach, face: s.coachFace } });
  const power = d => (d > 1.2 ? "한 수 위" : d > -0.5 ? "비슷함" : "우리가 앞섬");
  if (fx.finale === "farewell") {
    N(pick(FAREWELL.meetingNar));
    A(fillF(pick(FAREWELL.assist), { opp: fx.opponent.name }));
    C(pick(FAREWELL.coach));
    const met = state.record.matches.filter(m => m.opponent === fx.opponent.name).length;
    const card = { title: fx.opponent.name, sub: FAREWELL.card.sub, rows: [["상대", fx.opponent.name], ["3년 동안", `${met}번 만남`], ["우리", FAREWELL.card.us]],
      ...(state.nemesis?.team === fx.opponent.name ? { note: `맞수 ${state.nemesis.name}의 학교` } : {}) };
    const choices = [
      { label: "\"마지막까지 후배들한테 부끄럽지 않게 뛰겠습니다\"", who: "coach", reply: "그거면 됐다. 너는 3년 동안 한 번도 부끄러운 적 없었다.",
        buff: { tag: null, bonus: 0.015, label: "모든 선택 성공률 +1.5%p" }, fx: { morale: 3 } },
      { label: "후배들 한 명 한 명과 주먹을 맞댄다", who: "assist", reply: "…그래. 오늘은 그런 날이다. 가자.",
        buff: { tag: "pass", bonus: 0.03, label: "패스 선택 성공률 +3%p" }, fx: { s: { "mental.teamwork": 0.3 } } },
      { label: "말없이 운동장을 한 바퀴 돈다", who: "coach", reply: "다 봤다. 오늘은 네 마음대로 해라.",
        buff: { tag: "shoot", bonus: 0.025, label: "슈팅 선택 성공률 +2.5%p" }, fx: { s: { "mental.composure": 0.3 } } },
    ];
    return { lines: L, card, choices, coach: "김 감독", assistant: "정 코치" };
  }
  const trial = fx.finale === "trial";
  const cup = trial ? state.finale?.trial?.cup : state.finale?.call?.cup;
  if (!cup) return null;
  const v = { given: gv, nem: cup.nemName || "", school: cup.school?.name || "" };
  if (trial) {
    N(fillF(pick(TRIAL.meetingNar), v));
    C(pick(TRIAL.assist)); C(pick(TRIAL.coach));
  } else {
    const M = SEL_MEETING[cup.tier];
    N(pick(M.nar));
    if (cup.nemSide === "mate") N(fillF(M.nem, v));
    else if (cup.nemSide === "foe" && M.nemFoe) N(fillF(M.nemFoe, v));
    A(pick(M.assist)); A(fillF(pick(M.me), v)); C(pick(M.coach));
  }
  const d = fx.opponent.strength - cup.str * 0.6 - 20;
  const sub = trial ? TRIAL.card.sub : SEL_MEETING[cup.tier].card.sub, us = trial ? fillF(TRIAL.card.us, v) : SEL_MEETING[cup.tier].card.us;
  const card = { title: fx.opponent.name, sub, rows: [["상대", fx.opponent.name], ["전력", power(d)], ["우리", us]] };
  const choices = trial ? [
    { label: "\"형들한테 안 밀리겠습니다\"", who: "coach", reply: "말은 쉽다. 첫 경합에서 보여 줘라.", buff: { tag: "physical", bonus: 0.03, label: "몸싸움 선택 성공률 +3%p" }, fx: { morale: 2 } },
    { label: "1학년 형들한테 먼저 인사하고 이름을 묻는다", who: "assist", reply: "잘했다. 여기선 그게 제일 먼저다.", buff: { tag: "pass", bonus: 0.03, label: "패스 선택 성공률 +3%p" }, fx: { s: { "mental.teamwork": 0.3 } } },
    { label: "\"배우러 왔습니다\"", who: "coach", reply: "좋다. 그 말 입학해서도 잊지 마라.", buff: { tag: null, bonus: 0.015, label: "모든 선택 성공률 +1.5%p" }, fx: { s: { "student.attitude": 0.5 } } },
  ] : [
    { label: SEL_ANSWER.pride[cup.tier], who: "coach", reply: SEL_ANSWER.prideReply[cup.tier], buff: { tag: null, bonus: 0.015, label: "모든 선택 성공률 +1.5%p" }, fx: { morale: 3 } },
    { label: SEL_ANSWER.talk, who: "assist", reply: SEL_ANSWER.talkReply[cup.tier], buff: { tag: "pass", bonus: 0.03, label: "패스 선택 성공률 +3%p" }, fx: { s: { "mental.teamwork": 0.3 } } },
    p.position === "FW" ? { label: "\"첫 골은 제가 넣겠습니다\"", who: "coach", reply: "말했으면 넣어라. 못 넣어도 고개는 들고.", buff: { tag: "shoot", bonus: 0.025, label: "슈팅 선택 성공률 +2.5%p" }, fx: { s: { "mental.confidence": 0.3 } } }
      : { label: "\"뒤는 제가 받치겠습니다\"", who: "coach", reply: "좋다. 뒤가 든든하면 앞에서 마음껏 뛴다.", buff: { tag: "defend", bonus: 0.025, label: "수비 선택 성공률 +2.5%p" }, fx: { s: { "mental.teamwork": 0.3 } } },
  ];
  return { lines: L, card, choices, coach: cup.staff.coach, assistant: cup.staff.assistant, who: staffWho(cup.staff),
    scene: trial ? sceneOf(state, "ev_hs_trial") : cup.tier === "u15" ? sceneOf(state, "ev_u15_prematch") : cup.tier === "golden" ? sceneOf(state, "ev_golden_camp") : "ev_prematch" };   // 올스타는 김 감독·고흥 라커룸 그대로
}

// 경기 뒤 단톡방·감독 한마디 (advice.js matchMails 에서)
export function finaleChat(state, fx, res) {
  const r = res.result === "승" ? "win" : res.result === "무" ? "draw" : "lose";
  if (fx.finale === "farewell") return chatText(state, FAREWELL.chat);
  if (fx.finale === "trial") return null;                        // 예비 고1은 과제 메일과 함께 따로 보냄
  return SEL_CHAT[fx.finale] ? chatText(state, SEL_CHAT[fx.finale][r]) : null;
}

// 고교 스카우트 리포트 (§135): 중2 12월 1차, 중3 9월 최종 (진학 상담 한 달 전)
// 리포트는 그 시점 그대로 state.career.scoutReports 에 남김 (언제든 다시 열람)
import { HIGH_SCHOOLS, HS_TIERS } from "../../data/world.js";
import { POSITIONS, STAT_LABEL } from "../../data/player.js";
import { mail } from "../state.js";
import { ovr } from "./team.js";
import { getPath } from "../rng.js";
import { schoolOptions, schoolNeed } from "./career.js";

export const REPORT_AT = {
  mid:   { grade: 2, month: 12, week: 1 },
  final: { grade: 3, month: 9,  week: 1 },
};
const TIER_UP = ["footballHS", "regional", "national", "proYouth"];
const TIER_KO = { ...Object.fromEntries(Object.entries(HS_TIERS).map(([k, v]) => [k, v.label])), general: "일반고 (일반 진학)" };   // 진학 상담과 같은 이름

export const reportsOf = state => state.career?.scoutReports || [];

// 이번 주에 리포트를 보낼지 (그 주를 지나 불러온 예전 저장도 다음 주에 받음)
export function reportDue(state, info) {
  if (!info) return null;
  const have = new Set(reportsOf(state).map(r => r.kind));
  const after = (m) => info.grade > m.grade || (info.grade === m.grade && monthIdx(info.month) * 10 + info.week >= monthIdx(m.month) * 10 + m.week);
  if (!have.has("final") && after(REPORT_AT.final) && info.grade === 3 && monthIdx(info.month) <= monthIdx(10)) return "final";
  if (!have.has("mid") && !have.has("final") && after(REPORT_AT.mid) && !after(REPORT_AT.final)) return "mid";
  return null;
}
const monthIdx = m => (m >= 3 ? m - 3 : m + 9);        // 3월 = 0 … 2월 = 11 (학년 안 순서)

// 최근 12경기 기록
function recent(state) {
  const ms = state.record.matches.filter(x => x.minutes > 0).slice(-12);
  const sum = k => ms.reduce((a, x) => a + (x[k] || 0), 0);
  const rt = ms.filter(x => x.rating != null);
  return { games: ms.length, goals: sum("goals"), assists: sum("assists"), stops: sum("stops"),
    avg: rt.length ? Math.round(rt.reduce((a, x) => a + x.rating, 0) / rt.length * 100) / 100 : null };
}

// 강점 2 · 보완점 2: 포지션 핵심 능력치(종합 능력치 가중치) + 경기 기록 + 생활태도·학업
function traitsOf(state, rec) {
  const p = state.player, pos = p.position, w = POSITIONS[pos].weights;
  const keys = Object.keys(w), vals = keys.map(k => getPath(p.stats, k)), mean = vals.reduce((a, b) => a + b, 0) / vals.length;
  const c = keys.map((k, i) => ({ id: k, label: STAT_LABEL[k] || k, score: (vals[i] - mean) / 4, val: Math.round(vals[i]),
    good: `${STAT_LABEL[k] || k} ${Math.round(vals[i])}: 포지션 핵심 능력치 중 가장 믿을 만함`, bad: `${STAT_LABEL[k] || k} ${Math.round(vals[i])}: 포지션 핵심 능력치 중 가장 아쉬움`, stat: k }));
  const n = Math.max(1, rec.games);
  if (rec.games >= 4) {
    const per = { FW: [rec.goals / n, 0.45, 0.15, "골"], MF: [(rec.assists + rec.goals * 0.6) / n, 0.35, 0.1, "공격 포인트"], DF: [rec.stops / n, 2.6, 1.2, "차단"] }[pos];
    const [v, hi, lo, word] = per;
    c.push({ id: "rec", label: `경기당 ${word}`, score: v >= hi ? 1.4 : v <= lo ? -1.2 : 0,
      good: `최근 ${rec.games}경기 ${word} ${pos === "DF" ? rec.stops : pos === "FW" ? rec.goals : rec.goals + rec.assists}개: 결과로 보여 주는 선수`,
      bad: `최근 ${rec.games}경기 ${word}${word === "공격 포인트" ? "가" : "이"} 적음: 경기에서 보여 주는 장면이 더 필요함` });
    if (rec.avg != null) c.push({ id: "avg", label: "평균 평점", score: (rec.avg - 6.8) * 2,
      good: `최근 평균 평점 ${rec.avg.toFixed(2)}: 기복이 적음`, bad: `최근 평균 평점 ${rec.avg.toFixed(2)}: 경기마다 기복이 있음` });
  }
  const att = p.stats.student.attitude, ac = p.stats.student.academic;
  c.push({ id: "attitude", label: "생활태도", score: (att - 62) / 9, val: Math.round(att), stat: "student.attitude",
    good: `생활태도 ${Math.round(att)}: 고교 감독님들이 제일 먼저 묻는 부분`, bad: `생활태도 ${Math.round(att)}: 고교 감독님들이 그냥 넘기지 않음` });
  c.push({ id: "academic", label: "학업", score: (ac - 60) / 10, val: Math.round(ac), stat: "student.academic",
    good: `학업 ${Math.round(ac)}: 추천 가산을 받을 수 있는 성적`, bad: `학업 ${Math.round(ac)}: 성적이 진학 서류에서 발목을 잡을 수 있음` });
  const sorted = c.slice().sort((a, b) => b.score - a.score);
  const strengths = sorted.slice(0, 2).map(x => ({ id: x.id, text: x.good }));
  const weaknesses = sorted.slice(-2).reverse().map(x => ({ id: x.id, text: x.bad, stat: x.stat || null, label: x.label, val: x.val ?? null }));
  return { strengths, weaknesses };
}

// 리포트 만들기 (화면에서 미리 보기에도 씀: save=false)
export function buildReport(state, kind, info) {
  const p = state.player, o = ovr(p), opts = schoolOptions(state);
  const okTier = opts.list.filter(s => s.ok && s.tier !== "general").map(s => TIER_UP.indexOf(s.tier));
  const tierIdx = okTier.length ? Math.max(...okTier) : -1;
  const expected = tierIdx >= 0 ? TIER_UP[tierIdx] : "general";
  const schools = HIGH_SCHOOLS.filter(h => state.scouting[h.id]?.interest > 0)
    .map(h => ({ name: h.name, tier: h.tier, tierLabel: HS_TIERS[h.tier].label, interest: Math.round(state.scouting[h.id].interest), offered: !!state.scouting[h.id].offered }))
    .sort((a, b) => b.interest - a.interest).slice(0, 4);
  const rec = recent(state);
  const { strengths, weaknesses } = traitsOf(state, rec);
  // 다음 티어 문턱: 그 티어 학교 중 문턱이 가장 낮은 곳 기준
  let next = null;
  if (tierIdx < TIER_UP.length - 1) {
    const nt = TIER_UP[tierIdx + 1];
    const cand = HIGH_SCHOOLS.filter(h => h.tier === nt).map(h => ({ h, ...schoolNeed(state, h) })).sort((a, b) => a.need - b.need)[0];
    if (cand) next = { tier: nt, tierLabel: TIER_KO[nt], school: cand.h.name, need: cand.need, base: cand.base, gap: Math.max(0, cand.need - Math.floor(o)),
      items: cand.items.map(i => ({ label: i.label, d: i.d, ok: i.ok })), capped: cand.notes.find(n => n.startsWith("가산 최대")) || null };
  }
  const goal = state.career?.reportGoal;
  return { kind, turn: state.calendar.turn, grade: info?.grade ?? state.calendar.grade, month: info?.month ?? null,
    name: p.name, pos: p.position, number: p.number, ovr: Math.floor(o),        // 선수 카드와 같은 정수
    expected, expectedLabel: TIER_KO[expected], schools, rec, strengths, weaknesses, next,
    ...(kind === "final" && goal ? { goalResult: goalStatus(state, goal) } : {}) };
}

// 주가 넘어갈 때 (week.js careerMilestones 다음): 리포트 도착
export function scoutReportWeekly(state, info) {
  const kind = reportDue(state, info);
  if (!kind) return null;
  const r = buildReport(state, kind, info);
  (state.career.scoutReports ||= []).push(r);
  if (kind === "final" && r.goalResult) settleGoal(state, r.goalResult);
  const head = kind === "mid" ? "고교 스카우트 리포트 (1차)" : "고교 스카우트 리포트 (최종)";
  mail(state, "assist", head,
    `${kind === "mid" ? "고등학교 감독님들한테 들은 이야기랑 네 기록을 정리해 봤다. 진학 상담까지는 아직 시간이 있다. 이걸 보고 남은 경기를 어떻게 뛸지 정해라." : "진학 상담 한 달 전이다. 마지막으로 정리해 둔다. 남은 경기가 전부다."}\n\n`
    + `지금 예상 진학: ${r.expectedLabel}${r.schools.length ? `\n관심 있는 학교: ${r.schools.map(s => `${s.name} ${s.interest}`).join(", ")}` : ""}\n`
    + `강점: ${r.strengths.map(x => x.text.split(":")[0]).join(", ")}\n보완점: ${r.weaknesses.map(x => x.text.split(":")[0]).join(", ")}\n`
    + `${r.next ? `${r.next.tierLabel}까지: 종합 능력치 ${r.ovr} → ${r.next.need} 필요${r.next.gap > 0 ? ` (${r.next.gap} 부족)` : " (지금 기준 충족)"}` : "이미 갈 수 있는 가장 높은 단계다."}\n\n`
    + `팀 화면 '진학' 탭이나 선수 화면 '기록' 탭의 '스카우트 리포트' 버튼으로 자세히 볼 수 있다.`);
  return r;
}

// ── 보완점 하나를 다음 리포트까지 목표로 (1차 리포트에서만) ─
const GOAL_UP = 6;
export function setReportGoal(state, w) {
  if (!w?.stat || state.career?.reportGoal) return false;
  const from = Math.round(getPath(state.player.stats, w.stat) * 10) / 10;
  state.career.reportGoal = { stat: w.stat, label: w.label, from, target: Math.round((from + GOAL_UP) * 10) / 10, turn: state.calendar.turn };
  return true;
}
export function goalStatus(state, g = state.career?.reportGoal) {
  if (!g) return null;
  const now = Math.round(getPath(state.player.stats, g.stat) * 10) / 10;
  return { ...g, now, done: now >= g.target };
}
function settleGoal(state, gs) {
  state.career.reportGoal = { ...state.career.reportGoal, closed: true, done: gs.done };
  if (!gs.done) return;
  state.relations.coach = Math.min(100, state.relations.coach + 2);
  for (const h of HIGH_SCHOOLS) { const e = state.scouting[h.id]; if (e) e.interest = Math.min(100, e.interest + 3); }
}

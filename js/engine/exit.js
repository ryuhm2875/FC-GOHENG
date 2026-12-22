// 졸업 전에 끝나는 길 두 가지 (§149)
// 1) 퇴부: 중2부터 운동장에 거의 안 나오거나(축구 활동 없는 주가 이어짐) 감독 신뢰·생활태도가 함께 바닥이면
//    감독님 경고 → 마지막 경고 → 유니폼 반납 (엔딩 '반납한 유니폼')
// 2) 그만두기 권유: 공식 경기 평점 6.0 미만이 5경기 이어지거나, 중1·중2 한 해 평균 평점이 낮으면
//    감독님이 면담에서 그만둘지 묻습니다. 그만두겠다고 하면 엔딩 '내려놓은 축구화'
// 그만두기 면담은 중1 2학기부터. 둘 다 중3 9월까지만 (10월 진학 상담 뒤에는 생기지 않음). 이벤트 문장은 data/events6.js
import { mail } from "../state.js";
import { STAFF } from "../../data/roster.js";
import { turnInfo } from "./calendar.js";

export const EXIT = {
  window: 8, absentNeed: 6,             // 최근 8주(부상·시험 주 빼고) 중 축구 활동이 없는 주가 6주 이상이면 경고
  watch: 6, watchNeed: 4,               // 경고 뒤 6주를 지켜보고, 그중 4주 이상 또 안 나오면 다음 단계
  coachLow: 35, attLow: 45,             // 감독 신뢰 35 미만 + 생활태도 45 미만도 경고 사유
  forgive: 20,                          // 경고 뒤 20주 동안 문제가 없으면 경고 한 단계를 지워 줌
  streak: 5, low: 6.0,                  // 공식 경기 평점 6.0 미만 5경기 연속
  yearAvg: { 1: 6.1, 2: 6.3 }, yearMin: 8,   // 한 해 공식 경기 8경기 이상, 평균이 이보다 낮으면 (중1은 벤치·교체가 많아 원래 낮음)
  talkCool: 16, thinkWeeks: 3,          // 면담 뒤 16주는 다시 묻지 않음, '생각할 시간'은 3주
};

// 중2 3월 ~ 중3 9월 (퇴부), 중1 ~ 중3 9월 (그만두기 권유)
const beforeAdmission = info => !!info && (info.grade < 3 || (info.month >= 3 && info.month <= 9));
export const exitOpen = (state, info, from = 1) => !state.finished && !!info && info.grade >= from && beforeAdmission(info);

const conduct = state => (state.flags.conduct ||= { log: [], level: 0, lastWarn: null, since: 0, reason: null, pending: 0 });
const slump = state => (state.flags.slump ||= { from: 0, talks: 0, last: null, pending: null, think: null });

// 공식 경기 평점이 낮은 경기가 끝에서부터 몇 번 이어지는지 (from 턴 이후 경기만, 뛰지 않은 경기는 건너뜀)
export function lowStreak(state, from = 0) {
  const ms = state.record.matches.filter(m => m.official && m.rating != null && m.turn > from);
  let n = 0;
  for (let i = ms.length - 1; i >= 0 && ms[i].rating < EXIT.low; i--) n++;
  const last = ms.slice(-Math.max(n, 1));
  return { n, avg: last.length ? last.reduce((a, m) => a + m.rating, 0) / last.length : null };
}

function yearAverage(state, grade) {
  const ms = state.record.matches.filter(m => m.official && m.rating != null && m.grade === grade);
  return { n: ms.length, avg: ms.length ? ms.reduce((a, m) => a + m.rating, 0) / ms.length : null };
}

// 주 끝마다 (week.js endWeek, 다음 주 이벤트를 고르기 직전)
// info: 방금 끝난 주, next: 다음 주, ctx: beginWeek 결과
export function exitWeekly(state, info, next, ctx, matchResult) {
  if (state.finished || !next) return;
  const p = state.player, c = conduct(state), s = slump(state);
  const t = state.calendar.turn;              // 이미 다음 주 번호

  // ── 1) 운동장에 나왔는지 ──
  const excused = !!ctx.injured || !!info.exam;
  const football = (ctx.chosen || []).some(a => a.cat === "personal" || a.cat === "team") || ["start", "sub", "bench"].includes(matchResult?.status);   // 명단에 들어 경기장에 간 주도 나온 걸로
  if (!excused) { c.log.push(football ? 0 : 1); if (c.log.length > EXIT.window) c.log.shift(); }
  const coachLow = state.relations.coach < EXIT.coachLow && p.stats.student.attitude < EXIT.attLow;
  if (exitOpen(state, next, 2) && !c.pending) {
    const since = c.lastWarn == null ? Infinity : t - c.lastWarn;
    const recent = c.log.slice(c.level ? -EXIT.watch : -EXIT.window);
    const absent = recent.reduce((a, x) => a + x, 0);
    const absentBad = c.level ? recent.length >= EXIT.watch && absent >= EXIT.watchNeed : recent.length >= EXIT.window && absent >= EXIT.absentNeed;
    const ready = c.level === 0 || since >= EXIT.watch;
    if (ready && (absentBad || coachLow)) {
      c.reason = absentBad ? "absent" : "attitude";
      c.pending = c.level + 1;                 // 1: 첫 경고, 2: 마지막 경고, 3: 퇴부
    } else if (c.level > 0 && since >= EXIT.forgive && !absentBad && !coachLow && c.since !== c.lastWarn) {
      c.level -= 1; c.since = c.lastWarn = t; c.log = [];
      mail(state, "coach", "요즘 운동장에서 자주 보인다",
        `${p.name}, 요즘은 훈련장에서 네 얼굴이 자주 보인다.\n\n지난번에 한 이야기는 ${c.level ? "한 번 지운다. 아직 한 번 남은 건 잊지 마라." : "이제 없던 걸로 한다."} 계속 이렇게만 해라.`);
    }
  }

  // ── 2) 평점이 낮은 날이 이어질 때 ──
  if (!exitOpen(state, next, 1) || s.pending) return;
  if (next.grade === 1 && next.semester === 1) return;   // 중1 1학기는 적응 기간: 면담 없음
  if (s.think != null) {                       // "생각할 시간을 주세요" 뒤 3주
    if (t >= s.think) { s.pending = { why: "think", prev: s.prevWhy }; s.think = null; }
    return;
  }
  if (s.last != null && t - s.last < EXIT.talkCool) return;
  const st = lowStreak(state, s.from);
  if (st.n >= EXIT.streak) { s.pending = { why: "streak", n: st.n, avg: Math.round(st.avg * 10) / 10 }; return; }
  if (next.grade !== info.grade && info.grade <= 2) {
    const y = yearAverage(state, info.grade);
    if (y.n >= EXIT.yearMin && y.avg < EXIT.yearAvg[info.grade]) s.pending = { why: "year", grade: info.grade, n: y.n, avg: Math.round(y.avg * 100) / 100 };
  }
}

// ── 이벤트에서 부르는 것들 (data/events6.js) ──
export const conductInfo = state => conduct(state);
export const slumpInfo = state => slump(state);

// 경고를 받았을 때: 단계 올리고, 지켜볼 기간 시작
export function warned(state) {
  const c = conduct(state), t = state.calendar.turn;
  c.level = c.pending; c.pending = 0; c.lastWarn = t; c.since = 0; c.log = [];
  state.flags.warnTurns = [...(state.flags.warnTurns || []), t];
  const p = state.player;
  let m = null;
  if (c.level === 1) m = mail(state, "coach", "운동장에서 보자",
    `${p.name}, 아까 한 말 다시 적는다.\n\n앞으로 6주 동안 지켜보겠다. 개인 훈련이든 단체 훈련이든, 경기든 좋다. 일주일에 한 번은 운동장에 나와라. ${c.reason === "attitude" ? "교실에서 들리는 이야기도 같이 본다." : ""}\n\n다친 주하고 시험 주는 빼고 본다.`);
  if (c.level === 2) m = mail(state, "coach", "마지막이다",
    `${p.name}.\n\n이번이 마지막 경고다. 6주 뒤에도 지금 같으면 유니폼을 받겠다. 집에도 전화드렸다.\n\n나오기만 하면 된다. 잘하라는 게 아니라, 나오라는 거다.`);
  if (m) m.imp = true;                         // 메일함 맨 위 '중요'
}

// 게임을 여기서 끝냄 (퇴부·그만두기). 졸업 엔딩 대신 이 엔딩이 나옴
export function endEarly(state, id, extra = {}) {
  const info = state.calendar, ti = turnInfo(state);
  state.career ||= {};
  state.career.early = { id, turn: info.turn, grade: info.grade, month: ti?.month ?? null, ...extra };
  state.finished = true;
  state.pending = null;
  state.pendingEvent2 = null;
}

// 면담 선택 뒤: keep === true 이면 이번 면담 전 경기는 다시 세지 않고 16주 쉼, "think" 이면 3주 뒤 다시 물음
export function slumpTalked(state, keep) {
  const s = slump(state), t = state.calendar.turn;
  if (keep === "think") {
    s.prevWhy = s.pending?.why; s.prevAvg = s.pending?.avg ?? null; s.prevN = s.pending?.n ?? null; s.prevGrade = s.pending?.grade ?? null;
    s.pending = null; s.think = t + EXIT.thinkWeeks;
    return;
  }
  s.pending = null; s.think = null; s.last = t; s.from = t; s.talks += 1;
}

export const coachName = () => STAFF.coach;

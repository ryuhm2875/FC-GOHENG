// 학교 이야기 (§142): 학년마다 다른 3월 장면, 진단평가, 학부모 상담, 스승의 날, 비 오는 체육 시간, 공결 노트, 국어 시간 시 쓰기
// 형식은 data/events.js와 같습니다. 다른 장면으로 이어지는 연결:
//   첫 생활 일기 답장(marks.diary_reply) → 중2 3월 일기장 돌려받기
//   중3 3월 면담(flags.lastWish)        → 졸업식 날 선생님 편지 추신 (js/engine/career.js teacherLetter)
//   중2 시 쓰기(flags.poem)            → 그해 12월 봉두예술제 장면 (data/events.js festival)
import { turnInfo } from "../js/engine/calendar.js";

// 저장 파일마다 고정된 0~1 값 (게임 난수를 쓰지 않아서, 같은 판을 다시 불러와도 같은 문장)
export function seed01(state, key) {
  let h = 2166136261;
  for (const ch of `${state.meta?.createdAt || 0}|${key}`) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; }
  return h / 4294967296;
}
const pickSeed = (state, key, list) => list[Math.floor(seed01(state, key) * list.length) % list.length];
const gradeOf = s => s.calendar.grade;
const rel = s => s.relations.teacher ?? 50;
const acad = s => s.player.stats.student.academic;
const examAvg = s => (s.record.examN ? s.record.examSum / s.record.examN : acad(s));
// 학년마다 한 번 (같은 이벤트가 다음 해에 다시 올 수 있게)
const doneThisGrade = (s, key) => !!s.flags?.schoolDone?.[`${key}-${gradeOf(s)}`];
const markGrade = key => s => { ((s.flags ||= {}).schoolDone ||= {})[`${key}-${gradeOf(s)}`] = true; };
const withMark = (key, choices) => choices.map(c => ({ ...c, act: s => { markGrade(key)(s); c.act?.(s); } }));
// 정해진 주에 다른 이야기에 밀렸으면 다음 주에 한 번 더 (학년마다 한 번)
const weekIs = (s, list) => { const i = turnInfo(s); return !!i && list.some(([m, w]) => i.month === m && i.week === w); };
const onWeeks = (key, list, extra = () => true) => s => weekIs(s, list) && !doneThisGrade(s, key) && extra(s);
const late = s => turnInfo(s)?.week === 4;                     // 스승의 날을 한 주 미뤄서 하는 해
const jnAway = s => { const i = turnInfo(s); return !!i && s.jnCup?.grade === i.grade && !!s.jnCup.log?.length; };

// ── 중1 3월 2주: 첫 생활 일기 (네 가지 가운데 하나, 저장 파일마다 고정) ─
const DIARY1 = [
  { text: "생활 일기 첫 장에 {teacher}께서 빨간 펜으로 한 줄을 남기셨다. \"운동장에서 네 목소리가 제일 크더라. 교실에서도 들려줄래?\"",
    reply: "\"수업 시간에도 크게 말해 볼게요.\" 다음 날 돌려받은 일기장에 웃는 얼굴이 하나 그려져 있었다." },
  { text: "생활 일기 첫 장. 내가 쓴 건 세 줄이 전부인데, 그 밑에 {teacher}의 빨간 글씨가 다섯 줄이다. 마지막 줄만 눈에 들어온다. \"다음 주엔 네가 다섯 줄, 내가 세 줄. 어때?\"",
    reply: "이를 악물고 다섯 줄을 채웠다. 돌려받은 일기장엔 정말로 빨간 글씨가 딱 세 줄. 약속은 지키는 분이다." },
  { text: "돌려받은 생활 일기. '오늘 훈련 힘들었다' 한 줄만 쓴 장 밑에 {teacher}께서 적어 두셨다. \"뭐가 제일 힘들었는지가 궁금하다. 선생님은 축구를 잘 몰라서.\"",
    reply: "'공 없이 뛰는 거요. 공 있으면 하나도 안 힘든데.' 다음 일기장엔 이렇게 와 있었다. \"그 말, 국어 시간에 예문으로 써도 되냐?\"" },
  { text: "생활 일기 첫 장 귀퉁이에 {teacher}께서 작은 축구공을 그려 놓으셨다. 오각형이 조금 삐뚤다. 옆에 한 줄. \"중학교 첫 주. 운동장이랑 교실 중에 어디가 더 낯설었니?\"",
    reply: "'교실이요. 운동장은 금방 익숙해졌어요.' 답장 대신, 다음 주 자리 배치표가 바뀌어 있었다. 창가 자리. 운동장이 내려다보였다." },
];
export const diary1Of = s => pickSeed(s, "diary1", DIARY1);

// ── 중2 3월 2주: 작년 일기장 돌려받기 (작년 기록에 따라 첫마디가 바뀜) ─
function diary2Text(s) {
  if (s.marks?.diary_reply != null)
    return "{teacher}께서 작년 생활 일기장을 돌려주신다. \"첫 장 펴 봐라.\" 1년 전 내 글씨로 쓴 답장이 있다. 그 옆에 새로 붙은 빨간 글씨. \"그때 한 약속, 몇 번이나 지켰는지는 네가 세어 봐라.\"";
  if (rel(s) >= 65)
    return "\"1년 치다. 가져가라.\" {teacher}께서 작년 생활 일기장을 건네신다. 마지막 장에 내가 휘갈겨 쓴 '내년엔 꼭 선발'. 그 밑에 언제 적으셨는지 모를 한 줄이 있다. \"선생님은 이미 믿는다. 이제 감독님 차례다.\"";
  if (examAvg(s) < 55)
    return "작년 생활 일기장을 돌려받았다. {teacher}께서 표지를 톡톡 두드리신다. \"1년 동안 경기 얘기는 마흔 번 나오는데, 시험 얘기는 딱 한 번이더라. '망했다.' 올해는 두 번만 써 봐라.\"";
  return "{teacher}께서 작년 생활 일기장의 첫 장과 마지막 장을 나란히 펼쳐 보이신다. \"글씨 봐라. 1년 만에 손이 이만큼 커졌다. 공 차는 발만 크는 줄 알았지?\"";
}

// ── 중3 3월 4주: 마지막 1년 면담 → 졸업식 날 편지 추신 ─
export function lastWishPS(state) {
  const w = state.flags?.lastWish;
  if (w === "soccer") return "추신. 3월에 '축구'라고 했지. 저녁마다 운동장 불이 꺼질 때까지 남아 있던 거, 교무실 창문으로 다 봤다. 약속 지켰다.";
  if (w === "study") return (state.lastExam?.score ?? 0) >= 70
    ? "추신. 3월에 '공부'라고 했지. 마지막 성적표 봤다. 자랑해도 된다. 선생님은 벌써 교무실에서 자랑하고 다녔다."
    : "추신. 3월에 '공부'라고 했지. 점수는 생각만큼 안 나왔어도, 시험지 여백마다 끝까지 풀어 본 흔적이 있더라. 선생님은 그게 더 자랑스럽다.";
  if (w === "friends") return "추신. 3월에 '친구들'이라고 했지. 졸업 사진 찍을 때 다들 네 옆에 서겠다고 밀치더라. 그걸로 답은 됐다.";
  return "";
}

// ── 학부모 상담: 엄마가 전해 주는 선생님 말씀 ─
function parentReport(s) {
  if (rel(s) >= 65) return "\"선생님이 니 얘기하다가 몇 번을 웃으시더라. 국어 시간에 엉뚱한 질문은 니가 제일 많이 한대. 그게 칭찬이래, 칭찬.\"";
  if (acad(s) < 50) return "\"성적표 펴시는디 엄마가 고개를 못 들겄더라. 근디 마지막에 그러시대. 쟈는 한 번 붙잡으면 끝까지 가는 애라고. 엄마는 그 말만 들고 왔다.\"";
  return "\"선생님이 축구를 엄마보다 더 잘 아시더라. 지난 경기 후반에 니가 뭐 했는지까지 다 말하시대. 교실에선 조용한 편이라고, 그것만 좀 걱정하셨어.\"";
}

// ── 공결 노트: 소년체전(6월 2주) 또는 중3 대표 소집(11월 3주)에서 돌아온 뒤 ─
function awayKind(s) {
  const info = turnInfo(s);
  if (!info) return null;
  const jc = s.jnCup;
  if (info.month === 6 && info.week === 2 && jc && jc.grade === info.grade && jc.log?.length) return "jn";
  const call = s.finale?.call;
  if (info.grade === 3 && info.month === 11 && info.week === 3 && call?.played && (call.tier === "u15" || call.tier === "golden")) return call.tier;
  return null;
}
function noteLine(s, kind) {
  if (kind === "u15") return "'국가대표 짝이라고 동네방네 자랑하는 중. 허락은 안 받음.'";
  if (kind === "golden") return "'골든에이지 다녀온 사람한테는 필기 대여료 두 배.'";
  const g = gradeOf(s);
  const goals = s.record.matches.filter(m => m.compId === "jn" && m.grade === g).reduce((a, m) => a + (m.goals || 0), 0);
  if (goals > 0) return "'중계 봤음. 골 넣은 거 실화냐.'";
  if (s.jnCup?.medal) return "'메달 축하. 근데 필기 이자는 받는다.'";
  return "'중계 봤음. 고생했다.'";
}

// ── 국어 시간 시 쓰기 (중2 9월 2주) ─
const POEMS = {
  goal: "「공이 그물에 닿기까지 / 1초가 걸렸다 / 나는 그 1초를 / 아직도 달리고 있다」",
  bench: "「벤치는 경기장에서 / 하늘이 제일 넓은 자리 / 오늘도 나는 / 구름의 공격 횟수를 센다」",
  gimbap: "「원정 가는 버스 안 / 은박지를 열면 / 시금치가 빠져 있다 / 엄마는 다 듣고 있었다」",
};
const poemChoice = (kind, fx) => ({
  fx, act: s => {
    markGrade("poem")(s);
    const posted = rel(s) >= 65 || acad(s) >= 65;
    (s.flags ||= {}).poem = { kind, posted, grade: gradeOf(s) };
  },
  result: s => `${POEMS[kind]} ${s.flags?.poem?.posted
    ? "며칠 뒤, 그 시가 복도 게시판에 붙었다. 이름 옆에 선생님 글씨로 작은 별이 하나 그려져 있다."
    : "돌려받은 원고지에 빨간 펜으로 한 줄. \"셋째 줄이 좋다. 다음엔 게시판이다.\""}`,
});
// 봉두예술제(12월 3주)에 덧붙는 한 줄
export function festivalPoemLine(state) {
  const p = state.flags?.poem;
  return p?.posted && p.grade === state.calendar.grade
    ? " 무대로 가는 복도, 게시판에 내 시가 아직 붙어 있다. 누가 그 밑에 연필로 '이거 쓴 사람 축구부 맞음?'이라고 적어 놨다."
    : "";
}

export const SCHOOL_EVENTS = [
  // 중1 3월 2주 (data/calendar.js). 예전 t_diary와 같은 이름 — 문장만 네 가지로
  { id: "t_diary", bg: "ev_diary1", fixed: true, who: "teacher",
    text: s => diary1Of(s).text,
    choices: [
      { mark: "diary_reply", label: "답을 적는다", fx: { teacher: 6, s: { "student.attitude": 1 } }, result: s => diary1Of(s).reply },
      { label: "그냥 넘긴다", fx: {}, result: "일기장을 덮었다. 다음 주에도 빨간 글씨는 한 줄씩 늘어 있었다." },
    ] },

  // 중2 3월 2주 (data/calendar.js)
  { id: "t_diary2", bg: "ev_diary2", fixed: true, who: "teacher",
    text: diary2Text,
    choices: [
      { label: "새 일기장 첫 장에 올해 목표를 적는다", fx: { teacher: 4, s: { "mental.focus": 1, "student.attitude": 1 } },
        result: "새 일기장 첫 장에 세 줄을 적었다. 축구 하나, 공부 하나, 그리고 하나는 비워 뒀다. \"비워 둔 건 뭐냐?\" \"연말에 채우려고요.\"" },
      { label: "작년 일기장을 처음부터 넘겨 본다", fx: { morale: 4, s: { "mental.confidence": 1 } },
        result: "입학식 날, 첫 훈련 날, 처음 졌던 날. 1년 전의 나는 생각보다 열심이었다. 조금 웃겼고, 조금 대견했다." },
      { label: "쑥스러워서 가방 깊숙이 넣는다", fx: { teacher: 1, morale: 1 },
        result: "가방 맨 밑에 쑤셔 넣었다. 그날 밤, 결국 이불 속에서 휴대폰 불빛으로 끝까지 다 읽었다." },
    ] },

  // 중3 3월 4주 (data/calendar.js). 3월 2주는 주장 선거라 뒤로 뺌
  { id: "t_lastyear", bg: "ev_lastyear", fixed: true, who: "teacher",
    text: "방과 후, 텅 빈 교실. 노을이 창으로 길게 들어온다. {teacher}께서 옆자리 의자를 끌어와 앉으신다. \"중학교 마지막 1년이다. 거창한 계획 말고. 딱 하나만 남기고 간다면, 뭘 남길래?\"",
    choices: [
      { label: "축구. 운동장에 다 쏟고 가겠습니다", act: s => { s.flags.lastWish = "soccer"; },
        fx: { teacher: 2, s: { "mental.competitive": 1, "mental.focus": 0.5 } },
        result: "\"좋다. 대신 교실에서 졸면 깨운다.\" 선생님이 수첩에 짧게 뭔가 적으셨다. 뭐라고 적었는지는 보이지 않았다." },
      { label: "공부. 성적표 한 번은 자랑해 보고 싶어요", act: s => { s.flags.lastWish = "study"; },
        fx: { teacher: 4, s: { "student.academic": 1, "student.attitude": 1 } },
        result: "선생님이 의외라는 듯 눈썹을 올리셨다. \"좋다. 그 말, 졸업식 날 다시 꺼낸다.\"" },
      { label: "친구들. 이 반이랑 끝까지 같이 가고 싶어요", act: s => { s.flags.lastWish = "friends"; },
        fx: { teacher: 3, morale: 3, s: { "mental.teamwork": 1.5 } },
        result: "선생님이 창밖 운동장을 한참 보시다가 고개를 끄덕이셨다. \"그게 제일 어려운 거다. 근데 제일 오래 남는다.\"" },
    ] },

  // 중2·중3 3월 1주: 진단평가
  { id: "diag_test", bg: "ev_diag_test", trigger: onWeeks("diag", [[3, 1], [3, 2]]), school: true, who: "narr", when: { grades: [2, 3] },
    text: s => gradeOf(s) === 2
      ? "새 학기 진단평가. 겨울방학 내내 공만 찼다. 시험지 첫 장을 넘기는데 작년에 배운 공식이 하나도 안 떠오른다. 옆자리 샤프 딸깍이는 소리만 크다."
      : "중3 진단평가. 시험지를 받자마자 뒤에서 누가 한숨을 쉰다. 마지막 1년의 첫 시험이다. 동계훈련 끝난 지 얼마 안 돼서, 다리보다 머리가 더 굳어 있다.",
    choices: withMark("diag", [
      { label: "아는 문제부터 빠르게 푼다", fx: { s: { "mental.focus": 1, "student.academic": 0.5 } },
        result: s => acad(s) >= 70
          ? "아는 문제부터 치고 나갔다. 생각보다 많이 남아 있었다. 며칠 뒤 {teacher}께서 결과지를 건네시며 한마디 하셨다. \"방학에 공만 찬 거 맞냐?\""
          : "아는 문제부터 풀었더니 금방 끝났다. 아는 게 별로 없었다는 뜻이다. {teacher}께서 결과지를 건네시며 말씀하셨다. \"출발선 확인했으면 됐다. 여기서부터다.\"" },
      { label: "한 문제도 안 버리고 끝까지 붙잡는다", fx: { fatigue: 3, teacher: 2, s: { "student.academic": 1.2 } },
        result: "종이 울릴 때까지 펜을 놓지 않았다. 반은 틀렸을 거다. 그래도 {teacher}께서 결과지 귀퉁이에 적어 주셨다. '끝까지 쓴 답이 제일 많은 사람.'" },
      { label: "적당히 찍고 엎드린다", fx: { fatigue: -4, teacher: -2, s: { "student.attitude": -0.5 } },
        result: "번호 다섯 개를 골고루 찍고 엎드렸다. 성적엔 안 들어간다더니, 결과지는 담임 선생님 책상 위에 고스란히 쌓였다." },
    ]) },

  // 중1·중2 4월 3주: 학부모 상담 주간 (중3은 9월 3자 진로 상담이 따로 있음)
  { id: "parent_talk", bg: "ev_parent_talk", trigger: onWeeks("parent", [[4, 3], [4, 4]]), school: true, who: "mom", when: { grades: [1, 2] },
    text: "저녁 식탁. 엄마가 숟가락을 내려놓으신다. \"오늘 상담 주간이라 학교 가서 선생님 뵙고 왔다잉.\" 아빠가 국을 뜨다 말고 나를 본다. 엄마 얼굴만 봐서는 좋은 얘기인지 아닌지 모르겠다.",
    choices: withMark("parent", [
      { label: "\"선생님이 뭐라셔?\" 하고 먼저 묻는다", fx: { morale: 3, teacher: 2 },
        result: s => `엄마가 기다렸다는 듯 입을 여신다. ${parentReport(s)} 밥 먹는 내내 귀가 뜨거웠다.` },
      { label: "모른 척 밥만 먹는다", fx: { fatigue: -2 },
        result: "국만 떠먹었다. 아빠가 그런 나를 보시더니 한마디 하셨다. \"들은 척이라도 해라. 엄마 오늘 미용실까지 들렀다 갔다.\"" },
      { label: "엄마랑 다음 시험 계획을 같이 짠다", fx: { morale: -1, s: { "student.academic": 1, "student.attitude": 1 } },
        result: "엄마가 달력을 가져오셨다. 경기 있는 주는 빨간색, 시험 있는 주는 파란색. 칠하고 보니 파란 칸이 생각보다 가까웠다." },
    ]) },

  // 5월 3주: 스승의 날 (학년마다 다른 장면. 소년체전에 가 있으면 다음 주 teacher_day_late)
  { id: "teacher_day1", bg: "ev_teacher_day1", trigger: onWeeks("tday", [[5, 3], [5, 4]], s => !(late(s) && jnAway(s))), school: true, who: "narr", when: { grades: [1] }, once: true,
    text: s => (late(s) ? "스승의 날이 주말에 걸려서 월요일 아침으로 미룬 작전. " : "스승의 날 아침. ") + "반 아이 하나가 가방에서 풍선 한 봉지를 몰래 꺼낸다. \"칠판 위쪽에 붙여야 하는데, 키 큰 사람이…\" 반 아이들 눈이 전부 나한테 꽂힌다. 선생님 오시기까지 10분.",
    choices: withMark("tday", [
      { label: "의자를 밟고 올라가 풍선을 붙인다", fx: { morale: 5, teacher: 3, s: { "mental.teamwork": 1 } },
        result: "풍선 열두 개를 붙이고 내려오는 순간 문이 열렸다. {teacher}께서 칠판 위를 올려다보시더니 한참 말이 없으셨다. \"…누가 이렇게 높이 붙였냐.\" 다들 나를 가리켰다." },
      { label: "복도 끝에서 망을 본다", fx: { morale: 4, teacher: 2, s: { "mental.focus": 0.5 } },
        result: "계단 아래에서 슬리퍼 소리가 올라왔다. \"온다!\" 교실로 뛰어 들어갔다. 입학하고 제일 빠른 출발이었다." },
      { label: "롤링페이퍼 내 칸을 고민해서 채운다", fx: { teacher: 5, s: { "student.academic": 0.5 } },
        result: "한 줄 쓰고 지우고, 또 지웠다. 결국 남긴 건 '국어 시간에 덜 졸겠습니다.' 선생님이 그 칸 앞에서 오래 멈춰 계셨다." },
    ]) },
  { id: "teacher_day2", bg: "ev_teacher_day2", trigger: onWeeks("tday", [[5, 3], [5, 4]], s => !(late(s) && jnAway(s))), school: true, who: "narr", when: { grades: [2] }, once: true,
    text: s => (late(s) ? "원정 일정에 밀려 한 주 늦어진 스승의 날 준비. 훈련 끝에 " : "스승의 날을 하루 앞둔 훈련 끝. ") + "축구부 2학년끼리 둘러앉았다. {teacher}께 사인볼을 드리자는 데까진 금방 정했는데, 공에 뭐라고 쓸지로 10분째 시끄럽다.",
    choices: withMark("tday", [
      { label: "다 같이 등번호와 사인으로 채운다", fx: { morale: 3, teacher: 4, s: { "mental.teamwork": 1.5 } },
        result: "공 한 바퀴를 사인으로 덮었다. 선생님은 그 공을 교탁 옆에 두셨다. 수업 중에 가끔 그 공을 손으로 굴리며 설명하신다." },
      { label: "한가운데 '국어도 열심히 하겠습니다'", fx: { morale: 2, teacher: 5, s: { "student.academic": 0.8 } },
        result: "받아 드신 선생님이 그 문장을 소리 내 읽으셨다. \"증거 남긴 거다, 너희.\" 반 아이들은 웃었고, 축구부만 못 웃었다." },
      { label: "공을 들고 교무실 앞에서 리프팅을 한다", fx: { morale: 5, teacher: 3, s: { "mental.confidence": 1 } },
        result: "교무실 앞 복도에서 리프팅 스무 개. 스물한 번째에 공을 선생님 품으로 띄웠다. 받으셨다. 의외로." },
    ]) },
  { id: "teacher_day3", bg: "ev_teacher_day3", trigger: onWeeks("tday", [[5, 3], [5, 4]], s => !(late(s) && jnAway(s))), school: true, who: "narr", when: { grades: [3] }, once: true,
    text: s => (late(s) ? "스승의 날이 주말이라 월요일로 미뤘다. 아침 교실, " : "스승의 날 아침. ") + "칠판 가득 반 아이들 글씨다. '{teacher}, 3년 동안 고생하셨습니다.' 교실에 들어오신 선생님이 칠판만 보고 서 계신다. 아무도 먼저 입을 못 뗀다. 누군가는 시작해야 하는데.",
    choices: withMark("tday", [
      { label: "먼저 박수를 친다", fx: { morale: 5, teacher: 4, s: { "mental.teamwork": 1 } },
        result: "내 박수가 제일 컸다. 곧 열댓 명의 박수가 따라왔다. 선생님은 칠판 쪽으로 돌아서서 안경을 닦으셨다. 오래 닦으셨다." },
      { label: "밤새 쓴 편지를 꺼내 드린다", fx: { teacher: 6, morale: 3 },
        result: "선생님은 편지를 그 자리에서 열려다 말고 주머니에 넣으셨다. \"이건 퇴근하고 읽는다. 여기서 읽으면 수업 못 한다.\"" },
      { label: "축구부답게 \"차렷, 경례!\"를 외친다", fx: { morale: 6, teacher: 3, s: { "mental.confidence": 1 } },
        result: "\"차렷! 선생님께 경례!\" 반 아이들이 운동부처럼 우렁차게 따라 했다. 선생님이 웃음을 참다 결국 터지셨다. \"국어 시간에도 이렇게 대답 좀 해라.\"" },
    ]) },
  // 소년체전에 가 있느라 스승의 날을 놓친 해 (돌아온 주는 체전 이야기가 먼저라, 밀리면 6월 1주)
  { id: "teacher_day_late", bg: "ev_teacher_day_late", school: true, who: "teacher", cool: 30,
    trigger: onWeeks("tlate", [[5, 4], [6, 1]], jnAway),
    text: "소년체전에서 돌아와 정신없이 며칠이 지났다. 교탁 옆 게시판에 롤링페이퍼가 아직 붙어 있다. 스승의 날에 반 아이들이 쓴 거다. 딱 한 칸이 비어 있다. 내 이름이 적힌 칸.",
    choices: withMark("tlate", [
      { label: "지금이라도 그 칸을 채운다", fx: { teacher: 5, morale: 3 },
        result: s => s.jnCup?.medal
          ? "'늦어서 죄송합니다. 대신 메달 얘기는 선생님께 제일 먼저 해 드릴게요.' 다음 날 그 밑에 빨간 글씨가 붙었다. \"메달 없어도 들으러 간다.\""
          : "'늦어서 죄송합니다. 체전 얘기는 선생님께 제일 먼저 해 드릴게요.' 다음 날 그 밑에 빨간 글씨가 붙었다. \"점심시간, 교무실. 다 듣는다.\"" },
      { label: "교무실로 직접 찾아간다", fx: { teacher: 6, s: { "mental.confidence": 0.5 } },
        result: "교무실 문을 두드렸다. 선생님이 의자를 돌려 앉으시더니 한 손으로 내 머리를 헝클어 놓으셨다. \"중계 다 봤다. 그걸로 선물 쳐 주마.\"" },
    ]) },

  // 6·9월 비 오는 날: 체육 시간이 국어 시간으로
  { id: "rainy_pe", bg: "ev_rainy_pe", school: true, who: "teacher", when: { months: [6, 9] }, weight: 8, cool: 30,
    text: "아침부터 장대비. 운동장이 호수가 됐다. 체육이 국어로 바뀌었다는 말에 반 전체가 책상에 엎어지는데, {teacher}께서 노트북을 켜신다. 화면에 축구 경기가 뜬다. \"오늘 해설은 축구부가 한다.\"",
    choices: [
      { label: "목소리를 깔고 해설을 시작한다", fx: { morale: 5, teacher: 3, s: { "mental.confidence": 1.5 } },
        result: "\"아, 왼쪽 측면! 여기서 크로스… 아닙니다, 다시 뒤로!\" 처음엔 웃던 아이들이 후반엔 진짜로 소리를 질렀다. 선생님이 칠판 구석에 적으셨다. '현장감: 만점.'" },
      { label: "칠판에 전술을 그려 가며 설명한다", fx: { teacher: 4, s: { "position": 0.5, "mental.focus": 0.5 } },
        result: "화살표와 동그라미로 칠판이 가득 찼다. 선생님이 맨 뒤에서 팔짱을 끼고 보시다가 고개를 끄덕이셨다. \"이걸 글로 옮기면 설명문이다. 다음 주 수행평가, 이거다.\"" },
      { label: "쑥스러워서 옆자리에 넘긴다", fx: { morale: 2, teacher: 1 },
        result: "볼펜을 마이크 삼아 옆자리에 넘겼다. 그 친구 해설은 엉망이었고, 그래서 제일 웃겼다. 비 오는 날이 이 정도면 나쁘지 않다." },
    ] },

  // 공결 노트: 학교를 비우고 돌아온 뒤 짝이 내미는 공책
  { id: "gongyeol_note", bg: "ev_gongyeol_note", school: true, who: "narr", cool: 20,
    trigger: s => !!awayKind(s) && !doneThisGrade(s, "note"),
    text: s => {
      const k = awayKind(s) || "jn";
      const head = k === "jn"
        ? "소년체전에 다녀온 사이 진도가 저만큼 나가 있다. 기말까지 2주. 막막해하는데 짝이 공책 한 권을 슥 밀어 준다. \"다 적어 놨어.\""
        : `${k === "u15" ? "대표팀 소집" : "골든에이지 훈련"}에 다녀온 사이 사흘 치 수업이 비었다. 짝이 공책을 내밀며 묻는다. "가서 밥은 잘 먹었냐?"`;
      return `${head} 맨 뒷장 귀퉁이에 작은 글씨가 있다. ${noteLine(s, k)}`;
    },
    choices: withMark("note", [
      { label: "귀퉁이에 답장을 적어 돌려준다", fx: { morale: 4, s: { "student.academic": 1.5 } },
        result: "'고맙다. 이자는 시험 끝나고 떡볶이로.' 돌려받은 공책 귀퉁이에 답이 또 와 있었다. '곱빼기로.'" },
      { label: "매점에서 빵을 사 온다", fx: { morale: 5, s: { "student.academic": 1, "mental.teamwork": 0.5 } },
        result: "소보로빵 두 개를 내밀었더니 짝이 하나를 도로 내 쪽으로 밀었다. \"반씩. 필기도 반은 네가 정리해.\"" },
      { label: "내 방식으로 다시 정리한다", fx: { fatigue: 4, s: { "student.academic": 2.2, "mental.focus": 0.5 } },
        result: "짝의 필기를 옮겨 적으며 모르는 데마다 동그라미를 쳤다. 동그라미가 열두 개. 다음 날 그 열두 개를 들고 {teacher}께 갔다." },
    ]) },

  // 중2 9월 2주: 국어 시간 시 쓰기 → 게시판에 붙으면 12월 봉두예술제에 한 줄
  { id: "poem_class", bg: "ev_poem_write", trigger: onWeeks("poem", [[9, 2], [9, 3]]), school: true, who: "teacher", when: { grades: [2] }, once: true,
    text: "국어 시간, {teacher}께서 원고지를 한 장씩 나눠 주신다. \"오늘 주제는 축구다. 축구부만 쓰라는 거 아니고, 다 같이.\" 반 아이들이 일제히 나를 돌아본다. \"{given|아/야}, 너는 세 편 써도 된다.\"",
    choices: [
      { label: "골 넣던 순간을 쓴다", ...poemChoice("goal", { teacher: 3, s: { "mental.confidence": 1, "student.academic": 0.8 } }) },
      { label: "벤치에서 본 하늘을 쓴다", ...poemChoice("bench", { teacher: 4, s: { "mental.focus": 1, "student.academic": 1 } }) },
      { label: "엄마 김밥을 쓴다", ...poemChoice("gimbap", { teacher: 3, morale: 4, s: { "student.academic": 0.8 } }) },
    ] },
];

// 새 이벤트 3종: 류봉두 선생님의 시험 내기(2부작), 유튜브 개인기 도전, 크로스바 내기
// 형식은 data/events.js와 같습니다. 여기서 새로 쓰는 표시:
//   resolve: (s) => ({ fx, result }) — 확률로 갈리는 선택. 한 번 뽑은 결과로 효과와 문장이 같이 정해짐 (js/engine/events.js)
//   trigger: (s) => true 인 주에 반드시 찾아옴 (앞선 선택을 이어받는 이야기)
//   priority: 날짜·상황으로 찾아오는 이야기끼리 겹칠 때 먼저 나오는 순서
import { turnInfo } from "../js/engine/calendar.js";
import { chance } from "../js/rng.js";

// ── 류봉두 선생님의 시험 내기 (§142) ─────────────────────
// 학기에 한 번. 1학기는 5월 시험 앞에만(7월 시험은 결과가 방학식 주라 벌칙이 방학에 걸림).
// 2학기는 첫 시험 앞에 반반 확률(저장 파일마다 고정), 안 왔으면 두 번째 시험 앞에.
// 중3 2학기는 첫 시험 앞에 '마지막 내기'(letter)로 반드시. 중1 1학기는 자유학기라 시험이 없음.
// 무엇을 거는지는 다섯 묶음(BET) 가운데 아직 안 쓴 것에서 뽑힘. 예전 저장 파일의 내기(kind 없음)는 아이스크림
import { seed01 } from "./school.js";

const examNextWeek = s => { const n = turnInfo(s, 1); return !!n?.exam && !n.exam.free; };
const nextExamName = s => turnInfo(s, 1)?.exam?.name || "정기시험";
const semKey = s => { const n = turnInfo(s, 1); return n ? `${n.grade}-${n.exam?.semester ?? n.semester}` : ""; };
const firstExamOfSem = s => [5, 10].includes(turnInfo(s, 1)?.month);
const lastBet = s => { const n = turnInfo(s, 1); return n?.grade === 3 && (n.exam?.semester ?? n.semester) === 2; };
function betSlot(s) {
  if (!examNextWeek(s) || s.flags?.teacherBet) return false;
  const key = semKey(s);
  if (s.flags?.betDone?.[key]) return false;
  if (lastBet(s)) return firstExamOfSem(s);
  if (turnInfo(s, 1)?.month <= 7) return firstExamOfSem(s);
  return firstExamOfSem(s) ? seed01(s, "bet" + key) < 0.5 : true;
}
const KINDS = ["ice", "tteok", "keeper", "picket"];
function kindFor(s) {
  if (lastBet(s)) return "letter";
  const used = s.flags?.betKinds || [];
  const pool = KINDS.filter(k => !used.includes(k));
  const list = pool.length ? pool : KINDS;
  return list[Math.floor(seed01(s, "betkind" + semKey(s)) * list.length) % list.length];
}
// 내기 목표: 지금 학업 + 3 (중1은 처음이라 + 2, 최대 95). 문장과 기록이 같은 값을 쓰도록 한 곳에서만 계산
const betTarget = s => Math.min(95, Math.round(s.player.stats.student.academic) + (turnInfo(s, 1)?.grade === 1 ? 2 : 3));
// 제안 내용은 처음 보여 줄 때 한 번 정해 두고(그림·문장·선택 결과가 같은 값을 쓰게), 그 주가 지나면 새로 정함
const offerOf = s => {
  const o = s.flags?.betOffer;
  if (o && o.turn === s.calendar.turn) return o;
  return (s.flags.betOffer = { turn: s.calendar.turn, kind: kindFor(s), target: betTarget(s), exam: nextExamName(s), grade: turnInfo(s, 1)?.grade });
};
// 제안을 받았든 거절했든 이번 학기 내기는 끝. 쓴 묶음은 다음 학기에 다시 안 나옴
function betTaken(s) {
  const o = s.flags.betOffer;
  ((s.flags.betDone ||= {}))[semKey(s)] = true;
  if (o?.kind) (s.flags.betKinds ||= []).push(o.kind);
  s.flags.betOffer = null;
}
const kindOf = s => s.flags?.teacherBet?.kind || "ice";
// 결과 판정: 그 시험 주에 받은 점수 (기록이 없으면 지금 학업)
const betScore = s => {
  const b = s.flags?.teacherBet;
  if (b && s.lastExam?.turn === b.examTurn && s.lastExam.score != null) return Math.round(s.lastExam.score);
  return Math.round(s.player.stats.student.academic);
};
// 내기가 걸려 있고 시험 주가 지났으면 결과 이야기. 8주가 지난 내기는 지운다 (묵은 이야기가 뒤늦게 튀어나오지 않게)
const betDue = s => {
  const b = s.flags?.teacherBet;
  if (!b || b.examTurn == null) return false;
  const gap = s.calendar.turn - b.examTurn;
  if (gap > 8) { s.flags.teacherBet = null; return false; }
  return gap > 0;
};
const betWon = s => { const b = s.flags?.teacherBet; return !!b && betScore(s) >= (b.target ?? 0); };
const T = s => s.flags?.teacherBet?.target ?? 0;
const GAP = s => Math.max(1, T(s) - betScore(s));

// 다섯 묶음. offer: 제안 / yes·no: 제안에 대한 답 / win·lose: 결과 장면 [문장, 선택지 둘]
// 선택지는 [이름, 효과, 결과 문장]. 이름에 쓰는 {betW0} 같은 자리는 js/engine/events.js eventVars가 채움
const BET = {
  ice: {
    bg: "ev_teacher_bet", winBg: "ev_teacher_bet", loseBg: "ev_bet_morning",
    offer: (o) => `종례 끝 무렵, {teacher}께서 교탁 위에 아이스크림 컵 하나를 올려놓으신다. 반 아이들 눈이 일제히 거기로 쏠린다. "{given|아/야}, 다음 주 ${o.exam}. 평균 ${o.target}점 넘기면 우리 반 전원 이거다. 못 넘기면? 2주 동안 아침 8시에 나랑 자습."`,
    yes: o => `선생님이 출석부 귀퉁이에 '${o.target}점'이라고 적으셨다. 반 아이들이 책상을 두드린다. 등 뒤에서 누가 속삭였다. "야, 진짜 해라."`,
    no: "\"그래, 억지로 걸 내기는 아니지.\" 선생님이 아이스크림을 도로 가방에 넣으셨다. 반 아이들 한숨이 교실 바닥에 깔렸다.",
    win: [s => `성적표가 나왔다. 평균 ${betScore(s)}점, 걸어 둔 ${T(s)}점을 넘겼다. 종례 시간, {teacher}께서 커다란 비닐봉지를 들고 들어오신다. 봉지 밖으로 냉기가 흘러나온다. "약속은 약속이다. 줄 서."`, [
      ["맨 앞에 서서 받는다", { morale: 10, teacher: 4, s: { "student.attitude": 2, "mental.confidence": 1 } },
        "제일 먼저 받았다. 선생님이 내 컵에만 숟가락을 꽂아 주셨다. \"오늘 주인공 몫.\""],
      ["봉지를 받아 반 아이들에게 나눠 준다", { morale: 8, teacher: 6, rel: { friend: 6 }, s: { "student.attitude": 2, "mental.teamwork": 1.5 } },
        "한 명씩 손에 쥐여 줬다. 마지막 하나가 남아 선생님께 내밀었더니 손사래를 치신다. \"됐다. 오늘 반 분위기 만든 사람이 먹어.\""]]],
    lose: [s => `성적표가 나왔다. 평균 ${betScore(s)}점. ${T(s)}점까지 ${GAP(s)}점이 모자랐다. {teacher}께서 분필을 내려놓으신다. "다음 주 월요일부터 2주. 아침 8시, 교실."`, [
      ["아침 8시보다 먼저 나와 앉는다", { fatigue: 10, morale: -2, teacher: 3, s: { "student.academic": 2, "student.attitude": 1 } },
        "월요일 아침 7시 55분. 불 꺼진 교실에 먼저 앉아 있었더니 선생님이 문을 열다 멈칫하셨다. \"…오늘은 내가 졌네.\" 2주 동안 국어 문제집 한 권이 끝났다."],
      ["틀린 문제부터 들고 간다", { fatigue: 8, morale: -1, teacher: 4, s: { "student.academic": 2 } },
        "자습 첫날, 틀린 문제를 들고 갔다. 선생님이 한참 보시더니 빨간 펜을 꺼내셨다. \"이건 실수고, 이건 모르는 거다. 모르는 것부터 하자.\""]]],
  },
  tteok: {
    bg: "ev_classroom_talk", winBg: "ev_bet_tteok", loseBg: "ev_bet_clean",
    offer: (o) => `종례 시간, {teacher}께서 칠판 구석에 떡볶이를 그리신다. 솜씨가 별로라 누가 "그거 김밥이에요?" 하고 묻는다. "떡볶이다. {given|아/야}, 다음 주 ${o.exam} 평균 ${o.target}점. 넘기면 성적표 나오는 날 우리 반 떡볶이 파티. 못 넘기면 일주일 동안 교실 청소는 너 혼자."`,
    yes: o => `대답이 나가기도 전에 반 아이들이 먼저 소리를 질렀다. 선생님이 떡볶이 그림 밑에 '${o.target}점'이라고 쓰시고, 시험 끝날 때까지 아무도 지우지 말라고 하셨다.`,
    no: "\"알았다.\" 선생님이 칠판의 떡볶이를 손바닥으로 쓱 지우셨다. 뒷자리에서 누가 아깝다고 중얼거렸다.",
    win: [s => `성적표가 나온 날 오후. 교실 뒤에 책상 네 개를 붙였다. {teacher}께서 휴대용 버너에 떡볶이 냄비를 올리신다. 평균 ${betScore(s)}점. 칠판 구석의 '${T(s)}점'은 아직 그대로다.`, [
      ["선생님 앞접시부터 챙겨 드린다", { morale: 8, teacher: 6, s: { "student.attitude": 1, "mental.teamwork": 1 } },
        "앞접시를 내밀자 선생님이 어묵 하나를 내 접시로 도로 옮기셨다. \"주인공이 먼저 먹어야지.\" 떡볶이는 좀 매웠고, 다들 물을 세 컵씩 마셨다."],
      ["다 같이 사진부터 찍자고 한다", { morale: 10, teacher: 3, rel: { friend: 5 }, s: { "mental.teamwork": 1.5 } },
        "떡볶이 냄비를 가운데 두고 다 같이 찍었다. 선생님은 사진 끝에 반쯤 잘려 나왔다. 그 사진이 한 달 동안 반 단톡방 프로필이었다."]]],
    lose: [s => `평균 ${betScore(s)}점. ${T(s)}점에 ${GAP(s)}점 모자랐다. 종례가 끝나자 {teacher}께서 대걸레를 내 자리 옆에 세워 두신다. "일주일. 창틀까지."`, [
      ["군말 없이 혼자 다 한다", { fatigue: 8, morale: -2, teacher: 4, s: { "student.attitude": 2 } },
        "닷새 동안 혼자 쓸고 닦았다. 마지막 날 바닥을 밀고 있는데, 교탁 위에 음료수 한 병이 놓여 있었다. 누가 뒀는지는 끝까지 안 알려 주셨다."],
      ["청소하면서 영어 단어를 외운다", { fatigue: 7, teacher: 2, s: { "student.academic": 1.5, "mental.focus": 0.5 } },
        "대걸레질 한 번에 단어 하나. 일주일에 백이십 개가 남았다. \"바닥보다 네 머리가 더 반짝이겠다.\" 선생님 말씀이다."]]],
  },
  keeper: {
    bg: "ev_classroom_talk", winBg: "ev_bet_keeper", loseBg: "ev_poem_recite",
    offer: (o) => `{teacher}께서 칠판에 골대 하나를 그리시더니 분필을 내려놓으신다. "다음 주 ${o.exam}. {given|이/가} 평균 ${o.target}점 넘기면, 그다음 체육 시간에 우리 반 대 선생님 팀 축구한다. 골키퍼는… 내가 선다." 교실이 뒤집어졌다. "대신 못 넘기면 국어 시간에 시 한 편 통째로 외워서 앞에 나와 읊는다."`,
    yes: () => "\"선생님, 다치셔도 몰라요.\" 누가 그러자 선생님이 안경을 고쳐 쓰셨다. \"대학 때 과 대표 골키퍼였다.\" 믿는 사람은 아무도 없었다.",
    no: "\"그래? 아쉽네. 장갑도 사 놨는데.\" 선생님이 진짜로 서랍에서 골키퍼 장갑을 꺼내 보이셨다. 반 아이들이 일제히 나를 쳐다봤다.",
    win: [s => `체육 시간, 우리 반 대 선생님 팀. 넥타이를 푼 {teacher}께서 장갑을 끼고 골대 앞에 서 계신다. 평균 ${betScore(s)}점이 만든 경기다. 마침 페널티킥. 반 아이들이 전부 나를 본다.`, [
      ["발 안쪽으로 살살 굴려 드린다", { morale: 6, teacher: 6, s: { "mental.teamwork": 1 } },
        "발 안쪽으로 살짝 굴렸다. 선생님이 몸을 날려 공을 끌어안으셨다. 바지에 흙이 잔뜩 묻었는데도, 그날 하루 종일 웃고 다니셨다."],
      ["진심으로 구석을 찌른다", { morale: 8, teacher: 3, s: { "mental.confidence": 1.5, "tech.shoot": 0.5 } },
        "골망이 출렁였다. 선생님은 반대쪽으로 넘어진 채 하늘을 보고 누워 계셨다. \"…다음 내기는 각오해라.\""]]],
    lose: [s => `평균 ${betScore(s)}점. ${T(s)}점에는 ${GAP(s)}점 못 미쳤다. 다음 국어 시간, {teacher}께서 시집 한 권을 내 책상에 올려놓으신다. "고르는 건 네 맘. 금요일까지."`, [
      ["제일 짧은 시를 고른다", { morale: 1, teacher: 1, s: { "student.academic": 0.8 } },
        "네 줄짜리 시를 골랐다. 금요일, 반 아이들 앞에서 15초 만에 끝냈다. 선생님이 웃으셨다. \"규칙 위반은 아니지.\""],
      ["제일 긴 시를 고른다", { fatigue: 4, teacher: 5, s: { "student.academic": 2, "mental.focus": 1, "mental.confidence": 1 } },
        "세 쪽짜리 시를 골랐다. 버스에서, 샤워하면서, 잠들기 전에 외웠다. 금요일, 마지막 줄까지 한 번도 막히지 않았다. 박수는 선생님이 제일 먼저 치셨다."]]],
  },
  picket: {
    bg: "ev_classroom_talk", winBg: "ev_bet_picket", loseBg: "ev_bet_board",
    offer: (o) => `"{given|아/야}, 선생님이 요즘 네 경기를 한 번도 못 봤다." {teacher}께서 출석부를 덮으신다. "다음 주 ${o.exam}, 평균 ${o.target}점. 넘기면 다음 경기에 선생님이 직접 간다. 피켓 들고. 못 넘기면 일주일 동안 국어 시간 판서는 네가 한다."`,
    yes: () => "반 아이들이 벌써 피켓 문구를 짜기 시작했다. \"'고흥의 메시' 어때요?\" 선생님이 고개를 저으셨다. \"문구는 내가 쓴다. 국어 선생님이다.\"",
    no: "\"부끄러워서 그러냐? 알았다.\" 선생님이 웃으며 출석부를 집어 드셨다. 그래도 문 앞에서 한 번 돌아보셨다. \"경기 일정은 알려 줘라.\"",
    win: [s => `평균 ${betScore(s)}점, ${T(s)}점을 넘겼다. 종례 시간, {teacher}께서 돌돌 만 하드보드지를 흔들어 보이신다. "다음 경기 언제냐?"`, [
      ["경기 날짜를 알려 드린다", { morale: 8, teacher: 4, s: { "mental.confidence": 1 } },
        "날짜를 불러 드렸다. 선생님이 탁상 달력에 동그라미를 두 번 치셨다. 피켓에 뭐라고 쓰셨는지는 끝까지 안 보여 주셨다."],
      ["\"너무 크게는 쓰지 마세요\" 하고 부탁드린다", { morale: 6, teacher: 5 },
        "\"글씨 크기는 국어 선생님 마음이다.\" 선생님이 피켓을 등 뒤로 숨기셨다. 반 아이들이 킥킥 웃었다."]]],
    lose: [s => `평균 ${betScore(s)}점. ${GAP(s)}점이 모자랐다. 다음 날 국어 시간, {teacher}께서 보드 마커 한 통을 내 책상에 올려놓으신다. "일주일. 글씨는 크고 바르게."`, [
      ["또박또박 받아 적는다", { fatigue: 3, teacher: 3, s: { "student.academic": 1.5, "student.attitude": 1 } },
        "칠판 앞에 서니 선생님 말씀이 한 글자도 안 빠지고 들어왔다. 받아 적으려면 들어야 하니까. 일주일 뒤, 내 공책 필기가 반에서 제일 빼곡했다."],
      ["글씨 대신 그림으로 정리해 본다", { morale: 2, teacher: 2, s: { "student.academic": 0.8, "mental.confidence": 1 } },
        "시에 나오는 장면을 칠판에 그렸다. 바다, 배, 그리고 왜인지 골대. 선생님이 한참 보시더니 지우지 말라고 하셨다. \"골대는 빼고.\""]]],
  },
  letter: {
    bg: "ev_classroom_talk", winBg: "ev_bet_letter", loseBg: "ev_bet_essay",
    offer: (o) => `종례 뒤 반 아이들이 다 나가고, {teacher}께서 부르신다. "{given|아/야}, 선생님이랑 하는 내기, 이번이 마지막이다." 교탁 위에 편지 봉투가 하나 놓인다. 아직 비어 있다. "${o.exam}, 평균 ${o.target}점. 넘기면 이 봉투 채워서 준다. 못 넘기면 졸업 문집에 원고 한 장 더 써라."`,
    yes: () => "\"하겠습니다.\" 선생님이 봉투를 도로 서랍에 넣으셨다. 서랍 닫히는 소리가 이상하게 오래 남았다.",
    no: "\"그래. 마지막이라 더 부담됐구나.\" 선생님은 봉투를 서랍에 넣으셨다. \"그래도 이건 버리지 않고 둔다.\"",
    win: [s => `평균 ${betScore(s)}점. 마지막 내기도 넘겼다. 그날 밤, 가방을 열어 보니 언제 넣으셨는지 모를 봉투 하나. 이번엔 두툼했다.`, [
      ["스탠드를 켜고 바로 읽는다", { morale: 10, teacher: 4, s: { "mental.confidence": 1.5 } },
        "선생님 글씨로 한 장 가득. 축구 얘기는 한 줄도 없고, 3년 동안 국어 시간에 내가 던진 엉뚱한 질문들만 적혀 있었다. 마지막 줄. \"그 질문들 덕에 선생님도 수업이 즐거웠다.\""],
      ["다 읽고 답장을 쓴다", { morale: 8, teacher: 5, s: { "mental.focus": 1 } },
        "두 번 읽고 펜을 들었다. '선생님께'까지 쓰고 한참을 못 나갔다. 새벽 한 시, 겨우 한 장을 채웠다. 다음 날 아침, 교무실 선생님 책상 위에 몰래 올려 두었다."]]],
    lose: [s => `평균 ${betScore(s)}점. 마지막 내기는 ${GAP(s)}점 차이로 졌다. {teacher}께서 원고지 한 묶음을 건네신다. "졸업 문집. 한 장 더. 주제는 자유."`, [
      ["3년 동안의 국어 시간을 쓴다", { morale: 2, teacher: 6, s: { "student.academic": 1.5 } },
        "졸던 날, 질문한 날, 발표를 망친 날. 쓰다 보니 원고지가 두 장이 됐다. 선생님은 그 글을 문집 맨 앞에 실으셨다."],
      ["축구 이야기를 쓴다", { morale: 2, teacher: 3, s: { "mental.confidence": 1, "mental.focus": 1 } },
        "첫 경기 벤치에서 본 하늘부터 썼다. 원고지가 모자랐다. 돌려받은 원고 끝에 빨간 펜으로 한 줄. \"다음 장은 고등학교 가서 써라.\""]]],
  },
};
// 중1 첫 내기에만 붙는 말
const firstNote = o => (o.grade === 1 ? " 선생님이 덧붙이신다. \"처음이니까 목표는 좀 낮게 잡았다.\"" : "");

// 선택지 이름 자리 ({betW0} {betW1} {betL0} {betL1}) — 이벤트 화면에서 채움
export function betVars(state) {
  const k = BET[kindOf(state)];
  return { betW0: k.win[1][0][0], betW1: k.win[1][1][0], betL0: k.lose[1][0][0], betL1: k.lose[1][1][0] };
}
// 피켓 (D 묶음): 다음 경기 시작 줄 (js/engine/match/tactics.js) / 경기 뒤 문자 (js/engine/season.js)
export const PICKET = {
  line: (num, given, score, far) => `${far ? "방학인데, 여기까지 오셨다. " : ""}관중석 맨 앞줄, 류봉두 선생님이 하드보드지 피켓을 머리 위로 드신다. 붓으로 쓴 큼지막한 글씨. "${num}번 ${given}! 평균 ${score}점의 발끝을 믿는다"`,
  bench: "벤치에 앉아 있는데도 피켓은 정확히 이쪽을 향해 있다.",
  teacher: {
    win: "피켓은 교무실 사물함 위에 세워 뒀다. 버리기엔 글씨가 너무 잘 써졌다.\n\n이기니까 선생님 목이 다 쉬었다.",
    draw: "비긴 경기도 끝까지 볼 만하더라. 피켓은 다음에 또 쓸 수 있게 잘 말아 뒀다.",
    loss: "졌어도 선생님은 오늘 경기 재밌게 봤다. 피켓은 버리지 않는다. 다음에 또 들고 간다.",
  },
  mail: {
    win: "선생님 피켓 사진 반단톡에 올라옴 ㅋㅋㅋ\n이겼으니까 오늘은 안 놀림\n근데 글씨 진짜 크더라",
    draw: "선생님 피켓 반단톡에 올라옴 ㅋㅋ\n비긴 거 선생님이 더 아쉬워하심\n교무실에서 \"후반 그 패스만 들어갔으면\" 하면서 해설 중이래",
    loss: "선생님 피켓 사진 반단톡에 올라옴\n졌는데도 끝까지 들고 계셨대\n내일 국어 시간에 선생님 아무 말 안 하실 거니까 너도 하지 마",
  },
};

// 피켓을 들고 오시는 경기: 내기에 이긴 뒤 처음 열리는 고흥FC 경기 (대표 소집·소년체전·고교 연습경기·초등부 경기는 빼고). 12주가 지나면 없던 일로
export function picketOn(state, fx) {
  const pk = state.flags?.picket;
  if (!pk) return null;
  if (state.calendar.turn - pk.turn > 12) { state.flags.picket = null; return null; }
  if (fx.sel || fx.jn || fx.comp === "jn" || fx.comp === "hs" || fx.elementary) return null;
  return pk;
}

const clearBet = s => { if (s.flags) s.flags.teacherBet = null; };
const settle = (kind, side, i) => s => {
  const c = BET[kind][side][1][i];
  return { fx: c[1], result: c[2] };
};
const resultChoices = side => [0, 1].map(i => ({
  label: `{bet${side === "win" ? "W" : "L"}${i}}`,
  act: s => {
    if (side === "win" && kindOf(s) === "picket") s.flags.picket = { turn: s.calendar.turn, score: betScore(s) };
    if (side === "win" && kindOf(s) === "letter") s.flags.betLetter = true;
    s.flags.betResult = { kind: kindOf(s), won: side === "win", turn: s.calendar.turn };
  },
  resolve: s => { const r = settle(kindOf(s), side, i)(s); clearBet(s); return r; },
}));

export const EVENTS_NEW = [
  // ── 류봉두 선생님의 시험 내기 (1화: 제안 / 2화: 결과 — 성공·실패로 나눠 둠) ──
  { id: "teacher_bet_start", bg: s => BET[offerOf(s).kind].bg, who: "teacher", school: true, cool: 4, priority: 1,
    trigger: betSlot,
    text: s => { const o = offerOf(s); return BET[o.kind].offer(o) + firstNote(o); },
    choices: [
      { label: "해 보겠습니다", fx: { teacher: 3, morale: 4 },
        act: s => {
          const o = offerOf(s);
          s.flags.teacherBet = { target: o.target, kind: o.kind, examTurn: s.calendar.turn + 1, startTurn: s.calendar.turn };
        },
        result: s => { const o = offerOf(s); const r = BET[o.kind].yes(o); betTaken(s); return r; } },
      { label: "부담스러워서 못 하겠습니다", fx: { teacher: -1, morale: -1, s: { "student.attitude": -1 } },
        result: s => { const r = BET[offerOf(s).kind].no; betTaken(s); return r; } },
    ] },

  // 내기가 걸린 주의 성적이 목표를 넘겼을 때만 열림
  { id: "teacher_bet_win", bg: s => BET[kindOf(s)].winBg, who: "teacher", school: true, cool: 4, priority: 3,
    trigger: s => betDue(s) && betWon(s),
    text: s => BET[kindOf(s)].win[0](s),
    choices: resultChoices("win") },

  // 목표에 닿지 못한 주에만 열림
  { id: "teacher_bet_lose", bg: s => BET[kindOf(s)].loseBg, who: "teacher", school: true, cool: 4, priority: 3,
    trigger: s => betDue(s) && !betWon(s),
    text: s => BET[kindOf(s)].lose[0](s),
    choices: resultChoices("lose") },

  // ── 유튜브 무회전 킥 따라 하기 (하이리스크 하이리턴) ────────────────
  { id: "trick_kick_challenge", bg: "ev_trick_kick", school: true, who: "friend", needs: "friend", weight: 2.2, cool: 16,
    text: "쉬는 시간, {friend|이/가} 휴대폰을 들이민다. \"야, 이거 봐. 무회전 킥이래. 조회수가 300만이야.\" 화면 속 선수가 공을 발등에 얹고 발목을 비틀자, 공이 회전 한 번 없이 일직선으로 날아간다. {friend|은/는} 운동장 쪽을 힐끗 본다. \"한 번 해 볼래?\"",
    choices: [
      { label: "해 본다 (성공하면 대박)", resolve: s => chance(0.4)
        ? { fx: { morale: 10, rel: { friend: 6 }, s: { "tech.dribble": 3, "tech.shoot": 3 } },
            result: "여섯 번째 시도. 발등에 붙인 공이 회전 없이 쭉 뻗어 나갔다. 골대를 한참 지나서야 떨어졌지만, 방향은 정확했다. {friend|이/가} 소리를 질렀다. 오늘만큼은 내가 영상 속 그 선수다." }
        : { fx: { fatigue: 10, morale: -5 },
            result: "공을 밟고 그대로 엉덩방아를 찧었다. 그 꼴을 {friend|이/가} 웃으면서 찍고 있다. 무회전은커녕 무게중심도 못 잡았다. 발등이 얼얼하다." } },
      { label: "기본기부터 다시 다진다", fx: { fatigue: 2, s: { "tech.firstTouch": 1, "position": 0.3 } },
        result: "개인기 대신 벽 리프팅을 백 번 했다. 화려하진 않아도, 발등에 공이 붙는 느낌이 조금 달라졌다. {friend|은/는} \"너 진짜 재미없다\"며 웃었다." },
    ] },

  // ── 크로스바 맞히기 1:1 내기 (하이리스크 하이리턴) ──────────────────
  { id: "crossbar_bet", bg: "ev_crossbar", who: "friend", needs: "friend", weight: 2, cool: 14,
    text: "훈련이 끝난 골대 앞. {friend|이/가} 공을 발밑에 두고 다섯 손가락을 편다. \"크로스바 맞히기, 한 번에 음료수 한 병. 진 쪽이 다음 훈련 물통 담당. 어때, 자신 있어?\" 노을이 골대 위 철망에 걸려 반짝인다.",
    choices: [
      { label: "골대를 노린다", resolve: s => chance(0.5)
        ? { fx: { morale: 12, s: { "tech.shoot": 2, "mental.competitive": 2 } },
            result: "발등으로 감아 찬 공이 골대를 스치며 위로 솟았다. '딸그랑' 소리가 났다. {friend|이/가} 두 손을 머리에 올리고 그대로 주저앉았다. 오늘 훈련의 마지막 장면이 이걸로 정해졌다." }
        : { fx: { fatigue: 12, morale: -6 },
            result: "세 번을 찼고 세 번 다 골망을 흔들었다. 크로스바는 늘 손가락 두 마디만큼 위였다. {friend|이/가} 웃으며 물통 두 개를 내 앞에 놓았다. 다음 훈련은 내가 물통 담당이다." } },
      { label: "구경만 하며 쉰다", fx: { fatigue: -3 },
        result: "잔디에 누워 {friend|이/가} 차는 공을 올려다봤다. 세 번 중 한 번 맞혔다. 웃으면서도 손끝이 근질거렸지만, 다친 데 없이 하루가 끝났다." },
    ] },
];

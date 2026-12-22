// 졸업 전에 끝날 수 있는 이야기 (§149). 조건과 단계는 js/engine/exit.js
// 퇴부: exit_warn1(첫 경고) → exit_warn2(마지막 경고) → exit_expel(유니폼 반납, 엔딩 '반납한 유니폼')
// 그만두기 권유: exit_quit(감독님 면담) → 그만두면 엔딩 '내려놓은 축구화'. "생각할 시간"을 고르면 3주 뒤 exit_quit 다시
import { conductInfo, slumpInfo, warned, endEarly, slumpTalked } from "../js/engine/exit.js";
import { person } from "../js/engine/relations.js";

const pend = s => conductInfo(s).pending;
const why = s => conductInfo(s).reason;
const talk = s => slumpInfo(s).pending;
const fr = s => person(s, "friend");
const frClose = s => (fr(s)?.value ?? 0) >= 60;

// 두 면담이 함께 쓰는 선택지
const QUIT = { label: "그만두겠습니다",
  act: s => { const t = talk(s), si = slumpInfo(s); const th = t.why === "think"; endEarly(s, "quit", { why: th ? si.prevWhy || "streak" : t.why, avg: th ? si.prevAvg : t.avg ?? null, n: th ? si.prevN : t.n ?? null, yearGrade: th ? si.prevGrade : t.grade ?? null, thought: th }); },
  result: "{coach}님이 한참 운동장 쪽을 보셨다. \"…그래. 네가 정했으면 됐다. 다 못 채웠다고 실패한 거 아니다. 공 차고 싶으면 언제든 와라.\"" };
const KEEP = { label: "한 번만 더 해 보겠습니다", act: s => slumpTalked(s, true), fx: { morale: 6, coach: 3 },
  result: s => `"좋다." {coach}님이 무릎을 짚고 일어나셨다. "평점은 잊어라. 다음 경기는 공 한 번 더 만지는 것만 생각해."${s.player.condition.fatigue >= 55 ? " 몇 걸음 가다 돌아보신다. \"그리고 너 요즘 얼굴이 피곤해 보인다. 이번 주는 좀 자라.\"" : ""}` };

export const EVENTS_EXIT = [
  // ── 첫 경고 ──
  { id: "exit_warn1", bg: "ev_coach_talk", who: "coach", cool: 1, priority: 6, trigger: s => pend(s) === 1,
    text: s => why(s) === "attitude"
      ? "훈련이 끝난 저녁, {coach}님이 감독실로 부르셨다. 책상 위에 교무실에서 온 쪽지가 놓여 있다.\n\n\"수업 시간에 엎드려 잔다, 숙제를 안 낸다. 담임 선생님께 벌써 몇 번째 듣는 얘기냐.\" 쪽지를 손가락으로 두 번 두드리신다. \"운동장 밖에서 무너지면 운동장 안에서도 무너진다.\""
      : "훈련이 끝난 저녁, {coach}님이 감독실로 부르셨다. 책상 위에 출석부가 펼쳐져 있다. 내 이름 옆 칸이 몇 주째 비어 있다.\n\n\"요즘 운동장에서 네 얼굴 보기가 힘들다. 몇 주째냐.\"\n\n대답할 말이 떠오르지 않는다.",
    choices: [
      { label: "죄송합니다. 내일부터 나오겠습니다", act: warned, fx: { coach: 3, morale: -2 },
        result: "\"말은 쉽다. 6주 동안 보겠다.\" 감독실 문을 닫고 나오는데 다리에 힘이 하나도 없다." },
      { label: "요즘 좀 힘들어서요…", act: warned, fx: { morale: 4 },
        result: "{coach}님이 한참 말이 없으시다가 의자를 당겨 앉으셨다. \"힘든 건 말을 해라. 말 안 하면 모른다. 쉬는 것도 훈련이지만, 쉬는 거랑 안 나오는 건 다르다.\"" },
      { label: "아무 말 없이 고개만 숙인다", act: warned, fx: { coach: -3 },
        result: "\"…가 봐라.\" 문을 닫는 소리가 생각보다 크게 났다." },
    ] },

  // ── 마지막 경고 ──
  { id: "exit_warn2", bg: "ev_coach_talk", who: "coach", cool: 1, priority: 6, trigger: s => pend(s) === 2,
    text: s => `어젯밤 엄마가 말없이 휴대폰을 내미셨다. 통화 목록 맨 위에 '고흥FC 감독님'이 있었다.\n\n오늘 아침 감독실. {coach}님은 이번에는 앉으라는 말도 하지 않으셨다.\n\n"${why(s) === "attitude" ? "담임 선생님하고도 이야기했다. 달라진 게 없더라." : "6주 동안 봤다. 달라진 게 없더라."} 이번이 마지막이다. 다음에도 이러면 유니폼 가져와라."`,
    choices: [
      { label: "다시는 이런 일 없게 하겠습니다", act: warned, fx: { coach: 2, morale: -3 },
        result: "\"그 말, 지난번에도 들었다.\" {coach}님이 출석부를 덮으셨다. \"이번엔 말 말고 보여 줘라.\"" },
      { label: "열심히 하고 싶은데, 잘 안 돼요", act: warned, fx: { morale: 3 },
        result: "{coach}님이 처음으로 한숨을 쉬셨다. \"그럼 일주일에 한 번만 나와라. 공 한 번 차고 가도 된다. 거기서부터 다시 하자.\"" },
      { label: "…알겠습니다", act: warned, fx: { morale: -2 },
        result: s => `짧은 대답. {coach}님은 더 묻지 않으셨다.${fr(s) ? " 복도 끝에서 {friend|이/가} 기다리고 있었다. 아무것도 묻지 않고 옆에서 같이 걸었다." : ""}` },
    ] },

  // ── 유니폼 반납 (퇴부) ──
  { id: "exit_expel", bg: "ev_coach_talk", who: "coach", cool: 1, priority: 7, trigger: s => pend(s) === 3,
    text: "감독실 책상 위에 빈 상자가 하나 놓여 있다.\n\n\"두 번 말했다.\" {coach}님 목소리는 화가 났다기보다 지쳐 있었다. \"유니폼, 내일까지 가져와라. 사물함도 비우고.\"",
    choices: [
      { label: "말없이 고개를 숙인다", act: s => endEarly(s, "expelled", { reason: why(s) }),
        result: "\"…알겠습니다.\" 그 한마디가 목에서 잘 나오지 않았다." },
      { label: "한 번만 더 기회를 주세요", act: s => endEarly(s, "expelled", { reason: why(s), begged: true }),
        result: "\"기회는 두 번 줬다.\" {coach}님이 창밖 운동장으로 고개를 돌리셨다. \"다음 기회는 다른 데서, 네 손으로 만들어라.\"" },
      { label: "동료들한테 인사라도 하게 해 주세요", act: s => endEarly(s, "expelled", { reason: why(s), farewell: true }),
        result: "\"그래. 그건 해라.\" 라커룸 문을 열자 떠들던 소리가 뚝 끊겼다." },
    ] },

  // ── 그만두기 권유 (감독님 면담) ──
  { id: "exit_quit", bg: s => talk(s)?.why === "year" ? "ev_coach_talk" : "ev_bench", who: "coach", cool: 1, priority: 5, trigger: s => !!talk(s) && talk(s).why !== "think" && !pend(s),
    text: s => {
      const t = talk(s), again = slumpInfo(s).talks > 0 ? "\"지난번에 한 번만 더 해 보겠다고 했지.\" " : "";
      if (t.why === "year") return `새 학년 첫 주, {coach}님과 한 명씩 면담하는 날. 책상 위에 지난 1년 치 기록지가 놓여 있다.\n\n${again}"중${t.grade} 공식 경기 ${t.n}경기, 평균 평점 ${t.avg.toFixed(2)}." {coach}님이 기록지를 덮으셨다.\n\n"숫자가 전부는 아니다. 그래도 이 숫자를 보고 네가 무슨 생각을 하는지는 알아야겠다. 축구, 계속할 거냐."`;
      return `월요일 훈련이 끝나고 {coach}님이 따로 부르셨다. 다들 돌아간 운동장, 벤치에 나란히 앉았다.\n\n${again}"${t.n}경기째 평점이 6점을 못 넘는다. 너도 알지."\n\n잠깐 말이 끊긴다. "그만두라는 얘기가 아니다. 계속할지 말지, 한 번은 네 입으로 듣고 싶어서 그런다."`;
    },
    choices: [
      QUIT,
      KEEP,
      { label: "생각할 시간을 주세요", act: s => slumpTalked(s, "think"), fx: { morale: -2 },
        result: "\"그래. 3주 주마. 대신 그동안 훈련은 빠지지 마라.\"" },
    ] },

  // ── 3주 뒤 다시 ──
  { id: "exit_quit_think", bg: "ev_bench", who: "coach", cool: 1, priority: 5, trigger: s => talk(s)?.why === "think" && !pend(s),
    text: s => `3주가 지났다. 훈련이 끝나고 공을 정리하던 {coach}님이 손을 멈추고 물으셨다.\n\n"생각은 좀 해 봤냐."${frClose(s) ? "\n\n그사이 {friend|은/는} 저녁마다 운동장에 남아 패스를 받아 줬다. 이유는 한 번도 묻지 않았다." : ""}`,
    choices: [QUIT, KEEP] },
];

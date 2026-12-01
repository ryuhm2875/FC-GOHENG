// 일상 메시지. 한 주가 끝나면 가끔 하나씩 옵니다. 자유롭게 고치거나 더하셔도 됩니다.
//
// from : mom 엄마, dad 아빠, teacher 담임, coach 감독, assist 코치, group 단톡방, news 고흥 소식,
//        friend 단짝 친구, rival 라이벌, mentor 멘토 선배, junior 후배
// when : months 달 / grades 학년 (없으면 언제나)
// cond : 게임 상태를 보고 true일 때만
// school: true면 학기 중에만 (방학에는 숙제·급식·수업 이야기가 오지 않음)
// body 안의 {name} 나, {friend} {rival} {mentor} {junior} {mate} 동료, {coach} {assistant} {teacher}
// {name|이/가} 처럼 쓰면 받침에 맞는 조사가 붙습니다.

import { turnInfo } from "../js/engine/calendar.js";
// 이번 주에 경기가 있는지 / 이번 주가 시험 주간인지 / 시험이 막 끝났는지
const matchWeek = s => !!turnInfo(s)?.match;
const examWeek = s => { const n = turnInfo(s); return !!n?.exam && !n.exam.free; };
const afterExam = s => !!s.lastExam && s.calendar.turn - s.lastExam.turn <= 1;
// 지난주에 치른 경기 (없거나 오래됐으면 null)
const last = s => { const m = s.record.matches.at(-1); return m && m.turn >= s.calendar.turn - 1 ? m : null; };

export const LIFE = [
  // ── 엄마 ──
  { id: "mom_food", from: "mom", title: "냉장고 열어 봐", body: "닭가슴살 삶아 놨어\n컵라면 먹지 말고잉\n\n밥 두 공기. 꼭." },
  { id: "mom_rain", from: "mom", when: { months: [6, 7, 8] }, title: "우산 챙겼어?", body: "오후에 비 온단다 ☔\n젖은 채로 버스 타지 말고 엄마 불러잉" },
  { id: "mom_cold", from: "mom", when: { months: [12, 1, 2] }, title: "목도리", body: "현관에 목도리 걸어 놨어\n운동장 바람 장난 아니랑께\n감기 걸리면 너만 손해야" },
  { id: "mom_laundry", from: "mom", title: "유니폼", body: "주황색 유니폼 흙물이 안 빠져 😅\n벗자마자 물에 담가 놔\n엄마 손목 나간다잉" },
  { id: "mom_proud", from: "mom", cond: s => (s.record.goals || 0) >= 3, title: "아빠가 자랑하더라", body: "아빠가 회사에서 니 골 영상 보여 주고 다닌대\n모른 척해 줘\n엄청 좋아하셔 ㅎㅎ" },
  { id: "mom_sleep", from: "mom", cond: s => s.player.condition.fatigue >= 50, title: "불 끄고 자", body: "새벽 1시에 방에 불 켜져 있던디\n폰 보는 거 다 알아\n키는 잘 때 크는 거여" },
  { id: "mom_exam", from: "mom", cond: examWeek, title: "시험 기간이지?", body: "시험 끝나면 먹고 싶은 거 말해\n고기든 회든\n\n대신 이번 주는 폰 엄마한테 맡기자잉" },
  // ── 아빠 ──
  { id: "dad_watch", from: "dad", cond: matchWeek, title: "이번 주 경기", body: "이번 주는 아빠가 꼭 보러 간다.\n관중석에서 소리 지르는 아재 있으면 아빠다.\n창피해하지 말고잉." },
  { id: "dad_boots", from: "dad", cond: s => s.calendar.turn > 10, title: "축구화", body: "축구화 밑창 다 닳았드라.\n주말에 순천 가서 하나 보자.\n…너무 비싼 건 안 된다." },
  { id: "dad_fish", from: "dad", when: { months: [9, 10] }, title: "녹동항", body: "주말에 녹동항 가서 전어 먹자.\n가을 전어는 집 나간 며느리도 돌아온다 안 하드냐.\n훈련 끝나고 와라." },
  { id: "dad_talk", from: "dad", cond: s => s.player.condition.morale < 45, title: "아빠도 그랬다", body: "아빠도 회사 처음 들어가서 2년 동안 일다운 일 하나 못 맡았다.\n그때 그만뒀으면 지금 니한테 할 말도 없었것제.\n\n밥 먹고 산책이나 하자." },
  // ── 친구 ──
  { id: "fr_pcroom", from: "friend", title: "ㅋㅋㅋ", body: "야\n훈련끝나고 pc방ㄱ?\n1시간만\n너 피파는 실제랑 다른지 보자 ㅋㅋ" },
  { id: "fr_homework", from: "friend", school: true, title: "수학 숙제 몇 쪽까지야", body: "야야\n숙제 62쪽까지임 64쪽까지임??\n진짜 몰라서 그럼\n빨리 ㅠㅠ" },
  { id: "fr_goal", from: "friend", cond: s => last(s)?.goals > 0, title: "야 미쳤다", body: "야 니 골 영상 단톡에 돌고있음 ㅋㅋㅋ\n반애들 다봄\n내일 사인해줘라 ㄹㅇ" },
  { id: "fr_bench", from: "friend", cond: s => last(s)?.status === "bench", title: "괜찮냐", body: "오늘 못뛰어서 속상하지\n다음엔 뛰겠지 뭐\n떡볶이 ㄱ 내가쏨" },
  { id: "fr_crush", from: "friend", school: true, title: "비밀인데", body: "야\n도서부 걔 있잖아\n걔가 너 축구하는거 보러 운동장 왔었대\nㄹㅇ임\n나한테 들었다고 하지마라 ㅋㅋ" },
  { id: "fr_cafe", from: "friend", when: { months: [7, 8] }, title: "덥다", body: "더워 죽겠다 진짜\n훈련끝나고 편의점앞 ㄱ\n아이스크림 먹으면서 바닷바람 맞자" },
  // ── 라이벌 ──
  { id: "rv_challenge", from: "rival", title: "내일 일찍 나와", body: "내일 7시 운동장.\n슈팅 100개. 지는 사람 음료수.\n안 오면 진 걸로 한다 ㅋ" },
  { id: "rv_respect", from: "rival", cond: s => last(s)?.rating >= 7.5, title: "…", body: "오늘 좀 하더라.\n인정은 오늘만." },
  { id: "rv_number", from: "rival", when: { grades: [2] }, title: "내년에", body: "내년 10번 내 거다.\n미리 말해 둠 ㅋ" },
  // ── 멘토 선배 ──
  { id: "mt_tip_first", from: "mentor", title: "첫 터치", body: "공 받기 전에 어깨 너머로 한 번 봐라. 받고 나서 보면 늦다. 이것만 고쳐도 반은 간다." },
  { id: "mt_tip_rest", from: "mentor", cond: s => s.player.condition.fatigue >= 60, title: "형 말 들어", body: "나도 1학년 때 매일 개인훈련 했다가 발목 나갔다. 쉬는 것도 훈련이다. 이번 주 하루는 그냥 자라." },
  { id: "mt_shoes", from: "mentor", title: "축구화 끈", body: "경기 전에 축구화 끈 두 번 묶어라. 나 작년 결승에서 끈이 풀려서 결정적인 찬스를 놓쳤다. 아직도 생각난다." },
  { id: "mt_exam", from: "mentor", cond: afterExam, title: "성적표 나왔냐", body: "형 작년에 공부 안 해서 대회 하나 못 나갔다. 너는 그러지 마라. 진짜 후회한다." },
  // ── 후배 ──
  { id: "jr_thanks", from: "junior", title: "형!!", body: "형 오늘 알려 주신 대로 해 봤는데 코치님이 잘했다고 하셨어요!! 감사합니다 ㅠㅠ" },
  { id: "jr_ask", from: "junior", title: "질문 있어요", body: "형 혹시 왼발 연습 어떻게 하셨어요? 저 왼발로 차면 공이 자꾸 옆으로 가요…" },
  { id: "jr_scared", from: "junior", title: "형 저 이번 주 선발이래요", body: "떨려서 잠이 안 와요. 형은 처음 선발 때 어땠어요?" },
  // ── 담임 선생님 ──
  { id: "tc_notice", from: "teacher", title: "가정통신문", body: "내일까지 가정통신문 회신서 가져오기. 축구부라고 안 봐준다. 부모님 서명 꼭 받아 오고." },
  { id: "tc_cleaning", from: "teacher", title: "청소 당번", body: "이번 주 교실 청소 당번이다. 훈련 때문에 바쁜 건 아는데, 반 친구들이 대신하면 서운하겠지?" },
  { id: "tc_book", from: "teacher", title: "이번 주 한 문장", body: "\"넘어지는 건 실패가 아니다. 그대로 누워 있는 게 실패다.\"\n\n국어 시간에 읽은 문장인데, 너 생각나서 보낸다." },
  { id: "tc_good", from: "teacher", cond: s => (s.relations.teacher ?? 50) >= 65, title: "수업 시간에", body: "요즘 수업 시간에 눈빛이 달라졌더라. 피곤할 텐데 대단하다. 선생님이 다 보고 있어." },
  { id: "tc_seat", from: "teacher", when: { months: [3, 9] }, title: "자리 바꾸기", body: "이번 달 자리 바꾼다. 창가 자리 원하면 일찍 와. 운동장 보이는 자리 좋아하잖아." },
  // ── 친구 (추가) ──
  { id: "fr_lunch", from: "friend", school: true, title: "급식 뭐 나와?", body: "내일 급식 돈까스임!!!\n아침훈련땜에 늦으면 내가 니꺼까지 챙겨둠 ㅋㅋ" },
  { id: "fr_game", from: "friend", cond: s => last(s)?.result === "승", title: "이겼다 ㅋㅋ", body: "반단톡에 벌써 결과 올라옴 ㅋㅋ\n다들 니얘기중\n내일 학교오면 좀 으쓱해도 됨" },
  { id: "fr_loss", from: "friend", cond: s => last(s)?.result === "패", title: "괜찮아?", body: "오늘 진거 너무 오래 생각하지마\n니 이럴때 말 안하는거 앎\n그냥 편의점앞으로 나와\n말 안해도 됨" },
  { id: "fr_exam_after", from: "friend", cond: afterExam, title: "시험 끝!!!", body: "시험 끝!!!!!\n오늘은 축구얘기 금지 공부얘기도 금지\n노래방 ㄱㄱ" },
  { id: "fr_sleepy", from: "friend", school: true, cond: s => s.player.condition.fatigue >= 55, title: "야 너 수업 시간에", body: "니 오늘 3교시에 졸다가 이름 불렸잖아 ㅋㅋㅋㅋ\n훈련 너무 빡센거 아님?" },
  // ── 라이벌 (추가) ──
  { id: "rv_loss", from: "rival", cond: s => last(s)?.rating != null && last(s).rating < 6, title: "오늘", body: "오늘… 나도 별로였다.\n다음 주는 둘 다 잘하자.\n이런 말 처음이니까 캡처하지 마라." },
  { id: "rv_extra", from: "rival", title: "봤냐", body: "나 어제 혼자 남아서 프리킥 50개 찼다.\n너는 뭐 했냐 ㅋ" },
  { id: "rv_start", from: "rival", cond: s => last(s)?.status === "start", title: "선발", body: "이번엔 니가 선발이네.\n다음엔 내 차례다." },
  // ── 멘토 선배 (추가) ──
  { id: "mt_bus", from: "mentor", title: "원정 버스", body: "원정 가는 버스에서는 자라. 휴대폰 보지 말고. 경기 전 30분이 그날 다리를 정한다." },
  { id: "mt_bench", from: "mentor", cond: s => ["bench", "sub"].includes(last(s)?.status), title: "형도 그랬다", body: "형도 1학년 땐 물병만 날랐다. 근데 벤치에서 본 게 나중에 다 쓸모 있더라. 형들 움직임 하나만 훔쳐 와라." },
  { id: "mt_goal", from: "mentor", cond: s => last(s)?.goals > 0, title: "골 축하한다", body: "골 넣은 날일수록 집에 가서 잘 자라. 들뜬 채로 다음 경기 가면 꼭 탈 난다. 축하는 오늘까지만." },
  { id: "mt_tour", from: "mentor", when: { months: [7, 1] }, title: "대회 전에", body: "대회는 조별리그 첫 경기가 반이다. 첫 경기에서 몸이 풀리면 끝까지 간다. 긴장되면 형한테 와라." },
  // ── 후배 (추가) ──
  { id: "jr_snack", from: "junior", title: "형 간식", body: "형! 저희 엄마가 훈련 끝나고 다 같이 먹으라고 바나나 한 박스 보내셨어요!! 형이 나눠 주세요 ㅎㅎ" },
  { id: "jr_goal", from: "junior", cond: s => last(s)?.goals > 0, title: "형 골 미쳤어요", body: "형 골 장면 벤치에서 봤는데 소리 질렀어요 ㅠㅠ 저도 그렇게 차 보고 싶어요. 다음에 알려 주세요!!" },
  { id: "jr_lost", from: "junior", cond: s => last(s)?.result === "패", title: "형…", body: "오늘 진 거 제 실수 때문인 것 같아서 잠이 안 와요. 형은 이럴 때 어떻게 해요?" },
  { id: "jr_number", from: "junior", when: { grades: [3] }, title: "형 등번호", body: "형 졸업하면 형 등번호 제가 달아도 돼요? 아직 아무한테도 말 안 했어요 ㅎㅎ" },
  // ── 선생님·가족 (추가) ──
  { id: "tc_praise_exam", from: "teacher", cond: s => s.lastExam && s.lastExam.score >= 70 && s.calendar.turn - s.lastExam.turn <= 2, title: "시험 잘 봤더라", body: "이번 시험 생각보다 잘 봤더라. 훈련하면서 공부한 거 다 보인다. 감독님께 자랑해도 되겠다." },
  { id: "tc_tired", from: "teacher", cond: s => s.player.condition.fatigue >= 65, title: "보건실 다녀와", body: "얼굴이 많이 안 좋다. 5교시 체육은 빠지고 보건실 가서 좀 쉬어라. 체육 선생님께는 말해 둘게." },
  { id: "dad_away", from: "dad", when: { months: [7, 8, 1, 2] }, title: "대회 응원", body: "대회 기간에 맞춰 휴가 냈다.\n관중석에 있을 거다.\n…다치지만 마라잉." },
  // ── 감독·코치 ──
  { id: "co_video", from: "assist", cond: s => last(s)?.minutes > 0, title: "영상 보내 줌", body: "지난 경기에서 네가 나온 장면만 잘라서 보냈다. 공 받기 전 위치를 봐라. 반 발짝만 앞에 있었으면 됐다." },
  { id: "co_early", from: "coach", cond: s => s.relations.coach >= 65, title: "내일 15분 일찍", body: "내일 훈련 15분 일찍 나와라. 따로 할 얘기 있다. 혼나는 거 아니다." },
  { id: "co_diet", from: "assist", title: "음료수 그만", body: "운동장 옆 자판기 탄산 그만 마셔라. 다 보인다. 물 마셔라 물." },
  { id: "co_weather", from: "assist", when: { months: [7, 8] }, title: "폭염 주의", body: "낮 훈련은 4시 이후로 미룬다. 물병 두 개 챙겨라. 어지러우면 바로 말하고." },
  { id: "co_quote", from: "coach", title: "한마디", body: "잘하는 선수는 많다. 끝까지 하는 선수는 적다. 오늘 훈련에서 끝까지 뛴 사람이 누군지 나는 안다." },
  // ── 단톡방 ──
  { id: "gp_bus", from: "group", cond: matchWeek, title: "버스 시간 공지", body: "{assistant}: 이번 주 원정 버스 7시 30분 학교 정문 출발. 늦으면 놓고 간다. 진짜로.\n\n{mate}: 넵!!\n\n{mate2}: 7시 30분 실화냐…" },
  { id: "gp_birthday", from: "group", cond: s => !!s.relations.people?.mentor, title: "생일 축하 🎂", body: "{mate}: 오늘 {mate2} 생일임!!\n\n{assistant}: 축하한다. 내일 훈련 끝나고 초코우유 돌린다.\n\n{mate2}: 코치님 감사합니다 ㅠㅠ" },
  { id: "gp_meme", from: "group", title: "ㅋㅋㅋㅋ", body: "{mate}: (어제 연습경기에서 헛발질하는 {mate2} 사진)\n\n{mate2}: 야 지워라\n\n{mate}: 이미 프사함 ㅋㅋ" },
  { id: "gp_lost", from: "group", title: "분실물", body: "{assistant}: 운동장에 정강이 보호대 한 짝 떨어져 있었다. 이름 없음. 주인 찾아가라.\n\n{mate}: 저거 {mate2} 거 같은데요" },
  { id: "gp_rain", from: "group", when: { months: [6, 7, 8, 9] }, title: "우천 훈련", body: "{assistant}: 오늘 비 와서 체육관에서 한다. 실내화 챙겨.\n\n{mate}: 풋살 하나요?!\n\n{assistant}: 체력이다." },
  // ── 고흥 소식 ──
  { id: "nw_yuja", from: "news", when: { months: [11, 12] }, title: "고흥 유자 수확철", body: "고흥 유자 수확이 한창이다. 엄마가 유자차 담근다고 주말에 손 좀 보태라고 하셨다." },
  { id: "nw_rocket", from: "news", title: "나로우주센터 소식", body: "나로우주센터에서 발사 준비 소식이 들려왔다. 반 아이들이 그날 운동장에서 하늘을 보자고 난리다." },
  { id: "nw_palyeong", from: "news", when: { months: [4, 5, 10] }, title: "팔영산 산행", body: "주말에 팔영산 등산하는 사람들이 많다. 감독님이 '다음 체력 훈련은 저기다'라고 하셨다는 소문이 돈다." },
  { id: "nw_fest", from: "news", when: { months: [10] }, title: "지역 축제", body: "읍내에서 축제가 열린다. 단톡방이 '훈련 몇 시에 끝나요'로 도배됐다." },
  { id: "nw_sunset", from: "news", when: { months: [9, 10, 11] }, title: "고흥만 노을", body: "고흥만 방조제에 노을 보러 오는 사람이 많아졌다. 훈련 끝나고 돌아오는 버스 창밖이 온통 주황색이다.\n\n우리 유니폼 색이랑 똑같다고 누가 그랬다." },
  { id: "nw_ssukseom", from: "news", when: { months: [4, 5] }, title: "쑥섬에 꽃이 폈다", body: "쑥섬 꽃길이 한창이라고 동네가 들썩인다. 엄마가 주말에 배 타고 들어가 보자고 하신다. 훈련 없는 날이면." },
  { id: "nw_bridge", from: "news", when: { months: [5, 6, 9] }, title: "거금대교 자전거길", body: "거금대교 자전거길을 새로 단장했다는 소식. 체력 훈련 삼아 다리 건너 보자는 말이 단톡방에 올라왔다." },
  // ── 친구 (더) ──
  { id: "fr_test", from: "friend", school: true, cond: examWeek, title: "범위 어디까지?", body: "국어 범위 소설 두편 맞지?\n나 하나만 읽음 ㅋㅋ\n줄거리 요약해줄사람 구함" },
  { id: "fr_rain", from: "friend", when: { months: [6, 7] }, title: "비 오는데 훈련함?", body: "이 비에 훈련이라니…\n끝나고 분식집 ㄱ\n어묵국물로 몸 녹이자" },
  { id: "fr_tv", from: "friend", title: "어제 경기 봤냐", body: "어제 국대경기 마지막골 봤냐 ㄷㄷ\n너도 언젠가 저런거 넣어라\n그럼 니 초딩때 사진 팔거임 ㅋㅋ" },
  { id: "fr_bday_plan", from: "friend", school: true, title: "체육 시간", body: "체육시간 축구 우리팀 하자\n너 있으면 무조건 이김\n대신 살살해라 애들 운다 ㅋㅋ" },
  { id: "fr_future", from: "friend", when: { grades: [3] }, title: "진로 상담 했냐", body: "나 오늘 진로상담했는데\n아직도 뭐할지 모르겠음\n너는 하고싶은게 확실해서 좋겠다\n…진심임" },
  // ── 멘토 선배 ──
  { id: "mt_examtip", from: "mentor", cond: examWeek, title: "시험 기간 팁", body: "시험 기간엔 저녁 훈련 끝나고 바로 씻고 한 시간만 책 봐라. 두 시간 하려다 0시간 한다. 경험담이다." },
  { id: "mt_hs", from: "mentor", when: { grades: [2, 3] }, title: "고등학생 형들이랑 해 보니까", body: "고등학교 형들이랑 연습경기 해 보니까 기본기 안 다진 애들이 제일 먼저 밀리더라.\n\n화려한 거 말고 패스, 퍼스트 터치. 그게 다다." },
  { id: "mt_food", from: "mentor", title: "편의점 말고", body: "훈련 끝나고 편의점 컵라면 그만 먹어라. 나도 그러다 2학년 때 체력 바닥났다. 집밥이 최고다." },
  // ── 후배 ──
  { id: "jr_pass", from: "junior", when: { grades: [2, 3] }, title: "형!", body: "형 저 오늘 패스 연습 같이 해 주실 수 있어요? 코치님이 형한테 배우라고 하셨어요!!" },
  { id: "jr_water", from: "junior", when: { grades: [2, 3] }, title: "물통 당번", body: "형, 내일 물통 당번 저인데 몇 개 챙겨야 돼요? 지난번에 모자라서 혼났어요 ㅠ" },
  { id: "jr_fear", from: "junior", when: { grades: [2, 3] }, title: "감독님 무서워요", body: "형도 1학년 때 감독님 무서웠어요? 저 오늘 혼나서 아직도 심장 뛰어요…" },
  // ── 라이벌 ──
  { id: "rv_hello", from: "rival", title: "{rival}", body: "다음 주 청백전 너랑 반대편이더라.\n안 봐준다.\n원래도 안 봐줬지만 ㅋ" },
  { id: "rv_goal", from: "rival", cond: s => last(s)?.goals > 0, title: "봤다", body: "오늘 골 운 좋았네 ㅋ\n…솔직히 잘 찼다. 비밀이다." },
  { id: "rv_injury", from: "rival", cond: s => !!s.player.condition.injury, title: "발목은", body: "다친 데 어떠냐.\n빨리 와라.\n너 없이 주전 경쟁하면 재미없다." },
  // ── 출신마다 (HANDOFF 29절) ──
  { id: "o_rk_mom", from: "mom", when: { grades: [1] }, cond: s => s.player.growthType === "rookie" && s.player.condition.morale < 65, title: "처음엔 다 그래",
    body: "저녁 먹다가 한숨을 세 번 쉬더라\n축구 시작한 지 몇 달 됐다고 그래\n엄마도 운전 처음 배울 때 주차만 한 달 했어\n\n내일 아침엔 계란말이 해 줄게 🍳" },
  { id: "o_rk_friend", from: "friend", when: { grades: [1, 2] }, cond: s => s.player.growthType === "rookie", title: "리프팅 몇 개 됨?",
    body: "니 요즘 쉬는시간마다 복도에서 공 튀기더라 ㅋㅋ\n몇개됨?\n나 어제 12개함\n지는사람 아이스크림 쏘기 ㄱ" },
  { id: "o_ace_dad", from: "dad", when: { grades: [1, 2] }, cond: s => s.player.growthType === "ace", title: "초등학교 감독님",
    body: "마트에서 초등학교 감독님 만났다.\n중학교 가서 고생한다 했드니 웃으시면서 '걔는 원래 늦게 웃는다' 하시드라.\n\n뭔 뜻인지는 모르것는디, 아빠는 쪼까 좋드라." },
  { id: "o_ace_junior", from: "junior", when: { grades: [2, 3] }, cond: s => s.player.growthType === "ace", title: "형 진짜예요?",
    body: "형 초등학교 때 득점왕이었다는 거 진짜예요? 저희 초등학교 복도에 아직 형 사진 붙어 있어요 ㅋㅋ 다음에 슈팅 좀 알려 주세요!" },
  { id: "o_jg_friend", from: "friend", school: true, cond: s => s.player.growthType === "jokgu", title: "점심때 한 판?",
    body: "체육쌤이 니 족구하는거 보고 '쟤는 축구부가 아니라 족구부'래 ㅋㅋㅋ\n점심때 한판ㄱ?\n네트 내가 쳐놓음" },
  { id: "o_jg_mom", from: "mom", when: { grades: [1] }, cond: s => s.player.growthType === "jokgu", title: "거실 사진",
    body: "거실에 걸린 족구부 단체 사진 있지\n그 옆에 자리 하나 비워 놨어\n\n축구부 사진 나오면 꼭 한 장 받아 와잉" },
  { id: "o_cl_dad", from: "dad", when: { grades: [1] }, cond: s => s.player.growthType === "club", title: "광주 갈 일",
    body: "다음 달에 아빠 광주 갈 일 있는디 같이 갈래.\n싫으면 안 가도 된다.\n…그냥 물어본 거다." },
  { id: "o_cl_mentor", from: "mentor", cond: s => s.player.growthType === "club", title: "첫 터치",
    body: "너 패스 받는 거 보니까 어디서 제대로 배운 티 나더라. 클럽 출신이라며? 첫 터치 좀 알려 줘라. 대신 몸싸움은 내가 알려 줌 ㅋㅋ" },
  // ── 늦게 피는 꽃이 드러난 뒤 ──
  { id: "o_bloom_friend", from: "friend", when: { grades: [3] }, cond: s => s.player.traits.includes("lateBloom"), title: "너 키 뭐임",
    body: "방학 끝나고 보니까 니 나보다 커졌더라 ㅋㅋ\n뭐 먹었냐 진짜\n반애들 전학생인줄 알았대" },
  { id: "o_bloom_mom", from: "mom", when: { grades: [3] }, cond: s => s.player.traits.includes("lateBloom"), title: "바지가 또",
    body: "교복 바지가 또 짧아졌네\n작년에 산 건디\n이번 주에 수선 맡길게\n\n밥 더 먹어. 크는 데 다 들어가는 갑다" },
  // ── 단톡방 ──
  { id: "gr_photo", from: "group", title: "단체 사진", body: "{mate}: 오늘 훈련 끝나고 찍은 단체 사진 올림\n\n{mate2}: 나 눈 감음 ㅡㅡ 다시 찍자\n\n{assistant}: 다시 안 찍는다" },
  { id: "gr_late", from: "group", title: "누가 지각함", body: "{assistant}: 오늘 지각한 사람 운동장 다섯 바퀴. 본인은 알 거다\n\n{mate}: …\n\n{mate2}: ㅋㅋㅋㅋ" },
  { id: "gr_rain", from: "group", when: { months: [6, 7, 8] }, title: "훈련 취소?", body: "{mate}: 비 오는데 훈련 함?\n\n{assistant}: 한다. 비 온다고 경기 취소 안 된다\n\n{mate2}: ㅠㅠ" },
  { id: "gr_snack", from: "group", title: "간식", body: "{assistant}: 오늘 감독님이 통닭 쏘신다. 훈련 끝나고 다 남아라\n\n{mate}: 감독님 사랑합니다\n\n{mentor}: 1학년들 먼저 먹어라" },
  { id: "gr_cold", from: "group", when: { months: [12, 1, 2] }, title: "핫팩", body: "{mate2}: 핫팩 남는 사람?\n\n{mate}: 나 세 개 있음\n\n{assistant}: 핫팩 붙이고 뛰다 화상 입는다. 주머니에만 넣어라" },
  { id: "gr_bus", from: "group", title: "원정 버스", body: "{assistant}: 내일 원정 버스 7시 출발. 7시 1분에 오면 걸어서 와라\n\n{mate}: 넵!!\n\n{mate2}: 알람 세 개 맞춤" },
  // ── 담임 선생님 ──
  { id: "tc_note", from: "teacher", school: true, title: "알림장", body: "이번 주 금요일까지 진로 희망 조사서 제출입니다. 축구부 친구들은 훈련 일정 때문에 조금 늦어도 괜찮으니 꼭 내 주세요." },
  { id: "tc_book2", from: "teacher", school: true, title: "책 한 권", body: "운동하느라 바쁘겠지만, 한 달에 책 한 권은 읽자. 선생님이 교실 뒤에 몇 권 꽂아 놨다. 빌려 가도 된다." },
  { id: "tc_cheer", from: "teacher", cond: matchWeek, title: "주말 경기", body: "이번 주말 경기 있다면서? 반 친구들이랑 응원 메시지 모아 봤다. 다치지만 말고 와." },
  // ── 부모님 (더) ──
  { id: "mom_lunchbox", from: "mom", cond: matchWeek, title: "도시락", body: "이번 주말 경기라며\n엄마가 새벽에 김밥 쌀게 🍙\n시금치 빼 달라는 말은 못 들은 걸로 한다" },
  { id: "dad_car", from: "dad", title: "데리러 간다", body: "오늘 훈련 끝나면 아빠가 데리러 간다.\n차에서 할 말 있으면 하고, 없으면 그냥 자도 된다." },
  { id: "dad_hurt", from: "dad", cond: s => !!s.player.condition.injury, title: "아픈 데는", body: "다친 데는 좀 어떠냐.\n아빠는 축구는 잘 모른다만, 아픈 거 참는 게 용기는 아니여.\n병원 가자 하면 바로 말해라잉." },
];

// 경기 뒤 단톡방 대화 (결과와 내 활약에 따라)
export const AFTER_MATCH = {
  // 단톡 말버릇: {mate} 들뜨고 ㅋㅋ 많음 · {mate2} 차분하고 맞춤법 꼬박 · {mentor} 짧은 선배 말 · {assistant} 코치 그대로
  win: [
    "{mate}: 이겼다아아아 😆😆\n\n{mate2}: 오늘 수비 진짜 좋았다.\n\n{mate}: ㄹㅇ 미쳤음",
    "{mate}: 3점 챙김 ㅋㅋㅋ\n\n{mentor}: 들뜨지 마라. 다음 경기 준비",
    "{mate2}: 버스에서 노래 틀어도 돼요?\n\n{assistant}: 한 곡만.\n\n{mate}: 한곡 ㅋㅋㅋ 아 뭐 틀지",
    "{mate}: 편의점 들렀다가자 ㅋㅋ\n\n{mentor}: 탄산은 안 된다\n\n{mate}: 넵… 이온음료요",
    "{mate2}: 오늘 골 장면 다시 보고 싶다.\n\n{mate}: 코치님이 찍으셨대 월요일에 보여주신대",
  ],
  draw: [
    "{mate}: 아 아깝다 진짜ㅠㅠㅠ\n\n{mate2}: 마지막 그거 들어갔어야 했는데.",
    "{mentor}: 비긴 경기는 진 경기라고 생각해라. 월요일에 보자",
    "{mate2}: 승점 1점이라도 챙긴 게 어디야.\n\n{mentor}: 그 1점이 나중에 순위 가른다",
    "{mate}: 골대 두번 맞힘 ㅋㅋ ㅠ\n\n{mate2}: 운이 다음 경기로 미뤄진 거지 뭐.",
    "{assistant}: 오늘 비긴 거 아무도 탓하지 마라. 수요일에 영상 미팅 있다",
  ],
  loss: [
    "{mate}: …\n\n{mentor}: 다들 고개 들어. 아직 안 끝났다",
    "{mate2}: 오늘 내 실수 때문이다. 미안.\n\n{mate}: 아니거든 다 같이 진거임",
    "{mate}: 버스 왜케 조용함\n\n{assistant}: 오늘은 그냥 쉬어라. 월요일에 다시 한다",
    "{mentor}: 오늘 진 거 기억해 둬라. 다음에 똑같이 갚으면 된다",
    "{mate2}: 배고픈데 밥이 안 넘어간다.\n\n{mate}: 그래도 먹어 내일 회복훈련임",
  ],
  myGoal: [
    "{mate}: {name} 골 뭐냐 ㅋㅋㅋㅋㅋ 영상 있는사람\n\n{mate2}: 내가 찍었어. 올릴게.",
    "{mentor}: {name} 오늘 잘했다. 근데 세리머니는 연습 좀 해라",
    "{mate}: {name} 골넣고 어디로 뛰어간거임 ㅋㅋㅋ\n\n{mate2}: 관중석에 어머니 계셨대.",
    "{assistant}: {name}, 골 장면 위치 선정 좋았다. 다음에도 그 자리에 서 있어라",
  ],
  // ── 대회·특별 경기 (결과와 진행 상황에 맞춰 먼저 나옴) ──
  groupWin: [
    "{mate}: 조별리그 승점 3점 챙겼다!!\n\n{mentor}: 아직 안 끝났다. 숙소 가서 바로 씻고 자라",
    "{mate2}: 토너먼트 가자 ㅋㅋㅋ\n\n{assistant}: 다음 상대 영상 오늘 밤에 올린다. 보고 자라",
  ],
  groupDraw: [
    "{mate}: 비긴 건 아쉬운데 아직 기회 있음\n\n{mentor}: 다음 경기 이기면 된다. 계산하지 마라",
  ],
  groupLoss: [
    "{mate2}: 아… 조별리그 쉽지 않다\n\n{mentor}: 아직 안 끝났다. 남은 경기 다 이기면 된다",
    "{mate}: 숙소 분위기 장난 아님\n\n{assistant}: 오늘 저녁은 다 같이 먹는다. 고개 숙이고 먹지 마라",
  ],
  advance: [
    "{mate}: 토너먼트 진출!!!! 🔥\n\n{mate2}: 이제부터 지면 끝이다 ㄷㄷ\n\n{mentor}: 그러니까 재밌는 거다",
    "{assistant}: 조 통과 축하한다. 오늘 밤 휴대폰 10시에 걷는다\n\n{mate}: 넵… ㅠ",
  ],
  groupOut: [
    "{mate}: 조별리그 탈락이라니…\n\n{mentor}: 다음 대회가 있다. 오늘 일 꼭 기억해 둬라",
    "{mate2}: 버스 타고 고흥 가는 길이 제일 길다\n\n{assistant}: 다들 고생했다. 월요일 하루 쉰다",
  ],
  koWin: [
    "{mate}: 다음 라운드 간다!!!\n\n{mate2}: 엄마가 숙소 하루 더 연장했대 ㅋㅋ\n\n{mentor}: 짐 풀지 마라. 아직 갈 길 멀다",
    "{mate}: 오늘 진짜 심장 터지는 줄\n\n{assistant}: 내일 회복 훈련 9시. 늦으면 벤치다",
  ],
  toFinal: [
    "{mate}: 결승이다!!!!!!! 결승!!!!\n\n{mentor}: 결승은 즐기는 사람이 이긴다. 오늘은 푹 자라",
    "{mate2}: 고흥에서 응원 버스 온대 ㄷㄷ\n\n{mate}: 학교 현수막 사진 봤냐 ㅋㅋㅋ",
  ],
  champion: [
    "{mate}: 우승!!!!!!!!!! 🏆🏆🏆\n\n{mate2}: 아직도 안 믿긴다 진짜\n\n{mentor}: 오늘은 마음껏 소리 질러라",
    "{assistant}: 너희가 해냈다. 감독님 눈시울 붉어지신 거 봤냐\n\n{mate}: 코치님도 우셨잖아요 ㅋㅋ",
  ],
  runnerUp: [
    "{mate}: 준우승… 은메달 무겁다\n\n{mentor}: 결승까지 온 것만으로도 대단한 거다. 고개 들어라",
  ],
  koOut: [
    "{mate}: 여기서 끝이라니…\n\n{mentor}: 오늘 진 거 평생 기억날 거다. 그래서 다음에 이기는 거다",
    "{mate2}: 한 골이 이렇게 크다\n\n{assistant}: 다들 고생했다. 고개 숙이지 마라",
  ],
  // 승부차기에서 내가 찼을 때 (넣음/실축 × 이김/짐)
  soGoalWin: ["{mate2}: {name} 승부차기 침착한 거 뭐냐 ㄷㄷ\n\n{mate}: 골키퍼 반대로 보내 버림 ㅋㅋㅋ", "{friend}: {name} 차러 걸어 나갈 때 내가 더 떨었다\n\n{mentor}: 잘 찼다. 오늘은 마음껏 자랑해라"],
  soGoalLoss: ["{friend}: {name} 넌 넣었잖아. 고개 들어\n\n{mentor}: 다음엔 끝까지 같이 웃자", "{mate}: {name} 공은 진짜 깔끔했다\n\n{assistant}: 넣은 사람도 못 넣은 사람도 다 같이 찬 거다"],
  soMissWin: ["{mate}: {name} 못 넣었을 때 심장 멎는 줄 ㅋㅋ\n\n{friend}: 그래도 이겼다!! 골키퍼한테 밥 사라", "{mentor}: {name}, 실축은 잊어라. 팀이 이겼으면 그걸로 된 거다"],
  soMissLoss: ["{friend}: {name} 실축 신경 쓰지 마라. 키커로 나간 것부터가 용기다\n\n{mentor}: 승부차기는 다 같이 찬 거다. 너 혼자 진 거 아니다", "{assistant}: {name}, 오늘 찬 공 생각은 오늘까지만 해라. 차러 나간 놈만 실축도 하는 거다"],
  koOutPk: [
    "{mate2}: 승부차기는 너무 잔인하다\n\n{assistant}: 찬 사람 아무도 탓하지 마라. 다 같이 진 거다",
  ],
  leagueTitle: [
    "{mate}: 리그 우승!!! 🏆\n\n{mentor}: 오늘은 축하하고 내일부터 다시 시작",
  ],
  elemWin: [
    "{mate}: 초등학생들 진짜 빠르더라 ㅋㅋ\n\n{mate2}: 우리도 저럴 때 있었는데\n\n{mentor}: 이겨도 본전이다",
  ],
  elemDraw: [
    "{mate}: 초등학생이랑 비긴 거 실화냐\n\n{mate2}: 걔네 골키퍼 미쳤던데\n\n{mentor}: 변명하지 마라. 다음 주 훈련 각오해라",
  ],
  elemLoss: [
    "{mate}: …초등학생한테 진 거 아무한테도 말하지 마\n\n{mate2}: 이미 학교에 다 퍼짐\n\n{assistant}: 월요일에 보자. 다들 각오해라",
  ],
  hs: [
    "{mate}: 고등학생 형들 몸 진짜 단단하다\n\n{mate2}: 어깨 부딪혔는데 벽인 줄\n\n{mentor}: 너희도 곧 그렇게 된다",
    "{mate}: 고등학교 감독님 오셨던 거 봤냐\n\n{mate2}: 수첩에 계속 뭐 적으시던데 ㄷㄷ",
  ],
  hsMe: [
    "{mate}: 고등학교 감독님 오셨던 거 봤냐\n\n{mate2}: 계속 {name} 쪽 보시던데 ㅋㅋ",
  ],
  myHat: [
    "{mate}: 해트트릭 실화냐 ㅋㅋㅋㅋ\n\n{assistant}: 경기구는 {name|이/가} 가져가라. 오늘은 네 공이다",
    "{mate2}: {name} 혼자 세 골 ㄷㄷ\n\n{mate}: 내일 급식 줄 맨 앞은 {name}한테 양보함",
  ],
  myBad: [
    "{rival}: 오늘 {name} 컨디션 안 좋던데\n\n{friend}: 그런 날도 있지 ㅋ 다음 경기 보자",
    "{friend}: {name} 괜찮냐? 오늘 너무 신경 쓰지 마라\n\n{mentor}: 다들 한 번씩 그런 날 있다",
    "{mentor}: {name}, 오늘 거 다시 보지 말고 일찍 자라. 내일 이야기하자",
  ],
};

// ── 상대 에이스 (data/world.js의 OPPONENT_STARS) ─────────────
// {ace} 이름, {gw} 학년(예: 3학년), {posw} 공격수·미드필더·수비수, {trait} 특징, {team} 상대 팀, {goals} 우리에게 넣은 골
// {mate} {mate2} {friend} {mentor} {name}은 단톡방과 같은 사람들. {ace|이/가}처럼 쓰면 받침에 맞는 조사가 붙습니다.
export const ACE_TALK = {
  // 경기 분석 메일 (정 코치)
  intro: ["이 팀은 {gw} {ace|이/가} 중심이다.", "{team}에서 제일 먼저 봐야 할 선수는 {gw} {ace}.", "요즘 {ace} 얘기가 많이 들린다. {gw} {posw}다."],
  trait: ["{trait|이/가} 무기다."],
  scoredBefore: ["지금까지 우리한테 {goals}골을 넣은 선수다. 그 이름 잊지 마라.", "우리 상대로만 {goals}골을 넣었다. 이번엔 갚아 줘야지."],
  metLastYear: ["작년에도 붙어 본 선수다. 그때보다 한 뼘은 더 컸다고 생각해라."],
  absent: ["{gw} {ace|이/가} 이번 경기엔 못 나온다더라. 그 팀 전력의 한 축이 빠지는 셈이다. 그래도 방심은 하지 마라.",
           "{ace|이/가} 다쳐서 못 나온다는 얘기가 있다. 남은 선수들이 더 악착같이 뛸 거다."],
  // 내 포지션 - 상대 에이스 포지션
  matchup: {
    "DF-FW": ["네가 제일 많이 붙을 거다. 등 뒤로 돌아 들어가는 움직임을 놓치지 마라.", "결국 너랑 저 선수 싸움이다. 첫 번째 경합에서 밀리지 마라."],
    "DF-MF": ["저 선수에게서 상대 공격이 시작된다. 패스 길을 먼저 읽어라."],
    "DF-DF": ["세트피스 때 저 선수가 올라온다. 코너킥 때 꼭 붙어라."],
    "MF-FW": ["공이 그쪽으로 가기 전에 끊는 게 네 몫이다."],
    "MF-MF": ["중원에서 너랑 정면으로 부딪힌다. 공 잡으면 바로 붙어라.", "저 선수가 편하게 공을 잡으면 우리가 진다. 네가 먼저 다가가라."],
    "MF-DF": ["뒤에서 우리 공격을 끊어 내는 선수다. 그 앞에서는 공을 오래 끌지 마라."],
    "FW-FW": ["상대 골문 앞에선 네가 저 선수보다 더 무서워야 한다."],
    "FW-MF": ["그 선수한테서 공이 시작된다. 앞에서부터 붙어서 편하게 못 차게 해라."],
    "FW-DF": ["너를 막으러 나올 선수다. 한 번 이기면 그 뒤로는 편해진다.", "저 선수를 등지고 버티지 마라. 공 받기 전에 먼저 움직여라."],
  },
  // 경기 전 단톡방
  chatBefore: ["{mate}: 이번 주 상대 {team}. 거기 {ace} 있잖아 ㄷㄷ\n\n{mate2}: {trait} 장난 아니라던데\n\n{mentor}: 이름 듣고 겁먹지 말고 훈련이나 하자",
               "{mate2}: {ace} 영상 봤는데 진짜 잘함\n\n{friend}: 우리도 {name} 있잖아 ㅋㅋ\n\n{mentor}: 상대 말고 우리 거나 잘하자"],
  chatRevenge: ["{mate}: 이번 주 {ace} 또 나온다더라\n\n{mate2}: 전에 우리한테 골 넣은 걔?\n\n{mentor}: 이번엔 안 된다. 다들 각오해라"],
  // 경기 뒤 단톡방
  chatAfterScored: ["{mentor}: {ace} 잘하긴 하더라. 월요일에 영상 다시 보자", "{mate}: {ace} 막는 법 누가 좀 알려 줘라 ㅠ"],
  chatAfterHeld: ["{mate}: 오늘 {ace} 한 골도 못 넣음 ㅋㅋ\n\n{mentor}: 수비 다 같이 잘했다"],
  // 경기 후 면담 (감독님)
  coachHeldWin: ["오늘 {ace|을/를} 거의 지웠다. 그게 오늘 승리다.", "{ace|이/가} 공 잡을 때마다 네가 먼저 가 있더라. 그게 오늘 경기를 결정했다."],
  coachHeldDraw: ["{ace|을/를} 묶은 건 잘했다. 그 덕에 승점 하나 챙겼다."],
  coachScored: ["{ace}한테 {goals}골. 그 선수가 공 잡을 때마다 우리가 한 박자씩 늦었다. 다음엔 먼저 붙어라."],
};

// ── 상황별 감독님·코치님 메시지 (주 끝에 상황이 맞으면 하나씩). {name} 나, {given} 이름만
// from: coach 감독님 / assist 코치님
export const COACH_TALK = {
  lossStreak: [
    { from: "coach", title: "연패 중이다", body: "몇 경기째 못 이기고 있다. 이럴 때 제일 먼저 무너지는 건 다리가 아니라 목소리다.\n\n훈련장에서 더 크게 말해라. 나도 그렇게 하겠다." },
    { from: "assist", title: "지금은 버티는 시간", body: "지는 경기가 이어지면 다들 남 탓부터 한다. 그런데 영상을 보면 다 같이 한 발씩 늦었다.\n\n이번 주는 기본기 위주로 간다. 화려한 거 말고, 쉬운 패스부터 정확하게." },
    { from: "coach", title: "고개 들어라", body: "결과는 감독 책임이다. 너희는 오늘 훈련 하나만 책임져라. 그거면 된다." },
  ],
  winStreak: [
    { from: "coach", title: "연승이라고 들뜨지 마라", body: "요즘 다들 발걸음이 가볍더라. 좋다. 그런데 이기는 동안 생긴 나쁜 버릇은 질 때 한꺼번에 나온다.\n\n이번 주 훈련은 오히려 더 빡빡하게 한다." },
    { from: "assist", title: "잘나갈 때일수록", body: "연승 중일 때 상대 팀들은 우리 영상을 돌려 본다. 우리가 뭘 잘하는지 이제 다 안다는 뜻이다.\n\n하나쯤은 새로운 걸 준비하자." },
  ],
  comeback: [
    { from: "assist", title: "복귀 첫 주", body: "다시 운동장에 선 거 축하한다. 첫 주는 70%만 써라. 몸이 '괜찮다'고 말해도 한 번 더 의심해라.\n\n조급해하면 같은 데 또 다친다." },
    { from: "coach", title: "돌아왔구나", body: "쉬는 동안 많이 답답했을 거다. 그 답답함을 경기장에서 한꺼번에 풀려고 하지는 마라. 천천히, 대신 확실하게." },
  ],
  examWeek: [
    { from: "coach", title: "시험 주간 훈련 안내", body: "이번 주는 시험 주간이다. 훈련은 짧고 굵게 끝낸다.\n\n운동장에서 일찍 보내 주는 이유를 잊지 마라. 성적표도 경기 기록만큼 내가 본다." },
    { from: "assist", title: "시험 잘 봐라", body: "시험 주라 훈련 시간 줄인다. 남는 시간에 휴대폰 보지 말고 책 봐라.\n\n시험 끝나면 그동안 못 뛴 만큼 실컷 뛰게 해 주마." },
  ],
  preTournament: [
    { from: "coach", title: "대회가 코앞이다", body: "이번 주말부터 대회다. 지금부터 새로 배울 건 없다. 지금까지 한 걸 믿어라.\n\n짐은 가볍게, 마음은 단단히. 잠은 충분히." },
    { from: "assist", title: "대회 준비물", body: "축구화 두 켤레, 정강이 보호대, 상비약, 그리고 물병. 하나라도 빠뜨리면 경기 전에 마음이 흔들린다.\n\n대회 기간엔 휴대폰 보는 시간 줄이고 일찍 자라." },
  ],
  vacation: [
    { from: "coach", title: "방학이다", body: "방학 첫 주는 합숙부터 시작이다. 방학이라고 몸이 풀리면 개학하고 바로 티가 난다.\n\n쉬는 날은 확실히 쉬고, 뛰는 날은 확실히 뛰어라. 어중간한 게 제일 나쁘다." },
    { from: "assist", title: "방학 중 생활", body: "방학엔 밤낮이 바뀌기 쉽다. 아침 훈련 시간에 맞춰서 일어나는 것까지가 훈련이다." },
  ],
  scholar: [
    { from: "coach", title: "성적표 봤다", body: "담임 선생님께 네 성적 얘기 들었다. 운동하면서 그 성적이면 대단한 거다.\n\n공부하는 선수는 경기도 읽는다. 지금처럼만 해라." },
    { from: "assist", title: "감독님이 웃으시더라", body: "교무실 다녀오신 감독님이 네 성적표 얘기를 하시면서 웃으셨다. 감독님 웃으시는 거 일 년에 몇 번 못 본다.\n\n그렇다고 훈련 빼먹으면 안 된다." },
  ],
  // 벤치가 길어질 때 (최근 세 경기 연속 선발이 아님)
  benchLong: [
    { from: "coach", title: "벤치에 오래 있었지", body: "요즘 네 이름을 명단 위쪽에 못 적고 있다. 네가 못해서만은 아니다. 지금 그 자리에 있는 선수가 잘하고 있어서다.\n\n훈련장에서 나를 곤란하게 만들어라. 안 쓸 수 없게." },
    { from: "assist", title: "기다리는 것도 실력", body: "벤치에 앉아 있으면 시간이 안 간다. 나도 그랬다.\n\n그런데 들어갔을 때 바로 뛰는 놈이 결국 자리를 뺏더라. 언제라도 뛸 수 있게 몸은 늘 데워 둬라." },
    { from: "coach", title: "한 가지만 보여 줘라", body: "다 잘하려고 하지 마라. 한 가지만 확실하면 된다. 그게 뭔지는 너도 알 거다.\n\n다음 훈련 때 그거 하나만 보여 줘라." },
  ],
  // 크게 이긴 다음 주 (세 골 차 이상)
  afterBigWin: [
    { from: "coach", title: "어제 일은 어제 일이다", body: "크게 이겼다고 다음 경기도 그렇게 될 거라 생각하면 오산이다. 상대는 우리 영상을 보고 있다.\n\n오늘 훈련, 평소보다 10분 더 한다." },
    { from: "assist", title: "기분 좋은 월요일", body: "다들 표정이 밝더라. 좋다. 그 기분은 오늘까지만.\n\n영상 보니 실점할 뻔한 장면이 세 번은 있었다. 이긴 경기에서 배우는 게 진짜다." },
    { from: "coach", title: "잘했다. 딱 한 번 말한다", body: "어제는 잘했다. 이 말은 딱 한 번만 한다.\n\n칭찬 오래 들으면 다리가 무거워진다." },
  ],
  // 크게 진 다음 주 (세 골 차 이상)
  afterBigLoss: [
    { from: "coach", title: "어제 경기", body: "할 말은 많은데 하나만 하겠다. 세 번째 골 먹고 고개 숙인 사람, 다음 경기 명단에서 지울 생각이었다.\n\n지는 건 괜찮다. 포기하는 건 안 된다." },
    { from: "assist", title: "영상은 내가 본다", body: "어제 경기 영상은 너희가 보지 마라. 내가 보고 필요한 장면만 잘라 줄게.\n\n지금 필요한 건 반성보다 잠이다. 일찍 자라." },
    { from: "coach", title: "다시 시작이다", body: "어제 점수는 잊어라. 기억할 건 점수가 아니라 우리가 어디서 무너졌는지다.\n\n오늘은 공 없이 뛰는 것부터 다시 한다." },
  ],
  // 공격수인데 골이 오래 없을 때
  goalDrought: [
    { from: "coach", title: "골은 케첩 같은 거다", body: "안 나올 땐 아무리 흔들어도 안 나온다. 그러다 한꺼번에 쏟아진다.\n\n골문 앞에 서 있는 횟수만 늘려라. 나머지는 때가 되면 온다." },
    { from: "assist", title: "슈팅 영상", body: "네 슈팅 장면만 모아서 봤다. 다리가 너무 빨리 나간다. 공을 끝까지 보고 차라.\n\n이번 주 개인훈련 때 나랑 슈팅 50개만 하자." },
    { from: "coach", title: "골 못 넣는 공격수", body: "골 못 넣는 공격수도 쓸모는 있다. 수비를 끌고 다니면 동료가 넣는다.\n\n그런데 너는 거기서 멈출 선수가 아니잖아." },
  ],
  // 새 학년 첫 주 (2·3학년)
  newYear: [
    { from: "coach", title: "새 학기다", body: "한 학년 올라갔다. 이제 네 뒤에 후배가 있다.\n\n후배들은 네 말보다 네 행동을 본다. 훈련장에 제일 먼저 나와라." },
    { from: "assist", title: "올해 목표 적어 와라", body: "종이 한 장에 올해 목표 세 개만 적어 와라. 하나는 축구, 하나는 공부, 하나는 아무거나.\n\n연말에 다시 꺼내 볼 거다." },
  ],
  // 3학년 마지막 몇 주
  lastDays: [
    { from: "coach", title: "남은 시간", body: "이제 너희랑 운동장에 서는 날이 손에 꼽는다. 3년 동안 나는 너희한테 칭찬보다 잔소리를 더 많이 했다.\n\n그게 내 방식이었다. 미안하다는 말은 안 한다. 대신 고맙다." },
    { from: "assist", title: "마지막 훈련 일지", body: "3년 치 훈련 일지를 넘겨 봤다. 처음 왔을 때 네 50m 기록 기억나냐? 지금이랑 비교하면 웃음 나온다.\n\n어디 가서도 첫날 마음 잊지 마라." },
  ],
};

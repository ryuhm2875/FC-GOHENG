// 포지션, 성장 유형, 특성, 능력치 이름

export const STAT_GROUPS = [
  { id: "tech", label: "기술", stats: [
    ["dribble", "드리블"], ["pass", "패스"], ["shoot", "슈팅"],
    ["firstTouch", "퍼스트터치"], ["cross", "크로스"], ["defense", "수비"] ] },
  { id: "phys", label: "피지컬", stats: [
    ["speed", "스피드"], ["agility", "민첩성"], ["stamina", "체력"],
    ["strength", "힘"], ["jump", "점프력"] ] },
  { id: "mental", label: "정신", stats: [
    ["focus", "집중력"], ["competitive", "승부욕"], ["teamwork", "팀워크"], ["confidence", "자신감"] ] },
  { id: "student", label: "학생선수", stats: [
    ["academic", "학업"], ["attitude", "생활태도"] ] },
];

// 선수 탭에서 능력치를 누르면 보이는 설명. 엔진에서 실제로 쓰이는 곳만 적음
// (경기 장면 수와 종합 능력치 비중은 화면에서 데이터를 세어 자동으로 붙임)
export const STAT_INFO = {
  "tech.dribble": ["경기에서 공을 몰고 수비를 제치는 장면의 성공률을 정합니다.",
    "드리블 훈련 미니게임이 쉬워집니다."],
  "tech.pass": ["패스·연결 장면의 성공률을 정합니다. 도움이 나오는 장면 대부분이 여기에 걸려 있습니다.",
    "패스 훈련 미니게임이 쉬워집니다."],
  "tech.shoot": ["슈팅 장면의 성공률과, 내가 찬 공이 골로 들어갈 확률을 함께 정합니다.",
    "페널티킥과 승부차기 성공률에도 들어갑니다. 헤딩슛은 점프력과 나눠서 계산합니다.",
    "슈팅 훈련 미니게임이 쉬워집니다."],
  "tech.firstTouch": ["압박 속에서 공을 받아 두는 장면, 원터치로 내주는 장면의 성공률을 정합니다."],
  "tech.cross": ["측면에서 올리는 크로스 장면의 성공률을 정합니다.", "종합 능력치에는 들어가지 않습니다."],
  "tech.defense": ["태클·가로채기 장면의 성공률을 정합니다.",
    "수비수·미드필더라면 상대가 공격할 때 내가 알아서 공을 끊어 낼 확률도 올라갑니다.",
    "수비 훈련 미니게임이 쉬워집니다."],
  "phys.speed": ["뒷공간으로 뛰어드는 장면, 따라붙어 막는 장면의 성공률을 정합니다.",
    "경기장에서 내가 달리는 속도도 빨라집니다. 뒷공간 경주에서 수비보다 먼저 닿기 쉽고, 동료들이 뒷공간 패스를 더 자주 줍니다.",
    "스프린트 훈련 미니게임의 초록 칸이 넓어집니다."],
  "phys.agility": ["방향을 바꾸며 빠져나가는 장면의 성공률을 정합니다.", "바이시클킥 같은 곡예 슈팅의 골 확률에도 들어갑니다."],
  "phys.stamina": ["후반에 덜 무뎌집니다. 60보다 낮으면 후반으로 갈수록 모든 선택의 성공률이 조금씩 떨어집니다.",
    "경기장에서도 후반에 다리가 덜 무거워져, 늦은 시간까지 처음 속도에 가깝게 뜁니다.",
    "65 이상에서 합숙 훈련을 두 번 다녀오면 특성 '강철 체력'이 생깁니다."],
  "phys.strength": ["몸싸움 장면의 성공률을 정합니다.", "경기장에서 공을 다투다 부딪힐 때도 덜 밀립니다.", "고등학교 형들과 연습경기를 할 때 키와 함께 체격 차이를 줄여 줍니다.",
    "웨이트 트레이닝 미니게임이 쉬워집니다. 키가 클 때 조금씩 함께 오릅니다."],
  "phys.jump": ["공중볼 경합과 헤딩 장면의 성공률을 정합니다. 헤딩슛 골 확률의 60%를 차지합니다.",
    "키가 클 때 조금씩 함께 오릅니다."],
  "mental.focus": ["경기 장면에 가장 많이 쓰이는 능력치입니다. 침착하게 판단해야 하는 장면 대부분에 들어갑니다.",
    "청소년 국가대표 평가에서 정신 능력치 평균에 들어갑니다."],
  "mental.competitive": ["물러서지 않고 부딪혀야 하는 일부 장면에 들어갑니다.", "청소년 국가대표 평가에서 정신 능력치 평균에 들어갑니다."],
  "mental.teamwork": ["동료와 주고받는 연계 장면의 성공률을 정합니다.",
    "주장 선거 점수의 25%를 차지하고, 중간 목표 '주장 후보' 조건에도 들어갑니다."],
  "mental.confidence": ["모든 경기 선택의 성공률에 조금씩 더해집니다. 50보다 높으면 플러스, 낮으면 마이너스입니다.",
    "내 슈팅이 골로 들어갈 확률에도 들어갑니다. 골을 넣으면 오르고, 평점이 낮은 경기 뒤에는 떨어집니다."],
  "student.academic": ["정기시험 점수를 정합니다. 40 아래로 떨어지면 경고가 오고, 계속 떨어지면 대회와 공식 경기에 나갈 수 없습니다.",
    "80 이상이면 매주 감독님 신뢰와 집중력이 조금씩 오르고, 20주를 지키면 특성 '모범생'이 생깁니다.",
    "진학 상담에서 80 이상은 추천 가산, 30 미만은 감점입니다."],
  "student.attitude": ["70 이상이면 매주 감독님 신뢰가 오르고, 40 아래면 매주 떨어집니다. 감독님 신뢰는 선발 경쟁에 직접 들어갑니다.",
    "주장 선거 점수의 20%를 차지합니다.", "진학 상담에서 감독님 추천을 받으려면 60 이상이 필요하고, 40 미만이면 감점입니다."],
};

export const STAT_LABEL = Object.fromEntries(
  STAT_GROUPS.flatMap(g => g.stats.map(([k, l]) => [`${g.id}.${k}`, l]))
);

export const POSITIONS = {
  FW: { label: "공격수", short: "FW", slots: 2,
        desc: "골을 넣는 자리. 슈팅과 스피드가 중요합니다.",
        weights: { "tech.shoot": .30, "tech.dribble": .20, "phys.speed": .20, "tech.firstTouch": .15, "phys.strength": .15 },
        bias: { "tech.shoot": 6, "tech.dribble": 3, "phys.speed": 3, "tech.defense": -6 } },
  MF: { label: "미드필더", short: "MF", slots: 4,
        desc: "공격과 수비를 잇는 자리. 패스와 체력이 중요합니다.",
        weights: { "tech.pass": .30, "tech.firstTouch": .20, "phys.stamina": .20, "mental.teamwork": .15, "tech.dribble": .15 },
        bias: { "tech.pass": 6, "phys.stamina": 3, "tech.firstTouch": 3, "tech.shoot": -2 } },
  DF: { label: "수비수", short: "DF", slots: 4,
        desc: "골문을 지키는 자리. 수비와 힘, 점프력이 중요합니다.",
        weights: { "tech.defense": .35, "phys.strength": .20, "phys.jump": .20, "mental.focus": .15, "phys.speed": .10 },
        bias: { "tech.defense": 7, "phys.strength": 3, "phys.jump": 3, "tech.shoot": -6, "tech.dribble": -3 } },
};

// mult: [중1, 중2, 중3] 기술·피지컬 성장 배율
// heightShare: 신체 측정 5번(중1 2학기, 중2 1·2학기, 중3 1·2학기)에 나눠 크는 비율
// 출신 (선수를 만들 때 고름. 저장 칸 이름은 예전 그대로 growthType)
// adj: 출발 능력치 보정 ("tech"·"phys"는 그 묶음 전체, "phys.speed"처럼 하나만도)
// mult: 학년별 기술·피지컬 성장 배율 / techMult·physMult: 기술·피지컬 성장 배율 / potential: 잠재력 범위
// coach: 처음 감독 신뢰 (없으면 50. 선발 점수 = 능력치 × 0.75 + 감독 신뢰 × 0.25)
// startHeight·heightBonus: 입학 키·다 컸을 때 키 보정(cm) / heightShare: 측정 5번(중1 9월~중3 9월)마다 남은 키가 크는 몫
// 3년 뒤 최종 능력치·진학은 비슷하게, 1학년 출발은 확실히 다르게 맞춤 (HANDOFF 28절)
export const GROWTH_TYPES = {
  rookie: {
    label: "축구 처음 시작", desc: "공 다루는 건 서툴지만 스펀지처럼 빨아들입니다. 1학년 때 가장 빨리 늡니다.",
    adj: { tech: -10, phys: -2, "mental.confidence": -3 }, mult: [1.3, 1.1, 1.0], techMult: 1, physMult: 1,
    potential: [72, 87], heightBonus: 0, startHeight: 0, coach: 46,
    heightShare: [0.2, 0.19, 0.18, 0.17, 0.16] },
  ace: {
    label: "초등 득점왕 출신", desc: "처음부터 실력이 눈에 띕니다. 대신 갈수록 성장이 느려지고 기대가 부담이 됩니다.",
    adj: { tech: 10, phys: 7, "mental.confidence": 6 }, mult: [1.0, 0.9, 0.8], techMult: 1, physMult: 1,
    potential: [71, 85], heightBonus: 0, startHeight: 3, coach: 60,
    heightShare: [0.3, 0.25, 0.17, 0.1, 0.06] },
  jokgu: {
    label: "초등 족구부 출신", desc: "발등 감각과 점프는 남다릅니다. 땅으로 굴러오는 공과 몸싸움은 이제부터입니다.",
    adj: { tech: -3, "tech.firstTouch": 8, "tech.shoot": 4, "tech.dribble": -2, "tech.defense": -2,
      "phys.jump": 7, "phys.agility": 4, "phys.strength": -3, "phys.stamina": 2, "mental.teamwork": 3 },
    mult: [1.0, 1.0, 1.0], techMult: 1.07, physMult: 1.05,
    potential: [70, 86], heightBonus: 1, startHeight: 1,
    heightShare: [0.2, 0.19, 0.18, 0.17, 0.16] },
  club: {
    label: "클럽에서 떨어지고 온 아이", desc: "유소년 클럽에서 배운 기본기가 탄탄합니다. 테스트에서 떨어진 상처가 남아 있습니다.",
    adj: { tech: 3, "tech.firstTouch": 3, "mental.confidence": -8 }, mult: [1.0, 1.0, 1.0], techMult: 1.05, physMult: 0.97,
    potential: [70, 86], heightBonus: -1, startHeight: -1,
    heightShare: [0.19, 0.19, 0.18, 0.17, 0.16] },
};
// 예전 성장 유형 → 출신 (예전 저장 파일·점검 도구). 대기만성형은 클럽 출신 + 숨은 재능 '늦게 피는 꽃'
export const GROWTH_ALIAS = { early: "ace", steady: "rookie", late: "club", physical: "jokgu", technical: "club", track: "jokgu" };   // track: 육상부 출신(11월 5일 하루)
export const growthTypeOf = k => GROWTH_TYPES[k] || GROWTH_TYPES[GROWTH_ALIAS[k]] || GROWTH_TYPES.rookie;
// 숨은 재능 '늦게 피는 꽃': 선수를 만들 때 이 확률로 몰래 붙고, 중3 3월 신체 측정에서 드러남
export const BLOOM = { chance: 0.1, mult: [0.88, 0.97, 1.3], potential: 3, heightBonus: 3, startHeight: -2,
  heightShare: [0.08, 0.12, 0.18, 0.3, 0.24], revealAt: 3 };

// 포지션 강점: 처음부터 갖고 시작하는 자리별 유리한 점 (효과 계산은 js/engine/edge.js)
export const POS_EDGE = {
  FW: { icon: "⚽", label: "한 방", short: "교체로 들어가 골이나 도움을 올리면 감독 신뢰가 두 배로 오릅니다.",
    list: ["교체로 들어가 골이나 도움을 올리면 감독 신뢰가 두 배로 오릅니다."] },
  MF: { icon: "🎯", label: "경기를 읽는 눈", short: "도움과 가로채기를 함께 하면 평점이 더 오르고, 경기 뒤에 덜 지칩니다.",
    list: ["한 경기에서 도움과 가로채기를 모두 하면 평점을 더 받습니다.", "경기를 뛰어도 피로가 15% 덜 쌓입니다.", "진학 경기에서 도움을 올리거나 공을 3번 이상 끊으면 고교 관심도가 더 오릅니다."] },
  DF: { icon: "🛡️", label: "마지막 벽", short: "무실점으로 막을 때마다 감독 신뢰와 자신감이 오르고, 코너킥에서 골을 노립니다.",
    list: ["60분 이상 뛰고 무실점이면 감독 신뢰와 자신감이 오릅니다.", "3경기 연속 무실점마다 고교 관심도가 오릅니다.", "우리 코너킥 때 올라가 헤더를 노리는 장면이 자주 나오고, 더 잘 들어갑니다."] },
};

// 특성. 효과는 엔진에서 id로 찾아 적용합니다.
export const TRAITS = {
  steelMental: { label: "강철 멘탈", good: true,  desc: "사기가 30 밑으로 잘 떨어지지 않습니다." },
  leadership:  { label: "리더십",   good: true,  desc: "팀워크가 잘 오르고 주장 후보에 유리합니다." },
  clutch:      { label: "승부사",   good: true,  desc: "지고 있을 때 더 강해집니다." },
  bigGame:     { label: "큰 경기 체질", good: true, desc: "대회와 진학 경기에서 실력이 더 나옵니다." },
  diligent:    { label: "성실함",   good: true,  desc: "모든 훈련 효과 +10%, 생활태도가 조금씩 오릅니다." },
  footballIQ:  { label: "축구 IQ",  good: true,  desc: "전술 훈련 효과 +30%, 집중력이 잘 오릅니다." },

  glassBody:   { label: "유리몸",   good: false, desc: "부상 위험이 훨씬 높습니다." },
  inconsistent:{ label: "기복형",   good: false, desc: "주마다 사기가 크게 오르내립니다." },
  lazy:        { label: "게으름",   good: false, desc: "훈련 효과 −10%, 생활태도가 조금씩 떨어집니다." },
  timid:       { label: "소심함",   good: false, desc: "큰 경기와 진학 경기에서 위축됩니다." },
  slump:       { label: "슬럼프형", good: false, desc: "가끔 이유 없이 사기가 뚝 떨어집니다." },

  // ── 경기와 생활 속에서 얻는 특성 (얻는 순간 bonus만큼 능력치가 오름) ──
  champion:  { label: "우승 DNA",    good: true, earned: true, how: "전국대회 우승",
               desc: "대회와 진학 경기에서 선택 성공률이 오릅니다.", bonus: { "mental.competitive": 2, "mental.confidence": 2 } },
  finisher:  { label: "해결사",      good: true, earned: true, how: "한 경기 2골 이상을 4번",
               desc: "내 슈팅이 골로 이어질 확률이 오릅니다.", bonus: { "tech.shoot": 2, "mental.confidence": 1 } },
  ace:       { label: "에이스",      good: true, earned: true, how: "경기 최우수 선수 8번",
               desc: "경기에서 공이 더 자주 나에게 옵니다.", bonus: { "position": 1.5 } },
  wall:      { label: "통곡의 벽",   good: true, earned: true, how: "수비수로 선발 무실점 경기 10번",
               desc: "수비 장면 성공률이 오릅니다.", bonus: { "tech.defense": 2, "mental.focus": 1 } },
  playmaker: { label: "플레이메이커", good: true, earned: true, how: "누적 도움 12개",
               desc: "내 패스를 받은 동료의 슈팅이 더 잘 들어갑니다.", bonus: { "tech.pass": 2, "mental.teamwork": 1 } },
  comeback:  { label: "오뚝이",      good: true, earned: true, how: "6주 이상 걸린 큰 부상에서 복귀",
               desc: "부상 위험이 줄고, 사기가 25 밑으로 잘 안 떨어집니다. '유리몸'이 있었다면 사라집니다.", bonus: { "mental.confidence": 2, "phys.strength": 1 } },
  ironLungs: { label: "강철 체력",   good: true, earned: true, how: "합숙 훈련 2번 + 체력 65 이상",
               desc: "후반에도 몸이 무뎌지지 않습니다.", bonus: { "phys.stamina": 2 } },
  scholar:   { label: "문무겸비",    good: true, earned: true, how: "정기시험 상위권 2번",
               desc: "공부 효과 +20%, 시험 성적이 잘 나옵니다.", bonus: { "student.academic": 3, "student.attitude": 2 } },
  lateBloom: { label: "늦게 피는 꽃", good: true, hidden: true,
               desc: "1·2학년엔 남들보다 조금 더뎠지만, 중3 동안 키와 실력이 한꺼번에 자랍니다." },
  modelStudent: { label: "모범생",   good: true, earned: true, how: "학업 80 이상을 20주 동안 유지",
               desc: "감독님 신뢰가 매주 조금씩 더 오르고, 집중력이 필요한 경기 장면의 성공률이 오릅니다.", bonus: { "mental.focus": 2, "student.attitude": 2 } },
  joker:     { label: "조커",        good: true, earned: true, how: "교체로 들어간 경기에서 골·도움 합쳐 4개",
               desc: "교체로 들어간 경기에서 선택 성공률이 오릅니다.", bonus: { "mental.confidence": 2, "mental.competitive": 1 } },
  unsungHero:{ label: "언성 히어로", good: true, earned: true, pos: "MF", how: "미드필더로 한 경기에 공을 3번 이상 끊어 낸 경기 8번",
               desc: "상대 공을 끊는 장면 성공률이 오르고, 팀워크가 잘 오릅니다.", bonus: { "mental.teamwork": 2, "phys.stamina": 2 } },
  aerial:    { label: "공중볼의 주인", good: true, earned: true, pos: "DF", how: "수비수로 골 2개",
               desc: "코너킥에서 내 헤더가 골이 될 확률이 오릅니다.", bonus: { "phys.jump": 2, "mental.confidence": 1 } },
  setPiece:  { label: "세트피스 장인", good: true, earned: true, how: "프리킥·코너킥·페널티킥(승부차기 포함)에서 성공 15번",
               desc: "프리킥·코너킥·페널티킥 장면 성공률이 오릅니다.", bonus: { "tech.shoot": 1, "tech.cross": 1, "mental.focus": 1 } },
  moodMaker: { label: "분위기 메이커", good: true, earned: true, how: "단짝 친구 관계 80 이상 + 챙기는 후배 관계 70 이상",
               desc: "경기에 져도 사기가 덜 떨어지고, 친구·후배와 더 빨리 가까워집니다.", bonus: { "mental.teamwork": 2 } },
  strongHeart:{ label: "강심장",     good: true, earned: true, needs: "timid", how: "'소심함'을 안고 대회·진학 경기에서 평점 7.5 이상 3번",
               desc: "대회와 진학 경기에서 실력이 더 나옵니다. '소심함'이 사라집니다.", bonus: { "mental.confidence": 2, "mental.competitive": 1 } },
};

// 기존 특성 중에도 경기와 생활 속에서 새로 얻을 수 있는 것
export const EARNABLE = {
  clutch:     { how: "후반 승부처에서 동점골·역전골·결승골 3번", bonus: { "mental.competitive": 2, "mental.confidence": 2 } },
  leadership: { how: "주장 선출", bonus: { "mental.teamwork": 2 } },
  diligent:   { how: "'게으름'을 안고 개인훈련을 한 주가 30주 (게으름이 사라짐)", needs: "lazy", bonus: { "student.attitude": 3 } },
};

export const FACES = ["face_01", "face_02", "face_03", "face_04", "face_05", "face_06"];

export const ROLES = [
  { id: "key",      label: "핵심 선수" },
  { id: "starter",  label: "주전" },
  { id: "rotation", label: "로테이션" },
  { id: "prospect", label: "유망주" },
  { id: "reserve",  label: "육성 대상" },
];

// ── 세부 포지션 (2학년 하계대회가 끝나면 감독님 면담에서 정함) ──
// pos: 큰 포지션 / side: L 왼쪽, R 오른쪽 / slot: 경기장에서 서는 자리 (포지션 안 순서: DF LB·LCB·RCB·RB, MF LM·LCM·RCM·RM, FW ST1·ST2)
// tune: [공격할 때, 수비할 때] 자리에서 앞(+)·뒤(-)로 몇 m, [2] 공격할 때 터치라인 쪽으로 몇 m / fit: 어울리는 정도를 잴 능력치 비중
// taste: 이 자리에서 더 자주(>1)·덜(<1) 나오는 경기 장면
export const DETAIL_POS = {
  poacher: { pos: "FW", label: "포처", slot: 0, tune: [1, 0],
    desc: "박스 안에서 기다렸다가 한 번에 마무리하는 공격수입니다. 문전 혼전, 컷백, 침투 장면이 자주 나옵니다.",
    why: "공이 박스 안에 떨어지면 네가 제일 먼저 반응한다. 골 냄새를 맡는 감각은 가르쳐서 되는 게 아니다.",
    fit: { "tech.shoot": 0.35, "tech.firstTouch": 0.25, "phys.speed": 0.2, "mental.focus": 0.2 },
    taste: { fw_blindside: 1.7, fw_rebound: 1.8, rebound_box: 1.8, fw_near_post: 1.7, fw_cutback_arrive: 1.7, fw_slide_finish: 1.7, fw_through: 1.5, fw_near_run: 1.6, fw_drop_deep: 0.5, fw_false_nine: 0.5 } },
  target: { pos: "FW", label: "타깃형 공격수", slot: 0, tune: [0, 0],
    desc: "몸싸움과 높이로 공을 지켜 주는 공격수입니다. 등지고 받기, 헤더, 공 지켜 주기 장면이 자주 나옵니다.",
    why: "롱볼이 너한테 가면 일단 우리 공이 된다. 수비가 붙어도 안 밀린다. 그건 큰 무기다.",
    fit: { "phys.strength": 0.35, "phys.jump": 0.35, "tech.shoot": 0.15, "tech.firstTouch": 0.15 },
    taste: { fw_layoff_third: 1.3, target_hold: 2.2, fw_hold: 1.8, fw_cross: 1.7, fw_far_post: 1.6, att_corner_head: 1.6, fw_chase: 1.3, fw_solo_run: 0.6, fw_drop_deep: 0.7 } },
  second: { pos: "FW", label: "처진 공격수", slot: 1, tune: [-5, -2],
    desc: "한 칸 내려와 공을 받고 동료를 살려 주는 공격수입니다. 내려와 받기, 연계, 스루패스 장면이 자주 나옵니다.",
    why: "앞에서 기다리기만 하기엔 네 패스가 아깝다. 한 칸 내려와서 공을 만져라. 그럼 경기가 네 쪽으로 돈다.",
    fit: { "tech.dribble": 0.3, "tech.pass": 0.3, "tech.firstTouch": 0.2, "phys.agility": 0.2 },
    taste: { fw_drop_deep: 1.8, fw_false_nine: 1.8, mf_heel: 1.6, mf_onetwo: 1.6, counter_3v2: 1.4, fw_rebound: 0.6, fw_near_post: 0.6 } },
  winger_l: { pos: "MF", side: "L", label: "왼쪽 윙어", group: "winger", slot: 0, tune: [0, 0, 6],
    desc: "측면을 맡는 미드필더입니다. 측면 1 대 1 돌파, 안으로 접어 때리는 슈팅, 먼 쪽 포스트 침투 장면이 자주 나옵니다.",
    why: "측면에서 공을 잡으면 수비가 먼저 물러선다. 속도도 있고 크로스도 된다. 터치라인이 네 자리다.",
    fit: { "phys.speed": 0.3, "tech.dribble": 0.3, "tech.cross": 0.25, "phys.agility": 0.15 },
    taste: { wing_isolation: 2.4, wing_far_post: 2.2, skill_wing: 1.8, mf_switch_receive: 1.6, wx_wind_cross: 1.5, mf_late_arrive: 1, mf_drop_between: 0.2, mf_split: 0.5, df_player_down: 0.5, mf_conductor: 0.5 } },
  winger_r: { pos: "MF", side: "R", label: "오른쪽 윙어", group: "winger", slot: 3, tune: [0, 0, 6],
    desc: "측면을 맡는 미드필더입니다. 측면 1 대 1 돌파, 안으로 접어 때리는 슈팅, 먼 쪽 포스트 침투 장면이 자주 나옵니다.",
    why: "측면에서 공을 잡으면 수비가 먼저 물러선다. 속도도 있고 크로스도 된다. 터치라인이 네 자리다.",
    fit: { "phys.speed": 0.3, "tech.dribble": 0.3, "tech.cross": 0.25, "phys.agility": 0.15 },
    taste: { wing_isolation: 2.4, wing_far_post: 2.2, skill_wing: 1.8, mf_switch_receive: 1.6, wx_wind_cross: 1.5, mf_late_arrive: 1, mf_drop_between: 0.2, mf_split: 0.5, df_player_down: 0.5, mf_conductor: 0.5 } },
  am: { pos: "MF", label: "공격형 미드필더", slot: 2, tune: [7, 3],
    desc: "공격수 바로 뒤에서 마지막 패스를 넣는 미드필더입니다. 스루패스, 중거리, 2선 침투 장면이 자주 나옵니다.",
    why: "수비 사이 틈을 제일 먼저 보는 게 너다. 한 칸 올라가서 마지막 패스를 맡아라.",
    fit: { "tech.pass": 0.35, "tech.dribble": 0.2, "tech.shoot": 0.2, "mental.focus": 0.25 },
    taste: { mf_space: 1.6, mf_open_lane: 1.6, mf_heel: 1.7, mf_halfspace_turn: 1.7, mf_third_man: 1.4, mf_late_arrive: 1.4, mf_lowblock: 1.5, mf_drop_between: 0.4, mf_defend: 0.5, df_block: 0.4, mf_cover: 0.4 } },
  b2b: { pos: "MF", label: "박스 투 박스 미드필더", slot: 2, tune: [3, 0],
    desc: "우리 박스부터 상대 박스까지 쉬지 않고 뛰는 미드필더입니다. 2선 침투, 역습, 압박 장면이 고루 나옵니다.",
    why: "후반 막판에도 네 다리는 멈추지 않는다. 공격도 수비도 다 뛰어 줄 사람이 필요하다.",
    fit: { "phys.stamina": 0.35, "tech.pass": 0.2, "tech.defense": 0.2, "tech.shoot": 0.15, "phys.speed": 0.1 },
    taste: { mf_press_trigger: 1.6, mf_late_arrive: 1.8, mf_counter_launch: 1.5, mf_counterpress: 1.6, mf_press: 1.3, mf_tempo: 1.4 } },
  dm: { pos: "MF", label: "수비형 미드필더", slot: 1, tune: [-7, -3],
    desc: "수비 라인 바로 앞을 지키는 미드필더입니다. 차단, 태클, 빌드업 장면이 자주 나옵니다.",
    why: "네가 수비 앞에 서 있으면 뒤가 편해진다. 공을 뺏고 쉽게 나눠 주는 것, 그게 제일 어려운 일이다.",
    fit: { "tech.defense": 0.35, "mental.teamwork": 0.25, "tech.pass": 0.2, "phys.strength": 0.2 },
    taste: { mf_counter_delay: 1.6, dm_screen: 2.4, mf_defend: 1.7, mf_intercept: 1.7, mf_drop_between: 1.8, df_block: 1.6, mf_cover: 1.6, mf_calm_storm: 1.5, mf_open_lane: 0.6, mf_late_arrive: 0.4, mf_lowblock: 0.5 } },
  cb: { pos: "DF", label: "센터백", slot: 1, tune: [0, 0],
    desc: "골문 앞을 지키는 수비수입니다. 경합, 뒷공간 경주, 코너킥 헤더 장면이 자주 나옵니다.",
    why: "공중볼은 네가 다 이긴다. 공격수가 등을 지고 서면 꼼짝을 못 하더라. 가운데를 맡아라.",
    fit: { "tech.defense": 0.3, "phys.jump": 0.3, "phys.strength": 0.3, "mental.focus": 0.1 },
    taste: { df_back_post: 1.6, df_race: 1.4, df_target_man: 1.7, df_cross: 1.5, df_aerial_long: 1.6, df_last: 1.5, df_goalline: 1.4, df_corner_attack: 1.5, df_long_assist: 0.7, df_overlap: 0.3 } },
  bcb: { pos: "DF", label: "빌드업 센터백", slot: 2, tune: [0, 0],
    desc: "뒤에서 공격을 시작하는 수비수입니다. 압박 벗기기, 롱패스, 직접 몰고 올라가기 장면이 자주 나옵니다.",
    why: "수비수가 이렇게 공을 차는 건 흔하지 않다. 뒤에서 네가 한 번에 찔러 주면 공격이 반은 끝난다.",
    fit: { "tech.pass": 0.35, "tech.defense": 0.25, "mental.focus": 0.2, "tech.firstTouch": 0.2 },
    taste: { df_bait_press: 1.8, df_long_assist: 1.8, df_split_pass: 1.8, df_gk_triangle: 1.7, df_build: 1.6, df_launch: 1.6, df_launch_counter: 1.5, df_race: 0.7, df_overlap: 0.5 } },
  fb_l: { pos: "DF", side: "L", label: "왼쪽 풀백", group: "fb", slot: 0, tune: [0, 0],
    desc: "측면 수비수입니다. 오버래핑, 크로스, 측면 1 대 1 수비 장면이 자주 나옵니다.",
    why: "수비수인데 측면을 끝까지 달려 올라가는 체력이 있다. 크로스도 된다. 측면은 너한테 맡긴다.",
    fit: { "phys.speed": 0.3, "phys.stamina": 0.25, "tech.cross": 0.25, "tech.defense": 0.2 },
    taste: { fb_overlap: 2.4, df_overlap: 1.8, df_bait_press: 0.2, df_fullback_duel: 1.7, df_1v1: 1.5, df_corner_attack: 0.5, df_target_man: 0.5, df_race: 0.7 } },
  fb_r: { pos: "DF", side: "R", label: "오른쪽 풀백", group: "fb", slot: 3, tune: [0, 0],
    desc: "측면 수비수입니다. 오버래핑, 크로스, 측면 1 대 1 수비 장면이 자주 나옵니다.",
    why: "수비수인데 측면을 끝까지 달려 올라가는 체력이 있다. 크로스도 된다. 측면은 너한테 맡긴다.",
    fit: { "phys.speed": 0.3, "phys.stamina": 0.25, "tech.cross": 0.25, "tech.defense": 0.2 },
    taste: { fb_overlap: 2.4, df_overlap: 1.8, df_bait_press: 0.2, df_fullback_duel: 1.7, df_1v1: 1.5, df_corner_attack: 0.5, df_target_man: 0.5, df_race: 0.7 } },
};

// 축구화 (§150): 선수 만들기에서 그림만 보고 고름. 경기장 위 내 선수 신발색이 이 색 (능력치 효과 없음)
export const BOOTS = [
  { id: "orange", img: "boot_orange", color: "#FF7A1A", alt: "주황색 축구화" },
  { id: "yellow", img: "boot_yellow", color: "#F2E51C", alt: "노란색 축구화" },
  { id: "purple", img: "boot_purple", color: "#7B2FD9", alt: "보라색 축구화" },
  { id: "red", img: "boot_red", color: "#E5262B", alt: "빨간색 축구화" },
  { id: "white", img: "boot_white", color: "#F4F7FA", alt: "하얀색 축구화" },
  { id: "blue", img: "boot_blue", color: "#1F4FD8", alt: "파란색 축구화" },
];

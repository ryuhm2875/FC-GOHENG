// 문장 채우기·기본값·선수 실력 계산
// 경기 해설·장면 선택(match.js)에서 역할별로 나눈 모듈
import { JN_TALK, SITUATIONS, PREMATCH } from "../../../data/match.js";
import { SURNAMES, GIVEN_NAMES, LEAGUE_OPPONENTS, NATIONAL_OPPONENTS, ELEMENTARY_OPPONENTS, HIGH_SCHOOLS } from "../../../data/world.js";
import { POSITIONS, DETAIL_POS } from "../../../data/player.js";
import { GOALKEEPERS, STAFF, ROSTER } from "../../../data/roster.js";
import { JN_STAFF } from "../jn.js";
import { SEL_TALK } from "../../../data/finale.js";
import { rand, chance, pick, weighted, clamp, getPath } from "../../rng.js";
import { ovr, mateGrade } from "../team.js";
import { hasTrait, conditionOf } from "../growth.js";
import { styleOf } from "../advice.js";

// 벤치 사람 이름: 전남 대표 경기면 서 감독·한 코치
export const staffOf = (m, who) => (m?.fx?.staff || (m?.fx?.jn ? JN_STAFF : STAFF))[who === "coach" ? "coach" : "assistant"];   // 선발팀 경기는 fx.staff (§141)

export const LENGTH = 70;
export const MY_SLOT = { FW: 0, MF: 1, DF: 1 };        // 경기장에서 내가 서는 자리 (포지션 안 순서). 세부 포지션이 정해지면 그 자리
export const detailOf = p => { const d = p?.detailPos && DETAIL_POS[p.detailPos]; return d && d.pos === p.position ? d : null; };
export const mySlotOf = p => detailOf(p)?.slot ?? MY_SLOT[p.position];
export const HALF = 35;
export const KICKER_REACH = 55;                               // 전담 키커가 공 자리에서 이만큼(미터) 안에 있을 때만 내가 차고, 아니면 기본 키커
export const STATUS_LABEL = { start: "선발 출전", sub: "교체 출전", bench: "벤치 대기", out: "명단 제외" };

// ── 문장 채우기 (받침에 맞는 조사) ───
function batchim(word) {
  const w = String(word);
  const c = w.charCodeAt(w.length - 1);
  if (c >= 0xAC00 && c <= 0xD7A3) return (c - 0xAC00) % 28 !== 0;
  return false;
}
export function fill(tpl, vars) {
  return tpl.replace(/\{(\w+)(?:\|([^/}]+)\/([^}]+))?\}/g, (_, k, a, b) => {
    const v = vars[k] ?? "";
    return a ? v + (batchim(v) ? a : b) : v;
  });
}
export const say = (arr, vars) => fill(pick(arr), vars);
export const randomName = () => weighted(SURNAMES) + pick(GIVEN_NAMES);

function poisson(lambda) {
  const L = Math.exp(-lambda); let k = 0, q = 1;
  do { k++; q *= rand(); } while (q > L);
  return k - 1;
}

export function eligibility(state, fx) {
  const p = state.player;
  if (fx.jnAway) return { ok: false, reason: "전남 대표 소집으로 결장" };   // 소년체전 주간의 고흥FC 경기
  if (p.condition.injury) return { ok: false, reason: "부상으로 결장" };
  const lv = state.flags.academicLevel;
  if (fx.official && lv >= 4) return { ok: false, reason: "학업 부진으로 공식 경기 출전 정지" };
  if (fx.tournament && lv >= 3) return { ok: false, reason: "학업 부진으로 대회 출전 제한" };
  return { ok: true };
}

// 학년이 높은 골키퍼가 나서되, 강한 골키퍼(strong)가 있으면 그 선수가 먼저 나섭니다
export function keeperOf(state) {
  const g = state.calendar.grade;
  const list = GOALKEEPERS.map(k => ({ ...k, g: mateGrade(k, g) })).filter(k => k.g >= 1 && k.g <= 3)
    .sort((a, b) => (b.strong ? 1 : 0) - (a.strong ? 1 : 0) || b.g - a.g);
  return list[0] || { name: "골키퍼" };
}
export function ourKeeper(state) { return keeperOf(state).name; }
// ── 골키퍼 성향 (§132) ── 우리 골키퍼는 data/roster.js GOALKEEPERS의 gkStyle, 상대는 팀마다 고정(팀 이름으로 정함), 그 밖(전남 대표 등)은 이름으로
export const GK_STYLES = ["sweeper", "reflex", "aerial", "steady"];
const strHash = t => { let h = 7; for (const ch of String(t || "")) h = (h * 31 + ch.codePointAt(0)) >>> 0; return h; };
const styleByKey = key => GK_STYLES[strHash(key) % GK_STYLES.length];
export function oppKeeperStyle(opp, gkName) {               // 리그 팀은 data/world.js의 gk (저장 파일이 아니라 data에서 바로 읽음)
  const t = [LEAGUE_OPPONENTS, NATIONAL_OPPONENTS, ELEMENTARY_OPPONENTS, HIGH_SCHOOLS].flat().find(x => x && x.name === opp?.name);
  return t?.gk && GK_STYLES.includes(t.gk) ? t.gk : styleByKey("opp:" + (opp?.id || opp?.name || gkName));
}
export function keeperStyle(name) {
  const k = GOALKEEPERS.find(g => g.name === name);
  return k?.gkStyle && GK_STYLES.includes(k.gkStyle) ? k.gkStyle : styleByKey(name);
}
// 청백전(연습 경기): 축구부를 A조(나)·B조로 나눔. 포지션마다 번갈아 넣어 전력을 맞추고, 내 자리는 A조가 한 명 덜 뽑음
export function practiceSplit(state, roster) {
  const me = state.player.position, a = [], b = [];
  for (const [pos, def] of Object.entries(POSITIONS)) {
    let needA = def.slots - (pos === me ? 1 : 0), needB = def.slots, turnB = true;
    for (const m of roster.filter(x => x.position === pos).sort((x, y) => y.ovrNow - x.ovrNow)) {
      if (needA <= 0 && needB <= 0) break;
      const toB = needA <= 0 || (needB > 0 && turnB);
      (toB ? b : a).push({ ...m, side: pos }); toB ? needB-- : needA--; turnB = !turnB;
    }
  }
  const rest = roster.filter(m => !a.some(x => x.name === m.name) && !b.some(x => x.name === m.name));
  const g = state.calendar.grade, ka = ourKeeper(state);
  const kb = GOALKEEPERS.map(k => ({ ...k, g: mateGrade(k, g) })).find(k => k.g >= 1 && k.g <= 3 && k.name !== ka)?.name || null;
  return { a, b, rest, gkB: kb };
}

// 경기 전 감독·코치 한마디 (지시 tag와 같은 종류의 선택을 하면 성공률 +4%p)
export function pickTalk(state, fx, status, star) {
  const p = state.player;
  const keys = [];
  if (status === "start") keys.push("start");
  // 교체 출전 예정이어도 경기 전에는 벤치 선수와 똑같이 보임 (투입은 깜짝)
  if (status === "sub" || status === "bench") keys.push("bench");
  if (status === "start") {
    if (fx.tournament) keys.push("big");
    if (fx.ko) keys.push("ko");
    if (fx.comp === "hs") keys.push("hs");
    if (p.condition.fatigue >= 60) keys.push("tired");
    if (star >= 1) keys.push("star");
  }
  if (!keys.length) return null;
  if (fx.sel && status === "start") return pick(SEL_TALK.start.filter(t => !t.tag || tagFit(p.position, t.tag) >= 0.18));   // 소집 경기·예비 고1 (§141)
  if (fx.jn && status === "start") { const twice = (state.jnHistory || []).length > 0;
    return pick(JN_TALK.start.filter(t => (!t.tag || tagFit(p.position, t.tag) >= 0.18) && !(t.first && twice) && !(t.again && !twice))); }
  if (status === "start" && !(state.record.starts > 0))
    return { who: "coach", text: "첫 선발이다. 떨리는 거 안다. 첫 패스 하나만 정확하게 해라. 나머지는 몸이 알아서 한다.", tag: tagFit(p.position, "pass") >= 0.18 ? "pass" : "safe" };
  // 내 포지션에서 실제로 따를 수 있는 지시만 (공격수에게 '수비 먼저' 같은 지시가 가지 않게)
  // gk: 그 말이 맞는 상대 골키퍼 성향 (킥오프 때 소개하는 성향과 엇갈리지 않게)
  const gk = oppKeeperStyle(fx.opponent);
  const fits = t => (!t.tag || tagFit(p.position, t.tag) >= 0.18) && (!t.gk || t.gk.includes(gk));
  const special = PREMATCH.filter(t => keys.includes(t.when) && !["start", "sub", "bench"].includes(t.when) && fits(t));
  const pool = special.length && chance(0.6) ? special : PREMATCH.filter(t => keys.includes(t.when) && fits(t));
  const t = pool.length ? pick(pool) : null;
  return t ? { who: t.who, text: t.t, tag: t.tag } : null;
}
// 포지션별로 그 지시를 따를 수 있는 장면의 비율 (처음 한 번 계산)
let FIT = null;
export function tagFit(pos, tag) {
  if (!FIT) {
    FIT = {};
    for (const ps of ["FW", "MF", "DF"]) {
      const sits = SITUATIONS.filter(x => x.pos.includes(ps));
      const tot = sits.reduce((a, x) => a + x.weight, 0) || 1;
      FIT[ps] = {};
      for (const tg of ["shoot", "pass", "dribble", "defend", "physical", "safe"])
        FIT[ps][tg] = sits.filter(x => x.choices.some(c => choiceTag(c) === tg)).reduce((a, x) => a + x.weight, 0) / tot;
    }
  }
  return FIT[pos]?.[tag] ?? 0;
}
export const TAG_LABEL = { shoot: "슈팅", pass: "패스", dribble: "돌파", defend: "수비", physical: "몸싸움", safe: "안정적으로" };
export function choiceTag(c) {
  const st = c.stats || {};
  const top = Object.entries(st).sort((a, b) => b[1] - a[1])[0]?.[0] || "";
  if (st["tech.shoot"] >= 0.5) return "shoot";
  if (st["tech.defense"] >= 0.5) return "defend";
  if ((st["tech.pass"] || 0) + (st["tech.cross"] || 0) >= 0.5) return "pass";
  if (st["tech.dribble"] >= 0.5 || top === "phys.agility" || top === "phys.speed") return "dribble";
  if (top === "phys.strength" || top === "phys.jump") return "physical";
  if (c.diff <= -6 || top.startsWith("mental")) return "safe";
  return null;
}
// 타이밍 버튼이 붙는 결정적 장면
export function timingKind(c) {
  if (["shot", "chip", "head", "tapIn", "pk", "longShot", "acro"].includes(c.win)) return "shot";
  const st = c.stats || {};
  if ((st["tech.defense"] || 0) >= 0.5) return "tackle";
  if (["assist", "killPass"].includes(c.win)) return "pass";
  if ((st["tech.dribble"] || 0) >= 0.5 && c.win !== "keep") return "dribble";
  return null;
}

// 타이밍 버튼의 제목과 문구: 선택지가 실제로 하는 동작에 맞춤
const TIMING_RULES = [
  [/바이시클/, "바이시클 킥", "몸을 던진다!"],
  [/칩슛/, "칩슛", "살짝 띄운다!"],
  [/방향만 바꾼다/, "니어포스트", "방향을 바꾼다!"],
  [/반칙/, "전술적 반칙", "붙잡는다!"],
  [/몸을 던져/, "육탄 방어", "몸을 던진다!"],
  [/띄워 준다/, "로빙 패스", "띄워 준다!"],
  [/사포/, "사포", "띄운다!"],
  [/라보나/, "라보나", "감아 올린다!"],
  [/힐킥/, "힐킥", "뒤꿈치로!"],
  [/헛다리/, "헛다리", "제친다!"],
  [/중거리/, "중거리 슈팅", "때린다!"],
  [/뺏/, "태클", "발을 뻗는다!"],
  [/헤더/, "헤더", "뛰어오른다!"],
  [/발리/, "발리", "발을 갖다 댄다!"],
  [/밀어 넣/, "마무리", "밀어 넣는다!"],
  [/구석으로|가운데로/, "페널티킥", "찬다!"],
  [/버릇대로/, "페널티킥", "찬다!"],
  [/직접 찬다/, "프리킥", "감아 찬다!"],
  [/돌아선다/, "턴", "돌아선다!"],
  [/제친다/, "돌파", "제친다!"],
  [/탈압박/, "탈압박", "빠져나간다!"],
  [/몰고|직접 해결/, "돌파", "치고 나간다!"],
  [/원투/, "원투 패스", "주고 들어간다!"],
  [/침투/, "침투", "뛰어든다!"],
  [/압박|달려든다/, "압박", "달려든다!"],
  [/슬라이딩/, "태클", "몸을 던진다!"],
  [/태클/, "태클", "발을 뻗는다!"],
  [/늦추기|거리를 두고|버틴다|지켜/, "버티기", "버틴다!"],
  [/크로스/, "크로스", "올린다!"],
  [/스루패스/, "스루패스", "찔러 준다!"],
  [/내준다|내줘|동료를 찾는다/, "패스", "내준다!"],
];
const TIMING_DEFAULT = { shot: ["슈팅", "때린다!"], pass: ["패스", "찔러 준다!"], tackle: ["수비", "막아선다!"], dribble: ["돌파", "치고 나간다!"] };
export function timingOf(c) {
  const kind = timingKind(c);
  if (!kind) return null;
  const hit = TIMING_RULES.find(([re]) => re.test(c.label));
  const [label, btn] = hit ? [hit[1], hit[2]] : TIMING_DEFAULT[kind];
  const stat = Object.entries(c.stats || {}).sort((a, b) => b[1] - a[1])[0]?.[0] || "tech.shoot";   // 바늘 난이도는 이 선택의 핵심 능력치로
  return { kind, label, btn, stat };
}

// ── 경기 준비 ───────────────────────
// 경기 결과 수치 맞추기 (tools/dev/baseline.mjs로 기준선과 비교하며 정한 값)
// brk: 공격 단계에서 끊길 확률 배율, att: 공을 잡았을 때 바로 공격을 거는 비율, conv: 슈팅이 골이 될 확률 배율
// 모두 우리 전력 − 상대 전력(D)에 따라 바뀜
// 시험 도구(tools/dev)가 경기 끝마다 내용을 받아 볼 수 있게
export const DEV = { onFinish: null };
export const CAL = { gkStyle: 1, shotVar: 1, phys: 1, sp: 1, gs: 1, brk: 0.1, kb: 30, a0: 2, ka: 14, cu: 6.0, kcu: 5.8, kcun: 80, ct: 2.95, kct: 22, kctn: 13, ft: 0.2, meShot: 1.08, meBias: 0.62, meBiasMF: 1.0, luck: 0.5, mq: 0.8, fin: 0.105, dfk: 1.45, mfk: 0.6, rk: { FW: 0.82, MF: 1.08, DF: 1.1 }, dfCS: 0.45 };   // mq: 선발 경기에서 내 순간이 하나 더 생길 확률, fin: 내 순간 슈팅 성공률 보정, dfk: 수비수가 경기 흐름 중 해낸 수비 기여 배수, mfk: 미드필더 선택 하나가 평점에 주는 몫 (선택이 많은 만큼), rk: 포지션별 평점 배율, dfCS: 수비수 무실점 가산
export const sig = x => 1 / (1 + Math.exp(-x));

// 상대 성향 → 경기장 움직임
const STYLE_SIM = {
  "전방 압박이 강한 팀": { press: true, block: "high" }, "롱볼과 높이로 밀어붙이는 팀": { long: true }, "빠른 역습을 노리는 팀": { counter: true, block: "deep" },
  "공을 오래 돌리는 팀": { keep: true }, "몸싸움이 거친 팀": { rough: true }, "측면 크로스가 많은 팀": { cross: true },
  "수비를 내리고 버티는 팀": { block: "low" }, "에이스 한 명이 끌고 가는 팀": { ace: true },
};
export const styleSim = name => STYLE_SIM[styleOf(name).label] || {};
// 상대 성향에 따라 자주 나오는 장면 (경기마다 장면 구성이 달라지게). 이미 많이 나오는 장면은 넣지 않음 (tools/dev/variety-audit.mjs)
export const OPP_TASTE = {
  press: { mf_third_man: 1.4, mf_split: 1.3, fw_layoff_third: 1.5, fw_through: 1.3, fw_gk_out: 1.4, fw_chase: 1.3 },
  counter: { mf_lowblock: 1.6, mf_halfspace_turn: 1.4, mf_rest_defense: 1.5, mf_counter_delay: 1.5, mf_defend: 1.4, fw_box_turn: 1.3, fw_screen: 1.3, df_2v1: 1.4, df_counter_2v2: 1.4, df_slide_counter: 1.4 },
  keep: { mf_press_trigger: 1.6, mf_intercept: 1.4, mf_counterpress: 1.3, fw_press: 1.4, fw_press_curve: 1.4, fw_gk_short: 1.5, fw_press_fb: 1.3, dm_screen: 1.4, df_step_out: 1.4, df_line_step: 1.3, mf_backpass_steal: 1.4 },
  cross: { df_cross: 1.6, df_back_post: 1.6, df_cutback_guard: 1.4, df_keeper_call: 1.4, df_fullback_duel: 1.4, mf_shield_wing: 1.5, mf_track_runner: 1.4, fw_press_fb: 1.3 },
  long: { df_aerial_long: 1.6, df_target_man: 1.6, df_high_line_cover: 1.4, df_shield_out: 1.3, df_keeper_call: 1.3, mf_second: 1.8, fw_flick_on: 1.3, target_hold: 1.2 },
};
// 중계 첫 줄: 오늘 상대는 이런 팀 (경기장에서 실제로 보이는 성향만)
export const STYLE_INTRO = {
  press: ["압박형", "라인을 높이 올리고, 공을 잃으면 바로 달려든다. 뒤가 비는 팀이다."],
  counter: ["역습형", "자기 진영에 내려앉아 기다리다가, 뺏으면 한 번에 앞으로 찬다."],
  keep: ["점유형", "짧은 패스로 공을 오래 돌린다. 끌려다니면 먼저 지친다."],
  cross: ["측면·크로스형", "측면으로 넓게 벌려 크로스를 올린다. 공이 측면에 가면 박스 안으로 여럿이 들어온다."],
  long: ["롱볼형", "뒤에서 공격수 머리로 길게 차 올리고, 떨어지는 공을 노린다."],
};
// 하프타임 감독님 말 → 후반 처음 15분 팀 움직임 (data/match.js HALFTIME_TALK 문장 그대로)
export const HT_ORDER = {
  "잘하고 있다. 수비 라인 내리지 마라.": "high", "앞서고 있을 때 제일 많이 지는 이유가 뭔지 알아? 내려앉아서다. 계속 올라가.": "high",
  "상대가 후반에 라인 올린다. 뒷공간 노려.": "behind", "공 잡으면 서두르지 마. 시간은 우리 편이다.": "calm",
  "지금 스코어는 잊어. 후반 첫 5분, 거기서 한 번 더 때린다.": "up", "전반은 탐색전이었다. 이제 우리가 먼저 때린다.": "up",
  "측면이 열린다. 후반엔 더 넓게 벌려라.": "wide", "상대 골키퍼가 높은 공에 약하다. 크로스 많이 올려.": "wide", "상대 오른쪽 수비가 지쳤다. 그쪽으로 계속 두드려.": "wide",
  "중원 싸움에서 밀렸다. 미드필더들, 간격 좁혀. 그거 하나면 된다.": "compact",
  "수비 넷 중에 하나만 남기고 다 올라간다. 지는 건 한 골이나 세 골이나 똑같다.": "up", "첫 골만 넣으면 저쪽이 흔들린다. 그 첫 골을 빨리 가져와.": "up",
};
export const HT_ORDER_LINE = {
  up: "후반엔 처음부터 앞으로 올라서기로 했다.", high: "후반엔 수비 라인부터 한 칸 끌어올리기로 했다.", behind: "후반엔 뺏으면 바로 뒷공간을 노리기로 했다.",
  calm: "후반엔 서두르지 않고 공을 돌리기로 했다.", wide: "후반엔 측면을 넓게 쓰기로 했다.", compact: "후반엔 미드필더들 간격부터 좁히기로 했다.",
};

// 경기장 위 22명 (우리 팀은 왼쪽 수비 → 오른쪽 공격). 점 하나하나가 명단의 실제 선수와 이어져 있음
const SLOTS = [["GK", 1], ["DF", 4], ["MF", 4], ["FW", 2]];
// ── 선수 몸과 특기 (§A·§C) ──
// 상대 핵심 선수의 특기(data/world.js OPPONENT_STARS 넷째 칸)와 우리 동료 성향(data/roster.js style)을 경기장 값으로 바꿉니다.
// 능력치 묶음(st)은 그 능력치를 올리고 나머지 넷을 조금씩 내려 합이 0 (팀 전체 힘은 그대로, 색깔만 달라짐).
// 몸 묶음(pace 빠르기, bod 몸싸움, sta 후반 피로 배율)은 대신 다섯 능력치를 1씩 내림. 표에 없는 특기는 아무것도 바꾸지 않음
const BODY_GROUP = {
  pace: { pace: 0.07 }, body: { bod: 12 }, engine: { sta: -0.45 },
  air: { st: "jump", up: 8 }, feet: { st: "drib", up: 6 }, pass: { st: "pass", up: 6 }, shot: { st: "shoot", up: 6 }, def: { st: "def", up: 6 },
};
export const TRAIT_GROUP = {
  "스피드": "pace", "침투": "pace", "뒷공간 침투": "pace", "빠른 역습": "pace",
  "헤더": "air", "제공권": "air", "공중볼": "air",
  "힘": "body", "몸싸움": "body", "거친 몸싸움": "body", "투지": "body",
  "활동량": "engine", "지치지 않는 체력": "engine", "끈질긴 압박": "engine", "전방 압박": "engine",
  "드리블": "feet", "탈압박": "feet", "드리블 돌파": "feet", "침착함": "feet",
  "킬패스": "pass", "롱패스": "pass", "왼발 롱패스": "pass", "바람을 읽는 롱볼": "pass", "패스": "pass", "짧은 패스": "pass", "전진 패스": "pass", "빌드업": "pass", "경기 조율": "pass",
  "중거리 슛": "shot", "골 결정력": "shot", "결정력": "shot", "왼발 슛": "shot", "오른발 감아 차기": "shot", "프리킥": "shot", "세트피스 킥": "shot", "문전 위치 선정": "shot",
  "태클": "def", "1 대 1 수비": "def", "커버 수비": "def", "대인 마크": "def", "수비 조율": "def",
};
const STYLE_GROUP = { "스피드": "pace", "패서": "pass", "파이터": "body", "테크닉": "feet", "골잡이": "shot", "철벽": "def" };   // 우리 동료 성향
const ST_KEYS = ["pass", "shoot", "drib", "def", "jump"];
// x: 경기장 선수 정보 (st가 이미 있음). group 묶음 이름, k 세기 (동료 성향은 0.8)
function applyGroup(x, group, k = 1) {
  const g = BODY_GROUP[group];
  if (!g || CAL.phys === 0) return;
  if (g.st) { for (const s of ST_KEYS) x.st[s] += s === g.st ? g.up * k : -g.up * k / 4; return; }
  for (const s of ST_KEYS) x.st[s] -= k;
  if (g.pace) x.pace = (x.pace ?? 1) + g.pace * k;
  if (g.bod) x.bod = (x.bod ?? 0) + g.bod * k;
  if (g.sta) x.sta = (x.sta ?? 1) + g.sta * k;
}
const mateStyle = name => ROSTER.find(r => r.name === name)?.style || null;   // 저장 파일이 아니라 data에서 바로 읽음 (선생님이 고치면 바로 반영)
// 내 몸: 스피드·체력·몸싸움을 내 종합 능력치와 비교 (실력 자체는 이미 팀 전력·능력치에 들어 있음. 여기서는 어떤 몸을 가진 선수인지만)
export function myBody(state, m, x) {
  if (CAL.phys === 0) return;
  const pl = state.player, ph = pl.stats.phys, o = ovr(pl);
  x.pace = 1 + clamp((ph.speed - o) / 250, -0.06, 0.06);
  x.sta = clamp(1 - (ph.stamina - o) / 50, 0.6, 1.4) * (hasTrait(pl, "ironLungs") ? 0.5 : 1);
  x.bod = clamp((ph.strength - o) * 0.6, -10, 10);
}
const TILT = { GK: {}, DF: { pass: -2, shoot: -12, drib: -8, def: 6, jump: 4 }, MF: { pass: 4, shoot: -2, drib: 2, def: -2, jump: 0 }, FW: { pass: -2, shoot: 6, drib: 4, def: -12, jump: 2 } };
export function pitchPlayers(state, m) {
  const p = state.player;
  const list = [];
  const ours = { GK: [{ name: m.gk.us, number: 1 }], DF: [], MF: [], FW: [] };
  for (const x of m.lineup) ours[x.pos].push({ ...x });
  const avg = m.lineup.reduce((a, x) => a + (x.ovr ?? m.ours), 0) / Math.max(1, m.lineup.length);
  const st = (base, pos) => { const t = TILT[pos] || {}; return { pass: base + (t.pass || 0), shoot: base + (t.shoot || 0), drib: base + (t.drib || 0), def: base + (t.def || 0), jump: base + (t.jump || 0) }; };
  for (const [pos, n] of SLOTS) {
    for (let i = 0; i < n; i++) {
      let who = ours[pos][i], me = false;
      const mySlot = pos === p.position && i === mySlotOf(p);
      if (mySlot && m.status === "start") { ours[pos].splice(i, 0, { name: p.name, number: p.number }); who = ours[pos][i]; me = true; }
      const base = m.ours + ((who?.ovr ?? avg) - avg) * 0.5;
      const u = { id: `u-${pos}-${i}`, team: "us", pos, name: who?.name ?? "", number: who?.number ?? "", me, subSlot: mySlot && m.status === "sub",
        st: me ? myStats(p) : st(base, pos), tune: mySlot ? detailOf(p)?.tune : null, longShot: me ? p.stats.tech.shoot >= 62 && pos !== "DF" : pos === "MF" && (who?.ovr ?? 0) >= 64,
        qMul: me ? myShotMul(state, m) : null };
      if (me) myBody(state, m, u);
      else if (pos !== "GK" && who?.name && !m.fx.jn && !m.fx.sel) applyGroup(u, STYLE_GROUP[mateStyle(who.name)], 0.8);
      list.push(u);
      const opp = pos === "GK" ? { name: m.gk.them, number: 1 } : m.oppPlayers.filter(o => o.pos === pos)[i];
      const ace = !!(opp && m.oppAce && opp.name === m.oppAce.name);
      const t = { id: `t-${pos}-${i}`, team: "them", pos, name: opp?.name ?? "", number: opp?.number ?? "", me: false,
        st: st(m.theirs + (ace ? 6 : opp?.star != null ? 3 : 0), pos), ace, longShot: ace && pos !== "DF" };
      if (opp?.trait) applyGroup(t, TRAIT_GROUP[opp.trait]);
      else if (m.fx.practice && opp?.name) applyGroup(t, STYLE_GROUP[mateStyle(opp.name)], 0.8);   // 청백전 B조도 우리 축구부 선수
      list.push(t);
    }
  }
  return list;
}
export const myStats = p => ({ pass: p.stats.tech.pass, shoot: p.stats.tech.shoot, drib: p.stats.tech.dribble, def: p.stats.tech.defense, jump: p.stats.phys.jump });
// 내 슈팅: 슈팅 능력치(시뮬레이션이 팀 전력과 비교), 자신감·컨디션·해결사 특성, 헤딩은 점프력 60%
export function myShotMul(state, m) {
  const pl = state.player;
  const cond = conditionOf(pl).match;
  return kind => {
    let k = CAL.meShot * Math.exp((pl.stats.mental.confidence - 50) / 220) * (1 + cond * 3) * (hasTrait(pl, "finisher") ? 1.15 : 1);
    if (kind === "head") k *= Math.exp(((pl.stats.phys.jump * 0.6 + pl.stats.tech.shoot * 0.4) - pl.stats.tech.shoot) / 40);
    return k;
  };
}

// 능력치 조건 (장면·선택지가 열리는지)
export function meets(state, req) {
  return !req || Object.entries(req).every(([k, v]) => getPath(state.player.stats, k) >= v);
}

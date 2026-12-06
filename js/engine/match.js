// 경기 엔진: 경기장 시뮬레이션(sim.js)이 실제로 경기를 굴리고, 여기서는 그 사건을 중계 문장으로 받아 적습니다.
// 공이나 상황이 실제로 나에게 오면 그때의 자리와 압박에 맞는 장면(SITUATIONS)을 골라 멈추고 선택을 받습니다.
// 선택 결과는 다시 경기장에서 일어나게 합니다 (슛이면 실제로 차고, 뺏기면 상대 공으로 이어짐).
import { GK_INTRO, GK_STYLE_LINE, GK_DAY, JN_TALK, SITUATIONS, OUTCOMES, LINES, HALFTIME_TALK, HT_TALK, PLAYS, FINISH, RESULT, AMBIENT, TO_ME, SIGNATURE, ME_IN_PLAY, BREAK, PREMATCH, FLOW, SIM_LINES } from "../../data/match.js";
import { SURNAMES, GIVEN_NAMES, LEAGUE_OPPONENTS, NATIONAL_OPPONENTS, ELEMENTARY_OPPONENTS, HIGH_SCHOOLS } from "../../data/world.js";
import { POSITIONS, DETAIL_POS } from "../../data/player.js";
import { GOALKEEPERS, STAFF, ROSTER } from "../../data/roster.js";
import { JN_STAFF } from "./jn.js";
// 벤치 사람 이름: 전남 대표 경기면 서 감독·한 코치
export const staffOf = (m, who) => (m?.fx?.jn ? JN_STAFF : STAFF)[who === "coach" ? "coach" : "assistant"];
import { rand, int, range, normal, chance, pick, weighted, clamp, getPath, shuffle } from "../rng.js";
import { ovr, depthChart, teamStrength, activeRoster, mateGrade } from "./team.js";
import { hasTrait, applyGain, conditionOf } from "./growth.js";
import { applyResult, TEAM_NAME } from "./season.js";
import { matchMails, styleOf, formOfTeam } from "./advice.js";
import { isBirthdayWeek } from "./birthday.js";
import { turnInfo } from "./calendar.js";
import { oppLineup, noteOpp } from "./opponents.js";
import { nemesisOf, nemesisAfter } from "./nemesis.js";
import { SCENES } from "../../data/scenes.js";
import { KICKER_KIND } from "./kicker.js";
import { gkMul } from "./sim.js";
import { createSim, setGameState, step as simStep, DT, RATE, HALF_T, playT, kickoffSetup, soSetup, soKick, soReady, soSetResult, soCancelNext, setScript, stageStart, minuteOf, meOf, gkOf, setRestart, passTo, kickLoose, pokeOut } from "./sim.js";

export const LENGTH = 70;
export const MY_SLOT = { FW: 0, MF: 1, DF: 1 };        // 경기장에서 내가 서는 자리 (포지션 안 순서). 세부 포지션이 정해지면 그 자리
export const detailOf = p => { const d = p?.detailPos && DETAIL_POS[p.detailPos]; return d && d.pos === p.position ? d : null; };
export const mySlotOf = p => detailOf(p)?.slot ?? MY_SLOT[p.position];
export const HALF = 35;
const KICKER_REACH = 55;                               // 전담 키커가 공 자리에서 이만큼(미터) 안에 있을 때만 내가 차고, 아니면 기본 키커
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
const say = (arr, vars) => fill(pick(arr), vars);
const randomName = () => weighted(SURNAMES) + pick(GIVEN_NAMES);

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
function keeperOf(state) {
  const g = state.calendar.grade;
  const list = GOALKEEPERS.map(k => ({ ...k, g: mateGrade(k, g) })).filter(k => k.g >= 1 && k.g <= 3)
    .sort((a, b) => (b.strong ? 1 : 0) - (a.strong ? 1 : 0) || b.g - a.g);
  return list[0] || { name: "골키퍼" };
}
function ourKeeper(state) { return keeperOf(state).name; }
// ── 골키퍼 성향 (§132) ── 우리 골키퍼는 data/roster.js GOALKEEPERS의 gkStyle, 상대는 팀마다 고정(팀 이름으로 정함), 그 밖(전남 대표 등)은 이름으로
export const GK_STYLES = ["sweeper", "reflex", "aerial", "steady"];
const strHash = t => { let h = 7; for (const ch of String(t || "")) h = (h * 31 + ch.codePointAt(0)) >>> 0; return h; };
const styleByKey = key => GK_STYLES[strHash(key) % GK_STYLES.length];
function oppKeeperStyle(opp, gkName) {               // 리그 팀은 data/world.js의 gk (저장 파일이 아니라 data에서 바로 읽음)
  const t = [LEAGUE_OPPONENTS, NATIONAL_OPPONENTS, ELEMENTARY_OPPONENTS, HIGH_SCHOOLS].flat().find(x => x && x.name === opp?.name);
  return t?.gk && GK_STYLES.includes(t.gk) ? t.gk : styleByKey("opp:" + (opp?.id || opp?.name || gkName));
}
function keeperStyle(name) {
  const k = GOALKEEPERS.find(g => g.name === name);
  return k?.gkStyle && GK_STYLES.includes(k.gkStyle) ? k.gkStyle : styleByKey(name);
}
// 청백전(연습 경기): 축구부를 A조(나)·B조로 나눔. 포지션마다 번갈아 넣어 전력을 맞추고, 내 자리는 A조가 한 명 덜 뽑음
function practiceSplit(state, roster) {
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
function pickTalk(state, fx, status, star) {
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
  if (fx.jn && status === "start") { const twice = (state.jnHistory || []).length > 0;
    return pick(JN_TALK.start.filter(t => (!t.tag || tagFit(p.position, t.tag) >= 0.18) && !(t.first && twice) && !(t.again && !twice))); }
  if (status === "start" && !(state.record.starts > 0))
    return { who: "coach", text: "첫 선발이다. 떨리는 거 안다. 첫 패스 하나만 정확하게 해라. 나머지는 몸이 알아서 한다.", tag: tagFit(p.position, "pass") >= 0.18 ? "pass" : "safe" };
  // 내 포지션에서 실제로 따를 수 있는 지시만 (공격수에게 '수비 먼저' 같은 지시가 가지 않게)
  const fits = t => !t.tag || tagFit(p.position, t.tag) >= 0.18;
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
const sig = x => 1 / (1 + Math.exp(-x));

// 상대 성향 → 경기장 움직임
const STYLE_SIM = {
  "전방 압박이 강한 팀": { press: true, block: "high" }, "롱볼과 높이로 밀어붙이는 팀": { long: true }, "빠른 역습을 노리는 팀": { counter: true, block: "deep" },
  "공을 오래 돌리는 팀": { keep: true }, "몸싸움이 거친 팀": { rough: true }, "측면 크로스가 많은 팀": { cross: true },
  "수비를 내리고 버티는 팀": { block: "low" }, "에이스 한 명이 끌고 가는 팀": { ace: true },
};
export const styleSim = name => STYLE_SIM[styleOf(name).label] || {};
// 상대 성향에 따라 자주 나오는 장면 (경기마다 장면 구성이 달라지게). 이미 많이 나오는 장면은 넣지 않음 (tools/dev/variety-audit.mjs)
const OPP_TASTE = {
  press: { mf_third_man: 1.4, mf_split: 1.3, fw_layoff_third: 1.5, fw_through: 1.3, fw_gk_out: 1.4, fw_chase: 1.3 },
  counter: { mf_lowblock: 1.6, mf_halfspace_turn: 1.4, mf_rest_defense: 1.5, mf_counter_delay: 1.5, mf_defend: 1.4, fw_box_turn: 1.3, fw_screen: 1.3, df_2v1: 1.4, df_counter_2v2: 1.4, df_slide_counter: 1.4 },
  keep: { mf_press_trigger: 1.6, mf_intercept: 1.4, mf_counterpress: 1.3, fw_press: 1.4, fw_press_curve: 1.4, fw_gk_short: 1.5, fw_press_fb: 1.3, dm_screen: 1.4, df_step_out: 1.4, df_line_step: 1.3, mf_backpass_steal: 1.4 },
  cross: { df_cross: 1.6, df_back_post: 1.6, df_cutback_guard: 1.4, df_keeper_call: 1.4, df_fullback_duel: 1.4, mf_shield_wing: 1.5, mf_track_runner: 1.4, fw_press_fb: 1.3 },
  long: { df_aerial_long: 1.6, df_target_man: 1.6, df_high_line_cover: 1.4, df_shield_out: 1.3, df_keeper_call: 1.3, mf_second: 1.8, fw_flick_on: 1.3, target_hold: 1.2 },
};
// 중계 첫 줄: 오늘 상대는 이런 팀 (경기장에서 실제로 보이는 성향만)
const STYLE_INTRO = {
  press: ["압박형", "라인을 높이 올리고, 공을 잃으면 바로 달려든다. 뒤가 비는 팀이다."],
  counter: ["역습형", "자기 진영에 내려앉아 기다리다가, 뺏으면 한 번에 앞으로 찬다."],
  keep: ["점유형", "짧은 패스로 공을 오래 돌린다. 끌려다니면 먼저 지친다."],
  cross: ["측면·크로스형", "측면으로 넓게 벌려 크로스를 올린다. 공이 측면에 가면 박스 안으로 여럿이 들어온다."],
  long: ["롱볼형", "뒤에서 공격수 머리로 길게 차 올리고, 떨어지는 공을 노린다."],
};
// 하프타임 감독님 말 → 후반 처음 15분 팀 움직임 (data/match.js HALFTIME_TALK 문장 그대로)
const HT_ORDER = {
  "잘하고 있다. 수비 라인 내리지 마라.": "high", "앞서고 있을 때 제일 많이 지는 이유가 뭔지 알아? 내려앉아서다. 계속 올라가.": "high",
  "상대가 후반에 라인 올린다. 뒷공간 노려.": "behind", "공 잡으면 서두르지 마. 시간은 우리 편이다.": "calm",
  "지금 스코어는 잊어. 후반 첫 5분, 거기서 한 번 더 때린다.": "up", "전반은 탐색전이었다. 이제 우리가 먼저 때린다.": "up",
  "측면이 열린다. 후반엔 더 넓게 벌려라.": "wide", "상대 골키퍼가 높은 공에 약하다. 크로스 많이 올려.": "wide", "상대 오른쪽 수비가 지쳤다. 그쪽으로 계속 두드려.": "wide",
  "중원 싸움에서 밀렸다. 미드필더들, 간격 좁혀. 그거 하나면 된다.": "compact",
  "수비 넷 중에 하나만 남기고 다 올라간다. 지는 건 한 골이나 세 골이나 똑같다.": "up", "첫 골만 넣으면 저쪽이 흔들린다. 그 첫 골을 빨리 가져와.": "up",
};
const HT_ORDER_LINE = {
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
function myBody(state, m, x) {
  if (CAL.phys === 0) return;
  const pl = state.player, ph = pl.stats.phys, o = ovr(pl);
  x.pace = 1 + clamp((ph.speed - o) / 250, -0.06, 0.06);
  x.sta = clamp(1 - (ph.stamina - o) / 50, 0.6, 1.4) * (hasTrait(pl, "ironLungs") ? 0.5 : 1);
  x.bod = clamp((ph.strength - o) * 0.6, -10, 10);
}
const TILT = { GK: {}, DF: { pass: -2, shoot: -12, drib: -8, def: 6, jump: 4 }, MF: { pass: 4, shoot: -2, drib: 2, def: -2, jump: 0 }, FW: { pass: -2, shoot: 6, drib: 4, def: -12, jump: 2 } };
function pitchPlayers(state, m) {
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
      else if (pos !== "GK" && who?.name && !m.fx.jn) applyGroup(u, STYLE_GROUP[mateStyle(who.name)], 0.8);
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
const myStats = p => ({ pass: p.stats.tech.pass, shoot: p.stats.tech.shoot, drib: p.stats.tech.dribble, def: p.stats.tech.defense, jump: p.stats.phys.jump });
// 내 슈팅: 슈팅 능력치(시뮬레이션이 팀 전력과 비교), 자신감·컨디션·해결사 특성, 헤딩은 점프력 60%
function myShotMul(state, m) {
  const pl = state.player;
  const cond = conditionOf(pl).match;
  return kind => {
    let k = CAL.meShot * Math.exp((pl.stats.mental.confidence - 50) / 220) * (1 + cond * 3) * (hasTrait(pl, "finisher") ? 1.15 : 1);
    if (kind === "head") k *= Math.exp(((pl.stats.phys.jump * 0.6 + pl.stats.tech.shoot * 0.4) - pl.stats.tech.shoot) / 40);
    return k;
  };
}

export function prepareMatch(state, info, fx) {
  SCENE_NO++;
  const p = state.player;
  const elig = eligibility(state, fx);
  const depth = depthChart(state);

  let status = "out", minIn = 0;
  if (fx.practice) status = "start";                 // 청백전: 늘 선발
  else if (elig.ok) {
    if (depth.rank <= depth.slots) status = "start";
    else if (!fx.official) { status = "sub"; minIn = int(30, 40); }
    else if (depth.rank <= depth.slots + 2 && chance(0.65)) { status = "sub"; minIn = int(45, 60); }
    else if (depth.rank <= depth.slots + 3) status = "bench";
  }
  let restNote = null;
  const cup = fx.jn ? state.jnCup : null;           // 전남 대표 경기: 뽑힌 선수라 늘 선발
  if (cup) { status = elig.ok ? "start" : "out"; minIn = 0; }
  if (status === "start" && fx.official && !fx.ko && p.condition.fatigue >= 85) {
    status = "sub"; minIn = int(40, 50);
    restNote = `피로가 ${Math.round(p.condition.fatigue)}까지 쌓여 감독님이 후반에 넣기로 하셨다.`;
  }
  const onPitch = status === "start" || status === "sub";
  const cond = conditionOf(p);
  const teamAvg = cup ? cup.str : teamStrength(state, false);
  const myOvr = ovr(p);
  const star = onPitch ? clamp((myOvr - teamAvg) / 15 + (hasTrait(p, "ace") ? 0.2 : 0), 0, 1.7) : 0;

  const roster0 = cup ? cup.squad.map(x => ({ name: x.name, number: x.number, position: x.pos, ovrNow: cup.str + (x.school ? 0.5 : 0) + (x.nemesis ? 1 : 0), school: x.school })) : activeRoster(state);
  const split = fx.practice ? practiceSplit(state, roster0) : null;
  const roster = split ? [...split.a, ...split.rest] : roster0;          // 청백전: 우리 편은 A조 (모자라면 남은 선수)
  const lineup = [];
  for (const [pos, def] of Object.entries(POSITIONS)) {
    const n = def.slots - (status === "start" && pos === p.position ? 1 : 0);
    roster.filter(m => m.position === pos).sort((a, b) => b.ovrNow - a.ovrNow).slice(0, n)
      .forEach(m => lineup.push({ name: m.name, number: m.number, pos, ovr: m.ovrNow, ...(m.school ? { school: m.school } : {}) }));
  }
  // 안전장치: 어느 포지션이 모자라면 다른 포지션 후보가 내려오거나 올라가서 채우고, 그래도 없으면 신입생이 채움
  for (const [pos, def] of Object.entries(POSITIONS)) {
    const need = def.slots - (status === "start" && pos === p.position ? 1 : 0);
    let have = lineup.filter(x => x.pos === pos).length;
    while (have < need) {
      const spare = roster.filter(m => !lineup.some(l => l.name === m.name)).sort((a, b) => b.ovrNow - a.ovrNow)[0];
      if (spare) lineup.push({ name: spare.name, number: spare.number, pos, ovr: spare.ovrNow });
      else lineup.push({ name: `신입생 ${randomName()}`, number: 90 + have, pos, ovr: 40 });
      have++;
    }
  }
  // 상대 필드 선수 10명 (DF 4, MF 4, FW 2). 경기장 위 번호와 중계 이름이 같은 사람
  const usedNames = new Set([p.name, ...roster.map(r => r.name), ...GOALKEEPERS.map(g => g.name)]);
  // 핵심 선수가 있는 팀은 그 판에서 고정된 선수단으로 (data/world.js의 OPPONENT_STARS)
  const nem = nemesisOf(state, fx.opponent.name);
  const known = oppLineup(state, fx.opponent.name, info.turn, nem?.name);
  let oppPlayers;
  if (split) {                                        // 청백전: 상대는 B조 (우리 축구부 선수들)
    split.b.forEach(x => usedNames.add(x.name));
    oppPlayers = split.b.map(x => ({ name: x.name, number: x.number, pos: x.position }));
    const pool = split.rest.filter(m => !lineup.some(l => l.name === m.name));
    for (const [pos, n] of [["DF", 4], ["MF", 4], ["FW", 2]]) {
      for (let have = oppPlayers.filter(x => x.pos === pos).length; have < n; have++) {
        const sp = pool.shift();
        if (sp) oppPlayers.push({ name: sp.name, number: sp.number, pos });
        else { let name; do { name = randomName(); } while (usedNames.has(name)); usedNames.add(name); oppPlayers.push({ name: `신입생 ${name}`, number: 90 + oppPlayers.length, pos }); }
      }
    }
    oppPlayers.sort((a, b) => ["DF", "MF", "FW"].indexOf(a.pos) - ["DF", "MF", "FW"].indexOf(b.pos));
  } else if (known) {
    oppPlayers = known.lineup.map(x => ({ name: x.name, number: x.number, pos: x.pos, star: x.star, trait: x.trait || null }));
    oppPlayers.forEach(x => usedNames.add(x.name));
    for (const [pos, n] of [["DF", 4], ["MF", 4], ["FW", 2]]) {
      for (let have = oppPlayers.filter(x => x.pos === pos).length; have < n; have++) {
        let name; do { name = randomName(); } while (usedNames.has(name)); usedNames.add(name);
        oppPlayers.push({ name, number: 40 + oppPlayers.length, pos });
      }
    }
    oppPlayers.sort((a, b) => ["DF", "MF", "FW"].indexOf(a.pos) - ["DF", "MF", "FW"].indexOf(b.pos));
  } else {
    oppPlayers = shuffle([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 14, 17]).slice(0, 10).map((n, i) => {
      let name; do { name = randomName(); } while (usedNames.has(name)); usedNames.add(name);
      return { name, number: n, pos: i < 4 ? "DF" : i < 8 ? "MF" : "FW" };
    });
  }
  const oppAce = known?.ace ? { name: known.ace.name, pos: known.ace.pos, trait: known.ace.trait, grade: known.ace.grade, number: known.ace.number } : null;
  // 교체로 들어갈 같은 포지션 후보 (부상 교체용)
  const benchAll = roster.filter(m => !lineup.some(l => l.name === m.name)).sort((a, b) => (b.position === p.position) - (a.position === p.position) || b.ovrNow - a.ovrNow);
  const bench = benchAll.map(m => ({ name: m.name, number: m.number }));

  // 내가 뛰면 내 능력치와 컨디션이 팀 전력에 직접 더해짐
  const ours = cup ? cup.str * 0.6 + 50 * 0.4 + (onPitch ? (myOvr - teamAvg) * 0.12 + cond.match * 15 : 0)
    : teamStrength(state, onPitch) * 0.6 + 50 * 0.4 + (onPitch ? (myOvr - teamAvg) * 0.12 + cond.match * 15 : 0)
    + (keeperOf(state).strong ? 1.5 : 0);
  const theirs = split ? teamStrength(state, false) * 0.6 + 50 * 0.4 : fx.opponent.strength + (oppAce ? 0.6 : known?.absent ? -1.5 : 0) + (nem ? 1.2 : 0);   // 맞수가 있는 날은 그 팀이 더 독하게 나옴   // 에이스가 뛰면 조금 더 강하고, 빠지면 약해짐

  // 시간에 맞춰 일어나는 일 (분위기 문장, 교체 투입, 부상). 골과 공격은 경기장에서 실제로 일어남
  const timed = [];
  for (let i = 0, n = int(3, 5); i < n; i++) timed.push({ type: "ambient", minute: int(2, LENGTH - 1) });
  const momentQ = [];
  if (onPitch) {
    const from = status === "start" ? 1 : minIn + 1;
    // 능력치가 팀 평균보다 높을수록 공이 더 자주 나에게 옴
    // 미드필더는 조율·도움·수비를 다 하는 자리라 선택 상황이 2~3번 더 (교체 출전은 뛴 시간만큼)
    const extra = p.position === "MF" ? int(3, 4) : 0;               // 계획의 80%쯤이 실제로 나오므로 3~4개를 더 넣어 실제로 2~3번 더
    const n = status === "start" ? int(6, 7) + Math.round(star * 1.5) + (chance(CAL.mq) ? 1 : 0) + extra
      : Math.max(2, Math.round((LENGTH - minIn) / LENGTH * (7 + star * 2 + extra)));
    for (let i = 0; i < n; i++) momentQ.push(int(from, Math.max(from + 4, LENGTH - 6)));   // 경기장에서 상황이 올 때까지 기다리므로 끝나기 조금 전까지만
    if (status === "sub") timed.push({ type: "subIn", minute: minIn });
    // 경기 중 부상 (드묾). 피로가 높을수록, 유리몸이면 더 자주
    const share = (LENGTH - (status === "start" ? 0 : minIn)) / LENGTH;
    const injP = 0.012 * share * (1 + p.condition.fatigue / 60) * (hasTrait(p, "glassBody") ? 1.8 : 1) * (hasTrait(p, "comeback") ? 0.8 : 1);
    if (chance(injP)) timed.push({ type: "injury", minute: int(from + 3, LENGTH - 2) });
  }
  timed.sort((a, b) => a.minute - b.minute);
  momentQ.sort((a, b) => a - b);

  // 날씨와 시간대 (화면 연출과 중계 문장에만 쓰임. 승패 계산에는 영향 없음)
  const mo = info.month;
  const weather = [6, 7].includes(mo) ? (chance(0.38) ? "rain" : mo === 7 && chance(0.4) ? "hot" : "clear")
    : mo === 8 ? (chance(0.18) ? "rain" : chance(0.5) ? "hot" : "clear")
    : [12, 1, 2].includes(mo) ? (chance(0.45) ? "cold" : chance(0.2) ? "wind" : "clear")
    : chance(0.1) ? "rain" : chance(0.22) ? "wind" : "clear";
  const sky = ["summer", "winter"].includes(fx.comp) ? (chance(0.5) ? "night" : "day") : fx.comp === "league" && chance(0.3) ? "dusk" : "day";
  let physGap = 0;
  if (fx.comp === "hs") physGap = clamp((172 - p.body.height) / 120 + (58 - p.stats.phys.strength) / 160, 0, 0.12);

  const m = {
    fx, turn: info.turn, grade: info.grade, status, reason: elig.ok ? null : elig.reason, restNote,
    star, me: p.name, myPos: p.position, detail: detailOf(p), detailKey: detailOf(p) ? p.detailPos : null,
    minIn: status === "sub" ? minIn : 0, onPitch,
    prep: state.meetingBuff?.turn === info.turn ? state.meetingBuff : null,    // 경기 전 미팅에서 한 대답
    order: (() => {                                  // 감독님 주간 지시를 따른 주 (orders.js)
      const o = state.order;
      if (!o || !o.done || o.turn !== state.calendar.turn || !o.stat || o.stat.startsWith("student")) return null;
      return o.tag ? { tag: o.tag, bonus: 0.03 } : { tag: null, bonus: 0.015 };
    })(),
    bond: (() => {                                   // 복선 회수: 정해진 기간 안의 선발 경기 한 번
      const b = state.flags.bond; if (!b) return null;
      if (b.until != null && info.turn > b.until) { state.flags.bond = null; return null; }
      if (status !== "start") return null;
      state.flags.bond = null; return b;
    })(),
    lineupStart: lineup.map(x => ({ ...x })),
    ours, theirs, lineup, oppPlayers, oppAce, oppAceAbsent: known?.absent?.name || null, bench, nemesisOn: nem && oppPlayers.some(x => x.name === nem.name) ? nem.name : null, talk: pickTalk(state, fx, status, star),
    gk: { us: cup ? cup.gk : ourKeeper(state), them: split?.gkB || (() => { let n; do { n = randomName(); } while (usedNames.has(n)); usedNames.add(n); return n; })() }, myNumber: p.number,
    timed, momentQ, minute: 0, score: [0, 0],
    stats: { us: { shots: 0, on: 0, corners: 0, cards: 0 }, them: { shots: 0, on: 0, corners: 0, cards: 0 }, poss: 50 },
    goalsLog: [],
    my: { goals: 0, assists: 0, delta: 0, decisions: 0, successes: 0, log: [], followed: 0, timing: [] },
    formSwing: hasTrait(p, "inconsistent") ? normal(0, 0.06) : 0, physGap,
    feed: [], pending: null, half: 1, done: false, used: {}, trailed: { us: false, them: false },
    weather, sky,
    flow: 0,                                       // 경기 흐름 −1(상대) ~ +1(우리). 내 선택의 성공·실패로 바뀜
    started: false, lastT: -9,
  };
  // 경기장 시뮬레이션
  m.players = pitchPlayers(state, m);
  const oppStyle = styleSim(fx.opponent.name);
  m.oppForm = fx.practice || fx.elementary ? "442" : formOfTeam(fx.opponent.name);   // 상대 포메이션 (청백전·초등부는 4-4-2)
  m.gkStyle = CAL.gkStyle ? { us: keeperStyle(m.gk.us), them: m.fx.practice ? keeperStyle(m.gk.them) : oppKeeperStyle(fx.opponent, m.gk.them) } : { us: null, them: null };
  const S = createSim({ gkStyle: m.gkStyle, shotVar: !!CAL.shotVar, spVar: !!CAL.sp, gsOn: !!CAL.gs, players: m.players, str: { us: ours, them: theirs }, style: { us: {}, them: oppStyle }, form: { them: m.oppForm }, blocks: { us: "mid", them: oppStyle.block || "mid" }, weather });
  const D = ours - theirs;
  S.brk = { us: CAL.brk * Math.exp(-D / CAL.kb), them: CAL.brk * Math.exp(D / CAL.kb) };
  S.attackP = { us: sig(CAL.a0 + D / CAL.ka), them: sig(CAL.a0 - D / CAL.ka) };
  // 그날그날 운 (같은 전력이라도 잘 들어가는 날, 안 들어가는 날이 있음)
  S.conv = { us: CAL.cu * Math.exp(D / (D > 0 ? CAL.kcu : CAL.kcun)) * Math.exp(normal(0, CAL.luck)),
    them: CAL.ct * (CAL.ft + (1 - CAL.ft) * Math.exp(-D / (D < 0 ? CAL.kctn : CAL.kct))) * Math.exp(normal(0, CAL.luck)) };
  S.meBias = onPitch ? (p.position === "MF" ? CAL.meBiasMF : CAL.meBias) / (1 + star * 0.4) : 1;   // 잘하는 선수일수록 동료들이 더 자주 찾음
  S.noPen = {};
  Object.defineProperty(m, "sim", { value: S, enumerable: false, configurable: true, writable: true });
  m.oppBlock = oppStyle.block || "mid";
  // 세트피스 전담 키커(§107): 재시작 자리에서 내가 경기장 위에 있으면 그 공을 내가 찹니다
  const kickerFlags = state.flags?.kicker || {};
  S.pickTaker = (kind, team, spot) => {
    const k = KICKER_KIND[kind];
    if (!k || team !== "us" || !kickerFlags[k]) return null;
    const M = meOf(S);
    if (!M || !M.ri || M.stun > 0) return null;                                                     // 벤치·퇴장·넘어진 상태는 기본 키커
    if (spot && Math.hypot(M.x - spot[0], M.y - spot[1]) > KICKER_REACH) return null;              // 너무 멀면 공이 순간이동하므로 기본 키커
    return M;
  };
  m.oppTaste = fx.elementary ? null : OPP_TASTE[styleOf(fx.opponent.name).key] || null;   // 상대 성향에 따라 자주 나오는 장면
  m.recent = {}; for (const ids of recentOf(state)) for (const id of ids) m.recent[id] = (m.recent[id] || 0) + 1;   // 최근 경기에서 본 장면
  return m;
}

// ── 이름 ────────────────────────────
const mateName = (m, prefer = ["FW", "MF"]) => {
  const pool = m.lineup.filter(x => prefer.includes(x.pos));
  return pick(pool.length ? pool : m.lineup)?.name || "동료";
};
const oppName = (m, prefer = ["FW", "MF"]) => {
  if (m.nemesisOn && m.oppPlayers.some(x => x.name === m.nemesisOn && prefer.includes(x.pos)) && chance(0.4)) return m.nemesisOn;   // 맞수 이름이 자주 나옴
  if (m.oppAce && prefer.includes(m.oppAce.pos) && m.oppPlayers.some(x => x.name === m.oppAce.name) && chance(0.35)) return m.oppAce.name;
  const pool = m.oppPlayers.filter(x => prefer.includes(x.pos));
  return pick(pool.length ? pool : m.oppPlayers).name;
};

// 골이 들어간 뒤 스코어와 흐름을 알려 주는 한 줄
function goalNote(m, team, min, ts) {
  const [a, b] = m.score;
  const d = team === "us" ? a - b : b - a;      // 득점한 팀 기준 점수 차
  const behind = team === "us" ? m.trailed.us : m.trailed.them;
  // 골 뒤 한 줄 (같은 문장이 반복되지 않게 몇 가지 중에서 고름)
  const N = {
    tie:   [["동점골! 승부는 다시 원점이다.", "균형을 맞췄다! 이제부터 다시 시작이다."], ["동점골을 내줬다.", "다시 동점이 됐다. 아쉽다."]],
    flip:  [["역전골! 경기를 뒤집었다!", "뒤집었다! 벤치가 모두 일어섰다!"], ["역전골을 내줬다…", "경기가 뒤집혔다. 다시 따라가야 한다."]],
    first: [["선제골! 경기장 분위기가 우리 쪽으로 넘어온다.", "먼저 골문을 열었다!"], ["먼저 실점했다.", "선제골을 내줬다. 아직 시간은 많다."]],
    ahead: [["앞서 나가는 골!", "다시 앞서 간다!"], ["다시 리드를 내줬다.", "상대가 다시 앞서 나간다."]],
    more:  [["달아나는 골! 격차를 벌린다.", "한 골 더! 상대가 고개를 숙인다."], ["격차가 벌어진다.", "두 골 차 이상. 따라가기가 버거워진다."]],
    chase: [["한 골 따라붙었다!", "추격골! 아직 끝나지 않았다!"], ["상대가 한 골 따라붙었다.", "한 골 차로 좁혀졌다. 긴장해야 한다."]],
  };
  const kind = d === 0 ? "tie" : d === 1 && behind ? "flip" : d === 1 ? (a + b === 1 ? "first" : "ahead") : d >= 2 ? "more" : "chase";
  const note = pick(N[kind][team === "us" ? 0 : 1]);
  if (a < b) m.trailed.us = true;
  if (b < a) m.trailed.them = true;
  return { t: `${note} ${m.fx.usName || TEAM_NAME} ${a} : ${b} ${m.fx.opponent.name}`, k: "stat", minute: min, ts };
}

// ── 경기장 ↔ 중계 ───────────────────
// 경기장에서 일어난 사건(sim.js의 ev)을 중계 문장과 기록으로 바꿈
const SP = (m, name, team) => (name ? m.sim.P.find(p => p.name === name && (!team || p.team === team)) : null) || null;
// 이름을 말하는 문장: 그 선수가 실제로 공 가까이 있는지 (원투처럼 둘을 같이 말할 때)
const nearBall = (m, name, d = 11) => { const p = SP(m, name); return !!p && Math.hypot(p.x - m.sim.ball.x, p.y - m.sim.ball.y) <= d; };
const ownX = (team, x) => (team === "us" ? x : 105 - x);
const PLAY_BY = Object.fromEntries(PLAYS.map(p => [p.id, p]));
// §99 현대축구 전개(인사이드 컷인·미끼 런·삼각 패스·템포 전환)가 처음 시작될 때 한 번 불는 해설 (한 경기 한 번)
const PLAN_LINE = {
  cutin:        ["측면에서 안으로 접어 들어오는 움직임. 요즘 축구의 기본이다.", "터치라인을 버리지 않고, 공을 잡은 쪽이 안쪽으로 접는다. 수비가 반으로 갈린다."],
  decoy:        ["공격수가 바깥으로 빠져 수비를 끌고, 2선이 그 빈자리로 들어간다.", "미끼가 먼저 움직인다. 수비가 따라가면 중앙이 열린다."],
  triangle:     ["측면과 하프스페이스, 박스 앞. 세 명이 만드는 작은 삼각형이다.", "짧은 삼각 패스로 수비를 안으로 빨아들인다."],
  recycleSwitch:["앞이 막히면 뒤로 한 번 물린다. 그리고 반대편으로 크게 돌린다.", "서두르지 않는다. 한 번 돌려 반대쪽 빈 측면을 연다."],
};
const FIN_KIND = { shot: "shot", head: "header", long: "long", fk: "fk", pk: "pk", chip: "chip" };
const ambFor = (m, ev) => AMBIENT.filter(a => a.ev === ev && !(m.fx.jn && a.home) && (!a.wx || a.wx.includes(m.weather || "clear")) && (m.tplUse?.[a.t] || 0) < 2
  && m.sim.t - (m.tplT?.[a.t] ?? -99) > 40);                     // 같은 경기에서 두 번까지, 그것도 한참 떨어져서
// 문장 고르기: 같은 묶음에서 이번 경기에 덜 쓴 문장부터 (같은 문장이 되풀이되지 않게)
function fresh(m, arr) {
  const u = (m.tplUse ||= {}), key = x => (typeof x === "string" ? x : x.t);
  const pool = arr.filter(y => (u[key(y)] || 0) < 2);              // 같은 문장은 한 경기에 두 번까지
  const use = pool.length ? pool : arr;                             // 묶음이 작아 다 썼으면 어쩔 수 없이
  let low = Infinity; for (const x of use) low = Math.min(low, u[key(x)] || 0);
  const x = pick(use.filter(y => (u[key(y)] || 0) === low));
  u[key(x)] = (u[key(x)] || 0) + 1;
  (m.tplT ||= {})[key(x)] = m.sim?.t ?? 0;
  return x;
}
// 바로 앞 줄이 이미 말한 재개 낱말(스로인·코너킥…)을 3초 안에 또 쓰지 않음 ("…걷어 냈다. 스로인." 다음 "…의 스로인.")
const RESTART_W = ["코너킥", "프리킥", "오프사이드", "스로인", "골킥"];
function echoPrev(m, t, ts) {
  const p = m.lastText;
  if (!p || ts - m.lastT >= 3 || /!/.test(t)) return false;
  return RESTART_W.some(w => p.includes(w) && t.includes(w));
}
// 분위기 문장 연결: 난수를 더 쓰지 않고(해설 선택이 경기 난수 흐름을 바꾸지 않게) 때때로 한 줄
const ambSometimes = (m, ev, n = 4) => (Math.round(m.sim.t * 10) + ev.length) % n === 0 ? ambFor(m, ev) : [];

// 선방 문장 갈래: 골키퍼가 잡았다 / 쳐 냈다
const CATCH_RE = /잡아 낸|잡아낸|잡는다|품|안았|안긴|정면/, PARRY_RE = /쳐 냈|쳐 낸|쳐냈/;
// 코너킥 문장 갈래: 문장이 말하는 원인 (골키퍼 선방 / 수비 몸에 맞음 / 걷어 냄 / 아무 때나)
const cornerTag = t => (/골키퍼|손끝/.test(t) ? "save" : /몸에 맞고|발에 맞고/.test(t) ? "block" : /걷어 낸|걷어 냈/.test(t) ? "clear" : "any");
// 원투 문장: 주고 다시 받음
const INCOMING_RE = /머리|공중볼|컷백|크로스|스루|찔러|롱볼|떨군|떨궈|넘어온|날아온|연결|패스|내준|건네|받아/;   // 받은 패스를 말하는 낱말 (§132)
const ONE_TWO = /원터치로 돌려준다|다시 받았다|돌려받았다|다시 돌아온 공/;
function narrate(state, m, e) {
  const pick = arr => fresh(m, arr);
  const S = m.sim, out = [];
  const minute = Math.min(LENGTH, e.minute);
  const add = (t, k, extra = {}) => {
    if (!/^me/.test(k) && echoPrev(m, t, e.t)) return;      // 앞 줄이 이미 말한 재개 낱말을 되풀이하는 줄은 버림
    out.push({ t, k, minute, ts: e.t, ...extra }); m.lastT = e.t; m.lastText = t;
  };
  const quiet = () => e.t - m.lastT < 1.4;                 // 중계가 너무 잦지 않게 (작은 사건만)
  const kt = team => (team === "us" ? "us" : "them");
  const my = m.my;
  switch (e.type) {
    case "step": {
      const pl = PLAY_BY[e.play], st = pl?.steps[e.i];
      if (!st) break;
      if (st.onPass || st.onCross) {                                              // 패스 방향을 말하는 문장: 실제 패스를 보고 나서 씀 ("pass"). onCross: 실제로 크로스를 올렸을 때만 (§130)
        m.stepPend = { e, st };
        if (e.me && e.team === "us") { my.involved = (my.involved || 0) + 1; my.delta += m.myPos === "MF" ? 0.008 : 0.02; }
        break;
      }
      // §99 현대 전술 패턴이 처음 나올 때: 계획의 의도를 한 줄로만 (한 경기 한 번, 내 장면·대본 중에는 넣지 않음)
      if (e.first && !e.me && !S.scur && !S.script.length && !S.bias && !quiet() && PLAN_LINE[e.play] && tac(m, "plan-" + e.play, 1, 600)) {
        const arr = PLAN_LINE[e.play];
        add(arr[Math.floor(S.t + e.play.length) % arr.length], kt(e.team));   // 난수를 더 쓰지 않음: 해설 흐름(난수)이 달라지지 않게
        break;
      }
      const near = e.x == null || Math.abs(e.x - st.at[0]) <= 13;                 // 문장이 말하는 자리와 실제 공 자리가 맞을 때만
      const tx = st.t.filter(t => (!/\{b[|}]/.test(t) || (e.b && e.b !== e.a)) && !(/\{b[|}]/.test(t) && !nearBall(m, e.b)) && !(/길게/.test(t) && e.d != null && e.d < 24) && !(/짧게|원터치/.test(t) && e.d != null && e.d > 26) && !(/머리|공중볼/.test(t) && e.air === false) && !(/찔러|수비 뒤로|뒷공간/.test(t) && e.deep === false)
        && !((e.first && e.i > 0 || e.carried && !st.same) && INCOMING_RE.test(t)));   // §132: 공격이 중간 단계부터 시작됐거나(공을 주웠거나 따냄), 패스 없이 그 자리까지 몰고 왔으면 '방금 받은 패스'를 말하는 문장은 쓰지 않음   // 짧은 패스에 '길게', 긴 패스에 '짧게', 땅볼에 '머리로'라고 하지 않음
      if (e.me && e.team === "us") {
        my.involved = (my.involved || 0) + 1; my.delta += m.myPos === "MF" ? 0.008 : 0.02;
        if (S.bias?.me) break;                                                   // 곧 내 장면이 이어지면 따로 적지 않음
        if (tx.length && near) add(fill(pick(tx), { a: e.a, b: e.b }), "me-auto");
        else if (!quiet()) add(fill(pick(ME_IN_PLAY.build), { me: m.me }), "me-auto");
        break;
      }
      if (!tx.length || !near || quiet() || !chance(e.first ? 0.55 : 0.85)) break;
      add(fill(pick(tx), { a: e.a, b: e.b }), kt(e.team));
      break;
    }
    case "recv":
      if (e.me) my.involved = (my.involved || 0) + 1;
      // 수비수인 내가 빌드업에서 이어 준 패스 (한 경기 최대 +0.3)
      if (m.myPos === "DF" && e.team === "us" && e.from === m.me && (my.buildCredit || 0) < 0.3) { my.buildCredit = (my.buildCredit || 0) + 0.015; my.delta += 0.015; }
      if (m.switchPend && m.switchPend.to === e.p && e.t - m.switchPend.t < 4) {
        const sp = m.switchPend; m.switchPend = null;
        if (!quiet() && chance(0.65) && tac(m, "switch", 3, 15)) { add(fill(pick(SIM_LINES.switch), { a: sp.from, b: e.p }), e.me ? "me-auto" : kt(e.team)); break; }
      }
      if (e.overlap && !quiet() && e.ax > 55) { add(fill(pick(SIM_LINES.overlap), { a: e.p }), e.me ? "me-auto" : kt(e.team)); break; }
      // 수비 뒤로 빠져나가 받음 (상대 진영에서만, 너무 잦지 않게)
      if (e.behind && ownX(e.team, e.x) > 60 && !quiet() && tac(m, "behind" + e.team, 6, 8)) {
        const ch = e.chaser && chance(0.35) ? SP(m, e.chaser) : null;
        if (ch && Math.hypot(ch.x - e.x, ch.y - e.y) < 6) add(fill(pick(SIM_LINES.chase), { d: e.chaser }), kt(e.team));
        else add(fill(pick(SIM_LINES.behind), { a: e.from, b: e.p }), e.me ? "me-auto" : kt(e.team));
      }
      break;
    case "gkOut":
      if (!quiet() && tac(m, "gkOut", 8, 6)) add(fill(pick(SIM_LINES.gkOut), { gk: e.gk }), kt(e.team));
      break;
    case "roundGK":
      if (e.me) { my.delta += 0.05; my.involved = (my.involved || 0) + 1; }
      add(fill(pick(SIM_LINES.roundGK), { a: e.by }), e.me ? "me-auto" : kt(e.team));
      break;
    case "boxRun":
      if (!quiet() && chance(0.6) && tac(m, "boxRun", 5, 10)) add(fill(pick(SIM_LINES.boxRun), { a: e.by, n: e.n }), e.me ? "me-auto" : kt(e.team));
      break;
    case "spKind": {   // 세트피스 갈래 (코너킥 니어·짧게·박스 바깥, 롱스로). 차는 선수 이름만 (받는 선수는 멀리 있을 때가 많음)
      const pool = SIM_LINES["sp_" + e.k];
      if (pool && tac(m, "sp" + e.k, 3, 20)) add(fill(pick(pool), { a: e.a }), e.me ? "me-auto" : kt(e.team));
      break;
    }
    case "lockOn": case "chaseOn": case "surgeOn": case "openOn": {
      const pool = SIM_LINES[e.type + (e.team === "us" ? "Us" : "Them")];
      if (pool && !quiet() && tac(m, e.type + e.team, 2, 60)) add(pick(pool), kt(e.team));   // 이름을 넣지 않음: 올라간 측면 수비는 공과 멀리 있을 때가 많음
      break;
    }
    case "lineHigh": case "sitDeep": case "gegen": case "counterGo": case "keepLong": case "boxLoad": case "longBall": {
      const pool = SIM_LINES[e.type + (e.team === "us" ? "Us" : "Them")];
      if (pool && !quiet() && tac(m, e.type + e.team, e.type === "gegen" || e.type === "longBall" ? 3 : e.type === "counterGo" ? 4 : 2, e.type === "gegen" || e.type === "longBall" ? 40 : e.type === "counterGo" ? 20 : 90))
        add(fill(pick(pool), { a: e.a || e.by, b: e.b || e.to }), e.by === m.me ? "me-auto" : kt(e.team));
      break;
    }
    case "build":
      if (!quiet() && chance(0.55) && tac(m, "build" + e.team, 2, 30)) add(fill(pick(e.team === "us" ? SIM_LINES.buildUs : SIM_LINES.buildThem), { a: e.by }), kt(e.team));
      break;
    case "intercept": case "tackle": {
      const atk = e.team === "us" ? "them" : "us";
      const ax = ownX(atk, S.ball.x);
      if (e.me) {
        my.delta += m.myPos === "DF" ? 0.24 * CAL.dfk : 0.2; my.stops = (my.stops || 0) + 1; my.involved = (my.involved || 0) + 1;
        if (!m.chainSit && m.onPitch && meOf(S) && (my.chained || 0) < 3 && chance(m.myPos === "MF" ? 0.35 : m.myPos === "DF" ? 0.12 : 0)) { m.chainSit = { id: chainFor(m), t: S.t }; my.chained = (my.chained || 0) + 1; }   // 빼앗자마자 내 판단
        add(fill(pick(e.out ? ME_IN_PLAY.stopOut : ME_IN_PLAY.stop.slice(0, 2)), { me: m.me }), "me-auto");
      } else if (e.victimMe) {
        my.delta -= e.out ? 0.02 : 0.04;
        add(fill(pick(e.out ? BREAK.tackleOut : e.loose ? BREAK.tackleLoose : BREAK.tackle), { d: e.by, a: m.me }), "them");
      } else if (e.silent) {                                                        // 내 장면 결과로 끊긴 패스: 결과 문장이 말함
      } else if (ax > 58 && !quiet()) {
        if (e.type === "intercept") {
          const amb = e.team === "us" ? ambSometimes(m, "interceptUs") : [];
          add(amb.length ? fill(pick(amb).t, {}) : fill(pick(e.out ? BREAK.cutOut : BREAK.intercept), { d: e.by, a: e.from, r: e.r }), kt(e.team), amb.length ? { amb: true } : {});
        } else {
          const amb = e.team === "us" && e.victim ? ambSometimes(m, "tackleUs") : [];
          add(amb.length ? fill(pick(amb).t, { o: e.victim, a: e.victim }) : fill(pick(e.out ? BREAK.tackleOut : e.loose ? BREAK.tackleLoose : BREAK.tackle), { d: e.by, a: e.victim }), kt(e.team), amb.length ? { amb: true } : {});
        }
      }
      break;
    }
    case "crossBlock": {                                                          // 측면 크로스가 바로 앞 수비 발에 맞음 (§90). 코너킥이면 코너킥 문장이 이어 말함
      if (e.me) { my.delta += 0.1 * (m.myPos === "DF" ? CAL.dfk : 1); my.stops = (my.stops || 0) + 1; my.involved = (my.involved || 0) + 1; add(fill(pick(ME_IN_PLAY.crossBlock), { me: m.me }), "me-auto"); }
      else if (e.fromMe) add(fill(pick(BREAK.crossBlockMe), { d: e.by }), "them");
      else if (!quiet() && chance(0.6)) add(fill(pick(BREAK.crossBlock), { d: e.by, a: e.from }), kt(e.team));
      break;
    }
    case "header": {
      if (e.me) { my.delta += 0.15 * (m.myPos === "DF" ? CAL.dfk : 1); my.stops = (my.stops || 0) + 1; add(fill(pick(SIM_LINES.headClear), { d: m.me }), "me-auto"); break; }
      const atk = e.team === "us" ? "them" : "us";
      if (ownX(atk, S.ball.x) > 84 && !quiet() && chance(0.6)) add(fill(pick(SIM_LINES.headClear), { d: e.by }), kt(e.team));
      break;
    }
    case "claim": {
      const amb = e.team === "us" && chance(0.4) ? ambFor(m, "claimUs") : [];
      add(amb.length ? fill(pick(amb).t, { gk: e.by }) : fill(pick(BREAK.claim), { gk: e.by }), kt(e.team), amb.length ? { amb: true } : {});
      break;
    }
    case "beat": {
      if (e.me) { my.delta += 0.03; my.involved = (my.involved || 0) + 1; }
      if ((e.me || ownX(e.team, S.ball.x) > 62) && !quiet() && e.t - (m.beatT ?? -9) > 5 && chance(e.me ? 0.8 : 0.45)) { m.beatT = e.t; add(fill(pick(SIM_LINES.beat), { a: e.by, d: e.victim }), e.me ? "me-auto" : kt(e.team)); }
      break;
    }
    case "foul": {
      const victim = e.team === "us" ? "them" : "us";
      if (e.me) my.delta -= e.card ? 0.15 : 0.05;
      if (e.card) {
        m.stats[e.team].cards++;
        if (e.team === "us" && !e.me) (m.cardsUs ||= []).push(e.by);
        const amb = AMBIENT.filter(a => a.card === e.team);
        add(fill(pick(amb).t, { o: e.by, a: e.by }), "card");
      }
      if (e.pen) { add(victim === "us" ? fill(PLAY_BY.penalty.steps[0].t[0], { a: e.victim }) : fill(pick(SIM_LINES.pkThem), { d: e.by }), kt(victim)); break; }
      const vx = ownX(victim, S.ball.x);
      if (vx > 70 && Math.abs(S.ball.y - 34) < 20) add(pick(victim === "us" ? SIM_LINES.fkUs : SIM_LINES.fkThem), kt(victim));
      else if (!e.card && !quiet() && chance(0.5)) {
        const amb = victim === "us" && chance(0.25) ? ambFor(m, "foulOnUs") : [];
        add(amb.length ? fill(pick(amb).t, { a: e.victim, o: e.by }) : fill(pick(SIM_LINES.foul), { d: e.by, v: e.victim }), "info", amb.length ? { amb: true } : {});
      }
      break;
    }
    case "offside": {
      if (e.me) my.delta -= 0.05;
      add(chance(0.25) ? ambFor(m, "offside")[0]?.t || "오프사이드." : fill(pick(BREAK.offside), { r: e.r }), "info");
      break;
    }
    case "out": {
      if (e.kind === "corner") {
        m.stats[e.team].corners++;
        const all = e.team === "us" ? SIM_LINES.cornerUs : SIM_LINES.cornerThem, pool = all.filter(t => ["any", e.cause].includes(cornerTag(t)));
        add(pick(pool.length ? pool : all), kt(e.team)); break;
      }
      if (e.shot || quiet()) break;
      if (e.kind === "throw" && (S.scur || S.script.length)) break;               // 내 장면 결과로 나간 공은 결과 문장이 이미 말함
      if (e.kind === "throw") {
        const amb = e.byTeam === "us" && S.lastClear ? ambFor(m, "clearOut") : e.byTeam === "them" && e.team === "us" ? ambFor(m, "themOut") : [];
        if (amb.length && chance(0.35)) add(fill(pick(amb).t, { a: e.by, o: e.by }), kt(e.byTeam), { amb: true });
        else if (chance(0.06)) { const far = ambFor(m, "outFar"); if (far.length) add(pick(far).t, "info"); }
      } else if (e.kind === "goalkick" && e.by && !S.lastClear && chance(0.5)) add(fill(pick(BREAK.out), { a: e.by }), kt(e.byTeam));   // 걷어 낸 공은 '패스가 길었다'가 아님
      break;
    }
    case "setup": {
      if (e.kind === "corner") add(fill(pick(e.team === "us" ? SIM_LINES.cornerTake : SIM_LINES.cornerTakeThem), { a: e.taker }), kt(e.team));
      else if (e.kind === "fk" && e.x > 70 && e.team === "us") add(fill(pick(SIM_LINES.fkTake), { a: e.taker }), "us");
      else if (e.kind === "throw" && e.team === "us" && !quiet() && chance(0.2)) { const a = ambFor(m, "throwUs"); if (a.length) add(fill(pick(a).t, { a: e.taker }), "us", { amb: true }); }
      else if (e.kind === "goalkick" && e.team === "them" && !quiet() && chance(0.15)) { const a = ambFor(m, "gkLongThem"); if (a.length) add(pick(a).t, "them", { amb: true }); }
      break;
    }
    case "clear":
      S.lastClear = true;
      if (e.me && e.x != null && e.x < 40 && m.myPos !== "FW") { my.delta += 0.16 * (m.myPos === "DF" ? CAL.dfk : 1); my.stops = (my.stops || 0) + 1; }   // 우리 진영에서 내가 걷어 낸 공 (수비 기여)
      break;
    case "pass": {
      S.lastClear = false;
      if (e.silent) break;
      const lp = m.lastPass;
      m.lastPass = { from: e.from, to: e.to, t: e.t, team: e.team };
      // "측면으로 벌린다"·"반대편으로 바꾼다": 공이 정말 옆(반대편)으로 갔을 때만. 앞으로 길게 찼으면 이 문장은 쓰지 않음
      const sp = m.stepPend; m.stepPend = null;
      if (sp && sp.e.a === e.from && sp.e.team === e.team && e.t - sp.e.t < 5) {
        const dx = e.tx - e.fx, dy = Math.abs(e.ty - e.fy);
        const wide = sp.e.play === "switch" || sp.e.play === "recycleSwitch" ? dy >= 22 && dy >= dx * 0.6 : dy >= 10 && dy >= dx * 0.8;
        const tx = sp.st.t.filter(t => (!/\{b[|}]/.test(t) || e.to !== e.from) && !(/\{b[|}]/.test(t) && e.fx != null && Math.hypot(e.tx - e.fx, e.ty - e.fy) > 12));   // 받는 선수 이름은 짧은 패스일 때만 (긴 공은 찬 순간 그 선수가 공과 멂)
        const mine = sp.e.me && e.team === "us";
        if ((sp.st.onCross ? e.kind === "cross" : wide) && tx.length && (mine ? !S.bias?.me : !quiet() && chance(sp.e.first ? 0.55 : 0.85))) {
          add(fill(pick(tx), { a: e.from, b: e.to }), mine ? "me-auto" : kt(e.team));
          break;
        }
      }
      // 원투: A→B 다음 바로 B→A
      if (lp && lp.team === e.team && lp.from === e.to && lp.to === e.from && e.t - lp.t < 3 && !quiet() && nearBall(m, e.from) && nearBall(m, e.to) && chance(0.75) && tac(m, "oneTwo", 3, 15)) { add(fill(pick(SIM_LINES.oneTwo), { a: e.to, b: e.from }), e.me || e.toMe ? "me-auto" : kt(e.team)); break; }
      // 방향 전환: 반대편으로 길게. 문장은 공이 그 선수에게 닿았을 때
      if ((e.kind === "air" || e.kind === "long") && e.fy != null && Math.abs(e.ty - e.fy) > 28) m.switchPend = { from: e.from, to: e.to, t: e.t, team: e.team };
      break;
    }
    case "shot": {
      if (e.forced) break;
      m.stats[e.team].shots++;
      const fk = FIN_KIND[e.kind] || "shot";
      if (e.me) add(fill(pick(ME_IN_PLAY[{ header: "head", fk: "fk", pk: "pk" }[fk]] || ME_IN_PLAY.shot), { me: m.me }), "me-auto");
      else add(fill(pick(FINISH[fk]), { a: e.by }), kt(e.team));
      break;
    }
    case "shotEnd": {
      if (e.forced) break;
      const team = e.team, R = RESULT[team];
      const vars = { a: e.by, gk: e.gk || (team === "us" ? m.gk.them : m.gk.us), d: e.blocker || (team === "us" ? oppName(m, ["DF"]) : mateName(m, ["DF"])) };
      if (e.result === "goal" || e.result === "save") m.stats[team].on++;
      if (e.blockerMe) { my.delta += 0.15 * (m.myPos === "DF" ? CAL.dfk : 1); my.stops = (my.stops || 0) + 1; }
      if (e.result === "goal") {
        team === "us" ? m.score[0]++ : m.score[1]++;
        const ast = e.kind === "long" || e.kind === "fk" || e.kind === "pk" ? null : e.assist;
        m.goalsLog.push({ team, name: e.by, minute, assist: ast, me: team === "us" && e.me, myAssist: team === "us" && !!ast && e.assistMe });
        if (team === "us" && e.me) { my.goals++; my.delta += 0.85; }
        if (team === "us" && ast && e.assistMe) { my.assists++; my.delta += 0.45; }
        add(fill(pick(R.goal), vars), e.me && team === "us" ? "goal-me" : team === "us" ? "goal-us" : "goal-them", { score: [...m.score] });
        out.push(goalNote(m, team, minute, e.t));
      } else {
        // 중거리 슈팅이 골문과 먼 자리(또는 옆으로 넓은 자리)에서 막혔으면: 몸을 던진 수비가 아니라 몸에 맞고 굴절된 것 (경기장 자리와 문장 일치)
        const gx = team === "us" ? 105 : 0;
        const farBlock = e.result === "block" && (Math.abs(S.ball.x - gx) > 28 || Math.abs(S.ball.y - 34) > 12);
        let pool = farBlock ? (R.block_far || R.block) : (R[e.result] || R.save);
        const sty = e.result === "save" && e.style ? GK_STYLE_LINE[e.style] : null;          // §132 골키퍼 성향이 드러나는 선방
        const styT = sty && ((e.style === "sweeper" && e.one) || (e.style === "reflex" && e.miss === "feet") || (e.style === "aerial" && e.kind === "head") || (e.style === "steady" && e.kind === "long" && e.miss === "catch")) ? sty[e.miss === "catch" ? "catch" : "parry"] : null;
        if (e.miss && R[`${e.result}_${e.miss}`]) pool = R[`${e.result}_${e.miss}`];          // §132 어떻게 안 들어갔는지 (경기장 궤적과 같은 값)
        else if (e.result === "save" && e.save) { const f = pool.filter(t => e.save === "catch" ? !PARRY_RE.test(t) : !CATCH_RE.test(t)); if (f.length) pool = f; }
        const amb = team === "them" && e.result === "save" ? ambSometimes(m, "saveUs") : [];
        add(amb.length ? fill(pick(amb).t, vars) : fill(pick(styT && chance(0.6) ? styT : pool), vars), kt(team), amb.length ? { amb: true } : {});
        if (e.result === "save" && e.style) {                                                // 선방이 세 번 쌓이면 '오늘 그 골키퍼의 날'
          const sv = (m.gkSaves ||= { us: 0, them: 0 }); sv[team]++;
          if (sv[team] === 3 && !quiet()) add(fill(pick(GK_DAY[team]), vars), kt(team));
        }
      }
      break;
    }
    case "lines": for (const l of e.lines) out.push({ ...l, minute, ts: e.t }); m.lastT = e.t; if (e.lines.length) m.lastText = e.lines[e.lines.length - 1].t; break;
    default: break;
  }
  return out;
}

// 전술 문장 횟수 제한: 같은 종류는 한 경기 max번까지, gap초(시뮬레이션) 넘게 떨어져서
function tac(m, key, max, gap) {
  const r = ((m.tacUse ||= {})[key] ||= { n: 0, t: -99 });
  if (r.n >= max || m.sim.t - r.t < gap) return false;
  r.n++; r.t = m.sim.t; return true;
}
// 해설이 한참 없을 때: 지금 공 가진 선수와 자리를 짧게 (경기 시간 2분 40초쯤 조용하면)
function holdLine(m) {
  const S = m.sim, H = S.holder, x = ownX(H.team, H.x);
  const zone = x < 35 ? "def" : x < 70 ? "mid" : "att";
  const pool = SIM_LINES.hold[`${H.team}_${zone}`];
  const u = m.tplUse || {}, left = pool.filter(t => (u[t] || 0) < 2);
  if (!left.length) return [];                     // 이 자리 문장을 다 두 번씩 썼으면 같은 문장을 세 번 쓰지 않고 넘어감
  m.lastT = S.t;
  const t = fill(fresh(m, left), { a: H.name });
  m.lastText = t;
  return [{ t, k: H.me ? "me-auto" : H.team, minute: Math.min(LENGTH, minuteOf(S)), ts: S.t }];
}

// 시간에 맞춰 일어나는 일: 분위기 문장, 교체 투입, 부상
function timedEvent(state, m, ev, ts) {
  const S = m.sim, min = Math.min(LENGTH, ev.minute), out = [];
  const L = (t, k = "info", extra = {}) => out.push({ t, k, minute: min, ts, ...extra });
  if (ev.type === "ambient") {
    const dead = S.phase === "dead", recycle = S.poss === "them" && S.ball.x > 60;
    const fit = AMBIENT.filter(x => !(m.fx.jn && x.home) && (!x.ev || (x.ev === "dead" && dead) || (x.ev === "themRecycle" && recycle)) && !x.card
      && (!x.wx || x.wx.includes(m.weather || "clear")) && (!x.sky || x.sky === m.sky) && (!x.early || min < 15) && (!x.late || min >= 58) && (!x.min || min >= x.min) && !m.used[`amb${AMBIENT.indexOf(x)}`]
      && (!x.after || AMBIENT.some((y, i) => y.t.startsWith(x.after) && m.used[`amb${i}`])));
    if (!fit.length) return out;
    const a = pick(fit);
    m.used[`amb${AMBIENT.indexOf(a)}`] = true;                  // 같은 경기에서 같은 문장은 한 번만
    const av = { a: mateName(m, ["DF", "MF"]), o: oppName(m), coach: staffOf(m, "coach"), gk: m.gk.us };
    L(fill(a.t, av), "info", { amb: true });
  }
  if (ev.type === "injury" && m.onPitch && !m.injured) {
    const type = weighted([["ankle", 0.55], ["hamstring", 0.3], ["knee", 0.15]]);
    const t = INJURY_LINES[type];
    m.injured = { type, minute: min, cause: t.cause };
    m.onPitch = false;
    L(fill(pick(t.lines), { me: m.me }), "me-bad");
    L(fill("의무 트레이너가 뛰어 들어간다. {coach|이/가} 벤치에서 교체 사인을 보낸다.", { coach: staffOf(m, "coach") }), "coach");
    const rep = m.bench?.[0];
    if (rep) m.lineup.push({ name: rep.name, number: rep.number, pos: m.myPos });
    swapMe(m, rep || { name: "교체 선수", number: "" }, false);
    L(pick(t.after) + (rep ? fill(` ${rep.number}번 {r|이/가} 대신 교체 투입된다.`, { r: rep.name }) : ""), "info", { injuredOff: rep || { name: "교체 선수", number: "" } });
  }
  if (ev.type === "subIn") {
    // 경기장 위에서 내 자리에 서 있던 동료가 나간다 (화면의 점도 같은 사람)
    const same = m.lineup.filter(x => x.pos === m.myPos);
    const slotTok = m.detail ? m.sim.P.find(p => p.subSlot) : null;                 // 세부 포지션이 정해졌으면 그 자리 선수와 바뀜 (왼쪽 윙어면 왼쪽 측면)
    const outP = (slotTok && same.find(x => x.name === slotTok.name)) || same.at(-1);   // 아니면 같은 자리에서 가장 약한 선수가 나감 (명단은 능력치 순)
    if (outP) m.lineup = m.lineup.filter(x => x !== outP);
    const tok = (slotTok && outP && slotTok.name === outP.name ? slotTok : null) || (outP && m.sim.P.find(p => p.team === "us" && p.name === outP.name)) || m.sim.P.find(p => p.subSlot);
    if (tok) swapIn(state, m, tok);
    L(fill(`교체: {o|이/가} 나오고 {me|이/가} 들어간다. `, { o: outP?.name || "동료", me: m.me }) + pick(LINES.subIn), "me",
      { subIn: true, outNo: outP?.number ?? "", outName: outP?.name || "" });
    // 들어가는 순간 받는 지시. 이 지시를 따르면 성공률 +4%p
    const st = pick(PREMATCH.filter(t => t.when === "sub" && (!t.tag || tagFit(m.myPos, t.tag) >= 0.18)));
    if (st) {
      m.talk = { who: st.who, text: st.t, tag: st.tag };
      L(`${staffOf(m, st.who)}: "${st.t}"${st.tag ? ` (지시: ${TAG_LABEL[st.tag]})` : ""}`, "coach", { fast: true });
    }
  }
  return out;
}
// 경기장 위 내 점을 다른 선수에게 넘김 (부상·하프타임 교체) / 내 점으로 바꿈 (교체 투입)
function swapMe(m, who, _me) {
  const p = meOf(m.sim); if (!p) return;
  p.me = false; p.name = who.name; p.number = who.number; p.qMul = null; p.longShot = false;
  p.st = { pass: m.ours, shoot: m.ours, drib: m.ours, def: m.ours, jump: m.ours };
  p.pace = 1; p.sta = 1; p.bod = 0;                          // 들어온 동료는 보통 몸 (§A)
}
function swapIn(state, m, tok) {
  const pl = state.player;
  tok.me = true; tok.name = pl.name; tok.number = pl.number; tok.st = myStats(pl); tok.qMul = myShotMul(state, m);
  if (CAL.phys !== 0) {                                        // 내 몸 (§A): 후반에 들어와 다리가 가벼움
    const b = { st: {} }; myBody(state, m, b);
    tok.pace = clamp(b.pace, 0.92, 1.08); tok.bod = clamp(b.bod, -20, 20); tok.sta = clamp(b.sta * 0.5, 0.4, 1.6);
  }
  tok.longShot = pl.stats.tech.shoot >= 62 && tok.pos !== "DF";
}

// ── 내 순간: 공이나 상황이 실제로 나에게 왔을 때 ──────
// 장면(SITUATIONS)의 출발 방식(data/scenes.js의 from, holder)을 경기장 상황 종류로 묶음
function sitCat(sit) {
  const sc = SCENES[sit.id] || {}, f = sc.from;
  if (sc.holder === "mate" || sc.holder === "df") return "mate";
  if (f === "corner") return "set:corner";
  if (f === "kicker") return (sc.at?.[0]?.[0] ?? 0) > 100 ? "set:cornerKick" : "set:fkKick";
  if (f === "fk") return "set:fkShot";
  if (f === "pk") return "set:pk";
  if (f === "throw") return "set:throw";
  if (f === "oppCorner") return "defset:corner";
  if (f === "oppThrow") return "defset:throw";
  if (["oppLong", "oppCross"].includes(f)) return "defair";
  if (sit.poss === "them") return "def";
  if (["cross", "lowcross", "long"].includes(f)) return "air";
  if (["loose", "save"].includes(f)) return "loose";
  if (f === "turn") return "turn";
  return "recv";
}
// 경기장 상황 → 어울리는 장면 종류 (1이면 딱 맞음)
const COMPAT = {
  recv: { recv: 1, loose: 0.5, turn: 0.3, air: 0.2, mate: 0.4 },
  air: { air: 1, loose: 0.6, recv: 0.35 },
  turn: { turn: 1, loose: 0.6, recv: 0.5 },
  def: { def: 1, defair: 0.6 },
  defair: { defair: 1, def: 0.6 },
  mate: { mate: 1, recv: 0.8, turn: 0.3 },
  loose: { loose: 1 },                                     // 동료 슈팅이 막히고 공이 흘러나왔을 때 (아래 momentCtx의 rebound)
};
const ZONE_BOX = { att: [[78, 94], [16, 52]], mid: [[44, 66], [8, 60]], def: [[10, 32], [8, 60]] };
const dist2 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

function momentCtx(state, m, evs) {
  const S = m.sim, M = meOf(S);
  if (!M || S.stage) return null;
  const relax = m.minute - m.momentQ[0] >= 3 || m.minute >= 63 || m.momentQ.length >= 2 && m.minute >= m.momentQ[1];
  for (const e of evs) {
    if (e.type === "setup" && S.restart) {
      const R = S.restart, sp = R.spot || [S.ball.x, S.ball.y];
      if (e.team === "us") {
        if (e.kind === "corner" && (R.taker === M || M.x >= 70)) return { cat: R.taker === M ? "set:cornerKick" : "set:corner", poss: "us", set: R };   // 코너킥 헤더는 내가 박스 쪽에 올라와 있을 때만 (수비형 미드필더는 뒤에 남음)
        if (e.kind === "fk" && e.x >= 74 && Math.abs(e.y - 34) < 16 && M.pos !== "DF") return { cat: "set:fkShot", poss: "us", set: R };
        if (e.kind === "fk" && R.taker === M) return { cat: "set:fkKick", poss: "us", set: R };
        if (e.kind === "pk" && M.pos !== "DF") return { cat: "set:pk", poss: "us", set: R };
        if (e.kind === "throw" && M.pos !== "FW" && Math.hypot(M.x - sp[0], M.y - sp[1]) < 20) return { cat: "set:throw", poss: "us", set: R };
      } else {
        if (e.kind === "corner" && M.pos !== "FW") return { cat: "defset:corner", poss: "them", set: R };
        if (e.kind === "throw" && M.pos === "DF" && sp[0] < 32) return { cat: "defset:throw", poss: "them", set: R };
      }
    }
    // 슈팅이 막혀 공이 흘러나옴 (잡거나 코너로 나간 공은 아님): 공격수는 박스 안, 수비수는 우리 박스 안에 있을 때 → 흘러나온 공 장면
    // 공이 아직 박스 안에 있을 때만 (골키퍼가 측면 끝으로 쳐 낸 공에 "박스 안 혼전" 장면이 붙던 것)
    const inBox = (x0, x1) => S.ball.x > x0 && S.ball.x < x1 && Math.abs(S.ball.y - 34) < 19;
    if (e.type === "shotEnd" && ["save", "post", "block"].includes(e.result) && e.save !== "catch" && e.save !== "corner" && (e.team === "us" ? inBox(88.5, 105) : inBox(0, 16.5))) {
      // 흘러나온 공이 내 가까이 있을 때만 (장면 연출이 공을 내 발 앞으로 옮기므로, 멀면 공이 순간이동함)
      const dB = Math.hypot(S.ball.x - M.x, S.ball.y - M.y);
      if (e.team === "us" && !e.me && M.pos === "FW" && M.x > 82 && Math.abs(M.y - 34) < 17 && dB < 12) return { cat: "loose", poss: "us", rebound: true };
      if (e.team === "them" && M.pos === "DF" && M.x < 20 && Math.abs(M.y - 34) < 17 && dB < 6) return { cat: "def", poss: "them", rebound: true };
    }
    if (e.type === "recv" && e.me) return { cat: e.air ? "air" : "recv", poss: "us", fresh: true, from: e.from, fx: e.fx, fy: e.fy };   // fx·fy: 공을 준 동료가 찬 자리 (크로스 장면)
    if ((e.type === "win" || e.type === "tackle" || e.type === "intercept") && e.me) return { cat: "turn", poss: "us" };
    if (e.type === "recv" && e.team === "them" && e.air && S.holder && dist2(S.holder, M) < 9 && M.pos !== "FW") return { cat: "defair", poss: "them", holder: S.holder };
  }
  if (S.phase !== "play" || S.ball.fl || S.script.length || S.scur) return null;
  const H = S.holder;
  if (!H) {                                                              // 흘러 있는 공(걷어 낸 공·튀어나온 공)이 내 앞에 있으면 잡는 장면
    const b = S.ball, dB = dist2(b, M);
    if (dB < 7 && !ri(S, "us", p => p !== M && dist2(p, b) < 3).length && !ri(S, "them", p => dist2(p, b) < 2).length) return { cat: "loose", poss: "us", looseBall: true };
    return null;
  }
  if (H === M) return { cat: "recv", poss: "us" };
  const wait = m.want ? m.minute - m.want.t0 : 0;
  const reach = relax ? 16 : 8.5 + Math.min(1, wait / 3) * (m.want?.sit.poss === "them" ? 14 : 0);      // 상대 공을 기다린 지 오래되면 조금 멀어도
  if (H.team === "them" && H.ri && dist2(H, M) < reach && (M.pos !== "FW" ? H.x < 60 || dist2(H, M) < 8.5 : H.x > 66 || relax)) return { cat: "def", poss: "them", holder: H };
  // 미드필더: 측면 깊은 곳의 동료가 공을 가졌고 내가 상대 진영에 있으면 박스로 늦게 뛰어드는 장면
  { const wb = SCENES[m.want?.sit.id]?.bylineMate;                 // 미드필더: 동료가 측면을 파고드는 사이 박스 바깥으로 늦게 뛰어드는 장면
    if (M.pos === "MF" && typeof wb === "number" && H.team === "us" && !H.me && H.pos !== "GK" && H.x > wb && Math.abs(H.y - 34) > 15 && M.x > 48 && M.x < H.x + 6 && dist2(H, M) < 50) return { cat: "mate", poss: "us", holder: H, byline: true }; }
  if (M.pos === "MF" && H.team === "us" && H.pos !== "GK" && H.x > 84 && Math.abs(H.y - 34) > 15 && M.x > 55 && dist2(H, M) < (m.detail?.group === "winger" ? 56 : 40)) return { cat: "mate", poss: "us", holder: H, arrive: true };   // 윙어는 반대편 측면에서도 (먼 쪽 포스트)
  // 수비수: 상대가 중원에서 공을 잡았고 상대 공격수가 우리 수비 라인에 붙어 있으면 뒷공간 경주 장면
  if (M.pos === "DF" && (SCENES[m.want?.sit.id]?.race || (relax && chance(0.04))) && H.team === "them" && H.ri && H.x > 38 && H.x < 70 && M.x < H.x && dist2(H, M) < 32 && S.P.some(p => p.team === "them" && p.pos === "FW" && p.x < H.x - 8 && Math.abs(p.x - M.x) < 10)) return { cat: "def", poss: "them", holder: H, race: true };
  // 타깃형 공격수: 뒤에서 수비수·골키퍼가 공을 잡았고 내가 상대 진영에 있으면 나를 보고 길게 차 줌 (등지고 받는 장면)
  if (M.pos === "FW" && H.team === "us" && ["DF", "GK"].includes(H.pos) && M.x > 56 && M.x - H.x > 24 && dist2(H, M) < 62 && (SCENES[m.want?.sit.id]?.longIn || (m.detailKey === "target" && relax && chance(0.12)))) return { cat: "mate", poss: "us", holder: H, longIn: true };   // 타깃형은 가끔 저절로, 다른 공격수는 머리로 흘려 주는 장면을 기다릴 때
  // 공격수: 측면 깊은 곳 동료의 땅볼 크로스(흘려 보내기 장면) / 박스 앞 동료의 중거리 슈팅(골키퍼 앞 장면)을 기다릴 때
  { const ws = SCENES[m.want?.sit.id];
    if ((ws?.callIn === "oppCross" || ws?.callIn === "oppLong") && H.team === "them" && H.ri && (H.pos !== "GK" || ws.callIn === "oppLong")) { const c = ws.callIn === "oppLong" ? oppLongAt(S, H, M) : oppCrossAt(S, H, M); if (c) return { cat: "defair", poss: "them", holder: c.r, crosser: H, callIn: ws.callIn, forId: m.want.sit.id, tp: c.tp }; }   // 상대 측면 크로스: 연출에서 실제로 올림
    if (ws?.callIn && !ws.callIn.startsWith("opp") && H.team === "us" && !H.me && H.pos !== "GK") { const tp = callInAt(ws.callIn, S, H, M); if (tp) return { cat: ws.callIn === "wing" ? "recv" : "air", poss: "us", holder: H, callIn: ws.callIn, forId: m.want.sit.id, tp, ground: ws.callIn === "wing" }; }
    if (M.pos === "MF" && ws?.restMate && H.team === "us" && !H.me && H.pos !== "DF" && H.pos !== "GK" && H.x > 76 && H.x < 92 && Math.abs(H.y - 34) < 14 && M.x > 46 && M.x < H.x - 8 && dist2(H, M) < 42) return { cat: "mate", poss: "us", holder: H };   // 박스 앞에서 동료가 공을 잡았고 나는 그 뒤 (뒤를 받치는 장면)
    if (ws?.callIn === "cross" && H.team === "us" && !H.me && H.pos !== "GK") { const tp = crossInAt(ws, H, M); if (tp) return { cat: ws.crossTo[2] ? "air" : "recv", poss: "us", holder: H, callIn: "cross", forId: m.want.sit.id, tp, ground: !ws.crossTo[2] }; }   // 측면 깊은 곳 동료가 박스 안의 나에게 실제로 크로스   // 동료가 나를 보고 길게 차 주는 장면 (뒷공간·반대편 전환): 연출에서 실제로 차 줌
    if (M.pos === "FW" && ws && H.team === "us" && H.pos !== "GK" && !H.me) {
      if (ws.dummy && H.x > 76 && Math.abs(H.y - 34) > 12 && M.x > 72 && dist2(H, M) < 38) return { cat: "mate", poss: "us", holder: H, dummy: true };
      if (ws.screen && H.x > 76 && H.x < 88 && Math.abs(H.y - 34) < 15 && M.x > 80 && Math.abs(M.y - 34) < 14 && dist2(H, M) < 36) return { cat: "mate", poss: "us", holder: H, screen: true };
      if (ws.wingMate && H.x > 68 && H.x < 92 && Math.abs(H.y - 34) > 17.5 && M.x > 74 && Math.abs(M.y - 34) < 14 && dist2(H, M) < 42) return { cat: "mate", poss: "us", holder: H };   // 측면에서 몰고 들어오는 동료 (미끼 움직임 장면)
      if (ws.bylineMate && (ws.bylineMate === true ? H.x > 88 && Math.abs(H.y - 34) > 13 && M.x > 74 && dist2(H, M) < 32 : H.x > ws.bylineMate && Math.abs(H.y - 34) > 15 && M.x > 62 && dist2(H, M) < 42)) return { cat: "mate", poss: "us", holder: H, byline: ws.bylineMate !== true };   // 측면 골라인 앞 동료 (컷백·니어포스트 장면)
      if (s_boxTurn(ws) && H.x > 60 && H.x < 90 && M.x > 89.5 && Math.abs(M.y - 34) < 11 && dist2(H, M) < 32) return { cat: "mate", poss: "us", holder: H };   // 박스 안의 나에게 동료가 줌
    }
    if (M.pos === "MF" && ws?.underlap && H.team === "us" && H.pos !== "GK" && !H.me && H.x > 50 && H.x < 90 && Math.abs(H.y - 34) > 16.5 && dist2(H, M) < 32) return { cat: "mate", poss: "us", holder: H };   // 측면 동료 옆으로 뛰어드는 장면
    if (ws && (ws.byline || ws.runner || ws.cbOut || ws.even) && H.team === "them" && H.ri && dist2(H, M) < 30) return { cat: "def", poss: "them", holder: H };   // 수비 장면은 조건(newSceneOk)이 맞으면 조금 멀어도 (연출이 자리를 만듦)
  }
  // 동료가 내 가까이에서 공을 가졌을 때 (골키퍼가 잡았을 때는 조금 멀어도). 그 동료가 나에게 주며 장면이 이어짐
  if (H.team === "us" && dist2(H, M) < (H.pos === "GK" ? 26 : relax ? 22 : 15)) return { cat: "mate", poss: "us", holder: H };
  return null;
}

// 동료가 나에게 길게 차 줄 수 있는 모양인지. 되면 공이 떨어질 자리 [x, y]
// behind: 공격수가 상대 마지막 수비와 나란히(오프사이드 아님) 서 있고 뒤가 비어 있음 → 수비 뒤로 넘겨 줌 (골키퍼가 뛰쳐나오는 장면)
// switch: 공 반대편 측면으로 내가 벌려 뛰고, 동료가 그쪽으로 긴 대각선 패스
function callInAt(kind, S, H, M) {
  const d = dist2(H, M);
  if (kind === "behind") {
    if (H.x < 20 || H.x > 75 || M.x - H.x < 3 || M.x < 54 || Math.abs(M.y - 34) > 17 || d > 55) return null;
    const dfs = ri(S, "them", p => p.pos === "DF"); if (dfs.length < 2) return null;
    const last = Math.max(...dfs.map(p => p.x));
    if (last > 87 || M.x < last - 10 || M.x > last + 1) return null;                // 뒤에 공간이 있고, 나는 마지막 수비 근처(오프사이드 아님)
    return [clamp(last + 7, 84, 92), M.y + (34 - M.y) * 0.4];
  }
  if (kind === "switch") {
    const sg = Math.abs(H.y - 34) < 4 ? (M.y < 34 ? -1 : 1) : H.y < 34 ? 1 : -1;   // 공 반대편 측면 (공이 가운데면 내 쪽)
    const tp = [clamp(M.x + 5, 55, 86), 34 + sg * clamp(Math.max(0, (M.y - 34) * sg) + 10, 16, 26)];   // 받으러 반대편 측면으로 벌려 뛰며 받음
    if (H.x < 12 || H.x > M.x + 20 || M.x < 40 || M.x > 84 || d < 15 || d > 58) return null;
    if (Math.abs(tp[1] - M.y) > 22 || Math.hypot(tp[0] - H.x, tp[1] - H.y) < 28) return null;   // 22m 넘게 옆으로 뛰어야 하거나, 28m가 안 되는 짧은 공이면 아님
    if (ri(S, "them", p => Math.hypot(p.x - M.x, p.y - M.y) < 4).length) return null;   // 바로 옆에 상대가 붙어 있으면 아님
    return tp;
  }
  if (kind === "wing") {                                           // 측면에 벌려 선 나에게 가까운 동료가 땅볼로 (측면 1 대 1 장면)
    const sg = M.y < 34 ? -1 : 1, w = Math.abs(M.y - 34);                   // 가운데 공격수·미드필더도 측면으로 벌려 뛰며 받음 (가운데에서 7m↑, 옆으로 19m 안)
    if (w < 7 || M.x < 62 || M.x > 84 || d < 10 || d > 32 || H.x > M.x + 6) return null;
    if (ri(S, "them", p => Math.hypot(p.x - M.x, p.y - M.y) < 3).length) return null;
    const ty = clamp(w + 4, 24, 28); if (ty - w > 19) return null;
    return [clamp(M.x + 4, 72, 84), 34 + sg * ty];
  }
  return null;
}
// 상대가 자기 진영에서 공을 가졌고, 내 근처에 상대 공격수가 있음 → 우리 둘 사이로 길게 찬 공 (공중볼 다툼)
function oppLongAt(S, H, M) {
  if (M.pos !== "DF" || H.x < 50 || H.x > 92 || M.x < 14 || M.x > 44) return null;
  const r = ri(S, "them", p => p !== H && p.pos === "FW" && Math.hypot(p.x - M.x, p.y - M.y) < 13 && p.x < M.x + 9).sort((a, b) => Math.hypot(a.x - M.x, a.y - M.y) - Math.hypot(b.x - M.x, b.y - M.y))[0];
  if (!r) return null;
  const tp = [(r.x + M.x) / 2, (r.y + M.y) / 2], dh = Math.hypot(tp[0] - H.x, tp[1] - H.y);
  if (dh < 28 || dh > 62) return null;
  return { r, tp };
}

// 측면 깊은 곳(가운데에서 17m↑)의 동료가 박스 안의 나에게 크로스를 올릴 수 있는 모양인지. 되면 공이 갈 자리
// crossTo: [x, 가운데에서 y(+는 크로스 올리는 쪽·니어, −는 먼 쪽), 띄우는지, 동료가 최소 이만큼 깊이]
function crossInAt(ws, H, M) {
  const [x, dy, , minX] = ws.crossTo, sg = H.y < 34 ? -1 : 1, tp = [x, 34 + sg * dy];
  if (M.pos !== "FW" || H.x < minX || Math.abs(H.y - 34) < 17 || M.x < 68) return null;
  const dm = Math.hypot(M.x - tp[0], M.y - tp[1]), dh = Math.hypot(H.x - tp[0], H.y - tp[1]);
  if (dm > 21 || dh < 12 || dh > 44) return null;                                      // 내가 2.5초 안에 닿는 자리, 너무 짧거나 긴 크로스는 아님
  return tp;
}
// 내가 측면 깊은 곳에서 공을 가졌음 → 연출에서 엔드라인 앞까지 몰고 감 (각 없는 슈팅 장면)
const selfBylineOk = (S, M) => S.holder === M && M.x > 80 && Math.abs(M.y - 34) > 17.5 && Math.abs(M.y - 34) < 27;

// 상대가 우리 진영 측면 깊은 곳에서 공을 가졌고, 박스 안에 내가 막을 상대 공격수가 있음 → 그 선수 머리 쪽으로 크로스 (df_cross)
function oppCrossAt(S, H, M) {
  if (M.pos !== "DF" || H.x > 36 || Math.abs(H.y - 34) < 14 || M.x > 24 || Math.abs(M.y - 34) > 15) return null;
  const r = ri(S, "them", p => p !== H && (p.pos === "FW" || p.pos === "MF") && p.x < 26 && Math.abs(p.y - 34) < 14 && Math.hypot(p.x - M.x, p.y - M.y) < 12).sort((a, b) => Math.hypot(a.x - M.x, a.y - M.y) - Math.hypot(b.x - M.x, b.y - M.y))[0];
  if (!r) return null;
  const tp = [clamp((r.x + M.x) / 2, 7, 15), clamp(r.y + (34 - r.y) * 0.3, 27, 41)];       // 박스 안, 나와 그 선수 사이 (페널티 지점 앞)
  if (Math.hypot(tp[0] - H.x, tp[1] - H.y) > 40) return null;
  return { r, tp };
}

// 지금 나올 수 있는 장면 (포지션, 능력치, 날씨, 경기 흐름, 시간, 점수 조건)
function canSit(state, m, s) {
  const [a, b] = m.score, late = m.minute >= 55;
  if (!s.pos.includes(state.player.position) || (s.once && m.used[s.id]) || !meets(state, s.requires) || s.chainOnly) return false;
  if (s.detail && !s.detail.some(k => k === m.detailKey || k === m.detail?.group)) return false;   // 세부 포지션 장면 (윙어 1 대 1, 풀백 오버래핑…)은 그 자리에서만
  if (s.wx && !s.wx.includes(m.weather || "clear")) return false;
  if (s.oppForm && !s.oppForm.includes(m.oppForm || "442")) return false;   // 상대 포메이션에 맞는 장면만 ("상대 공격수 둘이…"는 4-2-3-1에서 안 나옴, 포메이션 장면 §71)
  if (SCENES[s.id]?.mateCard && !(m.cardsUs || []).some(n => n !== m.me && m.sim?.P.some(p => p.name === n && p.team === "us"))) return false;   // "경고 한 장이 있는 동료" 장면은 실제로 경고 받은 동료가 있을 때만
  if ((s.flowUp && (m.flow || 0) < 0.3) || (s.flowDown && (m.flow || 0) > -0.3)) return false;   // 경기 흐름에 맞는 장면
  if ((s.late && !late) || (s.leading && a <= b) || (s.trailing && a >= b)) return false;
  return true;
}
// 포지션 맛: 미드필더는 수비·깊은 진영 장면이 경기장 구조상 많이 생기므로 줄이고, 앞으로 찔러 주는 패스 장면을 늘림
const ATT_PASS = new Set(["assist", "keyPass", "killPass"]);
const posTaste = (m, s) => {
  if (m.myPos === "FW") return (s.zone === "mid" ? 0.65 : 1) * ((s.poss || "us") === "them" ? 0.6 : 1) * (s.id === "mf_foul" ? 0.5 : 1);   // 공격수: 중원·수비 장면이 경기장 구조상 자주 맞으므로 줄임 (골문 앞 장면이 더 나오게)
  if (m.myPos !== "MF") return 1;
  let k = 1;
  if ((s.poss || "us") === "them") k *= 0.4;
  else if (s.zone === "def") k *= 0.35;
  else if (s.zone === "att") k *= 0.6;                     // 미드필더가 공격 지역에서 공을 받는 일은 드묾 (기다리느라 선택 상황이 줄지 않게)
  if (s.choices.some(c => ATT_PASS.has(c.win))) k *= 1.6;
  return k;
};
// 어디서나 상황이 맞아 너무 자주 나오는 장면은 덜 고름 (tools/dev/variety-audit.mjs TOP=10: 포지션별 비율 6%↑)
const FREQ_DAMP = {
  FW: { fw_counterpress: 0.4, fw_press_cb: 0.45, fw_solo_run: 0.5, mf_foul: 0.6, fw_false_nine: 0.5, fw_drop_deep: 0.5 },
  MF: { mf_scan_turn: 0.75, mf_press: 0.75, mf_space: 0.75 },
  DF: { df_race: 0.55, df_long_assist: 0.7, df_carry_out: 0.8 },
};
// 최근 세 경기에서 본 장면은 덜 고름 (게임을 켜 둔 동안만 기억: 저장 파일에는 안 들어감)
const RECENT_N = 3, RECENT_K = 0.6;
// 같은 장면이 다시 나와도 지난번과 다른 문장으로 (장면 문장·결과 문장). 게임을 켜 둔 동안만 기억, 저장에는 안 들어감
const LAST_TXT = new Map();
// 오래 안 나온 장면은 조금 더 고름 (§93): 한 커리어에서 몇 번 안 나오는 장면이 영영 안 나오지 않게
const SCENE_AT = new Map();                 // 장면 id → 마지막으로 나온 경기 번호
let SCENE_NO = 0;                           // prepareMatch마다 1씩 (같은 세션 안에서만)
const dryK = id => { const n = SCENE_NO - (SCENE_AT.get(id) ?? 0); return n >= 18 ? 10 : n >= 10 ? 4 : n >= 5 ? 1.6 : 1; };
function pickFresh(key, arr) { const last = LAST_TXT.get(key), c = arr.length > 1 ? arr.filter(t => t !== last) : arr, t = pick(c.length ? c : arr); LAST_TXT.set(key, t); return t; }
function recentOf(state) {
  if (!Object.prototype.hasOwnProperty.call(state, "_recentSc")) Object.defineProperty(state, "_recentSc", { value: [], writable: true, enumerable: false });   // enumerable:false → JSON 저장에서 빠짐
  return state._recentSc;
}
// fb: 기다리던 장면을 포기하고 지금 상황에 맞는 장면을 고를 때는 덜 깎음 (경기당 장면 수가 줄지 않게)
const sitWeight = (m, s, fb = false) => s.weight * (fb ? Math.sqrt(dryK(s.id)) : dryK(s.id)) * posTaste(m, s) * (m.detail?.taste[s.id] ?? 1) * (m.oppTaste?.[s.id] ?? 1) * ((FREQ_DAMP[m.myPos]?.[s.id] ?? 1) * RECENT_K ** (m.recent?.[s.id] || 0)) ** (fb ? 0.5 : 1) * (m.score[0] < m.score[1] && m.minute > 50 && s.zone === "att" ? 1.6 : 1) * 0.3 ** (m.seen?.[s.id] || 0);   // 같은 장면이 되풀이되지 않게
// 장면이 말하는 자리와 지금 공 자리가 얼마나 맞는지 (1이면 그 자리)
// 장면이 시작될 때 공이 있을 자리: 동료가 공을 가졌는데 장면은 내가 받는 장면이면 동료가 나에게 패스하므로 내 자리
function sceneBall(m, s) {
  const S = m.sim, M = meOf(S), sc = SCENES[s.id] || {};
  const mateHolds = sc.holder === "mate" || sc.holder === "df";
  if ((s.poss || "us") === "us" && !mateHolds && M && S.holder && S.holder.team === "us" && S.holder !== M) return [M.x, M.y];
  return [S.ball.x, S.ball.y];
}
function sceneDist(m, s) {
  const [bx, by] = sceneBall(m, s);
  const box = s.spot || SCENES[s.id]?.at || ZONE_BOX[s.zone] || ZONE_BOX.mid;
  const dx = Math.max(0, box[0][0] - bx, bx - box[0][1]);
  const dyA = Math.max(0, box[1][0] - by, by - box[1][1]), dyB = Math.max(0, box[1][0] - (68 - by), (68 - by) - box[1][1]);
  return Math.hypot(dx, Math.min(dyA, dyB));
}
function geoFit(m, s) {
  if (SCENES[s.id]?.race) return 1;                                 // 경주 장면은 공이 수비 뒤로 넘어간 뒤 시작 (자리는 연출이 만듦)
  const [bx, by] = sceneBall(m, s);
  const box = s.spot || SCENES[s.id]?.at || ZONE_BOX[s.zone] || ZONE_BOX.mid;
  const dx = Math.max(0, box[0][0] - bx, bx - box[0][1]);
  const dyA = Math.max(0, box[1][0] - by, by - box[1][1]), dyB = Math.max(0, box[1][0] - (68 - by), (68 - by) - box[1][1]);
  return Math.exp(-Math.hypot(dx, Math.min(dyA, dyB)) / 6);
}
// 골라인 쪽으로 굴러가는 공 장면(df_shield_out): 나와 가장 가까운 상대 공격수, 공이 멈출 자리. 내가 그 공격수보다 먼저 닿을 수 있을 때만
function channelOf(S, M, holder) {
  const fw = S.P.filter(p => p.team === "them" && p.pos === "FW" && p !== holder && p.ri).sort((a, b) => Math.hypot(a.x - M.x, a.y - M.y) - Math.hypot(b.x - M.x, b.y - M.y))[0];
  if (!fw || Math.hypot(fw.x - M.x, fw.y - M.y) > 14) return null;
  const sg = (M.y + fw.y) / 2 < 34 ? -1 : 1, P = [4.2, 34 + sg * 22];
  const dMe = Math.hypot(M.x - P[0], M.y - P[1]), dFw = Math.hypot(fw.x - P[0], fw.y - P[1]);
  if (dMe > 34 || dMe > dFw - 1.5) return null;
  return { fw, P, sg, dMe };
}
const s_boxTurn = sc => sc?.tight != null && sc.at?.[0]?.[0] >= 89 && sc.from === "pass";        // 박스 안에서 등지고 받는 장면 (fw_box_turn)
// 현대 축구 장면 (2026-10-23): 장면 문장이 말하는 모양이 경기장에 실제로 있을 때만
const ri = (S, team, f) => S.P.filter(p => p.team === team && p.ri && p.pos !== "GK" && f(p));
function newSceneOk(ctx, sc, S, m) {
  const M = meOf(S), H = ctx.holder || S.holder;
  if (!M) return false;
  if (sc.even) {                       // 2 대 2 역습: 공 가진 상대 앞(우리 골문 쪽) 가까이에 우리 선수는 나 포함 둘, 상대 공격수가 한 명 더 뛰고 있음
    if (!H || H.team !== "them" || H.x < 28 || H.x > 76 || M.x > H.x - 1) return false;
    const ours = ri(S, "us", p => p.x < H.x - 1 && Math.hypot(p.x - H.x, p.y - H.y) < 20), theirs = ri(S, "them", p => p !== H && p.x < H.x + 4 && Math.hypot(p.x - H.x, p.y - H.y) < 26);
    if (ours.length > 2 || !ours.includes(M) || theirs.length < 1) return false;
    if (!ri(S, "us", p => !p.me && p.x < H.x - 1 && Math.hypot(p.x - H.x, p.y - H.y) < 28).length) return false;   // 같이 막을 동료 한 명 ({mate})
  }
  if (sc.byline) {                     // 컷백 막기: 상대가 우리 진영 측면(골라인 쪽)에서 공을 가졌고, 페널티 지점 쪽으로 뛰어들 상대가 있음
    if (!H || H.team !== "them" || H.x > 30 || Math.abs(H.y - 34) < 8 || M.x > H.x + 14) return false;
    if (!ri(S, "them", p => p !== H && p.x < 46 && p.pos !== "DF").length) return false;
  }
  if (sc.runner) {                     // 내 옆을 지나 박스로 뛰어드는 상대가 있음
    if (!H || H.team !== "them" || H.x < 22 || H.x > 64 || Math.hypot(H.x - M.x, H.y - M.y) > 18) return false;
    if (!ri(S, "them", p => p !== H && (p.pos === "MF" || p.pos === "FW") && Math.hypot(p.x - M.x, p.y - M.y) < 12 && p.x >= M.x - 4 && p.x > 20).length) return false;
  }
  if (sc.cbOut) {                      // 우리 센터백이 공 가진 상대 가까이에 있음 (연출로 바짝 따라붙음)
    if (!H || H.team !== "them" || H.x < 24 || H.x > 56 || Math.abs(H.y - 34) > 20 || Math.hypot(H.x - M.x, H.y - M.y) > 15) return false;
    if (!ri(S, "us", p => p.pos === "DF" && !p.me && Math.hypot(p.x - H.x, p.y - H.y) < 22 && Math.abs(p.y - 34) < 16).length) return false;
    if (!ri(S, "them", p => p !== H && p.pos === "FW" && p.x < H.x - 4).length) return false;
  }
  if (sc.race === "channel" && (!H || H.team !== "them" || !channelOf(S, M, H))) return false;
  if (sc.down && !ri(S, "them", p => Math.hypot(p.x - M.x, p.y - M.y) < 7).length) return false;   // 쓰러진 상대가 바로 옆에
  if (sc.open && ri(S, "them", p => Math.hypot(p.x - M.x, p.y - M.y) < sc.open).length) return false;   // 앞이 빈 장면: 붙어 있는 상대가 없을 때만
  if (sc.invert) {                     // 인버티드 풀백: 우리 진영의 동료(수비·미드필더·골키퍼)가 공을 가졌고 나는 측면에
    if (ctx.cat !== "mate" || !H || H.team !== "us" || H.me || H.x > 52 || Math.abs(M.y - 34) < 10 || Math.hypot(H.x - M.x, H.y - M.y) > 30) return false;
  }
  if (sc.tri && (ri(S, "us", p => !p.me && Math.hypot(p.x - M.x, p.y - M.y) < 22).length < 2 || !ri(S, "us", p => p.pos === "DF" && (p.y < 34) === (M.y < 34) && Math.hypot(p.x - M.x, p.y - M.y) < 32).length)) return false;   // 측면 삼각형: 가까이에 동료 둘, 같은 쪽 풀백 (연출로 삼각형을 만듦)
  if (sc.scan && !ri(S, "us", p => !p.me && p.x <= M.x + 3 && Math.hypot(p.x - M.x, p.y - M.y) < 11).length) return false;   // 흘려 보낼 동료가 옆·뒤에
  if (sc.underlap) {                   // 측면 동료가 상대 진영에서 공을 가졌고 나는 그 안쪽·뒤에 (연출로 안쪽 뒤 자리로)
    if (!H || H.team !== "us" || H.me || H.pos === "GK" || Math.abs(H.y - 34) < 16.5 || H.x < 50 || H.x > 90 || M.x > H.x + 6 || Math.abs(M.y - 34) > Math.abs(H.y - 34) || Math.hypot(H.x - M.x, H.y - M.y) > 32) return false;
  }
  if (sc.dummy && !ri(S, "us", p => !p.me && p !== H && p.x > 64 && Math.abs(p.y - 34) < 20 && Math.hypot(p.x - 89, p.y - 34) < 26).length) return false;   // 내 뒤로 뛰어들 동료
  return true;
}
// 장면 문장(sit.text)이 말하는 경기장 모양: 공 자리·측면·하프라인·박스 앞·역습·앞에 남은 수비 수·골키퍼와 1 대 1
// tools/dev/deep-audit.mjs의 "장면 문장↔경기장" 규칙과 같은 기준 (장면이 시작될 때 공 자리 sceneBall로 미리 봄)
const SIT_TXT = new WeakMap();
const sitText = s => { let t = SIT_TXT.get(s); if (t == null) { t = [].concat(s.text || []).join(" "); SIT_TXT.set(s, t); } return t; };
const SIDE_RE = /측면에서 공을|터치라인 근처|터치라인에 붙|터치라인을 따라|측면 끝|엔드라인|측면을 타고|빈 측면|코너 플래그|측면을 파고/;
function textOk(ctx, s, sc, S, m) {
  const t = sitText(s); if (!t) return true;
  const crossSc = sc?.from === "cross" || sc?.from === "lowcross";
  if (crossSc && (ctx.fy == null || Math.abs(ctx.fy - 34) < 17 || ctx.fx < 70)) return false;   // 크로스 장면: 실제로 측면 깊은 곳에서 올라온 공일 때만
  const [bx, by] = sceneBall(m, s);
  const opp = S.P.filter(p => p.team === "them" && p.pos !== "GK" && p.ri);
  if (/역습/.test(t) && S.t - (S.wonAt ?? -99) > (sc?.even ? 8 : 6)) return false;   // 장면 연출(최대 4~5초)이 끝나도 12초 안
  if (/수비수 한 명과 1 대 1|앞에는 수비수 한 명뿐|막는 수비는 한 명뿐|수비수 한 명이 뒷걸음/.test(t) && opp.filter(p => p.x > bx - 1 && p.x < bx + 25 && Math.abs(p.y - by) < 14).length > 2) return false;
  if (/골키퍼가 각을 좁히며 달려 나온다|골키퍼 .{0,6}과 단둘이|골키퍼만 남았다/.test(t) && opp.some(p => p.x > bx && Math.abs(p.y - by) < (p.x - bx) * 0.6 + 4)) return false;
  if (/박스 앞|박스 바로 앞|아크 서클|박스 모서리|박스 바깥/.test(t) && Math.min(105 - bx, bx) > 30) return false;
  if (/하프라인/.test(t) && Math.abs(bx - 52.5) > 13) return false;
  if (!crossSc && SIDE_RE.test(t) && Math.abs(by - 34) < 17.5) return false;
  return true;
}
// 장면이 "수비수가 공을 가졌다"(holder df)면 실제로 수비수나 골키퍼가 가졌을 때만
// 두 명이 센터백 둘을 막는 장면(mark2)은 상대 둘이 실제로 가까이(18m) 올라와 있을 때만
// 한쪽으로 몰린 장면(side)은 공이 측면 쪽(가운데에서 side m 넘게)에 있을 때만
const holderOk = (ctx, s, S, m) => { const sc = SCENES[s.id];
  const them = (s.poss || "us") === "them";
  if (!!sc?.arrive !== !!ctx.arrive && (sc?.arrive || (S && ctx.holder && Math.hypot(ctx.holder.x - meOf(S).x, ctx.holder.y - meOf(S).y) > 22))) return false;   // 2선 침투 장면은 그 상황에서만 (그 상황에서 다른 장면은 가까울 때만)
  if (!!sc?.race !== !!ctx.race && (sc?.race || (S && ctx.holder && Math.hypot(ctx.holder.x - meOf(S).x, ctx.holder.y - meOf(S).y) > 16))) return false;   // 뒷공간 경주도 마찬가지
  if (sc?.side && S && !ctx.callIn) { const M = meOf(S), y = (sc.holder || them ? ctx.holder : M)?.y ?? S.ball.y; if (Math.abs(y - 34) < sc.side) return false; }
  if (sc?.counter && S && S.t - (S.wonAt ?? -99) > (sc.even ? 12 : 8)) return false;
  if (s.detail && m?.detail?.side && S) {                                             // 왼쪽 윙어·풀백의 장면은 실제로 왼쪽에서 (오른쪽도 마찬가지)
    const y = (sc?.holder && !sc.farSide || them ? ctx.holder : meOf(S))?.y ?? S.ball.y;
    if ((y < 34) !== (m.detail.side === "L")) return false;
  }
  if (!!sc?.dummy !== !!ctx.dummy || !!sc?.screen !== !!ctx.screen) return false;     // 공격수 흘려 보내기·골키퍼 앞 장면은 그 상황에서만 (그 상황에서는 그 장면만)
  if (S && sc && !newSceneOk(ctx, sc, S, m)) return false;                             // 현대 축구 장면들의 경기장 조건 (아래)
  if (ctx.callIn && (sc?.callIn !== ctx.callIn || ctx.forId !== s.id)) return false;                         // 길게 차 주는 상황은 그 장면만
  if (S && m && !ctx.callIn && !(ctx.byline && sc?.bylineRun) && !textOk(ctx, s, sc, S, m)) return false;   // 연출이 문장대로 자리를 만드는 장면은 문장 검사를 건너뜀                              // 장면 문장이 말하는 모양이 실제로 있을 때만 (해설과 바둑알이 어긋나지 않게)
  if (sc?.farSide && S && (!ctx.holder || (ctx.holder.y < 34) === (meOf(S).y < 34))) return false;   // 반대편 측면 동료가 공을 가졌을 때만
  if (sc?.overlap) {                                                                  // 오버래핑: 같은 쪽 측면 동료가 상대 진영에서 공을 잡았고 나는 그 뒤·바깥에 있을 때만
    const H = ctx.holder, M = S && meOf(S);
    if (!H || !M || ctx.cat !== "mate" || H.pos !== "MF" || Math.abs(H.y - 34) < 16.5 || (H.y < 34) !== (M.y < 34) || H.x < 50 || H.x > 86 || M.x > H.x + 12 || Math.abs(M.y - 34) < Math.abs(H.y - 34) - 7) return false;
  }                // "역습" 장면은 공 주인이 막 바뀌었을 때만
  if (!!ctx.longIn && !sc?.longIn) return false;                                       // 나를 보고 길게 차 주는 상황은 그 장면만
  if (sc?.air && !["air", "defair"].includes(ctx.cat) && !ctx.longIn) return false;                 // 긴 공·공중볼 장면은 실제로 공이 날아왔을 때만
  if (sc?.after && S) {                                                               // 직전 슈팅이 막힌 뒤의 장면 (우리 슈팅 after:"us", 상대 슈팅 "them")
    let se = null; for (let i = S.ev.length - 1; i >= 0 && S.ev[i].t > S.t - 6; i--) if (S.ev[i].type === "shotEnd") { se = S.ev[i]; break; }
    if (!se || se.team !== sc.after || !["save", "post", "block"].includes(se.result) || (sc.after === "us" && se.me)) return false;
    // 흘러나온 공이 아직 장면 자리 근처에 있을 때만 (골라인 끝까지 흘러간 공에 '박스 앞 리바운드' 장면이 붙던 것, §99)
    // 공이 아직 날아가는 중이면 떨어질 자리까지 본다 (측면 끝으로 쳐 낸 공이 연출 중 장면 자리를 벗어나던 것)
    if (sc.at) {
      const mx = 10, b = S.ball, pts = b.fl ? [[b.x, b.y], [b.fl.x1, b.fl.y1]] : [[b.x, b.y]];
      if (!pts.every(([x, y]) => x >= 88.5 && x <= 105 && Math.abs(y - 34) < 19                             // 공이 상대 박스 안에 있고 (골라인 밖으로 나가는 공은 아님)
        && x >= sc.at[0][0] - mx && x <= sc.at[0][1] + mx && y >= sc.at[1][0] - mx && y <= sc.at[1][1] + mx)) return false;   // 장면이 말하는 자리 근처
    }
  }
  if (sc?.tight != null && m && sceneDist(m, s) > sc.tight && !(sc.selfByline && S && selfBylineOk(S, meOf(S)))) return false;            // "박스 안"처럼 자리가 분명한 장면은 그 자리에서만
  if (!sc || sc.holder !== "df") return true;
  if (!["DF", "GK"].includes(ctx.holder?.pos)) return false;
  if (sc.mark2 && ctx.holder.pos === "DF" && !["LCB", "RCB"].includes(ctx.holder.role)) return false;   // "센터백 두 명" 장면은 센터백(이나 골키퍼)이 공을 가졌을 때만
  if (sc.mark2 && S) { const h = ctx.holder; let n = 0; for (const p of S.P) if (p.team === "them" && p.pos !== "GK" && Math.hypot(p.x - h.x, p.y - h.y) < 18) n++; if (n < 2) return false; }
  return true; };
const ctxFits = (ctx, cat) => ctx.longIn ? (cat === "air" ? 1 : 0) : (ctx.cat.includes(":") || cat.includes(":") ? (ctx.cat === cat ? 1 : 0) : cat === "mate" && ctx.cat !== "mate" ? 0 : COMPAT[ctx.cat]?.[cat] ?? 0);   // 세트피스는 그 세트피스일 때만, 동료가 공 가진 장면은 동료가 실제로 가졌을 때만

// 이번에 나올 장면을 먼저 고름 (예전처럼 장면 비중대로). 그다음 경기장에서 그 장면에 맞는 상황이 오기를 기다림
function wantSituation(state, m) {
  const pool = SITUATIONS.filter(s => canSit(state, m, s)).map(s => [s, sitWeight(m, s)]);
  m._wants = (m._wants || 0) + 1;
  if (m._wants <= 2) {                        // 경기 앞두 장면 차례: 오래 못 나온 장면부터 (한 번도 안 나오는 장면이 없게, §93)
    const dry = pool.filter(([s]) => SCENE_NO - (SCENE_AT.get(s.id) ?? 0) >= 8);
    if (dry.length && chance(m._wants === 1 ? 1 : 0.65)) return weighted(dry.map(([s, w]) => [s, w * 2]));
  }
  return pool.length ? weighted(pool) : null;
}
const CHANCE_LEAD = 4, CHANCE_PULL = 0.6, CHANCE_DFREB = 0.2, CHANCE_DFCORNER = 0.25;   // 수비수의 우리 코너킥은 따로(dfCorner) 있으므로 앞당기지 않음
// 스로인 장면은 실제 스로인 자리 근처에서만 (상대 진영 스로인 장면이 우리 진영 스로인에서 나오지 않게)
const throwOk = (ctx, s) => { if (ctx.cat !== "set:throw" || !ctx.set) return true;
  const r = SCENES[s.id]?.at || s.spot; if (!r) return true;
  const x = (ctx.set.spot || [ctx.set.x])[0]; return x == null || (x >= r[0][0] - 10 && x <= r[0][1] + 10); };
// 선택지 이름을 바꿀 경기 상황: 55분 넘어 1~2점 뒤짐(trail) / 앞섬(lead), 아니면 비·바람(rain, wind)
export function choiceMood(m) {
  const d = m.score[0] - m.score[1];
  if (m.minute >= 55 && d < 0 && d >= -2) return "trail";
  if (m.minute >= 55 && d > 0) return "lead";
  return m.weather === "rain" || m.weather === "wind" ? m.weather : null;
}
// 기다리던 장면과 맞지 않는 상황이 너무 오래 이어질 때: 지금 상황에 가장 어울리는 장면
function pickSituation(state, m, ctx, only = null) {
  const pool = [];
  let best = 0;
  for (const s of SITUATIONS) {
    if (only && !only(s)) continue;
    if (!canSit(state, m, s) || (s.poss || "us") !== ctx.poss || !holderOk(ctx, s, m.sim, m)) continue;
    const cat = sitCat(s), c = ctxFits(ctx, cat);
    if (!c || !throwOk(ctx, s)) continue;
    const geo = cat.includes(":") ? 1 : geoFit(m, s);
    if (geo < 0.12) continue;                                                       // 공 자리와 너무 먼 장면은 안 고름 (13m)
    const w = sitWeight(m, s, true) * c * geo * (SCENES[s.id]?.at || s.spot || cat.includes(":") ? 1 : 0.35);   // 자리가 정해지지 않은 장면은 어디서나 맞으므로 덜 고름 (한 장면만 되풀이되지 않게)
    if (w > 0.002) { pool.push([s, w]); best = Math.max(best, w); }
  }
  const ok = pool.filter(([, w]) => w >= best * 0.12);
  if (!ok.length || best < 0.03) return null;
  return weighted(ok);
}
// 기다리던 장면이 지금 상황과 맞는지. 오래 기다릴수록 자리는 덜 따짐
function wantFits(m, want, ctx) {
  const s = want.sit;
  if ((s.poss || "us") !== ctx.poss || !holderOk(ctx, s, m.sim, m)) return false;
  if (ctx.callIn || ctx.byline && SCENES[s.id]?.bylineRun) return true;            // 동료가 차 주는 장면·측면 동료가 파고드는 장면은 공이 떨어질 자리가 장면 자리 (연출)
  const c = ctxFits(ctx, want.cat), wait = m.minute - want.t0;
  if (!throwOk(ctx, s)) return false;
  if (c < (wait < 1.5 ? 1 : wait < 3 ? 0.5 : 0.3)) return false;                    // 처음엔 딱 맞는 상황만, 기다릴수록 비슷한 상황도
  if (want.cat.includes(":") || SCENES[s.id]?.selfByline && selfBylineOk(m.sim, meOf(m.sim))) return true;   // 엔드라인까지는 연출에서 몰고 감                           // 길게 차 주는 장면은 공이 떨어질 자리가 장면 자리 (연출)
  return geoFit(m, s) >= Math.max(0.12, 0.3 * Math.max(0, 1 - wait / 3));         // 아무리 오래 기다려도 장면 자리에서 13m 안
}
// 개발용: wantFits가 어디서 막히는지 (ctx 없음 / 공 가진 쪽 / 공 가진 선수·경기장 조건 / 상황 종류 / 자리)
function wantWhy(m, want, ctx) {
  if (!ctx) return "상황없음";
  const s = want.sit;
  if ((s.poss || "us") !== ctx.poss) return "공 가진 쪽";
  if (!holderOk(ctx, s, m.sim, m)) {
    const S = m.sim, sc = SCENES[s.id], M = meOf(S), d = ctx.holder ? Math.hypot(ctx.holder.x - M.x, ctx.holder.y - M.y).toFixed(0) : "-";
    const why = !!sc?.arrive !== !!ctx.arrive ? "arrive" : !!sc?.race !== !!ctx.race ? "race" : !!sc?.dummy !== !!ctx.dummy || !!sc?.screen !== !!ctx.screen ? "dummy" : sc && !newSceneOk(ctx, sc, S, m) ? "newScene" : !textOk(ctx, s, sc, S, m) ? "text" : "side/etc";
    return "조건:" + (ctx.cat || "?") + ":" + why + (m.dbgWant === "x" ? `(H${ctx.holder?.x.toFixed(0)},${ctx.holder?.y.toFixed(0)} d${d})` : "");
  }
  const c = ctxFits(ctx, want.cat), wait = m.minute - want.t0;
  if (c < (wait < 1.5 ? 1 : wait < 3 ? 0.5 : 0.3)) return "종류:" + ctx.cat;
  if (want.cat.includes(":")) return "맞음";
  return geoFit(m, s) >= Math.max(0.12, 0.3 * Math.max(0, 1 - wait / 3)) ? "맞음" : "자리";
}
// 기다리던 장면을 언제 포기하고 지금 상황에 맞는 장면으로 바꿀지 (분)
// 공격 장면을 기다리는데 상대 공 상황이 왔을 때, 세트피스를 기다릴 때는 더 오래 참음 (한쪽 장면으로 쏠리지 않게)
function wantPatience(m, want, ctx) {
  if (want.cat.includes(":")) return 6;
  const pt = SCENES[want.sit.id]?.patience; if (pt) return pt;                      // 경기장 모양이 드물게 생기는 장면은 조금 더 기다림 (data/scenes.js patience)
  // 미드필더는 장면 종류가 많고 자리 조건이 있으므로 기다리지 않고 지금 상황에 맞는 장면으로 (선택 상황이 많아지게). 상대 공 장면으로만 조금 기다림
  if (m.myPos === "MF") return (want.sit.poss || "us") === ctx.poss ? 2 : (want.sit.poss || "us") === "us" ? 5 : 1;
  if ((want.sit.poss || "us") === ctx.poss) return m.myPos === "FW" ? 4 : 3;      // 공격수는 장면 모양(측면 깊은 곳 동료·크로스)이 드물게 생기므로 조금 더
  return 4.5;
}
// 세트피스 장면을 기다리는데 오래 안 나오면, 그럴듯한 순간에 경기장에서 만들어 줌 (코너킥, 박스 앞 반칙, 스로인…)
function makeSetPiece(m, want) {
  // 코너킥·스로인은 공이 실제로 라인을 넘어야 하므로 만들지 않음 (예전엔 라인 안쪽 공으로 선언해서 스로인이 되풀이되기도 했음)
  const S = m.sim, H = S.holder, b = S.ball;
  if (S.phase !== "play" || b.fl || S.script.length || S.scur || S.stage) return;
  const cat = want.cat, dfr = S.P.filter(p => p.team === "them" && p.ri);
  const ev = (type, o) => S.ev.push({ type, t: S.t, minute: minuteOf(S), ...o });
  const near = H && dfr.reduce((best, p) => (!best || Math.hypot(p.x - H.x, p.y - H.y) < Math.hypot(best.x - H.x, best.y - H.y) ? p : best), null);
  const touching = near && Math.hypot(near.x - H.x, near.y - H.y) < 2.5;          // 반칙은 수비가 실제로 몸을 붙였을 때만
  if ((cat === "set:fkShot" || cat === "set:fkKick") && H?.team === "us" && touching && b.x > 66 && b.x < 86 && Math.abs(b.y - 34) < 15) {
    ev("foul", { by: near.name, team: "them", victim: H.name, victimMe: H.me, card: false, pen: false });
    return setRestart(S, "fk", "us", H.x, H.y);
  }
  // 스로인·코너킥: 라인 가까이에서 몸을 붙인 수비가 공을 실제로 라인 밖으로 차 냄 (기다리는 장면 하나에 한 번만)
  if (!want.madeOut && H && !H.me && H.pos !== "GK") {
    const M = meOf(S), sideY = b.y < 34 ? -0.6 : 68.6, nearTouch = b.y < 9 || b.y > 59, close = near && Math.hypot(near.x - H.x, near.y - H.y) < 4;   // 발을 뻗으면 닿는 거리
    const poke = (by, x, y) => { want.madeOut = true; pokeOut(S, by, x, y); };
    if (H.team === "us" && close) {
      if (cat === "set:throw" && nearTouch && b.x > 56 && b.x < 96 && M.pos !== "FW" && Math.hypot(M.x - b.x, M.y - b.y) < 18) return poke(near, b.x + range(-1, 2), sideY);
      if ((cat === "set:corner" || cat === "set:cornerKick") && b.x > 90 && Math.abs(b.y - 34) > 10) return poke(near, 105.6, b.y + (b.y < 34 ? -1.5 : 1.5));
    } else if (H.team === "them") {
      const mate = nearestP(S, "us", H, p => !p.me && p.ri && p.pos !== "GK");
      if (mate && Math.hypot(mate.x - H.x, mate.y - H.y) < 4) {
        if (cat === "defset:corner" && b.x < 15 && Math.abs(b.y - 34) > 10) return poke(mate, -0.6, b.y + (b.y < 34 ? -1.5 : 1.5));
        if (cat === "defset:throw" && nearTouch && b.x < 30 && b.x > 3) return poke(mate, b.x + range(-2, 1), sideY);
      }
    }
  }
  if (cat === "set:pk" && H?.team === "us" && touching && b.x > 89 && Math.abs(b.y - 34) < 18) {
    ev("foul", { by: near.name, team: "them", victim: H.name, victimMe: H.me, card: false, pen: true });
    return setRestart(S, "pk", "us");
  }
}

const NOBODY = { name: "" };                                   // pickOnly에 넣으면 아무도 공을 줍지 않음 (장면 연출 중)
const nearestP = (S, team, pt, f = () => true) => {
  let best = null, bd = 1e9;
  for (const p of S.P) if (p.team === team && f(p)) { const d = Math.hypot(p.x - pt.x, p.y - pt.y); if (d < bd) { bd = d; best = p; } }
  return best;
};
// 빼앗자마자 이어지는 장면: 미드필더는 역습 판단, 수비수는 길게·몰고 나가기·공격수에게 한 번에 중 하나 (같은 장면만 되풀이되지 않게)
const DF_CHAIN = [["df_long_assist", 0.4], ["df_carry_out", 0.35], ["df_launch", 0.25]];
const chainFor = m => m.myPos === "MF" ? "mf_counter_launch" : weighted(DF_CHAIN.map(([id, w]) => [id, w * 0.3 ** (m.seen?.[id] || 0)]));
// 장면 시작: 이름은 경기장에 실제로 있는 선수로, 자리는 장면 연출 값(data/scenes.js)으로 잠깐 다듬음
function startMoment(state, m, sit, ctx, lines, ts) {
  const S = m.sim, M = meOf(S);
  // §99 공이 경기장 밖으로 나가는 중이면 자리가 정해진 장면은 건너뜀
  // (연출 동안 공이 골라인·터치라인 밖으로 나가 코너로 돌아와, 장면 문장이 말하는 자리와 공 자리가 어긋나던 것)
  const scM = SCENES[sit.id] || {}, fl0 = S.ball.fl;
  if ((scM.at || scM.tight != null) && fl0 && (fl0.x1 >= 105 || fl0.x1 <= 0 || fl0.y1 <= 0 || fl0.y1 >= 68)) return;
  const poss = sit.poss || "us";
  if (sit.once) m.used[sit.id] = true;
  (m.seen ||= {})[sit.id] = (m.seen[sit.id] || 0) + 1;
  SCENE_AT.set(sit.id, SCENE_NO);
  m.momentQ.shift();
  const sc = SCENES[sit.id] || {};
  const holder = ctx.holder || S.holder || null;
  let mateP = null, passer = null;
  const last = S.chain[S.chain.length - 1];
  if (last && last.team === "us" && !last.me && last.ri) passer = last;            // 방금 나에게 공을 준 동료 (공이 오는 문장에만)
  if (ctx.cat === "mate" && holder?.team === "us" && sc.holder === "df" && holder.pos === "GK") mateP = nearestP(S, "us", holder, p => p.pos === "DF" && !p.me && p.ri);   // 골키퍼가 수비수에게 주며 시작
  else if ((ctx.cat === "mate" || ctx.callIn) && holder?.team === "us") mateP = holder;
  else if (ctx.cat === "set:corner" || ctx.cat === "set:throw" || ctx.cat === "set:cornerKick") mateP = ctx.set?.taker && ctx.set.taker !== M ? ctx.set.taker : nearestP(S, "us", { x: 96, y: 34 }, p => !p.me && p.ri && p.pos !== "GK");
  else if (poss === "us") {
    // 같이 공격할 동료: 내 앞쪽(또는 나란히)에 있는 공격수·미드필더 중 가까운 선수. 없으면 방금 패스한 동료
    mateP = nearestP(S, "us", { x: M.x + 8, y: M.y }, p => !p.me && p.ri && (p.pos === "FW" || p.pos === "MF") && p.x >= M.x - 6) || passer
      || nearestP(S, "us", M, p => !p.me && p.ri && (p.pos === "FW" || p.pos === "MF"));
  } else mateP = nearestP(S, "us", M, p => !p.me && p.ri && p.pos !== "GK");     // 수비 장면: 가까이에서 같이 막는 동료
  const crossSc = sc.from === "cross" || sc.from === "lowcross";
  if (crossSc && ctx.from) { const p = SP(m, ctx.from, "us"); if (p && !p.me) mateP = p; }   // 크로스 장면: {mate}는 실제로 크로스를 올린 동료
  if (sc.after === "us") { for (let i = S.ev.length - 1; i >= 0; i--) if (S.ev[i].type === "shotEnd") { const p = SP(m, S.ev[i].by, "us"); if (p && !p.me) mateP = p; break; } }   // "{mate}의 슈팅이 막혔다"
  if (sc.mateCard) { const n = (m.cardsUs || []).filter(x => x !== m.me).at(-1), p = n && SP(m, n, "us"); if (p) mateP = p; }
  const oppP = poss === "them" ? (holder?.team === "them" ? holder
      : ctx.cat.startsWith("defset") ? nearestP(S, "them", M, p => p.ri && p !== ctx.set?.taker) || ctx.set?.taker   // 상대 세트피스: 내가 막는 선수 (차는 선수가 아니라)
      : ctx.set?.taker || nearestP(S, "them", M, p => p.ri))
    : nearestP(S, "them", M, p => p.ri);
  const sideY = (poss === "them" || sc.holder ? holder : M)?.y ?? S.ball.y;
  const sv = { mate: mateP?.name || mateName(m), opp: oppP?.name || oppName(m), gk: m.gk.us, ogk: m.gk.them, coach: staffOf(m, "coach"),
    wing: mateP?.name || mateName(m), side: sideY < 34 ? "왼쪽" : "오른쪽" };     // side: 장면이 벌어지는 쪽 (우리 팀이 공격하는 방향 기준, 경기장 y < 34가 왼쪽)
  const zone = sit.zone;
  const min = m.minute;
  const L = (t, k, extra = {}) => lines.push({ t, k, minute: min, ts, ...extra });
  // 공이 오는 문장: 막 받은 순간이거나 상대가 다가올 때만 (이미 공을 갖고 있었으면 장면 설명으로 바로)
  if (sit.intro !== false && (ctx.fresh || poss === "them")) {
    const pool = (TO_ME[poss === "them" ? "def" : zone] || TO_ME.mid).filter(t => !m.used[`to:${t}`]);
    const t = pick(pool.length ? pool : TO_ME[poss === "them" ? "def" : zone] || TO_ME.mid);
    m.used[`to:${t}`] = true;
    L(fill(t, { ...sv, mate: passer?.name || sv.mate }), "me", { toMe: poss !== "them" });
  }
  // 상대 에이스와 처음 마주칠 때 한 줄 (경기마다 한 번)
  if (poss === "them" && sit.intro !== false && m.oppAce && sv.opp === m.oppAce.name && !m._aceSeen) {
    m._aceSeen = true;
    L(fill(pick(["{a|이다/다}. 경기 전 분석에서 몇 번이나 들은 이름이다.", "상대 에이스 {a}. 오늘 제일 조심하라던 선수다."]), { a: sv.opp }), "me");
  }
  // 경기장: 세트피스면 차기 전에 멈춰 두고, 아니면 공 가진 선수 주변을 장면처럼 다듬음
  const setPiece = ctx.cat.includes(":");
  if (setPiece && S.restart) S.restart.hold = true;
  // 공 가진 선수: 장면이 "동료가 갖고 있음"(holder mate·df)이 아니면 우리 공 장면은 나, 상대 공 장면은 상대
  const mateHolds = sc.holder === "mate" || sc.holder === "df";
  const stageHolder = poss === "them" ? (holder?.team === "them" ? holder : null) : mateHolds ? mateP : M;
  const hint = setPiece ? { dur: 0.3, press: 0, mePress: false } : {
    holder: stageHolder, dur: 0.7,
    press: typeof sc.press === "number" ? sc.press : poss === "us" ? 1 : 0, pressGap: sc.pressGap, meGap: sc.meGap, mePress: sc.mePress, clear: !!sc.clear, mark2: !!sc.mark2, shift: !!sc.shift,
    gk: sc.gk ? sc.gk[0] : sc.gkNear ? 10 : null,
  };
  m.staging = { sit, ctx, sv, mateP, oppP };
  sv.opp2 = "";
    const OVs = (x, y, v = 8.4) => ({ x: clamp(x, 1, 104), y: clamp(y, 1.5, 66.5), v, recv: false, carry: false, plan: false, keep: false, stage: true });
  const nearIn = (team, pt, f) => nearestP(S, team, pt, p => p.ri && p.pos !== "GK" && f(p));
  const moves = [];
  if (sc.down) {                                           // 쓰러진 상대: 방금 공을 뺏긴 가까운 상대가 그 자리에 쓰러져 있음 (장면 동안 안 움직임)
    const o = nearIn("them", M, () => true);
    if (o) { sv.opp = o.name; m.staging.oppP = o; o.ov = OVs(o.x, o.y, 0.3); }
  }
  if (sc.gk && poss === "us" && ctx.callIn === "behind") {   // 수비 뒤로 넘어온 공: 나란히 서 있던 수비가 공을 받은 내 뒤에서 쫓아옴
    const [tx, ty] = ctx.tp;
    for (const p of ri(S, "them", p => p.x > M.x - 4 && Math.abs(p.y - ty) < 16)) moves.push([p, tx - range(2, 4), clamp(p.y + (ty - p.y) * 0.6 + (p.y < ty ? -1.5 : 1.5), 3, 65), 8.4]);
  } else if (sc.gk && poss === "us") {                            // 골키퍼와 1 대 1: 앞을 막던 수비는 이미 제쳐서 내 뒤에서 쫓아옴
    for (const p of ri(S, "them", p => p.x > M.x - 1 && Math.abs(p.y - M.y) < (p.x - M.x) * 0.6 + 6 && p.x < M.x + 14)) moves.push([p, M.x - range(2, 4), clamp(p.y + (p.y < M.y ? -1.5 : 1.5), 3, 65), 8.4]);
  }                                        // 장면 연출 동안 움직일 선수 [선수, x, y, 속도] (다 오면 선택지)
  if (sc.scan || sc.tri) {                                 // 흘려 보낼 동료(옆·뒤) / 삼각형을 만드는 동료
    const w = sc.scan ? nearIn("us", M, p => !p.me && p.x <= M.x + 3) : nearIn("us", M, p => !p.me && p.pos !== "DF") || nearIn("us", M, p => !p.me);
    if (w) sv.wing = w.name;
  }
  if (sc.even && holder?.team === "them") {                // 2 대 2: 같이 막는 동료는 우리 골문 쪽에서 공 가진 상대에게 가장 가까운 다른 한 명. 둘이 앞으로 나가 막아섬
    const w = nearIn("us", holder, p => !p.me && p.x < holder.x - 1);
    if (w) { m.staging.mateP = w; sv.mate = w.name; moves.push([w, holder.x - 6.5, clamp(holder.y + (w.y < holder.y ? -4.5 : 4.5), 3, 65), 8.4]); }
    hint.meGap = 3.6;
    for (const p of ri(S, "us", p => !p.me && p !== w && Math.hypot(p.x - holder.x, p.y - holder.y) < 24)) { const away = Math.hypot(p.x - holder.x, p.y - holder.y) < 9 ? 3 : 0; moves.push([p, p.x + (p.x >= holder.x ? away : -away), p.y + (p.y < holder.y ? -away : away), 4]); }   // 나머지 동료는 지금 자리에서 (가까우면 한 걸음 비켜서) 기다림 — 맨 앞에서 막는 건 우리 둘
  }
  if (sc.byline && holder?.team === "them") {              // 컷백 막기: 상대가 골라인 앞까지 몰고 들어오고, 다른 상대가 페널티 지점 쪽으로 뜀
    const sg = holder.y < 34 ? -1 : 1, by = sg < 0 ? clamp(holder.y, 15.2, 16.2) : clamp(holder.y, 51.8, 52.8);   // 박스 모서리 안쪽 골라인 앞 (측면: 가운데에서 18m 넘게)
    const o2 = nearIn("them", { x: 13, y: 34 }, p => p !== holder && p.pos !== "DF");
    if (o2) { sv.opp2 = o2.name; m.staging.opp2 = o2; moves.push([o2, 13, 34 - sg * 2, 8.4]); }
    moves.push([holder, 4.5, by, 8.4, "carry"]);
    hint.dur = 1.4;
    moves.push([M, 7.5, 34 + sg * 6.5, 8.6]);               // 나는 가까운 포스트와 페널티 지점 사이
  }
  if (sc.runner && holder?.team === "them") {              // 내 옆을 지나 박스로 뛰어드는 상대
    const o2 = nearIn("them", M, p => p !== holder && (p.pos === "MF" || p.pos === "FW") && p.x >= M.x - 4 && p.x > 20 && Math.hypot(p.x - M.x, p.y - M.y) < 12);
    if (o2) { sv.opp2 = o2.name; m.staging.opp2 = o2; moves.push([o2, clamp(M.x - 7, 12, 50), M.y + (o2.y - M.y) * 0.4 + (34 - M.y) * 0.25, 8.6]); moves.push([M, M.x - 0.5, M.y, 2]); }   // 막 내 옆을 지나 박스 쪽으로 (나는 그 자리에서 공 쪽을 봄)
  }
  if (sc.cbOut && holder?.team === "them") {               // 따라 올라간 우리 센터백, 그 뒤로 빠질 상대 공격수
    const cb = nearIn("us", holder, p => p.pos === "DF" && !p.me);
    if (cb) { m.staging.mateP = cb; sv.mate = cb.name; moves.push([cb, holder.x - 1.6, holder.y + (34 - holder.y) * 0.05, 8]); }
    const o2 = ri(S, "them", p => p !== holder && p.pos === "FW" && p.x < holder.x - 4).sort((a, b) => a.x - b.x)[0];
    if (o2) { sv.opp2 = o2.name; m.staging.opp2 = o2; }
  }
  if (sc.dummy && holder?.team === "us") {                 // 흘려 보내기: 뒤에서 페널티 지점 쪽으로 뛰어드는 동료
    const w = nearIn("us", { x: 89, y: 34 }, p => !p.me && p !== holder && p.x > 64 && Math.abs(p.y - 34) < 20);
    if (w) { sv.wing = w.name; moves.push([w, 88.5, 34 + (holder.y < 34 ? 2 : -2), 8.4]); }
    moves.push([M, 96.5, 34 + (holder.y < 34 ? -5 : 5), 8.4]);   // 나는 니어포스트 앞
    moves.push([holder, Math.max(holder.x, 97.5), holder.y < 34 ? 15.5 : 52.5, 7.4, "carry"]);   // 측면 동료는 박스 모서리 안쪽 골라인 쪽 깊은 곳까지 몰고 들어감
  }
  if (sc.bylineRun && holder?.team === "us" && !holder.me) {   // 컷백: 측면 동료가 박스 모서리 안쪽 골라인 앞까지 몰고 들어가고, 나는 박스 바깥 페널티 지점 쪽으로
    const sg = holder.y < 34 ? -1 : 1;
    const [hx, hy, mx, my] = sc.bylineRun === true ? [97.5, 18.5, 85, 4] : sc.bylineRun;   // [동료 x, 동료 가운데에서 y, 내 x, 내 가운데에서 y(공 쪽)]
    moves.push([holder, Math.max(holder.x, hx), 34 + sg * hy, 7.4, "carry"]);
    moves.push([M, Math.max(M.x, mx), 34 + sg * my, 8.4]);
  }
  if (sc.toFlag && S.holder === M && (M.x < 96 || Math.abs(M.y - 34) < 27)) {   // 코너 플래그로 끌기: 내가 코너 플래그 앞까지 몰고 감 (공이 가운데에 있는데 "코너 플래그 쪽으로 왔다"고 나오던 것)
    moves.push([M, Math.max(M.x, 97.5), 34 + (M.y < 34 ? -1 : 1) * 29, 6.4, "carry"]);
  }
  if (sc.selfByline && S.holder === M && selfBylineOk(S, M) && M.x < 96) {   // 각 없는 슈팅: 내가 엔드라인 앞까지 몰고 감
    moves.push([M, 98.5, 34 + (M.y < 34 ? -1 : 1) * clamp(Math.abs(M.y - 34), 17.5, 20), 7.4, "carry"]);
  }
  if (sc.underlap && holder?.team === "us") {              // 측면 동료의 안쪽 뒤로
    moves.push([M, holder.x - 6, 34 + (holder.y - 34) * 0.5, 8.4]);
  }
  if (sc.tri) {                                            // 삼각형: 같은 쪽 풀백이 내 뒤 바깥으로, {wing}은 내 앞 안쪽으로
    const sg = M.y < 34 ? -1 : 1, fb = nearIn("us", M, p => p.pos === "DF" && (p.y < 34) === (M.y < 34));
    const w = sv.wing && SP(m, sv.wing, "us");
    if (fb) moves.push([fb, M.x - 7, clamp(M.y + sg * 6, 3, 65), 8.4]);
    if (w && w !== fb) moves.push([w, M.x + 7, clamp(M.y - sg * 5, 3, 65), 8.4]);
  }
  if (sc.screen && holder?.team === "us") {                // 골키퍼 바로 앞에 섬
    moves.push([M, 101, 34 + (holder.y - 34) * 0.15, 8.4]);
  }
  if (sc.race === "channel" && holder?.team === "them") {  // 골라인 쪽으로 굴러가는 공: 내가 먼저 닿고 상대 공격수가 등 뒤에서 쫓아옴
    const ch = channelOf(S, M, holder);
    if (ch) {
      const { fw, P, sg } = ch;
      const tMe = ch.dMe / 8.4, T = clamp(tMe + 0.4, 1.4, 4.4);
      kickLoose(S, holder, P[0], P[1], T);                 // 상대가 찔러 준 공이 그 자리에 멈춤 (마지막 터치는 상대)
      S.pickOnly = NOBODY;                                  // 장면이 열릴 때까지 아무도 공을 줍지 않음
      M.ov = OVs(P[0] + 1.4, P[1] - sg * 0.6, 8.8);
      const fwT = Math.max(Math.hypot(fw.x - P[0], fw.y - P[1]) / 7.6, T + 0.3);
      fw.ov = OVs(P[0] + 3.1, P[1] - sg * 0.2, clamp(Math.hypot(fw.x - P[0] - 3.1, fw.y - P[1]) / fwT, 4, 8.2));
      sv.opp = fw.name; m.staging.oppP = fw;
      m.staging.waitFn = S2 => !S2.ball.fl && Math.hypot(M.x - S2.ball.x, M.y - S2.ball.y) < 2.6 && Math.hypot(fw.x - M.x, fw.y - M.y) < 4.2;   // 내가 공에 닿고, 상대가 등 뒤까지 왔을 때
      m.staging.waitUntil = S.t + T + 4;
      S.bias = null;
      return;
    }
  }
  if (sc.race && sc.race !== "channel" && holder?.team === "them") {                // 상대가 우리 수비 뒤로 찔러 주고, 공격수와 내가 같이 달림. 공격수가 받으면 선택
    const fw = S.P.filter(p => p.team === "them" && p.pos === "FW" && p !== holder).sort((a, b) => a.x - b.x)[0];
    if (fw) {
      const ours = S.P.filter(p => p.team === "us" && p.ri && p.pos !== "GK").map(p => p.x).sort((a, b) => a - b);
      const line = ours[1] ?? ours[0] ?? 25;
      const tp = [clamp(Math.min(fw.x - 8, line - 6), 14, 60), clamp(fw.y + (34 - fw.y) * 0.25, 6, 62)];
      passTo(S, holder, fw, tp, { space: true, force: true, kind: "through" });
      M.ov = { x: tp[0] - 1.5, y: tp[1] + (M.y < tp[1] ? -1.2 : 1.2), v: 8.6, recv: true, carry: false, plan: false, keep: false, stage: false };   // 내가 쫓아감
      sv.opp = fw.name; m.staging.oppP = fw;
      m.staging.waitRecv = S.t + 5; m.staging.recvBy = fw;
      m.staging.hint = { holder: fw, dur: 0.4, press: 0, mePress: true, meGap: 1.6 };
      S.bias = null;
      return;
    }
  }
  if (sc.goalline) {                                       // 골키퍼가 제쳐져 넘어지고, 나는 골라인으로 뛰어감
    const gk = gkOf(S, "us");
    if (gk && holder) { gk.ov = { x: clamp(holder.x - 1.5, 1, 16), y: clamp(holder.y + (holder.y < 34 ? 2.8 : -2.8), 4, 64), v: 9, recv: false, carry: false, plan: false, keep: false, stage: true }; }   // 제쳐진 골키퍼는 공격수 옆에 쓰러져 있음
    hint.mePress = false;
    hint.dur = 0.9;
    M.ov = { x: 1.2, y: clamp(34 + ((holder?.y ?? 34) - 34) * 0.35, 30.5, 37.5), v: 8.6, recv: false, carry: false, plan: false, keep: false, stage: true };
  }
  if (sc.overlap && mateP) {                               // 오버래핑: 측면 동료 바깥으로 내가 달려 올라감
    const touch = mateP.y < 34 ? 3.5 : 64.5;
    M.ov = { x: clamp(Math.max(M.x, mateP.x + 3) + 2, 2, 92), y: touch, v: 8.6, recv: false, carry: false, plan: false, keep: false, stage: true };
    hint.dur = 1.0;
  }
  if (sc.block?.them === "low" && poss === "us") {        // 상대가 박스 앞에 두 줄로 내려앉음: 수비 넷(x 89), 미드필더 넷(x 80), 공격수 둘은 그 앞
    const shift = (S.ball.y - 34) * 0.3;
    const line = (pos, x, ys) => ri(S, "them", p => p.pos === pos).sort((a, b) => a.y - b.y).forEach((p, i) => { if (ys[i] != null) moves.push([p, x + range(-0.8, 0.8), clamp(34 + ys[i] + shift, 4, 64), 7.4]); });
    line("DF", 89, [-14, -5, 5, 14]); line("MF", 80.5, [-17, -6, 6, 17]); line("FW", 70, [-6, 6]);
    hint.dur = Math.max(hint.dur || 0, 1.2);
  }
  if (moves.length) hint.moves = moves;
  if (ctx.crosser && S.holder === ctx.crosser && !S.ball.fl && holder) {   // 상대 크로스: 측면 상대가 박스로 올리고, 나는 그 공격수에게 붙어 공중볼 다툼
    const tp = ctx.tp;
    M.ov = OVs(tp[0] - 1, tp[1] + (M.y < tp[1] ? -0.8 : 0.8), 8.6);
    holder.ov = OVs(tp[0] + 0.6, tp[1], 8.4);
    passTo(S, ctx.crosser, holder, tp, { force: true, air: true, kind: "long" });
    if (S.ball.fl) { const need = Math.max(Math.hypot(holder.x - tp[0], holder.y - tp[1]), Math.hypot(M.x - tp[0], M.y - tp[1])) / 8 + 0.1; if (S.ball.fl.T < need) S.ball.fl.T = need; }
    hint.meGap = 1.2;
    m.staging.waitRecv = S.t + 4.5; m.staging.hint = hint; m.staging.recvBy = holder; m.staging.mustRecv = true;
    S.bias = null;
    return;
  }
  // 내가 받아야 하는 장면인데 동료가 공을 갖고 있으면: 그 동료가 실제로 나에게 패스한 뒤 장면 시작
  const passer2 = S.holder, D = stageHolder;                 // D: 장면이 말하는 공 가진 선수
  if (!setPiece && poss === "us" && D && passer2 && passer2 !== D && passer2.team === "us" && !S.ball.fl && Math.hypot(passer2.x - D.x, passer2.y - D.y) < (ctx.longIn || ctx.callIn ? 60 : 45)) {
    let tp = [clamp(D.x + (D === M ? 1 : 0), 2, 103), D.y];
    if (ctx.callIn && D === M) { tp = ctx.tp; M.ov = OVs(tp[0] - 0.6, tp[1], 8.6); }   // 공이 떨어질 자리로 뛰어감
    if (sc.invert && D === M) {                               // 인버티드 풀백: 내가 안쪽(미드필더 자리)으로 좁혀 들어가며 받음
      tp = [clamp(M.x + 3, 30, 58), 34 + (M.y < 34 ? -1 : 1) * 9];
      M.ov = OVs(tp[0] - 0.6, tp[1], 8.4);
    }
    passTo(S, passer2, D, tp, ctx.callIn && (ctx.ground || ctx.callIn === "cross") ? (ctx.ground ? { force: true, noOff: true, kind: "ground" } : { force: true, air: true, noOff: true, kind: "long" }) : ctx.longIn || ctx.callIn ? { force: true, air: true, kind: "long" } : { force: true, kind: "ground" });   // 타깃형: 나를 보고 길게
    if (S.ball.fl) { const need = Math.hypot(D.x - S.ball.fl.x1, D.y - S.ball.fl.y1) / 8 + 0.1; if (S.ball.fl.T < need) S.ball.fl.T = need; }
    m.staging.waitRecv = S.t + (sc.invert ? 5.5 : 4); m.staging.hint = hint; m.staging.recvBy = D; m.staging.mustRecv = !!ctx.longIn || !!sc.invert || !!ctx.callIn;   // 공이 실제로 와야 하는 장면
    if (D === M && ctx.longIn) L(fill(pick(["{mate|이/가} 나를 보고 길게 찬다.", "{mate|이/가} 고개를 들더니 나에게 길게 올려 준다."]), { ...sv, mate: passer2.name }), "me", { toMe: true });
    else if (D === M && !ctx.callIn && !lines.some(l => l.toMe)) {
      const pool = TO_ME[zone] || TO_ME.mid, t = pick(pool.filter(x => /\{mate/.test(x)));
      if (t) L(fill(t, { ...sv, mate: passer2.name }), "me", { toMe: true });
    }
    S.bias = null;
    return;
  }
  stageStart(S, hint);
  S.bias = null;
}
// ── 전·후반 베이스 전술 (감독 주도 → 발언권 해금형, §106) ─────────────────────────
// 경기 중 15초짜리 임시 지시(setTactic)와 따로 삽니다. 임시 지시는 keep에 그 순간 상태를 저장했다가 끝나면 되돌리므로,
// 베이스 전술을 먼저 깔아 두면 임시 지시가 끝날 때 이 상태로 돌아옵니다.
// 보정은 ±5~8% 안으로 절제 (S.scur·S.bias·S.script 진행은 건드리지 않음)
export const PRE_TACTICS = [
  { k: "steady", label: "감독님 기본 전술", short: "기본", desc: "준비한 그대로, 균형 유지" },
  { k: "press", label: "전방 압박 & 몰아치기", short: "압박", desc: "앞에서부터 압박, 공격·슈팅 조금 더" },
  { k: "compact", label: "수비 간격 & 뒷공간 역습", short: "간격", desc: "간격을 좁혀 막고, 뺏으면 뒷공간으로" },
  { k: "wide", label: "측면 넓히기", short: "측면", desc: "폭을 넓게 쓰고 크로스를 자주" },
];
export const HT_TACTICS = [
  { k: "hold", label: "그대로 유지", short: "유지", desc: "전반 흐름 그대로 간다" },
  { k: "push", label: "라인 올리고 총공세", short: "총공세", desc: "수비 라인을 올려 앞으로 밀어붙인다" },
  { k: "lock", label: "공 돌리며 잠그기", short: "잠그기", desc: "공을 돌리며 시간을 끌고, 상대에게 공을 덜 준다" },
  { k: "behind", label: "뒷공간 역습", short: "역습", desc: "내려앉아 버티다가, 뺏으면 한 번에 뒷공간으로" },
];
export const TACTIC_NAME = Object.fromEntries([...PRE_TACTICS, ...HT_TACTICS].map(t => [t.k, t.label]));
// 전술을 정했을 때 중계에 남는 한 줄 (경기 시작 / 후반 시작)
const TACTIC_LINE = {
  steady: "오늘은 감독님이 준비한 기본 전술로 간다.", press: "오늘은 앞에서부터 압박해 몰아치기로 했다.",
  compact: "오늘은 간격을 좁혀 버티다가, 뺏으면 뒷공간을 노린다.", wide: "오늘은 측면을 넓게 쓰기로 했다.",
  push: "후반은 라인을 올려 총공세로 간다.", lock: "후반은 공을 돌리면서 시간을 끌기로 했다.", behind: "후반은 내려서서 뒷공간 역습으로 간다.", hold: "후반은 전반 흐름 그대로 간다.",
};
// 발언권: 주장 완장, 또는 포지션 1순위 + 감독 신뢰 65, 또는 감독 신뢰 75
// (경기 전·하프타임 전술은 선발로 뛰는 경기에서만 열립니다)
export function tacticsVoice(state) {
  if (state.flags?.captain) return true;
  if ((state.relations?.coach ?? 0) >= 75) return true;
  return depthChart(state).rank === 1 && (state.relations?.coach ?? 0) >= 65;
}
function baseEffect(S, k) {
  if (k === "steady" || k === "hold") return;                                    // 기본·유지: 경기장 수치를 바꾸지 않음
  if (k === "press" || k === "push") { S.style.us = { ...S.style.us, press: true, counter: true }; S.attackP.us = Math.min(0.98, S.attackP.us + (k === "push" ? 0.06 : 0.05)); S.shootMul = { ...(S.shootMul || {}), us: (S.shootMul?.us ?? 1) * 1.05 }; }
  if (k === "compact") { S.style.us = { ...S.style.us, compact: true, counter: true }; S.attackP.them = S.attackP.them * 0.95; }
  if (k === "wide") { S.style.us = { ...S.style.us, cross: true, wide: true }; S.attackP.us = Math.min(0.98, S.attackP.us + 0.04); }
  if (k === "lock") { S.style.us = { ...S.style.us, keep: true, compact: true }; S.attackP.them = S.attackP.them * 0.92; }
  if (k === "behind") { S.style.us = { ...S.style.us, counter: true }; S.attackP.us = Math.min(0.98, S.attackP.us + 0.03); }
}
function endBaseTactic(m) {
  const S = m.sim, T = m.baseTactic; if (!T) return;
  S.style.us = T.keep; S.attackP = T.att; S.shootMul = T.sm || null;
  m.baseTactic = null;
}
// 전·후반 전술을 정합니다 (경기 전 / 하프타임 화면). auto: 화면 없이 자동 진행할 때(감독 신뢰 변화 없음)
export function setBaseTactic(state, m, k, { auto = false } = {}) {
  const S = m?.sim;
  if (!S || m.done) return null;
  if (m.tactic) endTactic(m);                          // 임시 지시를 먼저 걷어 내고 (베이스 상태로 돌아온 뒤)
  endBaseTactic(m);                                    // 앞서 깔아 둔 베이스도 원래대로
  m.baseTacticKey = k;
  if (k !== "steady" && k !== "hold") {
    m.baseTactic = { k, keep: { ...S.style.us }, att: { ...S.attackP }, sm: S.shootMul ? { ...S.shootMul } : null };
    baseEffect(S, k);
  }
  if (m.half2Pending) {                                 // 하프타임에 내가 건의한 후반 전술: 감독님의 정해진 하프타임 지시와 엇갈리므로 내 쪽으로 바꾼다
    m.htOrder = null;
    m.htNote = TACTIC_LINE[k] || null;
  }
  if (!auto && k === "steady" && state?.relations) state.relations.coach = clamp(state.relations.coach + 1, 0, 100);   // 감독님 뜻을 따름: 신뢰 소폭 상승
  return m.baseTacticKey;
}
// 화면 없이 경기를 굴릴 때(결과만 보기·다른 경기 자동 진행): 발언권이 있으면 감독님이 정한 전술로 시작합니다
function autoBaseTactic(state, m) {
  if (!m || m.baseTacticKey || m.status !== "start" || !tacticsVoice(state)) return;
  const key = styleOf(m.fx.opponent.name).key;
  const pickIt = { press: "compact", long: "press", counter: "press", keep: "press", cross: "compact", rough: "wide", ace: "compact", low: "wide" }[key] || "steady";
  setBaseTactic(state, m, pickIt, { auto: true });
}
// 경기 흐름 지시: up 몰아침(슈팅·공격 시작 늘림, 압박) / calm 공 돌리기(상대 공격 시작 줄임) / wide 측면 공격
// high 라인 올리기(압박형 움직임) / behind 뺏으면 뒷공간(역습형 움직임) / compact 간격 좁히기 (하프타임 지시)
function setTactic(m, k, dur = 15) {
  const S = m.sim;
  if (m.tactic) endTactic(m);
  m.tactic = { k, until: S.t + dur, keep: { ...S.style.us }, att: { ...S.attackP }, sm: S.shootMul ? { ...S.shootMul } : null };
  if (k === "up") { S.style.us = { ...S.style.us, press: true, counter: true }; S.attackP.us = Math.min(0.98, S.attackP.us + 0.06); S.shootMul = { ...(S.shootMul || {}), us: (S.shootMul?.us ?? 1) * 1.25 }; }
  if (k === "calm") { S.style.us = { ...S.style.us, keep: true }; S.attackP.them = S.attackP.them * 0.8; }
  if (k === "wide") { S.style.us = { ...S.style.us, cross: true, wide: true }; S.attackP.us = Math.min(0.98, S.attackP.us + 0.03); }
  if (k === "high") S.style.us = { ...S.style.us, press: true };
  if (k === "behind") S.style.us = { ...S.style.us, counter: true };
  if (k === "compact") S.style.us = { ...S.style.us, compact: true };
}
function endTactic(m) {
  const S = m.sim, T = m.tactic; if (!T) return;
  S.style.us = T.keep; S.attackP = T.att; if (T.sm) S.shootMul = T.sm; else S.shootMul = null;
  m.tactic = null;
}
function finishStaging(state, m) {
  const { sit, ctx, sv } = m.staging;
  m.staging = null;
  const S = m.sim;
  if (SCENES[sit.id]?.goalline) { const gk = gkOf(S, "us"); if (gk) gk.stun = 2.5; }     // 쓰러진 골키퍼는 잠깐 못 일어남
  m._sitPoss = sit.poss || "us";
  m._sitCat = ctx.cat || "";
  let noWing = false;
  if (SCENES[sit.id]?.scan) {                              // 흘려 보낼 동료: 선택지가 뜨는 순간 내 옆·뒤에 가장 가까운 동료 (멀면 흘려 보내기 선택지와 그 동료를 말하는 문장을 뺌)
    const M = meOf(S), w = M && nearestP(S, "us", M, p => !p.me && p.ri && p.pos !== "GK" && p.x <= M.x + 4);
    if (w) sv.wing = w.name;
    noWing = !w || Math.hypot(w.x - M.x, w.y - M.y) > 15;
  }
  if (SCENES[sit.id]?.even) {                              // 2 대 2: 선택지가 뜨는 순간 공 가진 상대에게 가장 가까운 다른 우리 선수가 {mate}
    const H = S.holder, M = meOf(S);
    if (H && M) { const w = nearestP(S, "us", H, p => !p.me && p.ri && p.pos !== "GK" && p.x < H.x - 1); if (w) sv.mate = w.name; }
  }
  if ((sit.poss || "us") === "us" && !SCENES[sit.id]?.down && !ctx.cat.includes(":") && sit.text.some(t => /\{opp[|}]/.test(t))) {   // 장면 문장의 {opp}: 선택지가 뜨는 순간 멀어졌으면 나에게 가장 가까운 상대로 ("센터백"이면 수비수 중에서)
    const M = meOf(S), cur = SP(m, sv.opp, "them"), cb = sit.text.some(t => /센터백/.test(t));
    if (M && (!cur || Math.hypot(cur.x - M.x, cur.y - M.y) > 9)) { const o = nearestP(S, "them", M, p => p.ri && p.pos !== "GK" && (!cb || p.pos === "DF")); if (o && Math.hypot(o.x - M.x, o.y - M.y) < 9) sv.opp = o.name; }
  }
  const list = sit.choices.filter(c => meets(state, c.requires) && !(noWing && /흘려/.test(c.label))).map(c => (c.requires ? { ...c, signature: true } : c));
  const sig = SIGNATURE[sit.id];
  if (sig && Object.entries(sig.requires).every(([k, v]) => getPath(state.player.stats, k) >= v)) list.push({ ...sig, signature: true });
  // 선택지 글자에 {mate} 같은 자리 표시가 남지 않게 (경기 장면 선택지는 따로 채우지 않으므로 안전장치)
  const lab = t => /\{/.test(t) ? fill(t, { mate: mateName(m), opp: oppName(m), gk: m.gk.us, ogk: m.gk.them }) : t;
  // 경기 상황에 따라 보이는 선택지 이름만 바뀜 (c.by[상황][0]). 엔진은 늘 원래 이름(c.label)을 읽으므로 화면 동작·타이밍은 그대로
  const ck = choiceMood(m);
  const choices = list.map(c => { const p = prob(state, m, c); return { label: lab(c.by?.[ck]?.[0] || c.label), p, signature: !!c.signature,
    level: p >= 0.65 ? "높음" : p >= 0.4 ? "보통" : "낮음", timing: timingOf(c), follow: !!(m.talk?.tag && choiceTag(c) === m.talk.tag) }; });
  const evIn = sec => S.ev.filter(e => e.t >= S.t - sec);
  const cornerOk = t => !/코너킥 뒤/.test(t) || ((evIn(15).some(e => (e.type === "out" || e.type === "restart") && e.kind === "corner") || ctx.cat.includes("corner"))
    && evIn(8).some(e => ["clear", "header"].includes(e.type) || (e.type === "shotEnd" && e.result === "block")));   // "코너킥 뒤 걷혀 나온 공"은 실제로 코너킥 뒤 걷어 냈을 때만
  const texts = sit.text.filter(t => (!noWing || !/\{wing/.test(t)) && cornerOk(t));
  m.pending = { sit, list, ck, vars: sv, text: fill(pickFresh("s:" + sit.id, texts.length ? texts : sit.text), sv), choices, ball: [S.ball.x, S.ball.y], ctx };
}

// 경기 시작 줄
function kickoffLines(state, m) {
  const out = [], L = (t, k = "info", extra = {}) => out.push({ t, k, minute: 0, ts: m.sim.t, ...extra });
  const intro = STYLE_INTRO[styleOf(m.fx.opponent.name).key];
  if (intro && !m.fx.elementary) L(`오늘 상대 · ${m.fx.opponent.name} — ${intro[0]}. ${intro[1]}`, "info");
  if (m.gkStyle?.them && GK_INTRO[m.gkStyle.them] && !m.fx.elementary) L(`상대 골키퍼 · ${m.gk.them} — ${GK_INTRO[m.gkStyle.them]}`, "info");   // §132
  L(say(LINES.kickoff, { us: m.fx.usName || TEAM_NAME }), "whistle");
  if (m.baseTacticKey && TACTIC_LINE[m.baseTacticKey]) L(TACTIC_LINE[m.baseTacticKey], "info");   // 감독님이 정한 오늘 전술 (§106)
  if (m.bond && m.status === "start") L(m.bond.line, "me");   // 예전 선택이 돌아오는 순간
  if (m.status !== "start") L(m.status === "bench" || m.status === "sub" ? "벤치에서 경기를 지켜본다. 언제 부를지 모른다." : (m.reason || "관중석에서 경기를 지켜본다."));
  if (m.restNote) L(m.restNote, "coach");
  if (m.nemesisOn && m.status !== "out") {                                           // 다른 학교 맞수와 만나는 날
    const met = (state.nemesis?.log || []).filter(x => x.name === m.nemesisOn).length;
    L(fill(met ? pick(["맞은편에 {n|이/가} 보인다. 눈이 마주쳤다. 서로 먼저 고개를 돌리지 않는다.", "{n}. 오늘도 상대 명단 맨 위에 그 이름이 있다.", "{n|이/가} 몸을 풀다 말고 이쪽을 본다. 이번이 {k}번째 맞대결이다."])
      : "상대 명단에 {n|이/가} 있다. 얘기로만 듣던 그 동갑내기다.", { n: m.nemesisOn, k: met + 1 }), "me");
  }
  if (m.detail && m.status === "start" && !state.flags.detailDebut) {               // 세부 포지션이 정해진 뒤 첫 선발
    state.flags.detailDebut = true;
    L(fill("{d|으로/로} 서는 첫 경기. 감독님이 정해 준 자리로 걸어가 섰다.", { d: m.detail.label }), "me");
  }
  if (m.star >= 1 && m.status === "start") L(fill(pick(ME_IN_PLAY.marked), { me: m.me }), "me-auto");
  if (m.status === "start" && isBirthdayWeek(state, turnInfo(state)))
    L(fill("생일 주간에 선발 출전한 {me}. 벤치에서 {a|이/가} 손가락으로 케이크 모양을 그려 보인다.", { me: m.me, a: staffOf(m, "assistant") }), "coach");
  if (state.flags.captain && m.status === "start") L(fill("주장 완장을 찬 {me|이/가} 상대 주장과 악수하고 동전 던지기에 나선다.", { me: m.me }), "me");
  if (state.player.number === 10 && m.grade === 3 && m.status === "start" && !state.flags.played10) {
    state.flags.played10 = true;
    L("등에 10번을 단 첫 경기. 관중석에서 엄마가 휴대폰을 높이 든다.", "me");
  }
  // 큰 부상 뒤 복귀전
  if (m.status === "start" && state.flags.returnTurn != null && m.turn - state.flags.returnTurn <= 3) {
    m.comeback = true; state.flags.returnTurn = null;
    L(fill("{me}의 복귀전. 벤치에서 {a|이/가} 엄지를 들어 보인다.", { me: m.me, a: staffOf(m, "assistant") }), "coach");
  }
  return out;
}

// ── 진행 ────────────────────────────
// 경기장을 조금씩 굴리며 중계 줄을 만듦. kind: "line" 계속 / "moment" 선택 대기 / "ht" 하프타임 / "ft" 종료
// m.record가 켜져 있으면 그사이 경기장 모습(frames)을 함께 돌려줌 (화면이 그대로 그림)
const CHUNK = 5;
// 경기 흐름 규칙 (§102): 내 선택 말고도 골·실점·슈팅에 흔들리고, 시간이 지나면 가운데로 돌아옴
// half: 반감기(시뮬레이션 초, 3초 ≈ 1분), goalUs/goalThem: 골·실점 한 번에 움직이는 양, shot: 내가 안 찬 슈팅 하나,
// fail/failBad: 내 선택 실패(보통/위험해짐), risk: 과감한 선택(diff ≥ 5) 실패 때 더 꺾이는 양(성공 때는 절반만큼 더 오름)
export const FLOW_RULE = { half: 45, goalUs: 0.35, goalThem: 0.55, shot: 0, fail: 0.25, failBad: 0.45, risk: 0.2, say: 0.45 };
// 흐름이 넘어가는 순간 해설 한 줄 (같은 쪽으로는 한 번만, 반대쪽으로 넘어가야 다시)
function flowSay(m, before, push) {
  const f = m.flow || 0, R = FLOW_RULE;
  if (f >= R.say && before < R.say && m._flowSaid !== 1) { m._flowSaid = 1; push(pick(FLOW.up)); }
  else if (f <= -R.say && before > -R.say && m._flowSaid !== -1) { m._flowSaid = -1; push(pick(FLOW.down)); }
}                                   // 한 번에 굴리는 시뮬레이션 시간(초)
export function next(state, m) {
  if (m.pending || m.done) return { kind: m.done ? "ft" : "moment", lines: [], frames: [] };
  if (m.so) return soNext(state, m);                 // 승부차기
  const S = m.sim;
  const lines = [];
  { const R = FLOW_RULE, before = m.flow || 0; let f = before;   // 경기 흐름: 지난 구간의 골·실점·슈팅과 시간
    f *= Math.pow(0.5, CHUNK / R.half);
    const ls = m._fs || m.score;                    // 저장했다 이어 하는 경기(예전 저장)는 지금 점수부터
    f += R.goalUs * Math.max(0, m.score[0] - ls[0]) - R.goalThem * Math.max(0, m.score[1] - ls[1]);
    m._fs = [...m.score];
    for (let i = m._evi ?? S.ev.length; i < S.ev.length; i++) { const e = S.ev[i]; if (e.type === "shot" && !e.me) f += e.team === "us" ? R.shot : -R.shot; }
    m._evi = S.ev.length;
    m.flow = clamp(f, -1, 1);
    flowSay(m, before, t => lines.push({ t, k: "stat", minute: m.minute, ts: S.t })); }
  S.flow = m.flow;
  if (m.record) S.rec = [];
  let cut = false;
  if (!m.started) { m.started = true; lines.push(...kickoffLines(state, m)); }
  // 경기 막판 블록 높이: 이기는 팀은 내려앉고, 지는 팀은 올라감
  { const [a, b] = m.score, late = m.minute >= 52;
    S.block.us = late && a > b ? "low" : late && a < b ? "high" : "mid";
    S.block.them = late && b > a ? "low" : late && b < a ? "high" : m.oppBlock;
    // 경기 국면 (CAL.gs 0이면 끔): 55분부터 1~2골 차면 앞선 팀은 잠그기, 뒤진 팀은 쫓아가기 (3골 차 넘게 벌어지면 승부가 기울어 그대로). 모양은 sim.js에서 4분에 걸쳐 바뀜
    const on = CAL.gs && m.minute >= 55 && Math.abs(a - b) <= 2, open = CAL.gs && m.minute >= 60 && a === b;   // 동점으로 60분을 넘기면 난타전
    setGameState(S, "us", on && a > b ? "lock" : on && a < b ? "chase" : open ? "open" : null);
    setGameState(S, "them", on && b > a ? "lock" : on && b < a ? "chase" : open ? "open" : null); }
  if (m.half2Pending) {
    m.half2Pending = false; cut = true;
    kickoffSetup(S, "them", true);
    lines.push({ t: say(LINES.secondHalf, {}), k: "whistle", minute: HALF, ts: S.t, half2: true });
    if (m.htOrder) { setTactic(m, m.htOrder, 45); lines.push({ t: HT_ORDER_LINE[m.htOrder], k: "info", minute: HALF, ts: S.t }); m.htOrder = null; }   // 하프타임 지시: 후반 처음 15분
    else if (m.htNote) { lines.push({ t: m.htNote, k: "info", minute: HALF, ts: S.t }); m.htNote = null; }   // 내가 건의한 후반 전술 (§106)
  }
  const t0 = S.t;
  let kind = "line";
  for (let guard = 0; guard < 2000; guard++) {
    const n0 = S.ev.length;
    simStep(S);
    m.minute = Math.min(LENGTH, minuteOf(S));
    for (let i = n0; i < S.ev.length; i++) lines.push(...narrate(state, m, S.ev[i]));
    if (S.t - m.lastT > 8 && S.phase === "play" && S.holder && S.holder.pos !== "GK" && !S.ball.fl && !S.script.length && !S.scur && !m.staging) lines.push(...holdLine(m));
    while (m.timed.length && m.timed[0].minute <= m.minute) lines.push(...timedEvent(state, m, m.timed.shift(), S.t));
    if (m.staging && (!m.onPitch || m.injured || m.subbedOff || !meOf(S))) {   // 장면 준비 중에 내가 다치거나 교체되면 장면 취소 (빈 대본으로 글만 남던 문제)
      m.staging = null; S.stage = null; S.pickOnly = null; S.bias = null;
      for (const p of S.P) if (p.ov?.stage) p.ov = null;
    }
    if (m.staging?.waitFn) {                                // 장면이 준비될 때까지 (굴러가는 공에 내가 먼저 닿을 때 등)
      if (m.staging.waitFn(S)) { m.staging.waitFn = null; finishStaging(state, m); kind = "moment"; break; }
      if (S.t > m.staging.waitUntil) { m.staging = null; S.pickOnly = null; for (const p of S.P) if (p.ov?.stage) p.ov = null; }   // 끝내 모양이 안 나오면 장면 없음 (문장과 다르게 보이지 않게)
      continue;
    }
    if (m.staging?.waitRecv) {                              // 동료 패스가 나에게 닿으면 장면 연출 시작
      const M = meOf(S);
      const want = m.staging.recvBy || M;
      if (m.staging.mustRecv && S.holder !== want && (S.t > m.staging.waitRecv || (!S.ball.fl && S.holder))) { m.staging = null; continue; }   // 긴 공을 상대가 먼저 따냈으면 장면 없음 (문장이 "받았다"고 말하므로)
      if (S.holder === want || S.t > m.staging.waitRecv) { m.staging.waitRecv = 0; stageStart(S, m.staging.hint); }
      continue;
    }
    if (m.staging) { if (!S.stage) { finishStaging(state, m); kind = "moment"; break; } continue; }
    if (m.tactic && S.t > m.tactic.until) endTactic(m);
    // 경기 막판 뒤지고 내가 공을 잡았을 때: 마지막 기회를 잡는 장면 (한 경기 한 번, §93)
    if (m.myPos !== "DF" && m.onPitch && !m.injured && !m.subbedOff && !m.used.fwLast && m.minute >= 62 && m.score[0] < m.score[1] && S.phase === "play" && !S.ball.fl && !S.script.length && !S.scur && !S.stage && playT(S) < (m.half === 1 ? HALF_T : 2 * HALF_T) - 7) {
      const M = meOf(S), sit = SITUATIONS.find(x => x.id === "fw_last");
      if (M && S.holder === M && sit && canSit(state, m, sit) && sceneDist(m, sit) <= 14) {
        m.used.fwLast = true;
        if (chance(0.6)) { m.momentQ.unshift(m.minute); m.want = null; startMoment(state, m, sit, { cat: "recv", poss: "us", holder: M }, lines, S.t); continue; }
      }
    }
    // 경기 막판 앞서고 내가 공을 잡았을 때: 코너 플래그 쪽으로 몰고 가 시간을 끄는 장면 (한 경기 한 번, §93)
    if (m.myPos !== "DF" && m.onPitch && !m.injured && !m.subbedOff && !m.used.fwCorner && m.minute >= 58 && m.score[0] > m.score[1] && S.phase === "play" && !S.ball.fl && !S.script.length && !S.scur && !S.stage && playT(S) < (m.half === 1 ? HALF_T : 2 * HALF_T) - 7) {
      const M = meOf(S), sit = SITUATIONS.find(x => x.id === "fw_corner_flag");
      if (M && S.holder === M && sit && canSit(state, m, sit) && sceneDist(m, sit) <= 11) {
        m.used.fwCorner = true;
        if (chance(0.5)) { m.momentQ.unshift(m.minute); m.want = null; startMoment(state, m, sit, { cat: "recv", poss: "us", holder: M }, lines, S.t); continue; }
      }
    }
    // 수비수: 우리 코너킥을 얻으면 (한 경기 한 번, 45%) 박스로 올라가는 장면. 내가 그 코너를 차는 날은 빼 (§107)
    if (m.myPos === "DF" && m.onPitch && meOf(S) && !m.injured && !m.subbedOff && !m.used.dfCorner && S.restart?.kind === "corner" && S.restart.team === "us" && S.restart.taker !== meOf(S) && !S.restart.hold && S.restart.ready && !S.script.length && !S.scur && playT(S) < (m.half === 1 ? HALF_T : 2 * HALF_T) - 7) {
      m.used.dfCorner = true;
      const sit = SITUATIONS.find(x => x.id === "df_corner_attack");
      if (sit && chance(0.45)) { m.momentQ.unshift(m.minute); m.want = null; startMoment(state, m, sit, { cat: "set:corner", poss: "us", set: S.restart }, lines, S.t); continue; }
    }
    // 빼앗은 공이 나에게 오면 바로 이어지는 장면 (2초 안에)
    if (m.chainSit && !S.script.length && !S.scur) {
      const Mc = meOf(S);
      if (S.t - m.chainSit.t > 9 || !m.onPitch || S.phase !== "play") m.chainSit = null;
      else if (Mc && S.holder === Mc && !S.ball.fl) {
        const sit = SITUATIONS.find(x => x.id === m.chainSit.id); m.chainSit = null;
        if (sit && playT(S) < (m.half === 1 ? HALF_T : 2 * HALF_T) - 7 && sceneDist(m, sit) <= 15) { m.momentQ.unshift(m.minute); startMoment(state, m, sit, { cat: "turn", poss: "us", holder: Mc }, lines, S.t); continue; }   // 이어지는 장면도 그 장면 자리(15m 안)에서만
      }
    }
    // 내 순간: 정해 둔 때가 되면 공이나 상황이 나에게 오기를 기다림 (그동안 동료들이 나를 더 찾음)
    const halfEnd = m.half === 1 ? HALF_T : 2 * HALF_T;
    // 드물게 오는 순간(세트피스, 막힌 슈팅에서 흘러나온 공)은 기다리지 않고 바로 잡음. 다음 장면 차례가 4분 안이면 앞당겨서 (페널티킥은 15분 안이면 늘)
    // (그 순간이 지나면 다시 오지 않으므로, 차례를 기다리거나 미리 고른 장면을 고집하면 이런 장면이 거의 안 나왔음)
    if (m.onPitch && !m.injured && !m.subbedOff && m.momentQ.length && m.minute >= m.momentQ[0] - (S.restart?.kind === "pk" ? 15 : CHANCE_LEAD) && S.t >= (m.nextOk || 0) && playT(S) < halfEnd - 7
      && !S.script.length && !S.scur && S.ev.length > n0 && S.ev.slice(n0).some(e => e.type === "setup" || e.type === "shotEnd")) {
      const ctx = momentCtx(state, m, S.ev.slice(n0));
      if (ctx && (ctx.rebound || ctx.cat.includes(":")) && (m.minute >= m.momentQ[0] || ctx.cat === "set:pk" || chance(CHANCE_PULL) && !(m.myPos === "DF" && ctx.cat === "set:corner"))
        && chance(ctx.rebound && ctx.poss === "them" ? CHANCE_DFREB : ctx.cat === "defset:corner" ? CHANCE_DFCORNER : 1)) {   // 상대 코너킥·우리 박스 혼전은 자주 생겨서 일부만 (다 잡으면 수비수 장면의 5%씩)
        const sit = pickSituation(state, m, ctx, ctx.rebound ? s => !!SCENES[s.id]?.after || SCENES[s.id]?.from === "loose" : null);
        if (sit) { m.want = null; startMoment(state, m, sit, ctx, lines, S.t); continue; }
      }
    }
    const due = m.onPitch && !m.injured && !m.subbedOff && m.momentQ.length && m.minute >= m.momentQ[0] && S.t >= (m.nextOk || 0)
      && playT(S) < halfEnd - 7;                                   // 휘슬 직전(2분 20초)에는 새 장면을 시작하지 않음 (크로스·침투처럼 긴 결과도 경기장에서 다 이어지도록)
    if (due && !S.script.length && !S.scur) {
      if (!m.want) { const w = wantSituation(state, m); m.want = w ? { sit: w, cat: sitCat(w), t0: m.minute } : null; }
      const mateLure = SCENES[m.want?.sit.id]?.lure && SCENES[m.want.sit.id].holder === "mate";   // 동료가 공을 끌고 가야 하는 장면: 공이 나에게 일찍 오지 않게
      S.bias = { me: mateLure ? 1 : 3, planPos: !mateLure && m.want && (m.want.sit.poss || "us") === "us" && m.want.sit.zone === "att" ? state.player.position : null,
        defSide: m.want?.sit.poss === "them",
        them: m.want?.sit.poss === "them" && m.minute - m.want.t0 >= 1.5,
        lure: SCENES[m.want?.sit.id]?.lure || null, lureTeam: m.want?.sit.poss === "them" ? "them" : "us", lureSide: !!SCENES[m.want?.sit.id]?.lureSide };   // 기다리는 장면 모양을 만드는 공격 패턴          // 내 수비 장면을 오래 기다리면 상대가 조금 더 적극적으로 올라옴
      let ctx = momentCtx(state, m, S.ev.slice(n0));
      // 미드필더: 공이 우리 진영 깊은 곳(x34 안)이면 중원으로 나올 때까지 기다림 (수비·뒤로 돌리기 장면만 나오지 않게). 5분 넘게 기다리면 허용
      const backlog = m.momentQ.length >= 2 && m.minute >= m.momentQ[1];        // 밀린 장면이 쌓였으면 깊은 곳에서도
      if (ctx && m.myPos === "MF" && !ctx.cat.includes(":") && S.ball.x < 34 && m.want && m.minute - m.want.t0 < 5 && m.minute < 63 && !backlog) ctx = null;
      let sit = null;
      if (m.dbgWant && m.want && ctx) { const id = m.want.sit.id, d = (m.wdbg ||= {})[id] ||= {}; const k = wantWhy(m, m.want, ctx); d[k] = (d[k] || 0) + 1; }   // 개발용: 기다리는 장면이 어디서 막히는지 (tools/dev/variety-audit.mjs WHY=1). 상황이 아예 없을 때는 세지 않음
      if (ctx && m.want && wantFits(m, m.want, ctx)) sit = m.want.sit;
      else if (ctx && (!m.want || m.minute - m.want.t0 >= wantPatience(m, m.want, ctx))) sit = pickSituation(state, m, ctx);   // 오래 안 맞으면 지금 상황에 맞는 장면으로
      if (sit) { m.want = null; startMoment(state, m, sit, ctx, lines, S.t); }
      else if (m.want?.cat.includes(":") && m.minute - m.want.t0 >= 1.5) makeSetPiece(m, m.want);
    } else if (S.bias && !due) S.bias = null;
    const end = m.half === 1 ? HALF_T : 2 * HALF_T;
    const busy = S.ball.fl || S.shot || S.script.length || S.scur || m.staging;
    if (playT(S) >= end && !busy) { kind = m.half === 1 ? "ht" : "ft"; break; }
    if (playT(S) >= end + (S.script.length || S.scur ? 20 : 6)) { kind = m.half === 1 ? "ht" : "ft"; flushScript(m, lines); break; }   // 안전장치: 끝나지 않은 장면 결과는 휘슬 전에 마저 적음
    if (S.t - t0 >= CHUNK && !m.staging && !S.scur) break;
  }
  const min = m.minute;
  const L = (t, k = "info", extra = {}) => lines.push({ t, k, minute: min, ts: S.t, ...extra });
  if (kind === "moment") { m.nextOk = S.t + (m.myPos === "MF" ? 1.5 : 3); }   // 미드필더는 선택 상황이 많아 간격을 짧게
  if (kind === "ht") {
    m.half = 2; m.half2Pending = true; m.minute = HALF;
    const [a, b] = m.score;
    const mood = a > b ? "winning" : a === b ? "drawing" : "losing";
    L(`전반 종료. ${m.fx.usName || TEAM_NAME} ${a} : ${b} ${m.fx.opponent.name}`, "whistle", { poss: null, htWhistle: true });
    L(statLine(m), "stat");
    const htSay = pick(m.fx.jn ? JN_TALK.team[mood] : HALFTIME_TALK[mood]);
    L(`${staffOf(m, "coach")}: "${htSay}"`, "coach");
    m.htOrder = HT_ORDER[htSay] || null;
    // 전반 내 경기 평가 → 라커룸에서 따로 하는 이야기. 전반이 많이 아쉬우면 교체
    if (m.status === "start" && m.onPitch && !m.injured) {
      const d1 = m.my.delta, dec = m.my.decisions, suc = m.my.successes;
      const poor = dec >= 2 && (d1 <= -0.35 || (suc === 0 && d1 < -0.1));
      const good = d1 >= 0.6 || m.my.goals > 0 || m.my.assists > 0;
      const rep = m.bench?.find(b => !m.lineup.some(l => l.name === b.name));
      const off = poor && rep && chance((m.fx.ko ? 0.35 : 0.6) * (m.star >= 1 ? 0.5 : 1));
      const md = off ? "off" : good ? "praise" : poor ? "scold" : "calm";
      const T = HT_TALK[md];
      m.htTalk = { mood: md, text: fill(pick(m.fx.jn ? JN_TALK.halftime[md] : T.text), { me: state.player.name.length === 3 ? state.player.name.slice(1) : state.player.name }), choices: T.choices };
      if (off) {
        m.onPitch = false; m.subbedOff = { minute: HALF };
        m.lineup.push({ name: rep.name, number: rep.number, pos: m.myPos });
        swapMe(m, rep, false);
        L(fill("교체: {me|이/가} 나오고 {r|이/가} 들어간다. 전반의 아쉬움을 안고 벤치로 걸어 나간다.", { me: m.me, r: rep.name }), "me-bad",
          { injuredOff: { name: rep.name, number: rep.number } });
      }
    }
  }
  if (kind === "ft") {
    m.minute = LENGTH;
    L(say(LINES.fulltime, {}), "whistle", { poss: null });
    L(statLine(m), "stat");
    if (m.fx.ko && m.score[0] === m.score[1]) { soStart(state, m, L); kind = "line"; }   // 토너먼트 무승부: 경기장에서 승부차기
    else m.done = true;
  }
  for (const l of lines) if (l.flow == null) l.flow = Math.round(m.flow * 100) / 100;   // 화면 흐름 막대: 그 줄이 나올 때의 흐름
  m.feed.push(...lines);
  const frames = m.record ? S.rec : [];
  if (m.record) S.rec = [];
  return { kind, lines, frames, cut };
}

// 전반·후반 종료 휘슬이 장면 결과보다 먼저 울릴 때: 남은 중계 문장을 휘슬 전에 내보내고 대본은 버림 (후반 킥오프 뒤에 나오지 않게)
function flushScript(m, lines) {
  const S = m.sim;
  for (const st of S.script) if (st.do === "emit") for (const l of st.lines) lines.push({ ...l, minute: Math.min(LENGTH, m.minute), ts: S.t });
  setScript(S, []);
  m.lastT = S.t;
}

// 점유율은 경기장에서 실제로 공을 가진 시간으로
function possShare(m) {
  const S = m.sim, a = S?.possT.us || 0, b = S?.possT.them || 0;
  return a + b > 1 ? Math.round(clamp(a / (a + b) * 100, 22, 78)) : 50;
}
export function statLine(m) {
  m.stats.poss = possShare(m);
  const u = m.stats.us, t = m.stats.them;
  return `점유율 ${m.stats.poss}% 대 ${100 - m.stats.poss}%, 슈팅 ${u.shots} 대 ${t.shots} (유효 ${u.on} 대 ${t.on}), 코너킥 ${u.corners} 대 ${t.corners}`;
}

// 능력치 조건 (장면·선택지가 열리는지)
function meets(state, req) {
  return !req || Object.entries(req).every(([k, v]) => getPath(state.player.stats, k) >= v);
}

const SETPIECE = /^set:(corner|cornerKick|fkKick|fkShot|pk|so)$/;   // 세트피스 (스로인 빼고, 승부차기 포함)
export function prob(state, m, c) {
  const p = state.player;
  let s = 0, w = 0;
  for (const [path, k] of Object.entries(c.stats)) { s += getPath(p.stats, path) * k; w += k; }
  s /= w;
  let x = 0.45 + (s - (m.theirs + c.diff)) / 70;
  x += (p.stats.mental.confidence - 50) / 350;
  x += conditionOf(p).match;                       // 컨디션 (피로 + 사기)
  // 후반이 될수록 체력이 낮거나 지친 선수는 무뎌짐
  // 교체 투입 선수는 경기 전체 시간이 아니라 들어온 뒤 실제로 뛴 시간으로만 잰다 (후반 50분에 들어간 선수는 65분이 되어도 15분치)
  const onFrom = m.status === "sub" ? Math.max(HALF, m.minIn || 0) : HALF;
  if (m.minute > onFrom) {
    const tired = Math.max(0, (p.condition.fatigue - 40) / 100) + Math.max(0, (60 - p.stats.phys.stamina) / 100);
    x -= tired * ((m.minute - onFrom) / HALF) * 0.15 * (hasTrait(p, "ironLungs") ? 0.4 : 1);
  }
  const big = m.fx.tournament || m.fx.comp === "hs";
  if (big && hasTrait(p, "bigGame")) x += 0.05;
  if (big && hasTrait(p, "timid")) x -= 0.06;
  if (big && hasTrait(p, "champion")) x += 0.03;
  if (m._sitPoss === "them" && hasTrait(p, "wall")) x += 0.05;
  if (big && hasTrait(p, "strongHeart")) x += 0.05;
  if (m.status === "sub" && hasTrait(p, "joker")) x += 0.06;                                  // 조커: 교체로 들어간 경기
  if (m._sitPoss === "them" && m.myPos === "MF" && hasTrait(p, "unsungHero")) x += 0.05;     // 언성 히어로: 끊는 장면
  if (SETPIECE.test(m._sitCat || "") && hasTrait(p, "setPiece")) x += 0.07;                  // 세트피스 장인
  if (hasTrait(p, "modelStudent") && (c.stats["mental.focus"] || 0) >= 0.3) x += 0.03;   // 모범생: 집중력 장면
  if (m.talk?.tag && choiceTag(c) === m.talk.tag) x += 0.04;
  if (m.prep && (!m.prep.tag || choiceTag(c) === m.prep.tag)) x += m.prep.bonus;   // 미팅에서 다짐한 대로
  if (m.htBuff && (!m.htBuff.tag || choiceTag(c) === m.htBuff.tag)) x += m.htBuff.bonus;   // 하프타임 이야기
  if (m.order && (!m.order.tag || choiceTag(c) === m.order.tag)) x += m.order.bonus;   // 감독님 지시대로 준비한 주
  if (m.bond) x += m.bond.bonus;                                                            // 예전에 쌓은 인연
  if (hasTrait(p, "clutch") && m.score[0] < m.score[1] && m.minute > HALF) x += 0.07;
  if (c.physical) x -= m.physGap;
  x += m.formSwing;
  // 안전한 선택(diff가 음수: 짧은 패스·자리 지키기·거리 두기)은 실력이 모자라도 웬만하면 됨 (쉬운 선택이 자주 끊겨 당황스럽지 않게)
  if (c.diff < 0) x = Math.max(x + -c.diff * 0.01, Math.min(0.88, 0.62 + -c.diff * 0.03));
  return clamp(x, 0.05, 0.95);
}

// ── 내 선택 처리 ────────────────────
// 성공·실패와 골 확률 계산은 예전과 같고, 결과는 경기장에서 실제로 일어나게 함(대본).
// 결과 문장 중 골·선방처럼 공이 도착해야 알 수 있는 줄은 경기장에서 그 순간이 왔을 때 나옴
// 결과 문장 → 경기장에서 보여 줄 슈팅 결과 (문장과 화면이 어긋나지 않게 문장 내용으로 정함)
// 선택지 문장(이름 + 결과 문장) → 경기장에서 할 패스 종류
// over: 수비 머리 위로 뒷공간 / through: 수비 사이·뒤로 땅볼 / switch: 반대편 측면으로 길게 / cross: 박스 안으로 띄움 / cut: 컷백
// head: 머리로 떨궈 줌 / lay: 가까운 동료에게 짧게. carry: 패스 전에 내가 몰고 감(드리블)
const PASS_RE = [
  ["cut", /컷백|뒤로 깔아/],
  ["cross", /크로스|감아 올린|박스 안으로 길게|박스 한가운데로|문전으로|롱 스로인|길게 던|박스 쪽으로 길게/],
  ["switch", /반대편|반대쪽|대각선|전환/],
  ["wide", /넓게 벌|측면으로 벌|측면의|측면으로 넓게/],
  ["over", /뒷공간|수비 뒤로|머리 위로|머리를 넘긴|길게|롱패스|한 번에/],
  ["through", /스루|찔러|찌른|찔렀|침투 패스|킬패스|사이로|틈|가르는|빈 공간으로|비운 자리로|빈 골문/],
  ["head", /머리로|헤더로|떨궈|떨궜/],
];
const CARRY_RE = /몰고|벗겨|벗기|돌아섰|돌아선다|치고|탈압박|턴|빙글|돌았|뛰었|지나쳤|헛다리|빠져나갔|건너뛰/;
export function playKind(label, tpl) {
  const t = `${label} ${tpl}`;
  const k = PASS_RE.find(([, re]) => re.test(t))?.[0] || "lay";
  const carry = CARRY_RE.test(t) && !/^(스루|크로스)/.test(label) && !/찔러 준다$|내준다$|벌린다$/.test(label);
  return { kind: k, carry };
}
// 내 슈팅 선택의 움직임: run 뒷공간 침투 / first 그 자리에서 바로 / drib 제치고 들어감 / carry 몰고 감
function shotMove(label, tpl) {
  const t = `${label} ${tpl}`;
  if (/침투|뒷공간|라인을 깨|뛰어들|니어로|뛰어 들어|빠져서 다시|컷백이 정확히|공이 정확히 온다|돌아온 공/.test(t)) return "run";
  if (/원터치|발리|바로 때|그대로 때|밀어 넣|논스톱|발을 갖다|방향만|헤더|머리|떨어지는 공|흘러나왔|발끝을 내밀|갖다 댔/.test(t)) return "first";
  if (/제친|제쳤|드리블|돌파|파고|헛다리|사포|돌아서|접|뚫고|벗겨|떼어|따돌|찢었|흔들/.test(t)) return "drib";
  return "carry";
}
// 패스 종류에 맞는 받을 동료 (경기장 자리 기준)
function pickReceiver(S, M, kind, avoid) {
  const team = "us", mates = S.P.filter(p => p.team === team && !p.me && p.ri && p.pos !== "GK" && p !== avoid);
  const ahead = mates.filter(p => p.x > M.x + 5);
  const by = (arr, f) => arr.slice().sort((a, b) => f(a) - f(b))[0] || null;
  if (kind === "over" || kind === "through") {
    const pool = ahead.filter(p => Math.abs(p.y - M.y) < 32);
    return by(pool.filter(p => p.pos === "FW"), p => -p.x) || by(pool, p => -p.x) || by(mates, p => -p.x);
  }
  // 반대편 전환: 반대쪽 측면에서 나와 비슷한 높이에 있는 가장 넓은 동료 (앞으로 한참 나가 있는 선수에게 길게 차는 건 전환이 아님)
  if (kind === "switch" || kind === "wide") {
    const sc = p => -Math.abs(p.y - 34) + Math.max(0, p.x - M.x - 6) * 0.9 + Math.max(0, M.x - p.x - 4) * 0.5;
    if (kind === "switch") {
      const opp = mates.filter(p => Math.sign(p.y - 34) !== Math.sign(M.y - 34) && Math.abs(p.y - M.y) >= 22 && p.x > M.x - 10 && p.x < M.x + 20);
      return by(opp, sc) || by(mates.filter(p => Math.abs(p.y - M.y) >= 18 && p.x > M.x - 12 && p.x < M.x + 24), sc) || by(mates, p => -Math.abs(p.y - M.y));
    }
    const side = mates.filter(p => Math.abs(p.y - M.y) >= 10 && Math.abs(p.y - 34) > 12 && p.x > M.x - 10 && p.x < M.x + 16);
    return by(side, p => Math.abs(p.x - M.x) * 0.6 - Math.abs(p.y - M.y) * 0.3) || by(mates.filter(p => Math.abs(p.y - M.y) >= 8 && p.x < M.x + 20), p => Math.abs(p.x - M.x)) || by(mates, p => Math.hypot(p.x - M.x, p.y - M.y));
  }
  if (kind === "cross" || kind === "cut") return by(mates.filter(p => p.pos === "FW"), p => Math.hypot(p.x - 94, p.y - 34)) || by(mates, p => Math.hypot(p.x - 94, p.y - 34));
  // lay / head: 가까운 동료 (앞이나 옆이면 더 좋음)
  return by(mates.filter(p => Math.hypot(p.x - M.x, p.y - M.y) < 24), p => Math.hypot(p.x - M.x, p.y - M.y) - (p.x > M.x ? 5 : 0) - (p.pos === "FW" ? 3 : 0)) || by(mates, p => Math.hypot(p.x - M.x, p.y - M.y));
}
// 선방 문장 → 골키퍼 동작 (잡음 catch / 쳐 냄 parry / 쳐 내서 코너킥 corner). 문장이 말하지 않으면 null(경기장이 정함)
function saveKindOf(t) {
  if (/코너/.test(t)) return "corner";
  if (PARRY_RE.test(t)) return rand() < 0.55 ? "parry" : "corner";
  if (CATCH_RE.test(t)) return "catch";
  return null;
}
// 결과 문장이 말하는 패스를 받을 동료 (경기장 대본과 같은 기준)
function passTarget(S, M, act, mate) {
  const nearMate = (pt, f = () => true) => nearestP(S, "us", pt, p => !p.me && p.ri && p.pos !== "GK" && f(p));
  if (act === "passGK") return gkOf(S, "us");
  // 측면으로 벌림: 옆으로 멀리 있는 동료. 앞으로 한참 나가 있는 선수(롱볼이 됨)는 빼고
  if (act === "passWide") return pickReceiver(S, M, "wide") || mate;
  // 반대편 전환: 반대쪽 측면, 나와 비슷한 높이 (앞으로 멀리 나간 선수 말고)
  if (act === "passSwitch") return pickReceiver(S, M, "switch") || mate;
  if (act === "passBack") return nearMate({ x: M.x - 12, y: M.y }, p => p.x < M.x - 2) || mate;
  return mate && mate !== M && !mate.me && Math.hypot(mate.x - M.x, mate.y - M.y) < 30 ? mate : nearMate(M);
}
// §132 결과 문장이 말하는 '어떻게' (경기장 궤적을 문장에 맞춤). 모르면 null (예전 궤적)
function missKindOf(t) {
  if (/크로스바를 (맞|때)/.test(t)) return "bar";
  if (/골대를 맞|골포스트를 맞|골대 안쪽|골대를 때/.test(t)) return "post";
  if (/크로스바 위|크로스바를 넘|골대 위로|골대를 (살짝 )?넘|하늘|관중석으로|위로 (크게 )?뜬|높이 떴/.test(t)) return "over";
  if (/옆 ?그물/.test(t)) return "side";
  if (/빗나|벗어|비껴|옆으로|한 뼘/.test(t)) return "near";
  if (/다리를 뻗|발을 뻗어 막|발로 막/.test(t)) return "feet";
  return null;
}
function shotResOf(t, fallback) {
  if (/골대를 맞|골포스트를 맞|골대 안쪽|크로스바를 (맞|때)|골대를 때/.test(t)) return "post";
  if (/빗나|벗어|넘어|옆으로|비껴|위로|관중석/.test(t)) return "wide";
  if (/벽에|수비 발|굴절|걷어 냈/.test(t)) return "block";
  if (/골키퍼|품으로|쳐 냈|막아|막혔|잡아 낸|선방|정면/.test(t)) return "save";
  return fallback;
}
export function resolve(state, m, ci, timing = null) {
  if (m.pending?.so) return soResolve(state, m, ci, timing);
  const pick = arr => fresh(m, arr);                 // 같은 경기에서 같은 결과 문장이 되풀이되지 않게
  const pd = m.pending;
  const c = pd.list[ci];
  const bonus = timing ? { perfect: 0.12, good: 0.06, miss: -0.04 }[timing] || 0 : 0;
  const p = clamp(pd.choices[ci].p + bonus, 0.03, 0.97);
  if (timing) m.my.timing.push(timing);
  if (pd.choices[ci].follow) m.my.followed++;
  const ok = rand() < p;
  const out = ok ? c.win : c.lose;
  const v = pd.vars;
  const min = m.minute;
  const pl = state.player;
  const S = m.sim, ts = S.t;
  // 상황 설명을 기록에 남겨야 나중에 읽어도 앞뒤가 이어짐
  const head = [{ t: pd.text, k: "me", minute: min, ts, fast: true },
                { t: `▶ ${pd.choices[ci].label}${timing ? ` ${{ perfect: "(완벽한 타이밍!)", good: "(좋은 타이밍)", miss: "(타이밍이 어긋났다)" }[timing]}` : ""}`, k: "me", minute: min, ts }];
  // 결과 문장은 경기장에서 그 동작이 끝나는 순간에 나옴 (대본 안에 넣음, scriptFor). 문장 틀은 동작을 고르는 데도 씀
  // 상황 이름으로 보였던 선택지가 성공하면 그 상황의 한마디를 앞에 붙임 (c.by[상황][1]. 동작을 정하는 정규식에 걸리지 않는 말만, add-texts.mjs가 확인)
  const pre = ok && pd.ck && c.by?.[pd.ck]?.[1];
  // 앞말을 붙일 땐 첫 문장에만 (둘째 문장부터는 앞에 "서두르지 않았다" 같은 말이 붙어 있어 앞말과 부딪칠 수 있음)
  const outTpl = pre ? pre + " " + c.winText[0] : pickFresh(`r:${pd.sit.id}:${ci}:${ok ? 1 : 0}`, ok ? c.winText : c.loseText);
  { const a0 = (pd.sit.poss || "us") === "us" && /\{mate/.test(outTpl) ? actOf(outTpl, out, "us") : null;
    if (["passNear", "passWide", "passSwitch", "passBack"].includes(a0)) { const M0 = meOf(S), t = M0 && passTarget(S, M0, a0, SP(m, v.mate, "us")); if (t && !t.me && t.pos !== "GK") v.mate = t.name; } }
  // 패스 선택: 문장이 말하는 패스 종류에 맞는 동료가 받음 (문장의 {mate}도 그 동료)
  pd.play = null;
  if ((pd.sit.poss || "us") === "us" || ["keyPass", "assist", "killPass"].includes(ok ? c.win : c.lose)) {
    const pk = playKind(c.label, outTpl), M0 = meOf(S);
    pd.play = pk;
    if (M0 && ["assist", "keyPass", "killPass", "turnover", "danger"].includes(out) && !(pd.ctx?.cat || "").startsWith("set:corner") && !(pd.ctx?.cat || "").startsWith("set:cornerKick")) {
      const skip = /거치지 않고/.test(outTpl) ? SP(m, v.mate, "us") : null;
      const rcv = pickReceiver(S, M0, pk.kind, skip);
      if (rcv) { pd.recv = rcv; if (!skip && /\{mate/.test(outTpl)) v.mate = rcv.name; }
    }
  }
  const outLines = [{ t: fill(outTpl, v), k: ok ? "me-good" : "me-bad", minute: min, ts }];
  // 결과 문장이 두 번째 상대({opp2})가 공을 받는다고 말하면: 그 선수가 받아 때림 (득점 기록·경기장 모두 그 선수)
  if (v.opp2 && /\{opp2[|}]/.test(outTpl) && ["danger", "keep", "turnover"].includes(out)) { v.oppHolder = v.opp; v.opp = v.opp2; }
  const scSit = SCENES[pd.sit.id] || {};
  if (ok && c.trust) state.relations.coach = clamp(state.relations.coach + c.trust, 0, 100);   // 매너 있는 선택: 감독님 신뢰
  if (ok && pd.choices[ci].follow) outLines.push({ t: fill("{c|이/가} 벤치에서 주먹을 쥔다. 경기 전 지시 그대로다.", { c: staffOf(m, m.talk.who) }), k: "coach", minute: min, ts });

  const main = Object.entries(c.stats).sort((a, b) => b[1] - a[1])[0][0];
  m.my.decisions++; if (ok) m.my.successes++;
  if (ok && /^set:(corner|cornerKick|fkKick|fkShot|pk)$/.test(pd.ctx?.cat || "") && (pd.sit.poss || "us") === "us") m.my.setOk = (m.my.setOk || 0) + 1;
  m.my.log.push({ sit: pd.sit.id, label: c.label, ok, out, stat: main, value: getPath(pl.stats, main), level: pd.choices[ci].level, minute: min, signature: !!c.signature,
    diff: c.diff ?? 0, sc: Math.sign(m.score[0] - m.score[1]), auto: !!(m.autoAll || m.autoNext),
    nb: pd.list.filter(x => (x.diff ?? 0) >= 5).length, ns: pd.list.filter(x => (x.diff ?? 0) <= -4).length, no: pd.list.length });   // diff·sc·auto: 선택 성향 기록용
  m.autoNext = false;
  m.my.delta += OUTCOMES[out].rating * (m.myPos === "MF" ? CAL.mfk : 1);      // 미드필더는 선택이 많은 만큼 하나하나의 몫을 조금 줄여 평점 수준을 맞춤
  if (pd.sit.id === "penalty" && out === "miss") { m.stats.us.shots++; m.stats.us.on++; }
  else if (out === "miss" && isShotChoice(c) && !CLEAR_FIRST.test(outTpl)) m.stats.us.shots++;   // 빗나간 슈팅도 슈팅 수에

  const tail = [];
  let R = null;
  const L = (t, k, extra = {}) => tail.push({ t, k, ...extra });
  const finish = (stat, goalTxt, saveTxt, wideTxt, kind = "shot") => {
    m.stats.us.shots++;
    const q = clamp(0.035 + CAL.fin + (stat - (m.theirs + 4)) / 120 + (pl.stats.mental.confidence - 50) / 400 + conditionOf(pl).match * 0.6
      + (hasTrait(pl, "finisher") ? 0.04 : 0), 0.04, 0.36 + CAL.fin) * gkMul(m.gkStyle?.them, { head: kind === "head", chip: out === "chip", long: kind === "long" });   // §132 상대 골키퍼 성향
    if (rand() < q) {
      m.stats.us.on++; m.score[0]++; m.my.goals++; m.my.delta += 0.75;
      m.goalsLog.push({ team: "us", name: pl.name, minute: min, me: true });
      L(fill(pick(goalTxt), v), "goal-me", { score: [...m.score] });
      tail.push(goalNote(m, "us", min));
      R = { who: "me", res: "goal", kind };
    } else {
      const saved = rand() < 0.6;
      const t = pick(saved ? saveTxt : wideTxt);
      L(fill(t, v), "me");
      R = { who: "me", res: shotResOf(t, saved ? "save" : "wide"), kind, save: saveKindOf(t), miss: missKindOf(t) };
      if (R.res === "save") m.stats.us.on++;                       // 유효 슈팅은 골키퍼가 막은 것만
    }
  };
  const teammateFinish = (q, goalTxt = LINES.assistGoal, missTxt = LINES.assistMiss, credit = true, kind = "shot") => {
    m.stats.us.shots++;
    if (credit && hasTrait(pl, "playmaker")) q += 0.06;
    q *= gkMul(m.gkStyle?.them, { head: kind === "head", long: kind === "long" });   // §132
    if (rand() < q) {
      m.stats.us.on++; m.score[0]++;
      if (credit) { m.my.assists++; m.my.delta += 0.6; }
      m.goalsLog.push({ team: "us", name: v.mate, minute: min, assist: credit ? pl.name : null, myAssist: credit });
      L(fill(pick(goalTxt), v), "goal-us", { score: [...m.score] });
      tail.push(goalNote(m, "us", min));
      R = { who: "mate", res: "goal", kind };
    } else {
      const t = pick(missTxt);
      L(fill(t, v), "us");
      R = { who: "mate", res: shotResOf(t, "save"), kind, save: saveKindOf(t), miss: missKindOf(t) };
    }
  };
  const concede = (q, txtGoal, txtSave) => {
    if (out !== "pkAgainst") q *= gkMul(m.gkStyle?.us, {});   // §132 우리 골키퍼 성향 (기본 배율만)
    if (rand() < q) {
      m.stats.them.shots++; m.stats.them.on++; m.score[1]++; m.my.delta -= 0.25;
      m.goalsLog.push({ team: "them", name: v.opp, minute: min, myFault: true });
      L(fill(pick(txtGoal), v), "goal-them", { score: [...m.score] });
      tail.push(goalNote(m, "them", min));
      R = { who: "opp", res: "goal" };
    } else if (txtSave) {
      m.stats.them.shots++;
      const saver = nearestP(m.sim, "us", m.sim.ball, p => !p.me && p.ri && p.pos !== "GK");   // 실제로 공 가까이 있던 동료가 걷어 냄
      const t = pick(txtSave);
      L(fill(t, { ...v, mate: saver?.name || mateName(m, ["DF"]) }), "them");
      R = { who: "opp", res: shotResOf(t, "save"), save: saveKindOf(t), miss: missKindOf(t) };
    }
  };

  const arriveB = SCENES[pd.sit.id]?.arrive ? 16 : 0;                                // 늦게 뛰어든 2선 침투는 수비가 놓친 좋은 기회 (컷백·흘러나온 공)
  const wingB = m.detail?.group === "winger" && ["wing_isolation", "skill_wing"].includes(pd.sit.id) ? 12 : 0;   // 윙어가 안으로 접고 들어가 때리는 슈팅 (자기 자리의 무기)
  if (out === "shot") finish(pl.stats.tech.shoot + arriveB + wingB, LINES.myShotGoal, LINES.myShotSaved, LINES.myShotWide);
  if (out === "chip") finish(pl.stats.tech.shoot + 8, LINES.myChipGoal, LINES.myChipMiss, LINES.myChipMiss);
  if (out === "head") finish(pl.stats.phys.jump * 0.6 + pl.stats.tech.shoot * 0.4 + arriveB * 0.6, LINES.myHeadGoal, LINES.myHeadMiss, LINES.myHeadMiss, "head");
  // 우리 진영 깊은 곳에서 나온 결정적 패스: 받은 동료가 한 번 더 앞으로 연결하고 공격수가 마무리 (혼자 60m를 몰고 가지 않게)
  if (["assist", "keyPass", "killPass"].includes(out) && pd.recv) {
    v.mate = pd.recv.name;                                                          // 마무리하는 동료 = 실제로 공을 받는 동료
    // 짧게 내준 공이 우리 진영 깊은 곳이면: 받은 동료가 한 번 더 앞으로 찔러 공격수가 마무리
    if (["lay", "head"].includes(pd.play?.kind) && pd.ball[0] < 62) {
      const fin = nearestP(S, "us", { x: 92, y: 34 }, p => !p.me && p.ri && p.pos === "FW" && p !== pd.recv);
      if (fin && fin.x > pd.recv.x + 8) { pd.relay = pd.recv; v.mate = fin.name; }
    }
  } else if (["assist", "keyPass", "killPass"].includes(out) && pd.ball[0] < 62) {
    const partner = SP(m, v.mate, "us");
    const fin = nearestP(S, "us", { x: 92, y: 34 }, p => !p.me && p.ri && p.pos === "FW" && p !== partner);
    if (partner && fin && fin.x > partner.x + 8) { pd.relay = partner; v.mate = fin.name; }
  }
  if (out === "assist") teammateFinish(0.35);
  if (out === "keyPass") teammateFinish(0.18);
  if (out === "killPass") teammateFinish(0.5);
  if (out === "tapIn") finish(pl.stats.tech.shoot + 20, LINES.tapGoal, LINES.myShotSaved, LINES.myShotWide);
  if (out === "pk") {
    m.stats.us.shots++; m.stats.us.on++; m.score[0]++; m.my.goals++; m.my.delta += 0.6;
    m.goalsLog.push({ team: "us", name: pl.name, minute: min, me: true });
    L(fill(pick(LINES.pkGoal), v), "goal-me", { score: [...m.score] });
    tail.push(goalNote(m, "us", min));
    R = { who: "me", res: "goal", kind: "pk" };
  }
  if (out === "matePk") teammateFinish(0.72, LINES.matePkGoal, LINES.matePkMiss, false, "pk");
  if (out === "setPiece") {
    // 골문과 먼 곳에서 얻은 프리킥은 직접 차지 않고 박스 안으로 길게 올림 (공격 3분의 1 밖에서는 슛하지 않음)
    const [bx, by] = pd.ball, deep = !(pd.ctx?.cat || "").startsWith("set:") && (bx < 72 || Math.abs(by - 34) >= 18);
    if (deep && bx < 52) R = { far: true };                // 우리 진영 반칙: 슈팅 없이 프리킥으로 다시 시작 (짧게 이어 감)
    const tgt = deep && !R ? nearestP(S, "us", { x: 93, y: 34 }, p => !p.me && p.ri && p.pos === "FW") || nearestP(S, "us", { x: 93, y: 34 }, p => !p.me && p.ri) : null;
    if (R?.far) { /* 다시 시작만 */ }
    else if (tgt) { v.mate = tgt.name; teammateFinish(0.12, LINES.fkCrossGoal, LINES.fkCrossMiss, false, "head"); R.cross = true; }
    else teammateFinish(0.16, LINES.fkGoal, LINES.fkMiss, false, "fk");
  }
  if (out === "longShot") finish(pl.stats.tech.shoot - 14 + arriveB * 0.6, LINES.myLongGoal, LINES.myLongSaved, LINES.myLongWide, "long");
  if (out === "acro") finish((pl.stats.phys.jump + pl.stats.phys.agility + pl.stats.tech.shoot) / 3 + 2, LINES.acroGoal, LINES.acroMiss, LINES.acroMiss, "head");
  if (out === "card") m.stats.us.cards++;
  if (out === "decoy" && scSit.screen) teammateFinish(0.3, SCREEN_GOAL, SCREEN_MISS, false, "long");   // 골키퍼 시야를 가린 사이 동료의 중거리 슈팅
  else if (out === "decoy" && scSit.dummy) { v.mate = v.wing || v.mate; teammateFinish(0.34, ["{mate|이/가} 그대로 밀어 넣었다! 골!", "흘려보낸 공을 {mate|이/가} 마무리! 골!"], LINES.assistMiss, false); }   // 흘려 보낸 공을 뒤에서 뛰어든 동료가
  else if (out === "decoy") teammateFinish(0.3, ["{mate|이/가} 빈 공간에서 마무리한다! 골!", "내가 비운 자리로 {mate|이/가} 뛰어들었다! 골!"], LINES.assistMiss, false);   // 도움은 아니지만 공간을 만든 몫
  // 골키퍼 앞 장면: 동료의 슈팅을 골키퍼가 잡거나(시야를 못 가렸을 때·흘러나온 공을 노렸는데 잡았을 때) 쳐 냄(흘러나온 공을 내가)
  if (scSit.screen && (out === "miss" && !/방향/.test(c.label) || out === "shot" && /쳐 낼/.test(c.label))) {
    if (!(out === "miss" && isShotChoice(c) && !CLEAR_FIRST.test(outTpl))) m.stats.us.shots++;   // 위에서 '빗나간 슈팅'으로 이미 센 경우는 한 번만 ("쳐 낼 공을 노린다" 실패: 동료 슈팅 한 번)
    m.stats.us.on++;
    if (out === "miss") R = { who: "mate", res: "save", kind: "long", save: "catch" };
  }
  if (out === "pkAgainst") concede(0.74, LINES.pkAgainstGoal, LINES.pkAgainstSave);
  // 공이 라인 밖으로 나간 결과 문장이면 그 자리에서 바로 실점하지 않음 (경기장에서는 다시 시작부터)
  const wentOut = /^out/.test(actOf(outTpl, out, pd.sit.poss || "us") || "");
  if (out === "turnover" && !wentOut) concede(0.1, pd.sit.poss === "them" ? LINES.leakGoal : LINES.turnoverGoal, null);
  if (out === "danger" && !wentOut) concede(0.38, LINES.dangerGoal, SCENES[pd.sit.id]?.goalline ? GOALLINE_SAVE : LINES.dangerSave);   // 골키퍼가 쓰러진 장면은 골키퍼 선방 문장 없이
  if (out === "pk" || out === "miss") { /* pk는 위에서, miss는 대본에서 */ }
  if (out === "miss" && pd.sit.id === "penalty") R = { who: "me", res: "save", kind: "pk" };

  // 경기 흐름: 내 선택이 통하면 우리 쪽으로, 막히면 상대 쪽으로 (흐름을 탄 팀이 더 잘 넣음)
  const big = ["shot", "chip", "head", "tapIn", "pk", "longShot", "acro", "win", "killPass", "assist"].includes(out);
  const bad = ["danger", "turnover", "pkAgainst", "card"].includes(out);
  const before = m.flow || 0;
  { const R = FLOW_RULE, d = c.diff ?? 0, rk = d >= 5 ? (ok ? R.risk / 2 : -R.risk) : 0;   // 과감한 선택은 흐름도 크게 흔듦
    m.flow = clamp(before * 0.7 + (ok ? (big ? 0.32 : 0.2) : (bad ? -R.failBad : -R.fail)) + rk, -1, 1); }
  flowSay(m, before, t => L(t, "stat"));

  // 경기 흐름 정하기 (미드필더): 성공하면 5분쯤(시뮬레이션 15초) 팀 움직임이 바뀜
  if (c.tactic && ok) setTactic(m, c.tactic);
  // 빼앗자마자 이어지는 장면: 미드필더는 역습 판단, 수비수는 뒤에서 한 번에 (공이 실제로 나에게 오면)
  m.chainSit = null;
  if (ok && (pd.sit.poss || "us") === "them" && out === "win" && chance(m.myPos === "MF" ? 0.7 : m.myPos === "DF" ? 0.25 : 0)) m.chainSit = { id: chainFor(m), t: S.t };
  if ((pd.sit.poss || "us") === "them" && ["win", "keep"].includes(out)) S.noFoulUntil = S.t + 8;   // 막아 낸 직전 장면 뒤 바로 반칙이 나와 문장과 엇갈리지 않게
  setScript(S, scriptFor(state, m, pd, c, out, R, tail, outLines, outTpl));
  m.pending = null;
  m.feed.push(...head);
  return { ok, outcome: out, lines: head, outText: outLines[0].t, outTpl, act: m._lastAct };
}
const SCREEN_GOAL = ["골키퍼가 공을 늦게 봤다! {mate}의 중거리 슈팅이 그대로 골망으로! 골!", "{ogk|이/가} 한 발도 못 움직였다! {mate}의 슈팅이 골문 구석에 꽂힌다! 골!"];
const SCREEN_MISS = ["{ogk|이/가} 늦게 봤지만 몸을 날려 쳐 냈다!", "{mate}의 슈팅이 골대를 살짝 벗어난다."];
const CLEAR_FIRST = /(수비|상대|\}|가|이) (한 발 )?먼저 (머리로 )?걷어|뛰쳐나와 먼저 걷어/;   // 슈팅 전에 상대가 먼저 걷어 낸 결과 (슈팅 없음)
const GOALLINE_SAVE = ["골대를 맞고 나왔다! 살았다!", "공이 골대 옆으로 비껴 나간다. 가슴을 쓸어내린다."];
const isShotChoice = c => (c.stats["tech.shoot"] || 0) >= 0.5 || ["shot", "chip", "head", "tapIn", "longShot", "acro", "pk"].includes(c.win);

// 결과 문장 → 경기장에서 할 동작 (문장이 말한 대로 바둑알이 움직이게)
// 우리 공 장면: keep(지킴) / turnover·danger(잃음). 상대 공 장면: win(막음) / keep(못 막음)
function actOf(tpl, out, poss) {
  const t = tpl || "";
  if (/오프사이드/.test(t)) return "offside";
  if (poss === "us") {
    if (out === "keep") {
      if (/(컷백|패스|크로스)이? ?(이|가) [^.]*(발에 걸렸|끊)/.test(t)) return "cut";            // 동료가 나에게 주던 공이 막힘 (그대로 공은 상대에게)
      if (/흘려 ?보냈/.test(t)) return "dummy";                                          // 받지 않고 흘려 보냄: 공이 내 옆을 지나 동료에게
      if (/스로인을 얻었다/.test(t)) return "throwUs";
      if (/밖으로 찼|터치라인 밖으로|밖으로 걷어/.test(t)) return /돌려준다/.test(t) ? "outReturn" : "outThem";
      if (/\{gk\}에게|골키퍼에게|골키퍼를 거쳐/.test(t)) return "passGK";
      if (/반대편|반대쪽|전환/.test(t)) return "passSwitch";
      if (/측면|넓게|벌렸/.test(t)) return "passWide";
      if (/뒤로|수비에게/.test(t)) return "passBack";
      if (/내줬|내준다|연결|이었|원터치|주고|돌려줬|옆으로|줬다|돌리며/.test(t)) return "passNear";
      if (/흘러갔|흘렀|다른 곳으로/.test(t)) return "none";
      return "hold";
    }
    if (out === "turnover" || out === "danger") {
      if (/라인 밖|라인을 넘|멀리 날아|너무 멀리/.test(t)) return "outLoss";
      if (/킥이 짧/.test(t)) return "cut";
      if (/골키퍼|\{ogk|품으로|덮친다|안았다/.test(t)) return "gkLoss";
      if (/끊|가로채|걸렸|걸린|읽고|그대로 갔|막혔|막아섰|다리에 맞|발에 맞았|패스가 짧았|패스가 약했|떨군 공을|돌아온 패스|가로챈|공이 짧았|패스가 휘었/.test(t)) return "cut";
      if (/걷어|받아 냈/.test(t)) return "oppClear";
      return "steal";
    }
    return null;
  }
  // 상대 공 장면
  if (out === "win") {
    if (/골라인을 넘었다/.test(t)) return "shieldOut";                                 // 몸으로 막아 공이 우리 골라인을 넘음 (우리 골킥)
    if (/(깔아 준|내준) 공을|주려던 패스/.test(t)) return "oppPassCut";                  // 상대가 다른 상대에게 주는 패스를 내가 끊음
    if (/경고를 받|오히려 경고/.test(t)) return "foulThem";
    if (/몸에 맞고|허벅지에 맞고|가슴으로 받아 냈/.test(t)) return "blockShot";
    if (/우리 스로인/.test(t)) return "outThrowUs";
    if (/골라인 밖/.test(t)) return "outGoalUs";
    if (/관중석|라인을 넘|터치라인 밖/.test(t)) return "outThem";
    if (/\{gk[|}]/.test(t) && /잡|걷어|안|덮쳤|덮친/.test(t)) return "gkUs";
    if (/빼앗|우리 공|내 것|찾아왔|빼냈|주웠|내 발에 걸렸|끊어 냈|먼저 끊었|가로채|가슴으로 받아/.test(t)) return "steal";
    if (/걷어|차 냈|날아간|튀어 ?나간|쳐 냈|공을 툭|흐른다|흘렀|아무도 없는 곳|떨어진다|발끝보다 먼저/.test(t)) return "clear";
    if (/뒤로 돌린|옆으로 돌린|돌린다/.test(t)) return "oppBack";
    return "contain";
  }
  if (out === "danger" || out === "pkAgainst") return out === "danger" ? "oppAttack" : null;
  if (out === "keep" || out === "turnover") {                                    // 상대 공 장면의 '못 막음'(keep·turnover): 상대가 실제로 앞으로·옆으로 연결
    if (/크로스를 허용|크로스가 올라|크로스를 올/.test(t)) return "oppCross";
    if (/휘슬/.test(t)) return "foulUs";
    if (/\{gk\}의 가슴|안겼다/.test(t)) return "toOurGK";
    if (/\{ogk[|}]/.test(t) && /돌린|침착하게 반대/.test(t)) return "oppToGK";
    if (/길게 찬다|길게 차 낸|길게 걷어|먼저 걷어|먼저 찼/.test(t)) return /동료가 따냈다/.test(t) ? "oppLongLost" : "oppLong";
    if (/골키퍼에게 돌린/.test(t)) return "oppToGK";
    if (/터치라인 밖으로 차 냈/.test(t)) return "oppOutThrowUs";
    if (/벗겨 냈|빠져나간/.test(t)) return "beat";
    if (/앞으로|찔렀/.test(t)) return "oppForward";
    if (/반대편|반대쪽/.test(t) && /넘겼|돌렸|돌린다|바꿨|바꾼다|전환/.test(t)) return "oppSwitch";
    if (/넘겼|돌렸|돌린다|공을 돌린/.test(t)) return "oppSide";
    if (/걷어 냈/.test(t)) return "clearMate";
    return "contain";
  }
  return null;
}

// 선택 결과 → 경기장 대본
function scriptFor(state, m, pd, c, out, R, tail, outLines = [], outTpl = "") {
  const steps = scriptSteps(state, m, pd, c, out, R, tail, outTpl);
  // 결과 문장은 핵심 동작(main) 바로 뒤에. 없으면 맨 앞
  const i = steps.findIndex(x => x.main);
  steps.splice(i >= 0 ? i + 1 : 0, 0, { do: "emit", lines: outLines });
  return steps;
}
function scriptSteps(state, m, pd, c, out, R, tail, outTpl) {
  const S = m.sim, M = meOf(S);
  const ctx = pd.ctx || { cat: "recv", poss: pd.sit.poss || "us" };
  const v = pd.vars;
  const steps = [];
  const scSit = SCENES[pd.sit.id] || {};
  const emit = { do: "emit", lines: tail };
  m._lastAct = null;
  if (!M) return [emit, { do: "release" }];
  const mate = (v.mate && SP(m, v.mate, "us")) || nearestP(S, "us", S.ball, p => !p.me && p.ri);
  const opp = (v.opp && SP(m, v.opp, "them")) || nearestP(S, "them", M, p => p.ri);
  let holder = S.holder;
  // 세트피스: 경기 재개 자리부터
  const setKind = { "set:corner": "corner", "set:cornerKick": "corner", "set:fkShot": "fk", "set:fkKick": "fk", "set:pk": "pk", "set:throw": "throw", "defset:corner": "corner", "defset:throw": "throw" }[ctx.cat];
  if (setKind) {
    const team = ctx.poss, set = ctx.set;
    let taker = set?.taker || (team === "us" ? mate : opp);
    if (["set:cornerKick", "set:fkShot", "set:fkKick", "set:pk", "set:throw"].includes(ctx.cat)) taker = M;
    if (out === "matePk" || out === "setPiece") taker = mate;                       // 동료에게 맡김
    const spot = set?.spot || (set && set.x != null ? [set.x, set.y] : [S.ball.x, S.ball.y]);   // 아직 공을 내려놓기 전이면 재개 자리로
    steps.push({ do: "restart", kind: setKind, team, x: spot[0], y: spot[1], taker, delay: 0.7, main: !["set:corner", "defset:corner", "defset:throw"].includes(ctx.cat) });
    holder = taker;
    if (ctx.cat === "set:corner" && /짧게 받|박스 바깥에서 빼 주는/.test(c.label)) {   // 짧은 코너킥을 받으러 나감 / 박스 바깥에서 땅볼을 기다림
      const cy = spot[1] < 34 ? -1 : 1, edge = /박스 바깥/.test(c.label);
      const tp = edge ? [85, 34 - cy * 4] : [clamp(spot[0] - 4, 96, 102), clamp(spot[1] - cy * 7, 4, 64)];
      { const r = steps.findLast(x => x.do === "restart"); (r.runs ||= []).push([M, tp[0], tp[1]]); }   // 공을 내려놓는 동안 미리 뜀
      steps.push({ do: "waitNear", p: M, x: tp[0], y: tp[1], r: 2.5, max: 3.5, hold: taker });
      steps.push({ do: "pass", from: taker, to: M, tp, kind: "ground", main: true }); holder = M;
    } else if (ctx.cat === "set:corner") {
      const cy = spot[1] < 34 ? -1 : 1, near = /니어/.test(c.label), far = /먼 쪽/.test(c.label);
      const tp = near ? [101, 34 + cy * 3.5] : far ? [97.5, 34 - cy * 5] : M.x < 88 ? [94, 34 - cy * 2] : [M.x, M.y];
      if (near || far || M.x < 88) steps.push({ do: "runTo", p: M, x: tp[0], y: tp[1] });   // 니어로 끊어 들어가거나 먼 쪽에서 기다림 (박스 밖에 있었으면 박스 안으로)
      steps.push({ do: "pass", from: taker, to: M, air: true, cross: true, tp, kind: "cross", main: true }); holder = M;
    }
    // 세트피스 갈래 선택지 (코너킥 뒤로 깔아 줌, 프리킥 벽 옆, 상대 짧은 코너킥): 처음부터 끝까지 여기서 짬
    const cy0 = spot[1] < 34 ? -1 : 1;
    const early = st => { const r = steps.findLast(x => x.do === "restart"); (r.runs ||= []).push([st.p, st.x, st.y]); };   // 공을 내려놓는 동안 미리 뛰기 시작 (재개 대본의 runs)
    const shot0 = (p, res, kind) => steps.push({ do: "shot", by: p, result: res || "wide", kind, saveKind: (res || "wide") === "save" ? R?.save || null : null, miss: CAL.shotVar && res === R?.res ? R?.miss || null : null });   // shotBy는 아래에서 만들어지므로
    if (ctx.cat === "defset:corner" && /짧게 주는/.test(c.label)) {   // 상대 짧은 코너킥: 가까운 상대가 받으러 오고, 나는 따라 나감
      const tp = [clamp(spot[0] + 4, 3, 9), clamp(spot[1] - cy0 * 7, 4, 64)];
      const okR = p => p.ri && p !== taker && p.pos !== "GK" && (out === "win" || p !== opp);   // 실점 쪽이면 {opp}는 박스 안에서 마무리하므로 받는 선수가 아님
      const rcv = nearestP(S, "them", { x: tp[0], y: tp[1] }, p => okR(p) && p.pos !== "DF") || nearestP(S, "them", { x: tp[0], y: tp[1] }, okR);
      early({ do: "runTo", p: rcv, x: tp[0], y: tp[1] });
      steps.push({ do: "runTo", p: M, x: tp[0] + 1.5, y: tp[1] - cy0 * 1.5 });   // 나는 차기 전까지 9.15m 밖 (차는 순간 달려 나감)
      steps.push({ do: "waitNear", p: rcv, x: tp[0], y: tp[1], r: 1.5, max: 2.5, hold: taker });
      steps.push({ do: "pass", from: taker, to: rcv, tp, kind: "ground" }); holder = rcv;
      if (out === "win") { steps.push({ do: "steal", by: M, main: true }); holder = M; }
      else {                                                                      // 한 번 접고 박스로 올림
        const box = opp && opp !== rcv && opp !== taker ? opp : nearestP(S, "them", { x: 7, y: 34 }, p => p.ri && p !== rcv && p !== taker && p.pos !== "GK");   // 기록된 상대({opp})가 마무리
        const bt = [6.5, 34 + cy0 * 2];                                           // 박스 안 니어 쪽 (차기 전에 미리 들어감)
        early({ do: "runTo", p: box, x: bt[0], y: bt[1] });
        steps.push({ do: "pass", from: rcv, to: box, air: true, cross: true, tp: bt, kind: "cross", main: true }); holder = box;
        if (R) shot0(box, R.res, "head");
      }
      steps.push(emit); steps.push({ do: "release" }); return steps;
    }
    if (ctx.cat === "set:cornerKick" && /뒤로 깔아/.test(c.label)) {           // 코너킥: 뒤로 낮게 깔아 박스 안 뒤쪽 동료에게
      const tp = [90, 34 - cy0 * 3];
      const tgt = mate && !mate.me && mate.ri && mate.pos !== "GK" ? mate : nearestP(S, "us", { x: tp[0], y: tp[1] }, p => !p.me && p.ri && p.pos !== "GK");   // 문장의 {mate}가 받음
      early({ do: "runTo", p: tgt, x: tp[0], y: tp[1] });
      steps.push({ do: "waitNear", p: tgt, x: tp[0], y: tp[1], r: 2, max: 3, hold: M });
      steps.push({ do: "pass", from: M, to: tgt, tp, kind: "ground", main: out !== "turnover" }); holder = tgt;
      if (out === "turnover") { const o = R?.res === "goal" && opp ? opp : nearestP(S, "them", { x: tp[0], y: tp[1] }, p => p.ri && p.pos !== "GK");   // 실점으로 이어지면 기록된 상대({opp})가 steps.push({ do: "steal", by: o, main: true }); holder = o;
        if (R?.res === "goal") { steps.push({ do: "carry", by: o, toGoal: 15, v: 8.2 }); shot0(o, "goal", "shot"); } }
      else shot0(tgt, R?.res, "shot");
      steps.push(emit); steps.push({ do: "release" }); return steps;
    }
    if (ctx.cat === "set:fkShot" && /벽 옆/.test(c.label)) {                   // 프리킥: 벽 옆(가운데 쪽 4.5m)의 동료에게 살짝 밀어 줌
      const sd = spot[1] < 34 ? 1 : -1, tp = [spot[0] + 0.8, clamp(spot[1] + sd * 4.5, 4, 64)];
      const tgt = mate && !mate.me && mate.ri && mate.pos !== "GK" ? mate : nearestP(S, "us", { x: tp[0], y: tp[1] }, p => !p.me && p.ri && p.pos !== "GK");   // 문장의 {mate}가 받음
      early({ do: "runTo", p: tgt, x: tp[0], y: tp[1] });
      steps.push({ do: "waitNear", p: tgt, x: tp[0], y: tp[1], r: 1.5, max: 3, hold: M });
      steps.push({ do: "pass", from: M, to: tgt, tp, kind: "ground", main: out !== "turnover" }); holder = tgt;
      if (out === "turnover") { const o = R?.res === "goal" && opp ? opp : nearestP(S, "them", { x: tp[0], y: tp[1] }, p => p.ri && p.pos !== "GK");   // 실점으로 이어지면 기록된 상대({opp})가 steps.push({ do: "steal", by: o, main: R?.res === "goal" }); holder = o;
        if (R?.res === "goal") { steps.push({ do: "carry", by: o, toGoal: 15, v: 8.2 }); shot0(o, "goal", "shot"); }   // 걷어 낸 공이 역습 골로
        else { steps.push({ do: "clear", by: o, main: true }); holder = null; } }
      else shot0(tgt, R?.res, "shot");
      steps.push(emit); steps.push({ do: "release" }); return steps;
    }
    if (false) {
    } else if (ctx.cat.startsWith("defset")) {
      const tgt = ["win", "keep"].includes(out) ? M : opp !== taker ? opp : nearestP(S, "them", { x: 10, y: 34 }, p => p.ri && p !== taker);
      steps.push({ do: "pass", from: taker, to: tgt, air: true, cross: true, tp: [tgt.x, tgt.y], kind: "cross", main: true }); holder = tgt;
    }
  }
  const ensure = (p, main = false) => {
    if (!p || holder === p) return;
    if (!holder || holder.team !== p.team) steps.push({ do: "steal", by: p, main });
    else steps.push({ do: "pass", from: holder, to: p, lead: 0.5, main });
    holder = p;
  };
  const nearOpp = (pt, f = () => true) => nearestP(S, "them", pt, p => p.ri && f(p));
  const nearMate = (pt, f = () => true) => nearestP(S, "us", pt, p => !p.me && p.ri && p.pos !== "GK" && f(p));
  const shotBy = (p, res, kind) => { steps.push({ do: "shot", by: p, result: res || "wide", kind, saveKind: (res || "wide") === "save" ? R?.save || null : null, miss: CAL.shotVar && res === R?.res ? R?.miss || null : null }); holder = null; };
  // 슈팅 자리까지 몰고 감 (예전 엔진처럼 골문 앞 25m 안에서 때리게). 대본 단계 전에 공 가진 선수가 바뀌므로 그 선수 자리로 셈
  const approach = (p, far = 20, main = false, o = {}) => steps.push({ do: "carry", by: p, toGoal: far, v: 8.2, main, ...o });
  const P_ = pd.play || { kind: "lay", carry: false };
  const recvP = pd.recv && !pd.recv.me ? pd.recv : null;
  // 공을 내주는 방식 (패스 종류마다 받는 선수의 움직임까지)
  const deliver = (from, to, kind, main) => {
    const tx = from.x, wide = Math.abs(from.y - 34) > 14;
    if (kind === "cross" || kind === "cut") {
      const bx = kind === "cut" ? 90 : 94, by = 34 + (from.y < 34 ? 1 : -1) * (kind === "cut" ? 2 : -2);
      steps.push({ do: "runTo", p: to, x: bx, y: by });                                     // 받을 동료는 먼저 박스로 뛰기 시작
      if (kind === "cut" && tx < 92) steps.push({ do: "carry", by: from, dist: clamp(97 - tx, 3, 14), dy: (from.y < 34 ? 1 : -1) * clamp(Math.abs(from.y - 34) - 13, 0, 10), v: 7.8 });   // 골라인 앞까지 파고든 뒤
      else if (kind === "cross" && wide && tx < 84) steps.push({ do: "carry", by: from, dist: clamp(88 - tx, 4, 14), dy: 0, v: 7.8 });   // 측면을 타고 올라간 뒤
      const dec = nearestP(S, "us", { x: 95, y: 34 }, p => !p.me && p.ri && p.pos !== "GK" && p !== to && p !== from);   // 다른 동료도 니어포스트로 뛰어듦
      if (dec && kind === "cross") steps.push({ do: "runTo", p: dec, x: 96.5, y: 34 + (from.y < 34 ? -4 : 4) });
      steps.push({ do: "waitNear", p: to, x: bx, y: by, r: 9, max: 2.5, hold: from });        // 동료가 박스 근처에 오면 올림 (그동안 나는 공을 지킴)
      steps.push({ do: "space", from, to, cross: kind === "cross", cut: kind === "cut", main });
    } else if (kind === "over" || kind === "through") steps.push({ do: "space", from, to, air: kind === "over", main });
    else if (kind === "switch") steps.push({ do: "space", from, to, air: true, wide: true, main });
    else if (kind === "wide") steps.push({ do: "pass", from, to, lead: 1.6, air: Math.hypot(to.x - from.x, to.y - from.y) > 30, main });
    else if (kind === "lay" && Math.hypot(to.x - from.x, to.y - from.y) > 24 && to.x > from.x) steps.push({ do: "space", from, to, air: Math.hypot(to.x - from.x, to.y - from.y) > 36, main });   // 멀리 있는 동료에게는 앞 공간으로
    else steps.push({ do: "pass", from, to, lead: kind === "head" ? 1 : 1.6, air: kind === "head", main });
    holder = to;
  };
  // 받은 동료의 마무리 (패스 종류마다 다르게)
  const mateFinish = (p, kind) => {
    const res = R?.res;
    if (kind === "cross") return shotBy(p, res, "head");
    if (kind === "cut") return shotBy(p, res, "shot");
    if (kind === "over" || kind === "through") {
      approach(p, 11, false, { gkOut: true });
      if (res === "goal" && rand() < 0.4) steps.push({ do: "carry", by: p, dist: 4, dy: p.y < 34 ? 5 : -5, beat: true, roundGK: true, v: 7.4 });   // 골키퍼까지 제치고
      return shotBy(p, res, "shot");
    }
    if (kind === "lay" && p.x > 84) return shotBy(p, res, "shot");                       // 박스 근처면 바로
    approach(p, kind === "switch" ? 16 : 14);
    shotBy(p, res, "shot");
  };
  // 원투: 동료에게 주고 앞으로 뛰어 다시 받음 (결과 문장은 돌려받는 순간)
  const oneTwo = p => { if (!p || p === M || p.me) return false; steps.push({ do: "pass", from: M, to: p, lead: 0 }); steps.push({ do: "pass", from: p, to: M, lead: 4, main: true }); holder = M; return true; };
  const twoTxt = ONE_TWO.test(outTpl);
  // 골키퍼 앞 장면: 동료가 박스 밖에서 때림 (시야 가리기 / 내가 발을 갖다 대 굴절 / 골키퍼가 쳐 낸 공을 내가)
  if (scSit.screen && !setKind) {
    const sh = S.holder && S.holder.team === "us" && !S.holder.me ? S.holder : mate && !mate.me ? mate : null;
    if (sh) {
      if (/방향/.test(c.label)) {
        steps.push({ do: "pass", from: sh, to: M, lead: 0, main: out !== "miss" }); holder = M;
        shotBy(M, R?.res || (out === "miss" ? "wide" : "save"), "shot");
        if (out === "miss") steps[steps.length - 1].main = true;
      } else if (/쳐 낼/.test(c.label) && out === "shot") {
        const px = clamp(M.x - 2.5, 88, 101), py = clamp(M.y + (M.y < 34 ? -1.5 : 1.5), 24, 44);
        steps.push({ do: "shot", by: sh, result: "save", kind: "long", saveKind: "parry", parryTo: [px, py], main: true });
        steps.push({ do: "steal", by: M }); holder = M;
        shotBy(M, R?.res || "save", "shot");
      } else {
        steps.push({ do: "wait", t: 0.3, main: true });
        shotBy(sh, R?.res || "save", "long");
      }
      steps.push(emit);
      steps.push({ do: "release" });
      return steps;
    }
  }
  // 흘려 보내기 장면: 측면 동료가 깔아 준 땅볼이 먼저 나에게 (흘려 보내는 선택과, 수비가 먼저 걷어 내는 결과는 빼고)
  if (scSit.lowIn && !setKind && out !== "decoy" && !(out === "miss" && CLEAR_FIRST.test(outTpl))) {
    const H0 = S.holder;
    if (H0 && H0.team === "us" && !H0.me && H0.pos !== "GK") { steps.push({ do: "pass", from: H0, to: M, lead: 0.4, main: ["shot", "tapIn"].includes(out) }); holder = M; }
  }
  const shootKind = { shot: "shot", chip: "chip", tapIn: "shot", longShot: "long", acro: "head", head: "head" };   // chip: 골키퍼 키를 넘기는 공은 높이 떠서 천천히 (sim shoot의 chip)
  const shotOut = ["shot", "chip", "tapIn", "longShot", "acro", "head"].includes(out) || (out === "miss" && isShotChoice(c));
  if (out === "miss" && CLEAR_FIRST.test(outTpl)) {
    // "수비가 먼저 걷어 낸다"처럼 슈팅 전에 막힌 결과: 슈팅 없이, 나에게 오던 공(코너킥·컷백·크로스)이나 내 공을 상대가 먼저 걷어 냄
    const H0 = S.holder, gkC = /\{ogk|골키퍼/.test(outTpl) ? gkOf(S, "them") : null;
    const last = steps[steps.length - 1], lastPass = last && last.do === "pass" && last.to === M ? steps.pop() : null;
    const from = lastPass ? lastPass.from : H0 && H0.team === "us" && !H0.me && H0.pos !== "GK" ? H0 : null;
    if (from) {
      const by = gkC || nearOpp({ x: (from.x + M.x) / 2, y: (from.y + M.y) / 2 });
      const air = !!lastPass?.air || /머리/.test(outTpl) || (SCENES[pd.sit.id]?.arrive && /머리/.test(c.label));
      if (by) { steps.push({ do: "passCut", from, to: M, by, air, headClear: air && /머리/.test(outTpl), main: true }); holder = by; }
    } else {
      ensure(M);
      const by = gkC || nearOpp(M);
      if (by) { steps.push({ do: "clear", by, main: true }); holder = null; }
    }
    steps.push(emit);
  } else if (shotOut || out === "pk") {
    const mv = setKind ? null : shotMove(c.label, outTpl), H0 = S.holder;
    let ot = false, ran = false;
    const arrive = SCENES[pd.sit.id]?.arrive;
    if (H0 && H0.team === "us" && !H0.me && H0.pos !== "GK" && ((arrive && (mv === "run" || out === "head")) || (out !== "head" && /컷백이|뒤로 깔린/.test(outTpl)))) {
      if (out !== "head" && H0.x < 94) {                                                   // 컷백: 동료가 골라인 가까이까지 파고든 뒤 뒤로 깔아 줌
        steps.push({ do: "runTo", p: M, x: 88, y: 34 + (H0.y < 34 ? 2 : -2) });
        steps.push({ do: "carry", by: H0, dist: clamp(97 - H0.x, 3, 27), dy: (H0.y < 34 ? 1 : -1) * clamp(Math.abs(H0.y - 34) - 13, 0, 10), v: 7.8 });
      }
      steps.push({ do: "space", from: H0, to: M, cut: out !== "head", cross: out === "head", main: out !== "miss" });   // 측면의 동료가 박스로 뛰어드는 나에게 (컷백·크로스)
      holder = M; ran = true;
    } else if (mv === "run" && !twoTxt && H0 && H0.team === "us" && !H0.me && H0.pos !== "GK") {
      steps.push({ do: "space", from: H0, to: M, air: H0.x < M.x - 22, main: out !== "miss" });   // 동료가 공을 가졌고 내가 뒷공간으로 뛰어듦
      holder = M; ran = true;
    } else ensure(M);
    if (!ran) ot = twoTxt && !setKind && oneTwo(mate && !mate.me ? mate : nearMate(M));
    // 결과 문장: 성공(슈팅 기회)은 슈팅 자리에 왔을 때(원투·침투면 받을 때, 드리블이면 제칠 때), 실패(빗나감)는 슈팅이 끝났을 때
    let mainDone = ran && out !== "miss" || ot;
    if (!setKind && mv === "drib") { const o = nearestP(S, "them", { x: M.x + 6, y: M.y }, p => p.ri && p.pos !== "GK"); steps.push({ do: "carry", by: M, dist: 8, dy: /안으로|안쪽으로/.test(c.label + outTpl) ? (M.y < 34 ? 4 : -4) : o ? (o.y > M.y ? -3.5 : 3.5) : 0, beat: true, v: 7.8, main: out !== "miss" && !mainDone }); mainDone = mainDone || out !== "miss"; }
    if (!setKind && !(arrive && ran)) approach(M, out === "longShot" || c.win === "longShot" ? 25 : out === "head" || out === "tapIn" ? 9 : mv === "first" ? 22 : ran ? 11 : 17, out !== "miss" && !mainDone, { gkOut: ran || ["chip", "tapIn"].includes(out) });
    const kind = setKind === "pk" ? "pk" : ctx.cat === "set:fkShot" ? "fk" : R?.kind === "head" || out === "head" || out === "acro" || (c.stats["phys.jump"] || 0) >= 0.5 ? "head" : c.win === "chip" && shotOut ? "chip" : shootKind[out] || (R?.kind ?? "shot");
    shotBy(M, R?.res || (out === "miss" ? "wide" : "save"), kind);
    if (out === "miss" || setKind) steps[steps.length - 1].main = !steps.some(x => x.main);
    steps.push(emit);
  } else if (["assist", "keyPass", "killPass"].includes(out)) {
    if ((scSit.overlap || scSit.underlap && /바깥/.test(c.label)) && holder && holder.team === "us" && !holder.me) {   // 오버래핑: 측면 동료가 터치라인 따라 내 앞 공간으로
      if (scSit.underlap) {                                                               // 미드필더는 안쪽에서 동료 바깥으로 돌아 뜀
        const ty = holder.y < 34 ? 3.5 : 64.5;
        steps.push({ do: "runTo", p: M, x: clamp(holder.x + 1, 2, 96), y: ty, v: 8.6 });
        steps.push({ do: "waitNear", p: M, x: clamp(holder.x + 1, 2, 96), y: ty, r: 4, max: 2.6, hold: holder });
      }
      steps.push({ do: "space", from: holder, to: M, along: true }); holder = M;
    }
    ensure(M, ctx.poss === "them");
    const wingP = /\{wing/.test(outTpl) && v.wing ? SP(m, v.wing, "us") : null;              // "{wing|과/와} 원터치로 주고받아" — 주고받는 동료는 {wing}
    if (twoTxt) oneTwo(wingP && !wingP.me ? wingP : mate && !mate.me ? mate : nearMate(M));
    const tgt = mate && mate !== M && !mate.me ? mate : recvP || nearestP(S, "us", { x: 92, y: 34 }, p => !p.me && p.ri);
    let mainDone = twoTxt || ctx.poss === "them";
    if (P_.carry && !setKind) {                                                              // 내가 먼저 몰고 나감 (제친 수비는 휘청)
      const o = nearestP(S, "them", { x: M.x + 6, y: M.y }, p => p.ri && p.pos !== "GK");
      const far = /하프라인/.test(outTpl) ? clamp(55 - M.x, 10, 34) : /박스 앞까지/.test(outTpl) ? clamp(84 - M.x, 10, 34) : M.x < 40 ? 14 : 10;   // 문장이 말한 곳까지
      steps.push({ do: "carry", by: M, dist: far, dy: o ? (o.y > M.y ? -3 : 3) : 0, beat: true, v: 7.8, main: !mainDone }); mainDone = true;
    }
    if (tgt && setKind === "corner") {
      steps.push({ do: "pass", from: M, to: tgt, lead: 2.5, air: true, cross: true, main: !mainDone });
      holder = tgt; shotBy(tgt, R?.res, "head");
    } else if (tgt && pd.relay && pd.relay !== tgt) {
      deliver(M, pd.relay, P_.kind === "head" ? "head" : "lay", !mainDone);                 // 나 → 동료 → 공격수 (동료가 수비 뒤로 찔러 줌)
      steps.push({ do: "space", from: pd.relay, to: tgt, air: pd.relay.x < 45 });
      holder = tgt;
      mateFinish(tgt, "through");
    } else if (tgt) {
      deliver(M, tgt, setKind ? "lay" : P_.kind, !mainDone);
      mateFinish(tgt, setKind ? "lay" : P_.kind);
    }
    steps.push(emit);
  } else if (out === "decoy" && scSit.dummy) {
    const H0 = S.holder, w = (v.wing && SP(m, v.wing, "us")) || mate;
    if (H0 && H0.team === "us" && !H0.me && w) { steps.push({ do: "pass", from: H0, to: w, lead: 0.3, main: true }); holder = w; }
    else ensure(w, true);
    shotBy(w, R?.res, "shot");
    steps.push(emit);
  } else if (out === "decoy") {
    ensure(mate, true);
    if (SCENES[pd.sit.id]?.overlap) {                                            // 오버래핑 미끼: 내가 바깥으로 달려 나가고 수비 한 명이 따라옴
      const tx = clamp(M.x + 12, 2, 98), ty = M.y < 34 ? 3 : 65, fol = nearestP(S, "them", M, p => p.ri && p.pos !== "GK");
      steps.push({ do: "runTo", p: M, x: tx, y: ty });
      if (fol) steps.push({ do: "runTo", p: fol, x: tx - 1.5, y: ty + (ty < 34 ? 2 : -2), v: 8 });
      steps.push({ do: "wait", t: 0.6 });
    }
    approach(mate, 14);
    shotBy(mate, R?.res, "shot");
    steps.push(emit);
  } else if (out === "setPiece" && R?.far && !setKind) {
    steps.push({ do: "restart", kind: "fk", team: "us", x: S.ball.x, y: S.ball.y, taker: nearestP(S, "us", S.ball, p => p.ri && p.pos !== "GK"), delay: 1.0 });   // 가까운 선수가 짧은 프리킥으로 이어 감 (반칙 문장은 휘슬과 함께)
    steps.push(emit);
  } else if (out === "setPiece" && R?.cross && !setKind) {
    // 먼 프리킥: 박스에 동료들이 모인 뒤 길게 올리고, 동료가 머리로 마무리
    const taker = nearestP(S, "us", S.ball, p => p !== mate && p.ri && p.pos !== "GK");
    const box = [96, 34 + range(-4, 4)];
    steps.push({ do: "restart", kind: "fk", team: "us", x: S.ball.x, y: S.ball.y, taker, delay: clamp(Math.hypot(mate.x - box[0], mate.y - box[1]) / 8.5, 1.6, 4.5), pack: true, runner: mate, runTo: box });
    steps.push({ do: "waitNear", p: mate, x: box[0], y: box[1], r: 3, max: 3 });
    steps.push({ do: "pass", from: taker, to: mate, air: true, cross: true, tp: box, kind: "cross" });   // 반칙 문장은 휘슬과 함께 (맨 앞)
    holder = mate;
    shotBy(mate, R.res, "head");
    steps.push(emit);
  } else if (out === "matePk" || out === "setPiece") {
    if (!setKind) { steps.push({ do: "restart", kind: out === "matePk" ? "pk" : "fk", team: "us", x: S.ball.x, y: S.ball.y, taker: mate, delay: 0.9 }); holder = mate; }   // 반칙·양보 문장은 바로
    shotBy(holder || mate, R?.res, out === "matePk" ? "pk" : "fk");
    steps.push(emit);
  } else if (!setKind && ["win", "keep", "turnover", "danger", "offside", "card"].includes(out) && actOf(outTpl, out, ctx.poss)) {
    let act = actOf(outTpl, out, ctx.poss);
    // 선택지가 받는 사람·방법을 말하면 그대로 보이게 (결과 문장이 두루뭉술해도 공은 고른 곳으로)
    const L_ = ctx.poss === "us" ? c.label || "" : "";
    const iGK = /골키퍼(에게|까지)[^.]*(백패스|돌려|돌린다)/.test(L_) && !/돌리라고/.test(L_);
    const iCB = /센터백에게/.test(L_);
    const iSwitch = /반대(편|쪽)/.test(L_) && /전환|벌린|롱패스/.test(L_);
    const iDrib = /몰고/.test(L_) && !/측면으로 벌린/.test(L_);
    const lost = out === "turnover" || out === "danger";
    if (out === "keep" && iGK && ["passBack", "passNear", "hold", "passWide"].includes(act)) act = "passGK";
    if (out === "keep" && iCB && ["passBack", "passNear", "hold", "passWide", "passSwitch"].includes(act)) act = "passCB";
    if (lost && iGK && /쫓아/.test(outTpl)) act = "passGK";                               // 느린 백패스: 공은 골키퍼까지 가고 상대가 쫓아옴
    else if (lost && (iGK || iCB) && ["steal", "gkLoss"].includes(act)) act = "cut";
    if (lost && iSwitch && act === "steal") act = "cut";
    if (lost && iDrib && act === "cut" && !/패스|킥|크로스|컷백/.test(outTpl)) act = "steal";
    const otherCB = () => nearestP(S, "us", M, p => !p.me && p.ri && (p.role === "LCB" || p.role === "RCB")) || nearMate({ x: M.x - 6, y: M.y });
    m._lastAct = act;
    const H = S.holder;                                                          // 지금 공 가진 선수 (장면 연출 뒤)
    const oppH = H && H.team === "them" ? H : opp;
    const restart = (kind, team, x, y, extra = {}) => steps.push({ do: "restart", kind, team, x, y, delay: 1.0, ...extra });   // 휘슬 문장은 바로 (main 아님)
    const sideY = y => (y < 34 ? 0.3 : 67.7);
    if (scSit.byline && oppH && ["win", "danger"].includes(out)) {                 // 컷백 막기: 고른 자리로 먼저 움직임 (페널티 지점 쪽 / 공 가진 선수에게 / 가까운 포스트)
      const sg = oppH.y < 34 ? -1 : 1;
      const tp = /페널티/.test(c.label) ? [11, 34 + sg * 1.5] : /바짝/.test(c.label) ? [oppH.x + 1.6, oppH.y - sg * 1.4] : [2.2, 34 + sg * 3.4];
      steps.push({ do: "runTo", p: M, x: tp[0], y: tp[1], v: 8.6 });
      steps.push({ do: "wait", t: 0.6 });
    }
    switch (act) {
      // ── 우리 공 장면 ──
      case "hold": ensure(M); steps.push({ do: "wait", t: 0.8, main: true }); break;
      case "none": steps.push({ do: "wait", t: 0.4, main: true }); break;
      case "passSwitch": {                                                        // 반대편으로 크게 넘김 (띄운 공, 받는 선수 앞 공간)
        ensure(M);
        if (/몰고 (나가|올라)/.test(outTpl)) steps.push({ do: "carry", by: M, dist: 7, v: 7 });
        const tgt = /\{mate/.test(outTpl) && mate && !mate.me ? mate : passTarget(S, M, act, mate);
        if (tgt) { steps.push({ do: "space", from: M, to: tgt, air: true, wide: true, main: true }); holder = tgt; }
        break;
      }
      case "passCB": { ensure(M); const cb = otherCB(); if (cb) { steps.push({ do: "pass", from: M, to: cb, lead: 0, main: true }); holder = cb; } break; }
      case "passNear": case "passWide": case "passBack": case "passGK": {
        ensure(M);
        if (act === "passGK") {                                                    // 골키퍼가 멀면 한 번에 안 감: 뒤쪽 동료를 거쳐 골키퍼까지
          const gk = gkOf(S, "us");
          if (gk && Math.hypot(gk.x - M.x, gk.y - M.y) > 34) {
            const via = nearMate({ x: (M.x + gk.x) / 2, y: (M.y + gk.y) / 2 }, p => p.x < M.x - 5 && Math.hypot(p.x - gk.x, p.y - gk.y) < 34);
            if (via) { steps.push({ do: "pass", from: M, to: via, lead: 0, main: true }); steps.push({ do: "wait", t: 0.5 }); steps.push({ do: "pass", from: via, to: gk, lead: 0 }); holder = gk; break; }
          }
        }
        if (/몰고 (나가|올라)/.test(outTpl)) steps.push({ do: "carry", by: M, dist: 7, v: 7 });    // "몇 걸음 몰고 나가 … 벌렸다"
        const tgt = act !== "passGK" && /\{mate/.test(outTpl) && mate && !mate.me ? mate : passTarget(S, M, act, mate);   // 문장이 이름을 말하면 그 선수에게 (resolve에서 같은 기준으로 이름을 정함)
        if (tgt && twoTxt && act === "passNear") oneTwo(tgt);
        else if (tgt) { steps.push({ do: "pass", from: M, to: tgt, lead: act === "passBack" || act === "passGK" ? 0 : 1, main: true }); holder = tgt; }
        break;
      }
      case "throwUs": ensure(M); restart("throw", "us", M.x, sideY(M.y), { taker: nearMate({ x: M.x, y: sideY(M.y) }) }); break;
      case "outReturn": {                                                          // 쓰러진 상대 때문에 일부러 밖으로 찬 공: 스로인은 상대 몫, 상대가 우리 선수에게 던져 돌려줌 (§87)
        ensure(M); steps.push({ do: "clear", by: M, out: "touch", main: true });
        steps.push({ do: "wait", t: 1.8 });
        const rx = clamp(M.x + 6, 4, 100), ry = sideY(M.y);
        restart("throw", "them", rx, ry, { taker: nearOpp({ x: rx, y: ry }), giveBack: nearMate({ x: rx, y: ry }) });
        break;
      }
      case "outThem":
        if (ctx.poss === "them" && H && H.team === "them" && /밀어냈|몰아냈|어깨/.test(outTpl)) {   // 몸을 붙여 바깥으로: 상대가 터치라인 쪽으로 밀려가다 공이 나감 (내가 차 낸 게 아님)
          const ty = H.y < 34 ? 2.5 : 65.5, dy = clamp(ty - H.y, -16, 16);
          steps.push({ do: "carry", by: H, dist: 3, dy, v: 6.4 });
          steps.push({ do: "runTo", p: M, x: H.x, y: H.y + dy * 0.9 });
          steps.push({ do: "clear", by: H, out: "touch", main: true });
        } else { ensure(M); steps.push({ do: "clear", by: M, out: "touch", main: true }); }
        break;
      case "outLoss": ensure(M); steps.push({ do: "clear", by: M, out: iSwitch ? "touchFar" : /터치라인/.test(outTpl) || M.y < 20 || M.y > 48 ? "touch" : "goal", main: true }); break;   // 전환이 길었으면 반대편 터치라인 밖으로
      case "dummy": {                                                              // 흘려 보냄: 공이 내 옆을 지나 옆·뒤의 동료에게, 그 동료가 앞으로 치고 나감
        ensure(M);
        const w = (v.wing && SP(m, v.wing, "us")) || nearMate(M);
        if (w && !w.me) { steps.push({ do: "pass", from: M, to: w, lead: 2.5, main: true }); holder = w; steps.push({ do: "carry", by: w, dist: 8 }); }
        break;
      }
      case "gkLoss": {
        ensure(M); const gk = gkOf(S, "them");
        if (gk && recvP && /길|패스|롱|찬 공/.test(outTpl)) { steps.push({ do: "space", from: M, to: recvP, air: P_.kind !== "through", overhit: true, main: true }); holder = gk; }   // 공간으로 찬 공이 너무 길어 골키퍼가 나와서 잡음
        else if (gk) { steps.push({ do: "pass", from: M, to: gk, lead: 0, main: true }); holder = gk; }
        break;
      }
      case "cut": {
        // 공 가진 쪽이 동료면 그 동료가 나에게 주는 패스가, 나면 내가 동료에게 주는 패스가 끊김
        const from = H && H.team === "us" ? H : M;
        if (from === M) ensure(M);
        let to = from === M ? (recvP || (mate && mate !== M ? mate : nearMate(M))) : M;
        if (from === M && (iGK || /골키퍼/.test(c.label))) to = gkOf(S, "us") || to;       // 골키퍼에게 돌린 공이 끊김
        if (from === M && iCB) to = otherCB() || to;                                        // 옆 센터백에게 돌린 공이 끊김
        if (from === M && iSwitch) to = passTarget(S, M, "passSwitch", mate) || to;         // 반대편으로 넘기던 공이 끊김
        if (from === M && /흘려/.test(c.label) && v.wing) to = SP(m, v.wing, "us") || to;    // 흘려 보낸 공이 끊김
        const named = /\{opp[|}]/.test(outTpl) && opp && opp.ri ? opp : null;               // 문장이 끊은 상대 이름을 말하면 그 선수가
        const cutter = named || nearOpp({ x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 });
        if (cutter && to) { steps.push({ do: "passCut", from, to, by: cutter, air: from === M && (iSwitch || ["over", "cross", "switch", "head"].includes(P_.kind)), headClear: /머리/.test(outTpl), main: true }); holder = /머리/.test(outTpl) ? null : cutter; } else ensure(cutter, true);
        break;
      }
      case "oppClear": { const d = /\{opp[|}]/.test(outTpl) && opp && opp.ri && Math.hypot(opp.x - S.ball.x, opp.y - S.ball.y) < 10 ? opp : nearOpp(S.ball); steps.push({ do: "clear", by: d, main: true }); holder = null; break; }
      case "steal":
        if (ctx.poss === "them") ensure(M, true);                                          // 상대 공 장면: 내가 빼앗음
        else if (iDrib && lost && holder === M) {                                          // 몰고 가다 뺏김: 몇 걸음은 실제로 몰고 나간 뒤에
          const g_ = 1, ahead = { x: M.x + g_ * 5.5, y: M.y + (34 - M.y) * 0.12 };
          const th = /\{opp[|}]/.test(outTpl) && opp && opp.ri && Math.hypot(opp.x - ahead.x, opp.y - ahead.y) < 14 ? opp : nearOpp(ahead);
          steps.push({ do: "carry", by: M, dist: 5.5, dy: (34 - M.y) * 0.12, v: 6.8, noStun: true });
          ensure(th, true);
        }
        else ensure(/\{opp[|}]/.test(outTpl) && opp && opp.ri ? opp : oppH !== H ? oppH : nearOpp(S.ball), true);   // 우리 공 장면: 상대가 빼앗음 (문장에 이름이 있으면 그 선수)
        break;
      // ── 상대 공 장면 ──
      case "offside": {
        const run2 = ctx.poss === "them" && /\{opp2/.test(outTpl) && v.opp2 ? SP(m, v.opp2, "them") : null;   // 뛰어든 상대에게 패스가 가는 순간 깃발
        if (run2 && H && H.team === "them" && H !== run2) { steps.push({ do: "pass", from: H, to: run2, lead: 1.5, main: true }); holder = run2; restart("fk", "us", run2.x - 1.5, run2.y); break; }
        restart("fk", ctx.poss === "them" ? "us" : "them", ctx.poss === "them" ? (oppH?.x ?? S.ball.x) : M.x, ctx.poss === "them" ? (oppH?.y ?? S.ball.y) : M.y); break;
      }
      case "foulThem": restart("fk", "us", S.ball.x, S.ball.y); break;
      case "shieldOut": {                                                          // 몸으로 막아 골라인 밖으로 (우리 골킥)
        if (S.holder && S.holder.team === "us") break;
        steps.push({ do: "shield", by: M, opp: (v.opp && SP(m, v.opp, "them")) || nearOpp(M), main: true }); holder = null;
        break;
      }
      case "oppPassCut": {                                                         // 상대가 다른 상대에게 주는 패스를 내가 끊음
        const from = H && H.team === "them" ? H : oppH;
        const to = (v.opp2 && SP(m, v.opp2, "them")) || nearestP(S, "them", { x: (from?.x ?? 30) - 14, y: 34 }, p => p !== from && p.ri && p.pos !== "GK");
        if (from && to) {
          const mx = (from.x + to.x) / 2, my = (from.y + to.y) / 2;
          if (Math.hypot(M.x - mx, M.y - my) > 4) steps.push({ do: "runTo", p: M, x: mx, y: my, v: 8.6 });   // 길목으로 (내려가 메움·끝까지 따라감)
          steps.push({ do: "wait", t: 0.35 });
          steps.push({ do: "passCut", from, to, by: M, main: true }); holder = M;
        } else ensure(M, true);
        break;
      }
      case "foulUs": restart("fk", "them", S.ball.x, S.ball.y); break;
      case "outThrowUs": steps.push({ do: "clear", by: M, out: "touch", main: true }); break;
      case "outGoalUs": steps.push({ do: "clear", by: M, out: "goal", main: true }); break;
      case "blockShot": {                                                         // 상대가 찬 슈팅이 내 몸에 맞음
        const sh = H && H.team === "them" ? H : oppH;
        if (sh) { m.stats.them.shots++; steps.push({ do: "shot", by: sh, result: "block", blocker: M, kind: "shot", main: true }); holder = null; }
        break;
      }
      case "clear": case "clearMate": steps.push({ do: "clear", by: act === "clearMate" ? (nearMate(S.ball) || M) : M, main: true }); holder = null; break;
      case "gkUs": {                                                              // 우리 골키퍼가 잡음 (공이 우리 골문 가까이 있을 때만. 아니면 내가 걷어 냄)
        const gk = gkOf(S, "us");
        const bl = S.ball.fl ? [S.ball.fl.x1, S.ball.fl.y1] : [S.ball.x, S.ball.y];   // 공이 날아가는 중이면 도착할 자리 (뒷공간 경주는 공이 30m 밖까지 넘어감)
        // 골키퍼가 나올 수 있는 거리(골문 20m, "뛰쳐나와"는 22m) 안일 때만. 그보다 먼 공은 내가 걷어 냄 (§93)
        if (gk && bl[0] <= (/뛰쳐나와/.test(outTpl) ? 22 : 20)) ensure(gk, true); else { steps.push({ do: "clear", by: M, main: true }); holder = null; }
        break;
      }
      case "toOurGK": { const gk = gkOf(S, "us"); if (H && H.team === "them" && gk) { steps.push({ do: "pass", from: H, to: gk, lead: 0, main: true }); holder = gk; } break; }
      case "oppToGK": { const gk = gkOf(S, "them"); if (H && H.team === "them" && gk && H !== gk) { steps.push({ do: "pass", from: H, to: gk, lead: 0, main: true }); holder = gk; } else steps.push({ do: "wait", t: 0.6, main: true }); break; }
      case "oppLong": case "oppLongLost": {
        const kicker = H && H.team === "them" ? H : nearOpp(S.ball);
        if (kicker) steps.push({ do: "clear", by: kicker, main: true });
        holder = null; break;
      }
      case "oppOutThrowUs": { const k2 = H && H.team === "them" ? H : nearOpp(S.ball); steps.push({ do: "clear", by: k2, out: "touch", main: true }); break; }
      case "oppCross": {                                                        // 크로스를 허용: 상대가 우리 박스로 띄움
        const cr = H && H.team === "them" ? H : oppH;
        const tgt = cr && nearestP(S, "them", { x: 8, y: 34 }, p => p !== cr && p.ri && p.pos !== "GK");
        if (cr && tgt) { steps.push({ do: "pass", from: cr, to: tgt, air: true, cross: true, tp: [clamp(tgt.x, 6, 14), clamp(tgt.y, 26, 42)], kind: "cross", main: true }); holder = tgt; }
        else steps.push({ do: "wait", t: 0.5, main: true });
        break;
      }
      case "beat": if (H && H.team === "them") { steps.push({ do: "beat", by: H, victim: M, dist: 9, main: true }); } break;
      case "oppSwitch": {                                                        // 상대가 반대편 측면으로 크게 넘김 (비슷한 높이, 가장 넓은 선수)
        if (!H || H.team !== "them") { steps.push({ do: "wait", t: 0.6, main: true }); break; }
        const far = S.P.filter(p => p.team === "them" && p !== H && p.ri && p.pos !== "GK" && Math.sign(p.y - 34) !== Math.sign(H.y - 34) && Math.abs(p.y - H.y) >= 20 && Math.abs(p.x - H.x) < 18)
          .sort((a, b) => (Math.abs(b.y - 34) - Math.abs(a.y - 34)) - (Math.abs(b.x - H.x) - Math.abs(a.x - H.x)) * 0.8)[0]
          || nearestP(S, "them", { x: H.x, y: 68 - H.y }, p => p !== H && p.ri && p.pos !== "GK");
        if (far) { steps.push({ do: "space", from: H, to: far, air: true, wide: true, main: true }); holder = far; }
        break;
      }
      case "oppForward": case "oppSide": case "oppBack": {
        if (!H || H.team !== "them") { steps.push({ do: "wait", t: 0.6, main: true }); break; }
        const dir = act === "oppForward" ? -12 : act === "oppBack" ? 12 : 0;        // 상대는 -x로 공격
        const tgt = act === "oppSide"                                                // "안쪽 동료에게": 가운데 쪽 가까운 동료 (예전엔 반대편 측면 끝으로 30m)
          ? nearestP(S, "them", { x: H.x - 2, y: H.y + (34 - H.y) * 0.7 }, p => p !== H && p.ri && p.pos !== "GK" && Math.abs(p.y - 34) < Math.abs(H.y - 34) + 2 && Math.hypot(p.x - H.x, p.y - H.y) < 24)
            || nearestP(S, "them", H, p => p !== H && p.ri && p.pos !== "GK")
          : nearestP(S, "them", { x: H.x + dir, y: H.y }, p => p !== H && p.ri && p.pos !== "GK" && (act === "oppBack" ? p.x > H.x + 2 : p.x < H.x - 2));
        if (tgt) { steps.push({ do: "pass", from: H, to: tgt, lead: 0, main: true }); holder = tgt; }
        break;
      }
      case "oppAttack": {                                                         // 상대가 나를 제치고 몰고 감 (슈팅은 아래에서)
        const att = H && H.team === "them" ? H : opp;
        if (S.holder !== att) ensure(att, true);
        else steps.push({ do: "beat", by: att, victim: M, dist: 7, main: true });
        holder = att;
        break;
      }
      case "contain": default:
        if (ctx.poss === "them" && H && H.team === "them") {                     // 막아서자 상대가 머뭇거리다 뒤나 옆으로 돌림
          const back = nearestP(S, "them", { x: H.x + (out === "win" ? 12 : 2), y: out === "win" ? H.y : 68 - H.y }, p => p !== H && p.ri && p.pos !== "GK" && (out === "win" ? p.x > H.x + 2 : true));
          steps.push({ do: "wait", t: 0.5 });
          if (back) { steps.push({ do: "pass", from: H, to: back, lead: 0, main: true }); holder = back; } else steps.push({ do: "wait", t: 0.4, main: true });
        }
        else if (out === "win") { ensure(M, true); }
        break;
    }
    // 공을 잃은 뒤 실점·위기로 이어질 때: 공 가진 상대가 (골키퍼면 공격수에게 길게 차 준 뒤) 몰고 가서 슈팅
    const attacker = () => {
      const want = opp && opp.ri && opp.pos !== "GK" ? opp : nearestP(S, "them", { x: 35, y: 34 }, p => p.ri && p.pos !== "GK");   // 문장·득점 기록에 적힌 상대 선수
      if (holder && holder.team === "them") {
        if (holder !== want && want) { steps.push({ do: "pass", from: holder, to: want, air: holder.pos === "GK", lead: holder.pos === "GK" ? 0 : 1 }); holder = want; }
        return holder;
      }
      if (want) ensure(want, true);
      return want || opp;
    };
    if (out === "danger") {
      const att = attacker();
      if (R) { approach(att, 15); shotBy(att, R.res, "shot"); }
      else if (holder === att) steps.push({ do: "carry", by: att, dist: 10 });
    }
    if (out === "turnover" && R?.res === "goal") { const att = attacker(); approach(att, 15); shotBy(att, "goal", "shot"); }
    if (out === "card") restart("fk", "them", S.ball.x, S.ball.y);
    steps.push(emit);
  } else if (out === "win") {
    if (ctx.poss === "them") { ensure(M, true); steps.push(emit); }
    else { ensure(M); steps.push({ do: "carry", by: M, dist: 9, main: true }); steps.push(emit); }
  } else if (out === "keep") {
    if (ctx.poss === "us") {
      ensure(M);
      const back = nearestP(S, "us", { x: M.x - 8, y: M.y }, p => !p.me && p.ri && p.x < M.x + 2);
      if (twoTxt) oneTwo(nearMate(M));
      else if (back) { steps.push({ do: "pass", from: M, to: back, lead: 0, main: true }); holder = back; }
    }
    steps.push(emit);
  } else if (out === "turnover" || out === "miss") {
    ensure(opp, true);
    if (R?.res === "goal") { approach(opp, 15); shotBy(opp, "goal", "shot"); }
    steps.push(emit);
  } else if (out === "danger") {
    ensure(opp, true);
    if (R) { approach(opp, 15); shotBy(opp, R.res, "shot"); }
    else steps.push({ do: "carry", by: opp, dist: 10 });
    steps.push(emit);
  } else if (out === "pkAgainst") {
    steps.push({ do: "restart", kind: "pk", team: "them", taker: opp, delay: 1.2, main: true });
    holder = opp;
    shotBy(opp, R?.res || "save", "pk");
    steps.push(emit);
  } else if (out === "offside" || out === "card") {
    steps.push(emit);
    steps.push({ do: "restart", kind: "fk", team: "them", x: out === "offside" ? M.x : S.ball.x, y: out === "offside" ? M.y : S.ball.y, delay: 1.0 });
  } else steps.push(emit);
  steps.push({ do: "release" });
  return steps;
}

// 하프타임 라커룸 대답 반영 (화면에서 고름). 돌려주는 값: 감독님 대답과 바뀐 수치
export function applyHalftime(state, m, idx) {
  const t = m.htTalk, c = t?.choices[idx];
  if (!c) return null;
  const p = state.player, changes = [];
  m.htBuff = c.buff ? { ...c.buff } : null;
  for (const [path, v] of Object.entries(c.s || {})) changes.push({ path, d: applyGain(state, path, v, { raw: true }) });
  if (c.morale) p.condition.morale = clamp(p.condition.morale + c.morale, 0, 100);
  if (c.coach) state.relations.coach = clamp(state.relations.coach + c.coach, 0, 100);
  m.htTalk.chosen = idx;
  return { reply: c.reply, changes };
}

// ── 승부차기 ─────────────────────────
// 이길 확률은 예전 주사위(0.5 + 전력 차/80 + 내 슈팅)와 같게: 우리·상대 키커 성공률을 그 확률에 맞춰 정함. 내 차례만 내 선택과 능력치로
// 차는 순서: 슈팅이 좋은 선수부터 1·5·2·4·3번 (나는 슈팅 + 감독 신뢰 + 자신감으로 줄을 섬). 다섯 명 뒤로는 서든데스
const SO_CHOICES = [
  { label: "골키퍼 반대쪽 구석으로 낮게 깔아 찬다", stats: { "tech.shoot": 2, "mental.focus": 1 }, base: 0.72, aim: "corner", lose: ["save", "save", "miss"] },
  { label: "가운데 위로 있는 힘껏 찬다", stats: { "phys.strength": 1, "tech.shoot": 1, "mental.confidence": 1 }, base: 0.68, aim: "center", lose: ["miss", "miss", "save"] },
  { label: "골키퍼가 먼저 움직일 때까지 기다렸다 찬다", stats: { "mental.focus": 2, "mental.confidence": 1 }, base: 0.66, aim: "wait", lose: ["save", "save", "miss"] },
];
const SO_BASE = 0.76;
function soWinP(pu, pt) {                              // 다섯 번씩 + 서든데스에서 우리가 이길 확률
  const C = [1, 5, 10, 10, 5, 1], bin = p => C.map((c, k) => c * p ** k * (1 - p) ** (5 - k));
  const A = bin(pu), B = bin(pt);
  let win = 0, tie = 0;
  for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) { if (i > j) win += A[i] * B[j]; else if (i === j) tie += A[i] * B[j]; }
  const a = pu * (1 - pt), b = pt * (1 - pu);
  return win + tie * (a + b > 0 ? a / (a + b) : 0.5);
}
function soOrder(state, m, team) {
  const S = m.sim, pl = state.player;
  const val = p => p.st.shoot + (p.me ? (state.relations.coach - 55) * 0.35 + (pl.stats.mental.confidence - 50) * 0.15 : 0) + rand() * 2;   // 나: 슈팅 + 감독 신뢰 + 자신감
  const r = S.P.filter(p => p.team === team && p.pos !== "GK").map(p => [p, val(p)]).sort((a, b) => b[1] - a[1]).map(x => x[0]);
  const top = [r[0], r[2], r[4], r[3], r[1]].filter(Boolean);           // 가장 잘 차는 선수가 1번, 두 번째가 5번
  return [...top, ...r.slice(5), ...S.P.filter(p => p.team === team && p.pos === "GK")];
}
function soDecided(so) {
  const a = so.us.filter(Boolean).length, b = so.them.filter(Boolean).length, nu = so.us.length, nt = so.them.length;
  if (nu <= 5 && nt <= 5) {
    if (a > b + (5 - nt)) return "us";
    if (b > a + (5 - nu)) return "them";
    return null;
  }
  return nu === nt && a !== b ? (a > b ? "us" : "them") : null;
}
function soStart(state, m, L) {
  const S = m.sim, pl = state.player;
  const pw = clamp(0.5 + (m.ours - m.theirs) / 80 + (m.onPitch ? (pl.stats.tech.shoot - 50) / 400 : 0), 0.2, 0.8);
  let lo = -0.3, hi = 0.3;
  for (let i = 0; i < 30; i++) { const d = (lo + hi) / 2; if (soWinP(clamp(SO_BASE + d, 0.3, 0.97), clamp(SO_BASE - d, 0.3, 0.97)) < pw) lo = d; else hi = d; }
  const d = (lo + hi) / 2;
  const first = rand() < 0.5 ? "us" : "them";
  m.so = { us: [], them: [], first, seq: 0, pu: clamp(SO_BASE + d, 0.3, 0.97), pt: clamp(SO_BASE - d, 0.3, 0.97), order: { us: soOrder(state, m, "us"), them: soOrder(state, m, "them") }, done: false, win: null, end: null };
  soSetup(S);
  const me = m.so.order.us.findIndex(p => p.me);
  L(`${m.score[0]} : ${m.score[1]}. 승부는 승부차기로 간다.`, "whistle", { soStart: true, so: { us: [], them: [] } });
  L(fill("동전을 던졌다. {t|이/가} 먼저 찬다.", { t: first === "us" ? (m.fx.usName || TEAM_NAME) : m.fx.opponent.name }), "info");
  if (me >= 0 && me < 5) L(`${staffOf(m, "coach")}: "${pl.name.length === 3 ? pl.name.slice(1) : pl.name}, 너는 ${nth(me + 1)}다. ${me === 0 ? "처음부터 분위기 가져와." : me === 4 ? "마지막은 너한테 맡긴다." : "하던 대로만 차."}"`, "coach");
  else if (me >= 5) L(`다섯 명 안에 내 이름은 없다. 서든데스까지 가면 ${nth(me + 1)}로 나간다.`, "me");
  else L("벤치에서 동료들의 어깨를 바라본다. 할 수 있는 건 손을 모으는 것뿐이다.", "me");
  m.soCut = true;                                        // 화면: 승부차기 자리로 넘어감
  soQueue(state, m); soQueue(state, m);                  // 첫 키커와, 그 뒤에 걸어 나올 다음 키커
}
function soQueue(state, m) {                           // 다음 키커를 경기장에 넣음 (내 차례면 결과는 선택 뒤에)
  const so = m.so, S = m.sim;
  const i = so.seq++, team = i % 2 === 0 ? so.first : so.first === "us" ? "them" : "us";
  const n = Math.floor(i / 2), list = so.order[team], kicker = list[n % list.length];
  const keeper = S.P.find(p => p.team !== team && p.pos === "GK");
  const k = { kicker, keeper, team, no: n + 1, result: null, dir: 0, high: false };
  if (!kicker.me) {
    const avg = list.reduce((a, p) => a + p.st.shoot, 0) / list.length;
    const p = clamp((team === "us" ? so.pu : so.pt) + (kicker.st.shoot - avg) / 250 - (kicker.pos === "GK" ? 0.12 : 0), 0.25, 0.97);
    k.result = rand() < p ? "goal" : rand() < 0.65 ? "save" : "miss";
    k.dir = weighted([[-1, 0.42], [0, 0.16], [1, 0.42]]); k.high = k.dir === 0 && rand() < 0.5;
  }
  (so.queued ||= {})[kicker.name] = k;
  soKick(S, k);
}
const ORD = ["첫", "두", "세", "네", "다섯", "여섯", "일곱", "여덟", "아홉", "열", "열한", "열두"];
const nth = n => `${ORD[n - 1] || n} 번째`;
const soMarks = so => ({ us: so.us.slice(), them: so.them.slice() });
const soTally = so => `${so.us.filter(Boolean).length} : ${so.them.filter(Boolean).length}`;
function soNext(state, m) {
  const S = m.sim, so = m.so;
  if (m.record) S.rec = [];
  const lines = [], t0 = S.t;
  const L = (t, k = "info", extra = {}) => lines.push({ t, k, minute: LENGTH, ts: S.t, ...extra });
  let kind = "line";
  for (let g = 0; g < 3000; g++) {
    const n0 = S.ev.length;
    simStep(S);
    for (let i = n0; i < S.ev.length; i++) {
      const e = S.ev[i];
      if (e.type === "soSet") {
        const k = so.queued?.[e.by];
        if (!e.me) L(`${e.team === "us" ? "우리" : "상대"} ${k?.no ? nth(k.no) + " " : ""}키커 ${e.by}. 공을 내려놓고 뒤로 물러선다.`, e.team === "us" ? "us" : "them");
      }
      if (e.type === "soDone" && !so.done) soQueue(state, m);   // 앞 키커가 공 앞으로 가면 그다음 키커가 걸어 나오기 시작 (승부가 나면 돌려보냄)
      if (e.type === "soShot") {
        const ok = e.result === "goal", t = e.team;
        so[t].push(ok);
        const sideW = e.dir < 0 ? "왼쪽" : e.dir > 0 ? "오른쪽" : "가운데";
        const kv = { k: e.keeper, w: sideW };
        const txt = fill(e.me
          ? (ok ? pick(["골망이 출렁인다! 들어갔다!", "{k|이/가} 반대로 몸을 날렸다. 들어갔다!"])
            : e.result === "save" ? "{k}의 손에 걸렸다… 막혔다." : e.high ? "공이 크로스바 위로 날아간다…" : "골대 옆으로 빗나간다…")
          : ok ? (e.dir === 0 ? (e.high ? "가운데 위로 꽂았다. 들어갔다." : "가운데로 낮게. 골키퍼는 이미 몸을 날렸다. 들어갔다.") : "{w} 구석. 들어갔다.") : e.result === "save" ? "{k|이/가} 막아 냈다!" : e.high ? "크로스바를 넘어간다!" : "골대를 벗어났다!", kv);
        L(`${txt} (${soTally(so)})`, e.me ? (ok ? "me-good" : "me-bad") : t, { so: soMarks(so) });
        if (e.me) { m.my.so = ok; }
        const w = soDecided(so);
        if (w) { so.done = true; so.win = w; so.end = S.t + 1.6; soCancelNext(S); }
      }
    }
    if (so.end != null && S.t >= so.end) {
      const a = so.us.filter(Boolean).length, b = so.them.filter(Boolean).length;
      L(`승부차기 ${a} : ${b}. ${so.win === "us" ? "이겼다! 다 같이 골문 쪽으로 달려간다!" : "졌다… 상대 선수들이 골문 쪽으로 뛰어간다."}`, "whistle", { so: soMarks(so), soEnd: so.win });
      for (const p of S.P) if (p.team === so.win && p.pos !== "GK") p.ov = { x: 93 + rand() * 4, y: 30 + rand() * 8, v: 7.4, recv: false, carry: false, plan: false, keep: true, stage: false };   // 이긴 팀은 마지막 키커·골키퍼 쪽으로 달려가 모임
      m.so = so; m.done = true; kind = "ft";
      for (let i = 0; i < 20; i++) simStep(S);              // 달려가는 모습 조금 더
      break;
    }
    if (!m.done && soReady(S) && S.so.cur.kicker.me) { soPending(state, m); kind = "moment"; break; }
    if (S.t - t0 >= CHUNK) break;
  }
  m.feed.push(...lines);
  const frames = m.record ? S.rec : [];
  if (m.record) S.rec = [];
  const cut = !!m.soCut; m.soCut = false;
  return { kind, lines, frames, cut };
}
function soPending(state, m) {
  const so = m.so, pl = state.player, S = m.sim;
  const no = so.us.length + 1, a = so.us.filter(Boolean).length, b = so.them.filter(Boolean).length;
  const usLeft = Math.max(0, 5 - so.us.length), themLeft = Math.max(0, 5 - so.them.length);
  const sudden = so.us.length >= 5;
  const mustScore = sudden ? b > a : b > a + usLeft - 1 && so.them.length >= so.us.length;   // 못 넣으면 끝
  const winIt = sudden ? so.them.length > so.us.length && a === b : a + 1 > b + themLeft;     // 넣으면 끝
  const pres = (mustScore ? -0.04 : 0) + (sudden ? -0.02 : 0);
  const p0 = c => { let s = 0, w = 0; for (const [path, k] of Object.entries(c.stats)) { s += getPath(pl.stats, path) * k; w += k; } s /= w;
    return clamp(c.base + (s - 50) / 120 + (pl.stats.mental.confidence - 50) / 500 + conditionOf(pl).match * 0.5 + pres + (hasTrait(pl, "setPiece") ? 0.05 : 0), 0.42, 0.94); };   // 세트피스 장인
  const keeper = S.so.cur.keeper.name;
  const text = fill(`${nth(no)} 키커, 나다. ${soTally(so)}. ${mustScore ? "못 넣으면 끝이다. " : winIt ? "넣으면 이긴다. " : ""}공을 내려놓는다. {k|이/가} 골라인 위에서 양팔을 벌린다.`, { k: keeper });
  const list = SO_CHOICES.map(c => ({ ...c, win: "goal", lose: "miss" }));
  const choices = list.map(c => { const p = p0(c); return { label: c.label, p, signature: false, level: p >= 0.65 ? "높음" : p >= 0.4 ? "보통" : "낮음", timing: null, follow: false }; });
  m.pending = { so: true, sit: { id: "shootout", poss: "us", text: [text], choices: list }, list, vars: {}, text, choices, ball: [S.ball.x, S.ball.y], ctx: { cat: "set:so", poss: "us" } };
}
function soResolve(state, m, ci, timing) {
  const pd = m.pending, c = pd.list[ci], S = m.sim;
  const ok = rand() < pd.choices[ci].p;
  const result = ok ? "goal" : pick(c.lose);
  const dir = c.aim === "center" ? 0 : rand() < 0.5 ? -1 : 1;
  soSetResult(S, result, dir, c.aim === "center");
  m.pending = null;
  if (m.autoNext) m.autoNext = false;                  // 승부차기 선택은 평점·선택 기록에 넣지 않음 (밸런스 그대로)
  const lines = [{ t: pd.text, k: "me", minute: LENGTH, ts: S.t, fast: true }, { t: `▶ ${c.label}`, k: "me", minute: LENGTH, ts: S.t }];
  m.feed.push(...lines);
  return { lines, ok, outcome: ok ? "goal" : "miss", act: "so" };
}

const VALUE = { goal: 1, chip: 0.45, shot: 0.35, head: 0.3, assist: 0.45, killPass: 0.55, keyPass: 0.3, win: 0.3, keep: 0.1, miss: 0, turnover: -0.12, danger: -0.38,
  tapIn: 0.6, pk: 1, matePk: 0.6, setPiece: 0.2, offside: -0.05, pkAgainst: -0.75, longShot: 0.2, acro: 0.35, card: -0.15, decoy: 0.25 };
export function autoChoice(m) {
  const pd = m.pending;
  if (pd.so) return pd.choices.reduce((bi, c, i, a) => (c.p > a[bi].p ? i : bi), 0);   // 승부차기: 가장 자신 있는 쪽
  let best = 0, bestV = -9;
  pd.list.forEach((c, i) => {
    const p = pd.choices[i].p;
    const v = p * (VALUE[c.win] ?? 0) + (1 - p) * (VALUE[c.lose] ?? 0);
    if (v > bestV) { bestV = v; best = i; }
  });
  return best;
}

export function autoPlay(state, m, { untilShootout = false } = {}) {
  let guard = 0;
  m.autoAll = true;
  autoBaseTactic(state, m);            // 화면 없이 진행할 때: 발언권이 있으면 감독님이 전술을 정해 둔다 (전·하프타임 대기 없음)
  while (!m.done && guard++ < 5000) {
    if (untilShootout && m.so) { m.autoAll = false; return; }   // '결과만 보기'도 승부차기는 건너뛰지 않음
    if (m.pending) resolve(state, m, autoChoice(m));
    else next(state, m);
  }
}

const rec0 = state => state.record;

// 경기 중 부상 문장
const INJURY_LINES = {
  ankle: { cause: "경기 중 상대 태클에 발목이 꺾였다.",
    lines: ["{me|이/가} 상대 태클에 걸려 넘어졌다. 발목을 붙잡고 일어나지 못한다.", "착지하던 {me}의 발목이 안쪽으로 꺾였다. 표정이 일그러진다."],
    after: ["동료의 부축을 받아 절뚝이며 경기장을 빠져나간다.", "벤치에서 얼음찜질을 한다. 발목이 금세 부어오른다."] },
  hamstring: { cause: "전력 질주 중 허벅지 뒤가 당겼다.",
    lines: ["전력으로 뛰던 {me|이/가} 갑자기 멈춰 선다. 허벅지 뒤를 잡는다.", "{me|이/가} 공을 쫓다가 다리를 절기 시작한다. 햄스트링이다."],
    after: ["더 뛰겠다고 했지만 감독님은 고개를 저으셨다.", "벤치에 앉아 수건을 머리에 덮는다."] },
  knee: { cause: "몸싸움 끝에 무릎을 다쳤다.",
    lines: ["경합 끝에 넘어진 {me|이/가} 무릎을 감싸 쥔다. 경기가 멈췄다.", "{me}의 무릎이 상대와 부딪혔다. 쉽게 일어나지 못한다."],
    after: ["들것이 들어왔다. 관중석이 조용해진다.", "부축을 받고 나가며 하늘을 올려다본다."] },
};

// ── 경기 끝 ─────────────────────────
export function finishMatch(state, m) {
  if (m.seen && Object.keys(m.seen).length) { const r = recentOf(state); r.push(Object.keys(m.seen)); while (r.length > RECENT_N) r.shift(); }
  const p = state.player, fx = m.fx;
  m.stats.poss = possShare(m);
  const [gf, ga] = m.score;
  let shootout = null;
  if (fx.ko && gf === ga && m.so?.done) shootout = { win: m.so.win === "us", us: m.so.us.filter(Boolean).length, them: m.so.them.filter(Boolean).length, ...(m.my.so != null ? { me: m.my.so } : {}) };   // me: 내 킥이 들어갔나 (찼을 때만)   // 경기장에서 찬 승부차기
  else if (fx.ko && gf === ga) {
    const pw = 0.5 + (m.ours - m.theirs) / 80 + (m.onPitch ? (p.stats.tech.shoot - 50) / 400 : 0);
    const win = chance(clamp(pw, 0.2, 0.8));
    const k = int(3, 5);
    shootout = win ? { win, us: k, them: k - 1 } : { win, us: k - 1, them: k };
    m.feed.push({ t: `승부차기 ${shootout.us} : ${shootout.them}. ${win ? "이겼다!" : "졌다…"}`, k: win ? "goal-us" : "goal-them", minute: LENGTH });
  }

  noteOpp(state, m);                               // 상대 에이스 맞대결 기록
  state.meetingBuff = null;
  let minutes = m.status === "start" ? LENGTH : m.status === "sub" ? LENGTH - m.minIn : 0;
  if (m.injured) minutes = Math.max(1, m.injured.minute - (m.status === "sub" ? m.minIn : 0));
  if (m.subbedOff) minutes = m.subbedOff.minute;
  // 후반 승부처 골 (55분 이후, 동점을 만들거나 앞서게 한 내 골)
  let clutch = 0;
  { let a = 0, b = 0;
    for (const g of m.goalsLog.slice().sort((x, y) => x.minute - y.minute)) {
      if (g.team === "us") { const before = a - b; a++; if (g.me && g.minute >= 55 && before <= 0 && a - b >= 0) clutch++; } else b++;
    } }
  if (clutch) rec0(state).clutchGoals = (rec0(state).clutchGoals || 0) + clutch;
  let rating = null;
  if (minutes > 0) {
    // 포지션마다 평점이 고르게 (공격수는 골 하나에 평점이 크게 뛰어 최우수 선수를 거의 독차지했음 → 조금 줄이고, 수비수는 무실점·수비 기여를 더 쳐 줌)
    let r = 6.1 + m.my.delta * 0.66 * (CAL.rk[p.position] ?? 1) + (gf > ga ? 0.3 : gf < ga ? -0.3 : 0) + normal(0, 0.2);
    if (p.position === "DF" && ga === 0) r += CAL.dfCS;
    if (p.position === "DF" && ga >= 3) r -= 0.2;
    if (minutes < 25) r = 6 + (r - 6) * 0.6;
    rating = Math.round(clamp(r, 4, 10) * 10) / 10;
  }
  const result = gf > ga ? "승" : gf < ga ? "패" : (shootout ? (shootout.win ? "승" : "패") : "무");
  const mom = rating != null && rating >= 8 && result !== "패";

  // 동료 평점과 경기 최우수 선수 (진 경기면 상대 팀에서 나옴)
  const team = [], seenN = new Set([p.name]);
  for (const x of [...(m.lineupStart || []), ...m.lineup]) {
    if (seenN.has(x.name)) continue; seenN.add(x.name);
    const late = m.lineupStart && !m.lineupStart.some(y => y.name === x.name);      // 교체로 들어온 선수
    const g = m.goalsLog.filter(z => z.team === "us" && z.name === x.name).length;
    const a = m.goalsLog.filter(z => z.team === "us" && z.assist === x.name).length;
    let r = 6.3 + (result === "승" ? 0.3 : result === "패" ? -0.3 : 0) + normal(0, 0.42) + g * 0.9 + a * 0.5
      + (x.pos === "DF" && ga === 0 ? 0.3 : 0) - (x.pos === "DF" && ga >= 3 ? 0.25 : 0);
    if (late) r = 6.2 + (r - 6.2) * 0.6;
    team.push({ name: x.name, number: x.number, pos: x.pos, r });
  }
  team.push({ name: m.gk.us, number: 1, pos: "GK", r: 6.3 + (ga === 0 ? 0.6 : -0.2 * Math.max(0, ga - 1)) + (m.stats.them.on - ga) * 0.12 + normal(0, 0.35) });
  team.forEach(t => { t.r = Math.round(clamp(t.r, 4.5, 9.6) * 10) / 10; });
  let momName = null, momTeam = "us";
  if (result === "패") {
    momTeam = "them";
    const sc = {}; for (const z of m.goalsLog) if (z.team === "them") sc[z.name] = (sc[z.name] || 0) + 1;
    momName = Object.entries(sc).sort((x, y) => y[1] - x[1])[0]?.[0] || m.oppAce?.name || pick(m.oppPlayers).name;
  } else if (mom) {
    team.forEach(t => { if (t.r >= rating) t.r = Math.round((rating - 0.1) * 10) / 10; });
    momName = p.name;
  } else {
    const top = team.slice().sort((x, y) => y.r - x.r)[0];
    if (rating != null && top.r <= rating) top.r = Math.min(10, Math.round((rating + 0.1) * 10) / 10);
    momName = top.name;
  }
  if (minutes > 0) team.push({ name: p.name, number: p.number, pos: p.position, r: rating, me: true });
  const ORD = { GK: 0, DF: 1, MF: 2, FW: 3 };
  m.teamRatings = team.sort((x, y) => ORD[x.pos] - ORD[y.pos] || y.r - x.r);
  m.mom = { name: momName, team: momTeam };

  const rec = state.record;
  if (minutes > 0) {
    rec.apps++; if (m.status === "start") rec.starts++;
    rec.goals += m.my.goals; rec.assists += m.my.assists; rec.ratings.push(rating);
    rec.setPieces = (rec.setPieces || 0) + (m.my.setOk || 0) + (m.my.so === true ? 1 : 0);   // 세트피스 성공 ('세트피스 장인')
    if (mom) rec.mom = (rec.mom || 0) + 1;
    state.relations.coach = clamp(state.relations.coach + (rating - 6.6) * 0.8, 0, 100);
    p.condition.fatigue = clamp(p.condition.fatigue + (fx.jn ? 9 : 16) * minutes / LENGTH, 0, 100);   // 소년체전은 하루 걸러 한 경기씩
    if (m.my.goals) applyGain(state, "mental.confidence", m.my.goals * 1.2, { raw: true });
    applyGain(state, "mental.competitive", 0.4, { raw: true });
    if (rating >= 7.5) applyGain(state, "mental.confidence", 0.5, { raw: true });
    if (rating < 5.8) applyGain(state, "mental.confidence", -0.6, { raw: true });
  }
  p.condition.morale = clamp(p.condition.morale + (result === "승" ? 6 : result === "패" ? (hasTrait(p, "moodMaker") ? -2 : -5) : 0)
    + (m.onPitch ? 0 : -3) + (mom ? 5 : 0), 0, 100);

  const notes = applyResult(state, fx, gf, ga, { shootoutWin: shootout?.win ?? null, rating,
    my: { goals: m.my.goals, assists: m.my.assists, ok: m.my.successes, n: m.my.decisions, pos: p.position, phys: m.physGap || 0 } });

  const res = {
    turn: m.turn, grade: m.grade, comp: fx.compLabel, compId: fx.comp, round: fx.round, official: fx.official,
    opponent: fx.opponent.name, gf, ga, result, status: m.status, minutes, goals: m.my.goals, assists: m.my.assists,
    rating, reason: m.reason, shootout, mom, momName, school: fx.school?.name || null,
    possession: m.stats.poss, shots: [m.stats.us.shots, m.stats.them.shots], involved: m.my.involved || 0, stops: m.my.stops || 0,
    injury: m.injured || null, subbedOff: !!m.subbedOff, clutch, elementary: !!fx.elementary, ko: !!fx.ko,
    decisions: m.my.decisions, successes: m.my.successes, detail: m.detailKey || null, big: !!(fx.tournament || fx.comp === "hs"),
  };
  if (nemesisAfter(state, fx, res, m)) res.nemesis = m.nemesisOn;                    // 맞수와의 맞대결 기록·메일
  DEV.onFinish?.(m, res);                          // 시험 도구가 경기 내용을 들여다볼 때만
  rec.matches.push(res);
  matchMails(state, m, res, notes);
  res.notes = notes.map(n => typeof n === "string" ? n : n.title);
  return res;
}
// 점검 도구용 (tools/dev): 장면 조건 함수
export const _dev = { holderOk: (ctx, s, S, m) => holderOk(ctx, s, S, m), newSceneOk: (ctx, sc, S, m) => newSceneOk(ctx, sc, S, m), sitCat: s => sitCat(s), canSit: (state, m, s) => canSit(state, m, s) };

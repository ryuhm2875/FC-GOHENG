// 경기장 시뮬레이션: 22명과 공이 실제로 움직이며 경기를 만듭니다. 화면과 상관없는 순수 모듈.
// 같은 코드가 경기 화면(프레임을 기록해 그림)과 자동 진행(기록 없이 빠르게) 둘 다에서 돕니다.
// 좌표는 늘 우리 팀이 오른쪽(+x)으로 공격하는 기준 (105×68). 후반 진영 교체는 화면에서만 뒤집습니다.
// 난수는 rng.js만 씁니다 (같은 시드면 같은 경기).
import { rand, range, int, clamp } from "../rng.js";
import { PLAYS } from "../../data/match.js";

export const DT = 0.1;                      // 한 틱 (초)
export const RATE = 20;                     // 시뮬레이션 1초 = 경기 시간 20초
export const HALF_T = 35 * 60 / RATE;       // 전반 길이 (시뮬레이션 초)

// 박스 안 반칙은 공을 가진 팀(공격 팀)에 따라 따로 (§98): 우리 팀이 상대 박스에서 공을 잡으면 수비가 더 자주 발을 넣고(PK 3~4경기에 1번),
// 상대가 우리 박스에서 공을 잡으면 우리 수비는 견디며 섣불리 들어가지 않는다(상대 PK 줄임). 열쇠는 공격 팀 이름.
const PEN_FOUL = { us: 16, them: 6 };       // 박스 안 반칙은 다른 곳의 몇 배인가 (§93·§94에서 16배 하나로 쓰던 값)
let BOX_CUT = { us: 0.45, them: 0.22 };     // 박스 안에서 맞서는 중에도 수비가 견디지 않고 발을 넣는 정도 (§94의 0.18 하나를 팀별로)
const boxCutOf = t => (typeof BOX_CUT === "number" ? BOX_CUT : BOX_CUT[t]);   // setSimK("boxCut")로 예전처럼 한 값에 걸 수 있게
const ROLES = { GK: ["GK"], DF: ["LB", "LCB", "RCB", "RB"], MF: ["LM", "LCM", "RCM", "RM"], FW: ["ST1", "ST2"] };
// 4-4-2. 자기 진영 기준 [수비 라인에서 앞으로 몇 m, 좌우 비율]. d 수비할 때, a 공격할 때
const FORM = {
  LB: { d: [0, -0.88], a: [20, -0.95] }, LCB: { d: [0, -0.3], a: [0, -0.42] }, RCB: { d: [0, 0.3], a: [0, 0.42] }, RB: { d: [0, 0.88], a: [14, 0.95] },
  LM: { d: [11, -0.92], a: [30, -0.6] }, LCM: { d: [11, -0.28], a: [11, -0.14] }, RCM: { d: [11, 0.28], a: [19, 0.2] }, RM: { d: [11, 0.92], a: [31, 0.88] },
  ST1: { d: [24, -0.2], a: [41, -0.14] }, ST2: { d: [22, 0.22], a: [38, 0.24] },
};
// 상대 포메이션: 자리 이름(역할)은 4-4-2 그대로 두고 서는 위치만 바꿈 (역할에 달린 움직임 코드를 그대로 쓰려고).
//  4-2-3-1: ST2가 공격형 미드필더, 중앙 미드필더 둘은 조금 아래(더블 볼란치), 측면 미드필더는 2선 윙어
//  4-3-3:   측면 미드필더가 높은 윙어, ST2가 왼쪽 중앙 미드필더(8번), LCM이 가운데 수비형, RCM이 오른쪽 8번
//  3-5-2:   LB·RB가 좌우 센터백, LCB가 가운데 센터백, RCB가 수비형 미드필더, 측면 미드필더가 윙백 (수비 땐 수비 라인까지 내려와 5백)
//  wb: 측면을 맡는 선수가 측면 수비가 아니라 측면 미드필더(윙백) → 오버래핑·쫓아가기 측면 수비 올리기를 안 함
export const FORMS = {
  "442": { label: "4-4-2", t: FORM },
  "4231": { label: "4-2-3-1", am: true, t: { ...FORM,
    LCM: { d: [8, -0.2], a: [9, -0.16] }, RCM: { d: [8, 0.2], a: [13, 0.18] },
    LM: { d: [13, -0.9], a: [32, -0.72] }, RM: { d: [13, 0.9], a: [32, 0.78] },
    ST2: { d: [17, 0.14], a: [30, 0.1] }, ST1: { d: [27, -0.1], a: [42, -0.04] } } },
  "433": { label: "4-3-3", mid8: true, t: { ...FORM,
    LCM: { d: [7, 0], a: [9, 0] }, RCM: { d: [13, 0.34], a: [22, 0.3] }, ST2: { d: [13, -0.34], a: [23, -0.3] },
    LM: { d: [17, -0.88], a: [40, -0.86] }, RM: { d: [17, 0.88], a: [40, 0.86] },
    ST1: { d: [25, 0], a: [43, 0] } } },
  "352": { label: "3-5-2", wb: true, notBack: ["RCB"], t: { ...FORM,
    LB: { d: [0, -0.58], a: [0, -0.7] }, LCB: { d: [-1, 0], a: [-2, 0] }, RB: { d: [0, 0.58], a: [0, 0.7] }, RCB: { d: [8, 0.05], a: [11, 0.04] },
    LM: { d: [1, -0.98], a: [32, -0.95] }, RM: { d: [1, 0.98], a: [32, 0.95] },   // 수비 땐 shape()에서 공 쪽 윙백은 앞으로 나가고 반대쪽은 라인으로
    LCM: { d: [11, -0.34], a: [16, -0.32] }, RCM: { d: [11, 0.34], a: [19, 0.3] },
    ST1: { d: [24, -0.18], a: [41, -0.14] }, ST2: { d: [22, 0.2], a: [38, 0.22] } } },
};
// 수비 블록 높이: [공에서 몇 m 뒤에 라인, 라인 최소, 라인 최대] (자기 골문에서 잰 거리)
const BLOCK = { low: [24, 9, 24], mid: [25, 16, 38], high: [21, 24, 50], deep: [23, 11, 29] };   // deep: 역습형 (자기 진영에서 기다림)
const KICKOFF_X = { GK: 4, DF: 25, MF: 37, FW: 47 };
const JOG = 6.2, RUN = 7.4, SPRINT = 8.6, DRIB = 6.2;

// ── 날씨·후반 피로 (경기 맛만 조금 바꿈: 승부 계산의 큰 틀은 그대로) ──
// roll: 흘러가는 공이 한 틱(0.1초)에 남기는 속도 비율 (작을수록 빨리 멈춤) / err: 패스가 빗나갈 확률에 더하는 값
// shot: 슈팅 기대 득점에 곱하는 값 / fat: 후반 다리 무거움에 곱하는 값 / drift: 바람 부는 날 공중볼이 옆으로 밀리는 최대 거리(m)
const WX = {
  clear: { err: 0,     shot: 1,     roll: 0.8,  fat: 1 },
  rain:  { err: 0.012, shot: 0.975, roll: 0.84, fat: 1.05 },    // 젖은 공·젖은 잔디: 패스가 조금 미끄러지고 공이 조금 더 굴러감
  wind:  { err: 0.008, shot: 0.99,  roll: 0.8,  fat: 1,    drift: 1.2 },   // 바람: 긴 공이 조금 밀림
  hot:   { err: 0.004, shot: 0.99,  roll: 0.78, fat: 1.3 },     // 더위: 공은 덜 굴러가고 다리는 더 무거움
  cold:  { err: 0.006, shot: 0.985, roll: 0.83, fat: 1.1 },     // 추위: 몸이 굳어 패스·슈팅이 조금 무디고 공은 단단한 땅에서 더 굴러감
};
const wxOf = S => WX[S.wx] || WX.clear;
// 후반 중반부터 다들 다리가 무거워짐: 이동·스프린트가 조금씩 느려져 자연스럽게 공간이 생긴다
// (장면 연출·대본·승부차기는 그대로: 그때는 속도를 줄이지 않음)
// 선수마다 체력(sta)이 달라서, 여기서는 "보통 체력 선수가 얼마나 느려지나"만 셈: 실제 속도 = 1 - 이 값 × sta
function legDrop(S) {
  if (S.stage || S.so) return 0;
  const k = clamp((playT(S) * RATE / 60 - 46) / 22, 0, 1);        // 46분부터 68분까지 서서히
  return 0.055 * k * wxOf(S).fat;
}
// 선수 몸 (§A): pace 빠르기 배율(1이 보통), sta 후반 피로 배율(1이 보통, 작을수록 덜 지침), bod 몸싸움(0이 보통, 능력치 점수 차)
// 셋 다 보통이면 예전 계산과 한 자리도 다르지 않음. 장면 연출·대본·승부차기 중에는 빠르기를 쓰지 않음 (연출 시간이 어긋나지 않게)
const PACE_LO = 0.92, PACE_HI = 1.08, BOD_K = 150, PACE_MAXV = 9.5;
const freePlay = S => !S.stage && !S.so && !S.scur && !S.script.length;

// 대본 목표 (모양을 하나로 맞춰 두면 빨라짐)
const OV = (x, y, v, f = "") => ({ x, y, v, recv: f === "recv", carry: f === "carry", plan: f === "plan", keep: f === "keep", stage: f === "stage" });
const other = t => (t === "us" ? "them" : "us");
const dirOf = t => (t === "us" ? 1 : -1);
const ox = (t, x) => (t === "us" ? x : 105 - x);          // 그 팀 기준 x (늘 +x로 공격)
const oy = (t, y) => (t === "us" ? y : 68 - y);
const hyp = (a, b) => Math.sqrt(a * a + b * b);
const sig = x => 1 / (1 + Math.exp(-x));

// 그 팀 기준 좌표에서 이 자리에서 공을 가졌을 때의 위협 (골까지 가까울수록 큼)
function threat(ax, ay) {
  const dx = Math.max(0.5, 105 - ax), dy = Math.abs(34 - ay), d = hyp(dx, dy), c = dx / d;
  return 0.6 * Math.exp(-d / 10) * (0.3 + 0.7 * c * c) + 0.025 * Math.exp(-d / 40);
}
// 슈팅 기대 득점 (그 팀 기준 좌표)
export const setSimK = kv => { for (const [k, v] of Object.entries(kv)) { if (k === "potU") POT_U = v; else if (k === "potP") POT_P = v; else if (k === "fkQ") FK_Q = v; else if (k === "boxCut") BOX_CUT = v; else if (k === "boxCutUs") BOX_CUT = { ...(typeof BOX_CUT === "object" ? BOX_CUT : { us: BOX_CUT, them: BOX_CUT }), us: v }; else if (k === "boxCutThem") BOX_CUT = { ...(typeof BOX_CUT === "object" ? BOX_CUT : { us: BOX_CUT, them: BOX_CUT }), them: v }; else if (k === "penFoulUs") PEN_FOUL.us = v; else if (k === "penFoulThem") PEN_FOUL.them = v; else if (k in OUT_K) OUT_K[k] = v; } };   // 점검 도구용 (SIMK="potP:0,crossBlock:0")
export const OUT_K = { headBehind: 0.3, crossBlock: 0.3, touchTackle: 0.7, clearTouch: 0.5, errTouch: 0.7, cutTouch: 0.55 };   // §90 공이 라인 밖으로 나가는 경우 (tools/dev/shot-audit.mjs 재개 수)
export let POT_U = 0.25, POT_P = 0.2, FK_Q = 3.2;   // §90 중거리 시도 선택 가치·득점 배율, 직접 프리킥 득점 배율 (tools/dev/shot-audit.mjs로 맞춤). §92 박스 앞 직접 프리킥 골 20% (±2%p)
export const POT_Q = 1;
export function xgAt(ax, ay) {
  const dx = Math.max(0.5, 105 - ax), dy = Math.abs(34 - ay), d = hyp(dx, dy);
  const cos = dx / d;
  return clamp(0.95 * Math.exp(-0.135 * d) * (0.3 + 0.7 * cos * cos), 0.004, 0.7);
}

// ── 만들기 ──
// cfg.players: [{ id, team, pos, name, number, me, st: { pass, shoot, drib, def, jump } }]
// cfg.str: { us, them } 팀 전력. cfg.style: { us, them } 성향 (press, block, long, cross, counter, keep, rough, ace)
export function createSim(cfg) {
  const P = cfg.players.map(p => {
    const [, pos, i] = p.id.split("-");
    const role = ROLES[pos][+i] || pos;
    return { id: p.id, team: p.team, pos: p.pos, name: p.name, number: p.number, me: !!p.me, st: { pass: 50, shoot: 50, drib: 50, def: 50, jump: 50, ...p.st },
      longShot: !!p.longShot, ace: !!p.ace, pace: clamp(p.pace ?? 1, PACE_LO, PACE_HI), sta: clamp(p.sta ?? 1, 0.4, 1.6), bod: clamp(p.bod ?? 0, -20, 20), qMul: p.qMul || null, slot: p.slot ?? null, tune: p.tune || [0, 0, 0],   // tune: 세부 포지션 [공격, 수비] 앞뒤 조정, [2] 공격할 때 터치라인 쪽으로 (m)
      role, ri: RI[role], runner: ["ST1", "ST2", "LM", "RM"].includes(role), x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0, v: JOG, ov: null, stun: 0, cool: 0,
      press: false, held: false, pressedAt: 0, eng: 0, waitT: 0,
      runUntil: 0, runTo: [0, 0], overlap: false, ovStay: 0, boxRun: false, cRun: false,   // 경기 중에 쓰는 값도 처음부터 만들어 둠 (객체 모양이 바뀌면 느려짐)
      ph: [rand() * 6.3, rand() * 6.3, rand() * 6.3, rand() * 6.3] };
  });
  const S = {
    P, t: 0, half: 1, ball: { x: 52.5, y: 34, z: 0, fl: null }, holder: null, poss: "us", last: null, lastTeam: "us",
    str: { ...cfg.str }, form: { us: "442", them: "442", ...(cfg.form || {}) }, style: { us: {}, them: {}, ...cfg.style }, block: { us: "mid", them: "mid", ...(cfg.blocks || {}) },
    ev: [], rec: null, phase: "play", restart: null, decideAt: 0, script: [], scur: null, stage: null, noFoulUntil: 0,
    pass: null, chain: [], possT: { us: 0, them: 0 }, flow: 0, bias: null, gkHold: 0, stopped: false, kickTeam: "us",
    pickOnly: null, trace: null, traceEnd: false, onTick: null, lastRestart: null, deflect: null, wonAt: null, wonBy: null, lastClear: false, oneOn: null, sw: { us: { hi: 0, deep: 0, said: -1 }, them: { hi: 0, deep: 0, said: -1 } }, gegenAt: null,
    gs: { us: { cur: null, want: null, k: 0, said: false, fb: null }, them: { cur: null, want: null, k: 0, said: false, fb: null } },
    spVar: !!cfg.spVar, fShot: null, gsOn: !!cfg.gsOn, sc: { us: 0, them: 0 }, surge: { us: -1, them: -1 }, surgeSaid: { us: true, them: true }, openSaid: false,   // 경기 국면(점수·시간): lock 잠그기 / chase 쫓아가기 / open 난타전, k는 0→1로 천천히. surge 몰아치기: 골 넣은 팀이 그 뒤 4분(경기 시간) 압박형처럼
    shot: null, pending: null, clockOff: 0, tk: cfg.tk ?? 0.32, ik: cfg.ik ?? 0.8, prog: cfg.prog ?? 0.00045, dw: cfg.dw ?? 17, ft: cfg.ft ?? 1, brk0: cfg.brk ?? 1,
    wx: cfg.weather && WX[cfg.weather] ? cfg.weather : "clear",   // 날씨 (연출이 아니라 실제 움직임·패스·슈팅에 조금 영향)
    gkStyle: { us: cfg.gkStyle?.us || null, them: cfg.gkStyle?.them || null }, shotVar: !!cfg.shotVar,   // §132 골키퍼 성향, 슈팅이 어떻게 안 들어갔는지
  };
  S.GK = P.filter(p => p.pos === "GK");
  kickoffSetup(S, "us", true);
  return S;
}
export const meOf = S => S.P.find(p => p.me) || null;
export const gkOf = (S, team) => S.P.find(p => p.team === team && p.pos === "GK");
export const playT = S => S.t - (S.clockOff || 0);        // 추가시간을 뺀 경기 시계
export const minuteOf = S => Math.min(70, Math.floor(playT(S) * RATE / 60));

function emit(S, type, o = {}) { S.ev.push({ type, t: S.t, minute: minuteOf(S), ...o }); }

// ── 공 ──
function launch(S, x1, y1, { air = false, T, h, shot = false, kind = "pass", to = null, then = null, zE = 0 } = {}) {
  const b = S.ball, d = hyp(x1 - b.x, y1 - b.y);
  if (kind === "clear") S.clearT = S.t;                    // 걷어 낸 시각 (세컨드볼 공격, §130)
  const T0 = T ?? (shot ? 0.1 + d / 25 : air ? 0.35 + d / 26 : 0.12 + d / 15.5);
  b.fl = { x0: b.x, y0: b.y, x1, y1, T: Math.max(0.12, T0), u: 0, air, h: h ?? Math.min(8, 0.8 + d * 0.13), z0: b.z || 0, kind, to, then, zE };   // zE: 날아가 닿는 높이 (크로스바, §132)
  S.holder = null;
  return b.fl.T;
}
function ballAt(S, u) {                   // 비행 중 u(0~1) 시점의 공 자리
  const f = S.ball.fl, e = f.air ? u : 1 - (1 - u) * (1 - u);
  return [f.x0 + (f.x1 - f.x0) * e, f.y0 + (f.y1 - f.y0) * e];
}
function moveBall(S) {
  const b = S.ball, f = b.fl;
  if (!f) {
    const h = S.holder;
    if (h) {                                 // 발밑에서 따라감
      const fx = clamp(h.x + dirOf(h.team) * 0.8, 0.3, 104.7), fy = h.y;
      const dx = fx - b.x, dy = fy - b.y, d = hyp(dx, dy);
      const step = Math.min(d, 40 * DT + (d < 2 ? d : 0));
      if (d > 0.001) { b.x += dx / d * step; b.y += dy / d * step; }
      b.z *= 0.4;
    } else if (b.roll) {                     // 흘러가는 공은 천천히 멈춤 (젖은 잔디는 더 굴러가고, 마른 잔디는 조금 일찍 멈춤)
      b.x += b.roll[0] * DT; b.y += b.roll[1] * DT;
      const k = wxOf(S).roll;
      b.roll[0] *= k; b.roll[1] *= k;
      if (hyp(b.roll[0], b.roll[1]) < 0.3) b.roll = null;
    }
    return;
  }
  f.u = Math.min(1, f.u + DT / f.T);
  const [x, y] = ballAt(S, f.u);
  b.x = x; b.y = y;
  b.z = (f.air ? f.h * 4 * f.u * (1 - f.u) : 0) + f.z0 * Math.max(0, 1 - f.u * 3) + f.zE * f.u;
  if (f.u >= 1) {
    b.fl = null; b.z = f.zE;
    const cb = f.then; f.then = null;
    cb?.(S);
  }
}
function give(S, p) {
  if (S.trace) { const d = hyp(p.x - S.ball.x, p.y - S.ball.y); if (d > 3) S.trace.push({ t: S.t, k: "glide", p: p.name, d, scur: S.scur?.name || null }); }   // 점검용: 공이 멀리서 붙음
  S.holder = p; S.ball.fl = null; S.ball.roll = null; S.pending = null; p.held = false; p.pressedAt = 0;
  if (S.pickOnly === p) S.pickOnly = null;
  for (const q of S.P) if (q.ov && (q.ov.recv || q.ov.carry)) q.ov = null;
  if (S.poss !== p.team) { S.poss = p.team; S.chain = []; endPlan(S); S.wonAt = S.t; S.wonBy = p; }
  S.last = p; S.lastTeam = p.team;
  S.decideAt = S.t + (p.pos === "GK" ? range(0.7, 1.3) : range(0.25, 0.5));
}
function loose(S, vx = 0, vy = 0) { S.holder = null; S.ball.fl = null; S.ball.roll = vx || vy ? [vx, vy] : null; S.pending = null; for (const q of S.P) if (q.ov && (q.ov.recv || q.ov.carry)) q.ov = null; }

// ── 대형 ──
const ROLE_LIST = ["GK", "LB", "LCB", "RCB", "RB", "LM", "LCM", "RCM", "RM", "ST1", "ST2"];
const RI = Object.fromEntries(ROLE_LIST.map((r, i) => [r, i]));
const FAF = {}, FDF = {};
for (const [k, f] of Object.entries(FORMS)) { FAF[k] = ROLE_LIST.map(r => f.t[r]?.a || [0, 0]); FDF[k] = ROLE_LIST.map(r => f.t[r]?.d || [0, 0]); }
const formOf = (S, team) => FORMS[S.form?.[team]] || FORMS["442"];
// 공격수(4-2-3-1 공격형 미드필더·4-3-3 8번인 ST2는 빼고)는 자기 진영 깊은 곳까지 공을 쫓아 내려가 압박하지 않음 (공격수가 우리 박스 안까지 따라 들어가던 것)
// 역할은 ST2(공격수)지만 실제로는 미드필더 줄에 서는 선수: 4-2-3-1 공격형 미드필더, 4-3-3 8번
const deepFw2 = (S, p, team) => p.role === "ST2" && (formOf(S, team).am || formOf(S, team).mid8);
const deepFw = (S, p) => p.pos === "FW" && !deepFw2(S, p, p.team);
// 수비할 때 수비 라인에 서는 선수: 보통은 수비수. 3-5-2는 공 반대쪽 윙백이 들어오고(5백), 수비형 미드필더(RCB)는 빠짐
const isBack = (S, p) => { const f = formOf(S, p.team); return (f.wb && S.wbFar?.[p.team] === p.role) || (p.pos === "DF" && !f.notBack?.includes(p.role)); };
const SH = { us: new Float64Array(22), them: new Float64Array(22) };
// 그 팀 기준 좌표로 역할마다 설 자리 (out[ri*2], out[ri*2+1])
function shape(S, team) {
  const out = SH[team];
  const att = S.poss === team;
  const bx = ox(team, S.ball.x), by = oy(team, S.ball.y);
  const st = S.style[team] || {};
  let line, W, cy;
  if (att) { line = clamp(bx - 31, 12, 58); W = st.wide || st.cross ? 33 : st.keep ? 31 : 29;   // 측면형은 넓게, 점유형은 조금 넓게 (패스 길을 많이)
      cy = 34 + (by - 34) * 0.15; }   // wide: 감독 지시 "넓게 벌려라"
  else {
    const B = BLOCK[S.block[team]] || BLOCK.mid;
    line = clamp(bx - B[0], B[1], Math.min(B[2], Math.max(B[1], bx - 4)));
    const pr = st.press || S.t < S.surge[team];
    W = S.dw * (st.compact ? 0.88 : S.block[team] === "deep" ? 0.9 : pr ? 0.95 : 1);   // 역습형은 가운데를 잠그고, 압박형은 공 쪽으로 좁힘
    cy = clamp(34 + (by - 34) * 0.55, 19, 49);
    if (bx > 62 && S.block[team] !== "low" && S.block[team] !== "deep") line = Math.max(line, Math.min(bx - 37, B[2] + 9));   // 높은 곳에서 압박할 때는 수비 라인도 따라 올라가 팀을 짧게 (앞뒤 40m 안쪽)
    if (st.press && bx > 45 && S.block[team] !== "low") line = Math.min(line + 4, Math.max(B[1], bx - 4));   // 몰아치기(surge)는 라인은 그대로, 압박 거리·되찾기 압박만   // 압박형: 라인을 한 칸 더 올려 팀을 앞으로 (공보다 앞으로는 안 감)
  }
  const stretch = att ? 1.05 : S.block[team] === "high" && bx > 70 ? 1.3 : 0.95;
  const fk = FORMS[S.form?.[team]] ? S.form[team] : "442", F = att ? FAF[fk] : FDF[fk];
  for (let i = 1; i < 11; i++) { out[i * 2] = line + F[i][0] * stretch; out[i * 2 + 1] = cy + F[i][1] * W; }
  if (!att && S.block[team] === "deep") out[RI.ST1 * 2] = Math.max(out[RI.ST1 * 2], 46);
  // 3-5-2 수비: 공 쪽 윙백은 앞으로 나가 상대 측면을 막고(공이 측면이면 더 바짝), 반대쪽 윙백은 수비 라인으로 내려와 5백. 현대 스리백 팀의 기본 움직임
  if (!att && formOf(S, team).wb) {
    const near = by < 34 ? RI.LM : RI.RM, far = near === RI.LM ? RI.RM : RI.LM;
    (S.wbFar ||= {})[team] = ROLE_LIST[far];
    out[far * 2] = line; out[far * 2 + 1] = 34 + (far === RI.LM ? -1 : 1) * 0.74 * W;
    const wide = Math.abs(by - 34) > 14;
    out[near * 2] = wide ? clamp(bx - 5, line + 4, line + 22) : line + 9; out[near * 2 + 1] = 34 + (near === RI.LM ? -1 : 1) * (wide ? 0.95 : 0.85) * W;
  }   // 역습형: 공격수 하나는 하프라인 근처에 남아 역습을 기다림
  const G = S.gs[team];
  if (G.k > 0 && G.cur === "chase" && att && !formOf(S, team).wb) {        // 쫓아가기: 측면 수비 하나가 윙어 높이로, 같은 쪽 측면 미드필더는 안쪽(하프스페이스)으로 좁혀 길을 비켜 줌. 나머지 수비 셋과 중앙 미드필더 둘은 뒤를 받침
    const fi = RI[G.fb], wi = G.fb === "RB" ? RI.RM : RI.LM, sg = G.fb === "RB" ? 1 : -1;
    out[fi * 2] += 13 * G.k;
    out[wi * 2 + 1] += (34 + sg * 0.5 * W - out[wi * 2 + 1]) * G.k;
  }
  if (G.k > 0 && G.cur === "open" && att) out[RI.RCM * 2] += 8 * G.k;   // 난타전: 중앙 미드필더 하나가 한 칸 더 올라가 공격에 붙음 (중원이 비어 감)
  if (G.k > 0 && G.cur === "lock" && !att) {        // 잠그기: 두 번째 공격수가 미드필더 줄로, 공 쪽 측면 미드필더는 수비 라인 옆까지 내려와 다섯 명이 박스 앞을 막음
    out[RI.ST2 * 2] -= 8 * G.k;
    const wi = by < 34 ? RI.LM : RI.RM;
    out[wi * 2] -= 7 * G.k;
  }
  if (att && bx > 78) {                     // 공이 상대 박스 근처면 문전과 박스 앞을 채움
    const fy = by < 34 ? 1 : -1;
    out[RI.ST1 * 2] = Math.max(out[RI.ST1 * 2], 95); out[RI.ST1 * 2 + 1] = 34 - fy * 3;
    out[RI.ST2 * 2] = Math.max(out[RI.ST2 * 2], 91.5); out[RI.ST2 * 2 + 1] = 34 + fy * 5;
    const fw = fy > 0 ? RI.RM : RI.LM;
    out[fw * 2] = Math.max(out[fw * 2], 88); out[fw * 2 + 1] = 34 + fy * 12;
    out[RI.RCM * 2] = Math.max(out[RI.RCM * 2], 80); out[RI.RCM * 2 + 1] = 34 + fy * 4;
  }
  if (att) { out[0] = clamp(line * 0.38, 4, 17); out[1] = 34 + (by - 34) * 0.15; }
  else { out[0] = clamp(3 + (bx - 25) * 0.06, 3, 8); out[1] = 34 + (by - 34) * 0.32; }
  return out;
}
// 공격 팀 기준 오프사이드 선: 상대 뒤에서 두 번째 선수, 공, 하프라인 중 가장 앞
function offLine(S, att) {
  let a = -1, b = -1;
  for (const p of S.P) { if (p.team === att) continue; const x = ox(att, p.x); if (x > a) { b = a; a = x; } else if (x > b) b = x; }
  return Math.max(b, ox(att, S.ball.x), 52.5);
}

function targets(S) {
  const att = S.poss || "us", def = other(att);
  const shA = shape(S, att), shD = shape(S, def);
  const off = offLine(S, att);
  const H = S.holder, c = S.t, P = S.P;
  const flying = S.ball.fl;
  const markOn = ox(def, S.ball.x) < 60;
  const wideOn = (S.style[att]?.counter || S.style[att]?.press) && S.wonAt != null && c - S.wonAt < 4 && S.phase === "play" && !S.stage && !S.scur && !S.script.length;
  const cRunOn = !!S.style[att]?.counter && S.wonAt != null && c - S.wonAt < 4 && S.phase === "play" && !S.stage && !S.scur && !S.script.length;
  // §99 현대축구 계획의 모양에 맞춘 상호 보완 동선: 내 장면(해설)·대본·연출 중에는 개입하지 않음
  const planId = S.plan && !S.plan.recycle && S.plan.team === att && S.phase === "play" && !S.stage && !S.scur && !S.script.length && !S.bias ? S.plan.id : null;
  const wideCover = planId === "cutin" || planId === "triangle";
  for (const p of P) {
    const A = p.team === att, sh = A ? shA : shD;
    let x = sh[p.ri * 2], y = sh[p.ri * 2 + 1];
    if (p.ri) { x += A ? p.tune[0] : p.tune[1]; if (A && p.tune[2]) y += (y < 34 ? -1 : 1) * p.tune[2]; }   // 세부 포지션: 수비형은 한 칸 아래, 공격형은 한 칸 위, 윙어는 공격할 때 더 넓게
    if (A && p.ri) {
      if (p.pos === "FW" && !deepFw2(S, p, att)) x = Math.max(x, off - 3.5);                // 공격수는 상대 마지막 수비 라인에 붙어 섬 (4-2-3-1의 공격형 미드필더·4-3-3의 8번 ST2는 빼고)
      else if (p.runner) x = Math.max(x, Math.min(off - 9, x + 12));
      if (p.runner) { const q = Math.max(0, Math.sin(c * 0.55 + p.ph[0] * 1.7)); x += q * q * 9; }   // 뒷공간으로 뛰어들었다 돌아옴
      p.cRun = false;
      if (p.runner && cRunOn) { const bxA = ox(att, S.ball.x); if (bxA > 18 && bxA < 72) { x = Math.max(x, Math.min(off - 1, bxA + 20)); p.cRun = true; } }
      if (wideOn && (p.role === "LM" || p.role === "RM")) y = 34 + (p.role === "LM" ? -1 : 1) * Math.max(Math.abs(y - 34), 24);   // 압박·역습형: 뺏자마자 측면 미드필더는 넓게 벌려 달림 (좁게 뭉친 수비 모양에서 바로 폭을 만듦)   // 역습형: 뺏자마자 공격수·측면 미드필더가 함께 앞으로 뛰어나감
      x = Math.min(x, off - 0.6);
    }
    // 수비: 자기 진영에서는 가까운 상대 공격수 쪽으로 붙음 (골문 쪽에서)
    if (!A && p.ri && markOn) {
      let best = null, bd = 9;
      for (const q of P) if (q.team === att && q.ri) { const qx = ox(def, q.x), qy = oy(def, q.y), d = Math.abs(qx - x) + Math.abs(qy - y); if (d < bd) { bd = d; best = q; } }
      if (best) { const k = isBack(S, p) ? 0.55 : 0.35; x += (ox(def, best.x) - 1.6 - x) * k; y += (oy(def, best.y) - y) * k; }
    }
    // 공격 팀의 공 없는 움직임 (팀 기준 좌표)
    if (A && p.ri && H && p !== H) {
      const hx = ox(att, H.x), hy = oy(att, H.y);
      // 오버래핑: 측면 미드필더가 상대 진영에서 공을 잡으면 같은 쪽 측면 수비가 바깥으로 올라감
      if (!formOf(S, att).wb && ((p.role === "LB" && H.role === "LM") || (p.role === "RB" && H.role === "RM")) && !(S.gs[att].cur === "lock" && S.gs[att].k > 0.5)) {   // 3-5-2는 윙백이 이미 측면을 맡음   // 잠그는 팀은 측면 수비가 올라가지 않음
        if (hx > ((S.style[att] || {}).cross ? 40 : 48) && hx < 88) { x = Math.min(off - 1, hx + 9); y = hy < 34 ? 4 : 64; p.overlap = true; }
      } else p.overlap = false;
      // §99 윙어가 안으로 접어 드는 계획(컷인·삼각 패스)에서는 같은 쪽 풀백이 일찍 터치라인 폭을 지켜 패스 길을 만듦 (박스 끝까지)
      if (wideCover && !formOf(S, att).wb && (p.role === "LB" || p.role === "RB") && (H.role === "LM" || H.role === "RM") && p.role[0] === H.role[0] && hx > 50 && !(S.gs[att].cur === "lock" && S.gs[att].k > 0.5)) {
        x = Math.min(off - 1, hx + 3); y = 34 + (p.role === "LB" ? -1 : 1) * 24; p.overlap = true;
      }
      // 4-2-3-1 공격형 미드필더: 최전방 공격수와 같은 줄(오프사이드 선)까지 올라가 포개지지 않게, 한 칸 아래 공간에 섬
      if (deepFw2(S, p, att)) x = Math.min(x, off - 8);
      // 공격수 내려오기: 빌드업 중이면 한 명이 받으러 내려옴
      if (p.role === "ST2" && S.plan?.build && hx < 55) { x = Math.min(x, hx + 16); y += (hy - y) * 0.3; }
      const sa = S.style[att] || {};
      // 점유형: 빌드업 때 중앙 미드필더 하나가 센터백 사이로 내려오고, 측면 수비는 높이 올라가 패스 길을 넓힘
      if (sa.keep && S.plan?.build && S.plan.team === att && hx < 45) {
        if (p.role === "LCM" && H.pos !== "GK") { x = Math.min(x, hx + 4); y = 34 + (hy - 34) * 0.3; }
        if ((p.role === "LB" || p.role === "RB") && !formOf(S, att).wb) x = Math.max(x, Math.min(off - 2, hx + 14));
      }
      // 측면형: 상대 진영에서는 측면 미드필더가 터치라인을 밟고 섬
      if (sa.cross && hx > 45 && (p.role === "LM" || p.role === "RM") && !p.boxRun) y = 34 + (p.role === "LM" ? -1 : 1) * Math.max(Math.abs(y - 34), 27);
      // 롱볼형: 뒤에서 공을 잡으면 중앙 미드필더 둘이 공격수 근처로 올라가 떨어지는 공(세컨드 볼)을 기다리고, 두 번째 공격수는 첫 번째 옆에 붙음
      if (sa.long && hx < 45 && !S.plan?.build) {
        const st1 = P.find(q => q.team === att && q.role === "ST1");
        if (st1 && (p.role === "LCM" || p.role === "RCM")) { x = Math.max(x, Math.min(off - 6, ox(att, st1.x) - 12)); y += ((p.role === "LCM" ? 27 : 41) - y) * 0.5; }
        if (st1 && p.role === "ST2") { x = Math.max(x, ox(att, st1.x) - 4); y += (oy(att, st1.y) + (y < oy(att, st1.y) ? -7 : 7) - y) * 0.6; }
      }
      // 패스하고 움직이기 (원투)
      if (p.runUntil > c) { x = ox(att, p.runTo[0]); y = oy(att, p.runTo[1]); }
      // 측면 깊은 곳에서 공을 잡으면: 공격수는 니어·먼 쪽 포스트로, 반대쪽 중앙 미드필더는 페널티 지점으로 뛰어듦
      p.boxRun = false;
      const crossT = (S.style[att] || {}).cross;
      if (hx > (crossT ? 72 : 76) && Math.abs(hy - 34) > (crossT ? 11 : 13) && H.pos !== "GK") {   // 측면형은 조금 일찍, 넓게 박스로 들어감
        const nr = hy < 34 ? -1 : 1, far = (r => r === (nr < 0 ? "RCM" : "LCM"));
        const wingFar = p.tune[2] > 0 && ((p.role === "LM" && nr > 0) || (p.role === "RM" && nr < 0));   // 세부 포지션 윙어: 반대편 측면에서 공이 깊이 들어가면 먼 쪽 포스트로
        const slot = p.role === "ST1" ? [95.5, 34 + nr * 3.5] : p.role === "ST2" ? [96, 34 - nr * 6] : far(p.role) ? [88.5, 34 - nr * 1.5] : wingFar ? [92, 34 - nr * 9] : null;
        if (slot && p !== H) { x = Math.min(slot[0], off - 0.3); y = slot[1]; p.boxRun = true; }
      }
      // §99 미끼 런: 공격수가 측면으로 수비를 끌어내면 2선 미드필더가 중앙으로 들어가 빈 뒷공간을 노림
      if (planId === "decoy" && (p.role === "LCM" || p.role === "RCM") && hx > 58 && Math.abs(hy - 34) > 8 && !p.boxRun) {
        x = Math.max(x, Math.min(off - 5, hx + 10)); y += (34 - y) * 0.45;
      }
    }
    if (p.team !== "us") { x = 105 - x; y = 68 - y; }
    // 빈 공간 찾기: 공격 팀 선수 옆에 수비가 3.5m 안으로 붙으면 옆으로 빠져 패스 길을 엶
    if (A && p.ri && p !== H && !p.runUntil) {
      let nd = 3.5, ox2 = 0, oy2 = 0;
      for (const q of P) if (q.team !== att && q.ri) { const d = hyp(q.x - p.x, q.y - p.y); if (d < nd) { nd = d; ox2 = q.x; oy2 = q.y; } }
      if (nd < 3.5) { const ux = (p.x - ox2) / Math.max(0.5, nd), uy = (p.y - oy2) / Math.max(0.5, nd); x += ux * (3.5 - nd) * 1.2; y += uy * (3.5 - nd) * 1.2; }
    }
    if (p.runUntil && p.runUntil <= c) p.runUntil = 0;
    // 작은 흔들림 (숨 고르기 정도로만)
    const a = p.ri ? 0.35 : 0.15, f = p.ph;
    x += a * (1.6 * Math.sin(c * 0.33 + f[0]) + 0.7 * Math.sin(c * 0.87 + f[1]));
    y += a * (1.3 * Math.sin(c * 0.29 + f[2]) + 0.6 * Math.sin(c * 0.71 + f[3]));
    p.tx = clamp(x, 1.5, 103.5); p.ty = clamp(y, 1.5, 66.5); p.v = p.boxRun ? RUN + 0.8 : p.cRun ? SPRINT : p.runUntil > c || p.overlap ? RUN : JOG; p.press = false;
    if (!A && p.ri) {                                     // 수비 전환: 공보다 앞(상대 골 쪽)에 남은 선수는 뛰어서, 막 뺏긴 직후엔 전력으로 돌아옴
      const ahead = ox(def, p.x) - ox(def, S.ball.x), far = hyp(p.tx - p.x, p.ty - p.y);
      if (ahead > 3 || far > 12) p.v = S.wonAt != null && c - S.wonAt < 5 ? SPRINT : RUN;
      // 공보다 앞에 남은 수비수는 공 뒤(우리 골 쪽)로 먼저 돌아와 라인에 붙음 (한 명만 앞에 떠 있지 않게)
      if (isBack(S, p) && ahead > 2) { const gx = ox(def, S.ball.x) - 3; if (ox(def, p.tx) > gx) p.tx = clamp(def === "us" ? gx : 105 - gx, 1.5, 103.5); }
    }
  }
  // 공 가진 선수 주변의 지원: 가까운 동료 둘이 받을 자리로
  if (H && H.ri && !S.stage) {
    let m1 = null, m2 = null, d1 = 1e9, d2 = 1e9;
    for (const p of P) {
      if (p.team !== H.team || p === H || !p.ri || p.ov || p.boxRun) continue;
      const d = (p.x - H.x) ** 2 + (p.y - H.y) ** 2;
      if (d < d1) { m2 = m1; d2 = d1; m1 = p; d1 = d; } else if (d < d2) { m2 = p; d2 = d; }
    }
    const g = dirOf(H.team), sy = H.y < 34 ? 1 : -1;
    if (m1) { m1.tx = clamp(H.x + g * 9, 3, 102); m1.ty = clamp(H.y + sy * 9, 3, 65); m1.v = RUN; }
    if (m2) { m2.tx = clamp(H.x - g * 5, 3, 102); m2.ty = clamp(H.y + sy * 12, 3, 65); m2.v = RUN; }
    // 상대 진영 공격: 공 반대편 가장 바깥 선수는 측면 폭을 지킴 (반대편 전환·먼 쪽 포스트 자리)
    if (ox(H.team, H.x) > 40 && !S.scur && !S.script.length) {
      const fs = H.y < 34 ? 1 : -1;
      const w = P.filter(p => p.team === H.team && p.ri && p.pos !== "GK" && p.pos !== "FW" && p !== H && p !== m1 && p !== m2 && !p.ov && (p.ty - 34) * fs > 4)
        .sort((a, b) => (b.ty - 34) * fs - (a.ty - 34) * fs)[0];
      if (w && (w.ty - 34) * fs < 24) w.ty = 34 + fs * 24;
    }
  }
  // 압박: 공에 가장 가까운 수비가 나가고 두 번째가 뒤를 받침
  const prD = S.style[def].press || S.t < S.surge[def];
  const pressR = prD ? 28 : S.block[def] === "low" || S.block[def] === "deep" ? 17 : 22;
  const bpx = flying ? flying.x1 : S.ball.x, bpy = flying ? flying.y1 : S.ball.y;
  if (!S.stage && S.phase === "play") {
    let c1 = null, c2 = null, d1 = 1e9, d2 = 1e9, a1 = null, da = 1e9;
    for (const p of P) {
      if (!p.ri || p.ov) continue;
      const d = hyp(p.x - bpx, p.y - bpy);
      if (p.team === def) { if (p.stun > 0 || (deepFw(S, p) && ox(def, bpx) < 34)) continue; if (d < d1) { c2 = c1; d2 = d1; c1 = p; d1 = d; } else if (d < d2) { c2 = p; d2 = d; } }
      else if (d < da) { da = d; a1 = p; }
    }
    const g = -dirOf(def);
    // 압박형: 공을 잃은 직후 3초는 가까운 두 명이 함께 전력으로 되찾으러 감 (상대 진영·중원에서만)
    const gegen = prD && S.wonAt != null && c - S.wonAt < 3 && ox(def, bpx) > 40 && H && H.ri && !S.scur && !S.script.length && !S.bias;
    if (c1 && (d1 < pressR || !H || (gegen && d1 < 34))) { c1.tx = bpx + g * (H ? 1.5 : 0); c1.ty = bpy + (34 - bpy) * 0.05; c1.v = d1 > 6 || gegen ? SPRINT : RUN; c1.press = true; }
    if (c2 && gegen && d2 < 18) {
      const sy = c2.y < bpy ? -1 : 1; c2.tx = bpx + g * 2.5; c2.ty = bpy + sy * 2.2; c2.v = SPRINT; c2.press = true;
      if (S.gegenAt !== S.wonAt && d1 < 11 && d2 < 11) { S.gegenAt = S.wonAt; emit(S, "gegen", { team: def, a: c1.name, b: c2.name }); }   // 둘 다 공 가까이 있을 때만 이름을 말함 (해설과 경기장 일치)
    } else if (c2 && d2 < 15) { c2.tx = bpx + g * 6; c2.ty = bpy + (34 - bpy) * 0.3; c2.v = RUN; }
    // 압박하는 둘 말고는 공 가진 선수에게 7m 안으로 몰려들지 않음 (패스 길과 자기 자리를 지킴)
    if (H && H.ri && !S.scur && !S.script.length && !S.bias) for (const p of P) {   // 내 장면 연출·대기 중에는 건드리지 않음
      if (p.team !== def || !p.ri || p === c1 || p === c2 || p.ov) continue;
      const dx = p.tx - H.x, dy = p.ty - H.y, d = hyp(dx, dy);
      if (d < 7 && d > 0.01) { p.tx = clamp(H.x + dx / d * 7, 1.5, 103.5); p.ty = clamp(H.y + dy / d * 7, 1.5, 66.5); }
    }
    // 수비 간격: 압박하러 나간 선수 말고는 같은 팀끼리 5m 안으로 겹쳐 서지 않음 (대인 마크가 같은 상대를 잡아 두 명이 한 자리에 포개지던 것)
    if (!S.scur && !S.script.length && !S.bias) {
      const D = P.filter(p => p.team === def && p.ri && p.pos !== "GK" && !p.press && !p.ov);
      for (let i = 0; i < D.length; i++) for (let j = i + 1; j < D.length; j++) {
        const a = D[i], b = D[j], dx = b.tx - a.tx, dy = b.ty - a.ty, d = hyp(dx, dy);
        if (d < 5 && d > 0.01) { const k = (5 - d) / d * 0.5; a.tx -= dx * k; a.ty -= dy * k; b.tx += dx * k; b.ty += dy * k; }
        else if (d <= 0.01) { a.ty -= 2.5; b.ty += 2.5; }
      }
    }
    // 흘러 있는 공: 공격 팀도 가장 가까운 선수가 달려감
    if (!H && !flying && a1) { a1.tx = S.ball.x; a1.ty = S.ball.y; a1.v = SPRINT; a1.press = true; }
  }
  // 골키퍼: 공이 박스 근처면 골문과 공 사이로
  for (const gk of S.GK) {
    if (gk.ov || gk === H) continue;
    const team = gk.team, bx = ox(team, S.ball.x), by = oy(team, S.ball.y), R = S.restart;
    if (S.phase === "dead" && R?.kind === "corner" && R.team !== team && R.spot) {   // 코너킥 대기: 수비 GK는 골라인에 붙어 코너 쪽으로만 살짝 (공이 코너 플랙에 있어도 골문을 비우지 않음)
      const sd = R.spot[1] < 34 ? -1 : 1;
      gk.tx = ox(team, 2.3); gk.ty = oy(team, 34 + sd * 1.3); gk.v = RUN;
      continue;
    }
    if (S.lastRestart === "corner" && bx < 9 && Math.abs(by - 34) > 25) {   // 차고 난 직후에도 공이 아직 코너 부근이면(숏코너·짧은 전개) 니어포스트 곁을 지킴
      gk.tx = ox(team, 1.8); gk.ty = oy(team, 34 + (by < 34 ? -1 : 1) * 2.6); gk.v = RUN;
      continue;
    }
    if (S.poss !== team && bx < 30) { const k = clamp((30 - bx) / 30, 0, 1); gk.tx = ox(team, clamp(2.5 + k * 3 + Math.max(0, 18 - bx) * 0.12, 1.5, 10)); gk.ty = oy(team, 34 + (by - 34) * (0.25 + 0.2 * k)); gk.v = RUN; }
  }
  // 안전장치: 경기 흐름 중(대본·장면 연출이 아닐 때) 지시 자리에 도착해 1.5초 넘게 머문 지시는 풂 (선수가 한자리에 묶이지 않게)
  const free = S.phase === "play" && !S.stage && !S.scur && !S.script.length;
  for (const p of P) {
    if (p.ov && free && p !== H && !p.ov.recv && !p.ov.carry) {
      p.ovStay = hyp(p.x - p.ov.x, p.y - p.ov.y) < 1 ? (p.ovStay || 0) + DT : 0;
      if (p.ovStay > 1.5) { p.ov = null; p.ovStay = 0; }
    } else p.ovStay = 0;
  }
  for (const p of P) { if (p.ov) { p.tx = p.ov.x; p.ty = p.ov.y; p.v = p.ov.v; } if (p.stun > 0 && p.v > 2.5) p.v = 2.5; }
  if (H && !H.ov) { const gH = dirOf(H.team); H.tx = clamp(H.x + gH * 1.2, 2, 103); H.ty = H.y; H.v = 1.6; }   // 판단 사이에도 멈춰 서지 않고 공을 살살 몰고 감
  // 서로 너무 붙지 않게
  const n = P.length;
  for (let i = 0; i < n; i++) {
    const a = P[i], fa = a.press || a.ov || a === H || !a.ri;
    for (let j = i + 1; j < n; j++) {
      const b = P[j];
      let dx = b.tx - a.tx, dy = b.ty - a.ty;
      if (dx > 3.5 || dx < -3.5 || dy > 3.5 || dy < -3.5) continue;
      const fb = b.press || b.ov || b === H || !b.ri;
      if (fa && fb) continue;
      let d = Math.sqrt(dx * dx + dy * dy);
      if (d >= 3.5) continue;
      if (d < 0.01) { dx = 0; dy = 1; d = 1; }
      const k = (3.5 - d) / d, ka = fa ? 0 : fb ? 1 : 0.5, kb = fb ? 0 : fa ? 1 : 0.5;
      a.tx -= dx * k * ka; a.ty -= dy * k * ka; b.tx += dx * k * kb; b.ty += dy * k * kb;
    }
  }
}
function movePlayers(S) {
  const ACC = 16 * DT, drop = legDrop(S), free = freePlay(S);          // drop: 후반으로 갈수록 0 → 0.055 정도 (보통 체력 기준)
  const x0 = S.P.map(p => p.x), y0 = S.P.map(p => p.y);                // 틱 시작 자리 (한 틱 이동 거리 상한용)
  for (const p of S.P) {
    if (p.stun > 0) p.stun -= DT;
    const dx = p.tx - p.x, dy = p.ty - p.y, d = hyp(dx, dy);
    const fat = 1 - drop * p.sta;
    const v = d < 0.05 ? 0 : Math.min(p.v * fat * (free && p.v <= PACE_MAXV ? p.pace : 1), d * 2.2);   // 빠르기는 경기 중 달리기에만 (공 받으러 뛰는 9.5m/s까지. 따라잡기용 특별 속도 11m/s는 그대로)
    const wx = d < 0.05 ? 0 : dx / d * v, wy = d < 0.05 ? 0 : dy / d * v;
    let ax = wx - p.vx, ay = wy - p.vy; const am = hyp(ax, ay);
    const acc = p.ov && p.ov.v >= 11 ? ACC * 2 : ACC;
    if (am > acc) { ax *= acc / am; ay *= acc / am; }
    p.vx += ax; p.vy += ay;
    let mx = p.vx * DT, my = p.vy * DT;
    if (hyp(mx, my) > d && d < 0.5) { mx = dx; my = dy; p.vx *= 0.5; p.vy *= 0.5; }
    p.x = clamp(p.x + mx, -1, 106); p.y = clamp(p.y + my, -1, 69);
  }
  // 서로 비켜서기: 두 선수가 1.2m 안으로 붙으면 조금씩 떨어뜨림 (화면에서 점 두 개가 하나로 겹치지 않게)
  const P = S.P, n = P.length;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const a = P[i], b = P[j], dx = b.x - a.x, dy = b.y - a.y, d = hyp(dx, dy);
    if (d >= SEP) continue;
    const ux = d > 1e-3 ? dx / d : (i % 2 ? 1 : -1), uy = d > 1e-3 ? dy / d : 0.3;
    const push = Math.min(0.12, (SEP - d) * 0.3);       // 한 틱에 최대 12cm (초속 1.2m): 미끄러지듯 자연스럽게
    a.x -= ux * push; a.y -= uy * push; b.x += ux * push; b.y += uy * push;
  }
  // 한 틱에 움직인 거리는 가장 빠른 선수(따라잡기 11m/s)보다 조금만 위까지: 방향을 꺾거나 서로 비켜설 때
  // 이동이 더해져 순간 속도가 12m/s 넘게 튀는 것(점이 미끄러지는 것처럼 보임)을 막는다
  const MAXSTEP = 11.6 * DT;
  for (let i = 0; i < n; i++) {
    const p = P[i], ddx = p.x - x0[i], ddy = p.y - y0[i], dd = hyp(ddx, ddy);
    if (dd > MAXSTEP) { p.x = x0[i] + ddx / dd * MAXSTEP; p.y = y0[i] + ddy / dd * MAXSTEP; }
  }
}
const SEP = 1.2;

// ── 판단 ──
// 패스 길에서 가로채일 확률 (실제로 차기 전 판단에도, 찬 순간 결과를 정할 때도 같은 계산)
function laneRisk(S, from, to, tp, air) {
  const b = S.ball, d = hyp(tp[0] - b.x, tp[1] - b.y);
  const T = air ? 0.35 + d / 26 : 0.12 + d / 15.5;
  const opp = other(from.team);
  const passQ = from.st.pass, list = [];
  let keep = 1;
  for (const o of S.P) {
    if (o.team !== opp) continue;
    if (o.pos === "GK" && !(ox(from.team, tp[0]) > 93 && Math.abs(tp[1] - 34) < 12)) continue;
    let s = ((o.x - b.x) * (tp[0] - b.x) + (o.y - b.y) * (tp[1] - b.y)) / Math.max(1, d * d);
    s = clamp(s, 0.05, 1);
    if (air && s < 0.85) continue;
    const lx = b.x + (tp[0] - b.x) * s, ly = b.y + (tp[1] - b.y) * s;
    const dl = hyp(o.x - lx, o.y - ly);
    const tb = 0.1 + s * T;
    const to_ = Math.max(0, dl - (o.pos === "GK" ? 1.6 : 0.9)) / (7.6 * o.pace) + 0.22 + (o.stun > 0 ? 0.4 : 0);
    let pi = sig((tb - to_) * 5) * (air ? 0.5 : S.ik) * Math.exp((o.st.def - passQ) / 70) * (ox(from.team, lx) > 70 ? S.ft : 1);
    if (s > 0.92 && to) { const tr = hyp(to.x - tp[0], to.y - tp[1]) / (7.6 * to.pace); pi *= clamp(1.4 - (to_ - tr) * 1.5, 0.3, 1.4); }
    pi = clamp(pi, 0, 0.92);
    if (pi > 0.01) { list.push([o, pi, [lx, ly], s]); keep *= 1 - pi; }
  }
  if (air && to) {                          // 공중볼은 떨어지는 자리에서 경합: 받는 선수보다 수비가 가까우면 손해
    let dD = 99; for (const o of S.P) if (o.team === opp && o.ri) dD = Math.min(dD, hyp(o.x - tp[0], o.y - tp[1]));
    const dR = hyp(to.x - tp[0], to.y - tp[1]);
    keep *= clamp(0.5 + (dD - dR) / 8, 0.15, 0.92);
  }
  return { risk: 1 - keep, list, T };
}

// 공 가진 선수의 판단: 슈팅 / 패스 / 드리블 / 걷어 내기
// 값 = 공을 지킨 채 그 자리에 있을 때의 위협(+기본 소유 가치), 잃으면 상대가 그 자리에서 갖는 위협만큼 손해
const keepV = (ax, ay) => threat(ax, ay) + 0.012;
const lossV = (ax, ay) => threat(105 - ax, 68 - ay) + 0.012;
// 골키퍼와 1 대 1: 공 가진 선수 앞(골문 쪽)에 수비가 없음
function oneOnOne(S, H) {
  if (H.pos === "GK" || H.me && S.bias?.me) return false;
  const team = H.team, hx = ox(team, H.x), hy = oy(team, H.y);
  if (hx < 72 || hx > 100 || Math.abs(hy - 34) > 15) return false;                                  // 측면 끝에서는 1 대 1이 아님 (각이 없음)
  for (const o of S.P) {
    if (o.team === team || !o.ri || o.pos === "GK") continue;
    const dx = ox(team, o.x) - hx, dy = Math.abs(oy(team, o.y) - hy);
    if (dx > -1.5 && dy < dx * 0.55 + 3 && hyp(dx, dy) < 26) return false;
  }
  return true;
}
// 1 대 1 처리: 골키퍼가 각을 좁히며 나오고, 공격수는 일찍 차거나·골키퍼를 제치거나·칩슛
function oneOnOneAct(S, H) {
  const team = H.team, g = dirOf(team), gk = gkOf(S, other(team));
  if (!gk) return false;
  const hx = ox(team, H.x), hy = oy(team, H.y), dGoal = hyp(105 - hx, 34 - hy);
  if (S.oneOn !== H) { S.oneOn = H; emit(S, "gkOut", { gk: gk.name, by: H.name, team, me: H.me }); }
  const gx = team === "us" ? 105 : 0, k = clamp(0.45 - dGoal / 120, 0.22, 0.42);
  if (!(gk.stun > 0)) gk.ov = OV(gx + (H.x - gx) * k, 34 + (H.y - 34) * k, RUN + 0.6, "recv");    // 각을 좁히며 나옴
  const dk = hyp(gk.x - H.x, gk.y - H.y), gkOut = Math.abs(ox(team, gk.x) - 105) > 5;
  if (gk.stun > 0 && dGoal < 20) { shoot(S, H, {}); return true; }                                 // 골키퍼를 제쳤으면 빈 골문으로
  if (dk < 6.5 && !(gk.stun > 0) && hx < 99) {
    if (rand() < 0.3 + (H.st.drib - 50) / 140) {                                                    // 골키퍼까지 제침
      const side = hy < 34 ? 1 : -1;
      H.ov = OV(clamp(H.x + g * 4, 2, 103), clamp(H.y + side * 5.5, 3, 65), DRIB + 1, "carry");
      gk.stun = 1.3; gk.ov = OV(gk.x, gk.y + (H.y < gk.y ? -1 : 1) * 1.2, 2, "recv");
      emit(S, "roundGK", { by: H.name, team, me: H.me });
      S.decideAt = S.t + 0.55; return true;
    }
    shoot(S, H, {}); return true;
  }
  if (gkOut && dGoal > 10 && dGoal < 26 && dk > 4.5 && rand() < 0.18) { shoot(S, H, { kind: "chip" }); return true; }   // 나와 있는 골키퍼 머리 위로
  if (dGoal <= 12) { shoot(S, H, {}); return true; }
  H.ov = OV(clamp(H.x + g * 6, 2, 103), clamp(H.y + (34 - H.y) * 0.3, 3, 65), DRIB + 0.8, "carry");   // 골문 쪽으로 몰고 감
  S.decideAt = S.t + 0.3; return true;
}
// 그 자리에서 가장 가까운 상대 필드 선수의 빠르기 (뒷공간 경주 상대)
function foePace(S, foe, at) {
  let best = null, bd = 99;
  for (const o of S.P) { if (o.team !== foe || !o.ri || o.pos === "GK") continue; const d = hyp(o.x - at[0], o.y - at[1]); if (d < bd) { bd = d; best = o; } }
  return best ? best.pace : 1;
}
function decide(S) {
  const H = S.holder; if (!H) return;
  if (S.fShot) { const f = S.fShot; S.fShot = null; if (f.p === H && S.t < f.until && !H.me) return shoot(S, H, { qm: f.qm ?? 0.5, kind: f.kind, pot: !!f.pot }); }   // 프리킥·코너킥을 옆으로 받은 선수: 바로 슈팅 (2초 안, 다른 판단이 먼저면 없던 일)
  if (oneOnOne(S, H) && oneOnOneAct(S, H)) return;
  if (S.oneOn && S.oneOn !== H) S.oneOn = null;
  if (!S.plan || S.plan.team !== H.team) newPlan(S, H);
  if (S.plan && !S.plan.recycle && planDecide(S, H)) return;
  if (S.plan?.recycle && (S.t >= S.plan.until || (S.plan.build && (S.plan.done >= S.plan.need || ox(H.team, H.x) > 60)))) {   // 빌드업이 끝나면(패스 몇 번 또는 상대 진영) 공격 시작
    endPlan(S); newPlan(S, H, true); if (S.plan && !S.plan.recycle && planDecide(S, H)) return;
  }
  const team = H.team, g = dirOf(team), foe = other(team);
  const hx = ox(team, H.x), hy = oy(team, H.y);
  let near = 99, nearO = null;
  for (const o of S.P) if (o.team === foe && o.ri) { const d = hyp(o.x - H.x, o.y - H.y); if (d < near) { near = d; nearO = o; } }
  const st = S.style[team] || {};
  const cw = !!st.counter && S.wonAt != null && S.t - S.wonAt < 4 && hx < 72;   // 역습형: 뺏은 직후에는 앞으로, 길게
  const noise = () => Math.exp((rand() - 0.5) * 0.7);
  const opts = [];
  const here = keepV(hx, hy), lose = lossV(hx, hy);

  if (H.pos === "GK") {                     // 골키퍼: 짧게 수비수에게, 아니면 길게
    for (const r of S.P) {
      if (r.team !== team || !r.ri) continue;
      const long = r.pos !== "DF";
      const tp = [clamp(r.x + g * (long ? 2 : 0), 2, 103), r.y], lr = laneRisk(S, H, r, tp, long);
      const v = keepV(ox(team, tp[0]), oy(team, tp[1])) * (long ? (st.long ? 0.6 : 0.35) : 1);
      opts.push({ k: "pass", r, tp, air: long, u: Math.max(0, (1 - lr.risk) * v - lr.risk * lossV(ox(team, tp[0]), oy(team, tp[1]))) * noise() });
    }
  } else {
    // 슈팅 (공격 3분의 1 지역에서만. 중거리는 성향이 있을 때만 가끔)
    const dGoal = hyp(105 - hx, 34 - hy);
    if (hx >= 70 && dGoal < 30 && (dGoal <= 21 || (H.longShot && rand() < 0.35))) {
      const q = xgAt(hx, hy) * (near < 1.6 ? 0.55 : near < 3 ? 0.8 : 1);
      opts.push({ k: "shoot", u: (q * 1.5 + 0.02) * noise() * (S.shootMul?.[team] ?? 1) });
    } else if (POT_U && hx >= 66 && dGoal > 21 && dGoal <= 30 && Math.abs(hy - 34) < 17 && near > 1.5 && !H.me && !S.bias && !S.scur && !S.script.length && !(S.plan && !S.plan.recycle)) {
      opts.push({ k: "shoot", pot: true, u: POT_U * (near > 4 ? 1.4 : 1) * noise() * (S.shootMul?.[team] ?? 1) });   // 중거리 시도 (§90): 공격 계획 없이 박스 앞에서 공을 잡으면 가끔 때려 봄. 대부분 막히거나 빗나감
    }
    // 패스
    const off = offLine(S, team);
    for (const r of S.P) {
      if (r.team !== team || r === H || !r.ri) continue;
      const lead = r.ov?.recv ? 0 : 0.45;
      const tp = [clamp(r.x + r.vx * lead + g * (r.pos === "FW" ? 1.5 : 0.5), 2, 103), clamp(r.y + r.vy * lead, 2, 66)];
      const rx = ox(team, tp[0]), ry = oy(team, tp[1]);
      const dist = hyp(tp[0] - H.x, tp[1] - H.y);
      const build = S.plan?.build && S.plan.team === team;
      if (dist < 4 || dist > (build ? 26 : st.long || cw ? 50 : 40)) continue;
      const wide = hx > 78 && Math.abs(hy - 34) > 12 && rx > 86 && Math.abs(ry - 34) < 12;
      const air = wide || dist > 32;
      const lr = laneRisk(S, H, r, tp, air);
      const offside = ox(team, r.x) > off + 0.3 && rx > 52.5;
      let v = keepV(rx, ry);
      if (wide) v = 0.17 * Math.exp((r.st.jump - 50) / 60) * (st.cross ? 1.3 : 1);          // 크로스: 문전 경합
      const mid = lossV((hx + rx) / 2, (hy + ry) / 2);
      let free = 99; for (const o of S.P) if (o.team === foe && o.ri) free = Math.min(free, hyp(o.x - tp[0], o.y - tp[1]));
      v += clamp(free - 2, 0, 6) * 0.0012;                                                 // 받을 자리에 여유가 있으면 더 좋음
      let u = (1 - lr.risk) * (v + clamp(rx - hx, -15, 30) * S.prog * (cw ? 1.8 : st.keep ? 0.75 : 1) * (S.gs[team].cur === "chase" ? 1 + 0.15 * S.gs[team].k : S.gs[team].cur === "open" ? 1 + 0.1 * S.gs[team].k : 1)) - lr.risk * mid;   // 점유형은 앞으로 덜 서두름
      if (offside) u = Math.min(u, 0) - 0.01;
      if (air && !wide) u *= st.long ? 0.6 : cw ? 0.55 : 0.4;
      if (r === S.chain[S.chain.length - 1]) u *= 0.75;                                       // 방금 준 선수에게 바로 돌려주는 건 덜
      if (st.keep && !air) u *= 1.1 * (1 - lr.risk * 0.6);   // 점유형: 끊길 만한 패스는 덜 고름 (공을 지킴)
      if (st.long && air && !wide && r.pos === "FW" && (H.pos === "DF" || H.pos === "GK")) u *= 1.4;   // 롱볼형: 수비가 공격수 머리로 바로
      if (st.ace && r.ace) u *= 1.5;
      if (build) { if (air) continue; u = (1 - lr.risk) * (keepV(rx, ry) + clamp(rx - hx, -10, 20) * S.prog * 0.5 + 0.006) - lr.risk * mid * 1.4; }   // 빌드업: 안전한 짧은 패스
      if (r.runUntil > S.t && free > 3) u *= 1.35;                                           // 패스하고 뛰어든 선수 (원투)
      if (r.me && S.bias?.me) u = u > 0 ? u * S.bias.me : u;
      opts.push({ k: "pass", r, tp, air, cross: wide, u: (u > 0 ? u * noise() : u), risk: lr.risk });
      // 침투 패스: 뛰어드는 선수 앞 빈 공간으로
      if ((r.runner || r.pos === "FW" || r.runUntil > S.t) && !build && !offside && ox(team, r.x) > 55 && ox(team, r.x) > hx - 5) {
        for (const L of [7, 12]) {
          const sp = [clamp(r.x + g * L, 3, 102), clamp(r.y + (34 - r.y) * 0.15, 3, 65)];
          const sx = ox(team, sp[0]), sy = oy(team, sp[1]);
          if (sx > 101) continue;
          const d2 = hyp(sp[0] - H.x, sp[1] - H.y);
          if (d2 > 48) continue;
          const air2 = d2 > 30;
          const lr2 = laneRisk(S, H, r, sp, air2);
          let u2 = (1 - lr2.risk) * (keepV(sx, sy) + clamp(sx - hx, -15, 30) * S.prog) - lr2.risk * lossV((hx + sx) / 2, (hy + sy) / 2);
          u2 *= (S.style[team]?.counter ? 1.15 : 1) * (air2 ? 0.45 : 1);
          if (u2 > 0) { const fp = foePace(S, foe, sp); if (r.pace !== 1 || fp !== 1) u2 *= clamp(1 + (r.pace - fp) * 4, 0.75, 1.35); }   // 발 빠른 선수에게는 뒷공간 패스를 더 (§A)
          if (r.me && S.bias?.me) u2 = u2 > 0 ? u2 * S.bias.me : u2;
          opts.push({ k: "pass", r, tp: sp, air: air2, through: true, space: true, u: u2 > 0 ? u2 * noise() : u2, risk: lr2.risk });
        }
      }
    }
    // 드리블: 앞에 공간이 있으면 몰고 나감, 수비가 막고 있으면 제치기
    // 앞으로 7m. 박스 근처에서는 골문 쪽으로 파고듦
    const wing = Math.abs(hy - 34) > 14 && hx < 94;                                            // 측면에서는 터치라인을 따라 끝까지
    const k = wing ? 0 : clamp((hx - 72) / 22, 0, 1), gxT = ox(team, 99), dxT = gxT - H.x, dyT = 34 - H.y, dT = hyp(dxT, dyT) || 1;
    const ux = (1 - k) * g + k * dxT / dT, uy = (1 - k) * (34 - H.y) * 0.004 + k * dyT / dT, un = hyp(ux, uy) || 1;
    const ahead = [clamp(H.x + ux / un * 7, 2, 103), clamp(H.y + uy / un * 7, 3, 65)];
    let block = 0, front = false;
    for (const o of S.P) {
      if (o.team !== foe || !o.ri) continue;
      const d = hyp(o.x - ahead[0], o.y - ahead[1]); if (d < 6) block += (6 - d) / 6;
      if (hyp(o.x - H.x, o.y - H.y) < 3.5 && (o.x - H.x) * g > -0.5) front = true;
    }
    // §99 드리블 방향 변주: (1) 측면 깊은 곳에서는 가끔 45도 안쪽 컷인, (2) 앞이 막혔으면 수비가 덜 붙은 대각선으로 탈압박
    // 매 프레임이 아니라 판단할 때만, 난수를 더 쓰지 않고(위상으로) 고름. 뒤로 물러나는·터치라인 밖으로 나가는 방향은 고르지 않음
    let carryKind = "fwd";
    if (!S.scur && !S.script.length && !S.bias) {
      const freeAt = tp => { let f = 99; for (const o of S.P) if (o.team === foe && o.ri) f = Math.min(f, hyp(o.x - tp[0], o.y - tp[1])); return f; };
      const sg = hy < 34 ? 1 : -1;                                                    // 가운데 쪽(+1) / 터치라인 쪽(-1)
      const inward = [clamp(H.x + 4.6, 2, 103), clamp(H.y + sg * 4.8, 3.5, 64.5)];     // 45도 안쪽
      const outward = [clamp(H.x + 4.2, 2, 103), clamp(H.y - sg * 4.4, 3.5, 64.5)];    // 45도 바깥
      const fwd = freeAt(ahead);
      if (front || block > 0.5) {                                                      // 앞이 막혔으면 수비가 비켜 준 대각선으로
        const two = [inward, outward].sort((a, b) => freeAt(b) - freeAt(a))[0];
        if (two && freeAt(two) > fwd + 0.2) { ahead[0] = two[0]; ahead[1] = two[1]; carryKind = two === inward ? "cutin" : "escape"; }
      } else if (wing && hx >= 58 && hx <= 92 && freeAt(inward) > fwd - 0.8 && Math.sin(S.t * 0.37 + H.ph[0] * 1.3) > 0) {
        ahead[0] = inward[0]; ahead[1] = inward[1]; carryKind = "cutin";                // 측면 깊은 곳: 가끔 안쪽으로 접어 들어감 (인사이드 컷인)
      }
    }
    const va = keepV(ox(team, ahead[0]), oy(team, ahead[1])) + 7 * S.prog;
    let carryU;
    if (front || block > 0.6) {
      const pT = clamp(S.tk + 0.06 + ((nearO?.st.def ?? 50) - H.st.drib) / 85 + ((nearO?.bod ?? 0) - H.bod) / BOD_K, 0.1, 0.8);
      carryU = (1 - pT) * va - pT * lose * 0.9;
    } else carryU = va * (1 - Math.min(0.5, block * 0.25)) * (near < 6 ? 0.75 : 1);
    if (st.counter && S.chain.length < 3) carryU *= 1.15;
    if (near > 7 && !front && block < 0.3) carryU *= 1.25;                                   // 앞이 비었으면 몰고 나감
    if (S.plan?.build && near > 6 && hx < 55) carryU *= 1.15;                                 // 빌드업 중 압박이 없으면 몰고 올라감
    if (S.plan?.build && near < 4 && carryU > 0) carryU *= 0.3 + Math.max(0, (H.st.drib - 55) / 100);   // 빌드업 중 압박이 오면 혼자 끌지 않고 짧게 내줌 (드리블 좋은 선수만 가끔 벗겨 냄)
    if ((H.pos === "FW" || H.role === "LM" || H.role === "RM") && hx > 62 && front) carryU *= 1 + (H.st.drib - 50) / 120;   // 공격 3분의 1: 드리블 좋은 선수는 제치기를 더 시도
    if (hx > 70 && carryU > 0) carryU *= near < 5 ? 0.55 : 0.8;                            // 박스 근처에서 계속 끌면 막힘
    opts.push({ k: "carry", carry: carryKind, tp: ahead, u: carryU > 0 ? carryU * noise() * (st.keep ? 0.8 : 1) : carryU });
    // 걷어 내기: 자기 박스 근처에서 압박받으면
    if (hx < 25 && near < 3.5) opts.push({ k: "clear", u: 0.01 * noise() });
    // 공 지키기 (잠깐 기다림)
    if (!H.held) opts.push({ k: "hold", u: near < 2.5 ? here * 0.5 - lose * 0.35 : here * 0.85 * noise() });
  }
  let best = opts[0];
  for (const o of opts) if (o.u > best.u) best = o;
  if (cw && best.k === "pass" && best.r && ox(team, best.tp[0]) - hx >= 18 && hyp(best.tp[0] - H.x, best.tp[1] - H.y) >= 24) emit(S, "counterGo", { team, by: H.name, to: best.r.name });
  if (S.dbg) { const k = (S.plan?.build ? "B_" + (near < 3 ? "압박_" : "") : "") + (hx > 70 ? "F_" : "") + best.k + (best.k === "carry" && best.carry !== "fwd" ? "_" + best.carry : "") + (H.pos === "GK" ? "GK" : "") + (best.air ? "A" : "") + (best.through ? "T" : "") + (best.k === "pass" && best.r && ox(team, best.tp[0]) < hx - 3 ? "back" : ""); S.dbg[k] = (S.dbg[k] || 0) + 1; }
  act(S, H, best);
}
function avgDef(S, team) { let s = 0, n = 0; for (const p of S.P) if (p.team === team && p.pos !== "GK") { s += p.st.def; n++; } return n ? s / n : 50; }

function act(S, H, o) {
  const g = dirOf(H.team);
  if (o.k === "shoot") return shoot(S, H, o.pot ? { kind: "long", pot: true } : {});
  if (o.k === "pass") return passTo(S, H, o.r, o.tp, { air: o.air, cross: o.cross, space: !!o.space });
  if (o.k === "carry") {
    H.ov = OV(o.tp[0], o.tp[1], DRIB + (H.st.drib - 50) / 60, "carry");
    S.decideAt = S.t + range(0.5, 0.9);
    return;
  }
  if (o.k === "clear") {
    const touch = Math.abs(H.y - 34) > 16 && rand() < OUT_K.clearTouch;   // 측면에서 몰리면 터치라인 밖으로 (§90)
    const tx = clamp(H.x + g * (touch ? range(12, 28) : range(35, 50)), 3, 102), ty = touch ? (H.y < 34 ? -3 : 71) : clamp(H.y + range(-18, 18), 2, 66);
    emit(S, "clear", { by: H.name, team: H.team, me: H.me, x: ox(H.team, H.x) });
    launch(S, tx, ty, { air: true, h: 9, kind: "clear", then: S2 => landLoose(S2) });
    S.last = H; S.lastTeam = H.team;
    return;
  }
  // 공 지키기: 제자리에 서 있지 않고 가장 가까운 상대 반대쪽으로 몸을 돌려 비켜섬
  let nx = 0, ny = 0, nd = 99;
  for (const q of S.P) if (q.team !== H.team && q.ri) { const d = hyp(q.x - H.x, q.y - H.y); if (d < nd) { nd = d; nx = q.x; ny = q.y; } }
  if (nd < 8) { const ux = (H.x - nx) / Math.max(0.5, nd), uy = (H.y - ny) / Math.max(0.5, nd); H.ov = OV(clamp(H.x + ux * 2.5 + g * 0.6, 3, 102), clamp(H.y + uy * 2.5, 3, 65), 2.6, "carry"); }
  else H.ov = OV(clamp(H.x + g * 2.5, 3, 102), H.y, 3.2, "carry");
  H.held = true; S.decideAt = S.t + range(0.3, 0.6);
}

// 패스 실행: 찬 순간 결과(성공·가로채기·빗나감·오프사이드)를 정하고 공을 보냄
export function passTo(S, H, r, tp, { air = false, cross = false, force = false, kind, noOff = false, step = null, space = false } = {}) {
  const team = H.team;
  const d = hyp(tp[0] - S.ball.x, tp[1] - S.ball.y);
  const offside = !force && !noOff && ox(team, r.x) > offLine(S, team) + 0.3 && ox(team, tp[0]) > 52.5;
  S.passD = d;                                             // 방금 찬 패스 길이 (해설이 길게라고 말해도 되는지)
  S.passAir = !!air;                                       // 방금 찬 패스가 떴는지 (해설이 '머리로'라고 말해도 되는지, §90)
  const lr = laneRisk(S, H, r, tp, air);
  const pk = kind || (cross ? "cross" : air ? (d > 40 ? "long" : "air") : (ox(team, tp[0]) - ox(team, H.x) > 14 && ox(team, tp[0]) > 60 ? "through" : "ground"));
  emit(S, "pass", { from: H.name, to: r.name, team, kind: pk, fx: ox(team, H.x), fy: oy(team, H.y), tx: ox(team, tp[0]), ty: oy(team, tp[1]), me: H.me, toMe: r.me });
  if (S.style[team]?.long && air && r.pos === "FW" && (H.pos === "DF" || H.pos === "GK") && hyp(tp[0] - H.x, tp[1] - H.y) >= 32) emit(S, "longBall", { team, by: H.name, to: r.name });   // 롱볼형: 뒤에서 공격수 머리로
  if (S.plan?.build && S.plan.team === team) S.plan.done++;
  // 패스하고 움직이기: 준 선수는 앞쪽 빈 공간으로 뛰어 다시 받을 준비 (원투). 수비·골키퍼는 빼고
  if (!force && H.pos !== "GK" && H.pos !== "DF" && ox(team, H.x) > 30 && ox(team, H.x) < 88 && rand() < 0.6) {
    const g = dirOf(team), side = Math.abs(r.y - H.y) > 2 ? Math.sign(H.y - r.y) * 0 : (H.y < 34 ? 1 : -1);
    H.runUntil = S.t + range(1.3, 2.0);
    H.runTo[0] = clamp(r.x + g * range(7, 11), 3, 102); H.runTo[1] = clamp(H.y + (r.y - H.y) * 0.3 + side * 3, 4, 64);
  }
  S.last = H; S.lastTeam = team;
  S.chain.push(H);
  H.ov = null;
  if (!force && air && ox(team, H.x) >= 72 && Math.abs(oy(team, H.y) - 34) > 12 && ox(team, tp[0]) > 84 && Math.abs(oy(team, tp[1]) - 34) < 16) {   // 측면 크로스가 바로 앞 수비 발에 맞음 (§90)
    const bl = S.P.filter(p => p.team !== team && p.pos !== "GK" && p.ri && hyp(p.x - H.x, p.y - H.y) < 2.4 && (tp[0] - H.x) * (p.x - H.x) + (tp[1] - H.y) * (p.y - H.y) > 0)[0];
    if (bl && rand() < OUT_K.crossBlock) {
      emit(S, "crossBlock", { by: bl.name, team: bl.team, from: H.name, me: bl.me, fromMe: H.me });
      S.last = bl; S.lastTeam = bl.team; r.ov = null;
      if (rand() < 0.6) {                                    // 골라인 밖으로: 코너킥
        S.deflect = { kind: "block", t: S.t };
        launch(S, team === "us" ? 106.5 : -1.5, clamp(H.y + (H.y < 34 ? 1 : -1) * range(0, 6), 1, 67), { air: true, h: 2, kind: "deflect", then: S2 => landLoose(S2) });
      } else launch(S, clamp(H.x - dirOf(team) * range(3, 8), 2, 103), clamp(H.y + (34 - H.y) * range(0.1, 0.4), 1, 67), { air: rand() < 0.5, h: 1.5, kind: "deflect", then: S2 => landLoose(S2) });
      return;
    }
  }
  const err = force ? 0 : clamp(0.035 + (55 - H.st.pass) / 650 + (air ? 0.04 : 0) + (step != null ? 0 : wxOf(S).err), 0.01, 0.12) * (step != null ? 0.5 : 1)
    * (S.plan?.build && S.plan.team === team && !air && d < 20 ? 0.5 : 1);                 // 빌드업의 짧은 패스는 실수가 적음
  let roll = rand();
  if (roll < err) {                                    // 빗나간 패스: 엉뚱한 곳으로 흘러감
    let ex = clamp(tp[0] + range(-7, 7), -2, 107), ey = clamp(tp[1] + range(-7, 7), -2, 70);
    if (Math.abs(tp[1] - 34) > 20 && rand() < OUT_K.errTouch) ey = tp[1] < 34 ? range(-3, -0.8) : range(68.8, 71);   // 측면으로 보낸 패스가 길어 터치라인 밖으로 (§90)
    launch(S, ex, ey, { air, kind: "pass", then: S2 => landLoose(S2) });
    r.ov = OV(ex, ey, SPRINT, "recv");
    return;
  }
  roll = rand();
  const brk = step != null ? (S.brk?.[team] ?? S.brk0) * (team === "them" && S.bias?.them ? 0.5 : 1) : 1;
  if (!force && roll < Math.min(0.95, lr.risk * brk) && lr.list.length) {     // 가로채기
    let w = rand() * lr.list.reduce((a, x) => a + x[1], 0), pick = lr.list[0];
    for (const x of lr.list) { if ((w -= x[1]) <= 0) { pick = x; break; } }
    const [o, , pt, s] = pick;
    const T = 0.1 + s * lr.T;
    launch(S, pt[0], pt[1], { air: air && s > 0.85, T, kind: "pass", then: S2 => {
      if (hyp(o.x - pt[0], o.y - pt[1]) < 2.8 && Math.abs(pt[1] - 34) > 22 && !o.me && rand() < OUT_K.cutTouch) {   // 측면에서 발을 뻗어 끊었지만 공이 터치라인 밖으로 (§90)
        emit(S2, "intercept", { by: o.name, team: o.team, from: H.name, r: r.name, me: o.me, x: pt[0], out: true });
        S2.last = o; S2.lastTeam = o.team;
        launch(S2, clamp(pt[0] + range(-4, 4), 2, 103), pt[1] < 34 ? -1.5 : 69.5, { h: 0.8, kind: "deflect", then: S3 => landLoose(S3) });
        return;
      }
      if (hyp(o.x - pt[0], o.y - pt[1]) < 2.8) { emit(S2, air ? "header" : "intercept", { by: o.name, team: o.team, from: H.name, r: r.name, me: o.me, x: pt[0] });
        if (air && o.pos !== "GK") { const g2 = dirOf(o.team); launch(S2, clamp(pt[0] + g2 * range(14, 26), 2, 103), clamp(pt[1] + range(-12, 12), 2, 66), { air: true, h: 5, kind: "clear", then: S3 => landLoose(S3) }); S2.last = o; S2.lastTeam = o.team; }
        else { give(S2, o); if (o.pos === "GK") emit(S2, "claim", { by: o.name, team: o.team }); } }
      else landLoose(S2);
    } });
    o.ov = OV(pt[0], pt[1], 9, "recv");
    r.ov = OV(tp[0], tp[1], RUN, "recv");
    return;
  }
  if (S.plan && S.plan.team === team) S.plan.expect = step != null ? { r, i: step } : null;
  // 바람 부는 날: 공중볼이 조금 옆으로 밀린다 (대본 연출·강제 패스는 그대로)
  const drift = S.wx === "wind" && air && !force && step == null ? range(-wxOf(S).drift, wxOf(S).drift) : 0;
  const tp2 = drift ? [tp[0], clamp(tp[1] + drift, 1.5, 66.5)] : tp;
  let chaser = null;
  if (space) {                                          // 수비 뒤 공간: 가장 가까운 수비가 반 박자 늦게 쫓아감
    chaser = S.P.filter(p => p.team !== team && p.ri && p.pos !== "GK" && !(p.stun > 0)).sort((a, b) => hyp(a.x - tp[0], a.y - tp[1]) - hyp(b.x - tp[0], b.y - tp[1]))[0] || null;
    if (chaser) chaser.ov = OV(tp[0] - dirOf(team) * 2.4, tp[1] + (chaser.y < tp[1] ? -1.3 : 1.3), 7.5, "recv");
  }
  const T = launch(S, tp2[0], tp2[1], { air, kind: "pass", h: cross ? 3.2 : air && space ? Math.min(9, 2.5 + d * 0.12) : undefined, then: S2 => arrive(S2, r, H, pk, offside, space ? chaser?.name || "" : null) });
  if (space && S.ball.fl) { const need = hyp(r.x - tp2[0], r.y - tp2[1]) / 8.4 + 0.1; if (S.ball.fl.T < need) S.ball.fl.T = need; }
  const need = hyp(r.x - tp2[0], r.y - tp2[1]) / Math.max(0.2, S.ball.fl?.T ?? T);
  r.ov = OV(tp2[0] - dirOf(team) * 0.6, tp2[1], clamp(Math.max(space ? SPRINT : RUN, need * 1.05), RUN, 9.5), "recv");
  if (cross) { let n = 0; for (const p of S.P) if (p.team === team && p !== H && p.ri && (p.boxRun || ox(team, p.x) > 86)) n++; if (n >= 2) emit(S, "boxRun", { by: H.name, team, n, me: H.me }); }
}
function arrive(S, r, from, kind, offside, space = null) {
  const b = S.ball;
  if (offside && hyp(r.x - b.x, r.y - b.y) < 4) {
    emit(S, "offside", { r: r.name, team: r.team, me: r.me });
    return setRestart(S, "fk", other(r.team), b.x, b.y);
  }
  // 공중볼: 문전 경합 (헤더, 골키퍼, 수비가 걷어 냄)
  if (kind === "cross" || kind === "air" || kind === "long") {
    const def = other(r.team);
    const gk = gkOf(S, def);
    const inBox = ox(r.team, b.x) > 88.5 && Math.abs(b.y - 34) < 20;
    if (gk && inBox && hyp(gk.x - b.x, gk.y - b.y) < 3.2 && ox(r.team, b.x) > 94 && rand() < (S.gkStyle[def] === "aerial" ? 0.68 : 0.55)) { emit(S, "claim", { by: gk.name, team: def }); return give(S, gk); }   // 골키퍼가 손 닿는 거리일 때만 (멀리서 공이 미끄러져 붙지 않게)
    const ds = S.P.filter(p => p.team === def && p.pos !== "GK" && hyp(p.x - b.x, p.y - b.y) < 3.2);
    const rd = hyp(r.x - b.x, r.y - b.y);
    if (space != null && rd < 3.4) { give(S, r); emit(S, "recv", { p: r.name, team: r.team, from: from.name, fx: from.x, fy: from.y, kind, me: r.me, x: b.x, y: b.y, air: true, behind: true, chaser: space || null }); planRecv(S, r); return; }
    if (rd > 3.4 && !ds.length) { if (S.dbg) S.dbg["missA_" + kind] = (S.dbg["missA_" + kind] || 0) + 1; return landLoose(S); }
    let pAtt = rd > 3.4 ? 0 : ds.length ? clamp(0.5 + (r.st.jump - Math.max(...ds.map(d => d.st.jump))) / 70 - (ds.length - 1) * 0.12 + (kind === "cross" && S.lastRestart === "corner" ? 0.04 : 0), 0.12, 0.85) : 0.92;   // 코너킥 크로스: 문전에서 한 발 먼저 뛰어드는 쪽이 조금 유리 (§93)
    if (S.dbg) S.dbg["duelA_" + kind] = (S.dbg["duelA_" + kind] || 0) + 1;
    if (rand() < pAtt) {
      if (inBox && ox(r.team, b.x) > 90 && kind !== "long" && !(r.me && S.bias?.me)) {   // 내 장면을 기다릴 때는 내가 받고 멈춤
        const P = S.plan, nod = P && !P.recycle && P.team === r.team && P.expect?.r === r && P.steps[P.expect.i]?.nod && !S.scur && !S.script.length;
        planRecv(S, r, true);
        if (nod) {                                         // 반대편 포스트에서 머리로 다시 문전으로 (§130). 받을 동료가 가까이 없으면 그냥 헤더 슈팅
          const n2 = planNext(S);
          if (n2 && n2.r !== r && !(n2.r.me && S.bias?.me) && hyp(n2.r.x - b.x, n2.r.y - b.y) < 16) return passTo(S, r, n2.r, [n2.r.x + dirOf(r.team) * 0.5, n2.r.y], { air: true, force: true, kind: "head", step: n2.j });
        }
        return shoot(S, r, { kind: "head", assist: from });
      }
      give(S, r); emit(S, "recv", { p: r.name, team: r.team, from: from.name, fx: from.x, fy: from.y, kind, me: r.me, x: b.x, y: b.y, air: true, behind: space != null, chaser: space || null }); planRecv(S, r);
      return;
    }
    const d = ds.sort((a, b2) => hyp(a.x - b.x, a.y - b.y) - hyp(b2.x - b.x, b2.y - b.y))[0];
    if (!d) return landLoose(S);
    emit(S, "header", { by: d.name, team: d.team, me: d.me, from: from.name, r: r.name, x: b.x });
    S.last = d; S.lastTeam = d.team;
    const g = dirOf(d.team);
    const mate = ox(d.team, b.x) > 30 && rand() < 0.5 ? S.P.filter(p => p.team === d.team && p !== d && p.ri && hyp(p.x - b.x, p.y - b.y) < 16).sort((p, q) => hyp(p.x - b.x, p.y - b.y) - hyp(q.x - b.x, q.y - b.y))[0] : null;
    if (mate) { S.poss = d.team; S.chain = []; return passTo(S, d, mate, [mate.x, mate.y], { air: true, force: true, kind: "head" }); }
    if (kind === "cross" && ox(d.team, b.x) < 16 && rand() < OUT_K.headBehind) {    // 자기 골문 앞 크로스를 머리로 골라인 밖으로 (코너킥, §90)
      const gy = b.y + range(-9, 9), ty = Math.abs(gy - 34) < 7 ? 34 + (gy < 34 ? -1 : 1) * range(7, 13) : gy;
      S.deflect = { kind: "clear", t: S.t };
      launch(S, d.team === "us" ? -1.5 : 106.5, clamp(ty, 4, 64), { air: true, h: 3.5, kind: "clear", then: S2 => landLoose(S2) });
      return;
    }
    launch(S, clamp(b.x + g * range(12, 24), 2, 103), clamp(b.y + range(-14, 14), 1, 67), { air: true, h: 5, kind: "clear", then: S2 => landLoose(S2) });
    return;
  }
  if (hyp(r.x - b.x, r.y - b.y) < 2.6) { give(S, r); emit(S, "recv", { p: r.name, team: r.team, from: from.name, fx: from.x, fy: from.y, kind, me: r.me, x: b.x, y: b.y, overlap: !!r.overlap, ax: ox(r.team, b.x), behind: space != null, chaser: space || null }); planRecv(S, r); }
  else { if (S.dbg) S.dbg["miss_" + kind] = (S.dbg["miss_" + kind] || 0) + 1; landLoose(S); }
}
// 장면 연출용: from이 찬 땅볼이 (x, y)에 멈춤 (받는 선수 없음, 마지막 터치는 from)
export function kickLoose(S, from, x, y, T) {
  S.last = from; S.lastTeam = from.team; S.holder = null; from.ov = null;
  emit(S, "pass", { from: from.name, to: "", team: from.team, kind: "through", me: from.me, toMe: false, silent: true });
  launch(S, clamp(x, 1, 104), clamp(y, 1, 67), { T, kind: "pass", then: S2 => landLoose(S2) });
}
// 붙어 있던 수비(by)가 발을 뻗어 공을 라인 밖으로 차 냄: 공이 실제로 라인을 넘은 뒤 스로인·코너킥 (세트피스 장면을 기다릴 때)
export function pokeOut(S, by, x, y) {
  S.last = by; S.lastTeam = by.team; S.lastClear = null;
  for (const q of S.P) if (q.ov && (q.ov.recv || q.ov.carry)) q.ov = null;
  launch(S, x, y, { kind: "pass", then: S2 => landLoose(S2) });
}
// 공이 땅에 떨어짐: 밖이면 경기 재개, 아니면 흘러 있는 공
function landLoose(S) {
  const b = S.ball;
  for (const q of S.P) if (q.ov && (q.ov.recv || q.ov.carry)) q.ov = null;
  if (outCheck(S)) return;
  S.holder = null; b.roll = null;
}
function outCheck(S) {
  const b = S.ball;
  if (b.x > 0 && b.x < 105 && b.y > 0 && b.y < 68) return false;
  const lastTeam = S.lastTeam || "us";
  if (b.y <= 0 || b.y >= 68) {
    emit(S, "out", { kind: "throw", team: other(lastTeam), by: S.last?.name, byTeam: lastTeam });
    setRestart(S, "throw", other(lastTeam), clamp(b.x, 1, 104), b.y <= 0 ? 0.3 : 67.7);
    return true;
  }
  const atkGoalOf = b.x >= 105 ? "us" : "them";            // 이 골라인을 공격하는 팀
  if (lastTeam === atkGoalOf) { emit(S, "out", { kind: "goalkick", team: other(atkGoalOf), by: S.last?.name, byTeam: lastTeam }); setRestart(S, "goalkick", other(atkGoalOf)); }
  else { emit(S, "out", { kind: "corner", team: atkGoalOf, by: S.last?.name, byTeam: lastTeam, cause: S.deflect && S.t - S.deflect.t < 4 ? S.deflect.kind : S.last?.pos === "GK" ? "save" : "clear" }); S.deflect = null; setRestart(S, "corner", atkGoalOf, b.x >= 105 ? 104.3 : 0.7, b.y < 34 ? 0.7 : 67.3); }
  return true;
}

// ── 슈팅 ──
// 결과는 찬 순간 정함 (opts.result로 정해서 넣을 수도 있음: 내 장면 선택 결과)
// ── 골키퍼 성향 (§132) ──
// 성향마다 잘 막는 슈팅과 약한 슈팅이 있음 (골 확률 배율). base는 성향마다 실제 슈팅 분포에서 평균이 1이 되게 맞춘 값
// (tools/dev/keeper-audit.mjs가 성향별 '배율 평균'을 잼). 페널티킥에는 쓰지 않음
export const GK_STYLE = {
  sweeper: { base: 1.01, oneOn: 0.8, chip: 1.3, long: 1.12 },   // 나오는 골키퍼: 1 대 1에 강하고, 머리 위로 넘기는 칩슛·중거리에 약함
  reflex:  { base: 1, close: 0.85, long: 1.1 },              // 반사신경: 코앞 슈팅에 강하고 중거리에 약함
  aerial:  { base: 1.01, head: 0.85, close: 1.06 },             // 공중볼: 헤더에 강하고(크로스도 더 잘 잡음), 가까운 땅볼에 조금 약함
  steady:  { base: 1.01, long: 0.82, fk: 0.85, close: 1.08, oneOn: 1.06 },   // 안정형: 중거리·프리킥에 강하고 코앞·1 대 1에 조금 약함
};
const GK_KEYS = ["oneOn", "close", "head", "long", "chip", "fk"];
export function gkMul(style, f) {
  const g = GK_STYLE[style]; if (!g) return 1;
  let k = g.base; for (const key of GK_KEYS) if (f[key] && g[key]) k *= g[key];
  return k;
}
// 골이 아닌 슈팅이 어떻게 안 들어갔는지 (§132): 빗나감 over 위로·near 한 뼘 옆·side 옆그물 / 골대 post 기둥·bar 크로스바 / 선방 catch·parry·feet 발·corner 손끝으로 코너
function missDetail(result, kind, hx, hy, dGoal) {
  const r = rand(), tight = Math.abs(hy - 34) > Math.max(1, 105 - hx) * 0.9, long = kind === "long" || dGoal > 21;
  if (result === "wide") {
    if (kind === "head") return r < 0.65 ? "over" : "near";
    if (tight) return r < 0.6 ? "side" : r < 0.9 ? "near" : "over";
    if (long) return r < 0.55 ? "over" : r < 0.85 ? "near" : "side";
    return r < 0.4 ? "over" : r < 0.85 ? "near" : "side";
  }
  if (result === "post") return r < (kind === "head" || long ? 0.6 : 0.35) ? "bar" : "post";
  if (result === "save") {
    if (dGoal < 11) return r < 0.35 ? "catch" : r < 0.75 ? "feet" : "corner";   // 선방 중 손끝으로 코너는 예전(약 16%)과 같게
    if (long) return r < 0.72 ? "catch" : r < 0.88 ? "parry" : "corner";
    if (kind === "head") return r < 0.66 ? "catch" : r < 0.84 ? "parry" : "corner";
    return r < 0.58 ? "catch" : r < 0.85 ? "parry" : "corner";
  }
  return null;
}
export function shoot(S, H, opts = {}) {
  const team = H.team, def = other(team);
  const hx = ox(team, H.x), hy = oy(team, H.y);
  const kind = opts.kind || (hyp(105 - hx, 34 - hy) > 21 ? "long" : "shot");
  let result = opts.result;
  let q = 0;
  if (!result) {
    const near = S.P.filter(p => p.team === def && p.pos !== "GK").reduce((m, o) => Math.min(m, hyp(o.x - H.x, o.y - H.y)), 99);
    q = xgAt(hx, hy) * (near < 1.5 ? 0.6 : near < 3 ? 0.82 : 1) * (kind === "head" ? 0.75 : kind === "chip" ? 1.6 : 1);
    q *= Math.exp(((H.st.shoot ?? 50) - (S.str[team] || 50)) / 40);
    q *= 1 + (team === "us" ? 1 : -1) * (S.flow || 0) * 0.3;
    if (H.qMul) q *= H.qMul(kind);
    if (opts.qm) q *= opts.qm;                              // 상황 보정 (프리킥을 옆으로 받아 찬 슈팅: 벽이 뛰어나와 막음)
    q *= wxOf(S).shot;                                      // 비·눈 오는 날은 공이 미끄럽고 무거워 슈팅이 조금 약해짐
    const gs = S.gkStyle[def];
    if (gs && kind !== "pk") { const dG = hyp(105 - hx, 34 - hy); q *= gkMul(gs, { oneOn: S.oneOn === H, close: dG < 11, head: kind === "head", long: kind === "long" || dG > 21, chip: kind === "chip", fk: kind === "fk" }); }   // §132
    if (opts.pot || kind === "fk") q = clamp(q * (kind === "fk" ? FK_Q : POT_Q), 0.005, 0.2);   // 중거리 시도·직접 프리킥: 전력 보정(conv) 없이 실제 확률 가깝게 (§90, 프리킥 배율은 §92에서 3.2로 — 0.2 상한이 곧 "프리킥은 20%까지")
    else q = clamp(q * (S.conv?.[team] ?? 1), 0.005, 0.8);
    const gk0 = gkOf(S, def); if (gk0 && gk0.stun > 0) q = Math.max(q, 0.35);                       // 골키퍼를 제친 뒤 빈 골문
    const r = rand();
    if (r < q) result = "goal";
    else {
      const w = rand(), pBlock = kind === "fk" ? 0.3 : opts.pot ? 0.42 : near < 2 ? 0.28 : 0.1;   // 프리킥은 벽, 중거리는 앞의 수비 몸에
      const pSave = opts.pot ? 0.26 : 0.42, pPost = opts.pot ? 0.04 : 0.08;   // 중거리 시도는 빗나가는 것도 많음
      result = w < pBlock ? "block" : w < pBlock + pSave ? "save" : w < pBlock + pSave + pPost ? "post" : "wide";
    }
  }
  // §132 어떻게 안 들어갔는지 (장면 결과는 문장이 정한 값만, 없으면 예전 궤적)
  let miss = opts.miss || (S.shotVar && !opts.result && result !== "goal" && result !== "block" && kind !== "pk" ? missDetail(result, kind, hx, hy, hyp(105 - hx, 34 - hy)) : null);
  const assist = opts.assist !== undefined ? opts.assist : (S.chain.length && S.chain[S.chain.length - 1] !== H && S.chain[S.chain.length - 1].team === team ? S.chain[S.chain.length - 1] : null);
  const gk = gkOf(S, def);
  const goalX = team === "us" ? 105 : 0;
  let ty = range(30.8, 37.2);
  let tx = goalX + dirOf(team) * 0.8;
  let hFl = null, zE = 0, ground = false;
  if (result === "wide" && miss === "over") {                // 크로스바 위로: 골문 안쪽 방향, 골라인에서 2.8m쯤 높이
    ty = range(31.5, 36.5); tx = goalX + dirOf(team) * range(1.5, 3);   // 골라인 바로 뒤 (예전 빗나감과 비행 시간이 비슷하게)
    const dL = Math.abs(goalX - H.x), dT = hyp(tx - H.x, ty - H.y), u = clamp(dL / Math.max(0.5, dT), 0.2, 0.95);
    hFl = clamp(2.8 / (4 * u * (1 - u)), 2.5, 9);
  } else if (result === "wide" && (miss === "near" || miss === "side")) {   // 한 뼘 옆 / 옆그물 (슈팅한 쪽 골대 바깥)
    const lo = miss === "side" ? hy < 34 : rand() < 0.5, off = miss === "side" ? range(0.1, 0.5) : range(0.3, 1.1);
    ty = lo ? 30.34 - off : 37.66 + off; tx = goalX + dirOf(team) * (miss === "side" ? 0.7 : 1.2);
  } else if (result === "wide") { ty = rand() < 0.5 ? range(26, 30) : range(38, 42); tx = goalX + dirOf(team) * 1.2; }
  if (result === "post" && miss === "bar") { ty = range(31.5, 36.5); tx = goalX - dirOf(team) * 0.2; zE = 2.4; hFl = 1.1; }   // 크로스바: 그 높이에서 맞고 튀어나옴
  else if (result === "post") { ty = rand() < 0.5 ? 30.35 : 37.65; tx = goalX - dirOf(team) * 0.2; }
  if (result === "save" && gk && gk.stun > 0) { result = "post"; if (miss) miss = "post"; }   // 쓰러진 골키퍼는 막을 수 없음 (골대를 맞고 나옴)
  if (result === "save") { tx = goalX - dirOf(team) * 1.3; if (gk) { tx = gk.x + (goalX - gk.x) * 0.25; ty = clamp(gk.y, 29.5, 38.5); } }   // 선방: 골키퍼가 있는 쪽으로 (멀리서 공이 손에 붙지 않게)
  if (result === "save" && miss === "corner" && gk) { ty = clamp(gk.y + (gk.y < 34 ? -1 : 1) * range(1.6, 2.6), 30.8, 37.2); }   // 손끝으로: 골키퍼 옆 구석 쪽 (몸을 날려 닿음)
  if (result === "save" && miss === "feet") ground = true;   // 코앞 땅볼을 발로
  let blocker = null;
  if (result === "block" && opts.blocker) { blocker = opts.blocker; tx = blocker.x - dirOf(team) * 0.4; ty = blocker.y; }       // 정해진 수비(나)의 몸에 맞음
  else if (result === "block") {
    blocker = S.P.filter(p => p.team === def && p.pos !== "GK").sort((a, b) => hyp(a.x - H.x, a.y - H.y) - hyp(b.x - H.x, b.y - H.y))[0];
    if (blocker) { tx = (H.x + blocker.x) / 2 + dirOf(team) * 0.8; ty = (H.y + blocker.y) / 2; } else result = "save";
  }
  if (gk && result !== "block") {
    const dive = result === "save" ? ty : result === "goal" ? ty + (ty > 34 ? -2.4 : 2.4) : 34 + (ty - 34) * 0.4;
    gk.ov = result === "save" ? OV(tx, ty, 9) : OV(goalX - dirOf(team) * 1.2, clamp(dive, 30, 38), 9);
  }
  const saveKind = opts.saveKind || (miss === "catch" || miss === "corner" ? miss : miss === "parry" || miss === "feet" ? "parry" : null);
  S.shot = { by: H, team, result, kind, assist, pot: !!opts.pot, forced: !!opts.result, gk, blocker, saveKind, parryTo: opts.parryTo || null, miss };
  emit(S, "shot", { by: H.name, team, kind, result, pot: !!opts.pot, me: H.me, assist: assist?.name || null, assistMe: !!assist?.me, x: hx, y: hy, q, silent: !!opts.silent, forced: !!opts.result });
  S.last = H; S.lastTeam = team; H.ov = null;
  const airR = kind === "head" || kind === "long" || kind === "chip" || rand() < 0.3;
  launch(S, tx, ty, { shot: true, air: hFl != null || zE ? true : ground ? false : airR, h: hFl ?? (kind === "head" ? 1.6 : kind === "chip" ? 4.5 : 1.2), T: kind === "chip" ? 0.5 + hyp(tx - H.x, ty - H.y) / 14 : undefined, kind: "shot", zE, then: S2 => shotEnd(S2) });
}
function shotEnd(S) {
  const sh = S.shot; S.shot = null;
  if (!sh) return landLoose(S);
  const { team, result, gk, by } = sh;
  const def = other(team);
  if (gk) gk.ov = null;
  // 선방: 잡음(catch) / 쳐 냄(parry) / 쳐 내서 골라인 밖(corner). 중계 문장이 이 값을 보고 고름
  let save = null;
  if (result === "save") save = sh.saveKind || (gk && rand() < 0.62 ? "catch" : rand() < 0.45 ? "corner" : "parry");
  if (save === "catch" && (!gk || hyp(gk.x - S.ball.x, gk.y - S.ball.y) > 2.6)) save = "parry";   // 손이 닿을 때만 잡음
  emit(S, "shotEnd", { by: by.name, team, result, me: by.me, gk: gk?.name, blocker: sh.blocker?.name, blockerMe: !!sh.blocker?.me, kind: sh.kind, forced: sh.forced, assist: sh.assist?.name || null, assistMe: !!sh.assist?.me, save, ...(S.shotVar || S.gkStyle[def] ? { miss: sh.miss && (result !== "save" || save === sh.saveKind) ? sh.miss : result === "save" ? save : null, style: S.gkStyle[def], one: S.oneOn === by } : {}) });
  if (result === "goal") {
    S.ball.x = team === "us" ? 104.6 : 0.4;
    S.sc[team]++;
    if (S.gsOn && Math.abs(S.sc.us - S.sc.them) <= 2 && minuteOf(S) < 64) { S.surge[team] = S.t + CELEBRATE + 18; S.surgeSaid[team] = false; }   // 골을 넣은 팀이 기세를 몰아 압박 (킥오프 뒤 약 4분)
    emit(S, "goal", { team, by: by.name, me: by.me, assist: sh.assist?.name || null, assistMe: !!sh.assist?.me, forced: sh.forced, kind: sh.kind });
    S.phase = "dead"; S.restart = { kind: "kickoff", team: def, at: S.t + 99, celebrate: S.t + CELEBRATE, goalAt: S.t };
    S.holder = null;
    celebrate(S, team, by);
    return;
  }
  // 공을 골라인 밖으로 실제로 보냄 (코너킥은 공이 라인을 넘은 뒤 outCheck가 선언)
  const overLine = (kind, spread) => {
    const goalX = team === "us" ? 106.5 : -1.5;
    let ty = S.ball.y + range(-spread, spread);
    if (Math.abs(ty - 34) < 6) ty = 34 + (ty < 34 ? -1 : 1) * range(6, 12);
    S.deflect = { kind, t: S.t };
    launch(S, goalX, clamp(ty, 2, 66), { air: true, h: 2.2, kind: "deflect", then: S2 => landLoose(S2) });
  };
  if (result === "save") {
    if (save === "catch") return give(S, gk);
    S.last = gk; S.lastTeam = def;
    if (save === "corner") return overLine("save", 9);
    const g = dirOf(def);
    if (sh.parryTo) { launch(S, sh.parryTo[0], sh.parryTo[1], { air: true, h: 2, kind: "parry", then: S2 => landLoose(S2) }); return; }   // 장면 결과: 쳐 낸 공이 정해진 자리로 (흘러나온 공이 내 앞)
    launch(S, clamp(S.ball.x + g * range(6, 12), 2, 103), clamp(S.ball.y + range(-10, 10), 2, 66), { air: sh.miss !== "feet", h: 2, kind: "parry", then: S2 => landLoose(S2) });   // 발로 막은 공은 낮게 흘러나옴 (§132)
    return;
  }
  if (result === "block") {
    S.last = sh.blocker; S.lastTeam = def;
    if (rand() < 0.3) return overLine("block", 12);
    const g = dirOf(def);
    if (sh.pot && rand() < 0.75) {                          // 중거리 시도가 몸에 맞고 흘러나옴: 공격하던 쪽 동료 앞으로 (공격이 이어짐, §90)
      const mt = S.P.filter(p => p.team === team && p !== by && p.ri && p.pos !== "GK" && ox(team, p.x) > 55).sort((a, b) => hyp(a.x - S.ball.x, a.y - S.ball.y) - hyp(b.x - S.ball.x, b.y - S.ball.y))[0];
      if (mt) { launch(S, clamp(mt.x + range(-2, 2), 2, 103), clamp(mt.y + range(-2, 2), 2, 66), { air: rand() < 0.5, h: 1.6, kind: "deflect", then: S2 => landLoose(S2) }); mt.ov = OV(mt.x, mt.y, RUN, "recv"); return; }
    }
    launch(S, clamp(S.ball.x + g * range(4, 12), 2, 103), clamp(S.ball.y + range(-9, 9), 2, 66), { air: rand() < 0.5, h: 2, kind: "deflect", then: S2 => landLoose(S2) });
    return;
  }
  if (result === "post") {
    S.last = by; S.lastTeam = team;
    launch(S, clamp(S.ball.x - dirOf(team) * range(5, 10), 2, 103), clamp(S.ball.y + (S.ball.y < 34 ? -1 : 1) * range(2, 6), 2, 66), { air: true, h: 2, kind: "rebound", then: S2 => landLoose(S2) });
    return;
  }
  // 빗나감: 골킥
  emit(S, "out", { kind: "goalkick", team: def, by: by.name, byTeam: team, shot: true });
  setRestart(S, "goalkick", def);
}


// ── 공격 계획 (data/match.js의 PLAYS) ──
// 공을 잡은 팀은 공격 방식 하나를 정하고(측면, 침투, 롱볼, 역습…), 단계마다 그 자리로 공을 보냄.
// 패스가 끊기는지, 몸싸움에서 지는지는 실제 위치(패스 길, 거리)로 정해지고, brk가 팀 전력 차이를 반영함
const OPEN_PLAYS = PLAYS.filter(p => !["corner", "freekick", "penalty", "throwin"].includes(p.id));
function zoneY(spec, side) {
  if (typeof spec === "number") return spec;
  if (spec === "W") return side < 0 ? 7.5 : 60.5;
  if (spec === "H") return side < 0 ? 20 : 48;
  if (spec === "WO") return side < 0 ? 60.5 : 7.5;   // 반대편 측면 (방향 전환 패스를 차는 쪽)
  if (spec === "HO") return side < 0 ? 48 : 20;
  if (spec === "PF") return side < 0 ? 41 : 27;      // 크로스를 올리는 쪽에서 먼 골대 앞 (§130 반대편 포스트)
  return 34 + side * 3;
}
function endPlan(S) {
  if (S.plan) for (const p of S.P) if (p.ov?.plan) p.ov = null;
  S.plan = null;
}
// 계획의 단계 자리 (그 팀 기준 좌표 → 경기장 절대 좌표). off는 공격 시작 때 한 번 정해진 ±2~3m 자리 오프셋 (§99)
// off는 그 팀 기준 좌표라 상대 팀은 경기장 좌표로 옮길 때 방향이 뒤집힘
function planZone(P, step) {
  const sg = dirOf(P.team);
  const x = ox(P.team, step.at[0]) + sg * (P.off?.[0] || 0);
  const y = oy(P.team, zoneY(step.at[1], P.side)) + sg * (P.off?.[1] || 0);
  return [clamp(x, 1.5, 103.5), clamp(y, 2, 66)];
}
function newPlan(S, H, force = false) {
  const team = H.team, hx = ox(team, H.x), st = S.style[team] || {};
  const won = S.wonAt != null && S.t - S.wonAt < 1.2 && S.lastRestart == null;
  S.lastRestart = null;
  const pA = force || (team === "them" && S.bias?.them) ? 1 : (S.attackP?.[team] ?? 0.75);
  // 빌드업: 자기 진영에서 공을 잡으면(역습이 아닐 때) 짧은 패스로 몇 번 돌리며 전진한 뒤 공격 방식을 고름
  if (!force && hx < 52 && H.pos !== "GK" && !(won && hx > 22 && (st.counter || rand() < 0.35)) && rand() < (st.keep ? 0.9 : st.long ? 0.35 : 0.7)) {
    S.plan = { team, recycle: true, build: true, need: int(2, 5) + (st.keep ? 2 : 0), done: 0, until: S.t + range(5, 8) };
    emit(S, "build", { team, by: H.name, x: hx });
    return;
  }
  if (!force && H.pos === "GK" && rand() < (st.long ? 0.3 : 0.65)) {   // 골키퍼가 잡으면 대부분 짧게 수비수에게
    S.plan = { team, recycle: true, build: true, need: int(2, 4), done: 0, until: S.t + range(5, 8) };
    return;
  }
  if (rand() > pA) { S.plan = { team, recycle: true, until: S.t + range(1.8, 3.6) }; return; }
  const mates = S.P.filter(p => p.team === team);
  const hasLong = mates.some(p => p.longShot && p.ri);
  let fwPace = 1; for (const p of mates) if (p.pos === "FW" && p.pace > fwPace) fwPace = p.pace;   // 발 빠른 공격수가 있으면 뒷공간을 노리는 공격을 더 (§A)
  const pairs = [];
  for (const pl of OPEN_PLAYS) {
    let w = pl.weight;
    const first = pl.steps[0];
    if (pl.id === "keeper") { if (H.pos !== "GK") continue; w *= 3; }
    else if (H.pos === "GK") continue;
    if (pl.id === "counter") { if (!won || hx < (st.counter ? 12 : 22) || hx > 62) continue; w *= st.counter ? 3 : 1.8; }   // 역습형은 자기 박스 앞에서 뺏어도 바로 역습
    if (pl.id === "press") { if (!won || hx < 70 || H.pos !== "FW") continue; w *= 4; }
    if (pl.id === "solo" && (H.pos !== "FW" || hx < 45 || hx > 72)) continue;
    if (pl.id === "longshot" && !hasLong) continue;
    if (pl.id === "secondball") { if (!won || S.t - (S.clearT ?? -9) > 4 || (H.pos !== "MF" && H.pos !== "FW") || hx < 64 || hx > 86) continue; w *= 6; }   // 걷어 낸 공을 박스 앞에서 주웠을 때만 (§130)
    if (S.bias?.planPos && team === "us" && pl.steps.some(st => st.who === S.bias.planPos && st.at[0] >= 78)) w *= 2.5;   // 내 장면을 기다릴 때: 내가 마무리 근처에 끼는 공격
    if (S.bias?.lure && S.bias.lureTeam === team && S.bias.lure.includes(pl.id)) w *= 3;   // 기다리는 장면의 모양을 만드는 공격 (data/scenes.js lure)
    if (fwPace > 1 && (pl.id === "counter" || pl.steps.some(x => x.behind))) w *= 1 + (fwPace - 1) * 6;
    if (st.long && ["long", "keeper", "switch", "recycleSwitch"].includes(pl.id)) w *= 1.8;
    if (st.cross && ["wing", "overlap", "wingdribble", "cutin", "earlycross", "farpost"].includes(pl.id)) w *= 2.2;   // 측면형: 측면에서 안으로 접는 컷인도 어울림 (§99)
    if (st.keep && ["build", "buildup", "onetwo", "triangle", "recycleSwitch", "layoff"].includes(pl.id)) w *= 1.5;   // 점유형: 짧은 삼각 패스·템포 전환
    // 지금 공 자리보다 한참 뒤에서 시작하는 공격은 중간부터
    const lastX = pl.steps[pl.steps.length - 1].at[0];
    if (lastX < hx - 4) continue;
    if (pl.minX != null && hx < pl.minX) continue;      // 그 자리에서만 어울리는 공격 (§99: 인사이드 컷인·템포 전환…)
    if (pl.maxX != null && hx > pl.maxX) continue;
    if (pl.whole && pl.steps[0].at[0] < hx - 6) continue;   // 처음 단계부터만 하는 공격 (§130: 크로스·떨궈 주기를 말하는 단계에서 갑자기 시작하지 않게)
    if (first.at[0] > hx + 45) w *= 0.4;
    pairs.push([pl, w]);
  }
  if (!pairs.length) { S.plan = { team, recycle: true, until: S.t + range(1.5, 3) }; return; }
  let r = rand() * pairs.reduce((a, x) => a + x[1], 0), pl = pairs[0][0];
  for (const [x, w] of pairs) if ((r -= w) <= 0) { pl = x; break; }
  let side = rand() < 0.5 ? -1 : 1;
  const me = S.bias?.defSide && team === "them" ? S.P.find(p => p.me) : null;          // 내 수비 장면을 기다릴 때: 상대 공격이 내 쪽으로
  if (me) side = oy(team, me.y) < 34 ? -1 : 1;
  if (S.bias?.lureSide && team === "us" && S.bias.lure?.includes(pl.id)) { const mm = S.P.find(p => p.me); if (mm) side = oy(team, mm.y) < 34 ? -1 : 1; }   // 오버래핑 장면: 내 쪽 측면으로
  // 시작 단계: 공 자리를 이미 지난 단계는 건너뜀. 지금 공 가진 선수가 그 단계 포지션이면 그 단계를 맡음
  let i = 0;
  while (i < pl.steps.length - 1 && pl.steps[i].at[0] < hx - 6) i++;
  const cur = pl.steps[i];
  const fits = cur.who === H.pos || (cur.who === "GK" && H.pos === "GK") || pl.id === "secondball";   // 세컨드볼은 주운 선수(미드필더·공격수)가 그대로
  // 측면으로 벌림·반대편 전환을 공 가진 선수가 시작하면 그 선수 자리에 맞는 쪽으로 (전환은 반대쪽, 가운데에서 벌리면 가까운 측면)
  if (!me && fits && i === 0 && ["wing", "switch"].includes(pl.id)) {
    const hy = oy(team, H.y);
    side = cur.at[1] === "C" ? (hy < 34 ? -1 : 1) : Math.abs(zoneY(cur.at[1], -1) - hy) <= Math.abs(zoneY(cur.at[1], 1) - hy) ? -1 : 1;
  }
  S.plan = { team, id: pl.id, steps: pl.steps, finish: pl.finish, side, i: fits ? i : i - 1, actors: [], t0: S.t };
  // 자리 변주 (§99): 공격을 시작할 때 한 번만 ±2~3m 자리를 비켜 잡음. 매 프레임 흔들지 않고, 내 장면·대본·연출 중에는 넣지 않음
  if (!S.scur && !S.script.length && !S.bias) S.plan.off = [Math.sin(S.t * 1.7 + hx * 0.11) * 2.6, Math.cos(S.t * 1.3 + oy(team, H.y) * 0.09) * 2.2];
  if (fits) S.plan.actors[i] = H;
  planRun(S);
  if (fits) emit(S, "step", { play: pl.id, i, a: H.name, b: S.plan.actors[i + 1]?.name || null, team, me: H.me, first: true, x: hx });
}
// 다음 단계 선수를 고르고 그 자리로 뛰어가게 함
function planNext(S) {
  const P = S.plan; if (!P || P.recycle) return null;
  const j = P.i + 1, step = P.steps[j];
  if (!step) return null;
  if (P.actors[j]) return { j, step, r: P.actors[j] };
  const H = S.holder;
  if (step.same) return { j, step, r: H };
  const best = pickActor(S, P, step, H);
  if (!best) return null;
  P.actors[j] = best;
  return { j, step, r: best };
}
// 그 단계를 맡을 선수: 단계 자리에서 가장 가까운 그 포지션 선수 (not: 빼는 선수)
function pickActor(S, P, step, not) {
  const team = P.team;
  const zx = ox(team, step.at[0]), zy = oy(team, zoneY(step.at[1], P.side));
  let best = null, bd = 1e9;
  for (const p of S.P) {
    if (p.team !== team || p === not) continue;
    if (step.who === "GK" ? p.pos !== "GK" : p.pos !== step.who) continue;
    let d = hyp(p.x - zx, p.y - zy);
    if (p.me) d *= S.bias?.me ? 0.35 : (S.meBias ?? 1);    // 내 차례가 다가오면, 그리고 잘할수록 공이 나에게 더 자주 옴
    if (p.ace && S.style[team]?.ace) d *= 0.6;
    if (step.behind && p.pace > 1) d *= 1 - (p.pace - 1) * 4;   // 뒷공간으로 뛰는 단계는 발 빠른 선수에게 (§A)
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}
function planRun(S) {
  const P = S.plan; if (!P || P.recycle) return;
  const n = planNext(S); if (!n || n.step.same || n.r === S.holder) return;
  const [zx, zy] = planZone(P, n.step);
  const off = offLine(S, P.team) - 0.8;
  n.r.ov = OV(clamp(ox(P.team, Math.min(ox(P.team, zx), off)), 2, 103), clamp(zy, 2, 66), RUN + 0.6, "plan");
}
// 계획대로 받으면 다음 단계로
function planRecv(S, r, header = false) {
  const P = S.plan;
  if (!P || P.recycle || P.team !== r.team) return;
  if (P.expect && P.expect.r === r) {
    P.i = P.expect.i; P.expect = null;
    if (r.ov?.plan) r.ov = null;
    planRun(S);
    emit(S, "step", { play: P.id, i: P.i, a: r.name, b: P.actors[P.i + 1]?.name || null, team: r.team, me: r.me, header, prev: P.actors[P.i - 1]?.name || null, x: ox(r.team, r.x), d: S.passD ?? null, air: S.passAir ?? null, deep: ox(r.team, r.x) >= offLine(S, r.team) - 6 });   // deep: 상대 수비 라인 가까이에서 받음 ('찔러 준다'라고 말해도 되는지)
  } else if (!header) { endPlan(S); }
}
// 계획에 따른 판단. 처리했으면 true
function planDecide(S, H) {
  const P = S.plan, team = H.team, g = dirOf(team);
  const hx = ox(team, H.x), hy = oy(team, H.y);
  const dGoal = hyp(105 - hx, 34 - hy);
  let near = 99; for (const o of S.P) if (o.team !== team && o.ri) near = Math.min(near, hyp(o.x - H.x, o.y - H.y));
  // 좋은 슈팅 자리면 계획과 상관없이 때림
  if (hx >= 70 && dGoal <= 21 && xgAt(hx, hy) * (near < 1.6 ? 0.55 : 1) > 0.17) { shoot(S, H, {}); return true; }
  // 중거리 시도 (§90): 박스 앞에서 앞이 조금 열리면 가끔 때려 봄. 대부분 막히거나 빗나감 (경기 결과는 거의 그대로, 통계의 슈팅 수가 축구다워짐)
  // 중거리 시도 (§90): 박스 앞에서 앞이 조금 열리면 가끔 때려 봄. 대부분 막히거나 빗나가고, 흘러나온 공으로 공격이 이어지기도 함
  if (!P.pot && !H.me && !S.bias && !S.scur && !S.script.length && H.pos !== "DF" && hx >= 66 && dGoal > 18 && dGoal <= 30 && Math.abs(hy - 34) < 17 && near > 1.2) {
    P.pot = true;
    if (rand() < POT_P) { shoot(S, H, { kind: "long", pot: true }); return true; }
  }
  const n = planNext(S);
  if (!n) {                                            // 마지막 단계: 마무리
    if (P.finish === "long" && dGoal < 32) { shoot(S, H, { kind: dGoal > 21 ? "long" : "shot" }); return true; }   // 가까우면 중거리라고 부르지 않음
    P.fin ??= S.t;
    const open = near > 4.5;                           // 앞이 비어 있으면 조금 더 들어가서
    if (hx >= 70 && (dGoal <= (open ? 14 : 21) || (dGoal <= 23 && S.t - P.fin > 0.9))) { shoot(S, H, {}); return true; }
    if (S.t - P.fin < 1.8 && hx < 97) {                // 슈팅 자리까지 몰고 감
      const tx = ox(team, Math.min(hx + 7, 93)), ty = oy(team, hy + (34 - hy) * 0.5);
      H.ov = OV(tx, ty, DRIB + (H.st.drib - 50) / 60, "carry"); S.decideAt = S.t + 0.35; return true;
    }
    endPlan(S); return false;
  }
  const { j, step, r } = n;
  if (P.steps[j - 1]?.nod && P.i === j - 1) { endPlan(S); return false; }   // 반대편 포스트에서 머리로 떨구지 못하고 발로 받았으면 이 공격은 접음 (해설이 '머리로'라고 말하지 않게, §130)
  const [zx, zy] = planZone(P, step);
  if (step.same || r === H) {                          // 같은 선수가 몰고 감
    if (hyp(H.x - zx, H.y - zy) < 4 || (ox(team, H.x) > step.at[0] - 3)) {
      P.i = j; P.actors[j] = H;
      planRun(S);
      emit(S, "step", { play: P.id, i: j, a: H.name, b: P.actors[j + 1]?.name || null, team, me: H.me, carried: true, x: ox(team, H.x) });
      S.decideAt = S.t + 0.15; return true;
    }
    H.ov = OV(zx, zy, DRIB + (H.st.drib - 50) / 60 + (step.at[1] === "W" ? 0.6 : 0), "carry");
    S.decideAt = S.t + range(0.35, 0.6);
    return true;
  }
  // 컷백: 골라인 가까이까지 파고든 뒤, 뒤에서 들어오는 동료 앞으로 낮게 깔아 줌 (띄운 크로스가 아님)
  if (P.id === "cutback" && j === P.steps.length - 1 && P.steps[P.i]?.at?.[0] >= 97) {
    const sg = hy < 34 ? -1 : 1;
    P.cb ??= S.t;
    if (hx < 95 && S.t - P.cb < 3.2 && near > 1.3) {
      H.ov = OV(ox(team, 98.5), oy(team, 34 + sg * clamp(Math.abs(hy - 34), 9, 17)), DRIB + (H.st.drib - 50) / 60 + 0.6, "carry");
      S.decideAt = S.t + range(0.3, 0.5); return true;
    }
    if (hx < 90) { endPlan(S); return false; }             // 깊이 못 들어갔으면 컷백이 아님: 평소 판단으로
    const tpc = [ox(team, clamp(hx - range(7, 10), 85, 91)), oy(team, 34 + sg * range(0, 5))];
    passTo(S, H, r, tpc, { air: false, step: j, noOff: true, kind: "ground" });
    return true;
  }
  // 받을 선수가 아직 자리에 없으면 잠깐 기다림 (압박이 없을 때만)
  const rd = hyp(r.x - zx, r.y - zy);
  if (rd > 9 && near > 3 && !(H.waitT > 0.8) && !step.behind) {
    H.waitT = (H.waitT || 0) + 0.3; H.ov = null; S.decideAt = S.t + 0.3; return true;
  }
  H.waitT = 0;
  // 수비 뒤 공간으로 (뒷공간·스루패스): 받을 선수는 라인에 붙어 있다가 공이 떠나는 순간 뛰어듦
  if (step.behind) {
    const line = offLine(S, team), rx = ox(team, r.x), ry = oy(team, r.y);
    const px = clamp(Math.max(rx + 8, line + 5), hx + 8, 92), py = ry + (34 - ry) * 0.25;
    const tp2 = [ox(team, px), oy(team, py)], d2 = hyp(tp2[0] - H.x, tp2[1] - H.y);
    passTo(S, H, r, tp2, { air: d2 > 30 || P.id === "behind", step: j, space: true, kind: d2 > 30 || P.id === "behind" ? (d2 > 40 ? "long" : "air") : "through" });
    return true;
  }
  // 패스: 달려가는 선수면 그 공간으로, 서 있는 선수면 발밑으로
  const runner = r.ov?.plan && rd > 3;
  let tp = [clamp(r.x + g * 0.8, 2, 103), r.y];
  if (runner) {                                        // 뛰는 선수가 닿을 수 있는 만큼만 앞으로
    const d0 = hyp(r.x - H.x, r.y - H.y), T0 = 0.12 + d0 / 15.5, reach = 7.6 * T0 + 1;
    const k = Math.min(1, reach / Math.max(1, rd)) * 0.9;
    tp = [clamp(r.x + (zx - r.x) * k, 2, 103), clamp(r.y + (zy - r.y) * k, 2, 66)];
  }
  const d = hyp(tp[0] - H.x, tp[1] - H.y);
  const prevSpec = P.steps[P.i]?.at?.[1];
  const cross = (step.cross && prevSpec === "W" && hx >= 64) || ((step.at[1] === "C" || step.at[1] === "PF") && prevSpec === "W" && hx > 84);   // step.cross: 깊이 들어가지 않고 일찍 올리는 크로스 (§130)
  const air = cross || d > 32 || (["long", "switch", "keeper"].includes(P.id) && j === (P.id === "keeper" ? 1 : P.id === "switch" ? 1 : 1) && d > 22);
  if (step.cross && !cross) { endPlan(S); return false; }   // 얼리 크로스 자리가 아니면 이 공격은 접고 평소 판단으로 (해설이 '크로스'라고 말하지 않게)
  passTo(S, H, r, tp, { air, cross, step: j, kind: cross ? "cross" : undefined });
  if (step.nod && cross && S.plan === P && P.steps[j + 1] && !P.actors[j + 1]) {   // 반대편 포스트 (§130): 머리로 떨궈 줄 공을 받을 동료도 크로스와 함께 문전으로 뛰어듦
    const s2 = P.steps[j + 1], a2 = pickActor(S, P, s2, r);
    if (a2 && a2 !== H && !(a2.me && S.bias?.me)) { P.actors[j + 1] = a2; const [x2, y2] = planZone(P, s2); a2.ov = OV(x2, y2, SPRINT, "plan"); }
  }
  return true;
}

// ── 몸싸움 (태클) ──
function duels(S) {
  const H = S.holder;
  if (!H || H.pos === "GK" || S.stage || S.scur || S.phase !== "play") return;
  const fresh = S.t - (S.wonAt ?? -9);                     // 공을 막 따낸 직후에는 상대도 자리를 잡느라 바로 태클하지 못함
  for (const d of S.P) {
    if (d.team === H.team || d.pos === "GK" || d.cool > S.t || d.stun > 0) continue;
    if (fresh < (S.style[d.team]?.press ? 0.4 : 0.9)) continue;
    if (hyp(d.x - H.x, d.y - H.y) > 1.7) { d.eng = 0; continue; }
    const hx = ox(H.team, H.x), hy = oy(H.team, H.y), pen = hx > 88.5 && Math.abs(hy - 34) < 20;   // 박스 안
    if (!d.eng) { d.eng = S.t + range(0.3, 0.6); continue; }          // 붙자마자 들어가지 않고 잠깐 맞섬 (그사이 패스할 수 있음)
    if (S.t < d.eng && !(pen && rand() < boxCutOf(H.team))) continue;         // 박스 안에서는 오래 버티지 않고 발을 넣는다 (§94 페널티킥, §98 공격 팀별)
    d.cool = S.t + range(1.0, 1.6); d.eng = 0;
    const rough = S.style[d.team]?.rough ? 1.5 : 1;
    const inPlan = S.plan && !S.plan.recycle && S.plan.team === H.team;
    const building = S.plan?.build && S.plan.team === H.team;
    let p = clamp((S.tk * (ox(H.team, H.x) > 70 ? S.ft : 1) + (d.st.def - H.st.drib) / 85 + (d.bod - H.bod) / BOD_K) * (inPlan ? (S.brk?.[H.team] ?? S.brk0) : 1) * (building ? 0.75 : 1), 0.04, 0.75);
    const r = rand();
    if (r < p) {
      const keep = rand() < 0.75;                            // 뺏어서 가짐 / 발로 쳐 내 흘러감 (해설이 '빼앗았다'라고 말해도 되는지, §90)
      const toTouch = Math.abs(H.y - 34) > 23 && rand() < OUT_K.touchTackle;   // 터치라인 가까이에서는 발을 뻗어 밖으로 걷어 냄: 상대 스로인 (§90)
      emit(S, "tackle", { by: d.name, team: d.team, victim: H.name, me: d.me, victimMe: H.me, x: ox(d.team, H.x), loose: !keep || toTouch, out: toTouch });
      H.stun = 0.5; H.ov = null;
      if (toTouch) { S.last = d; S.lastTeam = d.team; S.holder = null; launch(S, clamp(H.x + range(-3, 3), 2, 103), H.y < 34 ? -1.5 : 69.5, { h: 0.6, kind: "deflect", then: S2 => landLoose(S2) }); }
      else if (keep) give(S, d);
      else { S.last = d; S.lastTeam = d.team; loose(S, dirOf(d.team) * range(2, 6), range(-4, 4)); }
      return;
    }
    if (r < p + 0.05 * rough * (pen ? PEN_FOUL[H.team] : 1) && !(S.noFoulUntil > S.t)) {   // 반칙 (내 수비 장면 직후 몇 초는 없음). 박스 안은 더 자주
      const card = rand() < (pen ? 0.35 : 0.14 * rough);
      emit(S, "foul", { by: d.name, team: d.team, victim: H.name, me: d.me, victimMe: H.me, card, pen, x: hx, y: hy });
      d.stun = 0.4;
      if (pen && !S.noPen?.[H.team]) return setRestart(S, "pk", H.team);
      return setRestart(S, "fk", H.team, H.x, H.y);
    }
    // 제쳤다
    d.stun = 0.7;
    emit(S, "beat", { by: H.name, team: H.team, victim: d.name, me: H.me, victimMe: d.me, x: ox(H.team, H.x) });
    S.decideAt = Math.min(S.decideAt, S.t + 0.2);
    return;
  }
}
// 흘러 있는 공 줍기
function pickup(S) {
  if (S.holder || S.ball.fl || S.phase !== "play") return;
  const b = S.ball;
  let best = null, bd = 1.5;
  for (const p of S.P) { if (S.pickOnly && p !== S.pickOnly) continue; const d = hyp(p.x - b.x, p.y - b.y) - (p.pos === "GK" && ox(p.team, b.x) < 16 ? 0.8 : 0); if (d < bd) { bd = d; best = p; } }
  if (best) {
    const prev = S.poss;
    give(S, best);
    if (prev !== best.team) emit(S, "win", { by: best.name, team: best.team, me: best.me, x: ox(best.team, b.x) });
  }
}

// ── 경기 재개 ──
export function setRestart(S, kind, team, x, y) {
  S.phase = "dead"; S.holder = null; S.ball.roll = null; endPlan(S);
  S.shot = null;
  for (const p of S.P) if (p.ov?.recv || p.ov?.carry) p.ov = null;
  const delay = { throw: 0.8, goalkick: 1.1, corner: 1.5, fk: 1.3, pk: 2.4, kickoff: 2.4 }[kind] || 1.0;
  S.restart = { kind, team, x, y, at: S.t + delay };
  S.poss = team; S.chain = [];
}
function prepRestart(S) {
  const R = S.restart, team = R.team, g = dirOf(team);
  if (R.ready) return;
  if (R.kind === "kickoff") return;
  let spot;
  if (R.kind === "goalkick") spot = [team === "us" ? 5.5 : 99.5, 34 + range(-8, 8)];
  else if (R.kind === "pk") spot = [team === "us" ? 94 : 11, 34];
  else spot = [clamp(R.x, 0.5, 104.5), clamp(R.y, 0.3, 67.7)];
  R.spot = spot;
  let taker = R.taker;
  if (!taker && S.pickTaker) taker = S.pickTaker(R.kind, team, spot) || null;   // 세트피스 전담 키커 (설정한 팀·선수만)
  if (!taker) {
    if (R.kind === "goalkick") taker = gkOf(S, team);
    else if (R.kind === "pk") taker = S.pkTaker?.(team) || S.P.filter(p => p.team === team && p.pos !== "GK").sort((a, b) => b.st.shoot - a.st.shoot)[0];
    else if (R.kind === "corner") taker = S.P.filter(p => p.team === team && p.pos === "MF").sort((a, b) => hyp(a.x - spot[0], a.y - spot[1]) - hyp(b.x - spot[0], b.y - spot[1]))[0];
    else taker = S.P.filter(p => p.team === team && p.pos !== "GK").sort((a, b) => hyp(a.x - spot[0], a.y - spot[1]) - hyp(b.x - spot[0], b.y - spot[1]))[0];
  }
  R.taker = taker;
  // 공은 그 자리로 굴러가거나 날아감 (순간이동 없음)
  const d = hyp(spot[0] - S.ball.x, spot[1] - S.ball.y);
  if (d > 0.5) launch(S, spot[0], spot[1], { air: d > 8, T: 0.35 + d / 24, h: Math.min(5, 0.8 + d * 0.12), kind: "reset" });   // 공이 그 자리로 날아감 (그동안 기다림)
  taker.ov = OV(spot[0] - g * 1.0, spot[1] + (R.kind === "throw" ? (spot[1] < 34 ? -0.6 : 0.6) : 0), 11, "keep");
  if (R.kind === "corner") { packBox(S, team, taker); if (S.spVar && !R.script) cornerPlan(S, R, taker, spot); }   // 내 장면(대본) 코너킥은 갈래를 정하지 않음
  if (R.kind === "pk") { const gk = S.P.find(p => p.team !== team && p.pos === "GK"); if (gk) gk.ov = OV(team === "us" ? 104.4 : 0.6, 34, 9, "keep"); }   // 나머지는 zoneFix가 박스·아크 밖으로
  if (R.kind === "throw") {                       // 스로인: 가까운 동료 둘이 받으러 다가옴 (짧게 앞으로 / 안쪽으로)
    const inF = a => clamp(spot[1] < 34 ? spot[1] + a : spot[1] - a, 3, 65);
    const sup = [[clamp(spot[0] + g * 9, 3, 102), inF(6)], [clamp(spot[0] - g * 4, 3, 102), inF(13)]];
    const mates = S.P.filter(p => p.team === team && p !== taker && p.pos !== "GK" && !p.ov).sort((a, b) => hyp(a.x - spot[0], a.y - spot[1]) - hyp(b.x - spot[0], b.y - spot[1]));
    const used = new Set();
    for (const pt of sup) { const c = mates.filter(p => !used.has(p)).sort((a, b) => hyp(a.x - pt[0], a.y - pt[1]) - hyp(b.x - pt[0], b.y - pt[1]))[0]; if (!c) break; used.add(c); if (hyp(c.x - spot[0], c.y - spot[1]) > 12) c.ov = OV(pt[0] + range(-1.5, 1.5), pt[1] + range(-1.5, 1.5), RUN, "keep"); }
  }
  if (R.kind === "fk" && ox(team, spot[0]) > 70) {        // 프리킥 벽
    const goalX = team === "us" ? 105 : 0, dd = hyp(goalX - spot[0], 34 - spot[1]), ux = (goalX - spot[0]) / dd, uy = (34 - spot[1]) / dd;
    const wide = Math.abs(spot[1] - 34) > 18, nW = Math.min(wide ? 2 : 5, dd < 20 ? 5 : dd < 25 ? 4 : dd < 31 ? 3 : 2);   // 벽 인원: 가까울수록 많이, 측면이면 둘
    const wall = S.P.filter(p => p.team !== team && p.pos !== "GK").sort((a, b) => hyp(a.x - spot[0], a.y - spot[1]) - hyp(b.x - spot[0], b.y - spot[1])).slice(0, nW);
    R.wall = wall;
    wall.forEach((p, i) => { const o = i - (nW - 1) / 2; p.ov = OV(spot[0] + ux * 9.4 - uy * o * 1.1, spot[1] + uy * 9.4 + ux * o * 1.1, 10, "keep"); });   // 벽: 프리킥을 차면 풀림 (예전엔 안 풀려서 벽 선 선수들이 그 자리에 묶여 있었음)
    if (ox(team, spot[0]) > 75) packBox(S, team, taker, true);
    if (S.spVar && !S.bias && !R.script && dd < 28 && Math.abs(spot[1] - 34) < 16 && rand() < 0.25) {   // 슈팅 거리 프리킥: 가끔 옆 동료에게 밀어 줌 (벽 옆으로 각을 바꿈)
      const sd = spot[1] < 34 ? 1 : -1, pt = [spot[0] + ux * 0.8 - uy * sd * 4.5, spot[1] + uy * 0.8 + ux * sd * 4.5];   // 가운데 쪽으로 4.5m
      const who = S.P.filter(p => p.team === team && p !== taker && p.pos !== "GK" && p.pos !== "DF" && !p.me && !p.ov).sort((a, b) => hyp(a.x - pt[0], a.y - pt[1]) - hyp(b.x - pt[0], b.y - pt[1]))[0];
      if (who && hyp(who.x - pt[0], who.y - pt[1]) < 30) { who.ov = OV(pt[0], pt[1], RUN, "keep"); R.v = "layoff"; R.to = who; R.pt = pt; }
    }
  }
  else if (R.kind === "fk" && R.pack) packBox(S, team, taker, true);
  R.ready = true;
  R.setupAt = { team, taker, spot };                      // "공을 내려놓는다" 같은 문장은 차는 선수가 그 자리에 왔을 때
}
// 코너킥 갈래 (S.spVar): 먼 쪽으로 높이 50%, 니어포스트로 끊어 들어가 머리 18%, 짧게 17%, 박스 바깥으로 빼 줌 15%
// 받을 선수는 미리 그 자리로 (keep: 차면 풀림). 내가 받을 선수가 되지는 않음 (내 장면은 따로)
function cornerPlan(S, R, taker, spot) {
  const team = R.team, g = dirOf(team), goalX = team === "us" ? 105 : 0, sd = spot[1] < 34 ? -1 : 1;   // sd: 코너가 있는 쪽 (y 34 기준)
  const r = rand(); R.v = r < 0.5 ? "far" : r < 0.68 ? "near" : r < 0.85 ? "short" : "edge";
  const mine = S.P.filter(p => p.team === team && p !== taker && p.pos !== "GK" && !p.me);
  const near = (pt, list) => list.sort((a, b) => hyp(a.x - pt[0], a.y - pt[1]) - hyp(b.x - pt[0], b.y - pt[1]))[0];
  let pt, who = null;
  if (R.v === "near") { pt = [goalX - g * 5.2, 34 + sd * 3.4]; who = mine.filter(p => p.ov && ox(team, p.ov.x) > 85).sort((a, b) => b.st.jump - a.st.jump)[0]; }
  else if (R.v === "short") { pt = [spot[0] - g * 4, clamp(spot[1] - sd * 7, 3, 65)]; who = near(pt, mine.filter(p => p.pos !== "DF")); }
  else { pt = [goalX - g * (R.v === "edge" ? 24.5 : 20), 34 - sd * (R.v === "edge" ? 2.5 : 4)]; who = near(pt, mine.filter(p => !p.ov && p.pos === "MF")); }   // edge: 골문 24.5m (각이 서는 자리) — 20m에서 때리면 거의 다 들어갔다 (§93)
  if (!who || hyp((who.ov?.x ?? who.x) - pt[0], (who.ov?.y ?? who.y) - pt[1]) > 30) { R.v = "far"; return; }   // 받을 선수가 너무 멀면 예전 방식 (박스에 자리 잡으러 가는 선수는 그 자리에서 잼)
  who.ov = OV(pt[0], pt[1], RUN, "keep"); R.to = who; R.pt = pt;
  if (R.v !== "near") {                                   // 짧게·박스 바깥: 수비 하나가 따라 나와 골문 쪽 2.5m에 붙음
    const gx = goalX - pt[0], gy = 34 - pt[1], gd = hyp(gx, gy) || 1;
    const pool = S.P.filter(p => p.team !== team && p.pos !== "GK" && !p.ov);
    const mk = near(pt, pool);
    if (mk) mk.ov = OV(pt[0] + gx / gd * (R.v === "edge" ? 1.6 : 2.5), pt[1] + gy / gd * (R.v === "edge" ? 1.6 : 2.5), RUN, "keep");
    if (R.v === "edge") {                                 // 박스 바깥 코너: 두 번째 수비가 옆에서 함께 막아 섬 (슈팅 각을 좀힘, §93)
      const mk2 = near(pt, pool.filter(p => p !== mk));
      if (mk2) mk2.ov = OV(pt[0] + gx / gd * 1.6, clamp(pt[1] + (sd > 0 ? 3.0 : -3.0), 4, 64), RUN, "keep");
    }
  }
}
// 재시작 때 상대가 들어가면 안 되는 곳 (프리킥·코너 9.15m, 스로인 2m, 골킥 상대는 박스 밖, 페널티킥은 키커·골키퍼 말고 모두 박스·아크 밖)
// 들어가 있으면 그 밖으로 보내고, 모두 나가 있으면 true
function zoneFix(S) {
  const R = S.restart, team = R.team, sp = R.spot; if (!sp) return true;
  const g = dirOf(team);
  const push = (p, x, y) => {                               // (x, y)가 금지 구역이면 밀어낼 자리, 아니면 null
    if (R.kind === "pk") {
      if (p.pos === "GK" && p.team !== team) return null;
      const inBox = ox(team, x) > 87.8 && Math.abs(y - 34) < 20.6, near = hyp(x - sp[0], y - sp[1]) < 9.4;
      return inBox || near ? [ox(team, 84), clamp(y, 14, 54)] : null;
    }
    if (p.team === team || p.pos === "GK" && R.kind !== "goalkick") return null;
    if (R.kind === "goalkick") { if (p.pos === "GK") return null; return ox(team, x) < 17 && Math.abs(y - 34) < 20.6 ? [ox(team, 18.5), y] : null; }
    const r = R.kind === "throw" ? 2.2 : 9.15, d = hyp(x - sp[0], y - sp[1]);
    if (d >= r) return null;
    if (R.wall?.includes(p) && d > 8.8) return null;
    const ux = d > 0.3 ? (x - sp[0]) / d : -g, uy = d > 0.3 ? (y - sp[1]) / d : 0;
    const q = [clamp(sp[0] + ux * (r + 0.6), 0.5, 104.5), clamp(sp[1] + uy * (r + 0.6), 0.5, 67.5)];
    return hyp(q[0] - sp[0], q[1] - sp[1]) < r ? null : q;    // 터치라인에 막혀 못 나가면 그냥 둠
  };
  let ok = true;
  for (const p of S.P) {
    if (p === R.taker) continue;
    if (push(p, p.x, p.y)) ok = false;
    const tgt = p.ov?.keep ? [p.ov.x, p.ov.y] : [p.tx ?? p.x, p.ty ?? p.y];
    const q = push(p, tgt[0], tgt[1]);
    if (q) p.ov = OV(q[0], q[1], p.ov?.keep ? Math.max(p.ov.v, RUN) : RUN, "keep");
  }
  return ok;
}
function announceSetup(S) {
  const R = S.restart, a = R.setupAt; if (!a) return;
  const { team, taker, spot } = a;
  if (taker && hyp(taker.x - spot[0], taker.y - spot[1]) > 4 && S.t < R.at + 3) return;
  R.setupAt = null;
  emit(S, "setup", { kind: R.kind, team, taker: taker?.name, me: !!taker?.me, x: ox(team, spot[0]), y: oy(team, spot[1]) });
}
function packBox(S, team, except, soft) {
  const gx = dirOf(team), goalX = team === "us" ? 105 : 0;
  const A = [[-7, -5], [-9, 3], [-12, -1], [-5, 6], [-14, 7]], D = [[-5, -3], [-6, 2], [-8, 6], [-10, -6], [-4, 0], [-11, 2]];
  const key = ["LCB", "RCB", "ST1", "ST2", "RCM"];
  const atk = S.P.filter(p => p.team === team && p !== except && p.pos !== "GK" && !p.ov).sort((a, b) => (key.includes(b.role) ? 1 : 0) - (key.includes(a.role) ? 1 : 0));
  const dfn = S.P.filter(p => p.team !== team && p.pos !== "GK" && !p.ov).sort((a, b) => Math.abs(a.x - goalX) - Math.abs(b.x - goalX));
  atk.slice(0, soft ? 3 : 5).forEach((p, i) => { p.ov = OV(goalX + gx * A[i][0], 34 + A[i][1] + range(-1, 1), 10, "keep"); });
  dfn.slice(0, soft ? 3 : 6).forEach((p, i) => { p.ov = OV(goalX + gx * D[i][0], 34 + D[i][1] + range(-1, 1), 10, "keep"); });
}
function takeRestart(S) {
  const R = S.restart; S.restart = null; S.phase = "play";
  for (const p of S.P) if (p.ov?.keep) p.ov = null;
  const team = R.team, g = dirOf(team);
  if (R.kind === "kickoff") { const k = S.P.find(p => p.team === team && p.role === "ST1"); give(S, k); const r = S.P.find(p => p.team === team && p.role === "LCM"); emit(S, "kickoff", { team }); passTo(S, k, r, [r.x, r.y], { force: true, kind: "ground" }); return; }
  const T = R.taker; if (!T) return;
  if (hyp(T.x - S.ball.x, T.y - S.ball.y) > 3) { S.ball.fl = null; S.ball.x = clamp(T.x + g * 0.8, 0.3, 104.7); S.ball.y = T.y; }
  give(S, T);
  S.lastRestart = R.kind;
  emit(S, "restart", { kind: R.kind, team, taker: T.name, me: T.me, x: ox(team, R.spot[0]) });
  if (R.script) return;                                  // 내 장면이 이어서 정함
  if (R.giveBack) {                                      // 페어플레이: 상대가 스로인을 우리 선수에게 돌려줌 (가로채기·경합 없이 그대로 받음)
    const r = R.giveBack; emit(S, "giveBack", { team, a: T.name, b: r.name });
    S.last = T; S.lastTeam = team; T.ov = null;
    launch(S, r.x, r.y, { air: true, kind: "pass", then: S2 => { give(S2, r); emit(S2, "recv", { p: r.name, team: r.team, from: T.name, fx: T.x, fy: T.y, kind: "throw", me: r.me, x: S2.ball.x, y: S2.ball.y, air: true }); } });
    r.ov = OV(r.x, r.y, RUN, "recv");
    return;
  }
  const mates = S.P.filter(p => p.team === team && p !== T && p.pos !== "GK");
  if (R.kind === "pk") return shoot(S, T, { kind: "pk" });
  if (R.kind === "corner" && R.v && R.v !== "far" && R.to && R.to.team === team && !R.to.me) {   // 코너킥 갈래: 니어포스트·짧게·박스 바깥 (먼 쪽으로 띄우는 예전 방식은 아래)
    emit(S, "spKind", { team, k: R.v, a: T.name, me: T.me });
    const r = R.to;
    if (R.v === "near") return passTo(S, T, r, R.pt, { air: true, cross: true, noOff: true, kind: "cross" });
    if (R.v === "edge") S.fShot = { p: r, until: S.t + 3.5, qm: 0.55, kind: "long" };   // 박스 바깥으로 빼 준 공: 받는 선수가 바로 때림 (등지고 받은 자리라 힘이 덜 실림, §93)
    return passTo(S, T, r, R.pt, { force: true, kind: "ground" });            // 받을 자리로 (아직 뛰어오는 중이어도 그 자리에서 만남)
  }
  if (R.kind === "fk" && R.v === "layoff" && R.to && !R.to.me && !T.me) {   // 프리킥 갈래: 옆으로 살짝 밀어 주고 그 선수가 바로 슈팅
    emit(S, "spKind", { team, k: "layoff", a: T.name, me: T.me });
    S.fShot = { p: R.to, until: S.t + 2 };
    return passTo(S, T, R.to, R.pt, { force: true, kind: "ground" });
  }
  if (R.kind === "corner") {
    const box = mates.filter(p => ox(team, p.x) > 88).sort((a, b) => b.st.jump - a.st.jump);
    const r = box[Math.floor(rand() * Math.min(3, box.length))] || mates[0];
    return passTo(S, T, r, [r.x + range(-1, 1), r.y + range(-1, 1)], { air: true, cross: true, noOff: true, kind: "cross" });
  }
  if (R.kind === "fk") {
    const fx = ox(team, R.spot[0]), fy = oy(team, R.spot[1]), dg = hyp(105 - fx, 34 - fy);
    if (dg < 28 && Math.abs(fy - 34) < 16 && rand() < 0.55) return shoot(S, T, { kind: "fk" });
    if (fx > 75) { const box = mates.filter(p => ox(team, p.x) > 86); const r = box[Math.floor(rand() * box.length)]; if (r) return passTo(S, T, r, [r.x, r.y], { air: true, cross: true, kind: "cross" }); }
  }
  if (R.kind === "goalkick" && rand() < (S.style[team]?.long ? 0.8 : 0.5)) {
    const fws = mates.filter(p => p.pos === "FW" || p.pos === "MF");
    const r = fws[Math.floor(rand() * fws.length)];
    return passTo(S, T, r, [clamp(r.x + g * 3, 2, 103), r.y], { air: true, kind: "long" });
  }
  // 짧게 가까운 동료에게
  const r = mates.sort((a, b) => hyp(a.x - T.x, a.y - T.y) - hyp(b.x - T.x, b.y - T.y))[0];
  passTo(S, T, r, [r.x, r.y], { air: R.kind === "throw", force: true, kind: R.kind === "throw" ? "throw" : "ground" });
}
// 골 세리머니: 득점자는 가까운 터치라인 쪽으로 달려가고, 가까이 있던 동료들이 몰려가 감쌈.
// 실점 팀은 고개 숙이고 천천히 제자리로 걸어감. 득점 팀 뒷선은 그 자리에서 천천히 돌아섬
const CELEBRATE = 1.6;                       // 세리머니 시간 (시뮬레이션 초)
function celebrate(S, team, by) {
  const g = dirOf(team);
  const cx = clamp(by.x - g * 1, 8, 97), cy = by.y < 34 ? 12 : 56;        // 득점자가 달려갈 곳: 박스 모서리 바깥, 관중석 쪽
  by.ov = OV(cx, cy, RUN, "keep");
  const near = S.P.filter(p => p.team === team && p !== by && p.pos !== "GK" && hyp(p.x - by.x, p.y - by.y) < 38)
    .sort((a, b) => hyp(a.x - by.x, a.y - by.y) - hyp(b.x - by.x, b.y - by.y)).slice(0, 5);
  near.forEach((p, i) => { const a = (i / 5) * Math.PI * 2; p.ov = OV(cx + Math.cos(a) * 1.6 - g * 1.2, cy + Math.sin(a) * 1.6 * (cy < 34 ? 1 : -1) * 0.6 + (cy < 34 ? 1.2 : -1.2), RUN, "keep"); });
  for (const p of S.P) {
    if (p === by || near.includes(p)) continue;
    const pt = kickoffPoint(S, p, other(team));
    if (p.team !== team) p.ov = OV(pt[0], pt[1], p.pos === "GK" ? 2 : 3.2, "keep");        // 실점 팀: 천천히 걸어서
    else p.ov = OV(p.x + (pt[0] - p.x) * 0.3, p.y + (pt[1] - p.y) * 0.3, 2.6, "keep");     // 득점 팀 나머지: 박수 치며 조금씩
  }
}
// 킥오프 자리 (공을 차는 팀 kickTeam 기준). 받는 팀은 센터서클(9.15m) 밖
function kickoffPoint(S, p, kickTeam) {
  const f = formOf(S, p.team).t[p.role];
  let pt = p.pos === "GK" ? [4, 34] : [KICKOFF_X[p.pos], 34 + (f ? f.d[1] : 0) * 21];
  if (p.team === kickTeam && p.role === "ST1") pt = [51.6, 34];
  else if (p.team === kickTeam && p.role === "ST2") pt = [49.5, 27.5];
  else if (p.team !== kickTeam) { const dx = 52.5 - pt[0], dy = pt[1] - 34; if (hyp(dx, dy) < 10) pt = [pt[0], 34 + (dy < 0 ? -1 : 1) * Math.sqrt(100 - dx * dx)]; }   // 받는 팀 공격수는 서클 가장자리 양옆에
  return [ox(p.team, pt[0]), oy(p.team, pt[1])];
}
export function kickoffSetup(S, team, instant, script = false, goalAt = null) {
  S.phase = "dead"; S.holder = null; S.ball.roll = null; S.shot = null; S.chain = []; S.poss = team; endPlan(S);
  for (const p of S.P) {
    const [x, y] = kickoffPoint(S, p, team);
    if (instant) { p.x = x; p.y = y; p.tx = x; p.ty = y; p.vx = 0; p.vy = 0; p.ov = null; }
    else p.ov = OV(x, y, p.team === team ? JOG : SPRINT, "keep");       // 득점 팀은 서둘러 돌아오고, 실점 팀은 이미 걸어오던 중
  }
  if (instant) { S.ball.fl = null; S.ball.x = 52.5; S.ball.y = 34; S.ball.z = 0; }
  else { const d = hyp(52.5 - S.ball.x, 34 - S.ball.y); if (d > 0.5) launch(S, 52.5, 34, { air: true, T: 0.6 + d / 20, h: 2.5, kind: "reset" }); }   // 실점 팀이 공을 꺼내 낮게 차서 가운데로
  S.restart = { kind: "kickoff", team, at: S.t + (instant ? 0.6 : 1.4), ready: true, script, settle: instant ? null : S.t + 7.5, goalAt };
}
// ── 승부차기 (오른쪽 골문 하나에서 번갈아 참) ──
// 양 팀은 센터서클 안에 한 줄로, 차는 팀의 상대 골키퍼가 골라인에, 다른 골키퍼는 박스 선과 골라인이 만나는 곳에서 기다림
// 엔진(match.js)이 soKick으로 한 번씩 넣어 줌 { kicker, keeper, result: "goal"|"save"|"miss"|null(내 선택을 기다림), dir: -1|0|1, high }
const SO_SPOT = [94, 34], SO_LINE = 104.3, SO_WAIT = [SO_LINE, 12.6], SO_DECK = [84.5, 37.5];
const soHome = (S, p) => {                                  // 센터서클 안: 팀마다 두 줄 (점이 겹치지 않게)
  const L = S.P.filter(q => q.team === p.team && q.pos !== "GK"), i = Math.max(0, L.indexOf(p));
  return [(p.team === "us" ? 45.6 : 55.6) + (i % 2) * 3.6, 25.4 + Math.floor(i / 2) * 4.3];
};
export function soSetup(S) {
  S.phase = "dead"; S.restart = null; S.holder = null; S.shot = null; S.ball.roll = null; endPlan(S); setScript(S, []);
  S.so = { cur: null, nxt: null };
  for (const p of S.P) {                                   // 종료 뒤 쉬는 동안 모두 자리를 잡음 (화면은 하프타임처럼 넘어감)
    const h = p.pos === "GK" ? SO_WAIT : soHome(S, p);
    p.x = h[0]; p.y = h[1] + (p.pos === "GK" && p.team === "them" ? -1.5 : 0); p.tx = p.x; p.ty = p.y; p.vx = 0; p.vy = 0; p.stun = 0;
    p.ov = OV(p.x, p.y, 5.5, "keep");
  }
  S.ball.fl = null; S.ball.x = SO_SPOT[0]; S.ball.y = SO_SPOT[1]; S.ball.z = 0;
}
export function soKick(S, k) {                              // 다음 키커 (앞 키커가 차고 나면 걸어 나옴)
  const c = { ...k, phase: "walk", t0: S.t };
  if (!S.so.cur) S.so.cur = c; else S.so.nxt = c;
}
export const soReady = S => S.so?.cur?.phase === "ready" && S.so.cur.result == null;   // 내 차례: 공 앞에 서서 선택을 기다림
export function soCancelNext(S) { const n = S.so?.nxt; if (n) { const h = soHome(S, n.kicker); n.kicker.ov = OV(h[0], h[1], 6, "keep"); S.so.nxt = null; } }   // 승부가 났으면 나오던 키커는 돌아감
export function soSetResult(S, result, dir, high) { const c = S.so.cur; c.result = result; c.dir = dir; c.high = !!high; c.tR = S.t; }
function soTick(S) {
  const so = S.so, c = so.cur; if (!c) return;
  const K = c.kicker, G = c.keeper, b = S.ball;
  const other = S.P.find(p => p.pos === "GK" && p !== G);
  if (so.nxt) so.nxt.kicker.ov = OV(SO_DECK[0], SO_DECK[1], 6.5, "keep");   // 다음 키커는 앞 키커가 차는 동안 아크 근처까지 걸어 나와 기다림
  if (c.phase === "walk") {
    K.ov = OV(SO_SPOT[0] - 1.8, SO_SPOT[1] + 0.7, 6.5, "keep");
    G.ov = OV(SO_LINE, 34, 8.5, "keep");
    if (other && other.ov?.x !== SO_WAIT[0]) other.ov = OV(SO_WAIT[0], SO_WAIT[1] + (other.team === "them" ? -1.5 : 0), 6, "keep");
    if (!b.fl && hyp(b.x - SO_SPOT[0], b.y - SO_SPOT[1]) > 0.6) launch(S, SO_SPOT[0], SO_SPOT[1], { T: 0.5, kind: "reset" });
    const there = hyp(K.x - K.ov.x, K.y - K.ov.y) < 0.5 && hyp(G.x - SO_LINE, G.y - 34) < 0.8 && !b.fl;
    if (there || S.t > c.t0 + 10) { c.phase = "ready"; c.tR = c.result != null ? S.t : null; emit(S, "soSet", { team: K.team, by: K.name, me: K.me }); }
    return;
  }
  if (c.phase === "ready") { if (c.result != null && S.t >= (c.tR ?? S.t) + 0.6) { c.phase = "run"; c.tRun = S.t; K.ov = OV(SO_SPOT[0] - 0.6, SO_SPOT[1] + 0.2, 4.5, "keep"); } return; }
  if (c.phase === "run" && S.t >= c.tRun + 0.45) {
    c.phase = "shot"; c.tShot = S.t;
    const side = c.dir || 0, ty = 34 + side * 2.7 + range(-0.4, 0.4);
    const rs = () => (rand() < 0.5 ? -1 : 1);
    const gs = c.result === "save" ? side : c.result === "goal" ? (side === 0 ? rs() : rand() < 0.7 ? -side : side) : rs();   // 막을 땐 같은 쪽(가운데면 버팀), 들어갈 땐 대개 반대쪽
    G.ov = OV(SO_LINE + 0.2, 34 + gs * 2.5, 11.5, "keep");
    if (c.result === "goal") launch(S, 105.6, ty, { air: true, T: 0.42, h: c.high ? 2.2 : 0.7, kind: "reset", then: S2 => soShot(S2, c) });
    else if (c.result === "save") launch(S, SO_LINE - 0.3, 34 + side * 2.2, { air: true, T: 0.4, h: c.high ? 1.8 : 0.8, kind: "reset", then: S2 => { soShot(S2, c); launch(S2, 99.5, clamp(34 + side * 7 + range(-2, 2), 20, 48), { air: true, T: 0.6, h: 1.4, kind: "reset" }); } });
    else { const wy = c.high ? ty : 34 + (side || (rand() < 0.5 ? -1 : 1)) * range(4.2, 5.4); launch(S, 106.5, wy, { air: true, T: 0.5, h: c.high ? 4.6 : 1.2, kind: "reset", then: S2 => soShot(S2, c) }); }
    return;
  }
  if (c.phase === "done" && so.nxt && S.t >= c.tEnd + 0.15) {     // 공이 끝나면 골키퍼가 바로 바뀌기 시작
    const nk = so.nxt.keeper; if (nk !== G) { nk.ov = OV(SO_LINE, 34, 8.5, "keep"); G.ov = OV(SO_WAIT[0], SO_WAIT[1] + (G.team === "them" ? -1.5 : 0), 7, "keep"); }
  }
  if (c.phase === "done" && S.t >= c.tEnd + 1.0) {          // 키커는 동료들에게 돌아가고, 다음 키커가 나옴
    const h = soHome(S, K); K.ov = OV(h[0], h[1], 6, "keep");
    so.cur = so.nxt; so.nxt = null; if (so.cur) so.cur.t0 = S.t;
    emit(S, "soDone", { team: K.team });
  }
}
function soShot(S, c) {
  c.phase = "done"; c.tEnd = S.t;
  emit(S, "soShot", { team: c.kicker.team, by: c.kicker.name, me: c.kicker.me, keeper: c.keeper.name, result: c.result, dir: c.dir, high: c.high });
}
// 킥오프 규칙대로 섰나: 모두 자기 진영 안, 받는 팀은 센터서클(9.15m) 밖
// + 거의 다 멈춰 섬 (자리로 뛰어가는 선수가 둘 이하): 아직 달리는 중에 킥오프하지 않게
const settled = S => { const k = S.restart.team; return S.P.every(p => ox(p.team, p.x) <= 52.8 && (p.team === k || hyp(p.x - 52.5, p.y - 34) >= 9.15)) && S.P.filter(p => hyp(p.vx, p.vy) > 3).length <= 2; };

// ── 한 틱 ──
export function step(S) {
  S.t += DT;
  if (S.poss) S.possT[S.poss] += DT;
  // 대본(내 장면 결과)이 있으면 먼저
  if (S.script.length || S.scur) runScript(S);
  if (S.phase === "dead" && S.restart) {
    const R = S.restart;
    if (R.kind === "kickoff" && R.celebrate != null && S.t >= R.celebrate) kickoffSetup(S, R.team, false, R.script, R.goalAt);
    else if (R.kind !== "kickoff") { prepRestart(S); announceSetup(S); }
    // 차는 선수가 공 자리에 올 때까지 기다림 (멀리 있던 선수에게 공이 순간이동하지 않게). 너무 오래 걸리면 그냥 진행
    const T = S.restart.taker, sp = S.restart.spot, far = T && sp && R.kind !== "kickoff" && hyp(T.x - sp[0], T.y - sp[1]) > 2.5 && S.t < S.restart.at + 4;
    const wait = S.restart.settle && S.t < S.restart.settle && !settled(S);   // 킥오프: 규칙대로 설 때까지 (최대 7.5초)
    let rule = false;                                     // 다른 재시작: 상대가 거리를 지키고, 스로인은 받을 동료가 올 때까지 (최대 2.5초, 기다린 만큼 추가시간)
    if (R.kind !== "kickoff" && S.restart.ready) {
      const zOk = zoneFix(S), sp2 = S.restart.spot;
      const sup = (R.kind !== "throw" || !sp2 || R.v === "long" || S.P.filter(p => p.team === R.team && p !== T && p.pos !== "GK" && hyp(p.x - sp2[0], p.y - sp2[1]) < 20).length >= 2)
        && (!R.pt || !R.to || hyp(R.to.x - R.pt[0], R.to.y - R.pt[1]) < 2.5);   // 세트피스 갈래: 받을 선수가 그 자리에 올 때까지
      rule = !(zOk && sup) && S.t < S.restart.at + 2.5;
    }
    if (S.t >= S.restart.at && !S.ball.fl && !S.restart.hold && !far && !S.restart.setupAt && !wait && rule) S.clockOff += DT;
    if (S.t >= S.restart.at && !S.ball.fl && !S.restart.hold && !far && !S.restart.setupAt && !wait && !rule) {
      if (S.restart.goalAt != null) S.clockOff += Math.max(0, S.t - S.restart.goalAt - 4);   // 예전(4초)보다 길어진 만큼은 추가시간: 경기 시간·밸런스 그대로
      takeRestart(S);
    }
  } else if (S.phase === "play" && !S.stage) {
    if (S.holder && S.t >= S.decideAt && !S.scur) {
      decide(S);
    }
    // 드리블 도착하면 다시 판단
    const H = S.holder;
    if (H?.ov?.carry && hyp(H.x - H.ov.x, H.y - H.ov.y) < 0.6) { H.ov = null; S.decideAt = Math.min(S.decideAt, S.t + 0.1); }
    // 수비가 막 붙으면 바로 다시 판단 (반응 시간 0.2초)
    if (H && H.ri && !H.pressedAt) { for (const o of S.P) if (o.team !== H.team && o.ri && hyp(o.x - H.x, o.y - H.y) < 2.6) { H.pressedAt = S.t; S.decideAt = Math.min(S.decideAt, S.t + 0.2); break; } }
    duels(S);
    pickup(S);
  }
  if (S.stage) stageTick(S);
  if (S.so) soTick(S);                                     // 승부차기
  if (S.phase === "play" && !S.stage && Math.round(S.t * 10) % 10 === 0) styleWatch(S);
  targets(S);
  movePlayers(S);
  moveBall(S);
  if (!S.ball.fl && !S.holder && S.phase === "play") outCheck(S);
  if (S.rec) record(S);
  if (S.onTick) S.onTick(S);                               // 점검 도구용 (tools/dev/audit.mjs)
}
// 성향이 경기장에 실제로 보일 때 알림 (해설용): 압박형 라인이 3초 넘게 높이, 역습형이 3초 넘게 자기 진영에 8명 이상
function styleWatch(S) {
  for (const team of ["us", "them"]) gsWatch(S, team);
  for (const team of ["us", "them"]) {
    const w = S.sw[team], st = S.style[team] || {};
    if (S.poss === team && S.holder) {
      w.hi = 0; w.deep = 0;
      w.kp = (w.kp || 0) + 1;                                  // 점유형: 15초 넘게 공을 갖고 있으면
      if (st.keep && w.kp === 12 && S.t - w.said > 60) { w.said = S.t; emit(S, "keepLong", { team }); }
      if (st.cross) {                                           // 측면형: 공이 측면 깊은 곳에 있고 박스 안에 셋 이상
        const bx = ox(team, S.ball.x), by = oy(team, S.ball.y);
        let n = 0; for (const p of S.P) if (p.team === team && p.ri && ox(team, p.x) > 88.5 && Math.abs(oy(team, p.y) - 34) < 20) n++;
        if (bx > 70 && Math.abs(by - 34) > 18 && n >= 3 && S.t - w.said > 60) { w.said = S.t; emit(S, "boxLoad", { team }); }
      }
      continue;
    }
    if (S.poss !== team) w.kp = 0;
    if (S.poss === team || !S.holder) { w.hi = 0; w.deep = 0; continue; }
    if (st.press) {
      let sx = 0, n = 0; for (const p of S.P) if (p.team === team && p.pos === "DF") { sx += ox(team, p.x); n++; }
      w.hi = n && sx / n >= 45 ? w.hi + 1 : 0;
      if (w.hi === 3 && S.t - w.said > 60) { w.said = S.t; emit(S, "lineHigh", { team }); }
    }
    if (S.block[team] === "deep") {
      let n = 0; for (const p of S.P) if (p.team === team && p.ri && ox(team, p.x) < 52.5) n++;
      w.deep = n >= 8 ? w.deep + 1 : 0;
      if (w.deep === 3 && S.t - w.said > 60) { w.said = S.t; emit(S, "sitDeep", { team }); }
    }
  }
}
// 경기 국면: 1초마다 k를 1/12씩 (경기 시간 4분에 걸쳐 모양이 바뀜). 다른 국면으로 바뀔 때는 먼저 0으로 돌아온 뒤
export function setGameState(S, team, mode) { S.gs[team].want = mode || null; }
function gsWatch(S, team) {
  const G = S.gs[team];
  if (!S.surgeSaid[team] && S.t < S.surge[team] && S.holder && S.poss !== team && ox(team, S.ball.x) > 55) {   // 몰아치기: 상대 진영에서 우리 선수가 공 가진 선수에게 3m 안으로 붙었을 때
    let d = 99; for (const p of S.P) if (p.team === team && p.ri) d = Math.min(d, hyp(p.x - S.holder.x, p.y - S.holder.y));
    if (d < 3) { S.surgeSaid[team] = true; emit(S, "surgeOn", { team }); }
  }
  if (G.cur === "open" && G.k >= 0.9 && !S.openSaid && S.holder && S.poss === team && ox(team, S.ball.x) > 68) {   // 난타전: 공을 가진 팀의 올라간 미드필더가 박스 앞(72m↑)
    const cm = S.P.find(p => p.team === team && p.role === "RCM"), og = S.gs[other(team)];
    if (cm && ox(team, cm.x) >= 72 && og.cur === "open" && og.k >= 0.9) { S.openSaid = true; emit(S, "openOn", { team }); }
  }
  if (G.cur !== G.want) { G.k = Math.max(0, G.k - 1 / 12); if (G.k === 0) { G.cur = G.want; G.said = false; if (G.cur === "chase") G.fb = pickFb(S, team); } }
  else if (G.cur) G.k = Math.min(1, G.k + 1 / 12);
  if (!G.cur || G.cur === "open" || G.k < 0.9 || G.said || !S.holder) return;
  if (G.cur === "chase" && S.poss === team) {         // 올라간 측면 수비가 실제로 상대 진영 깊이 있을 때만 말함
    const f = S.P.find(p => p.team === team && p.role === G.fb);
    if (f && ox(team, f.x) >= 70 && ox(team, S.ball.x) > 52) { G.said = true; emit(S, "chaseOn", { team, by: f.name }); }
  }
  if (G.cur === "lock" && S.poss !== team) {           // 자기 진영 38m 안에 필드 선수 여덟 이상
    let n = 0; for (const p of S.P) if (p.team === team && p.ri && ox(team, p.x) < 38) n++;
    if (n >= 8) { G.said = true; emit(S, "lockOn", { team }); }
  }
}
// 올라갈 측면 수비: 패스·드리블이 나은 쪽 (난수를 쓰지 않음)
function pickFb(S, team) {
  const v = r => { const p = S.P.find(q => q.team === team && q.role === r); return p ? p.st.pass + p.st.drib : 0; };
  return v("LB") > v("RB") ? "LB" : "RB";
}
function record(S) {
  const n = S.P.length, f = new Float32Array(5 + n * 2);
  f[0] = S.t; f[1] = S.ball.x; f[2] = S.ball.y; f[3] = S.ball.z;
  for (let i = 0; i < n; i++) { f[4 + i * 2] = S.P[i].x; f[5 + i * 2] = S.P[i].y; }
  f[4 + n * 2] = S.holder ? S.P.indexOf(S.holder) : -1;            // 맨 끝: 공 가진 선수 번호(없으면 -1). 화면의 이름표·고리용 (앞쪽 자리는 그대로)
  S.rec.push(f);
}
export function frameNow(S) { const r = S.rec; S.rec = []; record(S); const f = S.rec[0]; S.rec = r; return f; }

// ── 내 장면 연출 (짧게 자리 잡기) ──
// hint: { holder, press, pressGap, gk:[dx,dy], dur }
export function stageStart(S, hint) {
  S.stage = { ...hint, until: S.t + (hint.dur ?? 0.8) };
  const H = hint.holder;
  if (H && S.holder !== H) {
    if (hyp(H.x - S.ball.x, H.y - S.ball.y) < 3 && !S.ball.fl) give(S, H);
  }
  if (H && S.holder !== H) S.stage.holder = S.holder || null;          // 공이 그 선수에게 없으면 실제로 공 가진 선수 기준으로
  if (H) H.ov = OV(H.x + dirOf(H.team) * 0.6, H.y, 2.5);
  // 장면이 말하는 자리로 미리 움직일 선수들 (컷백을 받으러 뛰는 상대, 골키퍼 앞에 서는 나…). 공 가진 선수가 들어 있으면 공을 몰고 감
  for (const [p, x, y, v, tag] of hint.moves || []) p.ov = OV(clamp(x, 1, 104), clamp(y, 1.5, 66.5), v ?? RUN, tag === "carry" && p === S.holder ? "carry" : "stage");
}
function stageTick(S) {
  const st = S.stage;
  // 공이 날아가는 중이면 받는 선수가 잡을 때까지 기다림 (그 선수 기준으로 자리를 잡게)
  if (!st.holder || st.holder !== S.holder) { if (S.holder && !S.ball.fl) { st.holder = S.holder; st.pressers = null; } else if (!S.holder && !S.ball.fl) { S.stage = null; for (const p of S.P) if (p.ov?.stage) p.ov = null; return; } else { if (S.t >= st.until + 3) { S.stage = null; for (const p of S.P) if (p.ov?.stage) p.ov = null; } return; } }
  const H = st.holder;
  const def = other(H.team);
  const n = st.press ?? (H.team === "us" ? 1 : 0);
  // 압박하는 선수는 처음 정한 사람을 끝까지 (가까운 순서가 바뀌어도 다른 선수로 바뀌지 않게)
  if (!st.pressers) {
    const pool = S.P.filter(p => p.team === def && p.pos !== "GK" && !p.me), near = pt => pool.slice().sort((a, b) => hyp(a.x - pt.x, a.y - pt.y) - hyp(b.x - pt.x, b.y - pt.y));
    st.pressers = near(H).slice(0, n);
    // 센터백 짝을 막는 선수: 그 짝에게 가장 가까운 상대 (첫 번째 압박 선수 말고)
    const pair = st.mark2 && (S.P.find(q => q.team === H.team && q !== H && (q.role === "LCB" || q.role === "RCB") && (H.role === "LCB" || H.role === "RCB")) || S.P.filter(q => q.team === H.team && q !== H && q.pos === "DF" && !q.me).sort((a, b) => hyp(a.x - H.x, a.y - H.y) - hyp(b.x - H.x, b.y - H.y))[0]);   // 센터백 짝 (공 가진 선수가 센터백이면 다른 센터백)
    if (pair && n >= 2) { st.pressers[1] = near(pair).find(p => p !== st.pressers[0]); st.pair = pair; }
  }
  let arrived = true;
  st.pressers.forEach((p, i) => {
    let tx, ty;
    if (i === 1 && st.mark2) {
      // 두 번째 선수는 공 가진 선수 옆의 다른 동료(센터백 짝)를 막음
      const pair = st.pair;
      if (pair) {
        // 짝 센터백은 공 가진 선수와 12m 넘게 벌려 섬 (골키퍼 앞에 뭉치지 않게)
        if (!st.pairAt) { const sy = pair.y >= H.y ? 1 : -1; let py = Math.abs(pair.y - H.y) < 12 ? H.y + sy * 14 : pair.y; if (py < 6 || py > 62) py = H.y - sy * 14; st.pairAt = [Math.max(pair.x, H.x), clamp(py, 6, 62)]; }
        pair.ov = OV(st.pairAt[0], st.pairAt[1], RUN, "stage");
        tx = pair.x - dirOf(def) * 2; ty = pair.y;
        if (hyp(pair.x - st.pairAt[0], pair.y - st.pairAt[1]) > 2) arrived = false;
      }
    }
    if (tx == null) { const gap = (st.pressGap ?? 1.8) + i * 1.4, side = i === 0 ? 0 : (i % 2 ? 2.6 : -2.6); tx = H.x - dirOf(def) * gap; ty = H.y + side; }
    p.ov = OV(clamp(tx, 1, 104), clamp(ty, 1, 67), hyp(p.x - tx, p.y - ty) > 5 ? SPRINT : RUN, "stage");
    if (hyp(p.x - tx, p.y - ty) > 2.5) arrived = false;
  });
  // 한쪽으로 몰린 장면: 상대 필드 선수들이 공 쪽 측면으로 좁혀 들어옴 (반대편 측면이 빔)
  if (st.shift) {
    if (!st.shiftY) st.shiftY = new Map(S.P.filter(p => p.team === def && p.pos !== "GK" && !st.pressers.includes(p)).map(p => [p, [p.x, clamp(p.y + (H.y - p.y) * 0.45, 3, 65)]]));
    for (const [p, t] of st.shiftY) { p.ov = OV(t[0], t[1], RUN, "stage"); if (hyp(p.x - t[0], p.y - t[1]) > 3) arrived = false; }
  }
  // 빈 공간 장면: 공 가진 선수 앞 12m 길목의 상대는 옆으로 비켜남 (한 박자 늦게 돌아오는 모습)
  if (st.clear) {
    const g = dirOf(H.team);
    for (const p of S.P) {
      if (p.team !== def || p.pos === "GK" || st.pressers.includes(p)) continue;
      const ax = (p.x - H.x) * g;
      if (ax > -1.5 && ax < 13.5 && Math.abs(p.y - H.y) < 8.5) {
        const sy = p.y >= H.y ? 1 : -1;
        let ty = H.y + sy * 9.5; if (ty < 2 || ty > 66) ty = H.y - sy * 9.5;
        p.ov = OV(clamp(p.x - g * 3, 1, 104), clamp(ty, 1, 67), SPRINT, "stage");
        arrived = false;
      } else if (p.ov?.stage) p.ov = null;
    }
  }
  const me = meOf(S);
  if (me && H.team !== me.team && st.mePress !== false && !(st.moves || []).some(mv => mv[0] === me)) me.ov = OV(clamp(H.x - dirOf(me.team) * (st.meGap ?? 2.4), 1, 104), H.y + (34 - H.y) * 0.1, RUN, "stage");
  if (st.gk) { const g = gkOf(S, def); if (g) g.ov = OV(clamp(H.x + dirOf(H.team) * st.gk, 1, 104), 34 + (H.y - 34) * 0.4, 7, "stage"); }
  // 미리 움직일 선수들이 그 자리에 왔는지 (몰고 가는 선수는 ov가 풀리지 않게 다시 걸어 둠)
  if (st.moves) for (const [p, x, y, v, tag] of st.moves) {
    const tx = clamp(x, 1, 104), ty = clamp(y, 1.5, 66.5);
    if (hyp(p.x - tx, p.y - ty) > 2.2) { arrived = false; if (!p.ov) p.ov = OV(tx, ty, v ?? RUN, tag === "carry" && p === S.holder ? "carry" : "stage"); }
  }
  // 상대 공 장면: 내가 그 선수 가까이 붙을 때까지 (최대 2.5초 더). 화면에서 "막아야 한다" 때 내가 멀리 있지 않게
  const close = !me || H.team === me.team || st.mePress === false || hyp(me.x - H.x, me.y - H.y) < (st.meGap ?? 2.4) + 2.5;
  // 센터백 둘을 막는 장면(mark2)은 두 번째 상대가 닿을 때까지 조금 더 기다림
  if (S.t >= st.until && ((close && arrived) || S.t >= st.until + (st.mark2 || st.moves ? 4 : 2.5))) { S.stage = null; for (const p of S.P) if (p.ov?.stage) p.ov = null; if (H.ov) H.ov = null; }
}
export function stageDone(S) { return !S.stage; }

// ── 대본: 내 장면 선택 결과를 경기장에서 실제로 일어나게 함 ──
// 단계: { do: "shot", by, result, kind } { do: "pass", from, to, air } { do: "carry", by, dist } { do: "steal", by }
//       { do: "give", to } { do: "restart", kind, team, x, y, taker, then:[...] } { do: "emit", lines } { do: "wait", t }
export function setScript(S, steps) { S.script = steps.slice(); S.scur = null; S.stage = null; S.pickOnly = null; for (const p of S.P) if (p.ov?.stage) p.ov = null; }
function runScript(S) {
  for (let guard = 0; guard < 6; guard++) {
    if (S.scur) {
      const c = S.scur;
      if (c.until && !c.until(S)) { if (S.t < c.deadline) return; S.timeouts = (S.timeouts || 0) + 1; S.pickOnly = null; if (S.trace) S.trace.push({ t: S.t, k: "timeout", step: c.name }); }
      S.scur = null;
    }
    const st = S.script.shift();
    if (!st) { if (S.trace && !S.traceEnd) { S.traceEnd = true; S.trace.push({ t: S.t, k: "end", team: S.restart ? S.restart.team : S.holder ? S.holder.team : null, restart: S.restart?.kind || null, fl: !!S.ball.fl }); } return; }
    S.traceEnd = false;
    S.scur = startStep(S, st);
    if (S.scur) S.scur.name = st.do + (st.by ? ":" + st.by.name : st.to ? ":" + st.to.name : "");
  }
}
function startStep(S, st) {
  const busy = (fn, max = 6) => ({ until: fn, deadline: S.t + max });
  const ready = () => !S.ball.fl && S.phase === "play";
  if (st.do === "emit") { emit(S, "lines", { lines: st.lines }); return null; }
  if (st.do === "runTo") { const p = st.p; if (p && p !== S.holder) p.ov = OV(clamp(st.x, 2, 103), clamp(st.y, 2, 66), st.v ?? SPRINT, "recv"); return null; }   // 공 없는 선수가 먼저 뛰어 들어감
  if (st.do === "waitNear") { const { p } = st; if (st.hold && S.holder === st.hold) st.hold.ov = OV(st.hold.x, st.hold.y, 1.5, "carry"); return busy(() => hyp(p.x - st.x, p.y - st.y) < (st.r ?? 3), st.max ?? 3); }
  if (st.do === "wait") { const end = S.t + st.t; return busy(() => S.t >= end, st.t + 0.1); }
  if (st.do === "give") { const p = st.to; if (hyp(p.x - S.ball.x, p.y - S.ball.y) > 2.5 && !S.ball.fl) { launch(S, p.x, p.y, { T: 0.3, kind: "pass" }); return busy(() => !S.ball.fl, 1); } give(S, p); S.decideAt = S.t + range(0.4, 0.8); return null; }
  if (st.do === "steal") {
    // 공 가진 선수는 거의 멈추고, 빼앗는 선수가 달려가 발을 넣음 (공이 미끄러져 붙지 않게 실제로 닿을 때까지)
    const p = st.by, H = S.holder;
    if (H === p) return null;
    if (H) { H.stun = 0.8; H.ov = OV(H.x, H.y, 1.2); }
    S.pickOnly = p;
    emit(S, "steal", { by: p.name, team: p.team, victim: H?.name, silent: true });
    if (p.pos === "GK") {
      // 골키퍼는 골문을 비우고 공을 쫓아 25~35m까지 나가지 않음 (§93): 가까운 공만 골문 앞에서 잡고,
      // 멀리 있는 공은 대본 문장("골키퍼가 잡았다")대로 골키퍼가 나온 자리로 와서 품에 안김
      const goalX = p.team === "us" ? 0 : 105, g = dirOf(p.team), far = hyp(S.ball.x - goalX, S.ball.y - 34) > 16;
      const tx = far ? clamp(goalX + g * 11, 1, 104) : clamp(S.ball.x, Math.min(goalX, goalX + g * 2), Math.max(goalX, goalX + g * 16));
      const ty = far ? clamp(34 + (S.ball.y - 34) * 0.55, 22, 46) : clamp(S.ball.y, 4, 64);
      p.ov = OV(tx, ty, SPRINT);
      return { until: S2 => {
          if (S2.holder === p) { p.ov = null; S2.pickOnly = null; return true; }
          const b = S2.ball;
          if (!far) { p.ov = OV(b.x, b.y, SPRINT);
            if (!b.fl && hyp(p.x - b.x, p.y - b.y) < 1.4) { p.ov = null; give(S2, p); S2.decideAt = S2.t + range(0.3, 0.6); S2.pickOnly = null; return true; }
            return false; }
          if (!b.fl && hyp(p.x - tx, p.y - ty) < 2.2) {     // 골키퍼가 나온 자리로 공이 굴러와 품에 (그 자리에 선 채로 받음)
            p.ov = null; S2.holder = null; S2.last = p; S2.lastTeam = p.team;
            launch(S2, p.x, p.y, { T: Math.max(0.3, hyp(b.x - p.x, b.y - p.y) / 20), kind: "pass", then: S3 => { S3.pickOnly = null; give(S3, p); } });
          }
          return false; },
        deadline: S.t + (far ? 4.5 : 1.2 + hyp(p.x - S.ball.x, p.y - S.ball.y) / 7.5) };
    }
    return { until: S2 => { const b = S2.ball; p.ov = OV(b.x, b.y, SPRINT);
        if (S2.holder === p) { p.ov = null; S2.pickOnly = null; return true; }
        if (!b.fl && hyp(p.x - b.x, p.y - b.y) < 1.4) { p.ov = null; give(S2, p); S2.decideAt = S2.t + range(0.3, 0.6); S2.pickOnly = null; return true; }
        return false; },
      deadline: S.t + 1.2 + hyp(p.x - S.ball.x, p.y - S.ball.y) / 7.5 };
  }
  // 걷어 내기 / 밖으로 차기: 공에 닿은 뒤 멀리 (out: "touch" 터치라인 밖, "goal" 골라인 밖)
  if (st.do === "clear") {
    const p = st.by, H = S.holder;
    if (H && H !== p) { H.stun = 0.8; H.ov = OV(H.x, H.y, 1.2); }
    S.pickOnly = p;
    const kick = S2 => {
      S2.pickOnly = null; p.ov = null;
      const g = dirOf(p.team), b = S2.ball;
      let tx = clamp(b.x + g * range(20, 32), 2, 103), ty = clamp(b.y + range(-14, 14), 3, 65);
      if (st.out === "touch") { tx = clamp(b.x + g * range(4, 12), 2, 103); ty = b.y < 34 ? -3 : 71; }
      if (st.out === "touchFar") { tx = clamp(b.x + g * range(16, 26), 2, 103); ty = b.y < 34 ? 71 : -3; }   // 반대편으로 넘긴 공이 길어서 그쪽 터치라인 밖으로
      if (st.out === "goal") { tx = p.team === "us" ? 108 : -3; ty = clamp(b.y + range(-10, 10), 10, 58); }
      S2.last = p; S2.lastTeam = p.team; S2.holder = null;
      emit(S2, "clear", { by: p.name, team: p.team, me: p.me, x: ox(p.team, b.x), silent: true });
      launch(S2, tx, ty, { air: true, h: st.out === "touchFar" ? 7 : st.out ? 3 : 6, kind: "clear", then: S3 => landLoose(S3) });
    };
    return { until: S2 => { const b = S2.ball; if (b.fl) return false;
        if (S2.holder === p || hyp(p.x - b.x, p.y - b.y) < 1.5) { kick(S2); return true; }
        p.ov = OV(b.x, b.y, SPRINT); return false; },
      deadline: S.t + 1.2 + hyp(p.x - S.ball.x, p.y - S.ball.y) / 7.5 };
  }
  // 가로채기: from이 to에게 준 패스를 by가 길목에서 끊음
  if (st.do === "passCut") {
    const { from, to } = st;
    if (S.holder !== from) return null;
    const b = S.ball, dx = to.x - b.x, dy = to.y - b.y, L2 = Math.max(1, dx * dx + dy * dy);
    // 패스 길 위에서 가장 빨리 닿을 수 있는 상대가 끊음 (문장이 이름을 말하면 그 선수, 단 너무 멀면 가까운 선수)
    const reach = (o, uu) => hyp(o.x - (b.x + dx * uu), o.y - (b.y + dy * uu)) / 8.2 - (st.air ? 0.35 : 0.12) - uu * Math.sqrt(L2) / (st.air ? 26 : 15.5);
    const bestU = o => { let bu = 0.5, bv = 1e9; for (let uu = 0.25; uu <= 0.86; uu += 0.05) { const v = reach(o, uu); if (v < bv) { bv = v; bu = uu; } } return [bu, bv]; };
    let [u, slack] = bestU(st.by);
    if (slack > 1.2) { for (const o of S.P) if (o.team !== from.team && o.ri && o.pos !== "GK") { const [uu, vv] = bestU(o); if (vv < slack) { slack = vv; u = uu; st.by = o; } } }
    const cutBy = st.by, P = [b.x + dx * u, b.y + dy * u];
    const T = Math.max((st.air ? 0.35 + hyp(P[0] - b.x, P[1] - b.y) / 26 : 0.15 + hyp(P[0] - b.x, P[1] - b.y) / 15.5), hyp(cutBy.x - P[0], cutBy.y - P[1]) / 8.2 + 0.1);
    const by = cutBy;
    S.last = from; S.lastTeam = from.team; from.ov = null;
    emit(S, "pass", { from: from.name, to: to.name, team: from.team, kind: "ground", me: from.me, toMe: to.me, silent: true });
    by.ov = OV(P[0], P[1], SPRINT, "recv");
    S.pickOnly = by;
    launch(S, P[0], P[1], { kind: "pass", T, air: !!st.air, h: st.air ? 3.5 : undefined, then: S2 => { S2.pickOnly = null;
      if (hyp(by.x - P[0], by.y - P[1]) < 2.8) {
        if (st.air && st.headClear) { emit(S2, "header", { by: by.name, team: by.team, me: by.me, from: from.name, r: to.name, x: P[0], silent: true }); S2.last = by; S2.lastTeam = by.team;
          launch(S2, clamp(P[0] + dirOf(by.team) * range(14, 22), 2, 103), clamp(P[1] + range(-10, 10), 2, 66), { air: true, h: 5, kind: "clear", then: S3 => landLoose(S3) }); return; }
        give(S2, by); emit(S2, "intercept", { by: by.name, team: by.team, from: from.name, r: to.name, me: by.me, silent: true });
      } else { S2.pickOnly = by; by.ov = OV(P[0], P[1], SPRINT, "recv"); landLoose(S2); } } });
    return busy(() => !S.ball.fl && (S.holder === by || S.phase !== "play" || (st.air && st.headClear && S.holder !== from)), T + 2.5);   // 머리로 걷어 낸 공은 떨어지면 끝
  }
  // 제치기: by가 공을 몰고 victim을 지나쳐 감 (victim은 잠깐 멈칫)
  if (st.do === "beat") {
    const p = st.by, v = st.victim;
    if (S.holder !== p) return null;
    if (v) { v.stun = 1.2; v.ov = OV(v.x, v.y, 1); }
    const g = dirOf(p.team), tx = clamp(p.x + g * (st.dist ?? 9), 3, 102), ty = clamp(p.y + (v && Math.abs(v.y - p.y) < 3 ? (p.y < 34 ? 3 : -3) : 0), 3, 65);
    p.ov = OV(tx, ty, 8, "carry");
    return busy(S2 => { if (hyp(p.x - tx, p.y - ty) < 0.8 || S2.holder !== p) { if (v) v.ov = null; return true; } return false; }, (st.dist ?? 9) / 7 + 1);
  }
  if (st.do === "carry") {
    const p = st.by;
    if (S.holder !== p) {
      // 공이 멀리 있으면 먼저 가서 잡고 나서 몰고 감 (공이 미끄러져 붙지 않게)
      if (S.ball.fl || hyp(p.x - S.ball.x, p.y - S.ball.y) > 2.5) { S.script.unshift({ ...st, reached: true }); return st.reached ? null : startStep(S, { do: "steal", by: p }); }
      give(S, p);
    }
    const g = dirOf(p.team);
    const dist = st.toGoal != null ? clamp(105 - ox(p.team, p.x) - st.toGoal, 0, 60) : st.dist ?? 9;   // toGoal: 골문에서 이만큼 남을 때까지
    if (dist < 1) return null;
    const ty0 = st.toGoal != null ? p.y + (34 - p.y) * 0.45 : p.y + (st.dy ?? (34 - p.y) * 0.25);
    const tx = clamp(p.x + g * dist, 3, 102), ty = clamp(ty0, 3, 65);
    p.ov = OV(tx, ty, st.v ?? 7.6, "carry");
    if (!st.noStun) for (const o of S.P) if (o.team !== p.team && hyp(o.x - p.x, o.y - p.y) < (st.beat ? 7 : 4) && (o.pos !== "GK" || st.roundGK)) o.stun = st.beat ? 1.3 : 0.9;   // 제친 수비는 잠깐 휘청
    if (st.gkOut) { const gk = gkOf(S, other(p.team)); if (gk) { const gx = p.team === "us" ? 105 : 0, k = 0.38; gk.ov = OV(gx + (tx - gx) * k, 34 + (ty - 34) * k, RUN, "recv"); } }   // 골키퍼가 각을 좁히며 나옴
    return busy(S2 => hyp(p.x - tx, p.y - ty) < 0.8 || S2.holder !== p, hyp(tx - p.x, ty - p.y) / (st.v ?? 7.6) + 2.2);   // 옆으로 길게 모는 경우도 시간 넉넉히
  }
  // 공간 패스: 받을 선수가 먼저 뛰기 시작하고, 공은 그 선수가 닿을 빈 공간(수비 라인 뒤·사이)으로
  // air: 수비 머리 위로 띄움(뒷공간 한 방) / cross: 박스 안으로 / cut: 컷백(받는 선수가 뒤에서 들어옴) / overhit: 너무 길어서 골키퍼가 잡음
  if (st.do === "space") {
    const { from, to } = st, team = from.team, g = dirOf(team);
    if (S.holder !== from) give(S, from);
    const fx = ox(team, from.x), rx = ox(team, to.x), ry = to.y;
    let px, py;
    if (st.cross) { px = range(92, 96); py = 34 + (ry < 34 ? -1 : 1) * range(1, 5); }
    else if (st.cut) { px = range(88, 91.5); py = 34 + (from.y < 34 ? 1 : -1) * range(0, 5); }
    else {
      const line = offLine(S, team);
      px = clamp(Math.max(rx + (st.air ? 11 : 8), line + (st.air ? 6 : 4)), fx + 6, st.overhit ? 98 : 90);
      py = ry + (34 - ry) * (st.air ? 0.15 : 0.3);
      if (st.wide) { px = clamp(rx + 6, fx - 4, 88); py = ry; }
      if (st.along) { px = clamp(rx + 9, fx + 4, 88); py = ry + (ry < 34 ? -1.5 : 1.5); }   // 터치라인을 따라 달리는 선수 앞으로 (오버래핑)
    }
    if (st.overhit) { px = Math.max(px, 95.5); py = 34 + (py - 34) * 0.4; }
    const tp = [clamp(ox(team, px), 2, 103), clamp(py, 3, 65)];
    const d = hyp(tp[0] - S.ball.x, tp[1] - S.ball.y);
    S.last = from; S.lastTeam = team; S.chain.push(from); from.ov = null;
    emit(S, "pass", { from: from.name, to: to.name, team, kind: st.cross ? "cross" : st.air ? (d > 40 ? "long" : "air") : "through", fx, fy: oy(team, from.y), tx: px, ty: oy(team, tp[1]), me: from.me, toMe: to.me, silent: true });
    const air = !!(st.air || st.cross);
    const T0 = air ? 0.35 + d / 26 : 0.12 + d / 15.5;
    const need = hyp(to.x - tp[0], to.y - tp[1]) / 8.4 + 0.15;           // 받을 선수가 그 자리에 닿는 시간만큼은 날아감
    const T = Math.max(T0, st.overhit ? T0 : need);
    to.ov = OV(tp[0] - g * 0.4, tp[1], SPRINT, "recv");
    // 수비: 가장 가까운 한 명이 반 박자 늦게 따라감 (뒷공간 경주)
    const chaser = S.P.filter(p => p.team !== team && p.ri && p.pos !== "GK" && !p.stun).sort((a, b) => hyp(a.x - tp[0], a.y - tp[1]) - hyp(b.x - tp[0], b.y - tp[1]))[0];
    if (chaser && !st.cross) chaser.ov = OV(tp[0] - g * 2.2, tp[1] + (chaser.y < tp[1] ? -1.2 : 1.2), 7.6, "recv");
    const gk = gkOf(S, other(team));
    if (st.overhit && gk) gk.ov = OV(tp[0], tp[1], SPRINT, "recv");
    launch(S, tp[0], tp[1], { air, T, h: st.cross ? 3.2 : st.air ? Math.min(9, 2.5 + d * 0.12) : undefined, kind: "pass", then: S2 => {
      if (st.overhit && gk) { give(S2, gk); return; }                                   // 문장은 결과 문장이 말함 (골키퍼가 잡는다)
      if (hyp(to.x - tp[0], to.y - tp[1]) < 2.6) give(S2, to);
      else { S2.pickOnly = to; S2.holder = null; S2.ball.fl = null; S2.ball.roll = null; to.ov = OV(tp[0], tp[1], SPRINT, "recv"); }   // 공은 그 자리에 멈추고 받을 선수가 달려가 잡음 (밖으로 나가지 않게)
    } });
    return busy(() => !S.ball.fl && S.holder === (st.overhit && gk ? gk : to), T + 3);
  }
  if (st.do === "pass") {
    const { from, to } = st;
    if (S.holder !== from) {
      if (S.ball.fl || hyp(from.x - S.ball.x, from.y - S.ball.y) > 2.5) { if (st.reached) return null; S.script.unshift({ ...st, reached: true }); return startStep(S, { do: "steal", by: from }); }
      give(S, from);
    }
    const g = dirOf(to.team);
    const tp = st.tp || [clamp(to.x + g * (st.lead ?? 2), 2, 103), clamp(to.y, 2, 66)];
    passTo(S, from, to, tp, { air: !!st.air, cross: !!st.cross, force: true, kind: st.kind || (st.air ? "air" : "ground") });
    if (S.ball.fl) {
      const need = hyp(to.x - tp[0], to.y - tp[1]) / 8.2 + 0.1;              // 받을 선수가 그 자리에 닿을 시간만큼은 공이 날아가게 (도착 전에 공이 미끄러져 붙지 않게)
      if (S.ball.fl.T < need) S.ball.fl.T = need;
      S.ball.fl.then = S2 => { give(S2, to); };
    }
    return busy(() => !S.ball.fl, (S.ball.fl?.T ?? 0) + 1.5);
  }
  if (st.do === "shot") {
    const p = st.by;
    if (S.shotVar && S.holder !== p && !st.fetch && (S.ball.fl || hyp(p.x - S.ball.x, p.y - S.ball.y) > 3)) {   // §132: 공에서 먼 선수는 먼저 공까지 뛰어감 (공이 발 앞으로 순간이동하지 않게)
      st.fetch = true; S.script.unshift(st); S.pickOnly = p;
      const bx = S.ball.fl ? S.ball.fl.x1 : S.ball.x, by = S.ball.fl ? S.ball.fl.y1 : S.ball.y;
      p.ov = OV(clamp(bx, 1, 104), clamp(by, 1, 67), SPRINT + 0.6, "recv");
      return busy(() => !S.ball.fl && (S.holder === p || hyp(p.x - S.ball.x, p.y - S.ball.y) < 1.6), 2.5);
    }
    if (S.holder !== p) { if (hyp(p.x - S.ball.x, p.y - S.ball.y) > 3) { S.ball.fl = null; S.ball.x = p.x + dirOf(p.team) * 0.8; S.ball.y = p.y; } give(S, p); }
    shoot(S, p, { result: st.result, kind: st.kind || "shot", assist: st.assist ?? null, silent: true, saveKind: st.saveKind || null, blocker: st.blocker || null, parryTo: st.parryTo || null, miss: st.miss || null });
    return busy(() => !S.shot, 4);                         // 슈팅 결과가 나는 순간 다음 단계(중계 문장)로
  }
  if (st.do === "restart") {
    setRestart(S, st.kind, st.team, st.x, st.y);
    S.restart.taker = st.taker || null;
    S.restart.script = !st.giveBack;                     // giveBack: 상대가 우리 선수에게 공을 돌려주는 스로인 (쓰러진 선수 장면)
    S.restart.giveBack = st.giveBack || null;
    S.restart.at = S.t + (st.delay ?? 1.4);
    S.restart.pack = !!st.pack;                          // 먼 프리킥: 박스 안에 모임
    if (st.runner) st.runner.ov = OV(st.runTo[0], st.runTo[1], SPRINT, "recv");   // 받을 동료는 먼저 박스로 뛰어 들어감 (공을 받으면 풀림)
    if (st.runs) for (const [p, x, y] of st.runs) if (p) p.ov = OV(clamp(x, 2, 103), clamp(y, 2, 66), SPRINT, "plan");   // plan: 공이 제자리에 놓일 때(give) 풀리지 않게   // 세트피스 갈래 선택지: 공을 내려놓는 동안 미리 그 자리로
    return busy(S2 => S2.phase === "play" && !S2.restart, (st.delay ?? 1.4) + 5);
  }
  // 몸으로 막아 공을 골라인 밖으로: 공은 천천히 굴러 라인을 넘고(마지막 터치는 상대 → 우리 골킥), 나는 공 옆에서 등으로 막고, 상대는 등 뒤에
  if (st.do === "shield") {
    const p = st.by, o = st.opp, b = S.ball;
    if (S.holder) { S.holder.ov = null; S.holder = null; }
    if (o) { S.last = o; S.lastTeam = o.team; }
    const gx = p.team === "us" ? -2.2 : 107.2, ty = clamp(b.y + (b.y < 34 ? -1 : 1), 2, 66);
    launch(S, gx, ty, { T: 1.5, kind: "pass", then: S2 => landLoose(S2) });
    const lx = p.team === "us" ? 0.9 : 104.1, g = dirOf(p.team);            // 공과 함께 라인 쪽으로 걸어가며 등으로 막음 (착지하면 풀림)
    p.ov = OV(lx, clamp(ty + (ty < 34 ? 1.1 : -1.1), 1, 67), 4.4, "recv");
    if (o) { o.stun = 1.4; o.ov = OV(lx + g * 1.6, clamp(ty + (ty < 34 ? 2.4 : -2.4), 1, 67), 4.2, "recv"); }
    return busy(S2 => !S2.ball.fl, 2.2);
  }
  if (st.do === "release") { S.decideAt = S.t + 0.3; return null; }
  return null;
}
// 대본이 다 끝났는지
export const scriptDone = S => !S.script.length && !S.scur;
export const isDead = S => S.phase === "dead";

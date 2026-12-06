// 기본값·좌표·튜닝, 시뮬레이션 상태 만들기
// 경기장 시뮬레이션(sim.js)에서 역할별로 나눈 모듈
import { rand, range, clamp } from "../../rng.js";
import { shoot } from "./shoot.js";
import { endPlan } from "./plan.js";
import { kickoffSetup } from "./restart.js";
import { step } from "./loop.js";

export const DT = 0.1;                      // 한 틱 (초)
export const RATE = 20;                     // 시뮬레이션 1초 = 경기 시간 20초
export const HALF_T = 35 * 60 / RATE;       // 전반 길이 (시뮬레이션 초)

// 박스 안 반칙은 공을 가진 팀(공격 팀)에 따라 따로 (§98): 우리 팀이 상대 박스에서 공을 잡으면 수비가 더 자주 발을 넣고(PK 3~4경기에 1번),
// 상대가 우리 박스에서 공을 잡으면 우리 수비는 견디며 섣불리 들어가지 않는다(상대 PK 줄임). 열쇠는 공격 팀 이름.
export const PEN_FOUL = { us: 16, them: 6 };       // 박스 안 반칙은 다른 곳의 몇 배인가 (§93·§94에서 16배 하나로 쓰던 값)
let BOX_CUT = { us: 0.45, them: 0.22 };     // 박스 안에서 맞서는 중에도 수비가 견디지 않고 발을 넣는 정도 (§94의 0.18 하나를 팀별로)
export const boxCutOf = t => (typeof BOX_CUT === "number" ? BOX_CUT : BOX_CUT[t]);   // setSimK("boxCut")로 예전처럼 한 값에 걸 수 있게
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
export const BLOCK = { low: [24, 9, 24], mid: [25, 16, 38], high: [21, 24, 50], deep: [23, 11, 29] };   // deep: 역습형 (자기 진영에서 기다림)
export const KICKOFF_X = { GK: 4, DF: 25, MF: 37, FW: 47 };
const JOG = 6.2, RUN = 7.4, SPRINT = 8.6, DRIB = 6.2;
export { JOG, RUN, SPRINT, DRIB };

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
export const wxOf = S => WX[S.wx] || WX.clear;
// 후반 중반부터 다들 다리가 무거워짐: 이동·스프린트가 조금씩 느려져 자연스럽게 공간이 생긴다
// (장면 연출·대본·승부차기는 그대로: 그때는 속도를 줄이지 않음)
// 선수마다 체력(sta)이 달라서, 여기서는 "보통 체력 선수가 얼마나 느려지나"만 셈: 실제 속도 = 1 - 이 값 × sta
export function legDrop(S) {
  if (S.stage || S.so) return 0;
  const k = clamp((playT(S) * RATE / 60 - 46) / 22, 0, 1);        // 46분부터 68분까지 서서히
  return 0.055 * k * wxOf(S).fat;
}
// 선수 몸 (§A): pace 빠르기 배율(1이 보통), sta 후반 피로 배율(1이 보통, 작을수록 덜 지침), bod 몸싸움(0이 보통, 능력치 점수 차)
// 셋 다 보통이면 예전 계산과 한 자리도 다르지 않음. 장면 연출·대본·승부차기 중에는 빠르기를 쓰지 않음 (연출 시간이 어긋나지 않게)
const PACE_LO = 0.92, PACE_HI = 1.08, BOD_K = 150, PACE_MAXV = 9.5;
export { PACE_LO, PACE_HI, BOD_K, PACE_MAXV };
export const freePlay = S => !S.stage && !S.so && !S.scur && !S.script.length;

// 대본 목표 (모양을 하나로 맞춰 두면 빨라짐)
export const OV = (x, y, v, f = "") => ({ x, y, v, recv: f === "recv", carry: f === "carry", plan: f === "plan", keep: f === "keep", stage: f === "stage" });
export const other = t => (t === "us" ? "them" : "us");
export const dirOf = t => (t === "us" ? 1 : -1);
export const ox = (t, x) => (t === "us" ? x : 105 - x);          // 그 팀 기준 x (늘 +x로 공격)
export const oy = (t, y) => (t === "us" ? y : 68 - y);
export const hyp = (a, b) => Math.sqrt(a * a + b * b);
export const sig = x => 1 / (1 + Math.exp(-x));

// 그 팀 기준 좌표에서 이 자리에서 공을 가졌을 때의 위협 (골까지 가까울수록 큼)
export function threat(ax, ay) {
  const dx = Math.max(0.5, 105 - ax), dy = Math.abs(34 - ay), d = hyp(dx, dy), c = dx / d;
  return 0.6 * Math.exp(-d / 10) * (0.3 + 0.7 * c * c) + 0.025 * Math.exp(-d / 40);
}
// 슈팅 기대 득점 (그 팀 기준 좌표)
export const setSimK = kv => { for (const [k, v] of Object.entries(kv)) { if (k === "potU") POT_U = v; else if (k === "potP") POT_P = v; else if (k === "fkQ") FK_Q = v; else if (k === "boxCut") BOX_CUT = v; else if (k === "boxCutUs") BOX_CUT = { ...(typeof BOX_CUT === "object" ? BOX_CUT : { us: BOX_CUT, them: BOX_CUT }), us: v }; else if (k === "boxCutThem") BOX_CUT = { ...(typeof BOX_CUT === "object" ? BOX_CUT : { us: BOX_CUT, them: BOX_CUT }), them: v }; else if (k === "penFoulUs") PEN_FOUL.us = v; else if (k === "penFoulThem") PEN_FOUL.them = v; else if (k in OUT_K) OUT_K[k] = v; } };   // 점검 도구용 (SIMK="potP:0,crossBlock:0")
export const OUT_K = { headBehind: 0.3, crossBlock: 0.3, touchTackle: 0.7, clearTouch: 0.5, errTouch: 0.7, cutTouch: 0.55 };   // §90 공이 라인 밖으로 나가는 경우 (tools/dev/shot-audit.mjs 재개 수)
let POT_U = 0.25;   // §90 중거리 시도 선택 가치·득점 배율, 직접 프리킥 득점 배율 (tools/dev/shot-audit.mjs로 맞춤). §92 박스 앞 직접 프리킥 골 20% (±2%p)
let POT_P = 0.2;
let FK_Q = 3.2;
export const SIMK = { get potU() { return POT_U; }, get potP() { return POT_P; }, get fkQ() { return FK_Q; } };   // 다른 모듈에서 지금 값을 읽는 통로 (let을 import하면 값이 그때 복사되므로)
export { POT_U, POT_P, FK_Q };
export const POT_Q = 1;
export function xgAt(ax, ay) {
  const dx = Math.max(0.5, 105 - ax), dy = Math.abs(34 - ay), d = hyp(dx, dy);
  const cos = dx / d;
  return clamp(0.95 * Math.exp(-0.135 * d) * (0.3 + 0.7 * cos * cos), 0.004, 0.7);
}

// ── 대형 ──
export const ROLE_LIST = ["GK", "LB", "LCB", "RCB", "RB", "LM", "LCM", "RCM", "RM", "ST1", "ST2"];
export const RI = Object.fromEntries(ROLE_LIST.map((r, i) => [r, i]));
const FAF = {}, FDF = {};
for (const [k, f] of Object.entries(FORMS)) { FAF[k] = ROLE_LIST.map(r => f.t[r]?.a || [0, 0]); FDF[k] = ROLE_LIST.map(r => f.t[r]?.d || [0, 0]); }
export { FAF, FDF };
export const formOf = (S, team) => FORMS[S.form?.[team]] || FORMS["442"];
// 공격수(4-2-3-1 공격형 미드필더·4-3-3 8번인 ST2는 빼고)는 자기 진영 깊은 곳까지 공을 쫓아 내려가 압박하지 않음 (공격수가 우리 박스 안까지 따라 들어가던 것)
// 역할은 ST2(공격수)지만 실제로는 미드필더 줄에 서는 선수: 4-2-3-1 공격형 미드필더, 4-3-3 8번
export const deepFw2 = (S, p, team) => p.role === "ST2" && (formOf(S, team).am || formOf(S, team).mid8);
export const deepFw = (S, p) => p.pos === "FW" && !deepFw2(S, p, p.team);
// 수비할 때 수비 라인에 서는 선수: 보통은 수비수. 3-5-2는 공 반대쪽 윙백이 들어오고(5백), 수비형 미드필더(RCB)는 빠짐
export const isBack = (S, p) => { const f = formOf(S, p.team); return (f.wb && S.wbFar?.[p.team] === p.role) || (p.pos === "DF" && !f.notBack?.includes(p.role)); };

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

export function emit(S, type, o = {}) { S.ev.push({ type, t: S.t, minute: minuteOf(S), ...o }); }

// ── 공 ──
export function launch(S, x1, y1, { air = false, T, h, shot = false, kind = "pass", to = null, then = null, zE = 0 } = {}) {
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
export function moveBall(S) {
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
export function give(S, p) {
  if (S.trace) { const d = hyp(p.x - S.ball.x, p.y - S.ball.y); if (d > 3) S.trace.push({ t: S.t, k: "glide", p: p.name, d, scur: S.scur?.name || null }); }   // 점검용: 공이 멀리서 붙음
  S.holder = p; S.ball.fl = null; S.ball.roll = null; S.pending = null; p.held = false; p.pressedAt = 0;
  if (S.pickOnly === p) S.pickOnly = null;
  for (const q of S.P) if (q.ov && (q.ov.recv || q.ov.carry)) q.ov = null;
  if (S.poss !== p.team) { S.poss = p.team; S.chain = []; endPlan(S); S.wonAt = S.t; S.wonBy = p; }
  S.last = p; S.lastTeam = p.team;
  S.decideAt = S.t + (p.pos === "GK" ? range(0.7, 1.3) : range(0.25, 0.5));
}
export function loose(S, vx = 0, vy = 0) { S.holder = null; S.ball.fl = null; S.ball.roll = vx || vy ? [vx, vy] : null; S.pending = null; for (const q of S.P) if (q.ov && (q.ov.recv || q.ov.carry)) q.ov = null; }

// 한 틱 진행(step)과 기록·전술 감시
// 경기장 시뮬레이션(sim.js)에서 역할별로 나눈 모듈
import { DT, other, ox, oy, hyp, emit, moveBall } from "./base.js";
import { targets, movePlayers } from "./shape.js";
import { duels, pickup } from "./duel.js";
import { decide, outCheck } from "./possession.js";
import { prepRestart, zoneFix, announceSetup, takeRestart, kickoffSetup, settled } from "./restart.js";
import { soTick } from "./shootout.js";
import { stageTick, runScript } from "./stage.js";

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

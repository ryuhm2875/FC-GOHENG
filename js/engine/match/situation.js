// 내 장면(상황) 고르기 — 자리·압박·최근 사용
// 경기 해설·장면 선택(match.js)에서 역할별로 나눈 모듈
import { SITUATIONS } from "../../../data/match.js";
import { range, chance, pick, weighted, clamp } from "../../rng.js";
import { SCENES } from "../../../data/scenes.js";
import { minuteOf, meOf, setRestart, pokeOut } from "../sim.js";
import { meets } from "./base.js";
import { fresh, sitCat } from "./narrate.js";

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

export function momentCtx(state, m, evs) {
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
export const selfBylineOk = (S, M) => S.holder === M && M.x > 80 && Math.abs(M.y - 34) > 17.5 && Math.abs(M.y - 34) < 27;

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
export function canSit(state, m, s) {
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
export { RECENT_N, RECENT_K };
// 같은 장면이 다시 나와도 지난번과 다른 문장으로 (장면 문장·결과 문장). 게임을 켜 둔 동안만 기억, 저장에는 안 들어감
const LAST_TXT = new Map();
// 오래 안 나온 장면은 조금 더 고름 (§93): 한 커리어에서 몇 번 안 나오는 장면이 영영 안 나오지 않게
export const SCENE_AT = new Map();                 // 장면 id → 마지막으로 나온 경기 번호
let SCENE_NO = 0;                           // prepareMatch마다 1씩 (같은 세션 안에서만)
export const sceneNo = () => SCENE_NO;       // 다른 모듈에서 지금 값을 읽을 때 (let을 import하면 값이 그때 복사되므로)
export const sceneNext = () => ++SCENE_NO;   // prepareMatch가 경기마다 부름
const dryK = id => { const n = sceneNo() - (SCENE_AT.get(id) ?? 0); return n >= 18 ? 10 : n >= 10 ? 4 : n >= 5 ? 1.6 : 1; };
export function pickFresh(key, arr) { const last = LAST_TXT.get(key), c = arr.length > 1 ? arr.filter(t => t !== last) : arr, t = pick(c.length ? c : arr); LAST_TXT.set(key, t); return t; }
export function recentOf(state) {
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
export function sceneDist(m, s) {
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
export function channelOf(S, M, holder) {
  const fw = S.P.filter(p => p.team === "them" && p.pos === "FW" && p !== holder && p.ri).sort((a, b) => Math.hypot(a.x - M.x, a.y - M.y) - Math.hypot(b.x - M.x, b.y - M.y))[0];
  if (!fw || Math.hypot(fw.x - M.x, fw.y - M.y) > 14) return null;
  const sg = (M.y + fw.y) / 2 < 34 ? -1 : 1, P = [4.2, 34 + sg * 22];
  const dMe = Math.hypot(M.x - P[0], M.y - P[1]), dFw = Math.hypot(fw.x - P[0], fw.y - P[1]);
  if (dMe > 34 || dMe > dFw - 1.5) return null;
  return { fw, P, sg, dMe };
}
const s_boxTurn = sc => sc?.tight != null && sc.at?.[0]?.[0] >= 89 && sc.from === "pass";        // 박스 안에서 등지고 받는 장면 (fw_box_turn)
// 현대 축구 장면 (2026-10-23): 장면 문장이 말하는 모양이 경기장에 실제로 있을 때만
export const ri = (S, team, f) => S.P.filter(p => p.team === team && p.ri && p.pos !== "GK" && f(p));
export function newSceneOk(ctx, sc, S, m) {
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
export const holderOk = (ctx, s, S, m) => { const sc = SCENES[s.id];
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
export function wantSituation(state, m) {
  const pool = SITUATIONS.filter(s => canSit(state, m, s)).map(s => [s, sitWeight(m, s)]);
  m._wants = (m._wants || 0) + 1;
  if (m._wants <= 2) {                        // 경기 앞두 장면 차례: 오래 못 나온 장면부터 (한 번도 안 나오는 장면이 없게, §93)
    const dry = pool.filter(([s]) => sceneNo() - (SCENE_AT.get(s.id) ?? 0) >= 8);
    if (dry.length && chance(m._wants === 1 ? 1 : 0.65)) return weighted(dry.map(([s, w]) => [s, w * 2]));
  }
  return pool.length ? weighted(pool) : null;
}
const CHANCE_LEAD = 4, CHANCE_PULL = 0.6, CHANCE_DFREB = 0.2, CHANCE_DFCORNER = 0.25;   // 수비수의 우리 코너킥은 따로(dfCorner) 있으므로 앞당기지 않음
export { CHANCE_LEAD, CHANCE_PULL, CHANCE_DFREB, CHANCE_DFCORNER };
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
export function pickSituation(state, m, ctx, only = null) {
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
export function wantFits(m, want, ctx) {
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
export function wantWhy(m, want, ctx) {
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
export function wantPatience(m, want, ctx) {
  if (want.cat.includes(":")) return 6;
  const pt = SCENES[want.sit.id]?.patience; if (pt) return pt;                      // 경기장 모양이 드물게 생기는 장면은 조금 더 기다림 (data/scenes.js patience)
  // 미드필더는 장면 종류가 많고 자리 조건이 있으므로 기다리지 않고 지금 상황에 맞는 장면으로 (선택 상황이 많아지게). 상대 공 장면으로만 조금 기다림
  if (m.myPos === "MF") return (want.sit.poss || "us") === ctx.poss ? 2 : (want.sit.poss || "us") === "us" ? 5 : 1;
  if ((want.sit.poss || "us") === ctx.poss) return m.myPos === "FW" ? 4 : 3;      // 공격수는 장면 모양(측면 깊은 곳 동료·크로스)이 드물게 생기므로 조금 더
  return 4.5;
}
// 세트피스 장면을 기다리는데 오래 안 나오면, 그럴듯한 순간에 경기장에서 만들어 줌 (코너킥, 박스 앞 반칙, 스로인…)
export function makeSetPiece(m, want) {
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

export const NOBODY = { name: "" };                                   // pickOnly에 넣으면 아무도 공을 줍지 않음 (장면 연출 중)
export const nearestP = (S, team, pt, f = () => true) => {
  let best = null, bd = 1e9;
  for (const p of S.P) if (p.team === team && f(p)) { const d = Math.hypot(p.x - pt.x, p.y - pt.y); if (d < bd) { bd = d; best = p; } }
  return best;
};
// 빼앗자마자 이어지는 장면: 미드필더는 역습 판단, 수비수는 길게·몰고 나가기·공격수에게 한 번에 중 하나 (같은 장면만 되풀이되지 않게)
const DF_CHAIN = [["df_long_assist", 0.4], ["df_carry_out", 0.35], ["df_launch", 0.25]];
export const chainFor = m => m.myPos === "MF" ? "mf_counter_launch" : weighted(DF_CHAIN.map(([id, w]) => [id, w * 0.3 ** (m.seen?.[id] || 0)]));

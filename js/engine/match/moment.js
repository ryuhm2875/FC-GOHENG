// 내 순간 연출 시작
// 경기 해설·장면 선택(match.js)에서 역할별로 나눈 모듈
import { TO_ME } from "../../../data/match.js";
import { range, pick, clamp } from "../../rng.js";
import { SCENES } from "../../../data/scenes.js";
import { stageStart, meOf, gkOf, passTo, kickLoose } from "../sim.js";
import { staffOf, fill } from "./base.js";
import { mateName, oppName, SP } from "./narrate.js";
import { selfBylineOk, SCENE_AT, channelOf, ri, NOBODY, nearestP, sceneNo } from "./situation.js";

// 장면 시작: 이름은 경기장에 실제로 있는 선수로, 자리는 장면 연출 값(data/scenes.js)으로 잠깐 다듬음
export function startMoment(state, m, sit, ctx, lines, ts) {
  const S = m.sim, M = meOf(S);
  // §99 공이 경기장 밖으로 나가는 중이면 자리가 정해진 장면은 건너뜀
  // (연출 동안 공이 골라인·터치라인 밖으로 나가 코너로 돌아와, 장면 문장이 말하는 자리와 공 자리가 어긋나던 것)
  const scM = SCENES[sit.id] || {}, fl0 = S.ball.fl;
  if ((scM.at || scM.tight != null) && fl0 && (fl0.x1 >= 105 || fl0.x1 <= 0 || fl0.y1 <= 0 || fl0.y1 >= 68)) return;
  const poss = sit.poss || "us";
  if (sit.once) m.used[sit.id] = true;
  (m.seen ||= {})[sit.id] = (m.seen[sit.id] || 0) + 1;
  SCENE_AT.set(sit.id, sceneNo());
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

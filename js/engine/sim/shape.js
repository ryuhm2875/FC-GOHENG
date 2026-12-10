// 포메이션·자리 잡기·선수 이동
// 경기장 시뮬레이션(sim.js)에서 역할별로 나눈 모듈
import { clamp } from "../../rng.js";
import { DT, FORMS, BLOCK, JOG, RUN, SPRINT, legDrop, PACE_MAXV, freePlay, other, dirOf, ox, oy, hyp, emit, ROLE_LIST, RI, FAF, FDF, formOf, deepFw2, deepFw, isBack } from "./base.js";

const SH = { us: new Float64Array(22), them: new Float64Array(22) };
// 그 팀 기준 좌표로 역할마다 설 자리 (out[ri*2], out[ri*2+1])
function shape(S, team) {
  const out = SH[team];
  const att = S.poss === team;
  const bx = ox(team, S.ball.x), by = oy(team, S.ball.y);
  const st = S.style[team] || {};
  let line, W, cy;
  if (att) { line = clamp(bx - 31, 12, 58); W = st.wide || st.cross ? 33 : st.keep ? 31 : 29;   // 측면형은 넓게, 점유형은 조금 넓게 (패스 길을 많이)
      cy = 34 + (by - 34) * 0.2; }   // wide: 감독 지시 "넓게 벌려라"   // §147 0.15 → 0.2: 공격 팀도 공 쪽으로 조금 더 모임
  else {
    const B = BLOCK[S.block[team]] || BLOCK.mid;
    line = clamp(bx - B[0], B[1], Math.min(B[2], Math.max(B[1], bx - 4)));
    const pr = st.press || S.t < S.surge[team];
    W = S.dw * (st.compact ? 0.88 : S.block[team] === "deep" ? 0.9 : pr ? 0.95 : 1);   // 역습형은 가운데를 잠그고, 압박형은 공 쪽으로 좁힘
    cy = clamp(34 + (by - 34) * 0.85, 16, 52);   // §147 0.55 → 0.85: 수비 블록 전체가 공 쪽으로 더 쏠림 (실제 경기처럼 반대편을 비우고 공 쪽을 두껍게)
    W *= 1 - 0.1 * clamp((Math.abs(by - 34) - 8) / 18, 0, 1);     // 공이 측면이면 수비 폭도 조금 좁혀 공 쪽에 모임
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
export function offLine(S, att) {
  let a = -1, b = -1;
  for (const p of S.P) { if (p.team === att) continue; const x = ox(att, p.x); if (x > a) { b = a; a = x; } else if (x > b) b = x; }
  return Math.max(b, ox(att, S.ball.x), 52.5);
}

export function targets(S) {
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
    // §147 완급: 공에서 먼 선수는 걷듯이 자리를 맞춤 (24m부터 줄어 40m 넘으면 조깅의 55%, 자기 자리에서 8~16m 벗어나면 다시 조깅). 뛰는 이유가 있는 선수(침투·오버래핑·전환·압박)는 뒤에서 다시 정함
    if (p.v === JOG && p.ri && S.phase === "play") { const db = hyp(p.x - S.ball.x, p.y - S.ball.y), dt2 = hyp(p.tx - p.x, p.ty - p.y); if (db > 24) p.v = JOG * (1 - 0.45 * Math.min(1, (db - 24) / 16) * clamp((16 - dt2) / 8, 0, 1)); }   // 자리에서 8m 넘게 벗어나면 점점 다시 조깅 속도로 (팀이 한 덩어리로 올라가고 내려가게)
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
export function movePlayers(S) {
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

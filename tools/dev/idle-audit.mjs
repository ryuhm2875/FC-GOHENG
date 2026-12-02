// 공 근처에서 가만히 있는 선수 점검 (§114). 엔진만 돌림(화면 없이)
// node tools/dev/idle-audit.mjs [경기 수]
//  · 흘러 있는 공: 공에서 8m 안 가장 가까운 선수가 1초 넘게 공 쪽으로 안 움직임(목표가 공에서 4m 밖, 속도 1.5m/s 밑)
//  · 상대가 공을 가짐: 수비 중 가장 가까운 선수가 6m 안인데 1초 넘게 다가가지 않음
//  · 흘러 있는 공이 3초 넘게 아무도 안 잡음
const R = new URL("../../", import.meta.url).href;
const { setSeed } = await import(R + "js/rng.js");
const { rollPlayer, newGame } = await import(R + "js/state.js");
const { beginWeek, endWeek } = await import(R + "js/engine/week.js");
const { prepareMatch, next, resolve, autoChoice, finishMatch } = await import(R + "js/engine/match.js");
const N = +process.argv[2] || 30, SHOW = +(process.env.SHOW || 6);
const cnt = {}, ex = {}, hyp = Math.hypot;
const bad = (k, m) => { cnt[k] = (cnt[k] || 0) + 1; (ex[k] ||= []).length < SHOW && ex[k].push(m); };
let games = 0, secs = 0, looseSec = 0;
for (let k = 0; k < N; k++) {
  const seed = 70000 + k; setSeed(seed);
  const pos = ["FW", "MF", "DF"][k % 3];
  const s = newGame(rollPlayer({ name: "테스트", face: "face_01", position: pos, foot: "R", growthType: "steady" }));
  for (const g of ["tech", "phys", "mental"]) for (const q in s.player.stats[g]) s.player.stats[g][q] = 70;
  s.relations.coach = 95;
  let ctx; for (let i = 0; i < 60; i++) { ctx = beginWeek(s); if (ctx.fx) break; endWeek(s, ctx, null); }
  if (!ctx.fx) continue;
  const m = prepareMatch(s, ctx.info, ctx.fx); games++;
  const S = m.sim; let lastT = null, prev = new Map(), idleL = new Map(), idleH = new Map(), looseFor = 0;
  S.onTick = S2 => {
    const t = S2.t, dt = lastT == null ? 0 : t - lastT; lastT = t;
    if (!(dt > 0 && dt < 0.5)) { prev = new Map(S2.P.map(p => [p, [p.x, p.y]])); return; }
    const vel = p => { const q = prev.get(p); return q ? hyp(p.x - q[0], p.y - q[1]) / dt : 0; };
    const flags = (S2.stage ? "stage " : "") + (S2.scur ? "scur " : "") + (S2.script?.length ? "script " : "") + (S2.bias ? "bias " : "") + (S2.phase !== "play" ? S2.phase : "");
    if (S2.phase === "play") secs += dt;
    const b = S2.ball, H = S2.holder;
    if (S2.phase === "play" && !H && !b.fl) {
      looseSec += dt; looseFor += dt;
      const near = S2.P.filter(p => p.ri && !(p.stun > 0)).sort((a, c) => hyp(a.x - b.x, a.y - b.y) - hyp(c.x - b.x, c.y - b.y))[0];
      if (near && hyp(near.x - b.x, near.y - b.y) < 8) {
        const idle = hyp(near.tx - b.x, near.ty - b.y) > 4 && vel(near) < 1.5;
        const v = idle ? (idleL.get(near) || 0) + dt : 0; idleL.set(near, v);
        if (idle && v > 1 && v - dt <= 1) bad("흘러 있는 공 옆에 가만히 " + (flags || "(평소)"), `시드${seed} ${t.toFixed(1)}s ${near.team} ${near.pos} 거리 ${hyp(near.x - b.x, near.y - b.y).toFixed(1)} ov=${near.ov?.kind || ""} roll=${!!b.roll}`);
      }
      if (looseFor > 3 && looseFor - dt <= 3) bad("흘러 있는 공 3초 넘게 방치 " + (flags || "(평소)"), `시드${seed} ${t.toFixed(1)}s 공 ${b.x.toFixed(0)},${b.y.toFixed(0)}`);
    } else looseFor = 0;
    if (S2.phase === "play" && H && !b.fl) {
      const D = S2.P.filter(p => p.team !== H.team && p.ri && p.pos !== "GK" && !(p.stun > 0)).sort((a, c) => hyp(a.x - H.x, a.y - H.y) - hyp(c.x - H.x, c.y - H.y));
      const d0 = D[0];
      if (d0) {
        const d = hyp(d0.x - H.x, d0.y - H.y), idle = d < 6 && d > 2.2 && hyp(d0.tx - H.x, d0.ty - H.y) > d - 0.5 && vel(d0) < 1.2;
        const v = idle ? (idleH.get(d0) || 0) + dt : 0; idleH.set(d0, v);
        if (idle && v > 1 && v - dt <= 1) bad("공 가진 상대 옆에서 안 다가감 " + (flags || "(평소)"), `시드${seed} ${t.toFixed(1)}s ${d0.team} ${d0.pos} 거리 ${d.toFixed(1)} press=${!!d0.press} ov=${d0.ov?.kind || ""}`);
      }
    }
    prev = new Map(S2.P.map(p => [p, [p.x, p.y]]));
  };
  let guard = 0;
  while (!m.done && guard++ < 5000) { if (m.pending) { resolve(s, m, autoChoice(m)); continue; } next(s, m); }
  finishMatch(s, m);
}
console.log(`경기 ${games}, 경기 진행 ${(secs / 60).toFixed(0)}분, 흘러 있는 공 ${(looseSec / 60).toFixed(1)}분`);
for (const k of Object.keys(cnt).sort()) { console.log(`■ ${k}: ${cnt[k]}건 (경기당 ${(cnt[k] / games).toFixed(2)})`); for (const e of ex[k]) console.log("   " + e); }

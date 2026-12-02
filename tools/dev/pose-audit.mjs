// 위에서 본 선수의 몸 방향 점검 (§112). 먼저 python3 -m http.server 8765
// node tools/dev/pose-audit.mjs [경기 수=3]   실제 경기 화면을 돌리며 매 프레임 몸 방향·모드를 기록해 이상한 장면을 셈
//  · 빠른 뒷걸음: 초속 (선수 문턱+1.2)m 넘게 뛰는데 몸이 이동 방향과 120도 넘게 어긋난 채 0.3초 넘게 → 0이어야 함
//  · 모드 깜빡임: 공 쪽↔달리는 쪽이 0.4초 안에 되돌아감
//  · 도는 속도: 프레임 사이 각속도 최대(초당 도). 순간이동(진영 교체) 프레임은 뺌
//  · 공 가진 선수가 이동 방향과 90도 넘게 어긋난 채 0.3초 넘게
import { createRequire } from "module";
const require = createRequire(process.env.PW_ROOT || "/usr/lib/node_modules/");
const { chromium, devices } = require("playwright");
const NMATCH = +(process.argv[2] || 3);
const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices["iPhone 13"], serviceWorkers: "block" });
const page = await ctx.newPage(); const errs = [];
page.on("pageerror", e => errs.push("pageerror: " + e.message));
await page.addInitScript(() => localStorage.setItem("gfc_gate", "2edu84"));
await page.goto("http://localhost:8765/index.html?dev" + (process.env.NAIVE ? "&naive" : ""));
await page.waitForFunction(() => window.gfc);
await page.evaluate(async () => {
  const { rollPlayer } = await import("/js/state.js");
  gfc.settings.minigame = false; gfc.settings.timing = false;
  gfc.startGame(rollPlayer({ name: "김민준", face: "face_02", position: "DF", foot: "R", growthType: "steady" }));
  gfc.state.relations.coach = 90; for (const g of ["tech", "phys", "mental"]) for (const q in gfc.state.player.stats[g]) gfc.state.player.stats[g][q] = 85;
  window.__poseFast = true;
  // 기록기: 경기장(window.__pitch)이 바뀔 때마다 새로 붙음
  const R = window.__pose = { n: 0, frames: 0, fastBack: 0, fastBackEv: 0, flick: 0, wobble: 0, duel: 0, duelE: 0, duelS: 0, duelFar: 0, wk: {}, switches: 0, maxTurn: 0, turnHist: [0, 0, 0, 0], holdOff: 0, back: 0, side: 0, moving: 0, modeBallMoving: 0, simSec: 0, pitches: 0, worst: [] };
  let cur = null, lastT = -1, prev = null, since = null;
  const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
  function tick() {
    const P = window.__pitch;
    if (P && P !== cur) { cur = P; lastT = -1; prev = null; R.pitches++; if (window.__poseFast) P.setSpeed("fast"); }
    if (P && P._fig) {
      const F = P._fig, t = P.clock(), N = F.players.length;
      if (t > lastT + 1e-6) {
        const dt = lastT < 0 ? 0 : t - lastT;
        if (prev && dt > 0 && dt < 0.3) {
          R.frames++; R.simSec += dt;
          const hk = Math.round(P._state.buf[P._state.i]?.[4 + N * 2] ?? -1);
          for (let k = 0; k < N; k++) {
            const tele = Math.abs(F.LX[k] - prev.LX[k]) > 5 || Math.abs(F.LY[k] - prev.LY[k]) > 5;
            if (tele) continue;
            // 공 다툼 거리: 엔진에서 공 가진 선수와 2.6m 안인 상대가 화면에선 얼마나 떨어져 보이나
            if (hk >= 0 && k !== hk && F.players[k].team !== F.players[hk].team) {
              const de = Math.hypot(F.PX[k] - F.PX[hk], F.PY[k] - F.PY[hk]);
              if (de < 2.6) { const ds = Math.hypot(F.LX[k] - F.LX[hk], F.LY[k] - F.LY[hk]); R.duel++; R.duelE += de; R.duelS += ds; if (ds > 3.5) R.duelFar++; }
            }
            const w = Math.abs(wrap(F.ANG[k] - prev.ANG[k])) / dt * 57.3;
            R.maxTurn = Math.max(R.maxTurn, w); R.turnHist[w < 300 ? 0 : w < 600 ? 1 : w < 900 ? 2 : 3]++;
            const sp = Math.hypot(F.FVX[k], F.FVY[k]), rel = Math.abs(wrap(Math.atan2(F.FVY[k], F.FVX[k]) - F.ANG[k]));
            if (sp > 0.9) { R.moving++; if (rel > 2.0) R.back++; else if (rel > 1.0) R.side++; if (F.MODE[k]) R.modeBallMoving++; }
            // 빠른 뒷걸음 (0.3초 넘게 이어질 때만 셈)
            const fb = sp > F.BACK[k] + 1.2 && rel > 2.1;
            since[k].fb = fb ? since[k].fb + dt : 0;
            if (fb && since[k].fb > 0.3 && since[k].fb - dt <= 0.3) { R.fastBackEv++; if (R.worst.length < 6) R.worst.push(`${F.players[k].team} ${F.players[k].pos} sp ${sp.toFixed(1)} rel ${(rel * 57.3).toFixed(0)}`); }
            if (fb) R.fastBack++;
            const ho = k === hk && sp > 1.5 && rel > 1.57;
            since[k].ho = ho ? since[k].ho + dt : 0; if (ho && since[k].ho > 0.3 && since[k].ho - dt <= 0.3) R.holdOff++;
            // 들썩임: 한쪽으로 40도 넘게 돌았다가 0.6초 안에 반대로 40도 넘게
            const d = wrap(F.ANG[k] - prev.ANG[k]), W = since[k];
            if (Math.sign(d) === W.dir || !W.dir) { W.acc += Math.abs(d); W.dir = Math.sign(d) || W.dir; if (W.acc > 0.7) W.big = t; }
            else { if (W.big > t - 0.6 && W.acc > 0.7 && W.lastBig > t - 0.6) { R.wobble++; const key = (t - since[k].sw < 0.8 ? "모드" : "이동") + (F.MODE[k] ? "공" : "달"); R.wk[key] = (R.wk[key] || 0) + 1; } if (W.acc > 0.7) W.lastBig = t; W.dir = Math.sign(d); W.acc = Math.abs(d); }
            if (F.MODE[k] !== prev.MODE[k]) { R.switches++; if (t - since[k].sw < 0.4) R.flick++; since[k].sw = t; }
          }
        }
        if (!since || since.length !== N) since = Array.from({ length: N }, () => ({ fb: 0, ho: 0, sw: -9, dir: 0, acc: 0, big: -9, lastBig: -9 }));
        prev = { ANG: F.ANG.slice(), MODE: F.MODE.slice(), LX: F.LX.slice(), LY: F.LY.slice() }; lastT = t;
      }
    }
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
});
let matches = 0, inMatch = false, shots = 0; const t0 = Date.now();
while (Date.now() - t0 < +(process.env.LIMIT || 420000) && matches < NMATCH) {
  const st = await page.evaluate(() => ({ view: gfc.view }));
  if (st.view === "match" && !inMatch) inMatch = true;
  if (st.view !== "match" && inMatch) { inMatch = false; matches++; }
  await page.evaluate(() => {
    const q = s => document.querySelector(s);
    for (const s of ["#modal-root [data-skip]", "#modal-root .meeting [data-k]", "#modal-root [data-ok]", "#modal-root .vn-choice[data-i]", "#modal-root [data-n]", "#modal-root [data-id]", "#modal-root [data-close]", "#modal-root .btn-kit"]) { const b = q(s + ":not([disabled])"); if (b) { b.click(); return; } }
    for (const s of ["[data-start]", "[data-done]", "[data-second]", ".mo-btn[data-c]", "[data-h]", "[data-tac]"]) { const b = q(s); if (b) { b.click(); return; } }
    if (gfc.view !== "match") { const s = gfc.state; for (const k of ["wd1", "wd2", "we"]) s.plan[k] = s.plan[k] || (s.player.condition.fatigue > 60 ? "sleep" : "defend"); gfc.render(); gfc.advance(); }
  });
  if (process.env.SHOT && shots < 3) {
    const n = await page.evaluate(() => { const P = window.__pitch; if (!P?._fig || gfc.view !== "match" || document.querySelector(".mo-btn[data-c], #modal-root .backdrop")) return 0; const F = P._fig; let c = 0; for (let k = 0; k < F.players.length; k++) { const sp = Math.hypot(F.FVX[k], F.FVY[k]), rel = Math.abs(Math.atan2(Math.sin(Math.atan2(F.FVY[k], F.FVX[k]) - F.ANG[k]), Math.cos(Math.atan2(F.FVY[k], F.FVX[k]) - F.ANG[k]))); if (sp > 1.5 && rel > 2.0) c++; } return c; });
    if (n >= 3) { await page.evaluate(() => window.__pitch.setSpeed("normal")); await page.waitForTimeout(150); await page.locator("#pitch").screenshot({ path: `/tmp/pose-back${++shots}.png` }); await page.evaluate(() => window.__pitch.setSpeed("fast")); }
  }
  await page.waitForTimeout(400);
  if (process.env.DBG && Math.random() < 0.05) console.log(await page.evaluate(() => `${gfc.view} turn ${gfc.state?.calendar.turn} pitch ${!!window.__pitch} modal ${document.querySelector("#modal-root")?.innerText.slice(0, 60).replace(/\n/g, " ")}`));
}
const R = await page.evaluate(() => window.__pose); console.log(JSON.stringify(await page.evaluate(() => window.__pitch?._fig?.DBG)));
const pc = v => (100 * v / Math.max(1, R.moving)).toFixed(1) + "%";
console.log(`경기장 ${R.pitches}개, 경기 시간 ${(R.simSec / 60).toFixed(1)}분, 프레임 ${R.frames}`);
console.log(`움직이는 선수 중: 뒷걸음 ${pc(R.back)} · 옆걸음 ${pc(R.side)} · 공 보며 이동 ${pc(R.modeBallMoving)}`);
console.log(`빠른 뒷걸음(0.3초+) ${R.fastBackEv}번 ${R.worst.join(" / ")}`);
console.log(`공 가진 선수가 옆·뒤를 보고 달림(0.3초+) ${R.holdOff}번`);
console.log(`모드 바뀜 ${R.switches}번 (분당 선수 1명 ${(R.switches / Math.max(1e-6, R.simSec / 60) / 22).toFixed(2)}), 0.4초 안에 되돌아감 ${R.flick}번`);
console.log(`몸 들썩임(40도 넘게 갔다가 0.6초 안에 되돌아옴) ${R.wobble}번 ${JSON.stringify(R.wk)} (분당 ${(R.wobble / Math.max(1e-6, R.simSec / 60)).toFixed(1)})`);
console.log(`공 다툼(엔진 2.6m 안) ${R.duel}프레임: 엔진 평균 ${(R.duelE / Math.max(1, R.duel)).toFixed(2)}m → 화면 ${(R.duelS / Math.max(1, R.duel)).toFixed(2)}m, 화면에서 3.5m 넘게 떨어져 보임 ${(100 * R.duelFar / Math.max(1, R.duel)).toFixed(0)}%`);
console.log(`도는 속도 최대 ${R.maxTurn.toFixed(0)}도/초, 분포(<300/<600/<900/그 이상) ${R.turnHist.join(" / ")}`);
console.log(errs.length ? errs.join("\n") : "no errors");
await browser.close();

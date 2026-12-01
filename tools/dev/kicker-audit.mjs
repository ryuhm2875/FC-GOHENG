// 세트피스 전담 키커·전술 발언권 점검 (§106·§107)
// node tools/dev/kicker-audit.mjs [판수] [FW|MF|DF|all]
// 보는 것
//  1) 전담 키커가 켜진 경기에서 우리 코너킥·프리킥·PK를 내가 실제로 차는 비율
//  2) 재시작할 때 차는 선수가 공 자리에 있었는지 (멀리서 공이 순간이동하지 않았는지)
//  3) 전·후반 베이스 전술별 득점·실점·슈팅 (밸런스가 ±5~8% 안에서 움직이는지)
//  4) 베이스 전술이 경기 중 15초 지시가 끝난 뒤에도 살아 있는지, autoPlay가 무한 루프에 빠지지 않는지
import { setSeed } from "../../js/rng.js";
import { rollPlayer, newGame } from "../../js/state.js";
import { beginWeek, endWeek } from "../../js/engine/week.js";
import { prepareMatch, next, resolve, autoChoice, autoPlay, setBaseTactic, tacticsVoice, finishMatch } from "../../js/engine/match.js";

const N = +process.argv[2] || 40, which = process.argv[3] || "all";
const SET = { corner: 0, fk: 0, pk: 0 };
const FREE = { corner: 0, fk: 0, pk: 0 };         // 전담이 아닐 때 (같은 선수가 우연히 찬 경우 포함)
const far = { corner: [], fk: [], pk: [] };        // 차기 직전 차는 선수와 공 자리 거리
let unfinished = 0, baseLost = 0, voiceOn = 0, voiceOff = 0;

function makeState(k) {
  const pos = which === "all" ? ["FW", "MF", "DF"][k % 3] : which;
  setSeed(31000 + k);
  const s = newGame(rollPlayer({ name: "테스트", face: "face_01", position: pos, foot: "R", growthType: "steady" }));
  const lv = 68 + (k % 4) * 4;
  for (const g of ["tech", "phys", "mental"]) for (const q in s.player.stats[g]) s.player.stats[g][q] = lv;
  s.relations.coach = 80;
  let ctx; for (let i = 0; i < 60; i++) { ctx = beginWeek(s); if (ctx.fx) break; endWeek(s, ctx, null); }
  return ctx?.fx ? { s, ctx } : null;
}

// ── 1·2: 전담 키커 ───────────────────────────────
for (let k = 0; k < N; k++) {
  const made = makeState(k);
  if (!made) continue;
  const { s, ctx } = made;
  s.flags.kicker = { corner: true, fk: true, pk: true };
  const m = prepareMatch(s, ctx.info, ctx.fx);
  if (m.status !== "start") continue;
  m.record = true;
  const seenSetup = { corner: false, fk: false, pk: false };
  let last = null;
  m.sim.onTick = S => {
    if (S.restart && S.restart.ready && S.restart.taker && S.restart.spot) {
      const T = S.restart.taker;
      last = { kind: S.restart.kind, team: S.restart.team, d: Math.hypot(T.x - S.restart.spot[0], T.y - S.restart.spot[1]), me: !!T.me };
    } else if (!S.restart && last) {
      if (last.team === "us" && far[last.kind]) {
        far[last.kind].push(last.d);
        if (last.me) SET[last.kind]++; else FREE[last.kind]++;
      }
      last = null;
    }
  };
  let guard = 0;
  while (!m.done && guard++ < 5000) { if (m.pending) resolve(s, m, autoChoice(m)); else next(s, m); }
  if (!m.done) unfinished++;
  for (const e of m.sim.ev) if (e.type === "setup" && e.me && seenSetup[e.kind] !== undefined) seenSetup[e.kind] = true;
}
const pct = (a, b) => b ? `${(a / b * 100).toFixed(0)}%` : "–";
const line = (k, name) => {
  const arr = far[k], n = arr.length, mine = SET[k], sorted = arr.slice().sort((a, b) => a - b);
  const p90 = sorted.length ? sorted[Math.floor(sorted.length * 0.9)] : 0;
  console.log(`${name.padEnd(6)} 우리 ${String(n).padStart(4)}회 · 내가 참 ${String(mine).padStart(4)}회 (${pct(mine, n)}) · 차기 직전 공과 거리 평균 ${(arr.reduce((a, b) => a + b, 0) / Math.max(1, n)).toFixed(1)}m, 90% ${p90.toFixed(1)}m, 4m 넘음 ${arr.filter(d => d > 4).length}회`);
};
console.log(`■ 전담 키커 (선발 ${N}판, flags.kicker 전부 켬)`);
line("corner", "코너킥"); line("fk", "프리킥"); line("pk", "PK");
if (unfinished) console.log(`⚠ 끝나지 않은 경기 ${unfinished}`);

// ── 3·4: 전·후반 베이스 전술 ────────────────────────
const TAC = ["off", "steady", "press", "compact", "wide"];
const res = {};
for (let k = 0; k < N; k++) {
  const made = makeState(k);
  if (!made) continue;
  const { s, ctx } = made;
  const m0 = prepareMatch(s, ctx.info, ctx.fx);
  if (m0.status !== "start") continue;
  if (tacticsVoice(s)) voiceOn++; else voiceOff++;
  for (const kk of TAC) {
    setSeed(90000 + k);
    const s2 = structuredClone(s);                   // 같은 경기를 전술만 바꿔 되풀이
    const m = prepareMatch(s2, ctx.info, ctx.fx);
    if (m.status !== "start") continue;
    if (kk !== "off") setBaseTactic(s2, m, kk, { auto: true });
    else m.baseTacticKey = "off";                  // 전술 없음: autoPlay의 자동 선택도 끔
    autoPlay(s2, m);
    if (!m.done) unfinished++;
    const r = (res[kk] ||= { gf: 0, ga: 0, shots: 0, on: 0, corn: 0, n: 0 });
    r.gf += m.score[0]; r.ga += m.score[1]; r.shots += m.stats.us.shots; r.on += m.stats.us.on; r.corn += m.stats.us.corners; r.n++;
    // 하프타임 15초 지시(htOrder)가 끝난 뒤에도 베이스가 살아 있는지: 후반 중반에 확인
    if (kk !== "off" && m.baseTactic && m.sim.style.us) {
      const want = { press: "press", compact: "compact", wide: "cross" }[kk];
      if (want && !m.sim.style.us[want]) baseLost++;
    }
  }
}
console.log(`\n■ 베이스 전술별 (같은 상대·같은 시드로 되풀이)`);
const base = res.off || { gf: 1, ga: 1, shots: 1, on: 1, corn: 1 };
for (const kk of ["off", "steady", "press", "compact", "wide"]) {
  const r = res[kk]; if (!r) continue;
  const d = (a, b) => `${a >= b ? "+" : ""}${((a / b - 1) * 100).toFixed(1)}%`;
  console.log(`${(kk === "off" ? "전술 없음" : kk).padEnd(8)} ${String(r.n).padStart(3)}경기 득점 ${(r.gf / r.n).toFixed(2)}(${kk === "off" ? "기준" : d(r.gf / r.n, base.gf / base.n)}) 실점 ${(r.ga / r.n).toFixed(2)}(${kk === "off" ? "기준" : d(r.ga / r.n, base.ga / base.n)}) 슈팅 ${(r.shots / r.n).toFixed(1)} 유효 ${(r.on / r.n).toFixed(1)} 코너 ${(r.corn / r.n).toFixed(1)}`);
}
console.log(`\n발언권 있는 판 ${voiceOn}, 없는 판 ${voiceOff}${baseLost ? ` · ⚠ 끝난 뒤 베이스가 사라진 경기 ${baseLost}` : " · 베이스 전술 유지 확인"}${unfinished ? ` · ⚠ 끝나지 않은 경기 ${unfinished}` : " · autoPlay 무한 루프 없음"}`);

// ── 5: 전술을 고르면 중계에 한 줄이 남는지, 하프타임엔 감독 지시 대신 내 건의를 따르는지 ──
const lineOf = [];
for (let k = 0; k < 6; k++) {
  const made = makeState(k); if (!made) continue;
  const { s, ctx } = made;
  const m = prepareMatch(s, ctx.info, ctx.fx);
  if (m.status !== "start") continue;
  setBaseTactic(s, m, "press", { auto: true });
  let kind = "line", guard = 0;
  while (kind !== "ht" && guard++ < 400) { const r = next(s, m); kind = r.kind; if (kind === "moment") resolve(s, m, autoChoice(m)); }
  const pre = m.feed.some(l => l.t === "오늘은 앞에서부터 압박해 몰아치기로 했다.");
  const hadOrder = !!m.htOrder;
  setBaseTactic(s, m, "push");                       // 하프타임 화면에서 내가 고른 것과 같은 자리
  const orderCleared = !m.htOrder;
  guard = 0; let k2 = "line";
  while (k2 !== "ft" && guard++ < 800) { const r = next(s, m); k2 = r.kind; if (k2 === "moment") resolve(s, m, autoChoice(m)); }
  const ht = m.feed.some(l => l.t === "후반은 라인을 올려 총공세로 간다.");
  const wrong = m.feed.some(l => Object.values({ up: "후반엔 처음부터 앞으로 올라서기로 했다.", high: "후반엔 수비 라인부터 한 칸 끌어올리기로 했다.", behind: "후반엔 뺏으면 바로 뒷공간을 노리기로 했다.", calm: "후반엔 서두르지 않고 공을 돌리기로 했다.", wide: "후반엔 측면을 넓게 쓰기로 했다.", compact: "후반엔 미드필더들 간격부터 좁히기로 했다." }).includes(l.t));
  lineOf.push({ pre, ht, orderCleared, hadOrder, wrong });
}
const okAll = f => lineOf.length && lineOf.every(f) ? "✓" : "⚠";
console.log(`\n■ 전술 중계 한 줄 (${lineOf.length}경기): 경기 전 한 줄 ${okAll(x => x.pre)} · 하프타임 내 건의 한 줄 ${okAll(x => x.ht)} · 감독 지시 비움 ${okAll(x => x.orderCleared)} (원래 감독 지시가 있던 경기 ${lineOf.filter(x => x.hadOrder).length}) · 엇갈린 문장 없음 ${okAll(x => !x.wrong)}`);

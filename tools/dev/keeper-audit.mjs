// 골키퍼 성향·슈팅 결과 점검 (§132): node tools/dev/keeper-audit.mjs [판 수]   CAL=gkStyle:0,shotVar:0 (끄고 비교)
// ① 성향마다 실제로 맞은 슈팅에서 '골 확률 배율'의 평균 (sim.js GK_STYLE의 base를 1로 맞추는 데 씀) ② 결과 비율(골·선방·막힘·골대·빗나감)과
// 선방 종류·빗나간 모양 ③ 성향별 실점률 ④ 슈팅에서 나온 코너킥·골킥 수 (세트피스가 늘거나 줄지 않았는지)
import { setSeed, pick } from "../../js/rng.js";
import { rollPlayer, newGame } from "../../js/state.js";
import { runWeek, slotLocked, chooseNumber, numberChoices, actionAllowed } from "../../js/engine/week.js";
import { ACTIONS } from "../../data/actions.js";
import { chooseEvent, findEvent, reqOk } from "../../js/engine/events.js";
import { schoolOptions, chooseSchool, detailOptions, chooseDetail } from "../../js/engine/career.js";
import { DEV, CAL } from "../../js/engine/match.js";
import { GK_STYLE } from "../../js/engine/sim.js";

const N = +process.argv[2] || 6;
if (process.env.CAL) for (const kv of process.env.CAL.split(",")) { const [k, v] = kv.split(":"); CAL[k] = +v; }
const inc = (o, k, n = 1) => (o[k] = (o[k] || 0) + n);
const raw = (style, f) => { const g = GK_STYLE[style]; let k = 1; for (const key of ["oneOn", "close", "head", "long", "chip", "fk"]) if (f[key] && g?.[key]) k *= g[key]; return k; };
const sty = {}, res = {}, det = {}, rs = {};
let games = 0, shots = 0, goals = 0;
DEV.onFinish = (m) => {
  const S = m.sim; if (!S) return; games++;
  const st = m.gkStyle || {};
  let oneOn = {};
  for (const e of S.ev) {
    if (e.type === "gkOut") oneOn[e.by] = e.t;
    if (e.type === "shot" && !e.forced && e.kind !== "pk") {
      shots++;
      const def = e.team === "us" ? "them" : "us", s = st[def] || "없음", dG = Math.hypot(105 - e.x, 34 - e.y);
      const f = { oneOn: oneOn[e.by] != null && e.t - oneOn[e.by] < 3, close: dG < 11, head: e.kind === "head", long: e.kind === "long" || dG > 21, chip: e.kind === "chip", fk: e.kind === "fk" };
      const r = (sty[s] ||= { n: 0, w: 0, wm: 0, goal: 0 }); const k = raw(s, f), q0 = CAL.gkStyle ? e.q / k : e.q;   // q0: 성향 배율을 빼고 본 골 확률
      r.n++; r.w += q0; r.wm += q0 * k; if (e.result === "goal") r.goal++;
      inc(res, e.result); if (e.result === "goal") goals++;
    }
    if (e.type === "shotEnd" && !e.forced && e.kind !== "pk") inc(det, e.result + (e.miss ? ":" + e.miss : e.save ? ":" + e.save : ""));
    if (e.type === "out" && e.shot) inc(rs, "골킥(슈팅)");
    if (e.type === "out" && e.kind === "corner") inc(rs, "코너킥");
  }
};
for (let i = 0; i < N; i++) {
  setSeed(8200 + i);
  const s = newGame(rollPlayer({ name: "테스트", face: "face_01", position: ["FW", "MF", "DF"][i % 3], foot: "R", growthType: "ace" }));
  while (!s.finished) {
    if (s.pending?.type === "admission") chooseSchool(s, schoolOptions(s).list.find(x => x.ok).id);
    if (s.pending?.type === "national") s.pending = null;
    if (s.pending?.type === "detail") chooseDetail(s, detailOptions(s).list[0].keys[0]);
    if (s.pending?.type === "number") { let r, t = [10, 7, 9]; do { r = chooseNumber(s, t.shift() ?? pick(numberChoices(s))); } while (!r.ok); }
    for (const k of ["wd1", "wd2", "we"]) if (!slotLocked(s, k)) s.plan[k] = s.player.condition.fatigue > 65 ? "sleep" : ACTIONS.find(a => actionAllowed(s, a).ok).id;
    runWeek(s);
    while (s.pendingEvent) { const ev = findEvent(s.pendingEvent.id); const o = ev.choices.map((c, j) => j).filter(j => reqOk(s, ev.choices[j])); chooseEvent(s, o[0]); }
  }
}
const pc = (o) => { const t = Object.values(o).reduce((a, b) => a + b, 0); return Object.entries(o).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${(100 * v / t).toFixed(1)}%`).join(" | "); };
console.log(`경기 ${games}, 경기장 슈팅 ${shots} (경기당 ${(shots / games).toFixed(2)}), 골 ${goals} (성공률 ${(100 * goals / shots).toFixed(1)}%)`);
console.log("결과:", pc(res));
console.log("모양:", pc(det));
console.log("재개(경기당):", Object.entries(rs).map(([k, v]) => `${k} ${(v / games).toFixed(2)}`).join(" | "));
console.log("── 성향별 (맞은 슈팅, 골 확률 가중 배율 평균 → base는 이 값의 역수, 성공률) ──");
for (const [s, r] of Object.entries(sty)) console.log(`${s.padEnd(8)} 슈팅 ${String(r.n).padStart(5)} 배율 평균 ${(r.wm / r.w).toFixed(3)} → base ${(r.w / r.wm).toFixed(3)} | 성공률 ${(100 * r.goal / r.n).toFixed(1)}%`);

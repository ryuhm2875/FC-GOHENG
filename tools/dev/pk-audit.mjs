// 페널티킥 빈도 계측 (한 선수의 학창 시절 전 경기 = baseline.mjs와 같은 흐름): node tools/dev/pk-career.mjs [판 수]   SEED=50000
// 우리 팀 PK·상대 팀 PK(경기당), 박스 안 반칙(얻음/범함), 득점·실점·슈팅
import { setSeed, pick } from "../../js/rng.js";
import { rollPlayer, newGame } from "../../js/state.js";
import { runWeek, slotLocked, chooseNumber, numberChoices, actionAllowed } from "../../js/engine/week.js";
import { ACTIONS } from "../../data/actions.js";
import { chooseEvent, findEvent, reqOk } from "../../js/engine/events.js";
import { schoolOptions, chooseSchool, decideEnding, detailOptions, chooseDetail } from "../../js/engine/career.js";
import { DEV } from "../../js/engine/match.js";
import { setSimK } from "../../js/engine/sim.js";

if (process.env.SIMK) setSimK(Object.fromEntries(process.env.SIMK.split(",").map(kv => { const [k, v] = kv.split(":"); return [k, +v]; })));

const N = +process.argv[2] || 10, SEED = +(process.env.SEED || 50000);
const KEY = { FW: ["shoot", "dribble", "sprint"], MF: ["pass", "tactics", "conditioning"], DF: ["defend", "weight", "tactics"] };
const C = { games: 0, pkUs: 0, pkThem: 0, foulPenUs: 0, foulPenThem: 0, gf: 0, ga: 0, shotsUs: 0, shotsThem: 0, pkTakenMe: 0 };
const byPos = {};
let seen = 0, curPos = "?";
DEV.onFinish = (m, res) => {
  const S = m.sim; if (!S) return;
  seen++;
  const pos = curPos;
  const P = (byPos[pos] ||= { games: 0, pkUs: 0, pkThem: 0 });
  C.games++; P.games++;
  C.gf += res.gf; C.ga += res.ga; C.shotsUs += res.shots[0]; C.shotsThem += res.shots[1];
  for (const e of S.ev) {
    if (e.type === "restart" && e.kind === "pk") { if (e.team === "us") { C.pkUs++; P.pkUs++; if (e.me) C.pkTakenMe++; } else { C.pkThem++; P.pkThem++; } }
    else if (e.type === "foul" && e.pen) { if (e.team === "them") C.foulPenUs++; else C.foulPenThem++; }
  }
};
for (let i = 0; i < N; i++) {
  setSeed(SEED + i);
  const pos = ["FW", "MF", "DF"][i % 3]; curPos = pos;
  const s = newGame(rollPlayer({ name: "테스트", face: "face_01", position: pos, foot: "R", growthType: ["rookie", "ace", "jokgu", "club"][i % 4] }));
  while (!s.finished) {
    if (s.pending?.type === "admission") chooseSchool(s, schoolOptions(s).list.find(x => x.ok).id);
    if (s.pending?.type === "national") s.pending = null;
    if (s.pending?.type === "detail") { const o = detailOptions(s).list, g = o[Math.floor(i / 3) % o.length]; chooseDetail(s, g.keys[Math.floor(i / 12) % g.keys.length]); }
    if (s.pending?.type === "number") { let r, t = [10, 7, 9]; do { r = chooseNumber(s, t.shift() ?? pick(numberChoices(s))); } while (!r.ok); }
    const ok = id => ACTIONS.find(a => a.id === id && actionAllowed(s, a).ok);
    for (const k of ["wd1", "wd2", "we"]) if (!slotLocked(s, k)) s.plan[k] = s.player.condition.injury ? "sleep" : s.player.condition.fatigue > 65 ? "sleep" : pick(KEY[pos].filter(ok)) || "sleep";
    runWeek(s);
    while (s.pendingEvent) { const ev = findEvent(s.pendingEvent.id); const o = ev.choices.map((c, j) => j).filter(j => reqOk(s, ev.choices[j])); chooseEvent(s, o[0]); }
  }
  decideEnding(s);
}
const pg = v => (v / C.games).toFixed(3);
console.log(`판 ${N} (시드 ${SEED}~) · 경기 ${C.games} (계측 ${seen})`);
console.log(`우리 팀 PK ${pg(C.pkUs)}/경기 (${(1 / (C.pkUs / C.games)).toFixed(1)}경기에 1번) · 상대 팀 PK ${pg(C.pkThem)}/경기 (${(1 / (C.pkThem / C.games)).toFixed(1)}경기에 1번)`);
console.log(`박스 안 반칙 얻음 ${pg(C.foulPenUs)} · 범함 ${pg(C.foulPenThem)} | 내가 찬 PK ${C.pkTakenMe}`);
console.log(`득점 ${pg(C.gf)} 실점 ${pg(C.ga)} | 슈팅 ${pg(C.shotsUs)}/${pg(C.shotsThem)}`);
console.log("포지션별: " + Object.entries(byPos).map(([p, x]) => `${p} 우리 ${(x.pkUs / x.games).toFixed(3)} 상대 ${(x.pkThem / x.games).toFixed(3)} (${x.games}경기)`).join(" · "));

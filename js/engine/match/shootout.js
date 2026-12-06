// 승부차기 진행·하프타임 정리
// 경기 해설·장면 선택(match.js)에서 역할별로 나눈 모듈
import { rand, pick, weighted, clamp, getPath } from "../../rng.js";
import { hasTrait, applyGain, conditionOf } from "../growth.js";
import { TEAM_NAME } from "../season.js";
import { step as simStep, soSetup, soKick, soReady, soSetResult, soCancelNext } from "../sim.js";
import { staffOf, LENGTH, fill } from "./base.js";
import { CHUNK } from "./tactics.js";

// 하프타임 라커룸 대답 반영 (화면에서 고름). 돌려주는 값: 감독님 대답과 바뀐 수치
export function applyHalftime(state, m, idx) {
  const t = m.htTalk, c = t?.choices[idx];
  if (!c) return null;
  const p = state.player, changes = [];
  m.htBuff = c.buff ? { ...c.buff } : null;
  for (const [path, v] of Object.entries(c.s || {})) changes.push({ path, d: applyGain(state, path, v, { raw: true }) });
  if (c.morale) p.condition.morale = clamp(p.condition.morale + c.morale, 0, 100);
  if (c.coach) state.relations.coach = clamp(state.relations.coach + c.coach, 0, 100);
  m.htTalk.chosen = idx;
  return { reply: c.reply, changes };
}

// ── 승부차기 ─────────────────────────
// 이길 확률은 예전 주사위(0.5 + 전력 차/80 + 내 슈팅)와 같게: 우리·상대 키커 성공률을 그 확률에 맞춰 정함. 내 차례만 내 선택과 능력치로
// 차는 순서: 슈팅이 좋은 선수부터 1·5·2·4·3번 (나는 슈팅 + 감독 신뢰 + 자신감으로 줄을 섬). 다섯 명 뒤로는 서든데스
const SO_CHOICES = [
  { label: "골키퍼 반대쪽 구석으로 낮게 깔아 찬다", stats: { "tech.shoot": 2, "mental.focus": 1 }, base: 0.72, aim: "corner", lose: ["save", "save", "miss"] },
  { label: "가운데 위로 있는 힘껏 찬다", stats: { "phys.strength": 1, "tech.shoot": 1, "mental.confidence": 1 }, base: 0.68, aim: "center", lose: ["miss", "miss", "save"] },
  { label: "골키퍼가 먼저 움직일 때까지 기다렸다 찬다", stats: { "mental.focus": 2, "mental.confidence": 1 }, base: 0.66, aim: "wait", lose: ["save", "save", "miss"] },
];
const SO_BASE = 0.76;
function soWinP(pu, pt) {                              // 다섯 번씩 + 서든데스에서 우리가 이길 확률
  const C = [1, 5, 10, 10, 5, 1], bin = p => C.map((c, k) => c * p ** k * (1 - p) ** (5 - k));
  const A = bin(pu), B = bin(pt);
  let win = 0, tie = 0;
  for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) { if (i > j) win += A[i] * B[j]; else if (i === j) tie += A[i] * B[j]; }
  const a = pu * (1 - pt), b = pt * (1 - pu);
  return win + tie * (a + b > 0 ? a / (a + b) : 0.5);
}
function soOrder(state, m, team) {
  const S = m.sim, pl = state.player;
  const val = p => p.st.shoot + (p.me ? (state.relations.coach - 55) * 0.35 + (pl.stats.mental.confidence - 50) * 0.15 : 0) + rand() * 2;   // 나: 슈팅 + 감독 신뢰 + 자신감
  const r = S.P.filter(p => p.team === team && p.pos !== "GK").map(p => [p, val(p)]).sort((a, b) => b[1] - a[1]).map(x => x[0]);
  const top = [r[0], r[2], r[4], r[3], r[1]].filter(Boolean);           // 가장 잘 차는 선수가 1번, 두 번째가 5번
  return [...top, ...r.slice(5), ...S.P.filter(p => p.team === team && p.pos === "GK")];
}
function soDecided(so) {
  const a = so.us.filter(Boolean).length, b = so.them.filter(Boolean).length, nu = so.us.length, nt = so.them.length;
  if (nu <= 5 && nt <= 5) {
    if (a > b + (5 - nt)) return "us";
    if (b > a + (5 - nu)) return "them";
    return null;
  }
  return nu === nt && a !== b ? (a > b ? "us" : "them") : null;
}
export function soStart(state, m, L) {
  const S = m.sim, pl = state.player;
  const pw = clamp(0.5 + (m.ours - m.theirs) / 80 + (m.onPitch ? (pl.stats.tech.shoot - 50) / 400 : 0), 0.2, 0.8);
  let lo = -0.3, hi = 0.3;
  for (let i = 0; i < 30; i++) { const d = (lo + hi) / 2; if (soWinP(clamp(SO_BASE + d, 0.3, 0.97), clamp(SO_BASE - d, 0.3, 0.97)) < pw) lo = d; else hi = d; }
  const d = (lo + hi) / 2;
  const first = rand() < 0.5 ? "us" : "them";
  m.so = { us: [], them: [], first, seq: 0, pu: clamp(SO_BASE + d, 0.3, 0.97), pt: clamp(SO_BASE - d, 0.3, 0.97), order: { us: soOrder(state, m, "us"), them: soOrder(state, m, "them") }, done: false, win: null, end: null };
  soSetup(S);
  const me = m.so.order.us.findIndex(p => p.me);
  L(`${m.score[0]} : ${m.score[1]}. 승부는 승부차기로 간다.`, "whistle", { soStart: true, so: { us: [], them: [] } });
  L(fill("동전을 던졌다. {t|이/가} 먼저 찬다.", { t: first === "us" ? (m.fx.usName || TEAM_NAME) : m.fx.opponent.name }), "info");
  if (me >= 0 && me < 5) L(`${staffOf(m, "coach")}: "${pl.name.length === 3 ? pl.name.slice(1) : pl.name}, 너는 ${nth(me + 1)}다. ${me === 0 ? "처음부터 분위기 가져와." : me === 4 ? "마지막은 너한테 맡긴다." : "하던 대로만 차."}"`, "coach");
  else if (me >= 5) L(`다섯 명 안에 내 이름은 없다. 서든데스까지 가면 ${nth(me + 1)}로 나간다.`, "me");
  else L("벤치에서 동료들의 어깨를 바라본다. 할 수 있는 건 손을 모으는 것뿐이다.", "me");
  m.soCut = true;                                        // 화면: 승부차기 자리로 넘어감
  soQueue(state, m); soQueue(state, m);                  // 첫 키커와, 그 뒤에 걸어 나올 다음 키커
}
function soQueue(state, m) {                           // 다음 키커를 경기장에 넣음 (내 차례면 결과는 선택 뒤에)
  const so = m.so, S = m.sim;
  const i = so.seq++, team = i % 2 === 0 ? so.first : so.first === "us" ? "them" : "us";
  const n = Math.floor(i / 2), list = so.order[team], kicker = list[n % list.length];
  const keeper = S.P.find(p => p.team !== team && p.pos === "GK");
  const k = { kicker, keeper, team, no: n + 1, result: null, dir: 0, high: false };
  if (!kicker.me) {
    const avg = list.reduce((a, p) => a + p.st.shoot, 0) / list.length;
    const p = clamp((team === "us" ? so.pu : so.pt) + (kicker.st.shoot - avg) / 250 - (kicker.pos === "GK" ? 0.12 : 0), 0.25, 0.97);
    k.result = rand() < p ? "goal" : rand() < 0.65 ? "save" : "miss";
    k.dir = weighted([[-1, 0.42], [0, 0.16], [1, 0.42]]); k.high = k.dir === 0 && rand() < 0.5;
  }
  (so.queued ||= {})[kicker.name] = k;
  soKick(S, k);
}
export const ORD = ["첫", "두", "세", "네", "다섯", "여섯", "일곱", "여덟", "아홉", "열", "열한", "열두"];
const nth = n => `${ORD[n - 1] || n} 번째`;
const soMarks = so => ({ us: so.us.slice(), them: so.them.slice() });
const soTally = so => `${so.us.filter(Boolean).length} : ${so.them.filter(Boolean).length}`;
export function soNext(state, m) {
  const S = m.sim, so = m.so;
  if (m.record) S.rec = [];
  const lines = [], t0 = S.t;
  const L = (t, k = "info", extra = {}) => lines.push({ t, k, minute: LENGTH, ts: S.t, ...extra });
  let kind = "line";
  for (let g = 0; g < 3000; g++) {
    const n0 = S.ev.length;
    simStep(S);
    for (let i = n0; i < S.ev.length; i++) {
      const e = S.ev[i];
      if (e.type === "soSet") {
        const k = so.queued?.[e.by];
        if (!e.me) L(`${e.team === "us" ? "우리" : "상대"} ${k?.no ? nth(k.no) + " " : ""}키커 ${e.by}. 공을 내려놓고 뒤로 물러선다.`, e.team === "us" ? "us" : "them");
      }
      if (e.type === "soDone" && !so.done) soQueue(state, m);   // 앞 키커가 공 앞으로 가면 그다음 키커가 걸어 나오기 시작 (승부가 나면 돌려보냄)
      if (e.type === "soShot") {
        const ok = e.result === "goal", t = e.team;
        so[t].push(ok);
        const sideW = e.dir < 0 ? "왼쪽" : e.dir > 0 ? "오른쪽" : "가운데";
        const kv = { k: e.keeper, w: sideW };
        const txt = fill(e.me
          ? (ok ? pick(["골망이 출렁인다! 들어갔다!", "{k|이/가} 반대로 몸을 날렸다. 들어갔다!"])
            : e.result === "save" ? "{k}의 손에 걸렸다… 막혔다." : e.high ? "공이 크로스바 위로 날아간다…" : "골대 옆으로 빗나간다…")
          : ok ? (e.dir === 0 ? (e.high ? "가운데 위로 꽂았다. 들어갔다." : "가운데로 낮게. 골키퍼는 이미 몸을 날렸다. 들어갔다.") : "{w} 구석. 들어갔다.") : e.result === "save" ? "{k|이/가} 막아 냈다!" : e.high ? "크로스바를 넘어간다!" : "골대를 벗어났다!", kv);
        L(`${txt} (${soTally(so)})`, e.me ? (ok ? "me-good" : "me-bad") : t, { so: soMarks(so) });
        if (e.me) { m.my.so = ok; }
        const w = soDecided(so);
        if (w) { so.done = true; so.win = w; so.end = S.t + 1.6; soCancelNext(S); }
      }
    }
    if (so.end != null && S.t >= so.end) {
      const a = so.us.filter(Boolean).length, b = so.them.filter(Boolean).length;
      L(`승부차기 ${a} : ${b}. ${so.win === "us" ? "이겼다! 다 같이 골문 쪽으로 달려간다!" : "졌다… 상대 선수들이 골문 쪽으로 뛰어간다."}`, "whistle", { so: soMarks(so), soEnd: so.win });
      for (const p of S.P) if (p.team === so.win && p.pos !== "GK") p.ov = { x: 93 + rand() * 4, y: 30 + rand() * 8, v: 7.4, recv: false, carry: false, plan: false, keep: true, stage: false };   // 이긴 팀은 마지막 키커·골키퍼 쪽으로 달려가 모임
      m.so = so; m.done = true; kind = "ft";
      for (let i = 0; i < 20; i++) simStep(S);              // 달려가는 모습 조금 더
      break;
    }
    if (!m.done && soReady(S) && S.so.cur.kicker.me) { soPending(state, m); kind = "moment"; break; }
    if (S.t - t0 >= CHUNK) break;
  }
  m.feed.push(...lines);
  const frames = m.record ? S.rec : [];
  if (m.record) S.rec = [];
  const cut = !!m.soCut; m.soCut = false;
  return { kind, lines, frames, cut };
}
function soPending(state, m) {
  const so = m.so, pl = state.player, S = m.sim;
  const no = so.us.length + 1, a = so.us.filter(Boolean).length, b = so.them.filter(Boolean).length;
  const usLeft = Math.max(0, 5 - so.us.length), themLeft = Math.max(0, 5 - so.them.length);
  const sudden = so.us.length >= 5;
  const mustScore = sudden ? b > a : b > a + usLeft - 1 && so.them.length >= so.us.length;   // 못 넣으면 끝
  const winIt = sudden ? so.them.length > so.us.length && a === b : a + 1 > b + themLeft;     // 넣으면 끝
  const pres = (mustScore ? -0.04 : 0) + (sudden ? -0.02 : 0);
  const p0 = c => { let s = 0, w = 0; for (const [path, k] of Object.entries(c.stats)) { s += getPath(pl.stats, path) * k; w += k; } s /= w;
    return clamp(c.base + (s - 50) / 120 + (pl.stats.mental.confidence - 50) / 500 + conditionOf(pl).match * 0.5 + pres + (hasTrait(pl, "setPiece") ? 0.05 : 0), 0.42, 0.94); };   // 세트피스 장인
  const keeper = S.so.cur.keeper.name;
  const text = fill(`${nth(no)} 키커, 나다. ${soTally(so)}. ${mustScore ? "못 넣으면 끝이다. " : winIt ? "넣으면 이긴다. " : ""}공을 내려놓는다. {k|이/가} 골라인 위에서 양팔을 벌린다.`, { k: keeper });
  const list = SO_CHOICES.map(c => ({ ...c, win: "goal", lose: "miss" }));
  const choices = list.map(c => { const p = p0(c); return { label: c.label, p, signature: false, level: p >= 0.65 ? "높음" : p >= 0.4 ? "보통" : "낮음", timing: null, follow: false }; });
  m.pending = { so: true, sit: { id: "shootout", poss: "us", text: [text], choices: list }, list, vars: {}, text, choices, ball: [S.ball.x, S.ball.y], ctx: { cat: "set:so", poss: "us" } };
}
export function soResolve(state, m, ci, timing) {
  const pd = m.pending, c = pd.list[ci], S = m.sim;
  const ok = rand() < pd.choices[ci].p;
  const result = ok ? "goal" : pick(c.lose);
  const dir = c.aim === "center" ? 0 : rand() < 0.5 ? -1 : 1;
  soSetResult(S, result, dir, c.aim === "center");
  m.pending = null;
  if (m.autoNext) m.autoNext = false;                  // 승부차기 선택은 평점·선택 기록에 넣지 않음 (밸런스 그대로)
  const lines = [{ t: pd.text, k: "me", minute: LENGTH, ts: S.t, fast: true }, { t: `▶ ${c.label}`, k: "me", minute: LENGTH, ts: S.t }];
  m.feed.push(...lines);
  return { lines, ok, outcome: ok ? "goal" : "miss", act: "so" };
}

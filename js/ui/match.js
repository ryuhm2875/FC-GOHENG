// 경기 화면: 전광판 → 22명이 움직이는 경기장 → 문자 중계 → 내 장면 선택지
import { staffOf, next, resolve, autoChoice, autoPlay, finishMatch, applyHalftime, setBaseTactic, tacticsVoice, PRE_TACTICS, HT_TACTICS, TACTIC_NAME, STATUS_LABEL, TAG_LABEL } from "../engine/match.js";
import { kickerBadges } from "../engine/kicker.js";
import { styleOf } from "../engine/advice.js";
import { track } from "../net/online.js";
import { practiceGuide } from "./tutorial.js";
import { frameNow } from "../engine/sim.js";
import { STAFF } from "../../data/roster.js";
import { getPath } from "../rng.js";
import { tierLabel, TEAM_NAME } from "../engine/season.js";
import { crest } from "./crest.js";
import { esc, img, faceOf, fillText } from "./util.js";
import { conditionOf } from "../engine/growth.js";
import { setScene, enter, buzz } from "./fx.js";
import { sfx } from "./sfx.js";
import { bgm } from "./bgm.js";
import { createPitch } from "./pitch.js";
import { createIsoView } from "./pitchIso.js";
import { saveSettings } from "../state.js";
import { assignLooks, figSvg } from "./looks.js";
import { SEL_INTRO } from "../../data/finale.js";

const TS_EPS = 0.01;                               // 중계 줄 시각과 경기장 시각 비교 여유 (초)

const GAP = { normal: 600, fast: 260 };              // 중계 줄 사이 최소 간격(ms). 경기장은 그동안 계속 움직임
const HALF_MIN = 35;                                  // 후반부터는 양 팀이 진영을 바꿔 공격 방향이 반대가 됨

// 상대 팀 유니폼 색. 데이터에 없으면 팀 이름으로 정해진 색을 씀
const KIT_POOL = [["#F3F5FB", "#1F2C8F"], ["#1E88E5", "#FFFFFF"], ["#C62828", "#FFFFFF"], ["#2E7D32", "#FFFFFF"], ["#6A1B9A", "#FFFFFF"], ["#FDD835", "#1A237E"], ["#212121", "#29B6F6"], ["#00897B", "#FFFFFF"]];
function kitOf(opp) {
  let fill = opp.color, stroke = opp.color2;
  if (!fill) { let h = 0; for (const ch of String(opp.name)) h = (h * 31 + ch.charCodeAt(0)) >>> 0; [fill, stroke] = KIT_POOL[h % KIT_POOL.length]; }
  const n = parseInt(fill.slice(1), 16), lum = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  // 상대 골키퍼 색: 유니폼과 확실히 다르게 (밝은 유니폼이면 검정, 어두운 유니폼이면 형광)
  const gk = lum > 0.5 ? "#212121" : "#C6FF00";
  return { fill, stroke: stroke || "#FFFFFF", text: lum > 0.55 ? "#14181F" : "#FFFFFF", gk, gkText: lum > 0.5 ? "#FFFFFF" : "#14181F" };
}

// 경기장 위 선수 22명: 엔진이 정한 명단(m.players)과 시뮬레이션의 처음 자리를 그대로 씀
function buildPlayers(m) {
  return m.players.map((p, i) => ({ id: p.id, team: p.team, pos: p.pos, name: p.name, number: p.number, me: p.me, subSlot: p.subSlot,
    x: m.sim.P[i].x, y: m.sim.P[i].y }));
}

// 말하는 사람 얼굴: 선발팀 경기는 fx.staff (§141), 소년체전은 전남 대표 스태프, 평소엔 고흥FC
function staffFace(m, who) {
  const s = m.fx?.staff;
  if (s) return who === "coach" ? s.coachFace : s.assistantFace;
  if (m.fx?.jn) return who === "coach" ? "npc_jn_coach" : "npc_jn_assistant";
  return who === "coach" ? "npc_coach" : "npc_assistant";
}
// 우리 팀 유니폼: 평소엔 고흥FC 주황(css 기본값). 소년체전은 전남 대표 노랑·남색, 상대가 노란색이면 남색 원정 유니폼 (§83)
function usKitOf(fx) {
  if (fx?.usKit) return fx.usKit;                  // 소집 경기·예비 고1 유니폼 (§141)
  if (!fx?.jn) return null;
  const o = String(fx.opponent?.color || "").toUpperCase(), n = parseInt(o.slice(1) || "0", 16);
  const yellowish = o && ((n >> 16) > 200 && ((n >> 8) & 255) > 170 && (n & 255) < 120);
  return yellowish ? { fill: "#1A237E", stroke: "#FFC93C", text: "#FFC93C", gk: "#43A047", gkText: "#FFFFFF" }
    : { fill: "#FFC93C", stroke: "#1A237E", text: "#1A237E", gk: "#43A047", gkText: "#FFFFFF" };   // 내 점도 같은 노란색 — 흰 테두리·깜빡이는 링·등번호·"나" 태그로 동료와 구분 (§96)
}
// 위에서 본 선수 (§111·§116): 그림은 looks.js figSvg. 사람마다 다른 겉모습은 assignLooks (같은 팀 머리 모양 겹치지 않게)
function pitchSvg(players, kit, us = null, looks = []) {
  return `<svg class="pitch" viewBox="0 0 105 68" role="img" aria-label="경기장" style="--opp:${kit.fill};--opp2:${kit.stroke};--oppText:${kit.text};--oppGk:${kit.gk};--oppGkText:${kit.gkText}${us ? `;--us:${us.fill};--us2:${us.stroke};--usText:${us.text}; --usGk:${us.gk};--usGkText:${us.gkText}${us.me ? `;--me:${us.me}` : ""}` : ""}">
    <rect x="0" y="0" width="105" height="68" class="turf"/>
    ${Array.from({ length: 7 }, (_, i) => `<rect x="${i * 15}" y="0" width="7.5" height="68" class="stripe"/>`).join("")}
    <g class="lines"><rect x="1" y="1" width="103" height="66"/><line x1="52.5" y1="1" x2="52.5" y2="67"/>
      <circle cx="52.5" cy="34" r="9.15"/><rect x="1" y="13.85" width="16.5" height="40.3"/><rect x="87.5" y="13.85" width="16.5" height="40.3"/>
      <rect x="1" y="24.85" width="5.5" height="18.3"/><rect x="98.5" y="24.85" width="5.5" height="18.3"/>
      <rect x="-1" y="30.3" width="2" height="7.4" class="goal"/><rect x="104" y="30.3" width="2" height="7.4" class="goal"/>
      <path d="M17.5 26.7 A9.15 9.15 0 0 1 17.5 41.3"/><path d="M87.5 26.7 A9.15 9.15 0 0 0 87.5 41.3"/>
      <path d="M1 2 A1 1 0 0 0 2 1"/><path d="M103 1 A1 1 0 0 0 104 2"/><path d="M2 67 A1 1 0 0 0 1 66"/><path d="M104 66 A1 1 0 0 0 103 67"/>
      <circle cx="52.5" cy="34" r=".45" class="spot"/><circle cx="12" cy="34" r=".45" class="spot"/><circle cx="93" cy="34" r=".45" class="spot"/></g>
    <g class="netfx"></g>
    <ellipse class="bshadow" rx="1.25" ry=".55" style="transform:translate(52.5px,34.7px)"/>
    ${players.map((p, i) => `<g class="dot ${p.team} ${p.pos === "GK" ? "gk" : ""} ${p.me ? "me" : ""}" data-id="${p.id}" style="transform:translate(${p.x}px,${p.y}px)">
      <circle r="2.3" class="sh" cx=".3" cy=".5"/><circle r="2.3" class="pop"/><circle r="4" class="ring"/><circle r="2.3" class="body"/><circle r="1.85" class="hl"/><text y="0.75" class="no">${p.number}</text>${figSvg(looks[i])}<text y="-4.3" class="tag">나</text><text y="-3.3" class="nm"></text></g>`).join("")}
    <path class="btrail-glow" d=""/><path class="btrail" d=""/>
    <g class="ball" style="transform:translate(52.5px,34px)"><circle r="2.3" class="halo"/><circle r="1.32" class="bb"/><polygon class="patch" points="0,-.5 .48,-.15 .3,.4 -.3,.4 -.48,-.15"/></g>
  </svg>`;
}

// 축구 낱말 풀이: 선택 창에 어려운 말이 나오면 한 줄로 풀어 줌. 낱말마다 세 번까지만 (게임을 켜 둔 동안)
const GLOSS = [["컷백", "골라인 근처까지 들어간 뒤, 뒤쪽 동료에게 짧게 내주는 패스"], ["니어포스트", "공과 가까운 쪽 골대"], ["탈압박", "달려드는 상대를 벗겨 내고 빠져나오는 것"],
  ["오버래핑", "측면 동료의 바깥쪽을 뒤에서 앞질러 달려 나가는 움직임"], ["언더래핑", "측면 동료의 안쪽으로 파고드는 움직임"], ["세컨드볼", "서로 다툰 뒤에 흘러나온 공"],
  ["빌드업", "뒤에서부터 패스로 차근차근 공격을 만들어 가는 것"], ["하프스페이스", "측면과 가운데 사이의 통로"], ["원투 패스", "주고 나서 바로 다시 받는 패스"]];
const glossSeen = new Map();
function glossOf(pd) {
  const all = [pd.text, ...pd.choices.map(c => c.label)].join(" ");
  const g = GLOSS.find(([w]) => all.includes(w) && (glossSeen.get(w) || 0) < 3);
  if (!g) return "";
  glossSeen.set(g[0], (glossSeen.get(g[0]) || 0) + 1);
  return `<p class="mo-gloss"><b>${g[0]}</b> ${g[1]}</p>`;
}
const LINE_CLASS = { info: "", us: "us", them: "them", "goal-us": "goal", "goal-me": "goal mine", "goal-them": "goal against",
  me: "me", "me-auto": "me auto", "me-good": "me good", "me-bad": "me bad", whistle: "whistle", coach: "coach", stat: "stat", card: "card" };
const ICON = { "goal-us": "⚽ ", "goal-me": "⚽ ", "goal-them": "", card: "🟨 ", whistle: "", stat: "📊 " };

// ── 경기 효과음 (HANDOFF §104) ──
// 중계 한 줄이 화면에 나올 때, 그 줄이 말하는 장면에 맞는 합성음을 sfx.js로 얹음.
// 골은 지금처럼 goalFlash의 goal/concede를 그대로 쓰고, 여기서는 슈팅·골대·선방·탄식·파울·PK만 다룸.
// sfx.on이 꺼져 있으면 cue()가 아무 일도 하지 않고, 소리가 나다 말아도 게임은 그대로 진행됨.
const CUE_GAP = 240, CUE_SAME = 900;                  // 다른 소리 사이 최소 간격(ms) / 같은 소리가 되풀이되는 간격
const CUE_KINDS = new Set(["us", "them", "me", "me-good", "me-bad", "me-auto"]);   // 해설·내 장면 결과 줄만 (통계·휘슬·감독 줄은 뺌)
const RE_POST = /골대를 (맞|때)|골포스트|골대 안쪽|크로스바를 (맞|때)/;
const RE_SAVE = /선방|막아 ?내|쳐 ?내|잡아 ?내|손끝|손에 걸렸|품으로|골키퍼 정면|정면\./;
const RE_WIDE = /골대를 (살짝 )?벗어|골대 옆|골대 위로|크로스바(를| 위로) (넘|날아)|옆 그물|관중석/;
const RE_SHOT = /슈팅!|때린다|때렸|감아 ?찬|감아 ?차|찬다!|헤더!|머리를 (갖다 댄다|돌린)|머리로 받|발리|중거리|칩슛|페널티킥|논스톱/;
const RE_PK = /페널티 ?(킥|지점)|키커로 나선다/;
const RE_WHISTLE = /휘슬[.!]|휘슬(을|이) (분다|울린다)/;
let cueAt = -1e9; const cueSeen = {};
function cue(name, delay = 0) {
  if (!sfx.on) return;
  const at = performance.now() + delay * 1000;
  if (at - cueAt < CUE_GAP) return;                    // 줄이 몰려도 소리가 겹치지 않게
  if (at - (cueSeen[name] ?? -1e9) < CUE_SAME) return; // 같은 소리가 잇달아 나지 않게
  cueAt = at; cueSeen[name] = at;
  // 오디오 컨텍스트가 없거나 막혀도 중계가 멈추지 않게 (소리만 빠짐)
  const fire = () => { try { sfx.play(name); } catch { /* 소리가 안 나도 경기는 계속 */ } };
  if (delay) setTimeout(fire, delay * 1000); else fire();
}
// 한 줄 → 소리 하나 (여러 규칙에 걸리면 먼저 걸린 것만)
function cueLine(l) {
  if (!l?.t) return;
  if (l.k === "card") return cue("foul");             // 파울·경고
  if (!CUE_KINDS.has(l.k)) return;                     // 골·통계·휘슬·감독 줄은 이미 소리가 있거나 소리가 필요 없음
  const t = l.t;
  if (l.so) {                                          // 승부차기 한 킥: 차는 소리 + 결과
    if (RE_POST.test(t)) return cue("post");
    if (RE_SAVE.test(t) || /막혔/.test(t)) return cue("save");
    if (/들어갔다|골망/.test(t)) return cue("kick");
    if (RE_WIDE.test(t)) { cue("kick"); return cue("sigh", 0.3); }
    return;
  }
  if (RE_PK.test(t)) return cue("pkReady");            // 페널티킥 직전: 심장 박동
  if (RE_POST.test(t)) return cue("post");             // 골대·크로스바를 맞힘
  if (RE_SAVE.test(t)) return cue("save");             // 골키퍼 선방·막힘
  if (RE_WIDE.test(t)) return cue("sigh");             // 빗나간 슈팅·아쉬운 장면
  if (!/울리지 않|불지 않/.test(t) && RE_WHISTLE.test(t)) return cue("foul");   // 불린 휘슬만 (안 불린 휘슬은 뺌)
  if (RE_SHOT.test(t)) return cue("kick");             // 강하게 차는 순간
}

export function showMatch(app, m, onDone) {
  const state = app.state;
  const p = state.player;
  const fx = m.fx;
  let speed = "normal", paused = false, pend = [], after = null, waiting = false, lastShown = 0, holdUntil = 0, finished = false;
  let soOn = false;                                      // 승부차기 중 (건너뛰기 없음)
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const players = buildPlayers(m);
  const looks = assignLooks(players, { grade: state.calendar.grade, myFace: p.face, captainMe: !!state.flags.captain && !fx.sel, jn: !!(fx.jn || fx.sel) });

  app.root.innerHTML = `<div class="match-screen">
    <header class="board">
      <div class="comp">${esc(fx.compLabel)}${fx.round ? ` ${esc(fx.round)}` : ""}</div>
      <div class="teams">
        <span class="tm home">${fx.jn || fx.sel ? `${crest(fx.usName, { size: 26, cls: "bcrest" })}${esc(fx.usName)}` : `<img src="assets/img/logo.png" alt="">${esc(fx.usName || TEAM_NAME)}`}</span>
        <span class="sc num" id="sc">0 : 0</span>
        <span class="tm away">${crest(fx.opponent.name, { size: 26, cls: "bcrest" })}${esc(fx.opponent.name)}</span>
      </div>
      <div class="flow-row"><span class="flow-cap">흐름</span><div class="flow" id="flow" role="img" aria-label="경기 흐름: 팽팽"><i class="flow-us"></i><i class="flow-them"></i></div><span class="flow-cap ghost" aria-hidden="true">흐름</span></div>
      <div class="clock num" id="clock">경기 전</div>
    </header>
    <div class="match-body">
      <div class="pitch-wrap sky-${m.sky || "day"} wx-${m.weather || "clear"}" id="pitch">${pitchSvg(players, kitOf(fx.opponent), usKitOf(fx), looks)}${m.weather && m.weather !== "clear" ? `<div class="wx-layer" aria-hidden="true"></div>` : ""}<div class="goal-flash" id="flash" hidden>GOAL</div><div class="atk-dir" id="atk">공격 방향 ▶</div></div>
      <ol class="feed" id="feed" aria-live="polite"></ol>
    </div>
    <footer class="ctl" id="ctl"></footer>
  </div>`;

  const root = app.root;
  setScene("bg_prematch", "prematch");                 // 경기 직전: 조명 켜진 운동장
  bgm.play("match");
  enter(root.querySelector(".match-screen"));
  const feed = root.querySelector("#feed");
  const ctl = root.querySelector("#ctl");
  const stopGuide = fx.practice ? practiceGuide(ctl, "#pitch") : null;   // 청백전(튜토리얼): 정 코치 안내
  const svg = root.querySelector(".pitch");
  const flash = root.querySelector("#flash");
  const dotEls = Object.fromEntries([...svg.querySelectorAll(".dot")].map(el => [el.dataset.id, el]));
  const ballEl = svg.querySelector(".ball"), shadowEl = svg.querySelector(".bshadow"), netFx = svg.querySelector(".netfx"), trailEl = svg.querySelector(".btrail");
  // 세로 화면: 전광판·선택지 높이를 빼고 남은 만큼만 경기장을 키움 (중계 줄은 최소 64px 남김)
  const pitchWrap = root.querySelector("#pitch"), boardEl = root.querySelector(".board");
  const narrow = () => innerWidth < 900 && !(matchMedia("(orientation: landscape) and (max-height: 620px)").matches);
  const fitPitch = () => {
    if (!pitchWrap.isConnected) return;
    if (!narrow()) { pitchWrap.style.maxWidth = ""; return; }
    const avail = innerHeight - boardEl.offsetHeight - ctl.offsetHeight - 16 - 8 - 64;
    pitchWrap.style.maxWidth = `${Math.max(180, Math.floor(avail * 105 / 68))}px`;
  };
  const ro = typeof ResizeObserver === "function" ? new ResizeObserver(fitPitch) : null;
  ro?.observe(ctl); ro?.observe(boardEl);
  addEventListener("resize", fitPitch);
  fitPitch();
  const raiseMe = () => { const t = players.find(x => x.me); if (t) svg.insertBefore(dotEls[t.id], ballEl); };   // 내 점은 맨 위에
  raiseMe();

  // 경기장 (js/ui/pitch.js): 엔진의 경기장 시뮬레이션이 기록한 움직임을 그대로 재생
  // 후반에는 그릴 때만 좌우를 뒤집음 (엔진 좌표는 그대로)
  let flipped = false;
  const SX = x => (flipped ? 105 - x : x);
  // 움직임 줄이기(윈도우 '애니메이션 효과' 끔, 안드로이드 '애니메이션 삭제', 아이폰 '동작 줄이기')를 켜 둬도 경기장은 그대로 움직임.
  // 바둑알 움직임이 경기 자체라서. 골 장면 화면 확대·내 선수 고리 깜빡임 같은 꾸밈만 끔 (HANDOFF §46)
  const pitch = createPitch({ svg, players, dotEls, ballEl, shadowEl, trailEl, calm: false });
  // §149 쿼터뷰 시험판: 경기장 오른쪽 위 버튼으로 켜고 끔 (설정에 기억). 경기 엔진·재생은 그대로, 그림만 덮어 그림
  const iso = createIsoView({ wrap: pitchWrap, svg, pitch, players, looks });
  const isoBtn = document.createElement("button");
  isoBtn.type = "button"; isoBtn.className = "iso-btn";
  const isoLabel = () => { isoBtn.textContent = iso.on ? "위에서 보기" : "쿼터뷰 (시험판)"; isoBtn.setAttribute("aria-pressed", String(iso.on)); };
  isoBtn.addEventListener("click", () => { iso.setOn(!iso.on); app.settings.pitchView = iso.on ? "iso" : "top"; saveSettings(app.settings); isoLabel(); });
  pitchWrap.append(isoBtn);
  if (app.settings.pitchView === "iso") iso.setOn(true);
  isoLabel();
  if (location.search.includes("dev")) window.__pitch = pitch;   // 점검 도구용 (tools/dev/pose-audit.mjs)
  // 선택 창이 뜰 때: 문장에 이름이 나온 선수의 바둑알 위에 이름표를 띄움 (한 번에 셋까지, 나는 '나' 표시가 있어 뺌). 평소에는 공 가진 선수 이름만 뜸 (pitch.js)
  const saying = [];                                                    // 지금 이름표가 떠 있는 바둑알 (오래된 것부터)
  const unsay = el => { el.classList.remove("say"); clearTimeout(el._say); const i = saying.indexOf(el); if (i >= 0) saying.splice(i, 1); };
  function nameTags(text, ms = 2400) {
    if (!text) return;
    const hit = players.filter(tok => !tok.me && tok.name && tok.name.length >= 2 && text.includes(tok.name));
    if (!hit.length || hit.length > 3) return;                          // 명단처럼 이름이 줄줄이 나오는 줄은 건너뜀
    for (const tok of hit) {
      const el = dotEls[tok.id], nm = el?.querySelector(".nm"); if (!nm || el.classList.contains("me")) continue;
      unsay(el); saying.push(el); while (saying.length > 3) unsay(saying[0]);   // 한 번에 셋까지만 (빠르게 보기에서 줄이 몰려도)
      nm.textContent = tok.name;
      el.classList.add("say"); svg.insertBefore(el, trailEl);          // 이름표가 다른 바둑알에 가리지 않게 위로
      el._say = setTimeout(() => unsay(el), ms);
    }
    raiseMe();
  }
  // 내 선택의 결과: 내 바둑알에서 고리가 퍼짐 (성공 초록, 실패 빨강)
  function mePop(good) {
    const t = players.find(x => x.me), el = t && dotEls[t.id]; if (!el) return;
    el.classList.remove("pop-good", "pop-bad"); void el.getBoundingClientRect();
    el.classList.add(good ? "pop-good" : "pop-bad");
    clearTimeout(el._pop); el._pop = setTimeout(() => el.classList.remove("pop-good", "pop-bad"), 900);
    if (!good) buzz(25);
  }
  m.record = true;
  pitch.load([frameNow(m.sim)]);
  // 골 장면: 골문 쪽으로 화면이 살짝 다가가고, 골망이 출렁임
  function goalCam(k) {
    if (calm) return;
    const right = SX(pitch.ball()[0]) > 52.5, gx = right ? 104.2 : 0.8;
    netFx.innerHTML = [0, 1, 2].map(i => `<path class="net-wave" style="animation-delay:${i * 0.12}s" d="M${gx} 30.3 Q${(gx + (right ? 2.4 : -2.4)).toFixed(1)} 34 ${gx} 37.7"/>`).join("")
      + `<circle class="net-burst" cx="${gx}" cy="34" r="2"/>`;
    svg.classList.remove("cam-l", "cam-r"); void svg.getBoundingClientRect();
    svg.classList.add(right ? "cam-r" : "cam-l");
    clearTimeout(svg._cam);
    svg._cam = setTimeout(() => { svg.classList.remove("cam-l", "cam-r"); netFx.innerHTML = ""; }, 1500);
  }
  function setHalf(second) {
    if (second === flipped) return;
    flipped = second;
    const a = root.querySelector("#atk");
    a.textContent = flipped ? "◀ 공격 방향" : "공격 방향 ▶";
    a.classList.remove("swap"); void a.offsetWidth; a.classList.add("swap");
    pitch.setFlip(flipped);
  }

  // 경기 전 선발 명단: 경기장 위 점과 같은 순서·번호
  // 전남 대표: 이름 뒤에 소속 학교 (광양 쇠울중 같은)
  const schoolOf = n => (m.lineup.find(l => l.name === n) || {}).school;
  const byPos = pos => players.filter(x => x.team === "us" && x.pos === pos).map(x => `${x.me ? "<b class='me-n'>" : ""}${x.number} ${esc(x.name)}${x.me ? "</b>" : ""}${!x.me && schoolOf(x.name) ? `<small class="sch">(${esc(String(schoolOf(x.name)).replace(/\s*U-15$/, ""))})</small>` : ""}`).join(", ");
  feed.innerHTML = `<li class="lineup"><span class="mn">선발</span><span>
    <b>GK</b> ${byPos("GK")}<br><b>DF</b> ${byPos("DF")}<br><b>MF</b> ${byPos("MF")}<br><b>FW</b> ${byPos("FW")}
    </span></li>`;

  // 교체 투입 / 부상 교체 때 점의 주인 바꾸기
  function swapToken(tok, who, me) {
    tok.name = who.name; tok.number = who.number; tok.me = me;
    const el = dotEls[tok.id];
    el.classList.toggle("me", me);
    el.querySelector(".no").textContent = who.number;
    if (me) raiseMe();
  }

  // 전광판은 중계 문장이 골 장면에 도착했을 때 바뀜 (엔진은 한 번의 공격을 미리 다 계산해 둠)
  let shown = [0, 0], shownMin = null, lastScore = "0 : 0";
  // 흐름 막대: 가운데에서 왼쪽(우리)·오른쪽(상대)으로 차오름. 크게 기울면 빛남 (§102)
  let shownFlow = m.flow || 0, lastFlowSide = 0;
  const flowEl = root.querySelector("#flow");
  const updateFlow = () => {
    const f = Math.max(-1, Math.min(1, shownFlow)), side = f >= 0.45 ? 1 : f <= -0.45 ? -1 : 0;
    flowEl.style.setProperty("--us", Math.sqrt(Math.max(0, f)).toFixed(2));    // 제곱근: 작은 흐름도 눈에 보이게
    flowEl.style.setProperty("--them", Math.sqrt(Math.max(0, -f)).toFixed(2));
    flowEl.classList.toggle("hot-us", side === 1); flowEl.classList.toggle("hot-them", side === -1);
    if (side !== lastFlowSide) { lastFlowSide = side; flowEl.setAttribute("aria-label", `경기 흐름: ${side === 1 ? "우리 쪽" : side === -1 ? "상대 쪽" : "팽팽"}`); }
  };
  const updateBoard = () => {
    updateFlow();
    const sc = root.querySelector("#sc"), now = `${shown[0]} : ${shown[1]}`;
    sc.textContent = now;
    if (now !== lastScore) { lastScore = now; sc.classList.remove("bump"); void sc.offsetWidth; sc.classList.add("bump"); }
    root.querySelector("#clock").textContent = m.done ? "종료" : soOn ? "승부차기" : `${shownMin ?? m.minute}'`;
  };
  // 승부차기: 경기장 위 ○✕ 기록판 (중계 줄이 그 킥에 도착할 때 바뀜)
  // 승부차기 시작 그림: 2.6초 동안 떴다가 사라짐 (누르면 바로 닫힘)
  function soCard() {
    const wrap = root.querySelector("#pitch");
    if (!wrap || wrap.querySelector(".so-card")) return;
    wrap.insertAdjacentHTML("beforeend", `<div class="so-card" aria-hidden="true"><img src="assets/img/${fx.jn ? "ev_jn_shootout" : "ev_shootout"}.webp" alt="" onerror="this.onerror=null;this.src='assets/img/ev_shootout.webp'"><b>승부차기</b></div>`);
    const el = wrap.querySelector(".so-card");
    const bye = () => el.remove();
    el.addEventListener("animationend", bye); el.addEventListener("click", bye);
    setTimeout(bye, 3200);
  }
  function soBoard(so) {
    const wrap = root.querySelector("#pitch");
    let el = wrap.querySelector(".so-board");
    if (!el) { wrap.insertAdjacentHTML("beforeend", `<div class="so-board" role="status" aria-label="승부차기 기록"></div>`); el = wrap.querySelector(".so-board"); }
    const n = Math.max(5, so.us.length, so.them.length);
    const row = (name, arr) => `<div class="so-row"><span class="so-name">${esc(name)}</span>${Array.from({ length: n }, (_, i) => `<i class="${arr[i] === true ? "ok" : arr[i] === false ? "no" : ""}">${arr[i] === true ? "○" : arr[i] === false ? "✕" : ""}</i>`).join("")}<b class="num">${arr.filter(Boolean).length}</b></div>`;
    el.innerHTML = row(fx.usName || TEAM_NAME, so.us) + row(fx.opponent.name, so.them);
  }
  // 해설 칸 크기가 바뀔 때(선택 창, 타이밍, 하프타임) 맨 아래를 보고 있었으면 계속 맨 아래로
  let stick = true;
  feed.addEventListener("scroll", () => { stick = feed.scrollTop + feed.clientHeight >= feed.scrollHeight - 6; }, { passive: true });
  if (typeof ResizeObserver === "function") new ResizeObserver(() => { if (stick) feed.scrollTop = feed.scrollHeight; }).observe(feed);
  function addLine(l) {
    if (l.silent || !l.t) return;
    const li = document.createElement("li");
    li.className = LINE_CLASS[l.k] || "";
    li.innerHTML = `<span class="mn num">${l.minute}'</span><span>${ICON[l.k] || ""}${esc(l.t)}</span>`;
    feed.appendChild(li);
    feed.scrollTop = feed.scrollHeight;
  }
  // 골 배너: 중계 화면 아래쪽 띠 (골문 앞 장면을 가리지 않게) + 득점한 선수 바둑알에 빛 (§103)
  function banner(word, cls, who = "") {
    flash.innerHTML = `<div class="gf-band"><b class="gf-word">${esc(word)}</b>${who ? `<span class="gf-who">${who}</span>` : ""}</div>`;
    flash.className = `goal-flash ${cls}`;
    flash.hidden = false;
  }
  function scorerOf(l) {
    const G = m.goalsLog, i = l?.score ? l.score[0] + l.score[1] - 1 : -1;
    if (G[i] && l.t?.includes(G[i].name)) return G[i];
    for (let j = G.length - 1; j >= 0; j--) if (l?.t?.includes(G[j].name)) return G[j];
    return G[i] || null;
  }
  function goalFlash(k, l = null) {
    const g = scorerOf(l), team = k === "goal-them" ? "them" : "us";
    const tok = g && players.find(x => x.name === g.name && x.team === team);
    const who = g ? `${tok ? `<i class="gf-no">${tok.number}</i>` : ""}${esc(g.name)}<i class="gf-min">${l?.minute ?? g.minute}'</i>` : "";
    banner(k === "goal-them" ? "실점" : "GOAL", k === "goal-them" ? "against" : k === "goal-me" ? "mine" : "", who);
    clearTimeout(flash._t);
    flash._t = setTimeout(() => { flash.hidden = true; }, 1700);
    if (tok && dotEls[tok.id]) { const el = dotEls[tok.id]; el.classList.remove("scorer"); void el.getBoundingClientRect(); el.classList.add("scorer", "cele"); clearTimeout(el._sc); el._sc = setTimeout(() => el.classList.remove("scorer"), 1800); clearTimeout(el._ce); el._ce = setTimeout(() => el.classList.remove("cele"), 3400); }
    goalCam(k);
    const scr = root.querySelector(".match-screen");
    scr.classList.remove("shake"); void scr.offsetWidth; scr.classList.add(k === "goal-them" ? "shake-soft" : "shake");
    setTimeout(() => scr.classList.remove("shake", "shake-soft"), 700);
    if (k === "goal-them") { sfx.play("concede"); buzz(40); }
    else { sfx.play("goal"); buzz(k === "goal-me" ? [70, 50, 70, 50, 160] : [60, 40, 120]); }
  }

  // 교체 투입 연출: 대기심의 번호판 + "경기에 투입됩니다"
  function subBoard(outNo) {
    const wrap = root.querySelector("#pitch");
    wrap.querySelector(".sub-board")?.remove();
    wrap.insertAdjacentHTML("beforeend", `<div class="sub-board" role="status">
      <div class="sb-panel">
        <div class="sb-head">SUBSTITUTION</div>
        <div class="sb-nums"><span class="sb-out"><i>OUT</i><b class="num">${esc(String(outNo || "–"))}</b></span><span class="sb-in"><i>IN</i><b class="num">${p.number}</b></span></div>
      </div>
      <div class="sb-msg"><span class="sb-name">${esc(p.name)}</span> 경기에 투입됩니다</div>
    </div>`);
    sfx.play("kickoff"); setTimeout(() => sfx.play("up"), 450);
    buzz([40, 60, 120]);
    const scr = root.querySelector(".match-screen");
    scr.classList.add("subbing");
    setTimeout(() => { wrap.querySelector(".sub-board")?.classList.add("out"); scr.classList.remove("subbing"); }, 2300);
    setTimeout(() => wrap.querySelector(".sub-board")?.remove(), 2800);
  }

  // 중계 줄 하나를 화면에 (골, 교체 같은 연출 포함)
  function showLine(l) {
    if (l.subIn) {
      const tok = players.find(x => x.team === "us" && x.name === l.outName) || players.find(x => x.subSlot);
      if (tok) swapToken(tok, { name: p.name, number: p.number }, true);
      subBoard(l.outNo);
      holdUntil = performance.now() + 2400;              // 번호판을 보는 동안 경기장도 잠깐 멈춤
      pitch.pause(true);
    }
    if (l.injuredOff) { const tok = players.find(x => x.me); if (tok) swapToken(tok, l.injuredOff, false); }
    addLine(l);
    cueLine(l);
    if (l.k === "me-good" || l.k === "me-bad") mePop(l.k === "me-good");
    if (l.score) shown = l.score.slice();
    if (l.flow != null) shownFlow = l.flow;
    if (l.minute != null) shownMin = l.minute;
    if (l.half2 || (l.minute != null && l.minute > HALF_MIN)) setHalf(true);   // 후반 킥오프 문장부터 진영 교체
    if (l.k?.startsWith("goal")) goalFlash(l.k, l);
    if (l.soStart) { soOn = true; controls(); soCard(); cue("pkReady"); }   // 승부차기는 건너뛸 수 없음 (결과만 보기 숨김)
    if (l.so) soBoard(l.so);
    if (l.soEnd) {
      banner(l.soEnd === "us" ? "승리!" : "탈락", l.soEnd === "us" ? "" : "against");
      clearTimeout(flash._t); flash._t = setTimeout(() => { flash.hidden = true; }, 1800);
      if (l.soEnd === "us") { sfx.play("goal"); buzz([60, 40, 120]); } else { sfx.play("concede"); buzz(40); }
    }
    updateBoard();
  }
  // 경기장 시계에 맞춰 중계 줄을 내보내고, 기록이 끝나면 다음을 이어 감
  pitch.onTime((clock, atEnd) => {
    if (paused || finished) return;
    const now = performance.now();
    if (holdUntil && now < holdUntil) return;
    if (holdUntil) { holdUntil = 0; pitch.pause(false); }
    const gap = GAP[speed];
    // 경기장 기록의 시각은 32비트 소수라 조금 작게 저장됨 (예: 111.1 → 111.0999985). 기록 간격(0.1초)보다 훨씬 작은 여유를 둬서 줄이 멈춰 있지 않게
    if (pend.length && (pend[0].ts ?? 0) <= clock + TS_EPS && now - lastShown >= gap) { showLine(pend.shift()); lastShown = now; }
    pitch.setSlow(pend.length > 3 && (pend[2].ts ?? 0) <= clock + TS_EPS ? 0.6 : 1);    // 읽을 줄이 많이 밀리면 경기장을 잠깐 천천히
    if (held && atEnd) { const r = held; held = null; pitch.load(r.frames, r.cut); pend.push(...r.lines); after = r.kind; return; }
    if (!atEnd) prefetch(clock);
    if (atEnd && !pend.length && !waiting && after) {
      const k = after; after = null;
      if (k === "line") return tick();
      if (k === "moment") return showMoment();
      if (k === "ht") { sfx.play("half"); return showHalftime(); }
      if (k === "ft") { sfx.play("full"); return end(); }
    }
  });
  // 엔진에서 다음 장면을 받아 경기장 기록과 중계 줄을 이어 붙임
  function tick() {
    if (paused || finished) return;
    waiting = true;
    const r = next(state, m);
    waiting = false;
    if (r.cut && pitch.clock() < pitch.end() - 0.05) { held = r; after = null; return; }   // 미리 받은 장면이 이어지지 않는 장면이면 지금 장면이 끝날 때 붙임
    pitch.load(r.frames, r.cut);
    pend.push(...r.lines);
    after = r.kind;
  }
  // 다음 장면 미리 받기: 지금 장면이 끝나기 1.5초 전에, 그리는 프레임 밖에서 (장면 사이에 바둑알이 멈칫하지 않게)
  let held = null, pre = 0;
  function prefetch(clock) {
    if (pre || waiting || after !== "line" || pend.length > 2 || clock < pitch.end() - 1.5) return;
    pre = setTimeout(() => { pre = 0; if (after === "line" && !waiting) tick(); }, 0);
  }

  // ── 경기 전 ──
  const statusLine = m.onPitch
    ? (m.status === "sub" ? STATUS_LABEL.bench : STATUS_LABEL[m.status])   // 교체 투입은 미리 알려 주지 않음
    : `${STATUS_LABEL[m.status]}${m.reason ? `: ${m.reason}` : ""}`;
  const voiceOn = m.status === "start" && tacticsVoice(state);        // 전술 발언권 (§106): 선발로 뛰는 경기에서만
  const barPct = v => Math.round(Math.max(5, Math.min(95, 50 + (v - 50) * 3)));
  ctl.innerHTML = `<div class="prematch">
    <div class="pm-me">
      <div class="pm-face">${img(faceOf(p, state.calendar.grade), p.name)}</div>
      <div><div class="pm-name">${p.number}. ${esc(p.name)} <span class="pos-tag ${p.position}">${p.position}</span></div>
        <div class="pm-status ${m.status === "start" ? "" : "off"}">${statusLine}</div></div>
    </div>
    ${(() => { const c = conditionOf(p); const mp = Math.round(c.match * 100);
      const role = m.status !== "start" ? "" : m.star >= 1 ? "에이스. 상대가 집중 견제합니다" : m.star >= 0.4 ? "핵심 선수" : "팀의 일원";
      const wx = { rain: "☔ 비, 미끄러운 잔디", hot: "☀️ 무더위", cold: "❄️ 매서운 추위", wind: "🌬️ 강한 바닷바람" }[m.weather];
      const sk = { night: "🌙 조명 경기", dusk: "🌇 해 질 녘" }[m.sky];
      return `<div class="pm-tags"><span class="cond ${c.cls}">컨디션 ${c.label}</span><span class="mute">선택 성공률 ${mp > 0 ? "+" : ""}${mp}%p</span>
        ${wx ? `<span class="chip wx">${wx}</span>` : ""}${sk ? `<span class="chip wx">${sk}</span>` : ""}
        ${m.status === "start" && !fx.sel && kickerBadges(state).length ? `<span class="chip kit" title="세트피스 전담">세트피스 ${kickerBadges(state).map(x => x.badge).join("·")}</span>` : ""}
        ${role ? `<span class="chip ${m.star >= 1 ? "kit" : ""}">영향력: ${role}</span>` : ""}</div>`; })()}
    ${m.talk ? `<div class="talk">
      <div class="talk-face">${img(staffFace(m, m.talk.who), "")}</div>
      <div><div class="talk-who">${esc(staffOf(m, m.talk.who))}</div>
        <p>"${esc(m.talk.text)}"</p>
        ${m.talk.tag ? `<span class="chip kit">지시: ${TAG_LABEL[m.talk.tag]}</span> <span class="mute" style="font-size:12px">같은 종류를 고르면 성공률 +4%p</span>` : ""}</div></div>` : ""}
    ${voiceOn ? `<div class="tac-pick" id="tacPick">
      <div class="tac-talk"><div class="talk-face">${img(staffFace(m, "coach"), "")}</div>
        <div><div class="talk-who">${esc(staffOf(m, "coach"))}</div>
        <p>"오늘은 어떻게 풀어가면 좋겠나? 상대는 ${esc(styleOf(m.fx.opponent.name).label)}. 네가 보기에 맞는 걸 골라 봐라."</p></div></div>
      <div class="tac-opts">${PRE_TACTICS.map(t => `<button class="tac-btn" data-tac="${t.k}"><b>${esc(t.label)}</b><small>${esc(t.desc)}</small></button>`).join("")}</div>
      <p class="tac-note mute">고르지 않고 킥오프해도 된다. 그때는 감독님이 정한 대로 간다.</p>
    </div>` : ""}
    ${fx.school ? `<div class="alert gold">🎓 오늘 ${esc(fx.school.name)}(${tierLabel(fx.school.tier)}) ${esc(fx.school.coach)}님이 직접 보러 오셨습니다. 상대는 고등학생이라 몸싸움이 버겁습니다.</div>` : ""}
    ${m.oppAce ? `<div class="alert">👀 주목할 상대: ${m.oppAce.pos} ${m.oppAce.number}번 ${esc(m.oppAce.name)} (${m.oppAce.grade}학년${m.oppAce.trait ? `, ${esc(m.oppAce.trait)}` : ""})</div>`
      : m.oppAceAbsent ? `<div class="alert">${esc(fillText("상대 에이스 {a|이/가} 오늘은 나오지 않습니다.", { a: m.oppAceAbsent }))}</div>` : ""}
    ${fx.sel && SEL_INTRO[fx.finale] ? `<div class="alert gold">${esc(fillText(SEL_INTRO[fx.finale], { coach: staffOf({ fx }, "coach"), school: fx.usName.replace(/ 1학년$/, ""), opp: fx.opponent.name.replace(/ 2학년$/, "") }))}</div>` : ""}
    ${fx.finale === "farewell" ? `<div class="alert gold">🧡 고흥FC 유니폼을 입는 마지막 경기. 관중석에 후배들과 부모님들이 와 있습니다.</div>` : ""}
    ${fx.jn ? `<div class="alert gold">🎽 전남 대표로 나선 전국소년체전 ${esc(fx.round)}. 도내 여러 학교에서 뽑힌 선수들과 함께 뜁니다. 감독은 ${esc(staffOf({ fx }, "coach"))}님이 맡으셨습니다.</div>` : ""}
    ${fx.ko ? `<div class="alert gold">지면 탈락입니다. 비기면 승부차기.</div>` : ""}
    ${fx.elementary ? `<div class="alert gold">🧒 오늘은 초등학교 팀과의 연습경기. 이겨야 본전, 지면 한동안 놀림감이다.</div>` : ""}
    <div class="power"><span>우리 전력</span><div class="pw"><i style="width:${barPct(m.ours)}%"></i></div>
      <span>상대 전력</span><div class="pw them"><i style="width:${barPct(m.theirs)}%"></i></div></div>
    <div class="ctl-row"><button class="btn btn-ghost" data-skip>결과만 보기</button><button class="btn btn-kit" data-start>${m.status === "start" ? "킥오프" : "경기 지켜보기"}</button></div>
  </div>`;
  ctl.querySelector("[data-start]").addEventListener("click", () => { setScene("bg_stadium", "match"); sfx.play("kickoff"); controls(); tick(); });
  ctl.querySelector("[data-skip]").addEventListener("click", skipAll);
  // 전술 발언권: 고른 전술을 이 경기의 베이스로 깔아 둔다 (경기 중 15초 지시와 따로 유지)
  const tacBox = ctl.querySelector("#tacPick");
  if (tacBox) tacBox.querySelectorAll("[data-tac]").forEach(b => b.addEventListener("click", () => {
    const k = b.dataset.tac;
    setBaseTactic(state, m, k);
    sfx.play("good");
    tacBox.querySelectorAll("[data-tac]").forEach(x => { x.classList.toggle("on", x === b); x.setAttribute("aria-pressed", String(x === b)); });
    tacBox.querySelector(".tac-note").innerHTML = `감독님 확정 · <b>${esc(TACTIC_NAME[k])}</b>${k === "steady" ? ` <span class="mute">감독님 신뢰 +1</span>` : ""}`;
  }));

  function controls() {
    ctl.innerHTML = `<div class="ctl-row">
      <button class="btn btn-ghost" data-pause>일시정지</button>
      <button class="btn btn-ghost" data-speed>${speed === "fast" ? "보통 속도" : "빠르게"}</button>
      ${soOn ? "" : `<button class="btn" data-skip>결과만 보기</button>`}</div>`;
    ctl.querySelector("[data-pause]").addEventListener("click", e => {
      paused = !paused; e.target.textContent = paused ? "계속" : "일시정지";
      pitch.pause(paused);
      if (!paused && !after && !pend.length && pitch.clock() >= pitch.end() - 1e-6) tick();
    });
    ctl.querySelector("[data-speed]").addEventListener("click", e => {
      speed = speed === "normal" ? "fast" : "normal"; e.target.textContent = speed === "fast" ? "보통 속도" : "빠르게";
      pitch.setSpeed(speed);
    });
    ctl.querySelector("[data-skip]")?.addEventListener("click", skipAll);
  }

  function showMoment() {
    const pd = m.pending;
    shownMin = m.minute; updateBoard();
    if (pd.sit?.id === "penalty" || pd.ctx?.cat === "set:pk") cue("pkReady");   // 내가 차는 페널티킥: 심장 박동 (§104)
    nameTags(pd.text, 6000);
    ctl.innerHTML = `<div class="moment" role="group" aria-label="선택">
      <p class="mo-text"><span class="num">${pd.so ? "PK" : `${m.minute}'`}</span> ${esc(pd.text)}</p>${glossOf(pd)}
      <div class="mo-choices">${pd.choices.map((c, i) => `<button class="mo-btn" data-c="${i}">
        <span>${c.signature ? `<b class="sigb">★ 특기</b> ` : ""}${esc(c.label)}${c.follow ? ` <b class="follow">지시</b>` : ""}${c.timing ? ` <b class="tmark" title="타이밍 버튼">⏱</b>` : ""}</span><span class="lv ${c.level === "높음" ? "hi" : c.level === "보통" ? "mid" : "lo"}">${c.level}</span></button>`).join("")}</div>
      <button class="linkbtn" data-autopick>알아서 하기</button>
    </div>`;
    ctl.classList.add("ask");
    feed.scrollTop = feed.scrollHeight;               // 선택 창이 커지면 해설 칸이 줄어드니 최신 줄이 보이게
    buzz(60);
    const pickIt = (i, timing = null) => {
      if (!m.pending || m.done) return;                 // 그 사이 '결과만 보기'를 눌렀으면 무시
      ctl.classList.remove("ask");
      const r = resolve(state, m, i, timing);
      controls();
      feed.scrollTop = feed.scrollHeight;
      paused = false; pitch.pause(false);
      pend.push(...r.lines);
      tick();                                          // 선택 결과가 경기장에서 이어짐
    };
    const choose = i => {
      const kind = pd.choices[i].timing;
      if (!kind || app.settings.timing === false) return pickIt(i);
      timingGame(kind, i, res => pickIt(i, res));
    };
    ctl.querySelectorAll("[data-c]").forEach(b => b.addEventListener("click", () => choose(+b.dataset.c)));
    ctl.querySelector("[data-autopick]").addEventListener("click", () => { m.autoNext = true; pickIt(autoChoice(m)); });
    ctl.querySelector("[data-c]").focus({ preventScroll: true });
  }

  // 결정적 장면: 움직이는 바늘을 초록 칸에 맞춰 누르기
  function timingGame(T, i, done) {
    const sv = getPath(p.stats, T.stat);
    const width = 16 + sv * 0.12;                       // 초록 칸 너비(%)
    const center = 30 + Math.random() * 40;
    const lo = center - width / 2, hi = center + width / 2, plo = center - width / 6, phi = center + width / 6;
    const period = 1300 - Math.min(400, sv * 3);         // 바늘 왕복 시간(ms)
    ctl.innerHTML = `<div class="timing">
      <p class="tm-title"><b>${T.label} 타이밍!</b> 바늘이 초록 칸에 올 때 누르세요</p>
      <div class="tbar"><i class="zone" style="left:${lo}%;width:${width}%"></i><i class="perfect" style="left:${plo}%;width:${phi - plo}%"></i><b class="needle" id="needle"></b></div>
      <button class="btn btn-kit btn-wide tm-btn" data-hit>${T.btn}</button></div>`;
    const needle = ctl.querySelector("#needle");
    const t0 = performance.now();
    let raf, fin = false, pos = 0;
    const loop = now => {
      const ph = ((now - t0) % period) / period;
      pos = ph < 0.5 ? ph * 200 : (1 - ph) * 200;
      needle.style.left = `${pos}%`;
      if (now - t0 > period * 3.2) return hit(true);
      raf = requestAnimationFrame(loop);
    };
    const hit = (timeout = false) => {
      if (fin) return; fin = true;
      cancelAnimationFrame(raf); document.removeEventListener("keydown", key);
      const res = timeout ? "miss" : pos >= plo && pos <= phi ? "perfect" : pos >= lo && pos <= hi ? "good" : "miss";
      sfx.play(res === "miss" ? "bad" : "good");
      ctl.querySelector(".timing").insertAdjacentHTML("beforeend", `<p class="tm-res ${res}">${{ perfect: "완벽한 타이밍! 성공률 크게 상승", good: "좋은 타이밍! 성공률 상승", miss: timeout ? "머뭇거렸다…" : "타이밍이 어긋났다…" }[res]}</p>`);
      setTimeout(() => done(res), 650);
    };
    const key = e => { if (e.code === "Space" || e.key === "Enter") { e.preventDefault(); hit(); } };
    document.addEventListener("keydown", key);
    ctl.querySelector("[data-hit]").addEventListener("pointerdown", e => { e.preventDefault(); hit(); });
    raf = requestAnimationFrame(loop);
  }

  function showHalftime() {
    const t = m.htTalk;
    const startBtn = (extra = "", secs = 8) => {
      let left = secs;
      ctl.innerHTML = `${extra}<div class="ctl-row"><button class="btn btn-kit btn-wide" data-second>${m.subbedOff ? "후반 지켜보기" : "후반 시작"} <span class="mute" id="htc">(${left})</span></button></div>`;
      const go = () => { clearInterval(iv); root.querySelector(".ht-scene")?.remove(); controls(); paused = false; pitch.pause(false); tick(); };
      const iv = setInterval(() => { left--; const c = ctl.querySelector("#htc"); if (c) c.textContent = `(${left})`; if (left <= 0) go(); }, 1000);
      ctl.querySelector("[data-second]").addEventListener("click", go);
    };
    if (!t) return startBtn();
    // 라커룸: 감독님이 나를 따로 불러서 하는 말과 내 대답 (경기장 자리에 라커룸 그림)
    // 그림은 전반 점수에 맞춰 (§108): 앞서면 _win, 비기면 draw, 지면 lose. 아직 없는 그림은 원래 그림으로 (intro.js BG_STANDIN)
    const lead = Math.sign(m.score[0] - m.score[1]);
    const htImg = m.fx.jn ? ["ev_jn_halftime_lose", "ev_jn_halftime", "ev_jn_halftime_win"][lead + 1] : ["ev_halftime", "ev_halftime_draw", "ev_halftime_win"][lead + 1];
    root.querySelector("#pitch").insertAdjacentHTML("beforeend", `<div class="ht-scene" aria-hidden="true"><img src="assets/img/${htImg}.webp" data-name="${htImg}" alt="" onerror="__bgFallback(this)"></div>`);
    const face = `<div class="talk-face">${img(staffFace(m, "coach"), "")}</div>`;
    ctl.innerHTML = `<div class="ht-talk ${t.mood}">
      <div class="ht-tag">${{ praise: "하프타임 · 칭찬", scold: "하프타임 · 쓴소리", calm: "하프타임 · 주문", off: "하프타임 · 교체" }[t.mood]}</div>
      <div class="talk">${face}<div><div class="talk-who">${esc(staffOf(m, "coach"))}</div><p>"${esc(t.text)}"</p></div></div>
      <div class="mo-choices">${t.choices.map((c, i) => `<button class="mo-btn" data-h="${i}"><span>${esc(c.label)}</span></button>`).join("")}</div>
    </div>`;
    ctl.classList.add("ask");
    buzz(40);
    // 라커룸 대답 뒤: 발언권이 있으면 후반 전술을 건의하는 단계가 한 번 더 나온다 (§106). 교체돼 나간 뒤에는 묻지 않음
    const htVoice = t.mood !== "off" && m.onPitch && !m.injured && tacticsVoice(state);
    // 전술을 묻는 말은 방금 오간 대답에 이어지게 (§108): "똑같이 하겠습니다"엔 '그대로 유지'를 먼저 골라 두고 의견만 묻는다
    const askLine = c => c?.keep ? `감독님이 덧붙이신다. "흐름 좋으니까 그대로 가자. 근데 뛰어 보니까 어떠냐?"`
      : t.mood === "scold" ? `감독님이 작전판을 두드리신다. "그래서, 후반은 어떻게 풀 거냐?"`
      : `감독님이 다시 물으신다. "후반은 어떻게 갈까?"`;
    const afterTalk = (html, c) => {
      startBtn(html + (htVoice ? `<div class="tac-pick" id="htTac">
        <div class="tac-head"><b>후반 전술</b><span class="mute">${esc(askLine(c))}</span></div>
        <div class="tac-opts">${HT_TACTICS.map(x => `<button class="tac-btn" data-ht-tac="${x.k}"><b>${esc(x.label)}</b><small>${esc(x.desc)}</small></button>`).join("")}</div>
        <p class="tac-note mute">안 골라도 지금 전술 그대로 후반이 시작된다.</p></div>` : ""), htVoice ? 14 : 8);   // 네 가지를 읽고 고를 시간
      const box = ctl.querySelector("#htTac");
      if (!box) return;
      if (c?.keep) {   // '그대로 유지'가 먼저 골라져 있음 (바꾸면 다른 것을 누르면 됨)
        const hold = box.querySelector('[data-ht-tac="hold"]');
        if (hold) { hold.classList.add("on"); hold.setAttribute("aria-pressed", "true"); box.querySelector(".tac-note").innerHTML = `감독님 생각 · <b>${esc(TACTIC_NAME.hold)}</b> · 바꾸려면 다른 전술을 누른다`; }
      }
      box.querySelectorAll("[data-ht-tac]").forEach(b => b.addEventListener("click", () => {
        const k = b.dataset.htTac;
        setBaseTactic(state, m, k);
        sfx.play("good");
        box.querySelectorAll("[data-ht-tac]").forEach(x => { x.classList.toggle("on", x === b); x.setAttribute("aria-pressed", String(x === b)); });
        box.querySelector(".tac-note").innerHTML = `후반 전술 확정 · <b>${esc(TACTIC_NAME[k])}</b>`;
      }));
    };
    ctl.querySelectorAll("[data-h]").forEach(b => b.addEventListener("click", () => {
      const r = applyHalftime(state, m, +b.dataset.h);
      ctl.classList.remove("ask");
      sfx.play(t.mood === "scold" || t.mood === "off" ? "half" : "good");
      const buff = m.htBuff ? `<span class="chip kit">후반 ${m.htBuff.tag ? `${TAG_LABEL[m.htBuff.tag]} 선택` : "모든 선택"} 성공률 +${Math.round(m.htBuff.bonus * 1000) / 10}%p</span>` : "";
      afterTalk(`<div class="ht-talk ${t.mood}"><div class="talk">${face}<div><div class="talk-who">${esc(staffOf(m, "coach"))}</div><p>"${esc(r?.reply || "")}"</p>${buff}</div></div></div>`, t.choices[+b.dataset.h]);
    }));
    ctl.querySelector("[data-h]")?.focus({ preventScroll: true });
  }

  function skipAll() {
    finished = true; after = null;
    root.querySelector(".ht-scene")?.remove();
    setScene("bg_stadium", "match");
    ctl.classList.remove("ask");
    pend.forEach(addLine); pend = [];
    m.record = false;
    const before = m.feed.length;
    autoPlay(state, m, { untilShootout: true });
    const L2 = m.feed.slice(before);
    shown = m.score.slice(); shownFlow = m.flow || 0;
    if (m.so && !m.done) {                              // 승부차기는 건너뛰지 않음: 그 앞까지만 넘기고 경기장에서 이어 봄
      const i = L2.findIndex(l => l.soStart);
      L2.slice(0, Math.max(0, i)).forEach(addLine);
      m.record = true; finished = false; paused = false;
      pitch.jump(frameNow(m.sim)); pitch.pause(false);
      pend.push(...L2.slice(Math.max(0, i)));
      controls(); updateBoard();
      after = "line";
      return;
    }
    L2.forEach(addLine);
    pitch.jump(frameNow(m.sim));
    end();
  }

  function end() {
    finished = true;
    const before = m.feed.length;
    const res = finishMatch(state, m);
    if (!fx.practice) track("match", { state, m, res });   // 청백전은 기록하지 않음
    m.feed.slice(before).forEach(addLine);
    shown = m.score.slice(); shownFlow = m.flow || 0;
    updateBoard();
    const resCls = { 승: "W", 무: "D", 패: "L" }[res.result];
    const goals = m.goalsLog.map(g => `<li class="${g.team}"><span class="min num">${g.minute}'</span><span>⚽ ${esc(g.name)}${g.assist ? ` <span class="mute">(도움 ${esc(g.assist)})</span>` : ""}</span></li>`).join("");
    const us = fx.usName || TEAM_NAME, rt = res.rating, rc = rt >= 7.5 ? "hi" : rt >= 6.5 ? "mid" : "lo";
    const chips = [res.goals ? `<span class="pm-chip g">⚽ ${res.goals}골</span>` : "", res.assists ? `<span class="pm-chip">🅰️ ${res.assists}도움</span>` : "",
      m.my.decisions ? `<span class="pm-chip">선택 ${m.my.successes}/${m.my.decisions} 성공</span>` : "", res.subbedOff ? `<span class="pm-chip">하프타임 교체</span>` : ""].join("");
    ctl.innerHTML = `<div class="postmatch pm2 ${resCls}">
      <div class="pm-hero">
        <div class="pm-comp">${esc([res.comp, res.round].filter(Boolean).join(" · "))}</div>
        <div class="pm-score">
          <div class="pm-tm">${fx.jn || fx.sel ? crest(us, { size: 44 }) : `<img class="pm-logo" src="assets/img/logo.png" alt="">`}<span>${esc(us)}</span></div>
          <div class="pm-big num"><span class="a">${res.gf}</span><i>:</i><span class="b">${res.ga}</span></div>
          <div class="pm-tm">${crest(res.opponent, { size: 44 })}<span>${esc(res.opponent)}</span></div>
        </div>
        <span class="pm-res">${{ W: "승리", D: "무승부", L: "패배" }[resCls]}</span>
        ${res.shootout ? `<div class="pm-so mute">승부차기 ${res.shootout.us} : ${res.shootout.them}${res.shootout.win ? " · 승부차기 승리" : ""}</div>` : ""}
      </div>
      ${res.minutes > 0 ? `<div class="pm-me">
          <div class="pm-ring ${rc}" style="--p:${Math.max(0, Math.min(1, (rt - 3) / 7)).toFixed(3)}"><b class="num">${rt.toFixed(1)}</b></div>
          <div><div class="pm-t1">내 경기</div><div class="pm-t2">${STATUS_LABEL[res.status]} · ${res.minutes}분</div><div class="pm-chips">${chips}</div></div>
          ${res.mom ? `<div class="pm-stamp" aria-label="경기 최우수 선수"><div>경기 최우수<span>MOM</span></div></div>` : ""}
        </div>` : `<p class="pm-out">${esc(res.reason || STATUS_LABEL[res.status])}</p>`}
      ${goals ? `<ul class="pm-goals2">${goals}</ul>` : ""}
      <div class="pm-foot">
      ${m.mom && !res.mom ? `<p class="pm-mom">🏅 경기 최우수 선수: ${m.mom.team === "them" ? `${esc(res.opponent)} ` : ""}<b>${esc(m.mom.name)}</b></p>` : ""}
      ${m.teamRatings?.length ? `<details class="pm-team"><summary>우리 팀 평점 보기</summary><ul>${m.teamRatings.map(t => `<li class="${t.me ? "me" : ""}">
        <span class="pos-tag ${t.pos === "GK" ? "" : t.pos}">${t.pos}</span><span class="num">${t.number}</span><span class="nm">${esc(t.name)}${t.name === m.mom?.name && m.mom.team === "us" ? " ★" : ""}</span>
        <b class="rt num ${t.r >= 7.5 ? "hi" : t.r >= 6.5 ? "mid" : "lo"}">${t.r.toFixed(1)}</b></li>`).join("")}</ul></details>` : ""}
      ${res.notes.length ? `<ul class="pm-notes">${res.notes.map(n => `<li>${esc(n)}</li>`).join("")}</ul>` : ""}
      <p class="mute" style="font-size:13px;margin:0">${fx.practice ? "연습 경기라 능력치와 기록에는 남지 않습니다." : "감독님 면담과 경기 기록은 메시지함에 왔습니다."}</p>
      <button class="btn btn-kit btn-wide" data-done>${fx.jn && state.jnCup?.alive && !p.condition.injury ? `다음 경기로 (${["1회전", "준결승", "결승"][state.jnCup.stage]})` : fx.practice ? "홈으로" : "이번 주 마무리"}</button>
      </div>
    </div>`;
    if (res.mom) setTimeout(() => sfx.play("stamp"), 1350);         // 도장이 내려앉는 순간
    ctl.querySelector("[data-done]").addEventListener("click", () => { stopGuide?.(); ro?.disconnect(); removeEventListener("resize", fitPitch); iso.destroy(); pitch.destroy(); onDone(res); });
    ctl.querySelector("[data-done]").focus({ preventScroll: true });
  }
}

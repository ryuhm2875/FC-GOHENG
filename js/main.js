// 진입점: 화면 전환, 저장, 한 주 진행
import { newGame, saveTo, readSlot, summaryOf, loadSettings, saveSettings, isImportant } from "./state.js";
import { playMinigame, statFor } from "./ui/minigames.js";
import { getPath } from "./rng.js";
import { turnInfo, label } from "./engine/calendar.js";
import { beginWeek, endWeek, planReady, SLOTS, slotLocked, actionAllowed, currentFixture, playClubWhileAway } from "./engine/week.js";
import { prepareMatch } from "./engine/match.js";
import { welcomeMails } from "./engine/advice.js";
import { birthdayWeek } from "./engine/birthday.js";
import { initRelations } from "./engine/relations.js";
import { showMatch } from "./ui/match.js";
import { startTutorial } from "./ui/tutorial.js";
import { ACTION_MAP } from "../data/actions.js";
import { renderCreate } from "./ui/create.js";
import { renderIntro } from "./ui/intro.js";
import { homeView, playerView, teamView, scheduleView, inboxView, unreadMail, avatarOf, ago, mailList } from "./ui/views.js";
import { ask, eventModal, actionPicker, weekReport, mailModal, saveModal, numberModal, yearModal, meetingModal, noticeModal } from "./ui/modals.js";
import { scoutReportModal } from "./ui/report.js";
import { esc } from "./ui/util.js";
import { admissionModal, nationalModal, detailModal, showEnding, galleryModal } from "./ui/career.js";
import { hallModal, checkAchievements } from "./ui/hall.js";
import { rankModal } from "./ui/rank.js";
import { setScene, enter, preload, SCENES } from "./ui/fx.js";
import { sfx } from "./ui/sfx.js";
import { bgm } from "./ui/bgm.js";
import { login, logout, checkAccess, resume, watch, track, flush, pushSave, session, signup, signupOpen, onNotice, ackNotice } from "./net/online.js";
import { addPendingBoost, takePendingBoost } from "./net/notice.js";
import { renderLogin, renderSignup, renderLock, renderLoading } from "./ui/login.js";

// 메뉴 아이콘 (선으로 그린 SVG)
const ICONS = {
  home: '<path d="M3 11 12 4l9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  player: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4.5 4.5-7 8-7s7 2.5 8 7"/>',
  team: '<circle cx="8.5" cy="8.5" r="3.2"/><circle cx="16.5" cy="9.5" r="2.6"/><path d="M2.5 20c.8-3.8 3.4-6 6-6s5.2 2.2 6 6M14.5 14.3c3 0 5.6 1.9 6.5 5.7"/>',
  schedule: '<rect x="3.5" y="5" width="17" height="16" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  inbox: '<path d="M4 5h16v11H9l-5 4z"/>',
};
const soundIcon = on => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/>${on ? '<path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>' : '<path d="M16 9.5l5 5M21 9.5l-5 5"/>'}</svg>`;
const musicIcon = on => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 17.5V6l10-2v11.5"/><circle cx="6.5" cy="17.5" r="2.5"/><circle cx="16.5" cy="15.5" r="2.5"/>${on ? "" : '<path d="M3 3l18 18"/>'}</svg>`;
const icon = k => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${ICONS[k]}</svg>`;
const NAV = [["home", "홈"], ["player", "선수"], ["team", "팀"], ["schedule", "일정"], ["inbox", "메시지"]];

const app = {
  root: document.getElementById("app"),
  state: null,
  view: "title",
  sub: { ptab: "stats", sgrade: null, ttab: "rel" },
  draft: null,
  settings: loadSettings(),

  go(view) { this.view = view; this._enter = true; window.scrollTo(0, 0); this.render(); this._enter = false; },   // 맨 위로 올리는 건 render 전에 (뒤에 하면 화면이 잡아 둔 자리를 덮어씀)
  toTitle() { this.state = null; this.go("title"); },

  startGame(player) {
    this.state = newGame(player);
    welcomeMails(this.state);
    birthdayWeek(this.state, turnInfo(this.state));      // 입단 첫 주가 생일 주간인 경우
    track("newGame", { state: this.state });
    applyPendingBoost();                                     // 타이틀에서 받은 선생님 사기 보너스
    this.saveTo("auto");
    flush(true); pushSave(true);
    this.go("home");
    this.toast(`${player.name}, 등번호 ${this.state.player.number}번으로 입단했습니다`);
    startTutorial(this);                                     // 첫 주 튜토리얼 (환영 → 청백전 → 홈 안내)
  },
  // 청백전(연습 경기): 상태를 복사해서 치르고 버림 → 능력치·기록·랭킹·업적 그대로
  practice(done) {
    const copy = JSON.parse(JSON.stringify(this.state));
    const fx = { comp: "practice", compLabel: "고흥FC 청백전", round: "연습 경기", official: false, tournament: false, ko: false, practice: true, usName: "A조",
      opponent: { id: "B", name: "B조", strength: 50, color: "#F3F5FB", color2: "#1F2C8F" } };
    const m = prepareMatch(copy, turnInfo(copy), fx);
    const papp = Object.create(this); papp.state = copy;
    this.view = "match";
    window.scrollTo(0, 0);
    showMatch(papp, m, () => { this.view = "home"; done(); });
  },
  load(state) {
    if (!state.relations.people) initRelations(state);     // 이전 저장 파일 보정
    this.state = state;
    this.sub = { ptab: "stats", sgrade: null, ttab: "rel" };
    if (applyPendingBoost()) this.saveTo("auto");           // 타이틀에서 받은 선생님 사기 보너스
    this.go("home");
    this.toast("불러왔습니다");
    if (state.finished) { showEnding(this); return; }
    if (state.pending) this.pendingFlow(() => { this.saveTo("auto"); this.eventChain(() => this.render()); });   // 번호·진학을 고른 뒤 그 주 이야기까지 이어서
    else if (state.pendingEvent) this.eventChain(() => this.render());
  },
  // 남은 이벤트를 차례로 보여 줌 (같은 주 두 번째 이야기까지)
  eventChain(done) {
    const s = this.state;
    if (!s?.pendingEvent) { done(); return; }
    eventModal(this, () => {
      this.saveTo("auto");
      if (s.finished) { showEnding(this); return; }   // 퇴부·그만두기: 졸업 전에 이 자리에서 엔딩 (§149)
      this.render(); this.eventChain(done);
    });
  },
  summary() { return summaryOf(this.state, turnInfo(this.state)); },
  saveTo(where) { return saveTo(where, this.state, this.summary()); },

  toggleMusic() {
    this.settings.music = !this.settings.music; saveSettings(this.settings);
    bgm.set(this.settings.music);
    this.toast(this.settings.music ? "배경음악을 켰습니다" : "배경음악을 껐습니다");
    document.querySelectorAll("[data-music]").forEach(b => { b.innerHTML = musicIcon(this.settings.music); b.setAttribute("aria-pressed", this.settings.music); });
  },

  toggleSound() {
    this.settings.sound = !this.settings.sound; saveSettings(this.settings);
    sfx.set(this.settings.sound);
    if (this.settings.sound) sfx.play("good");
    this.toast(this.settings.sound ? "효과음을 켰습니다" : "효과음을 껐습니다");
    document.querySelectorAll("[data-sound]").forEach(b => { b.innerHTML = soundIcon(this.settings.sound); b.setAttribute("aria-pressed", this.settings.sound); });
  },

  showReport(r) { if (r) scoutReportModal(this, r); },          // 주간 보고의 '지금 보기' (§135)

  toast(msg) {
    const t = document.getElementById("toast");
    t.textContent = msg; t.classList.add("show");
    clearTimeout(this._t); this._t = setTimeout(() => t.classList.remove("show"), 2600);
  },

  render() {
    if (["title", "intro", "create"].includes(this.view)) setScene(null);
    if (this.view !== "match" && this.view !== "ending") bgm.play("home");
    if (this.view === "title") { renderTitle(this); pumpNotice(); return; }
    if (this.view === "intro") return renderIntro(this, () => this.go("create"));
    if (this.view === "create") return renderCreate(this);
    if (this.view === "match" || this.view === "ending") return;   // 경기·엔딩 화면이 직접 그립니다
    renderShell(this);
    pumpNotice();
  },

  advance() {
    const s = this.state;
    if (s.pending) { this.pendingFlow(() => this.render()); return; }
    if (!planReady(s)) { this.toast("이번 주 빈 칸을 먼저 채워 주세요"); return; }
    s.lastPlan = { ...s.plan };
    track("plan", { state: s, plan: s.plan });
    this.runMinigames().then(() => this.startWeek());
  },

  // 등번호 선택, 진학 상담, 대표 발표처럼 꼭 거쳐야 하는 창
  pendingFlow(done) {
    const t = this.state.pending?.type;
    if (t === "number") numberModal(this, done);
    else if (t === "admission") admissionModal(this, done);
    else if (t === "national") nationalModal(this, done);
    else if (t === "detail") detailModal(this, done);
    else done();
  },

  // 미니게임이 있는 훈련을 차례로 진행하고 칸별 배율을 남김
  async runMinigames() {
    const s = this.state;
    s.planMult = null;
    if (!this.settings.minigame) return;
    const mult = {};
    for (const slot of SLOTS) {
      if (slotLocked(s, slot.id)) continue;
      const a = ACTION_MAP[s.plan[slot.id]];
      if (!a?.minigame || !actionAllowed(s, a).ok) continue;
      const r = await playMinigame(a.minigame, getPath(s.player.stats, statFor(a.minigame)), `${slot.label}, ${a.label}`);
      mult[slot.id] = r.mult;
    }
    s.planMult = Object.keys(mult).length ? mult : null;
  },

  startWeek() {
    const s = this.state;
    const ctx = beginWeek(s);
    // 전남 대표 소년체전은 이기면 같은 주에 다음 경기로 바로 이어짐
    const play = fx => {
      const m = prepareMatch(s, ctx.info, fx);
      this.view = "match";
      window.scrollTo(0, 0);
      showMatch(this, m, result => {
        const nx = fx.jn && result?.result === "승" ? currentFixture(s) : null;
        if (nx?.jn) return meetingModal(this, nx, () => play(nx));   // 준결승·결승 전에도 대기실 미팅 (§83)
        this.view = "home"; this.finishWeek(ctx, result);
      });
    };
    if (ctx.fx?.clubAway) playClubWhileAway(s, ctx.info, ctx.fx);   // 소년체전 주간: 고흥FC 리그 경기는 나 없이 (§84)
    if (ctx.fx) meetingModal(this, ctx.fx, () => play(ctx.fx));   // 경기 전 미팅 장면 → 경기
    else this.finishWeek(ctx, null);
  },

  finishWeek(ctx, result) {
    const s = this.state;
    const rep = endWeek(s, ctx, result);
    this.saveTo("auto");
    track("week", { state: s }); flush(); pushSave();
    try { checkAchievements(this); } catch (e) { console.warn(e); }   // 업적 (이 기기에 남음)
    this.render();
    window.scrollTo(0, 0);
    weekReport(this, rep, () => {
      const chain = [];
      if (rep.yearEnd) chain.push(next => yearModal(this, rep.yearEnd, next));
      if (s.pending) chain.push(next => this.pendingFlow(next));
      if (s.pendingEvent) chain.push(next => this.eventChain(next));   // 한 주에 이야기가 두 개일 수도 있음
      if (rep.graduation && rep.recap) chain.push(next => yearModal(this, rep.recap, next, { final: true }));   // 졸업식 전에 중3 시즌 결산
      if (rep.graduation) chain.push(() => showEnding(this));
      const run = () => { const f = chain.shift(); if (f) f(() => { this.saveTo("auto"); pushSave(); this.render(); run(); }); };
      this.render();
      run();
    });
  },

  repeatPlan() {
    const s = this.state;
    for (const slot of SLOTS) {
      if (slotLocked(s, slot.id)) continue;
      const id = s.lastPlan?.[slot.id];
      if (id && actionAllowed(s, ACTION_MAP[id]).ok) s.plan[slot.id] = id;
    }
    this.render();
  },
};

// ── 선생님 공지 · 개인 멘트 (관리자 페이지에서 보냄) ──
// 로그인할 때와 게임 중 3분마다 js/net/online.js 가 알려 줍니다. 경기 화면이나 다른 창이 떠 있으면
// 그게 끝난 뒤에 띄우고, 한 번 본 공지는 그 기기에서 다시 띄우지 않습니다.
const noticeQueue = [];
const noticeShown = new Set();
let noticeOpen = false, noticeTimer = 0;
function queueNotice(n, kind) {
  const k = kind === "me" ? "me" : "all";
  if (!n?.id || noticeShown.has(n.id) || noticeQueue.some(q => q.n.id === n.id)) return;
  const item = { n, kind: k };
  const at = k === "all" ? noticeQueue.findIndex(q => q.kind === "me") : -1;   // 전체 공지를 먼저
  if (at >= 0) noticeQueue.splice(at, 0, item); else noticeQueue.push(item);
  pumpNotice();
}
function noticeBusy() {
  if (noticeOpen || !noticeQueue.length) return true;
  if (app.view === "match" || app.view === "ending") return true;                 // 경기 화면은 끝난 뒤에
  return !!document.querySelector("#modal-root .backdrop:not(.backdrop-gone)");   // 다른 창 뒤에 (그 창이 닫히면 다시 시도)
}
function pumpNotice() {
  clearTimeout(noticeTimer);
  if (noticeBusy()) { if (noticeQueue.length) noticeTimer = setTimeout(pumpNotice, 4000); return; }
  const item = noticeQueue.shift();
  noticeOpen = true; noticeShown.add(item.n.id);
  noticeModal(app, item.n, item.kind, () => {
    noticeOpen = false;
    const got = applyNoticeBoost(item.n);
    ackNotice(item.n);
    if (item.n.boost > 0) {
      if (got > 0) app.toast(`사기 +${got}`);
      else if (app.state && !app.state.finished) app.toast("사기는 이미 가득 차 있습니다");   // 게임이 없으면 다음에 시작할 때로 미룸 (공지 창에서 미리 알림)
    }
    setTimeout(pumpNotice, 260);            // 닫히는 동안 다음 창이 겹치지 않게
  });
}
// 사기 보너스: 진행 중인 게임이 있으면 그 자리에서 반영하고 바로 저장. 아직 게임이 없으면 기기에 모아 두었다가 시작·재개할 때
function applyNoticeBoost(n) {
  const s = app.state;
  if (!n.boost) return 0;
  if (!s || s.finished || !s.player?.condition) { addPendingBoost(session()?.sid, n.boost); return 0; }
  const c = s.player.condition, before = c.morale || 0;
  c.morale = Math.min(100, Math.max(0, before + n.boost));
  const d = Math.round(c.morale - before);
  if (d > 0) {
    app.saveTo("auto"); pushSave(true);
    if (!["title", "intro", "create", "match", "ending"].includes(app.view)) app.render();
  }
  return d;
}
// 게임을 시작하거나 이어할 때, 아직 못 받은 사기 보너스를 한 번에 반영
function applyPendingBoost() {
  const sid = session()?.sid, s = app.state;
  if (!sid || !s || s.finished || !s.player?.condition) return 0;
  const b = takePendingBoost(sid);
  if (!b) return 0;
  const c = s.player.condition, before = c.morale || 0;
  c.morale = Math.min(100, Math.max(0, before + b));
  const d = Math.round(c.morale - before);
  if (d > 0) setTimeout(() => app.toast(`선생님 공지의 사기 +${d}`), 1600);
  return d;
}
onNotice(queueNotice);

function renderTitle(app) {
  const auto = readSlot("auto");
  const cont = auto && !auto.state.finished;
  app.root.innerHTML = `<main class="fc-title" id="ft">
    <div class="ft-bg"><picture><source media="(orientation: portrait)" srcset="assets/img/title_m.webp"><img src="assets/img/title.webp" data-name="title" alt="" onerror="__bgFallback(this)"></picture><span class="ft-streak s1"></span><span class="ft-streak s2"></span><span class="ft-streak s3"></span></div>
    <div class="ft-brand">
      <img class="ft-logo" src="assets/img/logo.png" alt="고흥FC 엠블럼">
      <div class="ft-words"><span class="ft-kicker">GOHEUNG FC U-15</span><h1 class="ft-name">DREAM <br class="ft-br">PROJECT</h1><p class="ft-ko">고흥FC 드림 프로젝트</p></div>
    </div>
    <button class="ft-press" id="press">화면을 눌러 시작</button>
    <nav class="ft-menu" id="menu" hidden>
      ${cont ? `<button class="ft-tile main" data-continue><span class="ft-t">이어하기</span><span class="ft-s">${esc(auto.summary)}</span></button>` : ""}
      <button class="ft-tile ${cont ? "" : "main"}" data-new><span class="ft-t">새 커리어</span><span class="ft-s">중학교 1학년, 입단 첫날부터</span></button>
      <div class="ft-sub">
        <button class="ft-tile" data-loadmenu><span class="ft-t">불러오기</span><span class="ft-s">저장 슬롯, 저장 코드</span></button>
        <button class="ft-tile" data-gallery><span class="ft-t">엔딩 도감</span><span class="ft-s">지금까지 본 엔딩</span></button>
        <button class="ft-tile" data-hall><span class="ft-t">기록실</span><span class="ft-s">졸업생 카드와 업적</span></button>
        <button class="ft-tile" data-rank><span class="ft-t">랭킹</span><span class="ft-s">모두의 선수 순위</span></button>
      </div>
    </nav>
    ${session() ? `<p class="ft-user">${esc(session().sid ? `${session().sid}${session().name ? ` ${session().name}` : ""}` : "선생님")}${session().admin ? `<a class="ft-admin" href="admin.html" data-admin>관리자</a>` : ""}<button data-logout>로그아웃</button></p>` : ""}
    <p class="ft-foot">made by 류봉두</p>
    <button class="snd-btn ft-snd" data-sound aria-label="효과음" aria-pressed="${app.settings.sound}">${soundIcon(app.settings.sound)}</button>
    <button class="snd-btn ft-mus" data-music aria-label="배경음악" aria-pressed="${!!app.settings.music}">${musicIcon(app.settings.music)}</button>
  </main>`;
  const r = app.root;
  const open = () => { r.querySelector("#ft").classList.add("open"); r.querySelector("#press").hidden = true; const m = r.querySelector("#menu"); m.hidden = false; m.querySelector("button").focus({ preventScroll: true }); document.removeEventListener("keydown", key); };
  const key = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } };
  document.addEventListener("keydown", key);
  r.querySelector("#press").addEventListener("click", open);
  r.querySelector("#ft").addEventListener("click", e => { if (!e.target.closest("button")) open(); });
  r.querySelector("[data-continue]")?.addEventListener("click", () => app.load(auto.state));
  r.querySelector("[data-new]").addEventListener("click", async () => {
    if (cont && !(await ask("새로 시작하면 자동 저장이 덮어씌워집니다.\n슬롯에 저장해 둔 게임은 그대로 남습니다.", "새로 시작"))) return;
    app.draft = null; app.go("intro");
  });
  r.querySelector("[data-loadmenu]").addEventListener("click", () => saveModal(app, { loadOnly: true }));
  r.querySelector("[data-gallery]").addEventListener("click", () => galleryModal());
  r.querySelector("[data-hall]").addEventListener("click", () => hallModal());
  r.querySelector("[data-rank]").addEventListener("click", () => rankModal());
  r.querySelector("[data-sound]").addEventListener("click", e => { e.stopPropagation(); app.toggleSound(); });
  r.querySelector("[data-music]").addEventListener("click", e => { e.stopPropagation(); app.toggleMusic(); });
  r.querySelector("[data-admin]")?.addEventListener("click", e => e.stopPropagation());   // 선생님 계정: 관리자 페이지로 (같은 로그인으로 바로)
  r.querySelector("[data-logout]")?.addEventListener("click", async e => {
    e.stopPropagation();
    if (!(await ask("로그아웃할까요?\n자동 저장된 진행은 서버에 있어 다시 로그인하면 이어서 할 수 있습니다.\n슬롯 저장, 엔딩 도감, 업적, 기록실은 이 기기에만 남습니다.", "로그아웃"))) return;
    await pushSave(true); logout(); boot();
  });
}

// ── 화면을 열 때 자동 스크롤 ──
// 단톡방은 최신 글(맨 아래), 일정은 이번 주가 보이게 잡습니다. 화면이 바뀌며 높이가 늦게 바뀌어도
// (진입 연출·글꼴 로딩) 자리를 다시 잡고, 그 사이 사용자가 직접 움직이면 그대로 둡니다.
let heldScroll = null;
function holdScroll(pin) {
  if (heldScroll) heldScroll();
  let raf = 0, timer = 0, stopped = false;
  const run = () => { if (!stopped) pin(); };
  const stop = () => {
    stopped = true;
    if (heldScroll === stop) heldScroll = null;
    cancelAnimationFrame(raf); clearTimeout(timer);
    ["wheel", "touchstart", "keydown"].forEach(t => window.removeEventListener(t, stop, true));
  };
  heldScroll = stop;
  ["wheel", "touchstart", "keydown"].forEach(t => window.addEventListener(t, stop, true));
  run();
  raf = requestAnimationFrame(() => { run(); raf = requestAnimationFrame(run); });
  if (document.fonts?.ready?.then) document.fonts.ready.then(run);
  timer = setTimeout(() => { run(); stop(); }, 800);
}

// 단톡방 맨 아래 글: 화면 아래에 붙은 메뉴(.nav)에 가리지 않게 그 위까지
function scrollChatEnd(el) {
  if (!el || !el.isConnected) return;
  const navH = document.querySelector(".nav")?.offsetHeight || 0;
  const bottom = el.getBoundingClientRect().bottom + window.scrollY;
  window.scrollTo(0, Math.max(0, Math.round(bottom + navH + 8 - window.innerHeight)));
}

function renderShell(app) {
  if (heldScroll) heldScroll();   // 앞 화면이 잡아 둔 자동 스크롤은 여기서 끝냅니다
  const s = app.state;
  const info = turnInfo(s);
  const unread = unreadMail(s);   // 단톡방 글은 빼고 셈 (§74)
  let main = "";
  if (app.view === "home") main = homeView(s, { minigame: app.settings.minigame });
  if (app.view === "player") main = playerView(s, app.sub.ptab);
  if (app.view === "team") main = teamView(s, app.sub.ttab);
  if (app.view === "schedule") main = scheduleView(s, app.sub.sgrade || s.calendar.grade);
  if (app.view === "inbox") { main = inboxView(s, app.sub.itab || "mail"); if (app.sub.itab === "group") s.inbox.forEach(m => { if (m.kind === "group") m.read = true; }); }

  setScene("bg_home", app.view === "home" ? "home" : "dim");
  const when = info ? label(info) : "졸업";
  const flip = app._when && app._when !== when;
  app._when = when;
  app.root.innerHTML = `<div class="shell">
    <header class="topbar">
      <img class="tb-logo" src="assets/img/logo.png" alt="">
      <div class="tb-when ${flip ? "flip" : ""}"><div class="when">${when}</div><div class="phase">${info ? info.phaseLabel : ""}</div></div>
      <nav class="tabs-top" aria-label="메뉴">${NAV.map(([k, l]) => `<button data-nav="${k}" ${app.view === k ? `aria-current="page"` : ""}>${l}${k === "inbox" && unread ? `<span class="badge num">${unread}</span>` : ""}</button>`).join("")}</nav>
      <span class="spacer"></span>
      <button class="snd-btn" data-music aria-label="배경음악" aria-pressed="${!!app.settings.music}">${musicIcon(app.settings.music)}</button>
      <button class="snd-btn" data-sound aria-label="효과음" aria-pressed="${app.settings.sound}">${soundIcon(app.settings.sound)}</button>
      <button class="btn btn-sm btn-ghost" data-savemenu>저장</button>
    </header>
    <nav class="nav" aria-label="메뉴">${NAV.map(([k, l]) =>
      `<button data-nav="${k}" ${app.view === k ? `aria-current="page"` : ""}>${icon(k)}<span>${l}</span>${k === "inbox" && unread ? `<span class="dot" aria-label="안 읽은 메시지 ${unread}개"></span>` : ""}</button>`).join("")}</nav>
    <main class="main">${main}</main>
  </div>`;

  const r = app.root;
  if (app._enter) enter(r.querySelector(".main"));
  if (!app._pre) { app._pre = true; preload(SCENES); }
  r.querySelector("[data-sound]").addEventListener("click", () => app.toggleSound());
  r.querySelector("[data-music]").addEventListener("click", () => app.toggleMusic());
  r.querySelectorAll("[data-nav]").forEach(b => b.addEventListener("click", () => { if (b.dataset.nav === "inbox") app.sub.itab = "mail"; app.go(b.dataset.nav); }));
  r.querySelectorAll("[data-go]").forEach(b => b.addEventListener("click", () => { if (b.dataset.itab) app.sub.itab = b.dataset.itab; else if (b.dataset.go === "inbox") app.sub.itab = "mail"; app.go(b.dataset.go); }));
  r.querySelector("[data-savemenu]").addEventListener("click", () => saveModal(app));
  r.querySelectorAll("[data-slot]").forEach(b => b.addEventListener("click", () => actionPicker(app, b.dataset.slot)));
  r.querySelectorAll("[data-flip]").forEach(b => b.addEventListener("click", () => { const on = !b.classList.contains("flipped"); b.classList.toggle("flipped", on); b.setAttribute("aria-pressed", String(on)); }));   // 선수 카드 뒤집기
  r.querySelector("[data-advance]")?.addEventListener("click", () => app.advance());
  r.querySelector("[data-repeat]")?.addEventListener("click", () => app.repeatPlan());
  r.querySelector("[data-mgtoggle]")?.addEventListener("click", () => {
    app.settings.minigame = !app.settings.minigame; saveSettings(app.settings);
    app.toast(app.settings.minigame ? "훈련할 때 미니게임을 합니다" : "미니게임 없이 B등급으로 진행합니다"); app.render();
  });
  r.querySelectorAll("[data-report]").forEach(b => b.addEventListener("click", () => { const rp = (s.career?.scoutReports || [])[+b.dataset.report]; if (rp) scoutReportModal(app, rp); }));   // 스카우트 리포트 (§135)
  r.querySelectorAll("[data-ptab]").forEach(b => b.addEventListener("click", () => { app.sub.ptab = b.dataset.ptab; app.render(); }));
  r.querySelectorAll("[data-ttab]").forEach(b => b.addEventListener("click", () => { app.sub.ttab = b.dataset.ttab; app.render(); }));
  r.querySelectorAll("[data-sgrade]").forEach(b => b.addEventListener("click", () => { app.sub.sgrade = +b.dataset.sgrade; app.render(); }));
  r.querySelector("[data-readall]")?.addEventListener("click", () => { s.inbox.forEach(m => { if (m.kind !== "group") m.read = true; }); app.render(); });
  r.querySelectorAll(".tabs2 [data-itab]").forEach(b => b.addEventListener("click", () => { app.sub.itab = b.dataset.itab; app.render(); }));
  r.querySelectorAll("[data-mail]").forEach(b => b.addEventListener("click", () => {
    const m = s.inbox.find(x => x.id === b.dataset.mail);
    if (!m) return;
    const list = mailList(s); if (!list.includes(m)) list.unshift(m);   // 메일함에 보이는 순서 그대로 (읽음 표시 전에 정함), 단톡방 글은 안 섞임 (§86)
    m.read = true;
    const when = x => { const ti = turnInfo({ calendar: { turn: x.turn } }); return [ago(x, s), ti ? `중${ti.grade} ${ti.month}월 ${ti.week}주차` : ""].filter(Boolean).join(" · "); };
    mailModal(m, { list, onRead: () => app.render(), avatar: avatarOf, when, important: isImportant }); app.render();
  }));
  const nowWeek = app.view === "schedule" ? r.querySelector(".week.now") : null;
  if (nowWeek) holdScroll(() => nowWeek.scrollIntoView({ block: "center" }));                       // 일정은 이번 주가 가운데 보이게
  const chat = app.view === "inbox" && app.sub.itab === "group" ? r.querySelector("#groupchat") : null;
  if (chat) holdScroll(() => scrollChatEnd(chat));                                                  // 단톡방은 최신 글(맨 아래)부터 보이게
}

// ── 전체 화면 버튼 (모든 화면 오른쪽 위) ──
(function fullscreenButton() {
  const d = document, el = d.documentElement;
  const can = !!(el.requestFullscreen || el.webkitRequestFullscreen);
  const isFs = () => !!(d.fullscreenElement || d.webkitFullscreenElement);
  const standalone = matchMedia("(display-mode: standalone), (display-mode: fullscreen)").matches || navigator.standalone;
  if (standalone) return;                                       // 홈 화면 앱으로 열었으면 이미 전체 화면
  const b = d.createElement("button");
  b.className = "fs-btn"; b.type = "button"; b.setAttribute("aria-label", "전체 화면");
  const ICON_ON = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>`;
  const ICON_OFF = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/></svg>`;
  const paint = () => { b.innerHTML = isFs() ? ICON_OFF : ICON_ON; b.title = isFs() ? "전체 화면 끄기" : "전체 화면"; };
  paint();
  b.addEventListener("click", async () => {
    try {
      if (isFs()) await (d.exitFullscreen || d.webkitExitFullscreen).call(d);
      else if (can) await (el.requestFullscreen || el.webkitRequestFullscreen).call(el, { navigationUI: "hide" });
      else app.toast("아이폰은 사파리 공유 버튼 → '홈 화면에 추가'로 열면 전체 화면이 됩니다");
    } catch { app.toast("이 브라우저에서는 전체 화면을 쓸 수 없습니다"); }
  });
  d.addEventListener("fullscreenchange", paint); d.addEventListener("webkitfullscreenchange", paint);
  d.body.appendChild(b);
})();

sfx.set(app.settings.sound);
bgm.set(app.settings.music);

// ── 학번 로그인과 입장 확인 (js/net/online.js) ──
// 게임이 닫혀 있거나(관리자 페이지 스위치) 차단된 학번이면 들어갈 수 없습니다. 인터넷이 없으면 들어갈 수 없습니다.
// 다만 선생님이 '오프라인 허용'을 켜 준 학생은 인터넷이 없어도 이 기기에 저장하며 플레이합니다 (js/net/online.js checkAccess).
async function boot(notice = "") {
  // 개발용: 내 컴퓨터(localhost)에서 ?dev 를 붙여 열면 로그인 없이 (기록도 남지 않음)
  if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && new URLSearchParams(location.search).has("dev")) { app.render(); return; }
  renderLoading(app.root);
  const r = await checkAccess();
  if (r.ok) {
    await resume();
    watch(lock);
    app.state = null; app.view = "title"; app.render();
    return;
  }
  if (r.kind === "login" || r.kind === "relogin") {
    if (r.kind === "relogin") logout();
    const canJoin = await signupOpen();                    // 관리자 페이지에서 가입을 열어 두었으면 가입 버튼
    const showLogin = () => renderLogin(app.root, { notice: notice || r.message || "", onLogin: async (id, pw) => { await login(id, pw); boot(); },
      onSignupView: canJoin ? () => renderSignup(app.root, { onSignup: async (sid, nm, pw, pw2) => { await signup(sid, nm, pw, pw2); boot(); }, onBack: showLogin }) : null });
    showLogin();
    return;
  }
  lock(r);
}
// 들어갈 수 없을 때 (게임 중에 닫혀도 여기로. 진행은 자동 저장되어 있음)
function lock(r) {
  if (r.kind === "relogin") { logout(); boot(r.message); return; }
  document.getElementById("modal-root").innerHTML = "";
  app.state = null; app.view = "title";
  setScene(null); bgm.play("home");
  renderLock(app.root, r, { onRetry: () => boot(), onOther: () => { logout(); boot(); } });
}
boot();
window.gfc = app; // 개발 확인용

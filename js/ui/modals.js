// 팝업: 행동 고르기, 주간 결과, 메시지, 저장, 등번호, 학년 마무리, 졸업
import { ACTIONS, CATEGORIES } from "../../data/actions.js";
import { STAT_LABEL, POS_EDGE } from "../../data/player.js";
import { actionAllowed, numberChoices, chooseNumber, POPULAR, SLOTS } from "../engine/week.js";
import { STATUS_LABEL } from "../engine/match.js";
import { ovr } from "../engine/team.js";
import { readSlot, saveTo, deleteSlot, exportCode, importCode } from "../state.js";
import { esc, fl, signed, img, faceOf, fillText } from "./util.js";
import { eventView, eventVars, chooseEvent, reqOk, reqText } from "../engine/events.js";
import { track, session } from "../net/online.js";
import { meetingScript, applyMeeting } from "../engine/advice.js";
import { STAFF } from "../../data/roster.js";
import { JN_STAFF } from "../engine/jn.js";
import { reduced, countUp } from "./fx.js";
import { sfx } from "./sfx.js";
import { crest } from "./crest.js";
import { turnInfo } from "../engine/calendar.js";

// 하복 그림이 따로 있는 학교 장면: 6~9월엔 <이름>_s 그림을 씁니다 (반팔 + 검정 반바지)
const SUMMER_BG = new Set(["ev_art", "ev_cafeteria", "ev_classroom_talk", "ev_cooking", "ev_counsel", "ev_doze", "ev_exam", "ev_gate",
  "ev_groupwork", "ev_hallway", "ev_lab", "ev_library", "ev_present", "ev_seatmate", "ev_window"]);
const SUMMER_MONTHS = [6, 7, 8, 9];
export function seasonBg(state, name) {
  if (!name || !SUMMER_BG.has(name)) return name;
  const m = turnInfo(state)?.month;
  return SUMMER_MONTHS.includes(m) ? `${name}_s` : name;
}

const root = () => document.getElementById("modal-root");

export function openModal(html, mount, { dismissable = true, onClose, scene = null, cls = "" } = {}) {
  const el = document.createElement("div");
  el.className = `backdrop ${scene ? "scened" : ""} ${cls}`;
  // 세로 휴대폰: 흐린 배경(bgblur) 위에 그림 전체를 화면 위쪽에 보여 줌 (가로 화면에서는 bgblur 숨김)
  el.innerHTML = (scene ? `<div class="ev-scene" aria-hidden="true"><img class="bgblur" src="assets/img/${scene}.webp" data-name="${scene}" alt="" onerror="__bgFallback(this)"><img class="scene-main" src="assets/img/${scene}.webp" data-name="${scene}" alt="" onerror="__bgFallback(this)"></div>` : "")
    + `<div class="sheet" role="dialog" aria-modal="true">${html}</div>`;
  root().appendChild(el);
  let closed = false;
  const close = () => {
    if (closed) return; closed = true;
    document.removeEventListener("keydown", onKey);
    // 닫힐 때 살짝 가라앉으며 사라짐 (그동안 눌리지 않게 이름을 바꿔 둠)
    if (reduced()) el.remove();
    else {
      el.inert = true; el.setAttribute("aria-hidden", "true");
      el.className = el.className.replace(/\bbackdrop\b/, "backdrop-gone");
      el.querySelector(".sheet")?.classList.replace("sheet", "sheet-gone");
      setTimeout(() => el.remove(), 230);
    }
    onClose?.();
  };
  const onKey = e => { if (e.key === "Escape" && dismissable) close(); };
  document.addEventListener("keydown", onKey);
  if (dismissable) el.addEventListener("click", e => { if (e.target === el) close(); });
  el.querySelectorAll("[data-close]").forEach(b => b.addEventListener("click", close));
  mount?.(el, close);
  el.querySelector("button, input, textarea")?.focus({ preventScroll: true });
  return close;
}

// 브라우저 confirm() 대신 쓰는 확인 창 (일부 환경에서 confirm이 막혀 있음)
export function ask(message, okLabel = "확인") {
  return new Promise(resolve => {
    let ok = false;
    openModal(`<p style="font-size:16px;margin:4px 0 18px;white-space:pre-line">${esc(message)}</p>
      <div style="display:flex;gap:10px"><button class="btn btn-ghost" style="flex:1" data-close>취소</button>
      <button class="btn btn-kit" style="flex:1" data-ok>${esc(okLabel)}</button></div>`,
      (el, close) => el.querySelector("[data-ok]").addEventListener("click", () => { ok = true; close(); }),
      { onClose: () => resolve(ok) });
  });
}

// ── 행동 고르기 ─────────────────────
function fxLine(a) {
  const parts = Object.entries(a.gains).sort((x, y) => y[1] - x[1]).slice(0, 3).map(([k]) =>
    `<span class="up">▲ ${k === "position" ? "포지션 능력치" : STAT_LABEL[k]}</span>`);
  if (a.fatigue) parts.push(`<span class="${a.fatigue > 0 ? "down" : "up"}">피로 ${a.fatigue > 0 ? "+" : ""}${a.fatigue}</span>`);
  if (a.morale) parts.push(`<span class="up">사기 +${a.morale}</span>`);
  if (a.coach) parts.push(`<span class="up">감독 신뢰 ▲</span>`);
  if (a.academicLoss) parts.push(`<span class="down">학업 ▼</span>`);
  if (a.heal) parts.push(`<span class="up">회복 빨라짐</span>`);
  if (a.rel) parts.push(...Object.keys(a.rel).map(k => `<span class="up">${{ friend: "친구", rival: "라이벌", mentor: "선배", junior: "후배" }[k]} 관계 ▲</span>`));
  if (a.minigame) parts.push(`<span class="mute">🎮</span>`);
  return parts.join("");
}

export function actionPicker(app, slotId) {
  const state = app.state;
  let cat = ACTIONS.find(a => a.id === state.plan[slotId])?.cat || (state.player.condition.injury ? "rest" : "personal");
  const slot = SLOTS.find(s => s.id === slotId);
  const order = state.order?.turn === state.calendar.turn && !state.order.none ? state.order : null;
  const html = () => `<button class="close" data-close aria-label="닫기">×</button>
    <h2>${slot.label}</h2><p class="sub">무엇을 할까요?</p>
    <div class="tabs" role="tablist">${CATEGORIES.map(c => `<button role="tab" data-cat="${c.id}" aria-selected="${c.id === cat}">${c.label}</button>`).join("")}</div>
    <div class="acts">${ACTIONS.filter(a => a.cat === cat).map(a => {
      const ok = actionAllowed(state, a);
      if (!ok.ok && a.injured === "only") return "";
      return `<button class="act ${state.plan[slotId] === a.id ? "sel" : ""}" data-act="${a.id}" ${ok.ok ? "" : "disabled"}>
        <span class="n">${a.icon} ${a.label}${ok.ok ? "" : ` <small class="mute">(${ok.reason})</small>`}${ok.ok && order?.acts?.includes(a.id) ? ` <span class="chip kit order-chip">📋 지시</span>` : ""}</span>
        <span class="d">${esc(fillText(a.desc, eventVars(state)))}</span><span class="fx">${fxLine(a)}</span></button>`;
    }).join("")}</div>`;
  openModal(html(), function mount(el, close) {
    el.querySelectorAll("[data-cat]").forEach(b => b.addEventListener("click", () => {
      cat = b.dataset.cat; el.querySelector(".sheet").innerHTML = html(); mount(el, close);
      el.querySelectorAll("[data-close]").forEach(x => x.addEventListener("click", close));
    }));
    el.querySelectorAll("[data-act]").forEach(b => b.addEventListener("click", () => {
      state.plan[slotId] = b.dataset.act; close(); app.render();
    }));
  });
}

// ── 주간 결과 ───────────────────────
export function weekReport(app, rep, done) {
  const m = rep.match;
  const resCls = m ? { 승: "W", 무: "D", 패: "L" }[m.result] : "";
  const ups = rep.deltas.filter(d => d.d > 0);
  const downs = rep.deltas.filter(d => d.d < 0);
  const crossed = d => fl(d.to) > fl(d.from);
  const html = `<h2>${rep.title}</h2>
    <p class="sub">${rep.actions.length ? rep.actions.join(", ") : "경기 주간"}</p>
    ${m ? `<div class="scoreline">
        <span class="tm">${esc(m.usName || "고흥FC")}</span><span class="sc num">${m.gf} : ${m.ga}</span><span class="tm">${esc(m.opponent)}</span>
        <span style="grid-column:1/-1;font-size:13px"><span class="badge-res ${resCls}">${m.result}</span>
        ${m.comp}${m.round ? ` ${m.round}` : ""}. ${m.minutes > 0
          ? `${STATUS_LABEL[m.status]} ${m.minutes}분, 평점 <b>${m.rating.toFixed(1)}</b>${m.goals ? `, ⚽ ${m.goals}골` : ""}${m.assists ? `, 🅰️ ${m.assists}도움` : ""}`
          : (m.reason || STATUS_LABEL[m.status])}</span></div>` : ""}
    ${m?.edge ? `<div class="alert gold">${POS_EDGE[app.state.player.position]?.icon || ""} ${esc(m.edge)}</div>` : ""}
    ${rep.minigames ? `<div class="mg-sum">🎮 ${Object.entries(rep.minigames).map(([k, v]) => `${SLOTS.find(x => x.id === k).label} <b class="mg-grade g${{ 1.5: "S", 1.25: "A", 1: "B", 0.8: "C" }[v]}">${{ 1.5: "S", 1.25: "A", 1: "B", 0.8: "C" }[v]}</b>`).join(" ")}</div>` : ""}
    ${rep.exam ? `<div class="alert gold">📝 ${rep.exam.name}${rep.exam.tier ? `: ${rep.exam.tier}` : " 끝"}</div>` : ""}
    ${rep.injury ? `<div class="alert">🩹 ${rep.injury.label}. ${rep.injury.weeks}주 정도 쉬어야 합니다.</div>` : ""}
    ${rep.recovered ? `<div class="alert gold">💪 부상에서 회복했습니다.</div>` : ""}
    ${rep.order ? `<div class="alert ${rep.order.ok ? "gold" : ""}">${esc(rep.order.text)}</div>` : ""}
    ${rep.camp ? `<div class="alert gold">⛺ 합숙 훈련 주간: 훈련 효과 1.2배</div>` : ""}
    ${rep.scene ? `<div class="rep-scene" aria-hidden="true"><img src="assets/img/${esc(rep.scene)}.webp" alt="" onerror="this.parentNode.remove()"></div>`
      : (rep.traits || []).some(t => t.id === "lateBloom") ? `<div class="rep-scene" aria-hidden="true"><img src="assets/img/ev_measure.webp" alt="" onerror="this.parentNode.remove()"></div>` : ""}
    ${(rep.traits || []).map(t => `<div class="alert gold trait-new">✨ 새 특성 <b>${esc(t.label)}</b>: ${esc(t.desc)}</div>`).join("")}
    ${rep.body ? `<div class="alert gold">📏 신체 측정: 키가 ${rep.body.cm}cm 자랐습니다.</div>` : ""}
    ${[...new Set((rep.awards || []).map(a => a.label))].map(lb => `<div class="alert gold award-new">🏅 ${esc(lb)} 개인상<br>${rep.awards.filter(a => a.label === lb).map(a =>
      `<b>${{ scorer: "⚽", assist: "🅰️", best11: "⭐", mvp: "🏆" }[a.kind] || ""} ${esc(a.name.slice(lb.length + 1))}</b>${a.kind === "scorer" || a.kind === "assist" ? ` <small>${esc(a.stat)}</small>` : ""}`).join(" · ")}</div>`).join("")}
    ${rep.scoutReport ? `<div class="alert gold">📋 고교 스카우트 리포트${rep.scoutReport.kind === "mid" ? " (1차)" : " (최종)"}가 도착했습니다. ${app.showReport ? `<button class="linkbtn" data-rep-open>지금 보기</button>` : ""}</div>` : ""}
    <div class="result-list">
      ${ups.slice(0, 8).map((d, i) => `<div class="r" style="--i:${i}"><span>${d.label}</span><span class="num mute">${fl(d.from)} → <b style="color:var(--chalk)" data-from="${fl(d.from)}" data-to="${fl(d.to)}">${fl(d.to)}</b></span>
        <span class="num up pop" style="min-width:44px;text-align:right">${crossed(d) ? "▲ " : ""}${signed(d.d)}</span></div>`).join("")}
      ${downs.slice(0, 3).map(d => `<div class="r"><span>${d.label}</span><span class="num mute">${fl(d.from)} → ${fl(d.to)}</span>
        <span class="num down" style="min-width:44px;text-align:right">${signed(d.d)}</span></div>`).join("")}
      ${Math.abs(rep.coachDelta) >= 0.5 ? `<div class="r"><span>감독 신뢰</span><span></span><span class="num ${rep.coachDelta > 0 ? "up" : "down"}">${signed(rep.coachDelta)}</span></div>` : ""}
    </div>
    ${rep.mails.length ? `<p class="mute" style="font-size:13px">💬 새 메시지 ${rep.mails.length}개</p>` : ""}
    <button class="btn btn-kit btn-wide" data-close>확인</button>`;
  openModal(html, el => {
    el.querySelectorAll("[data-to]").forEach((b, i) => countUp(b, +b.dataset.from, +b.dataset.to, { delay: 180 + i * 70 }));
    if (m) sfx.play(m.result === "승" ? "good" : m.result === "패" ? "bad" : "tap");
    if ((rep.traits || []).length || (rep.awards || []).length) setTimeout(() => sfx.play("up"), 300);
    el.querySelector("[data-rep-open]")?.addEventListener("click", e => { e.currentTarget.remove(); app.showReport?.(rep.scoutReport); });   // 한 번만 (창이 겹쳐 쌓이지 않게)
  }, { onClose: done, cls: "report" });
}

// list: 메시지함 순서(위에서 아래) 그대로. 이전 = 목록에서 위, 다음 = 목록에서 아래
export function mailModal(m, { list = [m], onRead, avatar = () => "💬", when = () => "", important = () => false } = {}) {
  let i = Math.max(0, list.indexOf(m)), key = null;
  openModal(`<button class="close" data-close aria-label="닫기">×</button><div class="mail-view" id="mv"></div>
    <div class="mail-nav"><button class="btn btn-ghost" data-prev>◀ 이전</button><span class="mail-pos num" id="mpos"></span><button class="btn btn-ghost" data-next>다음 ▶</button></div>
    <button class="btn btn-wide" data-close>닫기</button>`, (el, close) => {
    const view = el.querySelector("#mv"), pos = el.querySelector("#mpos"), prev = el.querySelector("[data-prev]"), next = el.querySelector("[data-next]");
    const show = (k, dir = 0) => {
      i = Math.max(0, Math.min(list.length - 1, k));
      const cur = list[i];
      if (!cur.read) { cur.read = true; onRead?.(); }
      view.innerHTML = `<div class="mv-head"><span class="mv-av" aria-hidden="true">${avatar(cur)}</span>
          <span class="mv-who"><b>${esc(cur.from)}</b><span class="mv-when">${esc(when(cur))}</span></span></div>
        <h2 class="mv-title">${important(cur) ? `<span class="imp">중요</span>` : ""}${esc(cur.title)}</h2>
        <div class="mv-body mail-body">${esc(cur.body)}</div>`;   // 보낸 사람 · 제목 · 내용을 칸으로 나눔
      view.classList.remove("in-l", "in-r"); void view.offsetWidth; if (dir) view.classList.add(dir > 0 ? "in-r" : "in-l");
      const left = list.filter(x => !x.read).length;
      pos.textContent = `${i + 1} / ${list.length}${left ? ` · 안 읽음 ${left}` : ""}`;
      prev.disabled = i === 0; next.disabled = nextIdx() < 0;
      next.textContent = left ? "안 읽은 메시지 ▶" : "다음 ▶";
      el.querySelector(".sheet").scrollTop = 0;
    };
    // '다음'은 안 읽은 메시지로 바로 건너뜀 (뒤쪽 먼저, 없으면 앞쪽에서). 다 읽었으면 바로 다음 메시지
    function nextIdx() {
      const n = list.length;
      for (let d = 1; d < n; d++) { const k = (i + d) % n; if (!list[k].read) return k; }
      return i < n - 1 ? i + 1 : -1;
    }
    const goNext = () => { const k = nextIdx(); if (k >= 0) show(k, 1); };
    prev.addEventListener("click", () => show(i - 1, -1));
    next.addEventListener("click", goNext);
    key = e => { if (e.key === "ArrowLeft") show(i - 1, -1); if (e.key === "ArrowRight") goNext(); };
    document.addEventListener("keydown", key);
    // 손가락으로 옆으로 밀어도 넘어감
    let sx = null, sy = null;
    view.addEventListener("touchstart", e => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
    view.addEventListener("touchend", e => {
      if (sx == null) return;
      const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
      if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) { if (dx < 0) goNext(); else show(i - 1, -1); }
      sx = null;
    });
    show(i);
  }, { onClose: () => document.removeEventListener("keydown", key) });
}

// ── 저장 ────────────────────────────
export function saveModal(app, { loadOnly = false } = {}) {
  const fmt = t => new Date(t).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
  const html = () => {
    const rows = ["auto", 1, 2, 3].map(w => {
      const d = readSlot(w);
      const name = w === "auto" ? "자동 저장" : `슬롯 ${w}`;
      return `<div class="saveslot"><div><div class="t">${name}</div>
        <div class="s">${d ? `${esc(d.summary)} (${fmt(d.savedAt)})` : "비어 있음"}</div></div>
        <div class="b">
          ${!loadOnly && w !== "auto" && app.state ? `<button class="btn btn-sm btn-kit" data-save="${w}">저장</button>` : ""}
          ${d ? `<button class="btn btn-sm" data-load="${w}">불러오기</button>` : ""}
          ${d && w !== "auto" && !loadOnly ? `<button class="btn btn-sm btn-ghost" data-del="${w}" aria-label="${name} 지우기">지우기</button>` : ""}
        </div></div>`;
    }).join("");
    return `<button class="close" data-close aria-label="닫기">×</button>
      <h2>${loadOnly ? "불러오기" : "저장과 불러오기"}</h2>
      <p class="sub">${session()?.sid ? "매주 자동 저장되고, 자동 저장은 서버에도 올라가 다른 기기에서 이어 할 수 있습니다." : "매주 자동 저장됩니다."} 슬롯 저장은 이 기기의 이 브라우저에만 남습니다.</p>
      <div class="slot-list">${rows}</div>
      <h2 style="font-size:17px;margin-top:20px">다른 기기로 옮기기</h2>
      <p class="sub">저장 코드를 복사해 다른 기기에서 붙여 넣으면 이어서 할 수 있습니다.</p>
      ${app.state && !loadOnly ? `<button class="btn btn-sm" data-export>저장 코드 만들기</button>` : ""}
      <textarea class="code" placeholder="저장 코드를 여기에 붙여 넣으세요" aria-label="저장 코드"></textarea>
      <button class="btn btn-sm" data-import style="margin-top:8px">코드로 불러오기</button>
      ${app.state && !loadOnly ? `<hr style="border:0;border-top:1px solid var(--line);margin:20px 0">
        <button class="btn btn-ghost btn-wide" data-title>타이틀 화면으로</button>` : ""}`;
  };
  openModal(html(), function mount(el, close) {
    const re = () => { el.querySelector(".sheet").innerHTML = html(); mount(el, close); el.querySelectorAll("[data-close]").forEach(x => x.addEventListener("click", close)); };
    el.querySelectorAll("[data-save]").forEach(b => b.addEventListener("click", async () => {
      const w = +b.dataset.save;
      if (readSlot(w) && !(await ask(`슬롯 ${w}에 덮어쓸까요?`, "덮어쓰기"))) return;
      app.saveTo(w); app.toast(`슬롯 ${w}에 저장했습니다`); re();
    }));
    el.querySelectorAll("[data-load]").forEach(b => b.addEventListener("click", async () => {
      const w = b.dataset.load === "auto" ? "auto" : +b.dataset.load;
      if (app.state && !(await ask("지금 진행 중인 게임은 마지막 자동 저장 이후 내용이 사라집니다. 불러올까요?", "불러오기"))) return;
      app.load(readSlot(w).state); close();
    }));
    el.querySelectorAll("[data-del]").forEach(b => b.addEventListener("click", async () => {
      if (!(await ask("이 저장을 지울까요? 되돌릴 수 없습니다.", "지우기"))) return;
      deleteSlot(+b.dataset.del); re();
    }));
    el.querySelector("[data-export]")?.addEventListener("click", () => {
      const ta = el.querySelector("textarea");
      ta.value = exportCode(app.state, app.summary());
      ta.select();
      navigator.clipboard?.writeText(ta.value).then(() => app.toast("저장 코드를 복사했습니다"), () => {});
    });
    el.querySelector("[data-import]").addEventListener("click", () => {
      const d = importCode(el.querySelector("textarea").value);
      if (!d) { app.toast("코드를 읽지 못했습니다. 처음부터 끝까지 빠짐없이 붙여 넣었는지 확인해 주세요."); return; }
      app.load(d.state); close();
    });
    el.querySelector("[data-title]")?.addEventListener("click", async () => {
      if (!(await ask("타이틀로 나갑니다. 지난주까지는 자동 저장되어 있습니다.", "나가기"))) return;
      close(); app.toTitle();
    });
  });
}

// ── 3학년 등번호 ────────────────────
export function numberModal(app, done) {
  const state = app.state;
  const html = (msg = "") => {
    const free = new Set(numberChoices(state));
    const tried = state.pending?.tried || [];
    return `<h2>3학년 등번호</h2>
      <p class="sub">원하는 번호를 고르세요. 노란 번호(7, 9, 10)는 동기와 경쟁합니다.</p>
      ${msg ? `<div class="alert gold" style="margin-bottom:12px">${esc(msg)}</div>` : ""}
      <div class="numgrid">${Array.from({ length: 99 }, (_, i) => i + 1).map(n =>
        `<button class="num ${POPULAR.includes(n) ? "pop" : ""}" data-n="${n}" ${free.has(n) && !tried.includes(n) ? "" : "disabled"}>${n}</button>`).join("")}</div>`;
  };
  openModal(html(), function mount(el, close) {
    el.querySelectorAll("[data-n]").forEach(b => b.addEventListener("click", () => {
      const r = chooseNumber(state, +b.dataset.n);
      if (r.ok) { close(); app.toast(r.msg); done?.(); }
      else { el.querySelector(".sheet").innerHTML = html(r.msg); mount(el, close); }
    }));
  }, { dismissable: false });
}

// ── 학년 마무리 ─────────────────────
// 시즌 결산: 학년이 끝날 때(y = yearTransition 요약, y.recap) / 졸업 때(final)
export function yearModal(app, y, done, { final = false } = {}) {
  const p = app.state.player;
  const r = y.recap || y;
  const tile = (k, v, sub = "") => `<div class="rc-tile"><span class="rc-k">${k}</span><b class="num">${v}</b>${sub ? `<small>${sub}</small>` : ""}</div>`;
  // 평점 흐름 (경기 순서대로). 7.0 기준선, 최고 경기 점 강조
  const rs = r.ratings || [], W = 300, H = 92, lo = 5, hi = 9.5;
  const X = i => rs.length > 1 ? 8 + (i / (rs.length - 1)) * (W - 16) : W / 2, Y = v => H - 8 - ((Math.min(hi, Math.max(lo, v)) - lo) / (hi - lo)) * (H - 16);
  const bi = rs.length ? rs.indexOf(Math.max(...rs)) : -1;
  const chart = rs.length >= 2 ? `<svg class="rc-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="경기별 평점 흐름, 평균 ${r.rating}">
      <line x1="0" x2="${W}" y1="${Y(7)}" y2="${Y(7)}" class="rc-base"/><text x="${W - 2}" y="${Y(7) - 4}" text-anchor="end" class="rc-bt">7.0</text>
      <polyline points="${rs.map((v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(" ")}" class="rc-line"/>
      ${rs.map((v, i) => `<circle cx="${X(i).toFixed(1)}" cy="${Y(v).toFixed(1)}" r="${i === bi ? 4.5 : 2.2}" class="${i === bi ? "rc-best" : v >= 7.5 ? "rc-hi" : v < 6.5 ? "rc-lo" : "rc-mid"}"/>`).join("")}
    </svg>` : `<p class="mute" style="font-size:13px;margin:0">평점이 남은 경기가 많지 않습니다.</p>`;
  const team = [...(r.leagues || []).map(l => `${l.half} 리그 ${l.rank}위`), ...(r.tours || []).map(t => `${t.name} ${t.best}`)];
  const grow = r.ovrTo - r.ovrFrom;
  openModal(`<div class="recap">
    <span class="eyebrow">SEASON REVIEW</span>
    <h2>중${r.grade} 시즌 결산</h2>
    <p class="sub">${final ? "중학교 마지막 시즌이 끝났습니다." : `이제 중${r.grade + 1}입니다.`}</p>
    <div class="rc-head">
      <div class="rc-face">${img(faceOf(p, Math.min(3, r.grade + (final ? 0 : 1))), p.name)}</div>
      <div class="rc-ovr"><span class="rc-k">종합 능력치</span><b class="num">${r.ovrFrom} <span aria-hidden="true">→</span> ${r.ovrTo}</b>
        <small class="${grow > 0 ? "up" : "mute"}">${grow > 0 ? `▲${grow}` : "그대로"}</small></div>
    </div>
    <div class="rc-tiles">
      ${tile("출전", r.apps, `선발 ${r.starts}`)}${tile("골", r.goals)}${tile("도움", r.assists)}
      ${tile("평균 평점", r.rating != null ? r.rating.toFixed(2) : "–")}${tile("최우수 선수", r.mom, "번")}${tile("팀 전적", `${r.wins}-${r.draws}-${r.losses}`, "승-무-패")}
    </div>
    <h3 class="rc-h">평점 흐름</h3>
    ${chart}
    ${r.best ? `<h3 class="rc-h">올해 최고의 경기</h3>
      <div class="rc-best-card">${crest(r.best.opponent, { size: 40 })}<div><b>vs ${esc(r.best.opponent)} <span class="num">${r.best.gf}:${r.best.ga}</span></b>
        <small>${esc(r.best.comp)} · 평점 <span class="num">${r.best.rating.toFixed(1)}</span>${r.best.goals ? ` · ${r.best.goals}골` : ""}${r.best.assists ? ` · ${r.best.assists}도움` : ""}</small></div></div>` : ""}
    ${r.top?.length ? `<h3 class="rc-h">가장 많이 오른 능력치</h3><div class="rc-gains">${r.top.map(g => `<span class="evchip up">${esc(g.label)} +${g.d}</span>`).join("")}</div>` : ""}
    ${r.nemesis ? `<h3 class="rc-h">맞수</h3><div class="rc-best-card">${crest(r.nemesis.team, { size: 40 })}<div><b>${esc(r.nemesis.name)} <small>${esc(r.nemesis.team)}</small></b>
      <small>${r.nemesis.games ? `올해 맞대결 ${r.nemesis.games}전 ${r.nemesis.W}승 ${r.nemesis.D}무 ${r.nemesis.L}패` : "올해는 맞대결이 없었습니다."}</small></div></div>` : ""}
    ${team.length ? `<h3 class="rc-h">팀</h3><p class="rc-team">${team.map(esc).join(" · ")}</p>` : ""}
    <button class="btn btn-kit btn-wide" data-close style="margin-top:16px">${final ? "졸업식으로" : "새 학년 시작"}</button>
  </div>`, null, { onClose: done });
}

// ── 이벤트 ──────────────────────────
export function eventModal(app, done) {
  const state = app.state;
  const v = eventView(state);
  if (!v) { done?.(); return; }
  const vars = eventVars(state);
  const html = `<div class="ev">
      ${v.portrait ? `<div class="ev-por">${img(v.portrait, v.speaker)}</div>` : ""}
      <div class="ev-body">
        ${v.speaker ? `<div class="ev-who">${esc(v.speaker)}</div>` : `<div class="ev-who mute">이번 주 이야기</div>`}
        <p class="ev-text">${esc(fillText(v.text, vars))}</p>
      </div>
    </div>
    <div class="vn-choices" id="evc">${v.ev.choices.map((c, i) => {
      if (!c.req) return `<button class="vn-choice" style="--i:${i}" data-i="${i}">${esc(fillText(c.label, vars))}</button>`;
      const ok = reqOk(state, c);
      return `<button class="vn-choice special ${ok ? "open" : "locked"}" style="--i:${i}" ${ok ? `data-i="${i}"` : `disabled aria-disabled="true"`}>
        <span class="sp-tag">${ok ? "★ 열린 선택" : "🔒 잠김"}</span>${esc(fillText(c.label, vars))}<small class="sp-req">${esc(reqText(c))} 이상${ok ? "" : " 필요"}</small></button>`;
    }).join("")}</div>`;
  openModal(html, (el, close) => {
    el.querySelectorAll("[data-i]").forEach(b => b.addEventListener("click", () => {
      const ci = +b.dataset.i, evId = v.ev.id;
      const r = chooseEvent(state, ci);
      track("event", { state, id: evId, text: fillText(v.text, vars), label: fillText(v.ev.choices[ci].label, vars) });
      app.saveTo("auto");
      let score = 0;
      const chips = r.changes.map((c, i) => {
        if (c.note) { score -= 2; return `<span class="evchip down" style="--i:${i}">${esc(c.label)} ${esc(c.note)}</span>`; }
        const good = c.invert ? c.d < 0 : c.d > 0;
        score += good ? 1 : -1;
        return `<span class="evchip ${good ? "up" : "down"}" style="--i:${i}">${esc(c.label)} ${c.d > 0 ? "+" : ""}${Math.abs(c.d) < 1 ? c.d.toFixed(1) : Math.round(c.d)}</span>`;
      }).join("");
      el.querySelector("#evc").outerHTML = `<p class="ev-result">${esc(fillText(r.result, eventVars(state)))}</p>
        ${chips ? `<div class="evchips">${chips}</div>` : ""}
        <button class="btn btn-kit btn-wide" data-close style="margin-top:14px">확인</button>`;
      el.querySelector("[data-close]").addEventListener("click", close);
      el.querySelector("[data-close]").focus({ preventScroll: true });
      sfx.play(score >= 0 ? "good" : "bad");
    }));
  }, { dismissable: false, onClose: done, scene: seasonBg(state, typeof v.ev.bg === "function" ? v.ev.bg(state) : v.ev.bg) || null, cls: "event" });   // 상황에 따라 그림이 바뀌는 이벤트도 있음
}

// ── 선생님 공지 · 개인 멘트 ──────────
// 관리자 페이지에서 보낸 글을 게임 안에서 한 번 보여 줍니다. kind: "all"(전체 공지) / "me"(개인 멘트)
export function noticeModal(app, n, kind = "all", done) {
  const p = app.state?.player;
  const who = p?.name || session()?.name || "";      // 게임 전(타이틀)이면 로그인한 이름
  const mine = kind === "me";
  const boostNow = n.boost > 0 && !!app.state && !app.state.finished;
  openModal(`<div class="ntm ${mine ? "me" : "all"}">
      <div class="ntm-top"><span class="chip ${mine ? "gold" : "kit"}">${mine ? "개인 멘트" : "전체 공지"}</span><span class="ntm-who">류봉두 선생님</span></div>
      ${mine && who ? `<p class="ntm-hey">${esc(who)}에게 남긴 한마디</p>` : `<p class="ntm-hey">고흥FC 친구들 모두에게</p>`}
      <h2 class="ntm-title">${esc(n.title || "선생님 공지")}</h2>
      <div class="ntm-body">${esc(n.body)}</div>
      ${boostNow ? `<div class="alert gold ntm-boost">확인하면 사기 <b>+${n.boost}</b>이 오릅니다.</div>`
        : n.boost > 0 ? `<div class="alert gold ntm-boost">사기 <b>+${n.boost}</b>은 다음에 게임을 시작할 때 올라갑니다.</div>` : ""}
      <button class="btn btn-kit btn-wide" data-ok>확인</button>
    </div>`, (el, close) => {
    el.querySelector("[data-ok]").addEventListener("click", close);
    el.querySelector("[data-ok]").focus({ preventScroll: true });
    sfx.play("up");
  }, { dismissable: false, onClose: done, cls: "notice" });
}

// ── 경기 전 미팅: 정 코치 분석 → 감독님 한마디 → 내 대답 ──
export function meetingModal(app, fx, done) {
  const state = app.state;
  const sc = meetingScript(state, fx);
  const WHO = sc.who ? sc.who : fx.jn ? { assist: { name: JN_STAFF.assistant, face: "npc_jn_assistant" }, coach: { name: JN_STAFF.coach, face: "npc_jn_coach" } }   // 소년체전: 전남 대표 스태프 (§83)
    : { assist: { name: STAFF.assistant, face: "npc_assistant" }, coach: { name: STAFF.coach, face: "npc_coach" } };
  let i = 0;
  const lineHtml = l => {
    const w = WHO[l.who];
    return w ? `<div class="ev mt-line">
        <div class="ev-por">${img(w.face, w.name)}</div>
        <div class="ev-body"><div class="ev-who">${esc(w.name)}</div><p class="ev-text">"${esc(l.t)}"</p></div></div>`
      : `<p class="mt-nar">${esc(l.t)}</p>`;
  };
  // 해설(장면) 줄은 뒤따르는 말과 한 화면에: 누르는 횟수를 줄임 (§59)
  const steps = [];
  let nar = [];
  for (const l of sc.lines) { if (WHO[l.who]) { steps.push({ nar, line: l }); nar = []; } else nar.push(l); }
  if (nar.length) steps.push({ nar, line: null });
  const card = sc.card;
  const cardHtml = card ? `<div class="mt-card">
      <div class="mt-card-h"><b>상대 분석</b><span class="mute">${esc(card.sub)}</span></div>
      <dl>${card.rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>
      ${card.note ? `<p class="mt-card-note">${esc(card.note)}</p>` : ""}</div>` : "";
  openModal(`<div class="mt-head"><span class="chip kit">경기 전 미팅</span> <span class="mute">vs ${esc(fx.opponent.name)}</span></div>
    <div id="mtk">${cardHtml}</div>
    <div id="mtl" aria-live="polite"></div>
    <div class="mt-ctl" id="mtc"></div>`, (el, close) => {
    const box = el.querySelector("#mtl"), ctl = el.querySelector("#mtc"), cardBox = el.querySelector("#mtk");
    const show = () => {
      const st = steps[i];
      box.innerHTML = `<div class="mt-in">${st.nar.map(l => lineHtml(l)).join("")}${st.line ? lineHtml(st.line) : ""}</div>`;
      ctl.innerHTML = `<div class="mt-row"><button class="linkbtn" data-skip>건너뛰기</button><span class="mute num">${i + 1} / ${steps.length}</span>
        <button class="btn btn-kit" data-next>${i < steps.length - 1 ? "다음 ▶" : "대답하기"}</button></div>`;
      ctl.querySelector("[data-next]").addEventListener("click", () => { if (i < steps.length - 1) { i++; show(); } else answer(); });
      ctl.querySelector("[data-skip]").addEventListener("click", answer);
      ctl.querySelector("[data-next]").focus({ preventScroll: true });
    };
    const answer = () => {
      cardBox.innerHTML = "";                         // 대답할 땐 카드를 접어 선택지 자리를 넓힘
      const last = sc.lines.filter(l => WHO[l.who]).at(-1);
      box.innerHTML = last ? lineHtml(last) : "";
      ctl.innerHTML = `<p class="mt-q mute">뭐라고 대답할까?</p><div class="vn-choices">${sc.choices.map((c, k) => `<button class="vn-choice" style="--i:${k}" data-k="${k}">${esc(c.label)}</button>`).join("")}</div>`;
      ctl.querySelectorAll("[data-k]").forEach(b => b.addEventListener("click", () => {
        const c = sc.choices[+b.dataset.k];
        const ch = applyMeeting(state, c);
        const chips = [...(c.buff ? [`<span class="evchip up">⚽ ${esc(c.buff.label)}</span>`] : []),
          ...ch.filter(x => Math.abs(x.d) >= 0.05).map(x => `<span class="evchip ${x.d > 0 ? "up" : "down"}">${esc(x.label)} ${x.d > 0 ? "+" : ""}${Math.abs(x.d) < 1 ? x.d.toFixed(1) : Math.round(x.d)}</span>`)].join("");
        box.innerHTML = lineHtml({ who: c.who, t: c.reply });
        ctl.innerHTML = `${chips ? `<div class="evchips">${chips}</div>` : ""}<button class="btn btn-kit btn-wide" data-close style="margin-top:12px">경기장으로</button>`;
        ctl.querySelector("[data-close]").addEventListener("click", close);
        ctl.querySelector("[data-close]").focus({ preventScroll: true });
        sfx.play("good");
      }));
      ctl.querySelector("[data-k]")?.focus({ preventScroll: true });
    };
    show();
  }, { dismissable: false, onClose: done, scene: sc.scene || (fx.jn ? "ev_jn_prematch" : "ev_prematch"), cls: "event meeting" });
}

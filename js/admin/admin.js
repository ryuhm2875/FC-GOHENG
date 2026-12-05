// 관리자 페이지: 학생 계정, 게임 스위치, 반 통계, 학생별 기록
import { isAdmin, studentEmail, studentPassword, signIn, signUp, refresh, getDoc, setDoc, delDoc, listDocs, newKey, authMessage, inQuiet } from "../net/fb.js";
import { ACTION_MAP, CATEGORIES } from "../../data/actions.js";
import { RANK_TABS, RANK_CATS, catOf, rankList, fmtVal } from "../engine/rank.js";

const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const app = $("#app"), dlg = $("#dlg");
const SK = "gfc_admin_sess";
let sess = null, students = [], cfg = null, tab = "students", sortBy = { k: "sid", dir: 1 };
// 학생 목록에서 체크한 학번 (여러 명에게 같은 멘트를 보낼 때). 새로고침해도 선택은 남겨 둡니다.
const picked = new Set();
let bulkOpen = false, bulkResult = null;

// 관리자 로그인: 이 창에서 로그인한 것, 없으면 게임에서 선생님 계정으로 로그인해 둔 것을 그대로 씀 (게임 제목 화면의 [관리자] 버튼)
const readSess = () => {
  try {
    const own = JSON.parse(sessionStorage.getItem(SK) || "null");
    if (own) return own;
    const game = JSON.parse(localStorage.getItem("gfc_session") || "null");
    return game?.admin && isAdmin(game) ? game : null;
  } catch { return null; }
};
const writeSess = s => { try { s ? sessionStorage.setItem(SK, JSON.stringify(s)) : sessionStorage.removeItem(SK); } catch { /* 이번만 */ } };
async function tok() {
  if (Date.now() > sess.exp) { sess = await refresh(sess); writeSess(sess); }
  return sess.idToken;
}
const friendly = e => e?.code ? authMessage(e) : e?.message || String(e);

// ── 로그인 ───────────────────────────
function renderLogin(msg = "") {
  app.innerHTML = `<div class="login">
    <img class="lg-logo" src="assets/img/logo.png" alt="고흥FC 엠블럼">
    <span class="eb">GOHEUNG FC U-15 · ADMIN</span>
    <h1 class="dp big">DREAM<br>PROJECT</h1>
    <p class="lg-sub">드림 프로젝트 관리자</p>
    <form class="card">
      <label class="fl"><span>이메일</span><input type="email" name="email" autocomplete="username"></label>
      <label class="fl"><span>비밀번호</span><input type="password" name="pw" autocomplete="current-password"></label>
      <button class="btn kit wide" type="submit">로그인</button>
      <p class="msg err">${esc(msg)}</p>
    </form>
  </div>`;
  const f = $("form", app);
  f.email.focus();
  f.addEventListener("submit", async e => {
    e.preventDefault();
    const b = $("button", f); b.disabled = true;
    try {
      const a = await signIn(f.email.value.trim(), f.pw.value);
      if (!isAdmin(a)) throw new Error("관리자 계정이 아닙니다.");
      sess = a;
      writeSess(sess);
      await loadAll(); render();
    } catch (err) { $(".msg", app).textContent = /INVALID|EMAIL_NOT_FOUND/.test(err.code || "") ? "이메일 또는 비밀번호가 맞지 않습니다." : friendly(err); b.disabled = false; }
  });
}

async function loadAll() {
  const t = await tok();
  const [logins, docs, c] = await Promise.all([listDocs("fcg_login"), listDocs("fcg_students", t), getDoc("fcg_config/main")]);
  const byId = new Map(docs.map(d => [d.id, d]));
  students = logins.map(l => ({ sid: l.id, key: l.key, blocked: !!l.blocked, offline: !!l.offline, ...(byId.get(l.id) || {}) }));
  cfg = c || { open: true, signup: true, message: "", quiet: { on: false, from: "22:00", to: "07:00", message: "" } };
}

// ── 계산 ─────────────────────────────
const pct = (a, b) => b ? Math.round(a / b * 100) : 0;
const sum = o => Object.values(o || {}).reduce((a, b) => a + (+b || 0), 0);
// 성향 지수: 실제로 고른 도전·안정 비율 − 고를 수 있었던 비율 (0이면 무작위로 고른 것과 같음)
function tendency(play) {
  const M = play?.match, b = M?.band || {};
  const n = (b.safe || 0) + (b.mid || 0) + (b.bold || 0);
  if (n < 15) return { n, kind: "none", label: "기록 부족", score: 0, b };
  const expB = M.exp?.bold ?? n * 0.28, expS = M.exp?.safe ?? n * 0.21;
  const score = ((b.bold - expB) - (b.safe - expS)) / n;
  const kind = score >= 0.12 ? "bold" : score <= -0.12 ? "safe" : "mid";
  return { n, kind, label: { bold: "도전형", safe: "안정형", mid: "균형형" }[kind], score, b };
}
const tagOf = t => `<span class="tag ${t.kind === "none" ? "" : t.kind}">${t.label}</span>`;
function ago(iso) {
  const d = (Date.now() - new Date(iso)) / 60000;
  if (!iso || !Number.isFinite(d)) return "–";
  if (d < 2) return "방금";
  if (d < 60) return `${Math.round(d)}분 전`;
  if (d < 60 * 24) return `${Math.round(d / 60)}시간 전`;
  return `${Math.round(d / 1440)}일 전`;
}
const stack = (b, label = true) => {
  const n = (b.bold || 0) + (b.mid || 0) + (b.safe || 0);
  if (!n) return `<div class="stack"></div>`;
  return `<div class="stack" title="도전 ${b.bold || 0} · 보통 ${b.mid || 0} · 안정 ${b.safe || 0}">${["bold", "mid", "safe"].map(k => `<i class="${k}" style="width:${(b[k] || 0) / n * 100}%">${label && b[k] / n >= 0.12 ? `${pct(b[k], n)}%` : ""}</i>`).join("")}</div>`;
};
const LEGEND = `<p class="legend"><span><b style="background:var(--bold)"></b>도전적</span><span><b style="background:#59627C"></b>보통</span><span><b style="background:var(--safe)"></b>안정적</span></p>`;
const bars = rows => `<div class="bars">${rows.map(([l, v, max, txt]) => `<span>${esc(l)}</span><div class="bar"><i style="width:${max ? v / max * 100 : 0}%"></i></div><span class="mute small">${txt ?? v}</span>`).join("")}</div>`;
const CAT_LABEL = Object.fromEntries(CATEGORIES.map(c => [c.id, c.label]));
const FAM_LABEL = { pass: "패스", dribble: "드리블·볼 키핑", shoot: "슈팅", defense: "수비", body: "몸싸움·스피드", mind: "기타(판단·집중)" };

// ── 화면 틀 ───────────────────────────
function render() {
  app.innerHTML = `<header class="top">
      <div class="brand"><img src="assets/img/logo.png" alt=""><div><span class="eb">GOHEUNG FC · ADMIN</span><b class="dp">DREAM PROJECT</b></div></div>
      <nav class="tabs">${[["students", "학생"], ["stats", "반 통계"], ["rank", "랭킹"], ["notice", "공지"], ["switch", "게임 스위치"]].map(([k, l]) => `<button data-tab="${k}" ${tab === k ? "aria-current=page" : ""}>${l}</button>`).join("")}</nav>
      <div class="hd-right">
        <span class="state ${gameOpen() ? "on" : "off"}"><i></i>${gameOpen() ? "게임 열림" : "게임 닫힘"}</span>
        <button class="btn ghost sm" data-reload>새로고침</button>
        <a class="btn ghost sm" href="index.html" style="text-decoration:none">게임으로</a>
        <button class="btn ghost sm" data-logout>로그아웃</button>
      </div>
    </header>
    <div class="wrap" id="main"></div>`;
  app.querySelectorAll("[data-tab]").forEach(b => b.addEventListener("click", () => { tab = b.dataset.tab; render(); }));
  $("[data-reload]", app).addEventListener("click", async e => { e.target.disabled = true; rank = null; try { await loadAll(); } catch (err) { alert(friendly(err)); } render(); });
  $("[data-logout]", app).addEventListener("click", () => {
    writeSess(null); sess = null;
    try { const g = JSON.parse(localStorage.getItem("gfc_session") || "null"); if (g?.admin) localStorage.removeItem("gfc_session"); } catch { /* 없음 */ }   // 게임의 선생님 로그인도 함께
    renderLogin();
  });
  const main = $("#main", app);
  if (tab === "students") studentsTab(main);
  if (tab === "stats") statsTab(main);
  if (tab === "notice") noticeTab(main);
  if (tab === "switch") switchTab(main);
  if (tab === "rank") rankTab(main);
}
const gameOpen = () => cfg?.open !== false && !(cfg?.quiet?.on && inQuiet(cfg.quiet));

// ── 학생 탭 ───────────────────────────
// 검색어·필터·등록 칸 열림은 render()로 다시 그려도 남겨 둡니다
let stuQuery = "", stuFilter = "all", regOpen = false, addBulkOpen = false;
const DAY = 86400000;
const isFresh = iso => !!iso && Date.now() - new Date(iso).getTime() < DAY;
const FILTERS = [["all", "전체"], ["active", "오늘 접속"], ["prog", "진행 중"], ["blocked", "차단됨"]];
const FKEY = { active: "act", prog: "prog", blocked: "block" };
// 최근 24시간 안에 들어온 학생은 초록 점으로 눈에 띄게
const seenCell = iso => isFresh(iso) ? `<span class="seen on"><i></i>${ago(iso)}</span>` : `<span class="seen">${ago(iso)}</span>`;

function studentsTab(main) {
  const rows = [...students].map(s => ({ ...s, t: tendency(s.play) }));
  const val = (s, k) => ({ sid: s.sid, name: s.name || "", status: s.blocked ? 1 : 0, when: s.now?.turn ?? -1, ovr: s.now?.ovr ?? -1, tend: s.t.score, minutes: s.play?.minutes || 0, seen: s.lastSeen || "" }[k]);
  rows.sort((a, b) => { const x = val(a, sortBy.k), y = val(b, sortBy.k); return (x > y ? 1 : x < y ? -1 : 0) * sortBy.dir; });
  const th = (k, l, cls = "") => `<th class="${cls}" data-sort="${k}">${l}${sortBy.k === k ? (sortBy.dir > 0 ? " ▲" : " ▼") : ""}</th>`;
  const actN = students.filter(s => isFresh(s.lastSeen)).length;
  const progN = students.filter(s => s.now).length;
  const ovrs = students.filter(s => Number.isFinite(s.now?.ovr)).map(s => s.now.ovr);
  const avgOvr = ovrs.length ? Math.round(ovrs.reduce((a, b) => a + b, 0) / ovrs.length) : "–";
  main.innerHTML = `<div class="kpis kpis-top">
      <button class="kpi" data-kpi="all" aria-pressed="${stuFilter === "all"}"><b>${students.length}</b><span>전체 학생</span></button>
      <button class="kpi" data-kpi="active" aria-pressed="${stuFilter === "active"}"><b>${actN}</b><span>오늘 접속</span></button>
      <button class="kpi" data-kpi="prog" aria-pressed="${stuFilter === "prog"}"><b>${progN}</b><span>진행 중</span></button>
      <div class="kpi"><b>${avgOvr}</b><span>평균 종합 OVR</span></div>
    </div>
    <div class="card">
      <div class="listhead">
        <h2><span>학생 <span id="list-n">${students.length}</span>명</span></h2>
        <div class="row">
          <span class="small mute" id="pick-n">선택 0명</span>
          <button class="btn sm" id="pick-msg-open" disabled>선택한 학생에게 멘트</button>
          <button class="btn sm" id="pick-del" disabled>선택 멘트 내리기</button>
          <button class="btn sm" id="csv">엑셀(CSV) 내려받기</button>
          <button class="btn sm ${regOpen ? "" : "kit"}" id="reg-toggle" aria-expanded="${regOpen}" aria-controls="reg-panel">${regOpen ? "등록 칸 닫기" : "+ 학생 등록"}</button>
        </div>
      </div>
      <div class="regpanel" id="reg-panel" ${regOpen ? "" : "hidden"}>
        <h3>학생 등록</h3>
        <div class="row">
          <input type="text" id="a-sid" placeholder="학번 (예: 20301)" style="width:140px">
          <input type="text" id="a-name" placeholder="이름" style="width:120px">
          <input type="text" id="a-pw" placeholder="비밀번호 (4자 이상)" style="width:170px">
          <button class="btn kit" id="a-add">등록</button>
          <button class="btn" id="a-bulk-open">여러 명 한꺼번에</button>
        </div>
        <div id="a-bulk" ${addBulkOpen ? "" : "hidden"} style="margin-top:12px">
          <p class="note" style="margin-top:0">한 줄에 한 명씩 <b>학번, 이름, 비밀번호</b> 순서로 적으세요. 엑셀에서 세 칸을 복사해 붙여 넣어도 됩니다.</p>
          <textarea id="a-lines" placeholder="20301, 김민준, 1234&#10;20302, 이서준, 5678"></textarea>
          <div class="row" style="margin-top:8px"><button class="btn kit" id="a-bulk-go">한꺼번에 등록</button></div>
        </div>
        <p class="msg" id="a-msg"></p>
      </div>
      <div class="toolbar">
        <input type="text" id="q" placeholder="이름 · 학번으로 찾기" value="${esc(stuQuery)}" autocomplete="off" aria-label="학생 찾기">
        <div class="chips">${FILTERS.map(([k, l]) => `<button class="chip" data-filter="${k}" aria-pressed="${stuFilter === k}">${l}</button>`).join("")}</div>
      </div>
      <div id="pick-panel" ${bulkOpen ? "" : "hidden"}>${noticeForm("b-notice", "선택한 학생에게 보내기")}
        <p class="note">체크한 학생 모두에게 같은 멘트를 보냅니다. 한 명에게만 보내려면 그 학생의 '상세'에서 보내세요.</p>
      </div>
      ${students.length ? `<div class="scroll"><table class="stutable">
        <thead><tr><th style="cursor:default"><input type="checkbox" id="pick-head" aria-label="보이는 학생 전체 선택"></th>${th("sid", "학번 · 이름")}${th("status", "상태")}${th("when", "진행")}${th("ovr", "종합", "num")}${th("tend", "성향")}${th("seen", "최근 접속")}<th style="cursor:default"></th></tr></thead>
        <tbody>${rows.map(s => `<tr data-row data-sid="${esc(s.sid)}" data-name="${esc(s.name || "")}" data-act="${isFresh(s.lastSeen) ? 1 : 0}" data-prog="${s.now ? 1 : 0}" data-block="${s.blocked ? 1 : 0}" class="${s.blocked ? "blocked" : ""}">
          <td class="c-chk"><input type="checkbox" data-pick="${esc(s.sid)}" aria-label="${esc(s.name || s.sid)} 선택" ${picked.has(s.sid) ? "checked" : ""}></td>
          <td class="c-name"><b class="nm">${esc(s.name || "(이름 없음)")}</b> <small class="mute">${esc(s.sid)}</small>${s.self ? ` <span class="tag" title="학생이 직접 가입">가입</span>` : ""}${s.notice?.id ? ` <span class="tag safe" title="개인 멘트: ${esc(s.notice.title || "")}">멘트</span>` : ""}</td>
          <td class="c-status">${s.blocked ? `<span class="tag off">차단</span>` : `<span class="tag on">사용</span>`}${s.offline ? ` <span class="tag safe" title="인터넷이 없어도 게임을 열 수 있음">오프라인</span>` : ""}</td>
          <td class="c-prog">${s.now ? `${esc(s.now.when)}${s.now.ending ? ` · <b>${esc(s.now.ending)}</b>` : ""}<br><small class="mute">${esc(s.now.pos)}${s.now.detail ? ` ${esc(s.now.detail)}` : ""} · ${s.play?.run || 1}번째 판</small>` : `<span class="mute">아직 시작 전</span>`}</td>
          <td class="c-ovr num">${s.now?.ovr ?? "–"}</td>
          <td class="c-tend">${tagOf(s.t)}</td>
          <td class="c-seen">${seenCell(s.lastSeen)}</td>
          <td class="c-act"><button class="btn sm" data-detail="${esc(s.sid)}">상세</button></td>
        </tr>`).join("")}</tbody></table></div>
        <p class="empty" id="no-hit" hidden>조건에 맞는 학생이 없습니다.</p>` : `<p class="empty">등록된 학생이 없습니다. '+ 학생 등록'을 눌러 학생을 등록하세요.</p>`}
      <p class="note" style="margin-top:10px">경기 성향은 학생이 직접 고른 경기 선택(15번 이상)으로 계산합니다. '알아서 하기'와 '결과만 보기'로 넘긴 장면은 빠집니다.</p>
      <p class="note"><b>차단 · 오프라인 허용 · 이름 · 비밀번호 · 삭제</b>는 학생의 <b>상세</b>를 열면 맨 위 '계정 관리'에서 할 수 있습니다. <b>오프라인 허용</b>을 켜면 그 학생은 인터넷이 없을 때도 게임을 열어 이 기기에 저장하며 플레이할 수 있고, 끄면 그 기기가 다음에 인터넷에 연결됐을 때부터 잠깁니다(인터넷이 없는 동안은 서버에 물어볼 수 없어 바로 반영되지 않습니다).</p>
    </div>`;
  const say = (t, ok = true) => { const m = $("#a-msg"); if (!m) return; m.textContent = t; m.className = `msg ${ok ? "ok" : "err"}`; };
  $("#reg-toggle", main).addEventListener("click", () => { regOpen = !regOpen; render(); if (regOpen) $("#a-sid")?.focus({ preventScroll: true }); });
  $("#a-add", main).addEventListener("click", async e => {
    e.target.disabled = true;
    try { await addStudent($("#a-sid", main).value, $("#a-name", main).value, $("#a-pw", main).value); regOpen = true; await loadAll(); render(); say("등록했습니다."); }
    catch (err) { say(friendly(err), false); e.target.disabled = false; }
  });
  $("#a-bulk-open", main).addEventListener("click", () => { addBulkOpen = !addBulkOpen; $("#a-bulk", main).hidden = !addBulkOpen; });

  // ── 검색 · 필터 (화면을 다시 그리지 않고 줄만 숨겨서 입력 중 커서가 유지됩니다) ──
  const pickN = $("#pick-n", main), pickOpen = $("#pick-msg-open", main), pickDel = $("#pick-del", main), pickHead = $("#pick-head", main);
  const shownRows = () => [...main.querySelectorAll("[data-row]")].filter(tr => !tr.hidden);
  const syncPick = () => {
    for (const sid of [...picked]) if (!students.some(s => s.sid === sid)) picked.delete(sid);
    const n = picked.size;
    pickN.textContent = n ? `선택 ${n}명` : "선택 0명";
    pickOpen.disabled = !n; pickDel.disabled = !n;
    if (pickHead) {
      const vis = shownRows(), on = vis.filter(tr => picked.has(tr.dataset.sid)).length;
      pickHead.checked = vis.length > 0 && on === vis.length;
      pickHead.indeterminate = on > 0 && on < vis.length;
    }
    main.querySelectorAll("[data-pick]").forEach(c => { c.checked = picked.has(c.dataset.pick); });
  };
  const applyFilter = () => {
    const q = stuQuery.trim().toLowerCase();
    let n = 0;
    main.querySelectorAll("[data-row]").forEach(tr => {
      const hit = (!q || `${tr.dataset.sid} ${tr.dataset.name}`.toLowerCase().includes(q))
        && (stuFilter === "all" || tr.dataset[FKEY[stuFilter]] === "1");
      tr.hidden = !hit;
      if (hit) n++;
    });
    const ln = $("#list-n", main);
    if (ln) ln.textContent = students.length && n !== students.length ? `${n}/${students.length}` : String(n || students.length);
    const noHit = $("#no-hit", main);
    if (noHit) noHit.hidden = !students.length || n > 0;
    main.querySelectorAll("[data-filter]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.filter === stuFilter)));
    main.querySelectorAll("[data-kpi]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.kpi === stuFilter)));
    syncPick();
  };
  $("#q", main).addEventListener("input", e => { stuQuery = e.target.value; applyFilter(); });
  main.querySelectorAll("[data-filter]").forEach(b => b.addEventListener("click", () => { stuFilter = b.dataset.filter; applyFilter(); }));
  main.querySelectorAll("[data-kpi]").forEach(b => b.addEventListener("click", () => { stuFilter = b.dataset.kpi; applyFilter(); }));

  // ── 체크한 학생에게 한꺼번에 멘트 보내기 ──
  const chosen = () => [...picked].filter(sid => students.some(s => s.sid === sid));
  main.querySelectorAll("[data-pick]").forEach(c => c.addEventListener("change", () => {
    if (c.checked) picked.add(c.dataset.pick); else picked.delete(c.dataset.pick);
    syncPick();
  }));
  pickHead?.addEventListener("change", () => {
    const vis = shownRows();
    if (pickHead.checked) vis.forEach(tr => picked.add(tr.dataset.sid)); else vis.forEach(tr => picked.delete(tr.dataset.sid));
    syncPick();
  });
  pickOpen?.addEventListener("click", () => {
    const p = $("#pick-panel", main);
    p.hidden = !p.hidden; bulkOpen = !p.hidden;
    if (!p.hidden) $("#b-notice-title", main).focus({ preventScroll: true });
  });
  const bulkSay = (text, ok = true) => { bulkResult = { text, cls: ok ? "ok" : "err" }; const m = $("#b-notice-msg", main); if (m) { m.textContent = text; m.className = `msg ${ok ? "ok" : "err"}`; } };
  $("#b-notice-send", main)?.addEventListener("click", async e => {
    const f = readNotice("b-notice", main);
    if (!f.ok) return bulkSay(f.msg, false);
    const list = chosen();
    if (!list.length) return bulkSay("보낼 학생을 먼저 체크해 주세요.", false);
    if (!confirm(`${list.length}명에게 같은 멘트를 보낼까요?\n\n${f.notice.title}\n${f.notice.body.length > 60 ? `${f.notice.body.slice(0, 60)}…` : f.notice.body}`)) return;
    e.target.disabled = true;
    const fails = [];
    let done = 0;
    for (const sid of list) {
      bulkSay(`보내는 중… ${done + fails.length + 1}/${list.length}`);
      try { await saveStudentNotice(sid, f.notice); done++; } catch (err) { fails.push(`${sid}: ${friendly(err)}`); }
    }
    e.target.disabled = false;
    clearNoticeForm("b-notice", main);
    bulkOpen = true;
    bulkResult = { text: `${done}명에게 보냈습니다.${fails.length ? `\n보내지 못한 학생 ${fails.length}명\n${fails.join("\n")}` : ""}`, cls: fails.length ? "err" : "ok" };
    render();
  });
  pickDel?.addEventListener("click", async e => {
    const list = chosen();
    if (!list.length) return bulkSay("멘트를 내릴 학생을 먼저 체크해 주세요.", false);
    if (!confirm(`${list.length}명의 개인 멘트를 내릴까요?`)) return;
    e.target.disabled = true;
    const fails = [];
    let done = 0;
    for (const sid of list) {
      try { await saveStudentNotice(sid, null); done++; } catch (err) { fails.push(`${sid}: ${friendly(err)}`); }
    }
    e.target.disabled = false;
    bulkOpen = true;
    bulkResult = { text: `${done}명의 멘트를 내렸습니다.${fails.length ? `\n내리지 못한 학생 ${fails.length}명\n${fails.join("\n")}` : ""}`, cls: fails.length ? "err" : "ok" };
    render();
  });
  if (bulkResult) { const m = $("#b-notice-msg", main); if (m) { m.textContent = bulkResult.text; m.className = `msg ${bulkResult.cls}`; } bulkResult = null; }
  applyFilter();
  $("#a-bulk-go", main).addEventListener("click", async e => {
    const lines = $("#a-lines", main).value.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    if (!lines.length) return say("붙여 넣은 내용이 없습니다.", false);
    e.target.disabled = true;
    const fails = [];
    let ok = 0;
    for (const [i, l] of lines.entries()) {
      const [sid, name, pw] = l.split(/\s*[,\t]\s*/);
      say(`등록 중… ${i + 1}/${lines.length}`);
      try { await addStudent(sid, name, pw); ok++; } catch (err) { fails.push(`${sid || `${i + 1}번째 줄`}: ${friendly(err)}`); }
    }
    regOpen = true; addBulkOpen = true;
    await loadAll(); render();
    const m = $("#a-msg");
    m.textContent = `${ok}명 등록했습니다.${fails.length ? `\n등록 못 한 학생 ${fails.length}명\n${fails.join("\n")}` : ""}`;
    m.className = `msg ${fails.length ? "err" : "ok"}`;
  });
  main.querySelectorAll("[data-sort]").forEach(h => h.addEventListener("click", () => { const k = h.dataset.sort; sortBy = { k, dir: sortBy.k === k ? -sortBy.dir : 1 }; render(); }));
  main.querySelectorAll("[data-detail]").forEach(b => b.addEventListener("click", () => detail(b.dataset.detail)));
  $("#csv", main)?.addEventListener("click", () => downloadCsv(rows));
}
const SID_OK = /^[0-9A-Za-z-]{1,20}$/;
async function addStudent(sid, name, pw) {
  sid = String(sid || "").trim(); name = String(name || "").trim(); pw = String(pw || "").trim();
  if (!SID_OK.test(sid)) throw new Error("학번은 숫자·영문으로 20자 이내로 적어 주세요.");
  if (!name) throw new Error("이름을 적어 주세요.");
  if (pw.length < 4) throw new Error("비밀번호는 4자 이상이어야 합니다.");
  if (await getDoc(`fcg_login/${sid}`)) throw new Error("이미 등록된 학번입니다.");
  const key = newKey();
  await signUp(studentEmail(sid, key), studentPassword(pw));
  const t = await tok();
  await setDoc(`fcg_students/${sid}`, { name, created: new Date() }, t);
  await setDoc(`fcg_login/${sid}`, { key, blocked: false, offline: false }, t);
}
// 무료 요금제에서는 남의 비밀번호를 직접 바꿀 수 없어서, 새 열쇠로 계정을 새로 만들고 학번이 그 계정을 가리키게 바꿉니다
async function changePassword(s, pw) {
  pw = String(pw || "").trim();
  if (pw.length < 4) throw new Error("비밀번호는 4자 이상이어야 합니다.");
  const key = newKey();
  await signUp(studentEmail(s.sid, key), studentPassword(pw));
  await setDoc(`fcg_login/${s.sid}`, { key }, await tok(), ["key"]);   // 열쇠만 바뀜: 차단·오프라인 허용은 그대로
}

function downloadCsv(rows) {
  const head = ["학번", "이름", "상태", "오프라인 허용", "판", "진행", "포지션", "세부 포지션", "종합", "출전", "골", "도움", "평균 평점", "주장", "진학", "엔딩", "맞수", "경기 성향", "도전 선택", "보통 선택", "안정 선택", "직접 고른 선택", "넘긴 선택", "개인훈련", "단체훈련", "학교생활", "휴식", "이벤트 수", "플레이(분)", "마지막 접속"];
  const q = v => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const lines = rows.map(s => {
    const n = s.now || {}, M = s.play?.match || {}, b = M.band || {}, c = s.play?.plan?.cat || {};
    return [s.sid, s.name, s.blocked ? "차단" : "사용", s.offline ? "허용" : "", s.play?.run || "", n.when, n.pos, n.detail, n.ovr, n.apps, n.goals, n.assists, n.rating, n.captain ? "주장" : "", n.school, n.ending, n.nemesis,
      s.t.label, b.bold || 0, b.mid || 0, b.safe || 0, (b.bold || 0) + (b.mid || 0) + (b.safe || 0), M.auto || 0, c.personal || 0, c.team || 0, c.school || 0, c.rest || 0,
      s.play?.events?.length || 0, s.play?.minutes || 0, s.lastSeen ? new Date(s.lastSeen).toLocaleString("ko-KR") : ""].map(q).join(",");
  });
  const blob = new Blob(["﻿" + [head.map(q).join(","), ...lines].join("\r\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `드림프로젝트_학생기록_${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// ── 학생 상세 ─────────────────────────
// 상세 창 맨 위 계정 관리: 목록에서 빼낸 차단·오프라인 허용·이름·비밀번호·삭제
const manageCard = s => `<div class="card" id="d-manage" style="margin-top:14px"><h2>계정 관리</h2>
      <div class="row">
        <button class="btn sm" data-m="block">${s.blocked ? "차단 해제" : "차단"}</button>
        <button class="btn sm" data-m="offline">${s.offline ? "오프라인 허용 해제" : "오프라인 허용"}</button>
        <button class="btn sm" data-m="name">이름 바꾸기</button>
        <button class="btn sm" data-m="pw">비밀번호 바꾸기</button>
        <button class="btn sm danger" data-m="del">학생 삭제</button>
      </div>
      <p class="note" style="margin-bottom:0">차단하면 그 학생은 로그인과 게임을 할 수 없습니다. 오프라인 허용은 인터넷이 없을 때도 게임을 열 수 있게 하고, 삭제는 플레이 기록·클라우드 저장까지 지우며 되돌릴 수 없습니다.</p>
    </div>`;

function detail(sid) {
  const s = students.find(x => x.sid === sid);
  const P = s.play || {}, M = P.match || {}, n = s.now || {}, t = tendency(P);
  const b = M.band || {}, okr = k => b[k] ? `${pct(M.ok?.[k] || 0, b[k])}%` : "–";
  const fam = M.fam || {}, famMax = Math.max(1, ...Object.values(fam));
  const cat = P.plan?.cat || {}, catN = sum(cat), ex = P.plan?.exam?.cat || {}, exN = sum(ex);
  const acts = Object.entries(P.plan?.act || {}).sort((a, b) => b[1] - a[1]).slice(0, 8);
  const tm = M.timing || {}, tmN = sum(tm);
  const evs = [...(P.events || [])].reverse();
  const tags = () => `${tagOf(t)}${s.blocked ? ` <span class="tag off">차단</span>` : ""}${s.offline ? ` <span class="tag safe" title="인터넷이 없어도 게임을 열 수 있음">오프라인 허용</span>` : ""}`;
  dlg.innerHTML = `<div class="dhead"><h2 id="d-title">${esc(s.sid)} ${esc(s.name || "")}</h2><span id="d-tags">${tags()}</span><button class="btn sm" data-close>닫기</button></div>
  <div class="dbody">
    ${manageCard(s)}
    ${s.now ? `<div class="kpis">
      <div class="kpi"><b>${esc(n.when)}</b><span>${P.run || 1}번째 판 진행</span></div>
      <div class="kpi"><b>${n.ovr}</b><span>종합 · ${esc(n.pos)} ${esc(n.detail || "")} ${n.number ? `${n.number}번` : ""}</span></div>
      <div class="kpi"><b>${n.apps}경기</b><span>${n.goals}골 ${n.assists}도움 · 평점 ${n.rating ? n.rating.toFixed(2) : "–"}</span></div>
      <div class="kpi"><b>${P.minutes ? `${Math.floor(P.minutes / 60)}:${String(P.minutes % 60).padStart(2, "0")}` : "–"}</b><span>플레이 시간 · 마지막 ${ago(s.lastSeen)}</span></div>
    </div>
    <p class="small mute" style="margin:10px 0 0">${[n.captain ? "주장" : "", n.school ? `진학: ${esc(n.school)}` : "", n.ending ? `엔딩: ${esc(n.ending)}` : "", n.nemesis ? `맞수: ${esc(n.nemesis)}` : "", `사기 ${n.morale} · 감독 신뢰 ${n.coach}`].filter(Boolean).join(" · ")}</p>
    ${(P.endings || []).length ? `<p class="small" style="margin:6px 0 0">본 엔딩: ${P.endings.map(e => `${e.r}판 ${esc(e.title)}`).join(", ")}</p>` : ""}` : `<p class="empty">아직 게임을 시작하지 않았습니다.</p>`}

    <div class="card" style="margin-top:14px"><h2>개인 특별 멘트</h2>
      <p class="note" style="margin:0">이 학생에게만 보이는 글입니다. 다른 학생에게는 뜨지 않습니다.</p>
      <h3>지금 걸려 있는 멘트</h3>
      <div id="pn-cur">${noticePreview(s.notice, "me")}</div>
      <h3>새 개인 멘트</h3>
      ${noticeForm("p-notice", "이 학생에게 보내기")}
    </div>

    <div class="grid" style="margin-top:14px">
      <div class="card"><h2>경기 중 선택</h2>
        ${t.n ? `${stack(b)}${LEGEND}
        <p class="small" style="margin:10px 0 0">직접 고른 선택 ${t.n}번 · 넘긴 선택 ${M.auto || 0}번 · 성향 지수 <b>${(t.score * 100).toFixed(0)}</b> <span class="mute">(0이 보통, +는 도전, −는 안정)</span></p>
        <h3>성공률</h3>${bars([["도전적", M.ok?.bold || 0, b.bold || 0, okr("bold")], ["보통", M.ok?.mid || 0, b.mid || 0, okr("mid")], ["안정적", M.ok?.safe || 0, b.safe || 0, okr("safe")]])}
        <h3>점수 상황에 따라</h3>
        <div class="bars" style="grid-template-columns:max-content 1fr">${[["지고 있을 때", "behind"], ["비기고 있을 때", "level"], ["이기고 있을 때", "ahead"]].map(([l, k]) => `<span>${l}</span>${stack(M.sc?.[k] || {})}`).join("")}</div>`
        : `<p class="empty">경기 기록이 없습니다.</p>`}
      </div>
      <div class="card"><h2>즐겨 쓰는 플레이</h2>
        ${sum(fam) ? bars(Object.entries(FAM_LABEL).map(([k, l]) => [l, fam[k] || 0, famMax, `${pct(fam[k] || 0, sum(fam))}%`])) : `<p class="empty">기록이 없습니다.</p>`}
        ${tmN ? `<h3>타이밍 버튼</h3>${bars([["완벽", tm.perfect || 0, tmN, `${tm.perfect || 0}번`], ["좋음", tm.good || 0, tmN, `${tm.good || 0}번`], ["놓침", tm.miss || 0, tmN, `${tm.miss || 0}번`]])}` : ""}
        <h3>경기 결과 (뛴 경기)</h3><p class="small" style="margin:0">${M.games || 0}경기 ${M.wins || 0}승 ${M.draws || 0}무 ${M.losses || 0}패 · ${M.goals || 0}골 ${M.assists || 0}도움${M.rated ? ` · 평균 평점 ${(M.ratingSum / M.rated).toFixed(2)}` : ""}</p>
      </div>
      <div class="card"><h2>한 주 계획</h2>
        ${catN ? bars(CATEGORIES.map(c => [c.label, cat[c.id] || 0, catN, `${pct(cat[c.id] || 0, catN)}%`])) : `<p class="empty">기록이 없습니다.</p>`}
        ${exN ? `<h3>시험 주간 (${P.plan.exam.weeks}주)</h3>${bars(CATEGORIES.map(c => [c.label, ex[c.id] || 0, exN, `${pct(ex[c.id] || 0, exN)}%`]))}` : ""}
        ${acts.length ? `<h3>많이 고른 활동</h3>${bars(acts.map(([id, v]) => [ACTION_MAP[id]?.label || id, v, acts[0][1], `${v}번`]))}` : ""}
      </div>
    </div>
    <div class="card"><h2>이벤트 선택 (${evs.length}개, 최근 순)</h2>
      ${evs.length ? `<div class="evlist">${evs.map(e => `<div class="ev"><small>${e.r}번째 판 · ${esc(e.w)}</small><q>${esc(e.t)}${e.t?.length >= 70 ? "…" : ""}</q><br>→ <span class="pick">${esc(e.c)}</span></div>`).join("")}</div>` : `<p class="empty">이벤트 기록이 없습니다.</p>`}
    </div>
  </div>`;
  $("[data-close]", dlg).addEventListener("click", () => dlg.close());
  // 개인 특별 멘트 (한 명에게만)
  const pnBind = () => $("#pn-cur [data-nt-del]", dlg)?.addEventListener("click", async e => {
    if (!confirm(`${s.sid} ${s.name || ""} 학생의 개인 멘트를 내릴까요?`)) return;
    e.target.disabled = true;
    try { await saveStudentNotice(s.sid, null); $("#pn-cur", dlg).innerHTML = noticePreview(null, "me"); pnBind(); }
    catch (err) { alert(friendly(err)); e.target.disabled = false; }
  });
  pnBind();
  $("#p-notice-send", dlg).addEventListener("click", async e => {
    const f = readNotice("p-notice", dlg);
    const msg = $("#p-notice-msg", dlg);
    if (!f.ok) { msg.textContent = f.msg; msg.className = "msg err"; return; }
    e.target.disabled = true;
    try {
      await saveStudentNotice(s.sid, f.notice);
      $("#pn-cur", dlg).innerHTML = noticePreview(f.notice, "me"); pnBind();
      clearNoticeForm("p-notice", dlg);
      msg.textContent = "보냈습니다. 이 학생이 다음에 접속하거나 게임을 하는 중에 뜨게 됩니다."; msg.className = "msg ok";
    } catch (err) { msg.textContent = friendly(err); msg.className = "msg err"; }
    e.target.disabled = false;
  });
  // 계정 관리: 바꾼 결과를 이 창과 뒤의 학생 목록에 바로 반영합니다
  const head = () => {
    $("#d-title", dlg).innerHTML = `${esc(s.sid)} ${esc(s.name || "")}`;
    $("#d-tags", dlg).innerHTML = tags();
  };
  const bindManage = () => {
    const box = $("#d-manage", dlg);
    if (!box) return;
    box.querySelectorAll("[data-m]").forEach(b => b.addEventListener("click", async () => {
      const act = b.dataset.m;
      b.disabled = true;
      try {
        if (act === "block") { await setDoc(`fcg_login/${s.sid}`, { blocked: !s.blocked }, await tok(), ["blocked"]); s.blocked = !s.blocked; }
        else if (act === "offline") { await setDoc(`fcg_login/${s.sid}`, { offline: !s.offline }, await tok(), ["offline"]); s.offline = !s.offline; }
        else if (act === "name") {
          const nm = prompt(`${s.sid} 학생의 이름`, s.name || "");
          if (nm == null || !nm.trim()) { b.disabled = false; return; }
          const v = nm.trim().slice(0, 20);
          await setDoc(`fcg_students/${s.sid}`, { name: v }, await tok(), ["name"]);
          s.name = v; head();
        } else if (act === "pw") {
          const pw = prompt(`${s.sid} ${s.name || ""} 학생의 새 비밀번호 (4자 이상)\n바꾸면 그 학생은 새 비밀번호로 다시 로그인해야 합니다. 기록과 저장은 그대로 남습니다.`);
          if (pw == null) { b.disabled = false; return; }
          await changePassword(s, pw);
          alert("비밀번호를 바꿨습니다.");
        } else if (act === "del") {
          if (!confirm(`${s.sid} ${s.name || ""} 학생을 삭제할까요?\n플레이 기록과 클라우드 저장도 함께 지워지고, 되돌릴 수 없습니다.`)) { b.disabled = false; return; }
          const tt = await tok();
          for (const p of [`fcg_login/${s.sid}`, `fcg_students/${s.sid}`, `fcg_saves/${s.sid}`]) await delDoc(p, tt).catch(e => { if (e.status !== 404) throw e; });
          picked.delete(s.sid);
          dlg.close();
          await loadAll(); render();
          return;
        }
        $("#d-manage", dlg).outerHTML = manageCard(s);
        bindManage(); head(); render();
      } catch (err) { alert(friendly(err)); b.disabled = false; }
    }));
  };
  bindManage();
  if (!dlg.open) { dlg.showModal(); dlg.scrollTop = 0; }
}

// ── 반 통계 ───────────────────────────
function statsTab(main) {
  const list = students.filter(s => s.play);
  if (!list.length) { main.innerHTML = `<div class="card"><p class="empty">아직 플레이 기록이 없습니다.</p></div>`; return; }
  const ts = list.map(s => ({ s, t: tendency(s.play) }));
  const kinds = { bold: 0, mid: 0, safe: 0, none: 0 };
  ts.forEach(x => kinds[x.t.kind]++);
  const day = 86400000, nowT = Date.now();
  const active = d => list.filter(s => s.lastSeen && nowT - new Date(s.lastSeen) < d).length;
  const all = { bold: 0, mid: 0, safe: 0 }, okAll = { bold: 0, mid: 0, safe: 0 }, sc = { behind: { bold: 0, mid: 0, safe: 0 }, level: { bold: 0, mid: 0, safe: 0 }, ahead: { bold: 0, mid: 0, safe: 0 } };
  const cat = {}, fam = {};
  for (const s of list) {
    const M = s.play.match || {};
    for (const k of ["bold", "mid", "safe"]) { all[k] += M.band?.[k] || 0; okAll[k] += M.ok?.[k] || 0; for (const z of ["behind", "level", "ahead"]) sc[z][k] += M.sc?.[z]?.[k] || 0; }
    for (const [k, v] of Object.entries(s.play.plan?.cat || {})) cat[k] = (cat[k] || 0) + v;
    for (const [k, v] of Object.entries(M.fam || {})) fam[k] = (fam[k] || 0) + v;
  }
  // 성향별 결과 비교
  const groups = ["bold", "mid", "safe"].map(k => {
    const g = ts.filter(x => x.t.kind === k).map(x => x.s);
    const r = g.map(s => s.play.match).filter(M => M?.rated);
    const ends = g.flatMap(s => (s.play.endings || []).map(e => e.title.split(" ")[0]));
    return { k, label: { bold: "도전형", mid: "균형형", safe: "안정형" }[k], n: g.length,
      rating: r.length ? (r.reduce((a, M) => a + M.ratingSum / M.rated, 0) / r.length).toFixed(2) : "–",
      ovr: g.filter(s => s.now).length ? Math.round(g.filter(s => s.now).reduce((a, s) => a + s.now.ovr, 0) / g.filter(s => s.now).length) : "–",
      ends: ends.length ? Object.entries(ends.reduce((o, e) => (o[e] = (o[e] || 0) + 1, o), {})).sort().map(([e, c]) => `${e} ${c}`).join(" · ") : "–" };
  });
  // 이벤트별 선택 분포
  const evMap = new Map();
  for (const s of list) for (const e of s.play.events || []) {
    if (!evMap.has(e.id)) evMap.set(e.id, { id: e.id, t: e.t, total: 0, picks: {}, who: {} });
    const x = evMap.get(e.id);
    x.total++; x.picks[e.c] = (x.picks[e.c] || 0) + 1;
    (x.who[e.c] ||= new Set()).add(s.name || s.sid);
  }
  const evs = [...evMap.values()].sort((a, b) => b.total - a.total);
  const catN = sum(cat), famN = sum(fam);
  main.innerHTML = `<div class="card"><h2>한눈에</h2><div class="kpis">
      <div class="kpi"><b>${students.length}명</b><span>등록 학생</span></div>
      <div class="kpi"><b>${list.length}명</b><span>게임을 시작한 학생</span></div>
      <div class="kpi"><b>${active(day)}명</b><span>오늘(24시간) 접속</span></div>
      <div class="kpi"><b>${active(7 * day)}명</b><span>최근 7일 접속</span></div>
      <div class="kpi"><b>${list.reduce((a, s) => a + (s.play.endings || []).length, 0)}번</b><span>엔딩까지 간 횟수</span></div>
    </div></div>
    <div class="grid">
      <div class="card"><h2>경기 성향 분포</h2>
        ${bars([["도전형", kinds.bold, list.length, `${kinds.bold}명`], ["균형형", kinds.mid, list.length, `${kinds.mid}명`], ["안정형", kinds.safe, list.length, `${kinds.safe}명`], ["기록 부족", kinds.none, list.length, `${kinds.none}명`]])}
        <h3>반 전체 선택</h3>${stack(all)}${LEGEND}
        <h3>성공률</h3>${bars([["도전적", okAll.bold, all.bold, all.bold ? `${pct(okAll.bold, all.bold)}%` : "–"], ["보통", okAll.mid, all.mid, all.mid ? `${pct(okAll.mid, all.mid)}%` : "–"], ["안정적", okAll.safe, all.safe, all.safe ? `${pct(okAll.safe, all.safe)}%` : "–"]])}
        <h3>점수 상황에 따라</h3>
        <div class="bars" style="grid-template-columns:max-content 1fr">${[["지고 있을 때", "behind"], ["비기고 있을 때", "level"], ["이기고 있을 때", "ahead"]].map(([l, k]) => `<span>${l}</span>${stack(sc[k])}`).join("")}</div>
      </div>
      <div class="card"><h2>성향별 결과</h2>
        <table><thead><tr><th>성향</th><th class="num">학생</th><th class="num">평균 평점</th><th class="num">평균 종합</th><th>엔딩 등급</th></tr></thead>
        <tbody>${groups.map(g => `<tr><td>${tagOf({ kind: g.k, label: g.label })}</td><td class="num">${g.n}</td><td class="num">${g.rating}</td><td class="num">${g.ovr}</td><td class="small">${esc(g.ends)}</td></tr>`).join("")}</tbody></table>
        <h3>한 주 계획 (반 전체)</h3>
        ${catN ? bars(CATEGORIES.map(c => [c.label, cat[c.id] || 0, catN, `${pct(cat[c.id] || 0, catN)}%`])) : `<p class="mute small">기록이 없습니다.</p>`}
        <h3>즐겨 쓰는 플레이 (반 전체)</h3>
        ${famN ? bars(Object.entries(FAM_LABEL).map(([k, l]) => [l, fam[k] || 0, famN, `${pct(fam[k] || 0, famN)}%`])) : `<p class="mute small">기록이 없습니다.</p>`}
      </div>
    </div>
    <div class="card"><h2>이벤트별 선택 (${evs.length}개)</h2>
      <p class="note">같은 이야기에서 학생들이 무엇을 골랐는지입니다. 막대에 마우스를 올리면 고른 학생이 보입니다.</p>
      ${evs.map(x => `<div class="evstat"><p><q class="mute">${esc(x.t)}${x.t?.length >= 70 ? "…" : ""}</q> <span class="mute small">· ${x.total}번</span></p>
        ${bars(Object.entries(x.picks).sort((a, b) => b[1] - a[1]).map(([c, v]) => [c, v, x.total, `${pct(v, x.total)}% (${v})`]))}</div>`).join("") || `<p class="empty">기록이 없습니다.</p>`}
    </div>`;
  // 막대 위에 고른 학생 이름
  main.querySelectorAll(".evstat").forEach((el, i) => {
    const x = evs[i];
    const picks = Object.entries(x.picks).sort((a, b) => b[1] - a[1]);
    el.querySelectorAll(".bar").forEach((b, j) => { b.title = [...(x.who[picks[j][0]] || [])].join(", "); });
  });
}

// ── 공지 도구 ─────────────────────────
// 전체 공지: fcg_config/main.notice, 개인·여러 명 멘트: fcg_students/{학번}.notice
// 모양: { id, title, body, boost, at } — 게임 쪽(js/net/notice.js)이 읽어 한 번 띄웁니다.
const BOOST_OPTS = [[0, "없음"], [5, "사기 +5"], [10, "사기 +10"]];
const atText = at => { const t = Number(at) || 0; return t ? new Date(t).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }) : ""; };
const newNoticeId = () => `n${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

function noticePreview(n, kind) {
  if (!n?.id) return `<p class="empty" style="padding:14px">${kind === "all" ? "지금은 학생 화면에 걸려 있는 공지가 없습니다." : "이 학생에게 보낸 개인 멘트가 없습니다."}</p>`;
  return `<div class="ntprev">
      <div class="ntprev-h"><span class="tag ${kind === "all" ? "bold" : "safe"}">${kind === "all" ? "전체 공지" : "개인 멘트"}</span>
        <b>${esc(n.title || "(제목 없음)")}</b><span class="mute small">${n.boost > 0 ? `사기 +${n.boost} · ` : ""}${esc(atText(n.at))}</span></div>
      <p class="ntprev-b">${esc(n.body || "")}</p>
      <div class="row"><button class="btn sm danger" data-nt-del>내리기</button></div>
    </div>`;
}

function noticeForm(prefix, label = "발송") {
  return `<div class="formgrid" style="max-width:none;margin-top:10px">
      <span>제목</span><input type="text" id="${prefix}-title" maxlength="40" placeholder="예: 내일 경기 4시 출발!">
      <span>멘트</span><textarea id="${prefix}-body" maxlength="300" placeholder="학생 화면에 그대로 보입니다. 300자까지." style="min-height:90px"></textarea>
      <span>사기 보너스</span><select id="${prefix}-boost" style="width:140px">${BOOST_OPTS.map(([v, l]) => `<option value="${v}">${l}</option>`).join("")}</select>
    </div>
    <div class="row" style="margin-top:10px"><button class="btn kit" id="${prefix}-send">${esc(label)}</button><span class="msg" id="${prefix}-msg"></span></div>`;
}

// 입력한 제목·멘트·보너스 읽기 (비어 있으면 알려 줌)
function readNotice(prefix, el) {
  const title = ($(`#${prefix}-title`, el)?.value || "").trim();
  const body = ($(`#${prefix}-body`, el)?.value || "").trim();
  const boost = Number($(`#${prefix}-boost`, el)?.value || 0) || 0;
  if (!title) return { ok: false, msg: "제목을 적어 주세요." };
  if (!body) return { ok: false, msg: "멘트 내용을 적어 주세요." };
  return { ok: true, notice: { id: newNoticeId(), title: title.slice(0, 40), body: body.slice(0, 300), boost, at: Date.now() } };
}
const clearNoticeForm = (prefix, el) => { [`#${prefix}-title`, `#${prefix}-body`].forEach(s => { const x = $(s, el); if (x) x.value = ""; }); };

// fcg_config/main 은 게임 스위치·가입·시간 제한과 같이 쓰는 문서라 바꿀 칸만 씁니다 (공지를 덮어쓰지 않게)
async function saveCfg(patch, fields) {
  const t = await tok();
  try { await setDoc("fcg_config/main", patch, t, fields); }
  catch (e) {
    if (e.status !== 404 && e.code !== "NOT_FOUND") throw e;
    await setDoc("fcg_config/main", { ...cfg, ...patch }, await tok());   // 아직 문서가 없을 때
  }
}

async function saveStudentNotice(sid, notice) {
  await setDoc(`fcg_students/${encodeURIComponent(sid)}`, { notice }, await tok(), ["notice"]);
  const s = students.find(x => x.sid === sid);
  if (s) s.notice = notice;
}

// ── 공지 탭 ───────────────────────────
function noticeTab(main) {
  main.innerHTML = `<div class="card">
      <h2>전체 공지 · 특별 멘트</h2>
      <p class="note" style="margin:0">학생 화면에 크게 한 번 뜨는 글입니다. 학생이 로그인할 때와 게임 중 3분마다 확인하고, 한 번 본 학생에게는 이 기기에서 다시 뜨지 않습니다. 새 글로 바꾸면 새 글이라 본 학생에게도 다시 한 번 뜨고, 같은 글은 다시 뜨지 않습니다.</p>
      <h3>지금 걸려 있는 공지</h3>
      <div id="nt-cur">${noticePreview(cfg?.notice, "all")}</div>
      <h3>새 전체 공지</h3>
      ${noticeForm("g-notice")}
      <p class="note">제목 40자, 멘트 300자까지. 사기 보너스를 고르면 학생이 확인을 누를 때 그 학생의 사기(0~100)가 그만큼 오릅니다. 게임을 하는 중에 확인하면 바로, 타이틀로 들어와 확인하면 다음에 게임을 시작할 때 오릅니다.</p>
    </div>
    <div class="card"><h2>특정 학생 · 여러 명에게만</h2>
      <p class="note" style="margin:0">'학생' 탭에서 <b>맨 앞 체크박스</b>로 여러 명을 골라 한 번에 같은 멘트를 보낼 수 있고, 한 명에게만 보내려면 그 학생의 <b>상세</b>를 열면 됩니다. 전체 공지와 개인 멘트가 둘 다 있으면 전체 공지를 먼저 보여 줍니다.</p>
    </div>`;
  const repaint = () => { $("#nt-cur", main).innerHTML = noticePreview(cfg?.notice, "all"); bindDel(); };
  const bindDel = () => $("#nt-cur [data-nt-del]", main)?.addEventListener("click", async e => {
    if (!confirm("전체 공지를 내릴까요? 학생 화면에서 사라집니다.")) return;
    e.target.disabled = true;
    try { await saveCfg({ notice: null }, ["notice"]); cfg.notice = null; repaint(); }
    catch (err) { alert(friendly(err)); e.target.disabled = false; }
  });
  bindDel();
  $("#g-notice-send", main).addEventListener("click", async e => {
    const f = readNotice("g-notice", main);
    const msg = $("#g-notice-msg", main);
    if (!f.ok) { msg.textContent = f.msg; msg.className = "msg err"; return; }
    if (cfg?.notice?.id && !confirm("지금 걸려 있는 공지를 새 글로 바꿀까요?")) return;
    e.target.disabled = true;
    try {
      await saveCfg({ notice: f.notice }, ["notice"]);
      cfg.notice = f.notice; repaint(); clearNoticeForm("g-notice", main);
      msg.textContent = "전체 공지를 보냈습니다."; msg.className = "msg ok";
    } catch (err) { msg.textContent = friendly(err); msg.className = "msg err"; }
    e.target.disabled = false;
  });
}

// ── 게임 스위치 ────────────────────────
function switchTab(main) {
  const q = cfg.quiet || {};
  main.innerHTML = `<div class="card"><h2>게임 열고 닫기</h2>
      <div class="switch">
        <label><input type="radio" name="open" value="1" ${cfg.open !== false ? "checked" : ""}><span>열림</span></label>
        <label><input type="radio" name="open" value="0" ${cfg.open === false ? "checked" : ""}><span>닫힘</span></label>
      </div>
      <div class="formgrid" style="margin-top:12px">
        <span>닫혔을 때 안내</span><input type="text" id="s-msg" value="${esc(cfg.message || "")}" placeholder="지금은 게임이 닫혀 있습니다.">
      </div>
      <p class="note">닫으면 학생 화면은 3분 안에 안내 화면으로 바뀝니다. 진행은 자동 저장되어 있어 다시 열면 이어서 할 수 있습니다. 선생님 계정은 닫혀 있어도 들어갈 수 있습니다. 오프라인 허용을 켜 준 학생도 인터넷이 되는 동안은 똑같이 닫힙니다(인터넷이 끊긴 기기만 잠금 없이 열립니다).</p>
    </div>
    <div class="card"><h2>학생 가입</h2>
      <label class="row"><input type="checkbox" id="su-on" ${cfg.signup !== false ? "checked" : ""}> <span>학생이 로그인 화면에서 직접 가입할 수 있게</span></label>
      <p class="note">끄면 가입 버튼이 사라지고, 이미 가입한 학생과 선생님이 등록한 학생만 들어올 수 있습니다. 직접 가입한 학생도 '학생' 탭에서 이름 고치기·차단·비밀번호·삭제를 할 수 있습니다.</p>
    </div>
    <div class="card"><h2>시간 제한</h2>
      <label class="row"><input type="checkbox" id="q-on" ${q.on ? "checked" : ""}> <span>정해진 시간에는 자동으로 닫기</span></label>
      <div class="formgrid" style="margin-top:12px">
        <span>닫히는 시간</span><div class="row"><input type="time" id="q-from" value="${esc(q.from || "22:00")}"> 부터 <input type="time" id="q-to" value="${esc(q.to || "07:00")}"> 까지</div>
        <span>안내 문구</span><input type="text" id="q-msg" value="${esc(q.message || "")}" placeholder="밤에는 쉬자! 내일 아침에 다시 만나요.">
      </div>
      <p class="note">한국 시간 기준, 매일 적용됩니다. 학생 기기의 시계를 기준으로 확인합니다.</p>
    </div>
    <div class="row"><button class="btn kit" id="s-save">저장</button><span class="msg" id="s-res"></span></div>`;
  $("#s-save", main).addEventListener("click", async e => {
    e.target.disabled = true;
    const next = {
      open: $("input[name=open]:checked", main).value === "1",
      signup: $("#su-on", main).checked,
      message: $("#s-msg", main).value.trim(),
      quiet: { on: $("#q-on", main).checked, from: $("#q-from", main).value || "22:00", to: $("#q-to", main).value || "07:00", message: $("#q-msg", main).value.trim() },
    };
    try {
      // 공지(notice)는 이 화면에서 다루지 않으므로 건드리지 않습니다 (바꿀 칸만 지정해서 씀)
      await saveCfg(next, ["open", "signup", "message", "quiet"]);
      cfg = { ...cfg, ...next }; render(); const r = $("#s-res"); r.textContent = "저장했습니다."; r.className = "msg ok";
    }
    catch (err) { const r = $("#s-res", main); r.textContent = friendly(err); r.className = "msg err"; e.target.disabled = false; }
  });
}

// ── 랭킹 탭 ───────────────────────────
// 학생 화면에는 선수 이름만, 여기서는 학번·실명까지. 값 고치기·이름 고치기·숨기기·삭제
let rank = null, rankCat = "goals", rankHidden = true;
async function loadRankAdmin() {
  const t = await tok();
  const [rows, who] = await Promise.all([listDocs("fcg_rank", t), listDocs("fcg_rank_who", t)]);
  const sidOf = new Map(who.map(w => [w.id, w.sid]));
  rank = rows.map(r => ({ ...r, sid: sidOf.get(r.id) || "" }));
}
function rankTab(main) {
  if (!rank) {
    main.innerHTML = `<div class="card"><p class="empty">랭킹을 불러오는 중…</p></div>`;
    loadRankAdmin().then(() => render()).catch(err => {
      main.innerHTML = `<div class="card"><h2>랭킹</h2><p class="msg err">${esc(friendly(err))}</p>
        <p class="note">처음 쓰는 거라면 Firebase 콘솔의 보안 규칙을 새 firestore.rules 로 바꿔 '게시'했는지 확인해 주세요.</p></div>`;
    });
    return;
  }
  const c = catOf(rankCat) || RANK_CATS[0];
  const list = rankList(rank, c.key, { withHidden: rankHidden });
  const nameOf = sid => students.find(x => x.sid === sid)?.name || "";
  const date = v => v ? String(v).slice(0, 10) : "";
  main.innerHTML = `<div class="card">
      <div class="row" style="justify-content:space-between;margin-bottom:10px;flex-wrap:wrap;gap:8px">
        <h2 style="margin:0">랭킹 · 선수 ${rank.length}명</h2>
        <div class="row" style="gap:10px">
          <select id="rk-cat">${RANK_TABS.map(t => `<optgroup label="${esc(t.icon + " " + t.label)}">${t.cats.map(x => `<option value="${x.key}" ${x.key === c.key ? "selected" : ""}>${esc(x.label)}</option>`).join("")}</optgroup>`).join("")}</select>
          <label class="row"><input type="checkbox" id="rk-hid" ${rankHidden ? "checked" : ""}> <span>숨긴 기록도 보기</span></label>
          <button class="btn sm" id="rk-reload">새로고침</button>
        </div>
      </div>
      <p class="note" style="margin:0 0 10px">${esc(c.desc)} · 이 부문 ${list.length}명</p>
      ${list.length ? `<div class="scroll"><table class="ranktable">
        <thead><tr><th>순위</th><th>선수</th><th class="num">기록</th><th>엔딩</th><th>학번</th><th>실명</th><th>날짜</th><th></th></tr></thead>
        <tbody>${list.map(x => { const r = x.row; return `<tr class="${r.hidden ? "blocked" : ""}">
          <td class="num">${r.hidden ? "–" : x.place}</td>
          <td><b>${esc(r.name)}</b> <small class="mute">${esc(r.pos || "")}</small>${r.hidden ? ` <span class="tag off">숨김</span>` : ""}</td>
          <td class="num"><b>${esc(fmtVal(c, x.value))}</b></td>
          <td><small>${esc([r.grade, r.ending].filter(Boolean).join(" "))}</small></td>
          <td>${esc(r.sid || "?")}</td><td>${esc(nameOf(r.sid))}</td><td><small class="mute">${esc(date(r.at))}</small></td>
          <td><div class="row" style="flex-wrap:nowrap">
            <button class="btn sm" data-rv="${esc(r.id)}">값</button>
            <button class="btn sm" data-rn="${esc(r.id)}">이름</button>
            <button class="btn sm" data-rh="${esc(r.id)}">${r.hidden ? "보이기" : "숨기기"}</button>
            <button class="btn sm danger" data-rd="${esc(r.id)}">삭제</button></div></td>
        </tr>`; }).join("")}</tbody></table></div>` : `<p class="empty">아직 이 부문에 오른 선수가 없습니다.</p>`}
      <p class="note" style="margin-top:10px">학생 화면에는 선수 이름·포지션·엔딩만 보이고, 학번과 실명은 이 화면에서만 보입니다. '숨기기'는 학생 화면의 모든 부문에서 그 선수를 가립니다. '값'은 지금 고른 부문의 숫자만 고칩니다.</p>
    </div>`;
  const find = id => rank.find(r => r.id === id);
  const act = async (b, fn) => { b.disabled = true; try { await fn(); render(); } catch (err) { alert(friendly(err)); b.disabled = false; } };
  $("#rk-cat", main).addEventListener("change", e => { rankCat = e.target.value; render(); });
  $("#rk-hid", main).addEventListener("change", e => { rankHidden = e.target.checked; render(); });
  $("#rk-reload", main).addEventListener("click", () => { rank = null; render(); });
  main.querySelectorAll("[data-rv]").forEach(b => b.addEventListener("click", () => {
    const r = find(b.dataset.rv);
    const v = prompt(`${r.name} · ${c.label}\n새 값을 숫자로 적어 주세요. (비우면 이 부문에서 빠짐)`, r.s?.[c.key] ?? "");
    if (v === null) return;
    const n = v.trim() === "" ? null : Number(v);
    if (n !== null && !Number.isFinite(n)) return alert("숫자로 적어 주세요.");
    act(b, async () => { await setDoc(`fcg_rank/${r.id}`, { s: { [c.key]: n } }, await tok(), [`s.${c.key}`]); r.s = { ...r.s, [c.key]: n }; });
  }));
  main.querySelectorAll("[data-rn]").forEach(b => b.addEventListener("click", () => {
    const r = find(b.dataset.rn);
    const v = prompt("학생 화면에 보일 선수 이름", r.name);
    if (v === null || !v.trim()) return;
    act(b, async () => { await setDoc(`fcg_rank/${r.id}`, { name: v.trim().slice(0, 20) }, await tok(), ["name"]); r.name = v.trim().slice(0, 20); });
  }));
  main.querySelectorAll("[data-rh]").forEach(b => b.addEventListener("click", () => {
    const r = find(b.dataset.rh);
    act(b, async () => { await setDoc(`fcg_rank/${r.id}`, { hidden: !r.hidden }, await tok(), ["hidden"]); r.hidden = !r.hidden; });
  }));
  main.querySelectorAll("[data-rd]").forEach(b => b.addEventListener("click", () => {
    const r = find(b.dataset.rd);
    if (!confirm(`${r.name} (${r.sid || "학번 모름"}) 선수의 랭킹 기록을 모든 부문에서 지울까요?\n되돌릴 수 없습니다.`)) return;
    act(b, async () => { const t = await tok(); await delDoc(`fcg_rank/${r.id}`, t); await delDoc(`fcg_rank_who/${r.id}`, t).catch(() => {}); rank = rank.filter(x => x.id !== r.id); });
  }));
}

// ── 시작 ─────────────────────────────
(async () => {
  sess = readSess();
  if (!sess) return renderLogin();
  try { await loadAll(); render(); }
  catch (e) { writeSess(null); renderLogin(e.status === 401 || e.status === 400 ? "다시 로그인해 주세요." : friendly(e)); }
})();

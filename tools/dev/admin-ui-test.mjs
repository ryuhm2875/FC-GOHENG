// 관리자 페이지 '학생' 탭 UI를 확인합니다: 요약 KPI · 검색/필터 · 등록 칸 접기 · 상세 계정 관리 · 모바일 카드 보기
// 가짜 Firebase(tools/dev/fbmock.mjs)와 파일 서버를 스스로 띄웠다가 끝나면 끕니다.
// 사용: node tools/dev/admin-ui-test.mjs        (playwright 위치는 PW_ROOT 로 바꿀 수 있음)
// 마지막에 "통과 n / 실패 m" 이 나오고, 실패가 있으면 exit code 1.
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { extname, join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(process.env.PW_ROOT || "/usr/lib/node_modules/");
const { chromium } = require("playwright");

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const PORT = +(process.env.PORT || 8767), FB_PORT = +(process.env.FB_PORT || 8793);
const SITE = `http://127.0.0.1:${PORT}`, FB = `http://127.0.0.1:${FB_PORT}`;
const ADMIN_UID = "hagCnEPjGZdp0a5WHAT8UZbSy173";
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json",
  ".webmanifest": "application/manifest+json", ".webp": "image/webp", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml", ".mp3": "audio/mpeg", ".mp4": "video/mp4", ".ico": "image/x-icon", ".woff2": "font/woff2" };

let pass = 0; const fails = [];
const check = (name, ok, info = "") => { if (ok) { pass++; console.log("  ✓ " + name); } else { fails.push(name + (info ? ` — ${info}` : "")); console.log("  ✗ " + name + (info ? ` — ${info}` : "")); } };

const fileServer = createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (p.endsWith("/")) p += "index.html";
    const file = join(ROOT, p);
    if (!file.startsWith(ROOT)) { res.writeHead(403); res.end(); return; }
    const body = await readFile(file);
    res.writeHead(200, { "Content-Type": MIME[extname(file).toLowerCase()] || "application/octet-stream", "Cache-Control": "no-store" });
    res.end(body);
  } catch { res.writeHead(404); res.end("not found"); }
});

const fb = spawn(process.execPath, [join(ROOT, "tools/dev/fbmock.mjs"), String(FB_PORT)], { env: { ...process.env, MOCK_ADMIN_UID: ADMIN_UID }, stdio: process.env.FB_LOG ? "inherit" : "ignore" });
const ready = async url => { for (let i = 0; i < 60; i++) { try { await fetch(url); return true; } catch { await new Promise(r => setTimeout(r, 100)); } } return false; };
const seed = async body => {
  const r = await fetch(`${FB}/__seed`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error("seed 실패 " + r.status);
};
const store = async () => (await (await fetch(`${FB}/__stats`)).json()).docs;

const MIN = 60000, DAY = 86400000, now = Date.now();
const CFG = { open: true, signup: true, message: "", quiet: { on: false, from: "22:00", to: "07:00", message: "" } };
// 20301 최근 접속(오늘) · 20302 사흘 전(진행 없음) · 20303 차단·최근 접속·진행 중
const STUDENTS = {
  "fcg_login/20301": { key: "k1", blocked: false, offline: false },
  "fcg_login/20302": { key: "k2", blocked: false, offline: false },
  "fcg_login/20303": { key: "k3", blocked: true, offline: false },
  "fcg_students/20301": { name: "김민준", created: "2026-12-01T00:00:00.000Z", lastSeen: now - 3 * MIN,
    now: { when: "중3 9월 3주", pos: "MF", detail: "중앙 미드필더", ending: "주전 도약", ovr: 78, turn: 5, apps: 12, goals: 3, assists: 4, rating: 7.1 } },
  "fcg_students/20302": { name: "이서준", created: "2026-12-01T00:00:00.000Z", lastSeen: now - 3 * DAY },
  "fcg_students/20303": { name: "박지훈", created: "2026-12-01T00:00:00.000Z", lastSeen: now - 40 * MIN,
    now: { when: "중2 11월 2주", pos: "DF", detail: "왼쪽 풀백", ovr: 66, turn: 3, apps: 8, goals: 0, assists: 1, rating: 6.4 } },
  "fcg_config/main": CFG,
};
const USERS = { "20301.k1@fc.goheung": { pw: "fcg-1234", uid: "u20301" } };

let promptAnswer = null;
const open = async (browser, { page = "/admin.html", viewport = { width: 1280, height: 900 } } = {}) => {
  const ctx = await browser.newContext({ viewport, serviceWorkers: "block", reducedMotion: "reduce", acceptDownloads: true });
  const p = await ctx.newPage(); const errs = [];
  p.on("pageerror", e => errs.push(e.message));
  p.on("dialog", d => d.type() === "prompt" ? d.accept(promptAnswer ?? "") : d.accept());
  await p.addInitScript(b => { globalThis.FCG_FB_BASE = { auth: b + "/auth", token: b + "/token", store: b + "/store" }; }, FB);
  p._errs = errs;
  await p.goto(SITE + page);
  return p;
};
const login = async p => {
  await p.waitForSelector(".login form");
  await p.fill(".login input[name=email]", "admin@test.local");
  await p.fill(".login input[name=pw]", "admin123");
  await p.click(".login button[type=submit]");
  await p.waitForSelector(".tabs [data-tab=students]", { timeout: 20000 });
  await p.waitForSelector("[data-row]", { timeout: 20000 });
};
const shown = p => p.evaluate(() => [...document.querySelectorAll("[data-row]")].filter(tr => !tr.hidden).map(tr => tr.dataset.sid));
const kpi = (p, k) => p.$eval(`.kpis-top [data-kpi="${k}"] b`, el => el.textContent.trim());
const avgOvr = p => p.$eval(".kpis-top .kpi:last-child b", el => el.textContent.trim());
const rowText = (p, sid) => p.$eval(`[data-row][data-sid="${sid}"]`, el => el.innerText.replace(/\s+/g, " ").trim());

const browser = await chromium.launch({ env: { ...process.env, LANG: process.env.LANG || "C.UTF-8" } });   // 로케일이 없으면 한글 파일 이름이 "download"로 바뀜 (§139)
try {
  await Promise.all([new Promise(r => fileServer.listen(PORT, r)), ready(`${FB}/__stats`)]);
  console.log(`파일 서버 ${SITE} · 가짜 Firebase ${FB}`);
  await seed({ users: USERS, docs: STUDENTS });

  // ── 1. 데스크톱: KPI·목록 첫 배치·가로 스크롤 없음 ──
  console.log("\n[1] 요약 KPI · 학생 목록");
  const adm = await open(browser);
  await login(adm);
  check("전체 학생 수", (await kpi(adm, "all")) === "3", await kpi(adm, "all"));
  check("오늘 접속 수(24시간 안)", (await kpi(adm, "active")) === "2", await kpi(adm, "active"));
  check("진행 중 수", (await kpi(adm, "prog")) === "2", await kpi(adm, "prog"));
  check("평균 종합 OVR", (await avgOvr(adm)) === "72", await avgOvr(adm));
  const order = await adm.evaluate(() => [...document.querySelector("#main").children].map(el => el.className));
  check("요약 KPI가 학생 목록 카드보다 위에 있다", order[0].includes("kpis") && order[1].includes("card"), JSON.stringify(order));
  check("등록 칸은 기본으로 접혀 있다", await adm.$eval("#reg-panel", el => el.hidden));
  check("목록 헤더에 '+ 학생 등록' 버튼", (await adm.textContent("#reg-toggle")).includes("학생 등록"), await adm.textContent("#reg-toggle"));
  const cols = await adm.$$eval(".stutable thead th", els => els.map(e => e.textContent.replace(/[▲▼]/g, "").trim()).filter(Boolean));
  check("표 열이 핵심만 남았다", cols.join("|") === "학번 · 이름|상태|진행|종합|성향|최근 접속", cols.join("|"));
  const rowButtons = await adm.$$eval("[data-row] .c-act button", els => els.map(e => e.textContent.trim()));
  check("행에는 [상세] 버튼만 있다", rowButtons.every(t => t === "상세"), JSON.stringify(rowButtons));
  const wide = async w => {
    await adm.setViewportSize({ width: w, height: 900 });
    await adm.waitForTimeout(150);
    return adm.evaluate(() => { const s = document.querySelector(".scroll"); return { inner: document.documentElement.scrollWidth, view: window.innerWidth, box: s.scrollWidth, boxView: s.clientWidth }; });
  };
  for (const w of [1280, 1024]) {
    const m = await wide(w);
    check(`${w}px 에서 가로 스크롤 없음`, m.box <= m.boxView + 1 && m.inner <= m.view + 1, JSON.stringify(m));
  }
  check("최근 24시간 접속은 초록 점으로 표시", (await adm.$$(".stutable .seen.on")).length === 2, String((await adm.$$(".stutable .seen.on")).length));
  check("사흘 전 접속은 강조하지 않음", (await rowText(adm, "20302")).includes("3일 전"), await rowText(adm, "20302"));

  // ── 2. 검색·필터·전체 선택 ──
  console.log("\n[2] 검색 · 필터");
  await adm.fill("#q", "민준");
  check("이름으로 찾기", JSON.stringify(await shown(adm)) === '["20301"]', JSON.stringify(await shown(adm)));
  await adm.fill("#q", "20303");
  check("학번으로 찾기", JSON.stringify(await shown(adm)) === '["20303"]', JSON.stringify(await shown(adm)));
  check("찾은 수가 제목에 보인다", (await adm.textContent("#list-n")) === "1/3", await adm.textContent("#list-n"));
  await adm.fill("#q", "없는이름");
  check("맞는 학생이 없으면 안내", await adm.$eval("#no-hit", el => !el.hidden));
  await adm.fill("#q", "");
  check("검색을 지우면 모두 보인다", (await shown(adm)).length === 3);
  await adm.click('[data-filter=active]');
  check("필터: 오늘 접속", JSON.stringify((await shown(adm)).sort()) === '["20301","20303"]', JSON.stringify(await shown(adm)));
  await adm.click('[data-filter=blocked]');
  check("필터: 차단됨", JSON.stringify(await shown(adm)) === '["20303"]', JSON.stringify(await shown(adm)));
  await adm.check("#pick-head");
  check("전체 선택은 보이는 학생만 고른다", (await adm.textContent("#pick-n")).includes("선택 1명"), await adm.textContent("#pick-n"));
  await adm.uncheck("#pick-head");
  await adm.click('[data-kpi=prog]');
  check("KPI 칸을 눌러도 같은 필터가 걸린다", JSON.stringify((await shown(adm)).sort()) === '["20301","20303"]', JSON.stringify(await shown(adm)));
  await adm.click('[data-filter=all]');
  check("전체로 돌아오기", (await shown(adm)).length === 3);
  await adm.click('.stutable thead [data-sort=seen]');
  check("열 제목 정렬이 그대로 동작", (await adm.textContent('.stutable thead [data-sort=seen]')).match(/[▲▼]/) !== null);

  // ── 3. 등록 칸 접기/펼치기와 실제 등록 ──
  console.log("\n[3] 학생 등록");
  await adm.click("#reg-toggle");
  check("토글하면 등록 칸이 열린다", !(await adm.$eval("#reg-panel", el => el.hidden)));
  await adm.fill("#a-sid", "20304");
  await adm.fill("#a-name", "최현우");
  await adm.fill("#a-pw", "1234");
  await adm.click("#a-add");
  await adm.waitForFunction(() => document.querySelectorAll("[data-row]").length === 4, null, { timeout: 15000 });
  check("등록한 학생이 목록에 들어온다", (await shown(adm)).includes("20304"), JSON.stringify(await shown(adm)));
  check("등록 뒤에도 칸이 열려 있고 안내가 보인다", !(await adm.$eval("#reg-panel", el => el.hidden)) && (await adm.textContent("#a-msg")).includes("등록했습니다"), await adm.textContent("#a-msg"));
  await adm.click("#reg-toggle");
  check("다시 누르면 접힌다", await adm.$eval("#reg-panel", el => el.hidden));

  // ── 4. 상세 창의 계정 관리 ──
  console.log("\n[4] 상세 창 계정 관리");
  await adm.click('[data-detail="20301"]');
  await adm.waitForSelector("#d-manage");
  const manage = await adm.$$eval("#d-manage [data-m]", els => els.map(e => e.textContent.trim()));
  check("계정 관리 버튼 다섯 가지", manage.join("|") === "차단|오프라인 허용|이름 바꾸기|비밀번호 바꾸기|학생 삭제", manage.join("|"));
  await adm.click('#d-manage [data-m=block]');
  await adm.waitForFunction(() => document.querySelector("#d-tags").innerText.includes("차단"), null, { timeout: 15000 });
  check("상세에서 차단하면 서버에 저장", (await store())["fcg_login/20301"]?.blocked === true);
  check("상세 창 표시가 바로 바뀐다", (await adm.textContent("#d-tags")).includes("차단") && (await adm.textContent('#d-manage [data-m=block]')).includes("차단 해제"), await adm.textContent("#d-tags"));
  check("뒤 목록에도 바로 반영", (await rowText(adm, "20301")).includes("차단"), await rowText(adm, "20301"));
  await adm.click('#d-manage [data-m=offline]');
  await adm.waitForFunction(() => document.querySelector("#d-tags").innerText.includes("오프라인"), null, { timeout: 15000 });
  check("오프라인 허용도 저장", (await store())["fcg_login/20301"]?.offline === true);
  check("차단은 그대로(칸만 바꿈)", (await store())["fcg_login/20301"]?.blocked === true && (await store())["fcg_login/20301"]?.key === "k1");
  promptAnswer = "김민준짱";
  await adm.click('#d-manage [data-m=name]');
  await adm.waitForFunction(() => document.querySelector("#d-title").innerText.includes("김민준짱"), null, { timeout: 15000 });
  check("이름 바꾸기가 저장된다", (await store())["fcg_students/20301"]?.name === "김민준짱", JSON.stringify((await store())["fcg_students/20301"]));
  check("이름 바꾸면 목록에도 보인다", (await rowText(adm, "20301")).includes("김민준짱"), await rowText(adm, "20301"));
  await adm.click("#dlg [data-close]");

  // ── 5. 삭제 ──
  console.log("\n[5] 학생 삭제");
  await adm.click('[data-detail="20304"]');
  await adm.waitForSelector("#d-manage");
  await adm.click('#d-manage [data-m=del]');
  await adm.waitForFunction(() => document.querySelectorAll("[data-row]").length === 3, null, { timeout: 15000 });
  const d5 = await store();
  check("삭제하면 로그인·기록이 지워진다", !d5["fcg_login/20304"] && !d5["fcg_students/20304"], JSON.stringify(Object.keys(d5).filter(k => k.includes("20304"))));
  check("삭제 뒤 창이 닫히고 목록에서 빠진다", (await adm.$eval("#dlg", el => el.open)) === false && !(await shown(adm)).includes("20304"));
  check("관리자 화면에 오류 없음", adm._errs.length === 0, adm._errs.join(" / "));

  // ── 6. 모바일: 카드형 목록 ──
  console.log("\n[6] 모바일(390px) 카드 보기");
  const mob = await open(browser, { viewport: { width: 390, height: 844 } });
  await login(mob);
  const ms = await mob.evaluate(() => {
    const tr = document.querySelector("[data-row]");
    return { disp: getComputedStyle(tr).display, head: getComputedStyle(document.querySelector(".stutable thead")).display,
      kpiCols: getComputedStyle(document.querySelector(".kpis-top")).gridTemplateColumns.split(" ").length,
      inner: document.documentElement.scrollWidth, view: window.innerWidth, rowW: Math.round(tr.getBoundingClientRect().width), bodyW: Math.round(document.body.clientWidth) };
  });
  check("표를 카드(grid)로 바꾼다", ms.disp === "grid", ms.disp);
  check("표 머리글은 숨긴다", ms.head === "none", ms.head);
  check("요약 KPI는 2열", ms.kpiCols === 2, String(ms.kpiCols));
  check("옆으로 넘치지 않는다", ms.inner <= ms.view + 1 && ms.rowW <= ms.bodyW, JSON.stringify(ms));
  await mob.click('[data-detail="20302"]');
  await mob.waitForSelector("#d-manage");
  const dlgOk = await mob.evaluate(() => { const d = document.querySelector("#dlg"); const r = d.getBoundingClientRect(); return r.width <= window.innerWidth + 1 && d.querySelector("#d-manage"); }).catch(() => false);
  check("모바일에서도 상세 창·계정 관리가 열린다", !!dlgOk);
  await mob.click("#dlg [data-close]");
  check("모바일 오류 없음", mob._errs.length === 0, mob._errs.join(" / "));

  // ── 7. CSV 내려받기 ──
  console.log("\n[7] CSV 내려받기");
  const [dl] = await Promise.all([adm.waitForEvent("download", { timeout: 15000 }), adm.click("#csv")]);
  check("CSV 파일이 내려온다", dl.suggestedFilename().startsWith("드림프로젝트_학생기록_"), dl.suggestedFilename());
} catch (e) {
  fails.push("예외: " + (e?.message || e));
  console.log("\n예외: " + (e?.stack || e));
} finally {
  await browser.close();
  fb.kill();
  fileServer.close();
}
console.log(`\n통과 ${pass} / 실패 ${fails.length}`);
if (fails.length) { console.log(fails.map(f => " - " + f).join("\n")); process.exit(1); }

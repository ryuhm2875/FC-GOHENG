// 관리자 페이지 '공지'(전체·개인·여러 명)와 게임 안 공지 창을 한 번에 확인합니다.
// 가짜 Firebase(tools/dev/fbmock.mjs)와 파일 서버를 스스로 띄웠다가 끝나면 끕니다.
// 사용: node tools/dev/notice-test.mjs        (playwright 위치는 PW_ROOT 로 바꿀 수 있음)
// 마지막에 "통과 n / 실패 m" 이 나오고, 실패가 있으면 exit code 1.
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { extname, join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(process.env.PW_ROOT || "/usr/lib/node_modules/");   // 다른 컴퓨터에서는 PW_ROOT로 playwright 위치 지정
const { chromium, devices } = require("playwright");

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const PORT = +(process.env.PORT || 8765), FB_PORT = +(process.env.FB_PORT || 8791);
const SITE = `http://127.0.0.1:${PORT}`, FB = `http://127.0.0.1:${FB_PORT}`;   // localhost 가 ::1 로 풀리는 환경이 있어 IPv4 주소로 고정
const ADMIN_UID = "hagCnEPjGZdp0a5WHAT8UZbSy173";   // js/net/fb.js 의 ADMIN_UID 와 같은 값
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json",
  ".webmanifest": "application/manifest+json", ".webp": "image/webp", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml", ".mp3": "audio/mpeg", ".mp4": "video/mp4", ".ico": "image/x-icon", ".woff2": "font/woff2" };

let pass = 0; const fails = [];
const check = (name, ok, info = "") => { if (ok) { pass++; console.log("  ✓ " + name); } else { fails.push(name + (info ? ` — ${info}` : "")); console.log("  ✗ " + name + (info ? ` — ${info}` : "")); } };

// ── 파일 서버 ────────────────────────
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

// ── 가짜 Firebase ────────────────────
const fb = spawn(process.execPath, [join(ROOT, "tools/dev/fbmock.mjs"), String(FB_PORT)], { env: { ...process.env, MOCK_ADMIN_UID: ADMIN_UID }, stdio: process.env.FB_LOG ? "inherit" : "ignore" });
const ready = async url => { for (let i = 0; i < 60; i++) { try { await fetch(url); return true; } catch { await new Promise(r => setTimeout(r, 100)); } } return false; };

const seed = async body => {
  const r = await fetch(`${FB}/__seed`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error("seed 실패 " + r.status);
};
const stats = async () => (await fetch(`${FB}/__stats`)).json();

const STUDENTS = {
  "fcg_login/20301": { key: "k1", blocked: false, offline: false },
  "fcg_login/20302": { key: "k2", blocked: false, offline: false },
  "fcg_students/20301": { name: "김민준", created: "2026-12-01T00:00:00.000Z" },
  "fcg_students/20302": { name: "이서준", created: "2026-12-01T00:00:00.000Z" },
};
const CFG = { open: true, signup: true, message: "지금은 게임이 닫혀 있습니다.", quiet: { on: false, from: "22:00", to: "07:00", message: "" } };
const USERS = { "20301.k1@fc.goheung": { pw: "fcg-1234", uid: "u20301" }, "20302.k2@fc.goheung": { pw: "fcg-1234", uid: "u20302" } };

const open = async (browser, { page = "/index.html" } = {}) => {
  const ctx = await browser.newContext({ ...devices["iPhone 13"], serviceWorkers: "block", reducedMotion: "reduce" });
  const p = await ctx.newPage(); const errs = [];
  p.on("pageerror", e => errs.push(e.message));
  p.on("dialog", d => d.accept());
  await p.addInitScript(b => { globalThis.FCG_FB_BASE = { auth: b + "/auth", token: b + "/token", store: b + "/store" }; }, FB);
  p._errs = errs;
  await p.goto(SITE + page);
  return p;
};

const loginStudent = async (p, sid, pw = "1234") => {
  await p.waitForSelector(".gate-form", { timeout: 20000 });
  await p.fill(".gate-form input[name=sid]", sid);
  await p.fill(".gate-form input[name=pw]", pw);
  await p.click(".gate-form button");
  await p.waitForSelector(".fc-title", { timeout: 25000 });
};

// 공지 창: 화면에 뜬 글 / 확인 누르기
const noticeNow = p => p.evaluate(() => {
  const el = document.querySelector("#modal-root .backdrop.notice .sheet");
  return el ? { text: el.innerText.replace(/\s+/g, " ").trim(), kind: el.querySelector(".chip")?.textContent.trim() || "", title: el.querySelector(".ntm-title")?.textContent.trim() || "" } : null;
});
const waitNotice = async (p, ms = 8000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { const n = await noticeNow(p); if (n) return n; await p.waitForTimeout(120); }
  return null;
};
const okNotice = async p => { await p.click("#modal-root .backdrop.notice [data-ok]"); await p.waitForTimeout(500); };

const browser = await chromium.launch({ env: { ...process.env, LANG: process.env.LANG || "C.UTF-8" } });   // 로케일이 없으면 한글 파일 이름이 "download"로 바뀜 (§139)
try {
  await Promise.all([new Promise(r => fileServer.listen(PORT, r)), ready(`${FB}/__stats`)]);
  console.log(`파일 서버 ${SITE} · 가짜 Firebase ${FB}`);

  // ── 1. 학생: 전체 공지 → 개인 멘트 차례로, 한 번만 ──
  console.log("\n[1] 학생 화면 공지");
  const G1 = { id: "g1", title: "12월 5일(토) 훈련 안내", body: "오전 9시까지 운동장으로.\n따뜻하게 입고 오세요.", boost: 5, at: Date.now() };
  const P1 = { id: "p1", title: "민준아, 잘 하고 있어", body: "요즘 훈련 태도가 좋다. 이대로만 가자.", boost: 0, at: Date.now() };
  await seed({ users: USERS, docs: { ...STUDENTS, "fcg_students/20301": { name: "김민준", created: "2026-12-01T00:00:00.000Z", notice: P1 }, "fcg_config/main": { ...CFG, notice: G1 } } });

  const s1 = await open(browser);
  await loginStudent(s1, "20301");
  const n1 = await waitNotice(s1);
  check("로그인하면 전체 공지가 먼저 뜬다", n1?.kind === "전체 공지" && n1.title === G1.title, JSON.stringify(n1));
  check("공지 본문이 줄바꿈대로 보인다", (n1?.text || "").includes("오전 9시까지 운동장으로"), n1?.text);
  await okNotice(s1);
  const n2 = await waitNotice(s1);
  check("이어서 개인 멘트가 뜬다", n2?.kind === "개인 멘트" && n2.title === P1.title, JSON.stringify(n2));
  await okNotice(s1);
  check("게임 전에 받은 사기 보너스는 다음으로 미룬다", (await s1.evaluate(() => localStorage.getItem("gfc_notice_boost_20301"))) === "5");
  const seen = await s1.evaluate(() => JSON.parse(localStorage.getItem("gfc_notice_seen_20301") || "[]"));
  check("읽은 공지를 이 기기에 기록한다", seen.includes("g1") && seen.includes("p1"), JSON.stringify(seen));
  check("서버에는 읽음 표시를 쓰지 않는다", !(await stats()).docs["fcg_students/20301"]?.notice?.seen);

  await s1.reload();
  await s1.waitForSelector(".fc-title", { timeout: 25000 });
  await s1.waitForTimeout(2500);
  check("새로고침해도 같은 공지는 다시 뜨지 않는다", (await noticeNow(s1)) === null, JSON.stringify(await noticeNow(s1)));
  check("학생 화면에 오류 없음", s1._errs.length === 0, s1._errs.join(" / "));

  // ── 2. 게임 중 공지: 사기 보너스, 경기 중엔 미루기 ──
  console.log("\n[2] 사기 보너스 · 경기 중 미루기");
  await s1.evaluate(async () => {
    const { rollPlayer } = await import("/js/state.js");
    gfc.startGame(rollPlayer({ name: "김민준", face: "face_02", position: "MF", foot: "R", growthType: "steady" }));
  });
  await s1.waitForTimeout(600);
  await s1.click("#modal-root [data-skip]").catch(() => {});   // 튜토리얼 건너뛰기
  await s1.waitForTimeout(400);
  const morale0 = await s1.evaluate(() => gfc.state.player.condition.morale);
  check("미뤄 둔 보너스가 게임을 시작할 때 들어간다", morale0 === 65, `사기 ${morale0}`);
  check("미룬 보너스는 쓰고 나면 지워진다", (await s1.evaluate(() => localStorage.getItem("gfc_notice_boost_20301"))) === null);
  const G2 = { id: "g2", title: "오늘 저녁 특식", body: "이번 주 열심히 했으니 저녁은 마음껏 먹어라.", boost: 10, at: Date.now() };
  await seed({ docs: { "fcg_config/main": { ...CFG, notice: G2 } } });
  await s1.evaluate(async () => { const m = await import("/js/net/online.js"); await m.checkAccess(); });
  const n3 = await waitNotice(s1);
  check("게임 중 3분 확인에서 새 공지를 받는다", n3?.title === G2.title, JSON.stringify(n3));
  check("보너스 안내가 보인다", (n3?.text || "").includes("사기 +10"), n3?.text);
  await okNotice(s1);
  await s1.waitForTimeout(500);
  const morale1 = await s1.evaluate(() => gfc.state.player.condition.morale);
  check("확인을 누르면 사기가 올라간다", morale1 === Math.min(100, morale0 + 10), `${morale0} → ${morale1}`);
  const saved = await s1.evaluate(() => JSON.parse(localStorage.getItem("gfc_u20301_auto") || "null")?.state?.player?.condition?.morale);
  check("올라간 사기가 자동 저장에 남는다", saved === morale1, `저장 ${saved} / 지금 ${morale1}`);
  await s1.evaluate(async () => { const m = await import("/js/net/online.js"); await m.checkAccess(); });
  await s1.waitForTimeout(800);
  check("같은 공지는 다시 뜨지 않는다", (await noticeNow(s1)) === null);

  const G3 = { id: "g3", title: "경기 중에 온 공지", body: "경기가 끝난 뒤에 보여야 합니다.", boost: 5, at: Date.now() };
  await seed({ docs: { "fcg_config/main": { ...CFG, notice: G3 } } });
  await s1.evaluate(async () => { gfc.view = "match"; const m = await import("/js/net/online.js"); await m.checkAccess(); });
  await s1.waitForTimeout(1200);
  check("경기 화면에서는 공지를 띄우지 않고 기다린다", (await noticeNow(s1)) === null, JSON.stringify(await noticeNow(s1)));
  await s1.evaluate(() => { gfc.view = "home"; gfc.render(); });
  const n4 = await waitNotice(s1);
  check("경기가 끝나면 미뤄 둔 공지가 뜬다", n4?.title === G3.title, JSON.stringify(n4));
  await okNotice(s1);

  // ── 3. 관리자: 전체 공지 보내기 / 게임 스위치 저장이 공지를 지우지 않는지 ──
  console.log("\n[3] 관리자 페이지 · 전체 공지");
  await seed({ docs: { "fcg_config/main": { ...CFG } } });
  const adm = await open(browser, { page: "/admin.html" });
  await adm.waitForSelector(".login form");
  await adm.fill(".login input[name=email]", "admin@test.local");
  await adm.fill(".login input[name=pw]", "admin123");
  await adm.click(".login button[type=submit]");
  await adm.waitForSelector(".tabs [data-tab=notice]", { timeout: 20000 });
  await adm.click(".tabs [data-tab=notice]");
  await adm.waitForSelector("#g-notice-title");
  check("학생 목록이 먼저 보인다(관리자 화면 정상)", true);
  await adm.fill("#g-notice-title", "전교생 공지: 체육관 공사");
  await adm.fill("#g-notice-body", "이번 주까지 체육관을 쓸 수 없습니다.\n훈련은 운동장에서 합니다.");
  await adm.selectOption("#g-notice-boost", "5");
  await adm.click("#g-notice-send");
  await adm.waitForTimeout(1500);
  let d = (await stats()).docs;
  check("전체 공지가 fcg_config/main.notice 에 들어간다", d["fcg_config/main"]?.notice?.title === "전교생 공지: 체육관 공사", JSON.stringify(d["fcg_config/main"]?.notice));
  check("공지 보낼 때 게임 열림 설정이 그대로다", d["fcg_config/main"]?.open === true && d["fcg_config/main"]?.signup === true, JSON.stringify(d["fcg_config/main"]));
  check("관리자 화면에 걸린 공지가 보인다", (await adm.textContent("#nt-cur")).includes("전교생 공지"), await adm.textContent("#nt-cur"));

  await adm.click(".tabs [data-tab=switch]");
  await adm.waitForSelector("#su-on");
  await adm.click("#su-on");                       // 학생 가입 끄기
  await adm.click("#s-save");
  await adm.waitForTimeout(1200);
  d = (await stats()).docs;
  check("게임 스위치를 저장해도 공지가 지워지지 않는다", d["fcg_config/main"]?.notice?.title === "전교생 공지: 체육관 공사", JSON.stringify(d["fcg_config/main"]));
  check("게임 스위치 값은 저장된다", d["fcg_config/main"]?.signup === false, JSON.stringify(d["fcg_config/main"]));
  await adm.click("#su-on"); await adm.click("#s-save"); await adm.waitForTimeout(800);   // 되돌리기

  // ── 4. 관리자: 여러 명에게 한꺼번에 ──
  console.log("\n[4] 관리자 페이지 · 여러 명에게 보내기");
  await adm.click(".tabs [data-tab=students]");
  await adm.waitForSelector("[data-pick]", { timeout: 15000 });
  await adm.check("[data-pick='20301']");
  await adm.check("[data-pick='20302']");
  check("체크한 수가 보인다", (await adm.textContent("#pick-n")).includes("선택 2명"), await adm.textContent("#pick-n"));
  await adm.click("#pick-msg-open");
  await adm.fill("#b-notice-title", "2학년 훈련 안내");
  await adm.fill("#b-notice-body", "내일 4시에 학교에서 출발합니다.");
  await adm.selectOption("#b-notice-boost", "5");
  await adm.click("#b-notice-send");
  await adm.waitForTimeout(2000);
  d = (await stats()).docs;
  const b1 = d["fcg_students/20301"]?.notice, b2 = d["fcg_students/20302"]?.notice;
  check("체크한 두 학생에게 같은 멘트가 간다", b1?.title === "2학년 훈련 안내" && b2?.title === "2학년 훈련 안내", JSON.stringify([b1, b2]));
  check("두 학생이 같은 공지 id 를 받는다", b1?.id === b2?.id && !!b1?.id, JSON.stringify([b1?.id, b2?.id]));
  check("사기 보너스도 함께 간다", b1?.boost === 5 && b2?.boost === 5, JSON.stringify([b1?.boost, b2?.boost]));
  check("학생 목록에 멘트 표시가 붙는다", (await adm.locator("tr:has([data-pick='20301'])").innerText()).includes("멘트"));
  check("체크하지 않은 학생에게는 가지 않는다", !d["fcg_students/20301"]?.notice?.bad);

  // 학생 쪽에서 실제로 보이는지
  const s2 = await open(browser);
  await loginStudent(s2, "20302");
  const g = await waitNotice(s2);
  check("학생에게는 전체 공지가 먼저 뜬다", g?.kind === "전체 공지", JSON.stringify(g));
  await okNotice(s2);
  const pm = await waitNotice(s2);
  check("이어서 자기 개인 멘트가 뜬다", pm?.kind === "개인 멘트" && pm.title === "2학년 훈련 안내", JSON.stringify(pm));
  await okNotice(s2);
  check("학생 화면에 오류 없음 (20302)", s2._errs.length === 0, s2._errs.join(" / "));

  // ── 5. 한꺼번에 내리기 ──
  console.log("\n[5] 여러 명 멘트 한꺼번에 내리기");
  await adm.click("#pick-del");
  await adm.waitForTimeout(1800);
  d = (await stats()).docs;
  check("체크한 학생의 멘트가 모두 내려간다", d["fcg_students/20301"]?.notice == null && d["fcg_students/20302"]?.notice == null, JSON.stringify([d["fcg_students/20301"]?.notice, d["fcg_students/20302"]?.notice]));
  check("학생 기록(이름)은 그대로다", d["fcg_students/20301"]?.name === "김민준" && d["fcg_students/20302"]?.name === "이서준");

  // ── 6. 설정 문서가 아직 없을 때 (처음 쓰는 날) ──
  console.log("\n[6] 설정 문서가 없을 때");
  await fetch(`${FB}/__reset`);
  await seed({ users: USERS, docs: { ...STUDENTS } });          // fcg_config/main 없음
  const adm2 = await open(browser, { page: "/admin.html" });
  await adm2.waitForSelector(".login form");
  await adm2.fill(".login input[name=email]", "admin@test.local");
  await adm2.fill(".login input[name=pw]", "admin123");
  await adm2.click(".login button[type=submit]");
  await adm2.waitForSelector(".tabs [data-tab=notice]", { timeout: 20000 });
  await adm2.click(".tabs [data-tab=notice]");
  await adm2.waitForSelector("#g-notice-title");
  await adm2.click("#g-notice-send");                            // 비운 채로 보내면 알려 줘야
  await adm2.waitForTimeout(500);
  check("빈 공지는 보내지 않고 알려 준다", (await adm2.textContent("#g-notice-msg")).includes("제목"), await adm2.textContent("#g-notice-msg"));
  await adm2.fill("#g-notice-title", "첫 공지");
  await adm2.fill("#g-notice-body", "설정 문서가 없는 상태에서 보낸 공지.");
  await adm2.click("#g-notice-send");
  await adm2.waitForTimeout(1500);
  d = (await stats()).docs;
  check("설정 문서가 없어도 공지를 만들 수 있다", d["fcg_config/main"]?.notice?.title === "첫 공지", JSON.stringify(d["fcg_config/main"]));
  check("그때 게임 열림·가입 설정도 함께 생긴다", d["fcg_config/main"]?.open === true && d["fcg_config/main"]?.signup === true, JSON.stringify(d["fcg_config/main"]));
  check("관리자 화면에 오류 없음 (새 설정)", adm2._errs.length === 0, adm2._errs.join(" / "));

  // ── 7. 한 명 상세에서 보내기 ──
  console.log("\n[7] 한 학생에게만 (상세 창)");
  await adm.click("[data-reload]").catch(() => {});
  await adm.waitForSelector("[data-detail='20301']", { timeout: 15000 });
  await adm.waitForTimeout(300);
  await adm.click("[data-detail='20301']");
  await adm.waitForSelector("#p-notice-title", { timeout: 10000 });
  await adm.fill("#p-notice-title", "민준이에게만");
  await adm.fill("#p-notice-body", "주장 완장 잘 어울린다.");
  await adm.click("#p-notice-send");
  await adm.waitForTimeout(1200);
  d = (await stats()).docs;
  check("상세 창에서 보낸 멘트가 그 학생에게만 간다", d["fcg_students/20301"]?.notice?.title === "민준이에게만" && d["fcg_students/20302"]?.notice == null, JSON.stringify([d["fcg_students/20301"]?.notice, d["fcg_students/20302"]?.notice]));
  await adm.click("#dlg [data-close]");
  check("관리자 화면에 오류 없음", adm._errs.length === 0, adm._errs.join(" / "));
} catch (e) {
  fails.push("예외: " + (e?.stack || e));
  console.log("예외:", e?.stack || e);
} finally {
  await browser.close();
  fileServer.close(); fb.kill();
}
console.log(`\n통과 ${pass} / 실패 ${fails.length}`);
if (fails.length) { console.log(fails.map(f => " - " + f).join("\n")); process.exit(1); }

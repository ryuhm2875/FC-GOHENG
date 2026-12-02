// 시네마틱 도입부: 레터박스, 천천히 다가가는 배경, 한 줄씩 떠오르는 자막
import { INTRO } from "../../data/story.js";
import { esc } from "./util.js";

const AUTO_MS = 4300;

// 배경 그림: .webp → .png → 없으면 색 그라데이션만
// 아직 그림 파일이 없는 장면은 비슷한 기존 그림으로 대신 보여 줌 (나중에 같은 이름의 .webp를 넣으면 그 그림이 나옴)
const BG_STANDIN = {
  ending_comeback: "ending_highschool", ending_regional: "ending_highschool", ending_model: "ending_graduate", ending_study: "ending_graduate", ending_supersub: "ending_bench", ending_fhs: "ending_highschool", ending_choice: "ending_highschool", ending_late: "ending_highschool",
  ev_coach_talk: "ev_office", ev_classroom_talk: "ev_classroom", ev_window: "ev_classroom", ev_dad_box: "ev_home_talk", ev_phone_day: "ev_night_phone", ev_family_table: "ev_home_talk", ev_beach_clean: "ev_beach", ev_medal_give: "ev_award", ev_tug: "ev_sportsday", ev_bench_talk: "ev_bench", ev_junior_kick: "bg_field_day", ev_teacher_call: "ev_hallway", ev_coach_bday: "ev_birthday", ev_bus_left: "ev_bus_sunset", ev_naro_family: "ev_naro",
  ev_meeting: "bg_locker", ev_prematch: "ev_meeting", ev_jn_prematch: "ev_jn_halftime", ev_halftime: "bg_locker", ev_jn_halftime: "ev_halftime", ev_halftime_win: "ev_halftime", ev_halftime_draw: "ev_halftime", ev_jn_halftime_win: "ev_jn_halftime", ev_jn_halftime_lose: "ev_jn_halftime", ev_fight: "ev_classroom", ev_hallway: "ev_classroom",
  ev_cram: "ev_classroom", ev_groupwork: "ev_classroom", ev_newspaper: "ev_office", ev_award: "ev_festival",
  ev_selection: "bg_field_day", ev_scout: "bg_stadium",
  ev_rival: "bg_field_day", ev_breakwater: "bg_sea", ev_dorm_night: "ev_retreat", ev_lineup: "bg_field_day", ev_lunchbox: "bg_home", ev_dadcar: "bg_sea", ev_stands_mom: "bg_stadium", ev_injury_home: "bg_home", ev_note: "bg_home", ev_jn_camp: "ev_selection", ev_medal: "ev_welcome", ev_launch: "bg_sea", ev_bridge: "bg_sea", ev_ssukseom: "bg_sea", ev_bus_sunset: "bg_sea", ev_home_talk: "ev_birthday_home",
};
window.__bgFallback = el => {
  const name = el.dataset.name, alt = BG_STANDIN[name];
  if (!el.dataset.tried) { el.dataset.tried = "1"; el.src = alt ? `assets/img/${alt}.webp` : `assets/img/${name}.png`; }
  else el.remove();
};
export const bgLayer = (name, tone, extra = "") =>
  `<div class="cine-bg tone-${tone} ${extra}">${name ? `<img src="assets/img/${name}.webp" data-name="${name}" alt="" onerror="__bgFallback(this)">` : ""}</div>`;

export function renderIntro(app, onDone) {
  let i = -1, timer = null, finished = false;
  app.root.innerHTML = `<div class="cine" id="cine">
      <div class="cine-stage" id="stage"></div>
      <div class="cine-bar top"></div><div class="cine-bar bot"></div>
      <div class="cine-text" id="ctext" aria-live="polite"></div>
      <button class="cine-skip" id="skip">건너뛰기</button>
    </div>`;
  const root = app.root.querySelector("#cine");
  const stage = root.querySelector("#stage");
  const text = root.querySelector("#ctext");

  const done = () => { if (finished) return; finished = true; clearTimeout(timer); onDone(); };

  function show(n) {
    clearTimeout(timer);
    i = n;
    if (i >= INTRO.length) return titleCard();
    const cut = INTRO[i];
    const layer = document.createElement("div");
    layer.innerHTML = bgLayer(cut.bg, cut.tone, "kb");
    const el = layer.firstElementChild;
    stage.appendChild(el);
    requestAnimationFrame(() => el.classList.add("on"));
    [...stage.children].slice(0, -2).forEach(c => c.remove());
    text.classList.toggle("center", !!cut.center);
    text.innerHTML = `<h1 class="cine-big">${esc(cut.big).replace(/\n/g, "<br>")}</h1><p class="cine-small ${cut.type ? "typed" : ""}">${cut.type ? "" : esc(cut.small)}</p>`;
    let wait = AUTO_MS;
    if (cut.type) {                                   // 한 글자씩 찍힘 (큰 글씨가 뜬 뒤 시작)
      const p = text.querySelector(".cine-small"), full = cut.small, me = i;
      const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (reduce) p.textContent = full;
      else full.split("").forEach((ch, k) => setTimeout(() => { if (i === me && !finished) p.textContent = full.slice(0, k + 1); }, 1100 + k * 95));
      wait = AUTO_MS + 1400;
    }
    timer = setTimeout(() => show(i + 1), wait);
  }

  function titleCard() {
    const layer = document.createElement("div");
    layer.innerHTML = bgLayer(null, "black");
    const el = layer.firstElementChild;
    stage.appendChild(el);
    requestAnimationFrame(() => el.classList.add("on"));
    text.classList.add("center");
    text.innerHTML = `<img class="cine-logo" src="assets/img/logo.png" alt="고흥FC 엠블럼">
      <h1 class="cine-title">고흥FC</h1><p class="cine-title-sub">드림 프로젝트</p>
      <button class="btn btn-kit cine-go" id="go">축구부실로 가기</button>`;
    root.querySelector("#skip").remove();
    text.querySelector("#go").addEventListener("click", e => { e.stopPropagation(); done(); });
    text.querySelector("#go").focus({ preventScroll: true });
  }

  root.addEventListener("click", e => {
    if (e.target.closest("#skip")) { done(); return; }
    if (i < INTRO.length) show(i + 1);
  });
  show(0);
}

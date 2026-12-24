// 게임 안 화면들: 홈, 선수, 팀, 일정, 메시지
import { ACTION_MAP, ACTIONS } from "../../data/actions.js";
import { POSITIONS, growthTypeOf, TRAITS, STAT_GROUPS, ROLES, EARNABLE, DETAIL_POS, POS_EDGE } from "../../data/player.js";
import { STAFF, ROSTER } from "../../data/roster.js";
import { PHASES, MONTHS } from "../../data/calendar.js";
import { turnInfo, upcoming, yearTurns, label } from "../engine/calendar.js";
import { SLOTS, slotLocked, weekOrder } from "../engine/week.js";
import { INJURIES } from "../engine/injury.js";
import { sortTable, US, tierLabel, ensureSeason, stillScheduled } from "../engine/season.js";
import { HIGH_SCHOOLS } from "../../data/world.js";
import { ovr, depthChart, activeRoster, mateGrade } from "../engine/team.js";
import { crest } from "./crest.js";
import { nemesisSummary } from "../engine/nemesis.js";
import { efficiency, conditionOf } from "../engine/growth.js";
import { SIGNATURE, SITUATIONS } from "../../data/match.js";
import { STAT_LABEL, STAT_INFO } from "../../data/player.js";
import { esc, img, faceOf, fl, stars, gauge, statLevel, AVATAR } from "./util.js";
import { isImportant } from "../state.js";
import { JN_STAFF } from "../engine/jn.js";
import { getPath } from "../rng.js";
import { REL_ROLES, rivalGap, captainScore } from "../engine/relations.js";
import { kickerBadges } from "../engine/kicker.js";
import { isBirthdayWeek } from "../engine/birthday.js";
import { blessedThisTerm, CAPTAIN_VOTE } from "../engine/events.js";
import { goalProgress } from "../engine/goals.js";
import { jnFixture, JN_WEEK } from "../engine/jn.js";
import { leagueRace, cardHonor, AWARD_ICON } from "../engine/awards.js";
import { reportsOf, goalStatus } from "../engine/scoutReport.js";
import { taskStatus } from "../engine/finale.js";

const ACADEMIC_ALERT = [
  null,
  ["gold", "학업 경고 중. 학업이 40을 넘으면 풀립니다."],
  ["gold", "학부모 상담까지 했습니다. 학업 30 아래."],
  ["", "대회 출전 제한. 학업이 20을 넘어야 하계·동계대회에 나갈 수 있습니다."],
  ["", "공식 경기 출전 정지. 학업이 10을 넘어야 합니다."],
];

// FC 시리즈 느낌의 선수 카드: 종합 능력치, 포지션, 얼굴, 여섯 가지 대표 능력치
const avg = (...v) => v.reduce((a, b) => a + b, 0) / v.length;
export function sixStats(p) {
  const t = p.stats.tech, h = p.stats.phys;
  return [["속도", avg(h.speed, h.agility)], ["슈팅", t.shoot], ["패스", avg(t.pass, t.cross)],
    ["드리블", avg(t.dribble, t.firstTouch)], ["수비", t.defense], ["체격", avg(h.strength, h.stamina, h.jump)]];
}
export function cardTier(o) { return o >= 75 ? "hero" : o >= 64 ? "gold" : o >= 50 ? "silver" : "bronze"; }

// 카드 포지션 약자 (세부 포지션이 정해지면 그 자리)
const POS_CODE = { poacher: "ST", target: "ST", second: "CF", winger_l: "LW", winger_r: "RW", am: "CAM", b2b: "CM", dm: "CDM", cb: "CB", bcb: "CB", fb_l: "LB", fb_r: "RB" };
const BASE_CODE = { FW: "ST", MF: "CM", DF: "CB" };
// 앞면: 얼굴·종합·포지션·이름 / 누르면 뒤로 돌아 대표 능력치 여섯 개 (main.js의 [data-flip])
export function fcCard(state, { big = false } = {}) {
  const p = state.player;
  const o = fl(ovr(p));
  const role = ROLES.find(r => r.id === p.role);
  const det = p.detailPos && DETAIL_POS[p.detailPos]?.pos === p.position ? DETAIL_POS[p.detailPos] : null;
  const code = det ? POS_CODE[p.detailPos] : BASE_CODE[p.position];
  const sub = det ? det.label : POSITIONS[p.position].label;
  const honor = cardHonor(state);                 // 올해 베스트 11·MVP: 카드 테두리 (§135)
  return `<button type="button" class="pcard t-${cardTier(o)} ${big ? "big" : ""} ${honor ? "honor" : ""}" data-flip aria-pressed="false" aria-label="${esc(p.name)} 선수 카드. 누르면 능력치를 봅니다">
    <span class="pc-in">
      <span class="pc-side pc-front">
        <span class="pc-frame"></span>
        <span class="pc-bg">${img(faceOf(p, state.calendar.grade), "")}</span>
        <svg class="pc-line" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><polygon points="50,2.4 97,7.2 97,84.8 50,97.4 3,84.8 3,7.2"></polygon></svg>
        <span class="pc-top"><b class="num">${o}</b><span>${code}</span><i></i><img class="pc-club" src="assets/img/logo.png" alt=""></span>
        ${state.flags.captain ? `<span class="pc-cap" title="주장">C</span>` : ""}
        ${honor ? `<span class="pc-honor" title="${esc(honor.name)}">${honor.kind === "mvp" ? "MVP" : "BEST 11"}</span>` : ""}
        <span class="pc-name"><b>${esc(p.name)}</b><i></i><small>${esc(sub)}</small></span>
      </span>
      <span class="pc-side pc-back">
        <span class="pc-frame"></span>
        <span class="pc-bg2"></span>
        <svg class="pc-line" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><polygon points="50,2.4 97,7.2 97,84.8 50,97.4 3,84.8 3,7.2"></polygon></svg>
        <span class="pc-bhead"><span class="pc-bo"><b class="num">${o}</b><span>${code}</span></span><b class="pc-bn">${esc(p.name)}</b></span>
        <span class="pc-meta">#${p.number} · ${growthTypeOf(p.growthType).label}${role ? ` · ${role.label}` : ""}</span>
        <span class="pc-rule"></span>
        <span class="pc-stats">${sixStats(p).map(([k, v]) => `<span class="pc-row"><span class="pc-k">${k}</span><span class="pc-bar"><i style="width:${Math.min(100, fl(v))}%"></i></span><b class="num">${fl(v)}</b></span>`).join("")}</span>
        <span class="pc-hint">한 번 더 누르면 앞면</span>
      </span>
    </span>
  </button>`;
}
export const jerseyCard = state => `<section class="cardwrap">${fcCard(state)}
  <div class="card-under"><span title="코치 평가">잠재력 ${stars(state.player.coachStars)}</span></div></section>`;

// 세트피스 전담 배지 (CK·FK·PK, §107). 선수·팀 화면에 같이 보입니다
function kickerPanel(state) {
  const b = kickerBadges(state);
  if (!b.length) return "";
  return `<section class="panel kicker-panel"><h2>세트피스 전담 <small>${b.map(x => x.badge).join(" · ")}</small></h2>
    <div class="kick-badges">${b.map(x => `<span class="kick-badge" title="${esc(x.full)}"><b>${x.badge}</b><small>전담</small></span>`).join("")}</div>
    <p class="mute" style="font-size:12px;margin:8px 0 0">경기에 나가 있을 때 이 자리에서 공을 찹니다.</p></section>`;
}

// 다음 경기 타일
const shield = name => crest(name, { size: 54, cls: "shield" });
function nextMatchTile(state) {
  let info = null, k = 0;
  for (let i = 0; i < 10; i++) {
    const x = turnInfo(state, i); if (!x) break;
    const jf = jnFixture(state, x);                    // 전남 대표 소년체전이 먼저 오면 그걸 보여 줌
    if (jf) return `<section class="tile next cup">
      <div class="nm-head"><span class="eyebrow">NEXT MATCH · 전남 대표</span><span class="nm-when">${i === 0 ? "이번 주" : `${i}주 뒤`}</span></div>
      <div class="nm-teams">
        <div class="nm-team">${shield("전남 대표")}<b>전남 대표</b></div>
        <span class="nm-vs">VS</span>
        <div class="nm-team">${shield(jf.opponent.name)}<b>${esc(jf.opponent.name)}</b></div>
      </div>
      <div class="nm-comp">전국소년체전, ${esc(jf.round)}<span>${x.month}월 ${x.week}주차</span></div>
    </section>`;
    if (x.match && stillScheduled(state, x)) { info = x; k = i; break; }
  }
  if (!info) return `<section class="tile next empty"><span class="eyebrow">NEXT MATCH</span><p class="mute">당분간 경기가 없습니다. 몸을 만들 시간입니다.</p></section>`;
  const locked = k === 0 ? slotLocked(state, "we") : null;
  const us = locked?.fx?.usName;                       // 올스타·U-15·예비 고1 경기는 고흥FC가 아닌 그 팀 이름으로
  let opp = locked?.fx?.opponent?.name;
  if (!opp && info.match.comp === "league") {
    ensureSeason(state, info);
    const pair = state.league?.rounds?.[info.leagueRound]?.find(x => x.includes(US));
    opp = pair && state.league.teams.find(t => t.id === (pair[0] === US ? pair[1] : pair[0]))?.name;
  }
  if (!opp && (info.match.comp === "summer" || info.match.comp === "winter") && info.match.stage === "group" && state.tour?.key === `${info.grade}-${info.match.comp}`) opp = state.tour.group[1 + state.tour.groupPlayed]?.name;
  opp ||= info.match.comp === "hs" ? "고등학교 팀" : "상대 미정";
  const when = k === 0 ? "이번 주말" : `${k}주 뒤`;
  return `<section class="tile next ${info.comp.tournament ? "cup" : ""}">
    <div class="nm-head"><span class="eyebrow">NEXT MATCH</span><span class="nm-when">${when}</span></div>
    <div class="nm-teams">
      <div class="nm-team">${us ? shield(us) : `<img src="assets/img/logo.png" alt="">`}<b>${esc(us || "고흥FC")}</b></div>
      <span class="nm-vs">VS</span>
      <div class="nm-team">${shield(opp)}<b>${esc(opp)}</b></div>
    </div>
    <div class="nm-comp">${info.comp.label}${info.match.round ? `, ${esc(info.match.round)}` : info.leagueRound != null ? `, ${info.leagueRound + 1}라운드` : ""}<span>${info.month}월 ${info.week}주차</span></div>
  </section>`;
}

function conditionPanel(state) {
  const p = state.player;
  const s = p.stats.student;
  const inj = p.condition.injury;
  const alert = ACADEMIC_ALERT[state.flags.academicLevel];
  const c = conditionOf(p);
  const mp = Math.round(c.match * 100);
  return `<section class="panel">
    <h2>컨디션 <span class="cond ${c.cls}">${c.label} ${Math.round(c.score)}</span></h2>
    <p class="cond-note">훈련 효율 <b class="num">${Math.round(c.train * 100)}%</b>, 경기 선택 성공률 <b class="num ${mp > 0 ? "up" : mp < 0 ? "down" : ""}">${mp > 0 ? "+" : ""}${mp}%p</b></p>
    <div class="gauges">
      ${gauge("피로", p.condition.fatigue, { invert: true })}
      ${gauge("사기", p.condition.morale)}
      ${gauge("감독 신뢰", state.relations.coach)}
      ${gauge("학업", s.academic)}
      ${gauge("생활태도", s.attitude)}
    </div>
    ${inj ? `<div class="alert">🩹 ${INJURIES[inj.type].label}, 복귀까지 약 ${Math.max(1, Math.ceil(inj.weeksLeft))}주. 훈련 대신 재활과 학교생활만 할 수 있습니다.</div>` : ""}
    ${p.condition.fatigue >= 85 ? `<div class="alert">피로 ${Math.round(p.condition.fatigue)}. 이대로면 감독님이 다음 공식 경기에서 선발로 안 쓰고 후반에 넣습니다. 다칠 확률도 크게 오릅니다.</div>`
      : p.condition.fatigue >= 50 ? `<div class="alert gold">피로가 쌓였습니다. 30을 넘으면 훈련 효율이, 40을 넘으면 경기 후반 집중력이 떨어집니다. 수면이나 가족 시간이 피로를 가장 많이 풉니다.</div>` : ""}
    ${alert ? `<div class="alert ${alert[0]}">📚 ${alert[1]}</div>` : ""}
  </section>`;
}

function weekPanel(state, opts = {}) {
  const eff = Math.round(efficiency(state) * 100);
  return `<section class="panel hw">
    <h2>이번 주 <small>훈련 효율 ${eff}%</small>
      <button class="linkbtn mg-toggle" data-mgtoggle aria-pressed="${!!opts.minigame}">🎮 미니게임 ${opts.minigame ? "ON" : "OFF"}</button>
      ${state.lastPlan ? `<button class="linkbtn right" data-repeat>지난주처럼</button>` : ""}</h2>
    ${orderCard(state)}
    <div class="slots">${SLOTS.map(s => {
      const locked = slotLocked(state, s.id);
      if (locked) {
        const fx = locked.fx;
        return `<div class="slot locked"><span class="when">${s.label}</span>
          <span><span class="what">⚽ vs ${esc(fx.opponent.name)}</span>
          <span class="hint">${fx.compLabel}${fx.round ? ` ${esc(fx.round)}` : ""}${fx.school ? `. ${esc(fx.school.coach)} 관전` : ""}</span></span><span></span></div>`;
      }
      const a = ACTION_MAP[state.plan[s.id]];
      return `<button class="slot ${a ? "filled" : ""}" data-slot="${s.id}">
        <span class="when">${s.label}</span>
        <span>${a ? `<span class="what"><span class="ic">${a.icon}</span>${a.label}</span><span class="eff">${actEffect(a)}</span>` : `<span class="what mute">행동 고르기</span>`}</span>
        <span class="chev" aria-hidden="true">›</span></button>`;
    }).join("")}</div>
  </section>`;
}

// 감독님 주간 지시 카드
function orderCard(state) {
  const o = weekOrder(state);
  if (!o || o.none) return "";
  const inPlan = SLOTS.some(s => !slotLocked(state, s.id) && o.acts.includes(state.plan[s.id]));
  return `<div class="order-card ${inPlan ? "on" : ""}">
    <div class="oc-head"><span>📋 ${esc(STAFF.coach)}님 이번 주 지시</span>${inPlan ? `<span class="oc-ok">✔ 계획에 넣음</span>` : ""}</div>
    <p class="oc-text">"${esc(o.text)}"</p>
    <div class="oc-acts">${o.acts.map(id => `<span class="chip">${ACTION_MAP[id].icon} ${esc(ACTION_MAP[id].label)}</span>`).join("")}</div>
    <div class="oc-note mute">한 칸이라도 하면 감독 신뢰가 오르고${o.stat && !o.stat.startsWith("student") ? ", 이번 주 경기에서 관련 선택이 조금 더 잘 됩니다" : ""}. 안 하면 신뢰가 조금 떨어집니다.</div>
  </div>`;
}

// 이미 탈락한 대회의 토너먼트 주간은 일정에서 뺍니다

function upcomingPanel(state) {
  const list = [];
  for (let k = 0; k < 8; k++) { const i = turnInfo(state, k); if (!i) break; if ((i.match && stillScheduled(state, i)) || i.exam || i.school.some(d => !d.hidden) || jnFixture(state, i)) list.push(i); }
  return `<section class="panel"><h2>다가오는 일정</h2>
    ${list.length ? list.map(i => `<div class="fixture"><span class="d">${i.month}월 ${i.week}주</span><span>
      ${jnFixture(state, i) ? `<span class="chip kit">전국소년체전</span>전남 대표` : ""}
      ${i.match && stillScheduled(state, i) ? `<span class="chip ${i.comp.tournament ? "kit" : i.match.comp === "hs" ? "gold" : "turf"}">${i.comp.label}</span>${i.match.round || (i.leagueRound != null ? `${i.leagueRound + 1}라운드` : "")}` : ""}
      ${i.exam ? `<span class="chip gold">시험</span>${i.exam.name}` : ""}
      ${i.school.filter(d => !d.hidden).map(d => `<span class="chip">학교</span>${d.label}`).join(" ")}
    </span></div>`).join("") : `<p class="mute">당분간 경기와 시험이 없습니다. 훈련에 집중할 때입니다.</p>`}
  </section>`;
}

// 메일함 (§74): 중요한 메일은 맨 위, 단톡방 잡담은 따로 (새 메시지 수에 안 셈)
const isGroup = m => m.kind === "group";
export const unreadMail = state => state.inbox.filter(m => !m.read && !isGroup(m)).length;
function mailOrder(list, turn) {
  // 맨 위에 고정하는 건 4주 안에 온 안 읽은 중요 메일 3통까지 (오래 안 읽은 중요 메일이 쌓여 위를 다 차지하지 않게)
  const imp = list.filter(m => !m.read && isImportant(m) && turn - m.turn <= 4).slice(0, 3);
  return [...imp, ...list.filter(m => !imp.includes(m) && !m.read), ...list.filter(m => !imp.includes(m) && m.read)];
}
// 메일 읽기 창에서 넘겨 볼 순서: 메일함에 보이는 순서 그대로, 단톡방 글은 빼고 (§86)
export const mailList = state => mailOrder(state.inbox.filter(m => !isGroup(m)), state.calendar.turn);
function mailPreview(state) {
  const mails = state.inbox.filter(m => !isGroup(m)), unread = unreadMail(state);
  const list = mailOrder(mails, state.calendar.turn).slice(0, 3);
  const g = state.inbox.filter(isGroup), gNew = g.filter(m => !m.read).length, gLast = g[0];
  const gLine = gLast ? String(gLast.body || "").split("\n").find(l => l.trim()) || gLast.title : "";
  return `<section class="panel mailbox ${unread ? "has-new" : ""}">
    <h2>메시지 ${unread ? `<span class="newbadge">새 메시지 ${unread}</span>` : ""}<button class="linkbtn right" data-go="inbox">전체 보기</button></h2>
    ${list.length ? list.map(m => mailRow(m, state)).join("") : `<p class="mute">아직 메시지가 없습니다.</p>`}
    ${gLast ? `<button class="grouprow" data-go="inbox" data-itab="group"><img src="assets/img/logo.png" alt=""><span><b>고흥FC 단톡방</b>${gNew ? ` 새 글 ${gNew}` : ""} · ${esc(gLine.slice(0, 34))}</span></button>` : ""}</section>`;
}

// 보낸 사람 얼굴: 감독·코치·선생님·부모님은 인물 그림, 선수는 그 선수 얼굴, 단톡방은 엠블럼
const FACE_BY_NAME = Object.fromEntries(ROSTER.map(r => [r.name, r.face]));
export function avatarOf(m) {
  const map = { [STAFF.coach]: "npc_coach", [STAFF.assistant]: "npc_assistant", [STAFF.teacher]: "npc_teacher", "엄마": "npc_mom", "아빠": "npc_dad", [JN_STAFF.coach]: "npc_jn_coach", [JN_STAFF.assistant]: "npc_jn_assistant" };
  const face = map[m.from] || FACE_BY_NAME[m.from];
  if (face) return img(face, "");
  if (m.kind === "group") return `<img src="assets/img/logo.png" alt="">`;
  return AVATAR[m.kind] || "💬";
}
export const ago = (m, state) => {
  if (!state) return "";
  const d = state.calendar.turn - m.turn;
  return d <= 1 ? "이번 주" : `${d}주 전`;
};

export function mailRow(m, state) {
  const preview = String(m.body || "").replace(/\s+/g, " ").slice(0, 46), imp = isImportant(m);
  return `<button class="mail ${m.read ? "" : "unread"} ${imp ? "important" : ""}" data-mail="${m.id}">
    <span class="av" aria-hidden="true">${avatarOf(m)}</span>
    <span class="mb"><span class="fr"><b>${esc(m.from)}</b><span class="ago">${ago(m, state)}</span></span>
      <span class="t">${imp ? `<span class="imp">중요</span>` : ""}${esc(m.title)}</span><span class="pv">${esc(preview)}${String(m.body || "").length > 46 ? "…" : ""}</span></span></button>`;
}

function depthPanel(state) {
  const d = depthChart(state);
  return `<section class="panel"><h2>${POSITIONS[state.player.position].label} 주전 경쟁 <small>${d.slots}자리</small></h2>
    <table class="tbl"><thead><tr><th>순위</th><th>선수</th><th class="r">OVR</th></tr></thead><tbody>
    ${d.list.slice(0, Math.max(d.slots + 2, d.rank)).map((x, i) => `<tr class="${x.me ? "me" : ""}">
      <td class="num">${i + 1}${i < d.slots ? " ⚽" : ""}</td><td>${x.number}. ${esc(x.name)}</td><td class="r num">${fl(x.ovr)}</td></tr>`).join("")}
    </tbody></table>
    <p class="mute" style="font-size:12px;margin:8px 0 0">선발은 능력치와 감독 신뢰도로 정해집니다.</p></section>`;
}

export function leagueTable(state, compact = false) {
  const lg = state.league;
  if (!lg) return `<p class="mute">주말리그는 3월 2주차에 시작합니다.</p>`;
  const rows = sortTable(lg.table);
  return `<table class="tbl"><thead><tr><th>#</th><th>팀</th><th class="r">경기</th>${compact ? "" : `<th class="r">승</th><th class="r">무</th><th class="r">패</th><th class="r">득실</th>`}<th class="r">승점</th></tr></thead><tbody>
    ${rows.map((r, i) => `<tr class="${r.id === US ? "us" : ""}"><td class="num">${i + 1}</td><td class="tn">${r.id === US ? `<img class="tcrest" src="assets/img/logo.png" alt="">` : crest(r.name, { size: 16, cls: "tcrest" })}${esc(r.name)}</td><td class="r num">${r.p}</td>
      ${compact ? "" : `<td class="r num">${r.w}</td><td class="r num">${r.d}</td><td class="r num">${r.l}</td><td class="r num">${r.gf - r.ga > 0 ? "+" : ""}${r.gf - r.ga}</td>`}
      <td class="r num pts">${r.pts}</td></tr>`).join("")}</tbody></table>`;
}

function tourBlock(state) {
  const t = state.tour;
  if (!t) return `<p class="mute">아직 출전한 대회가 없습니다. 하계대회는 7월, 동계대회는 1월입니다.</p>`;
  const rows = sortTable(t.table);
  return `<p style="margin:0 0 8px"><b>${esc(t.name)}</b> <span class="chip ${t.champion ? "gold" : t.alive ? "turf" : ""}">${t.champion ? "우승" : t.alive ? (t.stage === "ko" ? (t.best.endsWith("진출") ? t.best : `${t.best} 진출`) : "조별리그 중") : t.best}</span></p>
    <table class="tbl"><thead><tr><th>#</th><th>조별리그</th><th class="r">경기</th><th class="r">득실</th><th class="r">승점</th></tr></thead><tbody>
    ${rows.map((r, i) => `<tr class="${r.id === US ? "us" : ""}"><td class="num">${i + 1}</td><td class="tn">${r.id === US ? `<img class="tcrest" src="assets/img/logo.png" alt="">` : crest(r.name, { size: 16, cls: "tcrest" })}${esc(r.name)}</td><td class="r num">${r.p}</td><td class="r num">${r.gf - r.ga > 0 ? "+" : ""}${r.gf - r.ga}</td><td class="r num pts">${r.pts}</td></tr>`).join("")}
    </tbody></table>
    ${t.log.length ? `<h3 style="font-size:13px;color:var(--mute);margin:14px 0 4px">경기 기록</h3>${t.log.map(l => `<div class="fixture"><span class="d">${esc(l.round)}</span><span>vs ${esc(l.opponent)} <b class="num">${l.gf}:${l.ga}</b>${l.shootoutWin != null ? ` (승부차기 ${l.shootoutWin ? "승" : "패"})` : ""}</span></div>`).join("")}` : ""}`;
}

function compPanel(state) {
  const info = turnInfo(state);
  const inTour = info && (info.phase === "summer" || info.phase === "winter") && state.tour?.key?.startsWith(`${info.grade}-`);
  if (inTour) return `<section class="panel"><h2>${esc(state.tour.label)}</h2>${tourBlock(state)}</section>`;
  const lg = state.league;
  return `<section class="panel"><h2>주말리그 순위 ${lg ? `<small>${lg.half}${lg.finished ? " 최종" : ` ${lg.played}/${lg.rounds.length}라운드`}</small>` : ""}
    <button class="linkbtn right" data-go="team">자세히</button></h2>${leagueTable(state, true)}</section>`;
}

// 나의 목표 (중2부터)
function goalsPanel(state) {
  const list = goalProgress(state);
  const main = list.find(g => g.main);
  return `<section class="panel goals"><h2>나의 목표 <small>${main ? `가장 이루고 싶은 목표: ${esc(main.label)}` : "3월 3주 감독님 면담에서 정함"}</small></h2>
    <ul class="goal-list">${list.map(g => `<li class="${g.state} ${g.main ? "is-main" : ""}">
      <span class="gi" aria-hidden="true">${g.icon}</span>
      <div class="gb"><div class="gt">${esc(g.label)}${g.main ? ` <span class="chip kit">목표</span>` : ""}${g.state === "done" ? ` <span class="chip ok">달성</span>` : g.state === "fail" ? ` <span class="chip">아쉽게 실패</span>` : ""}</div>
      <div class="gs mute">${g.state === "done" ? esc(g.desc) : esc(g.text)}</div></div></li>`).join("")}${reportGoalItem(state)}${hsTaskItem(state)}</ul></section>`;
}
// 스카우트 리포트에서 고른 보완 목표 (§135)
function reportGoalItem(state) {
  const g = goalStatus(state);
  if (!g) return "";
  const st = g.closed ? (g.done ? "done" : "fail") : g.done ? "done" : "open";
  return `<li class="${st}"><span class="gi" aria-hidden="true">📋</span>
    <div class="gb"><div class="gt">리포트 보완 목표: ${esc(g.label)}${st === "done" ? ` <span class="chip ok">달성</span>` : st === "fail" ? ` <span class="chip">아쉽게 실패</span>` : ""}</div>
    <div class="gs mute">${esc(g.label)} ${fl(g.from)} → <b>${fl(g.now)}</b> / ${fl(g.target)} (중3 9월 최종 리포트 때 확인)</div></div></li>`;
}

// 중3 리그 뒤 연습경기 자리의 이름 (§141). 해당 없으면 null → 평소 '연습경기'
function finaleLabel(state, t) {
  const fin = state.finale || {}, k = `${t.month}-${t.week}`;
  if (k === "11-2") return fin.call ? ({ u15: "U-15 한일 교류전", golden: "골든에이지 훈련", allstar: "리그 올스타전" }[fin.call.tier] || null) : "대표·골든에이지·올스타 발표";
  if (k === "11-3") return fin.trial?.none ? null : "예비 고1 합류";
  if (k === "12-1") return "고흥FC 마지막 경기";
  return null;
}
// 진학할 고등학교 감독님의 입학 전 과제 (§141)
function hsTaskItem(state) {
  const t = taskStatus(state);
  if (!t) return "";
  const st = t.closed ? (t.done ? "done" : "fail") : t.done ? "done" : "open";
  return `<li class="${st}"><span class="gi" aria-hidden="true">🎒</span>
    <div class="gb"><div class="gt">입학 전 과제: ${esc(t.label)}${st === "done" ? ` <span class="chip ok">달성</span>` : st === "fail" ? ` <span class="chip">입학하고 같이</span>` : ""}</div>
    <div class="gs mute">${esc(t.school)} ${esc(t.coach)} · ${esc(t.label)} ${t.from} → <b>${t.now}</b> / ${t.target} (졸업식 날 확인)</div></div></li>`;
}

// 리그 득점·도움 순위 (§135)
function raceBlock(state) {
  const r = leagueRace(state);
  if (!r || !r.played) return "";
  const nem = state.nemesis?.name;
  const col = (title, rows, unit) => `<div class="race-col"><h3>${title}</h3>${rows.map((x, i) => `<div class="race-row ${x.me ? "me" : ""} ${x.name === nem ? "nem" : ""}">
      <span class="num rk">${i + 1}</span><span class="nm">${esc(x.name)}${x.name === nem ? ` <span class="chip">맞수</span>` : ""}<small class="mute">${esc(String(x.team || "").replace(/ U-15$/, ""))}</small></span><b class="num">${x.n}${unit}</b></div>`).join("")}</div>`;
  return `<h2 style="margin-top:20px">개인 순위 <small>${r.played}/${r.rounds}라운드</small></h2>
    <div class="race">${col("득점", r.scorer, "골")}${col("도움", r.assist, "개")}</div>
    <p class="mute" style="font-size:12px;margin:6px 0 0">리그가 끝나면 득점왕·도움왕·베스트 11·MVP를 뽑습니다.</p>`;
}

// 수상 기록 (§135)
function awardsBlock(state) {
  const a = state.record.awards || [];
  if (!a.length) return "";
  const by = [];                                   // 대회별로 한 줄 (같은 대회의 상은 묶음)
  for (const x of a) { let g = by.find(b => b.key === x.key); if (!g) by.push(g = { key: x.key, label: x.label, list: [] }); g.list.push(x); }
  return `<h2 style="margin:4px 0 8px">수상 기록 <small>${a.length}개</small></h2>
    <div class="awards">${by.map(g => `<div class="fixture award"><span class="d">${esc(g.label)}</span><span>${g.list.map(x =>
      `<b>${AWARD_ICON[x.kind] || "🏅"} ${esc(x.name.slice(g.label.length + 1))}</b>${x.kind === "scorer" || x.kind === "assist" ? ` <small class="mute">${esc(x.stat)}</small>` : ""}`).join("<br>")}</span></div>`).join("")}</div>`;
}
function reportButtons(state) {
  const rs = reportsOf(state);
  if (!rs.length) return "";
  return `<div class="report-btns">${rs.map((r, i) => `<button class="btn btn-ghost" data-report="${i}">📋 스카우트 리포트 ${r.kind === "mid" ? "1차" : "최종"}</button>`).join("")}</div>`;
}

// 행동 효과 한 줄: 많이 오르는 능력치 둘과 사기·피로 (기본값, 실제는 훈련 효율·미니게임에 따라 달라짐)
function actEffect(a) {
  const g = Object.entries(a.gains || {}).filter(([, v]) => v > 0).sort((x, y) => y[1] - x[1]).slice(0, 2)
    .map(([k, v]) => `<span class="up">${STAT_LABEL[k] || k} +${Math.max(1, Math.round(v))}</span>`);
  if (a.morale) g.push(`<span class="${a.morale > 0 ? "up" : "down"}">사기 ${a.morale > 0 ? "+" : ""}${a.morale}</span>`);
  if (a.fatigue) g.push(`<span class="${a.fatigue > 0 ? "down" : "up"}">피로 ${a.fatigue > 0 ? "+" : ""}${a.fatigue}</span>`);
  return g.join(" · ");
}

export function homeView(state, opts = {}) {
  // 휴대폰에서는 다음 경기 → 카드 → 이번 주 → 컨디션 → 순위 → 메시지 → 경쟁 순서 (css .home)
  return `<div class="cols home">
    <div class="colwrap"><div class="o2">${jerseyCard(state)}</div><div class="o4" data-tut="cond">${conditionPanel(state)}</div><div class="o7">${depthPanel(state)}</div></div>
    <div class="colwrap"><div class="o1">${nextMatchTile(state)}</div><div class="o3" data-tut="week">${weekPanel(state, opts)}</div>
      <div class="advance o3b" data-tut="advance"><button class="btn btn-kit btn-go" data-advance><span>이번 주 진행</span></button></div>
      <div class="o5">${compPanel(state)}</div>${state.calendar.grade >= 2 ? `<div class="o5g">${goalsPanel(state)}</div>` : ""}<div class="o6">${mailPreview(state)}</div><div class="o8">${upcomingPanel(state)}</div></div>
  </div>`;
}

// ── 선수 ────────────────────────────
export function playerView(state, tab = "stats") {
  const p = state.player;
  const keys = Object.keys(POSITIONS[p.position].weights);
  let body = "";
  if (tab === "stats") {
    body = `<div class="statgrid">${STAT_GROUPS.map(g => `<div class="statgroup"><h3>${g.label}</h3>
      ${g.stats.map(([k, l]) => {
        const v = p.stats[g.id][k], from = state.yearStart.stats[g.id][k], d = fl(v) - fl(from);
        const key = keys.includes(`${g.id}.${k}`);
        return `<details class="sdet"><summary class="srow ${key ? "key" : ""}"><span class="k">${l}</span>
          <div class="track"><div class="fill ${statLevel(v)}" style="width:${v}%"></div></div>
          <span class="v num">${fl(v)}</span>
          <span class="ch num ${d > 0 ? "up" : d < 0 ? "down" : "mute"}">${d > 0 ? `▲${d}` : d < 0 ? `▼${-d}` : "–"}</span></summary>
          ${statHelp(state, `${g.id}.${k}`)}</details>`;
      }).join("")}</div>`).join("")}</div>
      <p class="mute" style="font-size:12px;margin:12px 0 0">능력치 이름을 누르면 게임에서 실제로 어디에 쓰이는지 볼 수 있습니다. 주황색 이름은 ${POSITIONS[p.position].label} 종합 능력치에 들어가는 능력치입니다. 화살표는 올해 3월 대비 변화입니다.</p>`;
  }
  if (tab === "body") {
    body = `<dl class="kv" style="margin-bottom:14px">
        <dt>키</dt><dd class="num">${p.body.height.toFixed(1)}cm</dd>
        <dt>몸무게</dt><dd class="num">${p.body.weight.toFixed(1)}kg</dd>
        <dt>주발</dt><dd>${p.foot === "L" ? "왼발" : "오른발"}</dd>
        ${p.birthday ? `<dt>생일</dt><dd>${p.birthday.month}월 ${p.birthday.day}일${isBirthdayWeek(state, turnInfo(state)) ? " 🎂 생일 주간" : ""}</dd>` : ""}
        <dt>출신</dt><dd>${growthTypeOf(p.growthType).label}</dd>
      </dl>
      <table class="tbl"><thead><tr><th>측정</th><th class="r">키</th><th class="r">몸무게</th></tr></thead><tbody>
      ${p.body.history.map(h => `<tr><td>${h.label}</td><td class="r num">${h.height.toFixed(1)}</td><td class="r num">${h.weight.toFixed(1)}</td></tr>`).join("")}
      </tbody></table>
      <p class="mute" style="font-size:12px;margin:10px 0 0">신체 측정은 매년 3월과 9월에 합니다.</p>`;
  }
  if (tab === "traits") {
    const earnedIds = new Set((state.record.earned || []).map(e => e.id));
    const locked = Object.entries({ ...Object.fromEntries(Object.entries(TRAITS).filter(([, t]) => t.earned)), ...EARNABLE })
      .filter(([id, x]) => !p.traits.includes(id) && (!x.needs || p.traits.includes(x.needs)) && (!x.pos || x.pos === p.position));   // 단점 극복 특성은 그 단점이 있을 때만, 포지션 특성은 그 포지션만
    const eg = POS_EDGE[p.position];
    body = `<h3 style="font-size:14px;margin:0 0 6px">${POSITIONS[p.position].label} 강점 <small class="mute">처음부터 갖고 있습니다</small></h3>
      <div style="margin-bottom:18px"><span class="trait good">${eg.icon} ${eg.label}</span>${eg.list.map(t => `<div class="mute" style="font-size:14px;margin-top:4px">· ${t}</div>`).join("")}</div>` +
      p.traits.map(t => `<div style="margin-bottom:12px"><span class="trait ${TRAITS[t].good ? "good" : "bad"}">${TRAITS[t].label}</span>${earnedIds.has(t) ? ` <span class="chip kit">획득</span>` : ""}
      <div class="mute" style="font-size:14px">${TRAITS[t].desc}</div></div>`).join("") +
      `<h3 style="font-size:14px;margin:18px 0 6px">얻을 수 있는 특성 <small class="mute">조건을 채우면 특성이 생기고 능력치도 오릅니다</small></h3>
       <div class="sigs">${locked.map(([id, x]) => `<div class="sig"><span class="sn">☆ ${esc(TRAITS[id].label)}</span><span class="sr">${esc(x.how)}</span></div>`).join("")}</div>` +
      `<h3 style="font-size:14px;margin:18px 0 6px">경기 특기 <small class="mute">능력치가 기준을 넘으면 경기에서 선택지가 생깁니다</small></h3>
       <div class="sigs">${Object.entries(SIGNATURE).filter(([id]) => sigPos(id).includes(p.position)).map(([id, sg]) => {
         const okAll = Object.entries(sg.requires).every(([k, v]) => getPath(p.stats, k) >= v);
         return `<div class="sig ${okAll ? "on" : ""}"><span class="sn">${okAll ? "★" : "☆"} ${esc(sg.label)}</span>
           <span class="sr">${Object.entries(sg.requires).map(([k, v]) => `${STAT_LABEL[k]} <b class="num ${getPath(p.stats, k) >= v ? "up" : ""}">${Math.floor(getPath(p.stats, k))}</b>/${v}`).join(", ")}</span></div>`;
       }).join("")}</div>` +
      `<div style="margin-top:16px"><div class="mute" style="font-size:13px">코치 평가 (잠재력 추정)</div>${stars(p.coachStars)}
       <p class="mute" style="font-size:12px">코치님의 눈도 가끔 틀립니다. 매년 3월에 다시 평가합니다.</p></div>`;
  }
  if (tab === "record") {
    const r = state.record;
    const avg = r.ratings.length ? (r.ratings.reduce((a, b) => a + b, 0) / r.ratings.length).toFixed(2) : "–";
    const last = r.matches.filter(m => m.rating != null).slice(-5);
    body = `<dl class="kv" style="margin-bottom:14px">
        <dt>출전</dt><dd class="num">${r.apps}경기 (선발 ${r.starts})</dd>
        <dt>득점</dt><dd class="num">${r.goals}골</dd>
        <dt>도움</dt><dd class="num">${r.assists}개</dd>
        <dt>평균 평점</dt><dd class="num">${avg}</dd>
        <dt>최근 폼</dt><dd><div class="form">${last.length ? last.map(m => {
          const c = m.rating >= 7.5 ? "var(--turf)" : m.rating >= 6.5 ? "var(--gold)" : "var(--red)";
          return `<span style="background:${c};color:#0D1433">${m.rating.toFixed(1)}</span>`; }).join("") : `<span class="mute" style="width:auto">기록 없음</span>`}</div></dd>
      </dl>
      ${awardsBlock(state)}${reportButtons(state)}
      <table class="tbl"><thead><tr><th>날짜</th><th>대회</th><th>상대</th><th class="r">결과</th><th class="r">평점</th></tr></thead><tbody>
      ${r.matches.slice().reverse().slice(0, 30).map(m => {
        const t = turnInfo({ calendar: { turn: m.turn } });
        return `<tr><td class="num">${t ? `중${t.grade} ${t.month}/${t.week}` : ""}</td><td>${m.comp}</td><td>${esc(m.opponent)}</td>
        <td class="r num">${m.gf}:${m.ga}</td><td class="r num">${m.rating != null ? m.rating.toFixed(1) : `<span class="mute">${m.status === "bench" ? "벤치" : "–"}</span>`}</td></tr>`; }).join("")}
      </tbody></table>`;
  }
  const tabs = [["stats", "능력치"], ["body", "신체"], ["traits", "특성"], ["record", "기록"]];
  return `<div class="cols">
    <div>${jerseyCard(state)}${kickerPanel(state)}</div>
    <section class="panel">
      <div class="tabs" role="tablist">${tabs.map(([k, l]) => `<button role="tab" data-ptab="${k}" aria-selected="${tab === k}">${l}</button>`).join("")}</div>
      ${body}
    </section></div>`;
}

// 능력치 설명: data/player.js의 STAT_INFO + 실제 데이터에서 센 숫자 (경기 장면 수, 종합 비중, 특기, 올리는 훈련)
function statHelp(state, path) {
  const p = state.player, pos = p.position;
  const lines = [...(STAT_INFO[path] || [])];
  const w = POSITIONS[pos].weights[path];
  if (w) lines.unshift(`${POSITIONS[pos].label} 종합 능력치의 ${Math.round(w * 100)}%를 차지합니다. 종합 능력치는 선발 경쟁과 진학 평가의 바탕입니다.`);
  if (path.startsWith("student")) return helpBox(lines, null, trainersOf(path));
  const sits = SITUATIONS.filter(x => x.pos.includes(pos));
  const all = sits.reduce((a, x) => a + x.choices.length, 0);
  const n = sits.reduce((a, x) => a + x.choices.filter(c => c.stats?.[path]).length, 0);
  const sigs = Object.entries(SIGNATURE).filter(([id, sg]) => sigPos(id).includes(pos) && sg.requires[path])
    .map(([, sg]) => `'${sg.label}'(${Object.entries(sg.requires).map(([k, v]) => `${STAT_LABEL[k]} ${v}`).join(", ")})`);
  if (sigs.length) lines.push(`이 능력치로 열리는 경기 특기: ${sigs.join(", ")}`);
  return helpBox(lines, n ? `${POSITIONS[pos].label} 경기 선택지 ${all}개 중 ${n}개에 쓰임` : `${POSITIONS[pos].label} 경기 선택지에는 쓰이지 않음`, trainersOf(path));
}
function trainersOf(path) {
  return ACTIONS.filter(a => (a.gains?.[path] || 0) >= 0.8).sort((a, b) => b.gains[path] - a.gains[path]).map(a => a.label);
}
function helpBox(lines, count, trainers) {
  return `<div class="shelp">${count ? `<div class="shelp-n">${esc(count)}</div>` : ""}
    <ul>${lines.map(t => `<li>${esc(t)}</li>`).join("")}</ul>
    ${trainers.length ? `<div class="shelp-t">올리는 훈련: ${trainers.map(esc).join(", ")}</div>` : ""}</div>`;
}

function sigPos(id) {
  return { fw_1v1: ["FW"], fw_through: ["FW"], fw_cross: ["FW"], mf_press: ["MF"], mf_space: ["MF"], mf_defend: ["MF"],
    df_1v1: ["DF"], df_cross: ["DF"], df_corner: ["DF"], freekick: ["FW", "MF"] }[id] || [];
}

// ── 팀 ──────────────────────────────
export function teamView(state, tab = "league") {
  const tabs = [["rel", "관계"], ["league", "리그"], ["tour", "대회"], ["scout", "진학"], ["squad", "선수단"]];
  let body = "";
  if (tab === "rel") {
    const P = state.relations.people || {};
    const word = v => v >= 85 ? "절친" : v >= 70 ? "가까움" : v >= 45 ? "보통" : v >= 25 ? "서먹함" : "불편함";
    const rivalWord = v => v >= 70 ? "불꽃 튀는 사이" : v >= 45 ? "신경 쓰이는 사이" : "아직은 덤덤";
    const g = state.calendar.grade;
    const tv = state.relations.teacher ?? 50;
    const teacherCard = `<div class="rel">
        <div class="rel-face">${img("npc_teacher", STAFF.teacher)}</div>
        <div class="rel-main">
          <div class="rel-head"><span class="rel-ic">📒</span><b>${esc(STAFF.teacher)}</b><span class="mute">담임, 국어</span></div>
          <div class="rel-bar"><div class="track"><div class="fill" style="width:${tv}%"></div></div><span class="num">${Math.round(tv)}</span><span class="mute">${word(tv)}</span></div>
          <p class="rel-desc">시험 성적, 수업 태도, 학교 행사에서의 선택에 따라 관계가 달라지고, 졸업식 날 받는 편지도 바뀝니다. 70 이상이면 학기마다 한 번 '류봉두의 축복'이 찾아옵니다${blessedThisTerm(state) ? " (이번 학기 받음 ✨)" : ""}.</p>
        </div></div>`;
    const ns = nemesisSummary(state);
    const nemCard = ns ? `<div class="rel nem">
        <div class="rel-face nem-crest">${crest(ns.team, { size: 52 })}</div>
        <div class="rel-main">
          <div class="rel-head"><span class="rel-ic">⚔️</span><b>${esc(ns.name)}</b><span class="mute">${ns.level === "national" ? "전국" : "지역"} 맞수, ${esc(ns.team)} ${ns.pos}</span></div>
          <div class="nem-rec"><span class="num">${ns.games}</span>전 <span class="num up">${ns.W}</span>승 <span class="num">${ns.D}</span>무 <span class="num down">${ns.L}</span>패</div>
          <p class="rel-desc">${ns.level === "national" ? "전국 최강 군포FC의 동갑내기입니다. 전국대회 조별리그나 결승에서 자주 만납니다." : "같은 리그 동갑내기입니다. 리그에서 해마다 만납니다. 종합 능력치가 66을 넘으면(중2부터) 전국 무대의 맞수가 생깁니다."}</p>
        </div></div>` : "";
    body = `<h2>관계</h2><div class="rels">${nemCard}${teacherCard}${Object.entries(REL_ROLES).map(([k, r]) => {
      const x = P[k];
      if (!x) return `<div class="rel empty"><div class="rel-head"><span class="rel-ic">${r.icon}</span><b>${r.label}</b></div>
        <p class="mute">${k === "junior" ? "중2가 되면 후배가 생깁니다." : "지금은 없습니다."}</p></div>`;
      const gap = k === "rival" ? rivalGap(state) : null;
      return `<div class="rel">
        <div class="rel-face">${img(x.face, x.name)}</div>
        <div class="rel-main">
          <div class="rel-head"><span class="rel-ic">${r.icon}</span><b>${esc(x.name)}</b><span class="mute">${r.label}, ${x.position}</span></div>
          <div class="rel-bar"><div class="track"><div class="fill" style="width:${x.value}%"></div></div><span class="num">${Math.round(x.value)}</span><span class="mute">${k === "rival" ? rivalWord(x.value) : word(x.value)}</span></div>
          <p class="rel-desc">${r.desc}</p>
          ${gap != null ? `<p class="rel-desc">종합 능력치 차이 <b class="num ${gap >= 0 ? "up" : "down"}">${gap > 0 ? "+" : ""}${gap}</b>${Math.abs(gap) <= 5 ? " · 라이벌 효과 켜짐 (훈련 효율 +5%)" : ""}</p>` : ""}
        </div></div>`;
    }).join("")}</div>
    ${g === 3 ? `<p class="mute" style="font-size:13px;margin:12px 0 0">${state.flags.captain ? "🟧 주장 완장을 차고 있습니다." : state.flags.captainVoted ? "주장 선거가 끝났습니다." : `3월 2주차에 주장 선거가 있습니다. 지금 지지도 ${Math.round(captainScore(state))} (손을 들었을 때 ${CAPTAIN_VOTE.run}을 넘기면 유력)`}</p>`
      : `<p class="mute" style="font-size:13px;margin:12px 0 0">중3 3월에 주장 선거가 있습니다. 감독 신뢰, 팀워크, 생활태도, 관계가 모두 반영됩니다.</p>`}`;
  }
  if (tab === "league") {
    const lg = state.league;
    const past = state.record.leagues;
    body = `<h2>주말리그 ${lg ? `<small>${lg.grade}학년 ${lg.half}${lg.finished ? " 최종 순위" : ` ${lg.played}/${lg.rounds.length}라운드`}</small>` : ""}</h2>
      <div style="overflow-x:auto">${leagueTable(state)}</div>
      <p class="mute" style="font-size:12px;margin:8px 0 0">${lg ? lg.teams.length : 10}팀이 한 번씩 맞붙습니다. 이기면 3점, 비기면 1점.</p>
      ${raceBlock(state)}
      ${past.length ? `<h2 style="margin-top:20px">지난 리그</h2>${past.map(l => `<div class="fixture"><span class="d">중${l.grade} ${l.half}</span><span>${l.rank === 1 ? "🏆 우승" : `${l.rank}위`}</span></div>`).join("")}` : ""}`;
  }
  if (tab === "tour") {
    const r = state.record;
    body = `<h2>전국대회</h2>${tourBlock(state)}
      ${r.tournaments.length ? `<h2 style="margin-top:20px">대회 성적</h2>${r.tournaments.map(t => `<div class="fixture"><span class="d">중${t.grade} ${esc(t.name)}</span><span>${t.best === "우승" ? "🏆 우승" : esc(t.best)}</span></div>`).join("")}` : ""}
      ${r.titles.length ? `<h2 style="margin-top:20px">우승 기록</h2>${r.titles.map(t => `<div class="fixture"><span class="d">중${t.grade}</span><span>🏆 ${esc(t.name)}</span></div>`).join("")}` : ""}`;
  }
  if (tab === "scout") {
    const seen = HIGH_SCHOOLS.filter(h => state.scouting[h.id]);
    body = `<h2>진학 관심도</h2>
      <p class="mute" style="font-size:14px;margin-top:0">고등학교 팀과의 진학 연습경기에서 활약하면 그 학교의 관심이 커집니다. 중3 4월과 6월에 꼭 열리고, 중2 2학기에도 가끔 잡힙니다.</p>
      ${seen.length ? seen.map(h => { const sc = state.scouting[h.id]; return `<div class="interest">
        <span>${esc(h.name)}<br><small class="mute">${tierLabel(h.tier)}${sc.offered ? ` <span class="chip kit">입학 제안</span>` : ""}</small></span>
        <div class="track"><div class="fill" style="width:${sc.interest}%"></div></div><span class="num r">${Math.round(sc.interest)}</span></div>`; }).join("")
      : `<p class="mute">아직 고등학교 감독님이 경기를 보러 온 적이 없습니다.</p>`}
      ${reportButtons(state)}`;
  }
  if (tab === "squad") {
    const g = state.calendar.grade;
    const roster = activeRoster(state).map(m => ({ ...m, g: mateGrade(m, g) }));
    const me = state.player;
    const rows = [...roster, { name: me.name, number: me.number, position: me.position, ovrNow: ovr(me), g, me: true }]
      .sort((a, b) => b.g - a.g || ["FW", "MF", "DF"].indexOf(a.position) - ["FW", "MF", "DF"].indexOf(b.position) || b.ovrNow - a.ovrNow);
    body = `<h2>고흥FC U-15 <small>${rows.length}명</small></h2>
      <table class="tbl"><thead><tr><th>번호</th><th>이름</th><th>학년</th><th>포지션</th><th class="r">OVR</th></tr></thead><tbody>
      ${rows.map(r => `<tr class="${r.me ? "me" : ""}"><td class="num">${r.number}</td><td>${esc(r.name)}${r.me ? kickerBadges(state).map(x => ` <span class="kick-chip">${x.label}</span>`).join("") : ""}</td><td>중${r.g}</td>
        <td><span class="pos-tag ${r.position}">${r.position}</span></td><td class="r num">${fl(r.ovrNow)}</td></tr>`).join("")}
      </tbody></table>`;
  }
  return `<div class="cols"><div>${depthPanel(state)}</div>
    <section class="panel">
      <div class="tabs" role="tablist">${tabs.map(([k, l]) => `<button role="tab" data-ttab="${k}" aria-selected="${tab === k}">${l}</button>`).join("")}</div>
      ${body}
    </section></div>`;
}

// ── 일정 ────────────────────────────
export function scheduleView(state, grade = state.calendar.grade) {
  const turns = yearTurns(grade);
  const now = state.calendar.turn;
  const byMonth = MONTHS.map(m => ({ ...m, weeks: turns.filter(t => t.month === m.month && turnInfo({ calendar: { turn: t.turn } })) }))
    .filter(m => m.weeks.length);
  return `<section class="panel">
    <div class="tabs" role="tablist">${[1, 2, 3].map(g => `<button role="tab" data-sgrade="${g}" aria-selected="${g === grade}">중${g}</button>`).join("")}</div>
    ${byMonth.map(m => `<div class="month"><h3>${m.month}월 <span class="chip ${PHASES[m.phase].color === "orange" ? "kit" : PHASES[m.phase].color === "pitch" ? "turf" : ""}">${PHASES[m.phase].label}</span></h3>
      ${m.weeks.map(t => {
        const info = turnInfo({ calendar: { turn: t.turn } });
        const cls = t.turn === now ? "now" : t.turn < now ? "past" : "";
        const items = [];
        const finLab = grade === 3 && info.match?.comp === "friendly" ? finaleLabel(state, t) : null;   // 중3 리그 뒤 특별한 경기 (§141)
        if (finLab) items.push(`<span class="chip kit">중3</span>${finLab}`);
        else if (info.match) items.push(`<span class="chip ${info.comp.tournament ? "kit" : info.match.comp === "hs" ? "gold" : "turf"}">${info.comp.label}</span>${info.match.round || (info.leagueRound != null ? `${info.leagueRound + 1}라운드` : info.match.hsChance?.[grade] ? (info.match.elemChance?.[grade] ? "고교·초등 팀일 수도" : "고교 팀일 수도") : "")}`);
        if (state.jnCup?.grade === grade && t.month === JN_WEEK.month && t.week === JN_WEEK.week && (state.jnCup.alive || state.jnCup.medal)) items.push(`<span class="chip kit">전국소년체전</span>전남 대표${state.jnCup.medal ? ` (${{ gold: "금메달", silver: "은메달", bronze: "동메달", first: "1회전" }[state.jnCup.medal]})` : ""}`);
        if (info.exam) items.push(`<span class="chip gold">시험</span>${info.exam.name}`);
        if (t.week === 1 && (t.month === 3 || t.month === 9)) items.push(`<span class="chip">측정</span>신체 측정`);
        for (const d of info.school.filter(d => !d.hidden)) items.push(`<span class="chip">학교</span>${d.label}`);
        if (info.vacation && !info.school.length && !info.match) items.push(`<span class="mute">${info.vacation.label}</span>`);
        return `<div class="week ${cls}"><span class="num">${t.week}주차</span><span>${items.join(" ") || `<span class="mute">훈련</span>`}</span></div>`;
      }).join("")}</div>`).join("")}
  </section>`;
}

export function inboxView(state, tab = "mail") {
  const mails = state.inbox.filter(m => !isGroup(m)), group = state.inbox.filter(isGroup);
  const unread = unreadMail(state), gNew = group.filter(m => !m.read).length;
  const tabs = `<div class="tabs2" role="tablist"><button data-itab="mail" class="${tab === "mail" ? "on" : ""}" aria-selected="${tab === "mail"}">메일${unread ? ` <span class="n">${unread}</span>` : ""}</button>
    <button data-itab="group" class="${tab === "group" ? "on" : ""}" aria-selected="${tab === "group"}">단톡방${gNew ? ` <span class="n">${gNew}</span>` : ""}</button></div>`;
  if (tab === "group") return `<section class="panel inbox" style="max-width:720px;margin:0 auto;width:100%"><h2>메시지</h2>${tabs}
    <div class="chat" id="groupchat">${group.slice().reverse().map(m => groupChat(m, state)).join("") || `<p class="mute">아직 단톡방 글이 없습니다.</p>`}</div></section>`;
  const order = mailOrder(mails, state.calendar.turn), imp = order.filter(m => !m.read && isImportant(m) && state.calendar.turn - m.turn <= 4).slice(0, 3), rest = order.filter(m => !imp.includes(m));
  return `<section class="panel inbox" style="max-width:720px;margin:0 auto;width:100%"><h2>메시지</h2>${tabs}
    <div class="inbox-bar"><span class="mute">${unread ? `안 읽은 메일 <b class="num">${unread}</b>개` : "모두 읽었습니다"}</span>
    <button class="btn btn-sm btn-ghost" data-readall ${unread ? "" : "disabled"}>모두 읽음</button></div>
    ${imp.length ? `<p class="sec">중요</p>${imp.map(m => mailRow(m, state)).join("")}<p class="sec">받은 메일</p>` : ""}
    ${rest.map(m => mailRow(m, state)).join("") || (imp.length ? "" : `<p class="mute">아직 받은 메일이 없습니다.</p>`)}</section>`;
}
// 단톡방 글 한 통 → 말풍선 ("이름: 말" 줄은 그 사람 말풍선, 나머지는 공지처럼)
function groupChat(m, state) {
  const d = state.calendar.turn - m.turn, when = d <= 1 ? "이번 주" : `${d}주 전`;
  const parts = String(m.body || "").split(/\n+/).map(t => t.trim()).filter(Boolean);
  const bubbles = parts.map(t => { const k = t.match(/^([^:：]{1,12})[:：]\s*(.+)$/);
    const bot = k && (/[^가-힣A-Za-z ]/.test(k[1]) || /득점|실점|경기|결과|점유|기록|순위|명단/.test(k[1]));   // "⚽ 득점: …", "다음 경기: …" 같은 기록 줄은 공지처럼
    if (bot) return `<div class="bub note"><b>${esc(k[1])}</b>${esc(k[2])}</div>`;
    return k ? `<div class="bub"><b>${esc(k[1])}</b>${esc(k[2])}</div>` : `<div class="bub note">${esc(t)}</div>`; }).join("");
  return `<p class="day">${when} · ${esc(m.title)}</p>${bubbles}`;
}

export { label };

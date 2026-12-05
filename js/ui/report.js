// 고교 스카우트 리포트 창 (§135). 주간 보고·팀 화면 '진학' 탭·선수 화면 '기록' 탭에서 엶
import { openModal } from "./modals.js";
import { esc, fl } from "./util.js";
import { setReportGoal } from "../engine/scoutReport.js";

const POS_KO = { FW: "공격수", MF: "미드필더", DF: "수비수" };

export function scoutReportModal(app, r) {
  const state = app.state;
  const body = () => {
    const goal = state.career?.reportGoal;
    const canGoal = r.kind === "mid" && !goal && !state.finished;
    const rec = r.rec;
    return `<button class="close" data-close aria-label="닫기">×</button>
    <div class="scout-report">
      <p class="sub">${r.kind === "mid" ? "1차 리포트" : "최종 리포트"} · 중${r.grade}${r.month ? ` ${r.month}월` : ""}</p>
      <h2>고교 스카우트 리포트</h2>
      <div class="sr-head"><b>${esc(r.name)}</b> <span class="mute">${POS_KO[r.pos] || r.pos} · ${r.number}번</span><span class="sr-ovr num">${fl(r.ovr)}</span></div>
      <h3>예상 진학</h3>
      <p class="sr-tier"><b>${esc(r.expectedLabel)}</b> 수준</p>
      ${r.schools.length ? `<div class="sr-schools">${r.schools.map(s => `<div class="interest"><span>${esc(s.name)}<br><small class="mute">${esc(s.tierLabel)}${s.offered ? ` <span class="chip kit">입학 제안</span>` : ""}</small></span>
        <div class="track"><div class="fill" style="width:${s.interest}%"></div></div><span class="num r">${s.interest}</span></div>`).join("")}</div>`
        : `<p class="mute" style="font-size:13px">아직 관심을 보인 학교가 없습니다. 고교 연습경기와 개인상이 기회입니다.</p>`}
      <h3>최근 ${rec.games}경기</h3>
      <p class="sr-rec num">${rec.goals}골 · ${rec.assists}도움 · 차단 ${rec.stops} · 평균 평점 ${rec.avg != null ? rec.avg.toFixed(2) : "–"}</p>
      <div class="sr-two">
        <div><h3>강점</h3><ul>${r.strengths.map(x => `<li>${esc(x.text)}</li>`).join("")}</ul></div>
        <div><h3>보완점</h3><ul>${r.weaknesses.map((x, i) => `<li>${esc(x.text)}${canGoal && x.stat ? `<br><button class="linkbtn" data-goal="${i}">→ 다음 리포트까지 목표로 (+6)</button>` : ""}</li>`).join("")}</ul></div>
      </div>
      ${r.next ? `<h3>다음 단계: ${esc(r.next.tierLabel)}</h3>
        <p class="sr-next">${esc(r.next.school)} 기준 종합 능력치 <b class="num">${fl(r.ovr)}</b> → <b class="num">${fl(r.next.need)}</b> 필요
          ${r.next.gap > 0 ? `<span class="down">(${fl(r.next.gap)} 부족)</span>` : `<span class="up">(지금 기준 충족)</span>`}</p>
        <ul class="sr-items">${r.next.items.map(i => `<li class="${i.ok ? "ok" : ""}">${i.ok ? "✓" : "✗"} ${esc(i.label)} <span class="mute num">${i.d}</span></li>`).join("")}</ul>
        <p class="mute" style="font-size:12px">기본 문턱 ${r.next.base}에서 가산 항목만큼 낮아집니다. 고교 관심도도 문턱을 낮춥니다.${r.next.capped ? ` 이 단계는 ${esc(r.next.capped)}까지만 낮아집니다.` : ""}</p>`
        : `<p class="sr-next up">이미 갈 수 있는 가장 높은 단계입니다.</p>`}
      ${r.goalResult ? `<h3>1차 리포트 목표</h3><p>${esc(r.goalResult.label)} ${fl(r.goalResult.from)} → ${fl(r.goalResult.now)} / ${fl(r.goalResult.target)}
        ${r.goalResult.done ? `<span class="chip ok">달성</span> 감독 신뢰 +2, 관심 학교 관심도 +3` : `<span class="chip">아쉽게 실패</span>`}</p>` : ""}
      ${r.kind === "mid" && goal ? `<p class="mute" style="font-size:13px">📋 목표: ${esc(goal.label)} ${fl(goal.from)} → ${fl(goal.target)} (홈 화면 '나의 목표'에서 확인)</p>` : ""}
    </div>
    <button class="btn btn-wide" data-close>닫기</button>`;
  };
  openModal(body(), (el, close) => {
    const bind = () => el.querySelectorAll("[data-goal]").forEach(b => b.addEventListener("click", () => {
      const w = r.weaknesses[+b.dataset.goal];
      if (setReportGoal(state, w)) {
        app.toast?.(`목표: ${w.label} +6 (중3 9월 최종 리포트까지)`);
        app.saveTo?.("auto");
        el.querySelector(".sheet").innerHTML = body();
        el.querySelectorAll("[data-close]").forEach(c => c.addEventListener("click", close));
        bind();
        app.render?.();
      }
    }));
    bind();
  }, { cls: "report-sheet" });
}

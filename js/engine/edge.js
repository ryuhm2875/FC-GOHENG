// 포지션 강점 (§155): 자리마다 처음부터 갖는 유리한 점. 소개 문장은 data/player.js POS_EDGE
import { clamp } from "../rng.js";
import { applyGain } from "./growth.js";
import { HIGH_SCHOOLS } from "../../data/world.js";

export const EDGE = {
  mfRating: 0.3,        // 미드필더: 도움과 가로채기를 모두 한 경기의 평점 덤
  mfFatigue: 0.85,      // 미드필더: 경기 피로 배율
  mfScout: 4,           // 미드필더: 진학 경기 관심도 덤 (중1·중2는 절반)
  dfCoach: 0.8, dfConf: 0.4, dfFull: 60,   // 수비수: 60분 이상 뛰고 무실점
  dfRun: 3, dfRunScout: 2,                 // 수비수: 연속 무실점 3경기마다 고교 관심도
  dfCorner: 0.8,        // 수비수: 우리 코너킥 때 올라가는 장면이 나올 확률 (한 경기 한 번)
  dfHead: 0.08, dfAerial: 0.05,            // 수비수: 그 헤더가 골이 될 확률 덤 / '공중볼의 주인'
};

export const edgeRating = (pos, my) => (pos === "MF" && my.assists > 0 && (my.stops || 0) > 0 ? EDGE.mfRating : 0);
export const edgeFatigue = pos => (pos === "MF" ? EDGE.mfFatigue : 1);
export const edgeScout = (my, grade) => (my?.pos === "MF" && (my.assists > 0 || (my.stops || 0) >= 3) ? EDGE.mfScout * (grade === 3 ? 1 : 0.5) : 0);

// 경기가 끝난 뒤 적용. 주간 결과 창에 보여 줄 한 줄을 돌려줌 (해당 없으면 null)
export function applyEdge(state, { status, minutes, ga, rating, my }) {
  const pos = state.player.position, rec = state.record;
  const trust = d => { state.relations.coach = clamp(state.relations.coach + d, 0, 100); };
  if (!(minutes > 0)) return null;
  if (pos === "FW" && status === "sub" && (my.goals || my.assists)) {
    trust(Math.max(0.5, (rating - 6.6) * 0.8));
    return "한 방: 교체로 들어가 해냈습니다. 감독 신뢰가 두 배로 오릅니다.";
  }
  if (pos === "MF" && edgeRating(pos, my)) return "경기를 읽는 눈: 도움과 가로채기를 모두 해내 평점이 더 올랐습니다.";
  if (pos === "DF" && minutes >= EDGE.dfFull) {
    if (ga > 0) { rec.cleanRun = 0; return null; }
    rec.cleanRun = (rec.cleanRun || 0) + 1;
    rec.cleanBest = Math.max(rec.cleanBest || 0, rec.cleanRun);
    trust(EDGE.dfCoach);
    applyGain(state, "mental.confidence", EDGE.dfConf, { raw: true });
    const news = rec.cleanRun % EDGE.dfRun === 0;
    if (news) for (const h of HIGH_SCHOOLS) { const e = state.scouting[h.id]; if (e) e.interest = Math.min(100, e.interest + EDGE.dfRunScout); }
    return `마지막 벽: ${rec.cleanRun > 1 ? `${rec.cleanRun}경기 연속 무실점` : "무실점"}입니다. ${news ? "고등학교 감독님들도 눈여겨봅니다." : "감독 신뢰와 자신감이 오릅니다."}`;
  }
  return null;
}

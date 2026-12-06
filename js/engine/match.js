// 경기 엔진: 경기장 시뮬레이션(sim.js)이 실제로 경기를 굴리고, 여기서는 그 사건을 중계 문장으로 받아 적습니다.
// 공이나 상황이 실제로 나에게 오면 그때의 자리와 압박에 맞는 장면(SITUATIONS)을 골라 멈추고 선택을 받습니다.
// 선택 결과는 다시 경기장에서 일어나게 합니다 (슛이면 실제로 차고, 뺏기면 상대 공으로 이어짐).
import { staffOf, LENGTH, MY_SLOT, detailOf, mySlotOf, HALF, STATUS_LABEL, fill, eligibility, GK_STYLES, tagFit, TAG_LABEL, choiceTag, timingKind, timingOf, DEV, CAL, styleSim, TRAIT_GROUP } from "./match/base.js";
import { prepareMatch } from "./match/prepare.js";
import { choiceMood } from "./match/situation.js";
import { PRE_TACTICS, HT_TACTICS, TACTIC_NAME, tacticsVoice, setBaseTactic, FLOW_RULE } from "./match/tactics.js";
import { next, statLine } from "./match/next.js";
import { prob, playKind, resolve } from "./match/resolve.js";
import { applyHalftime } from "./match/shootout.js";
import { autoChoice, autoPlay, finishMatch, _dev } from "./match/finish.js";

// 이 파일은 나눠 둔 모듈을 그대로 다시 내보내는 입구입니다 (다른 파일의 import 경로는 그대로).
export { staffOf, LENGTH, MY_SLOT, detailOf, mySlotOf, HALF, STATUS_LABEL, fill, eligibility,
  GK_STYLES, tagFit, TAG_LABEL, choiceTag, timingKind, timingOf, DEV, CAL, styleSim, TRAIT_GROUP,
  prepareMatch, choiceMood, PRE_TACTICS, HT_TACTICS, TACTIC_NAME, tacticsVoice, setBaseTactic,
  FLOW_RULE, next, statLine, prob, playKind, resolve, applyHalftime, autoChoice, autoPlay,
  finishMatch, _dev };

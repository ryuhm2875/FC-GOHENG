// 경기장 시뮬레이션: 22명과 공이 실제로 움직이며 경기를 만듭니다. 화면과 상관없는 순수 모듈.
// 같은 코드가 경기 화면(프레임을 기록해 그림)과 자동 진행(기록 없이 빠르게) 둘 다에서 돕니다.
// 좌표는 늘 우리 팀이 오른쪽(+x)으로 공격하는 기준 (105×68). 후반 진영 교체는 화면에서만 뒤집습니다.
// 난수는 rng.js만 씁니다 (같은 시드면 같은 경기).
import { DT, RATE, HALF_T, FORMS, setSimK, OUT_K, POT_U, POT_P, FK_Q, POT_Q, xgAt, createSim, meOf, gkOf, playT, minuteOf } from "./sim/base.js";
import { passTo, kickLoose, pokeOut } from "./sim/possession.js";
import { GK_STYLE, gkMul, shoot } from "./sim/shoot.js";
import { setRestart, kickoffSetup } from "./sim/restart.js";
import { soSetup, soKick, soReady, soCancelNext, soSetResult } from "./sim/shootout.js";
import { step, setGameState, frameNow } from "./sim/loop.js";
import { stageStart, stageDone, setScript, scriptDone, isDead } from "./sim/stage.js";

// 이 파일은 나눠 둔 모듈을 그대로 다시 내보내는 입구입니다 (다른 파일의 import 경로는 그대로).
export { DT, RATE, HALF_T, FORMS, setSimK, OUT_K, POT_U, POT_P, FK_Q, POT_Q, xgAt, createSim, meOf,
  gkOf, playT, minuteOf, passTo, kickLoose, pokeOut, GK_STYLE, gkMul, shoot, setRestart,
  kickoffSetup, soSetup, soKick, soReady, soCancelNext, soSetResult, step, setGameState, frameNow,
  stageStart, stageDone, setScript, scriptDone, isDead };

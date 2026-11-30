// 내 장면(경기 중 선택 상황)마다 경기장에서 보여 줄 움직임
// 좌표는 엔진 기준(우리 팀이 오른쪽으로 공격, 105×68). 공 위치 B는 장면 공 자리(at, 없으면 data/match.js의 spot 또는 구역)
// 상대 좌표 [dx, dy]: dx는 B에서 앞(+x, 상대 골문 쪽)으로, dy는 공에 가까운 터치라인 쪽이 +
//
// at     : 공이 놓일 자리 [[x 최소, x 최대], [y 최소, y 최대]] (엔진이 이 범위에서 고름)
// from   : 공이 오는 방식
//          우리 공 — pass(뒤에서 패스) back(앞에서 내려 줌) long(뒤에서 길게) through(뒷공간 스루패스) cross(측면 크로스) lowcross(땅볼 크로스)
//                    save(골키퍼가 쳐 낸 공) loose(흘러나온 공) carry(몰고 옴) gk(우리 골키퍼가 줌) turn(상대 공을 끊음)
//                    corner(코너킥이 날아옴) kicker(공 앞에 섬) fk(프리킥, 상대 벽) throw(스로인) pk(페널티킥) hold(그대로)
//          상대 공 — oppCarry(몰고 옴) oppPass oppLong oppCross oppCorner oppThrow oppGk(상대 골키퍼가 굴려 줌) oppHold backpass(짧은 백패스)
// src    : 공이 출발하는 자리 [dx, dy] (없으면 방식마다 정한 자리)
// giver  : 공을 주는 선수 (mate·fw·mf·df·fb·wing, 상대는 앞에 opp. fb·wing은 공 쪽 측면 선수, far를 붙이면 반대편)
// holder : 장면 끝에 공을 가진 선수 (기본은 우리 공이면 나, 상대 공이면 {opp}). mate·me
// pre    : 장면 전에 미리 서 있는 자리 [[누구, dx, dy], ...]
// runs   : 공이 오는 동안 뛰어 들어가는 선수 [[누구, dx, dy, 속도], ...]
// press  : 공 가진 선수에게 붙는 수비 수 (기본: 우리 공 1, 상대 공 0 + 내가 붙음)
// pressGap: 붙는 거리 (m)
// mePress: 상대 공일 때 내가 붙지 않으면 false. meGap: 내가 붙는 거리
// block  : 수비 팀 블록 높이 low·mid·high (또는 { us, them })
// pack   : 박스 안 몸싸움 (true 또는 "us": 우리가 공격, "them": 상대가 공격)
// gk     : 상대 골키퍼 자리 [dx, dy]. gkAt: 절대 좌표. gkNear: 가까운 포스트
// line   : 수비 팀 마지막 라인의 x를 B.x + line 으로 (엔진 좌표. 우리가 공격하다 이미 뚫린 장면은 음수)
// counter: "역습" 장면. 공 주인이 막 바뀌었을 때만(8초) / side: 공이 가운데에서 이만큼(m) 측면에 있을 때만
// tight  : 장면 자리에서 이만큼(m) 안일 때만 ("박스 안"처럼 자리가 분명한 장면) / after: 직전 슈팅이 막힌 뒤만 ("us" 우리 슈팅, "them" 상대 슈팅)
// air    : 공이 실제로 날아왔을 때만 / mateCard: 이 경기에서 경고 받은 동료가 있을 때만 ({mate}가 그 동료)
// hold   : 장면이 다 준비된 뒤 선택지가 뜨기 전 잠깐 멈추는 시간(초)
// down   : 방금 공을 뺏긴 가까운 상대({opp})가 그 자리에 쓰러져 있음 (7m 안에 상대가 있을 때만)

// lure: 이 장면을 기다리는 동안 그 모양을 만드는 공격 패턴(data/match.js PLAYS)을 더 고름 (내 장면은 우리 팀, 상대 공 장면은 상대 팀). lureSide: 내 쪽 측면으로
// bylineMate: 공격수 장면. 동료가 측면 골라인 앞(x 88↑, 숫자면 그 x↑)에서 공을 가졌고 내가 박스 근처면 장면 상황으로 봄
// callIn: 동료가 나를 보고 길게 차 주는 장면. behind(수비 뒤로, 골키퍼가 나옴)·switch(반대편에서 긴 대각선). 모양이 맞으면 연출에서 실제로 차 주고, 받은 뒤 장면 문장
// callIn "cross" + crossTo [x, 가운데에서 y(+니어·−먼 쪽), 띄우는지, 동료 최소 x]: 측면 깊은 곳 동료가 박스 안의 나에게 실제로 크로스
// callIn "wing": 측면에 벌려 선 나에게 가까운 동료가 땅볼로. "oppLong": 상대가 자기 진영에서 나와 상대 공격수 사이로 길게. restMate: 박스 앞 동료 뒤를 받치는 자리(조금 멀어도)
// toFlag: 내가 공을 가졌으면 연출에서 상대 코너 플래그 앞까지 몰고 감 ("코너 플래그 쪽으로 왔다", fw_corner_flag)
// selfByline: 내가 측면 깊은 곳에서 공을 잡으면 연출에서 엔드라인 앞까지 몰고 감. wingMate: 측면에서 몰고 들어오는 동료가 조금 멀어도 장면 상황
// bylineRun: 장면 연출에서 동료가 박스 모서리 안쪽 골라인 앞까지 몰고 들어가고, 나는 박스 바깥 페널티 지점 쪽으로 뛰어듦 (컷백)
export const SCENES = {
  // ── 공격수 ──
  fw_1v1: { at: [[80, 86], [26, 42]], from: "pass", giver: "mf", runs: [["fw", 9, -9, 7.6]], press: 1, pressGap: 3 },
  fw_through: { at: [[86, 93], [26, 42]], line: -4, from: "through", giver: "mf", src: [-24, -4], runs: [["oppdf", -1, -2.5, 8.4]], press: 0 },
  fw_cross: { lure: ["wing", "wingdribble"], callIn: "cross", crossTo: [93.5, 1, true, 68], patience: 4, at: [[92, 97], [28, 40]], from: "cross", runs: [["fw", 2, -7, 7.6]], press: 1, pressGap: 1.2, pack: true },
  fw_hold: { at: [[74, 82], [26, 42]], from: "pass", giver: "df", src: [-24, -6], press: 1, pressGap: 1.4 },
  mf_open_lane: { at: [[46, 62], [18, 50]], from: "pass", press: 0, clear: true },
  fw_press_cb: { at: [[66, 80], [22, 46]], from: "oppHold", meGap: 5 },
  fw_press_fb: { side: 16, at: [[64, 82], [3, 12]], from: "oppHold", meGap: 3 },
  fw_counterpress: { at: [[64, 80], [16, 52]], from: "oppHold", meGap: 2.5 },
  fw_press: { at: [[86, 94], [20, 48]], from: "oppPass", giver: "oppdf", src: [3, -16], meGap: 6, block: { us: "high" } },
  fw_rebound: { after: "us", at: [[92, 97], [28, 40]], from: "save", runs: [["oppdf", -1, 2, 8]], press: 0 },
  fw_counter: { counter: true, at: [[70, 78], [24, 44]], from: "carry", src: [-18, 0], v: 7.6,
    pre: [["oppdf", -18, -10], ["oppdf", -22, 8], ["oppmf", -16, 14], ["oppmf", -20, -16], ["oppmf", -12, 4], ["oppmf", -14, -6]], runs: [["mate", 6, -13, 8.4]], press: 1, pressGap: 6 },
  fw_offside: { at: [[60, 68], [24, 44]], from: "pass", holder: "mate", giver: "df",
    pre: [["me", 21, 2], ["oppdf", 21.5, -14], ["oppdf", 21.5, -5], ["oppdf", 21.5, 4], ["oppdf", 21.5, 13]], press: 1, pressGap: 4 },
  fw_volley: { tight: 9, at: [[76, 88], [24, 46]], from: "loose", src: [12, -2], press: 0, patience: 3 },
  fw_last: { at: [[80, 86], [26, 42]], from: "pass", giver: "mf", press: 2, block: { them: "low" } },
  fw_gk_out: { callIn: "behind", patience: 4, line: -5, from: "long", giver: "df", gk: [6, 0], runs: [["oppdf", -4, 3, 8.4]], press: 0 },
  fw_near_post: { lure: ["wing", "wingdribble"], callIn: "cross", crossTo: [98, 4, false, 84], patience: 4, from: "lowcross", src: [3, 26], runs: [["oppdf", 1, -3, 8]], press: 0, pack: true },
  fw_far_post: { lure: ["wing", "wingdribble"], callIn: "cross", crossTo: [96.5, -5.5, true, 68], patience: 4, from: "cross", src: [2, -38], press: 1, pressGap: 1.4, pack: true },
  fw_tight_angle: { selfByline: true, tight: 9, at: [[84, 99], [22, 46]], from: "carry", src: [-12, 3], v: 6.6, press: 1, pressGap: 1.4, gkNear: true, patience: 4 },
  fw_corner_flag: { toFlag: true, patience: 8, from: "carry", src: [-14, -3], v: 6.4, press: 1, pressGap: 1.2 },
  fw_chase: { at: [[62, 70], [24, 44]], from: "loose", src: [-42, 0], pre: [["me", -9, 1.5], ["opp", -8.5, -1.5]], runs: [["opp", -0.5, -1.2, 8.2]], press: 0 },
  fw_keeper_1v1: { line: -7, from: "carry", src: [-15, 0], v: 8, gk: [7, 0], runs: [["oppdf", -6, 2, 8.4]], press: 0 },
  fw_drop_deep: { at: [[50, 58], [26, 42]], from: "pass", giver: "df", src: [-20, -5], press: 1, pressGap: 1.2 },
  fw_solo_run: { counter: true, at: [[46, 54], [24, 44]], from: "turn", block: { them: "high" }, press: 0, clear: true },
  fw_gk_short: { from: "oppGk", meGap: 5, block: { us: "high" } },
  fw_mindgame: { at: [[84, 92], [24, 44]], from: "oppHold", meGap: 1.1 },
  fw_slide_finish: { lure: ["wing", "wingdribble"], callIn: "cross", crossTo: [99, -4.5, false, 80], patience: 4, from: "lowcross", src: [-5, -36], press: 1, pressGap: 1.6, pack: true },
  fw_near_run: { lure: ["wingdribble", "wing"], patience: 4, bylineMate: true, at: [[96, 101], [6, 12]], from: "carry", holder: "mate", src: [-14, -3], pre: [["me", -14, -16]], runs: [["me", 1, -19, 8.4]], press: 1, pressGap: 1.4 },
  fw_flow_storm: { tight: 6, at: [[78, 85], [26, 42]], from: "pass", giver: "mf", block: { them: "low" }, press: 1, pressGap: 3 },
  fw_after_concede: { at: [[50, 58], [24, 44]], from: "pass", giver: "df", press: 1, pressGap: 3 },
  fw_decoy: { lure: ["wingdribble", "wing"], wingMate: true, patience: 4, side: 14, at: [[78, 86], [8, 15]], from: "carry", holder: "mate", src: [-14, 2], pre: [["me", 15, -21], ["oppdf", 16.5, -19], ["oppdf", 16, -24]], press: 1, pressGap: 2.4 },
  keeper_rush: { at: [[84, 92], [26, 44]], line: -4, from: "long", giver: "df", gk: [4, 0], press: 0, patience: 3 },
  rebound_box: { after: "us", at: [[88, 99], [24, 46]], from: "save", pack: true, press: 0 },
  elder_shout: { at: [[84, 88], [15, 21]], from: "pass", giver: "mf", press: 1, pressGap: 3 },
  fw_cutback_arrive: { lure: ["wingdribble", "wing"], patience: 4, bylineMate: 74, bylineRun: true, tight: 4, at: [[74, 101], [2, 16]], from: "carry", holder: "mate", src: [-13, -3], pre: [["me", -17, -17]], press: 1, pressGap: 1.4, pack: true },
  fw_press_curve: { at: [[86, 94], [18, 28]], from: "oppGk", meGap: 7, block: { us: "high" } },
  fw_false_nine: { at: [[50, 58], [26, 42]], from: "pass", giver: "df", src: [-18, -4], pre: [["oppdf", 1.6, 0]], runs: [["wing", 30, 4, 8.4]], press: 0 },

  // ── 미드필더 ──
  mf_press: { at: [[48, 60], [20, 48]], from: "pass", giver: "df", press: 2, pressGap: 1.6 },
  mf_space: { from: "pass", giver: "df", runs: [["fw", 26, -6, 8.2], ["fw", 24, 8, 8.2]], press: 0 },
  mf_switch: { from: "pass", giver: "df", pre: [["oppmf", 4, 6], ["oppmf", 6, -2], ["oppdf", 18, 4]], runs: [["farwing", 18, -60, 8]], press: 1, pressGap: 4, side: 9, shift: true },
  mf_defend: { counter: true, at: [[46, 56], [22, 46]], from: "oppCarry", src: [16, 0], v: 7.8, runs: [["oppfw", -18, -8, 8.4]], meGap: 3 },
  mf_second: { at: [[48, 58], [24, 44]], from: "loose", src: [46, 0], runs: [["oppmf", 1, 1.5, 8]], press: 0 },
  mf_intercept: { from: "oppPass", src: [14, -9], meGap: 3.2 },
  mf_foul: { from: "pass", giver: "df", press: 1, pressGap: 1 },
  mf_lead: { from: "pass", giver: "df", block: { them: "high" }, press: 2, pressGap: 2.6 },
  mf_onetwo: { tight: 5, at: [[76, 83], [24, 44]], from: "pass", giver: "df", pre: [["mate", 6, -8]], press: 1, pressGap: 2.4 },
  mf_corner: { at: [[103.6, 103.6], [0.9, 1.1]], from: "kicker", pack: true },
  mf_heel: { tight: 9, at: [[78, 88], [24, 44]], from: "pass", giver: "mf", src: [-14, 6], pre: [["mate", -8, 3]], runs: [["mate", 6, -3, 8.2]], press: 1, pressGap: 1.2, patience: 4 },
  mf_lowblock: { at: [[72, 78], [24, 44]], from: "pass", giver: "df", block: { them: "low" }, press: 1, pressGap: 4 },
  mf_cover: { counter: true, side: 14, at: [[30, 40], [4, 10]], from: "oppPass", src: [14, -15], runs: [["me", 1, -3, 8.4]], mePress: false },
  mf_halfway_shot: { from: "pass", giver: "df", gkAt: [86, 34], press: 0 },
  mf_tempo: { from: "pass", giver: "df", press: 0 },
  mf_third_man: { from: "pass", giver: "df", runs: [["mate", 9, -5, 7], ["fw", 26, 4, 8.4]], press: 1, pressGap: 3 },
  mf_throwin: { from: "throw", runs: [["mate", 4, 6, 7]], press: 0 },
  mf_backpass_steal: { from: "backpass", src: [-10, 0], runs: [["me", 0, 0, 8.6]], gk: [7, 0], mePress: false },
  mf_split: { from: "pass", giver: "df", press: 2, pressGap: 4 },
  mf_quick_fk: { from: "kicker", runs: [["fw", 22, 4, 7.6]], press: 0 },
  mf_switch_receive: { callIn: "switch", patience: 2, at: [[70, 80], [5, 12]], from: "long", giver: "df", src: [-40, -42], press: 1, pressGap: 3 },
  mf_late_run: { lure: ["wing", "wingdribble", "cutback"], patience: 4, bylineMate: 66, bylineRun: [92, 22, 80, 3], at: [[70, 101], [2, 19]], from: "carry", holder: "mate", press: 1, pressGap: 1.6 },
  mf_rally: { from: "pass", giver: "df", press: 1, pressGap: 3.4 },
  mf_shield_wing: { side: 16, at: [[48, 60], [4, 10]], from: "oppCarry", src: [15, 0], meGap: 3 },
  mf_hold_lead: { at: [[44, 56], [24, 44]], from: "pass", giver: "df", block: { them: "high" }, press: 3, pressGap: 2.2 },
  mf_injury_time: { at: [[48, 62], [20, 48]], from: "pass", giver: "df", block: { them: "low" }, press: 1, pressGap: 5, patience: 3 },
  mf_switch_wind: { from: "pass", giver: "df", gkAt: [90, 34], press: 0 },
  mf_calm_storm: { at: [[34, 44], [24, 44]], from: "turn", block: { them: "high" }, press: 2, pressGap: 2 },
  mf_counterpress: { at: [[56, 66], [22, 46]], from: "oppHold", meGap: 2.4, press: 1 },
  mf_advantage: { at: [[74, 82], [24, 44]], from: "carry", src: [-10, 0], v: 6, pre: [["opp", -2, 2]], press: 1, pressGap: 3 },
  mf_halfspace_turn: { at: [[64, 72], [14, 22]], from: "pass", giver: "fb", src: [-10, 8], runs: [["mate", 14, 10, 8.4], ["fw", 18, -6, 7.6]], press: 1, pressGap: 2.6, block: { them: "mid" } },
  mf_rest_defense: { restMate: true, patience: 2, tight: 5, at: [[80, 88], [24, 44]], from: "pass", holder: "mate", giver: "mf", pre: [["me", -26, -6], ["oppfw", -28, -10]], block: { them: "low" }, press: 1, pressGap: 3 },
  mf_drop_between: { at: [[18, 24], [26, 42]], from: "gk", holder: "df", pre: [["me", 12, 1]], press: 2, pressGap: 3, mark2: true, block: { them: "high" } },

  // ── 수비수 ──
  df_1v1: { at: [[26, 36], [22, 46]], from: "oppCarry", src: [15, 0], v: 7.8, meGap: 3 },
  df_cross: { callIn: "oppCross", lure: ["wing", "overlap", "wingdribble"], patience: 4, air: true, at: [[8, 14], [28, 40]], from: "oppCross", meGap: 1, pack: "them" },
  df_build: { at: [[10, 16], [18, 50]], from: "gk", press: 1, pressGap: 4, block: { them: "high" } },
  df_through: { at: [[34, 42], [24, 44]], from: "oppPass", src: [14, -6], runs: [["oppfw", -16, 2, 8.6]], mePress: false },
  df_corner: { at: [[94, 99], [28, 40]], from: "corner", pack: true },
  df_longshot: { at: [[72, 86], [20, 48]], from: "loose", src: [10, -3], pack: true, press: 1, pressGap: 4, patience: 3 },
  att_corner_head: { at: [[94, 99], [29, 39]], from: "corner", pack: true },
  skill_wing: { callIn: "wing", patience: 5, side: 16, at: [[70, 86], [4, 12]], from: "pass", giver: "fb", src: [-14, 0], press: 1, pressGap: 3.4 },
  df_slide_counter: { counter: true, at: [[36, 56], [16, 52]], from: "oppCarry", src: [16, 0], v: 7.8, meGap: 3.6, patience: 3 },
  freekick: { at: [[76, 82], [26, 42]], from: "fk" },
  penalty: { at: [[94, 94], [34, 34]], from: "pk" },
  df_2v1: { counter: true, at: [[36, 44], [24, 44]], from: "oppCarry", src: [16, 0], v: 8, runs: [["oppfw", -6, -12, 8.4]], pre: [["df", 18, 12], ["df", 20, -12]], meGap: 5 },
  df_box: { tight: 2.5, at: [[6, 14], [26, 42]], from: "loose", holder: "me", src: [3, -2], runs: [["opp", 1.5, 1.5, 8]], pack: "them" },
  df_overlap: { lure: ["wing", "wingdribble", "switch"], patience: 4, lureSide: true, at: [[70, 80], [4, 10]], from: "through", giver: "mate", src: [-8, -10], press: 0 },
  df_boxdribble: { at: [[12, 18], [24, 44]], from: "oppCarry", src: [10, 4], v: 6, meGap: 2 },
  df_last: { at: [[8, 14], [28, 40]], from: "oppLong", pack: "them", meGap: 1 },
  df_offside_trap: { from: "oppHold", pre: [["oppfw", -12, -6], ["oppfw", -12.5, 6]], mePress: false },
  df_scramble: { tight: 4, after: "them", from: "loose", src: [4, 3], pack: "them", meGap: 1 },
  df_target_man: { at: [[24, 32], [26, 42]], from: "oppLong", meGap: 0.9 },
  df_back_to_goal: { at: [[18, 26], [24, 44]], from: "loose", holder: "me", src: [12, 0], pre: [["opp", 13, 2]], runs: [["opp", 4, 1, 8.2]] },
  df_cover: { at: [[22, 30], [16, 52]], from: "oppCarry", src: [11, 6], v: 7.6, pre: [["mate", 9, 4]], meGap: 3 },
  df_long_throw: { from: "oppThrow", pack: "them", meGap: 1 },
  df_launch: { at: [[24, 32], [24, 44]], from: "turn", runs: [["fw", 40, -6, 8.6], ["fw", 38, 8, 8.6]], press: 0 },
  df_block: { tight: 5, from: "oppCarry", src: [8, -2], v: 6, meGap: 1.6 },
  df_dive: { tight: 1.5, from: "oppCarry", src: [6, 1], v: 5, meGap: 0.8 },
  df_last_man: { from: "oppCarry", src: [15, 0], v: 8.2, pre: [["df", 20, -10], ["df", 22, 10], ["df", 18, 16]], meGap: 3 },
  df_corner_choice: { from: "oppCorner", pack: "them", meGap: 1 },
  df_split_pass: { at: [[14, 22], [20, 48]], from: "gk", press: 2, pressGap: 5, block: { them: "high" } },
  df_keeper_call: { tight: 1.5, from: "oppLong", runs: [["gk", -1, 0, 8]], meGap: 1 },
  df_fullback_duel: { side: 14, at: [[30, 42], [4, 10]], from: "oppCarry", src: [14, 0], v: 8, meGap: 3 },
  df_aerial_long: { callIn: "oppLong", air: true, from: "oppLong", src: [70, 0], meGap: 0.8 },
  df_line_step: { from: "oppHold", pre: [["oppfw", -12, -7], ["oppfw", -12.5, 5]], mePress: false },
  df_ace_mark: { at: [[28, 38], [22, 46]], from: "oppCarry", src: [9, 0], v: 5, meGap: 3.4 },
  df_storm_hold: { from: "oppCross", pack: "them", meGap: 1 },
  df_launch_counter: { at: [[24, 32], [24, 44]], from: "pass", giver: "df", src: [-4, 9], runs: [["fw", 38, -6, 8.6], ["fw", 36, 8, 8.6]], press: 0 },
  df_player_down: { at: [[24, 36], [20, 48]], from: "turn", pre: [["opp", 2, 2.5]], press: 0, down: true, patience: 3 },
  df_gk_triangle: { at: [[10, 16], [18, 26]], from: "gk", press: 1, pressGap: 5, block: { them: "high" } },
  df_high_line_cover: { at: [[24, 32], [24, 44]], line: 20, from: "oppLong", src: [48, 0], pre: [["me", 20, 2], ["opp", 19, -2]], runs: [["me", 0.5, 1.4, 8.3]], mePress: false, block: { us: "high" } },
  mf_late_arrive: { lure: ["wing", "wingdribble", "overlap"], patience: 4, at: [[86, 101], [3, 15]], from: "carry", holder: "mate", arrive: true, press: 1, pressGap: 2.2 },
  mf_counter_launch: { from: "turn", press: 0, clear: true },
  mf_conductor: { from: "pass", giver: "df", press: 0 },
  df_race: { at: [[8, 40], [8, 60]], from: "oppPass", race: true, mePress: false },   // at: 공이 수비 뒤로 넘어간 뒤 자리 (장면 고를 때는 자리를 따지지 않음)
  df_goalline: { from: "oppCarry", goalline: true, tight: 4, mePress: false },
  df_corner_attack: { at: [[94, 99], [29, 39]], from: "corner", pack: true },
  df_long_assist: { from: "pass", giver: "df", press: 0 },
  df_step_out: { at: [[30, 38], [26, 42]], from: "oppPass", src: [14, -4], meGap: 2 },

  // ── 여러 포지션 ──
  wx_rain_shot: { at: [[70, 88], [18, 50]], from: "pass", giver: "mf", press: 1, pressGap: 4 },
  wx_rain_back: { holder: "me", from: "loose", src: [6, 0], runs: [["opp", 3, 1.5, 8]] },
  wx_wind_cross: { at: [[76, 99], [3, 26]], from: "pass", giver: "fb", press: 1, pressGap: 3, pack: true },
  wx_hot_late: { at: [[38, 74], [8, 58]], from: "pass", giver: "df", press: 1, pressGap: 3.4, patience: 4 },
  wx_cold_touch: { from: "loose", src: [-30, 0], press: 1, pressGap: 2.4 },
  crowd_boo: { at: [[72, 82], [4, 10]], from: "pass", giver: "fb", press: 1, pressGap: 3 },
  opp_coach_shout: { from: "oppCarry", src: [12, 0], v: 6, meGap: 3 },
  mate_yellow: { mateCard: true, from: "oppCarry", src: [12, 0], v: 6, runs: [["mate", 1.8, 1.5, 8]], meGap: 4, patience: 4 },
  parents_cheer: { from: "pass", giver: "df", press: 1, pressGap: 3 },
  bench_signal: { from: "pass", giver: "df", press: 1, pressGap: 4 },
  counter_3v2: { counter: true, at: [[64, 72], [30, 38]], from: "carry", src: [-16, 0], v: 8,
    pre: [["oppdf", 14, -6], ["oppdf", 14, 6], ["oppdf", -14, 12], ["oppdf", -16, -12], ["oppmf", -16, 0], ["oppmf", -18, 12], ["oppmf", -15, -12], ["oppmf", -20, 20]], runs: [["fw", 8, -13, 8.6], ["mf", 6, 13, 8.6]], press: 0 },
  throw_in_trick: { at: [[44, 60], [1, 3]], from: "throw", press: 0, runs: [["mate", 3, 6, 6]] },
  // ── 세부 포지션 장면 ──
  // longIn: 뒤에서 수비수·골키퍼가 나를 보고 길게 차 주며 시작해도 됨 (타깃형)
  // farSide: 반대편 측면의 동료가 공을 가졌을 때만 (윙어 먼 쪽 포스트)
  // overlap: 같은 쪽 측면 미드필더가 상대 진영에서 공을 잡았고 내가 그 뒤·바깥에 있을 때만. 장면이 열리면 내가 터치라인 쪽으로 달려 올라감
  wing_isolation: { side: 16, at: [[64, 88], [2, 20]], from: "pass", giver: "fb", press: 1, pressGap: 3 },
  fb_overlap: { lure: ["wing", "wingdribble", "switch"], patience: 4, lureSide: true, side: 15, at: [[52, 84], [2, 22]], from: "carry", holder: "mate", overlap: true, press: 1, pressGap: 2.4 },
  wing_far_post: { side: 17, at: [[86, 101], [3, 15]], from: "carry", holder: "mate", arrive: true, farSide: true, press: 1, pressGap: 2.2 },
  dm_screen: { at: [[20, 38], [16, 52]], tight: 3, from: "oppPass", src: [14, -9], meGap: 1.8 },
  target_hold: { air: true, longIn: true, at: [[60, 86], [14, 54]], from: "long", giver: "df", press: 1, pressGap: 1.1 },
  // ── 현대 축구 장면 (2026-10-23). 아래 표시는 장면을 고르는 경기장 조건 (js/engine/match.js newSceneOk)과 연출 ──
  // even: 공 가진 상대보다 우리 골문 쪽에 우리 선수가 나 포함 둘뿐, 상대 공격수가 한 명 더 뜀 (2 대 2 역습)
  // byline: 상대가 우리 진영 측면에서 공을 가짐. 연출로 골라인 앞까지 몰고 들어오고, 다른 상대가 페널티 지점으로 뜀 (컷백)
  // race: "channel": 상대가 찔러 준 공이 우리 골라인 구석으로 굴러가 멈춤. 내가 먼저 닿고 상대 공격수가 등 뒤에
  // invert: 우리 진영 동료가 공을 가졌을 때, 풀백인 내가 안쪽(미드필더 자리)으로 좁혀 들어가며 받음
  // scan: 옆·뒤에 흘려보낼 동료가 있을 때 / tri: 가까이에 동료 둘 (측면 삼각형)
  // runner: 내 옆을 지나 박스로 뛰어드는 상대가 있을 때 (연출로 그 선수가 박스 쪽으로 달림)
  // cbOut: 우리 센터백이 공 가진 상대에게 붙어 올라왔고, 그 뒤로 빠질 상대 공격수가 있을 때
  // underlap: 측면 동료가 상대 진영에서 공을 가졌고 나는 그 안쪽·뒤 / dummy: 측면 깊은 곳 동료, 나는 니어포스트, 뒤에서 뛰어드는 동료
  // screen: 박스 앞 동료가 공을 가졌고 나는 골키퍼 앞 / lowIn: 동료의 땅볼 크로스가 먼저 나에게 옴
  // open: 이만큼(m) 안에 상대가 없을 때만 (앞이 빈 장면)
  // patience: 이 장면을 기다리다 다른 장면으로 넘어가기까지의 시간(분). 경기장 모양이 드물게 생기는 장면은 길게
  df_carry_out: { open: 7, at: [[20, 46], [10, 58]], from: "pass", giver: "df", press: 0, clear: true },
  df_counter_2v2: { counter: true, even: true, patience: 5, at: [[34, 68], [8, 60]], from: "oppCarry", meGap: 5 },
  df_cutback_guard: { lure: ["wingdribble", "wing", "cutback", "overlap"], byline: true, patience: 4, at: [[3, 30], [2, 24]], from: "oppCarry", mePress: false },
  df_shield_out: { race: "channel", at: [[2, 40], [2, 66]], from: "oppPass", mePress: false },
  fb_inverted: { invert: true, at: [[30, 60], [4, 64]], from: "pass", giver: "df", press: 1, pressGap: 4 },
  mf_scan_turn: { scan: true, at: [[42, 64], [14, 54]], from: "pass", giver: "df", press: 1, pressGap: 1.7 },
  mf_wing_triangle: { tri: true, patience: 2, side: 16.5, at: [[50, 86], [2, 17]], from: "pass", giver: "fb", press: 2, pressGap: 3.5 },
  mf_track_runner: { runner: true, patience: 1.5, at: [[22, 55], [8, 60]], from: "oppCarry", mePress: false },
  mf_underlap: { underlap: true, patience: 2, holder: "mate", side: 16.5, at: [[55, 88], [2, 20]], from: "carry", press: 1, pressGap: 2.6 },
  mf_cover_cb: { cbOut: true, patience: 2.5, at: [[24, 52], [10, 58]], from: "oppPass", mePress: false },
  fw_dummy: { dummy: true, patience: 5, lowIn: true, holder: "mate", at: [[82, 101], [2, 23]], from: "carry", press: 1, pressGap: 2 },
  fw_box_turn: { tight: 1, patience: 4, at: [[89.5, 97], [23, 45]], from: "pass", giver: "mf", press: 1, pressGap: 1.2 },
  fw_flick_on: { air: true, patience: 4, longIn: true, at: [[58, 88], [10, 58]], from: "long", giver: "df", press: 1, pressGap: 1.1 },
  fw_screen: { screen: true, patience: 5, holder: "mate", at: [[76, 87], [20, 48]], from: "pass", press: 1, pressGap: 3 },
  // 2026-11-06 추가
  fw_layoff_third: { at: [[60, 72], [24, 44]], from: "pass", giver: "df", src: [-24, -3], runs: [["mf", -2, 5, 7.6]], press: 1, pressGap: 1.2 },
  fw_blindside: { lure: ["wingdribble", "cutback", "overlap"], patience: 4, bylineMate: 74, bylineRun: [97.5, 18.5, 91, 2], at: [[74, 101], [2, 16]], from: "carry", holder: "mate", runs: [["oppdf", 1, -2, 7.6]], press: 1, pressGap: 1.6, pack: true },
  mf_counter_delay: { counter: true, at: [[44, 62], [16, 52]], from: "oppCarry", meGap: 5 },
  mf_press_trigger: { side: 16, at: [[56, 72], [3, 12]], from: "oppPass", giver: "oppdf", src: [6, -14], meGap: 7 },
  df_bait_press: { at: [[14, 24], [22, 46]], from: "pass", giver: "df", src: [-2, 14], press: 1, pressGap: 9, block: { them: "high" } },
  df_back_post: { lure: ["wing", "overlap", "switch"], patience: 4, air: true, at: [[6, 12], [38, 48]], from: "oppCross", meGap: 1.6, pack: "them" },
  // 상대 포메이션 장면 (§71)
  f352_wb_space: { side: 16, at: [[64, 88], [2, 20]], from: "pass", giver: "fb", press: 1, pressGap: 3 },   // wing_isolation 연출 그대로
  f352_wb_cross: { lure: ["wing", "overlap", "switch"], patience: 4, air: true, at: [[6, 12], [38, 48]], from: "oppCross", meGap: 1.6, pack: "them" },   // df_back_post 연출 그대로
  f4231_am_drop: { at: [[30, 38], [26, 42]], from: "oppPass", src: [14, -4], meGap: 2 },   // df_step_out 연출 그대로
  f4231_pivot: { at: [[50, 58], [26, 42]], from: "pass", giver: "df", src: [-20, -5], press: 1, pressGap: 1.2 },   // fw_drop_deep 연출 그대로
  f433_trident: { at: [[26, 36], [22, 46]], from: "oppCarry", src: [15, 0], v: 7.8, meGap: 3 },   // df_1v1 연출 그대로
  f433_dm_side: { at: [[64, 72], [14, 22]], from: "pass", giver: "fb", src: [-10, 8], runs: [["mate", 14, 10, 8.4], ["fw", 18, -6, 7.6]], press: 1, pressGap: 2.6, block: { them: "mid" } },   // mf_halfspace_turn 연출 그대로
};

// 소리 파일 (§105)
// 비워 두면(null) 게임이 직접 만든 소리가 나옵니다. 파일을 못 받아도(오프라인 등) 직접 만든 소리로 돌아갑니다.
// 파일은 assets/audio/ 에 있고, 출처와 라이선스는 assets/audio/CREDITS.md 에 적어 둡니다.
// GitHub에 올리는 게임이라 저작권이 없는 소리(무료 공개, 직접 만든 것)만 넣어 주세요.

// 배경음악: -16 LUFS로 맞춰 둔 파일. 끝에서 3초 겹쳐 이어 붙여 반복합니다(js/ui/bgm.js)
export const BGM_FILES = {
  home: "bgm_home.mp3",       // 타이틀, 홈 화면, 입단 — ZephiraMusic "Chill Lofi"
  match: "bgm_match.mp3",     // 경기 — AlexGrohl "Energetic Action Sport"
  ending: "bgm_ending.mp3",   // 엔딩 — AtlasAudio "Emotional Piano"
};

// 효과음: 최고점 -3 dBFS로 맞춰 둔 짧은 파일. 크기는 js/ui/sfx.js 의 소리별 vol로 정합니다
export const SFX_FILES = {
  kick: "sfx_kick.mp3",                 // 슈팅 — freesound_community "Soccer Ball Kick"
  net: "sfx_net.mp3",                   // 골망 — forza1903 "A football hits the net, goal"
  groan: "sfx_groan.mp3",               // 관중 탄식 — Universfield "Crowd Disappointment Reaction"
  cheer1: "sfx_cheer1.mp3",             // 골 환호 — arunangshubanerjee "LIVE Football Match – Stadium Crowd Cheering" 앞쪽 함성
  cheer2: "sfx_cheer2.mp3",             // 골 환호 — 같은 파일 뒤쪽 함성 (골마다 번갈아)
  whistleShort: "sfx_whistle_short.mp3", // 짧은 휘슬 — CharlesHeffley009 "Referee Whistle" 앞부분
  whistleLong: "sfx_whistle_long.mp3",   // 긴 휘슬 — 같은 파일 뒷부분
};

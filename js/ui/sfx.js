// 효과음: data/audio.js 의 짧은 파일(공 차는 소리, 골망, 탄식, 휘슬)을 쓰고, 나머지와 파일을 못 받았을 때는
// 브라우저에서 직접 만듭니다. 처음에는 꺼져 있습니다.
import { SFX_FILES } from "../../data/audio.js";
let ctx = null, on = false, master = null;
const buf = {};                     // 받아서 풀어 둔 효과음 파일

function ensure() {
  if (ctx) { if (ctx.state === "suspended") ctx.resume(); return ctx; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain(); master.gain.value = 0.55; master.connect(ctx.destination);
  loadFiles();
  return ctx;
}
// 파일은 처음 소리를 켤 때 한 번 받아 둠 (작아서 오프라인 목록에도 들어 있음)
let loading = null;
function loadFiles() {
  return loading ||= Promise.all(Object.entries(SFX_FILES).map(async ([k, f]) => {
    try {
      const ab = await (await fetch(`assets/audio/${f}`)).arrayBuffer();
      buf[k] = await new Promise((ok, no) => ctx.decodeAudioData(ab, ok, no));   // 옛 사파리는 콜백 방식만
    } catch { /* 없으면 직접 만든 소리 */ }
  }));
}
// 파일 소리 하나 (없으면 false → 직접 만든 소리로)
function clip(name, { t = 0, vol = 1, rate = 1 } = {}) {
  const b = buf[name]; if (!b) return false;
  const src = ctx.createBufferSource(), g = ctx.createGain();
  src.buffer = b; src.playbackRate.value = rate; g.gain.value = vol;
  src.connect(g); g.connect(master); src.start(ctx.currentTime + t);
  return true;
}

// 직접 만든 소리의 크기 배율 (§105): 파일 배경음악이 예전보다 커져서, 그 위로 들리게 소리마다 키움
let boost = 1;
const BOOST = { tap: 3, select: 3, open: 3, good: 3, bad: 3, up: 3, stamp: 3, concede: 6, post: 4.5, save: 7, pkReady: 4 };
// 짧은 음 하나
function tone(freq, { t = 0, dur = 0.12, type = "sine", vol = 0.2, slide = 0, attack = 0.005 } = {}) {
  const c = ctx, now = c.currentTime + t; vol *= boost;
  const o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, now);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), now + dur);
  g.gain.setValueAtTime(0.0001, now);
  g.gain.exponentialRampToValueAtTime(vol, now + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
  o.connect(g); g.connect(master); o.start(now); o.stop(now + dur + 0.02);
  return o;
}

// 잡음 (관중 함성, 휙 소리)
function noise({ t = 0, dur = 1, vol = 0.2, freq = 900, q = 0.8, type = "bandpass", attack = 0.08, sweep = 0 } = {}) {
  const c = ctx, now = c.currentTime + t; vol *= boost;
  const len = Math.floor(c.sampleRate * dur);
  const buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  const src = c.createBufferSource(); src.buffer = buf;
  const f = c.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, now); f.Q.value = q;
  if (sweep) f.frequency.exponentialRampToValueAtTime(Math.max(60, freq + sweep), now + dur);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, now);
  g.gain.exponentialRampToValueAtTime(vol, now + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
  src.connect(f); f.connect(g); g.connect(master); src.start(now); src.stop(now + dur + 0.02);
}

// 심판 휘슬: 높은 음 + 빠른 떨림 (vol은 경기 중 짧은 휘슬을 조금 작게 할 때)
function whistle(t, dur, vol = 0.13) {
  const c = ctx, now = c.currentTime + t;
  const o = c.createOscillator(), lfo = c.createOscillator(), lg = c.createGain(), g = c.createGain();
  o.type = "sine"; o.frequency.value = 2900;
  lfo.frequency.value = 34; lg.gain.value = 140; lfo.connect(lg); lg.connect(o.frequency);
  g.gain.setValueAtTime(0.0001, now);
  g.gain.exponentialRampToValueAtTime(vol, now + 0.02);
  g.gain.setValueAtTime(vol, now + dur - 0.05);
  g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
  o.connect(g); g.connect(master);
  o.start(now); lfo.start(now); o.stop(now + dur + 0.02); lfo.stop(now + dur + 0.02);
}

// 소리별 크기 (§105). 배경음악(파일, 약 -20 LUFS) 위로 들리게 맞춤: 골 > 휘슬 > 탄식·슈팅 > 버튼
const VOL = { whistle: 0.42, net: 1.0, roar: 2.0, kick: 1.0, groan: 0.55, cheer1: 0.85, cheer2: 0.75 };
let cheerTurn = 0;   // 골 환호 두 개를 번갈아 (§110)

const SOUNDS = {
  tap: () => tone(1250, { dur: 0.05, vol: 0.07, slide: -400 }),
  select: () => { tone(660, { dur: 0.08, vol: 0.09, type: "triangle" }); tone(990, { t: 0.06, dur: 0.12, vol: 0.08, type: "triangle" }); },
  open: () => noise({ dur: 0.28, vol: 0.05, freq: 600, sweep: 1800, q: 0.6 }),
  good: () => { tone(784, { dur: 0.12, vol: 0.1, type: "triangle" }); tone(1175, { t: 0.09, dur: 0.22, vol: 0.1, type: "triangle" }); },
  bad: () => { tone(392, { dur: 0.14, vol: 0.1, type: "triangle" }); tone(294, { t: 0.12, dur: 0.25, vol: 0.1, type: "triangle" }); },
  up: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, { t: i * 0.07, dur: 0.18, vol: 0.08, type: "triangle" })),
  stamp: () => { noise({ dur: 0.14, vol: 0.16, freq: 160, q: 0.9 }); tone(120, { dur: 0.14, vol: 0.12, slide: -50 }); },
  // 휘슬 (§105): 실제 휘슬 파일의 짧은·긴 소리를 이어 붙임. 시작 = 긴 한 번, 전반 끝 = 두 번, 경기 끝 = 짧게 둘 + 길게
  kickoff: () => clip("whistleLong", { vol: VOL.whistle }) || whistle(0, 0.45),
  half: () => (clip("whistleShort", { vol: VOL.whistle }) && clip("whistleLong", { t: 0.45, vol: VOL.whistle })) || (whistle(0, 0.3), whistle(0.4, 0.55)),
  full: () => (clip("whistleShort", { vol: VOL.whistle }) && clip("whistleShort", { t: 0.42, vol: VOL.whistle }) && clip("whistleLong", { t: 0.84, vol: VOL.whistle }))
    || (whistle(0, 0.28), whistle(0.36, 0.28), whistle(0.72, 0.8)),
  // 골(우리 팀만): 골망 소리 + 실제 관중 환호(§110, 두 개 번갈아. 파일이 없으면 직접 만든 함성) + 짧은 팡파르
  goal: () => {
    clip("net", { vol: VOL.net });
    const c = (cheerTurn++ % 2) ? "cheer2" : "cheer1";
    if (!clip(c, { t: 0.08, vol: VOL[c] })) {
      noise({ t: 0.12, dur: 2.4, vol: VOL.roar, freq: 700, q: 0.5, attack: 0.18 });
      noise({ t: 0.17, dur: 2.0, vol: VOL.roar * 0.55, freq: 1800, q: 0.7, attack: 0.22 });
    }
    [523, 659, 784].forEach((f, i) => tone(f, { t: 0.3 + i * 0.09, dur: 0.5, vol: 0.09, type: "triangle" }));
  },
  concede: () => { noise({ dur: 1.1, vol: 0.12, freq: 380, q: 0.7, attack: 0.1, sweep: -200 }); tone(220, { t: 0.1, dur: 0.5, vol: 0.06, slide: -80 }); },

  // ── 경기 중 효과음 (HANDOFF §104): 중계 줄이 말하는 장면에만 짧게 얹음 ──
  // 공을 강하게 찰 때 (슈팅·프리킥·PK): 발등에 맞는 둔탁한 소리 + 살짝 갈라지는 잡음
  kick: () => clip("kick", { vol: VOL.kick, rate: 0.96 + Math.random() * 0.08 }) || (() => {
    noise({ dur: 0.08, vol: 0.18, freq: 300, q: 0.8, type: "lowpass", attack: 0.003, sweep: -200 });
    tone(190, { dur: 0.1, vol: 0.15, type: "triangle", slide: -80 });
    tone(330, { dur: 0.05, vol: 0.07, type: "triangle", slide: -140 });   // 휴대폰 스피커에서 낮은 소리가 빠져도 타격감이 남게
    tone(820, { dur: 0.025, vol: 0.05, type: "square", slide: -420 });
  })(),
  // 골대·크로스바: 두 금속음이 살짝 어긋나 울리고, 맞은 순간의 둔탁함
  post: () => {
    tone(1180, { dur: 0.55, vol: 0.1, type: "triangle", slide: -90, attack: 0.002 });
    tone(1760, { t: 0.006, dur: 0.32, vol: 0.055, type: "sine", slide: -60, attack: 0.002 });
    tone(150, { dur: 0.09, vol: 0.11, type: "triangle", slide: -50 });
    noise({ dur: 0.05, vol: 0.1, freq: 2600, q: 1.4 });
  },
  // 골키퍼 선방: 둔탁하게 막힌 뒤 공이 튀어 나가는 탄성
  save: () => {
    tone(210, { dur: 0.1, vol: 0.13, type: "triangle", slide: -80 });
    noise({ dur: 0.07, vol: 0.13, freq: 320, q: 1.1, attack: 0.003 });
    tone(540, { t: 0.05, dur: 0.17, vol: 0.06, type: "sine", slide: 240 });
  },
  // 아쉬운 순간: 관중 탄식 (낮게 깔렸다가 사그라드는 잡음)
  sigh: () => clip("groan", { vol: VOL.groan }) || (() => {
    noise({ dur: 0.9, vol: 0.09, freq: 640, q: 0.7, type: "lowpass", attack: 0.14, sweep: -430 });
    tone(196, { t: 0.04, dur: 0.65, vol: 0.045, type: "sine", slide: -50, attack: 0.06 });
  })(),
  // 파울·경고: 짧은 단타 휘슬
  foul: () => clip("whistleShort", { vol: VOL.whistle * 0.8 }) || whistle(0, 0.13, 0.11),
  // 승부차기·PK 직전: 심장 박동 두 번 (쿵-쿵) — 휴대폰 스피커에서도 들리게 96/88Hz
  pkReady: () => {
    tone(96, { dur: 0.18, vol: 0.18, type: "sine", slide: -16, attack: 0.01 });
    tone(150, { dur: 0.1, vol: 0.07, type: "triangle", slide: -20, attack: 0.006 });
    tone(88, { t: 0.29, dur: 0.22, vol: 0.11, type: "sine", slide: -12, attack: 0.01 });
    noise({ dur: 0.07, vol: 0.05, freq: 110, q: 0.8, type: "lowpass" });
    tone(384, { dur: 0.07, vol: 0.11, type: "triangle", slide: -90, attack: 0.004 });          // 휴대폰 스피커에서도 '쿵'이 들리게 (§105)
    tone(352, { t: 0.29, dur: 0.08, vol: 0.08, type: "triangle", slide: -80, attack: 0.004 });
  },
};

export const sfx = {
  get on() { return on; },
  set(v) { on = !!v; },
  play(name) {
    if (!on) return;
    if (!ensure()) return;
    boost = BOOST[name] ?? 1;
    try { SOUNDS[name]?.(); } catch { /* 소리가 안 나도 게임은 계속 */ }
    boost = 1;
  },
};

// 버튼을 누를 때마다 작은 소리 (켜져 있을 때만)
document.addEventListener("pointerdown", e => {
  if (!on) return;
  const b = e.target.closest("button");
  if (!b || b.disabled) return;
  if (b.matches(".vn-choice, .mo-btn, .act, [data-c], [data-i]")) sfx.play("select");
  else sfx.play("tap");
}, { passive: true });
